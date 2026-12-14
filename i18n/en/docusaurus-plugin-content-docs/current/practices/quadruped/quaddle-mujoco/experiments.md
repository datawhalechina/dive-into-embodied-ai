---
title: "3. Multi-Terrain Benchmarks & Failure Diagnostics"
sidebar_position: 4
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Quantify Petoi Quaddle across stop-and-turn, slopes, stairs, rough ground, and running candidates, learning single-variable failure diagnosis."
---

# 3. Multi-Terrain Benchmarks & Failure Diagnostics

How far can four servos go? This chapter upgrades from "it walks" to **quantitative engineering acceptance**: first review what passes and what fails under strict thresholds, inspect side-by-side recordings, and replay single-variable ablations yourself. Install `.venv` and `.venv-rl` from the [overview](./index.md#安装和运行) first.

:::info Extended Notes

This chapter establishes the multi-terrain baseline and failure diagnostics. For the 3.34 Hz high-cadence steering study (`2/6 → 6/6`) and unresolved rough/running bottlenecks, see [Appendix A: High-Cadence Walk & Bottlenecks](./optimization). For the 44D residual PPO policy that raises 4 mm × 3 stair ascent to `9/9`, see [Chapter 5: Advanced RL](./advanced-ppo).

:::

## Current Multi-Terrain Matrix

**Passes in documented simulation setups: flat walk, stop-go-turn, 3°/5° slopes, 4 mm descent, graded rough ground (≤ 2 mm steps). Unsolved or unstable under base tuning: 2 mm / 4 mm ascent, ±3 mm random rough ground, aerial running.**

| Scenario | Motion | Result | Notes |
| :--- | :--- | :--- | :--- |
| Flat ground | Forward walk | ✅ OK | Sustains walk and completes test course |
| Flat ground | Stop, restart & turn | ✅ OK | Passes 10 perturbed replays (feedback control, not PPO) |
| 3° / 5° uphill | Climb along slope | ✅ OK | Completes slope test without body hits |
| 3° downhill | Descend slope | ✅ OK | Passes posture and joint-speed gates |
| 4 mm × 3 steps | Stair descent | ✅ OK | Passes after +6% cadence and heading gain tuning |
| Graded rough (≤ 2 mm) | Forward walk | ✅ OK | Adjacent and boundary step deltas capped at 2 mm |
| 2 mm × 3 steps | Stair ascent | ⚠️ Unstable | Passes nominal start; fails `+3°` initial yaw (`32.97° > 25°`) |
| Random rough (±3 mm) | Forward walk | ❌ Fail | Too slow (`0.296–0.302 m` vs `1.04 m` goal) even after continuation |
| Flat ground | Aerial running | ❌ Fail | Speed `0.0456 m/s < 0.1 m/s` and joint peak `10.36 > 10 rad/s` |
| 4 mm × 3 steps | Stair ascent (base) | ❌ Fail | Insufficient propulsion & yaw limit exceeded (solved in Ch 5 with 44D PPO) |

## Recorded Comparisons & Failure Analysis

### Flat Stop, Restart & Heading Turn

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/interaction.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/interaction.webp').default} style={{width: '100%', maxWidth: 720}} />

Uses support-pose stopping, bounded heading integration, and 10°/s target heading ramps across 10 verified replays (walking arcs, not in-place spins).

### 4 mm × 3 Stair Descent: Before vs After Tuning

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/down-before.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/down-before.webp').default} style={{width: '100%', maxWidth: 720}} />

Before tuning (`-3°` yaw, `0.9×` friction): stops short at `0.705 m` (target `0.72 m`).

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/down-after.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/down-after.webp').default} style={{width: '100%', maxWidth: 720}} />

After +6% cadence and heading tuning: reaches `0.738 m` cleanly within posture and joint-speed limits.

### 2 mm × 3 Stair Ascent: Sensitivity to `+3°` Initial Yaw

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/stairs-nominal.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/stairs-nominal.webp').default} style={{width: '100%', maxWidth: 720}} />

Nominal start passes (`0.910 m`, `24.32°` max yaw), yet shifting initial heading by just `+3°` drives max yaw to `32.97°` (limit `25°`):

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/stairs-yaw.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/stairs-yaw.webp').default} style={{width: '100%', maxWidth: 720}} />

### Rough Terrain (±3 mm Original vs ≤ 2 mm Graded) & Aerial Running

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/rough-original.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/rough-original.webp').default} style={{width: '100%', maxWidth: 720}} />

Original `±3 mm` random heightfield (up to `5.76 mm` adjacent jumps): only `0.296 m` (continuation reaches `0.302 m`). Changing the terrain to ≤ 2 mm graded steps lets the exact same policy reach `1.449 m`—proving why controlled ablations must separate terrain changes from policy improvements:

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/rough-graded.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/rough-graded.webp').default} style={{width: '100%', maxWidth: 720}} />

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/running.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/running.webp').default} style={{width: '100%', maxWidth: 720}} />

The running candidate produces 14 flight phases yet fails both minimum speed (`0.0456 < 0.1 m/s`) and peak joint velocity (`10.36 > 10 rad/s`).

## Reproduce a Multi-Scenario Baseline Locally

From `codes/practices/quadruped/quaddle-mujoco/` using `.venv-rl`:

```bash
.venv-rl/bin/python baseline.py --verify-only
.venv-rl/bin/python baseline.py --case flat
.venv-rl/bin/python baseline.py --case stairs_down
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python baseline.py --case all
MUJOCO_GL=egl .venv-rl/bin/python baseline.py --case interaction --video
```

For residual PPO foundations and why observation interfaces (`32D`, `44D`, `52D`, `36D/60D`) must never be mixed, continue to [Chapter 4: Residual PPO Foundations](./residual-ppo).
