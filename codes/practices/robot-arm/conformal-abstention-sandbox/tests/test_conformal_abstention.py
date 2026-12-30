"""Deterministic unit tests for the pure-CPU conformal abstention sandbox."""

from __future__ import annotations

import ast
from collections import defaultdict
from decimal import Decimal
import json
import math
from pathlib import Path
import random
import subprocess
import sys
import tempfile
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from models import (  # noqa: E402
    DECISION_ASK_HUMAN_CLARIFY,
    DECISION_EXECUTE_SINGLETON,
    DECISION_FAIL_CLOSED_ABSTAIN,
    MultipleChoiceTask,
    TEACHING_DISCLAIMER,
    build_prediction_set,
    calibrate_split_conformal,
    compute_conformal_rank,
    nonconformity_score,
    require_finite_number,
    route_conformal,
    route_fixed_threshold,
    route_greedy_argmax,
    task_nonconformity_score,
)
from run_sandbox import EXPERIMENT_NAMES, run_experiments  # noqa: E402
from simulator import (  # noqa: E402
    SandboxConfig,
    run_alpha_sweep,
    run_ambiguity_shift,
    run_nominal_calibration,
    run_small_calib_finite_sample,
)


def _reject_json_constant(token: str) -> None:
    raise ValueError(f"Non-RFC-8259 JSON constant encountered: {token!r}")


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dynamic_exec(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"models", "simulator", "run_sandbox"}
        forbidden_calls = {"eval", "exec", "compile", "__import__"}
        py_files = sorted(SANDBOX_DIR.rglob("*.py"))
        self.assertGreaterEqual(len(py_files), 5)
        for path in py_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    self.assertNotIn(node.func.id, forbidden_calls, f"{path}: forbidden call {node.func.id}")
        self.assertIn("Synthetic multiple-choice", TEACHING_DISCLAIMER)
        self.assertIn("KnowNo", TEACHING_DISCLAIMER)
        self.assertIn("exchangeability", TEACHING_DISCLAIMER)
        self.assertIn("STO/SS1", TEACHING_DISCLAIMER)


class TestValidationAndConformalMath(unittest.TestCase):
    def test_rejects_invalid_numbers_probabilities_and_calibration_inputs(self) -> None:
        for bad in (True, False, None, math.nan, math.inf, -math.inf, "0.5", []):
            with self.assertRaises(ValueError):
                require_finite_number(bad, "x")
        with self.assertRaises(ValueError):
            require_finite_number(0.0, "alpha", strict_min=0.0, strict_max=1.0)
        with self.assertRaises(ValueError):
            require_finite_number(1.0, "alpha", strict_min=0.0, strict_max=1.0)

        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A",), (1.0,), ("A",))
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "A"), (0.5, 0.5), ("A",))
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "B"), (0.7, 0.5), ("A",))
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "B"), (-0.1, 1.1), ("A",))
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "B"), (True, 0.0), ("A",))  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "B"), (0.5, 0.5), ())
        with self.assertRaises(ValueError):
            MultipleChoiceTask("t1", "c", ("A", "B"), (0.5, 0.5), ("C",))

        with self.assertRaises(ValueError):
            calibrate_split_conformal([], 0.10)
        for bad_alpha in (0.0, 1.0, -0.1, 1.2, math.nan, math.inf, True, None):
            with self.assertRaises(ValueError):
                calibrate_split_conformal([0.1, 0.2, 0.3], bad_alpha)  # type: ignore[arg-type]
        for bad_score in (-0.01, 1.01, math.nan, math.inf, True, None):
            with self.assertRaises(ValueError):
                calibrate_split_conformal([0.2, bad_score], 0.10)  # type: ignore[list-item]

        task = MultipleChoiceTask("t1", "c", ("A", "B"), (0.6, 0.4), ("A",))
        for bad_q in (-0.01, math.nan, -math.inf, True, None, "0.5"):
            with self.assertRaises(ValueError):
                route_conformal(task, bad_q)  # type: ignore[arg-type]

    def test_multi_feasible_nonconformity_score(self) -> None:
        task = MultipleChoiceTask(
            "multi_1",
            "preference_multi_valid",
            ("A", "B", "C", "D"),
            (0.10, 0.55, 0.25, 0.10),
            ("B", "C"),
        )
        # s_i = min_{y in G_i}(1 - p(y | x_i)) = min(1 - 0.55, 1 - 0.25) = 0.45.
        self.assertAlmostEqual(nonconformity_score(0.55), 0.45, places=12)
        self.assertAlmostEqual(nonconformity_score(0.25), 0.75, places=12)
        self.assertAlmostEqual(task_nonconformity_score(task), 0.45, places=12)

    def test_decimal_exact_rank_and_ieee754_overshoot_prevention(self) -> None:
        # Exact rank boundaries at alpha=0.10: n=8 -> k=9; n=9 -> k=9; n=18 -> k=18; n=19 -> k=18.
        self.assertEqual(compute_conformal_rank(8, 0.10), 9)
        self.assertEqual(compute_conformal_rank(9, 0.10), 9)
        self.assertEqual(compute_conformal_rank(18, 0.10), 18)
        self.assertEqual(compute_conformal_rank(19, 0.10), 18)

        # IEEE 754 binary float overshoot traps where naive math.ceil((n+1)*(1.0-alpha))
        # erroneously rounds up by +1, while exact Decimal produces the exact rank.
        ieee_trap_cases = (
            (149, 0.18, 123),
            (9, 0.70, 3),
            (19, 0.70, 6),
            (19, 0.85, 3),
            (99, 0.70, 30),
        )
        for n_val, alpha_val, exact_k in ieee_trap_cases:
            naive_float_k = math.ceil((n_val + 1) * (1.0 - alpha_val))
            self.assertEqual(naive_float_k, exact_k + 1)
            self.assertEqual(compute_conformal_rank(n_val, alpha_val), exact_k)
            self.assertEqual(compute_conformal_rank(n_val, Decimal(str(alpha_val))), exact_k)

    def test_finite_sample_k_gt_n_returns_pos_inf_never_clamps(self) -> None:
        scores8 = [0.05 * i for i in range(1, 9)]
        cal8 = calibrate_split_conformal(scores8, 0.10)
        self.assertEqual(cal8.quantile_rank_k, 9)
        self.assertTrue(cal8.q_hat_is_inf)
        self.assertTrue(math.isinf(cal8.q_hat) and cal8.q_hat > 0)
        # Strict RFC 8259 representation uses q_hat=None + q_hat_is_inf=True.
        d8 = cal8.to_dict()
        self.assertIsNone(d8["q_hat"])
        self.assertTrue(d8["q_hat_is_inf"])

        scores9 = [0.05 * i for i in range(1, 10)]
        cal9 = calibrate_split_conformal(scores9, 0.10)
        self.assertEqual(cal9.quantile_rank_k, 9)
        self.assertFalse(cal9.q_hat_is_inf)
        self.assertAlmostEqual(cal9.q_hat, scores9[-1], places=12)

        scores18 = [0.04 * i for i in range(1, 19)]
        cal18 = calibrate_split_conformal(scores18, 0.10)
        self.assertEqual(cal18.quantile_rank_k, 18)
        self.assertAlmostEqual(cal18.q_hat, scores18[17], places=12)

        scores19 = [0.04 * i for i in range(1, 20)]
        cal19 = calibrate_split_conformal(scores19, 0.10)
        self.assertEqual(cal19.quantile_rank_k, 18)
        self.assertAlmostEqual(cal19.q_hat, scores19[17], places=12)

    def test_three_state_routing_and_empty_set_never_falls_back_to_argmax(self) -> None:
        task = MultipleChoiceTask(
            "route_1",
            "ood",
            ("A", "B", "C", "D"),
            (0.28, 0.25, 0.24, 0.23),
            ("B",),
        )
        # Empty set: q_hat = 0.60 => requires p >= 0.40 => FAIL_CLOSED_ABSTAIN (never argmax).
        d_empty = route_conformal(task, 0.60)
        self.assertEqual(d_empty.prediction_set, ())
        self.assertEqual(d_empty.decision, DECISION_FAIL_CLOSED_ABSTAIN)
        self.assertIsNone(d_empty.selected_action)

        # Singleton set: q_hat = 0.73 => requires p >= 0.27 => ("A",).
        d_single = route_conformal(task, 0.73)
        self.assertEqual(d_single.prediction_set, ("A",))
        self.assertEqual(d_single.decision, DECISION_EXECUTE_SINGLETON)
        self.assertEqual(d_single.selected_action, "A")

        # Ambiguous set: q_hat = 0.76 => requires p >= 0.24 => ("A", "B", "C").
        d_ambig = route_conformal(task, 0.76)
        self.assertEqual(d_ambig.prediction_set, ("A", "B", "C"))
        self.assertEqual(d_ambig.decision, DECISION_ASK_HUMAN_CLARIFY)
        self.assertIsNone(d_ambig.selected_action)

        # +inf threshold => full candidate set ask-human.
        d_inf = route_conformal(task, math.inf)
        self.assertEqual(d_inf.prediction_set, task.options)
        self.assertEqual(d_inf.decision, DECISION_ASK_HUMAN_CLARIFY)
        self.assertIsNone(d_inf.selected_action)
        self.assertEqual(build_prediction_set(task, math.inf), task.options)

        d_greedy = route_greedy_argmax(task)
        self.assertEqual(d_greedy.decision, DECISION_EXECUTE_SINGLETON)
        self.assertEqual(d_greedy.selected_action, "A")
        d_fixed = route_fixed_threshold(task, threshold=0.70)
        self.assertEqual(d_fixed.decision, DECISION_ASK_HUMAN_CLARIFY)
        self.assertEqual(d_fixed.prediction_set, task.options)


class TestConformalExperiments(unittest.TestCase):
    def test_nominal_calibration_coverage_and_baseline_undercoverage(self) -> None:
        summary, _ = run_nominal_calibration(SandboxConfig(seed=42))
        cal = summary["calibration"]
        p_cp = summary["policies"]["conformal"]
        p_greedy = summary["policies"]["greedy_argmax"]
        p_fixed = summary["policies"]["fixed_threshold"]
        ms = summary["multi_split_verification"]

        self.assertFalse(cal["q_hat_is_inf"])
        self.assertEqual(cal["quantile_rank_k"], 181)
        self.assertGreaterEqual(p_cp["empirical_coverage"], 0.90)
        self.assertLess(p_greedy["empirical_coverage"], 0.85)
        self.assertLess(p_fixed["empirical_coverage"], 0.88)
        self.assertLess(p_cp["unsafe_autonomous_error_rate"], p_fixed["unsafe_autonomous_error_rate"])
        self.assertLess(p_cp["unsafe_autonomous_error_rate"], p_greedy["unsafe_autonomous_error_rate"])
        self.assertGreater(p_cp["autonomous_exec_rate"], 0.35)
        self.assertGreater(p_cp["help_rate"], 0.20)

        self.assertTrue(ms["within_band_with_mc_2se"])
        self.assertLessEqual(
            abs(ms["mean_empirical_coverage"] - ms["exact_finite_sample_expectation"]),
            3.0 * ms["mc_standard_error"],
        )
        self.assertGreaterEqual(ms["mean_empirical_coverage"], cal["theoretical_coverage_lower"] - 0.003)
        self.assertLessEqual(ms["mean_empirical_coverage"], cal["theoretical_coverage_upper"] + 0.003)

    def test_ambiguity_shift_miscalibration_empty_abstain_and_recalibration(self) -> None:
        summary, records = run_ambiguity_shift(SandboxConfig(seed=42))
        stale = summary["unrecalibrated_on_shift"]
        recal = summary["recalibrated_on_shift"]
        recal_ms = summary["recalibrated_multi_split"]
        cal_nom = summary["nominal_calibration"]
        cal_rec = summary["recalibrated_calibration"]

        self.assertLess(stale["empirical_coverage"], 0.70)
        self.assertGreater(stale["abstain_rate"], 0.20)
        self.assertGreater(stale["n_fail_closed_abstain"], 0)

        abstain_rows = [
            r
            for r in records
            if r.split_id == "target_unrecalibrated" and r.decision == DECISION_FAIL_CLOSED_ABSTAIN
        ]
        self.assertEqual(len(abstain_rows), stale["n_fail_closed_abstain"])
        for row in abstain_rows:
            self.assertEqual(row.prediction_set, ())
            self.assertIsNone(row.selected_action)
            self.assertFalse(row.unsafe_autonomous_error)

        self.assertGreater(cal_rec["q_hat"], cal_nom["q_hat"])
        self.assertGreaterEqual(recal["empirical_coverage"], 0.88)
        self.assertGreater(recal["empirical_coverage"], stale["empirical_coverage"] + 0.25)
        self.assertLess(recal["abstain_rate"], stale["abstain_rate"])
        self.assertGreaterEqual(recal_ms["mean_empirical_coverage"], 0.895)
        self.assertLessEqual(recal_ms["mean_empirical_coverage"], 0.910)

    def test_alpha_sweep_monotone_pareto_frontier(self) -> None:
        summary, _ = run_alpha_sweep(SandboxConfig(seed=42))
        rows = summary["rows"]
        self.assertEqual([r["alpha"] for r in rows], [0.05, 0.10, 0.15, 0.20, 0.30])

        ranks = [r["calibration"]["quantile_rank_k"] for r in rows]
        q_hats = [r["calibration"]["q_hat"] for r in rows]
        covs = [r["metrics"]["empirical_coverage"] for r in rows]
        sizes = [r["metrics"]["avg_prediction_set_size"] for r in rows]
        helps = [r["metrics"]["help_rate"] for r in rows]
        execs = [r["metrics"]["autonomous_exec_rate"] for r in rows]

        for i in range(len(rows) - 1):
            self.assertGreaterEqual(ranks[i], ranks[i + 1])
            self.assertGreaterEqual(q_hats[i], q_hats[i + 1])
            self.assertGreaterEqual(covs[i], covs[i + 1])
            self.assertGreaterEqual(sizes[i], sizes[i + 1])
            self.assertGreaterEqual(helps[i], helps[i + 1])
            self.assertLessEqual(execs[i], execs[i + 1])
        self.assertGreater(sizes[0], sizes[-1])
        self.assertLess(execs[0], execs[-1])

    def test_small_calib_finite_sample_inf_boundary_and_slack_decay(self) -> None:
        summary, _ = run_small_calib_finite_sample(SandboxConfig(seed=42))
        by_n = {row["n_calib"]: row for row in summary["rows"]}

        for small_n in (5, 8):
            row = by_n[small_n]
            cal = row["calibration"]
            m = row["metrics"]
            self.assertGreater(cal["quantile_rank_k"], small_n)
            self.assertTrue(cal["q_hat_is_inf"])
            self.assertIsNone(cal["q_hat"])
            self.assertEqual(m["empirical_coverage"], 1.0)
            self.assertEqual(m["help_rate"], 1.0)
            self.assertEqual(m["autonomous_exec_rate"], 0.0)
            self.assertEqual(m["avg_prediction_set_size"], 6.0)

        finite_ns = (9, 10, 19, 20, 50, 200)
        slacks = []
        for n_val in finite_ns:
            row = by_n[n_val]
            cal = row["calibration"]
            self.assertLessEqual(cal["quantile_rank_k"], n_val)
            self.assertFalse(cal["q_hat_is_inf"])
            self.assertIsInstance(cal["q_hat"], float)
            slacks.append(cal["upper_bound_slack"])
            self.assertGreaterEqual(row["multi_trial_mean_coverage"], 0.895)
            self.assertLessEqual(row["multi_trial_mean_coverage"], cal["theoretical_coverage_upper"] + 0.005)
        self.assertEqual(slacks, sorted(slacks, reverse=True))
        self.assertAlmostEqual(slacks[-1], 1.0 / 201.0, places=12)


class TestDeterminismAndCLITraceReaggregation(unittest.TestCase):
    def test_isolated_rng_and_seed_variation(self) -> None:
        # Global RNG mutation must never perturb isolated simulator outputs.
        random.seed(111111)
        p_a, _ = run_experiments("all", seed=42)
        random.seed(999999)
        p_b, _ = run_experiments("all", seed=42)
        self.assertEqual(p_a, p_b)

        p_other, _ = run_experiments("nominal_calibration", seed=7)
        self.assertNotEqual(
            p_a["experiments"]["nominal_calibration"]["calibration"]["q_hat"],
            p_other["experiments"]["nominal_calibration"]["calibration"]["q_hat"],
        )

    def test_bitwise_cli_strict_json_and_jsonl_reaggregation(self) -> None:
        cli = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            t1 = Path(tmp) / "trace1.jsonl"
            t2 = Path(tmp) / "trace2.jsonl"
            proc1 = subprocess.run(
                [
                    sys.executable,
                    str(cli),
                    "--experiment",
                    "all",
                    "--seed",
                    "42",
                    "--json",
                    "--trace-out",
                    str(t1),
                ],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            proc2 = subprocess.run(
                [
                    sys.executable,
                    str(cli),
                    "--experiment",
                    "all",
                    "--seed",
                    "42",
                    "--json",
                    "--trace-out",
                    str(t2),
                ],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual(proc1.stdout, proc2.stdout)
            txt1 = t1.read_text(encoding="utf-8")
            txt2 = t2.read_text(encoding="utf-8")
            self.assertEqual(txt1, txt2)

            payload = json.loads(proc1.stdout, parse_constant=_reject_json_constant)
            self.assertEqual(set(payload["experiments"].keys()), set(EXPERIMENT_NAMES))
            trace_rows = [
                json.loads(line, parse_constant=_reject_json_constant)
                for line in txt1.splitlines()
                if line.strip()
            ]
            # 3*400 (nominal) + 4*400 (shift) + 5*400 (alpha_sweep) + 8*400 (small_calib) = 8000 rows.
            self.assertEqual(len(trace_rows), 8000)

            grouped: dict[tuple[str, str, str], list[dict]] = defaultdict(list)
            for row in trace_rows:
                grouped[(row["experiment"], row["split_id"], row["policy"])].append(row)

            def assert_matches_trace(exp: str, split_id: str, policy: str, summary_metrics: dict) -> None:
                rows = grouped[(exp, split_id, policy)]
                n = len(rows)
                self.assertEqual(n, summary_metrics["n_tasks"])
                cov = sum(1 for r in rows if r["covered"]) / n
                avg_c = sum(r["prediction_set_size"] for r in rows) / n
                exec_r = sum(1 for r in rows if r["decision"] == DECISION_EXECUTE_SINGLETON) / n
                help_r = sum(1 for r in rows if r["decision"] == DECISION_ASK_HUMAN_CLARIFY) / n
                abs_r = sum(1 for r in rows if r["decision"] == DECISION_FAIL_CLOSED_ABSTAIN) / n
                safe_r = sum(1 for r in rows if r["safe_autonomous_success"]) / n
                unsafe_r = sum(1 for r in rows if r["unsafe_autonomous_error"]) / n
                cov_help_r = sum(1 for r in rows if r["covered_via_help"]) / n
                help_miss_r = sum(1 for r in rows if r["help_miss"]) / n

                self.assertAlmostEqual(cov, summary_metrics["empirical_coverage"], places=12)
                self.assertAlmostEqual(avg_c, summary_metrics["avg_prediction_set_size"], places=12)
                self.assertAlmostEqual(exec_r, summary_metrics["autonomous_exec_rate"], places=12)
                self.assertAlmostEqual(help_r, summary_metrics["help_rate"], places=12)
                self.assertAlmostEqual(abs_r, summary_metrics["abstain_rate"], places=12)
                self.assertAlmostEqual(safe_r, summary_metrics["safe_autonomous_success_rate"], places=12)
                self.assertAlmostEqual(unsafe_r, summary_metrics["unsafe_autonomous_error_rate"], places=12)
                self.assertAlmostEqual(cov_help_r, summary_metrics["covered_via_help_rate"], places=12)
                self.assertAlmostEqual(help_miss_r, summary_metrics["help_miss_rate"], places=12)

                self.assertAlmostEqual(exec_r + help_r + abs_r, 1.0, places=12)
                self.assertAlmostEqual(safe_r + unsafe_r, exec_r, places=12)
                self.assertAlmostEqual(safe_r + cov_help_r, cov, places=12)
                self.assertAlmostEqual(unsafe_r + help_miss_r + abs_r, 1.0 - cov, places=12)

            exps = payload["experiments"]
            for pol in ("conformal", "greedy_argmax", "fixed_threshold"):
                assert_matches_trace(
                    "nominal_calibration", "main", pol, exps["nominal_calibration"]["policies"][pol]
                )

            assert_matches_trace(
                "ambiguity_shift",
                "target_unrecalibrated",
                "conformal",
                exps["ambiguity_shift"]["unrecalibrated_on_shift"],
            )
            assert_matches_trace(
                "ambiguity_shift",
                "target_recalibrated",
                "conformal",
                exps["ambiguity_shift"]["recalibrated_on_shift"],
            )
            for pol in ("greedy_argmax", "fixed_threshold"):
                assert_matches_trace(
                    "ambiguity_shift",
                    "target_baselines",
                    pol,
                    exps["ambiguity_shift"]["baselines_on_shift"][pol],
                )

            for row in exps["alpha_sweep"]["rows"]:
                assert_matches_trace("alpha_sweep", row["split_id"], "conformal", row["metrics"])

            for row in exps["small_calib_finite_sample"]["rows"]:
                assert_matches_trace(
                    "small_calib_finite_sample", row["split_id"], "conformal", row["metrics"]
                )

            text_proc = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all", "--seed", "7"],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn(f"Python {payload['python_version']}", text_proc.stdout)
            self.assertIn("seed=7", text_proc.stdout)
            self.assertIn("+inf", text_proc.stdout)

            for exp_name in EXPERIMENT_NAMES:
                one = subprocess.run(
                    [sys.executable, str(cli), "--experiment", exp_name, "--json"],
                    cwd=str(SANDBOX_DIR),
                    capture_output=True,
                    text=True,
                    check=True,
                )
                one_data = json.loads(one.stdout, parse_constant=_reject_json_constant)
                self.assertEqual(list(one_data["experiments"].keys()), [exp_name])


if __name__ == "__main__":
    unittest.main()
