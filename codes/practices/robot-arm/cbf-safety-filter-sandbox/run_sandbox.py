"""One-click CLI runner for the pure-CPU 2D CBF-QP safety filter sandbox.

Pure Python 3 standard library implementation (zero third-party dependencies).
EDUCATIONAL DISCLAIMER: All obstacle geometries, margins, drift values, and
actuator limits are explicitly labeled synthetic teaching parameters. This CLI
is NOT a certified safety controller, hardware STO/SS1 circuit, or high-DOF
full-dynamics OSCBF implementation.
"""

from __future__ import annotations

import argparse
import json
import platform
from typing import Any

from models import (
    ActuatorBox2D,
    CircleObstacle,
    TEACHING_DISCLAIMER,
    WorkspaceBox2D,
    filter_cbf_qp,
)
from simulator import (
    CBFPointMassSimulator,
    CBFSimConfig,
    write_trace_jsonl,
)

EXPERIMENT_NAMES = (
    "unfiltered_collision",
    "single_cbf",
    "multi_obstacle_deadlock",
    "alpha_sweep",
    "infeasible_saturation",
)

DEFAULT_BOX = WorkspaceBox2D(x_min=-0.5, x_max=2.0, y_min=-1.0, y_max=1.0)
DEFAULT_ACTUATOR = ActuatorBox2D.symmetric(1.0)
SINGLE_OBSTACLE = (CircleObstacle(name="obs_main", center=(0.8, 0.06), radius_m=0.25, margin_m=0.05),)
DUAL_SYMMETRIC_OBSTACLES = (
    CircleObstacle(name="obs_upper", center=(0.8, 0.35), radius_m=0.25, margin_m=0.12),
    CircleObstacle(name="obs_lower", center=(0.8, -0.35), radius_m=0.25, margin_m=0.12),
)


def run_unfiltered_collision() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Proportional go-to-goal without CBF filtering collides straight through the disk."""
    cfg = CBFSimConfig(
        dt_s=0.01,
        kp_gain=1.5,
        alpha=2.0,
        goal=(1.6, 0.0),
        obstacles=SINGLE_OBSTACLE,
        box=DEFAULT_BOX,
        actuator=DEFAULT_ACTUATOR,
        cbf_enabled=False,
    )
    sim = CBFPointMassSimulator(cfg, initial_x=(0.0, 0.0))
    sim.run(400)
    summary = sim.summarize("unfiltered_collision").to_dict()
    trace = [{"experiment": "unfiltered_collision", **t.to_dict()} for t in sim.history]
    return {"experiment": "unfiltered_collision", "summary": summary}, trace


def run_single_cbf(alpha: float = 2.0, steps: int = 400) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Single-obstacle CBF-QP preserves h(x) >= 0 and deflects smoothly to the goal."""
    cfg = CBFSimConfig(
        dt_s=0.01,
        kp_gain=1.5,
        alpha=alpha,
        goal=(1.6, 0.0),
        obstacles=SINGLE_OBSTACLE,
        box=DEFAULT_BOX,
        actuator=DEFAULT_ACTUATOR,
        cbf_enabled=True,
    )
    sim = CBFPointMassSimulator(cfg, initial_x=(0.0, 0.0))
    sim.run(steps)
    summary = sim.summarize("single_cbf").to_dict()
    trace = [{"experiment": "single_cbf", **t.to_dict()} for t in sim.history]
    return {"experiment": "single_cbf", "summary": summary}, trace


def run_multi_obstacle_deadlock() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Two symmetric overlapping inflated disks trap a myopic CBF-QP at a saddle deadlock."""
    cfg = CBFSimConfig(
        dt_s=0.01,
        kp_gain=1.5,
        alpha=2.0,
        goal=(1.6, 0.0),
        obstacles=DUAL_SYMMETRIC_OBSTACLES,
        box=DEFAULT_BOX,
        actuator=DEFAULT_ACTUATOR,
        cbf_enabled=True,
        deadlock_window_ticks=25,
    )
    sim = CBFPointMassSimulator(cfg, initial_x=(0.0, 0.0))
    sim.run(600)
    summary = sim.summarize("multi_obstacle_deadlock").to_dict()
    last_active = list(sim.history[-1].active_constraints)
    trace = [{"experiment": "multi_obstacle_deadlock", **t.to_dict()} for t in sim.history]
    return {
        "experiment": "multi_obstacle_deadlock",
        "final_active_constraints": last_active,
        "summary": summary,
    }, trace


def run_alpha_sweep() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Sweep class-K gain alpha to quantify intervention timing and safety-margin conservatism."""
    alphas = (0.5, 1.0, 2.0, 5.0, 10.0)
    rows: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    for alp in alphas:
        data, _ = run_single_cbf(alpha=alp, steps=500)
        s = data["summary"]
        rows.append(s)
        trace.append({"experiment": "alpha_sweep", **s})
    return {"experiment": "alpha_sweep", "alphas": list(alphas), "runs": rows}, trace


def run_infeasible_saturation() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Construct genuine QP infeasibility via drift+saturation and mild initial breach."""
    tight_box = WorkspaceBox2D(x_min=-1.0, x_max=1.0, y_min=-1.0, y_max=1.0)
    limited_act = ActuatorBox2D.symmetric(0.40)
    drift_right = (0.60, 0.0)

    # Case A: strictly safe inside wall (h_right = 0.05 > 0), yet drift overwhelms actuator limit.
    # Constraint: -u_x >= -alpha * h_right + d_x = -0.10 + 0.60 = +0.50 => u_x <= -0.50,
    # while actuator requires u_x >= -0.40 -> empty feasible set!
    case_a = filter_cbf_qp(
        x=(0.95, 0.0),
        u_nom=(0.0, 0.0),
        obstacles=(),
        box=tight_box,
        actuator=limited_act,
        alpha=2.0,
        drift=drift_right,
    )

    # Case B: mild initial barrier violation (h_right = -0.02 < 0), zero drift -> fail-closed.
    case_b = filter_cbf_qp(
        x=(1.02, 0.0),
        u_nom=(-0.2, 0.0),
        obstacles=(),
        box=tight_box,
        actuator=limited_act,
        alpha=2.0,
        drift=(0.0, 0.0),
    )

    # Case C: closed-loop drift rollout starting feasible (h_right = 0.30) until infeasibility latches.
    cfg_c = CBFSimConfig(
        dt_s=0.01,
        kp_gain=0.0,
        alpha=2.0,
        goal=(0.0, 0.0),
        obstacles=(),
        box=tight_box,
        actuator=limited_act,
        drift=drift_right,
        cbf_enabled=True,
        halt_on_fail_closed=True,
    )
    sim_c = CBFPointMassSimulator(cfg_c, initial_x=(0.70, 0.0))
    sim_c.run(200)
    summary_c = sim_c.summarize("infeasible_saturation_closed_loop").to_dict()

    trace = [
        {"experiment": "infeasible_saturation", "case": "drift_saturation_conflict", **case_a.to_dict()},
        {"experiment": "infeasible_saturation", "case": "initial_outside_barrier", **case_b.to_dict()},
        *[{"experiment": "infeasible_saturation", "case": "closed_loop_drift_estop", **t.to_dict()} for t in sim_c.history],
    ]
    return {
        "experiment": "infeasible_saturation",
        "drift_saturation_conflict": case_a.to_dict(),
        "initial_outside_barrier": case_b.to_dict(),
        "closed_loop_drift_estop": summary_c,
    }, trace


_RUNNERS = {
    "unfiltered_collision": run_unfiltered_collision,
    "single_cbf": run_single_cbf,
    "multi_obstacle_deadlock": run_multi_obstacle_deadlock,
    "alpha_sweep": run_alpha_sweep,
    "infeasible_saturation": run_infeasible_saturation,
}


def run_experiments(experiment: str = "all") -> tuple[dict[str, Any], list[dict[str, Any]]]:
    selected = list(EXPERIMENT_NAMES) if experiment == "all" else [experiment]
    results: dict[str, Any] = {}
    all_trace: list[dict[str, Any]] = []
    for name in selected:
        data, trace = _RUNNERS[name]()
        results[name] = data
        all_trace.extend(trace)
    payload = {
        "python_version": platform.python_version(),
        "disclaimer": TEACHING_DISCLAIMER,
        "experiments": results,
    }
    return payload, all_trace


def _format_text(payload: dict[str, Any]) -> str:
    lines = [
        f"=== CBF-QP Safety Filter Sandbox (Python {payload['python_version']}, stdlib only) ===",
        f"Note: {payload['disclaimer']}",
        "",
    ]
    exps = payload["experiments"]
    if "unfiltered_collision" in exps:
        s = exps["unfiltered_collision"]["summary"]
        lines.append(
            f"[unfiltered_collision] ticks={s['ticks']} min_h={s['min_h']:.4f} "
            f"min_clr={s['min_obs_clearance_m']:.4f}m collision={s['collision_occurred']} "
            f"goal_reached={s['goal_reached']} final_dist={s['final_goal_dist_m']:.4f}m"
        )
    if "single_cbf" in exps:
        s = exps["single_cbf"]["summary"]
        lines.append(
            f"[single_cbf] ticks={s['ticks']} alpha={s['alpha']:.1f} alpha*dt={s['alpha_dt']:.3f} "
            f"min_h={s['min_h']:.4f} min_clr={s['min_obs_clearance_m']:.4f}m "
            f"collision={s['collision_occurred']} goal_reached={s['goal_reached']} "
            f"goal_tick={s['goal_reached_tick']} int_ticks={s['intervention_ticks']} "
            f"fail_closed={s['fail_closed_count']}"
        )
    if "multi_obstacle_deadlock" in exps:
        d = exps["multi_obstacle_deadlock"]
        s = d["summary"]
        active = ",".join(d["final_active_constraints"])
        lines.append(
            f"[multi_obstacle_deadlock] min_h={s['min_h']:.4f} collision={s['collision_occurred']} "
            f"goal_reached={s['goal_reached']} deadlock={s['deadlock_detected']} "
            f"tick={s['deadlock_first_tick']} reason={s['deadlock_reason']} "
            f"final_x=({s['final_x'][0]:.4f},{s['final_x'][1]:.4f}) "
            f"dist={s['final_goal_dist_m']:.4f}m active=[{active}]"
        )
    if "alpha_sweep" in exps:
        items = [
            f"a={r['alpha']:.1f}->tick0={r['first_intervention_tick']}(h0={r['first_intervention_h']:.4f},"
            f"min_h={r['min_h']:.4f},int={r['intervention_ticks']},goal_t={r['goal_reached_tick']})"
            for r in exps["alpha_sweep"]["runs"]
        ]
        lines.append("[alpha_sweep] " + " | ".join(items))
    if "infeasible_saturation" in exps:
        inf = exps["infeasible_saturation"]
        a = inf["drift_saturation_conflict"]
        b = inf["initial_outside_barrier"]
        c = inf["closed_loop_drift_estop"]
        lines.append(
            f"[infeasible:drift_sat] status={a['status']} h_right={a['min_h']:.4f} "
            f"feasible={a['feasible']} u_safe=({a['u_safe'][0]:.1f},{a['u_safe'][1]:.1f}) "
            f"reason={a['reason']}"
        )
        lines.append(
            f"[infeasible:init_oob]  status={b['status']} h_right={b['min_h']:.4f} "
            f"feasible={b['feasible']} u_safe=({b['u_safe'][0]:.1f},{b['u_safe'][1]:.1f}) "
            f"reason={b['reason']}"
        )
        lines.append(
            f"[infeasible:closed_lp] latched={c['fail_closed_latched']} "
            f"first_tick={c['fail_closed_first_tick']} min_h={c['min_h']:.4f} "
            f"final_x=({c['final_x'][0]:.4f},{c['final_x'][1]:.4f}) "
            f"halted={c['halted_on_fail_closed']} reason={c['fail_closed_reason']}"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU 2D CBF-QP safety filter sandbox (stdlib only)."
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Scenario or sweep to execute (default: all).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON instead of text summary.",
    )
    parser.add_argument(
        "--trace-out",
        type=str,
        default=None,
        help="Optional JSONL path for exporting per-tick trace records.",
    )
    args = parser.parse_args(argv)

    payload, trace = run_experiments(args.experiment)
    if args.trace_out:
        write_trace_jsonl(trace, args.trace_out)
    if args.json:
        print(json.dumps(payload, indent=2, ensure_ascii=False, sort_keys=True))
    else:
        print(_format_text(payload))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
