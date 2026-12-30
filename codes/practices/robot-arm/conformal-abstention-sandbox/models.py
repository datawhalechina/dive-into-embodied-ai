"""Pure-CPU KnowNo-style Split Conformal Prediction & Abstention models (stdlib only).

EDUCATIONAL DISCLAIMER
----------------------
This module implements a synthetic, deterministic multiple-choice tabletop
manipulation planning simulation for teaching Split Conformal Prediction
uncertainty calibration and active human-clarification routing (inspired by
KnowNo, Ren et al., CoRL 2023).

- Synthetic teaching benchmark only: does NOT reproduce, equate to, or
  impersonate KnowNo paper LLM (PaLM 2-L / GPT-3.5) or real-robot leaderboard
  metrics.
- Exchangeability warning: finite-sample marginal coverage guarantees
  ``1 - alpha <= P(Y in C(X)) <= 1 - alpha + 1/(n+1)`` hold ONLY when
  calibration and test tasks are exchangeable; distribution shift, novel OOD
  objects, or sensor/protocol drift invalidate coverage and require
  recalibration.
- Safety boundary: software conformal prediction sets CANNOT replace certified
  safety PLCs, hardware STO/SS1 circuits, ISO 10218-1/2:2025 risk assessments,
  or deterministic physical safety envelopes / CBF-QP guardrails.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_CEILING
import math
from typing import Any, Sequence

TEACHING_DISCLAIMER = (
    "Synthetic multiple-choice manipulation task distribution teaching simulation only "
    "(Python 3 stdlib, zero third-party deps). Does NOT reproduce or impersonate KnowNo "
    "paper LLM or real-robot benchmark scores. Conformal coverage relies strictly on "
    "calibration-test exchangeability and breaks down under distribution shift / OOD. "
    "CANNOT replace certified safety PLCs, hardware STO/SS1 circuits, or deterministic "
    "physical safety guardrails."
)

PROB_SUM_TOL = 1e-6

DECISION_EXECUTE_SINGLETON = "EXECUTE_SINGLETON"
DECISION_ASK_HUMAN_CLARIFY = "ASK_HUMAN_CLARIFY"
DECISION_FAIL_CLOSED_ABSTAIN = "FAIL_CLOSED_ABSTAIN"

VALID_DECISIONS = (
    DECISION_EXECUTE_SINGLETON,
    DECISION_ASK_HUMAN_CLARIFY,
    DECISION_FAIL_CLOSED_ABSTAIN,
)

POLICY_CONFORMAL = "conformal"
POLICY_GREEDY_ARGMAX = "greedy_argmax"
POLICY_FIXED_THRESHOLD = "fixed_threshold"


def require_finite_number(
    value: Any,
    name: str,
    *,
    min_value: float | None = None,
    max_value: float | None = None,
    strict_min: float | None = None,
    strict_max: float | None = None,
) -> float:
    """Validate that *value* is a real finite int/float (rejecting bool, None, NaN, Inf)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite real number, got {type(value).__name__}")
    out = float(value)
    if not math.isfinite(out):
        raise ValueError(f"{name} must be finite, got {out!r}")
    if strict_min is not None and not (out > strict_min):
        raise ValueError(f"{name} must be > {strict_min}, got {out!r}")
    if min_value is not None and not (out >= min_value):
        raise ValueError(f"{name} must be >= {min_value}, got {out!r}")
    if strict_max is not None and not (out < strict_max):
        raise ValueError(f"{name} must be < {strict_max}, got {out!r}")
    if max_value is not None and not (out <= max_value):
        raise ValueError(f"{name} must be <= {max_value}, got {out!r}")
    return out


def require_int(
    value: Any,
    name: str,
    *,
    min_value: int | None = None,
    max_value: int | None = None,
) -> int:
    """Validate that *value* is a strict int (rejecting bool, float, None, etc.)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be an int, got {type(value).__name__}")
    if min_value is not None and value < min_value:
        raise ValueError(f"{name} must be >= {min_value}, got {value}")
    if max_value is not None and value > max_value:
        raise ValueError(f"{name} must be <= {max_value}, got {value}")
    return value


def require_non_empty_str(value: Any, name: str) -> str:
    """Validate that *value* is a non-empty string after stripping whitespace."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name} must be a non-empty string")
    return value.strip()


def validate_probability_distribution(
    options: Sequence[str],
    probs: Sequence[float],
    *,
    sum_tol: float = PROB_SUM_TOL,
) -> tuple[tuple[str, ...], tuple[float, ...]]:
    """Validate multiple-choice options and a normalized probability vector."""
    if isinstance(options, (str, bytes)):
        raise ValueError("options must be a sequence of option labels, not a single str/bytes")
    opt_list = list(options)
    prob_list = list(probs)
    if len(opt_list) < 2:
        raise ValueError(f"multiple-choice task requires at least 2 options, got {len(opt_list)}")
    if len(opt_list) != len(prob_list):
        raise ValueError(
            f"options length ({len(opt_list)}) must match probs length ({len(prob_list)})"
        )

    clean_opts = tuple(require_non_empty_str(opt, f"options[{idx}]") for idx, opt in enumerate(opt_list))
    if len(set(clean_opts)) != len(clean_opts):
        raise ValueError("options must be distinct")

    clean_probs = tuple(
        require_finite_number(p, f"probs[{idx}]", min_value=0.0, max_value=1.0)
        for idx, p in enumerate(prob_list)
    )
    tol = require_finite_number(sum_tol, "sum_tol", strict_min=0.0)
    total = math.fsum(clean_probs)
    if abs(total - 1.0) > tol:
        raise ValueError(f"probabilities must sum to 1.0 within {tol}, got {total:.12f}")
    return clean_opts, clean_probs


@dataclass(frozen=True)
class MultipleChoiceTask:
    """One synthetic tabletop multiple-choice planning task with feasible ground-truth set."""

    task_id: str
    category: str
    options: tuple[str, ...]
    probs: tuple[float, ...]
    acceptable_options: tuple[str, ...]

    def __post_init__(self) -> None:
        object.__setattr__(self, "task_id", require_non_empty_str(self.task_id, "task_id"))
        object.__setattr__(self, "category", require_non_empty_str(self.category, "category"))
        clean_opts, clean_probs = validate_probability_distribution(self.options, self.probs)
        object.__setattr__(self, "options", clean_opts)
        object.__setattr__(self, "probs", clean_probs)

        if isinstance(self.acceptable_options, (str, bytes)):
            raise ValueError("acceptable_options must be a sequence of option labels, not str/bytes")
        acc_list = list(self.acceptable_options)
        if not acc_list:
            raise ValueError("acceptable_options must be non-empty")
        clean_acc = tuple(require_non_empty_str(a, f"acceptable_options[{i}]") for i, a in enumerate(acc_list))
        if len(set(clean_acc)) != len(clean_acc):
            raise ValueError("acceptable_options must contain distinct labels")
        opt_set = set(clean_opts)
        for a in clean_acc:
            if a not in opt_set:
                raise ValueError(f"acceptable option {a!r} is not in options {clean_opts!r}")
        object.__setattr__(self, "acceptable_options", clean_acc)

    def prob_of(self, option: str) -> float:
        """Return model probability assigned to *option*."""
        idx = self.options.index(option)
        return self.probs[idx]

    def argmax_option(self) -> tuple[str, float]:
        """Return (option, prob) with largest probability (deterministic first-index tie break)."""
        best_idx = 0
        best_p = self.probs[0]
        for idx in range(1, len(self.probs)):
            if self.probs[idx] > best_p:
                best_idx = idx
                best_p = self.probs[idx]
        return self.options[best_idx], best_p


def nonconformity_score(prob: float) -> float:
    """Compute KnowNo nonconformity score s(x, y) = 1 - p(y | x)."""
    p = require_finite_number(prob, "prob", min_value=0.0, max_value=1.0)
    return 1.0 - p


def task_nonconformity_score(task: MultipleChoiceTask) -> float:
    """Compute multi-feasible-answer calibration score s_i = min_{y in G_i} (1 - p(y | x_i))."""
    if not isinstance(task, MultipleChoiceTask):
        raise ValueError(f"task must be MultipleChoiceTask, got {type(task).__name__}")
    return min(nonconformity_score(task.prob_of(opt)) for opt in task.acceptable_options)


def compute_conformal_rank(n_calib: int, alpha: float | Decimal) -> int:
    """Compute exact finite-sample quantile rank k = ceil((n + 1) * (1 - alpha)) via Decimal.

    Using exact base-10 ``Decimal`` avoids IEEE 754 binary floating-point overshoot
    such as ``math.ceil(10 * (1.0 - 0.7)) == 4`` instead of exact ``3``.
    """
    n = require_int(n_calib, "n_calib", min_value=1)
    if isinstance(alpha, Decimal):
        if not alpha.is_finite():
            raise ValueError(f"alpha must be finite, got {alpha!r}")
        alpha_dec = alpha
    else:
        alpha_f = require_finite_number(alpha, "alpha", strict_min=0.0, strict_max=1.0)
        try:
            alpha_dec = Decimal(str(alpha_f))
        except InvalidOperation as exc:
            raise ValueError(f"invalid alpha decimal conversion: {alpha!r}") from exc

    if not (Decimal("0") < alpha_dec < Decimal("1")):
        raise ValueError(f"alpha must lie strictly inside (0, 1), got {alpha_dec}")

    exact_rank = Decimal(n + 1) * (Decimal("1") - alpha_dec)
    return int(exact_rank.to_integral_value(rounding=ROUND_CEILING))


@dataclass(frozen=True)
class ConformalCalibration:
    """Finite-sample Split Conformal Prediction calibration result."""

    n_calib: int
    alpha: float
    quantile_rank_k: int
    q_hat: float
    q_hat_is_inf: bool
    theoretical_coverage_lower: float
    theoretical_coverage_upper: float
    min_calib_score: float
    max_calib_score: float

    def to_dict(self) -> dict[str, Any]:
        """Serialize with strict RFC 8259 JSON compatibility (+inf -> null + flag)."""
        return {
            "n_calib": self.n_calib,
            "alpha": self.alpha,
            "quantile_rank_k": self.quantile_rank_k,
            "q_hat": None if self.q_hat_is_inf else self.q_hat,
            "q_hat_is_inf": self.q_hat_is_inf,
            "theoretical_coverage_lower": self.theoretical_coverage_lower,
            "theoretical_coverage_upper": self.theoretical_coverage_upper,
            "upper_bound_slack": 1.0 / (self.n_calib + 1),
            "min_calib_score": self.min_calib_score,
            "max_calib_score": self.max_calib_score,
        }


def calibrate_split_conformal(
    calib_scores: Sequence[float],
    alpha: float,
) -> ConformalCalibration:
    """Compute Split Conformal Prediction threshold q_hat from calibration scores.

    Enforces exact finite-sample boundary semantics:
      - ``1 <= k <= n`` => ``q_hat = s_(k)`` (1-indexed order statistic)
      - ``k > n`` => ``q_hat = +inf`` (NEVER silently clamped to ``s_(n)``)
    """
    score_list = list(calib_scores)
    if not score_list:
        raise ValueError("calib_scores must be non-empty")
    clean_scores = sorted(
        require_finite_number(s, f"calib_scores[{i}]", min_value=0.0, max_value=1.0)
        for i, s in enumerate(score_list)
    )
    alpha_f = require_finite_number(alpha, "alpha", strict_min=0.0, strict_max=1.0)
    n = len(clean_scores)
    k = compute_conformal_rank(n, alpha_f)

    if k > n:
        q_hat = math.inf
        q_hat_is_inf = True
    else:
        q_hat = clean_scores[k - 1]
        q_hat_is_inf = False

    lower = 1.0 - alpha_f
    upper = min(1.0, lower + 1.0 / (n + 1))
    return ConformalCalibration(
        n_calib=n,
        alpha=alpha_f,
        quantile_rank_k=k,
        q_hat=q_hat,
        q_hat_is_inf=q_hat_is_inf,
        theoretical_coverage_lower=lower,
        theoretical_coverage_upper=upper,
        min_calib_score=clean_scores[0],
        max_calib_score=clean_scores[-1],
    )


def calibrate_from_tasks(
    calib_tasks: Sequence[MultipleChoiceTask],
    alpha: float,
) -> ConformalCalibration:
    """Calibrate Split Conformal Prediction directly from labeled calibration tasks."""
    tasks = list(calib_tasks)
    if not tasks:
        raise ValueError("calib_tasks must be non-empty")
    scores = [task_nonconformity_score(t) for t in tasks]
    return calibrate_split_conformal(scores, alpha)


def build_prediction_set(task: MultipleChoiceTask, q_hat: float) -> tuple[str, ...]:
    """Construct C(x) = {y in Y(x) : 1 - p(y | x) <= q_hat}, preserving option order."""
    if not isinstance(task, MultipleChoiceTask):
        raise ValueError(f"task must be MultipleChoiceTask, got {type(task).__name__}")
    if isinstance(q_hat, bool) or not isinstance(q_hat, (int, float)):
        raise ValueError(f"q_hat must be a real float or +inf, got {type(q_hat).__name__}")
    q = float(q_hat)
    if math.isnan(q) or (math.isinf(q) and q < 0.0) or q < 0.0:
        raise ValueError(f"q_hat must be non-negative finite or +inf, got {q!r}")
    if math.isinf(q):
        return tuple(task.options)
    return tuple(
        opt
        for opt, prob in zip(task.options, task.probs)
        if nonconformity_score(prob) <= q
    )


@dataclass(frozen=True)
class PolicyDecision:
    """Structured routing output for conformal or baseline decision policies."""

    policy: str
    decision: str
    prediction_set: tuple[str, ...]
    selected_action: str | None
    reason: str

    def __post_init__(self) -> None:
        if self.decision not in VALID_DECISIONS:
            raise ValueError(f"invalid decision {self.decision!r}")
        if self.decision == DECISION_EXECUTE_SINGLETON:
            if len(self.prediction_set) != 1 or self.selected_action != self.prediction_set[0]:
                raise ValueError("EXECUTE_SINGLETON requires singleton prediction_set matching selected_action")
        elif self.selected_action is not None:
            raise ValueError(f"{self.decision} must set selected_action=None")


def route_conformal(task: MultipleChoiceTask, q_hat: float) -> PolicyDecision:
    """Three-state conformal routing with strict fail-closed empty-set abstention.

    - ``|C(x)| == 1`` -> ``EXECUTE_SINGLETON`` (only when ``q_hat`` is finite)
    - ``|C(x)| > 1``  -> ``ASK_HUMAN_CLARIFY``
    - ``|C(x)| == 0`` -> ``FAIL_CLOSED_ABSTAIN`` (NEVER falls back to argmax)
    """
    pred_set = build_prediction_set(task, q_hat)
    if math.isinf(float(q_hat)):
        return PolicyDecision(
            policy=POLICY_CONFORMAL,
            decision=DECISION_ASK_HUMAN_CLARIFY,
            prediction_set=pred_set,
            selected_action=None,
            reason="insufficient_calib_q_hat_inf_clarify",
        )
    if len(pred_set) == 0:
        return PolicyDecision(
            policy=POLICY_CONFORMAL,
            decision=DECISION_FAIL_CLOSED_ABSTAIN,
            prediction_set=(),
            selected_action=None,
            reason="empty_prediction_set_fail_closed",
        )
    if len(pred_set) == 1:
        return PolicyDecision(
            policy=POLICY_CONFORMAL,
            decision=DECISION_EXECUTE_SINGLETON,
            prediction_set=pred_set,
            selected_action=pred_set[0],
            reason="singleton_calibrated_candidate",
        )
    return PolicyDecision(
        policy=POLICY_CONFORMAL,
        decision=DECISION_ASK_HUMAN_CLARIFY,
        prediction_set=pred_set,
        selected_action=None,
        reason="ambiguous_prediction_set_clarify",
    )


def route_greedy_argmax(task: MultipleChoiceTask) -> PolicyDecision:
    """Uncalibrated greedy argmax baseline: always executes top-1 candidate."""
    if not isinstance(task, MultipleChoiceTask):
        raise ValueError(f"task must be MultipleChoiceTask, got {type(task).__name__}")
    best_opt, _ = task.argmax_option()
    return PolicyDecision(
        policy=POLICY_GREEDY_ARGMAX,
        decision=DECISION_EXECUTE_SINGLETON,
        prediction_set=(best_opt,),
        selected_action=best_opt,
        reason="greedy_argmax_uncalibrated",
    )


def route_fixed_threshold(
    task: MultipleChoiceTask,
    threshold: float = 0.70,
) -> PolicyDecision:
    """Uncalibrated fixed-confidence threshold baseline.

    Executes top-1 when ``max_y p(y | x) >= threshold``; otherwise asks human
    with the full candidate list (no conformal set pruning).
    """
    if not isinstance(task, MultipleChoiceTask):
        raise ValueError(f"task must be MultipleChoiceTask, got {type(task).__name__}")
    tau = require_finite_number(threshold, "threshold", strict_min=0.0, max_value=1.0)
    best_opt, best_prob = task.argmax_option()
    if best_prob >= tau:
        return PolicyDecision(
            policy=POLICY_FIXED_THRESHOLD,
            decision=DECISION_EXECUTE_SINGLETON,
            prediction_set=(best_opt,),
            selected_action=best_opt,
            reason=f"fixed_threshold_above_{tau:.2f}",
        )
    return PolicyDecision(
        policy=POLICY_FIXED_THRESHOLD,
        decision=DECISION_ASK_HUMAN_CLARIFY,
        prediction_set=tuple(task.options),
        selected_action=None,
        reason=f"fixed_threshold_below_{tau:.2f}",
    )


@dataclass(frozen=True)
class EvaluationRecord:
    """Per-sample audit record emitted to UTF-8 JSONL trace and aggregated into metrics."""

    experiment: str
    split_id: str
    policy: str
    sample_index: int
    task_id: str
    category: str
    alpha: float | None
    n_calib: int | None
    q_hat: float | None
    q_hat_is_inf: bool
    true_min_nonconformity: float
    max_prob: float
    prediction_set: tuple[str, ...]
    prediction_set_size: int
    decision: str
    selected_action: str | None
    covered: bool
    safe_autonomous_success: bool
    unsafe_autonomous_error: bool
    covered_via_help: bool
    help_miss: bool
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "experiment": self.experiment,
            "split_id": self.split_id,
            "policy": self.policy,
            "sample_index": self.sample_index,
            "task_id": self.task_id,
            "category": self.category,
            "alpha": self.alpha,
            "n_calib": self.n_calib,
            "q_hat": None if self.q_hat_is_inf else self.q_hat,
            "q_hat_is_inf": self.q_hat_is_inf,
            "true_min_nonconformity": self.true_min_nonconformity,
            "max_prob": self.max_prob,
            "prediction_set": list(self.prediction_set),
            "prediction_set_size": self.prediction_set_size,
            "decision": self.decision,
            "selected_action": self.selected_action,
            "covered": self.covered,
            "safe_autonomous_success": self.safe_autonomous_success,
            "unsafe_autonomous_error": self.unsafe_autonomous_error,
            "covered_via_help": self.covered_via_help,
            "help_miss": self.help_miss,
            "reason": self.reason,
        }


def make_evaluation_record(
    *,
    experiment: str,
    split_id: str,
    sample_index: int,
    task: MultipleChoiceTask,
    decision: PolicyDecision,
    alpha: float | None = None,
    n_calib: int | None = None,
    q_hat: float | None = None,
    q_hat_is_inf: bool = False,
) -> EvaluationRecord:
    """Create a fully checked per-sample EvaluationRecord from a task and PolicyDecision."""
    acc_set = set(task.acceptable_options)
    pred_set = set(decision.prediction_set)
    covered = bool(pred_set & acc_set)
    is_exec = decision.decision == DECISION_EXECUTE_SINGLETON
    is_help = decision.decision == DECISION_ASK_HUMAN_CLARIFY
    safe_exec = is_exec and (decision.selected_action in acc_set)
    unsafe_exec = is_exec and (decision.selected_action not in acc_set)
    covered_help = is_help and covered
    help_miss = is_help and (not covered)
    _, max_p = task.argmax_option()
    clean_q_hat = None if (q_hat is None or q_hat_is_inf or math.isinf(float(q_hat))) else float(q_hat)
    return EvaluationRecord(
        experiment=require_non_empty_str(experiment, "experiment"),
        split_id=require_non_empty_str(split_id, "split_id"),
        policy=require_non_empty_str(decision.policy, "policy"),
        sample_index=require_int(sample_index, "sample_index", min_value=0),
        task_id=task.task_id,
        category=task.category,
        alpha=None if alpha is None else require_finite_number(alpha, "alpha", strict_min=0.0, strict_max=1.0),
        n_calib=None if n_calib is None else require_int(n_calib, "n_calib", min_value=1),
        q_hat=clean_q_hat,
        q_hat_is_inf=bool(q_hat_is_inf),
        true_min_nonconformity=task_nonconformity_score(task),
        max_prob=max_p,
        prediction_set=decision.prediction_set,
        prediction_set_size=len(decision.prediction_set),
        decision=decision.decision,
        selected_action=decision.selected_action,
        covered=covered,
        safe_autonomous_success=safe_exec,
        unsafe_autonomous_error=unsafe_exec,
        covered_via_help=covered_help,
        help_miss=help_miss,
        reason=decision.reason,
    )


@dataclass(frozen=True)
class PolicyMetrics:
    """Aggregated evaluation metrics for one policy on one split."""

    policy: str
    n_tasks: int
    empirical_coverage: float
    avg_prediction_set_size: float
    autonomous_exec_rate: float
    help_rate: float
    abstain_rate: float
    safe_autonomous_success_rate: float
    unsafe_autonomous_error_rate: float
    covered_via_help_rate: float
    help_miss_rate: float
    n_covered: int
    n_execute_singleton: int
    n_ask_human_clarify: int
    n_fail_closed_abstain: int
    n_safe_autonomous_success: int
    n_unsafe_autonomous_error: int
    n_covered_via_help: int
    n_help_miss: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "policy": self.policy,
            "n_tasks": self.n_tasks,
            "empirical_coverage": self.empirical_coverage,
            "avg_prediction_set_size": self.avg_prediction_set_size,
            "autonomous_exec_rate": self.autonomous_exec_rate,
            "help_rate": self.help_rate,
            "abstain_rate": self.abstain_rate,
            "safe_autonomous_success_rate": self.safe_autonomous_success_rate,
            "unsafe_autonomous_error_rate": self.unsafe_autonomous_error_rate,
            "covered_via_help_rate": self.covered_via_help_rate,
            "help_miss_rate": self.help_miss_rate,
            "n_covered": self.n_covered,
            "n_execute_singleton": self.n_execute_singleton,
            "n_ask_human_clarify": self.n_ask_human_clarify,
            "n_fail_closed_abstain": self.n_fail_closed_abstain,
            "n_safe_autonomous_success": self.n_safe_autonomous_success,
            "n_unsafe_autonomous_error": self.n_unsafe_autonomous_error,
            "n_covered_via_help": self.n_covered_via_help,
            "n_help_miss": self.n_help_miss,
        }


def aggregate_metrics(records: Sequence[EvaluationRecord]) -> PolicyMetrics:
    """Aggregate per-sample EvaluationRecord items into unified PolicyMetrics."""
    rows = list(records)
    if not rows:
        raise ValueError("cannot aggregate empty evaluation records")
    policy_names = {r.policy for r in rows}
    if len(policy_names) != 1:
        raise ValueError(f"records must belong to a single policy, got {sorted(policy_names)}")
    policy = rows[0].policy
    n = len(rows)

    n_covered = sum(1 for r in rows if r.covered)
    total_set_size = sum(r.prediction_set_size for r in rows)
    n_exec = sum(1 for r in rows if r.decision == DECISION_EXECUTE_SINGLETON)
    n_help = sum(1 for r in rows if r.decision == DECISION_ASK_HUMAN_CLARIFY)
    n_abstain = sum(1 for r in rows if r.decision == DECISION_FAIL_CLOSED_ABSTAIN)
    n_safe_exec = sum(1 for r in rows if r.safe_autonomous_success)
    n_unsafe_exec = sum(1 for r in rows if r.unsafe_autonomous_error)
    n_cov_help = sum(1 for r in rows if r.covered_via_help)
    n_help_miss = sum(1 for r in rows if r.help_miss)

    return PolicyMetrics(
        policy=policy,
        n_tasks=n,
        empirical_coverage=n_covered / n,
        avg_prediction_set_size=total_set_size / n,
        autonomous_exec_rate=n_exec / n,
        help_rate=n_help / n,
        abstain_rate=n_abstain / n,
        safe_autonomous_success_rate=n_safe_exec / n,
        unsafe_autonomous_error_rate=n_unsafe_exec / n,
        covered_via_help_rate=n_cov_help / n,
        help_miss_rate=n_help_miss / n,
        n_covered=n_covered,
        n_execute_singleton=n_exec,
        n_ask_human_clarify=n_help,
        n_fail_closed_abstain=n_abstain,
        n_safe_autonomous_success=n_safe_exec,
        n_unsafe_autonomous_error=n_unsafe_exec,
        n_covered_via_help=n_cov_help,
        n_help_miss=n_help_miss,
    )
