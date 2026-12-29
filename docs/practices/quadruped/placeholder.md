---
title: "四足系列"
description: "四足机器人项目总览：从零到一搭建四足机器人（CS123 仿真版）、Petoi Quaddle 四足步行仿真与 Quaddle VLA 导航训练。"
sidebar_position: 1
displayed_sidebar: practicesQuadrupedSidebar
---

# 四足系列

围绕四足机器人的建模、控制、强化学习与多模态决策，提供从**单关节 PD 控制**到**整机步态、PPO 策略训练、网页实时仿真与语言视觉闭环**的完整实战项目。

## 🗂️ 项目总览 \{#projects}

| 分类 | 项目 | 简介 |
| :--- | :--- | :--- |
| 分章主线 | [从零到一搭建四足机器人](./cs123/intro) | 沿着 8 章主线，从 MuJoCo 执行器、正逆运动学、Pupper 建模走到开环步态、PPO 训练、LLM 控制与视觉追球 |
| 无 GPU 过渡练习 | [CPU 步态搜索与执行器扰动压测](./servo-gait-cmaes/) | 衔接 CS123 第 5–6 章与 Quaddle 附录 C：在 Pupper v3 上用纯 NumPy CMA-ES 搜索 31 维正弦步态，并做扭矩-转速衰减、延迟、背隙、电池压降与 100 组综合扰动对比（含失败样本） |
| 跨平台运控与 Sim2Sim | [Unitree Go2 运控｜MJX（ROCm / CUDA）](/docs/practices/amd/unitree-rl-mjx) | 基于 MuJoCo MJX / JAX 在 AMD 与 NVIDIA 单卡（8 GB 显存）上训练 Go2 速度策略，导出 ONNX 直通官方 C++ 仿真部署栈（也可在 [在线仿真](/simulation) 零配置试玩） |
| 旗舰全栈专栏 | [Petoi Quaddle 从零到一：控制 · VLA · Harness](./quaddle-mujoco/) | 12 章 + 3 篇附录贯通五层系统栈：浏览器 WASM 46 项技能、残差 PPO 爬阶（9/9）、10GB 显存 SmolVLA（L2 90% / L3 80% / L4 85%）、具身 Harness 故障注入与 OpenCat 桥接 |
| 家庭空间智能 | [petoi at family](/docs/practices/quadruped/petoi-at-family) | 70 秒视频、建图与抱走重定位 · [Scout 真机验证计划](/docs/practices/quadruped/petoi-at-family/scout) |
| 跨仿真验证 | [Sim2Sim 验证指南](./sim2sim/placeholder) | 跨物理引擎策略迁移对齐、五大高频失败排查清单与 Go2 / Flamingo 实战入口 |
| 真机部署 | [Sim2Real 工程部署指南](./sim2real-guide/placeholder) | 从仿真策略到真实四足硬件的系统辨识、域随机化、安全保护与逐级上线流程 |

## 🎬 典型演示 \{#demos}

| [![CS123 四足步态对比](./cs123/figs/lab5_forward_gait_comparison.gif)](./cs123/intro)<br/>**[从零到一搭建四足机器人](./cs123/intro)**<br/>CS123 仿真版 · Walk / Pace / Bound / Gallop 步态对比 | [![PPO 强化学习步态策略对比](./cs123/figs/lab6_rl_comparison.gif)](./cs123/rl-gait)<br/>**[PPO 步态策略训练](./cs123/rl-gait)**<br/>MuJoCo + Stable-Baselines3 · 闭环平衡与速度跟踪 |
| :---: | :---: |

### 从零到一搭建四足机器人 · 分章典型 GIF \{#cs123-gifs}

| [![单关节 HFE 跟踪正弦轨迹](./cs123/figs/lab1_hfe_sine.gif)](./cs123/pid-control)<br/>**[1. 执行器与 PD 控制](./cs123/pid-control)**<br/>单关节位置闭环与 0.3 Hz 正弦跟踪 | [![Pupper 单腿 FK 关节扫频](./cs123/figs/lab2_leg_teleop.gif)](./cs123/forward-kinematics)<br/>**[2. 正运动学](./cs123/forward-kinematics)**<br/>单腿三自由度齐次变换与关节扫频 | [![Pupper 单腿 Raibert 悬空踏步](./cs123/figs/lab3_leg_stepping.gif)](./cs123/inverse-kinematics)<br/>**[3. 逆运动学](./cs123/inverse-kinematics)**<br/>末端轨迹反解与 Raibert 悬空踏步 |
| :---: | :---: | :---: |
| [![Pupper 自由落地并保持站姿](./cs123/figs/pupper-stand.gif)](./cs123/quadruped-mjcf)<br/>**[4. 搭建四足机器人](./cs123/quadruped-mjcf)**<br/>Pupper v3 MJCF 建模、浮动基座与落地站稳 | [![LLM 多步语言指令控制](./cs123/figs/lab7_llm_sequence.gif)](./cs123/llm-control)<br/>**[7. 语言控制](./cs123/llm-control)**<br/>LLM Function Calling 拆解多步动作序列 | [![HSV 视觉检测与闭环追球](./cs123/figs/lab8_ball_chase.gif)](./cs123/perception)<br/>**[8. 视觉感知](./cs123/perception)**<br/>机载相机目标检测 + RL 步态闭环追球 |

### Petoi Quaddle 从零到一 · 场景与闭环预览 \{#quaddle-demos}

| [![Quaddle 长距离步行与无限棋盘地面](./quaddle-mujoco/figs/ground-long-walk.webp)](./quaddle-mujoco/)<br/>**[0–2. 闭链建模与 46 项技能库](./quaddle-mujoco/)**<br/>浏览器内实时运行 MuJoCo WASM，试玩 46 项手柄技能 | [![Quaddle 平地停走与转向实验](./quaddle-mujoco/figs/experiments/interaction.webp)](./quaddle-mujoco/experiments)<br/>**[3–5. 多地形评测与残差 PPO](./quaddle-mujoco/experiments)**<br/>上下坡、台阶与坑洼诊断，4mm×3 台阶残差 PPO（9/9） |
| :---: | :---: |

### Petoi Quaddle VLA 与 Harness · 效果预览 \{#quaddle-vla-demos}

| [![L2 语言导航丝滑版](../vla/quaddle/figs/quaddle_L2_nav_silky50.gif)](./quaddle-mujoco/vla-training)<br/>**[6–8. 10GB 显存 SmolVLA 与任务分解](./quaddle-mujoco/vla-training)**<br/>Temporal Ensembling L2 90%，任务分解 L3 80% / L4 85% | [![Quaddle 组合故障运行的真实轨迹曲线和三张机载相机画面](./quaddle-mujoco/figs/harness/combined-replay.webp)](./quaddle-mujoco/harness-vla-faults)<br/>**[9–12. 具身 Harness 与 OpenCat Sim2Real](./quaddle-mujoco/robot-harness)**<br/>定位漂移/旧帧/封路故障注入、VLA-in-Harness 与串口桥接 |
| :---: | :---: |

## 🧭 内容大纲 \{#outline}

### 1. 从零到一搭建四足机器人（CS123 仿真版） \{#cs123}

仿照 Stanford CS123 课程设计的中文全仿真主线，不依赖实体硬件即可跑通“控制—运动学—建模—步态—强化学习—语言与视觉”完整闭环。前 3 章同时提供浏览器端交互实验。

| 章节 | 内容 | 在线交互 |
| :--- | :--- | :--- |
| [0. 课程总览](./cs123/intro) | 课程定位、前置知识、环境要求与 6 周学习节奏 | — |
| [1. 执行器与 PD 控制](./cs123/pid-control) | 电机模型、减速比、Bang-Bang 与单关节 PD/PID 闭环响应 | [PD 交互实验](/cs123/pd-playground) |
| [2. 正运动学](./cs123/forward-kinematics) | 刚体位姿、齐次变换矩阵、DH / URDF 约定与 3-DoF 单腿 FK | [FK 交互实验](/cs123/fk-playground) |
| [3. 逆运动学](./cs123/inverse-kinematics) | 几何解析解、雅可比数值迭代与足端轨迹跟踪 | [IK 交互实验](/cs123/ik-playground) |
| [4. 搭建四足机器人](./cs123/quadruped-mjcf) | Pupper v3 URDF/MJCF 树状结构、浮动基座与站立参数扫描 | — |
| [5. 步态控制](./cs123/gait-control) | 相位调度、摆动/支撑相轨迹与 Trot / Walk / Pace / Bound / Gallop | — |
| [6. 策略训练](./cs123/rl-gait) | Gymnasium 环境封装、指数速度奖励设计与 PPO 闭环步态训练 | — |
| [7. 语言控制](./cs123/llm-control) | 工具 API 封装、Function Calling / ReAct 循环与语音指令接入 | — |
| [8. 视觉感知](./cs123/perception) | 机载相机挂载、HSV 检测、像素到方向角映射与追球闭环 | — |

### 2. Petoi Quaddle 从零到一：控制 · VLA · Harness \{#quaddle}

基于 Petoi 官方 Quaddle 模型构建的独立 12 章全栈系列课（含 3 篇研发复盘附录），自底向上打通“闭链建模 → 经典控制与技能库 → 残差 PPO → 10GB 显存 SmolVLA → 具身 Harness 与 VLA-in-Harness → OpenCat Sim2Real 预备”完整五层架构。

| 模块 | 章节与核心内容 |
| :--- | :--- |
| **总览与入口** | [0. 课程总览、五层架构与浏览器 WASM 在线仿真](./quaddle-mujoco/) |
| **模块 1 · 建模与经典控制** | [1. 数字孪生与闭链建模](./quaddle-mujoco/modeling) · [2. 46 项手柄技能库](./quaddle-mujoco/controller-skills) · [3. 多地形测试与边界诊断](./quaddle-mujoco/experiments) |
| **模块 2 · 强化学习运控** | [4. 残差 PPO 入门与基线对比](./quaddle-mujoco/residual-ppo) · [5. 进阶 RL：多指令与 4mm 爬阶（9/9）](./quaddle-mujoco/advanced-ppo) |
| **模块 3 · VLA 视觉-语言-动作** | [6. VLA 分层架构与数据工程](./quaddle-mujoco/vla-data) · [7. SmolVLA 微调与时间集成（L2 90%）](./quaddle-mujoco/vla-training) · [8. VLA 天花板与任务分解（L3 80% / L4 85%）](./quaddle-mujoco/vla-decomposition) |
| **模块 4 · 具身 Harness** | [9. Harness 架构与五元分工](./quaddle-mujoco/robot-harness) · [10. 故障注入、可插拔 LLM 与 VLA-in-Harness](./quaddle-mujoco/harness-vla-faults) |
| **模块 5 · Sim2Real 预备** | [11. OpenCat 协议与串口桥接](./quaddle-mujoco/sim2real-opencat) · [12. 系统辨识、定位替换与分级验收](./quaddle-mujoco/sim2real-acceptance) |
| **附录 · 研发复盘与边界** | [附录 A：高频慢行与优化瓶颈](./quaddle-mujoco/optimization) · [附录 B：VLA 阴性实验与提速天花板](./quaddle-mujoco/vla-lab-notes) · [附录 C：物理硬边界与模型近似](./quaddle-mujoco/physical-limits) |

### 3. Unitree Go2 运控（MJX · ROCm / CUDA） \{#go2-mjx}

将宇树官方 `unitree_rl_mjlab` 移植到 MuJoCo MJX / JAX，同一套代码支持 AMD ROCm 与 NVIDIA CUDA 单卡训练，并将 ONNX 策略直接部署到未改动的官方 `unitree_mujoco` 与 `go2_ctrl` C++ 栈。

| 篇章 | 内容 |
| :--- | :--- |
| [Go2 四足运控总览](/docs/practices/amd/unitree-rl-mjx) | 跨后端基线指标（R9700 / A40 / 8 GB 显存）、成品策略与目录结构 |
| [1. 环境安装与硬件约束](/docs/practices/amd/unitree-rl-mjx/environment-setup) | `uv` 多后端安装、Go2 网格校验拉取、AUP 云端与 RDNA4（`gfx1201`）约束 |
| [2. 训练 Go2 速度策略](/docs/practices/amd/unitree-rl-mjx/training) | 20 分钟冒烟验证、9.8 亿步完整训练、曲线绘制与离屏渲染 GIF |
| [3. ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) | ONNX 归一化烘焙与合同验证、官方 C++ 栈编译运行、无手柄脚本测试与跟踪对照 |
