---
title: "3. Advanced Extensions: AMP, Get-Up & GR00T Whole-Body Control"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "Beyond flat-ground walking: faithful reproduction lessons on Unitree G1 AMP motion imitation (successes and stand-up failure boundaries), anti-flip Get-Up reward design, and the NVIDIA GR00T Whole-Body Control (SONIC) hierarchical architecture."
---

# 3. Advanced Extensions: AMP, Get-Up & GR00T Whole-Body Control

Getting 12-DoF flat-ground walking running is only the first threshold for a humanoid robot. Moving into practical tasks requires answering three harder questions: **how to make gaits look more human-like (AMP), how to stand back up safely after a fall (Get-Up), and how to connect upper-level VLA vision-language models to 29-DoF whole-body control (GR00T WBC / SONIC)**. This chapter unpacks these directions using real experimental records—including critical negative results and debugging pitfalls.

## 1. AMP Motion Imitation Field Notes: Natural Gait and a Subtle "Fake Stand-Up" Trap \{#amp-experience}

**AMP (Adversarial Motion Priors)** adds a style discriminator alongside task rewards, using human motion-capture clips (such as the LAFAN dataset) to teach the policy what natural human motion looks like and drastically reducing manual gait-reward tuning.

We reproduced the `AMP_mjlab` recipe file-by-file on `Unitree-G1-AMP-Flat` (29-DoF, 4096 envs × 25,000 iterations, ~11 hours on a single H200 GPU) and observed a telling **two-sided experimental result**:

- **What succeeded (natural gait + disturbance recovery)**: The policy completed the full training, ONNX export, and deployment loop, produced a natural upright human-like gait, and under a **300 N lateral push** squatted down to `0.65 m` before **continuously standing back up to `0.77 m` without resetting**.
- **What failed (autonomous stand-up from flat on the ground never converged)**: Once automatic environment resets were disabled, testing from prone/supine poses (`root_z = 0.09 m`) or after a **560 N hard knockdown** (`root_z = 0.07 m`) showed the policy only struggling up to roughly `0.20 m` within 12 seconds—with almost no improvement between 10.7k and 25k iterations and `Episode_Reward/track_root_height` stuck around `~0.005`.

:::danger[Evaluation Iron Rule: Watch out for "RSI teleportation fake stand-up"!]
Many AMP configs leave `delay_reset_env_ratio = 1.0` and `max_delay_steps = 250` (~5 seconds) enabled in `play` mode. A robot lying on the floor triggers a **forced reset** after 5 seconds, and Reference State Initialization (RSI) **teleports** it directly onto a random frame from the MoCap get-up clip—if a standing frame is sampled, subsampled snapshots look like the robot "stood up by itself"!

**Correct evaluation protocol**: Always disable delayed resets before testing stand-up (for example, set `max_delay_steps` to `1e7`), and continuously log the `root_z(t)` curve alongside `done/reset` counters to verify **continuous physical climbing** rather than a single-step jump.
:::

**Why did the original recipe fail to learn stand-up?** Root-cause analysis identified three structural factors:
1. **Thin MoCap coverage**: Containing only a single recovery clip (`fallAndGetUp1_subject1`) fails to cover the multimodal prone, supine, and side-lying poses of real falls.
2. **Stand-up reward drowned out by walking rewards**: The height-recovery term only activated for delayed-reset environments and carried weak weight.
3. **Termination penalty suppressed by the delay manager**: Lying still on the ground incurred almost no penalty, trapping the policy in a local optimum of staying flat.

## 2. Dedicated Autonomous Stand-Up (Get-Up): Smooth Recovery Without Dangerous Flips \{#controlled-getup}

Because general walking combined with a single AMP clip rarely solves fall recovery reliably, leading approaches (such as **HoST**, **HumanUP**, and **HiFAR**) adopt a **dedicated Get-Up policy + multi-stage state-machine switching**. Designing a stand-up task that survives real hardware without violent flips hinges on three levers:

| Design Dimension | Typical Failure Mode | Convergent Engineering Recipe |
| :--- | :--- | :--- |
| **Anti-flip / anti-launch regularization** | Policy learns an explosive kick or high-angular-momentum flip that wrecks gearboxes on real hardware | Combine `action_acc_l2`, `joint_vel_l2`, `joint_torques_l2`, and electrical power penalties, annealing early assistive external forces (`apply_external_force_torque`) down to zero via curriculum |
| **Multi-pose initial distribution** | Recovers only from one supine angle and gets stuck when lying on its side | Sample initializations uniformly across prone, supine, left/right side-lying, and random joint perturbations instead of relying on a single MoCap start frame |
| **Pre-training code verification** | Copying paper hyperparameters only to miss an unimplemented built-in reward or mismatched body name | Before launching training, verify every reward function, sensor, `G1_ACTION_SCALE` (not a uniform `0.25` constant—it depends on joint torque/stiffness), and exact link name via `import` in a pinned `mjlab` version |

For a complete curriculum combining bipedal forward rolls and ground recovery, you can also compare the **reverse curriculum breakthrough** (midroll initialization) in this site's [MicroDuck 12-Step Wall-Jump & Roll-Up Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese).

## 3. Whole-Body Control Meets VLA: NVIDIA GR00T Whole-Body Control (SONIC) \{#groot-wbc}

When the task escalates from "walk to a target position" to "**walk to the table, bend down, pick up the red cup, and place it on the tray**," how do 29-DoF whole-body coordination and multimodal language reasoning connect? **NVIDIA GR00T Whole-Body Control** offers a representative hierarchical decoupling design:

```mermaid
flowchart LR
    VLA["High-Level VLA (e.g. Isaac-GR00T N1.7)<br/>Images + Language → Low-Rate Latent Action"] --> SONIC["Low-Level WBC (GEAR-SONIC)<br/>50 Hz Latent Token Decoding → 29-DoF Balance / Walk / Reach"]
    SONIC --> DEPLOY["C++20 + TensorRT / ONNX Runtime<br/>Unitree SDK2 Real-Time Deployment Stack"]
    DEPLOY --> G1["Unitree G1 (MuJoCo Sim2Sim / Real Robot)"]
```

- **Core insight**: Do not ask a billion-parameter VLA to regress 29 joint angles directly at high frequency; let the **VLA decide *what* to do (emitting low-rate SONIC Latent Actions)** while the pretrained **SONIC whole-body controller handles *how* to execute it stably with the whole body at 50 Hz**.
- **Single-GPU workstation vs. cluster split (practical compute boundaries)**:
  - **Single consumer/workstation GPU (e.g., RTX 4080 SUPER 16GB)**: Ideal for MuJoCo simulation verification, SONIC C++ deployment stack integration, VR/gamepad teleoperation data collection, LeRobot dataset curation, and VLA inference client debugging.
  - **Multi-GPU cluster (4–64+ GPUs)**: Handles full pretraining of the SONIC foundation whole-body controller and routine fine-tuning of 3B-class Isaac-GR00T N1.7 models before bringing fine-tuned checkpoints back to the local workstation or robot.
- **Architecture evolution comparison**: For the exact boundary between the **`GR00T N1` paper baseline** (`arXiv:2503.14734`, `2.2B` Eagle-2 + DiT) and the **`Isaac-GR00T N1.7` (`3B`, `Cosmos-Reason2-2B` + `GEAR-SONIC`)** release line cited here—along with cross-embodiment adapters and licensing terms—see [VLA Chapter 14 §4.3: GR00T N1 Baseline & Subsequent Evolution](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).

## 4. Further Reading and Cross-Links \{#next-steps}

- **Hands-on playground**: [Online Simulation Lab (Unitree G1 + Lateral Push)](/simulation)
- **Balance & motion-tracking tracks**: [Bipedal Dynamic Balance & Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder) · [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [High-Level Bipedal Task Planning](/docs/practices/humanoid/task-planning-demo/placeholder)
- **Companion hands-on comparisons**: [Flamingo Wheeled Biped · 6-Chapter Isaac Lab Course](/docs/practices/humanoid/flamingo-isaaclab/intro) · [MicroDuck RL 12-Step Wall-Jump Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese)
- **Upper-level VLA benchmarks & frontiers**: [VLA Chapter 14: SmolVLA, OpenVLA-OFT & GR00T N1 Comparison](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1) (dual-system equations, data pyramid, licensing boundaries, and tri-rate edge mapping) · [VLA Chapter 15: Bimanual & Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) (closed-chain grasp matrix, Helix 35-DoF upper-body boundary, and DexVLA plug-in diffusion experts)

---

Back: [← Unitree G1 Humanoid Locomotion Overview](/docs/practices/humanoid/unitree-g1/)
