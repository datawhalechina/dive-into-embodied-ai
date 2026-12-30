---
title: "π₀.₅ + RECAP: Full-Pipeline LIBERO Long-Horizon Reproduction"
description: From cloning OpenPI, downloading RLinf data, and computing norm stats to value-model training, ACP fine-tuning, and LIBERO simulation evaluation.
sidebar_position: 2
displayed_sidebar: practicesRobotArmSidebar
hide_title: true
---

# π₀.₅ + RECAP: Full-Pipeline LIBERO Long-Horizon Reproduction

This tutorial uses the LIBERO-10 dataset released by RLinf to reproduce RECAP on OpenPI's π₀.₅: training a value model, annotating advantages, fine-tuning an ACP (Advantage-Conditioned Policy), and finally evaluating in LIBERO simulation while visualizing value curves. Below are GIFs from two successful episodes:

![state_030_success_value](@site/docs/practices/vla/recap/videos/state_030_success_value.gif)

![state_033_success_value](@site/docs/practices/vla/recap/videos/state_033_success_value.gif)


## What You Will Accomplish \{#你将完成什么}

This experiment walks through a complete RECAP reproduction pipeline:

1. Download and prepare the 4,096-rollout RLinf dataset and compute normalization statistics (`norm stats`);
2. Train a value model on top of π₀.₅ and select a checkpoint using a held-out split;
3. Compute advantage labels and run ACP policy fine-tuning;
4. Evaluate success rate in LIBERO simulation while logging and visualizing value curves.

Because RECAP optimizes a policy starting from an imperfect model, the dataset deliberately includes both successful and failed episodes so the model learns to distinguish good actions from bad actions and improve autonomously.

## Project Files \{#项目文件}

This reproduction builds on OpenPI and the LIBERO simulation benchmark.

RECAP project directory layout:

```
codes/practices/vla/recap/
├── run.py          # Unified CLI entry point dispatching data/stats/train/annotate/serve/serve-value/rollout/checkpoint
├── config.py       # Registers SFT, value, and ACP configs; defines transforms, initial weights, and parameter-freezing rules
├── data.py         # Downloads, integrity-checks, and prepares local sft/train/eval LeRobot splits
├── value_model.py  # Defines π₀.₅'s distributional value head and backbone weight loading from pi05_base
├── serve_value.py  # Standalone value-checkpoint server providing real-time value inference for simulation observations
├── annotate.py     # Computes value targets, evaluates the value model, and generates advantage and positive/negative labels
├── rollout.py      # Collects or evaluates episodes in LIBERO, saving trajectories, videos, value curves, and success rates
├── test_recap.py   # Tests data handling, return/advantage computation, model interfaces, and OpenPI trainer integration
└── README.md       # Directory overview and link to this tutorial
```

This reproduction is based on OpenPI. If you do not yet have an OpenPI environment, install it first:

```bash
git clone https://github.com/Physical-Intelligence/openpi.git
cd openpi
uv venv --python 3.11
GIT_LFS_SKIP_SMUDGE=1 uv sync --frozen
GIT_LFS_SKIP_SMUDGE=1 uv pip install -e .
uv run python -c 'import jax; print(jax.devices())' # Success if the final line lists CUDA GPUs
```

From the OpenPI root directory, copy the contents of this project's `recap/` folder into `examples/recap/`:

```bash
mkdir -p examples/recap
cp -a ../dive-into-embodied-ai/codes/practices/vla/recap/. examples/recap/
```

## Data and Model Preparation \{#数据与模型准备}

### Model \{#模型}

```bash
uv run python - <<'PY'
from openpi.shared import download

resources = [
    ("gs://openpi-assets/checkpoints/pi05_base/params", {}),
    ("gs://big_vision/paligemma_tokenizer.model", {"gs": {"token": "anon"}}),
]

for url, options in resources:
    path = download.maybe_download(url, **options)
    print(f"{url} -> {path}")
PY
```

### Dataset Download and Overview \{#数据集下载及相关介绍}

```bash
export HF_LEROBOT_HOME="$PWD/data/lerobot"
export RECAP_REPO_ID="local/libero10_task0_train"
export RECAP_EVAL_REPO_ID="local/libero10_task0_eval"

# Download dataset via mirror
HF_ENDPOINT=https://hf-mirror.com \
HF_HUB_DISABLE_PROGRESS_BARS=0 \
HF_HUB_ETAG_TIMEOUT=60 \
HF_HUB_DOWNLOAD_TIMEOUT=120 \
uv run python examples/recap/run.py data download
```

Unlike the official LIBERO demonstration dataset, this reproduction studies how a model can self-improve from imperfect data, so the training split includes both successful and failed episodes. The splits and their roles are summarized below:

| Release Directory | Contents | Role in This Reproduction |
| ---------------------- | -------------------------------------------------- | --------------------------------- |
| `libero10_task0_sft` | 30 successful demos across 10 tasks (3 per task) | Compute state and action norm stats for π₀.₅ |
| `libero10_task0_train` | 4,096 rollouts for Task 0 (1,999 successes, 2,097 failures) | Value training, advantage annotation, ACP |
| `libero10_task0_eval` | 64 rollouts for Task 0 (27 successes, 37 failures) | Value model validation and checkpoint selection |

Prepare the datasets:

```bash
# Successful demos: used to compute norm stats
uv run python examples/recap/run.py data prepare --split sft

# Mixed success and failure rollouts: used for value training, advantage annotation, and ACP
uv run python examples/recap/run.py data prepare --split train

# Held-out rollouts: used to validate the value model
uv run python examples/recap/run.py data prepare --split eval
```

The data is already in LeRobot format, pinned to the LeRobot v2.1 metadata layout used by OpenPI. If you are not yet familiar with LeRobot's role, `LeRobotDataset` directory layout, or how Parquet, MP4, and `meta/*.jsonl` jointly describe trajectories, read the repository's [LeRobot Course Notes: LeRobotDataset](/docs/practices/robot-arm/data-collection/lerobot-course#lerobotdataset机器人数据为什么必须重新设计) first.

Compute normalization statistics:

```bash
uv run python examples/recap/run.py stats --config-name pi05_recap_sft
```

**Stats output:** `assets/pi05_recap_sft/local/libero10_fewshot_sft/norm_stats.json`.

Everything is now ready to train the value function and run CFG policy post-training.

## 1. Compute Returns for Training and Validation Samples \{#1-计算训练集和验证集样本-return}

Compute trajectory returns, defaulting terminal rewards to `0` for successful episodes and `-300` for failed episodes:

```bash
uv run python examples/recap/run.py annotate targets \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_REPO_ID"
# Annotated 4096 episodes in ...
uv run python examples/recap/run.py annotate targets \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_EVAL_REPO_ID"
# Annotated 64 episodes in ...
```

## 2. Train the Value Model \{#2-训练价值模型}

Train the value model initialized from the prepared `pi05_base` weights:

```bash
uv run python examples/recap/run.py train pi05_recap_value \
  --exp-name value --num-train-steps 30000 \
  --batch-size 18 --fsdp-devices 2 \
  --save-interval 10000 --keep-period 10000 --no-wandb-enabled
```

The training split contains ~1.56 million frames; at batch size 18, one full pass takes roughly 87,000 steps. Here we train up to 30k steps and compare the 10k and 20k checkpoints.

Compare both checkpoints on the validation split:

```bash
for steps in 10000 20000; do
  VALUE_CKPT="$PWD/checkpoints/pi05_recap_value/value/$steps"

  uv run python examples/recap/run.py annotate evaluate \
    --dataset-root "$HF_LEROBOT_HOME/$RECAP_EVAL_REPO_ID" \
    --checkpoint "$VALUE_CKPT" \
    --batch-size 8 \
    --max-frames 10000 \
    --output "data/recap/value_eval/${steps}.json"
done
```

| Checkpoint | MSE | MAE |
| ---------- | ----------- | ----------- |
| 10k | **0.03620** | 0.11694 |
| 20k | 0.03750 | **0.11565** |

## 3. Select a Checkpoint and Compute Advantage Values \{#3-选择-checkpoint计算优势值}

Using the 10k checkpoint, compute advantage estimates for each sample action and label the top 30% as positive actions:

```bash
export CUDA_VISIBLE_DEVICES=0,1,2,3
export HF_LEROBOT_HOME="$PWD/data/lerobot"
export RECAP_REPO_ID="local/libero10_task0_train"
VALUE_CKPT="$PWD/checkpoints/pi05_recap_value/value/10000"

uv run python examples/recap/run.py annotate advantages \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_REPO_ID" \
  --checkpoint "$VALUE_CKPT" \
  --batch-size 72 \
  --num-workers 8 \
  --n-step 10 \
  --positive-ratio 0.3
```

Here, `batch-size` is the global inference batch size. The script shards the batch evenly along the first dimension across all GPUs in `CUDA_VISIBLE_DEVICES`—in this example, 4 GPUs with 18 frames per GPU. Both camera views of each episode's videos are opened once and decoded sequentially by 8 CPU workers, followed by OpenPI transforms and tokenization, avoiding repeated per-frame MP4 seeks.
`batch-size` must be divisible by the number of visible GPUs; if VRAM permits, you can raise it to 144 or 288, or reduce `--num-workers` to 4 or 2 when host RAM, shared memory, or file descriptors are tight.

## 4. ACP Fine-Tuning \{#4-acp-微调}

Wait until advantage annotation prints `Annotated 4096 episodes` before starting this step. ACP initializes from `pi05_base`. The original recipe uses 45k steps with global batch 72; here we run 90k steps with global batch 36, covering the exact same number of sample updates (9 samples per GPU across 4 GPUs). During training, the task prompt is augmented with `Advantage: positive` based on `is_positive`, with condition dropout applied at probability 0.3.

```bash
export CUDA_VISIBLE_DEVICES=0,1,2,3
unset RECAP_INIT_PARAMS

uv run python examples/recap/run.py train pi05_recap_acp \
  --exp-name acp-b36 \
  --num-train-steps 90000 \
  --batch-size 36 \
  --fsdp-devices 4 \
  --lr-schedule.warmup-steps 3000 \
  --lr-schedule.decay-steps 90000 \
  --save-interval 10000 \
  --keep-period 10000 \
  --no-wandb-enabled
```

The 60k checkpoint can be used for the simulation evaluation below; verifying whether it outperforms the initial policy requires running controlled comparisons from identical initial states.

## 5. Controlled Evaluation in LIBERO Simulation \{#5-libero-仿真对照评估}

Prepare the LIBERO source submodule:

```bash
cd openpi
git submodule update --init third_party/libero
```

Set up the simulation environment separately from OpenPI's main environment:

```bash
uv venv --python 3.8 examples/libero/.venv
uv pip sync --python examples/libero/.venv/bin/python \
  examples/libero/requirements.txt third_party/libero/requirements.txt \
  --extra-index-url https://download.pytorch.org/whl/cu113 \
  --index-strategy unsafe-best-match

uv pip install --python examples/libero/.venv/bin/python \
  -e packages/openpi-client -e third_party/libero

PYTHONPATH="$PWD/third_party/libero" examples/libero/.venv/bin/python \
  -c "from libero.libero import benchmark; import openpi_client; print('LIBERO ready')"
```

Once the environment is ready, you can launch evaluation.

Start the policy server:

```bash
ACP_CKPT="$PWD/checkpoints/pi05_recap_acp/acp-b36/60000"

uv run python examples/recap/run.py serve \
  --port 8000 \
  policy:checkpoint \
  --policy.config pi05_recap_acp \
  --policy.dir "$ACP_CKPT"
```

Start the LIBERO simulation evaluation process:

```bash
PYTHONPATH="$PWD/third_party/libero" MUJOCO_GL=egl \
examples/libero/.venv/bin/python examples/recap/run.py rollout eval \
  --output data/recap/eval_acp_b36_60k \
  --policy-label "$ACP_CKPT" \
  --num-episodes 20
```

### Viewing Value Curves During Evaluation \{#评测时查看-value-曲线}

Copy the updated `run.py`, `rollout.py`, and the added `serve_value.py` into OpenPI's `examples/recap/`. The value model and ACP policy each run as a separate service and can be placed on different idle GPUs. Note that the value server runs in the main OpenPI environment—it cannot be loaded inside LIBERO's Python 3.8 simulation environment.

Start the policy server:

```bash
CUDA_VISIBLE_DEVICES=6 XLA_PYTHON_CLIENT_PREALLOCATE=false \
uv run python examples/recap/run.py serve --port 8000 \
  policy:checkpoint --policy.config pi05_recap_acp \
  --policy.dir "$PWD/checkpoints/pi05_recap_acp/acp-b36/60000"
```

Start the value-function server:

```bash
CUDA_VISIBLE_DEVICES=7 XLA_PYTHON_CLIENT_PREALLOCATE=false \
uv run python examples/recap/run.py serve-value \
  --checkpoint "$PWD/checkpoints/pi05_recap_value/value/10000" --port 8001
```

Run evaluation:

```bash
PYTHONPATH="$PWD/third_party/libero" MUJOCO_GL=egl \
examples/libero/.venv/bin/python examples/recap/run.py rollout eval \
  --output data/recap/eval_acp_b36_60k_value \
  --policy-label "$PWD/checkpoints/pi05_recap_acp/acp-b36/60000" \
  --value-port 8001 --num-episodes 20
```
