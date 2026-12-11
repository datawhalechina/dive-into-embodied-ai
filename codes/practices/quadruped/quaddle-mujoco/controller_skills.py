"""Phase-1 multi-skill controller for Petoi Quaddle in MuJoCo.

Joint-only control: writes only the 4 driven thigh position targets (`data.ctrl[:4]`),
clipped to [-1.2, 1.2] rad with slew-rate limits. Never writes floating-base state
or external forces.

Supports:
- Postures: kup (stand), calib (zero), krest (lie down), kpd (play dead)
- Keyframe behavior: khi (sit back / tripod wave hi, auto-returns to kup)
- Continuous whole-body pose: body_pose(rx, ry) from right stick
- Multi-direction gaits: kwkF, kbkF, kwkL, kwkR, kbkL, kbkR, kvtL, kvtR,
  kcrF, kcrL, kcrR, ktrF, ktrL, ktrR, ksideL, ksideR
- Safe cross-skill transitions & optional command-conditioned residual RL policy.
"""
from __future__ import annotations

import copy
import json
import math
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import mujoco
import numpy as np

ROOT = Path(__file__).resolve().parent
SIDES = ("left_front", "right_front", "right_back", "left_back")
ACTUATOR_SIGNS = np.array([1.0, -1.0, -1.0, 1.0], dtype=float)
DEFAULT_LIBRARY_PATH = ROOT / "reference" / "skills_phase1.json"

PHASE2_LIBRARY_PATH = ROOT / "reference" / "skills_phase2.json"

# Skill family indices for command-conditioned RL observation encoding (9 families)
SKILL_FAMILIES: Tuple[str, ...] = (
    "stand",      # 0: kup, calib
    "walk_fwd",   # 1: kwkF
    "walk_back",  # 2: kbkF
    "walk_arc",   # 3: kwkL, kwkR, kbkL, kbkR
    "spin",       # 4: kvtL, kvtR
    "crawl",      # 5: kcrF, kcrL, kcrR
    "trot",       # 6: ktrF, ktrL, ktrR
    "sideways",   # 7: ksideL, ksideR
    "body_pose",  # 8: body_pose (and other posture/behavior tokens map here or stand)
)
FAMILY_TO_IDX: Dict[str, int] = {name: i for i, name in enumerate(SKILL_FAMILIES)}

RL_LOCOMOTION_TOKENS: Tuple[str, ...] = (
    "kup",
    "kwkF",
    "kbkF",
    "kwkL",
    "kwkR",
    "kbkL",
    "kbkR",
    "kvtL",
    "kvtR",
    "kcrF",
    "kcrL",
    "kcrR",
    "ktrF",
    "ktrL",
    "ktrR",
    "ksideL",
    "ksideR",
)

# Command targets used for both RL conditioning and validation reference.
# (v_fwd_cmd [m/s], v_lat_cmd [m/s, +left], wz_cmd [rad/s, +CCW left], z_cmd [m], family)
COMMAND_SPECS: Dict[str, Tuple[float, float, float, float, str]] = {
    "kup":       (0.000,  0.000,  0.00, 0.046, "stand"),
    "calib":     (0.000,  0.000,  0.00, 0.041, "stand"),
    "krest":     (0.000,  0.000,  0.00, 0.029, "body_pose"),
    "kpd":       (0.000,  0.000,  0.00, 0.027, "body_pose"),
    "khi":       (0.000,  0.000,  0.00, 0.041, "body_pose"),
    "body_pose": (0.000,  0.000,  0.00, 0.041, "body_pose"),
    "kwkF":      (0.072,  0.000,  0.00, 0.046, "walk_fwd"),
    "kbkF":      (-0.090, 0.000,  0.00, 0.046, "walk_back"),
    "kwkL":      (0.068,  0.000,  0.28, 0.046, "walk_arc"),
    "kwkR":      (0.055,  0.000, -0.30, 0.046, "walk_arc"),
    "kbkL":      (-0.068, 0.000,  0.10, 0.046, "walk_arc"),
    "kbkR":      (-0.072, 0.000, -0.14, 0.046, "walk_arc"),
    "kvtL":      (0.000,  0.000,  1.10, 0.046, "spin"),
    "kvtR":      (0.000,  0.000, -1.35, 0.046, "spin"),
    "kcrF":      (0.070,  0.000,  0.00, 0.039, "crawl"),
    "kcrL":      (0.046,  0.000,  0.10, 0.039, "crawl"),
    "kcrR":      (0.058,  0.000, -0.10, 0.039, "crawl"),
    "ktrF":      (0.090,  0.000,  0.00, 0.041, "trot"),
    "ktrL":      (0.060,  0.000,  0.42, 0.044, "trot"),
    "ktrR":      (0.085,  0.000, -0.58, 0.044, "trot"),
    "ksideL":    (0.000,  0.022,  0.00, 0.045, "sideways"),
    "ksideR":    (0.000, -0.036,  0.00, 0.043, "sideways"),
    # Phase-2 extended gaits, choreography, balance, recovery, acrobatics, and step climbing
    "kpaceF":       (0.068,  0.000,  0.00, 0.045, "walk_fwd"),
    "kbdF":         (0.092,  0.000,  0.00, 0.043, "trot"),
    "ktiptoeF":     (0.080,  0.000,  0.00, 0.047, "walk_fwd"),
    "kmarchF":      (0.090,  0.000,  0.00, 0.044, "walk_fwd"),
    "kdragWkF":     (0.062,  0.000,  0.00, 0.044, "crawl"),
    "kslide":       (0.105,  0.000,  0.00, 0.045, "walk_fwd"),
    "kqFrontScoot": (0.042,  0.000,  0.00, 0.043, "crawl"),
    "kbackScoot":   (-0.100, 0.000,  0.00, 0.045, "walk_back"),
    "kglide":       (0.050,  0.000,  0.00, 0.044, "body_pose"),
    "ktriCatF":     (0.082,  0.000,  0.00, 0.045, "walk_fwd"),
    "ktriCatL":     (0.054,  0.000,  0.12, 0.045, "walk_arc"),
    "ktriCatR":     (0.085,  0.000, -0.90, 0.044, "walk_arc"),
    "kvt2L":        (0.000,  0.000,  1.25, 0.045, "spin"),
    "kvt2R":        (0.000,  0.000, -1.35, 0.045, "spin"),
    "kqDance":      (0.000,  0.000,  0.00, 0.044, "body_pose"),
    "khds":         (0.000,  0.000,  0.00, 0.036, "body_pose"),
    "kqBiped":      (0.000,  0.000,  0.00, 0.040, "body_pose"),
    "krc":          (0.000,  0.000,  0.00, 0.046, "stand"),
    "kjumpSlide":   (0.060,  0.000,  0.00, 0.050, "body_pose"),
    "kbf":          (0.000,  0.000,  0.00, 0.050, "body_pose"),
    "kff":          (0.000,  0.000,  0.00, 0.050, "body_pose"),
    "kflipRoll":    (0.000,  0.000,  0.00, 0.046, "body_pose"),
    "kqStepHalf":   (0.075,  0.000,  0.00, 0.045, "walk_fwd"),
    "kqStep":       (0.075,  0.000,  0.00, 0.045, "walk_fwd"),
}


def wrap_angle(rad: float) -> float:
    return math.atan2(math.sin(rad), math.cos(rad))


def body_yaw(data: mujoco.MjData, body_id: int) -> float:
    rot = data.xmat[body_id].reshape(3, 3)
    return math.atan2(float(rot[1, 0]), float(rot[0, 0]))


def body_pitch_roll(data: mujoco.MjData, body_id: int) -> Tuple[float, float]:
    """Return (pitch_rad, roll_rad) in robot frame.

    Forward = -body_Y (+pitch means nose up).
    Left    = +body_X (+roll means left side raised / leaning right).
    """
    rot = data.xmat[body_id].reshape(3, 3)
    fwd = -rot[:, 1]
    left = rot[:, 0]
    pitch = math.asin(float(np.clip(fwd[2], -1.0, 1.0)))
    roll = math.asin(float(np.clip(left[2], -1.0, 1.0)))
    return pitch, roll


def body_local_velocity(model: mujoco.MjModel, data: mujoco.MjData, body_id: int) -> Tuple[np.ndarray, np.ndarray]:
    """Return (linear_vel_body [v_left, v_fwd, v_up], angular_vel_body [wx, wy, wz]).

    Uses MuJoCo's native local-frame 6D velocity (never double-rotates freejoint qvel[3:6]).
    """
    vel6 = np.zeros(6, dtype=float)
    mujoco.mj_objectVelocity(model, data, mujoco.mjtObj.mjOBJ_BODY, body_id, vel6, 1)
    # Local body axes: +X = left, -Y = forward, +Z = up
    v_loc = np.array([vel6[3], -vel6[4], vel6[5]], dtype=float)
    w_loc = vel6[:3].copy()
    return v_loc, w_loc


TOKEN_TO_IDX: Dict[str, int] = {tok: i for i, tok in enumerate(RL_LOCOMOTION_TOKENS)}


def command_features(token: str, body_pose: Tuple[float, float] = (0.0, 0.0)) -> np.ndarray:
    """Build deterministic 23D command conditioning vector for RL obs.

    Layout (23D):
      [0]: v_fwd_cmd / 0.10
      [1]: v_lat_cmd / 0.05
      [2]: wz_cmd / 0.50
      [3]: (z_cmd - 0.04) / 0.02
      [4]: pitch_cmd (body_pose ry)
      [5]: roll_cmd  (body_pose rx)
      [6:23]: 17D exact locomotion token one-hot (eliminates cross-skill gradient interference)
    """
    vf, vl, wz, zc, _fam = COMMAND_SPECS.get(token, COMMAND_SPECS["kup"])
    rx, ry = body_pose if token == "body_pose" else (0.0, 0.0)
    one_hot = np.zeros(len(RL_LOCOMOTION_TOKENS), dtype=np.float32)
    idx = TOKEN_TO_IDX.get(token, 0)
    one_hot[idx] = 1.0
    vec = np.array([
        vf / 0.10,
        vl / 0.05,
        wz / 0.50,
        (zc - 0.04) / 0.02,
        float(ry),
        float(rx),
    ], dtype=np.float32)
    return np.concatenate((vec, one_hot))


def build_default_skill_library() -> Dict[str, Any]:
    """Fallback unoptimized skill library (overridden by reference/skills_phase1.json)."""
    base_gait = json.loads((ROOT / "gait.json").read_text())
    support = [0.2, 0.2, -0.4, -0.4]
    skills: Dict[str, Any] = {
        "kup": {
            "kind": "posture",
            "u_target": support,
            "slew_rad_s": 3.0,
            "low_posture": False,
        },
        "calib": {
            "kind": "posture",
            "u_target": [0.0, 0.0, 0.0, 0.0],
            "slew_rad_s": 2.5,
            "low_posture": False,
        },
        "krest": {
            "kind": "posture",
            "u_target": [1.10, 1.10, 1.10, 1.10],
            "slew_rad_s": 2.2,
            "low_posture": True,
        },
        "kpd": {
            "kind": "posture",
            "u_target": [1.15, -0.30, -0.85, 1.10],
            "slew_rad_s": 2.8,
            "low_posture": True,
        },
        "khi": {
            "kind": "keyframe",
            "low_posture": True,
            "slew_rad_s": 4.5,
            "keyframes": [
                {"duration_s": 0.45, "u_target": [0.2, 0.0, 0.55, 0.45]},
                {"duration_s": 0.35, "u_target": [1.15, -0.15, 0.65, 0.50]},
                {"duration_s": 0.28, "u_target": [0.65, -0.15, 0.65, 0.50]},
                {"duration_s": 0.28, "u_target": [1.15, -0.15, 0.65, 0.50]},
                {"duration_s": 0.28, "u_target": [0.65, -0.15, 0.65, 0.50]},
                {"duration_s": 0.28, "u_target": [1.15, -0.15, 0.65, 0.50]},
                {"duration_s": 0.45, "u_target": [0.2, 0.0, 0.35, 0.30]},
                {"duration_s": 0.50, "u_target": support},
            ],
            "auto_return": "kup",
        },
        "body_pose": {
            "kind": "body_pose",
            "base_u": [0.10, 0.10, -0.30, -0.30],
            "pitch_front_gain": -0.55,  # ry > 0 (stick up) -> pitch nose up (F-, B+)
            "pitch_back_gain": 0.45,
            "roll_left_gain": -0.48,    # rx > 0 (stick right) -> roll right (L-, R+)
            "roll_right_gain": 0.48,
            "slew_rad_s": 3.5,
            "low_posture": False,
        },
        "kwkF": {
            "kind": "gait",
            "amplitude_rad": list(base_gait["amplitude_rad"]),
            "bias_rad": list(base_gait["bias_rad"]),
            "phase_rad": list(base_gait["phase_rad"]),
            "frequency_hz": float(base_gait["frequency_hz"]),
            "waveform": base_gait["waveform"],
            "sweep_fraction": float(base_gait["sweep_fraction"]),
            "harmonic": 0.0,
            "ramp_seconds": 0.8,
            "heading_mode": "hold",
            "heading_kp": 0.35,
            "heading_kd": 0.03,
            "steering_limit": 0.25,
            "steering_profile": "amplitude",
            "max_target_speed_rad_s": 6.5,
        },
    }
    return {
        "version": 1,
        "support_u": support,
        "skills": skills,
    }


def load_skill_library(path: Optional[Path] = None) -> Dict[str, Any]:
    target = path or (PHASE2_LIBRARY_PATH if PHASE2_LIBRARY_PATH.exists() else DEFAULT_LIBRARY_PATH)
    if target.exists():
        lib = json.loads(target.read_text())
        if "krc" not in lib["skills"]:
            lib["skills"]["krc"] = {"kind": "recovery", "slew_rad_s": 5.5, "low_posture": False}
        return lib
    return build_default_skill_library()


def _eval_waveform(phase: np.ndarray, waveform: str, sweep_fraction: float, harmonic: float, dwell: Optional[List[float]]) -> np.ndarray:
    cycle = (phase / (2.0 * np.pi)) % 1.0
    if dwell is not None and len(dwell) == 2:
        d0, d1 = float(dwell[0]), float(dwell[1])
        sweep = max(0.05, 0.5 - 0.5 * (d0 + d1))
        out = np.empty_like(cycle)
        for i, c in enumerate(cycle):
            if c < d0:
                out[i] = 1.0
            elif c < d0 + sweep:
                out[i] = math.cos(math.pi * (c - d0) / sweep)
            elif c < d0 + sweep + d1:
                out[i] = -1.0
            else:
                rem = max(1e-6, 1.0 - (d0 + sweep + d1))
                out[i] = math.cos(math.pi + math.pi * (c - (d0 + sweep + d1)) / rem)
        return out
    if waveform == "cosine_duty":
        duty = float(np.clip(sweep_fraction, 0.15, 0.85))
        phi = np.where(
            cycle < duty,
            np.pi * cycle / duty,
            np.pi + np.pi * (cycle - duty) / (1.0 - duty),
        )
        return np.cos(phi)
    return (np.sin(phase) + harmonic * np.sin(2.0 * phase)) / (1.0 + abs(harmonic))


class Phase1SkillController:
    """Unified 100 Hz joint-target controller for all Phase-1 Quaddle skills."""

    def __init__(
        self,
        model: mujoco.MjModel,
        library: Optional[Dict[str, Any]] = None,
        control_hz: int = 100,
        residual_policy: Optional[Callable[[np.ndarray], np.ndarray]] = None,
        residual_scale: float = 0.18,
    ):
        self.model = model
        self.library = copy.deepcopy(library if library is not None else load_skill_library())
        self.support_u = np.array(self.library.get("support_u", [0.2, 0.2, -0.4, -0.4]), dtype=float)
        self.control_hz = int(control_hz)
        self.dt = 1.0 / self.control_hz
        self.body_id = model.body("body").id
        self.qids = np.array([model.jnt_qposadr[model.joint(s + "_thigh").id] for s in SIDES])
        self.vids = np.array([model.jnt_dofadr[model.joint(s + "_thigh").id] for s in SIDES])
        self.residual_policy = residual_policy
        self.residual_scale = float(residual_scale)

        self.token: str = "kup"
        self.body_pose: Tuple[float, float] = (0.0, 0.0)
        self.gyro_enabled: bool = True
        self.reset_state()

    def reset_state(self, initial_ctrl: Optional[np.ndarray] = None) -> None:
        self.token = "kup"
        self.body_pose = (0.0, 0.0)
        self._last_time = -1.0
        self._tick = -1
        self._cmd_start_time = 0.0
        self._gait_time = 0.0
        self._phase_angle = 0.0
        self._stage_until = 0.0
        self._last_low_posture = False
        self._heading_ref = 0.0
        self._heading_integral = 0.0
        self._current_target = np.zeros(4) if initial_ctrl is None else np.array(initial_ctrl, dtype=float).copy()
        self._base_target = self._current_target.copy()
        self._prev_residual = np.zeros(4, dtype=float)
        self._in_transition = 0.0
        self._active_skill_finished = False
        self.recovery_status: str = "idle"
        self._rec_plan: List[Tuple[float, np.ndarray]] = []
        self._rec_settled_s: float = 0.0

    def set_command(self, token: str, data: Optional[mujoco.MjData] = None, body_pose: Tuple[float, float] = (0.0, 0.0)) -> bool:
        """Switch active skill command. Returns True if token is supported."""
        if token == "krc" and token not in self.library["skills"]:
            # Phase-1 recovery from rest/play-dead smoothly restores stand posture
            token = "kup"
        if token not in self.library["skills"]:
            return False
        now = float(data.time) if data is not None else max(0.0, self._last_time)
        if token == "body_pose":
            self.body_pose = (
                float(np.clip(body_pose[0], -1.0, 1.0)),
                float(np.clip(body_pose[1], -1.0, 1.0)),
            )
            if self.token == "body_pose":
                return True
        else:
            self.body_pose = (0.0, 0.0)
            if token == self.token and not self._active_skill_finished:
                return True

        prev_spec = self.library["skills"].get(self.token, {})
        next_spec = self.library["skills"][token]
        leaving_low = bool(prev_spec.get("low_posture", False))
        entering_gait = next_spec["kind"] == "gait"

        self.token = token
        self._cmd_start_time = now
        self._gait_time = 0.0
        self._active_skill_finished = False
        self._heading_integral = 0.0
        if data is not None:
            self._heading_ref = body_yaw(data, self.body_id)

        if next_spec["kind"] == "recovery":
            self._plan_recovery(data)

        # Stage through neutral support stance when standing up from rest/play-dead/hi into walking
        if leaving_low and entering_gait:
            self._stage_until = now + 0.55
        elif prev_spec.get("kind") == "gait" and entering_gait:
            self._stage_until = now + 0.15
        else:
            self._stage_until = now
        return True

    def _plan_recovery(self, data: Optional[mujoco.MjData]) -> None:
        """Select IMU-feedback recovery keyframes based on current fault orientation."""
        self._rec_settled_s = 0.0
        if data is None:
            self.recovery_status = "normal_stand"
            self._rec_plan = [(0.50, self.support_u.copy())]
            return
        up = float(data.xmat[self.body_id, 8])
        pitch, roll = body_pitch_roll(data, self.body_id)
        p_deg, r_deg = math.degrees(pitch), math.degrees(roll)
        z = float(data.qpos[2])

        if up < -0.5:
            # Geometrically unreachable under scene.xml's +/-1.2 rad clamp (min_tip_z = 11.3 mm > 0)
            self.recovery_status = "unreachable_supine"
            self._rec_plan = [(0.50, np.zeros(4, dtype=float))]
        elif p_deg > 20.0:
            # Stuck pitched nose-up / sitting back on haunches -> active forward rock!
            self.recovery_status = "recovering_butt_sit"
            self._rec_plan = [
                (0.32, np.array([-1.05, -1.05, 1.15, 1.15])),
                (0.35, np.array([0.35, 0.35, 0.25, 0.25])),
                (0.55, self.support_u.copy()),
            ]
        elif p_deg < -20.0:
            # Pitched nose-down (e.g. from handstand or nose dive) -> push front legs forward!
            self.recovery_status = "recovering_nose_down"
            self._rec_plan = [
                (0.35, np.array([1.10, 1.10, -0.50, -0.50])),
                (0.55, self.support_u.copy()),
            ]
        elif abs(r_deg) > 14.0:
            # Side-slumped (e.g. play dead kpd) -> level roll then stand
            self.recovery_status = "recovering_side_slump"
            self._rec_plan = [
                (0.35, np.array([0.40, 0.40, -0.45, -0.45])),
                (0.55, self.support_u.copy()),
            ]
        elif z < 0.036:
            # Belly-flat / deep crouch (e.g. krest or [1.15]*4) -> staged front-balanced rise
            self.recovery_status = "recovering_belly_flat"
            self._rec_plan = [
                (0.35, np.array([0.55, 0.55, -0.45, -0.45])),
                (0.55, self.support_u.copy()),
            ]
        else:
            self.recovery_status = "normal_stand"
            self._rec_plan = [(0.45, self.support_u.copy())]

    def _step_recovery(self, data: mujoco.MjData, elapsed: float, slew: float) -> Tuple[np.ndarray, float, float]:
        if self.recovery_status == "unreachable_supine":
            self._active_skill_finished = True
            return np.zeros(4, dtype=float), 3.0, 0.0
        t_acc = 0.0
        prev_u = self.support_u.copy()
        for dur, tgt in self._rec_plan:
            if elapsed < t_acc + dur:
                frac = float(np.clip((elapsed - t_acc) / max(1e-6, dur), 0.0, 1.0))
                s = frac * frac * (3.0 - 2.0 * frac)
                return (1.0 - s) * prev_u + s * tgt, slew, 0.0
            t_acc += dur
            prev_u = tgt
        up = float(data.xmat[self.body_id, 8])
        z = float(data.qpos[2])
        if up > 0.95 and z > 0.042:
            self._rec_settled_s += self.dt
            if self._rec_settled_s >= 0.25:
                self.recovery_status = "recovered"
                self._active_skill_finished = True
                self.token = "kup"
                self._cmd_start_time = float(data.time)
        return self.support_u.copy(), 3.0, 0.0

    def _compute_base_u(self, data: mujoco.MjData, now: float) -> Tuple[np.ndarray, float, float]:
        """Compute signed logical joint angles u (before ACTUATOR_SIGNS) and slew rate."""
        spec = self.library["skills"][self.token]
        kind = spec["kind"]
        elapsed = max(0.0, now - self._cmd_start_time)

        if now < self._stage_until:
            self._in_transition = 1.0
            return self.support_u.copy(), 3.2, 0.0

        self._in_transition = 0.0

        if kind == "posture":
            u = np.array(spec["u_target"], dtype=float)
            return u, float(spec.get("slew_rad_s", 3.0)), 0.0

        if kind == "recovery":
            return self._step_recovery(data, elapsed, float(spec.get("slew_rad_s", 5.5)))

        if kind == "body_pose":
            base = np.array(spec["base_u"], dtype=float)
            rx, ry = self.body_pose
            # ry > 0 -> nose up (pitch_front_gain, pitch_back_gain)
            # rx > 0 -> roll right (roll_left_gain, roll_right_gain)
            pf = float(spec["pitch_front_gain"]) * ry
            pb = float(spec["pitch_back_gain"]) * ry
            rl = float(spec["roll_left_gain"]) * rx
            rr = float(spec["roll_right_gain"]) * rx
            u = base + np.array([pf + rl, pf + rr, pb + rr, pb + rl], dtype=float)
            return np.clip(u, -1.15, 1.15), float(spec.get("slew_rad_s", 3.5)), 0.0

        if kind == "keyframe":
            frames = spec["keyframes"]
            t_acc = 0.0
            prev_u = self.support_u.copy()
            for kf in frames:
                dur = float(kf["duration_s"])
                tgt = np.array(kf["u_target"], dtype=float)
                if elapsed < t_acc + dur:
                    frac = np.clip((elapsed - t_acc) / max(1e-6, dur), 0.0, 1.0)
                    # Smoothstep interpolation between keyframes
                    s = frac * frac * (3.0 - 2.0 * frac)
                    u = (1.0 - s) * prev_u + s * tgt
                    return u, float(spec.get("slew_rad_s", 4.5)), 0.0
                t_acc += dur
                prev_u = tgt
            # Finished keyframe sequence
            self._active_skill_finished = True
            auto_ret = spec.get("auto_return")
            if auto_ret and auto_ret in self.library["skills"]:
                self.token = auto_ret
                self._cmd_start_time = now
                return self.support_u.copy(), 3.0, 0.0
            return prev_u, float(spec.get("slew_rad_s", 3.0)), 0.0

        if kind == "gait":
            freq = float(spec["frequency_hz"])
            self._gait_time += self.dt
            self._phase_angle = (self._phase_angle + 2.0 * math.pi * freq * self.dt) % (2.0 * math.pi)
            ramp_s = max(0.05, float(spec.get("ramp_seconds", 0.55)))
            ramp = min(1.0, self._gait_time / ramp_s)
            ramp_smooth = ramp * ramp * (3.0 - 2.0 * ramp)

            amps = np.array(spec["amplitude_rad"], dtype=float)
            biases = np.array(spec["bias_rad"], dtype=float)
            phases = np.array(spec["phase_rad"], dtype=float)
            waveform = _eval_waveform(
                self._phase_angle + phases,
                spec.get("waveform", "cosine_duty"),
                float(spec.get("sweep_fraction", 0.5)),
                float(spec.get("harmonic", 0.0)),
                spec.get("endpoint_dwell"),
            )

            # Optional closed-loop yaw/heading stabilization
            steer = 0.0
            h_mode = spec.get("heading_mode", "hold")
            if self.gyro_enabled and h_mode in ("hold", "turn_rate"):
                yaw = body_yaw(data, self.body_id)
                if h_mode == "turn_rate":
                    rate = float(spec.get("target_yaw_rate_rad_s", 0.0))
                    self._heading_ref = wrap_angle(self._heading_ref + rate * self.dt)
                h_err = wrap_angle(yaw - self._heading_ref)
                ki = float(spec.get("heading_ki", 0.0))
                if ki > 0.0:
                    self._heading_integral = float(np.clip(self._heading_integral + ki * h_err * self.dt, -0.25, 0.25))
                kp = float(spec.get("heading_kp", 0.0))
                kd = float(spec.get("heading_kd", 0.0))
                slim = float(spec.get("steering_limit", 0.25))
                steer = float(np.clip(kp * h_err + self._heading_integral + kd * float(data.qvel[5]), -slim, slim))

            profile = spec.get("steering_profile", "amplitude")
            steer_sign = float(spec.get("steering_sign", 1.0))
            if profile == "bias":
                u_gait = biases + steer_sign * steer * ACTUATOR_SIGNS + amps * waveform
            else:
                u_gait = biases + amps * (1.0 + steer_sign * steer * ACTUATOR_SIGNS) * waveform

            u = (1.0 - ramp_smooth) * self.support_u + ramp_smooth * u_gait
            slew = float(spec.get("max_target_speed_rad_s", 6.5))
            return u, slew, self._phase_angle

        raise ValueError(f"Unknown skill kind: {kind}")

    def build_rl_observation(self, data: mujoco.MjData) -> np.ndarray:
        """Build 52D command-conditioned observation vector."""
        rot = data.xmat[self.body_id].reshape(3, 3)
        proj_grav = rot.T @ np.array([0.0, 0.0, -1.0])
        v_loc, w_loc = body_local_velocity(self.model, data, self.body_id)
        q_pos = data.qpos[self.qids]
        q_vel = data.qvel[self.vids] / 10.0
        is_gait = 1.0 if self.library["skills"][self.token]["kind"] == "gait" else 0.0
        cmd_feat = command_features(self.token, self.body_pose)
        obs = np.concatenate((
            proj_grav,                                # 3
            v_loc / 0.10,                             # 3 (v_left, v_fwd, v_up)
            w_loc / 5.0,                              # 3
            q_pos,                                    # 4
            q_vel,                                    # 4
            self._prev_residual,                      # 4
            self._base_target,                        # 4 (physical actuator target)
            np.array([
                math.sin(self._phase_angle),
                math.cos(self._phase_angle),
                is_gait,
                self._in_transition,
            ]),                                       # 4
            cmd_feat,                                 # 15
        )).astype(np.float32)
        return obs

    def step_control(self, data: mujoco.MjData, residual_action: Optional[np.ndarray] = None) -> np.ndarray:
        """Advance control by one 100 Hz tick and write `data.ctrl[:4]`."""
        now = float(data.time)
        # Query optional RL policy BEFORE advancing phase/_base_target so observation
        # matches QuaddleCommandEnv's exact pre-step observation timing!
        res = np.zeros(4, dtype=float)
        if residual_action is not None:
            res = np.clip(np.asarray(residual_action, dtype=float), -1.0, 1.0)
        elif self.residual_policy is not None and self.token in RL_LOCOMOTION_TOKENS:
            obs = self.build_rl_observation(data)
            res = np.clip(np.asarray(self.residual_policy(obs), dtype=float), -1.0, 1.0)

        u_base, slew, _ = self._compute_base_u(data, now)
        phys_base = np.clip(ACTUATOR_SIGNS * u_base, -1.2, 1.2)
        self._base_target = phys_base.copy()

        desired = np.clip(phys_base + self.residual_scale * res, -1.2, 1.2)
        max_delta = slew * self.dt
        self._current_target += np.clip(desired - self._current_target, -max_delta, max_delta)
        self._current_target = np.clip(self._current_target, -1.2, 1.2)
        self._prev_residual = res.copy()
        data.ctrl[:] = self._current_target
        self._last_time = now
        return self._current_target.copy()

    def __call__(self, data: mujoco.MjData) -> None:
        """1 kHz-safe call hook: updates target at `control_hz` and holds between ticks."""
        now = float(data.time)
        if now < self._last_time:
            self.reset_state(data.ctrl)
        tick = int(math.floor(now * self.control_hz + 1e-8))
        if tick != self._tick:
            self._tick = tick
            self.step_control(data)
        else:
            data.ctrl[:] = self._current_target
