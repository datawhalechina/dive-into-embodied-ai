---
title: "2. Train the Go2 Velocity Policy"
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "Train a Unitree Go2 flat-ground velocity-tracking policy on a single AMD or NVIDIA GPU using MuJoCo MJX and JAX: smoke runs, full training, PPO config mapping, offline rollout rendering, and troubleshooting."
---

# 2. Train the Go2 Velocity Policy

This chapter trains the Go2 flat-ground velocity-tracking task: physics step `0.005 s` (200 Hz) with `decimation=4` yielding a **`50 Hz`** policy control rate (`0.02 s`), and `1000` steps (`20 s`) per episode. The Actor receives 7 proprioceptive and command terms totaling 47 dimensions (`base_ang_vel` 3, `projected_gravity` 3, `command` 3, `phase` 2, `joint_pos` 12, `joint_vel` 12, `actions` 12), while the Critic appends privileged observations (`base_lin_vel` 3 plus foot heights, air times, contact flags, and contact forces totaling 24, for 74 dimensions total) and outputs 12 joint position targets. Rewards and curriculum are ported from `unitree_rl_mjlab@1425b15f`; see [PPO Algorithm](/docs/foundations/rl-for-robotics/ppo) for algorithmic foundations.

All commands run inside `codes/practices/amd/unitree-rl-mjx/` by default.

## Smoke Training {#smoke-training}

Run a ~40M-step smoke test first to verify the full pipeline (ROCm machines must pass the `XLA_FLAGS` setting from the [previous section](./environment-setup#rdna4-constraints) (currently in Chinese)):

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --num-timesteps 41943040 --out-dir runs/go2-smoke
```

Each evaluation checkpoint prints a `steps reward` line; reward should start negative (archived `seed0` starts around `-10.68`), turn positive within a few million steps, and keep climbing (~`40+` by 40M steps). For reference, in archived Gen-1 ROCm 7.2.4 probe runs, 20M steps (`train-go2-r9700-smoke-seed0`) took `1,119.8 s` (~18.7 min), and 40M steps (`train-go2-r9700-40M-vram-seed0`) took `1,710.5 s` (~28.5 min, vs. `1,331.1 s` on A40).

## Full Training and Two-Generation Stack Comparison {#full-training}

Omitting `--num-timesteps` runs the public budget of **`10001 × 4096 × 24 = 983,138,304` steps** (because `brax` aligns to outer evaluation intervals, archived logs end at `984,317,952` steps):

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --out-dir runs/go2-full
```

### Two-Generation Stack Wall-Time and Evaluation Scope Comparison {#stack-comparison}

When reading benchmarks, distinguish two evaluation metrics: **in-training `eval/episode_reward`** (logged to `metrics.jsonl`) versus **32-episode deterministic holdout `eval.json`** (run via `benchmarks/eval_policy.py` with `seed_base=10000`, where frozen acceptance gates were anchored to A40 `seed0`: `lin_vel_error_mean ≤ 0.278`, `ang_vel_error_mean ≤ 0.0875`, `survival_rate ≥ 0.95`, `air_time_cv ≤ 0.333`, `episode_return_mean ≥ 52.9`).

| Stack / Archive ID | OS and JAX | Wall Time | Steady Throughput | `metrics.jsonl` Final | `eval.json` 32-Ep Holdout |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **ROCm 7.2.4 \| R9700** (`seed0`) | Ubuntu 24.04, `jax==0.11.0` | `28,285.8 s` (~**7.86 h**) | `35.3k steps/s` | `51.20` | **`58.81`**, `lin=0.2260`, `ang=0.0749`, survival `1.0` |
| **ROCm 7.2.4 \| R9700** (3-seed mean) | Same (`seed0..2`) | `28,326.2 s` (train `27,897.2 s` / eval `391.8 s`) | `35.2k steps/s` | — | All pass frozen gates (`lin=0.2163–0.2260`, `return=58.77–58.81`) |
| **CUDA 12 \| A40** (`seed0`) | `jax==0.11.0` | `21,117.8 s` (~**5.87 h**) | `47.2k steps/s` | `51.34` | **`58.82`**, `lin=0.2220`, `ang=0.0700`, survival `1.0` |
| **CUDA 12 \| A40** (3-seed mean) | Same (`seed0..2`) | `19,664.3 s` (train `19,144.0 s` / eval `461.1 s`) | `51.4k steps/s` | — | All pass frozen gates (`lin=0.2220–0.2294`, `return=58.75–58.82`) |
| **ROCm 10.1.0 \| R9700** (short budget) | Ubuntu 26.04.1 LTS, `jax==0.11.1+rocm10.1.0` | `835.7 s` (`22,413,312` steps) | ~`58.3k steps/s` | `39.80` (ep len `972.5`) | `eval.json` not archived (ONNX err `1.13e-6`) |
| **ROCm 10.2.0 \| R9700** (full budget) | Ubuntu 26.04.1 LTS, `jax==0.11.2+rocm10.2.0` | **`16,136 s`** (~**4.48 h**) | **`62.4k steps/s`** (**1.76×** speedup vs. 7.2.4) | **`51.20`** (ep len `1000`) | `eval.json` not archived (ONNX err `1.91e-6`) |

**Why does Gen-2 ROCm speed up so substantially?** According to the 4096-env breakdown in `benchmarks/results/2026-08-10-walltime-decomposition.json`, out of `28.37 µs` per env-step on Gen-1 ROCm 7.2.4, **`86.3%`** (`24.48 µs`) went into **MJX rollout**, while learner and wrapper took only `3.89 µs` (on A40, rollout took `60.8%`, `11.83 µs` / `19.45 µs`). Upgrading to ROCm 10.2.0 + `jax==0.11.2` accelerates the physics stepping kernels and translates directly into end-to-end wall-time reduction.

**Expected dip around ~490M steps**: In the archived `train-go2-r9700-full-seed0/metrics.jsonl`, return peaks at `53.37` at `466,255,872` steps (`action_rate_l2=-165.52`, `is_terminated=0.0`), dips briefly to `47.45` at `518,062,080` steps (`action_rate_l2=-298.15`, `is_terminated=-1.56`), then recovers to `50.31` at `569,868,288` steps and converges to `51.20` at the end (A40 `seed0` mirrors this: `53.45 → 48.07 → 50.17 → 51.34`). Note: current `go2_velocity_flat.py` passes `info["episode_length_buf"]` to `_resample_command` to query `velocity_stages` in `velocity_env_cfg.py` (threshold `5000 × 24 = 120,000`); when reading the source, distinguish the "~490M-step dip in the historical archived curve" from how the per-episode step counter is passed in the current code, and use whether `eval/avg_episode_length` in `metrics.jsonl` stabilizes back at `1000` as the reproduction criterion.

## `rsl_rl ↔ brax` Core PPO Configuration Mapping {#ppo-config-mapping}

The table below maps directly to `unitree_go2_ppo_cfg()` in `src/unitree_rl_mjx/tasks/velocity/config/go2/rl_cfg.py`:

| `rsl_rl` Parameter | `brax` Parameter | Value |
| :--- | :--- | :--- |
| `actor/critic hidden_dims` | `{policy,value}_hidden_layer_sizes` | `(512, 256, 128)` |
| `activation elu` | `activation` | `linen.elu` |
| `obs_normalization` | `normalize_observations` | `True` |
| `GaussianDistribution` | `distribution_type` | `"normal"` |
| `init_std 1.0 (scalar)` | `init_noise_std` / `noise_std_type` | `1.0` / `"scalar"` |
| `value_loss_coef` | `vf_loss_coefficient` | `1.0` |
| `use_clipped_value_loss` | `clipping_epsilon_value` | `0.2` (matches policy clip) |
| `clip_param` | `clipping_epsilon` | `0.2` |
| `entropy_coef` | `entropy_cost` | `0.01` |
| `num_learning_epochs` | `num_updates_per_batch` | `5` |
| `num_mini_batches` | `num_minibatches` | `4` |
| `learning_rate (adaptive)` | `learning_rate` + `ADAPTIVE_KL` | initial `1.0e-3` (`/1.5` when KL > `2×desired_kl`, `×1.5` when `< 0.5×desired_kl`, clamped `[1e-5, 1e-2]`) |
| `desired_kl` | `desired_kl` | `0.01` |
| `gamma` | `discounting` | `0.99` |
| `lam` | `gae_lambda` | `0.95` |
| `max_grad_norm` | `max_grad_norm` | `1.0` |
| `num_steps_per_env` | `unroll_length` | `24` |
| `num_envs` | `num_envs` / `batch_size` | `4096` / `1024` |
| `max_iterations 10001` | `num_timesteps` | `10001 * 4096 * 24` (`983,138,304`) |
| `timeout bootstrap (rsl_rl)` | `bootstrap_on_timeout` | `True` |

Framework semantic difference: `brax` forms minibatches over **whole environment trajectories** (`batch_size` environments × `unroll_length` steps), whereas `rsl_rl` shuffles individual transitions—an unconfigurable `brax` convention. In addition, `episode_length: 1000`, `reward_scaling: 1.0`, and `num_evals: 20` appear in the `brax` config strictly as training and logging cadence settings.

## Training Pipeline and Substrate Workarounds {#training-pipeline}

`src/unitree_rl_mjx/train/go2_velocity.py` injects three **dependency-defect workaround patches** around importing `brax`, plus a timeout bootstrap field bridge outside the environment. The diagram below illustrates the full training dataflow:

```mermaid
flowchart TB
    subgraph PATCHES["Dependency and gfx1201 Workaround Layer (go2_velocity.py)"]
        P1["_device_put_replicated (restores JAX 0.11 removed API via NamedSharding)"]
        P2["_safe_permutation (pads n in 4096..32768 with 0xFFFFFFFF to hit hipCUB)"]
        P3["_assert_replicated_unless_trivial (skips false-positive pmap equality check on 1 GPU)"]
    end

    subgraph WRAP["Environment and Timeout Mapping"]
        ENV["Go2VelocityFlat (200 Hz physics / 50 Hz control / Domain Randomization)"]
        BW["wrapper.wrap_for_brax_training"]
        TO["_TimeoutFromTruncation (truncation -> info.time_out)"]
        ENV --> BW --> TO
    end

    subgraph LOOP["brax PPO Compiled Loop"]
        PPO["ppo_train.train (4096 parallel / unroll=24 / ADAPTIVE_KL)"]
        EVAL["Periodic eval (writes metrics.jsonl)"]
        PPO --> EVAL
    end

    subgraph SAVE["Checkpointing and Offline Rollout"]
        BIN["params.bin (brax_model.save_params)"]
        TRJ["trajectory.npz (_eval_trajectory deterministic rollout)"]
        MAN["run.json (backend / device / XLA_FLAGS / wall time)"]
    end

    P1 --> PPO
    P2 --> PPO
    P3 --> PPO
    TO --> PPO
    PPO --> BIN
    BIN --> TRJ
    TRJ --> MAN
```

Each workaround corresponds to reproducible empirical evidence:

1. **`_device_put_replicated`**: `jax==0.11.0` removed `jax.device_put_replicated`, which `brax 0.14.2`'s `ppo.train` still calls, so this shim restores equivalent semantics using `Mesh` + `NamedSharding`.
2. **`_safe_permutation`**: Per `benchmarks/results/2026-08-08-sort-defect-rocm-r9700.json` (16 trials per point), `gfx1201` passes `0/16` failures at `n = 2048 / 3072 / 4096`, but starts failing at **`n = 4608`** (`2/16` failures), hits `9/16` failures at **`n = 12288`**, and fails **`16/16` times** on `perm_index` / `perm_array` at **`n = 16384`** (producing duplicate and dropped elements). `_safe_permutation` pads keys with `4096 < n < 32768` using `uint32(0xFFFFFFFF)` sentinels up to `32768`, runs the stable `hipCUB` `argsort`, and slices `[:n]`.
3. **`_assert_replicated_unless_trivial`**: On a single GPU (`local_device_count() == 1`), replication holds trivially, whereas the built-in `pmap` equality check triggers a false positive on `gfx1201`; multi-GPU runs still preserve the original check.
4. **`_TimeoutFromTruncation`**: `mujoco_playground`'s episode wrapper sets the timeout truncation flag in `info["truncation"]`, whereas `brax` PPO with `bootstrap_on_timeout=True` reads `info["time_out"]`; this wrapper bridges the field so a 20 s timeout is not misclassified as a fall.

## Output Files {#outputs}

`--out-dir` produces 4 core artifacts:

| File | Contents |
| :--- | :--- |
| `metrics.jsonl` | Per-evaluation-step returns, reward components, KL, learning rate, and training throughput (JSON Lines) |
| `params.bin` | Trained policy parameters (Brax format, exported to ONNX in the next section) |
| `trajectory.npz` | `qpos` sequence from a deterministic post-training evaluation rollout |
| `run.json` | Run manifest: backend, device, JAX/MuJoCo versions, `XLA_FLAGS`, wall time, and random seed |

## Plotting Training Curves and Holdout Evaluation {#plot-curve}

```python
import json
import matplotlib.pyplot as plt

rows = [json.loads(line) for line in open("runs/go2-smoke/metrics.jsonl")]
steps = [r["step"] for r in rows if "eval/episode_reward" in r]
reward = [r["eval/episode_reward"] for r in rows if "eval/episode_reward" in r]
plt.plot(steps, reward)
plt.xlabel("environment steps")
plt.ylabel("episode reward")
plt.show()
```

After training completes, run the 32-episode deterministic holdout script to produce a standardized `eval.json`:

```bash
uv run python benchmarks/eval_policy.py runs/go2-full/params.bin --episodes 32 --seed-base 10000
```

## Offline Rollout Rendering {#render-rollout}

Use `trajectory.npz` with the task's scene model to render a gait GIF offline (prepend `MUJOCO_GL=egl` on headless Linux servers):

```python
import imageio
import mujoco
import numpy as np
from unitree_rl_mjx.envs import Go2VelocityFlat

env = Go2VelocityFlat()
qpos = np.load("runs/go2-smoke/trajectory.npz")["qpos"]

model = env.mj_model
model.vis.global_.offwidth, model.vis.global_.offheight = 960, 540
data = mujoco.MjData(model)
camera = mujoco.MjvCamera()
camera.type = mujoco.mjtCamera.mjCAMERA_TRACKING
camera.trackbodyid = model.body("base_link").id
camera.distance, camera.elevation, camera.azimuth = 1.6, -18, 125

renderer = mujoco.Renderer(model, height=540, width=960)
frames = []
for q in qpos[::4]:  # Sample 1/4 of the 50 Hz rollout; 12.5 fps GIF suffices to inspect the gait
  data.qpos[:] = q
  mujoco.mj_forward(model, data)
  renderer.update_scene(data, camera)
  frames.append(renderer.render().copy())
renderer.close()

imageio.mimsave("rollout.gif", frames, fps=13)
```

For an end-to-end interactive notebook, see `notebooks/go2_training_demo.ipynb` in the repository.

## Troubleshooting: Training, VRAM, Curriculum Dip, and Headless Rendering {#troubleshooting}

| Symptom | Likely Cause | Diagnosis and Fix |
| :--- | :--- | :--- |
| **Loss / reward suddenly becomes `NaN`** | Missing `XLA_FLAGS=--xla_gpu_enable_command_buffer=`, or an external script bypassed `_safe_permutation` and hit sort corruption | Inspect `xla_flags` in `run.json`; confirm training starts from `unitree_rl_mjx.train.go2_velocity` |
| **`AttributeError: jax.device_put_replicated`** | A standalone script calls `brax 0.14.2` without applying the JAX 0.11 shim | Reuse the `_device_put_replicated` patch from `go2_velocity.py` |
| **`assert_is_replicated` fails on single-GPU `gfx1201`** | `pmap` equality check triggers a false positive on single-GPU ROCm | Verify `_assert_replicated_unless_trivial` is active |
| **Inflated VRAM usage or OOM** | JAX preallocates 75% VRAM by default, or `--num-envs` was set too high | Set `XLA_PYTHON_CLIENT_PREALLOCATE=false`; avoid the `4608–16384` range if reducing/changing `--num-envs` |
| **Brief return dip around ~490M steps** | Expected transient (`53.37 → 47.45` in archived curve as `action_rate_l2` dips before recovering) | Check whether `eval/avg_episode_length` stays near `1000` and recovers to `50+` in subsequent evals before aborting |
| **Final `51.20` differs from `eval.json` `58.81`** | Metric scope difference: in-training eval vs. 32-episode deterministic holdout | Compare strictly within the same scope (`eval_policy.py` vs. `eval_policy.py`, or `metrics.jsonl` final vs. `metrics.jsonl` final) |
| **`mujoco.Renderer` errors on headless Linux** | No X11 display server and offscreen backend not switched | Set `MUJOCO_GL=egl` and verify Mesa / AMDGPU EGL libraries (debug graphics separately from HIP compute) |
| **Cannot find `benchmarks/results/.../params.bin`** | The repository distributes only lightweight JSON/JSONL evidence files, not large checkpoints | Train your own checkpoint, or copy `policies/go2/velocity/v0/` directly into the next Sim2Sim step |

## Navigation and Further Reading {#navigation}

- Tutorial sequence: [← 1. Environment Setup and Hardware Constraints](./environment-setup) (currently in Chinese) · [Go2 Locomotion Overview](/docs/practices/amd/unitree-rl-mjx) · [3. ONNX Export and Official-Stack Sim2Sim →](./sim2sim) (currently in Chinese)
- Cross-module links: [AMD Track Overview](/docs/practices/amd/intro) · [PPO Algorithm](/docs/foundations/rl-for-robotics/ppo) · [Controllers Overview](/docs/foundations/controllers/intro) · [Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Quadruped Sim2Sim Validation Roadmap](/docs/practices/quadruped/sim2sim/placeholder) · [Flamingo ONNX and Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese)
