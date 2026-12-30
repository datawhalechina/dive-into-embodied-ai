---
title: "Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier: Extreme Parkour, PHP, GentleHumanoid, and KungfuBot/PBHC"
sidebar_position: 6
displayed_sidebar: practicesHumanoidSidebar
description: "A systematic breakdown of legged and humanoid control evolution from depth-perceptive agile parkour (Extreme Parkour, Robot Parkour Learning, Humanoid Parkour Learning, PHP) and physics-adaptive highly-dynamic whole-body tracking (KungfuBot / PBHC) to upper-body spring-based impedance compliant safe human-robot interaction (GentleHumanoid), covering conceptual mathematical formulations, a license and engineering matrix, failure troubleshooting checklists, and hardware safety / compute boundaries."
---

# Legged & Humanoid Perceptive Parkour and Compliant Upper-Body Interaction Frontier: Extreme Parkour, PHP, GentleHumanoid, and KungfuBot/PBHC

In the previous three humanoid motion-control guides—[Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder), [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier](/docs/practices/humanoid/motion-tracking/wbc-foundation-models), and [Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi)—we covered MoCap retargeting on flat and moderate terrain, general-purpose whole-body control foundations (HOVER / ExBody2 / ASAP / GEAR-SONIC), and teleoperation/HOI data-collection paradigms. Yet as soon as legged and humanoid robots leave flat laboratory floors and enter **unstructured obstacle spaces** and **close-proximity human-robot coexistence**, conventional blind locomotion and rigid position tracking hit three hard bottlenecks:

1. **Blind steady-state locomotion cannot traverse large discontinuous obstacles**: Relying solely on proprioception (IMU + joint encoders) and blind push-recovery policies forces a robot to treat bumps or gaps as passive disturbances felt only at impact. Facing high platforms, wide gaps, hurdles, and low tunnels requires lookahead vision—especially an onboard forward-facing depth camera—to reshape takeoff gaits, approach heading, and whole-body angular momentum ahead of contact.
2. **Physical feasibility vs. tracking bandwidth in highly dynamic motions**: During high-speed martial-arts kicks, airborne turns, or vaults, raw human MoCap clips frequently contain physically infeasible segments that violate center-of-mass (CoM), friction, or joint-limit constraints. Meanwhile, a fixed-bandwidth Gaussian tracking reward gets trapped in a dilemma: too narrow early on yields zero gradient, while too wide later on blurs precision on hard skills.
3. **The safety paradox of rigid position tracking in close-proximity human contact**: Classical RL whole-body tracking policies treat every external force as a disturbance to suppress. The moment a human gently pushes an arm, guides a handshake, or the robot touches fragile objects in tight spaces, high-stiffness position loops push back aggressively and generate contact force spikes—endangering people and risking tipping the bipedal base over.

Grounded strictly in verified primary papers and official open-source repositories, this guide focuses on six representative works—**Extreme Parkour**, **Robot Parkour Learning**, **Humanoid Parkour Learning**, **Perceptive Humanoid Parkour** (PHP), **KungfuBot / PBHC**, and **GentleHumanoid**—to trace the progression from "depth-perceptive agile parkour → physics-adaptive highly-dynamic whole-body tracking → upper-body spring-based impedance compliant interaction," providing conceptual mathematical formulations, a cross-system license and engineering matrix, rigid-vs.-compliant failure checklists, and hardware safety and compute boundary statements.

> [!NOTE]
> This guide is a **survey of public primary literature and official repositories** (not the result of retraining or physical-robot benchmarking on this repository's local GPUs or hardware). The equations below **unify instructional notation to illustrate core mechanisms conceptually**; always consult each arXiv paper and official repository for exact network hyperparameters, reward coefficients, and sensor calibration workflows.

---

## 1. Evolution Roadmap and Comparison of Three Control Paradigms \{#evolution-and-control-paradigms}

Legged and humanoid robots moving into complex physical environments are advancing along three complementary axes that increasingly converge within unified whole-body architectures: branching out from **blind steady-state locomotion** toward **exteroception-driven agile obstacle parkour**, **physics-adaptive highly-dynamic whole-body motion tracking**, and **upper-body compliant impedance interaction for safe human-robot coexistence**.

```mermaid
flowchart LR
    BLIND["Blind Steady-State Locomotion & Rigid Position Tracking<br/>Proprioception only / fixed-bandwidth reference tracking<br/>Treats obstacles & external forces as passive disturbances"]

    subgraph P1["Paradigm A: Depth-Perceptive Agile Parkour"]
        EP["Extreme Parkour (ICRA 2024)<br/>arXiv:2309.14341 · Quadruped A1<br/>Privileged Scandots -> Depth Distillation + Self-Generated Heading"]
        RPL["Robot Parkour Learning (CoRL 2023 Oral)<br/>arXiv:2309.05665 · Quadruped A1 / Go1<br/>MoCap-Free Soft-Penetration Curriculum -> Hard Fine-Tuning + GRU"]
        HPL["Humanoid Parkour Learning (CoRL 2024)<br/>arXiv:2406.10759 · Humanoid H1<br/>Prior-Free Depth-Vision Parkour + Joystick Direction Guidance"]
        PHP["Perceptive Humanoid Parkour / PHP (RSS 2026)<br/>arXiv:2602.15827 · Humanoid G1<br/>Motion Matching Chaining Atomic Skills -> DAgger+RL Vision Student"]
        EP --> HPL
        RPL --> HPL
        HPL --> PHP
    end

    subgraph P2["Paradigm B: Physics-Adaptive Highly-Dynamic Tracking"]
        PBHC["KungfuBot / PBHC (NeurIPS 2025)<br/>arXiv:2506.12851 · Humanoid G1<br/>Multi-Step Physics-Filtered Retargeting + Bi-Level Adaptive Tracking Factor<br/>+ Asymmetric Actor-Critic"]
    end

    subgraph P3["Paradigm C: Upper-Body Spring-Impedance Compliant Safety"]
        GH["GentleHumanoid (2025 Preprint)<br/>arXiv:2511.04679 · Humanoid G1 29-DoF<br/>Shoulder-Elbow-Wrist Spring Impedance Reference Embedded in WBC<br/>Unified Resistive/Guiding Contacts + Task-Adjustable Force Thresholds"]
    end

    BLIND --> EP
    BLIND --> RPL
    BLIND --> PBHC
    BLIND --> GH
    PHP --> CONVERGE["Future Convergence<br/>Perceptive Agile Mobility + High-Dynamic Physical Fidelity + Safe Compliant Interaction"]
    PBHC --> CONVERGE
    GH --> CONVERGE
```

| Dimension | Paradigm A: Depth-Perceptive Agile Parkour | Paradigm B: Physics-Adaptive Highly-Dynamic Tracking | Paradigm C: Upper-Body Spring-Impedance Compliant Interaction |
| :--- | :--- | :--- | :--- |
| **Representative Systems** | **Extreme Parkour**, **Robot Parkour Learning**, **Humanoid Parkour Learning**, **PHP** | **KungfuBot / PBHC** | **GentleHumanoid** |
| **Primary Observation Stream** | Proprioception + **onboard forward depth camera** (privileged height scandots / terrain geometry during training) + low-dimensional velocity or heading commands | Proprioception + observation history + local reference trajectory / phase (Critic receives global privileged physics states) | Proprioception + whole-body tracking reference + **contact force threshold conditioning / virtual spring-impedance reference dynamics** |
| **Motion Prior Source** | Prior-free (emergent from soft-penetration or terrain curricula) or **motion-matching chaining** of retargeted human atomic skills (PHP) | Human high-dynamic MoCap sequences (martial arts, dance) processed via multi-step physical feasibility filtering and differential IK retargeting | Human motion priors combined with joint modeling of resistive contact anchors and human-pose guiding contact anchors |
| **Force-Interaction Profile** | Targets **short-burst explosive impulses, foot/hand bracing, and landing absorption** against rigid, immovable terrain obstacles | Targets **precise transient trajectory tracking and robust single/double-stance support** under high acceleration and angular momentum, with ground reaction forces as primary contact | Actively regulates **sustained contact forces between the upper body and humans or fragile objects**, balancing compliant yielding against controlled support per task |
| **Core Control Challenges** | Depth noise / near-range blind zones / frame latency, takeoff timing coupling, smooth long-horizon transitions across skills | Raw references contain physics violations; high-dynamic motions are sensitive to reward bandwidth; Sim2Real lag amplifies instability | Coordinating the full arm kinematic chain with lower-body balance so upper-body yielding neither destabilizes CoM nor causes stiffness-mismatch chatter |
| **Typical Operating Envelope** | Unstructured obstacle traversal, platform climbing, gap/hurdle crossing, emergency response, and agile outdoor inspection | Complex highly-dynamic whole-body expression, extreme maneuver controller pretraining, and dynamics-limit verification | Close-proximity human-robot collaboration (hugs, handshakes, sit-to-stand assistance), home care, and contact-rich handling of fragile items |

---

## 2. System-by-System Breakdown \{#six-systems-breakdown}

This section verifies the authors, venue/year, hardware platform, official repository, and license status of all six primary papers, focusing on each system's algorithmic design—**without assembling cross-condition quantitative leaderboards and strictly without fabricating jump heights, speeds, success counts, or training durations**.

### 2.1 Extreme Parkour: Privileged Scandots and Self-Generated Heading Depth Distillation \{#extreme-parkour}

- **Primary source**: *Extreme Parkour with Legged Robots*, **ICRA 2024** ([arXiv:2309.14341](https://arxiv.org/abs/2309.14341)), by Xuxin Cheng, Kexin Shi, Ananye Agarwal, and Deepak Pathak (Carnegie Mellon University). Project page: [extreme-parkour.github.io](https://extreme-parkour.github.io/) · Open-source repo: [chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour) · Repo license: **CC BY-NC 4.0** (non-commercial; upstream dependencies such as `legged_gym`, `rsl_rl`, and `skrl` retain their respective licenses).
- **Validated hardware**: Low-cost quadrupeds such as the Unitree A1, relying solely on a monocular onboard forward-facing depth camera and standard proprioception.
- **Core design**:
  1. **Two-stage distillation from privileged scandots to low-rate depth**: In Stage 1, the simulation teacher receives dense terrain elevation samples (**scandots**) around the robot plus privileged physical properties, bypassing slow image rendering to master extreme jumps, gap crossings, platform climbs, tilted ramps, and handstands. In Stage 2, the teacher is distilled into a deployable student driven purely by low-rate, noisy, jittered monocular forward depth images and proprioception, transferring zero-shot to hardware.
  2. **Self-Generated Heading**: Facing angled obstacles or narrow takeoff ledges that require adjusting the approach angle, forcing a robot to track an arbitrary external heading command often pushes it into geometric dead ends. Extreme Parkour lets the policy predict its own desired heading direction from the upcoming geometry inside one unified framework, eliciting smooth run-ups, alignment, and leaps using simplified forward-velocity and heading rewards.
  3. **Engineering takeaway**: Demonstrates that without expensive LiDAR, manual gait state machines, or MoCap references, a low-cost quadruped can exhibit extreme outdoor agility via "privileged terrain point cloud → onboard forward depth distillation."

### 2.2 Robot Parkour Learning: Soft-Dynamics Obstacle Penetration Curriculum and Unified GRU Distillation \{#robot-parkour-learning}

- **Primary source**: *Robot Parkour Learning*, **CoRL 2023 Oral** ([arXiv:2309.05665](https://arxiv.org/abs/2309.05665)), by Ziwen Zhuang, Zipeng Fu, Jianren Wang, Christopher G. Atkeson, Sören Schwertfeger, Chelsea Finn, and Hang Zhao. Project page: [robot-parkour.github.io](https://robot-parkour.github.io/) · Open-source repo: [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) · Repo license: **MIT License**.
- **Validated hardware**: Unitree A1 / Go1 quadrupeds (monocular forward depth vision + proprioception).
- **Core design**:
  1. **MoCap-free two-stage direct-collocation-inspired RL curriculum**: If strict rigid-body collisions are enforced from the start on tall climbs, wide leaps, low-clearance crawls, and narrow squeezes, a randomly exploring robot repeatedly crashes into walls and receives zero positive reward. Drawing inspiration from direct collocation in trajectory optimization, the authors split RL into two progressive phases:
     - **Stage 1: Soft-dynamics obstacle penetration + automatic difficulty curriculum**: Allows the robot body to partially penetrate obstacles under a penalized but traversable "soft dynamics constraint," paired with an automatic difficulty curriculum that guides exploration toward macroscopic climbing, crouching, and squeezing strategies;
     - **Stage 2: Hard-collision dynamics fine-tuning**: Switches back to strict non-penetrative rigid-body physics to fine-tune the policy, eliminating clipping habits and sharpening forceful push-offs and obstacle-clearing foot placement.
  2. **Multi-skill specialists distilled into a unified GRU depth student**: After converging privileged specialist policies for distinct obstacle families, all skills are distilled into a single end-to-end visuomotor policy equipped with a **GRU** (Gated Recurrent Unit). Because forward depth cameras hit a near-range blind zone right as the robot approaches or climbs onto an obstacle, the GRU hidden state retains recent frames of obstacle geometry and body pose, allowing one network to recognize obstacle types and trigger the right parkour skill seamlessly on real hardware.

### 2.3 Humanoid Parkour Learning: Prior-Free End-to-End Visual Whole-Body Parkour \{#humanoid-parkour-learning}

- **Primary source**: *Humanoid Parkour Learning*, **CoRL 2024** ([arXiv:2406.10759](https://arxiv.org/abs/2406.10759)), by Ziwen Zhuang, Shenzhe Yao, and Hang Zhao (Shanghai Qi Zhi Institute, ShanghaiTech University, Tsinghua University, and collaborators). Project page: [humanoid4parkour.github.io](https://humanoid4parkour.github.io/).
- **Repository verification notice**: Although the same senior/first-author group open-sourced [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) for quadrupeds, **no dedicated public humanoid parkour codebase has been released officially to date**. During technical evaluation and project scoping, do not mistake the quadruped repository for a ready-to-run humanoid codebase.
- **Validated hardware**: Full-size **Unitree H1** humanoid robot (equipped with an onboard forward-facing depth camera).
- **Core design**:
  1. **Prior-free end-to-end visual whole-body humanoid parkour**: First systematic extension of the "no human MoCap reference—parkour skills emerging purely from physics-simulation curricula" paradigm to a full-size bipedal humanoid. Compared to quadrupeds, a humanoid has a far narrower support polygon, higher CoM, and drastically greater pitch-topple risk at liftoff and bipedal touchdown.
  2. **Privileged training + recurrent visual distillation + joystick direction guidance**: High-dynamic whole-body obstacle skills (covering platform climbs, gap leaps, hurdle jumps, and rough unstructured terrain running) are trained in simulation with privileged state, then distilled into an end-to-end whole-body policy using only onboard depth vision and proprioception. At deployment, an operator supplies **joystick direction commands** while the robot autonomously perceives upcoming terrain and times skill transitions. The paper also shows interface flexibility by overriding upper-body actions for simple mobile manipulation.
  3. **In-repo comparison**: Pair this with the [MicroDuck 12-Step Wall-Jump Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese) to contrast how "MoCap-free curriculum emergence of jumping and roll recovery" scales from a lightweight blind biped to a full-size depth-vision humanoid.

### 2.4 Perceptive Humanoid Parkour (PHP): Motion Matching Chaining and DAgger+RL Visual Parkour \{#perceptive-humanoid-parkour}

- **Primary source**: *Perceptive Humanoid Parkour: Chaining Dynamic Human Skills via Motion Matching*, **RSS 2026** ([arXiv:2602.15827](https://arxiv.org/abs/2602.15827)), by Zhen Wu, Xiaoyu Huang, Lujie Yang, Yuanhang Zhang, Koushil Sreenath, Xi Chen, Pieter Abbeel, Rocky Duan, Angjoo Kanazawa, Carmelo Sferrazza, Guanya Shi, and C. Karen Liu (Amazon FAR, UC Berkeley, CMU, and Stanford University). Project page: [php-parkour.github.io](https://php-parkour.github.io/) · Open-source repo: [amazon-far/php_parkour](https://github.com/amazon-far/php_parkour) · Repo license: **Apache-2.0**.
- **Validated hardware**: **Unitree G1** humanoid robot (onboard depth sensing + proprioception).
- **Core design**:
  1. **Solving "unnatural motion and long-horizon chaining" in prior-free parkour**: Purely reward-shaped prior-free humanoid parkour struggles to discover natural, human-like whole-body coordination when sequences demand hand-assisted climbs, vaults, and roll-offs. **PHP** brings **Motion Matching** from character animation into physical humanoid parkour via a modular three-stage loop:
  2. **Stage 1: Feature-space nearest-neighbor motion matching across atomic skills**: Kinematic and contact features are extracted from retargeted atomic human parkour MoCap clips; nearest-neighbor retrieval in feature space smoothly stitches short clips (stepping, climbing, vaulting, rolling) into long-horizon whole-body reference trajectories—preserving natural human dynamics without brittle hand-authored state machines.
  3. **Stage 2: RL motion-tracking specialist/expert policy**: In physics simulation, an expert policy accesses privileged state and obstacle geometry to master tracking these chained parkour trajectories under realistic multi-rigid-body contact and torque limits.
  4. **Stage 3: Hybrid DAgger + RL distillation into a unified visual student**: Multi-skill experts are distilled via a **joint DAgger and RL objective** into a single deployable student policy. Pure supervised behavior cloning (BC) suffers compounding drift over long-horizon visual parkour; adding interactive RL feedback lets the student make context-aware skill decisions using only **onboard depth camera observations and 2D velocity commands**, dynamically choosing to step over, climb, vault, or roll down across multi-obstacle courses under disturbances.

### 2.5 KungfuBot / PBHC: Physics Filtering and Bi-Level Adaptive Highly-Dynamic Whole-Body Tracking \{#kungfubot-pbhc}

- **Primary source**: *KungfuBot: Physics-Based Humanoid Whole-Body Control for Learning Highly-Dynamic Skills*, **NeurIPS 2025** ([arXiv:2506.12851](https://arxiv.org/abs/2506.12851)), by Weiji Xie, Jinrui Han, Jiakun Zheng, Huanyu Li, Xinzhe Liu, Jiyuan Shi, Weinan Zhang, Chenjia Bai, and Xuelong Li (TeleAI, Shanghai Jiao Tong University, ECUST, Harbin Institute of Technology, and ShanghaiTech University). Project page: [kungfubot.github.io](https://kungfubot.github.io/) · Open-source repo: [TeleHuman/PBHC](https://github.com/TeleHuman/PBHC) · Repo license: **CC BY-NC 4.0** (non-commercial).
- **Validated hardware**: **Unitree G1** humanoid robot.
- **Core design**:
  1. **Targeting extreme highly dynamic whole-body skills** (martial arts, kicks, intricate dance): Unlike steady walking or gentle waving, highly dynamic kung-fu maneuvers combine extreme joint angular accelerations, high-impulse single-leg stances, and violent angular momentum swings where conventional retargeting and fixed-bandwidth tracking rewards collapse.
  2. **Multi-step physics filtering and retargeting pipeline**: In the first phase of **PBHC** (Physics-Based Humanoid Control), SMPL parameters extracted from raw human motion data are evaluated for physical stability indicators such as CoM, Center of Pressure (CoP), and foot-ground contact masks—filtering and correcting frames that violate robot dynamics and balance margins before differential IK and constrained optimization produce high-quality retargeted references (compare with the five artifact fixes in [Motion Tracking §2.3](/docs/practices/humanoid/motion-tracking/placeholder#retargeting)).
  3. **Bi-Level Adaptive Tracking Factor curriculum**: The tolerance/bandwidth factor inside the Gaussian tracking reward is formulated as a bi-level optimization and updated online during RL training from live tracking errors—staying wide early on to preserve usable gradients and tightening automatically as policy competence rises to lock onto dynamic maneuvers.
  4. **Asymmetric Actor-Critic**: During training, the Critic accesses global privileged states and vectorized reward signals for low-variance value estimation, while the Actor remains strictly confined to deployable local proprioception, enabling stable transfer of highly dynamic skills onto a physical Unitree G1.

### 2.6 GentleHumanoid: Embedded Upper-Body Spring Impedance and Task-Adjustable Compliant HRI \{#gentlehumanoid}

- **Primary source**: *GentleHumanoid: Learning Upper-body Compliance for Contact-rich Human and Object Interaction* (2025 arXiv preprint, [arXiv:2511.04679](https://arxiv.org/abs/2511.04679)), by Qingzhou Lu, Yao Feng, Baiyu Shi, Michael Piseno, Zhenan Bao, and C. Karen Liu (Stanford University and Tsinghua University). Project page: [gentle-humanoid.axell.top](https://gentle-humanoid.axell.top) · Open-source repo: [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid).
- **License compliance reminder**: As of this survey's verification, the [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid) repository root **does not contain a standalone `LICENSE` file** (absence of a license file in an open-source repo does *not* equate to public domain or commercial permission). Before academic reproduction, code redistribution, or any commercial prototype integration, **pin a specific commit hash and check for license updates or obtain written authorization from the authors**.
- **Validated hardware**: **Unitree G1** (29-DoF) full-body humanoid robot.
- **Core design**:
  1. **Embedding shoulder–elbow–wrist virtual spring-impedance dynamics directly inside whole-body RL tracking**: Standard whole-body tracking policies look fluid in free space, then fight violently via rigid position feedback the instant a human hand or object makes contact. Rather than bolting on low-gain single-joint PD as an afterthought, GentleHumanoid embeds virtual spring-damper impedance reference dynamics across the **entire shoulder–elbow–wrist kinematic chain** within its whole-body RL framework—allowing external forces to yield naturally with human-like arm coordination while lower-body balance coordinates to keep the robot upright.
  2. **Unifying resistive and guiding contacts**:
     - **Resistive Contact**: Covers pressing against surfaces, hugging, or holding fragile items; the virtual spring anchor stays near the initial contact configuration, generating smooth restoring forces at controlled stiffness without rigid impact spikes;
     - **Guiding Contact**: Covers a human actively pushing, pulling, shaking hands, or guiding the robot's arms; the spring anchor is sampled from plausible poses in a human whole-body motion dataset so the robot complies smoothly with human guidance instead of fighting back.
  3. **Task-Adjustable Force Threshold**: A single policy accepts real-time task conditioning on the maximum safe contact force—lowering the threshold for gentle handshakes, soft hugs, or fragile-object handling, and raising it when needed for load-bearing tasks like sit-to-stand assistance so the arms do not collapse under weight.

---

## 3. Conceptual Mathematical Formulations of Core Mechanisms \{#core-mechanisms-and-formulations}

Using unified instructional notation, this section formalizes three core mechanisms conceptually to clarify physical and optimization intuition rather than copying any single repository line for line.

### 3.1 Soft-Dynamics Penetration Curriculum and Physics-Adaptive Tracking Bandwidth Scheduling \{#curriculum-and-adaptive-tracking}

1. **Soft-dynamics obstacle penetration curriculum** (following Robot Parkour Learning): Let $d_{\text{pen}}(\mathbf{s}_t) \ge 0$ denote the signed penetration depth of robot links into obstacle surfaces ($0$ when clear), and let $\gamma_k \in [0, 1]$ be a curriculum progress variable that increases monotonically with training iteration $k$ and traversal success rate. During the direct-collocation-inspired soft-dynamics stage, bounded penetration is permitted under a progressively tightened penalty before hard non-penetrative physics takes over ($\gamma_k = 1$):

$$
\begin{equation}\label{eq:soft-penetration-curriculum}
r_t^{\text{parkour}}(\gamma_k)
= r_t^{\text{prog}}(\mathbf{s}_t, \mathbf{a}_t)
- \mathcal{R}_{\text{reg}}(\mathbf{a}_t)
- w_{\text{pen}}(\gamma_k)\, \max\!\bigl(0,\; d_{\text{pen}}(\mathbf{s}_t) - \delta_{\text{allow}}(\gamma_k)\bigr)^2,
\qquad
\delta_{\text{allow}}(\gamma_k) = (1 - \gamma_k)\,\delta_0
\end{equation}
$$

Equation $\eqref{eq:soft-penetration-curriculum}$ highlights how the two-stage curriculum bridges gradients: $r_t^{\text{prog}}$ rewards forward and obstacle-clearing progress while $\mathcal{R}_{\text{reg}}$ regularizes action smoothness and energy. Early in exploration ($\gamma_k \to 0$), the allowed penetration margin $\delta_{\text{allow}}(\gamma_k) \approx \delta_0$ and low penalty weight $w_{\text{pen}}(\gamma_k)$ prevent immediate collision termination at zero progress; as $\gamma_k \to 1$, $\delta_{\text{allow}} \to 0$ and the simulator switches back to strict zero-penetration rigid contact, forcing convergence onto physically valid obstacle-clearing trajectories.

2. **Bi-level adaptive tracking-factor scheduling** (following KungfuBot / PBHC): In highly dynamic whole-body tracking, let $e_j(t)$ be the instantaneous tracking error of quantity $j$ (joint angle, end-effector keypoint, or root pose), scored by a Gaussian kernel $\exp\!\bigl(-e_j(t)^2 / \sigma_j(k)^2\bigr)$. A small fixed bandwidth $\sigma_j$ starves early training of gradients whenever $e_j(t) \gg \sigma_j$, whereas a large fixed bandwidth leaves high-skill tracking sloppy. PBHC-style adaptive tracking updates $\sigma_j(k)$ online from rollout errors (expressed conceptually below):

$$
\begin{equation}\label{eq:adaptive-tracking-factor}
\sigma_j(k+1) = \operatorname{clip}\!\Bigl(
  (1 - \eta)\,\sigma_j(k) + \eta\,\beta_j\,\bar{e}_j(k),\;
  \sigma_{j,\min},\;
  \sigma_{j,\max}
\Bigr),
\qquad
r_t^{\text{adapt}} = \sum_{j \in \mathcal{J}} w_j \exp\!\left(-\frac{e_j(t)^2}{\sigma_j(k)^2}\right)
\end{equation}
$$

In Eq. $\eqref{eq:adaptive-tracking-factor}$, $\bar{e}_j(k)$ is the aggregated rollout error at iteration $k$, $\eta \in (0, 1)$ is the smoothing step size, $\beta_j > 0$ scales error magnitude to target kernel width, and $[\sigma_{j,\min}, \sigma_{j,\max}]$ prevents bandwidth collapse or unbounded slack. Through $\eqref{eq:adaptive-tracking-factor}$, tracking precision tightens automatically in closed loop as policy skill improves, avoiding manual retuning of Gaussian widths per martial-arts or dance clip.

### 3.2 Rigid Position Tracking vs. Upper-Body Spring-Impedance Reference Modification and Force Clamping \{#rigid-vs-spring-impedance}

In [Controllers Ch. 6: Impedance and Force Control](/docs/foundations/controllers/impedance-force-control), we established the classic end-effector virtual spring-damper relation $F = K(x^* - x) + D(\dot{x}^* - \dot{x})$ and admittance-style position modification. When embedded inside a 29-DoF humanoid whole-body RL tracker (as in **GentleHumanoid**), the crucial shift is that **instead of blindly chasing a contact-free reference $\mathbf{x}_t^{\text{nom}}$, external contact maps through shoulder–elbow–wrist virtual spring-impedance dynamics into a compliant modified reference**.

Let $\mathbf{x}_t^{\text{upper}}, \dot{\mathbf{x}}_t^{\text{upper}}$ denote the current generalized pose and velocity along the upper-body chain (shoulder, elbow, wrist), and let $\mathbf{x}_t^{\text{anchor}}, \dot{\mathbf{x}}_t^{\text{anchor}}$ denote the generalized pose and velocity of the virtual spring anchor (anchored at the contact-onset configuration for resistive contact, or sampled from human guiding-pose priors for guiding contact). When external contact deflects the upper body away from this anchor, the nominal spring-impedance restoring wrench is represented conceptually as:

$$
\begin{equation}\label{eq:upper-spring-impedance}
\mathbf{f}_t^{\text{imp}}
= \mathbf{K}_p\bigl(\mathbf{x}_t^{\text{anchor}} - \mathbf{x}_t^{\text{upper}}\bigr)
+ \mathbf{K}_d\bigl(\dot{\mathbf{x}}_t^{\text{anchor}} - \dot{\mathbf{x}}_t^{\text{upper}}\bigr)
\end{equation}
$$

Equation $\eqref{eq:upper-spring-impedance}$ defines the nominal restoring wrench with task-space stiffness and damping matrices $\mathbf{K}_p, \mathbf{K}_d \succ 0$ spanning shoulder–elbow–wrist. Unlike rigid position tracking (effectively $\mathbf{K}_p \to \infty$, fighting any deviation back to zero), Eq. $\eqref{eq:upper-spring-impedance}$ yields smoothly with bounded deflection under contact or human pushes.

To enforce task-specific safety limits across diverse HRI scenarios, the restoring force is radially clamped by a **task-adjustable force threshold** $F_{\max}^{\text{task}} > 0$, producing the admittance-modified upper-body target $\tilde{\mathbf{x}}_t^{\text{ref}}$ passed to the whole-body tracker:

$$
\begin{equation}\label{eq:force-clamped-reference}
\mathbf{f}_t^{\text{safe}}
= \min\!\left(1,\; \frac{F_{\max}^{\text{task}}}{\|\mathbf{f}_t^{\text{imp}}\|_2 + \varepsilon}\right)\mathbf{f}_t^{\text{imp}},
\qquad
\tilde{\mathbf{x}}_t^{\text{ref}}
= \mathbf{x}_t^{\text{upper}} + \mathbf{K}_p^{-1}\Bigl(\mathbf{f}_t^{\text{safe}} - \mathbf{K}_d\bigl(\dot{\mathbf{x}}_t^{\text{anchor}} - \dot{\mathbf{x}}_t^{\text{upper}}\bigr)\Bigr)
\end{equation}
$$

Equation $\eqref{eq:force-clamped-reference}$ illustrates how force clamping and physical impedance cooperate ($\varepsilon > 0$ avoids division by zero):

- **Below threshold** ($\|\mathbf{f}_t^{\text{imp}}\|_2 \le F_{\max}^{\text{task}}$): The scaling factor equals $1$, $\mathbf{f}_t^{\text{safe}} = \mathbf{f}_t^{\text{imp}}$, and substituting $\eqref{eq:upper-spring-impedance}$ recovers $\tilde{\mathbf{x}}_t^{\text{ref}} = \mathbf{x}_t^{\text{anchor}}$ exactly—delivering the spring-damper compliance specified by $(\mathbf{K}_p, \mathbf{K}_d)$ for both gentle surface contact and human-guided motion;
- **At threshold** ($\|\mathbf{f}_t^{\text{imp}}\|_2 > F_{\max}^{\text{task}}$): The force is smoothly clamped onto the safety sphere $\|\mathbf{f}_t^{\text{safe}}\|_2 = F_{\max}^{\text{task}}$, letting the modified reference give way with the external push and eliminating rigid-tracking impact spikes. Conditioning the whole-body policy on this threshold ensures lower-body stance and CoM balance adapt simultaneously whenever one or both arms yield or bear load.

---

## 4. Cross-System Engineering and License Matrix \{#comparison-and-license-matrix}

The table below compiles verified public facts and open-source licensing boundaries across all six systems. **Because hardware platforms, obstacle geometries, sensor suites, and evaluation protocols differ across papers, this matrix deliberately avoids stitching together cross-condition jump-height, speed, success-rate, or training-time leaderboards.**

| Dimension | **Extreme Parkour** | **Robot Parkour Learning** | **Humanoid Parkour Learning** | **PHP** (Perceptive Humanoid Parkour) | **KungfuBot / PBHC** | **GentleHumanoid** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Paper / Venue / Year** | [arXiv:2309.14341](https://arxiv.org/abs/2309.14341)<br/>ICRA 2024 | [arXiv:2309.05665](https://arxiv.org/abs/2309.05665)<br/>CoRL 2023 Oral | [arXiv:2406.10759](https://arxiv.org/abs/2406.10759)<br/>CoRL 2024 | [arXiv:2602.15827](https://arxiv.org/abs/2602.15827)<br/>RSS 2026 | [arXiv:2506.12851](https://arxiv.org/abs/2506.12851)<br/>NeurIPS 2025 | [arXiv:2511.04679](https://arxiv.org/abs/2511.04679)<br/>2025 Preprint |
| **Official Repository** | [chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour) | [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) | No standalone public humanoid repo released (see [humanoid4parkour.github.io](https://humanoid4parkour.github.io/)) | [amazon-far/php_parkour](https://github.com/amazon-far/php_parkour) | [TeleHuman/PBHC](https://github.com/TeleHuman/PBHC) | [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid) |
| **License Status** | **CC BY-NC 4.0** (non-commercial) | **MIT License** | Standalone humanoid code not open-sourced | **Apache-2.0** | **CC BY-NC 4.0** (non-commercial) | **No standalone `LICENSE` file in repo root** (verify at pinned commit with authors) |
| **Validated Hardware** | Unitree A1 & low-cost quadrupeds | Unitree A1 / Go1 quadrupeds | Unitree H1 full-size humanoid | Unitree G1 humanoid | Unitree G1 humanoid | Unitree G1 (29-DoF) humanoid |
| **Exteroception & Inputs** | Onboard monocular forward depth + self-generated heading | Onboard monocular forward depth (GRU memory) | Onboard forward depth + joystick direction commands | Onboard depth vision + 2D velocity commands | Proprioception + retargeted reference trajectory (no external vision) | Proprioception + whole-body reference + task-adjustable force threshold |
| **Motion Prior Dependency** | MoCap-free (emergent via terrain curriculum) | MoCap-free (emergent via soft-penetration curriculum) | MoCap-free (emergent via privileged sim curriculum) | **Atomic human parkour MoCap + feature-space motion matching** | **Highly dynamic human MoCap + multi-step physics filtering** | **Human motion prior + resistive/guiding spring anchors** |
| **Core Algorithmic Highlight** | Privileged scandots → depth 2-stage distillation + self-generated heading | Stage 1 soft-penetration auto-curriculum → Stage 2 hard fine-tuning + GRU | End-to-end depth-vision whole-body parkour + joystick steering | Motion-matching long-horizon chaining → RL expert → DAgger+RL vision student | Multi-step physics filtering + bi-level adaptive tracking factor + asymmetric Actor-Critic | Shoulder–elbow–wrist spring impedance in WBC + unified resistive/guiding + force clamp |
| **Commercial & Engineering Fit** | Academic quadruped parkour baseline (check NC clause) | Commercially permissive quadruped visual parkour starter stack | Literature reference for prior-free humanoid visual parkour | Commercially permissive (Apache-2.0) modular humanoid visual parkour stack | Academic benchmark for highly dynamic whole-body tracking (check NC clause) | Frontier reference for compliant humanoid HRI (secure explicit license first) |

```mermaid
flowchart TD
    START{"What is your primary engineering objective?"}
    START -->|"Low-cost quadruped visual parkour with permissive license"| Q1["Robot Parkour Learning<br/>(MIT · Soft-Penetration Curriculum + GRU Distillation)"]
    START -->|"Academic quadruped study: monocular depth + autonomous heading"| Q2["Extreme Parkour<br/>(CC BY-NC 4.0 · Scandots Distillation)"]
    START -->|"Long-horizon multi-obstacle humanoid visual parkour + permissive stack"| Q3["Perceptive Humanoid Parkour / PHP<br/>(Apache-2.0 · Motion Matching + DAgger+RL)"]
    START -->|"Proprioceptive extreme highly dynamic skills (martial arts / dance)"| Q4["KungfuBot / PBHC<br/>(CC BY-NC 4.0 · Physics Filtering + Adaptive Tracking Factor)"]
    START -->|"Close HRI, sit-to-stand assistance, or fragile-object contact"| Q5["GentleHumanoid Paradigm<br/>(Upper-Body Spring Impedance + Task Force Threshold; verify license first)"]
```

---

## 5. Rigid Position Tracking vs. Compliant Impedance Failure Modes & Troubleshooting \{#rigid-vs-compliant-failures}

Transitioning from simulation to physical hardware exposes sharply different—often mirror-image—failure signatures across agile parkour, rigid dynamic tracking, and compliant upper-body impedance interaction. The checklist below covers eight frequent failure modes, their causes, and engineering mitigations:

| # | Failure Mode | Typical Paradigm | Symptoms & Root Causes | Diagnostic Signals | Engineering Mitigation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Contact force spikes & overcurrent trips under rigid tracking** | Rigid position tracking / high-dynamic WBC | End-effector hits a human hand, table, or unmodeled obstacle while a stiff position loop tries to force error to zero, spiking motor torque and triggering drive overcurrent | Compare commanded vs. measured joint error `|q_cmd - q|`, phase current / estimated torque peaks, and force-sensor jumps at contact | Insert the admittance/impedance layer and force threshold clamp from Eqs. $\eqref{eq:upper-spring-impedance}$–$\eqref{eq:force-clamped-reference}$; cap stiffness gains separately for contact vs. free-space phases |
| **2** | **Task collapse or gravity sag from overly soft compliance** | Upper-body compliant impedance | Setting virtual stiffness $\mathbf{K}_p$ or force threshold $F_{\max}^{\text{task}}$ too low for safety causes held loads to droop or arms to collapse during sit-to-stand support | Monitor steady-state end-effector droop under payload, gravity feedforward residuals, and force-clamp duty cycle | Compensate upper-body gravity accurately and schedule $F_{\max}^{\text{task}}$ per task tier (low for light touch, higher for load support) instead of using one ultra-soft setting |
| **3** | **High-frequency contact chattering from underdamping** | Compliant impedance / rigid-to-soft transitions | Insufficient virtual damping $\mathbf{K}_d$ or pure delay in force estimation/bus comms injects energy against stiff surfaces, causing rapid bounce oscillation | Run spectral analysis on end-effector velocity, estimated contact force, and `action_rate` to match oscillation against bus/policy delay | Raise damping ratio and cap maximum virtual stiffness within the delay-stability margin; apply low-lag filtering to force estimates and penalize `action_rate` |
| **4** | **Upper-body compliance fights lower-body balance** | Whole-body compliant interaction | Large compliant arm yielding shifts whole-body CoM and angular momentum; if the lower body ignores contact state or follows a nominal gait, the robot is pulled over | Plot estimated upper-body force alongside projected CoM margin inside the support polygon and stance-foot slip velocity | Fold force-threshold conditioning and compliant upper-body targets into a **unified whole-body policy** (as in GentleHumanoid) and apply random upper-body pushes during training |
| **5** | **Tracking bandwidth mismatch stalls early gradients or blurs late precision** | Highly dynamic whole-body tracking | An overly narrow fixed Gaussian kernel yields near-zero early reward on agile skills (policy gives up standing still); too wide leaves landing poses sloppy | Plot per-term rollout error $\bar{e}_j(k)$ against exponential reward means across iterations to detect saturation near `0` or `1` | Use the **bi-level adaptive tracking factor** in Eq. $\eqref{eq:adaptive-tracking-factor}$ (PBHC) alongside hard-frame-weighted RSI from [Motion Tracking §3.1](/docs/practices/humanoid/motion-tracking/placeholder#rl-tracking) |
| **6** | **Depth blind zones, motion blur, and glare cause mistimed jumps** | Depth-perceptive parkour | Approaching close to obstacles drops below minimum depth range; fast running induces rolling-shutter/motion blur or specular floor holes, causing premature or late jumps | Replay raw onboard depth frames, valid-pixel ratio, frame rate, and timestamp lag offline; audit sim noise randomization coverage | Add recurrent memory (e.g., GRU) in the student to bridge near-range blind zones; randomize depth holes, frame delay, exposure, and extrinsic jitter during training |
| **7** | **Residual clipping habits from soft penetration trip real feet** | Prior-free parkour (soft → hard curriculum) | Insufficient Stage-2 hard-collision fine-tuning or tight foot-clearance margins let the policy graze obstacles cleanly in sim yet snag toes on hardware | Measure minimum swing-foot/shin clearance and non-sole contact counts in hard-collision simulation replays | Extend Stage-2 hard-collision fine-tuning with explicit non-sole graze penalties and swing-clearance margins; regress across perturbed obstacle sizes before deployment |
| **8** | **Step jumps in force threshold or estimator zero-drift** | Task-adjustable threshold HRI | Stepping $F_{\max}^{\text{task}}$ instantaneously mid-run, or thermal/friction drift in external force estimation, falsely triggers clamping in free air | Check baseline force-estimator drift while stationary unloaded and first-difference spikes in target pose at task switches | Apply a rate-limited ramp to $F_{\max}^{\text{task}}$ transitions, run zero-offset calibration at stationary power-on, and gate outlier force estimates |

---

## 6. Hardware Safety Guardrails, GPU Compute Tiers, and Transparency Boundaries \{#safety-and-compute-boundaries}

### 6.1 Hardware Safety Guardrails for Agile Parkour and Close-Proximity HRI \{#hardware-safety-guardrails}

Agile parkour entails high-kinetic-energy airborne drops, while close-proximity HRI places humans directly inside the robot's motion envelope—neither domain permits cutting corners on physical safety (see [Physical Safety Engineering and Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) for electrical isolation, brakes, and FTA methodology):

- [ ] **Overhead gantry and belay tether**: Whether running quadruped/humanoid obstacle leaps (Extreme Parkour / PHP), highly dynamic martial arts (PBHC), or upper-body push-pull HRI (GentleHumanoid), keep a load-rated overhead gantry or belay harness attached throughout early testing so an unstable fall never slams into hard flooring or test personnel.
- [ ] **High-density crash mats**: Line jump, climb, and drop zones with thick, high-density crash mats while checking surface static friction against simulation settings (overly soft or slick mats can twist ankles and trigger landing slip).
- [ ] **Two-person operation and hardwired STO / physical E-stop**: Solo hardware testing is strictly prohibited. A dedicated safety spotter with an unobstructed view outside the robot's fall envelope must hold an independent hardwired E-stop / **Safe Torque Off (STO)** switch cutting bus power—never rely on a keyboard interrupt.
- [ ] **Progressive speed/obstacle staging and benchtop force verification**:
  - Parkour and dynamic skills must follow the staged acceptance ladder: **suspended unloaded power-on → flat low-speed baseline → low single obstacle → incrementally taller/wider multi-obstacle chaining**;
  - Before allowing human contact with a compliant HRI policy, verify peak contact forces, yielding latency, and E-stop unloading across each $F_{\max}^{\text{task}}$ tier on a **static force-measurement rig or anthropomorphic mannequin** before bringing in trained human participants.
- [ ] **Seven pre-deployment Sim2Sim gates**: Any exported ONNX / TensorRT policy must pass all [seven Sim2Sim gates in Motion Tracking §6](/docs/practices/humanoid/motion-tracking/placeholder#practice) (name-based joint mapping, observation/frame sign parity, single-frame numerical contract, control-rate & PD match, reset completeness, software fault traps, and multi-direction push regression) before touching hardware.

### 6.2 Four GPU Simulation Training Resource Tiers and Scope \{#compute-resource-tiers}

| Resource Tier | Typical Hardware | Suitable Study, Experiment, and Verification Scope | What to Avoid Forcing |
| :--- | :--- | :--- | :--- |
| **Tier 1: CPU-Only / Laptop** | No discrete GPU; browser & Python | Study the six architectures and Eqs. $\eqref{eq:soft-penetration-curriculum}$–$\eqref{eq:force-clamped-reference}$; push-test G1 / H1 / Go2 in the [Online Simulation Lab](/simulation); run the [Bimanual Impedance Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) and [LIPM Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox) for force-clamping and balance intuition | Parallel depth rendering and large-scale whole-body RL parkour training |
| **Tier 2: Single-GPU Workstation** (16–24 GB VRAM) | RTX 4080 / 4090 class | Reproduce lightweight quadruped privileged parkour baselines, debug **PBHC** physics-filtered retargeting and single-clip sim training, run **PHP / GentleHumanoid** open-source inference and MuJoCo Sim2Sim checks | Large-scale multi-skill distillation with parallel multi-camera depth rendering |
| **Tier 3: Lab Multi-GPU Node** (4–8× GPUs) | A100 / H100 / H200 class | Run full two-stage privileged-to-depth parkour distillation, **PHP** motion-matching specialists and DAgger+RL visual students, **PBHC** batch highly dynamic skill training, and **GentleHumanoid** broad contact-perturbation DR | Flashing uncalibrated checkpoints directly to hardware without safety acceptance |
| **Tier 4: Physical Robot + Safety Rig** | Quadruped (Unitree A1 / Go1) or humanoid (Unitree H1 / G1 29-DoF) + gantry + crash mats + force rig | Real depth-camera calibration, staged obstacle testing, PBHC hardware dynamic verification, and compliant HRI trials after mannequin/force-rig calibration | Running hardware without a gantry, crash mats, or a hardwired STO E-stop |

### 6.3 Transparency Notice: Pure Literature Survey and Zero-Fabrication Boundaries \{#validation-boundary}

:::note[Transparency Notice: Pure Literature Survey Boundaries and License Compliance]
1. **Not trained on local GPUs or tested on physical hardware by this repo**: Every mechanism breakdown, author team, hardware platform, repository URL, and license note for Extreme Parkour, Robot Parkour Learning, Humanoid Parkour Learning, PHP, KungfuBot / PBHC, and GentleHumanoid is verified from public arXiv pages, official project sites, and GitHub repositories—**not reproduced or benchmarked on this repository's GPUs or physical robots**.
2. **Strictly no cross-condition or fabricated quantitative claims**: This guide **neither contains nor fabricates** unverified jump heights, traversal distances, running speeds, task success counts, measured contact-force curves, or GPU training durations. Consult the primary papers in Section 8 directly for experiment-specific numbers.
3. **Verify open-source licenses and code availability before project kickoff**: **Extreme Parkour** and **KungfuBot / PBHC** carry **CC BY-NC 4.0** (non-commercial); **Humanoid Parkour Learning** has not released a standalone public humanoid repo; and **GentleHumanoid** currently lacks a standalone `LICENSE` file in its repository root—pin a fixed commit and confirm licensing terms with the authors before reuse or commercial deployment.
:::

---

## 7. Bidirectional In-Repo Links and Translation Status \{#internal-links}

- **Humanoid motion tracking, general WBC & teleoperation main track** (trilingual): [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [Humanoid Whole-Body Teleoperation, Closed-Loop Drift Correction, and Learning Interaction from Video (OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI)](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [Bipedal Dynamic Balance and Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point Push-Recovery Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **Impedance control, tactile VLA & physical safety foundations** (trilingual): [Controllers Ch. 6: Impedance and Force Control](/docs/foundations/controllers/impedance-force-control) · [Bimanual Cooperative Impedance & Internal-Force Allocation Pure-CPU Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [VLA Ch. 17: Force-Aware and Visuo-Tactile VLA Frontier](/docs/foundations/vla/tactile-and-force-aware-vla) · [Physical Safety Engineering and Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees)
- **Cross-simulator & Sim2Real verification stack** (trilingual): [Sim2Sim Verification Practical Guide](/docs/practices/quadruped/sim2sim/placeholder) · [Sim2Real Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder) · [Embodied AI Technical Roadmap](/docs/overview/embodied-ai-roadmap)
- **In-repo MoCap-free curricula & humanoid hands-on comparisons** (the three tracks below are currently in Chinese; EN/IT pages automatically fall back to the Chinese source): [MicroDuck 12-Step Wall-Jump Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese) · [Unitree G1 Ch. 3: AMP, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) · [Flamingo ONNX Export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese)
- **Zero-setup live playground**: Open the [Online Simulation Lab](/simulation) and press `P` on **Unitree G1 / H1 / H1-2 / Go2 / MicroDuck** to experience push disturbances and closed-loop recovery live.

---

## 8. Primary Papers, Project Pages, and Open-Source Repositories \{#references}

1. Cheng, X., Shi, K., Agarwal, A., & Pathak, D. (2024 / ICRA 2024). *Extreme Parkour with Legged Robots*. [arXiv:2309.14341](https://arxiv.org/abs/2309.14341) · [extreme-parkour.github.io](https://extreme-parkour.github.io/) · [chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour) (CC BY-NC 4.0).
2. Zhuang, Z., Fu, Z., Wang, J., Atkeson, C. G., Schwertfeger, S., Finn, C., & Zhao, H. (2023 / CoRL 2023 Oral). *Robot Parkour Learning*. [arXiv:2309.05665](https://arxiv.org/abs/2309.05665) · [robot-parkour.github.io](https://robot-parkour.github.io/) · [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) (MIT License).
3. Zhuang, Z., Yao, S., & Zhao, H. (2024 / CoRL 2024). *Humanoid Parkour Learning*. [arXiv:2406.10759](https://arxiv.org/abs/2406.10759) · [humanoid4parkour.github.io](https://humanoid4parkour.github.io/) (no standalone public humanoid repo released).
4. Wu, Z., Huang, X., Yang, L., Zhang, Y., Sreenath, K., Chen, X., Abbeel, P., Duan, R., Kanazawa, A., Sferrazza, C., Shi, G., & Liu, C. K. (2026 / RSS 2026). *Perceptive Humanoid Parkour: Chaining Dynamic Human Skills via Motion Matching*. [arXiv:2602.15827](https://arxiv.org/abs/2602.15827) · [php-parkour.github.io](https://php-parkour.github.io/) · [amazon-far/php_parkour](https://github.com/amazon-far/php_parkour) (Apache-2.0).
5. Xie, W., Han, J., Zheng, J., Li, H., Liu, X., Shi, J., Zhang, W., Bai, C., & Li, X. (2025 / NeurIPS 2025). *KungfuBot: Physics-Based Humanoid Whole-Body Control for Learning Highly-Dynamic Skills*. [arXiv:2506.12851](https://arxiv.org/abs/2506.12851) · [kungfubot.github.io](https://kungfubot.github.io/) · [TeleHuman/PBHC](https://github.com/TeleHuman/PBHC) (CC BY-NC 4.0).
6. Lu, Q., Feng, Y., Shi, B., Piseno, M., Bao, Z., & Liu, C. K. (2025). *GentleHumanoid: Learning Upper-body Compliance for Contact-rich Human and Object Interaction*. [arXiv:2511.04679](https://arxiv.org/abs/2511.04679) · [gentle-humanoid.axell.top](https://gentle-humanoid.axell.top) · [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid) (no standalone `LICENSE` file in repo root; verify at pinned commit and with authors).
