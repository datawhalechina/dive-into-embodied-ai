<div align="center">
  <img src="static/img/embodied-ai-learning.webp" width="100%" alt="机器人学习工作台：仿真、机械臂、四足和人形机器人" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>具身智能入门与全栈工程实践开源教程</b></p>

<p align="center">
  <b>中文</b> · <a href="README.en.md" lang="en">English</a> · <a href="README.it.md" lang="it">Italiano</a>
</p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/"><img alt="在线教程" src="https://img.shields.io/badge/Docs-%E5%9C%A8%E7%BA%BF%E6%95%99%E7%A8%8B-2563eb?style=flat-square" /></a>
  <a href="#内容大纲"><img alt="中英意三语支持" src="https://img.shields.io/badge/i18n-%E4%B8%AD%E6%96%87%20%7C%20EN%20%7C%20IT-0f766e?style=flat-square" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/simulation"><img alt="浏览器在线仿真 7 款机器人" src="https://img.shields.io/badge/Browser%20Sim-7%20Robots-4f46e5?style=flat-square" /></a>
  <a href="docs/practices/robot-arm/rua-mcp-sandbox/index.md"><img alt="纯 CPU MCP 沙盒 25 项单测" src="https://img.shields.io/badge/CPU%20Sandbox-RUA%20MCP%20%C2%B7%2025%20Tests-334155?style=flat-square" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="许可协议 CC BY-NC-SA 4.0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>
</p>

<h3 align="center">🤝 合作支持</h3>

<p align="center">
  <a href="docs/practices/amd/intro.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo_amd_wht.svg" />
      <source media="(prefers-color-scheme: light)" srcset="assets/logo/logo_amd.svg" />
      <img src="assets/logo/logo_amd.svg" width="220" alt="AMD University Program" />
    </picture>
  </a>
</p>

> [!TIP]
> **📖 在线阅读：[进入完整教程 →](https://datawhalechina.github.io/dive-into-embodied-ai/)** ｜ **🎮 零配置体验：[浏览器运行 7 款机器人仿真 →](https://datawhalechina.github.io/dive-into-embodied-ai/simulation)**

<a id="项目定位"></a>

## 🎯 项目定位

一套面向入门与工程进阶的具身智能开源教程：围绕机器人在真实世界中完成**感知—决策—控制**闭环，系统串联感知标定与视触觉、经典控制 / 强化学习、VLA 大模型与端侧三频部署、世界模型与 3DGS Real-to-Sim、RUA（Robot-Use Agent）与 ROS 2 MCP 安全外壳，并通过零配置浏览器仿真、纯 CPU 沙盒、GPU 并行训练与真机指南，把原理落到可运行、可验证的代码上。

<a id="新手入门"></a>

## 🧭 新手入门

具身智能跨学科、模块多，**不必等所有理论都学完再动手**，建议按下面三步循序推进：

1. **先建学习地图**：快速浏览 [具身导论](docs/introduction/intro.md)，先摸清核心概念、常见技能、载体形态与技术栈分工，建立全局视野（也可以先到 [在线仿真](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) 直接动手体验）。
2. **带着问题补理论**：从最感兴趣的方向切入，带着具体问题进入 [理论基础](https://datawhalechina.github.io/dive-into-embodied-ai/foundations) 查漏补缺，需要什么学什么。
3. **用实战解决真问题**：选一个 [项目实战](https://datawhalechina.github.io/dive-into-embodied-ai/practices) 在沙盒、仿真或真机中跑通闭环，在复现、调参与排错中解决实际工程问题。

### 按硬件门槛分层直达

| 硬件门槛 | 推荐切入路径 | 代表入口 |
| :--- | :--- | :--- |
| **浏览器零配置**（无需安装环境） | 打开即玩 7 款机器人 RL 行走、4 大物理场景与外力推撞恢复 | [在线仿真实验室](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) · [Quaddle 互动课](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/quaddle-mujoco) |
| **纯 CPU 零 / 轻依赖**（任意笔记本） | 跑通 MCP 安全外壳单测、双臂阻抗与内力分配、VLN 语义拓扑防死循环规划、步态演化搜索、Harness 故障注入与理论推导 | [RUA MCP 沙盒](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [双臂阻抗沙盒](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [VLN 拓扑规划沙盒](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [CPU 步态搜索](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Quaddle 路线 A](docs/practices/quadruped/quaddle-mujoco/robot-harness.md) |
| **单卡 GPU**（CUDA / AMD ROCm） | 微调端侧 VLA、训练双臂模仿学习与 GPU 并行腿足 RL 策略 | [Quaddle SmolVLA](docs/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT 双臂](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [AMD ROCm 专区](docs/practices/amd/intro.md) |
| **真机部署与系统集成** | 对齐关节零位与延迟预算，打通硬件通信、ROS 2 与分级急停验收 | [SO-101 + LeRobot](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [OpenCat 串口桥接](docs/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Sim2Real 指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

## 🗺️ 全站学习全景图

```mermaid
flowchart TB
    subgraph L0["1. 具身导论与全局地图"]
        INTRO["具身导论 1-7 · 技能与载体 · 技术栈 · 领域资源 · 路线图"]
    end

    subgraph L1["2. 感知、控制与工程底座"]
        SENS["VLM 与视觉感知 · 传感器标定 · 视触觉与灵巧手"]
        CTRL["控制器 1-8 · PID / LQR / MPC / 阻抗力控"]
        ENG["MuJoCo / Isaac 仿真 · ROS 2 · 机械结构 · CAN 与 MCU"]
    end

    subgraph L2["3. 大脑决策与前沿架构"]
        RL["强化学习 RL 1-12 · 模仿学习与速查"]
        VLA["VLA 14 章 · 第 13 章三频异步部署 · 第 14 章开源基座横评"]
        WM["世界模型 · DreamerV3 / CarDreamer · 视频模型与 3DGS Real-to-Sim"]
        RUA["RUA 与 Agentic Robotics 0-4 · Harness · ROS 2 MCP 桥接"]
    end

    subgraph L3["4. 多载体实战、数据飞轮与零门槛实验"]
        LEGGED["四足 / 双足与人形 · G1 / MicroDuck / Flamingo / CS123 / Quaddle"]
        MOB["移动操作 · SLAM / Nav2 / VLN / 全身协同"]
        ARM["机械臂与数据飞轮 · LeRobot / ACT / RECAP / SO-101 / 评测基准"]
        LAB["纯 CPU 沙盒与浏览器仿真 · RUA MCP 25 项单测 · 7 机器人在线仿真"]
    end

    L0 --> L1
    SENS --> VLA
    SENS --> WM
    SENS --> RUA
    CTRL --> RL
    CTRL --> VLA
    ENG --> WM
    ENG --> RUA
    RL --> LEGGED
    VLA --> ARM
    VLA --> MOB
    WM --> ARM
    RUA --> MOB
    RUA --> LAB
    L1 --> LEGGED
    L1 --> MOB
```

## 🚀 最新前沿与旗舰专题精选

| 旗舰专题 | 核心亮点与验证边界 | 直达入口 |
| :--- | :--- | :--- |
| **RUA & Agentic Robotics 全栈专题** | 理论第 0–4 章系统梳理从 VLA 到 RUA、低延迟运行时、`Building / Evolving` 与 **ROS 2 原生 MCP 桥接**；配套纯 Python 3 零依赖机械臂沙盒，代码仓实测 **25 项确定性单测**、10 场景故障对照、制动距离限速、`UNKNOWN_STATE` 隔离与声明式 Policy Graph | [理论导览](docs/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [纯 CPU 沙盒](docs/practices/robot-arm/rua-mcp-sandbox/index.md) |
| **VLA 14 章与端侧三频异步部署** | 从 RT-1/2、OpenVLA、ACT、Diffusion Policy、π₀–π₀.₇ 与 RTC，延伸至第 13 章 **Agent 1 Hz / VLA 50 Hz / PD 500 Hz**（外加 MCU 10–20 kHz）无锁三缓冲 SPSC 解耦与四级降级架构，以及第 14 章 **SmolVLA / OpenVLA-OFT / GR00T N1** 开源基座横评 | [VLA 导读](docs/foundations/vla/vla-intro.md) · [第 13 章三频架构](docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [第 14 章开源横评](docs/foundations/vla/14.open-weights-vla-and-humanoid-models.md) |
| **生成式视频世界模型与 3DGS Real-to-Sim** | 对比潜空间 RSSM（DreamerV3 / CarDreamer）、动作条件视频扩散与 JEPA；剖析非光滑接触下的五类物理幻觉与视觉指标失灵，拆解 3DGS 视觉渲染层与刚体物理层双引擎对齐管线 | [世界模型导读](docs/foundations/world-model/0.intro.md) · [视频与 3DGS 对齐](docs/foundations/world-model/4.video-world-models-and-real2sim.md) |
| **视触觉感知与灵巧手操作** | 拆解 GelSight / DIGIT 光学视触觉成像、光度立体法向量与泊松高度重建、滑移检测、力位混合 / 阻抗控制切换，以及多指灵巧手逆运动学重定向；衔接传感器标定 1–4 章与 sim2real | [视触觉与灵巧手](docs/foundations/perception/tactile-and-dexterous-manipulation.md) · [标定与 sim2real](docs/foundations/perception/1.sensor-calibration-sim2real.md) |
| **具身数据飞轮与开源评测基准** | 升级自模仿学习专题：系统拆解 LeRobotDataset `Parquet + MP4` 三层布局、`delta_timestamps` 窗口、UMI vs 主从遥操作对比、多源混训配方、开源评测基准横向对照与防过拟合清单 | [数据飞轮全景](docs/practices/robot-arm/imitation-learning/placeholder.md) · [SO-101 + LeRobot](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) |
| **移动操作（SLAM / Nav2 / VLN / 全身协同）** | 四层技术演进全景：SLAM Toolbox + Costmap + Nav2 自主导航、VLN 开放词表语义导航、**纯 CPU 语义拓扑规划与防死循环沙盒（12 项单测）**、逆可达性图（IRM）停靠抓取与底盘—机械臂全身微分运动学耦合控制 | [方向总览](docs/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](docs/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](docs/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN 拓扑沙盒](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [协同操作](docs/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **四足 Sim2Sim / Sim2Real 与 CPU 步态搜索** | 打通 Isaac Lab / MJX / SB3 → MuJoCo / 官方部署栈 / 浏览器 WASM 的跨引擎接口对齐与五阶段真机验收清单；配套纯 CPU 31 维傅里叶 CPG + CMA-ES 步态搜索与执行器扰动压测 | [Sim2Sim 指南](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real 指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [CPU 步态搜索](docs/practices/quadruped/servo-gait-cmaes/index.md) |

<a id="精选实战-demo"></a>

## 🎬 精选实战 Demo

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Unitree G1 12-DoF 人形机器人在 MuJoCo 中行走并抵抗 0.55 m/s 侧向推撞" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · 12-DoF 人形运控</a></b><br/>LSTM 步态 · Sim2Sim 与 0.55 m/s 抗推撞恢复</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="MicroDuck 小黄鸭双足稳定行走回放" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · 双足稳定行走</a></b><br/>mjlab + MuJoCo Warp · GPU 并行 PPO（ROCm / CUDA）</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Flamingo 两轮足机器人在 Isaac Lab 中并行仿真" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · 两轮足并行训练</a></b><br/>Isaac Lab · 动态平衡与 PPO / CaT 控制</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="CS123 四足视觉感知与闭环追球" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">从 0 到 1 搭建四足机器人</a></b><br/>MuJoCo + RL 步态 + 视觉闭环追球</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Quaddle 四舵机机器人基于 SmolVLA 执行视觉语言端到端导航" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/quaddle/index.md">Quaddle · SmolVLA 端到端导航</a></b><br/>10 GB 显存复现 · 视觉语言控制与 CPG 步态</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="AMD ROCm 平台上的 Pupper 四足速度指令跟踪演示" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/pupper-control/intro.md">AMD ROCm · 四足运控实战</a></b><br/>Radeon GPU 原生加速 · 速度指令跟踪实测</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="π0.5 + RECAP 在 LIBERO 中执行长时程操作并输出价值曲线" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · 长时程 VLA</a></b><br/>LIBERO 评测 · 价值模型与 RL 后训练</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT 在 ALOHA 仿真中完成双臂方块交接" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · ALOHA 双臂交接</a></b><br/>动作分块模仿学习 · MuJoCo 闭环评测</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="ReBot-Act 机械臂 ACT 策略真机抓取与放置" />
      <br/><sub><b>ReBot-Act · 真机视觉模仿学习</b><br/>真实机械臂 · 方块抓取与放置</sub>
    </td>
  </tr>
</table>

> 更多四足、双足、机械臂与 AMD ROCm 实战请浏览 **[项目实战目录 →](https://datawhalechina.github.io/dive-into-embodied-ai/practices)**；无需配置环境即可在 **[在线仿真 →](https://datawhalechina.github.io/dive-into-embodied-ai/simulation)** 试玩 Unitree Go2、Unitree G1 / H1 / H1-2 人形、Pupper v3、MicroDuck 与 Quaddle（7 款机器人），切换 4 大物理场景与 4 套 360° 全景背景并体验实时外力推撞恢复。

<a id="内容大纲"></a>

## 🗂️ 内容大纲

教程按网站顶部的四个栏目组织，推荐在网页版阅读以获得全文搜索、交互演示与一键复制 Markdown：

| 栏目 | 适合什么时候看 | 核心内容 | 入口 |
| :--- | :--- | :--- | :--- |
| **🧭 具身导论** | 刚入门，先建全局地图 | 什么是具身智能、发展脉络、技能与载体、核心挑战、技术栈、就业岗位、路线图与领域资源 | [开始阅读](https://datawhalechina.github.io/dive-into-embodied-ai/docs/introduction/intro) · [本地目录](docs/introduction/intro.md) |
| **📐 理论基础** | 带着问题查原理、补底座 | 大脑（RL / VLA 14 章 / 世界模型 / RUA 0–4 章）、小脑（控制器 1–8）、感官（VLM / 感知标定 / 视触觉）、工程（仿真 / ROS 2 / 机械结构 / CAN & MCU） | [理论目录](https://datawhalechina.github.io/dive-into-embodied-ai/foundations) · [技能树](docs/foundations/intro.md) |
| **🛠️ 项目实战** | 跑通代码、解决真实问题 | **RUA MCP 纯 CPU 沙盒**、**具身数据飞轮**、Unitree G1 人形、四足（CS123 / Go2 MJX / Quaddle / CPU 步态搜索 / Sim2Sim & Sim2Real）、双足与轮腿（MicroDuck / Flamingo）、**移动操作（SLAM / Nav2 / VLN / 协同）**、机械臂与 VLA、SO-101 与 AMD ROCm | [项目目录](https://datawhalechina.github.io/dive-into-embodied-ai/practices) · [实战总览](docs/practices/intro.md) |
| **🎮 在线仿真** | 零配置直接上手体验 | Go2 / G1・H1・H1-2 人形 / Pupper v3 / MicroDuck 强化学习行走与外力推撞测试、Quaddle 连续步态与 46 项技能（见 [模型库说明](simulation/README.md)） | [立即体验](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) |

<details open>
<summary>重点章节与全量实战直达链接</summary>

- **具身导论与路线图**：[1. 什么是具身智能](docs/introduction/1.what-is-embodied-ai.md) · [2. 发展脉络](docs/introduction/2.history.md) · [3. 机器人的技能](docs/introduction/3.tasks-and-skills.md) · [4. 具身智能的载体](docs/introduction/4.embodiments.md) · [5. 核心挑战](docs/introduction/5.challenges.md) · [6. 技术栈](docs/introduction/6.tech-stack.md) · [7. 就业岗位](docs/introduction/7.careers.md) · [领域资源](docs/introduction/resources/index.md) · [具身智能路线图](docs/overview/embodied-ai-roadmap.md)
- **理论基础（大脑与前沿）**：[强化学习](docs/foundations/rl-for-robotics/1.intro.md) · [VLA 大模型（1–14 章）](docs/foundations/vla/vla-intro.md) · [端侧三频异步架构](docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [开源 VLA 横评](docs/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [世界模型导读](docs/foundations/world-model/0.intro.md) · [视频模型与 3DGS Real-to-Sim](docs/foundations/world-model/4.video-world-models-and-real2sim.md) · [RUA 与 Agentic Robotics（0–4 章）](docs/foundations/agentic-robotics/0.intro.md) · [ROS 2 原生 MCP 桥接](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md)
- **理论基础（控制、感知与工程）**：[控制器（1–8 章）](docs/foundations/controllers/intro.md) · [VLM 与视觉](docs/foundations/vlm/0.intro.md) · [定位与触觉感知总览](docs/foundations/perception/placeholder.md) · [传感器标定与 sim2real（1–4 章）](docs/foundations/perception/1.sensor-calibration-sim2real.md) · [视触觉与灵巧手操作](docs/foundations/perception/tactile-and-dexterous-manipulation.md) · [仿真工具](docs/foundations/simulation/1.intro.md) · [ROS 2 基础](docs/foundations/robotics-and-ros2/0.intro.md)（[配套代码](codes/foundations/robotics-and-ros2/README.md)） · [机械结构入门](docs/foundations/hardware/placeholder.md) · [物理安全工程与故障树分析](docs/foundations/hardware/2.physical-safety-and-fault-trees.md) · [CAN 与 MCU 通信](docs/foundations/communication/can-mcu.md)
- **人形与双足**：[Unitree G1 人形运控实战（4 篇）](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL & 跳墙课程](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo 两轮足（7 篇）](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [双足动态平衡与抗扰](docs/practices/humanoid/balance-control/placeholder.md) · [人形全身运动跟踪](docs/practices/humanoid/motion-tracking/placeholder.md) · [双足与人形高层任务规划](docs/practices/humanoid/task-planning-demo/placeholder.md)
- **四足与移动操作**：[CS123 四足（8 章）](docs/practices/quadruped/cs123/0.intro.md) · [CPU 步态搜索与执行器扰动压测](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 运控 MJX（ROCm / CUDA）](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle 全栈课程（控制 · VLA · Harness）](docs/practices/quadruped/quaddle-mujoco/index.md) · [petoi at family](docs/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim 验证指南](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real 工程部署指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [移动操作总览](docs/practices/mobile-manipulation/placeholder.md)（[SLAM / Nav2](docs/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](docs/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN 拓扑规划沙盒（12 项单测）](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [协同操作](docs/practices/mobile-manipulation/mobile-manip-demo/placeholder.md)）
- **机械臂、VLA 与 AMD 专区**：[RUA 机械臂 MCP 沙盒（25 项单测）](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [双臂协同阻抗与内力沙盒（11 项单测）](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [具身数据飞轮与开源评测基准](docs/practices/robot-arm/imitation-learning/placeholder.md) · [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [ACT 双臂](docs/practices/vla/act/index.md) · [ROS 2 机械臂控制](docs/practices/robot-arm/ros2-arm-control/placeholder.md) · [LeRobot + SO-101 真机](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [AMD ROCm 专区](docs/practices/amd/intro.md)

</details>

<a id="组队学习"></a>

## 👥 组队学习

Datawhale 会围绕本教程定期组织公开组队学习与共学打卡，每期路线、导读与资料会陆续沉淀到仓库中。

- **获取开营通知**：可先 **Star / Watch** 本仓库，或关注文末 **Datawhale 公众号**获取最新一期报名信息。
- **现在就开始自学**：直接按上方三步路线或硬件门槛表推进，遇到问题或想建议新专题，欢迎在 [GitHub Issues](https://github.com/datawhalechina/dive-into-embodied-ai/issues) 交流。

<a id="本地预览"></a>

## 💻 本地预览

```bash
sh local-build.sh
```

打开终端显示的地址即可预览，按 `Ctrl+C` 停止。详细说明见[贡献指南](CONTRIBUTING.md#本地预览)。

<a id="star-history"></a>

## ⭐ Star 曲线

<p align="center">
  <a href="assets/star-history.svg">
    <img src="assets/star-history.svg" width="900" alt="Dive into Embodied AI Star History Chart" />
  </a>
</p>

<a id="如何贡献"></a>

## 🙌 如何贡献

欢迎任何形式的参与——无论你是刚入门的读者，还是有仿真、算法或真机经验的开发者：

- **纠错与建议**：发现公式、代码、链接错误或表述不清，欢迎直接提 [Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) 或发起 PR。
- **补充教程与实战**：欢迎认领待扩充专题，或提交新的仿真实验、论文复现、真机部署案例与在线仿真模型。
- **完善多语言翻译**：协助同步英文（`i18n/en/`）与意大利语（`i18n/it/`）译文。

### 提交流程

1. Fork 本仓库并克隆到本地，按 [贡献指南](CONTRIBUTING.md) 安装 Git LFS 并拉取大文件（`git lfs install && git lfs pull`）。
2. 使用 `.nvmrc` 指定的 Node.js 版本，运行 `sh local-build.sh` 或 `npm run dev` 本地预览修改。
3. 新增位图请转为 WebP（`npm run assets:webp`），提交前运行 `npm run assets:webp:check` 与 `npm run build` 确保构建和检查通过。
4. 向 `master` 分支发起 Pull Request，简要说明改动内容与验证结果；完整规范与环境配置见 [CONTRIBUTING.md](CONTRIBUTING.md)。

<a id="贡献者名单"></a>

## 🤝 贡献者名单

### 核心贡献者

* 江季 [@johnjim0816](https://github.com/johnjim0816)，[蘑菇书](https://github.com/datawhalechina/easy-rl)作者，强化学习算法研究员。
* 黄潇 [@huang-xiao-01](https://github.com/huang-xiao-01)，同济大学毕业，智驾算法工程师。
* 孙成超 [@scchy](https://github.com/scchy)，Quaddle VLA 导航训练与仿真教程贡献者。

### 其他贡献者

* 康博 [@bokang-ugent](https://github.com/bokang-ugent)，nobl.ai 联合创始人 & 比利时根特大学访问教授。
* 罗如意 [@ruyiluo](https://github.com/ruyiluo)，智能汽车竞赛国奖 & FunRec 开源项目负责人。
* YirongZheng [@Yirzzzz](https://github.com/Yirzzzz)，LIBERO 长时程任务上的 RECAP 复现与奖励函数可视化贡献者。
* Ariestar [@Ariestar](https://github.com/Ariestar)，MDP 章节公式排版与 Docusaurus 提示块修复贡献者。

<a id="关注我们"></a>
<a id="合作联系"></a>

## 🤝 合作联系

**合作联系微信号**：`HeZiJun0816`

<table align="center">
  <tr>
    <th align="center" scope="col" width="50%">微信交流群</th>
    <th align="center" scope="col" width="50%">Datawhale 公众号</th>
  </tr>
  <tr>
    <td align="center" valign="middle">
      <a href="assets/wechat-group.webp">
        <img src="assets/wechat-group.webp" width="280" alt="具身交流群微信入群二维码，点击查看原图" />
      </a>
    </td>
    <td align="center" valign="middle">
      <img src="https://raw.githubusercontent.com/datawhalechina/pumpkin-book/master/res/qrcode.jpeg" width="180" height="180" alt="Datawhale 微信公众号二维码" />
    </td>
  </tr>
  <tr>
    <td align="center"><p align="center">扫码交流具身智能学习与实践</p></td>
    <td align="center"><p align="center">扫码关注 Datawhale 公众号。</p></td>
  </tr>
</table>

若群二维码过期，请添加上述微信咨询入群。

<a id="license"></a>

## 📄 LICENSE

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="知识共享许可协议" style="border-width:0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a><br />本作品采用<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/">知识共享署名-非商业性使用-相同方式共享 4.0 国际许可协议</a>进行许可。
