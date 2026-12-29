"""Persistent single-writer MCP server for the CPU RUA robot-arm sandbox.

Features aligned with Chapter 2 (§2–§3, §5):
- Single-writer serialized FIFO command queue (prevents concurrent actuator races)
- Idempotency key deduplication with optional JSONL persistence across restarts
- Optimistic concurrency control via ``expected_state_version`` (``STALE_PLAN``)
- Deterministic precondition evaluation (estop, UNKNOWN_STATE, frame age,
  localization residual, workspace envelope & keepout zones)
- Side-effect-aware timeout handling: ``irreversible_contact`` -> ``UNKNOWN_STATE``
  + forced ``safe_stop``; ``reversible_motion`` -> ``TIMED_OUT``
- Unconditional bypass for ``safe_stop`` and ``estop``
- JSON-RPC 2.0 MCP protocol dispatcher (``initialize``, ``ping``, ``tools/list``,
  ``tools/call``) with optional ``--stdio`` transport loop
"""
from __future__ import annotations

import argparse
import json
import sys
import threading
from collections import deque
from pathlib import Path
from typing import Any

from arm_sandbox import FaultConfig, TabletopArmSandbox
from contracts import (
    INTERNAL_ERROR,
    INVALID_PARAMS,
    INVALID_REQUEST,
    JSONRPC_VERSION,
    METHOD_NOT_FOUND,
    PARSE_ERROR,
    TOOL_SPECS,
    ObservationSummary,
    ReceiptStatus,
    SkillReceipt,
    SkillRequest,
    make_jsonrpc_error,
    make_jsonrpc_result,
    parse_vec3,
    vec3_add,
)

MCP_PROTOCOL_VERSION = "2024-11-05"
SERVER_NAME = "rua-arm-sandbox"
SERVER_VERSION = "0.1.0"


class RuaMcpServer:
    """Single-writer persistent MCP execution kernel wrapping ``TabletopArmSandbox``."""

    def __init__(
        self,
        sandbox: TabletopArmSandbox,
        *,
        ledger_path: Path | str | None = None,
    ) -> None:
        self.sandbox = sandbox
        self.ledger_path = Path(ledger_path) if ledger_path is not None else None
        self._queue: deque[SkillRequest] = deque()
        self._queue_lock = threading.Lock()
        self._seen: dict[str, SkillReceipt] = {}
        self._replayed_keys: int = 0
        self.last_observation: ObservationSummary | None = None
        if self.ledger_path is not None:
            self.ledger_path.parent.mkdir(parents=True, exist_ok=True)
            self._load_ledger()

    @property
    def replayed_count(self) -> int:
        return self._replayed_keys

    def _load_ledger(self) -> None:
        assert self.ledger_path is not None
        if not self.ledger_path.exists():
            return
        for raw_line in self.ledger_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            data = json.loads(line)
            receipt = SkillReceipt.from_dict(data)
            self._seen[receipt.idempotency_key] = receipt

    def _persist_receipt(self, receipt: SkillReceipt) -> SkillReceipt:
        self._seen[receipt.idempotency_key] = receipt
        if self.ledger_path is not None:
            with self.ledger_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(receipt.to_dict(), ensure_ascii=False) + "\n")
        return receipt

    def _make_receipt(
        self,
        req: SkillRequest,
        status: ReceiptStatus,
        ver_before: int,
        reason: str,
        *,
        t_stamp: float | None = None,
        evidence: dict[str, Any] | None = None,
        cache: bool = True,
    ) -> SkillReceipt:
        receipt = SkillReceipt(
            idempotency_key=req.idempotency_key,
            tool=req.tool,
            status=status,
            state_version_before=ver_before,
            state_version_after=self.sandbox.state_version,
            t_decision=self.sandbox.t,
            t_stamp=t_stamp,
            reason=reason,
            side_effect_class=req.side_effect_class,
            replayed=False,
            evidence=evidence or {},
        )
        if cache:
            self._persist_receipt(receipt)
        return receipt

    def list_tools(self) -> list[dict[str, Any]]:
        return [spec.to_mcp_dict() for spec in TOOL_SPECS.values()]

    def submit_serial(self, req: SkillRequest) -> SkillReceipt:
        """Enqueue a ``SkillRequest`` and process the single-writer FIFO queue strictly in order."""
        with self._queue_lock:
            self._queue.append(req)
            receipt: SkillReceipt | None = None
            while self._queue:
                item = self._queue.popleft()
                receipt = self._execute_one(item)
            assert receipt is not None
            return receipt

    def _execute_one(self, req: SkillRequest) -> SkillReceipt:
        ver_before = self.sandbox.state_version

        # 1. Unconditional stop primitives bypass dedupe, throttling, and version lock
        #    (cache=False avoids short-circuiting or colliding with cached receipts).
        if req.tool == "safe_stop":
            reason = str(req.args.get("reason", "safe_stop"))
            res = self.sandbox.safe_stop(reason=reason)
            return self._make_receipt(req, "OK", ver_before, reason, evidence=res, cache=False)

        if req.tool == "estop":
            reason = str(req.args.get("reason", "estop_requested"))
            res = self.sandbox.estop(reason=reason)
            return self._make_receipt(req, "OK", ver_before, reason, evidence=res, cache=False)

        # 2. Idempotency replay check (never re-actuates hardware or replays reset_estop for the same key).
        if req.idempotency_key in self._seen:
            cached = self._seen[req.idempotency_key]
            self._replayed_keys += 1
            return SkillReceipt(
                idempotency_key=cached.idempotency_key,
                tool=cached.tool,
                status=cached.status,
                state_version_before=cached.state_version_before,
                state_version_after=cached.state_version_after,
                t_decision=self.sandbox.t,
                t_stamp=cached.t_stamp,
                reason=f"idempotent_replay:{cached.reason}",
                side_effect_class=cached.side_effect_class,
                replayed=True,
                evidence=dict(cached.evidence),
            )

        spec = TOOL_SPECS.get(req.tool)
        if spec is None:
            return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, f"unknown_tool:{req.tool}")

        # 2b. reset_estop bypasses throttling and version lock, but keeps idempotency dedupe
        #     so a replayed operator_ack receipt cannot unexpectedly clear a new estop.
        if req.tool == "reset_estop":
            ack = bool(req.args.get("operator_ack", False))
            res = self.sandbox.reset_estop(operator_ack=ack)
            status: ReceiptStatus = "OK" if res["ok"] else "REJECTED_PRECONDITION"
            return self._make_receipt(req, status, ver_before, res["reason"], evidence=res)

        # 3. Watchdog check before any non-emergency tool.
        if self.sandbox.guardrail.check_watchdog(self.sandbox.t):
            self.sandbox.metrics.watchdog_events += 1
            return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, "watchdog_estop_latched")

        # 4. Read-only observation tool (allowed during UNKNOWN_STATE / stale-frame recovery).
        if req.tool == "get_observation":
            obs = self.sandbox.observe()
            self.last_observation = obs
            return self._make_receipt(
                req,
                "OK",
                ver_before,
                "observed",
                t_stamp=obs.t_stamp,
                evidence={"observation": obs.to_dict()},
            )

        # 5. Mandatory read-only re-observation to resolve UNKNOWN_STATE.
        if req.tool == "resolve_unknown_state":
            obs = self.sandbox.observe()
            self.last_observation = obs
            ok_obs, obs_reason = self.sandbox.guardrail.check_observation_gates(
                obs,
                self.sandbox.t,
                max_frame_age_s=req.preconditions.max_frame_age_s,
                max_loc_residual_m=req.preconditions.max_localization_residual_m,
            )
            if not ok_obs:
                return self._make_receipt(
                    req,
                    "REJECTED_PRECONDITION",
                    ver_before,
                    obs_reason,
                    t_stamp=obs.t_stamp,
                    evidence={"observation": obs.to_dict()},
                )
            self.sandbox.set_unknown_state(False, reason="reobserved_fresh_state")
            return self._make_receipt(
                req,
                "OK",
                ver_before,
                "unknown_state_resolved",
                t_stamp=obs.t_stamp,
                evidence={"observation": obs.to_dict()},
            )

        # 6. Optimistic concurrency lock for state-changing tools.
        if req.expected_state_version != ver_before:
            return self._make_receipt(
                req,
                "STALE_PLAN",
                ver_before,
                f"state_version_mismatch:expected={req.expected_state_version},actual={ver_before}",
            )

        # 7. Latched emergency stop blocks all motion/contact tools.
        if req.preconditions.require_estop_clear and self.sandbox.guardrail.estop_latched:
            return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, "estop_latched")

        # 8. UNKNOWN_STATE blocks motion/contact tools until resolve_unknown_state succeeds.
        if req.preconditions.require_no_unknown_state and self.sandbox.unknown_state:
            return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, "unknown_state_requires_reobserve")

        # 9. Non-privileged observation freshness & localization precondition check.
        # Allow recover_relocalize to run even while localization is diverged!
        obs = self.sandbox.observe()
        self.last_observation = obs
        if req.tool != "recover_relocalize":
            ok_obs, obs_reason = self.sandbox.guardrail.check_observation_gates(
                obs,
                self.sandbox.t,
                max_frame_age_s=req.preconditions.max_frame_age_s,
                max_loc_residual_m=req.preconditions.max_localization_residual_m,
            )
            if not ok_obs:
                return self._make_receipt(
                    req,
                    "REJECTED_PRECONDITION",
                    ver_before,
                    obs_reason,
                    t_stamp=obs.t_stamp,
                    evidence={"observation": obs.to_dict()},
                )

        # 10. Workspace envelope & keepout precondition check before moving hardware.
        if req.tool in ("move_to", "place") and "target" in req.args:
            try:
                raw_tgt = parse_vec3(req.args["target"], "target")
            except ValueError as exc:
                return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, str(exc), t_stamp=obs.t_stamp)
            is_rel = bool(req.args.get("relative", False)) and req.tool == "move_to"
            goal = vec3_add(obs.ee_pos_est, raw_tgt) if is_rel else raw_tgt
            ok_ws, ws_reason = self.sandbox.guardrail.check_workspace_target(goal, self.sandbox.t)
            if not ok_ws:
                return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, ws_reason, t_stamp=obs.t_stamp)

        # 11. Command throttling check for non-stop commands.
        throttled, th_reason = self.sandbox.guardrail.should_throttle(
            f"{req.tool}:{json.dumps(req.args, sort_keys=True)}",
            self.sandbox.t,
            is_stop=False,
            force=False,
        )
        if throttled:
            return self._make_receipt(req, "REJECTED_PRECONDITION", ver_before, th_reason, t_stamp=obs.t_stamp)

        # 12. Execute hardware primitive with side-effect-aware timeout recovery.
        try:
            raw_res = self._dispatch_tool(req)
        except TimeoutError as exc:
            self.sandbox.safe_stop(reason=f"timeout:{req.tool}")
            if req.side_effect_class == "irreversible_contact":
                self.sandbox.set_unknown_state(True, reason=str(exc))
                return self._make_receipt(
                    req,
                    "UNKNOWN_STATE",
                    ver_before,
                    f"irreversible_contact_timeout:{req.tool}",
                    t_stamp=obs.t_stamp,
                )
            return self._make_receipt(
                req,
                "TIMED_OUT",
                ver_before,
                f"reversible_timeout_safe_stop:{req.tool}",
                t_stamp=obs.t_stamp,
            )

        if not raw_res.get("ok", False):
            return self._make_receipt(
                req,
                "REJECTED_PRECONDITION",
                ver_before,
                str(raw_res.get("reason", "tool_rejected")),
                t_stamp=obs.t_stamp,
                evidence=raw_res,
            )

        # 13. Independent post-action observation capture (no executor self-attestation).
        after_obs = self.sandbox.observe()
        self.last_observation = after_obs
        return self._make_receipt(
            req,
            "OK",
            ver_before,
            str(raw_res.get("reason", "executed")),
            t_stamp=after_obs.t_stamp,
            evidence={"result": raw_res, "observation": after_obs.to_dict()},
        )

    def _dispatch_tool(self, req: SkillRequest) -> dict[str, Any]:
        args = req.args
        if req.tool == "move_to":
            target = parse_vec3(args["target"], "target")
            max_speed = float(args.get("max_speed_mps", 0.30))
            relative = bool(args.get("relative", False))
            return self.sandbox.move_to(target, max_speed_mps=max_speed, relative=relative)
        if req.tool == "grasp":
            return self.sandbox.grasp(
                close_force_n=float(args.get("close_force_n", 10.0)),
                lift_dz_m=float(args.get("lift_dz_m", 0.12)),
            )
        if req.tool == "place":
            target = parse_vec3(args["target"], "target") if args.get("target") is not None else None
            return self.sandbox.place(target=target)
        if req.tool == "recover_relocalize":
            return self.sandbox.recover_relocalize(ticks=int(args.get("ticks", 8)))
        if req.tool == "retract_safe":
            return self.sandbox.retract_safe(safe_z_m=float(args.get("safe_z_m", 0.28)))
        raise ValueError(f"Unhandled tool: {req.tool}")

    def handle_jsonrpc(self, raw: str | dict[str, Any]) -> dict[str, Any] | None:
        """Handle one MCP JSON-RPC 2.0 request/notification message."""
        if isinstance(raw, str):
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError as exc:
                return make_jsonrpc_error(None, PARSE_ERROR, f"Parse error: {exc}")
        elif isinstance(raw, dict):
            msg = raw
        else:
            return make_jsonrpc_error(None, INVALID_REQUEST, "JSON-RPC message must be an object")

        if not isinstance(msg, dict) or msg.get("jsonrpc") != JSONRPC_VERSION or not isinstance(msg.get("method"), str):
            return make_jsonrpc_error(msg.get("id") if isinstance(msg, dict) else None, INVALID_REQUEST, "Invalid JSON-RPC 2.0 request")

        req_id = msg.get("id")
        method = msg["method"]
        params = msg.get("params") or {}

        if method == "notifications/initialized":
            return None
        if method == "initialize":
            return make_jsonrpc_result(
                req_id,
                {
                    "protocolVersion": MCP_PROTOCOL_VERSION,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                },
            )
        if method == "ping":
            return make_jsonrpc_result(req_id, {})
        if method == "tools/list":
            return make_jsonrpc_result(req_id, {"tools": self.list_tools()})
        if method == "tools/call":
            if not isinstance(params, dict):
                return make_jsonrpc_error(req_id, INVALID_PARAMS, "tools/call params must be an object")
            try:
                if "name" in params:
                    tool_name = params["name"]
                    arguments = dict(params.get("arguments") or {})
                    payload = {
                        "tool": tool_name,
                        "idempotency_key": arguments.pop("idempotency_key", ""),
                        "expected_state_version": arguments.pop(
                            "expected_state_version", self.sandbox.state_version
                        ),
                        "timeout_s": arguments.pop("timeout_s", 5.0),
                        "preconditions": arguments.pop("preconditions", None),
                        "postconditions": arguments.pop("postconditions", None),
                        "args": arguments,
                    }
                    skill_req = SkillRequest.from_dict(payload)
                else:
                    skill_req = SkillRequest.from_dict(params)
                receipt = self.submit_serial(skill_req)
                is_error = receipt.status != "OK"
                return make_jsonrpc_result(
                    req_id,
                    {
                        "content": [{"type": "text", "text": json.dumps(receipt.to_dict(), ensure_ascii=False)}],
                        "structuredContent": receipt.to_dict(),
                        "isError": is_error,
                    },
                )
            except ValueError as exc:
                return make_jsonrpc_error(req_id, INVALID_PARAMS, str(exc))
            except Exception as exc:  # pragma: no cover - defensive boundary
                return make_jsonrpc_error(req_id, INTERNAL_ERROR, f"Internal error: {exc}")

        return make_jsonrpc_error(req_id, METHOD_NOT_FOUND, f"Method not found: {method}")


def serve_stdio(server: RuaMcpServer) -> int:
    """Run newline-delimited JSON-RPC 2.0 MCP loop over stdin/stdout."""
    for line in sys.stdin:
        stripped = line.strip()
        if not stripped:
            continue
        response = server.handle_jsonrpc(stripped)
        if response is not None:
            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="RUA robot-arm sandbox MCP server (pure Python stdlib)")
    parser.add_argument("--stdio", action="store_true", help="Serve JSON-RPC 2.0 over stdin/stdout")
    parser.add_argument("--scenario", default="nominal", help="Fault scenario name (default: nominal)")
    parser.add_argument("--seed", type=int, default=0, help="Deterministic RNG seed")
    parser.add_argument("--ledger", default="", help="Optional JSONL path for persisted idempotency receipts")
    parser.add_argument("--trace", default="", help="Optional JSONL path for simulation trace")
    args = parser.parse_args(argv)

    sandbox = TabletopArmSandbox(
        seed=args.seed,
        faults=FaultConfig.for_scenario(args.scenario),
        trace_path=args.trace or None,
        enforce_guardrails=True,
    )
    server = RuaMcpServer(sandbox, ledger_path=args.ledger or None)
    if args.stdio:
        return serve_stdio(server)
    print(json.dumps({"server": SERVER_NAME, "tools": server.list_tools()}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
