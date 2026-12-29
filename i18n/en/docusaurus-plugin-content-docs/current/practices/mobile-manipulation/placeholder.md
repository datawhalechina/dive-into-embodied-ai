---
title: "Mobile Manipulation"
sidebar_position: 1
displayed_sidebar: practicesMobileManipulationSidebar
description: "Mobile manipulation overview: connecting autonomous mapping and navigation (SLAM + Nav2), vision-language navigation (VLN), whole-body navigation-manipulation kinematics, RUA long-horizon orchestration, and deterministic safety gates."
---

# Mobile Manipulation

Fixed-base robot arms are confined to a single tabletop around their mounting point, while pure mobile bases or legged robots can only change their own pose without actively reshaping the physical world. **Mobile manipulation** unifies "reaching a target region" and "performing controlled physical interaction with the environment," serving as a core deployment form for domestic service, warehouse logistics, laboratory inspection, and general-purpose humanoid robots.

Yet mobile manipulation is never just "concatenating a navigation script and a grasping script in sequence." It is a classic **strongly coupled systems engineering problem**: base localization drift propagates directly along the extrinsic chain into end-effector grasp errors; inertial coupling, center-of-mass (CoM) shifts, and swept-envelope changes between base and arm directly affect start-stop stability; and long-horizon cross-room tasks simultaneously confront partial observability, non-idempotent physical contact, and the timescale tension between slow semantic reasoning and fast closed-loop control. This overview links the site's navigation, vision-language navigation (VLN), coordinated manipulation, whole-body coupling control, and RUA long-horizon orchestration modules into a unified architectural view and learning roadmap.

## 1. Technical Landscape: Four-Layer Capability Progression \{#architecture}

```mermaid
flowchart TB
    L1["L1 Geometric Mapping & Autonomous Navigation: SLAM Toolbox · AMCL · Costmap · Nav2"]
    L2["L2 Vision-Language Navigation (VLN): Semantic Map · Open-Vocabulary Grounding · VLM / SmolVLA Cross-Room Exploration"]
    L3["L3 Docking & Coordinated Grasping: Inverse Reachability Map (IRM) · Local Visual Servoing · MoveIt 2 / ACT / VLA"]
    L4["L4 Whole-Body Control & RUA Long-Horizon Orchestration: Whole-Body IK / MPC / RL · Deterministic Harness · Temporal Verifier"]
    SAFE["Low-Level Safety & Real-Time Boundary: Frame-Age / Residual Gates · Single-Writer Serialization · Impedance / Speed Bounds · Unthrottled E-Stop / STO"]

    L1 -->|"map → odom → base_link and safe path"| L2
    L2 -->|"Semantic target grounding and candidate approach region"| L3
    L3 -->|"Reachable dock pose, grasp, and tuck-arm carry primitives"| L4
    L4 -.->|"Long-horizon subgoals and exception replanning"| L2
    SAFE -.->|"Per-layer hard constraints and independent evidence checks"| L1
    SAFE -.->|"Per-layer hard constraints and independent evidence checks"| L3
    SAFE -.->|"Per-layer hard constraints and independent evidence checks"| L4
```

| Capability Tier | Core Input → Output | Core Tension Addressed |
| :--- | :--- | :--- |
| **L1 Geometric Mapping & Autonomous Navigation** | LiDAR / depth / IMU / wheel odometry → `map → odom → base_link` and `/cmd_vel` | Moving reliably and collision-free from A to B under dynamic obstacles and odometry drift |
| **L2 Vision-Language Navigation (VLN)** | Natural-language instruction + onboard vision → semantic frontiers/waypoints or high-level motion tokens | Grounding open-vocabulary targets, spatial relations, and long instructions to search and approach in unknown or unseen areas |
| **L3 Docking & Coordinated Grasping** | Target 3D pose + Costmap + wrist/head vision → dock pose, grasp trajectory, and carry posture | Absorbing global localization residuals, avoiding table collisions and singularities, and robustly executing grasp, post-check, and arm stow |
| **L4 Whole-Body Control & RUA Long-Horizon Orchestration** | Multi-stage task goals + sliding-window unprivileged observations → coordinated whole-body commands and verifiable task state | Balancing dynamic coordination while moving and grasping against contract checks, idempotent execution, and failure recovery under slow reasoning |

## 2. Project Modules on This Site \{#topics}

This track consists of three progressive hands-on modules that connect directly to the site's control, perception, VLA, quadruped Harness, and RUA sandbox tutorials:

| Stage | Module | Core Content & Engineering Focus | Paired Theory / Cross-Module Practice Entries |
| :--- | :--- | :--- | :--- |
| 1 | [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (currently in Chinese) | SLAM Toolbox mapping, AMCL localization, three-layer Costmap, Nav2 controllers (RPP / DWB / MPPI), and high-frequency troubleshooting checklist | [ROS 2 Tutorial](/docs/foundations/robotics-and-ros2/intro) · [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) · [MPC Controller Principles](/docs/foundations/controllers/mpc) (currently in Chinese) |
| 2 | [Vision-Language Navigation (VLN) Lab](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) (currently in Chinese) | ObjectNav / VLN-CE task formulations, SR / SPL / NE / OSR metrics, and hierarchical VLM semantic navigation vs. end-to-end / lightweight hierarchical VLA trade-offs | [Petoi Quaddle VLA Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) (10 GB VRAM reproduction baseline) · [VLM Introduction](/docs/foundations/vlm/intro) · [VLA Introduction](/docs/foundations/vla/vla-intro) |
| 3 | [Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) | Inverse Reachability Map (IRM) dock planning, decoupled sequential vs. whole-body coordination comparison, full-chain extrinsic alignment, tuck arm (safe stow posture), and state-machine exception branches | [MoveIt 2 Basics](/docs/foundations/robotics-and-ros2/moveit2_basics) (currently in Chinese) · [ACT Bimanual Manipulation](/docs/practices/vla/act) (currently in Chinese) · [π₀.₅ + RECAP](/docs/practices/vla/recap) (currently in Chinese) · [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |

## 3. Whole-Body Navigation-Manipulation Coupling \{#whole-body-coupling}

Once mobile manipulation enters the real physical constraints of "reaching reliably, grasping stably, and moving smoothly," the base and the arm are no longer independent subsystems: base translation and yaw directly shift the end-effector pose, arm extension reshapes the whole-robot swept footprint and CoM position, and contact reaction forces propagate back down the kinematic chain to the base and wheels/feet.

### 3.1 Qualitative Comparison of Three Control Paradigms \{#control-paradigms}

| Control Paradigm | Decision & Action Coupling | Core Strengths | Key Limitations & Engineering Cost | Typical Use Cases | Related Site Entries |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Decoupled Sequential (Navigate → Dock → Manipulate)** | Split strictly in time: Nav2/VLN arrives and brakes the base → local visual fine-localization → invoke MoveIt 2 or a manipulation policy to grasp | Engineering robustness, clean fault-domain isolation, independent module regression and debugging, and direct reuse of mature navigation and tabletop stacks | Discontinuous motion; prone to stalling in doors, drawers, cart pushing, or long-table dragging that require sustained coordination | First closed-loop mobile manipulation baseline, fixed-station pick-and-place, rapid lab validation | [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) · [ACT](/docs/practices/vla/act) (currently in Chinese) |
| **Whole-Body Optimization (Whole-Body IK / MPC / QP)** | Unifies base velocities and arm joint velocities/torques into a single Jacobian model, quadratic program (QP), or receding-horizon MPC with explicit joint-limit, collision, and stability constraints | Dynamically uses the base to expand arm reachability, avoid singularities, and coordinate accelerations smoothly; constraints remain explicitly auditable and tunable | Relies on accurate kinematic/dynamic models and extrinsic calibration; higher online solve, signed-distance collision, and tuning overhead | Articulated door/drawer manipulation, reaching around obstacles in narrow aisles, pick/drag while moving | [MPC Principles](/docs/foundations/controllers/mpc) (currently in Chinese) · [Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) (currently in Chinese) |
| **Joint Policy (Whole-Body RL / VLA)** | End-to-end or hierarchical learned policies jointly output base motion and arm targets (or low-rate latent commands decoded by a high-rate whole-body controller) | Produces natural coordination under complex contact, unmodeled disturbances, and high-DoF balance without brittle hand-coded mode-switching rules | High state/action dimensionality, high training and safety-envelope verification cost, weaker interpretability, typically requiring large sim/real datasets and a safety wrapper | High-disturbance legged/humanoid mobile manipulation, open-world multi-skill generalization (often paired hierarchically with high-rate WBC) | [Unitree G1 GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) · [VLA Introduction](/docs/foundations/vla/vla-intro) |

**Engineering progression recommendation**: When building mobile manipulation from scratch, validate the **decoupled sequential pipeline + local visual servoing loop** first to verify the extrinsic chain and state machine, then introduce whole-body IK/QP/MPC for doors, pulling, or continuous coordination subtasks. On legged or humanoid platforms with high degrees of freedom, adopt a hierarchical split of "upper-level low-rate VLA intent + lower-level high-rate whole-body balance controller" (see the architectural breakdown of GR00T WBC / SONIC in [Unitree G1 Whole-Body Control Extensions](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese)).

### 3.2 Whole-Body Differential Kinematics and Symbol Definitions \{#diff-kinematics}

For a planar mobile base carrying an $n_a$-DoF robot arm, define the generalized configuration $\mathbf{q} = [\mathbf{q}_b^\top,\, \mathbf{q}_a^\top]^\top \in \mathbb{R}^{n_b + n_a}$. Expressing the 6D end-effector twist (linear and angular velocity) $\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top,\, \boldsymbol{\omega}_{ee}^\top]^\top \in \mathbb{R}^6$ in a unified reference frame (such as `map` or `odom`), the **whole-body differential kinematics** coupling base and arm is:

$$
\begin{equation}\label{eq:mm-diff-kinematics}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_b(\mathbf{q}) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix}
= \mathbf{J}_b(\mathbf{q})\,\boldsymbol{\nu}_b + \mathbf{J}_a(\mathbf{q})\,\dot{\mathbf{q}}_a,
\qquad
\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}(\mathbf{q}_b)
\end{equation}
$$

Here, the rigid-body Jacobian $\mathbf{J}_{\text{base}}(\mathbf{q})$ mapping planar base generalized velocities to the end-effector reference twist, and the base kinematic constraint matrix $\mathbf{S}(\mathbf{q}_b)$ (satisfying $\dot{\mathbf{q}}_b = \mathbf{S}(\mathbf{q}_b)\boldsymbol{\nu}_b$), take the explicit forms:

$$
\mathbf{J}_{\text{base}}(\mathbf{q}) =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{omni}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{diff}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & 0 \\
\sin\theta_b & 0 \\
0 & 1
\end{bmatrix}
$$

The arm sub-Jacobian must be rotated from `arm_base` into the same reference frame as $\dot{\mathbf{x}}_{ee}$: $\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}},\, \mathbf{R}_{\text{arm}}^{\text{map}}\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ (where $\mathbf{R}_{\text{arm}}^{\text{map}} = \mathbf{R}_{\text{base}}^{\text{map}}(\theta_b)\,\mathbf{R}_{\text{arm}}^{\text{base}}$ maps vectors from `arm_base` to `map`).

The symbols in Equation $\eqref{eq:mm-diff-kinematics}$ are defined below:

| Symbol | Dimension / Units | Physical Meaning |
| :--- | :--- | :--- |
| $\mathbf{q} = [\mathbf{q}_b^\top, \mathbf{q}_a^\top]^\top$ | $\mathbb{R}^{n_b + n_a}$ | Whole-body generalized configuration: $\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ is the planar base pose in the reference frame ($n_b = 3$, `m / m / rad`), and $\mathbf{q}_a$ is the vector of arm joint coordinates (`rad` or `m`) |
| $n_a,\; m_b$ | Scalar (positive integers) | Number of independent arm joints $n_a$ and controllable base velocity dimension $m_b$ ($m_b = 3$ for omnidirectional bases; $m_b = 2$ for differential-drive nonholonomic bases) |
| $\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top, \boldsymbol{\omega}_{ee}^\top]^\top$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | End-effector linear velocity $\mathbf{v}_{ee}$ and angular velocity $\boldsymbol{\omega}_{ee}$ expressed in the unified reference frame |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | Whole-body independent actuation velocity vector |
| $\boldsymbol{\nu}_b$ | $\mathbb{R}^{m_b}$ (`m/s`, `rad/s`) | Body-frame base velocity command: $[v_x, v_y, \omega_z]^\top$ for omnidirectional bases, or $[v_x, \omega_z]^\top$ for differential-drive bases |
| $\dot{\mathbf{q}}_a$ | $\mathbb{R}^{n_a}$ (`rad/s` or `m/s`) | Arm joint velocity vector |
| $\mathbf{J}_{\text{wb}}(\mathbf{q})$ | $\mathbb{R}^{6 \times (m_b + n_a)}$ | Whole-body task-space Jacobian combining base and arm contributions to the end-effector twist |
| $\mathbf{J}_{\text{base}}(\mathbf{q})$ | $\mathbb{R}^{6 \times 3}$ | Rigid-body geometric mapping from planar base generalized velocity $\dot{\mathbf{q}}_b$ to the end-effector twist; $(x_{ee} - x_b,\, y_{ee} - y_b)$ is the horizontal lever arm from the base origin to the end effector |
| $\mathbf{S}(\mathbf{q}_b)$ | $\mathbb{R}^{3 \times m_b}$ | Base kinematic constraint matrix: $\mathbf{S}_{\text{omni}}$ for omnidirectional drives and $\mathbf{S}_{\text{diff}}$ for differential drives (intrinsically enforcing the zero-sideslip constraint $-\dot{x}_b\sin\theta_b + \dot{y}_b\cos\theta_b = 0$) |
| $\mathbf{J}_b(\mathbf{q}),\; \mathbf{J}_a(\mathbf{q})$ | $\mathbb{R}^{6 \times m_b},\; \mathbb{R}^{6 \times n_a}$ | Equivalent base Jacobian $\mathbf{J}_b = \mathbf{J}_{\text{base}}\mathbf{S}$ and arm Jacobian $\mathbf{J}_a$ in the unified reference frame |
| $\mathbf{R}_{\text{arm}}^{\text{map}},\; {}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathrm{SO}(3),\; \mathbb{R}^{6 \times n_a}$ | Rotation matrix from `arm_base` to the reference frame, and the base arm Jacobian computed inside `arm_base` |

**Redundancy-allocation intuition (weighted damped least squares and QP)**: Because $m_b + n_a > 6$, Equation $\eqref{eq:mm-diff-kinematics}$ is typically kinematically redundant. Using a positive-definite diagonal weight matrix $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ and damping factor $\lambda > 0$, minimizing $\frac{1}{2}\|\dot{\mathbf{x}}_{ee}^{\text{des}} - \mathbf{J}_{\text{wb}}\boldsymbol{\xi}\|_2^2 + \frac{\lambda^2}{2}\boldsymbol{\xi}^\top \mathbf{W}\boldsymbol{\xi}$ yields the weighted damped least-squares solution:

$$
\boldsymbol{\xi} = \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1}\dot{\mathbf{x}}_{ee}^{\text{des}}
$$

When the target lies well inside the arm's comfortable workspace, increase $\mathbf{W}_b$ (preferring the agile arm over the heavy base); as the arm approaches joint limits or singular configurations, decrease $\mathbf{W}_b$ (smoothly recruiting base motion). Production controllers typically reformulate this objective as a **QP** to enforce base velocity envelopes, joint limits, self-collision avoidance, and whole-robot tip-over margins as hard constraints.

### 3.3 Extrinsic Coordinate Chain and Time Alignment \{#extrinsic-chain}

Mobile manipulation must link localization, perception, and manipulation across a geometrically and temporally consistent coordinate chain:

```text
Logical calibration & perception closed-loop chain:
map → odom → base_link → camera → arm_base → end_effector
```

Following the homogeneous-transform notation used across this tutorial (subscript for source frame, superscript for target frame, consistent with [RUA Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety)), the global end-effector pose and the object pose relative to the arm base compose as:

$$
\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{odom}}^{\text{map}}\,\mathbf{T}_{\text{base}}^{\text{odom}}\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a),
\qquad
\mathbf{T}_{\text{obj}}^{\text{arm}} = \bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\bigr)^{-1}\mathbf{T}_{\text{cam}}^{\text{base}}\,\mathbf{T}_{\text{obj}}^{\text{cam}}
$$

> **TF Single-Parent Tree Topology Note**: In ROS 2 `tf2`, each frame can have only one parent, so the logical chain `map → odom → base_link → camera → arm_base → end_effector` represents the **error-propagation and joint-calibration order**. In an actual `tf2` tree, `base_link` typically parents both the head/chassis camera branch `base_link → camera` and the manipulator branch `base_link → arm_base → ... → end_effector` (plus `end_effector → wrist_camera` when an eye-in-hand camera is mounted).

Two core error-propagation disciplines:
1. **Extrinsic angular error grows linearly with distance**: As shown in [Cameras, LiDAR, IMU Extrinsics & Projection](/docs/foundations/perception/sensor-projection) (currently in Chinese), a constant yaw calibration error $\delta$ produces roughly $d\tan\delta$ lateral offset at range $d$, requiring joint calibration and verification across near, mid, and far ranges.
2. **Never ignore cross-rate timestamp skew**: While the base is moving, even a few tens of milliseconds of fixed latency between camera frames and odometry or joint encoders will "smear" the target in world coordinates (see [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese)). Every observation must preserve its acquisition timestamp `t_stamp` and query interpolated transforms via `tf2` at that exact time.

### 3.4 IRM Docking Tolerance, Tuck-Arm Transport, and Contact Force Control \{#irm-tuck-impedance}

1. **IRM docking tolerance and secondary visual servoing**: Use an offline-sampled **Inverse Reachability Map (IRM)** to invert candidate dock poses $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}})$ that clear table legs and Costmap obstacles while placing the target inside high-manipulability regions of the arm. Dock selection must reserve margin for localization residuals—as noted in the [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese), typical SLAM / AMCL deployments exhibit centimeter-scale drift (that chapter cites `3–8 cm` as an illustrative engineering caution; actual values depend on sensors, map quality, and site layout, not a universal benchmark). After braking at the dock pose, **never blind-grasp from global `map` coordinates**; switch to the local frame of the head or wrist camera for visual relocalization and fine servoing.
2. **Tuck arm (safe stow posture)**: After verifying grasp success (combining gripper width, motor current, and wrist-camera confirmation) and before restarting base navigation, fold the arm into a compact, low-CoM **tuck arm (safe stow posture)**. This both pulls the actual swept envelope back inside the Nav2 Costmap `footprint` to prevent clipping doorframes or shelves while turning, and shifts the payload CoM inside the base support polygon to reduce tip-over risk during acceleration and braking.
3. **Contact force control coupling (impedance / admittance control)**: Opening doors, pulling drawers, wiping, or peg insertion transmit environmental reaction forces directly through the arm into the base. As shown in [Controllers Ch. 6: Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) (currently in Chinese), pure rigid position control can generate severe impact forces under millimeter-level calibration offsets. Torque-controlled platforms should enable task-space impedance control $\mathbf{F} = \mathbf{K}_x(\mathbf{x}^* - \mathbf{x}) + \mathbf{D}_x(\dot{\mathbf{x}}^* - \dot{\mathbf{x}})$, mapping forces to joint torques via the whole-body Jacobian transpose $\boldsymbol{\tau}_{\text{wb}} = \mathbf{J}_{\text{wb}}^\top \mathbf{F}$ (with hard clamps on peak contact force and joint torque). Platforms exposing only velocity or position interfaces should apply **admittance control** (measured wrench → virtual mass-spring-damper → velocity/position offset) combined with slip monitoring and force thresholds from [Visuo-Tactile Sensing & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation).

## 4. Agentic Planning and RUA Long-Horizon Mobile Task Orchestration \{#agentic-orchestration}

Cross-room long-horizon instructions (e.g., "go to the kitchen counter to verify the cup's location, pick it up safely, and carry it back to the living-room desk") combine open-vocabulary semantic disambiguation, multi-stage state memory, occlusion/drift recovery, and irreversible physical contact. Cramming such tasks into a single end-to-end model or a naïve `LLM → subprocess` loop readily fails from latency jitter, stale cached frames, duplicate dispatches, or unverified self-certified completion. Aligning with [RUA Theory Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety) and [Edge Tri-Rate Asynchronous Deployment Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), this section presents an orchestration blueprint tailored to mobile manipulation.

### 4.1 RUA Long-Horizon Mobile Task Orchestration Architecture \{#rua-architecture}

```mermaid
flowchart TB
    subgraph PLAN["Low-Rate Semantic Planning Layer (Agent · ~0.2–1 Hz, async non-blocking)"]
        AGENT["LLM / VLM Task Planner: subgoal decomposition, semantic disambiguation & exception arbitration"]
        OFFLOAD["Deterministic 3D Perception Offload: pixel back-projection / Tag pose / IRM dock candidate generation"]
    end

    subgraph HARNESS["Deterministic Harness & Contract Execution Layer (Persistent Kernel + robotd isolation)"]
        QUEUE["Single-Writer FIFO Serial Queue: idempotency_key dedup + expected_state_version optimistic lock"]
        GATE["Hard Admission Gates: frame age (incl. None latch) · localization residual · workspace / footprint · side-effect tier"]
        RATE["Braking-Distance Speed Bound · Acceleration Ramp Clipping · Impedance / Torque Clamps"]
    end

    subgraph VERIFY["Independent Temporal Review Layer (Temporal Verifier)"]
        TV["Dual-View / Dual-Frame Sliding-Window Unprivileged ObservationSummary: monotonic seq · t_stamp · pose & grasp postconditions"]
    end

    subgraph EXEC["Low-Level Skills & High-Rate Execution Layer"]
        NAV["Nav2 Geometric Navigation / Local Obstacle Avoidance"]
        VLN["VLN Semantic Exploration (e.g., Quaddle SmolVLA)"]
        MANIP["Manipulation Skills: MoveIt 2 / ACT / VLA + Tuck Arm Carry"]
        CTRL["High-Rate Closed Loop: PD / Impedance / Admittance & Base-Arm Drivers"]
    end

    ESTOP["Bypass Unthrottled Latched E-Stop · Watchdog · Hardware STO"]
    LOG["Append-Only Audit Trace (JSONL: monotonic timestamps and rejection reasons)"]

    AGENT -->|"MCP tool call with idempotency_key and state_version lock"| QUEUE
    OFFLOAD -->|"Structured 3D poses and dock zones (no VLM mental extrinsic math)"| AGENT
    QUEUE --> GATE
    GATE -->|"Preconditions passed"| RATE
    RATE --> NAV
    RATE --> VLN
    RATE --> MANIP
    NAV --> CTRL
    VLN --> CTRL
    MANIP --> CTRL
    CTRL -->|"Immutable unprivileged state snapshot (seq, t_stamp, version)"| TV
    TV -->|"CONTINUE: advance state_version"| AGENT
    TV -->|"RETRY / RECOVER: bounded retry or retreat & relocalize"| QUEUE
    TV -->|"ABORT: honest incompletion claimed_done=false"| ESTOP
    ESTOP -.->|"Unconditionally bypasses throttling, dedup, and version lock"| CTRL
    GATE -.->|"Append audit entry"| LOG
    TV -.->|"Append verifier verdict"| LOG
```

Across timescales, this architecture aligns strictly with [Edge Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture): the low-rate Agent wakes only on task start or open exceptions (`event`-driven); mid-rate VLA/VLN action chunks decouple from low-level loops via asynchronous inference (such as [RTC](/docs/foundations/vla/rtc_realtime_execution) (currently in Chinese) and lock-free triple-buffered SPSC slots); and high-rate PD / impedance / speed-bound guardrails run inside an isolated deterministic process or MCU. For concrete CPU-runnable execution-shell prototypes, inspect the [Quaddle Embodied Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) and the [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox).

### 4.2 Long-Horizon Mobile Manipulation Failure Recovery Matrix \{#recovery-matrix}

| Fault Category | Typical Trigger Condition | Gate & Side-Effect Rule | `Temporal Verifier` Verdict | Deterministic Recovery Strategy & Bound | Site Reference |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Stale / Missing Frame Timestamp** | `t - t_stamp > max_frame_age_s`, or `t_stamp` is `None` / future-dated | Fail-closed rejection; forbid feeding stale frames to VLA or as arrival evidence | `RETRY` | Unthrottled `stop`, back off, re-acquire, and verify monotonic `seq`; escalate to `ABORT` past `max_retries` | [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Localization Residual Excess / Drift** | Odometry vs. loop-closure/Tag error exceeds residual cap (e.g., `0.045 m` in Quaddle source) | Block continued travel and blind grasping to prevent table impact or false arrival | `RECOVER` | Stop immediately, flush stale buffers, wait for relocalization/loop closure; escalate to `ABORT` on timeout/budget exhaustion | [RUA §5](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) · [Odometry & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) |
| **Unreachable Dock / Occluded Target** | No collision-free intersection between IRM projection and Costmap, or local vision misses target | Forbid forcing paths through obstacles or blind-grasping stale global coordinates | `RECOVER` | Switch candidate IRM dock sector, trigger Nav2 replanning, or re-enter VLN active view-search; escalate to `ABORT` once budget expires | [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) |
| **Empty Grasp / In-Transit Slip** | Gripper closes, but aperture, motor current, or dual-frame wrist checks fail grasp postconditions | Forbid reporting grasp success; block entering transport phase empty-handed | `RECOVER` | Open gripper and retreat safely, re-acquire target via local visual servoing, and retry grasp (bounded by `recover_max`) | [MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) · [Visuo-Tactile & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) |
| **Irreversible Contact Timeout** | RPC timeout on `irreversible_contact` skill (`grasp` / `place` / push-pull) | **Never blindly retry**; trigger immediate `safe_stop` and latch `UNKNOWN_STATE` | `RECOVER` (read-only probe first) | Block all mutating tools; allow only read-only `resolve_unknown_state` re-observation before deciding to lift, place, or abort | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Duplicate Dispatch / Stale Plan** | Network retry hits an existing `idempotency_key`, or `state_version` has advanced | Single-writer queue replays recorded receipt on idempotency hit; rejects version mismatch as `STALE_PLAN` | `CONTINUE` (idempotent replay) or replan | Prevents executing `push` / micro-steps twice and blocks stale pre-estop or pre-takeover commands | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| **Blocked Corridor / No Validated Bypass** | Map/sensors report corridor blocked with no verified collision-free detour (`NO_VALIDATED_BYPASS`) | Forbid unverified blind probing or colliding traversal | `ABORT` | Stop safely with zero collision, report honest `claimed_done=false` and blocker root cause for upper-level or human intervention | [Quaddle Ch. 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **Planner Timeout / Hallucinated Action** | LLM/VLM network timeout (`model_error`) or output outside `allowed_actions` whitelist | Forbid blind retries on planner calls (cf. `max_retries=0` in `PlannerBackend`) | `ABORT` | Degrade to `safe_stop`, log raw input/output to Trace, and never execute unregistered actions | [Quaddle Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **Workspace Breach / Velocity Spike / Fall / E-Stop** | Soft/hard workspace violation, braking-energy limit breach, tip-over, or Watchdog heartbeat timeout | Safety bypass primitives **unconditionally bypass throttling, dedup, and version locks** | `ABORT` | Latch `estop_latched` and halt; clearing requires explicit `operator_ack`, and high-power hardware must include physical E-Stop/STO | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese) |

## 5. Theoretical Prerequisites and Cross-Module Connections \{#prerequisites}

| Knowledge Area | Core Problems Solved in Mobile Manipulation | Recommended Theory Prerequisites | Paired Practice Entries |
| :--- | :--- | :--- | :--- |
| **Perception Calibration & Time Sync** | Eliminating base–camera–arm extrinsic bias, range-amplified angular error, and cross-rate timestamp skew | [Perception Overview](/docs/foundations/perception/placeholder) · [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) (currently in Chinese) · [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) · [Extrinsics & Projection](/docs/foundations/perception/sensor-projection) (currently in Chinese) · [Online Calibration & Fault Diagnosis](/docs/foundations/perception/online-calibration-diagnosis) (currently in Chinese) | [Mapping & Autonomous Navigation Lab](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (currently in Chinese) |
| **ROS 2, `tf2` & MoveIt 2** | Maintaining a single-parent `tf2` tree, URDF/SRDF modeling, kinematic transforms, and collision-free arm planning | [ROS 2 Overview](/docs/foundations/robotics-and-ros2/intro) · [Kinematic Transforms](/docs/foundations/robotics-and-ros2/kinematics_transform) (currently in Chinese) · [tf2 Coordinate Transforms](/docs/foundations/robotics-and-ros2/tf2) (currently in Chinese) · [MoveIt 2 Basics](/docs/foundations/robotics-and-ros2/moveit2_basics) (currently in Chinese) | [MoveIt 2 Planning Project](/docs/foundations/robotics-and-ros2/moveit2_project) (currently in Chinese) |
| **Control, MPC & Impedance Force Control** | Constrained receding-horizon trajectory tracking and compliant contact force control for doors, wiping, or insertion | [Controllers Overview](/docs/foundations/controllers/intro) · [MPC Principles](/docs/foundations/controllers/mpc) (currently in Chinese) · [Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) (currently in Chinese) · [Visuo-Tactile Sensing & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) | [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) |
| **VLM, VLA & Tri-Rate Edge Deployment** | Combining open-vocabulary grounding, action chunking, asynchronous inference, and edge tri-rate isolation / fieldbuses | [VLM Introduction](/docs/foundations/vlm/intro) · [VLA Introduction](/docs/foundations/vla/vla-intro) · [RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution) (currently in Chinese) · [Edge Deployment & Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese) | [ACT Bimanual Manipulation](/docs/practices/vla/act) (currently in Chinese) · [π₀.₅ + RECAP](/docs/practices/vla/recap) (currently in Chinese) · [Embodied Data Flywheel & Benchmark Landscape](/docs/practices/robot-arm/imitation-learning/placeholder) |
| **RUA & Sandbox Labs** | Implementing low-rate semantic planning + deterministic Harness gates + independent verification and replayable recovery | [RUA Overview](/docs/foundations/agentic-robotics/intro) · [From VLA to RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [Runtime, MCP Contracts & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building & Evolving Agents](/docs/foundations/agentic-robotics/building-and-evolving-agents) | [Quaddle Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Cross-Embodiment Extensions & Staged Acceptance** | Adopting hierarchical humanoid WBC, system identification, and four-stage hardware bring-up gates | [Quaddle System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | [Unitree G1 Whole-Body Control Extensions](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) · [SO-101 Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese) |

## 6. Recommended Learning Path and Verification Boundaries \{#learning-path}

1. **Build the engineering and perception foundation first**: Master [tf2 Coordinate Transforms](/docs/foundations/robotics-and-ros2/tf2) (currently in Chinese), [Extrinsics & Projection](/docs/foundations/perception/sensor-projection) (currently in Chinese), [Odometry & Timestamp Alignment](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese), and [Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) (currently in Chinese) to see how extrinsic error, clock skew, and rigid contact directly determine mobile manipulation success or failure.
2. **Validate reproducible single-stage loops**: Under the **10 GB VRAM baseline**, work through the [Petoi Quaddle VLA Module](/docs/practices/quadruped/quaddle-mujoco/vla-data) (paired with [Chapter 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) and [Chapter 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)) to exercise vision-language navigation and task decomposition; pair this with [ACT](/docs/practices/vla/act) (currently in Chinese) or the [SO-101 Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese) to establish tabletop grasping.
3. **Add the deterministic shell and fault recovery**: Run the zero-GPU [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) and [Quaddle Fault Injection](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) to observe stale-frame rejection, localization-drift relocalization, `UNKNOWN_STATE` isolation, idempotent replay, and unthrottled E-Stop behavior firsthand.
4. **Assemble and scale mobile manipulation progressively**: Study [Mapping & Autonomous Navigation Lab](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (currently in Chinese) → [Vision-Language Navigation (VLN) Lab](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) (currently in Chinese) → [Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) in sequence. Stabilize "decoupled sequential execution + IRM docking + local visual servoing + tuck arm (safe stow posture)" first, then evolve smoothly toward Whole-Body IK/MPC or hierarchical whole-body RL/VLA for strongly coupled tasks such as door opening, pulling, or pick-and-place while moving.

### Verification Boundary Statement \{#verification-boundary}

:::note[Evidence Scope and Verification Boundaries]
- This page is an **architectural overview and learning roadmap** for mobile manipulation and contains no new full-robot mobile manipulation simulation benchmarks or physical hardware test data; it **reports no unverified success rates, end-to-end inference latencies, frame throughput, or real-robot benchmark scores**.
- Specific engineering assumptions and parameters cited here trace strictly to verified documentation in this repository: the **10 GB VRAM** reproduction baseline in the [Petoi Quaddle VLA Module](/docs/practices/quadruped/quaddle-mujoco/vla-data) (and [Chapter 7](/docs/practices/quadruped/quaddle-mujoco/vla-training)), the `mission_runner.py` gate thresholds in [Quaddle Chapter 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (`0.25 s` frame age, `0.045 m` localization residual), the CPU-only kinematic contract/guardrail validation scope of the [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox), and the `3–8 cm` localization drift note in the [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (currently in Chinese) cited as a common engineering caution rather than a cross-platform benchmark.
- Before powering on and deploying closed-loop hardware, perform system identification on your target base and arm for kinematic/dynamic parameters, extrinsic calibration error, braking distance, link latency, and torque/contact-force limits, and wire an independent physical E-Stop / STO circuit (see [Quaddle System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) for the staged methodology).
:::
