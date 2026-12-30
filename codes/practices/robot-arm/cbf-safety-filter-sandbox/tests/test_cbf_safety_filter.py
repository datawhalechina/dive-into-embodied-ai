"""Deterministic unit tests for the pure-CPU 2D CBF-QP safety filter sandbox."""

from __future__ import annotations

import ast
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from models import (  # noqa: E402
    ActuatorBox2D,
    CircleObstacle,
    LinearConstraint2D,
    STATUS_FAIL_CLOSED_BARRIER_VIOLATED,
    STATUS_FAIL_CLOSED_INFEASIBLE,
    STATUS_FAIL_CLOSED_INVALID_INPUT,
    STATUS_SAFE_FILTERED,
    STATUS_SAFE_NOMINAL,
    TEACHING_DISCLAIMER,
    WorkspaceBox2D,
    build_cbf_constraints,
    dot2,
    filter_cbf_qp,
    norm2,
    require_finite_number,
    require_vec2,
    solve_multi_cbf_qp,
    solve_single_cbf_qp,
    validate_control_output,
)
from run_sandbox import (  # noqa: E402
    DEFAULT_ACTUATOR,
    DEFAULT_BOX,
    EXPERIMENT_NAMES,
    run_alpha_sweep,
    run_infeasible_saturation,
    run_multi_obstacle_deadlock,
    run_single_cbf,
    run_unfiltered_collision,
)
from simulator import (  # noqa: E402
    CBFPointMassSimulator,
    CBFSimConfig,
)


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dynamic_exec(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"models", "simulator", "run_sandbox"}
        forbidden_calls = {"eval", "exec", "compile", "__import__"}
        py_files = [
            SANDBOX_DIR / "models.py",
            SANDBOX_DIR / "simulator.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "__init__.py",
            SANDBOX_DIR / "tests" / "test_cbf_safety_filter.py",
        ]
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
        self.assertIn("CANNOT replace certified safety controllers", TEACHING_DISCLAIMER)
        self.assertIn("STO/SS1", TEACHING_DISCLAIMER)
        self.assertIn("OSCBF", TEACHING_DISCLAIMER)


class TestInputValidationAndFailClosed(unittest.TestCase):
    def test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths(self) -> None:
        for bad in [True, False, math.nan, math.inf, -math.inf, None, "1.0"]:
            with self.assertRaises(ValueError):
                require_finite_number(bad, "x")
        for bad_alpha in [True, False, math.nan, math.inf, -math.inf, 0.0, -1.0]:
            with self.assertRaises(ValueError):
                build_cbf_constraints((0.0, 0.0), (), DEFAULT_BOX, bad_alpha)  # type: ignore[arg-type]
        for bad_vec in [(0.0,), (0.0, 1.0, 2.0), "12", b"12", {0: 1.0, 1: 2.0}, (True, 0.0), (math.nan, 0.0), (0.0, math.inf)]:
            with self.assertRaises(ValueError):
                require_vec2(bad_vec, "v")
            self.assertIsNone(validate_control_output(bad_vec))

        obs = CircleObstacle("o1", (0.8, 0.0), 0.2, 0.05)
        for bad_x in [(math.nan, 0.0), (0.0, math.inf), (0.0,), (True, 0.0)]:
            res = filter_cbf_qp(bad_x, (0.5, 0.0), (obs,), DEFAULT_BOX, DEFAULT_ACTUATOR, alpha=2.0)  # type: ignore[arg-type]
            self.assertEqual(res.status, STATUS_FAIL_CLOSED_INVALID_INPUT)
            self.assertFalse(res.safe_to_execute)
            self.assertEqual(res.u_safe, (0.0, 0.0))

        for bad_alpha in [0.0, -0.5, math.nan, math.inf, True]:
            res = filter_cbf_qp((0.0, 0.0), (0.5, 0.0), (obs,), DEFAULT_BOX, DEFAULT_ACTUATOR, alpha=bad_alpha)  # type: ignore[arg-type]
            self.assertEqual(res.status, STATUS_FAIL_CLOSED_INVALID_INPUT)
            self.assertEqual(res.u_safe, (0.0, 0.0))

        bad_u = solve_multi_cbf_qp((0.1, 0.2, 0.3), ())  # type: ignore[arg-type]
        self.assertEqual(bad_u.status, STATUS_FAIL_CLOSED_INVALID_INPUT)
        self.assertEqual(bad_u.u_safe, (0.0, 0.0))

        bad_dim = validate_control_output((0.1, 0.2), expected_dim=3)
        self.assertIsNone(bad_dim)

        with self.assertRaises(ValueError):
            WorkspaceBox2D(x_min=1.0, x_max=1.0, y_min=-1.0, y_max=1.0)
        with self.assertRaises(ValueError):
            ActuatorBox2D(u_min_x=0.5, u_max_x=0.4, u_min_y=-1.0, u_max_y=1.0)
        with self.assertRaises(ValueError):
            CircleObstacle("bad", (0.0, 0.0), 0.0)


class TestQPSolverMath(unittest.TestCase):
    def test_zero_constraints_and_actuator_clipping(self) -> None:
        nom = solve_multi_cbf_qp((0.3, -0.4), ())
        self.assertEqual(nom.status, STATUS_SAFE_NOMINAL)
        self.assertEqual(nom.u_safe, (0.3, -0.4))
        self.assertEqual(nom.active_constraints, ())
        self.assertLess(nom.kkt_residual or 0.0, 1e-12)

        act = ActuatorBox2D(-0.5, 0.5, -0.25, 0.25)
        clipped = solve_multi_cbf_qp((1.2, -0.9), act.as_constraints())
        self.assertEqual(clipped.status, STATUS_SAFE_FILTERED)
        self.assertAlmostEqual(clipped.u_safe[0], 0.5, places=12)
        self.assertAlmostEqual(clipped.u_safe[1], -0.25, places=12)
        self.assertLess(clipped.kkt_residual or 0.0, 1e-12)

    def test_single_cbf_closed_form_matches_multi_solver(self) -> None:
        cases = [
            ((1.0, 0.0), (-1.0, 0.0), 0.2),
            ((0.8, 0.6), (-3.0, -4.0), -1.0),
            ((-0.5, 0.9), (0.25, -0.75), 0.4),
            ((0.2, 0.1), (1.0, 1.0), 0.0),   # already strictly feasible
            ((0.2, 0.1), (-2.0, 5.0), 1.75),
        ]
        for u_nom, a, b in cases:
            u_cf = solve_single_cbf_qp(u_nom, a, b)
            res = solve_multi_cbf_qp(u_nom, [LinearConstraint2D("single", a, b)])
            self.assertTrue(res.feasible)
            self.assertTrue(res.safe_to_execute)
            err = norm2((u_cf[0] - res.u_safe[0], u_cf[1] - res.u_safe[1]))
            self.assertLess(err, 1e-12)
            self.assertGreaterEqual(dot2(a, u_cf) - b, -1e-12)
            self.assertLess(res.kkt_residual or 0.0, 1e-12)

        with self.assertRaises(ValueError):
            solve_single_cbf_qp((0.0, 0.0), (0.0, 0.0), 1.0)

    def test_multi_constraint_vertex_cramer_and_deterministic_tie_break(self) -> None:
        # Three coincident constraints meeting at vertex (0.0, 0.0) under u_nom = (1.0, 0.0).
        c1 = LinearConstraint2D("c_upper", (-0.5, -1.0), 0.0)
        c2 = LinearConstraint2D("c_lower", (-0.5, 1.0), 0.0)
        c3 = LinearConstraint2D("c_mid", (-1.0, 0.0), 0.0)
        r_fwd = solve_multi_cbf_qp((1.0, 0.0), [c1, c2, c3])
        r_rev = solve_multi_cbf_qp((1.0, 0.0), [c3, c2, c1])
        self.assertTrue(r_fwd.feasible)
        self.assertEqual(r_fwd.u_safe, r_rev.u_safe)
        self.assertEqual(r_fwd.active_constraints, r_rev.active_constraints)
        self.assertAlmostEqual(r_fwd.u_safe[0], 0.0, places=12)
        self.assertAlmostEqual(r_fwd.u_safe[1], 0.0, places=12)
        self.assertLess(r_fwd.kkt_residual or 0.0, 1e-12)

        # Zero-thickness feasible equality band: u_x == 0.25 with u_nom = (1.0, 0.4).
        band = [
            LinearConstraint2D("lo", (1.0, 0.0), 0.25),
            LinearConstraint2D("hi", (-1.0, 0.0), -0.25),
        ]
        r_band = solve_multi_cbf_qp((1.0, 0.4), band)
        self.assertTrue(r_band.feasible)
        self.assertAlmostEqual(r_band.u_safe[0], 0.25, places=12)
        self.assertAlmostEqual(r_band.u_safe[1], 0.4, places=12)

    def test_discrete_euler_invariance_identity(self) -> None:
        obs = CircleObstacle("disk", (0.8, 0.05), 0.25, 0.05)
        box = WorkspaceBox2D(-0.5, 2.0, -1.0, 1.0)
        act = ActuatorBox2D.symmetric(1.0)
        dt = 0.01
        alpha = 5.0
        self.assertLessEqual(alpha * dt, 1.0)

        x = (0.49, 0.0)
        h_obs_k = obs.barrier(x)
        h_box_k = box.x_max - x[0]
        res = filter_cbf_qp(x, (1.0, 0.0), (obs,), box, act, alpha=alpha)
        self.assertTrue(res.safe_to_execute)
        x_next = (x[0] + dt * res.u_safe[0], x[1] + dt * res.u_safe[1])
        h_obs_next = obs.barrier(x_next)
        h_box_next = box.x_max - x_next[0]
        grad_obs = obs.gradient(x)
        expected_obs_next = h_obs_k + dt * dot2(grad_obs, res.u_safe) + (dt * dt) * dot2(res.u_safe, res.u_safe)
        self.assertAlmostEqual(h_obs_next, expected_obs_next, places=12)
        self.assertGreaterEqual(h_obs_next, (1.0 - alpha * dt) * h_obs_k + (dt * dt) * dot2(res.u_safe, res.u_safe) - 1e-12)
        self.assertGreaterEqual(h_box_next, (1.0 - alpha * dt) * h_box_k - 1e-12)


class TestSimulatorScenarios(unittest.TestCase):
    def test_unfiltered_collision_vs_single_cbf_invariance(self) -> None:
        unfilt, _ = run_unfiltered_collision()
        filt, _ = run_single_cbf()
        su = unfilt["summary"]
        sf = filt["summary"]
        self.assertTrue(su["collision_occurred"])
        self.assertLess(su["min_h"], 0.0)
        self.assertLess(su["min_obs_clearance_m"], 0.0)

        self.assertFalse(sf["collision_occurred"])
        self.assertGreaterEqual(sf["min_h"], 0.0)
        self.assertGreaterEqual(sf["min_obs_clearance_m"], 0.0)
        self.assertTrue(sf["goal_reached"])
        self.assertEqual(sf["fail_closed_count"], 0)
        self.assertTrue(sf["euler_box_condition_ok"])

    def test_multi_obstacle_symmetric_deadlock_detected(self) -> None:
        data, trace = run_multi_obstacle_deadlock()
        s = data["summary"]
        self.assertFalse(s["collision_occurred"])
        self.assertGreaterEqual(s["min_h"], 0.0)
        self.assertFalse(s["goal_reached"])
        self.assertTrue(s["deadlock_detected"])
        self.assertEqual(s["deadlock_reason"], "symmetric_cbf_saddle")
        self.assertEqual(s["fail_closed_count"], 0)
        self.assertAlmostEqual(s["final_x"][1], 0.0, places=12)
        self.assertIn("obs_upper", data["final_active_constraints"])
        self.assertIn("obs_lower", data["final_active_constraints"])
        self.assertTrue(any(row["deadlock_active"] for row in trace))

    def test_alpha_sweep_monotonic_conservatism(self) -> None:
        data, _ = run_alpha_sweep()
        runs = data["runs"]
        alphas = [r["alpha"] for r in runs]
        self.assertEqual(alphas, sorted(alphas))
        self.assertTrue(all(r["euler_box_condition_ok"] for r in runs))
        self.assertTrue(all(not r["collision_occurred"] and r["min_h"] >= 0.0 for r in runs))
        self.assertTrue(all(r["goal_reached"] for r in runs))

        first_h = [r["first_intervention_h"] for r in runs]
        first_tick = [r["first_intervention_tick"] for r in runs]
        min_h = [r["min_h"] for r in runs]
        int_ticks = [r["intervention_ticks"] for r in runs]
        goal_ticks = [r["goal_reached_tick"] for r in runs]
        self.assertTrue(all(a >= b for a, b in zip(first_h, first_h[1:])))
        self.assertGreater(first_h[0], first_h[-1])
        self.assertEqual(first_tick, sorted(first_tick))
        self.assertLess(first_tick[0], first_tick[-1])
        self.assertTrue(all(a > b for a, b in zip(min_h, min_h[1:])))
        self.assertTrue(all(a > b for a, b in zip(int_ticks, int_ticks[1:])))
        self.assertTrue(all(a > b for a, b in zip(goal_ticks, goal_ticks[1:])))

    def test_infeasible_drift_saturation_and_out_of_bounds_fail_closed(self) -> None:
        data, _ = run_infeasible_saturation()
        a = data["drift_saturation_conflict"]
        b = data["initial_outside_barrier"]
        c = data["closed_loop_drift_estop"]

        self.assertEqual(a["status"], STATUS_FAIL_CLOSED_INFEASIBLE)
        self.assertGreater(a["min_h"], 0.0)
        self.assertFalse(a["feasible"])
        self.assertFalse(a["safe_to_execute"])
        self.assertEqual(a["u_safe"], [0.0, 0.0])

        self.assertEqual(b["status"], STATUS_FAIL_CLOSED_BARRIER_VIOLATED)
        self.assertLess(b["min_h"], 0.0)
        self.assertFalse(b["feasible"])
        self.assertEqual(b["u_safe"], [0.0, 0.0])

        self.assertTrue(c["fail_closed_latched"])
        self.assertTrue(c["halted_on_fail_closed"])
        self.assertIsNotNone(c["fail_closed_first_tick"])
        self.assertGreaterEqual(c["min_h"], 0.0)
        self.assertIn(STATUS_FAIL_CLOSED_INFEASIBLE, c["fail_closed_reason"])

    def test_reset_requires_strict_bool_and_safe_state(self) -> None:
        tight_box = WorkspaceBox2D(-1.0, 1.0, -1.0, 1.0)
        cfg = CBFSimConfig(
            dt_s=0.01,
            kp_gain=0.0,
            alpha=2.0,
            box=tight_box,
            actuator=ActuatorBox2D.symmetric(0.40),
            drift=(0.60, 0.0),
        )
        sim = CBFPointMassSimulator(cfg, initial_x=(0.95, 0.0))
        rec = sim.step()
        self.assertTrue(rec.fail_closed_latched)
        self.assertEqual(rec.u_cmd, (0.0, 0.0))
        for bad_ack in [False, 0, 1, "true", "false", None, [True]]:
            self.assertFalse(sim.reset_fail_closed(bad_ack))
            self.assertTrue(sim.fail_closed_latched)
        self.assertTrue(sim.reset_fail_closed(True))
        self.assertFalse(sim.fail_closed_latched)

        oob_sim = CBFPointMassSimulator(cfg, initial_x=(1.02, 0.0))
        oob_rec = oob_sim.step()
        self.assertTrue(oob_rec.fail_closed_latched)
        self.assertFalse(oob_sim.reset_fail_closed(True))


class TestDeterminismAndCLI(unittest.TestCase):
    def test_bitwise_determinism_and_cli_exports(self) -> None:
        cli = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            trace1 = Path(tmp) / "trace1.jsonl"
            trace2 = Path(tmp) / "trace2.jsonl"
            proc1 = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all", "--json", "--trace-out", str(trace1)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            proc2 = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all", "--json", "--trace-out", str(trace2)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual(proc1.stdout, proc2.stdout)
            t1_text = trace1.read_text(encoding="utf-8")
            t2_text = trace2.read_text(encoding="utf-8")
            self.assertEqual(t1_text, t2_text)

            payload = json.loads(proc1.stdout)
            self.assertEqual(set(payload["experiments"].keys()), set(EXPERIMENT_NAMES))
            lines = [json.loads(line) for line in t1_text.splitlines() if line.strip()]
            self.assertGreater(len(lines), 1000)
            seen_exps = {row["experiment"] for row in lines}
            self.assertEqual(seen_exps, set(EXPERIMENT_NAMES))

            for exp in EXPERIMENT_NAMES:
                proc_one = subprocess.run(
                    [sys.executable, str(cli), "--experiment", exp, "--json"],
                    cwd=str(SANDBOX_DIR),
                    capture_output=True,
                    text=True,
                    check=True,
                )
                one_payload = json.loads(proc_one.stdout)
                self.assertEqual(list(one_payload["experiments"].keys()), [exp])


if __name__ == "__main__":
    unittest.main()
