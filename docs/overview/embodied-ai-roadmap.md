---
title: 具身智能技术路线全景图
description: 从任务、方法与工程支撑三个视角理解具身智能，通过分层架构全景图、渐进式硬件门槛路径与核心专题速查表直达导论、理论基础、交互实验室、纯 CPU 沙盒与多载体实战。
sidebar_position: 2
---

# 具身智能技术路线全景图

先阅读 [具身导论](/docs/introduction/intro)，了解机器人任务、载体，以及感知、决策、控制与工程底座之间的关系；需要按岗位或背景规划学习顺序时，可配合 [学习路径总览](/docs/overview/learning-path) 与 [算法工程师转型指南](/docs/overview/algorithm-engineer-transition) 使用。

:::note[证据与验证边界声明]
本页全部模块计数、站内链接、交互实验台与沙盒清单均严格对应当前仓库已上线内容，不包含未经核实的外部基准数值、帧率或实验曲线。浏览器在线仿真与纯 CPU 沙盒仅用于理解机制、验证接口契约与简化数值边界，**不能替代** GPU 训练收敛验证、完整多刚体或软体物理引擎、真机台架系统辨识，以及硬接线急停与 **STO / SS1**（安全转矩关断 / 安全停车 1）安全验收。
:::

## 用三个视角定位一项技术 \{#perspectives}

| 视角 | 要回答的问题 | 代表方向与关键能力 |
| --- | --- | --- |
| 任务 | 希望机器人完成什么？ | 抓取与灵巧操作、可变形物体操作、导航与 VLN、足式运动、双足全身平衡、移动操作 |
| 方法 | 用什么方式解决问题？ | 感知标定与视触觉、状态估计、规划与最优控制、模仿学习、强化学习、VLA、世界模型、机器人使用智能体（RUA） |
| 工程支撑 | 怎样训练、运行并验证系统？ | 数据飞轮与自动化扩增、物理仿真与评测基准、机器人本体与开源生态、执行器与实时总线、物理安全与故障树、通信与 ROS2 |

这三个视角相互交叉。例如，机械臂抓取既可以使用运动规划、阻抗控制与反馈闭环，也可以从示教数据中学习端到端策略，或由 RUA 在上层调用底层技能与几何约束求解器；无论采用哪条路线，都必须明确观测来源、时间戳契约、动作空间、安全围栏与成功判据。

## 分层技术栈全景图 \{#panorama}

下图按工程依赖将全站内容划分为四个层次：**L0 导论、排错与资源枢纽** → **L1 感知、控制与工程底座** → **L2 大脑决策与前沿架构** → **L3 多载体实战、交互实验室与纯 CPU 沙盒**。箭头表示主要的前置知识或能力输入关系。

```mermaid
flowchart TB
    subgraph L0["L0 · 导论、排错与资源枢纽"]
        INTRO["具身导论（1–7 章）· 学习路径 · 机器人学与 ROS 2 路线 · 转型指南"]
        RES["领域资源枢纽（论文 / 数据集 / 开源 / 工具）"]
        DBG["具身策略调试与失效诊断实战手册"]
    end

    subgraph L1["L1 · 感知、控制与工程底座"]
        SENS["感知标定与视触觉：VLM（0–6 章）· 标定（1–4 章）· 视触觉与灵巧手 · 触觉仿真与皮肤"]
        CTRL["控制器（1–9 章）：PID / LQR / 轨迹跟踪 / MPC / 阻抗力控 · Pinocchio / Crocoddyl / cuRobo"]
        ENG["工程底座：仿真（1–7 章，含 Newton 与评测基准）· ROS 2 · 硬件生态与物理安全（1–3 章）· CAN / MCU"]
    end

    subgraph L2["L2 · 大脑决策与前沿架构"]
        RL["强化学习（1–13 章）：MDP 至 PPO / SAC · 模仿学习 · HIL-SERL / RLPD"]
        VLA["VLA（1–24 章）：RT / OpenVLA / ACT / Diffusion / π₀–π₀.₇ · RTC / 三频（10, 13）· 前沿（14–24）"]
        WM["世界模型（0–8 章）：综述地图 · DreamerV3 / CarDreamer · 视频与 3DGS · 物理评测 · WAM / V-JEPA 2-AC · RL 仿真器 · 3DGS 迁移与 3D 场景图"]
        RUA["RUA（0–9 章）：范式演进 · 运行时与安全 · ROS 2 MCP · 多机协同 · 约束规划 · 实时 Harness · SafeVLA / CBF · 失败归因与共形校准"]
    end

    subgraph L3["L3 · 多载体实战、交互实验室与纯 CPU 沙盒"]
        HUM["双足与人形：Unitree G1 · MicroDuck · Flamingo · WBC / 遥操作 / 感知跑酷与柔顺交互 · LIPM 沙盒"]
        QUAD["四足系列：CS123 · Go2 MJX · Quaddle 全栈 · CPU 步态搜索 · SysID · Sim2Sim / Sim2Real"]
        MOB["移动操作：SLAM / Nav2 · MPC / MPPI 避障 · VLN 与基础模型 · 拓扑规划 · 同步标定 · 全身协同 IK"]
        ARM["机械臂与 VLA：LeRobot / SO-101 · ACT / RECAP · MimicGen / BEHAVIOR-1K · RUA / ReKep / 安全包络 / CBF-QP / 异步时延 / 共形求助 / 双臂阻抗 / 布料沙盒"]
        AMD["AMD ROCm 专区：AUP 云算力 · Go2 MJX · MicroDuck RL · ACT 双臂 · Pupper 运控与 VLA"]
        LAB["交互与纯 CPU 入口：/labs（21 个交互实验室）· 在线仿真（7 款机器人）· 14 个内嵌交互台 · 4 个微实验 · 14 套零依赖沙盒（189 项单测）· 1 套轻依赖"]
    end

    L0 --> L1
    SENS --> VLA
    SENS --> WM
    SENS --> RUA
    CTRL --> RL
    CTRL --> VLA
    ENG --> RL
    ENG --> WM
    ENG --> RUA
    RL --> HUM
    RL --> QUAD
    RL --> AMD
    VLA --> ARM
    VLA --> MOB
    VLA --> QUAD
    WM --> ARM
    RUA --> MOB
    RUA --> ARM
    L1 --> HUM
    L1 --> QUAD
    L1 --> MOB
    L2 --> LAB
```

阅读时不必从 L1 自顶向下通读全站：更高效的方式是先在 L3 选定一个载体或打开 [在线仿真](/simulation)，遇到具体问题后再沿箭头反向补齐对应的 L1/L2 理论章节；若出现策略抖动、空抓、长程忘步、Sim2Real 失稳或奖励作弊，直接查阅 [具身策略调试与失效诊断实战手册](/docs/overview/embodied-debugging-playbook)。

## 渐进式硬件门槛路径 \{#hardware-paths}

根据手头算力与硬件条件逐级推进，可在投入 GPU 或真机采购前先用零配置与纯 CPU 环境验证核心概念、接口契约与失效边界。

| 硬件门槛 | 环境与依赖 | 核心学习与验证目标 | 推荐直达入口 | 验证边界 |
| --- | --- | --- | --- | --- |
| **浏览器零配置** | 无需安装 Python、CUDA 或 MuJoCo | 实时操控 7 款机器人（Quaddle、Go2、G1、H1、H1-2、Pupper v3、MicroDuck）并触发外力推撞（`P`）；一站浏览 `/labs`（21 个交互实验室），操作 14 个内嵌交互台（Quaddle 手柄技能、RTC 平滑、端侧三频降级、RUA 安全围栏、异步 RUA 时延、LIPM 平衡、双臂阻抗内力、MPC / MPPI 避障、VLN 拓扑规划、全身协同 IK、ReKep 2D 约束、安全包络、CBF-QP 滤波、SysID 标定）与 4 个微实验（PD / FK / IK / 外参标定） | [交互实验室游乐场（21 Labs）](/labs) · [在线仿真](/simulation) · [Quaddle 互动课](/docs/practices/quadruped/quaddle-mujoco#live-demo) · [RTC 演示台](/docs/foundations/vla/rtc_realtime_execution#action-chunking-playground) · [三频时序台](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#interactive-timeline-playground) · [RUA 安全围栏](/docs/practices/robot-arm/rua-mcp-sandbox#interactive-playground) · [异步 RUA 时延台](/docs/practices/robot-arm/async-rua-latency-sandbox#interactive-playground) · [LIPM 平衡台](/docs/practices/humanoid/balance-control/lipm-sandbox#interactive-playground) · [双臂阻抗台](/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) · [MPC / MPPI 避障台](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox#interactive-playground) · [VLN 拓扑台](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [全身协同 IK 台](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox#interactive-playground) · [ReKep 2D 台](/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) · [安全包络台](/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) · [CBF-QP 台](/docs/practices/robot-arm/cbf-safety-filter-sandbox#interactive-playground) · [SysID 标定台](/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground) · [PD](/cs123/pd-playground) / [FK](/cs123/fk-playground) / [IK](/cs123/ik-playground) / [外参标定](/perception/sensor-calibration-playground) | 浏览器演示用于建立控制与安全直觉，不包含完整传感器噪声、多接触真机动力学或真实电气故障 |
| **纯 CPU 笔记本** | 14 套纯 Python 3 标准库零依赖沙盒（磁盘实测共 189 项 `unittest` 单测）与 1 套轻依赖步态搜索项目（`servo-gait-cmaes`，需 `mujoco` + `numpy`，5 项 `pytest` 用例） | 确定性验证 RUA MCP 契约与异步时延、KnowNo 风格共形预测校准与空集 `fail-closed` 求助、ReKep 2D 防隧穿、物理安全包络、2D CBF-QP 滤波与死锁恢复、双臂阻抗摩擦锥、质点-弹簧布料稳定性、VLN 拓扑防死循环、MPC / MPPI 避障与 `fail-closed` 停机、底盘-机械臂全身协同 IK（DLS 伪逆与零空间任务泄漏）、传感器时钟偏斜与外参可观性、LIPM 延迟失稳边界、1-DoF 执行器 SysID 岭回归与延迟扫描，以及 31 维 CPG + CMA-ES 扰动压测 | [RUA MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) · [ReKep 2D 沙盒](/docs/practices/robot-arm/rekep-constraint-sandbox) · [安全包络沙盒](/docs/practices/robot-arm/safety-envelope-sandbox) · [CBF-QP 沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox) · [异步 RUA 时延沙盒](/docs/practices/robot-arm/async-rua-latency-sandbox) · [共形预测求助沙盒](/docs/practices/robot-arm/conformal-abstention-sandbox) · [双臂阻抗沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [可变形物体操作](/docs/foundations/vla/deformable-object-manipulation)（[布料沙盒源码](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/deformable-cloth-sandbox)） · [VLN 拓扑沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) · [MPC / MPPI 沙盒](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox) · [传感器同步与标定沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [全身协同 IK 沙盒](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox) · [LIPM 沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox) · [SysID 沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [CPU 步态搜索](/docs/practices/quadruped/servo-gait-cmaes) | 简化模型与确定性单测**不替代**专业 PBD / XPBD / FEM 软体引擎、完整多刚体接触动力学、Nav2 生产控制器或 GPU 训练 |
| **单卡 / 多卡 GPU** | 单卡消费级或工作站 GPU（CUDA / AMD ROCm）；大规模并行仿真、视频世界模型与 VLA RL 后训练需多卡或云算力（具体显存与软件约束以各项目环境说明为准） | 微调端侧 SmolVLA、训练 ACT 双臂模仿学习与 π₀.₅ + RECAP、在 MJX / MuJoCo Warp / Isaac Lab 中训练 Go2 / MicroDuck / Flamingo 并行 PPO，并完成仿真引擎选型与跨引擎 Sim2Sim 对齐 | [GPU 仿真引擎选型](/docs/foundations/simulation/gpu-simulators-and-world-models) · [Newton 与下一代评测基准](/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks) · [Quaddle SmolVLA 训练](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [ACT 双臂操作](/docs/practices/vla/act) · [π₀.₅ + RECAP](/docs/practices/vla/recap) · [Go2 运控 MJX](/docs/practices/amd/unitree-rl-mjx) · [MicroDuck RL](/docs/practices/humanoid/microduck-rl) · [MicroDuck RL（AMD）](/docs/practices/amd/microduck-rl) · [ACT 双臂（AMD）](/docs/practices/amd/vla-act) · [Flamingo · Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) · [AMD ROCm 专区](/docs/practices/amd/intro) · [AUP 云算力](/docs/practices/amd/aup-learning-cloud) | 训练时长、显存与吞吐受驱动与硬件配置影响，须在目标 GPU 复现核验；站内多卡前沿章节（如 WAM、RL 仿真器、VLA RL 后训练）侧重架构剖析与概念建模 |
| **真机与系统集成** | 实体本体、传感器与执行器总线、保护吊装与独立硬件急停链路 | 核算执行器转矩密度/反射惯量与 CAN-FD / EtherCAT 带宽，落地 ISO 10218-1/2:2025 安全原则、**STO / SS1** 双通道急停与故障树分析（FTA），打通 ROS 2 原生 MCP、真机在线 RL（HIL-SERL）与五阶段分级验收 | [执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) · [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) · [开源本体硬件生态](/docs/foundations/hardware/open-source-hardware-ecosystem) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) · [SO-101 + LeRobot 真机](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [OpenCat 串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Sim2Real 指南](/docs/practices/quadruped/sim2real-guide/placeholder) · [ROS 2 机械臂控制](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [ROS 2 MCP 桥接](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) · [HIL-SERL 与 RLPD](/docs/foundations/rl-for-robotics/hil-serl-and-online-robot-rl) | **必须**在真机完成台架系统辨识、热负载与压降测试、机械防坠抱闸校验及现场安全签核；任何仿真、沙盒或软件看门狗均不可替代物理急停 / **STO** |

:::warning[物理安全底线]
在桌面机械臂、四足或双足机器人首次上电前，务必对照 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) 检查硬接线急停、动力电源隔离、吊装防护与非自锁关节断电下坠风险。软件策略过滤（如 CBF-QP）、帧龄门禁与在线安全围栏只能降低风险，**绝不能替代**硬件级 **STO / SS1** 与认证安全回路。
:::

## 核心专题与前沿入口速查表 \{#module-index}

下表汇总全站核心模块与代表性前沿专题，方便按技术栈横向检索。所有链接均使用当前站点真实路由（无 `.md` 后缀）。

| 模块层级 | 专题与章节范围 | 核心覆盖内容 | 直达入口与关键前沿 |
| --- | --- | --- | --- |
| L0 · 导论与枢纽 | 导论 1–7、总览与领域资源 | 概念、历史、技能、载体、挑战、技术栈、岗位、排错分诊与经典至前沿资源 | [具身导论](/docs/introduction/intro) · [学习路径总览](/docs/overview/learning-path) · [机器人学与 ROS 2 路线](/docs/overview/robotics-and-ros2-roadmap) · [算法工程师转型](/docs/overview/algorithm-engineer-transition) · [具身排错手册](/docs/overview/embodied-debugging-playbook) · [领域资源枢纽](/docs/introduction/resources) |
| L1 · 感官 | VLM（0–6 章）与感知标定（1–4 章 + 视触觉与触觉皮肤） | Transformer / LLM / ViT、视觉对齐与 VLM→VLA、ODO 与时间戳、外参投影与在线标定诊断、GelSight / DIGIT 视触觉与灵巧手、TACTO / Taxim / TacEx 仿真与 AnySkin 皮肤 | [VLM 导读](/docs/foundations/vlm/intro) · [VLM→VLA](/docs/foundations/vlm/vlm_to_vla) · [感知总览](/docs/foundations/perception/placeholder) · [标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO 与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [外参与投影](/docs/foundations/perception/sensor-projection) · [在线标定诊断](/docs/foundations/perception/online-calibration-diagnosis) · [视触觉与灵巧手](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [视触觉仿真与触觉皮肤](/docs/foundations/perception/tactile-simulation-and-skins) |
| L1 · 小脑 | 控制器（1–9 章） | 闭环与 PID 工程、LQR、轨迹跟踪、MPC、阻抗与力控、`ros2_control` 集成、Pinocchio / Crocoddyl / cuRobo 工程栈 | [控制器导览](/docs/foundations/controllers/intro) · [9. 最优控制与规划工程栈](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) · [MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) |
| L1 · 工程底座 | 仿真引擎（1–7 章，含 3.1 MJCF） | Isaac Sim、MuJoCo / MJCF、Gymnasium、PyBullet、GPU 并行仿真与世界模型选型、Newton 可微多求解器与 VLABench / RoboMME / RoboChallenge 评测基准 | [仿真绪论](/docs/foundations/simulation/intro) · [6. GPU 仿真选型](/docs/foundations/simulation/gpu-simulators-and-world-models) · [7. Newton 与下一代评测基准](/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks) |
| L1 · 工程底座 | ROS 2（0–12）、硬件生态与安全（1–3）、通信 | 运动学、TF2、URDF 与 MoveIt 2、执行器 / 遥操作 / 总线估算、ISO 10218-1/2:2025 与 STO / FTA、四大开源本体生态、CAN 与 MCU | [ROS 2 教程总览](/docs/foundations/robotics-and-ros2/intro) · [机械结构总览](/docs/foundations/hardware/placeholder) · [1. 执行器、遥操作与总线](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) · [2. 物理安全与故障树](/docs/foundations/hardware/physical-safety-and-fault-trees) · [3. 开源本体硬件生态](/docs/foundations/hardware/open-source-hardware-ecosystem) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) |
| L2 · 大脑 | 强化学习（1–13 章）与速查 | MDP、动态规划、蒙特卡洛、TD、DQN、策略梯度、Actor-Critic、DDPG / TD3、PPO、SAC、模仿学习、HIL-SERL 与 RLPD 真机在线 RL | [RL 导论](/docs/foundations/rl-for-robotics/intro) · [MDP](/docs/foundations/rl-for-robotics/mdp) · [时序差分](/docs/foundations/rl-for-robotics/temporal-difference) · [13. HIL-SERL 与 RLPD](/docs/foundations/rl-for-robotics/hil-serl-and-online-robot-rl) · [术语与公式速查](/docs/foundations/rl-for-robotics/quick-reference) |
| L2 · 大脑 | VLA（1–24 章） | RT-1/2、OpenX、OpenVLA、ACT、Diffusion Policy、π₀–π₀.₇、RTC 与端侧三频异步、开源横评、双臂与全身、跨本体视频、视触觉与力感知、可变形物体、空间推理与新一代基座、RL 后训练、3D 表征与长程记忆、自适应动作分块与异步纠偏、推理加速与量化压缩、快速流匹配与一致性蒸馏策略 | [VLA 导读](/docs/foundations/vla/vla-intro) · [10. RTC](/docs/foundations/vla/rtc_realtime_execution) · [13. 端侧三频](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [14. 开源横评](/docs/foundations/vla/open-weights-vla-and-humanoid-models) · [15. 双臂与全身](/docs/foundations/vla/bimanual-and-loco-manipulation) · [16. 跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [17. 视触觉与力感知](/docs/foundations/vla/tactile-and-force-aware-vla) · [18. 可变形物体](/docs/foundations/vla/deformable-object-manipulation) · [19. 空间推理与开源基座](/docs/foundations/vla/action-reasoning-and-nextgen-open-vlas) · [20. RL 后训练](/docs/foundations/vla/vla-rl-post-training) · [21. 3D 与长程记忆](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [22. 自适应分块与纠偏](/docs/foundations/vla/adaptive-action-chunking-and-correction) · [23. 推理加速与量化](/docs/foundations/vla/vla-inference-acceleration-and-quantization) · [24. 快速流与一致性策略](/docs/foundations/vla/fast-flow-and-consistency-policies) |
| L2 · 大脑 | 世界模型（0–8 章） | 概念与综述地图、DreamerV3、CarDreamer、视频与 3DGS Real-to-Sim、物理评测与自愈幻觉、WAM 与 V-JEPA 2-AC、充当 RL 仿真器与评测代理（DreamDojo / Ctrl-World / WoVR / GigaWorld-1）、3DGS 渲染迁移与开放词表 3D 场景图（SplatSim / RoboSplat / ManiGaussian(++) / ConceptGraphs / Hydra） | [世界模型导读](/docs/foundations/world-model/intro) · [1. 综述与地图](/docs/foundations/world-model/survey-and-map) · [4. 视频与 3DGS](/docs/foundations/world-model/video-world-models-and-real2sim) · [5. 物理评测](/docs/foundations/world-model/world-model-eval-and-physics) · [6. WAM 与 V-JEPA 2-AC](/docs/foundations/world-model/world-action-models-and-vjepa2) · [7. RL 仿真器与评测代理](/docs/foundations/world-model/world-models-as-rl-simulators) · [8. 3DGS 迁移与 3D 场景图](/docs/foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs) |
| L2 · 大脑 | RUA 与 Agentic Robotics（0–9 章） | 从 VLA 到 RUA、运行时与安全围栏、Building / Evolving、ROS 2 原生 MCP、多机协同编排、CaP / MOKA / ReKep 约束规划、实时 Harness 与 RUABench、安全对齐与 CBF 护栏、失败归因与共形不确定性对齐 | [RUA 导览](/docs/foundations/agentic-robotics/intro) · [4. ROS 2 MCP](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) · [5. 多机协同](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration) · [6. 约束与代码化规划](/docs/foundations/agentic-robotics/constraint-and-code-as-policies) · [7. 实时 Harness 与 RUABench](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) · [8. 安全对齐与 CBF](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [9. 失败归因与不确定性对齐](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment) |
| L3 · 实战 | 双足与人形 | Unitree G1、MicroDuck RL 与跳墙课程、Flamingo 两轮足（Isaac Lab + CaT）、LIPM 平衡沙盒、WBC 基座前沿、全身遥操作与 HOI、感知跑酷与柔顺交互、高层任务规划 | [Unitree G1](/docs/practices/humanoid/unitree-g1) · [MicroDuck RL](/docs/practices/humanoid/microduck-rl) · [Flamingo · Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) · [LIPM 沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox) · [WBC 基座前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [全身遥操作与 HOI](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [感知跑酷与柔顺交互](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [高层任务规划](/docs/practices/humanoid/task-planning-demo/placeholder) |
| L3 · 实战 | 四足系列 | CS123（8 章）、CPU 步态搜索与扰动压测、Quaddle 全栈（控制 · 残差 PPO · SmolVLA · Harness · OpenCat）、petoi at family、Sim2Sim 与 Sim2Real / SysID 沙盒 | [CS123 四足](/docs/practices/quadruped/cs123/intro) · [CPU 步态搜索](/docs/practices/quadruped/servo-gait-cmaes) · [Quaddle 全栈](/docs/practices/quadruped/quaddle-mujoco) · [petoi at family](/docs/practices/quadruped/petoi-at-family) · [Sim2Sim 指南](/docs/practices/quadruped/sim2sim/placeholder) · [Sim2Real 指南](/docs/practices/quadruped/sim2real-guide/placeholder) · [SysID 沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) |
| L3 · 实战 | 移动操作 | SLAM / Nav2、MPC / MPPI 避障沙盒、VLN 与基础模型前沿、拓扑规划与防死循环、传感器同步与标定、底盘与机械臂协同操作及全身协同 IK 沙盒 | [移动操作总览](/docs/practices/mobile-manipulation/placeholder) · [SLAM / Nav2](/docs/practices/mobile-manipulation/navigation-basics/placeholder) · [MPC / MPPI 沙盒](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox) · [VLN 基础模型前沿](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) · [VLN 拓扑沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) · [同步与标定沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [协同操作](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) · [全身协同 IK 沙盒](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox) |
| L3 · 实战 | 机械臂、数据飞轮与 VLA | MuJoCo 入门、模仿学习数据飞轮、MimicGen / BEHAVIOR-1K、LeRobot 与 SO-101、ROS 2 机械臂、ACT 双臂、π₀.₅ + RECAP、七套纯标准库安全 / 约束 / 阻抗 / 时延 / 共形求助沙盒 | [MuJoCo 入门](/docs/practices/robot-arm/mujoco-arm-pick-place) · [数据飞轮全景](/docs/practices/robot-arm/imitation-learning/placeholder) · [自动化扩增与 BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) · [LeRobot 课程](/docs/practices/robot-arm/data-collection/lerobot-course) · [SO-101 真机](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [ROS 2 机械臂](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [ACT 双臂](/docs/practices/vla/act) · [π₀.₅ + RECAP](/docs/practices/vla/recap) · [RUA MCP](/docs/practices/robot-arm/rua-mcp-sandbox) · [ReKep 2D](/docs/practices/robot-arm/rekep-constraint-sandbox) · [安全包络](/docs/practices/robot-arm/safety-envelope-sandbox) · [CBF-QP](/docs/practices/robot-arm/cbf-safety-filter-sandbox) · [异步时延](/docs/practices/robot-arm/async-rua-latency-sandbox) · [共形求助](/docs/practices/robot-arm/conformal-abstention-sandbox) · [双臂阻抗](/docs/practices/robot-arm/bimanual-impedance-sandbox) |
| L3 · 实战 | AMD ROCm 专区与全站枢纽 | AUP 云算力、Go2 MJX、MicroDuck RL、ACT 双臂、Pupper 运控与 VLA；理论与实战枢纽页、交互实验室及在线仿真 | [AMD 专区](/docs/practices/amd/intro) · [AUP 云算力](/docs/practices/amd/aup-learning-cloud) · [Go2 MJX](/docs/practices/amd/unitree-rl-mjx) · [MicroDuck RL（AMD）](/docs/practices/amd/microduck-rl) · [ACT 双臂（AMD）](/docs/practices/amd/vla-act) · [Pupper 四足](/docs/practices/amd/pupper-control/intro) · [理论基础](/foundations) · [项目实战](/practices) · [交互实验室（21 Labs）](/labs) · [在线仿真](/simulation) |

## 从理解走向实践 \{#practice}

1. 从 [具身导论](/docs/introduction/intro) 开始，理解感知、决策与行动的完整闭环。
2. 到 [项目实战](/practices) 选择分章项目或独立实验，记录结果并分析失败原因。
3. 遇到知识缺口时，到 [理论基础](/foundations) 查找对应专题；强化学习中的符号与概念可查阅 [术语与公式速查](/docs/foundations/rl-for-robotics/quick-reference)，MDP 和时序差分章还提供就地展开的通俗解释与手算例子。
4. 在 [在线仿真](/simulation) 用键盘或屏幕按钮操纵机器人，实时体验 Quaddle、Go2、Pupper v3、Unitree G1 / H1 / H1-2（LSTM 双足人形行走）与 MicroDuck 小黄鸭（14 自由度 PPO 步态）的策略对照，以及一键 **外力推撞**（`P`）抗扰测试。
5. 当策略出现抽搐震荡、空抓偏置、长程忘步、Sim2Real 突然失稳或奖励作弊时，查阅 [具身策略调试与失效诊断实战手册](/docs/overview/embodied-debugging-playbook)，按分层分诊表与最小隔离实验系统定位根因。

学习 ROS2 时，从 [教程总览](/docs/foundations/robotics-and-ros2/intro) 进入；[配套代码](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/foundations/robotics-and-ros2) 包含独立运动学脚本和 ROS 参考包，MoveIt 配置需按第 10 讲生成。

## 参考总纲 \{#references}

- [Embodied-AI-Guide](https://github.com/TianxingChen/Embodied-AI-Guide/blob/main/README.md)：算法、基础设施、控制与硬件的领域索引。
- [PKU EPIC Lab · embodied-ai-start](https://github.com/jiangranlv/embodied-ai-start)：从任务定义、机器人技能到研究方法的入门指南。

本站据此组织学习入口与原创说明，具体内容以链接到的教程及原项目为准。
