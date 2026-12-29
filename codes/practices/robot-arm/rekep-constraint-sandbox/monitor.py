"""Bounded stage-backtracking monitor aligned with Chapter 6 section 5.3.

Distinguishes transient subgoal constraints from persistent precondition
invariants, enforces bt_tol > sat_tol hysteresis, bounds backtracks with a
circuit-breaker budget, fails closed on NaN/Inf (UNKNOWN_STATE), and emits
DONE_NEEDS_INDEPENDENT_VERIFY instead of self-certifying completion.

Pure Python 3 standard library implementation.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from constraints import Keypoints, StageSpec, evaluate_raw_constraint, keypoints_all_finite


@dataclass(frozen=True)
class MonitorStepResult:
    """Single step decision and diagnostic record."""

    step_index: int
    action: str
    stage_index: int
    stage_id: int
    stage_name: str
    backtracks_used: int
    backtracks_remaining: int
    violated_invariants: tuple[str, ...]
    unsatisfied_subgoals: tuple[str, ...]
    max_invariant_violation: float | None
    max_subgoal_residual: float | None
    reason: str

    def to_dict(self) -> dict[str, object]:
        return {
            "step_index": self.step_index,
            "action": self.action,
            "stage_index": self.stage_index,
            "stage_id": self.stage_id,
            "stage_name": self.stage_name,
            "backtracks_used": self.backtracks_used,
            "backtracks_remaining": self.backtracks_remaining,
            "violated_invariants": list(self.violated_invariants),
            "unsatisfied_subgoals": list(self.unsatisfied_subgoals),
            "max_invariant_violation": self.max_invariant_violation,
            "max_subgoal_residual": self.max_subgoal_residual,
            "reason": self.reason,
        }


class BoundedBacktrackMonitor:
    """Hysteresis-protected stage monitor with backtrack budget and fail-closed latches."""

    def __init__(
        self,
        stages: Sequence[StageSpec],
        *,
        sat_tol: float = 0.0,
        bt_tol: float = 0.03,
        max_backtracks: int = 3,
    ) -> None:
        if not stages:
            raise ValueError("stages must be non-empty")
        if not math.isfinite(sat_tol) or not math.isfinite(bt_tol):
            raise ValueError("sat_tol and bt_tol must be finite")
        if bt_tol <= sat_tol:
            raise ValueError(f"Hysteresis requires bt_tol ({bt_tol}) > sat_tol ({sat_tol})")
        if isinstance(max_backtracks, bool) or max_backtracks < 0:
            raise ValueError("max_backtracks must be a non-negative integer")

        self.stages: tuple[StageSpec, ...] = tuple(stages)
        self._id_to_index: dict[int, int] = {s.stage_id: i for i, s in enumerate(self.stages)}
        self.sat_tol = float(sat_tol)
        self.bt_tol = float(bt_tol)
        self.max_backtracks = int(max_backtracks)

        self.idx = 0
        self.backtracks = 0
        self.step_count = 0
        self.latched_status: str | None = None
        self.history: list[MonitorStepResult] = []

    def _record(
        self,
        action: str,
        reason: str,
        violated_invariants: tuple[str, ...] = (),
        unsatisfied_subgoals: tuple[str, ...] = (),
        max_inv: float | None = None,
        max_sub: float | None = None,
    ) -> MonitorStepResult:
        stage = self.stages[self.idx]
        result = MonitorStepResult(
            step_index=self.step_count,
            action=action,
            stage_index=self.idx,
            stage_id=stage.stage_id,
            stage_name=stage.name,
            backtracks_used=self.backtracks,
            backtracks_remaining=max(0, self.max_backtracks - self.backtracks),
            violated_invariants=violated_invariants,
            unsatisfied_subgoals=unsatisfied_subgoals,
            max_invariant_violation=max_inv,
            max_subgoal_residual=max_sub,
            reason=reason,
        )
        self.step_count += 1
        self.history.append(result)
        return result

    def clear_fault_latch(self, keypoints: Keypoints) -> bool:
        """Clear UNKNOWN_STATE latch only after explicit finite re-observation."""
        if self.latched_status != "UNKNOWN_STATE":
            return False
        if not keypoints_all_finite(keypoints):
            return False
        self.latched_status = None
        return True

    def step(self, keypoints: Keypoints) -> MonitorStepResult:
        """Evaluate current keypoints and return the next discrete monitor action."""
        if self.latched_status is not None:
            return self._record(
                action=self.latched_status,
                reason=f"Monitor remains latched in {self.latched_status} until explicit reset/re-observe.",
            )

        if not keypoints_all_finite(keypoints):
            self.latched_status = "UNKNOWN_STATE"
            return self._record(
                action="UNKNOWN_STATE",
                reason="Non-finite keypoint observation detected (fail-closed latch).",
            )

        stage = self.stages[self.idx]

        # 1. Check persistent invariants from earlier stages; earliest violation wins.
        violated_stages: list[tuple[int, list[str], float]] = []
        max_inv_overall: float | None = None
        for prev_stage_id in sorted(stage.persistent_invariants):
            inv_specs = stage.persistent_invariants[prev_stage_id]
            viol_names: list[str] = []
            stage_max = float("-inf")
            for spec in inv_specs:
                val = evaluate_raw_constraint(spec, keypoints)
                if val is None:
                    self.latched_status = "UNKNOWN_STATE"
                    return self._record(
                        action="UNKNOWN_STATE",
                        reason=f"Invariant {spec.name!r} returned non-finite value (fail-closed latch).",
                    )
                if max_inv_overall is None or val > max_inv_overall:
                    max_inv_overall = val
                if val > stage_max:
                    stage_max = val
                if val > self.bt_tol:
                    viol_names.append(spec.name)
            if viol_names:
                violated_stages.append((prev_stage_id, viol_names, stage_max))

        if violated_stages:
            target_stage_id, viol_names, worst_val = violated_stages[0]
            if self.backtracks >= self.max_backtracks:
                self.latched_status = "ABORT_BACKTRACK_BUDGET"
                return self._record(
                    action="ABORT_BACKTRACK_BUDGET",
                    reason=(
                        f"Invariant(s) {viol_names} exceeded bt_tol={self.bt_tol} "
                        f"(worst={worst_val:.4f}) after max_backtracks={self.max_backtracks}."
                    ),
                    violated_invariants=tuple(viol_names),
                    max_inv=max_inv_overall,
                )
            if target_stage_id not in self._id_to_index:
                self.latched_status = "UNKNOWN_STATE"
                return self._record(
                    action="UNKNOWN_STATE",
                    reason=f"Unknown backtrack target stage_id={target_stage_id}.",
                    violated_invariants=tuple(viol_names),
                    max_inv=max_inv_overall,
                )
            self.backtracks += 1
            self.idx = self._id_to_index[target_stage_id]
            return self._record(
                action=f"BACKTRACK_TO_{target_stage_id}",
                reason=(
                    f"Persistent invariant(s) {viol_names} violated (> bt_tol={self.bt_tol}, "
                    f"worst={worst_val:.4f}); backtrack {self.backtracks}/{self.max_backtracks}."
                ),
                violated_invariants=tuple(viol_names),
                max_inv=max_inv_overall,
            )

        # 2. Check current stage subgoal constraints against sat_tol.
        unsatisfied: list[str] = []
        max_sub_overall: float | None = None
        for spec in stage.subgoal_constraints:
            val = evaluate_raw_constraint(spec, keypoints)
            if val is None:
                self.latched_status = "UNKNOWN_STATE"
                return self._record(
                    action="UNKNOWN_STATE",
                    reason=f"Subgoal {spec.name!r} returned non-finite value (fail-closed latch).",
                    max_inv=max_inv_overall,
                )
            if max_sub_overall is None or val > max_sub_overall:
                max_sub_overall = val
            if val > self.sat_tol:
                unsatisfied.append(spec.name)

        if not unsatisfied:
            if self.idx + 1 >= len(self.stages):
                return self._record(
                    action="DONE_NEEDS_INDEPENDENT_VERIFY",
                    reason="All stage subgoals <= sat_tol; hand off to independent verifier.",
                    max_inv=max_inv_overall,
                    max_sub=max_sub_overall,
                )
            self.idx += 1
            next_id = self.stages[self.idx].stage_id
            return self._record(
                action=f"ADVANCE_TO_{next_id}",
                reason="Current stage subgoals satisfied; advancing to next stage.",
                max_inv=max_inv_overall,
                max_sub=max_sub_overall,
            )

        return self._record(
            action=f"RESOLVE_STAGE_{stage.stage_id}",
            reason=f"Stage subgoal(s) unsatisfied (> sat_tol={self.sat_tol}); remain and re-solve.",
            unsatisfied_subgoals=tuple(unsatisfied),
            max_inv=max_inv_overall,
            max_sub=max_sub_overall,
        )
