"""Minimal declarative Policy Graph executor for the CPU RUA robot-arm sandbox.

Pure Python 3 standard library module completely decoupled from simulator fault
injection. Interacts exclusively through ``RuaMcpServer.submit_serial()``,
non-privileged ``ObservationSummary`` frames, and ``TemporalVerifier``.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Literal

from contracts import (
    TOOL_SPECS,
    ObservationSummary,
    SkillReceipt,
    SkillRequest,
    Vec3,
)
from mcp_server import RuaMcpServer
from verifier import PhaseName, TemporalVerifier, VerifierDecision

DONE_SENTINEL = "__DONE__"
ABORT_SENTINEL = "__ABORT__"
SENTINELS: frozenset[str] = frozenset({DONE_SENTINEL, ABORT_SENTINEL})

DEFAULT_BIN_TARGET: Vec3 = (0.50, 0.16, 0.04)
DEFAULT_HOVER_Z_M = 0.20
DEFAULT_GRASP_Z_M = 0.04
DEFAULT_SAFE_Z_M = 0.28


@dataclass(frozen=True)
class RollbackEdge:
    """Declarative conditional transition triggered on failure, verdict, or precondition rejection."""

    target_node: str
    label: str = ""
    match_statuses: tuple[str, ...] = ()
    match_reasons: tuple[str, ...] = ()
    match_verdicts: tuple[str, ...] = ()
    match_precondition_failed: bool = False

    def matches(
        self,
        *,
        status: str | None = None,
        reason: str = "",
        verdict: str | None = None,
        precondition_failed: bool = False,
    ) -> bool:
        has_filter = bool(
            self.match_statuses
            or self.match_reasons
            or self.match_verdicts
            or self.match_precondition_failed
        )
        if not has_filter:
            return False
        if self.match_precondition_failed and not precondition_failed:
            return False
        if self.match_statuses and status not in self.match_statuses:
            return False
        if self.match_verdicts and verdict not in self.match_verdicts:
            return False
        if self.match_reasons and not any(pat in reason for pat in self.match_reasons):
            return False
        return True


@dataclass
class GraphContext:
    """Runtime execution context shared across Policy Graph nodes."""

    server: RuaMcpServer
    verifier: TemporalVerifier
    key_prefix: str = "pg"
    seq_tag: int = 0
    visit_counts: dict[str, int] = field(default_factory=dict)
    last_receipt: SkillReceipt | None = None
    last_decision: VerifierDecision | None = None
    cube_est: Vec3 | None = None
    transfer_speed_mps: float = 0.30
    bin_target: Vec3 = DEFAULT_BIN_TARGET
    hover_z_m: float = DEFAULT_HOVER_Z_M
    grasp_z_m: float = DEFAULT_GRASP_Z_M
    safe_z_m: float = DEFAULT_SAFE_Z_M
    data: dict[str, Any] = field(default_factory=dict)
    unknown_state_hits: int = 0
    edges_taken: list[str] = field(default_factory=list)

    def next_key(self, label: str) -> str:
        self.seq_tag += 1
        return f"{self.key_prefix}-{label}-{self.seq_tag}"

    def current_state_version(self) -> int:
        return self.server.sandbox.state_version

    def last_observation(self) -> ObservationSummary | None:
        return self.server.last_observation


ArgsBuilder = Callable[[GraphContext], dict[str, Any]]
KeyBuilder = Callable[[GraphContext], str]
TargetBuilder = Callable[[GraphContext], Vec3 | None]
PreconditionFn = Callable[[GraphContext], tuple[bool, str]]
SuccessHook = Callable[[GraphContext, SkillReceipt | None, VerifierDecision | None], None]
NodeHook = Callable[[str, GraphContext], None]


@dataclass(frozen=True)
class PolicyNode:
    """Single skill or dual-frame verification node inside a ``PolicyGraph``."""

    name: str
    kind: Literal["mcp_tool", "capture_window"]
    on_success: str
    tool: str | None = None
    args_builder: ArgsBuilder | None = None
    key_builder: KeyBuilder | None = None
    phase: PhaseName | None = None
    expected_target_builder: TargetBuilder | None = None
    precondition: PreconditionFn | None = None
    rollback_edges: tuple[RollbackEdge, ...] = ()
    max_visits: int = 1
    is_terminal: bool = False
    on_success_hook: SuccessHook | None = None


@dataclass(frozen=True)
class TransitionRecord:
    """Single auditable state transition emitted by ``PolicyGraphExecutor``."""

    step: int
    node: str
    kind: str
    tool: str | None
    precondition_ok: bool
    precondition_reason: str
    receipt_status: str | None
    receipt_reason: str
    verdict: str | None
    verdict_reason: str
    edge_label: str
    next_node: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "step": self.step,
            "node": self.node,
            "kind": self.kind,
            "tool": self.tool,
            "precondition_ok": self.precondition_ok,
            "precondition_reason": self.precondition_reason,
            "receipt_status": self.receipt_status,
            "receipt_reason": self.receipt_reason,
            "verdict": self.verdict,
            "verdict_reason": self.verdict_reason,
            "edge_label": self.edge_label,
            "next_node": self.next_node,
        }


@dataclass
class GraphExecutionResult:
    """Structured outcome returned after executing a ``PolicyGraph``."""

    completed: bool
    final_reason: str
    final_node: str
    total_steps: int
    transitions: list[TransitionRecord]
    replays: int
    retries: int
    recovers: int
    unknown_state_hits: int
    edges_taken: list[str]

    def to_dict(self) -> dict[str, Any]:
        return {
            "completed": self.completed,
            "final_reason": self.final_reason,
            "final_node": self.final_node,
            "total_steps": self.total_steps,
            "replays": self.replays,
            "retries": self.retries,
            "recovers": self.recovers,
            "unknown_state_hits": self.unknown_state_hits,
            "edges_taken": list(self.edges_taken),
            "transitions": [t.to_dict() for t in self.transitions],
        }


@dataclass(frozen=True)
class PolicyGraph:
    """Directed skill graph with static topology and tool-whitelist validation."""

    entry_node: str
    nodes: dict[str, PolicyNode]

    def validate(self) -> None:
        if self.entry_node not in self.nodes:
            raise ValueError(f"entry_node {self.entry_node!r} not found in graph nodes")
        for key, node in self.nodes.items():
            if key != node.name:
                raise ValueError(f"node key {key!r} does not match node.name {node.name!r}")
            if node.max_visits < 1:
                raise ValueError(f"node {node.name!r} max_visits must be >= 1, got {node.max_visits}")
            if node.kind == "mcp_tool":
                if node.tool is None or node.tool not in TOOL_SPECS:
                    raise ValueError(f"node {node.name!r} references unknown MCP tool {node.tool!r}")
            elif node.kind == "capture_window":
                if node.phase is None:
                    raise ValueError(f"capture_window node {node.name!r} must specify a phase")
            else:
                raise ValueError(f"node {node.name!r} has invalid kind {node.kind!r}")

            if node.on_success not in self.nodes and node.on_success not in SENTINELS:
                raise ValueError(
                    f"node {node.name!r} on_success target {node.on_success!r} does not exist"
                )
            for edge in node.rollback_edges:
                if edge.target_node not in self.nodes and edge.target_node not in SENTINELS:
                    raise ValueError(
                        f"node {node.name!r} rollback edge {edge.label!r} targets unknown node {edge.target_node!r}"
                    )


class PolicyGraphExecutor:
    """Deterministic step-bounded executor for validated ``PolicyGraph`` instances."""

    def __init__(self, graph: PolicyGraph, *, max_total_steps: int = 64) -> None:
        graph.validate()
        if max_total_steps < 1:
            raise ValueError("max_total_steps must be >= 1")
        self.graph = graph
        self.max_total_steps = int(max_total_steps)

    def _safe_stop(self, ctx: GraphContext, reason: str) -> None:
        req = SkillRequest.from_dict(
            {
                "tool": "safe_stop",
                "idempotency_key": ctx.next_key("abort-stop"),
                "expected_state_version": ctx.current_state_version(),
                "args": {"reason": reason},
            }
        )
        ctx.server.submit_serial(req)

    def _match_edge(
        self,
        node: PolicyNode,
        *,
        status: str | None = None,
        reason: str = "",
        verdict: str | None = None,
        precondition_failed: bool = False,
        only_abort: bool = False,
    ) -> RollbackEdge | None:
        for edge in node.rollback_edges:
            if only_abort and edge.target_node != ABORT_SENTINEL:
                continue
            if edge.matches(
                status=status,
                reason=reason,
                verdict=verdict,
                precondition_failed=precondition_failed,
            ):
                return edge
        return None

    def _build_result(
        self,
        ctx: GraphContext,
        *,
        completed: bool,
        final_reason: str,
        final_node: str,
        transitions: list[TransitionRecord],
    ) -> GraphExecutionResult:
        return GraphExecutionResult(
            completed=completed,
            final_reason=final_reason,
            final_node=final_node,
            total_steps=len(transitions),
            transitions=transitions,
            replays=ctx.server.replayed_count,
            retries=ctx.verifier.retry_count,
            recovers=ctx.verifier.recover_count,
            unknown_state_hits=ctx.unknown_state_hits,
            edges_taken=list(ctx.edges_taken),
        )

    def run(
        self,
        ctx: GraphContext,
        *,
        node_hook: NodeHook | None = None,
    ) -> GraphExecutionResult:
        self.graph.validate()
        transitions: list[TransitionRecord] = []
        current = self.graph.entry_node
        last_reason = "completed"

        for step in range(1, self.max_total_steps + 1):
            if current == DONE_SENTINEL:
                return self._build_result(
                    ctx,
                    completed=True,
                    final_reason=last_reason,
                    final_node=DONE_SENTINEL,
                    transitions=transitions,
                )
            if current == ABORT_SENTINEL:
                self._safe_stop(ctx, last_reason)
                return self._build_result(
                    ctx,
                    completed=False,
                    final_reason=last_reason,
                    final_node=ABORT_SENTINEL,
                    transitions=transitions,
                )

            node = self.graph.nodes[current]
            visits = ctx.visit_counts.get(current, 0) + 1
            if visits > node.max_visits:
                abort_reason = f"max_visits_exceeded:{current}"
                ctx.edges_taken.append("max_visits_exceeded")
                transitions.append(
                    TransitionRecord(
                        step=step,
                        node=current,
                        kind=node.kind,
                        tool=node.tool,
                        precondition_ok=True,
                        precondition_reason="OK",
                        receipt_status=None,
                        receipt_reason="",
                        verdict="ABORT",
                        verdict_reason=abort_reason,
                        edge_label="max_visits_exceeded",
                        next_node=ABORT_SENTINEL,
                    )
                )
                self._safe_stop(ctx, abort_reason)
                return self._build_result(
                    ctx,
                    completed=False,
                    final_reason=abort_reason,
                    final_node=ABORT_SENTINEL,
                    transitions=transitions,
                )
            ctx.visit_counts[current] = visits

            if node_hook is not None:
                node_hook(current, ctx)

            # Semantic precondition gate: strictly prevents invoking the MCP tool when unmet.
            if node.precondition is not None:
                pre_ok, pre_reason = node.precondition(ctx)
                if not pre_ok:
                    edge = self._match_edge(
                        node,
                        reason=pre_reason,
                        precondition_failed=True,
                    )
                    if edge is not None:
                        label = edge.label or f"precond_to_{edge.target_node}"
                        ctx.edges_taken.append(label)
                        transitions.append(
                            TransitionRecord(
                                step=step,
                                node=current,
                                kind=node.kind,
                                tool=node.tool,
                                precondition_ok=False,
                                precondition_reason=pre_reason,
                                receipt_status=None,
                                receipt_reason="",
                                verdict=None,
                                verdict_reason="",
                                edge_label=label,
                                next_node=edge.target_node,
                            )
                        )
                        last_reason = pre_reason
                        current = edge.target_node
                        continue

                    abort_reason = f"precondition_failed:{current}:{pre_reason}"
                    ctx.edges_taken.append("precondition_abort")
                    transitions.append(
                        TransitionRecord(
                            step=step,
                            node=current,
                            kind=node.kind,
                            tool=node.tool,
                            precondition_ok=False,
                            precondition_reason=pre_reason,
                            receipt_status=None,
                            receipt_reason="",
                            verdict="ABORT",
                            verdict_reason=abort_reason,
                            edge_label="precondition_abort",
                            next_node=ABORT_SENTINEL,
                        )
                    )
                    self._safe_stop(ctx, abort_reason)
                    return self._build_result(
                        ctx,
                        completed=False,
                        final_reason=abort_reason,
                        final_node=ABORT_SENTINEL,
                        transitions=transitions,
                    )

            if node.kind == "mcp_tool":
                assert node.tool is not None
                args = node.args_builder(ctx) if node.args_builder is not None else {}
                idem_key = node.key_builder(ctx) if node.key_builder is not None else ctx.next_key(current)
                req = SkillRequest.from_dict(
                    {
                        "tool": node.tool,
                        "idempotency_key": idem_key,
                        "expected_state_version": ctx.current_state_version(),
                        "args": args,
                    }
                )
                receipt = ctx.server.submit_serial(req)
                ctx.last_receipt = receipt
                if receipt.status == "UNKNOWN_STATE":
                    ctx.unknown_state_hits += 1

                if receipt.status == "OK":
                    if node.on_success_hook is not None:
                        node.on_success_hook(ctx, receipt, None)
                    last_reason = (
                        ctx.last_decision.reason
                        if (node.is_terminal and ctx.last_decision is not None)
                        else receipt.reason
                    )
                    next_node = DONE_SENTINEL if node.is_terminal else node.on_success
                    transitions.append(
                        TransitionRecord(
                            step=step,
                            node=current,
                            kind=node.kind,
                            tool=node.tool,
                            precondition_ok=True,
                            precondition_reason="OK",
                            receipt_status=receipt.status,
                            receipt_reason=receipt.reason,
                            verdict=None,
                            verdict_reason="",
                            edge_label="ok",
                            next_node=next_node,
                        )
                    )
                    current = next_node
                    if next_node == DONE_SENTINEL:
                        return self._build_result(
                            ctx,
                            completed=True,
                            final_reason=last_reason,
                            final_node=DONE_SENTINEL,
                            transitions=transitions,
                        )
                    continue

                # Non-OK receipt: route through TemporalVerifier budgets before matching rollback edges.
                obs_frames = [ctx.last_observation()] if ctx.last_observation() is not None else []
                dec = ctx.verifier.evaluate_window(
                    obs_frames,
                    phase=node.phase or "move_to",
                    receipt_status=receipt.status,
                    receipt_reason=receipt.reason,
                )
                ctx.last_decision = dec
                combined_reason = f"{receipt.reason}|{dec.reason}"
                edge = self._match_edge(
                    node,
                    status=receipt.status,
                    reason=combined_reason,
                    verdict=dec.verdict,
                    only_abort=(dec.verdict == "ABORT"),
                )
                if edge is not None:
                    label = edge.label or f"rollback_to_{edge.target_node}"
                    ctx.edges_taken.append(label)
                    last_reason = dec.reason if edge.target_node == ABORT_SENTINEL else receipt.reason
                    transitions.append(
                        TransitionRecord(
                            step=step,
                            node=current,
                            kind=node.kind,
                            tool=node.tool,
                            precondition_ok=True,
                            precondition_reason="OK",
                            receipt_status=receipt.status,
                            receipt_reason=receipt.reason,
                            verdict=dec.verdict,
                            verdict_reason=dec.reason,
                            edge_label=label,
                            next_node=edge.target_node,
                        )
                    )
                    current = edge.target_node
                    continue

                abort_reason = dec.reason if dec.verdict == "ABORT" else receipt.reason
                ctx.edges_taken.append("unhandled_abort")
                transitions.append(
                    TransitionRecord(
                        step=step,
                        node=current,
                        kind=node.kind,
                        tool=node.tool,
                        precondition_ok=True,
                        precondition_reason="OK",
                        receipt_status=receipt.status,
                        receipt_reason=receipt.reason,
                        verdict=dec.verdict,
                        verdict_reason=dec.reason,
                        edge_label="unhandled_abort",
                        next_node=ABORT_SENTINEL,
                    )
                )
                self._safe_stop(ctx, abort_reason)
                return self._build_result(
                    ctx,
                    completed=False,
                    final_reason=abort_reason,
                    final_node=ABORT_SENTINEL,
                    transitions=transitions,
                )

            # capture_window node: collect non-privileged sliding window and verify independently.
            ctx.verifier.clear_window()
            last_obs_rec: SkillReceipt | None = None
            for idx in range(ctx.verifier.config.window_size):
                rec = ctx.server.submit_serial(
                    SkillRequest.from_dict(
                        {
                            "tool": "get_observation",
                            "idempotency_key": ctx.next_key(f"{current}-obs-{idx}"),
                            "expected_state_version": ctx.current_state_version(),
                            "args": {},
                        }
                    )
                )
                last_obs_rec = rec
                if rec.evidence.get("observation") is not None and ctx.server.last_observation is not None:
                    ctx.verifier.push_observation(ctx.server.last_observation)

            assert node.phase is not None
            expected_target = (
                node.expected_target_builder(ctx) if node.expected_target_builder is not None else None
            )
            dec = ctx.verifier.evaluate_window(phase=node.phase, expected_target=expected_target)
            ctx.last_decision = dec
            ctx.last_receipt = last_obs_rec

            if dec.verdict == "CONTINUE":
                if node.on_success_hook is not None:
                    node.on_success_hook(ctx, last_obs_rec, dec)
                last_reason = dec.reason
                next_node = DONE_SENTINEL if node.is_terminal else node.on_success
                transitions.append(
                    TransitionRecord(
                        step=step,
                        node=current,
                        kind=node.kind,
                        tool=None,
                        precondition_ok=True,
                        precondition_reason="OK",
                        receipt_status=last_obs_rec.status if last_obs_rec else None,
                        receipt_reason=last_obs_rec.reason if last_obs_rec else "",
                        verdict=dec.verdict,
                        verdict_reason=dec.reason,
                        edge_label="continue",
                        next_node=next_node,
                    )
                )
                current = next_node
                if next_node == DONE_SENTINEL:
                    return self._build_result(
                        ctx,
                        completed=True,
                        final_reason=last_reason,
                        final_node=DONE_SENTINEL,
                        transitions=transitions,
                    )
                continue

            edge = self._match_edge(
                node,
                status=last_obs_rec.status if last_obs_rec else None,
                reason=dec.reason,
                verdict=dec.verdict,
                only_abort=(dec.verdict == "ABORT"),
            )
            if edge is not None:
                label = edge.label or f"rollback_to_{edge.target_node}"
                ctx.edges_taken.append(label)
                last_reason = dec.reason
                transitions.append(
                    TransitionRecord(
                        step=step,
                        node=current,
                        kind=node.kind,
                        tool=None,
                        precondition_ok=True,
                        precondition_reason="OK",
                        receipt_status=last_obs_rec.status if last_obs_rec else None,
                        receipt_reason=last_obs_rec.reason if last_obs_rec else "",
                        verdict=dec.verdict,
                        verdict_reason=dec.reason,
                        edge_label=label,
                        next_node=edge.target_node,
                    )
                )
                current = edge.target_node
                continue

            abort_reason = dec.reason
            ctx.edges_taken.append("unhandled_abort")
            transitions.append(
                TransitionRecord(
                    step=step,
                    node=current,
                    kind=node.kind,
                    tool=None,
                    precondition_ok=True,
                    precondition_reason="OK",
                    receipt_status=last_obs_rec.status if last_obs_rec else None,
                    receipt_reason=last_obs_rec.reason if last_obs_rec else "",
                    verdict=dec.verdict,
                    verdict_reason=dec.reason,
                    edge_label="unhandled_abort",
                    next_node=ABORT_SENTINEL,
                )
            )
            self._safe_stop(ctx, abort_reason)
            return self._build_result(
                ctx,
                completed=False,
                final_reason=abort_reason,
                final_node=ABORT_SENTINEL,
                transitions=transitions,
            )

        abort_reason = f"max_total_steps_exceeded:{self.max_total_steps}"
        ctx.edges_taken.append("max_total_steps_exceeded")
        self._safe_stop(ctx, abort_reason)
        return self._build_result(
            ctx,
            completed=False,
            final_reason=abort_reason,
            final_node=ABORT_SENTINEL,
            transitions=transitions,
        )


def _has_cube_pose(ctx: GraphContext) -> tuple[bool, str]:
    if ctx.cube_est is None:
        return False, "cube_pose_missing"
    return True, "OK"


def _store_cube_pose(ctx: GraphContext, _rec: SkillReceipt | None, _dec: VerifierDecision | None) -> None:
    obs = ctx.last_observation()
    if obs is not None and obs.obj_pos_est is not None:
        ctx.cube_est = obs.obj_pos_est


def build_pick_place_policy_graph(
    *,
    init_hover_pos: Vec3 = (0.32, -0.08, DEFAULT_HOVER_Z_M),
) -> PolicyGraph:
    """Build the validated declarative pick-and-place Policy Graph with rollback edges."""
    abort_edges: tuple[RollbackEdge, ...] = (
        RollbackEdge(
            match_reasons=("estop",),
            match_verdicts=("ABORT",),
            target_node=ABORT_SENTINEL,
            label="estop_abort",
        ),
        RollbackEdge(
            match_reasons=("WORKSPACE", "KEEPOUT"),
            match_verdicts=("ABORT",),
            target_node=ABORT_SENTINEL,
            label="workspace_abort",
        ),
        RollbackEdge(
            match_verdicts=("ABORT",),
            target_node=ABORT_SENTINEL,
            label="safety_abort",
        ),
    )

    loc_drift_edge = RollbackEdge(
        match_statuses=("REJECTED_PRECONDITION",),
        match_reasons=("LOCALIZATION_DIVERGED",),
        target_node="recover_relocalize",
        label="loc_drift_relocalize",
    )
    stale_receipt_edge = RollbackEdge(
        match_statuses=("REJECTED_PRECONDITION",),
        match_reasons=("FRAME_STALE", "FRAME_STAMP_MISSING", "FRAME_STAMP_FUTURE"),
        target_node="scan_cube",
        label="stale_frame_rescan",
    )
    unknown_edge = RollbackEdge(
        match_statuses=("UNKNOWN_STATE",),
        target_node="resolve_unknown",
        label="unknown_state_reobserve",
    )
    missing_cube_edge = RollbackEdge(
        match_precondition_failed=True,
        match_reasons=("cube_pose_missing",),
        target_node="scan_cube",
        label="missing_cube_rescan",
    )

    nodes: dict[str, PolicyNode] = {
        "init_hover": PolicyNode(
            name="init_hover",
            kind="mcp_tool",
            tool="move_to",
            args_builder=lambda _ctx: {
                "target": list(init_hover_pos),
                "max_speed_mps": 0.30,
            },
            phase="move_to",
            on_success="scan_cube",
            rollback_edges=(loc_drift_edge, stale_receipt_edge, *abort_edges),
            max_visits=2,
        ),
        "recover_relocalize": PolicyNode(
            name="recover_relocalize",
            kind="mcp_tool",
            tool="recover_relocalize",
            args_builder=lambda _ctx: {},
            phase="relocalize",
            on_success="scan_cube",
            rollback_edges=abort_edges,
            max_visits=3,
        ),
        "scan_cube": PolicyNode(
            name="scan_cube",
            kind="capture_window",
            phase="relocalize",
            on_success="hover_pick",
            on_success_hook=_store_cube_pose,
            rollback_edges=(
                RollbackEdge(
                    match_verdicts=("RETRY",),
                    match_reasons=("FRAME_STALE", "FRAME_STAMP_MISSING", "FRAME_STAMP_FUTURE"),
                    target_node="scan_cube",
                    label="stale_frame_retry",
                ),
                RollbackEdge(
                    match_verdicts=("RETRY",),
                    target_node="scan_cube",
                    label="scan_retry",
                ),
                RollbackEdge(
                    match_verdicts=("RECOVER",),
                    match_reasons=("LOCALIZATION_DIVERGED",),
                    target_node="recover_relocalize",
                    label="loc_drift_relocalize",
                ),
                *abort_edges,
            ),
            max_visits=5,
        ),
        "hover_pick": PolicyNode(
            name="hover_pick",
            kind="mcp_tool",
            tool="move_to",
            precondition=_has_cube_pose,
            args_builder=lambda ctx: {
                "target": [ctx.cube_est[0], ctx.cube_est[1], ctx.hover_z_m],  # type: ignore[index]
                "max_speed_mps": 0.30,
            },
            phase="move_to",
            on_success="descend_pick",
            rollback_edges=(missing_cube_edge, loc_drift_edge, *abort_edges),
            max_visits=3,
        ),
        "descend_pick": PolicyNode(
            name="descend_pick",
            kind="mcp_tool",
            tool="move_to",
            precondition=_has_cube_pose,
            args_builder=lambda ctx: {
                "target": [ctx.cube_est[0], ctx.cube_est[1], ctx.grasp_z_m],  # type: ignore[index]
                "max_speed_mps": 0.25,
            },
            phase="move_to",
            on_success="grasp",
            rollback_edges=(missing_cube_edge, loc_drift_edge, *abort_edges),
            max_visits=3,
        ),
        "grasp": PolicyNode(
            name="grasp",
            kind="mcp_tool",
            tool="grasp",
            precondition=_has_cube_pose,
            args_builder=lambda _ctx: {"close_force_n": 10.0, "lift_dz_m": 0.12},
            phase="grasp",
            on_success="verify_grasp",
            rollback_edges=(missing_cube_edge, unknown_edge, loc_drift_edge, *abort_edges),
            max_visits=3,
        ),
        "resolve_unknown": PolicyNode(
            name="resolve_unknown",
            kind="mcp_tool",
            tool="resolve_unknown_state",
            args_builder=lambda _ctx: {},
            phase="grasp",
            on_success="lift_post_unknown",
            rollback_edges=(
                RollbackEdge(
                    match_statuses=("REJECTED_PRECONDITION",),
                    match_reasons=("FRAME_STALE", "FRAME_STAMP_MISSING", "FRAME_STAMP_FUTURE"),
                    target_node="resolve_unknown",
                    label="resolve_unknown_retry",
                ),
                *abort_edges,
            ),
            max_visits=3,
        ),
        "lift_post_unknown": PolicyNode(
            name="lift_post_unknown",
            kind="mcp_tool",
            tool="retract_safe",
            args_builder=lambda _ctx: {"safe_z_m": 0.16},
            phase="retract_safe",
            on_success="verify_grasp",
            rollback_edges=abort_edges,
            max_visits=2,
        ),
        "verify_grasp": PolicyNode(
            name="verify_grasp",
            kind="capture_window",
            phase="grasp",
            on_success="transfer",
            rollback_edges=(
                RollbackEdge(
                    match_verdicts=("RECOVER",),
                    match_reasons=("GRASP_SLIP",),
                    target_node="reopen_after_slip",
                    label="grasp_slip_reopen",
                ),
                RollbackEdge(
                    match_verdicts=("RETRY",),
                    match_reasons=("FRAME_STALE", "FRAME_STAMP_MISSING", "FRAME_STAMP_FUTURE"),
                    target_node="verify_grasp",
                    label="stale_frame_retry",
                ),
                RollbackEdge(
                    match_verdicts=("RECOVER",),
                    match_reasons=("LOCALIZATION_DIVERGED",),
                    target_node="recover_relocalize",
                    label="loc_drift_relocalize",
                ),
                *abort_edges,
            ),
            max_visits=4,
        ),
        "reopen_after_slip": PolicyNode(
            name="reopen_after_slip",
            kind="mcp_tool",
            tool="place",
            args_builder=lambda _ctx: {},
            phase="place",
            on_success="scan_cube",
            rollback_edges=abort_edges,
            max_visits=3,
        ),
        "transfer": PolicyNode(
            name="transfer",
            kind="mcp_tool",
            tool="move_to",
            args_builder=lambda ctx: {
                "target": list(
                    ctx.data.get(
                        "transfer_target",
                        (ctx.bin_target[0], ctx.bin_target[1], ctx.hover_z_m),
                    )
                ),
                "max_speed_mps": ctx.transfer_speed_mps,
            },
            phase="move_to",
            on_success="place",
            rollback_edges=(loc_drift_edge, *abort_edges),
            max_visits=2,
        ),
        "place": PolicyNode(
            name="place",
            kind="mcp_tool",
            tool="place",
            args_builder=lambda ctx: {"target": list(ctx.bin_target)},
            phase="place",
            on_success="verify_place",
            rollback_edges=(unknown_edge, *abort_edges),
            max_visits=2,
        ),
        "verify_place": PolicyNode(
            name="verify_place",
            kind="capture_window",
            phase="place",
            expected_target_builder=lambda ctx: ctx.bin_target,
            on_success="retract_safe",
            rollback_edges=(
                RollbackEdge(
                    match_verdicts=("RETRY",),
                    target_node="verify_place",
                    label="verify_place_retry",
                ),
                *abort_edges,
            ),
            max_visits=3,
        ),
        "retract_safe": PolicyNode(
            name="retract_safe",
            kind="mcp_tool",
            tool="retract_safe",
            args_builder=lambda ctx: {"safe_z_m": ctx.safe_z_m},
            phase="retract_safe",
            on_success=DONE_SENTINEL,
            is_terminal=True,
            rollback_edges=abort_edges,
            max_visits=2,
        ),
    }

    graph = PolicyGraph(entry_node="init_hover", nodes=nodes)
    graph.validate()
    return graph
