"""Semantic frontier scoring planner and deterministic anti-loop verifier.

Extends the conceptual frontier utility equation from the VLN chapter:
    U_topo(f | g, t) = alpha * V_sem(f, g)
                       - beta * C_geo(x_t, f)
                       + gamma * I_exp(f)
                       - lambda_visit * n_t(f)

All weights are idealized illustrative parameters for pure-CPU simulation, not
universal constants or benchmarks from real VLM/Habitat evaluations.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from topo_map import PathResult, SemanticTopoMap, TopoNode


@dataclass(frozen=True)
class PlannerConfig:
    """Hyperparameters for deterministic semantic frontier planning."""

    strategy: str = "visit_penalty"
    alpha: float = 1.0
    beta: float = 0.08
    gamma: float = 0.35
    visit_penalty: float = 0.25
    enable_guard: bool = True
    cycle_min_period: int = 2
    cycle_max_period: int = 6
    max_node_visits: int = 3
    max_steps: int = 28

    @classmethod
    def from_strategy(
        cls,
        strategy: str,
        *,
        alpha: float = 1.0,
        beta: float = 0.08,
        gamma: float = 0.35,
        visit_penalty: float = 0.25,
        max_node_visits: int = 3,
        max_steps: int = 28,
    ) -> "PlannerConfig":
        if strategy == "naive_no_penalty":
            return cls(
                strategy=strategy,
                alpha=alpha,
                beta=beta,
                gamma=gamma,
                visit_penalty=0.0,
                enable_guard=False,
                max_node_visits=max_node_visits,
                max_steps=max_steps,
            )
        if strategy == "visit_penalty":
            return cls(
                strategy=strategy,
                alpha=alpha,
                beta=beta,
                gamma=gamma,
                visit_penalty=visit_penalty,
                enable_guard=True,
                max_node_visits=max_node_visits,
                max_steps=max_steps,
            )
        if strategy == "visit_penalty_no_guard":
            return cls(
                strategy=strategy,
                alpha=alpha,
                beta=beta,
                gamma=gamma,
                visit_penalty=visit_penalty,
                enable_guard=False,
                max_node_visits=max_node_visits,
                max_steps=max_steps,
            )
        raise ValueError(f"Unknown strategy: {strategy}")


@dataclass(frozen=True)
class CandidateScore:
    """Breakdown of frontier utility score for a single candidate node."""

    node_id: str
    utility: float
    v_sem: float
    c_geo_m: float
    i_exp: float
    visit_count: int
    visit_term: float
    path: Tuple[str, ...]

    def to_dict(self) -> Dict[str, object]:
        return {
            "node_id": self.node_id,
            "utility": round(self.utility, 6),
            "v_sem": round(self.v_sem, 6),
            "c_geo_m": round(self.c_geo_m, 6),
            "i_exp": round(self.i_exp, 6),
            "visit_count": self.visit_count,
            "visit_term": round(self.visit_term, 6),
            "path": list(self.path),
        }


@dataclass(frozen=True)
class GuardDecision:
    """Outcome produced by AntiLoopVerifier."""

    status: str  # OK | CYCLE_DETECTED | VISIT_CAP_EXCEEDED | NO_VALIDATED_BYPASS | CYCLE_GUARD_STOP | STEP_BUDGET_EXHAUSTED
    period: Optional[int] = None
    cycle_nodes: Tuple[str, ...] = ()
    node_id: Optional[str] = None
    visit_count: int = 0
    detail: str = ""

    def to_dict(self) -> Dict[str, object]:
        return {
            "status": self.status,
            "period": self.period,
            "cycle_nodes": list(self.cycle_nodes),
            "node_id": self.node_id,
            "visit_count": self.visit_count,
            "detail": self.detail,
        }


def compute_frontier_utility(
    node: TopoNode,
    path_cost_m: float,
    cfg: PlannerConfig,
) -> Tuple[float, float, float]:
    """Evaluate U_topo(f | g, t) and return (utility, i_exp, visit_term).

    When cfg.visit_penalty == 0.0, this reduces identically to the baseline
    conceptual frontier equation U(f | g) = alpha * V_sem - beta * C_geo + gamma * I_exp.
    """
    i_exp = 0.0 if node.visited else (1.0 + max(0.0, node.unknown_hint))
    visit_term = cfg.visit_penalty * float(node.visit_count)
    utility = (
        cfg.alpha * node.semantic_score
        - cfg.beta * path_cost_m
        + cfg.gamma * i_exp
        - visit_term
    )
    return utility, i_exp, visit_term


def score_candidates(
    tmap: SemanticTopoMap,
    current_node: str,
    cfg: PlannerConfig,
    *,
    allow_revisit: bool = True,
) -> List[CandidateScore]:
    """Score all reachable non-quarantined candidate nodes deterministically.

    Sorted by descending rounded utility (1e-9), then ascending path cost, then
    ascending node_id for strict bit-level determinism.
    """
    reachable: Dict[str, PathResult] = tmap.reachable_nodes(current_node)
    scored: List[CandidateScore] = []

    for nid in sorted(reachable):
        if nid == current_node:
            continue
        node = tmap.get_node(nid)
        if node.quarantined:
            continue
        if node.visited and not allow_revisit:
            continue
        path_res = reachable[nid]
        utility, i_exp, visit_term = compute_frontier_utility(node, path_res.cost_m, cfg)
        scored.append(
            CandidateScore(
                node_id=nid,
                utility=utility,
                v_sem=node.semantic_score,
                c_geo_m=path_res.cost_m,
                i_exp=i_exp,
                visit_count=node.visit_count,
                visit_term=visit_term,
                path=path_res.nodes,
            )
        )

    scored.sort(key=lambda c: (-round(c.utility, 9), round(c.c_geo_m, 9), c.node_id))
    return scored


def select_best_candidate(
    tmap: SemanticTopoMap,
    current_node: str,
    cfg: PlannerConfig,
    *,
    allow_revisit: bool = True,
) -> Optional[CandidateScore]:
    ranked = score_candidates(tmap, current_node, cfg, allow_revisit=allow_revisit)
    return ranked[0] if ranked else None


class AntiLoopVerifier:
    """Independent deterministic safety monitor against looping and hopeless exploration."""

    def __init__(
        self,
        *,
        cycle_min_period: int = 2,
        cycle_max_period: int = 6,
        max_node_visits: int = 3,
    ) -> None:
        if cycle_min_period < 2:
            raise ValueError("cycle_min_period must be >= 2")
        if cycle_max_period < cycle_min_period:
            raise ValueError("cycle_max_period must be >= cycle_min_period")
        if max_node_visits < 1:
            raise ValueError("max_node_visits must be >= 1")
        self.cycle_min_period = cycle_min_period
        self.cycle_max_period = cycle_max_period
        self.max_node_visits = max_node_visits

    def detect_periodic_cycle(self, history: List[str]) -> Optional[Tuple[int, Tuple[str, ...]]]:
        """Detect smallest period p in [min_p, max_p] whose suffix repeats twice consecutively."""
        n = len(history)
        for period in range(self.cycle_min_period, self.cycle_max_period + 1):
            if n < 2 * period:
                break
            tail = tuple(history[n - period : n])
            prev = tuple(history[n - 2 * period : n - period])
            if tail == prev and len(set(tail)) >= 2:
                return period, tail
        return None

    def check_motion(
        self,
        history: List[str],
        tmap: SemanticTopoMap,
        current_node: str,
    ) -> GuardDecision:
        """Inspect recent trajectory tail and visit counts for loops or over-visits."""
        cycle = self.detect_periodic_cycle(history)
        if cycle is not None:
            period, cycle_nodes = cycle
            return GuardDecision(
                status="CYCLE_DETECTED",
                period=period,
                cycle_nodes=cycle_nodes,
                node_id=current_node,
                visit_count=tmap.get_node(current_node).visit_count,
                detail=f"Detected period-{period} cycle: {' -> '.join(cycle_nodes)}",
            )

        node = tmap.get_node(current_node)
        if node.visit_count > self.max_node_visits:
            return GuardDecision(
                status="VISIT_CAP_EXCEEDED",
                node_id=current_node,
                visit_count=node.visit_count,
                detail=f"Node {current_node} visited {node.visit_count} times (cap={self.max_node_visits})",
            )

        return GuardDecision(status="OK", node_id=current_node, visit_count=node.visit_count)

    def check_exhaustion(
        self,
        tmap: SemanticTopoMap,
        current_node: str,
        *,
        had_guard_quarantine: bool,
    ) -> Optional[GuardDecision]:
        """Return an honest stopping decision when no unvisited reachable frontier remains."""
        remaining_frontiers = tmap.frontier_nodes(current_node)
        if remaining_frontiers:
            return None

        if tmap.count_blocked_edges() > 0:
            return GuardDecision(
                status="NO_VALIDATED_BYPASS",
                node_id=current_node,
                visit_count=tmap.get_node(current_node).visit_count,
                detail=(
                    "Blocked corridor(s) observed and zero reachable unvisited frontiers remain; "
                    "stopping honestly without claiming goal completion."
                ),
            )

        if had_guard_quarantine:
            return GuardDecision(
                status="CYCLE_GUARD_STOP",
                node_id=current_node,
                visit_count=tmap.get_node(current_node).visit_count,
                detail=(
                    "All remaining candidate regions were quarantined by cycle/visit guard; "
                    "stopping honestly without claiming goal completion."
                ),
            )

        return GuardDecision(
            status="NO_VALIDATED_BYPASS",
            node_id=current_node,
            visit_count=tmap.get_node(current_node).visit_count,
            detail="Entire reachable map explored without locating goal; stopping honestly.",
        )
