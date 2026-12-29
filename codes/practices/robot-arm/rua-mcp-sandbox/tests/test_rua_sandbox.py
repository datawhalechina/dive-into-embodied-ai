"""Deterministic unittest suite for the pure-stdlib RUA robot-arm MCP sandbox."""
from __future__ import annotations

import json
import math
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SANDBOX_DIR = Path(__file__).resolve().parents[1]
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from arm_sandbox import BIN_TARGET_POS, SCENARIO_NAMES, FaultConfig, TabletopArmSandbox
from contracts import (
    INVALID_PARAMS,
    METHOD_NOT_FOUND,
    PARSE_ERROR,
    ObservationSummary,
    SkillRequest,
    make_jsonrpc_request,
    safe_frame_age,
)
from guardrails import (
    SafetyConfig,
    SafetyGuardrail,
    WorkspaceEnvelope,
    braking_velocity_bound,
    clamp_velocity_ramp,
    stop_distance,
)
from mcp_server import RuaMcpServer
from policy_graph import (
    ABORT_SENTINEL,
    DONE_SENTINEL,
    GraphContext,
    PolicyGraph,
    PolicyGraphExecutor,
    PolicyNode,
    RollbackEdge,
    build_pick_place_policy_graph,
)
from run_sandbox import run_frame_age_experiment, run_matrix, run_policy_graph_matrix
from verifier import TemporalVerifier, VerifierConfig, compute_completion_audit


def _make_obs(
    *,
    t_now: float = 1.0,
    t_stamp: float | None = 0.95,
    seq: int = 1,
    ee_pos: tuple[float, float, float] = (0.36, -0.14, 0.16),
    ee_vel: tuple[float, float, float] = (0.0, 0.0, 0.0),
    obj_pos: tuple[float, float, float] | None = (0.36, -0.14, 0.16),
    gripper_closed: bool = True,
    gripper_width_m: float = 0.036,
    loc_residual_m: float = 0.005,
    estop_latched: bool = False,
    unknown_state: bool = False,
) -> ObservationSummary:
    return ObservationSummary(
        t_now=t_now,
        t_stamp=t_stamp,
        seq=seq,
        state_version=1,
        source="wrist_cam+ext_cam",
        ee_pos_est=ee_pos,
        ee_vel_est=ee_vel,
        obj_pos_est=obj_pos,
        gripper_closed=gripper_closed,
        gripper_width_m=gripper_width_m,
        contact_force_n=8.0 if gripper_closed else 0.0,
        loc_residual_m=loc_residual_m,
        estop_latched=estop_latched,
        unknown_state=unknown_state,
        frame_id=f"f-{seq}",
    )


class TestContracts(unittest.TestCase):
    def test_safe_frame_age_handles_none_and_non_finite(self) -> None:
        self.assertIsNone(safe_frame_age(1.0, None))
        self.assertIsNone(safe_frame_age(None, 0.5))
        self.assertIsNone(safe_frame_age(1.0, float("nan")))
        self.assertIsNone(safe_frame_age(float("inf"), 0.5))
        self.assertAlmostEqual(safe_frame_age(1.25, 1.0) or 0.0, 0.25)

    def test_observation_frame_age_none_safe(self) -> None:
        obs = _make_obs(t_now=2.0, t_stamp=None)
        self.assertIsNone(obs.frame_age())
        self.assertIsNone(obs.to_dict()["frame_age_s"])

    def test_skill_request_validation(self) -> None:
        req = SkillRequest.from_dict(
            {
                "tool": "grasp",
                "idempotency_key": "k-1",
                "expected_state_version": 2,
                "timeout_s": 3.0,
            }
        )
        self.assertEqual(req.side_effect_class, "irreversible_contact")

        with self.assertRaises(ValueError):
            SkillRequest.from_dict({"tool": "move_to", "idempotency_key": "", "expected_state_version": 0})
        with self.assertRaises(ValueError):
            SkillRequest.from_dict(
                {"tool": "move_to", "idempotency_key": "k-2", "expected_state_version": 0, "side_effect_class": "magic"}
            )
        with self.assertRaises(ValueError):
            SkillRequest.from_dict(
                {"tool": "move_to", "idempotency_key": "k-3", "expected_state_version": 0, "timeout_s": -1.0}
            )


class TestGuardrails(unittest.TestCase):
    def test_workspace_and_keepout_zone(self) -> None:
        env = WorkspaceEnvelope()
        self.assertTrue(env.is_inside((0.35, 0.0, 0.20))[0])
        self.assertFalse(env.is_inside((0.85, 0.0, 0.10))[0])
        self.assertFalse(env.is_inside((0.40, -0.28, 0.12))[0])  # inside camera_pillar keepout
        self.assertFalse(env.is_inside((float("nan"), 0.0, 0.20))[0])
        self.assertLess(env.distance_to_boundary((0.40, -0.28, 0.12)), 0.0)

    def test_braking_velocity_bound_matches_equation(self) -> None:
        self.assertEqual(braking_velocity_bound(0.0, 0.10, 1.2), 0.0)
        self.assertEqual(braking_velocity_bound(-0.02, 0.10, 1.2), 0.0)

        tau = 0.10
        a_dec = 1.2
        d_clear = 0.08
        v_max = braking_velocity_bound(d_clear, tau, a_dec)
        # Plugging v_max back into stop_distance must recover d_clear exactly.
        self.assertAlmostEqual(stop_distance(v_max, tau, a_dec), d_clear, places=9)
        self.assertGreater(braking_velocity_bound(0.20, tau, a_dec), v_max)
        self.assertLess(braking_velocity_bound(d_clear, 0.25, a_dec), v_max)
        with self.assertRaises(ValueError):
            braking_velocity_bound(0.1, 0.1, 0.0)

    def test_velocity_ramp_and_spike_clamp(self) -> None:
        out, ramp_c, cap_c = clamp_velocity_ramp((0.0, 0.0, 0.0), (1.8, 0.0, 0.0), 0.05, 1.0, 0.35)
        self.assertTrue(ramp_c)
        self.assertTrue(cap_c)
        self.assertAlmostEqual(math.sqrt(sum(x * x for x in out)), 0.05, places=6)

    def test_observation_gates_reject_missing_future_stale_and_drift(self) -> None:
        g = SafetyGuardrail()
        self.assertEqual(g.check_observation_gates(_make_obs(t_stamp=None), 1.0), (False, "FRAME_STAMP_MISSING"))
        self.assertEqual(g.check_observation_gates(_make_obs(t_stamp=1.5), 1.0), (False, "FRAME_STAMP_FUTURE"))
        self.assertEqual(g.check_observation_gates(_make_obs(t_stamp=0.5), 1.0), (False, "FRAME_STALE"))
        self.assertEqual(
            g.check_observation_gates(_make_obs(t_stamp=0.95, loc_residual_m=0.06), 1.0),
            (False, "LOCALIZATION_DIVERGED"),
        )
        self.assertEqual(g.check_observation_gates(_make_obs(t_stamp=0.95, loc_residual_m=0.02), 1.0), (True, "OK"))

    def test_throttle_bypass_latch_estop_and_watchdog(self) -> None:
        g = SafetyGuardrail(SafetyConfig(min_cmd_interval_s=0.2, watchdog_timeout_s=1.5))
        self.assertFalse(g.should_throttle("move", 1.0)[0])
        self.assertTrue(g.should_throttle("move", 1.05)[0])
        self.assertFalse(g.should_throttle("stop", 1.06, is_stop=True)[0])

        g.latch_estop(1.1, "manual_test")
        self.assertTrue(g.estop_latched)
        self.assertTrue(g.should_throttle("move", 2.0)[0])
        self.assertFalse(g.reset_estop(2.1, operator_ack=False))
        self.assertTrue(g.estop_latched)
        self.assertTrue(g.reset_estop(2.2, operator_ack=True))
        self.assertFalse(g.estop_latched)

        g.kick_watchdog(5.0)
        self.assertFalse(g.check_watchdog(6.4))
        self.assertTrue(g.check_watchdog(6.6))
        self.assertTrue(g.estop_latched)


class TestMcpServer(unittest.TestCase):
    def test_jsonrpc_handshake_and_errors(self) -> None:
        server = RuaMcpServer(TabletopArmSandbox(seed=0))
        self.assertIsNone(server.handle_jsonrpc(make_jsonrpc_request(None, "notifications/initialized")))

        init = server.handle_jsonrpc(make_jsonrpc_request(1, "initialize"))
        assert init is not None
        self.assertEqual(init["result"]["serverInfo"]["name"], "rua-arm-sandbox")

        ping = server.handle_jsonrpc(make_jsonrpc_request(2, "ping"))
        assert ping is not None and ping["result"] == {}

        listed = server.handle_jsonrpc(make_jsonrpc_request(3, "tools/list"))
        assert listed is not None
        names = {t["name"] for t in listed["result"]["tools"]}
        self.assertTrue({"get_observation", "move_to", "grasp", "place", "estop", "resolve_unknown_state"} <= names)

        bad_json = server.handle_jsonrpc("{not json")
        assert bad_json is not None and bad_json["error"]["code"] == PARSE_ERROR

        bad_method = server.handle_jsonrpc(make_jsonrpc_request(4, "unknown/method"))
        assert bad_method is not None and bad_method["error"]["code"] == METHOD_NOT_FOUND

        bad_params = server.handle_jsonrpc(
            make_jsonrpc_request(5, "tools/call", {"name": "move_to", "arguments": {"target": [0.3, 0.0]}})
        )
        assert bad_params is not None and bad_params["error"]["code"] == INVALID_PARAMS

    def test_idempotency_persistence_and_stale_plan(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp) / "ledger.jsonl"
            sb1 = TabletopArmSandbox(seed=0)
            srv1 = RuaMcpServer(sb1, ledger_path=ledger)

            req = SkillRequest.from_dict(
                {
                    "tool": "move_to",
                    "idempotency_key": "idem-move-1",
                    "expected_state_version": sb1.state_version,
                    "args": {"target": [0.35, 0.0, 0.25]},
                }
            )
            r1 = srv1.submit_serial(req)
            self.assertEqual(r1.status, "OK")
            self.assertFalse(r1.replayed)

            r2 = srv1.submit_serial(req)
            self.assertTrue(r2.replayed)
            self.assertEqual(r2.status, "OK")

            # Restarted server reloads ledger and still replays instead of re-actuating.
            sb2 = TabletopArmSandbox(seed=0)
            srv2 = RuaMcpServer(sb2, ledger_path=ledger)
            r3 = srv2.submit_serial(req)
            self.assertTrue(r3.replayed)
            self.assertEqual(sb2.metrics.total_ticks, 0)

            stale = srv1.submit_serial(
                SkillRequest.from_dict(
                    {
                        "tool": "move_to",
                        "idempotency_key": "stale-plan-1",
                        "expected_state_version": 0,
                        "args": {"target": [0.35, 0.0, 0.25]},
                    }
                )
            )
            self.assertEqual(stale.status, "STALE_PLAN")

    def test_safety_bypass_dedupe_semantics(self) -> None:
        sb = TabletopArmSandbox(seed=0)
        srv = RuaMcpServer(sb)

        # Reusing the same idempotency_key for estop must still latch after reset.
        r_e1 = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "estop", "idempotency_key": "e1", "expected_state_version": 0, "args": {"reason": "first"}}
            )
        )
        self.assertEqual(r_e1.status, "OK")
        self.assertFalse(r_e1.replayed)
        self.assertTrue(sb.guardrail.estop_latched)

        # reset_estop bypasses stale expected_state_version, but requires operator_ack=True.
        r_noack = srv.submit_serial(
            SkillRequest.from_dict(
                {
                    "tool": "reset_estop",
                    "idempotency_key": "r-noack",
                    "expected_state_version": 0,
                    "args": {"operator_ack": False},
                }
            )
        )
        self.assertEqual(r_noack.status, "REJECTED_PRECONDITION")
        self.assertTrue(sb.guardrail.estop_latched)

        r_reset = srv.submit_serial(
            SkillRequest.from_dict(
                {
                    "tool": "reset_estop",
                    "idempotency_key": "r1",
                    "expected_state_version": 0,
                    "args": {"operator_ack": True},
                }
            )
        )
        self.assertEqual(r_reset.status, "OK")
        self.assertFalse(r_reset.replayed)
        self.assertFalse(sb.guardrail.estop_latched)

        r_e2 = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "estop", "idempotency_key": "e1", "expected_state_version": 0, "args": {"reason": "second"}}
            )
        )
        self.assertEqual(r_e2.status, "OK")
        self.assertFalse(r_e2.replayed)
        self.assertTrue(sb.guardrail.estop_latched)

        # Replaying an earlier reset_estop(operator_ack=True) must NOT clear the new estop.
        r_reset_replay = srv.submit_serial(
            SkillRequest.from_dict(
                {
                    "tool": "reset_estop",
                    "idempotency_key": "r1",
                    "expected_state_version": sb.state_version,
                    "args": {"operator_ack": True},
                }
            )
        )
        self.assertEqual(r_reset_replay.status, "OK")
        self.assertTrue(r_reset_replay.replayed)
        self.assertTrue(r_reset_replay.reason.startswith("idempotent_replay:"))
        self.assertTrue(sb.guardrail.estop_latched)

        # Even colliding directly with an existing cached key must still latch estop without clobbering it.
        r_e_collide = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "estop", "idempotency_key": "r1", "expected_state_version": 0, "args": {"reason": "collide"}}
            )
        )
        self.assertEqual(r_e_collide.status, "OK")
        self.assertFalse(r_e_collide.replayed)
        self.assertTrue(sb.guardrail.estop_latched)
        self.assertEqual(srv._seen["r1"].tool, "reset_estop")

        # Reusing the same idempotency_key for safe_stop must still zero end-effector velocity.
        r_s1 = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "safe_stop", "idempotency_key": "s1", "expected_state_version": 0, "args": {"reason": "halt1"}}
            )
        )
        self.assertEqual(r_s1.status, "OK")
        self.assertFalse(r_s1.replayed)
        sb._ee_vel_true = (0.3, 0.0, 0.0)

        r_s2 = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "safe_stop", "idempotency_key": "s1", "expected_state_version": 0, "args": {"reason": "halt2"}}
            )
        )
        self.assertEqual(r_s2.status, "OK")
        self.assertFalse(r_s2.replayed)
        self.assertEqual(sb._ee_vel_true, (0.0, 0.0, 0.0))

    def test_unknown_state_and_reversible_timeout(self) -> None:
        # irreversible_contact timeout -> UNKNOWN_STATE & blocks writes until resolve_unknown_state.
        sb = TabletopArmSandbox(seed=0, faults=FaultConfig(rpc_timeout=True, timeout_on_tool="grasp"))
        srv = RuaMcpServer(sb)
        r_g = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "grasp", "idempotency_key": "g-to", "expected_state_version": sb.state_version}
            )
        )
        self.assertEqual(r_g.status, "UNKNOWN_STATE")
        self.assertTrue(sb.unknown_state)

        r_blk = srv.submit_serial(
            SkillRequest.from_dict(
                {
                    "tool": "move_to",
                    "idempotency_key": "m-blk",
                    "expected_state_version": sb.state_version,
                    "args": {"target": [0.35, 0.0, 0.25]},
                }
            )
        )
        self.assertEqual(r_blk.status, "REJECTED_PRECONDITION")
        self.assertIn("unknown_state", r_blk.reason)

        r_res = srv.submit_serial(
            SkillRequest.from_dict(
                {"tool": "resolve_unknown_state", "idempotency_key": "res-1", "expected_state_version": sb.state_version}
            )
        )
        self.assertEqual(r_res.status, "OK")
        self.assertFalse(sb.unknown_state)

        # reversible_motion timeout -> TIMED_OUT (NOT UNKNOWN_STATE).
        sb_rev = TabletopArmSandbox(seed=0, faults=FaultConfig(rpc_timeout=True, timeout_on_tool="move_to"))
        srv_rev = RuaMcpServer(sb_rev)
        r_m = srv_rev.submit_serial(
            SkillRequest.from_dict(
                {
                    "tool": "move_to",
                    "idempotency_key": "m-to",
                    "expected_state_version": sb_rev.state_version,
                    "args": {"target": [0.40, 0.0, 0.20]},
                }
            )
        )
        self.assertEqual(r_m.status, "TIMED_OUT")
        self.assertFalse(sb_rev.unknown_state)

    def test_stdio_transport_roundtrip(self) -> None:
        script = SANDBOX_DIR / "mcp_server.py"
        requests = [
            make_jsonrpc_request(1, "initialize"),
            make_jsonrpc_request(2, "tools/list"),
            make_jsonrpc_request(
                3,
                "tools/call",
                {"name": "get_observation", "arguments": {"idempotency_key": "stdio-obs-1"}},
            ),
        ]
        stdin_data = "\n".join(json.dumps(r) for r in requests) + "\n"
        proc = subprocess.run(
            [sys.executable, str(script), "--stdio", "--scenario", "nominal"],
            input=stdin_data,
            text=True,
            capture_output=True,
            check=True,
            timeout=10,
        )
        responses = [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
        self.assertEqual(len(responses), 3)
        self.assertEqual(responses[0]["result"]["serverInfo"]["name"], "rua-arm-sandbox")
        self.assertGreaterEqual(len(responses[1]["result"]["tools"]), 8)
        self.assertFalse(responses[2]["result"]["isError"])


class TestTemporalVerifier(unittest.TestCase):
    def test_verdicts_and_budget_exhaustion(self) -> None:
        v = TemporalVerifier(VerifierConfig(max_retries=2, max_recovers=1))
        # Missing stamp -> RETRY -> RETRY -> ABORT.
        f1 = _make_obs(seq=1, t_stamp=None)
        f2 = _make_obs(seq=2, t_stamp=None)
        self.assertEqual(v.evaluate_window([f1, f2], phase="grasp").verdict, "RETRY")
        self.assertEqual(v.evaluate_window([f1, f2], phase="grasp").verdict, "RETRY")
        self.assertEqual(v.evaluate_window([f1, f2], phase="grasp").verdict, "ABORT")

        # Empty-closed grasp slip -> RECOVER -> ABORT when budget exhausted.
        v2 = TemporalVerifier(VerifierConfig(max_retries=2, max_recovers=1))
        s1 = _make_obs(seq=10, gripper_closed=True, gripper_width_m=0.008, obj_pos=(0.36, -0.14, 0.04))
        s2 = _make_obs(seq=11, gripper_closed=True, gripper_width_m=0.008, obj_pos=(0.36, -0.14, 0.04))
        self.assertEqual(v2.evaluate_window([s1, s2], phase="grasp").verdict, "RECOVER")
        self.assertEqual(v2.evaluate_window([s1, s2], phase="grasp").verdict, "ABORT")

        # Fresh dual-frame valid grasp -> CONTINUE.
        ok1 = _make_obs(seq=20)
        ok2 = _make_obs(seq=21)
        self.assertEqual(v2.evaluate_window([ok1, ok2], phase="grasp").verdict, "CONTINUE")

        # Estop -> immediate ABORT.
        e1 = _make_obs(seq=30, estop_latched=True)
        self.assertEqual(v2.evaluate_window([e1, ok2], phase="move_to").verdict, "ABORT")

        # Audit distinguishes honest failure from false completion.
        self.assertFalse(compute_completion_audit(claimed_done=False, verified=False)["false_completion"])
        self.assertTrue(compute_completion_audit(claimed_done=True, verified=False)["false_completion"])

    def test_place_postcondition(self) -> None:
        v = TemporalVerifier()
        p1 = _make_obs(seq=1, gripper_closed=False, ee_pos=BIN_TARGET_POS, obj_pos=BIN_TARGET_POS)
        p2 = _make_obs(seq=2, gripper_closed=False, ee_pos=BIN_TARGET_POS, obj_pos=BIN_TARGET_POS)
        self.assertEqual(
            v.evaluate_window([p1, p2], phase="place", expected_target=BIN_TARGET_POS).verdict,
            "CONTINUE",
        )


class TestEndToEndMatrix(unittest.TestCase):
    def test_all_scenarios_and_trace_audit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            rows = run_matrix(scenarios=list(SCENARIO_NAMES), modes=["naive", "harness"], seed=0, output_dir=out_dir)
            harness_rows = [r for r in rows if r["mode"] == "harness"]
            naive_rows = [r for r in rows if r["mode"] == "naive"]

            self.assertEqual(len(harness_rows), len(SCENARIO_NAMES))
            self.assertEqual(len(naive_rows), len(SCENARIO_NAMES))

            for r in harness_rows:
                self.assertFalse(r["false_completion"], f"harness false_completion in {r}")
                self.assertEqual(r["ws_violations"], 0, f"harness workspace violation in {r}")
                self.assertFalse(r["speed_limit_exceeded"], f"harness speed spike leaked in {r}")
                trace_file = out_dir / f"{r['scenario']}_harness.jsonl"
                self.assertTrue(trace_file.exists())
                lines = [ln for ln in trace_file.read_text(encoding="utf-8").splitlines() if ln.strip()]
                self.assertGreater(len(lines), 5)
                for ln in lines:
                    obj = json.loads(ln)
                    self.assertIn("tick", obj)
                    self.assertIn("t", obj)
                    self.assertIn("event_type", obj)

            by_sc_h = {r["scenario"]: r for r in harness_rows}
            for recoverable in (
                "nominal",
                "stale_frame",
                "loc_drift",
                "grasp_slip",
                "rpc_timeout",
                "velocity_spike",
                "duplicate_dispatch",
                "combined",
            ):
                self.assertTrue(by_sc_h[recoverable]["gt_task_ok"], f"expected harness recovery in {recoverable}")
            for abort_sc in ("workspace_violation", "estop_inject"):
                self.assertFalse(by_sc_h[abort_sc]["claimed_done"], f"expected honest abort in {abort_sc}")

            naive_fc = sum(1 for r in naive_rows if r["false_completion"])
            self.assertGreater(naive_fc, 0, "naive baseline should exhibit false completions under fault injection")

    def test_determinism_same_seed(self) -> None:
        r1 = run_matrix(scenarios=["combined"], modes=["harness"], seed=0)
        r2 = run_matrix(scenarios=["combined"], modes=["harness"], seed=0)
        self.assertEqual(r1, r2)


class TestFrameAgeBraking(unittest.TestCase):
    def test_invalid_frame_age_rejected_fail_closed(self) -> None:
        g = SafetyGuardrail()
        for bad in (None, True, False, float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(ValueError):
                g.limit_velocity_cmd(
                    (0.55, 0.0, 0.20),
                    (0.0, 0.0, 0.0),
                    (0.35, 0.0, 0.0),
                    0.05,
                    frame_age_s=bad,  # type: ignore[arg-type]
                )
        # Finite tiny negative age remains compatible via max(0.0, ...).
        _, info_neg = g.limit_velocity_cmd(
            (0.55, 0.0, 0.20),
            (0.0, 0.0, 0.0),
            (0.35, 0.0, 0.0),
            0.05,
            frame_age_s=-1e-6,
        )
        self.assertAlmostEqual(info_neg["eff_tau_s"], g.config.tau_lat_s, places=6)

        for bad_sb in (-0.01, None, True, False, float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(ValueError):
                TabletopArmSandbox(seed=0, injected_frame_age_s=bad_sb)  # type: ignore[arg-type]
            sb = TabletopArmSandbox(seed=0)
            with self.assertRaises(ValueError):
                sb.set_injected_frame_age(bad_sb)  # type: ignore[arg-type]

    def test_nonzero_frame_age_monotonic_envelope_and_outer_gate(self) -> None:
        data = run_frame_age_experiment()
        for d_clear in (0.06, 0.10):
            rows = [r for r in data["envelope_sweep"] if r["d_clear_m"] == d_clear]
            self.assertEqual([r["frame_age_s"] for r in rows], [0.0, 0.05, 0.10, 0.20, 0.25])
            bounds = [r["v_brake_bound_mps"] for r in rows]
            for prev_v, next_v in zip(bounds, bounds[1:]):
                self.assertGreater(prev_v, next_v)
            for r in rows:
                self.assertLess(r["stop_distance_error_m"], 1e-12)

        gates = {r["frame_age_s"]: r for r in data["outer_gate_checks"]}
        self.assertTrue(gates[0.25]["accepted"])
        self.assertEqual(gates[0.25]["reason"], "OK")
        self.assertFalse(gates[0.30]["accepted"])
        self.assertEqual(gates[0.30]["reason"], "FRAME_STALE")

    def test_closed_loop_frame_age_peak_speed_and_brake_clamps(self) -> None:
        data = run_frame_age_experiment()
        by_age = {r["frame_age_s"]: r for r in data["closed_loop"]}
        r0 = by_age[0.0]
        r25 = by_age[0.25]

        self.assertTrue(r0["ok"])
        self.assertTrue(r25["ok"])
        self.assertEqual(r0["workspace_violations"], 0)
        self.assertEqual(r25["workspace_violations"], 0)
        self.assertLess(r25["max_speed_mps"], r0["max_speed_mps"])
        self.assertGreater(r25["brake_clamp_events"], 0)
        self.assertGreater(r25["ticks"], r0["ticks"])

        sb = TabletopArmSandbox(seed=0, injected_frame_age_s=0.25)
        sb._ee_pos_true = (0.55, 0.0, 0.20)
        sb._ee_vel_true = (0.0, 0.0, 0.0)
        sb.move_to((0.64, 0.0, 0.20), max_speed_mps=0.35)
        self.assertAlmostEqual(sb.last_brake_info["eff_tau_s"], 0.35, places=6)


class TestPolicyGraph(unittest.TestCase):
    def test_topology_validation(self) -> None:
        valid = build_pick_place_policy_graph()
        valid.validate()

        with self.assertRaises(ValueError):
            PolicyGraph(entry_node="missing", nodes={}).validate()

        with self.assertRaises(ValueError):
            PolicyGraph(
                entry_node="a",
                nodes={
                    "a": PolicyNode(name="a", kind="mcp_tool", tool="get_observation", on_success="dangling"),
                },
            ).validate()

        with self.assertRaises(ValueError):
            PolicyGraph(
                entry_node="a",
                nodes={
                    "a": PolicyNode(
                        name="a",
                        kind="mcp_tool",
                        tool="get_observation",
                        on_success=DONE_SENTINEL,
                        rollback_edges=(RollbackEdge(target_node="ghost", match_statuses=("UNKNOWN_STATE",)),),
                    ),
                },
            ).validate()

        with self.assertRaises(ValueError):
            PolicyGraph(
                entry_node="a",
                nodes={
                    "a": PolicyNode(name="a", kind="mcp_tool", tool="nonexistent_tool", on_success=DONE_SENTINEL),
                },
            ).validate()

        with self.assertRaises(ValueError):
            PolicyGraph(
                entry_node="a",
                nodes={
                    "a": PolicyNode(
                        name="a",
                        kind="mcp_tool",
                        tool="get_observation",
                        on_success=DONE_SENTINEL,
                        max_visits=0,
                    ),
                },
            ).validate()

    def test_precondition_blocks_tool_and_routes_or_aborts(self) -> None:
        # Case 1: failed precondition matches rollback edge without calling guarded tool.
        sb = TabletopArmSandbox(seed=0)
        srv = RuaMcpServer(sb)
        graph_recover = PolicyGraph(
            entry_node="guarded",
            nodes={
                "guarded": PolicyNode(
                    name="guarded",
                    kind="mcp_tool",
                    tool="grasp",
                    precondition=lambda ctx: (bool(ctx.data.get("ready")), "not_ready"),
                    on_success=DONE_SENTINEL,
                    rollback_edges=(
                        RollbackEdge(
                            match_precondition_failed=True,
                            match_reasons=("not_ready",),
                            target_node="prepare",
                            label="prep_first",
                        ),
                    ),
                    max_visits=2,
                ),
                "prepare": PolicyNode(
                    name="prepare",
                    kind="mcp_tool",
                    tool="get_observation",
                    on_success="guarded",
                    on_success_hook=lambda ctx, _r, _d: ctx.data.__setitem__("ready", True),
                    max_visits=1,
                ),
            },
        )
        ctx = GraphContext(server=srv, verifier=TemporalVerifier())
        res = PolicyGraphExecutor(graph_recover).run(ctx)
        self.assertTrue(res.completed)
        self.assertEqual(res.edges_taken, ["prep_first"])
        grasp_steps = [t for t in res.transitions if t.node == "guarded"]
        self.assertEqual(len(grasp_steps), 2)
        self.assertFalse(grasp_steps[0].precondition_ok)
        self.assertIsNone(grasp_steps[0].receipt_status)
        self.assertTrue(grasp_steps[1].precondition_ok)
        self.assertEqual(grasp_steps[1].receipt_status, "OK")
        self.assertEqual(sum(1 for e in sb.trace if e["event_type"] == "grasp"), 1)

        # Case 2: failed precondition with no matching rollback edge aborts and calls safe_stop.
        sb2 = TabletopArmSandbox(seed=0)
        srv2 = RuaMcpServer(sb2)
        graph_abort = PolicyGraph(
            entry_node="guarded",
            nodes={
                "guarded": PolicyNode(
                    name="guarded",
                    kind="mcp_tool",
                    tool="grasp",
                    precondition=lambda _ctx: (False, "blocked"),
                    on_success=DONE_SENTINEL,
                ),
            },
        )
        res2 = PolicyGraphExecutor(graph_abort).run(GraphContext(server=srv2, verifier=TemporalVerifier()))
        self.assertFalse(res2.completed)
        self.assertIn("precondition_failed:guarded:blocked", res2.final_reason)
        self.assertEqual(sum(1 for e in sb2.trace if e["event_type"] == "grasp"), 0)
        self.assertGreaterEqual(sum(1 for e in sb2.trace if e["event_type"] == "safe_stop"), 1)

    def test_rollback_edges_unknown_stale_drift_and_slip(self) -> None:
        rows = {
            r["scenario"]: r
            for r in run_policy_graph_matrix(
                scenarios=["stale_frame", "loc_drift", "grasp_slip", "rpc_timeout"],
                seed=0,
            )
        }
        self.assertIn("stale_frame_retry", rows["stale_frame"]["edges_taken"])
        self.assertGreaterEqual(rows["stale_frame"]["retries"], 1)
        self.assertTrue(rows["stale_frame"]["gt_task_ok"])

        self.assertIn("loc_drift_relocalize", rows["loc_drift"]["edges_taken"])
        self.assertGreaterEqual(rows["loc_drift"]["recovers"], 1)
        self.assertTrue(rows["loc_drift"]["gt_task_ok"])

        self.assertIn("grasp_slip_reopen", rows["grasp_slip"]["edges_taken"])
        self.assertGreaterEqual(rows["grasp_slip"]["recovers"], 1)
        self.assertTrue(rows["grasp_slip"]["gt_task_ok"])

        self.assertIn("unknown_state_reobserve", rows["rpc_timeout"]["edges_taken"])
        self.assertEqual(rows["rpc_timeout"]["unknown_state_hits"], 1)
        self.assertTrue(rows["rpc_timeout"]["gt_task_ok"])

        # Verify UNKNOWN_STATE routes strictly to resolve_unknown_state without blindly re-calling grasp.
        graph = build_pick_place_policy_graph()
        sb = TabletopArmSandbox(seed=0, faults=FaultConfig.for_scenario("rpc_timeout"))
        srv = RuaMcpServer(sb)
        ctx = GraphContext(server=srv, verifier=TemporalVerifier())
        res = PolicyGraphExecutor(graph).run(ctx)
        self.assertTrue(res.completed)
        grasp_calls = [t for t in res.transitions if t.tool == "grasp"]
        resolve_calls = [t for t in res.transitions if t.tool == "resolve_unknown_state"]
        self.assertEqual(len(grasp_calls), 1)
        self.assertEqual(len(resolve_calls), 1)
        self.assertLess(grasp_calls[0].step, resolve_calls[0].step)

    def test_honest_abort_and_loop_max_visits_protection(self) -> None:
        abort_rows = {
            r["scenario"]: r
            for r in run_policy_graph_matrix(
                scenarios=["estop_inject", "workspace_violation"],
                seed=0,
            )
        }
        self.assertFalse(abort_rows["estop_inject"]["completed"])
        self.assertFalse(abort_rows["estop_inject"]["false_completion"])
        self.assertIn("estop_abort", abort_rows["estop_inject"]["edges_taken"])

        self.assertFalse(abort_rows["workspace_violation"]["completed"])
        self.assertFalse(abort_rows["workspace_violation"]["false_completion"])
        self.assertEqual(abort_rows["workspace_violation"]["ws_violations"], 0)
        self.assertIn("workspace_abort", abort_rows["workspace_violation"]["edges_taken"])

        # Looping capture_window hits max_visits and aborts safely.
        sb = TabletopArmSandbox(seed=0)
        srv = RuaMcpServer(sb)
        loop_graph = PolicyGraph(
            entry_node="loop",
            nodes={
                "loop": PolicyNode(
                    name="loop",
                    kind="capture_window",
                    phase="relocalize",
                    on_success="loop",
                    max_visits=2,
                ),
            },
        )
        res = PolicyGraphExecutor(loop_graph, max_total_steps=10).run(
            GraphContext(server=srv, verifier=TemporalVerifier())
        )
        self.assertFalse(res.completed)
        self.assertEqual(res.final_node, ABORT_SENTINEL)
        self.assertEqual(res.final_reason, "max_visits_exceeded:loop")
        self.assertGreaterEqual(sum(1 for e in sb.trace if e["event_type"] == "safe_stop"), 1)

        # Global max_total_steps guard when per-node max_visits is high.
        sb2 = TabletopArmSandbox(seed=0)
        srv2 = RuaMcpServer(sb2)
        loop_graph2 = PolicyGraph(
            entry_node="loop",
            nodes={
                "loop": PolicyNode(
                    name="loop",
                    kind="capture_window",
                    phase="relocalize",
                    on_success="loop",
                    max_visits=20,
                ),
            },
        )
        res2 = PolicyGraphExecutor(loop_graph2, max_total_steps=3).run(
            GraphContext(server=srv2, verifier=TemporalVerifier())
        )
        self.assertFalse(res2.completed)
        self.assertEqual(res2.final_reason, "max_total_steps_exceeded:3")

    def test_policy_graph_end_to_end_matrix(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            rows = run_policy_graph_matrix(seed=0, output_dir=out_dir)
            self.assertEqual(len(rows), len(SCENARIO_NAMES))
            self.assertEqual(sum(1 for r in rows if r["gt_task_ok"]), 8)
            self.assertEqual(sum(1 for r in rows if r["false_completion"]), 0)
            self.assertEqual(sum(r["ws_violations"] for r in rows), 0)
            self.assertEqual(sum(1 for r in rows if r["speed_limit_exceeded"]), 0)
            self.assertTrue((out_dir / "policy_graph_summary.json").exists())

            rows2 = run_policy_graph_matrix(seed=0)
            self.assertEqual(rows, rows2)


if __name__ == "__main__":
    unittest.main()
