"""Deterministic unit tests for the pure-CPU 1-DoF actuator SysID sandbox."""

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

from actuator_model import (  # noqa: E402
    ActuatorParams,
    DiscreteDelayQueue,
    SensorNoiseConfig,
    generate_rich_id_reference,
    inverse_dynamics_torque,
    rk4_step_zoh,
    simulate_actuator,
)
from sysid import (  # noqa: E402
    EXPERIMENT_NAMES,
    central_diff_accel,
    fit_ridge_for_delay,
    jacobi_eigenvalues_3x3,
    run_experiment,
    solve_linear_3x3,
)

FORBIDDEN_CALLS = {"eval", "exec", "compile", "__import__"}
REQUIRED_TRACE_KEYS = {
    "experiment",
    "tick",
    "t",
    "q_ref",
    "dq_ref",
    "q",
    "dq",
    "tau_cmd",
    "tau_eff",
    "tau_eff_mid",
    "tau_pred_before",
    "tau_pred_after",
    "residual",
    "saturated",
}


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dynamic_exec(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"actuator_model", "sysid", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "actuator_model.py",
            SANDBOX_DIR / "sysid.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "__init__.py",
            SANDBOX_DIR / "tests" / "test_sysid_sandbox.py",
        ]
        for path in py_files:
            source = path.read_text(encoding="utf-8")
            tree = ast.parse(source, filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertNotEqual(top, "importlib", f"{path}: importlib is forbidden")
                        self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertNotEqual(top, "importlib", f"{path}: importlib is forbidden")
                    self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.Call):
                    if isinstance(node.func, ast.Name):
                        self.assertNotIn(
                            node.func.id,
                            FORBIDDEN_CALLS,
                            f"{path}: forbidden dynamic call {node.func.id}",
                        )
                    elif isinstance(node.func, ast.Attribute):
                        self.assertNotIn(
                            node.func.attr,
                            FORBIDDEN_CALLS,
                            f"{path}: forbidden dynamic attribute call {node.func.attr}",
                        )


class TestNumericalPrimitives(unittest.TestCase):
    def test_jacobi_3x3_matches_analytical_spectrum(self) -> None:
        # Block-diagonal matrix: [[2, 1, 0], [1, 2, 0], [0, 0, 5]] has eigenvalues {1, 3, 5}.
        mat = [
            [2.0, 1.0, 0.0],
            [1.0, 2.0, 0.0],
            [0.0, 0.0, 5.0],
        ]
        evals, evecs = jacobi_eigenvalues_3x3(mat)
        self.assertAlmostEqual(evals[0], 1.0, places=11)
        self.assertAlmostEqual(evals[1], 3.0, places=11)
        self.assertAlmostEqual(evals[2], 5.0, places=11)
        # Check orthonormality V^T V = I and eigen-equation A v_k = lam_k v_k.
        for j in range(3):
            for k in range(3):
                dot = sum(evecs[i][j] * evecs[i][k] for i in range(3))
                self.assertAlmostEqual(dot, 1.0 if j == k else 0.0, places=11)
        for k in range(3):
            av = [sum(mat[i][j] * evecs[j][k] for j in range(3)) for i in range(3)]
            for i in range(3):
                self.assertAlmostEqual(av[i], evals[k] * evecs[i][k], places=11)

        # Coupled symmetric matrix with trace=6, known rank-2 matrix:
        # A = [[1, 1, 1], [1, 1, 1], [1, 1, 1]] has eigenvalues {0, 0, 3}.
        ones = [[1.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, 1.0]]
        evals_ones, _ = jacobi_eigenvalues_3x3(ones)
        self.assertAlmostEqual(evals_ones[0], 0.0, places=11)
        self.assertAlmostEqual(evals_ones[1], 0.0, places=11)
        self.assertAlmostEqual(evals_ones[2], 3.0, places=11)

    def test_linear_solver_and_ridge_analytical_check(self) -> None:
        # Exact solution of [[0, 2, 1], [1, -2, -3], [-1, 1, 2]] x = [-8, 0, 3] is [1, -2, -4]? Wait check:
        # 2*(-2) + (-4) = -8; 1 -2(-2) -3(-4) = 1+4+12=17. Use exact rhs computed directly:
        x_true = (1.5, -2.25, 0.75)
        mat = [
            [0.0, 2.0, 1.0],  # Forces partial pivoting on col 0!
            [3.0, -1.0, 2.0],
            [-1.5, 4.0, -0.5],
        ]
        rhs = [sum(mat[i][j] * x_true[j] for j in range(3)) for i in range(3)]
        x_sol = solve_linear_3x3(mat, rhs)
        for got, exp in zip(x_sol, x_true):
            self.assertAlmostEqual(got, exp, places=12)

        # Compare fit_ridge_for_delay against exact analytical column-normalized ridge formula.
        dt = 0.01
        v0 = 0.1
        dq = [0.0, 0.4, 1.1, 0.6, -0.5, -1.3, -0.4, 0.8, 1.5, 0.2]
        ddq, _, _ = central_diff_accel(dq, dt)
        true_j, true_b, true_tc = 0.04, 0.25, 0.50
        tau_cmd = [
            inverse_dynamics_torque(dq[k], ddq[k], true_j, true_b, true_tc, v0)
            for k in range(len(dq))
        ]
        lam = 0.05
        fit = fit_ridge_for_delay(
            dq,
            tau_cmd,
            dt,
            delay_ticks=0,
            d_max=0,
            friction_vel_scale=v0,
            tau_max=100.0,
            ridge_lambda=lam,
            exclude_saturated=False,
        )
        # Reconstruct exact normal equations over [1, len(dq)-2] using ZOH midpoint targets.
        rows = [(ddq[k], dq[k], math.tanh(dq[k] / v0)) for k in range(1, len(dq) - 1)]
        ys = [0.5 * (tau_cmd[k] + tau_cmd[k - 1]) for k in range(1, len(dq) - 1)]
        norms = [math.sqrt(sum(r[j] ** 2 for r in rows)) for j in range(3)]
        gram = [
            [
                sum((r[i] / norms[i]) * (r[j] / norms[j]) for r in rows) + (lam if i == j else 0.0)
                for j in range(3)
            ]
            for i in range(3)
        ]
        b_vec = [sum((r[i] / norms[i]) * y for r, y in zip(rows, ys)) for i in range(3)]
        theta_n = solve_linear_3x3(gram, b_vec)
        self.assertAlmostEqual(fit.inertia_hat, theta_n[0] / norms[0], places=12)
        self.assertAlmostEqual(fit.damping_hat, theta_n[1] / norms[1], places=12)
        self.assertAlmostEqual(fit.coulomb_hat, theta_n[2] / norms[2], places=12)


class TestDelayAndInputValidation(unittest.TestCase):
    def test_fifo_delay_queue_boundaries_and_saturation_order(self) -> None:
        q0 = DiscreteDelayQueue(delay_ticks=0, fill_value=0.0)
        self.assertEqual(q0.capacity, 1)
        self.assertEqual(q0.push_and_pop(1.5), 1.5)
        self.assertEqual(q0.push_and_pop(-2.0), -2.0)

        q3 = DiscreteDelayQueue(delay_ticks=3, fill_value=0.0)
        self.assertEqual(q3.capacity, 4)
        inputs = [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]
        outputs = [q3.push_and_pop(v) for v in inputs]
        self.assertEqual(outputs, [0.0, 0.0, 0.0, 10.0, 20.0, 30.0])
        q3.reset(-1.0)
        self.assertEqual(q3.push_and_pop(9.0), -1.0)

        # Verify delayed torque clips at tau_max inside simulate_actuator.
        params = ActuatorParams(
            inertia=0.03,
            viscous_damping=0.1,
            coulomb_friction=0.2,
            tau_max=1.5,
            delay_ticks=2,
        )
        trace = simulate_actuator(
            params,
            generate_rich_id_reference(scale=2.0),
            n_steps=40,
            dt=0.005,
            kp=30.0,
            kd=0.5,
            seed=7,
        )
        self.assertEqual(trace.tau_delayed[0], 0.0)
        self.assertEqual(trace.tau_delayed[1], 0.0)
        self.assertAlmostEqual(trace.tau_delayed[2], trace.tau_cmd[0], places=12)
        self.assertTrue(any(trace.saturated))
        for te in trace.tau_eff:
            self.assertLessEqual(abs(te), 1.5 + 1e-12)

    def test_invalid_inputs_are_strictly_rejected(self) -> None:
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.0, viscous_damping=0.1, coulomb_friction=0.1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=-0.02, viscous_damping=0.1, coulomb_friction=0.1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=True, viscous_damping=0.1, coulomb_friction=0.1)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=math.nan, viscous_damping=0.1, coulomb_friction=0.1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.03, viscous_damping=-0.1, coulomb_friction=0.1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.03, viscous_damping=0.1, coulomb_friction=-0.1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.03, viscous_damping=0.1, coulomb_friction=0.1, delay_ticks=-1)
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.03, viscous_damping=0.1, coulomb_friction=0.1, delay_ticks=True)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            ActuatorParams(inertia=0.03, viscous_damping=0.1, coulomb_friction=0.1, tau_max=math.inf)
        with self.assertRaises(ValueError):
            DiscreteDelayQueue(delay_ticks=-2)
        with self.assertRaises(ValueError):
            DiscreteDelayQueue(delay_ticks=False)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            SensorNoiseConfig(dq_std=-0.01)
        valid = ActuatorParams(inertia=0.03, viscous_damping=0.1, coulomb_friction=0.2)
        with self.assertRaises(ValueError):
            rk4_step_zoh(0.0, 0.0, 1.0, valid, dt=0.0)
        with self.assertRaises(ValueError):
            rk4_step_zoh(math.nan, 0.0, 1.0, valid, dt=0.005)
        with self.assertRaises(ValueError):
            fit_ridge_for_delay(
                [0.1] * 20,
                [10.0] * 20,  # every sample saturated!
                0.005,
                delay_ticks=0,
                d_max=2,
                friction_vel_scale=0.08,
                tau_max=1.0,
                exclude_saturated=True,
            )


class TestSysIdExperiments(unittest.TestCase):
    def test_nominal_id_recovers_params_and_delay(self) -> None:
        res = run_experiment("nominal_id")
        self.assertTrue(res.calibrated)
        self.assertTrue(res.selected_fit.raw_physically_valid)
        self.assertEqual(res.selected_fit.delay_ticks, res.config.true_params.delay_ticks)
        self.assertLess(res.selected_fit.condition_number, 10.0)
        self.assertLess(res.param_rel_errors["inertia"], 0.03)
        self.assertLess(res.param_rel_errors["viscous_damping"], 0.05)
        self.assertLess(res.param_rel_errors["coulomb_friction"], 0.05)
        self.assertGreater(res.holdout.energy_reduction_pct, 90.0)
        self.assertGreater(res.holdout.tracking_rmse_reduction_pct, 40.0)

    def test_delay_mismatch_diagnosis_vs_naive_d0(self) -> None:
        res = run_experiment("delay_mismatch")
        self.assertTrue(res.calibrated)
        self.assertIsNotNone(res.baseline_fit)
        assert res.baseline_fit is not None
        self.assertEqual(res.baseline_label, "naive_fixed_d0")
        self.assertEqual(res.baseline_fit.delay_ticks, 0)
        self.assertEqual(res.selected_fit.delay_ticks, 3)
        # Naive d=0 residual RMSE must be vastly worse than the delay-matched sweep winner.
        self.assertGreater(res.baseline_fit.residual_rmse, 4.5 * res.selected_fit.residual_rmse)
        self.assertLess(res.param_rel_errors["inertia"], 0.03)
        self.assertLess(res.param_rel_errors["viscous_damping"], 0.05)
        self.assertLess(res.param_rel_errors["coulomb_friction"], 0.05)

    def test_friction_saturation_masking_reduces_bias(self) -> None:
        res = run_experiment("friction_saturation")
        self.assertTrue(res.calibrated)
        self.assertGreater(res.id_saturated_count, 50)
        self.assertIsNotNone(res.baseline_fit)
        assert res.baseline_fit is not None
        tp = res.config.true_params
        unmasked_j_err = abs(res.baseline_fit.inertia_hat - tp.inertia) / tp.inertia
        masked_j_err = res.param_rel_errors["inertia"]
        self.assertLess(masked_j_err, 0.04)
        self.assertGreater(unmasked_j_err, 3.0 * masked_j_err)
        self.assertLess(res.param_rel_errors["coulomb_friction"], 0.06)

    def test_excitation_poor_warns_and_refuses_calibrated(self) -> None:
        res = run_experiment("excitation_poor")
        self.assertFalse(res.calibrated)
        self.assertGreater(res.selected_fit.condition_number, res.config.kappa_warn_threshold)
        self.assertTrue(any("HIGH_CONDITION_NUMBER" in w for w in res.warnings))
        max_rel_err = max(res.param_rel_errors.values())
        self.assertGreater(max_rel_err, 0.15)


class TestDeterminismAndCLI(unittest.TestCase):
    def test_bit_level_determinism_and_cli_outputs(self) -> None:
        script = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            trace1 = Path(tmp) / "run1.jsonl"
            trace2 = Path(tmp) / "run2.jsonl"
            cmd1 = [sys.executable, str(script), "--experiment", "all", "--json", "--trace-out", str(trace1)]
            cmd2 = [sys.executable, str(script), "--experiment", "all", "--json", "--trace-out", str(trace2)]
            proc1 = subprocess.run(cmd1, capture_output=True, text=True, check=True)
            proc2 = subprocess.run(cmd2, capture_output=True, text=True, check=True)

            # Bit-level exact repeatability across JSON stdout and JSONL trace files.
            self.assertEqual(proc1.stdout, proc2.stdout)
            bytes1 = trace1.read_bytes()
            bytes2 = trace2.read_bytes()
            self.assertEqual(bytes1, bytes2)
            self.assertGreater(len(bytes1), 0)

            payload = json.loads(proc1.stdout, parse_constant=self._reject_nan)
            exps = payload["experiments"]
            self.assertEqual([e["experiment"] for e in exps], list(EXPERIMENT_NAMES))

            lines = bytes1.decode("utf-8").splitlines()
            expected_rows = sum(e["holdout"]["window_end"] - e["holdout"]["window_start"] + 1 for e in exps)
            self.assertEqual(len(lines), expected_rows)
            for line in lines:
                row = json.loads(line, parse_constant=self._reject_nan)
                self.assertTrue(REQUIRED_TRACE_KEYS.issubset(row.keys()))
                self.assertIsInstance(row["experiment"], str)
                self.assertIsInstance(row["tick"], int)
                self.assertIsInstance(row["saturated"], bool)
                for key in REQUIRED_TRACE_KEYS - {"experiment", "tick", "saturated"}:
                    val = row[key]
                    self.assertIsInstance(val, (int, float))
                    self.assertNotIsInstance(val, bool)
                    self.assertTrue(math.isfinite(val))

            # Also verify human-readable mode exits cleanly and prints dynamic headers.
            human = subprocess.run(
                [sys.executable, str(script), "--experiment", "nominal_id"],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("dt=0.0050s", human.stdout)
            self.assertIn("d_max=6", human.stdout)
            self.assertIn("nominal_id", human.stdout)

    @staticmethod
    def _reject_nan(token: str) -> None:
        raise ValueError(f"Non-finite JSON constant encountered: {token}")


if __name__ == "__main__":
    unittest.main()
