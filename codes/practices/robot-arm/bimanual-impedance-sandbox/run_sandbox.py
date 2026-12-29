"""CLI entry point reproducing all 5 bimanual impedance & internal-force experiments."""

from __future__ import annotations

import argparse
from dataclasses import asdict
import json
from typing import Any

from controller import ControlMode, ControllerConfig
from linalg import dot, frob_norm, mat_mul, mat_vec, norm2
from mechanics import (
    BimanualParams,
    build_grasp_matrix,
    build_internal_squeeze_eta,
    build_weight_matrix,
    decompose_wrench,
    nullspace_projector,
    power_conservation_error,
    weighted_right_pseudoinverse,
)
from simulation import (
    BiasEvent,
    DisturbanceEvent,
    SimulationConfig,
    SimulationResult,
    run_simulation,
)

ALL_MODES: tuple[ControlMode, ...] = (
    "rigid_independent",
    "impedance_unprotected",
    "impedance_protected",
)


def run_duality_and_scaling() -> dict[str, Any]:
    """Reproduce VLA Ch.15 Exercise 1: grasp duality, nullspace, and m vs mm invariance."""
    r_l_m = (-0.2, 0.0, 0.0)
    r_r_m = (0.2, 0.0, 0.0)
    l_c_m = 0.2
    w_obj_m = [10.0, -5.0, 19.62, 0.5, -1.0, 2.0]  # N, N*m
    v_obj_m = [0.25, -0.10, 0.40, 0.30, -0.50, 0.20]  # m/s, rad/s
    eta_m = build_internal_squeeze_eta(35.0)
    # Add coupled torque components (including z-axis moment) to exercise full 6D nullspace scaling
    eta_m[3] = 1.2
    eta_m[5] = 0.8
    eta_m[9] = -0.7
    eta_m[11] = 0.8

    scale = 1000.0  # m -> mm
    r_l_mm = tuple(x * scale for x in r_l_m)
    r_r_mm = tuple(x * scale for x in r_r_m)
    l_c_mm = l_c_m * scale
    w_obj_mm = w_obj_m[0:3] + [x * scale for x in w_obj_m[3:6]]
    eta_mm = eta_m[0:3] + [x * scale for x in eta_m[3:6]] + eta_m[6:9] + [x * scale for x in eta_m[9:12]]

    def convert_wrench12_mm_to_m(f_mm: list[float]) -> list[float]:
        return (
            f_mm[0:3]
            + [x / scale for x in f_mm[3:6]]
            + f_mm[6:9]
            + [x / scale for x in f_mm[9:12]]
        )

    def eval_choice(weighted: bool) -> dict[str, Any]:
        g_m = build_grasp_matrix(r_l_m, r_r_m)
        w_m = build_weight_matrix(l_c_m if weighted else None)
        gp_m = weighted_right_pseudoinverse(g_m, w_m)
        f_tot_m, f_mot_m, f_int_m = decompose_wrench(w_obj_m, eta_m, g_m, gp_m)

        g_mm = build_grasp_matrix(r_l_mm, r_r_mm)
        w_mm = build_weight_matrix(l_c_mm if weighted else None)
        gp_mm = weighted_right_pseudoinverse(g_mm, w_mm)
        _, f_mot_mm, f_int_mm = decompose_wrench(w_obj_mm, eta_mm, g_mm, gp_mm)

        f_mot_mm_to_m = convert_wrench12_mm_to_m(f_mot_mm)
        f_int_mm_to_m = convert_wrench12_mm_to_m(f_int_mm)

        right_inv_err = frob_norm([
            [mat_mul(g_m, gp_m)[i][j] - (1.0 if i == j else 0.0) for j in range(6)]
            for i in range(6)
        ])
        null_res = norm2(mat_vec(g_m, f_int_m))
        w_ortho = abs(dot(f_mot_m, mat_vec(w_m, f_int_m)))
        power_err = power_conservation_error(g_m, f_tot_m, v_obj_m)
        scale_mot_diff = max(abs(a - b) for a, b in zip(f_mot_m, f_mot_mm_to_m))
        scale_int_diff = max(abs(a - b) for a, b in zip(f_int_m, f_int_mm_to_m))

        return {
            "weighting": "char_length_W" if weighted else "unweighted_I",
            "right_inv_frob_err": right_inv_err,
            "nullspace_res_norm": null_res,
            "w_orthogonality_err": w_ortho,
            "power_conservation_err": power_err,
            "m_vs_mm_motion_max_diff": scale_mot_diff,
            "m_vs_mm_internal_max_diff": scale_int_diff,
            "unit_invariant": scale_mot_diff < 1e-12 and scale_int_diff < 1e-12,
        }

    # Verify balanced 50/50 split under pure z-torque w_O = [0,0,0, 0,0,1.0]
    g_m = build_grasp_matrix(r_l_m, r_r_m)
    w_m = build_weight_matrix(l_c_m)
    gp_m = weighted_right_pseudoinverse(g_m, w_m)
    f_torque = mat_vec(gp_m, [0.0, 0.0, 0.0, 0.0, 0.0, 1.0])
    force_moment_share = l_c_m * (f_torque[7] - f_torque[1])  # r_R*f_Ry + r_L*f_Ly
    wrist_torque_share = f_torque[5] + f_torque[11]

    proj_m = nullspace_projector(g_m, gp_m)
    idem_err = frob_norm([
        [mat_mul(proj_m, proj_m)[i][j] - proj_m[i][j] for j in range(12)]
        for i in range(12)
    ])

    return {
        "rows": [eval_choice(False), eval_choice(True)],
        "projector_idempotence_err": idem_err,
        "pure_mz_force_share": force_moment_share,
        "pure_mz_wrist_share": wrist_torque_share,
    }


def _build_case_configs(group: str) -> list[SimulationConfig]:
    p = BimanualParams()
    configs: list[SimulationConfig] = []

    if group in ("nominal", "matrix"):
        for mode in ALL_MODES:
            configs.append(SimulationConfig(
                name="nominal",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=35.0),
            ))

    if group in ("slip", "matrix"):
        for mode in ALL_MODES:
            configs.append(SimulationConfig(
                name="slip_low_grip",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=12.0, adaptive_squeeze=False),
            ))
        configs.append(SimulationConfig(
            name="slip_rescue",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=12.0, adaptive_squeeze=True),
        ))

    if group in ("overlimit", "matrix"):
        for mode in ALL_MODES:
            configs.append(SimulationConfig(
                name="overlimit_cmd_95n",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=95.0),
            ))
        for mode in ALL_MODES:
            configs.append(SimulationConfig(
                name="overlimit_bias_2mm",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=35.0),
                biases=(BiasEvent(t_start=0.0, t_end=2.5, offset_o=(-0.002, 0.0, 0.0)),),
            ))
        configs.append(SimulationConfig(
            name="tensile_separation",
            params=p,
            controller=ControllerConfig(mode="rigid_independent", f_grip_des_n=0.0),
            biases=(BiasEvent(t_start=0.0, t_end=2.5, offset_o=(0.002, 0.0, 0.0)),),
        ))

    if group in ("disturbance", "matrix"):
        dist = (DisturbanceEvent(t_start=0.5, t_end=0.8, force_w=(0.0, 10.0, -6.0), torque_o=(0.0, 0.8, 0.0)),)
        bias = (BiasEvent(t_start=0.5, t_end=2.5, offset_o=(-0.002, 0.002, -0.001)),)
        for mode in ALL_MODES:
            configs.append(SimulationConfig(
                name="disturbance_recovery",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=35.0),
                disturbances=dist,
                biases=bias,
            ))

    return configs


def _fmt_table(headers: list[str], rows: list[list[Any]]) -> str:
    str_rows = [[str(cell) for cell in row] for row in rows]
    widths = [len(h) for h in headers]
    for row in str_rows:
        for i, cell in enumerate(row):
            widths[i] = max(widths[i], len(cell))
    sep = "-+-".join("-" * w for w in widths)
    lines = [" | ".join(h.ljust(widths[i]) for i, h in enumerate(headers)), sep]
    for row in str_rows:
        lines.append(" | ".join(cell.ljust(widths[i]) for i, cell in enumerate(row)))
    return "\n".join(lines)


def _results_to_text(title: str, results: list[SimulationResult]) -> str:
    headers = [
        "case", "mode", "adapt", "drop", "reason", "slip_t", "slip_m",
        "sep", "ovl", "clamp", "max_fn", "max_fint", "util", "max_err_m", "end_err_m",
    ]
    rows = [
        [
            r.case, r.mode, r.adaptive_squeeze, r.dropped, r.drop_reason,
            r.slip_ticks, f"{r.max_slip_disp_m:.4f}", r.separated, r.overlimit,
            r.clamp_ticks, f"{r.max_normal_force_n:.2f}", f"{r.max_internal_force_n:.2f}",
            f"{r.max_friction_util:.3f}", f"{r.max_pos_err_m:.5f}", f"{r.final_pos_err_m:.5f}",
        ]
        for r in results
    ]
    return f"=== {title} ===\n{_fmt_table(headers, rows)}"


def _duality_to_text(data: dict[str, Any]) -> str:
    headers = [
        "weighting", "right_inv_err", "null_res", "w_ortho", "power_err",
        "m_vs_mm_mot", "m_vs_mm_int", "invariant",
    ]
    rows = [
        [
            r["weighting"], f"{r['right_inv_frob_err']:.2e}", f"{r['nullspace_res_norm']:.2e}",
            f"{r['w_orthogonality_err']:.2e}", f"{r['power_conservation_err']:.2e}",
            f"{r['m_vs_mm_motion_max_diff']:.2e}", f"{r['m_vs_mm_internal_max_diff']:.2e}",
            r["unit_invariant"],
        ]
        for r in data["rows"]
    ]
    extra = (
        f"projector_idempotence_err: {data['projector_idempotence_err']:.2e}\n"
        f"pure_mz_split: force_moment={data['pure_mz_force_share']:.4f} N*m, "
        f"wrist_torque={data['pure_mz_wrist_share']:.4f} N*m"
    )
    return f"=== Duality & Unit Scaling Invariance (VLA Ch.15 Ex.1) ===\n{_fmt_table(headers, rows)}\n{extra}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Pure-CPU bimanual impedance & internal-force sandbox")
    parser.add_argument(
        "--experiment",
        choices=("matrix", "slip", "overlimit", "disturbance", "duality", "all"),
        default="all",
        help="Experiment group to execute",
    )
    parser.add_argument("--json", action="store_true", help="Emit JSON output")
    parser.add_argument("--trace-out", type=str, default=None, help="Optional JSONL trace path (single run)")
    parser.add_argument(
        "--mode",
        choices=ALL_MODES,
        default="impedance_protected",
        help="Mode used when --trace-out is requested for a single case",
    )
    parser.add_argument("--f-grip", type=float, default=35.0, help="Grip force (N) for --trace-out run")
    parser.add_argument("--adaptive", action="store_true", help="Enable adaptive squeeze for --trace-out run")
    args = parser.parse_args()

    if args.trace_out is not None:
        case_name = "slip_rescue" if (args.adaptive and args.f_grip < 20.0) else "custom_trace"
        cfg = SimulationConfig(
            name=case_name,
            controller=ControllerConfig(
                mode=args.mode,
                f_grip_des_n=args.f_grip,
                adaptive_squeeze=args.adaptive,
            ),
        )
        res = run_simulation(cfg, trace_path=args.trace_out)
        if args.json:
            print(json.dumps(asdict(res), indent=2))
        else:
            print(_results_to_text(f"Trace Export -> {args.trace_out}", [res]))
            print(f"trace_rows: {res.trace_rows}")
        return 0

    payload: dict[str, Any] = {}
    sections: list[str] = []

    if args.experiment in ("matrix", "all"):
        res = [run_simulation(cfg) for cfg in _build_case_configs("matrix")]
        payload["matrix"] = [asdict(r) for r in res]
        sections.append(_results_to_text("Scenario Matrix", res))
    elif args.experiment in ("slip", "overlimit", "disturbance"):
        res = [run_simulation(cfg) for cfg in _build_case_configs(args.experiment)]
        payload[args.experiment] = [asdict(r) for r in res]
        sections.append(_results_to_text(f"Experiment: {args.experiment}", res))

    if args.experiment in ("duality", "all"):
        duality = run_duality_and_scaling()
        payload["duality"] = duality
        sections.append(_duality_to_text(duality))

    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print("\n\n".join(sections))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
