---
title: "1. Reward Decomposition & 10,000-Iteration Training Dynamics"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Deep dive into the 16 RL reward terms for Unitree G1: computation pipeline, 6 functional groups, positive/negative weight balancing, stage transitions across 10,000 PPO iterations, and post-8,000-iteration dip attribution."
---

# 1. Reward Decomposition & 10,000-Iteration Training Dynamics

When tuning bipedal humanoid reinforcement learning, it is easy to get trapped in a loop of blind weight tweaking: raise velocity tracking and the robot lunges into splits; raise posture penalties and it freezes in place. Based on a complete **10,000-iteration parallel PPO training log** for Unitree G1, this chapter breaks down how all 16 reward terms work together to shape a stable bipedal gait.

## 1. Reward Computation Pipeline and 6 Functional Groups \{#reward-taxonomy}

In `unitree_rl_gym`, every control step (`dt = 0.02 s`) evaluates 16 sub-reward terms, scales each by `scale * dt`, and sums them; when `only_positive_rewards = True` is enabled, negative sums are clipped at zero to prevent the policy from learning to "terminate early on purpose":

![Unitree G1 reward computation pipeline](@site/docs/practices/humanoid/unitree-g1/figs/01_reward_compute_pipeline.webp)

These 16 terms are not an arbitrary pile of heuristics—they fall cleanly into **6 functional modules** (4 positive incentives + 12 negative regularizers/constraints):

![Six functional categories of the 16 Unitree G1 reward terms](@site/docs/practices/humanoid/unitree-g1/figs/02_reward_taxonomy.webp)

| Reward Term | Functional Group | Weight `scale` | Mathematical Form | Engineering Intent |
| :--- | :--- | :---: | :--- | :--- |
| `tracking_lin_vel` | Task Objective | `+1.0` | $\exp(-\|v_{xy}^* - v_{xy}\|^2 / \sigma)$ | Primary driver: rewards tracking forward, backward, and lateral velocity commands |
| `tracking_ang_vel` | Task Objective | `+0.5` | $\exp(-(\omega_z^* - \omega_z)^2 / \sigma)$ | Rewards yaw angular velocity tracking (turning in place and curved walking) |
| `contact` | Gait Structure | `+0.18` | $\sum_i \mathbb{I}(\text{contact}_i = \text{stance}_i)$ | Aligns foot contact state with the gait clock phase to shape alternating left/right steps |
| `alive` | Survival Stability | `+0.15` | $1.0$ | Pays out on every non-terminated step, strongly boosting early survival duration |
| `lin_vel_z` | Posture Stability | `-2.0` | $v_z^2$ | Suppresses violent vertical bouncing of the torso |
| `ang_vel_xy` | Posture Stability | `-0.05` | $\omega_x^2 + \omega_y^2$ | Suppresses roll and pitch body oscillations |
| `orientation` | Posture Stability | `-1.0` | $g_x^2 + g_y^2$ | Penalizes torso forward/lateral tilt via projected gravity |
| `base_height` | Posture Stability | `-10.0` | $(z_{\text{base}} - 0.78)^2$ | Anchors pelvis height near `0.78 m` to prevent squatting or hopping |
| `action_rate` | Action Quality | `-0.01` | $\sum (a_{t-1} - a_t)^2$ | Penalizes abrupt action jumps across consecutive control steps to suppress jitter |
| `dof_vel` | Action Quality | `-0.001` | $\sum \dot{q}^2$ | Penalizes excessive joint velocities to avoid high-frequency leg whipping |
| `dof_acc` | Action Quality | `-2.5e-7` | $\sum ((\dot{q}_t - \dot{q}_{t-1})/\Delta t)^2$ | Suppresses joint acceleration impulses |
| `torques` | Action Quality | `-1e-5` | $\sum \tau^2$ | Reduces peak power draw and wasted actuator effort |
| `dof_pos_limits` | Safety Boundaries | `-5.0` | $\sum d_{\text{soft\_limit}}$ | Penalizes approaching soft joint limits to protect hardware |
| `hip_pos` | Safety Boundaries | `-1.0` | $\sum q_{\text{hip\_roll/yaw}}^2$ | Constrains excessive hip splay or inward toeing |
| `contact_no_vel` | Contact Quality | `-0.2` | $\sum \mathbb{I}_{\text{contact}}\|v_{\text{foot}}\|^2$ | Penalizes foot slip velocity while a stance foot is in ground contact |
| `feet_swing_height` | Contact Quality | `-20.0` | $\sum_{\text{swing}} (z_{\text{foot}} - 0.08)^2$ | Constrains swing foot clearance near `8 cm`—neither scuffing nor kicking too high |

![Signed reward scale distribution across the 16 terms](@site/docs/practices/humanoid/unitree-g1/figs/03_reward_scales_signed.webp)

:::info[Never judge by `scale` alone: inspect unit-scaled net contributions]
The most common mistake when reading reward configs is **ignoring physical units**: `dof_acc` has a tiny weight of `-2.5e-7`, yet squared joint accelerations easily reach order $10^5$; conversely, `feet_swing_height` has a large weight of `-20.0`, while $(0.08\text{ m})^2 = 0.0064$. To judge whether a term dominates or vanishes, **always inspect the actual unit-multiplied contribution in training logs rather than raw `scale` numbers in the config**.
:::

## 2. 10,000-Iteration Training Curves: Survive First, Then Walk Well \{#training-dynamics}

Looking at mean reward alongside episode length reveals three distinct learning stages in bipedal PPO:

![Total mean reward and episode length curves over 10,000 training iterations](@site/docs/practices/humanoid/unitree-g1/figs/01_reward_and_episode_length.webp)

| Milestone | First Reached At | Behavioral Signature |
| :--- | :---: | :--- |
| `episode_length ≥ 200` (4 s) | Iteration `423` | Moves past random flailing and begins barely holding upright balance |
| `episode_length ≥ 500` (10 s) | Iteration `517` | Takes consecutive steps at low speed without falling |
| `reward ≥ 10` & `length ≥ 900` | Iteration `664` | Gait rhythm forms and occasional falls drop sharply |
| `episode_length ≥ 1000` (full 20 s) | Iteration `1,135` | **Survival essentially solved**; early fall terminations nearly vanish |
| `reward ≥ 20` | Iteration `1,762` | Velocity tracking accuracy and gait smoothness rise together |
| Peak `reward = 23.110` | Iteration `5,285` | Highest combined score across the run (smoothed peak `22.614` @ `5,539`) |

An illuminating engineering phenomenon appears **after iteration 8,000**: smoothed total reward dips from around `22.6` down to a trough of `17.42` (iteration `9,021`) before recovering to `20.36`, yet throughout that entire interval **`episode_length` remains pinned at the `993–1002` full-length ceiling**. That proves the late-stage reward dip is **not "starting to fall again"**, but rather dynamic rebalancing among velocity tracking, action smoothness, and exploration noise.

## 3. Evolution of Reward Terms and Final Contribution Structure \{#component-balance}

Unrolling key sub-reward curves over training alongside a stage activity heatmap makes it immediately clear what drives reward at each phase:

![Evolution curves of selected sub-reward components over training iterations](@site/docs/practices/humanoid/unitree-g1/figs/02_reward_components_selected.webp)

![Bar chart of average net contributions per reward term in the final 500 iterations](@site/docs/practices/humanoid/unitree-g1/figs/03_final_reward_components_bar.webp)

![Relative activity heatmap of all 16 reward terms across training stages](@site/docs/practices/humanoid/unitree-g1/figs/06_reward_phase_heatmap.webp)

In the steady-state distribution of the final 500 iterations:
- **Four positive contributors** form a clean "task driver + rhythm guardian" hierarchy: `tracking_lin_vel` (`+0.802`) > `contact` (`+0.298`) > `tracking_ang_vel` (`+0.187`) > `alive` (`+0.149`).
- **Dominant regularization costs** concentrate on control smoothness: `action_rate` (`-0.114`), `dof_acc` (`-0.089`), `dof_vel` (`-0.088`), `lin_vel_z` (`-0.045`), `ang_vel_xy` (`-0.045`), `hip_pos` (`-0.045`), and `torques` (`-0.043`); meanwhile, `orientation` (`-0.0045`) and `feet_swing_height` (`-0.0094`) shrink near zero, showing that upright torso posture and swing foot clearance have tightly converged.

## 4. Learning Dynamics and Parallel Throughput Diagnostics \{#learning-and-fps}

Beyond total reward, diagnosing PPO instability requires watching **exploration noise `noise_std`, KL-adaptive learning rate, and simulation throughput (FPS)**:

![PPO learning dynamics: value loss, surrogate loss, noise standard deviation, and learning rate](@site/docs/practices/humanoid/unitree-g1/figs/04_learning_dynamics.webp)

![Parallel training throughput and per-step collection vs. update time breakdown](@site/docs/practices/humanoid/unitree-g1/figs/05_performance.webp)

- **Adaptive Learning Rate (`schedule = adaptive`)**: Automatically adjusts around the target KL divergence and settles at `1.30e-3`; exploration standard deviation converges from `1.0` into the `0.41–0.53` band, maintaining policy precision without premature collapse.
- **Throughput Breakdown**: Averaging `122,644 FPS` in late training, nearly all wall-clock time goes into GPU physics stepping and rollout collection, while PPO gradient updates account for a tiny fraction—making 10,000-iteration runs and ablations practical in engineering workflows.

---

Previous: [← Unitree G1 Overview](/docs/practices/humanoid/unitree-g1/) · Next: [2. Multi-Speed MuJoCo Sim2Sim & Browser LSTM Deployment →](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)
