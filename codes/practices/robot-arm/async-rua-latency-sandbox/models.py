"""Pure-CPU async Action-Stop decoupled RUA scheduling models (stdlib only).

EDUCATIONAL DISCLAIMER
----------------------
This module implements a synthetic, deterministic teaching benchmark comparing:
- ``serial_blocking``: turn-based blocking RUA (mental 3D geometry + long CoT).
- ``offloaded_serial``: Fast-RUA-style 3D tool offload + concise reasoning,
  still coupled on one synchronous turn path.
- ``flash_async_decoupled``: FlashRUA-style asynchronous Action-Stop decoupling
  with reusable micro-actions and a lightweight ``QuickSpotter`` stop checker.

All timing constants, speeds, decelerations, margins, and scenario geometries
are explicitly labeled SYNTHETIC TEACHING PARAMETERS:
- This sandbox does NOT reproduce, equate to, or impersonate official RUABench
  leaderboard scores, Fast-RUA / FlashRUA / RUAcc-3D paper measurements, or
  real GPU/VLM inference latency.
- It CANNOT replace certified safety PLCs, hardware STO/SS1 circuits, ISO
  10218-1/2:2025 risk assessments, or full-dynamics robot controllers.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

TEACHING_DISCLAIMER = (
    "Synthetic deterministic teaching benchmark only (stdlib Python). "
    "All timing and kinematics parameters are educational placeholders; "
    "NOT equivalent to real RUABench scores, published paper timings, or "
    "certified functional safety / hardware STO/SS1 systems."
)

SIDE_EFFECT_READ_ONLY = "read_only"
SIDE_EFFECT_REVERSIBLE = "reversible_motion"
SIDE_EFFECT_IRREVERSIBLE = "irreversible_contact"
VALID_SIDE_EFFECTS = (
    SIDE_EFFECT_READ_ONLY,
    SIDE_EFFECT_REVERSIBLE,
    SIDE_EFFECT_IRREVERSIBLE,
)

VERDICT_RUNNING = "RUNNING"
VERDICT_PREEMPTED_SAFE = "PREEMPTED_SAFE"
VERDICT_UNKNOWN_STATE = "UNKNOWN_STATE"
VERDICT_ESTOP_LATCHED = "ESTOP_LATCHED"

RUABENCH_TIMING_MODES: tuple[tuple[str, float], ...] = (
    ("Offline", 0.0),
    ("Online-Slow", 0.125),
    ("Online-Medium", 0.25),
    ("Online-Real-Time", 1.0),
)


def require_finite_number(
    value: Any,
    name: str,
    *,
    min_value: float | None = None,
    strict_min: float | None = None,
) -> float:
    """Validate that *value* is a real int/float (excluding bool, None, NaN, and Inf)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite real number, got {type(value).__name__}")
    out = float(value)
    if not math.isfinite(out):
        raise ValueError(f"{name} must be finite, got {out!r}")
    if strict_min is not None and not (out > strict_min):
        raise ValueError(f"{name} must be > {strict_min}, got {out!r}")
    if min_value is not None and not (out >= min_value):
        raise ValueError(f"{name} must be >= {min_value}, got {out!r}")
    return out


def is_finite_number(value: Any) -> bool:
    """Return True iff *value* is a real finite int/float (excluding bool)."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def require_non_empty_str(value: Any, name: str) -> str:
    """Validate that *value* is a non-empty string after stripping whitespace."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name} must be a non-empty string")
    return value.strip()


def require_side_effect(value: Any) -> str:
    """Validate side-effect classification enum string."""
    if not isinstance(value, str) or value not in VALID_SIDE_EFFECTS:
        raise ValueError(f"side_effect_class must be one of {VALID_SIDE_EFFECTS}, got {value!r}")
    return value


@dataclass(frozen=True)
class SchedulerProfile:
    """Synthetic timing parameters for one RUA scheduling architecture."""

    name: str
    label: str
    t_cap_s: float
    t_geom_s: float
    t_think_s: float
    t_gen_s: float
    t_guard_s: float
    t_exec_s: float
    async_preempt: bool
    spotter_enabled: bool
    spotter_frame_age_s: float = 0.0
    tau_spot_s: float = 0.0
    tau_preempt_s: float = 0.0
    max_frame_age_s: float = 0.25
    max_spotter_latency_s: float = 0.15
    tau_act_s: float = 0.02
    dispatch_overhead_s: float = 0.0

    def __post_init__(self) -> None:
        object.__setattr__(self, "name", require_non_empty_str(self.name, "name"))
        object.__setattr__(self, "label", require_non_empty_str(self.label, "label"))
        for field_name in (
            "t_cap_s",
            "t_geom_s",
            "t_think_s",
            "t_gen_s",
            "t_guard_s",
            "t_exec_s",
            "spotter_frame_age_s",
            "tau_spot_s",
            "tau_preempt_s",
            "tau_act_s",
            "dispatch_overhead_s",
        ):
            val = getattr(self, field_name)
            object.__setattr__(self, field_name, require_finite_number(val, field_name, min_value=0.0))
        object.__setattr__(
            self,
            "max_frame_age_s",
            require_finite_number(self.max_frame_age_s, "max_frame_age_s", strict_min=0.0),
        )
        object.__setattr__(
            self,
            "max_spotter_latency_s",
            require_finite_number(self.max_spotter_latency_s, "max_spotter_latency_s", strict_min=0.0),
        )
        if not isinstance(self.async_preempt, bool):
            raise ValueError("async_preempt must be a bool")
        if not isinstance(self.spotter_enabled, bool):
            raise ValueError("spotter_enabled must be a bool")
        if self.async_preempt and not self.spotter_enabled:
            raise ValueError("async_preempt=True requires spotter_enabled=True")

    @property
    def agent_wait_s(self) -> float:
        """Non-execution synchronous turn latency (capture + geom + think + gen + guard)."""
        return self.t_cap_s + self.t_geom_s + self.t_think_s + self.t_gen_s + self.t_guard_s

    @property
    def turn_latency_s(self) -> float:
        """Full synchronous turn duration (agent wait + action execution segment)."""
        return self.agent_wait_s + self.t_exec_s

    @property
    def nominal_stop_path_s(self) -> float:
        """Nominal stop-check reaction latency excluding actuator commit floor."""
        if self.async_preempt:
            return self.spotter_frame_age_s + self.tau_spot_s + self.tau_preempt_s
        return self.agent_wait_s

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "label": self.label,
            "t_cap_s": self.t_cap_s,
            "t_geom_s": self.t_geom_s,
            "t_think_s": self.t_think_s,
            "t_gen_s": self.t_gen_s,
            "t_guard_s": self.t_guard_s,
            "t_exec_s": self.t_exec_s,
            "agent_wait_s": self.agent_wait_s,
            "turn_latency_s": self.turn_latency_s,
            "async_preempt": self.async_preempt,
            "spotter_enabled": self.spotter_enabled,
            "spotter_frame_age_s": self.spotter_frame_age_s,
            "tau_spot_s": self.tau_spot_s,
            "tau_preempt_s": self.tau_preempt_s,
            "max_frame_age_s": self.max_frame_age_s,
            "max_spotter_latency_s": self.max_spotter_latency_s,
            "tau_act_s": self.tau_act_s,
            "dispatch_overhead_s": self.dispatch_overhead_s,
        }


def default_profiles() -> dict[str, SchedulerProfile]:
    """Return the three canonical synthetic teaching profiles.

    Note: flash_async_decoupled intentionally assigns a *larger* slow-planner
    ``t_think_s`` than ``offloaded_serial`` (0.45 s vs 0.22 s) to demonstrate
    that decoupling stop checking into ``QuickSpotter`` keeps emergency braking
    bounded even when the slow planner is slower.
    """
    return {
        "serial_blocking": SchedulerProfile(
            name="serial_blocking",
            label="Architecture A: Serial Blocking RUA (synthetic baseline)",
            t_cap_s=0.02,
            t_geom_s=0.40,
            t_think_s=0.80,
            t_gen_s=0.30,
            t_guard_s=0.01,
            t_exec_s=0.25,
            async_preempt=False,
            spotter_enabled=False,
            tau_act_s=0.02,
        ),
        "offloaded_serial": SchedulerProfile(
            name="offloaded_serial",
            label="Architecture B: 3D Offloaded + Concise Serial RUA (synthetic)",
            t_cap_s=0.02,
            t_geom_s=0.05,
            t_think_s=0.22,
            t_gen_s=0.08,
            t_guard_s=0.01,
            t_exec_s=0.20,
            async_preempt=False,
            spotter_enabled=False,
            tau_act_s=0.02,
        ),
        "flash_async_decoupled": SchedulerProfile(
            name="flash_async_decoupled",
            label="Architecture C: Async Action-Stop Decoupled RUA + QuickSpotter (synthetic)",
            t_cap_s=0.02,
            t_geom_s=0.05,
            t_think_s=0.45,
            t_gen_s=0.10,
            t_guard_s=0.01,
            t_exec_s=0.06,
            async_preempt=True,
            spotter_enabled=True,
            spotter_frame_age_s=0.02,
            tau_spot_s=0.03,
            tau_preempt_s=0.01,
            max_frame_age_s=0.25,
            max_spotter_latency_s=0.15,
            tau_act_s=0.02,
            dispatch_overhead_s=0.08,
        ),
    }


@dataclass(frozen=True)
class TurnLatencyBreakdown:
    """Explicit decomposition of one synchronous RUA turn latency."""

    t_cap_s: float
    t_geom_s: float
    t_think_s: float
    t_gen_s: float
    t_guard_s: float
    t_exec_s: float
    jitter_s: float
    agent_wait_s: float
    t_turn_s: float

    def to_dict(self) -> dict[str, float]:
        return {
            "t_cap_s": self.t_cap_s,
            "t_geom_s": self.t_geom_s,
            "t_think_s": self.t_think_s,
            "t_gen_s": self.t_gen_s,
            "t_guard_s": self.t_guard_s,
            "t_exec_s": self.t_exec_s,
            "jitter_s": self.jitter_s,
            "agent_wait_s": self.agent_wait_s,
            "t_turn_s": self.t_turn_s,
        }


def compute_turn_latency(profile: SchedulerProfile, jitter_s: float = 0.0) -> TurnLatencyBreakdown:
    """Compute synchronous turn latency breakdown T_turn = T_cap + T_geom + T_think + T_gen + T_guard + T_exec + jitter."""
    if not isinstance(profile, SchedulerProfile):
        raise ValueError(f"Expected SchedulerProfile, got {type(profile).__name__}")
    jit = require_finite_number(jitter_s, "jitter_s", min_value=0.0)
    wait_s = profile.agent_wait_s + jit
    total_s = wait_s + profile.t_exec_s
    return TurnLatencyBreakdown(
        t_cap_s=profile.t_cap_s,
        t_geom_s=profile.t_geom_s,
        t_think_s=profile.t_think_s,
        t_gen_s=profile.t_gen_s,
        t_guard_s=profile.t_guard_s,
        t_exec_s=profile.t_exec_s,
        jitter_s=jit,
        agent_wait_s=wait_s,
        t_turn_s=total_s,
    )


def compute_idle_sim_drift(gamma: float, agent_wait_s: float) -> float:
    """Compute simulation clock drift while waiting for the agent: delta_t_idle = gamma * T_wall_agent."""
    g = require_finite_number(gamma, "gamma", min_value=0.0)
    w = require_finite_number(agent_wait_s, "agent_wait_s", min_value=0.0)
    return g * w


@dataclass(frozen=True)
class StoppingEnvelope:
    """Closed-form emergency reaction and braking distance decomposition."""

    speed_mps: float
    reaction_latency_s: float
    a_brake_mps2: float
    reaction_distance_m: float
    braking_distance_m: float
    stopping_distance_m: float
    braking_time_s: float

    def to_dict(self) -> dict[str, float]:
        return {
            "speed_mps": self.speed_mps,
            "reaction_latency_s": self.reaction_latency_s,
            "a_brake_mps2": self.a_brake_mps2,
            "reaction_distance_m": self.reaction_distance_m,
            "braking_distance_m": self.braking_distance_m,
            "stopping_distance_m": self.stopping_distance_m,
            "braking_time_s": self.braking_time_s,
        }


def compute_stopping_distance(
    speed_mps: float,
    reaction_latency_s: float,
    a_brake_mps2: float,
) -> StoppingEnvelope:
    """Closed-form stopping distance d_stop = v * tau_react + v^2 / (2 * a_brake)."""
    v = require_finite_number(speed_mps, "speed_mps", min_value=0.0)
    tau = require_finite_number(reaction_latency_s, "reaction_latency_s", min_value=0.0)
    a = require_finite_number(a_brake_mps2, "a_brake_mps2", strict_min=0.0)
    d_react = v * tau
    d_brake = (v * v) / (2.0 * a)
    t_brake = v / a
    return StoppingEnvelope(
        speed_mps=v,
        reaction_latency_s=tau,
        a_brake_mps2=a,
        reaction_distance_m=d_react,
        braking_distance_m=d_brake,
        stopping_distance_m=d_react + d_brake,
        braking_time_s=t_brake,
    )


@dataclass(frozen=True)
class PreemptMarginResult:
    """Evaluation of async preemption time and distance margin invariants."""

    total_delay_s: float
    time_budget_ok: bool
    stopping_distance_m: float
    space_budget_ok: bool
    remaining_margin_m: float
    all_ok: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "total_delay_s": self.total_delay_s,
            "time_budget_ok": self.time_budget_ok,
            "stopping_distance_m": self.stopping_distance_m,
            "space_budget_ok": self.space_budget_ok,
            "remaining_margin_m": self.remaining_margin_m,
            "all_ok": self.all_ok,
        }


def check_preempt_margin(
    *,
    v_rel_mps: float,
    frame_age_s: float,
    tau_spot_s: float,
    tau_preempt_s: float,
    a_brake_mps2: float,
    tau_react_max_s: float,
    r_margin_m: float,
    tau_act_s: float = 0.0,
) -> PreemptMarginResult:
    """Verify a_spot + tau_spot + tau_preempt + tau_act <= tau_react_max and d_stop <= r_margin."""
    v = require_finite_number(v_rel_mps, "v_rel_mps", min_value=0.0)
    a_spot = require_finite_number(frame_age_s, "frame_age_s", min_value=0.0)
    t_spot = require_finite_number(tau_spot_s, "tau_spot_s", min_value=0.0)
    t_pre = require_finite_number(tau_preempt_s, "tau_preempt_s", min_value=0.0)
    t_act = require_finite_number(tau_act_s, "tau_act_s", min_value=0.0)
    a_dec = require_finite_number(a_brake_mps2, "a_brake_mps2", strict_min=0.0)
    t_max = require_finite_number(tau_react_max_s, "tau_react_max_s", strict_min=0.0)
    r_mar = require_finite_number(r_margin_m, "r_margin_m", min_value=0.0)

    total_delay = a_spot + t_spot + t_pre + t_act
    env = compute_stopping_distance(v, total_delay, a_dec)
    time_ok = total_delay <= t_max
    space_ok = env.stopping_distance_m <= r_mar
    return PreemptMarginResult(
        total_delay_s=total_delay,
        time_budget_ok=time_ok,
        stopping_distance_m=env.stopping_distance_m,
        space_budget_ok=space_ok,
        remaining_margin_m=r_mar - env.stopping_distance_m,
        all_ok=(time_ok and space_ok),
    )


@dataclass(frozen=True)
class GateDecision:
    """Fail-closed frame-age and spotter-latency gate decision."""

    ok: bool
    reason: str
    action: str
    frame_age_s: float | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "reason": self.reason,
            "action": self.action,
            "frame_age_s": self.frame_age_s,
        }


def check_spotter_gate(
    *,
    t_mono: Any,
    t_frame_stamp: Any,
    spotter_latency_s: Any,
    max_frame_age_s: float = 0.25,
    max_spotter_latency_s: float = 0.15,
) -> GateDecision:
    """Fail-closed freshness and monitor-latency check for asynchronous stopping.

    Rejects None, bool, NaN, Inf, non-numeric values, future timestamps,
    expired frames (> max_frame_age_s), negative spotter latency, and spotter
    latency overruns (> max_spotter_latency_s) by issuing ``SAFE_STOP``.
    """
    max_age = require_finite_number(max_frame_age_s, "max_frame_age_s", strict_min=0.0)
    max_lat = require_finite_number(max_spotter_latency_s, "max_spotter_latency_s", strict_min=0.0)

    if not (is_finite_number(t_mono) and is_finite_number(t_frame_stamp) and is_finite_number(spotter_latency_s)):
        return GateDecision(ok=False, reason="INVALID_TELEMETRY", action="SAFE_STOP", frame_age_s=None)

    now = float(t_mono)
    stamp = float(t_frame_stamp)
    lat = float(spotter_latency_s)
    age = now - stamp
    if age < 0.0:
        return GateDecision(ok=False, reason="FRAME_STAMP_FUTURE", action="SAFE_STOP", frame_age_s=age)
    if age > max_age:
        return GateDecision(ok=False, reason="FRAME_STALE", action="SAFE_STOP", frame_age_s=age)
    if lat < 0.0:
        return GateDecision(ok=False, reason="INVALID_SPOTTER_LATENCY", action="SAFE_STOP", frame_age_s=age)
    if lat > max_lat:
        return GateDecision(ok=False, reason="SPOTTER_LATENCY_EXCEEDED", action="SAFE_STOP", frame_age_s=age)
    return GateDecision(ok=True, reason="OK", action="CONTINUE", frame_age_s=age)


@dataclass(frozen=True)
class ResetReceipt:
    """Idempotent audit receipt for emergency-stop reset attempts."""

    idempotency_key: str
    accepted: bool
    replayed: bool
    verdict_after: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "idempotency_key": self.idempotency_key,
            "accepted": self.accepted,
            "replayed": self.replayed,
            "verdict_after": self.verdict_after,
            "reason": self.reason,
        }


class SafetyInterlock:
    """Bypass-stop, UNKNOWN_STATE contact isolation, and strict estop reset guard."""

    def __init__(self) -> None:
        self._estop_latched = False
        self._unknown_state = False
        self._preempt_count = 0
        self._bypass_stop_count = 0
        self._last_reason = "init"
        self._reset_ledger: dict[str, ResetReceipt] = {}

    @property
    def estop_latched(self) -> bool:
        return self._estop_latched

    @property
    def unknown_state(self) -> bool:
        return self._unknown_state

    @property
    def bypass_stop_count(self) -> int:
        return self._bypass_stop_count

    @property
    def preempt_count(self) -> int:
        return self._preempt_count

    @property
    def last_reason(self) -> str:
        return self._last_reason

    def verdict(self) -> str:
        if self._estop_latched:
            return VERDICT_ESTOP_LATCHED
        if self._unknown_state:
            return VERDICT_UNKNOWN_STATE
        if self._preempt_count > 0:
            return VERDICT_PREEMPTED_SAFE
        return VERDICT_RUNNING

    def bypass_stop(
        self,
        reason: str,
        *,
        side_effect_class: str = SIDE_EFFECT_REVERSIBLE,
        latch_estop: bool = False,
    ) -> str:
        """Unconditionally bypass throttling and idempotency caches (cache=False)."""
        clean_reason = require_non_empty_str(reason, "reason")
        effect = require_side_effect(side_effect_class)
        if not isinstance(latch_estop, bool):
            raise ValueError("latch_estop must be a bool")

        self._bypass_stop_count += 1
        self._preempt_count += 1
        self._last_reason = clean_reason
        if latch_estop:
            self._estop_latched = True
        if effect == SIDE_EFFECT_IRREVERSIBLE:
            self._unknown_state = True
        return self.verdict()

    def allow_action(self, side_effect_class: str) -> bool:
        """Block writes under estop or UNKNOWN_STATE; allow read_only under UNKNOWN_STATE."""
        effect = require_side_effect(side_effect_class)
        if self._estop_latched:
            return False
        if self._unknown_state and effect != SIDE_EFFECT_READ_ONLY:
            return False
        return True

    def resolve_unknown_state(self, *, fresh_obs_ok: Any) -> bool:
        """Clear UNKNOWN_STATE only after verified fresh read-only observation."""
        if self._estop_latched:
            return False
        if fresh_obs_ok is not True:
            return False
        self._unknown_state = False
        self._last_reason = "unknown_state_resolved"
        return True

    def reset_estop(
        self,
        *,
        idempotency_key: str,
        operator_ack: Any,
        faults_cleared: Any = True,
    ) -> ResetReceipt:
        """Reset estop latch with strict ``is True`` ack check and idempotent replay protection."""
        key = require_non_empty_str(idempotency_key, "idempotency_key")
        if key in self._reset_ledger:
            prev = self._reset_ledger[key]
            return ResetReceipt(
                idempotency_key=prev.idempotency_key,
                accepted=prev.accepted,
                replayed=True,
                verdict_after=prev.verdict_after,
                reason=prev.reason,
            )

        if operator_ack is not True:
            receipt = ResetReceipt(key, False, False, self.verdict(), "operator_ack_not_strict_true")
        elif faults_cleared is not True:
            receipt = ResetReceipt(key, False, False, self.verdict(), "faults_not_cleared")
        else:
            self._estop_latched = False
            self._preempt_count = 0
            self._last_reason = "estop_reset_accepted"
            receipt = ResetReceipt(key, True, False, self.verdict(), "reset_accepted")

        self._reset_ledger[key] = receipt
        return receipt
