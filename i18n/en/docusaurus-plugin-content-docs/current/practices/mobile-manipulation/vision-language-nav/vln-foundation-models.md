---
title: "Embodied Navigation VLA and Streaming VLN Foundation Models Frontier Guide: NaVILA, Uni-NaVid, StreamVLN, and InternVLA-N1"
sidebar_label: "VLN Foundation Models"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Systematic breakdown of four embodied navigation frontier models—NaVILA, Uni-NaVid, StreamVLN, and InternVLA-N1 (DualVLN): three-generation architecture evolution, verified paper authors and code/data/model license distinctions, conceptual context and KV-cache complexity equations, a classic SLAM/Nav2 vs. semantic topological frontier vs. VLN foundation-model engineering trade-off matrix, long-horizon failure modes, and deterministic safety fallbacks."
---

# Embodied Navigation VLA and Streaming VLN Foundation Models Frontier Guide: NaVILA, Uni-NaVid, StreamVLN, and InternVLA-N1

In the [Vision-Language Navigation (VLN) Lab](/docs/practices/mobile-manipulation/vision-language-nav/placeholder), we built the core mental model from discrete vs. continuous benchmarks and metric equations to 3D semantic topological maps / scene graphs and RUA long-horizon orchestration. In the [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder), we walked through the `tf2` coordinate tree, Costmap inflation math, and BehaviorTree.CPP recovery mechanisms of the classical geometric navigation stack. Yet once a robot enters an unseen indoor site whose layout keeps changing—without a pre-scanned point-cloud map, and with both natural-language instructions and dynamic pedestrians—traditional navigation paradigms quickly hit new engineering ceilings.

This guide focuses on four of the most representative embodied navigation foundation-model works from 2024–2026—**NaVILA**, **Uni-NaVid**, **StreamVLN**, and **InternVLA-N1 / DualVLN**—delivering an engineering-selection and system-integration reference along the arc: "**paradigm-shift drivers → three-generation evolution panorama → verified breakdown of the four models → multi-dimensional engineering trade-off matrix → long-horizon failure modes & deterministic safety fallbacks → sources & verification boundaries**."

:::note[Evidence Scope and Zero-Fabrication Policy]
- **Primary verified metadata only; zero fabricated benchmark scores**: Titles, full author lists, arXiv IDs, publication venues, affiliations, official GitHub repositories, and open-source licenses for all four papers have been verified against primary sources. **No cross-protocol or locally unreproduced SR / SPL / NE / end-to-end latency / VRAM numbers are listed, stitched together, or fabricated.**
- **Strict license stratification**: A code repository's open-source license does not automatically cover model weights or training datasets. This page documents verified code, weight, and upstream dataset terms separately for each work; always inspect the latest `LICENSE` files and upstream terms before commercial deployment.
- **Pedagogical conceptual equations disclaimer**: The numbered equations in §3.3, §3.4, and §5 (Equations $\eqref{eq:vln-fm-naive-kv}$–$\eqref{eq:vln-fm-dual-rate}$) illustrate **complexity scaling and engineering intuition** for context length, KV-cache growth, and dual-system asynchronous staleness windows—not layer-by-layer tensor implementations or measured hardware curves of any specific released checkpoint.
:::

## 1. Why Move from Offline Mapping to Streaming and Dual-System VLN Foundation Models \{#why-streaming-and-dual-system}

The classical **SLAM + Nav2** pipeline and **semantic topological frontier** approaches remain the most reliable and auditable engineering bedrock in structured spaces, yet they expose four structural bottlenecks in open-world and cross-embodiment deployments:

1. **Maintenance cost of offline mapping under frequent layout changes**: In offices, retail spaces, labs, or homes, shifted furniture, temporary carts, closed doors, and glass reflections quickly invalidate pre-saved `.pgm/.yaml` static maps. Re-running mapping, semantic annotation, and loop-closure repair for every venue change prevents zero-shot out-of-the-box deployment.
2. **Fragile coupling in multi-sensor calibration chains**: Relying on joint LiDAR + RGB-D + wheel odometry + IMU calibration and tight time synchronization (see [Sensor Time Synchronization & Extrinsic Projection Verification Sandbox](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)) delivers high geometric precision, but small extrinsic drifts, depth holes, or transparent-surface penetration amplify down the mapping and value-map projection chain.
3. **Single-task specialists and fragmented semantic interfaces**: Maintaining four separate pipelines for R2R instruction following, ObjectNav target search, EQA embodied question answering, and human following multiplies training and maintenance budgets while preventing seamless mid-episode switching across compound goals.
4. **Rate mismatch between "slow thinking" foundation models and "fast obstacle avoidance" physical control**: Early end-to-end Video-LLM / VLA navigation models appended every historical frame into an ever-growing context and emitted low-level actions step by step. As episode length grows, visual tokens and KV caches expand unboundedly and decoding latency degrades; meanwhile, on legged robots, humanoids, or crowded walkways, waiting for a large model forward pass before emitting the next action easily causes gait instability, jerky trajectories, and delayed dynamic-obstacle avoidance.

Around these tensions, community focus has shifted from "**making the robot memorize a map beforehand**" to "**using streaming-video foundation models for open semantics and long-horizon memory, while preserving real-time execution and physical safety boundaries via context compression or dual-system decoupling**."

## 2. Three-Generation Embodied Navigation Architecture Evolution \{#architecture-evolution}

The diagram below traces the three-generation evolution from classical geometric mapping and navigation, through 3D semantic scene graphs and frontier exploration, to next-generation streaming, unified, and dual-system VLN foundation models—highlighting the specific engineering bottleneck tackled by each of the four representative works:

```mermaid
flowchart TB
    subgraph G1["Generation 1: Classical Geometric Mapping & Navigation Stack"]
        S1["LiDAR / RGB-D / IMU + Odometry<br/>SLAM Toolbox · AMCL · Costmap 2D · Nav2"]
        S1_NOTE["Strengths: deterministic, high geometric accuracy, easy to audit<br/>Bottleneck: relies on pre-mapping & closed-set geometry, lacks open semantics"]
        S1 --- S1_NOTE
    end

    subgraph G2["Generation 2: 3D Semantic Scene Graphs & Semantic Frontier Exploration"]
        S2A["Hierarchical 3D Semantic Scene Graphs<br/>Hydra · ConceptGraphs · HOV-SG · SayPlan"]
        S2B["Online Semantic Frontier / Visual Diffusion<br/>VLFM · NoMaD"]
        S2_NOTE["Strengths: open-vocabulary queries & topological replanning<br/>Bottleneck: still relies on depth/localization projection, or lacks unified multi-tasking & continuous fast response"]
        S2A --- S2_NOTE
        S2B --- S2_NOTE
    end

    subgraph G3["Generation 3: VLN Foundation Models (Map-Free / Streaming / Dual-System)"]
        M1["NaVILA (RSS 2025)<br/>Mid-level spatial language commands + low-level RL locomotion decoupling"]
        M2["Uni-NaVid (RSS 2025)<br/>Monocular RGB + online visual token merging for unified multi-tasking"]
        M3["StreamVLN (ICRA 2026)<br/>SlowFast hybrid context + voxel 3D pruning + sliding-window KV"]
        M4["InternVLA-N1 / DualVLN (ICLR 2026)<br/>System 2 slow visual grounding + System 1 fast diffusion trajectory"]
    end

    SAFE["Outer Deterministic Safety Shell (Cross-Generational)<br/>Frame-age / localization gates · Local reflex / CBF-QP · Anti-loop guard · Unthrottled E-stop / STO"]

    G1 -->|"Layer open semantics & scene topology"| G2
    G2 -->|"Drop offline maps · End-to-end / unified video-stream representation"| M2
    G2 -->|"Legged dynamics decoupling"| M1
    M2 -->|"Bounded streaming memory & KV reuse"| M3
    M1 -->|"Explicit pixel + latent fast-slow dual system"| M4
    M3 -->|"Merge long-horizon context with async fast execution"| M4
    SAFE -.->|"fail-closed guardrails"| G1
    SAFE -.->|"fail-closed guardrails"| G2
    SAFE -.->|"fail-closed guardrails"| G3
```

Before diving into individual architectures, the verified metadata overview table below clarifies the **positioning differences and open-source license stratification** across the four representative works:

| Representative Work | Paper & Venue | Affiliations | Official Repository | Key Mechanism | Code Repo License | Weight / Data Licensing Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NaVILA** | [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) · RSS 2025 | UC San Diego, USC, NVIDIA | [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) | High-level VLA emits mid-level spatial language commands + low-level RL gait control | **`Apache-2.0`** | Built on the VILA / Llama 3 lineage; training mixes external datasets and YouTube frame-extraction scripts—audit upstream terms before commercial use |
| **Uni-NaVid** | [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) · RSS 2025 | Peking University, Galbot, BAAI | [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) | Monocular RGB online visual token merging unifying four navigation tasks | **`MIT`** | Repo notes rewrites to avoid license restrictions and excludes L3MVN; HF weights carry `llama2` tags (Vicuna / Llama 2 lineage); paper `CC BY 4.0`, project page `CC BY-SA 4.0` |
| **StreamVLN** | [arXiv:2507.05240](https://arxiv.org/abs/2507.05240) · ICRA 2026 | Shanghai AI Lab, HKU, ZJU, SJTU | [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) | SlowFast hybrid context + training-free 3D voxel token pruning + sliding-window KV reuse | **`CC BY-NC-SA 4.0`** | Weights and HF trajectory dataset `cywan/StreamVLN-Trajectory-Data` (gated access) both carry **`CC BY-NC-SA 4.0`**, strictly non-commercial academic research |
| **InternVLA-N1 / DualVLN** | [arXiv:2512.08186](https://arxiv.org/abs/2512.08186) · ICLR 2026 | Shanghai AI Lab, HKU, ZJU, Tsinghua University | [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) | Dual-system decoupling: System 2 slow VLM predicts pixel + latent goals; System 1 fast DiT generates continuous trajectories | **`MIT`** (platform code) | **`InternVLA-N1` model weights and `InternData-N1` dataset are licensed under `CC BY-NC-SA 4.0`**, strictly separated from the platform code license |

> **Enterprise Licensing Warning**: Remember that **code license ≠ weight & dataset license**. For example, while the `InternNav` platform code uses permissive `MIT`, its core assets—`InternVLA-N1` weights and the `InternData-N1` dataset—are non-commercial `CC BY-NC-SA 4.0`. Similarly, even though `NaVILA` (`Apache-2.0`) and `Uni-NaVid` (`MIT`) use permissive code licenses, their public checkpoints and training corpora inherit upstream terms from Llama 3 / Llama 2 and datasets such as Matterport3D. Always complete an independent legal audit before any commercial project initiation.

## 3. Deep Dive into Four Representative Foundation Models \{#foundation-models-deep-dive}

### 3.1 NaVILA: Decoupling High-Level Legged VLA from Low-Level RL Locomotion \{#navila}

- **Paper & Venue**: *NaVILA: Legged Robot Vision-Language-Action Model for Navigation* ([arXiv:2412.04453](https://arxiv.org/abs/2412.04453), **RSS 2025**).
- **Verified Author List**: An-Chieh Cheng, Yandong Ji, Zhaojing Yang, Zaitian Gongye, Xueyan Zou, Jan Kautz, Erdem Bıyık, Hongxu Yin, Sifei Liu, Xiaolong Wang (UC San Diego, University of Southern California, NVIDIA).
- **Official Repository**: [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) (root `LICENSE`: **`Apache-2.0`**; training pipelines reference external datasets such as R2R, RxR, EnvDrop, ScanQA, and general video/image instruction-tuning data, while YouTube tour videos provide only video IDs and extraction scripts without redistributing raw videos).

**Core Insight and Two-Layer Decoupled Architecture**: For dynamically risky legged robots such as quadrupeds and humanoids, forcing a low-rate VLM to directly regress high-frequency joint positions or torques lacks locomotion priors and causes instant falls on stairs, obstacles, or slippery floors whenever inference timing jitters. **NaVILA** introduces a **natural-language mid-level spatial action interface** that splits the system into two layers:

1. **High-Level VLA Planning Layer** (built on the VILA / Llama 3 lineage, with checkpoints such as `navila-llama3-8b` in the repo): Takes onboard egocentric video streams and natural-language navigation instructions, and—without outputting joint angles or requiring a pre-built global map—generates quantitative mid-level spatial language commands (e.g., "move forward 75 cm" or specific turning commands).
2. **Low-Level RL Visual-Locomotion Layer**: A reinforcement-learning gait policy trained in simulation (such as NVIDIA Isaac Lab and its `NaVILA-Bench` environment) interprets the mid-level commands in real time alongside proprioception and local terrain sensing to maintain balance, avoid obstacles, and place feet safely. The paper validates this two-layer split across simulation and multiple physical legged platforms (including Unitree Go2, H1, G1, and Booster T1).

**Engineering Takeaways and Limitations**:
- This design directly mirrors the [Petoi Quaddle SmolVLA module](/docs/practices/quadruped/quaddle-mujoco/vla-data) (low-rate discrete Skill Tokens + 50 Hz lookup-table CPG gait) and the [Humanoid WBC Foundation Models Frontier](/docs/practices/humanoid/motion-tracking/wbc-foundation-models): **isolate fall protection and terrain adaptation inside the high-rate low-level controller, while keeping cross-room semantic reasoning at the high level**.
- **Engineering limitation**: Mid-level text commands are inherently discrete, low-rate, quasi-open-loop segments ("walk 75 cm, then look again"). When a dynamic pedestrian suddenly steps into close range mid-segment, the high-level VLA cannot continuously bend the trajectory midway through a single text command—requiring low-level obstacle reflexes / velocity monitors or upper-level preemption (`abort/preempt`).

### 3.2 Uni-NaVid: Unifying Multi-Task Navigation via Online Visual Token Merging \{#uni-navid}

- **Paper & Venue**: *Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks* ([arXiv:2412.06224](https://arxiv.org/abs/2412.06224), **RSS 2025**).
- **Verified Author List**: Jiazhao Zhang, Kunyu Wang, Shaoan Wang, Minghan Li, Haoran Liu, Songlin Wei, Zhongyuan Wang, Zhizheng Zhang, He Wang (Peking University, Galbot, Beijing Academy of Artificial Intelligence / BAAI).
- **Official Repository**: [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) (root `LICENSE`: **`MIT`**; README notes the codebase originates from LLaMA-VID and NaVid, with rewritten functions in the open-source release to avoid specific license constraints and explicitly omitting L3MVN in ObjectNav imitation learning due to licensing). On the weights side, Hugging Face repo `Jzzhang/Uni-NaVid` carries the `llama2` tag (Vicuna / Llama 2 lineage); the paper is under `CC BY 4.0`, and the project page is under `CC BY-SA 4.0`.

**Core Insight and Unification Mechanism**: Extending the predecessor NaVid (RSS 2024) philosophy of **"no map, no depth, no odometry, no preset waypoints"** over a pure monocular RGB video stream, **Uni-NaVid** eliminates task fragmentation across navigation benchmarks:

1. **Unified I/O Contract Across Four Tasks**: By aligning observation inputs and action/response formats, a single video VLA model jointly supports **VLN** (instruction following), **ObjectNav** (category target search), **EQA** (embodied question answering), and **Human Following** (dynamic person tracking), leveraging mixed multi-task training for cross-task synergy (the paper abstract reports collecting 3.6 million multi-subtask navigation samples in total).
2. **Atkinson-Shiffrin Memory-Inspired Online Visual Token Merging**: Naively appending every visual patch from every incoming video frame into the LLM context causes compute and VRAM costs to blow up rapidly with episode length. Uni-NaVid maintains historical visual tokens across three dynamic tiers:
   - **Current-frame visual tokens**: Preserve fine-grained high-resolution detail for immediate obstacle avoidance, landmark confirmation, and stopping decisions;
   - **Short-term memory tokens**: Apply grid pooling over recent frames to compress spatial redundancy while preserving local motion continuity;
   - **Long-term memory tokens**: Merge older frames based on feature similarity, retaining global visited semantic cues within a controlled token budget.
3. **Multi-Step Future Action Prediction**: Predicts a multi-step future action sequence in one forward pass to mitigate execution blocking and motion stutter on physical robots.

**Engineering Takeaways and Limitations**:
- **Minimal deployment footprint with monocular RGB only**: Ideal for lightweight platforms constrained on compute and sensors or unable to mount and calibrate expensive LiDARs; multi-task unification also supports long-horizon open-world interactions such as "find, answer, then follow."
- **Engineering limitations**: Without explicit metric depth, the system is more vulnerable to distance misjudgment and stopping overshoot against blank white walls, mirrors, very dim lighting, or strong scale ambiguity. Moreover, merging solely by visual feature similarity can collapse visually alike corners across different floors or symmetric corridors, inducing long-horizon **semantic drift** (aliasing).

### 3.3 StreamVLN: SlowFast Hybrid Context and Sliding-Window KV-Cache Streaming Inference \{#streamvln}

- **Paper & Venue**: *StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling* ([arXiv:2507.05240](https://arxiv.org/abs/2507.05240), **ICRA 2026**).
- **Verified Author List**: Meng Wei, Chenyang Wan, Xiqian Yu, Tai Wang, Yuqiang Yang, Xiaohan Mao, Chenming Zhu, Wenzhe Cai, Hanqing Wang, Yilun Chen, Xihui Liu, Jiangmiao Pang (Shanghai AI Laboratory, The University of Hong Kong, Zhejiang University, Shanghai Jiao Tong University).
- **Official Repository**: [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) (root `LICENSE`: **`CC BY-NC-SA 4.0`**; the companion gated trajectory dataset `cywan/StreamVLN-Trajectory-Data` is also licensed under **`CC BY-NC-SA 4.0`**, collected in Habitat / Matterport3D covering instruction sources including R2R, RxR, EnvDrop, and ScaleVLN).

**Why Naive Frame Appending Triggers KV-Cache Explosion**: The pedagogical conceptual model below characterizes the context length $L_{\text{naive}}(t)$ and KV-cache memory footprint $M_{\text{KV}}^{\text{naive}}(t)$ of a naive append-only Video-LLM navigation agent at episode step $t$:

$$
\begin{equation}\label{eq:vln-fm-naive-kv}
L_{\text{naive}}(t) = L_{\text{sys}} + L_{\text{inst}} + \sum_{\tau=1}^{t} \bigl(N_v + N_a\bigr),
\qquad
M_{\text{KV}}^{\text{naive}}(t) = 2\, n_L\, n_{\text{kv}}\, d_h\, b \cdot L_{\text{naive}}(t)
\end{equation}
$$

Equation $\eqref{eq:vln-fm-naive-kv}$ is a **pedagogical conceptual complexity model** (not measured byte counts for a specific checkpoint), with symbols defined below:

| Symbol | Meaning / Units | Engineering Significance |
| :--- | :--- | :--- |
| $L_{\text{sys}},\, L_{\text{inst}}$ | Token counts of system prompt and natural-language navigation instruction (`tokens`) | Essentially constant within an episode; ideal for prefix caching and KV reuse |
| $N_v,\, N_a$ | Newly added visual-frame tokens and action/dialogue tokens per step (`tokens`) | Without compression, $N_v$ typically dominates $N_a$ and drives context bloat |
| $t$ | Current elapsed decision step count in the episode (positive integer) | Can reach hundreds to thousands of ticks during long-horizon cross-room exploration |
| $n_L,\, n_{\text{kv}},\, d_h$ | Number of Transformer layers, KV attention heads (smaller than Q heads under GQA), and head dimension | Fixes the constant KV state footprint consumed per additional token |
| $b$ | Bytes per cached element (e.g., `2 bytes` for FP16/BF16) | Quantization shrinks memory by a constant factor, **but cannot eliminate linear growth in $t$** |
| $2$ | Separate storage for both Key and Value tensors | Under autoregressive decoding without KV reuse, recomputing prefill scales even worse at $\mathcal{O}(L^2)$ |

Equation $\eqref{eq:vln-fm-naive-kv}$ pinpoints the pain point: even with standard KV-cache reuse, per-step cache occupancy still grows unboundedly as $\mathcal{O}(t)$ over long episodes, eventually exhausting memory bandwidth and dragging down per-step decoding latency.

**StreamVLN's Core Remedy—SlowFast Hybrid Context + Training-Free 3D Voxel Pruning**: Built on a **LLaVA-Video** backbone that models continuous vision, language, and actions as an interleaved multi-turn streaming dialogue, StreamVLN introduces two coordinated pathways:

1. **Fast-streaming dialogue context**: Maintains a sliding window over only the most recent $W$ observation–action turns while **reusing the KV cache**, ensuring low-overhead, streaming responsiveness to local environmental changes.
2. **Slow-updating memory context**: At sliding-window exits or periodic turn intervals, compresses historical frames into long-term memory using **training-free Voxel-based Spatial Pruning**—using depth to back-project image patches into a unified 3D voxel grid, deduplicating repeated observations falling into the same voxel while retaining the latest or most informative viewpoints. Compared with average pooling, this preserves the Video-LLM's native feature distribution far better; compared with pairwise feature-similarity matrices, it enforces explicit geometric spatial grounding.

Abstracted as a conceptual **bounded context budget equation**:

$$
\begin{equation}\label{eq:vln-fm-bounded-context}
L_{\text{bound}}(t) = L_{\text{sys}} + L_{\text{inst}} + L_{\text{slow}}(t) + W \cdot \bigl(N_v + N_a\bigr),
\qquad
L_{\text{slow}}(t) \le B_{\text{mem}}
\end{equation}
$$

Equation $\eqref{eq:vln-fm-bounded-context}$ is also a **pedagogical conceptual equation**: $W$ is the number of recent dialogue turns kept in the Fast sliding window, and $L_{\text{slow}}(t)$ is the slow-memory token count after 3D voxel pruning (or feature merging as in Uni-NaVid), capped by a hard budget $B_{\text{mem}}$. As long as $B_{\text{mem}}$ and $W$ are fixed, worst-case inference memory and per-step attention scale drop from unbounded $\mathcal{O}(t)$ to a **bounded constant $\mathcal{O}(B_{\text{mem}} + W N_v)$** (in real deployments, still account for KV positional-encoding re-indexing and eviction-boundary overhead as noted in §5).

**Engineering Trade-Off Note**: Introducing depth-based 3D voxel back-projection markedly improves deduplication fidelity along long corridors and revisited rooms, at the cost of **re-introducing dependencies on depth input and camera calibration / relative poses**—placing sensor requirements between Uni-NaVid's pure monocular RGB minimalism and full SLAM mapping.

### 3.4 InternVLA-N1 / DualVLN: Dual-System Slow Planning and Fast Diffusion Execution \{#internvla-n1-dualvln}

- **Paper & Venue**: *Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation* ([arXiv:2512.08186](https://arxiv.org/abs/2512.08186), **ICLR 2026 Poster**).
- **Verified Author List**: Meng Wei, Chenyang Wan, Jiaqi Peng, Xiqian Yu, Yuqiang Yang, Delin Feng, Wenzhe Cai, Chenming Zhu, Tai Wang, Jiangmiao Pang, Xihui Liu (Shanghai AI Laboratory, The University of Hong Kong, Zhejiang University, Tsinghua University).
- **Official Repository & Ecosystem**: [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) (platform code license: **`MIT`**; integrates Habitat and Isaac Sim evaluation plus the `InternVLA-N1` model family including `InternVLA-N1-DualVLN`; its companion `InternData-N1` dataset and `InternVLA-N1` Hugging Face weights both carry **`CC BY-NC-SA 4.0`**, **non-commercial use only**).

**Core Insight—Breaking the Ceiling of "Single-Model Discrete Action Prediction"**: Regardless of how aggressively tokens are compressed, forcing a single multi-billion-parameter autoregressive VLM to synchronously output discrete low-level actions (forward / turn left / turn right) on every tick runs into three structural limits: jerky, fragmented trajectories; inability to smoothly dodge fast-crossing dynamic pedestrians; and degradation of the pretrained VLM's open-world semantic generalization under end-to-end fine-tuning.

**DualVLN / InternVLA-N1** introduces explicit **dual-system asynchronous cognitive decoupling**:

1. **System 2** (slow global semantic planning, "Ground Slow"): A pretrained VLM (the open-source `InternVLA-N1` family builds on the Qwen2.5-VL lineage) runs on a low-rate asynchronous loop for vision-language grounding and long-horizon instruction comprehension, passing two complementary interfaces to the lower layer:
   - **Explicit Pixel Goals**: 2D pixel coordinates of intermediate waypoints marked directly on the current image plane, offering high **human readability and debugging auditability** (you can overlay them directly on the camera feed to inspect where the VLM wants to go);
   - **Implicit Latent Features**: Compact semantic-spatial representations extracted via learnable queries, supplying corridor direction, avoidance semantics, and task-stage cues that a single 2D pixel point cannot express.
2. **System 1** (fast local trajectory execution, "Move Fast"): A lightweight multimodal conditional **Diffusion Transformer (DiT)** policy runs at high rate, fusing live RGB observations, explicit pixel goals, and implicit latent features to generate **smooth, continuous local navigation trajectories** while reacting rapidly to nearby dynamic obstacles.

**Natural Alignment with the In-Repo Tri-Rate Asynchronous Architecture**: DualVLN's dual-system split is structurally isomorphic to [Edge Low-Latency Deployment & Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) and [VLA Ch. 22: Adaptive Action Chunking and Asynchronous Real-Time Correction](/docs/foundations/vla/adaptive-action-chunking-and-correction). In physical deployment, engineers must explicitly bound the **System 2 stale-goal hold window**, expressed conceptually as:

$$
\begin{equation}\label{eq:vln-fm-dual-rate}
\tau_{\text{hold}}^{\max} = T_{\text{s2}} + \delta_{\text{s2}},
\qquad
\Delta s_{\text{blind}} \approx v_{\max} \cdot \tau_{\text{hold}}^{\max}
\end{equation}
$$

Equation $\eqref{eq:vln-fm-dual-rate}$ is a **pedagogical conceptual timing bound**: $T_{\text{s2}}$ is the System 2 planning trigger period (`s`), $\delta_{\text{s2}}$ is System 2 worst-case single-pass inference plus transport latency (`s`), and $v_{\max}$ is the base's maximum allowed linear speed (`m/s`). Even when System 1 runs at high frequency, the pixel goal it tracks between consecutive System 2 updates can be stale by up to $\tau_{\text{hold}}^{\max}$, allowing a blind-zone displacement of order $\Delta s_{\text{blind}}$—which is precisely why crowded walkways and tight blind corners still require an independent local geometric safety gate or CBF-QP filter downstream of System 1 (see §5).

**Training & Ecosystem Strengths vs. Limitations**: Decoupled training preserves strong open-semantic generalization in System 2 while allowing System 1 to transfer across wheeled, quadruped, and humanoid embodiments inside the `InternNav` pipeline. The **engineering limitation** is that dual-system integration must handle asynchronous coordinate transforms: whenever the base translates or rotates while System 2 is still inferring, pixel goals on an older image plane must undergo pose/FOV compensation or reprojection—otherwise the target drifts or pulls the robot toward walls.

## 4. Multi-Dimensional Engineering Trade-Off Matrix Across Three Navigation Paradigms \{#engineering-tradeoff-matrix}

The matrix below compares the three generations strictly on **qualitative architectural properties and complexity scaling** (omitting cross-protocol leaderboard scores so Matterport3D discrete graphs, Habitat continuous scenes, and heterogeneous physical robots are never conflated):

| Engineering Dimension | Gen 1: Classic SLAM + Nav2 | Gen 2: 3D Semantic Scene Graphs / Semantic Frontiers | Gen 3: VLN Foundation Models (NaVILA / Uni-NaVid / StreamVLN / DualVLN) |
| :--- | :--- | :--- | :--- |
| **Latency Structure & Control Cadence** | Low-rate planner (e.g., periodic BT replanning) + deterministic high-rate local controller (RPP / DWB / MPPI); bounded CPU budget and small tail spikes | Online mapping and VLM value scoring sit on a slow async loop while local tracking reuses Nav2 or diffusion policies; first-frame VLM inference can bottleneck | Single-system streaming (Uni-NaVid / StreamVLN) is bounded by LLM decode latency; dual-system / hierarchical (NaVILA / DualVLN) decouple slow semantics from fast motion to stabilize control rates |
| **Memory & Context Complexity** | Fixed-size static grid + rolling local window ($\mathcal{O}(A/r^2)$ for area $A$ and resolution $r$); zero context bloat | Dense semantic feature maps grow with spatial volume; object-centric scene graphs stay tighter but still scale linearly with object count | Naive Video-LLMs bloat unboundedly at $\mathcal{O}(t)$ (Eq. $\eqref{eq:vln-fm-naive-kv}$); token merging / SlowFast voxel pruning bounds growth to $\mathcal{O}(B_{\text{mem}} + W N_v)$ (Eq. $\eqref{eq:vln-fm-bounded-context}$), though inference VRAM stays substantial |
| **Interpretability & Fault Auditability** | **Very high**: `tf2` tree, occupancy grids, inflation gradients, cost critics, and BT logs support full-chain visual replay | **High**: inspectable scene-graph object nodes, frontier value heatmaps, and topological Dijkstra paths | **Moderate-to-low**: end-to-end hidden states resist inspection; NaVILA's mid-level language commands and DualVLN's explicit image pixel goals improve observability, yet lack formal completeness proofs |
| **Sensor & Map Dependencies** | Strongly depends on pre-built maps (`.pgm/.yaml` or `.posegraph/.data`), LiDAR/RGB-D, odometry, and tight extrinsic calibration | Offline scene graphs need pre-mapping; online frontiers (e.g., VLFM) skip full pre-maps but still rely on reliable depth and odometry projection | **Uni-NaVid**: monocular RGB only, map-free & depth-free; **NaVILA**: monocular video + low-level proprioception, no global map; **StreamVLN**: video + depth/spatial info for 3D voxel pruning; **DualVLN**: RGB stream + async pose alignment recommended |
| **Open Semantics & Cross-Task Generalization** | Weak: accepts geometric `(x, y, yaw)` goals only; cannot ground natural-language landmarks or relations | Strong: leverages VLMs and open-vocabulary detectors for object queries and multi-room hierarchy | **Very strong**: natively handles fine-grained free-form instructions, cross-room commonsense reasoning, and multi-task unification (e.g., Uni-NaVid across VLN / ObjectNav / EQA / human following) |
| **Deterministic Safety Fallback Boundary** | Natively integrates `Collision Monitor`, `Velocity Smoother`, verifiable footprint inflation, and strict entry/exit preconditions | Can hard-filter unreachable or hazardous frontiers before scoring and reuse Nav2 safety chains + standalone cycle guards downstream | **No intrinsic safety guarantee**: must be wrapped inside an outer deterministic safety shell (frame-age gates, local reflex / CBF-QP, anti-loop guard, and independent E-stop / STO) |
| **Primary Deployment Sweet Spot** | High-frequency repetitive patrols in fixed campuses, warehouses, or labs with strict certification and uptime requirements | Large multi-floor buildings for long-term reuse, or unknown indoor searches with depth cameras where retraining large models is undesirable | Frontier research and prototyping in unmapped, frequently rearranged environments requiring direct natural-language understanding or unified multi-task interaction |

## 5. Long-Horizon Failure Modes and Deterministic Safety Fallbacks \{#long-horizon-failures-and-fallbacks}

Regardless of which VLN foundation model you choose, stretching episodes from tens of seconds to tens of minutes and moving from empty simulated hallways into crowded offices concentrates failures into six recurring classes. **The foundation model proposes "semantically plausible goals or nominal trajectories," while safety invariants must be enforced by a deterministic shell independent of foundation-model weights**:

```mermaid
flowchart TB
    OBS["Raw Sensor Frames + Pose<br/>Strictly preserve acquisition timestamp t_stamp"] --> GATE["1. Fail-Closed Admission Gate<br/>Frame age / future timestamp / localization residual checks"]
    GATE -->|"Valid & fresh"| VLN["VLN Foundation Model<br/>NaVILA / Uni-NaVid / StreamVLN / DualVLN<br/>(SlowFast / Token Merging / Dual-System)"]
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| ESTOP["Unthrottled Software E-Stop Bypass<br/>safe_stop / estop (bypasses dedup, throttling & version lock)"]
    VLN -->|"Candidate mid-level command / pixel goal / trajectory"| GUARD["2. Anti-Loop & Semantic Re-Verification Guard<br/>AntiLoopVerifier · Step budget · Dual-frame close-range check"]
    GUARD -->|"Periodic cycle / budget exhausted / no validated bypass"| HONEST["Honest Stop: claimed_done = false<br/>Report NO_VALIDATED_BYPASS / CYCLE_GUARD_STOP"]
    GUARD -->|"Passed"| REFLEX["3. High-Rate Local Reflex / CBF-QP Safety Filter<br/>Close-obstacle preemption · Hard vel/accel/collision inequality projection"]
    REFLEX -->|"QP infeasible / NaN / imminent collision risk"| ESTOP
    REFLEX -->|"Safe velocity / gait command"| HW["Low-Level Motion Controller (Nav2 / CPG / RL WBC)"]
    ESTOP -.->|"Highest-priority direct path"| HW
    STO["4. Independent Hardware E-Stop / STO / SS1<br/>(Decoupled from general-purpose OS & software stack)"] -.->|"Hard cut-off"| HW
```

| Failure Mode | Model / System Root Cause | Observable Diagnostic Signal | Deterministic Safety Fallback & Boundary | In-Repo Cross-Reference |
| :--- | :--- | :--- | :--- | :--- |
| **Token / KV-Cache Explosion & Decode Slowdown** | Unbounded frame appending over long episodes (Eq. $\eqref{eq:vln-fm-naive-kv}$), or pruning/merging thresholds failing to cap $L_{\text{slow}}(t)$ | VRAM monotonically approaches ceiling; per-step decode latency climbs in steps; OOM or inference timeouts | Enforce hard budget cap $B_{\text{mem}}$ (Eq. $\eqref{eq:vln-fm-bounded-context}$); when exceeded, command a safe deceleration/halt before rebuilding summary memory—never let decoding stall mid-motion | [VLA Ch. 21: 3D & Long-Horizon Memory](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [Edge Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) |
| **Semantic Drift & Historical Anchor Misalignment** | Long-term token merging or sliding-window eviction drops key turns/door labels; symmetric corridors induce visual aliasing | Revisiting identical rooms repeatedly; false high confidence on same-color distractors; non-converging navigation error | Maintain an external lightweight topological memo for start/end anchors and verified room transitions (exempt from sliding-window eviction); pair with `AntiLoopVerifier` cycle detection, quarantine decoys without deleting transit edges, and mandate dual-frame close-range re-verification before stopping | [VLN Topo Sandbox (Interactive Playground)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [VLN Lab §5](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes) |
| **Dynamic Pedestrian Instability & Dual-System Desync** | Slow single-system inference misses pedestrian cut-ins; during dual-system stale hold $\tau_{\text{hold}}^{\max}$ (Eq. $\eqref{eq:vln-fm-dual-rate}$), base motion invalidates old pixel goals | Trajectory approaches safety margin without braking; rapid left-right oscillation; reprojected goal jumps onto walls or pedestrians | Treat foundation-model output strictly as a **nominal reference**; cascade a local reflex or velocity/operational-space **CBF-QP safety filter** downstream (`fail-closed` brake if infeasible); compensate async pixel goals for intervening pose motion and discard stale goals immediately when mismatch exceeds threshold | [RUA Ch. 8: Safety Alignment & CBF Guardrails](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [CBF-QP Safety Filter Sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) |
| **Stopping Failures (Premature / Overshoot / Missed Stop)** | Continuous trajectories contain far more "move" frames than "stop" frames; braking coast plus sensor lag causes overshoot; dual-system switches targets prematurely during approach | **$\text{OSR} \gg \text{SR}$**, hovering/jittering just outside the goal tolerance, or false completion claims | Independent Verifier validates true distance and dual-frame stability (never blindly trust policy self-reported `STOP`); apply velocity-ramp limiting in the near-goal zone; honestly report `claimed_done = false` on unreachable or budget-exhausted runs | [VLN Lab §2 Metric Conventions](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics) · [Quaddle Ch. 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) |
| **Stale Frames, Localization Divergence & Clock Skew** | Camera buffers return stale frames whose `t_stamp` is overwritten on receipt; wheel slip drifts `odom`; depth–RGB misalignment | `t_now - t_stamp` spikes, future timestamps `t_stamp > t_now` appear, or localization residual surges | Never overwrite acquisition timestamps; enable **fail-closed admission gates** (see Quaddle Harness illustrative limits: `0.25 s` frame age and `0.045 m` localization residual—always recalibrate to target platform speed and sensors before deployment); reject and halt for relocalization on `None / NaN / Inf` or threshold breach | [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [Quaddle Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **Process Hang & Control Channel Saturation** | Network jitter to planning model, queue backlog, or serial/DDS congestion delays safety stops behind routine action throttling | Watchdog heartbeat timeout, hung RPC calls, or frozen command timestamps | Implement an **unthrottled software E-stop bypass** in an independent process (`safe_stop` / `estop` / `force=True` bypassing dedup, throttling, and optimistic locks; reset requires explicit `operator_ack is True`); high-power hardware must carry a **dual-channel hardware E-stop & STO / SS1 circuit** decoupled from the OS and model stack | [RUA Ch. 2 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Hardware Ch. 2: Physical Safety & Fault Trees](/docs/foundations/hardware/physical-safety-and-fault-trees) |

> **Engineering Bottom Line**: No foundation model, streaming KV scheduler, anti-loop guard, or CBF-QP software filter running on a general-purpose GPU/CPU **can ever replace** certified safety PLCs, hardwired E-stops, Safe Torque Off (STO / SS1), and mechanical end-stops compliant with standards such as ISO 10218-1/2:2025.

## 6. Verified Sources and Verification Boundary Statement \{#verification-boundary}

**Primary Verified Sources**:

1. **NaVILA**: An-Chieh Cheng, Yandong Ji, Zhaojing Yang, Zaitian Gongye, Xueyan Zou, Jan Kautz, Erdem Bıyık, Hongxu Yin, Sifei Liu, Xiaolong Wang. *NaVILA: Legged Robot Vision-Language-Action Model for Navigation*. **RSS 2025**, [arXiv:2412.04453](https://arxiv.org/abs/2412.04453). Official code repository: [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) (`Apache-2.0`).
2. **Uni-NaVid**: Jiazhao Zhang, Kunyu Wang, Shaoan Wang, Minghan Li, Haoran Liu, Songlin Wei, Zhongyuan Wang, Zhizheng Zhang, He Wang. *Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks*. **RSS 2025**, [arXiv:2412.06224](https://arxiv.org/abs/2412.06224). Official code repository: [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) (`MIT`; weights carry `llama2` lineage terms).
3. **StreamVLN**: Meng Wei, Chenyang Wan, Xiqian Yu, Tai Wang, Yuqiang Yang, Xiaohan Mao, Chenming Zhu, Wenzhe Cai, Hanqing Wang, Yilun Chen, Xihui Liu, Jiangmiao Pang. *StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling*. **ICRA 2026**, [arXiv:2507.05240](https://arxiv.org/abs/2507.05240). Official code repository: [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) (`CC BY-NC-SA 4.0`; gated trajectory dataset `cywan/StreamVLN-Trajectory-Data` is also `CC BY-NC-SA 4.0`).
4. **InternVLA-N1 / DualVLN**: Meng Wei, Chenyang Wan, Jiaqi Peng, Xiqian Yu, Yuqiang Yang, Delin Feng, Wenzhe Cai, Chenming Zhu, Tai Wang, Jiangmiao Pang, Xihui Liu. *Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation*. **ICLR 2026 Poster**, [arXiv:2512.08186](https://arxiv.org/abs/2512.08186). Official platform repository: [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) (platform code `MIT`; `InternVLA-N1` model weights and `InternData-N1` dataset `CC BY-NC-SA 4.0`).

**Verification Boundaries**:

- This page is a **frontier architectural survey, engineering trade-off analysis, and safety-fallback design guide**. **Neither the four model checkpoints nor Habitat / Matterport3D / Isaac Lab benchmark evaluations or physical-robot deployments were downloaded or executed in this environment.**
- All concrete in-repo gate thresholds cited in this text (such as Quaddle Harness's `0.25 s` frame age and `0.045 m` localization residual) trace strictly to existing empirically tested chapters (`docs/practices/quadruped/quaddle-mujoco/`) and are not official defaults of the four external papers.
- Before real-world deployment, teams must independently complete: a dedicated legal license audit (separating code / weights / upstream datasets), site- and platform-specific latency and braking-distance measurements, sensor extrinsic calibration and clock-sync verification, and hardware E-stop / STO circuit commissioning.

## 7. Related Reading Across the Site \{#related-reading}

- **Mobile Manipulation & Navigation Core Track**:
  - [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder)
  - [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [Vision-Language Navigation (VLN) Lab (Main Chapter)](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) ([§3.2 VLM / VLA Paradigm Comparison](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#vlm-vla-paradigms) · [§5 Failure Mode Matrix](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes))
  - [Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox (Pure CPU · with `VlnTopoPlayground`)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground)
  - [Sensor Time Synchronization & Extrinsic Projection Verification Sandbox (Pure CPU · 14 Unit Tests)](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)
  - [Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- **Hierarchical VLAs, Async Deployment & Safety Guardrails**:
  - [Petoi Quaddle Ch. 6: VLA Hierarchy & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [Ch. 8: End-to-End VLA Ceilings & Task Decomposition](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) · [Ch. 9: Embodied Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Ch. 10: Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - [Humanoid WBC Foundation Models Frontier (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)
  - [VLA Ch. 13: Edge Low-Latency Deployment & Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Ch. 21: 3D Spatial Representations & Long-Horizon Memory VLAs](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [Ch. 22: Adaptive Action Chunking & Asynchronous Correction](/docs/foundations/vla/adaptive-action-chunking-and-correction)
  - [RUA Ch. 2: Runtime Safety & E-Stop](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Ch. 8: Safety Alignment & CBF Guardrails](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [CBF-QP Real-Time Safety Filter Sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) · [Hardware Ch. 2: Physical Safety Engineering & Fault Trees](/docs/foundations/hardware/physical-safety-and-fault-trees)
