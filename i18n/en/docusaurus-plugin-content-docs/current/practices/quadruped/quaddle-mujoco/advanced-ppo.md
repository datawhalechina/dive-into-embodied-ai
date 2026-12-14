---
title: "5. Advanced RL: 52D Multi-Command & 44D 4mm Stair-Climbing PPO"
sidebar_position: 6
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Scale residual PPO to 52D multi-command switching (15/15 zero falls) and 44D 4 mm × 3 stair climbing (5/9 → 9/9 pass), with bit-exact training/deployment parity."
---

# 5. Advanced RL: 52D Multi-Command & 44D 4mm Stair-Climbing PPO

Chapter 4 covered straight flat-ground walking. Real usage breaks controllers in two harder regimes: **rapid switching across diverse gait commands** and **perturbed micro-stair climbing** where parametric gaits drift past `25°` yaw or exceed the `10 rad/s` joint-speed limit.

## Bit-Exact Training/Deployment Parity \{#parity}

A classic RL failure mode is a policy that passes inside its training wrapper yet wobbles or falls inside the main controller. `Phase1SkillController` (`controller_skills.py`) guarantees **`max|Δqpos| = 0.00e+00`** bit-for-bit parity through two strict rules:
1. Query the residual policy **before** advancing gait phase inside `_compute_base_u()`;
2. Read body-local linear and angular velocities via MuJoCo's `mj_objectVelocity(..., flg_local=1)`.

## Practice 1: 52D Command-Conditioned Residual PPO \{#command-ppo}

`command_rl_env.py` augments proprioception with skill-class and command encodings (52D total) while keeping the same `±0.12 rad` residual envelope. Trained for **802,816 steps** on 8 CPU workers:

| Metric | Parametric Base | 52D Hybrid Residual PPO | Outcome |
| :--- | :---: | :---: | :--- |
| Single-skill physical pass (17 skills) | 17 / 17 | **17 / 17** | Zero regression on all hard constraints |
| Single-skill reward wins | 2 / 17 | **15 / 17** | Mean reward `7.8813 → 8.0934` |
| 15 randomized multi-command switches | — | **15 / 15 (0 falls)** | Smooth transitions across gaits & spins |

## Practice 2: 44D Stairs Residual PPO (5/9 → 9/9) \{#stairs-ppo}

Under identical physical limits (`±0.245 N·m`, `dq ≤ 10 rad/s`, `max_yaw < 25°`, zero body hits), the parametric `kqStep` baseline passes only `5/9` cases. `stairs_rl_env.py` builds a **44D observation** with local step-height lookahead and randomizes step height (`2/3/4 mm`), initial yaw, lateral offset, and friction (`0.85–1.15`). After **704,512 steps**, the hybrid policy achieves **9/9 PASS**:

| Test case | Base `kqStep` (5/9) | 44D Stairs PPO (9/9) | Height climbed | Max yaw | Peak joint speed |
| :--- | :--- | :--- | ---: | ---: | ---: |
| `2mm × 3` nominal | ❌ yaw `26.12°` | ✅ pass (`1.410 m`) | `6.0 mm` | `16.55°` | `9.14 rad/s` |
| `3mm × 3` nominal | ✅ pass (`1.229 m`) | ✅ pass (`1.410 m`) | `9.0 mm` | `13.39°` | `9.10 rad/s` |
| `4mm × 3` nominal | ✅ pass (`1.227 m`) | ✅ pass (`1.288 m`) | `12.0 mm` | `12.61°` | `8.46 rad/s` |
| `4mm × 3` yaw `+3°` | ✅ pass (`1.048 m`) | ✅ pass (`1.215 m`) | `12.0 mm` | `15.09°` | `8.45 rad/s` |
| `4mm × 3` yaw `-3°` | ❌ yaw `27.20°` | ✅ pass (`1.289 m`) | `12.0 mm` | `15.34°` | `8.52 rad/s` |
| `4mm × 3` lat `+5 mm` | ❌ speed `11.18` | ✅ pass (`1.296 m`) | `12.0 mm` | `14.09°` | `8.67 rad/s` |
| `4mm × 3` lat `-5 mm` | ✅ pass (`1.215 m`) | ✅ pass (`1.207 m`) | `12.0 mm` | `14.29°` | `9.21 rad/s` |
| `4mm × 3` friction `×0.9` | ✅ pass (`1.173 m`) | ✅ pass (`1.241 m`) | `12.0 mm` | `13.63°` | `8.97 rad/s` |
| `4mm × 3` friction `×1.1` | ❌ speed `10.20` | ✅ pass (`1.267 m`) | `12.0 mm` | `15.53°` | `8.96 rad/s` |

:::caution[Honest Boundary: Privileged Terrain Lookahead]

The 44D stairs policy consumes simulator-provided local step elevation lookahead and ground-truth state without real depth perception; `4 mm × 3` steps are scaled micro-quadruped benchmarks rather than household stairs.

:::

## When RL Does Not Pay Off \{#when-rl-fails}

Knowing when to stop adding RL steps is equally vital: on original `±3 mm` random rough ground (adjacent jumps up to `5.76 mm`), curriculum PPO continuation remained stuck at `0.302 m` (target `1.04 m`), and on high-cadence stepping ([Appendix A](./optimization)), redesigning the steering feedback beat 131k steps of running PPO. Always fix structural base-controller flaws before layering residual RL.

## Reproduction Commands \{#reproduce}

```bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_command_ppo.py \
  --steps 800000 --envs 8 --seed 42 --output outputs/command_ppo_final
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python evaluate_command_ppo.py \
  --model outputs/command_ppo_final
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_stairs_ppo.py \
  --steps 700000 --envs 8 --seed 78 --output outputs/stairs_ppo_v2
.venv-rl/bin/python launch.py --script play_controller.py --scene stairs_up
```

With the low-level stack (L0–L2) complete, move to **Module 3**: [Chapter 6: VLA Hierarchy & Data Engineering](./vla-data).
