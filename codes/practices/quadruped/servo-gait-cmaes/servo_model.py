"""Non-ideal servo actuator, battery voltage sag, and perturbation simulator on Pupper v3.

Reuses the repository's existing CS123 Pupper v3 MuJoCo 3.x model and switches its
12 actuators into explicit torque mode inside a 250 Hz physics / 50 Hz control loop so
students can read and ablate every real-world actuator imperfection:
  1. DC motor torque-speed droop (back-EMF linear envelope)
  2. Control / serial bus latency (discrete 50 Hz FIFO queue)
  3. Mechanical gear backlash + electrical deadband (hysteresis free-play state)
  4. Battery voltage sag & BEC over-current brownout (V = V_oc - I_tot * R_int)
  5. Servo thermal / RMS torque duty-cycle metric (warning > 36%, overheat > 50%)
  6. Environment perturbations (friction, mass, thermal torque derating, external nudge)
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

import mujoco
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[4]
PUPPER_XML = REPO_ROOT / "codes" / "practices" / "quadruped" / "cs123" / "assets" / "mjcfs" / "pupper_v3.xml"

JOINT_NAMES = (
    "leg_front_r_1", "leg_front_r_2", "leg_front_r_3",
    "leg_front_l_1", "leg_front_l_2", "leg_front_l_3",
    "leg_back_r_1", "leg_back_r_2", "leg_back_r_3",
    "leg_back_l_1", "leg_back_l_2", "leg_back_l_3",
)

# Matches CS123 Chapter 6 (6.rl_pupper/pupper_env.py)
DEFAULT_POSE = np.array(
    [0.26, 0.0, -0.52, -0.26, 0.0, 0.52, 0.26, 0.0, -0.52, -0.26, 0.0, 0.52],
    dtype=np.float64,
)
JOINT_LOWERS = np.array(
    [-1.22, -0.42, -2.79, -2.51, -3.14, -0.71, -1.22, -0.42, -2.79, -2.51, -3.14, -0.71],
    dtype=np.float64,
)
JOINT_UPPERS = np.array(
    [2.51, 3.14, 0.71, 1.22, 0.42, 2.79, 2.51, 3.14, 0.71, 1.22, 0.42, 2.79],
    dtype=np.float64,
)

DT_PHYSICS = 0.004  # 250 Hz physics
DT_CONTROL = 0.020  # 50 Hz servo command rate
N_SUBSTEPS = 5

KP_NOM = 5.0
KD_NOM = 0.25
TAU_STALL_NOM = 3.0       # N*m (matches pupper_v3.xml forcerange & ~30 kg*cm servo)
OMEGA_NO_LOAD_NOM = 7.0   # rad/s (~0.15 s / 60 deg typical 30 kg*cm metal-gear servo)
I_IDLE_PER_SERVO = 0.08   # A quiescent + holding electronics current per servo
I_STALL_PER_SERVO = 3.2   # A stall current at nominal voltage (7.4 V)

RMS_WARN_THRESHOLD = 0.36
RMS_FAIL_THRESHOLD = 0.50


@dataclass(frozen=True)
class BatterySpec:
    """Lumped-parameter battery + regulator model: V_load = V_oc - I_tot * R_int."""

    name: str
    v_oc: float = 7.4          # Open-circuit voltage (V)
    v_nom: float = 7.4         # Nominal servo rating voltage (V)
    r_int: float = 0.0         # Equivalent pack + wiring + BEC resistance (Ohm)
    i_limit: float = 100.0     # Continuous BEC / regulator current limit (A)
    v_brownout: float = 0.0    # Below this voltage, servo MCU resets (V)
    brownout_hold_s: float = 0.25  # Torque cutout duration on brownout reset (s)


BATTERY_PRESETS: dict[str, BatterySpec] = {
    "ideal": BatterySpec(
        name="ideal",
        v_oc=7.4,
        v_nom=7.4,
        r_int=0.0,
        i_limit=100.0,
        v_brownout=0.0,
        brownout_hold_s=0.0,
    ),
    "lipo_15a": BatterySpec(
        name="2S LiPo + 7.4V 15A BEC",
        v_oc=7.4,
        v_nom=7.4,
        r_int=0.04,
        i_limit=15.0,
        v_brownout=4.5,
        brownout_hold_s=0.25,
    ),
    "aged_pack": BatterySpec(
        name="Low-SOC / high-R pack (6.6V, 0.22 Ohm)",
        v_oc=6.6,
        v_nom=7.4,
        r_int=0.22,
        i_limit=12.0,
        v_brownout=4.5,
        brownout_hold_s=0.25,
    ),
    "undersized_bec": BatterySpec(
        name="Undersized 5A BEC (7.4V, 5A cutoff)",
        v_oc=7.4,
        v_nom=7.4,
        r_int=0.14,
        i_limit=5.0,
        v_brownout=4.8,
        brownout_hold_s=0.25,
    ),
}


@dataclass(frozen=True)
class FaultConfig:
    """All toggleable actuator & world non-idealities for single-factor or combined tests."""

    enable_droop: bool = False
    omega_no_load: float = OMEGA_NO_LOAD_NOM
    delay_steps: int = 0            # 50 Hz ticks (1 tick = 20 ms)
    backlash_deg: float = 0.0       # Total mechanical gear play (deg)
    deadband_deg: float = 0.0       # Electric position deadband (deg)
    torque_scale: float = 1.0       # Thermal / weak-copy torque multiplier
    kp_scale: float = 1.0           # Servo stiffness variation
    friction: float = 0.8           # Floor contact friction coefficient
    mass_scale: float = 1.0         # Body + leg mass multiplier
    init_joint_noise: float = 0.0   # Initial joint offset std/half-range (rad)
    nudge_dv: float = 0.0           # Horizontal push velocity impulse (m/s over 0.1 s)
    nudge_time: float = 4.0         # Push start time (s)
    nudge_angle: float = 0.0        # Push azimuth direction (rad)
    battery: BatterySpec = field(default_factory=lambda: BATTERY_PRESETS["ideal"])

    @classmethod
    def ideal(cls) -> "FaultConfig":
        return cls()

    @classmethod
    def sample_perturbed(
        cls,
        rng: np.random.Generator,
        severity: float = 1.0,
        battery: BatterySpec | None = None,
    ) -> "FaultConfig":
        """Sample one realistic perturbed world (severity in [0, 1])."""
        s = float(np.clip(severity, 0.0, 1.0))
        batt = battery if battery is not None else BATTERY_PRESETS["lipo_15a"]
        delay_choices = [0, 1, 2] if s >= 0.5 else [0, 1]
        return cls(
            enable_droop=True,
            omega_no_load=OMEGA_NO_LOAD_NOM,
            delay_steps=int(rng.choice(delay_choices)),
            backlash_deg=float(2.0 * s),
            deadband_deg=float(0.6 * s),
            torque_scale=float(rng.uniform(1.0 - 0.30 * s, 1.0)),
            kp_scale=float(rng.uniform(1.0 - 0.20 * s, 1.0 + 0.15 * s)),
            friction=float(rng.uniform(0.8 - 0.35 * s, 0.8 + 0.40 * s)),
            mass_scale=float(rng.uniform(1.0 - 0.15 * s, 1.0 + 0.15 * s)),
            init_joint_noise=float(0.03 * s),
            nudge_dv=float(0.25 * s),
            nudge_time=float(rng.uniform(3.0, 5.5)),
            nudge_angle=float(rng.uniform(-math.pi, math.pi)),
            battery=batt,
        )


def load_torque_pupper_model(xml_path: Path = PUPPER_XML) -> mujoco.MjModel:
    """Load pupper_v3.xml and convert actuators to direct torque control (forcerange +/-3 N*m)."""
    model = mujoco.MjModel.from_xml_path(str(xml_path))
    model.opt.timestep = DT_PHYSICS
    # Replace affine position servo with pure torque actuator so servo_model computes exact physics
    model.actuator_gainprm[:, 0] = 1.0
    model.actuator_biasprm[:] = 0.0
    model.actuator_biastype[:] = int(mujoco.mjtBias.mjBIAS_NONE)
    model.actuator_forcerange[:, 0] = -TAU_STALL_NOM * 1.2
    model.actuator_forcerange[:, 1] = TAU_STALL_NOM * 1.2
    return model


def apply_torque_speed_droop(
    tau_cmd: np.ndarray,
    qvel: np.ndarray,
    tau_max: float,
    omega_max: float,
    enable_droop: bool,
) -> np.ndarray:
    """Clip motor torque to the DC motor back-EMF torque-speed envelope."""
    tau_max = max(0.0, float(tau_max))
    if not enable_droop:
        return np.clip(tau_cmd, -tau_max, tau_max)

    omega_max = max(1e-3, float(omega_max))
    # Motoring quadrant (tau and qvel have same sign): torque falls linearly to 0 at omega_max.
    # Braking / opposing quadrant (tau * qvel <= 0): full stall torque is available.
    motoring = (tau_cmd * qvel) > 0.0
    avail = np.where(
        motoring,
        tau_max * np.maximum(0.0, 1.0 - np.abs(qvel) / omega_max),
        tau_max,
    )
    return np.clip(tau_cmd, -avail, avail)


class PupperServoSim:
    """Reusable MuJoCo 3.x simulator with explicit non-ideal servo & battery dynamics."""

    def __init__(self, xml_path: Path = PUPPER_XML) -> None:
        self.base_model = load_torque_pupper_model(xml_path)
        self.base_mass = self.base_model.body_mass.copy()
        self.base_inertia = self.base_model.body_inertia.copy()
        self.base_friction = self.base_model.geom_friction.copy()
        self.floor_geom_id = mujoco.mj_name2id(self.base_model, mujoco.mjtObj.mjOBJ_GEOM, "floor")
        self.base_body_id = mujoco.mj_name2id(self.base_model, mujoco.mjtObj.mjOBJ_BODY, "base_link")
        self.foot_site_ids = [
            mujoco.mj_name2id(self.base_model, mujoco.mjtObj.mjOBJ_SITE, f"{p}_3_foot_site")
            for p in ("leg_front_r", "leg_front_l", "leg_back_r", "leg_back_l")
        ]
        self.data = mujoco.MjData(self.base_model)

    def _apply_world_params(self, fault: FaultConfig) -> None:
        m = self.base_model
        m.body_mass[:] = self.base_mass * fault.mass_scale
        m.body_inertia[:] = self.base_inertia * fault.mass_scale
        m.geom_friction[:] = self.base_friction
        if self.floor_geom_id >= 0:
            m.geom_friction[self.floor_geom_id, 0] = fault.friction
        # Update foot collision geoms too so effective contact friction reflects fault.friction
        for gid in range(m.ngeom):
            if m.geom_conaffinity[gid] == 1 and gid != self.floor_geom_id:
                m.geom_friction[gid, 0] = fault.friction

    def rollout(
        self,
        controller_fn: Callable[[float, np.ndarray, np.ndarray], np.ndarray],
        seconds: float = 8.0,
        fault: FaultConfig | None = None,
        seed: int = 0,
        record_trace: bool = False,
        settle_seconds: float = 0.4,
    ) -> dict:
        """Run one episode on Pupper v3 and return physical, thermal, and survival metrics."""
        fault = fault if fault is not None else FaultConfig.ideal()
        rng = np.random.default_rng(seed)
        self._apply_world_params(fault)

        m, d = self.base_model, self.data
        mujoco.mj_resetDataKeyframe(m, d, 0)
        q0 = DEFAULT_POSE.copy()
        if fault.init_joint_noise > 0.0:
            q0 = np.clip(
                q0 + rng.uniform(-fault.init_joint_noise, fault.init_joint_noise, size=12),
                JOINT_LOWERS,
                JOINT_UPPERS,
            )
        d.qpos[2] = 0.175
        d.qpos[7:19] = q0
        d.qvel[:] = 0.0
        mujoco.mj_forward(m, d)

        # Short stand-settle phase (nominal standing hold before gait clock t=0)
        kp = KP_NOM * fault.kp_scale
        kd = KD_NOM * math.sqrt(fault.kp_scale)
        settle_steps = int(round(settle_seconds / DT_PHYSICS))
        for _ in range(settle_steps):
            q = d.qpos[7:19]
            qd = d.qvel[6:18]
            tau_s = np.clip(kp * (DEFAULT_POSE - q) - kd * qd, -TAU_STALL_NOM * fault.torque_scale, TAU_STALL_NOM * fault.torque_scale)
            d.ctrl[:] = tau_s
            mujoco.mj_step(m, d)

        x0 = float(d.qpos[0])
        y0 = float(d.qpos[1])

        # Control latency FIFO buffer (initialized to DEFAULT_POSE)
        delay_q: deque[np.ndarray] = deque(
            [DEFAULT_POSE.copy() for _ in range(fault.delay_steps + 1)],
            maxlen=fault.delay_steps + 1,
        )

        # Mechanical backlash state: motor-side angle referred to output shaft
        half_lash = 0.5 * math.radians(fault.backlash_deg)
        deadband = math.radians(fault.deadband_deg)
        q_motor = d.qpos[7:19].copy()

        # Battery electrical state
        batt = fault.battery
        v_bus = float(batt.v_oc)
        brownout_timer = 0.0
        brownout_count = 0
        in_brownout = False

        # External nudge setup (constant acceleration over 0.10 s -> velocity change nudge_dv)
        nudge_dur = 0.10
        nudge_ax = (fault.nudge_dv / nudge_dur) * math.cos(fault.nudge_angle) if fault.nudge_dv > 0 else 0.0
        nudge_ay = (fault.nudge_dv / nudge_dur) * math.sin(fault.nudge_angle) if fault.nudge_dv > 0 else 0.0
        total_mass = float(m.body_mass.sum())

        n_ctrl_steps = int(round(seconds / DT_CONTROL))
        tau_sq_sum = np.zeros(12, dtype=np.float64)
        substep_count = 0
        fell = False
        alive_time = 0.0
        min_up_z = 1.0
        min_z = float(d.qpos[2])
        peak_current = 0.0
        min_voltage = v_bus
        max_yaw_abs = 0.0

        trace = {"t": [], "x": [], "y": [], "z": [], "v_bus": [], "i_tot": [], "qpos": []} if record_trace else None

        for k in range(n_ctrl_steps):
            t = k * DT_CONTROL
            q_des_raw = np.clip(
                np.asarray(controller_fn(t, d.qpos.copy(), d.qvel.copy()), dtype=np.float64),
                JOINT_LOWERS,
                JOINT_UPPERS,
            )
            delay_q.append(q_des_raw)
            q_cmd = delay_q[0]

            for _ in range(N_SUBSTEPS):
                t_sub = substep_count * DT_PHYSICS
                q = d.qpos[7:19]
                qd = d.qvel[6:18]

                # Electrical brownout check
                if brownout_timer > 0.0:
                    brownout_timer = max(0.0, brownout_timer - DT_PHYSICS)
                    tau = np.zeros(12, dtype=np.float64)
                    i_total = 12.0 * I_IDLE_PER_SERVO
                    v_target = max(0.0, batt.v_oc - i_total * batt.r_int)
                    v_bus += (DT_PHYSICS / 0.015) * (v_target - v_bus)
                else:
                    in_brownout = False
                    v_ratio = float(np.clip(v_bus / max(batt.v_nom, 1e-3), 0.0, 1.15))
                    tau_max = TAU_STALL_NOM * fault.torque_scale * v_ratio
                    omega_max = fault.omega_no_load * v_ratio

                    # Mechanical gear play + electrical deadband
                    err_raw = q_cmd - q
                    if deadband > 0.0:
                        err_eff = np.where(
                            np.abs(err_raw) <= deadband,
                            0.0,
                            err_raw - np.sign(err_raw) * deadband,
                        )
                    else:
                        err_eff = err_raw

                    tau_pd = kp * err_eff - kd * qd
                    if half_lash > 0.0:
                        # Advance motor-side shaft toward command through the free-play gap
                        step_lim = omega_max * DT_PHYSICS
                        q_motor = q_motor + np.clip(q_cmd - q_motor, -step_lim, step_lim)
                        delta = q_motor - q
                        engaged = (
                            ((delta >= half_lash) & (tau_pd > 0.0))
                            | ((delta <= -half_lash) & (tau_pd < 0.0))
                        )
                        q_motor = np.clip(q_motor, q - half_lash, q + half_lash)
                        tau_raw = np.where(engaged, tau_pd, 0.0)
                    else:
                        tau_raw = tau_pd

                    tau = apply_torque_speed_droop(
                        tau_raw, qd, tau_max=tau_max, omega_max=omega_max, enable_droop=fault.enable_droop
                    )

                    # Current & battery voltage sag
                    i_joints = I_IDLE_PER_SERVO + (I_STALL_PER_SERVO - I_IDLE_PER_SERVO) * (
                        np.abs(tau) / TAU_STALL_NOM
                    )
                    i_total = float(i_joints.sum())
                    v_target = max(0.0, batt.v_oc - i_total * batt.r_int)
                    v_bus += (DT_PHYSICS / 0.015) * (v_target - v_bus)

                    if (i_total > batt.i_limit) or (batt.v_brownout > 0.0 and v_bus < batt.v_brownout):
                        if not in_brownout:
                            brownout_count += 1
                            in_brownout = True
                        brownout_timer = batt.brownout_hold_s
                        tau = np.zeros(12, dtype=np.float64)

                # External horizontal nudge on base_link
                d.xfrc_applied[self.base_body_id, :] = 0.0
                if fault.nudge_dv > 0.0 and fault.nudge_time <= t_sub < (fault.nudge_time + nudge_dur):
                    d.xfrc_applied[self.base_body_id, 0] = total_mass * nudge_ax
                    d.xfrc_applied[self.base_body_id, 1] = total_mass * nudge_ay

                d.ctrl[:] = tau
                mujoco.mj_step(m, d)

                tau_sq_sum += (tau / TAU_STALL_NOM) ** 2
                substep_count += 1
                peak_current = max(peak_current, i_total)
                min_voltage = min(min_voltage, v_bus)

            # Check body posture at control rate
            rot = d.xmat[self.base_body_id].reshape(3, 3)
            up_z = float(rot[2, 2])
            body_z = float(d.qpos[2])
            yaw = abs(math.atan2(float(rot[1, 0]), float(rot[0, 0])))
            min_up_z = min(min_up_z, up_z)
            min_z = min(min_z, body_z)
            max_yaw_abs = max(max_yaw_abs, yaw)

            if record_trace and trace is not None:
                trace["t"].append(t)
                trace["x"].append(float(d.qpos[0] - x0))
                trace["y"].append(float(d.qpos[1] - y0))
                trace["z"].append(body_z)
                trace["v_bus"].append(v_bus)
                trace["i_tot"].append(i_total)
                trace["qpos"].append(d.qpos.copy())

            if (body_z < 0.085) or (up_z < math.cos(0.70)) or (not np.isfinite(d.qpos).all()):
                fell = True
                alive_time = t + DT_CONTROL
                break
            alive_time = t + DT_CONTROL

        d.xfrc_applied[self.base_body_id, :] = 0.0
        dx = float(d.qpos[0] - x0)
        dy = float(d.qpos[1] - y0)
        rms_per_joint = np.sqrt(tau_sq_sum / max(substep_count, 1))
        max_rms = float(rms_per_joint.max())
        hottest_idx = int(np.argmax(rms_per_joint))

        result = {
            "distance_x": dx,
            "lateral_y": dy,
            "speed_x": dx / max(seconds, 1e-6),
            "fell": fell,
            "alive_time": alive_time,
            "min_up_z": min_up_z,
            "min_z": min_z,
            "max_yaw_deg": math.degrees(max_yaw_abs),
            "max_rms_load": max_rms,
            "hottest_joint": JOINT_NAMES[hottest_idx],
            "rms_per_joint": {JOINT_NAMES[i]: float(rms_per_joint[i]) for i in range(12)},
            "peak_current_a": peak_current,
            "min_voltage_v": min_voltage,
            "brownout_count": brownout_count,
            "overheated": max_rms > RMS_FAIL_THRESHOLD,
        }
        if record_trace:
            result["trace"] = trace
        return result
