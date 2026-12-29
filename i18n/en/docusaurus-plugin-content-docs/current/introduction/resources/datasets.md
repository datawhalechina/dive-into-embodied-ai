---
title: Embodied AI datasets
description: Large-scale real-robot datasets (Open X-Embodiment, DROID, BridgeData V2, AgiBot World), the classic LIBERO suite, and 2025–2026 next-generation evaluation benchmark protocols.
sidebar_position: 11
displayed_sidebar: introductionSidebar
---

# Embodied AI datasets

This page gathers real-robot demonstration datasets and simulation evaluation benchmarks for robot policy learning. Before adopting a resource, check the robot embodiment, camera views, action semantics, and control frequency to confirm it matches your pretraining, fine-tuning, or regression-testing goals. This page records primary official entry points and protocol structures only—**never unverified external leaderboard success rates**.

## Real-robot data \{#real-robot-data}

### Open X-Embodiment (OXE) \{#open-x-embodiment}

Pools real-robot manipulation trajectories across many institutions and robot platforms in a standardized format, serving as the classic starting point for cross-embodiment data mixing and generalist policy scaling laws.

- Data type: heterogeneous real-robot manipulation trajectories; observation, action, and language fields vary across sub-datasets.
- Where to get it: [arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · [Official project page and data catalog](https://robotics-transformer-x.github.io/).
- Check before use: each sub-dataset's control semantics (absolute/delta, position/velocity), sampling rate, download size, and individual license; mixing all subsets naively into small-capacity models risks negative transfer.
- Read on this site: [Ch. 4: Open X Data and Cross-Embodiment Transfer](/docs/foundations/vla/openx_data_scaling) · [Ch. 16: Human Video and Cross-Embodiment Data](/docs/foundations/vla/human-video-and-cross-embodiment-data).

### DROID \{#droid}

A large-scale distributed data collection project targeting "in-the-wild" tabletop and household environments, emphasizing broad coverage of scenes, camera viewpoints, and unstructured real-world distractors.

- Data type: distributed real-robot arm manipulation trajectories with multi-view images, proprioceptive states, and language instructions.
- Where to get it: [arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · [Official project page](https://droid-dataset.github.io/) · [GitHub platform code](https://github.com/droid-dataset/droid).
- Check before use: sampling/control modes and subset splits, and compute normalization statistics separately when mixing across sources (Ch. 5 documents OpenVLA's engineering experience adjusting DROID mixture weights in the final stage).
- Read on this site: [Ch. 5: OpenVLA Reproduction and Key Trade-Offs](/docs/foundations/vla/openvla_engineering).

### BridgeData V2 \{#bridgedata-v2}

A multi-task manipulation dataset built around low-cost tabletop robot arms, widely used as a benchmark source for cross-task generalization studies, ablations, and early VLA architecture recipe screening.

- Data type: real-world single-arm tabletop demonstrations spanning visual, motion, physical, semantic, and language-grounding generalization axes.
- Where to get it: [arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · [Official project page](https://rail-berkeley.github.io/bridgedata/) · [`rail-berkeley/bridge_data_v2`](https://github.com/rail-berkeley/bridge_data_v2).
- Check before use: raw data format, camera viewpoint conventions, and task-level evaluation splits (some benchmark protocols distinguish full vs. partial task completion).
- Read on this site: [Ch. 5: OpenVLA Reproduction and Key Trade-Offs](/docs/foundations/vla/openvla_engineering).

### AgiBot World (Colosseo) \{#agibot-world}

In contrast to loosely aggregated heterogeneous collections, AgiBot World represents an ultra-large-scale real-world manipulation platform built on "homogeneous hardware + standardized quality assurance," targeting long-horizon, bimanual, and multi-scene generalist policy pretraining.

- Data type: large-scale real-robot manipulation trajectories plus digital-twin/challenge companion releases (public datasets hosted under the Hugging Face organization).
- Where to get it: [arXiv:2503.06669](https://arxiv.org/abs/2503.06669) · [Official homepage](https://agibot-world.com/) · [`OpenDriveLab/AgiBot-World`](https://github.com/OpenDriveLab/AgiBot-World) · [Hugging Face organization](https://huggingface.co/agibot-world) (e.g., [`AgiBotWorld-Beta`](https://huggingface.co/datasets/agibot-world/AgiBotWorld-Beta)).
- Check before use: dataset cards, download footprints, and license terms across sub-releases (Alpha / Beta / subsequent annual releases), as well as cross-embodiment transfer boundaries (migrating from homogeneous hardware to heterogeneous arms still requires adapters and target-domain post-training).
- Read on this site: [Ch. 16: Human Video Transfer & Large-Scale Real-Robot Data](/docs/foundations/vla/human-video-and-cross-embodiment-data).

## Simulation data and benchmarks \{#simulation-benchmarks}

### LIBERO \{#libero}

A classic manipulation benchmark organized around lifelong robot learning and knowledge transfer, providing simulation environments, task suites, and demonstrations—a common starting point for verifying end-to-end imitation learning and VLA pipelines.

- Data type: simulated tabletop manipulation tasks and demonstration trajectories (Spatial, Object, Goal, Long, and related classic suites).
- Where to get it: [Official code, data downloads, and task specifications](https://github.com/Lifelong-Robot-Learning/LIBERO).
- Check before use: task suite versions, train/test splits, and observation settings; note that classic suites now face saturation and trajectory-memorization risks, so formal model selection or release gates should pair them with the next-generation diagnostic benchmarks below.
- Read on this site: [π₀.5 + RECAP: LIBERO Long-Horizon Reproduction (in Chinese)](/docs/practices/vla/recap) · [Classic Foundation Benchmark Comparison](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks).

## Next-generation evaluation benchmarks \{#next-gen-benchmarks}

To address saturation on classic in-distribution suites, coordinate/template memorization, missing safety-cost accounting, and narrow single-embodiment setups, five complementary evaluation suites emerged across 2025–2026. The table below summarizes **primary official protocol dimensions and structural scope only** (for full breakdowns and the YAML evaluation template, see [Embodied Data Flywheel & Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder#next-gen-benchmarks)):

<div className="wide-table">

| Benchmark | Primary Sources (Paper / Repo) | Diagnostic Gap Addressed | Core Structure / Protocol Dimensions (Official Spec) | Key Anti-Mixing Guardrails |
| :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · [`PKU-Alignment/VLA-Arena`](https://github.com/PKU-Alignment/VLA-Arena) · [Homepage](https://vla-arena.github.io/) | **Safety cost & capability boundary quantification** | 4 dimensions (Safety / Distractor / Extrapolation / Long Horizon), 11 suites, 170 tasks; three orthogonal axes `L0–L2`, `W0–W4`, `V0–V4`; dual metrics **SR + Cumulative Safety Cost (CC)** | Never mix `L1`/`L2` co-trained scores with `L0`-only extrapolation protocols; Safety suites must report CC alongside SR |
| **LIBERO-Plus** | [arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · [`sylvestf/LIBERO-plus`](https://github.com/sylvestf/LIBERO-plus) · [Homepage](https://sylvestf.github.io/LIBERO-plus/) | **Multi-axis perception & physical perturbation stress tests** | Expands LIBERO to **10,030** tasks across **7 perturbation dimensions / 21 factors** (layout, camera view, initial pose, language, lighting, background, sensor noise) and `L1–L5` tiers | Never leak evaluation perturbation sets into training and claim zero-shot generalization; inspect language-ignoring failure probes |
| **LIBERO-PRO** | [arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · [`Zxy-MLlab/LIBERO-PRO`](https://github.com/Zxy-MLlab/LIBERO-PRO) | **Anti-memorization & fairness auditing** | Complements LIBERO-Plus; provides `.bddl` / `.init` perturbation suites (e.g., `libero_*_swap`) auditing memorization across **5 dimensions**: object appearance, position swap, semantic rewording, task logic, and environment swap | Run alongside LIBERO-Plus to separately audit continuous-perturbation fragility vs. coordinate/template memorization |
| **RoboCasa365** | [arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · [`robocasa/robocasa`](https://github.com/robocasa/robocasa) · [Docs](https://robocasa.ai/) | **Large-scale household mobile manipulation & long-horizon ecology** | **65 atomic + 300 composite tasks**, **2,500** kitchen scenes, **3,200+** assets, **2,200+ hours** of data; defines Pretraining, Target-Domain (`Atomic-Seen` / `Composite-Seen` / `Composite-Unseen`), and Lifelong Learning protocols | Never report a single bare average across the three target splits that hides unseen composite task gaps; verify scene-layout isolation |
| **RoboTwin 2.0** | [arXiv:2506.18088](https://arxiv.org/abs/2506.18088) · [`RoboTwin-Platform/RoboTwin`](https://github.com/RoboTwin-Platform/RoboTwin) · [Homepage](https://robotwin-platform.github.io/) | **Bimanual coordination & strong domain-randomization Sim2Real** | Built on SAPIEN; **50** bimanual tasks, `RoboTwin-OD` **731** objects / **147** categories, **5** dual-arm embodiments; **5-axis domain randomization** and **`demo_clean` vs. `demo_randomized`** dual-track protocol | Never mix 1.0 and 2.0 tables, and never conflate `demo_clean` scores with `demo_randomized` scores |

</div>

Whenever you log an evaluation run, archive it using the [Reproducible & Leakage-Free Evaluation Report Template](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) to pin benchmark commits, protocol tracks, seed lists, safety cost, and observation/action contracts together.

## What to check in dataset documentation \{#reading-dataset-docs}

| Aspect | What to Confirm |
| :--- | :--- |
| Embodiment and task | Single-arm, bimanual, mobile manipulator, or humanoid; grasping, long-horizon composite tasks, or disturbance/obstacle avoidance |
| Observations | Camera views, image resolution, joint states, language instructions, and timestamp alignment |
| Actions | Joint angles or end-effector poses, absolute or delta control, units, gripper sign convention, and control frequency |
| Statistics and splits | Whether normalization stats strictly exclude validation/test splits; data partitions, duplicate episodes, and benchmark protocol tracks |
| Access and licensing | Format (e.g., `LeRobotDataset` / RLDS), footprint, download/streaming workflow, license, and citation requirements |

To learn the three-layer disk layout and temporal-window loading of `LeRobotDataset`, see [Embodied Data Flywheel §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset) and the [LeRobot Course Notes (in Chinese)](/docs/practices/robot-arm/data-collection/lerobot-course).

Compiled and sources checked: 2026-12-29.
