---
title: "Automated Trajectory Generation & Long-Horizon Household Benchmarks: MimicGen, DexMimicGen, and BEHAVIOR-1K"
sidebar_position: 7
displayed_sidebar: practicesRobotArmSidebar
toc_max_heading_level: 3
description: "Bridging 'procedural amplification from a few human demonstrations' to 'long-horizon multi-physics household simulation evaluation': in-depth dissection of MimicGen (SE(3) rigid-body warping and interpolation stitching pitfalls), DexMimicGen (bimanual parallel/asynchronous, coordination, and sequential ordering constraints plus self-collision risks), and BEHAVIOR-1K (OmniGibson, BDDL first-order logic, Object States, and Challenge protocols), complete with a complementary ecosystem matrix, pure-CPU offline quality-audit skeleton, GPU cluster boundary, and blank measurement template."
---

# Automated Trajectory Generation & Long-Horizon Household Benchmarks: MimicGen, DexMimicGen, and BEHAVIOR-1K

In the previous chapter, [Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder), we established standardized storage (`LeRobotDataset`), three-tier co-training, and anti-saturation evaluation foundations; in [VLA Chapter 16: Egocentric Human Video Transfer & Large-Scale Real-Robot Data](/docs/foundations/vla/human-video-and-cross-embodiment-data), we also dissected the scaling ceiling imposed on pure teleoperation by physical wall-clock time. Yet between "starting with 50 tabletop teleoperation demos" and "cross-scene, long-horizon, multi-physics general household manipulation," a critical link is still missing: **how do we synthesize large volumes of feasible trajectories from a small set of seed human demonstrations at low cost, and then evaluate policies honestly on long-horizon benchmarks that match the physical complexity of real homes?**

This chapter walks through one complementary end-to-end pipeline:

- **Single-arm / general manipulation procedural augmentation**: **MimicGen** (object-centric $\mathrm{SE}(3)$ subtask segmentation and trajectory re-anchoring);
- **Bimanual dexterous manipulation procedural augmentation**: **DexMimicGen** (parallel/asynchronous, coordination, and sequential ordering orchestration for dual arms and multi-finger hands);
- **Long-horizon household multi-physics simulation evaluation**: **BEHAVIOR-1K** and the **OmniGibson** simulation stack (covering rigid bodies, deformables, fluids, `BDDL` first-order logic goals, and `Object States` semantic-physical predicates).

:::note[Evidence Scope and Zero-Fabrication Boundaries]
This chapter strictly adheres to the following evidence discipline:

1. **Primary paper and repository facts**: Task scales, architectural mechanisms, and license terms for MimicGen (`arXiv:2310.17596`, CoRL 2023), DexMimicGen (`arXiv:2410.24185`, ICRA 2025), and BEHAVIOR-1K (CoRL 2022 preliminary version / `arXiv:2403.09227` 2024 extended version) are verified directly from their primary arXiv abstracts, project pages, and official GitHub repositories. Figures such as source demonstration counts and synthetic dataset scales reported in the text are explicitly marked as **paper-abstract background figures, not in-repo reproductions**.
2. **Zero-fabrication constraint**: This chapter **does not excerpt, extrapolate, or fabricate** any per-task success rates, cross-model leaderboard scores, unverified amplification multipliers, hardware throughput frame rates, or VRAM estimates that have not been reproduced and verified in this repository.
3. **Documentation and pure-CPU boundary**: This chapter is a technical guide and quality-audit specification; the Python audit skeleton in §7.1 is **conceptual reference code** (not a production pipeline benchmarked on a specific dataset in this repo), and §7.3 is a blank measurement-logging template with no pre-filled estimates.
:::

---

## 1. Why Procedural Augmentation and Long-Horizon Household Benchmarks Are Needed \{#why-automation-and-long-horizon}

Pure human teleoperation is irreplaceable early in a project (for verifying the minimal closed loop and collecting high-SNR seed demonstrations), yet as soon as you enter **pose-coverage expansion, multi-object generalization, and bimanual data scaling**, it immediately hits three walls:

1. **Physical time cannot be accelerated**: 1 hour of real-robot teleoperation yields at most ~1 hour of valid raw trajectories (and less after subtracting resets, failed attempts, and pauses); on bimanual or dexterous-hand platforms, higher operator cognitive load depresses collection throughput even further.
2. **Coverage distribution is highly sparse**: Human demonstrations tend to cluster around comfortable tabletop zones and habitual initial placements, rarely sweeping workspace corners, wide orientation ranges, or diverse distractor combinations; as soon as a closed-loop policy drifts slightly, it falls into unseen states (covariate shift).
3. **Short-horizon rigid-body benchmarks mask real bottlenecks**: Short tabletop tasks like "pick up the cube and place it in the bowl" saturate under in-distribution setups and fail to expose real household bottlenecks such as **cross-room navigation, opening doors to retrieve objects, pouring liquids, heating and cooking, wiping and absorption, deformable cloth handling, and long-horizon subtask transitions**.

Modern simulation data engineering therefore connects both ends into a complementary closed loop:

- **Upstream augmentation** (MimicGen / DexMimicGen): Amplifies the **spatial and layout coverage density** of a few high-quality human demonstrations so policies receive far more physically verified trajectories at controllable cost in simulation;
- **Downstream evaluation** (BEHAVIOR-1K / OmniGibson): Tests policies on **long-horizon, multi-physics, first-order-logic-gradable** tasks aligned with everyday human needs, verifying genuine state understanding and sustained execution rather than memorization of short-horizon pixel paths on a single tabletop.

---

## 2. Procedural Data Augmentation and Filtering-Verification Pipeline \{#augmentation-pipeline}

Turning "collect once manually, amplify by script" into an auditable data factory hinges on inserting three mandatory gates between **augmented generation** and **training ingestion**: **simulated physics verification + pure-CPU offline auditing + anti-leakage Group Split**:

```mermaid
flowchart LR
    SEED["Few Human Seed Demos · source_demo_id"] --> SEG["Object-Centric Subtask Segmentation · Bind Ref Object & Termination"]
    SEG --> MODE{"Single-Arm or Bimanual?"}
    MODE -->|"Single-Arm / Sequential · MimicGen"| WARP["SE(3) Rigid Transform + Linear Interpolation Stitching"]
    MODE -->|"Bimanual / Dexterous · DexMimicGen"| SCHED["Three Subtask Modes · Parallel / Coordination / Sequential"]
    WARP --> SIM["GPU Parallel Sim Rollouts · Physics & Task-Success Check"]
    SCHED --> SIM
    SIM --> AUDIT["Pure-CPU Offline Quality Audit · Schema / Joint Limits / Coarse Prox / Stalls"]
    AUDIT -->|"Flag Anomaly & Log Explicitly"| QUAR["Quarantine · Never Silently Truncate · Failure Attribution"]
    AUDIT -->|"Passed Checks"| SPLIT["Anti-Leakage Group Split · By source_demo_id / Scene / Object"]
    SPLIT --> STORE["Persist · LeRobotDataset / Train & Held-Out Val Pools"]
    STORE --> EVAL["Long-Horizon Household Sim Eval · BEHAVIOR-1K / OmniGibson / BDDL"]
    EVAL -.->|"Failure Init-State Flowback · Failure Bank"| SEED
```

Two critical engineering principles in this pipeline are frequently overlooked:

1. **Never silently drop or truncate failed samples**: Simulation rollout failure rates and CPU audit hits are first-hand diagnostic signals for spotting interpolation collisions, IK singularities, self-collisions, or temporal deadlocks—every failure must be logged with explicit reason codes rather than keeping only a "pretty success set."
2. **Augmentation lineage must govern anti-leakage splitting**: Whenever 500 synthetic trajectories trace back to the same **Source Human Demonstration** (`source_demo_id`), they share grasp approach directions, pacing, and motion style; validation and test splits must lock every trajectory sharing a lineage group onto one side, otherwise evaluation metrics will be severely inflated.

---

## 3. MimicGen: Object-Centric SE(3) Trajectory Augmentation \{#mimicgen}

**MimicGen** (Mandlekar et al., CoRL 2023, [`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596), project page [mimicgen.github.io](https://mimicgen.github.io/), official repository [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen)) is a foundational automated trajectory generation system for robot imitation learning.

> **Published Paper Scale & License Terms**: According to the primary paper abstract and official repository (**paper-reported background figures, not reproduced in this repository**), MimicGen starts from only a small number of human demonstrations (the abstract reports roughly `200` source human demonstrations across tasks) and automatically generates over `50,000` diverse demonstrations across `18` simulation and real-world tasks spanning contact-rich, long-horizon, and high-precision assembly behaviors. The official repository uses **separate licenses** for code and data: code is under the **NVIDIA Source Code License**, and public datasets are under **CC-BY 4.0**.

### 3.1 Subtask Segmentation and Source Demonstration Binding \{#mimicgen-subtask-segmentation}

MimicGen's key insight is that most tabletop manipulation tasks are not indivisible monolithic trajectories, but sequences of **object-centric** subtasks stitched together—for example, "reach and grasp the coffee pod," "move above the brewer to insert," and "place the mug under the spout."

Accordingly, the pipeline prepares each source human demonstration in two steps:

1. **Subtask Segmentation**: Decompose each source demonstration according to task structure into an ordered sequence of subtask segments $s_1, s_2, \dots, s_M$, and define a **termination signal** for each subtask (such as gripper closed with object lifted, or relative distance between two objects below a threshold).
2. **Object Frame Binding**: Assign a unique reference object $o_i$ to each subtask (e.g., bind "mug" during mug grasping and bind "target coaster/slot" during placement), recording in simulation the reference object's rigid pose relative to world frame $\{W\}$ at the start of the subtask, ${}^{W}\mathbf{T}_{o_i} \in \mathrm{SE}(3)$, together with the source end-effector trajectory ${}^{W}\mathbf{T}_{e,\text{src}}(t) \in \mathrm{SE}(3)$ ($t \in [t_i^{\text{start}}, t_i^{\text{end}}]$).

When a new scene is initialized, MimicGen selects a suitable source segment from the demonstration pool, reads the reference object's current pose ${}^{W}\mathbf{T}_{o_i'} \in \mathrm{SE}(3)$ in the new scene, re-anchors the source end-effector trajectory to the new object frame via **Object-Centric Subtask Transformation**, and **actually executes closed-loop controller tracking inside the simulator to verify task success**—only rollouts satisfying the success criterion are admitted into the dataset.

### 3.2 SE(3) Rigid-Body Transformation Equation and Dimensions \{#mimicgen-se3-warping}

Preserving the **relative rigid pose of the end-effector with respect to the reference object** requires ${}^{o_i'}\mathbf{T}_{e,\text{new}}(t) = {}^{o_i}\mathbf{T}_{e,\text{src}}(t) = \bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)$, where $\{o_i'\}$ denotes the local frame of the reference object in the new scene. This yields the target end-effector trajectory in the new scene's world frame $\{W\}$:

$$
\begin{equation}\label{eq:mimicgen-se3-warp}
{}^{W}\mathbf{T}_{e,\text{new}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,\bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,{}^{o_i}\mathbf{T}_{e,\text{src}}(t)
\end{equation}
$$

Expanding the homogeneous transform $\mathbf{T} = \begin{bmatrix}\mathbf{R} & \mathbf{p} \\ \mathbf{0}^\top & 1\end{bmatrix}$ into rotation and translation components gives:

- **Rotation component**: $\mathbf{R}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \mathbf{R}_{e,\text{src}}(t)$;
- **Translation component**: $\mathbf{p}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \bigl(\mathbf{p}_{e,\text{src}}(t) - \mathbf{p}_{o_i}\bigr) + \mathbf{p}_{o_i'}$.

Symbol dimensions and physical definitions in Eq. $\eqref{eq:mimicgen-se3-warp}$:

| Symbol | Dimension / Group | Physical Meaning |
| :--- | :--- | :--- |
| ${}^{W}\mathbf{T}_{o_i},\, {}^{W}\mathbf{T}_{o_i'}$ | $\mathrm{SE}(3)$ (translation in `m`) | Homogeneous poses of subtask $i$'s reference object in world frame $\{W\}$ for the source demo vs. the new scene |
| ${}^{W}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$ (translation in `m`) | World pose of the end-effector (TCP) at time $t$ in the source demonstration |
| ${}^{o_i}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$ (translation in `m`) | Relative pose of the end-effector in the source reference object's local frame $\{o_i\}$ |
| ${}^{W}\mathbf{T}_{e,\text{new}}(t)$ | $\mathrm{SE}(3)$ (translation in `m`) | Transformed target end-effector world pose to track in the new scene |
| $\mathbf{R}_{o_i}, \mathbf{R}_{o_i'}, \mathbf{R}_{e,\text{src}}(t)$ | $\mathrm{SO}(3)$ ($3\times 3$ orthogonal matrix, dimensionless) | Orientation rotation matrices of the respective rigid bodies in world frame, satisfying $\mathbf{R}^{-1} = \mathbf{R}^\top$ |
| $\mathbf{p}_{o_i}, \mathbf{p}_{o_i'}, \mathbf{p}_{e,\text{src}}(t)$ | $\mathbb{R}^3$ (`m`) | 3D origin position vectors of the respective rigid bodies in world frame |

**Implicit physical assumptions** (violating any one invalidates the warp):

1. **Rigid-body and fixed local geometry**: Reference objects behave approximately as rigid bodies whose geometry and relative grasp relation remain invariant prior to critical contact;
2. **Consistent TCP and gripper semantics**: Source and target scenes share compatible gripper/tool frames and grasp points (cross-embodiment transfer requires re-verifying reachability and tool offsets);
3. **No unmodeled large-displacement obstacles**: The warp aligns only the active reference object and does not automatically reason around relocated surrounding obstacles.

### 3.3 Linear Interpolation Stitching Pitfalls and Validity Boundaries \{#mimicgen-stitching-pitfalls}

After applying Eq. $\eqref{eq:mimicgen-se3-warp}$, an unavoidable engineering issue is **inter-segment discontinuity**: the robot's actual end-effector pose ${}^{W}\mathbf{T}_{e,\text{cur}}$ at the end of the previous subtask in the new scene typically sits at a significant spatial distance from the transformed start pose ${}^{W}\mathbf{T}_{e,\text{new}}(t_i^{\text{start}})$ of the next subtask.

MimicGen's baseline approach bridges the two poses via **Linear Interpolation Stitching** (linear translation interpolation + orientation interpolation such as SLERP / axis-angle blending) to generate transition steps before executing the warped subtask segment. Engineers must guard against six recurring failure modes:

1. **Chord Collision**: Linear interpolation performs no obstacle-avoidance planning—when a mug rim, bin wall, divider, or previously placed object sits between the two poses, the end-effector sweeps straight across and knocks objects over or triggers hard collisions (compare the segment-midpoint anti-tunneling intuition in our [ReKep-Style 2D Constraint Sandbox](/docs/practices/robot-arm/rekep-constraint-sandbox)).
2. **Wrist Flips and IK Branch Jumps**: Under large orientation offsets between source and target object poses, straight-line orientation interpolation or underlying inverse kinematics (IK) can approach singularities, trigger $180^\circ$ wrist flips, or hit joint limits.
3. **Dynamics and Contact Mismatch**: When friction, object mass, or gripper closing speed changes, replaying source timing open-loop during grasp/release easily causes "early release drops" or "half-centimeter edge grazes that fling the object away"; **therefore you must never skip physical simulation execution and terminal success verification**.
4. **Failure on Deformables, Fluids, and Slip**: Cloth, cables, granular media, and liquids lack a single stable local rigid frame $\mathrm{SE}(3)$, so applying rigid-body transforms breaks physical consistency (see [VLA Chapter 18: Deformable Object Manipulation Frontier](/docs/foundations/vla/deformable-object-manipulation) for deformable modeling boundaries).
5. **Source-Style Lock-In and Missing Recovery Behaviors**: Synthesized trajectories remain geometric variants of the source human demonstrations—amplifying bad habits (such as long hesitation pauses or redundant detours) while **failing to automatically synthesize** natural recovery trajectories after a slipped grasp.
6. **Source Dependency and Validation Leakage**: Even when sample count scales dramatically, underlying diversity remains bounded by the finite `source_demo_id` pool and object geometries; generalization must be audited with [§7.1's anti-leakage Group Split](#cpu-quality-audit) and genuinely unseen object/scene evaluation.

---

## 4. DexMimicGen: Subtask Orchestration and Constraints for Bimanual Dexterous Manipulation \{#dexmimicgen}

When scaling from a single arm with a parallel gripper to **bimanual arms and multi-finger dexterous hands**, MimicGen's simple "single-queue sequential execution" assumption breaks down immediately: sometimes both hands must work independently to save time, sometimes they must lift or hand over an object in lockstep, and sometimes one hand must strictly wait until the other stabilizes a container before pouring.

**DexMimicGen** (Jiang, Xie, Lin, et al., ICRA 2025, [`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185), project page [dexmimicgen.github.io](https://dexmimicgen.github.io/), official repository [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen)) extends automated trajectory generation specifically to address bimanual dexterous manipulation.

> **Published Paper Scale & License Terms**: According to the primary paper abstract and official repository (**paper-reported background figures, not reproduced in this repository**), DexMimicGen starts from `60` source human demonstrations across `9` diverse bimanual dexterous manipulation environments and automatically generates over `21,000` simulated demonstrations, while also demonstrating sim-to-real transfer to humanoid tasks (such as can sorting). Repository code is released under **NVIDIA License / NVIDIA Source Code License** and paired public datasets under **CC-BY 4.0** (always inspect the exact `LICENSE` file at your pinned commit before use or redistribution).

### 4.1 Three Bimanual Subtask Categories \{#dexmimicgen-subtask-taxonomy}

Denoting the left and right arms by $a \in \{L, R\}$, each arm is decomposed into its own subtask sequence $\{s_{a,k}\}$. Based on cross-arm coupling strength, DexMimicGen classifies bimanual subtasks into three categories:

| Subtask Type | Cross-Arm Coupling | Queue & Synchronization Mechanism | Representative Household / Manipulation Examples |
| :--- | :--- | :--- | :--- |
| **Parallel (Asynchronous) Subtasks** | Low (each arm acts on an independent target object) | Left and right arms maintain **independent action queues**, each transforming along its bound object via Eq. $\eqref{eq:mimicgen-se3-warp}$ and advancing at its own pace without strict frame-by-frame lockstep | Left hand grasps can A while right hand simultaneously grasps can B; both arms clear or sort separate tabletop items |
| **Coordination Subtasks** | Very high (jointly manipulating a single object or tightly coupled interaction) | Both arms advance in **strict temporal-phase and relative-pose synchronization**, preserving bimanual coordination constraints to prevent misalignment stress or drops | Two-handed lifting of a large tray/box, bimanual in-air handover, two-handed coordinated disassembly/assembly |
| **Sequential Subtasks** | Directed dependency (precondition gating) | Explicit **Ordering Constraints** block the successor arm from starting until the predecessor arm triggers its subtask termination condition ($s_{a,k} \prec s_{b,j}$) | Left hand opens a drawer or steadies a bowl before right hand places an item inside; one hand holds a cup/unscrews a cap before the other pours |

### 4.2 Ordering Constraints, Asynchronous Queues, and Bimanual Self-Collision Risks \{#dexmimicgen-constraints-and-risks}

Let the actual execution interval of subtask $s_{a,k}$ be $[t_{a,k}^{\text{start}}, t_{a,k}^{\text{end}}]$:

- For every declared directed **Ordering Constraint** $s_{a,k} \prec s_{b,j}$, the scheduler enforces $t_{b,j}^{\text{start}} \ge t_{a,k}^{\text{end}}$—meaning arm $b$ may dequeue and execute $s_{b,j}$ only after arm $a$'s predecessor subtask actually fires its termination signal;
- For **Parallel (Asynchronous) Subtasks**, no cross-arm precedence edge is inserted, allowing different execution durations when objects sit at asymmetric distances;
- For **Coordination Subtasks**, both arms enter synchronously and step in lockstep to curb relative pose drift caused by one arm lagging behind.

Pushing this orchestration mechanism onto physical bimanual dexterous hands exposes four high-frequency engineering risks:

1. **Bimanual Self-Collision**: When left and right target objects are randomized near the workspace midline, transforming each arm independently relative to its own object with straight-line interpolation can leave each arm collision-free against the table while triggering **arm-to-arm or hand-to-hand self-collision** mid-air. Especially in asynchronous mode, a random pose shift alters when one arm crosses the midline, turning a previously staggered pass into a head-on collision.
2. **Temporal Deadlocks and Missed Preconditions**: If an ordering constraint $s_{a,k} \prec s_{b,j}$ relies on a strict physical termination predicate (e.g., "can settled upright inside tray"), a slipped grasp or jam on arm $a$ causes arm $b$ to wait indefinitely until timeout; conversely, overly loose termination checks (such as pure step-count expiration) cause the right hand to pour or release before the left hand has stabilized the target.
3. **Closed-Chain Internal Force Amplification During Coordination**: In `Coordination` subtasks, both arms and a rigid payload form a closed kinematic chain. Tiny relative pose errors, warp approximations, or IK tracking lags convert directly into large compressive or shearing internal forces inside the rigid object (see [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) for closed-chain mechanics and unit invariance, and our pure-CPU [Bimanual Impedance & Internal-Force Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox)).
4. **Heightened Contact Sensitivity of Multi-Finger Dexterous Hands**: Compared with parallel jaws, multi-finger fingertips have tiny contact patches and narrow friction margins; millimeter-level warp shifts plus controller tracking error can cause immediate slip or finger-link interlocking, making **high-fidelity contact physics verification and strict filtering mandatory for dexterous-hand synthetic data**.

---

## 5. BEHAVIOR-1K: Long-Horizon Household Benchmark and the OmniGibson Stack \{#behavior1k}

Once you know how to amplify a few demonstrations into diverse trajectories, the next fundamental question arises: **how do you rigorously evaluate whether a robot can perform long-horizon everyday household chores rather than just picking blocks off an empty tabletop?**

### 5.1 Benchmark Scale, Evolution, and License Boundaries \{#behavior1k-scope-and-license}

**BEHAVIOR-1K** was introduced by Stanford University and collaborators (preliminary version published at **CoRL 2022**, PMLR; extended version at [`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227), official repository [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K)).

> **Published Paper Scale & License Terms**: According to the primary arXiv abstract (**paper-reported background figures, not reproduced in this repository**), BEHAVIOR-1K is grounded in human-needs surveys and comprises **`1,000` everyday human activities** (cleaning, cooking, tidying, gardening, and office chores) situated in **`50` diverse interactive scenes** (homes, offices, gardens, restaurants, etc.) with **`9,000+` annotated interactive objects** carrying semantic and physical properties. Pay close attention to licensing boundaries: **repository source code is under the MIT License**, whereas the underlying simulation platform (NVIDIA Isaac Sim / Omniverse), third-party 3D scene/object assets, and data bundles are governed by **separate EULAs and dataset Terms of Service** (e.g., the NVIDIA EULA and BEHAVIOR Data Bundle agreements confirmed during installation). Always review each license text before commercial deployment, cloud image redistribution, or asset repackaging.

### 5.2 The OmniGibson Multi-Physics Simulation Stack \{#behavior1k-omnigibson}

Underpinning BEHAVIOR-1K is **OmniGibson** (built atop the NVIDIA Omniverse / Isaac Sim ecosystem). Compared with classic benchmarks focused on lightweight rigid-body contact (such as PyBullet-based CALVIN or early MuJoCo tabletop suites), OmniGibson's defining leap for long-horizon household tasks is providing simultaneously:

- **Multi-physics simulation**: Supports rigid bodies, articulated furniture and fixtures (doors, drawers, ovens, switches), deformables and cloth, as well as fluids and granular media;
- **Rich optics and multimodal rendering**: Supports high-resolution RGB-D, semantic/instance segmentation, and multi-camera rigs (exact rendering modes and sensor suites vary by task and compute budget);
- **High semantic density scenes**: Binds geometric assets to room topology and interactive object state machines, turning cross-room, cross-phase tasks like "pour hot water and hang the wet towel on the rack" into automatically initializable and automatically gradable environments.

**Compute trade-off**: High-fidelity multi-physics does not come free—OmniGibson demands far more GPU VRAM, rendering bandwidth, asset disk footprint, and scene cold-start time than lightweight CPU/tabletop simulators. For trade-offs across GPU simulation engines (Isaac Lab / MuJoCo Warp / Genesis / OmniGibson), cross-reference [Simulation Chapter 6: GPU Simulators & World Foundation Models](/docs/foundations/simulation/gpu-simulators-and-world-models).

### 5.3 BDDL First-Order Logic Specifications and Object States \{#behavior1k-bddl-and-states}

BEHAVIOR-1K turns 1,000 open-ended everyday activities into **automatically initializable, machine-verifiable** evaluation tasks through two core abstractions:

1. **BDDL (Behavior Domain Definition Language)**: A formal first-order logic specification inspired by PDDL that defines the task participants (`:objects`), initial-state constraints (`:init`), and logical goal formula for success verification (`:goal`). Below is a **conceptual illustration** (written to explain BDDL syntax intuition, not a verbatim copy of any specific official task release):

```lisp
;; Conceptual illustration: showing how BDDL expresses "slice, place into bowl, and satisfy logical conditions"
(define (problem slice_vegetable_concept_demo)
  (:domain omnigibson)
  (:objects
    apple.n.01_1 - apple.n.01
    bowl.n.01_1 - bowl.n.01
    knife.n.01_1 - knife.n.01
    countertop.n.01_1 - countertop.n.01
  )
  (:init
    (ontop apple.n.01_1 countertop.n.01_1)
    (ontop bowl.n.01_1 countertop.n.01_1)
    (ontop knife.n.01_1 countertop.n.01_1)
    (not (sliced apple.n.01_1))
  )
  (:goal
    (and
      (sliced apple.n.01_1)
      (forall (?slice - apple.n.01)
        (inside ?slice bowl.n.01_1))
    )
  )
)
```

2. **Object States** (extended semantic & physical states): Raw physics engines track only positions, velocities, and contact impulses—they cannot natively answer "is the apple sliced?", "is the towel soaked?", or "is the steak cooked?". OmniGibson attaches `Object States` to stateful objects, mapping physical conditions into readable/writable semantic predicates:
   - **Spatial topology**: e.g., `ontop`, `inside`, `nextto` (support, containment, and proximity relations);
   - **Thermal & phase transitions**: e.g., `temperature`, `cooked`, `frozen` (heating near heat sources or crossing cooking/freezing thresholds);
   - **Fluid & surface coverage**: e.g., `soaked` (liquid absorption), `covered` / `stained` (surface coating or dirt/stain state);
   - **Structural & functional toggles**: e.g., `sliced` (splitting upon slicing action), `open` (doors/drawers opened), `toggled_on` (appliances powered on).

**Approximation boundaries you must recognize**: `Object States` are engineering abstractions built for semantic long-horizon evaluation. Heating, soaking, or slicing state transitions typically rely on contact-, proximity-, or threshold-driven heuristics/simplified models rather than full finite-element heat conduction, multiphase CFD, or fracture mechanics. Consequently, satisfying `(soaked cloth)` or `(cooked food)` in BEHAVIOR-1K validates **semantically correct manipulation workflows and coarse physical interaction**, not real-kitchen knife fracture mechanics or thermochemical fidelity.

### 5.4 BEHAVIOR Challenge Evaluation Protocol and Anti-Cheating Boundaries \{#behavior1k-challenge-protocol}

Built atop BEHAVIOR-1K, the annual **BEHAVIOR Challenge** (consult the specific year's official repository/rules for exact task lists, embodiment constraints, and scoring formulas) evaluates **long-horizon mobile manipulation** along richer dimensions than single-step tabletop suites:

- **Partial Completion / Q-score** (goal-predicate satisfaction): Long-horizon activities span many steps and compound subgoals, making pure binary `0/1` success overly sparse in early research. Official evaluations introduce goal-clause satisfaction scores (such as `Q-score` over **BDDL** goal predicates) alongside full binary success, distinguishing "made zero progress" from "completed 80% of critical steps before missing the final placement";
- **Execution Efficiency and Environment Disarrangement Cost**: Beyond goal satisfaction, evaluation typically tracks **simulation time**, **base navigation distance / joint effort**, and **disarrangement of irrelevant objects**—preventing policies from gaming a single goal predicate by bulldozing furniture across the room (echoing the safety-cost philosophy of [VLA-Arena Cumulative Cost (CC)](/docs/practices/robot-arm/imitation-learning/placeholder#vla-arena)).

**Four anti-conflation red lines when reporting evaluations**:

1. **Pin the challenge year, code commit, and task subset**: Asset versions, task subsets, robot interfaces, and scoring formulas evolve across Challenge editions—never mix results across years in one table.
2. **Never conflate observation privileges**: Clearly separate "planners reading privileged `Object States` or ground-truth object poses" from "end-to-end visuomotor policies relying solely on onboard RGB-D + proprioception."
3. **Isolate scenes and object instances**: When fine-tuning on official demonstrations or synthetically augmented trajectories, audit for overlap with held-out evaluation scenes or initializations.
4. **Report cost and disarrangement alongside progress**: Never report only a headline `Q-score` while hiding full binary success rate, timeout rate, navigation distance, or collateral disturbance/collision counts.

---

## 6. Complementary Comparison Matrix with In-Repo Benchmarks \{#ecosystem-comparison}

MimicGen, DexMimicGen, and BEHAVIOR-1K do not replace LIBERO, RoboCasa365, and RoboTwin 2.0 covered in [Embodied Data Flywheel §7](/docs/practices/robot-arm/imitation-learning/placeholder#benchmarks); instead, they form a layered stack spanning **"trajectory synthesis → tabletop/kitchen generalization → strong-randomization bimanual Sim2Real → long-horizon multi-physics household chores"**:

<div className="wide-table">

| System / Benchmark | Role | Underlying Sim & Stack | Target Embodiment & Focus | Core Augmentation / Eval Mechanism | License & Asset Checklist | Compute Boundary & Common Pitfalls |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MimicGen** ([`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596)) | **Automated data generator** (primarily single-arm) | Compatible with robosuite / MuJoCo stacks (plus Isaac ecosystem extensions) | Single-arm precision assembly, multi-stage tabletop, select mobile tasks | Object-centric subtask segmentation + Eq. $\eqref{eq:mimicgen-se3-warp}$ $\mathrm{SE}(3)$ warping + linear stitching + sim verification | Code: **NVIDIA Source Code License**; public data: **CC-BY 4.0** | Large-scale rollouts need GPU/multi-core parallelism; pitfall: applying rigid warps to deformables/fluids or skipping physics success checks |
| **DexMimicGen** ([`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185)) | **Automated data generator** (bimanual dexterous) | Simulated bimanual & dexterous-hand environments | Bimanual coordination & multi-finger hands (incl. humanoid sorting) | Three subtask modes: **Parallel/Asynchronous**, **Coordination**, **Sequential** ordering constraints | Code: **NVIDIA License / NVIDIA Source Code License**; data: **CC-BY 4.0** (verify pinned commit `LICENSE`) | High contact & collision-check cost; pitfall: ignoring asynchronous bimanual self-collisions and closed-chain internal forces |
| **BEHAVIOR-1K** ([`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227)) | **Long-horizon multi-physics benchmark** | **OmniGibson** (Omniverse / Isaac Sim) | Mobile manipulation & household chores (`1,000` activities / `50` scenes / `9,000+` objects) | **BDDL** first-order logic goals + **Object States** + `Q-score` and efficiency/disarrangement metrics | Code: **MIT License**; 3D assets, datasets & Isaac Sim runtime bound by **separate EULAs / TOS** | Highest VRAM, disk & rendering demand; pitfall: mixing challenge editions or privileged-state vs. RGB-only rows |
| **LIBERO** ([§7.1](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks)) | Classic single-arm tabletop baseline | MuJoCo / robosuite (CPU physics + EGL) | Single-arm tabletop spatial/object/goal/long-horizon suites | Lifelong learning & knowledge transfer splits (pair with LIBERO-Plus/PRO against saturation) | Follows official open-source repository license | Easy single-machine launch, mature tooling; pitfall: mistaking saturated in-distribution scores for true generalization |
| **RoboCasa365** ([`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356), [§7.2.3](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365)) | Household kitchen pretraining & eval ecosystem | MuJoCo / robosuite photorealistic kitchens | Household kitchen mobile manipulation (atomic + composite) | Pretraining / Target (`Atomic-Seen`, `Composite-Seen`, `Composite-Unseen`) / Lifelong protocols (pipeline incorporates MimicGen-style synthesis) | Follows `robocasa/robocasa` repo & asset licenses | Higher rendering/RAM cost than LIBERO; pitfall: averaging `Atomic-Seen` and `Composite-Unseen` together |
| **RoboTwin 2.0** ([`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088), [§7.2.4](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2)) | Bimanual digital-twin synthesis & eval | SAPIEN physics engine | `5` bimanual embodiments & Sim2Real transfer | Embodiment-aware grasp adaptation + 5-axis randomization + `demo_clean` vs. `demo_randomized` tracks | Follows `RoboTwin-Platform/RoboTwin` & asset licenses | Must check sim-vs-real gripper geometry gaps; pitfall: conflating clean vs. randomized track scores |

</div>

**Pragmatic Stack Combinations**:

- **Fast single-arm tabletop scaling & policy ablations**: Few teleop demos → **MimicGen** for diverse initial-pose trajectories → **LIBERO** + **LIBERO-Plus / LIBERO-PRO** for robustness and anti-memorization diagnostics;
- **Large-scale kitchen/mobile manipulation synthesis & transfer**: Pair **RoboCasa365** procedural kitchens and synthetic pipelines, keeping `Composite-Unseen` strictly isolated;
- **Bimanual coordination & dexterous-hand cold start**: Use **DexMimicGen** across the three subtask modes with strict self-collision filtering, layered with **RoboTwin 2.0** `demo_clean` / `demo_randomized` domain-randomization gating;
- **Ultimate long-horizon household & multi-physics validation**: Once policies graduate past rigid tabletop tasks, move into **BEHAVIOR-1K / OmniGibson** to evaluate long-horizon `BDDL` goals, `Object States`, execution efficiency, and environment disarrangement.

---

## 7. Pure-CPU Offline Quality-Audit Checklist & GPU Simulation Cluster Boundaries \{#cpu-audit-and-gpu-boundary}

Not every stage has to wait for a multi-GPU cluster before starting. Shifting **data quality auditing and anti-leakage verification** onto a local pure-CPU machine catches the vast majority of fatal synthetic-data bugs before expensive GPU training begins.

### 7.1 Pure-CPU Offline Quality-Audit Checklist \{#cpu-quality-audit}

| Audit Dimension | Check Content (Pure-CPU Executable) | Typical Synthetic-Data Faults Exposed | Handling Principle |
| :--- | :--- | :--- | :--- |
| **1. Schema & Timestamp Monotonicity** | Required keys present, zero `NaN`/`Inf`, strictly increasing `timestamp`, `dt` jitter threshold, contiguous `(episode_index, frame_index)` | Multiprocessing export misalignment, dropped video/state frames, floating-point corruption polluting normalization stats | **Fail loudly & log episode ID**; fix the export pipeline rather than silently skipping anomalies |
| **2. Joint Limits & Step-Jump Thresholds** | Joint positions stay within configured soft/hard bounds `[q_min, q_max]`; per-step displacement/velocity $\Delta q / \Delta t$ stays under physical limits | Interpolation segments triggering IK branch flips, $180^\circ$ wrist jumps, radian/degree unit mix-ups | Flag suspicious frame indices and offending joint channels for simulation/planner re-check |
| **3. Coarse Gripper–Object Proximity Check** | *Executable only when privileged object pose/bounding-box logs are present*: TCP-to-target Euclidean distance at grasp-closure frames, plus coarse AABB/bounding-sphere penetration checks along transitions | Wrong reference object bound, premature gripper closure in source demo, straight-line stitching cutting through obstacle centers | **State explicitly: coarse check $\neq$ exact mesh collision**—hits trigger warnings for review, never replacing physics contact solvers |
| **4. Stall & Duplicate-Frame Diagnostics** | Fraction and run length of consecutive near-zero motion steps or identical frame hashes | Ordering-constraint wait deadlocks, physics simulation freezes, long operator hesitation prefixes | **Report stall spans and ratios** for task-semantic review (never blindly strip legitimate stabilization pauses) |
| **5. Anti-Leakage Group Split Verification** | Check zero overlap across `train` / `val` / `test` on grouping keys (`source_demo_id`, scene layout ID, object instance ID); compute normalization stats from `train` only | Augmented trajectories sharing the same `source_demo_id` leaking into both training and validation splits, inflating scores | **Hard gate**: block training immediately whenever any lineage group key overlaps |

Below is a **pure Python 3 standard-library proof-of-concept reference skeleton** (**Note: this is an educational reference skeleton, not a production script benchmarked on a specific dataset in this repository**; all numeric thresholds are configurable placeholders, and functions **only emit structured warning reports—never silently truncating, dropping frames, or overwriting raw data in place**):

```python
"""
Conceptual reference skeleton (pure Python 3 stdlib): offline quality audit for augmented trajectories.
Notice: educational skeleton only, not benchmarked on an in-repo dataset; calibrate all thresholds
against your target embodiment specifications before production use.
Principle: report suspicious indices and reason codes only—never silently truncate, drop frames,
or overwrite raw trajectories in place.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Dict, List, Mapping, Optional, Sequence, Set, Tuple


@dataclass(frozen=True)
class AuditConfig:
    expected_dt_s: float  # Control period in seconds, e.g., 1.0 / meta_info["fps"]
    dt_rel_tol: float  # Allowed relative timestamp jitter ratio
    q_min: Sequence[float]  # Per-joint lower bounds (matching q dimensionality and units)
    q_max: Sequence[float]  # Per-joint upper bounds
    max_joint_step_rad: Sequence[float]  # Max allowed single-step joint delta
    stall_eps: float  # Joint-step norm threshold below which a step counts as stalled
    max_stall_run_steps: int  # Consecutive stall steps before emitting STALL_RUN
    grasp_prox_max_m: Optional[float] = None  # Optional: coarse TCP-to-target distance threshold (meters)


@dataclass
class EpisodeAuditReport:
    episode_id: str
    source_demo_id: str
    flags: List[str] = field(default_factory=list)
    details: Dict[str, List[Tuple[int, str]]] = field(default_factory=dict)

    def add_issue(self, code: str, frame_idx: int, message: str) -> None:
        if code not in self.flags:
            self.flags.append(code)
        self.details.setdefault(code, []).append((frame_idx, message))


def _all_finite(values: Sequence[float]) -> bool:
    return all(math.isfinite(float(v)) for v in values)


def _euclid(a: Sequence[float], b: Sequence[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def audit_episode(
    episode: Mapping[str, object],
    cfg: AuditConfig,
) -> EpisodeAuditReport:
    """Run read-only quality auditing on a single episode without mutating or truncating input."""
    ep_id = str(episode.get("episode_id", "<missing>"))
    src_id = str(episode.get("source_demo_id", "<missing>"))
    report = EpisodeAuditReport(episode_id=ep_id, source_demo_id=src_id)

    for key in ("timestamps_s", "joint_pos", "episode_id", "source_demo_id"):
        if key not in episode:
            report.add_issue("MISSING_FIELD", -1, f"missing required key: {key}")
    if "MISSING_FIELD" in report.flags:
        return report

    ts = episode["timestamps_s"]  # type: ignore[assignment]
    qs = episode["joint_pos"]  # type: ignore[assignment]
    if len(ts) != len(qs) or len(ts) < 2:
        report.add_issue("LENGTH_MISMATCH", -1, f"len(ts)={len(ts)}, len(qs)={len(qs)}")
        return report

    n_dof = len(cfg.q_min)
    if not (len(cfg.q_max) == n_dof and len(cfg.max_joint_step_rad) == n_dof):
        raise ValueError("AuditConfig joint dimension mismatch")

    stall_run = 0
    for i in range(len(ts)):
        t_i = float(ts[i])
        q_i = qs[i]
        if not math.isfinite(t_i) or len(q_i) != n_dof or not _all_finite(q_i):
            report.add_issue("NON_FINITE_OR_DOF", i, "invalid timestamp or joint vector")
            stall_run = 0
            continue

        # 1) Soft/hard joint-limit check
        for j, q_val in enumerate(q_i):
            if q_val < cfg.q_min[j] or q_val > cfg.q_max[j]:
                report.add_issue("JOINT_LIMIT", i, f"joint {j}={q_val:.4f} out of bounds")

        # 2) Timestamp monotonicity, dt jitter, joint-step jumps, and consecutive stalls
        if i > 0 and math.isfinite(float(ts[i - 1])) and len(qs[i - 1]) == n_dof and _all_finite(qs[i - 1]):
            dt = t_i - float(ts[i - 1])
            if dt <= 0.0:
                report.add_issue("NON_MONOTONIC_TS", i, f"dt={dt:.6f} <= 0")
            elif abs(dt - cfg.expected_dt_s) > cfg.dt_rel_tol * cfg.expected_dt_s:
                report.add_issue("DT_JITTER", i, f"dt={dt:.6f} vs expected={cfg.expected_dt_s:.6f}")

            diffs = [abs(q_i[j] - qs[i - 1][j]) for j in range(n_dof)]
            for j, d_j in enumerate(diffs):
                if d_j > cfg.max_joint_step_rad[j]:
                    report.add_issue("JOINT_JUMP", i, f"joint {j} step={d_j:.4f} exceeds threshold")

            if math.sqrt(sum(d * d for d in diffs)) < cfg.stall_eps:
                stall_run += 1
                if stall_run == cfg.max_stall_run_steps:
                    report.add_issue("STALL_RUN", i, f"stalled >= {stall_run} consecutive steps")
            else:
                stall_run = 0

    # 3) Optional: coarse TCP-to-target check at grasp closure (requires privileged pose logs; does not replace exact collision solvers)
    if cfg.grasp_prox_max_m is not None:
        tcp = episode.get("tcp_pos_m")
        obj = episode.get("target_obj_pos_m")
        grasp_events = episode.get("grasp_close_indices")
        if tcp is not None and obj is not None and grasp_events is not None:
            for idx in grasp_events:  # type: ignore[union-attr]
                if 0 <= idx < len(tcp) and 0 <= idx < len(obj):  # type: ignore[arg-type]
                    dist = _euclid(tcp[idx], obj[idx])  # type: ignore[index]
                    if dist > cfg.grasp_prox_max_m:
                        report.add_issue("GRASP_PROX_COARSE", idx, f"dist={dist:.4f}m > {cfg.grasp_prox_max_m:.4f}m")

    return report


def check_group_split_disjoint(
    splits: Mapping[str, Sequence[Mapping[str, object]]],
    group_keys: Sequence[str] = ("source_demo_id", "scene_id", "object_instance_id"),
) -> List[str]:
    """Verify zero overlap across train/val/test splits on lineage and scene/object group keys."""
    violations: List[str] = []
    split_names = list(splits.keys())
    for key in group_keys:
        seen: Dict[str, Set[str]] = {}
        for name in split_names:
            seen[name] = {str(ep[key]) for ep in splits[name] if key in ep and ep[key] is not None}
        for i in range(len(split_names)):
            for j in range(i + 1, len(split_names)):
                overlap = sorted(seen[split_names[i]] & seen[split_names[j]])
                if overlap:
                    violations.append(
                        f"LEAKAGE on '{key}' between {split_names[i]} and {split_names[j]}: "
                        f"{len(overlap)} overlapping group(s)"
                    )
    return violations
```

### 7.2 Workloads That Must Execute on a GPU Simulation Cluster \{#gpu-execution-boundary}

The table below clearly separates workloads that cannot run on a pure-CPU laptop and must execute on training/simulation nodes with adequate GPU and storage resources:

| Workload | Why It Cannot Stay on a Pure-CPU Laptop | Required Hardware & Artifact Boundary |
| :--- | :--- | :--- |
| **MimicGen / DexMimicGen Large-Scale Parallel Rollouts** | Multi-contact physics stepping + multi-view RGB-D rendering + high-volume retry verification are throughput- and VRAM-bound | GPU rendering/physics cluster + pinned repo commit & random-seed manifest, outputting Parquet/HDF5/MP4 tagged with `source_demo_id` plus failure logs |
| **BEHAVIOR-1K / OmniGibson Multi-Physics Execution** | Requires the NVIDIA Omniverse / Isaac Sim runtime for deformables, fluids/particles, `Object States` updates, and rich indoor lighting/rendering | RTX GPU nodes meeting Isaac Sim driver and VRAM specs, dedicated large-disk asset storage, and explicit review/acceptance of applicable EULAs / TOS |
| **Downstream VLA / ACT / Diffusion Policy Training & Closed-Loop Eval** | Vision encoder training, high-throughput video decoding, and multi-episode fixed-seed rendered rollouts require GPU compute | Follow the [Reproducible Evaluation Report Template](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template), reporting `k/n`, 95% Wilson CI, safety cost, and failure-replay rules jointly |

### 7.3 Blank Measurement Recording Template (To Be Populated) \{#measurement-template}

After executing data augmentation or BEHAVIOR-1K evaluation on your target GPU simulation cluster, populate each row below strictly from real run logs (**never pre-fill estimates or borrow paper-abstract figures**):

| Run ID | Pipeline / Repo Commit | Task & Embodiment | Source Demos $N_{\text{src}}$ | Attempted $N_{\text{try}}$ | Passed Physics + CPU Audit $N_{\text{pass}}$ | Top Failure / Quarantine Causes | Hardware & Parallelism | Throughput / Wall Time | Downstream Fixed-Seed SR (`k/n`, 95% Wilson CI) | `source_demo_id` Isolation Audit | Notes |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| `<MimicGen run>` | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured |
| `<DexMimicGen run>` | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured | To be measured |
| `<BEHAVIOR-1K eval>` | To be measured | To be measured | N/A | N/A | N/A | To be measured | To be measured | To be measured | To be measured (incl. `Q-score` & disarrangement cost) | To be measured | To be measured |

---

## 8. Internal Cross-Links and Primary References \{#links-and-references}

### 8.1 Bidirectional In-Repo Cross-Links \{#internal-links}

- **Data Flywheel, Robot-Arm Overview, and Cross-Embodiment Theory**: [Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) · [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder) · [VLA Chapter 16: Egocentric Human Video Transfer & Large-Scale Real-Robot Data](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [Embodied AI Datasets](/docs/introduction/resources/datasets)
- **Bimanual, Deformables, Simulators, and Safety Sandboxes**: [VLA Chapter 15: Bimanual & Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Chapter 18: Deformable Object Manipulation Frontier](/docs/foundations/vla/deformable-object-manipulation) · [Simulation Chapter 6: GPU Simulators & World Foundation Models](/docs/foundations/simulation/gpu-simulators-and-world-models) · [Simulation Chapter 7: Differentiable Physics (Newton) & Next-Gen Benchmarks](/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks) · [Bimanual Impedance & Internal-Force Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)
- **LeRobot Hardware, ACT / RECAP Reproductions & Imitation Learning Theory** (currently in Chinese): [LeRobot Course Notes](/docs/practices/robot-arm/data-collection/lerobot-course) (currently in Chinese) · [SO-101 + LeRobot Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese) · [ACT Bimanual Manipulation Training](/docs/practices/vla/act) (currently in Chinese) · [π₀.₅ + RECAP (LIBERO Reproduction)](/docs/practices/vla/recap) (currently in Chinese) · [Data Engineering & Imitation Learning Theory](/docs/foundations/rl-for-robotics/imitation-learning) (currently in Chinese)

### 8.2 Primary References \{#references}

1. Mandlekar, A., Nasiriany, S., Wen, B., Akinola, I., Narang, Y., Fan, L., Zhu, Y., & Fox, D. (2023). *MimicGen: A Data Generation System for Scalable Robot Learning using Human Demonstrations*. Conference on Robot Learning (CoRL) 2023. [arXiv:2310.17596](https://arxiv.org/abs/2310.17596) · [Project Page](https://mimicgen.github.io/) · [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen) (Code: NVIDIA Source Code License; Data: CC-BY 4.0).
2. Jiang, Z., Xie, Y., Lin, K., Xu, Z., Wan, W., Mandlekar, A., Fan, L., & Zhu, Y. (2024/2025). *DexMimicGen: Automated Data Generation for Bimanual Dexterous Manipulation via Imitation Learning*. ICRA 2025. [arXiv:2410.24185](https://arxiv.org/abs/2410.24185) · [Project Page](https://dexmimicgen.github.io/) · [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen) (Code: NVIDIA License / NVIDIA Source Code License; Data: CC-BY 4.0, verify against the `LICENSE` file at your pinned commit).
3. Li, C., Zhang, R., Wong, J., Gokmen, C., Srivastava, S., Martín-Martín, R., Wang, C., Levine, G., Ai, W., Martinez, B., Yin, H., Lingelbach, M., Hwang, M., Hiranaka, A., Garlanka, S., Aydin, A., Lee, S., Sun, J., Anvari, M., Sharma, M., Bansal, D., Hunter, S., Kim, K.-Y., Lou, A., Matthews, C. R., Villa-Renteria, I., Tang, J. H., Tang, C., Xia, F., Li, Y., Savarese, S., Gweon, H., Liu, C. K., Wu, J., & Fei-Fei, L. (2022/2024). *BEHAVIOR-1K: A Human-Centered, Embodied AI Benchmark with 1,000 Everyday Activities and Realistic Simulation* (CoRL 2022 preliminary version, PMLR; 2024 arXiv extended version). [arXiv:2403.09227](https://arxiv.org/abs/2403.09227) · [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K) (Code: MIT License; third-party 3D assets, datasets, and the Isaac Sim runtime are subject to separate EULAs / Terms of Service).
4. RoboCasa365 (see [§7.2.3](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365) in this repo): [`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa).
5. RoboTwin 2.0 (see [§7.2.4](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2) in this repo): [`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin).
