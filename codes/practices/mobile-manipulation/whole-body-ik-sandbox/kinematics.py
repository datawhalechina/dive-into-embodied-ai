"""Pure-stdlib planar 6-DoF mobile manipulator kinematics, DLS pseudoinverse, and nullspace math.

Models an omnidirectional planar mobile base (n_b = m_b = 3) carrying a 3-link
planar revolute manipulator (n_a = 3), tracking a 3-DoF SE(2) end-effector pose
x_ee = [x_ee, y_ee, phi_ee]^T.

Homogeneous transform notation follows the tutorial convention (subscript = source
frame, superscript = target frame):
    T_ee^map = T_base^map(q_b) @ T_arm^base @ T_ee^arm(q_a)

Zero third-party dependencies: Python 3 standard library only.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

TEACHING_DISCLAIMER = (
    "Synthetic deterministic planar teaching sandbox (Python 3 stdlib only, zero third-party deps). "
    "Models a 2D omnidirectional base (m_b=3) + 3-link planar arm (n_a=3) tracking SE(2) pose "
    "[x, y, phi]^T with no dynamics, collision field, or actuator lag. "
    "It does NOT benchmark Pinocchio, Crocoddyl, cuRobo, MoveIt 2, or NEO, and must NOT replace "
    "3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or "
    "hardware E-stop/STO circuits."
)

Matrix = list[list[float]]
Vec3 = tuple[float, float, float]
Vec6 = tuple[float, float, float, float, float, float]


def require_finite_number(
    value: object,
    name: str,
    *,
    min_value: float | None = None,
    max_value: float | None = None,
    strict_min: float | None = None,
    strict_max: float | None = None,
) -> float:
    """Validate that value is a finite real int/float (rejecting bool, None, NaN, Inf)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite int or float (got {type(value).__name__}: {value!r})")
    result = float(value)
    if not math.isfinite(result):
        raise ValueError(f"{name} must be finite (got {value!r})")
    if min_value is not None and result < min_value:
        raise ValueError(f"{name} must be >= {min_value} (got {result})")
    if max_value is not None and result > max_value:
        raise ValueError(f"{name} must be <= {max_value} (got {result})")
    if strict_min is not None and result <= strict_min:
        raise ValueError(f"{name} must be > {strict_min} (got {result})")
    if strict_max is not None and result >= strict_max:
        raise ValueError(f"{name} must be < {strict_max} (got {result})")
    return result


def require_strict_int(
    value: object,
    name: str,
    *,
    min_value: int | None = None,
    max_value: int | None = None,
) -> int:
    """Validate that value is an int (excluding bool)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be a strict int (got {type(value).__name__}: {value!r})")
    if min_value is not None and value < min_value:
        raise ValueError(f"{name} must be >= {min_value} (got {value})")
    if max_value is not None and value > max_value:
        raise ValueError(f"{name} must be <= {max_value} (got {value})")
    return value


def require_vector(values: Sequence[object], length: int, name: str) -> tuple[float, ...]:
    """Validate a sequence of exact length containing only finite non-bool numbers."""
    if isinstance(values, (str, bytes)) or not isinstance(values, Sequence):
        raise ValueError(f"{name} must be a sequence of length {length}")
    if len(values) != length:
        raise ValueError(f"{name} must have length {length} (got {len(values)})")
    return tuple(require_finite_number(v, f"{name}[{i}]") for i, v in enumerate(values))


def wrap_angle(angle_rad: object) -> float:
    """Wrap an angle in radians into (-pi, pi]."""
    angle = require_finite_number(angle_rad, "angle_rad")
    wrapped = math.atan2(math.sin(angle), math.cos(angle))
    if wrapped <= -math.pi:
        return math.pi
    return wrapped


@dataclass(frozen=True)
class PlanarMobileManipulator:
    """Omnidirectional planar base (m_b=3) + 3-link planar revolute arm (n_a=3)."""

    link_lengths: Vec3 = (0.45, 0.40, 0.25)
    mount_xy: tuple[float, float] = (0.20, 0.0)
    mount_yaw: float = 0.0
    q_a_min: Vec3 = (-2.2, -2.4, -2.2)
    q_a_max: Vec3 = (2.2, 2.4, 2.2)
    xi_max: Vec6 = (0.50, 0.50, 1.00, 1.50, 1.80, 2.00)

    def __post_init__(self) -> None:
        links = require_vector(self.link_lengths, 3, "link_lengths")
        for i, length in enumerate(links):
            require_finite_number(length, f"link_lengths[{i}]", strict_min=0.0)
        object.__setattr__(self, "link_lengths", links)

        mount = require_vector(self.mount_xy, 2, "mount_xy")
        object.__setattr__(self, "mount_xy", mount)

        object.__setattr__(self, "mount_yaw", require_finite_number(self.mount_yaw, "mount_yaw"))

        q_min = require_vector(self.q_a_min, 3, "q_a_min")
        q_max = require_vector(self.q_a_max, 3, "q_a_max")
        for i in range(3):
            if q_min[i] >= q_max[i]:
                raise ValueError(
                    f"q_a_min[{i}] ({q_min[i]}) must be strictly less than q_a_max[{i}] ({q_max[i]})"
                )
        object.__setattr__(self, "q_a_min", q_min)
        object.__setattr__(self, "q_a_max", q_max)

        vel_max = require_vector(self.xi_max, 6, "xi_max")
        for i, limit in enumerate(vel_max):
            require_finite_number(limit, f"xi_max[{i}]", strict_min=0.0)
        object.__setattr__(self, "xi_max", vel_max)

    @property
    def max_arm_reach_m(self) -> float:
        return sum(self.link_lengths)

    @property
    def q_a_mid(self) -> Vec3:
        return (
            0.5 * (self.q_a_min[0] + self.q_a_max[0]),
            0.5 * (self.q_a_min[1] + self.q_a_max[1]),
            0.5 * (self.q_a_min[2] + self.q_a_max[2]),
        )


def mat_validate(mat: Sequence[Sequence[object]], name: str = "matrix") -> Matrix:
    """Validate rectangular matrix with finite non-bool entries."""
    if not isinstance(mat, Sequence) or len(mat) == 0:
        raise ValueError(f"{name} must be a non-empty 2D sequence")
    cols: int | None = None
    out: Matrix = []
    for r, row in enumerate(mat):
        if isinstance(row, (str, bytes)) or not isinstance(row, Sequence) or len(row) == 0:
            raise ValueError(f"{name}[{r}] must be a non-empty row sequence")
        if cols is None:
            cols = len(row)
        elif len(row) != cols:
            raise ValueError(f"{name} rows must share equal length ({cols} != {len(row)})")
        out.append([require_finite_number(v, f"{name}[{r}][{c}]") for c, v in enumerate(row)])
    return out


def mat_transpose(a: Matrix) -> Matrix:
    rows = len(a)
    cols = len(a[0])
    return [[a[r][c] for r in range(rows)] for c in range(cols)]


def mat_mul(a: Matrix, b: Matrix) -> Matrix:
    rows_a, inner = len(a), len(a[0])
    if inner != len(b):
        raise ValueError(f"Matrix dimension mismatch: ({rows_a}, {inner}) vs ({len(b)}, {len(b[0])})")
    cols_b = len(b[0])
    return [
        [sum(a[r][k] * b[k][c] for k in range(inner)) for c in range(cols_b)]
        for r in range(rows_a)
    ]


def mat_vec(a: Matrix, v: Sequence[float]) -> tuple[float, ...]:
    inner = len(a[0])
    vec = require_vector(v, inner, "v")
    return tuple(sum(row[k] * vec[k] for k in range(inner)) for row in a)


def vec_norm(v: Sequence[float]) -> float:
    return math.sqrt(sum(float(x) * float(x) for x in v))


def mat_frobenius_norm(a: Matrix) -> float:
    return math.sqrt(sum(val * val for row in a for val in row))


def mat_max_abs_diff(a: Matrix, b: Matrix) -> float:
    if len(a) != len(b) or len(a[0]) != len(b[0]):
        raise ValueError("Matrix shapes must match for diff")
    return max(abs(a[r][c] - b[r][c]) for r in range(len(a)) for c in range(len(a[0])))


def solve_3x3_gaussian(a_in: Sequence[Sequence[object]], b_in: Sequence[object]) -> Vec3:
    """Solve A x = b for 3x3 A using Gaussian elimination with partial pivoting."""
    a_raw = mat_validate(a_in, "A")
    if len(a_raw) != 3 or len(a_raw[0]) != 3:
        raise ValueError(f"A must be 3x3 (got {len(a_raw)}x{len(a_raw[0])})")
    b = list(require_vector(b_in, 3, "b"))
    a = [row[:] for row in a_raw]

    for col in range(3):
        pivot_row = max(range(col, 3), key=lambda r: abs(a[r][col]))
        pivot_val = a[pivot_row][col]
        if abs(pivot_val) <= 1e-15 or not math.isfinite(pivot_val):
            raise ValueError(f"Singular or ill-conditioned 3x3 matrix (pivot={pivot_val})")
        if pivot_row != col:
            a[col], a[pivot_row] = a[pivot_row], a[col]
            b[col], b[pivot_row] = b[pivot_row], b[col]
        diag = a[col][col]
        for r in range(col + 1, 3):
            factor = a[r][col] / diag
            a[r][col] = 0.0
            for c in range(col + 1, 3):
                a[r][c] -= factor * a[col][c]
            b[r] -= factor * b[col]

    x = [0.0, 0.0, 0.0]
    for r in range(2, -1, -1):
        rhs = b[r] - sum(a[r][c] * x[c] for c in range(r + 1, 3))
        x[r] = rhs / a[r][r]
        if not math.isfinite(x[r]):
            raise ValueError("Non-finite solution in 3x3 Gaussian elimination")
    return (x[0], x[1], x[2])


def invert_3x3(a_in: Sequence[Sequence[object]]) -> Matrix:
    """Invert a 3x3 matrix using partial-pivoted Gaussian elimination."""
    inv_cols = [
        solve_3x3_gaussian(a_in, tuple(1.0 if i == j else 0.0 for i in range(3)))
        for j in range(3)
    ]
    return [[inv_cols[c][r] for c in range(3)] for r in range(3)]


def det_3x3(a_in: Sequence[Sequence[object]]) -> float:
    """Exact determinant of a 3x3 matrix."""
    a = mat_validate(a_in, "A")
    if len(a) != 3 or len(a[0]) != 3:
        raise ValueError("A must be 3x3")
    return (
        a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
        - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
        + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
    )


def jacobi_eigenvalues_3x3_sym(
    a_in: Sequence[Sequence[object]],
    *,
    max_sweeps: int = 60,
    tol: float = 1e-14,
) -> tuple[Vec3, Matrix]:
    """Cyclic Jacobi eigendecomposition for a real symmetric 3x3 matrix.

    Returns (eigenvalues_descending, eigenvectors_columns).
    """
    max_sweeps = require_strict_int(max_sweeps, "max_sweeps", min_value=1)
    tol = require_finite_number(tol, "tol", strict_min=0.0)
    raw = mat_validate(a_in, "A")
    if len(raw) != 3 or len(raw[0]) != 3:
        raise ValueError("A must be 3x3")
    sym_tol = 1e-8 * max(1.0, mat_frobenius_norm(raw))
    for i in range(3):
        for j in range(i + 1, 3):
            if abs(raw[i][j] - raw[j][i]) > sym_tol:
                raise ValueError(f"Matrix is not symmetric at ({i}, {j}): {raw[i][j]} vs {raw[j][i]}")

    a = [[0.5 * (raw[i][j] + raw[j][i]) for j in range(3)] for i in range(3)]
    v = [[1.0 if i == j else 0.0 for j in range(3)] for i in range(3)]

    pairs = ((0, 1), (0, 2), (1, 2))
    scale = max(1.0, max(abs(a[i][j]) for i in range(3) for j in range(3)))
    eps = tol * scale

    for _ in range(max_sweeps):
        max_off = max(abs(a[p][q]) for p, q in pairs)
        if max_off <= eps:
            break
        for p, q in pairs:
            apq = a[p][q]
            if abs(apq) <= eps:
                continue
            app, aqq = a[p][p], a[q][q]
            tau = (aqq - app) / (2.0 * apq)
            t = math.copysign(1.0 / (abs(tau) + math.sqrt(1.0 + tau * tau)), tau) if tau != 0.0 else 1.0
            c = 1.0 / math.sqrt(1.0 + t * t)
            s = t * c

            a[p][p] = app - t * apq
            a[q][q] = aqq + t * apq
            a[p][q] = 0.0
            a[q][p] = 0.0

            for r in range(3):
                if r != p and r != q:
                    arp, arq = a[r][p], a[r][q]
                    a[r][p] = a[p][r] = c * arp - s * arq
                    a[r][q] = a[q][r] = s * arp + c * arq
                vrp, vrq = v[r][p], v[r][q]
                v[r][p] = c * vrp - s * vrq
                v[r][q] = s * vrp + c * vrq

    order = sorted(range(3), key=lambda idx: a[idx][idx], reverse=True)
    eigvals = (a[order[0]][order[0]], a[order[1]][order[1]], a[order[2]][order[2]])
    eigvecs = [[v[r][idx] for idx in order] for r in range(3)]
    return eigvals, eigvecs


def scale_task_jacobian(j_mat: Sequence[Sequence[object]], char_length_m: float | None) -> Matrix:
    """Scale the angular row (row 2) by characteristic length L_c to unify units to m/s."""
    j = mat_validate(j_mat, "J")
    if len(j) != 3:
        raise ValueError(f"Task Jacobian must have 3 rows (got {len(j)})")
    if char_length_m is None:
        return [row[:] for row in j]
    lc = require_finite_number(char_length_m, "char_length_m", strict_min=0.0)
    return [j[0][:], j[1][:], [lc * val for val in j[2]]]


def singular_values_3x3_gram(
    j_mat: Sequence[Sequence[object]],
    *,
    char_length_m: float | None = None,
) -> Vec3:
    """Compute the 3 singular values of a 3xN Jacobian via Jacobi eigendecomposition of J J^T."""
    j = scale_task_jacobian(j_mat, char_length_m)
    if len(j[0]) < 3:
        raise ValueError(f"Jacobian must have at least 3 columns (got {len(j[0])})")
    gram = mat_mul(j, mat_transpose(j))
    eigvals, _ = jacobi_eigenvalues_3x3_sym(gram)
    gram_scale = max(1.0, max(abs(val) for val in eigvals))
    sigmas: list[float] = []
    for ev in eigvals:
        if ev < -1e-9 * gram_scale:
            raise ValueError(f"Negative Gram eigenvalue detected: {ev}")
        sigmas.append(math.sqrt(max(0.0, ev)))
    return (sigmas[0], sigmas[1], sigmas[2])


def yoshikawa_manipulability(
    j_mat: Sequence[Sequence[object]],
    *,
    char_length_m: float | None = None,
) -> tuple[float, Vec3]:
    """Return (w, (sigma_1, sigma_2, sigma_3)) where w = sqrt(det(J J^T)) = prod_i sigma_i.

    When char_length_m is None, computes the raw mixed-unit (m vs rad) metric.
    When char_length_m > 0, scales the angular row by L_c so all rows share m/s units.
    """
    sigmas = singular_values_3x3_gram(j_mat, char_length_m=char_length_m)
    return sigmas[0] * sigmas[1] * sigmas[2], sigmas


def condition_number(sigmas: Sequence[float]) -> float:
    """Spectral condition number sigma_max / sigma_min (inf when sigma_min <= 1e-15)."""
    vals = require_vector(sigmas, 3, "sigmas")
    s_max, s_min = max(vals), min(vals)
    if s_min <= 1e-15:
        return math.inf
    return s_max / s_min


def link_positions(model: PlanarMobileManipulator, q: Sequence[object]) -> dict[str, tuple[float, float]]:
    """Return 2D world coordinates of base, arm mount, joints, and end-effector."""
    qv = require_vector(q, 6, "q")
    x_b, y_b, theta_b, q1, q2, q3 = qv
    l1, l2, l3 = model.link_lengths
    mx, my = model.mount_xy
    cb, sb = math.cos(theta_b), math.sin(theta_b)

    x_a = x_b + mx * cb - my * sb
    y_a = y_b + mx * sb + my * cb
    theta_a = theta_b + model.mount_yaw

    psi1 = theta_a + q1
    psi2 = psi1 + q2
    psi3 = psi2 + q3

    x_j2 = x_a + l1 * math.cos(psi1)
    y_j2 = y_a + l1 * math.sin(psi1)
    x_j3 = x_j2 + l2 * math.cos(psi2)
    y_j3 = y_j2 + l2 * math.sin(psi2)
    x_ee = x_j3 + l3 * math.cos(psi3)
    y_ee = y_j3 + l3 * math.sin(psi3)

    return {
        "base": (x_b, y_b),
        "arm_base": (x_a, y_a),
        "joint2": (x_j2, y_j2),
        "joint3": (x_j3, y_j3),
        "ee": (x_ee, y_ee),
    }


def forward_kinematics(model: PlanarMobileManipulator, q: Sequence[object]) -> Vec3:
    """Analytical SE(2) forward kinematics: q = [x_b, y_b, theta_b, q1, q2, q3] -> [x_ee, y_ee, phi_ee]."""
    qv = require_vector(q, 6, "q")
    pts = link_positions(model, qv)
    x_ee, y_ee = pts["ee"]
    phi_ee = wrap_angle(qv[2] + model.mount_yaw + qv[3] + qv[4] + qv[5])
    return (x_ee, y_ee, phi_ee)


def omni_constraint_matrix(theta_b: object) -> Matrix:
    """Planar omnidirectional base map S_omni(q_b) from body nu_b=[vx, vy, wz] to world q_b_dot."""
    th = require_finite_number(theta_b, "theta_b")
    c, s = math.cos(th), math.sin(th)
    return [
        [c, -s, 0.0],
        [s, c, 0.0],
        [0.0, 0.0, 1.0],
    ]


def base_geometric_jacobian(q: Sequence[object], x_ee: Sequence[object] | None = None) -> Matrix:
    """Planar slice of J_base(q): world base velocity [x_b_dot, y_b_dot, theta_b_dot] -> [vx_ee, vy_ee, phi_dot]."""
    qv = require_vector(q, 6, "q")
    if x_ee is None:
        raise ValueError("x_ee must be provided for base_geometric_jacobian")
    xv = require_vector(x_ee, 3, "x_ee")
    dx = xv[0] - qv[0]
    dy = xv[1] - qv[1]
    return [
        [1.0, 0.0, -dy],
        [0.0, 1.0, dx],
        [0.0, 0.0, 1.0],
    ]


def arm_local_jacobian(model: PlanarMobileManipulator, q_a: Sequence[object]) -> Matrix:
    """Analytical 3x3 Jacobian ^{arm}J_a(q_a) expressed in the arm_base frame."""
    q1, q2, q3 = require_vector(q_a, 3, "q_a")
    l1, l2, l3 = model.link_lengths
    a1 = q1
    a2 = q1 + q2
    a3 = q1 + q2 + q3

    s1, c1 = math.sin(a1), math.cos(a1)
    s2, c2 = math.sin(a2), math.cos(a2)
    s3, c3 = math.sin(a3), math.cos(a3)

    return [
        [-(l1 * s1 + l2 * s2 + l3 * s3), -(l2 * s2 + l3 * s3), -l3 * s3],
        [l1 * c1 + l2 * c2 + l3 * c3, l2 * c2 + l3 * c3, l3 * c3],
        [1.0, 1.0, 1.0],
    ]


def arm_world_jacobian(model: PlanarMobileManipulator, q: Sequence[object]) -> Matrix:
    """Arm Jacobian J_a(q) rotated from arm_base into the world frame."""
    qv = require_vector(q, 6, "q")
    theta_a = qv[2] + model.mount_yaw
    c, s = math.cos(theta_a), math.sin(theta_a)
    rot = [
        [c, -s, 0.0],
        [s, c, 0.0],
        [0.0, 0.0, 1.0],
    ]
    return mat_mul(rot, arm_local_jacobian(model, qv[3:6]))


def whole_body_jacobian(model: PlanarMobileManipulator, q: Sequence[object]) -> Matrix:
    """World-frame whole-body Jacobian J_wb = [J_base(q) S_omni(theta_b) | J_a(q)] (3x6)."""
    qv = require_vector(q, 6, "q")
    x_ee = forward_kinematics(model, qv)
    j_base = base_geometric_jacobian(qv, x_ee)
    s_omni = omni_constraint_matrix(qv[2])
    j_b = mat_mul(j_base, s_omni)
    j_a = arm_world_jacobian(model, qv)
    return [j_b[r] + j_a[r] for r in range(3)]


def whole_body_jacobian_body(model: PlanarMobileManipulator, q: Sequence[object]) -> Matrix:
    """Base-link-frame whole-body Jacobian diag(R_map^base(theta_b), 1) @ J_wb (3x6)."""
    qv = require_vector(q, 6, "q")
    j_world = whole_body_jacobian(model, qv)
    c, s = math.cos(qv[2]), math.sin(qv[2])
    rot_map_to_base = [
        [c, s, 0.0],
        [-s, c, 0.0],
        [0.0, 0.0, 1.0],
    ]
    return mat_mul(rot_map_to_base, j_world)


def task_pose_error(x_des: Sequence[object], x_cur: Sequence[object]) -> Vec3:
    """Pose error [x_des - x_cur, y_des - y_cur, wrap(phi_des - phi_cur)]."""
    xd = require_vector(x_des, 3, "x_des")
    xc = require_vector(x_cur, 3, "x_cur")
    return (xd[0] - xc[0], xd[1] - xc[1], wrap_angle(xd[2] - xc[2]))


def pose_error_norms(err: Sequence[object]) -> tuple[float, float]:
    """Return (position_error_m, abs_orientation_error_rad)."""
    ev = require_vector(err, 3, "err")
    return (math.hypot(ev[0], ev[1]), abs(ev[2]))


def dls_singular_gain(sigma: object, damping: object) -> float:
    """Scalar DLS inverse singular gain sigma / (sigma^2 + lambda^2), bounded by 1/(2*lambda)."""
    s = require_finite_number(sigma, "sigma", min_value=0.0)
    lam = require_finite_number(damping, "damping", min_value=0.0)
    denom = s * s + lam * lam
    if denom == 0.0:
        return math.inf
    return s / denom


def adaptive_damping(
    sigma_min: object,
    *,
    lambda_max: float = 0.25,
    sigma_threshold: float = 0.08,
    lambda_min: float = 0.0,
) -> float:
    """Smooth quadratic singularity-robust damping schedule.

    Returns lambda_min when sigma_min >= sigma_threshold, ramping smoothly to
    sqrt(lambda_min^2 + lambda_max^2) at sigma_min = 0.
    """
    s_min = require_finite_number(sigma_min, "sigma_min", min_value=0.0)
    l_max = require_finite_number(lambda_max, "lambda_max", min_value=0.0)
    s_thr = require_finite_number(sigma_threshold, "sigma_threshold", strict_min=0.0)
    l_min = require_finite_number(lambda_min, "lambda_min", min_value=0.0)
    if s_min >= s_thr:
        return l_min
    ratio = s_min / s_thr
    return math.sqrt(l_min * l_min + l_max * l_max * (1.0 - ratio * ratio))


def weighted_dls_pseudoinverse(
    j_mat: Sequence[Sequence[object]],
    weights: Sequence[object],
    damping: object,
) -> Matrix:
    """Weighted damped least-squares right pseudoinverse:

        J^{#,W,lambda} = W^{-1} J^T (J W^{-1} J^T + lambda^2 I_3)^{-1}
    """
    j = mat_validate(j_mat, "J")
    if len(j) != 3:
        raise ValueError(f"J must have 3 rows (got {len(j)})")
    n = len(j[0])
    w_diag = require_vector(weights, n, "weights")
    for i, w_val in enumerate(w_diag):
        require_finite_number(w_val, f"weights[{i}]", strict_min=0.0)
    lam = require_finite_number(damping, "damping", min_value=0.0)

    w_inv_jt: Matrix = [[j[r][c] / w_diag[c] for r in range(3)] for c in range(n)]
    gram_w = mat_mul(j, w_inv_jt)
    lam2 = lam * lam
    for i in range(3):
        gram_w[i][i] += lam2
    gram_inv = invert_3x3(gram_w)
    return mat_mul(w_inv_jt, gram_inv)


def nullspace_projector(j_pinv: Sequence[Sequence[object]], j_mat: Sequence[Sequence[object]]) -> Matrix:
    """Compute N = I_n - J^{#,W,lambda} J."""
    jp = mat_validate(j_pinv, "J_pinv")
    j = mat_validate(j_mat, "J")
    n = len(jp)
    if len(jp[0]) != len(j) or len(j[0]) != n:
        raise ValueError("Incompatible shapes for nullspace projector")
    prod = mat_mul(jp, j)
    return [[(1.0 if r == c else 0.0) - prod[r][c] for c in range(n)] for r in range(n)]


@dataclass(frozen=True)
class IKVelocityResult:
    """Single-step whole-body velocity decomposition and orthogonality diagnostics."""

    xi_primary: tuple[float, ...]
    xi_null: tuple[float, ...]
    xi_total: tuple[float, ...]
    j_pinv: Matrix
    primary_residual: Vec3
    nullspace_leakage: Vec3
    total_residual: Vec3


def whole_body_ik_step_velocity(
    j_mat: Sequence[Sequence[object]],
    x_dot_des: Sequence[object],
    weights: Sequence[object],
    damping: object,
    xi_0: Sequence[object],
) -> IKVelocityResult:
    """Compute xi = J^{#,W,lam} x_dot_des + (I - J^{#,W,lam} J) xi_0 and diagnostics."""
    j = mat_validate(j_mat, "J")
    n = len(j[0])
    xd = require_vector(x_dot_des, 3, "x_dot_des")
    x0 = require_vector(xi_0, n, "xi_0")

    j_pinv = weighted_dls_pseudoinverse(j, weights, damping)
    proj = nullspace_projector(j_pinv, j)
    xi_primary = mat_vec(j_pinv, xd)
    xi_null = mat_vec(proj, x0)
    xi_total = tuple(xi_primary[i] + xi_null[i] for i in range(n))

    j_prim = mat_vec(j, xi_primary)
    j_null = mat_vec(j, xi_null)
    j_tot = mat_vec(j, xi_total)
    primary_residual = (j_prim[0] - xd[0], j_prim[1] - xd[1], j_prim[2] - xd[2])
    total_residual = (j_tot[0] - xd[0], j_tot[1] - xd[1], j_tot[2] - xd[2])

    return IKVelocityResult(
        xi_primary=xi_primary,
        xi_null=xi_null,
        xi_total=xi_total,
        j_pinv=j_pinv,
        primary_residual=primary_residual,
        nullspace_leakage=(j_null[0], j_null[1], j_null[2]),
        total_residual=total_residual,
    )


def joint_limit_centering_potential(
    model: PlanarMobileManipulator,
    q_a: Sequence[object],
    *,
    preferred_q_a: Sequence[object] | None = None,
) -> float:
    """Normalized quadratic potential H_lim(q_a) = -1/(2*n_a) * sum(((q_i - q_pref_i) / span_i)^2)."""
    qa = require_vector(q_a, 3, "q_a")
    q_pref = model.q_a_mid if preferred_q_a is None else require_vector(preferred_q_a, 3, "preferred_q_a")
    total = 0.0
    for i in range(3):
        span = model.q_a_max[i] - model.q_a_min[i]
        norm_dev = (qa[i] - q_pref[i]) / span
        total += norm_dev * norm_dev
    return -total / 6.0


def joint_limit_centering_gradient(
    model: PlanarMobileManipulator,
    q_a: Sequence[object],
    *,
    preferred_q_a: Sequence[object] | None = None,
) -> Vec3:
    """Exact gradient dH_lim / dq_a for gradient-ascent centering."""
    qa = require_vector(q_a, 3, "q_a")
    q_pref = model.q_a_mid if preferred_q_a is None else require_vector(preferred_q_a, 3, "preferred_q_a")
    grads = []
    for i in range(3):
        span = model.q_a_max[i] - model.q_a_min[i]
        grads.append(-(qa[i] - q_pref[i]) / (3.0 * span * span))
    return (grads[0], grads[1], grads[2])


def joint_limit_margin_min(model: PlanarMobileManipulator, q_a: Sequence[object]) -> float:
    """Minimum normalized margin to joint limits across the 3 arm joints (0.5 at midpoint)."""
    qa = require_vector(q_a, 3, "q_a")
    margins = []
    for i in range(3):
        span = model.q_a_max[i] - model.q_a_min[i]
        dist = min(qa[i] - model.q_a_min[i], model.q_a_max[i] - qa[i])
        margins.append(dist / span)
    return min(margins)


def damping_attenuation_factor(damping: object, *, lambda_ref: float = 0.10) -> float:
    """Attenuate secondary gain near singularities: 1 / (1 + (lambda / lambda_ref)^2)."""
    lam = require_finite_number(damping, "damping", min_value=0.0)
    l_ref = require_finite_number(lambda_ref, "lambda_ref", strict_min=0.0)
    ratio = lam / l_ref
    return 1.0 / (1.0 + ratio * ratio)


def build_secondary_velocity(
    k0: object,
    grad_q_a: Sequence[object],
    damping: object,
    *,
    attenuate_by_damping: bool = True,
    lambda_ref: float = 0.10,
    base_xi_0: Sequence[object] = (0.0, 0.0, 0.0),
) -> Vec6:
    """Build secondary velocity xi_0 = k0_eff * [base_xi_0, grad_q_a]."""
    gain = require_finite_number(k0, "k0", min_value=0.0)
    g_arm = require_vector(grad_q_a, 3, "grad_q_a")
    g_base = require_vector(base_xi_0, 3, "base_xi_0")
    scale = damping_attenuation_factor(damping, lambda_ref=lambda_ref) if attenuate_by_damping else 1.0
    eff = gain * scale
    return (
        eff * g_base[0],
        eff * g_base[1],
        eff * g_base[2],
        eff * g_arm[0],
        eff * g_arm[1],
        eff * g_arm[2],
    )
