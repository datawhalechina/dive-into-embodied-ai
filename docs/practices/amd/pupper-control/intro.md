---
title: 玩转 Pupper 四足机器人
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "AMD 专区旗舰项目：围绕 Pupper 完成强化学习运动策略与视觉-语言-动作智能双主线实验，涵盖架构导览、已核实基线与 ROCm 排错。"
---

# 玩转 Pupper 四足机器人

这是 **AMD 专区的旗舰项目**。项目围绕同一台 Pupper 四足机器人，组织两条可以独立完成、也可以前后衔接的实验主线：先在 CPU 物理 + AMD GPU PPO 混合架构上训练稳定可用的运动策略，再经由受限的 Skill 接口把视觉感知与自然语言指令接入机器人的动作能力。

`AMD`　`Pupper`　`RL Locomotion`　`VLA`

## 双主线系统架构 \{#architecture}

下图串联前置教程 CS123、已实测的 **Pupper Locomotion 训练与评估主线**，以及作为接口规范组织的 **Pupper VLA 上层主线**：

```mermaid
flowchart TB
    subgraph BASE["前置底座 (CS123)"]
        M["pupper_v3.xml 与 PD / 正逆运动学"]
    end

    subgraph LOCO["主线 1: Pupper Locomotion (已实测)"]
        ENV["8 进程 CPU MuJoCo 3.7.0 (250 Hz / dt=4 ms)"]
        PPO["SB3 PPO MLP [256, 256] (R9700 ROCm cuda:0 / 50 Hz)"]
        CKPT["pupper_ppo.zip (48 维观测 -> 12 维 PD 残差)"]
        ENV -->|"obs / reward"| PPO
        PPO -->|"12 维残差动作"| ENV
        PPO --> CKPT
    end

    subgraph SKILL["技能抽象边界 (设计规范)"]
        API["observe / walk / turn / stop / get_state"]
    end

    subgraph VLA["主线 2: Pupper VLA (接口设计规范，暂无实测延迟)"]
        PER["RGB 相机感知与目标定位"]
        LLM["自然语言解析与任务规划"]
        ESTOP["异常超时 / 急停旁路 (stop)"]
        PER --> LLM
        LLM -->|"结构化技能调用"| API
        ESTOP -.->|"最高优先级抢占"| API
    end

    M --> ENV
    M --> PER
    CKPT -->|"封装为运动后端"| API
    API -->|"受限 (vx, vy, wz)"| ENV
```

> **证据边界**：**Locomotion 主线**包含 Radeon AI PRO R9700（2026-08-11）实测数据；**VLA 主线**目前为接口设计与实验路线规范，**暂无已实测的推理延迟**（ms）、FPS 或端到端任务成功率。

## 两个实验方向 \{#tracks}

| 方向 | 核心问题 | 主要产出 | 当前验证状态 |
| :--- | :--- | :--- | :--- |
| [Pupper Locomotion｜强化学习运动策略](./locomotion) | 如何让 Pupper 学会稳定地跟踪速度指令 | PPO 策略、训练曲线、速度跟踪与鲁棒性实验 | R9700 实测（`v3 precision` 综合分 `84.48`） |
| [Pupper VLA｜视觉-语言-动作智能](./vla) | 如何让 Pupper 根据视觉信息和语言指令自主执行任务 | 分层 VLA Pipeline、Skill 契约、端到端任务 Demo | 接口设计规范（暂无实测延迟数据） |

### Pupper Locomotion｜强化学习运动策略 \{#track-locomotion}

基于 MuJoCo `3.7.0`（CPU 8 进程并行，250 Hz 物理步）、Gymnasium 和 Stable-Baselines3 PPO（AMD ROCm `cuda:0`，50 Hz 控制步，两层 256 单元 MLP）组织完整实验，覆盖 48 维观测、12 维 PD 残差动作、12 项奖励以及固定 15 回合速度跟踪基准。

[进入 Pupper Locomotion](./locomotion)

### Pupper VLA｜视觉-语言-动作智能 \{#track-vla}

把视觉感知、自然语言理解和受约束的运动技能连接起来，以“找到红色的球并走过去”为代表性 Demo，重点定义技能输入/输出/超时与降级契约，以及分层故障隔离方法。

[进入 Pupper VLA](./vla)

## 已核实 Locomotion 基线与边界 \{#verified-baselines}

以下定量基线严格追溯至 [Pupper Locomotion](./locomotion) 与 `codes/practices/amd/cs123/6.rl_pupper/TRAINING_REPORT.md`（Radeon AI PRO R9700 `gfx1201` 32 GiB，ROCm/HIP `7.0.51831`，PyTorch `2.10.0+rocm7.0`，MuJoCo `3.7.0` CPU，2026-08-11 实测）：

| 版本 / 阶段 | 环境步数与耗时 | 固定 15 回合综合分 | 存活 / 完成率 | 误差与姿态摘要 | 定位与已知局限 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **`v1` 冒烟基线** | `300 万` 步 | `58.97` | `83.4%` | 探索度偏高，未作精评 | 仅用于管线联通性诊断 |
| **`v2 stable`** | `2000 万` 步（约 `53 分 32 秒`） | `81.09` | `100% / 100%` | 全场景线速度 RMSE `0.101 m/s`（平移 `0.139 m/s`，偏航 `0.130 rad/s`，平均倾角 `2.47°`） | 稳定 PPO 配置基线 |
| **`v3 precision`** | 自 `v2` 追加 `1000 万` 步（约 `24 分 08 秒`；两阶段合计约 `77 分 40 秒`） | **`84.48`**（`500 万` 追加步时 `82.28`） | **`100% / 100%`**（15/15） | 全场景线速度 RMSE **`0.062 m/s`**（平移 **`0.080 m/s`**，偏航 `0.151 rad/s`，平均倾角 `3.45°`） | 当前最优；`outputs/` 不入库，需复现或另取权重 |

**速度跟踪与部署边界**（复现与接入 VLA 前必须知悉）：

| 场景 / 维度 | 实测表现 | 工程约束 |
| :--- | :--- | :--- |
| **中高速前进**（`vx = 0.4 / 0.5 / 0.6 m/s`） | `vx=0.5` 均值 **`0.507 m/s`**；`0.4 / 0.6` 稳定跟踪 | 可作为 `walk` 技能的可靠前向工作区间 |
| **低速死区**（`vx = 0.2 m/s`） | **仍倾向原地站立** | 上层技能不可假定 `0.1–0.2 m/s` 能线性响应，后续须改进低速采样密度或启动奖励 |
| **后退 / 侧移 / 偏航** | `vx=-0.3 → -0.336`，`vy=0.3 → 0.350`，`wz=0.8 → 0.736 rad/s` | 后退与侧移略有超调，偏航略有欠跟踪 |
| **综合分数与 Sim2Real** | 综合分数为项目内部 checkpoint 排序指标 | **无 Domain Randomization、无足端接触力与历史帧**，仅限确定性平地仿真，严禁直接上真机 |
| **VLA 端到端链路** | 暂无实测延迟、FPS 或成功率 | 请在目标硬件实测后回填 [端侧三频架构：待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) |

## 常见故障排查（ROCm / HIP / 权限 / EGL） \{#troubleshooting}

| 症状 / 误判 | 根因 | 排查与修复 |
| :--- | :--- | :--- |
| **`torch.version.hip` 为 `None`** | 装成了 CPU 或 CUDA 版 PyTorch | 核对工作目录 `codes/practices/amd/cs123`、`pyproject.toml` 与 `pytorch-rocm` 源，重跑 `uv sync --frozen` |
| **`torch.cuda.is_available()` 为 `False`** | 系统驱动、设备节点或用户组缺失 | 依次查 `ls -l /dev/kfd /dev/dri/renderD*`、`rocminfo` 与 `groups`（须含 `render`、`video`），勿用 `sudo` 掩盖权限 |
| **日志打印 `cuda:0` 以为装错 CUDA** | PyTorch ROCm 有意复用 `torch.cuda` API | 同时检查 `torch.version.hip` 非空与 `torch.version.cuda` 为 `None`；勿写 `torch.device("rocm")` |
| **多 GPU 或带核显主机选错卡** | 物理索引与可见索引混淆 | 启动前加 `HIP_VISIBLE_DEVICES=0` 并用 `torch.cuda.get_device_name(0)` 复查 |
| **GPU 利用率较低** | MuJoCo 采样在 CPU，策略仅为 `[256, 256]` 小 MLP | 正常现象；以总环境步 FPS 与 `require_rocm_device()` 检查为准，勿盲目改大网络 |
| **静默回退 CPU 慢跑数小时** | 配置脚本误用 `device="auto"` | 保留 `train.py` / `evaluate.py` 的 `require_rocm_device()` 显式探针，报错即停 |
| **无头服务器渲染 GIF 失败** | 缺少显示服务，EGL 图形栈独立于 HIP 计算栈 | 设置 `MUJOCO_GL=egl`；若仍报错，单独检查系统 Mesa / AMDGPU 图形库 |

## 内容边界与前置教程 \{#prerequisites}

本项目聚焦 AMD 平台上的训练、推理与完整实验，不重复讲解 **PD 控制、正逆运动学、Pupper 建模与搭建**。如果还没有完成这些基础内容，请先学习 [《从零到一搭建四足机器人》](/docs/practices/quadruped/cs123/intro) 与 [策略训练基础](/docs/practices/quadruped/cs123/rl-gait)。后续实验直接复用该教程中的 Pupper 仿真模型、底层控制接口、视觉感知和语言控制能力。

## 推荐学习顺序 \{#learning-order}

1. 完成前置基础教程，确认 Pupper 模型与底层控制能够正常运行；
2. 进入 [Pupper Locomotion](./locomotion)，复现 HIP 自检、`v2 stable` / `v3 precision` 训练与固定 15 回合基准；
3. 进入 [Pupper VLA](./vla)，围绕受限 Skill 契约将感知与语言理解连接到运动技能；
4. 在 AMD 平台上记录训练、推理与异常降级的完整实验数据（VLA 延迟按 [待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) 规范采集）。

两个方向也可以独立学习。如果已经有可用的运动策略或技能接口，可以直接从 VLA 方向开始。

## 项目交付与跨模块互链 \{#deliverables}

完成项目后，应至少保留以下结果：

- 一份可复现的 AMD 平台实验环境与运行记录（含 `training_config.json` 与 `rocm-smi` / HIP 自检）；
- 一条能够跟踪速度指令的 Pupper 运动策略与固定 15 回合 `benchmark_final.json`；
- 一套带参数边界、超时与降级动作的 Skill 接口规范；
- 一个融合视觉、语言与动作的完整 Demo 与典型失败案例记录；
- 训练曲线、评估指标、演示动图与关键技术决策说明。

**延伸阅读**：[AMD 专区总览](/docs/practices/amd/intro) · [Go2 MJX 运控总览](/docs/practices/amd/unitree-rl-mjx) · [控制器导览](/docs/foundations/controllers/intro) · [PPO 算法基础](/docs/foundations/rl-for-robotics/ppo) · [VLA 系列导读](/docs/foundations/vla/vla-intro) · [RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [四足 Sim2Sim 验证路线图](/docs/practices/quadruped/sim2sim/placeholder)
