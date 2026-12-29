"""Deterministic 100 Hz 1D human-robot approach and braking simulator (stdlib only).

Implements SSM separation monitoring, PFL speed capping (teaching budgets only),
fail-closed sensor frame-age validation, braking deceleration envelope fault
detection, unthrottled emergency-stop latching, strict `operator_ack is True`
manual reset semantics, and JSONL tick export.

EDUCATIONAL DISCLAIMER: Teaching simulation only; NOT a certified safety PLC,
biomechanical collision test, or ISO/TS 15066 / ISO 10218 compliance tool.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
from pathlib import Path
from typing import Any, Iterable

from models import (
    SSMParams,
    check_braking_envelope,
    compute_ssm_distance,
    diagnose_brake_drop,
    evaluate_impact,
    require_finite_number,
    series_stiffness,
    ssm_max_robot_speed,
)

STATE_ARMED = "ARMED"
STATE_SAFE_IDLE = "SAFE_IDLE"
STATE_ESTOP_LATCHED = "ESTOP_LATCHED"


@dataclass(frozen=True)
class RobotSafetyConfig:
    """Teaching parameters for the 100 Hz 1D safety envelope simulation."""

    dt_s: float = 0.01
    m_r_kg: float = 4.0
    m_h_kg: float = 2.5
    k_h_n_per_m: float = 40_000.0
    k_r_n_per_m: float = math.inf
    effective_area_m2: float = 2.0e-3
    # Synthetic teaching budgets matching Hardware Ch. 2 §2.3 (NOT ISO Annex A tables).
    force_limit_n: float = 100.0
    pressure_limit_pa: float = 250_000.0
    ssm: SSMParams = field(default_factory=SSMParams)
    max_speed_mps: float = 1.50
    max_accel_mps2: float = 2.00
    min_braking_decel_mps2: float = 5.00
    actual_decel_mps2: float = 5.00
    min_cmd_interval_s: float = 0.05
    brake_delay_s: float = 0.04
    enforce_ssm: bool = True
    enforce_pfl_cap: bool = True
    enforce_frame_age_gate: bool = True

    def __post_init__(self) -> None:
        object.__setattr__(self, "dt_s", require_finite_number(self.dt_s, "dt_s", strict_min=0.0))
        object.__setattr__(self, "m_r_kg", require_finite_number(self.m_r_kg, "m_r_kg", strict_min=0.0))
        object.__setattr__(self, "m_h_kg", require_finite_number(self.m_h_kg, "m_h_kg", strict_min=0.0, allow_pos_inf=True))
        object.__setattr__(self, "k_h_n_per_m", require_finite_number(self.k_h_n_per_m, "k_h_n_per_m", strict_min=0.0))
        object.__setattr__(self, "k_r_n_per_m", require_finite_number(self.k_r_n_per_m, "k_r_n_per_m", strict_min=0.0, allow_pos_inf=True))
        object.__setattr__(self, "effective_area_m2", require_finite_number(self.effective_area_m2, "effective_area_m2", strict_min=0.0))
        object.__setattr__(self, "force_limit_n", require_finite_number(self.force_limit_n, "force_limit_n", strict_min=0.0))
        object.__setattr__(self, "pressure_limit_pa", require_finite_number(self.pressure_limit_pa, "pressure_limit_pa", strict_min=0.0))
        object.__setattr__(self, "max_speed_mps", require_finite_number(self.max_speed_mps, "max_speed_mps", min_value=0.0))
        object.__setattr__(self, "max_accel_mps2", require_finite_number(self.max_accel_mps2, "max_accel_mps2", strict_min=0.0))
        object.__setattr__(self, "min_braking_decel_mps2", require_finite_number(self.min_braking_decel_mps2, "min_braking_decel_mps2", strict_min=0.0))
        object.__setattr__(self, "actual_decel_mps2", require_finite_number(self.actual_decel_mps2, "actual_decel_mps2", min_value=0.0))
        object.__setattr__(self, "min_cmd_interval_s", require_finite_number(self.min_cmd_interval_s, "min_cmd_interval_s", min_value=0.0))
        object.__setattr__(self, "brake_delay_s", require_finite_number(self.brake_delay_s, "brake_delay_s", min_value=0.0))


@dataclass(frozen=True)
class SimTick:
    """Immutable per-tick record suitable for JSONL export."""

    tick: int
    t_s: float
    x_robot_m: float
    x_human_m: float
    separation_m: float
    v_robot_mps: float
    v_cmd_mps: float
    v_cmd_throttled: bool
    v_ssm_cap_mps: float | None
    v_pfl_cap_mps: float | None
    frame_age_s: float | None
    s_p_m: float | None
    ssm_triggered: bool
    braking_active: bool
    decel_fault_detected: bool
    stale_frame_fault: bool
    estop_latched: bool
    estop_reason: str
    impact_detected: bool
    impact_force_n: float
    impact_pressure_pa: float
    measured_decel_mps2: float
    state: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "t_s": self.t_s,
            "x_robot_m": self.x_robot_m,
            "x_human_m": self.x_human_m,
            "separation_m": self.separation_m,
            "v_robot_mps": self.v_robot_mps,
            "v_cmd_mps": self.v_cmd_mps,
            "v_cmd_throttled": self.v_cmd_throttled,
            "v_ssm_cap_mps": self.v_ssm_cap_mps,
            "v_pfl_cap_mps": self.v_pfl_cap_mps,
            "frame_age_s": self.frame_age_s,
            "s_p_m": self.s_p_m,
            "ssm_triggered": self.ssm_triggered,
            "braking_active": self.braking_active,
            "decel_fault_detected": self.decel_fault_detected,
            "stale_frame_fault": self.stale_frame_fault,
            "estop_latched": self.estop_latched,
            "estop_reason": self.estop_reason,
            "impact_detected": self.impact_detected,
            "impact_force_n": self.impact_force_n,
            "impact_pressure_pa": self.impact_pressure_pa,
            "measured_decel_mps2": self.measured_decel_mps2,
            "state": self.state,
        }


@dataclass(frozen=True)
class SimSummary:
    """Aggregate metrics for a completed simulation run."""

    scenario: str
    mode: str
    ticks: int
    duration_s: float
    min_separation_m: float
    max_robot_speed_mps: float
    max_rel_speed_mps: float
    min_s_p_m: float | None
    max_s_p_m: float | None
    ssm_trigger_count: int
    stale_frame_count: int
    decel_fault_count: int
    estop_latched: bool
    estop_reason: str
    impact_occurred: bool
    impact_rel_speed_mps: float
    impact_force_n: float
    impact_pressure_pa: float
    force_exceeded: bool
    pressure_exceeded: bool
    limiting_factor: str
    braking_distance_m: float
    final_robot_speed_mps: float
    final_state: str
    brake_drop_m: float
    brake_drop_speed_mps: float
    brake_drop_hint: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "scenario": self.scenario,
            "mode": self.mode,
            "ticks": self.ticks,
            "duration_s": self.duration_s,
            "min_separation_m": self.min_separation_m,
            "max_robot_speed_mps": self.max_robot_speed_mps,
            "max_rel_speed_mps": self.max_rel_speed_mps,
            "min_s_p_m": self.min_s_p_m,
            "max_s_p_m": self.max_s_p_m,
            "ssm_trigger_count": self.ssm_trigger_count,
            "stale_frame_count": self.stale_frame_count,
            "decel_fault_count": self.decel_fault_count,
            "estop_latched": self.estop_latched,
            "estop_reason": self.estop_reason,
            "impact_occurred": self.impact_occurred,
            "impact_rel_speed_mps": self.impact_rel_speed_mps,
            "impact_force_n": self.impact_force_n,
            "impact_pressure_pa": self.impact_pressure_pa,
            "force_exceeded": self.force_exceeded,
            "pressure_exceeded": self.pressure_exceeded,
            "limiting_factor": self.limiting_factor,
            "braking_distance_m": self.braking_distance_m,
            "final_robot_speed_mps": self.final_robot_speed_mps,
            "final_state": self.final_state,
            "brake_drop_m": self.brake_drop_m,
            "brake_drop_speed_mps": self.brake_drop_speed_mps,
            "brake_drop_hint": self.brake_drop_hint,
        }


def _validate_frame_age(frame_age_s: Any, max_frame_age_s: float) -> tuple[bool, float | None, str]:
    if frame_age_s is None:
        return False, None, "FRAME_AGE_MISSING"
    if isinstance(frame_age_s, bool) or not isinstance(frame_age_s, (int, float)):
        return False, None, "FRAME_AGE_INVALID_TYPE"
    val = float(frame_age_s)
    if math.isnan(val) or math.isinf(val):
        return False, None, "FRAME_AGE_NON_FINITE"
    if val < 0.0:
        return False, val, "FRAME_AGE_NEGATIVE"
    if val > max_frame_age_s:
        return False, val, "FRAME_STALE"
    return True, val, "OK"


class SafetyEnvelopeSimulator:
    """Deterministic 100 Hz 1D approach/braking loop with fail-closed safety monitor."""

    def __init__(
        self,
        config: RobotSafetyConfig | None = None,
        *,
        initial_robot_x_m: float = 0.0,
        initial_human_x_m: float = 2.0,
        initial_robot_speed_mps: float = 0.0,
        start_armed: bool = True,
    ) -> None:
        self.config = config if config is not None else RobotSafetyConfig()
        self.x_robot_m = require_finite_number(initial_robot_x_m, "initial_robot_x_m")
        self.x_human_m = require_finite_number(initial_human_x_m, "initial_human_x_m")
        if self.x_human_m < self.x_robot_m:
            raise ValueError("initial_human_x_m must be >= initial_robot_x_m")
        self.v_robot_mps = require_finite_number(initial_robot_speed_mps, "initial_robot_speed_mps", min_value=0.0)
        self.state = STATE_ARMED if start_armed else STATE_SAFE_IDLE
        self.estop_latched = False
        self.estop_reason = ""
        self.tick_index = 0
        self.t_s = 0.0
        self._last_cmd_accept_t: float | None = None
        self._accepted_cmd_v = self.v_robot_mps
        self.history: list[SimTick] = []

        self._impact_occurred = False
        self._impact_rel_speed = 0.0
        self._impact_force = 0.0
        self._impact_pressure = 0.0
        self._force_exceeded = False
        self._pressure_exceeded = False
        self._limiting_factor = "none"
        self._braking_start_x: float | None = None
        self._braking_end_x: float | None = None
        self._ssm_stopping = False

    @property
    def separation_m(self) -> float:
        return max(0.0, self.x_human_m - self.x_robot_m)

    def trigger_estop(self, reason: str = "operator_estop") -> None:
        """Unthrottled safety bypass: immediately latches ESTOP and zeroes commanded motion."""
        label = reason.strip() if isinstance(reason, str) and reason.strip() else "operator_estop"
        if not self.estop_latched:
            self.estop_reason = label
        self.estop_latched = True
        self.state = STATE_ESTOP_LATCHED
        self._accepted_cmd_v = 0.0

    def reset_estop(self, operator_ack: Any, *, fault_cleared: bool = True) -> bool:
        """Reset ESTOP latch ONLY with strict `operator_ack is True`, halted speed, and cleared fault.

        Transitions to SAFE_IDLE (zero motion), never directly back to ARMED cruise.
        """
        if operator_ack is not True:
            return False
        if fault_cleared is not True:
            return False
        if self.v_robot_mps > 1e-9:
            return False
        if not self.estop_latched:
            return True
        self.estop_latched = False
        self.estop_reason = ""
        self.state = STATE_SAFE_IDLE
        self._accepted_cmd_v = 0.0
        self._braking_start_x = None
        self._braking_end_x = None
        return True

    def arm(self, operator_ack: Any) -> bool:
        """Explicitly transition SAFE_IDLE -> ARMED after manual acknowledgement."""
        if operator_ack is not True:
            return False
        if self.estop_latched:
            return False
        self.state = STATE_ARMED
        return True

    def step(
        self,
        v_cmd_mps: float,
        v_human_toward_mps: float = 0.0,
        frame_age_s: Any = 0.0,
        *,
        estop_request: bool = False,
        estop_reason: str = "operator_estop",
    ) -> SimTick:
        """Advance the simulation by one fixed tick dt_s."""
        cfg = self.config
        dt = cfg.dt_s
        v_cmd = require_finite_number(v_cmd_mps, "v_cmd_mps", min_value=0.0)
        v_h_toward = require_finite_number(v_human_toward_mps, "v_human_toward_mps", min_value=0.0)

        # 1. Unthrottled emergency stop bypass runs ahead of throttle/motion logic.
        if estop_request is True:
            self.trigger_estop(estop_reason)

        # 2. Non-stop command throttle (demonstrates why estop MUST bypass throttling).
        throttled = False
        if not self.estop_latched and self.state == STATE_ARMED:
            if self._last_cmd_accept_t is not None and (self.t_s - self._last_cmd_accept_t) + 1e-12 < cfg.min_cmd_interval_s:
                throttled = True
                eff_cmd_v = self._accepted_cmd_v
            else:
                self._last_cmd_accept_t = self.t_s
                self._accepted_cmd_v = v_cmd
                eff_cmd_v = v_cmd
        else:
            eff_cmd_v = 0.0

        # 3. Frame-age / missing / non-finite gate (fail-closed).
        stale_fault = False
        age_ok, valid_age, age_reason = _validate_frame_age(frame_age_s, cfg.ssm.max_frame_age_s)
        if cfg.enforce_frame_age_gate and not age_ok:
            stale_fault = True
            self.trigger_estop(age_reason)

        # 4. Evaluate SSM and PFL speed limits when age is valid and finite.
        sep_before = self.separation_m
        s_p_val: float | None = None
        v_ssm_cap: float | None = None
        v_pfl_cap: float | None = None
        ssm_triggered = False

        k_eff = series_stiffness(cfg.k_h_n_per_m, cfg.k_r_n_per_m)
        if age_ok and valid_age is not None:
            ssm_res = compute_ssm_distance(self.v_robot_mps, cfg.ssm, frame_age_s=valid_age)
            s_p_val = ssm_res.s_p_m
            if cfg.enforce_ssm:
                v_ssm_cap = ssm_max_robot_speed(sep_before, cfg.ssm, frame_age_s=valid_age)
                if sep_before <= s_p_val or self._ssm_stopping:
                    ssm_triggered = True
                    self._ssm_stopping = True
        else:
            # Conservative zero cap when sensor frame is invalid or stale.
            if cfg.enforce_ssm:
                v_ssm_cap = 0.0
                self._ssm_stopping = True

        if cfg.enforce_pfl_cap:
            pfl_ref = evaluate_impact(
                m_r_kg=cfg.m_r_kg,
                m_h_kg=cfg.m_h_kg,
                k_eff_n_per_m=k_eff,
                v_rel_mps=0.0,
                force_limit_n=cfg.force_limit_n,
                pressure_limit_pa=cfg.pressure_limit_pa,
                effective_area_m2=cfg.effective_area_m2,
            )
            v_pfl_cap = max(0.0, pfl_ref.max_allowed_rel_speed_mps - v_h_toward)

        # 5. Select target velocity and braking mode.
        prev_v = self.v_robot_mps
        braking_active = False
        if self.estop_latched or self.state != STATE_ARMED or ssm_triggered or self._impact_occurred:
            target_v = 0.0
            braking_active = prev_v > 0.0
        else:
            cap = cfg.max_speed_mps
            if v_ssm_cap is not None:
                cap = min(cap, v_ssm_cap)
            if v_pfl_cap is not None:
                cap = min(cap, v_pfl_cap)
            target_v = min(eff_cmd_v, cap)
            if target_v < prev_v - 1e-12:
                braking_active = True

        # 6. Apply acceleration / braking limits.
        if self._impact_occurred:
            next_v = 0.0
        elif target_v >= prev_v:
            next_v = min(target_v, prev_v + cfg.max_accel_mps2 * dt)
        else:
            next_v = max(target_v, prev_v - cfg.actual_decel_mps2 * dt)

        # 7. Braking deceleration envelope check (only during active stop/emergency braking).
        decel_fault = False
        measured_decel = (prev_v - next_v) / dt
        active_stop_brake = (self.estop_latched or ssm_triggered) and (prev_v > 1e-9) and (not self._impact_occurred)
        if active_stop_brake:
            if self._braking_start_x is None:
                self._braking_start_x = self.x_robot_m
            env = check_braking_envelope(prev_v, next_v, dt, cfg.min_braking_decel_mps2)
            if not env.within_envelope:
                decel_fault = True
                self.trigger_estop("DECEL_ENVELOPE_VIOLATION")

        # 8. Advance 1D kinematics (trapezoidal position integration).
        avg_v = 0.5 * (prev_v + next_v)
        self.x_robot_m += avg_v * dt
        self.x_human_m -= v_h_toward * dt
        if active_stop_brake and next_v == 0.0 and self._braking_start_x is not None and self._braking_end_x is None:
            self._braking_end_x = self.x_robot_m

        # 9. Detect first contact impact.
        impact_now = False
        impact_f = 0.0
        impact_p = 0.0
        sep_after = self.separation_m
        if (not self._impact_occurred) and (self.x_human_m <= self.x_robot_m) and (prev_v + v_h_toward > 0.0):
            impact_now = True
            self._impact_occurred = True
            v_rel = prev_v + v_h_toward
            imp = evaluate_impact(
                m_r_kg=cfg.m_r_kg,
                m_h_kg=cfg.m_h_kg,
                k_eff_n_per_m=k_eff,
                v_rel_mps=v_rel,
                force_limit_n=cfg.force_limit_n,
                pressure_limit_pa=cfg.pressure_limit_pa,
                effective_area_m2=cfg.effective_area_m2,
            )
            self._impact_rel_speed = v_rel
            self._impact_force = imp.peak_force_n
            self._impact_pressure = imp.peak_pressure_pa
            self._force_exceeded = imp.force_exceeded
            self._pressure_exceeded = imp.pressure_exceeded
            self._limiting_factor = imp.limiting_factor
            impact_f = imp.peak_force_n
            impact_p = imp.peak_pressure_pa
            self.x_robot_m = self.x_human_m
            sep_after = 0.0
            next_v = 0.0
            if cfg.enforce_ssm or cfg.enforce_pfl_cap:
                self.trigger_estop("IMPACT_DETECTED")

        # Clear transient SSM protective stop hold once halted and separation exceeds static rest margin.
        if self._ssm_stopping and next_v == 0.0 and age_ok and valid_age is not None:
            s_p_rest = compute_ssm_distance(0.0, cfg.ssm, frame_age_s=valid_age).s_p_m
            if sep_after > s_p_rest:
                self._ssm_stopping = False

        self.v_robot_mps = next_v
        record = SimTick(
            tick=self.tick_index,
            t_s=round(self.t_s, 6),
            x_robot_m=self.x_robot_m,
            x_human_m=self.x_human_m,
            separation_m=sep_after,
            v_robot_mps=self.v_robot_mps,
            v_cmd_mps=v_cmd,
            v_cmd_throttled=throttled,
            v_ssm_cap_mps=v_ssm_cap,
            v_pfl_cap_mps=v_pfl_cap,
            frame_age_s=valid_age if (valid_age is not None and math.isfinite(valid_age)) else None,
            s_p_m=s_p_val,
            ssm_triggered=ssm_triggered,
            braking_active=braking_active,
            decel_fault_detected=decel_fault,
            stale_frame_fault=stale_fault,
            estop_latched=self.estop_latched,
            estop_reason=self.estop_reason,
            impact_detected=impact_now,
            impact_force_n=impact_f,
            impact_pressure_pa=impact_p,
            measured_decel_mps2=measured_decel,
            state=self.state,
        )
        self.history.append(record)
        self.tick_index += 1
        self.t_s += dt
        return record

    def summarize(self, scenario: str, mode: str) -> SimSummary:
        """Compute aggregate summary metrics over all recorded ticks."""
        cfg = self.config
        if not self.history:
            raise ValueError("Cannot summarize an empty simulation history")
        sp_vals = [t.s_p_m for t in self.history if t.s_p_m is not None]
        braking_dist = 0.0
        if self._braking_start_x is not None:
            end_x = self._braking_end_x if self._braking_end_x is not None else self.x_robot_m
            braking_dist = max(0.0, end_x - self._braking_start_x)
        drop = diagnose_brake_drop(cfg.brake_delay_s, mass_kg=cfg.m_r_kg)
        max_rel = max(
            (t.v_robot_mps for t in self.history),
            default=0.0,
        )
        if self._impact_occurred:
            max_rel = max(max_rel, self._impact_rel_speed)
        return SimSummary(
            scenario=scenario,
            mode=mode,
            ticks=len(self.history),
            duration_s=round(len(self.history) * cfg.dt_s, 6),
            min_separation_m=min(t.separation_m for t in self.history),
            max_robot_speed_mps=max(t.v_robot_mps for t in self.history),
            max_rel_speed_mps=max_rel,
            min_s_p_m=min(sp_vals) if sp_vals else None,
            max_s_p_m=max(sp_vals) if sp_vals else None,
            ssm_trigger_count=sum(1 for t in self.history if t.ssm_triggered),
            stale_frame_count=sum(1 for t in self.history if t.stale_frame_fault),
            decel_fault_count=sum(1 for t in self.history if t.decel_fault_detected),
            estop_latched=self.estop_latched,
            estop_reason=self.estop_reason,
            impact_occurred=self._impact_occurred,
            impact_rel_speed_mps=self._impact_rel_speed,
            impact_force_n=self._impact_force,
            impact_pressure_pa=self._impact_pressure,
            force_exceeded=self._force_exceeded,
            pressure_exceeded=self._pressure_exceeded,
            limiting_factor=self._limiting_factor,
            braking_distance_m=braking_dist,
            final_robot_speed_mps=self.v_robot_mps,
            final_state=self.state,
            brake_drop_m=drop.free_fall_drop_m,
            brake_drop_speed_mps=drop.free_fall_speed_mps,
            brake_drop_hint=drop.safe_stop_mode_hint,
        )


def write_trace_jsonl(records: Iterable[dict[str, Any]], path: str | Path) -> Path:
    """Write trace dictionaries as UTF-8 JSONL (one JSON object per line)."""
    out_path = Path(path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as fh:
        for row in records:
            fh.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    return out_path
