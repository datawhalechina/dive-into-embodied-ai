---
title: "Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video: OmniH2O, TWIST/TWIST2, AMO, CLONE, and HDMI"
sidebar_position: 5
displayed_sidebar: practicesHumanoidSidebar
description: "A systematic breakdown of three input-modality paradigms for humanoid whole-body teleoperation and human-object interaction (HOI): MoCap-studio high-fidelity imitation (TWIST), portable VR/MR closed-loop control and active viewpoints (OmniH2O / TWIST2 / AMO / CLONE), and teleoperation-free monocular human video (HDMI), including conceptual equations, an engineering selection matrix, long-horizon drift and contact-instability troubleshooting, and safety/compute boundaries."
---

# Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video: OmniH2O, TWIST/TWIST2, AMO, CLONE, and HDMI

In [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) and [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier](/docs/practices/humanoid/motion-tracking/wbc-foundation-models), we established the **single-clip motion-tracking substrate** and **general-purpose whole-body control (WBC) architectures** (HOVER / ExBody2 / ASAP / GEAR-SONIC). Yet once the engineering goal moves from "tracking a reference motion stably in simulation" to "**getting a physical humanoid to walk several meters reliably, crouch to pick objects off the floor, push open doors or carry boxes, and continuously collect high-quality demonstrations at low cost**," teams quickly run into three system-level bottlenecks:

1. **Collection infrastructure vs. scalability**: Professional optical motion-capture (MoCap) studios (such as OptiTrack) deliver high accuracy and bounded latency, but they are fixed to a room, expensive, and hard to deploy across hundreds of home or industrial sites. Dropping the MoCap studio in favor of portable VR/MR often sacrifices full-body lower-limb coordination.
2. **Long-horizon open-loop drift and visual occlusion**: Driving a humanoid open-loop from relative headset poses lets tiny foot-slip and heading errors integrate over several meters; meanwhile, fixed-viewpoint cameras suffer severe self-occlusion during crouching, turning, and bimanual manipulation, forcing the operator to work blind.
3. **Teleoperation throughput ceiling and contact-rich interaction (HOI)**: Even with smooth teleoperation, every long-horizon interaction trajectory still requires a human wearing hardware in real time. Can we bypass that real-time teleoperation bottleneck altogether by transferring whole-body **human-object interaction (HOI)** skills directly from unconstrained monocular human videos?

Centered on six representative systems—**OmniH2O**, **TWIST**, **TWIST2**, **AMO**, **CLONE**, and **HDMI**—this guide traces how humanoid whole-body teleoperation and HOI evolve along three input-modality tracks: "**MoCap studio → portable VR/MR closed-loop & active viewpoints → teleoperation-free monocular human video**." It provides conceptual equations, a multi-dimensional engineering selection matrix, a long-horizon drift and contact-instability troubleshooting table, and explicit safety and compute boundaries.

> [!NOTE]
> This guide is a **pure literature and open-source repository synthesis** (not local GPU training or physical-robot reproduction by this repository). The mathematical equations serve to **unify instructional notation and clarify each line of work's core mechanism conceptually**; always consult the original arXiv papers and official open-source repositories for exact tensor dimensions, network architectures, hyperparameters, and reward weights.

---

## 1. Evolution Roadmap and Three Input-Modality Paradigms \{#evolution-and-modalities}

```mermaid
flowchart LR
    subgraph M1["Modality A: MoCap Studio (High-Fidelity Baseline)"]
        TW["TWIST (CoRL 2025)<br/>arXiv:2505.02833<br/>Real-Time OptiTrack + GMR Retargeting<br/>+ Future-Frame Privileged Distillation"]
    end

    subgraph M2["Modality B: Portable VR/MR Closed-Loop & Active View (Scaling Beyond MoCap Studios)"]
        OH["OmniH2O (CoRL 2024)<br/>arXiv:2406.08858<br/>Universal Human Kinematic Interface<br/>VR / RGB / Language (GPT-4o)"]
        AMO["AMO (RSS 2025)<br/>arXiv:2505.03738<br/>Trajectory Optimization + RL Adapter<br/>Expands Deep Squat & Pick Workspace"]
        CL["CLONE (CoRL 2025)<br/>arXiv:2506.08931<br/>MoE Whole-Body Policy + LiDAR Odometry<br/>Closed-Loop Drift Suppression"]
        TW2["TWIST2 (2025 Preprint)<br/>arXiv:2511.02832<br/>PICO 4 Ultra + Custom 2-DoF Active Neck<br/>+ Hierarchical Visuomotor Policy"]
    end

    subgraph M3["Modality C: Monocular Human Video (Teleop-Free HOI)"]
        HD["HDMI (2025 Preprint)<br/>arXiv:2509.16757<br/>Monocular RGB Human-Object Reconstruction<br/>+ Unified Object Rep / Residual / Contact Reward"]
    end

    OH --> TW
    TW --> TW2
    OH --> CL
    OH --> AMO
    OH --> HD
    TW2 --> DATA["Large-Scale Egocentric Embodied Datasets<br/>& Autonomous Hierarchical VLA / Visuomotor Policies"]
    CL --> DATA
    HD --> DATA
```

| Input Modality Stage | Typical Sensing & Facility Prerequisites | Representative Systems | Core Strength | Primary Engineering Bottleneck |
| :--- | :--- | :--- | :--- | :--- |
| **Modality A: Professional Optical MoCap Studio** | Fixed multi-camera IR array, reflective markers, suit calibration | **TWIST** | High-rate, low-noise human pose capture; ideal for probing the upper bound of whole-body imitation controllers | Immobile venue, high facility cost, difficult to scale across distributed sites |
| **Modality B: Portable VR/MR Closed-Loop & Active Viewpoint** | Consumer headsets/controllers (e.g., PICO 4 Ultra, Apple Vision Pro), optional active-neck stereo camera or onboard LiDAR | **OmniH2O**, **AMO**, **CLONE**, **TWIST2** | Breaks free from MoCap studios; supports multi-room loco-manipulation, occlusion-clearing active viewpoints, and scalable collection | Headset occlusion/dropouts, wireless video-stream latency, open-loop long-horizon drift, and morphology mismatch |
| **Modality C: Monocular Human Video** (teleop-free) | Unconstrained monocular RGB video with offline reconstruction/segmentation pipelines | **HDMI** | Zero physical robot or wearable hardware needed at capture time; reuses real human-object interaction videos directly | Monocular depth ambiguity, occlusion, and missing contact forces—requiring simulation-side interaction rewards and residual mechanisms |

---

## 2. System-by-System Breakdown \{#six-systems-breakdown}

### 2.1 OmniH2O: Universal Kinematic Pose Interface and Multi-Modal Teleoperation \{#omnih2o}

- **Primary source**: *OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*, **CoRL 2024** ([arXiv:2406.08858](https://arxiv.org/abs/2406.08858)), by Tairan He, Zhengyi Luo, Xialin He, Wenli Xiao, Chong Zhang, Weinan Zhang, Kris Kitani, Changliu Liu, and Guanya Shi (CMU, Shanghai Jiao Tong University, and collaborators). Project page: [omni.human2humanoid.com](https://omni.human2humanoid.com) · Open-source repo: [LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid).
- **Core mechanism**: OmniH2O abstracts **human kinematic pose** as a universal control interface so a single low-level whole-body controller seamlessly accepts **real-time VR headset teleoperation, ordinary RGB camera pose estimation, natural-language/voice commands** (e.g., via foundation models such as GPT-4o), and autonomous policies learned from human demonstrations.
- **Training pipeline (conceptual formulation)**: After retargeting and augmenting large-scale human motion data, the system applies **privileged teacher–student RL distillation**: a simulation teacher $\pi_T$ uses full privileged physical state and dense tracking references to distill whole-body balance and dexterous manipulation into a deployable student $\pi_S$ that observes only sparse onboard proprioception and target keypoints:

$$
\begin{equation}\label{eq:omnih2o-distill}
\min_{\theta}\; \mathbb{E}_{\tau \sim \pi_S}\Bigl[
  \bigl\|
    \pi_S\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{g}_t^{\text{kin}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{g}_t^{\text{full}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

Equation $\eqref{eq:omnih2o-distill}$ gives the conceptual mechanism: $\mathbf{g}_t^{\text{kin}}$ is the sparse human kinematic target (such as head, hand, and key joint poses) unified across VR, RGB, or high-level planners, while $\mathbf{s}_t^{\text{prop}}$ and $\mathbf{h}_t^{\text{hist}}$ denote onboard proprioception and observation history.

- **Validation platform & open-source release**: Demonstrated whole-body loco-manipulation on a full-size **Unitree H1** equipped with dexterous hands (e.g., Inspire Hands), alongside the open-source **OmniH2O-6** dataset spanning 6 everyday whole-body control tasks.
- **Boundaries & connections**: OmniH2O established the paradigm of unifying teleoperation and autonomy through a human kinematic pose interface; its downstream deployment stack connects naturally with [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) and this repository's [Next-Generation WBC Foundation Models](/docs/practices/humanoid/motion-tracking/wbc-foundation-models).

### 2.2 TWIST: High-Fidelity MoCap-Studio Imitation and Future-Frame Privileged Distillation \{#twist}

- **Primary source**: *TWIST: Teleoperated Whole-Body Imitation System*, **CoRL 2025** ([arXiv:2505.02833](https://arxiv.org/abs/2505.02833)), by Yanjie Ze, Zixuan Chen, João Pedro Araújo, Zi-ang Cao, Xue Bin Peng, Jiajun Wu, and C. Karen Liu (Stanford University and Simon Fraser University). Open-source repo: [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST).
- **Core mechanism**: TWIST focuses on a **tightly coupled unified whole-body neural controller**: inside a MoCap studio, **OptiTrack** (e.g., `120 Hz`) captures full-body human motion in real time, online General Motion Retargeting (**GMR**) maps it to robot reference targets, and a single neural policy coordinates bipedal walking, crouching, whole-body manipulation, and expressive dynamic motions simultaneously.
- **Future-frame privileged distillation (RL+BC whole-body imitation control)**: During live teleoperation, the robot cannot see what the human operator will do next; in simulation, however, the teacher policy $\pi_T$ can directly observe **privileged future reference frames** $\mathbf{r}_{t+1:t+H}^{\text{ref}}$ and ground-truth physical state to anticipate CoM shifts and foot placement. Using a hybrid **RL + Behavior Cloning (BC)** privileged distillation objective, TWIST compresses this foresight into a causal student policy $\pi_S$ that relies only on history:

$$
\begin{equation}\label{eq:twist-privilege}
\mathcal{L}_{\text{TWIST}}(\theta)
= \mathcal{L}_{\text{RL}}(\pi_\theta)
+ \lambda_{\text{BC}}\,\mathbb{E}\Bigl[
  \bigl\|
    \pi_\theta\bigl(\mathbf{o}_t^{\text{causal}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{r}_t^{\text{ref}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{r}_{t:t+H}^{\text{ref}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

Equation $\eqref{eq:twist-privilege}$ presents the mechanism conceptually: keeping $\mathcal{L}_{\text{RL}}$ prevents pure offline cloning from diverging under physical contact mismatches, while the $\lambda_{\text{BC}}$ term injects the teacher's smooth gait-transition and CoM-anticipation priors into the real-time student network.

- **Hardware & repository clues**: Primarily validated on **Unitree G1** (`29-DoF` body; the public repository documents `23` active DoF in the low-level tracking controller). [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) provides teacher/student training scripts, `sim2sim` verification scripts, and a `sim2real` deployment entry point built on `unitree_sdk2_python`.
- **Core limitation**: Heavy reliance on fixed OptiTrack studios restricts cross-site deployment and parallel multi-operator data collection—motivating the follow-up system **TWIST2**.

### 2.3 TWIST2: Portable MoCap-Free Collection, Active 2-DoF Robotic Neck, and Hierarchical Visuomotor Policies \{#twist2}

- **Primary source**: *TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System* (2025 arXiv preprint, [arXiv:2511.02832](https://arxiv.org/abs/2511.02832)), by Yanjie Ze, Siheng Zhao, Weizhuo Wang, Angjoo Kanazawa, Rocky Duan, Pieter Abbeel, Guanya Shi, Jiajun Wu, and C. Karen Liu (Amazon FAR, Stanford, USC, UC Berkeley, and CMU). Project page: [yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · Open-source repo: [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · Dataset: [twist-data.github.io](https://twist-data.github.io).
- **Core hardware & architecture (strict cost attribution)**:
  1. **PICO 4 Ultra VR whole-body tracking**: Replaces the OptiTrack MoCap studio to capture real-time whole-body human motion portably;
  2. **Custom active 2-DoF robotic neck (~`$250`)**: Uses **Dynamixel `XC330-T288`** actuators for active yaw and pitch head rotation carrying a stereo camera (such as a ZED Mini), streaming egocentric stereo vision back to the operator to eliminate severe self-occlusion during crouching and reaching;
  3. **Hierarchical autonomous visuomotor policy**: Trains hierarchical visuomotor policies on the collected egocentric whole-body demonstrations—a low-level `50 Hz` motion tracker stabilizes Unitree G1 execution while a high-level visuomotor policy uses egocentric images to autonomously perform dexterous manipulation and dynamic kicking tasks.

:::warning[Cost-Scope Reminder: ~$250 Covers Only the Custom Active 2-DoF Robotic Neck]
When citing TWIST2's published hardware figure, keep the scope strictly accurate: **`~$250` refers solely to the custom 2-DoF robotic neck component** and **excludes** the PICO 4 Ultra VR headset, stereo camera (e.g., ZED Mini), end-effectors/hands, and the **Unitree G1** humanoid robot itself. Always budget a complete lab BOM separately (see also [Hardware Ch. 1: Actuators, Teleoperation & Bus Selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)).
:::

- **Paper-reported throughput & repository clues**: The paper abstract reports collecting **100 demonstrations in ~15 minutes** (an abstract-reported figure, **not locally reproduced**; consult the paper for task definitions and operator proficiency). The official [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) repository structures pipeline scripts including `teleop.sh` (teleoperation & collection), `train.sh` (general tracker and visuomotor policy training), `eval.sh`, and `sim2real.sh`.

### 2.4 AMO: Coupling Trajectory Optimization and RL for Hyper-Dexterous Workspaces \{#amo}

- **Primary source**: *AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*, **RSS 2025** ([arXiv:2505.03738](https://arxiv.org/abs/2505.03738)), by Jialong Li, Xuxin Cheng, Tianshu Huang, Shiqi Yang, Ri-Zhao Qiu, and Xiaolong Wang (UC San Diego / OpenTeleVision ecosystem). Open-source repo: [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO).
- **Core pain point & insight**: Standard RL policies trained purely on MoCap datasets suffer from **data distribution bias**—when commanded into out-of-distribution (O.O.D.) whole-body targets such as deep squats, extreme forward leans, or low ground picks, pure imitation policies frequently collapse, stumble, or refuse to crouch, severely shrinking the robot's usable manipulation workspace.
- **Core mechanism (conceptual formulation)**: AMO couples **sim-to-real RL** with **trajectory optimization (TO)** to build a hybrid dataset and introduces an **adaptive module / adapter** (such as an MLP adaptation network) that maps high-level whole-body teleoperation commands (compatible with the `OpenTeleVision/TeleVision` immersive VR stack) into dynamically consistent whole-body references executed zero-shot by the low-level RL policy:

$$
\begin{equation}\label{eq:amo-hybrid}
\mathbf{u}_t^{\text{ref}} = \operatorname{Adapter}_\phi\bigl(\mathbf{c}_t^{\text{wb}},\; \mathbf{s}_t^{\text{prop}}\bigr),
\qquad
\mathbf{a}_t = \pi_\theta\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{u}_t^{\text{ref}}\bigr)
\end{equation}
$$

Equation $\eqref{eq:amo-hybrid}$ captures this two-tier division of labor conceptually: $\mathbf{c}_t^{\text{wb}}$ encodes hyper-dexterous whole-body commands (torso height, pitch angle, root velocity, and dual end-effector poses); trajectory optimization supplies dynamically feasible poses right up to balance limits, while $\operatorname{Adapter}_\phi$ mitigates hybrid training distribution bias and generalizes in real time to unseen O.O.D. pose combinations.

- **Hardware & repository clues**: Validated in simulation (MuJoCo) and on a physical **Unitree G1** (29-DoF) for deep squats, deep torso bending, and ground-level picking. [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) provides model interaction, MuJoCo simulation, and policy deployment code, integrating naturally with the [Open-TeleVision](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-paradigms) active stereo teleoperation stack.

### 2.5 CLONE: MoE Whole-Body Policy and LiDAR Odometry Closed-Loop Drift Correction \{#clone}

- **Primary source**: *CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*, **CoRL 2025** ([arXiv:2506.08931](https://arxiv.org/abs/2506.08931)), by Yixuan Li, Yutang Lin, Jieming Cui, Tengyu Liu, Wei Liang, Yixin Zhu, and Siyuan Huang (Beijing Institute of Technology, BIGAI, and Peking University). Project page: [humanoid-clone.github.io](https://humanoid-clone.github.io/) · Open-source repo: [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE).
- **Core pain points**: Early portable VR/MR teleoperation systems suffered from two structural flaws: (1) **decoupling upper and lower body control** for walking stability sacrificed natural whole-body coordination such as bending down to pick objects off the floor; (2) **running open-loop** without global robot position feedback inevitably accumulated severe position and heading drift over long-horizon, multi-meter locomotion.
- **Two core mechanisms (conceptual formulation)**:
  1. **Mixture-of-Experts (MoE) unified whole-body policy**: Taking only minimal inputs from a commercial MR headset (such as Apple Vision Pro via `VisionProTeleop`)—namely **3D head position and 6D hand poses**—CLONE distills a teacher–student **MoE-gated whole-body policy** that dynamically blends expert sub-networks according to locomotion and manipulation state, preserving both walking stability and deep-crouch object picking.
  2. **LiDAR odometry closed-loop drift correction**: Integrating onboard LiDAR-inertial odometry (the official repository ecosystem integrates **`FAST_LIO`**), the measured global position estimate $\hat{\mathbf{p}}_t^{\text{lio}}$ is fed back into the reference error loop to suppress cumulative drift over multi-meter trajectories:

$$
\begin{equation}\label{eq:clone-closed-loop}
\mathbf{e}_t^{\text{root}} = \mathbf{p}_t^{\text{mr,ref}} - \hat{\mathbf{p}}_t^{\text{lio}},
\qquad
\mathbf{a}_t = \sum_{i=1}^{K} g_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)\,
  \pi_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)
\end{equation}
$$

Equation $\eqref{eq:clone-closed-loop}$ illustrates the mechanism conceptually: $\mathbf{e}_t^{\text{root}}$ upgrades open-loop velocity/pose tracking into **closed-loop global position correction**, while gating weights $g_i$ ($\sum_i g_i = 1$) and expert policies $\pi_i$ span walking, turning, crouching, and ground picking.

- **Open-source ecosystem clues**: Uses **PHC** for reference motion retargeting over an augmented AMASS-derived dataset; [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) includes `RoboVerse` integration notes, checkpoints, and training/inference workflows targeting **Unitree G1**.

### 2.6 HDMI: Teleoperation-Free Monocular Human Video and Contact-Rich HOI Co-Tracking \{#hdmi}

- **Primary source**: *HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos* (2025 arXiv preprint, [arXiv:2509.16757](https://arxiv.org/abs/2509.16757)), by Haoyang Weng, Yitang Li, Nikhil Sobanbabu, Zihan Wang, Zhengyi Luo, Tairan He, Deva Ramanan, and Guanya Shi (CMU LeCAR Lab). Project page: [hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · Open-source repo: [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI).
- **Core positioning**: While the first five systems focus on how to **teleoperate** humanoids with lower cost, lower drift, or stronger coordination, **HDMI** (*HumanoiD iMitation for Interaction*) steps outside the teleoperation collection loop entirely—learning contact-rich **human-object interaction (HOI)** whole-body skills (such as pushing open doors to walk through or carrying boxes) directly from **unconstrained monocular RGB human demonstration videos**.
- **Pipeline and three key design choices**: HDMI first extracts 3D human and object trajectories from monocular video and retargets them into structured motion clips (the repo uses the `motion.npz` format), then trains a **robot–object co-tracking RL policy** in physics simulation. The paper abstract highlights three key mechanisms to overcome missing contact dynamics and scarce interaction data in video reconstructions:
  1. **Unified Object Representation**: Encodes object state uniformly across varied geometries and interaction semantics;
  2. **Residual Action Space**: Superimposes bounded residual exploration over the nominal reference action to stabilize difficult poses and contact adjustments (compare the residual structure intuition in [Motion Tracking §5.1](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real));
  3. **General Interaction / Contact Reward**: Compensates for interpenetration, floating, and missing contact forces in monocular video reconstructions by explicitly rewarding sustained physical contact and object-goal completion.

$$
\begin{equation}\label{eq:hdmi-co-tracking}
r_t^{\text{HOI}} = w_{\text{rob}}\, r_{\text{track}}^{\text{rob}}(\mathbf{s}_t^{\text{rob}}, \mathbf{s}_t^{\text{rob,ref}})
+ w_{\text{obj}}\, r_{\text{track}}^{\text{obj}}(\mathbf{s}_t^{\text{obj}}, \mathbf{s}_t^{\text{obj,ref}})
+ w_{\text{int}}\, r_{\text{interaction}}(\mathbf{p}_t^{\text{hand/body}}, \mathcal{O}_t, c_t^{\text{contact}})
- \mathcal{R}_{\text{reg}}
\end{equation}
$$

Equation $\eqref{eq:hdmi-co-tracking}$ formalizes the intuition conceptually: maximizing kinematic robot tracking $r_{\text{track}}^{\text{rob}}$ alone often yields "air-miming" where the robot waves near a door or box without moving it; adding object tracking $r_{\text{track}}^{\text{obj}}$ and contact interaction $r_{\text{interaction}}$ lets RL synthesize the unobservable interaction forces inside the physics simulator.

- **Hardware & repository clues**: Demonstrated zero-shot Sim2Real deployment on **Unitree G1** for tasks including door traversal and box manipulation. [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) is built on **Isaac Sim / Isaac Lab** with composable MDP components, Hydra configs, `tensordict`, and `torchrl` pipelines.

---

## 3. Multi-Dimensional Engineering Selection Matrix \{#selection-matrix}

The matrix below compiles only verifiable public facts from each paper's arXiv abstract, official project page, and GitHub repository; **incompatible cross-paper metrics or unverified MPJPE, end-to-end latency, and hardware success rates are never fabricated or stitched together**:

| Comparison Dimension | **OmniH2O** | **TWIST** | **TWIST2** | **AMO** | **CLONE** | **HDMI** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Paper / Venue / Repo** | [arXiv:2406.08858](https://arxiv.org/abs/2406.08858) (CoRL 2024)<br/>[LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid) | [arXiv:2505.02833](https://arxiv.org/abs/2505.02833) (CoRL 2025)<br/>[YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) | [arXiv:2511.02832](https://arxiv.org/abs/2511.02832) (2025 Preprint)<br/>[amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) | [arXiv:2505.03738](https://arxiv.org/abs/2505.03738) (RSS 2025)<br/>[OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) | [arXiv:2506.08931](https://arxiv.org/abs/2506.08931) (CoRL 2025)<br/>[humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) | [arXiv:2509.16757](https://arxiv.org/abs/2509.16757) (2025 Preprint)<br/>[LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) |
| **Input Modality & External Deps** | Universal kinematic pose interface (VR / RGB camera / language + GPT-4o) | OptiTrack optical MoCap studio (real-time marker stream) | **PICO 4 Ultra** VR + custom **active 2-DoF robotic neck** + stereo camera | Whole-body commands (integrates with `OpenTeleVision` VR stack) | Commercial MR headset (3D head + 6D hands) + onboard **LiDAR** (`FAST_LIO`) | **Unconstrained monocular RGB human video** (teleop-free) |
| **Core Policy & Alignment Mechanism** | Privileged teacher → sparse-sensor student distillation; universal kinematic interface | Online GMR retargeting + future-frame privileged teacher → RL+BC student | `50 Hz` whole-body tracker + hierarchical autonomous visuomotor policy | **Trajectory optimization + RL** hybrid data and real-time adapter (O.O.D. resilience) | **MoE-gated whole-body policy** + closed-loop global position drift correction | **Robot–object co-tracking** (unified object rep + residual action + contact reward) |
| **Hardware & Cost Boundary** | Unitree H1 (with dexterous hands) | Unitree G1 (29-DoF body; public tracker controls 23-DoF) | Unitree G1 (`~$250` applies **strictly** to the custom 2-DoF `XC330-T288` neck, excluding VR/camera/robot) | Unitree G1 (29-DoF, MuJoCo + real hardware) | Unitree G1 (requires onboard LiDAR / odometry support) | Unitree G1 (zero-shot HOI such as door traversal / box carrying) |
| **Primary Bottleneck Solved** | Unifies multi-modal human inputs and dexterous autonomy | High-fidelity tightly coupled whole-body imitation baseline | Eliminates MoCap studio; adds egocentric occlusion-free vision and high collection throughput | Mitigates MoCap bias and expands deep-squat / extreme-reach workspace | Suppresses long-horizon open-loop drift while preserving whole-body coordination | Bypasses live teleoperation to learn contact-rich HOI from video |
| **Data Scale / Autonomy Readiness** | Releases **OmniH2O-6** (6 everyday tasks) | High-fidelity demos, venue-bound to MoCap studio | **High** (abstract reports ~100 demos in 15 min, not locally reproduced; paired [twist-data](https://twist-data.github.io)) | Medium (focused on hyper-dexterous control base & workspace expansion) | Medium–high (focused on long-horizon scene-interaction fidelity) | **Very high potential** (reuses in-the-wild video, requires sim RL training per skill) |

> **Why does the table omit an MPJPE, latency, or hardware success-rate leaderboard?** These six works span H1 and G1 platforms, MoCap studios and markerless VR, monocular video reconstruction and LiDAR closed-loop hardware, with completely different task suites, path lengths, timing definitions, and safety rigging. Stitching heterogeneous numbers into a cross-paper leaderboard actively misleads engineering choices—always inspect the experimental sections of each arXiv paper directly.

```mermaid
flowchart TD
    Q{"What is your primary project constraint?"}
    Q -->|"Already have an OptiTrack MoCap studio; need a high-fidelity whole-body baseline"| T1["TWIST (GMR + Future-Frame Privileged Distillation)"]
    Q -->|"No MoCap studio; want portable, scalable egocentric data collection"| T2["TWIST2 (PICO 4 Ultra + Active 2-DoF Robotic Neck)"]
    Q -->|"Long-horizon walking + ground picking; worried about open-loop drift"| C1["CLONE (MoE + FAST_LIO Closed-Loop Drift Correction)"]
    Q -->|"Need deep squats / extreme bending beyond standard MoCap distributions"| A1["AMO (Trajectory Optimization + RL Adapter)"]
    Q -->|"One controller interface across VR, plain RGB, and LLM planners"| O1["OmniH2O (Universal Kinematic Interface + OmniH2O-6)"]
    Q -->|"No teleop rig; want contact-rich HOI (doors/boxes) from human video"| H1["HDMI (Monocular Human-Object Reconstruction + Contact Reward)"]
```

---

## 4. Long-Horizon Drift and Contact-Instability Troubleshooting Checklist \{#drift-and-contact-failures}

When whole-body teleoperation and HOI policies move from simulation onto real hardware, the most frequent failures are rarely "the robot cannot stand at all"; they are **slow drift, sudden step jumps, and contact instability**. The table below catalogs seven high-frequency failure modes and how to isolate them:

| Failure Symptom | Typical Causal Chain | Diagnostic & Isolation Method | Engineering Mitigation |
| :--- | :--- | :--- | :--- |
| **Long-horizon position & yaw drift** | Under open-loop relative velocity/pose following, micro foot slip and IMU yaw drift integrate over time | Log reference root trajectories alongside external ground-truth or LiDAR odometry; inspect `Δx / Δy / Δyaw` slope per meter walked | Introduce **CLONE-style closed-loop position feedback** (e.g., onboard `FAST_LIO`), or add periodic visual relocalization anchors in local workspaces |
| **Violent arm whip on VR/MR occlusion or dropout** | Hands/controllers leave headset FoV or jump during relocalization, feeding a large step directly into the policy or IK | Monitor frame-to-frame pose delta `‖Δp‖ / ‖Log(ΔR)‖` and frame age against motor torque spikes | Enable **damped least-squares IK** (DLS) + per-tick angular velocity clamping (see [Hardware §2.2](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-matrix)) and smooth freeze on frame-age timeout |
| **Operator overshoot from active-neck / video latency** | Stereo encode–wireless–headset decode lag combines with neck-servo phase lag, causing repeated back-and-forth grasp corrections | Timestamp camera capture, encoding, headset display, and command return with monotonic clocks; inspect Wi-Fi packet loss and queue jitter | Reduce unnecessary resolution/buffering queues, isolate the teleop wireless band, and rate-limit/smooth active-neck tracking commands |
| **Forward pitch collapse or joint-limit hits in deep squats** | Human stature/limb ratios mismatch the robot, or target poses leave the training MoCap distribution | Check retargeted joint margin `min(q - q_min, q_max - q)` and whether projected CoM crosses the front edge of the support polygon | Enforce self-collision and joint-limit constraints in online retargeting; use **AMO-style trajectory optimization** to expand training coverage for deep squats and low picks |
| **Video-learned HOI "air-miming" or object clipping/drop** | Monocular RGB reconstruction suffers depth ambiguity and occlusion jumps, so hand-object contact was never solid in the reference | Plot end-effector-to-object surface distance and contact-force impulses during simulation playback to check if the policy only chases kinematics in empty air | Use **HDMI-style robot–object co-tracking**, residual action space, and general interaction contact rewards; prune severely clipping clips in offline curation |
| **Jitter during MoE gating or skill transitions** | Extreme commands sit on the boundary between experts, causing gating weights to chatter rapidly between control ticks | Log per-tick expert weights $g_i(t)$ alongside first-order action differences `action_rate` to verify whether jitter locks onto gating flips | Add `action_rate / dof_acc` smoothness penalties in training, and apply light low-pass filtering or hysteresis buffering to gating inputs at deployment |
| **Rapid arm swings or heavy box loads topple lower-body balance** | Decoupled upper/lower control treats arms and payloads as unmodeled disturbances, and reaction angular momentum causes stance-foot slip | Inspect upper-body angular momentum rate alongside stance-foot tangential slip speed to confirm yaw twist aligns with arm acceleration peaks | Switch to a unified whole-body or hierarchical WBC policy; if staying decoupled, expose upper-body states and randomize payload mass in lower-body training |

---

## 5. VR/Hardware Safety E-Stop Guardrails, Collection Boundaries, and GPU Compute Tiers \{#safety-and-compute-boundaries}

### 5.1 Physical E-Stop, Software Guardrails, and Operator Safety Boundaries \{#safety-guardrails}

Unlike small tabletop arms, full-size or mid-size humanoids during teleoperation operate in **close physical proximity to humans**, while an operator wearing a VR/MR headset has **severely degraded peripheral situational awareness**. Before any physical hardware bringup, verify all five guardrails below (see [Physical Safety Engineering and Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) for electrical, brake, and FTA details):

- [ ] **Two-person operation & hardwired E-stop (STO)**: An operator wearing a VR/MR headset must **never run hardware alone**; a dedicated safety spotter with an unobstructed line of sight must hold a hardwired E-stop / Safe Torque Off (STO) switch cutting power bus directly.
- [ ] **Overhead safety gantry / belay harness**: Keep an overhead belay tether engaged—with clear fall-envelope floor space—whenever testing deep squats or extreme bends (AMO/CLONE), dynamic kicks (TWIST2), or door/box HOI (HDMI).
- [ ] **Link-loss watchdog & smooth freeze**: If VR tracking, UDP/DDS telemetry, the active neck, or `FAST_LIO` odometry times out, the controller must **immediately stop chasing new step jumps** and hold smoothly or transition into safe soft-damping zero-torque mode—never snap on reconnection.
- [ ] **Odometry degradation monitoring**: When relying on LiDAR odometry (such as `FAST_LIO` in CLONE), monitor point-cloud registration residuals and frame rate near glass curtain walls, featureless corridors, or dense moving crowds so odometry outliers cannot corrupt closed-loop position correction.
- [ ] **Soft joint limits & velocity/torque clamps**: Enforce hard clamping across retargeting, IK, and low-level servos, keeping software limits inset from mechanical hard stops; jog each axis individually under low torque limits to confirm polarity and zero offsets before standing.

### 5.2 Hardware Collection Prerequisites and GPU Compute Tiers \{#compute-and-data-tiers}

| Resource Tier | Typical Hardware | Practical Learning & Validation Scope | What to Avoid Forcing |
| :--- | :--- | :--- | :--- |
| **Tier 1: CPU-Only / Laptop** | No discrete GPU; browser & Python | Study the six systems' mechanisms and selection matrix; push-test G1/H1/H1-2 in the [Online Simulation Lab](/simulation); run the [LIPM Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox) for CoM and disturbance intuition | Large-scale Isaac Lab / MuJoCo whole-body RL training |
| **Tier 2: Single-GPU Workstation (16–24 GB VRAM)** | RTX 4080 / 4090 class | Reproduce single-skill `sim2sim` checks, debug `GMR` retargeting and `AMO` / `TWIST` / `TWIST2` inference/deployment clients, run small-scale `HDMI` smoke tests | Full retraining of multi-skill large MoE or visuomotor foundation policies |
| **Tier 3: Lab Multi-GPU Node (4–8× GPUs)** | A100 / H100 / H200 class | Train full single/multi-task teacher–student whole-body distillation, parallel **HDMI** interaction skills, and **TWIST2** hierarchical visuomotor policies | Reproducing industrial-scale multi-hundred-hour foundation pretraining from scratch |
| **Tier 4: Physical Humanoid + Collection Rig** | Real humanoid (e.g., Unitree G1 / H1) + gantry + sensor suite | **TWIST** (requires OptiTrack studio), **TWIST2** (PICO 4 Ultra + custom active 2-DoF neck & stereo camera), **CLONE** (MR headset + onboard LiDAR), **HDMI** (monocular video capture + zero-shot hardware check) | Stepping onto the floor at full speed while skipping Sim2Sim gates and suspended checks |

### 5.3 Transparency Notice: Pure Literature Synthesis and Verification Boundaries \{#validation-boundary}

:::note[Transparency Notice: Verification Boundaries and Evidence Sources]
1. **Pure literature synthesis, not local repo reproduction**: All method descriptions, author and affiliation lists, open-source repositories, hardware setups, and published figures for OmniH2O, TWIST, TWIST2, AMO, CLONE, and HDMI (such as TWIST2's `~$250` custom active 2-DoF neck component cost and the abstract-reported "~100 demos in 15 minutes") are verified directly from public arXiv pages, official project pages, and GitHub repositories—**not locally reproduced or measured on this repository's GPUs, VR headsets, or physical humanoids**.
2. **Zero fabricated quantitative metrics**: This guide **neither contains nor fabricates** tracking errors (MPJPE / MPKPE), end-to-end teleoperation latencies in milliseconds, task success rates, or cross-system real-robot leaderboards.
3. **Hardware admission floor**: Before deploying any teleoperation or HOI policy onto a physical humanoid, pass all [seven Sim2Sim gates in Motion Tracking §6](/docs/practices/humanoid/motion-tracking/placeholder#practice) and the [pre-power-on safety checklist in Hardware §4](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety).
:::

---

## 6. Bidirectional In-Repo Links and Translation Status \{#internal-links}

- **Motion tracking & dynamic balance main track (trilingual)**: [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier (Extreme Parkour / PHP / GentleHumanoid / KungfuBot)](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [Bipedal Dynamic Balance and Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point Push-Recovery Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **Hardware, teleoperation & physical safety foundations (trilingual)**: [Actuators, Teleoperation & Bus Selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (comparing ALOHA / GELLO / SO-101 / UMI / Open-TeleVision, damped least-squares IK, and CAN-FD / EtherCAT bandwidth budgets) · [Physical Safety Engineering and Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Visuo-Tactile Sensing and Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation)
- **Upper-level bimanual & human-video transfer frontier (trilingual)**: [VLA Ch. 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Ch. 16: Egocentric Human Video Transfer and Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Cross-engine Sim2Sim practice comparison (trilingual)**: [Flamingo ONNX Export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)
- **In-repo humanoid hands-on & fallback pages** (the two tracks below are currently in Chinese; EN/IT pages automatically fall back to the Chinese source): [Unitree G1 Ch. 3: AMP, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) · [MicroDuck 12-Step Wall-Jump Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese)
- **Zero-setup live sandbox**: Open the [Online Simulation Lab](/simulation) to experience closed-loop push recovery directly on **Unitree G1 / H1 / H1-2 / MicroDuck**.

---

## 7. Primary Papers, Project Pages, and Open-Source Repositories \{#references}

1. He, T., Luo, Z., He, X., Xiao, W., Zhang, C., Zhang, W., Kitani, K., Liu, C., & Shi, G. (2024 / CoRL 2024). *OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*. [arXiv:2406.08858](https://arxiv.org/abs/2406.08858) · [omni.human2humanoid.com](https://omni.human2humanoid.com) · [LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid).
2. Ze, Y., Chen, Z., Araújo, J. P., Cao, Z.-A., Peng, X. B., Wu, J., & Liu, C. K. (2025 / CoRL 2025). *TWIST: Teleoperated Whole-Body Imitation System*. [arXiv:2505.02833](https://arxiv.org/abs/2505.02833) · [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST).
3. Ze, Y., Zhao, S., Wang, W., Kanazawa, A., Duan, R., Abbeel, P., Shi, G., Wu, J., & Liu, C. K. (2025). *TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System*. [arXiv:2511.02832](https://arxiv.org/abs/2511.02832) · [yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · [twist-data.github.io](https://twist-data.github.io).
4. Li, J., Cheng, X., Huang, T., Yang, S., Qiu, R.-Z., & Wang, X. (2025 / RSS 2025). *AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*. [arXiv:2505.03738](https://arxiv.org/abs/2505.03738) · [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO).
5. Li, Y., Lin, Y., Cui, J., Liu, T., Liang, W., Zhu, Y., & Huang, S. (2025 / CoRL 2025). *CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*. [arXiv:2506.08931](https://arxiv.org/abs/2506.08931) · [humanoid-clone.github.io](https://humanoid-clone.github.io/) · [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE).
6. Weng, H., Li, Y., Sobanbabu, N., Wang, Z., Luo, Z., He, T., Ramanan, D., & Shi, G. (2025). *HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos*. [arXiv:2509.16757](https://arxiv.org/abs/2509.16757) · [hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI).
