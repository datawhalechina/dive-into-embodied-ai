---
title: Simulation and tools
description: Embodied AI physics engines and GPU-parallel simulation platforms (MuJoCo, MuJoCo Playground, Newton, Isaac Lab, Genesis, PyBullet) plus RL environment interfaces (Gymnasium), linking official documentation with hands-on projects on this site.
sidebar_position: 13
displayed_sidebar: introductionSidebar
---

# Simulation and tools

Browse mainstream simulation engines, standard interfaces, and hands-on entry points on this site by underlying compute paradigm and engineering role. For an architectural deep dive into solver math, hardware/OS matrices, and synthetic data pipelines, pair this page with [Simulation Ch. 6: World Foundation Models and Modern Simulation Engine Selection Guide](/docs/foundations/simulation/gpu-simulators-and-world-models).

## Physics engines and GPU-parallel simulation \{#physics-and-gpu-sim}

<div className="wide-table">

| Tool / Ecosystem | Role & Core Characteristics | Official Entry Points | Learn & Practice on This Site |
| :--- | :--- | :--- | :--- |
| **MuJoCo** (with `mujoco_menagerie` & `MuJoCo Warp`) | Generalized-coordinate dynamics + smooth convex contact optimization; officially maintained `mujoco_menagerie` robot asset library; co-developing Warp-native GPU backend `MuJoCo Warp` (`MJWarp`) with NVIDIA | [Website](https://mujoco.org/) · [`google-deepmind/mujoco`](https://github.com/google-deepmind/mujoco) · [`mujoco_menagerie`](https://github.com/google-deepmind/mujoco_menagerie) · [`mujoco_warp`](https://github.com/google-deepmind/mujoco_warp) | [3. MuJoCo Quickstart (in Chinese)](/docs/foundations/simulation/mujoco) · [3.1 MJCF Elements (in Chinese)](/docs/foundations/simulation/mjcf-element) · [MuJoCo Robot-Arm Pick-and-Place](/docs/practices/robot-arm/mujoco-arm-pick-place) · [Quaddle Series Overview](/docs/practices/quadruped/quaddle-mujoco) |
| **MuJoCo Playground** | Out-of-the-box GPU-parallel RL environment suite built on accelerated MuJoCo backends (MJX / accelerated paths), spanning quadruped, humanoid, arm, and dexterous-hand tasks with Sim2Real support | [arXiv:2502.08844](https://arxiv.org/abs/2502.08844) · [Project page](https://playground.mujoco.org) · [`google-deepmind/mujoco_playground`](https://github.com/google-deepmind/mujoco_playground) | [Ch. 6 Modern Simulators §2.1](/docs/foundations/simulation/gpu-simulators-and-world-models#mujoco-ecosystem) |
| **Newton** | Apache-2.0 open-source multi-solver physics engine built on NVIDIA Warp (steered under the Linux Foundation), unifying `MJWarp`, Kamino, and deformable/granular solvers behind a shared `Model / State / SolverBase` API | [`newton-physics/newton`](https://github.com/newton-physics/newton) · [Official docs](https://newton-physics.github.io/newton/) | [Ch. 6 Modern Simulators §2.2](/docs/foundations/simulation/gpu-simulators-and-world-models#isaac-lab) |
| **Isaac Lab** | Modular GPU-parallel robot learning framework; supports pluggable physics backends including `PhysX 5` (full `Isaac Sim` RTX ray tracing and USD workflows), standalone `OvPhysX`, and `Newton` | [arXiv:2511.04831](https://arxiv.org/abs/2511.04831) · [Official docs](https://isaac-sim.github.io/IsaacLab/main/index.html) · [`isaac-sim/IsaacLab`](https://github.com/isaac-sim/IsaacLab) | [2. Isaac Sim Quickstart (in Chinese)](/docs/foundations/simulation/isaac_sim) · [Flamingo Wheeled-Biped Course (in Chinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Genesis** | Apache-2.0 unified multiphysics simulation platform coupling rigid bodies, `MPM`, `FEM`, `SPH`, `PBD/XPBD`, and fluids within a shared Python scene state on the Quadrants cross-platform compiler | [`Genesis-Embodied-AI/genesis-world`](https://github.com/Genesis-Embodied-AI/genesis-world) | [Ch. 6 Modern Simulators §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **PyBullet** | Lightweight Python interface to the Bullet Physics SDK; easy to install and script-friendly for teaching prototypes and headless `DIRECT` sanity checks | [`bulletphysics/bullet3`](https://github.com/bulletphysics/bullet3) · [Quickstart guide](https://github.com/bulletphysics/bullet3/blob/master/docs/pybullet_quickstart_guide/PyBulletQuickstartGuide.md.html) | [5. PyBullet Quickstart (in Chinese)](/docs/foundations/simulation/pybullet) |

</div>

:::note Two common ecosystem misconceptions
1. **`NVIDIA Cosmos` is not a rigid-body physics engine**: Cosmos ([arXiv:2501.03575](https://arxiv.org/abs/2501.03575)) is a generative physical World Foundation Model platform (Predict / Transfer / Reason) for visual domain augmentation, video rollouts, and physical commonsense filtering—it does not solve friction cones or joint torques. See [Papers and research · World models](./papers#world-models) and [Simulation Ch. 6 §2.4](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos).
2. **`Madrona-MJX` is deprecated**: Older tutorials often recommend it for batched MJX rendering, but it is no longer actively maintained upstream; new vision-based RL projects should look to `MuJoCo Warp`'s built-in rendering path.
:::

## RL environment interfaces and hands-on sandboxes \{#rl-and-eval-interfaces}

<div className="wide-table">

| Tool / Sandbox | Primary Use | Official / Repo Entry Points | Learn on This Site |
| :--- | :--- | :--- | :--- |
| **Gymnasium** | Standard RL environment API layer (unifying `reset` / `step` / space definitions across classic control, MuJoCo, and other backends) | [Official docs](https://gymnasium.farama.org/) | [4. Gymnasium Quickstart (in Chinese)](/docs/foundations/simulation/gymnasium) |
| **Quaddle MuJoCo series stack** | Full-stack desktop quadruped teaching lab: MJCF modeling, controller skills, cached SmolVLA fine-tuning, Harness fault injection, and OpenCat bridging | Open-source companion to this tutorial | [Quaddle Overview](/docs/practices/quadruped/quaddle-mujoco) · [SmolVLA Fine-Tuning](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Robot Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **Unitree G1 Sim2Sim & Web** | Stateless-hidden-state ONNX humanoid cross-simulator verification and browser-based runtime playground | Open-source companion to this tutorial | [Sim2Sim & Web Deployment (in Chinese)](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [GR00T Whole-Body Control Extensions (in Chinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **RUA Robot-Arm MCP Sandbox** | Pure Python 3 stdlib (zero GPU / zero ROS 2 / zero MuJoCo) 20 Hz kinematics and safety-guardrail protocol verification sandbox | Open-source companion to this tutorial | [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |

</div>

Manipulation task suites and safety/robustness benchmarks (LIBERO, VLA-Arena, LIBERO-Plus / LIBERO-PRO, RoboCasa365, RoboTwin 2.0) are collected together in [Embodied AI datasets · Next-gen benchmarks](./datasets#next-gen-benchmarks).

## Quick selection guide \{#selection-guide}

| Your Constraints & Goal | Evaluate First | Next Entry Points |
| :--- | :--- | :--- |
| **No discrete GPU / macOS / learning contact dynamics & control** | CPU MuJoCo (+ `mujoco_menagerie`) or PyBullet paired with Gymnasium | [Simulation tools overview](/docs/foundations/simulation/intro) · [MuJoCo Robot-Arm Pick-and-Place](/docs/practices/robot-arm/mujoco-arm-pick-place) |
| **Large-scale parallel legged / dexterous RL with multi-hardware reach** | MuJoCo Playground (MJX / `MuJoCo Warp` path; check CUDA/ROCm backend differences) | [Ch. 6 Selection Matrix & Flowchart](/docs/foundations/simulation/gpu-simulators-and-world-models#decision-matrix-and-flowchart) |
| **RTX multimodal sensors, industrial USD assets, or Newton multi-solver** | Isaac Lab (with `PhysX 5` / `OvPhysX` / `Newton` backends) | [Flamingo Isaac Lab Course (in Chinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Research prototypes coupling rigid bodies with deformable / granular / fluid physics** | Genesis (`genesis-world`, Apache-2.0; validate contact stability on minimal scenes first) | [Ch. 6 §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **Validate agent tool contracts & safety gates with zero GPU** | Pure Python `rua-mcp-sandbox` or `Quaddle Harness` | [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) · [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |

For model training frameworks, see [Open source projects](./open-source); for original papers and world models, see [Papers and research](./papers).

Compiled and sources checked: 2026-12-29.
