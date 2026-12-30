---
title: "Quadruped series"
description: "Quadruped projects: build a robot from scratch with the CS123 simulation course, explore Petoi Quaddle walking simulation, and train Quaddle VLA navigation."
sidebar_position: 1
displayed_sidebar: practicesQuadrupedSidebar
---

# Quadruped series

Explore quadruped modeling, control, reinforcement learning, and multimodal decision-making through projects covering **single-joint PD control, full-body gaits, PPO policy training, browser simulation, and language and vision feedback loops**.

## 🗂️ Project overview \{#projects}

| Category | Project | Description |
| :--- | :--- | :--- |
| Chapter-based course | [Build a quadruped from scratch](/docs/practices/quadruped/cs123/intro) | Eight chapters covering MuJoCo actuators, forward and inverse kinematics, Pupper modeling, open-loop gaits, PPO training, LLM control, and visual ball tracking |
| CPU-only bridge lab | [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/) | Bridges CS123 Ch. 5–6 & Quaddle Appendix C: search a 31D Fourier gait on Pupper v3 with pure-NumPy CMA-ES and stress-test torque-speed droop, latency, backlash, battery sag & 100 perturbed worlds (with failure cases) |
| Cross-backend locomotion & Sim2Sim | [Unitree Go2 locomotion · MJX (ROCm / CUDA)](/docs/practices/amd/unitree-rl-mjx) | Train Go2 velocity policies with MuJoCo MJX / JAX on an 8GB AMD or NVIDIA GPU and export ONNX directly to the official C++ Sim2Sim stack (also playable in the [browser simulator](/simulation)) |
| Flagship full-stack course | [Petoi Quaddle From Zero to One: Control, VLA & Harness](/docs/practices/quadruped/quaddle-mujoco/) | 12 chapters + 3 appendices across a 5-layer stack: browser WASM 46-skill deck, 9/9 stair PPO, 10GB SmolVLA (L2 90% / L3 80% / L4 85%), Embodied Harness fault injection & OpenCat bridge |
| Home robotics | [petoi at family](/docs/practices/quadruped/petoi-at-family) | 70-second video, mapping and recovery after pickup · [Scout hardware test plan](/docs/practices/quadruped/petoi-at-family/scout) |
| Cross-simulator validation | [Sim2Sim validation guide](/docs/practices/quadruped/sim2sim/placeholder) | Cross-engine policy transfer alignment, failure diagnostic checklists, and live Go2 / Flamingo walkthroughs |
| Hardware deployment | [Sim2Real engineering guide](/docs/practices/quadruped/sim2real-guide/placeholder) | End-to-end calibration, system identification, safety guards, and staged bring-up from simulation to quadruped hardware |

## 🎬 Demos \{#demos}

| [![CS123 quadruped gait comparison](@site/docs/practices/quadruped/cs123/figs/lab5_forward_gait_comparison.gif)](/docs/practices/quadruped/cs123/intro)<br/>**[Build a quadruped from scratch](/docs/practices/quadruped/cs123/intro)**<br/>CS123 simulation · Walk / Pace / Bound / Gallop comparison | [![PPO gait policy comparison](@site/docs/practices/quadruped/cs123/figs/lab6_rl_comparison.gif)](/docs/practices/quadruped/cs123/rl-gait)<br/>**[PPO gait policy training](/docs/practices/quadruped/cs123/rl-gait)**<br/>MuJoCo + Stable-Baselines3 · Closed-loop balance and velocity tracking |
| :---: | :---: |

### Build a quadruped from scratch · Chapter demos \{#cs123-gifs}

| [![HFE joint tracking a sine trajectory](@site/docs/practices/quadruped/cs123/figs/lab1_hfe_sine.gif)](/docs/practices/quadruped/cs123/pid-control)<br/>**[1. Actuators and PD control](/docs/practices/quadruped/cs123/pid-control)**<br/>Joint position feedback and 0.3 Hz sine tracking | [![Pupper single-leg FK joint sweep](@site/docs/practices/quadruped/cs123/figs/lab2_leg_teleop.gif)](/docs/practices/quadruped/cs123/forward-kinematics)<br/>**[2. Forward kinematics](/docs/practices/quadruped/cs123/forward-kinematics)**<br/>Three-DoF leg transforms and joint sweeps | [![Pupper single-leg Raibert stepping](@site/docs/practices/quadruped/cs123/figs/lab3_leg_stepping.gif)](/docs/practices/quadruped/cs123/inverse-kinematics)<br/>**[3. Inverse kinematics](/docs/practices/quadruped/cs123/inverse-kinematics)**<br/>Foot trajectory inversion and suspended Raibert stepping |
| :---: | :---: | :---: |
| [![Pupper dropping and holding a standing pose](@site/docs/practices/quadruped/cs123/figs/pupper-stand.gif)](/docs/practices/quadruped/cs123/quadruped-mjcf)<br/>**[4. Build a quadruped model](/docs/practices/quadruped/cs123/quadruped-mjcf)**<br/>Pupper v3 MJCF, floating base, and stable landing | [![LLM multi-step language control](@site/docs/practices/quadruped/cs123/figs/lab7_llm_sequence.gif)](/docs/practices/quadruped/cs123/llm-control)<br/>**[7. Language control](/docs/practices/quadruped/cs123/llm-control)**<br/>LLM function calling for multi-step action sequences | [![HSV detection and closed-loop ball tracking](@site/docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif)](/docs/practices/quadruped/cs123/perception)<br/>**[8. Visual perception](/docs/practices/quadruped/cs123/perception)**<br/>Onboard camera detection and ball tracking with an RL gait |

### Petoi Quaddle From Zero to One · Previews \{#quaddle-demos}

| [![Quaddle walking on an infinite checkerboard](@site/docs/practices/quadruped/quaddle-mujoco/figs/ground-long-walk.webp)](/docs/practices/quadruped/quaddle-mujoco/)<br/>**[0–2. Closed-chain modeling & 46-skill deck](/docs/practices/quadruped/quaddle-mujoco/)**<br/>Live MuJoCo WebAssembly in the browser with all 46 controller commands | [![Quaddle flat-ground stopping and turning](@site/docs/practices/quadruped/quaddle-mujoco/figs/experiments/interaction.webp)](/docs/practices/quadruped/quaddle-mujoco/experiments)<br/>**[3–5. Multi-terrain benchmarks & residual PPO](/docs/practices/quadruped/quaddle-mujoco/experiments)**<br/>Slopes, steps, uneven ground diagnostics, and 9/9 4mm×3 stair PPO |
| :---: | :---: |

### Petoi Quaddle VLA & Embodied Harness · Previews \{#quaddle-vla-demos}

| [![L2 language navigation](@site/docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif)](/docs/practices/quadruped/quaddle-mujoco/vla-training)<br/>**[6–8. 10GB SmolVLA & task decomposition](/docs/practices/quadruped/quaddle-mujoco/vla-training)**<br/>Temporal ensembling L2 90%, decomposed L3 80% / L4 85% | [![Quaddle combined fault replay](@site/docs/practices/quadruped/quaddle-mujoco/figs/harness/combined-replay.webp)](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)<br/>**[9–12. Embodied Harness & OpenCat Sim2Real](/docs/practices/quadruped/quaddle-mujoco/robot-harness)**<br/>Drift/stale/blocked fault injection, VLA-in-Harness & serial bridge |
| :---: | :---: |

## 🧭 Course outline \{#outline}

### 1. Build a quadruped from scratch (CS123 simulation) \{#cs123}

A simulation course inspired by Stanford CS123, covering control, kinematics, modeling, gaits, reinforcement learning, language, and vision without requiring physical hardware. Chapters 0–2 are translated into English (Chapters 3–8 currently remain in Chinese), and the first three chapters also include browser experiments (currently with a Chinese UI).

| Chapter | Topics | Browser experiment |
| :--- | :--- | :--- |
| [0. Course overview](/docs/practices/quadruped/cs123/intro) | Scope, prerequisites, environment requirements, and a six-week study plan | — |
| [1. Actuators and PD control](/docs/practices/quadruped/cs123/pid-control) | Motor models, gear ratios, bang-bang control, and joint PD/PID responses | [PD experiment](/cs123/pd-playground) |
| [2. Forward kinematics](/docs/practices/quadruped/cs123/forward-kinematics) | Rigid transforms, homogeneous matrices, DH / URDF conventions, and three-DoF leg FK | [FK experiment](/cs123/fk-playground) |
| [3. Inverse kinematics](/docs/practices/quadruped/cs123/inverse-kinematics) (currently in Chinese) | Geometric solutions, Jacobian iteration, and foot trajectory tracking | [IK experiment](/cs123/ik-playground) |
| [4. Build a quadruped model](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese) | Pupper v3 URDF/MJCF tree, floating base, and standing parameter sweeps | — |
| [5. Gait control](/docs/practices/quadruped/cs123/gait-control) (currently in Chinese) | Phase scheduling, swing and stance trajectories, and Trot / Walk / Pace / Bound / Gallop | — |
| [6. Policy training](/docs/practices/quadruped/cs123/rl-gait) (currently in Chinese) | Gymnasium environments, exponential velocity rewards, and PPO gait training | — |
| [7. Language control](/docs/practices/quadruped/cs123/llm-control) (currently in Chinese) | Tool APIs, function calling / ReAct loops, and voice commands | — |
| [8. Visual perception](/docs/practices/quadruped/cs123/perception) (currently in Chinese) | Onboard cameras, HSV detection, pixel-to-direction mapping, and closed-loop ball tracking | — |

### 2. Petoi Quaddle From Zero to One: Control, VLA & Harness \{#quaddle}

A dedicated 12-chapter full-stack course (+ 3 lab-note appendices) on Petoi's official Quaddle model, stepping bottom-up through closed-chain modeling, 46 controller skills, residual PPO, 10GB SmolVLA, Embodied Harness fault tolerance & VLA-in-Harness, and OpenCat Sim2Real preparation.

| Module | Chapters & highlights |
| :--- | :--- |
| **Overview** | [0. Course overview, 5-layer stack & browser WASM deck](/docs/practices/quadruped/quaddle-mujoco/) |
| **Module 1 · Modeling & Control** | [1. Digital twin & closed-chain modeling](/docs/practices/quadruped/quaddle-mujoco/modeling) · [2. Gaits & 46-skill controller deck](/docs/practices/quadruped/quaddle-mujoco/controller-skills) · [3. Multi-terrain benchmarks & diagnostics](/docs/practices/quadruped/quaddle-mujoco/experiments) |
| **Module 2 · Residual RL** | [4. Residual PPO foundations & baselines](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) · [5. Multi-command & 4mm×3 stair PPO (9/9)](/docs/practices/quadruped/quaddle-mujoco/advanced-ppo) |
| **Module 3 · VLA Policies** | [6. VLA hierarchy & data engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [7. SmolVLA fine-tuning & temporal ensembling (L2 90%)](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [8. VLA ceilings & task decomposition (L3 80% / L4 85%)](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) |
| **Module 4 · Embodied Harness** | [9. Harness architecture & 5-layer roles](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [10. Fault injection, pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **Module 5 · Sim2Real Prep** | [11. OpenCat protocol & serial bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [12. System ID, vision localization & staged acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) |
| **Appendix · Lab Notes & Limits** | [Appendix A: High-cadence walk & bottlenecks](/docs/practices/quadruped/quaddle-mujoco/optimization) · [Appendix B: VLA negative results & speed ceiling](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) · [Appendix C: Physical limits & model bounds](/docs/practices/quadruped/quaddle-mujoco/physical-limits) |

### 3. Unitree Go2 locomotion (MJX · ROCm / CUDA) \{#go2-mjx}

A MuJoCo MJX / JAX port of Unitree's official `unitree_rl_mjlab`, running identical training code on AMD ROCm and NVIDIA CUDA GPUs and exporting ONNX policies directly to the unmodified official `unitree_mujoco` and `go2_ctrl` C++ stack.

| Chapter | Topics |
| :--- | :--- |
| [Go2 locomotion overview](/docs/practices/amd/unitree-rl-mjx) | Cross-backend baseline metrics (R9700 / A40 / 8GB VRAM), bundled policy, and repository layout |
| [1. Environment setup & hardware notes](/docs/practices/amd/unitree-rl-mjx/environment-setup) | Multi-backend `uv` installation, verified Go2 mesh fetch, AUP cloud, and RDNA4 (`gfx1201`) notes |
| [2. Train the Go2 velocity policy](/docs/practices/amd/unitree-rl-mjx/training) | 20-minute smoke run, full 980M-step training, reward plots, and offscreen GIF rendering |
| [3. ONNX export & official Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) | ONNX normalizer baking & contract verification, C++ stack build, headless FIFO testing, and tracking comparison |
