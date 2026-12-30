#!/usr/bin/env python3
"""Deterministic CLI runner for the pure-CPU 1-DoF actuator SysID sandbox."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

from sysid import EXPERIMENT_NAMES, ExperimentResult, SysIdFit, run_experiment


def _fit_to_dict(fit: SysIdFit) -> dict[str, Any]:
    return {
        "delay_ticks": fit.delay_ticks,
        "inertia_hat": fit.inertia_hat,
        "damping_hat": fit.damping_hat,
        "coulomb_hat": fit.coulomb_hat,
        "raw_physically_valid": fit.raw_physically_valid,
        "n_window_ticks": fit.n_window_ticks,
        "n_samples_used": fit.n_samples_used,
        "n_excluded_saturated": fit.n_excluded_saturated,
        "residual_energy": fit.residual_energy,
        "residual_mse": fit.residual_mse,
        "residual_rmse": fit.residual_rmse,
        "condition_number": fit.condition_number,
        "gram_eigenvalues": list(fit.gram_eigenvalues),
        "col_norms": list(fit.col_norms),
        "ridge_lambda": fit.ridge_lambda,
        "exclude_saturated": fit.exclude_saturated,
    }


def result_to_dict(res: ExperimentResult) -> dict[str, Any]:
    cfg = res.config
    tp = cfg.true_params
    ho = res.holdout
    return {
        "experiment": cfg.name,
        "description": cfg.description,
        "params_runtime": {
            "dt": cfg.dt,
            "substeps": cfg.substeps,
            "n_id_steps": cfg.n_id_steps,
            "n_eval_steps": cfg.n_eval_steps,
            "d_max": cfg.d_max,
            "ridge_lambda": cfg.ridge_lambda,
            "kappa_warn_threshold": cfg.kappa_warn_threshold,
            "friction_vel_scale": tp.friction_vel_scale,
            "tau_max": tp.tau_max,
            "exclude_saturated": cfg.exclude_saturated,
            "noise_q_std": cfg.noise.q_std,
            "noise_dq_std": cfg.noise.dq_std,
            "noise_tau_std": cfg.noise.tau_std,
            "id_seed": cfg.id_seed,
            "eval_seed": cfg.eval_seed,
        },
        "ground_truth": {
            "inertia": tp.inertia,
            "viscous_damping": tp.viscous_damping,
            "coulomb_friction": tp.coulomb_friction,
            "delay_ticks": tp.delay_ticks,
            "delay_ms": tp.delay_ticks * cfg.dt * 1000.0,
        },
        "initial_guess": {
            "inertia": cfg.initial_guess[0],
            "viscous_damping": cfg.initial_guess[1],
            "coulomb_friction": cfg.initial_guess[2],
            "delay_ticks": cfg.initial_guess[3],
        },
        "selected_fit": _fit_to_dict(res.selected_fit),
        "delay_sweep": [_fit_to_dict(item) for item in res.delay_sweep],
        "baseline_label": res.baseline_label,
        "baseline_fit": None if res.baseline_fit is None else _fit_to_dict(res.baseline_fit),
        "holdout": {
            "window_start": ho.window_start,
            "window_end": ho.window_end,
            "residual_energy_before": ho.residual_energy_before,
            "residual_energy_after": ho.residual_energy_after,
            "residual_rmse_before": ho.residual_rmse_before,
            "residual_rmse_after": ho.residual_rmse_after,
            "energy_reduction_pct": ho.energy_reduction_pct,
            "tracking_q_rmse_before": ho.tracking_q_rmse_before,
            "tracking_q_rmse_after": ho.tracking_q_rmse_after,
            "tracking_dq_rmse_before": ho.tracking_dq_rmse_before,
            "tracking_dq_rmse_after": ho.tracking_dq_rmse_after,
            "tracking_rmse_reduction_pct": ho.tracking_rmse_reduction_pct,
        },
        "id_saturated_count": res.id_saturated_count,
        "id_saturation_ratio": res.id_saturation_ratio,
        "param_rel_errors": res.param_rel_errors,
        "calibrated": res.calibrated,
        "warnings": list(res.warnings),
    }


def format_human_report(results: list[ExperimentResult]) -> str:
    lines: list[str] = []
    for res in results:
        cfg = res.config
        tp = cfg.true_params
        sf = res.selected_fit
        ho = res.holdout
        lines.append("=" * 84)
        lines.append(
            f"Experiment: {cfg.name} | dt={cfg.dt:.4f}s substeps={cfg.substeps} "
            f"N_id={cfg.n_id_steps} d_max={cfg.d_max} lambda={cfg.ridge_lambda:.1e} "
            f"v0={tp.friction_vel_scale:.3f} tau_max={tp.tau_max:.2f} "
            f"kappa_warn={cfg.kappa_warn_threshold:.1f}"
        )
        lines.append(f"  {cfg.description}")
        lines.append(
            f"  Truth : J={tp.inertia:.5f} b={tp.viscous_damping:.5f} "
            f"tau_c={tp.coulomb_friction:.5f} d={tp.delay_ticks} ({tp.delay_ticks * cfg.dt * 1000.0:.1f} ms)"
        )
        lines.append(
            f"  Est   : J={sf.inertia_hat:.5f} ({res.param_rel_errors['inertia'] * 100.0:6.2f}%) "
            f"b={sf.damping_hat:.5f} ({res.param_rel_errors['viscous_damping'] * 100.0:6.2f}%) "
            f"tau_c={sf.coulomb_hat:.5f} ({res.param_rel_errors['coulomb_friction'] * 100.0:6.2f}%) "
            f"d_hat={sf.delay_ticks} ({sf.delay_ticks * cfg.dt * 1000.0:.1f} ms)"
        )
        lines.append(
            f"  Diag  : kappa={sf.condition_number:.3f} valid_raw={sf.raw_physically_valid} "
            f"calibrated={res.calibrated} used={sf.n_samples_used}/{sf.n_window_ticks} "
            f"excluded_sat={sf.n_excluded_saturated} id_sat={res.id_saturated_count}/{cfg.n_id_steps} "
            f"({res.id_saturation_ratio * 100.0:.1f}%)"
        )
        if res.baseline_fit is not None and res.baseline_label is not None:
            bf = res.baseline_fit
            lines.append(
                f"  Base({res.baseline_label}): J={bf.inertia_hat:.5f} b={bf.damping_hat:.5f} "
                f"tau_c={bf.coulomb_hat:.5f} d={bf.delay_ticks} rmse={bf.residual_rmse:.5f} "
                f"valid_raw={bf.raw_physically_valid} used={bf.n_samples_used}"
            )
        lines.append(
            f"  Delay sweep on window [{cfg.d_max + 1}, {cfg.n_id_steps - 2}] "
            f"(d in 0..{cfg.d_max}, exclude_saturated={cfg.exclude_saturated}):"
        )
        lines.append(
            f"    {'d':>2} | {'ms':>5} | {'J_hat':>9} | {'b_hat':>9} | {'tc_hat':>9} | "
            f"{'RMSE':>9} | {'kappa':>8} | {'used':>4} | {'valid':>5}"
        )
        for item in res.delay_sweep:
            marker = "*" if item.delay_ticks == sf.delay_ticks else " "
            lines.append(
                f"   {marker}{item.delay_ticks:>1} | {item.delay_ticks * cfg.dt * 1000.0:5.1f} | "
                f"{item.inertia_hat:9.5f} | {item.damping_hat:9.5f} | {item.coulomb_hat:9.5f} | "
                f"{item.residual_rmse:9.5f} | {item.condition_number:8.3f} | "
                f"{item.n_samples_used:4d} | {str(item.raw_physically_valid):>5}"
            )
        lines.append(
            f"  Holdout [{ho.window_start}, {ho.window_end}] "
            f"(before={cfg.initial_guess} vs after=({sf.inertia_hat:.4f}, {sf.damping_hat:.4f}, "
            f"{sf.coulomb_hat:.4f}, d={sf.delay_ticks})):"
        )
        lines.append(
            f"    Residual energy: {ho.residual_energy_before:.4f} -> {ho.residual_energy_after:.4f} "
            f"(delta={ho.energy_reduction_pct:+.2f}%) | RMSE: {ho.residual_rmse_before:.5f} -> {ho.residual_rmse_after:.5f}"
        )
        lines.append(
            f"    Closed-loop q RMSE: {ho.tracking_q_rmse_before:.5f} -> {ho.tracking_q_rmse_after:.5f} rad "
            f"(delta={ho.tracking_rmse_reduction_pct:+.2f}%) | dq RMSE: {ho.tracking_dq_rmse_before:.5f} -> {ho.tracking_dq_rmse_after:.5f} rad/s"
        )
        for warning in res.warnings:
            lines.append(f"  WARNING: {warning}")
    return "\n".join(lines)


def write_trace_jsonl(path: Path, results: list[ExperimentResult]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for res in results:
            for row in res.holdout.eval_trace_rows:
                fh.write(json.dumps(row, allow_nan=False, sort_keys=False))
                fh.write("\n")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pure-stdlib 1-DoF QDD/DC actuator SysID & residual calibration sandbox."
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Experiment preset to execute.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit structured JSON output instead of human-readable tables.",
    )
    parser.add_argument(
        "--trace-out",
        type=Path,
        default=None,
        help="Optional output path for deterministic per-tick JSONL trace.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    names = list(EXPERIMENT_NAMES) if args.experiment == "all" else [args.experiment]
    results = [run_experiment(name) for name in names]

    if args.trace_out is not None:
        write_trace_jsonl(args.trace_out, results)

    if args.json:
        payload = {"experiments": [result_to_dict(item) for item in results]}
        sys.stdout.write(json.dumps(payload, indent=2, allow_nan=False))
        sys.stdout.write("\n")
    else:
        sys.stdout.write(format_human_report(results))
        sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
