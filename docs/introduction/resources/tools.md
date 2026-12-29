---
title: 仿真与工具
description: 汇总具身智能物理引擎与 GPU 并行仿真平台（MuJoCo、MuJoCo Playground、Newton、Isaac Lab、Genesis、PyBullet）及 RL 环境接口（Gymnasium），连接官方文档与站内实战。
sidebar_position: 13
displayed_sidebar: introductionSidebar
---

# 仿真与工具

按底层计算范式与工程定位检索主流仿真引擎、标准接口及站内实战入口。架构层面的求解器数学机制、硬件/操作系统矩阵与合成数据管线深度对照，请配合阅读 [仿真第 6 章：物理世界基础模型与现代仿真引擎选型指南](/docs/foundations/simulation/gpu-simulators-and-world-models)。

## 物理引擎与 GPU 并行仿真 \{#physics-and-gpu-sim}

<div className="wide-table">

| 工具 / 生态 | 定位与核心特点 | 官方入口 | 站内学习与实战 |
| :--- | :--- | :--- | :--- |
| **MuJoCo**（含 `mujoco_menagerie` 与 `MuJoCo Warp`） | 广义坐标动力学 + 平滑凸优化接触底座；官方维护标准机器人模型库 `mujoco_menagerie`；与 NVIDIA 联合推进 Warp 原生 GPU 版本 `MuJoCo Warp`（`MJWarp`） | [官网](https://mujoco.org/) · [`google-deepmind/mujoco`](https://github.com/google-deepmind/mujoco) · [`mujoco_menagerie`](https://github.com/google-deepmind/mujoco_menagerie) · [`mujoco_warp`](https://github.com/google-deepmind/mujoco_warp) | [3. MuJoCo 快速上手](/docs/foundations/simulation/mujoco) · [3.1 MJCF 元素一览](/docs/foundations/simulation/mjcf-element) · [机械臂抓放入门项目](/docs/practices/robot-arm/mujoco-arm-pick-place) · [Quaddle 专栏总览](/docs/practices/quadruped/quaddle-mujoco) |
| **MuJoCo Playground** | 构建在 MuJoCo 加速后端（MJX / 加速路径）之上的开箱即用并行 RL 环境集合，覆盖四足、人形、机械臂与灵巧手任务并打通 Sim2Real | [arXiv:2502.08844](https://arxiv.org/abs/2502.08844) · [项目主页](https://playground.mujoco.org) · [`google-deepmind/mujoco_playground`](https://github.com/google-deepmind/mujoco_playground) | [6. 现代仿真引擎选型 §2.1](/docs/foundations/simulation/gpu-simulators-and-world-models#mujoco-ecosystem) |
| **Newton** | 基于 NVIDIA Warp 的 Apache-2.0 开源多求解器物理引擎（Linux Foundation 协同推进），统一 `Model / State / SolverBase` API 封装 `MJWarp`、Kamino 与柔体/颗粒求解器 | [`newton-physics/newton`](https://github.com/newton-physics/newton) · [官方文档](https://newton-physics.github.io/newton/) | [6. 现代仿真引擎选型 §2.2](/docs/foundations/simulation/gpu-simulators-and-world-models#isaac-lab) |
| **Isaac Lab** | 模块化 GPU 并行机器人学习框架；物理后端可插拔支持 `PhysX 5`（完整 `Isaac Sim` RTX 光追与 USD 工作流）、独立库 `OvPhysX` 与 `Newton` | [arXiv:2511.04831](https://arxiv.org/abs/2511.04831) · [官方文档](https://isaac-sim.github.io/IsaacLab/main/index.html) · [`isaac-sim/IsaacLab`](https://github.com/isaac-sim/IsaacLab) | [2. Isaac Sim 快速上手](/docs/foundations/simulation/isaac_sim) · [两轮足 Flamingo 实战课程](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Genesis** | Apache-2.0 统一多物理仿真平台；在共享 Python 场景状态内耦合刚体、`MPM`、`FEM`、`SPH`、`PBD/XPBD` 与流体求解器，底层依托 Quadrants 跨平台编译器 | [`Genesis-Embodied-AI/genesis-world`](https://github.com/Genesis-Embodied-AI/genesis-world) | [6. 现代仿真引擎选型 §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **PyBullet** | Bullet Physics SDK 的轻量 Python 接口，依赖简单、脚本友好，适合教学原型与无头 `DIRECT` 快速校验 | [`bulletphysics/bullet3`](https://github.com/bulletphysics/bullet3) · [快速入门指南](https://github.com/bulletphysics/bullet3/blob/master/docs/pybullet_quickstart_guide/PyBulletQuickstartGuide.md.html) | [5. PyBullet 快速上手](/docs/foundations/simulation/pybullet) |

</div>

:::note 两个常见生态误区
1. **`NVIDIA Cosmos` 不是刚体物理引擎**：Cosmos（[arXiv:2501.03575](https://arxiv.org/abs/2501.03575)）是生成式物理世界基础模型平台（Predict / Transfer / Reason），用于视觉域增广、视频推演与物理常识筛选，不能求解摩擦锥与关节力矩；详见 [论文与研究 · 世界模型](./papers#world-models) 与 [仿真第 6 章 §2.4](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos)。
2. **`Madrona-MJX` 已弃用**：早期教程常推荐用它给 MJX 接批渲染，现官方已标记停止积极维护；新建视觉 RL 项目应关注 `MuJoCo Warp` 内置渲染路径。
:::

## RL 环境接口与站内演练底座 \{#rl-and-eval-interfaces}

<div className="wide-table">

| 工具 / 沙盒 | 主要用途 | 官方 / 仓库入口 | 站内学习 |
| :--- | :--- | :--- | :--- |
| **Gymnasium** | 强化学习环境标准 API 接口层（统一 `reset` / `step` / 空间定义，可对接经典控制与 MuJoCo 等多种后端） | [官方文档](https://gymnasium.farama.org/) | [4. Gymnasium 快速上手](/docs/foundations/simulation/gymnasium) |
| **Quaddle MuJoCo 专栏栈** | 桌面四足全链路教学实验：MJCF 建模、控制器技能、SmolVLA 缓存微调、Harness 故障注入与 OpenCat 桥接 | 本教程配套开源工程 | [Quaddle 总览](/docs/practices/quadruped/quaddle-mujoco) · [SmolVLA 微调](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Robot Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **Unitree G1 Sim2Sim 与 Web** | 人形 ONNX 无状态隐状态跨仿真验证与浏览器端运行时演练 | 本教程配套开源工程 | [Sim2Sim 与 Web 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [GR00T 全身控制进阶](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **RUA 机械臂 MCP 沙盒** | 纯 Python 3 标准库（零 GPU / 零 ROS 2 / 零 MuJoCo）的 20 Hz 运动学与安全围栏协议验证沙盒 | 本教程配套开源工程 | [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) |

</div>

操作任务与安全/鲁棒评测套件（LIBERO、VLA-Arena、LIBERO-Plus / LIBERO-PRO、RoboCasa365、RoboTwin 2.0）统一汇总在 [具身数据集 · 新一代评测基准](./datasets#next-gen-benchmarks)。

## 选型快速指引 \{#selection-guide}

| 你的约束与目标 | 建议优先评估 | 下一步入口 |
| :--- | :--- | :--- |
| **无独显 / macOS / 入门学习接触动力学与控制** | CPU MuJoCo（+ `mujoco_menagerie`）或 PyBullet，搭配 Gymnasium 接口 | [仿真工具概述](/docs/foundations/simulation/intro) · [MuJoCo 机械臂抓取入门](/docs/practices/robot-arm/mujoco-arm-pick-place) |
| **大规模并行腿足 / 灵巧手 RL 且看重跨硬件后端** | MuJoCo Playground（MJX / `MuJoCo Warp` 路线，留意 CUDA/ROCm 硬件差异） | [第 6 章选型决策矩阵](/docs/foundations/simulation/gpu-simulators-and-world-models#decision-matrix-and-flowchart) |
| **RTX 多模态传感器、工业 USD 资产或 Newton 多求解器** | Isaac Lab（含 `PhysX 5` / `OvPhysX` / `Newton` 多后端） | [Flamingo Isaac Lab 实战课程](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **刚体 + 柔体 / 颗粒 / 流体耦合科研原型** | Genesis（`genesis-world`，Apache-2.0；先用最小场景核验接触稳定性） | [第 6 章 §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **零 GPU 先校验 Agent 工具契约与安全门禁** | 纯 Python `rua-mcp-sandbox` 或 `Quaddle Harness` | [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) · [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |

模型训练框架另见 [开源项目](./open-source)，原论文与世界模型索引见 [论文与研究](./papers)。

整理与来源核对：2026-12-29。
