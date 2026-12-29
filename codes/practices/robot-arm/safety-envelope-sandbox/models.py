"""Pure-CPU collaborative robot physical safety envelope models (stdlib only).

EDUCATIONAL DISCLAIMER
----------------------
This module implements first-order analytical models inspired by ISO/TS 15066
intuition (Speed and Separation Monitoring, two-body spring-mass impact energy
for Power and Force Limiting, reflected rotational inertia, braking deceleration
envelope checks, and un-braked gravity drop kinematics).

It is strictly for EDUCATIONAL INTUITION and deterministic UNIT TESTING:
- It DOES NOT contain, reproduce, or fabricate copyrighted ISO/TS 15066 Annex A
  (or ISO 10218-2:2025) 29-body-region force/pressure limit tables.
- All numeric limits passed by callers or bundled in sandbox scenarios are
  explicitly labeled synthetic teaching parameters.
- It CANNOT replace certified safety PLCs, hardware STO/SS1 circuits,
  biomechanical dynamometer measurements, or formal ISO risk assessment.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

TEACHING_DISCLAIMER = (
    "Educational teaching sandbox only: does NOT reproduce ISO/TS 15066 Annex A "
    "limit tables and CANNOT replace certified safety PLCs, biomechanical "
    "dynamometer measurements, or formal ISO compliance assessment."
)


def require_finite_number(
    value: Any,
    name: str,
    *,
    min_value: float | None = None,
    strict_min: float | None = None,
    allow_pos_inf: bool = False,
) -> float:
    """Validate that *value* is a real int/float (excluding bool, NaN, and invalid Inf)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a real number, got {type(value).__name__}")
    out = float(value)
    if math.isnan(out):
        raise ValueError(f"{name} must not be NaN")
    if math.isinf(out) and not (allow_pos_inf and out > 0.0):
        raise ValueError(f"{name} must be finite, got {out!r}")
    if strict_min is not None and not (out > strict_min):
        raise ValueError(f"{name} must be > {strict_min}, got {out!r}")
    if min_value is not None and not (out >= min_value):
        raise ValueError(f"{name} must be >= {min_value}, got {out!r}")
    return out


def reduced_mass(m_r_kg: float, m_h_kg: float) -> float:
    """Two-body reduced mass mu (kg); degenerates to m_r_kg when m_h_kg == +inf (clamping)."""
    m_r = require_finite_number(m_r_kg, "m_r_kg", strict_min=0.0)
    m_h = require_finite_number(m_h_kg, "m_h_kg", strict_min=0.0, allow_pos_inf=True)
    if math.isinf(m_h):
        return m_r
    return (m_r * m_h) / (m_r + m_h)


def series_stiffness(k_h_n_per_m: float, k_r_n_per_m: float) -> float:
    """Series effective contact stiffness k (N/m); 1/k = 1/k_h + 1/k_r."""
    k_h = require_finite_number(k_h_n_per_m, "k_h_n_per_m", strict_min=0.0)
    k_r = require_finite_number(k_r_n_per_m, "k_r_n_per_m", strict_min=0.0, allow_pos_inf=True)
    if math.isinf(k_r):
        return k_h
    return (k_h * k_r) / (k_h + k_r)


def reflected_inertia(j_motor_kg_m2: float, gear_ratio: float) -> float:
    """Joint-space reflected rotor inertia J_ref = N^2 * J_m (kg*m^2)."""
    j_m = require_finite_number(j_motor_kg_m2, "j_motor_kg_m2", min_value=0.0)
    n = require_finite_number(gear_ratio, "gear_ratio", strict_min=0.0)
    return (n * n) * j_m


@dataclass(frozen=True)
class RotationalMassResult:
    """Result of projecting link and reflected rotor inertia to a contact point."""

    j_link_kg_m2: float
    j_motor_kg_m2: float
    gear_ratio: float
    lever_arm_m: float
    j_ref_kg_m2: float
    effective_mass_kg: float

    def to_dict(self) -> dict[str, float]:
        return {
            "j_link_kg_m2": self.j_link_kg_m2,
            "j_motor_kg_m2": self.j_motor_kg_m2,
            "gear_ratio": self.gear_ratio,
            "lever_arm_m": self.lever_arm_m,
            "j_ref_kg_m2": self.j_ref_kg_m2,
            "effective_mass_kg": self.effective_mass_kg,
        }


def effective_rotational_mass(
    j_link_kg_m2: float,
    j_motor_kg_m2: float,
    gear_ratio: float,
    lever_arm_m: float,
) -> RotationalMassResult:
    """First-order rotational effective mass m_R_rot = (J_link + N^2 * J_m) / r^2."""
    j_link = require_finite_number(j_link_kg_m2, "j_link_kg_m2", min_value=0.0)
    j_m = require_finite_number(j_motor_kg_m2, "j_motor_kg_m2", min_value=0.0)
    n = require_finite_number(gear_ratio, "gear_ratio", strict_min=0.0)
    r = require_finite_number(lever_arm_m, "lever_arm_m", strict_min=0.0)
    j_ref = reflected_inertia(j_m, n)
    m_eff = (j_link + j_ref) / (r * r)
    return RotationalMassResult(
        j_link_kg_m2=j_link,
        j_motor_kg_m2=j_m,
        gear_ratio=n,
        lever_arm_m=r,
        j_ref_kg_m2=j_ref,
        effective_mass_kg=m_eff,
    )


@dataclass(frozen=True)
class ImpactResult:
    """Evaluation of two-body spring-mass impact energy, peak force, and peak pressure."""

    m_r_kg: float
    m_h_kg: float
    is_clamping: bool
    reduced_mass_kg: float
    k_eff_n_per_m: float
    v_rel_mps: float
    effective_area_m2: float
    kinetic_energy_j: float
    peak_force_n: float
    peak_pressure_pa: float
    force_limit_n: float
    pressure_limit_pa: float
    max_speed_force_mps: float
    max_speed_pressure_mps: float
    max_allowed_rel_speed_mps: float
    force_exceeded: bool
    pressure_exceeded: bool
    limiting_factor: str
    safe: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "m_r_kg": self.m_r_kg,
            "m_h_kg": None if math.isinf(self.m_h_kg) else self.m_h_kg,
            "is_clamping": self.is_clamping,
            "reduced_mass_kg": self.reduced_mass_kg,
            "k_eff_n_per_m": self.k_eff_n_per_m,
            "v_rel_mps": self.v_rel_mps,
            "effective_area_m2": self.effective_area_m2,
            "kinetic_energy_j": self.kinetic_energy_j,
            "peak_force_n": self.peak_force_n,
            "peak_pressure_pa": self.peak_pressure_pa,
            "force_limit_n": self.force_limit_n,
            "pressure_limit_pa": self.pressure_limit_pa,
            "max_speed_force_mps": self.max_speed_force_mps,
            "max_speed_pressure_mps": self.max_speed_pressure_mps,
            "max_allowed_rel_speed_mps": self.max_allowed_rel_speed_mps,
            "force_exceeded": self.force_exceeded,
            "pressure_exceeded": self.pressure_exceeded,
            "limiting_factor": self.limiting_factor,
            "safe": self.safe,
        }


def evaluate_impact(
    m_r_kg: float,
    m_h_kg: float,
    k_eff_n_per_m: float,
    v_rel_mps: float,
    force_limit_n: float,
    pressure_limit_pa: float,
    effective_area_m2: float,
) -> ImpactResult:
    """Evaluate two-body collision metrics against caller-supplied teaching limits.

    Follows E_k = 0.5 * mu * v_rel^2, F_max = v_rel * sqrt(mu * k),
    p_max = F_max / A_eff, and v_rel,max = min(F_limit, p_limit * A_eff) / sqrt(mu * k).
    """
    m_r = require_finite_number(m_r_kg, "m_r_kg", strict_min=0.0)
    m_h = require_finite_number(m_h_kg, "m_h_kg", strict_min=0.0, allow_pos_inf=True)
    k_eff = require_finite_number(k_eff_n_per_m, "k_eff_n_per_m", strict_min=0.0)
    v_rel = require_finite_number(v_rel_mps, "v_rel_mps", min_value=0.0)
    f_limit = require_finite_number(force_limit_n, "force_limit_n", strict_min=0.0)
    p_limit = require_finite_number(pressure_limit_pa, "pressure_limit_pa", strict_min=0.0)
    area = require_finite_number(effective_area_m2, "effective_area_m2", strict_min=0.0)

    mu = reduced_mass(m_r, m_h)
    sqrt_mu_k = math.sqrt(mu * k_eff)
    e_k = 0.5 * mu * v_rel * v_rel
    f_max = v_rel * sqrt_mu_k
    p_max = f_max / area
    v_max_force = f_limit / sqrt_mu_k
    v_max_pressure = (p_limit * area) / sqrt_mu_k
    v_max_allowed = min(v_max_force, v_max_pressure)

    if math.isclose(v_max_force, v_max_pressure, rel_tol=1e-12, abs_tol=1e-15):
        limiting = "tie"
    elif v_max_pressure < v_max_force:
        limiting = "pressure"
    else:
        limiting = "force"

    force_exceeded = f_max > f_limit
    pressure_exceeded = p_max > p_limit
    return ImpactResult(
        m_r_kg=m_r,
        m_h_kg=m_h,
        is_clamping=math.isinf(m_h),
        reduced_mass_kg=mu,
        k_eff_n_per_m=k_eff,
        v_rel_mps=v_rel,
        effective_area_m2=area,
        kinetic_energy_j=e_k,
        peak_force_n=f_max,
        peak_pressure_pa=p_max,
        force_limit_n=f_limit,
        pressure_limit_pa=p_limit,
        max_speed_force_mps=v_max_force,
        max_speed_pressure_mps=v_max_pressure,
        max_allowed_rel_speed_mps=v_max_allowed,
        force_exceeded=force_exceeded,
        pressure_exceeded=pressure_exceeded,
        limiting_factor=limiting,
        safe=(not force_exceeded) and (not pressure_exceeded),
    )


@dataclass(frozen=True)
class SSMParams:
    """Parameters for Speed and Separation Monitoring S_p = S_h + S_r + S_s + C + Z_d + Z_r."""

    v_human_mps: float = 1.60
    t_reaction_s: float = 0.10
    a_dec_mps2: float = 5.00
    intrusion_c_m: float = 0.00
    z_d_m: float = 0.05
    z_r_m: float = 0.02
    max_frame_age_s: float = 0.25

    def __post_init__(self) -> None:
        object.__setattr__(self, "v_human_mps", require_finite_number(self.v_human_mps, "v_human_mps", min_value=0.0))
        object.__setattr__(self, "t_reaction_s", require_finite_number(self.t_reaction_s, "t_reaction_s", min_value=0.0))
        object.__setattr__(self, "a_dec_mps2", require_finite_number(self.a_dec_mps2, "a_dec_mps2", strict_min=0.0))
        object.__setattr__(self, "intrusion_c_m", require_finite_number(self.intrusion_c_m, "intrusion_c_m", min_value=0.0))
        object.__setattr__(self, "z_d_m", require_finite_number(self.z_d_m, "z_d_m", min_value=0.0))
        object.__setattr__(self, "z_r_m", require_finite_number(self.z_r_m, "z_r_m", min_value=0.0))
        object.__setattr__(self, "max_frame_age_s", require_finite_number(self.max_frame_age_s, "max_frame_age_s", min_value=0.0))


@dataclass(frozen=True)
class SSMResult:
    """Decomposed protective separation distance components (meters)."""

    v_robot_mps: float
    frame_age_s: float
    t_eff_s: float
    t_stop_s: float
    s_h_m: float
    s_r_m: float
    s_s_m: float
    c_m: float
    z_d_m: float
    z_r_m: float
    s_p_m: float

    def to_dict(self) -> dict[str, float]:
        return {
            "v_robot_mps": self.v_robot_mps,
            "frame_age_s": self.frame_age_s,
            "t_eff_s": self.t_eff_s,
            "t_stop_s": self.t_stop_s,
            "s_h_m": self.s_h_m,
            "s_r_m": self.s_r_m,
            "s_s_m": self.s_s_m,
            "c_m": self.c_m,
            "z_d_m": self.z_d_m,
            "z_r_m": self.z_r_m,
            "s_p_m": self.s_p_m,
        }


def compute_ssm_distance(
    v_robot_mps: float,
    params: SSMParams,
    frame_age_s: float = 0.0,
) -> SSMResult:
    """Compute protective separation distance S_p(t_0) = S_h + S_r + S_s + C + Z_d + Z_r."""
    v_r = require_finite_number(v_robot_mps, "v_robot_mps", min_value=0.0)
    age = require_finite_number(frame_age_s, "frame_age_s", min_value=0.0)
    t_eff = params.t_reaction_s + age
    t_stop = v_r / params.a_dec_mps2
    s_h = params.v_human_mps * (t_eff + t_stop)
    s_r = v_r * t_eff
    s_s = (v_r * v_r) / (2.0 * params.a_dec_mps2)
    s_p = s_h + s_r + s_s + params.intrusion_c_m + params.z_d_m + params.z_r_m
    return SSMResult(
        v_robot_mps=v_r,
        frame_age_s=age,
        t_eff_s=t_eff,
        t_stop_s=t_stop,
        s_h_m=s_h,
        s_r_m=s_r,
        s_s_m=s_s,
        c_m=params.intrusion_c_m,
        z_d_m=params.z_d_m,
        z_r_m=params.z_r_m,
        s_p_m=s_p,
    )


def ssm_max_robot_speed(
    separation_m: float,
    params: SSMParams,
    frame_age_s: float = 0.0,
) -> float:
    """Closed-form inverse of compute_ssm_distance() for maximum safe robot speed (m/s).

    Solves S_p(v_r) <= separation_m using a cancellation-free positive quadratic root.
    Returns 0.0 when separation_m does not exceed the static rest margin S_p(0).
    """
    sep = require_finite_number(separation_m, "separation_m")
    age = require_finite_number(frame_age_s, "frame_age_s", min_value=0.0)
    t_eff = params.t_reaction_s + age
    static_margin = params.v_human_mps * t_eff + params.intrusion_c_m + params.z_d_m + params.z_r_m
    d_avail = sep - static_margin
    if d_avail <= 0.0:
        return 0.0
    a = params.a_dec_mps2
    b = a * t_eff + params.v_human_mps
    disc = b * b + 2.0 * a * d_avail
    # Rationalized root avoids catastrophic cancellation when 2*a*d_avail << b^2.
    return (2.0 * a * d_avail) / (math.sqrt(disc) + b)


@dataclass(frozen=True)
class BrakingEnvelopeResult:
    """Single-tick deceleration envelope compliance check."""

    prev_speed_mps: float
    curr_speed_mps: float
    dt_s: float
    measured_decel_mps2: float
    min_required_decel_mps2: float
    within_envelope: bool
    nominal_stopping_distance_m: float
    actual_stopping_distance_est_m: float | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "prev_speed_mps": self.prev_speed_mps,
            "curr_speed_mps": self.curr_speed_mps,
            "dt_s": self.dt_s,
            "measured_decel_mps2": self.measured_decel_mps2,
            "min_required_decel_mps2": self.min_required_decel_mps2,
            "within_envelope": self.within_envelope,
            "nominal_stopping_distance_m": self.nominal_stopping_distance_m,
            "actual_stopping_distance_est_m": self.actual_stopping_distance_est_m,
        }


def check_braking_envelope(
    prev_speed_mps: float,
    curr_speed_mps: float,
    dt_s: float,
    min_required_decel_mps2: float,
    *,
    tolerance_mps2: float = 1e-9,
) -> BrakingEnvelopeResult:
    """Verify whether observed braking deceleration satisfies the required minimum."""
    prev_v = require_finite_number(prev_speed_mps, "prev_speed_mps", min_value=0.0)
    curr_v = require_finite_number(curr_speed_mps, "curr_speed_mps", min_value=0.0)
    dt = require_finite_number(dt_s, "dt_s", strict_min=0.0)
    min_req = require_finite_number(min_required_decel_mps2, "min_required_decel_mps2", strict_min=0.0)
    tol = require_finite_number(tolerance_mps2, "tolerance_mps2", min_value=0.0)

    measured_decel = (prev_v - curr_v) / dt
    halted_within_tick = curr_v == 0.0
    within = halted_within_tick or (measured_decel + tol >= min_req)
    nom_stop_dist = (prev_v * prev_v) / (2.0 * min_req)
    if measured_decel > 0.0:
        actual_stop_dist: float | None = (prev_v * prev_v) / (2.0 * measured_decel)
    elif prev_v == 0.0:
        actual_stop_dist = 0.0
    else:
        actual_stop_dist = None
    return BrakingEnvelopeResult(
        prev_speed_mps=prev_v,
        curr_speed_mps=curr_v,
        dt_s=dt,
        measured_decel_mps2=measured_decel,
        min_required_decel_mps2=min_req,
        within_envelope=within,
        nominal_stopping_distance_m=nom_stop_dist,
        actual_stopping_distance_est_m=actual_stop_dist,
    )


@dataclass(frozen=True)
class BrakeDropResult:
    """Free-fall diagnostic for non-self-locking vertical axis brake-engage lag."""

    brake_delay_s: float
    mass_kg: float
    gravity_mps2: float
    free_fall_speed_mps: float
    free_fall_drop_m: float
    kinetic_energy_gain_j: float
    safe_stop_mode_hint: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "brake_delay_s": self.brake_delay_s,
            "mass_kg": self.mass_kg,
            "gravity_mps2": self.gravity_mps2,
            "free_fall_speed_mps": self.free_fall_speed_mps,
            "free_fall_drop_m": self.free_fall_drop_m,
            "kinetic_energy_gain_j": self.kinetic_energy_gain_j,
            "safe_stop_mode_hint": self.safe_stop_mode_hint,
        }


def diagnose_brake_drop(
    brake_delay_s: float,
    mass_kg: float = 0.0,
    *,
    gravity_mps2: float = 9.81,
) -> BrakeDropResult:
    """Kinematics of un-braked gravity fall during STO-before-brake engagement lag."""
    delay = require_finite_number(brake_delay_s, "brake_delay_s", min_value=0.0)
    mass = require_finite_number(mass_kg, "mass_kg", min_value=0.0)
    g = require_finite_number(gravity_mps2, "gravity_mps2", min_value=0.0)
    v_drop = g * delay
    h_drop = 0.5 * g * delay * delay
    e_gain = mass * g * h_drop
    hint = "SS1" if delay > 0.0 else "already_engaged"
    return BrakeDropResult(
        brake_delay_s=delay,
        mass_kg=mass,
        gravity_mps2=g,
        free_fall_speed_mps=v_drop,
        free_fall_drop_m=h_drop,
        kinetic_energy_gain_j=e_gain,
        safe_stop_mode_hint=hint,
    )
