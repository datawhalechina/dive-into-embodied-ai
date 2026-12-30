---
title: "ACT Bimanual Manipulation Training"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
---

# ACT Bimanual Manipulation Training: From Data to a Success GIF

This tutorial trains ACT (Action Chunking with Transformers) on a single NVIDIA RTX 4080 SUPER using LeRobot 0.6.1 and ALOHA Transfer Cube simulation data. The final 50,000-step checkpoint succeeds in 10 out of 20 MuJoCo episodes, for a measured success rate of **50%**.

![50k checkpoint completing ALOHA bimanual cube transfer](@site/docs/practices/vla/act/figs/act_50k_success.gif)

Above is the full 8-second rollout of a successful episode. The corresponding [MP4 video](@site/docs/practices/vla/act/figs/act_50k_success.mp4) is also available for separate download.

:::tip[AMD ROCm Edition]

Readers using AMD GPUs can jump directly to the [10k Benchmark Tutorial on Radeon R9700](/docs/practices/amd/vla-act) (currently in Chinese).
That edition provides a standalone ROCm dependency lockfile, a fast BF16 training configuration, 20-episode evaluation, curves, and a success video.
:::

## What You Will Accomplish \{#你将完成什么}

This experiment walks through a complete, reproducible imitation learning pipeline:

1. Download 50 ALOHA human demonstration episodes from Hugging Face;
2. Use ACT to predict the next 100 action steps at once—a 2-second action chunk;
3. Train the CVAE + Transformer policy on CUDA;
4. Continuously log CSV metrics and automatically plot training curves;
5. Periodically save model weights, optimizer state, and RNG state;
6. Run 20 full evaluation episodes in MuJoCo;
7. Convert a successful rollout into a tutorial-ready GIF.

ACT itself does not accept language instructions, so it is more accurately a continuous-action imitation learning baseline rather than a general-purpose language-conditioned VLA. Even so, it remains an ideal starting point for learning VLA action heads, action chunking, and robot data pipelines.

## Experimental Results \{#实验结果}

The numbers on this page come from an actual local machine run rather than pre-filled examples:

| Item | Measured Result |
| --- | ---: |
| GPU | NVIDIA RTX 4080 SUPER 16GB |
| Data | 50 episodes / 20,000 frames / 50Hz |
| Training steps | 50,000 optimizer steps |
| Batch size | 8 |
| Action chunk length | 100 frames |
| Mixed precision | bfloat16 AMP |
| 50k wall time | 2,354 s (~39 min 14 s) |
| Steady throughput | ~21.3 step/s |
| Peak PyTorch allocated VRAM | ~2.03GiB |
| 50k L1 action loss | 0.0631 |
| 20-episode success rate | **10/20 (50%)** |
| Average max reward | 2.8 / 4.0 |
| Average cumulative reward | 161.6 |

A single evaluation trial happened to land on a failed episode with a max reward of only 2; expanding to 10 episodes gave 60%, and the final 20-episode run settled at 50%. This demonstrates why robot policies cannot be judged from one "good-looking" video—at minimum, multi-episode success rates should always be reported.

## Project Files \{#项目文件}

The training code lives under:

```text
codes/practices/vla/act/
├── train_act.py
├── pyproject.toml
├── uv.lock
└── README.md
```

The core script is [`train_act.py`](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/practices/vla/act/train_act.py). It is a pedagogical PyTorch training loop that keeps dataset feature inference, preprocessing, forward/backward passes, and checkpoint saving explicit so you can see how LeRobot wires these components together.

## 1. Environment Setup \{#1-准备环境}

From the repository root, enter the experiment directory and create an isolated Python 3.12 environment from the lockfile:

```bash
cd codes/practices/vla/act
uv sync --frozen
```

The environment includes:

- `lerobot[aloha,training]==0.6.1`
- PyTorch + CUDA
- MuJoCo and `gym-aloha`
- Matplotlib for generating local training curves
- `httpx[socks]` for machines accessing Hugging Face through a SOCKS proxy

The first run downloads the dataset; subsequent runs reuse the local Hugging Face cache.

Verify GPU availability first:

```bash
uv run python - <<'PY'
import torch

print("CUDA available:", torch.cuda.is_available())
print("GPU:", torch.cuda.get_device_name(0))
PY
```

## 2. Run Two Smoke-Test Steps First \{#2-先跑两个-step}

Never start with a multi-hour run. First load only episode 0:

```bash
uv run python train_act.py \
  --episodes 0 \
  --steps 2 \
  --batch-size 2 \
  --device cuda \
  --amp \
  --log-every 1 \
  --plot-every 1 \
  --output-dir outputs/act_smoke
```

This command verifies, in sequence:

- Hugging Face metadata and video downloads;
- PyAV video decoding;
- The LeRobot processor;
- CUDA forward and backward passes;
- Checkpoint, CSV, and WebP saving.

Two steps are nowhere near enough to learn the task; the pass criterion for the smoke test is simply an exit code of 0.

## 3. Understanding the Training Configuration \{#3-理解训练配置}

The script infers inputs and outputs automatically from dataset metadata:

```text
inputs:  observation.images.top, observation.state
outputs: action
```

Each sample contains one 480×640 top-view RGB image, a 14-DoF bimanual state, and a 14-DoF action. With the default `chunk_size=100`, this covers the next 2 seconds at 50Hz:

$$
\hat{a}_{t:t+99} = \pi_\theta(o_t, s_t, z)
$$

During training, a CVAE latent variable absorbs multimodality in the demonstrations, giving an approximate total loss of:

$$
\mathcal{L}=\mathcal{L}_{L1}+10\,\mathcal{L}_{KL}
$$

LeRobot 0.6.1's ACT default uses AdamW with learning rate `1e-5` and no extra learning-rate scheduler. This tutorial keeps the official defaults unchanged.

## 4. Full Training to 50k \{#4-正式训练到-50k}

Below is the configuration that produced the results on this page. `--max-hours 2` is a safety cap; the local machine reached 50,000 steps in roughly 39 minutes and exited cleanly on step count.

```bash
mkdir -p outputs/act_aloha_transfer_50k

uv run python -u train_act.py \
  --steps 50000 \
  --batch-size 8 \
  --num-workers 4 \
  --chunk-size 100 \
  --device cuda \
  --amp \
  --max-hours 2 \
  --log-every 100 \
  --plot-every 1000 \
  --save-every 10000 \
  --output-dir outputs/act_aloha_transfer_50k \
  2>&1 | tee outputs/act_aloha_transfer_50k/train.log
```

The output directory produces:

```text
outputs/act_aloha_transfer_50k/
├── model.safetensors
├── config.json
├── policy_preprocessor.json
├── policy_postprocessor.json
├── metrics.csv
├── training_curves.webp
├── run_summary.json
├── training_state/
└── checkpoints/
    ├── step_010000/
    ├── step_020000/
    ├── ...
    ├── step_050000/
    └── last -> step_050000
```

Each checkpoint saves not only the model weights, but also the optimizer, current step, and RNG states, enabling true checkpoint resumption rather than restarting optimization from loaded weights alone.

## 5. Reading the Training Curves \{#5-阅读训练曲线}

![ACT 50k training curves](@site/docs/practices/vla/act/figs/act_50k_training_curves.webp)

This run shows several clear phases:

- First 1,000 steps: KL and total loss drop rapidly, with L1 falling from ~0.96 to 0.32;
- 10,000 steps: L1 is ~0.135, yielding the first resumable checkpoint;
- 20,000 steps: L1 is ~0.095;
- 30,000 steps: L1 is ~0.080;
- 50,000 steps: L1 reaches ~0.063, still improving noticeably over 30k.

The gradient norm plotted in the figure is the pre-clipping norm. By default, the script clips update gradients to 10.0, so early curves rising well above 10 do not mean the optimizer applies steps of that magnitude.

Later in training, total loss fluctuates slightly as the KL term rebalances, so never select checkpoints by total loss alone. Final model selection must come from environment rollouts.

## 6. Resuming from a Checkpoint \{#6-中途断点续训}

If training is interrupted, resume from the latest checkpoint:

```bash
uv run python -u train_act.py \
  --steps 50000 \
  --batch-size 8 \
  --num-workers 4 \
  --device cuda \
  --amp \
  --max-hours 1 \
  --log-every 100 \
  --plot-every 1000 \
  --save-every 10000 \
  --resume-from outputs/act_aloha_transfer_50k/checkpoints/last \
  --output-dir outputs/act_aloha_transfer_50k \
  2>&1 | tee -a outputs/act_aloha_transfer_50k/train.log
```

`--steps` specifies the total target step count after resuming, not additional steps; `--max-hours` sets the wall-clock budget for this launch.

## 7. Mid-Training MuJoCo Evaluation \{#7-mujoco-中间评估}

You can evaluate intermediate checkpoints at 10k, 30k, or 50k. First run 1 episode to verify the rendering pipeline:

```bash
MUJOCO_GL=egl uv run lerobot-eval \
  --policy.path=outputs/act_aloha_transfer_50k/checkpoints/step_050000 \
  --env.type=aloha \
  --env.task=AlohaTransferCube-v0 \
  --eval.n_episodes=1 \
  --eval.batch_size=1 \
  --output_dir=outputs/eval_act_50k_smoke
```

Use 20 episodes for formal reporting:

```bash
MUJOCO_GL=egl uv run lerobot-eval \
  --policy.path=outputs/act_aloha_transfer_50k/checkpoints/step_050000 \
  --env.type=aloha \
  --env.task=AlohaTransferCube-v0 \
  --eval.n_episodes=20 \
  --eval.batch_size=1 \
  --output_dir=outputs/eval_act_50k_20ep
```

Local measured summary:

```text
avg_sum_reward: 161.6
avg_max_reward: 2.8
pc_success:     50.0
n_episodes:     20
```

A reward of 4 indicates completing the full sequence: right-arm grasp, lift, and handover to the left arm. Evaluation videos are saved to:

```text
outputs/eval_act_50k_20ep/videos/aloha_0/
```

:::note[Parallel Evaluation Issue in LeRobot 0.6.1]

In this environment, setting `--eval.batch_size` greater than 1 can cause async workers to fail with `Namespace gym_aloha not found` because `gym_aloha` is not automatically registered in worker processes. Running sequential evaluation with `--eval.batch_size=1` works reliably and takes about 1 minute for 20 episodes.
:::

## 8. Converting a Successful MP4 to GIF \{#8-把成功-mp4-转成-gif}

First select a successful episode from `successes` and `video_paths` in `eval_info.json`, then run FFmpeg:

```bash
ffmpeg -y \
  -i outputs/eval_act_50k_20ep/videos/aloha_0/eval_episode_6.mp4 \
  -filter_complex \
  "[0:v]fps=12,scale=480:-1:flags=lanczos,split[s0][s1];\
[s0]palettegen=max_colors=128[p];\
[s1][p]paletteuse=dither=sierra2_4a" \
  -loop 0 act_50k_success.gif
```

This downsamples the 50Hz, 8-second video to 12fps at 480px width with a generated 128-color palette. The resulting GIF is ~1.3MB and embeds cleanly in documentation, while the original MP4 should still be kept for higher quality at a smaller file size.

## 9. Troubleshooting and FAQ \{#9-常见问题}

### Hugging Face requests report missing `socksio` \{#hugging-face-请求提示缺少-socksio}

This project explicitly depends on `httpx[socks]`. Re-sync the environment:

```bash
uv sync --frozen
```

### No display server, MuJoCo fails to launch \{#无显示服务器mujoco-无法启动}

On headless Linux servers, use EGL:

```bash
export MUJOCO_GL=egl
```

### Training loss is very low, but a single eval episode fails \{#训练-loss-很低但单次评估失败}

This is expected. Behavior cloning training loss measures action fitting on the demonstration distribution, whereas closed-loop rollouts accumulate compounding errors. Never cherry-pick a single successful seed as your result—report multi-episode success rates under a fixed configuration.

### Is training to 100k required? \{#是否必须训练到-100k}

No. On our machine, 50k already reached 50% success over 20 episodes, which is sufficient as a complete tutorial and baseline. Whether to train further should be decided by intermediate rollouts rather than chasing a fixed step count mechanically. If your task requires a higher success rate, continue from 50k to 75k or 100k and compare checkpoints across the same 20 evaluation episodes.

## Summary \{#小结}

The most important takeaway from this experiment is not "how low the loss dropped," but establishing a closed loop:

```text
Demonstration data → ACT training → CSV / curves → Resumable checkpoint
                   → Multi-episode MuJoCo eval → Success rate + MP4/GIF
```

The 50k checkpoint already demonstrates stable cube grasping, lifting, and bimanual handover, while the 50% success rate also clearly exposes behavior cloning's distribution shift. Next steps include comparing temporal ensembling, collecting more demonstrations, tuning chunk size, or introducing a data flywheel with online corrective feedback.
