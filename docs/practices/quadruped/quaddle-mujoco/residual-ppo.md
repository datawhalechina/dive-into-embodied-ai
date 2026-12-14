---
title: "4. 残差 PPO 入门：环境、奖励与零残差基线"
sidebar_position: 5
displayed_sidebar: practicesQuaddleCourseSidebar
description: "在 Petoi Quaddle 上实现 32 维观测残差 PPO：剖析 Gymnasium 接口、动作限幅、8 项分项奖励、PPO 更新机制以及与零残差基线的公平评估。"
---

# 4. 残差 PPO 入门：环境、奖励与零残差基线

前面三章的经典步态与 46 项技能库依赖参数搜索与人工设计的反馈规则：一旦地面摩擦、初始偏航或地形起伏变化，固定参数很快触及边界。本章进入系统栈的 **L2 强化学习增强层**，回答三个工程问题：
1. 为什么在 4 舵机欠驱动机器人上首选 **残差 PPO**，而不是从零学关节目标？
2. 怎样把同一个 MuJoCo 闭链模型规范封装成 Gymnasium 环境并设计可诊断的分项奖励？
3. 怎样避免“训练 reward 涨了，实际动作却退步”的评估陷阱？

## 从固定步态到残差强化学习 \{#why-residual}

网页端和第 1–2 章的默认动作来自 `gait.json` 与 `gait_controller.py`：先参数化周期轨迹，再用仿真搜索摆幅、偏置、相位和反馈增益。这个过程没有神经网络、经验缓冲区、优势估计或梯度更新，不能称为“强化学习策略”。

| 控制范式 | 优化的对象 | 运行时做什么 | 在 Quaddle 中的角色 |
| :--- | :--- | :--- | :--- |
| 步态参数搜索 | 摆幅、频率、相位与反馈增益 | 按时间与简单反馈生成关节目标 | 基准步态与浏览器默认技能库 |
| **残差强化学习（本章）** | 观测 → 小幅残差的神经网络 | 根据机身状态实时修正基准步态 | 零残差即等价于基线，可量化净增益 |
| 从零学习全部关节动作 | 整机关节目标或力矩策略 | 完全取代周期控制器 | 样本效率低、易学出蹬跳与滑行作弊 |

**选择残差 PPO 的最大工程好处是“零残差就是基线”**：策略只学习四个小幅修正量，哪怕初始权重输出全零，机器人依然能稳稳站立和直行；任何训练结果都必须显著跑赢同一环境下的零残差基线，才能宣称有效。

## 1. 环境接口、32 维观测与受限残差动作 \{#env-and-obs}

`rl_env.py` 中的 `QuaddleResidualEnv` 直接加载同一份 `models/scene.xml`，严格按 [Gymnasium 标准接口](https://gymnasium.farama.org/introduction/create_custom_env/) 组织：

- **物理步长**：`1 ms`（1 kHz）；**策略频率**：`100 Hz`（每个动作保持 10 个物理步）。
- **回合结构**：先用 2 秒建立静止接触，随后进行最长 20 秒策略交互；目标前进速度固定 `0.075 m/s`（沿模型初始 **−Y** 前向）。
- **终止语义**：机身触地、高度 `< 0.025 m` 或竖直轴余弦 `< 0.7` 属于 `terminated`（跌倒惩罚）；时间满 20 秒属于 `truncated`（允许 Critic 继续估计后续价值）。

观测向量共 **32 维**，固定顺序与量级缩放如下（训练时额外叠加 `VecNormalize`）：

| 观测分量 | 维数 | 缩放与物理含义 |
| :--- | :---: | :--- |
| 机身坐标系重力方向 | 3 | 判断俯仰与横滚倾斜，不含绝对位置 |
| 机身线速度 | 3 | 除以 `0.1 m/s` |
| 机身角速度 | 3 | 除以 `5 rad/s` |
| 四个主动关节位置 | 4 | 弧度（顺序：左前、右前、右后、左后） |
| 四个主动关节速度 | 4 | 除以 `10 rad/s` |
| 上一次归一化残差动作 | 4 | 提供历史动作，抑制高频抖动 |
| 基准步态相位的 `sin`、`cos` | 2 | 连续表达周期相位，避免 `2π → 0` 跳变 |
| 目标前进速度 | 1 | 除以 `0.1 m/s` |
| 当前基准关节目标 | 4 | 让网络明确知道它在修正什么 |
| 起步渐变进度 | 1 | 从 `0` 线性增至 `1` |
| 相对起点横向偏离 | 1 | 除以 `0.1 m` |
| 航向角的 `sin`、`cos` | 2 | 提供偏航方向误差 |

:::note[仿真真值与实机状态估计]

这 32 维是一组面向控制的部分观测（未包含全部被动连杆状态）。训练中读取的机身线速度与航向来自仿真真值，迁移到真机前需要外部定位或状态估计替代，不可假设免费获得。

:::

策略输出 $a_t \in [-1, 1]^4$，映射到四个主动舵机的位置目标：

$$
q_t^{\mathrm{desired}} = \operatorname{clip}\left(q_t^{\mathrm{reference}} + 0.12\,a_t,\,-1.2,\,1.2\right).
$$

单步残差上限 `0.12 rad`（约 `6.9°`），发送前继续受 `8 rad/s` 目标变化率限幅约束，执行器力矩上限维持 `±0.245 N·m`，网络无法修改浮动基座或被动膝关节。

## 2. 分项奖励设计：防作弊与可诊断 \{#rewards}

如果只奖励“前进距离”，策略很容易通过高频蹬跳、蹭地滑行或剧烈扭身骗取高分。每 `10 ms` 的单步奖励采用时间步长加权，确保改控制频率时不破坏量纲：

$$
r_t = \Delta t \sum_k r_{t,k} - 2\,\mathbf{1}_{\mathrm{fall}},\qquad \Delta t = 0.01.
$$

| 奖励项 | 公式定义 | 设计意图 |
| :--- | :--- | :--- |
| 速度跟踪 | $\exp\left(-\left(\frac{v_f - 0.075}{0.05}\right)^2\right)$ | 紧贴目标速度得高分，超速不额外加分 |
| 保持直立 | $0.3\,R_{zz}$ | 机身倾斜即扣分 |
| 横向控制 | $-0.1\left(\frac{v_x}{0.1}\right)^2 - 0.05\left(\frac{\Delta x}{0.1}\right)^2$ | 同时抑制侧移速度与累积横漂 |
| 竖直抖动 | $-0.05\left(\frac{v_z}{0.1}\right)^2$ | 压制弹跳 |
| 偏航速度 | $-0.02\left(\frac{\omega_z}{2}\right)^2$ | 抑制蛇形扭动 |
| 驱动力矩 | $-0.01\operatorname{mean}\left((\tau/0.245)^2\right)$ | 避免舵机长期顶满力矩 |
| 动作平滑 | $-0.02\operatorname{mean}\left((a_t - a_{t-1})^2\right)$ | 鼓励连续平滑修正 |
| 残差正则 | $-0.01\operatorname{mean}(a_t^2)$ | 无净收益时主动退回基准步态 |

每次 `step()` 都在 `info["reward_terms"]` 返回全部分项，排查异常时可直接定位是哪一项主导了梯度，而不会只对着一条总回报曲线猜原因。

## 3. PPO 更新与训练配置 \{#ppo}

Actor 与 Critic 各采用两层 64 单元 MLP。MuJoCo 负责黑盒推进物理状态（梯度不穿过物理引擎），Stable-Baselines3 按“采样轨迹 → GAE 估计优势 → 分批小幅裁剪更新”循环迭代：

$$
L^{\mathrm{clip}} = \mathbb{E}_t\left[\min\left(\rho_t \hat{A}_t,\;\operatorname{clip}(\rho_t, 1-\epsilon, 1+\epsilon)\hat{A}_t\right)\right].
$$

`train_ppo.py` 默认使用 4 个 CPU 并行环境（无需 GPU），每环境采 1,024 步（单轮 `4,096` transitions），`batch_size = 256`、`n_epochs = 10`、学习率 $3\times 10^{-4}$、$\gamma = 0.995$、$\lambda_{\mathrm{GAE}} = 0.95$、$\epsilon = 0.2$。

## 4. 动手复现：检查、短训冒烟与正式对照 \{#reproduce}

在 `codes/practices/quadruped/quaddle-mujoco/` 下创建独立的 `.venv-rl` 环境并运行：

```bash
uv venv --python 3.12 .venv-rl
uv pip sync --python .venv-rl/bin/python requirements-rl.lock

# 1. 验证 Gymnasium / SB3 接口、种子复现、超时语义与零残差基线
.venv-rl/bin/python check_rl.py

# 2. 2,048 步短训练冒烟：只证明训练—保存—重载链路可运行，不代表收敛
.venv-rl/bin/python train_ppo.py --smoke --steps 2048 --envs 2 \
  --output outputs/ppo-smoke
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-smoke --episodes 2

# 3. 正式训练与对照评估（名义环境 + 随机化初始偏航与摩擦）
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_ppo.py \
  --steps 1000000 --envs 4 --seed 0 --output outputs/ppo-seed0
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-seed0 --episodes 10
.venv-rl/bin/python evaluate_ppo.py --model outputs/ppo-seed0 --episodes 10 --randomize
```

训练输出目录包含 `policy.zip`（策略与价值权重）、`vecnormalize.pkl`（**部署和评估绝不能省略的观测统计量**）、`metadata.json`（环境校验值与超参）以及 `evaluation-nominal.json` / `evaluation-randomized.json`。

## 5. 怎样判断策略真的赢了基线 \{#eval-discipline}

- **必须在同一个 RL 环境内对比零残差基线**：RL 环境按 100 Hz 保持动作，与原生查看器逐物理步插值存在细微差别，跨环境直接比距离会引入口径误差。
- **关闭观测统计更新**：评估时冻结 `VecNormalize` 的均值和方差，防止测试过程悄悄漂移归一化分布。
- **多指标与未见扰动共同判定**：默认名义环境是确定性的，必须至少比较多个训练种子，再用 `--randomize`（初始偏航 ±0.03 rad、滑动摩擦 0.7–0.9）检验回报、前进距离、最小直立余弦、最大横漂与跌倒率。绝不能仅凭单次较高 reward 宣称“可上真机”。

:::warning[切勿混用不同观测维度的策略]

本教程仓库中存在多种不同任务的环境接口：本章入门直行环境为 **32 维**，下一章多指令环境为 **52 维**、爬台阶环境为 **44 维**，多地形课程实验为 **36 维 / 60 维**。恢复任何策略时，环境类、权重文件、`vecnormalize.pkl` 与动作缩放必须严格一一对应。

:::

## 6. 如果要把策略接回浏览器需要什么 \{#web-contract}

当前浏览器默认运行确定性参数技能库（`web/controller.mjs` 与 `web/skills.mjs`），未打包 PPO 权重。如果确认某个 PPO 策略在未见扰动下稳定跑赢基线，可导出确定性 Actor 权重连同观测均值/方差、残差缩放和模型 SHA-256，在浏览器 Worker 中按同样 100 Hz 读取观测并推理，先校验与 Python 端同状态下的单步动作误差为 `0`，再做长时闭环测试。

掌握了单任务 32 维残差 PPO 后，进入 [第 5 章：进阶 RL——多指令切换与 4mm 台阶攀爬](./advanced-ppo)，看残差 PPO 如何在更复杂任务上真正打赢参数步态。
