---
title: "2. Multi-Speed MuJoCo Sim2Sim & Browser LSTM Deployment"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Validate Unitree G1 multi-speed gaits (0.2/0.5/0.8 m/s) through two-stage MuJoCo Sim2Sim (single-process and Unitree DDS), export stateless LSTM ONNX, and decimate meshes for browser WebAssembly execution."
---

# 2. Multi-Speed MuJoCo Sim2Sim & Browser LSTM Deployment

A training reward above `20` never guarantees a policy is ready for real hardware. Subtle differences across physics engines (Isaac Gym / MuJoCo Warp vs. standard CPU MuJoCo) in contact solvers, damping integration, sensor noise, and inference wiring can cause a policy that walks 20 seconds cleanly in training to tip over within 2 seconds in deployment. This chapter walks through **two-stage Sim2Sim validation** and **browser-side stateless LSTM ONNX deployment**.

## 1. Two-Stage Sim2Sim Validation Architecture \{#two-stage-sim2sim}

In `humanoid-simulation` and `unitree_rl_gym` engineering practice, it is best to split Sim2Sim explicitly into two stages so each stage isolates one class of bugs:

```mermaid
flowchart LR
    T["GPU Parallel Training<br/>Isaac Gym / mjlab"] --> P["Play Rollout<br/>Same env & config sanity check"]
    P --> E["Policy Export<br/>TorchScript / ONNX"]
    E --> A["Sim2Sim-A<br/>Single-Process MuJoCo Closed Loop"]
    A --> B["Sim2Sim-B<br/>MuJoCo + Unitree DDS Transport"]
    B --> R["Sim2Real<br/>Switch to robot NIC + hardware E-Stop gate"]
```

| Stage | Primary Verification Goal | Typical Debugging Focus |
| :--- | :--- | :--- |
| **Sim2Sim-A (Single-Process MuJoCo)** | Verify that the policy itself, 47D observation packing, joint ordering, PD stiffness/damping, and 50 Hz cadence match across engines | Misaligned joint order, projected gravity sign, quaternion `wxyz/xyzw` convention, unzeroed `last_action` |
| **Sim2Sim-B (Dual-Process DDS Transport)** | Simulator process and controller process exchange `LowState` and `LowCmd` via `Unitree SDK2 / DDS`, mimicking the real communication stack | Process scheduling jitter, packet-drop timeout watchdogs, zero-command steady stop, and RC mode switching |

## 2. Multi-Speed Sim2Sim Benchmark Comparison \{#speed-comparison}

To avoid cherry-picking a single speed that happens to look acceptable, we evaluate the exact same trained policy in MuJoCo across three fixed forward velocity commands—**low (`0.2 m/s`), medium (`0.5 m/s`), and high (`0.8 m/s`)**:

| `vx = 0.2 m/s` (Slow Steady Walk) | `vx = 0.5 m/s` (Nominal Cruise) | `vx = 0.8 m/s` (Brisk Walk) |
| :---: | :---: | :---: |
| ![Unitree G1 0.2 m/s Sim2Sim gait](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p2.gif) | ![Unitree G1 0.5 m/s Sim2Sim gait](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p5.gif) | ![Unitree G1 0.8 m/s Sim2Sim gait](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p8.gif) |

Three behaviors deserve close inspection during playback:
1. **Monotonic stride scaling with speed**: From `0.2 → 0.5 → 0.8 m/s`, stride length expands noticeably while torso pitch remains tightly bounded (`min_up > 0.996`).
2. **Omnidirectional and zero-velocity stability**: Beyond forward acceleration, backward (`-0.2 m/s`), lateral (`±0.2 m/s`), yaw in-place (`±0.5 rad/s`), and zero-velocity commands must all hold for 6 seconds continuously without falling or spinning/drifting in place.
3. **Lateral push recovery**: After injecting an instantaneous `0.55 m/s` lateral velocity impulse while walking, the policy must take active recovery steps to bring the pelvis back upright.

## 3. Exporting a Recurrent Policy (LSTM) to Browser ONNX Runtime Web \{#web-lstm-onnx}

The default `policy_lstm_1.pt` exported by `unitree_rl_gym` is a **stateful TorchScript module** (storing LSTM `hidden_state / cell_state` in internal buffers), which cannot be cleanly stepped or reset across calls inside browser `onnxruntime-web`.

In this repository's [codes/practices/humanoid/unitree-g1-web/](https://github.com/datawhalechina/dive-into-embodied-ai/tree/main/codes/practices/humanoid/unitree-g1-web), we solve this cleanly using a **stateless explicit hidden-state ONNX interface**:

1. **Unroll into a stateless graph contract**: Expose inputs explicitly as `obs (1, 47)`, `h_in (1, 1, 64)`, and `c_in (1, 1, 64)`, and outputs explicitly as `action (1, 12)`, `h_out (1, 1, 64)`, and `c_out (1, 1, 64)`.
   - **Benefit 1**: Element-wise comparison against the original TorchScript model across 9 MuJoCo trajectory snapshots shows a maximum absolute error of only **`1.19e-6`**, with a single ONNX file size of **`127 KB`**.
   - **Benefit 2**: Clicking "Reset" in the browser only requires [simulation/runtime/g1.mjs](https://github.com/datawhalechina/dive-into-embodied-ai/blob/main/simulation/runtime/g1.mjs) to zero out the `h / c / action` arrays, guaranteeing deterministic cold starts free of stale state.
2. **16× visual mesh decimation with 100% untouched physics**:
   - The original 27 STL meshes in `g1_12dof.xml` total **`24.0 MB`**, slowing initial browser page loads; meanwhile, actual foot-ground contact relies on **4 primitive spherical contact points per foot (`size="0.005"`)**, and link inertia comes from explicit `<inertial>` tags.
   - After decimating all 27 STL meshes down to **`1.49 MB`** and tagging duplicate collision layers as `group="3"` (hidden from rendering while keeping physics intact), running all five commands plus push recovery in WASM MuJoCo matches native Python MuJoCo trajectories to three decimal places:

| Browser WASM Acceptance Command (6 s) | Final Position `[x, y, z]` (m) | Minimum Pelvis Height `minZ` | Minimum Uprightness `minUp` |
| :--- | :--- | :---: | :---: |
| Forward `[0.5, 0, 0]` | `[+2.767, -0.298, 0.739]` | `0.734 m` | `0.996` |
| Backward `[-0.2, 0, 0]` | `[-0.892, -0.153, 0.744]` | `0.741 m` | `0.998` |
| Lateral `[0, 0.2, 0]` | `[+0.080, +0.774, 0.741]` | `0.738 m` | `0.998` |
| Turning `[0, 0, 0.5]` | `[+0.123, +0.041, 0.746]` (`qz=0.747`) | `0.744 m` | `0.998` |
| Standing `[0, 0, 0]` | `[+0.114, -0.047, 0.743]` | `0.741 m` | `0.998` |
| `0.55 m/s` lateral push while walking | Recovers upright and resumes walking | `> 0.65 m` | `> 0.90` |

You can open the [Online Simulation Lab](/simulation) right now, select **Unitree G1**, **Unitree H1 (10-DoF)**, or **Unitree H1-2 (12-DoF)**, drive with `WASD / QE`, and press `P` to trigger a lateral push! All three Unitree humanoids share the same stateless LSTM browser adapter (`simulation/runtime/g1.mjs`), and their closed-loop recovery under a `0.55 m/s` lateral impulse in MuJoCo is shown below:

| Unitree G1 (12-DoF) | Unitree H1 (10-DoF, 1.8 m) | Unitree H1-2 (12-DoF, 2-Axis Ankle) |
| :---: | :---: | :---: |
| ![Unitree G1 0.55 m/s lateral push recovery](@site/docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif) | ![Unitree H1 0.55 m/s lateral push recovery](@site/docs/practices/humanoid/unitree-g1/figs/unitree-h1-push.gif) | ![Unitree H1-2 0.55 m/s lateral push recovery](@site/docs/practices/humanoid/unitree-g1/figs/unitree-h1-2-push.gif) |

---

Previous: [← 1. Reward Decomposition & Training Dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) · Next: [3. Advanced Extensions: AMP, Get-Up & GR00T WBC →](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
