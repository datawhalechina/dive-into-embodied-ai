"""Pure-stdlib 1-DoF QDD/DC actuator surrogate model and trajectory generators.

All dynamics are expressed in output-shaft coordinates:

    J * ddq + b * dq + tau_c * tanh(dq / v0) = tau_eff

where:
    tau_eff[k] = clip(tau_cmd[k - d_ticks], -tau_max, tau_max)

This module is strictly a CPU-only teaching surrogate using Python standard
library modules only. All default preset values are idealized synthetic
parameters for system-identification pedagogy, not bench-measured hardware data.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import math
import random
from typing import Callable, Sequence


def require_finite_real(value: object, name: str) -> float:
    """Validate that value is a finite int/float (strictly rejecting bool)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a real number (not bool), got {type(value).__name__}.")
    result = float(value)
    if not math.isfinite(result):
        raise ValueError(f"{name} must be finite, got {value!r}.")
    return result


def require_int(value: object, name: str, *, minimum: int = 0) -> int:
    """Validate that value is an integer >= minimum (strictly rejecting bool)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be an integer (not bool), got {value!r}.")
    if value < minimum:
        raise ValueError(f"{name} must be >= {minimum}, got {value}.")
    return value


def clip_scalar(value: float, lower: float, upper: float) -> float:
    """Clamp scalar value to [lower, upper]."""
    if value < lower:
        return lower
    if value > upper:
        return upper
    return value


@dataclass(frozen=True)
class ActuatorParams:
    """Physical parameters of the 1-DoF output-shaft actuator surrogate."""

    inertia: float  # J [kg*m^2], strictly positive
    viscous_damping: float  # b [N*m*s/rad], >= 0
    coulomb_friction: float  # tau_c [N*m], >= 0
    friction_vel_scale: float = 0.08  # v0 [rad/s], strictly positive
    tau_max: float = 8.0  # torque saturation limit [N*m], strictly positive
    delay_ticks: int = 0  # pure discrete input delay d_ticks >= 0

    def __post_init__(self) -> None:
        j = require_finite_real(self.inertia, "inertia")
        b = require_finite_real(self.viscous_damping, "viscous_damping")
        tau_c = require_finite_real(self.coulomb_friction, "coulomb_friction")
        v0 = require_finite_real(self.friction_vel_scale, "friction_vel_scale")
        tau_max = require_finite_real(self.tau_max, "tau_max")
        delay = require_int(self.delay_ticks, "delay_ticks", minimum=0)
        if j <= 0.0:
            raise ValueError(f"inertia must be > 0, got {j}.")
        if b < 0.0:
            raise ValueError(f"viscous_damping must be >= 0, got {b}.")
        if tau_c < 0.0:
            raise ValueError(f"coulomb_friction must be >= 0, got {tau_c}.")
        if v0 <= 0.0:
            raise ValueError(f"friction_vel_scale must be > 0, got {v0}.")
        if tau_max <= 0.0:
            raise ValueError(f"tau_max must be > 0, got {tau_max}.")
        object.__setattr__(self, "inertia", j)
        object.__setattr__(self, "viscous_damping", b)
        object.__setattr__(self, "coulomb_friction", tau_c)
        object.__setattr__(self, "friction_vel_scale", v0)
        object.__setattr__(self, "tau_max", tau_max)
        object.__setattr__(self, "delay_ticks", delay)


@dataclass(frozen=True)
class SensorNoiseConfig:
    """Zero-mean Gaussian measurement noise standard deviations."""

    q_std: float = 0.0  # rad
    dq_std: float = 0.0  # rad/s
    tau_std: float = 0.0  # N*m

    def __post_init__(self) -> None:
        q_s = require_finite_real(self.q_std, "q_std")
        dq_s = require_finite_real(self.dq_std, "dq_std")
        tau_s = require_finite_real(self.tau_std, "tau_std")
        if q_s < 0.0 or dq_s < 0.0 or tau_s < 0.0:
            raise ValueError("Sensor noise standard deviations must be >= 0.")
        object.__setattr__(self, "q_std", q_s)
        object.__setattr__(self, "dq_std", dq_s)
        object.__setattr__(self, "tau_std", tau_s)


@dataclass(frozen=True)
class SimulationTrace:
    """Deterministic time-series output from a 1-DoF actuator simulation."""

    dt: float
    substeps: int
    t: tuple[float, ...]
    q_ref: tuple[float, ...]
    dq_ref: tuple[float, ...]
    ddq_ref: tuple[float, ...]
    q_true: tuple[float, ...]
    dq_true: tuple[float, ...]
    q_meas: tuple[float, ...]
    dq_meas: tuple[float, ...]
    tau_cmd: tuple[float, ...]
    tau_delayed: tuple[float, ...]
    tau_eff: tuple[float, ...]
    tau_meas: tuple[float, ...]
    saturated: tuple[bool, ...]


class DiscreteDelayQueue:
    """FIFO discrete input delay queue with capacity d_ticks + 1.

    At control tick k, pushing u[k] and reading the head element yields
    u[k - d_ticks] for k >= d_ticks and the initial fill value for k < d_ticks.
    """

    def __init__(self, delay_ticks: int, fill_value: float = 0.0) -> None:
        self._delay_ticks = require_int(delay_ticks, "delay_ticks", minimum=0)
        fill = require_finite_real(fill_value, "fill_value")
        self._buffer: deque[float] = deque(maxlen=self._delay_ticks + 1)
        self.reset(fill)

    @property
    def delay_ticks(self) -> int:
        return self._delay_ticks

    @property
    def capacity(self) -> int:
        return self._delay_ticks + 1

    def reset(self, fill_value: float = 0.0) -> None:
        fill = require_finite_real(fill_value, "fill_value")
        self._buffer.clear()
        for _ in range(self._delay_ticks + 1):
            self._buffer.append(fill)

    def push_and_pop(self, value: float) -> float:
        u = require_finite_real(value, "value")
        self._buffer.append(u)
        return self._buffer[0]


def smooth_friction(dq: float, tau_c: float, v0: float) -> float:
    """Smooth regularized Coulomb friction torque tau_c * tanh(dq / v0)."""
    return tau_c * math.tanh(dq / v0)


def actuator_accel(q_dot: float, tau_eff: float, params: ActuatorParams) -> float:
    """Compute output-shaft angular acceleration ddq for constant tau_eff."""
    tau_fric = smooth_friction(q_dot, params.coulomb_friction, params.friction_vel_scale)
    return (tau_eff - params.viscous_damping * q_dot - tau_fric) / params.inertia


def inverse_dynamics_torque(
    dq: float,
    ddq: float,
    inertia: float,
    viscous_damping: float,
    coulomb_friction: float,
    friction_vel_scale: float,
) -> float:
    """Evaluate J * ddq + b * dq + tau_c * tanh(dq / v0) with finite checks."""
    j = require_finite_real(inertia, "inertia")
    b = require_finite_real(viscous_damping, "viscous_damping")
    tau_c = require_finite_real(coulomb_friction, "coulomb_friction")
    v0 = require_finite_real(friction_vel_scale, "friction_vel_scale")
    vel = require_finite_real(dq, "dq")
    acc = require_finite_real(ddq, "ddq")
    if v0 <= 0.0:
        raise ValueError(f"friction_vel_scale must be > 0, got {v0}.")
    return j * acc + b * vel + smooth_friction(vel, tau_c, v0)


def rk4_step_zoh(
    q: float,
    dq: float,
    tau_eff: float,
    params: ActuatorParams,
    dt: float,
    substeps: int = 8,
) -> tuple[float, float]:
    """Integrate the 1-DoF actuator ODE over one control step with ZOH tau_eff."""
    q_cur = require_finite_real(q, "q")
    dq_cur = require_finite_real(dq, "dq")
    tau = require_finite_real(tau_eff, "tau_eff")
    step_dt = require_finite_real(dt, "dt")
    n_sub = require_int(substeps, "substeps", minimum=1)
    if step_dt <= 0.0:
        raise ValueError(f"dt must be > 0, got {step_dt}.")
    h = step_dt / float(n_sub)
    half_h = 0.5 * h
    sixth_h = h / 6.0
    for _ in range(n_sub):
        k1_q = dq_cur
        k1_dq = actuator_accel(dq_cur, tau, params)

        dq2 = dq_cur + half_h * k1_dq
        k2_q = dq2
        k2_dq = actuator_accel(dq2, tau, params)

        dq3 = dq_cur + half_h * k2_dq
        k3_q = dq3
        k3_dq = actuator_accel(dq3, tau, params)

        dq4 = dq_cur + h * k3_dq
        k4_q = dq4
        k4_dq = actuator_accel(dq4, tau, params)

        q_cur += sixth_h * (k1_q + 2.0 * k2_q + 2.0 * k3_q + k4_q)
        dq_cur += sixth_h * (k1_dq + 2.0 * k2_dq + 2.0 * k3_dq + k4_dq)
    if not (math.isfinite(q_cur) and math.isfinite(dq_cur)):
        raise ValueError("RK4 integration produced non-finite state.")
    return q_cur, dq_cur


ReferenceFn = Callable[[float], tuple[float, float, float]]


def make_multisine_reference(
    components: Sequence[tuple[float, float, float]],
    offset: float = 0.0,
) -> ReferenceFn:
    """Create a rich smooth multi-sine reference (q_ref, dq_ref, ddq_ref).

    Each component tuple is (amplitude_rad, frequency_hz, phase_rad).
    """
    if len(components) == 0:
        raise ValueError("components must be non-empty.")
    parsed: list[tuple[float, float, float]] = []
    for idx, comp in enumerate(components):
        if len(comp) != 3:
            raise ValueError(f"components[{idx}] must have length 3.")
        amp = require_finite_real(comp[0], f"components[{idx}].amp")
        freq = require_finite_real(comp[1], f"components[{idx}].freq")
        phase = require_finite_real(comp[2], f"components[{idx}].phase")
        if freq < 0.0:
            raise ValueError(f"components[{idx}].freq must be >= 0, got {freq}.")
        parsed.append((amp, 2.0 * math.pi * freq, phase))
    q0 = require_finite_real(offset, "offset")

    def ref(t: float) -> tuple[float, float, float]:
        time_s = require_finite_real(t, "t")
        q_val = q0
        dq_val = 0.0
        ddq_val = 0.0
        for amp, omega, phase in parsed:
            arg = omega * time_s + phase
            s = math.sin(arg)
            c = math.cos(arg)
            q_val += amp * s
            dq_val += amp * omega * c
            ddq_val -= amp * omega * omega * s
        return q_val, dq_val, ddq_val

    return ref


def make_poor_excitation_reference(
    speed_rad_s: float = 0.65,
    start_q: float = -1.2,
    wobble_amp: float = 0.0,
    wobble_freq_hz: float = 0.15,
) -> ReferenceFn:
    """Create a slow near-constant-velocity ramp trajectory (poor excitation).

    Constant positive velocity makes ddq ~ 0 and dq ~ const * tanh(dq / v0),
    producing severe collinearity across the (ddq, dq, tanh(dq / v0)) columns.
    """
    v = require_finite_real(speed_rad_s, "speed_rad_s")
    q0 = require_finite_real(start_q, "start_q")
    amp = require_finite_real(wobble_amp, "wobble_amp")
    freq = require_finite_real(wobble_freq_hz, "wobble_freq_hz")
    if freq < 0.0:
        raise ValueError(f"wobble_freq_hz must be >= 0, got {freq}.")
    omega = 2.0 * math.pi * freq

    def ref(t: float) -> tuple[float, float, float]:
        time_s = require_finite_real(t, "t")
        arg = omega * time_s
        q_val = q0 + v * time_s + amp * math.sin(arg)
        dq_val = v + amp * omega * math.cos(arg)
        ddq_val = -amp * omega * omega * math.sin(arg)
        return q_val, dq_val, ddq_val

    return ref


def generate_rich_id_reference(*, scale: float = 1.0) -> ReferenceFn:
    """Standard rich multi-sine identification reference trajectory."""
    s = require_finite_real(scale, "scale")
    if s <= 0.0:
        raise ValueError(f"scale must be > 0, got {s}.")
    return make_multisine_reference(
        components=(
            (0.42 * s, 0.37, 0.15),
            (0.24 * s, 0.89, 1.05),
            (0.13 * s, 1.73, 2.20),
            (0.065 * s, 2.91, 0.60),
        ),
        offset=0.0,
    )


def generate_holdout_reference(*, scale: float = 1.0) -> ReferenceFn:
    """Independent held-out validation reference trajectory (distinct spectrum)."""
    s = require_finite_real(scale, "scale")
    if s <= 0.0:
        raise ValueError(f"scale must be > 0, got {s}.")
    return make_multisine_reference(
        components=(
            (0.36 * s, 0.43, 0.90),
            (0.20 * s, 1.11, 2.45),
            (0.11 * s, 2.07, 0.35),
            (0.05 * s, 3.17, 1.70),
        ),
        offset=0.08 * s,
    )


def simulate_actuator(
    params: ActuatorParams,
    reference_fn: ReferenceFn,
    *,
    n_steps: int,
    dt: float = 0.005,
    substeps: int = 8,
    kp: float = 14.0,
    kd: float = 0.85,
    ff_params: tuple[float, float, float] | None = None,
    ff_lead_ticks: int = 0,
    noise: SensorNoiseConfig | None = None,
    seed: int = 0,
    q0: float | None = None,
    dq0: float | None = None,
    sat_tol: float = 1e-9,
    torque_disturbance_fn: Callable[[float], float] | None = None,
) -> SimulationTrace:
    """Run closed-loop PD (+ optional inverse-dynamics FF) simulation.

    Measurements (q_meas, dq_meas, tau_meas) are sampled with a dedicated
    deterministic random.Random(seed). Note that `tau_meas` records the
    commanded torque proxy plus shaft-side current/torque noise; during
    saturation experiments, the unclipped command intentionally diverges from
    the physically saturated `tau_eff` so SysID can diagnose clipping bias.
    """
    steps = require_int(n_steps, "n_steps", minimum=5)
    step_dt = require_finite_real(dt, "dt")
    n_sub = require_int(substeps, "substeps", minimum=1)
    kp_v = require_finite_real(kp, "kp")
    kd_v = require_finite_real(kd, "kd")
    lead = require_int(ff_lead_ticks, "ff_lead_ticks", minimum=0)
    seed_i = require_int(seed, "seed", minimum=0)
    tol = require_finite_real(sat_tol, "sat_tol")
    if step_dt <= 0.0:
        raise ValueError(f"dt must be > 0, got {step_dt}.")
    if kp_v < 0.0 or kd_v < 0.0:
        raise ValueError("PD gains kp and kd must be >= 0.")
    if tol < 0.0:
        raise ValueError(f"sat_tol must be >= 0, got {tol}.")

    if ff_params is not None:
        if len(ff_params) != 3:
            raise ValueError("ff_params must be a 3-tuple (J, b, tau_c).")
        ff_j = require_finite_real(ff_params[0], "ff_params.J")
        ff_b = require_finite_real(ff_params[1], "ff_params.b")
        ff_tc = require_finite_real(ff_params[2], "ff_params.tau_c")
    else:
        ff_j = ff_b = ff_tc = 0.0

    noise_cfg = SensorNoiseConfig() if noise is None else noise
    rng = random.Random(seed_i)
    delay_q = DiscreteDelayQueue(params.delay_ticks, fill_value=0.0)

    q_ref0, dq_ref0, _ = reference_fn(0.0)
    q_cur = require_finite_real(q_ref0 if q0 is None else q0, "q0")
    dq_cur = require_finite_real(dq_ref0 if dq0 is None else dq0, "dq0")

    t_list: list[float] = []
    qr_list: list[float] = []
    dqr_list: list[float] = []
    ddqr_list: list[float] = []
    qt_list: list[float] = []
    dqt_list: list[float] = []
    qm_list: list[float] = []
    dqm_list: list[float] = []
    tc_list: list[float] = []
    td_list: list[float] = []
    te_list: list[float] = []
    tm_list: list[float] = []
    sat_list: list[bool] = []

    for k in range(steps):
        t_k = k * step_dt
        q_r, dq_r, ddq_r = reference_fn(t_k)
        q_r = require_finite_real(q_r, "q_ref")
        dq_r = require_finite_real(dq_r, "dq_ref")
        ddq_r = require_finite_real(ddq_r, "ddq_ref")

        q_m = q_cur + (rng.gauss(0.0, noise_cfg.q_std) if noise_cfg.q_std > 0.0 else 0.0)
        dq_m = dq_cur + (rng.gauss(0.0, noise_cfg.dq_std) if noise_cfg.dq_std > 0.0 else 0.0)
        tau_noise = rng.gauss(0.0, noise_cfg.tau_std) if noise_cfg.tau_std > 0.0 else 0.0

        tau_ff = 0.0
        if ff_params is not None:
            t_ff = (k + lead) * step_dt
            _, dq_ff, ddq_ff = reference_fn(t_ff)
            tau_ff = inverse_dynamics_torque(
                dq_ff, ddq_ff, ff_j, ff_b, ff_tc, params.friction_vel_scale
            )

        tau_dist = 0.0
        if torque_disturbance_fn is not None:
            tau_dist = require_finite_real(torque_disturbance_fn(t_k), "torque_disturbance")

        tau_cmd = kp_v * (q_r - q_m) + kd_v * (dq_r - dq_m) + tau_ff + tau_dist
        tau_delayed = delay_q.push_and_pop(tau_cmd)
        tau_eff = clip_scalar(tau_delayed, -params.tau_max, params.tau_max)
        is_sat = abs(tau_delayed) >= (params.tau_max - tol)
        tau_m = tau_delayed + tau_noise

        t_list.append(t_k)
        qr_list.append(q_r)
        dqr_list.append(dq_r)
        ddqr_list.append(ddq_r)
        qt_list.append(q_cur)
        dqt_list.append(dq_cur)
        qm_list.append(q_m)
        dqm_list.append(dq_m)
        tc_list.append(tau_cmd)
        td_list.append(tau_delayed)
        te_list.append(tau_eff)
        tm_list.append(tau_m)
        sat_list.append(is_sat)

        q_cur, dq_cur = rk4_step_zoh(q_cur, dq_cur, tau_eff, params, step_dt, substeps=n_sub)

    return SimulationTrace(
        dt=step_dt,
        substeps=n_sub,
        t=tuple(t_list),
        q_ref=tuple(qr_list),
        dq_ref=tuple(dqr_list),
        ddq_ref=tuple(ddqr_list),
        q_true=tuple(qt_list),
        dq_true=tuple(dqt_list),
        q_meas=tuple(qm_list),
        dq_meas=tuple(dqm_list),
        tau_cmd=tuple(tc_list),
        tau_delayed=tuple(td_list),
        tau_eff=tuple(te_list),
        tau_meas=tuple(tm_list),
        saturated=tuple(sat_list),
    )
