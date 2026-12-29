---
title: "Biped series"
description: "Biped, wheeled-biped, and humanoid project overview: 6-chapter Flamingo wheeled-biped course (Isaac Lab + CaT + MuJoCo Sim2Sim), MicroDuck RL flat walking/stand-up/ball-kick, 12-step wall-jump & roll curriculum, and AMD ROCm parallel training."
sidebar_position: 1
displayed_sidebar: practicesHumanoidSidebar
---

# Biped series

Focused on high-dynamic underactuated balance, reinforcement learning, and cross-simulator verification for biped, wheeled-biped, and humanoid robots, this track covers two complete hands-on pipelines: the **6-chapter 8-DoF Flamingo wheeled-biped course** built on **NVIDIA Isaac Lab + constrained RL (CaT, Constraints as Terminations) + ONNX + MuJoCo Sim2Sim**, and **MicroDuck RL**, progressing from interactive reward experiments to a **12-step long-chain curriculum (run → jump → clear wall → forward roll → stand up)**.

## 🗂️ Project overview \{#projects}

| Category | Project | Description |
| :--- | :--- | :--- |
| Full-size humanoid (4 parts) | [Unitree G1 humanoid locomotion](/docs/practices/humanoid/unitree-g1/) | Deep dive into 16 reward terms, 10,000-iteration PPO curves, 0.2–0.8 m/s multi-speed MuJoCo Sim2Sim, and [browser LSTM simulation](/simulation), extending to AMP, Get-Up, and GR00T WBC |
| Wheeled-biped full course (6 chapters) | [Flamingo wheeled biped · Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) | Centered on an 8-DoF wheeled-biped robot, spanning delayed/geared actuator modeling, 4,096-env parallel PPO, constrained RL (CaT), fused ONNX export, and zero-shot MuJoCo disturbance stress-testing |
| Beginner hands-on track | [MicroDuck RL: teach a biped duck one skill](/docs/practices/humanoid/microduck-rl/) | Build intuition via in-browser motion playback and interactive reward design labs, then launch your first biped PPO training with `mjlab` + MuJoCo Warp |
| Advanced curriculum learning | [MicroDuck wall-jump curriculum: 12 steps for run, jump & roll](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Chain approach run, takeoff, clearing a 5 cm low wall, forward roll, and stand-up continuation across 12 steps, dissecting mirror symmetry loss, anti-reward-hacking rewards, and reverse curriculum breakthroughs |
| Benchmarks & exploration | [MicroDuck: experiment notes & creative motions](/docs/practices/humanoid/microduck-rl/experiment-notes) | Roller stand-up, roller swizzle, ball kick with recovery, fixed-condition offscreen acceptance metrics across modes, and creative motion exploration |
| AMD flagship | [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) | Compile ROCm Warp / MuJoCo Warp from source on Radeon AI PRO R9700, fix dynamic contact caching, and run long-horizon biped PPO training |
| Advanced topics (3 parts) | [Bipedal dynamic balance](/docs/practices/humanoid/balance-control/placeholder) / [Whole-body motion tracking](/docs/practices/humanoid/motion-tracking/placeholder) / [Bipedal task planning](/docs/practices/humanoid/task-planning-demo/placeholder) | Disturbance-rejection balance and external push recovery (including [Unitree G1 online simulation](/simulation)), whole-body mocap retargeting & tracking, and high-level skill orchestration |

## 🎬 Demos \{#demos}

### Unitree G1 humanoid locomotion & Flamingo wheeled-biped parallel training \{#flamingo-demos}

| [![Unitree G1 multi-speed MuJoCo Sim2Sim comparison](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_speed_comparison.gif)](/docs/practices/humanoid/unitree-g1/)<br/>**[Unitree G1 humanoid locomotion (4 parts)](/docs/practices/humanoid/unitree-g1/)**<br/>16 reward terms · 10,000-iter PPO · Multi-speed Sim2Sim · Live browser LSTM push test | [![Multiple Flamingo wheeled-biped robots in parallel Isaac Lab simulation](@site/docs/practices/humanoid/flamingo-isaaclab/figs/hero_swarm.gif)](/docs/practices/humanoid/flamingo-isaaclab/intro)<br/>**[Flamingo wheeled biped · 6-chapter Isaac Lab course](/docs/practices/humanoid/flamingo-isaaclab/intro)**<br/>8-DoF wheeled-leg underactuated balance · PPO vs CaT constrained RL · MuJoCo push stress-test |
| :---: | :---: |

### MicroDuck foundational motions & fixed-condition acceptance \{#microduck-demos}

| [![MicroDuck stable walking and roller swizzle](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.gif)](/docs/practices/humanoid/microduck-rl/)<br/>**[MicroDuck stable walking & roller swizzle](/docs/practices/humanoid/microduck-rl/)**<br/>mjlab + MuJoCo Warp · Fixed-condition zero-fall frame playback | [![MicroDuck prone autonomous stand-up](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.gif)](/docs/practices/humanoid/microduck-rl/experiment-notes)<br/>**[MicroDuck prone autonomous stand-up](/docs/practices/humanoid/microduck-rl/experiment-notes)**<br/>RollerStandUp · Pushing up from prone and recovering upright balance | [![MicroDuck ball kick and recovery balance](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.gif)](/docs/practices/humanoid/microduck-rl/)<br/>**[MicroDuck ball kick & recovery balance](/docs/practices/humanoid/microduck-rl/)**<br/>BallKick-Flat · Stance-leg stabilization, swing-leg kick, and steady recovery |
| :---: | :---: | :---: |

### 12-step wall-jump curriculum & AMD ROCm parallel training \{#curriculum-demos}

| [![MicroDuck flat-ground forward roll base skill](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/Mjlab-Roulade-Flat-MicroDuck.gif)](/docs/practices/humanoid/microduck-rl/wall-curriculum)<br/>**[Step 0: flat-ground forward roll (Roulade)](/docs/practices/humanoid/microduck-rl/wall-curriculum)**<br/>Precursor base skill · Rolling angular momentum and tucked-knee transition | [![MicroDuck 5 cm wall-jump run-roll-standup chain](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b22_5cm_v2.gif)](/docs/practices/humanoid/microduck-rl/wall-curriculum)<br/>**[Step 12: 5 cm wall-jump full chain](/docs/practices/humanoid/microduck-rl/wall-curriculum)**<br/>Approach → leap over low wall → forward roll cushioning → stand up and keep running | [![MicroDuck AMD ROCm R9700 measured gait](@site/docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif)](/docs/practices/amd/microduck-rl)<br/>**[MicroDuck RL · AMD ROCm benchmark](/docs/practices/amd/microduck-rl)**<br/>Radeon R9700 · ROCm MuJoCo Warp parallel PPO gait |
| :---: | :---: | :---: |

## 🧭 Course outline \{#outline}

### 0. Unitree G1 humanoid locomotion (4 full guides) \{#unitree-g1-course}

Centered on Unitree G1 (12-DoF lower-body locomotion track + 29-DoF whole-body control extension), connecting 16-term reward breakdowns, 10k-iteration training diagnostics, multi-speed MuJoCo Sim2Sim, browser stateless LSTM deployment, and advanced notes on AMP / Get-Up / GR00T WBC.

| Guide | Core content |
| :--- | :--- |
| [Unitree G1 locomotion overview](/docs/practices/humanoid/unitree-g1/) | 12-DoF / 29-DoF specs, 47D observation contract, 10k-iter baseline metrics, and [online simulation](/simulation) entry |
| [1. Rewards & training dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) | 16 reward terms in 6 groups, formula & weight scale table, survive-first-then-accelerate curves, and post-8,000-iter rebalancing attribution |
| [2. Sim2Sim & browser LSTM](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) | Single-process / DDS two-tier Sim2Sim, 0.2/0.5/0.8 m/s playback comparison, stateless LSTM ONNX, and 24 MB → 1.49 MB mesh decimation |
| [3. AMP, Get-Up & GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | AMP reproduction and avoiding RSI teleportation artifacts, HoST/HumanUP anti-flip stand-up recipes, and SONIC Latent Action architecture |

### 1. Flamingo wheeled biped · Isaac Lab (6-chapter full course) \{#flamingo-course}

Focusing on wheeled-inverted-pendulum underactuated balance and heterogeneous wheel-leg control, reproducing the mainstream industrial workflow: "large-scale Isaac Lab training → constrained RL optimization → ONNX deployment graph baking → cross-engine MuJoCo stress-testing".

| Chapter | Core content |
| :--- | :--- |
| [0. Course overview](/docs/practices/humanoid/flamingo-isaaclab/intro) | Wheeled-biped underactuation, end-to-end architecture diagram, and dual-environment isolation (Isaac Sim 4.5 + Isaac Lab 2.1 / MuJoCo) |
| [1. Robot modeling & env registration](/docs/practices/humanoid/flamingo-isaaclab/robot-and-env) | 8-DoF wheel-leg topology, knee timing-belt reduction ratio `-1.5`, `0~20 ms` delayed actuators, hybrid actions, and asymmetric stacked observations |
| [2. Reward design & PPO training](/docs/practices/humanoid/flamingo-isaaclab/reward-and-ppo) | Non-minimum-phase takeoff analysis, 16-term reward breakdown, 3-layer domain randomization, 4,096-env parallel PPO, and 4 pathological gait fixes |
| [3. Constrained RL (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) | Constraints as Terminations stochastic virtual termination and continuous GAE discounting derivation, `ConstraintManager` code, and PPO comparison |
| [4. Policy export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) | `Normalizer + Actor` fused ONNX export, solving 5 cross-engine pitfalls (DFS/BFS joint order, quaternions, etc.), and zero-shot closed loop |
| [5. Robustness & disturbance evaluation](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) | Sagittal/coronal velocity impulses, low-friction surfaces, inertia-tensor triangle-inequality balancing, and 5-metric quantitative matrix |
| [6. Project retrospective & engineering delivery](/docs/practices/humanoid/flamingo-isaaclab/delivery-and-interview) | Standardized delivery checklist, 4 architectural trade-offs, backflip/stair roadmap, and 5 in-depth interview Q&As |

### 2. MicroDuck RL foundations & reward engineering \{#microduck-basics}

No need to derive every RL equation up front: build intuition for observations, actions, reward weights, and reward hacking through interactive browser labs, then run full training and offscreen rendering on a local GPU.

| Guide | Topics |
| :--- | :--- |
| [MicroDuck RL: teach a biped duck one skill](/docs/practices/humanoid/microduck-rl/) | Motion replay gallery, interactive reward lab, `Mjlab-Velocity-Flat-MicroDuck` parallel training, and checkpoint playback |
| [MicroDuck: experiment notes & creative motions](/docs/practices/humanoid/microduck-rl/experiment-notes) | Fixed-seed offscreen acceptance criteria, `evaluation.tsv` quantitative screening, and cross-mode training log retrospective |

### 3. 12-step wall-jump curriculum: multi-stage motion chain design \{#wall-curriculum}

Demonstrates how to scale a single locomotion skill into a highly dynamic, long-horizon motion chain—"approach → jump → clear obstacle → forward roll → stand up and keep running"—with real failure logs and breakthroughs.

| Stage | Core content |
| :--- | :--- |
| [Precursor & takeoff (Steps 0–5)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Flat-ground roll pretraining, wall-free jump guidance, introducing 1 cm / 2 cm real walls, and anti-reward-hacking gates against wall-pushing/crawling |
| [Reverse curriculum breakthrough (Steps 6–9)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Escaping the 180°–220° supine potential well via midroll reverse curriculum initialization to connect post-roll stand-up with continued running |
| [Progressive wall-height acceptance (Steps 10–12)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Keeping reward structure fixed while stepping up wall height along `0.5 cm → 1 cm → 2 cm → 3.5 cm → 5 cm` and passing GIF acceptance |

### 4. AMD ROCm adaptation & advanced directions \{#roadmap}

| Guide | Topics |
| :--- | :--- |
| [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) | Building ROCm Warp / MuJoCo Warp from source, dynamic broadphase contact-cache fix, graph capture regression, and R9700 training benchmarks |
| [Bipedal dynamic balance & disturbance control](/docs/practices/humanoid/balance-control/placeholder) | CoM / angular-momentum and Capture Point balance control, external push testing, and [Unitree G1 online simulation](/simulation) |
| [Whole-body humanoid motion tracking](/docs/practices/humanoid/motion-tracking/placeholder) | Motion-capture reference trajectory retargeting, keypoint tracking reward design, and whole-body imitation policy training |
| [Bipedal high-level task planning](/docs/practices/humanoid/task-planning-demo/placeholder) | High-level multimodal instruction decomposition, state-machine / behavior-tree orchestration, and safe coupling with low-level bipedal skills |
