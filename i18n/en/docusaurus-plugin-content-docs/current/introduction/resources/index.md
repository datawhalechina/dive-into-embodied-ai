---
title: Resources
description: Classic and 2025–2026 frontier embodied AI papers, datasets and benchmarks, open-source projects, and simulation tools organized by topic, linking primary sources with learning material on this site.
sidebar_position: 9
displayed_sidebar: introductionSidebar
---

# Resources

This hub organizes the papers, datasets and evaluation benchmarks, open-source frameworks, and simulation tools most commonly used for learning, reproducing, and building in embodied AI. Every entry follows two principles: **only include links and identifiers verified against chapters on this site or primary public sources—never stitch together unverified leaderboard success rates**, and connect external primary sources bidirectionally with the theory guides, practice code, and evaluation templates on this site.

## Browse by resource type \{#by-type}

<div className="wide-table">

| Category | Coverage (Classic → 2025–2026 Frontier) | Representative Entry Points |
| :--- | :--- | :--- |
| [Papers and research](/docs/introduction/resources/papers) | Imitation learning, classic VLAs, 2025–2026 open/closed VLAs & humanoid foundation models, world models & video/latent-action pretraining, RUA agent orchestration, and GPU simulation & benchmark index | ACT, Diffusion Policy, RT-1/2, OpenVLA-OFT, SmolVLA, π₀–π₀.7, GR00T N1, Cosmos, V-JEPA 2, OpenRUA, Fast-RUA |
| [Embodied AI datasets](/docs/introduction/resources/datasets) | Cross-robot real-world manipulation data, classic simulation suites, and next-generation evaluation benchmarks focused on safety cost, robustness, anti-memorization, long-horizon mobile manipulation, and bimanual randomization | Open X-Embodiment, DROID, BridgeData V2, AgiBot World, LIBERO, VLA-Arena, LIBERO-Plus/PRO, RoboCasa365, RoboTwin 2.0 |
| [Open source projects](/docs/introduction/resources/open-source) | VLA and imitation learning training frameworks, RUA agent execution-harness toolkits, and a comparison of the `mcp_server_ros2` open-source ecosystem (clarifying that no single monolithic official repo exists) | LeRobot + `smolvla_base`, OpenVLA-OFT, `openpi`, Isaac-GR00T, Berkeley BART, OpenRUA, `uni-robot-agent`, `wise-vision/ros2_mcp` |
| [Simulation and tools](/docs/introduction/resources/tools) | Rigid-body dynamics engines, GPU-parallel multi-backend simulation frameworks, unified multiphysics solvers, standard RL interfaces, and cross-simulator/browser sandboxes | MuJoCo (with `mujoco_menagerie` & MJWarp), MuJoCo Playground, Newton, Isaac Lab, Genesis, Gymnasium, PyBullet |

</div>

## Quick reading routes by learning goal \{#reading-routes}

If you are unsure which page to open first, pick one of the five routes below based on your current goal:

<div className="wide-table">

| Learning Goal | External Resources to Check First | Theory Entry Points on This Site | Practice & Template Entry Points |
| :--- | :--- | :--- | :--- |
| **Getting started** | [MuJoCo & Gymnasium](/docs/introduction/resources/tools) · [ACT / Diffusion Policy](/docs/introduction/resources/papers#imitation-learning) | [Introduction](/docs/introduction/intro) · [Foundations overview](/docs/foundations/intro) · [Simulation tools overview](/docs/foundations/simulation/intro) | [Project overview](/docs/practices/intro) · [MuJoCo Robot-Arm Pick-and-Place](/docs/practices/robot-arm/mujoco-arm-pick-place) · [ACT Bimanual Training (in Chinese)](/docs/practices/vla/act) |
| **VLA deep dive** | [Classic VLAs](/docs/introduction/resources/papers#vla) · [2025–2026 VLAs & Humanoids](/docs/introduction/resources/papers#vla-frontier) · [VLA Open-Source Frameworks](/docs/introduction/resources/open-source#vla-frameworks) | [VLA Series Guide](/docs/foundations/vla/vla-intro) · [Ch. 1 VLA Landscape](/docs/foundations/vla/vla_landscape) · [Ch. 13 Tri-Rate Edge Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Ch. 14 Open-Weights Comparison](/docs/foundations/vla/open-weights-vla-and-humanoid-models) | [π₀.5 + RECAP Reproduction (in Chinese)](/docs/practices/vla/recap) · [Quaddle SmolVLA Training](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Unitree G1 Whole-Body Extensions (in Chinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **World models & GPU simulation** | [World Model & Latent-Action Papers](/docs/introduction/resources/papers#world-models) · [Physics & GPU Simulators](/docs/introduction/resources/tools#physics-and-gpu-sim) | [World Models Overview](/docs/foundations/world-model/intro) · [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) · [GPU Simulators & WFM Selection](/docs/foundations/simulation/gpu-simulators-and-world-models) | [DreamerV3 Reacher Experiment](/docs/foundations/world-model/dreamerv3-reacher) · [CarDreamer Right-Turn Experiment](/docs/foundations/world-model/cardreamer-right-turn) · [Flamingo Isaac Lab Course (Ch. 0–2 translated; Ch. 3–6 in Chinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **RUA agents & MCP tools** | [RUA Papers Index](/docs/introduction/resources/papers#agentic-robotics) · [RUA Toolkits](/docs/introduction/resources/open-source#rua-and-agent-toolkits) · [ROS 2 MCP Ecosystem](/docs/introduction/resources/open-source#ros2-mcp-ecosystem) | [RUA Overview](/docs/foundations/agentic-robotics/intro) · [Ch. 2 Runtime & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Ch. 4 ROS 2 MCP Bridging](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) | [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) · [Quaddle Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **Evaluation audit & reproduction** | [Real-Robot Data](/docs/introduction/resources/datasets#real-robot-data) · [Next-Gen Benchmarks](/docs/introduction/resources/datasets#next-gen-benchmarks) | [Ch. 4 Open X Data Scaling](/docs/foundations/vla/openx_data_scaling) · [Ch. 16 Human Video & Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) | [Embodied Data Flywheel & Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) · [Reproducible Evaluation YAML Template](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) |

</div>

## Connect resources to learning \{#connect-to-learning}

- **Build the big picture first**: Start with the [Introduction](/docs/introduction/intro) to clarify robot embodiments, tasks, technology stacks, and boundary constraints.
- **Read papers as engineering trade-offs**: Move into the matching tracks in [Foundations](/docs/foundations/intro)—such as [VLA](/docs/foundations/vla/vla-intro), [World Models](/docs/foundations/world-model/intro), [RUA](/docs/foundations/agentic-robotics/intro), and [Simulation](/docs/foundations/simulation/intro)—to understand *why* each approach was designed that way through derivations, architecture diagrams, and failure modes.
- **Verify inside a reproducible loop**: Pick a compute-matched project in [Projects](/docs/practices/intro). When comparing models, running benchmarks, or reproducing papers, use the [Reproducible & Leakage-Free Evaluation Report Template](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) to pin code commits, random seeds, protocol tracks, and safety cost fields.
- **Check provenance and licenses**: External releases frequently separate "code repository license ≠ pretrained weight license," and distinct release lines (such as the `GR00T N1` paper baseline vs. later `N1.7 + GEAR-SONIC`) differ substantially. Always verify exact versions and `LICENSE` terms at the primary source linked in each entry before adopting them.

Compiled and sources checked: 2026-12-29.
