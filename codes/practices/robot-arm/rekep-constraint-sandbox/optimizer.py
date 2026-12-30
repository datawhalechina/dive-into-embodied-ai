"""Damped Levenberg-Marquardt SE(2) subgoal and node-coupled path optimizer.

Minimizes 0.5 * sum_k w_k * max(0, c_k)^2 + 0.5 * w_reg * ||q - q_ref||_S^2
using central finite-difference Jacobians on active constraints, Marquardt
damping, partial-pivoted Gaussian elimination, and projected Armijo backtracking.

Pure Python 3 standard library implementation.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from constraints import (
    ConstraintSpec,
    Keypoints,
    evaluate_constraints,
    keypoints_all_finite,
)
from geometry import (
    Matrix,
    Pose2D,
    Vector,
    WorkspaceBounds2D,
    all_finite,
    mat_vec,
    pose_delta,
    propagate_attached_keypoints,
    solve_linear_system,
    vec_dot,
    vec_norm,
    wrap_angle,
)

STATUS_CONVERGED = "CONVERGED"
STATUS_INFEASIBLE = "INFEASIBLE_CONFLICT"
STATUS_MAX_ITER = "MAX_ITER_EXCEEDED"
STATUS_INVALID_NAN = "INVALID_INPUT_NAN"


@dataclass(frozen=True)
class ConstraintResidual:
    """Single constraint residual record for structured diagnostics."""

    name: str
    kind: str
    hard: bool
    residual: float
    node_index: int | None = None

    def to_dict(self) -> dict[str, object]:
        out: dict[str, object] = {
            "name": self.name,
            "kind": self.kind,
            "hard": self.hard,
            "residual": self.residual,
        }
        if self.node_index is not None:
            out["node_index"] = self.node_index
        return out


@dataclass(frozen=True)
class SolverConfig:
    """Numerical tolerances and damping hyperparameters (idealized defaults)."""

    eps_feas: float = 1e-3
    max_iter: int = 120
    fd_eps: float = 1e-5
    reg_weight: float = 1e-4
    reg_scales: tuple[float, float, float] = (1.0, 1.0, 0.25)
    lm_init: float = 1e-3
    lm_min: float = 1e-8
    lm_max: float = 1e6
    lm_grow: float = 5.0
    lm_shrink: float = 3.0
    lm_max_retries: int = 12
    armijo_c1: float = 1e-4
    armijo_max_steps: int = 12
    grad_tol: float = 1e-6
    step_tol: float = 1e-7
    cost_tol: float = 1e-10
    smooth_vel_weight: float = 1e-3
    smooth_acc_weight: float = 3e-3
    path_constraint_scale: float = 50.0
    segment_subsamples: int = 4


@dataclass(frozen=True)
class SubgoalSolveResult:
    """Structured outcome of subgoal optimization (pose is None unless safe)."""

    status: str
    safe_to_execute: bool
    pose: Pose2D | None
    objective: float | None
    max_hard_violation: float | None
    residuals: tuple[ConstraintResidual, ...]
    conflicting_constraints: tuple[ConstraintResidual, ...]
    iterations: int
    starts_evaluated: int
    selected_start_index: int | None
    lm_lambda_final: float | None
    cost_history: tuple[float, ...]
    reason: str

    def to_dict(self) -> dict[str, object]:
        return {
            "status": self.status,
            "safe_to_execute": self.safe_to_execute,
            "pose": self.pose.to_dict() if self.pose is not None else None,
            "objective": self.objective,
            "max_hard_violation": self.max_hard_violation,
            "conflicting_constraints": [c.to_dict() for c in self.conflicting_constraints],
            "residuals": [r.to_dict() for r in self.residuals],
            "iterations": self.iterations,
            "starts_evaluated": self.starts_evaluated,
            "selected_start_index": self.selected_start_index,
            "lm_lambda_final": self.lm_lambda_final,
            "cost_history_len": len(self.cost_history),
            "reason": self.reason,
        }


@dataclass(frozen=True)
class PathSolveResult:
    """Structured outcome of node-coupled trajectory optimization."""

    status: str
    safe_to_execute: bool
    trajectory: tuple[Pose2D, ...]
    selected_init: str | None
    objective: float | None
    max_hard_violation: float | None
    path_length_m: float | None
    conflicting_constraints: tuple[ConstraintResidual, ...]
    iterations: int
    candidates_evaluated: int
    cost_history: tuple[float, ...]
    reason: str

    def to_dict(self) -> dict[str, object]:
        return {
            "status": self.status,
            "safe_to_execute": self.safe_to_execute,
            "trajectory": [p.to_dict() for p in self.trajectory],
            "selected_init": self.selected_init,
            "objective": self.objective,
            "max_hard_violation": self.max_hard_violation,
            "path_length_m": self.path_length_m,
            "conflicting_constraints": [c.to_dict() for c in self.conflicting_constraints],
            "iterations": self.iterations,
            "candidates_evaluated": self.candidates_evaluated,
            "cost_history_len": len(self.cost_history),
            "reason": self.reason,
        }


@dataclass(frozen=True)
class _SingleRun:
    pose: Pose2D
    objective: float
    max_hard_violation: float
    residuals: tuple[ConstraintResidual, ...]
    iterations: int
    stationary: bool
    hit_max_iter: bool
    non_finite: bool
    lm_lambda_final: float
    cost_history: tuple[float, ...]
    reason: str


def _validate_pose_and_bounds(
    pose: Pose2D,
    bounds: WorkspaceBounds2D,
) -> bool:
    return pose.is_finite() and bounds.is_valid()


def _subgoal_residual_vector(
    pose: Pose2D,
    q_ref: Pose2D,
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    config: SolverConfig,
) -> tuple[Vector, dict[str, float], float] | None:
    """Return (residual_vec, raw_values_by_name, objective) or None on non-finite."""
    if not pose.is_finite():
        return None
    kp = propagate_attached_keypoints(keypoints_0, pose_0, pose, attached_indices)
    raw_vals, failed = evaluate_constraints(constraints, kp)
    if failed:
        return None

    res: Vector = []
    for spec in constraints:
        val = raw_vals[spec.name]
        if val > 0.0:
            res.append(math.sqrt(spec.weight) * val)
        else:
            res.append(0.0)

    dx, dy, dtheta = pose_delta(pose, q_ref)
    for delta, scale in zip((dx, dy, dtheta), config.reg_scales):
        res.append(math.sqrt(config.reg_weight * scale) * delta)

    obj = 0.5 * sum(r * r for r in res)
    if not math.isfinite(obj):
        return None
    return res, raw_vals, obj


def active_subgoal_jacobian(
    pose: Pose2D,
    q_ref: Pose2D,
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    config: SolverConfig,
) -> tuple[Matrix, Vector, dict[str, float], float] | None:
    """Compute central finite-difference Jacobian J_r(q) on the active constraint set.

    For constraint k, differentiates raw c_k(K(q)) and activates row k iff c_k(q) > 0,
    avoiding kink attenuation at the hinge boundary.
    """
    base = _subgoal_residual_vector(
        pose, q_ref, keypoints_0, pose_0, attached_indices, constraints, config
    )
    if base is None:
        return None
    res, raw_vals, obj = base
    n_rows = len(res)
    jac: Matrix = [[0.0, 0.0, 0.0] for _ in range(n_rows)]
    h = config.fd_eps
    q_tuple = pose.to_tuple()

    for j in range(3):
        plus_list = list(q_tuple)
        minus_list = list(q_tuple)
        plus_list[j] += h
        minus_list[j] -= h
        q_plus = Pose2D.from_tuple(plus_list)
        q_minus = Pose2D.from_tuple(minus_list)

        kp_plus = propagate_attached_keypoints(keypoints_0, pose_0, q_plus, attached_indices)
        kp_minus = propagate_attached_keypoints(keypoints_0, pose_0, q_minus, attached_indices)
        raw_plus, fail_plus = evaluate_constraints(constraints, kp_plus)
        raw_minus, fail_minus = evaluate_constraints(constraints, kp_minus)
        if fail_plus or fail_minus:
            return None

        for i, spec in enumerate(constraints):
            if raw_vals[spec.name] > 0.0:
                deriv = (raw_plus[spec.name] - raw_minus[spec.name]) / (2.0 * h)
                if not math.isfinite(deriv):
                    return None
                jac[i][j] = math.sqrt(spec.weight) * deriv

    reg_offset = len(constraints)
    for j, scale in enumerate(config.reg_scales):
        jac[reg_offset + j][j] = math.sqrt(config.reg_weight * scale)

    return jac, res, raw_vals, obj


def _build_residuals(
    constraints: Sequence[ConstraintSpec],
    raw_vals: dict[str, float],
    node_index: int | None = None,
) -> tuple[tuple[ConstraintResidual, ...], float]:
    items: list[ConstraintResidual] = []
    max_hard = float("-inf")
    has_hard = False
    for spec in constraints:
        val = raw_vals[spec.name]
        items.append(
            ConstraintResidual(
                name=spec.name,
                kind=spec.kind,
                hard=spec.hard,
                residual=val,
                node_index=node_index,
            )
        )
        if spec.hard:
            has_hard = True
            if val > max_hard:
                max_hard = val
    return tuple(items), (max_hard if has_hard else -1.0)


def _solve_subgoal_single(
    q_init: Pose2D,
    q_ref: Pose2D,
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    bounds: WorkspaceBounds2D,
    config: SolverConfig,
) -> _SingleRun:
    q = bounds.clip(q_init)
    lam = config.lm_init
    cost_history: list[float] = []
    stationary = False
    hit_max_iter = False
    reason = "max_iter"

    eval_cur = active_subgoal_jacobian(
        q, q_ref, keypoints_0, pose_0, attached_indices, constraints, config
    )
    if eval_cur is None:
        return _SingleRun(
            pose=q,
            objective=math.nan,
            max_hard_violation=math.nan,
            residuals=(),
            iterations=0,
            stationary=False,
            hit_max_iter=False,
            non_finite=True,
            lm_lambda_final=lam,
            cost_history=(),
            reason="non_finite_evaluation",
        )

    jac, res, raw_vals, obj = eval_cur
    cost_history.append(obj)
    iters = 0

    for it in range(1, config.max_iter + 1):
        iters = it
        n_rows = len(res)
        # Normal matrix J^T J and gradient g = J^T r (3x3).
        jtj = [[0.0] * 3 for _ in range(3)]
        grad = [0.0] * 3
        for r_idx in range(n_rows):
            row = jac[r_idx]
            rv = res[r_idx]
            for i in range(3):
                ri = row[i]
                if ri == 0.0:
                    continue
                grad[i] += ri * rv
                for j in range(3):
                    jtj[i][j] += ri * row[j]

        if not all_finite(grad):
            return _SingleRun(
                pose=q,
                objective=obj,
                max_hard_violation=math.nan,
                residuals=(),
                iterations=iters,
                stationary=False,
                hit_max_iter=False,
                non_finite=True,
                lm_lambda_final=lam,
                cost_history=tuple(cost_history),
                reason="non_finite_gradient",
            )

        grad_norm = vec_norm(grad)
        if grad_norm <= config.grad_tol:
            stationary = True
            reason = "grad_tol"
            break

        diag_scale = [max(jtj[i][i], 1.0) for i in range(3)]
        accepted = False
        step_too_small = False

        for _ in range(config.lm_max_retries):
            damped = [list(jtj[i]) for i in range(3)]
            for i in range(3):
                damped[i][i] += lam * diag_scale[i]
            try:
                dq = solve_linear_system(damped, [-g for g in grad])
            except ValueError:
                lam = min(config.lm_max, lam * config.lm_grow)
                continue

            if vec_norm(dq) <= config.step_tol:
                step_too_small = True
                break

            alpha = 1.0
            for _ in range(config.armijo_max_steps):
                trial = bounds.clip(
                    Pose2D(
                        q.x + alpha * dq[0],
                        q.y + alpha * dq[1],
                        q.theta + alpha * dq[2],
                    )
                )
                actual_dx = pose_delta(trial, q)
                actual_norm = vec_norm(actual_dx)
                if actual_norm <= config.step_tol * 0.5:
                    break
                dir_deriv = vec_dot(grad, actual_dx)
                trial_eval = _subgoal_residual_vector(
                    trial, q_ref, keypoints_0, pose_0, attached_indices, constraints, config
                )
                if trial_eval is None:
                    alpha *= 0.5
                    continue
                _, _, trial_obj = trial_eval
                rhs = obj + config.armijo_c1 * min(dir_deriv, 0.0)
                if trial_obj < obj and trial_obj <= rhs:
                    delta_cost = obj - trial_obj
                    q = trial
                    lam = max(config.lm_min, lam / config.lm_shrink)
                    eval_next = active_subgoal_jacobian(
                        q, q_ref, keypoints_0, pose_0, attached_indices, constraints, config
                    )
                    if eval_next is None:
                        return _SingleRun(
                            pose=q,
                            objective=trial_obj,
                            max_hard_violation=math.nan,
                            residuals=(),
                            iterations=iters,
                            stationary=False,
                            hit_max_iter=False,
                            non_finite=True,
                            lm_lambda_final=lam,
                            cost_history=tuple(cost_history),
                            reason="non_finite_evaluation",
                        )
                    jac, res, raw_vals, obj = eval_next
                    cost_history.append(obj)
                    accepted = True
                    if delta_cost <= config.cost_tol * max(1.0, obj) and vec_norm(actual_dx) <= 1e-4:
                        stationary = True
                        reason = "cost_tol_stationary"
                    break
                alpha *= 0.5

            if accepted:
                break
            lam = min(config.lm_max, lam * config.lm_grow)
            if lam >= config.lm_max:
                step_too_small = True
                break

        if stationary:
            break
        if step_too_small and not accepted:
            stationary = True
            reason = "lm_stalled_stationary"
            break
        if it == config.max_iter:
            hit_max_iter = True
            reason = "max_iter"
    else:
        if iters == config.max_iter and not stationary:
            hit_max_iter = True
            reason = "max_iter"

    residuals, max_hard = _build_residuals(constraints, raw_vals)
    # Check boundary-projected stationarity: if q is pinned on workspace bounds
    # and all remaining descent directions are infeasible, treat as stationary.
    return _SingleRun(
        pose=q,
        objective=obj,
        max_hard_violation=max_hard,
        residuals=residuals,
        iterations=iters,
        stationary=stationary,
        hit_max_iter=hit_max_iter,
        non_finite=False,
        lm_lambda_final=lam,
        cost_history=tuple(cost_history),
        reason=reason,
    )


def default_subgoal_starts(
    q_init: Pose2D,
    q_ref: Pose2D,
    bounds: WorkspaceBounds2D,
) -> list[Pose2D]:
    """Generate deterministic multi-start seeds to escape obstacle saddle points."""
    x_span = bounds.x_max - bounds.x_min
    y_span = bounds.y_max - bounds.y_min
    dx = max(0.08, 0.16 * x_span)
    dy = max(0.08, 0.18 * y_span)
    candidates = [
        q_init,
        q_ref,
        Pose2D(q_init.x, q_init.y + dy, 0.0),
        Pose2D(q_init.x, q_init.y - dy, 0.0),
        Pose2D(q_init.x + dx, q_init.y + dy, 0.0),
        Pose2D(q_init.x - dx, q_init.y + dy, 0.0),
        Pose2D(0.5 * (bounds.x_min + bounds.x_max), bounds.y_min + 0.72 * y_span, 0.0),
        Pose2D(0.5 * (bounds.x_min + bounds.x_max), bounds.y_min + 0.25 * y_span, 0.0),
    ]
    unique: list[Pose2D] = []
    seen: set[tuple[float, float, float]] = set()
    for cand in candidates:
        clipped = bounds.clip(cand)
        key = (round(clipped.x, 9), round(clipped.y, 9), round(clipped.theta, 9))
        if key not in seen:
            seen.add(key)
            unique.append(clipped)
    return unique


def solve_subgoal(
    constraints: Sequence[ConstraintSpec],
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    q_ref: Pose2D,
    bounds: WorkspaceBounds2D,
    *,
    q_init: Pose2D | None = None,
    attached_indices: Sequence[int] = (),
    initial_guesses: Sequence[Pose2D] | None = None,
    config: SolverConfig | None = None,
) -> SubgoalSolveResult:
    """Solve SE(2) subgoal with deterministic multi-start damped LM optimization."""
    cfg = config or SolverConfig()
    start_q = q_ref if q_init is None else q_init

    # Strict fail-closed check on all inputs before optimizing.
    if (
        not keypoints_all_finite(keypoints_0)
        or not _validate_pose_and_bounds(pose_0, bounds)
        or not _validate_pose_and_bounds(q_ref, bounds)
        or not _validate_pose_and_bounds(start_q, bounds)
        or not all_finite(cfg.reg_scales)
        or not math.isfinite(cfg.eps_feas)
        or not math.isfinite(cfg.reg_weight)
        or cfg.max_iter < 1
    ):
        return SubgoalSolveResult(
            status=STATUS_INVALID_NAN,
            safe_to_execute=False,
            pose=None,
            objective=None,
            max_hard_violation=None,
            residuals=(),
            conflicting_constraints=(),
            iterations=0,
            starts_evaluated=0,
            selected_start_index=None,
            lm_lambda_final=None,
            cost_history=(),
            reason="Non-finite input pose/keypoints/bounds or invalid solver config.",
        )

    if initial_guesses is not None:
        starts = list(initial_guesses)
        if not starts or any(not p.is_finite() for p in starts):
            return SubgoalSolveResult(
                status=STATUS_INVALID_NAN,
                safe_to_execute=False,
                pose=None,
                objective=None,
                max_hard_violation=None,
                residuals=(),
                conflicting_constraints=(),
                iterations=0,
                starts_evaluated=0,
                selected_start_index=None,
                lm_lambda_final=None,
                cost_history=(),
                reason="Empty or non-finite initial_guesses.",
            )
    else:
        starts = default_subgoal_starts(start_q, q_ref, bounds)

    runs: list[tuple[int, _SingleRun]] = []
    for idx, seed in enumerate(starts):
        run = _solve_subgoal_single(
            seed, q_ref, keypoints_0, pose_0, attached_indices, constraints, bounds, cfg
        )
        if run.non_finite:
            return SubgoalSolveResult(
                status=STATUS_INVALID_NAN,
                safe_to_execute=False,
                pose=None,
                objective=None,
                max_hard_violation=None,
                residuals=(),
                conflicting_constraints=(),
                iterations=run.iterations,
                starts_evaluated=idx + 1,
                selected_start_index=idx,
                lm_lambda_final=run.lm_lambda_final,
                cost_history=run.cost_history,
                reason=f"Non-finite constraint evaluation or gradient ({run.reason}).",
            )
        runs.append((idx, run))

    feasible = [item for item in runs if item[1].max_hard_violation <= cfg.eps_feas]
    if feasible:
        best_idx, best = min(feasible, key=lambda item: (item[1].objective, item[0]))
        return SubgoalSolveResult(
            status=STATUS_CONVERGED,
            safe_to_execute=True,
            pose=best.pose,
            objective=best.objective,
            max_hard_violation=best.max_hard_violation,
            residuals=best.residuals,
            conflicting_constraints=(),
            iterations=best.iterations,
            starts_evaluated=len(runs),
            selected_start_index=best_idx,
            lm_lambda_final=best.lm_lambda_final,
            cost_history=best.cost_history,
            reason=f"Converged with all hard constraints <= {cfg.eps_feas:.1e} ({best.reason}).",
        )

    best_idx, best = min(
        runs, key=lambda item: (item[1].max_hard_violation, item[1].objective, item[0])
    )
    conflicts = tuple(
        sorted(
            (r for r in best.residuals if r.hard and r.residual > cfg.eps_feas),
            key=lambda r: (-r.residual, r.name),
        )
    )
    status = STATUS_MAX_ITER if (not best.stationary and best.hit_max_iter) else STATUS_INFEASIBLE
    reason = (
        f"Exceeded max_iter={cfg.max_iter} before satisfying hard constraints."
        if status == STATUS_MAX_ITER
        else f"All {len(runs)} starts stalled at infeasible local optimum ({best.reason}); conflicting constraints identified."
    )
    return SubgoalSolveResult(
        status=status,
        safe_to_execute=False,
        pose=None,
        objective=best.objective,
        max_hard_violation=best.max_hard_violation,
        residuals=best.residuals,
        conflicting_constraints=conflicts,
        iterations=best.iterations,
        starts_evaluated=len(runs),
        selected_start_index=best_idx,
        lm_lambda_final=best.lm_lambda_final,
        cost_history=best.cost_history,
        reason=reason,
    )


def _interpolate_pose(a: Pose2D, b: Pose2D, s: float) -> Pose2D:
    dx, dy, dtheta = pose_delta(b, a)
    return Pose2D(a.x + s * dx, a.y + s * dy, wrap_angle(a.theta + s * dtheta))


def generate_path_candidates(
    q_start: Pose2D,
    q_goal: Pose2D,
    num_segments: int,
    bounds: WorkspaceBounds2D,
    detour_amplitudes: Sequence[float] = (0.20, 0.34),
) -> list[tuple[str, list[Pose2D]]]:
    """Generate straight chord plus deterministic left/right sinusoidal detours."""
    dx = q_goal.x - q_start.x
    dy = q_goal.y - q_start.y
    dist = math.hypot(dx, dy)
    if dist < 1e-9:
        nx, ny = 0.0, 1.0
    else:
        nx, ny = -dy / dist, dx / dist

    def _build(amp: float) -> list[Pose2D]:
        nodes: list[Pose2D] = []
        for m in range(num_segments + 1):
            t = m / num_segments
            base = _interpolate_pose(q_start, q_goal, t)
            if m == 0 or m == num_segments or amp == 0.0:
                nodes.append(base)
            else:
                offset = amp * math.sin(math.pi * t)
                nodes.append(bounds.clip(Pose2D(base.x + offset * nx, base.y + offset * ny, base.theta)))
        return nodes

    candidates: list[tuple[str, list[Pose2D]]] = [("straight", _build(0.0))]
    for amp in detour_amplitudes:
        candidates.append((f"detour_left_{amp:.2f}", _build(abs(amp))))
        candidates.append((f"detour_right_{amp:.2f}", _build(-abs(amp))))
    return candidates


def _check_segment_violations(
    trajectory: Sequence[Pose2D],
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    config: SolverConfig,
) -> tuple[float, list[ConstraintResidual]] | None:
    """Verify hard constraints at every node and interpolated segment subsamples."""
    max_hard = -1.0
    violated: list[ConstraintResidual] = []
    subsamples = max(1, config.segment_subsamples)

    for m in range(len(trajectory) - 1):
        a = trajectory[m]
        b = trajectory[m + 1]
        steps = range(subsamples + 1) if m == len(trajectory) - 2 else range(subsamples)
        for s_idx in steps:
            s = s_idx / subsamples
            q_sample = _interpolate_pose(a, b, s)
            kp = propagate_attached_keypoints(keypoints_0, pose_0, q_sample, attached_indices)
            raw_vals, failed = evaluate_constraints(constraints, kp)
            if failed:
                return None
            for spec in constraints:
                val = raw_vals[spec.name]
                if spec.hard and val > max_hard:
                    max_hard = val
                if spec.hard and val > config.eps_feas:
                    violated.append(
                        ConstraintResidual(
                            name=spec.name,
                            kind=spec.kind,
                            hard=True,
                            residual=val,
                            node_index=m if s == 0.0 else m + 1,
                        )
                    )
    # Keep worst residual per (name, node_index) to avoid duplicate clutter.
    worst_by_key: dict[tuple[str, int | None], ConstraintResidual] = {}
    for item in violated:
        key = (item.name, item.node_index)
        if key not in worst_by_key or item.residual > worst_by_key[key].residual:
            worst_by_key[key] = item
    sorted_viol = sorted(worst_by_key.values(), key=lambda r: (-r.residual, r.name, r.node_index or 0))
    return max_hard, sorted_viol


def _path_residual_vector(
    nodes: Sequence[Pose2D],
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    config: SolverConfig,
) -> tuple[Vector, list[dict[str, float]], list[dict[str, float]], float] | None:
    """Build residual vector for interior nodes, segment midpoints, and smoothness."""
    m_total = len(nodes) - 1
    res: Vector = []
    node_raws: list[dict[str, float]] = [{}] * (m_total - 1)
    mid_raws: list[dict[str, float]] = [{}] * m_total
    p_scale = config.path_constraint_scale

    # Interior waypoint constraints (nodes 1..M-1).
    for idx in range(1, m_total):
        kp = propagate_attached_keypoints(keypoints_0, pose_0, nodes[idx], attached_indices)
        raw_vals, failed = evaluate_constraints(constraints, kp)
        if failed:
            return None
        node_raws[idx - 1] = raw_vals
        for spec in constraints:
            val = raw_vals[spec.name]
            res.append(math.sqrt(spec.weight * p_scale) * val if val > 0.0 else 0.0)

    # Segment midpoint constraints (s=0.5) to prevent chord tunneling across disks.
    for seg in range(m_total):
        mid_pose = _interpolate_pose(nodes[seg], nodes[seg + 1], 0.5)
        kp_mid = propagate_attached_keypoints(keypoints_0, pose_0, mid_pose, attached_indices)
        raw_mid, failed_mid = evaluate_constraints(constraints, kp_mid)
        if failed_mid:
            return None
        mid_raws[seg] = raw_mid
        for spec in constraints:
            val = raw_mid[spec.name]
            res.append(math.sqrt(spec.weight * p_scale) * val if val > 0.0 else 0.0)

    # First-order smoothness (velocity) across all M segments.
    w_vel = math.sqrt(config.smooth_vel_weight)
    for seg in range(m_total):
        deltas = pose_delta(nodes[seg + 1], nodes[seg])
        for delta, scale in zip(deltas, config.reg_scales):
            res.append(w_vel * math.sqrt(scale) * delta)

    # Second-order smoothness (acceleration / bending) at interior nodes.
    w_acc = math.sqrt(config.smooth_acc_weight)
    for idx in range(1, m_total):
        d_next = pose_delta(nodes[idx + 1], nodes[idx])
        d_prev = pose_delta(nodes[idx], nodes[idx - 1])
        for dn, dp, scale in zip(d_next, d_prev, config.reg_scales):
            res.append(w_acc * math.sqrt(scale) * (dn - dp))

    obj = 0.5 * sum(r * r for r in res)
    if not math.isfinite(obj):
        return None
    return res, node_raws, mid_raws, obj


def _path_length(trajectory: Sequence[Pose2D]) -> float:
    total = 0.0
    for a, b in zip(trajectory, trajectory[1:]):
        total += math.hypot(b.x - a.x, b.y - a.y)
    return total


def _solve_path_single(
    init_nodes: Sequence[Pose2D],
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    attached_indices: Sequence[int],
    constraints: Sequence[ConstraintSpec],
    bounds: WorkspaceBounds2D,
    config: SolverConfig,
) -> tuple[list[Pose2D], float, float, list[ConstraintResidual], int, bool, bool, bool, list[float]]:
    nodes = [Pose2D(p.x, p.y, p.theta) for p in init_nodes]
    m_total = len(nodes) - 1
    n_int = m_total - 1
    n_vars = 3 * n_int
    n_c = len(constraints)
    mid_offset = n_int * n_c
    vel_offset = mid_offset + m_total * n_c
    acc_offset = vel_offset + m_total * 3
    w_vel = math.sqrt(config.smooth_vel_weight)
    w_acc = math.sqrt(config.smooth_acc_weight)
    p_scale = config.path_constraint_scale
    scale_roots = [math.sqrt(s) for s in config.reg_scales]
    h = config.fd_eps
    lam = config.lm_init
    cost_history: list[float] = []
    stationary = False
    hit_max_iter = False

    cur = _path_residual_vector(nodes, keypoints_0, pose_0, attached_indices, constraints, config)
    if cur is None:
        return nodes, math.nan, math.nan, [], 0, False, False, True, cost_history
    res, node_raws, mid_raws, obj = cur
    cost_history.append(obj)
    iters = 0

    for it in range(1, config.max_iter + 1):
        iters = it
        n_rows = len(res)
        jac: Matrix = [[0.0] * n_vars for _ in range(n_rows)]

        # Constraint block (node-local finite differences).
        for local_i in range(n_int):
            node = nodes[local_i + 1]
            raw_base = node_raws[local_i]
            if not any(raw_base[spec.name] > 0.0 for spec in constraints):
                continue
            row_base = local_i * n_c
            q_tuple = node.to_tuple()
            for comp in range(3):
                col = local_i * 3 + comp
                plus_list = list(q_tuple)
                minus_list = list(q_tuple)
                plus_list[comp] += h
                minus_list[comp] -= h
                kp_plus = propagate_attached_keypoints(
                    keypoints_0, pose_0, Pose2D.from_tuple(plus_list), attached_indices
                )
                kp_minus = propagate_attached_keypoints(
                    keypoints_0, pose_0, Pose2D.from_tuple(minus_list), attached_indices
                )
                raw_plus, fail_plus = evaluate_constraints(constraints, kp_plus)
                raw_minus, fail_minus = evaluate_constraints(constraints, kp_minus)
                if fail_plus or fail_minus:
                    return nodes, obj, math.nan, [], iters, False, False, True, cost_history
                for c_i, spec in enumerate(constraints):
                    if raw_base[spec.name] > 0.0:
                        deriv = (raw_plus[spec.name] - raw_minus[spec.name]) / (2.0 * h)
                        if not math.isfinite(deriv):
                            return nodes, obj, math.nan, [], iters, False, False, True, cost_history
                        jac[row_base + c_i][col] = math.sqrt(spec.weight * p_scale) * deriv

        # Segment midpoint constraint block (chain rule: d(mid)/dq_m = 0.5).
        for seg in range(m_total):
            raw_mid = mid_raws[seg]
            if not any(raw_mid[spec.name] > 0.0 for spec in constraints):
                continue
            mid_pose = _interpolate_pose(nodes[seg], nodes[seg + 1], 0.5)
            q_tuple = mid_pose.to_tuple()
            row_base = mid_offset + seg * n_c
            for comp in range(3):
                plus_list = list(q_tuple)
                minus_list = list(q_tuple)
                plus_list[comp] += h
                minus_list[comp] -= h
                kp_plus = propagate_attached_keypoints(
                    keypoints_0, pose_0, Pose2D.from_tuple(plus_list), attached_indices
                )
                kp_minus = propagate_attached_keypoints(
                    keypoints_0, pose_0, Pose2D.from_tuple(minus_list), attached_indices
                )
                raw_plus, fail_plus = evaluate_constraints(constraints, kp_plus)
                raw_minus, fail_minus = evaluate_constraints(constraints, kp_minus)
                if fail_plus or fail_minus:
                    return nodes, obj, math.nan, [], iters, False, False, True, cost_history
                for c_i, spec in enumerate(constraints):
                    if raw_mid[spec.name] > 0.0:
                        deriv = (raw_plus[spec.name] - raw_minus[spec.name]) / (2.0 * h)
                        if not math.isfinite(deriv):
                            return nodes, obj, math.nan, [], iters, False, False, True, cost_history
                        half_w_deriv = 0.5 * math.sqrt(spec.weight * p_scale) * deriv
                        if seg >= 1:
                            jac[row_base + c_i][(seg - 1) * 3 + comp] += half_w_deriv
                        if seg + 1 <= n_int:
                            jac[row_base + c_i][seg * 3 + comp] += half_w_deriv

        # First-order smoothness block: segment seg = nodes[seg+1] - nodes[seg].
        for seg in range(m_total):
            r0 = vel_offset + seg * 3
            for comp in range(3):
                coeff = w_vel * scale_roots[comp]
                if seg >= 1:
                    jac[r0 + comp][(seg - 1) * 3 + comp] -= coeff
                if seg + 1 <= n_int:
                    jac[r0 + comp][seg * 3 + comp] += coeff

        # Second-order smoothness block: nodes[idx+1] - 2*nodes[idx] + nodes[idx-1].
        for local_i in range(n_int):
            r0 = acc_offset + local_i * 3
            for comp in range(3):
                coeff = w_acc * scale_roots[comp]
                jac[r0 + comp][local_i * 3 + comp] -= 2.0 * coeff
                if local_i - 1 >= 0:
                    jac[r0 + comp][(local_i - 1) * 3 + comp] += coeff
                if local_i + 1 < n_int:
                    jac[r0 + comp][(local_i + 1) * 3 + comp] += coeff

        jtj = [[0.0] * n_vars for _ in range(n_vars)]
        grad = [0.0] * n_vars
        for r_idx in range(n_rows):
            row = jac[r_idx]
            rv = res[r_idx]
            nz = [c for c in range(n_vars) if row[c] != 0.0]
            for i in nz:
                ri = row[i]
                grad[i] += ri * rv
                for j in nz:
                    jtj[i][j] += ri * row[j]

        if not all_finite(grad):
            return nodes, obj, math.nan, [], iters, False, False, True, cost_history
        if vec_norm(grad) <= config.grad_tol:
            stationary = True
            break

        diag_scale = [max(jtj[i][i], 1.0) for i in range(n_vars)]
        accepted = False
        stalled = False

        for _ in range(config.lm_max_retries):
            damped = [list(jtj[i]) for i in range(n_vars)]
            for i in range(n_vars):
                damped[i][i] += lam * diag_scale[i]
            try:
                dq = solve_linear_system(damped, [-g for g in grad])
            except ValueError:
                lam = min(config.lm_max, lam * config.lm_grow)
                continue
            if vec_norm(dq) <= config.step_tol:
                stalled = True
                break

            alpha = 1.0
            for _ in range(config.armijo_max_steps):
                trial_nodes = [Pose2D(p.x, p.y, p.theta) for p in nodes]
                actual_step: list[float] = []
                for local_i in range(n_int):
                    base_p = nodes[local_i + 1]
                    off = local_i * 3
                    tp = bounds.clip(
                        Pose2D(
                            base_p.x + alpha * dq[off],
                            base_p.y + alpha * dq[off + 1],
                            base_p.theta + alpha * dq[off + 2],
                        )
                    )
                    trial_nodes[local_i + 1] = tp
                    actual_step.extend(pose_delta(tp, base_p))
                if vec_norm(actual_step) <= config.step_tol * 0.5:
                    break
                dir_deriv = vec_dot(grad, actual_step)
                trial_eval = _path_residual_vector(
                    trial_nodes, keypoints_0, pose_0, attached_indices, constraints, config
                )
                if trial_eval is None:
                    alpha *= 0.5
                    continue
                t_res, t_raws, t_mid_raws, t_obj = trial_eval
                if t_obj < obj and t_obj <= obj + config.armijo_c1 * min(dir_deriv, 0.0):
                    delta_cost = obj - t_obj
                    nodes = trial_nodes
                    res, node_raws, mid_raws, obj = t_res, t_raws, t_mid_raws, t_obj
                    lam = max(config.lm_min, lam / config.lm_shrink)
                    cost_history.append(obj)
                    accepted = True
                    if delta_cost <= config.cost_tol * max(1.0, obj) and vec_norm(actual_step) <= 1e-4:
                        stationary = True
                    break
                alpha *= 0.5

            if accepted:
                break
            lam = min(config.lm_max, lam * config.lm_grow)
            if lam >= config.lm_max:
                stalled = True
                break

        if stationary:
            break
        if stalled and not accepted:
            stationary = True
            break
        if it == config.max_iter:
            hit_max_iter = True
    else:
        if iters == config.max_iter and not stationary:
            hit_max_iter = True

    seg_check = _check_segment_violations(
        nodes, keypoints_0, pose_0, attached_indices, constraints, config
    )
    if seg_check is None:
        return nodes, obj, math.nan, [], iters, False, False, True, cost_history
    max_hard, violated = seg_check
    return nodes, obj, max_hard, violated, iters, stationary, hit_max_iter, False, cost_history


def solve_path(
    q_start: Pose2D,
    q_goal: Pose2D,
    path_constraints: Sequence[ConstraintSpec],
    keypoints_0: Keypoints,
    pose_0: Pose2D,
    bounds: WorkspaceBounds2D,
    *,
    num_segments: int = 10,
    attached_indices: Sequence[int] = (),
    detour_amplitudes: Sequence[float] = (0.20, 0.34),
    candidate_paths: Sequence[tuple[str, Sequence[Pose2D]]] | None = None,
    config: SolverConfig | None = None,
) -> PathSolveResult:
    """Solve node-coupled SE(2) trajectory with deterministic straight + detour seeds."""
    cfg = config or SolverConfig()
    if (
        num_segments < 2
        or not keypoints_all_finite(keypoints_0)
        or not _validate_pose_and_bounds(pose_0, bounds)
        or not _validate_pose_and_bounds(q_start, bounds)
        or not _validate_pose_and_bounds(q_goal, bounds)
        or not all_finite(cfg.reg_scales)
    ):
        return PathSolveResult(
            status=STATUS_INVALID_NAN,
            safe_to_execute=False,
            trajectory=(),
            selected_init=None,
            objective=None,
            max_hard_violation=None,
            path_length_m=None,
            conflicting_constraints=(),
            iterations=0,
            candidates_evaluated=0,
            cost_history=(),
            reason="Non-finite input pose/keypoints/bounds or invalid num_segments.",
        )

    # Verify fixed start and goal satisfy hard path constraints before optimizing.
    for ep_idx, ep_pose in ((0, q_start), (num_segments, q_goal)):
        kp_ep = propagate_attached_keypoints(keypoints_0, pose_0, ep_pose, attached_indices)
        raw_ep, failed_ep = evaluate_constraints(path_constraints, kp_ep)
        if failed_ep:
            return PathSolveResult(
                status=STATUS_INVALID_NAN,
                safe_to_execute=False,
                trajectory=(),
                selected_init=None,
                objective=None,
                max_hard_violation=None,
                path_length_m=None,
                conflicting_constraints=(),
                iterations=0,
                candidates_evaluated=0,
                cost_history=(),
                reason=f"Non-finite constraint evaluation at endpoint node {ep_idx}.",
            )
        ep_viol = [
            ConstraintResidual(s.name, s.kind, s.hard, raw_ep[s.name], ep_idx)
            for s in path_constraints
            if s.hard and raw_ep[s.name] > cfg.eps_feas
        ]
        if ep_viol:
            ep_viol.sort(key=lambda r: (-r.residual, r.name))
            return PathSolveResult(
                status=STATUS_INFEASIBLE,
                safe_to_execute=False,
                trajectory=(),
                selected_init=None,
                objective=None,
                max_hard_violation=ep_viol[0].residual,
                path_length_m=None,
                conflicting_constraints=tuple(ep_viol),
                iterations=0,
                candidates_evaluated=0,
                cost_history=(),
                reason=f"Fixed endpoint node {ep_idx} violates hard path constraints.",
            )

    candidates = (
        [(label, [Pose2D(p.x, p.y, p.theta) for p in seq]) for label, seq in candidate_paths]
        if candidate_paths is not None
        else generate_path_candidates(q_start, q_goal, num_segments, bounds, detour_amplitudes)
    )
    if not candidates:
        return PathSolveResult(
            status=STATUS_INVALID_NAN,
            safe_to_execute=False,
            trajectory=(),
            selected_init=None,
            objective=None,
            max_hard_violation=None,
            path_length_m=None,
            conflicting_constraints=(),
            iterations=0,
            candidates_evaluated=0,
            cost_history=(),
            reason="Empty candidate_paths.",
        )

    evaluated: list[tuple[int, str, list[Pose2D], float, float, list[ConstraintResidual], int, bool, bool, list[float]]] = []
    for idx, (label, init_seq) in enumerate(candidates):
        if len(init_seq) < 3 or any(not p.is_finite() for p in init_seq):
            return PathSolveResult(
                status=STATUS_INVALID_NAN,
                safe_to_execute=False,
                trajectory=(),
                selected_init=label,
                objective=None,
                max_hard_violation=None,
                path_length_m=None,
                conflicting_constraints=(),
                iterations=0,
                candidates_evaluated=idx + 1,
                cost_history=(),
                reason=f"Candidate {label!r} invalid or non-finite.",
            )
        if candidate_paths is not None:
            start_err = pose_delta(init_seq[0], q_start)
            goal_err = pose_delta(init_seq[-1], q_goal)
            if max(abs(v) for v in start_err) > 1e-9 or max(abs(v) for v in goal_err) > 1e-9:
                return PathSolveResult(
                    status=STATUS_INVALID_NAN,
                    safe_to_execute=False,
                    trajectory=(),
                    selected_init=label,
                    objective=None,
                    max_hard_violation=None,
                    path_length_m=None,
                    conflicting_constraints=(),
                    iterations=0,
                    candidates_evaluated=idx + 1,
                    cost_history=(),
                    reason=f"Candidate {label!r} endpoints do not match q_start/q_goal.",
                )
        nodes, obj, max_hard, violated, iters, stationary, hit_max_iter, non_finite, hist = _solve_path_single(
            init_seq, keypoints_0, pose_0, attached_indices, path_constraints, bounds, cfg
        )
        if non_finite:
            return PathSolveResult(
                status=STATUS_INVALID_NAN,
                safe_to_execute=False,
                trajectory=(),
                selected_init=label,
                objective=None,
                max_hard_violation=None,
                path_length_m=None,
                conflicting_constraints=(),
                iterations=iters,
                candidates_evaluated=idx + 1,
                cost_history=tuple(hist),
                reason=f"Non-finite value encountered while solving candidate {label!r}.",
            )
        evaluated.append((idx, label, nodes, obj, max_hard, violated, iters, stationary, hit_max_iter, hist))

    feasible = [item for item in evaluated if item[4] <= cfg.eps_feas]
    if feasible:
        _, label, nodes, obj, max_hard, _, iters, _, _, hist = min(
            feasible, key=lambda item: (item[3], item[0])
        )
        return PathSolveResult(
            status=STATUS_CONVERGED,
            safe_to_execute=True,
            trajectory=tuple(nodes),
            selected_init=label,
            objective=obj,
            max_hard_violation=max_hard,
            path_length_m=_path_length(nodes),
            conflicting_constraints=(),
            iterations=iters,
            candidates_evaluated=len(evaluated),
            cost_history=tuple(hist),
            reason=f"Path converged via {label!r}; all nodes and segment subsamples <= {cfg.eps_feas:.1e}.",
        )

    _, label, nodes, obj, max_hard, violated, iters, stationary, hit_max, hist = min(
        evaluated, key=lambda item: (item[4], item[3], item[0])
    )
    status = STATUS_MAX_ITER if (not stationary and hit_max) else STATUS_INFEASIBLE
    return PathSolveResult(
        status=status,
        safe_to_execute=False,
        trajectory=(),
        selected_init=label,
        objective=obj,
        max_hard_violation=max_hard,
        path_length_m=None,
        conflicting_constraints=tuple(violated),
        iterations=iters,
        candidates_evaluated=len(evaluated),
        cost_history=tuple(hist),
        reason=(
            f"Exceeded max_iter={cfg.max_iter} across path candidates."
            if status == STATUS_MAX_ITER
            else f"No feasible collision-free path found across {len(evaluated)} candidates."
        ),
    )
