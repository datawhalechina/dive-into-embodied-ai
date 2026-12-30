#!/usr/bin/env python3
"""Deterministic CLI runner for the pure-CPU whole-body IK sandbox."""

from __future__ import annotations

import argparse
import json
import platform
from typing import Any

from kinematics import TEACHING_DISCLAIMER
from simulator import (
    TraceRecord,
    default_model,
    run_coordinated_reach,
    run_fixed_base_fail,
    run_joint_limit_nullspace,
    run_singularity_damping,
    write_trace_jsonl,
)

EXPERIMENT_NAMES = (
    "fixed_base_fail",
    "coordinated_reach",
    "joint_limit_nullspace",
    "singularity_damping",
)


def run_selected_experiments(experiment: str) -> tuple[dict[str, Any], list[TraceRecord]]:
    model = default_model()
    selected = list(EXPERIMENT_NAMES) if experiment == "all" else [experiment]
    runners = {
        "fixed_base_fail": run_fixed_base_fail,
        "coordinated_reach": run_coordinated_reach,
        "joint_limit_nullspace": run_joint_limit_nullspace,
        "singularity_damping": run_singularity_damping,
    }
    payload: dict[str, Any] = {
        "disclaimer": TEACHING_DISCLAIMER,
        "experiment": experiment,
        "model": {
            "link_lengths_m": list(model.link_lengths),
            "max_arm_reach_m": round(model.max_arm_reach_m, 4),
            "mount_xy_m": list(model.mount_xy),
            "mount_yaw_rad": model.mount_yaw,
            "q_a_max_rad": list(model.q_a_max),
            "q_a_min_rad": list(model.q_a_min),
            "xi_max": list(model.xi_max),
        },
        "python_version": platform.python_version(),
    }
    all_traces: list[TraceRecord] = []
    for name in selected:
        exp_payload, exp_traces = runners[name](model)
        payload[name] = exp_payload
        all_traces.extend(exp_traces)
    return payload, all_traces


def _format_human(payload: dict[str, Any], trace_count: int | None) -> str:
    exp = payload["experiment"]
    lines = [
        f"Whole-Body IK Sandbox (Python {payload['python_version']}) — experiment: {exp}",
        f"Disclaimer: {payload['disclaimer']}",
    ]
    if "fixed_base_fail" in payload:
        fb = payload["fixed_base_fail"]
        s = fb["summary"]
        lines.extend(
            [
                "",
                "[fixed_base_fail]",
                f"  target_dist_from_mount={fb['target_dist_from_arm_mount_m']:.4f} m "
                f"(max_reach={fb['max_arm_reach_m']:.4f} m)",
                f"  converged={s['converged']} final_pos_err={s['final_pos_err_m']:.6f} m "
                f"final_ori_err={s['final_ori_err_rad']:.6f} rad",
                f"  w_raw: init={s['initial_w_raw']:.6f} -> final={s['final_w_raw']:.6f} "
                f"(min={s['min_w_raw']:.6f}) sigma_min_final={s['final_sigma_min_raw']:.6f}",
                f"  sat_steps={s['saturation_steps']}/{s['total_steps']} "
                f"max_sat_ratio={s['max_raw_sat_ratio']:.4f}",
            ]
        )
    if "coordinated_reach" in payload:
        cr = payload["coordinated_reach"]
        s = cr["summary"]
        lines.extend(
            [
                "",
                "[coordinated_reach]",
                f"  converged={s['converged']} converge_step={s['converge_step']} "
                f"final_pos_err={s['final_pos_err_m']:.6f} m final_ori_err={s['final_ori_err_rad']:.6f} rad",
                f"  base_travel={s['base_travel_m']:.4f} m "
                f"w_raw: init={s['initial_w_raw']:.6f} -> final={s['final_w_raw']:.6f} "
                f"(min={s['min_w_raw']:.6f}) w_scaled_final={s['final_w_scaled']:.6f}",
                f"  limit_margin_min: init={s['initial_limit_margin_min']:.4f} -> final={s['final_limit_margin_min']:.4f} "
                f"sat_steps={s['saturation_steps']}/{s['total_steps']}",
            ]
        )
    if "joint_limit_nullspace" in payload:
        jl = payload["joint_limit_nullspace"]
        orth = jl["one_step_orthogonality"]
        lines.extend(
            [
                "",
                "[joint_limit_nullspace]",
                f"  one_step_leak: lambda=0 -> {orth['lambda_0_leak_norm']:.3e}, "
                f"lambda=0.15 -> {orth['damped_015_leak_norm']:.6f}, "
                f"lambda=0.15(attenuated) -> {orth['damped_015_attenuated_leak_norm']:.6f}",
            ]
        )
        for name, s in jl["variants"].items():
            lines.append(
                f"  {name}: h_limit {s['initial_h_limit']:.6f} -> {s['final_h_limit']:.6f}, "
                f"margin_min {s['initial_limit_margin_min']:.4f} -> {s['final_limit_margin_min']:.4f}, "
                f"final_pos_err={s['final_pos_err_m']:.6f} m, max_leak={s['max_nullspace_leak_norm']:.3e}, "
                f"base_travel={s['base_travel_m']:.4f} m"
            )
    if "singularity_damping" in payload:
        sd = payload["singularity_damping"]
        tb = sd["theoretical_gain_bounds"]
        ec = sd["exact_collinear_check"]
        lines.extend(
            [
                "",
                "[singularity_damping]",
                f"  exact_collinear: sigmas={ec['sigma_values']} w_raw={ec['w_raw']:.3e}",
                f"  gain_bounds: 1/(2*1e-4)={tb['tiny_damping_1e4_max_gain']:.1f}, "
                f"1/(2*0.10)={tb['fixed_damping_010_max_gain']:.4f} "
                f"(at sigma=0.10: {tb['peak_at_sigma_eq_lambda_010']:.4f})",
            ]
        )
        for name, s in sd["variants"].items():
            lines.append(
                f"  {name}: peak_gain_ratio={s['peak_gain_ratio']:.4f}, "
                f"peak_raw_xi_norm={s['peak_raw_xi_norm']:.4f}, "
                f"max_sat_ratio={s['max_raw_sat_ratio']:.4f}, "
                f"sat_steps={s['saturation_steps']}/{s['total_steps']}, "
                f"final_pos_err={s['final_pos_err_m']:.6f} m, max_damping={s['max_damping']:.4f}"
            )
    if trace_count is not None:
        lines.append(f"\ntrace_record_count={trace_count}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU planar whole-body IK & nullspace coordination sandbox"
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Experiment to run (default: all)",
    )
    parser.add_argument("--json", action="store_true", help="Emit deterministic sorted JSON (allow_nan=False)")
    parser.add_argument("--trace-out", default=None, help="Optional UTF-8 JSONL trace output path")
    args = parser.parse_args()

    payload, traces = run_selected_experiments(args.experiment)
    trace_count: int | None = None
    if args.trace_out is not None:
        trace_count = write_trace_jsonl(traces, args.trace_out)
        payload["trace_record_count"] = trace_count

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False))
    else:
        print(_format_human(payload, trace_count))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
