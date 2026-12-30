"""Deterministic unit tests for the pure-CPU async RUA latency sandbox."""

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
    SIDE_EFFECT_IRREVERSIBLE,
    SIDE_EFFECT_READ_ONLY,
    SIDE_EFFECT_REVERSIBLE,
    SafetyInterlock,
    SchedulerProfile,
    TEACHING_DISCLAIMER,
    VERDICT_ESTOP_LATCHED,
    VERDICT_PREEMPTED_SAFE,
    VERDICT_UNKNOWN_STATE,
    check_preempt_margin,
    check_spotter_gate,
    compute_idle_sim_drift,
    compute_stopping_distance,
    compute_turn_latency,
    default_profiles,
    require_finite_number,
)
from run_sandbox import (  # noqa: E402
    DEFAULT_JITTER_SPIKE_S,
    EXPERIMENT_NAMES,
    run_jitter_spike,
    run_serial_vs_async,
    run_stale_observation,
    run_sudden_hazard_stop,
)
from simulator import SandboxConfig, simulate_moving_target  # noqa: E402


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
        self.assertIn("Synthetic deterministic teaching benchmark", TEACHING_DISCLAIMER)
        self.assertIn("RUABench", TEACHING_DISCLAIMER)
        self.assertIn("STO/SS1", TEACHING_DISCLAIMER)


class TestValidationAndClosedFormMath(unittest.TestCase):
    def test_rejects_bool_nan_inf_none_and_bad_profile(self) -> None:
        for bad in (True, False, math.nan, math.inf, -math.inf, None, "0.5", []):
            with self.assertRaises(ValueError):
                require_finite_number(bad, "x")
        with self.assertRaises(ValueError):
            require_finite_number(-0.01, "x", min_value=0.0)
        with self.assertRaises(ValueError):
            require_finite_number(0.0, "x", strict_min=0.0)
        with self.assertRaises(ValueError):
            SchedulerProfile(
                name="invalid_async",
                label="Invalid Async",
                t_cap_s=0.01,
                t_geom_s=0.01,
                t_think_s=0.01,
                t_gen_s=0.01,
                t_guard_s=0.01,
                t_exec_s=0.05,
                async_preempt=True,
                spotter_enabled=False,
            )
        with self.assertRaises(ValueError):
            SandboxConfig(target_start_m=0.8, target_exit_m=0.5)

    def test_turn_latency_braking_and_margin_formulas(self) -> None:
        profiles = default_profiles()
        sb = profiles["serial_blocking"]
        off = profiles["offloaded_serial"]
        fl = profiles["flash_async_decoupled"]

        b_sb = compute_turn_latency(sb, jitter_s=0.25)
        expected_wait = sb.t_cap_s + sb.t_geom_s + sb.t_think_s + sb.t_gen_s + sb.t_guard_s + 0.25
        self.assertAlmostEqual(b_sb.agent_wait_s, expected_wait, places=12)
        self.assertAlmostEqual(b_sb.t_turn_s, expected_wait + sb.t_exec_s, places=12)

        # Confirm hierarchy: offloaded saves wait time over serial; flash planner can be slower than offloaded.
        self.assertLess(off.agent_wait_s, sb.agent_wait_s)
        self.assertGreater(fl.t_think_s, off.t_think_s)

        env = compute_stopping_distance(speed_mps=0.40, reaction_latency_s=0.08, a_brake_mps2=1.60)
        self.assertAlmostEqual(env.reaction_distance_m, 0.032, places=12)
        self.assertAlmostEqual(env.braking_distance_m, 0.050, places=12)
        self.assertAlmostEqual(env.stopping_distance_m, 0.082, places=12)
        self.assertAlmostEqual(env.braking_time_s, 0.25, places=12)

        self.assertAlmostEqual(compute_idle_sim_drift(0.0, 1.53), 0.0, places=12)
        self.assertAlmostEqual(compute_idle_sim_drift(0.25, 1.53), 0.3825, places=12)

        margin_ok = check_preempt_margin(
            v_rel_mps=0.40,
            frame_age_s=0.02,
            tau_spot_s=0.03,
            tau_preempt_s=0.01,
            tau_act_s=0.02,
            a_brake_mps2=1.60,
            tau_react_max_s=0.15,
            r_margin_m=0.16,
        )
        self.assertTrue(margin_ok.all_ok)
        self.assertAlmostEqual(margin_ok.total_delay_s, 0.08, places=12)
        self.assertAlmostEqual(margin_ok.remaining_margin_m, 0.078, places=12)

        margin_bad = check_preempt_margin(
            v_rel_mps=0.40,
            frame_age_s=0.20,
            tau_spot_s=0.03,
            tau_preempt_s=0.01,
            tau_act_s=0.02,
            a_brake_mps2=1.60,
            tau_react_max_s=0.15,
            r_margin_m=0.12,
        )
        self.assertFalse(margin_bad.time_budget_ok)
        self.assertFalse(margin_bad.space_budget_ok)
        self.assertFalse(margin_bad.all_ok)


class TestSchedulingScenarios(unittest.TestCase):
    def test_clock_dilation_ablation_exposes_offline_illusion(self) -> None:
        profiles = default_profiles()
        sb = profiles["serial_blocking"]
        gammas = (0.0, 0.125, 0.25, 1.0)
        drifts = []
        for g in gammas:
            res, _ = simulate_moving_target(sb, g, record_trace=False)
            drifts.append(res["idle_sim_drift_s"])
            if g == 0.0:
                self.assertEqual(res["idle_sim_drift_s"], 0.0)
                self.assertTrue(res["intercepted"])
            elif g == 1.0:
                self.assertTrue(res["target_escaped"])
                self.assertFalse(res["intercepted"])
        self.assertEqual(drifts, sorted(drifts))
        self.assertGreater(drifts[-1], drifts[0])

    def test_serial_vs_async_hierarchy_at_realtime(self) -> None:
        data, _ = run_serial_vs_async()
        rt = {r["profile"]: r for r in data["runs"] if r["timing_mode"] == "Online-Real-Time"}
        self.assertFalse(rt["serial_blocking"]["intercepted"])
        self.assertTrue(rt["serial_blocking"]["target_escaped"])
        self.assertTrue(rt["offloaded_serial"]["intercepted"])
        self.assertTrue(rt["flash_async_decoupled"]["intercepted"])

        self.assertLess(
            rt["flash_async_decoupled"]["idle_sim_drift_s"],
            rt["offloaded_serial"]["idle_sim_drift_s"],
        )
        self.assertLess(
            rt["offloaded_serial"]["idle_sim_drift_s"],
            rt["serial_blocking"]["idle_sim_drift_s"],
        )
        self.assertLess(
            rt["flash_async_decoupled"]["sim_time_s"],
            rt["offloaded_serial"]["sim_time_s"],
        )

    def test_sudden_hazard_async_strictly_beats_serial_and_offloaded(self) -> None:
        data, _ = run_sudden_hazard_stop()
        by_name = {r["profile"]: r for r in data["runs"]}
        sb = by_name["serial_blocking"]
        off = by_name["offloaded_serial"]
        fl = by_name["flash_async_decoupled"]

        # Exact closed-form braking distance agreement with discrete 100 Hz simulator.
        for rec in (sb, off, fl):
            self.assertAlmostEqual(rec["braking_distance_m"], rec["closed_form_braking_distance_m"], places=5)
            self.assertAlmostEqual(rec["stopping_distance_m"], rec["closed_form_stopping_distance_m"], places=5)

        self.assertLess(fl["reaction_latency_s"], off["reaction_latency_s"])
        self.assertLess(off["reaction_latency_s"], sb["reaction_latency_s"])
        self.assertLess(fl["stopping_distance_m"], off["stopping_distance_m"])
        self.assertLess(off["stopping_distance_m"], sb["stopping_distance_m"])
        self.assertLess(fl["overshoot_m"], off["overshoot_m"])
        self.assertLess(off["overshoot_m"], sb["overshoot_m"])

        self.assertEqual(fl["overshoot_m"], 0.0)
        self.assertFalse(fl["hazard_violated"])
        self.assertTrue(off["hazard_violated"])
        self.assertTrue(sb["hazard_violated"])
        self.assertFalse(off["preempt_margin_all_ok"])
        self.assertFalse(sb["preempt_margin_all_ok"])
        self.assertTrue(fl["preempt_margin_all_ok"])

    def test_jitter_spike_isolates_async_emergency_stop(self) -> None:
        nom, _ = run_sudden_hazard_stop()
        jit, _ = run_jitter_spike(jitter_s=DEFAULT_JITTER_SPIKE_S)
        nom_by = {r["profile"]: r for r in nom["runs"]}
        jit_by = {r["profile"]: r for r in jit["runs"]}

        # Slow-planner tail spike inflates coupled paths by +1.20 s, leaving QuickSpotter unchanged.
        for coupled in ("serial_blocking", "offloaded_serial"):
            self.assertAlmostEqual(
                jit_by[coupled]["reaction_latency_s"] - nom_by[coupled]["reaction_latency_s"],
                DEFAULT_JITTER_SPIKE_S,
                places=5,
            )
            self.assertGreater(jit_by[coupled]["overshoot_m"], nom_by[coupled]["overshoot_m"])
            self.assertFalse(jit_by[coupled]["preempt_margin_all_ok"])

        self.assertEqual(jit_by["flash_async_decoupled"]["reaction_latency_s"], nom_by["flash_async_decoupled"]["reaction_latency_s"])
        self.assertEqual(jit_by["flash_async_decoupled"]["stopping_distance_m"], nom_by["flash_async_decoupled"]["stopping_distance_m"])
        self.assertEqual(jit_by["flash_async_decoupled"]["overshoot_m"], 0.0)
        self.assertFalse(jit_by["flash_async_decoupled"]["hazard_violated"])
        self.assertTrue(jit_by["flash_async_decoupled"]["preempt_margin_all_ok"])

    def test_stale_observation_fail_closed_and_unknown_state_isolation(self) -> None:
        data, _ = run_stale_observation()
        self.assertTrue(data["all_faults_failed_closed"])
        self.assertGreaterEqual(data["stale_stop_events"], 5)
        cases = {c["case"]: c for c in data["cases"]}
        self.assertEqual(cases["stale_frame"]["gate_reason"], "FRAME_STALE")
        self.assertEqual(cases["stale_frame"]["verdict"], VERDICT_UNKNOWN_STATE)
        self.assertTrue(cases["stale_frame"]["write_blocked_after_fault"])
        self.assertTrue(cases["stale_frame"]["read_only_allowed_after_fault"])
        self.assertEqual(cases["missing_stamp"]["gate_reason"], "INVALID_TELEMETRY")
        self.assertEqual(cases["future_stamp"]["gate_reason"], "FRAME_STAMP_FUTURE")
        self.assertEqual(cases["spotter_timeout"]["gate_reason"], "SPOTTER_LATENCY_EXCEEDED")
        self.assertEqual(data["closed_loop_stale"]["gate_reason"], "FRAME_STALE")
        self.assertEqual(data["closed_loop_stale"]["verdict"], VERDICT_UNKNOWN_STATE)
        self.assertTrue(all(not accepted for accepted in data["strict_ack_rejections"].values()))
        self.assertTrue(data["good_reset_accepted"])
        self.assertTrue(data["replay_keeps_new_estop_latched"])

        # Direct non-finite gate inputs fail closed.
        for bad_stamp in (None, True, math.nan, math.inf):
            dec = check_spotter_gate(t_mono=1.0, t_frame_stamp=bad_stamp, spotter_latency_s=0.02)
            self.assertFalse(dec.ok)
            self.assertEqual(dec.action, "SAFE_STOP")
            self.assertEqual(dec.reason, "INVALID_TELEMETRY")

        # UNKNOWN_STATE requires strict fresh_obs_ok is True and cannot bypass estop latch.
        guard = SafetyInterlock()
        self.assertEqual(
            guard.bypass_stop("contact_preempt", side_effect_class=SIDE_EFFECT_IRREVERSIBLE),
            VERDICT_UNKNOWN_STATE,
        )
        self.assertFalse(guard.allow_action(SIDE_EFFECT_IRREVERSIBLE))
        self.assertFalse(guard.allow_action(SIDE_EFFECT_REVERSIBLE))
        self.assertTrue(guard.allow_action(SIDE_EFFECT_READ_ONLY))
        self.assertFalse(guard.resolve_unknown_state(fresh_obs_ok=1))
        self.assertTrue(guard.resolve_unknown_state(fresh_obs_ok=True))
        self.assertTrue(guard.allow_action(SIDE_EFFECT_REVERSIBLE))

        # Estop takes precedence over UNKNOWN_STATE and ignores non-strict reset acks.
        self.assertEqual(
            guard.bypass_stop("hard_estop", side_effect_class=SIDE_EFFECT_IRREVERSIBLE, latch_estop=True),
            VERDICT_ESTOP_LATCHED,
        )
        self.assertFalse(guard.resolve_unknown_state(fresh_obs_ok=True))
        self.assertFalse(guard.reset_estop(idempotency_key="r-bad", operator_ack="true").accepted)
        r_ok = guard.reset_estop(idempotency_key="r-ok", operator_ack=True)
        self.assertTrue(r_ok.accepted)
        self.assertEqual(r_ok.verdict_after, VERDICT_UNKNOWN_STATE)
        self.assertTrue(guard.unknown_state)
        self.assertFalse(guard.estop_latched)
        # Re-check non-contact preempt verdict.
        g2 = SafetyInterlock()
        self.assertEqual(g2.bypass_stop("soft_preempt"), VERDICT_PREEMPTED_SAFE)

    def test_spotter_gate_exact_boundaries_and_negative_latency(self) -> None:
        # Exactly at max limits is accepted; epsilon above trips fail-closed.
        ok_edge = check_spotter_gate(
            t_mono=1.25,
            t_frame_stamp=1.00,
            spotter_latency_s=0.15,
            max_frame_age_s=0.25,
            max_spotter_latency_s=0.15,
        )
        self.assertTrue(ok_edge.ok)
        self.assertEqual(ok_edge.reason, "OK")
        stale = check_spotter_gate(
            t_mono=1.2501,
            t_frame_stamp=1.00,
            spotter_latency_s=0.03,
            max_frame_age_s=0.25,
            max_spotter_latency_s=0.15,
        )
        self.assertFalse(stale.ok)
        self.assertEqual(stale.reason, "FRAME_STALE")
        neg_lat = check_spotter_gate(
            t_mono=1.0,
            t_frame_stamp=0.99,
            spotter_latency_s=-0.01,
            max_frame_age_s=0.25,
            max_spotter_latency_s=0.15,
        )
        self.assertFalse(neg_lat.ok)
        self.assertEqual(neg_lat.reason, "INVALID_SPOTTER_LATENCY")

    def test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed(self) -> None:
        from simulator import simulate_hazard_stop

        prof = default_profiles()["flash_async_decoupled"]
        r_to, _ = simulate_hazard_stop(
            prof,
            spotter_latency_override_s=0.22,
            side_effect_class=SIDE_EFFECT_REVERSIBLE,
            record_trace=False,
        )
        self.assertEqual(r_to["gate_reason"], "SPOTTER_LATENCY_EXCEEDED")
        self.assertEqual(r_to["stale_stop_events"], 1)
        self.assertEqual(r_to["verdict"], VERDICT_PREEMPTED_SAFE)
        self.assertFalse(r_to["hazard_violated"])

        r_ms, _ = simulate_hazard_stop(
            prof,
            spotter_stamp_missing=True,
            side_effect_class=SIDE_EFFECT_IRREVERSIBLE,
            record_trace=False,
        )
        self.assertEqual(r_ms["gate_reason"], "INVALID_TELEMETRY")
        self.assertEqual(r_ms["stale_stop_events"], 1)
        self.assertEqual(r_ms["verdict"], VERDICT_UNKNOWN_STATE)

    def test_gamma_dilation_rejects_invalid_inputs(self) -> None:
        prof = default_profiles()["serial_blocking"]
        for bad in (-0.1, math.nan, math.inf, True, None):
            with self.assertRaises(ValueError):
                compute_idle_sim_drift(bad, 1.0)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                simulate_moving_target(prof, bad, record_trace=False)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            simulate_moving_target(prof, 1.0, planner_jitter_s=-0.2, record_trace=False)


class TestDeterminismAndCLI(unittest.TestCase):
    def test_bitwise_determinism_and_cli_exports(self) -> None:
        cli = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            t1 = Path(tmp) / "trace1.jsonl"
            t2 = Path(tmp) / "trace2.jsonl"
            p1 = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all", "--json", "--trace-out", str(t1)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            p2 = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all", "--json", "--trace-out", str(t2)],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual(p1.stdout, p2.stdout)
            txt1 = t1.read_text(encoding="utf-8")
            txt2 = t2.read_text(encoding="utf-8")
            self.assertEqual(txt1, txt2)

            payload = json.loads(p1.stdout)
            self.assertEqual(set(payload["experiments"].keys()), set(EXPERIMENT_NAMES))
            rows = [json.loads(line) for line in txt1.splitlines() if line.strip()]
            self.assertGreater(len(rows), 500)

            text_proc = subprocess.run(
                [sys.executable, str(cli), "--experiment", "all"],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn(f"Python {payload['python_version']}", text_proc.stdout)
            self.assertIn("100 Hz", text_proc.stdout)

            for exp in EXPERIMENT_NAMES:
                one = subprocess.run(
                    [sys.executable, str(cli), "--experiment", exp, "--json"],
                    cwd=str(SANDBOX_DIR),
                    capture_output=True,
                    text=True,
                    check=True,
                )
                self.assertEqual(list(json.loads(one.stdout)["experiments"].keys()), [exp])


if __name__ == "__main__":
    unittest.main()
