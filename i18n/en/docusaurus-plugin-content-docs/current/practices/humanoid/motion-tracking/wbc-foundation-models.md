---
title: "Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier: HOVER, ExBody2, ASAP, and GEAR-SONIC"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "A systematic breakdown of four frontier paradigms in humanoid whole-body control (WBC): HOVER multi-mode command-masking distillation, ExBody2 keypoint-velocity decoupling and automated dataset curation, ASAP two-stage delta-action physics alignment, and SONIC / GEAR-SONIC large-scale MoCap scaling with a unified FSQ motion token space."
---

# Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier: HOVER, ExBody2, ASAP, and GEAR-SONIC

In [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder), we built the core engineering stack spanning human motion-capture (MoCap) retargeting, Reference State Initialization (RSI), Gaussian tracking rewards, upper-lower-body coupling, and Sim2Sim verification. Yet once the goal shifts from "replaying a single clip" to "**a general-purpose humanoid that can walk, crouch, wave, dance, execute agile jumps, and perform language-driven whole-body loco-manipulation**," conventional single-task policies rapidly hit four structural bottlenecks:

1. **Fragmented command spaces**: Navigation favors root-velocity commands, upper-body manipulation favors joint angles or end-effector poses, and VR teleoperation favors 3D head-and-hand keypoints. Training a separate specialist policy per modality is hard to maintain and prevents seamless mode switching within an episode.
2. **Morphology mismatch and noisy data**: Directly imitating human global 3D keypoints easily causes falls due to mismatched link ratios, center-of-mass (CoM) locations, and torque limits; large MoCap collections also contain many physically infeasible clips.
3. **High-dynamic Sim2Real physics mismatch**: Aggressive domain randomization (DR) and manual system identification (SysID) struggle to capture gear backlash, compliance, complex friction, and actuator lag, causing phase lag or instability on agile skills.
4. **Interface gap between high-level VLAs and low-level 29-DoF actuators**: Asking a multi-billion-parameter Vision-Language-Action (VLA) model to regress high-rate whole-body joint angles directly easily destabilizes balance, motivating a compact, stable, cross-mode low-level motion representation.

This guide systematically breaks down **HOVER**, **ExBody2**, **ASAP**, and **SONIC / GEAR-SONIC**, examining how each tackles one of these four bottlenecks, together with their conceptual mathematical formulations, data/compute thresholds, transparent verification boundaries, and links to hands-on tracks in this repository.

---

## 1. Evolution Roadmap Overview \{#evolution-roadmap}

These four lines of work are not isolated; they progress along a coherent spine of "**unifying the control interface → improving expressiveness & data quality → aligning real-world dynamics → scaling up & bridging to VLAs**":

```mermaid
flowchart LR
    BASE["Conventional Single-Task Baselines<br/>Periodic Phase Gait / DeepMimic / AMP"] --> HOVER["HOVER (ICRA 2025)<br/>arXiv:2410.21229<br/>Multi-Mode Command Masking + Oracle Distillation"]
    BASE --> EXB["ExBody2 (2024)<br/>arXiv:2412.13196<br/>Keypoint-Velocity Decoupling + Teacher Auto-Curation"]
    HOVER --> ASAP["ASAP (RSS 2025)<br/>arXiv:2502.01143<br/>Two-Stage Delta Action Model Sim2Real Physics Alignment"]
    EXB --> ASAP
    HOVER --> SONIC["SONIC / GEAR-SONIC (2025)<br/>arXiv:2511.07820<br/>Large-Scale MoCap Scaling + 64D Unified FSQ Tokens"]
    EXB --> SONIC
    ASAP --> SONIC
    SONIC --> VLA["High-Level Semantics & Interaction Interfaces<br/>Isaac-GR00T N1.7 / VR Teleop / Real-Time Kinematic Planner"]
```

| Stage | Core Question | Key Technical Pivot | Connection to Existing In-Repo Tracks |
| :--- | :--- | :--- | :--- |
| **Command unification (HOVER)** | Can one compact policy handle navigation, teleop, and manipulation commands? | Use full-body kinematic imitation as a common substrate and distill upper/lower-body masked commands via DAgger | Extends the architecture progression in [Motion Tracking §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) |
| **Expressiveness & curation (ExBody2)** | How can a robot learn rich whole-body motion while keeping locomotion robust? | Track keypoints in a local frame decoupled from root/whole-body velocity; use a Teacher to filter physically infeasible clips | Mitigates morphology mismatch and noisy data from [Motion Tracking §2.3](/docs/practices/humanoid/motion-tracking/placeholder#retargeting) |
| **Physics alignment (ASAP)** | What if DR and manual SysID still fail on agile skills? | Train a simulation-side $\Delta \mathbf{a}$ model from real-robot rollouts to correct dynamics, then fine-tune the policy for zero-shot deployment | Contrasts with [Quaddle Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (deployment-time residual vs. sim-side alignment) |
| **Scaling & VLA interface (SONIC)** | Does motion tracking exhibit scaling laws as a general prior like foundation models? | Scale model, data, and compute; introduce a 64D FSQ unified motion token space serving VR and VLAs | Connects to [Unitree G1 Ch. 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (currently in Chinese), [VLA Ch. 14 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution), and [VLA Ch. 15](/docs/foundations/vla/bimanual-and-loco-manipulation) |

> [!NOTE]
> The mathematical equations in this guide use **unified instructional notation to present the core mechanism of each approach conceptually**; for exact tensor dimensions, network architectures, and reward weights, refer to the original papers and official open-source repositories.

---

## 2. HOVER: Multi-Mode Command Masking and Oracle Distillation \{#hover-multi-mode}

### 2.1 Motivation and Core Insight \{#hover-insight}

**HOVER** (*Humanoid Versatile Controller*, `arXiv:2410.21229`, ICRA 2025; open-source repo [NVlabs/HOVER](https://github.com/NVlabs/HOVER)) was proposed by researchers from CMU, NVIDIA, UC Berkeley, UT Austin, and UC San Diego (Tairan He, Wenli Xiao, Toru Lin, Zhengyi Luo, Zhenjia Xu, Zhenyu Jiang, Jan Kautz, Changliu Liu, Guanya Shi, Xiaolong Wang, Linxi "Jim" Fan, and Yuke Zhu).

Its motivation is straightforward: navigation requires root velocity and heading, tabletop manipulation requires upper-body joint angles, and VR teleoperation (headset and handheld controllers) provides 3D head-and-hand poses. Training a dedicated specialist policy for each input space yields a bloated system that cannot switch modes seamlessly within a single trajectory. HOVER's core insight is that **full-body kinematic motion imitation serves as a common abstraction across humanoid tasks**—distilling heterogeneous, sparse command modes into a single compact network yields a unified generalist controller (the paper covers over **15** control modes with a reported ~**1.5M**-parameter policy transferring zero-shot to platforms such as Unitree H1).

### 2.2 Command Masking and Oracle-Student Distillation Formulation \{#hover-formulation}

HOVER splits unified multi-mode control into two stages: **first train a privileged omniscient Oracle** (via PPO), **then distill a generalist Student via DAgger with command masking**.

Let the full whole-body reference command vector be $\mathbf{c}_t = \bigl[\mathbf{c}_t^{\text{root}},\; \mathbf{c}_t^{\text{dof}},\; \mathbf{c}_t^{\text{kp}}\bigr]$, covering root motion (linear velocity, heading, height, etc.), local joint angles, and 3D keypoint poses. During Student distillation, independent upper- and lower-body binary masks $\mathbf{m}_t = \mathbf{m}_t^{\text{mode}} \odot \mathbf{m}_t^{\text{sparse}} \in \{0, 1\}^{d_c}$ are sampled from the mode set and a sparsity distribution:

$$
\begin{equation}\label{eq:hover-masked-cmd}
\tilde{\mathbf{c}}_t = \mathbf{m}_t \odot \mathbf{c}_t, \qquad
\mathbf{o}_t^{\text{stu}} = \bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \tilde{\mathbf{c}}_t,\; \mathbf{m}_t\bigr)
\end{equation}
$$

Equation $\eqref{eq:hover-masked-cmd}$ captures the conceptual mechanism:

- $\odot$ denotes element-wise multiplication. The **mode mask** $\mathbf{m}_t^{\text{mode}}$ selects which command semantics are active (for instance, keeping only root velocity + 3D wrist poses for mobile manipulation), while the **sparsity mask** $\mathbf{m}_t^{\text{sparse}}$ (e.g., sampled independently via Bernoulli draws on the upper and lower body) forces the policy to infer missing degrees of freedom from its whole-body motion prior.
- Concatenating $\mathbf{m}_t$ explicitly into the Student observation $\mathbf{o}_t^{\text{stu}}$ removes the ambiguity between "command value is zero" and "channel is masked out"; $\mathbf{s}_t^{\text{prop}}$ and $\mathbf{h}_t^{\text{hist}}$ denote onboard proprioception and observation history.

In each DAgger iteration, the Student $\pi_\theta$ collects rollouts $\mathcal{D}_k$ under its own state distribution in simulation and queries the converged privileged Oracle $\pi_{\text{oracle}}(\cdot \mid \mathbf{s}_t^{\text{priv}}, \mathbf{c}_t)$—which has access to the unmasked target $\mathbf{c}_t$ and privileged physical state $\mathbf{s}_t^{\text{priv}}$—to minimize the distillation loss:

$$
\begin{equation}\label{eq:hover-dagger}
\min_{\theta}\; \mathbb{E}_{(\mathbf{o}_t^{\text{stu}},\, \mathbf{s}_t^{\text{priv}},\, \mathbf{c}_t,\, \mathbf{m}_t) \sim \mathcal{D}_k}
\Bigl[
  \bigl\|\pi_\theta\bigl(\mathbf{o}_t^{\text{stu}}\bigr) - \pi_{\text{oracle}}\bigl(\mathbf{s}_t^{\text{priv}}, \mathbf{c}_t\bigr)\bigr\|_2^2
\Bigr]
\end{equation}
$$

### 2.3 Implementation Clues and Limitations \{#hover-engineering}

- **Repository workflow anchors**: Per the public documentation in [NVlabs/HOVER](https://github.com/NVlabs/HOVER), stage 1 trains the Oracle on large-scale retargeted human MoCap (such as AMASS) using Isaac Lab + PPO via `scripts/rsl_rl/train_teacher_policy.py`; stage 2 trains the generalist Student via `scripts/rsl_rl/train_student_policy.py` with `distill_mask_modes = DISTILL_MASK_MODES_ALL` and `distill_mask_sparsity_randomization_enabled = False` (turned off in both specialist and generalist configs). Note the distinction between paper formulation and repository default: while the paper introduces a conceptual Bernoulli sparsity mask $\mathbf{m}_t^{\text{sparse}}$, the official README explicitly recommends turning sparsity randomization off because the currently implemented randomization strategy (as described in the paper) might lead to motion ambiguity.
- **Core strength**: At runtime, simply toggling the mask vector $\mathbf{m}_t$ switches seamlessly within the same episode from "velocity-only walking" to "head-and-hand 3D tracking" or "upper-body joint control" without reloading weights or suffering policy transition jumps.
- **Boundary and limitation**: HOVER primarily solves **control interface unification**. When hardware actuators exhibit severe unmodeled dynamics mismatches, policies trained purely in simulation remain constrained by the Sim2Real gap on highly agile skills (precisely the gap targeted by ASAP).

---

## 3. ExBody2: Keypoint-Velocity Decoupling and Automated Dataset Curation \{#exbody2-decoupling}

### 3.1 Motivation and Core Pain Points \{#exbody2-insight}

**ExBody2** (*Advanced Expressive Humanoid Whole-Body Control*, `arXiv:2412.13196`; associated repo [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2), building on the earlier ExBody line) was introduced by Mazeyu Ji, Xuanbin Peng, Fangchen Liu, Jialong Li, Ge Yang, Xuxin Cheng, and Xiaolong Wang (UCSD, UC Berkeley, MIT, and collaborators).

Its starting observation is that earlier whole-body imitation approaches tightly coupled **accurate global 3D keypoint tracking** with **lower-body stepping stability**. Whenever human motions feature wide strides, sharp turns, or poses exceeding robot joint/torque limits, rigidly chasing global coordinates immediately pulls the center of mass off balance. Moreover, raw MoCap datasets contain many clips that look expressive on a human skeleton yet are physically infeasible on the target humanoid, polluting RL gradients.

### 3.2 Keypoint-Velocity Decoupling and Two-Step Teacher-Student Filtering \{#exbody2-formulation}

ExBody2 addresses both issues with two complementary mechanisms:

1. **Decoupled keypoint and velocity tracking**: Body landmarks that express motion style are transformed into the robot's **local frame** rather than locked to absolute world-frame offsets, while a dedicated **velocity-tracking objective** drives root and whole-body propulsion so local pose errors do not derail global balance. Conceptually, the reward takes the decoupled form:

$$
\begin{equation}\label{eq:exbody2-decoupling}
r_t^{\text{exb2}} =
  w_{\text{vel}}\, r_{\text{vel}}\!\bigl(\mathbf{v}_t^{\text{root}}, \mathbf{v}_t^{\text{ref}}\bigr)
  + w_{\text{kp}}\, r_{\text{kp}}\!\bigl(\mathbf{p}_{t,\text{local}}^{\text{kp}}, \mathbf{p}_{t,\text{local}}^{\text{kp,ref}}\bigr)
  + w_{\text{dof}}\, r_{\text{dof}}\!\bigl(\mathbf{q}_t, \mathbf{q}_t^{\text{ref}}\bigr)
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

Equation $\eqref{eq:exbody2-decoupling}$ summarizes the decoupling idea (rather than reproducing every reward coefficient verbatim): local keypoints govern "**looking expressive**" (waving, crouching, dancing, punching), root velocity and balance terms govern "**staying upright and moving reliably**," and $\mathcal{R}_{\text{reg}}$ suppresses excessive torque and jitter. This aligns directly with the Gaussian tracking rewards and anchor-local frame design in [Motion Tracking §3.3](/docs/practices/humanoid/motion-tracking/placeholder#rl-tracking).

2. **Teacher-generated intermediate trajectories and automated filtering**: A privileged Teacher policy (observing ground-truth root velocity, exact link poses, and physical properties) is first trained across broad human MoCap and simulation data. The Teacher then rolls out **kinematically feasible intermediate trajectories** tailored to the robot's morphology and automatically **filters out physically infeasible clips** based on tracking error and fall/instability criteria. Finally, the curated feasible dataset is distilled into an onboard-only Student deployed on platforms such as Unitree G1 and H1 for expressive walking, crouching, and dancing.

### 3.3 The Fundamental Trade-Off Between Versatility and Single-Motion Fidelity \{#exbody2-tradeoff}

The ExBody2 abstract explicitly highlights a rule often overlooked when scoping engineering projects: **a clear trade-off exists between generality across diverse motions and per-motion tracking precision (versatility vs. tracking fidelity)**. Fine-tuning on a small target motion subset noticeably improves fidelity on those skills, at the cost of degrading generalization across the broader repertoire.

> **Engineering takeaway**: Do not expect a single small-to-medium network without fine-tuning to achieve both "hundreds of skills out of the box" and "flawless single-routine choreography." Define the product boundary early: demo showcases or high-frequency repetitive skills benefit from **targeted specialist fine-tuning**, whereas a general-purpose base controller should preserve **broad data diversity** alongside dynamics alignment (Section 4) or large-scale pretraining (Section 5).

---

## 4. ASAP: Two-Stage Delta Action Model for Sim2Real Physics Alignment \{#asap-physics-alignment}

### 4.1 Why Standard DR and Manual SysID Stall on Agile Skills \{#asap-insight}

**ASAP** (*Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*, `arXiv:2502.01143`, RSS 2025; open-source repo [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP)) was developed by a CMU and NVIDIA team (Tairan He, Jiawei Gao, Wenli Xiao, Yuanhang Zhang, Zi Wang, Jiashun Wang, Zhengyi Luo, Guanqi He, Nikhil Sobanbabu, Chaoyi Pan, Zeji Yi, Guannan Qu, Kris Kitani, Jessica Hodgins, Linxi "Jim" Fan, Yuke Zhu, Changliu Liu, and Guanya Shi).

On **high-dynamic agile whole-body skills**—such as jumping, rapid kicks, and deep explosive squats—conventional Sim2Real tools hit a wall:

- **Domain Randomization (DR)** widens friction, damping, and mass ranges for robustness, but overly broad ranges push RL toward conservative, sluggish policies that sacrifice explosive agility.
- **Manual System Identification (SysID)** accurately calibrates rigid-body masses or single-axis motor constants, yet struggles to capture coupled gear backlash, unmodeled contact compliance, cable harness damping, and true end-to-end control latency.

### 4.2 Two-Stage Delta-Action Physics-Alignment Equations \{#asap-formulation}

Rather than hand-tuning simulator physics parameters, ASAP **learns a compensation model $\Delta \mathbf{a}_\phi$ directly in action space from real-robot trajectories to align simulation transitions with physical reality**, forming a two-stage closed loop:

**Stage 1: Pretraining and real-world trajectory collection**. A baseline motion-tracking policy $\pi_{\text{pre}}$ is pretrained on retargeted human MoCap in simulation (such as IsaacGym) and rolled out on the physical robot (e.g., Unitree G1)—or a cross-simulator target engine (IsaacSim / Genesis)—to record real transition tuples $\mathcal{D}_{\text{real}} = \{(\mathbf{s}_t^r, \mathbf{a}_t^r, \mathbf{s}_{t+1}^r)\}$ (note that the repository pipeline explicitly requires logging the executed `"action"` key).

**Stage 2(a): Train the simulation-side delta action model**. A learnable correction $\Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)$ is added to the action fed into the simulator transition $f_{\text{sim}}$, minimizing the discrepancy between the simulated next state and the measured real next state so that "$f_{\text{sim}} + \Delta \mathbf{a}_\phi$" approximates real-world physics:

$$
\begin{equation}\label{eq:asap-delta-model}
\min_{\phi}\; \mathbb{E}_{(\mathbf{s}_t^r,\, \mathbf{a}_t^r,\, \mathbf{s}_{t+1}^r) \sim \mathcal{D}_{\text{real}}}
\Bigl[
  \bigl\|f_{\text{sim}}\bigl(\mathbf{s}_t^r,\; \mathbf{a}_t^r + \Delta \mathbf{a}_\phi(\mathbf{s}_t^r, \mathbf{a}_t^r)\bigr) - \mathbf{s}_{t+1}^r\bigr\|_{\mathbf{W}}^2
\Bigr]
\end{equation}
$$

(Note: $\eqref{eq:asap-delta-model}$ expresses the conceptual single-step alignment objective with state-component weighting matrix $\mathbf{W}$; practical implementations can incorporate multi-step rollouts and history windows while guarding against overfitting to discontinuous real contact transitions.)

**Stage 2(b): Freeze $\Delta \mathbf{a}_\phi$, fine-tune the policy, and remove $\Delta \mathbf{a}_\phi$ at deployment**. The learned $\Delta \mathbf{a}_\phi$ is frozen inside the simulator step loop:

$$
\begin{equation}\label{eq:asap-aligned-sim}
\mathbf{s}_{t+1}^{\text{aligned}} = f_{\text{sim}}\bigl(\mathbf{s}_t,\; \mathbf{a}_t + \Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)\bigr),
\qquad
\pi_{\text{pre}} \xrightarrow{\;\text{RL fine-tuned in aligned sim}\;} \pi_{\text{ft}}
\end{equation}
$$

Fine-tuning with RL inside this physics-aligned simulator produces $\pi_{\text{ft}}$. **The crucial engineering distinction occurs at inference time**: because $\pi_{\text{ft}}$ has already internalized the real physical response, **only $\pi_{\text{ft}}$ is deployed on hardware—the delta action model $\Delta \mathbf{a}_\phi$ is discarded at runtime**.

### 4.3 Essential Contrast with In-Repo Quaddle Residual PPO \{#asap-vs-quaddle}

> **In-repo contrast**: [Petoi Quaddle Chapter 4: Residual PPO Foundations](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) uses a **deployment-time policy-side residual**: $q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\,a_t, -1.2, 1.2)$, where the residual network $a_t = \pi_{\text{res}}(o_t)$ **runs online alongside the base gait** (zero residual equals baseline), ideal for low-cost incremental improvement on small servo robots. By contrast, **ASAP**'s $\Delta \mathbf{a}_\phi$ is a **simulation-side physics-mismatch corrector**: it modifies the simulator only during fine-tuning and leaves a single clean policy $\pi_{\text{ft}}$ for deployment, adding zero onboard inference latency or dual-network coupling risk. Both use bounded action residuals, but in opposite places and lifecycles.

In addition, [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) builds on the `HumanoidVerse` / `Human2Humanoid` stack and supports cross-engine validation (IsaacGym → IsaacSim and IsaacGym → Genesis), making it a strong open-source reference for closed-loop Sim2Sim and Sim2Real physics alignment.

---

## 5. SONIC / GEAR-SONIC: Large-Scale MoCap Scaling and Unified FSQ Motion Tokens \{#sonic-gear-sonic}

### 5.1 Scaling Up Motion Tracking Across Three Axes \{#sonic-scaling}

**SONIC** (*Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*, `arXiv:2511.07820`; official ecosystem [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl)) was released by NVIDIA GEAR / NVlabs (co-first authors Zhengyi Luo, Ye Yuan, Tingwu Wang, Chenran Li, Fernando Castañeda, et al., advised by Linxi "Jim" Fan and Yuke Zhu).

Earlier neural humanoid controllers used small networks, narrow skill sets, and only a handful of GPUs. SONIC's central thesis is that **given large, diverse human MoCap data, motion tracking itself is a naturally scalable pretraining task**—avoiding bespoke per-skill reward engineering by scaling along three axes simultaneously (**all figures below are as reported in the paper abstract, not locally reproduced in this repo**):

| Scaling Axis | Scale Reported in SONIC Abstract | Evidence Attribution |
| :--- | :--- | :--- |
| **Model parameters** | **1.2M–42M parameters** | Paper abstract figure; not locally reproduced |
| **MoCap data volume** | **>100M frames** (~700 hours of MoCap) | Paper abstract figure; not locally reproduced |
| **Training compute** | **~21,000 GPU hours (21k GPU hours)** | Paper abstract figure; not locally reproduced |

At this scale, the paper reports predictable scaling behavior with compute and data diversity, enabling generalization to unseen motions and establishing large-scale motion tracking as a foundation layer for general-purpose humanoid control.

### 5.2 64D Unified FSQ Motion Token Space and Cross-Interface Decoupling \{#sonic-fsq-tokens}

Alongside data and compute scaling, SONIC introduces a universal motion tokenizer based on **FSQ (Finite Scalar Quantization)** that compresses heterogeneous reference motions into a compact **64-dimensional unified motion token space**. Conceptually, its encode–quantize–decode pipeline is:

$$
\begin{equation}\label{eq:sonic-fsq}
\mathbf{z}_t = Q_{\text{FSQ}}\!\bigl(E_\psi(\mathbf{m}_t^{\text{ref}})\bigr) \in \mathcal{T}^{64},
\qquad
\mathbf{a}_t = D_\omega\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{z}_t\bigr)
\end{equation}
$$

Equation $\eqref{eq:sonic-fsq}$ highlights three architectural components:

1. **Multi-source encoder $E_\psi$**: Projects human MoCap clips, monocular video pose estimates, VR teleop targets, or real-time kinematic planner outputs into a shared latent space.
2. **FSQ bottleneck $Q_{\text{FSQ}}$**: Quantizes each continuous latent coordinate onto a finite scalar grid (avoiding complex VQ codebook maintenance and codebook collapse), yielding structured **64-dimensional motion tokens** in $\mathcal{T}^{64}$.
3. **Whole-body control decoder $D_\omega$**: Combines onboard proprioception $\mathbf{s}_t^{\text{prop}}$ with $\mathbf{z}_t$ to output joint targets at `50 Hz` (for example, `29-DoF` whole-body commands on Unitree G1) executed by low-level servos.

```mermaid
flowchart LR
    VR["VR Teleop / Head-Hand Tracking"] --> ENC["Unified Motion Encoder E"]
    KP["Real-Time Kinematic Planner<br/>(Navigation / Interactive Control)"] --> ENC
    MC["Human MoCap / Video Pose"] --> ENC
    VLA["High-Level VLA Model<br/>(e.g., Isaac-GR00T N1.7)"] -->|"Predicts low-rate<br/>FSQ Motion Tokens"| FSQ["64D FSQ<br/>Unified Motion Token Space"]
    ENC --> FSQ
    FSQ --> DEC["GEAR-SONIC Low-Level Decoder<br/>(50 Hz with Proprioception)"]
    DEC --> DEPLOY["C++20 + TensorRT / ONNX Runtime<br/>Unitree SDK2 Real-Time Control"]
    DEPLOY --> ROB["Humanoid Hardware (e.g., Unitree G1 29-DoF)"]
```

**Why is predicting FSQ tokens far easier for a VLA than regressing whole-body joint angles directly?** High-dimensional continuous SMPL poses or 29-DoF joint trajectories are high-rate and phase-sensitive, where small prediction noise can topple a biped. By contrast, the compact FSQ-constrained token space embeds a "physically feasible human motion prior," making multimodal Transformer learning far cleaner while allowing **VR teleoperation, real-time kinematic planning, and autonomous VLA loco-manipulation to share one low-level controller**. This directly matches the `Isaac-GR00T N1.7 + GEAR-SONIC` hierarchical stack analyzed in [Unitree G1 Chapter 3 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (currently in Chinese) and [VLA Chapter 14 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).

---

## 6. Multi-Dimensional Comparison Matrix \{#comparison-matrix}

The table below compiles only verifiable facts from the published paper abstracts, official project pages, and open-source repositories; **unverified metrics or cross-paper numbers lacking uniform evaluation protocols are intentionally omitted rather than fabricated**:

| Dimension | **HOVER** | **ExBody2** | **ASAP** | **SONIC / GEAR-SONIC** |
| :--- | :--- | :--- | :--- | :--- |
| **Paper / Venue / Repo** | [arXiv:2410.21229](https://arxiv.org/abs/2410.21229) (ICRA 2025)<br/>[NVlabs/HOVER](https://github.com/NVlabs/HOVER) | [arXiv:2412.13196](https://arxiv.org/abs/2412.13196)<br/>[jimazeyu/exbody2](https://github.com/jimazeyu/exbody2) | [arXiv:2502.01143](https://arxiv.org/abs/2502.01143) (RSS 2025)<br/>[LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) | [arXiv:2511.07820](https://arxiv.org/abs/2511.07820)<br/>[NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) |
| **Primary Bottleneck Addressed** | Command-mode fragmentation (navigation / manipulation / teleop) | Global keypoint tracking instability + infeasible MoCap clips | High-dynamic Sim2Real physics mismatch on agile skills | General WBC scaling ceiling + unified VLA / VR interface |
| **Core Control & Alignment Mechanism** | Independent upper/lower mode + sparsity masks; privileged Oracle → DAgger distillation (15+ modes) | Local keypoint and velocity decoupling; Teacher rollout generation & automatic clip filtering → Student | Two-stage: pretrain + train sim-side $\Delta \mathbf{a}$ model on real data → fine-tune in aligned sim (removed at deploy) | Large-scale MoCap tracking pretraining + **64D FSQ unified motion token space** + real-time kinematic planner |
| **Reported Scale (Not Locally Reproduced)** | ~`1.5M` parameter compact policy (project-reported) | Human MoCap + sim-filtered curated mix (no unverified hour count estimated) | Small set of target/real rollouts to train $\Delta \mathbf{a}$ (across IsaacGym / IsaacSim / Genesis) | **1.2M–42M params / >100M frames / 700h MoCap / 21,000 GPU hours** (paper abstract values) |
| **Representative Hardware & Runtime** | Unitree H1, etc. (zero-shot transfer) | Unitree G1 / H1 (walking, crouching, dancing) | Unitree G1 (agile jumping / kicking / whole-body skills) | Unitree G1 (29-DoF, C++20 + TensorRT / ORT + SDK2, 50 Hz) |
| **VLA / Interactive Readiness** | High (toggle masks for joystick / VR / upper-body plans) | Medium (focused on expressive tracking & targeted fine-tuning) | Medium (low-level dynamics fidelity, composable under upstream planners) | **Very high** (unified FSQ tokens natively bridge VR and VLAs like `GR00T N1.7`) |
| **Typical Software Stack** | Isaac Lab + `rsl_rl` | Isaac Gym + RL / distillation framework | `HumanoidVerse` / `Human2Humanoid` (multi-engine) | Isaac Lab ecosystem + C++20 deployment stack |

> **Why are MPJPE / MPKPE, success rates, latency, or continuous real-robot runtime omitted above?** Each paper uses different MoCap test splits, clip durations, robot variants (H1 vs. G1 12/29-DoF), control rates, and safety rigging. Stitching heterogeneous numbers into a synthetic leaderboard misleads engineering decisions—consult the experimental sections of each arXiv paper directly for task-specific metrics.

---

## 7. Hardware, MoCap, Compute Thresholds, and Verification Boundaries \{#thresholds-and-boundary}

### 7.1 Four Practical Resource Tiers and Recommended Workflows \{#resource-tiers}

| Resource Tier | Typical Hardware | Practical Scope | What to Avoid Forcing |
| :--- | :--- | :--- | :--- |
| **Tier 1: CPU / Laptop** | No discrete GPU; browser & Python | Study fundamentals, run the [LIPM Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox), push-test G1/H1/MicroDuck in the [Online Simulation Lab](/simulation), and run small-scale [Quaddle Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) | Large-scale parallel Isaac Lab / MoCap retraining |
| **Tier 2: Single-GPU Workstation (16–24 GB VRAM)** | RTX 4080 / 4090 class | Reproduce single-task G1 12-DoF baselines, run small-scale **HOVER / ExBody2 / ASAP** debugging and Sim2Sim checks, integrate **GEAR-SONIC** C++ deployment & inference clients | Full SONIC-scale pretraining (21k GPU hours) |
| **Tier 3: Lab Multi-GPU Node (4–8× GPUs)** | A100 / H100 / H200 class | Run AMP 29-DoF (this repo recorded ~11 h for 25k iters on 1× H200), full HOVER / ExBody2 distillation, `ASAP` fine-tuning, and `GR00T N1.7` downstream adaptation | Training a 100M-frame WBC foundation from scratch |
| **Tier 4: Large Training Cluster (tens to 100+ GPUs)** | Distributed training + high-speed storage | Curate hundreds of hours of MoCap/multi-source video, reproduce **SONIC**-scale pretraining and cross-embodiment foundation iterations | Starting here for individual learners or classroom courses |

**Data and sensing prerequisites**:

- **MoCap & retargeting**: Public datasets such as AMASS and LAFAN1 must pass scale alignment, foot grounding, Lie-algebra $SO(3)$ IK, and the five artifact filters in [Motion Tracking §2](/docs/practices/humanoid/motion-tracking/placeholder#retargeting); commercial optical/inertial suits or VR trackers must unify coordinate frames and sample rates first.
- **Real-robot data collection loop**: ASAP-style methods require an overhead gantry/belay harness, reliable state estimation (IMU + joint encoders, optionally fused with external MoCap for root position), high-rate lossless logging (**crucially persisting the raw `"action"` commands sent to the motors with hardware timestamps**), and emergency E-stop / soft-damping protection.

### 7.2 Transparency Notice: Zero Fabrication and Verification Boundaries \{#validation-boundary}

:::note[Transparency Notice: Verification Boundaries and Evidence Sources]
1. **Literature survey, not local repo reproduction**: All method descriptions, author lists, open-source repositories, and reported scales for HOVER, ExBody2, ASAP, and SONIC / GEAR-SONIC (such as the SONIC abstract's `>100M` frames, `700` hours of MoCap, `1.2M–42M` parameters, and `21k` GPU hours) are verified from public arXiv abstracts, project pages, and official repositories—**not locally retrained or benchmarked on hardware by this repository**.
2. **Zero fabricated benchmarks**: This guide **neither contains nor fabricates** any unverified or cross-condition tracking errors (MPJPE / MPKPE), task success rates, edge inference latencies, or continuous real-robot endurance numbers.
3. **Hardware safety floor**: Before deploying any simulation policy onto a physical humanoid, pass all [seven Sim2Sim gates in Motion Tracking §6](/docs/practices/humanoid/motion-tracking/placeholder#practice), perform real testbench identification, run suspended speed-limited trials, and maintain physical E-stop and gantry protection.
:::

---

## 8. Project Selection Decision Graph and In-Repo Cross-Links \{#selection-and-links}

### 8.1 Project-Oriented Selection Decision Graph \{#selection-guide}

```mermaid
flowchart TD
    Q0{"What is your project goal?"}
    Q0 -->|"Learn bipedal balance & RL basics"| B1["In-repo G1 12-DoF periodic phase baseline<br/>+ LIPM sandbox + online push simulation"]
    Q0 -->|"No MoCap; learn agile wall-jump / get-up via curriculum"| B2["MicroDuck 12-step wall-jump curriculum<br/>(symmetry loss + midroll reverse curriculum)"]
    Q0 -->|"One policy across nav / teleop / upper-body control"| H1["HOVER multi-mode command-masking distillation"]
    Q0 -->|"Maximize whole-body expressiveness (dance / waving)"| E1["ExBody2 local keypoint-velocity decoupling<br/>+ automated dataset curation"]
    Q0 -->|"Works in sim but drifts/lags on agile hardware"| A1["Audit Sim2Sim gates & residual baseline first,<br/>then evaluate ASAP sim-side Δa alignment"]
    Q0 -->|"Connect VLA / VR for whole-body loco-manipulation"| S1["GEAR-SONIC pretrained base<br/>(FSQ Tokens) + Isaac-GR00T N1.7"]
```

### 8.2 Bidirectional In-Repo Links and Translation Status \{#internal-links}

- **Motion tracking & dynamic balance main track (trilingual)**: [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video (OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI)](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier (Extreme Parkour / PHP / GentleHumanoid / KungfuBot)](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [Bipedal Dynamic Balance and Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point Push-Recovery Balance Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **Model-based optimal control & motion planning complement**: [Controllers Ch. 9: Optimal Control & Motion-Gen Stack (Pinocchio / Crocoddyl / cuRobo)](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (contrasting analytical-dynamics whole-body optimal control over predefined contact schedules, plus collision avoidance and dynamics verification alongside learned policies)
- **VLA frontier & onboard tri-rate stack (trilingual)**: [VLA Ch. 13: Onboard Low-Latency Deployment & Tri-Rate Async Inference](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [VLA Ch. 14: Open-Weights Lightweight VLAs & GR00T N1 Evolution](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [VLA Ch. 15: Bimanual Manipulation & Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Ch. 16: Egocentric Human Video Transfer & Large-Scale Real-Robot Data](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Residual PPO comparison** (translated in EN; IT currently falls back to Chinese): [Petoi Quaddle Ch. 4: Residual PPO Foundations and Zero-Residual Baseline](/docs/practices/quadruped/quaddle-mujoco/residual-ppo)
- **Unitree G1 advanced & MoCap-free curricula** (currently in Chinese; EN/IT fall back to the Chinese source): [Unitree G1 Ch. 3: AMP, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) · [MicroDuck 12-Step Wall-Jump Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese)
- **Zero-setup live sandbox**: Open the [Online Simulation Lab](/simulation) to test closed-loop push recovery on Unitree G1 / H1 / H1-2 / MicroDuck.

---

## 9. Primary Papers and Open-Source Repositories \{#references}

1. He, T., Xiao, W., Lin, T., Luo, Z., Xu, Z., Jiang, Z., Kautz, J., Liu, C., Shi, G., Wang, X., Fan, L., & Zhu, Y. (2024 / ICRA 2025). *HOVER: Versatile Neural Whole-Body Controller for Humanoid Robots*. [arXiv:2410.21229](https://arxiv.org/abs/2410.21229) · [NVlabs/HOVER](https://github.com/NVlabs/HOVER).
2. Ji, M., Peng, X., Liu, F., Li, J., Yang, G., Cheng, X., & Wang, X. (2024). *ExBody2: Advanced Expressive Humanoid Whole-Body Control*. [arXiv:2412.13196](https://arxiv.org/abs/2412.13196) · [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2).
3. He, T., Gao, J., Xiao, W., Zhang, Y., Wang, Z., Wang, J., Luo, Z., He, G., Sobanbabu, N., Pan, C., Yi, Z., Qu, G., Kitani, K., Hodgins, J., Fan, L., Zhu, Y., Liu, C., & Shi, G. (2025 / RSS 2025). *ASAP: Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*. [arXiv:2502.01143](https://arxiv.org/abs/2502.01143) · [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP).
4. Luo, Z., Yuan, Y., Wang, T., Li, C., Castañeda, F., Chen, S., Cao, Z.-A., Li, J., Minor, D., Ben, Q., Park, J., Sami, D., Wang, Z., Da, X., Ding, R., Hogg, C., Song, L., Lim, E., Jeong, E., He, T., Xue, H., Xiao, W., Yuen, S., Kautz, J., Chang, Y., Iqbal, U., Fan, L., & Zhu, Y. (2025). *SONIC: Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*. [arXiv:2511.07820](https://arxiv.org/abs/2511.07820) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl).
