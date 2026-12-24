---
title: "2. Gaits & 46-Skill Controller Deck: Gamepad State Machine & Skill Contract"
sidebar_position: 3
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Reproduce all 46 Petoi Quaddle controller commands, OLED expressions, 48-step macro recording, and the unified low-level Skill Contract in MuJoCo and the browser, connecting to Chapter 5 residual PPO."
---

# 2. Gaits & 46-Skill Controller Deck: Gamepad State Machine & Skill Contract

import QuaddleSimulator from '@site/src/components/QuaddleSimulator';

After establishing stable standing and walking in Chapter 1, this chapter builds the **L1 Classical Control & Skill Primitive Layer**. Following the [official Petoi Quaddle Controller guide](https://guide.petoi.com/product/quaddle-under-construction/control-and-program/controller), we bring **all 46 motion and posture commands**, **simulated OLED eye colors and moods**, **48-step `Program` macro recording**, and the **Q34B / Q37 / BM769 button state machine** into the unmodified MuJoCo closed-loop model (`models/scene.xml`), establishing the unified discrete skill contract (`forward / steer_L / steer_R / stop` plus posture and recovery tokens) shared by **VLA (Chapters 6–8)**, **Embodied Harness (Chapters 9–10)**, and the **OpenCat hardware bridge (Chapter 11)**.

Every controller writes strictly four thigh position targets clipped to `[-1.2, 1.2] rad`—never external base forces or floating-base state writes—and preserves the original default `gait.json`. As in earlier chapters, these checks verify the simulation model under documented nominal and perturbed cases; they do not certify uncalibrated physical hardware.

## Live Browser Deck: 46 Commands & Bluetooth Gamepad \{#live-simulator}

<QuaddleSimulator defaultTab="pad" />

Once loaded, alongside the original Classic Walk and Stop & Stand controls, the Petoi controller deck provides four tabs:

- **Pad & Postures**: 8-direction left-stick locomotion and in-place spin (`kwkF`/`kbkF`/`kwkL`/`kwkR`/`kbkL`/`kbkR`/`kvtL`/`kvtR`/`kup`), single-button postures and closed-loop recovery (`khi`/`krest`/`kpd`/`calib`/`krc`), plus a continuous 2D right-stick pitch/roll pad (`body_pose`).
- **Gaits & Combos (26)**: Phase-1 crawl, trot, and sideways combos plus all Phase-2 extended gaits, rhythmic dance (`kqDance`), and step-climbing gaits (`kqStepHalf`/`kqStep`).
- **Stunts & OLED**: Front handstand (`khds`), hind-leg biped stand (`kqBiped`), dynamic burst stunts (`kjumpSlide`/`kbf`/`kff`/`kflipRoll`), and the `LT + Right Stick` 7-color OLED eye and mood/listening/talking controls.
- **Gamepad & Macro**: Native Web Gamepad API support for physical Bluetooth/USB controllers (including automatic Q37 `A↔B`/`X↔Y` face-button remapping and safe `kup` on disconnect), plus the 48-step `Program` macro recorder/player and `Copy` shortcut.

## Hybrid Control Architecture & State Machine \{#architecture}

To cover 46 distinct behaviors on a four-actuator passive-linkage quadruped while supporting smooth mid-motion transitions and terrain adaptation, the stack is split into three layers:

| Layer | Python module | Browser WASM module | Responsibility |
| --- | --- | --- | --- |
| Gamepad semantics | `gamepad_mapper.py` | `web/gamepad.mjs` | Q34B/Q37/BM769 mapping, 8-dir/4-dir hysteresis (0.50/0.30), hold-before-stick combos, `LT` screen suppression, 48-step macro, `Copy`, disconnect `kup` |
| Parametric skill engine | `controller_skills.py` + `reference/skills_phase2.json` | `web/skills.mjs` + `skills_phase2.json` | 100 Hz joint-only control supporting `posture`, `body_pose`, `keyframe`, `gait`, and IMU-aware `recovery`, with neutral staging and slew-rate limits |
| Residual PPO | `command_rl_env.py` (52D) & `stairs_rl_env.py` (44D) | `web/command_ppo.onnx` (94 KB, active at 100 Hz in `/simulation`) | Learns bounded `[-0.12, +0.12] rad` state-feedback residuals for multi-command switching and 4 mm × 3 stair climbing |

**Exact training/deployment parity**: `Phase1SkillController` queries the optional residual policy before advancing phase in `_compute_base_u()` and reads body-local angular velocity via `mj_objectVelocity(..., flg_local=1)`, verifying `max|Δqpos| = 0.00e+00` bit-for-bit parity between training and deployment.

## Phase 1: 22 Core Skills & Multi-Command Residual PPO \{#phase1}

Phase 1 implements all core single-button postures (`kup`, `calib`, `krest`, `khi`, `kpd`), continuous right-stick `body_pose`, 8-direction walking and in-place spin, and crawl/trot/sideways combos (22 motion skills total). Full metrics are archived in `reports/phase1_controller_skills.json`.

![Phase 1 core controller skills keyframe overview](@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-skills-grid.webp)

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-showcase.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

- **25/25 checks pass** (7 gamepad state-machine unit tests, 22 single-skill validations, and cross-skill transition suites): zero artificial forces, linkage closure `< 2 mm`, actuator torque `< 0.245 N·m`, driven joint peak speed `≤ 10 rad/s`, and zero body hits for upright skills.
- **Measured highlights (6 s gaits / full posture cycles)**: `kwkF` `+0.423 m`, `kbkF` `-0.552 m`, `kwkL` `+112.9°`, `kwkR` `-117.0°`, `kvtL` `+378.9°` within `3.2 cm` radius, `khi` lifts the front-left paw `33.6 mm` and returns automatically to `kup`, and `body_pose` spans `16.3°` pitch and `26.0°` roll.
- **52D Command-Conditioned Residual PPO (802,816 steps)**: Both Base and Hybrid PPO achieve **17/17 physical pass** across locomotion/stand tokens; Hybrid PPO wins **15/17 single-skill comparisons** (mean reward `7.8813 → 8.0934`) and passes **15/15 randomized multi-command switching runs with 0 falls**.

## Phase 2: 24 Extended Gaits, Stunts, Recovery & Stairs \{#phase2}

Phase 2 completes all remaining 24 commands from the Petoi controller specification. Full verification is archived in `reports/phase2_controller_skills.json` (**25/25 checks pass**).

![Phase 2 extended gaits, stunts, recovery, and 4 mm stairs overview](@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-skills-grid.webp)

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-showcase.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

| Group | Command tokens | Measured simulation results | Notes |
| --- | --- | --- | --- |
| Extended straight & specialty gaits | `kpaceF`, `kbdF`, `ktiptoeF`, `kmarchF`, `kdragWkF`, `kslide`, `kqFrontScoot`, `kbackScoot`, `kglide` | 6 s forward progress `0.247–0.647 m`, `kbackScoot` `-0.615 m`; all `bh = 0`, `dq ≤ 9.49 rad/s` | `kslide` height std `1.05 mm`; `kmarchF` peak foot lift `24.2 mm` |
| Tri-cat, spin2 & choreography | `ktriCatF/L/R`, `kvt2L/R`, `kqDance` | `kvt2L` `+434.7°`, `kvt2R` `-480.9°`; `kqDance` rhythmic pitch/roll with `bh = 0`, `dq = 8.88 rad/s` | All pass strict speed and zero-contact criteria |
| High-dynamic balance poses | `khds` (handstand), `kqBiped` (biped stand) | `khds` nose-down `-49.5°`, rear pair lifted `64.3 mm` (`dq = 9.30`); `kqBiped` nose-up `+46.7°`, front pair lifted `108.1 mm` (`dq = 7.96`) | Both auto-return cleanly to `kup` (`end_up = 0.992`) |
| Dynamic burst stunts | `kjumpSlide`, `kbf`, `kff`, `kflipRoll` | `kjumpSlide` `85 ms` aerial flight; `kbf` `+89.8°` pitch surge; `kff` `-74.9°` dive; `kflipRoll` `30 ms` aerial roll hop (`-77.6°`) | Native `±0.245 N·m` torque, `< 2 mm` closure, upright landing, but above the `10 rad/s` walking speed cap (see limits below) |
| Closed-loop recovery | `krc` | Belly-flat, `krest`, `kpd` side-slump, `-65°` nose-down, `+45°` butt-sit: **5/5 pass** (`dq ≤ 7.49 rad/s`) | Flat supine flip triggers explicit reachability guard |
| Step climbing | `kqStepHalf`, `kqStep` | `kqStepHalf` climbs 4 mm × 1 step; `kqStep` + 44D stairs PPO passes **9/9** across 2/3/4 mm stairs and perturbations | See comparison table below |

### 4 mm × 3 Stair Climbing: Parametric Gait vs Residual PPO \{#stairs-ppo}

Keeping the unmodified model dynamics and strict acceptance limits (`±0.245 N·m`, `dq ≤ 10 rad/s`, `max_yaw < 25°`, `bh = 0`), we first searched a parametric `kqStep` gait (`5/9` pass) and then trained a 44D stairs residual PPO policy (704,512 steps, `residual_scale = 0.12 rad`, randomized across 2/3/4 mm step heights, initial yaw, lateral offsets, and `0.85–1.15` friction), raising the suite to **9/9 PASS**:

| Case | Base `kqStep` (5/9) | Hybrid Stairs PPO (9/9) | Climbed height | PPO max yaw | PPO peak joint speed |
| --- | --- | --- | ---: | ---: | ---: |
| `2mm × 3` nominal | ❌ yaw `26.12°` | ✅ pass (`1.410 m`) | 6.0 mm | `16.55°` | `9.14 rad/s` |
| `3mm × 3` nominal | ✅ pass (`1.229 m`) | ✅ pass (`1.410 m`) | 9.0 mm | `13.39°` | `9.10 rad/s` |
| `4mm × 3` nominal | ✅ pass (`1.227 m`) | ✅ pass (`1.288 m`) | 12.0 mm | `12.61°` | `8.46 rad/s` |
| `4mm × 3` yaw `+3°` | ✅ pass (`1.048 m`) | ✅ pass (`1.215 m`) | 12.0 mm | `15.09°` | `8.45 rad/s` |
| `4mm × 3` yaw `-3°` | ❌ yaw `27.20°` | ✅ pass (`1.289 m`) | 12.0 mm | `15.34°` | `8.52 rad/s` |
| `4mm × 3` lat `+5 mm` | ❌ overspeed `11.18` | ✅ pass (`1.296 m`) | 12.0 mm | `14.09°` | `8.67 rad/s` |
| `4mm × 3` lat `-5 mm` | ✅ pass (`1.215 m`) | ✅ pass (`1.207 m`) | 12.0 mm | `14.29°` | `9.21 rad/s` |
| `4mm × 3` friction `×0.9` | ✅ pass (`1.173 m`) | ✅ pass (`1.241 m`) | 12.0 mm | `13.63°` | `8.97 rad/s` |
| `4mm × 3` friction `×1.1` | ❌ overspeed `10.20` | ✅ pass (`1.267 m`) | 12.0 mm | `15.53°` | `8.96 rad/s` |

Note: the 44D stairs residual policy observes simulator-provided local step elevation lookahead and ground-truth state without onboard perception, and 4 mm × 3 steps are scaled exploratory benchmarks for this micro-quadruped rather than household stairs. For full environment details, domain randomization, and training breakdowns of the 52D and 44D PPO policies, see [Chapter 5: Advanced RL](./advanced-ppo).

### Verified Physical & Geometric Boundaries \{#recovery-and-limits}

With unmodified physics and zero artificial forces, the experiments also establish three clear model boundaries:

1. **Flat supine self-righting (`up = -1.0`, `z = 14.2 mm`) is geometrically unreachable**: across the entire `[-1.2, 1.2] rad` actuator range of `scene.xml`, the lowest wheel point stays at least **`11.3 mm`** above the floor with zero leg-ground contacts, and full-speed inertial leg whipping yields `max(up + 1) = 0.0002`. `krc` explicitly flags `unreachable_supine` instead of thrashing, while recovering 5/5 reachable faults cleanly.
2. **Dynamic burst stunts are not full 360° somersaults**: under `kp = 0.15`, `±1.2 rad` position limits, and `±0.245 N·m` nominal torque, `kjumpSlide`, `kbf`, `kff`, and `kflipRoll` achieve vigorous airborne/pitch bursts (`dq = 11.4–18.0 rad/s`, exceeding the conservative `10 rad/s` walking rule) and land upright on all four legs, but cannot complete a 360° mid-air flip.
3. **Simulation-to-hardware gap**: springs remain uncalibrated passive torsional approximations, servo backlash/latency are unmodeled, and the browser defaults to the deterministic `skills_phase2.json` library. Hardware transfer requires calibrating springs, friction, joint limits, and firmware timing.

## Local Reproduction & Training Commands \{#reproduce}

From `codes/practices/quadruped/quaddle-mujoco/` (after pulling Git LFS meshes and installing `.venv-rl` per the [introductory page](./)):

```bash
# 1. Interactive MuJoCo viewer (all 46 commands, macros, OLED HUD, optional residual PPO)
.venv-rl/bin/python launch.py --script play_controller.py
# Launch on the 4 mm x 3 stairs scenario
.venv-rl/bin/python launch.py --script play_controller.py --scene stairs_up

# 2. Run deterministic Phase 1 (25/25) and Phase 2 (25/25) validation suites
.venv-rl/bin/python validate_skills.py
.venv-rl/bin/python validate_phase2.py

# 3. Retrain 52D multi-command residual PPO (800k steps) and 44D stairs PPO (700k steps)
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_command_ppo.py \
  --steps 800000 --envs 8 --seed 42 --output outputs/command_ppo_final
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_stairs_ppo.py \
  --steps 700000 --envs 8 --seed 78 --output outputs/stairs_ppo_v2
```

From the repository root, run `npm run check:quaddle-web` to validate the classic 60-second walk, all 46 browser skills, directional/recovery checks, and the JavaScript gamepad state machine inside real `@mujoco/mujoco@3.16.0` WebAssembly. See [Appendix C: Physical Limits & Model Bounds](./physical-limits) for a consolidated boundary reference, and continue to [Chapter 3: Multi-Terrain Benchmarks & Diagnostics](./experiments).
