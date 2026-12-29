"""Deterministic unit tests for the pure-CPU bimanual impedance sandbox."""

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

from controller import ControllerConfig  # noqa: E402
from linalg import (  # noqa: E402
    cross,
    eye,
    frob_norm,
    inv,
    mat_mul,
    mat_sub,
    mat_vec,
    norm2,
    skew,
    so3_exp,
    so3_log,
    solve,
    transpose,
    vec_sub,
)
from mechanics import BimanualParams, evaluate_contact  # noqa: E402
from run_sandbox import run_duality_and_scaling  # noqa: E402
from simulation import BiasEvent, DisturbanceEvent, SimulationConfig, run_simulation  # noqa: E402


class TestPureStdlib(unittest.TestCase):
    def test_zero_third_party_dependencies(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"linalg", "mechanics", "controller", "simulation", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "linalg.py",
            SANDBOX_DIR / "mechanics.py",
            SANDBOX_DIR / "controller.py",
            SANDBOX_DIR / "simulation.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "__init__.py",
            SANDBOX_DIR / "tests" / "test_bimanual_sandbox.py",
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


class TestLinalgAndSO3(unittest.TestCase):
    def test_skew_solve_and_inv(self) -> None:
        a = [0.2, -0.5, 1.3]
        b = [-0.7, 0.4, 0.9]
        self.assertLess(norm2(vec_sub(mat_vec(skew(a), b), cross(a, b))), 1e-15)

        m = [
            [4.0, 1.0, -2.0],
            [2.0, 5.0, 3.0],
            [-1.0, 2.0, 6.0],
        ]
        rhs = [3.0, -4.0, 5.0]
        x = solve(m, rhs)
        self.assertLess(norm2(vec_sub(mat_vec(m, x), rhs)), 1e-13)
        m_inv = inv(m)
        self.assertLess(frob_norm(mat_sub(mat_mul(m, m_inv), eye(3))), 1e-13)

    def test_so3_exp_log_round_trip(self) -> None:
        vectors = [
            [0.0, 0.0, 0.0],
            [1e-9, -2e-9, 3e-9],
            [0.3, -0.4, 0.5],
            [1.2, -0.7, 0.8],
            [math.pi - 1e-5, 0.0, 0.0],
        ]
        for w in vectors:
            r = so3_exp(w)
            ortho_err = frob_norm(mat_sub(mat_mul(transpose(r), r), eye(3)))
            self.assertLess(ortho_err, 1e-12)
            w_rec = so3_log(r)
            r_rec = so3_exp(w_rec)
            self.assertLess(frob_norm(mat_sub(r, r_rec)), 1e-11)


class TestGraspDualityAndScaling(unittest.TestCase):
    def test_duality_nullspace_power_and_unit_invariance(self) -> None:
        data = run_duality_and_scaling()
        unweighted, weighted = data["rows"]

        self.assertLess(unweighted["right_inv_frob_err"], 1e-12)
        self.assertLess(unweighted["nullspace_res_norm"], 1e-12)
        self.assertLess(unweighted["power_conservation_err"], 1e-12)
        self.assertFalse(unweighted["unit_invariant"])
        self.assertGreater(unweighted["m_vs_mm_motion_max_diff"], 0.1)
        self.assertGreater(unweighted["m_vs_mm_internal_max_diff"], 0.1)

        self.assertLess(weighted["right_inv_frob_err"], 1e-12)
        self.assertLess(weighted["nullspace_res_norm"], 1e-12)
        self.assertLess(weighted["w_orthogonality_err"], 1e-12)
        self.assertLess(weighted["power_conservation_err"], 1e-12)
        self.assertTrue(weighted["unit_invariant"])
        self.assertLess(weighted["m_vs_mm_motion_max_diff"], 1e-12)
        self.assertLess(weighted["m_vs_mm_internal_max_diff"], 1e-12)

        self.assertLess(data["projector_idempotence_err"], 1e-12)
        self.assertAlmostEqual(data["pure_mz_force_share"], 0.5, places=12)
        self.assertAlmostEqual(data["pure_mz_wrist_share"], 0.5, places=12)

    def test_unilateral_contact_and_friction_cone(self) -> None:
        # Tensile pull separates contact and zeroes transmitted wrench.
        sep = evaluate_contact([-5.0, 0.0, 3.0, 0.0, 0.0, 0.0], (1.0, 0.0, 0.0), 0.5, 0.425)
        self.assertTrue(sep.separated)
        self.assertEqual(sep.applied_wrench, [0.0] * 6)

        # Sufficient compression keeps tangential shear inside Coulomb cone.
        stick = evaluate_contact([30.0, 0.0, 10.0, 0.0, 0.0, 0.0], (1.0, 0.0, 0.0), 0.5, 0.425)
        self.assertFalse(stick.separated)
        self.assertFalse(stick.friction_violated)
        self.assertAlmostEqual(stick.friction_util, 10.0 / 15.0, places=12)

        # Insufficient compression violates friction cone and caps tangential force at mu_k * f_n.
        slip = evaluate_contact([12.0, 0.0, 9.81, 0.0, 0.0, 0.0], (1.0, 0.0, 0.0), 0.5, 0.425)
        self.assertFalse(slip.separated)
        self.assertTrue(slip.friction_violated)
        self.assertAlmostEqual(slip.applied_wrench[2], 0.425 * 12.0, places=12)


class TestSimulationScenarios(unittest.TestCase):
    def test_nominal_zero_slip_zero_overlimit(self) -> None:
        p = BimanualParams()
        for mode in ("rigid_independent", "impedance_unprotected", "impedance_protected"):
            res = run_simulation(SimulationConfig(
                name="nominal",
                params=p,
                controller=ControllerConfig(mode=mode, f_grip_des_n=35.0),
            ))
            self.assertFalse(res.dropped)
            self.assertFalse(res.slip_violated)
            self.assertFalse(res.separated)
            self.assertFalse(res.overlimit)
            self.assertLess(res.final_pos_err_m, 1e-3)
            if mode != "rigid_independent":
                self.assertLess(res.max_nullspace_res, 1e-12)

    def test_low_grip_slip_and_adaptive_rescue(self) -> None:
        p = BimanualParams()
        unrescued = run_simulation(SimulationConfig(
            name="slip_low_grip",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=12.0, adaptive_squeeze=False),
        ))
        self.assertTrue(unrescued.slip_violated)
        self.assertTrue(unrescued.dropped)
        self.assertEqual(unrescued.drop_reason, "slip_exceeded")

        rescued = run_simulation(SimulationConfig(
            name="slip_rescue",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=12.0, adaptive_squeeze=True),
        ))
        self.assertFalse(rescued.dropped)
        self.assertFalse(rescued.overlimit)
        self.assertGreater(rescued.adaptive_ticks, 0)
        self.assertLess(rescued.max_normal_force_n, p.f_int_max_n + 1e-9)

    def test_overlimit_excess_grip_and_2mm_bias(self) -> None:
        p = BimanualParams()
        unprot = run_simulation(SimulationConfig(
            name="overlimit_cmd_95n",
            params=p,
            controller=ControllerConfig(mode="impedance_unprotected", f_grip_des_n=95.0),
        ))
        prot = run_simulation(SimulationConfig(
            name="overlimit_cmd_95n",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=95.0),
        ))
        self.assertTrue(unprot.overlimit)
        self.assertGreater(unprot.max_normal_force_n, 90.0)
        self.assertFalse(prot.overlimit)
        self.assertGreater(prot.clamp_ticks, 0)
        self.assertLessEqual(prot.max_normal_force_n, p.f_int_max_n + 1e-9)
        self.assertLess(prot.max_nullspace_res, 1e-12)

        bias = (BiasEvent(t_start=0.0, t_end=2.5, offset_o=(-0.002, 0.0, 0.0)),)
        rigid_bias = run_simulation(SimulationConfig(
            name="overlimit_bias_2mm",
            params=p,
            controller=ControllerConfig(mode="rigid_independent", f_grip_des_n=35.0),
            biases=bias,
        ))
        imp_bias = run_simulation(SimulationConfig(
            name="overlimit_bias_2mm",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=35.0),
            biases=bias,
        ))
        self.assertTrue(rigid_bias.overlimit)
        self.assertGreater(rigid_bias.max_normal_force_n, 100.0)
        self.assertFalse(imp_bias.overlimit)
        self.assertLess(imp_bias.max_normal_force_n, p.f_int_max_n)

    def test_tensile_separation_drops_object(self) -> None:
        p = BimanualParams()
        res = run_simulation(SimulationConfig(
            name="tensile_separation",
            params=p,
            controller=ControllerConfig(mode="rigid_independent", f_grip_des_n=0.0),
            biases=(BiasEvent(t_start=0.0, t_end=2.5, offset_o=(0.002, 0.0, 0.0)),),
        ))
        self.assertTrue(res.separated)
        self.assertTrue(res.dropped)

    def test_disturbance_and_slave_offset_recovery(self) -> None:
        p = BimanualParams()
        dist = (DisturbanceEvent(t_start=0.5, t_end=0.8, force_w=(0.0, 10.0, -6.0), torque_o=(0.0, 0.8, 0.0)),)
        bias = (BiasEvent(t_start=0.5, t_end=2.5, offset_o=(-0.002, 0.002, -0.001)),)

        rigid = run_simulation(SimulationConfig(
            name="disturbance_recovery",
            params=p,
            controller=ControllerConfig(mode="rigid_independent", f_grip_des_n=35.0),
            disturbances=dist,
            biases=bias,
        ))
        prot = run_simulation(SimulationConfig(
            name="disturbance_recovery",
            params=p,
            controller=ControllerConfig(mode="impedance_protected", f_grip_des_n=35.0),
            disturbances=dist,
            biases=bias,
        ))
        self.assertTrue(rigid.overlimit)
        self.assertFalse(prot.overlimit)
        self.assertFalse(prot.dropped)
        self.assertLess(prot.final_pos_err_m, 0.005)
        self.assertLess(prot.max_nullspace_res, 1e-12)

    def test_determinism_and_cli_json_jsonl_export(self) -> None:
        cfg = SimulationConfig(name="nominal", controller=ControllerConfig(mode="impedance_protected"))
        r1 = run_simulation(cfg)
        r2 = run_simulation(cfg)
        self.assertEqual(r1, r2)

        cli_json = subprocess.run(
            [sys.executable, str(SANDBOX_DIR / "run_sandbox.py"), "--experiment", "duality", "--json"],
            check=True,
            capture_output=True,
            text=True,
        )
        parsed = json.loads(cli_json.stdout)
        self.assertIn("duality", parsed)
        self.assertTrue(parsed["duality"]["rows"][1]["unit_invariant"])

        with tempfile.TemporaryDirectory() as tmp:
            trace_file = Path(tmp) / "trace.jsonl"
            cli_trace = subprocess.run(
                [
                    sys.executable,
                    str(SANDBOX_DIR / "run_sandbox.py"),
                    "--trace-out",
                    str(trace_file),
                    "--f-grip",
                    "12.0",
                    "--adaptive",
                    "--json",
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            summary = json.loads(cli_trace.stdout)
            lines = trace_file.read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(lines), summary["trace_rows"])
            self.assertGreater(len(lines), 100)
            first = json.loads(lines[0])
            for key in ("tick", "t", "pos_x", "fn_left_n", "util_max", "slip_disp_m", "clamp_alpha"):
                self.assertIn(key, first)


if __name__ == "__main__":
    unittest.main()
