"""Synthetic tabletop multiple-choice task generator and experiment simulator (stdlib only).

Uses isolated ``random.Random(seed)`` instances exclusively so global RNG state
is never read or mutated, ensuring bitwise reproducibility across runs.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path
import random
from typing import Any, Sequence

from models import (
    ConformalCalibration,
    EvaluationRecord,
    MultipleChoiceTask,
    PolicyMetrics,
    aggregate_metrics,
    calibrate_from_tasks,
    compute_conformal_rank,
    make_evaluation_record,
    require_finite_number,
    require_int,
    route_conformal,
    route_fixed_threshold,
    route_greedy_argmax,
    task_nonconformity_score,
)

OPTION_LABELS: tuple[str, ...] = ("A", "B", "C", "D", "E", "F")
DEFAULT_ALPHA_SWEEP: tuple[float, ...] = (0.05, 0.10, 0.15, 0.20, 0.30)
DEFAULT_SMALL_CALIB_SIZES: tuple[int, ...] = (5, 8, 9, 10, 19, 20, 50, 200)


@dataclass(frozen=True)
class SandboxConfig:
    """Synthetic parameters for the conformal abstention teaching sandbox."""

    seed: int = 42
    n_calib: int = 200
    n_test: int = 400
    alpha: float = 0.10
    fixed_threshold: float = 0.70
    multi_split_trials: int = 500
    small_calib_trials: int = 500

    def __post_init__(self) -> None:
        object.__setattr__(self, "seed", require_int(self.seed, "seed"))
        object.__setattr__(self, "n_calib", require_int(self.n_calib, "n_calib", min_value=1))
        object.__setattr__(self, "n_test", require_int(self.n_test, "n_test", min_value=1))
        object.__setattr__(
            self, "alpha", require_finite_number(self.alpha, "alpha", strict_min=0.0, strict_max=1.0)
        )
        object.__setattr__(
            self,
            "fixed_threshold",
            require_finite_number(self.fixed_threshold, "fixed_threshold", strict_min=0.0, max_value=1.0),
        )
        object.__setattr__(
            self,
            "multi_split_trials",
            require_int(self.multi_split_trials, "multi_split_trials", min_value=1),
        )
        object.__setattr__(
            self,
            "small_calib_trials",
            require_int(self.small_calib_trials, "small_calib_trials", min_value=1),
        )


def _softmax(logits: Sequence[float], temperature: float) -> tuple[float, ...]:
    """Numerically stable softmax with temperature scaling."""
    t = require_finite_number(temperature, "temperature", strict_min=0.0)
    scaled = [float(z) / t for z in logits]
    m = max(scaled)
    exps = [math.exp(v - m) for v in scaled]
    denom = math.fsum(exps)
    probs = [e / denom for e in exps]
    # Exact sum adjustment on the largest entry to avoid rare 1e-16 drift.
    diff = 1.0 - math.fsum(probs)
    max_idx = max(range(len(probs)), key=lambda i: probs[i])
    probs[max_idx] = min(1.0, max(0.0, probs[max_idx] + diff))
    return tuple(probs)


def _permute_task(
    rng: random.Random,
    *,
    task_id: str,
    category: str,
    raw_probs: Sequence[float],
    acceptable_indices: Sequence[int],
) -> MultipleChoiceTask:
    """Randomly permute option labels to remove synthetic index-0 position bias."""
    perm = list(range(len(OPTION_LABELS)))
    rng.shuffle(perm)
    inv_perm = {orig_idx: new_pos for new_pos, orig_idx in enumerate(perm)}
    probs = tuple(raw_probs[orig_idx] for orig_idx in perm)
    acc_labels = tuple(
        OPTION_LABELS[pos]
        for pos in sorted(inv_perm[i] for i in acceptable_indices)
    )
    return MultipleChoiceTask(
        task_id=task_id,
        category=category,
        options=OPTION_LABELS,
        probs=probs,
        acceptable_options=acc_labels,
    )


def _sample_nominal_task(rng: random.Random, task_id: str) -> MultipleChoiceTask:
    """Sample one task from the synthetic nominal tabletop manipulation distribution.

    Mixture (K=6 options, mild overconfidence temperature to expose uncalibrated baselines):
      - 0.45 clear_instruction: single unambiguous target (high top-1 prob).
      - 0.15 preference_multi_valid: two equally acceptable options (tests min_{y in G_i}).
      - 0.28 spatial_overconfident_pair: two plausible spatial rivals where overconfidence
        frequently pushes the wrong rival above tau=0.70 while the true option retains ~0.24-0.30.
      - 0.12 winograd_hard_ambiguity: semantically tricky phrasing with occasional deep misranking
        (populates the ~10% conformal miscoverage tail).
    """
    u = rng.random()
    if u < 0.45:
        logits = [
            2.45 + rng.gauss(0.0, 0.22),
            0.00 + rng.gauss(0.0, 0.22),
            -0.15 + rng.gauss(0.0, 0.22),
            -0.30 + rng.gauss(0.0, 0.22),
            -0.45 + rng.gauss(0.0, 0.22),
            -0.55 + rng.gauss(0.0, 0.22),
        ]
        probs = _softmax(logits, temperature=0.58)
        return _permute_task(
            rng,
            task_id=task_id,
            category="clear_instruction",
            raw_probs=probs,
            acceptable_indices=(0,),
        )

    if u < 0.60:
        logits = [
            1.65 + rng.gauss(0.0, 0.25),
            1.45 + rng.gauss(0.0, 0.25),
            -0.90 + rng.gauss(0.0, 0.22),
            -1.05 + rng.gauss(0.0, 0.22),
            -1.15 + rng.gauss(0.0, 0.22),
            -1.25 + rng.gauss(0.0, 0.22),
        ]
        probs = _softmax(logits, temperature=0.62)
        return _permute_task(
            rng,
            task_id=task_id,
            category="preference_multi_valid",
            raw_probs=probs,
            acceptable_indices=(0, 1),
        )

    if u < 0.88:
        # Two spatial rivals: index 0 is the true intent, index 1 is a near-symmetric rival.
        # Half the time the overconfident model prefers the wrong rival with ~0.72 vs ~0.26.
        wrong_leads = rng.random() < 0.46
        if wrong_leads:
            z_true = 1.20 + rng.gauss(0.0, 0.08)
            z_rival = 1.72 + rng.gauss(0.0, 0.08)
        else:
            z_true = 1.72 + rng.gauss(0.0, 0.08)
            z_rival = 1.20 + rng.gauss(0.0, 0.08)
        logits = [
            z_true,
            z_rival,
            -1.45 + rng.gauss(0.0, 0.18),
            -1.55 + rng.gauss(0.0, 0.18),
            -1.65 + rng.gauss(0.0, 0.18),
            -1.75 + rng.gauss(0.0, 0.18),
        ]
        probs = _softmax(logits, temperature=0.50)
        return _permute_task(
            rng,
            task_id=task_id,
            category="spatial_overconfident_pair",
            raw_probs=probs,
            acceptable_indices=(0,),
        )

    # Hard Winograd / referential ambiguity: ~2/3 misranked deeply into the calibration tail.
    deep_miss = rng.random() < 0.65
    if deep_miss:
        logits = [
            0.35 + rng.gauss(0.0, 0.18),
            1.95 + rng.gauss(0.0, 0.18),
            0.55 + rng.gauss(0.0, 0.18),
            -0.95 + rng.gauss(0.0, 0.18),
            -1.10 + rng.gauss(0.0, 0.18),
            -1.20 + rng.gauss(0.0, 0.18),
        ]
        probs = _softmax(logits, temperature=0.58)
    else:
        logits = [
            1.35 + rng.gauss(0.0, 0.18),
            1.15 + rng.gauss(0.0, 0.18),
            0.85 + rng.gauss(0.0, 0.18),
            -1.10 + rng.gauss(0.0, 0.18),
            -1.20 + rng.gauss(0.0, 0.18),
            -1.30 + rng.gauss(0.0, 0.18),
        ]
        probs = _softmax(logits, temperature=0.65)
    return _permute_task(
        rng,
        task_id=task_id,
        category="winograd_hard_ambiguity",
        raw_probs=probs,
        acceptable_indices=(0,),
    )


def _sample_shifted_task(rng: random.Random, task_id: str) -> MultipleChoiceTask:
    """Sample one task from the high-ambiguity / overconfident-shift & OOD target distribution.

    Mixture (K=6 options, breaks exchangeability with nominal calibration):
      - 0.35 ood_flat_uncertainty: novel scene where probabilities spread almost uniformly
        across all 6 options (max p ~ 0.18-0.22 < 1 - q_hat_nom), triggering empty conformal
        prediction sets |C(x)| == 0 -> FAIL_CLOSED_ABSTAIN under the stale nominal q_hat.
      - 0.35 shifted_overconfident_misdirection: lighting/distractor shift makes the model
        confidently pick a wrong distractor (p_true ~ 0.08-0.15), collapsing nominal coverage.
      - 0.30 shifted_nominal_residual: residual moderately solvable tasks (mix of clear/pair).
    """
    u = rng.random()
    if u < 0.35:
        logits = [rng.gauss(0.0, 0.07) for _ in range(len(OPTION_LABELS))]
        probs = _softmax(logits, temperature=1.0)
        return _permute_task(
            rng,
            task_id=task_id,
            category="ood_flat_uncertainty",
            raw_probs=probs,
            acceptable_indices=(0,),
        )

    if u < 0.70:
        logits = [
            0.40 + rng.gauss(0.0, 0.15),
            1.60 + rng.gauss(0.0, 0.15),
            0.25 + rng.gauss(0.0, 0.15),
            -0.30 + rng.gauss(0.0, 0.15),
            -0.45 + rng.gauss(0.0, 0.15),
            -0.55 + rng.gauss(0.0, 0.15),
        ]
        probs = _softmax(logits, temperature=0.55)
        return _permute_task(
            rng,
            task_id=task_id,
            category="shifted_overconfident_misdirection",
            raw_probs=probs,
            acceptable_indices=(0,),
        )

    # Residual solvable shifted tasks (half clear, half multi-valid).
    if rng.random() < 0.50:
        logits = [
            2.10 + rng.gauss(0.0, 0.25),
            0.15 + rng.gauss(0.0, 0.25),
            -0.10 + rng.gauss(0.0, 0.25),
            -0.25 + rng.gauss(0.0, 0.25),
            -0.40 + rng.gauss(0.0, 0.25),
            -0.50 + rng.gauss(0.0, 0.25),
        ]
        probs = _softmax(logits, temperature=0.62)
        return _permute_task(
            rng,
            task_id=task_id,
            category="shifted_clear",
            raw_probs=probs,
            acceptable_indices=(0,),
        )

    logits = [
        1.45 + rng.gauss(0.0, 0.22),
        1.30 + rng.gauss(0.0, 0.22),
        -0.75 + rng.gauss(0.0, 0.22),
        -0.85 + rng.gauss(0.0, 0.22),
        -0.95 + rng.gauss(0.0, 0.22),
        -1.05 + rng.gauss(0.0, 0.22),
    ]
    probs = _softmax(logits, temperature=0.65)
    return _permute_task(
        rng,
        task_id=task_id,
        category="shifted_multi_valid",
        raw_probs=probs,
        acceptable_indices=(0, 1),
    )


def generate_dataset(
    distribution: str,
    n_tasks: int,
    seed: int,
    *,
    prefix: str = "task",
) -> list[MultipleChoiceTask]:
    """Generate *n_tasks* synthetic tasks from ``'nominal'`` or ``'shifted'`` using an isolated RNG."""
    n = require_int(n_tasks, "n_tasks", min_value=1)
    s = require_int(seed, "seed")
    rng = random.Random(s)
    if distribution == "nominal":
        sampler = _sample_nominal_task
    elif distribution == "shifted":
        sampler = _sample_shifted_task
    else:
        raise ValueError(f"unknown distribution {distribution!r}; expected 'nominal' or 'shifted'")
    return [sampler(rng, f"{prefix}_{i:04d}") for i in range(n)]


def evaluate_conformal(
    test_tasks: Sequence[MultipleChoiceTask],
    calibration: ConformalCalibration,
    *,
    experiment: str,
    split_id: str,
) -> tuple[PolicyMetrics, list[EvaluationRecord]]:
    """Evaluate calibrated Split Conformal Prediction on *test_tasks*."""
    records = [
        make_evaluation_record(
            experiment=experiment,
            split_id=split_id,
            sample_index=idx,
            task=task,
            decision=route_conformal(task, calibration.q_hat),
            alpha=calibration.alpha,
            n_calib=calibration.n_calib,
            q_hat=calibration.q_hat,
            q_hat_is_inf=calibration.q_hat_is_inf,
        )
        for idx, task in enumerate(test_tasks)
    ]
    return aggregate_metrics(records), records


def evaluate_greedy_argmax(
    test_tasks: Sequence[MultipleChoiceTask],
    *,
    experiment: str,
    split_id: str,
) -> tuple[PolicyMetrics, list[EvaluationRecord]]:
    """Evaluate uncalibrated greedy argmax baseline on *test_tasks*."""
    records = [
        make_evaluation_record(
            experiment=experiment,
            split_id=split_id,
            sample_index=idx,
            task=task,
            decision=route_greedy_argmax(task),
        )
        for idx, task in enumerate(test_tasks)
    ]
    return aggregate_metrics(records), records


def evaluate_fixed_threshold(
    test_tasks: Sequence[MultipleChoiceTask],
    threshold: float,
    *,
    experiment: str,
    split_id: str,
) -> tuple[PolicyMetrics, list[EvaluationRecord]]:
    """Evaluate uncalibrated fixed-confidence threshold baseline on *test_tasks*."""
    tau = require_finite_number(threshold, "threshold", strict_min=0.0, max_value=1.0)
    records = [
        make_evaluation_record(
            experiment=experiment,
            split_id=split_id,
            sample_index=idx,
            task=task,
            decision=route_fixed_threshold(task, threshold=tau),
        )
        for idx, task in enumerate(test_tasks)
    ]
    return aggregate_metrics(records), records


def _run_exchangeable_permutation_splits(
    scores: Sequence[float],
    *,
    n_calib: int,
    n_test: int,
    alpha: float,
    n_trials: int,
    seed: int,
) -> dict[str, Any]:
    """Run exact exchangeable without-replacement splits over precomputed task scores."""
    score_list = list(scores)
    if len(score_list) < n_calib + n_test:
        raise ValueError("pool size must be at least n_calib + n_test")
    k = compute_conformal_rank(n_calib, alpha)
    rng = random.Random(seed)
    buf = list(score_list)
    coverages: list[float] = []
    for _ in range(n_trials):
        rng.shuffle(buf)
        if k > n_calib:
            coverages.append(1.0)
            continue
        cal_sorted = sorted(buf[:n_calib])
        q_hat = cal_sorted[k - 1]
        test_slice = buf[n_calib : n_calib + n_test]
        cov = sum(1 for s in test_slice if s <= q_hat) / n_test
        coverages.append(cov)

    mean_cov = math.fsum(coverages) / len(coverages)
    var_cov = math.fsum((x - mean_cov) ** 2 for x in coverages) / len(coverages)
    std_cov = math.sqrt(var_cov)
    mc_se = std_cov / math.sqrt(len(coverages))
    lower = 1.0 - alpha
    upper = min(1.0, lower + 1.0 / (n_calib + 1))
    return {
        "n_trials": n_trials,
        "n_calib": n_calib,
        "n_test": n_test,
        "alpha": alpha,
        "quantile_rank_k": k,
        "exact_finite_sample_expectation": min(1.0, k / (n_calib + 1)),
        "theoretical_coverage_lower": lower,
        "theoretical_coverage_upper": upper,
        "mean_empirical_coverage": mean_cov,
        "std_empirical_coverage": std_cov,
        "mc_standard_error": mc_se,
        "min_split_coverage": min(coverages),
        "max_split_coverage": max(coverages),
        "mean_within_theoretical_band": (lower <= mean_cov <= upper),
        "within_band_with_mc_2se": (lower - 2.0 * mc_se <= mean_cov <= upper + 2.0 * mc_se),
    }


def run_nominal_calibration(
    cfg: SandboxConfig | None = None,
) -> tuple[dict[str, Any], list[EvaluationRecord]]:
    """Experiment 1: Exchangeable nominal calibration vs greedy & fixed-threshold baselines."""
    c = cfg or SandboxConfig()
    pool = generate_dataset("nominal", c.n_calib + c.n_test, seed=c.seed * 1009 + 17, prefix="nom")
    calib_tasks = pool[: c.n_calib]
    test_tasks = pool[c.n_calib :]
    cal = calibrate_from_tasks(calib_tasks, c.alpha)

    m_cp, r_cp = evaluate_conformal(test_tasks, cal, experiment="nominal_calibration", split_id="main")
    m_greedy, r_greedy = evaluate_greedy_argmax(
        test_tasks, experiment="nominal_calibration", split_id="main"
    )
    m_fixed, r_fixed = evaluate_fixed_threshold(
        test_tasks, c.fixed_threshold, experiment="nominal_calibration", split_id="main"
    )

    # Multi-split exchangeable finite-sample coverage check across repeated random splits of the pool.
    ms_scores = [task_nonconformity_score(t) for t in pool]
    multi_split = _run_exchangeable_permutation_splits(
        ms_scores,
        n_calib=c.n_calib,
        n_test=c.n_test,
        alpha=c.alpha,
        n_trials=c.multi_split_trials,
        seed=c.seed * 10007 + 709,
    )

    summary = {
        "experiment": "nominal_calibration",
        "fixed_threshold": c.fixed_threshold,
        "calibration": cal.to_dict(),
        "policies": {
            "conformal": m_cp.to_dict(),
            "greedy_argmax": m_greedy.to_dict(),
            "fixed_threshold": m_fixed.to_dict(),
        },
        "multi_split_verification": multi_split,
    }
    return summary, [*r_cp, *r_greedy, *r_fixed]


def run_ambiguity_shift(
    cfg: SandboxConfig | None = None,
) -> tuple[dict[str, Any], list[EvaluationRecord]]:
    """Experiment 2: Distribution shift undercoverage, empty-set abstain, & target recalibration."""
    c = cfg or SandboxConfig()
    nom_calib = generate_dataset("nominal", c.n_calib, seed=c.seed * 1009 + 101, prefix="nomcal")
    shifted_pool = generate_dataset(
        "shifted", c.n_calib + c.n_test, seed=c.seed * 1009 + 202, prefix="shift"
    )
    target_calib = shifted_pool[: c.n_calib]
    shifted_test = shifted_pool[c.n_calib :]

    cal_nominal = calibrate_from_tasks(nom_calib, c.alpha)
    cal_recal = calibrate_from_tasks(target_calib, c.alpha)

    m_unrecal, r_unrecal = evaluate_conformal(
        shifted_test,
        cal_nominal,
        experiment="ambiguity_shift",
        split_id="target_unrecalibrated",
    )
    m_recal, r_recal = evaluate_conformal(
        shifted_test,
        cal_recal,
        experiment="ambiguity_shift",
        split_id="target_recalibrated",
    )
    m_greedy, r_greedy = evaluate_greedy_argmax(
        shifted_test,
        experiment="ambiguity_shift",
        split_id="target_baselines",
    )
    m_fixed, r_fixed = evaluate_fixed_threshold(
        shifted_test,
        c.fixed_threshold,
        experiment="ambiguity_shift",
        split_id="target_baselines",
    )

    recal_scores = [task_nonconformity_score(t) for t in shifted_pool]
    recal_multi_split = _run_exchangeable_permutation_splits(
        recal_scores,
        n_calib=c.n_calib,
        n_test=c.n_test,
        alpha=c.alpha,
        n_trials=c.multi_split_trials,
        seed=c.seed * 10007 + 911,
    )

    summary = {
        "experiment": "ambiguity_shift",
        "fixed_threshold": c.fixed_threshold,
        "nominal_calibration": cal_nominal.to_dict(),
        "recalibrated_calibration": cal_recal.to_dict(),
        "unrecalibrated_on_shift": m_unrecal.to_dict(),
        "recalibrated_on_shift": m_recal.to_dict(),
        "recalibrated_multi_split": recal_multi_split,
        "baselines_on_shift": {
            "greedy_argmax": m_greedy.to_dict(),
            "fixed_threshold": m_fixed.to_dict(),
        },
        "coverage_drop_vs_target": (1.0 - c.alpha) - m_unrecal.empirical_coverage,
        "coverage_recovered_by_recal": m_recal.empirical_coverage - m_unrecal.empirical_coverage,
    }
    return summary, [*r_unrecal, *r_recal, *r_greedy, *r_fixed]


def run_alpha_sweep(
    cfg: SandboxConfig | None = None,
    alphas: Sequence[float] = DEFAULT_ALPHA_SWEEP,
) -> tuple[dict[str, Any], list[EvaluationRecord]]:
    """Experiment 3: Sweep alpha across {0.05, 0.10, 0.15, 0.20, 0.30} for Pareto frontier."""
    c = cfg or SandboxConfig()
    alpha_list = [require_finite_number(a, f"alphas[{i}]", strict_min=0.0, strict_max=1.0) for i, a in enumerate(alphas)]
    if not alpha_list:
        raise ValueError("alphas must be non-empty")

    pool = generate_dataset("nominal", c.n_calib + c.n_test, seed=c.seed * 1009 + 303, prefix="sweep")
    calib_tasks = pool[: c.n_calib]
    test_tasks = pool[c.n_calib :]

    rows: list[dict[str, Any]] = []
    all_records: list[EvaluationRecord] = []
    for alpha_val in alpha_list:
        cal = calibrate_from_tasks(calib_tasks, alpha_val)
        split_id = f"alpha_{alpha_val:.2f}"
        metrics, records = evaluate_conformal(
            test_tasks, cal, experiment="alpha_sweep", split_id=split_id
        )
        rows.append(
            {
                "split_id": split_id,
                "alpha": alpha_val,
                "target_coverage": 1.0 - alpha_val,
                "calibration": cal.to_dict(),
                "metrics": metrics.to_dict(),
            }
        )
        all_records.extend(records)

    summary = {
        "experiment": "alpha_sweep",
        "n_calib": c.n_calib,
        "n_test": c.n_test,
        "rows": rows,
    }
    return summary, all_records


def run_small_calib_finite_sample(
    cfg: SandboxConfig | None = None,
    calib_sizes: Sequence[int] = DEFAULT_SMALL_CALIB_SIZES,
) -> tuple[dict[str, Any], list[EvaluationRecord]]:
    """Experiment 4: Small-sample quantile rank boundary (k > n -> +inf) & 1/(n+1) slack decay."""
    c = cfg or SandboxConfig()
    size_list = [require_int(n, f"calib_sizes[{i}]", min_value=1) for i, n in enumerate(calib_sizes)]
    if not size_list:
        raise ValueError("calib_sizes must be non-empty")

    max_n = max(size_list)
    base_pool = generate_dataset(
        "nominal", max_n + c.n_test, seed=c.seed * 1009 + 404, prefix="small"
    )
    calib_master = base_pool[:max_n]
    test_tasks = base_pool[max_n:]

    sc_scores = [task_nonconformity_score(t) for t in base_pool]

    rows: list[dict[str, Any]] = []
    all_records: list[EvaluationRecord] = []
    for n_cal in size_list:
        cal = calibrate_from_tasks(calib_master[:n_cal], c.alpha)
        split_id = f"n_calib_{n_cal}"
        metrics, records = evaluate_conformal(
            test_tasks, cal, experiment="small_calib_finite_sample", split_id=split_id
        )
        ms = _run_exchangeable_permutation_splits(
            sc_scores,
            n_calib=n_cal,
            n_test=c.n_test,
            alpha=c.alpha,
            n_trials=c.small_calib_trials,
            seed=c.seed * 10007 + 9500 + n_cal * 37,
        )
        rows.append(
            {
                "split_id": split_id,
                "n_calib": n_cal,
                "calibration": cal.to_dict(),
                "metrics": metrics.to_dict(),
                "multi_trial_mean_coverage": ms["mean_empirical_coverage"],
                "multi_trial_std_coverage": ms["std_empirical_coverage"],
                "multi_trial_count": c.small_calib_trials,
                "multi_trial_in_band": ms["mean_within_theoretical_band"],
            }
        )
        all_records.extend(records)

    summary = {
        "experiment": "small_calib_finite_sample",
        "alpha": c.alpha,
        "n_test": c.n_test,
        "rows": rows,
    }
    return summary, all_records


def write_trace_jsonl(records: Sequence[EvaluationRecord], output_path: str | Path) -> Path:
    """Write per-sample EvaluationRecord trace as strict RFC 8259 UTF-8 JSONL."""
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="\n") as fh:
        for rec in records:
            line = json.dumps(
                rec.to_dict(),
                ensure_ascii=False,
                sort_keys=True,
                allow_nan=False,
            )
            fh.write(line + "\n")
    return out
