---
sidebar_position: 0
title: "Series guide"
displayed_sidebar: foundationsVlaSidebar
---

# Vision-language-action models (VLA): series guide

**Prerequisites**
- Familiarity with Transformer and autoregressive modeling basics.
- Understanding of core vision encoder concepts (such as ViT and contrastive learning).
- Awareness of states, actions, and control frequencies in robot control.

**Objectives**
- Build an overall learning map and understand chapter relationships across the VLA series.
- Clarify the core technical questions and evolutionary arc covered in this series.
- Provide goal-oriented reading orders to lower the barrier to later chapters.

Vision-language-action (VLA) models unify image observations, language instructions, and continuous control into a single policy modeling pipeline. As an introductory guide, this chapter explains why VLAs emerged, what this series covers, and how to read it, providing shared context for the model and engineering details in subsequent chapters.

## 1. What this series focuses on \{#1-本系列关注什么}

Four core questions:

- Why VLAs emerged and what problems they solve compared with traditional BC/RL
- Why action representations diverged into tokenization and continuous generation paths
- How data scale, model architecture, and deployment systems jointly determine the performance ceiling
- What key constraints govern next-generation VLAs as they move from "can act" to "controllable, learnable, and generalizable"

## 2. Target audience and prerequisites \{#2-适用读者与前置知识}

Suitable for readers who want to study VLA papers and engineering implementations systematically, especially those working through the technical lineage of RT-1, RT-2, OpenVLA, ACT, Diffusion Policy, and pi0 / pi0.5 / pi0.6 / pi0.7.

Recommended prerequisites:

- Transformer / autoregressive modeling basics
- Core vision encoder concepts (ViT, contrastive learning)
- Fundamental concepts of state, action, and control frequency in robotics

## 3. Knowledge map \{#3-知识地图}

```text
Image observations + language instructions
  -> Visual encoding and semantic alignment
  -> VLM / LLM backbone
  -> Action modeling (tokens / diffusion / flow matching)
  -> Real-time execution system (chunking / async control)
  -> Online data feedback and policy updates
```

## 4. Chapter plan \{#4-章节安排}

| Chapter | Core topic | Key question |
|---|---|---|
| 1 | VLA landscape and evolution | Why VLA became a mainline paradigm in embodied AI |
| 2 | RT-1 architecture decisions | Engineering trade-offs behind 3 Hz and 256 bins |
| 3 | RT-2 semantic transfer | Why VLM semantics emerge on physical robots |
| 4 | Open X-Embodiment | How cross-embodiment data is standardized and mixed |
| 5 | OpenVLA engineering | How closed-source paradigms are reproduced openly |
| 6 | ACT action chunking | How to suppress long-horizon error compounding |
| 7 | Diffusion Policy | How to model continuous multimodal action distributions |
| 8 | pi0 foundation model | How VLM and action expert modules divide work and collaborate |
| 9 | pi0.5 open world | Why cross-scene generalization requires hierarchical semantics |
| 10 | RTC real-time execution | How slow inference fits inside hard real-time control |
| 11 | pi0.6 online learning | How deployment experience feeds back into policy improvement |
| 12 | pi0.7 steerability | How language steering and compositional generalization work in practice |
| 13 | Edge deployment & tri-rate async inference | How Agent 1Hz / VLA 50Hz / PD 500Hz decouple with low latency and degrade safely |
| 14 | Open-weights VLA & humanoid models comparison | How to choose among SmolVLA, OpenVLA-OFT, and GR00T N1 and connect to tri-rate edge deployment |
| 15 | Bimanual & whole-body loco-manipulation frontier | How the ALOHA lineage, Figure Helix dual-system, and DexVLA bridge closed-chain compliance and whole-body coupling |
| 16 | Egocentric human video transfer & large-scale real-robot data | How EgoHumanoid, latent action learning, AgiBot World, and cross-embodiment pretraining recipes break through the data ceiling |
| 17 | Force-aware & visuo-tactile VLA frontier | How Sparsh self-supervised touch representations, ForceVLA dynamic routing, and Tactile-VLA break through vision-only contact blind spots |
| 18 | Deformable object manipulation frontier | How SoftGym, GarmentLab, and DexGarmentLab advance cloth/garment simulation, data collection, HALO hierarchical policies, and Sim2Real, plus a pure-CPU cloth smoke sandbox |
| 19 | Spatial-reasoning VLAs & next-gen open foundations | How MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6, and WALL-OSS-0.5 advance depth/trace reasoning, per-layer KV flow matching, FLARE implicit alignment, and gradient-bridged co-training |
| 20 | VLA RL post-training frontier | How SimpleVLA-RL, RLinf / RLinf-VLA, and GRPO advance scaled simulation RL post-training via sparse outcome rewards, dynamic sampling, and heterogeneous GPU pipelines |
| 21 | 3D spatial representations, cross-embodiment diffusion & long-horizon memory VLAs | How SpatialVLA, PointVLA, BridgeVLA / BridgeVLA++, RDT2 (VQ / FM / UltraFast), and MemoryVLA / MemoryVLA++ / SimpleMemVLA solve 3D geometric injection, orthographic heatmap alignment, 10,000+ h UMI scaling, and long-horizon memory |
| 22 | Adaptive action chunking & asynchronous real-time correction VLAs | How A2C2, AAC, Knowing When to Stop, GeoAAC, CA³C, and VLA-Rolling deliver per-step residual correction, action/attention-entropy & denoising-geometry truncation, world-model consequence consensus, and tail reuse with confidence-guided denoising budgets |
| 23 | VLA inference acceleration, quantization compression & speculative decoding frontier | How VLA-Cache, EfficientVLA, TinyVLA, BitVLA, and Spec-VLA deliver cross-frame static visual token KV reuse, structured pruning + head-cache synergy, compact backbone + diffusion co-design, native 1-bit ternary quantization distillation, and relaxed-acceptance speculative decoding |
| 24 | Fast flow matching & consistency distillation policies frontier | How Consistency Policy, OneDP, FlowPolicy, and ManiFlow achieve 1–3 step CTM trajectory distillation, reverse-KL one-step score distillation, 3D velocity self-consistency Flow Matching, and explicit step-size Δτ continuous-time consistency flow training with DiT-X |

## 5. Reading guide \{#5-阅读建议}

- Recommended sequence: `1 -> 2 -> 3 -> ... -> 23 -> 24`
- Engineering & deployment focus: prioritize `5 -> 10 -> 13 -> 14 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 11`
- Open-weights selection focus: prioritize `5 -> 8 -> 14 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 15 -> 16 -> 17 -> 18 -> 13`
- Action modeling focus: prioritize `6 -> 7 -> 8 -> 9 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`
- Contact & force/tactile manipulation focus: prioritize `6 -> 7 -> 8 -> 13 -> 15 -> 17 -> 18`
- Data & scaling focus: prioritize `4 -> 8 -> 9 -> 16 -> 19 -> 21 -> 18 -> 11 -> 20`
- RL post-training focus: prioritize `5 -> 8 -> 11 -> 14 -> 20`
- Frontier trends focus: prioritize `1 -> 9 -> 11 -> 12 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`

## 6. Chapter directory \{#6-章节目录}

The series guide and all 24 chapters (Chapters 1–24) are translated into English.

- [1. A line from language to action](/docs/foundations/vla/vla_landscape)
- [2. RT-1: why 3 Hz, why 256 bins](/docs/foundations/vla/rt1_architecture)
- [3. RT-2: how a robot arm learned to "put the apple on the number 3"](/docs/foundations/vla/rt2_semantic_transfer)
- [4. Open X: data and cross-embodiment transfer](/docs/foundations/vla/openx_data_scaling)
- [5. OpenVLA: reproduction and key trade-offs](/docs/foundations/vla/openvla_engineering)
- [6. ACT: what to do when error grows as $O(L^T)$](/docs/foundations/vla/act_action_chunking)
- [7. Diffusion Policy: action modeling](/docs/foundations/vla/diffusion_policy)
- [8. pi0: architecture and training recipe](/docs/foundations/vla/pi0_foundation_model)
- [9. pi0.5: open world and hierarchical execution](/docs/foundations/vla/pi05_open_world)
- [10. RTC: real-time execution and system delivery](/docs/foundations/vla/rtc_realtime_execution)
- [11. pi0.6: online closed loop and advantage-conditioned policies](/docs/foundations/vla/pi06_online_learning)
- [12. pi0.7: steerability and compositional generalization (finale)](/docs/foundations/vla/pi07_steerable_emergence)
- [13. Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture (Agent 1Hz + VLA 50Hz + PD 500Hz)](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [14. Open-Weights Lightweight VLAs & Humanoid Foundation Models: SmolVLA, OpenVLA-OFT, and GR00T N1](/docs/foundations/vla/open-weights-vla-and-humanoid-models)
- [15. Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier: ALOHA, Helix, and DexVLA](/docs/foundations/vla/bimanual-and-loco-manipulation)
- [16. Egocentric Human Video Transfer & Large-Scale Real-Robot Data: EgoHumanoid, AgiBot World, and Cross-Embodiment Pretraining](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- [17. Force-Aware and Visuo-Tactile VLA Frontier: Sparsh, ForceVLA, and Tactile-VLA](/docs/foundations/vla/tactile-and-force-aware-vla)
- [18. Deformable Object Manipulation Frontier: SoftGym, GarmentLab, and DexGarmentLab](/docs/foundations/vla/deformable-object-manipulation)
- [19. Spatial-Reasoning VLAs and Next-Generation Open Foundations: MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6, and WALL-OSS-0.5](/docs/foundations/vla/action-reasoning-and-nextgen-open-vlas)
- [20. VLA RL Post-Training Frontier: SimpleVLA-RL, RLinf / RLinf-VLA, and Scaling GRPO](/docs/foundations/vla/vla-rl-post-training)
- [21. 3D Spatial Representations, Cross-Embodiment Diffusion, and Long-Horizon Memory VLAs: SpatialVLA, PointVLA, BridgeVLA, RDT2, and MemoryVLA](/docs/foundations/vla/spatial-3d-and-memory-vlas)
- [22. Adaptive Action Chunking and Asynchronous Real-Time Correction VLAs: A2C2, AAC, GeoAAC, CA³C, and VLA-Rolling](/docs/foundations/vla/adaptive-action-chunking-and-correction)
- [23. VLA Inference Acceleration, Quantization Compression, and Speculative Decoding Frontier: VLA-Cache, EfficientVLA, TinyVLA, BitVLA, and Spec-VLA](/docs/foundations/vla/vla-inference-acceleration-and-quantization)
- [24. Fast Flow Matching and Consistency Distillation Policies Frontier: Consistency Policy, OneDP, FlowPolicy, and ManiFlow](/docs/foundations/vla/fast-flow-and-consistency-policies)

## 7. Reading Together with the World Models (WAM) Track \{#world-model-bridge}

Reactive VLAs map multimodal observations directly into executable actions, whereas frontier **World-Action Models (WAMs)** couple "future world evolution prediction" and "action generation" inside a single unified framework:

- [World Models: Introduction](/docs/foundations/world-model/intro): overview of model-based RL, generative video world models, and JEPA tracks
- [World Models Chapter 6: World-Action Models (WAM) Frontier: DreamZero, Cosmos Policy, and the V-JEPA 2-AC Unified Paradigm](/docs/foundations/world-model/world-action-models-and-vjepa2): contrasts end-to-end reactive VLAs against latent-space JEPA planning, latent-frame-injected policy-world-value modeling, and 14B video-diffusion joint action generation, with a design-space matrix, multi-GPU compute boundaries, and engineering pitfalls
- [World Models Chapter 4: Generative Video World Models and 3DGS Real-to-Sim Physics Alignment](/docs/foundations/world-model/video-world-models-and-real2sim) and [Chapter 5: Physics-Informed World Models and Automated Policy Evaluation](/docs/foundations/world-model/world-model-eval-and-physics): dive deeper into contact hallucination mechanisms and automated policy-evaluation gates against self-correcting artifacts
