"""Named scalar relational keypoint constraints and stage specifications.

Follows the ReKep sign convention c(K) <= 0 iff satisfied, with fail-closed
handling for NaN/Inf inputs and degenerate geometry.
Pure Python 3 standard library implementation.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Callable, Sequence

from geometry import Point2D, all_finite

Keypoints = tuple[Point2D, ...]
CostFn = Callable[[Keypoints], float]

FAIL_CLOSED_VIOLATION = 1.0


def keypoints_all_finite(keypoints: Sequence[Point2D]) -> bool:
    """Return True iff every keypoint coordinate is a finite real number."""
    for pt in keypoints:
        if len(pt) != 2 or not all_finite(pt):
            return False
    return True


@dataclass(frozen=True)
class ConstraintSpec:
    """Named scalar relational constraint c(K) <= 0."""

    name: str
    fn: CostFn
    weight: float = 1.0
    hard: bool = True
    kind: str = "subgoal"
    description: str = ""

    def __post_init__(self) -> None:
        if not self.name or not self.name.strip():
            raise ValueError("Constraint name must be non-empty")
        if isinstance(self.weight, bool) or not math.isfinite(self.weight) or self.weight <= 0.0:
            raise ValueError(f"Constraint {self.name!r} weight must be positive and finite")
        if self.kind not in {"subgoal", "path", "invariant"}:
            raise ValueError(f"Constraint {self.name!r} has invalid kind {self.kind!r}")


@dataclass(frozen=True)
class StageSpec:
    """Single task stage separating subgoal, path, and persistent invariants."""

    stage_id: int
    name: str
    subgoal_constraints: tuple[ConstraintSpec, ...]
    path_constraints: tuple[ConstraintSpec, ...] = ()
    persistent_invariants: dict[int, tuple[ConstraintSpec, ...]] = field(default_factory=dict)
    attached_indices: tuple[int, ...] = ()
    description: str = ""


def _valid_index(keypoints: Sequence[Point2D], idx: int) -> bool:
    return 0 <= idx < len(keypoints) and len(keypoints[idx]) == 2 and all_finite(keypoints[idx])


def make_align_to_target_constraint(
    name: str,
    source_idx: int,
    target_idx: int,
    *,
    offset: Point2D = (0.0, 0.0),
    tol_m: float = 0.012,
    weight: float = 1.0,
    hard: bool = True,
    kind: str = "subgoal",
    description: str = "",
) -> ConstraintSpec:
    """Align keypoint source_idx within tol_m of target_idx + offset.

    c(K) = ||k_source - (k_target + offset)||_2 - tol_m  (<= 0 satisfied).
    """
    if not all_finite(offset) or not math.isfinite(tol_m) or tol_m < 0.0:
        raise ValueError(f"Invalid parameters for align_to_target constraint {name!r}")
    ox, oy = float(offset[0]), float(offset[1])
    tol = float(tol_m)

    def _cost(keypoints: Keypoints) -> float:
        if not keypoints_all_finite(keypoints):
            return FAIL_CLOSED_VIOLATION
        if not _valid_index(keypoints, source_idx) or not _valid_index(keypoints, target_idx):
            return FAIL_CLOSED_VIOLATION
        sx, sy = keypoints[source_idx]
        tx, ty = keypoints[target_idx]
        dist = math.hypot(sx - (tx + ox), sy - (ty + oy))
        if not math.isfinite(dist):
            return FAIL_CLOSED_VIOLATION
        return dist - tol

    return ConstraintSpec(
        name=name,
        fn=_cost,
        weight=weight,
        hard=hard,
        kind=kind,
        description=description or f"align kp[{source_idx}] to kp[{target_idx}]+{offset} within {tol_m}m",
    )


def make_obstacle_clearance_constraint(
    name: str,
    body_idx: int,
    obstacle_center: Point2D,
    obstacle_radius_m: float,
    *,
    safety_margin_m: float = 0.02,
    weight: float = 1.0,
    hard: bool = True,
    kind: str = "path",
    description: str = "",
) -> ConstraintSpec:
    """Keep keypoint body_idx outside circular obstacle disk + safety margin.

    c(K) = (obstacle_radius_m + safety_margin_m) - ||k_body - center||_2  (<= 0 satisfied).
    """
    if (
        len(obstacle_center) != 2
        or not all_finite(obstacle_center)
        or not math.isfinite(obstacle_radius_m)
        or obstacle_radius_m < 0.0
        or not math.isfinite(safety_margin_m)
        or safety_margin_m < 0.0
    ):
        raise ValueError(f"Invalid parameters for obstacle_clearance constraint {name!r}")
    cx, cy = float(obstacle_center[0]), float(obstacle_center[1])
    required_dist = float(obstacle_radius_m) + float(safety_margin_m)

    def _cost(keypoints: Keypoints) -> float:
        if not keypoints_all_finite(keypoints):
            return FAIL_CLOSED_VIOLATION
        if not _valid_index(keypoints, body_idx):
            return FAIL_CLOSED_VIOLATION
        bx, by = keypoints[body_idx]
        dist = math.hypot(bx - cx, by - cy)
        if not math.isfinite(dist):
            return FAIL_CLOSED_VIOLATION
        return required_dist - dist

    return ConstraintSpec(
        name=name,
        fn=_cost,
        weight=weight,
        hard=hard,
        kind=kind,
        description=description
        or f"keep kp[{body_idx}] >= {required_dist:.3f}m from obstacle {obstacle_center}",
    )


def make_keep_level_upright_constraint(
    name: str,
    base_idx: int,
    top_idx: int,
    *,
    min_cos_upright: float = 0.94,
    ref_axis: Point2D = (0.0, 1.0),
    min_axis_norm: float = 1e-6,
    weight: float = 1.0,
    hard: bool = True,
    kind: str = "path",
    description: str = "",
) -> ConstraintSpec:
    """Keep object axis (k_top - k_base) aligned with world up ref_axis.

    c(K) = min_cos_upright - cos(angle(u, ref_axis))  (<= 0 satisfied).
    Returns positive FAIL_CLOSED_VIOLATION on degenerate or non-finite axis.
    """
    if (
        len(ref_axis) != 2
        or not all_finite(ref_axis)
        or not math.isfinite(min_cos_upright)
        or not (-1.0 <= min_cos_upright <= 1.0)
    ):
        raise ValueError(f"Invalid parameters for keep_level_upright constraint {name!r}")
    ref_norm = math.hypot(ref_axis[0], ref_axis[1])
    if not math.isfinite(ref_norm) or ref_norm < min_axis_norm:
        raise ValueError(f"Invalid parameters for keep_level_upright constraint {name!r}")
    rx, ry = ref_axis[0] / ref_norm, ref_axis[1] / ref_norm
    min_cos = float(min_cos_upright)

    def _cost(keypoints: Keypoints) -> float:
        if not keypoints_all_finite(keypoints):
            return FAIL_CLOSED_VIOLATION
        if not _valid_index(keypoints, base_idx) or not _valid_index(keypoints, top_idx):
            return FAIL_CLOSED_VIOLATION
        ax = keypoints[top_idx][0] - keypoints[base_idx][0]
        ay = keypoints[top_idx][1] - keypoints[base_idx][1]
        norm = math.hypot(ax, ay)
        if not math.isfinite(norm) or norm < min_axis_norm:
            return FAIL_CLOSED_VIOLATION
        cos_tilt = (ax / norm) * rx + (ay / norm) * ry
        if not math.isfinite(cos_tilt):
            return FAIL_CLOSED_VIOLATION
        return min_cos - cos_tilt

    return ConstraintSpec(
        name=name,
        fn=_cost,
        weight=weight,
        hard=hard,
        kind=kind,
        description=description or f"keep axis kp[{base_idx}]->kp[{top_idx}] cos >= {min_cos:.3f}",
    )


def make_keypoint_distance_constraint(
    name: str,
    idx_a: int,
    idx_b: int,
    max_dist_m: float,
    *,
    weight: float = 1.0,
    hard: bool = True,
    kind: str = "invariant",
    description: str = "",
) -> ConstraintSpec:
    """Keep distance between two keypoints within max_dist_m (e.g. grasp invariant)."""
    if not math.isfinite(max_dist_m) or max_dist_m < 0.0:
        raise ValueError(f"Invalid max_dist_m for constraint {name!r}")
    limit = float(max_dist_m)

    def _cost(keypoints: Keypoints) -> float:
        if not keypoints_all_finite(keypoints):
            return FAIL_CLOSED_VIOLATION
        if not _valid_index(keypoints, idx_a) or not _valid_index(keypoints, idx_b):
            return FAIL_CLOSED_VIOLATION
        ax, ay = keypoints[idx_a]
        bx, by = keypoints[idx_b]
        dist = math.hypot(ax - bx, ay - by)
        if not math.isfinite(dist):
            return FAIL_CLOSED_VIOLATION
        return dist - limit

    return ConstraintSpec(
        name=name,
        fn=_cost,
        weight=weight,
        hard=hard,
        kind=kind,
        description=description or f"keep ||kp[{idx_a}] - kp[{idx_b}]|| <= {limit:.3f}m",
    )


def evaluate_raw_constraint(spec: ConstraintSpec, keypoints: Keypoints) -> float | None:
    """Evaluate a constraint safely, returning None on non-finite values or error."""
    if not keypoints_all_finite(keypoints):
        return None
    try:
        raw = spec.fn(keypoints)
    except Exception:
        return None
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    value = float(raw)
    if not math.isfinite(value):
        return None
    return value


def evaluate_constraints(
    specs: Sequence[ConstraintSpec],
    keypoints: Keypoints,
) -> tuple[dict[str, float], list[str]]:
    """Evaluate all constraints, collecting raw values and non-finite failures."""
    values: dict[str, float] = {}
    failed: list[str] = []
    if not keypoints_all_finite(keypoints):
        return values, [spec.name for spec in specs]
    for spec in specs:
        val = evaluate_raw_constraint(spec, keypoints)
        if val is None:
            failed.append(spec.name)
        else:
            values[spec.name] = val
    return values, failed
