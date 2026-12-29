#!/usr/bin/env python3
"""Deterministic CLI runner for the pure-CPU bipedal LIPM + Capture Point sandbox."""

from __future__ import annotations

import argparse
import json
import math
from typing import Dict, List, Tuple

from controller import critical_impulse_velocity
from lipm import (
    LipmState,
    ROBOT_PRESETS,
    RobotParams,
    get_robot_preset,
    orbital_energy,
    step_rk4,
    step_zoh,
)
from simulation import PushEvent, SimulationConfig, run_simulation


def bisection_critical_impulse(
    params: RobotParams,
    mode: str,
    direction: str,
    *,
    n_steps: int = 1,
    delay_s: float = 0.0,
    dt: float = 0.005,
    duration: float = 4.0,
    hi: float | None = None,
    iters: int = 30,
) -> float:
    """Binary search the largest recoverable instantaneous velocity impulse |dv|."""
    theory = critical_impulse_velocity(
        params, mode, direction, n_steps=n_steps, delay_s=delay_s
    )
    lo = 0.0
    upper = max(theory * 1.8, 0.2) if hi is None else hi
    sign_x = 1.0 if direction == "+x" else (-1.0 if direction == "-x" else 0.0)
    sign_y = 1.0 if direction == "+y" else (-1.0 if direction == "-y" else 0.0)
    stance_mode = "double" if mode == "stepping" else "single"
    cfg = SimulationConfig(
        dt=dt,
        duration=duration,
        integrator="zoh",
        mode=mode,
        observation_delay_s=delay_s,
        max_steps=n_steps if mode == "stepping" else 0,
        stance_mode=stance_mode,
        enable_cmp_with_stepping=False,
    )
    for _ in range(iters):
        mid = 0.5 * (lo + upper)
        res = run_simulation(
            params,
            pushes=[PushEvent.impulse(0.0, dv_x=sign_x * mid, dv_y=sign_y * mid)],
            config=cfg,
        )
        if res.recovered:
            lo = mid
        else:
            upper = mid
    return lo


def run_matrix_experiment() -> List[Dict[str, object]]:
    g1 = get_robot_preset("g1_scale")
    duck = get_robot_preset("microduck_scale")
    cases: List[Tuple[str, RobotParams, List[PushEvent], SimulationConfig]] = [
        (
            "g1_ankle_fwd_ok",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.40)],
            SimulationConfig(mode="ankle", duration=3.0),
        ),
        (
            "g1_ankle_fwd_fail",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.50)],
            SimulationConfig(mode="ankle", duration=3.0),
        ),
        (
            "g1_ankle_bwd_ok",
            g1,
            [PushEvent.impulse(0.05, dv_x=-0.22)],
            SimulationConfig(mode="ankle", duration=3.0),
        ),
        (
            "g1_ankle_bwd_fail",
            g1,
            [PushEvent.impulse(0.05, dv_x=-0.28)],
            SimulationConfig(mode="ankle", duration=3.0),
        ),
        (
            "g1_cmp_fwd_ok",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.70)],
            SimulationConfig(mode="hip_cmp", duration=3.5),
        ),
        (
            "g1_cmp_fwd_fail",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.85)],
            SimulationConfig(mode="hip_cmp", duration=3.5),
        ),
        (
            "g1_step1_fwd_ok",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.95)],
            SimulationConfig(mode="stepping", max_steps=1, duration=4.0),
        ),
        (
            "g1_step2_fwd_ok",
            g1,
            [PushEvent.impulse(0.05, dv_x=1.15)],
            SimulationConfig(mode="stepping", max_steps=2, duration=4.0),
        ),
        (
            "g1_step3_fwd_fail",
            g1,
            [PushEvent.impulse(0.05, dv_x=1.40)],
            SimulationConfig(mode="stepping", max_steps=3, duration=4.0),
        ),
        (
            "g1_double_lat_ankle",
            g1,
            [PushEvent.impulse(0.05, dv_y=0.45)],
            SimulationConfig(mode="stepping", stance_mode="double", max_steps=2, duration=4.0),
        ),
        (
            "g1_single_lat_step",
            g1,
            [PushEvent.impulse(0.05, dv_y=0.55)],
            SimulationConfig(mode="stepping", stance_mode="single", max_steps=2, duration=4.0),
        ),
        (
            "g1_force_pulse_ok",
            g1,
            [PushEvent.force_pulse_from_impulse(0.05, 0.05, 0.90, 0.0, g1.mass)],
            SimulationConfig(mode="stepping", max_steps=2, duration=4.0),
        ),
        (
            "g1_low_mu_violation",
            g1,
            [PushEvent.impulse(0.05, dv_x=0.40)],
            SimulationConfig(mode="ankle", duration=3.0, friction_coeff_override=0.15),
        ),
        (
            "microduck_bwd_ok",
            duck,
            [PushEvent.impulse(0.05, dv_x=-0.16)],
            SimulationConfig(mode="ankle", duration=2.0),
        ),
        (
            "microduck_bwd_fail",
            duck,
            [PushEvent.impulse(0.05, dv_x=-0.22)],
            SimulationConfig(mode="ankle", duration=2.0),
        ),
        (
            "microduck_step_ok",
            duck,
            [PushEvent.impulse(0.05, dv_x=0.45)],
            SimulationConfig(mode="stepping", max_steps=2, duration=2.5),
        ),
        (
            "microduck_step_fail",
            duck,
            [PushEvent.impulse(0.05, dv_x=0.60)],
            SimulationConfig(mode="stepping", max_steps=2, duration=2.5),
        ),
    ]
    rows: List[Dict[str, object]] = []
    for name, params, pushes, cfg in cases:
        res = run_simulation(params, pushes=pushes, config=cfg)
        rows.append(
            {
                "case": name,
                "robot": params.name,
                "mode": cfg.mode,
                "recovered": res.recovered,
                "fallen": res.fallen,
                "reason": res.fall_reason or "ok",
                "steps": res.steps_taken,
                "strategies": ",".join(res.strategies_used),
                "max_dcm_m": round(res.max_dcm_offset_m, 4),
                "max_fric_util": round(res.max_friction_utilization, 3),
                "fric_viol": res.friction_violated,
                "min_step_w_m": (
                    None
                    if res.min_step_width_observed_m is None
                    else round(res.min_step_width_observed_m, 4)
                ),
            }
        )
    return rows


def run_bisection_experiment() -> List[Dict[str, object]]:
    g1 = get_robot_preset("g1_scale")
    duck = get_robot_preset("microduck_scale")
    specs = [
        ("g1_scale", g1, "ankle", "+x", 0),
        ("g1_scale", g1, "ankle", "-x", 0),
        ("g1_scale", g1, "hip_cmp", "+x", 0),
        ("g1_scale", g1, "hip_cmp", "-x", 0),
        ("g1_scale", g1, "stepping", "+x", 1),
        ("g1_scale", g1, "stepping", "-x", 1),
        ("g1_scale", g1, "stepping", "+x", 2),
        ("microduck_scale", duck, "ankle", "+x", 0),
        ("microduck_scale", duck, "ankle", "-x", 0),
        ("microduck_scale", duck, "hip_cmp", "+x", 0),
        ("microduck_scale", duck, "stepping", "+x", 1),
        ("microduck_scale", duck, "stepping", "-x", 1),
    ]
    rows: List[Dict[str, object]] = []
    for robot_name, params, mode, direction, n_steps in specs:
        theory = critical_impulse_velocity(params, mode, direction, n_steps=n_steps)
        duration = 2.5 if robot_name == "microduck_scale" else 4.0
        sim = bisection_critical_impulse(
            params, mode, direction, n_steps=n_steps, duration=duration
        )
        abs_err = abs(sim - theory)
        rel_err_pct = 100.0 * abs_err / theory if theory > 0.0 else 0.0
        rows.append(
            {
                "robot": robot_name,
                "mode": mode,
                "direction": direction,
                "n_steps": n_steps,
                "theory_dv_mps": round(theory, 5),
                "sim_dv_mps": round(sim, 5),
                "abs_err_mps": round(abs_err, 5),
                "rel_err_pct": round(rel_err_pct, 3),
            }
        )
    return rows


def run_delay_experiment() -> List[Dict[str, object]]:
    delays = (0.00, 0.04, 0.08, 0.10)
    dcm_gain = 1.5
    hopf_dimless = math.acos(1.0 / (1.0 + dcm_gain)) / math.sqrt((1.0 + dcm_gain) ** 2 - 1.0)
    rows: List[Dict[str, object]] = []
    for robot_name in ("g1_scale", "microduck_scale"):
        params = get_robot_preset(robot_name)
        base_theory = critical_impulse_velocity(params, "ankle", "+x", delay_s=0.0)
        hopf_crit_s = hopf_dimless / params.omega_0
        duration = 2.5 if robot_name == "microduck_scale" else 4.0
        for delay_s in delays:
            theory = critical_impulse_velocity(params, "ankle", "+x", delay_s=delay_s)
            sim = bisection_critical_impulse(
                params, "ankle", "+x", delay_s=delay_s, duration=duration
            )
            rows.append(
                {
                    "robot": robot_name,
                    "omega_0": round(params.omega_0, 3),
                    "hopf_crit_s": round(hopf_crit_s, 4),
                    "delay_s": delay_s,
                    "theory_dv_mps": round(theory, 5),
                    "sim_dv_mps": round(sim, 5),
                    "ret_theory_pct": round(100.0 * theory / base_theory, 2),
                    "ret_sim_pct": round(100.0 * sim / base_theory, 2),
                }
            )
    return rows


def run_energy_experiment() -> Dict[str, object]:
    g1 = get_robot_preset("g1_scale")
    s0 = LipmState(x=0.02, dx=0.15, y=-0.01, dy=0.05)
    dt = 0.005
    n_steps = 100
    s_zoh = s0
    s_rk4 = s0
    for _ in range(n_steps):
        s_zoh = step_zoh(s_zoh, 0.05, 0.0, g1, dt)
        s_rk4 = step_rk4(s_rk4, 0.05, 0.0, g1, dt)
    pos_err = math.hypot(s_zoh.x - s_rk4.x, s_zoh.y - s_rk4.y)
    vel_err = math.hypot(s_zoh.dx - s_rk4.dx, s_zoh.dy - s_rk4.dy)

    # Orbital energy conservation along free evolution around pivot (0.05, 0.0).
    e0 = orbital_energy(s0, 0.05, 0.0, g1)
    e1 = orbital_energy(s_zoh, 0.05, 0.0, g1)

    # Energy vanishes identically when DCM equals pivot.
    s_cap = LipmState(x=0.0, dx=g1.omega_0 * 0.12)
    e_cap = orbital_energy(s_cap, 0.12, 0.0, g1)

    # Short finite-duration force pulse vs instantaneous impulse.
    dv_target = 0.40
    t_pulse = 0.005
    s_imp = LipmState().with_velocity_impulse(dv_target, 0.0)
    s_pulse = step_zoh(
        LipmState(),
        0.0,
        0.0,
        g1,
        t_pulse,
        force_ext_x=g1.mass * dv_target / t_pulse,
    )
    xi_imp, _ = s_imp.dcm(g1.omega_0)
    xi_pulse, _ = s_pulse.dcm(g1.omega_0)

    return {
        "dt_s": dt,
        "horizon_s": dt * n_steps,
        "zoh_vs_rk4_pos_err_m": pos_err,
        "zoh_vs_rk4_vel_err_mps": vel_err,
        "orbital_energy_drift_j": abs(e1 - e0),
        "orbital_energy_at_capture_j": abs(e_cap),
        "impulse_dcm_m": xi_imp,
        "pulse_5ms_dcm_m": xi_pulse,
        "pulse_vs_impulse_dcm_err_m": abs(xi_pulse - xi_imp),
    }


def run_friction_experiment() -> List[Dict[str, object]]:
    g1 = get_robot_preset("g1_scale")
    rows: List[Dict[str, object]] = []
    for mu in (0.80, 0.50, 0.30, 0.20, 0.15, 0.10):
        res = run_simulation(
            g1,
            pushes=[PushEvent.impulse(0.05, dv_x=0.40)],
            config=SimulationConfig(mode="ankle", duration=3.0, friction_coeff_override=mu),
        )
        rows.append(
            {
                "mu": mu,
                "recovered": res.recovered,
                "max_friction_util": round(res.max_friction_utilization, 4),
                "friction_violated": res.friction_violated,
                "violation_ticks": res.friction_violation_count,
            }
        )
    return rows


def _print_table(title: str, rows: List[Dict[str, object]]) -> None:
    print(f"\n=== {title} ===")
    if not rows:
        return
    headers = list(rows[0].keys())
    widths = {
        h: max(len(h), *(len(str(r[h])) for r in rows))
        for h in headers
    }
    print(" | ".join(h.ljust(widths[h]) for h in headers))
    print("-+-".join("-" * widths[h] for h in headers))
    for r in rows:
        print(" | ".join(str(r[h]).ljust(widths[h]) for h in headers))


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU bipedal LIPM + Capture Point push-recovery sandbox"
    )
    parser.add_argument(
        "--experiment",
        choices=("matrix", "bisection", "delay", "energy", "friction", "all"),
        default="all",
        help="Experiment suite to run (default: all)",
    )
    parser.add_argument("--json", action="store_true", help="Emit JSON output")
    parser.add_argument("--trace-out", type=str, default=None, help="Export JSONL trace for a single run")
    parser.add_argument(
        "--robot",
        choices=tuple(ROBOT_PRESETS.keys()),
        default="g1_scale",
        help="Robot preset for --trace-out (default: g1_scale)",
    )
    parser.add_argument(
        "--mode",
        choices=("ankle", "hip_cmp", "stepping"),
        default="stepping",
        help="Controller mode for --trace-out (default: stepping)",
    )
    parser.add_argument("--dv-x", type=float, default=1.10, help="Impulse dv_x (m/s) for --trace-out")
    parser.add_argument("--dv-y", type=float, default=0.0, help="Impulse dv_y (m/s) for --trace-out")
    parser.add_argument("--delay-s", type=float, default=0.0, help="Observation delay (s) for --trace-out")
    parser.add_argument("--mu", type=float, default=None, help="Friction coefficient override for --trace-out")
    args = parser.parse_args()

    payload: Dict[str, object] = {}
    if args.experiment in ("matrix", "all"):
        payload["matrix"] = run_matrix_experiment()
    if args.experiment in ("bisection", "all"):
        payload["bisection"] = run_bisection_experiment()
    if args.experiment in ("delay", "all"):
        payload["delay"] = run_delay_experiment()
    if args.experiment in ("energy", "all"):
        payload["energy"] = run_energy_experiment()
    if args.experiment in ("friction", "all"):
        payload["friction"] = run_friction_experiment()

    if args.trace_out is not None:
        params = get_robot_preset(args.robot)
        res = run_simulation(
            params,
            pushes=[PushEvent.impulse(0.05, dv_x=args.dv_x, dv_y=args.dv_y)],
            config=SimulationConfig(
                mode=args.mode,
                observation_delay_s=args.delay_s,
                friction_coeff_override=args.mu,
                trace_path=args.trace_out,
                duration=4.0,
            ),
        )
        payload["trace"] = res.to_dict(include_trajectory=False)
        payload["trace_path"] = args.trace_out

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        if "matrix" in payload:
            _print_table("Scenario Matrix", payload["matrix"])  # type: ignore[arg-type]
        if "bisection" in payload:
            _print_table("Bisection vs Closed-Form Critical Impulse", payload["bisection"])  # type: ignore[arg-type]
        if "delay" in payload:
            _print_table("Observation Delay Sensitivity (Ankle +x)", payload["delay"])  # type: ignore[arg-type]
        if "energy" in payload:
            print("\n=== ZOH / RK4 / Energy / Pulse Equivalence ===")
            for k, v in payload["energy"].items():  # type: ignore[union-attr]
                print(f"{k}: {v}")
        if "friction" in payload:
            _print_table("Friction Cone Sweep (G1 Ankle +x, dv_x=0.40 m/s)", payload["friction"])  # type: ignore[arg-type]
        if "trace" in payload:
            trace = payload["trace"]
            print(
                f"\nTrace written to {args.trace_out}: "
                f"recovered={trace['recovered']} steps={trace['steps_taken']} ticks={trace['ticks']}"  # type: ignore[index]
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
