#!/usr/bin/env python3
"""Deterministic CLI runner for the pure-CPU semantic topological VLN sandbox."""

from __future__ import annotations

import argparse
import json
from typing import Dict, List, Optional

from planner import PlannerConfig
from simulation import EpisodeResult, get_scenarios, run_episode

STRATEGIES = ("naive_no_penalty", "visit_penalty", "visit_penalty_no_guard")


def run_benchmark(
    *,
    scenario_name: str = "all",
    strategy_name: str = "all",
    alpha: float = 1.0,
    beta: float = 0.08,
    gamma: float = 0.35,
    visit_penalty: float = 0.25,
    max_node_visits: int = 3,
    max_steps_override: Optional[int] = None,
) -> Dict[str, object]:
    scenarios = get_scenarios()
    selected_scenarios = list(scenarios.keys()) if scenario_name == "all" else [scenario_name]
    selected_strategies = list(STRATEGIES) if strategy_name == "all" else [strategy_name]

    results: List[EpisodeResult] = []
    for s_name in selected_scenarios:
        env = scenarios[s_name]
        steps_cap = env.default_max_steps if max_steps_override is None else max_steps_override
        for strat in selected_strategies:
            cfg = PlannerConfig.from_strategy(
                strat,
                alpha=alpha,
                beta=beta,
                gamma=gamma,
                visit_penalty=visit_penalty,
                max_node_visits=max_node_visits,
                max_steps=steps_cap,
            )
            results.append(run_episode(env, cfg))

    summaries: List[Dict[str, object]] = []
    for strat in selected_strategies:
        strat_rows = [r for r in results if r.strategy == strat]
        n_all = len(strat_rows)
        sr_all = sum(1 for r in strat_rows if r.success) / n_all if n_all else 0.0
        spl_all = sum(r.spl for r in strat_rows) / n_all if n_all else 0.0

        reachable_rows = [r for r in strat_rows if scenarios[r.scenario].expected_reachable]
        n_reach = len(reachable_rows)
        sr_reach = sum(1 for r in reachable_rows if r.success) / n_reach if n_reach else 0.0
        spl_reach = sum(r.spl for r in reachable_rows) / n_reach if n_reach else 0.0

        unreachable_rows = [r for r in strat_rows if not scenarios[r.scenario].expected_reachable]
        n_unreach = len(unreachable_rows)
        honest_unreach = (
            sum(1 for r in unreachable_rows if r.honest_stop and not r.claimed_done) / n_unreach
            if n_unreach
            else 0.0
        )

        summaries.append(
            {
                "strategy": strat,
                "episodes": n_all,
                "sr_all": round(sr_all, 4),
                "spl_all": round(spl_all, 4),
                "reachable_episodes": n_reach,
                "sr_reachable": round(sr_reach, 4),
                "spl_reachable": round(spl_reach, 4),
                "unreachable_episodes": n_unreach,
                "honest_stop_rate_unreachable": round(honest_unreach, 4),
                "total_moves": sum(r.moves for r in strat_rows),
                "total_replans": sum(r.replans for r in strat_rows),
                "total_cycles": sum(r.cycles_detected for r in strat_rows),
            }
        )

    return {
        "episodes": [r.to_dict(include_trajectory=True) for r in results],
        "summaries": summaries,
    }


def _print_table(title: str, rows: List[Dict[str, object]]) -> None:
    print(f"\n=== {title} ===")
    if not rows:
        return
    headers = list(rows[0].keys())
    widths = {h: max(len(h), *(len(str(r[h])) for r in rows)) for h in headers}
    print(" | ".join(h.ljust(widths[h]) for h in headers))
    print("-+-".join("-" * widths[h] for h in headers))
    for r in rows:
        print(" | ".join(str(r[h]).ljust(widths[h]) for h in headers))


def main() -> int:
    scenarios = get_scenarios()
    parser = argparse.ArgumentParser(
        description="Pure-CPU semantic topological VLN planning and anti-loop exploration sandbox"
    )
    parser.add_argument(
        "--scenario",
        choices=(*scenarios.keys(), "all"),
        default="all",
        help="Scenario to run (default: all)",
    )
    parser.add_argument(
        "--strategy",
        choices=(*STRATEGIES, "all"),
        default="all",
        help="Planner strategy to compare (default: all)",
    )
    parser.add_argument("--alpha", type=float, default=1.0, help="Semantic value weight alpha (default: 1.0)")
    parser.add_argument("--beta", type=float, default=0.08, help="Geodesic cost weight beta (default: 0.08)")
    parser.add_argument("--gamma", type=float, default=0.35, help="Exploration gain weight gamma (default: 0.35)")
    parser.add_argument(
        "--visit-penalty",
        type=float,
        default=0.25,
        help="Per-visit penalty weight lambda for visit_penalty modes (default: 0.25)",
    )
    parser.add_argument(
        "--max-node-visits",
        type=int,
        default=3,
        help="Per-node visit cap for AntiLoopVerifier (default: 3)",
    )
    parser.add_argument(
        "--max-steps",
        type=int,
        default=None,
        help="Override scenario default max topological edge moves",
    )
    parser.add_argument("--json", action="store_true", help="Emit structured JSON output")
    parser.add_argument(
        "--trace-out",
        type=str,
        default=None,
        help="Export step-by-step JSONL trace for a single scenario+strategy run",
    )
    args = parser.parse_args()

    payload = run_benchmark(
        scenario_name=args.scenario,
        strategy_name=args.strategy,
        alpha=args.alpha,
        beta=args.beta,
        gamma=args.gamma,
        visit_penalty=args.visit_penalty,
        max_node_visits=args.max_node_visits,
        max_steps_override=args.max_steps,
    )

    if args.trace_out is not None:
        trace_scenario = "semantic_trap_antiloop" if args.scenario == "all" else args.scenario
        trace_strategy = "visit_penalty" if args.strategy == "all" else args.strategy
        env = scenarios[trace_scenario]
        steps_cap = env.default_max_steps if args.max_steps is None else args.max_steps
        cfg = PlannerConfig.from_strategy(
            trace_strategy,
            alpha=args.alpha,
            beta=args.beta,
            gamma=args.gamma,
            visit_penalty=args.visit_penalty,
            max_node_visits=args.max_node_visits,
            max_steps=steps_cap,
        )
        traced = run_episode(env, cfg, trace_path=args.trace_out)
        payload["trace_path"] = args.trace_out
        payload["trace_episode"] = traced.to_dict(include_trajectory=False)

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    episode_rows: List[Dict[str, object]] = []
    for ep in payload["episodes"]:  # type: ignore[union-attr]
        episode_rows.append(
            {
                "scenario": ep["scenario"],
                "strategy": ep["strategy"],
                "S_i": 1 if ep["success"] else 0,
                "honest": ep["honest_stop"],
                "stop_reason": ep["stop_reason"],
                "l_i_m": "-" if ep["optimal_length_m"] is None else ep["optimal_length_m"],
                "p_i_m": ep["path_length_m"],
                "SPL": ep["spl"],
                "moves": ep["moves"],
                "replans": ep["replans"],
                "cycles": ep["cycles_detected"],
                "quarantined": ",".join(ep["quarantined_nodes"]) or "-",
            }
        )
    _print_table("Episode Results", episode_rows)
    _print_table("Strategy Summary", payload["summaries"])  # type: ignore[arg-type]

    if "trace_path" in payload:
        tr = payload["trace_episode"]
        print(
            f"\nTrace written to {payload['trace_path']}: "
            f"scenario={tr['scenario']} strategy={tr['strategy']} "  # type: ignore[index]
            f"stop_reason={tr['stop_reason']} moves={tr['moves']}"  # type: ignore[index]
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
