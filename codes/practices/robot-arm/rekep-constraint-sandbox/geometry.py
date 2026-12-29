"""2D SE(2) geometry, rigid-body keypoint propagation, and dense linear algebra.

Pure Python 3 standard library implementation for educational CPU sandboxing.
No third-party dependencies are used.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

Point2D = tuple[float, float]
Vector = list[float]
Matrix = list[list[float]]


def all_finite(values: Sequence[float]) -> bool:
    """Return True iff every element is a finite real number."""
    for value in values:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return False
        if not math.isfinite(float(value)):
            return False
    return True


def wrap_angle(theta: float) -> float:
    """Normalize angle to (-pi, pi], preserving non-finite values."""
    if isinstance(theta, bool) or not isinstance(theta, (int, float)):
        return math.nan
    angle = float(theta)
    if not math.isfinite(angle):
        return angle
    wrapped = math.atan2(math.sin(angle), math.cos(angle))
    if wrapped <= -math.pi:
        return math.pi
    return wrapped


@dataclass(frozen=True)
class Pose2D:
    """Planar SE(2) pose (x, y, theta) in meters and radians."""

    x: float
    y: float
    theta: float

    def to_tuple(self) -> tuple[float, float, float]:
        return (self.x, self.y, self.theta)

    @classmethod
    def from_tuple(cls, values: Sequence[float]) -> "Pose2D":
        if len(values) != 3:
            raise ValueError(f"Pose2D expects 3 values, got {len(values)}")
        return cls(float(values[0]), float(values[1]), float(values[2]))

    def is_finite(self) -> bool:
        return all_finite((self.x, self.y, self.theta))

    def to_dict(self) -> dict[str, float]:
        return {"x": self.x, "y": self.y, "theta": self.theta}


@dataclass(frozen=True)
class WorkspaceBounds2D:
    """Axis-aligned workspace box limits for SE(2) pose optimization."""

    x_min: float
    x_max: float
    y_min: float
    y_max: float
    theta_min: float
    theta_max: float

    def is_valid(self) -> bool:
        vals = (
            self.x_min,
            self.x_max,
            self.y_min,
            self.y_max,
            self.theta_min,
            self.theta_max,
        )
        return (
            all_finite(vals)
            and self.x_min <= self.x_max
            and self.y_min <= self.y_max
            and self.theta_min <= self.theta_max
        )

    def clip(self, pose: Pose2D) -> Pose2D:
        """Clamp pose components into workspace bounds."""
        x = min(max(pose.x, self.x_min), self.x_max)
        y = min(max(pose.y, self.y_min), self.y_max)
        theta = min(max(wrap_angle(pose.theta), self.theta_min), self.theta_max)
        return Pose2D(x, y, theta)

    def contains(self, pose: Pose2D, tol: float = 1e-12) -> bool:
        if not pose.is_finite():
            return False
        theta = wrap_angle(pose.theta)
        return (
            self.x_min - tol <= pose.x <= self.x_max + tol
            and self.y_min - tol <= pose.y <= self.y_max + tol
            and self.theta_min - tol <= theta <= self.theta_max + tol
        )


def rot2d(theta: float) -> Matrix:
    """Return 2x2 planar rotation matrix R(theta)."""
    c = math.cos(theta)
    s = math.sin(theta)
    return [[c, -s], [s, c]]


def se2_to_matrix(pose: Pose2D) -> Matrix:
    """Return 3x3 homogeneous transformation matrix for SE(2) pose."""
    c = math.cos(pose.theta)
    s = math.sin(pose.theta)
    return [
        [c, -s, pose.x],
        [s, c, pose.y],
        [0.0, 0.0, 1.0],
    ]


def se2_inverse(pose: Pose2D) -> Pose2D:
    """Return analytical inverse of an SE(2) pose."""
    c = math.cos(pose.theta)
    s = math.sin(pose.theta)
    inv_x = -(c * pose.x + s * pose.y)
    inv_y = -(-s * pose.x + c * pose.y)
    return Pose2D(inv_x, inv_y, wrap_angle(-pose.theta))


def se2_inverse_matrix(mat: Matrix) -> Matrix:
    """Return analytical inverse of a 3x3 rigid SE(2) homogeneous matrix."""
    c00, c01, tx = mat[0]
    c10, c11, ty = mat[1]
    inv_tx = -(c00 * tx + c10 * ty)
    inv_ty = -(c01 * tx + c11 * ty)
    return [
        [c00, c10, inv_tx],
        [c01, c11, inv_ty],
        [0.0, 0.0, 1.0],
    ]


def se2_compose(first: Pose2D, second: Pose2D) -> Pose2D:
    """Compose two SE(2) poses: T_result = T_first * T_second."""
    c = math.cos(first.theta)
    s = math.sin(first.theta)
    x = first.x + c * second.x - s * second.y
    y = first.y + s * second.x + c * second.y
    return Pose2D(x, y, wrap_angle(first.theta + second.theta))


def transform_point(pose: Pose2D, pt: Point2D) -> Point2D:
    """Transform a 2D point by an SE(2) pose."""
    c = math.cos(pose.theta)
    s = math.sin(pose.theta)
    return (pose.x + c * pt[0] - s * pt[1], pose.y + s * pt[0] + c * pt[1])


def transform_point_homogeneous(mat: Matrix, pt: Point2D) -> Point2D:
    """Transform a 2D point using a 3x3 homogeneous matrix."""
    x = mat[0][0] * pt[0] + mat[0][1] * pt[1] + mat[0][2]
    y = mat[1][0] * pt[0] + mat[1][1] * pt[1] + mat[1][2]
    return (x, y)


def pose_delta(a: Pose2D, b: Pose2D) -> tuple[float, float, float]:
    """Compute signed SE(2) difference (a - b) with wrapped heading delta."""
    return (a.x - b.x, a.y - b.y, wrap_angle(a.theta - b.theta))


def propagate_attached_keypoints(
    keypoints_0: Sequence[Point2D],
    pose_0: Pose2D,
    pose: Pose2D,
    attached_indices: Sequence[int],
) -> tuple[Point2D, ...]:
    """Forward-propagate rigidly attached 2D keypoints under SE(2) motion.

    Implements k_j(q) = R(theta) R(theta_0)^T (k_{j,0} - p_0) + p for every
    j in attached_indices, leaving all other environment keypoints unchanged.
    """
    attached = set(attached_indices)
    dtheta = pose.theta - pose_0.theta
    c = math.cos(dtheta)
    s = math.sin(dtheta)
    out: list[Point2D] = []
    for idx, pt in enumerate(keypoints_0):
        if idx in attached:
            rx = pt[0] - pose_0.x
            ry = pt[1] - pose_0.y
            nx = pose.x + c * rx - s * ry
            ny = pose.y + s * rx + c * ry
            out.append((nx, ny))
        else:
            out.append((float(pt[0]), float(pt[1])))
    return tuple(out)


def vec_dot(a: Sequence[float], b: Sequence[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def vec_norm(v: Sequence[float]) -> float:
    return math.sqrt(sum(x * x for x in v))


def vec_sub(a: Sequence[float], b: Sequence[float]) -> Vector:
    return [x - y for x, y in zip(a, b)]


def vec_add(a: Sequence[float], b: Sequence[float]) -> Vector:
    return [x + y for x, y in zip(a, b)]


def vec_scale(v: Sequence[float], scalar: float) -> Vector:
    return [x * scalar for x in v]


def eye(n: int) -> Matrix:
    return [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]


def mat_transpose(mat: Matrix) -> Matrix:
    if not mat:
        return []
    rows = len(mat)
    cols = len(mat[0])
    return [[mat[r][c] for r in range(rows)] for c in range(cols)]


def mat_mul(a: Matrix, b: Matrix) -> Matrix:
    if not a or not b:
        return []
    rows_a = len(a)
    cols_a = len(a[0])
    cols_b = len(b[0])
    if len(b) != cols_a:
        raise ValueError(f"Incompatible shapes for mat_mul: ({rows_a}, {cols_a}) x ({len(b)}, {cols_b})")
    result: Matrix = []
    for i in range(rows_a):
        row_a = a[i]
        out_row = [0.0] * cols_b
        for k in range(cols_a):
            aik = row_a[k]
            if aik == 0.0:
                continue
            row_b = b[k]
            for j in range(cols_b):
                out_row[j] += aik * row_b[j]
        result.append(out_row)
    return result


def mat_vec(mat: Matrix, vec: Sequence[float]) -> Vector:
    if not mat:
        return []
    cols = len(mat[0])
    if len(vec) != cols:
        raise ValueError(f"Incompatible shapes for mat_vec: ({len(mat)}, {cols}) x ({len(vec)},)")
    return [sum(row[j] * vec[j] for j in range(cols)) for row in mat]


def solve_linear_system(a: Matrix, b: Sequence[float], pivot_tol: float = 1e-12) -> Vector:
    """Solve dense A x = b via Gaussian elimination with partial pivoting.

    Raises ValueError on shape mismatch, non-finite values, or singular matrix.
    """
    n = len(a)
    if n == 0 or len(b) != n:
        raise ValueError("Matrix must be non-empty square matching vector length")
    if not all_finite(b):
        raise ValueError("Non-finite value detected in RHS vector b")

    aug: list[list[float]] = []
    for i in range(n):
        row = a[i]
        if len(row) != n:
            raise ValueError(f"Matrix is not square at row {i}: expected {n}, got {len(row)}")
        if not all_finite(row):
            raise ValueError(f"Non-finite value detected in matrix row {i}")
        aug.append([float(v) for v in row] + [float(b[i])])

    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot_val = aug[pivot_row][col]
        if not math.isfinite(pivot_val) or abs(pivot_val) < pivot_tol:
            raise ValueError(f"Singular or ill-conditioned matrix at column {col} (pivot={pivot_val})")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]

        pivot = aug[col][col]
        for r in range(col + 1, n):
            factor = aug[r][col] / pivot
            if factor == 0.0:
                continue
            aug[r][col] = 0.0
            for c in range(col + 1, n + 1):
                aug[r][c] -= factor * aug[col][c]

    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        rhs = aug[i][n]
        for j in range(i + 1, n):
            rhs -= aug[i][j] * x[j]
        val = rhs / aug[i][i]
        if not math.isfinite(val):
            raise ValueError(f"Non-finite solution produced at index {i}")
        x[i] = val
    return x
