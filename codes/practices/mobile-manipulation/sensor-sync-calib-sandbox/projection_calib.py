"""Pure-stdlib SE(3) chaining, Brown-Conrady projection, AX=XB checks, and SO(3) guards.

Aligns with:
  - docs/foundations/perception/3.sensor-projection.md
      * Column-vector SE(3) chaining and analytical inverse (Eq. eq:proj-se3-transform)
      * REP-103 FLU <-> RDF optical rotation
      * Pinhole & Brown-Conrady distortion (Eq. eq:proj-pinhole, eq:proj-brown-conrady)
      * Yaw / translation pixel sensitivity scaling (Eq. eq:proj-yaw-sensitivity)
      * AX = XB hand-eye consistency & observability (Eq. eq:proj-hand-eye)
  - docs/foundations/perception/4.online-calibration-diagnosis.md
      * SO(3) Lie algebra geodesic step & cumulative guards (Eq. eq:calib-param-guard)
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Dict, List, Optional, Sequence, Tuple

from clock_sync import is_finite_real

Vec3 = Tuple[float, float, float]
Mat3 = Tuple[Vec3, Vec3, Vec3]
Vec4 = Tuple[float, float, float, float]
Mat4 = Tuple[Vec4, Vec4, Vec4, Vec4]


@dataclass(frozen=True)
class CameraIntrinsics:
    """Pinhole camera intrinsics with optional Brown-Conrady distortion coefficients."""

    fx: float
    fy: float
    cx: float
    cy: float
    width: int
    height: int
    skew: float = 0.0
    k1: float = 0.0
    k2: float = 0.0
    k3: float = 0.0
    p1: float = 0.0
    p2: float = 0.0
    z_min: float = 1e-6

    def __post_init__(self) -> None:
        for name in ("fx", "fy", "cx", "cy", "skew", "k1", "k2", "k3", "p1", "p2", "z_min"):
            if not is_finite_real(getattr(self, name)):
                raise ValueError(f"CameraIntrinsics.{name} must be finite and not bool.")
        if self.fx <= 0.0 or self.fy <= 0.0 or self.z_min <= 0.0:
            raise ValueError("fx, fy, and z_min must be strictly positive.")
        if not (isinstance(self.width, int) and not isinstance(self.width, bool) and self.width > 0):
            raise ValueError("width must be a positive integer.")
        if not (isinstance(self.height, int) and not isinstance(self.height, bool) and self.height > 0):
            raise ValueError("height must be a positive integer.")

    def fov_deg(self) -> Tuple[float, float]:
        """Horizontal and vertical pinhole FOV derived from focal lengths and image size."""
        hfov = math.degrees(2.0 * math.atan(self.width / (2.0 * self.fx)))
        vfov = math.degrees(2.0 * math.atan(self.height / (2.0 * self.fy)))
        return hfov, vfov


@dataclass(frozen=True)
class RadialMonotonicityReport:
    """Closed-form monotonicity audit for f(r) = r * (1 + k1*r^2 + k2*r^4 + k3*r^6)."""

    r_max_checked: float
    min_derivative: float
    monotonic: bool
    fold_back_radius: Optional[float]


@dataclass(frozen=True)
class ProjectionResult:
    """Result of projecting a 3D optical-frame point through pinhole + Brown-Conrady."""

    accepted: bool
    reason: str
    depth_z_c: float
    x_n: Optional[float]
    y_n: Optional[float]
    x_d: Optional[float]
    y_d: Optional[float]
    u: Optional[float]
    v: Optional[float]
    radial_r: Optional[float]
    radial_derivative_min: Optional[float]
    fold_back_detected: bool
    in_fov: bool


@dataclass(frozen=True)
class HandEyeCheckResult:
    """Consistency and translation-observability audit for eye-in-hand AX = XB pairs."""

    pair_count: int
    max_abs_matrix_err: float
    max_rot_err_deg: float
    max_trans_err_m: float
    max_angle_diff_deg: float
    min_normal_eigenvalue: float
    condition_number: Optional[float]
    observable: bool


@dataclass(frozen=True)
class DepthPerturbationRow:
    """Summary row for multi-depth extrinsic perturbation diagnostics."""

    depth_m: float
    yaw_metric_mean_cm: float
    yaw_px_mean: float
    ty_px_mean: float
    no_distortion_px_max: float
    analytic_yaw_metric_cm: float
    analytic_yaw_px: float
    analytic_ty_px: float


@dataclass(frozen=True)
class GuardLimits:
    """Maximum permissible SO(3) geodesic rotation and Euclidean translation steps."""

    max_step_rot_deg: float = 0.60
    max_step_trans_m: float = 0.02
    max_cum_rot_deg: float = 2.50
    max_cum_trans_m: float = 0.05


@dataclass(frozen=True)
class GuardEvaluation:
    """Result of evaluating candidate extrinsics against previous and anchor poses."""

    guard_ok: bool
    step_rot_ok: bool
    step_trans_ok: bool
    cum_rot_ok: bool
    cum_trans_ok: bool
    step_rot_deg: float
    step_trans_m: float
    cum_rot_deg: float
    cum_trans_m: float
    step_rot_vec_rad: Vec3
    cum_rot_vec_rad: Vec3
    violated_rules: Tuple[str, ...]


# ---------------------------------------------------------------------------
# Basic 3D linear algebra & SO(3) / SE(3)
# ---------------------------------------------------------------------------


def vec3_norm(v: Vec3) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def vec3_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vec3_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vec3_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def mat3_identity() -> Mat3:
    return (
        (1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0),
        (0.0, 0.0, 1.0),
    )


def mat3_transpose(R: Mat3) -> Mat3:
    return (
        (R[0][0], R[1][0], R[2][0]),
        (R[0][1], R[1][1], R[2][1]),
        (R[0][2], R[1][2], R[2][2]),
    )


def mat3_mul(A: Mat3, B: Mat3) -> Mat3:
    return tuple(
        tuple(sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3))  # type: ignore[misc]
        for i in range(3)
    )  # type: ignore[return-value]


def mat3_vec(R: Mat3, v: Vec3) -> Vec3:
    return (
        R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
        R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
        R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
    )


def mat3_det(R: Mat3) -> float:
    return (
        R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1])
        - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0])
        + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0])
    )


def mat3_frobenius_diff(A: Mat3, B: Mat3) -> float:
    return math.sqrt(sum((A[i][j] - B[i][j]) ** 2 for i in range(3) for j in range(3)))


def is_valid_so3(R: Mat3, tol: float = 1e-8) -> bool:
    for row in R:
        for val in row:
            if not is_finite_real(val):
                return False
    ortho_err = mat3_frobenius_diff(mat3_mul(mat3_transpose(R), R), mat3_identity())
    return ortho_err <= tol and abs(mat3_det(R) - 1.0) <= tol


def rot_x(rad: float) -> Mat3:
    c, s = math.cos(rad), math.sin(rad)
    return ((1.0, 0.0, 0.0), (0.0, c, -s), (0.0, s, c))


def rot_y(rad: float) -> Mat3:
    c, s = math.cos(rad), math.sin(rad)
    return ((c, 0.0, s), (0.0, 1.0, 0.0), (-s, 0.0, c))


def rot_z(rad: float) -> Mat3:
    c, s = math.cos(rad), math.sin(rad)
    return ((c, -s, 0.0), (s, c, 0.0), (0.0, 0.0, 1.0))


def rep103_optical_to_base() -> Mat3:
    """Constant rotation mapping REP-103 optical (RDF) vectors to forward base_link (FLU)."""
    return (
        (0.0, 0.0, 1.0),
        (-1.0, 0.0, 0.0),
        (0.0, -1.0, 0.0),
    )


def rep103_base_to_optical() -> Mat3:
    """Constant rotation mapping forward base_link (FLU) vectors to optical (RDF)."""
    return mat3_transpose(rep103_optical_to_base())


def make_se3(R: Mat3, t: Vec3) -> Mat4:
    """Construct a validated 4x4 homogeneous rigid-body transform [R t; 0 1]."""
    if not is_valid_so3(R):
        raise ValueError("Rotation matrix is not a valid SO(3) element.")
    if not all(is_finite_real(x) for x in t):
        raise ValueError("Translation vector entries must be finite and not bool.")
    return (
        (float(R[0][0]), float(R[0][1]), float(R[0][2]), float(t[0])),
        (float(R[1][0]), float(R[1][1]), float(R[1][2]), float(t[1])),
        (float(R[2][0]), float(R[2][1]), float(R[2][2]), float(t[2])),
        (0.0, 0.0, 0.0, 1.0),
    )


def se3_rotation(T: Mat4) -> Mat3:
    return (
        (T[0][0], T[0][1], T[0][2]),
        (T[1][0], T[1][1], T[1][2]),
        (T[2][0], T[2][1], T[2][2]),
    )


def se3_translation(T: Mat4) -> Vec3:
    return (T[0][3], T[1][3], T[2][3])


def inv_se3(T: Mat4) -> Mat4:
    """Exact analytical inverse [R^T, -R^T * t; 0, 1] (never naive -t)."""
    R = se3_rotation(T)
    t = se3_translation(T)
    Rt = mat3_transpose(R)
    neg_Rt_t = mat3_vec(Rt, t)
    return make_se3(Rt, (-neg_Rt_t[0], -neg_Rt_t[1], -neg_Rt_t[2]))


def se3_mul(A: Mat4, B: Mat4) -> Mat4:
    """Column-vector rigid transform composition A @ B."""
    return tuple(
        tuple(sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4))  # type: ignore[misc]
        for i in range(4)
    )  # type: ignore[return-value]


def transform_point(T_ba: Mat4, p_a: Vec3) -> Vec3:
    """Transform column vector p_a expressed in frame {A} to frame {B}."""
    R = se3_rotation(T_ba)
    t = se3_translation(T_ba)
    return vec3_add(mat3_vec(R, p_a), t)


# ---------------------------------------------------------------------------
# SO(3) Lie algebra exp / log & geodesic angle
# ---------------------------------------------------------------------------


def so3_exp(omega: Vec3) -> Mat3:
    """Rodrigues exponential map exp([omega]_x) : R^3 -> SO(3)."""
    if not all(is_finite_real(x) for x in omega):
        raise ValueError("Rotation vector entries must be finite and not bool.")
    theta = vec3_norm(omega)
    if theta < 1e-8:
        a = 1.0 - theta * theta / 6.0
        b = 0.5 - theta * theta / 24.0
    else:
        a = math.sin(theta) / theta
        b = (1.0 - math.cos(theta)) / (theta * theta)
    wx, wy, wz = omega
    K = (
        (0.0, -wz, wy),
        (wz, 0.0, -wx),
        (-wy, wx, 0.0),
    )
    K2 = mat3_mul(K, K)
    I = mat3_identity()
    return tuple(
        tuple(I[i][j] + a * K[i][j] + b * K2[i][j] for j in range(3))  # type: ignore[misc]
        for i in range(3)
    )  # type: ignore[return-value]


def so3_log(R: Mat3) -> Vec3:
    """Stable matrix logarithm Log(R)^vee : SO(3) -> R^3 handling 0 and pi singularities."""
    if not is_valid_so3(R):
        raise ValueError("Input matrix to so3_log is not a valid SO(3) matrix.")

    trace = R[0][0] + R[1][1] + R[2][2]
    cos_theta = max(-1.0, min(1.0, 0.5 * (trace - 1.0)))
    theta = math.acos(cos_theta)

    vee = (R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1])

    # Near identity: use first-order Taylor limit theta / (2*sin(theta)) -> 0.5.
    if theta < 1e-6:
        scale = 0.5 + (theta * theta) / 12.0
        return (scale * vee[0], scale * vee[1], scale * vee[2])

    # Away from pi: standard closed-form formula.
    if theta < math.pi - 1e-4:
        scale = theta / (2.0 * math.sin(theta))
        return (scale * vee[0], scale * vee[1], scale * vee[2])

    # Near pi: extract unit axis from the largest diagonal component of (R + I) / 2.
    diag = (
        max(0.0, 0.5 * (R[0][0] + 1.0)),
        max(0.0, 0.5 * (R[1][1] + 1.0)),
        max(0.0, 0.5 * (R[2][2] + 1.0)),
    )
    if diag[0] >= diag[1] and diag[0] >= diag[2]:
        kx = math.sqrt(diag[0])
        ky = 0.25 * (R[0][1] + R[1][0]) / kx
        kz = 0.25 * (R[0][2] + R[2][0]) / kx
        axis = (kx, ky, kz)
    elif diag[1] >= diag[2]:
        ky = math.sqrt(diag[1])
        kx = 0.25 * (R[0][1] + R[1][0]) / ky
        kz = 0.25 * (R[1][2] + R[2][1]) / ky
        axis = (kx, ky, kz)
    else:
        kz = math.sqrt(diag[2])
        kx = 0.25 * (R[0][2] + R[2][0]) / kz
        ky = 0.25 * (R[1][2] + R[2][1]) / kz
        axis = (kx, ky, kz)
    norm = vec3_norm(axis)
    if norm == 0.0:
        return (theta, 0.0, 0.0)
    ux, uy, uz = axis[0] / norm, axis[1] / norm, axis[2] / norm
    # Disambiguate sign against skew-symmetric part when not exactly pi.
    dot_vee = ux * vee[0] + uy * vee[1] + uz * vee[2]
    if dot_vee < 0.0:
        ux, uy, uz = -ux, -uy, -uz
    return (theta * ux, theta * uy, theta * uz)


def so3_geodesic_angle_rad(R1: Mat3, R2: Mat3) -> float:
    """Minimum geodesic rotation angle ||Log(R1^T R2)^vee||_2 in [0, pi]."""
    return vec3_norm(so3_log(mat3_mul(mat3_transpose(R1), R2)))


# ---------------------------------------------------------------------------
# Radial distortion monotonicity & forward projection
# ---------------------------------------------------------------------------


def _radial_deriv_in_u(u: float, k1: float, k2: float, k3: float) -> float:
    """Derivative f'(r) expressed in u = r^2 for f(r) = r*(1 + k1*r^2 + k2*r^4 + k3*r^6)."""
    return 1.0 + 3.0 * k1 * u + 5.0 * k2 * u * u + 7.0 * k3 * u * u * u


def check_radial_monotonicity(
    r_max: float,
    k1: float = 0.0,
    k2: float = 0.0,
    k3: float = 0.0,
) -> RadialMonotonicityReport:
    """Analytically check whether radial polynomial f(r) stays strictly increasing on [0, r_max].

    Since g(u) = f'(sqrt(u)) = 1 + 3*k1*u + 5*k2*u^2 + 7*k3*u^3 is cubic in u = r^2,
    its critical points are exact roots of the quadratic g'(u) = 3*k1 + 10*k2*u + 21*k3*u^2 = 0.
    """
    if not is_finite_real(r_max) or float(r_max) < 0.0:
        raise ValueError("r_max must be finite and non-negative.")
    u_max = float(r_max) * float(r_max)
    candidates: List[float] = [0.0, u_max]

    a = 21.0 * k3
    b = 10.0 * k2
    c = 3.0 * k1
    if abs(a) > 1e-18:
        disc = b * b - 4.0 * a * c
        if disc >= 0.0:
            sq = math.sqrt(disc)
            for root in ((-b - sq) / (2.0 * a), (-b + sq) / (2.0 * a)):
                if 0.0 < root < u_max:
                    candidates.append(root)
    elif abs(b) > 1e-18:
        root = -c / b
        if 0.0 < root < u_max:
            candidates.append(root)

    candidates.sort()
    vals = [_radial_deriv_in_u(u, k1, k2, k3) for u in candidates]
    min_deriv = min(vals)

    if min_deriv > 0.0:
        return RadialMonotonicityReport(
            r_max_checked=float(r_max),
            min_derivative=min_deriv,
            monotonic=True,
            fold_back_radius=None,
        )

    # Locate the earliest crossing from g(u) > 0 to g(u) <= 0 via bracket + bisection.
    fold_u: Optional[float] = None
    for i in range(len(candidates) - 1):
        u_lo, u_hi = candidates[i], candidates[i + 1]
        g_lo, g_hi = vals[i], vals[i + 1]
        if g_lo > 0.0 and g_hi <= 0.0:
            lo, hi = u_lo, u_hi
            for _ in range(80):
                mid = 0.5 * (lo + hi)
                if _radial_deriv_in_u(mid, k1, k2, k3) > 0.0:
                    lo = mid
                else:
                    hi = mid
            fold_u = hi
            break
    if fold_u is None:
        # Degenerate check at endpoints.
        for u_pt, g_pt in zip(candidates, vals):
            if g_pt <= 0.0:
                fold_u = u_pt
                break

    return RadialMonotonicityReport(
        r_max_checked=float(r_max),
        min_derivative=min_deriv,
        monotonic=False,
        fold_back_radius=math.sqrt(fold_u) if fold_u is not None else None,
    )


def project_point(
    p_cam: Vec3,
    cam: CameraIntrinsics,
    *,
    apply_distortion: bool = True,
    check_fov: bool = True,
    check_monotonicity: bool = True,
) -> ProjectionResult:
    """Project a point in camera optical frame (RDF) onto pixel coordinates."""
    if not all(is_finite_real(x) for x in p_cam):
        return ProjectionResult(False, "non_finite_point", math.nan, None, None, None, None, None, None, None, None, False, False)

    x_c, y_c, z_c = float(p_cam[0]), float(p_cam[1]), float(p_cam[2])
    if z_c <= 0.0:
        return ProjectionResult(False, "behind_or_on_camera_plane", z_c, None, None, None, None, None, None, None, None, False, False)
    if z_c <= cam.z_min:
        return ProjectionResult(False, "below_min_depth", z_c, None, None, None, None, None, None, None, None, False, False)

    x_n = x_c / z_c
    y_n = y_c / z_c
    r2 = x_n * x_n + y_n * y_n
    r = math.sqrt(r2)

    fold_back = False
    min_deriv: Optional[float] = None
    if apply_distortion:
        if check_monotonicity:
            mono = check_radial_monotonicity(r, cam.k1, cam.k2, cam.k3)
            min_deriv = mono.min_derivative
            fold_back = not mono.monotonic
        r4 = r2 * r2
        r6 = r4 * r2
        rad = 1.0 + cam.k1 * r2 + cam.k2 * r4 + cam.k3 * r6
        x_d = x_n * rad + 2.0 * cam.p1 * x_n * y_n + cam.p2 * (r2 + 2.0 * x_n * x_n)
        y_d = y_n * rad + cam.p1 * (r2 + 2.0 * y_n * y_n) + 2.0 * cam.p2 * x_n * y_n
    else:
        x_d, y_d = x_n, y_n
        min_deriv = 1.0

    u = cam.fx * x_d + cam.skew * y_d + cam.cx
    v = cam.fy * y_d + cam.cy
    in_fov = (0.0 <= u < float(cam.width)) and (0.0 <= v < float(cam.height))

    if fold_back:
        return ProjectionResult(False, "radial_distortion_fold_back", z_c, x_n, y_n, x_d, y_d, u, v, r, min_deriv, True, in_fov)
    if check_fov and not in_fov:
        return ProjectionResult(False, "out_of_fov", z_c, x_n, y_n, x_d, y_d, u, v, r, min_deriv, False, False)
    return ProjectionResult(True, "ok", z_c, x_n, y_n, x_d, y_d, u, v, r, min_deriv, False, in_fov)


# ---------------------------------------------------------------------------
# Hand-eye AX = XB consistency & observability
# ---------------------------------------------------------------------------


def _sym3_min_max_eigenvalues(M: List[List[float]], max_sweeps: int = 40) -> Tuple[float, float]:
    """Compute eigenvalues of a real symmetric 3x3 matrix via classical Jacobi rotations."""
    A = [[float(M[i][j]) for j in range(3)] for i in range(3)]
    for _ in range(max_sweeps):
        # Find largest off-diagonal entry.
        p, q = 0, 1
        max_off = abs(A[0][1])
        if abs(A[0][2]) > max_off:
            p, q, max_off = 0, 2, abs(A[0][2])
        if abs(A[1][2]) > max_off:
            p, q, max_off = 1, 2, abs(A[1][2])
        if max_off < 1e-15:
            break
        diff = A[q][q] - A[p][p]
        if abs(diff) < 1e-15:
            phi = math.pi / 4.0
        else:
            phi = 0.5 * math.atan2(2.0 * A[p][q], diff)
        c, s = math.cos(phi), math.sin(phi)
        app, aqq, apq = A[p][p], A[q][q], A[p][q]
        A[p][p] = c * c * app - 2.0 * s * c * apq + s * s * aqq
        A[q][q] = s * s * app + 2.0 * s * c * apq + c * c * aqq
        A[p][q] = 0.0
        A[q][p] = 0.0
        r = 3 - p - q
        arp, arq = A[r][p], A[r][q]
        A[r][p] = A[p][r] = c * arp - s * arq
        A[r][q] = A[q][r] = s * arp + c * arq
    eigs = [A[0][0], A[1][1], A[2][2]]
    return min(eigs), max(eigs)


def verify_hand_eye_axxb(
    X_ec: Mat4,
    motion_pairs: Sequence[Tuple[Mat4, Mat4]],
    *,
    obs_eig_tol: float = 1e-4,
) -> HandEyeCheckResult:
    """Verify A_k * X = X * B_k consistency and normal-matrix observability (Eq. eq:proj-hand-eye).

    Each tuple in motion_pairs is (A_k, B_k), where for eye-in-hand calibration:
    A_k = inv(T_BE_j) @ T_BE_i and B_k = T_CT_j @ inv(T_CT_i).
    """
    if not motion_pairs:
        raise ValueError("motion_pairs must be non-empty.")

    R_x = se3_rotation(X_ec)
    t_x = se3_translation(X_ec)

    max_mat_err = 0.0
    max_rot_err_deg = 0.0
    max_trans_err_m = 0.0
    max_angle_diff_deg = 0.0
    normal = [[0.0, 0.0, 0.0] for _ in range(3)]

    for A_k, B_k in motion_pairs:
        AX = se3_mul(A_k, X_ec)
        XB = se3_mul(X_ec, B_k)
        pair_mat_err = max(abs(AX[i][j] - XB[i][j]) for i in range(4) for j in range(4))
        max_mat_err = max(max_mat_err, pair_mat_err)

        R_a, t_a = se3_rotation(A_k), se3_translation(A_k)
        R_b, t_b = se3_rotation(B_k), se3_translation(B_k)

        rot_err_deg = math.degrees(so3_geodesic_angle_rad(mat3_mul(R_a, R_x), mat3_mul(R_x, R_b)))
        max_rot_err_deg = max(max_rot_err_deg, rot_err_deg)

        # (R_a - I) t_x vs R_x t_b - t_a
        lhs = vec3_sub(mat3_vec(R_a, t_x), t_x)
        rhs = vec3_sub(mat3_vec(R_x, t_b), t_a)
        max_trans_err_m = max(max_trans_err_m, vec3_norm(vec3_sub(lhs, rhs)))

        ang_a = math.degrees(vec3_norm(so3_log(R_a)))
        ang_b = math.degrees(vec3_norm(so3_log(R_b)))
        max_angle_diff_deg = max(max_angle_diff_deg, abs(ang_a - ang_b))

        # Accumulate M^T M = sum (R_a - I)^T (R_a - I) for translation observability check.
        D = [
            [R_a[i][j] - (1.0 if i == j else 0.0) for j in range(3)]
            for i in range(3)
        ]
        for i in range(3):
            for j in range(3):
                normal[i][j] += sum(D[k][i] * D[k][j] for k in range(3))

    min_eig, max_eig = _sym3_min_max_eigenvalues(normal)
    cond: Optional[float] = (max_eig / min_eig) if min_eig > 1e-12 else None
    observable = min_eig > obs_eig_tol

    return HandEyeCheckResult(
        pair_count=len(motion_pairs),
        max_abs_matrix_err=max_mat_err,
        max_rot_err_deg=max_rot_err_deg,
        max_trans_err_m=max_trans_err_m,
        max_angle_diff_deg=max_angle_diff_deg,
        min_normal_eigenvalue=min_eig,
        condition_number=cond,
        observable=observable,
    )


# ---------------------------------------------------------------------------
# Multi-depth perturbation diagnostics (mirrors perception chapter 3 §6)
# ---------------------------------------------------------------------------


def run_projection_perturbation_diagnosis(
    *,
    depths_m: Sequence[float] = (2.0, 5.0, 10.0, 20.0, 30.0),
    yaw_err_deg: float = 1.0,
    ty_err_m: float = 0.05,
) -> List[DepthPerturbationRow]:
    """Compare exact SE(3)+distortion projection perturbations with Eq. eq:proj-yaw-sensitivity."""
    cam = CameraIntrinsics(fx=800.0, fy=800.0, cx=640.0, cy=360.0, width=1280, height=720, k1=-0.18, k2=0.03)
    R_base_opt = rep103_optical_to_base()
    t_base_cam: Vec3 = (0.20, 0.00, 0.50)

    T_cam_base_true = inv_se3(make_se3(R_base_opt, t_base_cam))
    T_cam_base_yaw = inv_se3(make_se3(mat3_mul(rot_z(math.radians(yaw_err_deg)), R_base_opt), t_base_cam))
    T_cam_base_ty = inv_se3(make_se3(R_base_opt, (0.20, ty_err_m, 0.50)))

    ys = (-0.6, -0.3, 0.0, 0.3, 0.6)
    zs = (0.1, 0.5, 0.9)
    tan_yaw = math.tan(math.radians(yaw_err_deg))

    rows: List[DepthPerturbationRow] = []
    for d in depths_m:
        yaw_m_list: List[float] = []
        yaw_px_list: List[float] = []
        ty_px_list: List[float] = []
        nodist_px_list: List[float] = []
        for y in ys:
            for z in zs:
                p_b: Vec3 = (d + 0.20, y, z)
                pc_true = transform_point(T_cam_base_true, p_b)
                pc_yaw = transform_point(T_cam_base_yaw, p_b)
                pc_ty = transform_point(T_cam_base_ty, p_b)

                p0 = project_point(pc_true, cam, apply_distortion=True, check_fov=False)
                py = project_point(pc_yaw, cam, apply_distortion=True, check_fov=False)
                pt = project_point(pc_ty, cam, apply_distortion=True, check_fov=False)
                pn = project_point(pc_true, cam, apply_distortion=False, check_fov=False)
                assert p0.u is not None and p0.v is not None
                assert py.u is not None and py.v is not None
                assert pt.u is not None and pt.v is not None
                assert pn.u is not None and pn.v is not None

                yaw_m_list.append(math.hypot(pc_yaw[0] - pc_true[0], pc_yaw[1] - pc_true[1]))
                yaw_px_list.append(math.hypot(py.u - p0.u, py.v - p0.v))
                ty_px_list.append(math.hypot(pt.u - p0.u, pt.v - p0.v))
                nodist_px_list.append(math.hypot(pn.u - p0.u, pn.v - p0.v))

        rows.append(
            DepthPerturbationRow(
                depth_m=float(d),
                yaw_metric_mean_cm=(sum(yaw_m_list) / len(yaw_m_list)) * 100.0,
                yaw_px_mean=sum(yaw_px_list) / len(yaw_px_list),
                ty_px_mean=sum(ty_px_list) / len(ty_px_list),
                no_distortion_px_max=max(nodist_px_list),
                analytic_yaw_metric_cm=d * tan_yaw * 100.0,
                analytic_yaw_px=cam.fx * tan_yaw,
                analytic_ty_px=cam.fx * ty_err_m / d,
            )
        )
    return rows


# ---------------------------------------------------------------------------
# SO(3) Lie algebra parameter guard (mirrors perception chapter 4 §2.3)
# ---------------------------------------------------------------------------


def evaluate_extrinsic_guard(
    T_anchor: Mat4,
    T_prev: Mat4,
    T_cand: Mat4,
    limits: GuardLimits = GuardLimits(),
) -> GuardEvaluation:
    """Evaluate step and cumulative SO(3) geodesic & translation guards (Eq. eq:calib-param-guard)."""
    R_anchor, t_anchor = se3_rotation(T_anchor), se3_translation(T_anchor)
    R_prev, t_prev = se3_rotation(T_prev), se3_translation(T_prev)
    R_cand, t_cand = se3_rotation(T_cand), se3_translation(T_cand)

    step_rot_vec = so3_log(mat3_mul(mat3_transpose(R_prev), R_cand))
    cum_rot_vec = so3_log(mat3_mul(mat3_transpose(R_anchor), R_cand))
    step_rot_deg = math.degrees(vec3_norm(step_rot_vec))
    cum_rot_deg = math.degrees(vec3_norm(cum_rot_vec))
    step_trans_m = vec3_norm(vec3_sub(t_cand, t_prev))
    cum_trans_m = vec3_norm(vec3_sub(t_cand, t_anchor))

    step_rot_ok = step_rot_deg <= limits.max_step_rot_deg
    step_trans_ok = step_trans_m <= limits.max_step_trans_m
    cum_rot_ok = cum_rot_deg <= limits.max_cum_rot_deg
    cum_trans_ok = cum_trans_m <= limits.max_cum_trans_m

    violated: List[str] = []
    if not step_rot_ok:
        violated.append("step_rot_exceeded")
    if not step_trans_ok:
        violated.append("step_trans_exceeded")
    if not cum_rot_ok:
        violated.append("cum_rot_exceeded")
    if not cum_trans_ok:
        violated.append("cum_trans_exceeded")

    return GuardEvaluation(
        guard_ok=(step_rot_ok and step_trans_ok and cum_rot_ok and cum_trans_ok),
        step_rot_ok=step_rot_ok,
        step_trans_ok=step_trans_ok,
        cum_rot_ok=cum_rot_ok,
        cum_trans_ok=cum_trans_ok,
        step_rot_deg=step_rot_deg,
        step_trans_m=step_trans_m,
        cum_rot_deg=cum_rot_deg,
        cum_trans_m=cum_trans_m,
        step_rot_vec_rad=step_rot_vec,
        cum_rot_vec_rad=cum_rot_vec,
        violated_rules=tuple(violated),
    )


def default_hand_eye_demo_pairs() -> Tuple[Mat4, List[Tuple[Mat4, Mat4]], List[Tuple[Mat4, Mat4]]]:
    """Build deterministic full-rank and single-axis degenerate eye-in-hand AX = XB demos."""
    X = make_se3(mat3_mul(rot_z(0.25), rot_x(-0.18)), (0.05, -0.03, 0.12))
    T_BT = make_se3(mat3_mul(rot_y(-0.10), rot_z(0.05)), (1.10, 0.00, 0.25))

    def pair_from_be(T_BE_1: Mat4, T_BE_2: Mat4) -> Tuple[Mat4, Mat4]:
        T_CT_1 = se3_mul(inv_se3(se3_mul(T_BE_1, X)), T_BT)
        T_CT_2 = se3_mul(inv_se3(se3_mul(T_BE_2, X)), T_BT)
        A = se3_mul(inv_se3(T_BE_2), T_BE_1)
        B = se3_mul(T_CT_2, inv_se3(T_CT_1))
        return A, B

    T_BE_1 = make_se3(mat3_mul(rot_z(0.10), rot_y(0.20)), (0.40, 0.10, 0.50))
    T_BE_2 = make_se3(mat3_mul(rot_x(0.45), rot_z(-0.35)), (0.50, -0.15, 0.65))
    T_BE_3 = make_se3(mat3_mul(rot_y(-0.40), rot_x(0.30)), (0.35, 0.22, 0.58))
    full_rank_pairs = [pair_from_be(T_BE_1, T_BE_2), pair_from_be(T_BE_2, T_BE_3)]

    # Single-axis pure yaw excitation leaves z-translation unobservable.
    T_yaw_1 = make_se3(rot_z(0.00), (0.40, 0.00, 0.50))
    T_yaw_2 = make_se3(rot_z(0.55), (0.40, 0.00, 0.50))
    degenerate_pairs = [pair_from_be(T_yaw_1, T_yaw_2)]
    return X, full_rank_pairs, degenerate_pairs
