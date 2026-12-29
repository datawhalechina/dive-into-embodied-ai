"""Incremental semantic topological map with Dijkstra shortest reachable paths.

Pure Python 3 standard library module modeling a robot's online believed
topological graph separately from the ground-truth environment graph.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import heapq
from typing import Dict, Iterable, List, Optional, Set, Tuple


@dataclass(frozen=True)
class TopoNode:
    """A node discovered in the robot's incremental topological map."""

    node_id: str
    x: float
    y: float
    room: str
    description: str
    semantic_score: float
    unknown_hint: float = 0.0
    visited: bool = False
    visit_count: int = 0
    goal_verified: Optional[bool] = None
    quarantined: bool = False


@dataclass(frozen=True)
class TopoEdge:
    """An undirected topological edge connecting two nodes."""

    u: str
    v: str
    length_m: float
    blocked: bool = False
    blocked_reason: str = ""

    def canonical_pair(self) -> Tuple[str, str]:
        return (self.u, self.v) if self.u <= self.v else (self.v, self.u)


@dataclass(frozen=True)
class PathResult:
    """Shortest reachable path computed via heapq Dijkstra."""

    nodes: Tuple[str, ...]
    cost_m: float

    @property
    def hops(self) -> int:
        return max(0, len(self.nodes) - 1)


def _edge_key(u: str, v: str) -> Tuple[str, str]:
    return (u, v) if u <= v else (v, u)


class SemanticTopoMap:
    """Incremental believed semantic topological map.

    Starts empty and learns nodes, semantic proxy scores, edge lengths, and
    dynamic block/unblock states solely through explicit observation updates.
    All iteration orders are sorted by node ID for bit-level determinism.
    """

    def __init__(self) -> None:
        self._nodes: Dict[str, TopoNode] = {}
        self._edges: Dict[Tuple[str, str], TopoEdge] = {}
        self._adj: Dict[str, Set[str]] = {}
        self._blocked_events: List[Dict[str, object]] = []

    @property
    def nodes(self) -> Dict[str, TopoNode]:
        return dict(sorted(self._nodes.items()))

    @property
    def edges(self) -> Dict[Tuple[str, str], TopoEdge]:
        return dict(sorted(self._edges.items()))

    @property
    def blocked_events(self) -> List[Dict[str, object]]:
        return list(self._blocked_events)

    def has_node(self, node_id: str) -> bool:
        return node_id in self._nodes

    def get_node(self, node_id: str) -> TopoNode:
        return self._nodes[node_id]

    def get_edge(self, u: str, v: str) -> Optional[TopoEdge]:
        return self._edges.get(_edge_key(u, v))

    def observe_node(
        self,
        node_id: str,
        *,
        x: float,
        y: float,
        room: str,
        description: str,
        semantic_score: float,
        unknown_hint: float = 0.0,
    ) -> bool:
        """Insert a newly discovered node or refresh its semantic/hint metadata.

        Returns True when the node is newly discovered.
        """
        is_new = node_id not in self._nodes
        if is_new:
            self._nodes[node_id] = TopoNode(
                node_id=node_id,
                x=float(x),
                y=float(y),
                room=room,
                description=description,
                semantic_score=float(semantic_score),
                unknown_hint=float(unknown_hint),
            )
            self._adj.setdefault(node_id, set())
        else:
            prev = self._nodes[node_id]
            self._nodes[node_id] = TopoNode(
                node_id=prev.node_id,
                x=float(x),
                y=float(y),
                room=room,
                description=description,
                semantic_score=float(semantic_score),
                unknown_hint=float(unknown_hint),
                visited=prev.visited,
                visit_count=prev.visit_count,
                goal_verified=prev.goal_verified,
                quarantined=prev.quarantined,
            )
        return is_new

    def mark_visited(self, node_id: str, *, is_goal: bool) -> TopoNode:
        """Record a physical arrival and goal verification at node_id."""
        prev = self._nodes[node_id]
        updated = TopoNode(
            node_id=prev.node_id,
            x=prev.x,
            y=prev.y,
            room=prev.room,
            description=prev.description,
            semantic_score=prev.semantic_score,
            unknown_hint=0.0,
            visited=True,
            visit_count=prev.visit_count + 1,
            goal_verified=bool(is_goal),
            quarantined=prev.quarantined,
        )
        self._nodes[node_id] = updated
        return updated

    def set_quarantined(self, node_id: str, quarantined: bool = True) -> None:
        """Mask or unmask node_id as a selectable target without deleting transit edges."""
        prev = self._nodes[node_id]
        self._nodes[node_id] = TopoNode(
            node_id=prev.node_id,
            x=prev.x,
            y=prev.y,
            room=prev.room,
            description=prev.description,
            semantic_score=prev.semantic_score,
            unknown_hint=prev.unknown_hint,
            visited=prev.visited,
            visit_count=prev.visit_count,
            goal_verified=prev.goal_verified,
            quarantined=bool(quarantined),
        )

    def observe_edge(
        self,
        u: str,
        v: str,
        length_m: float,
        *,
        blocked: bool = False,
        blocked_reason: str = "",
        step: int = 0,
    ) -> Tuple[bool, bool]:
        """Insert or update an undirected edge from sensor observation.

        Returns (is_new_edge, block_state_changed).
        """
        if length_m <= 0.0:
            raise ValueError(f"Edge length must be positive, got {length_m} for ({u}, {v})")
        if u == v:
            raise ValueError(f"Self-loop edges are disallowed: {u}")
        if u not in self._nodes or v not in self._nodes:
            raise KeyError(f"Both endpoints must be observed before adding edge ({u}, {v})")

        key = _edge_key(u, v)
        prev = self._edges.get(key)
        is_new = prev is None
        changed = False
        edge = TopoEdge(
            u=key[0],
            v=key[1],
            length_m=float(length_m),
            blocked=bool(blocked),
            blocked_reason=blocked_reason if blocked else "",
        )
        self._edges[key] = edge
        self._adj.setdefault(key[0], set()).add(key[1])
        self._adj.setdefault(key[1], set()).add(key[0])

        if prev is not None and prev.blocked != edge.blocked:
            changed = True
            self._blocked_events.append(
                {
                    "step": step,
                    "edge": [key[0], key[1]],
                    "blocked": edge.blocked,
                    "reason": edge.blocked_reason,
                }
            )
        elif prev is None and edge.blocked:
            changed = True
            self._blocked_events.append(
                {
                    "step": step,
                    "edge": [key[0], key[1]],
                    "blocked": True,
                    "reason": edge.blocked_reason,
                }
            )
        return is_new, changed

    def set_edge_blocked(
        self,
        u: str,
        v: str,
        blocked: bool,
        *,
        reason: str = "",
        step: int = 0,
    ) -> bool:
        """Dynamically block or unblock an already-known edge.

        Returns True if the blocked state changed.
        """
        key = _edge_key(u, v)
        if key not in self._edges:
            raise KeyError(f"Edge {key} not in map")
        prev = self._edges[key]
        if prev.blocked == bool(blocked) and prev.blocked_reason == (reason if blocked else ""):
            return False
        _, changed = self.observe_edge(
            key[0],
            key[1],
            prev.length_m,
            blocked=blocked,
            blocked_reason=reason,
            step=step,
        )
        return changed

    def neighbors(self, node_id: str, *, include_blocked: bool = False) -> List[Tuple[str, TopoEdge]]:
        """Return deterministically sorted incident (neighbor_id, edge) pairs."""
        out: List[Tuple[str, TopoEdge]] = []
        for nbr in sorted(self._adj.get(node_id, ())):
            edge = self._edges[_edge_key(node_id, nbr)]
            if include_blocked or not edge.blocked:
                out.append((nbr, edge))
        return out

    def shortest_path(
        self,
        source: str,
        target: str,
        *,
        include_blocked: bool = False,
    ) -> Optional[PathResult]:
        """Compute exact shortest reachable path via heapq Dijkstra.

        Tie-breaking is strictly deterministic: rounded cost (1e-9 m), then
        hop count, then lexicographical path node tuple.
        """
        if source not in self._nodes or target not in self._nodes:
            return None
        if source == target:
            return PathResult(nodes=(source,), cost_m=0.0)

        # Heap entries: (rounded_cost, hop_count, path_tuple, exact_cost)
        start_key = (0.0, 0, (source,))
        best: Dict[str, Tuple[float, int, Tuple[str, ...]]] = {source: start_key}
        heap: List[Tuple[float, int, Tuple[str, ...], float]] = [
            (0.0, 0, (source,), 0.0)
        ]

        while heap:
            rcost, hops, path, exact_cost = heapq.heappop(heap)
            current = path[-1]
            cur_key = (rcost, hops, path)
            if cur_key > best.get(current, (float("inf"), 0, ())):
                continue
            if current == target:
                return PathResult(nodes=path, cost_m=exact_cost)

            for nbr, edge in self.neighbors(current, include_blocked=include_blocked):
                next_exact = exact_cost + edge.length_m
                next_key = (round(next_exact, 9), hops + 1, path + (nbr,))
                prev_best = best.get(nbr)
                if prev_best is None or next_key < prev_best:
                    best[nbr] = next_key
                    heapq.heappush(heap, (next_key[0], next_key[1], next_key[2], next_exact))
        return None

    def geodesic_distance(
        self,
        source: str,
        target: str,
        *,
        include_blocked: bool = False,
    ) -> Optional[float]:
        res = self.shortest_path(source, target, include_blocked=include_blocked)
        return None if res is None else res.cost_m

    def reachable_nodes(
        self,
        source: str,
        *,
        include_blocked: bool = False,
    ) -> Dict[str, PathResult]:
        """Single-source Dijkstra returning deterministic shortest paths to all reachable nodes."""
        if source not in self._nodes:
            return {}

        best_key: Dict[str, Tuple[float, int, Tuple[str, ...]]] = {
            source: (0.0, 0, (source,))
        }
        best_res: Dict[str, PathResult] = {source: PathResult(nodes=(source,), cost_m=0.0)}
        heap: List[Tuple[float, int, Tuple[str, ...], float]] = [
            (0.0, 0, (source,), 0.0)
        ]

        while heap:
            rcost, hops, path, exact_cost = heapq.heappop(heap)
            current = path[-1]
            if (rcost, hops, path) > best_key[current]:
                continue
            for nbr, edge in self.neighbors(current, include_blocked=include_blocked):
                next_exact = exact_cost + edge.length_m
                next_path = path + (nbr,)
                next_key = (round(next_exact, 9), hops + 1, next_path)
                prev = best_key.get(nbr)
                if prev is None or next_key < prev:
                    best_key[nbr] = next_key
                    best_res[nbr] = PathResult(nodes=next_path, cost_m=next_exact)
                    heapq.heappush(heap, (next_key[0], next_key[1], next_path, next_exact))
        return dict(sorted(best_res.items()))

    def frontier_nodes(self, current: str) -> List[str]:
        """Return sorted reachable unvisited and non-quarantined frontier node IDs."""
        reachable = self.reachable_nodes(current)
        out: List[str] = []
        for nid in sorted(reachable):
            if nid == current:
                continue
            node = self._nodes[nid]
            if not node.visited and not node.quarantined:
                out.append(nid)
        return out

    def count_blocked_edges(self) -> int:
        return sum(1 for edge in self._edges.values() if edge.blocked)

    def has_unknown_boundary_nodes(self, current: str) -> bool:
        """True if any reachable non-quarantined node remains unvisited."""
        return len(self.frontier_nodes(current)) > 0

    def snapshot_summary(self) -> Dict[str, object]:
        return {
            "num_nodes": len(self._nodes),
            "num_edges": len(self._edges),
            "num_visited": sum(1 for n in self._nodes.values() if n.visited),
            "num_quarantined": sum(1 for n in self._nodes.values() if n.quarantined),
            "num_blocked_edges": self.count_blocked_edges(),
            "visited_nodes": sorted(n.node_id for n in self._nodes.values() if n.visited),
            "quarantined_nodes": sorted(n.node_id for n in self._nodes.values() if n.quarantined),
        }


def build_map_from_edges(
    nodes: Iterable[TopoNode],
    edges: Iterable[TopoEdge],
) -> SemanticTopoMap:
    """Utility constructor for unit tests and ground-truth geodesic computation."""
    tmap = SemanticTopoMap()
    for node in nodes:
        tmap.observe_node(
            node.node_id,
            x=node.x,
            y=node.y,
            room=node.room,
            description=node.description,
            semantic_score=node.semantic_score,
            unknown_hint=node.unknown_hint,
        )
    for edge in edges:
        tmap.observe_edge(
            edge.u,
            edge.v,
            edge.length_m,
            blocked=edge.blocked,
            blocked_reason=edge.blocked_reason,
        )
    return tmap
