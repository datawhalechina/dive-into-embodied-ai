"""CLI entry point for the pure-CPU 3D mass-spring cloth smoke sandbox."""

from __future__ import annotations

import argparse
import json
from typing import Any

from cloth_sim import (
    IntegratorName,
    SimulationSummary,
    default_compare_configs,
    default_fold_setup,
    default_overstretch_setup,
    run_simulation,
)


def _fmt_num(val: float | None, digits: int = 4) -> str:
    if val is None:
        return "non-finite"
    return f"{val:.{digits}f}"


def _fmt_table(headers: list[str], rows: list[list[object]]) -> str:
    str_rows = [[str(cell) for cell in row] for row in rows]
    widths = [
        max(len(headers[c]), *(len(r[c]) for r in str_rows)) if str_rows else len(headers[c])
        for c in range(len(headers))
    ]
    sep = " | "
    head_line = sep.join(headers[c].ljust(widths[c]) for c in range(len(headers)))
    rule_line = "-+-".join("-" * widths[c] for c in range(len(headers)))
    body = [sep.join(r[c].ljust(widths[c]) for c in range(len(headers))) for r in str_rows]
    return "\n".join([head_line, rule_line, *body])


def _summaries_to_text(title: str, results: list[SimulationSummary]) -> str:
    headers = [
        "experiment",
        "integrator",
        "steps",
        "dt_s",
        "unstable",
        "trig_step",
        "max_str",
        "e_ratio",
        "fold_p",
        "ang_deg",
        "gap_m",
        "pen_m",
        "reasons",
    ]
    rows = [
        [
            r.experiment,
            r.integrator,
            f"{r.steps_completed}/{r.steps_requested}",
            f"{r.dt_s:.4f}",
            r.unstable,
            "-" if r.trigger_step is None else r.trigger_step,
            _fmt_num(r.max_stretch_ratio, 4),
            _fmt_num(r.energy_ratio, 3),
            _fmt_num(r.fold_progress, 3),
            _fmt_num(r.fold_angle_deg, 1),
            _fmt_num(r.corner_gap_m, 4),
            _fmt_num(r.ground_penetration_max_m, 5),
            ",".join(r.instability_reasons) if r.instability_reasons else "ok",
        ]
        for r in results
    ]
    first = results[0]
    meta = (
        f"grid={first.grid_size}x{first.grid_size} ({first.n_particles} particles, "
        f"{first.n_springs} springs: struct={first.n_structural_springs}, "
        f"shear={first.n_shear_springs}, bend={first.n_bending_springs})"
    )
    return f"=== {title} ===\n{meta}\n{_fmt_table(headers, rows)}"


def run_experiment_group(
    experiment: str,
    *,
    grid_size: int = 6,
    dt_s: float | None = None,
    k_struct: float | None = None,
    steps: int | None = None,
    integrator: IntegratorName = "semi_implicit",
    trace_out: str | None = None,
) -> tuple[dict[str, Any], list[str]]:
    payload: dict[str, Any] = {}
    sections: list[str] = []

    if experiment in ("fold", "all"):
        cfg, sched = default_fold_setup(
            grid_size=grid_size,
            dt_s=0.002 if dt_s is None else dt_s,
            steps=750 if steps is None else steps,
            integrator=integrator,
            k_struct=24.0 if k_struct is None else k_struct,
        )
        res = run_simulation(
            "fold",
            cfg,
            sched,
            trace_path=trace_out if experiment == "fold" else None,
        )
        payload["fold"] = [res.to_public_dict()]
        sections.append(_summaries_to_text("Fold Trajectory (Symplectic / Selected Integrator)", [res]))

    if experiment in ("overstretch", "all"):
        cfg, sched = default_overstretch_setup(
            grid_size=grid_size,
            dt_s=0.002 if dt_s is None else dt_s,
            steps=400 if steps is None else steps,
            integrator=integrator,
        )
        res = run_simulation(
            "overstretch",
            cfg,
            sched,
            trace_path=trace_out if experiment == "overstretch" else None,
        )
        payload["overstretch"] = [res.to_public_dict()]
        sections.append(_summaries_to_text("Overstretch Instability Detector", [res]))

    if experiment in ("compare", "all"):
        cfg_semi, cfg_exp, sched, ripple_z = default_compare_configs(
            grid_size=grid_size,
            dt_s=0.004 if dt_s is None else dt_s,
            steps=250 if steps is None else steps,
            k_struct=22.0 if k_struct is None else k_struct,
        )
        res_semi = run_simulation(
            "compare_semi_implicit",
            cfg_semi,
            sched,
            initial_perturbation_z=ripple_z,
        )
        res_exp = run_simulation(
            "compare_explicit",
            cfg_exp,
            sched,
            trace_path=trace_out if experiment == "compare" else None,
            initial_perturbation_z=ripple_z,
        )
        payload["compare"] = [res_semi.to_public_dict(), res_exp.to_public_dict()]
        sections.append(
            _summaries_to_text("Stability Comparison: Semi-Implicit vs Explicit Euler", [res_semi, res_exp])
        )

    return (payload, sections)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU 3D mass-spring cloth smoke sandbox (idealized teaching parameters)"
    )
    parser.add_argument(
        "--experiment",
        choices=("fold", "overstretch", "compare", "all"),
        default="all",
        help="Experiment suite to run",
    )
    parser.add_argument("--json", action="store_true", help="Emit strict RFC 8259 JSON summary")
    parser.add_argument("--trace-out", type=str, default=None, help="Optional JSONL trace output path")
    parser.add_argument(
        "--integrator",
        choices=("semi_implicit", "explicit"),
        default="semi_implicit",
        help="Integrator for fold/overstretch runs (compare always runs both)",
    )
    parser.add_argument("--grid-size", type=int, default=6, help="NxN grid size (>= 4)")
    parser.add_argument("--dt", type=float, default=None, help="Optional timestep override (s)")
    parser.add_argument("--k-struct", type=float, default=None, help="Optional structural stiffness override (N/m)")
    parser.add_argument("--steps", type=int, default=None, help="Optional step count override")
    args = parser.parse_args()

    if args.trace_out is not None and args.experiment == "all":
        parser.error("--trace-out requires a single experiment: fold, overstretch, or compare")

    payload, sections = run_experiment_group(
        args.experiment,
        grid_size=args.grid_size,
        dt_s=args.dt,
        k_struct=args.k_struct,
        steps=args.steps,
        integrator=args.integrator,
        trace_out=args.trace_out,
    )

    if args.json:
        print(json.dumps(payload, indent=2, allow_nan=False))
    else:
        print("\n\n".join(sections))
        if args.trace_out is not None:
            print(f"\ntrace_out: {args.trace_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
