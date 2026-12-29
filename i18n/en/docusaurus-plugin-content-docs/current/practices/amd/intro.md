---
title: "AMD projects"
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Practical guide to AMD heterogeneous computing and edge robotics: verified baselines across all 5 projects and 10 subpages on AUP Learning Cloud and Radeon AI PRO R9700, heterogeneous compute stack mapping, tri-rate asynchronous inference architecture integration, common ROCm pitfalls, and learning paths."
---

# AMD Projects

Explore cloud onboarding, reinforcement learning training, imitation learning, and edge robotics deployment workflows on AMD platforms. This track is organized around reproducible end-to-end projects—covering environment setup, numerical parity, physics regression, evaluation, and Sim2Sim closed-loop validation—for readers building from algorithms to robots on the **AMD ROCm and Ryzen AI ecosystem**.

:::caution[Verification Scope & Evidence Discipline]
All quantitative figures on this overview page trace strictly to the archived **AMD Radeon AI PRO R9700 (`gfx1201`, 32 GiB) training/simulation logs** and **AUP Learning Cloud platform reference specifications** in the subpages of this track. **This page contains no unmeasured Ryzen AI NPU, embedded edge device, MIGraphX, or ONNX Runtime edge inference latencies (ms), FPS numbers, quantization accuracy drops, or real-robot experimental results.**

- AUP Learning Cloud is currently in closed beta; hardware SKUs, session limits, storage quotas, and credit rules may change per official announcements.
- ROCm Warp and MuJoCo Warp are experimental branches; single-GPU simulation replays or rising reward curves do not imply compatibility across all Radeon / Instinct models, nor do they substitute for multi-seed robustness or physical safety sign-off.
- When benchmarking latency and jitter on target edge hardware, record actual measurements using the [Tri-Rate Edge Architecture: Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template).
:::

## 1. Project Matrix and Verified Baselines \{#project-matrix}

The table below summarizes the hardware, software stacks, and verified core results across all 5 projects in the AMD track (intended for project selection and reproduction verification; hyperparameters, physics backends, and tasks differ across projects and do not constitute cross-hardware benchmarks):

| Project | Source Directory | Compute Split & Hardware | Software Stack Versions | Verified Core Baselines (Traceable to Subpages) |
| :--- | :--- | :--- | :--- | :--- |
| [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (currently in Chinese) | External open-source platform (AMD Research) | Cloud Ryzen AI APU (reference specs include Max+ 395 / 9 HX 370) | JupyterHub, Code Server, ROCm images | Reference specs: Zen 5 + RDNA 3.5 + XDNA 2 (~50 TOPS); default 20 GB persistent storage (`/home/jovyan`), 20 min default session; **no in-repo NPU inference measurements** |
| [Go2 locomotion · MJX](/docs/practices/amd/unitree-rl-mjx) (currently in Chinese) | `codes/practices/amd/unitree-rl-mjx/` | Full-GPU physics simulation & training; R9700 (`gfx1201`) vs. CUDA A40 / RTX 3090 | ROCm 7.2.4 (`jax-rocm7-plugin==0.11.0`) and ROCm 10.1 / 10.2 (`whl-next` native plugin) | 4096-env peak VRAM: ROCm ~**4.6 GB**, CUDA ~**1.5 GB**; ROCm 7.2.4 full 980M steps ~**7.9 h** (A40 ~**5.5 h**); upgraded **ROCm 10.2.0 + `jax==0.11.2`** measured 984M steps in **16,136 s (4.48 h, 62.4k steps/s, 1.76× speedup)**, final return **51.20**, ONNX max error **`1.91e-6`** (contract `< 1e-5`) |
| [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (currently in Chinese) | `codes/practices/amd/microduck-rl/` | GPU physics simulation (ROCm Warp) + PPO; R9700 (`gfx1201`) | ROCm SDK 7.2.4, PyTorch `2.9.1+rocm7.2.1`, ROCm Warp `1.13.0+rocm.0` (`6530951`), MuJoCo Warp `3.8.1` (`9229bb9`), `mjlab 1.3.0` | Three-layer compatibility fixes; 5 cm drop-ball 200-step dynamic contact regression **`final_z=0.049633, max_contacts=1`**; unit tests **`152 passed`**; fixed `seed=42` two-stage total **1,500 PPO updates** (9,216,000 transitions, wall time **2,215.2 s**), best replay `model_750.pt` (4 s displacement `0.3251 m`, mean `0.0799 m/s`, error `0.0784 m/s`, `termination=0`) |
| [ACT bimanual training · AMD ROCm](/docs/practices/amd/vla-act) (currently in Chinese) | `codes/practices/amd/vla/act/` | BF16 training + MuJoCo EGL closed-loop eval; R9700 (32 GiB) | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`, `triton-rocm==3.6.0`, `lerobot==0.6.1`, TorchCodec `0.10.0` | 50 episodes / 20,000 frames / 50 Hz (`chunk_size=100`); **10,001 steps** (`batch=32`, lr `2e-5`) in **3,028 s** (~50 min 28 s, ~3.35 step/s), peak allocated VRAM **6.10 GiB**, final / min loss `0.1214 / 0.0860`; 20-episode eval success rate **10/20 (50%)**, mean max reward `2.70 / 4.0`, eval time `185.0 s` |
| [Explore the Pupper quadruped](/docs/practices/amd/pupper-control/intro) (currently in Chinese) | `codes/practices/amd/cs123/6.rl_pupper` | 8-process CPU MuJoCo `3.7.0` (250 Hz) + R9700 PPO MLP `[256, 256]` (50 Hz) | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`, SB3, Gymnasium | `v1` (3M steps) `58.97` / 83.4% survival; `v2 stable` (20M steps, ~53 min 32 s) `81.09` / 100% / overall RMSE `0.101 m/s`; `v3 precision` (+10M steps, ~24 min 08 s) composite **`84.48`** / **100%** survival / overall linear velocity RMSE **`0.062 m/s`** (translation `0.080 m/s`, yaw `0.151 rad/s`, mean tilt `3.45°`); VLA track is a skill-interface design roadmap with **no measured latency figures yet** |

:::note[Go2 Training Baseline Scope Note]
The older summary table on the [Go2 locomotion overview page](/docs/practices/amd/unitree-rl-mjx) (currently in Chinese) currently lists only the initial **ROCm 7.2.4 (Ubuntu 24.04) ~7.9 h** baseline, whereas [1. Environment setup & hardware notes](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) and [2. Train the Go2 velocity policy](/docs/practices/amd/unitree-rl-mjx/training) (currently in Chinese) already document the **Ubuntu 26.04.1 LTS + ROCm 10.2.0 + `jax==0.11.2`** full 984M-step run (`16,136 s` / `4.48 h` / `62.4k steps/s` / ONNX max error `1.91e-6`), as well as the **ROCm 10.1.0 + `jax==0.11.1`** short-budget verification (`20,971,520`-step setting executed `22,413,312` steps in `835.7 s`, throughput ~`58.3k steps/s`, return `39.80`, ONNX max error `1.13e-6`, 20 s walk `7.77 m`). This overview lists both ROCm generations explicitly to prevent scope ambiguity.
:::

When choosing a project or reproducing results, pay special attention to four verified empirical boundaries:

- **Go2 official-stack Sim2Sim tracking drift**: Using the exact same checkpoint and taking steady-state means after stripping the first 2 s transient, forward `vx = 1.0 m/s` drops from `0.93` in MJX to `0.85` in the official C++ stack; lateral `vy = 0.4 m/s` drops from `0.30` to `0.18`; in-place yaw `wz = 0.8 rad/s` drops from `0.81` to `0.41` (affected by full-collision scenes, solver differences, the 1 kHz PD path, and training yaw coming from a heading servo while the deployment stack feeds raw joystick `wz`).
- **MicroDuck negative example and replay discipline**: Even `model_750.pt` only reaches ~53% of the target `lin_vel_x=0.15` during replay and cannot be considered fully converged. More critically, before the dynamic broadphase cache fix, a discarded run achieved reward `45.4360` with `nan_state=0`, yet physical replay showed the torso falling to **`-78.45 m`** (free-falling through the ground)—proving that real-environment physics replay, rather than a single curve, must be the acceptance criterion.
- **Boundary between ACT and language-conditioned VLAs**: ACT takes no natural-language instructions and serves as a continuous-action imitation-learning baseline (ideal for building intuition around action chunking and data pipelines). It uses different hyperparameters from the [NVIDIA RTX 4080 SUPER 50k tutorial](/docs/practices/vla/act) (currently in Chinese) (batch 8, lr `1e-5`, 39 min 14 s, 50%), so training speeds cannot be compared directly.
- **Pupper known failures and limitations**: The `v3 precision` composite score is an internal project ranking metric rather than a universal benchmark. Tracking is stable at forward commands of `0.4` and `0.6 m/s`, but **at low speed (`vx = 0.2 m/s`) the policy still tends to stand in place**, with slight overshoot in backward/lateral motion and slight under-tracking in yaw. The current environment lacks Domain Randomization, foot contact forces, and observation history, limiting it to deterministic flat-ground simulation (not ready for direct real-robot deployment).

### Subpage Directory \{#subpage-directory}

The directory below covers all 5 projects and **10 subpages** in the AMD track using canonical site routes:

| # | Project | Subpage Entry | Core Content | Verification Status |
| ---: | :--- | :--- | :--- | :--- |
| 1 | AUP Cloud | [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (currently in Chinese) | Browser access to Ryzen AI APU via JupyterHub / Code Server, comparison with Radeon Cloud, `rocm-smi` checks, and 20 GB persistence rules | Closed-beta platform reference specs (no in-repo NPU measurements) |
| 2 | Go2 MJX | [Go2 locomotion overview](/docs/practices/amd/unitree-rl-mjx) (currently in Chinese) | Highlights of porting `unitree_rl_mjlab@1425b15f`, pretrained `policies/go2/velocity/v0/`, and directory layout | ROCm 7.2.4 / CUDA baseline (see items 3 & 4 for newer runs) |
| 3 | Go2 MJX | [1. Environment setup & hardware notes](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) | Multi-backend `uv` setup, 27 MB Go2 mesh SHA-256 check, ROCm 10.1 / 10.2 `whl-next` notes, `gfx1201` constraints, and VRAM requirements | Verified on R9700 (7.2.4 / 10.1 / 10.2) and A40 / 3090 |
| 4 | Go2 MJX | [2. Train the Go2 velocity policy](/docs/practices/amd/unitree-rl-mjx/training) (currently in Chinese) | 40M-step smoke training, 980M-step full run, output artifacts (`metrics.jsonl` / `params.bin` / `trajectory.npz` / `run.json`), and offscreen GIF rendering | Verified on R9700 at 7.9 h (7.2.4) and 4.48 h (10.2.0) |
| 5 | Go2 MJX | [3. ONNX export & official Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) | Baked-normalization ONNX + `deploy.yaml` numerical contract (`< 1e-5`), unmodified official C++ stack build, DDS `-n lo` & FIFO joystick tests, steady-state error comparison | R9700 export & official Sim2Sim loop verified |
| 6 | MicroDuck RL | [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (currently in Chinese) | Building ROCm Warp / MuJoCo Warp from source, three-layer compatibility fixes, drop-ball dynamic contact regression, 1,500-update continuation, checkpoint replay & discarded counterexample | R9700 experimental branch verified (`152 passed`) |
| 7 | ACT Bimanual | [ACT bimanual training · AMD ROCm](/docs/practices/amd/vla-act) (currently in Chinese) | Isolated ROCm lockfile, 10,001-step BF16 training, checkpoint resume, 20-episode MuJoCo EGL closed-loop eval, and automated MP4/GIF/keyframe artifacts | Verified on R9700 (`10/20`, `50%`) |
| 8 | Pupper Quadruped | [Explore the Pupper quadruped](/docs/practices/amd/pupper-control/intro) (currently in Chinese) | Flagship dual-track positioning, scope boundary against *Build a Quadruped from Scratch*, recommended reading order, and project deliverables | Project overview |
| 9 | Pupper Quadruped | [Pupper Locomotion · RL Motion Policy](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese) | HIP semantics & device permission checks, 48-dim obs, 12-dim PD residuals, 12 reward terms, fixed 15-episode benchmark, `v1/v2/v3` curves, and `vx=0.2 m/s` failure analysis | Verified on R9700 on 2026-08-11 (`84.48` score) |
| 10 | Pupper Quadruped | [Pupper VLA · Vision-Language-Action Intelligence](/docs/practices/amd/pupper-control/vla) (currently in Chinese) | 9-module experimental roadmap for "find the red ball and walk to it", `observe/walk/turn/stop/get_state` skill boundaries, and fault acceptance criteria | Interface design & experimental roadmap (no measured figures yet) |

## 2. AMD Heterogeneous Compute Stack and Edge Deployment Mapping \{#amd-heterogeneous-stack}

Taking embodied AI from "simulation on a single GPU" to "closed-loop edge deployment" requires placing **high-throughput offline training**, **low-power heterogeneous inference**, and **microsecond real-time actuation** on matching hardware tiers. The table below maps three representative compute tiers in the AMD ecosystem (unmeasured edge inference metrics are intentionally left blank rather than extrapolated):

| Compute Tier | Typical Hardware & Core Architecture | Software Stack & Official Docs | Memory & Real-Time Characteristics | Best-Fit Embodied Workloads | Explicit Boundaries (What Not to Do) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Discrete GPU Tier** (Workstation / Server / Cloud) | Radeon AI PRO R9700 (`gfx1201`, 32 GiB); cloud Radeon PRO W7900D (AMD Radeon Cloud) | [AMD ROCm Documentation](https://rocm.docs.amd.com/); PyTorch HIP ([HIP semantics](https://docs.pytorch.org/docs/main/notes/hip.html)), JAX ROCm / `whl-next`, ROCm Warp / MuJoCo Warp | Dedicated high-bandwidth VRAM over PCIe; runs a general-purpose Linux kernel (CFS / EEVDF) | Massively parallel physics simulation & RL (Go2 MJX, MicroDuck), ACT / VLA training & fine-tuning, resume runs, offline closed-loop evaluation, and ONNX export verification | Power and form factor target racks/desktops; not an onboard lightweight servo controller, and its throughput cannot be extrapolated to edge FPS |
| **Ryzen AI Unified Memory APU Tier** (AI PC / Cloud AUP Edge Heterogeneity) | Reference AUP specs: Ryzen™ AI Max+ 395 (Zen 5 16-core + Radeon™ 8060S RDNA 3.5 + XDNA™ 2 ~50 TOPS); Ryzen™ AI 9 HX 370 (Zen 5 12-core + Radeon™ 890M RDNA 3.5 + XDNA™ 2 ~50 TOPS) | [Ryzen AI Software Documentation](https://ryzenai.docs.amd.com/), [AMD ROCm Documentation](https://rocm.docs.amd.com/), [AUP Learning Cloud](https://tpe.aupcloud.io/) ([open-source repo](https://github.com/AMDResearch/aup-learning-cloud)) | CPU / iGPU / NPU share unified memory, cutting host-to-device copies; still governed by a general-purpose OS scheduler | Coursework exercises, HIP/ROCm checks, edge heterogeneous deployment prototyping, small-scale vision/language inference, and low-power edge experiments | **50 TOPS is a platform reference spec only**, not measured VLA latency; cannot replace `PREEMPT_RT` or an MCU for hard real-time torque loops |
| **Embedded Edge + MCU Real-Time Tier** (Onboard Chassis & Joints) | Linux embedded host / IPC + STM32 / DSP / FPGA driver boards (bare-metal or RTOS) | Linux `PREEMPT_RT`, `isolcpus`, `SCHED_FIFO`, `mlockall`; SocketCAN / EtherCAT / serial protocols (see [CAN and MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese)) | Hardware-timer microsecond determinism, independent Watchdog; classic CAN `1 Mbps` (recommended bus load ≤ 50%–60%), CAN-FD (`5–8 Mbps` data phase), EtherCAT (`100 Mbps`), RS-485 / UART serial | `500 Hz–1 kHz` PD / impedance closed loop, degraded safety FSM, `10–20 kHz` FOC current loop, pure-damping disconnect fallback, and hardware E-stop interlocking | Constrained compute and memory; unsuitable for running large models, heavy vision encoders, or online RL training |

When migrating trained policies from a discrete GPU to an edge heterogeneous device or embedded host, engineering workflows must pass three verification gates in order rather than blindly copying weights:

1. **Numerical parity contract gate**: Just as Go2 MJX bakes observation normalization (`Sub` / `Div`) into the ONNX graph with fixed `batch=1`, enforce element-wise `|Δ| < 1e-5` between JAX and ONNX on representative observations—otherwise reject installation.
2. **Cross-engine and protocol gate**: Run closed-loop Sim2Sim validation in native MuJoCo or the unmodified official C++ deployment stack first to expose joint-order, solver-parameter, PD-rate, and command-semantics mismatches (such as Go2 lateral/yaw attenuation and Pupper's low-speed deadband).
3. **Thermal steady-state quantile latency gate**: With the target APU / edge enclosure closed and real camera capture plus communication concurrency running, measure **P50 / P95 / P99 / P99.9 / Max** latencies and the `P99 / P50` jitter ratio to ensure thermal throttling never breaches the control period budget.

## 3. Bridging to the Tri-Rate Asynchronous Inference Architecture \{#tri-rate-bridge}

In [Chapter 13: Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), computations across different timescales are strictly decoupled so slow semantic reasoning never stalls low-level joint damping. The diagram below illustrates how **AMD-track training and export artifacts** plug layer-by-layer into **Agent (~1 Hz) + VLA/RL (~50 Hz) + PD & Safety Degradation (~500 Hz–1 kHz) + MCU Hard Real-Time Firmware**:

```mermaid
flowchart TB
    subgraph TRAIN["Offline Training & Numerical Contract Export (R9700 / ROCm)"]
        T1["Go2 MJX ONNX Export (baked Sub/Div) & deploy.yaml"]
        T2["MicroDuck Warp PPO & Dynamic Contact / Replay Acceptance"]
        T3["ACT BF16 (model.safetensors) & 20-Episode EGL Eval"]
        T4["Pupper PPO (48-dim obs -> 12-dim PD residuals)"]
    end

    subgraph L1["Slow Thinking Layer: Agent / VLM (Design Target ~1 Hz)"]
        AG["Multimodal Planning / NL Parsing / Anomaly Arbitration"]
        SK["Skill Boundaries: observe / walk / turn / stop / get_state"]
    end

    subgraph L2["Mid-Rate Policy Layer: VLA / RL (Design Target ~50 Hz)"]
        OBS["Multi-View & Proprioception Snapshot (raw monotonic timestamp)"]
        POL["Async Policy Inference (GPU / NPU + RTC Guidance)"]
        SPSC["Lock-Free SPSC Triple-Buffer Slot (zero-tear handoff)"]
    end

    subgraph L3["Fast Control Layer: PD & Degraded Safety (Design Target 500 Hz - 1 kHz)"]
        INT["50 Hz -> 500 Hz / 1 kHz Rate-Limited Upsampling Interpolation"]
        FSM["Four-Level Degraded Safety FSM (L0 Normal -> L3 Pure Damping)"]
        PD["Impedance / PD Hybrid Control & NaN / Frame-Age Gate"]
    end

    subgraph L4["Hard Real-Time Firmware Layer: MCU / Drivers (10 - 20 kHz)"]
        DRV["FOC Current Loop / Watchdog / CAN, CAN-FD, EtherCAT, or Serial"]
    end

    ESTOP["Physical E-Stop / STO Power Cutoff (Ultimate Hardware Bypass)"]

    T1 --> POL
    T2 --> POL
    T3 --> POL
    T4 --> POL

    AG --> SK
    SK -->|"Discrete subtasks / mode switches (DDS RELIABLE)"| POL
    OBS --> POL
    POL -->|"Atomic full-chunk publish"| SPSC
    SPSC -->|"Zero-blocking read of latest snapshot"| INT
    INT --> FSM
    FSM --> PD
    PD -->|"Periodic fieldbus frames"| DRV
    DRV -->|"Encoders / IMU / fault codes"| OBS
    ESTOP -->|"Direct torque cutoff / bus disconnect"| DRV
    ESTOP -.->|"Rate-limit-exempt latched status notice"| FSM
```

> **Design Cadence Note**: The `~1 Hz`, `~50 Hz`, and `~500 Hz–1 kHz` labels in the diagram represent **control-architecture design target cadences**, not measured edge inference frame rates on Ryzen AI NPU or R9700. Verified frequency anchors currently in the AMD track are: `50 Hz` (`20 ms`) policy/demonstration cadence for Go2 / ACT / Pupper, `250 Hz` (`4 ms`) simulation physics step for Pupper, and the `1 kHz` PD execution path in the official Go2 deployment stack.

The table below provides the complete mapping across tiers, recommended execution domains, in-repo anchors, and failure-degradation contracts:

| Architecture Tier | Recommended Hardware & Scheduling Domain | In-Repo Theory & Practice Anchors | Failure Mode & Degradation Contract |
| :--- | :--- | :--- | :--- |
| **Training & Export Tier** (Offline) | Discrete AMD GPU (R9700 / Radeon Cloud), standard Linux | [Go2 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese), [MicroDuck RL](/docs/practices/amd/microduck-rl) (currently in Chinese), [ACT BF16](/docs/practices/amd/vla-act) (currently in Chinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese) | Reject installation immediately if export error exceeds threshold (`≥ 1e-5`); rerun dynamic contact checks and multi-episode replay after any source/ROCm upgrade |
| **Agent / VLM Slow Layer** (~1 Hz) | APU CPU cores, separate host, or cloud service (`SCHED_OTHER`) | [Pupper VLA Skill Design](/docs/practices/amd/pupper-control/vla) (currently in Chinese), [RUA Runtime and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) | Inference timeouts or disconnects never block downstream layers; trigger `L1_AGENT_STALE` with conservative speed limits, forbidding direct joint-torque commands |
| **VLA / RL Policy Layer** (~50 Hz) | GPU / APU iGPU / NPU (selected via target benchmarking); dedicated inference process + [Lock-Free Triple-Buffered SPSC](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#lock-free-spsc) | [ACT Bimanual Action Chunking](/docs/practices/amd/vla-act) (currently in Chinese), [RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution), [Tri-Rate AMD ROCm Notes](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#amd-rocm-notes) | When inference exceeds 20 ms or chunks underrun, trigger `L2_VLA_UNDERRUN` to decelerate smoothly; holding stale high-speed commands is strictly forbidden |
| **PD & Degraded Safety Layer** (500 Hz–1 kHz) | Embedded host / isolated real-time core (`PREEMPT_RT` + `isolcpus` + `SCHED_FIFO` + `mlockall`) | [Controllers Overview](/docs/foundations/controllers/intro), [Four-Level Degraded Safety Controller](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#degraded-safety-controller), Go2 `go2_ctrl` (DDS `-n lo`) | On `NaN/Inf`, future-skewed timestamps, or `L2` timeout, escalate immediately to `L3` pure damping; E-stop reset requires an independent bypass and idempotent confirmation |
| **MCU / Actuator & E-Stop Layer** (10–20 kHz) | STM32 / DSP / FPGA driver boards (bare-metal / RTOS) + physical E-stop / STO | [CAN and MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese), [SO-101 Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese) | On host crash or fieldbus timeout, hardware Watchdog independently switches to pure damping; physical E-stop directly cuts bus power or Safe Torque Off |

## 4. Common ROCm Engineering Pitfalls and Troubleshooting Checklist \{#rocm-pitfalls}

Synthesizing all verified experiment logs in this track reveals **5 common classes of engineering pitfalls** when getting training and simulation running on AMD platforms. Check each item before launching a long training run:

| Pitfall Category | Typical Symptoms / Misdiagnosis Risk | Root Cause & Verified Resolution | Source Subpages |
| :--- | :--- | :--- | :--- |
| **1. `cuda:0` HIP Semantics & Silent CPU Fallback** | Seeing `cuda:0` in logs and assuming NVIDIA CUDA was installed by mistake; calling `torch.device("rocm")` and hitting an error; `device="auto"` silently running on CPU for hours when the environment is broken | PyTorch ROCm intentionally reuses the `torch.cuda` API. Self-checks must verify all of: non-empty `torch.version.hip`, `torch.version.cuda is None`, `torch.cuda.get_device_name(0)` returning an AMD GPU, and an actual forward/backward tensor op. Training scripts should explicitly reject CPU fallback (e.g., `require_rocm_device()`), and multi-GPU/iGPU hosts should set `HIP_VISIBLE_DEVICES=0` to hide unsupported iGPUs (such as `gfx1036`) | [AUP](/docs/practices/amd/aup-learning-cloud) (currently in Chinese), [ACT](/docs/practices/amd/vla-act) (currently in Chinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese), [Go2 Setup](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) |
| **2. `/dev/kfd` Permissions & ROCm 10.x `whl-next` Plugin Migration** | `torch.cuda.is_available()` returns `False`; or installing PyPI `jax-rocm7-plugin` on Ubuntu 26.04 + ROCm 10.1/10.2 silently falls back to CPU | Separate **system layer** (AMDGPU driver, `/dev/kfd`, `/dev/dri/renderD*`, `render`/`video` groups—never mask permission errors with `sudo`) from **project layer** (`.venv` wheels). ROCm 10.x replaces legacy `librocm_smi64.so.1` with `libamd_smi.so`, requiring `LD_LIBRARY_PATH` (e.g., `/opt/rocm/core-10.2/lib`) and installing `jax>=0.11.1` with matching `jax-rocm10-plugin` / `jax-rocm10-pjrt` from `https://stable.repo.amd.com/rocm/whl-next/` (for `hipsolver_potrf_ffi` needed by MJX Cholesky) | [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese), [Go2 Setup](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) |
| **3. Disabling XLA Command Buffer on `gfx1201` & Avoiding the Sorting Bug Range** | Numerical `NaN`s during RDNA4 (`gfx1201`) training; device-side sorting failures for specific parallel environment counts; segfaults on repeated recompilation in one process | Every ROCm JAX/MJX training command must include `export XLA_FLAGS=--xla_gpu_enable_command_buffer=`; avoid the **`4608–16384`** parallel-environment bug range (default `4096` is safe; larger sweeps require `≥ 32768` to hit the `hipCUB` path); benchmark scripts spawn one fresh subprocess per batch size and periodically drain queues to avoid HIP queue segfaults | [Go2 Setup](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese), [Go2 Training](/docs/practices/amd/unitree-rl-mjx/training) (currently in Chinese) |
| **4. ROCm Warp Eager Stepping & Dynamic Broadphase Regression** | `mjlab 1.3` fails to find `warp.context`; nested `hipGraph` capture raises exceptions or produces non-finite states; robot free-falls through the ground (`-78.45 m`) while `nan_state=0` and reward inflates to `45.4360` | Never let `uv sync` overwrite `build_lib.py` build artifacts; patch missing `warp.context` compatibility aliases; default HIP to **eager stepping** with outer `mjlab` capture disabled; recompute broadphase every HIP step and add torso-below-ground defensive termination. After any commit, ROCm, or GPU upgrade, rerun the 5 cm drop-ball regression (verified pass: `final_z=0.049633, max_contacts=1`) and accept only via real-environment replay | [MicroDuck RL](/docs/practices/amd/microduck-rl) (currently in Chinese) |
| **5. LeRobot `0.6.1` BF16 `use_amp` & Video / Eval Pitfalls** | Enabling AMP fails on `cuda:0` string checks; TorchCodec fails without system FFmpeg; `lerobot-eval` async mode raises `Namespace gym_aloha not found`; headless rendering fails | Enable BF16 via `torch.autocast` while explicitly keeping LeRobot `0.6.1`'s internal `use_amp` disabled; switch to `--video-backend pyav` when system FFmpeg shared libraries are absent; always pass `--eval.use_async_envs=false` for closed-loop evaluation; use `MUJOCO_GL=egl` for headless Linux GIFs and evaluation (debug graphics stack failures separately from HIP compute) | [ACT Bimanual](/docs/practices/amd/vla-act) (currently in Chinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese) |

Before starting work, run this minimal self-check to confirm hardware and HIP readiness (for ROCm 10.x / JAX setups, also verify `jax.default_backend()` and `XLA_FLAGS`):

```bash
ls -l /dev/kfd /dev/dri/renderD*
rocminfo | grep -E 'Name:|gfx[0-9]+'
python3 - <<'PY'
import torch
print("PyTorch:", torch.__version__, "HIP:", torch.version.hip, "CUDA:", torch.version.cuda)
assert torch.version.hip is not None and torch.cuda.is_available()
x = torch.ones(2, device="cuda:0")
print("Device:", torch.cuda.get_device_name(0), "Sum:", (x * 2).sum().item())
PY
```

## 5. Recommended Learning Paths and Cross-Module Extensions \{#learning-paths}

Pick one of the three entry paths below based on your available hardware and learning goals:

1. **Path A | Zero-Hardware Browser & Cloud Onboarding (1–2 hours to build the big picture)**
   - Start in the [Online Simulation Lab](/simulation) to test the Unitree Go2 50 Hz PPO policy exported by this repository with zero local setup.
   - Log into [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (currently in Chinese), verify `rocm-smi` and the PyTorch HIP tensor check, and practice `/home/jovyan` persistence and resource cleanup.
   - Build control intuition and runtime-safety fundamentals alongside [Controllers Overview](/docs/foundations/controllers/intro) and the zero-dependency Python 3 [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox).

2. **Path B | Single-GPU RL & Closed-Loop Sim2Sim Validation (Legged Locomotion Mainline)**
   - Complete the Go2 MJX trilogy in order: [1. Environment setup & hardware notes](/docs/practices/amd/unitree-rl-mjx/environment-setup) (currently in Chinese) → [2. Train the Go2 velocity policy](/docs/practices/amd/unitree-rl-mjx/training) (currently in Chinese) → [3. ONNX export & official Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) (≥ 8 GB VRAM is sufficient to start, or begin directly with the pretrained `policies/go2/velocity/v0/` checkpoint in the official stack).
   - Continue with the [Sim2Sim Validation Practical Guide](/docs/practices/quadruped/sim2sim/placeholder) and [Flamingo ONNX Export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese) to master cross-physics-engine alignment checklists.
   - To contrast CPU physics + GPU PPO hybrid training, read [Explore the Pupper quadruped](/docs/practices/amd/pupper-control/intro) (currently in Chinese) → [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (currently in Chinese); prerequisite modeling and gait control live in [Build a Quadruped from Scratch](/docs/practices/quadruped/cs123/intro) (currently in Chinese) and [Policy Training Basics](/docs/practices/quadruped/cs123/rl-gait) (currently in Chinese).

3. **Path C | Biped / Bimanual Manipulation & Edge VLA Systems**
   - Work through [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (currently in Chinese) alongside the [MicroDuck CUDA Tutorial](/docs/practices/humanoid/microduck-rl) (currently in Chinese) to master dynamic contact regression, eager stepping, and replay-driven acceptance.
   - Work through [ACT bimanual training · AMD ROCm](/docs/practices/amd/vla-act) (currently in Chinese) alongside the [RTX 4080 SUPER Tutorial](/docs/practices/vla/act) (currently in Chinese) to run 10,001-step BF16 training and 20-episode MuJoCo closed-loop evaluation.
   - Read the [Pupper VLA skill-interface roadmap](/docs/practices/amd/pupper-control/vla) (currently in Chinese) (connecting [Visual Perception](/docs/practices/quadruped/cs123/perception) (currently in Chinese), [Language Control](/docs/practices/quadruped/cs123/llm-control) (currently in Chinese), and [Quaddle Classical Gaits & 46-Skill Deck](/docs/practices/quadruped/quaddle-mujoco/controller-skills)).
   - Tie everything back to system deployment and hardware buses via [Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), [CAN and MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese), and the [SO-101 + LeRobot Hardware Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese).
