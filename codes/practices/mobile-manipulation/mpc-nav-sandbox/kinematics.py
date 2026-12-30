"""2D unicycle / differential-drive kinematics and hard constraint projection.

Pure Python 3 standard library module for teaching and deterministic regression
testing. Provides midpoint (RK2) discrete integration, heading normalization,
velocity/acceleration box projection, and safe ramp deceleration.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

TEACHING_DISCLAIMER = (
    "Teaching-only pure-CPU 2D kinematic MPC/MPPI sandbox (zero external "
    "dependencies). It CANNOT replace Nav2 MPPIController, Crocoddyl/Pinocchio "
    "whole-body dynamics, full contact simulation, certified safety PLCs, or "
    "hardware E-stop/STO circuits for real-world robots."
)


def require_finite(value: object, name: str) -> float:
    """Validate that ``value`` is a finite real number (rejecting bools)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite real number, got {type(value).__name__}")
    num = float(value)
    if not math.isfinite(num):
        raise ValueError(f"{name} must be finite, got {value!r}")
    return num


def require_positive_int(value: object, name: str) -> int:
    """Validate that ``value`` is a strictly positive integer (rejecting bools)."""
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{name} must be a positive int, got {value!r}")
    return value


def clamp(value: float, lower: float, upper: float) -> float:
    """Clamp ``value`` into ``[lower, upper]``."""
    if value < lower:
        return lower
    if value > upper:
        return upper
    return value


def wrap_angle(theta: float) -> float:
    """Normalize an angle in radians into ``(-pi, pi]``."""
    theta_f = require_finite(theta, "theta")
    wrapped = math.atan2(math.sin(theta_f), math.cos(theta_f))
    if wrapped <= -math.pi:
        return math.pi
    return wrapped


def angle_diff(target: float, source: float) -> float:
    """Return shortest signed angular error ``wrap_angle(target - source)``."""
    return wrap_angle(require_finite(target, "target") - require_finite(source, "source"))


@dataclass(frozen=True)
class State2D:
    """Planar robot pose and currently executed body-frame velocities."""

    x: float
    y: float
    theta: float
    v: float = 0.0
    omega: float = 0.0

    def __post_init__(self) -> None:
        object.__setattr__(self, "x", require_finite(self.x, "x"))
        object.__setattr__(self, "y", require_finite(self.y, "y"))
        object.__setattr__(self, "theta", wrap_angle(self.theta))
        object.__setattr__(self, "v", require_finite(self.v, "v"))
        object.__setattr__(self, "omega", require_finite(self.omega, "omega"))


@dataclass(frozen=True)
class Control2D:
    """Linear and angular velocity command ``(v [m/s], omega [rad/s])``."""

    v: float
    omega: float

    def __post_init__(self) -> None:
        object.__setattr__(self, "v", require_finite(self.v, "v"))
        object.__setattr__(self, "omega", require_finite(self.omega, "omega"))


@dataclass(frozen=True)
class ChassisLimits:
    """Hard velocity, acceleration, footprint radius, and timestep limits."""

    v_min: float = -0.2
    v_max: float = 0.8
    omega_max: float = 1.6
    a_lin_max: float = 1.2
    a_ang_max: float = 2.8
    robot_radius: float = 0.25
    dt: float = 0.1
    wheelbase: float = 0.40

    def __post_init__(self) -> None:
        v_min = require_finite(self.v_min, "v_min")
        v_max = require_finite(self.v_max, "v_max")
        omega_max = require_finite(self.omega_max, "omega_max")
        a_lin_max = require_finite(self.a_lin_max, "a_lin_max")
        a_ang_max = require_finite(self.a_ang_max, "a_ang_max")
        robot_radius = require_finite(self.robot_radius, "robot_radius")
        dt = require_finite(self.dt, "dt")
        wheelbase = require_finite(self.wheelbase, "wheelbase")

        if v_min > v_max:
            raise ValueError(f"v_min ({v_min}) must be <= v_max ({v_max})")
        if omega_max <= 0.0:
            raise ValueError(f"omega_max must be > 0, got {omega_max}")
        if a_lin_max <= 0.0 or a_ang_max <= 0.0:
            raise ValueError("acceleration limits must be > 0")
        if robot_radius <= 0.0:
            raise ValueError(f"robot_radius must be > 0, got {robot_radius}")
        if dt <= 0.0:
            raise ValueError(f"dt must be > 0, got {dt}")
        if wheelbase <= 0.0:
            raise ValueError(f"wheelbase must be > 0, got {wheelbase}")

        object.__setattr__(self, "v_min", v_min)
        object.__setattr__(self, "v_max", v_max)
        object.__setattr__(self, "omega_max", omega_max)
        object.__setattr__(self, "a_lin_max", a_lin_max)
        object.__setattr__(self, "a_ang_max", a_ang_max)
        object.__setattr__(self, "robot_radius", robot_radius)
        object.__setattr__(self, "dt", dt)
        object.__setattr__(self, "wheelbase", wheelbase)


def project_control(u: Control2D, prev_u: Control2D, limits: ChassisLimits) -> Control2D:
    """Project command onto hard velocity box and acceleration slew ramp."""
    dv_max = limits.a_lin_max * limits.dt
    dw_max = limits.a_ang_max * limits.dt

    v_box = clamp(u.v, limits.v_min, limits.v_max)
    w_box = clamp(u.omega, -limits.omega_max, limits.omega_max)

    v_ramp = clamp(v_box, prev_u.v - dv_max, prev_u.v + dv_max)
    w_ramp = clamp(w_box, prev_u.omega - dw_max, prev_u.omega + dw_max)

    v_safe = clamp(v_ramp, limits.v_min, limits.v_max)
    w_safe = clamp(w_ramp, -limits.omega_max, limits.omega_max)
    return Control2D(v_safe, w_safe)


def safe_decelerate_control(prev_u: Control2D, limits: ChassisLimits) -> Control2D:
    """Compute a smooth zero-velocity braking command within slew limits."""
    return project_control(Control2D(0.0, 0.0), prev_u, limits)


def compute_wheel_speeds(u: Control2D, wheelbase: float) -> tuple[float, float]:
    """Map chassis ``(v, omega)`` to differential-drive ``(v_left, v_right)``."""
    L = require_finite(wheelbase, "wheelbase")
    if L <= 0.0:
        raise ValueError("wheelbase must be > 0")
    half = 0.5 * u.omega * L
    return (u.v - half, u.v + half)


def step_unicycle(state: State2D, raw_u: Control2D, limits: ChassisLimits) -> State2D:
    """Advance unicycle state one step using midpoint (RK2) integration."""
    u = project_control(raw_u, Control2D(state.v, state.omega), limits)
    dt = limits.dt
    theta_mid = state.theta + 0.5 * u.omega * dt
    x_next = state.x + u.v * math.cos(theta_mid) * dt
    y_next = state.y + u.v * math.sin(theta_mid) * dt
    theta_next = wrap_angle(state.theta + u.omega * dt)
    return State2D(x=x_next, y=y_next, theta=theta_next, v=u.v, omega=u.omega)


def rollout_unicycle(
    state: State2D,
    controls: Sequence[Control2D],
    limits: ChassisLimits,
) -> list[State2D]:
    """Roll out a sequence of commands strictly under ``limits``."""
    cur = state
    trajectory: list[State2D] = []
    for raw_u in controls:
        cur = step_unicycle(cur, raw_u, limits)
        trajectory.append(cur)
    return trajectory


def check_limits_invariant(
    states: Sequence[State2D],
    limits: ChassisLimits,
    tol: float = 1e-9,
) -> tuple[bool, dict[str, float]]:
    """Verify velocity and step-to-step acceleration bounds along a trajectory."""
    max_abs_v = 0.0
    max_abs_omega = 0.0
    max_lin_accel = 0.0
    max_ang_accel = 0.0
    ok = True

    for idx, st in enumerate(states):
        max_abs_v = max(max_abs_v, abs(st.v))
        max_abs_omega = max(max_abs_omega, abs(st.omega))
        if st.v < limits.v_min - tol or st.v > limits.v_max + tol:
            ok = False
        if abs(st.omega) > limits.omega_max + tol:
            ok = False
        if idx > 0:
            prev = states[idx - 1]
            a_lin = abs(st.v - prev.v) / limits.dt
            a_ang = abs(st.omega - prev.omega) / limits.dt
            max_lin_accel = max(max_lin_accel, a_lin)
            max_ang_accel = max(max_ang_accel, a_ang)
            if a_lin > limits.a_lin_max + tol or a_ang > limits.a_ang_max + tol:
                ok = False

    return ok, {
        "max_abs_v": max_abs_v,
        "max_abs_omega": max_abs_omega,
        "max_lin_accel": max_lin_accel,
        "max_ang_accel": max_ang_accel,
    }
