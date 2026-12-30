---
title: "Whole-Body Humanoid Motion Tracking"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "End-to-end pipeline for whole-body humanoid motion imitation and tracking: SMPL parameterization and optimization-based kinematic retargeting, artifact fixes, RSI and hierarchical Gaussian tracking rewards, upper-lower-body dynamic coupling and three WBC architectures, residual Sim2Real calibration, and a Sim2Sim checklist."
---

# Whole-Body Humanoid Motion Tracking

Handcrafted task rewards alone (such as velocity tracking and foot clearance) struggle to produce natural waving, bending to pick objects, turning, dancing, or agile evasion on 20–30+ DoF humanoids. **Whole-Body Motion Tracking (the DeepMimic paradigm)** retargets human motion-capture (MoCap) trajectories onto a target robot kinematic tree and trains reinforcement learning policies to track the reference motion under realistic contact and actuator constraints, forming the backbone of modern general-purpose humanoid loco-manipulation.

---

## 1. End-to-End Pipeline Overview \{#pipeline}

```mermaid
flowchart LR
    A["1. Human MoCap / Video Pose<br/>AMASS / LAFAN1 / Monocular Pose"] --> B["2. Kinematic Retargeting<br/>SMPL Skeleton -> Robot q_ref(t)"]
    B --> C["3. Physical Feasibility Filter<br/>Foot Slip / Penetration / Limits / Self-Collision"]
    C --> D["4. GPU-Parallel RL Tracking<br/>RSI + Gaussian Rewards + Early Term + DR"]
    D --> E["5. Residual Sim2Real Calibration<br/>Delay / Damping / Friction ID + Residual"]
    E --> F["6. ONNX Export & Sim2Sim / Deploy<br/>MuJoCo / Unitree G1 Closed-Loop Check"]
```

| Stage | Core Inputs / Outputs | Typical Rate & Format | Key Quality Gate |
| :--- | :--- | :--- | :--- |
| **1. MoCap curation** | Human pose sequence (global translation + joint rotations) | 30–120 Hz (SMPL / BVH) | Remove dropped frames, occlusion jumps, and prolonged non-physical floating |
| **2. Optimization retargeting** | SMPL keypoints / orientations → generalized coordinates $\mathbf{q}_{\text{ref}}(t)$ | Resampled to control rate (e.g., `50 Hz`) | Verify foot height, joint-limit margins, and pose continuity |
| **3. Physical filtering & feature extraction** | $\mathbf{q}_{\text{ref}}(t) \to (\mathbf{q}_{\text{ref}}, \dot{\mathbf{q}}_{\text{ref}}, \mathbf{p}_{\text{ee,ref}}, \text{contact})$ | `.npz` / tensor buffer | Discard severe self-collisions, ground penetrations, and excessive foot slip |
| **4. GPU-parallel RL tracking** | Proprioception + lookahead reference → joint targets | `50 Hz` policy / `200–500 Hz` physics | Convergent tracking error without "lie-flat / fake stand-up" exploits |
| **5. Residual Sim2Real calibration** | Identified parameters / bounded residual $\pi_{\text{res}}$ | Synced control cycle (e.g., `20 ms`) | Zero residual equals baseline; corrections bounded within actuator margins |
| **6. Sim2Sim / hardware verification** | `policy.onnx` + observation/action contract | WASM / C++ / DDS | Single-frame numerical error `< 1e-5`; pass multi-speed and push sweeps |

---

## 2. MoCap Parameterization and Optimization-Based Kinematic Retargeting \{#retargeting}

### 2.1 SMPL Structure vs. Humanoid Kinematic Trees \{#21-smpl-参数结构与机器人运动学树差异}

Common open MoCap sources include **AMASS** (massive everyday walking, running, jumping, and gymnastics clips) and **LAFAN1** (high-quality long sequences, turns, and get-up motions). Taking the widely used **SMPL** family as an example:

- **Human parameterization**: Driven by shape coefficients $\boldsymbol{\beta} \in \mathbb{R}^{10}$ (stature, proportions, build), global root translation $\mathbf{t} \in \mathbb{R}^3$, and local joint rotation vectors $\boldsymbol{\theta}$ (standard SMPL has 24 joints—global root orientation plus 23 child joints with 3-DoF spherical rotations; SMPL-X adds hand and facial parameters).
- **Core structural mismatches with robot hardware**:
  1. **Different joint topology**: Human shoulders and hips are coincident 3-DoF ball joints, whereas humanoids (e.g., Unitree G1 29-DoF, H1 10-DoF, H1-2 12-DoF) typically chain spatially offset 1-DoF revolute joints (`hip_pitch / roll / yaw` axes need not intersect at one point) with strict mechanical hard stops.
  2. **Different link ratios and mass distribution**: Thigh-to-shin ratios, shoulder width, and foot dimensions differ sharply from humans; naively copying Euler angles immediately causes floating feet, knee-ground penetration, or arms clipping through the torso.
  3. **Different foot and contact semantics**: Human feet flex across arches and toes, whereas robots usually use rigid flat plates or discrete spherical contacts (e.g., the 12-DoF G1 simulation model uses only 4 spherical contact points of radius `r = 5 mm` per foot).

### 2.2 Scale Alignment, Foot Anchoring, and $SO(3)$ Optimization IK \{#22-尺度对齐足底锚定与-so3-优化式-ik}

Standard practice first scales the human root trajectory by leg-length and pelvis-height ratios, performs **foot-ground anchoring** (aligning the lowest stance-foot contact point to $z = 0$ to prevent global floating or sinking), and then solves a constrained nonlinear Inverse Kinematics (IK) problem per frame:

$$
\begin{equation}\label{eq:ik-retargeting}
\min_{\mathbf{q}_t \in [\mathbf{q}_{\min}, \mathbf{q}_{\max}]}
\sum_{k \in \mathcal{K}} \Bigl(
  w_k^{\text{pos}} \bigl\|\mathbf{p}_k^{\text{robot}}(\mathbf{q}_t) - \mathbf{p}_k^{\text{target}}(t)\bigr\|^2
  + w_k^{\text{rot}} \bigl\|\operatorname{Log}\!\bigl((\mathbf{R}_k^{\text{target}}(t))^\top \mathbf{R}_k^{\text{robot}}(\mathbf{q}_t)\bigr)\bigr\|^2
\Bigr)
+ \lambda_{\text{vel}} \|\mathbf{q}_t - \mathbf{q}_{t-1}\|^2
+ \lambda_{\text{acc}} \|\mathbf{q}_t - 2\mathbf{q}_{t-1} + \mathbf{q}_{t-2}\|^2
\end{equation}
$$

where:

- $\mathcal{K}$ is the set of tracked keypoints/links (typically pelvis, feet, hands, elbows/knees, and torso/head), with higher position weights $w_k^{\text{pos}}$ assigned to stance contacts (feet);
- $\operatorname{Log}(\cdot): SO(3) \to \mathfrak{so}(3)$ maps the relative rotation matrix to an axis-angle Lie-algebra error vector, avoiding gimbal lock and $\pm \pi$ Euler wrap discontinuities;
- $\lambda_{\text{vel}}$ and $\lambda_{\text{acc}}$ regularize first-order frame-to-frame velocity and second-order acceleration smoothness, preventing IK branch-jumping;
- The solver also enforces joint limits $[\mathbf{q}_{\min}, \mathbf{q}_{\max}]$, velocity bounds, ground non-penetration ($z_{\text{foot}} \ge 0$), and minimum link-to-link clearance against self-collision.

**Trajectory post-processing**: Resample $\mathbf{q}_{\text{ref}}(t)$ to the policy control rate (e.g., `50 Hz`, `dt = 0.02 s`; use SLERP for quaternions), apply a low-pass filter (such as Savitzky-Golay) *before* finite-differencing $\dot{\mathbf{q}}_{\text{ref}}(t)$ so differentiation does not amplify high-frequency jitter.

### 2.3 Five Common Retargeting Artifacts and Fixes \{#23-五类典型重定向伪影与修复策略}

| Artifact | Typical Symptom | Root Cause | Engineering Fix |
| :--- | :--- | :--- | :--- |
| **Foot skating** | Stance foot touches the ground yet slides horizontally across the floor | Mismatched human-robot leg scaling or missing ground-contact labels | Lock horizontal world coordinates during stance (raise position/velocity weights or apply contact pinning) and filter by stance tangential speed |
| **Floating / penetration** | Feet hover centimeters above ground or soles sink into the floor | Root height scale mismatch or unsubtracted sole thickness offset | Calibrate height using the lowest collision geometry point rather than the ankle origin, enforce $z_{\text{foot}} \ge 0$ in $\eqref{eq:ik-retargeting}$, and shift globally |
| **Singularity & joint flip** | Sudden arm whip or 180° flip as a knee or elbow nears full extension | IK approaches a singular configuration or uses Euler angles instead of $SO(3)$ error | Increase $\lambda_{\text{vel}}$ and Levenberg-Marquardt damping, use Lie-algebra $\operatorname{Log}$ error throughout, and warm-start from $\mathbf{q}_{t-1}$ |
| **Self-collision** | Hands clip into the chest/abdomen or swing leg grazes stance leg | Mismatched human vs. robot link envelopes (torso width, battery pack) | Add capsule minimum-distance repulsion terms or hard constraints between key links; discard clips with severe overlap |
| **Yaw drift** | Heading drifts far off target over multi-turn sequences | Accumulated monocular pose error or underweighted pelvis orientation | Increase pelvis `rot` weight, and transform training/observation targets into an **anchor-centered yaw-aligned local frame** |

---

## 3. Core RL Tracking Mechanisms and Common Pitfalls \{#rl-tracking}

### 3.1 Reference State Initialization (RSI) and the "Fake Stand-Up" Rule \{#31-参考状态初始化rsi与假起身避坑铁律}

Always resetting episodes at frame 0 in a static standing pose traps policies in early segments so they never explore challenging transitions later in the clip. **Reference State Initialization (RSI)** samples a start time $t_0$ at each `reset` (uniformly or weighted by failure rate on hard frames) and initializes `qpos / qvel` directly to $\mathbf{q}_{\text{ref}}(t_0), \dot{\mathbf{q}}_{\text{ref}}(t_0)$, dramatically accelerating long-horizon imitation.

:::danger[Evaluation Rule: Beware "RSI Teleport Fake Stand-Up"!]
As documented in the real debugging log of [Unitree G1 Chapter 3: AMP Experience](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (currently in Chinese), many imitation configs leave `delay_reset_env_ratio = 1.0` and `max_delay_steps = 250` (~`5 s`) active in `play` mode. A fallen robot triggers a **forced reset** after 5 s and is **teleported** by RSI straight onto a standing reference frame, masquerading in subsampled replays as "autonomous recovery." **Always disable delayed resets during evaluation (e.g., `max_delay_steps = 1e7`), continuously log `root_z(t)` alongside `done/reset` counts, and clear action buffers, phase, and LSTM hidden states upon reset.**
:::

### 3.2 Early Termination \{#32-提前终止early-termination}

When non-foot links (torso, hips, thighs) contact the ground illegally, pelvis/keypoint errors exceed thresholds (e.g., position error `> 0.25–0.5 m` or excessive orientation drift), or physics produces numerical faults (`nan_state`, as checked in MicroDuck environments), immediately terminate the episode (`terminated`, no value bootstrapping) so rollouts are not wasted thrashing after a fall. Episodes reaching the time limit must return `truncated` so the Critic still bootstraps future value.

### 3.3 Hierarchical Gaussian Tracking Rewards \{#33-分层高斯跟踪奖励}

Map joint angles, joint velocities, keypoint positions, orientations, and root state into bounded Gaussian rewards, minus action and mechanics regularization $\mathcal{R}_{\text{reg}}$ (e.g., `action_rate`, `dof_acc`, torque squared, foot slip, and self-collision penalties):

$$
\begin{equation}\label{eq:tracking-reward}
r_{\text{track}} =
  w_q \exp\!\bigl(-\alpha_q \|\mathbf{q} - \mathbf{q}_{\text{ref}}\|^2\bigr)
  + w_{\dot{q}} \exp\!\bigl(-\alpha_{\dot{q}} \|\dot{\mathbf{q}} - \dot{\mathbf{q}}_{\text{ref}}\|^2\bigr)
  + w_{\text{ee}} \exp\!\bigl(-\alpha_{\text{ee}} \|\mathbf{p}_{\text{ee}} - \mathbf{p}_{\text{ee,ref}}\|^2\bigr)
  + w_{\text{rot}} \exp\!\bigl(-\alpha_{\text{rot}} \|\operatorname{Log}(\mathbf{R}_{\text{ref}}^\top \mathbf{R})\|^2\bigr)
  + w_{\text{root}} r_{\text{root}}
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

Two design trade-offs govern $\eqref{eq:tracking-reward}$:

- **Additive vs. multiplicative composition**: Additive terms supply independent gradients during cold start when multiple body parts are misaligned; multiplicative composition (such as MicroDuck's `standing_composite` / `posture_composite`) eliminates reward hacking where the policy maximizes one term while sacrificing others. A practical recipe pairs broad-kernel additive guidance with narrow-kernel or multiplicative refinement.
- **Scale sensitivity of bandwidth $\alpha$**: If $\alpha$ is too large, moderate errors fall onto the flat exponential tail (vanishing gradients); if too small, tracking stays sloppy. Following the dimensional-analysis discipline in [Unitree G1 Chapter 1](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese), monitor the actual net contribution of each term in training logs after multiplying by weight and `dt`, rather than inspecting raw config numbers alone.

### 3.4 Lookahead Reference Observations and Local Coordinates \{#34-前瞻参考观测与局部坐标系表达}

Alongside current proprioception (local angular velocity, projected gravity, joint positions/velocities, previous action), the Actor needs **future reference frames** (e.g., relative poses and joint targets at `+0.02 s, +0.1 s, +0.2 s`) or periodic phase encodings $(\sin\phi, \cos\phi)$ (such as the 2D `T = 0.8 s` phase input in the Unitree G1 12-DoF baseline) to anticipate weight shifts and foot liftoff.

**Critical detail**: Transform all reference keypoint positions and orientations into the **robot's current pelvis/anchor yaw-aligned local frame** (stripping global $(x, y)$ and absolute yaw); otherwise, policies learned near the training origin fail to generalize across arbitrary field locations and headings.

### 3.5 Teacher-Student Distillation vs. AMP \{#35-teacher-student-蒸馏与-amp-对比}

- **Teacher-Student (Privileged Learning + DAgger / BC)**: Train a Teacher or Critic first using privileged ground-truth world linear velocity, exact contact forces, friction coefficients, and noise-free references, then distill via **DAgger** (querying Teacher actions on Student-visited rollouts to eliminate offline BC covariate shift) into a Student relying purely on onboard proprioception and commands.
- **Explicit frame-level tracking vs. AMP style discriminators**: Frame-level tracking $\eqref{eq:tracking-reward}$ excels at faithfully reproducing specific motion clips; **AMP** supplies a style prior via a discriminator without rigid timestamps (better suited to free-speed locomotion). However, as shown in [Unitree G1 Chapter 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (currently in Chinese), if the MoCap dataset contains only a single get-up clip, AMP still fails to cover multi-modal prone/supine/side recovery poses.

---

## 4. Upper-Lower-Body Dynamic Coupling and Three WBC Architectures \{#upper-lower-coupling}

A humanoid is not "two independent manipulators bolted onto legs." Arm swings, torso bending, or carrying payloads strongly perturb lower-body balance through three physical channels:

1. **Static / quasi-static CoM shift**: Reaching forward or holding a load shifts the whole-body CoM ahead, compressing the front margin of the foot support polygon; on small robots (e.g., `microduck_velocity_env_cfg.py` notes that its `280 g` head accounts for roughly `38%` of total mass), upper-body motion alone noticeably perturbs walking balance.
2. **Pitch / roll reaction angular momentum**: Fast arm swings or abrupt torso stops induce $\dot{L}_y, \dot{L}_x$, acting as internal disturbances that shift the CMP directly (see [Bipedal Dynamic Balance: Centroidal Angular Momentum Extension and CMP Model](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp)).
3. **Yaw reaction torque ($\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$)**: Rapidly swinging or striking with one arm applies an opposite yaw torque to the torso; without sufficient torsional foot friction or coordinated counter-torque from the legs, the stance foot slips and heading drifts continuously.

```mermaid
flowchart TB
    subgraph A1["Architecture A: Monolithic Whole-Body Policy"]
        MA["Single RL Network"] --> MJ["Joint 29-DoF Output (Legs + Waist + Arms)"]
    end
    subgraph A2["Architecture B: Decoupled Upper & Lower"]
        DL["Lower-Body Balance / Walk Policy (12-DoF)"]
        DU["Upper-Body IK / Teleop / PD (17-DoF)"]
        DU -.->|"CoM shift & angular momentum disturbance"| DL
    end
    subgraph A3["Architecture C: Hierarchical Latent WBC (GR00T / SONIC)"]
        VLA["Upper-Level VLA / Planner<br/>Low-Rate Latent Action Token"] --> DEC["Low-Level Whole-Body Decoder (50 Hz)<br/>Coordinates 29-DoF Balance & Manipulation"]
    end
```

| Architecture | Representative Pattern | Strengths | Limitations & Boundaries |
| :--- | :--- | :--- | :--- |
| **1. Monolithic Whole-Body Policy** | Single policy outputs all 29-DoF targets | Explicitly exploits whole-body angular momentum to cancel disturbances; highest dynamic consistency and efficiency | High action dimensionality and training cost; adding new manipulation skills often forces joint retraining |
| **2. Decoupled Upper & Lower** | Lower-body RL locomotion + independent upper-body IK / trajectory tracking | Clean modularity; easy to plug in teleoperation or MoveIt and debug upper/lower separately | Treats upper-body dynamics as unmodeled disturbance; large swings or heavy payloads risk instability (mitigation: feed upper-body states/loads as lower-body observations with DR) |
| **3. Hierarchical Latent WBC** | **NVIDIA GR00T WBC / GEAR-SONIC** (see [Unitree G1 Chapter 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (currently in Chinese)) | Upper VLA focuses on *what* to do via low-rate latent tokens while the pretrained `50 Hz` decoder stabilizes 29-DoF *how* to balance and manipulate | Pretraining and 3B-scale VLA fine-tuning require multi-GPU clusters (4–64+ GPUs); single-GPU workstations fit MuJoCo validation, C++20 + TensorRT / ONNX Runtime + SDK2 integration, and client debugging |

For a boundary comparison across bimanual closed-chain grasp matrices, continuous upper-body control (such as Figure Helix `35-DoF`), and bipedal whole-body loco-manipulation (`GR00T N1.7 + GEAR-SONIC`), see [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation); for a conceptual and mathematical breakdown plus multi-dimensional comparison of the four whole-body control frontier paradigms (**HOVER, ExBody2, ASAP, and SONIC / GEAR-SONIC**), see [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier](/docs/practices/humanoid/motion-tracking/wbc-foundation-models); for the progression of **OmniH2O, TWIST/TWIST2, AMO, CLONE, and HDMI** from MoCap studios to portable VR/MR closed-loop teleoperation and teleoperation-free monocular video HOI, see [Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi); and for depth-perceptive agile parkour (**Extreme Parkour**, **Robot / Humanoid Parkour Learning**, **PHP**), physics-adaptive highly dynamic tracking (**KungfuBot / PBHC**), and upper-body spring-based impedance compliant safe human-robot interaction (**GentleHumanoid**), see [Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance).

---

## 5. Residual Sim2Real Calibration and Physical Boundaries \{#residual-sim2real}

Even when tracking rewards plateau near perfection in Isaac Gym, Isaac Lab, or mjlab, real hardware frequently exhibits phase lag or high-frequency oscillation caused by **actuator latency, gear damping, Coulomb/Stribeck friction, backlash, voltage/torque saturation, and sensor mounting offsets**.

### 5.1 Action-Space Residual Overlay (Zero Residual = Baseline) \{#51-动作空间残差叠加zero-residual--baseline}

Superimposing a small, bounded residual policy $\pi_{\text{res}}$ on top of a baseline tracking policy (or retargeted reference / classical controller) is a practical way to lower Sim2Real risk and sample complexity:

$$
\begin{equation}\label{eq:residual-action}
\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}\!\Bigl(
  \mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\;
  \mathbf{q}_{\min},\;
  \mathbf{q}_{\max}
\Bigr)
\end{equation}
$$

In $\eqref{eq:residual-action}$, $\mathbf{q}_t^{\text{base}}$ is the joint target from the baseline policy or reference trajectory, $\pi_{\text{res}}(\mathbf{o}_t) \in [-1, 1]^n$ is the residual network output, and $\mathbf{s}_{\text{res}}$ is the per-joint bounded residual scale vector ($\odot$ denotes element-wise multiplication).

> **In-repo reference (small-scale quadruped prototype)**: [Petoi Quaddle Chapter 4: Residual PPO Foundations](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) validates the exact same "zero residual = baseline" principle using $q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\, a_t, -1.2, 1.2)$, paired with an `8 rad/s` slew-rate limiter and `±0.245 N·m` servo torque cap. When scaling up to 20–30+ DoF humanoids, prioritize bounding $\mathbf{s}_{\text{res}}$ and action slew rates so a saturating residual network cannot instantaneously slam hardware limits.

### 5.2 Key Physical Parameter Identification and Verification Boundaries \{#52-关键物理参数辨识与验证边界}

| Identification / Calibration Target | Common Modeling Mismatch | Comparable In-Repo Implementation |
| :--- | :--- | :--- |
| **Communication & actuator delay** | Bus/firmware latency causes phase lag and low-damping divergence | Flamingo `DelayedPDActuatorCfg` (`0–20 ms`); MicroDuck IMU lag `0–1` step, `joint_vel` lag `1` step |
| **Damping & friction models** | Omitting static/viscous losses makes simulated joints unrealistically "snappy" | MicroDuck BAM actuators and `FrictionDRBamActuator` (friction budget and rotor inertia `dr.joint_armature` randomized in `[0.9, 1.1]`) |
| **PD gains & non-uniform scaling** | Treating `action_scale` as a uniform constant (e.g., `0.25`) across all joints | Verify per-joint `kp / kd / effort_limit` (e.g., G1 12-DoF hip `100/2`, knee `150/4`, ankle `40/2`; 29-DoF requires per-joint auditing) |
| **CoM & sensor mounting offsets** | Cable/battery eccentricity and IMU tilt on assembled hardware | MicroDuck `±6°` random-axis IMU offset, `±0.015 rad` encoder bias, trunk CoM `±15 mm` |

:::note[Transparency Notice: Real-Hardware Calibration Boundary]
The delay, damping, and friction parameters above must be identified from **real-robot step/frequency-sweep responses or safe testbench logs**. This chapter provides the mathematical formulation, engineering calibration workflow, and in-repo simulation configuration mappings; it **neither includes nor fabricates any unmeasured hardware motion-tracking error curves or real-robot deployment success rates**.
:::

---

## 6. Sim2Sim Pre-Deployment Checklist and In-Repo Practice \{#practice}

Before exporting ONNX from your trainer to MuJoCo Sim2Sim or physical hardware, verify all seven gates below (see [Sim2Sim Verification Practical Guide](/docs/practices/quadruped/sim2sim/placeholder) for cross-engine debugging details):

- [ ] **Name-based joint & actuator mapping**: Never hardcode array indices; build explicit `policy_idx ↔ joint_id ↔ actuator_id` maps (preventing DFS vs. BFS joint-order bugs).
- [ ] **Consistent observation contract & frame signs**: Check `wxyz / xyzw` quaternion ordering, body-frame angular velocity, upright projected gravity `[0, 0, -1]`, horizontal local-frame reference transforms, and bake `EmpiricalNormalization` / `VecNormalize` statistics into the ONNX graph.
- [ ] **Single-frame numerical contract**: Verify `max |a_torch - a_onnx| < 1e-5` on fixed test batches (for reference, the Unitree G1 stateless LSTM ONNX export measured `max_err = 1.19e-6` at `127 KB`).
- [ ] **Exact control period & PD alignment**: Confirm physics timestep, `decimation` (e.g., `50 Hz`), `kp / kd`, non-uniform `action_scale`, and torque limits `ctrlrange` match term by term.
- [ ] **Reset completeness & anti-fake-recovery**: Clear `last_action`, phase counters, and LSTM hidden states `h / c` on reset, call `mj_forward` before building the first observation, and disable delayed resets when evaluating stand-up or limit pushes.
- [ ] **Safety guardrails & fault protection**: Enable `nan_state` checks, software E-stops for tilt/overspeed/torque saturation, and DDS communication timeout watchdogs.
- [ ] **Multi-command & directional push regression**: Cover forward, backward, lateral, in-place turn, standstill, plus sagittal and coronal pushes (run `npm run check:simulation` for in-repo simulation verification).

### Direct In-Repo Practice Entry Points \{#仓库内可直接延伸的实战入口}

- **General WBC foundations & physics-alignment frontier**: [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier: HOVER, ExBody2, ASAP, and GEAR-SONIC](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) (multi-mode command masking distillation, keypoint/velocity decoupling, simulation-side delta-action alignment, and FSQ unified motion token space)
- **Whole-body teleoperation, closed-loop drift correction & HOI frontier**: [Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video: OmniH2O, TWIST/TWIST2, AMO, CLONE, and HDMI](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) (progression from MoCap studios to portable VR/MR closed-loop & active viewpoints to teleoperation-free monocular video HOI, selection matrix, and drift/instability troubleshooting)
- **Perceptive parkour & compliant upper-body interaction frontier**: [Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier: Extreme Parkour, PHP, GentleHumanoid, and KungfuBot/PBHC](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) (privileged scandots & soft-penetration depth-vision parkour, motion-matching chaining, physics-adaptive highly dynamic whole-body tracking, and shoulder-elbow-wrist spring-based impedance compliant safe interaction)
- **Simplified periodic phase tracking**: [Unitree G1 locomotion overview](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) (12-DoF 47D observation + `T = 0.8 s` phase encoding + stateless LSTM ONNX deployment) · [Reward decomposition](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese) · [AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese)
- **MoCap-free curriculum learning**: [MicroDuck 12-step wall-jump curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese) (chaining run, jump, roll, and a `5 cm` low wall, with `PPOWithSymmetry` mirror loss and midroll reverse curriculum to escape the 180°–220° supine potential well)
- **Dynamic balance & residual baseline**: [Bipedal dynamic balance and disturbance rejection](/docs/practices/humanoid/balance-control/placeholder) · [Petoi Quaddle residual PPO foundations](/docs/practices/quadruped/quaddle-mujoco/residual-ppo)
- **Cross-simulator verification toolchain**: [Flamingo ONNX export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese) · [Sim2Sim verification practical guide](/docs/practices/quadruped/sim2sim/placeholder)
- **Upper-body bimanual & whole-body manipulation frontier**: [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier (ALOHA / Helix / DexVLA)](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Chapter 16: Egocentric Human Video Transfer & Large-Scale Real-Robot Data (EgoHumanoid / AgiBot World)](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Zero-setup browser playground**: Open the [online simulation lab](/simulation) and press `P` on **Unitree G1 / H1 / H1-2 / MicroDuck** to test closed-loop push recovery live.
