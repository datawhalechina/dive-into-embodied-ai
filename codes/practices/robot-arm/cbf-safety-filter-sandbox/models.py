"""Pure-CPU 2D CBF-QP safety filter models and exact 2D active-set solver (stdlib only).

EDUCATIONAL DISCLAIMER
----------------------
This module implements a minimal 2D point-mass velocity-level Control Barrier
Function Quadratic Program (CBF-QP) safety filter for teaching intuition and
deterministic unit testing:
- Continuous-time dynamics: x_dot = d + u, with box saturation u in U.
- Disk obstacle barriers:   h_i(x) = ||x - c_i||^2 - (R_i + m_i)^2 >= 0.
- Workspace box barriers:   four linear wall half-spaces inside [x_min, x_max] x [y_min, y_max].
- It is strictly for EDUCATIONAL INTUITION and UNIT TESTING: it CANNOT replace
  certified safety PLCs, hardware STO/SS1 circuits, ISO 10218-1/2:2025 risk
  assessments, or full-dynamics high-DOF operational-space CBF controllers
  (such as OSCBF).
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any, Sequence

TEACHING_DISCLAIMER = (
    "Educational teaching sandbox only: 2D point-mass velocity-level CBF-QP filter. "
    "CANNOT replace certified safety controllers, hardware STO/SS1 circuits, "
    "ISO 10218-1/2:2025 risk assessment, or full-dynamics high-DOF OSCBF implementations."
)

STATUS_SAFE_NOMINAL = "SAFE_NOMINAL"
STATUS_SAFE_FILTERED = "SAFE_FILTERED"
STATUS_FAIL_CLOSED_INVALID_INPUT = "FAIL_CLOSED_INVALID_INPUT"
STATUS_FAIL_CLOSED_BARRIER_VIOLATED = "FAIL_CLOSED_BARRIER_VIOLATED"
STATUS_FAIL_CLOSED_INFEASIBLE = "FAIL_CLOSED_INFEASIBLE"
STATUS_FAIL_CLOSED_OUTPUT_INVALID = "FAIL_CLOSED_OUTPUT_INVALID"

ZERO_CMD_2D: tuple[float, float] = (0.0, 0.0)


def require_finite_number(
    value: Any,
    name: str,
    *,
    min_value: float | None = None,
    strict_min: float | None = None,
    allow_pos_inf: bool = False,
) -> float:
    """Validate that *value* is a real int/float (excluding bool, NaN, and invalid Inf)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a real number, got {type(value).__name__}")
    out = float(value)
    if math.isnan(out):
        raise ValueError(f"{name} must not be NaN")
    if math.isinf(out) and not (allow_pos_inf and out > 0.0):
        raise ValueError(f"{name} must be finite, got {out!r}")
    if strict_min is not None and not (out > strict_min):
        raise ValueError(f"{name} must be > {strict_min}, got {out!r}")
    if min_value is not None and not (out >= min_value):
        raise ValueError(f"{name} must be >= {min_value}, got {out!r}")
    return out


def require_vec2(value: Any, name: str) -> tuple[float, float]:
    """Validate that *value* is a length-2 real finite sequence (excluding str/bytes/bool)."""
    if isinstance(value, (str, bytes, bytearray, dict)):
        raise ValueError(f"{name} must be a length-2 numeric sequence, got {type(value).__name__}")
    if not isinstance(value, Sequence) or len(value) != 2:
        actual = len(value) if hasattr(value, "__len__") else type(value).__name__
        raise ValueError(f"{name} must have length 2, got {actual}")
    x = require_finite_number(value[0], f"{name}[0]")
    y = require_finite_number(value[1], f"{name}[1]")
    return (x, y)


def validate_control_output(value: Any, expected_dim: int = 2) -> tuple[float, float] | None:
    """Return validated finite 2D control tuple, or None if length/type/finiteness fails."""
    if expected_dim != 2:
        return None
    try:
        return require_vec2(value, "u_safe")
    except (ValueError, TypeError):
        return None


def dot2(a: tuple[float, float], b: tuple[float, float]) -> float:
    return a[0] * b[0] + a[1] * b[1]


def norm2(v: tuple[float, float]) -> float:
    return math.hypot(v[0], v[1])


def squared_dist2(a: tuple[float, float], b: tuple[float, float]) -> float:
    dx = a[0] - b[0]
    dy = a[1] - b[1]
    return dx * dx + dy * dy


@dataclass(frozen=True)
class CircleObstacle:
    """Circular disk obstacle represented by h_i(x) = ||x - c_i||^2 - (R_i + m_i)^2."""

    name: str
    center: tuple[float, float]
    radius_m: float
    margin_m: float = 0.0

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not self.name.strip():
            raise ValueError("obstacle name must be a non-empty string")
        object.__setattr__(self, "name", self.name.strip())
        object.__setattr__(self, "center", require_vec2(self.center, f"{self.name}.center"))
        object.__setattr__(self, "radius_m", require_finite_number(self.radius_m, f"{self.name}.radius_m", strict_min=0.0))
        object.__setattr__(self, "margin_m", require_finite_number(self.margin_m, f"{self.name}.margin_m", min_value=0.0))

    @property
    def effective_radius_m(self) -> float:
        return self.radius_m + self.margin_m

    def barrier(self, x: Sequence[float]) -> float:
        px, py = require_vec2(x, "x")
        dx = px - self.center[0]
        dy = py - self.center[1]
        r_eff = self.effective_radius_m
        return dx * dx + dy * dy - r_eff * r_eff

    def gradient(self, x: Sequence[float]) -> tuple[float, float]:
        px, py = require_vec2(x, "x")
        return (2.0 * (px - self.center[0]), 2.0 * (py - self.center[1]))


@dataclass(frozen=True)
class WorkspaceBox2D:
    """Axis-aligned safe workspace box [x_min, x_max] x [y_min, y_max]."""

    x_min: float = -0.5
    x_max: float = 2.0
    y_min: float = -1.0
    y_max: float = 1.0

    def __post_init__(self) -> None:
        xmin = require_finite_number(self.x_min, "x_min")
        xmax = require_finite_number(self.x_max, "x_max")
        ymin = require_finite_number(self.y_min, "y_min")
        ymax = require_finite_number(self.y_max, "y_max")
        if not (xmin < xmax):
            raise ValueError(f"x_min ({xmin}) must be < x_max ({xmax})")
        if not (ymin < ymax):
            raise ValueError(f"y_min ({ymin}) must be < y_max ({ymax})")
        object.__setattr__(self, "x_min", xmin)
        object.__setattr__(self, "x_max", xmax)
        object.__setattr__(self, "y_min", ymin)
        object.__setattr__(self, "y_max", ymax)

    def barriers_and_gradients(self, x: Sequence[float]) -> list[tuple[str, float, tuple[float, float]]]:
        px, py = require_vec2(x, "x")
        return [
            ("box_x_min", px - self.x_min, (1.0, 0.0)),
            ("box_x_max", self.x_max - px, (-1.0, 0.0)),
            ("box_y_min", py - self.y_min, (0.0, 1.0)),
            ("box_y_max", self.y_max - py, (0.0, -1.0)),
        ]


@dataclass(frozen=True)
class ActuatorBox2D:
    """Box actuator velocity limits [u_min_x, u_max_x] x [u_min_y, u_max_y]."""

    u_min_x: float = -1.0
    u_max_x: float = 1.0
    u_min_y: float = -1.0
    u_max_y: float = 1.0

    def __post_init__(self) -> None:
        ux_lo = require_finite_number(self.u_min_x, "u_min_x")
        ux_hi = require_finite_number(self.u_max_x, "u_max_x")
        uy_lo = require_finite_number(self.u_min_y, "u_min_y")
        uy_hi = require_finite_number(self.u_max_y, "u_max_y")
        if not (ux_lo <= ux_hi):
            raise ValueError(f"u_min_x ({ux_lo}) must be <= u_max_x ({ux_hi})")
        if not (uy_lo <= uy_hi):
            raise ValueError(f"u_min_y ({uy_lo}) must be <= u_max_y ({uy_hi})")
        object.__setattr__(self, "u_min_x", ux_lo)
        object.__setattr__(self, "u_max_x", ux_hi)
        object.__setattr__(self, "u_min_y", uy_lo)
        object.__setattr__(self, "u_max_y", uy_hi)

    @classmethod
    def symmetric(cls, u_max: float) -> "ActuatorBox2D":
        lim = require_finite_number(u_max, "u_max", strict_min=0.0)
        return cls(-lim, lim, -lim, lim)

    def clip(self, u: Sequence[float]) -> tuple[float, float]:
        ux, uy = require_vec2(u, "u")
        return (
            min(max(ux, self.u_min_x), self.u_max_x),
            min(max(uy, self.u_min_y), self.u_max_y),
        )

    def as_constraints(self) -> list["LinearConstraint2D"]:
        return [
            LinearConstraint2D("act_ux_min", (1.0, 0.0), self.u_min_x, "actuator"),
            LinearConstraint2D("act_ux_max", (-1.0, 0.0), -self.u_max_x, "actuator"),
            LinearConstraint2D("act_uy_min", (0.0, 1.0), self.u_min_y, "actuator"),
            LinearConstraint2D("act_uy_max", (0.0, -1.0), -self.u_max_y, "actuator"),
        ]


@dataclass(frozen=True)
class LinearConstraint2D:
    """Linear half-space constraint a^T u >= b in 2D control space."""

    name: str
    a: tuple[float, float]
    b: float
    kind: str = "cbf"
    h_value: float | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not self.name.strip():
            raise ValueError("constraint name must be a non-empty string")
        object.__setattr__(self, "name", self.name.strip())
        object.__setattr__(self, "a", require_vec2(self.a, f"{self.name}.a"))
        object.__setattr__(self, "b", require_finite_number(self.b, f"{self.name}.b"))
        if self.h_value is not None:
            object.__setattr__(self, "h_value", require_finite_number(self.h_value, f"{self.name}.h_value"))


@dataclass(frozen=True)
class QPResult:
    """Outcome of a 2D CBF-QP safety filter solve with strict fail-closed semantics."""

    status: str
    u_safe: tuple[float, float]
    u_nom: tuple[float, float]
    feasible: bool
    safe_to_execute: bool
    active_constraints: tuple[str, ...]
    min_h: float | None
    min_constraint_margin: float | None
    objective_cost: float | None
    kkt_residual: float | None
    intervention_norm: float
    barrier_values: dict[str, float]
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "u_safe": [self.u_safe[0], self.u_safe[1]],
            "u_nom": [self.u_nom[0], self.u_nom[1]],
            "feasible": self.feasible,
            "safe_to_execute": self.safe_to_execute,
            "active_constraints": list(self.active_constraints),
            "min_h": self.min_h,
            "min_constraint_margin": self.min_constraint_margin,
            "objective_cost": self.objective_cost,
            "kkt_residual": self.kkt_residual,
            "intervention_norm": self.intervention_norm,
            "barrier_values": dict(self.barrier_values),
            "reason": self.reason,
        }


def build_cbf_constraints(
    x: Sequence[float],
    obstacles: Sequence[CircleObstacle],
    box: WorkspaceBox2D | None,
    alpha: float,
    drift: Sequence[float] = ZERO_CMD_2D,
) -> tuple[list[LinearConstraint2D], dict[str, float]]:
    """Build linear CBF constraints grad(h)^T u >= -alpha * h - grad(h)^T d."""
    pos = require_vec2(x, "x")
    d_vec = require_vec2(drift, "drift")
    alp = require_finite_number(alpha, "alpha", strict_min=0.0)
    constraints: list[LinearConstraint2D] = []
    barriers: dict[str, float] = {}

    for obs in obstacles:
        if not isinstance(obs, CircleObstacle):
            raise ValueError(f"Expected CircleObstacle, got {type(obs).__name__}")
        h_val = obs.barrier(pos)
        grad = obs.gradient(pos)
        rhs = -alp * h_val - dot2(grad, d_vec)
        barriers[obs.name] = h_val
        constraints.append(LinearConstraint2D(obs.name, grad, rhs, "cbf_obstacle", h_value=h_val))

    if box is not None:
        if not isinstance(box, WorkspaceBox2D):
            raise ValueError(f"Expected WorkspaceBox2D or None, got {type(box).__name__}")
        for wall_name, h_val, grad in box.barriers_and_gradients(pos):
            rhs = -alp * h_val - dot2(grad, d_vec)
            barriers[wall_name] = h_val
            constraints.append(LinearConstraint2D(wall_name, grad, rhs, "cbf_box", h_value=h_val))

    return constraints, barriers


def solve_single_cbf_qp(
    u_nom: Sequence[float],
    a: Sequence[float],
    b: float,
    *,
    zero_norm_tol: float = 1e-15,
) -> tuple[float, float]:
    """Closed-form Euclidean projection of u_nom onto half-space {u in R^2 : a^T u >= b}.

    Raises ValueError on invalid inputs or degenerate infeasible half-space (||a|| = 0, b > 0).
    """
    u = require_vec2(u_nom, "u_nom")
    normal = require_vec2(a, "a")
    rhs = require_finite_number(b, "b")
    tol = require_finite_number(zero_norm_tol, "zero_norm_tol", min_value=0.0)

    a_norm_sq = dot2(normal, normal)
    if a_norm_sq <= tol * tol:
        if rhs <= tol:
            return u
        raise ValueError("Degenerate infeasible half-space constraint (||a|| == 0 and b > 0)")

    margin = dot2(normal, u) - rhs
    if margin >= 0.0:
        return u

    step = (-margin) / a_norm_sq
    out = (u[0] + step * normal[0], u[1] + step * normal[1])
    validated = validate_control_output(out)
    if validated is None:
        raise ValueError("Closed-form CBF projection produced non-finite output")
    return validated


def _fail_closed_result(
    status: str,
    u_nom: tuple[float, float],
    reason: str,
    *,
    barrier_values: dict[str, float] | None = None,
    min_h: float | None = None,
) -> QPResult:
    diff = (ZERO_CMD_2D[0] - u_nom[0], ZERO_CMD_2D[1] - u_nom[1])
    return QPResult(
        status=status,
        u_safe=ZERO_CMD_2D,
        u_nom=u_nom,
        feasible=False,
        safe_to_execute=False,
        active_constraints=(),
        min_h=min_h,
        min_constraint_margin=None,
        objective_cost=None,
        kkt_residual=None,
        intervention_norm=norm2(diff),
        barrier_values=dict(barrier_values) if barrier_values is not None else {},
        reason=reason,
    )


def _compute_kkt_residual(
    u_cand: tuple[float, float],
    u_nom: tuple[float, float],
    active_normed: Sequence[tuple[str, tuple[float, float], float]],
    det_tol: float,
) -> float:
    """Compute || (u - u_nom) - sum_i lambda_i a_hat_i ||_2 with lambda_i >= 0."""
    grad = (u_cand[0] - u_nom[0], u_cand[1] - u_nom[1])
    if len(active_normed) == 0:
        return norm2(grad)
    if len(active_normed) == 1:
        _, a1, _ = active_normed[0]
        lam1 = max(0.0, dot2(grad, a1))
        return norm2((grad[0] - lam1 * a1[0], grad[1] - lam1 * a1[1]))
    _, a1, _ = active_normed[0]
    _, a2, _ = active_normed[1]
    det = a1[0] * a2[1] - a1[1] * a2[0]
    if abs(det) <= det_tol:
        # Degenerate pair fallback: best single non-negative multiplier.
        best = norm2(grad)
        for _, ai, _ in active_normed:
            lam = max(0.0, dot2(grad, ai))
            best = min(best, norm2((grad[0] - lam * ai[0], grad[1] - lam * ai[1])))
        return best
    lam1 = (grad[0] * a2[1] - a2[0] * grad[1]) / det
    lam2 = (a1[0] * grad[1] - grad[0] * a1[1]) / det
    lam1_pos = max(0.0, lam1)
    lam2_pos = max(0.0, lam2)
    rx = grad[0] - lam1_pos * a1[0] - lam2_pos * a2[0]
    ry = grad[1] - lam1_pos * a1[1] - lam2_pos * a2[1]
    return math.hypot(rx, ry)


def solve_multi_cbf_qp(
    u_nom: Sequence[float],
    constraints: Sequence[LinearConstraint2D],
    *,
    feas_tol: float = 1e-9,
    det_tol: float = 1e-12,
    tie_tol: float = 1e-12,
    active_tol: float = 1e-8,
    barrier_values: dict[str, float] | None = None,
) -> QPResult:
    """Exact 2D active-set / vertex-enumeration QP solver for:

        min_u  0.5 * ||u - u_nom||^2   s.t.   a_i^T u >= b_i  for all i.

    Each constraint is normalized by ||a_i||_2 so feasibility and determinant
    tolerances are invariant to barrier gradient scaling. Enumerates:
      0 active: u_nom
      1 active: exact orthogonal projection onto each boundary line
      2 active: exact 2x2 Cramer intersection for every non-parallel pair

    Selects the feasible candidate minimizing ||u - u_nom||^2 with deterministic
    tie-breaking. On invalid inputs, empty feasible set, or non-finite output,
    always fails closed with u_safe = (0.0, 0.0).
    """
    try:
        u0 = require_vec2(u_nom, "u_nom")
    except (ValueError, TypeError) as exc:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INVALID_INPUT,
            ZERO_CMD_2D,
            f"invalid_u_nom: {exc}",
            barrier_values=barrier_values,
        )

    try:
        f_tol = require_finite_number(feas_tol, "feas_tol", min_value=0.0)
        d_tol = require_finite_number(det_tol, "det_tol", strict_min=0.0)
        t_tol = require_finite_number(tie_tol, "tie_tol", min_value=0.0)
        a_tol = require_finite_number(active_tol, "active_tol", min_value=0.0)
    except (ValueError, TypeError) as exc:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INVALID_INPUT,
            u0,
            f"invalid_solver_tolerance: {exc}",
            barrier_values=barrier_values,
        )

    min_h: float | None = None
    if barrier_values:
        vals = list(barrier_values.values())
        if any(not math.isfinite(v) for v in vals):
            return _fail_closed_result(
                STATUS_FAIL_CLOSED_INVALID_INPUT,
                u0,
                "non_finite_barrier_value",
                barrier_values=barrier_values,
            )
        min_h = min(vals)

    normed: list[tuple[str, tuple[float, float], float]] = []
    try:
        for con in constraints:
            if not isinstance(con, LinearConstraint2D):
                raise ValueError(f"Expected LinearConstraint2D, got {type(con).__name__}")
            a_vec = require_vec2(con.a, f"{con.name}.a")
            b_val = require_finite_number(con.b, f"{con.name}.b")
            nrm = norm2(a_vec)
            if nrm <= 1e-15:
                if b_val > f_tol:
                    return _fail_closed_result(
                        STATUS_FAIL_CLOSED_INFEASIBLE,
                        u0,
                        f"degenerate_infeasible_constraint:{con.name}",
                        barrier_values=barrier_values,
                        min_h=min_h,
                    )
                continue
            normed.append((con.name, (a_vec[0] / nrm, a_vec[1] / nrm), b_val / nrm))
    except (ValueError, TypeError) as exc:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INVALID_INPUT,
            u0,
            f"invalid_constraint: {exc}",
            barrier_values=barrier_values,
            min_h=min_h,
        )

    def _is_feasible(cand: tuple[float, float]) -> tuple[bool, float]:
        if not (math.isfinite(cand[0]) and math.isfinite(cand[1])):
            return False, -math.inf
        min_margin = math.inf
        for _, a_hat, b_hat in normed:
            margin = dot2(a_hat, cand) - b_hat
            if margin < min_margin:
                min_margin = margin
        return (min_margin >= -f_tol), (0.0 if not normed else min_margin)

    # Candidate tuple: (u, obj_sq, min_margin, active_seed_indices)
    candidates: list[tuple[tuple[float, float], float, float, tuple[int, ...]]] = []

    # 0 active constraints: nominal command.
    ok0, margin0 = _is_feasible(u0)
    if ok0:
        candidates.append((u0, 0.0, margin0, ()))

    m = len(normed)
    # 1 active constraint: orthogonal projection onto each boundary line.
    if not ok0:
        for i in range(m):
            _, a_hat, b_hat = normed[i]
            proj = solve_single_cbf_qp(u0, a_hat, b_hat)
            ok, margin = _is_feasible(proj)
            if ok:
                cost_sq = squared_dist2(proj, u0)
                candidates.append((proj, cost_sq, margin, (i,)))

        # 2 active constraints: exact 2x2 Cramer intersections for non-parallel pairs.
        for i in range(m):
            _, a1, b1 = normed[i]
            for j in range(i + 1, m):
                _, a2, b2 = normed[j]
                det = a1[0] * a2[1] - a1[1] * a2[0]
                if abs(det) <= d_tol:
                    continue
                ux = (b1 * a2[1] - a1[1] * b2) / det
                uy = (a1[0] * b2 - b1 * a2[0]) / det
                cand = (ux, uy)
                ok, margin = _is_feasible(cand)
                if ok:
                    cost_sq = squared_dist2(cand, u0)
                    candidates.append((cand, cost_sq, margin, (i, j)))

    if not candidates:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INFEASIBLE,
            u0,
            "empty_feasible_set",
            barrier_values=barrier_values,
            min_h=min_h,
        )

    best_obj_sq = min(c[1] for c in candidates)
    tied = [c for c in candidates if c[1] <= best_obj_sq + t_tol]

    def _tie_key(item: tuple[tuple[float, float], float, float, tuple[int, ...]]) -> tuple[Any, ...]:
        cand_u, cost_sq, _, seed_idx = item
        names = tuple(sorted(normed[idx][0] for idx in seed_idx))
        # Preserve exact objective ordering outside floating noise; break true ties deterministically.
        cost_bucket = 0.0 if abs(cost_sq - best_obj_sq) <= 1e-15 else cost_sq
        return (cost_bucket, len(seed_idx), names, cand_u[0], cand_u[1])

    best_u, best_cost_sq, best_margin, seed_indices = min(tied, key=_tie_key)
    validated = validate_control_output(best_u)
    if validated is None:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_OUTPUT_INVALID,
            u0,
            "non_finite_or_invalid_output",
            barrier_values=barrier_values,
            min_h=min_h,
        )

    # Identify all tight constraints at the optimal solution for diagnostics.
    active_names = tuple(
        sorted(
            name
            for name, a_hat, b_hat in normed
            if dot2(a_hat, validated) - b_hat <= a_tol
        )
    )
    seed_normed = [normed[idx] for idx in seed_indices]
    kkt_res = _compute_kkt_residual(validated, u0, seed_normed, d_tol)
    intervention = math.sqrt(best_cost_sq)
    status = STATUS_SAFE_NOMINAL if (len(seed_indices) == 0 and intervention <= 1e-12) else STATUS_SAFE_FILTERED
    return QPResult(
        status=status,
        u_safe=validated,
        u_nom=u0,
        feasible=True,
        safe_to_execute=True,
        active_constraints=active_names,
        min_h=min_h,
        min_constraint_margin=best_margin,
        objective_cost=0.5 * best_cost_sq,
        kkt_residual=kkt_res,
        intervention_norm=intervention,
        barrier_values=dict(barrier_values) if barrier_values is not None else {},
        reason="ok",
    )


def filter_cbf_qp(
    x: Sequence[float],
    u_nom: Sequence[float],
    obstacles: Sequence[CircleObstacle],
    box: WorkspaceBox2D | None,
    actuator: ActuatorBox2D,
    alpha: float,
    drift: Sequence[float] = ZERO_CMD_2D,
    *,
    feas_tol: float = 1e-9,
    det_tol: float = 1e-12,
    h_tol: float = 0.0,
) -> QPResult:
    """High-level fail-closed 2D CBF-QP safety filter.

    Checks input validity, strict initial barrier safety h_i(x) >= -h_tol,
    exact 2D QP feasibility with actuator saturation and optional drift d,
    and output dimension/finiteness. Any failure returns u_safe = (0.0, 0.0).
    """
    try:
        u0 = require_vec2(u_nom, "u_nom")
    except (ValueError, TypeError) as exc:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INVALID_INPUT,
            ZERO_CMD_2D,
            f"invalid_u_nom: {exc}",
        )

    try:
        pos = require_vec2(x, "x")
        d_vec = require_vec2(drift, "drift")
        alp = require_finite_number(alpha, "alpha", strict_min=0.0)
        h_tolerance = require_finite_number(h_tol, "h_tol", min_value=0.0)
        if not isinstance(actuator, ActuatorBox2D):
            raise ValueError(f"Expected ActuatorBox2D, got {type(actuator).__name__}")
        cbf_constraints, barriers = build_cbf_constraints(pos, obstacles, box, alp, d_vec)
        act_constraints = actuator.as_constraints()
    except (ValueError, TypeError) as exc:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_INVALID_INPUT,
            u0,
            f"invalid_input: {exc}",
        )

    if not barriers:
        min_h: float | None = None
    else:
        min_h = min(barriers.values())
        violated = sorted(name for name, val in barriers.items() if val < -h_tolerance)
        if violated:
            return _fail_closed_result(
                STATUS_FAIL_CLOSED_BARRIER_VIOLATED,
                u0,
                f"initial_barrier_violated:{','.join(violated)}",
                barrier_values=barriers,
                min_h=min_h,
            )

    res = solve_multi_cbf_qp(
        u0,
        [*cbf_constraints, *act_constraints],
        feas_tol=feas_tol,
        det_tol=det_tol,
        barrier_values=barriers,
    )
    validated = validate_control_output(res.u_safe)
    if validated is None:
        return _fail_closed_result(
            STATUS_FAIL_CLOSED_OUTPUT_INVALID,
            u0,
            "invalid_control_output",
            barrier_values=barriers,
            min_h=min_h,
        )
    return res
