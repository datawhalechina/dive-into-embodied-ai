---
title: 领域资源
description: 按主题整理具身智能经典与 2025–2026 前沿论文、数据集与基准、开源项目及仿真工具，连接原始来源与站内学习章节。
sidebar_position: 9
displayed_sidebar: introductionSidebar
---

# 领域资源

这里集中整理具身智能学习、复现与研发中最常用的论文、数据集与评测基准、开源框架和仿真工具。全部条目坚持两条原则：**只收录经站内章节或一手公开资料核对的链接与标识，不拼贴未经复现的榜单成功率数字**；同时把外部原始资源与站内理论解读、实战代码及评测模板双向打通。

## 按资源类型浏览 \{#by-type}

<div className="wide-table">

| 分类 | 覆盖范围（经典 → 2025–2026 前沿） | 代表入口 |
| :--- | :--- | :--- |
| [论文与研究](/docs/introduction/resources/papers) | 模仿学习、经典 VLA、2025–2026 开源/闭源 VLA 与人形基座、世界模型与视频/潜动作预训练、RUA 智能体协同、GPU 仿真与基准索引 | ACT、Diffusion Policy、RT-1/2、OpenVLA-OFT、SmolVLA、π₀–π₀.₇、GR00T N1、Cosmos、V-JEPA 2、OpenRUA、Fast-RUA |
| [具身数据集](/docs/introduction/resources/datasets) | 跨机器人真实操作数据、经典仿真套件，以及聚焦安全代价、鲁棒性、反记忆、长程移动与双臂强随机化的新一代评测基准 | Open X-Embodiment、DROID、BridgeData V2、AgiBot World、LIBERO、VLA-Arena、LIBERO-Plus/PRO、RoboCasa365、RoboTwin 2.0 |
| [开源项目](/docs/introduction/resources/open-source) | VLA 与模仿学习训练框架、RUA 智能体执行外壳工具箱，以及无单一垄断官方仓库的 `mcp_server_ros2` 开源生态横评 | LeRobot + `smolvla_base`、OpenVLA-OFT、`openpi`、Isaac-GR00T、Berkeley BART、OpenRUA、`uni-robot-agent`、`wise-vision/ros2_mcp` |
| [仿真与工具](/docs/introduction/resources/tools) | 刚体动力学引擎、GPU 并行多后端仿真框架、统一多物理求解器、标准 RL 接口与跨仿真/网页演练入口 | MuJoCo（含 `mujoco_menagerie` 与 MJWarp）、MuJoCo Playground、Newton、Isaac Lab、Genesis、Gymnasium、PyBullet |

</div>

## 按学习目标快速路由 \{#reading-routes}

不确定先点开哪一页时，可以按当前目标直接走下面五条路径：

<div className="wide-table">

| 学习目标 | 推荐先看外部资源 | 站内理论入口 | 站内实战与模板入口 |
| :--- | :--- | :--- | :--- |
| **新手入门** | [MuJoCo 与 Gymnasium](/docs/introduction/resources/tools) · [ACT / Diffusion Policy](/docs/introduction/resources/papers#imitation-learning) | [具身导论](/docs/introduction/intro) · [理论基础总览](/docs/foundations/intro) · [仿真工具概述](/docs/foundations/simulation/intro) | [项目实战总览](/docs/practices/intro) · [MuJoCo 机械臂抓取入门](/docs/practices/robot-arm/mujoco-arm-pick-place) · [ACT 双臂操作训练](/docs/practices/vla/act) |
| **VLA 进阶** | [经典 VLA](/docs/introduction/resources/papers#vla) · [2025–2026 VLA 与人形基座](/docs/introduction/resources/papers#vla-frontier) · [VLA 开源框架](/docs/introduction/resources/open-source#vla-frameworks) | [VLA 导读](/docs/foundations/vla/vla-intro) · [第 1 章全景](/docs/foundations/vla/vla_landscape) · [第 13 章端侧三频架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [第 14 章开源横评](/docs/foundations/vla/open-weights-vla-and-humanoid-models) | [π₀.₅ + RECAP 复现](/docs/practices/vla/recap) · [Quaddle SmolVLA 训练](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Unitree G1 全身进阶](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **世界模型与 GPU 仿真** | [世界模型与潜动作论文](/docs/introduction/resources/papers#world-models) · [物理引擎与 GPU 仿真](/docs/introduction/resources/tools#physics-and-gpu-sim) | [世界模型导览](/docs/foundations/world-model/intro) · [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) · [GPU 仿真与世界基础模型选型](/docs/foundations/simulation/gpu-simulators-and-world-models) | [DreamerV3 机械臂实验](/docs/foundations/world-model/dreamerv3-reacher) · [CarDreamer 路口实验](/docs/foundations/world-model/cardreamer-right-turn) · [Flamingo Isaac Lab 课程](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **RUA 智能体与 MCP 工具** | [RUA 论文索引](/docs/introduction/resources/papers#agentic-robotics) · [RUA 工具箱](/docs/introduction/resources/open-source#rua-and-agent-toolkits) · [ROS 2 MCP 生态](/docs/introduction/resources/open-source#ros2-mcp-ecosystem) | [RUA 导览](/docs/foundations/agentic-robotics/intro) · [第 2 章运行时与安全](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [第 4 章 ROS 2 MCP 桥接](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) | [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) · [Quaddle Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **评测审计与复现** | [真实机器人数据](/docs/introduction/resources/datasets#real-robot-data) · [新一代评测基准](/docs/introduction/resources/datasets#next-gen-benchmarks) | [第 4 章 Open X 数据缩放](/docs/foundations/vla/openx_data_scaling) · [第 16 章人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) | [具身数据飞轮与基准全景](/docs/practices/robot-arm/imitation-learning/placeholder) · [可复现评测报告 YAML 模板](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) |

</div>

## 把资源接到学习中 \{#connect-to-learning}

- **先建全局视角**：从 [具身导论](/docs/introduction/intro) 出发，明确本体、任务、技术栈与挑战边界。
- **把论文读成工程取舍**：进入 [理论基础](/docs/foundations/intro) 对应的专题章节（如 [VLA](/docs/foundations/vla/vla-intro)、[世界模型](/docs/foundations/world-model/intro)、[RUA](/docs/foundations/agentic-robotics/intro) 与 [仿真](/docs/foundations/simulation/intro)），结合公式、架构图与失效模式理解每条路线为什么这样设计。
- **在可复现闭环里验收**：到 [项目实战](/docs/practices/intro) 挑一个与算力匹配的项目落地；涉及模型对比、基准评测或论文复现时，优先沿用 [可复现与防数据泄露评测报告模板](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) 固定代码提交、随机种子、协议轨道与安全代价字段。
- **证据与许可习惯**：外部模型经常出现“代码仓库许可 ≠ 预训练权重许可”，且不同发行线（如 `GR00T N1` 论文基线与后续 `N1.7 + GEAR-SONIC`）差异显著；使用前务必回到各条目标注的一手来源核对版本与 `LICENSE`。

整理与来源核对：2026-12-29。
