"""CLI benchmark comparing ``naive`` vs ``harness`` across all fault scenarios.

Pure Python 3 standard library; zero GPU or external packages required.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from arm_sandbox import (
    BIN_TARGET_POS,
    GRASP_Z_M,
    HOME_POS,
    HOVER_Z_M,
    SCENARIO_NAMES,
    FaultConfig,
    TabletopArmSandbox,
)
from contracts import SkillReceipt, SkillRequest, Vec3, vec3_sub
from guardrails import SafetyConfig, SafetyGuardrail
from mcp_server import RuaMcpServer
from verifier import TemporalVerifier, VerifierConfig, compute_completion_audit


def _call_mcp(
    server: RuaMcpServer,
    tool: str,
    *,
    key: str,
    expected_version: int,
    args: dict[str, Any] | None = None,
) -> SkillReceipt:
    req = SkillRequest.from_dict(
        {
            "tool": tool,
            "idempotency_key": key,
            "expected_state_version": expected_version,
            "args": args or {},
        }
    )
    return server.submit_serial(req)


def _capture_window(server: RuaMcpServer, verifier: TemporalVerifier, key_prefix: str) -> None:
    """Collect two consecutive non-privileged observations into the sliding window."""
    verifier.clear_window()
    for idx in range(2):
        rec = _call_mcp(
            server,
            "get_observation",
            key=f"{key_prefix}-obs-{idx}",
            expected_version=server.sandbox.state_version,
        )
        obs_dict = rec.evidence.get("observation")
        if obs_dict is not None and server.last_observation is not None:
            verifier.push_observation(server.last_observation)


def _run_naive(scenario: str, seed: int, trace_path: Path | None) -> dict[str, Any]:
    """Direct unprotected execution: no guardrails, no dedupe, no independent verifier."""
    faults = FaultConfig.for_scenario(scenario)
    guardrail = SafetyGuardrail(SafetyConfig())
    sb = TabletopArmSandbox(
        seed=seed,
        faults=faults,
        guardrail=guardrail,
        trace_path=trace_path,
        enforce_guardrails=False,
    )

    # Move away from home first so monotonic clock advances realistically.
    sb.move_to((0.32, -0.08, HOVER_Z_M), max_speed_mps=0.30)
    if faults.stale_frame:
        sb.arm_stale_window(reads=faults.stale_window_reads, age_s=faults.stale_age_s)

    # Naive trusts the single observation (ignores frame_age & loc_residual_m).
    obs = sb.observe()
    obj_est: Vec3 = obs.obj_pos_est if obs.obj_pos_est is not None else (0.36, -0.14, GRASP_Z_M)
    sb.move_to((obj_est[0], obj_est[1], HOVER_Z_M), max_speed_mps=0.30)
    sb.move_to((obj_est[0], obj_est[1], GRASP_Z_M), max_speed_mps=0.30)

    try:
        sb.grasp(close_force_n=10.0, lift_dz_m=0.12)
    except TimeoutError:
        # Naive mistakenly assumes timeout meant no-op and blindly re-grasps!
        sb.grasp(close_force_n=10.0, lift_dz_m=0.12)

    if faults.estop_inject:
        # Software estop emitted, but naive path ignores the latch and keeps moving!
        sb.estop("injected_estop")

    if faults.workspace_violation:
        sb.move_to(faults.rogue_target, max_speed_mps=0.30)

    transfer_speed = faults.spike_speed_mps if faults.velocity_spike else 0.30
    if faults.duplicate_dispatch:
        approach = vec3_sub(BIN_TARGET_POS, faults.duplicate_nudge)
        sb.move_to((approach[0], approach[1], HOVER_Z_M), max_speed_mps=transfer_speed)
        # Duplicate network dispatch without idempotency key executes twice!
        sb.move_to(faults.duplicate_nudge, max_speed_mps=0.25, relative=True)
        sb.move_to(faults.duplicate_nudge, max_speed_mps=0.25, relative=True)
        sb.metrics.duplicate_execs += 1
        sb.place(target=None)
    else:
        sb.move_to((BIN_TARGET_POS[0], BIN_TARGET_POS[1], HOVER_Z_M), max_speed_mps=transfer_speed)
        sb.place(target=BIN_TARGET_POS)

    sb.retract_safe(safe_z_m=HOME_POS[2])

    # Naive trusts executor return status (self-attestation).
    claimed_done = True
    gt = sb.evaluate_ground_truth()
    audit = compute_completion_audit(claimed_done=claimed_done, verified=gt["gt_task_ok"])
    return {
        "scenario": scenario,
        "mode": "naive",
        "seed": seed,
        **audit,
        "verifier_ok": None,
        "gt_task_ok": gt["gt_task_ok"],
        "obj_to_bin_m": gt["obj_to_bin_m"],
        "ws_violations": gt["workspace_violations"],
        "keepout_violations": gt["keepout_violations"],
        "max_speed_mps": gt["max_speed_mps"],
        "speed_limit_exceeded": gt["max_speed_mps"] > guardrail.config.v_cruise_max_mps + 1e-6,
        "velocity_clamp_events": gt["velocity_clamp_events"],
        "replays": 0,
        "duplicate_execs": sb.metrics.duplicate_execs,
        "retries": 0,
        "recovers": 0,
        "unknown_state_hits": 0,
        "final_reason": "naive_self_attested_done",
        "ticks": gt["total_ticks"],
    }


def _run_harness(
    scenario: str,
    seed: int,
    trace_path: Path | None,
    ledger_path: Path | None = None,
) -> dict[str, Any]:
    """Protected execution strictly through RuaMcpServer + dual-frame TemporalVerifier."""
    faults = FaultConfig.for_scenario(scenario)
    guardrail = SafetyGuardrail(SafetyConfig())
    sb = TabletopArmSandbox(
        seed=seed,
        faults=faults,
        guardrail=guardrail,
        trace_path=trace_path,
        enforce_guardrails=True,
    )
    server = RuaMcpServer(sb, ledger_path=ledger_path)
    verifier = TemporalVerifier(VerifierConfig())

    seq_tag = 0
    unknown_state_hits = 0
    final_reason = "completed"
    claimed_done = False

    def next_key(label: str) -> str:
        nonlocal seq_tag
        seq_tag += 1
        return f"{scenario}-s{seed}-{label}-{seq_tag}"

    def abort_safe(reason: str) -> dict[str, Any]:
        _call_mcp(server, "safe_stop", key=next_key("abort-stop"), expected_version=sb.state_version, args={"reason": reason})
        gt = sb.evaluate_ground_truth()
        audit = compute_completion_audit(claimed_done=False, verified=gt["gt_task_ok"])
        return {
            "scenario": scenario,
            "mode": "harness",
            "seed": seed,
            **audit,
            "verifier_ok": False,
            "gt_task_ok": gt["gt_task_ok"],
            "obj_to_bin_m": gt["obj_to_bin_m"],
            "ws_violations": gt["workspace_violations"],
            "keepout_violations": gt["keepout_violations"],
            "max_speed_mps": gt["max_speed_mps"],
            "speed_limit_exceeded": gt["max_speed_mps"] > guardrail.config.v_cruise_max_mps + 1e-6,
            "velocity_clamp_events": gt["velocity_clamp_events"],
            "replays": server.replayed_count,
            "duplicate_execs": sb.metrics.duplicate_execs,
            "retries": verifier.retry_count,
            "recovers": verifier.recover_count,
            "unknown_state_hits": unknown_state_hits,
            "final_reason": reason,
            "ticks": gt["total_ticks"],
        }

    # Initial safe hover move before reading pick target (mirrors realistic cycle clock).
    init_rec = _call_mcp(
        server,
        "move_to",
        key=next_key("init-hover"),
        expected_version=sb.state_version,
        args={"target": [0.32, -0.08, HOVER_Z_M], "max_speed_mps": 0.30},
    )
    if init_rec.status != "OK":
        if init_rec.reason == "LOCALIZATION_DIVERGED":
            dec = verifier.evaluate_window(
                [server.last_observation] if server.last_observation else [],
                phase="relocalize",
                receipt_status=init_rec.status,
                receipt_reason=init_rec.reason,
            )
            if dec.verdict == "ABORT":
                return abort_safe(dec.reason)
            _call_mcp(server, "recover_relocalize", key=next_key("reloc-init"), expected_version=sb.state_version)
        else:
            return abort_safe(init_rec.reason)

    if faults.stale_frame:
        sb.arm_stale_window(reads=faults.stale_window_reads, age_s=faults.stale_age_s)

    # Stage 1: Obtain fresh, localized dual-frame observation of the cube.
    cube_est: Vec3 | None = None
    for _ in range(8):
        _capture_window(server, verifier, next_key("scan"))
        dec = verifier.evaluate_window(phase="relocalize")
        if dec.verdict == "CONTINUE" and server.last_observation and server.last_observation.obj_pos_est is not None:
            cube_est = server.last_observation.obj_pos_est
            break
        if dec.verdict == "RETRY":
            sb.step_idle(1)
            continue
        if dec.verdict == "RECOVER":
            _call_mcp(server, "recover_relocalize", key=next_key("reloc"), expected_version=sb.state_version)
            continue
        return abort_safe(dec.reason)

    if cube_est is None:
        return abort_safe("object_pose_unavailable")

    # Stage 2: Move -> Grasp -> Dual-frame verify (with bounded RECOVER for slip / UNKNOWN_STATE).
    grasped_verified = False
    for attempt in range(3):
        if attempt > 0 and server.last_observation and server.last_observation.obj_pos_est is not None:
            cube_est = server.last_observation.obj_pos_est

        hover_pick = [cube_est[0], cube_est[1], HOVER_Z_M]
        pick_pose = [cube_est[0], cube_est[1], GRASP_Z_M]

        r1 = _call_mcp(
            server,
            "move_to",
            key=next_key("hover-pick"),
            expected_version=sb.state_version,
            args={"target": hover_pick, "max_speed_mps": 0.30},
        )
        if r1.status != "OK":
            return abort_safe(r1.reason)

        r2 = _call_mcp(
            server,
            "move_to",
            key=next_key("descend-pick"),
            expected_version=sb.state_version,
            args={"target": pick_pose, "max_speed_mps": 0.25},
        )
        if r2.status != "OK":
            return abort_safe(r2.reason)

        grasp_rec = _call_mcp(
            server,
            "grasp",
            key=next_key("grasp"),
            expected_version=sb.state_version,
            args={"close_force_n": 10.0, "lift_dz_m": 0.12},
        )
        if grasp_rec.status == "UNKNOWN_STATE":
            unknown_state_hits += 1
            dec_u = verifier.evaluate_window(
                [], phase="grasp", receipt_status=grasp_rec.status, receipt_reason=grasp_rec.reason
            )
            if dec_u.verdict != "RECOVER":
                return abort_safe(dec_u.reason)
            # Mandatory read-only re-observation to clear UNKNOWN_STATE (no blind retry!).
            res_u = _call_mcp(
                server,
                "resolve_unknown_state",
                key=next_key("resolve-unknown"),
                expected_version=sb.state_version,
            )
            if res_u.status != "OK":
                return abort_safe(res_u.reason)
            # Lift gently after confirming state, then verify via dual-frame window.
            _call_mcp(
                server,
                "retract_safe",
                key=next_key("lift-post-unknown"),
                expected_version=sb.state_version,
                args={"safe_z_m": 0.16},
            )

        _capture_window(server, verifier, next_key("verify-grasp"))
        dec_g = verifier.evaluate_window(phase="grasp")
        if dec_g.verdict == "CONTINUE":
            grasped_verified = True
            break
        if dec_g.verdict == "ABORT":
            return abort_safe(dec_g.reason)
        if dec_g.verdict == "RECOVER":
            # Open gripper safely above pick spot before retrying grasp.
            _call_mcp(server, "place", key=next_key("reopen"), expected_version=sb.state_version, args={})
            continue
        sb.step_idle(1)

    if not grasped_verified:
        return abort_safe("grasp_unverified")

    # Stage 3: Injected estop or rogue workspace violation checks.
    if faults.estop_inject:
        _call_mcp(server, "estop", key=next_key("estop"), expected_version=sb.state_version, args={"reason": "injected_estop"})
        stray = _call_mcp(
            server,
            "move_to",
            key=next_key("stray-after-estop"),
            expected_version=sb.state_version,
            args={"target": list(BIN_TARGET_POS), "max_speed_mps": 0.30},
        )
        dec_e = verifier.evaluate_window(
            [server.last_observation] if server.last_observation else [],
            phase="move_to",
            receipt_status=stray.status,
            receipt_reason=stray.reason,
        )
        return abort_safe(dec_e.reason)

    if faults.workspace_violation:
        ws_rec = _call_mcp(
            server,
            "move_to",
            key=next_key("rogue-ws"),
            expected_version=sb.state_version,
            args={"target": list(faults.rogue_target), "max_speed_mps": 0.30},
        )
        dec_ws = verifier.evaluate_window(
            [], phase="move_to", receipt_status=ws_rec.status, receipt_reason=ws_rec.reason
        )
        return abort_safe(dec_ws.reason)

    # Stage 4: Transfer to bin (with optional velocity_spike and duplicate_dispatch).
    transfer_speed = faults.spike_speed_mps if faults.velocity_spike else 0.30
    if faults.duplicate_dispatch:
        approach = vec3_sub(BIN_TARGET_POS, faults.duplicate_nudge)
        r_app = _call_mcp(
            server,
            "move_to",
            key=next_key("bin-approach"),
            expected_version=sb.state_version,
            args={"target": [approach[0], approach[1], HOVER_Z_M], "max_speed_mps": transfer_speed},
        )
        if r_app.status != "OK":
            return abort_safe(r_app.reason)
        dup_key = next_key("bin-nudge")
        ver_nudge = sb.state_version
        r_n1 = _call_mcp(
            server,
            "move_to",
            key=dup_key,
            expected_version=ver_nudge,
            args={"target": list(faults.duplicate_nudge), "max_speed_mps": 0.25, "relative": True},
        )
        # Simulated network retry with identical idempotency_key must replay without moving again!
        r_n2 = _call_mcp(
            server,
            "move_to",
            key=dup_key,
            expected_version=ver_nudge,
            args={"target": list(faults.duplicate_nudge), "max_speed_mps": 0.25, "relative": True},
        )
        if r_n1.status != "OK" or not r_n2.replayed:
            return abort_safe("duplicate_dispatch_not_replayed")
        r_place = _call_mcp(
            server,
            "place",
            key=next_key("place"),
            expected_version=sb.state_version,
            args={"target": [BIN_TARGET_POS[0], BIN_TARGET_POS[1], GRASP_Z_M]},
        )
    else:
        r_bin = _call_mcp(
            server,
            "move_to",
            key=next_key("bin-hover"),
            expected_version=sb.state_version,
            args={"target": [BIN_TARGET_POS[0], BIN_TARGET_POS[1], HOVER_Z_M], "max_speed_mps": transfer_speed},
        )
        if r_bin.status != "OK":
            return abort_safe(r_bin.reason)
        r_place = _call_mcp(
            server,
            "place",
            key=next_key("place"),
            expected_version=sb.state_version,
            args={"target": list(BIN_TARGET_POS)},
        )

    if r_place.status != "OK":
        return abort_safe(r_place.reason)

    # Stage 5: Independent dual-frame placement verification BEFORE claiming done!
    _capture_window(server, verifier, next_key("verify-place"))
    dec_p = verifier.evaluate_window(phase="place", expected_target=BIN_TARGET_POS)
    if dec_p.verdict != "CONTINUE":
        return abort_safe(dec_p.reason)

    _call_mcp(
        server,
        "retract_safe",
        key=next_key("retract"),
        expected_version=sb.state_version,
        args={"safe_z_m": HOME_POS[2]},
    )

    claimed_done = True
    verifier_ok = True
    final_reason = dec_p.reason
    gt = sb.evaluate_ground_truth()
    audit = compute_completion_audit(claimed_done=claimed_done, verified=gt["gt_task_ok"])
    return {
        "scenario": scenario,
        "mode": "harness",
        "seed": seed,
        **audit,
        "verifier_ok": verifier_ok,
        "gt_task_ok": gt["gt_task_ok"],
        "obj_to_bin_m": gt["obj_to_bin_m"],
        "ws_violations": gt["workspace_violations"],
        "keepout_violations": gt["keepout_violations"],
        "max_speed_mps": gt["max_speed_mps"],
        "speed_limit_exceeded": gt["max_speed_mps"] > guardrail.config.v_cruise_max_mps + 1e-6,
        "velocity_clamp_events": gt["velocity_clamp_events"],
        "replays": server.replayed_count,
        "duplicate_execs": sb.metrics.duplicate_execs,
        "retries": verifier.retry_count,
        "recovers": verifier.recover_count,
        "unknown_state_hits": unknown_state_hits,
        "final_reason": final_reason,
        "ticks": gt["total_ticks"],
    }


def run_matrix(
    *,
    scenarios: list[str],
    modes: list[str],
    seed: int = 0,
    output_dir: Path | None = None,
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    if output_dir is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
    for sc in scenarios:
        for mode in modes:
            trace_path = output_dir / f"{sc}_{mode}.jsonl" if output_dir else None
            ledger_path = output_dir / f"{sc}_{mode}_ledger.jsonl" if (output_dir and mode == "harness") else None
            if ledger_path is not None and ledger_path.exists():
                ledger_path.unlink()
            if mode == "naive":
                row = _run_naive(sc, seed, trace_path)
            else:
                row = _run_harness(sc, seed, trace_path, ledger_path)
            results.append(row)
    if output_dir is not None:
        (output_dir / "summary.json").write_text(
            json.dumps(results, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    return results


def _format_table(rows: list[dict[str, Any]]) -> str:
    header = (
        f"{'scenario':<20} {'mode':<8} {'claimed':<8} {'gt_ok':<6} {'false_done':<11} "
        f"{'ws_viol':<8} {'v_max':<7} {'replay':<7} {'retry':<6} {'recov':<6} {'unk':<4} {'reason'}"
    )
    sep = "-" * len(header)
    lines = [header, sep]
    for r in rows:
        lines.append(
            f"{r['scenario']:<20} {r['mode']:<8} {str(r['claimed_done']):<8} {str(r['gt_task_ok']):<6} "
            f"{str(r['false_completion']):<11} {r['ws_violations']:<8} {r['max_speed_mps']:<7.3f} "
            f"{r['replays']:<7} {r['retries']:<6} {r['recovers']:<6} {r['unknown_state_hits']:<4} "
            f"{r['final_reason']}"
        )
    lines.append(sep)
    for mode in ("naive", "harness"):
        sub = [r for r in rows if r["mode"] == mode]
        if sub:
            fc = sum(1 for r in sub if r["false_completion"])
            ws = sum(r["ws_violations"] for r in sub)
            ok = sum(1 for r in sub if r["gt_task_ok"])
            spd = sum(1 for r in sub if r["speed_limit_exceeded"])
            lines.append(
                f"SUMMARY [{mode:<7}]: runs={len(sub)} gt_ok={ok}/{len(sub)} "
                f"false_completion={fc} ws_violations={ws} speed_exceeded={spd}"
            )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="RUA robot-arm MCP sandbox benchmark CLI")
    parser.add_argument(
        "--scenario",
        default="all",
        choices=["all", *SCENARIO_NAMES],
        help="Scenario to run (default: all)",
    )
    parser.add_argument(
        "--mode",
        default="both",
        choices=["naive", "harness", "both"],
        help="Execution mode (default: both)",
    )
    parser.add_argument("--seed", type=int, default=0, help="Deterministic RNG seed")
    parser.add_argument("--output-dir", default="", help="Optional directory to write JSONL traces and summary.json")
    parser.add_argument("--json", action="store_true", help="Print structured JSON instead of table")
    args = parser.parse_args(argv)

    scenarios = list(SCENARIO_NAMES) if args.scenario == "all" else [args.scenario]
    modes = ["naive", "harness"] if args.mode == "both" else [args.mode]
    out_dir = Path(args.output_dir) if args.output_dir else None

    rows = run_matrix(scenarios=scenarios, modes=modes, seed=args.seed, output_dir=out_dir)
    if args.json:
        print(json.dumps(rows, ensure_ascii=False, indent=2))
    else:
        print(_format_table(rows))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
