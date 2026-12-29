"""Three-level LIPM push-recovery controller and closed-form capture bounds.

Hierarchy:
  1. Ankle strategy   : move CoP within the stance foot polygon (L_dot = 0).
  2. Hip / CMP strategy: exert rate- and momentum-bounded centroidal angular
                         momentum (L_dot_x, L_dot_y) to shift CMP outside the foot.
  3. Multi-step capture: extrapolate DCM across swing duration T_swing and place
                         the swing foot within kinematic reach and anti-self-collision
                         minimum step width.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Tuple

from lipm import (
    GRAVITY,
    LipmState,
    RobotParams,
    clamp_cop_to_rect,
    compute_cmp,
    compute_dcm,
    is_in_rect,
)

VALID_MODES = ("ankle", "hip_cmp", "stepping")
VALID_DIRECTIONS = ("+x", "-x", "+y", "-y")


@dataclass(frozen=True)
class ControllerState:
    """Mutable controller context passed cleanly as an immutable snapshot per tick."""

    stance_foot_x: float = 0.0
    stance_foot_y: float = 0.0
    stance_side: str = "right"  # "left" or "right" when single stance / stepping
    double_support: bool = False
    other_foot_x: float = 0.0
    other_foot_y: float = 0.0
    in_swing: bool = False
    swing_ticks_elapsed: int = 0
    swing_ticks_total: int = 0
    swing_cop_x: float = 0.0
    swing_cop_y: float = 0.0
    target_foot_x: float = 0.0
    target_foot_y: float = 0.0
    steps_taken: int = 0

    def support_rect(self, params: RobotParams) -> Tuple[float, float, float, float]:
        if self.double_support and not self.in_swing:
            x_min = min(self.stance_foot_x, self.other_foot_x) + params.foot_x_min
            x_max = max(self.stance_foot_x, self.other_foot_x) + params.foot_x_max
            y_min = min(self.stance_foot_y, self.other_foot_y) - params.foot_y_half
            y_max = max(self.stance_foot_y, self.other_foot_y) + params.foot_y_half
            return x_min, x_max, y_min, y_max
        return (
            self.stance_foot_x + params.foot_x_min,
            self.stance_foot_x + params.foot_x_max,
            self.stance_foot_y - params.foot_y_half,
            self.stance_foot_y + params.foot_y_half,
        )


@dataclass(frozen=True)
class ControllerCommand:
    cop_x: float
    cop_y: float
    L_dot_x: float
    L_dot_y: float
    cmp_x: float
    cmp_y: float
    active_strategy: str
    step_triggered: bool
    next_state: ControllerState


def _axis_bounds(params: RobotParams, direction: str) -> Tuple[float, float, float, float, float]:
    """Return ``(sign, edge, cmp_offset_max, T_L, max_reach)`` for a cardinal direction."""
    if direction == "+x":
        return (
            1.0,
            params.foot_x_max,
            params.cmp_offset_x_max,
            params.angular_momentum_duration_y,
            params.max_step_length,
        )
    if direction == "-x":
        return (
            -1.0,
            abs(params.foot_x_min),
            params.cmp_offset_x_max,
            params.angular_momentum_duration_y,
            params.max_step_length,
        )
    if direction == "+y":
        return (
            1.0,
            params.foot_y_half,
            params.cmp_offset_y_max,
            params.angular_momentum_duration_x,
            params.max_step_width,
        )
    if direction == "-y":
        return (
            -1.0,
            params.foot_y_half,
            params.cmp_offset_y_max,
            params.angular_momentum_duration_x,
            params.max_step_width,
        )
    raise ValueError(f"Unknown direction {direction!r}; expected one of {VALID_DIRECTIONS}")


def critical_dcm_ankle(
    params: RobotParams,
    direction: str,
    delay_s: float = 0.0,
) -> float:
    """Signed critical initial DCM offset recoverable by ankle strategy alone."""
    if delay_s < 0.0:
        raise ValueError("delay_s must be non-negative")
    sign, edge, _, _, _ = _axis_bounds(params, direction)
    return sign * edge * math.exp(-params.omega_0 * delay_s)


def critical_dcm_cmp(
    params: RobotParams,
    direction: str,
    delay_s: float = 0.0,
) -> float:
    """Signed critical initial DCM offset recoverable with bounded angular momentum CMP.

    Ideal upper bound assuming max rate L_dot_max held for T_L = L_max / L_dot_max:
      |xi_crit| = (edge + delta_p * (1 - exp(-omega_0 * T_L))) * exp(-omega_0 * delay_s)
    """
    if delay_s < 0.0:
        raise ValueError("delay_s must be non-negative")
    sign, edge, delta_p, t_l, _ = _axis_bounds(params, direction)
    omega_0 = params.omega_0
    base = edge + delta_p * (1.0 - math.exp(-omega_0 * t_l))
    return sign * base * math.exp(-omega_0 * delay_s)


def critical_dcm_n_step(
    params: RobotParams,
    n_steps: int,
    direction: str,
    delay_s: float = 0.0,
) -> float:
    """Signed critical initial DCM offset for N-step capture from stance centered at 0.

    |xi_crit^(N)| = (edge + L_max * sum_{k=1..N} exp(-k * omega_0 * T_sw)) * exp(-omega_0 * delay_s)
    """
    if n_steps < 0:
        raise ValueError("n_steps must be >= 0")
    if delay_s < 0.0:
        raise ValueError("delay_s must be non-negative")
    sign, edge, _, _, max_reach = _axis_bounds(params, direction)
    omega_0 = params.omega_0
    decay = math.exp(-omega_0 * params.step_duration)
    geom = sum(decay ** k for k in range(1, n_steps + 1))
    base = edge + max_reach * geom
    return sign * base * math.exp(-omega_0 * delay_s)


def critical_dcm_inf_step(params: RobotParams, direction: str) -> float:
    """Asymptotic infinity-step capturability bound (zero observation delay)."""
    sign, edge, _, _, max_reach = _axis_bounds(params, direction)
    growth = math.exp(params.omega_0 * params.step_duration)
    return sign * (edge + max_reach / (growth - 1.0))


def critical_impulse_velocity(
    params: RobotParams,
    mode: str,
    direction: str,
    *,
    n_steps: int = 1,
    delay_s: float = 0.0,
) -> float:
    """Magnitude of critical instantaneous velocity impulse |dv| from quiet standing at origin."""
    if mode == "ankle":
        xi_crit = critical_dcm_ankle(params, direction, delay_s=delay_s)
    elif mode == "hip_cmp":
        xi_crit = critical_dcm_cmp(params, direction, delay_s=delay_s)
    elif mode == "stepping":
        xi_crit = critical_dcm_n_step(params, n_steps, direction, delay_s=delay_s)
    else:
        raise ValueError(f"Unknown mode {mode!r}; expected one of {VALID_MODES}")
    return params.omega_0 * abs(xi_crit)


def _clamp_angular_momentum_rate(
    L_dot_des: float,
    L_curr: float,
    L_dot_max: float,
    L_max: float,
    dt: float,
) -> float:
    if L_dot_max <= 0.0 or L_max <= 0.0:
        return 0.0
    rate = min(max(L_dot_des, -L_dot_max), L_dot_max)
    if dt > 0.0:
        upper = (L_max - L_curr) / dt
        lower = (-L_max - L_curr) / dt
        if lower > upper:
            return 0.0
        rate = min(max(rate, lower), upper)
    return rate


def _compute_cmp_axis(
    xi: float,
    cop: float,
    cop_min: float,
    cop_max: float,
    cop_des: float,
    L_curr: float,
    L_dot_max: float,
    L_max: float,
    mass: float,
    dt: float,
    sign_to_L_dot: float,
) -> float:
    """Compute bounded angular momentum rate for one decoupled horizontal axis.

    sign_to_L_dot = +1 for sagittal (p_cmp_x = p_x + L_dot_y / mg),
    sign_to_L_dot = -1 for lateral  (p_cmp_y = p_y - L_dot_x / mg).
    """
    mg = mass * GRAVITY
    if xi > cop_max:
        return _clamp_angular_momentum_rate(sign_to_L_dot * L_dot_max, L_curr, L_dot_max, L_max, dt)
    if xi < cop_min:
        return _clamp_angular_momentum_rate(-sign_to_L_dot * L_dot_max, L_curr, L_dot_max, L_max, dt)
    residual = cop_des - cop
    if abs(residual) > 1e-12:
        L_dot_des = sign_to_L_dot * mg * residual
        return _clamp_angular_momentum_rate(L_dot_des, L_curr, L_dot_max, L_max, dt)

    # When DCM is comfortably inside the support interval, smoothly unwind angular momentum
    # using at most 40% of the remaining CoP margin so xi still converges inward.
    if abs(L_curr) > 1e-12 and cop_min < xi < cop_max:
        if sign_to_L_dot * L_curr > 0.0:
            # Reducing |L_curr| shifts p_cmp negatively (toward cop_min).
            safe_margin = 0.4 * (xi - cop_min)
            unwind_dp = min(abs(L_curr) * 5.0 / mg, safe_margin)
            L_dot_des = -sign_to_L_dot * mg * unwind_dp
        else:
            # Reducing |L_curr| shifts p_cmp positively (toward cop_max).
            safe_margin = 0.4 * (cop_max - xi)
            unwind_dp = min(abs(L_curr) * 5.0 / mg, safe_margin)
            L_dot_des = -sign_to_L_dot * mg * unwind_dp
        return _clamp_angular_momentum_rate(L_dot_des, L_curr, L_dot_max, L_max, dt)

    return 0.0


def compute_optimal_foot_placement(
    xi_x: float,
    xi_y: float,
    stance_x: float,
    stance_y: float,
    swing_side: str,
    params: RobotParams,
    swing_duration: float | None = None,
) -> Tuple[float, float, float, float]:
    """Plan stance CoP during swing and next foot center respecting reach & anti-self-collision.

    Returns ``(swing_cop_x, swing_cop_y, target_foot_x, target_foot_y)``.
    """
    t_sw = params.step_duration if swing_duration is None else swing_duration
    omega_0 = params.omega_0
    growth = math.exp(omega_0 * t_sw)

    # Sagittal: clamp stance CoP to pull DCM as close as possible to stance center during swing.
    x_min = stance_x + params.foot_x_min
    x_max = stance_x + params.foot_x_max
    cop_x = min(max(xi_x, x_min), x_max)
    xi_x_td = cop_x + (xi_x - cop_x) * growth
    target_x = min(
        max(xi_x_td, stance_x - params.max_step_length),
        stance_x + params.max_step_length,
    )

    # Lateral: pick stance CoP inside stance foot to steer DCM toward nominal alternating width,
    # then clamp landing foot to reachable bounds enforcing min_step_width anti-self-collision.
    if swing_side == "left":
        swing_sign = 1.0
        y_reach_min = stance_y + params.min_step_width
        y_reach_max = stance_y + params.max_step_width
    elif swing_side == "right":
        swing_sign = -1.0
        y_reach_min = stance_y - params.max_step_width
        y_reach_max = stance_y - params.min_step_width
    else:
        raise ValueError(f"swing_side must be 'left' or 'right', got {swing_side!r}")

    y_nom_next = stance_y + swing_sign * params.nominal_step_width
    cop_y_des = (y_nom_next - xi_y * growth) / (1.0 - growth) if growth > 1.0 else xi_y
    cop_y = min(max(cop_y_des, stance_y - params.foot_y_half), stance_y + params.foot_y_half)
    xi_y_td = cop_y + (xi_y - cop_y) * growth
    target_y = min(max(xi_y_td, y_reach_min), y_reach_max)

    return cop_x, cop_y, target_x, target_y


def _select_initial_stance_and_swing(
    ctrl: ControllerState,
    xi_y: float,
) -> Tuple[float, float, str, str]:
    """From double support, stand on the trailing foot so the outer foot swings without crossing."""
    if not ctrl.double_support:
        swing_side = "left" if ctrl.stance_side == "right" else "right"
        return ctrl.stance_foot_x, ctrl.stance_foot_y, ctrl.stance_side, swing_side

    left_y = ctrl.other_foot_y if ctrl.stance_side == "right" else ctrl.stance_foot_y
    right_y = ctrl.stance_foot_y if ctrl.stance_side == "right" else ctrl.other_foot_y
    left_x = ctrl.other_foot_x if ctrl.stance_side == "right" else ctrl.stance_foot_x
    right_x = ctrl.stance_foot_x if ctrl.stance_side == "right" else ctrl.other_foot_x

    # If pushed toward -y (right), stand on left foot and swing right foot outward.
    if xi_y < -1e-9:
        return left_x, left_y, "left", "right"
    # Otherwise (neutral or pushed toward +y/left), stand on right foot and swing left outward.
    return right_x, right_y, "right", "left"


def compute_control(
    obs: LipmState,
    ctrl: ControllerState,
    params: RobotParams,
    *,
    mode: str,
    dt: float,
    dcm_gain: float = 1.5,
    max_steps: int = 3,
    enable_cmp_with_stepping: bool = False,
) -> ControllerCommand:
    """Compute one deterministic control tick from a (possibly delayed) LIPM observation."""
    if mode not in VALID_MODES:
        raise ValueError(f"Unknown mode {mode!r}; expected one of {VALID_MODES}")

    omega_0 = params.omega_0
    xi_x = compute_dcm(obs.x, obs.dx, omega_0)
    xi_y = compute_dcm(obs.y, obs.dy, omega_0)

    # Continue executing an active swing phase until touchdown.
    if ctrl.in_swing:
        cop_x = ctrl.swing_cop_x
        cop_y = ctrl.swing_cop_y
        L_dot_x = 0.0
        L_dot_y = 0.0
        elapsed = ctrl.swing_ticks_elapsed + 1
        if elapsed >= ctrl.swing_ticks_total:
            new_stance_side = "left" if ctrl.stance_side == "right" else "right"
            next_ctrl = ControllerState(
                stance_foot_x=ctrl.target_foot_x,
                stance_foot_y=ctrl.target_foot_y,
                stance_side=new_stance_side,
                double_support=False,
                other_foot_x=ctrl.stance_foot_x,
                other_foot_y=ctrl.stance_foot_y,
                in_swing=False,
                swing_ticks_elapsed=0,
                swing_ticks_total=0,
                swing_cop_x=0.0,
                swing_cop_y=0.0,
                target_foot_x=ctrl.target_foot_x,
                target_foot_y=ctrl.target_foot_y,
                steps_taken=ctrl.steps_taken,
            )
        else:
            next_ctrl = ControllerState(
                stance_foot_x=ctrl.stance_foot_x,
                stance_foot_y=ctrl.stance_foot_y,
                stance_side=ctrl.stance_side,
                double_support=False,
                other_foot_x=ctrl.other_foot_x,
                other_foot_y=ctrl.other_foot_y,
                in_swing=True,
                swing_ticks_elapsed=elapsed,
                swing_ticks_total=ctrl.swing_ticks_total,
                swing_cop_x=ctrl.swing_cop_x,
                swing_cop_y=ctrl.swing_cop_y,
                target_foot_x=ctrl.target_foot_x,
                target_foot_y=ctrl.target_foot_y,
                steps_taken=ctrl.steps_taken,
            )
        cmp_x, cmp_y = compute_cmp(cop_x, cop_y, L_dot_x, L_dot_y, params.mass)
        return ControllerCommand(
            cop_x=cop_x,
            cop_y=cop_y,
            L_dot_x=L_dot_x,
            L_dot_y=L_dot_y,
            cmp_x=cmp_x,
            cmp_y=cmp_y,
            active_strategy="stepping",
            step_triggered=False,
            next_state=next_ctrl,
        )

    # Support polygon bounds in stance / initial double support.
    x_min, x_max, y_min, y_max = ctrl.support_rect(params)
    ref_x = 0.5 * (ctrl.stance_foot_x + ctrl.other_foot_x) if ctrl.double_support else ctrl.stance_foot_x
    ref_y = 0.5 * (ctrl.stance_foot_y + ctrl.other_foot_y) if ctrl.double_support else ctrl.stance_foot_y

    # Check step trigger before ankle/CMP when stepping mode is active.
    use_cmp = mode == "hip_cmp" or (mode == "stepping" and enable_cmp_with_stepping)
    outside_support = not is_in_rect(xi_x, xi_y, x_min, x_max, y_min, y_max, tol=1e-9)

    should_step = False
    if mode == "stepping" and ctrl.steps_taken < max_steps and outside_support:
        if use_cmp:
            # Escalate to stepping only if CMP instantaneous envelope cannot cover DCM.
            cmp_x_min = x_min - params.cmp_offset_x_max
            cmp_x_max = x_max + params.cmp_offset_x_max
            cmp_y_min = y_min - params.cmp_offset_y_max
            cmp_y_max = y_max + params.cmp_offset_y_max
            has_budget_x = abs(obs.L_y) < params.max_angular_momentum_y * 0.99
            has_budget_y = abs(obs.L_x) < params.max_angular_momentum_x * 0.99
            x_ok = (x_min <= xi_x <= x_max) or (has_budget_x and cmp_x_min <= xi_x <= cmp_x_max)
            y_ok = (y_min <= xi_y <= y_max) or (has_budget_y and cmp_y_min <= xi_y <= cmp_y_max)
            should_step = not (x_ok and y_ok)
        else:
            should_step = True

    if should_step:
        st_x, st_y, st_side, swing_side = _select_initial_stance_and_swing(ctrl, xi_y)
        swing_ticks = max(1, int(round(params.step_duration / dt)))
        effective_swing_dt = swing_ticks * dt
        swing_cop_x, swing_cop_y, target_x, target_y = compute_optimal_foot_placement(
            xi_x,
            xi_y,
            st_x,
            st_y,
            swing_side,
            params,
            swing_duration=effective_swing_dt,
        )
        # First tick of swing counts as elapsed=1.
        if swing_ticks == 1:
            next_ctrl = ControllerState(
                stance_foot_x=target_x,
                stance_foot_y=target_y,
                stance_side=swing_side,
                double_support=False,
                other_foot_x=st_x,
                other_foot_y=st_y,
                in_swing=False,
                swing_ticks_elapsed=0,
                swing_ticks_total=0,
                target_foot_x=target_x,
                target_foot_y=target_y,
                steps_taken=ctrl.steps_taken + 1,
            )
        else:
            next_ctrl = ControllerState(
                stance_foot_x=st_x,
                stance_foot_y=st_y,
                stance_side=st_side,
                double_support=False,
                other_foot_x=ctrl.other_foot_x,
                other_foot_y=ctrl.other_foot_y,
                in_swing=True,
                swing_ticks_elapsed=1,
                swing_ticks_total=swing_ticks,
                swing_cop_x=swing_cop_x,
                swing_cop_y=swing_cop_y,
                target_foot_x=target_x,
                target_foot_y=target_y,
                steps_taken=ctrl.steps_taken + 1,
            )
        cmp_x, cmp_y = compute_cmp(swing_cop_x, swing_cop_y, 0.0, 0.0, params.mass)
        return ControllerCommand(
            cop_x=swing_cop_x,
            cop_y=swing_cop_y,
            L_dot_x=0.0,
            L_dot_y=0.0,
            cmp_x=cmp_x,
            cmp_y=cmp_y,
            active_strategy="stepping",
            step_triggered=True,
            next_state=next_ctrl,
        )

    # Ankle feedback law: p_des = xi + k_p * (xi - xi_ref), saturating to support boundary.
    cop_des_x = xi_x + dcm_gain * (xi_x - ref_x)
    cop_des_y = xi_y + dcm_gain * (xi_y - ref_y)
    cop_x, cop_y = clamp_cop_to_rect(cop_des_x, cop_des_y, x_min, x_max, y_min, y_max)

    L_dot_x = 0.0
    L_dot_y = 0.0
    if use_cmp:
        L_dot_y = _compute_cmp_axis(
            xi=xi_x,
            cop=cop_x,
            cop_min=x_min,
            cop_max=x_max,
            cop_des=cop_des_x,
            L_curr=obs.L_y,
            L_dot_max=params.max_angular_momentum_rate_y,
            L_max=params.max_angular_momentum_y,
            mass=params.mass,
            dt=dt,
            sign_to_L_dot=1.0,
        )
        L_dot_x = _compute_cmp_axis(
            xi=xi_y,
            cop=cop_y,
            cop_min=y_min,
            cop_max=y_max,
            cop_des=cop_des_y,
            L_curr=obs.L_x,
            L_dot_max=params.max_angular_momentum_rate_x,
            L_max=params.max_angular_momentum_x,
            mass=params.mass,
            dt=dt,
            sign_to_L_dot=-1.0,
        )

    cmp_x, cmp_y = compute_cmp(cop_x, cop_y, L_dot_x, L_dot_y, params.mass)
    active = "hip_cmp" if (abs(L_dot_x) > 1e-9 or abs(L_dot_y) > 1e-9) else "ankle"
    return ControllerCommand(
        cop_x=cop_x,
        cop_y=cop_y,
        L_dot_x=L_dot_x,
        L_dot_y=L_dot_y,
        cmp_x=cmp_x,
        cmp_y=cmp_y,
        active_strategy=active,
        step_triggered=False,
        next_state=ctrl,
    )
