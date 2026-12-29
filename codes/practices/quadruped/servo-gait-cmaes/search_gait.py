"""CPU parallel CMA-ES gait search on Pupper v3 (ideal-only vs fault-aware robust).

Usage:
    # 1. Naive ideal-world search (fast in ideal sim, fragile under real servo faults)
    python search_gait.py --mode ideal --seed 0 --out reports/ideal_gait.json

    # 2. Fault-aware multi-round robust search (survives droop/delay/backlash/nudge + stays cool)
    python search_gait.py --mode robust --seed 0 --out reports/robust_gait.json
"""

from __future__ import annotations

import argparse
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from cmaes import CMAES
from gait_cpg import (
    PARAM_LOWER,
    PARAM_UPPER,
    FourierGaitCPG,
    initial_trot_seed,
)
from servo_model import (
    BATTERY_PRESETS,
    RMS_WARN_THRESHOLD,
    FaultConfig,
    PupperServoSim,
)

# Worker-local simulator instance to avoid reloading XML every rollout
_WORKER_SIM: PupperServoSim | None = None


def _get_sim() -> PupperServoSim:
    global _WORKER_SIM
    if _WORKER_SIM is None:
        _WORKER_SIM = PupperServoSim()
    return _WORKER_SIM


def _eval_candidate(task: tuple[np.ndarray, str, float, float, int, int]) -> float:
    params, mode, severity, seconds, n_worlds, seed_base = task
    sim = _get_sim()
    cpg = FourierGaitCPG(params)

    if mode == "ideal":
        res = sim.rollout(cpg, seconds=seconds, fault=FaultConfig.ideal(), seed=seed_base)
        # Pure ideal-world speed maximization: intentionally ignores thermal load and faults
        # to illustrate why naive sim optimization breaks under real servo imperfections.
        fit = 2.0 * res["speed_x"] - 0.15 * abs(res["lateral_y"]) / seconds
        if res["fell"]:
            fit -= 4.0 * (1.0 - res["alive_time"] / seconds) + 2.0
        return float(fit)

    # Fault-aware robust objective: evaluate across multiple perturbed worlds + thermal & stability penalties
    rng = np.random.default_rng(seed_base)
    world_scores = []
    worst_rms = 0.0
    for w in range(n_worlds):
        fault = (
            FaultConfig.ideal()
            if (w == 0 and severity < 0.35)
            else FaultConfig.sample_perturbed(rng, severity=severity, battery=BATTERY_PRESETS["lipo_15a"])
        )
        res = sim.rollout(cpg, seconds=seconds, fault=fault, seed=seed_base + 31 * (w + 1))
        # Reward steady, controlled forward progress up to a sensible speed target (~0.35 m/s)
        # rather than reckless sprinting that cooks servos or topples under latency.
        vx = float(res["speed_x"])
        speed_term = min(vx, 0.45) + 0.15 * max(0.0, vx - 0.45)
        yaw_pen = 0.008 * res["max_yaw_deg"]
        lat_pen = 0.35 * abs(res["lateral_y"]) / seconds
        tilt_pen = 2.5 * max(0.0, 0.94 - res["min_up_z"])
        heat_excess = max(0.0, res["max_rms_load"] - 0.28)
        heat_pen = 14.0 * heat_excess + 30.0 * max(0.0, res["max_rms_load"] - RMS_WARN_THRESHOLD)
        fall_pen = (5.0 + 4.0 * (1.0 - res["alive_time"] / seconds)) if res["fell"] else 0.0
        brownout_pen = 3.0 * res["brownout_count"]

        world_scores.append(2.5 * speed_term - yaw_pen - lat_pen - tilt_pen - heat_pen - fall_pen - brownout_pen)
        worst_rms = max(worst_rms, res["max_rms_load"])

    arr = np.asarray(world_scores, dtype=np.float64)
    reg = 0.02 * float(np.sum(params[:30] ** 2))
    # Combine mean and worst-case world score so no single fault combo kills the gait
    return float(0.55 * arr.mean() + 0.45 * arr.min() - reg)


def run_search(
    mode: str,
    seed: int,
    out_path: Path,
    workers: int | None = None,
    generations: int | None = None,
) -> tuple[FourierGaitCPG, dict]:
    t0 = time.time()
    n_workers = workers or max(1, min(12, (os.cpu_count() or 4) - 1))
    x0 = initial_trot_seed(freq_hz=1.9 if mode == "ideal" else 1.5)
    popsize = 24 if mode == "ideal" else 28
    es = CMAES(x0, sigma=0.18, popsize=popsize, seed=seed, bounds=(PARAM_LOWER, PARAM_UPPER))

    if mode == "ideal":
        schedule = [(generations or 45, 0.0, 6.0, 1)]
    else:
        # Three progressive curriculum stages: mild -> moderate -> full exam-level perturbations
        if generations is not None:
            g1 = max(8, generations // 3)
            g2 = max(8, generations // 3)
            g3 = max(8, generations - g1 - g2)
            schedule = [(g1, 0.45, 5.5, 3), (g2, 0.80, 6.5, 5), (g3, 1.00, 7.5, 6)]
        else:
            schedule = [(24, 0.45, 5.5, 3), (26, 0.80, 6.5, 5), (28, 1.00, 7.5, 6)]

    history = []
    total_rollouts = 0
    gen_idx = 0

    print(f"[{mode}] Starting CPU CMA-ES on Pupper v3 (workers={n_workers}, popsize={popsize}, seed={seed})")
    with ProcessPoolExecutor(max_workers=n_workers) as pool:
        for stage_i, (n_gens, severity, seconds, n_worlds) in enumerate(schedule, start=1):
            if stage_i > 1:
                # Re-center sigma mildly and reset best_f so scores from easier stages don't dominate
                es.sigma = max(es.sigma, 0.09)
                es.best_f = -np.inf
            for _ in range(n_gens):
                gen_idx += 1
                xs = es.ask()
                # Common random numbers across candidates within a generation dramatically cut variance
                gen_seed = seed * 100_000 + gen_idx * 97
                tasks = [(x, mode, severity, seconds, n_worlds, gen_seed) for x in xs]
                fits = np.asarray(list(pool.map(_eval_candidate, tasks)), dtype=np.float64)
                es.tell(xs, fits)
                total_rollouts += len(xs) * n_worlds

                best_now = float(fits.max())
                mean_now = float(fits.mean())
                history.append(
                    {
                        "gen": gen_idx,
                        "stage": stage_i,
                        "severity": severity,
                        "elapsed_s": round(time.time() - t0, 2),
                        "rollouts": total_rollouts,
                        "best_fit": round(best_now, 4),
                        "mean_fit": round(mean_now, 4),
                        "sigma": round(es.sigma, 4),
                    }
                )
                if gen_idx == 1 or gen_idx % 10 == 0 or gen_idx == sum(s[0] for s in schedule):
                    cpg_tmp = FourierGaitCPG(es.best_x)
                    print(
                        f"  gen {gen_idx:3d} (stage {stage_i}, sev={severity:.2f}) | "
                        f"rollouts={total_rollouts:5d} | best={best_now:+.3f} mean={mean_now:+.3f} | "
                        f"freq={cpg_tmp.freq:.2f} Hz | {time.time() - t0:5.1f}s"
                    )

    # Pick better of final distribution mean vs stage best on a fresh 24-world check (robust) or ideal run
    candidates = [es.best_x, es.mean]
    sim = PupperServoSim()
    if mode == "ideal":
        scores = [
            sim.rollout(FourierGaitCPG(c), seconds=8.0, fault=FaultConfig.ideal(), seed=999)["speed_x"]
            - (5.0 if sim.rollout(FourierGaitCPG(c), seconds=8.0, fault=FaultConfig.ideal(), seed=999)["fell"] else 0.0)
            for c in candidates
        ]
        chosen = candidates[int(np.argmax(scores))]
    else:
        scores = [
            _eval_candidate((c, "robust", 1.0, 8.0, 20, seed * 1000 + 7777))
            for c in candidates
        ]
        chosen = candidates[int(np.argmax(scores))]

    elapsed = time.time() - t0
    cpg = FourierGaitCPG(chosen)
    nominal = sim.rollout(cpg, seconds=8.0, fault=FaultConfig.ideal(), seed=0)
    meta = {
        "mode": mode,
        "seed": seed,
        "workers": n_workers,
        "elapsed_seconds": round(elapsed, 2),
        "total_rollouts": total_rollouts,
        "freq_hz": round(cpg.freq, 4),
        "ideal_8s_speed_mps": round(nominal["speed_x"], 4),
        "ideal_8s_distance_m": round(nominal["distance_x"], 4),
        "ideal_8s_fell": nominal["fell"],
        "ideal_8s_max_rms": round(nominal["max_rms_load"], 4),
        "history": history,
    }
    cpg.save(out_path, meta=meta)
    print(
        f"[{mode}] Saved {out_path} in {elapsed:.1f}s ({total_rollouts} rollouts) | "
        f"freq={cpg.freq:.2f} Hz | ideal 8s: {nominal['distance_x']:.2f} m ({nominal['speed_x']:.2f} m/s), "
        f"max_rms={nominal['max_rms_load']:.1%}, fell={nominal['fell']}"
    )
    return cpg, meta


def main() -> None:
    parser = argparse.ArgumentParser(description="CPU CMA-ES gait search for Pupper v3")
    parser.add_argument("--mode", choices=("ideal", "robust"), required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--workers", type=int, default=None)
    parser.add_argument("--generations", type=int, default=None)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    run_search(
        mode=args.mode,
        seed=args.seed,
        out_path=args.out,
        workers=args.workers,
        generations=args.generations,
    )


if __name__ == "__main__":
    main()
