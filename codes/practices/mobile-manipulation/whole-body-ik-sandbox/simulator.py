"""Deterministic closed-loop whole-body IK simulator and four comparative experiments.

Zero third-party dependencies: Python 3 standard library only.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path
from typing import Any, Sequence

from kinematics import (
    PlanarMobileManipulator,
    Vec3,
    Vec6,
    adaptive_damping,
    arm_world_jacobian,
    build_secondary_velocity,
    condition_number,
    dls_singular_gain,
    forward_kinematics,
    joint_limit_centering_gradient,
    joint_limit_centering_potential,
    joint_limit_margin_min,
    omni_constraint_matrix,
    pose_error_norms,
    require_finite_number,
    require_strict_int,
    require_vector,
    task_pose_error,
    vec_norm,
    whole_body_ik_step_velocity,
    whole_body_jacobian,
    wrap_angle,
    yoshikawa_manipulability,
)


def scale_velocity_uniform(xi: Sequence[object], xi_max: Sequence[object]) -> tuple[tuple[float, ...], bool, float]:
    """Uniformly scale velocity vector so max(|xi[i]| / xi_max[i]) <= 1, preserving direction."""
    if len(xi) != len(xi_max):
        raise ValueError(f"xi length ({len(xi)}) must match xi_max length ({len(xi_max)})")
    v = require_vector(xi, len(xi), "xi")
    limits = require_vector(xi_max, len(xi_max), "xi_max")
    for i, lim in enumerate(limits):
        require_finite_number(lim, f"xi_max[{i}]", strict_min=0.0)
    ratio = max(abs(v[i]) / limits[i] for i in range(len(v)))
    if ratio > 1.0:
        return tuple(val / ratio for val in v), True, ratio
    return v, False, ratio


@dataclass(frozen=True)
class SimConfig:
    """Configuration for a single closed-loop resolved-rate IK rollout."""

    dt_s: float = 0.02
    steps: int = 200
    kp_pos: float = 3.0
    kp_ori: float = 3.0
    weights: Vec6 = (2.0, 2.0, 3.0, 1.0, 1.0, 1.0)
    base_enabled: bool = True
    use_adaptive_damping: bool = True
    fixed_damping: float = 0.02
    lambda_max: float = 0.25
    sigma_threshold: float = 0.08
    lambda_min: float = 0.0
    k0_nullspace: float = 0.0
    attenuate_nullspace_by_damping: bool = True
    lambda_ref_attenuation: float = 0.10
    preferred_q_a: Vec3 | None = None
    char_length_m: float = 1.0
    pos_tol_m: float = 0.005
    ori_tol_rad: float = 0.01

    def __post_init__(self) -> None:
        object.__setattr__(self, "dt_s", require_finite_number(self.dt_s, "dt_s", strict_min=0.0))
        object.__setattr__(self, "steps", require_strict_int(self.steps, "steps", min_value=1))
        object.__setattr__(self, "kp_pos", require_finite_number(self.kp_pos, "kp_pos", min_value=0.0))
        object.__setattr__(self, "kp_ori", require_finite_number(self.kp_ori, "kp_ori", min_value=0.0))
        w = require_vector(self.weights, 6, "weights")
        for i, wv in enumerate(w):
            require_finite_number(wv, f"weights[{i}]", strict_min=0.0)
        object.__setattr__(self, "weights", w)
        if not isinstance(self.base_enabled, bool):
            raise ValueError("base_enabled must be bool")
        if not isinstance(self.use_adaptive_damping, bool):
            raise ValueError("use_adaptive_damping must be bool")
        if not isinstance(self.attenuate_nullspace_by_damping, bool):
            raise ValueError("attenuate_nullspace_by_damping must be bool")
        object.__setattr__(self, "fixed_damping", require_finite_number(self.fixed_damping, "fixed_damping", min_value=0.0))
        object.__setattr__(self, "lambda_max", require_finite_number(self.lambda_max, "lambda_max", min_value=0.0))
        object.__setattr__(
            self, "sigma_threshold", require_finite_number(self.sigma_threshold, "sigma_threshold", strict_min=0.0)
        )
        object.__setattr__(self, "lambda_min", require_finite_number(self.lambda_min, "lambda_min", min_value=0.0))
        object.__setattr__(self, "k0_nullspace", require_finite_number(self.k0_nullspace, "k0_nullspace", min_value=0.0))
        object.__setattr__(
            self,
            "lambda_ref_attenuation",
            require_finite_number(self.lambda_ref_attenuation, "lambda_ref_attenuation", strict_min=0.0),
        )
        if self.preferred_q_a is not None:
            object.__setattr__(self, "preferred_q_a", require_vector(self.preferred_q_a, 3, "preferred_q_a"))
        object.__setattr__(
            self, "char_length_m", require_finite_number(self.char_length_m, "char_length_m", strict_min=0.0)
        )
        object.__setattr__(self, "pos_tol_m", require_finite_number(self.pos_tol_m, "pos_tol_m", strict_min=0.0))
        object.__setattr__(self, "ori_tol_rad", require_finite_number(self.ori_tol_rad, "ori_tol_rad", strict_min=0.0))


@dataclass(frozen=True)
class TraceRecord:
    """Single-tick record exported to UTF-8 JSONL."""

    experiment: str
    variant: str
    step: int
    t_s: float
    q: Vec6
    x_ee: Vec3
    x_des: Vec3
    pos_err_m: float
    ori_err_rad: float
    xi_cmd: Vec6
    raw_sat_ratio: float
    saturated: bool
    damping: float
    w_raw: float
    w_scaled: float
    sigma_min_raw: float
    cond_raw: float
    nullspace_leak_norm: float
    h_limit: float
    limit_margin_min: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "cond_raw": None if not math.isfinite(self.cond_raw) else round(self.cond_raw, 6),
            "damping": round(self.damping, 6),
            "experiment": self.experiment,
            "h_limit": round(self.h_limit, 8),
            "limit_margin_min": round(self.limit_margin_min, 6),
            "nullspace_leak_norm": self.nullspace_leak_norm,
            "ori_err_rad": round(self.ori_err_rad, 6),
            "pos_err_m": round(self.pos_err_m, 6),
            "q": [round(val, 6) for val in self.q],
            "raw_sat_ratio": round(self.raw_sat_ratio, 6),
            "saturated": self.saturated,
            "sigma_min_raw": round(self.sigma_min_raw, 8),
            "step": self.step,
            "t_s": round(self.t_s, 4),
            "variant": self.variant,
            "w_raw": round(self.w_raw, 8),
            "w_scaled": round(self.w_scaled, 8),
            "x_des": [round(val, 6) for val in self.x_des],
            "x_ee": [round(val, 6) for val in self.x_ee],
            "xi_cmd": [round(val, 6) for val in self.xi_cmd],
        }


@dataclass(frozen=True)
class RolloutResult:
    """Summary and per-step trace of one closed-loop rollout."""

    experiment: str
    variant: str
    base_enabled: bool
    converged: bool
    converge_step: int | None
    initial_q: Vec6
    final_q: Vec6
    initial_pos_err_m: float
    final_pos_err_m: float
    initial_ori_err_rad: float
    final_ori_err_rad: float
    initial_w_raw: float
    final_w_raw: float
    min_w_raw: float
    final_w_scaled: float
    initial_sigma_min_raw: float
    final_sigma_min_raw: float
    min_sigma_min_raw: float
    initial_h_limit: float
    final_h_limit: float
    initial_limit_margin_min: float
    final_limit_margin_min: float
    max_raw_sat_ratio: float
    peak_raw_xi_norm: float
    peak_cmd_xi_norm: float
    peak_gain_ratio: float
    max_nullspace_leak_norm: float
    saturation_steps: int
    total_steps: int
    base_travel_m: float
    final_damping: float
    max_damping: float
    trace: tuple[TraceRecord, ...]

    def to_summary_dict(self) -> dict[str, Any]:
        return {
            "base_enabled": self.base_enabled,
            "base_travel_m": round(self.base_travel_m, 6),
            "converge_step": self.converge_step,
            "converged": self.converged,
            "final_damping": round(self.final_damping, 6),
            "final_h_limit": round(self.final_h_limit, 8),
            "final_limit_margin_min": round(self.final_limit_margin_min, 6),
            "final_ori_err_rad": round(self.final_ori_err_rad, 6),
            "final_pos_err_m": round(self.final_pos_err_m, 6),
            "final_q": [round(val, 6) for val in self.final_q],
            "final_sigma_min_raw": round(self.final_sigma_min_raw, 8),
            "final_w_raw": round(self.final_w_raw, 8),
            "final_w_scaled": round(self.final_w_scaled, 8),
            "initial_h_limit": round(self.initial_h_limit, 8),
            "initial_limit_margin_min": round(self.initial_limit_margin_min, 6),
            "initial_ori_err_rad": round(self.initial_ori_err_rad, 6),
            "initial_pos_err_m": round(self.initial_pos_err_m, 6),
            "initial_sigma_min_raw": round(self.initial_sigma_min_raw, 8),
            "initial_w_raw": round(self.initial_w_raw, 8),
            "max_damping": round(self.max_damping, 6),
            "max_nullspace_leak_norm": self.max_nullspace_leak_norm,
            "max_raw_sat_ratio": round(self.max_raw_sat_ratio, 6),
            "min_sigma_min_raw": round(self.min_sigma_min_raw, 8),
            "min_w_raw": round(self.min_w_raw, 8),
            "peak_cmd_xi_norm": round(self.peak_cmd_xi_norm, 6),
            "peak_gain_ratio": round(self.peak_gain_ratio, 6),
            "peak_raw_xi_norm": round(self.peak_raw_xi_norm, 6),
            "saturation_steps": self.saturation_steps,
            "total_steps": self.total_steps,
            "variant": self.variant,
        }


def simulate_ik_rollout(
    model: PlanarMobileManipulator,
    q_init: Sequence[object],
    x_des: Sequence[object],
    cfg: SimConfig,
    *,
    experiment: str,
    variant: str,
) -> RolloutResult:
    """Run a deterministic closed-loop resolved-rate IK rollout (fail-closed on non-finite input)."""
    q_list = list(require_vector(q_init, 6, "q_init"))
    xd = require_vector(x_des, 3, "x_des")
    q_initial: Vec6 = (q_list[0], q_list[1], q_list[2], q_list[3], q_list[4], q_list[5])

    for i in range(3):
        if q_list[3 + i] < model.q_a_min[i] or q_list[3 + i] > model.q_a_max[i]:
            raise ValueError(
                f"q_init[{3 + i}]={q_list[3 + i]} outside arm limits "
                f"[{model.q_a_min[i]}, {model.q_a_max[i]}]"
            )

    def _inspect(q_cur: Sequence[float]) -> tuple[Vec3, list[list[float]], float, float, Vec3]:
        x_cur = forward_kinematics(model, q_cur)
        j_active = whole_body_jacobian(model, q_cur) if cfg.base_enabled else arm_world_jacobian(model, q_cur)
        w_raw, sig_raw = yoshikawa_manipulability(j_active, char_length_m=None)
        w_scaled, _ = yoshikawa_manipulability(j_active, char_length_m=cfg.char_length_m)
        return x_cur, j_active, w_raw, w_scaled, sig_raw

    x0, _, w0_raw, _, sig0_raw = _inspect(q_list)
    pos0, ori0 = pose_error_norms(task_pose_error(xd, x0))
    h0 = joint_limit_centering_potential(model, q_list[3:6], preferred_q_a=cfg.preferred_q_a)
    m0 = joint_limit_margin_min(model, q_list[3:6])

    trace: list[TraceRecord] = []
    converge_step: int | None = None
    min_w_raw = w0_raw
    min_sigma_raw = sig0_raw[2]
    max_raw_sat_ratio = 0.0
    peak_raw_xi_norm = 0.0
    peak_cmd_xi_norm = 0.0
    peak_gain_ratio = 0.0
    max_leak = 0.0
    sat_steps = 0
    base_travel_m = 0.0
    max_damping = 0.0
    last_damping = 0.0

    for step in range(cfg.steps):
        q_cur: Vec6 = (q_list[0], q_list[1], q_list[2], q_list[3], q_list[4], q_list[5])
        x_cur, j_active, w_raw, w_scaled, sig_raw = _inspect(q_cur)
        err = task_pose_error(xd, x_cur)
        pos_err, ori_err = pose_error_norms(err)
        x_dot_des: Vec3 = (cfg.kp_pos * err[0], cfg.kp_pos * err[1], cfg.kp_ori * err[2])

        lam = (
            adaptive_damping(
                sig_raw[2],
                lambda_max=cfg.lambda_max,
                sigma_threshold=cfg.sigma_threshold,
                lambda_min=cfg.lambda_min,
            )
            if cfg.use_adaptive_damping
            else cfg.fixed_damping
        )
        last_damping = lam
        max_damping = max(max_damping, lam)

        grad_qa = joint_limit_centering_gradient(model, q_cur[3:6], preferred_q_a=cfg.preferred_q_a)
        xi_0_full = build_secondary_velocity(
            cfg.k0_nullspace,
            grad_qa,
            lam,
            attenuate_by_damping=cfg.attenuate_nullspace_by_damping,
            lambda_ref=cfg.lambda_ref_attenuation,
        )

        if cfg.base_enabled:
            active_weights: tuple[float, ...] = cfg.weights
            active_xi0: tuple[float, ...] = xi_0_full
            active_limits: tuple[float, ...] = model.xi_max
        else:
            active_weights = cfg.weights[3:6]
            active_xi0 = xi_0_full[3:6]
            active_limits = model.xi_max[3:6]

        vel_res = whole_body_ik_step_velocity(j_active, x_dot_des, active_weights, lam, active_xi0)
        leak_norm = vec_norm(vel_res.nullspace_leakage)
        max_leak = max(max_leak, leak_norm)

        raw_prim_norm = vec_norm(vel_res.xi_primary)
        xd_norm = vec_norm(x_dot_des)
        if xd_norm > 1e-12:
            peak_gain_ratio = max(peak_gain_ratio, raw_prim_norm / xd_norm)
        peak_raw_xi_norm = max(peak_raw_xi_norm, vec_norm(vel_res.xi_total))

        xi_scaled_active, saturated, sat_ratio = scale_velocity_uniform(vel_res.xi_total, active_limits)
        max_raw_sat_ratio = max(max_raw_sat_ratio, sat_ratio)
        if saturated:
            sat_steps += 1
        peak_cmd_xi_norm = max(peak_cmd_xi_norm, vec_norm(xi_scaled_active))

        if cfg.base_enabled:
            xi_cmd: Vec6 = (
                xi_scaled_active[0],
                xi_scaled_active[1],
                xi_scaled_active[2],
                xi_scaled_active[3],
                xi_scaled_active[4],
                xi_scaled_active[5],
            )
        else:
            xi_cmd = (0.0, 0.0, 0.0, xi_scaled_active[0], xi_scaled_active[1], xi_scaled_active[2])

        h_cur = joint_limit_centering_potential(model, q_cur[3:6], preferred_q_a=cfg.preferred_q_a)
        m_cur = joint_limit_margin_min(model, q_cur[3:6])
        min_w_raw = min(min_w_raw, w_raw)
        min_sigma_raw = min(min_sigma_raw, sig_raw[2])

        trace.append(
            TraceRecord(
                experiment=experiment,
                variant=variant,
                step=step,
                t_s=step * cfg.dt_s,
                q=q_cur,
                x_ee=x_cur,
                x_des=xd,
                pos_err_m=pos_err,
                ori_err_rad=ori_err,
                xi_cmd=xi_cmd,
                raw_sat_ratio=sat_ratio,
                saturated=saturated,
                damping=lam,
                w_raw=w_raw,
                w_scaled=w_scaled,
                sigma_min_raw=sig_raw[2],
                cond_raw=condition_number(sig_raw),
                nullspace_leak_norm=leak_norm,
                h_limit=h_cur,
                limit_margin_min=m_cur,
            )
        )

        if converge_step is None and pos_err <= cfg.pos_tol_m and ori_err <= cfg.ori_tol_rad:
            converge_step = step

        # Integrate base via S_omni(theta_b) @ nu_b and arm with hard limit clamping.
        s_omni = omni_constraint_matrix(q_list[2])
        dx_b = (s_omni[0][0] * xi_cmd[0] + s_omni[0][1] * xi_cmd[1]) * cfg.dt_s
        dy_b = (s_omni[1][0] * xi_cmd[0] + s_omni[1][1] * xi_cmd[1]) * cfg.dt_s
        dth_b = xi_cmd[2] * cfg.dt_s
        q_list[0] = require_finite_number(q_list[0] + dx_b, "q_next[0]")
        q_list[1] = require_finite_number(q_list[1] + dy_b, "q_next[1]")
        q_list[2] = wrap_angle(q_list[2] + dth_b)
        base_travel_m += math.hypot(dx_b, dy_b)

        for i in range(3):
            next_qa = require_finite_number(q_list[3 + i] + xi_cmd[3 + i] * cfg.dt_s, f"q_next[{3 + i}]")
            q_list[3 + i] = max(model.q_a_min[i], min(model.q_a_max[i], next_qa))

    q_final: Vec6 = (q_list[0], q_list[1], q_list[2], q_list[3], q_list[4], q_list[5])
    x_fin, _, w_fin_raw, w_fin_scaled, sig_fin_raw = _inspect(q_final)
    pos_fin, ori_fin = pose_error_norms(task_pose_error(xd, x_fin))
    h_fin = joint_limit_centering_potential(model, q_final[3:6], preferred_q_a=cfg.preferred_q_a)
    m_fin = joint_limit_margin_min(model, q_final[3:6])
    converged = pos_fin <= cfg.pos_tol_m and ori_fin <= cfg.ori_tol_rad

    return RolloutResult(
        experiment=experiment,
        variant=variant,
        base_enabled=cfg.base_enabled,
        converged=converged,
        converge_step=converge_step,
        initial_q=q_initial,
        final_q=q_final,
        initial_pos_err_m=pos0,
        final_pos_err_m=pos_fin,
        initial_ori_err_rad=ori0,
        final_ori_err_rad=ori_fin,
        initial_w_raw=w0_raw,
        final_w_raw=w_fin_raw,
        min_w_raw=min_w_raw,
        final_w_scaled=w_fin_scaled,
        initial_sigma_min_raw=sig0_raw[2],
        final_sigma_min_raw=sig_fin_raw[2],
        min_sigma_min_raw=min_sigma_raw,
        initial_h_limit=h0,
        final_h_limit=h_fin,
        initial_limit_margin_min=m0,
        final_limit_margin_min=m_fin,
        max_raw_sat_ratio=max_raw_sat_ratio,
        peak_raw_xi_norm=peak_raw_xi_norm,
        peak_cmd_xi_norm=peak_cmd_xi_norm,
        peak_gain_ratio=peak_gain_ratio,
        max_nullspace_leak_norm=max_leak,
        saturation_steps=sat_steps,
        total_steps=cfg.steps,
        base_travel_m=base_travel_m,
        final_damping=last_damping,
        max_damping=max_damping,
        trace=tuple(trace),
    )


def default_model() -> PlanarMobileManipulator:
    return PlanarMobileManipulator()


def run_fixed_base_fail(model: PlanarMobileManipulator | None = None) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Target beyond fixed-base reach (1.10 m from arm mount at x=0.20 m)."""
    mdl = default_model() if model is None else model
    q0: Vec6 = (0.0, 0.0, 0.0, 0.35, -0.70, 0.35)
    x_des: Vec3 = (1.95, 0.35, 0.20)
    cfg = SimConfig(
        dt_s=0.02,
        steps=220,
        kp_pos=3.0,
        kp_ori=3.0,
        base_enabled=False,
        use_adaptive_damping=True,
        lambda_max=0.20,
        sigma_threshold=0.08,
        k0_nullspace=0.0,
    )
    res = simulate_ik_rollout(mdl, q0, x_des, cfg, experiment="fixed_base_fail", variant="fixed_base")
    mount_dist = math.hypot(x_des[0] - mdl.mount_xy[0], x_des[1] - mdl.mount_xy[1])
    payload = {
        "description": "Fixed base (nu_b = 0) attempting a target beyond arm maximum reach",
        "max_arm_reach_m": round(mdl.max_arm_reach_m, 4),
        "target_dist_from_arm_mount_m": round(mount_dist, 4),
        "target_pose": list(x_des),
        "summary": res.to_summary_dict(),
    }
    return payload, list(res.trace)


def run_coordinated_reach(model: PlanarMobileManipulator | None = None) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Same initial state and unreachable fixed-base target, now solved with 6-DoF whole-body IK."""
    mdl = default_model() if model is None else model
    q0: Vec6 = (0.0, 0.0, 0.0, 0.35, -0.70, 0.35)
    x_des: Vec3 = (1.95, 0.35, 0.20)
    cfg = SimConfig(
        dt_s=0.02,
        steps=220,
        kp_pos=3.0,
        kp_ori=3.0,
        weights=(1.5, 1.5, 2.5, 1.0, 1.0, 1.0),
        base_enabled=True,
        use_adaptive_damping=True,
        lambda_max=0.20,
        sigma_threshold=0.08,
        k0_nullspace=1.2,
        preferred_q_a=(0.0, -0.9, 0.9),
    )
    res = simulate_ik_rollout(mdl, q0, x_des, cfg, experiment="coordinated_reach", variant="whole_body_6dof")
    payload = {
        "description": "6-DoF omnidirectional base + 3-link arm coordinated reach to the identical target",
        "max_arm_reach_m": round(mdl.max_arm_reach_m, 4),
        "target_pose": list(x_des),
        "summary": res.to_summary_dict(),
    }
    return payload, list(res.trace)


def run_joint_limit_nullspace(
    model: PlanarMobileManipulator | None = None,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Compare stationary-pose nullspace self-motion: off, exact lambda=0, and damped lambda=0.15."""
    mdl = default_model() if model is None else model
    q0: Vec6 = (0.0, 0.0, 0.0, 1.85, 1.95, -1.75)
    x_des = forward_kinematics(mdl, q0)

    common = dict(
        dt_s=0.02,
        steps=180,
        kp_pos=4.0,
        kp_ori=4.0,
        weights=(1.0, 1.0, 1.5, 1.0, 1.0, 1.0),
        base_enabled=True,
        use_adaptive_damping=False,
    )
    runs = [
        (
            "no_nullspace",
            SimConfig(**common, fixed_damping=0.0, k0_nullspace=0.0, attenuate_nullspace_by_damping=False),
        ),
        (
            "nullspace_exact_lambda0",
            SimConfig(**common, fixed_damping=0.0, k0_nullspace=4.0, attenuate_nullspace_by_damping=False),
        ),
        (
            "nullspace_damped_015",
            SimConfig(**common, fixed_damping=0.15, k0_nullspace=4.0, attenuate_nullspace_by_damping=False),
        ),
    ]
    summaries: dict[str, Any] = {}
    traces: list[TraceRecord] = []
    for variant, cfg in runs:
        res = simulate_ik_rollout(mdl, q0, x_des, cfg, experiment="joint_limit_nullspace", variant=variant)
        summaries[variant] = res.to_summary_dict()
        traces.extend(res.trace)

    # Also evaluate exact one-step velocity leakage under a non-zero secondary gradient.
    j0 = whole_body_jacobian(mdl, q0)
    grad0 = joint_limit_centering_gradient(mdl, q0[3:6])
    xi0 = build_secondary_velocity(4.0, grad0, 0.0, attenuate_by_damping=False)
    step_exact = whole_body_ik_step_velocity(j0, (0.0, 0.0, 0.0), (1.0, 1.0, 1.5, 1.0, 1.0, 1.0), 0.0, xi0)
    step_damped = whole_body_ik_step_velocity(j0, (0.0, 0.0, 0.0), (1.0, 1.0, 1.5, 1.0, 1.0, 1.0), 0.15, xi0)
    step_damped_atten = whole_body_ik_step_velocity(
        j0,
        (0.0, 0.0, 0.0),
        (1.0, 1.0, 1.5, 1.0, 1.0, 1.0),
        0.15,
        build_secondary_velocity(4.0, grad0, 0.15, attenuate_by_damping=True, lambda_ref=0.10),
    )

    payload = {
        "description": "Nullspace self-motion from a pose near arm joint limits toward midpoint comfort posture",
        "initial_q": list(q0),
        "held_target_pose": [round(val, 6) for val in x_des],
        "one_step_orthogonality": {
            "damped_015_attenuated_leak_norm": round(vec_norm(step_damped_atten.nullspace_leakage), 8),
            "damped_015_leak_norm": round(vec_norm(step_damped.nullspace_leakage), 8),
            "lambda_0_leak_norm": vec_norm(step_exact.nullspace_leakage),
        },
        "variants": summaries,
    }
    return payload, traces


def run_singularity_damping(
    model: PlanarMobileManipulator | None = None,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Fixed-base near-collinear singularity: compare tiny damping vs fixed DLS vs adaptive damping."""
    mdl = default_model() if model is None else model
    q0: Vec6 = (0.0, 0.0, 0.0, 0.0, 0.005, -0.005)
    x0 = forward_kinematics(mdl, q0)
    # Ask for a small inward + lateral + rotational correction near the outstretched boundary.
    x_des: Vec3 = (x0[0] - 0.18, x0[1] + 0.08, x0[2] + 0.25)

    runs = [
        (
            "tiny_damping_1e4",
            SimConfig(
                dt_s=0.02,
                steps=120,
                kp_pos=3.0,
                kp_ori=3.0,
                base_enabled=False,
                use_adaptive_damping=False,
                fixed_damping=1e-4,
            ),
        ),
        (
            "fixed_damping_010",
            SimConfig(
                dt_s=0.02,
                steps=120,
                kp_pos=3.0,
                kp_ori=3.0,
                base_enabled=False,
                use_adaptive_damping=False,
                fixed_damping=0.10,
            ),
        ),
        (
            "adaptive_damping",
            SimConfig(
                dt_s=0.02,
                steps=120,
                kp_pos=3.0,
                kp_ori=3.0,
                base_enabled=False,
                use_adaptive_damping=True,
                lambda_max=0.25,
                sigma_threshold=0.08,
                lambda_min=0.0,
            ),
        ),
    ]

    summaries: dict[str, Any] = {}
    traces: list[TraceRecord] = []
    for variant, cfg in runs:
        res = simulate_ik_rollout(mdl, q0, x_des, cfg, experiment="singularity_damping", variant=variant)
        summaries[variant] = res.to_summary_dict()
        traces.extend(res.trace)

    # Analytical exact collinear singularity check (q_a = 0,0,0 -> sigma_min = 0, w = 0).
    q_collinear: Vec6 = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    j_collinear = arm_world_jacobian(mdl, q_collinear)
    w_col, sig_col = yoshikawa_manipulability(j_collinear)

    payload = {
        "description": "Near-collinear outstretched arm comparing tiny damping, fixed DLS, and adaptive damping",
        "exact_collinear_check": {
            "sigma_values": [round(val, 10) for val in sig_col],
            "w_raw": w_col,
        },
        "initial_q": list(q0),
        "target_pose": [round(val, 6) for val in x_des],
        "theoretical_gain_bounds": {
            "fixed_damping_010_max_gain": round(1.0 / (2.0 * 0.10), 4),
            "peak_at_sigma_eq_lambda_010": round(dls_singular_gain(0.10, 0.10), 4),
            "tiny_damping_1e4_max_gain": round(1.0 / (2.0 * 1e-4), 4),
        },
        "variants": summaries,
    }
    return payload, traces


def write_trace_jsonl(records: Sequence[TraceRecord], output_path: Path | str) -> int:
    """Write trace records to UTF-8 JSONL with sorted keys and strict non-NaN encoding."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        json.dumps(rec.to_dict(), ensure_ascii=False, sort_keys=True, allow_nan=False)
        for rec in records
    ]
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
    return len(lines)
