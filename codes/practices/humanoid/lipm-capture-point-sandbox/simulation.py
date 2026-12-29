"""Deterministic LIPM push-recovery simulation loop with FIFO observation delay & JSONL trace."""

from __future__ import annotations

from collections import deque
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from typing import Deque, Dict, List, Optional, Sequence, Tuple

from controller import ControllerState, VALID_MODES, compute_control
from lipm import (
    LipmState,
    RobotParams,
    check_friction_cone,
    ground_reaction_force,
    is_in_rect,
    step_rk4,
    step_zoh,
)


@dataclass(frozen=True)
class PushEvent:
    """External horizontal disturbance event.

    - ``duration == 0.0``: instantaneous velocity impulse ``(dv_x, dv_y)`` at ``t_start``.
    - ``duration >  0.0``: constant horizontal force pulse ``(force_x, force_y)`` on
      ``[t_start, t_start + duration)``.
    """

    t_start: float
    duration: float = 0.0
    dv_x: float = 0.0
    dv_y: float = 0.0
    force_x: float = 0.0
    force_y: float = 0.0

    def __post_init__(self) -> None:
        if self.t_start < 0.0 or not math.isfinite(self.t_start):
            raise ValueError(f"t_start must be non-negative and finite, got {self.t_start}")
        if self.duration < 0.0 or not math.isfinite(self.duration):
            raise ValueError(f"duration must be non-negative and finite, got {self.duration}")

    @classmethod
    def impulse(cls, t_start: float, dv_x: float = 0.0, dv_y: float = 0.0) -> "PushEvent":
        return cls(t_start=t_start, duration=0.0, dv_x=dv_x, dv_y=dv_y)

    @classmethod
    def force_pulse_from_impulse(
        cls,
        t_start: float,
        duration: float,
        dv_x: float,
        dv_y: float,
        mass: float,
    ) -> "PushEvent":
        if duration <= 0.0:
            raise ValueError("duration must be positive for a finite force pulse")
        return cls(
            t_start=t_start,
            duration=duration,
            force_x=mass * dv_x / duration,
            force_y=mass * dv_y / duration,
        )


@dataclass(frozen=True)
class SimulationConfig:
    dt: float = 0.005
    duration: float = 4.0
    integrator: str = "zoh"
    rk4_substeps: int = 1
    mode: str = "stepping"
    observation_delay_s: float = 0.0
    dcm_gain: float = 1.5
    max_steps: int = 3
    stance_mode: Optional[str] = None
    enable_cmp_with_stepping: bool = False
    slip_causes_fall: bool = False
    fall_tilt_rad: float = math.pi / 4.0
    friction_coeff_override: Optional[float] = None
    seed: int = 0
    record_trajectory: bool = False
    trace_path: Optional[str] = None

    def __post_init__(self) -> None:
        if self.dt <= 0.0 or not math.isfinite(self.dt):
            raise ValueError("dt must be positive and finite")
        if self.duration <= 0.0 or not math.isfinite(self.duration):
            raise ValueError("duration must be positive and finite")
        if self.integrator not in ("zoh", "rk4"):
            raise ValueError("integrator must be 'zoh' or 'rk4'")
        if self.mode not in VALID_MODES:
            raise ValueError(f"mode must be one of {VALID_MODES}")
        if self.observation_delay_s < 0.0 or not math.isfinite(self.observation_delay_s):
            raise ValueError("observation_delay_s must be non-negative and finite")
        if self.stance_mode is not None and self.stance_mode not in ("single", "double"):
            raise ValueError("stance_mode must be 'single', 'double', or None")
        if self.friction_coeff_override is not None and self.friction_coeff_override <= 0.0:
            raise ValueError("friction_coeff_override must be positive")


@dataclass
class SimulationResult:
    robot: str
    mode: str
    integrator: str
    seed: int
    recovered: bool
    fallen: bool
    fall_reason: Optional[str]
    fall_time_s: Optional[float]
    steps_taken: int
    delay_steps: int
    max_com_offset_m: float
    max_dcm_offset_m: float
    max_angular_momentum_x: float
    max_angular_momentum_y: float
    max_angular_momentum_rate_x: float
    max_angular_momentum_rate_y: float
    max_friction_utilization: float
    friction_violated: bool
    friction_violation_count: int
    min_step_width_observed_m: Optional[float]
    strategies_used: Tuple[str, ...]
    recovery_time_s: Optional[float]
    final_x: float
    final_y: float
    final_dx: float
    final_dy: float
    final_xi_x: float
    final_xi_y: float
    final_stance_x: float
    final_stance_y: float
    ticks: int
    trajectory: List[Dict[str, object]]

    def to_dict(self, include_trajectory: bool = False) -> Dict[str, object]:
        data = asdict(self)
        data["strategies_used"] = list(self.strategies_used)
        if not include_trajectory:
            data.pop("trajectory", None)
        return data


def _initial_controller_state(params: RobotParams, config: SimulationConfig) -> ControllerState:
    stance_mode = config.stance_mode
    if stance_mode is None:
        stance_mode = "double" if config.mode == "stepping" else "single"
    if stance_mode == "double":
        half_w = 0.5 * params.nominal_step_width
        return ControllerState(
            stance_foot_x=0.0,
            stance_foot_y=-half_w,
            stance_side="right",
            double_support=True,
            other_foot_x=0.0,
            other_foot_y=half_w,
        )
    return ControllerState(
        stance_foot_x=0.0,
        stance_foot_y=0.0,
        stance_side="right",
        double_support=False,
        other_foot_x=0.0,
        other_foot_y=0.0,
    )


def _write_trace_jsonl(path: str, records: Sequence[Dict[str, object]]) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8") as fh:
        for row in records:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def run_simulation(
    params: RobotParams,
    pushes: Sequence[PushEvent] = (),
    config: Optional[SimulationConfig] = None,
    initial_state: Optional[LipmState] = None,
) -> SimulationResult:
    """Run a fully deterministic 2D LIPM push-recovery episode."""
    cfg = SimulationConfig() if config is None else config
    mu = params.friction_coeff if cfg.friction_coeff_override is None else cfg.friction_coeff_override
    omega_0 = params.omega_0
    fall_radius = params.z_c * math.tan(cfg.fall_tilt_rad)
    n_ticks = max(1, int(round(cfg.duration / cfg.dt)))
    delay_steps = max(0, int(round(cfg.observation_delay_s / cfg.dt)))
    want_trace = cfg.record_trajectory or (cfg.trace_path is not None)

    state = LipmState() if initial_state is None else initial_state
    ctrl = _initial_controller_state(params, cfg)

    obs_fifo: Deque[LipmState] = deque([state] * delay_steps) if delay_steps > 0 else deque()
    impulse_applied = [False] * len(pushes)
    last_push_end = max((p.t_start + p.duration for p in pushes), default=0.0)
    had_push = len(pushes) > 0

    max_com_offset = 0.0
    max_dcm_offset = 0.0
    max_L_x = abs(state.L_x)
    max_L_y = abs(state.L_y)
    max_L_dot_x = 0.0
    max_L_dot_y = 0.0
    max_fric_util = 0.0
    fric_violated = False
    fric_violations = 0
    min_step_width: Optional[float] = None
    strategies: List[str] = []
    strategy_set = set()
    trajectory: List[Dict[str, object]] = []

    fallen = False
    fall_reason: Optional[str] = None
    fall_time_s: Optional[float] = None
    recovery_time_s: Optional[float] = None
    settle_vel_tol = 0.05 * omega_0 * params.z_c
    settle_pos_tol = max(0.015 * params.z_c / 0.78, 0.004)
    settle_streak = 0
    settle_streak_needed = max(1, int(round(0.15 / cfg.dt)))

    ticks_executed = 0
    for tick in range(n_ticks):
        t = tick * cfg.dt
        ticks_executed = tick + 1

        # 1. Inject instantaneous velocity impulses whose timestamp has arrived.
        for idx, push in enumerate(pushes):
            if not impulse_applied[idx] and push.duration == 0.0 and t + 1e-12 >= push.t_start:
                state = state.with_velocity_impulse(push.dv_x, push.dv_y)
                impulse_applied[idx] = True

        # 2. Sum active finite-duration external force pulses over [t, t + dt).
        f_ext_x = 0.0
        f_ext_y = 0.0
        for push in pushes:
            if push.duration > 0.0 and push.t_start - 1e-12 <= t < push.t_start + push.duration - 1e-12:
                f_ext_x += push.force_x
                f_ext_y += push.force_y

        # 3. Delayed observation FIFO queue (controller only sees delayed state).
        if delay_steps > 0:
            obs_fifo.append(state)
            obs = obs_fifo.popleft()
        else:
            obs = state

        # 4. Control decision.
        cmd = compute_control(
            obs,
            ctrl,
            params,
            mode=cfg.mode,
            dt=cfg.dt,
            dcm_gain=cfg.dcm_gain,
            max_steps=cfg.max_steps,
            enable_cmp_with_stepping=cfg.enable_cmp_with_stepping,
        )
        if cmd.active_strategy not in strategy_set:
            strategy_set.add(cmd.active_strategy)
            strategies.append(cmd.active_strategy)

        if cmd.step_triggered:
            step_width = abs(cmd.next_state.target_foot_y - cmd.next_state.stance_foot_y)
            if min_step_width is None or step_width < min_step_width:
                min_step_width = step_width

        # 5. Friction cone disk check on true GRF induced by commanded CMP.
        grf_x, grf_y, grf_z = ground_reaction_force(state, cmd.cmp_x, cmd.cmp_y, params)
        violated, f_t, f_util = check_friction_cone(grf_x, grf_y, grf_z, mu)
        if f_util > max_fric_util:
            max_fric_util = f_util
        if violated:
            fric_violated = True
            fric_violations += 1

        max_L_dot_x = max(max_L_dot_x, abs(cmd.L_dot_x))
        max_L_dot_y = max(max_L_dot_y, abs(cmd.L_dot_y))

        xi_x, xi_y = state.dcm(omega_0)
        ref_x = 0.5 * (ctrl.stance_foot_x + ctrl.other_foot_x) if ctrl.double_support else ctrl.stance_foot_x
        ref_y = 0.5 * (ctrl.stance_foot_y + ctrl.other_foot_y) if ctrl.double_support else ctrl.stance_foot_y
        com_off = math.hypot(state.x - ref_x, state.y - ref_y)
        dcm_off = math.hypot(xi_x - ref_x, xi_y - ref_y)
        max_com_offset = max(max_com_offset, com_off)
        max_dcm_offset = max(max_dcm_offset, dcm_off)

        if want_trace:
            trajectory.append(
                {
                    "tick": tick,
                    "t": round(t, 6),
                    "x": round(state.x, 6),
                    "y": round(state.y, 6),
                    "dx": round(state.dx, 6),
                    "dy": round(state.dy, 6),
                    "xi_x": round(xi_x, 6),
                    "xi_y": round(xi_y, 6),
                    "cop_x": round(cmd.cop_x, 6),
                    "cop_y": round(cmd.cop_y, 6),
                    "cmp_x": round(cmd.cmp_x, 6),
                    "cmp_y": round(cmd.cmp_y, 6),
                    "L_x": round(state.L_x, 6),
                    "L_y": round(state.L_y, 6),
                    "L_dot_x": round(cmd.L_dot_x, 6),
                    "L_dot_y": round(cmd.L_dot_y, 6),
                    "grf_x": round(grf_x, 6),
                    "grf_y": round(grf_y, 6),
                    "grf_z": round(grf_z, 6),
                    "f_t": round(f_t, 6),
                    "friction_util": round(f_util, 6),
                    "friction_violated": violated,
                    "stance_x": round(ctrl.stance_foot_x, 6),
                    "stance_y": round(ctrl.stance_foot_y, 6),
                    "in_swing": ctrl.in_swing,
                    "steps_taken": ctrl.steps_taken,
                    "strategy": cmd.active_strategy,
                    "step_triggered": cmd.step_triggered,
                }
            )

        # 6. Check failure conditions before advancing further.
        if violated and cfg.slip_causes_fall:
            fallen = True
            fall_reason = "friction_slip"
            fall_time_s = t
            break

        # 7. Integrate LIPM forward by dt.
        if cfg.integrator == "zoh":
            state = step_zoh(
                state,
                cmd.cop_x,
                cmd.cop_y,
                params,
                cfg.dt,
                L_dot_x=cmd.L_dot_x,
                L_dot_y=cmd.L_dot_y,
                force_ext_x=f_ext_x,
                force_ext_y=f_ext_y,
            )
        else:
            state = step_rk4(
                state,
                cmd.cop_x,
                cmd.cop_y,
                params,
                cfg.dt,
                L_dot_x=cmd.L_dot_x,
                L_dot_y=cmd.L_dot_y,
                force_ext_x=f_ext_x,
                force_ext_y=f_ext_y,
                substeps=cfg.rk4_substeps,
            )

        ctrl = cmd.next_state
        max_L_x = max(max_L_x, abs(state.L_x))
        max_L_y = max(max_L_y, abs(state.L_y))

        # Check tilt / divergence fall relative to current stance foot.
        dist_from_stance = math.hypot(state.x - ctrl.stance_foot_x, state.y - ctrl.stance_foot_y)
        if not math.isfinite(dist_from_stance) or dist_from_stance > fall_radius:
            fallen = True
            fall_reason = "tilt_exceeded"
            fall_time_s = t + cfg.dt
            break

        # Track recovery time once all pushes have finished.
        if had_push and t + cfg.dt >= last_push_end and not ctrl.in_swing:
            xi_now_x, xi_now_y = state.dcm(omega_0)
            s_rect = ctrl.support_rect(params)
            if (
                is_in_rect(xi_now_x, xi_now_y, *s_rect, tol=1e-9)
                and math.hypot(state.dx, state.dy) <= settle_vel_tol
                and math.hypot(xi_now_x - state.x, xi_now_y - state.y) <= settle_pos_tol + settle_vel_tol / omega_0
            ):
                settle_streak += 1
                if recovery_time_s is None and settle_streak >= settle_streak_needed:
                    recovery_time_s = (t + cfg.dt) - last_push_end
            else:
                settle_streak = 0

    final_xi_x, final_xi_y = state.dcm(omega_0)
    final_rect = ctrl.support_rect(params)
    in_poly = is_in_rect(final_xi_x, final_xi_y, *final_rect, tol=1e-6)
    recovered = (not fallen) and (not ctrl.in_swing) and in_poly
    if not fallen and not recovered:
        fall_reason = "not_settled"

    if cfg.trace_path is not None:
        _write_trace_jsonl(cfg.trace_path, trajectory)

    return SimulationResult(
        robot=params.name,
        mode=cfg.mode,
        integrator=cfg.integrator,
        seed=cfg.seed,
        recovered=recovered,
        fallen=fallen,
        fall_reason=fall_reason,
        fall_time_s=fall_time_s,
        steps_taken=ctrl.steps_taken,
        delay_steps=delay_steps,
        max_com_offset_m=max_com_offset,
        max_dcm_offset_m=max_dcm_offset,
        max_angular_momentum_x=max_L_x,
        max_angular_momentum_y=max_L_y,
        max_angular_momentum_rate_x=max_L_dot_x,
        max_angular_momentum_rate_y=max_L_dot_y,
        max_friction_utilization=max_fric_util,
        friction_violated=fric_violated,
        friction_violation_count=fric_violations,
        min_step_width_observed_m=min_step_width,
        strategies_used=tuple(strategies),
        recovery_time_s=recovery_time_s,
        final_x=state.x,
        final_y=state.y,
        final_dx=state.dx,
        final_dy=state.dy,
        final_xi_x=final_xi_x,
        final_xi_y=final_xi_y,
        final_stance_x=ctrl.stance_foot_x,
        final_stance_y=ctrl.stance_foot_y,
        ticks=ticks_executed,
        trajectory=trajectory if cfg.record_trajectory else [],
    )
