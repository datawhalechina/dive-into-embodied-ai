---
title: "Petoi Quaddle From Zero to One: Control, VLA & Harness"
sidebar_position: 1
displayed_sidebar: practicesQuaddleCourseSidebar
description: "A 12-chapter full-stack embodied AI course built on the four-servo Petoi Quaddle quadruped: closed-chain modeling, 46 controller skills, residual PPO, 10GB SmolVLA, Embodied Harness, and OpenCat bridge."
---

# Petoi Quaddle From Zero to One: Control, VLA & Harness

import QuaddleSimulator from '@site/src/components/QuaddleSimulator';

How far can you take a desktop quadruped with only **four active servos**? Built on [Petoi's official Quaddle model](https://huggingface.co/petoi/quaddle), this course takes you bottom-up through a complete, reproducible embodied AI stack: **closed-chain MJCF modeling → 46 controller skills → residual PPO (multi-command & 4 mm stairs) → 10GB-VRAM SmolVLA navigation → Embodied Harness fault tolerance & VLA-in-Harness → OpenCat Sim2Real preparation**.

Every chapter runs on the same unmodified MuJoCo closed-loop model (`codes/practices/quadruped/quaddle-mujoco/models/scene.xml`) and shares one clean skill contract. Try the live browser simulator first, then pick the learning track that matches your hardware.

**petoi at family** · [Home simulation lab](/docs/practices/quadruped/petoi-at-family) · [Scout hardware test plan](/docs/practices/quadruped/petoi-at-family/scout)

## 30-Second Live Browser Demo: Real-Time MuJoCo WASM \{#live-demo}

<QuaddleSimulator />

Click **Load live simulator**—the viewport auto-focuses so you can immediately steer with `WASD` / arrow keys, try **Classic Walk**, and explore all **46 official controller commands** in the **Petoi Controller Deck** below (8-way walking, wave/handstand/biped stand, continuous right-stick pitch/roll posture, simulated OLED eyes, 48-step `Program` macro recorder, and native Bluetooth/USB gamepad support).

- **Stop & Stand** keeps gravity and ground contacts active; **Pause physics** freezes the simulation world.
- The page runs official `@mujoco/mujoco` 3.16.0 WebAssembly in a background worker using the exact same MJCF and skill tables as the local Python stack—no backend server and no pre-baked animation playback.

<details>
<summary>Expand recorded native demo video (reference output)</summary>

<video controls playsInline preload="metadata" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/quaddle-walking.mp4').default} style={{width: '100%'}} />

</details>

## Five-Layer Embodied Stack: How Control, RL, VLA & Harness Connect \{#architecture}

Rather than scattering disconnected scripts across separate demos, the course builds one robot system from L0 to L4, where each layer communicates strictly through an explicit contract:

```mermaid
flowchart TB
    L4["L4 Embodied Harness & Agent: Task State Machine / Evidence Gates / Fault Injection / Pluggable LLM / VLA-in-Harness"]
    L3["L3 VLA Policy Layer (10 Hz): SmolVLA 450M + 8.2x Cached Fine-Tuning + Temporal Ensembling"]
    L2["L2 Residual RL Layer (100 Hz): Residual PPO (±0.12 rad) for Multi-Command Switching & 4mm Stairs"]
    L1["L1 Classical Control & Skill Primitives (50-100 Hz): Independent-Clock CPG / 46 Controller Skills / Safe Stop"]
    L0["L0 Robot & Digital Twin (1 kHz): Official URDF -> MuJoCo Closed-Chain Model / Browser WASM / OpenCatBridge"]

    L4 -->|"Invoke Skills & Verify Frame Age / Pose"| L3
    L4 -->|"Call Deterministic Skills & Safe Stop"| L1
    L3 -->|"Unified Skill Tokens: forward / steer_L / steer_R / stop"| L1
    L2 -->|"Bounded Joint Residuals"| L1
    L1 -->|"Sim: 4 Servo Targets / Real: OpenCat Tokens"| L0
```

This hierarchy directly answers three practical embodied AI questions:
1. **Why polish low-level primitives first?** With one servo per leg, passive four-bar linkages, and omni-wheel feet, physical contact fidelity and reliable turning/stopping primitives set the ceiling for both RL and VLA.
2. **Why add an Embodied Harness on top of VLA?** Fine-tuning SmolVLA on a 10GB GPU with Temporal Ensembling reaches **90%** on L2 single-step navigation, yet scaling end-to-end data 3× still fails on L3 obstacle avoidance (10%) and L4 conditional composition (0%). Wrapping the frozen L2 VLA as a Skill inside a Harness raises L3/L4 to **80% / 85%** and eliminates false completions under odometry drift, stale frames, and blocked corridors.
3. **How does Sim2Real stay clean?** Because upper layers emit unified discrete skill tokens, simulation routes them to MuJoCo CPG/PPO while hardware routes them to OpenCat firmware via `OpenCatBridge`—no architectural rewrite required.

## Three Learning Tracks \{#tracks}

| Track | Hardware & Compute | Recommended Chapters | Deliverables |
| :--- | :--- | :--- | :--- |
| **Track A · CPU & Systems Engineering** | Any macOS / Linux laptop (no GPU) | Ch 0–3, 9–10 (expert skill), 11 (dry-run) | Closed-chain modeling, 46-skill validation, multi-terrain diagnostics, 30-run Harness fault injection & HTML trace replay |
| **Track B · Full-Stack Embodied AI** | Linux + ≥10GB NVIDIA GPU | Ch 0–10 + Appendices A–C | Residual PPO (52D multi-command & 9/9 4mm stairs), 10GB SmolVLA + 8.2× cached training, L1–L4 milestones & **VLA-in-Harness** |
| **Track C · Hardware Handover Prep** | Track A/B + Petoi Quaddle + camera | Ch 0–12 | `OpenCatBridge` throttling/watchdog/estop, system-ID calibration tables, vision localization replacement & 4-gate acceptance |

## Course Map (12 Chapters + 3 Lab-Note Appendices) \{#syllabus}

| Module | Chapter | Focus | Verified Milestone / Artifact |
| :--- | :--- | :--- | :--- |
| **Module 1 · Modeling & Control** | [1. Digital Twin & Closed-Chain Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling) | Official URDF → MuJoCo closed chain, `ctrl=0` stance, infinite ground | 30 s zero-warning stand, closure `< 2 mm` |
| | [2. Gaits & 46-Skill Controller Deck](/docs/practices/quadruped/quaddle-mujoco/controller-skills) | Independent-clock CPG, gamepad state machine, 46 skills & Skill Contract | Phase 1 (25/25) & Phase 2 (25/25) pass |
| | [3. Multi-Terrain Benchmarks & Diagnostics](/docs/practices/quadruped/quaddle-mujoco/experiments) | Flat stop-go, slopes, steps, rough ground, running criteria & failure analysis | 7 base passes + JSON & video failure logs |
| **Module 2 · Residual RL** | [4. Residual PPO Foundations & Baselines](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) | 32D `QuaddleResidualEnv`, 8 reward terms & zero-residual baseline discipline | End-to-end train, save, reload & randomized eval |
| | [5. Advanced RL: Multi-Command & 4mm Stairs](/docs/practices/quadruped/quaddle-mujoco/advanced-ppo) | 52D command PPO, 44D stair PPO & bit-exact `max\|Δqpos\|=0` parity | 15/15 switching 0 falls; 4mm×3 stairs **5/9 → 9/9** |
| **Module 3 · VLA Policies** | [6. VLA Hierarchy & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) | 10Hz/50Hz/1kHz stack, expert collection, rear oversampling & LeRobot v3.0 | Unified `quaddle-mujoco` v5 expert 21/21 |
| | [7. SmolVLA Fine-Tuning & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) | 10GB frozen-backbone fine-tuning, 8.2× embedding cache & Temporal Ensembling | L1 **100%**; L2 nav 30% → **90% (18/20)** |
| | [8. VLA Ceilings & Task Decomposition](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) | End-to-end 3× data ceiling, obstacle reflex & deterministic orchestrator | L3 avoidance 10% → **80%**; L4 0% → **85%** |
| **Module 4 · Embodied Harness** | [9. Harness Architecture & 5-Layer Roles](/docs/practices/quadruped/quaddle-mujoco/robot-harness) | LLM / Agent / Harness / Skill / Controller boundaries & independent verifier | `fixed` vs `step` vs `event` trade-offs |
| | [10. Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) | 30-run drift/stale/blocked benchmark, pluggable OpenAI LLM & VLA-in-Harness | `event` 8/8 zero false completions; live VLA guard |
| **Module 5 · Sim2Real Prep** | [11. OpenCat Protocol & Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) | Sim-vs-real gap, OpenCat tokens, `OpenCatBridge` watchdog/estop & trace replay | Hardware-free `--selftest` & trace dry-run |
| | [12. System ID, Localization & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | Latency/drift calibration, overhead/onboard vision replacement & 4-gate rollout | Lab-ready calibration & acceptance package |
| **Appendix · Lab Notes** | [Appendix A: High-Cadence Walk & Bottlenecks](/docs/practices/quadruped/quaddle-mujoco/optimization) | 3.34 Hz steering optimization (2/6 → 6/6) & unsolved terrain/running bounds | Frozen 6/6 evaluation & 73-run archive |
| | [Appendix B: VLA Negative Results & Speed Ceiling](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) | Arc-gear failure, 6 falsified OOD levers, K/V cache & CUDA graphs rejections | Negative-result evidence archive |
| | [Appendix C: Physical Limits & Model Bounds](/docs/practices/quadruped/quaddle-mujoco/physical-limits) | Supine `11.3 mm` unreachability proof, burst stunts vs 360° flips, version notes | Consolidated honesty boundaries |

## Unified Workspace & Environment Setup \{#安装和运行}

All course code is consolidated under **`codes/practices/quadruped/quaddle-mujoco/`** (earlier `cs123/7.quaddle-mjcf` and `vla/quaddle-data` directories remain archived for historical reference only). STL meshes are tracked via Git LFS—pull real binary files from the repository root first:

```bash
git lfs pull --include="codes/practices/quadruped/quaddle-mujoco/models/assets/**"
cd codes/practices/quadruped/quaddle-mujoco
```

Install only the isolated environment(s) needed for your track:

| Environment | Lockfile | Chapters | Setup command |
| :--- | :--- | :--- | :--- |
| `.venv` | `requirements.lock` | Ch 1–3, 9–11 (CPU physics, 46 skills, Harness, OpenCat) | `uv venv --python 3.12 .venv && uv pip sync --python .venv/bin/python requirements.lock` |
| `.venv-rl` | `requirements-rl.lock` | Ch 4–5 (Residual PPO + multi-terrain baselines; also runs Ch 9–11 Harness) | `uv venv --python 3.12 .venv-rl && uv pip sync --python .venv-rl/bin/python requirements-rl.lock` |
| `codes/practices/vla/act` | `uv.lock` (LeRobot 0.6.1 + CUDA) | Ch 6–8, 10 (SmolVLA data, fine-tuning & GPU eval) | `cd ../../vla/act && uv sync --frozen` |

Verify your local setup with a quick smoke run:

```bash
# macOS viewer (Linux: .venv/bin/python run_sim.py --mode walk)
./run.command --mode walk
# Headless 30 s stand & sway check
.venv/bin/python run_sim.py --validate --duration 30
```

Continue to [Chapter 1: Digital Twin & Closed-Chain Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling).
