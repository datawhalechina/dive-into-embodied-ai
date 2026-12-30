---
title: "Vision-Language Navigation (VLN) Lab"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "Complete Vision-and-Language Navigation (VLN) engineering roadmap: discrete vs. continuous benchmarks (R2R / VLN-CE / RxR / GOAT-Bench), SPL/SR/NE/OSR metric equations, 3D semantic topological maps and scene graphs, VLFM/NoMaD, VLM/video VLA comparisons, Quaddle SmolVLA, and RUA long-horizon orchestration."
---

# Vision-Language Navigation (VLN) Lab: From 3D Semantic Topological Maps to RUA Long-Horizon Orchestration

Traditional geometric navigation requires a human operator to click `(x, y)` coordinates on a pre-built occupancy grid. In real homes, offices, or laboratories, however, people naturally say: "**Walk out of the bedroom, turn right, go around the dining table, and stop in front of the red block beside the living-room sofa.**" **Vision-and-Language Navigation (VLN)** enables a robot to explore unseen environments, associate cross-room semantics, avoid obstacles, and dock accurately using only natural-language instructions (or multimodal goal prompts) and onboard observations.

In real-world deployment, the core difficulty of VLN goes far beyond "getting an LLM to understand a sentence." It stems from three tightly coupled constraints: **motion and collision dynamics in continuous physical space**, **open-vocabulary 3D spatial memory and exploration efficiency**, and **runtime decoupling between slow semantic reasoning and fast safety-critical execution**. This topic lays out a complete technical roadmap along "**benchmark evolution → metric equations → open-source paradigm comparison → in-repo Quaddle SmolVLA evidence → RUA long-horizon orchestration → failure mitigation matrix → verification boundaries**."

## 1. Discrete vs. Continuous VLN and Open Multimodal Long-Horizon Benchmarks \{#discrete-vs-continuous}

Under the single label of VLN, different benchmarks make drastically different assumptions about environment abstraction, action spaces, and sensing conditions. Before selecting an algorithm or interpreting paper results, you must clarify the gap between **discrete navigation-graph transitions (Discrete VLN)** and **continuous physical control (Continuous VLN)**:

| Benchmark / Task Formulation | Venue & Reference | Environment & Action Space | Instruction / Goal Format | Core Challenges & Engineering Gap |
| :--- | :--- | :--- | :--- | :--- |
| **R2R (Room-to-Room)** | Anderson et al., CVPR 2018 | Discrete panoramic connectivity graph (Matterport3D): teleporting between pre-placed navigation nodes, hiding collisions and base dynamics | Step-by-step English path instructions (e.g., "exit the room, turn left, and stop by the sofa") | Well suited for isolating language grounding and graph reasoning, but hides obstacle avoidance, localization drift, stopping timing, and real camera occlusion |
| **VLN-CE (Continuous Environments)** | Krantz et al., ECCV 2020 | Habitat continuous 3D indoor spaces: low-level discrete/continuous actions (move forward / turn left / turn right / stop) with collisions and wall sliding | Continuous-environment instruction following derived from R2R | Requires handling local geometric obstacles, viewpoint shifts, error recovery, and exact stopping timing; difficulty correlates far more strongly with Sim2Real than discrete graphs |
| **RxR (Room-across-Room)** | Ku et al., EMNLP 2020 | Both discrete graph and continuous-environment tracks (RxR-CE) | Multilingual (English / Hindi / Telugu) fine-grained instructions aligned with annotator pose traces | Longer instructions with denser landmark references, forcing policies to maintain fine-grained spatial-temporal correspondence |
| **ObjectNav (e.g., HM3D)** | Habitat ecosystem standard task | Active exploration and target approach in continuous indoor scenes | Semantic category label (e.g., "find a mug in the kitchen") | Lacks step-by-step route hints; relies on cross-room commonsense reasoning, unknown-space exploration strategies, and instance verification |
| **GOAT-Bench (GO to AnyThing)** | Khanna et al., CVPR 2024 | Lifelong multi-target sequential navigation in continuous environments | Mixed-modality goals: category name / natural-language description / instance image | Switches across multiple targets within the same episode while reusing explored spatial memory, closely reflecting multi-task domestic service |
| **Instruction-Driven Obstacle Avoidance & Compositional Nav (Quaddle)** | This tutorial's [Quaddle VLA Module](/docs/practices/quadruped/quaddle-mujoco/vla-data) | MuJoCo closed-chain quadruped continuous physics (`1 kHz` physics + `50 Hz` CPG + `10 Hz` Skill Token) | Phrase targets, conditional stopping, and sequential multi-stage compositional instructions | Directly exposes the real limits of a 450M end-to-end policy on local obstacle avoidance, stage memory, OOD spin-locks, and weak-side kinematics |

### Selection Guide and Sim2Real Gap Analysis \{#selection-sim2real}

- **When a discrete graph view still helps**: When your goal is to study **high-level cross-room topological planning** (for example, using an LLM to disambiguate multi-step routes over a pre-mapped room/workstation graph) or to isolate vision-language grounding errors in early experiments, a topological graph effectively shrinks the search dimension. Always remember, however, that node connectivity silently grants an oracle that "never hits walls, never drifts, and includes a perfect local planner."
- **Four extra hurdles in continuous simulation and real hardware**:
  1. **Low-level dynamics and nonholonomic constraints**: Real differential-drive wheeled bases, quadrupeds, or humanoids cannot instantaneously rotate to arbitrary headings in place; angular velocity limits, turning radius, bounce, and braking distance directly determine whether the robot clears narrow doorways (see [Mapping & Autonomous Navigation Lab](/docs/practices/mobile-manipulation/navigation-basics/placeholder)).
  2. **Onboard camera extrinsics and restricted FOV**: Discrete panoramic benchmarks supply an unobstructed 360° view, whereas real robots typically carry a forward-facing RGB-D camera with a limited field of view (FOV); low obstacles, table legs, and close-range blind spots trigger missed detections and collisions.
  3. **Continuous stopping and latency**: On a discrete graph, the policy merely picks a node and outputs `STOP`; in the continuous world, it must counteract sensor frame age, odometry drift, and braking coast distance (see [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation)).
  4. **Post-collision recovery**: Once a robot grazes an obstacle, gets wedged, or loses the target from its FOV, a policy without explicit recovery easily falls into in-place oscillation or gets completely lost.

## 2. Core Evaluation Metrics and Diagnostic Conventions \{#metrics}

Evaluating a VLN policy must never stop at reporting a single "final arrival rate"—otherwise you cannot tell "taking a clean shortcut directly to the goal" from "wandering blindly around the house until bumping into the target by luck," nor can you diagnose whether failures come from **never finding the target** or **finding it without stopping**. Major benchmarks (R2R, VLN-CE, RxR, ObjectNav, etc.) jointly report the following metrics, centered on the path-efficiency metric **SPL (Success weighted by Path Length)**:

$$
\begin{equation}\label{eq:vln-spl}
\text{SPL} = \frac{1}{N}\sum_{i=1}^{N} S_i \frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

The symbols and boundary conventions in Equation $\eqref{eq:vln-spl}$ are defined below:

| Symbol | Meaning / Dimension | Value & Boundary Convention |
| :--- | :--- | :--- |
| $N$ | Total number of evaluation episodes | Positive integer; metrics are typically averaged across the full validation or test split |
| $S_i$ | Binary success indicator for episode $i$ | $S_i = 1$ if the policy actively issues a stop within the required success radius (while satisfying platform collision and time limits), and $S_i = 0$ otherwise |
| $l_i$ | Shortest reference path length from start to goal in episode $i$ (`m`) | Usually measured as geodesic distance on the navigation graph or shortest NavMesh path in continuous space; if $l_i = 0$ (starting inside the goal), benchmarks handle it specially or set the ratio to $1$ |
| $p_i$ | Actual path length traveled by the policy in episode $i$ (`m`) | Taking $\max(p_i, l_i)$ in the denominator guarantees the per-episode efficiency factor stays strictly within $[0, 1]$; whenever $S_i = 0$, the episode contributes $0$ |

> **Success-Radius Convention Note**: Success thresholds differ dramatically across tasks—R2R / RxR / VLN-CE typically use an endpoint tolerance of roughly **`3 m`** to absorb natural-language ambiguity; ObjectNav commonly judges arrival around **`1.0 m`** (depending on the benchmark definition, stricter viewpoint or `0.1 m` coordinate rules also exist); meanwhile, robotics tasks targeting grasping docks or tabletop inspection demand centimeter-level precision (for instance, this tutorial's Quaddle independent verifier enforces an **`8.5 cm`** station/goal tolerance, and its VLA arrival criterion uses `< 12 cm`). Comparing raw numbers across benchmarks without aligning distance thresholds and map definitions is meaningless.

| Metric | Definition & Computation Intuition | Engineering Diagnostic Value |
| :--- | :--- | :--- |
| **SR (Success Rate)** | Fraction of episodes meeting all success criteria: $\frac{1}{N}\sum_i S_i$ | Measures the end-to-end baseline of "did the robot ultimately stop inside the goal region as requested?" |
| **SPL** (Eq. $\eqref{eq:vln-spl}$) | Success rate weighted by optimal path efficiency | Penalizes detours, backtracking, and lucky wandering; high SR paired with low SPL indicates missing spatial memory or weak semantic heuristics |
| **NE (Navigation Error)** | Mean distance from the episode's final pose to the true goal (geodesic indoors; Euclidean in local open arenas or tabletops) | Separates "missed the tolerance by a few centimeters" from "ended up in the wrong room entirely" |
| **OSR (Oracle Success Rate)** | Fraction of episodes where the trajectory entered the target success radius **at any point** | **Golden diagnostic metric**: if **$\text{OSR} \gg \text{SR}$**, the policy recognized and passed the goal region but **failed to stop at the right moment** (missed stop, overshoot, or stop-frame class imbalance) |
| **Collision-Free / Safe-Stop Accounting** | Tracks obstacle contact count/duration (e.g., Quaddle's verifier requires `contact_ticks == 0`), fall events, and whether the robot halts safely and reports `claimed = false` on unreachable blocked routes | Prevents inflating SR by ramming obstacles, and cleanly separates **honest incompletion (safe stop)** from **false completion** |

## 3. Mainstream Open-Source Paradigms and Representative Works \{#architectures}

Semantic navigation in the open-source community has evolved along three primary lines: **hierarchical 3D semantic topological maps / scene graphs**, **semantic frontier exploration and unified diffusion navigation**, and **VLM zero-shot waypoint planning / video VLAs / open-knowledge modular composition**. Because different papers span Matterport3D discrete graphs, Habitat continuous simulation, and diverse physical robots with non-aligned protocols and sensor suites, this section presents a **qualitative architectural comparison grounded strictly in verified primary papers—never cross-paper leaderboard fabrication**.

### 3.1 Hierarchical 3D Semantic Topological Maps, Scene Graphs, and Semantic Frontier Exploration \{#scene-graphs-frontier}

```mermaid
flowchart LR
    OBS["RGB-D + Pose Estimate<br/>with original timestamp t_stamp"] --> MAP["Incremental 3D Semantic Mapping<br/>Dense features / object nodes / floor-room-object 3DSG"]
    OBS --> OCC["2D/3D Occupancy Grid & Frontier Extraction<br/>Explored free space ↔ unknown boundary"]
    MAP -->|"Semantic query & topological reachability"| SCORE["Frontier Utility Scoring<br/>Semantic value × path cost × info gain"]
    OCC --> SCORE
    SCORE -->|"Selected target frontier f*"| LOCAL["Local Planner & Low-Level Control<br/>Nav2 / diffusion trajectory / RL gait"]
    LOCAL -->|"New observations close the loop"| OBS
```

The table below summarizes five representative 3D semantic scene graph / topological memory systems (all metadata verified against official publications and primary arXiv records):

| Representative Work | Venue & arXiv | Core Spatial Representation | Open-Vocabulary / Scaling Mechanism | Typical Use Cases & Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **Hydra** | RSS 2022 · [arXiv:2201.13360](https://arxiv.org/abs/2201.13360) | Real-time hierarchical 3D scene graph (metric mesh → topological Places → rooms → objects) | Online incremental construction + hierarchical loop closure and deformation-graph global optimization; original version targets closed-set semantic labels | Established the architectural foundation for real-time online 3DSG mapping and global consistency; open-vocabulary queries require layering foundation-model features |
| **ConceptFusion** | RSS 2023 · [arXiv:2302.07241](https://arxiv.org/abs/2302.07241) | Pixel-aligned **dense 3D open-set multimodal feature map** | Fuses 2D foundation-model multimodal features (text / image / audio) into a SLAM 3D map without 3D fine-tuning | Supports zero-shot open-set spatial queries; dense per-point storage incurs high GPU memory overhead and lacks explicit object/room topology |
| **ConceptGraphs** | ICRA 2024 · [arXiv:2309.16650](https://arxiv.org/abs/2309.16650) | **Object-centric** open-vocabulary 3D scene graph | Aggregates pixel-level 2D semantics into discrete object nodes annotated with LLM/VLM captions and geometric-semantic edges | Greatly reduces dense feature memory footprint and fits object-level querying and manipulation; relies on upstream segmentation and cross-frame association stability |
| **HOV-SG** | RSS 2024 · [arXiv:2403.17846](https://arxiv.org/abs/2403.17846) | **Cross-floor hierarchical open-vocabulary 3D scene graph** (floor → room → object) | Links multi-floor open-semantic topology via a cross-floor Voronoi navigation graph with compact representation size | Built for long-horizon language navigation in large multi-story buildings; online mapping and static-map updates demand compute and sensor calibration |
| **SayPlan** | CoRL 2023 · [arXiv:2307.06135](https://arxiv.org/abs/2307.06135) | Hierarchical 3D scene graph + LLM long-horizon task planner | Introduces *expand-and-contract* semantic search to compress large graphs within context limits, iteratively replanning against scene-graph simulator feedback | Suited for complex multi-room/multi-floor task orchestration; sensitive to initial scene-graph accuracy and symbolic preconditions |

For **online exploration in unknown environments** (where the robot starts without a pre-built map), two representative works illustrate **semantic frontier exploration** and **unified diffusion navigation**:

| Representative Work | Venue & arXiv | Core Mechanism | Map Dependency | Strengths & Engineering Trade-offs |
| :--- | :--- | :--- | :--- | :--- |
| **VLFM** | ICRA 2024 · [arXiv:2312.03275](https://arxiv.org/abs/2312.03275) | Extracts frontiers from a depth occupancy map and uses a VLM (such as BLIP-2) online to construct a language-conditioned **semantic Value Map**, scoring which frontier is most likely to lead to the target zero-shot | No offline semantic map needed; maintains a lightweight 2D occupancy map + value map online | Strong zero-shot open-target generalization and high multi-room exploration efficiency; still depends on reliable depth geometry and odometry to project the value map |
| **NoMaD** | ICRA 2024 · [arXiv:2310.07896](https://arxiv.org/abs/2310.07896) | Extending the GNM / ViNT visual navigation foundation-model lineage, uses a **Goal-Masked Diffusion Policy** to unify "goal-free exploration" and "image-goal navigation" | Requires only historical RGB observations and a lightweight topological subgraph / goal image (no dense 3D metric map) | Diffusion modeling naturally captures multimodal trajectory distributions at forks; without a native open-text interface, it must be paired with an upper-level semantic goal setter |

In semantic frontier exploration, the utility of a candidate frontier $f$ given task goal $g$ and current robot pose $x_t$ can be conceptually formulated as the following trade-off scoring equation:

$$
\begin{equation}\label{eq:vln-frontier-score}
U(f \mid g) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f)
\end{equation}
$$

The symbols in Equation $\eqref{eq:vln-frontier-score}$ are defined below (note: $\alpha, \beta, \gamma$ are **conceptual, task- and normalization-dependent trade-off weights, not hardcoded universal constants from any specific paper**; in practice, terms must be normalized to comparable dimensionless scales—or, as in VLFM, filtered for reachability/safety first and then ranked by semantic value):

| Symbol | Meaning | Engineering Role & Typical Construction |
| :--- | :--- | :--- |
| $f \in \mathcal{F}_t$ | Candidate frontier point/cluster extracted from the occupancy grid at time $t$ | Lies on the boundary between explored free space and unknown space; unreachable or obstacle-hugging candidates must be pre-filtered |
| $g$ | Current language goal or open-vocabulary semantic query | e.g., target object class, descriptive phrase, or subtask anchor |
| $x_t$ | Current estimated robot pose | Sourced from `map → odom → base_link` or local odometry to compute true reachable path cost |
| $U(f \mid g)$ | Composite utility score of candidate frontier | Selects $f^* = \arg\max_{f \in \mathcal{F}_t} U(f \mid g)$ as the next local navigation goal |
| $V_{\text{sem}}(f, g)$ | Semantic value function | Scored by a VLM / vision-language matcher evaluating how strongly the frontier's viewing direction relates to goal $g$ (fusable by view confidence) |
| $C_{\text{geo}}(x_t, f)$ | Geometric reachable path cost | Prefer geodesic / NavFn planned path length over straight-line Euclidean distance (to avoid through-wall illusions), optionally adding turning cost and terrain risk |
| $I_{\text{exp}}(f)$ | Unknown-region information gain | e.g., connected frontier length, newly observable unknown voxels/cells, or unvisited-area bonus to avoid premature semantic local optima |
| $\alpha,\; \beta,\; \gamma \ge 0$ | Non-negative trade-off coefficients | Control semantic guidance strength, travel penalty, and exploration coverage; emphasize $V_{\text{sem}}$ when the target is likely nearby, and retain balanced $I_{\text{exp}}$ and $C_{\text{geo}}$ penalties when exploring large blind regions |

> **Pure-CPU Hands-On Verification**: To compare "no-penalty infinite loops vs. visit-frequency penalty vs. standalone cycle guards and honest stops" alongside dynamic corridor blocking and Dijkstra replanning, run the companion zero-dependency [Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox).

### 3.2 VLM Zero-Shot Waypoint Planning, Video VLAs, and Open-Knowledge Composition \{#vlm-vla-paradigms}

When environments change rapidly, when heavy 3D reconstruction pipelines are undesirable, or when a single model should map streaming video directly to multi-task navigation behaviors, the community has explored a second family of paradigms:

| Representative Work | Venue & arXiv | Input → Output Contract | Map Dependency | Core Mechanism & Architectural Trade-offs |
| :--- | :--- | :--- | :--- | :--- |
| **NavGPT** | AAAI 2024 · [arXiv:2305.16986](https://arxiv.org/abs/2305.16986) | Textified panoramic visual observations + history + candidate waypoints → explicit language reasoning and discrete navigation action | Requires discrete candidate-viewpoint graph | Early validation of zero-shot LLM explicit reasoning and interpretable decision traces; bottlenecked by visual captioning information loss and inference latency |
| **NavGPT-2** | ECCV 2024 · [arXiv:2407.12366](https://arxiv.org/abs/2407.12366) | Aligned visual observation features + instruction + navigation graph state → interpretable reasoning text and policy action prediction | Requires graph-structured policy network | Bridges visual features into a frozen LLM alongside a dedicated navigation policy network, narrowing the gap to specialized VLN models while preserving reasoning traces |
| **NaVid** | RSS 2024 · [arXiv:2402.15852](https://arxiv.org/abs/2402.15852) | Online monocular first-person RGB video stream + language instruction → low-level continuous navigation actions | **No map, no depth, no preset waypoints** | Representative monocular video VLM/VLA navigation model; eliminates depth and extrinsic dependencies, though monocular scale estimation and long-range backtracking remain challenging |
| **NaVILA** | RSS 2025 · [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) | Video stream + natural language → mid-level spatial language commands (e.g., move forward by distance / turn by angle) → **low-level RL locomotion policy** | **No pre-built global map** | Explicitly decouples "slow semantic VLA" from "fast balance locomotion" for legged robots, preventing low-rate VLAs from outputting high-frequency joint torques directly |
| **Uni-NaVid** | RSS 2025 · [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) | Online monocular RGB video stream + multi-task instructions → unified low-level navigation actions | **No map, no depth, no preset waypoints** | Uses online token merging to compress redundant spatiotemporal video tokens, unifying VLN, ObjectNav, EQA, and human following in one model |
| **OK-Robot** | RSS 2024 · [arXiv:2401.12202](https://arxiv.org/abs/2401.12202) | Natural-language object query + RGB-D scan/observations → navigation primitives + open-set grasping and placement | Lightweight open-vocabulary spatial memory | **Systems-first** exemplar: zero task-specific end-to-end retraining; composes off-the-shelf open-vocabulary detectors/VLMs, navigation, and manipulation primitives for zero-shot home pick-and-place |

> **Frontier Deep Dive**: For verified paper authors and code/data/model license distinctions across **NaVILA**, **Uni-NaVid**, **StreamVLN**, and **InternVLA-N1 / DualVLN**, conceptual context and KV-cache complexity equations, a three-generation navigation trade-off matrix, and long-horizon failure modes with deterministic safety fallbacks, see the dedicated chapter [Embodied Navigation VLA and Streaming VLN Foundation Models Frontier Guide](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models).

**Engineering Selection Quick-Reference Table**:

| Engineering Constraint / Target Scenario | Preferred Technical Route | Core Rationale |
| :--- | :--- | :--- |
| Stable SLAM/LiDAR/RGB-D mapping available; long-term multi-room/multi-floor reuse | **Hierarchical 3D semantic scene graph** (Hydra / ConceptGraphs / HOV-SG) + Nav2 | Persistent, auditable memory that plugs cleanly into deterministic obstacle avoidance and task planning (e.g., SayPlan) |
| Entering unfamiliar indoor spaces with no offline scan; searching by open semantics | **Semantic frontier exploration** (VLFM) + local planner | Avoids full pre-mapping; online value maps sharply cut blind traversal |
| Monocular RGB only, or minimal depth/calibration pipeline overhead | **Video VLA navigation** (NaVid / Uni-NaVid) or visual diffusion navigation (NoMaD) | Lowers sensor calibration cost, but requires close attention to long-horizon backtracking, frame-rate budgets, and a collision-safety shell |
| Legged / humanoid platforms with high dynamic balance risk | **Hierarchical mid-level command / skill interface** (NaVILA paradigm or Quaddle SmolVLA + CPG) | Never let a low-rate foundation model output high-rate joint torques directly; isolate fall protection and gait stability in the lower layer |
| Rapidly assembling a real-world "find + pick" end-to-end indoor demo | **Open-knowledge modular composition** (OK-Robot paradigm) + RUA contract wrapper | Swappable modules and per-stage regression tests yield far cleaner fault isolation than a monolithic black-box checkpoint |

### 3.3 In-Repo Reproducible Baseline: Petoi Quaddle SmolVLA 450M and Hierarchical Task Decomposition \{#quaddle-baseline}

Beyond theoretical comparisons, this repository provides a **real hierarchical VLN baseline that can be fine-tuned and closed-loop evaluated within a 10 GB VRAM budget**—**Petoi Quaddle SmolVLA 450M** (full reproduction in [Chapter 6: VLA Hierarchy & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data), [Chapter 7: SmolVLA Fine-Tuning & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training), [Chapter 8: End-to-End VLA Ceilings & Task Decomposition](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition), and [Appendix B: Negative Results & Training Speed Ceiling](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)):

- **Tri-rate hierarchical architecture**: **SmolVLA 450M (`lerobot/smolvla_base`)** outputs 2D discrete Skill Tokens (`forward / steer_L / steer_R / stop`) at **`10 Hz`**, passed to a **`50 Hz` lookup-table CPG gait controller** (corresponding to physical OpenCat commands `kwkF / ktrL / ktrR / kbalance`) driving **`1 kHz` MuJoCo closed-chain physics**. The SigLIP vision encoder and VLM language backbone (~350M) remain frozen, while only the projection layer and Flow Matching action expert (`99.88M` trainable parameters measured) are fine-tuned.
- **10 GB VRAM and 8.2× training speedup evidence**: Standard `lerobot-train` consumes ~5 GB VRAM at `batch_size = 4`; at `batch_size = 32`, regular training peaks at `11.4 GB` VRAM and `509 ms/step`. By combining **offline frozen vision-feature caching + gradient-split forward pass + Flash SDPA + `torch.compile`**, **per-step training time drops to `62.5 ms/step` (8.2× lossless speedup, gradient cosine similarity `0.996+`, peak VRAM down to `3.4 GB`)**. Note that `8.2×` measures **training step throughput**, not edge inference latency.
- **Measured L1–L4 capability ladder summary** (controlled comparison in the same environment and seeds):

| Curriculum Level | Pure End-to-End Baseline | Hierarchical / Temporal Ensembling Solution | Measured Findings & Source |
| :--- | :---: | :---: | :--- |
| **L1 Instruction Following** | **100%** | — | Single-step vision-language mapping fits end-to-end SmolVLA naturally ([Ch. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training)) |
| **L2 Visual Navigation** (20 ep) | `6 / 20` (30%, 18k fixed queue) | **`18 / 20` (90%)** | Adding eval-time ACT-style Temporal Ensembling (`replan_steps = 5`, `k = 0.01`, zero retraining) raises success to `17 / 20` (85%; 17/17/16 across three independent runs); adding 48 `seq-depart` episodes fine-tuned to 22k reaches `18 / 20` ([Ch. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Appendix B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)) |
| **L3 Obstacle Avoidance** (goal `< 12 cm`, non-goal collision `< 9 cm`) | `3 / 20` (15%, 200 ep / 6k steps) → `2 / 20` (10%, 600 ep / 12k steps) | **`16 / 20` (80%)** | Tripling dataset size slightly degraded performance; reusing the frozen L2 skill under a deterministic reflex layer (when obstacle `< 15 cm` within front `±100°`, steer around for `0.8 s` and flush the ensembling buffer) broke the ceiling immediately ([Ch. 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)) |
| **L4 Conditional Composition** (stop on green + red then blue) | **`0 / 20` (0%)** | **`17 / 20` (85%)** | Deterministic orchestrator decomposes stages and dispatches native training phrases: "stop on green" `10 / 10`; "red then blue" achieves `10 / 10` on red, `10 / 10` on transition, and `7 / 10` on blue (the remaining 3 failures stem from a weak-side tight-turn kinematic bottleneck when departing close to a block, [Ch. 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)) |

:::caution[Explicit Privileged Simulation Boundary: `bearing` and `dist`]
In Quaddle's current training baseline, `observation.state` is `[4 servo angles, vx, wz, bearing, dist]`, where the final two dimensions (target relative bearing `bearing` and distance `dist`) are computed from simulator geometry ground truth. Before deploying to real hardware, these two dimensions must be replaced by **overhead color/tag localization** or an **onboard visual target tracker** (see [Chapter 6](/docs/practices/quadruped/quaddle-mujoco/vla-data#observation) and [Chapter 12: System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)).
:::

## 4. RUA Long-Horizon Navigation Orchestration Architecture \{#rua-orchestration}

Once VLN enters realistic multi-room, long-running deployments—where camera frame buffers freeze, odometry drifts, corridors become temporarily blocked, and upper-level models time out or hallucinate—wrapping a VLA policy or VLM inside a naïve `while True` loop will inevitably fail. Aligning with [RUA Theory Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety) and [Edge Tri-Rate Asynchronous Deployment Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), the **RUA (Robot-Use Agent) orchestration architecture** for long-horizon navigation strictly decouples five responsibilities:

```mermaid
flowchart TB
    subgraph PLAN["Low-Rate Planning Layer (Event-Driven LLM / VLM · PlannerBackend)"]
        AGENT["Semantic Planning & Exception Arbitration: wakes only at start or open exceptions<br/>allowed_actions whitelist · timeout=20 s · max_retries=0"]
    end

    subgraph HARNESS["Deterministic Harness Execution Shell (fail-closed)"]
        QUEUE["Single-Writer FIFO Idempotent Queue<br/>idempotency_key dedup + expected_state_version optimistic lock"]
        GATE["Hard Admission Gates<br/>Frame age ≤ 0.25 s · Loc. residual ≤ 0.045 m · Blocked-route check"]
        REFLEX["Local Reflex Layer (L3 Obstacle Avoidance)<br/>Close-obstacle preemption + ensembling buffer flush on exit"]
        VERIFY["Independent Verifier (isolated from executor)<br/>Checks source/timestamp/color + 8.5 cm arrival tolerance + zero collision"]
    end

    subgraph SKILL["Reusable VLN / VLA Atomic Skill Layer (NavigationSkill Protocol)"]
        VLA["Semantic Exploration / Navigation Skill: reset / decide<br/>e.g., VLFM / Nav2 semantic waypoint / Quaddle SmolVLA / deterministic expert"]
    end

    subgraph CTRL["Low-Level High-Rate Control Layer"]
        LOW["Nav2 Local Control / 50 Hz CPGStepper / RL Gait<br/>OpenCatBridge serial dedup & throttling (min_interval_s=0.2 s)"]
    end

    ESTOP["Rate-Limit-Exempt Latched E-Stop Bypass (bypasses dedup, throttling & version lock)<br/>stop / safe_stop / force=True · Watchdog · Hardware STO"]
    LOG["Append-Only Audit Trace (trace.json / opencat_tx.jsonl)"]

    AGENT -->|"Subgoal with idempotency_key & version lock"| QUEUE
    QUEUE --> GATE
    GATE -->|"Preconditions passed"| VLA
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| AGENT
    GATE -->|"NO_VALIDATED_BYPASS (blocked)"| ESTOP
    VLA -->|"Skill Token / waypoint"| REFLEX
    REFLEX --> LOW
    LOW -->|"Observation snapshot with original t_stamp"| VERIFY
    VERIFY -->|"Passed: advance state_version"| AGENT
    VERIFY -->|"Recoverable fault: bounded retry / relocalize"| QUEUE
    VERIFY -->|"Unrecoverable: claimed=false"| ESTOP
    ESTOP -.->|"Highest-priority direct path"| LOW
    GATE -.->|"Append rejection reason"| LOG
    VERIFY -.->|"Append verifier verdict"| LOG
```

### Scheduling Mode Comparison: `fixed` vs. `step` vs. `event` \{#scheduling-modes}

In this repository, `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` implements all three scheduling modes side by side on the same MuJoCo corridor model and independent verifier (see [Quaddle Chapter 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) and [Chapter 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)):

| Scheduling Mode | Upper-Level Decision Frequency | Local Frame-Age / Residual Gates | 30-Episode Fault-Injection Result (5 Scenarios × 2 Seeds × 3 Modes) |
| :--- | :--- | :---: | :--- |
| **`fixed` (Rule-Based)** | Zero model calls; hardcoded fixed route | Enabled (`0.25 s` / `0.045 m`) | `blocked` `2/2` safe stops; remaining 4 scenarios **`8/8` true completions, zero false completions**, but cannot adapt to open-language instruction changes |
| **`step` (Step-by-Step Managed)** | Queries Agent before every navigate / capture / finish step | Disabled (blindly trusts single-step return) | `blocked` `2/2` safe stops; remaining 4 scenarios only **`2/8` true passes with `6` critical false completions** (`drift` / `stale` / `combined` all falsely claimed success) |
| **`event` (Event-Driven Harness)** | Wakes Agent only at mission start or on open exceptions; high-rate checks run locally | Enabled (`0.25 s` / `0.045 m`) | `blocked` `2/2` safe stops; remaining 4 scenarios **`8/8` true completions, zero false completions**, zero falls and zero obstacle collisions across the batch, with far fewer LLM calls |

- **Five-layer VLA-in-Harness closed-loop reference**: In the CPU dry run (`--suite vla_mission --task stop_on_green --skill-backend expert --seeds 7000 --inject-stale --export-opencat`, MuJoCo `3.16.0`), the mission passes verification within `10.5 s` (`verified: true`); the injected `0.85 s` stale frame is caught once by the admission gate (`stale_rejects: 1`) and immediately enforces `stop`; `85` calls from the `10 Hz` layer are deduplicated and throttled by `OpenCatBridge` (`min_interval_s = 0.2 s`) into only `8` valid serial tokens, while `stop / safe_stop / stand` and `force=True` **unconditionally bypass throttling** and remain protected by latched `estop()` and `watchdog_timeout_s = 1.5 s` (physical hardware still requires an independent physical E-Stop/STO loop).
- **Smooth handoff to mobile manipulation**: Wrapping VLN as a side-effect-explicit `NavigationSkill` (exposing `reset / decide` plus independent postcondition evidence) plugs directly into the "Navigate → Dock (IRM docking) → Local Visual Servoing → Manipulate" pipeline in the [Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder).

## 5. Typical Failure Modes and Engineering Mitigation Matrix \{#failure-modes}

The table below catalogs seven recurring VLN and long-horizon semantic navigation failure modes across simulation and hardware, along with root causes, observable diagnostic signals, and deterministic mitigations:

| Failure Mode | Physical / Model Root Cause | Observable Diagnostic Signal | Deterministic Mitigation & Boundary | Paired Site Reference |
| :--- | :--- | :--- | :--- | :--- |
| **Viewpoint Occlusion** | Narrow forward camera FOV, furniture/table legs/crowds blocking the goal, or camera height below tabletops | Detection confidence drops intermittently to zero; target disappears around corners; OSR stalls while backtracking repeats | Add multi-view or active yaw scanning (Active Perception), persist observed nodes in a 3D scene graph, and fall back to frontier exploration instead of driving blindly forward | [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder) · [Sensor Extrinsics & Projection](/docs/foundations/perception/sensor-projection) |
| **Semantic Hallucination (False Positive / Absent Target)** | Open-vocabulary detectors or VLMs misfire on visually similar distractors, or the target is absent from the scene | Secondary close-range verification fails upon arriving at a high-value region; repeated visits to same-color distractors; persistent `MARKER_UNCONFIRMED` | Require multi-frame temporal consistency and close-range re-verification (dual-view / high-res crop check); enforce time and attempt budgets for absent targets and report honest incompletion once exhausted | [Quaddle Ch. 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [RUA Ch. 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety) |
| **High OSR, Low SR (Failure to Stop)** | Trajectory datasets contain far more "move" frames than "stop" frames, or braking coast and pose delay cause overshoot | **$\text{OSR} \gg \text{SR}$**, NE clusters just outside the success radius, and replay shows the robot brushing past the goal | Upweight stop-transition frames during training; mount explicit distance/arrival checks and deceleration ramps at deployment, leaving final arrival confirmation to an independent Verifier | [Section 2 Metric Diagnostics](#metrics) · [Quaddle Ch. 6](/docs/practices/quadruped/quaddle-mujoco/vla-data) |
| **Exploration Loop & In-Place Oscillation** | Context window too short to remember visited areas; sign flips across action-chunk boundaries trigger OOD spin-locks; heading deadband chattering | Trajectory loops in tight pockets; SPL drops sharply while SR stalls; alternating positive/negative steering commands over consecutive ticks | Track visited grids / explored frontiers and enforce minimum gear dwell (`0.4 s` dwell in Quaddle); enable ACT-style Temporal Ensembling across chunk boundaries (`replan_steps = 5`, `k = 0.01`) | [Quaddle Ch. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Appendix B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) |
| **Odometry Drift / Stale Cached Frames** | Wheel slip or gait error accumulation, or camera buffer queues returning old frames whose timestamps are overwritten on receipt | `t - t_stamp` spikes; ground-truth trajectory diverges from `odom`; `FRAME_STALE` or `LOCALIZATION_DIVERGED` triggers; ungated `step` mode produces false completions | Never overwrite acquisition timestamps `t_stamp`; enforce fail-closed Harness gates (e.g., Quaddle's `0.25 s` frame age and `0.045 m` residual limits) and immediately stop to relocalize or back up and re-acquire | [Quaddle Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [Odometry & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) |
| **Blocked Corridor (`NO_VALIDATED_BYPASS`)** | Dynamic barriers, closed doors, or clutter sever the planned path with no validated collision-free detour | Planner repeatedly finds no path; costmap lethal inflation closes the passage; state machine triggers `route_blocked` | Forbid unverified blind probing; trigger unthrottled `safe_stop`, record `NO_VALIDATED_BYPASS`, and honestly report `claimed = false` with blocker location to the planner or operator | [Quaddle Ch. 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **Cross-Lighting / Cross-Simulator Sim2Real Drop** | Color shifts, specular shadows, camera tilt/intrinsic mismatch, or unmodeled floor friction and actuator latency | Offline/sim metrics hold steady while real-world or cross-site success plunges and false positives drift with color temperature | Apply brightness/color-temperature/random-crop and camera-pose augmentations during training; measure intrinsics, extrinsics, and braking delay, and ramp up through four staged acceptance gates | [Quaddle Ch. 11](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Ch. 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) |

## 6. Verification Boundaries and Theory / Practice Entry Points \{#hands-on}

### 6.1 Verification Boundary Statement \{#verification-boundary}

:::note[Evidence Scope and Verification Boundaries]
- This page serves as a **systematic survey, architectural guide, and in-repo empirical summary** for Vision-and-Language Navigation (VLN). **No new Habitat, Matterport3D, HM3D, RxR, or GOAT-Bench leaderboard runs were executed in this task.** All external papers (Hydra, ConceptFusion, ConceptGraphs, HOV-SG, SayPlan, VLFM, NoMaD, NavGPT, NavGPT-2, NaVid, NaVILA, Uni-NaVid, OK-Robot) are compared **qualitatively from verified primary metadata**, without stitching together cross-protocol benchmark scores.
- All quantitative engineering parameters and experimental results on this page (SmolVLA 450M, `10 GB` VRAM budget, `509 ms/step → 62.5 ms/step` `8.2×` **training** speedup, L1–L4 success rates, 30-episode fault-injection matrix, `0.25 s` frame age, `0.045 m` localization residual, `8.5 cm` tolerance, `NO_VALIDATED_BYPASS`, `timeout = 20 s` / `max_retries = 0`, `min_interval_s = 0.2 s`, and `watchdog_timeout_s = 1.5 s`) trace strictly to `docs/practices/quadruped/quaddle-mujoco/` chapters, `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py`, and `opencat_bridge.py` (see [RUA Ch. 2 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop)).
- As noted in [§3.3](#quaddle-baseline), Quaddle's current VLA observations include simulated geometric ground truth (`bearing` and `dist`); prior to physical robot deployment, you must replace them with visual localization, perform system identification (measuring velocity, deceleration, braking distance, and link latency), and wire an independent hardware E-Stop / Safe Torque Off (STO) circuit.
:::

### 6.2 Theory Prerequisites, Cross-Module Links, and Practice Entry Points \{#related-links}

- **Reproducible Navigation & Harness Labs in This Repo**:
  - [Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox (Pure CPU · 12 Unit Tests)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
  - [Embodied Navigation VLA and Streaming VLN Foundation Models Frontier Guide: NaVILA, Uni-NaVid, StreamVLN, and InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models)
  - [Petoi Quaddle Ch. 6: VLA Hierarchy & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data)
  - [Petoi Quaddle Ch. 7: SmolVLA Fine-Tuning, 8.2× Speedup & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
  - [Petoi Quaddle Ch. 8: End-to-End VLA Ceilings & Task Decomposition (L3/L4)](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)
  - [Petoi Quaddle Appendix B: Negative Results & Training Speed Ceiling](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)
  - [Petoi Quaddle Ch. 9: Embodied Harness Architecture & Five-Role Split](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
  - [Petoi Quaddle Ch. 10: Fault Injection, Pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - [Petoi Quaddle Ch. 11: OpenCat Protocol & Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Ch. 12: System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
  - [CS123 Ch. 7: Language Control (LLM Tool-Calling Framework)](/docs/practices/quadruped/cs123/llm-control) (currently in Chinese) · [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)
- **Foundational Theory & Systems Infrastructure**:
  - [Multimodal Model Foundations (VLM Intro)](/docs/foundations/vlm/intro) · [VLA Series Guide](/docs/foundations/vla/vla-intro) · [Edge Low-Latency Deployment & Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [RUA & Agentic Robotics Guide](/docs/foundations/agentic-robotics/intro) · [From VLA to RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [Runtime, MCP Contracts & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building & Evolving Agents](/docs/foundations/agentic-robotics/building-and-evolving-agents)
  - [World Models Chapter 8: 3DGS Sim2Real Rendering Transfer and Open-Vocabulary 3D Scene Graphs (SplatSim / RoboSplat / ManiGaussian(++) / ConceptGraphs / Hydra)](/docs/foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs)
  - [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [Cameras, LiDAR & IMU Extrinsics & Projection](/docs/foundations/perception/sensor-projection)
- **Track Navigation**:
  - [← Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder) · [← Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) · [Mobile Base + Robot Arm Coordinated Manipulation Lab →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
