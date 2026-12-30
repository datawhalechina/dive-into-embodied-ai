---
title: "Robot arm series"
description: "Robot arm and tabletop manipulation overview: MuJoCo continuous control with DDPG, ACT bimanual imitation learning, π₀.₅ + RECAP long-horizon VLA, LeRobot + SO-101 real-robot deployment, CPU-only RUA MCP / ReKep 2D / physical safety-envelope / CBF-QP / async RUA latency / conformal abstention sandboxes, and bimanual cooperative impedance control & internal-force allocation sandbox."
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
---

# Robot arm series

Centered on robot arms and bimanual tabletop manipulation, this track connects three hands-on pipelines: **physics simulation & continuous control (MuJoCo + DDPG)**, **imitation learning & vision-language-action foundation models (ACT + π₀.₅ RECAP)**, and **open-source toolchains & low-cost hardware deployment (LeRobot + SO-101)**.

## 🗂️ Project overview \{#projects}

| Category | Project | Description |
| :--- | :--- | :--- |
| Simulation & continuous control | [Getting started with MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) | Set up your first MuJoCo physics environment, and master MJCF model loading and the Python closed-loop control API |
| Simulation & continuous control | [DDPG continuous control labs (3 parts)](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) | Implement DDPG in single-file pure PyTorch to progressively tackle `InvertedPendulum`, `Reacher` end-effector tracking, and `Pusher` contact manipulation |
| Imitation learning & bimanual manipulation | [ACT bimanual training](/docs/practices/vla/act) | Train ACT for 50k steps on ALOHA Transfer Cube demonstrations with Action Chunking prediction and 20-episode MuJoCo closed-loop evaluation |
| AMD benchmark | [ACT bimanual training · AMD ROCm](/docs/practices/amd/vla-act) | Run fast BF16 ACT training, checkpoint resumption, closed-loop evaluation, and video replay export on Radeon GPUs |
| Long-horizon VLA reproduction | [π₀.₅ + RECAP: LIBERO reproduction](/docs/practices/vla/recap) | Build on OpenPI and 4,096 LIBERO rollouts to run distributed value-head training, advantage annotation, and ACP (advantage-conditioned policy) fine-tuning |
| Data & algorithm notes | [LeRobot course notes in Chinese](/docs/practices/robot-arm/data-collection/lerobot-course) | Systematically review classical robotics bottlenecks, the `LeRobotDataset` data structure, and the end-to-end robot learning toolchain |
| Real-robot deployment | [SO-101 + LeRobot hardware tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | Complete SO-101 serial port verification, low-risk safe homing checks, and first real-arm trajectory playback |
| RUA & safe execution | [RUA robot-arm MCP sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) | Pure Python 3 standard-library 20 Hz tabletop pick-and-place sandbox, MCP JSON-RPC 2.0 contracts, hard safety guardrails, 8 fault-injection scenarios & dual-frame temporal self-recovery |
| RUA & safe execution | [ReKep-style 2D constraint optimization sandbox](/docs/practices/robot-arm/rekep-constraint-sandbox) | Pure Python 3 standard-library 2D `SE(2)` rigid attachment, damped LM multi-start & anti-tunneling path optimization, conflict rejection, and bounded backtrack monitoring (13 unit tests) |
| RUA & safe execution | [Physical safety envelope & collision energy sandbox](/docs/practices/robot-arm/safety-envelope-sandbox) | Pure Python 3 standard-library 100 Hz physical safety envelope (closed-form SSM inverse, two-body collision force/pressure & clamping, reflected inertia, deceleration-envelope faults, and strict E-stop reset; 16 unit tests) |
| RUA & safe execution | [Control Barrier Function (CBF-QP) real-time safety filter sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | Pure Python 3 standard-library 100 Hz 2D point-mass CBF-QP filter (closed-form single-constraint projection, exact 2D active-set KKT, two-obstacle symmetric deadlock, and drift+saturation infeasible `fail-closed`; 12 unit tests) |
| RUA & safe execution | [Async Action-Stop decoupled RUA latency sandbox](/docs/practices/robot-arm/async-rua-latency-sandbox) | Pure Python 3 standard-library 100 Hz synthetic teaching benchmark comparing serial blocking, 3D offloading, and async `QuickSpotter` across four $\gamma$ tiers, sudden-hazard E-stops, tail jitter, and stale frames (12 unit tests) |
| RUA & safe execution | [Conformal prediction uncertainty calibration & active help-seeking sandbox](/docs/practices/robot-arm/conformal-abstention-sandbox) | Pure Python 3 standard-library KnowNo-style calibration and three-state routing on synthetic multiple-choice tasks: `Decimal` exact quantile rank, $k > n \Rightarrow +\infty$ conservative help-seeking, empty-set `FAIL_CLOSED_ABSTAIN` without fallback, and distribution-shift recalibration (12 unit tests) |
| Bimanual & compliant control | [Bimanual impedance & internal-force sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) | Pure Python 3 standard-library `500 Hz` 6-DoF bimanual transport sandbox, weighted pseudoinverse with `m/mm` invariance, null-space clamping & friction-cone anti-slip rescue |
| Engineering extensions | [ROS 2 arm control](/docs/practices/robot-arm/ros2-arm-control/placeholder) / [Embodied data flywheel & benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) / [Automated trajectory generation & BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | `ros2_control` + MoveIt 2 real-arm control stack, LeRobot data flywheel & five open benchmarks, plus MimicGen / DexMimicGen trajectory augmentation & BEHAVIOR-1K long-horizon household evaluation |

## 🎬 Demos \{#demos}

### Imitation learning & VLA bimanual / tabletop manipulation \{#vla-demos}

| [![ACT ALOHA bimanual cube transfer](@site/docs/practices/vla/act/figs/act_50k_success.gif)](/docs/practices/vla/act)<br/>**[ACT · ALOHA bimanual cube transfer](/docs/practices/vla/act)**<br/>50k training · 100-frame action chunk · 20-episode MuJoCo eval | [![ACT AMD ROCm bimanual manipulation](@site/docs/practices/amd/vla-act/figs/act_rocm_10k_success.gif)](/docs/practices/amd/vla-act)<br/>**[ACT · AMD ROCm bimanual manipulation](/docs/practices/amd/vla-act)**<br/>Radeon R9700 BF16 · 10k fast convergence & closed-loop replay | [![RECAP LIBERO long-horizon manipulation and value curve](@site/docs/practices/vla/recap/videos/state_030_success_value.gif)](/docs/practices/vla/recap)<br/>**[π₀.₅ + RECAP · LIBERO long-horizon manipulation](/docs/practices/vla/recap)**<br/>OpenPI distributed value prediction + ACP fine-tuning |
| :---: | :---: | :---: |

### MuJoCo continuous control & DDPG arm baselines \{#ddpg-demos}

| [![DDPG InvertedPendulum continuous balancing](@site/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5/figs/invertedpendulum-success.gif)](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5)<br/>**[DDPG InvertedPendulum-v5](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5)**<br/>Minimal runnable Actor-Critic baseline in continuous action space | [![DDPG Reacher planar 2D arm target tracking](@site/docs/practices/robot-arm/ddpg-mujoco/reacher-v5/reacher-success.gif)](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5)<br/>**[DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5)**<br/>2-DoF planar arm end-effector tracking random target points | [![DDPG Pusher 7-DoF arm object pushing](@site/docs/practices/robot-arm/ddpg-mujoco/pusher-v5/figs/pusher-baseline.gif)](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5)<br/>**[DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5)**<br/>7-DoF arm contact pushing manipulation & sparse-reward analysis |
| :---: | :---: | :---: |

### LeRobot toolchain & real-robot quickstart preview \{#lerobot-demos}

| [![LeRobot course notes cover](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/banner.webp)](/docs/practices/robot-arm/data-collection/lerobot-course)<br/>**[LeRobot course notes in Chinese](/docs/practices/robot-arm/data-collection/lerobot-course)**<br/>Units 0–2 complete curation: kinematics, dataset design & robot learning paradigms | [![Classical robotics vs. robot learning comparison](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/classical-vs-robot-learning.webp)](/docs/practices/robot-arm/data-collection/so101-lerobot-real)<br/>**[SO-101 + LeRobot hardware tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real)**<br/>From serial-port verification and safe homing to real-arm trajectory playback |
| :---: | :---: |

## 🧭 Course outline \{#outline}

### 1. MuJoCo simulation & DDPG continuous control \{#mujoco-ddpg}

An ideal starting point for robot-arm RL: all DDPG scripts are single-file pure PyTorch implementations (~330 lines), making it easy to inspect `ReplayBuffer`, soft target-network updates, and exploration noise line by line against the equations.

| Guide | Topics |
| :--- | :--- |
| [Getting started with MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) | MuJoCo installation, MJCF scene loading, and `mujoco.viewer` Python interactive control |
| [DDPG InvertedPendulum-v5](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5) | Continuous action clipping, TD target bootstrapping, and 20k-step fast convergence verification |
| [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) | 2D arm joint-torque control, end-effector distance reward, and GIF recording export |
| [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) | 7-DoF arm contact pushing, multi-stage reward trade-offs, and 250k-step baseline comparison |

### 2. Imitation learning & VLA bimanual / long-horizon manipulation \{#vla-manipulation}

Progress from classic CVAE + Transformer Action Chunking policies (ACT) to value-guided self-improvement (RECAP) built on a vision-language-action foundation model (π₀.₅).

| Guide | Topics |
| :--- | :--- |
| [ACT bimanual training (CUDA)](/docs/practices/vla/act) | Loading 50 human demonstration trajectories, 100-frame Action Chunking, `bfloat16` training, and multi-episode success-rate statistics |
| [ACT bimanual training (AMD ROCm)](/docs/practices/amd/vla-act) | Isolated ROCm dependency lock, Radeon R9700 BF16 training throughput benchmarks, checkpoint resumption, and closed-loop video export |
| [π₀.₅ + RECAP: LIBERO long-horizon reproduction](/docs/practices/vla/recap) | RLinf data validation, distributed value-head training, advantage labeling, ACP fine-tuning, and live LIBERO value-curve visualization |

### 3. LeRobot data engineering & SO-101 real-robot deployment \{#real-arm}

Bridge the final mile from understanding datasets and mastering toolchains to safely powering up and executing trajectories on a real robot arm.

| Guide | Topics |
| :--- | :--- |
| [LeRobot course notes in Chinese](/docs/practices/robot-arm/data-collection/lerobot-course) | Curated notes for Hugging Face Robotics Course Units 0–2: planar arm kinematics, `LeRobotDataset` temporal structure, and the evolution of data-driven methods |
| [SO-101 + LeRobot hardware tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | Ubuntu setup, USB serial & power troubleshooting, safe homing tests, and real-arm motion playback checklist |
| [ROS 2 arm control guide](/docs/practices/robot-arm/ros2-arm-control/placeholder) | `ros2_control` hardware interfaces, MoveIt 2 trajectory planning, and safe arm execution pipelines |
| [Imitation Learning in Practice: Embodied Data Flywheel and Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) | `LeRobotDataset` format and pitfalls, UMI vs. leader-follower teleoperation comparison, real/sim/human-video data-mixing recipes, five open benchmarks compared, and an anti-overfitting evaluation checklist |
| [Automated Trajectory Generation & Long-Horizon Household Benchmarks](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | MimicGen $\mathrm{SE}(3)$ subtask augmentation, DexMimicGen bimanual asynchronous/coordination/sequential constraints, BEHAVIOR-1K (OmniGibson / BDDL / Object States), and a pure-CPU quality audit checklist |

### 4. RUA runtime & safe execution \{#rua-safety}

Turn the execution-harness blueprint from [RUA Theory Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety) into a zero-dependency minimal closed loop for a tabletop robot arm.

| Guide | Topics |
| :--- | :--- |
| [RUA robot-arm MCP sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) | MCP JSON-RPC 2.0 tool contracts, single-writer serial queue & idempotent deduplication, braking-distance speed bounding, rate-limit-exempt latched E-stop, `UNKNOWN_STATE` isolation, and 10-scenario `naive` vs `harness` comparison |
| [ReKep-style 2D relational keypoint constraint optimization sandbox](/docs/practices/robot-arm/rekep-constraint-sandbox) | 2D `SE(2)` rigid-body attachment propagation, three scalar constraint families with `fail-closed` checks, damped LM active-set Jacobian & segment-midpoint anti-tunneling optimization, four-state conflict rejection, and hysteresis/circuit-breaker backtrack monitoring |
| [Cobot physical safety envelope & collision energy sandbox](/docs/practices/robot-arm/safety-envelope-sandbox) | ISO/TS 15066 intuitive teaching sandbox: two-body collision force/pressure & clamping, reflected-inertia conversion, protective separation distance & closed-form SSM inverse, `fail-closed` stale-frame gating, deceleration-violation alarms, and strict `operator_ack is True` reset (16 unit tests) |
| [Control Barrier Function (CBF-QP) real-time safety filter sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | 2D point-mass velocity-level CBF-QP teaching sandbox: disk & box barriers, optional drift & actuator saturation, closed-form & exact 2D active-set KKT solving, $\alpha$ sensitivity, two-obstacle symmetric deadlock detection, and true infeasible `fail-closed` braking (12 unit tests) |
| [Asynchronous Action-Stop decoupled RUA scheduling & latency benchmark sandbox](/docs/practices/robot-arm/async-rua-latency-sandbox) | `100 Hz` synthetic teaching benchmark comparing serial blocking, 3D perception offloading, and FlashRUA-style `QuickSpotter` async decoupling across four-tier $\gamma$ clock drift, moving-target interception, sudden-hazard emergency stops, slow-planner tail-jitter spikes, and stale sensor frames (12 unit tests) |
| [Conformal prediction uncertainty calibration & active help-seeking (KnowNo-style) sandbox](/docs/practices/robot-arm/conformal-abstention-sandbox) | Synthetic multiple-choice task distribution teaching simulation: multi-feasible minimum nonconformity score, `Decimal` exact quantile rank, $k > n \Rightarrow +\infty$ conservative fallback, empty-set `FAIL_CLOSED_ABSTAIN` without `argmax` fallback, comparison against `greedy_argmax` / fixed threshold, and distribution-shift recalibration (12 unit tests) |

### 5. Bimanual & compliant control \{#bimanual-impedance}

Turn [VLA Chapter 15 closed-chain mechanics](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) and [6. Impedance and Force Control](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox) into a zero-dependency 6-DoF bimanual transport simulation sandbox.

| Guide | Topics |
| :--- | :--- |
| [Bimanual cooperative impedance control and internal-force allocation sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) | Grasp-matrix duality and power conservation, characteristic-length weighted pseudoinverse with `m/mm` unit-scaling invariance, null-space internal-force safety clamping, unilateral contact & Coulomb static friction-cone slip, adaptive squeeze rescue, and 11 deterministic unit tests |
