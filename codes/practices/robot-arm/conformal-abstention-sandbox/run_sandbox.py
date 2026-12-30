"""Deterministic CLI runner for the pure-CPU conformal abstention sandbox.

Pure Python 3 standard library only (zero third-party dependencies).
EDUCATIONAL DISCLAIMER: Synthetic multiple-choice manipulation task distribution
teaching simulation only. Does NOT reproduce or impersonate KnowNo paper LLM /
real-robot scores, and CANNOT replace certified safety PLCs or hardware STO/SS1.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import platform
import sys
from typing import Any

_SANDBOX_DIR = Path(__file__).resolve().parent
if str(_SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(_SANDBOX_DIR))

from models import (  # noqa: E402
    EvaluationRecord,
    TEACHING_DISCLAIMER,
)
from simulator import (  # noqa: E402
    SandboxConfig,
    run_alpha_sweep,
    run_ambiguity_shift,
    run_nominal_calibration,
    run_small_calib_finite_sample,
    write_trace_jsonl,
)

EXPERIMENT_NAMES = (
    "nominal_calibration",
    "ambiguity_shift",
    "alpha_sweep",
    "small_calib_finite_sample",
)

_RUNNERS = {
    "nominal_calibration": run_nominal_calibration,
    "ambiguity_shift": run_ambiguity_shift,
    "alpha_sweep": run_alpha_sweep,
    "small_calib_finite_sample": run_small_calib_finite_sample,
}


def run_experiments(
    experiment: str = "all",
    *,
    seed: int = 42,
    cfg: SandboxConfig | None = None,
) -> tuple[dict[str, Any], list[EvaluationRecord]]:
    """Run one or all sandbox experiments deterministically and return (payload, trace)."""
    if experiment != "all" and experiment not in _RUNNERS:
        raise ValueError(f"unknown experiment {experiment!r}; expected one of {(*EXPERIMENT_NAMES, 'all')}")
    c = cfg if cfg is not None else SandboxConfig(seed=seed)
    selected = list(EXPERIMENT_NAMES) if experiment == "all" else [experiment]
    results: dict[str, Any] = {}
    all_trace: list[EvaluationRecord] = []
    for name in selected:
        data, trace = _RUNNERS[name](c)
        results[name] = data
        all_trace.extend(trace)
    payload = {
        "python_version": platform.python_version(),
        "experiment": experiment,
        "seed": c.seed,
        "n_calib": c.n_calib,
        "n_test": c.n_test,
        "alpha": c.alpha,
        "fixed_threshold": c.fixed_threshold,
        "disclaimer": TEACHING_DISCLAIMER,
        "experiments": results,
    }
    return payload, all_trace


def _fmt_q_hat(cal: dict[str, Any]) -> str:
    if cal["q_hat_is_inf"]:
        return "+inf"
    return f"{cal['q_hat']:.4f}"


def _format_text(payload: dict[str, Any]) -> str:
    lines = [
        (
            f"=== Conformal Prediction Uncertainty Calibration & Abstention Sandbox "
            f"(Python {payload['python_version']}, experiment={payload['experiment']}, "
            f"seed={payload['seed']}, stdlib only) ==="
        ),
        (
            f"Params (synthetic): n_calib={payload['n_calib']} n_test={payload['n_test']} "
            f"alpha={payload['alpha']:.2f} fixed_tau={payload['fixed_threshold']:.2f} K=6"
        ),
        f"Note: {payload['disclaimer']}",
        "",
    ]
    exps = payload["experiments"]

    if "nominal_calibration" in exps:
        d = exps["nominal_calibration"]
        cal = d["calibration"]
        ms = d["multi_split_verification"]
        lines.append(
            f"[nominal_calibration] n_calib={cal['n_calib']} alpha={cal['alpha']:.2f} "
            f"k={cal['quantile_rank_k']} q_hat={_fmt_q_hat(cal)} "
            f"band=[{cal['theoretical_coverage_lower']:.4f}, {cal['theoretical_coverage_upper']:.4f}]"
        )
        for pname in ("conformal", "greedy_argmax", "fixed_threshold"):
            m = d["policies"][pname]
            lines.append(
                f"  policy={pname:<16} cov={m['empirical_coverage']:.4f} "
                f"avg_|C|={m['avg_prediction_set_size']:.3f} "
                f"exec={m['autonomous_exec_rate']:.4f} "
                f"help={m['help_rate']:.4f} "
                f"abstain={m['abstain_rate']:.4f} "
                f"unsafe_err={m['unsafe_autonomous_error_rate']:.4f}"
            )
        lines.append(
            f"  multi_split({ms['n_trials']} splits): mean_cov={ms['mean_empirical_coverage']:.4f} "
            f"(se={ms['mc_standard_error']:.4f}, exact={ms['exact_finite_sample_expectation']:.4f}, "
            f"std={ms['std_empirical_coverage']:.4f}, range=[{ms['min_split_coverage']:.4f}, "
            f"{ms['max_split_coverage']:.4f}], within_band_2se={ms['within_band_with_mc_2se']})"
        )
        lines.append("")

    if "ambiguity_shift" in exps:
        d = exps["ambiguity_shift"]
        cn = d["nominal_calibration"]
        cr = d["recalibrated_calibration"]
        mu = d["unrecalibrated_on_shift"]
        mr = d["recalibrated_on_shift"]
        mg = d["baselines_on_shift"]["greedy_argmax"]
        mf = d["baselines_on_shift"]["fixed_threshold"]
        lines.append(
            f"[ambiguity_shift] q_hat_nom={_fmt_q_hat(cn)} -> q_hat_recal={_fmt_q_hat(cr)} "
            f"(coverage_drop={d['coverage_drop_vs_target']:+.4f}, "
            f"recal_gain={d['coverage_recovered_by_recal']:+.4f})"
        )
        for label, m in (
            ("conformal_stale_nom", mu),
            ("conformal_recal", mr),
            ("greedy_argmax", mg),
            ("fixed_threshold", mf),
        ):
            lines.append(
                f"  mode={label:<20} cov={m['empirical_coverage']:.4f} "
                f"avg_|C|={m['avg_prediction_set_size']:.3f} "
                f"exec={m['autonomous_exec_rate']:.4f} "
                f"help={m['help_rate']:.4f} "
                f"abstain={m['abstain_rate']:.4f} "
                f"unsafe_err={m['unsafe_autonomous_error_rate']:.4f}"
            )
        rms = d["recalibrated_multi_split"]
        lines.append(
            f"  recal_multi_split({rms['n_trials']} splits): mean_cov={rms['mean_empirical_coverage']:.4f} "
            f"(se={rms['mc_standard_error']:.4f}, exact={rms['exact_finite_sample_expectation']:.4f}, "
            f"std={rms['std_empirical_coverage']:.4f}, within_band_2se={rms['within_band_with_mc_2se']})"
        )
        lines.append("")

    if "alpha_sweep" in exps:
        d = exps["alpha_sweep"]
        lines.append(f"[alpha_sweep] n_calib={d['n_calib']} n_test={d['n_test']}")
        for row in d["rows"]:
            cal = row["calibration"]
            m = row["metrics"]
            lines.append(
                f"  alpha={row['alpha']:.2f} target={row['target_coverage']:.2f} "
                f"k={cal['quantile_rank_k']:<3} q_hat={_fmt_q_hat(cal):<6} "
                f"cov={m['empirical_coverage']:.4f} avg_|C|={m['avg_prediction_set_size']:.3f} "
                f"exec={m['autonomous_exec_rate']:.4f} help={m['help_rate']:.4f} "
                f"abstain={m['abstain_rate']:.4f} unsafe_err={m['unsafe_autonomous_error_rate']:.4f}"
            )
        lines.append("")

    if "small_calib_finite_sample" in exps:
        d = exps["small_calib_finite_sample"]
        lines.append(
            f"[small_calib_finite_sample] alpha={d['alpha']:.2f} n_test={d['n_test']}"
        )
        for row in d["rows"]:
            cal = row["calibration"]
            m = row["metrics"]
            lines.append(
                f"  n={row['n_calib']:<3} k={cal['quantile_rank_k']:<3} "
                f"q_hat={_fmt_q_hat(cal):<6} "
                f"upper={cal['theoretical_coverage_upper']:.4f} "
                f"slack={cal['upper_bound_slack']:.4f} "
                f"cov={m['empirical_coverage']:.4f} "
                f"mean_cov({row['multi_trial_count']})={row['multi_trial_mean_coverage']:.4f} "
                f"avg_|C|={m['avg_prediction_set_size']:.3f} "
                f"help={m['help_rate']:.4f} exec={m['autonomous_exec_rate']:.4f}"
            )

    return "\n".join(lines).rstrip()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU KnowNo-style conformal prediction & abstention sandbox (stdlib only)."
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Experiment to run (default: all).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Deterministic RNG seed (default: 42).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit strict RFC 8259 JSON summary (allow_nan=False).",
    )
    parser.add_argument(
        "--trace-out",
        type=str,
        default=None,
        help="Optional UTF-8 JSONL output path for per-sample evaluation records.",
    )
    args = parser.parse_args(argv)

    payload, trace = run_experiments(args.experiment, seed=args.seed)
    if args.trace_out:
        write_trace_jsonl(trace, args.trace_out)
    if args.json:
        print(json.dumps(payload, indent=2, ensure_ascii=False, sort_keys=True, allow_nan=False))
    else:
        print(_format_text(payload))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
