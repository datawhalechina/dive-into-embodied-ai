"""Deterministic CLI runner for the pure-CPU async RUA latency sandbox.

Pure Python 3 standard library only (zero third-party dependencies).
EDUCATIONAL DISCLAIMER: Synthetic deterministic teaching benchmark only.
Does NOT reproduce or impersonate real RUABench scores, published paper timings,
or functional safety / hardware STO/SS1 systems.
"""

from __future__ import annotations

import argparse
import json
import platform
from typing import Any

from models import (
    TEACHING_DISCLAIMER,
    default_profiles,
)
from simulator import (
    SandboxConfig,
    TraceRecord,
    ruabench_timing_mode_names,
    simulate_hazard_stop,
    simulate_moving_target,
    simulate_stale_observation_suite,
    write_trace_jsonl,
)

EXPERIMENT_NAMES = (
    "serial_vs_async",
    "sudden_hazard_stop",
    "jitter_spike",
    "stale_observation",
)

PROFILE_ORDER = ("serial_blocking", "offloaded_serial", "flash_async_decoupled")
DEFAULT_JITTER_SPIKE_S = 1.20


def run_serial_vs_async(cfg: SandboxConfig | None = None) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Compare moving-target interception across RUABench's four clock-dilation modes."""
    c = cfg or SandboxConfig()
    profiles = default_profiles()
    runs: list[dict[str, Any]] = []
    trace: list[TraceRecord] = []
    for mode_name, gamma in ruabench_timing_mode_names():
        for pname in PROFILE_ORDER:
            summary, t_rows = simulate_moving_target(
                profiles[pname],
                gamma,
                c,
                experiment_name=f"serial_vs_async:{mode_name}",
                record_trace=True,
            )
            summary["timing_mode"] = mode_name
            runs.append(summary)
            trace.extend(t_rows)
    return {"experiment": "serial_vs_async", "runs": runs}, trace


def run_sudden_hazard_stop(cfg: SandboxConfig | None = None) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Compare emergency stopping reaction latency, overshoot, and braking distance."""
    c = cfg or SandboxConfig()
    profiles = default_profiles()
    runs: list[dict[str, Any]] = []
    trace: list[TraceRecord] = []
    for pname in PROFILE_ORDER:
        summary, t_rows = simulate_hazard_stop(
            profiles[pname],
            c,
            planner_jitter_s=0.0,
            experiment_name="sudden_hazard_stop",
            record_trace=True,
        )
        runs.append(summary)
        trace.extend(t_rows)
    return {"experiment": "sudden_hazard_stop", "runs": runs}, trace


def run_jitter_spike(
    cfg: SandboxConfig | None = None,
    jitter_s: float = DEFAULT_JITTER_SPIKE_S,
) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Inject a slow-planner tail latency spike and verify async stop isolation."""
    c = cfg or SandboxConfig()
    profiles = default_profiles()
    runs: list[dict[str, Any]] = []
    trace: list[TraceRecord] = []
    for pname in PROFILE_ORDER:
        summary, t_rows = simulate_hazard_stop(
            profiles[pname],
            c,
            planner_jitter_s=jitter_s,
            experiment_name="jitter_spike",
            record_trace=True,
        )
        runs.append(summary)
        trace.extend(t_rows)
    return {"experiment": "jitter_spike", "planner_jitter_s": jitter_s, "runs": runs}, trace


def run_stale_observation(cfg: SandboxConfig | None = None) -> tuple[dict[str, Any], list[TraceRecord]]:
    """Verify fail-closed handling on stale/missing/future frames and spotter timeouts."""
    c = cfg or SandboxConfig()
    async_prof = default_profiles()["flash_async_decoupled"]
    summary, trace = simulate_stale_observation_suite(async_prof, c)
    return {"experiment": "stale_observation", **summary}, trace


_RUNNERS = {
    "serial_vs_async": run_serial_vs_async,
    "sudden_hazard_stop": run_sudden_hazard_stop,
    "jitter_spike": run_jitter_spike,
    "stale_observation": run_stale_observation,
}


def run_experiments(experiment: str = "all") -> tuple[dict[str, Any], list[TraceRecord]]:
    cfg = SandboxConfig()
    selected = list(EXPERIMENT_NAMES) if experiment == "all" else [experiment]
    results: dict[str, Any] = {}
    all_trace: list[TraceRecord] = []
    for name in selected:
        data, trace = _RUNNERS[name](cfg)
        results[name] = data
        all_trace.extend(trace)
    payload = {
        "python_version": platform.python_version(),
        "dt_s": cfg.dt_s,
        "v_cruise_mps": cfg.v_cruise_mps,
        "a_brake_mps2": cfg.a_brake_mps2,
        "hazard_x_m": cfg.hazard_x_m,
        "disclaimer": TEACHING_DISCLAIMER,
        "experiments": results,
    }
    return payload, all_trace


def _format_text(payload: dict[str, Any]) -> str:
    hz = int(round(1.0 / payload["dt_s"]))
    lines = [
        (
            f"=== Async Action-Stop Decoupled RUA Latency Sandbox "
            f"(Python {payload['python_version']}, {hz} Hz, dt={payload['dt_s']}s, stdlib only) ==="
        ),
        (
            f"Params (synthetic): v_cruise={payload['v_cruise_mps']:.2f}m/s "
            f"a_brake={payload['a_brake_mps2']:.2f}m/s^2 hazard_x={payload['hazard_x_m']:.2f}m"
        ),
        f"Note: {payload['disclaimer']}",
        "",
    ]
    exps = payload["experiments"]
    if "serial_vs_async" in exps:
        lines.append("[serial_vs_async] (moving-target interception across clock-dilation modes)")
        for r in exps["serial_vs_async"]["runs"]:
            lines.append(
                f"  mode={r['timing_mode']:<16} gamma={r['gamma']:<5} profile={r['profile']:<22} "
                f"ok={str(r['intercepted']):<5} esc={str(r['target_escaped']):<5} "
                f"turns={r['turns']:<2} sim_t={r['sim_time_s']:.3f}s idle_drift={r['idle_sim_drift_s']:.4f}s "
                f"err={r['final_tracking_error_m']:.4f}m"
            )
        lines.append("")
    if "sudden_hazard_stop" in exps:
        lines.append("[sudden_hazard_stop] (nominal emergency braking without tail jitter)")
        for r in exps["sudden_hazard_stop"]["runs"]:
            lines.append(
                f"  profile={r['profile']:<22} react={r['reaction_latency_s']:.3f}s "
                f"d_react={r['reaction_distance_m']:.4f}m d_brake={r['braking_distance_m']:.4f}m "
                f"d_stop={r['stopping_distance_m']:.4f}m x_stop={r['x_stop_m']:.4f}m "
                f"overshoot={r['overshoot_m']:.4f}m violated={r['hazard_violated']}"
            )
        lines.append("")
    if "jitter_spike" in exps:
        jit = exps["jitter_spike"]["planner_jitter_s"]
        lines.append(f"[jitter_spike] (slow-planner tail spike +{jit:.2f}s)")
        for r in exps["jitter_spike"]["runs"]:
            lines.append(
                f"  profile={r['profile']:<22} react={r['reaction_latency_s']:.3f}s "
                f"d_stop={r['stopping_distance_m']:.4f}m x_stop={r['x_stop_m']:.4f}m "
                f"overshoot={r['overshoot_m']:.4f}m violated={r['hazard_violated']}"
            )
        lines.append("")
    if "stale_observation" in exps:
        s = exps["stale_observation"]
        lines.append(
            f"[stale_observation] all_fail_closed={s['all_faults_failed_closed']} "
            f"stale_stops={s['stale_stop_events']} good_reset={s['good_reset_accepted']} "
            f"replay_safe={s['replay_keeps_new_estop_latched']}"
        )
        for c in s["cases"]:
            lines.append(
                f"  case={c['case']:<16} gate_ok={str(c['gate_ok']):<5} reason={c['gate_reason']:<25} "
                f"action={c['gate_action']:<9} verdict={c['verdict']}"
            )
        cl = s["closed_loop_stale"]
        lines.append(
            f"  case=closed_loop_0.30 react={cl['reaction_latency_s']:.3f}s "
            f"d_stop={cl['stopping_distance_m']:.4f}m violated={cl['hazard_violated']} "
            f"reason={cl['gate_reason']} verdict={cl['verdict']}"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU async Action-Stop decoupled RUA latency sandbox (stdlib only)."
    )
    parser.add_argument(
        "--experiment",
        choices=(*EXPERIMENT_NAMES, "all"),
        default="all",
        help="Experiment to execute (default: all).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON instead of human-readable text.",
    )
    parser.add_argument(
        "--trace-out",
        type=str,
        default=None,
        help="Optional UTF-8 JSONL output path for per-tick trace records.",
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
