---
title: "7. SmolVLA 微调、8.2× 加速与 Temporal Ensembling 破局"
sidebar_position: 8
displayed_sidebar: practicesQuaddleCourseSidebar
description: "在 10GB 显存预算下微调 SmolVLA 450M，掌握冻结骨干特征缓存（8.2x 提速）与评估期 ACT 式 Temporal Ensembling，将 Quaddle L2 语言视觉导航从 30% 提升至 90%。"
---

# 7. SmolVLA 微调、8.2× 加速与 Temporal Ensembling 破局

数据采好了，模型也开始训了，但很快你会遇到具身模仿学习里最经典的现实：**训练 loss 一路下降，真放进 MuJoCo 闭环一跑却疯狂原地打转，20 个场景只成功 2 个**。

本章完整呈现如何在 **10GB 显存预算**下把 SmolVLA 450M 训出来、训快 8.2 倍，以及如何诊断并一举打破 OOD 自旋死锁——最终拿下 **L1 指令跟随 100%** 与 **L2 语言视觉导航 90%（18/20）**。

## 最终效果预览（L2 导航 90% 真实闭环录像） \{#demos}

以下为 `quaddle-mujoco` 统一环境上的真实策略闭环评估录像（960×720、25 fps、1× 真实速度、逐集标注自然语言指令）：

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L2_nav_ensemble_16of20.mp4').default} style={{width: '100%'}} />

快速浏览版 GIF（同一策略，50 fps 渲染 + 3× 播放压缩，物理轨迹不变）：

![L2 导航快速浏览版：SmolVLA 18k + Temporal Ensembling 闭环 rollout](@site/docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif)

低层步态对照（**非 VLA，无神经网络策略**——原始 CPG 开环前行，`kp = 0.15`、均速 `69.8 mm/s`、弹跳 `0.86 mm`，证明底层物理与步态稳定顺畅）：

![原始 CPG 步态开环前进——低层运控对照，非 VLA](@site/docs/practices/vla/quaddle/figs/quaddle_gait_orig_smooth.gif)

## 1. 10GB 显存微调配方：冻结骨干 + 只训动作专家 \{#finetune-recipe}

SmolVLA 450M（`lerobot/smolvla_base`）由 **SmolVLM2 视觉-语言骨干（~350M）** 和 **Flow Matching 动作专家（~100M，实测 99.88M 可训）** 组成。

- **冻结策略**：完整冻结 SigLIP 视觉编码器与 VLM 语言骨干，只微调投影层与动作专家——既大幅压缩梯度与优化器状态显存，又避免小数据集（~400 条）破坏预训练视觉颜色语义。
- **关键超参细节**：
  - 常规直训（`lerobot-train`）在 10GB 显存上从 `batch_size = 4` 起步（约占 5 GB 显存）；
  - **短训必须同步缩放 `--policy.scheduler_decay_steps`** 使其等于总 `--steps`，否则学习率几乎不衰减、策略难以收敛；
  - `lerobot 0.6.1` 下 `bf16` AMP 存在 `GradScaler` 兼容限制，标准 `lerobot-train` 建议使用 `--policy.use_amp=false`；缓存加速管线则在无 GradScaler 的纯 `bf16` 路径下稳定运行。

## 2. 8.2× 无损训练加速：视觉特征缓存 + 梯度分裂 \{#fast-train}

在单卡 `batch = 32` 的常规微调中，超过 **52%** 的单步耗时（约 `266 ms / 509 ms`）都花在反复用冻结的 SigLIP 视觉编码器重新编码同一批视频帧。

既然视觉编码器完全冻结，我们把训练拆成两步（`build_cache_v5.py` + `cached_smolvla.py` + `train_cached_v5.py`）：
1. **一次性离线缓存图像嵌入**：把每帧 3 路相机的 SigLIP + connector 输出存为 `uint16`（bf16 视图）memmap；
2. **梯度分裂前向 + Flash SDPA + `torch.compile`**：反向传播只穿过 51 个可训练 token（1 个状态 + 50 个动作块），彻底跳过冻结前缀梯度图。

| 指标 | 标准 `lerobot-train`（batch 32） | 8.2× 缓存加速管线 | 变化 |
| :--- | :---: | :---: | :--- |
| 单步耗时 | `509 ms/step` | **`62.5 ms/step`** | **8.2× 提速**（30k 续训压到 ~13 min） |
| 显存峰值 | `11.4 GB` | **`3.4 GB`** | 省 70% 显存，10GB 卡轻松拉满 batch 32 |
| 数值等价性 | 基线 | 梯度余弦相似度 **`0.996+`** | 与原版检查点格式 100% 互通 |

> 为什么不再继续用“前缀 K/V 缓存”或 “CUDA graphs”加速？团队实测两者分别遭遇 I/O 带宽反噬与计算 bound 数值漂移——8.2× 已是无损提速天花板，完整性能剖析见[附录 B](./vla-lab-notes)。

## 3. 核心诊断：为什么离线 Loss 降了，闭环却越训越差？ \{#ood-diagnosis}

在 352 条数据（252 常规 + 100 恢复）上做单变量训练步数对照，得到一条极其反直觉的曲线：

| Checkpoint | 训练步数（Epochs） | 训练 Loss | 20 集闭环成功率 | 现象诊断 |
| :--- | :---: | :---: | :---: | :--- |
| `v5` | 6k（1.4 ep） | 较高 | `2 / 20`（10%） | 欠拟合，未建立稳定颜色-转向映射 |
| `v5.1-ext` | **18k（4.2 ep）** | `0.073` | **`6 / 20`（30%）** | 行为质变，但转向中仍常触发自旋锁 |
| `v5.1-30k-fast` | 30k（7.0 ep） | `0.054` | `5 / 20`（25%） | 闭环指标平台回落 |
| `v5.1-43k-fast` | 43k（10.0 ep） | 更低 | `2 / 20`（10%） | **典型过拟合：离线 Loss 降、在线闭环崩** |

经五轮排障（逐一排除数据不均衡、Flow Matching 积分步数、量化器偏移、DAgger 闭环重训和单通道 1D 动作重训，详见证据链[附录 B](./vla-lab-notes)），真正根因定位为 **动作块边界上的 OOD 自旋累积误差（Compounding Error）**：每次等整段动作队列耗尽才重新规划时，相邻两个 chunk 的预测方向发生跳变，机器人落入训练分布稀疏的连续原地自旋态并永久锁死。

## 4. 破局关键：评估期 ACT 式 Temporal Ensembling \{#temporal-ensembling}

**不改权重、不重新训练**，只需在推理评估端引入 ACT 风格的 **Temporal Ensembling（时间集成）**：
- 每隔 `replan_steps = 5` 帧（0.5 s）重新预测一次未来 50 步动作块；
- 对覆盖当前时刻 $t$ 的所有历史重叠动作块，按时间新鲜度做指数加权平均：

$$
\hat{a}_t = \frac{\sum_{i} w_i \, a_{t \mid t_i}}{\sum_i w_i},\qquad w_i = \exp\bigl(-k\,(t - t_i)\bigr),\quad k = 0.01.
$$

平滑重叠预测瞬间消除了 chunk 边界的反向抖动，自旋死锁被彻底打破：

| 评测配置 | seed 7000 三场景 | 20 集扩展成功率 | 说明 |
| :--- | :---: | :---: | :--- |
| `18k` 固定队列重规划 | `1 / 3` | `6 / 20`（30%） | 后方目标常陷入原地自旋 |
| **`18k` + Temporal Ensembling（无需重训）** | **`3 / 3`** | **`17 / 20`（85%）** | 三次独立评测 17/17/16（±1 集 GPU 非确定性） |
| **`18k` + `seq-depart` 补丁微调 + Ensembling** | **`3 / 3`** | **`18 / 20`（90%）** | 当前 L2 导航最佳；L1 指令跟随达 **100%** |

## 5. 动手复现：缓存、微调与闭环评估 \{#reproduce}

在 `codes/practices/quadruped/quaddle-mujoco/` 下执行（先确保已完成第 6 章数据采集且 `lerobot/smolvla_base` 已缓存）：

```bash
PY=../../vla/act/.venv/bin/python

# 路线 A：标准 lerobot-train（10GB 显存单卡直接起步）
MUJOCO_GL=egl ../../vla/act/.venv/bin/lerobot-train \
  --policy.path=lerobot/smolvla_base \
  --dataset.repo_id=local/quaddle_nav_base --dataset.revision=v3.0 \
  --dataset.root=outputs/dataset_base/lerobot \
  --batch_size=4 --steps=18000 --save_freq=6000 \
  --policy.device=cuda --policy.use_amp=false --policy.push_to_hub=false \
  --policy.scheduler_decay_steps=18000 \
  --output_dir=outputs/smolvla_quaddle_v5

# 路线 B：8.2x 缓存加速训练（先建 SigLIP 特征缓存，再快速微调/续训）
$PY build_cache_v5.py \
  --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --repo-id local/quaddle_nav_base \
  --dataset-root outputs/dataset_base/lerobot \
  --out outputs/cache_emb_v5

$PY train_cached_v5.py \
  --cache outputs/cache_emb_v5 \
  --resume outputs/smolvla_quaddle_v5/checkpoints/last \
  --repo-id local/quaddle_nav_base \
  --dataset-root outputs/dataset_base/lerobot \
  --output_dir outputs/smolvla_v5_fast \
  --steps 18000 --decay 18000 --batch 32 --compile

# 评估期开启 Temporal Ensembling（无需重训，自动按需构建场景 XML）
MUJOCO_GL=egl $PY eval_ensemble_v5.py \
  --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --episodes 20 --seed 7000 --replan-steps 5 --ens-k 0.01 \
  --out outputs/rollout_l2_ensemble.gif
```

**成功信号**：终端逐集输出到达结果与耗时，20 集统计达到 80–90% 区间，并在 `outputs/` 生成可回放的 GIF（加 `--mp4-out outputs/l2.mp4` 可直出 960×720 H.264 高清视频）。

L1（100%）和 L2（90%）已经拿下，但如果把任务升级为**带障碍物绕行（L3）**和**多步条件组合（L4）**，继续靠端到端堆数据还管用吗？进入 [第 8 章：端到端 VLA 天花板与任务分解](./vla-decomposition)。
