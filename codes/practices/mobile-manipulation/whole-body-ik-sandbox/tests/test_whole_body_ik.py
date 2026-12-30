"""Deterministic unit tests for the pure-CPU whole-body IK sandbox."""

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

from kinematics import (  # noqa: E402
    PlanarMobileManipulator,
    TEACHING_DISCLAIMER,
    adaptive_damping,
    arm_world_jacobian,
    build_secondary_velocity,
    condition_number,
    det_3x3,
    dls_singular_gain,
    forward_kinematics,
    invert_3x3,
    jacobi_eigenvalues_3x3_sym,
    joint_limit_centering_gradient,
    mat_frobenius_norm,
    mat_max_abs_diff,
    mat_mul,
    mat_transpose,
    mat_vec,
    omni_constraint_matrix,
    require_finite_number,
    require_strict_int,
    require_vector,
    singular_values_3x3_gram,
    solve_3x3_gaussian,
    vec_norm,
    whole_body_ik_step_velocity,
    whole_body_jacobian,
    whole_body_jacobian_body,
    wrap_angle,
    yoshikawa_manipulability,
)
from run_sandbox import EXPERIMENT_NAMES  # noqa: E402
from simulator import (  # noqa: E402
    SimConfig,
    default_model,
    run_coordinated_reach,
    run_fixed_base_fail,
    run_joint_limit_nullspace,
    run_singularity_damping,
    scale_velocity_uniform,
    simulate_ik_rollout,
)


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dynamic_exec(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"kinematics", "simulator", "run_sandbox"}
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
        self.assertIn("zero third-party deps", TEACHING_DISCLAIMER)
        self.assertIn("ISO 10218-1/2:2025", TEACHING_DISCLAIMER)
        self.assertIn("E-stop/STO", TEACHING_DISCLAIMER)


class TestValidationAndLinearAlgebra(unittest.TestCase):
    def test_input_validation_rejects_bad_types_and_non_finite(self) -> None:
        for bad in (True, False, None, math.nan, math.inf, -math.inf, "0.5", []):
            with self.assertRaises(ValueError):
                require_finite_number(bad, "x")
        for bad_int in (True, False, None, 1.0, "1"):
            with self.assertRaises(ValueError):
                require_strict_int(bad_int, "k")
        with self.assertRaises(ValueError):
            require_vector([1.0, 2.0], 3, "v")
        with self.assertRaises(ValueError):
            require_vector("123", 3, "s")
        with self.assertRaises(ValueError):
            PlanarMobileManipulator(link_lengths=(0.4, 0.0, 0.2))
        with self.assertRaises(ValueError):
            PlanarMobileManipulator(q_a_min=(1.0, -1.0, -1.0), q_a_max=(0.5, 1.0, 1.0))
        with self.assertRaises(ValueError):
            PlanarMobileManipulator(xi_max=(0.5, 0.5, -1.0, 1.0, 1.0, 1.0))

        model = default_model()
        cfg = SimConfig(steps=5)
        with self.assertRaises(ValueError):
            simulate_ik_rollout(model, (0.0, 0.0, 0.0, 0.0, 0.0, 0.0), (math.nan, 0.0, 0.0), cfg, experiment="t", variant="v")
        with self.assertRaises(ValueError):
            simulate_ik_rollout(model, (0.0, 0.0, 0.0, 5.0, 0.0, 0.0), (1.0, 0.0, 0.0), cfg, experiment="t", variant="v")

    def test_gaussian_elimination_partial_pivoting_and_singular_rejection(self) -> None:
        # Leading zero requires row swap (partial pivoting).
        mat = [
            [0.0, 2.0, -1.0],
            [3.0, -1.0, 2.0],
            [-2.0, 1.0, 2.0],
        ]
        rhs = (1.0, 7.0, 3.0)
        x = solve_3x3_gaussian(mat, rhs)
        recon = mat_vec(mat, x)
        for i in range(3):
            self.assertAlmostEqual(recon[i], rhs[i], places=12)

        inv = invert_3x3(mat)
        ident = mat_mul(mat, inv)
        eye3 = [[1.0 if i == j else 0.0 for j in range(3)] for i in range(3)]
        self.assertLess(mat_max_abs_diff(ident, eye3), 1e-12)

        singular = [
            [1.0, 2.0, 3.0],
            [2.0, 4.0, 6.0],
            [0.0, 1.0, 1.0],
        ]
        with self.assertRaises(ValueError):
            solve_3x3_gaussian(singular, (1.0, 2.0, 3.0))

    def test_jacobi_eigenvalues_singular_values_and_collinear_singularity(self) -> None:
        sym = [
            [4.0, 1.5, -0.7],
            [1.5, 2.5, 0.8],
            [-0.7, 0.8, 3.2],
        ]
        eigvals, eigvecs = jacobi_eigenvalues_3x3_sym(sym)
        self.assertGreaterEqual(eigvals[0], eigvals[1])
        self.assertGreaterEqual(eigvals[1], eigvals[2])
        vt_v = mat_mul(mat_transpose(eigvecs), eigvecs)
        eye3 = [[1.0 if i == j else 0.0 for j in range(3)] for i in range(3)]
        self.assertLess(mat_max_abs_diff(vt_v, eye3), 1e-12)
        diag = [[eigvals[i] if i == j else 0.0 for j in range(3)] for i in range(3)]
        recon = mat_mul(mat_mul(eigvecs, diag), mat_transpose(eigvecs))
        self.assertLess(mat_max_abs_diff(recon, sym), 1e-12)

        model = default_model()
        q_reg = (0.3, -0.2, 0.5, 0.4, -0.9, 0.6)
        j_wb = whole_body_jacobian(model, q_reg)
        w_raw, sigmas = yoshikawa_manipulability(j_wb)
        gram = mat_mul(j_wb, mat_transpose(j_wb))
        self.assertAlmostEqual(w_raw, math.sqrt(max(0.0, det_3x3(gram))), places=11)
        self.assertAlmostEqual(w_raw, sigmas[0] * sigmas[1] * sigmas[2], places=12)

        # Characteristic length scaling multiplies the angular row by L_c.
        w_scaled_2, _ = yoshikawa_manipulability(j_wb, char_length_m=2.0)
        self.assertAlmostEqual(w_scaled_2, 2.0 * w_raw, places=11)

        # Collinear arm singularity (q_a = 0,0,0):
        # - Unrotated (theta_b = 0): row 0 is identically 0 -> sigma_min = 0 to machine precision.
        # - Rotated (theta_b = 0.4): Gram matrix J J^T hits float64 rounding floor O(sqrt(eps_mach)) ~ 1.5e-8.
        j_col_0 = arm_world_jacobian(model, (0.0, 0.0, 0.0, 0.0, 0.0, 0.0))
        w_col_0, sig_col_0 = yoshikawa_manipulability(j_col_0)
        self.assertLess(sig_col_0[2], 1e-12)
        self.assertLess(w_col_0, 1e-12)
        self.assertTrue(math.isinf(condition_number(sig_col_0)))

        j_col = arm_world_jacobian(model, (0.0, 0.0, 0.4, 0.0, 0.0, 0.0))
        w_col, sig_col = yoshikawa_manipulability(j_col)
        self.assertLess(sig_col[2], 1e-7)
        self.assertLess(w_col, 1e-7)

    def test_wrap_angle_and_body_frame_jacobian(self) -> None:
        self.assertAlmostEqual(wrap_angle(-math.pi), math.pi, places=12)
        self.assertAlmostEqual(wrap_angle(3.0 * math.pi), math.pi, places=12)
        self.assertAlmostEqual(wrap_angle(-0.25), -0.25, places=12)

        model = default_model()
        q = (0.5, -0.3, 0.85, -0.4, 1.1, -0.7)
        j_world = whole_body_jacobian(model, q)
        j_body = whole_body_jacobian_body(model, q)
        s_world = singular_values_3x3_gram(j_world)
        s_body = singular_values_3x3_gram(j_body)
        for i in range(3):
            self.assertAlmostEqual(s_world[i], s_body[i], places=11)
        rot_b_to_w = omni_constraint_matrix(q[2])
        self.assertLess(mat_max_abs_diff(mat_mul(rot_b_to_w, j_body), j_world), 1e-12)


class TestDifferentialKinematicsAndDLS(unittest.TestCase):
    def test_fk_and_whole_body_jacobian_central_finite_difference(self) -> None:
        model = PlanarMobileManipulator(link_lengths=(0.48, 0.37, 0.29), mount_xy=(0.18, -0.07), mount_yaw=0.22)
        eps = 1e-6
        test_states = [
            (0.0, 0.0, 0.0, 0.4, -0.8, 0.5),
            (0.65, -0.42, 0.73, -0.9, 1.2, -0.4),
            (-0.3, 0.8, -1.9, 1.1, -1.3, 0.9),
        ]
        for q in test_states:
            j_wb = whole_body_jacobian(model, q)
            s_omni = omni_constraint_matrix(q[2])
            # Map independent velocity basis e_k -> generalized dq via diag(S_omni, I_3).
            for k in range(6):
                dq = [0.0] * 6
                if k < 3:
                    dq[0] = s_omni[0][k]
                    dq[1] = s_omni[1][k]
                    dq[2] = s_omni[2][k]
                else:
                    dq[k] = 1.0
                qp = tuple(q[i] + eps * dq[i] for i in range(6))
                qm = tuple(q[i] - eps * dq[i] for i in range(6))
                xp = forward_kinematics(model, qp)
                xm = forward_kinematics(model, qm)
                fd = (
                    (xp[0] - xm[0]) / (2.0 * eps),
                    (xp[1] - xm[1]) / (2.0 * eps),
                    wrap_angle(xp[2] - xm[2]) / (2.0 * eps),
                )
                for r in range(3):
                    self.assertLess(abs(j_wb[r][k] - fd[r]), 1e-6)

    def test_nullspace_orthogonality_and_exact_damping_leakage_identity(self) -> None:
        model = default_model()
        q = (0.2, -0.1, 0.3, 0.7, -1.1, 0.5)
        j_wb = whole_body_jacobian(model, q)
        grad_qa = joint_limit_centering_gradient(model, q[3:6])
        xi_0 = build_secondary_velocity(3.0, grad_qa, 0.0, attenuate_by_damping=False)

        for weights in ((1.0, 1.0, 1.0, 1.0, 1.0, 1.0), (4.0, 2.0, 5.0, 1.0, 1.5, 0.8)):
            res0 = whole_body_ik_step_velocity(j_wb, (0.1, -0.05, 0.2), weights, 0.0, xi_0)
            self.assertLessEqual(vec_norm(res0.nullspace_leakage), 1e-11)
            self.assertLessEqual(vec_norm(res0.primary_residual), 1e-11)

            lam = 0.15
            res_d = whole_body_ik_step_velocity(j_wb, (0.1, -0.05, 0.2), weights, lam, xi_0)
            leak_norm = vec_norm(res_d.nullspace_leakage)
            self.assertGreater(leak_norm, 1e-5)

            # Closed-form identity: J (I - J^{#,W,lam} J) xi_0 = lam^2 (G_W + lam^2 I)^{-1} J xi_0
            w_inv_jt = [[j_wb[r][c] / weights[c] for r in range(3)] for c in range(6)]
            gram_w = mat_mul(j_wb, w_inv_jt)
            for i in range(3):
                gram_w[i][i] += lam * lam
            rhs = mat_vec(j_wb, xi_0)
            rhs_scaled = tuple((lam * lam) * val for val in rhs)
            expected_leak = mat_vec(invert_3x3(gram_w), rhs_scaled)
            diff = tuple(res_d.nullspace_leakage[i] - expected_leak[i] for i in range(3))
            self.assertLess(vec_norm(diff), 1e-12)

        # Damping attenuation strictly reduces secondary velocity norm when damping > 0.
        xi0_raw = build_secondary_velocity(3.0, grad_qa, 0.20, attenuate_by_damping=False)
        xi0_att = build_secondary_velocity(3.0, grad_qa, 0.20, attenuate_by_damping=True, lambda_ref=0.10)
        self.assertLess(vec_norm(xi0_att), vec_norm(xi0_raw))

    def test_dls_singular_gain_upper_bound_and_adaptive_schedule(self) -> None:
        for lam in (0.01, 0.05, 0.10, 0.25):
            bound = 1.0 / (2.0 * lam)
            self.assertAlmostEqual(dls_singular_gain(lam, lam), bound, places=12)
            for k in range(101):
                sigma = k * (0.05 * lam)
                self.assertLessEqual(dls_singular_gain(sigma, lam), bound + 1e-15)

        self.assertEqual(adaptive_damping(0.10, lambda_max=0.25, sigma_threshold=0.08), 0.0)
        self.assertAlmostEqual(adaptive_damping(0.0, lambda_max=0.25, sigma_threshold=0.08), 0.25, places=12)
        mid_lam = adaptive_damping(0.04, lambda_max=0.25, sigma_threshold=0.08)
        self.assertGreater(mid_lam, 0.0)
        self.assertLess(mid_lam, 0.25)

    def test_uniform_velocity_saturation_preserves_direction(self) -> None:
        limits = (0.5, 0.5, 1.0, 1.5, 1.5, 2.0)
        xi_ok = (0.2, -0.1, 0.3, 0.5, -0.4, 0.8)
        out_ok, sat_ok, ratio_ok = scale_velocity_uniform(xi_ok, limits)
        self.assertFalse(sat_ok)
        self.assertLessEqual(ratio_ok, 1.0)
        self.assertEqual(out_ok, xi_ok)

        xi_high = (2.0, -1.0, 1.0, 3.0, -1.5, 2.0)
        out_hi, sat_hi, ratio_hi = scale_velocity_uniform(xi_high, limits)
        self.assertTrue(sat_hi)
        self.assertAlmostEqual(ratio_hi, 4.0, places=12)
        self.assertAlmostEqual(max(abs(out_hi[i]) / limits[i] for i in range(6)), 1.0, places=12)
        # Direction cosine must equal 1.0.
        dot = sum(xi_high[i] * out_hi[i] for i in range(6))
        cos_sim = dot / (vec_norm(xi_high) * vec_norm(out_hi))
        self.assertAlmostEqual(cos_sim, 1.0, places=12)


class TestExperimentsAndCLI(unittest.TestCase):
    def test_fixed_base_fail_vs_coordinated_reach(self) -> None:
        fb, _ = run_fixed_base_fail()
        cr, _ = run_coordinated_reach()
        self.assertFalse(fb["summary"]["converged"])
        self.assertGreater(fb["summary"]["final_pos_err_m"], 0.50)
        self.assertTrue(cr["summary"]["converged"])
        self.assertLess(cr["summary"]["final_pos_err_m"], 0.005)
        self.assertLess(cr["summary"]["final_ori_err_rad"], 0.01)
        self.assertGreater(cr["summary"]["final_w_raw"], fb["summary"]["final_w_raw"])
        self.assertGreater(cr["summary"]["base_travel_m"], 0.5)

    def test_joint_limit_nullspace_improves_margin_and_shows_leakage(self) -> None:
        jl, _ = run_joint_limit_nullspace()
        no_ns = jl["variants"]["no_nullspace"]
        exact_ns = jl["variants"]["nullspace_exact_lambda0"]
        damped_ns = jl["variants"]["nullspace_damped_015"]
        self.assertGreater(exact_ns["final_limit_margin_min"], no_ns["final_limit_margin_min"] + 0.05)
        self.assertGreater(exact_ns["final_h_limit"], no_ns["final_h_limit"])
        self.assertLessEqual(jl["one_step_orthogonality"]["lambda_0_leak_norm"], 1e-11)
        self.assertGreater(jl["one_step_orthogonality"]["damped_015_leak_norm"], 1e-3)
        self.assertLess(
            jl["one_step_orthogonality"]["damped_015_attenuated_leak_norm"],
            jl["one_step_orthogonality"]["damped_015_leak_norm"],
        )
        self.assertLess(damped_ns["final_pos_err_m"], 0.05)

    def test_singularity_damping_limits_velocity_spike(self) -> None:
        sd, _ = run_singularity_damping()
        self.assertLess(sd["exact_collinear_check"]["w_raw"], 1e-12)
        tiny = sd["variants"]["tiny_damping_1e4"]
        fixed = sd["variants"]["fixed_damping_010"]
        adap = sd["variants"]["adaptive_damping"]
        self.assertGreater(tiny["peak_gain_ratio"], 5.0 * fixed["peak_gain_ratio"])
        self.assertGreater(tiny["max_raw_sat_ratio"], fixed["max_raw_sat_ratio"])
        self.assertLessEqual(fixed["peak_gain_ratio"], 1.0 / (2.0 * 0.10) + 1e-6)
        self.assertLess(adap["peak_raw_xi_norm"], tiny["peak_raw_xi_norm"])
        self.assertLess(adap["final_pos_err_m"], 0.02)

    def test_cli_dynamic_titles_determinism_and_trace_roundtrip(self) -> None:
        script = SANDBOX_DIR / "run_sandbox.py"
        for exp in EXPERIMENT_NAMES:
            proc = subprocess.run(
                [sys.executable, str(script), "--experiment", exp],
                capture_output=True,
                text=True,
                check=True,
            )
            first_line = proc.stdout.splitlines()[0]
            self.assertIn(f"experiment: {exp}", first_line)

        with tempfile.TemporaryDirectory() as tmpdir:
            trace_path = Path(tmpdir) / "trace.jsonl"
            p1 = subprocess.run(
                [sys.executable, str(script), "--experiment", "all", "--json", "--trace-out", str(trace_path)],
                capture_output=True,
                text=True,
                check=True,
            )
            p2 = subprocess.run(
                [sys.executable, str(script), "--experiment", "all", "--json", "--trace-out", str(trace_path)],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual(p1.stdout, p2.stdout)
            data = json.loads(p1.stdout)
            self.assertEqual(data["experiment"], "all")
            self.assertIn("zero third-party deps", data["disclaimer"])
            self.assertGreater(data["trace_record_count"], 500)

            lines = trace_path.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), data["trace_record_count"])
            sample = json.loads(lines[0])
            for key in ("experiment", "variant", "step", "t_s", "q", "x_ee", "x_des", "damping", "w_raw", "w_scaled"):
                self.assertIn(key, sample)
            # Check strict non-decreasing time within each (experiment, variant) group.
            prev_t: dict[tuple[str, str], float] = {}
            for line in lines:
                rec = json.loads(line)
                group = (rec["experiment"], rec["variant"])
                if group in prev_t:
                    self.assertGreater(rec["t_s"], prev_t[group])
                prev_t[group] = rec["t_s"]
            # Check mat_frobenius_norm helper is well-behaved on empty-free data.
            self.assertGreater(mat_frobenius_norm([[1.0, 0.0], [0.0, 1.0]]), 0.0)


if __name__ == "__main__":
    unittest.main()
