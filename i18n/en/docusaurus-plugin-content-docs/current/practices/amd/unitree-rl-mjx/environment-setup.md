---
title: "1. Environment Setup and Hardware Constraints"
sidebar_position: 2
displayed_sidebar: practicesAmdSidebar
description: "Configure the ROCm / CUDA / CPU training environment for unitree_rl_mjx, verify and fetch Go2 meshes, and review RDNA4 (gfx1201) known constraints and VRAM requirements."
---

# 1. Environment Setup and Hardware Constraints

`unitree_rl_mjx` is a Unitree quadruped reinforcement learning training library built on MuJoCo MJX / JAX with a ROCm-first design: the exact same codebase and dependency lockfile train on both AMD and NVIDIA GPUs, and the full unit test suite runs on CPU as well.

## Support Matrix \{#support-matrix}

| Backend | Verified Hardware | Notes |
| :--- | :--- | :--- |
| **ROCm 7.2.4** | Radeon AI PRO R9700 (`gfx1201`, RDNA4), Ubuntu 24.04 | Full 980M-step training verified for convergence (using `jax-rocm7-plugin==0.11.0`) |
| **ROCm 10.1 / 10.2** | Radeon AI PRO R9700 (`gfx1201`, RDNA4), Ubuntu 26.04 | Uses `jax==0.11.1+rocm10.1.0` or `jax==0.11.2+rocm10.2.0` from AMD's `whl-next` feed; verified across full unit tests, GPU training, and ONNX export parity |
| **CUDA** | NVIDIA A40 / RTX 3090, CUDA 12 | Full training verified for convergence |
| **CPU** | Any x86_64 / arm64 | Unit tests and small-scale smoke runs; unsuitable for full training |

## Local Installation \{#local-install}

Dependencies are managed with [uv](https://docs.astral.sh/uv/) and require Python ≥ 3.12:

```bash
git clone https://github.com/datawhalechina/dive-into-embodied-ai.git
cd dive-into-embodied-ai/codes/practices/amd/unitree-rl-mjx

# Fetch Go2 visual meshes (MJCF references 16 .obj meshes, ~27 MB, SHA-256 verified; needed only once):
bash scripts/fetch_go2_meshes.sh

# ROCm machines:
bash scripts/setup_rocm.sh

# NVIDIA machines:
bash scripts/setup_cuda.sh

# CPU only:
bash scripts/setup_cpu.sh
```

The setup script pins `jax` to the lockfile version, overlays the matching GPU plugin, and writes `env-manifest.txt` at the project root to record the installed toolchain versions. Verify the installation and unit tests:

```bash
uv run python -c "import jax; print(jax.default_backend(), jax.devices())"
# Expected output: gpu [RocmDevice(id=0)] or gpu [CudaDevice(id=0)]

uv run pytest
```

:::note[ROCm 10.1 / 10.2 (Ubuntu 26.04) Installation Notes]
If your host has upgraded to **ROCm 10.1 / 10.2** (such as `amdrocm-core10.1-gfx1201` or `amdrocm-core10.2-gfx1201`), the system replaces legacy `librocm_smi64.so.1` with `libamd_smi.so`, causing PyPI's `jax-rocm7-plugin` to fall back to CPU. Install the native ROCm 10 plugin directly from AMD's `whl-next` feed instead (note that **`jax >= 0.11.1`** is required to provide `hipsolver_potrf_ffi` for MJX Cholesky):

```bash
# ROCm 10.2 (recommended; Ubuntu 26.04 repos provide amdrocm-core10.2-gfx1201):
export LD_LIBRARY_PATH="/opt/rocm/core-10.2/lib:/opt/rocm/lib:${LD_LIBRARY_PATH:-}"
export HIP_VISIBLE_DEVICES=0
uv pip install --extra-index-url https://stable.repo.amd.com/rocm/whl-next/ \
  "jax==0.11.2" "jaxlib==0.11.2" \
  "jax-rocm10-plugin==0.11.2+rocm10.2.0" \
  "jax-rocm10-pjrt==0.11.2+rocm10.2.0"

# If your host stays on ROCm 10.1, replace with core-10.1 and 0.11.1+rocm10.1.0 accordingly.
```

Measured on Radeon AI PRO R9700 (Ubuntu 26.04.1 LTS):
- **ROCm 10.1.0 + `jax==0.11.1`**: `--num-timesteps 20971520` (4096 parallel envs, 22,413,312 actual steps) completed in **835.7 s** (throughput ~**58.3k steps/s**); evaluation return converged from `-10.65` to **`39.80`** (mean episode length `972.5 / 1000`); exported ONNX policy max element-wise error vs. JAX was **`1.13e-6`**; and a 20 s evaluation rollout walked **7.77 m** without falling (mean `up_z` `0.9965`).
- **ROCm 10.2.0 + `jax==0.11.2`**: `amdrocm-core10.2-gfx1201` and `core-10.1` can coexist via `/etc/alternatives`, natively passing `Cholesky`, `Go2VelocityFlat` GPU stepping, and the full unit test suite (`64 passed, 5 skipped`). Full **984M-step** training measured **`16,136 s` (~4.48 h, throughput 62.4k steps/s)**—a **1.76×** speedup over ROCm 7.2.4 (7.9 h)—with final return **`51.20`** (episode length `1000 / 1000`) and exported ONNX vs. JAX max element-wise error **`1.91e-6`** (evaluation trajectory mean `up_z` `0.9995`).
:::

:::note[AMD Machines with an Integrated GPU]
Use `HIP_VISIBLE_DEVICES=0` to select the discrete GPU (the integrated GPU `gfx1036` is unsupported; the setup scripts export this by default).
:::

## Cloud (AMD AUP Platform) \{#aup-cloud}

After selecting a ROCm-enabled GPU instance image on [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (currently in Chinese), the installation steps are identical to a local setup. `notebooks/go2_training_demo.ipynb` in the repository provides a one-click workflow from environment checks to training plots, making it ideal as an instance sanity check.

## Known `gfx1201` (RDNA4) Constraints \{#rdna4-constraints}

Every constraint below has been isolated on physical hardware with reliable workarounds, and training outcomes have been cross-checked for convergence consistency against CUDA:

1. **XLA command buffers must be disabled for training**, otherwise numerical `NaN`s occur:

   ```bash
   export XLA_FLAGS=--xla_gpu_enable_command_buffer=
   ```

   All ROCm training commands in this tutorial and its scripts include this environment variable.

2. **Device-side sorting defect in the `4608–16384` parallel-env range** (unfixed upstream): the default `4096` parallel-env configuration is unaffected; when customizing environment counts, avoid this range or use `≥ 32768` (the `hipCUB` path).

3. **Consecutive large-batch recompilations in a single process may trigger a HIP queue segfault**: the benchmark script works around this by spawning one subprocess per batch size and periodically draining the queue; normal single-run training workflows are unaffected.

## VRAM Requirements \{#vram}

Measured peak VRAM for the full training configuration (4096 parallel environments): **ROCm ~4.6 GB, CUDA ~1.5 GB**. JAX preallocates 75% of VRAM by default, which is normal behavior; set `XLA_PYTHON_CLIENT_PREALLOCATE=false` to allocate on demand. **An 8 GB VRAM GPU is sufficient for full training.**

---

Next: [2. Train the Go2 Velocity Policy →](./training)
