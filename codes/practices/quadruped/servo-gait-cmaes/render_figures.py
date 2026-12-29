"""Generate crisp WebP figures and MuJoCo rollout filmstrip from real experiment reports.

Outputs directly into docs/practices/quadruped/servo-gait-cmaes/figs/:
  1. gait-rollout-comparison.webp  : 3x5 MuJoCo rendered filmstrip (ideal vs fault collapse vs robust)
  2. single-factor-ablation.webp   : 13-condition single-factor disturbance comparison
  3. monte-carlo-and-search.webp   : CMA-ES search curves + 100-world Monte Carlo pass rates
  4. actuator-physics-traces.webp  : Live current/voltage sag traces + torque-speed & RMS load
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import mujoco
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from gait_cpg import FourierGaitCPG
from servo_model import (
    BATTERY_PRESETS,
    OMEGA_NO_LOAD_NOM,
    REPO_ROOT,
    RMS_FAIL_THRESHOLD,
    RMS_WARN_THRESHOLD,
    TAU_STALL_NOM,
    FaultConfig,
    PupperServoSim,
)

SCRIPT_DIR = Path(__file__).resolve().parent
REPORTS_DIR = SCRIPT_DIR / "reports"
FIGS_DIR = REPO_ROOT / "docs" / "practices" / "quadruped" / "servo-gait-cmaes" / "figs"

# Clean editorial color palette (light background, high contrast, colorblind-friendly)
C_CS123 = "#64748B"
C_IDEAL = "#DC2626"
C_ROBUST = "#0F766E"
C_WARN = "#D97706"
C_BLUE = "#2563EB"
C_DARK = "#0F172A"
C_GRID = "#E2E8F0"


def _save_fig_webp(fig: plt.Figure, out_path: Path, dpi: int = 180, quality: int = 90) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.canvas.draw()
    rgba = np.asarray(fig.canvas.buffer_rgba())
    img = Image.fromarray(rgba, mode="RGBA").convert("RGB")
    img.save(out_path, format="WEBP", quality=quality, method=6)
    plt.close(fig)
    print(f"Saved {out_path.relative_to(REPO_ROOT)} ({img.width}x{img.height}, {out_path.stat().st_size // 1024} KB)")


def _set_style() -> None:
    plt.rcParams.update(
        {
            "font.family": "DejaVu Sans",
            "font.size": 10,
            "axes.titlesize": 11.5,
            "axes.titleweight": "bold",
            "axes.labelsize": 10,
            "axes.edgecolor": "#CBD5E1",
            "axes.linewidth": 0.9,
            "xtick.color": "#334155",
            "ytick.color": "#334155",
            "text.color": C_DARK,
            "figure.facecolor": "white",
            "axes.facecolor": "white",
            "grid.color": C_GRID,
            "grid.linestyle": "--",
            "grid.linewidth": 0.7,
        }
    )


def render_rollout_filmstrip(ideal_cpg: FourierGaitCPG, robust_cpg: FourierGaitCPG) -> None:
    """Render 3x5 MuJoCo snapshots comparing ideal sprint, fault collapse, and robust walk."""
    sim = PupperServoSim()

    realistic_fault = FaultConfig(
        enable_droop=True,
        delay_steps=2,           # 40 ms latency
        backlash_deg=2.0,
        deadband_deg=0.6,
        torque_scale=0.82,
        friction=0.65,
        mass_scale=1.05,
        nudge_dv=0.25,
        nudge_time=3.5,
        nudge_angle=1.57,
        battery=BATTERY_PRESETS["lipo_15a"],
    )

    rows = [
        ("Ideal-only CMA-ES in Ideal Sim (2.10 Hz)", ideal_cpg, FaultConfig.ideal(), C_BLUE),
        ("Ideal-only CMA-ES + Servo Faults (40ms delay, 2° play, 15A BEC)", ideal_cpg, realistic_fault, C_IDEAL),
        ("Robust CMA-ES + Same Servo Faults & 0.25 m/s Push (1.52 Hz)", robust_cpg, realistic_fault, C_ROBUST),
    ]
    sample_times = [0.4, 1.2, 2.5, 4.0, 6.0]

    renderer = mujoco.Renderer(sim.base_model, height=270, width=360)
    cam = mujoco.MjvCamera()
    cam.type = mujoco.mjtCamera.mjCAMERA_TRACKING
    cam.trackbodyid = sim.base_body_id
    cam.distance = 0.72
    cam.azimuth = 135.0
    cam.elevation = -20.0

    panel_w, panel_h = 360, 270
    header_h = 36
    pad = 8
    cols = len(sample_times)
    total_w = cols * panel_w + (cols + 1) * pad
    total_h = len(rows) * (panel_h + header_h + pad) + pad
    canvas = Image.new("RGB", (total_w, total_h), (248, 250, 252))
    draw = ImageDraw.Draw(canvas)
    try:
        font_title = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 17)
        font_badge = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 14)
    except Exception:
        font_title = ImageFont.load_default()
        font_badge = ImageFont.load_default()

    for r_idx, (title, ctrl, fault, color_hex) in enumerate(rows):
        res = sim.rollout(ctrl, seconds=6.5, fault=fault, seed=7, record_trace=True)
        trace = res["trace"]
        ts = np.asarray(trace["t"])
        y0 = pad + r_idx * (panel_h + header_h + pad)

        # Row banner
        rgb_accent = tuple(int(color_hex[i : i + 2], 16) for i in (1, 3, 5))
        draw.rectangle([pad, y0, total_w - pad, y0 + header_h - 4], fill=rgb_accent)
        status_str = f"FELL @ {res['alive_time']:.2f}s" if res["fell"] else f"6.5s x = {res['distance_x']:+.2f} m | RMS {res['max_rms_load']:.0%}"
        draw.text((pad + 12, y0 + 7), f"{title}   —   {status_str}", fill=(255, 255, 255), font=font_title)

        for c_idx, t_target in enumerate(sample_times):
            x0_px = pad + c_idx * (panel_w + pad)
            y_img = y0 + header_h
            # Find nearest recorded frame (if fell earlier, freeze at final fallen frame)
            idx = int(np.argmin(np.abs(ts - t_target)))
            t_actual = float(ts[idx])
            fallen_frame = res["fell"] and (t_target > res["alive_time"] - 0.05)

            sim.data.qpos[:] = trace["qpos"][idx]
            sim.data.qvel[:] = 0.0
            mujoco.mj_forward(sim.base_model, sim.data)
            renderer.update_scene(sim.data, camera=cam)
            frame = Image.fromarray(renderer.render())
            canvas.paste(frame, (x0_px, y_img))

            # Time + displacement badge
            badge_text = f"FELL ({res['alive_time']:.2f}s)" if fallen_frame else f"t={t_actual:.1f}s  x={trace['x'][idx]:+.2f}m"
            badge_bg = (185, 28, 28) if fallen_frame else (15, 23, 42)
            draw.rectangle([x0_px + 8, y_img + 8, x0_px + 185, y_img + 32], fill=badge_bg)
            draw.text((x0_px + 14, y_img + 12), badge_text, fill=(255, 255, 255), font=font_badge)

    renderer.close()
    out_path = FIGS_DIR / "gait-rollout-comparison.webp"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="WEBP", quality=88, method=6)
    print(f"Saved {out_path.relative_to(REPO_ROOT)} ({canvas.width}x{canvas.height}, {out_path.stat().st_size // 1024} KB)")


def render_single_factor_ablation(report: dict) -> None:
    _set_style()
    keys = [
        ("ideal", "Ideal (no faults)"),
        ("droop_only", "+ T-ω Droop"),
        ("delay_20ms", "+ 20 ms Delay"),
        ("delay_40ms", "+ 40 ms Delay"),
        ("backlash_2deg", "+ 2° Backlash"),
        ("backlash_4deg", "+ 4° Backlash"),
        ("torque_70pct", "+ 70% Torque (warm)"),
        ("torque_50pct", "+ 50% Torque (weak)"),
        ("friction_0.45", "+ Friction μ=0.45"),
        ("nudge_0.25", "+ 0.25 m/s Push"),
        ("batt_lipo_15a", "+ 2S LiPo 15A BEC"),
        ("batt_aged", "+ Aged 6.6V / 0.22Ω"),
        ("batt_5a_bec", "+ Undersized 5A BEC"),
    ]
    y = np.arange(len(keys))
    h = 0.27

    fig, ax = plt.subplots(figsize=(10.5, 6.8))
    series = [
        ("cs123_trot", "CS123 Ch.5 Hand-crafted Trot (floating)", C_CS123, -h),
        ("ideal_cmaes", "Ideal-only CMA-ES (2.10 Hz)", C_IDEAL, 0.0),
        ("robust_cmaes", "Fault-aware Robust CMA-ES (1.52 Hz)", C_ROBUST, +h),
    ]

    for cname, label, color, offset in series:
        sf = report["controllers"][cname]["single_factor"]
        vals = [sf[k]["distance_x"] for k, _ in keys]
        fells = [sf[k]["fell"] for k, _ in keys]
        bars = ax.barh(y + offset, vals, height=h * 0.92, label=label, color=color, alpha=0.92, edgecolor="white", linewidth=0.4)
        for bar, v, fell in zip(bars, vals, fells):
            if fell:
                bar.set_hatch("///")
                bar.set_alpha(0.55)
                ax.text(
                    max(v, 0.0) + 0.12,
                    bar.get_y() + bar.get_height() / 2,
                    "FELL",
                    va="center",
                    ha="left",
                    fontsize=7.5,
                    fontweight="bold",
                    color=color,
                )

    ax.axvline(0.0, color="#475569", linewidth=0.9)
    ax.set_yticks(y)
    ax.set_yticklabels([lbl for _, lbl in keys], fontsize=9.5)
    ax.invert_yaxis()
    ax.set_xlabel("Forward Displacement in 8 s (m)  —  hatched bars indicate fall before 8 s")
    ax.set_title("Single-Factor Servo & World Disturbance Ablation on Pupper v3 (MuJoCo 3.7, CPU)")
    ax.set_xlim(-0.8, 9.6)
    ax.grid(axis="x", zorder=0)
    ax.set_axisbelow(True)
    ax.legend(loc="lower right", frameon=True, facecolor="white", edgecolor="#CBD5E1", fontsize=9)
    fig.tight_layout()
    _save_fig_webp(fig, FIGS_DIR / "single-factor-ablation.webp")


def render_monte_carlo_and_search(ideal_meta: dict, robust_meta: dict, report: dict) -> None:
    _set_style()
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.8, 4.6), gridspec_kw={"width_ratios": [1.05, 1.0]})

    # Left: CMA-ES convergence curve
    ih = ideal_meta["history"]
    rh = robust_meta["history"]
    ax1.plot([r["elapsed_s"] for r in ih], [r["best_fit"] for r in ih], color=C_IDEAL, lw=2.2, label="Ideal-only CMA-ES (7.3s, 1,080 rollouts)")
    ax1.plot([r["elapsed_s"] for r in rh], [r["best_fit"] for r in rh], color=C_ROBUST, lw=2.2, label="Robust 3-stage CMA-ES (129.8s, 10,360 rollouts)")
    # Mark curriculum stage transitions
    stage_starts = {}
    for r in rh:
        if r["stage"] not in stage_starts:
            stage_starts[r["stage"]] = r["elapsed_s"]
    for st, t_s in stage_starts.items():
        if st > 1:
            ax1.axvline(t_s, color="#94A3B8", ls=":", lw=1.2)
            ax1.text(t_s + 1.5, 1.85, f"Stage {st}", fontsize=8.5, color="#475569", fontweight="bold")

    ax1.set_xlabel("Wall-Clock CPU Time (s)")
    ax1.set_ylabel("Generation Best Objective Fitness")
    ax1.set_title("CPU CMA-ES Convergence (12 CPU Workers, No GPU)")
    ax1.grid(True)
    ax1.legend(loc="lower right", fontsize=8.5, frameon=True)

    # Right: 100-world Monte Carlo pass rate across 3 power supplies
    suites = [
        ("monte_carlo_lipo_15a", "2S LiPo + 15A BEC\n(Healthy Power)"),
        ("monte_carlo_aged_pack", "Aged 6.6V / 0.22Ω\n(High-R Voltage Sag)"),
        ("monte_carlo_5a_bec", "Undersized 5A BEC\n(Over-Current Cutoff)"),
    ]
    x = np.arange(len(suites))
    w = 0.25
    ctrls = [
        ("cs123_trot", "CS123 Ch.5 Trot", C_CS123, -w),
        ("ideal_cmaes", "Ideal-only CMA-ES", C_IDEAL, 0.0),
        ("robust_cmaes", "Robust CMA-ES", C_ROBUST, +w),
    ]
    for cname, label, color, off in ctrls:
        rates = [100.0 * report["controllers"][cname][skey]["pass_rate"] for skey, _ in suites]
        bars = ax2.bar(x + off, rates, width=w * 0.92, label=label, color=color, alpha=0.92)
        for bar, val in zip(bars, rates):
            ax2.text(
                bar.get_x() + bar.get_width() / 2,
                val + 2.0,
                f"{val:.0f}%",
                ha="center",
                va="bottom",
                fontsize=8.5,
                fontweight="bold",
                color=color,
            )

    ax2.axhline(90, color=C_ROBUST, ls="--", lw=1.0, alpha=0.6)
    ax2.text(-0.42, 92.0, "90% pass", fontsize=8.2, color=C_ROBUST, ha="left", fontweight="bold")
    ax2.set_xticks(x)
    ax2.set_xticklabels([lbl for _, lbl in suites], fontsize=9)
    ax2.set_ylim(0, 118)
    ax2.set_ylabel("100-World Perturbation Pass Rate (%)")
    ax2.set_title("100-World Stress Test Across Power Supplies")
    ax2.grid(axis="y")
    ax2.set_axisbelow(True)
    ax2.legend(loc="upper right", fontsize=8.5, frameon=True)

    fig.tight_layout()
    _save_fig_webp(fig, FIGS_DIR / "monte-carlo-and-search.webp")


def render_actuator_physics_traces(ideal_cpg: FourierGaitCPG, robust_cpg: FourierGaitCPG, report: dict) -> None:
    _set_style()
    sim = PupperServoSim()

    t_ideal_15a = sim.rollout(ideal_cpg, seconds=4.0, fault=FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["lipo_15a"]), seed=0, record_trace=True)
    t_robust_15a = sim.rollout(robust_cpg, seconds=4.0, fault=FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["lipo_15a"]), seed=0, record_trace=True)
    t_robust_aged = sim.rollout(robust_cpg, seconds=4.0, fault=FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["aged_pack"]), seed=0, record_trace=True)
    t_robust_5a = sim.rollout(robust_cpg, seconds=4.0, fault=FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["undersized_bec"]), seed=0, record_trace=True)

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.8, 4.7))

    # Left: Bus voltage traces under load
    ax1.plot(t_robust_15a["trace"]["t"], t_robust_15a["trace"]["v_bus"], color=C_ROBUST, lw=2.1, label="Robust CMA-ES · 2S LiPo + 15A BEC (min 7.00 V)")
    ax1.plot(t_robust_aged["trace"]["t"], t_robust_aged["trace"]["v_bus"], color=C_WARN, lw=2.0, label="Robust CMA-ES · Aged 6.6V / 0.22Ω (min 4.68 V)")
    ax1.plot(t_ideal_15a["trace"]["t"], t_ideal_15a["trace"]["v_bus"], color=C_IDEAL, lw=2.0, ls="--", label="Ideal CMA-ES · 15A BEC (trips 15A > fell @ 1.28s)")
    ax1.plot(t_robust_5a["trace"]["t"], t_robust_5a["trace"]["v_bus"], color="#7C3AED", lw=2.0, ls=":", label="Robust CMA-ES · 5A BEC (trips 5A @ 0.26s)")
    ax1.axhline(4.5, color=C_IDEAL, ls="-.", lw=1.1, alpha=0.8)
    ax1.text(0.05, 4.56, "4.5 V Brownout Cutoff", ha="left", fontsize=8.2, color=C_IDEAL, fontweight="bold")
    ax1.set_xlabel("Time (s)")
    ax1.set_ylabel("Loaded Bus Voltage V_bus (V)")
    ax1.set_title("Battery Voltage Sag & BEC Cutoff During Walking")
    ax1.set_ylim(3.55, 7.75)
    ax1.grid(True)
    ax1.legend(loc="lower right", fontsize=7.8, frameon=True, facecolor="white", framealpha=0.95)

    # Right: Torque-speed droop curves + thermal RMS comparison inset
    omega = np.linspace(0.0, OMEGA_NO_LOAD_NOM * 1.05, 200)
    for volt, col, ls in ((7.4, C_ROBUST, "-"), (6.0, C_WARN, "--"), (4.8, C_IDEAL, ":")):
        ratio = volt / 7.4
        tau_env = TAU_STALL_NOM * ratio * np.maximum(0.0, 1.0 - omega / (OMEGA_NO_LOAD_NOM * ratio))
        ax2.plot(omega, tau_env, color=col, lw=2.2, ls=ls, label=f"V_bus = {volt:.1f} V  (τ_stall={TAU_STALL_NOM*ratio:.2f} N·m, ω_nl={OMEGA_NO_LOAD_NOM*ratio:.1f} rad/s)")

    ax2.axhline(TAU_STALL_NOM * RMS_WARN_THRESHOLD, color=C_WARN, ls="-.", lw=1.0, alpha=0.8)
    ax2.text(7.2, TAU_STALL_NOM * RMS_WARN_THRESHOLD + 0.06, "36% RMS Continuous Thermal Warn (1.08 N·m)", ha="right", fontsize=8, color=C_WARN)
    ax2.axhline(TAU_STALL_NOM * RMS_FAIL_THRESHOLD, color=C_IDEAL, ls="-.", lw=1.0, alpha=0.8)
    ax2.text(7.2, TAU_STALL_NOM * RMS_FAIL_THRESHOLD + 0.06, "50% RMS Overheat Limit (1.50 N·m)", ha="right", fontsize=8, color=C_IDEAL)

    # Annotate measured RMS torque & RMS joint speed of ideal vs robust gaits
    def _rms_omega(trace_dict: dict) -> float:
        q = np.asarray(trace_dict["qpos"])[:, 7:19]
        dq = np.diff(q, axis=0) / 0.02
        return float(np.sqrt(np.mean(dq ** 2, axis=0)).max())

    ideal_w = _rms_omega(sim.rollout(ideal_cpg, seconds=4.0, fault=FaultConfig.ideal(), seed=0, record_trace=True)["trace"])
    robust_w = _rms_omega(t_robust_15a["trace"])
    ideal_rms = report["controllers"]["ideal_cmaes"]["single_factor"]["ideal"]["max_rms_load"] * TAU_STALL_NOM
    robust_rms = report["controllers"]["robust_cmaes"]["monte_carlo_lipo_15a"]["mean_max_rms"] * TAU_STALL_NOM
    ax2.scatter([ideal_w], [ideal_rms], color=C_IDEAL, s=65, zorder=5)
    ax2.annotate(f"Ideal CMA-ES (outside 7.4V curve!)\nRMS {ideal_rms/TAU_STALL_NOM:.1%}, {ideal_w:.1f} rad/s", xy=(ideal_w, ideal_rms), xytext=(3.55, 2.02),
                 arrowprops=dict(arrowstyle="->", color=C_IDEAL, lw=1.4), fontsize=8.0, color=C_IDEAL, fontweight="bold")
    ax2.scatter([robust_w], [robust_rms], color=C_ROBUST, s=65, zorder=5)
    ax2.annotate(f"Robust CMA-ES (inside 6.0V curve)\nRMS {robust_rms/TAU_STALL_NOM:.1%}, {robust_w:.1f} rad/s", xy=(robust_w, robust_rms), xytext=(4.35, 0.22),
                 arrowprops=dict(arrowstyle="->", color=C_ROBUST, lw=1.4), fontsize=8.0, color=C_ROBUST, fontweight="bold")

    ax2.set_xlabel("Joint Angular Speed |ω| (rad/s)")
    ax2.set_ylabel("Available Motoring Torque τ (N·m)")
    ax2.set_title("DC Servo Torque–Speed Droop & Thermal Margin")
    ax2.set_xlim(0.0, 7.4)
    ax2.set_ylim(0.0, 3.25)
    ax2.grid(True)
    ax2.legend(loc="upper right", fontsize=7.6, frameon=True)

    fig.tight_layout()
    _save_fig_webp(fig, FIGS_DIR / "actuator-physics-traces.webp")


def main() -> None:
    ideal_cpg, ideal_meta = FourierGaitCPG.load(REPORTS_DIR / "ideal_gait.json")
    robust_cpg, robust_meta = FourierGaitCPG.load(REPORTS_DIR / "robust_gait.json")
    report = json.loads((REPORTS_DIR / "stress_test_results.json").read_text(encoding="utf-8"))

    render_rollout_filmstrip(ideal_cpg, robust_cpg)
    render_single_factor_ablation(report)
    render_monte_carlo_and_search(ideal_meta, robust_meta, report)
    render_actuator_physics_traces(ideal_cpg, robust_cpg, report)


if __name__ == "__main__":
    main()
