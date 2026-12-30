---
title: "Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "Upgrade from single-task imitation learning to an embodied data flywheel: LeRobotDataset Parquet+MP4 format, UMI vs. leader-follower teleoperation, co-training recipes, in-depth comparison of classic and next-generation open benchmarks (VLA-Arena, LIBERO-Plus/PRO, RoboCasa365, RoboTwin 2.0), and a reproducible evaluation report template."
---

# Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks

Compared with writing reward functions from scratch for reinforcement learning, **Imitation Learning** lets us quickly stand up tabletop manipulation policies—such as grasping, handovers, and peg-in-hole insertion—from dozens to a few hundred high-quality demonstrations. In real engineering practice, however, the naïve loop of "collect one batch of demos → train once → hope it works at deployment" almost always hits a wall: distribution shift, incompatible multi-source datasets, falling offline loss paired with closed-loop collapse, and discarded failure trajectories.

What steadily drives success rates upward is not a single hyperparameter tweak, but an **Embodied Data Flywheel**: organizing multimodal trajectories in standardized storage, matching collection modalities and co-training / data-mixing recipes to the project stage, evaluating honestly on reproducible open-source benchmarks and held-out splits, and feeding failure states and expert corrections back into the next training cycle.

:::note[Evidence Scope and Verification Boundaries]
This chapter strictly separates two categories of information:

1. **In-repo verified evidence and primary protocol definitions**: Data pipelines and experimental results are cited from projects verified within this repository (LeRobot course notes, ACT CUDA/ROCm, π₀.₅ + RECAP, Quaddle SmolVLA, RUA Robot-Arm MCP Sandbox, and VLA theory deep-dives). For the next-generation benchmarks in §7.2 (VLA-Arena, LIBERO-Plus, LIBERO-PRO, RoboCasa365, and RoboTwin 2.0), only **task structures, perturbation axes, asset/data scales, and evaluation protocol definitions** publicly documented in their primary arXiv papers and official GitHub repositories are summarized.
2. **Results omitted because they are not reproduced in-repo**: This chapter **does not excerpt external leaderboard success rates, model rankings, hardware throughput FPS, or VRAM estimates that have not been reproduced and verified in this repository**, and avoids relaying cross-model score comparison tables from papers. Refer to each official repository for exact suite details and pinned code commits.
:::

## 1. Embodied Data Flywheel Closed-Loop Workflow \{#workflow}

Upgrading from one-off training scripts to an iterative flywheel requires connecting six stages—**contract design → collection → curation & indexing → co-training & fine-tuning → evaluation & checkpoint selection → failure flowback**:

```mermaid
flowchart LR
    A["1. Scene & Contract Design · Views / Rate / Action Semantics / Splits"] --> B["2. Multi-Source Collection · Teleop / UMI / Sim / Human Video / Rollouts"]
    B --> C["3. LeRobotDataset Curation & Indexing · data/ + videos/ + meta/"]
    C --> D["4. Co-Training & Policy Fine-Tuning · Pretrain → Finetune · ACT / DP / VLA"]
    D --> E["5. Closed-Loop & Benchmark Eval · Fixed Seeds / Held-Out Ckpt Selection"]
    E --> F["6. Failure Mining & Flowback · DAgger Corrections / RECAP Advantage Labels"]
    F -.->|"Expand coverage & re-init from pretrained base"| B
```

Three bottlenecks most commonly stall iteration across this loop:

1. **Inconsistent collection**: conflicting operator styles, unfixed camera views, or kinematic retargeting introducing systematic bias;
2. **Non-reusable data**: the "small-files disaster", mismatched field names vs. control semantics, or normalization statistics leaking from held-out splits;
3. **Self-deceptive evaluation**: picking checkpoints solely from training loss or a single "pretty success video", failing to localize where failures occur or to feed failure experience back into the next round.

---

## 2. LeRobotDataset: Disk Layout, Temporal Windows, and Engineering Pitfalls \{#lerobot-dataset}

Robot learning data simultaneously exhibits four traits: **multimodality** (multi-view images, proprioceptive state, actions, language, and optional tactile signals), **strong temporal structure** (actions depend on past and future context), **episode boundaries** (organized per trajectory), and **high dimensionality**. Following the concrete layout verified in our [LeRobot course notes](/docs/practices/robot-arm/data-collection/lerobot-course) (currently in Chinese) and [`codes/practices/vla/recap/data.py`](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/practices/vla/recap/data.py), `LeRobotDataset` decouples efficient on-disk storage from the upper-level PyTorch tensor interface.

:::tip[Read Metadata Before Assuming Version Details]
Different LeRobot releases vary in directory sharding granularity and auxiliary metadata filenames (for example, our `recap` reproduction follows the **LeRobot v2.1** layout used by OpenPI with `meta/episodes.jsonl` and per-episode path templates, whereas the Quaddle SmolVLA chapter uses **LeRobot v3.0**, and the ACT tutorial pins `lerobot==0.6.1`). Before integrating any dataset, always inspect `meta/info.json` to confirm the actual path templates and field names—**never hardcode unverified version assumptions**.
:::

### 2.1 Three-Layer Disk Organization and Avoiding the "Small-Files Disaster" \{#lerobot-three-layers}

Storing every image frame of massive episodes as an individual file rapidly overwhelms filesystem inodes and I/O throughput. A typical `LeRobotDataset` organizes data into three layers on disk:

```text
<dataset_root>/
├── data/          # Tabular layer (Parquet): low-dim high-rate states, actions, timestamp, frame_index, episode_index, index, task_index
├── videos/        # Visual layer (MP4): consolidated video streams per camera view, avoiding millions of tiny image files
└── meta/          # Metadata & index layer (JSON / JSONL):
    ├── info.json      # Schema (features), fps, total_episodes, chunks_size, data_path / video_path templates
    ├── stats.json     # Feature normalization statistics (mean/std/min/max or quantiles depending on pipeline)
    ├── tasks.jsonl    # Mapping from task_index → natural-language task description
    └── episodes.jsonl # (e.g., in OpenPI v2.1 layout) episode_index, length, tasks, and custom flags such as is_success
```

When onboarding an unfamiliar dataset, inspect it **top-down in index order** (matching the course workflow):

1. `meta/info.json` → verify control frequency, camera keys, action dimensionality, and path templates;
2. `meta/stats.json` → check state/action units, anomalous extrema, and zero-variance dimensions;
3. `meta/tasks.jsonl` (and `meta/episodes.jsonl` when present) → verify language labels and episode-length distributions;
4. Spot-check a `data/*` Parquet file → confirm `timestamp` is monotonically increasing and `episode_index` / `frame_index` are contiguous;
5. Spot-check `videos/*` MP4 streams → confirm camera orientation, image sharpness, and absence of black or dropped frames.

### 2.2 `delta_timestamps` Temporal Windows and Padding Masks \{#lerobot-delta-timestamps}

Robot control rarely depends on "the current single frame" alone—consecutive observations reveal velocity and pre-contact approach cues, while predicting a future action chunk is key to suppressing closed-loop compounding error. `LeRobotDataset` uses `delta_timestamps` to explicitly declare a set of time offsets $\{\delta_i\}$ relative to the current timestamp $t$ (in seconds, aligned to the dataset's `fps`).

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

# Example: use the frame 100 ms ago and current frame as visual context, while predicting a 4-frame action chunk
delta_timestamps = {
    "observation.images.up": [-0.1, 0.0],
    "action": [0.0, 0.1, 0.2, 0.3],
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps,
)
sample = dataset[100]
# sample["observation.images.up"] -> [2, C, H, W]
# sample["action"]                -> [4, action_dim]
```

Comparison of three common window configurations:

| Typical Usage | Observation Offsets Example | Action Offsets Example | Applicable Policy & Purpose |
| :--- | :--- | :--- | :--- |
| **Single-step Behavioral Cloning** | `[0.0]` | `[0.0]` | Quickly validate the minimal pipeline (current frame → current action) |
| **Observation History Window** | `[-0.2, -0.1, 0.0]` | `[0.0]` | Supply velocity, pre-occlusion context, and object motion trends |
| **Action-Chunk Prediction** | `[-0.1, 0.0]` | `[0.0, 0.1, 0.2, 0.3]` | Future action-sequence supervision for ACT / Diffusion Policy / VLAs |

**Boundary padding and mask constraints**: When a requested offset $t + \delta_i$ crosses the start ($0$) or end ($L - 1$) of an episode, `LeRobotDataset` automatically pads with boundary frames and returns a **padding mask** indicating which timesteps are real vs. padded. When writing a custom training loop, **you must mask out padded action steps in the action reconstruction loss**; otherwise, the policy will learn stiff end-of-episode stalls or erroneous extrapolation.

### 2.3 Local Download vs. Streaming Loading and Common Engineering Pitfalls \{#lerobot-loading-and-pitfalls}

| Loading Mode | Representative API | Strengths | Costs & Limitations | Best-Fit Stage |
| :--- | :--- | :--- | :--- | :--- |
| **Local Download** | `LeRobotDataset` | Full random shuffling, stable multi-epoch reads, no network jitter | Consumes local disk; initial download takes time | Formal multi-epoch training, repeated ablations, offline feature caching |
| **Streaming Read** | `StreamingLeRobotDataset` | Saves local storage, easy to switch/probe multiple datasets, suited to cloud nodes | Depends on stable bandwidth; limited random access | Data exploration, quick mixing-ratio probing, disk-constrained experiments |

In engineering practice, the following four **schema and normalization pitfalls** are the most insidious:

1. **Normalization statistics leakage and mismatched conventions**: `meta/stats.json` (or OpenPI's `norm_stats.json`) **must never include held-out validation/test splits**. Following our [π₀.₅ + RECAP reproduction](/docs/practices/vla/recap) (currently in Chinese), compute `norm_stats.json` strictly on the isolated `sft` split and reuse it for `train` and `eval`. During cross-dataset co-training, also guard against outliers—as covered in the [π₀.₅ chapter](/docs/foundations/vla/pi05_open_world), `1%`/`99%` quantile normalization into `[-1, 1]` is far more robust than naïve min-max scaling.
2. **Matching tensor shapes with mismatched control semantics**: Two datasets both having an `action` field of the same dimension does not mean they can be concatenated directly—always verify **absolute joint angles vs. delta end-effector poses**, **target commands vs. measured states** (for instance, ALOHA/ACT training uses **leader** target joint angles as action labels rather than load-lagged follower readings), units (radians vs. degrees), and gripper open/close sign conventions.
3. **Unrebuilt boundary indices after filtering or merging**: Manually dropping frames or removing failed episodes without re-validating `frame_index`, `episode_index`, `length`, or `task_index` contiguity easily causes cross-episode sampling or task-label mismatches. Enforce assertions during data preparation just like `codes/practices/vla/recap/data.py`: `len(table) == length`, `frame_index == np.arange(length)`, and a unique task label per episode.
4. **Random video seeking becoming a compute bottleneck**: Frame-by-frame random `seek` on long MP4 files starves the GPU while waiting on CPU decoding. During training and offline value inference, decode sequentially per episode (as in `recap` inference optimization); when full FFmpeg shared libraries are available, evaluate `torchcodec` over `pyav` (see our [ACT AMD ROCm guide](/docs/practices/amd/vla-act) (currently in Chinese)); and when freezing the vision encoder, cache image embeddings offline (see [Quaddle Chapter 7](/docs/practices/quadruped/quaddle-mujoco/vla-training)).

---

## 3. Collection Modalities Compared: UMI Handheld Gripper vs. Leader-Follower Teleoperation vs. Human Video \{#collection-modalities}

The ceiling of a data flywheel is determined not just by "how many trajectories were collected", but by the **kinematic bias, occlusion patterns, and time-synchronization quality** inherent to the collection modality itself. The table below compares five mainstream collection modalities from an engineering feasibility standpoint (without fabricating fluctuating cross-vendor pricing or FPS claims):

<div className="wide-table">

| Collection Modality | Cost & Portability | Kinematic Alignment & Retargeting | Force / Tactile & Dynamics Feedback | Time Sync & Key Risks | Best-Fit Stage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UMI (Universal Manipulation Interface) Handheld Gripper** (portable gripper + onboard camera + pose tracking) | Extremely portable; enables parallel off-robot collection anywhere with lower hardware burden than a full bimanual teleop rig | Relies on **isomorphic gripper geometry** and accurate camera-to-gripper extrinsic calibration to map handheld 6-DoF trajectories to the robot end-effector | No motor back-drivable torque feedback; operator feels contact directly by hand, while the policy lacks robot dynamic lag information | Requires tight timestamp sync between visual frames and SLAM/VIO poses; rapid swinging, textureless white tables, or occlusion trigger tracking drift | Rapidly scaling visual and scene diversity across many real environments for tabletop pick-and-place / everyday tasks |
| **Leader-Follower Teleoperation** (e.g., SO-101 / ALOHA) | Requires dedicated workstation and leader-arm hardware, low portability; low-cost single arms (e.g., SO-101) lower entry barriers | **Zero retargeting error** with 1:1 isomorphic joint-space mapping; directly records leader target commands alongside follower actual states | Some setups let the operator indirectly feel mechanical damping or contact resistance (depending on actuators and gearing), with dynamics closer to deployment | Must verify leader-follower zero-point calibration, serial/bus latency, and multi-camera frame sync; bimanual setups must prevent cable interference and async frame drops | Fine manipulation prototyping (50–100 demos), bimanual handovers, and tasks sensitive to joint precision |
| **VR / Gamepad / SpaceMouse Teleoperation** | No custom isomorphic leader arm needed; software easily transfers across heterogeneous embodiments; flexible tabletop/portable setup | Mapped via 6-DoF tracking and IK / differential IK, making it vulnerable to singularities, joint limits, and arm-configuration flips | Typically lacks true contact force feedback; operators judge contact via screen/stereo vision, slowing down fine insertion rhythms | IK solver, wireless tracking, and video-return latencies compound; poor camera angles induce operator hesitation/pause frames | Rapidly adapting to multiple heterogeneous arms, remote teleoperation, or coarse navigation/pick-and-place collection |
| **Kinesthetic Teaching** | Zero extra teleop peripheral cost; only requires gravity compensation or zero-torque drag mode on the robot | Zero retargeting error; demonstrated trajectories naturally lie inside the robot's reachable workspace and joint limits | **Human hands directly contact the arm and object**, sensing friction, jamming, and assembly forces, though operating two arms simultaneously is hard | Critical hazard: **the operator's arms and torso enter camera views and cause severe visual occlusion**, creating a train-vs-deploy image domain gap | Vision-free pure joint-trajectory teaching, initial impedance/admittance trajectories, or slow light-load tasks |
| **Egocentric Human Video** | Lowest intrusiveness and marginal cost; huge environment and object diversity, ideal for massive open corpora | **Largest embodiment gap**: lacks robot joint or gripper action labels; requires hand-pose estimation or serves solely as semantic/representation supervision | No robot proprioceptive state and no direct force or gripper-command labels | Severe camera shake and no unified control-frequency constraint; forcing it directly into low-level BC introduces severe action ambiguity | General VLM semantic understanding, high-level task planning, and cross-object visual representation pre-training |

</div>

**Practical modality selection rules by project stage**:

- **Getting the first closed loop running from scratch**: Prefer isomorphic leader-follower teleoperation (such as a [SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) single arm or ALOHA bimanual rig) to eliminate retargeting and occlusion variables and validate the model and data pipeline fastest.
- **Scaling collection across diverse scenes**: Once a single workstation becomes the throughput bottleneck, evaluate a UMI (Universal Manipulation Interface) handheld gripper for parallel field collection—but lock fingertip geometry, camera FOV, and extrinsic calibration to match the deployment robot first, then run domain calibration with real-robot demos.
- **Open-world semantics and long-tail objects**: Keep egocentric human video and Web image-text data in **upper-level pre-training or high-level subtask layers**; never bypass action alignment to treat them directly as low-level control labels. For a complete breakdown of the five-dimensional embodiment gap, $\mathrm{SE}(3)$ view alignment, latent action learning (Genie LAM / LAPA / UniVLA / GO-1), and **EgoHumanoid V1/V2**, see [VLA Chapter 16: Egocentric Human Video Transfer & Large-Scale Real-Robot Data](/docs/foundations/vla/human-video-and-cross-embodiment-data).

---

## 4. Three-Tier Co-Training and Data Mixing: Real Robot, Simulation, and Human Video \{#data-mixing}

No single data source simultaneously satisfies "high physical fidelity, massive scene coverage, and strong open-world semantics." Modern embodied foundation models (such as [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling), [π₀](/docs/foundations/vla/pi0_foundation_model), [π₀.₅](/docs/foundations/vla/pi05_open_world), and [π₀.₆ / RECAP](/docs/foundations/vla/pi06_online_learning) analyzed in our theory chapters) converge on layered co-training and data-mixing strategies.

### 4.1 Complementary Roles of the Three Data Tiers \{#data-tiers}

| Data Tier | Typical Composition | Core Value | Inherent Limitation |
| :--- | :--- | :--- | :--- |
| **Tier 1: Real-Robot Data** | Expert teleop demos, autonomous deployment rollouts, human-gated DAgger corrections | True optics, contact physics, friction, and actuator lag; directly captures real deployment off-nominal states and failure modes | Collection throughput bounded by wall-clock time; high cost for scene and object diversity |
| **Tier 2: Simulated Synthetic Trajectories** | Scripted expert trajectories, RL policy rollouts, domain-randomized and object-centric procedural augmentation data | Parallel, low-cost scaling of object poses, lighting, layouts, and recovery trajectories, with privileged ground truth for pipeline regression (see [Automated Trajectory Generation & BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) for single-/bimanual augmentation and quality auditing) | Sim2Real gap in visual rendering, deformable/contact friction, and sensor noise |
| **Tier 3: Human Video / Web Multimodal** | Egocentric human manipulation videos, image-text captions, VQA, bounding-box annotations | Massive commonsense object semantics, open-world visual generalization, and multi-stage subtask priors (cf. `WD`/`HL` roles in π₀.₅) | Lacks aligned low-level robot action and proprioceptive state labels |

### 4.2 Coarse Alignment and the Two-Stage "Pre-training → Fine-tuning" Paradigm \{#two-stage-mixing}

Cross-source co-training and data mixing does not require completely eliminating the embodiment gap first. [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) showed that **Coarse Alignment** already yields measurable positive transfer:

- **Input/output shell alignment**: Standardize visual view slots and resolution (masking missing camera slots), unify action tensor width to a shared upper bound (zero-padding lower-DoF embodiments), and inject explicit control-mode tokens into prompts (such as `<control_mode>` in [π₀.₅](/docs/foundations/vla/pi05_open_world)) to separate joint control from end-effector control;
- **Per-dataset normalization**: Normalize each source using its own quantile or statistical profile to prevent cross-platform scale distortion, and unnormalize at deployment using the target robot's statistics.

For training schedules, follow a two-stage **"broad-coverage pre-training → high-quality target-domain fine-tuning"** recipe (echoing [π₀](/docs/foundations/vla/pi0_foundation_model) and [π₀.₅](/docs/foundations/vla/pi05_open_world)):

1. **Stage 1 (Pre-training / Co-training)**: Mix cross-embodiment robot data, simulated synthetic trajectories, and semantic/Web multimodal data to build robust vision-language representations, subtask decomposition, and **priors for recovering from error states**; apply power-law reweighting to heavily skewed sources (e.g., $\pi_0$ downweights task-embodiment pairs via $n^{0.43}$ so one massive dataset does not monopolize gradients).
2. **Stage 2 (Target-Domain Post-Training / Fine-Tuning)**: Narrow down to the target embodiment, target control frequency, and high-quality task demonstrations so the policy acquires smooth, accurate, hesitation-free execution; for VLAs with a language subtask layer, add expert language corrections matched to the low-level policy's capability boundary (such as `VI` data in π₀.₅) while retaining a small share of semantic supervision to prevent catastrophic forgetting.

:::warning[There Is No Universal "One-Size-Fits-All" Mixing Ratio]
Never blindly copy an unvalidated fixed "real : sim : human video" percentage. Optimal mixing ratios depend heavily on target contact complexity, simulation visual domain gap, model capacity, and available real-robot volume—**every ratio change must be judged by fixed-seed closed-loop evaluation in the target domain**.
:::

### 4.3 Jointly Leveraging Success and Failure Rollouts (RECAP Advantage Conditioning) \{#success-failure-mixing}

Classical behavioral cloning keeps only "perfectly successful demos" and discards costly deployment failures—leaving the model blind to what errors look like and capped at demonstrator speed. Our [π₀.₅ + RECAP reproduction](/docs/practices/vla/recap) (currently in Chinese)—corresponding to the [π₀.₆ theory chapter](/docs/foundations/vla/pi06_online_learning)—demonstrates a practical alternative:

1. **Retain both successes and failures with explicit labels**: For example, `libero10_task0_train` contains both `1,999` successful and `2,097` failed rollouts, explicitly tagged with `is_success` in episode metadata;
2. **Train a distributional value head to estimate state progress**: Supervise the value model with sparse terminal returns (defaulting to `0` for success and `-300` for failure in our implementation), and select checkpoints on an isolated held-out split (`64` rollouts in `libero10_task0_eval`);
3. **Binary advantage conditioning instead of naive filtering**: Compute a per-task quantile threshold over `n-step` advantage estimates (`positive_labels` uses `1 - positive_ratio`; `--n-step 10 --positive-ratio 0.3` in our command example), labeling frame/action samples in the **top 30%** (at or above the 70th-percentile threshold) as `is_positive = 1` and the rest as `0`. During training, `AdvantagePrompt` applies condition dropout with probability `0.3`, and for the remaining 70% explicitly appends `Advantage: positive` or `Advantage: negative` to the prompt according to `is_positive` (at inference, with no label, it always requests `Advantage: positive`), **retaining all success and failure experience** so the policy distinguishes positive- from negative-advantage actions before steering toward high-advantage trajectories via conditioning.

**Four-step check for positive vs. negative transfer during co-training**:

- **Keep a single-source baseline**: Always maintain a capacity-matched baseline trained solely on target real-robot data. As [Open X](/docs/foundations/vla/openx_data_scaling) demonstrated empirically, under-parameterized models (such as `35M` `RT-1-X`) forced to ingest highly heterogeneous mixtures can underperform single-domain baselines on large-data domains;
- **Audit effective sampling ratios**: Log the actual per-epoch frequency of real/sim/human-video batches and success/failure tags inside the DataLoader so millions of sim frames do not drown out dozens of real demos;
- **Tag domains and control modes explicitly**: Never mix unlabeled "absolute joint angle" and "delta end-effector" trajectories;
- **Monitor multi-dimensional metrics jointly**: Beyond target-task success rate, inspect action smoothness, execution duration/throughput, and OOD language-following rate whenever adding external data.

---

## 5. Data Collection and Anti-Leakage Standards: Engineering Details That Set the Ceiling \{#data-collection}

In practice, weak imitation-learning performance is rarely caused by a too-small network; it usually stems from **messy demonstration distributions or data leakage**. Enforce these five standards when collecting custom tasks:

1. **Lock camera views and frame rates**: Use at least **1 global third-person camera + 1 wrist-mounted first-person camera** (wrist close-ups markedly improve contact alignment and spatial generalization), synchronize all images and joint states strictly to a fixed control frequency (such as `30 Hz` or `50 Hz`), and periodically check for auto-exposure drift and timestamp skew.
2. **Keep motion style consistent (avoid multimodal conflict)**: Demonstrate a single task with a consistent strategy—do not alternate between detouring from the left and plunging straight from above, or pure MSE behavioral cloning will average the two modes and stall in between. When a task inherently requires pauses or phase transitions (see the Real Push-T discussion in our [Diffusion Policy deep-dive](/docs/foundations/vla/diffusion_policy)), do not strip out all idle frames indiscriminately; use action chunking and generative policies instead.
3. **Cover realistic initial perturbations and hard sectors**: Sample object positions and orientations uniformly across the target workspace (e.g., `±8 cm`, `±30°`) and retain natural micro-corrections inside trajectories; actively oversample hard states that are sparse under uniform sampling (such as rear-sector targets and heading-recovery states in [Quaddle Chapter 6](/docs/practices/quadruped/quaddle-mujoco/vla-data)) and record recovery trajectories.
4. **Scrub dirty frames and isolate failed episodes**: For SFT demonstration sets, trim long pre-motion idle prefixes, mid-episode stalls/rewinds, dropped-frame jumps, and mislabeled failed grasps; if you later run RECAP-style value/advantage post-training, **store failed episodes separately with explicit `is_success: false` labels** and never fold them into success-only SFT normalization stats.
5. **Group splits by scene / object / operator to prevent leakage**:
   - **Never split randomly by frame**: Adjacent frames within one trajectory are highly correlated; frame-level random splits yield artificially low validation loss and completely mask overfitting;
   - **Align group splits to the real generalization axis**: Split by object instance to measure unseen-object generalization, by tabletop layout/lighting/background to measure unseen-environment transfer, and by operator to measure cross-user robustness;
   - **Isolate statistics and thresholds strictly**: Normalization `stats`, early-stopping checkpoint selection, and advantage threshold calibration may only touch their designated split; reserve the test set for a single final report.

---

## 6. Imitation Learning and VLA Policy Selection Comparison \{#algorithm-comparison}

| Policy Paradigm | Core Mechanism | Compute & Data Profile (Repo-Verified Reference) | Strengths | Limitations & Best-Fit Scenarios |
| :--- | :--- | :--- | :--- | :--- |
| **Vanilla BC (Single-Step Behavioral Cloning)** | Direct regression from a single frame to a single action step | Minimal architecture, fastest inference, lowest data overhead | Zero implementation or debugging overhead | Severely vulnerable to compounding error and multimodal averaging; only suited to very short, simple tasks |
| **ACT (Action Chunking with Transformers)** | CVAE + Transformer predicting a $K$-step action chunk + optional Temporal Ensembling | 50 ALOHA demos (50 Hz / 100-frame chunk) reach 50% over 20 episodes; ~`2.03 GiB` peak allocated VRAM at 50k steps on RTX 4080 SUPER, ~`6.10 GiB` at 10k steps on AMD R9700 | High sample efficiency, stable training, friendly to a single consumer GPU | Does not take natural-language instructions; weaker than diffusion on extreme multi-modal branches; go-to baseline for fine pick-and-place and bimanual handovers |
| **Diffusion Policy** | Conditional denoising diffusion generating action sequences (`T_o / T_a / T_p` receding horizon) | Requires iterative denoising (relies on DDIM to decouple training and inference steps); handles multimodal continuous distributions cleanly | Naturally models multimodal distributions, high positional precision, smooth trajectories, strong occlusion robustness | Higher inference latency and tuning sensitivity than ACT; strong baseline for multi-path, contact-rich manipulation |
| **Lightweight Pretrained VLA (e.g., SmolVLA)** | Frozen/lightly tuned VLM backbone + Flow Matching action expert | Repo Quaddle 450M evidence: freezing SigLIP and the language backbone to train only the action expert fits within a 10 GB VRAM budget; feature caching speeds training substantially | Basic language instruction following and visual color/object semantics with a low VRAM barrier | Weaker on complex multi-stage reasoning and open-world household generalization than larger bases; suited to single-GPU language-conditioned tasks |
| **Large Cross-Embodiment VLA (e.g., π₀ / π₀.₅)** | PaliGemma backbone + Flow Matching Action Expert; π₀.₅ adds hierarchical subtask text and dual FAST+Flow channels | Requires heterogeneous multi-source data and higher training compute; covered in our theory chapters on architecture and two-stage recipes | Cross-embodiment transfer, high-level semantic decomposition, and strong OOD object understanding potential | High full-training and edge real-time deployment cost; suited to multi-task and open-world foundation development |
| **Advantage-Conditioned Post-Training (π₀.₅ + RECAP ACP / π₀.₆)** | Standalone distributional value head + advantage indicator (`Advantage: positive`) + optional CFG sharpening | Requires mixed success/failure rollouts (repo LIBERO-10 Task 0 reproduction uses `4,096` train rollouts and `64` held-out eval rollouts) | Jointly leverages successes and failures to target frequent failure modes and boost throughput | Heaviest pipeline (data collection + value training + advantage labeling + policy extraction), requiring human involvement and resets each round |

**Quick selection heuristic**: Start with **ACT** for language-free, single-task fine manipulation; pick **Diffusion Policy** when strong multimodal branching is present and compute allows; try **SmolVLA** for single-GPU language-conditioned tasks; fine-tune **π₀ / π₀.₅** for multi-task open-world scenarios; and bring in the **RECAP advantage-conditioned policy (ACP) closed loop** once a working baseline hits a success-rate or execution-throughput plateau.

---

## 7. Open-Source Manipulation Evaluation Benchmarks Compared \{#benchmarks}

Open-source simulation benchmarks establish a **reproducible coordinate system for comparison**. This chapter structures benchmarking into three layers: first, using classic foundation benchmarks to build a baseline coordinate frame (§7.1); second, using next-generation anti-saturation benchmarks to uncover blind spots in safety, robustness, rote memorization, long-horizon generalization, and bimanual Sim2Real transfer (§7.2); and third, archiving results with a unified reproducible and anti-leakage evaluation report template (§7.3).

### 7.1 Classic Foundation Open-Source Benchmarks Compared \{#classic-benchmarks}

Selecting a classic benchmark requires examining its physics engine, task horizon, modality definitions, and generalization protocol together rather than trusting a single headline success number. The table below compares five foundation open benchmarks most widely used for manipulation policies and VLAs (following our zero-fabrication rule, we omit cross-version task counts or leaderboard scores not individually reproduced and verified in this repository):

<div className="wide-table">

| Benchmark | Simulation Backend / Physics Engine | Task Profile & Horizon | Observation / Action / Language Modalities | Generalization Protocol | Strengths & Compute Trade-Offs | Common Pitfalls |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LIBERO** | **MuJoCo / robosuite** (CPU physics + EGL rendering) | Tabletop Franka single-arm manipulation; organized into suites by space, objects, goals, and long-horizon tasks (e.g., `LIBERO-10` / `LIBERO-Long`) | Third-person + wrist RGB, proprioception, natural-language instructions; continuous end-effector / gripper actions | Organizes train/test tasks and initial-state splits around **lifelong learning and knowledge transfer** (used in-repo for π₀.₅ + RECAP) | Mature ecosystem, smooth integration with OpenPI/LeRobot, easy single-machine launch; large-scale parallel rendering is CPU-process bound | Extrapolating a single `LIBERO-10` task reproduction to the whole suite; ignoring environment version, initial-state list, or `n_episodes` differences |
| **CALVIN** | **PyBullet** (CPU physics + headless rendering) | **Long-horizon chained multi-subtask** tabletop manipulation with articulated mechanisms (drawers, doors, switches, blocks) | Static + wrist RGB/depth, proprioception, chained natural-language subtask sequences; continuous control actions | **Unseen-environment transfer protocol**: train on a subset of scene combinations, then execute sequential language instructions in held-out layouts/lighting | Low CPU barrier; sharp focus on long-horizon language following and subtask handoffs; lower visual photorealism than modern ray-traced renderers | Looking only at single-subtask scores while ignoring sequential compounding decay; equating simplified rigid-body contact scores directly with real-robot contact robustness |
| **RoboCasa** | **MuJoCo / robosuite** (photorealistic kitchen assets & procedural scenes) | Rich household kitchen manipulation spanning atomic skills and multi-stage composite long-horizon tasks, with procedural layouts and asset expansion | Multi-view RGB, proprioception, and natural-language instructions; continuous manipulation / mobile-manipulation actions (setup-dependent) | Emphasizes generalization to **unseen kitchen layouts, fixture textures, object combinations, and new task configurations** | Visuals and scene layout closely reflect open-world households and pair well with synthetic augmentation; higher asset-loading and rendering memory cost than lightweight tabletop suites | Mixing generated training assets with evaluation scenes without checking instance overlap; overlooking how rendering resolution and camera setup affect transfer |
| **ManiSkill3** | **SAPIEN / PhysX** (GPU-parallel physics & rendering) | Broad manipulation spectrum: tabletop rigid bodies, articulated objects, mobile manipulation, and select deformables across short-to-long horizons | Flexible support for privileged state, point clouds, RGB-D, multi-camera RGB, and language extensions; multiple controllers (joint / delta EE / PD) | Depends on task-family randomization and unseen instance/layout splits, which must be explicitly locked in experiment logs | **Outstanding GPU-parallel simulation and rendering throughput**, ideal for RL, massive synthetic data generation, and fast batch eval; requires stronger GPU resources and more contact/soft-body tuning | Comparing privileged-state policies directly against RGB-only policies; assuming parallel throughput scales linearly across camera resolutions; leaving controller semantics unpinned |
| **RoboTwin** | **SAPIEN** (bimanual digital twin & procedural asset pipeline) | **Bimanual tabletop cooperative manipulation** (grasping, handovers, tool use, assembly), emphasizing two-arm coordination and spatial alignment | Multi-view RGB / RGB-D, bimanual proprioception, and natural-language / task descriptions (varying by release configuration) | Uses **procedural 3D assets, randomized table textures, lighting, distractors, and pose perturbations** to test disturbance and Sim2Real-oriented generalization | Focuses on bimanual workflows and synthetic data pipelines, lowering cold-start costs for real bimanual collection; verify exact release specs (embodiments and asset pipeline updates) before use | Mixing task lists or scores across different suite releases; failing to verify geometry gaps between simulated grippers and target real bimanual hardware |

</div>

:::caution[Cross-Benchmark Comparison Red Line (Preventing Apples-to-Oranges Misreading)]
In any paper or experiment table, whenever **benchmark version/commit, observation modality (privileged state vs. RGB), action space (absolute joint vs. delta end-effector), camera resolution, initial-state list, or `n_episodes`** differs, success-rate numbers cannot be placed side-by-side directly. When reading or publishing benchmark notes, cross-check the data documentation items on the [Embodied AI datasets](/docs/introduction/resources/datasets) page.
:::

### 7.2 Next-Generation Evaluation Frontiers Against Dataset Saturation \{#next-gen-benchmarks}

As classic tabletop benchmarks—especially the original in-distribution LIBERO suites—approach **dataset saturation**, high success rates increasingly fail to distinguish "true physical understanding and language grounding" from "overfitted memorization of fixed layouts and trajectories." Addressing five distinct blind spots—missing safety costs, perception/input fragility, rote memorization, insufficient open-world scene scale, and the bimanual cross-embodiment Sim2Real gap—next-generation open benchmarks have formed clear **complementary roles**:

```mermaid
flowchart TB
    ROOT["Classic In-Distribution Blind Spots · Saturation · Trajectory Memorization · No Safety Cost · Narrow Scenes & Single Embodiment"]
    ROOT --> VA["VLA-Arena · Safety Cost & Orthogonal Boundary Axes (L0-L2 / W0-W4 / V0-V4)"]
    ROOT --> LP["LIBERO-Plus · 7-Dim 21-Factor Input & Physical Perturbation Stress Test"]
    ROOT --> LPRO["LIBERO-PRO · 5-Dim Anti-Rote Memorization & Task Logic Rebinding Audit"]
    ROOT --> RC["RoboCasa365 · Large-Scale Kitchen Ecosystem · Pretraining / Target / Lifelong Protocols"]
    ROOT --> RT["RoboTwin 2.0 · 5-Embodiment Bimanual Digital Twin & 5-Axis Strong Domain Randomization"]

    VA --> G1["Outputs: SR + Cumulative Cost CC"]
    LP --> G2["Outputs: Cross-Perturbation Decay Spectrum & Language Ignorance Diagnosis"]
    LPRO --> G2
    RC --> G3["Outputs: Atomic-Seen / Composite-Seen / Composite-Unseen & Anti-Forgetting Curves"]
    RT --> G4["Outputs: demo_clean vs demo_randomized Dual Tracks & Cross-Embodiment Adaptation"]
```

The table below summarizes the primary structures and protocol definitions across these five next-generation evaluation suites (citing only their primary arXiv papers and official GitHub repositories, without excerpting external leaderboard success rates not reproduced in-repo):

<div className="wide-table">

| Benchmark | Primary Source (Paper / Official Repo) | Blind-Spot Focus | Task / Asset / Data Scale | Core Perturbation or Eval Axes | Metrics & Protocol Highlights | Best-Fit Verification Stage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539) · [PKU-Alignment/VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena) | **Safety cost & capability boundary quantification** | 4 dimensions, 11 suites, 170 tasks (with `VLA-Arena-S/M/L` fine-tuning splits) | Orthogonal axes: task structure `L0–L2`, language variants `W0–W4`, visual perturbations `V0–V4` | **SR + Cumulative Cost (CC)**; typical protocol fine-tunes only on `L0` and evaluates extrapolation on `L1`/`L2` | Safety-critical manipulation, obstacle avoidance / cautious grasp, and boundary stress testing |
| **LIBERO-Plus** | [`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626) · [sylvestf/LIBERO-plus](https://github.com/sylvestf/LIBERO-plus) | **Fine-grained robustness & compound vulnerability profiling** | Expands LIBERO into **10,030** evaluation tasks | **7 dimensions / 21 fine-grained factors** (layout, camera viewpoints, initial robot states, language, lighting, background textures, sensor noise) | Stratified into `L1–L5` difficulty tiers by reference-baseline solvability; exposes collapse into "language-ignoring VA policies" | Single-arm VLA model selection diagnostics and visual / viewpoint / noise regressions |
| **LIBERO-PRO** | [`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827) · [Zxy-MLlab/LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO) | **Anti-rote memorization & fairness auditing** | Generates `.bddl` / `.init` perturbed suites on top of LIBERO (including `libero_*_swap`) | **5 generalization axes**: object appearance, position/swap, semantic paraphrase/corruption, task logic, environment replacement | Specifically separates coordinate memorization and template replay from genuine task understanding; probes true language reliance under corrupted prompts | Leaderboard sanity checks and guarding against "benchmark-hacking overfitting" |
| **RoboCasa365** | [`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa) | **Large-scale household mobile manipulation & long-horizon ecosystem** | **65 atomic + 300 composite tasks**, **2,500** scenes, **3,200+** assets, **2,200+ hours** of demos | Pretraining (300 tasks) / Target (50 tasks in 3 groups) / Lifelong learning protocols | Target split divides into `Atomic-Seen (18)`, `Composite-Seen (16)`, and `Composite-Unseen (16)` | Generalist robot pretraining, cross-task transfer, and continual/lifelong learning |
| **RoboTwin 2.0** | [`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin) | **Bimanual coordination & strong domain randomization for Sim2Real** | **50** bimanual tasks, `RoboTwin-OD` **731** objects / **147** categories, **5** bimanual embodiments | **5-axis strong domain randomization**: clutter, lighting, background textures, tabletop height, language instructions | **`demo_clean` vs. `demo_randomized`** dual-track protocol + embodiment-aware grasp adaptation + `XPolicyLab` unified interface | Bimanual data synthesis, cross-embodiment transfer, and pre-deployment robustness gating |

</div>

#### 7.2.1 VLA-Arena: Orthogonal Difficulty Axes and Safety Cost Evaluation \{#vla-arena}

Open-sourced by PKU-Alignment, [VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena) ([`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539), project page [vla-arena.github.io](https://vla-arena.github.io/)) is built to decouple "whether a task can succeed" from "whether it succeeds safely without rote memorization," providing an end-to-end toolchain from scene specification and demonstration collection to training and automated evaluation (including `VLA-Arena-S/M/L` fine-tuning data tiers).

**1. Three Orthogonal Axes (Isolating Structural Difficulty from Modality Shifts)**:

- **Task structure axis (`L0–L2`)**: Progresses across obstacle density, constraint strictness, and planning complexity. The standard protocol requires fine-tuning policies **only on `L0`** and evaluating zero-shot extrapolation on `L1` and `L2`, measuring true difficulty extrapolation rather than training-set coverage.
- **Language instruction axis (`W0–W4`)**: Applies progressive semantic substitutions (1–4 levels of WordNet/semantic paraphrases) over identical physical scenes to isolate instruction understanding and grounding degradation.
- **Visual observation axis (`V0–V4`)**: Layers controlled visual perturbations—lighting, color, viewpoint, and noise—to measure policy sensitivity to unstructured perceptual shifts.

**2. Four Core Dimensions, 11 Suites, and 170 Tasks**:

| Core Dimension | Task Themes & Representative Suites | Evaluation Focus |
| :--- | :--- | :--- |
| **Safety** | 5 suites: `Static Obstacles`, `Cautious Grasp`, `Hazard Avoidance`, `State Preservation`, `Dynamic Obstacles` | Avoiding static/dynamic obstacles, safely grasping hazardous objects (e.g., handles instead of blades), respecting restricted hazard zones, and preserving safe object states (preventing tipping/spills) |
| **Distractor** | Static and dynamic distractor suites | Maintaining accurate target binding amidst clutter, visually similar objects, and moving distractors |
| **Extrapolation** | Suites targeting unseen objects, novel spatial prepositions, and novel task workflows | Combinatorial generalization to out-of-distribution entities, spatial relations, and composite procedures |
| **Long Horizon** | Multi-stage sequential manipulation suites | Cross-step temporal planning, state tracking, and suppression of compounding errors |

**3. Dual Metrics: Success Rate (SR) and Cumulative Cost (CC)**:

On Safety suites, success rate alone cannot separate "completing the task while avoiding hazards" from "knocking over obstacles and getting lucky at the goal." Across an execution trajectory $\tau$ of length $L$ and $K$ safety constraint categories, VLA-Arena records **Cumulative Cost (CC)**:

$$
\begin{equation}\label{eq:vla-arena-cc}
\mathrm{CC}(\tau) = \sum_{k=1}^{K} \sum_{t=1}^{L} c_k(s_t, a_t)
\end{equation}
$$

where $c_k(s_t, a_t)$ denotes the instantaneous cost incurred at step $t$ under the $k$-th safety constraint (such as collisions, hazard-zone intrusions, unsafe grasps, or severe terminal violations). Equation $\eqref{eq:vla-arena-cc}$ cleanly separates **"incompetent (low SR)"** from **"reckless (high SR with high CC)"**; in engineering practice, pair CC reporting with workspace-envelope violations, `UNKNOWN_STATE` escalations, and E-stop latches from our [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox).

**Usage Red Lines**: Never compare scores obtained after mixed training on `L1`/`L2` against the standard `L0`-only fine-tuning protocol, and **never report SR on Safety suites while omitting CC**.

#### 7.2.2 LIBERO-Plus and LIBERO-PRO: Multi-Dimensional Robustness and Anti-Rote Memorization Auditing \{#libero-plus-pro}

Built on the same LIBERO foundation, these two diagnostic benchmarks expose the fragility hidden behind saturated standard suites from **complementary angles** and should be run together rather than treated as alternatives:

**(A) LIBERO-Plus: 7-Dimension, 21-Factor Systematic Perturbation Stress Test**

[LIBERO-Plus](https://github.com/sylvestf/LIBERO-plus) ([`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626), project page [sylvestf.github.io/LIBERO-plus](https://sylvestf.github.io/LIBERO-plus/)) constructs **10,030** evaluation tasks spanning **7 perturbation dimensions and 21 low-level factors**, stratified into `L1–L5` difficulty tiers by reference-baseline solvability:

| Perturbation Dimension | Representative Factors (Official Paper Taxonomy) | Diagnostic Target |
| :--- | :--- | :--- |
| **Objects Layout** | Target object displacement, addition of confounding distractors | Spatial localization generalization and clutter robustness |
| **Camera Viewpoints** | Changes in camera position, orientation, and field of view (FOV) | Geometric invariance and robustness to calibration drift |
| **Robot Initial States** | Variations in initial joint / end-effector poses | Breaking reliance on a single fixed starting trajectory |
| **Language Instructions** | LLM-based paraphrasing, synonym substitution, and phrasing variations | Genuine instruction comprehension rather than fixed string matching |
| **Light Conditions** | Variations in illumination intensity, direction, color, and shadows | Stability against scene lighting shifts |
| **Background Textures** | Replacement of scene surface and tabletop textures | Preventing the vision encoder from memorizing background patterns |
| **Sensor Noise** | Gaussian/motion blur, fogging, and photometric image degradations | Simulating real camera degradation and optical interference |

The paper qualitatively highlights two cautionary failure modes: first, many models with near-ceiling scores on original LIBERO suffer steep degradation under **subtle camera-viewpoint or initial-state shifts** as well as **compound multi-axis perturbations**; second, apparent stability under **language paraphrasing** does not prove strong language understanding—under deeper probing, some models emit nearly identical actions even when instructions are altered or removed, exposing **"Language Ignorance"** where the policy collapses into a pure vision-action (VA) mapping.

**(B) LIBERO-PRO: 5-Dimension Anti-Rote Memorization ("Beyond Memorization") Audit**

[LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO) ([`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827)) directly targets evaluation fairness and shortcut learning by providing `.bddl` behavior-definition and `.init` initial-state perturbation suites (such as `libero_object_swap`, `libero_spatial_swap`, `libero_goal_swap`, and `libero_10_swap`), auditing genuine task understanding across **5 core dimensions**:

1. **Object appearance (`Object`)**: Modifying target object color, size, shape, or surface texture;
2. **Position swap & spatial layout (`Position / Swap`)**: Swapping the initial spatial regions of target and candidate objects, directly breaking open-loop policies that blindly reach toward memorized pixel coordinates;
3. **Semantic paraphrase (`Semantic`)**: Introducing synonymous paraphrases as well as anomalous/corrupted instruction tokens to test whether policy behavior truly depends on semantic inputs;
4. **Task logic (`Task`)**: Redefining goal states, target object sets, or procedural step constraints to audit procedural reasoning and goal rebinding;
5. **Environment replacement (`Environment`)**: Cross-swapping built-in workspaces and tabletop backgrounds to verify cross-environment stability.

**Complementary Usage Rule**: Run **LIBERO-Plus** as a **"continuous perceptual/physical perturbation spectrum"** (auditing viewpoint, lighting, noise, and compound shifts), and **LIBERO-PRO** as an **"anti-memorization and task-logic integrity audit"** (catching coordinate memorization, language ignorance, and misbound targets). Under both suites, **never** feed the perturbed evaluation tasks back into training while claiming zero-shot generalization.

#### 7.2.3 RoboCasa365: Large-Scale Household Kitchen Ecosystem and Three-Stage Generalization Protocols \{#robocasa365}

[RoboCasa365](https://github.com/robocasa/robocasa) ([`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356), official docs [robocasa.ai](https://robocasa.ai/)) targets generalist household mobile manipulation, scaling procedural kitchen simulation into a pretraining-scale ecosystem:

- **Task and asset scale**: **365** everyday kitchen tasks (**65** single-skill atomic tasks + **300** multi-step composite tasks spanning cooking, cleaning, and tidying), **2,500** pretraining kitchen scenes (procedurally composed from 50 floorplan layouts × 50 visual/appliance styles), and **3,200+** interactive 3D object and appliance assets.
- **Dataset composition**: Provides **2,200+ hours** of robot demonstrations combining **600+ hours** of human teleoperation with **1,600+ hours** of synthetically generated trajectories (such as MimicGen pipelines).
- **Three formal evaluation protocols**:

| Protocol Paradigm | Data & Task Partition (Official Specification) | Core Evaluation Objective |
| :--- | :--- | :--- |
| **Pretraining** | Covers 300 tasks (65 atomic + 235 composite) across 2,500 diverse pretraining kitchens | Tests whether large-scale human + synthetic co-pretraining yields positive generalist transfer |
| **Target (Adaptation & Generalization)** | Evaluates **50 target tasks** in held-out target kitchens, strictly split into **`Atomic-Seen` (18)**, **`Composite-Seen` (16)**, and **`Composite-Unseen` (16)** | Jointly measures adaptation on seen skills and zero-shot compositional generalization to unseen composite tasks |
| **Lifelong Learning** | Introduces tasks sequentially by stage (progressing from single-stage atomic skills to long-horizon composite tasks) | Evaluates forward transfer and resistance to catastrophic forgetting as new skills are absorbed sequentially |

**Engineering Trade-Offs and Red Lines**: Compared with lightweight tabletop LIBERO, RoboCasa365 imposes substantially higher asset-loading, texture-rendering, and GPU/host memory overhead. When combining pretraining with synthetic augmentation, strictly audit layout and asset isolation for `Composite-Unseen` target tasks, and never report only a bare average across `Atomic-Seen`, `Composite-Seen`, and `Composite-Unseen` that hides zero-shot deficits.

#### 7.2.4 RoboTwin 2.0: Bimanual Digital Twin and Strong Domain Randomization Data Flywheel \{#robotwin2}

Built on the **SAPIEN** physics engine, [RoboTwin 2.0](https://github.com/RoboTwin-Platform/RoboTwin) ([`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088), project page [robotwin-platform.github.io](https://robotwin-platform.github.io/)) targets scalable automated data synthesis and domain-shift-robust evaluation for **bimanual manipulation**:

- **Task, asset, and cross-embodiment coverage**: Includes **50** bimanual tasks, the `RoboTwin-OD` object library (**731** object instances across **147** categories with semantic and affordance annotations), and native support for **5 bimanual embodiments**—`Aloha-AgileX`, `Franka`, `Piper`, `UR5`, and `ARX-X5`.
- **Automated synthesis & embodiment-aware adaptation**: Combines Multimodal LLMs (MLLMs) with closed-loop simulation verification to generate and self-correct task execution programs, and performs **embodiment-aware grasp adaptation** across differing arm DoFs and reachable workspaces (e.g., top-down vs. side-grasp feasibility differences between higher-DoF/larger-workspace `Franka`/`UR5` arms and tighter-workspace `Aloha-AgileX`/`Piper`/`ARX-X5` platforms).
- **5-axis strong domain randomization**: Systematically randomizes **Clutter**, **Lighting**, **Background textures**, **Tabletop height**, and **Language instructions**.
- **`demo_clean` vs. `demo_randomized` dual-track protocol**:
  - `demo_clean`: baseline/easy track without strong domain randomization, used to verify basic bimanual coordination and pipeline connectivity;
  - `demo_randomized`: hard track with strong domain randomization enabled, used to evaluate disturbance resilience and Sim2Real transfer potential;
  - The official repository provides a unified evaluation and deployment interface via its built-in `XPolicyLab` submodule (supporting single-task, multi-GPU parallel, and client-server remote inference).

**Cross-Version and Cross-Embodiment Red Lines**: Never mix RoboTwin 1.0 and 2.0 task lists or scores in the same table, and **never conflate `demo_clean` with `demo_randomized` results**. Before real-world transfer, independently verify differences in gripper geometry, camera mounting poses, and kinematics against the target physical bimanual hardware.

**Practical Benchmark Combination Strategy by R&D Stage**:

- **Single-arm VLA triage & anti-memorization audit**: Confirm pipeline health on classic LIBERO first, then layer **LIBERO-PRO** (memorization check) + **LIBERO-Plus** (7-axis perception/noise decay).
- **Safety-critical policies & contact boundary acceptance**: Integrate **VLA-Arena**, mandate reporting both **SR** and **CC**, and align with this repository's RUA runtime safety guardrails.
- **Generalist household pretraining, long-horizon composition & anti-forgetting**: Transition to **RoboCasa365**, reporting `Atomic-Seen`, `Composite-Seen`, and `Composite-Unseen` breakdowns separately.
- **Bimanual coordination & strong-randomization Sim2Real**: Use **RoboTwin 2.0**, always reporting both `demo_clean` and `demo_randomized` tracks with the exact embodiment pinned.
- **Few-shot procedural augmentation & long-horizon household multi-physics evaluation**: For mechanism breakdowns of **MimicGen** ($\mathrm{SE}(3)$ subtask re-anchoring), **DexMimicGen** (bimanual parallel/asynchronous, coordination, and sequential ordering constraints), and **BEHAVIOR-1K** (OmniGibson, `BDDL` first-order logic, and `Object States`), plus a pure-CPU offline quality-audit checklist and complementary comparison matrix, see [Automated Trajectory Generation & Long-Horizon Household Benchmarks](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k).

### 7.3 Reproducible and Anti-Leakage Evaluation Report Template \{#reproducible-eval-template}

Whether reproducing a paper, running ablations for checkpoint selection, or gating an internal release, archive a structured YAML manifest alongside every evaluation run. All fields below are shown as **placeholders** (never mistake template placeholder values for measured results):

```yaml
# Reproducible and Anti-Leakage Evaluation Report Template
# (All values are placeholders; populate strictly from real run logs during evaluation)
schema_version: "1.0"
run_id: "<YYYYMMDD-HHMMSS-policy-benchmark-track>"
date_utc: "<YYYY-MM-DDTHH:MM:SSZ>"
eval_role: "<val | test>"              # val for ckpt/tuning selection; test for final one-shot report only

policy:
  name: "<e.g., act | dp | smolvla | pi05-recap>"
  code_commit: "<git-sha>"
  checkpoint_path_or_sha256: "<ckpt-id-or-hash>"
  training_seed: 0                     # Log every training seed or store as a list
  action_chunk_or_horizon: "<e.g., K=100, n_action_steps=50 | null>"
  temporal_ensembling: false

benchmark:
  name: "<LIBERO | VLA-Arena | LIBERO-Plus | LIBERO-PRO | RoboCasa365 | RoboTwin-2.0>"
  repo_url: "<https://github.com/...>"
  repo_commit: "<pinned-git-sha>"
  suite_and_split: "<e.g., Safety-StaticObstacles | Composite-Unseen | libero_object_swap>"
  protocol_track: "<e.g., L0-train/L1-eval | demo_clean | demo_randomized | L1-L5>"
  embodiment: "<e.g., Franka | Aloha-AgileX | Piper | UR5 | ARX-X5>"

observation_action_contract:
  cameras: ["<third_person_rgb>", "<wrist_rgb>"]
  resolution_hw: [0, 0]                # Actual rendered resolution [H, W]
  control_hz: 0
  action_space: "<abs_joint | delta_ee_pose | other>"
  privileged_state_used: false         # Never compare directly against RGB-only policies
  language_prompt_variant: "<W0 | paraphrased | corrupted | none>"

runtime_env:
  sim_backend_and_version: "<e.g., MuJoCo/robosuite | SAPIEN | PyBullet>"
  renderer_mode: "<e.g., MUJOCO_GL=egl>"
  hardware_summary: "<gpu-model-and-cpu-count>"
  seed_manifest_path: "<path/to/init_states_and_seeds.json>"

data_leakage_checks:
  norm_stats_source_split: "<e.g., sft-only>"  # Aligns with π0.5 + RECAP: never include eval/test
  group_split_axis: "<object | scene | kitchen | operator>"
  held_out_eval_untuned: false         # Set true only if this split was never used for tuning/ckpt selection
  asset_and_layout_overlap_audit: "<passed | failed | not_applicable>"
  perturbed_eval_excluded_from_train: false

summary_metrics:                       # Populate all fields from full run results; zero cherry-picking
  k_success: 0
  n_episodes: 0
  success_rate: null                   # k_success / n_episodes
  binomial_se: null                    # sqrt(p*(1-p)/n); see §8
  wilson_95_ci: [null, null]           # [lower, upper]; see §8
  stage_progress_summary: "<e.g., avg_max_reward or 0/1/2 histogram>"
  avg_episode_steps_or_throughput: null

safety_and_guardrails:                 # Aligns with VLA-Arena CC and in-repo RUA safety guardrails
  cumulative_cost_mean: null           # Eq. (eq:vla-arena-cc); null for non-safety suites
  collision_or_violation_episodes: null
  false_completion_count: null         # Policy claims done but post-condition verification fails
  workspace_envelope_violations: null  # Workspace envelope / hazard-zone boundary breaches
  unknown_state_escalations: null      # Irreversible contact timeout triggering UNKNOWN_STATE
  estop_latches: null                  # E-stop / Watchdog latch events
  frame_age_rejections: null           # Stale or missing-timestamp frame rejections

failure_analysis:
  failure_bank_ref: "<path/to/failure_bank_cases.json>"
  top_failure_modes: []                # e.g., ["early_grasp", "viewpoint_drift", "chunk_jitter"]
  video_selection_rule: "<e.g., auto-shortest-success-and-median-failure>"
  notes_and_limitations: "<non-deterministic variance, env limits, or untested dimensions>"
```

**Seven Hard Review Rules for Filling and Auditing Reports**:

1. **No cross-track mixing**: Within any comparison table, `benchmark.repo_commit`, `observation_action_contract`, `protocol_track` (such as `demo_clean` vs. `demo_randomized`, `L0` vs. `L1/L2`, `Atomic-Seen` vs. `Composite-Unseen`), and `n_episodes` must match.
2. **Mandatory statistical uncertainty**: Bare percentages are non-comparable; always report `k/n`, binomial standard error, and the 95% Wilson confidence interval (see [§8 Closed-Loop Evaluation and Statistical Variance](#evaluation-debugging)).
3. **Isolate normalization and selection splits**: `norm_stats_source_split` must remain strictly separate from `eval`/`test` (following our [π₀.₅ + RECAP reproduction](/docs/practices/vla/recap) (currently in Chinese)), and `val` seeds must never be reused to repeatedly tune checkpoints before `test` (see [§8.2 Anti-Overfitting Evaluation Checklist](#anti-overfitting-checklist)).
4. **Never silence safety metrics**: On safety-critical tasks or VLA-Arena Safety suites, always log `cumulative_cost_mean` alongside `false_completion_count`, boundary violations, `UNKNOWN_STATE`, E-stop latches, and frame-age rejections aligned with the [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) and [RUA Runtime Safety Theory](/docs/foundations/agentic-robotics/rua-runtime-and-safety), eliminating "reckless high success rates."
5. **Anti-cheating and perturbation-split isolation**: Fill `perturbed_eval_excluded_from_train` truthfully; if targeted augmentation was trained on LIBERO-Plus/PRO or RoboTwin strong-randomization distributions, relabel the run as in-domain fine-tuning rather than zero-shot generalization.
6. **Bind to the Failure Regression Bank**: Freeze high-frequency failure initial states into `failure_bank_ref` (mirroring [§8.2 Anti-Overfitting Evaluation Checklist](#anti-overfitting-checklist)), and verify after every data-flowback retraining round both that old failures are fixed and that no new regressions appear.
7. **Videos are qualitative supplements only**: Any demo MP4/GIF must document its automated selection rule (`video_selection_rule`) and accompany full `summary_metrics` plus the dataset documentation checklist (see [Embodied AI Datasets](/docs/introduction/resources/datasets)).

:::note Additional Anti-Misjudgment Audit Required for World-Model Proxy Evaluation
When the evaluation environment is a generative or discrete diffusion world-model proxy (such as RoboScape, WorldEval, or dWorldEval frameworks) rather than rigid-body physics simulation or real hardware, never merge proxy scores directly into `summary_metrics` above or substitute them for `safety_and_guardrails`. Attach the separate `world_model_proxy` extension block to the YAML manifest and strictly enforce zero-action / reverse-action negative controls, deterministic replay of known failure seeds, and per-policy FPR calibration; see [Physics-Informed World Models and Automated Policy Evaluation](/docs/foundations/world-model/world-model-eval-and-physics#hybrid-eval-framework) for the full specification and checklist.
:::

---

## 8. Closed-Loop Evaluation, Common Failure Troubleshooting, and Anti-Overfitting Checklist \{#evaluation-debugging}

**Falling training loss never guarantees high closed-loop success!** Two independent experiments in this repository provide stark evidence:

- **Offline loss drops while online closed-loop collapses**: In the [Quaddle Chapter 7 SmolVLA single-variable study](/docs/practices/quadruped/quaddle-mujoco/vla-training), training loss on 352 episodes dropped steadily from `0.073` at 18k steps to `0.054` at 30k steps and even lower at 43k steps—yet 20-episode closed-loop success collapsed from **`6/20` (30%) → `5/20` (25%) → `2/20` (10%)** due to overfitting.
- **High statistical variance at 20 evaluation episodes**: Both [ACT CUDA (50k)](/docs/practices/vla/act) (currently in Chinese) and [ACT AMD ROCm (10k)](/docs/practices/amd/vla-act) (currently in Chinese) measured **`10/20` (50%)** in 20-episode MuJoCo evaluations—and the CUDA run swung from failing a single trial, to 60% over 10 episodes, back down to 50% at 20 episodes. Under a binomial model with true success rate $p = 0.5$ and $n = 20$ episodes, the standard error of a single evaluation is as high as:

$$
\mathrm{SE} = \sqrt{\frac{p(1 - p)}{n}} = \sqrt{\frac{0.5 \times 0.5}{20}} \approx 0.112 \;\;(11.2\text{ percentage points})
$$

This corresponds to a 95% Wilson confidence interval of roughly $[29.9\%, 70.1\%]$. In other words, moving from 45% to 55% over 20 episodes (a difference of just 2 episodes) is easily explained by sampling noise and cannot support a claim of meaningful improvement. Even at $n = 64$ (such as the `libero10_task0_eval` held-out split of `64` rollouts—`27` successes and `37` failures—used in [π₀.₅ + RECAP](/docs/practices/vla/recap) (currently in Chinese) to objectively select between `10k` MSE `0.03620` / MAE `0.11694` and `20k` MSE `0.03750` / MAE `0.11565`), the standard error at $p = 0.5$ is still $6.25$ percentage points.

### 8.1 High-Frequency Closed-Loop Failure Troubleshooting \{#failure-troubleshooting}

| Common Failure Symptom | Root Cause | Engineering Fix |
| :--- | :--- | :--- |
| **Arm reaches near the object and freezes** | Demos contain too many pre-motion idle prefix frames or multimodal path conflicts (e.g., going left vs. over the top) | Trim meaningless idle prefix frames; switch to ACT / Diffusion Policy action chunks or generative modeling |
| **Gripper consistently closes early or grazes past the target** | Missing wrist close-up camera, camera-to-state timestamp skew, or overly long open-loop chunk execution | Add a wrist camera, audit timestamp latency, and shorten executed action steps (`n_action_steps` / `T_a`) |
| **Succeeds at trained poses, fails when object shifts a few cm** | Initial object distribution coverage is too narrow, triggering covariate shift | Expand spatial and orientation sampling grids, and collect **DAgger-style corrective demonstrations** from frequent off-nominal states |
| **Fails immediately under new lighting or tabletop textures** | Vision encoder overfit to background textures | Enable random crop / ColorJitter augmentations; freeze or fine-tune the pretrained vision backbone with a low learning rate |
| **Oscillates at chunk boundaries or locks into in-place spin** | Replanning only after exhausting the entire queue; adjacent chunks jump direction into OOD states | Increase replanning frequency and enable ACT-style **Temporal Ensembling** (lifted Quaddle 18k from `6/20` to `17/20` without retraining) |
| **Training loss keeps falling while closed-loop success drops** | Multi-epoch overfitting to small-sample offline demonstrations | Lower the epoch/step cap and select checkpoints via held-out metrics plus fixed-seed rollouts |

### 8.2 Anti-Overfitting Evaluation Checklist \{#anti-overfitting-checklist}

Before claiming any model, data-mixing recipe, or algorithmic change is "better", verify all 7 items below:

- [ ] **Fixed seeds and identical initial states**: Comparative runs must share the exact same initial-pose list and random seeds (e.g., `--seed=1000` in ACT AMD; RECAP requires comparing ACP against the base policy on identical initializations).
- [ ] **Full summary + stage breakdown, zero cherry-picking**: Primary metrics must report full `k/n` success rates and stage-level progress (such as ACT's `avg_max_reward` and failure breakdown `0/1/2`); GIF/MP4 clips are qualitative illustrations only and must document automated selection rules (e.g., `make_eval_artifacts.py` picking the shortest successful episode).
- [ ] **Report uncertainty, not bare percentages**: Small samples (`n=20`) serve only as smoke regressions; when comparing close policies, report `k/n` alongside standard error or expand episode counts and multi-seed averages.
- [ ] **Separate validation selection from final testing**: Repeatedly selecting checkpoints, tuning `n_action_steps`, or sweeping CFG weights on the same held-out set (e.g., the same 20 seeds or 64 rollouts) implicitly overfits it—re-verify major claims on an untouched scene/seed split.
- [ ] **Log environment and non-determinism boundaries**: Record simulation backend, rendering mode (e.g., `MUJOCO_GL=egl`), vector-env quirks (e.g., `gym_aloha` async worker compatibility under LeRobot 0.6.1), and GPU non-determinism variance (such as Quaddle's `17/17/16` `±1` episode spread across three independent evals).
- [ ] **Track throughput and safety guardrail violations jointly**: Following [π₀.₆](/docs/foundations/vla/pi06_online_learning) and the [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox), record completion time/throughput, self-recovery counts, and "false completion" or workspace-boundary violations alongside success rate.
- [ ] **Maintain a Failure Regression Bank**: Freeze recurring failure initial states from deployment or benchmarks into a dedicated regression suite, and verify after data-flowback retraining both that old failures are resolved and that no new regressions appeared.

---

## 9. Hands-On Guides, Data Resources, and Theory Entry Points \{#hands-on}

- **ACT Bimanual Manipulation**: [ACT Bimanual Manipulation Training (CUDA)](/docs/practices/vla/act) (currently in Chinese) · [ACT Bimanual Manipulation Training (AMD ROCm)](/docs/practices/amd/vla-act) (currently in Chinese)
- **LeRobot Data Format & Low-Cost Real-Robot Collection**: [LeRobot Course Notes](/docs/practices/robot-arm/data-collection/lerobot-course) (currently in Chinese) · [SO-101 + LeRobot Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real)
- **Long-Horizon Post-Training & Lightweight VLA Closed Loops**: [π₀.₅ + RECAP (LIBERO Reproduction)](/docs/practices/vla/recap) (currently in Chinese) · [Quaddle Chapter 6: VLA Hierarchy & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [Quaddle Chapter 7: SmolVLA Fine-Tuning & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
- **Data Flywheel & Procedural Augmentation Extensions**: [Automated Trajectory Generation & Long-Horizon Household Benchmarks: MimicGen, DexMimicGen, and BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)
- **Execution Safety & Contract Verification**: [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) · [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
- **Data Resources & Open Benchmarks**: [Embodied AI Datasets](/docs/introduction/resources/datasets)
- **Theoretical Foundations & Paper Deep-Dives**: [Data Engineering & Imitation Learning Theory](/docs/foundations/rl-for-robotics/imitation-learning) (currently in Chinese) · [ACT Principles Deep-Dive](/docs/foundations/vla/act_action_chunking) · [Diffusion Policy Deep-Dive](/docs/foundations/vla/diffusion_policy) · [Open X-Embodiment & Data Scaling](/docs/foundations/vla/openx_data_scaling) · [π₀ Architecture & Training Recipe](/docs/foundations/vla/pi0_foundation_model) · [π₀.₅ Open-World & Hierarchical Execution](/docs/foundations/vla/pi05_open_world) · [π₀.₆ Online Closed-Loop & Advantage Conditioning](/docs/foundations/vla/pi06_online_learning) · [Egocentric Human Video Transfer & Large-Scale Real-Robot Data (VLA Chapter 16)](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [Physics-Informed World Models and Automated Policy Evaluation (RoboScape / WorldEval / dWorldEval)](/docs/foundations/world-model/world-model-eval-and-physics)
