"""Deterministic 2D point-mass closed-loop CBF-QP simulator (stdlib only).

Implements forward Euler integration x_{k+1} = x_k + dt * (d + u_k) with:
- Proportional go-to-goal nominal controller u_nom = kp * (goal - x).
- Optional CBF-QP safety filter vs unfiltered actuator-clipped baseline.
- Symmetric saddle-point deadlock detection.
- Fail-closed latching with strict `operator_ack is True` manual reset.
- UTF-8 JSONL trace export.

DISCRETE-TIME FORWARD INVARIANCE NOTES (Forward Euler, step size dt)
--------------------------------------------------------------------
1. Workspace box wall (linear barrier, constant unit gradient n):
       h(x_{k+1}) = h(x_k) + dt * n^T (d + u_k) >= (1 - alpha * dt) * h(x_k).
   Exact Euler forward invariance requires alpha * dt <= 1.
2. Disk obstacle complement (squared-distance barrier h_i(x) = ||x - c_i||^2 - R_eff^2):
       h_i(x_{k+1}) = h_i(x_k) + dt * grad(h_i)^T (d + u_k) + dt^2 * ||d + u_k||^2
                    >= (1 - alpha * dt) * h_i(x_k) + dt^2 * ||d + u_k||^2.
   For drift-free motion (d = 0), the +dt^2 * ||u_k||^2 curvature term is strictly
   non-negative (conservative), so alpha * dt <= 1 guarantees h_i(x_{k+1}) >= 0.
   (By contrast, non-squared signed distance ||x - c_i|| - R_eff or concave boundaries
   lack this free conservative margin, and sensor latency still requires inflation.)

EDUCATIONAL DISCLAIMER: Teaching simulation only; NOT a certified safety controller,
hardware STO/SS1 circuit, or high-DOF full-dynamics OSCBF implementation.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
from pathlib import Path
from typing import Any, Iterable, Sequence

from models import (
    ActuatorBox2D,
    CircleObstacle,
    STATUS_SAFE_FILTERED,
    STATUS_SAFE_NOMINAL,
    WorkspaceBox2D,
    ZERO_CMD_2D,
    build_cbf_constraints,
    filter_cbf_qp,
    norm2,
    require_finite_number,
    require_vec2,
)


@dataclass(frozen=True)
class CBFSimConfig:
    """Configuration for the deterministic 2D point-mass CBF-QP simulation."""

    dt_s: float = 0.01
    kp_gain: float = 1.5
    alpha: float = 2.0
    goal: tuple[float, float] = (1.6, 0.0)
    obstacles: tuple[CircleObstacle, ...] = ()
    box: WorkspaceBox2D = field(default_factory=WorkspaceBox2D)
    actuator: ActuatorBox2D = field(default_factory=lambda: ActuatorBox2D.symmetric(1.0))
    drift: tuple[float, float] = ZERO_CMD_2D
    cbf_enabled: bool = True
    goal_tol_m: float = 0.05
    deadlock_window_ticks: int = 25
    deadlock_speed_tol: float = 1e-3
    deadlock_min_nom_speed: float = 0.05
    halt_on_fail_closed: bool = True

    def __post_init__(self) -> None:
        object.__setattr__(self, "dt_s", require_finite_number(self.dt_s, "dt_s", strict_min=0.0))
        object.__setattr__(self, "kp_gain", require_finite_number(self.kp_gain, "kp_gain", min_value=0.0))
        object.__setattr__(self, "alpha", require_finite_number(self.alpha, "alpha", strict_min=0.0))
        object.__setattr__(self, "goal", require_vec2(self.goal, "goal"))
        object.__setattr__(self, "drift", require_vec2(self.drift, "drift"))
        object.__setattr__(self, "goal_tol_m", require_finite_number(self.goal_tol_m, "goal_tol_m", strict_min=0.0))
        if isinstance(self.deadlock_window_ticks, bool) or not isinstance(self.deadlock_window_ticks, int) or self.deadlock_window_ticks < 1:
            raise ValueError("deadlock_window_ticks must be an int >= 1")
        object.__setattr__(self, "deadlock_speed_tol", require_finite_number(self.deadlock_speed_tol, "deadlock_speed_tol", min_value=0.0))
        object.__setattr__(self, "deadlock_min_nom_speed", require_finite_number(self.deadlock_min_nom_speed, "deadlock_min_nom_speed", min_value=0.0))
        if not isinstance(self.cbf_enabled, bool):
            raise ValueError("cbf_enabled must be a bool")
        if not isinstance(self.halt_on_fail_closed, bool):
            raise ValueError("halt_on_fail_closed must be a bool")
        object.__setattr__(self, "obstacles", tuple(self.obstacles))


@dataclass(frozen=True)
class SimTick:
    """Immutable per-tick simulation snapshot for JSONL trace export."""

    tick: int
    t_s: float
    x: tuple[float, float]
    u_nom: tuple[float, float]
    u_cmd: tuple[float, float]
    drift: tuple[float, float]
    status: str
    feasible: bool
    safe_to_execute: bool
    fail_closed_latched: bool
    active_constraints: tuple[str, ...]
    min_h: float | None
    min_obs_h: float | None
    min_obs_clearance_m: float | None
    goal_dist_m: float
    intervention_norm: float
    deadlock_active: bool
    deadlock_reason: str
    barrier_values: dict[str, float]
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "t_s": self.t_s,
            "x": [self.x[0], self.x[1]],
            "u_nom": [self.u_nom[0], self.u_nom[1]],
            "u_cmd": [self.u_cmd[0], self.u_cmd[1]],
            "drift": [self.drift[0], self.drift[1]],
            "status": self.status,
            "feasible": self.feasible,
            "safe_to_execute": self.safe_to_execute,
            "fail_closed_latched": self.fail_closed_latched,
            "active_constraints": list(self.active_constraints),
            "min_h": self.min_h,
            "min_obs_h": self.min_obs_h,
            "min_obs_clearance_m": self.min_obs_clearance_m,
            "goal_dist_m": self.goal_dist_m,
            "intervention_norm": self.intervention_norm,
            "deadlock_active": self.deadlock_active,
            "deadlock_reason": self.deadlock_reason,
            "barrier_values": dict(self.barrier_values),
            "reason": self.reason,
        }


@dataclass(frozen=True)
class SimSummary:
    """Aggregate summary metrics for a completed closed-loop rollout."""

    scenario: str
    cbf_enabled: bool
    alpha: float
    dt_s: float
    alpha_dt: float
    euler_box_condition_ok: bool
    ticks: int
    duration_s: float
    start: tuple[float, float]
    goal: tuple[float, float]
    final_x: tuple[float, float]
    final_goal_dist_m: float
    goal_reached: bool
    goal_reached_tick: int | None
    min_h: float | None
    min_obs_h: float | None
    min_obs_clearance_m: float | None
    collision_occurred: bool
    intervention_ticks: int
    first_intervention_tick: int | None
    first_intervention_h: float | None
    first_intervention_obs_clearance_m: float | None
    max_intervention_norm: float
    deadlock_detected: bool
    deadlock_first_tick: int | None
    deadlock_reason: str
    fail_closed_count: int
    fail_closed_latched: bool
    fail_closed_first_tick: int | None
    fail_closed_reason: str
    halted_on_fail_closed: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "scenario": self.scenario,
            "cbf_enabled": self.cbf_enabled,
            "alpha": self.alpha,
            "dt_s": self.dt_s,
            "alpha_dt": self.alpha_dt,
            "euler_box_condition_ok": self.euler_box_condition_ok,
            "ticks": self.ticks,
            "duration_s": self.duration_s,
            "start": [self.start[0], self.start[1]],
            "goal": [self.goal[0], self.goal[1]],
            "final_x": [self.final_x[0], self.final_x[1]],
            "final_goal_dist_m": self.final_goal_dist_m,
            "goal_reached": self.goal_reached,
            "goal_reached_tick": self.goal_reached_tick,
            "min_h": self.min_h,
            "min_obs_h": self.min_obs_h,
            "min_obs_clearance_m": self.min_obs_clearance_m,
            "collision_occurred": self.collision_occurred,
            "intervention_ticks": self.intervention_ticks,
            "first_intervention_tick": self.first_intervention_tick,
            "first_intervention_h": self.first_intervention_h,
            "first_intervention_obs_clearance_m": self.first_intervention_obs_clearance_m,
            "max_intervention_norm": self.max_intervention_norm,
            "deadlock_detected": self.deadlock_detected,
            "deadlock_first_tick": self.deadlock_first_tick,
            "deadlock_reason": self.deadlock_reason,
            "fail_closed_count": self.fail_closed_count,
            "fail_closed_latched": self.fail_closed_latched,
            "fail_closed_first_tick": self.fail_closed_first_tick,
            "fail_closed_reason": self.fail_closed_reason,
            "halted_on_fail_closed": self.halted_on_fail_closed,
        }


def _min_obs_metrics(
    x: tuple[float, float],
    obstacles: Sequence[CircleObstacle],
) -> tuple[float | None, float | None]:
    if not obstacles:
        return None, None
    min_h = math.inf
    min_clr = math.inf
    for obs in obstacles:
        h_val = obs.barrier(x)
        clr = norm2((x[0] - obs.center[0], x[1] - obs.center[1])) - obs.effective_radius_m
        if h_val < min_h:
            min_h = h_val
        if clr < min_clr:
            min_clr = clr
    return min_h, min_clr


class CBFPointMassSimulator:
    """Deterministic closed-loop 2D point-mass simulator with CBF-QP safety filtering."""

    def __init__(self, config: CBFSimConfig, *, initial_x: Sequence[float] = ZERO_CMD_2D) -> None:
        self.config = config
        self.start = require_vec2(initial_x, "initial_x")
        self.x = self.start
        self.tick_index = 0
        self.t_s = 0.0
        self.fail_closed_latched = False
        self.fail_closed_reason = ""
        self.fail_closed_first_tick: int | None = None
        self.halted_on_fail_closed = False
        self.history: list[SimTick] = []
        self._stagnant_streak = 0
        self._deadlock_detected = False
        self._deadlock_first_tick: int | None = None
        self._deadlock_reason = ""
        self._goal_reached_tick: int | None = None

    def nominal_velocity(self) -> tuple[float, float]:
        cfg = self.config
        return (
            cfg.kp_gain * (cfg.goal[0] - self.x[0]),
            cfg.kp_gain * (cfg.goal[1] - self.x[1]),
        )

    def reset_fail_closed(self, operator_ack: Any) -> bool:
        """Clear fail-closed latch ONLY with strict `operator_ack is True` and safe state h >= 0."""
        if operator_ack is not True:
            return False
        cfg = self.config
        _, barriers = build_cbf_constraints(self.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift)
        if barriers and min(barriers.values()) < 0.0:
            return False
        self.fail_closed_latched = False
        self.fail_closed_reason = ""
        self.halted_on_fail_closed = False
        return True

    def step(self, u_nom_override: Sequence[float] | None = None) -> SimTick:
        """Advance the simulation by one fixed Forward Euler step dt_s."""
        cfg = self.config
        u_nom = self.nominal_velocity() if u_nom_override is None else require_vec2(u_nom_override, "u_nom_override")
        goal_dist = norm2((cfg.goal[0] - self.x[0], cfg.goal[1] - self.x[1]))

        if self.fail_closed_latched:
            _, barriers = build_cbf_constraints(self.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift)
            min_h = min(barriers.values()) if barriers else None
            min_obs_h, min_obs_clr = _min_obs_metrics(self.x, cfg.obstacles)
            rec = SimTick(
                tick=self.tick_index,
                t_s=round(self.t_s, 6),
                x=self.x,
                u_nom=u_nom,
                u_cmd=ZERO_CMD_2D,
                drift=cfg.drift,
                status="FAIL_CLOSED_LATCHED",
                feasible=False,
                safe_to_execute=False,
                fail_closed_latched=True,
                active_constraints=(),
                min_h=min_h,
                min_obs_h=min_obs_h,
                min_obs_clearance_m=min_obs_clr,
                goal_dist_m=goal_dist,
                intervention_norm=norm2(u_nom),
                deadlock_active=False,
                deadlock_reason="",
                barrier_values=barriers,
                reason=self.fail_closed_reason or "latched",
            )
            self.history.append(rec)
            self.tick_index += 1
            self.t_s += cfg.dt_s
            return rec

        if cfg.cbf_enabled:
            qp = filter_cbf_qp(
                self.x,
                u_nom,
                cfg.obstacles,
                cfg.box,
                cfg.actuator,
                cfg.alpha,
                cfg.drift,
            )
            u_cmd = qp.u_safe
            status = qp.status
            feasible = qp.feasible
            safe_to_exec = qp.safe_to_execute
            active = qp.active_constraints
            barriers = qp.barrier_values
            min_h = qp.min_h
            intervention = qp.intervention_norm
            reason = qp.reason
            if not qp.safe_to_execute:
                self.fail_closed_latched = True
                self.fail_closed_reason = f"{qp.status}:{qp.reason}"
                if self.fail_closed_first_tick is None:
                    self.fail_closed_first_tick = self.tick_index
                if cfg.halt_on_fail_closed:
                    self.halted_on_fail_closed = True
        else:
            _, barriers = build_cbf_constraints(self.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift)
            min_h = min(barriers.values()) if barriers else None
            u_cmd = cfg.actuator.clip(u_nom)
            status = STATUS_SAFE_NOMINAL if norm2((u_cmd[0] - u_nom[0], u_cmd[1] - u_nom[1])) <= 1e-12 else STATUS_SAFE_FILTERED
            feasible = True
            safe_to_exec = True
            active = ()
            intervention = norm2((u_cmd[0] - u_nom[0], u_cmd[1] - u_nom[1]))
            reason = "unfiltered_actuator_clip_only"

        min_obs_h, min_obs_clr = _min_obs_metrics(self.x, cfg.obstacles)
        if goal_dist <= cfg.goal_tol_m and self._goal_reached_tick is None:
            self._goal_reached_tick = self.tick_index

        # Detect myopic CBF-QP saddle-point deadlock (far from goal, feasible, stalled under active CBF).
        obs_names = {obs.name for obs in cfg.obstacles}
        active_obs = [name for name in active if name in obs_names]
        deadlock_now = False
        deadlock_reason = ""
        if (
            cfg.cbf_enabled
            and safe_to_exec
            and goal_dist > cfg.goal_tol_m
            and norm2(u_cmd) <= cfg.deadlock_speed_tol
            and norm2(u_nom) >= cfg.deadlock_min_nom_speed
            and len(active) >= 1
        ):
            self._stagnant_streak += 1
            if self._stagnant_streak >= cfg.deadlock_window_ticks:
                deadlock_now = True
                deadlock_reason = "symmetric_cbf_saddle" if len(active_obs) >= 2 else "cbf_stall"
                if not self._deadlock_detected:
                    self._deadlock_detected = True
                    self._deadlock_first_tick = self.tick_index
                    self._deadlock_reason = deadlock_reason
        else:
            self._stagnant_streak = 0

        rec = SimTick(
            tick=self.tick_index,
            t_s=round(self.t_s, 6),
            x=self.x,
            u_nom=u_nom,
            u_cmd=u_cmd,
            drift=cfg.drift,
            status=status,
            feasible=feasible,
            safe_to_execute=safe_to_exec,
            fail_closed_latched=self.fail_closed_latched,
            active_constraints=active,
            min_h=min_h,
            min_obs_h=min_obs_h,
            min_obs_clearance_m=min_obs_clr,
            goal_dist_m=goal_dist,
            intervention_norm=intervention,
            deadlock_active=deadlock_now,
            deadlock_reason=deadlock_reason,
            barrier_values=barriers,
            reason=reason,
        )
        self.history.append(rec)

        # Advance state by Forward Euler unless halted on software fail-closed latch.
        # NOTE: In real hardware, zeroing u_cmd cannot cancel physical external drift;
        # mechanical brakes / STO must take over once software latches fail-closed.
        if not (self.fail_closed_latched and cfg.halt_on_fail_closed):
            vx = cfg.drift[0] + u_cmd[0]
            vy = cfg.drift[1] + u_cmd[1]
            self.x = (self.x[0] + cfg.dt_s * vx, self.x[1] + cfg.dt_s * vy)

        self.tick_index += 1
        self.t_s += cfg.dt_s
        return rec

    def run(self, steps: int) -> list[SimTick]:
        if isinstance(steps, bool) or not isinstance(steps, int) or steps < 1:
            raise ValueError("steps must be an int >= 1")
        for _ in range(steps):
            self.step()
        return list(self.history)

    def summarize(self, scenario: str) -> SimSummary:
        if not self.history:
            raise ValueError("Cannot summarize an empty simulation history")
        cfg = self.config
        h_vals = [t.min_h for t in self.history if t.min_h is not None]
        obs_h_vals = [t.min_obs_h for t in self.history if t.min_obs_h is not None]
        obs_clr_vals = [t.min_obs_clearance_m for t in self.history if t.min_obs_clearance_m is not None]
        min_h = min(h_vals) if h_vals else None
        min_obs_h = min(obs_h_vals) if obs_h_vals else None
        min_obs_clr = min(obs_clr_vals) if obs_clr_vals else None

        # Check final post-step state barriers as well so last Euler update cannot hide a breach.
        _, final_barriers = build_cbf_constraints(self.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift)
        if final_barriers:
            f_min_h = min(final_barriers.values())
            min_h = f_min_h if min_h is None else min(min_h, f_min_h)
        f_obs_h, f_obs_clr = _min_obs_metrics(self.x, cfg.obstacles)
        if f_obs_h is not None:
            min_obs_h = f_obs_h if min_obs_h is None else min(min_obs_h, f_obs_h)
        if f_obs_clr is not None:
            min_obs_clr = f_obs_clr if min_obs_clr is None else min(min_obs_clr, f_obs_clr)

        # Count CBF interventions (only when CBF is enabled and active constraint modifies u_nom).
        obs_and_box_names = {obs.name for obs in cfg.obstacles} | {"box_x_min", "box_x_max", "box_y_min", "box_y_max"}
        cbf_interventions = [
            t for t in self.history
            if t.safe_to_execute and t.intervention_norm > 1e-6 and any(c in obs_and_box_names for c in t.active_constraints)
        ]
        first_int = cbf_interventions[0] if cbf_interventions else None
        final_dist = norm2((cfg.goal[0] - self.x[0], cfg.goal[1] - self.x[1]))
        if final_dist <= cfg.goal_tol_m and self._goal_reached_tick is None:
            self._goal_reached_tick = len(self.history)

        alpha_dt = cfg.alpha * cfg.dt_s
        return SimSummary(
            scenario=scenario,
            cbf_enabled=cfg.cbf_enabled,
            alpha=cfg.alpha,
            dt_s=cfg.dt_s,
            alpha_dt=alpha_dt,
            euler_box_condition_ok=(alpha_dt <= 1.0 + 1e-12),
            ticks=len(self.history),
            duration_s=round(len(self.history) * cfg.dt_s, 6),
            start=self.start,
            goal=cfg.goal,
            final_x=self.x,
            final_goal_dist_m=final_dist,
            goal_reached=(self._goal_reached_tick is not None),
            goal_reached_tick=self._goal_reached_tick,
            min_h=min_h,
            min_obs_h=min_obs_h,
            min_obs_clearance_m=min_obs_clr,
            collision_occurred=(min_h is not None and min_h < -1e-9),
            intervention_ticks=len(cbf_interventions),
            first_intervention_tick=first_int.tick if first_int is not None else None,
            first_intervention_h=first_int.min_obs_h if first_int is not None else None,
            first_intervention_obs_clearance_m=first_int.min_obs_clearance_m if first_int is not None else None,
            max_intervention_norm=max(t.intervention_norm for t in self.history),
            deadlock_detected=self._deadlock_detected,
            deadlock_first_tick=self._deadlock_first_tick,
            deadlock_reason=self._deadlock_reason,
            fail_closed_count=sum(1 for t in self.history if not t.safe_to_execute),
            fail_closed_latched=self.fail_closed_latched,
            fail_closed_first_tick=self.fail_closed_first_tick,
            fail_closed_reason=self.fail_closed_reason,
            halted_on_fail_closed=self.halted_on_fail_closed,
        )


def write_trace_jsonl(records: Iterable[dict[str, Any]], path: str | Path) -> Path:
    """Write trace dictionaries as UTF-8 JSONL (one JSON object per line)."""
    out_path = Path(path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as fh:
        for row in records:
            fh.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    return out_path
