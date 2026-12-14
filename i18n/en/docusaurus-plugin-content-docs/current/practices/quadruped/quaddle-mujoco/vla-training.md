---
title: "7. SmolVLA Fine-Tuning, 8.2× Speedup & Temporal Ensembling"
sidebar_position: 8
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Fine-tune SmolVLA 450M within a 10GB VRAM budget, accelerate training 8.2× with frozen embedding caching, and break OOD self-spin with ACT-style temporal ensembling to reach 90% L2 navigation."
---

# 7. SmolVLA Fine-Tuning, 8.2× Speedup & Temporal Ensembling

Offline loss drops steadily while closed-loop evaluation spins in place at 10–30% success—this chapter shows how to train SmolVLA 450M inside a **10GB VRAM budget**, accelerate training **8.2×**, diagnose OOD compounding error, and unlock **L1 100%** and **L2 90% (18/20)** without retraining.

## Closed-Loop Rollout Previews (90% L2 Navigation) \{#demos}

Real closed-loop evaluation recording on the unified `quaddle-mujoco` stack (960×720, 25 fps, 1× real speed):

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L2_nav_ensemble_16of20.mp4').default} style={{width: '100%'}} />

Fast-browse GIF (50 fps render, 3× playback speed, identical physical trajectory):

![L2 navigation fast-browse GIF: SmolVLA 18k + Temporal Ensembling](@site/docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif)

Low-level CPG control baseline (**no VLA, no neural policy**—`69.8 mm/s`, `0.86 mm` vertical bounce):

![Open-loop CPG gait control baseline without VLA](@site/docs/practices/vla/quaddle/figs/quaddle_gait_orig_smooth.gif)

## 1. 10GB VRAM Recipe: Freeze Backbone, Train Action Expert \{#finetune-recipe}

SmolVLA 450M freezes the ~350M SigLIP + SmolVLM2 backbone and updates only the projection and flow-matching action expert (**99.88M trainable parameters**):
- Start standard `lerobot-train` at `batch_size = 4` (~5 GB VRAM) with `--policy.use_amp=false` (avoiding a LeRobot 0.6.1 `bf16` GradScaler issue);
- Always match `--policy.scheduler_decay_steps` to `--steps` on short runs so cosine decay completes properly.

## 2. 8.2× Lossless Speedup: Frozen Embedding Cache + Split-Grad Forward \{#fast-train}

Over **52%** of standard training step time (`266 / 509 ms`) re-encodes identical frames through the frozen vision tower. `build_cache_v5.py` + `cached_smolvla.py` + `train_cached_v5.py` cache SigLIP embeddings once as a `uint16` (bf16) memmap and backpropagate strictly through the 51 trainable tokens:

| Metric | Standard `lerobot-train` (batch 32) | 8.2× Cached Pipeline | Delta |
| :--- | :---: | :---: | :--- |
| Step latency | `509 ms/step` | **`62.5 ms/step`** | **8.2× faster** (30k steps in ~13 min) |
| Peak VRAM | `11.4 GB` | **`3.4 GB`** | −70% VRAM; batch 32 fits easily on 10GB GPUs |
| Numerical parity | Baseline | Cosine grad similarity **`0.996+`** | Drop-in checkpoint compatibility |

See [Appendix B](./vla-lab-notes) for why further K/V caching and CUDA graphs were rejected experimentally.

## 3. Diagnosis: Why Lower Loss Produced Worse Closed-Loop Rollouts \{#ood-diagnosis}

| Checkpoint | Steps (Epochs) | Train Loss | 20-ep Closed-Loop | Diagnosis |
| :--- | :---: | :---: | :---: | :--- |
| `v5` | 6k (1.4 ep) | Higher | `2 / 20` (10%) | Underfit |
| `v5.1-ext` | **18k (4.2 ep)** | `0.073` | **`6 / 20` (30%)** | Qualitative jump, still hits spin lock |
| `v5.1-30k-fast` | 30k (7.0 ep) | `0.054` | `5 / 20` (25%) | Plateau |
| `v5.1-43k-fast` | 43k (10.0 ep) | Lower | `2 / 20` (10%) | **Overfitting: offline loss drops while online loop collapses** |

After falsifying six training-side hypotheses (including DAgger and 1D action re-collection, documented in [Appendix B](./vla-lab-notes)), the root cause turned out to be **chunk-boundary OOD self-spin compounding error**.

## 4. Breakthrough: Evaluation-Time ACT Temporal Ensembling \{#temporal-ensembling}

Without changing weights or retraining, re-predicting a 50-step chunk every `replan_steps = 5` frames (0.5 s) and taking a recency-weighted average over overlapping predictions eliminates chunk-boundary flip-flops:

$$
\hat{a}_t = \frac{\sum_{i} w_i \, a_{t \mid t_i}}{\sum_i w_i},\qquad w_i = \exp\bigl(-k\,(t - t_i)\bigr),\quad k = 0.01.
$$

| Evaluation setup | seed 7000 (3 scenes) | 20-ep Success | Notes |
| :--- | :---: | :---: | :--- |
| `18k` fixed queue replanning | `1 / 3` | `6 / 20` (30%) | Spin lock on rear targets |
| **`18k` + Temporal Ensembling (zero retraining)** | **`3 / 3`** | **`17 / 20` (85%)** | Three runs: 17/17/16 (±1 CUDA variance) |
| **`18k` + `seq-depart` patch + Ensembling** | **`3 / 3`** | **`18 / 20` (90%)** | Best L2 navigation; L1 instruction following **100%** |

## 5. Reproduce Training & Ensembling Evaluation \{#reproduce}

```bash
PY=../../vla/act/.venv/bin/python

# Option A: standard lerobot-train (10GB VRAM friendly)
MUJOCO_GL=egl ../../vla/act/.venv/bin/lerobot-train \
  --policy.path=lerobot/smolvla_base \
  --dataset.repo_id=local/quaddle_nav_base --dataset.revision=v3.0 \
  --dataset.root=outputs/dataset_base/lerobot \
  --batch_size=4 --steps=18000 --save_freq=6000 \
  --policy.device=cuda --policy.use_amp=false --policy.push_to_hub=false \
  --policy.scheduler_decay_steps=18000 \
  --output_dir=outputs/smolvla_quaddle_v5

# Option B: 8.2x cached training
$PY build_cache_v5.py --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --repo-id local/quaddle_nav_base --dataset-root outputs/dataset_base/lerobot --out outputs/cache_emb_v5
$PY train_cached_v5.py --cache outputs/cache_emb_v5 \
  --resume outputs/smolvla_quaddle_v5/checkpoints/last \
  --repo-id local/quaddle_nav_base --dataset-root outputs/dataset_base/lerobot \
  --output_dir outputs/smolvla_v5_fast --steps 18000 --decay 18000 --batch 32 --compile

# Evaluation with Temporal Ensembling
MUJOCO_GL=egl $PY eval_ensemble_v5.py \
  --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --episodes 20 --seed 7000 --replan-steps 5 --ens-k 0.01 \
  --out outputs/rollout_l2_ensemble.gif
```

Continue to [Chapter 8: End-to-End VLA Ceilings & Task Decomposition](./vla-decomposition).
