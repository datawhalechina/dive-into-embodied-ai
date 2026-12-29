"""Deterministic unit tests for the pure-CPU semantic topological VLN sandbox."""

from __future__ import annotations

import ast
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from planner import (  # noqa: E402
    AntiLoopVerifier,
    PlannerConfig,
    compute_frontier_utility,
    score_candidates,
)
from run_sandbox import run_benchmark  # noqa: E402
from simulation import get_scenarios, run_episode  # noqa: E402
from topo_map import SemanticTopoMap, TopoNode  # noqa: E402


class TestPureStdlib(unittest.TestCase):
    def test_zero_third_party_dependencies(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"topo_map", "planner", "simulation", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "topo_map.py",
            SANDBOX_DIR / "planner.py",
            SANDBOX_DIR / "simulation.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "test_vln_topo_sandbox.py",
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


class TestTopoMap(unittest.TestCase):
    def _add_node(self, tmap: SemanticTopoMap, nid: str, score: float = 0.5) -> None:
        tmap.observe_node(nid, x=0.0, y=0.0, room=nid, description=nid, semantic_score=score)

    def test_dijkstra_shortest_path_and_deterministic_tie_break(self) -> None:
        tmap = SemanticTopoMap()
        for nid in ("s", "a", "b", "g"):
            self._add_node(tmap, nid)
        # Two equal-length paths: s -> b -> g (2+2=4) and s -> a -> g (2+2=4).
        # Deterministic lexicographical tie-break must pick ("s", "a", "g").
        tmap.observe_edge("s", "b", 2.0)
        tmap.observe_edge("b", "g", 2.0)
        tmap.observe_edge("s", "a", 2.0)
        tmap.observe_edge("a", "g", 2.0)
        res = tmap.shortest_path("s", "g")
        self.assertIsNotNone(res)
        self.assertEqual(res.nodes, ("s", "a", "g"))
        self.assertAlmostEqual(res.cost_m, 4.0, places=9)

    def test_dynamic_block_and_unblock_updates_reachability(self) -> None:
        tmap = SemanticTopoMap()
        for nid in ("s", "m", "bypass", "g"):
            self._add_node(tmap, nid)
        tmap.observe_edge("s", "m", 1.0)
        tmap.observe_edge("m", "g", 1.0)
        tmap.observe_edge("s", "bypass", 3.0)
        tmap.observe_edge("bypass", "g", 3.0)

        self.assertEqual(tmap.shortest_path("s", "g").nodes, ("s", "m", "g"))
        self.assertTrue(tmap.set_edge_blocked("m", "g", True, reason="door_closed", step=2))
        detour = tmap.shortest_path("s", "g")
        self.assertIsNotNone(detour)
        self.assertEqual(detour.nodes, ("s", "bypass", "g"))
        self.assertAlmostEqual(detour.cost_m, 6.0, places=9)

        # Block the bypass too -> unreachable.
        self.assertTrue(tmap.set_edge_blocked("bypass", "g", True, reason="construction", step=3))
        self.assertIsNone(tmap.shortest_path("s", "g"))

        # Unblock original edge -> shortest path restored.
        self.assertTrue(tmap.set_edge_blocked("m", "g", False, step=4))
        restored = tmap.shortest_path("s", "g")
        self.assertEqual(restored.nodes, ("s", "m", "g"))
        self.assertEqual(len(tmap.blocked_events), 3)

    def test_frontier_excludes_visited_quarantined_and_unreachable(self) -> None:
        tmap = SemanticTopoMap()
        for nid in ("s", "f1", "f2", "q", "iso"):
            self._add_node(tmap, nid)
        tmap.observe_edge("s", "f1", 1.0)
        tmap.observe_edge("s", "f2", 1.0)
        tmap.observe_edge("s", "q", 1.0)
        tmap.mark_visited("s", is_goal=False)
        tmap.mark_visited("f1", is_goal=False)
        tmap.set_quarantined("q", True)
        self.assertEqual(tmap.frontier_nodes("s"), ["f2"])


class TestPlannerAndGuard(unittest.TestCase):
    def test_frontier_utility_reduces_to_baseline_and_penalizes_visits(self) -> None:
        node_unvisited = TopoNode("u", 0.0, 0.0, "r", "d", semantic_score=0.8, unknown_hint=0.2, visited=False, visit_count=0)
        node_visited = TopoNode("v", 0.0, 0.0, "r", "d", semantic_score=0.8, unknown_hint=0.0, visited=True, visit_count=2)

        cfg_naive = PlannerConfig.from_strategy("naive_no_penalty")
        cfg_pen = PlannerConfig.from_strategy("visit_penalty")

        u0, i_exp0, vterm0 = compute_frontier_utility(node_unvisited, 2.0, cfg_naive)
        self.assertAlmostEqual(u0, 1.0 * 0.8 - 0.08 * 2.0 + 0.35 * 1.2, places=9)
        self.assertAlmostEqual(i_exp0, 1.2, places=9)
        self.assertAlmostEqual(vterm0, 0.0, places=9)

        u_v_naive, _, vterm_naive = compute_frontier_utility(node_visited, 2.0, cfg_naive)
        u_v_pen, _, vterm_pen = compute_frontier_utility(node_visited, 2.0, cfg_pen)
        self.assertAlmostEqual(vterm_naive, 0.0, places=9)
        self.assertAlmostEqual(vterm_pen, 0.50, places=9)
        self.assertAlmostEqual(u_v_naive - u_v_pen, 0.50, places=9)

    def test_quarantine_preserves_transit_connectivity(self) -> None:
        tmap = SemanticTopoMap()
        for nid, sc in (("s", 0.1), ("mid", 0.9), ("goal", 0.2)):
            tmap.observe_node(nid, x=0.0, y=0.0, room=nid, description=nid, semantic_score=sc)
        tmap.observe_edge("s", "mid", 1.0)
        tmap.observe_edge("mid", "goal", 1.0)
        tmap.mark_visited("s", is_goal=False)
        tmap.set_quarantined("mid", True)

        cfg = PlannerConfig.from_strategy("visit_penalty")
        ranked = score_candidates(tmap, "s", cfg)
        self.assertEqual([c.node_id for c in ranked], ["goal"])
        self.assertEqual(ranked[0].path, ("s", "mid", "goal"))

    def test_antiloop_verifier_cycle_visit_cap_and_no_bypass(self) -> None:
        verifier = AntiLoopVerifier(cycle_min_period=2, cycle_max_period=6, max_node_visits=2)
        tmap = SemanticTopoMap()
        for nid in ("a", "b", "c"):
            tmap.observe_node(nid, x=0.0, y=0.0, room=nid, description=nid, semantic_score=0.5)
        tmap.observe_edge("a", "b", 1.0)
        tmap.observe_edge("b", "c", 1.0)
        tmap.mark_visited("a", is_goal=False)
        tmap.mark_visited("b", is_goal=False)

        d2 = verifier.check_motion(["a", "b", "a", "b"], tmap, "b")
        self.assertEqual(d2.status, "CYCLE_DETECTED")
        self.assertEqual(d2.period, 2)
        self.assertEqual(d2.cycle_nodes, ("a", "b"))

        d3 = verifier.check_motion(["x", "a", "b", "c", "a", "b", "c"], tmap, "c")
        self.assertEqual(d3.status, "CYCLE_DETECTED")
        self.assertEqual(d3.period, 3)

        # Exceed visit cap without forming a clean periodic suffix.
        tmap.mark_visited("a", is_goal=False)
        tmap.mark_visited("a", is_goal=False)
        dcap = verifier.check_motion(["a", "b", "c", "a"], tmap, "a")
        self.assertEqual(dcap.status, "VISIT_CAP_EXCEEDED")
        self.assertEqual(dcap.node_id, "a")
        self.assertEqual(dcap.visit_count, 3)

        # Exhausted with blocked edge -> NO_VALIDATED_BYPASS.
        tmap.mark_visited("c", is_goal=False)
        tmap.set_edge_blocked("b", "c", True, reason="blocked", step=5)
        dex = verifier.check_exhaustion(tmap, "a", had_guard_quarantine=False)
        self.assertIsNotNone(dex)
        self.assertEqual(dex.status, "NO_VALIDATED_BYPASS")


class TestScenariosAndDeterminism(unittest.TestCase):
    def test_nominal_and_blocked_corridor_bypass(self) -> None:
        scenarios = get_scenarios()
        for strat in ("naive_no_penalty", "visit_penalty", "visit_penalty_no_guard"):
            res_nom = run_episode(scenarios["nominal"], PlannerConfig.from_strategy(strat, max_steps=20))
            self.assertTrue(res_nom.success)
            self.assertAlmostEqual(res_nom.spl, 1.0, places=6)
            self.assertEqual(res_nom.cycles_detected, 0)

            res_byp = run_episode(
                scenarios["blocked_corridor_bypass"], PlannerConfig.from_strategy(strat, max_steps=20)
            )
            self.assertTrue(res_byp.success)
            self.assertGreaterEqual(res_byp.replans, 1)
            self.assertGreater(res_byp.spl, 0.7)
            self.assertLessEqual(res_byp.spl, 1.0)
            self.assertEqual(res_byp.blocked_edges_observed, 1)

    def test_blocked_no_bypass_honest_stop(self) -> None:
        env = get_scenarios()["blocked_no_bypass"]
        guarded = run_episode(env, PlannerConfig.from_strategy("visit_penalty", max_steps=18))
        naive = run_episode(env, PlannerConfig.from_strategy("naive_no_penalty", max_steps=18))
        self.assertFalse(guarded.success)
        self.assertFalse(guarded.claimed_done)
        self.assertTrue(guarded.honest_stop)
        self.assertEqual(guarded.stop_reason, "NO_VALIDATED_BYPASS")
        self.assertLess(guarded.moves, naive.moves)
        self.assertEqual(naive.stop_reason, "STEP_BUDGET_EXHAUSTED")

    def test_semantic_trap_antiloop_strategy_comparison(self) -> None:
        env = get_scenarios()["semantic_trap_antiloop"]
        naive = run_episode(env, PlannerConfig.from_strategy("naive_no_penalty", max_steps=20))
        no_guard = run_episode(env, PlannerConfig.from_strategy("visit_penalty_no_guard", max_steps=20))
        guarded = run_episode(env, PlannerConfig.from_strategy("visit_penalty", max_steps=20))

        self.assertFalse(naive.success)
        self.assertEqual(naive.stop_reason, "STEP_BUDGET_EXHAUSTED")
        self.assertGreater(naive.cycles_detected, 0)

        self.assertTrue(no_guard.success)
        self.assertTrue(guarded.success)
        self.assertLess(guarded.moves, no_guard.moves)
        self.assertGreater(guarded.spl, no_guard.spl)
        self.assertIn("trap_a", guarded.quarantined_nodes)
        self.assertIn("trap_b", guarded.quarantined_nodes)
        self.assertTrue(any(ev["status"] == "CYCLE_DETECTED" for ev in guarded.guard_events))

    def test_dead_end_and_cycle_guard_honest_stop(self) -> None:
        env = get_scenarios()["dead_end_and_cycle_guard"]
        guarded = run_episode(env, PlannerConfig.from_strategy("visit_penalty", max_steps=20))
        no_guard = run_episode(env, PlannerConfig.from_strategy("visit_penalty_no_guard", max_steps=20))
        naive = run_episode(env, PlannerConfig.from_strategy("naive_no_penalty", max_steps=20))

        self.assertFalse(guarded.success)
        self.assertFalse(guarded.claimed_done)
        self.assertTrue(guarded.honest_stop)
        self.assertEqual(guarded.stop_reason, "CYCLE_GUARD_STOP")
        self.assertGreaterEqual(guarded.cycles_detected, 1)
        self.assertLess(guarded.moves, no_guard.moves)
        self.assertLess(guarded.moves, naive.moves)

    def test_bit_determinism_and_cli_json_jsonl_export(self) -> None:
        b1 = run_benchmark()
        b2 = run_benchmark()
        self.assertEqual(b1, b2)

        with tempfile.TemporaryDirectory() as tmp:
            trace_file = Path(tmp) / "trap_trace.jsonl"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(SANDBOX_DIR / "run_sandbox.py"),
                    "--scenario",
                    "semantic_trap_antiloop",
                    "--strategy",
                    "visit_penalty",
                    "--json",
                    "--trace-out",
                    str(trace_file),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            payload = json.loads(proc.stdout)
            self.assertEqual(payload["episodes"][0]["success"], True)
            lines = trace_file.read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(lines), payload["trace_episode"]["moves"] + 1)
            first = json.loads(lines[0])
            self.assertEqual(first["step"], 0)
            self.assertIn("known_nodes", first)


if __name__ == "__main__":
    unittest.main()
