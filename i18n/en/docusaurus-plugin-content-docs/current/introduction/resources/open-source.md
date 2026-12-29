---
title: Open source projects
description: Domain-organized index of embodied AI VLA and imitation learning frameworks, RUA agent toolkits, and the ROS 2 MCP bridging ecosystem (clarifying that no single monolithic official repo exists), linking primary repositories with tutorials on this site.
sidebar_position: 12
displayed_sidebar: introductionSidebar
---

# Open source projects

Look up original code repositories, open-source license boundaries, and hands-on entry points on this site by domain. When reproducing results, always record **code commits, dataset versions, pretrained weight versions, and their respective licenses**—never assume a repository's code license automatically applies to its pretrained weights.

## VLA and imitation learning frameworks \{#vla-frameworks}

<div className="wide-table">

| Project | Core Scope & Ecosystem Notes | Primary Sources | Learn on This Site |
| :--- | :--- | :--- | :--- |
| **LeRobot + `smolvla_base`** | Unified `LeRobotDataset` format, multi-policy training, and edge deployment toolchain; `smolvla_base` provides lightweight Flow Matching VLA weights (`Apache-2.0`) | [huggingface/lerobot](https://github.com/huggingface/lerobot) · [Official docs](https://huggingface.co/docs/lerobot) · [`lerobot/smolvla_base`](https://huggingface.co/lerobot/smolvla_base) | [LeRobot Course Notes (in Chinese)](/docs/practices/robot-arm/data-collection/lerobot-course) · [Ch. 14 §2 SmolVLA](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Quaddle SmolVLA Training](/docs/practices/quadruped/quaddle-mujoco/vla-training) |
| **OpenVLA** | Open-source 7B Vision-Language-Action training and fine-tuning baseline using autoregressive discrete action-token prediction | [openvla/openvla](https://github.com/openvla/openvla) · [Project page](https://openvla.github.io/) | [Ch. 5: OpenVLA Reproduction and Key Trade-Offs](/docs/foundations/vla/openvla_engineering) |
| **OpenVLA-OFT** | Optimized fine-tuning recipe for OpenVLA with parallel decoding, action chunking, continuous regression, and FiLM (OFT+); **note: an `MIT` code license does not imply `MIT` base weights** | [moojink/openvla-oft](https://github.com/moojink/openvla-oft) · [Project page](https://openvla-oft.github.io/) | [Ch. 14 §3 OpenVLA-OFT](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) |
| **openpi** | Physical Intelligence's open-source π₀ / π₀.5 / π₀-FAST weights, fine-tuning, and inference reference implementation (including LIBERO client examples) | [Physical-Intelligence/openpi](https://github.com/Physical-Intelligence/openpi) | [Ch. 8 π₀](/docs/foundations/vla/pi0_foundation_model) · [Ch. 9 π₀.5](/docs/foundations/vla/pi05_open_world) · [Ch. 10 RTC](/docs/foundations/vla/rtc_realtime_execution) · [π₀.5 + RECAP Reproduction (in Chinese)](/docs/practices/vla/recap) |
| **Isaac-GR00T + `GR00T-WholeBodyControl`** | Humanoid dual-system VLA codebase and cross-embodiment adapters; distinguish the **`GR00T-N1-2B` baseline** from the later **`N1.7 + GEAR-SONIC`** (`50 Hz` WBC) release line | [NVIDIA/Isaac-GR00T](https://github.com/NVIDIA/Isaac-GR00T) · [`nvidia/GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) | [Ch. 14 §4.3 Evolution Boundary](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Unitree G1 Whole-Body Extensions (in Chinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **ACT** | Original Action Chunking with Transformers codebase for fine-grained bimanual manipulation and ALOHA simulation | [tonyzhaozh/act](https://github.com/tonyzhaozh/act) · [Project page](https://tonyzhaozh.github.io/aloha/) | [Ch. 6 ACT](/docs/foundations/vla/act_action_chunking) · [ACT Bimanual Training (in Chinese)](/docs/practices/vla/act) |
| **Diffusion Policy** | Reference implementation for continuous action-chunk visuomotor policies via conditional denoising diffusion | [real-stanford/diffusion_policy](https://github.com/real-stanford/diffusion_policy) · [Project page](https://diffusion-policy.cs.columbia.edu/) | [Ch. 7 Diffusion Policy](/docs/foundations/vla/diffusion_policy) |

</div>

Pre-selection reminder: Llama 2 derivative weights used by OpenVLA-OFT and pretrained weights in the GR00T N1 series each carry their own model license terms, unlike SmolVLA where both code and weights are `Apache-2.0`. See [Ch. 14 §6–§7](/docs/foundations/vla/open-weights-vla-and-humanoid-models#selection-and-benchmark) for a side-by-side comparison.

## RUA and robot agent toolkits \{#rua-and-agent-toolkits}

Open-source execution harnesses and agent toolkits organized around the **Acting / Building / Evolving** paradigms (see [RUA Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) for a detailed mechanism comparison):

<div className="wide-table">

| Project | Primary Paradigm & Architectural Highlights | Primary Sources | Learn on This Site |
| :--- | :--- | :--- | :--- |
| **Berkeley BART** | Building + Evolving: includes `RoboSimStudio` (Real2Sim), `Graph-as-Policy` (exported as ROS 2 nodes requiring no online LLM at deployment), and the `VABAR` variation benchmark | [BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit](https://github.com/BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit) | [RUA Ch. 3 Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) |
| **OpenRUA** | Acting (with lightweight in-episode Building): minimalist "workspace-as-harness" connecting general coding agents directly to native ROS 2 interfaces and docs | [terminalworld/OpenRUA](https://github.com/terminalworld/OpenRUA) · [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) | [RUA Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Fast-RUA** | Acting + Evolving: offloads spatial computation to dedicated 3D tools and applies streamlined trajectory SFT + simulation RL post-training to open-weight models to lower decision latency | [roboterax/Fast-RUA](https://github.com/roboterax/Fast-RUA) · [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) | [RUA Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **uni-robot-agent** | Acting: four-layer modular unified harness that disables privileged simulator info and supports swapping across multiple simulators, dual-arm hardware, and open/closed models | [Open-RUA/uni-robot-agent](https://github.com/Open-RUA/uni-robot-agent) · [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) | [RUA Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Hebbian RUA** | Acting: three-tier separation (`Agent` / `Runtime+Compiler` / `Motor Controller`); compiler validates tasks into immutable compiled tasks with full execution traces (`MIT`) | [Hebbian-Robotics/rua](https://github.com/Hebbian-Robotics/rua) | [RUA Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |

</div>

To test MCP tool contracts, frame-age gates, idempotency deduplication, and unthrottled latched E-stops with **zero GPU, zero ROS 2, and zero paid API keys**, run the [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) and [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness).

## ROS 2 MCP ecosystem (`mcp_server_ros2`) \{#ros2-mcp-ecosystem}

:::important Naming clarification: No single monolithic official repository
**There is currently no single monolithic official `mcp_server_ros2` repository in the ROS 2 ecosystem.** `mcp_server_ros2` is simply a community umbrella term for the architectural pattern of exposing ROS 2 graph introspection and skill interfaces as [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) servers. When selecting an implementation, evaluate both underlying transport topology (native `rclpy` over DDS vs. `rosbridge` WebSocket proxy) and read-only / safety boundaries:
:::

<div className="wide-table">

| Open-Source Repository | License | Transport Architecture | Key Differences & Read-Only / Safety Boundaries | Best Fit |
| :--- | :---: | :--- | :--- | :--- |
| **[`wise-vision/ros2_mcp`](https://github.com/wise-vision/ros2_mcp)** | `MPL-2.0` | Native `rclpy` over DDS | Supports **fail-closed read-only mode** via `ROS2_MCP_READONLY=1` / `--read-only` (enforced by `server/tool_safety.py`, stripping write tools from `tools/list`) | Containerized deployments & strict read-only observation/debugging |
| **[`LCAS/ros2_mcp`](https://github.com/LCAS/ros2_mcp)** | `Apache-2.0` | Native `rclpy` over DDS | Emphasizes graph introspection, custom workspace message discovery, and VLM image extraction via `cv_bridge`; enabling writes requires adding deployment-side read-only isolation and safety guardrails | Teaching, VLM visual debugging & node-graph introspection |
| **[`proxi666/amazing-ros2-mcp`](https://github.com/proxi666/amazing-ros2-mcp)** | `Apache-2.0` | Native `rclpy` background spin + FastMCP | Includes Nav2 navigation/waypoint tools, dry-run mode, topic blacklists, and `/cmd_vel` velocity clamping | Mobile robots & Nav2 simulation prototyping |
| **[`robotmcp/ros-mcp-server`](https://github.com/robotmcp/ros-mcp-server)** | `Apache-2.0` | `rosbridge_server` + `rosapi` WebSocket proxy | Cross-subnet without shared DDS, compatible with both ROS 1 and ROS 2; lacks built-in deterministic skill contracts, so hardware setups must add allowlists and hardware E-stop bypasses | Mixed ROS 1/2 fleets & remote container bridging |
| **[`kakimochi/ros2-mcp-server`](https://github.com/kakimochi/ros2-mcp-server)** | `MIT` | Native `rclpy` + FastMCP | Minimal timed `/cmd_vel` publishing example without default-deny allowlists, independent post-verification, or hardware watchdog | Minimal starter reference only; **do not use directly on real hardware** |

</div>

For deeper coverage of DDS vs. `rosbridge` trade-offs, skill contract design, and non-idempotent Action lifecycle management, see [RUA Ch. 4: ROS 2 Native MCP Bridging and Real-Time Skill Nodes](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) and [RUA Ch. 5: Multi-Robot RUA Orchestration](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration).

For simulation engine foundations, see [Simulation and tools](./tools); for datasets and evaluation benchmarks, see [Embodied AI datasets](./datasets); and for original papers, see [Papers and research](./papers).

Compiled and sources checked: 2026-12-29.
