---
title: Unitree G1 Humanoid Locomotion Overview
sidebar_position: 1
displayed_sidebar: practicesHumanoidSidebar
description: "End-to-end RL locomotion pipeline for the Unitree G1 (12-DoF) humanoid: 16-term reward decomposition, 10,000-iteration parallel PPO training curves, multi-speed MuJoCo Sim2Sim, browser stateless LSTM ONNX deployment, and extensions to AMP, Get-Up, and GR00T whole-body control."
---

# Unitree G1 Humanoid Locomotion

Unlike quadruped robots that naturally enjoy a wide multi-point support polygon, a **full-size bipedal humanoid** actively breaks and re-establishes dynamic balance on every step. Using **Unitree G1 (centered on the 12-DoF lower-body walking configuration with locked upper body, and extending to 29-DoF whole-body control)** as our carrier, this track walks through the complete engineering pipeline—from **large-scale GPU parallel RL training, 16-term reward dynamics decomposition, two-stage MuJoCo Sim2Sim, and browser real-time LSTM inference, to AMP motion imitation, autonomous Get-Up from the ground, and NVIDIA GR00T Whole-Body Control (SONIC)**.

:::tip[Try Unitree G1 right now with zero setup!]
No environment installation required: open the [Online Simulation Lab](/simulation), select **Unitree G1** on the left panel, and run the stateless LSTM walking policy exported in this track at 50 Hz directly in your browser—experience forward/backward/lateral walking, in-place turning, and real-time step recovery after a **lateral push disturbance (shortcut `P`)**!
:::

![Multi-speed MuJoCo Sim2Sim playback comparison for Unitree G1 (0.2 / 0.5 / 0.8 m/s)](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_speed_comparison.gif)

## 1. End-to-End Engineering Loop and Hardware/Model Specifications \{#overview}

Taking G1 locomotion from simulation training to physical robot deployment typically passes through five tightly coupled stages:

![End-to-end Unitree G1 RL training, export, and Sim2Sim/Sim2Real workflow pipeline](@site/docs/practices/humanoid/unitree-g1/figs/workflow_pipeline.webp)

| Dimension | 12-DoF Walking Baseline (`unitree_rl_gym`) | 29-DoF Whole-Body Extension (`unitree_rl_mjlab` / `GR00T-WBC`) |
| :--- | :--- | :--- |
| **Active Degrees of Freedom** | 12 DoF (per leg: `hip_pitch / roll / yaw`, `knee`, `ankle_pitch / roll`) | 29 DoF (12 lower-body + 3 waist + 14 dual-arm) |
| **Policy Network** | Recurrent **LSTM** (64D hidden state, 47D observation → 12D action) | MLP / history stacking / Latent Token decoding (SONIC) |
| **Physics / Control Rate** | Simulation `500 Hz` (`2 ms`), policy `50 Hz` (`decimation = 10`) | Simulation `200–500 Hz`, policy `50 Hz`, inner motor loop `10–20 kHz` |
| **Low-Level Actuation** | Joint PD to torque (hip `100/2`, knee `150/4`, ankle `40/2`) | Same-style PD + DDS `LowState / LowCmd` communication |
| **Foot Contact Modeling** | 4 primitive spherical contact points per foot (`r = 5 mm`) | Full sole collision geometry + domain-randomized friction |

### 10,000-Iteration Core Training Baseline (Single GPU) \{#10000-轮训练核心基线实测单卡-gpu}

| Core Metric | Measured Value | Engineering Meaning |
| :--- | :---: | :--- |
| **Total Training Iterations** | `10,000` | Covers early standing, mid-stage acceleration, and late regularization rebalancing |
| **Late-Stage Throughput (last 500 iters avg)** | `122,644 FPS` | Large-scale parallel simulation completes 10k iterations overnight on a single GPU |
| **First Full Episode Length (1000 steps / 20 s)** | Iteration `1,135` | Learns "not to fall" first (`423` iters past 200 steps, `664` iters past 900 steps) |
| **Mean Reward First Exceeds `20`** | Iteration `1,762` | Significantly later than full-length survival—**survive first, then walk well** |
| **Peak / Final Mean Reward** | `23.110` (iter `5,285`) / `20.358` | Late-stage rebalancing fluctuations between regularization and exploration are normal |
| **Browser Stateless ONNX Size & Error** | `127 KB`, `max_err = 1.19e-6` | 27 STL meshes decimated from `24.0 MB` down to `1.49 MB` |

## 2. Control Loop and Policy Input/Output Contract \{#io-contract}

The key to deploying a humanoid policy cleanly is aligning four contracts dimension by dimension: **observation vector, recurrent hidden state, action scaling, and PD torques**:

![Unitree G1 50 Hz closed-loop RL control pipeline](@site/docs/practices/humanoid/unitree-g1/figs/rl_control_loop.webp)

![Unitree G1 47-dimensional observation input and 12-dimensional action output contract](@site/docs/practices/humanoid/unitree-g1/figs/g1_policy_io.webp)

- **47D Observation Vector Order**: `omega(3) × 0.25` → `projected_gravity(3)` → `cmd(3) × [2.0, 2.0, 0.25]` → `(q - q_default)(12) × 1.0` → `dq(12) × 0.05` → `last_action(12)` → `[sin(2πφ), cos(2πφ)](2)` (gait phase period `T = 0.8 s`).
- **Action Mapping**: $q_{\text{target}} = q_{\text{default}} + 0.25 \cdot a_t$, after which per-joint PD stiffness/damping computes joint torques sent to MuJoCo `<motor>` actuators.

## 3. Chapter Navigation \{#chapters}

| Chapter | Core Content | Key Takeaways |
| :--- | :--- | :--- |
| **[1. Reward Decomposition & 10,000-Iteration Training Dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training)** | 16 reward terms in 6 functional groups, formulas and signed weight table, phase heatmap, and post-8,000-iteration dip attribution | Master anti-collapse reward shaping and training-curve diagnosis for bipedal humanoids |
| **[2. Multi-Speed MuJoCo Sim2Sim & Browser LSTM Deployment](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)** | `0.2 / 0.5 / 0.8 m/s` gait comparison, two-stage Sim2Sim (single-process vs. DDS), stateless LSTM ONNX export, and mesh decimation | Complete the cross-engine loop from `.pt` checkpoints to browser WASM and DDS |
| **[3. Advanced Extensions: AMP, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions)** | Faithful AMP reproduction field notes (including the RSI teleportation fake stand-up rule), HoST/HumanUP anti-flip Get-Up design, and SONIC Latent Action architecture | Understand frontier whole-body control paths beyond flat walking and their compute boundaries |

---

Next: [1. Reward Decomposition & 10,000-Iteration Training Dynamics →](/docs/practices/humanoid/unitree-g1/reward-and-training)
