"""Bimanual control modes: rigid baseline, unprotected impedance, protected impedance."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

from linalg import (
    Vec,
    cross,
    dot,
    mat_mul,
    mat_vec,
    norm2,
    so3_log,
    transpose,
    vec_add,
    vec_scale,
    vec_sub,
)
from mechanics import (
    BimanualParams,
    build_grasp_matrix,
    build_internal_squeeze_eta,
    build_weight_matrix,
    nullspace_projector,
    weighted_right_pseudoinverse,
)

ControlMode = Literal["rigid_independent", "impedance_unprotected", "impedance_protected"]


@dataclass(frozen=True)
class ControllerConfig:
    """Idealized gain and safety-clamp parameters (example values, not hardware-tuned)."""

    mode: ControlMode = "impedance_protected"

    # Rigid independent end-effector PD gains (used in rigid_independent mode)
    k_rigid_pos: float = 80000.0
    d_rigid_pos: float = 400.0
    k_rigid_rot: float = 400.0
    d_rigid_rot: float = 20.0

    # Object-space compliant impedance gains (used in impedance_* modes)
    k_obj_pos: float = 400.0
    d_obj_pos: float = 60.0
    k_obj_rot: float = 18.0
    d_obj_rot: float = 3.0

    # Desired inward normal grip force (N)
    f_grip_des_n: float = 35.0

    # Optional anti-slip adaptive squeeze rescue (impedance_protected only)
    adaptive_squeeze: bool = False
    util_trigger: float = 0.85
    squeeze_safety_factor: float = 1.25
    mu_estimate: float = 0.50
    squeeze_rate_limit_nps: float = 500.0


@dataclass(frozen=True)
class ControlOutput:
    """12D wrench command plus diagnostic decomposition."""

    f_cmd_12: Vec
    f_motion_12: Vec
    f_int_12: Vec
    w_obj_des: Vec
    clamp_alpha: float
    clamped: bool
    adaptive_active: bool
    f_grip_state_n: float


class BimanualController:
    """Stateful controller supporting three comparison modes."""

    def __init__(self, params: BimanualParams, config: ControllerConfig) -> None:
        self.params = params
        self.config = config
        self.g = build_grasp_matrix(
            params.r_left,
            params.r_right,
            params.rot_ol,
            params.rot_or,
        )
        self.w = build_weight_matrix(params.char_length_m)
        self.g_pinv = weighted_right_pseudoinverse(self.g, self.w)
        self.proj = nullspace_projector(self.g, self.g_pinv)
        self.f_grip_state_n = config.f_grip_des_n

    def reset(self) -> None:
        self.f_grip_state_n = self.config.f_grip_des_n

    def compute(
        self,
        pos_w: Sequence[float],
        rot_wo: Sequence[Sequence[float]],
        vel_w: Sequence[float],
        omega_o: Sequence[float],
        pos_des_w: Sequence[float],
        rot_des_wo: Sequence[Sequence[float]],
        vel_des_w: Sequence[float],
        acc_des_w: Sequence[float],
        omega_des_o: Sequence[float],
        alpha_des_o: Sequence[float],
        bias_right_o: Sequence[float],
        dt: float,
    ) -> ControlOutput:
        """Compute left/right grasp wrenches [f_L; tau_L; f_R; tau_R] expressed in {i}."""
        p = self.params
        c = self.config
        rot_ow = transpose(rot_wo)

        if c.mode == "rigid_independent":
            return self._compute_rigid(
                pos_w, rot_wo, rot_ow, vel_w, omega_o,
                pos_des_w, rot_des_wo, vel_des_w, acc_des_w, omega_des_o, alpha_des_o,
                bias_right_o,
            )

        # Object-space pose error (position in {O}, orientation via SO(3) log error in {O}).
        # Rigid arm calibration bias appears as a 0.5 * bias offset in mean object pose estimate.
        pos_err_w = vec_sub(pos_des_w, vec_add(pos_w, mat_vec(rot_wo, vec_scale(bias_right_o, 0.5))))
        pos_err_o = mat_vec(rot_ow, pos_err_w)
        vel_err_o = mat_vec(rot_ow, vec_sub(vel_des_w, vel_w))

        rot_err_mat = mat_mul(rot_ow, rot_des_wo)
        rot_err_o = so3_log(rot_err_mat)
        omega_err_o = vec_sub(omega_des_o, omega_o)

        # Feedforward gravity + inertial wrench expressed in {O}
        g_w = [0.0, 0.0, -p.gravity_mps2]
        f_ff_w = vec_scale(vec_sub(acc_des_w, g_w), p.mass_kg)
        f_ff_o = mat_vec(rot_ow, f_ff_w)

        inertia = p.inertia_mat
        m_ff_o = vec_add(
            mat_vec(inertia, alpha_des_o),
            cross(omega_o, mat_vec(inertia, omega_o)),
        )

        f_obj_des = [
            c.k_obj_pos * pos_err_o[k] + c.d_obj_pos * vel_err_o[k] + f_ff_o[k]
            for k in range(3)
        ]
        m_obj_des = [
            c.k_obj_rot * rot_err_o[k] + c.d_obj_rot * omega_err_o[k] + m_ff_o[k]
            for k in range(3)
        ]
        w_obj_des = f_obj_des + m_obj_des

        f_motion = mat_vec(self.g_pinv, w_obj_des)
        adaptive_active = False

        if c.mode == "impedance_protected" and c.adaptive_squeeze:
            # Estimate required inward normal force from current tangential demand
            # (analogous to local tactile friction-margin rescue loop).
            eta_cur = build_internal_squeeze_eta(self.f_grip_state_n, p.normal_left, p.normal_right)
            f_int_cur = mat_vec(self.proj, eta_cur)
            f_est = [m + i for m, i in zip(f_motion, f_int_cur)]

            max_req = c.f_grip_des_n
            for sl, n_vec in ((slice(0, 3), p.normal_left), (slice(6, 9), p.normal_right)):
                fi = f_est[sl]
                fn = dot(fi, n_vec)
                ft_vec = vec_sub(fi, vec_scale(n_vec, fn))
                ft = norm2(ft_vec)
                util = ft / max(c.mu_estimate * max(fn, 1e-6), 1e-6)
                if fn <= 0.0 or util > c.util_trigger:
                    req = c.squeeze_safety_factor * ft / max(c.mu_estimate, 1e-6)
                    if req > max_req:
                        max_req = req
                        adaptive_active = True

            target_grip = min(max_req, p.f_int_max_n)
            if target_grip > self.f_grip_state_n:
                max_step = c.squeeze_rate_limit_nps * dt
                self.f_grip_state_n = min(target_grip, self.f_grip_state_n + max_step)
                adaptive_active = True

        eta = build_internal_squeeze_eta(self.f_grip_state_n, p.normal_left, p.normal_right)
        f_int_raw = mat_vec(self.proj, eta)

        alpha = 1.0
        clamped = False
        if c.mode == "impedance_protected":
            # Scale ONLY the nullspace vector f_int by alpha in [0, 1] so G (alpha * f_int) == 0
            # remains exact and object motion wrench w_obj_des is completely undisturbed.
            alpha = self._compute_nullspace_clamp_alpha(f_motion, f_int_raw, p.f_int_max_n)
            clamped = alpha < 1.0 - 1e-12

        f_int = vec_scale(f_int_raw, alpha)
        f_cmd = [m + i for m, i in zip(f_motion, f_int)]
        return ControlOutput(
            f_cmd_12=f_cmd,
            f_motion_12=f_motion,
            f_int_12=f_int,
            w_obj_des=w_obj_des,
            clamp_alpha=alpha,
            clamped=clamped,
            adaptive_active=adaptive_active,
            f_grip_state_n=self.f_grip_state_n,
        )

    def _compute_nullspace_clamp_alpha(
        self,
        f_motion: Sequence[float],
        f_int_raw: Sequence[float],
        f_int_max: float,
    ) -> float:
        alpha = 1.0
        p = self.params
        for sl, n_vec in ((slice(0, 3), p.normal_left), (slice(6, 9), p.normal_right)):
            fn_int = dot(f_int_raw[sl], n_vec)
            if fn_int > 1e-12:
                # 1. Pure internal normal squeeze <= f_int_max
                alpha = min(alpha, f_int_max / fn_int)
                # 2. Total per-arm normal force <= f_int_max (without altering w_obj_des)
                fn_mot = dot(f_motion[sl], n_vec)
                if fn_mot + fn_int > f_int_max:
                    rem = max(0.0, f_int_max - fn_mot)
                    alpha = min(alpha, rem / fn_int)
        return max(0.0, min(1.0, alpha))

    def _compute_rigid(
        self,
        pos_w: Sequence[float],
        rot_wo: Sequence[Sequence[float]],
        rot_ow: Sequence[Sequence[float]],
        vel_w: Sequence[float],
        omega_o: Sequence[float],
        pos_des_w: Sequence[float],
        rot_des_wo: Sequence[Sequence[float]],
        vel_des_w: Sequence[float],
        acc_des_w: Sequence[float],
        omega_des_o: Sequence[float],
        alpha_des_o: Sequence[float],
        bias_right_o: Sequence[float],
    ) -> ControlOutput:
        p = self.params
        c = self.config

        # Half gravity + inertial feedforward per arm in {O}
        g_w = [0.0, 0.0, -p.gravity_mps2]
        f_ff_half_o = mat_vec(rot_ow, vec_scale(vec_sub(acc_des_w, g_w), 0.5 * p.mass_kg))
        rot_err_o = so3_log(mat_mul(rot_ow, rot_des_wo))
        omega_err_o = vec_sub(omega_des_o, omega_o)
        m_ff_half_o = vec_scale(
            vec_add(
                mat_vec(p.inertia_mat, alpha_des_o),
                cross(omega_o, mat_vec(p.inertia_mat, omega_o)),
            ),
            0.5,
        )

        # Each arm independently tracks its own target frame with high stiffness.
        # Any calibration bias on the right arm becomes rigid position error inside the closed chain.
        wrenches: list[float] = []
        arm_specs = (
            (p.r_left, [0.0, 0.0, 0.0], p.normal_left),
            (p.r_right, list(bias_right_o), p.normal_right),
        )
        for r_i, bias_i, n_i in arm_specs:
            p_i_w = vec_add(pos_w, mat_vec(rot_wo, r_i))
            p_i_des_w = vec_add(pos_des_w, mat_vec(rot_des_wo, vec_add(r_i, bias_i)))
            v_i_w = vec_add(vel_w, mat_vec(rot_wo, cross(omega_o, r_i)))
            v_i_des_w = vec_add(vel_des_w, mat_vec(rot_des_wo, cross(omega_des_o, r_i)))

            e_pos_o = mat_vec(rot_ow, vec_sub(p_i_des_w, p_i_w))
            e_vel_o = mat_vec(rot_ow, vec_sub(v_i_des_w, v_i_w))

            f_i = [
                c.k_rigid_pos * e_pos_o[k]
                + c.d_rigid_pos * e_vel_o[k]
                + f_ff_half_o[k]
                + c.f_grip_des_n * n_i[k]
                for k in range(3)
            ]
            # Equal share of object orientation torque (plus zero explicit nullspace coordination).
            m_i = [
                0.5 * (c.k_rigid_rot * rot_err_o[k] + c.d_rigid_rot * omega_err_o[k]) + m_ff_half_o[k]
                for k in range(3)
            ]
            wrenches.extend(f_i + m_i)

        w_obj_eff = mat_vec(self.g, wrenches)
        return ControlOutput(
            f_cmd_12=wrenches,
            f_motion_12=wrenches,
            f_int_12=[0.0] * 12,
            w_obj_des=w_obj_eff,
            clamp_alpha=1.0,
            clamped=False,
            adaptive_active=False,
            f_grip_state_n=c.f_grip_des_n,
        )
