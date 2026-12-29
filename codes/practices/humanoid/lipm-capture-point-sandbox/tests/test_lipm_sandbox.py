"""Deterministic unit tests for the pure-CPU bipedal LIPM + Capture Point sandbox."""

from __future__ import annotations

import ast
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from controller import (  # noqa: E402
    critical_dcm_ankle,
    critical_dcm_cmp,
    critical_dcm_inf_step,
    critical_dcm_n_step,
    critical_impulse_velocity,
)
from lipm import (  # noqa: E402
    LipmState,
    check_friction_cone,
    compute_cmp,
    compute_dcm,
    get_robot_preset,
    ground_reaction_force,
    orbital_energy,
    step_rk4,
    step_zoh,
)
from run_sandbox import bisection_critical_impulse  # noqa: E402
from simulation import PushEvent, SimulationConfig, run_simulation  # noqa: E402


class TestPureStdlib(unittest.TestCase):
    def test_zero_third_party_dependencies(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"lipm", "controller", "simulation", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "lipm.py",
            SANDBOX_DIR / "controller.py",
            SANDBOX_DIR / "simulation.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "test_lipm_sandbox.py",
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


class TestLipmDynamics(unittest.TestCase):
    def test_zoh_matches_rk4_reference(self) -> None:
        g1 = get_robot_preset("g1_scale")
        s0 = LipmState(x=0.03, y=-0.02, dx=0.22, dy=-0.10)
        dt = 0.005
        s_zoh = s0
        s_rk4 = s0
        for _ in range(120):
            s_zoh = step_zoh(s_zoh, 0.06, -0.01, g1, dt, L_dot_y=12.0, L_dot_x=-4.0, force_ext_x=8.0)
            s_rk4 = step_rk4(
                s_rk4, 0.06, -0.01, g1, dt, L_dot_y=12.0, L_dot_x=-4.0, force_ext_x=8.0, substeps=2
            )
        self.assertLess(abs(s_zoh.x - s_rk4.x), 1e-8)
        self.assertLess(abs(s_zoh.y - s_rk4.y), 1e-8)
        self.assertLess(abs(s_zoh.dx - s_rk4.dx), 1e-8)
        self.assertLess(abs(s_zoh.dy - s_rk4.dy), 1e-8)
        self.assertAlmostEqual(s_zoh.L_y, 12.0 * 120 * dt, places=12)
        self.assertAlmostEqual(s_zoh.L_x, -4.0 * 120 * dt, places=12)

    def test_dcm_stationary_capture_conservation(self) -> None:
        duck = get_robot_preset("microduck_scale")
        omega_0 = duck.omega_0
        pivot_x, pivot_y = 0.03, -0.015
        # Choose initial state such that xi == pivot.
        s = LipmState(
            x=-0.01,
            dx=omega_0 * (pivot_x - (-0.01)),
            y=0.005,
            dy=omega_0 * (pivot_y - 0.005),
        )
        for _ in range(100):
            s = step_zoh(s, pivot_x, pivot_y, duck, 0.005)
            xi_x, xi_y = s.dcm(omega_0)
            self.assertAlmostEqual(xi_x, pivot_x, places=12)
            self.assertAlmostEqual(xi_y, pivot_y, places=12)
        self.assertLess(math.hypot(s.x - pivot_x, s.y - pivot_y), 0.001)

    def test_orbital_energy_and_impulse_pulse_equivalence(self) -> None:
        g1 = get_robot_preset("g1_scale")
        s0 = LipmState(x=-0.02, dx=0.35, y=0.01, dy=-0.12)
        e0 = orbital_energy(s0, 0.05, 0.0, g1)
        s = s0
        for _ in range(100):
            s = step_zoh(s, 0.05, 0.0, g1, 0.005)
            self.assertAlmostEqual(orbital_energy(s, 0.05, 0.0, g1), e0, places=10)

        # Energy vanishes when DCM equals pivot.
        s_cap = LipmState(x=0.0, dx=g1.omega_0 * 0.13)
        self.assertAlmostEqual(orbital_energy(s_cap, 0.13, 0.0, g1), 0.0, places=12)

        # Finite-duration force pulse approaches instantaneous velocity impulse as duration -> 0.
        dv = 0.45
        s_imp = LipmState().with_velocity_impulse(dv, 0.0)
        t_pulse = 0.001
        s_pulse = step_zoh(LipmState(), 0.0, 0.0, g1, t_pulse, force_ext_x=g1.mass * dv / t_pulse)
        self.assertAlmostEqual(s_pulse.dx, s_imp.dx, delta=1e-4)
        self.assertLess(abs(s_pulse.x - s_imp.x), 1e-3)
        xi_imp = compute_dcm(s_imp.x, s_imp.dx, g1.omega_0)
        xi_pulse = compute_dcm(s_pulse.x, s_pulse.dx, g1.omega_0)
        self.assertLess(abs(xi_pulse - xi_imp), 1e-3)

    def test_cmp_sign_convention_right_hand_rule(self) -> None:
        g1 = get_robot_preset("g1_scale")
        cmp_x, cmp_y = compute_cmp(0.0, 0.0, L_dot_x=10.0, L_dot_y=20.0, mass=g1.mass)
        self.assertGreater(cmp_x, 0.0)
        self.assertLess(cmp_y, 0.0)


class TestControllersAndBounds(unittest.TestCase):
    def test_ankle_asymmetric_forward_backward_boundaries(self) -> None:
        g1 = get_robot_preset("g1_scale")
        dv_fwd = critical_impulse_velocity(g1, "ankle", "+x")
        dv_bwd = critical_impulse_velocity(g1, "ankle", "-x")
        self.assertGreater(dv_fwd, dv_bwd)

        res_fwd_ok = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=dv_fwd - 0.01)], SimulationConfig(mode="ankle", duration=3.5)
        )
        res_fwd_fail = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=dv_fwd + 0.01)], SimulationConfig(mode="ankle", duration=3.5)
        )
        res_bwd_ok = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=-(dv_bwd - 0.01))], SimulationConfig(mode="ankle", duration=3.5)
        )
        res_bwd_fail = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=-(dv_bwd + 0.01))], SimulationConfig(mode="ankle", duration=3.5)
        )
        self.assertTrue(res_fwd_ok.recovered)
        self.assertTrue(res_fwd_fail.fallen)
        self.assertTrue(res_bwd_ok.recovered)
        self.assertTrue(res_bwd_fail.fallen)

        # MicroDuck 20 mm heel offset severely limits backward ankle margin.
        duck = get_robot_preset("microduck_scale")
        duck_bwd = critical_impulse_velocity(duck, "ankle", "-x")
        self.assertAlmostEqual(abs(critical_dcm_ankle(duck, "-x")), 0.020, places=9)
        self.assertTrue(
            run_simulation(
                duck, [PushEvent.impulse(0.0, dv_x=-(duck_bwd - 0.01))], SimulationConfig(mode="ankle", duration=2.0)
            ).recovered
        )
        self.assertTrue(
            run_simulation(
                duck, [PushEvent.impulse(0.0, dv_x=-(duck_bwd + 0.01))], SimulationConfig(mode="ankle", duration=2.0)
            ).fallen
        )

    def test_cmp_bounded_budget_recovery_and_failure(self) -> None:
        g1 = get_robot_preset("g1_scale")
        dv_ankle = critical_impulse_velocity(g1, "ankle", "+x")
        dv_cmp = critical_impulse_velocity(g1, "hip_cmp", "+x")
        self.assertGreater(dv_cmp, dv_ankle)
        self.assertGreater(critical_dcm_cmp(g1, "+x"), critical_dcm_ankle(g1, "+x"))

        # Inside CMP budget: recovers even though pure ankle fails.
        dv_mid = 0.5 * (dv_ankle + dv_cmp)
        self.assertTrue(
            run_simulation(g1, [PushEvent.impulse(0.0, dv_x=dv_mid)], SimulationConfig(mode="ankle", duration=3.5)).fallen
        )
        res_cmp_ok = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=dv_mid)], SimulationConfig(mode="hip_cmp", duration=3.5)
        )
        self.assertTrue(res_cmp_ok.recovered)
        self.assertIn("hip_cmp", res_cmp_ok.strategies_used)
        self.assertLessEqual(res_cmp_ok.max_angular_momentum_y, g1.max_angular_momentum_y + 1e-9)

        # Beyond CMP budget: exhausts angular momentum and falls.
        res_cmp_fail = run_simulation(
            g1, [PushEvent.impulse(0.0, dv_x=dv_cmp + 0.03)], SimulationConfig(mode="hip_cmp", duration=3.5)
        )
        self.assertTrue(res_cmp_fail.fallen)

    def test_multistep_capture_and_min_step_width_guard(self) -> None:
        g1 = get_robot_preset("g1_scale")
        dv_1 = critical_impulse_velocity(g1, "stepping", "+x", n_steps=1)
        dv_2 = critical_impulse_velocity(g1, "stepping", "+x", n_steps=2)
        dv_3 = critical_impulse_velocity(g1, "stepping", "+x", n_steps=3)
        self.assertLess(dv_1, dv_2)
        self.assertLess(dv_2, dv_3)
        self.assertLess(critical_dcm_n_step(g1, 3, "+x"), critical_dcm_inf_step(g1, "+x"))

        # Push between 1-step and 2-step bounds fails with max_steps=1 but succeeds with max_steps=2.
        dv_between = 0.5 * (dv_1 + dv_2)
        res_one = run_simulation(
            g1,
            [PushEvent.impulse(0.0, dv_x=dv_between)],
            SimulationConfig(mode="stepping", max_steps=1, duration=4.0),
        )
        res_two = run_simulation(
            g1,
            [PushEvent.impulse(0.0, dv_x=dv_between)],
            SimulationConfig(mode="stepping", max_steps=2, duration=4.0),
        )
        self.assertTrue(res_one.fallen)
        self.assertTrue(res_two.recovered)
        self.assertEqual(res_two.steps_taken, 2)
        self.assertIsNotNone(res_two.min_step_width_observed_m)
        self.assertGreaterEqual(res_two.min_step_width_observed_m, g1.min_step_width - 1e-9)

        # Lateral push from single stance obeys anti-self-collision min_step_width and recovers.
        res_lat = run_simulation(
            g1,
            [PushEvent.impulse(0.05, dv_y=0.55)],
            SimulationConfig(mode="stepping", stance_mode="single", max_steps=2, duration=4.0),
        )
        self.assertTrue(res_lat.recovered)
        self.assertEqual(res_lat.steps_taken, 1)
        self.assertIsNotNone(res_lat.min_step_width_observed_m)
        self.assertGreaterEqual(res_lat.min_step_width_observed_m, g1.min_step_width - 1e-9)

        # In double support, moderate lateral push recovers with ankle strategy without lifting outer foot.
        res_dbl_lat = run_simulation(
            g1,
            [PushEvent.impulse(0.05, dv_y=0.45)],
            SimulationConfig(mode="stepping", stance_mode="double", max_steps=2, duration=4.0),
        )
        self.assertTrue(res_dbl_lat.recovered)
        self.assertEqual(res_dbl_lat.steps_taken, 0)

    def test_delay_sensitivity_microduck_vs_g1(self) -> None:
        g1 = get_robot_preset("g1_scale")
        duck = get_robot_preset("microduck_scale")
        delay = 0.08
        g1_ret = critical_impulse_velocity(g1, "ankle", "+x", delay_s=delay) / critical_impulse_velocity(
            g1, "ankle", "+x", delay_s=0.0
        )
        duck_ret = critical_impulse_velocity(duck, "ankle", "+x", delay_s=delay) / critical_impulse_velocity(
            duck, "ankle", "+x", delay_s=0.0
        )
        # MicroDuck has much higher omega_0, so identical delay shrinks its margin far more severely.
        self.assertLess(duck_ret, g1_ret)
        self.assertAlmostEqual(g1_ret, math.exp(-g1.omega_0 * delay), places=9)
        self.assertAlmostEqual(duck_ret, math.exp(-duck.omega_0 * delay), places=9)

        # Verify at 60% of zero-delay ankle limit: G1 recovers, MicroDuck falls at 0.08 s delay.
        g1_res = run_simulation(
            g1,
            [PushEvent.impulse(0.0, dv_x=0.60 * critical_impulse_velocity(g1, "ankle", "+x"))],
            SimulationConfig(mode="ankle", observation_delay_s=delay, duration=3.5),
        )
        duck_res = run_simulation(
            duck,
            [PushEvent.impulse(0.0, dv_x=0.60 * critical_impulse_velocity(duck, "ankle", "+x"))],
            SimulationConfig(mode="ankle", observation_delay_s=delay, duration=2.5),
        )
        self.assertTrue(g1_res.recovered)
        self.assertTrue(duck_res.fallen)

        # Delayed linear feedback crosses its Hopf boundary on MicroDuck at 80 ms with k_p=1.5,
        # while remaining stable under a gentler gain (k_p=0.5).
        duck_hopf_fail = run_simulation(
            duck,
            [PushEvent.impulse(0.0, dv_x=0.001)],
            SimulationConfig(mode="ankle", observation_delay_s=delay, dcm_gain=1.5, duration=2.5),
        )
        duck_gentle_ok = run_simulation(
            duck,
            [PushEvent.impulse(0.0, dv_x=0.05)],
            SimulationConfig(mode="ankle", observation_delay_s=delay, dcm_gain=0.5, duration=3.0),
        )
        self.assertTrue(duck_hopf_fail.fallen)
        self.assertTrue(duck_gentle_ok.recovered)

    def test_friction_cone_violation_detection(self) -> None:
        g1 = get_robot_preset("g1_scale")
        grf_x, grf_y, grf_z = ground_reaction_force(LipmState(x=0.0), 0.25, 0.0, g1)
        violated, f_t, util = check_friction_cone(grf_x, grf_y, grf_z, mu=0.20)
        self.assertTrue(violated)
        self.assertGreater(f_t, 0.20 * grf_z)
        self.assertGreater(util, 1.0)

        res_diag = run_simulation(
            g1,
            [PushEvent.impulse(0.05, dv_x=0.40)],
            SimulationConfig(mode="ankle", duration=3.0, friction_coeff_override=0.10),
        )
        self.assertTrue(res_diag.friction_violated)
        self.assertGreater(res_diag.friction_violation_count, 0)

        res_slip = run_simulation(
            g1,
            [PushEvent.impulse(0.05, dv_x=0.40)],
            SimulationConfig(mode="ankle", duration=3.0, friction_coeff_override=0.10, slip_causes_fall=True),
        )
        self.assertTrue(res_slip.fallen)
        self.assertEqual(res_slip.fall_reason, "friction_slip")

    def test_determinism_and_jsonl_trace_export(self) -> None:
        g1 = get_robot_preset("g1_scale")
        cfg = SimulationConfig(mode="stepping", max_steps=2, duration=3.5, seed=7)
        pushes = [PushEvent.impulse(0.05, dv_x=1.05, dv_y=0.08)]
        r1 = run_simulation(g1, pushes, cfg)
        r2 = run_simulation(g1, pushes, cfg)
        self.assertEqual(r1.to_dict(), r2.to_dict())

        with tempfile.TemporaryDirectory() as tmp:
            trace_file = Path(tmp) / "trace.jsonl"
            cfg_trace = SimulationConfig(
                mode="stepping", max_steps=2, duration=1.0, trace_path=str(trace_file)
            )
            r3 = run_simulation(g1, pushes, cfg_trace)
            lines = trace_file.read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(lines), r3.ticks)
            first = json.loads(lines[0])
            self.assertIn("xi_x", first)
            self.assertIn("friction_util", first)

    def test_bisection_converges_to_closed_form_boundaries(self) -> None:
        g1 = get_robot_preset("g1_scale")
        duck = get_robot_preset("microduck_scale")
        cases = [
            (g1, "ankle", "+x", 0, 0.0, 4.0, 0.005),
            (g1, "ankle", "-x", 0, 0.0, 4.0, 0.005),
            (g1, "hip_cmp", "+x", 0, 0.0, 4.0, 0.005),
            (g1, "hip_cmp", "-x", 0, 0.0, 4.0, 0.005),
            (g1, "stepping", "+x", 1, 0.0, 4.0, 0.008),
            (g1, "stepping", "+x", 2, 0.0, 4.0, 0.012),
            (duck, "ankle", "-x", 0, 0.0, 2.5, 0.005),
            (duck, "ankle", "+x", 0, 0.04, 2.5, 0.006),
        ]
        for params, mode, direction, n_steps, delay_s, dur, tol in cases:
            theory = critical_impulse_velocity(
                params, mode, direction, n_steps=n_steps, delay_s=delay_s
            )
            sim = bisection_critical_impulse(
                params, mode, direction, n_steps=n_steps, delay_s=delay_s, duration=dur
            )
            self.assertAlmostEqual(
                sim,
                theory,
                delta=tol,
                msg=f"Mismatch for {params.name}/{mode}/{direction}/N={n_steps}/d={delay_s}: sim={sim}, theory={theory}",
            )


if __name__ == "__main__":
    unittest.main()
