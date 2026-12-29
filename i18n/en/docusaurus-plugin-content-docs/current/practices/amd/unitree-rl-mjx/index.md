---
title: "Go2 Locomotion | MJX (ROCm / CUDA)"
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Unitree Go2 reinforcement learning locomotion control based on MuJoCo MJX / JAX: a single codebase supporting both AMD ROCm and NVIDIA CUDA training, exporting ONNX directly into the unmodified official C++ simulation and deployment stack."
---

# Go2 Locomotion | MJX (ROCm / CUDA)

This project ports Unitree's official RL training suite `unitree_rl_mjlab` (originally dependent on CUDA-only MuJoCo Warp) to **MuJoCo MJX / JAX**, enabling **a single training codebase and dependency lockfile** to train with consistent convergence on both **AMD ROCm** and **NVIDIA CUDA** GPUs, and loading the exported ONNX policy directly into the **unmodified official C++ deployment and Sim2Sim stack**.

`Unitree Go2`　`MJX`　`JAX`　`AMD ROCm`　`CUDA`　`Sim2Sim`

:::tip[Try the Trained Go2 Policy with Zero Setup]
Do not want to configure a local environment first? Head straight to the [Online Simulation Lab](/simulation), switch to **Unitree Go2**, and experience the 50 Hz PPO walking policy exported from this repository in your browser via keyboard or touch controls.
:::

## Highlights and Two-Generation Software Stack Baselines {#highlights}

The source code lives under `codes/practices/amd/unitree-rl-mjx/`, aligned term-by-term with upstream reference commit `unitree_rl_mjlab@1425b15f`, and currently covers the **Go2 flat-ground velocity-tracking** task. Because the host toolchain has evolved from ROCm 7.2.4 to ROCm 10.1 / 10.2, the table below explicitly separates the **two software stack generations and two evaluation scopes** to prevent conflated comparisons:

| Software Stack / Hardware Generation | OS and Core Dependencies | Parallel Envs and Peak VRAM | Full 984M-Step Wall Time / Throughput | Evaluation Results and Scope |
| :--- | :--- | :--- | :--- | :--- |
| **Gen-1 \| ROCm 7.2.4** (AMD R9700, `gfx1201`) | Ubuntu 24.04, `jax==0.11.0`, `jax-rocm7-plugin==0.11.0`, `mujoco==3.11.0`, requires `XLA_FLAGS=--xla_gpu_enable_command_buffer=` | `4096` envs; peak ~**4.6 GB** | `seed0` archive `wall_s: 28,285.8 s` (~**7.86 h**; 3-seed mean `28,326.2 s` ≈ **7.87 h**, steady-state median **35.2k steps/s**) | `metrics.jsonl` final **`51.20`** (`seed0`); `eval.json` 32-ep deterministic holdout **`58.81`** (`lin_vel_error_mean=0.2260 m/s`, `ang_vel_error_mean=0.0749 rad/s`, survival `1.0`) |
| **Gen-1 \| CUDA 12** (NVIDIA A40 / RTX 3090) | `jax==0.11.0`, `mujoco==3.11.0` (RTX 3090 archived for env throughput benchmarks) | `4096` envs; peak ~**1.5 GB** | A40 `seed0` archive `wall_s: 21,117.8 s` (~**5.87 h**; 3-seed mean `19,664.3 s` ≈ **5.46 h**, steady-state median **51.4k steps/s**) | `metrics.jsonl` final **`51.34`** (`seed0`); `eval.json` 32-ep deterministic holdout **`58.82`** (`lin_vel_error_mean=0.2220 m/s`, `ang_vel_error_mean=0.0700 rad/s`, survival `1.0`) |
| **Gen-2 \| ROCm 10.1.0** (AMD R9700, `gfx1201`) | Ubuntu 26.04.1 LTS, AMD `whl-next` feed `jax==0.11.1+rocm10.1.0` | `4096` envs (short-budget check, not full run) | `--num-timesteps 20971520` (executed `22,413,312` steps) in **`835.7 s`** (~**58.3k steps/s**) | Training eval return `-10.65` → **`39.80`** (ep len `972.5 / 1000`); ONNX max err **`1.13e-6`**; 20 s walk **`7.77 m`** (mean `up_z` `0.9965`) |
| **Gen-2 \| ROCm 10.2.0** (AMD R9700, `gfx1201`) | Ubuntu 26.04.1 LTS, AMD `whl-next` feed `jax==0.11.2+rocm10.2.0` | `4096` envs (same computation graph; no separate Gen-2 peak VRAM entry) | Full 984M steps measured **`16,136 s`** (~**4.48 h**, **62.4k steps/s**, **1.76×** speedup vs. ROCm 7.2.4 ~7.9 h) | Training eval final **`51.20`** (ep len `1000 / 1000`); ONNX max err **`1.91e-6`** (mean `up_z` `0.9995`); full unit suite **`64 passed, 5 skipped`** |

> **Evidence Traceability and Scope Boundaries**:
> - All Gen-1 archived data come from `codes/practices/amd/unitree-rl-mjx/benchmarks/results/` (`train-go2-r9700-full-seed0..2/`, `train-go2-a40-full-seed0..2/`, and `2026-08-10-walltime-decomposition.json`). Any GPU with **8 GB VRAM** can complete a full training run.
> - Gen-2 ROCm 10.1 / 10.2 figures trace to measured logs recorded in [1. Environment Setup and Hardware Constraints](/docs/practices/amd/unitree-rl-mjx/environment-setup#local-install) (currently in Chinese). Because the repository has not yet archived a standalone `eval.json` from `benchmarks/eval_policy.py` on Gen-2, its `51.20` return must only be compared apples-to-apples against Gen-1 `metrics.jsonl` final **`51.20`**—never mixed with the `58.81 / 58.82` from 32-episode `eval.json`.
> - The repository ships a pretrained artifact `policies/go2/velocity/v0/` (containing `exported/policy.onnx` and `params/deploy.yaml`, without `params.bin`), derived from `train-go2-r9700-full-seed1/params.bin` (`eval.json` linear velocity error `0.216 m/s`, export parity `max |JAX - ONNX| = 1.67e-06`), letting you jump straight into Sim2Sim without training.
> - For closed-loop comparisons in the official C++ deployment stack, see [3. ONNX Export and Official-Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results) (currently in Chinese) (`sim2sim-go2-v1/`): forward `vx=1.0` shifts from `0.930` in MJX to **`0.847`**, lateral `vy=0.4` drops from `0.296` to **`0.182`**, and in-place yaw `wz=0.8` drops from `0.805` to **`0.410`**.

## End-to-End Architecture: MJX Training → ONNX Export → Official C++ Deployment Stack {#architecture}

The diagram below shows the full dataflow from MJCF assets, MJX/JAX parallel training, and the `gfx1201` workaround layer to the ONNX numerical parity gate and the unmodified official C++ deployment stack:

```mermaid
flowchart LR
    subgraph ASSETS["1. Assets and Physics Env"]
        XML["go2.xml + 16 .obj meshes"]
        ENV["Go2VelocityFlat (200 Hz physics / 50 Hz policy)"]
        XML --> ENV
    end

    subgraph TRAIN["2. GPU Parallel Training (ROCm / CUDA)"]
        PATCH["Substrate workarounds (_device_put_replicated / _safe_permutation / command_buffer=)"]
        PPO["brax PPO (4096 parallel / 984M steps / ADAPTIVE_KL)"]
        OUT["Artifacts (params.bin / metrics.jsonl / trajectory.npz / run.json)"]
        ENV --> PPO
        PATCH --> PPO
        PPO --> OUT
    end

    subgraph EXPORT["3. ONNX Export and Parity Gate"]
        ONNX["build_policy_onnx (baked Sub/Div / batch=1 / opset 17)"]
        CFG["deploy_config (generates deploy.yaml and joint_ids_map)"]
        GATE["verify_export (256 samples max abs(JAX - ONNX) <= 1e-5)"]
        OUT --> ONNX
        ENV --> CFG
        ONNX --> GATE
        CFG --> GATE
    end

    subgraph DEPLOY["4. Unmodified Official C++ Stack (Linux)"]
        POL["policies/go2/velocity/v* (ONNX + deploy.yaml)"]
        CTRL["go2_ctrl (onnxruntime / 1 kHz PD / FSM)"]
        DDS["DDS loopback (-n lo)"]
        SIM["unitree_mujoco (MuJoCo 3.3.6 bridge + FIFO gamepad)"]
        GATE -->|"passes gate"| POL
        POL --> CTRL
        CTRL <--> DDS
        DDS <--> SIM
    end
```

## Tutorial Roadmap {#roadmap}

Follow these 3 steps in order to complete environment setup, GPU parallel training, and cross-simulator closed-loop validation:

| Chapter | Core Content |
| :--- | :--- |
| [1. Environment Setup and Hardware Constraints](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) | Install ROCm 7.2.4 / 10.1 / 10.2, CUDA, or CPU backends via `uv`, fetch Go2 visual meshes with SHA-256 verification, and review `gfx1201` constraints and VRAM requirements |
| [2. Train the Go2 Velocity Policy](/docs/practices/amd/unitree-rl-mjx/training) | `rsl_rl ↔ brax` PPO configuration mapping, substrate workaround mechanisms, two-generation stack wall-time and evaluation comparison, offline GIF rendering, and training troubleshooting |
| [3. ONNX Export and Official-Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) | Export ONNX and run numerical parity contract checks, build unmodified official `unitree_mujoco` and `go2_ctrl` C++ stacks, test via FIFO headless gamepad, and compare steady-state tracking errors |

## Repository Layout {#repo-layout}

```text
codes/practices/amd/unitree-rl-mjx/
├── src/unitree_rl_mjx/   # Environment, task configs, training entrypoints (with workarounds), and policy export
├── tests/                # CPU-runnable pytest suite (checkpoint-dependent tests auto-skip when absent)
├── benchmarks/           # Throughput / convergence / sort-defect / Sim2Sim benchmarks and published results/
├── policies/go2/velocity/# Pretrained artifact v0/ (policy.onnx + deploy.yaml + EXPORT.md)
├── notebooks/            # End-to-end one-click demo notebook (go2_training_demo.ipynb)
└── scripts/              # fetch_go2_meshes.sh, setup_rocm.sh / setup_cuda.sh / setup_cpu.sh
```

## Common ROCm and Hardware Troubleshooting {#troubleshooting}

| Symptom / Error | Root Cause | Verified Resolution |
| :--- | :--- | :--- |
| **Numerical `NaN` mid-training on `gfx1201`** | Enabling XLA command buffers on RDNA4 triggers numerical corruption | Pass `export XLA_FLAGS=--xla_gpu_enable_command_buffer=` explicitly on every ROCm training command |
| **Divergence or duplicate indices at custom `--num-envs` in `4608–16384`** | `gfx1201` 1-D sort emitter has a race defect in this range | Keep the default **`4096`**, or use `≥ 32768` (routes to `hipCUB`); the training entrypoint includes `_safe_permutation` as a safeguard |
| **Silent CPU fallback on Ubuntu 26.04 + ROCm 10.1/10.2** | System replaces legacy `librocm_smi64.so.1` with `libamd_smi.so`, which PyPI `jax-rocm7-plugin` cannot load | Export `/opt/rocm/core-10.2/lib` into `LD_LIBRARY_PATH` and install `jax >= 0.11.1` plus matching `jax-rocm10-plugin` / `jax-rocm10-pjrt` from AMD's `whl-next` feed (provides `hipsolver_potrf_ffi` for MJX Cholesky) |
| **Wrong GPU selected on multi-GPU/iGPU host or permission denied** | Unsupported integrated GPU `gfx1036` picked up, or user lacks `render` / `video` group membership | Set `HIP_VISIBLE_DEVICES=0`, inspect `/dev/kfd`, `/dev/dri/renderD*`, and user groups; never mask permissions with `sudo` |
| **Segfault during consecutive large-batch recompilations in one process** | Repeated large-batch XLA recompilations can trigger a HIP queue segfault | Benchmark scripts use a fresh subprocess per batch size and periodic queue draining; normal single training runs are unaffected |
| **Missing `.obj` meshes when loading the environment** | The repository does not distribute the ~27 MB set of 16 Go2 visual meshes directly | Run `bash scripts/fetch_go2_meshes.sh` inside `codes/practices/amd/unitree-rl-mjx/` (SHA-256 verified) |
| **`export.install` refuses installation with parity failure** | `verify_export` detected `max |JAX - ONNX| > 1e-5` across 256 representative observations | Verify that `params.bin` matches the current `rl_cfg.py` network architecture and `env_cfgs.py` observation order; never bypass the check |
| **VRAM usage jumps to ~75% immediately at startup** | JAX XLA preallocates a memory pool by default (this is not the actual 4.6 GB peak) | Export `XLA_PYTHON_CLIENT_PREALLOCATE=false` when sharing the GPU or monitoring true peak VRAM |

## Further Reading and Cross-Module Links {#further-reading}

- **Cross-Module Comparison**: Return to [AMD Track Overview](/docs/practices/amd/intro) · Compare against the CPU-physics hybrid architecture in [Explore the Pupper Quadruped](/docs/practices/amd/pupper-control/intro)
- **Foundations**: [Controllers Overview](/docs/foundations/controllers/intro) · [PPO Algorithm](/docs/foundations/rl-for-robotics/ppo)
- **Cross-Engine Sim2Sim**: [Quadruped Sim2Sim Validation Roadmap](/docs/practices/quadruped/sim2sim/placeholder) · [Flamingo ONNX Export and MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese)
- **Edge Deployment and Safety**: [Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) (including the [Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template)) · [RUA Runtime and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- **Zero-Setup Demo**: [Online Simulation Lab: Try Unitree Go2](/simulation)
