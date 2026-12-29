"""Independent sliding-window TemporalVerifier for the RUA robot-arm sandbox.

Consumes ONLY non-privileged ``ObservationSummary`` frames (dual-frame sliding
window) and emits a four-way verdict: ``CONTINUE`` / ``RETRY`` / ``RECOVER`` /
``ABORT`` with strict retry and recovery budgets.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any, Literal, Sequence

from contracts import (
    MAX_FRAME_AGE_S,
    MAX_LOC_RESIDUAL_M,
    PLACE_TOLERANCE_M,
    ObservationSummary,
    ReceiptStatus,
    Vec3,
    VerifierVerdict,
    safe_frame_age,
    vec3_dist,
)

PhaseName = Literal["move_to", "grasp", "place", "relocalize", "retract_safe"]

GRIPPER_OBJECT_MIN_WIDTH_M = 0.020
OBJECT_NEAR_EE_MAX_M = 0.045
STATIONARY_MAX_MPS = 0.03


@dataclass(frozen=True)
class VerifierConfig:
    window_size: int = 2
    max_frame_age_s: float = MAX_FRAME_AGE_S
    max_loc_residual_m: float = MAX_LOC_RESIDUAL_M
    position_tolerance_m: float = PLACE_TOLERANCE_M
    max_retries: int = 3
    max_recovers: int = 2
    backoff_s: float = 0.2
    stationary_max_mps: float = STATIONARY_MAX_MPS
    gripper_object_min_width_m: float = GRIPPER_OBJECT_MIN_WIDTH_M
    object_near_ee_max_m: float = OBJECT_NEAR_EE_MAX_M


@dataclass(frozen=True)
class VerifierDecision:
    verdict: VerifierVerdict
    reason: str
    recovery_action: str | None
    retry_count: int
    recover_count: int
    checks: dict[str, bool] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "verdict": self.verdict,
            "reason": self.reason,
            "recovery_action": self.recovery_action,
            "retry_count": self.retry_count,
            "recover_count": self.recover_count,
            "checks": self.checks,
        }


def compute_completion_audit(*, claimed_done: bool, verified: bool) -> dict[str, bool]:
    """Explicitly separate honest non-completion from false completion."""
    return {
        "claimed_done": bool(claimed_done),
        "verified": bool(verified),
        "false_completion": bool(claimed_done) and not bool(verified),
    }


class TemporalVerifier:
    """Dual-frame sliding-window verifier decoupled from executor success flags."""

    def __init__(self, config: VerifierConfig | None = None) -> None:
        self.config = config or VerifierConfig()
        self.window: deque[ObservationSummary] = deque(maxlen=self.config.window_size)
        self.retry_count: int = 0
        self.recover_count: int = 0
        self.history: list[VerifierDecision] = []

    def reset_budgets(self) -> None:
        self.retry_count = 0
        self.recover_count = 0

    def clear_window(self) -> None:
        self.window.clear()

    def push_observation(self, obs: ObservationSummary) -> None:
        self.window.append(obs)

    def _emit(
        self,
        verdict: VerifierVerdict,
        reason: str,
        recovery_action: str | None,
        checks: dict[str, bool],
    ) -> VerifierDecision:
        dec = VerifierDecision(
            verdict=verdict,
            reason=reason,
            recovery_action=recovery_action,
            retry_count=self.retry_count,
            recover_count=self.recover_count,
            checks=checks,
        )
        self.history.append(dec)
        return dec

    def _try_retry(self, reason: str, action: str, checks: dict[str, bool]) -> VerifierDecision:
        if self.retry_count < self.config.max_retries:
            self.retry_count += 1
            return self._emit("RETRY", reason, action, checks)
        return self._emit("ABORT", f"retry_budget_exhausted:{reason}", "safe_stop", checks)

    def _try_recover(self, reason: str, action: str, checks: dict[str, bool]) -> VerifierDecision:
        if self.recover_count < self.config.max_recovers:
            self.recover_count += 1
            return self._emit("RECOVER", reason, action, checks)
        return self._emit("ABORT", f"recover_budget_exhausted:{reason}", "safe_stop", checks)

    def evaluate_window(
        self,
        frames: Sequence[ObservationSummary] | None = None,
        *,
        phase: PhaseName,
        now: float | None = None,
        expected_target: Vec3 | None = None,
        position_tolerance_m: float | None = None,
        receipt_status: ReceiptStatus | None = None,
        receipt_reason: str = "",
    ) -> VerifierDecision:
        """Evaluate the dual-frame sliding window and return CONTINUE/RETRY/RECOVER/ABORT."""
        obs_list = list(self.window if frames is None else frames)
        tol = self.config.position_tolerance_m if position_tolerance_m is None else float(position_tolerance_m)
        checks: dict[str, bool] = {
            "estop_clear": True,
            "unknown_clear": True,
            "window_ready": len(obs_list) >= self.config.window_size,
            "seq_advancing": False,
            "fresh_all": False,
            "loc_all": False,
            "stationary_all": False,
            "postcond_ok": False,
        }

        # 1. Immediate ABORT conditions (estop or unrecoverable workspace/plan safety reject).
        if any(obs.estop_latched for obs in obs_list) or "estop" in receipt_reason.lower():
            checks["estop_clear"] = False
            return self._emit("ABORT", "estop_latched", "safe_stop", checks)

        if receipt_status == "REJECTED_PRECONDITION" and (
            "WORKSPACE" in receipt_reason or "KEEPOUT" in receipt_reason
        ):
            return self._emit("ABORT", f"workspace_reject:{receipt_reason}", "safe_stop", checks)

        # 2. UNKNOWN_STATE after irreversible_contact timeout forbids blind retry.
        if receipt_status == "UNKNOWN_STATE" or any(obs.unknown_state for obs in obs_list):
            checks["unknown_clear"] = False
            return self._try_recover("unknown_state", "resolve_unknown_state", checks)

        if receipt_status == "TIMED_OUT":
            return self._try_retry("reversible_timeout", "wait_and_resample", checks)

        if receipt_status == "STALE_PLAN":
            return self._try_recover("stale_plan", "sync_state_version", checks)

        if receipt_status == "REJECTED_PRECONDITION" and receipt_reason == "LOCALIZATION_DIVERGED":
            return self._try_recover("LOCALIZATION_DIVERGED", "recover_relocalize", checks)

        if receipt_status == "REJECTED_PRECONDITION" and receipt_reason in (
            "FRAME_STALE",
            "FRAME_STAMP_MISSING",
            "FRAME_STAMP_FUTURE",
        ):
            return self._try_retry(receipt_reason, "wait_and_resample", checks)

        if len(obs_list) < self.config.window_size:
            return self._try_retry("insufficient_window", "wait_and_resample", checks)

        # Ensure frames represent distinct sequential observations (not a frozen duplicate).
        seqs_increasing = all(obs_list[i].seq > obs_list[i - 1].seq for i in range(1, len(obs_list)))
        checks["seq_advancing"] = seqs_increasing

        # 3. Freshness gate with strict None-safe timestamp check.
        fresh_ok = True
        stale_reason = "FRAME_STALE"
        for obs in obs_list:
            ref_t = obs.t_now if now is None else now
            age = safe_frame_age(ref_t, obs.t_stamp)
            if age is None:
                fresh_ok = False
                stale_reason = "FRAME_STAMP_MISSING"
                break
            if age < -1e-6:
                fresh_ok = False
                stale_reason = "FRAME_STAMP_FUTURE"
                break
            if age > self.config.max_frame_age_s:
                fresh_ok = False
                stale_reason = "FRAME_STALE"
                break
        checks["fresh_all"] = fresh_ok
        if not fresh_ok:
            return self._try_retry(stale_reason, "wait_and_resample", checks)

        if not seqs_increasing:
            return self._try_retry("duplicate_frame_seq", "wait_and_resample", checks)

        # 4. Localization residual gate.
        loc_ok = all(obs.loc_residual_m <= self.config.max_loc_residual_m for obs in obs_list)
        checks["loc_all"] = loc_ok
        if not loc_ok:
            return self._try_recover("LOCALIZATION_DIVERGED", "recover_relocalize", checks)

        # 5. Stationary stability check across the window.
        stat_ok = all(obs.speed_mps() <= self.config.stationary_max_mps for obs in obs_list)
        checks["stationary_all"] = stat_ok
        if not stat_ok and phase in ("grasp", "place", "move_to"):
            return self._try_retry("ee_not_stationary", "wait_and_resample", checks)

        # 6. Phase-specific independent postconditions (no executor self-attestation!).
        if phase == "relocalize":
            checks["postcond_ok"] = True
            return self._emit("CONTINUE", "relocalized_verified", None, checks)

        if phase in ("move_to", "retract_safe"):
            if expected_target is None:
                checks["postcond_ok"] = True
                return self._emit("CONTINUE", "motion_fresh_verified", None, checks)
            at_target = all(vec3_dist(obs.ee_pos_est, expected_target) <= tol for obs in obs_list)
            checks["postcond_ok"] = at_target
            if at_target:
                return self._emit("CONTINUE", "move_verified", None, checks)
            return self._try_recover("move_target_mismatch", "reissue_move", checks)

        if phase == "grasp":
            # Verify gripper is closed ON the object across both frames (not empty-closed slip!).
            if any(obs.obj_pos_est is None for obs in obs_list):
                return self._try_retry("object_occluded", "wait_and_resample", checks)
            holding_all = all(
                obs.gripper_closed
                and obs.gripper_width_m >= self.config.gripper_object_min_width_m
                and obs.obj_pos_est is not None
                and vec3_dist(obs.ee_pos_est, obs.obj_pos_est) <= self.config.object_near_ee_max_m
                for obs in obs_list
            )
            checks["postcond_ok"] = holding_all
            if holding_all:
                return self._emit("CONTINUE", "grasp_verified", None, checks)
            return self._try_recover("GRASP_SLIP", "retry_grasp", checks)

        if phase == "place":
            if any(obs.obj_pos_est is None for obs in obs_list):
                return self._try_retry("object_occluded", "wait_and_resample", checks)
            if expected_target is None:
                return self._emit("ABORT", "missing_place_target", "safe_stop", checks)
            released_and_placed = all(
                (not obs.gripper_closed)
                and obs.obj_pos_est is not None
                and vec3_dist(obs.obj_pos_est, expected_target) <= tol
                for obs in obs_list
            )
            checks["postcond_ok"] = released_and_placed
            if released_and_placed:
                return self._emit("CONTINUE", "place_verified", None, checks)
            return self._try_recover("PLACE_MISALIGNED", "recover_reobserve", checks)

        return self._emit("ABORT", f"unknown_phase:{phase}", "safe_stop", checks)
