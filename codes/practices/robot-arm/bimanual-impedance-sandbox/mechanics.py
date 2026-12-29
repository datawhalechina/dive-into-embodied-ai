"""Rigid-body box geometry, grasp matrix, weighted pseudoinverse, and contact model.

NOTE: Default geometry, inertia, friction, and force-limit values are idealized
example parameters (not calibrated from any specific physical robot or gripper).
The default 0.4 m cube with r_L = (-0.2, 0, 0) m and r_R = (+0.2, 0, 0) m matches
Chapter 15 Exercise 1 of the VLA foundations guide.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Sequence

from linalg import (
    Mat,
    Vec,
    diag,
    dot,
    eye,
    inv,
    mat_mul,
    mat_sub,
    mat_vec,
    norm2,
    skew,
    transpose,
    vec_scale,
    vec_sub,
    zeros_mat,
)

GRAVITY_MPS2 = 9.81


@dataclass(frozen=True)
class BimanualParams:
    """Idealized 6-DoF rigid box and dual-arm contact parameters (example values)."""

    # Box dimensions (m) and mass (kg)
    size_xyz: tuple[float, float, float] = (0.4, 0.4, 0.4)
    mass_kg: float = 2.0
    gravity_mps2: float = GRAVITY_MPS2

    # Grasp point offsets expressed in object frame {O} (m)
    r_left: tuple[float, float, float] = (-0.2, 0.0, 0.0)
    r_right: tuple[float, float, float] = (0.2, 0.0, 0.0)

    # Grasp-to-object rotations R_{Oi}; identity aligns {L}/{R} with {O}
    rot_ol: tuple[tuple[float, float, float], ...] = (
        (1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0),
        (0.0, 0.0, 1.0),
    )
    rot_or: tuple[tuple[float, float, float], ...] = (
        (1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0),
        (0.0, 0.0, 1.0),
    )

    # Inward contact normals expressed in grasp frame {i} (unit vectors pointing INTO the box)
    normal_left: tuple[float, float, float] = (1.0, 0.0, 0.0)
    normal_right: tuple[float, float, float] = (-1.0, 0.0, 0.0)

    # Contact friction & safety bounds (idealized example parameters)
    mu_static: float = 0.50
    mu_kinetic_ratio: float = 0.85
    f_int_max_n: float = 60.0
    max_slip_m: float = 0.030

    # Characteristic length for dimensionless weighting W; defaults to half box x-length
    char_length_m: float = field(default=0.2)

    @property
    def inertia_diag(self) -> tuple[float, float, float]:
        """Diagonal inertia tensor of a uniform cuboid about its CoM (kg*m^2)."""
        lx, ly, lz = self.size_xyz
        c = self.mass_kg / 12.0
        return (
            c * (ly * ly + lz * lz),
            c * (lx * lx + lz * lz),
            c * (lx * lx + ly * ly),
        )

    @property
    def inertia_mat(self) -> Mat:
        return diag(self.inertia_diag)

    @property
    def mu_kinetic(self) -> float:
        return self.mu_static * self.mu_kinetic_ratio


def build_single_grasp_matrix(
    r_i: Sequence[float],
    rot_oi: Sequence[Sequence[float]],
) -> Mat:
    """Build 6x6 grasp sub-matrix G_i mapping [f_i; tau_i] in {i} to [F_O; M_O] in {O}."""
    r_skew_rot = mat_mul(skew(r_i), rot_oi)
    g_i = zeros_mat(6, 6)
    for row in range(3):
        for col in range(3):
            g_i[row][col] = float(rot_oi[row][col])
            g_i[row + 3][col] = r_skew_rot[row][col]
            g_i[row + 3][col + 3] = float(rot_oi[row][col])
    return g_i


def build_grasp_matrix(
    r_left: Sequence[float],
    r_right: Sequence[float],
    rot_ol: Sequence[Sequence[float]] | None = None,
    rot_or: Sequence[Sequence[float]] | None = None,
) -> Mat:
    """Build 6x12 dual-arm grasp matrix G = [G_L, G_R]."""
    id3 = eye(3)
    gl = build_single_grasp_matrix(r_left, id3 if rot_ol is None else rot_ol)
    gr = build_single_grasp_matrix(r_right, id3 if rot_or is None else rot_or)
    return [gl[row] + gr[row] for row in range(6)]


def build_weight_matrix(char_length: float | None = None) -> Mat:
    """Build 12x12 SPD metric matrix W.

    If ``char_length`` is None, returns unweighted I_12 (unit-dependent baseline).
    Otherwise returns diag(1,1,1, 1/l_c^2,1/l_c^2,1/l_c^2, 1,1,1, 1/l_c^2,1/l_c^2,1/l_c^2),
    making f_c^T W f_c dimensionally homogeneous in [N^2] and unit-scaling invariant.
    """
    if char_length is None:
        return eye(12)
    if char_length <= 0.0 or not math.isfinite(char_length):
        raise ValueError("char_length must be a positive finite scalar")
    inv_lc2 = 1.0 / (char_length * char_length)
    return diag([
        1.0, 1.0, 1.0, inv_lc2, inv_lc2, inv_lc2,
        1.0, 1.0, 1.0, inv_lc2, inv_lc2, inv_lc2,
    ])


def weighted_right_pseudoinverse(g: Sequence[Sequence[float]], w: Sequence[Sequence[float]]) -> Mat:
    """Compute G_W^+ = W^{-1} G^T (G W^{-1} G^T)^{-1} (12x6)."""
    w_inv = inv(w)
    gt = transpose(g)
    w_inv_gt = mat_mul(w_inv, gt)
    inner = mat_mul(g, w_inv_gt)
    inner_inv = inv(inner)
    return mat_mul(w_inv_gt, inner_inv)


def nullspace_projector(g: Sequence[Sequence[float]], g_pinv: Sequence[Sequence[float]]) -> Mat:
    """Compute internal-force nullspace projector N = I_12 - G_W^+ G (12x12)."""
    return mat_sub(eye(12), mat_mul(g_pinv, g))


def build_internal_squeeze_eta(
    squeeze_force_n: float,
    normal_left: Sequence[float] = (1.0, 0.0, 0.0),
    normal_right: Sequence[float] = (-1.0, 0.0, 0.0),
) -> Vec:
    """Construct a 12D inward-squeeze reference wrench eta = [f_L; 0; f_R; 0]."""
    return [
        normal_left[0] * squeeze_force_n,
        normal_left[1] * squeeze_force_n,
        normal_left[2] * squeeze_force_n,
        0.0,
        0.0,
        0.0,
        normal_right[0] * squeeze_force_n,
        normal_right[1] * squeeze_force_n,
        normal_right[2] * squeeze_force_n,
        0.0,
        0.0,
        0.0,
    ]


def decompose_wrench(
    w_obj_des: Sequence[float],
    eta: Sequence[float],
    g: Sequence[Sequence[float]],
    g_pinv: Sequence[Sequence[float]],
) -> tuple[Vec, Vec, Vec]:
    """Decompose commanded 12D grasp wrench into motion and nullspace internal parts."""
    f_motion = mat_vec(g_pinv, w_obj_des)
    proj = nullspace_projector(g, g_pinv)
    f_int = mat_vec(proj, eta)
    f_total = [m + i for m, i in zip(f_motion, f_int)]
    return f_total, f_motion, f_int


def power_conservation_error(
    g: Sequence[Sequence[float]],
    f_c: Sequence[float],
    v_obj: Sequence[float],
) -> float:
    """Return |f_c^T (G^T V_O) - (G f_c)^T V_O| verifying static/kinematic duality."""
    v_contacts = mat_vec(transpose(g), v_obj)
    w_obj = mat_vec(g, f_c)
    p_contacts = dot(f_c, v_contacts)
    p_obj = dot(w_obj, v_obj)
    return abs(p_contacts - p_obj)


@dataclass(frozen=True)
class ContactCheck:
    """Per-arm unilateral normal contact and Coulomb friction cone evaluation."""

    normal_force_n: float
    tangential_force_n: float
    friction_util: float
    separated: bool
    friction_violated: bool
    applied_wrench: list[float]
    tangential_vec: list[float]
    tangential_deficit_vec: list[float]


def evaluate_contact(
    wrench_i: Sequence[float],
    inward_normal: Sequence[float],
    mu_static: float,
    mu_kinetic: float,
    was_slipping: bool = False,
) -> ContactCheck:
    """Evaluate unilateral normal constraint and translational Coulomb friction cone.

    - Unilateral constraint: f_n = f · n_inward >= 0 (flat pad cannot pull).
      If f_n <= 0, the contact separates and transmits zero force/torque.
    - Coulomb friction cone: ||f_t||_2 <= mu_static * f_n (onset).
      Once slipping, tangential force is clamped to mu_kinetic * f_n along f_t;
      re-sticks when ||f_t||_2 <= mu_kinetic * f_n and slip velocity decays to 0.
    """
    n_norm = norm2(inward_normal)
    if n_norm < 1e-12:
        raise ValueError("inward_normal must be non-zero")
    n_hat = vec_scale(inward_normal, 1.0 / n_norm)

    f_vec = [float(wrench_i[0]), float(wrench_i[1]), float(wrench_i[2])]
    tau_vec = [float(wrench_i[3]), float(wrench_i[4]), float(wrench_i[5])]

    f_n = dot(f_vec, n_hat)
    f_t_vec = vec_sub(f_vec, vec_scale(n_hat, f_n))
    f_t = norm2(f_t_vec)

    if f_n <= 0.0:
        return ContactCheck(
            normal_force_n=f_n,
            tangential_force_n=f_t,
            friction_util=math.inf if f_t > 0.0 else 0.0,
            separated=True,
            friction_violated=f_t > 1e-12,
            applied_wrench=[0.0] * 6,
            tangential_vec=f_t_vec,
            tangential_deficit_vec=f_t_vec,
        )

    limit_static = mu_static * f_n
    limit_kinetic = mu_kinetic * f_n
    util = f_t / max(limit_static, 1e-12)
    slip_now = (f_t > limit_static + 1e-12) or (was_slipping and f_t > limit_kinetic + 1e-12)

    if slip_now:
        scale = limit_kinetic / max(f_t, 1e-12)
        f_t_applied = vec_scale(f_t_vec, scale)
        f_applied = [f_n * n_hat[k] + f_t_applied[k] for k in range(3)]
        deficit = vec_sub(f_t_vec, f_t_applied)
        return ContactCheck(
            normal_force_n=f_n,
            tangential_force_n=f_t,
            friction_util=util,
            separated=False,
            friction_violated=True,
            applied_wrench=f_applied + tau_vec,
            tangential_vec=f_t_vec,
            tangential_deficit_vec=deficit,
        )

    return ContactCheck(
        normal_force_n=f_n,
        tangential_force_n=f_t,
        friction_util=util,
        separated=False,
        friction_violated=False,
        applied_wrench=f_vec + tau_vec,
        tangential_vec=f_t_vec,
        tangential_deficit_vec=[0.0, 0.0, 0.0],
    )
