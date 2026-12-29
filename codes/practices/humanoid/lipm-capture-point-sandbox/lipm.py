"""Pure Python 3 standard-library 2D Linear Inverted Pendulum Model (LIPM) core.

Right-handed frame (aligned with the repository balance-control tutorial):
  +x: forward (sagittal plane)
  +y: left    (coronal / lateral plane)
  +z: up      (gravity g = [0, 0, -g]^T)

Zero third-party dependencies.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Dict, Tuple

GRAVITY = 9.81


@dataclass(frozen=True)
class RobotParams:
    """Parameters for a constant-height decoupled 2D LIPM biped model.

    Provenance is recorded explicitly in ``source_note`` so repository-cited
    geometry values are never conflated with illustrative example parameters.
    """

    name: str
    z_c: float
    mass: float
    foot_x_min: float
    foot_x_max: float
    foot_y_half: float
    max_angular_momentum_rate_y: float
    max_angular_momentum_rate_x: float
    max_angular_momentum_y: float
    max_angular_momentum_x: float
    nominal_step_width: float
    min_step_width: float
    max_step_length: float
    max_step_width: float
    step_duration: float
    friction_coeff: float
    source_note: str

    def __post_init__(self) -> None:
        if self.z_c <= 0.0 or not math.isfinite(self.z_c):
            raise ValueError(f"z_c must be positive and finite, got {self.z_c}")
        if self.mass <= 0.0 or not math.isfinite(self.mass):
            raise ValueError(f"mass must be positive and finite, got {self.mass}")
        if not (self.foot_x_min < 0.0 < self.foot_x_max):
            raise ValueError("foot_x_min < 0 < foot_x_max must hold around the ankle origin")
        if self.foot_y_half <= 0.0:
            raise ValueError("foot_y_half must be positive")
        if self.min_step_width <= 0.0 or self.min_step_width > self.max_step_width:
            raise ValueError("0 < min_step_width <= max_step_width must hold")
        if self.max_step_length <= 0.0 or self.step_duration <= 0.0:
            raise ValueError("max_step_length and step_duration must be positive")
        if self.friction_coeff <= 0.0:
            raise ValueError("friction_coeff must be positive")

    @property
    def omega_0(self) -> float:
        return compute_omega_0(self.z_c)

    @property
    def time_constant(self) -> float:
        return 1.0 / self.omega_0

    @property
    def cmp_offset_x_max(self) -> float:
        return self.max_angular_momentum_rate_y / (self.mass * GRAVITY)

    @property
    def cmp_offset_y_max(self) -> float:
        return self.max_angular_momentum_rate_x / (self.mass * GRAVITY)

    @property
    def angular_momentum_duration_y(self) -> float:
        if self.max_angular_momentum_rate_y <= 0.0:
            return 0.0
        return self.max_angular_momentum_y / self.max_angular_momentum_rate_y

    @property
    def angular_momentum_duration_x(self) -> float:
        if self.max_angular_momentum_rate_x <= 0.0:
            return 0.0
        return self.max_angular_momentum_x / self.max_angular_momentum_rate_x


ROBOT_PRESETS: Dict[str, RobotParams] = {
    "g1_scale": RobotParams(
        name="g1_scale",
        z_c=0.78,
        mass=35.0,
        foot_x_min=-0.070,
        foot_x_max=0.130,
        foot_y_half=0.045,
        max_angular_momentum_rate_y=60.0,
        max_angular_momentum_rate_x=35.0,
        max_angular_momentum_y=12.0,
        max_angular_momentum_x=7.0,
        nominal_step_width=0.18,
        min_step_width=0.12,
        max_step_length=0.45,
        max_step_width=0.40,
        step_duration=0.30,
        friction_coeff=0.70,
        source_note=(
            "z_c=0.78 m cited from docs/practices/humanoid/balance-control/placeholder.md "
            "(Unitree G1 pelvis height approx 0.78 m). All remaining mass, foot, "
            "angular-momentum, stride, swing-duration, and friction values are idealized "
            "illustrative example parameters (not hardware-calibrated)."
        ),
    ),
    "microduck_scale": RobotParams(
        name="microduck_scale",
        z_c=0.115,
        mass=0.85,
        foot_x_min=-0.020,
        foot_x_max=0.035,
        foot_y_half=0.022,
        max_angular_momentum_rate_y=0.20,
        max_angular_momentum_rate_x=0.12,
        max_angular_momentum_y=0.020,
        max_angular_momentum_x=0.012,
        nominal_step_width=0.06,
        min_step_width=0.04,
        max_step_length=0.09,
        max_step_width=0.12,
        step_duration=0.16,
        friction_coeff=0.70,
        source_note=(
            "z_c=0.115 m cited from docs/practices/humanoid/balance-control/placeholder.md; "
            "foot_x_min=-0.020 m cited from microduck_velocity_env_cfg.py (heel is 20 mm "
            "behind the ankle). All remaining mass, toe, angular-momentum, stride, "
            "swing-duration, and friction values are idealized illustrative example parameters "
            "(not hardware-calibrated)."
        ),
    ),
}


def get_robot_preset(name: str) -> RobotParams:
    if name not in ROBOT_PRESETS:
        raise ValueError(f"Unknown robot preset {name!r}; expected one of {sorted(ROBOT_PRESETS)}")
    return ROBOT_PRESETS[name]


@dataclass(frozen=True)
class LipmState:
    """Instantaneous 2D LIPM state with centroidal angular momentum (L_x, L_y)."""

    x: float = 0.0
    y: float = 0.0
    dx: float = 0.0
    dy: float = 0.0
    L_x: float = 0.0
    L_y: float = 0.0

    def dcm(self, omega_0: float) -> Tuple[float, float]:
        return compute_dcm(self.x, self.dx, omega_0), compute_dcm(self.y, self.dy, omega_0)

    def with_velocity_impulse(self, dv_x: float, dv_y: float) -> "LipmState":
        return LipmState(
            x=self.x,
            y=self.y,
            dx=self.dx + dv_x,
            dy=self.dy + dv_y,
            L_x=self.L_x,
            L_y=self.L_y,
        )


def compute_omega_0(z_c: float, g: float = GRAVITY) -> float:
    if z_c <= 0.0 or g <= 0.0:
        raise ValueError("z_c and g must be positive")
    return math.sqrt(g / z_c)


def compute_dcm(pos: float, vel: float, omega_0: float) -> float:
    """Instantaneous Capture Point (ICP / DCM): xi = x + x_dot / omega_0."""
    return pos + vel / omega_0


def compute_cmp(
    cop_x: float,
    cop_y: float,
    L_dot_x: float,
    L_dot_y: float,
    mass: float,
    g: float = GRAVITY,
) -> Tuple[float, float]:
    """Centroidal Moment Pivot (CMP) obeying right-hand rule (+x fwd, +y left, +z up):

      p_cmp_x = p_x + L_dot_y / (m * g)
      p_cmp_y = p_y - L_dot_x / (m * g)
    """
    mg = mass * g
    return cop_x + L_dot_y / mg, cop_y - L_dot_x / mg


def effective_pivot(
    cmp_x: float,
    cmp_y: float,
    force_ext_x: float,
    force_ext_y: float,
    mass: float,
    omega_0: float,
) -> Tuple[float, float]:
    """Fold a constant horizontal external force F_ext into an equivalent pivot p_eff.

    x_ddot = omega_0^2 * (x - p_cmp_x) + F_ext_x / m
           = omega_0^2 * (x - (p_cmp_x - F_ext_x / (m * omega_0^2)))
    """
    denom = mass * omega_0 * omega_0
    return cmp_x - force_ext_x / denom, cmp_y - force_ext_y / denom


def _zoh_1d(pos: float, vel: float, pivot: float, omega_0: float, dt: float) -> Tuple[float, float]:
    wdt = omega_0 * dt
    ch = math.cosh(wdt)
    sh = math.sinh(wdt)
    rel = pos - pivot
    next_pos = pivot + ch * rel + (sh / omega_0) * vel
    next_vel = omega_0 * sh * rel + ch * vel
    return next_pos, next_vel


def step_zoh(
    state: LipmState,
    cop_x: float,
    cop_y: float,
    params: RobotParams,
    dt: float,
    *,
    L_dot_x: float = 0.0,
    L_dot_y: float = 0.0,
    force_ext_x: float = 0.0,
    force_ext_y: float = 0.0,
    g: float = GRAVITY,
) -> LipmState:
    """Exact analytic Zero-Order Hold (ZOH) integration over dt."""
    if dt < 0.0 or not math.isfinite(dt):
        raise ValueError(f"dt must be non-negative and finite, got {dt}")
    if dt == 0.0:
        return state
    omega_0 = compute_omega_0(params.z_c, g)
    cmp_x, cmp_y = compute_cmp(cop_x, cop_y, L_dot_x, L_dot_y, params.mass, g)
    peff_x, peff_y = effective_pivot(cmp_x, cmp_y, force_ext_x, force_ext_y, params.mass, omega_0)
    next_x, next_dx = _zoh_1d(state.x, state.dx, peff_x, omega_0, dt)
    next_y, next_dy = _zoh_1d(state.y, state.dy, peff_y, omega_0, dt)
    return LipmState(
        x=next_x,
        y=next_y,
        dx=next_dx,
        dy=next_dy,
        L_x=state.L_x + L_dot_x * dt,
        L_y=state.L_y + L_dot_y * dt,
    )


def _rk4_1d(pos: float, vel: float, pivot: float, omega_0_sq: float, dt: float) -> Tuple[float, float]:
    def acc(p: float) -> float:
        return omega_0_sq * (p - pivot)

    k1_p, k1_v = vel, acc(pos)
    k2_p, k2_v = vel + 0.5 * dt * k1_v, acc(pos + 0.5 * dt * k1_p)
    k3_p, k3_v = vel + 0.5 * dt * k2_v, acc(pos + 0.5 * dt * k2_p)
    k4_p, k4_v = vel + dt * k3_v, acc(pos + dt * k3_p)
    next_p = pos + (dt / 6.0) * (k1_p + 2.0 * k2_p + 2.0 * k3_p + k4_p)
    next_v = vel + (dt / 6.0) * (k1_v + 2.0 * k2_v + 2.0 * k3_v + k4_v)
    return next_p, next_v


def step_rk4(
    state: LipmState,
    cop_x: float,
    cop_y: float,
    params: RobotParams,
    dt: float,
    *,
    L_dot_x: float = 0.0,
    L_dot_y: float = 0.0,
    force_ext_x: float = 0.0,
    force_ext_y: float = 0.0,
    substeps: int = 1,
    g: float = GRAVITY,
) -> LipmState:
    """Classical 4th-order Runge-Kutta reference integrator."""
    if dt < 0.0 or not math.isfinite(dt):
        raise ValueError(f"dt must be non-negative and finite, got {dt}")
    if substeps < 1:
        raise ValueError("substeps must be >= 1")
    if dt == 0.0:
        return state
    omega_0 = compute_omega_0(params.z_c, g)
    omega_0_sq = omega_0 * omega_0
    cmp_x, cmp_y = compute_cmp(cop_x, cop_y, L_dot_x, L_dot_y, params.mass, g)
    peff_x, peff_y = effective_pivot(cmp_x, cmp_y, force_ext_x, force_ext_y, params.mass, omega_0)
    h = dt / substeps
    x, dx = state.x, state.dx
    y, dy = state.y, state.dy
    for _ in range(substeps):
        x, dx = _rk4_1d(x, dx, peff_x, omega_0_sq, h)
        y, dy = _rk4_1d(y, dy, peff_y, omega_0_sq, h)
    return LipmState(
        x=x,
        y=y,
        dx=dx,
        dy=dy,
        L_x=state.L_x + L_dot_x * dt,
        L_y=state.L_y + L_dot_y * dt,
    )


def clamp_cop_to_rect(
    cop_x: float,
    cop_y: float,
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
) -> Tuple[float, float]:
    return (
        min(max(cop_x, x_min), x_max),
        min(max(cop_y, y_min), y_max),
    )


def clamp_cop_to_foot(
    cop_x: float,
    cop_y: float,
    foot_x: float,
    foot_y: float,
    params: RobotParams,
) -> Tuple[float, float]:
    return clamp_cop_to_rect(
        cop_x,
        cop_y,
        foot_x + params.foot_x_min,
        foot_x + params.foot_x_max,
        foot_y - params.foot_y_half,
        foot_y + params.foot_y_half,
    )


def is_in_rect(
    x: float,
    y: float,
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
    tol: float = 1e-9,
) -> bool:
    return (x_min - tol <= x <= x_max + tol) and (y_min - tol <= y <= y_max + tol)


def ground_reaction_force(
    state: LipmState,
    cmp_x: float,
    cmp_y: float,
    params: RobotParams,
    g: float = GRAVITY,
) -> Tuple[float, float, float]:
    """Ground reaction force (F_x, F_y, F_z) implied by CoM and CMP."""
    k = params.mass * g / params.z_c
    return k * (state.x - cmp_x), k * (state.y - cmp_y), params.mass * g


def check_friction_cone(
    grf_x: float,
    grf_y: float,
    grf_z: float,
    mu: float,
    tol: float = 1e-12,
) -> Tuple[bool, float, float]:
    """Evaluate Coulomb static friction cone disk: sqrt(Fx^2 + Fy^2) <= mu * Fz.

    Returns ``(violated, tangential_force, utilization)``.
    """
    f_t = math.hypot(grf_x, grf_y)
    f_limit = mu * grf_z
    utilization = f_t / f_limit if f_limit > 0.0 else math.inf
    return f_t > f_limit + tol, f_t, utilization


def orbital_energy(
    state: LipmState,
    pivot_x: float,
    pivot_y: float,
    params: RobotParams,
    g: float = GRAVITY,
) -> float:
    """LIPM orbital energy around a fixed pivot:

      E = 0.5 * m * (dx^2 + dy^2) - 0.5 * m * omega_0^2 * ((x - px)^2 + (y - py)^2)

    Vanishes identically when the DCM coincides with the pivot (xi == p).
    """
    omega_0_sq = g / params.z_c
    kinetic = 0.5 * params.mass * (state.dx * state.dx + state.dy * state.dy)
    potential = 0.5 * params.mass * omega_0_sq * (
        (state.x - pivot_x) ** 2 + (state.y - pivot_y) ** 2
    )
    return kinetic - potential
