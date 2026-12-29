"""Deterministic unit tests for the pure-CPU physical safety envelope sandbox."""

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
    SSMParams,
    TEACHING_DISCLAIMER,
    check_braking_envelope,
    compute_ssm_distance,
    diagnose_brake_drop,
    effective_rotational_mass,
    evaluate_impact,
    reduced_mass,
    reflected_inertia,
    series_stiffness,
    ssm_max_robot_speed,
)
from run_sandbox import (  # noqa: E402
    EXPERIMENT_NAMES,
    run_clamping_vs_transient,
    run_decel_fault,
    run_estop_braking,
    run_nominal_cruise,
    run_overspeed_collision,
    run_sensitivity,
    run_stale_frame_margin,
)
from simulator import (  # noqa: E402
    STATE_ARMED,
    STATE_ESTOP_LATCHED,
    STATE_SAFE_IDLE,
    RobotSafetyConfig,
    SafetyEnvelopeSimulator,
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
            SANDBOX_DIR / "tests" / "test_safety_envelope.py",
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
        self.assertIn("ISO/TS 15066 Annex A", TEACHING_DISCLAIMER)
        self.assertIn("CANNOT replace certified safety PLCs", TEACHING_DISCLAIMER)


class TestInputValidation(unittest.TestCase):
    def test_rejects_bool_nan_inf_and_invalid_negatives(self) -> None:
        bad_scalars = [True, False, math.nan, math.inf, -math.inf, None, "1.0", -1.0, 0.0]
        for bad in bad_scalars:
            with self.assertRaises(ValueError):
                reduced_mass(bad, 2.5)  # type: ignore[arg-type]
        for bad in [True, False, math.nan, -math.inf, None, "2.0", -1.0, 0.0]:
            with self.assertRaises(ValueError):
                reduced_mass(4.0, bad)  # type: ignore[arg-type]
        for bad in [True, False, math.nan, math.inf, -math.inf, None, -10.0, 0.0]:
            with self.assertRaises(ValueError):
                series_stiffness(bad, 12_000.0)  # type: ignore[arg-type]
        for bad in [True, math.nan, math.inf, -math.inf, -0.1, 0.0]:
            with self.assertRaises(ValueError):
                effective_rotational_mass(0.0, 1e-4, 6.0, bad)  # type: ignore[arg-type]
        for bad in [True, math.nan, math.inf, -math.inf, -0.01]:
            with self.assertRaises(ValueError):
                compute_ssm_distance(bad, SSMParams())  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                compute_ssm_distance(0.25, SSMParams(), frame_age_s=bad)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                ssm_max_robot_speed(1.0, SSMParams(), frame_age_s=bad)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                diagnose_brake_drop(bad, mass_kg=4.0)  # type: ignore[arg-type]
        for bad in [True, math.nan, math.inf, -math.inf, None]:
            with self.assertRaises(ValueError):
                ssm_max_robot_speed(bad, SSMParams())  # type: ignore[arg-type]
        for bad in [True, math.nan, math.inf, -math.inf, -0.1, 0.0]:
            with self.assertRaises(ValueError):
                check_braking_envelope(0.5, 0.4, bad, 5.0)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            evaluate_impact(4.0, 2.5, 40_000.0, -0.1, 100.0, 250_000.0, 2e-3)
        with self.assertRaises(ValueError):
            evaluate_impact(4.0, 2.5, math.inf, 0.5, 100.0, 250_000.0, 2e-3)


class TestPhysicsModels(unittest.TestCase):
    def test_hardware_ch2_section23_impact_cases_match(self) -> None:
        k_h = 40_000.0
        k_pad = series_stiffness(k_h, 12_000.0)
        self.assertAlmostEqual(k_pad, 9230.76923076923, places=9)
        expected = [
            (4.0, 2.5, k_h, 1.538, 0.192, 124.0, 0.403),
            (4.0, math.inf, k_h, 4.000, 0.500, 200.0, 0.250),
            (10.0, 2.5, k_h, 2.000, 0.250, 141.4, 0.354),
            (10.0, 2.5, k_pad, 2.000, 0.250, 67.9, 0.736),
        ]
        for m_r, m_h, k_eff, mu_exp, ek_exp, f_exp, v_exp in expected:
            res = evaluate_impact(m_r, m_h, k_eff, 0.50, 100.0, 1_000_000.0, 2.0e-3)
            self.assertAlmostEqual(res.reduced_mass_kg, mu_exp, places=3)
            self.assertAlmostEqual(res.kinetic_energy_j, ek_exp, places=3)
            self.assertAlmostEqual(res.peak_force_n, f_exp, places=1)
            self.assertAlmostEqual(res.max_speed_force_mps, v_exp, places=3)

    def test_hardware_ch2_section23_reflected_inertia_and_ssm(self) -> None:
        self.assertAlmostEqual(reflected_inertia(1e-4, 6), 0.0036, places=12)
        self.assertAlmostEqual(reflected_inertia(1e-4, 100), 1.0, places=12)
        r6 = effective_rotational_mass(0.0, 1e-4, 6, 0.5)
        r100 = effective_rotational_mass(0.0, 1e-4, 100, 0.5)
        self.assertAlmostEqual(r6.effective_mass_kg, 0.0144, places=12)
        self.assertAlmostEqual(r100.effective_mass_kg, 4.0000, places=12)
        self.assertAlmostEqual(r100.effective_mass_kg / r6.effective_mass_kg, (100.0 / 6.0) ** 2, places=10)

        params = SSMParams(v_human_mps=1.60, t_reaction_s=0.10, a_dec_mps2=5.00, intrusion_c_m=0.0, z_d_m=0.05, z_r_m=0.02)
        low = compute_ssm_distance(0.25, params)
        self.assertAlmostEqual(low.t_stop_s, 0.050, places=12)
        self.assertAlmostEqual(low.s_h_m, 0.240, places=12)
        self.assertAlmostEqual(low.s_r_m, 0.025, places=12)
        self.assertAlmostEqual(low.s_s_m, 0.00625, places=12)
        self.assertAlmostEqual(low.s_p_m, 0.34125, places=12)

        high = compute_ssm_distance(1.00, params)
        self.assertAlmostEqual(high.t_stop_s, 0.200, places=12)
        self.assertAlmostEqual(high.s_h_m, 0.480, places=12)
        self.assertAlmostEqual(high.s_r_m, 0.100, places=12)
        self.assertAlmostEqual(high.s_s_m, 0.100, places=12)
        self.assertAlmostEqual(high.s_p_m, 0.750, places=12)

    def test_clamping_vs_transient_and_padding_lever(self) -> None:
        free = evaluate_impact(4.0, 2.5, 40_000.0, 0.50, 100.0, 1_000_000.0, 2.0e-3)
        clamp = evaluate_impact(4.0, math.inf, 40_000.0, 0.50, 100.0, 1_000_000.0, 2.0e-3)
        self.assertFalse(free.is_clamping)
        self.assertTrue(clamp.is_clamping)
        self.assertEqual(clamp.reduced_mass_kg, 4.0)
        self.assertGreater(clamp.reduced_mass_kg, free.reduced_mass_kg)
        self.assertAlmostEqual(
            clamp.peak_force_n / free.peak_force_n,
            math.sqrt(4.0 / free.reduced_mass_kg),
            places=12,
        )
        rigid = evaluate_impact(10.0, 2.5, series_stiffness(40_000.0, math.inf), 0.50, 100.0, 1_000_000.0, 2.0e-3)
        padded = evaluate_impact(10.0, 2.5, series_stiffness(40_000.0, 12_000.0), 0.50, 100.0, 1_000_000.0, 2.0e-3)
        self.assertLess(padded.peak_force_n, rigid.peak_force_n)
        self.assertGreater(padded.max_allowed_rel_speed_mps, rigid.max_allowed_rel_speed_mps)

    def test_pressure_exceeded_before_force_when_area_shrinks(self) -> None:
        k_pad = series_stiffness(40_000.0, 12_000.0)
        blunt = evaluate_impact(10.0, 2.5, k_pad, 0.50, 100.0, 250_000.0, 2.0e-3)
        sharp = evaluate_impact(10.0, 2.5, k_pad, 0.50, 100.0, 250_000.0, 2.0e-4)
        self.assertTrue(blunt.safe)
        self.assertFalse(sharp.force_exceeded)
        self.assertTrue(sharp.pressure_exceeded)
        self.assertEqual(sharp.limiting_factor, "pressure")
        self.assertFalse(sharp.safe)
        self.assertAlmostEqual(sharp.peak_pressure_pa, blunt.peak_pressure_pa * 10.0, places=9)

    def test_ssm_closed_form_inverse_round_trip(self) -> None:
        configs = [
            SSMParams(v_human_mps=0.0, t_reaction_s=0.10, a_dec_mps2=1.20, intrusion_c_m=0.0, z_d_m=0.0, z_r_m=0.0),
            SSMParams(v_human_mps=1.60, t_reaction_s=0.10, a_dec_mps2=5.00, intrusion_c_m=0.15, z_d_m=0.05, z_r_m=0.02),
            SSMParams(v_human_mps=2.00, t_reaction_s=0.25, a_dec_mps2=3.50, intrusion_c_m=0.08, z_d_m=0.03, z_r_m=0.04),
        ]
        for params in configs:
            for age in (0.0, 0.05, 0.25):
                baseline = compute_ssm_distance(0.0, params, frame_age_s=age).s_p_m
                self.assertEqual(ssm_max_robot_speed(-0.1, params, frame_age_s=age), 0.0)
                self.assertEqual(ssm_max_robot_speed(baseline, params, frame_age_s=age), 0.0)
                for margin in (1e-7, 1e-4, 0.05, 0.5, 5.0, 50.0):
                    sep = baseline + margin
                    v_max = ssm_max_robot_speed(sep, params, frame_age_s=age)
                    s_check = compute_ssm_distance(v_max, params, frame_age_s=age).s_p_m
                    self.assertLess(abs(s_check - sep), 1e-12)

    def test_braking_envelope_and_brake_drop_kinematics(self) -> None:
        ok = check_braking_envelope(0.80, 0.75, 0.01, 5.00)
        self.assertTrue(ok.within_envelope)
        self.assertAlmostEqual(ok.measured_decel_mps2, 5.00, places=12)

        clamped_halt = check_braking_envelope(0.02, 0.00, 0.01, 5.00)
        self.assertTrue(clamped_halt.within_envelope)

        bad = check_braking_envelope(0.80, 0.785, 0.01, 5.00)
        self.assertFalse(bad.within_envelope)
        self.assertAlmostEqual(bad.measured_decel_mps2, 1.50, places=12)

        drop = diagnose_brake_drop(0.04, mass_kg=4.0)
        self.assertAlmostEqual(drop.free_fall_speed_mps, 9.81 * 0.04, places=12)
        self.assertAlmostEqual(drop.free_fall_drop_m, 0.5 * 9.81 * 0.04**2, places=12)
        self.assertAlmostEqual(drop.kinetic_energy_gain_j, 0.5 * 4.0 * drop.free_fall_speed_mps**2, places=12)
        self.assertEqual(drop.safe_stop_mode_hint, "SS1")

        zero_lag = diagnose_brake_drop(0.0, mass_kg=4.0)
        self.assertEqual(zero_lag.free_fall_drop_m, 0.0)
        self.assertEqual(zero_lag.safe_stop_mode_hint, "already_engaged")


class TestSimulatorScenarios(unittest.TestCase):
    def test_nominal_cruise_safe_and_clean(self) -> None:
        data, _ = run_nominal_cruise()
        s = data["summary"]
        self.assertFalse(s["impact_occurred"])
        self.assertFalse(s["estop_latched"])
        self.assertEqual(s["stale_frame_count"], 0)
        self.assertEqual(s["decel_fault_count"], 0)
        self.assertGreater(s["min_separation_m"], s["max_s_p_m"])

    def test_overspeed_collision_unprotected_vs_pfl_vs_protected(self) -> None:
        data, _ = run_overspeed_collision()
        by_mode = {row["mode"]: row for row in data["modes"]}
        self.assertTrue(by_mode["unprotected"]["impact_occurred"])
        self.assertTrue(by_mode["unprotected"]["force_exceeded"])
        self.assertGreater(by_mode["unprotected"]["impact_force_n"], 190.0)

        self.assertTrue(by_mode["pfl_only"]["impact_occurred"])
        self.assertFalse(by_mode["pfl_only"]["force_exceeded"])
        self.assertFalse(by_mode["pfl_only"]["pressure_exceeded"])
        self.assertLessEqual(by_mode["pfl_only"]["impact_force_n"], 100.0 + 1e-9)

        self.assertFalse(by_mode["ssm_and_pfl"]["impact_occurred"])
        self.assertGreater(by_mode["ssm_and_pfl"]["min_separation_m"], 0.0)

    def test_clamping_vs_transient_scenario(self) -> None:
        data, _ = run_clamping_vs_transient()
        by_case = {c["case"]: c for c in data["cases"]}
        self.assertFalse(by_case["A_light_free_rigid"]["safe"])
        self.assertTrue(by_case["B_light_clamping_rigid"]["is_clamping"])
        self.assertTrue(by_case["B_light_clamping_rigid"]["force_exceeded"])
        self.assertTrue(by_case["D_heavy_free_padded"]["safe"])
        self.assertFalse(by_case["E_heavy_free_padded_sharp_edge"]["force_exceeded"])
        self.assertTrue(by_case["E_heavy_free_padded_sharp_edge"]["pressure_exceeded"])
        self.assertEqual(by_case["E_heavy_free_padded_sharp_edge"]["limiting_factor"], "pressure")

    def test_stale_frame_margin_and_missing_fail_closed(self) -> None:
        data, _ = run_stale_frame_margin()
        samples = data["ramp_samples_at_0p60_mps"]
        self.assertEqual([x["frame_age_s"] for x in samples], [0.0, 0.1, 0.2, 0.25])
        sps = [x["s_p_m"] for x in samples]
        self.assertEqual(sps, sorted(sps))
        self.assertGreater(sps[-1], sps[0] * 2.0)
        s = data["summary"]
        self.assertTrue(s["estop_latched"])
        self.assertEqual(s["estop_reason"], "FRAME_STALE")
        self.assertEqual(s["final_robot_speed_mps"], 0.0)

        for bad_age, expected_prefix in [
            (None, "FRAME_AGE_MISSING"),
            (math.nan, "FRAME_AGE_NON_FINITE"),
            (math.inf, "FRAME_AGE_NON_FINITE"),
            (-0.01, "FRAME_AGE_NEGATIVE"),
            (True, "FRAME_AGE_INVALID_TYPE"),
            (0.26, "FRAME_STALE"),
        ]:
            sim = SafetyEnvelopeSimulator(RobotSafetyConfig())
            tick = sim.step(0.30, 0.0, frame_age_s=bad_age)
            self.assertTrue(tick.stale_frame_fault)
            self.assertTrue(tick.estop_latched)
            self.assertEqual(tick.estop_reason, expected_prefix)

    def test_estop_unthrottled_latch_and_strict_operator_ack(self) -> None:
        data, trace = run_estop_braking()
        self.assertEqual(data["estop_tick"], 51)
        by_tick = {row["tick"]: row for row in trace}
        self.assertFalse(by_tick[50]["v_cmd_throttled"])
        self.assertTrue(by_tick[51]["estop_latched"])
        self.assertEqual(by_tick[51]["estop_reason"], "operator_mushroom_estop")
        # Confirm tick 51 arrived strictly inside the 0.05 s throttle interval after tick 50.
        elapsed_since_accept = by_tick[51]["t_s"] - by_tick[50]["t_s"]
        self.assertAlmostEqual(elapsed_since_accept, 0.01, places=9)
        self.assertLess(elapsed_since_accept, RobotSafetyConfig().min_cmd_interval_s)
        self.assertFalse(data["reset_while_moving_ok"])
        self.assertTrue(all(v is False for v in data["invalid_ack_results"].values()))
        self.assertTrue(data["still_latched_after_invalid"])
        self.assertTrue(data["valid_reset_ok"])
        self.assertEqual(data["state_after_reset"], STATE_SAFE_IDLE)
        self.assertEqual(data["post_reset_speed_mps"], 0.0)

        # Direct bypass verification: estop fires immediately even inside throttle interval.
        sim = SafetyEnvelopeSimulator(RobotSafetyConfig(min_cmd_interval_s=0.10))
        first = sim.step(0.50, 0.0, 0.0)
        self.assertFalse(first.v_cmd_throttled)
        second = sim.step(0.90, 0.0, 0.0, estop_request=True, estop_reason="bypass_check")
        self.assertTrue(second.estop_latched)
        self.assertEqual(second.state, STATE_ESTOP_LATCHED)
        self.assertEqual(second.estop_reason, "bypass_check")
        self.assertFalse(sim.arm(1))
        self.assertFalse(sim.arm(True))  # Still latched!
        while sim.v_robot_mps > 0.0:
            sim.step(0.50, 0.0, 0.0)
        self.assertTrue(sim.reset_estop(True))
        self.assertEqual(sim.state, STATE_SAFE_IDLE)
        self.assertTrue(sim.arm(True))
        self.assertEqual(sim.state, STATE_ARMED)

    def test_decel_fault_detected_and_stopping_distance(self) -> None:
        data, _ = run_decel_fault()
        by_mode = {row["mode"]: row for row in data["modes"]}
        self.assertEqual(by_mode["nominal_decel"]["decel_fault_count"], 0)
        self.assertFalse(by_mode["nominal_decel"]["estop_latched"])
        self.assertGreater(by_mode["degraded_decel"]["decel_fault_count"], 0)
        self.assertTrue(by_mode["degraded_decel"]["estop_latched"])
        self.assertEqual(by_mode["degraded_decel"]["estop_reason"], "DECEL_ENVELOPE_VIOLATION")
        self.assertGreater(data["stopping_distance_ratio"], 3.0)

    def test_sensitivity_sweeps_monotonic(self) -> None:
        data, _ = run_sensitivity()
        self.assertAlmostEqual(data["reflected_inertia_ratio"], (100.0 / 6.0) ** 2, places=10)
        vmax_list = [row["max_speed_force_mps"] for row in data["padding_sweep"]]
        self.assertEqual(vmax_list, sorted(vmax_list, reverse=True))
        ssm_rows = data["ssm_reaction_sweep"]
        for row in ssm_rows:
            self.assertLess(row["inverse_err_mps"], 1e-12)
        for a, b in zip(ssm_rows, ssm_rows[1:]):
            dt_r = b["t_reaction_s"] - a["t_reaction_s"]
            slope = (b["s_p_m"] - a["s_p_m"]) / dt_r
            self.assertAlmostEqual(slope, 1.60 + 0.80, places=12)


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
            self.assertGreater(len(lines), 400)
            seen_exps = {row["experiment"] for row in lines}
            self.assertEqual(seen_exps, set(EXPERIMENT_NAMES))


if __name__ == "__main__":
    unittest.main()
