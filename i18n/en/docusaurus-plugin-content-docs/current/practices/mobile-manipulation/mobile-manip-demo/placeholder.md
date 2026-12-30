---
title: "Mobile Base + Robot Arm Coordinated Manipulation Lab"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "End-to-end mobile manipulation engineering guide: decoupled sequential vs. whole-body optimization vs. learned policy paradigms, Inverse Reachability Map (IRM) and Yoshikawa manipulability dock planning, AX=XB hand-eye calibration and IBVS/PBVS/2.5D visual servoing, base-arm null-space and QP coordination, and a fail-closed RUA exception-recovery state machine with unthrottled E-stop."
---

# Mobile Base + Robot Arm Coordinated Manipulation Lab

Mounting a robot arm onto a mobile base (or a quadruped/humanoid torso) goes far beyond "concatenating a navigation script and a grasping script in sequence." Base localization drift amplifies along the extrinsic chain into end-effector grasp offsets; a poor docking pose causes the arm to collide with table edges or fall into singular configurations; frame-age and timestamp skew during motion "smears" the target in world coordinates; and once an irreversible physical contact skill such as grasping times out, blind retries can knock an already-gripped object loose.

Building directly on the unified architecture and notation in the [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder) (**subscript for source frame, superscript for target frame** in homogeneous transforms), this guide presents a practical engineering blueprint across "**control paradigm trade-offs → IRM dock planning → hand-eye calibration & visual servoing → null-space / QP whole-body coordination → RUA state machine & failure recovery → failure troubleshooting & verification boundaries**."

## 1. Control Paradigm Trade-Offs and Staged Progression \{#control-paradigms}

The central architectural trade-off in mobile manipulation is **when** base degrees of freedom (DoFs) couple with arm DoFs, and **which layer** enforces hard safety constraints:

| Control Paradigm | Coupling & Decision Structure | Core Strengths | Key Limitations & Engineering Cost | Representative Works | Typical Use Cases |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Decoupled Sequential (Navigate → Dock → Manipulate)** | Split strictly in time: Nav2/VLN navigates to the candidate region and brakes the base → local visual fine-localization → invoke MoveIt 2 or a manipulation policy to grasp | Engineering robustness, clean fault-domain isolation, direct reuse of mature navigation and tabletop grasping stacks | Discontinuous motion; prone to stalling on doors, drawers, cart pushing, or long-table dragging that require sustained coordination while moving | Classic service-robot and industrial mobile-pick pipelines | First mobile manipulation closed-loop baseline, fixed-station pick-and-place, rapid lab integration |
| **Whole-Body Reactive Optimization (Whole-Body IK / QP / MPC)** | Unifies base velocities and arm joint velocities/torques into a single Jacobian and quadratic program (QP) or receding-horizon MPC with explicit limit, collision, and stability constraints | Dynamically recruits the base to expand arm reachability, stay away from singularities, and coordinate velocities smoothly; constraints remain explicitly auditable and tunable | Relies on accurate kinematic/dynamic models and extrinsic calibration; higher online distance-field, QP solve, and weight-tuning overhead | **NEO** (Haviland et al., 2022) | Articulated door/drawer manipulation, reaching around obstacles in narrow aisles, pick/drag while moving |
| **Joint / Modular Learned Policies (Mobile ALOHA / OK-Robot / Hierarchical VLA + WBC)** | End-to-end imitation learning jointly outputs base and bimanual actions; or modular composition stitches open-vocabulary detection, navigation, and grasp primitives; or a low-rate VLA outputs high-level intent above a high-rate WBC | End-to-end policies learn complex whole-body coordination from teleoperation; modular composition enables zero-shot assembly without retraining; hierarchical splits balance semantic generalization with high-rate balance | End-to-end routes carry high data and safety-envelope verification costs; modular pipelines still suffer from per-module error accumulation; high-DoF platforms depend heavily on low-level controller boundaries | **Mobile ALOHA** (Fu et al., 2024) · **OK-Robot** (Liu et al., 2024) · **GR00T WBC / SONIC** (see [Unitree G1 Extensions](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese)) | Long-horizon bimanual domestic tasks, open-vocabulary zero-shot indoor pick-and-place, legged/humanoid whole-body mobile manipulation |

> **Verification Note on Representative Approaches**: **NEO** (Haviland, Sünderhauf & Corke, *IEEE RA-L* 2022) treats the mobile base and manipulator as a unified kinematic chain, solving a reactive velocity QP that continuously balances end-effector tracking, joint limits, manipulability, and obstacle avoidance without stop-and-replan pauses. **Mobile ALOHA** (Fu, Zhao & Finn, CoRL 2024) collects bimanual mobile demonstrations via low-cost whole-body teleoperation and co-trains imitation policies with static tabletop data. **OK-Robot** (Liu et al., RSS 2024) takes a "systems-first" route with zero task-specific end-to-end retraining, composing pretrained open-knowledge VLMs, semantic voxel memory, and navigation/grasping primitives for open-vocabulary pick-and-place in unseen homes.

**Staged Engineering Rollout**:

1. **Stage 1 (Close the loop and safety boundaries first)**: Land **decoupled sequential execution + IRM dock planning + local visual servoing** first so your extrinsic chain, timestamp verification, tuck-arm transport, and exception-recovery state machine form a repeatable, diagnosable baseline.
2. **Stage 2 (Introduce whole-body optimization selectively for strongly coupled subtasks)**: Enable Whole-Body IK / QP / MPC only on subtasks where "halting the base leaves no solution" (such as opening doors, pulling drawers, or reaching into tight bays), keeping long transit under Nav2.
3. **Stage 3 (Add learned policies while keeping deterministic high-rate guardrails)**: Once data collection and safety wrappers are verified, introduce joint imitation policies or a "**high-level low-rate VLA + low-level high-rate WBC**" hierarchy (see [Edge Deployment & Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)), never allowing a low-rate foundation model to bypass speed bounds, collision checks, or E-stop arbitration.

## 2. Dock Pose Planning and Inverse Reachability Map (IRM) \{#base-placement}

"The robot navigated to the front of the table, yet the arm falls a few centimeters short—or the elbow clips a table leg as soon as it extends" is one of the most common mobile manipulation pitfalls. Rather than hardcoding fixed docking offsets, systematically invert the base dock region along the pipeline "**Forward Reachability / Capability Map → Inverse Reachability Map (IRM) → Planar Costmap Intersection**":

- **Forward Reachability / Capability Map**: Zacharias, Borst & Hirzinger (IROS 2007) discretize the manipulator's 3D workspace into a voxel grid, sample multiple end-effector approach orientations on a sphere at each voxel, solve inverse kinematics (IK), and characterize where and in which orientations the arm is most dexterous using directional reachability coverage and kinematic quality scores.
- **Inverse Reachability Map (IRM)**: Vahrenkamp, Asfour & Dillmann (ICRA 2013) apply rigid-body transform inversion to flip the query from "given a base pose, where can the arm grasp?" to "given a target grasp pose, where should the base park?", forming a 6-DoF / planar distribution that can be precomputed offline and queried rapidly online.
- **Open-Source Reference Implementation (Reuleaux)**: Makhal & Goins (IEEE IRC 2018) released the open-source **Reuleaux** package in ROS, supporting offline generation of reachability maps, capability maps, and multi-target union maps alongside fast inverse queries for candidate base placement poses.

To separate configurations that "barely reach at full extension (near singularity)" from those in a "high-dexterity comfortable workspace" during voxel sampling, **Yoshikawa's manipulability index** (Yoshikawa, *IJRR* 1985) is widely used to quantify the local velocity transmission capability of joint configuration $\mathbf{q}_a$:

$$
\begin{equation}\label{eq:mm-manipulability}
w(\mathbf{q}_a)
= \sqrt{\det\!\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)^\top\bigr)}
= \prod_{i=1}^{r} \sigma_i\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\bigr)
\end{equation}
$$

The symbols and engineering boundaries in Equation $\eqref{eq:mm-manipulability}$ are defined below:

| Symbol | Dimension / Units | Physical Meaning & Boundary Notes |
| :--- | :--- | :--- |
| $w(\mathbf{q}_a)$ | Non-negative scalar | Yoshikawa manipulability index, geometrically proportional to the volume of the 6D end-effector manipulability ellipsoid; larger away from singularities and vanishes ($0$) at singularities |
| $\mathbf{q}_a$ | $\mathbb{R}^{n_a}$ (`rad` or `m`) | Arm joint configuration vector (must satisfy joint upper/lower bounds and be self-collision-free) |
| ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathbb{R}^{r \times n_a}$ | Basic manipulator Jacobian expressed in `arm_base` ($r = 6$ for 6-DoF pose tasks, assuming redundant or full-rank $n_a \ge r$) |
| $\sigma_i(\cdot)$ | Non-negative real | The $i$-th singular value of ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ ($r$ total); near a singularity, the smallest singular value satisfies $\sigma_r \to 0$ |

> **Scaling & Dimensionality Caution**: Mixing linear velocity rows (`m/s`) and angular velocity rows (`rad/s`) makes $w(\mathbf{q}_a)$ sensitive to the chosen reference length scale, so raw values should not be compared across arms of different lengths. In practice, evaluate translational and rotational sub-blocks separately or normalize by a characteristic length, and combine this score with "spherical orientation IK pass rate" to filter boundary voxels reachable from only one narrow approach angle.

Once valid, high-manipulability reachable end-effector poses $\mathbf{T}_{ee}^{\text{arm}}$ in `arm_base` are cached offline, suppose perception supplies the estimated target object pose $\mathbf{T}_{\text{obj}}^{\text{map}}$ in the global map frame and grasp planning specifies the desired object-relative grasp pose $\mathbf{T}_{\text{grasp}}^{\text{obj}}$ (so the desired world end-effector pose is $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}$). Following this tutorial's "subscript for source frame, superscript for target frame" convention, the **IRM dock-pose inversion equation** is:

$$
\begin{equation}\label{eq:mm-irm-transform}
\mathbf{T}_{\text{base}}^{\text{map}}
= \mathbf{T}_{ee}^{\text{map}}\,\bigl(\mathbf{T}_{ee}^{\text{base}}\bigr)^{-1}
= \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}\,\bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}\bigr)^{-1}
\end{equation}
$$

The symbols in Equation $\eqref{eq:mm-irm-transform}$ (all $\mathrm{SE}(3)$ rigid-body homogeneous transforms, translation in `m`) are:

| Symbol | Source → Target Frame | Physical Meaning |
| :--- | :--- | :--- |
| $\mathbf{T}_{\text{base}}^{\text{map}}$ | `base_link` → `map` | Inverted candidate base dock pose (subsequently projected onto $\mathrm{SE}(2)$ under planar ground constraints) |
| $\mathbf{T}_{ee}^{\text{map}}$ | `end_effector` → `map` | Desired target pose of the end effector in the global map frame during grasping |
| $\mathbf{T}_{ee}^{\text{base}}$ | `end_effector` → `base_link` | End-effector pose relative to the mobile base, composed from forward reachability samples and fixed mounting extrinsics: $\mathbf{T}_{ee}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}$ |
| $\mathbf{T}_{\text{obj}}^{\text{map}}$ | `object` → `map` | Perceived target object pose in the global map frame |
| $\mathbf{T}_{\text{grasp}}^{\text{obj}}$ | `grasp` → `object` | Desired grasp pose in the object local frame (including gripper approach axis and orientation) |
| $\mathbf{T}_{\text{arm}}^{\text{base}}$ | `arm_base` → `base_link` | Fixed mechanical mounting extrinsic of the arm base relative to the mobile base origin |
| $\mathbf{T}_{ee}^{\text{arm}}$ | `end_effector` → `arm_base` | Offline reachability-map sample that passes IK, is self-collision-free, and exceeds the manipulability threshold (Eq. $\eqref{eq:mm-manipulability}$) |

**Four-Step Engineering Pipeline from Offline IRM to Online Docking**:

1. **Offline map generation and compression**: Precompute valid reachable samples for each specific "base + arm" pairing, prune poses near joint limits or with low manipulability, and store discretized $\mathbf{T}_{ee}^{\text{base}}$ samples alongside aggregated quality weights (directional IK pass rate and normalized manipulability).
2. **Inversion and ground-manifold filtering**: Evaluate Equation $\eqref{eq:mm-irm-transform}$ online, retain only samples whose base height satisfies $|z_{\text{base}}^{\text{map}} - z_{\text{floor}}| \le \varepsilon_z$ with near-level roll and pitch, and extract planar dock candidates $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}}) \in \mathrm{SE}(2)$.
3. **Costmap intersection and safety margin**: Intersect candidates with the Nav2 Costmap to discard poses where the inflated robot `footprint` clips table legs or shelves, then rank survivors by path cost, clearance from workspace edges, and local reachability density—**never choose a dock pose right on the reachability boundary**, as margin is required for base localization drift.
4. **Switch to local visual relocalization after braking**: Consistent with the [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder#verification-boundary), typical SLAM / AMCL deployments exhibit **`3–8 cm`** scale docking drift (this range is cited purely as an illustrative engineering caution, not a universal cross-platform benchmark; real errors depend on sensors, map quality, and site layout). Once the base stops, **never blind-grasp from global `map` coordinates**—immediately switch to onboard head or wrist cameras for secondary visual confirmation and local servoing.

## 3. Hand-Eye Calibration and IBVS/PBVS Visual Servoing \{#visual-servoing}

Absorbing the final few centimeters of error after docking relies entirely on accurate **hand-eye extrinsic calibration** and a **local visual servoing loop**.

### 3.1 Logical Calibration Chain vs. ROS 2 `tf2` Single-Parent Tree and `AX = XB` Calibration \{#hand-eye-calibration}

Mobile manipulation platforms commonly carry two complementary camera topologies:

| Topology | Mounting Relationship | Typical FOV & Occlusion Profile | Primary Error Sensitivities | Typical Role in Mobile Manipulation |
| :--- | :--- | :--- | :--- | :--- |
| **Eye-in-Hand** | Camera rigidly attached to the wrist / flange (`end_effector → wrist_camera`) | Moves with the arm; spatial resolution rises on approach, though fingers may self-occlude or close range may defocus | Arm joint zero offsets, link compliance, and hand-eye extrinsic $\mathbf{T}_{\text{cam}}^{ee}$ | Final few centimeters of close-range servoing, tight insertion, and post-grasp wrist verification |
| **Eye-to-Hand** | Camera mounted on the chassis mast / head pan-tilt (`base_link → head_camera`) | Stable global view showing both target and gripper simultaneously, though the arm may occlude the target near contact | Mast flex, pan-tilt backlash, base-to-camera extrinsic $\mathbf{T}_{\text{cam}}^{\text{base}}$, and range-amplified angle error $d\tan\delta$ | Global target confirmation, tabletop scene mapping, IRM dock generation, and coarse approach monitoring |

> **Logical Calibration Chain vs. ROS 2 `tf2` Single-Parent Tree**: As clarified in [Mobile Manipulation Overview §3.3](/docs/practices/mobile-manipulation/placeholder#extrinsic-chain), `map → odom → base_link → camera → arm_base → end_effector` describes the **logical error-propagation and calibration order**. Because ROS 2 `tf2` allows only one parent per frame, an actual `tf2` tree attaches both the head camera branch (`base_link → head_camera`) and the arm branch (`base_link → arm_base → ... → end_effector`) under `base_link`, with any wrist camera mounted at `end_effector → wrist_camera`.

To solve for the unknown rigid transform $X$ between the camera and flange/base, the classic formulation casts pairs of motion measurements into the **$AX = XB$** matrix equation (Tsai & Lenz, *IEEE TRA* 1989). Strictly preserving "subscript for source frame, superscript for target frame," let $\mathbf{T}_{\text{board}}^{\text{cam}}$ be the calibration board pose observed in the camera frame and $\mathbf{T}_{ee}^{\text{arm}}$ be the end-effector pose relative to the arm base from forward kinematics. For any two excitation poses $i, j$:

- **Eye-in-Hand** (unknown $X = \mathbf{T}_{\text{cam}}^{ee}$, calibration board stationary in the scene):
  $$
  \underbrace{\bigl(\mathbf{T}_{ee,j}^{\text{arm}}\bigr)^{-1}\mathbf{T}_{ee,i}^{\text{arm}}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$
- **Eye-to-Hand** (unknown $X = \mathbf{T}_{\text{cam}}^{\text{arm}}$, calibration board rigidly held by the end effector, then mapped to the base via $\mathbf{T}_{\text{cam}}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\mathbf{T}_{\text{cam}}^{\text{arm}}$):
  $$
  \underbrace{\mathbf{T}_{ee,j}^{\text{arm}}\bigl(\mathbf{T}_{ee,i}^{\text{arm}}\bigr)^{-1}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$

**Tsai & Lenz (1989) Two-Stage Decoupled Solver**:

1. **Solve rotation $\mathbf{R}_X$ first**: Using the similarity relation $\mathbf{R}_{A,ij}\mathbf{R}_X = \mathbf{R}_X\mathbf{R}_{B,ij}$, solve linearly for rotation via modified Rodrigues parameters (geometrically aligning the motion rotation axes).
2. **Solve translation $\mathbf{t}_X$ second**: Substitute $\mathbf{R}_X$ into $(\mathbf{R}_{A,ij} - \mathbf{I}_3)\mathbf{t}_X = \mathbf{R}_X\mathbf{t}_{B,ij} - \mathbf{t}_{A,ij}$ and solve via linear least squares.

**Four Mandatory On-Site Calibration Checks**:
- **Sufficient non-parallel axis excitation**: Include at least two motion pairs with non-parallel rotation axes (in practice, span large pitch, roll, yaw, and depth variations); otherwise the linear system is rank-deficient and $\mathbf{t}_X$ diverges along the unexcited direction.
- **Rotation-angle consistency self-check**: Similarity transforms preserve rotation angle, so every pose pair must satisfy $\theta(A_{ij}) \approx \theta(B_{ij})$. Systematic discrepancies indicate inverted `tf2` transform directions, joint zero offsets, or board corner misdetections.
- **Multi-distance angular-error check**: As analyzed in [Cameras, LiDAR & IMU Extrinsics & Projection](/docs/foundations/perception/sensor-projection), a fixed angular bias $\delta$ causes roughly $d\tan\delta$ lateral offset at range $d$. Always verify reprojection residuals across near, mid, and far distances and varied tilt angles.
- **Timestamp alignment check**: Never mix unsynchronized images and joint angles while the base or arm is moving (see [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) and [Online Calibration & Fault Diagnosis](/docs/foundations/perception/online-calibration-diagnosis)); settle briefly before capturing calibration frames and preserve the original `t_stamp`.

### 3.2 Visual Servoing Control Law and IBVS / PBVS / 2.5D Comparison \{#ibvs-pbvs-comparison}

Let $\mathbf{s}(\mathbf{m}(t), \mathbf{a}) \in \mathbb{R}^{k}$ be the current visual feature vector extracted from images or 3D poses, and $\mathbf{s}^*$ be the desired target feature. For a static target, feature velocity relates to the camera 6D spatial twist $\mathbf{v}_c = [v_{cx}, v_{cy}, v_{cz}, \omega_{cx}, \omega_{cy}, \omega_{cz}]^\top \in \mathbb{R}^6$ via $\dot{\mathbf{s}} = \mathbf{L}_s \mathbf{v}_c$. Following the standard proportional exponential decay design ($\dot{\mathbf{e}} = -\lambda_{\text{vs}}\mathbf{e}$) of Chaumette & Hutchinson (*IEEE RAM* 2006, 2007), the classic **visual servoing velocity control law** is:

$$
\begin{equation}\label{eq:mm-visual-servo}
\mathbf{e}(t) = \mathbf{s}\bigl(\mathbf{m}(t),\, \mathbf{a}\bigr) - \mathbf{s}^*,
\qquad
\mathbf{v}_c = -\lambda_{\text{vs}}\,\widehat{\mathbf{L}}_s^{+}\,\mathbf{e}(t)
\end{equation}
$$

The symbols and engineering options in Equation $\eqref{eq:mm-visual-servo}$ are defined below:

| Symbol | Dimension / Units | Physical Meaning & Implementation Notes |
| :--- | :--- | :--- |
| $\mathbf{e}(t)$ | $\mathbb{R}^k$ | Visual feature error vector (converges to $\mathbf{0}$ upon target alignment) |
| $\mathbf{s}(\mathbf{m}(t), \mathbf{a})$ | $\mathbb{R}^k$ | Current visual features (such as normalized image point coordinates, image moments, or PBVS pose parameters), computed from raw image measurements $\mathbf{m}(t)$ and camera intrinsics/calibration parameters $\mathbf{a}$ |
| $\mathbf{s}^*$ | $\mathbb{R}^k$ | Desired grasp or pre-grasp reference features (typically recorded at a taught pose or projected from the planned grasp pose) |
| $\mathbf{v}_c$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | Desired camera linear and angular velocity twist expressed in the **camera frame**; in Eye-in-Hand setups, mapped via the camera Jacobian into end-effector or whole-body velocity commands |
| $\lambda_{\text{vs}}$ | Positive scalar (`s⁻¹`) | Convergence gain governing exponential decay rate; excessive gain induces latency oscillation or pushes features out of FOV, so adaptive gain scheduling and velocity clamping are standard |
| $\mathbf{L}_s,\; \widehat{\mathbf{L}}_s^{+}$ | $\mathbb{R}^{k \times 6},\; \mathbb{R}^{6 \times k}$ | Interaction matrix (image Jacobian) and the Moore-Penrose pseudoinverse of its estimate; common approximations use current depth $\widehat{\mathbf{L}}_s = \mathbf{L}_s$, desired depth $\mathbf{L}_{s^*}$, or their symmetric average $\frac{1}{2}(\mathbf{L}_s + \mathbf{L}_{s^*})$ |

> **Moving Targets**: Equation $\eqref{eq:mm-visual-servo}$ assumes a stationary target ($\partial \mathbf{e}/\partial t = \mathbf{0}$). When tracking a moving target during mobile manipulation, add a feedforward compensation term $-\widehat{\mathbf{L}}_s^{+}\,\frac{\partial \mathbf{e}}{\partial t}$ to suppress steady-state tracking lag.

The trade-offs among the three classical visual servoing schemes are summarized below (2.5D hybrid servoing from Malis, Chaumette & Boudet, *IEEE TRA* 1999):

| Servoing Scheme | Error Feature Space $\mathbf{s}$ | 3D Model / Depth Requirement | 3D Camera Trajectory & FOV Retention | Calibration Sensitivity & Convergence Pitfalls | Recommended Role in Mobile Manipulation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **IBVS (Image-Based)** | 2D image features (e.g., normalized pixel coordinates, region moments) | No full 3D CAD needed, though $\mathbf{L}_s$ depends on feature depth $Z$ (approximations or depth maps work) | Nearly straight paths in image space, but large rotations around the optical axis can cause severe 3D camera retreat ("Chaumette retreat") | **Robust** to static camera intrinsic and hand-eye extrinsic errors; vulnerable to **interaction-matrix singularities and local minima** | **Final close-range fine alignment** after docking (e.g., centering on a bottle neck, fiducial tag, or socket edge) |
| **PBVS (Position-Based)** | 3D pose error between camera and target (translation $\mathbf{t}$ + axis-angle $\theta\mathbf{u}$) | Requires a known 3D object model or reliable RGB-D / Tag pose estimation | Approximately straight-line trajectories in 3D Cartesian space; physically intuitive | Rotations can easily **swing the target out of the camera FOV**; more sensitive to intrinsic, extrinsic, and depth noise | **Mid-range pre-grasp approach** when FOV margin is ample, or coarse pose alignment with a head camera |
| **2.5D Hybrid Visual Servoing** | Partial image features (e.g., single-point coordinates + $\log(Z/Z^*)$) plus rotation $\theta\mathbf{u}$ from homography decomposition | No full 3D CAD needed; requires homography decomposition or a reference plane approximation (depends on depth ratios rather than absolute scale) | Decouples rotation from translation, balancing stable 3D trajectories with keeping features inside the FOV | Bridges PBVS model dependence and IBVS local minima; sensitive to feature noise and homography degeneracy (e.g., when coplanarity fails) | **Pre-alignment transition under large initial pose offsets**, handing off smoothly to final contact or IBVS fine trim |

## 4. Base-Arm Null-Space Whole-Body Coordination \{#whole-body-nullspace}

When a task requires simultaneous, smooth motion of both the mobile base and the robot arm (such as opening a door, pulling a drawer, wiping across a wide table, or reaching while approaching), we build directly on the whole-body differential kinematics already defined in [Mobile Manipulation Overview §3.2](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) (Equation `eq:mm-diff-kinematics` there): $\dot{\mathbf{x}}_{ee} = \mathbf{J}_{\text{wb}}(\mathbf{q})\boldsymbol{\xi} = [\mathbf{J}_b(\mathbf{q})\;\; \mathbf{J}_a(\mathbf{q})]\,[\boldsymbol{\nu}_b^\top\;\; \dot{\mathbf{q}}_a^\top]^\top$, where $\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\mathbf{S}(\mathbf{q}_b)$ intrinsically embeds omnidirectional or nonholonomic differential-drive base constraints. Rather than repeating the base geometry matrices, this section focuses on **how redundant degrees of freedom are allocated**.

### 4.1 Weighted Damped Least Squares and Null-Space Projection \{#nullspace-projection}

Because typical mobile manipulators have $m_b + n_a > 6$, surplus DoFs can pursue secondary objectives without compromising the primary end-effector motion. Combining weighted damped least squares (singularity-robust inverse, Nakamura & Hanafusa, *ASME JDSMC* 1986) with null-space projection (Liégeois, *IEEE TSMC* 1977) yields the **whole-body null-space coordination law**:

$$
\begin{equation}\label{eq:mm-nullspace}
\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\,\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_{m_b + n_a} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\mathbf{J}_{\text{wb}}\bigr)\,\boldsymbol{\xi}_0
\end{equation}
$$

The symbols in Equation $\eqref{eq:mm-nullspace}$ are defined below:

| Symbol | Dimension / Units | Physical Meaning & Tuning Intuition |
| :--- | :--- | :--- |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | Whole-body independent actuation velocity vector (body-frame base velocity $\boldsymbol{\nu}_b$ and arm joint velocities $\dot{\mathbf{q}}_a$) |
| $\dot{\mathbf{x}}_{ee}^{\text{des}}$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | Primary task desired end-effector twist (e.g., transformed from the visual servoing law Eq. $\eqref{eq:mm-visual-servo}$ or trajectory tracking) |
| $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ | $\mathbb{R}^{(m_b + n_a) \times (m_b + n_a)}$ | Positive-definite diagonal weight matrix: increasing base weight $\mathbf{W}_b$ favors the agile arm; smoothly lowering $\mathbf{W}_b$ near arm limits or singularities recruits base motion |
| $\lambda > 0$ | Scalar | Damping factor (Levenberg-Marquardt term); suppresses velocity blow-up near singularities at the cost of small tracking errors |
| $\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}$ | $\mathbb{R}^{(m_b + n_a) \times 6}$ | Weighted damped right pseudoinverse of the whole-body Jacobian |
| $\boldsymbol{\xi}_0$ | $\mathbb{R}^{m_b + n_a}$ | Secondary-task reference velocity (typically potential-function gradient ascent $\boldsymbol{\xi}_0 = k_0\,\mathbf{S}_{\text{red}}^\top\nabla_{\mathbf{q}} H(\mathbf{q})$, where $k_0 > 0$ and $\mathbf{S}_{\text{red}} = \operatorname{diag}(\mathbf{S}(\mathbf{q}_b),\, \mathbf{I}_{n_a})$ maps generalized gradients into independent actuation space) |

:::warning[Mild Task Leakage Boundary from Damping $\lambda > 0$]
When $\lambda = 0$ and $\mathbf{J}_{\text{wb}}$ has full row rank, $\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0} = \mathbf{I}_6$, so the second term obeys exact null-space orthogonality $\mathbf{J}_{\text{wb}}(\mathbf{I} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0}\mathbf{J}_{\text{wb}})\boldsymbol{\xi}_0 = \mathbf{0}$ and never perturbs end-effector velocity. Once $\lambda > 0$ is enabled—which is virtually mandatory in production to survive singularities—$\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda} \ne \mathbf{I}_6$, meaning **the secondary task $\boldsymbol{\xi}_0$ leaks slightly into the primary task space**, most visibly near singularities. In practice, keep damping tiny away from singularities (or schedule it adaptively) and attenuate $k_0$ whenever high damping activates so the base does not inadvertently push the end effector off target.

To compare fixed-base unreachability vs. 6-DoF whole-body coordination, quantify $\lambda = 0$ orthogonality vs. the closed-form $\lambda > 0$ task-leakage identity, and test singularity damping gain bounds hands-on in your browser or on pure CPU, explore the paired [Base-Arm Null-Space Whole-Body IK Coordination Sandbox & Interactive Playground](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox#interactive-playground) (built-in pure-TypeScript browser playground plus pure Python 3 standard-library 13 deterministic unit tests; kinematics-only teaching validation with no dynamics or collision field).
:::

### 4.2 Typical Secondary Tasks, Hard QP Constraints, and Dual-Timescale Loop \{#qp-constraints-and-loop}

Within the null space of Equation $\eqref{eq:mm-nullspace}$, three differentiable potential functions $H(\mathbf{q})$ are commonly stacked to guide the whole-body configuration toward healthier operating regions via gradient ascent:

1. **Manipulability gradient ascent**: Set $H_{\text{man}}(\mathbf{q}_a) = w(\mathbf{q}_a)$ (from Eq. $\eqref{eq:mm-manipulability}$), using analytical or finite-difference gradients to pull the arm away from singularities and smoothly "draw the base along" as the end effector reaches forward.
2. **Joint-limit centering**: Set $H_{\text{lim}}(\mathbf{q}_a) = -\frac{1}{2n_a}\sum_{i=1}^{n_a}\bigl(\frac{q_{a,i} - \bar{q}_{a,i}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\bigr)^2$ (with $\bar{q}_{a,i} = \frac{1}{2}(q_{a,i}^{\min} + q_{a,i}^{\max})$) to bias joints toward mid-travel and preserve compliance margin for upcoming contact.
3. **Target heading keeping**: Set $H_{\text{head}}(\mathbf{q}) = -\frac{1}{2}\operatorname{wrap}\bigl(\operatorname{atan2}(y_{\text{obj}} - y_b,\, x_{\text{obj}} - x_b) - \theta_b\bigr)^2$ (wrapping angular difference into $(-\pi, \pi]$) so a forward-facing head camera and primary arm workspace remain oriented toward the target, reducing FOV loss.

**Why do production controllers upgrade analytical null-space projection to QP?** Analytical projection in Equation $\eqref{eq:mm-nullspace}$ cannot natively enforce hard inequality constraints. Aligning with **NEO** (Haviland et al., 2022) and [MPC Controller Principles](/docs/foundations/controllers/mpc), a production whole-body velocity QP should explicitly enforce at least the following constraint checklist:

- **Relaxed kinematic tracking**: Primary end-effector twist tracking as the dominant objective (or an equality constraint augmented with slack variables $\boldsymbol{\epsilon}$ so unreachable requests degrade gracefully instead of failing solver convergence).
- **Physical base and joint envelopes**: Linear/angular velocity caps, acceleration/deceleration ramp limits (coupled to braking-distance envelopes), nonholonomic base constraints (embedded in $\mathbf{S}_{\text{diff}}$ for differential drives), and look-ahead soft joint position bounds to prevent hitting mechanical hard stops.
- **Self-collision and environmental obstacle avoidance**: Velocity-damper inequality constraints derived from signed-distance fields (SDF) or capsule-to-capsule distances between base, table edges, and uprights (the closer the clearance, the lower the permitted normal approach speed).
- **Whole-robot stability and contact transition**: CoM projection margin and speed derating when carrying payloads; upon entering physical contact tasks such as doors, drawers, or insertion, switch to impedance or admittance control per [Controllers Ch. 6: Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) and clamp contact force and joint torques.

The **dual-timescale closed-loop architecture** integrating visual servoing and whole-body coordination is shown below:

```mermaid
flowchart LR
    subgraph SLOW["Outer Loop: Low-Rate Semantic Planning & Relocalization (async non-blocking)"]
        PLAN["Task Planner / Semantic State Machine<br/>Goal selection · IRM dock zone · Exception handling"]
        DET["Local Visual Detection & Pose/Feature Extraction<br/>Preserve original t_stamp · 3D perception offload"]
    end

    subgraph FAST["Inner Loop: High-Rate Visual Servoing & Whole-Body Coordination (deterministic)"]
        VS["Visual Servoing Law (Eq. eq:mm-visual-servo)<br/>IBVS / PBVS / 2.5D generates desired end-effector twist"]
        WB["Whole-Body Coordination Controller<br/>Null-space projection (Eq. eq:mm-nullspace) or QP hard constraints"]
        GUARD["Deterministic Safety Guardrails<br/>Braking speed cap · Ramp clipping · Collision/torque clamps · E-stop"]
    end

    HW["Base Drive + Arm Servo / Impedance Interface<br/>Encoders · IMU · Gripper current & wrist observations"]

    PLAN -->|"Target features s* & stage constraints"| VS
    DET -->|"Feature error e(t) (after frame-age check)"| VS
    VS -->|"Desired end-effector twist"| WB
    WB -->|"Whole-body velocity command xi"| GUARD
    GUARD -->|"Safe velocity / torque commands"| HW
    HW -->|"Joint state q, pose & original t_stamp"| WB
    HW -->|"Timestamped images & proprioception snapshot"| DET
    HW -->|"Independent state feedback & fault events"| PLAN
```

## 5. End-to-End State Machine and RUA Failure Recovery \{#state-machine}

Long-running reliability in mobile manipulation hinges less on "how fast the happy path runs" than on explicitly encoding occlusion, drift, empty grasps, irreversible-contact timeouts, and E-stop handling into the state machine—aligned with the side-effect tiers and independent verification discipline of [RUA Theory Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety).

### 5.1 Exception-Aware End-to-End State Machine and Recovery Matrix \{#recovery-matrix}

```mermaid
flowchart TB
    IDLE["IDLE: Standby & Self-Check"] --> NAV["NAVIGATE: Global Navigation to Target Zone"]
    NAV --> VIS["VISUAL_CONFIRM: Local Visual Target Confirmation"]
    VIS --> DOCK["DOCK_IRM: IRM Docking & Base Braking"]
    DOCK --> SERVO["LOCAL_SERVO: Local Visual Servo Alignment"]
    SERVO --> GRASP["GRASP_EXECUTE: Execute Grasp (irreversible contact)"]
    GRASP --> VERIFY["GRASP_VERIFY: Independent Dual-Frame Grasp Check"]
    VERIFY --> TUCK["TUCK_ARM: Fold to Compact Low-CoM Stow Posture"]
    TUCK --> TRANS["TRANSPORT: Navigate with Payload to Place Zone"]
    TRANS --> PLACE["PLACE_EXECUTE: Execute Place (irreversible contact)"]
    PLACE --> DONE["DONE: Independently Verified Completion"]

    RETRY["RETRY: Bounded Backoff Re-Sampling (read_only / idempotent)"]
    RECOVER["RECOVER: Bounded Deterministic Recovery (relocalize / replan / retreat)"]
    UNK["UNKNOWN_STATE: Block All Mutating Tools; Read-Only Re-Observation Only"]
    ABORT["ABORT: Safe Halt, Honest Report claimed_done=false"]
    ESTOP["ESTOP: Rate-Limit-Exempt Latched E-Stop / Hardware STO"]

    VIS -.->|"Stale frame / transient blur"| RETRY
    RETRY -.->|"Within retry budget"| VIS
    VIS -.->|"Target missing / occluded"| RECOVER
    NAV -.->|"Localization drift / blocked path"| RECOVER
    DOCK -.->|"No collision-free IRM intersection"| RECOVER
    SERVO -.->|"Feature loss / timeout"| RECOVER
    VERIFY -.->|"Empty close / slip"| RECOVER
    TUCK -.->|"Envelope or limit conflict"| RECOVER
    TRANS -.->|"In-transit slip / blocked corridor"| RECOVER
    RECOVER -.->|"Re-enter NAVIGATE / VIS"| NAV
    RECOVER -.->|"Budget exhausted"| ABORT
    RETRY -.->|"Budget exhausted"| ABORT

    GRASP -.->|"RPC timeout (never blindly re-grasp)"| UNK
    PLACE -.->|"RPC timeout (never blindly re-place)"| UNK
    UNK -.->|"Confirmed by resolve_unknown_state"| RECOVER
    UNK -.->|"Probe failed or cap exceeded"| ABORT

    NAV -.->|"Bounds breach / fall / Watchdog"| ESTOP
    SERVO -.->|"Velocity spike / E-stop triggered"| ESTOP
    GRASP -.->|"Over-force / E-stop triggered"| ESTOP
    TRANS -.->|"E-stop triggered"| ESTOP
    ESTOP -.->|"Reset only when operator_ack is True"| IDLE
```

Per-stage recovery rules follow [RUA Chapter 2 §3.1 Side-Effect Tiers](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) and the [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox):

| Stage / Exception | Side-Effect Tier | `Temporal Verifier` Verdict | Deterministic Recovery Policy & Hard Bounds |
| :--- | :--- | :--- | :--- |
| **`NAVIGATE` blocked route / drift** | `reversible_motion` | `RECOVER` or `ABORT` | Halt and await relocalization if localization residual exceeds cap; if the map reports no verified detour (`NO_VALIDATED_BYPASS`), forbid blind probing, `ABORT`, and report `claimed_done=false` |
| **`VISUAL_CONFIRM` stale frame / occlusion** | `read_only` | `RETRY` / `RECOVER` | Missing, future-dated, or expired `t_stamp` triggers fail-closed rejection and backoff re-sampling; persistent occlusion shifts viewpoint or falls back to `NAVIGATE` |
| **`DOCK_IRM` no collision-free intersection** | `reversible_motion` | `RECOVER` / `ABORT` | Expand candidate IRM dock sector or ask the planner for an alternate approach angle; transition to `ABORT` once budget expires |
| **`LOCAL_SERVO` feature loss / timeout** | `reversible_motion` | `RECOVER` | Trigger `safe_stop` immediately, retreat to the pre-grasp observation pose, and re-run `VISUAL_CONFIRM`; forbid open-loop blind advance |
| **`GRASP_EXECUTE` / `PLACE_EXECUTE` timeout** | **`irreversible_contact`** | `UNKNOWN_STATE` → `RECOVER` | **Never blindly retry**; invoke immediate `safe_stop` and latch `UNKNOWN_STATE`, blocking all mutating tools until read-only `resolve_unknown_state` confirms physical reality |
| **`GRASP_VERIFY` empty closure / slip** | `read_only` (check) + `reversible_motion` (retreat) | `RECOVER` | Open gripper, retreat safely, and re-enter `VISUAL_CONFIRM → DOCK_IRM → LOCAL_SERVO` strictly bounded by `recover_max` |
| **`TUCK_ARM` / `TRANSPORT` in-transit fault** | `reversible_motion` | `RECOVER` / `ABORT` | Return to a safe joint posture first on stow conflict; halt immediately on in-transit object loss to re-grasp or report honest incompletion |
| **`ESTOP` / bounds breach / Watchdog timeout** | **`safety_bypass`** | `ABORT` | **Unconditionally bypass throttling, dedup, and optimistic locks** and latch `estop_latched=True`; clearing requires explicit `operator_ack is True`, backed by physical E-Stop/STO hardware |

**Three Easily Overlooked yet Critical Engineering Details**:

1. **Always execute Tuck Arm before transit**: Driving the base with an extended arm both violates the Nav2 Costmap's static `footprint` (clipping doorframes or shelves) and shifts the payload CoM forward, eroding acceleration and braking stability. Never release `TRANSPORT` until stow completion and locking are independently confirmed.
2. **End-to-end extrinsic alignment and timestamp preservation**: Every pose transform and camera frame must retain its original acquisition `t_stamp`, never overwritten upon receipt (see [§3.1](#hand-eye-calibration) and [Sensor Extrinsics & Projection](/docs/foundations/perception/sensor-projection)).
3. **Multi-signal Grasp Verify**: Never equate `gripper_closed == True` with a successful grasp—a fully closed gripper often means "grasped empty air." Production verification should jointly check **gripper aperture bounds**, **motor current / torque feedback**, and **dual-frame wrist-camera consistency** (see [Visuo-Tactile Sensing & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) and [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)).

### 5.2 Fail-Closed Conceptual Architectural Blueprint (Unthrottled E-Stop & Idempotency Split) \{#fail-closed-blueprint}

The **conceptual architectural blueprint** below illustrates how a single-writer serial execution shell enforces unthrottled E-stop prioritization, idempotent `reset_estop` deduplication, strict allowlisting, `None`/`bool`/`NaN`/`Inf` numeric validation, optimistic locking, and `UNKNOWN_STATE` isolation after irreversible-contact timeouts (matching the boundary highlighted in the [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) source check, `operator_ack` is validated strictly with `is True` to eliminate the `bool("false") == True` pitfall):

```python
# Conceptual architectural blueprint (not a runnable repository module;
# real hardware requires an isolated real-time robotd process and physical E-Stop/STO).
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["safety_bypass", "read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal[
    "OK", "REJECTED_ALLOWLIST", "REJECTED_INPUT", "REJECTED_PRECONDITION",
    "STALE_PLAN", "TIMED_OUT", "POSTCOND_FAILED", "UNKNOWN_STATE", "ESTOP_LATCHED",
]

ALLOWED_TOOLS: dict[str, SideEffect] = {
    "safe_stop": "safety_bypass",
    "estop": "safety_bypass",
    "reset_estop": "safety_bypass",
    "get_observation": "read_only",
    "resolve_unknown_state": "read_only",
    "navigate_to": "reversible_motion",
    "dock_irm": "reversible_motion",
    "local_servo": "reversible_motion",
    "tuck_arm": "reversible_motion",
    "grasp": "irreversible_contact",
    "place": "irreversible_contact",
}


def is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def is_strict_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def safe_frame_age(t_now: Any, t_stamp: Any) -> float | None:
    if not (is_finite_number(t_now) and is_finite_number(t_stamp)):
        return None
    if t_stamp > t_now:
        return None  # Reject future-dated timestamps (fail-closed)
    return float(t_now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    replayed: bool
    reason: str
    state_version_after: int


class MobileManipDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_stop(self, reason: str) -> None: ...
    def latch_estop(self, reason: str) -> None: ...
    def clear_estop(self) -> None: ...
    def run_with_timeout(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class FailClosedMMExecutor:
    def __init__(self, daemon: MobileManipDaemon, verifier: Any,
                 max_frame_age_s: float = 0.25, max_loc_residual_m: float = 0.045) -> None:
        self._daemon = daemon
        self._verifier = verifier
        self._max_frame_age_s = max_frame_age_s
        self._max_loc_residual_m = max_loc_residual_m
        self._seen: dict[str, SkillReceipt] = {}  # Must be an append-only persistent ledger in production
        self._unknown_state = False

    def submit_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool = req.get("tool")
        key = req.get("idempotency_key")
        args = req.get("args", {})
        if not isinstance(tool, str) or tool not in ALLOWED_TOOLS:
            return self._emit("", str(tool), "REJECTED_ALLOWLIST", False, "tool_not_in_allowlist", cache=False)

        # 1) safe_stop / estop sit ahead of arg validation and idempotency cache with cache=False:
        #    never throttled, never deduplicated, never overwriting the ledger
        if tool in ("safe_stop", "estop"):
            reason = str(args.get("reason", tool)) if isinstance(args, dict) else tool
            if tool == "estop":
                self._daemon.latch_estop(reason)
                return self._emit(str(key or ""), tool, "ESTOP_LATCHED", False, reason, cache=False)
            self._daemon.safe_stop(reason)
            return self._emit(str(key or ""), tool, "OK", False, reason, cache=False)

        if not isinstance(args, dict):
            return self._emit("", tool, "REJECTED_INPUT", False, "args_must_be_dict", cache=False)
        if not isinstance(key, str) or not key.strip():
            return self._emit("", tool, "REJECTED_INPUT", False, "missing_idempotency_key", cache=False)

        # 2) Idempotency cache lookup (including reset_estop so replaying an old reset never clears a new E-stop)
        if key in self._seen:
            prev = self._seen[key]
            return SkillReceipt(prev.idempotency_key, prev.tool, prev.status, True, prev.reason, prev.state_version_after)

        # 3) reset_estop bypasses throttling and version locks, but strictly requires operator_ack is True
        #    (forbidding bool("false") coercion)
        if tool == "reset_estop":
            if args.get("operator_ack") is not True:
                return self._emit(key, tool, "REJECTED_PRECONDITION", False, "operator_ack_must_be_true", cache=True)
            self._daemon.clear_estop()
            return self._emit(key, tool, "OK", False, "estop_cleared", cache=True)

        # 4) Regular tools: optimistic version lock check (excluding bool)
        snap = self._daemon.snapshot()
        exp_ver = req.get("expected_state_version")
        cur_ver = snap.get("state_version")
        if not (is_strict_int(exp_ver) and is_strict_int(cur_ver)) or exp_ver != cur_ver:
            return self._emit(key, tool, "STALE_PLAN", False, "state_version_mismatch", cache=True)

        side_effect = ALLOWED_TOOLS[tool]
        age = safe_frame_age(snap.get("t_now"), snap.get("t_stamp"))
        loc_res = snap.get("loc_residual_m")

        # 5) Unified timeout validation (rejecting None / bool / NaN / Inf / non-positive values)
        default_timeout = 2.0 if side_effect == "read_only" else None
        timeout_s = req.get("timeout_s", default_timeout)
        if not is_finite_number(timeout_s) or float(timeout_s) <= 0.0:
            return self._emit(key, tool, "REJECTED_INPUT", False, "invalid_timeout_s", cache=True)

        # 6) Read-only re-observation is allowed in UNKNOWN_STATE / ESTOP; all mutating tools fail closed
        if side_effect == "read_only":
            try:
                raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
            except TimeoutError:
                return self._emit(key, tool, "TIMED_OUT", False, "read_only_timeout", cache=True)
            if tool == "resolve_unknown_state":
                if not isinstance(raw, dict):
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_obs_invalid", cache=True)
                obs_age = safe_frame_age(raw.get("t_now"), raw.get("t_stamp"))
                obs_res = raw.get("loc_residual_m")
                if obs_age is None or obs_age > self._max_frame_age_s:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_frame_invalid", cache=True)
                if not is_finite_number(obs_res) or float(obs_res) > self._max_loc_residual_m:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_loc_invalid", cache=True)
                self._unknown_state = False
            return self._emit(key, tool, "OK", False, "read_only_ok", cache=True)

        if snap.get("estop_latched") is True:
            return self._emit(key, tool, "ESTOP_LATCHED", False, "estop_latched", cache=True)
        if self._unknown_state:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "unknown_state_locked", cache=True)
        if age is None or age > self._max_frame_age_s:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "frame_stamp_invalid_or_stale", cache=True)
        if not is_finite_number(loc_res) or float(loc_res) > self._max_loc_residual_m:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "localization_residual_invalid_or_high", cache=True)

        try:
            raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
        except TimeoutError:
            self._daemon.safe_stop(f"{tool}_timeout")
            if side_effect == "irreversible_contact":
                self._unknown_state = True
                return self._emit(key, tool, "UNKNOWN_STATE", False, "irreversible_timeout_locked", cache=True)
            return self._emit(key, tool, "TIMED_OUT", False, "reversible_timeout_stopped", cache=True)

        ok, reason = self._verifier.verify_postcondition(tool, args, raw)
        return self._emit(key, tool, "OK" if ok else "POSTCOND_FAILED", False, reason, cache=True)

    def _emit(self, key: str, tool: str, status: Verdict, replayed: bool, reason: str, cache: bool) -> SkillReceipt:
        raw_ver = self._daemon.snapshot().get("state_version")
        ver_after = raw_ver if is_strict_int(raw_ver) else -1
        rec = SkillReceipt(key, tool, status, replayed, reason, ver_after)
        if cache and key:
            self._seen[key] = rec
        return rec
```

## 6. Typical Failure Modes and Verification Boundaries \{#failure-modes}

The table below catalogs seven recurring engineering failure modes during mobile manipulation integration, with root causes, diagnostic signals, and deterministic mitigations:

| Failure Mode | Physical / Mathematical / Engineering Root Cause | Observable Diagnostic Signal | Deterministic Mitigation | Site Reference |
| :--- | :--- | :--- | :--- | :--- |
| **1. Unreachable Target or Table-Leg Collision After Docking** | Dock pose selected without IRM inversion, right on the reachability boundary, or ignoring SLAM/AMCL error margin and table-leg Costmap inflation | Frequent IK failures, arm fully stretched ($w(\mathbf{q}_a) \to 0$), MoveIt 2 start/goal collision errors | Build offline IRM filtering low-manipulability samples; add localization margin and full `footprint` clearance during intersection | [§2 IRM](#base-placement) · [MoveIt 2 Basics](/docs/foundations/robotics-and-ros2/moveit2_basics) (currently in Chinese) |
| **2. Systematic Grasp Offset or Inverted Direction** | `tf2` direction inverted during `AX = XB` hand-eye calibration, parallel rotation-axis degeneracy, or yaw bias $\delta$ amplified over range $d$ | Calibration pairs violate $\theta(A_{ij}) \approx \theta(B_{ij})$; consistent lateral grasp bias ($\approx d\tan\delta$) across distances | Verify `tf2` single-parent direction and rotation-angle consistency; add non-parallel multi-axis excitation and near/mid/far reprojection checks | [§3.1 Hand-Eye Calibration](#hand-eye-calibration) · [Extrinsics & Projection](/docs/foundations/perception/sensor-projection) |
| **3. Target "Smearing" or Servo Oscillation in Motion** | Cross-rate timestamp skew, buffered stale frames overwritten with receipt time `t_stamp`, or visual servo gain $\lambda_{\text{vs}}$ exceeding delay stability margin | Accurate when static, biased whenever base/arm moves; `t_now - t_stamp` spikes; high-frequency end-effector oscillation around target | Preserve acquisition timestamps and interpolate `tf2` at `t_stamp`; enable fail-closed frame-age gates, lower $\lambda_{\text{vs}}$, and apply ramp clipping | [Odometry & Timestamps](/docs/foundations/perception/odo-timestamps-state-estimation) · [§3.2 Visual Servoing](#ibvs-pbvs-comparison) |
| **4. Feature Loss, Camera Retreat, or Local Minima** | Large optical-axis rotation triggering IBVS 3D retreat, interaction matrix $\mathbf{L}_s$ nearing singularity, or PBVS rotation swinging the target outside limited FOV | Features clip image edges, camera backs away rapidly along Z, or error plateaus above zero | Use 2.5D or staged PBVS → IBVS for large initial attitude offsets; enforce FOV margin and `safe_stop` retreat on feature loss | [§3.2 Visual Servoing](#ibvs-pbvs-comparison) |
| **5. Base-Arm "Fighting" or Singularity Chatter** | Null-space damping $\lambda$ too small causing velocity spikes, or high-gain secondary task $k_0\boldsymbol{\xi}_0$ leaking into the primary task when $\lambda > 0$; abrupt $\mathbf{W}_b$ jumps | Base and end effector pull in opposite directions, joint velocities saturate, primary tracking residual jumps near singularities | Use smooth adaptive damping and attenuate $k_0$ in high-damping zones; upgrade hard limits and collision avoidance to a slack-augmented QP | [§4 Null-Space Coordination](#whole-body-nullspace) · [MPC Principles](/docs/foundations/controllers/mpc) |
| **6. Doorframe Scraping or Start/Stop Tip-Over** | Starting transit without `TUCK_ARM`, leaving the swept arm outside Nav2 `footprint` and shifting total CoM forward | Arm clips obstacles on turns; front wheels/chassis pitch sharply during emergency braking | Enforce verified stow completion before releasing `TRANSPORT`, and tighten payload-dependent acceleration/deceleration ramps | [§5 State Machine](#state-machine) |
| **7. Knocking Object Loose on Retry or Dropped E-Stop** | Retrying an `irreversible_contact` timeout blindly as unexecuted; routing `stop`/`estop` through normal throttling or idempotency cache; coercing `operator_ack` with `bool(...)` | Object knocked away on duplicate grasp, robot coasts after E-stop, or replayed reset clears a newer E-stop | Place `safe_stop`/`estop` first with `cache=False`; keep `reset_estop` deduplicated with strict `is True`; lock irreversible timeouts into `UNKNOWN_STATE` | [§5.2 Blueprint](#fail-closed-blueprint) · [RUA MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |

### 6.1 Verification Boundary Statement \{#verification-boundary}

:::note[Evidence Scope and Verification Boundaries]
- This page is an **engineering architecture and integration guide** for mobile manipulation and **contains no new full-robot simulation benchmarks or physical robot experimental runs**; it reports no unverified success rates, end-to-end inference latencies, frame throughput (FPS), or cross-paper leaderboard scores.
- Quantitative parameters cited here trace strictly to verified repository documentation and code boundaries: the `3–8 cm` SLAM / AMCL docking drift note carries over from the original placeholder and the [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder#verification-boundary) (as an illustrative engineering caution, not a cross-platform benchmark); the `0.25 s` frame-age cap and `0.045 m` localization residual cap align with the default gate thresholds in the [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) and [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox); and the Python snippet in [§5.2](#fail-closed-blueprint) is a **conceptual architectural blueprint**, not executable driver code in this repository.
- External citations (Yoshikawa 1985, Liégeois 1977, Nakamura & Hanafusa 1986, Tsai & Lenz 1989, Malis et al. 1999, Chaumette & Hutchinson 2006/2007, Zacharias et al. 2007, Vahrenkamp et al. 2013, Makhal & Goins 2018, Haviland et al. 2022, Fu et al. 2024, Liu et al. 2024) reference only verified primary publication metadata and formulations.
- Before powering on and deploying closed-loop hardware, measure extrinsic calibration errors, braking distance, link latency, and joint-torque / contact-force limits on the target platform, and wire an independent physical E-Stop / Safe Torque Off (STO) circuit (see [Quaddle System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) for staged verification methodology).
:::

## 7. In-Repo Hands-On Combinations, References, and Next Steps \{#hands-on}

You can compose existing modules in this repository step by step—along "single-stage validation → deterministic execution shell → full-chain coordination"—to build your mobile manipulation loop:

- **Track Navigation**:
  - [← Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder)
  - [← Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [← Vision-Language Navigation (VLN) Lab](/docs/practices/mobile-manipulation/vision-language-nav/placeholder)
  - [→ Base-Arm Null-Space Whole-Body IK Coordination Sandbox](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox) (pure Python 3 stdlib, 13 unit tests)
- **Composable Hands-On Modules on This Site**:
  - **Navigation & Harness**: [Petoi Quaddle VLA Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [Quaddle Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - **Grasping, Manipulation & Contract Sandbox**: [MoveIt 2 Planning Project](/docs/foundations/robotics-and-ros2/moveit2_project) (currently in Chinese) · [ACT Bimanual Manipulation](/docs/practices/vla/act) (currently in Chinese) · [π₀.₅ + RECAP (LIBERO Reproduction)](/docs/practices/vla/recap) (currently in Chinese) · [SO-101 Real-Robot Lab](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [RUA Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)
  - **High-DoF Whole-Body Control Reference**: [Unitree G1 Whole-Body Control Extensions (GR00T WBC / SONIC)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese)
- **Core Theory Prerequisites**:
  - **Coordinate Trees & Calibration**: [Kinematic Transforms](/docs/foundations/robotics-and-ros2/kinematics_transform) (currently in Chinese) · [tf2 Coordinate Transforms](/docs/foundations/robotics-and-ros2/tf2) (currently in Chinese) · [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) · [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [Cameras, LiDAR & IMU Extrinsics & Projection](/docs/foundations/perception/sensor-projection) · [Online Calibration & Fault Diagnosis](/docs/foundations/perception/online-calibration-diagnosis)
  - **Control, Force Control & Real-Time Runtime**: [MPC Controller Principles](/docs/foundations/controllers/mpc) · [Impedance & Force Control](/docs/foundations/controllers/impedance-force-control) · [Visuo-Tactile Sensing & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution) · [Edge Deployment & Tri-Rate Async Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RUA Runtime & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Multi-Robot RUA Orchestration & Shared Spatial Memory](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese)

### 7.1 Verified Primary References \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Tsai, R. Y., & Lenz, R. K. (1989). *A New Technique for Fully Autonomous and Efficient 3D Robotics Hand/Eye Calibration*. IEEE Transactions on Robotics and Automation, 5(3), 345–358. DOI: [10.1109/70.34770](https://doi.org/10.1109/70.34770)
5. Malis, E., Chaumette, F., & Boudet, S. (1999). *2 1/2 D Visual Servoing*. IEEE Transactions on Robotics and Automation, 15(2), 238–250. DOI: [10.1109/70.760345](https://doi.org/10.1109/70.760345)
6. Chaumette, F., & Hutchinson, S. (2006). *Visual Servo Control, Part I: Basic Approaches*. IEEE Robotics & Automation Magazine, 13(4), 82–90. DOI: [10.1109/MRA.2006.250573](https://doi.org/10.1109/MRA.2006.250573)
7. Chaumette, F., & Hutchinson, S. (2007). *Visual Servo Control, Part II: Advanced Approaches*. IEEE Robotics & Automation Magazine, 14(1), 109–118. DOI: [10.1109/MRA.2007.339609](https://doi.org/10.1109/MRA.2007.339609)
8. Zacharias, F., Borst, C., & Hirzinger, G. (2007). *Capturing Robot Workspace Structure: Representing Robot Capabilities*. IEEE/RSJ International Conference on Intelligent Robots and Systems (IROS), 3229–3236. DOI: [10.1109/IROS.2007.4399105](https://doi.org/10.1109/IROS.2007.4399105)
9. Vahrenkamp, N., Asfour, T., & Dillmann, R. (2013). *Robot Placement Based on Reachability Inversion*. IEEE International Conference on Robotics and Automation (ICRA), 1970–1975. DOI: [10.1109/ICRA.2013.6630839](https://doi.org/10.1109/ICRA.2013.6630839)
10. Makhal, A., & Goins, A. K. (2018). *Reuleaux: Robot Base Placement by Reachability Analysis*. IEEE International Conference on Robotic Computing (IRC), 137–142. DOI: [10.1109/IRC.2018.00028](https://doi.org/10.1109/IRC.2018.00028)
11. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
12. Fu, Z., Zhao, T. Z., & Finn, C. (2024). *Mobile ALOHA: Learning Bimanual Mobile Manipulation with Low-Cost Whole-Body Teleoperation*. CoRL 2024. [arXiv:2401.02117](https://arxiv.org/abs/2401.02117)
13. Liu, P., Orru, Y., Vakil, J., Paxton, C., Shafiullah, N. M. M., & Pinto, L. (2024). *OK-Robot: What Really Matters in Integrating Open-Knowledge Models for Robotics*. RSS 2024. [arXiv:2401.12202](https://arxiv.org/abs/2401.12202)
