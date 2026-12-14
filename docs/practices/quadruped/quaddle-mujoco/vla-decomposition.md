---
title: "8. 端到端 VLA 的天花板与任务分解（L3/L4 破局）"
sidebar_position: 9
displayed_sidebar: practicesQuaddleCourseSidebar
description: "通过 L3 避障与 L4 条件组合实验证明 450M 端到端 VLA 的架构上限，展示不改模型、不重训，仅靠反射层与确定性编排器将成功率从 10%/0% 提升至 80%/85%。"
---

# 8. 端到端 VLA 的天花板与任务分解（L3/L4 破局）

第 7 章用 10GB 显存把单步视觉导航做到了 **90%**，很容易让人产生一种错觉：“是不是只要把数据再多采几倍，就能用同一个端到端模型搞定避障、条件触发和多阶段巡航？”

本章用两组严格对齐的对照实验给出诚实答案：**不是数据不够，而是二值档位 450M 端到端 VLA 存在清晰的架构复杂度上限**。而一旦切换到**“任务分解 + 复用已验证技能”**，不改模型权重、不增一帧训练，L3 避障和 L4 条件组合就能双双达标——这也正是下一模块**具身 Harness** 登场的根本原因。

## 1. 端到端堆数据的失败证据 \{#end-to-end-ceiling}

我们在同一套 MuJoCo 环境上扩充了两个进阶考纲任务：
- **L3 避障导航**：走到目标颜色积木旁（`< 12 cm`），同时全程不能与任意非目标积木距离小于 `9 cm`；
- **L4 条件组合**：两类指令各占一半——（a）`"stop when you see green"`（看到绿块进入 `20 cm` 即停下）；（b）`"go to red then blue"`（严格按顺序先到红块再到蓝块）。

先后分别采集 **200 集** 与 **600 集（数据 ×3、训练步数 ×2、叠加后方过采样）** 做端到端微调，结果如下：

| 任务 | 200 集 + 6k 步（端到端） | 600 集 + 12k 步（端到端） | 验收目标 | 结论 |
| :--- | :---: | :---: | :---: | :--- |
| **L1 指令跟随** | **100%** | — | ≥ 90% | ✅ 端到端胜任 |
| **L2 视觉导航** | **90%**（18k + Ensembling） | — | ≥ 70% | ✅ 端到端胜任 |
| **L3 避障导航** | `3 / 20`（15%） | `2 / 20`（10%） | ≥ 50% | ❌ 堆 3 倍数据反略降 |
| **L4 条件组合** | `0 / 20`（0%） | `0 / 20`（0%） | 触发 + 顺序达标 | ❌ 端到端完全未学会阶段记忆与切换 |

**关键定论**：L3 需要在目标吸引与障碍排斥之间处理多模态局部绕行，L4 需要在无显式外部记忆的条件下维护多阶段状态机。对 450M 冻结骨干的反应式策略而言，强行端到端塞进一个权重里既浪费算力又不可验证。

## 2. 不改模型、不重训：任务分解原地破局 \{#decomposition}

把第 7 章已经达到 85–90% 稳定性的 L2 模型冻结为一个**可复用的原子技能**（`skill_nav(color)`），在它外围加上两层极简的确定性逻辑（所有输入与策略本身已读取的 `state[6:8]` 同源，不引入额外特权信息）：

```mermaid
flowchart LR
    CMD["自然语言复合指令<br/>例如：先去红块，再去蓝块"] --> ORCH["确定性编排器 (L4)<br/>拆解阶段序列 + 到达门控 + 每段 60s 预算"]
    ORCH -->|"重发原生指令 walk to the red/blue block"| SKILL["冻结 L2 SmolVLA 技能 (10 Hz)<br/>Temporal Ensembling (replan=5, k=0.01)"]
    SKILL --> REFLEX["非目标块反射层 (L3)<br/>障碍 < 15cm 且在前方 ±100° 时切转向绕行 0.8s"]
    REFLEX --> CPG["L1 50 Hz CPG 执行器"]
```

### L3 避障分解实测：**10% → 80%（16/20）**

当最近非目标积木进入机身 `15 cm` 内（碰撞判据 `9 cm`）且位于前方 `±100°` 扇区时，反射层接管执行 `0.8 s` 远离转向，随后清空 Temporal Ensembling 缓存并交还给 L2 导航技能。判据、随机数种子和场景布置与端到端基线逐字节一致：

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L3_decomposed_16of20.mp4').default} style={{width: '100%'}} />

### L4 条件组合分解实测：**0% → 85%（17/20）**

编排器将复合指令拆解为阶段计划，并在每段开始时向同一个 L2 技能重新下发它最熟悉的原生训练语句 `"walk to the {color} block"`：
- **“看到绿色就停”**：**10 / 10（100%）**；
- **“先红后蓝”**：红段 **10 / 10** 达成，阶段切换 **10 / 10** 零出错，蓝段 **7 / 10**（残余 3 次失败定性为贴块起步后弱侧大角转向仅 `~5°/s` 的底层运动学瓶颈）。

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L4_decomposed_17of20.mp4').default} style={{width: '100%'}} />

### 全考纲横向汇总（Apples-to-Apples）

| 考纲等级 | 纯端到端 SmolVLA | 分解架构（复用 L2 技能） | 净增益与核心原因 |
| :--- | :---: | :---: | :--- |
| **L1 指令跟随** | **100%** | — | 视觉-语言单步映射天然适合端到端 |
| **L2 视觉导航** | **90%**（18/20） | — | Temporal Ensembling 消除 chunk 冲突 |
| **L3 避障导航** | 10%（2/20） | **80%（16/20）** | 局部安全约束用反射层硬兜底远比学出来可靠 |
| **L4 条件组合** | 0%（0/20） | **85%（17/20）** | 阶段顺序与条件触发交给确定性状态机 |

## 3. 动手复现 L3 / L4 分解评测 \{#reproduce}

在 `codes/practices/quadruped/quaddle-mujoco/` 下运行（复用第 7 章得到的 L2 checkpoint，无需任何 L3/L4 额外权重）：

```bash
PY=../../vla/act/.venv/bin/python
CKPT=outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model

# 1. L3 避障分解评测（20 集，与端到端 eval_l3.py 共享 RNG 与判据）
MUJOCO_GL=egl $PY eval_l3_decomposed.py \
  --ckpt $CKPT --episodes 20 --seed 7000 \
  --reflex-r 0.15 --reflex-dwell 0.8 \
  --out outputs/rollout_l3_decomposed.gif

# 2. L4 条件组合分解评测（20 集，各 10 集看到绿停与先红后蓝）
MUJOCO_GL=egl $PY eval_l4_decomposed.py \
  --ckpt $CKPT --episodes 20 --seed 7000 \
  --max-s 60 --out outputs/rollout_l4_decomposed.gif
```

## 4. 从“临时编排脚本”升级到“具身 Harness” \{#bridge-to-harness}

回看上面两个分解脚本，你会发现一个自然演进的问题：如果真实运行时还叠加了**里程计突然漂移**、**相机卡死返回 11 秒前的旧画面**、**前方通道被障碍完全封堵**，或者**用户中途想改任务顺序**，光靠写死的 `if/else` 编排器够用吗？

这就引出了本课程最具工程区分度的 **模块 4：具身 Harness**。进入 [第 9 章：Harness 架构与五元分工](./robot-harness)，我们把编排、证据校验、故障恢复、安全护栏和可插拔 LLM 升级成一套标准运行时。
