"""Deterministic unit tests for the pure-CPU rolling-horizon MPC / MPPI sandbox."""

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

from controllers import (  # noqa: E402
    CEMController,
    CONTROLLER_NAMES,
    CostWeights,
    GreedyShortHorizonController,
    MPPIController,
    STATUS_FAIL_CLOSED_INVALID_INPUT,
    STATUS_GOAL_REACHED,
    STATUS_SAFE_STOP_NO_CORRIDOR,
    STATUS_STALLED_LOCAL_MIN,
    evaluate_rollout,
    run_episode,
)
from kinematics import (  # noqa: E402
    ChassisLimits,
    Control2D,
    State2D,
    TEACHING_DISCLAIMER,
    angle_diff,
    check_limits_invariant,
    compute_wheel_speeds,
    project_control,
    require_finite,
    rollout_unicycle,
    safe_decelerate_control,
    wrap_angle,
)
from run_sandbox import run_benchmark  # noqa: E402
from scenarios import EXPERIMENT_NAMES, Obstacle2D, get_scenario  # noqa: E402


class TestPureStdlibAndSecurity(unittest.TestCase):
    def test_zero_third_party_dependencies_and_no_dangerous_calls(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"kinematics", "scenarios", "controllers", "run_sandbox"}
        prod_files = [
            SANDBOX_DIR / "kinematics.py",
            SANDBOX_DIR / "scenarios.py",
            SANDBOX_DIR / "controllers.py",
            SANDBOX_DIR / "run_sandbox.py",
        ]
        all_files = [*prod_files, SANDBOX_DIR / "tests" / "test_mpc_nav_sandbox.py"]
        forbidden_names = {"eval", "exec", "compile", "__import__"}
        forbidden_prod_imports = {"subprocess", "ctypes", "socket", "urllib", "http"}

        for path in all_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            is_prod = path in prod_files
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                        if is_prod:
                            self.assertNotIn(top, forbidden_prod_imports, f"{path}: forbidden prod import {top}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                    if is_prod:
                        self.assertNotIn(top, forbidden_prod_imports, f"{path}: forbidden prod import {top}")
                elif isinstance(node, ast.Call):
                    if isinstance(node.func, ast.Name):
                        self.assertNotIn(node.func.id, forbidden_names, f"{path}: forbidden call {node.func.id}")
                    elif isinstance(node.func, ast.Attribute):
                        if is_prod and isinstance(node.func.value, ast.Name):
                            pair = (node.func.value.id, node.func.attr)
                            self.assertNotIn(
                                pair,
                                {("os", "system"), ("os", "popen"), ("os", "execv"), ("os", "spawnl")},
                                f"{path}: forbidden shell call {pair}",
                            )
                        if not is_prod and node.func.attr == "run":
                            # Verify test subprocess calls never pass shell=True.
                            for kw in node.keywords:
                                if kw.arg == "shell":
                                    self.assertIsInstance(kw.value, ast.Constant)
                                    self.assertIs(kw.value.value, False)

        self.assertIn("CANNOT replace Nav2 MPPIController", TEACHING_DISCLAIMER)
        self.assertIn("STO", TEACHING_DISCLAIMER)


class TestKinematicsAndLimits(unittest.TestCase):
    def test_angle_wrap_and_input_validation(self) -> None:
        self.assertAlmostEqual(wrap_angle(math.pi), math.pi, places=12)
        self.assertAlmostEqual(wrap_angle(-math.pi), math.pi, places=12)
        self.assertAlmostEqual(wrap_angle(3.0 * math.pi), math.pi, places=12)
        self.assertAlmostEqual(angle_diff(-math.pi + 0.1, math.pi - 0.1), 0.2, places=12)
        self.assertAlmostEqual(angle_diff(math.pi - 0.1, -math.pi + 0.1), -0.2, places=12)

        for bad in (True, False, math.nan, math.inf, -math.inf, None, "1.0"):
            with self.assertRaises(ValueError):
                require_finite(bad, "x")
        with self.assertRaises(ValueError):
            ChassisLimits(v_min=1.0, v_max=0.5)
        with self.assertRaises(ValueError):
            ChassisLimits(dt=0.0)
        with self.assertRaises(ValueError):
            Obstacle2D("bad", 0.0, 0.0, 0.0)

    def test_velocity_and_acceleration_projection_and_wheel_speeds(self) -> None:
        limits = ChassisLimits(
            v_min=-0.2,
            v_max=0.8,
            omega_max=1.5,
            a_lin_max=1.0,
            a_ang_max=2.0,
            dt=0.1,
            wheelbase=0.40,
        )
        u_proj = project_control(Control2D(5.0, -4.0), Control2D(0.0, 0.0), limits)
        self.assertAlmostEqual(u_proj.v, 0.10, places=12)
        self.assertAlmostEqual(u_proj.omega, -0.20, places=12)

        u_brake = safe_decelerate_control(Control2D(0.45, -0.35), limits)
        self.assertAlmostEqual(u_brake.v, 0.35, places=12)
        self.assertAlmostEqual(u_brake.omega, -0.15, places=12)

        u_rest = safe_decelerate_control(Control2D(0.05, -0.05), limits)
        self.assertAlmostEqual(u_rest.v, 0.0, places=12)
        self.assertAlmostEqual(u_rest.omega, 0.0, places=12)

        vl, vr = compute_wheel_speeds(Control2D(0.5, 1.0), 0.40)
        self.assertAlmostEqual(vl, 0.3, places=12)
        self.assertAlmostEqual(vr, 0.7, places=12)

    def test_fast_rollout_matches_reference_unicycle_rollout(self) -> None:
        sc = get_scenario("nominal_track")
        seq = [Control2D(0.6 + 0.1 * math.sin(k), 0.8 * math.cos(0.4 * k)) for k in range(15)]
        ref_traj = rollout_unicycle(sc.start, seq, sc.limits)
        ref_poses = sc.reference_path().sample_horizon(sc.start.x, sc.start.y, len(seq), sc.limits.dt, sc.target_speed)
        ev = evaluate_rollout(
            sc.start,
            seq,
            0.0,
            ref_poses,
            sc.goal,
            sc.obstacles,
            sc.limits,
            sc.safety_margin,
            sc.target_speed,
            CostWeights(),
        )
        self.assertEqual(len(ev.trajectory), len(ref_traj))
        for st_fast, st_ref in zip(ev.trajectory, ref_traj):
            self.assertAlmostEqual(st_fast.x, st_ref.x, places=12)
            self.assertAlmostEqual(st_fast.y, st_ref.y, places=12)
            self.assertAlmostEqual(st_fast.theta, st_ref.theta, places=12)
            self.assertAlmostEqual(st_fast.v, st_ref.v, places=12)
            self.assertAlmostEqual(st_fast.omega, st_ref.omega, places=12)
        ok, _ = check_limits_invariant([sc.start, *ev.trajectory], sc.limits)
        self.assertTrue(ok)

    def test_closed_loop_limits_invariant_across_all_scenarios(self) -> None:
        for exp in EXPERIMENT_NAMES:
            sc = get_scenario(exp)
            for ctrl in CONTROLLER_NAMES:
                summary, trace = run_episode(sc, ctrl, seed=42)
                self.assertTrue(summary["limits_ok"], f"{exp}/{ctrl}: limits violated")
                self.assertLessEqual(summary["max_abs_v"], max(abs(sc.limits.v_min), sc.limits.v_max) + 1e-3)
                self.assertLessEqual(summary["max_abs_omega"], sc.limits.omega_max + 1e-3)
                self.assertLessEqual(summary["max_lin_accel"], sc.limits.a_lin_max + 1e-3)
                self.assertLessEqual(summary["max_ang_accel"], sc.limits.a_ang_max + 1e-3)
                self.assertGreaterEqual(len(trace), 2)
                self.assertEqual(len(trace), summary["steps"] + 1, f"{exp}/{ctrl}: trace length mismatch")
                self.assertEqual(
                    [row["step"] for row in trace],
                    list(range(summary["steps"] + 1)),
                    f"{exp}/{ctrl}: non-contiguous trace steps",
                )
                self.assertEqual(trace[-1]["status"], summary["stop_reason"], f"{exp}/{ctrl}: last status mismatch")
                self.assertAlmostEqual(trace[-1]["v"], summary["final_speed_v"], places=5)
                self.assertAlmostEqual(trace[-1]["omega"], summary["final_speed_omega"], places=5)


class TestScenariosAndControllers(unittest.TestCase):
    def test_nominal_track_reaches_goal_without_collision(self) -> None:
        sc = get_scenario("nominal_track")
        for ctrl in CONTROLLER_NAMES:
            summary, _ = run_episode(sc, ctrl, seed=42)
            self.assertTrue(summary["goal_reached"], ctrl)
            self.assertFalse(summary["collision_occurred"], ctrl)
            self.assertEqual(summary["stop_reason"], STATUS_GOAL_REACHED)
            self.assertGreater(summary["min_clearance_m"], 0.35)

    def test_dynamic_obstacle_avoidance_clearance(self) -> None:
        sc = get_scenario("dynamic_obstacle")
        mppi, _ = run_episode(sc, "mppi", seed=42)
        cem, _ = run_episode(sc, "cem", seed=42)
        greedy, _ = run_episode(sc, "greedy", seed=42)
        for res in (mppi, cem, greedy):
            self.assertTrue(res["goal_reached"])
            self.assertFalse(res["collision_occurred"])
            self.assertGreater(res["min_clearance_m"], 0.15)
        self.assertGreater(mppi["min_clearance_m"], greedy["min_clearance_m"])
        self.assertGreater(cem["min_clearance_m"], greedy["min_clearance_m"])
        self.assertLess(mppi["steps"], greedy["steps"])

    def test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes(self) -> None:
        sc = get_scenario("short_horizon_trap")
        greedy, greedy_trace = run_episode(sc, "greedy", seed=42)
        mppi, _ = run_episode(sc, "mppi", seed=42)
        cem, _ = run_episode(sc, "cem", seed=42)

        self.assertFalse(greedy["goal_reached"])
        self.assertTrue(greedy["stalled"])
        self.assertEqual(greedy["stop_reason"], STATUS_STALLED_LOCAL_MIN)
        self.assertEqual(len(greedy_trace), greedy["steps"] + 1)
        self.assertEqual(greedy_trace[-1]["step"], greedy["steps"])
        self.assertEqual(greedy_trace[-1]["status"], STATUS_STALLED_LOCAL_MIN)
        self.assertAlmostEqual(greedy_trace[-1]["v"], greedy["final_speed_v"], places=5)
        self.assertAlmostEqual(greedy_trace[-1]["omega"], greedy["final_speed_omega"], places=5)
        self.assertAlmostEqual(greedy["final_speed_v"], 0.0, places=5)
        self.assertAlmostEqual(greedy["final_speed_omega"], 0.0, places=5)

        for res in (mppi, cem):
            self.assertTrue(res["goal_reached"], res["controller"])
            self.assertFalse(res["collision_occurred"], res["controller"])
            self.assertEqual(res["stop_reason"], STATUS_GOAL_REACHED)
            self.assertGreater(res["min_clearance_m"], 0.20)

    def test_dead_end_stop_fail_closed_zero_collision(self) -> None:
        sc = get_scenario("dead_end_stop")
        for ctrl in CONTROLLER_NAMES:
            summary, trace = run_episode(sc, ctrl, seed=42)
            self.assertFalse(summary["goal_reached"], ctrl)
            self.assertFalse(summary["collision_occurred"], ctrl)
            self.assertTrue(summary["safe_stop_triggered"], ctrl)
            self.assertTrue(summary["fail_closed"], ctrl)
            self.assertEqual(summary["stop_reason"], STATUS_SAFE_STOP_NO_CORRIDOR)
            self.assertGreater(summary["min_clearance_m"], 0.20)
            self.assertAlmostEqual(summary["final_speed_v"], 0.0, places=5)
            self.assertAlmostEqual(summary["final_speed_omega"], 0.0, places=5)
            self.assertEqual(len(trace), summary["steps"] + 1, ctrl)
            self.assertEqual(trace[-1]["step"], summary["steps"], ctrl)
            self.assertEqual(trace[-1]["status"], STATUS_SAFE_STOP_NO_CORRIDOR, ctrl)
            self.assertAlmostEqual(trace[-1]["v"], summary["final_speed_v"], places=5)
            self.assertAlmostEqual(trace[-1]["omega"], summary["final_speed_omega"], places=5)
            self.assertAlmostEqual(trace[-1]["v"], 0.0, places=5)
            self.assertAlmostEqual(trace[-1]["omega"], 0.0, places=5)

    def test_instant_fail_closed_on_zero_corridor_and_nan_state(self) -> None:
        sc = get_scenario("nominal_track")
        surrounded = (Obstacle2D("blanket", 0.0, 0.0, 2.0),)
        rp = sc.reference_path()
        moving = State2D(0.0, 0.0, 0.0, v=0.5, omega=0.4)
        for ctrl in (
            MPPIController(12, sc.limits, seed=42),
            CEMController(12, sc.limits, seed=42),
            GreedyShortHorizonController(4, sc.limits),
        ):
            out = ctrl.compute_action(moving, 0.0, rp, sc.goal, surrounded, sc.safety_margin, sc.target_speed)
            self.assertTrue(out.fail_closed)
            self.assertEqual(out.feasible_count, 0)
            self.assertEqual(out.status, STATUS_SAFE_STOP_NO_CORRIDOR)
            self.assertLess(out.control.v, moving.v)
            self.assertLess(abs(out.control.omega), abs(moving.omega))

            nan_state = State2D.__new__(State2D)
            for field, val in (("x", math.nan), ("y", 0.0), ("theta", 0.0), ("v", 0.0), ("omega", 0.0)):
                object.__setattr__(nan_state, field, val)
            bad_out = ctrl.compute_action(nan_state, 0.0, rp, sc.goal, (), sc.safety_margin, sc.target_speed)
            self.assertTrue(bad_out.fail_closed)
            self.assertEqual(bad_out.status, STATUS_FAIL_CLOSED_INVALID_INPUT)
            self.assertEqual(bad_out.control, Control2D(0.0, 0.0))

    def test_horizon_ablation_phase_transition(self) -> None:
        sc = get_scenario("short_horizon_trap")
        short_res = [run_episode(sc, "mppi", seed=42, horizon=h)[0] for h in (4, 8, 14, 22)]
        long_res = run_episode(sc, "mppi", seed=42, horizon=28)[0]
        for res in short_res:
            self.assertFalse(res["goal_reached"])
            self.assertEqual(res["stop_reason"], STATUS_STALLED_LOCAL_MIN)
        self.assertTrue(long_res["goal_reached"])
        self.assertFalse(long_res["collision_occurred"])

    def test_temperature_ablation_ess_monotonicity(self) -> None:
        sc = get_scenario("nominal_track")
        lambdas = (0.15, 0.6, 1.5, 5.0, 20.0)
        ess_vals = [run_episode(sc, "mppi", seed=42, temperature=lam)[0]["mean_ess"] for lam in lambdas]
        for a, b in zip(ess_vals, ess_vals[1:]):
            self.assertLess(a, b)

    def test_obstacle_speed_ablation_effect(self) -> None:
        parked, _ = run_episode(get_scenario("dynamic_obstacle", obstacle_speed=0.0), "mppi", seed=42)
        crossing, _ = run_episode(get_scenario("dynamic_obstacle", obstacle_speed=0.32), "mppi", seed=42)
        self.assertTrue(parked["goal_reached"] and crossing["goal_reached"])
        self.assertGreater(parked["min_clearance_m"], crossing["min_clearance_m"] + 0.5)
        self.assertGreater(crossing["mean_cte_m"], parked["mean_cte_m"] + 0.25)
        self.assertGreater(crossing["path_length_m"], parked["path_length_m"] + 0.3)


class TestDeterminismAndCLI(unittest.TestCase):
    def test_bitwise_determinism_and_cli_json_jsonl_export(self) -> None:
        r1 = run_benchmark(experiments=("nominal_track",), controllers=("mppi",), include_ablations=False)
        r2 = run_benchmark(experiments=("nominal_track",), controllers=("mppi",), include_ablations=False)
        self.assertEqual(r1["episodes"], r2["episodes"])
        self.assertEqual(r1["_traces"], r2["_traces"])

        cli = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            t1 = Path(tmp) / "run1.jsonl"
            t2 = Path(tmp) / "run2.jsonl"
            cmd_base = [
                sys.executable,
                str(cli),
                "--experiment",
                "dynamic_obstacle",
                "--controller",
                "mppi",
                "--seed",
                "42",
                "--horizon",
                "20",
                "--temperature",
                "1.2",
                "--obstacle-speed",
                "0.32",
                "--json",
            ]
            p1 = subprocess.run(
                [*cmd_base, "--trace-out", str(t1)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
                shell=False,
            )
            p2 = subprocess.run(
                [*cmd_base, "--trace-out", str(t2)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
                shell=False,
            )
            self.assertEqual(p1.stdout, p2.stdout)
            t1_text = t1.read_text(encoding="utf-8")
            self.assertEqual(t1_text, t2.read_text(encoding="utf-8"))

            payload = json.loads(p1.stdout)
            self.assertEqual(len(payload["episodes"]), 1)
            self.assertTrue(payload["episodes"][0]["goal_reached"])
            self.assertIn("obstacle_speed_sweep_dynamic_obstacle", payload["ablations"])
            rows = [json.loads(line) for line in t1_text.splitlines() if line.strip()]
            self.assertEqual(len(rows), payload["episodes"][0]["steps"] + 1)
            self.assertEqual(rows[0]["step"], 0)
            self.assertIn("obstacles", rows[0])


if __name__ == "__main__":
    unittest.main()
