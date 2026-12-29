---
title: Papers and research
description: Classic foundational and 2025–2026 frontier embodied AI papers organized by research lineage (imitation learning, VLAs and humanoid foundation models, world models and latent-action pretraining, RUA agentic robotics, and GPU simulation/benchmark indexes), linking primary sources with chapters on this site.
sidebar_position: 10
displayed_sidebar: introductionSidebar
---

# Papers and research

This page organizes primary papers, official project pages, and in-depth chapters on this site along technical evolution lines. Each entry provides only **verified primary links, matching chapters on this site, and a one-sentence research-problem framing**. To uphold zero fabrication, this page omits unverified full author lists and does not quote leaderboard success rates or speedup figures not reproduced under controlled conditions in this repository.

## Imitation learning and action generation \{#imitation-learning}

### ACT · Learning Fine-Grained Bimanual Manipulation with Low-Cost Hardware \{#act}

**2023 · Bimanual manipulation / imitation learning / action chunking**

Investigates how low-cost bimanual hardware can perform fine-grained manipulation from limited human demonstrations by predicting an action chunk of future steps at once to mitigate compounding errors in long-horizon imitation learning.

- Original sources: [arXiv:2304.13705](https://arxiv.org/abs/2304.13705) · [Project page](https://tonyzhaozh.github.io/aloha/)
- Read on this site: [Ch. 6: ACT Architecture and Key Mechanisms](/docs/foundations/vla/act_action_chunking) · [Ch. 15: Bimanual Manipulation and Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation)
- Hands-on practice: [ACT Bimanual Manipulation Training (in Chinese)](/docs/practices/vla/act)

### Diffusion Policy · Visuomotor Policy Learning via Action Diffusion \{#diffusion-policy}

**2023 · Visuomotor policies / diffusion models / continuous actions**

Formulates continuous robot action-sequence generation as a conditional denoising diffusion process to naturally capture multimodal action distributions while maintaining smooth control through receding-horizon execution.

- Original sources: [arXiv:2303.04137](https://arxiv.org/abs/2303.04137) · [Project page](https://diffusion-policy.cs.columbia.edu/)
- Read on this site: [Ch. 7: Diffusion Policy Action Modeling](/docs/foundations/vla/diffusion_policy)

## Vision-language-action models \{#vla}

Starting from "formulating actions as discretized sequence tokens," this track bridges internet-scale vision-language pretraining with robot control. For the full evolutionary arc, start with the [VLA Series Guide](/docs/foundations/vla/vla-intro) and [Ch. 1: From LLMs to Robot Policies](/docs/foundations/vla/vla_landscape).

### RT-1 · Robotics Transformer for Real-World Control at Scale \{#rt1}

**2022 · Action tokenization / sequence control**

Demonstrates that large-scale multi-task real-robot trajectories can be modeled end-to-end by a unified Transformer, quantizing continuous actions into discrete bins for engineering predictability in training and inference.

- Original sources: [arXiv:2212.06817](https://arxiv.org/abs/2212.06817) · [Project page](https://robotics-transformer1.github.io/) · [Code repository](https://github.com/google-research/robotics_transformer)
- Read on this site: [Ch. 2: RT-1 Architecture and Key Trade-offs](/docs/foundations/vla/rt1_architecture)

### RT-2 · Vision-Language-Action Models Transfer Web Knowledge to Robotic Control \{#rt2}

**2023 · Semantic transfer / co-fine-tuning**

Adapts pretrained vision-language models directly into robot policies, studying how co-fine-tuning on web image-text data and robot trajectories transfers open-world semantics into low-level control selection.

- Original sources: [arXiv:2307.15818](https://arxiv.org/abs/2307.15818) · [Project page](https://robotics-transformer2.github.io/)
- Read on this site: [Ch. 3: RT-2 Semantic Transfer and Co-Fine-Tuning](/docs/foundations/vla/rt2_semantic_transfer)

### OpenVLA · An Open-Source Vision-Language-Action Model \{#openvla}

**2024 · Open-source VLA / cross-embodiment pretraining / fine-tuning**

Connects an open-source VLM backbone to multi-robot demonstration pretraining and releases full weights and training code, enabling the community to study cross-task generalization and downstream fine-tuning trade-offs on a shared foundation.

- Original sources: [arXiv:2406.09246](https://arxiv.org/abs/2406.09246) · [Project page](https://openvla.github.io/) · [Official repository](https://github.com/openvla/openvla)
- Read on this site: [Ch. 5: OpenVLA Reproduction and Key Trade-Offs](/docs/foundations/vla/openvla_engineering)
- Related resources: [Embodied AI datasets](./datasets) · [Open source projects](./open-source)

## 2025–2026 VLA frontier and humanoid foundation models \{#vla-frontier}

Research in this phase shifts from "whether cross-task generalization works" toward **inference throughput, open-world long-horizon hierarchy, real-time asynchronous execution, online experience loops, steerability, lightweight open-weights recipes, and hierarchical whole-body humanoid deployment**.

<div className="wide-table">

| Paper / Model | Year | Primary Sources | Chapters on This Site | Research Problem Framing |
| :--- | :---: | :--- | :--- | :--- |
| **OpenVLA-OFT** | 2025 | [arXiv:2502.19645](https://arxiv.org/abs/2502.19645) · [Project page](https://openvla-oft.github.io/) · [Repo](https://github.com/moojink/openvla-oft) | [Ch. 14 §3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) | Addresses slow autoregressive discrete decoding and precision bottlenecks in OpenVLA via parallel decoding, action chunking, and continuous regression (with FiLM conditioning). |
| **SmolVLA** | 2025 | [arXiv:2506.01844](https://arxiv.org/abs/2506.01844) · [HF Paper](https://huggingface.co/papers/2506.01844) · [Base weights](https://huggingface.co/lerobot/smolvla_base) | [Ch. 14 §2](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Quaddle SmolVLA Training](/docs/practices/quadruped/quaddle-mujoco/vla-training) | Lightweight VLA designed for consumer GPUs and community datasets (combining a Flow Matching action expert with an asynchronous inference stack) to lower edge training and deployment barriers. |
| **π₀** | 2024 | [arXiv:2410.24164](https://arxiv.org/abs/2410.24164) · [Official blog](https://www.pi.website/blog/pi0) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Ch. 8: π₀ Architecture and Training Recipe](/docs/foundations/vla/pi0_foundation_model) | Pairs a VLM backbone with a Flow Matching action expert to explore scaling a single cross-embodiment continuous action-chunking foundation model across dexterous and general manipulation. |
| **π₀.5** | 2025 | [arXiv:2504.16054](https://arxiv.org/abs/2504.16054) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Ch. 9: π₀.5 Open World and Hierarchical Execution](/docs/foundations/vla/pi05_open_world) · [π₀.5 + RECAP Reproduction (in Chinese)](/docs/practices/vla/recap) | Targets long-horizon open-world generalization in unseen real homes by predicting high-level subtask text first, grounding execution via a continuous action expert, and co-training on heterogeneous data sources. |
| **RTC** | 2025 | [arXiv:2506.07339](https://arxiv.org/abs/2506.07339) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Ch. 10: RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution) · [Ch. 13 Tri-Rate Edge Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) | Uses inference-time asynchronous guided inpainting—without altering training recipes—to eliminate seam discontinuities in flow/diffusion action-chunking policies when inference latency exceeds the control period. |
| **π\*₀.6 / RECAP** | 2025 | [arXiv:2511.14759](https://arxiv.org/abs/2511.14759) | [Ch. 11: π₀.6 Online Closed Loop and Advantage Policies](/docs/foundations/vla/pi06_online_learning) · [π₀.5 + RECAP Reproduction (in Chinese)](/docs/practices/vla/recap) | Converts deployment-time success and failure experience into value estimates and advantage-conditioned supervision, shifting VLAs from static behavior cloning to closed-loop online self-improvement. |
| **π₀.7** | 2026 | [arXiv:2604.15483](https://arxiv.org/abs/2604.15483) | [Ch. 12: π₀.7 Steerability and Compositional Generalization](/docs/foundations/vla/pi07_steerable_emergence) | Expands multimodal conditioning prompts (language, metadata, control modes, and subgoal images) to advance control from "what to do" to "how to do it and compose skills across contexts." |
| **GR00T N1** (paper baseline) | 2025 | [arXiv:2503.14734](https://arxiv.org/abs/2503.14734) · [`Isaac-GR00T`](https://github.com/NVIDIA/Isaac-GR00T) · [`GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) | [Ch. 14 §4.3 Evolution Boundary](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Unitree G1 Whole-Body Extensions (in Chinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | Dual-system generalist humanoid foundation model (System 2 vision-language reasoning + System 1 Flow Matching DiT) coupled with cross-embodiment adapters and a three-tier data pyramid. |

</div>

:::note Version boundary: Distinguish the GR00T N1 paper baseline from later release lines
In the table above, **`GR00T N1`** ([arXiv:2503.14734](https://arxiv.org/abs/2503.14734), `nvidia/GR00T-N1-2B`) refers strictly to the March 2025 dual-system paper baseline (Eagle-2 + DiT). Subsequent official release lines such as **`GR00T N1.7` + `GEAR-SONIC`** (`3B`, `Cosmos-Reason2-2B` reasoning backbone, `50 Hz` whole-body control, [`NVlabs/GR00T-WholeBodyControl`](https://github.com/NVlabs/GR00T-WholeBodyControl)) differ in parameter count, backbone architecture, and output interfaces—never mix configs or metrics across lines. See [Ch. 14 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).
:::

## World models and video / latent-action pretraining \{#world-models}

This section connects three lines of inquiry: learning and planning via latent imagination, generative video World Foundation Models (WFMs), and extracting latent-action priors from actionless human video. For the overall landscape, pair with the [World Models Overview](/docs/foundations/world-model/intro) and the [World Model Survey & Map (in Chinese)](/docs/foundations/world-model/survey-and-map).

<div className="wide-table">

| Paper / Model | Year | Primary Sources | Chapters on This Site | Research Problem Framing |
| :--- | :---: | :--- | :--- | :--- |
| **DreamerV3** | 2023 | [arXiv:2301.04104](https://arxiv.org/abs/2301.04104) · [Reference repo](https://github.com/danijar/dreamerv3) | [DreamerV3 Reacher Experiment](/docs/foundations/world-model/dreamerv3-reacher) · [CarDreamer Right-Turn Experiment](/docs/foundations/world-model/cardreamer-right-turn) | Jointly learns a world model and imagination-based actor-critic in RSSM latent space using fixed general hyperparameters to cut per-task tuning across control domains. |
| **TD-MPC2** | 2023 | [arXiv:2310.16828](https://arxiv.org/abs/2310.16828) | [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Learns a decoder-free implicit dynamics world model to improve robustness and planning efficiency across multi-task continuous control. |
| **NVIDIA Cosmos** (foundation platform paper) | 2025 | [arXiv:2501.03575](https://arxiv.org/abs/2501.03575) · [`NVIDIA/Cosmos`](https://github.com/NVIDIA/Cosmos) | [Ch. 6 §2.4 Cosmos Platform](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos) · [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Introduces a physical-AI World Foundation Model platform (Predict / Transfer / Reason families) for video rollout, controllable visual augmentation, and physical commonsense reasoning; **note: this citation covers the initial foundation platform paper only, not later standalone model versions**. |
| **DreamGen** | 2025 | [arXiv:2505.12705](https://arxiv.org/abs/2505.12705) | [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Generates neural trajectory videos with a video world model and recovers pseudo-action labels via inverse dynamics to expand robot policy training distributions. |
| **V-JEPA 2** | 2025 | [arXiv:2506.09985](https://arxiv.org/abs/2506.09985) | [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Performs video understanding, future prediction, and action-conditioned zero-shot planning (V-JEPA 2-AC) in self-supervised representation space without pixel-reconstruction decoders. |
| **WorldVLA** | 2025 | [arXiv:2506.21539](https://arxiv.org/abs/2506.21539) | [Video World Models & Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Predicts both robot actions and future visual observations within a shared autoregressive architecture, exploring unified policy and world-model training. |
| **LAPA** | 2024 | [arXiv:2410.11758](https://arxiv.org/abs/2410.11758) | [Ch. 16: Human Video & Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Learns discrete latent-action representations directly from internet videos lacking robot action labels to pretrain generalist vision-action models at low cost. |
| **UniVLA** | 2025 | [arXiv:2505.06111](https://arxiv.org/abs/2505.06111) | [Ch. 16: Human Video & Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Filters out task-irrelevant background and camera motion via a task-centric latent-action space, unifying pretraining transfer across videos and embodiments. |
| **EgoHumanoid** | 2026 | [arXiv:2602.10106](https://arxiv.org/abs/2602.10106) | [Ch. 16: Human Video & Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Uses robot-free egocentric human demonstrations to unlock in-the-wild humanoid loco-manipulation data scaling and viewpoint alignment. |
| **EgoHumanoid-V2** | 2026 | [arXiv:2609.37181](https://arxiv.org/abs/2609.37181) | [Ch. 16: Human Video & Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Further targets coordinated whole-body skill transfer from humans to humanoid robots, mitigating cross-morphology dynamics mismatch when locomotion and manipulation couple. |

</div>

## RUA and agentic robotics \{#agentic-robotics}

This track elevates the unit of design from "how a single policy predicts the next action" to "how general multimodal models and coding agents safely operate robots through tool contracts, execution harnesses, and independent verification." The full theoretical track spans the [RUA Overview](/docs/foundations/agentic-robotics/intro), [Ch. 1 Evolution & Three Paradigms](/docs/foundations/agentic-robotics/from-vla-to-rua), [Ch. 2 Runtime & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety), [Ch. 3 Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents), [Ch. 4 ROS 2 MCP Bridging](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers), and [Ch. 5 Multi-Robot RUA Orchestration](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration).

<div className="wide-table">

| Paper / System | Year | Primary Sources | Chapters on This Site | Research Problem Framing |
| :--- | :---: | :--- | :--- | :--- |
| **Agentic Robot** | 2025 | [arXiv:2505.23450](https://arxiv.org/abs/2505.23450) | [Ch. 1 §3 System Comparison](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Coordinates a planner, VLA executor, and dual-view temporal verifier via Standardized Action Procedures (SAP) to mitigate state drift in long-horizon tabletop manipulation. |
| **OpenRUA** | 2026 | [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) · [Repo](https://github.com/terminalworld/OpenRUA) | [Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) · [Ch. 3 Building/Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | Uses a minimalist "workspace-as-harness" design so general coding agents connect directly to native ROS 2 interfaces and docs for zero-shot visuomotor manipulation. |
| **Fast-RUA** | 2026 | [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) · [Repo](https://github.com/roboterax/Fast-RUA) | [Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Offloads geometric projection to dedicated 3D tools and applies streamlined trajectory SFT plus simulation RL post-training to open-weight models to compress online decision latency. |
| **uni-robot-agent** | 2026 | [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) · [Repo](https://github.com/Open-RUA/uni-robot-agent) | [Ch. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Provides a four-layer unified execution harness that hides privileged simulator state, enabling uniform evaluation of open and closed models across multiple simulators and dual-arm hardware. |

</div>

To verify execution harnesses and safety gates hands-on, try the [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) and [Quaddle Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness).

## GPU simulation and benchmark paper index \{#gpu-simulation-papers}

To avoid duplicating full protocol tables across pages, detailed comparisons of simulation frameworks and data benchmarks live in [Simulation and tools](./tools) and [Embodied AI datasets](./datasets); this section provides a quick arXiv lookup index:

- **GPU-parallel simulation frameworks** (details in [Simulation and tools](./tools#physics-and-gpu-sim) and [Simulation Ch. 6](/docs/foundations/simulation/gpu-simulators-and-world-models)):
  - **MuJoCo Playground**: [arXiv:2502.08844](https://arxiv.org/abs/2502.08844) (out-of-the-box GPU-parallel robot learning environment suite)
  - **Isaac Lab**: [arXiv:2511.04831](https://arxiv.org/abs/2511.04831) (multimodal robot learning framework supporting PhysX / OvPhysX / Newton backends)
- **Large-scale real-robot datasets** (details in [Embodied AI datasets · Real-robot data](./datasets#real-robot-data)):
  - **Open X-Embodiment**: [arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · **DROID**: [arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · **BridgeData V2**: [arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · **AgiBot World Colosseo**: [arXiv:2503.06669](https://arxiv.org/abs/2503.06669)
- **Next-generation evaluation benchmarks** (details in [Embodied AI datasets · Next-gen benchmarks](./datasets#next-gen-benchmarks)):
  - **VLA-Arena**: [arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · **LIBERO-Plus**: [arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · **LIBERO-PRO**: [arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · **RoboCasa365**: [arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · **RoboTwin 2.0**: [arXiv:2506.18088](https://arxiv.org/abs/2506.18088)

Compiled and sources checked: 2026-12-29.
