"""One-click CLI runner for the pure-CPU physical safety envelope sandbox.

Pure Python 3 standard library implementation (zero third-party dependencies).
EDUCATIONAL DISCLAIMER: All numeric budgets and collision parameters are
explicitly labeled synthetic teaching examples (matching Hardware Ch. 2 §2.3
where noted). This CLI does NOT include copyrighted ISO/TS 15066 Annex A tables
and CANNOT replace certified safety PLCs, biomechanical dynamometer testing, or
formal ISO compliance assessment.
"""

from __future__ import annotations

import argparse
import json
import math
import platform
from typing import Any

from models import (
    SSMParams,
    TEACHING_DISCLAIMER,
    compute_ssm_distance,
    diagnose_brake_drop,
    effective_rotational_mass,
    evaluate_impact,
    series_stiffness,
    ssm_max_robot_speed,
)
from simulator import (
    RobotSafetyConfig,
    SafetyEnvelopeSimulator,
    write_trace_jsonl,
)

EXPERIMENT_NAMES = (
    "nominal_cruise",
    "overspeed_collision",
    "clamping_vs_transient",
    "stale_frame_margin",
    "estop_braking",
    "decel_fault",
    "sensitivity",
)


def run_nominal_cruise() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Safe low-speed collaborative cruise well outside the SSM protective boundary."""
    cfg = RobotSafetyConfig(enforce_ssm=True, enforce_pfl_cap=False)
    sim = SafetyEnvelopeSimulator(cfg, initial_robot_x_m=0.0, initial_human_x_m=2.0)
    for _ in range(200):
        sim.step(v_cmd_mps=0.25, v_human_toward_mps=0.20, frame_age_s=0.02)
    summary = sim.summarize("nominal_cruise", "protected").to_dict()
    trace = [{"experiment": "nominal_cruise", **t.to_dict()} for t in sim.history]
    return {"experiment": "nominal_cruise", "summary": summary}, trace


def run_overspeed_collision() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Compare unprotected 0.80 m/s collision vs PFL-only cap vs full SSM+PFL protection."""
    modes = [
        ("unprotected", False, False),
        ("pfl_only", False, True),
        ("ssm_and_pfl", True, True),
    ]
    rows: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    for mode_name, use_ssm, use_pfl in modes:
        cfg = RobotSafetyConfig(
            m_r_kg=4.0,
            m_h_kg=2.5,
            k_h_n_per_m=40_000.0,
            k_r_n_per_m=math.inf,
            force_limit_n=100.0,
            pressure_limit_pa=250_000.0,
            effective_area_m2=2.0e-3,
            enforce_ssm=use_ssm,
            enforce_pfl_cap=use_pfl,
        )
        sim = SafetyEnvelopeSimulator(
            cfg,
            initial_robot_x_m=0.0,
            initial_human_x_m=1.20,
            initial_robot_speed_mps=0.80 if not use_pfl else 0.0,
        )
        for _ in range(320):
            sim.step(v_cmd_mps=0.80, v_human_toward_mps=0.0, frame_age_s=0.0)
        rows.append(sim.summarize("overspeed_collision", mode_name).to_dict())
        trace.extend({"experiment": "overspeed_collision", "mode": mode_name, **t.to_dict()} for t in sim.history)
    return {"experiment": "overspeed_collision", "modes": rows}, trace


def run_clamping_vs_transient() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Hardware Ch. 2 §2.3 cases A-D plus case E demonstrating area-driven pressure exceedance."""
    k_h = 40_000.0
    k_padded = series_stiffness(k_h, 12_000.0)
    f_budget = 100.0
    p_budget = 250_000.0  # Synthetic teaching pressure limit (NOT ISO Annex A).
    v_demo = 0.50
    specs = [
        ("A_light_free_rigid", 4.0, 2.5, k_h, 2.0e-3),
        ("B_light_clamping_rigid", 4.0, math.inf, k_h, 2.0e-3),
        ("C_heavy_free_rigid", 10.0, 2.5, k_h, 2.0e-3),
        ("D_heavy_free_padded", 10.0, 2.5, k_padded, 2.0e-3),
        ("E_heavy_free_padded_sharp_edge", 10.0, 2.5, k_padded, 2.0e-4),
    ]
    rows: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    for label, m_r, m_h, k_eff, area in specs:
        res = evaluate_impact(
            m_r_kg=m_r,
            m_h_kg=m_h,
            k_eff_n_per_m=k_eff,
            v_rel_mps=v_demo,
            force_limit_n=f_budget,
            pressure_limit_pa=p_budget,
            effective_area_m2=area,
        )
        row = {"case": label, **res.to_dict()}
        rows.append(row)
        trace.append({"experiment": "clamping_vs_transient", **row})
    return {
        "experiment": "clamping_vs_transient",
        "force_limit_n": f_budget,
        "pressure_limit_pa": p_budget,
        "v_rel_mps": v_demo,
        "cases": rows,
    }, trace


def run_stale_frame_margin() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Ramp frame age 0.00 -> 0.25 s to show S_p margin erosion, then 0.30 s fail-closed latch."""
    cfg = RobotSafetyConfig(enforce_ssm=True, enforce_pfl_cap=False)
    sim = SafetyEnvelopeSimulator(cfg, initial_robot_x_m=0.0, initial_human_x_m=1.80)
    ramp_samples: list[dict[str, Any]] = []
    recorded_ages: set[float] = set()
    for tick in range(160):
        t = tick * cfg.dt_s
        if t < 0.35:
            age = 0.00
        elif t < 0.60:
            age = 0.10
        elif t < 0.90:
            age = 0.20
        elif t < 1.10:
            age = 0.25
        else:
            age = 0.30
        prev_v = sim.v_robot_mps
        rec = sim.step(v_cmd_mps=0.60, v_human_toward_mps=0.0, frame_age_s=age)
        if age in (0.00, 0.10, 0.20, 0.25) and age not in recorded_ages and abs(prev_v - 0.60) < 1e-6:
            recorded_ages.add(age)
            ramp_samples.append({
                "frame_age_s": age,
                "v_robot_mps": prev_v,
                "s_p_m": rec.s_p_m,
                "separation_m": rec.separation_m,
                "v_ssm_cap_mps": rec.v_ssm_cap_mps,
            })
    summary = sim.summarize("stale_frame_margin", "protected").to_dict()
    trace = [{"experiment": "stale_frame_margin", **t.to_dict()} for t in sim.history]
    return {
        "experiment": "stale_frame_margin",
        "ramp_samples_at_0p60_mps": ramp_samples,
        "summary": summary,
    }, trace


def run_estop_braking() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Verify unthrottled ESTOP bypass, latching, invalid ack rejection, and SAFE_IDLE reset."""
    cfg = RobotSafetyConfig(enforce_ssm=True, enforce_pfl_cap=False, brake_delay_s=0.04, m_r_kg=4.0)
    sim = SafetyEnvelopeSimulator(cfg, initial_robot_x_m=0.0, initial_human_x_m=3.0)
    # Accelerate to 0.60 m/s for 51 ticks (t=0.00..0.50 s); tick 50 (t=0.50 s) is the
    # last accepted non-stop command (dt_s=0.01 s, min_cmd_interval_s=0.05 s).
    for _ in range(51):
        sim.step(v_cmd_mps=0.60, v_human_toward_mps=0.0, frame_age_s=0.0)
    # Tick 51 (t=0.51 s) arrives 0.01 s after tick 50, strictly inside the 0.05 s throttle window.
    estop_tick = sim.step(
        v_cmd_mps=0.60,
        v_human_toward_mps=0.0,
        frame_age_s=0.0,
        estop_request=True,
        estop_reason="operator_mushroom_estop",
    )
    # Attempt reset while still moving -> must be rejected.
    reset_while_moving = sim.reset_estop(True)
    # Wait until completely halted while continuing to send stale cruise commands.
    for _ in range(30):
        sim.step(v_cmd_mps=0.60, v_human_toward_mps=0.0, frame_age_s=0.0)
    # Verify strict `operator_ack is True` rejects truthy non-bool and False values.
    invalid_acks: list[Any] = [False, 0, 1, "true", "false", None, [True]]
    invalid_ack_results = {repr(val): sim.reset_estop(val) for val in invalid_acks}
    still_latched_after_invalid = sim.estop_latched
    valid_reset = sim.reset_estop(True)
    state_after_reset = sim.state
    # Send cruise command after reset without re-arming -> stays in SAFE_IDLE at 0.0 m/s.
    for _ in range(20):
        sim.step(v_cmd_mps=0.60, v_human_toward_mps=0.0, frame_age_s=0.0)
    drop = diagnose_brake_drop(cfg.brake_delay_s, mass_kg=cfg.m_r_kg)
    summary = sim.summarize("estop_braking", "protected").to_dict()
    trace = [{"experiment": "estop_braking", **t.to_dict()} for t in sim.history]
    return {
        "experiment": "estop_braking",
        "estop_tick": estop_tick.tick,
        "reset_while_moving_ok": reset_while_moving,
        "invalid_ack_results": invalid_ack_results,
        "still_latched_after_invalid": still_latched_after_invalid,
        "valid_reset_ok": valid_reset,
        "state_after_reset": state_after_reset,
        "post_reset_speed_mps": sim.v_robot_mps,
        "brake_drop_diagnostic": drop.to_dict(),
        "summary": summary,
    }, trace


def run_decel_fault() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Compare nominal 5.0 m/s^2 braking vs degraded 1.5 m/s^2 deceleration envelope violation."""
    rows: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    for label, actual_decel in [("nominal_decel", 5.00), ("degraded_decel", 1.50)]:
        cfg = RobotSafetyConfig(
            enforce_ssm=True,
            enforce_pfl_cap=False,
            min_braking_decel_mps2=5.00,
            actual_decel_mps2=actual_decel,
        )
        sim = SafetyEnvelopeSimulator(
            cfg,
            initial_robot_x_m=0.0,
            initial_human_x_m=0.50,
            initial_robot_speed_mps=0.80,
        )
        for _ in range(80):
            sim.step(v_cmd_mps=0.80, v_human_toward_mps=0.0, frame_age_s=0.0)
        rows.append(sim.summarize("decel_fault", label).to_dict())
        trace.extend({"experiment": "decel_fault", "mode": label, **t.to_dict()} for t in sim.history)
    nom_dist = rows[0]["braking_distance_m"]
    deg_dist = rows[1]["braking_distance_m"]
    ratio = deg_dist / nom_dist if nom_dist > 0.0 else None
    return {
        "experiment": "decel_fault",
        "modes": rows,
        "stopping_distance_ratio": ratio,
    }, trace


def run_sensitivity() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Reflected inertia comparison, padding stiffness sweep, and SSM reaction-time sweep."""
    # 1. Reflected inertia (Hardware Ch. 2 §2.3: J_m = 1e-4 kg*m^2, r = 0.5 m)
    inertia_rows = [
        effective_rotational_mass(0.0, 1e-4, n, 0.5).to_dict()
        for n in (6, 100)
    ]
    inertia_ratio = inertia_rows[1]["effective_mass_kg"] / inertia_rows[0]["effective_mass_kg"]

    # 2. Padding stiffness sweep (m_r = 10 kg, m_h = 2.5 kg, k_h = 40 kN/m, F_budget = 100 N)
    padding_rows: list[dict[str, Any]] = []
    for k_r in (5_000.0, 12_000.0, 40_000.0, math.inf):
        k_eff = series_stiffness(40_000.0, k_r)
        imp = evaluate_impact(
            m_r_kg=10.0,
            m_h_kg=2.5,
            k_eff_n_per_m=k_eff,
            v_rel_mps=0.50,
            force_limit_n=100.0,
            pressure_limit_pa=250_000.0,
            effective_area_m2=2.0e-3,
        )
        padding_rows.append({
            "k_r_n_per_m": None if math.isinf(k_r) else k_r,
            "k_eff_n_per_m": k_eff,
            "peak_force_n": imp.peak_force_n,
            "max_speed_force_mps": imp.max_speed_force_mps,
        })

    # 3. SSM reaction-time sweep (Hardware Ch. 2 §6.3 exercise 2: v_h=1.60, v_r=0.80, a=5.00)
    ssm_rows: list[dict[str, Any]] = []
    for t_r in (0.05, 0.10, 0.20, 0.35, 0.50):
        params = SSMParams(v_human_mps=1.60, t_reaction_s=t_r, a_dec_mps2=5.00, intrusion_c_m=0.0, z_d_m=0.05, z_r_m=0.02)
        res = compute_ssm_distance(0.80, params, frame_age_s=0.0)
        v_inv = ssm_max_robot_speed(res.s_p_m, params, frame_age_s=0.0)
        ssm_rows.append({
            "t_reaction_s": t_r,
            "s_h_m": res.s_h_m,
            "s_r_m": res.s_r_m,
            "s_s_m": res.s_s_m,
            "s_p_m": res.s_p_m,
            "inverse_err_mps": abs(v_inv - 0.80),
        })

    trace = (
        [{"experiment": "sensitivity", "sweep": "inertia", **r} for r in inertia_rows]
        + [{"experiment": "sensitivity", "sweep": "padding", **r} for r in padding_rows]
        + [{"experiment": "sensitivity", "sweep": "ssm_reaction", **r} for r in ssm_rows]
    )
    return {
        "experiment": "sensitivity",
        "reflected_inertia": inertia_rows,
        "reflected_inertia_ratio": inertia_ratio,
        "padding_sweep": padding_rows,
        "ssm_reaction_sweep": ssm_rows,
    }, trace


_RUNNERS = {
    "nominal_cruise": run_nominal_cruise,
    "overspeed_collision": run_overspeed_collision,
    "clamping_vs_transient": run_clamping_vs_transient,
    "stale_frame_margin": run_stale_frame_margin,
    "estop_braking": run_estop_braking,
    "decel_fault": run_decel_fault,
    "sensitivity": run_sensitivity,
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
        f"=== Safety Envelope Sandbox (Python {payload['python_version']}, stdlib only) ===",
        f"Note: {payload['disclaimer']}",
        "",
    ]
    exps = payload["experiments"]
    if "nominal_cruise" in exps:
        s = exps["nominal_cruise"]["summary"]
        lines.append(
            f"[nominal_cruise] ticks={s['ticks']} min_sep={s['min_separation_m']:.3f}m "
            f"max_sp={s['max_s_p_m']:.3f}m estop={s['estop_latched']} "
            f"impact={s['impact_occurred']} decel_faults={s['decel_fault_count']}"
        )
    if "overspeed_collision" in exps:
        for s in exps["overspeed_collision"]["modes"]:
            lines.append(
                f"[overspeed_collision:{s['mode']}] impact={s['impact_occurred']} "
                f"v_imp={s['impact_rel_speed_mps']:.3f}m/s F_max={s['impact_force_n']:.1f}N "
                f"p_max={s['impact_pressure_pa'] / 1000.0:.1f}kPa "
                f"f_exc={s['force_exceeded']} p_exc={s['pressure_exceeded']} "
                f"min_sep={s['min_separation_m']:.3f}m"
            )
    if "clamping_vs_transient" in exps:
        for c in exps["clamping_vs_transient"]["cases"]:
            mh = "inf" if c["m_h_kg"] is None else f"{c['m_h_kg']:.1f}"
            lines.append(
                f"[clamping:{c['case']}] mR={c['m_r_kg']:.1f} mH={mh} mu={c['reduced_mass_kg']:.3f} "
                f"k={c['k_eff_n_per_m']:.1f} Ek={c['kinetic_energy_j']:.3f}J "
                f"F={c['peak_force_n']:.1f}N p={c['peak_pressure_pa'] / 1000.0:.1f}kPa "
                f"v_max={c['max_allowed_rel_speed_mps']:.3f}m/s limit={c['limiting_factor']} safe={c['safe']}"
            )
    if "stale_frame_margin" in exps:
        samples = exps["stale_frame_margin"]["ramp_samples_at_0p60_mps"]
        sample_str = " | ".join(f"age={x['frame_age_s']:.2f}s->Sp={x['s_p_m']:.3f}m" for x in samples)
        s = exps["stale_frame_margin"]["summary"]
        lines.append(f"[stale_frame_margin] {sample_str}")
        lines.append(
            f"                     stale_faults={s['stale_frame_count']} estop={s['estop_latched']} "
            f"reason={s['estop_reason']} final_v={s['final_robot_speed_mps']:.3f}m/s"
        )
    if "estop_braking" in exps:
        e = exps["estop_braking"]
        d = e["brake_drop_diagnostic"]
        lines.append(
            f"[estop_braking] tick={e['estop_tick']} reset_moving={e['reset_while_moving_ok']} "
            f"latched_after_invalid={e['still_latched_after_invalid']} "
            f"valid_reset={e['valid_reset_ok']} post_state={e['state_after_reset']} "
            f"post_v={e['post_reset_speed_mps']:.3f}m/s "
            f"brake_lag={d['brake_delay_s']*1000:.0f}ms drop={d['free_fall_drop_m']*1000:.2f}mm "
            f"v_drop={d['free_fall_speed_mps']:.3f}m/s hint={d['safe_stop_mode_hint']}"
        )
    if "decel_fault" in exps:
        df = exps["decel_fault"]
        for s in df["modes"]:
            lines.append(
                f"[decel_fault:{s['mode']}] brake_dist={s['braking_distance_m']:.3f}m "
                f"decel_faults={s['decel_fault_count']} estop={s['estop_latched']} "
                f"reason={s['estop_reason'] or 'none'}"
            )
        lines.append(f"             stopping_distance_ratio={df['stopping_distance_ratio']:.2f}x")
    if "sensitivity" in exps:
        sn = exps["sensitivity"]
        r6, r100 = sn["reflected_inertia"]
        lines.append(
            f"[sensitivity:inertia] N=6->m_rot={r6['effective_mass_kg']:.4f}kg "
            f"N=100->m_rot={r100['effective_mass_kg']:.4f}kg ratio={sn['reflected_inertia_ratio']:.2f}x"
        )
        pad_str = " | ".join(
            f"kR={'inf' if x['k_r_n_per_m'] is None else int(x['k_r_n_per_m'])}->"
            f"F={x['peak_force_n']:.1f}N(vmax={x['max_speed_force_mps']:.3f})"
            for x in sn["padding_sweep"]
        )
        lines.append(f"[sensitivity:padding] {pad_str}")
        ssm_str = " | ".join(f"Tr={x['t_reaction_s']:.2f}s->Sp={x['s_p_m']:.3f}m" for x in sn["ssm_reaction_sweep"])
        lines.append(f"[sensitivity:ssm_Tr]  {ssm_str}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU collaborative robot physical safety envelope sandbox (stdlib only)."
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
        help="Optional JSONL path for exporting per-tick/per-case trace records.",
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
