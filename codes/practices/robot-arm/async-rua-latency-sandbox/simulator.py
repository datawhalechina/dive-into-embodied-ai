"""Deterministic 100 Hz pure-CPU simulator for async RUA latency benchmarks.

Models a 1D Cartesian end-effector axis coupled to a moving target or sudden
hazard, explicitly accounting for:
- RUABench-style wall-clock dilation factor ``gamma`` in {0, 1/8, 1/4, 1}.
- Synchronous turn blocking (``serial_blocking`` and ``offloaded_serial``).
- FlashRUA-style asynchronous Action-Stop decoupling (``flash_async_decoupled``)
  with reusable micro-actions and an independent ``QuickSpotter`` stop checker.
- Exact analytical constant-deceleration integration inside each 10 ms tick
  so simulated braking distances match ``v^2 / (2 * a_brake)`` closely.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any

from models import (
    RUABENCH_TIMING_MODES,
    SIDE_EFFECT_IRREVERSIBLE,
    SIDE_EFFECT_REVERSIBLE,
    SafetyInterlock,
    SchedulerProfile,
    check_preempt_margin,
    check_spotter_gate,
    compute_idle_sim_drift,
    compute_stopping_distance,
    compute_turn_latency,
    require_finite_number,
)


@dataclass(frozen=True)
class SandboxConfig:
    """Shared deterministic 100 Hz synthetic physics parameters."""

    dt_s: float = 0.01
    v_cruise_mps: float = 0.40
    a_brake_mps2: float = 1.60
    max_sim_time_s: float = 12.0
    intercept_tol_m: float = 0.035
    target_start_m: float = 0.30
    target_speed_mps: float = 0.05
    target_exit_m: float = 0.85
    hazard_trigger_s: float = 0.50
    hazard_x_m: float = 0.36

    def __post_init__(self) -> None:
        object.__setattr__(self, "dt_s", require_finite_number(self.dt_s, "dt_s", strict_min=0.0))
        object.__setattr__(
            self,
            "v_cruise_mps",
            require_finite_number(self.v_cruise_mps, "v_cruise_mps", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "a_brake_mps2",
            require_finite_number(self.a_brake_mps2, "a_brake_mps2", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "max_sim_time_s",
            require_finite_number(self.max_sim_time_s, "max_sim_time_s", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "intercept_tol_m",
            require_finite_number(self.intercept_tol_m, "intercept_tol_m", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "target_start_m",
            require_finite_number(self.target_start_m, "target_start_m", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "target_speed_mps",
            require_finite_number(self.target_speed_mps, "target_speed_mps", min_value=0.0),
        )
        object.__setattr__(
            self,
            "target_exit_m",
            require_finite_number(self.target_exit_m, "target_exit_m", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "hazard_trigger_s",
            require_finite_number(self.hazard_trigger_s, "hazard_trigger_s", min_value=0.0),
        )
        object.__setattr__(
            self,
            "hazard_x_m",
            require_finite_number(self.hazard_x_m, "hazard_x_m", strict_min=0.0),
        )
        if self.target_exit_m <= self.target_start_m:
            raise ValueError("target_exit_m must be > target_start_m")


@dataclass(frozen=True)
class TraceRecord:
    """Single deterministic UTF-8 JSONL trace row."""

    experiment: str
    profile: str
    tick: int
    sim_time_s: float
    wall_time_s: float
    gamma: float
    phase: str
    x_ee_m: float
    v_ee_mps: float
    x_ref_m: float
    idle_sim_drift_s: float
    gate_reason: str
    verdict: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "experiment": self.experiment,
            "profile": self.profile,
            "tick": self.tick,
            "sim_time_s": round(self.sim_time_s, 6),
            "wall_time_s": round(self.wall_time_s, 6),
            "gamma": self.gamma,
            "phase": self.phase,
            "x_ee_m": round(self.x_ee_m, 6),
            "v_ee_mps": round(self.v_ee_mps, 6),
            "x_ref_m": round(self.x_ref_m, 6),
            "idle_sim_drift_s": round(self.idle_sim_drift_s, 6),
            "gate_reason": self.gate_reason,
            "verdict": self.verdict,
        }


def _round_metrics(mapping: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, val in mapping.items():
        if isinstance(val, float):
            out[key] = round(val, 6)
        elif isinstance(val, list):
            out[key] = [_round_metrics(v) if isinstance(v, dict) else (round(v, 6) if isinstance(v, float) else v) for v in val]
        elif isinstance(val, dict):
            out[key] = _round_metrics(val)
        else:
            out[key] = val
    return out


def _advance_braking_step(x: float, v: float, a_brake: float, dt: float) -> tuple[float, float]:
    """Exact constant-deceleration kinematics over a single step of length *dt*."""
    if v <= 0.0:
        return x, 0.0
    t_stop = v / a_brake
    if t_stop <= dt:
        return x + 0.5 * v * t_stop, 0.0
    return x + v * dt - 0.5 * a_brake * dt * dt, v - a_brake * dt


def _quantize_ticks(duration_s: float, dt_s: float) -> int:
    """Convert non-negative duration to integer ticks without floating drift."""
    return max(0, int(round(duration_s / dt_s)))


def simulate_moving_target(
    profile: SchedulerProfile,
    gamma: float,
    cfg: SandboxConfig | None = None,
    *,
    planner_jitter_s: float = 0.0,
    experiment_name: str = "serial_vs_async",
    record_trace: bool = True,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Simulate moving-target interception under wall-clock dilation factor *gamma*."""
    c = cfg or SandboxConfig()
    g = require_finite_number(gamma, "gamma", min_value=0.0)
    jit = require_finite_number(planner_jitter_s, "planner_jitter_s", min_value=0.0)
    breakdown = compute_turn_latency(profile, jitter_s=jit)

    dt = c.dt_s
    x_ee = 0.0
    v_ee = 0.0
    x_target = c.target_start_m
    sim_t = 0.0
    wall_t = 0.0
    idle_drift_s = 0.0
    turns = 0
    tick = 0
    intercepted = False
    escaped = False
    trace: list[TraceRecord] = []

    def _log(phase: str, gate_reason: str = "OK", verdict: str = "RUNNING") -> None:
        if record_trace:
            trace.append(
                TraceRecord(
                    experiment=experiment_name,
                    profile=profile.name,
                    tick=tick,
                    sim_time_s=sim_t,
                    wall_time_s=wall_t,
                    gamma=g,
                    phase=phase,
                    x_ee_m=x_ee,
                    v_ee_mps=v_ee,
                    x_ref_m=x_target,
                    idle_sim_drift_s=idle_drift_s,
                    gate_reason=gate_reason,
                    verdict=verdict,
                )
            )

    if not profile.async_preempt:
        # Turn-based synchronous loop: wait (dilated by gamma) -> open-loop move toward stale snapshot.
        exec_ticks = max(1, _quantize_ticks(profile.t_exec_s, dt))
        while sim_t < c.max_sim_time_s and not intercepted and not escaped:
            turns += 1
            x_seen = x_target
            wait_s = breakdown.agent_wait_s
            wall_t += wait_s
            drift = compute_idle_sim_drift(g, wait_s)
            idle_drift_s += drift
            sim_t += drift
            x_target += c.target_speed_mps * drift
            v_ee = 0.0
            tick += 1
            _log("agent_wait_idle")

            if x_target > c.target_exit_m:
                escaped = True
                break

            # Execute toward the stale snapshot seen before thinking.
            for _ in range(exec_ticks):
                gap = x_seen - x_ee
                if abs(gap) <= 1e-9:
                    v_ee = 0.0
                else:
                    step = max(-c.v_cruise_mps * dt, min(c.v_cruise_mps * dt, gap))
                    v_ee = step / dt
                    x_ee += step
                sim_t += dt
                wall_t += dt
                x_target += c.target_speed_mps * dt
                tick += 1
                _log("sync_exec")

                if abs(x_target - x_ee) <= c.intercept_tol_m:
                    intercepted = True
                    break
                if x_target > c.target_exit_m:
                    escaped = True
                    break
    else:
        # FlashRUA-style async execution: one primitive-dispatch overhead, then continuous
        # reusable micro-action updates with QuickSpotter stopping right inside tolerance.
        turns = 1
        dispatch_wait = profile.dispatch_overhead_s
        wall_t += dispatch_wait
        drift = compute_idle_sim_drift(g, dispatch_wait)
        idle_drift_s += drift
        sim_t += drift
        x_target += c.target_speed_mps * drift
        tick += 1
        _log("primitive_dispatch")

        micro_ticks = max(1, _quantize_ticks(profile.t_exec_s, dt))
        while sim_t < c.max_sim_time_s and not intercepted and not escaped:
            x_seen = x_target
            for _ in range(micro_ticks):
                gap = x_seen - x_ee
                if gap > c.intercept_tol_m * 0.2:
                    v_ee = min(c.v_cruise_mps, gap / dt)
                elif gap < -c.intercept_tol_m * 0.2:
                    v_ee = max(-c.v_cruise_mps, gap / dt)
                else:
                    v_ee = 0.0
                x_ee += v_ee * dt
                sim_t += dt
                wall_t += dt
                x_target += c.target_speed_mps * dt
                tick += 1
                _log("async_micro_action")

                if abs(x_target - x_ee) <= c.intercept_tol_m:
                    intercepted = True
                    break
                if x_target > c.target_exit_m:
                    escaped = True
                    break
            turns += 1

    summary = _round_metrics(
        {
            "profile": profile.name,
            "gamma": g,
            "planner_jitter_s": jit,
            "intercepted": intercepted,
            "target_escaped": escaped,
            "turns": turns,
            "sim_time_s": sim_t,
            "wall_time_s": wall_t,
            "idle_sim_drift_s": idle_drift_s,
            "final_ee_m": x_ee,
            "final_target_m": x_target,
            "final_tracking_error_m": abs(x_target - x_ee),
            "turn_breakdown_s": breakdown.to_dict(),
        }
    )
    return summary, trace


def simulate_hazard_stop(
    profile: SchedulerProfile,
    cfg: SandboxConfig | None = None,
    *,
    planner_jitter_s: float = 0.0,
    experiment_name: str = "sudden_hazard_stop",
    spotter_frame_age_override_s: float | None = None,
    spotter_latency_override_s: float | None = None,
    spotter_stamp_missing: bool = False,
    side_effect_class: str = SIDE_EFFECT_REVERSIBLE,
    record_trace: bool = True,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Simulate a sudden hazard while cruising at ``v_cruise_mps`` at 100 Hz.

    For synchronous architectures (``serial_blocking``, ``offloaded_serial``),
    the hazard arrives when a blocking turn is underway: the actuator cannot
    begin braking until the remaining synchronous agent wait plus optional
    planner jitter and actuator commit floor ``tau_act_s`` finish.

    For ``flash_async_decoupled``, the slow planner experiences the exact same
    ``planner_jitter_s``, yet ``QuickSpotter`` runs independently on a bypass
    path and triggers braking after ``frame_age + tau_spot + tau_preempt + tau_act``
    (or fails closed immediately if freshness / spotter latency gates trip).
    """
    c = cfg or SandboxConfig()
    jit = require_finite_number(planner_jitter_s, "planner_jitter_s", min_value=0.0)
    interlock = SafetyInterlock()
    dt = c.dt_s

    if profile.async_preempt:
        frame_age = (
            profile.spotter_frame_age_s
            if spotter_frame_age_override_s is None
            else require_finite_number(spotter_frame_age_override_s, "spotter_frame_age_override_s", min_value=0.0)
        )
        spot_lat = (
            profile.tau_spot_s
            if spotter_latency_override_s is None
            else require_finite_number(spotter_latency_override_s, "spotter_latency_override_s", min_value=0.0)
        )
        t_stamp: float | None = None if spotter_stamp_missing else (c.hazard_trigger_s - frame_age)
        gate = check_spotter_gate(
            t_mono=c.hazard_trigger_s,
            t_frame_stamp=t_stamp,
            spotter_latency_s=spot_lat,
            max_frame_age_s=profile.max_frame_age_s,
            max_spotter_latency_s=profile.max_spotter_latency_s,
        )
        if not gate.ok:
            # Fail-closed immediately upon detecting bad/stale telemetry or slow monitor.
            detect_delay_s = profile.tau_preempt_s + profile.tau_act_s
            gate_reason = gate.reason
            stale_stop_event = 1
        else:
            detect_delay_s = frame_age + spot_lat + profile.tau_preempt_s + profile.tau_act_s
            gate_reason = "QUICK_SPOTTER_PREEMPT"
            stale_stop_event = 0
        margin_check = check_preempt_margin(
            v_rel_mps=c.v_cruise_mps,
            frame_age_s=frame_age,
            tau_spot_s=spot_lat,
            tau_preempt_s=profile.tau_preempt_s,
            tau_act_s=profile.tau_act_s,
            a_brake_mps2=c.a_brake_mps2,
            tau_react_max_s=0.15,
            r_margin_m=max(0.0, c.hazard_x_m - c.v_cruise_mps * c.hazard_trigger_s),
        )
    else:
        # Coupled path: slow-planner wait + jitter directly becomes reaction latency.
        detect_delay_s = profile.agent_wait_s + jit + profile.tau_act_s
        gate_reason = "SYNC_PLANNER_STOP"
        stale_stop_event = 0
        # Evaluate margin against the actual coupled pre-brake delay (agent wait + jitter).
        margin_check = check_preempt_margin(
            v_rel_mps=c.v_cruise_mps,
            frame_age_s=0.0,
            tau_spot_s=0.0,
            tau_preempt_s=profile.agent_wait_s + jit,
            tau_act_s=profile.tau_act_s,
            a_brake_mps2=c.a_brake_mps2,
            tau_react_max_s=0.15,
            r_margin_m=max(0.0, c.hazard_x_m - c.v_cruise_mps * c.hazard_trigger_s),
        )

    closed_form = compute_stopping_distance(c.v_cruise_mps, detect_delay_s, c.a_brake_mps2)

    cruise_ticks = _quantize_ticks(c.hazard_trigger_s, dt)
    coast_ticks = _quantize_ticks(detect_delay_s, dt)

    x_ee = 0.0
    v_ee = c.v_cruise_mps
    sim_t = 0.0
    tick = 0
    trace: list[TraceRecord] = []
    verdict = interlock.verdict()

    def _log(phase: str, reason: str) -> None:
        if record_trace:
            trace.append(
                TraceRecord(
                    experiment=experiment_name,
                    profile=profile.name,
                    tick=tick,
                    sim_time_s=sim_t,
                    wall_time_s=sim_t,
                    gamma=1.0,
                    phase=phase,
                    x_ee_m=x_ee,
                    v_ee_mps=v_ee,
                    x_ref_m=c.hazard_x_m,
                    idle_sim_drift_s=0.0,
                    gate_reason=reason,
                    verdict=verdict,
                )
            )

    # 1) Pre-hazard cruising segment.
    for _ in range(cruise_ticks):
        x_ee += v_ee * dt
        sim_t += dt
        tick += 1
        _log("cruise", "OK")

    x_at_hazard = x_ee

    # 2) Un-braked reaction / coasting segment (latency gap before brake hits actuator).
    for _ in range(coast_ticks):
        x_ee += v_ee * dt
        sim_t += dt
        tick += 1
        _log("reaction_coast", gate_reason)

    x_brake_start = x_ee
    verdict = interlock.bypass_stop(gate_reason, side_effect_class=side_effect_class, latch_estop=False)

    # 3) Exact constant-deceleration braking until complete standstill.
    while v_ee > 0.0:
        x_ee, v_ee = _advance_braking_step(x_ee, v_ee, c.a_brake_mps2, dt)
        sim_t += dt
        tick += 1
        _log("braking", gate_reason)

    x_stop = x_ee
    sim_reaction_dist_m = x_brake_start - x_at_hazard
    sim_braking_dist_m = x_stop - x_brake_start
    sim_stopping_dist_m = x_stop - x_at_hazard
    overshoot_m = max(0.0, x_stop - c.hazard_x_m)
    hazard_violated = x_stop > c.hazard_x_m

    summary = _round_metrics(
        {
            "profile": profile.name,
            "experiment": experiment_name,
            "planner_jitter_s": jit,
            "reaction_latency_s": detect_delay_s,
            "reaction_distance_m": sim_reaction_dist_m,
            "braking_distance_m": sim_braking_dist_m,
            "stopping_distance_m": sim_stopping_dist_m,
            "closed_form_stopping_distance_m": closed_form.stopping_distance_m,
            "closed_form_braking_distance_m": closed_form.braking_distance_m,
            "x_at_hazard_m": x_at_hazard,
            "x_stop_m": x_stop,
            "hazard_x_m": c.hazard_x_m,
            "overshoot_m": overshoot_m,
            "hazard_violated": hazard_violated,
            "stale_stop_events": stale_stop_event,
            "gate_reason": gate_reason,
            "verdict": verdict,
            "bypass_stop_count": interlock.bypass_stop_count,
            "preempt_margin_all_ok": margin_check.all_ok,
        }
    )
    return summary, trace


def simulate_stale_observation_suite(
    async_profile: SchedulerProfile,
    cfg: SandboxConfig | None = None,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Run fail-closed telemetry fault matrix and irreversible-contact UNKNOWN_STATE test."""
    c = cfg or SandboxConfig()
    cases: list[dict[str, Any]] = []
    all_trace: list[TraceRecord] = []

    fault_specs = (
        ("stale_frame", 1.0, 0.70, 0.03),
        ("missing_stamp", 1.0, None, 0.03),
        ("future_stamp", 1.0, 1.10, 0.03),
        ("spotter_timeout", 1.0, 0.98, 0.22),
    )

    stale_stop_total = 0
    for case_name, t_mono, t_stamp, spot_lat in fault_specs:
        gate = check_spotter_gate(
            t_mono=t_mono,
            t_frame_stamp=t_stamp,
            spotter_latency_s=spot_lat,
            max_frame_age_s=async_profile.max_frame_age_s,
            max_spotter_latency_s=async_profile.max_spotter_latency_s,
        )
        interlock = SafetyInterlock()
        if not gate.ok:
            stale_stop_total += 1
            verdict = interlock.bypass_stop(
                gate.reason,
                side_effect_class=SIDE_EFFECT_IRREVERSIBLE if case_name == "stale_frame" else SIDE_EFFECT_REVERSIBLE,
                latch_estop=False,
            )
            blocked_write = not interlock.allow_action(SIDE_EFFECT_REVERSIBLE)
            allowed_read = interlock.allow_action("read_only")
        else:
            verdict = interlock.verdict()
            blocked_write = False
            allowed_read = True

        cases.append(
            _round_metrics(
                {
                    "case": case_name,
                    "gate_ok": gate.ok,
                    "gate_reason": gate.reason,
                    "gate_action": gate.action,
                    "frame_age_s": gate.frame_age_s,
                    "verdict": verdict,
                    "write_blocked_after_fault": blocked_write,
                    "read_only_allowed_after_fault": allowed_read,
                    "bypass_stop_count": interlock.bypass_stop_count,
                }
            )
        )
        all_trace.append(
            TraceRecord(
                experiment="stale_observation",
                profile=async_profile.name,
                tick=len(all_trace) + 1,
                sim_time_s=t_mono,
                wall_time_s=t_mono,
                gamma=1.0,
                phase=case_name,
                x_ee_m=c.v_cruise_mps * c.hazard_trigger_s,
                v_ee_mps=0.0 if not gate.ok else c.v_cruise_mps,
                x_ref_m=c.hazard_x_m,
                idle_sim_drift_s=0.0,
                gate_reason=gate.reason,
                verdict=verdict,
            )
        )

    # Also verify closed-loop hazard stop under stale frame triggers immediate fail-closed stop.
    closed_loop_stale, stale_trace = simulate_hazard_stop(
        async_profile,
        c,
        experiment_name="stale_observation_closed_loop",
        spotter_frame_age_override_s=0.30,
        side_effect_class=SIDE_EFFECT_IRREVERSIBLE,
        record_trace=True,
    )
    all_trace.extend(stale_trace)

    # Verify strict operator_ack is True and idempotency replay protection on estop reset.
    guard = SafetyInterlock()
    guard.bypass_stop("fault_1", side_effect_class=SIDE_EFFECT_REVERSIBLE, latch_estop=True)
    bad_acks = {
        "int_1": guard.reset_estop(idempotency_key="bad-1", operator_ack=1).accepted,
        "str_true": guard.reset_estop(idempotency_key="bad-2", operator_ack="true").accepted,
        "str_false": guard.reset_estop(idempotency_key="bad-3", operator_ack="false").accepted,
        "none": guard.reset_estop(idempotency_key="bad-4", operator_ack=None).accepted,
        "false": guard.reset_estop(idempotency_key="bad-5", operator_ack=False).accepted,
    }
    good_reset = guard.reset_estop(idempotency_key="ok-1", operator_ack=True)
    guard.bypass_stop("fault_2_after_reset", side_effect_class=SIDE_EFFECT_REVERSIBLE, latch_estop=True)
    replayed_reset = guard.reset_estop(idempotency_key="ok-1", operator_ack=True)

    summary = _round_metrics(
        {
            "profile": async_profile.name,
            "max_frame_age_s": async_profile.max_frame_age_s,
            "max_spotter_latency_s": async_profile.max_spotter_latency_s,
            "stale_stop_events": stale_stop_total + closed_loop_stale["stale_stop_events"],
            "all_faults_failed_closed": all((not item["gate_ok"] and item["gate_action"] == "SAFE_STOP") for item in cases),
            "cases": cases,
            "closed_loop_stale": closed_loop_stale,
            "strict_ack_rejections": bad_acks,
            "good_reset_accepted": good_reset.accepted,
            "replay_keeps_new_estop_latched": (replayed_reset.replayed and guard.estop_latched),
        }
    )
    return summary, all_trace


def ruabench_timing_mode_names() -> tuple[tuple[str, float], ...]:
    """Return the public RUABench clock dilation spec definitions."""
    return RUABENCH_TIMING_MODES


def write_trace_jsonl(records: list[TraceRecord], output_path: str | Path) -> None:
    """Write trace records deterministically as UTF-8 JSONL."""
    target = Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec.to_dict(), ensure_ascii=False, sort_keys=True))
            fh.write("\n")
