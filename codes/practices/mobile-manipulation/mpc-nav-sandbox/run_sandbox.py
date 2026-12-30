"""Deterministic CLI for the pure-CPU rolling-horizon MPC / MPPI sandbox."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Sequence

from controllers import CONTROLLER_NAMES, run_episode
from kinematics import TEACHING_DISCLAIMER
from scenarios import EXPERIMENT_NAMES, get_scenario


def run_benchmark(
    experiments: Sequence[str] = EXPERIMENT_NAMES,
    controllers: Sequence[str] = CONTROLLER_NAMES,
    *,
    seed: int = 42,
    horizon: int | None = None,
    temperature: float = 1.2,
    obstacle_speed: float | None = None,
    include_ablations: bool = True,
) -> dict[str, object]:
    """Run main scenario x controller matrix plus optional parameter ablations."""
    episodes: list[dict[str, object]] = []
    traces: list[dict[str, object]] = []

    for exp_name in experiments:
        scenario = get_scenario(exp_name, obstacle_speed=obstacle_speed)
        for ctrl_name in controllers:
            summary, trace = run_episode(
                scenario,
                ctrl_name,
                seed=seed,
                horizon=horizon,
                temperature=temperature,
            )
            episodes.append(summary)
            traces.extend(trace)

    ablations: dict[str, list[dict[str, object]]] = {}
    if include_ablations:
        if "short_horizon_trap" in experiments or len(experiments) == len(EXPERIMENT_NAMES):
            trap_sc = get_scenario("short_horizon_trap")
            ablations["horizon_sweep_short_horizon_trap"] = [
                run_episode(trap_sc, "mppi", seed=seed, horizon=h, temperature=temperature)[0]
                for h in (4, 8, 14, 22, 28)
            ]
        if "nominal_track" in experiments or len(experiments) == len(EXPERIMENT_NAMES):
            nom_sc = get_scenario("nominal_track")
            ablations["temperature_sweep_nominal_track"] = [
                run_episode(nom_sc, "mppi", seed=seed, horizon=horizon, temperature=lam)[0]
                for lam in (0.15, 0.6, 1.5, 5.0, 20.0)
            ]
        if "dynamic_obstacle" in experiments or len(experiments) == len(EXPERIMENT_NAMES):
            ablations["obstacle_speed_sweep_dynamic_obstacle"] = [
                run_episode(
                    get_scenario("dynamic_obstacle", obstacle_speed=spd),
                    "mppi",
                    seed=seed,
                    horizon=horizon,
                    temperature=temperature,
                )[0]
                for spd in (0.0, 0.25, 0.32, 0.45)
            ]

    return {
        "disclaimer": TEACHING_DISCLAIMER,
        "seed": seed,
        "episodes": episodes,
        "ablations": ablations,
        "_traces": traces,
    }


def _format_table(rows: Sequence[dict[str, object]], columns: Sequence[tuple[str, str]]) -> str:
    widths: list[int] = []
    for key, label in columns:
        max_w = len(label)
        for row in rows:
            val = row.get(key)
            s = "-" if val is None else str(val)
            max_w = max(max_w, len(s))
        widths.append(max_w)

    header = " | ".join(label.ljust(w) for (_, label), w in zip(columns, widths))
    sep = "-+-".join("-" * w for w in widths)
    lines = [header, sep]
    for row in rows:
        cells = []
        for (key, _), w in zip(columns, widths):
            val = row.get(key)
            s = "-" if val is None else str(val)
            cells.append(s.ljust(w))
        lines.append(" | ".join(cells))
    return "\n".join(lines)


def _print_human_report(result: dict[str, object]) -> None:
    print(f"Note: {result['disclaimer']}\n")
    episodes = result["episodes"]
    assert isinstance(episodes, list)
    print("=== Episode Matrix ===")
    print(
        _format_table(
            episodes,
            (
                ("scenario", "scenario"),
                ("controller", "ctrl"),
                ("horizon", "H"),
                ("goal_reached", "goal"),
                ("collision_occurred", "coll"),
                ("safe_stop_triggered", "safe_stop"),
                ("stop_reason", "stop_reason"),
                ("steps", "steps"),
                ("path_length_m", "path_m"),
                ("min_clearance_m", "min_clr_m"),
                ("mean_cte_m", "mean_cte"),
                ("limits_ok", "lim_ok"),
                ("bimodal_fallbacks", "bimod"),
            ),
        )
    )

    ablations = result["ablations"]
    assert isinstance(ablations, dict)
    if ablations:
        for name, rows in ablations.items():
            print(f"\n=== Ablation: {name} ===")
            key_col = (
                ("horizon", "H")
                if name.startswith("horizon_")
                else ("temperature", "lambda")
                if name.startswith("temperature_")
                else ("obstacle_speed", "obs_v")
            )
            print(
                _format_table(
                    rows,
                    (
                        key_col,
                        ("goal_reached", "goal"),
                        ("collision_occurred", "coll"),
                        ("stop_reason", "stop_reason"),
                        ("steps", "steps"),
                        ("path_length_m", "path_m"),
                        ("min_clearance_m", "min_clr_m"),
                        ("mean_cte_m", "mean_cte"),
                        ("mean_ess", "mean_ess"),
                        ("mean_tv_omega", "tv_omega"),
                    ),
                )
            )


def _parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pure-CPU rolling-horizon MPC / MPPI obstacle-avoidance sandbox."
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Scenario to execute (default: all).",
    )
    parser.add_argument(
        "--controller",
        choices=(*CONTROLLER_NAMES, "all"),
        default="all",
        help="Controller to evaluate (default: all).",
    )
    parser.add_argument("--seed", type=int, default=42, help="Fixed RNG seed (default: 42).")
    parser.add_argument("--horizon", type=int, default=None, help="Optional horizon H override.")
    parser.add_argument(
        "--temperature",
        type=float,
        default=1.2,
        help="MPPI Boltzmann temperature lambda > 0 (default: 1.2).",
    )
    parser.add_argument(
        "--obstacle-speed",
        type=float,
        default=None,
        help="Optional crossing speed [m/s] for dynamic_obstacle.",
    )
    parser.add_argument(
        "--no-ablations",
        action="store_true",
        help="Skip H / lambda / obstacle-speed ablation sweeps.",
    )
    parser.add_argument("--json", action="store_true", help="Emit deterministic JSON report.")
    parser.add_argument(
        "--trace-out",
        type=Path,
        default=None,
        help="Write per-step JSONL trace records to PATH.",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = _parse_args(argv)
    experiments = EXPERIMENT_NAMES if args.experiment == "all" else (args.experiment,)
    controllers = CONTROLLER_NAMES if args.controller == "all" else (args.controller,)

    result = run_benchmark(
        experiments,
        controllers,
        seed=args.seed,
        horizon=args.horizon,
        temperature=args.temperature,
        obstacle_speed=args.obstacle_speed,
        include_ablations=not args.no_ablations,
    )
    traces = result.pop("_traces")
    assert isinstance(traces, list)

    if args.trace_out is not None:
        args.trace_out.parent.mkdir(parents=True, exist_ok=True)
        with args.trace_out.open("w", encoding="utf-8") as fh:
            for row in traces:
                fh.write(json.dumps(row, sort_keys=True) + "\n")

    if args.json:
        print(json.dumps(result, indent=2, sort_keys=True))
    else:
        _print_human_report(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
