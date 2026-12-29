"""Deterministic 500 Hz RK4 rigid-body simulation for bimanual object carrying."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
from pathlib import Path
from typing import Sequence

from controller import BimanualController, ControllerConfig, ControlMode
from linalg import (
    Mat,
    Vec,
    cross,
    dot,
    eye,
    mat_add,
    mat_mul,
    mat_scale,
    mat_vec,
    norm2,
    orthonormalize_so3,
    skew,
    solve,
    transpose,
    vec_add,
    vec_scale,
    vec_sub,
)
from mechanics import BimanualParams, build_grasp_matrix, evaluate_contact


@dataclass(frozen=True)
class DisturbanceEvent:
    """External wrench pulse applied to the carried rigid box."""

    t_start: float
    t_end: float
    force_w: tuple[float, float, float] = (0.0, 0.0, 0.0)
    torque_o: tuple[float, float, float] = (0.0, 0.0, 0.0)


@dataclass(frozen=True)
class BiasEvent:
    """Right (slave) arm kinematic offset bias active during [t_start, t_end)."""

    t_start: float
    t_end: float
    offset_o: tuple[float, float, float] = (0.0, 0.0, 0.0)


@dataclass(frozen=True)
class SimulationConfig:
    """Simulation timing, trajectory, and disturbance configuration."""

    name: str = "nominal"
    dt_s: float = 0.002  # 500 Hz deterministic RK4
    duration_s: float = 2.5
    move_duration_s: float = 1.5
    start_pos_w: tuple[float, float, float] = (0.0, 0.0, 0.50)
    goal_pos_w: tuple[float, float, float] = (0.35, 0.15, 0.70)
    drop_z_margin_m: float = 0.15
    params: BimanualParams = field(default_factory=BimanualParams)
    controller: ControllerConfig = field(default_factory=ControllerConfig)
    disturbances: tuple[DisturbanceEvent, ...] = ()
    biases: tuple[BiasEvent, ...] = ()


@dataclass(frozen=True)
class SimulationResult:
    """Compact numerical summary returned by run_simulation."""

    case: str
    mode: ControlMode
    adaptive_squeeze: bool
    ticks: int
    dropped: bool
    drop_reason: str
    slip_violated: bool
    slip_ticks: int
    max_slip_disp_m: float
    separated: bool
    separated_ticks: int
    overlimit: bool
    overlimit_ticks: int
    clamp_ticks: int
    adaptive_ticks: int
    max_normal_force_n: float
    min_normal_force_n: float
    max_internal_force_n: float
    max_friction_util: float
    max_pos_err_m: float
    final_pos_err_m: float
    max_nullspace_res: float
    trace_rows: int


def min_jerk_sample(
    t: float,
    t_move: float,
    p0: Sequence[float],
    p1: Sequence[float],
) -> tuple[Vec, Vec, Vec]:
    """5th-order minimum-jerk trajectory with zero boundary velocity/acceleration."""
    if t <= 0.0:
        return list(p0), [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
    if t >= t_move or t_move <= 0.0:
        return list(p1), [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
    s = t / t_move
    s2 = s * s
    s3 = s2 * s
    s4 = s3 * s
    s5 = s4 * s
    pos_b = 10.0 * s3 - 15.0 * s4 + 6.0 * s5
    vel_b = (30.0 * s2 - 60.0 * s3 + 30.0 * s4) / t_move
    acc_b = (60.0 * s - 180.0 * s2 + 120.0 * s3) / (t_move * t_move)
    delta = vec_sub(p1, p0)
    return (
        vec_add(p0, vec_scale(delta, pos_b)),
        vec_scale(delta, vel_b),
        vec_scale(delta, acc_b),
    )


def _active_disturbance(t: float, events: Sequence[DisturbanceEvent]) -> tuple[Vec, Vec]:
    f_w = [0.0, 0.0, 0.0]
    m_o = [0.0, 0.0, 0.0]
    for ev in events:
        if ev.t_start <= t < ev.t_end:
            f_w = vec_add(f_w, ev.force_w)
            m_o = vec_add(m_o, ev.torque_o)
    return f_w, m_o


def _active_bias(t: float, events: Sequence[BiasEvent]) -> Vec:
    bias = [0.0, 0.0, 0.0]
    for ev in events:
        if ev.t_start <= t < ev.t_end:
            bias = vec_add(bias, ev.offset_o)
    return bias


def _rk4_rigid_body_step(
    pos_w: Vec,
    rot_wo: Mat,
    vel_w: Vec,
    omega_o: Vec,
    w_applied_o: Sequence[float],
    f_ext_w: Sequence[float],
    m_ext_o: Sequence[float],
    mass: float,
    inertia: Mat,
    gravity_mps2: float,
    dt: float,
) -> tuple[Vec, Mat, Vec, Vec]:
    """Integrate 6-DoF Newton-Euler rigid body equations with RK4 (wrench held over dt)."""
    f_app_o = w_applied_o[0:3]
    m_app_o = w_applied_o[3:6]
    g_w = [0.0, 0.0, -gravity_mps2]
    m_total_o = vec_add(m_app_o, m_ext_o)

    def deriv(r: Mat, v: Vec, w: Vec) -> tuple[Vec, Mat, Vec, Vec]:
        dpos = v
        drot = mat_mul(r, skew(w))
        f_net_w = vec_add(mat_vec(r, f_app_o), vec_add(vec_scale(g_w, mass), f_ext_w))
        dvel = vec_scale(f_net_w, 1.0 / mass)
        rhs = vec_sub(m_total_o, cross(w, mat_vec(inertia, w)))
        domega = solve(inertia, rhs)
        return dpos, drot, dvel, domega

    k1_p, k1_r, k1_v, k1_w = deriv(rot_wo, vel_w, omega_o)

    k2_p, k2_r, k2_v, k2_w = deriv(
        mat_add(rot_wo, mat_scale(k1_r, 0.5 * dt)),
        vec_add(vel_w, vec_scale(k1_v, 0.5 * dt)),
        vec_add(omega_o, vec_scale(k1_w, 0.5 * dt)),
    )

    k3_p, k3_r, k3_v, k3_w = deriv(
        mat_add(rot_wo, mat_scale(k2_r, 0.5 * dt)),
        vec_add(vel_w, vec_scale(k2_v, 0.5 * dt)),
        vec_add(omega_o, vec_scale(k2_w, 0.5 * dt)),
    )

    k4_p, k4_r, k4_v, k4_w = deriv(
        mat_add(rot_wo, mat_scale(k3_r, dt)),
        vec_add(vel_w, vec_scale(k3_v, dt)),
        vec_add(omega_o, vec_scale(k3_w, dt)),
    )

    c = dt / 6.0
    new_pos = [pos_w[i] + c * (k1_p[i] + 2.0 * k2_p[i] + 2.0 * k3_p[i] + k4_p[i]) for i in range(3)]
    new_rot = [
        [
            rot_wo[r][col]
            + c * (k1_r[r][col] + 2.0 * k2_r[r][col] + 2.0 * k3_r[r][col] + k4_r[r][col])
            for col in range(3)
        ]
        for r in range(3)
    ]
    new_vel = [vel_w[i] + c * (k1_v[i] + 2.0 * k2_v[i] + 2.0 * k3_v[i] + k4_v[i]) for i in range(3)]
    new_omega = [omega_o[i] + c * (k1_w[i] + 2.0 * k2_w[i] + 2.0 * k3_w[i] + k4_w[i]) for i in range(3)]
    return new_pos, orthonormalize_so3(new_rot), new_vel, new_omega


def run_simulation(
    config: SimulationConfig,
    trace_path: str | Path | None = None,
) -> SimulationResult:
    """Execute one deterministic bimanual carry simulation and optionally write JSONL trace."""
    p = config.params
    c = config.controller
    dt = config.dt_s
    steps = int(round(config.duration_s / dt))

    g = build_grasp_matrix(p.r_left, p.r_right, p.rot_ol, p.rot_or)
    inertia = p.inertia_mat
    controller = BimanualController(p, c)

    pos_w: Vec = list(config.start_pos_w)
    rot_wo: Mat = eye(3)
    vel_w: Vec = [0.0, 0.0, 0.0]
    omega_o: Vec = [0.0, 0.0, 0.0]
    rot_des_wo: Mat = eye(3)
    omega_des_o: Vec = [0.0, 0.0, 0.0]
    alpha_des_o: Vec = [0.0, 0.0, 0.0]

    # Per-arm relative pad slip state (tangential 3D velocity & accumulated distance)
    slip_vel = [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]
    slip_disp = [0.0, 0.0]
    was_slipping = [False, False]

    dropped = False
    drop_reason = "ok"
    slip_ticks = 0
    separated_ticks = 0
    overlimit_ticks = 0
    clamp_ticks = 0
    adaptive_ticks = 0
    max_normal = 0.0
    min_normal = float("inf")
    max_internal = 0.0
    max_fric_util = 0.0
    max_pos_err = 0.0
    final_pos_err = 0.0
    max_null_res = 0.0
    ticks_run = 0
    trace_rows = 0

    trace_fp = None
    if trace_path is not None:
        out_path = Path(trace_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        trace_fp = out_path.open("w", encoding="utf-8")

    try:
        for tick in range(steps):
            t = tick * dt
            pos_des_w, vel_des_w, acc_des_w = min_jerk_sample(
                t, config.move_duration_s, config.start_pos_w, config.goal_pos_w
            )
            f_ext_w, m_ext_o = _active_disturbance(t, config.disturbances)
            bias_r_o = _active_bias(t, config.biases)

            out = controller.compute(
                pos_w, rot_wo, vel_w, omega_o,
                pos_des_w, rot_des_wo, vel_des_w, acc_des_w, omega_des_o, alpha_des_o,
                bias_r_o, dt,
            )

            # Evaluate nullspace orthogonality residual for impedance modes.
            if c.mode != "rigid_independent":
                null_res = norm2(mat_vec(g, out.f_int_12))
                if null_res > max_null_res:
                    max_null_res = null_res
                int_n_l = dot(out.f_int_12[0:3], p.normal_left)
                int_n_r = dot(out.f_int_12[6:9], p.normal_right)
                max_internal = max(max_internal, int_n_l, int_n_r)

            if out.clamped:
                clamp_ticks += 1
            if out.adaptive_active:
                adaptive_ticks += 1

            # Evaluate unilateral contact + Coulomb static friction cone on both arms.
            chk_l = evaluate_contact(out.f_cmd_12[0:6], p.normal_left, p.mu_static, p.mu_kinetic, was_slipping[0])
            chk_r = evaluate_contact(out.f_cmd_12[6:12], p.normal_right, p.mu_static, p.mu_kinetic, was_slipping[1])

            tick_max_n = max(chk_l.normal_force_n, chk_r.normal_force_n)
            tick_min_n = min(chk_l.normal_force_n, chk_r.normal_force_n)
            max_normal = max(max_normal, tick_max_n)
            min_normal = min(min_normal, tick_min_n)
            max_fric_util = max(max_fric_util, chk_l.friction_util, chk_r.friction_util)

            if chk_l.separated or chk_r.separated:
                separated_ticks += 1
            if chk_l.friction_violated or chk_r.friction_violated:
                slip_ticks += 1
            if tick_max_n > p.f_int_max_n + 1e-9:
                overlimit_ticks += 1

            # Update tangential pad slip kinematics (m_eff = m / 2 per arm).
            m_eff = 0.5 * p.mass_kg
            for idx, chk in enumerate((chk_l, chk_r)):
                if chk.separated:
                    was_slipping[idx] = True
                    # Free-fall relative slip velocity driven by gravity share.
                    a_grav_o = mat_vec(transpose(rot_wo), [0.0, 0.0, -p.gravity_mps2])
                    slip_vel[idx] = vec_add(slip_vel[idx], vec_scale(a_grav_o, dt))
                    slip_disp[idx] += norm2(slip_vel[idx]) * dt
                elif chk.friction_violated:
                    was_slipping[idx] = True
                    a_slip = vec_scale(chk.tangential_deficit_vec, 1.0 / m_eff)
                    slip_vel[idx] = vec_add(slip_vel[idx], vec_scale(a_slip, dt))
                    slip_disp[idx] += norm2(slip_vel[idx]) * dt
                elif was_slipping[idx]:
                    # Friction margin restored: decelerate slip speed via available kinetic reserve.
                    ft = norm2(chk.tangential_vec)
                    brake_f = max(0.0, p.mu_kinetic * chk.normal_force_n - ft)
                    v_mag = norm2(slip_vel[idx])
                    dv = (brake_f / m_eff) * dt
                    if v_mag <= dv or v_mag < 1e-9:
                        slip_vel[idx] = [0.0, 0.0, 0.0]
                        was_slipping[idx] = False
                    else:
                        slip_vel[idx] = vec_scale(slip_vel[idx], (v_mag - dv) / v_mag)
                        slip_disp[idx] += norm2(slip_vel[idx]) * dt

            f_applied_12 = chk_l.applied_wrench + chk_r.applied_wrench
            w_applied_o = mat_vec(g, f_applied_12)

            pos_w, rot_wo, vel_w, omega_o = _rk4_rigid_body_step(
                pos_w, rot_wo, vel_w, omega_o,
                w_applied_o, f_ext_w, m_ext_o,
                p.mass_kg, inertia, p.gravity_mps2, dt,
            )

            pos_err = norm2(vec_sub(pos_des_w, pos_w))
            max_pos_err = max(max_pos_err, pos_err)
            final_pos_err = pos_err
            ticks_run = tick + 1

            if trace_fp is not None:
                row = {
                    "tick": tick,
                    "t": round(t, 6),
                    "pos_x": pos_w[0],
                    "pos_y": pos_w[1],
                    "pos_z": pos_w[2],
                    "des_x": pos_des_w[0],
                    "des_y": pos_des_w[1],
                    "des_z": pos_des_w[2],
                    "pos_err_m": pos_err,
                    "fn_left_n": chk_l.normal_force_n,
                    "fn_right_n": chk_r.normal_force_n,
                    "ft_left_n": chk_l.tangential_force_n,
                    "ft_right_n": chk_r.tangential_force_n,
                    "util_max": max(chk_l.friction_util, chk_r.friction_util),
                    "slip_disp_m": max(slip_disp),
                    "separated": chk_l.separated or chk_r.separated,
                    "clamped": out.clamped,
                    "clamp_alpha": out.clamp_alpha,
                    "f_grip_state_n": out.f_grip_state_n,
                }
                trace_fp.write(json.dumps(row) + "\n")
                trace_rows += 1

            if max(slip_disp) >= p.max_slip_m:
                dropped = True
                drop_reason = "slip_exceeded"
                break
            if pos_w[2] < pos_des_w[2] - config.drop_z_margin_m or pos_w[2] <= 0.0:
                dropped = True
                drop_reason = "object_dropped"
                break
    finally:
        if trace_fp is not None:
            trace_fp.close()

    return SimulationResult(
        case=config.name,
        mode=c.mode,
        adaptive_squeeze=c.adaptive_squeeze,
        ticks=ticks_run,
        dropped=dropped,
        drop_reason=drop_reason,
        slip_violated=slip_ticks > 0,
        slip_ticks=slip_ticks,
        max_slip_disp_m=max(slip_disp),
        separated=separated_ticks > 0,
        separated_ticks=separated_ticks,
        overlimit=overlimit_ticks > 0,
        overlimit_ticks=overlimit_ticks,
        clamp_ticks=clamp_ticks,
        adaptive_ticks=adaptive_ticks,
        max_normal_force_n=max_normal,
        min_normal_force_n=min_normal,
        max_internal_force_n=max_internal,
        max_friction_util=max_fric_util,
        max_pos_err_m=max_pos_err,
        final_pos_err_m=final_pos_err,
        max_nullspace_res=max_null_res,
        trace_rows=trace_rows,
    )
