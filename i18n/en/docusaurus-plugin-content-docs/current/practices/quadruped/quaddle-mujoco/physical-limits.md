---
title: "Appendix C: Physical Limits & Model Bounds"
sidebar_position: 98
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Consolidated reference of verified geometric unreachability, dynamic stunt limits, passive-spring approximations, wheel ratchet behavior, and simulator version notes for Petoi Quaddle."
---

# Appendix C: Physical Limits & Model Bounds

Under unmodified MuJoCo physics and zero artificial base forces, this appendix consolidates every hard physical boundary and modeling approximation measured across the course.

## 1. Verified Mechanism & Dynamics Limits \{#hard-limits}

| Boundary | Measured Evidence | Engineering Handling |
| :--- | :--- | :--- |
| **Flat supine flip unreachable** | Lying flat on its back (`up = -1.0`, `z = 14.2 mm`), sweeping all four servos across `[-1.2, 1.2] rad` leaves every wheel at least **`11.3 mm`** off the floor (zero leg contact); inertial whipping yields `max(up + 1) = 0.0002` | `krc` flags `unreachable_supine` and stops thrashing while recovering **5/5** reachable fall poses |
| **Dynamic bursts ≠ 360° flips** | Under `kp = 0.15`, `±1.2 rad`, `±0.245 N·m`, `kjumpSlide/kbf/kff/kflipRoll` achieve `30–85 ms` flight or high-pitch surges (`dq = 11.4–18.0 rad/s`, above the `10 rad/s` walking limit) and land upright, without completing 360° somersaults | Documented honestly as burst stunts rather than full somersaults |
| **Wheel ratchet & asymmetric yaw** | Simulation wheel feet deliver strong forward propulsion yet slow weak-side continuous large-angle turns (`~5°/s`); early spherical-foot models capped at `~14 mm/s` | Unified VLA uses duty-asymmetric turns (`0.6–1.2 rad/s`, `~2.6 cm` radius); hardware OpenCat provides native `kbwF` reverse |
| **Unsolved rough/running targets** | Original `±3 mm` rough terrain (`5.76 mm` adjacent jumps) and `≥0.1 m/s` aerial running fail strict `dq ≤ 10 rad/s` gates | Failure videos and JSON metrics preserved in [Ch 3](./experiments) and [Appendix A](./optimization) |

## 2. Simulation Approximations Requiring Hardware Calibration \{#model-approximations}

1. **Passive elastic support**: Modeled via uncalibrated torsional joint springs (preload, stiffness curve, and hysteresis unmeasured).
2. **Actuator dynamics**: Nominal `kp = 0.15`, `kv = 0.006`, `±0.245 N·m` without measured serial latency, gear backlash, or battery voltage sag (for a white-box CPU ablation showing how these actuator imperfections break walking gaits, see [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/)).
3. **Privileged simulation channels**: 44D stairs lookahead (Ch 5), VLA `state[6:8]` `bearing/dist` (Ch 6–8), and Harness ideal relocalization fix (Ch 9–10) must be replaced with overhead or onboard vision on hardware (see [Chapter 12](./sim2real-acceptance)).

## 3. Cross-Engine & Version Notes \{#version-notes}

| Factor | Notes | Practice |
| :--- | :--- | :--- |
| **Browser WASM 3.16 vs Python MuJoCo** | Browser runs `@mujoco/mujoco@3.16.0` WASM; local RL/Harness verified on MuJoCo 3.16.0; earlier GPU VLA workbench ran MuJoCo 3.8.1 | Always log MuJoCo version and `models/scene.xml` SHA-256 (`10d1990f12c2dc79b739b67203422ff8a0090a01e424dacf780b9a03d6015b83`) |
| **GPU non-determinism** | Even with fixed PyTorch flow-matching seeds, CUDA kernels introduce `±1` episode variance over 20 episodes (e.g., 17/17/16) | Evaluate over 20 episodes across multiple runs with safety margin |
| **Non-interchangeable observation dims** | 32D starter, 44D stairs, 52D command, 36D/60D terrain PPO, and archived `cs123` vs unified `quaddle-mujoco` v5 VLA datasets cannot be mixed | Bind every checkpoint to `metadata.json` hashes |
