"""Deterministic unit tests for the pure-CPU 2D ReKep-style constraint sandbox."""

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

from constraints import (  # noqa: E402
    ConstraintSpec,
    FAIL_CLOSED_VIOLATION,
    StageSpec,
    make_align_to_target_constraint,
    make_keep_level_upright_constraint,
    make_keypoint_distance_constraint,
    make_obstacle_clearance_constraint,
)
from geometry import (  # noqa: E402
    Pose2D,
    mat_mul,
    mat_vec,
    propagate_attached_keypoints,
    se2_compose,
    se2_inverse,
    se2_inverse_matrix,
    se2_to_matrix,
    solve_linear_system,
    transform_point,
    transform_point_homogeneous,
    vec_norm,
    vec_sub,
    wrap_angle,
)
from monitor import BoundedBacktrackMonitor  # noqa: E402
from optimizer import (  # noqa: E402
    STATUS_CONVERGED,
    STATUS_INFEASIBLE,
    STATUS_INVALID_NAN,
    STATUS_MAX_ITER,
    SolverConfig,
    active_subgoal_jacobian,
    solve_path,
    solve_subgoal,
)
from run_sandbox import (  # noqa: E402
    DEFAULT_BOUNDS,
    run_backtrack,
    run_conflict_contradiction,
    run_conflict_obstacle,
    run_detour,
    run_experiments,
    run_nominal,
)


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dynamic_exec(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"geometry", "constraints", "optimizer", "monitor", "run_sandbox"}
        forbidden_calls = {"eval", "exec", "compile", "__import__"}
        py_files = [
            SANDBOX_DIR / "geometry.py",
            SANDBOX_DIR / "constraints.py",
            SANDBOX_DIR / "optimizer.py",
            SANDBOX_DIR / "monitor.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "__init__.py",
            SANDBOX_DIR / "tests" / "test_rekep_sandbox.py",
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


class TestGeometry(unittest.TestCase):
    def test_se2_round_trip_and_rigid_attachment(self) -> None:
        p0 = Pose2D(0.15, 0.22, 0.35)
        p1 = Pose2D(0.48, 0.31, -0.27)
        t0 = se2_to_matrix(p0)
        t0_inv = se2_inverse_matrix(t0)
        prod = mat_mul(t0, t0_inv)
        for i in range(3):
            for j in range(3):
                self.assertAlmostEqual(prod[i][j], 1.0 if i == j else 0.0, places=13)

        composed = se2_compose(p0, se2_inverse(p0))
        self.assertAlmostEqual(composed.x, 0.0, places=13)
        self.assertAlmostEqual(composed.y, 0.0, places=13)
        self.assertAlmostEqual(composed.theta, 0.0, places=13)

        self.assertAlmostEqual(wrap_angle(3.0 * math.pi), math.pi, places=13)
        self.assertAlmostEqual(wrap_angle(-math.pi), math.pi, places=13)
        self.assertTrue(math.isnan(wrap_angle(math.nan)))

        # Verify rigid attachment matches T(p1) * T(p0)^{-1} * k_0 and preserves distances.
        kp0 = (
            (0.15, 0.22),
            (0.27, 0.24),
            (0.15, 0.32),
            (0.60, 0.18),
        )
        kp1 = propagate_attached_keypoints(kp0, p0, p1, (0, 1, 2))
        t_rel = mat_mul(se2_to_matrix(p1), t0_inv)
        for idx in (0, 1, 2):
            expected = transform_point_homogeneous(t_rel, kp0[idx])
            self.assertAlmostEqual(kp1[idx][0], expected[0], places=13)
            self.assertAlmostEqual(kp1[idx][1], expected[1], places=13)
        # Non-attached environment keypoint remains fixed.
        self.assertEqual(kp1[3], kp0[3])
        # Pairwise distances among attached keypoints remain invariant.
        d0 = math.hypot(kp0[1][0] - kp0[0][0], kp0[1][1] - kp0[0][1])
        d1 = math.hypot(kp1[1][0] - kp1[0][0], kp1[1][1] - kp1[0][1])
        self.assertAlmostEqual(d0, d1, places=13)

        # Direct point transform consistency.
        local_pt = (0.12, -0.05)
        self.assertAlmostEqual(transform_point(p0, local_pt)[0], transform_point_homogeneous(t0, local_pt)[0], places=13)

    def test_linear_solver_pivoting_and_singular_guard(self) -> None:
        # Requires row swap due to zero leading pivot.
        a = [
            [0.0, 2.0, 1.0],
            [3.0, -1.0, 2.0],
            [1.0, 1.0, -1.0],
        ]
        b = [4.0, 7.0, 0.0]
        x = solve_linear_system(a, b)
        self.assertLess(vec_norm(vec_sub(mat_vec(a, x), b)), 1e-13)

        with self.assertRaises(ValueError):
            solve_linear_system([[1.0, 2.0], [2.0, 4.0]], [1.0, 2.0])
        with self.assertRaises(ValueError):
            solve_linear_system([[1.0, math.nan], [0.0, 1.0]], [1.0, 1.0])
        with self.assertRaises(ValueError):
            solve_linear_system([[1.0, 0.0], [0.0, 1.0]], [1.0, math.inf])


class TestConstraintsAndFailClosed(unittest.TestCase):
    def test_constraint_signs_degeneracy_and_nan_fail_closed(self) -> None:
        kp_ok = ((0.0, 0.0), (0.12, 0.0), (0.0, 0.10), (0.12, 0.0))
        align = make_align_to_target_constraint("align", 1, 3, offset=(0.0, 0.0), tol_m=0.01)
        obs = make_obstacle_clearance_constraint("obs", 0, (0.0, 0.0), 0.05, safety_margin_m=0.02)
        upright = make_keep_level_upright_constraint("up", 0, 2, min_cos_upright=0.94)
        dist = make_keypoint_distance_constraint("grasp", 0, 1, max_dist_m=0.15)

        self.assertLess(align.fn(kp_ok), 0.0)
        self.assertGreater(obs.fn(kp_ok), 0.0)
        self.assertLess(upright.fn(kp_ok), 0.0)
        self.assertLess(dist.fn(kp_ok), 0.0)

        # Degenerate zero-length axis must fail closed with positive violation.
        kp_degen = ((0.0, 0.0), (0.12, 0.0), (0.0, 0.0), (0.12, 0.0))
        self.assertEqual(upright.fn(kp_degen), FAIL_CLOSED_VIOLATION)
        self.assertGreater(upright.fn(kp_degen), 0.0)

        # NaN / Inf keypoints must return positive fail-closed violations in every builder.
        kp_nan = ((math.nan, 0.0), (0.12, 0.0), (0.0, math.inf), (0.12, 0.0))
        for spec in (align, obs, upright, dist):
            self.assertEqual(spec.fn(kp_nan), FAIL_CLOSED_VIOLATION)

    def test_keep_level_upright_rejects_short_or_non_finite_ref_axis(self) -> None:
        with self.assertRaises(ValueError):
            make_keep_level_upright_constraint("bad_empty", 0, 1, ref_axis=())  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            make_keep_level_upright_constraint("bad_len1", 0, 1, ref_axis=(1.0,))  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            make_keep_level_upright_constraint("bad_bool", 0, 1, ref_axis=(True, 0.0))  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            make_keep_level_upright_constraint("bad_nan", 0, 1, ref_axis=(math.nan, 1.0))


class TestOptimizer(unittest.TestCase):
    def test_jacobian_and_damping_stability(self) -> None:
        p0 = Pose2D(0.10, 0.20, 0.0)
        q = Pose2D(0.22, 0.25, 0.30)
        kp0 = ((0.10, 0.20), (0.22, 0.22), (0.10, 0.30), (0.55, 0.25))
        align = make_align_to_target_constraint("align", 1, 3, offset=(0.0, 0.0), tol_m=0.01, weight=4.0)
        upright = make_keep_level_upright_constraint("up", 0, 2, min_cos_upright=0.98, weight=2.0)
        cfg = SolverConfig(reg_weight=0.0)

        jac_out = active_subgoal_jacobian(q, p0, kp0, p0, (0, 1, 2), (align, upright), cfg)
        self.assertIsNotNone(jac_out)
        assert jac_out is not None
        jac, _, raw_vals, _ = jac_out

        # Analytical gradient of c_align(q) wrt (x, y, theta) at pose q:
        r_spout = (0.12, 0.02)
        c, s = math.cos(q.theta), math.sin(q.theta)
        sx = q.x + c * r_spout[0] - s * r_spout[1]
        sy = q.y + s * r_spout[0] + c * r_spout[1]
        dx, dy = sx - 0.55, sy - 0.25
        dist = math.hypot(dx, dy)
        dsx_dtheta = -s * r_spout[0] - c * r_spout[1]
        dsy_dtheta = c * r_spout[0] - s * r_spout[1]
        expected_align = [
            2.0 * dx / dist,
            2.0 * dy / dist,
            2.0 * (dx * dsx_dtheta + dy * dsy_dtheta) / dist,
        ]
        self.assertGreater(raw_vals["align"], 0.0)
        for j in range(3):
            self.assertAlmostEqual(jac[0][j], expected_align[j], places=6)

        # Analytical gradient of c_upright(q) = min_cos - cos(theta) -> sin(theta).
        self.assertGreater(raw_vals["up"], 0.0)
        self.assertAlmostEqual(jac[1][0], 0.0, places=7)
        self.assertAlmostEqual(jac[1][1], 0.0, places=7)
        self.assertAlmostEqual(jac[1][2], math.sqrt(2.0) * math.sin(q.theta), places=6)

        # Already-feasible pose with zero active constraint Jacobian remains stable via damping.
        res = solve_subgoal(
            (upright,),
            kp0,
            p0,
            p0,
            DEFAULT_BOUNDS,
            q_init=p0,
            attached_indices=(0, 1, 2),
        )
        self.assertEqual(res.status, STATUS_CONVERGED)
        self.assertTrue(res.safe_to_execute)
        self.assertIsNotNone(res.pose)

    def test_nominal_and_detour_convergence_without_tunneling(self) -> None:
        nom, _ = run_nominal()
        self.assertEqual(nom["subgoal"]["status"], STATUS_CONVERGED)
        self.assertTrue(nom["subgoal"]["safe_to_execute"])
        self.assertEqual(nom["path"]["status"], STATUS_CONVERGED)
        self.assertTrue(nom["path"]["safe_to_execute"])
        self.assertEqual(nom["path"]["selected_init"], "straight")
        self.assertLessEqual(nom["path"]["max_hard_violation"], SolverConfig().eps_feas)

        det, _ = run_detour()
        self.assertEqual(det["subgoal"]["status"], STATUS_CONVERGED)
        self.assertEqual(det["path"]["status"], STATUS_CONVERGED)
        self.assertTrue(det["path"]["safe_to_execute"])
        self.assertGreaterEqual(det["min_body_dist_m"], det["required_clearance_m"] - SolverConfig().eps_feas)
        self.assertTrue(det["path"]["selected_init"].startswith("detour_"))

    def test_saddle_point_multi_start_escapes_obstacle_center(self) -> None:
        start = Pose2D(0.30, 0.25, 0.0)
        kp0 = ((0.30, 0.25), (0.42, 0.27), (0.30, 0.35), (0.50, 0.25))
        constraints = (
            make_obstacle_clearance_constraint("obs", 0, (0.30, 0.25), 0.10, safety_margin_m=0.02, kind="subgoal"),
            make_align_to_target_constraint("align", 1, 3, offset=(0.0, 0.10), tol_m=0.015, kind="subgoal"),
        )
        res = solve_subgoal(constraints, kp0, start, start, DEFAULT_BOUNDS, attached_indices=(0, 1, 2))
        self.assertEqual(res.status, STATUS_CONVERGED)
        self.assertTrue(res.safe_to_execute)
        self.assertIsNotNone(res.pose)

    def test_conflict_rejections_and_max_iter_distinction(self) -> None:
        obs_c, _ = run_conflict_obstacle()
        sub_obs = obs_c["subgoal"]
        self.assertEqual(sub_obs["status"], STATUS_INFEASIBLE)
        self.assertFalse(sub_obs["safe_to_execute"])
        self.assertIsNone(sub_obs["pose"])
        conflict_names = [c["name"] for c in sub_obs["conflicting_constraints"]]
        self.assertIn("spout_inside_cup_target", conflict_names)
        self.assertIn("spout_clear_keepout_zone", conflict_names)
        # Sorted descending by residual.
        residuals = [c["residual"] for c in sub_obs["conflicting_constraints"]]
        self.assertEqual(residuals, sorted(residuals, reverse=True))

        contra, _ = run_conflict_contradiction()
        sub_contra = contra["subgoal"]
        self.assertEqual(sub_contra["status"], STATUS_INFEASIBLE)
        self.assertFalse(sub_contra["safe_to_execute"])
        self.assertIsNone(sub_contra["pose"])
        contra_names = [c["name"] for c in sub_contra["conflicting_constraints"]]
        self.assertIn("spout_at_left_cup", contra_names)
        self.assertIn("spout_at_right_cup", contra_names)

        # Distinguish MAX_ITER_EXCEEDED from INFEASIBLE_CONFLICT on a feasible problem.
        start = Pose2D(0.10, 0.18, 0.0)
        kp0 = ((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), (0.65, 0.45))
        align = make_align_to_target_constraint("align", 1, 3, tol_m=0.005)
        limited = solve_subgoal(
            (align,),
            kp0,
            start,
            start,
            DEFAULT_BOUNDS,
            attached_indices=(0, 1, 2),
            initial_guesses=(start,),
            config=SolverConfig(max_iter=1),
        )
        self.assertEqual(limited.status, STATUS_MAX_ITER)
        self.assertFalse(limited.safe_to_execute)
        self.assertIsNone(limited.pose)

    def test_nan_and_inf_inputs_fail_closed(self) -> None:
        start = Pose2D(0.10, 0.18, 0.0)
        kp0 = ((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), (0.50, 0.18))
        align = make_align_to_target_constraint("align", 1, 3, tol_m=0.01)

        bad_pose = solve_subgoal((align,), kp0, start, Pose2D(math.nan, 0.18, 0.0), DEFAULT_BOUNDS)
        self.assertEqual(bad_pose.status, STATUS_INVALID_NAN)
        self.assertFalse(bad_pose.safe_to_execute)
        self.assertIsNone(bad_pose.pose)

        bad_kp = solve_subgoal((align,), ((math.inf, 0.18), kp0[1], kp0[2], kp0[3]), start, start, DEFAULT_BOUNDS)
        self.assertEqual(bad_kp.status, STATUS_INVALID_NAN)
        self.assertFalse(bad_kp.safe_to_execute)

        bad_cost = ConstraintSpec("nan_cost", lambda _: math.nan)
        bad_fn = solve_subgoal((bad_cost,), kp0, start, start, DEFAULT_BOUNDS, attached_indices=(0, 1, 2))
        self.assertEqual(bad_fn.status, STATUS_INVALID_NAN)
        self.assertFalse(bad_fn.safe_to_execute)
        self.assertIsNone(bad_fn.pose)

        bad_path = solve_path(Pose2D(math.nan, 0.0, 0.0), start, (align,), kp0, start, DEFAULT_BOUNDS)
        self.assertEqual(bad_path.status, STATUS_INVALID_NAN)
        self.assertFalse(bad_path.safe_to_execute)
        self.assertEqual(bad_path.trajectory, ())

    def test_solve_path_rejects_mismatched_custom_candidate_endpoints(self) -> None:
        start = Pose2D(0.10, 0.18, 0.0)
        goal = Pose2D(0.30, 0.18, 0.0)
        kp0 = ((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), (0.50, 0.18))
        upright = make_keep_level_upright_constraint("up", 0, 2, min_cos_upright=0.94)

        mismatched = [("bad_start", (Pose2D(0.15, 0.18, 0.0), Pose2D(0.20, 0.18, 0.0), goal))]
        res_start = solve_path(start, goal, (upright,), kp0, start, DEFAULT_BOUNDS, candidate_paths=mismatched)
        self.assertEqual(res_start.status, STATUS_INVALID_NAN)
        self.assertFalse(res_start.safe_to_execute)
        self.assertEqual(res_start.trajectory, ())

        mismatched_goal = [("bad_goal", (start, Pose2D(0.20, 0.18, 0.0), Pose2D(0.35, 0.18, 0.0)))]
        res_goal = solve_path(start, goal, (upright,), kp0, start, DEFAULT_BOUNDS, candidate_paths=mismatched_goal)
        self.assertEqual(res_goal.status, STATUS_INVALID_NAN)
        self.assertFalse(res_goal.safe_to_execute)
        self.assertEqual(res_goal.trajectory, ())


class TestBacktrackMonitor(unittest.TestCase):
    def test_hysteresis_backtrack_abort_and_nan_latch(self) -> None:
        summary, _ = run_backtrack()
        rec = [r["action"] for r in summary["recover_trace"]]
        self.assertEqual(
            rec,
            [
                "ADVANCE_TO_1",
                "RESOLVE_STAGE_1",
                "BACKTRACK_TO_0",
                "ADVANCE_TO_1",
                "DONE_NEEDS_INDEPENDENT_VERIFY",
            ],
        )
        abt = [r["action"] for r in summary["abort_trace"]]
        self.assertEqual(abt[-1], "ABORT_BACKTRACK_BUDGET")

        nan_actions = [r["action"] for r in summary["nan_trace"]]
        self.assertEqual(nan_actions, ["UNKNOWN_STATE", "UNKNOWN_STATE"])

        stages = (
            StageSpec(
                stage_id=0,
                name="s0",
                subgoal_constraints=(make_keypoint_distance_constraint("d", 0, 1, 0.1, kind="subgoal"),),
            ),
        )
        with self.assertRaises(ValueError):
            BoundedBacktrackMonitor(stages, sat_tol=0.05, bt_tol=0.05)


class TestDeterminismAndCLI(unittest.TestCase):
    def test_bitwise_determinism_and_cli_exports(self) -> None:
        p1, _ = run_experiments("all")
        p2, _ = run_experiments("all")
        self.assertEqual(
            json.dumps(p1, ensure_ascii=False, sort_keys=True),
            json.dumps(p2, ensure_ascii=False, sort_keys=True),
        )

        with tempfile.TemporaryDirectory() as tmp:
            trace_path = Path(tmp) / "rekep_trace.jsonl"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(SANDBOX_DIR / "run_sandbox.py"),
                    "--experiment",
                    "all",
                    "--json",
                    "--trace-out",
                    str(trace_path),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            parsed = json.loads(proc.stdout)
            self.assertEqual(parsed["experiments"]["nominal"]["path"]["status"], STATUS_CONVERGED)
            self.assertEqual(parsed["experiments"]["detour"]["path"]["status"], STATUS_CONVERGED)
            self.assertEqual(parsed["experiments"]["conflict-obstacle"]["subgoal"]["status"], STATUS_INFEASIBLE)
            self.assertEqual(parsed["experiments"]["conflict-contradiction"]["subgoal"]["status"], STATUS_INFEASIBLE)

            lines = [line for line in trace_path.read_text(encoding="utf-8").splitlines() if line.strip()]
            self.assertGreater(len(lines), 10)
            for line in lines:
                rec = json.loads(line)
                self.assertIn("experiment", rec)


if __name__ == "__main__":
    unittest.main()
