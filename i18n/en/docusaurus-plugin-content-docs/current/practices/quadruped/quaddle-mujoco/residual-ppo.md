---
title: "4. Residual PPO Foundations: Environment, Rewards & Zero-Residual Baselines"
sidebar_position: 5
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Build a 32D residual PPO loop on Petoi Quaddle: Gymnasium interface, ±0.12 rad action bounds, 8-term reward decomposition, PPO updates, and fair baseline evaluation."
---

# 4. Residual PPO Foundations: Environment, Rewards & Zero-Residual Baselines

Parametric gaits and handcrafted feedback handle nominal flat ground well, yet degrade quickly under friction shifts, heading perturbations, or terrain steps. This chapter enters **Layer L2 (Residual RL)** and answers three questions:
1. Why train **residual PPO** on top of a working gait instead of learning joint targets from scratch?
2. How do we wrap the closed-chain MuJoCo model into a clean Gymnasium environment with diagnosable rewards?
3. How do we avoid being fooled by rising training rewards that actually perform worse than the baseline?

## Why Residual RL Fits Underactuated Quadrupeds \{#why-residual}

| Approach | What is optimized | Runtime behavior | Role on Quaddle |
| :--- | :--- | :--- | :--- |
| Gait parameter search | Amplitudes, frequency, phases, feedback gains | Generates periodic targets over time | Default walk & 46 browser skills |
| **Residual RL (this chapter)** | Neural network mapping observations to small corrections | Adjusts reference gait online from body state | Zero residual = exact baseline for fair ablation |
| From-scratch joint RL | Full joint targets or torques | Replaces periodic controller completely | Sample-inefficient; prone to hopping/sliding exploits |

With zero residual equivalent to the verified baseline, any trained policy must measurably beat zero residual inside the exact same environment.

## 1. Environment, 32D Observation & Bounded Residual Action \{#env-and-obs}

`QuaddleResidualEnv` (`rl_env.py`) runs `models/scene.xml` under standard [Gymnasium](https://gymnasium.farama.org/introduction/create_custom_env/) semantics:

- **Physics**: `1 ms` step (`1 kHz`); **Policy**: `100 Hz` (10 physics steps per action).
- **Episode**: 2 s stationary settle + up to 20 s interaction targeting `0.075 m/s` along world **−Y**.
- **Termination vs truncation**: Body contact, height `< 0.025 m`, or upright cosine `< 0.7` yields `terminated` (fall penalty); reaching 20 s yields `truncated` so the Critic still bootstraps future value.

The **32-dimensional observation vector** (further normalized with `VecNormalize` during training) concatenates:
- Body-frame gravity vector (`3`), body linear velocity ÷ `0.1 m/s` (`3`), body angular velocity ÷ `5 rad/s` (`3`);
- Active joint positions (`4`, order LF/RF/RB/LB) and velocities ÷ `10 rad/s` (`4`);
- Previous normalized residual action (`4`), gait phase `sin/cos` (`2`), target speed ÷ `0.1 m/s` (`1`), current reference joint targets (`4`), ramp progress (`1`), lateral offset ÷ `0.1 m` (`1`), and heading `sin/cos` (`2`).

Policy output $a_t \in [-1, 1]^4$ applies a bounded `±0.12 rad` (`~6.9°`) correction before the `8 rad/s` slew limiter and `±0.245 N·m` actuator torque clamp:

$$
q_t^{\mathrm{desired}} = \operatorname{clip}\left(q_t^{\mathrm{reference}} + 0.12\,a_t,\,-1.2,\,1.2\right).
$$

## 2. Eight-Term Reward Decomposition \{#rewards}

Each `10 ms` step scales continuous terms by $\Delta t = 0.01$ so changing control frequency does not rescale returns:

$$
r_t = \Delta t \sum_k r_{t,k} - 2\,\mathbf{1}_{\mathrm{fall}},\qquad \Delta t = 0.01.
$$

| Term | Formula | Purpose |
| :--- | :--- | :--- |
| Velocity tracking | $\exp\left(-\left(\frac{v_f - 0.075}{0.05}\right)^2\right)$ | Rewards matching target speed without rewarding overshoot |
| Upright posture | $0.3\,R_{zz}$ | Penalizes roll/pitch tilt |
| Lateral control | $-0.1(v_x/0.1)^2 - 0.05(\Delta x/0.1)^2$ | Suppresses sideways velocity and accumulated drift |
| Vertical bounce | $-0.05(v_z/0.1)^2$ | Dampens vertical hopping |
| Yaw rate | $-0.02(\omega_z/2)^2$ | Suppresses weaving |
| Actuator torque | $-0.01\operatorname{mean}((\tau/0.245)^2)$ | Avoids sustained torque saturation |
| Action smoothness | $-0.02\operatorname{mean}((a_t - a_{t-1})^2)$ | Encourages smooth corrections |
| Residual penalty | $-0.01\operatorname{mean}(a_t^2)$ | Falls back to the reference gait when residuals add no value |

Every `step()` logs all individual terms in `info["reward_terms"]` for transparent debugging.

## 3. PPO Configuration \{#ppo}

Actor and Critic use two-layer 64-unit MLPs trained with Stable-Baselines3 clipped PPO:

$$
L^{\mathrm{clip}} = \mathbb{E}_t\left[\min\left(\rho_t \hat{A}_t,\;\operatorname{clip}(\rho_t, 1-\epsilon, 1+\epsilon)\hat{A}_t\right)\right].
$$

`train_ppo.py` runs 4 CPU environments (`4,096` transitions per update, `batch_size = 256`, `10` epochs, `lr = 3e-4`, `gamma = 0.995`, `gae_lambda = 0.95`, `clip = 0.2`)—no NVIDIA GPU required.

## 4. Reproduce: Checks, Smoke Run & Evaluation \{#reproduce}

From `codes/practices/quadruped/quaddle-mujoco/`:

```bash
uv venv --python 3.12 .venv-rl
uv pip sync --python .venv-rl/bin/python requirements-rl.lock

# 1. Verify Gymnasium/SB3 contract, seeding, timeout semantics & zero-residual baseline
.venv-rl/bin/python check_rl.py

# 2. 2,048-step smoke test (verifies save/load pipeline, not convergence)
.venv-rl/bin/python train_ppo.py --smoke --steps 2048 --envs 2 --output outputs/ppo-smoke
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-smoke --episodes 2

# 3. Full run + nominal and randomized evaluation
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_ppo.py \
  --steps 1000000 --envs 4 --seed 0 --output outputs/ppo-seed0
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-seed0 --episodes 10
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-seed0 --episodes 10 --randomize
```

Always keep `vecnormalize.pkl` alongside `policy.zip` and freeze normalization stats during evaluation.

## 5. Evaluation Discipline & Observation Contracts \{#eval-discipline}

- Compare PPO against the **zero-residual baseline inside the exact same RL environment** using shared seeds and deterministic actions.
- Never extrapolate a single high nominal reward to hardware readiness; evaluate multiple seeds under `--randomize` (initial yaw ±0.03 rad, friction 0.7–0.9).
- **Do not mix observation dimensions**: 32D starter walk, 44D stairs, 52D multi-command, and 36D/60D terrain curriculum checkpoints are strictly separate interfaces.

## 6. Browser Deployment Contract \{#web-contract}

The browser defaults to deterministic parametric skills (`web/controller.mjs` & `web/skills.mjs`). Deploying a verified PPO policy to WebAssembly requires exporting Actor weights together with `VecNormalize` mean/variance, residual scale, and model SHA-256, then confirming zero single-step action mismatch against Python before closed-loop tests.

Continue to [Chapter 5: Advanced RL — Multi-Command Switching & 4mm Stairs](./advanced-ppo).
