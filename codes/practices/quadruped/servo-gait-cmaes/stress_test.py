"""Unified actuator-perturbation stress-test suite for Pupper v3 gaits.

Compares three controllers under identical MuJoCo 3.x physics:
  1. cs123_trot   : CS123 Ch.5 hand-crafted open-loop trot (floating base, no weld)
  2. ideal_cmaes  : Naive CPU CMA-ES gait optimized only in the ideal world
  3. robust_cmaes : Fault-aware CPU CMA-ES gait trained with servo faults & RMS penalty

Runs:
  - Single-factor ablations (ideal, +droop, +20ms/+40ms delay, +2/+4 deg backlash,
    +70% warm torque, +50% cheap servo, +0.5 low friction, +aged battery, +5A BEC)
  - 100-world Monte Carlo combined perturbation exam (all faults + random 0.25 m/s nudge)
  - Saves structured JSON to reports/stress_test_results.json
"""

from __future__ import annotations

import argparse
import json
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from gait_cpg import CS123HandcraftedTrot, FourierGaitCPG
from servo_model import (
    BATTERY_PRESETS,
    RMS_FAIL_THRESHOLD,
    RMS_WARN_THRESHOLD,
    FaultConfig,
    PupperServoSim,
)

SCRIPT_DIR = Path(__file__).resolve().parent
REPORTS_DIR = SCRIPT_DIR / "reports"

_WORKER_SIM: PupperServoSim | None = None
_WORKER_CONTROLLERS: dict[str, Any] = {}


def _get_worker_sim() -> PupperServoSim:
    global _WORKER_SIM
    if _WORKER_SIM is None:
        _WORKER_SIM = PupperServoSim()
    return _WORKER_SIM


def _load_controller(name: str, ideal_path: Path, robust_path: Path):
    if name not in _WORKER_CONTROLLERS:
        if name == "cs123_trot":
            _WORKER_CONTROLLERS[name] = CS123HandcraftedTrot()
        elif name == "ideal_cmaes":
            cpg, _ = FourierGaitCPG.load(ideal_path)
            _WORKER_CONTROLLERS[name] = cpg
        elif name == "robust_cmaes":
            cpg, _ = FourierGaitCPG.load(robust_path)
            _WORKER_CONTROLLERS[name] = cpg
        else:
            raise ValueError(f"Unknown controller: {name}")
    return _WORKER_CONTROLLERS[name]


def _run_world_task(args: tuple[str, str, str, FaultConfig, float, int]) -> dict:
    ctrl_name, ideal_str, robust_str, fault, seconds, seed = args
    sim = _get_worker_sim()
    ctrl = _load_controller(ctrl_name, Path(ideal_str), Path(robust_str))
    return sim.rollout(ctrl, seconds=seconds, fault=fault, seed=seed)


def single_factor_cases() -> list[tuple[str, str, FaultConfig]]:
    """Deterministic single-factor ablation cases."""
    return [
        ("ideal", "理想仿真（无衰减/延迟/背隙/压降）", FaultConfig.ideal()),
        ("droop_only", "仅加扭矩-转速衰减（ω_nl=7 rad/s）", FaultConfig(enable_droop=True)),
        ("delay_20ms", "仅加 20 ms 控制延迟", FaultConfig(enable_droop=True, delay_steps=1)),
        ("delay_40ms", "仅加 40 ms 控制延迟", FaultConfig(enable_droop=True, delay_steps=2)),
        ("backlash_2deg", "仅加 2° 齿轮背隙 + 0.6° 死区", FaultConfig(enable_droop=True, backlash_deg=2.0, deadband_deg=0.6)),
        ("backlash_4deg", "仅加 4° 齿轮背隙 + 1.0° 死区", FaultConfig(enable_droop=True, backlash_deg=4.0, deadband_deg=1.0)),
        ("torque_70pct", "仅降 70% 扭矩（热衰减）", FaultConfig(enable_droop=True, torque_scale=0.70)),
        ("torque_50pct", "虚标/劣质舵机（50% 扭矩）", FaultConfig(enable_droop=True, torque_scale=0.50)),
        ("friction_0.45", "低摩擦地面（μ=0.45）", FaultConfig(enable_droop=True, friction=0.45)),
        ("nudge_0.25", "侧向推撞（0.25 m/s @ t=4s）", FaultConfig(enable_droop=True, nudge_dv=0.25, nudge_time=4.0, nudge_angle=1.57)),
        ("batt_lipo_15a", "正常供电（2S LiPo + 15A BEC）", FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["lipo_15a"])),
        ("batt_aged", "高内阻低电量电池（6.6V, 0.22Ω）", FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["aged_pack"])),
        ("batt_5a_bec", "过小 BEC 供电（5A 限流掉电）", FaultConfig(enable_droop=True, battery=BATTERY_PRESETS["undersized_bec"])),
    ]


def evaluate_all(
    ideal_path: Path,
    robust_path: Path,
    n_worlds: int = 100,
    seconds: float = 8.0,
    seed: int = 2026,
    workers: int | None = None,
) -> dict:
    n_workers = workers or max(1, min(12, (os.cpu_count() or 4) - 1))
    controllers = ["cs123_trot", "ideal_cmaes", "robust_cmaes"]

    # Sample one shared bank of 100 perturbed worlds (fair paired comparison across controllers)
    rng_healthy = np.random.default_rng(seed)
    worlds_healthy = [
        FaultConfig.sample_perturbed(rng_healthy, severity=1.0, battery=BATTERY_PRESETS["lipo_15a"])
        for _ in range(n_worlds)
    ]
    rng_aged = np.random.default_rng(seed + 101)
    worlds_aged = [
        FaultConfig.sample_perturbed(rng_aged, severity=1.0, battery=BATTERY_PRESETS["aged_pack"])
        for _ in range(n_worlds)
    ]
    rng_bec = np.random.default_rng(seed + 202)
    worlds_bec = [
        FaultConfig.sample_perturbed(rng_bec, severity=1.0, battery=BATTERY_PRESETS["undersized_bec"])
        for _ in range(n_worlds)
    ]

    output: dict[str, Any] = {
        "config": {
            "n_worlds": n_worlds,
            "seconds": seconds,
            "seed": seed,
            "rms_warn_threshold": RMS_WARN_THRESHOLD,
            "rms_fail_threshold": RMS_FAIL_THRESHOLD,
            "pass_rule": "not fell AND distance_x >= max(0.30 * ideal_distance_x, 0.30 m)",
        },
        "controllers": {},
    }

    sim_main = PupperServoSim()
    cases = single_factor_cases()

    with ProcessPoolExecutor(max_workers=n_workers) as pool:
        for ctrl_name in controllers:
            ctrl = _load_controller(ctrl_name, ideal_path, robust_path)
            single_results = {}
            for key, label, fault in cases:
                r = sim_main.rollout(ctrl, seconds=seconds, fault=fault, seed=seed)
                single_results[key] = {
                    "label": label,
                    "distance_x": round(r["distance_x"], 4),
                    "speed_x": round(r["speed_x"], 4),
                    "lateral_y": round(r["lateral_y"], 4),
                    "fell": r["fell"],
                    "alive_time": round(r["alive_time"], 2),
                    "max_rms_load": round(r["max_rms_load"], 4),
                    "hottest_joint": r["hottest_joint"],
                    "peak_current_a": round(r["peak_current_a"], 2),
                    "min_voltage_v": round(r["min_voltage_v"], 2),
                    "brownout_count": r["brownout_count"],
                    "overheated": r["overheated"],
                }

            ideal_dist = max(0.0, single_results["ideal"]["distance_x"])
            dist_floor = max(0.30 * ideal_dist, 0.30)

            def summarize_suite(suite_worlds: list[FaultConfig], suite_seed: int) -> dict:
                tasks = [
                    (ctrl_name, str(ideal_path), str(robust_path), f, seconds, suite_seed + i)
                    for i, f in enumerate(suite_worlds)
                ]
                res_list = list(pool.map(_run_world_task, tasks))
                fell_n = sum(1 for r in res_list if r["fell"])
                walked_n = sum(1 for r in res_list if (not r["fell"]) and (r["distance_x"] >= dist_floor))
                brownout_worlds = sum(1 for r in res_list if r["brownout_count"] > 0)
                dists = np.array([r["distance_x"] for r in res_list], dtype=np.float64)
                rmss = np.array([r["max_rms_load"] for r in res_list], dtype=np.float64)
                min_vs = np.array([r["min_voltage_v"] for r in res_list], dtype=np.float64)
                peak_is = np.array([r["peak_current_a"] for r in res_list], dtype=np.float64)
                mean_rms = float(rmss.mean())
                overheat = max(single_results["ideal"]["max_rms_load"], mean_rms) > RMS_FAIL_THRESHOLD
                if walked_n < int(0.50 * n_worlds) or overheat:
                    verdict = "DOES NOT WALK"
                elif walked_n < int(0.90 * n_worlds) or mean_rms > RMS_WARN_THRESHOLD or brownout_worlds > 0:
                    verdict = "WALKS, WITH PROBLEMS"
                else:
                    verdict = "WALKS"
                return {
                    "worlds": n_worlds,
                    "walked": walked_n,
                    "fell": fell_n,
                    "pass_rate": round(walked_n / n_worlds, 4),
                    "distance_floor_m": round(dist_floor, 4),
                    "median_distance_m": round(float(np.median(dists)), 4),
                    "p10_distance_m": round(float(np.percentile(dists, 10)), 4),
                    "mean_max_rms": round(mean_rms, 4),
                    "p90_max_rms": round(float(np.percentile(rmss, 90)), 4),
                    "median_min_voltage_v": round(float(np.median(min_vs)), 2),
                    "median_peak_current_a": round(float(np.median(peak_is)), 2),
                    "brownout_worlds": brownout_worlds,
                    "overheated": overheat,
                    "verdict": verdict,
                }

            mc_healthy = summarize_suite(worlds_healthy, seed + 10_000)
            mc_aged = summarize_suite(worlds_aged, seed + 20_000)
            mc_bec = summarize_suite(worlds_bec, seed + 30_000)

            output["controllers"][ctrl_name] = {
                "single_factor": single_results,
                "monte_carlo_lipo_15a": mc_healthy,
                "monte_carlo_aged_pack": mc_aged,
                "monte_carlo_5a_bec": mc_bec,
            }
            print(
                f"[{ctrl_name:<12}] ideal={ideal_dist:+.2f}m (RMS {single_results['ideal']['max_rms_load']:.0%}) | "
                f"100w LiPo15A: {mc_healthy['walked']:3d}/100 (fell {mc_healthy['fell']:3d}, med {mc_healthy['median_distance_m']:+.2f}m, RMS {mc_healthy['mean_max_rms']:.0%}) -> {mc_healthy['verdict']} | "
                f"AgedPack: {mc_aged['walked']:3d}/100 | 5A BEC: {mc_bec['walked']:3d}/100"
            )

    return output


def main() -> None:
    parser = argparse.ArgumentParser(description="Run unified actuator stress-test suite on Pupper v3")
    parser.add_argument("--ideal", type=Path, default=REPORTS_DIR / "ideal_gait.json")
    parser.add_argument("--robust", type=Path, default=REPORTS_DIR / "robust_gait.json")
    parser.add_argument("--worlds", type=int, default=100)
    parser.add_argument("--seconds", type=float, default=8.0)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--workers", type=int, default=None)
    parser.add_argument("--out", type=Path, default=REPORTS_DIR / "stress_test_results.json")
    args = parser.parse_args()

    results = evaluate_all(
        ideal_path=args.ideal,
        robust_path=args.robust,
        n_worlds=args.worlds,
        seconds=args.seconds,
        seed=args.seed,
        workers=args.workers,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved stress-test report to {args.out}")


if __name__ == "__main__":
    main()
