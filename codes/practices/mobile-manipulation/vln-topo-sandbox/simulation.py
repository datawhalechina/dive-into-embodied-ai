"""Deterministic indoor topological scenarios and closed-loop simulation runner.

Ground-truth environment state (including unvisited nodes, goal flags, and
hidden future barricades) is strictly separated from the robot's incremental
SemanticTopoMap so the planner never accesses oracle information.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from planner import (
    AntiLoopVerifier,
    GuardDecision,
    PlannerConfig,
    select_best_candidate,
)
from topo_map import SemanticTopoMap, TopoEdge, TopoNode, build_map_from_edges


@dataclass(frozen=True)
class EnvNode:
    """Ground-truth indoor topological node."""

    node_id: str
    x: float
    y: float
    room: str
    description: str
    semantic_score: float
    is_goal: bool = False
    unknown_hint: float = 0.0


@dataclass(frozen=True)
class EnvEdge:
    """Ground-truth indoor corridor/doorway edge."""

    u: str
    v: str
    length_m: float
    initial_blocked: bool = False
    blocked_reason: str = ""


@dataclass(frozen=True)
class DynamicEdgeEvent:
    """Edge block/unblock observed when the robot visits trigger_node."""

    trigger_node: str
    u: str
    v: str
    blocked: bool
    reason: str
    trigger_on_visit: int = 1


@dataclass(frozen=True)
class ScenarioSpec:
    """Complete deterministic indoor topological VLN scenario."""

    name: str
    goal_instruction: str
    description: str
    start_node: str
    goal_nodes: Tuple[str, ...]
    nodes: Tuple[EnvNode, ...]
    edges: Tuple[EnvEdge, ...]
    dynamic_events: Tuple[DynamicEdgeEvent, ...] = ()
    default_max_steps: int = 24
    expected_reachable: bool = True

    def post_event_shortest_path_length(self) -> Optional[float]:
        """Compute ground-truth shortest path length l_i after permanent events.

        Returns None when no goal node is reachable in the post-event graph.
        """
        if not self.goal_nodes:
            return None
        node_objs = [
            TopoNode(
                node_id=n.node_id,
                x=n.x,
                y=n.y,
                room=n.room,
                description=n.description,
                semantic_score=n.semantic_score,
                unknown_hint=n.unknown_hint,
            )
            for n in self.nodes
        ]
        edge_map: Dict[Tuple[str, str], TopoEdge] = {}
        for e in self.edges:
            key = (e.u, e.v) if e.u <= e.v else (e.v, e.u)
            edge_map[key] = TopoEdge(
                u=key[0],
                v=key[1],
                length_m=e.length_m,
                blocked=e.initial_blocked,
                blocked_reason=e.blocked_reason,
            )
        for ev in self.dynamic_events:
            key = (ev.u, ev.v) if ev.u <= ev.v else (ev.v, ev.u)
            prev = edge_map[key]
            edge_map[key] = TopoEdge(
                u=prev.u,
                v=prev.v,
                length_m=prev.length_m,
                blocked=ev.blocked,
                blocked_reason=ev.reason if ev.blocked else "",
            )
        gt_map = build_map_from_edges(node_objs, edge_map.values())
        best: Optional[float] = None
        for g in self.goal_nodes:
            d = gt_map.geodesic_distance(self.start_node, g)
            if d is not None and (best is None or d < best):
                best = d
        return best


def get_scenarios() -> Dict[str, ScenarioSpec]:
    """Return the five deterministic indoor topological benchmark scenarios."""
    nominal = ScenarioSpec(
        name="nominal",
        goal_instruction="Navigate to the red mug on the kitchen counter",
        description="Multi-room apartment with clear semantic gradient and no blocked corridors.",
        start_node="foyer",
        goal_nodes=("kitchen",),
        nodes=(
            EnvNode("foyer", 0.0, 0.0, "foyer", "Apartment entrance", 0.10, unknown_hint=0.2),
            EnvNode("living", 2.5, 0.0, "living", "Living room sofa", 0.45, unknown_hint=0.3),
            EnvNode("study", 2.5, -2.5, "study", "Desk and bookshelf", 0.25, unknown_hint=0.0),
            EnvNode("hallway", 5.0, 0.0, "hallway", "Main hallway toward kitchen", 0.68, unknown_hint=0.2),
            EnvNode("dining", 5.0, 2.5, "dining", "Dining table side room", 0.55, unknown_hint=0.1),
            EnvNode("kitchen", 7.5, 0.0, "kitchen", "Kitchen counter with red mug", 0.94, is_goal=True, unknown_hint=0.0),
        ),
        edges=(
            EnvEdge("foyer", "living", 2.5),
            EnvEdge("living", "study", 2.5),
            EnvEdge("living", "hallway", 2.5),
            EnvEdge("living", "dining", 3.5),
            EnvEdge("hallway", "kitchen", 2.5),
            EnvEdge("dining", "kitchen", 3.5),
        ),
        default_max_steps=20,
        expected_reachable=True,
    )

    blocked_corridor_bypass = ScenarioSpec(
        name="blocked_corridor_bypass",
        goal_instruction="Reach the lab supply shelf behind the main corridor",
        description="Short main corridor becomes blocked on arrival at corridor_gate; Dijkstra replans via north bypass.",
        start_node="foyer",
        goal_nodes=("lab_goal",),
        nodes=(
            EnvNode("foyer", 0.0, 0.0, "foyer", "Building lobby", 0.10, unknown_hint=0.2),
            EnvNode("junction", 2.0, 0.0, "junction", "Central corridor fork", 0.35, unknown_hint=0.4),
            EnvNode("corridor_gate", 4.0, 0.0, "corridor", "Direct door to lab", 0.85, unknown_hint=0.1),
            EnvNode("north_hall", 2.0, 3.0, "north_hall", "Bypass north hallway", 0.30, unknown_hint=0.2),
            EnvNode("pantry", 5.0, 3.0, "pantry", "Side pantry corridor", 0.42, unknown_hint=0.1),
            EnvNode("lab_goal", 6.0, 0.0, "lab", "Lab supply shelf target", 0.95, is_goal=True, unknown_hint=0.0),
        ),
        edges=(
            EnvEdge("foyer", "junction", 2.0),
            EnvEdge("junction", "corridor_gate", 2.0),
            EnvEdge("corridor_gate", "lab_goal", 2.0),
            EnvEdge("junction", "north_hall", 3.0),
            EnvEdge("north_hall", "pantry", 3.0),
            EnvEdge("pantry", "lab_goal", 3.0),
        ),
        dynamic_events=(
            DynamicEdgeEvent(
                trigger_node="corridor_gate",
                u="corridor_gate",
                v="lab_goal",
                blocked=True,
                reason="barrier_closed",
                trigger_on_visit=1,
            ),
        ),
        default_max_steps=20,
        expected_reachable=True,
    )

    blocked_no_bypass = ScenarioSpec(
        name="blocked_no_bypass",
        goal_instruction="Enter the server room to inspect the green beacon",
        description="Only doorway into server_goal closes dynamically; no bypass exists so guard stops honestly.",
        start_node="foyer",
        goal_nodes=("server_goal",),
        nodes=(
            EnvNode("foyer", 0.0, 0.0, "foyer", "Entrance", 0.12, unknown_hint=0.1),
            EnvNode("lobby", 2.0, 0.0, "lobby", "Central lobby", 0.45, unknown_hint=0.3),
            EnvNode("wing_a", 2.0, -2.5, "wing_a", "Dead-end storage alcove", 0.22, unknown_hint=0.0),
            EnvNode("main_door", 5.0, 0.0, "airlock", "Fire door before server room", 0.88, unknown_hint=0.1),
            EnvNode("server_goal", 7.5, 0.0, "server_room", "Locked server room target", 0.96, is_goal=True, unknown_hint=0.0),
        ),
        edges=(
            EnvEdge("foyer", "lobby", 2.0),
            EnvEdge("lobby", "wing_a", 2.5),
            EnvEdge("lobby", "main_door", 3.0),
            EnvEdge("main_door", "server_goal", 2.5),
        ),
        dynamic_events=(
            DynamicEdgeEvent(
                trigger_node="main_door",
                u="main_door",
                v="server_goal",
                blocked=True,
                reason="fire_door_closed",
                trigger_on_visit=1,
            ),
        ),
        default_max_steps=18,
        expected_reachable=False,
    )

    semantic_trap_antiloop = ScenarioSpec(
        name="semantic_trap_antiloop",
        goal_instruction="Find the red toolbox hidden past the plain east corridor",
        description="Two adjacent high-V_sem distractor rooms lure planners into a ping-pong loop before the true low-V_sem corridor.",
        start_node="junction",
        goal_nodes=("workshop_goal",),
        nodes=(
            EnvNode("junction", 0.0, 0.0, "junction", "Main fork", 0.10, unknown_hint=0.3),
            EnvNode("trap_a", -2.0, 0.0, "lounge", "Red cushion false cue A", 0.95, unknown_hint=0.0),
            EnvNode("trap_b", -4.0, 0.0, "reading", "Red poster false cue B", 0.90, unknown_hint=0.0),
            EnvNode("corridor_east", 3.0, 0.0, "corridor", "Unassuming plain hallway", 0.15, unknown_hint=0.0),
            EnvNode("workshop_goal", 6.0, 0.0, "workshop", "Workshop with red toolbox", 0.92, is_goal=True, unknown_hint=0.0),
        ),
        edges=(
            EnvEdge("junction", "trap_a", 2.0),
            EnvEdge("trap_a", "trap_b", 2.0),
            EnvEdge("junction", "corridor_east", 3.0),
            EnvEdge("corridor_east", "workshop_goal", 3.0),
        ),
        default_max_steps=20,
        expected_reachable=True,
    )

    dead_end_and_cycle_guard = ScenarioSpec(
        name="dead_end_and_cycle_guard",
        goal_instruction="Locate the missing blue keycard inside the closed wing",
        description="3-node high-V_sem loop plus dead-end storage with no goal present; tests period-3 cycle detection and honest stopping.",
        start_node="start_hall",
        goal_nodes=(),
        nodes=(
            EnvNode("start_hall", 0.0, 0.0, "hall", "Wing entry", 0.10, unknown_hint=0.1),
            EnvNode("atrium", 2.0, 0.0, "atrium", "Small atrium", 0.25, unknown_hint=0.2),
            EnvNode("loop_a", 4.0, 0.0, "office_a", "False blue folder A", 0.95, unknown_hint=0.0),
            EnvNode("loop_b", 5.5, 1.5, "office_b", "False blue screen B", 0.93, unknown_hint=0.0),
            EnvNode("loop_c", 5.5, -1.5, "office_c", "False blue sign C", 0.91, unknown_hint=0.0),
            EnvNode("storage", 8.5, 1.5, "storage", "Empty dead-end closet", 0.25, unknown_hint=0.0),
        ),
        edges=(
            EnvEdge("start_hall", "atrium", 2.0),
            EnvEdge("atrium", "loop_a", 2.0),
            EnvEdge("loop_a", "loop_b", 2.0),
            EnvEdge("loop_b", "loop_c", 2.0),
            EnvEdge("loop_c", "loop_a", 2.0),
            EnvEdge("loop_b", "storage", 3.5),
        ),
        default_max_steps=20,
        expected_reachable=False,
    )

    return {
        s.name: s
        for s in (
            nominal,
            blocked_corridor_bypass,
            blocked_no_bypass,
            semantic_trap_antiloop,
            dead_end_and_cycle_guard,
        )
    }


@dataclass(frozen=True)
class EpisodeResult:
    """Structured metrics and optional audit trail for a single simulation episode."""

    scenario: str
    strategy: str
    success: bool
    claimed_done: bool
    honest_stop: bool
    stop_reason: str
    optimal_length_m: Optional[float]
    path_length_m: float
    spl: float
    moves: int
    replans: int
    cycles_detected: int
    visit_caps_triggered: int
    quarantined_nodes: Tuple[str, ...]
    blocked_edges_observed: int
    trajectory: Tuple[str, ...]
    guard_events: Tuple[Dict[str, object], ...]
    map_summary: Dict[str, object]

    def to_dict(self, *, include_trajectory: bool = True) -> Dict[str, object]:
        payload: Dict[str, object] = {
            "scenario": self.scenario,
            "strategy": self.strategy,
            "success": self.success,
            "claimed_done": self.claimed_done,
            "honest_stop": self.honest_stop,
            "stop_reason": self.stop_reason,
            "optimal_length_m": None if self.optimal_length_m is None else round(self.optimal_length_m, 4),
            "path_length_m": round(self.path_length_m, 4),
            "spl": round(self.spl, 4),
            "moves": self.moves,
            "replans": self.replans,
            "cycles_detected": self.cycles_detected,
            "visit_caps_triggered": self.visit_caps_triggered,
            "quarantined_nodes": list(self.quarantined_nodes),
            "blocked_edges_observed": self.blocked_edges_observed,
            "map_summary": self.map_summary,
        }
        if include_trajectory:
            payload["trajectory"] = list(self.trajectory)
            payload["guard_events"] = list(self.guard_events)
        return payload


def _reveal_from_node(
    env: ScenarioSpec,
    tmap: SemanticTopoMap,
    node_id: str,
    edge_state: Dict[Tuple[str, str], Tuple[bool, str]],
    edge_len: Dict[Tuple[str, str], float],
    adj: Dict[str, List[str]],
    nodes_by_id: Dict[str, EnvNode],
    *,
    step: int,
) -> Tuple[int, bool]:
    """Reveal node_id, its incident edges, and 1-hop neighbors into tmap.

    Returns (new_nodes_discovered, block_state_changed_on_known_edge).
    """
    n_obj = nodes_by_id[node_id]
    new_nodes = 1 if tmap.observe_node(
        n_obj.node_id,
        x=n_obj.x,
        y=n_obj.y,
        room=n_obj.room,
        description=n_obj.description,
        semantic_score=n_obj.semantic_score,
        unknown_hint=n_obj.unknown_hint,
    ) else 0

    block_changed = False
    for nbr in adj[node_id]:
        nb = nodes_by_id[nbr]
        if tmap.observe_node(
            nb.node_id,
            x=nb.x,
            y=nb.y,
            room=nb.room,
            description=nb.description,
            semantic_score=nb.semantic_score,
            unknown_hint=nb.unknown_hint,
        ):
            new_nodes += 1
        key = (node_id, nbr) if node_id <= nbr else (nbr, node_id)
        blocked, reason = edge_state[key]
        _, changed = tmap.observe_edge(
            key[0],
            key[1],
            edge_len[key],
            blocked=blocked,
            blocked_reason=reason,
            step=step,
        )
        if changed:
            block_changed = True
    return new_nodes, block_changed


def run_episode(
    env: ScenarioSpec,
    cfg: PlannerConfig,
    *,
    trace_path: Optional[str] = None,
) -> EpisodeResult:
    """Run one fully deterministic closed-loop topological VLN episode."""
    nodes_by_id = {n.node_id: n for n in env.nodes}
    edge_state: Dict[Tuple[str, str], Tuple[bool, str]] = {}
    edge_len: Dict[Tuple[str, str], float] = {}
    adj: Dict[str, List[str]] = {n.node_id: [] for n in env.nodes}
    for e in env.edges:
        key = (e.u, e.v) if e.u <= e.v else (e.v, e.u)
        edge_state[key] = (e.initial_blocked, e.blocked_reason)
        edge_len[key] = e.length_m
        adj[e.u].append(e.v)
        adj[e.v].append(e.u)
    for nid in adj:
        adj[nid].sort()

    events_by_trigger: Dict[Tuple[str, int], List[DynamicEdgeEvent]] = {}
    for ev in env.dynamic_events:
        events_by_trigger.setdefault((ev.trigger_node, ev.trigger_on_visit), []).append(ev)

    tmap = SemanticTopoMap()
    verifier = AntiLoopVerifier(
        cycle_min_period=cfg.cycle_min_period,
        cycle_max_period=cfg.cycle_max_period,
        max_node_visits=cfg.max_node_visits,
    )

    current = env.start_node
    trajectory: List[str] = [current]
    path_length_m = 0.0
    moves = 0
    replans = 0
    cycles_detected = 0
    visit_caps_triggered = 0
    quarantined_set: List[str] = []
    guard_events: List[Dict[str, object]] = []
    trace_rows: List[Dict[str, object]] = []

    def _apply_arrival(node_id: str, step: int) -> Tuple[bool, bool]:
        # Observe arrival locally first, then trigger sensor-visible dynamic events.
        # Record visit count before event lookup.
        temp_visits = tmap.get_node(node_id).visit_count + 1 if tmap.has_node(node_id) else 1
        for ev in events_by_trigger.get((node_id, temp_visits), ()):
            ekey = (ev.u, ev.v) if ev.u <= ev.v else (ev.v, ev.u)
            edge_state[ekey] = (ev.blocked, ev.reason if ev.blocked else "")
        _, block_changed = _reveal_from_node(
            env, tmap, node_id, edge_state, edge_len, adj, nodes_by_id, step=step
        )
        is_goal = nodes_by_id[node_id].is_goal
        tmap.mark_visited(node_id, is_goal=is_goal)
        return is_goal, block_changed

    def _quarantine(node_id: str, reason_event: GuardDecision, step: int) -> None:
        if not tmap.get_node(node_id).quarantined:
            tmap.set_quarantined(node_id, True)
            quarantined_set.append(node_id)
            ev_dict = reason_event.to_dict()
            ev_dict["step"] = step
            ev_dict["quarantined_node"] = node_id
            guard_events.append(ev_dict)

    is_goal, _ = _apply_arrival(current, step=0)
    trace_rows.append(
        {
            "step": 0,
            "node": current,
            "action": "start_observe",
            "path_length_m": 0.0,
            "target": None,
            "utility": None,
            "guard_status": "OK",
            "known_nodes": len(tmap.nodes),
            "blocked_edges": tmap.count_blocked_edges(),
        }
    )

    success = False
    claimed_done = False
    honest_stop = False
    stop_reason = "STEP_BUDGET_EXHAUSTED"
    active_target: Optional[str] = None
    active_path: List[str] = []
    had_guard_quarantine = False

    if is_goal:
        success = True
        claimed_done = True
        stop_reason = "GOAL_REACHED"
    else:
        while moves < cfg.max_steps:
            # Always verify guard status before continuing (only enforces quarantine/stop when enable_guard=True).
            motion_decision = verifier.check_motion(trajectory, tmap, current)
            if motion_decision.status != "OK":
                if motion_decision.status == "CYCLE_DETECTED":
                    all_already_quarantined = cfg.enable_guard and all(
                        tmap.get_node(nid).quarantined for nid in motion_decision.cycle_nodes
                    )
                    if not all_already_quarantined:
                        cycles_detected += 1
                        if cfg.enable_guard:
                            had_guard_quarantine = True
                            for nid in motion_decision.cycle_nodes:
                                _quarantine(nid, motion_decision, step=moves)
                            active_target = None
                            active_path = []
                            replans += 1
                elif motion_decision.status == "VISIT_CAP_EXCEEDED":
                    already_quarantined = cfg.enable_guard and tmap.get_node(current).quarantined
                    if not already_quarantined:
                        visit_caps_triggered += 1
                        if cfg.enable_guard:
                            had_guard_quarantine = True
                            _quarantine(current, motion_decision, step=moves)
                            active_target = None
                            active_path = []
                            replans += 1

            if cfg.enable_guard:
                exhausted = verifier.check_exhaustion(
                    tmap, current, had_guard_quarantine=had_guard_quarantine
                )
                if exhausted is not None:
                    ev_dict = exhausted.to_dict()
                    ev_dict["step"] = moves
                    guard_events.append(ev_dict)
                    stop_reason = exhausted.status
                    honest_stop = True
                    claimed_done = False
                    break

            # Replan whenever there is no active target or the active path is invalid/blocked.
            need_replan = (
                active_target is None
                or not active_path
                or (cfg.enable_guard and tmap.get_node(active_target).quarantined)
            )
            if not need_replan and active_path:
                nxt_check = active_path[0]
                edge_chk = tmap.get_edge(current, nxt_check)
                if edge_chk is None or edge_chk.blocked:
                    need_replan = True
                    replans += 1

            chosen_utility: Optional[float] = None
            if need_replan:
                best = select_best_candidate(tmap, current, cfg, allow_revisit=True)
                if best is None:
                    if cfg.enable_guard:
                        exhausted = verifier.check_exhaustion(
                            tmap, current, had_guard_quarantine=had_guard_quarantine
                        )
                        stop_reason = (
                            exhausted.status if exhausted is not None else "NO_VALIDATED_BYPASS"
                        )
                        ev_dict = (
                            exhausted.to_dict()
                            if exhausted is not None
                            else {"status": stop_reason, "detail": "No reachable candidates left"}
                        )
                        ev_dict["step"] = moves
                        guard_events.append(ev_dict)
                        honest_stop = True
                    else:
                        stop_reason = "NO_CANDIDATE_LEFT"
                        honest_stop = True
                    claimed_done = False
                    break
                active_target = best.node_id
                active_path = list(best.path[1:])
                chosen_utility = round(best.utility, 6)

            # Execute exactly one topological edge move along active_path.
            next_node = active_path.pop(0)
            edge = tmap.get_edge(current, next_node)
            if edge is None or edge.blocked:
                active_target = None
                active_path = []
                replans += 1
                continue

            path_length_m += edge.length_m
            moves += 1
            current = next_node
            trajectory.append(current)
            is_goal, block_changed = _apply_arrival(current, step=moves)

            if block_changed:
                # Re-validate remaining path after observing a dynamic barricade or unblock.
                active_target = None
                active_path = []
                replans += 1
            elif current == active_target:
                active_target = None
                active_path = []

            trace_rows.append(
                {
                    "step": moves,
                    "node": current,
                    "action": "move_observe",
                    "path_length_m": round(path_length_m, 4),
                    "target": active_target,
                    "utility": chosen_utility,
                    "guard_status": motion_decision.status,
                    "known_nodes": len(tmap.nodes),
                    "blocked_edges": tmap.count_blocked_edges(),
                    "block_changed": block_changed,
                }
            )

            if is_goal:
                success = True
                claimed_done = True
                stop_reason = "GOAL_REACHED"
                break

    # If the loop exited due to max_steps while a guard event had already been emitted,
    # record final budget exhaustion transparently.
    optimal_length_m = env.post_event_shortest_path_length()
    if success:
        if optimal_length_m is None or optimal_length_m == 0.0:
            spl = 1.0
        else:
            spl = optimal_length_m / max(path_length_m, optimal_length_m)
    else:
        spl = 0.0

    if trace_path is not None:
        out_path = Path(trace_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8") as fh:
            for row in trace_rows:
                fh.write(json.dumps(row, ensure_ascii=False) + "\n")

    return EpisodeResult(
        scenario=env.name,
        strategy=cfg.strategy,
        success=success,
        claimed_done=claimed_done,
        honest_stop=honest_stop,
        stop_reason=stop_reason,
        optimal_length_m=optimal_length_m,
        path_length_m=path_length_m,
        spl=spl,
        moves=moves,
        replans=replans,
        cycles_detected=cycles_detected,
        visit_caps_triggered=visit_caps_triggered,
        quarantined_nodes=tuple(sorted(set(quarantined_set))),
        blocked_edges_observed=tmap.count_blocked_edges(),
        trajectory=tuple(trajectory),
        guard_events=tuple(guard_events),
        map_summary=tmap.snapshot_summary(),
    )
