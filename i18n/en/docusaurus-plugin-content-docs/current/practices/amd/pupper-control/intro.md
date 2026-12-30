---
title: "Explore the Pupper Quadruped"
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Flagship AMD-track project: dual-track experiments on Pupper covering RL locomotion policies and Vision-Language-Action (VLA) intelligence, including architecture overview, verified baselines, and ROCm troubleshooting."
---

# Explore the Pupper Quadruped

This is the **flagship project of the AMD track**. Centered on the same Pupper quadruped, it organizes two experimental tracks that can be completed independently or in sequence: first train a stable locomotion policy on a hybrid CPU physics + AMD GPU PPO architecture, then connect visual perception and natural-language commands to robot motion through a bounded Skill interface.

`AMD`　`Pupper`　`RL Locomotion`　`VLA`

## Dual-Track System Architecture {#architecture}

The diagram below connects the prerequisite CS123 foundations, the empirically verified **Pupper Locomotion training and evaluation track**, and the **Pupper VLA upper-level track** specified as an interface design contract:

```mermaid
flowchart TB
    subgraph BASE["Prerequisites (CS123)"]
        M["pupper_v3.xml and PD / FK & IK"]
    end

    subgraph LOCO["Track 1: Pupper Locomotion (Empirically Verified)"]
        ENV["8-Process CPU MuJoCo 3.7.0 (250 Hz / dt=4 ms)"]
        PPO["SB3 PPO MLP [256, 256] (R9700 ROCm cuda:0 / 50 Hz)"]
        CKPT["pupper_ppo.zip (48-dim obs -> 12-dim PD residuals)"]
        ENV -->|"obs / reward"| PPO
        PPO -->|"12-dim residual actions"| ENV
        PPO --> CKPT
    end

    subgraph SKILL["Skill Abstraction Boundary (Design Contract)"]
        API["observe / walk / turn / stop / get_state"]
    end

    subgraph VLA["Track 2: Pupper VLA (Interface Spec, No Measured Latency Yet)"]
        PER["RGB Camera Perception and Target Localization"]
        LLM["Natural Language Parsing and Task Planning"]
        ESTOP["Timeout / Fault / E-Stop Bypass (stop)"]
        PER --> LLM
        LLM -->|"structured skill calls"| API
        ESTOP -.->|"highest-priority preemption"| API
    end

    M --> ENV
    M --> PER
    CKPT -->|"wrapped as locomotion backend"| API
    API -->|"bounded (vx, vy, wz)"| ENV
```

> **Evidence Boundary**: The **Locomotion track** includes Radeon AI PRO R9700 (2026-08-11) measurements; the **VLA track** is currently an interface design and experimental roadmap specification with **no measured inference latency** (ms), FPS, or end-to-end task success rate yet.

## Two Experimental Tracks {#tracks}

| Track | Core Question | Main Deliverables | Current Verification Status |
| :--- | :--- | :--- | :--- |
| [Pupper Locomotion \| RL Locomotion Policy](./locomotion) (currently in Chinese) | How to train Pupper to track velocity commands stably | PPO policy, training curves, velocity-tracking and robustness experiments | Verified on R9700 (`v3 precision` composite score `84.48`) |
| [Pupper VLA \| Vision-Language-Action Intelligence](./vla) | How to enable Pupper to execute tasks autonomously from vision and language | Layered VLA pipeline, Skill contracts, end-to-end task demo | Interface design specification (no measured latency figures yet) |

### Pupper Locomotion | RL Locomotion Policy {#track-locomotion}

Built on MuJoCo `3.7.0` (8-process parallel CPU simulation, 250 Hz physics step), Gymnasium, and Stable-Baselines3 PPO (AMD ROCm `cuda:0`, 50 Hz control step, two-layer 256-unit MLP), covering 48-dim observations, 12-dim PD residual actions, 12 reward terms, and a fixed 15-episode velocity-tracking benchmark.

[Enter Pupper Locomotion](./locomotion) (currently in Chinese)

### Pupper VLA | Vision-Language-Action Intelligence {#track-vla}

Connects visual perception, natural-language understanding, and bounded locomotion skills around the canonical demo "find the red ball and walk to it," focusing on skill input/output/timeout/degradation contracts and layered fault isolation.

[Enter Pupper VLA](./vla)

## Verified Locomotion Baselines and Boundaries {#verified-baselines}

The quantitative baselines below trace strictly to [Pupper Locomotion](./locomotion) (currently in Chinese) and `codes/practices/amd/cs123/6.rl_pupper/TRAINING_REPORT.md` (measured 2026-08-11 on Radeon AI PRO R9700 `gfx1201` 32 GiB, ROCm/HIP `7.0.51831`, PyTorch `2.10.0+rocm7.0`, MuJoCo `3.7.0` CPU):

| Version / Stage | Env Steps and Wall Time | Fixed 15-Ep Composite | Survival / Completion | Error and Attitude Summary | Role and Known Limitations |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **`v1` smoke baseline** | `3M` steps | `58.97` | `83.4%` | High exploration; no fine eval | Pipeline connectivity check only |
| **`v2 stable`** | `20M` steps (~`53m 32s`) | `81.09` | `100% / 100%` | Overall linear velocity RMSE `0.101 m/s` (translation `0.139 m/s`, yaw `0.130 rad/s`, mean tilt `2.47°`) | Stable PPO baseline configuration |
| **`v3 precision`** | `+10M` steps from `v2` (~`24m 08s`; ~`77m 40s` combined) | **`84.48`** (`82.28` at `+5M`) | **`100% / 100%`** (15/15) | Overall linear velocity RMSE **`0.062 m/s`** (translation **`0.080 m/s`**, yaw `0.151 rad/s`, mean tilt `3.45°`) | Current best; `outputs/` not committed, reproduce or supply weights |

**Velocity-tracking and deployment boundaries** (must be understood before reproduction or VLA integration):

| Scenario / Dimension | Measured Behavior | Engineering Constraint |
| :--- | :--- | :--- |
| **Mid/high-speed forward** (`vx = 0.4 / 0.5 / 0.6 m/s`) | `vx=0.5` mean **`0.507 m/s`**; stable tracking at `0.4 / 0.6` | Reliable forward operating band for the `walk` skill |
| **Low-speed deadband** (`vx = 0.2 m/s`) | **Still tends to stand in place** | Upper-level skills must not assume linear response at `0.1–0.2 m/s`; future work needs denser low-speed sampling or start-up rewards |
| **Backward / lateral / yaw** | `vx=-0.3 → -0.336`, `vy=0.3 → 0.350`, `wz=0.8 → 0.736 rad/s` | Slight overshoot in backward/lateral motion; slight under-tracking in yaw |
| **Composite score & Sim2Real** | Composite score is an internal checkpoint-ranking metric | **No Domain Randomization, foot contact forces, or history frames**; restricted to deterministic flat simulation, never deploy directly to hardware |
| **End-to-end VLA pipeline** | No measured latency, FPS, or success rate yet | Measure on target hardware and fill in the [Tri-Rate Edge Architecture: Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) |

## Common Troubleshooting (ROCm / HIP / Permissions / EGL) {#troubleshooting}

| Symptom / Misdiagnosis | Root Cause | Diagnosis and Fix |
| :--- | :--- | :--- |
| **`torch.version.hip` is `None`** | CPU or CUDA PyTorch build was installed | Verify working directory `codes/practices/amd/cs123`, `pyproject.toml`, and `pytorch-rocm` index, then rerun `uv sync --frozen` |
| **`torch.cuda.is_available()` is `False`** | Missing driver, device nodes, or group membership | Check `ls -l /dev/kfd /dev/dri/renderD*`, `rocminfo`, and `groups` (must include `render`, `video`); never mask permissions with `sudo` |
| **Logs print `cuda:0`, mistaken for NVIDIA CUDA** | PyTorch ROCm intentionally reuses the `torch.cuda` API | Verify `torch.version.hip` is non-empty and `torch.version.cuda` is `None`; never pass `torch.device("rocm")` |
| **Wrong GPU selected on multi-GPU or iGPU host** | Confusion between physical and visible device indices | Prepend `HIP_VISIBLE_DEVICES=0` and verify with `torch.cuda.get_device_name(0)` |
| **Low GPU utilization** | MuJoCo sampling runs on CPU and the policy is a small `[256, 256]` MLP | Expected behavior; monitor total env-step FPS and `require_rocm_device()` instead of inflating network width |
| **Silent CPU fallback running slowly for hours** | Script misconfigured with `device="auto"` | Keep the explicit `require_rocm_device()` probe in `train.py` / `evaluate.py` so it fails fast on error |
| **Headless GIF rendering fails** | Missing display server; EGL graphics stack is separate from HIP compute | Set `MUJOCO_GL=egl`; if errors persist, inspect system Mesa / AMDGPU graphics libraries separately |

## Scope Boundaries and Prerequisites {#prerequisites}

This project focuses on training, inference, and complete experimentation on AMD platforms, and does not repeat **PD control, forward/inverse kinematics, or Pupper modeling and assembly**. If you have not completed those fundamentals yet, start with [Build a Quadruped from Scratch](/docs/practices/quadruped/cs123/intro) (Ch. 0–5 translated; Ch. 6–8 currently in Chinese) and [Policy Training Basics](/docs/practices/quadruped/cs123/rl-gait) (currently in Chinese). Subsequent experiments reuse Pupper's simulation model, low-level control interfaces, visual perception, and language control directly.

## Recommended Learning Order {#learning-order}

1. Complete the prerequisite tutorials and confirm that the Pupper model and low-level control run properly;
2. Enter [Pupper Locomotion](./locomotion) (currently in Chinese) to reproduce the HIP self-check, `v2 stable` / `v3 precision` training, and the fixed 15-episode benchmark;
3. Enter [Pupper VLA](./vla) to connect perception and language understanding to locomotion skills around bounded Skill contracts;
4. Record complete training, inference, and fault-degradation results on the AMD platform (logging VLA latencies per the [Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template)).

Both tracks can also be studied independently. If you already have a working locomotion policy or skill interface, you can start directly with the VLA track.

## Project Deliverables and Cross-Module Links {#deliverables}

After completing the project, retain at least the following artifacts:

- A reproducible AMD platform environment and run record (including `training_config.json` and `rocm-smi` / HIP self-checks);
- A Pupper locomotion policy capable of tracking velocity commands alongside a fixed 15-episode `benchmark_final.json`;
- A Skill interface specification with parameter bounds, timeouts, and fallback actions;
- A complete demo combining vision, language, and action along with documented failure cases;
- Training curves, evaluation metrics, rollout animations, and notes on key technical decisions.

**Further Reading**: [AMD Track Overview](/docs/practices/amd/intro) · [Go2 MJX Locomotion Overview](/docs/practices/amd/unitree-rl-mjx) · [Controllers Overview](/docs/foundations/controllers/intro) · [PPO Algorithm](/docs/foundations/rl-for-robotics/ppo) · [VLA Series Guide](/docs/foundations/vla/vla-intro) · [RUA Runtime and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Quadruped Sim2Sim Validation Roadmap](/docs/practices/quadruped/sim2sim/placeholder)
