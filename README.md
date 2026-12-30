<div align="center">
  <img src="static/img/embodied-ai-learning.webp" width="100%" alt="机器人学习工作台：仿真、机械臂、四足和人形机器人" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>具身智能入门与全栈工程实践开源教程 · 零配置浏览器实验室 × 纯 CPU 沙盒 × 三语同步</b></p>

<p align="center">
  <b>中文</b> · <a href="README.en.md" lang="en">English</a> · <a href="README.it.md" lang="it">Italiano</a>
</p>

<!-- Hero CTA: for-the-badge primary navigation -->
<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/"><img alt="互动首页" src="https://img.shields.io/badge/%E4%BA%92%E5%8A%A8%E9%A6%96%E9%A1%B5-OPEN%20SITE-0066cc?style=for-the-badge" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/labs"><img alt="交互游乐场 18 个实验室" src="https://img.shields.io/badge/%E4%BA%A4%E4%BA%92%E6%B8%B8%E4%B9%90%E5%9C%BA-18%20LABS-6d28d9?style=for-the-badge" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/simulation"><img alt="3D 在线仿真 7 款机器人" src="https://img.shields.io/badge/3D%20%E5%9C%A8%E7%BA%BF%E4%BB%BF%E7%9C%9F-7%20ROBOTS-0f766e?style=for-the-badge" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/foundations"><img alt="理论技能树" src="https://img.shields.io/badge/%E7%90%86%E8%AE%BA%E6%8A%80%E8%83%BD%E6%A0%91-FOUNDATIONS-2563eb?style=for-the-badge" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/practices"><img alt="项目实战" src="https://img.shields.io/badge/%E9%A1%B9%E7%9B%AE%E5%AE%9E%E6%88%98-PRACTICES-c2410c?style=for-the-badge" /></a>
</p>

<!-- Telemetry matrix: compact flat-square badges -->
<p align="center">
  <a href="#内容大纲"><img alt="中英意三语支持" src="https://img.shields.io/badge/i18n-%E4%B8%AD%E6%96%87%20%7C%20EN%20%7C%20IT-0f766e?style=flat-square" /></a>
  <a href="#内容大纲"><img alt="中文源文档 221 篇" src="https://img.shields.io/badge/Docs-221-2563eb?style=flat-square" /></a>
  <a href="#零配置浏览器交互实验室"><img alt="交互实验室 18 个组件" src="https://img.shields.io/badge/Interactive%20Labs-18-7c3aed?style=flat-square" /></a>
  <a href="#纯-cpu-可复现-python-沙盒矩阵"><img alt="纯 CPU 零依赖沙盒 13 套 177 项单测" src="https://img.shields.io/badge/CPU%20Sandboxes-13%20Suites%20%C2%B7%20177%20Tests-334155?style=flat-square" /></a>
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
> **⚡ 零配置直达：[打开 /labs 交互游乐场（18 个组件） →](https://datawhalechina.github.io/dive-into-embodied-ai/labs)** ｜ **🎮 [7 款机器人 3D 在线仿真 →](https://datawhalechina.github.io/dive-into-embodied-ai/simulation)** ｜ **🧭 [30 秒选路线 →](https://datawhalechina.github.io/dive-into-embodied-ai/#learning-paths)** ｜ **💻 [13 套纯 CPU 沙盒 · 177 项单测 →](#纯-cpu-可复现-python-沙盒矩阵)** ｜ **📘 [Quaddle 46 技能互动课（另附） →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/quaddle-mujoco#live-demo)**

<a id="全新互动官网导览"></a>

## ✨ 全新互动官网导览

改版后的官网不再是静态文档目录，而是**打开即玩、边拖边学的具身智能工程实验台**：

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <b>🕹️ 首屏三模式物理微沙盒舞台</b><br/>
      <code>IK+CBF</code> · <code>LIPM</code> · <code>仿真回放</code><br/><br/>
      不用登录或安装任何环境，在首页首屏直接切换三大模式：<br/>
      • <b>拖动抓目标（IK+CBF）</b>：实时纯 CPU 双连杆逆运动学（<code>L1=0.62 m</code> / <code>L2=0.50 m</code>）与可开关 CBF 安全围栏（<code>R+m=0.22 m</code>）绕障抓环<br/>
      • <b>推一下人形（LIPM）</b>：G1 / MicroDuck 双尺度倒立摆，拖拽施加冲量观察瞬时捕获点（DCM）与迈步救回<br/>
      • <b>3D 仿真预览</b>：Unitree G1、MicroDuck 与 ACT 双臂的 <b>MuJoCo 仿真回放</b>（非真机实拍）<br/><br/>
      <a href="https://datawhalechina.github.io/dive-into-embodied-ai/"><b>前往首屏试玩 →</b></a>
    </td>
    <td width="50%" valign="top">
      <b>🧭 30 秒交互式路线测验</b><br/>
      <code>4 背景</code> × <code>5 硬件</code> × <code>5 目标</code> → <code>6 条主线</code><br/><br/>
      勾选当前背景方向、可用硬件条件（仅浏览器 / 纯 CPU / NVIDIA 显卡 / AMD 云算力 / 已有真机）与目标机器人，按<b>浏览器本地确定性规则</b>实时打分，生成 3 步学习主线与 2 条备选方案，支持键盘方向键操作与本地进度恢复。<br/><br/>
      <a href="https://datawhalechina.github.io/dive-into-embodied-ai/#learning-paths"><b>测测我的路线 →</b></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>🧩 非对称 Bento 旗舰项目墙（5 档硬件筛选）</b><br/>
      <code>全部</code> · <code>浏览器零配置</code> · <code>纯 CPU</code> · <code>单卡 GPU</code> · <code>真机</code><br/><br/>
      首页精选实战采用 <b>4 张旗舰 Bento 展卡 + 3 张「仿真回放」海报卡（明确标注非真机实拍）+ 18 张工程沙盒与专题手册卡</b>，按 5 档硬件门槛即时过滤；配合 <b><code>/foundations</code> 理论技能树与 <code>/practices</code> 实战中心</b>，快速按主题与硬件定位缺口。<br/><br/>
      <a href="https://datawhalechina.github.io/dive-into-embodied-ai/foundations"><b>浏览技能树 →</b></a> · <a href="https://datawhalechina.github.io/dive-into-embodied-ai/practices"><b>进入实战中心 →</b></a>
    </td>
    <td width="50%" valign="top">
      <b>🏆 /labs 游乐场探索打卡与 6 枚成就徽章</b><br/>
      <code>18 个即点即玩组件</code> · <code>localStorage 本地保存</code><br/><br/>
      一站聚合五大主题全部 18 个交互组件（安全闯关 3 + VLA 大脑 3 + 物理与平衡 7 + 导航感知 2 + 强化学习 3），支持关键词搜索、三维筛选与<b>「随机开玩一局」</b>；点开自动打卡并解锁 <b>6 枚本地成就徽章</b>（初次点火 / 安全守门员 / 大脑驯兽师 / 平衡大师 / 寻路先锋 / 游乐场全通），隐私模式自动降级。<br/><br/>
      <a href="https://datawhalechina.github.io/dive-into-embodied-ai/labs"><b>打开 /labs 游乐场 →</b></a>
    </td>
  </tr>
</table>

<a id="项目定位"></a>

## 🎯 项目定位

一套面向入门与工程进阶的具身智能开源教程：围绕机器人在真实世界中完成**感知—决策—控制**闭环，系统串联 VLM 多模态底座与感知标定/视触觉、经典控制（1–9 章，含 Pinocchio / Crocoddyl / cuRobo）与强化学习、VLA 1–23 章（含双臂与全身、人类视频与跨本体、视触觉与力感知、可变形物体操作、空间推理型 VLA 与新一代开源基座、RL 后训练前沿、3D 空间表征/跨本体扩散与长程记忆 VLA、自适应动作分块与异步实时纠偏 VLA、推理加速/量化压缩与投机解码前沿）及端侧三频部署、世界模型 0–8 章（含综述地图、视频与 3DGS Real-to-Sim、物理评测、WAM / V-JEPA 2-AC、RL 仿真器/评测代理与 3DGS 渲染迁移/开放词表 3D 场景图）、RUA（Robot-Use Agent）0–9 章（含 ROS 2 MCP 桥接、多机协同编排、Code as Policies / MOKA / ReKep 约束规划、实时 Harness/RUABench、安全对齐/抗越狱护栏/CBF 与失败检测/因果归因/不确定性对齐）、仿真引擎 1–7 章（含 GPU 选型、Newton 可微多求解器与 VLABench/RoboMME/RoboChallenge 评测基准）与硬件生态/物理安全工程（1–3 章），并通过零配置浏览器交互实验室、纯 CPU 可复现沙盒、GPU 并行训练与真机指南，把原理落到可运行、可验证的代码上（全站共 **221** 篇中文源文档，其中 **165** 篇已译英文、**143** 篇已译意大利语；**56** 篇仅中文、**22** 篇仅中英）。

<a id="新手入门"></a>

## 🧭 新手入门

具身智能跨学科、模块多，**不必等所有理论都学完再动手**，建议按下面三步循序推进：

1. **先建学习地图**：快速浏览 [具身导论](docs/introduction/intro.md) 与焕新的 [具身智能技术路线全景图](docs/overview/embodied-ai-roadmap.md)（含 **L0–L3 分层架构全景图、四档硬件门槛渐进路径与核心专题速查表**），或直接在 [官网 30 秒路线测验](https://datawhalechina.github.io/dive-into-embodied-ai/#learning-paths) 匹配个人主线。
2. **带着问题补理论**：从最感兴趣的方向切入，打开 [理论技能树](https://datawhalechina.github.io/dive-into-embodied-ai/foundations) 查漏补缺，遇到异常直接对照 [具身策略调试与失效诊断手册](docs/overview/embodied-debugging-playbook.md)。
3. **用实战解决真问题**：选一个 [项目实战](https://datawhalechina.github.io/dive-into-embodied-ai/practices) 在纯 CPU 沙盒、仿真或真机中跑通闭环，在复现、调参与排错中解决实际工程问题。

### 按硬件门槛分层直达

| 硬件门槛 | 推荐切入路径 | 代表入口 |
| :--- | :--- | :--- |
| **浏览器零配置**（无需安装环境） | 打开即玩 **18 个交互实验室组件**（12 三语 UI + 6 仅中文 UI）：含 7 款机器人 MuJoCo WASM 在线仿真、安全围栏/CBF-QP/安全包络、VLA 动作分块与三频时序、ReKep 2D、LIPM/SysID/双臂阻抗、VLN 拓扑、CS123 PD/FK/IK、外参标定、DQN 可视化、CartPole Pyodide 与 MicroDuck 互动课（另附 Quaddle 46 技能互动课） | [/labs 游乐场](https://datawhalechina.github.io/dive-into-embodied-ai/labs) · [18 实验室速览表](#零配置浏览器交互实验室) · [3D 在线仿真](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) · [Quaddle 互动课](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/quaddle-mujoco#live-demo) |
| **纯 CPU 零 / 轻依赖**（任意笔记本） | 约 40 秒内跑通 13 套纯标准库沙盒（177 项单测）验证契约/约束/安全包络/CBF-QP/异步 RUA 时延/MPC-MPPI 避障/力学/布料/拓扑/全身协同 IK/平衡/时钟与外参标定/执行器 SysID，或用轻依赖 MuJoCo + NumPy 跑步态搜索与扰动压测 | [纯 CPU 沙盒矩阵](#纯-cpu-可复现-python-沙盒矩阵) · [Quaddle 路线 A](docs/practices/quadruped/quaddle-mujoco/robot-harness.md) · [具身排错手册](docs/overview/embodied-debugging-playbook.md) |
| **单卡 GPU**（CUDA / AMD ROCm） | 微调端侧 VLA、训练双臂模仿学习与 GPU 并行腿足/人形 RL 策略 | [Quaddle SmolVLA](docs/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT 双臂](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [GPU 仿真选型](docs/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton 与评测基准](docs/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [AMD ROCm 专区](docs/practices/amd/intro.md) |
| **真机部署与系统集成** | 核算执行器/总线与物理安全（STO / 故障树），选型开源灵巧手/双臂/低成本人形本体，对齐关节零位与延迟预算，打通 ROS 2 MCP 与分级急停验收 | [执行器与总线](docs/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [物理安全与 FTA](docs/foundations/hardware/2.physical-safety-and-fault-trees.md) · [开源本体生态](docs/foundations/hardware/3.open-source-hardware-ecosystem.md) · [SO-101 + LeRobot](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [OpenCat 串口桥接](docs/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Sim2Real 指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

<a id="零配置浏览器交互实验室"></a>

## 🧪 零配置浏览器交互实验室

无需安装 Python、CUDA 或 MuJoCo，打开 **[/labs 交互游乐场](https://datawhalechina.github.io/dive-into-embodied-ai/labs)** 即可一站式启动全部 **18 个浏览器交互实验室组件**（**安全闯关 3 + VLA 大脑 3 + 物理与平衡 7 + 导航感知 2 + 强化学习 3 = 18**；其中 **12 个三语 UI + 6 个仅中文 UI**），并与 `src/components/LabsArcade/data.ts` 严格 1:1 对齐。

| 主题 | 实验室与组件名 | UI 语言 | 难度 | 核心实验内容 | 在线直达 | 本地源码文档 |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| 🛡️ **安全闯关** (3) | **RUA 安全围栏演示台** (`RuaSafetyPlayground`) | 三语 UI | 入门 | 对比 `naive` vs `harness` 安全围栏，注入丢包超时、旧帧与定位漂移，观察制动限速、`UNKNOWN_STATE` 隔离与自恢复 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/rua-mcp-sandbox#interactive-playground) | [RUA MCP 沙盒](docs/practices/robot-arm/rua-mcp-sandbox/index.md) |
| 🛡️ **安全闯关** | **CBF-QP 安全滤波台** (`CbfSafetyFilterPlayground`) | 三语 UI | 进阶 | 1:1 镜像 100 Hz 2D CBF-QP 滤波求解器：调 `α`（含 `α·Δt ≤ 1` 告警）、`u_max`、障碍几何与漂移 `d`，联动半空间可行域、双障碍死锁与绕行逃逸开关 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/cbf-safety-filter-sandbox#interactive-playground) | [CBF-QP 沙盒](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) |
| 🛡️ **安全闯关** | **物理安全包络与碰撞能量台** (`SafetyEnvelopePlayground`) | 三语 UI | 进阶 | 1:1 镜像 100 Hz 安全包络仿真器：6 组预设，联动速度/质量/接触面积/缓冲刚度与帧龄，对比夹挤与压强越界、SSM 分解与 40 ms 抱闸滞后 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) | [安全包络沙盒](docs/practices/robot-arm/safety-envelope-sandbox/index.mdx) |
| 🧠 **VLA 大脑** (3) | **Action Chunking 与 RTC 平滑台** (`ActionChunkingPlayground`) | 三语 UI | 进阶 | 拖动推理延迟 `d`、执行地平线 `s` 与导引参数 `β`，同轴对比硬切换跳变、接缝 Inpainting 与 RTC 异步平滑轨迹 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/foundations/vla/rtc_realtime_execution#action-chunking-playground) | [VLA 第 10 章 RTC](docs/foundations/vla/10.rtc_realtime_execution.md) |
| 🧠 **VLA 大脑** | **端侧三频时序与降级模拟器** (`TriRateTimelinePlayground`) | 三语 UI | 深入 | 可视化 `Agent 1 Hz / VLA 50 Hz / PD 500 Hz` 无锁三缓冲 SPSC 时序、推理抖动与 `L0–L3` 四级安全降级状态机 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#interactive-timeline-playground) | [VLA 第 13 章三频](docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) |
| 🧠 **VLA 大脑** | **ReKep 2D 关系约束与绕障台** (`RekepConstraintPlayground`) | 三语 UI | 深入 | 1:1 镜像阻尼 LM 求解器：对比弦隧穿拒收与段中点防隧穿约束、切换 `straight_only` vs `multi_init` 并回放迭代快照 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) | [ReKep 2D 沙盒](docs/practices/robot-arm/rekep-constraint-sandbox/index.mdx) |
| ⚙️ **物理与平衡** (7) | **7 款机器人 MuJoCo WASM 在线仿真** ★ (`SimulationLab`) | 三语 UI | 入门 | 免安装操控 `Quaddle` / `Pupper v3` / `MicroDuck` / `Go2` / `G1` / `H1` / `H1-2`（`0.15 m`–`1.80 m`），4 大物理场景、4 套全景背景与实时外力推撞恢复 | [独立页 →](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) | [仿真导论](docs/foundations/simulation/1.intro.md) · [模型库](simulation/README.md) |
| ⚙️ **物理与平衡** | **LIPM + Capture Point 平衡台** (`LipmBalancePlayground`) | 三语 UI | 进阶 | 切换 G1 / MicroDuck 尺度与推力冲量，实时观察瞬时捕获点（DCM）、非对称足底边界、有界 CMP 髋策略与多步捕获恢复 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/humanoid/balance-control/lipm-sandbox#interactive-playground) | [LIPM 抗推沙盒](docs/practices/humanoid/balance-control/lipm-sandbox.md) |
| ⚙️ **物理与平衡** | **QDD 执行器 SysID 标定台** (`SysidActuatorPlayground`) | 三语 UI | 深入 | 1:1 镜像 1-DoF 执行器 SysID 沙盒：调滞后 `d_ticks`、库仑摩擦 `τ_c` 与岭回归 `λ`，检视延迟 RMSE 谷底、`κ` 条件数仪表与留出波形对照 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground) | [SysID 执行器沙盒](docs/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) |
| ⚙️ **物理与平衡** | **双臂协同阻抗与内力演示台** (`BimanualImpedancePlayground`) | 三语 UI | 深入 | 1:1 镜像 500 Hz 6-DoF 闭链沙盒：7 组预设，调内力目标/摩擦系数与外力脉冲，检视库伦摩擦锥、零空间内力钳位与 `m/mm` 缩放不变性 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) | [双臂阻抗沙盒](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) |
| ⚙️ **物理与平衡** | **PD / PID 闭环控制实验室** (`PdPlayground`) | 仅中文 UI | 入门 | 从执行器、齿轮传动到 PID 悬停、单关节机械臂与积分饱和，实时调 `Kp / Ki / Kd` 观察响应曲线与误差 | [独立页 →](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/pd-playground) | [CS123 第 1 章](docs/practices/quadruped/cs123/1.pid-control.mdx) |
| ⚙️ **物理与平衡** | **FK 正运动学实验室** (`FkPlayground`) | 仅中文 UI | 入门 | 拖动 3-DoF 平面臂关节角，理解位姿、齐次变换、工作空间散点与雅可比矩阵 | [独立页 →](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/fk-playground) | [CS123 第 2 章](docs/practices/quadruped/cs123/2.forward-kinematics.md) |
| ⚙️ **物理与平衡** | **IK 逆运动学实验室** (`IkPlayground`) | 仅中文 UI | 进阶 | 拖动目标点观察解析解与 DLS 阻尼最小二乘数值逆解、奇异位形及轨迹跟踪误差 | [独立页 →](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/ik-playground) | [CS123 第 3 章](docs/practices/quadruped/cs123/3.inverse-kinematics.md) |
| 🧭 **导航感知** (2) | **VLN 拓扑规划防死循环台** (`VlnTopoPlayground`) | 三语 UI | 进阶 | 5 组室内图 × 3 种策略单步回放，点击或按键实时封路/解封走廊，对比 Dijkstra 绕行、候选隔离与诚实停机判据 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) | [VLN 拓扑沙盒](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) |
| 🧭 **导航感知** | **传感器外参在线标定实验** (`SensorCalibrationPlayground`) | 仅中文 UI | 进阶 | 把相机外参偏航误差映射到机械臂、移动车与四足任务误差，调节增益观察重投影残差与收敛验收 | [独立页 →](https://datawhalechina.github.io/dive-into-embodied-ai/perception/sensor-calibration-playground) | [标定与 sim2real](docs/foundations/perception/1.sensor-calibration-sim2real.md) |
| 🎯 **强化学习** (3) | **DQN 价值迭代可视化** (`DqnViz`) | 仅中文 UI | 入门 | 在 5×5 网格中运行训练与评估，直观观察 Q 值热力图、经验回放池、`ε`-贪婪探索与 TD 损失曲线 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/foundations/rl-for-robotics/dqn) | [RL 第 6 章 DQN](docs/foundations/rl-for-robotics/6.dqn.mdx) |
| 🎯 **强化学习** | **CartPole-v1 浏览器 Python** (`CartPolePyodide`) | 三语 UI | 入门 | 通过 Pyodide 在浏览器直接运行 Gymnasium 风格的 CartPole 倒立摆 `reset/step` 交互循环 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/foundations/simulation/gymnasium) | [仿真第 4 章 Gymnasium](docs/foundations/simulation/4.gymnasium.mdx) |
| 🎯 **强化学习** | **MicroDuck 奖励与训练互动课** (`MicroDuckLesson`) | 仅中文 UI | 入门 | 一站切换三大教学组件：奖励权重权衡实验、PPO 五步训练闭环演示与仿真策略回放画廊 | [打开 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/humanoid/microduck-rl) | [MicroDuck RL](docs/practices/humanoid/microduck-rl/index.md) |

> [!NOTE]
> **延伸互动课（另附，不计入 18）**：**Quaddle 46 技能互动课（`QuaddleSimulator`）** —— 基于官方 `@mujoco/mujoco` WASM 与未修改闭链 MJCF 模型，支持 `WASD` 行走、虚拟手柄与 48 步宏录制，组件 UI 已接入三语词条。为避免口径混淆，主列表严格统计 `/labs` 展厅的 **18 个实验室组件（12 三语 UI + 6 仅中文 UI）**，Quaddle 互动课作为配套延伸单独列出：
> [体验 Quaddle 46 技能互动课 →](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/quaddle-mujoco#live-demo) · [课程源码文档](docs/practices/quadruped/quaddle-mujoco/index.md)

<a id="纯-cpu-可复现-python-沙盒矩阵"></a>

## 💻 纯 CPU 可复现 Python 沙盒矩阵

所有沙盒均可直接在普通笔记本 CPU 上运行。下表**严格区分零第三方依赖（仅 Python 3 标准库，13 套共 177 项单测已在本仓实测通过）与轻依赖（需 MuJoCo + NumPy）**：

| 沙盒项目 | 依赖边界 | 单测状态 | 核心验证能力与一键复现命令 | 教程 / 源码 |
| :--- | :--- | :---: | :--- | :--- |
| **`rua-mcp-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **25 项 OK** | 20 Hz 抓放、10 场景故障对照、制动限速、`UNKNOWN_STATE` 隔离、Policy Graph 与 `--stdio` MCP：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [代码](codes/practices/robot-arm/rua-mcp-sandbox) |
| **`rekep-constraint-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **13 项 OK** | 2D `SE(2)` 刚体附着、阻尼 LM 多起点与段中点防隧穿绕障、冲突拒收、`NaN` fail-closed 与迟滞/熔断回溯监控（**亦配套网页交互台** `RekepConstraintPlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) · [代码](codes/practices/robot-arm/rekep-constraint-sandbox) |
| **`safety-envelope-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **16 项 OK** | 100 Hz 物理安全包络（SSM 闭式反解、两体碰撞力/压强与夹挤、反射惯量、减速度违背、抱闸滞后坠落与严格急停复位，**亦配套网页交互台** `SafetyEnvelopePlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) · [代码](codes/practices/robot-arm/safety-envelope-sandbox) |
| **`cbf-safety-filter-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **12 项 OK** | 100 Hz 2D 点质量速度级 CBF-QP 安全滤波（圆盘与盒边界、可选漂移与执行器饱和、闭式单约束投影与精确 2D 有效集 KKT、双障碍对称死锁与真实不可行 `fail-closed`，**亦配套网页交互台** `CbfSafetyFilterPlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/cbf-safety-filter-sandbox#interactive-playground) · [代码](codes/practices/robot-arm/cbf-safety-filter-sandbox) |
| **`async-rua-latency-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **12 项 OK** | 100 Hz 合成教学基准：串行阻塞 / 3D 卸载 / FlashRUA 风格 `QuickSpotter` 异步解耦对比，覆盖四档 $\gamma$ 时钟漂移、突发危险急停、尾部抖动隔离与帧过期 `fail-closed`：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/async-rua-latency-sandbox/index.md) · [代码](codes/practices/robot-arm/async-rua-latency-sandbox) |
| **`bimanual-impedance-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **11 项 OK** | 500 Hz 6-DoF 双臂闭链、特征长度加权伪逆 `m/mm` 缩放不变性、零空间内力钳位与单侧摩擦锥防滑救援（**亦配套网页交互台** `BimanualImpedancePlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) · [代码](codes/practices/robot-arm/bimanual-impedance-sandbox) |
| **`deformable-cloth-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **12 项 OK** | 3D 质点-弹簧布片（结构/剪切/弯曲）、双角点折叠轨迹、显式 vs 半隐式（辛）欧拉稳定性对照与过拉/能量发散/`NaN`/`Inf` 检出：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [VLA 第 18 章](docs/foundations/vla/18.deformable-object-manipulation.md) · [代码](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **`vln-topo-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **12 项 OK** | 增量信念拓扑建图、动态封路/解封、`heapq` Dijkstra、访问惩罚前沿打分、`AntiLoopVerifier` 周期成环守卫与诚实停机（**亦配套网页交互台** `VlnTopoPlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --scenario all --strategy all` | [教程](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [代码](codes/practices/mobile-manipulation/vln-topo-sandbox) |
| **`mpc-nav-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **14 项 OK** | 2D 独轮车 RK2 积分、速度/加速度硬约束、动态圆障碍预测、MPPI 软最小化（AR(1) 噪声/ESS/双峰回退）、精英保底 CEM、短视局部极小陷阱、`fail-closed` 安全停机与 `H/λ/障碍速度` 消融：`python3 -m unittest discover -s tests -v` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox.md) · [代码](codes/practices/mobile-manipulation/mpc-nav-sandbox) |
| **`sensor-sync-calib-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **15 项 OK** | 仿射时钟偏斜与 MAD/Huber 调度尖峰剔除、有界线性插值、`SE(3)`/REP-103 与 Brown-Conrady 畸变折返解析检测、`AX=XB` 可观性与 `SO(3)` 测地角距守卫：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [代码](codes/practices/mobile-manipulation/sensor-sync-calib-sandbox) |
| **`whole-body-ik-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **13 项 OK** | 平面全向底盘 + 3 连杆臂 6-DoF 全身雅可比、纯标准库 `3×3` 高斯消元与 Jacobi 特征值分解、Yoshikawa 可操作度、加权 DLS 阻尼保护、零空间关节限位回避与 $\lambda > 0$ 任务泄漏闭式恒等式：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox.md) · [代码](codes/practices/mobile-manipulation/whole-body-ik-sandbox) |
| **`lipm-capture-point-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **12 项 OK** | 精确 ZOH / RK4 对照、踝 / 有界 CMP 髋 / 多步捕获、FIFO 观测延迟 Hopf 失稳边界与静摩擦锥圆盘判据：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/humanoid/balance-control/lipm-sandbox.md) · [代码](codes/practices/humanoid/lipm-capture-point-sandbox) |
| **`sysid-actuator-sandbox`** | **零依赖**（纯 Python 3 stdlib） | **10 项 OK** | 1-DoF QDD/直流执行器 SysID（ZOH 中点对齐、饱和掩码、列归一化岭回归与 `3×3` Jacobi 条件数诊断、延迟扫描 `[0, d_max]`、欠激励拒标与留出集闭环 PD+FF 验证，**亦配套网页交互台** `SysidActuatorPlayground`）：`python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [教程](docs/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [交互台](https://datawhalechina.github.io/dive-into-embodied-ai/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground) · [代码](codes/practices/quadruped/sysid-actuator-sandbox) |
| **`servo-gait-cmaes`** | **轻依赖**（`mujoco>=3.7` + `numpy` 等） | **5 项用例** | 31 维傅里叶 CPG + 纯 NumPy CMA-ES 步态搜索，扭矩-转速衰减 / 背隙 / 压降 / RMS 热负载 100 组扰动压测：`pytest -q tests/test_servo_gait.py` · `search_gait.py` / `stress_test.py` | [教程](docs/practices/quadruped/servo-gait-cmaes/index.md) · [代码](codes/practices/quadruped/servo-gait-cmaes) |

> [!NOTE]
> **验证边界说明**：前 13 套纯标准库沙盒（共 **177 项单测**）均在 `python3 -m unittest discover` 下实测通过（合计约 `39.83 s`：除 `mpc-nav-sandbox` 外的 12 套实测 `15.75 s` + `mpc-nav-sandbox` 实测 `24.08 s`），用于确定性验证接口契约、约束优化、简化安全包络直觉、2D CBF-QP 滤波、异步 Action-Stop 调度时延对照、滚动时域 MPC/MPPI 避障、平面 6-DoF 全身 IK / 零空间协调、数值守恒、积分器稳定性、时钟偏斜/外参几何、执行器 SysID 辨识诊断、状态机与简化力学边界；`servo-gait-cmaes`（`tests/test_servo_gait.py` 含 **5 项** `pytest` 用例）需自备或复用 CS123 `.venv` 中的 MuJoCo 3.x + NumPy。纯 CPU 沙盒**不能替代**专业 PBD/XPBD/FEM 软体引擎、多刚体完整接触动力学仿真、Nav2 MPPI 生产控制器、GPU 策略训练或真机台架/认证安全 PLC/STO 安全验收。

## 🗺️ 全站学习全景图（L0–L3）

> 如需按硬件门槛推进并横向速查全站核心专题，推荐打开站内 **[具身智能技术路线全景图 →](docs/overview/embodied-ai-roadmap.md)**（含 **L0–L3 分层架构全景图、四档硬件门槛渐进路径与核心专题速查表**）及交互式 **[理论技能树 →](https://datawhalechina.github.io/dive-into-embodied-ai/foundations)**。

```mermaid
flowchart TB
    subgraph L0["L0 · 具身导论与资源枢纽"]
        INTRO["具身导论 1-7 · 领域资源（论文 / 数据 / 开源 / 工具）· 路线图 · 排错手册"]
    end

    subgraph L1["L1 · 感知、控制与工程底座"]
        SENS["VLM 0-6（三语）· 传感器标定 · 视触觉与灵巧手"]
        CTRL["控制器 1-9 · PID / LQR / MPC / 阻抗力控 / Pinocchio·Crocoddyl·cuRobo"]
        ENG["仿真引擎 1-7（含 GPU 选型 / Newton 与评测基准）· ROS 2 · 硬件生态与安全 1-3 · CAN & MCU"]
    end

    subgraph L2["L2 · 大脑决策与前沿架构"]
        RL["强化学习 RL 1-13 · HIL-SERL / RLPD · 模仿学习与速查"]
        VLA["VLA 1-23 章 · RTC / 三频异步 (10,13) · 开源横评 (14) · 双臂/跨本体/视触觉/软体/空间推理/RL 后训练/3D 与记忆/自适应分块/推理加速与量化 (15-23)"]
        WM["世界模型 0-8 · DreamerV3 / CarDreamer · 视频/3DGS Real2Sim · 物理评测 · WAM / V-JEPA 2-AC · RL 仿真器/评测代理 · 3DGS 迁移与 3D 场景图"]
        RUA["RUA 0-9 章 · 运行时与安全 · ROS 2 MCP · 多机协同 · 约束规划 · 实时 Harness/RUABench · SafeVLA/CBF · 失败归因/KnowNo"]
    end

    subgraph L3["L3 · 多载体实战、/labs 游乐场与纯 CPU 沙盒"]
        LEGGED["四足 / 双足与人形 · G1 · WBC 基座与全身遥操作/HOI 前沿 · MicroDuck / Flamingo / CS123 / Quaddle / SysID"]
        MOB["移动操作 · SLAM / Nav2 / MPC·MPPI 避障沙盒 / VLN 与基础模型前沿 / 拓扑·标定·全身 IK 沙盒 / 协同"]
        ARM["机械臂与数据飞轮 · LeRobot / MimicGen·BEHAVIOR-1K / ACT / RECAP / SO-101 / ReKep 2D / 安全包络 / CBF-QP 交互台 / 异步 RUA 时延 / 双臂阻抗交互台与布料沙盒"]
        LAB["/labs 游乐场 18 个组件（12 三语 + 6 仅中文 UI，另附 Quaddle 互动课）· 13 套零依赖沙盒（177 项单测）· CPU 步态搜索"]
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
| **RUA & Agentic Robotics 全栈专题（0–9 章）** | 理论第 0–9 章覆盖从 VLA 到 RUA、运行时与安全、`Building / Evolving`、**ROS 2 原生 MCP 桥接**、**多机协同编排/共享场景图**、**Code as Policies / MOKA / ReKep 约束规划**、**实时 Harness / RUABench 动态基准**、**安全对齐/抗越狱护栏/CBF（SafeVLA / RoboGuard / OSCBF / VLSA / AlphaAdj）** 与 **失败检测/因果归因/不确定性对齐（AHA / REFLECT / KnowNo / Guardian）**；配套纯标准库机械臂沙盒（**25 项单测**）、**ReKep 2D 约束沙盒**（13 项单测 + `RekepConstraintPlayground` 交互台）、**CBF-QP 安全滤波沙盒**（12 项单测 + `CbfSafetyFilterPlayground` 交互台）、**异步 RUA 时延沙盒**（12 项单测）、Policy Graph 与在线 `RuaSafetyPlayground` | [理论导览](docs/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [多机协同](docs/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. 约束规划](docs/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. 实时 Harness 与 RUABench](docs/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. 安全对齐与 CBF](docs/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md) · [9. 失败归因与不确定性对齐](docs/foundations/agentic-robotics/9.failure-reasoning-and-uncertainty-alignment.md) · [MCP 沙盒](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [ReKep 2D 沙盒](docs/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [CBF-QP 沙盒](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) · [异步 RUA 时延沙盒](docs/practices/robot-arm/async-rua-latency-sandbox/index.md) |
| **VLA 1–23 章与双臂/跨本体/视触觉/软体/空间推理/RL 后训练/3D 与记忆/自适应分块/推理加速前沿** | 贯通 RT-1/2、OpenVLA、ACT、Diffusion Policy、π₀–π₀.₇ 与 RTC（含 `ActionChunkingPlayground`）、第 13 章三频异步部署（含 `TriRateTimelinePlayground`）、第 14 章开源横评，拓展至 **15 双臂与全身**、**16 人类视频与跨本体**、**17 视触觉与力感知 VLA**（`Sparsh / ForceVLA / Tactile-VLA`）、**18 可变形物体操作**（SoftGym / GarmentLab / DexGarmentLab）、**19 空间推理型 VLA 与新一代开源基座**（MolmoAct / MolmoAct2、InternVLA-M1、GR00T N1.5/N1.6、WALL-OSS-0.5）、**20 VLA RL 后训练前沿**（SimpleVLA-RL / RLinf / RLinf-VLA / GRPO）、**21 3D 空间表征、跨本体扩散与长程记忆 VLA**（SpatialVLA、PointVLA、BridgeVLA / ++、RDT2、MemoryVLA / ++ / SimpleMemVLA）、**22 自适应动作分块与异步实时纠偏 VLA**（A2C2、AAC、Knowing When to Stop、GeoAAC、CA³C、VLA-Rolling）与 **23 推理加速、量化压缩与投机解码前沿**（VLA-Cache、EfficientVLA、TinyVLA、BitVLA、Spec-VLA）；配套纯标准库 **双臂阻抗沙盒**（11 项单测，含 `BimanualImpedancePlayground` 交互台）与 **布料冒烟沙盒**（12 项单测） | [VLA 导读](docs/foundations/vla/vla-intro.md) · [13 三频](docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [14 横评](docs/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [15 双臂](docs/foundations/vla/15.bimanual-and-loco-manipulation.md) · [16 跨本体](docs/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [17 视触觉](docs/foundations/vla/17.tactile-and-force-aware-vla.md) · [18 软体操作](docs/foundations/vla/18.deformable-object-manipulation.md) · [19 空间推理 VLA](docs/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [20 RL 后训练](docs/foundations/vla/20.vla-rl-post-training.md) · [21 3D 与长程记忆 VLA](docs/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [22 自适应分块与纠偏](docs/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [23 推理加速与量化](docs/foundations/vla/23.vla-inference-acceleration-and-quantization.md) · [双臂沙盒](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [布料沙盒](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **世界模型（0–8 章）、物理评测、WAM、RL 仿真器与 3DGS 场景图** | 涵盖综述地图（第 1 章仅中文）、潜空间 RSSM（DreamerV3 / CarDreamer）、动作条件视频扩散与 3DGS Real-to-Sim 双引擎对齐；第 5 章剖析互联网先验自愈幻觉误判，横评 **RoboScape / WorldEval / dWorldEval** 三层可信评测流程；第 6 章拆解世界动作模型（WAM）统一范式与 **V-JEPA 2-AC / Cosmos Policy / DreamZero**；第 7 章深剖 **DreamDojo / Ctrl-World / WoVR / GigaWorld-1 & WMBench** 的连续潜动作、位姿记忆、KIR/PACE 与动作忠实度路线图；第 8 章贯通 **SplatSim（含 `qureshinomaan/SplatSim` 与 `tier4/splatsim` 同名仓消歧）/ RoboSplat / ManiGaussian(++)** 与 **ConceptGraphs / Hydra** 双线协同架构 | [世界模型导读](docs/foundations/world-model/0.intro.md) · [1 综述地图（中文）](docs/foundations/world-model/1.survey-and-map.md) · [4 视频与 3DGS](docs/foundations/world-model/4.video-world-models-and-real2sim.md) · [5 物理评测](docs/foundations/world-model/5.world-model-eval-and-physics.md) · [6 WAM 与 V-JEPA 2-AC](docs/foundations/world-model/6.world-action-models-and-vjepa2.md) · [7 RL 仿真器与评测代理](docs/foundations/world-model/7.world-models-as-rl-simulators.md) · [8 3DGS 迁移与场景图](docs/foundations/world-model/8.gaussian-splatting-sim2real-and-scene-graphs.md) |
| **现代 GPU 仿真、Newton 评测基准、开源本体与物理安全** | 第 6 章横向对比 MuJoCo Playground / MJWarp、Isaac Lab（PhysX / Newton）、Genesis 与 NVIDIA Cosmos；**第 7 章深入解析可微多求解器引擎 Newton（Warp + OpenUSD + Kamino 等九类求解器）与 VLABench / RoboMME / RoboChallenge（Table30 / V2）三大基准及 Real2Sim2Real 混合闭环**；硬件 1–3 章补齐执行器/遥操作/CAN-FD 与 EtherCAT 估算、ISO 10218-1/2:2025 与 STO/FTA 故障树验收清单及四大开源本体硬件生态横评（ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite），配套纯标准库 **物理安全包络沙盒**（16 项单测 + `SafetyEnvelopePlayground` 交互台）与 **CBF-QP 安全滤波沙盒**（12 项单测 + `CbfSafetyFilterPlayground` 交互台） | [GPU 仿真选型](docs/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton 与下一代评测](docs/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [执行器与总线](docs/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [物理安全与 FTA](docs/foundations/hardware/2.physical-safety-and-fault-trees.md) · [开源本体生态](docs/foundations/hardware/3.open-source-hardware-ecosystem.md) · [安全包络沙盒](docs/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [CBF-QP 沙盒](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) |
| **最优控制与运动规划工程栈（Controllers 1–9）** | 贯通 PID 工程、LQR、轨迹跟踪、MPC、阻抗力控与 `ros2_control` 集成；**第 9 章深入拆解 Pinocchio（Lie 群刚体动力学与一阶解析导数）、Crocoddyl（多接触 DDP / FDDP / BoxFDDP MPC）与 NVIDIA cuRobo（GPU 并行 FK/IK、Mesh/TSDF/ESDF 碰撞场与 B-spline 最小加加速度避障）** 的职责边界、选型矩阵与工程陷阱（概念 API 骨架，零捏造性能声明） | [控制器导览](docs/foundations/controllers/intro.md) · [9. 最优控制与规划工程栈](docs/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [MoveIt 2 基础](docs/foundations/robotics-and-ros2/10.moveit2_basics.md) |
| **人形 WBC 基座、全身遥操作/HOI 前沿与 LIPM 抗推沙盒** | 系统拆解 **HOVER / ExBody2 / ASAP / GEAR-SONIC** 四代全身通用控制与物理对齐前沿，以及 **OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI** 从动捕棚到便携 VR/MR 闭环及单目视频免遥操作交互演进；配套纯标准库 **LIPM + Capture Point 抗推平衡沙盒（12 项单测）** 与 `LipmBalancePlayground` | [WBC 基座前沿](docs/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [全身遥操作与 HOI 前沿](docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [LIPM 沙盒](docs/practices/humanoid/balance-control/lipm-sandbox.md) · [Unitree G1](docs/practices/humanoid/unitree-g1/index.md) |
| **VLM 0–6 章（全量三语）与视触觉感知** | 从 Transformer、LLM、ViT 到视觉对齐、多模态融合与 VLM→VLA 完整 0–6 章均已三语同步；衔接传感器标定 1–4 章、纯标准库 **传感器同步与外参校验沙盒（15 项单测）**、GelSight / DIGIT 视触觉与灵巧手操作 | [VLM 导读](docs/foundations/vlm/0.intro.md) · [VLM→VLA](docs/foundations/vlm/6.vlm_to_vla.md) · [视触觉与灵巧手](docs/foundations/perception/tactile-and-dexterous-manipulation.md) · [标定与 sim2real](docs/foundations/perception/1.sensor-calibration-sim2real.md) · [同步与标定沙盒](docs/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) |
| **路线图全景、排错手册、数据飞轮与资源枢纽** | **[具身智能技术路线全景图](docs/overview/embodied-ai-roadmap.md)** 升级为 **L0–L3 分层架构全景图、四档硬件门槛渐进路径与核心专题速查表**；**具身策略调试与失效诊断实战手册**按五类高频故障（震荡、空抓、忘步、Sim2Real 失稳、奖励作弊）提供分诊树与最小隔离实验；配套 LeRobot 数据飞轮、**MimicGen / DexMimicGen 自动化轨迹扩增与 BEHAVIOR-1K 长程家务基准**及按经典→2025–2026 前沿重整的领域资源中心 | [技术路线全景图](docs/overview/embodied-ai-roadmap.md) · [排错手册](docs/overview/embodied-debugging-playbook.md) · [数据飞轮全景](docs/practices/robot-arm/imitation-learning/placeholder.md) · [自动化扩增与 BEHAVIOR-1K](docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [领域资源枢纽](docs/introduction/resources/index.md) |
| **移动操作（SLAM / Nav2 / VLN / 基础模型 / 协同）** | 四层演进全景：SLAM Toolbox + Costmap + Nav2 导航、**纯标准库 MPC / MPPI 避障轨迹跟踪沙盒（14 项单测，含 `H/λ/障碍速度` 消融与 `fail-closed` 安全停机）**、VLN 开放词表语义导航、**VLN 基础模型前沿**（NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1 DualVLN）、**纯标准库 VLN 拓扑规划防死循环沙盒（12 项单测 + `VlnTopoPlayground` 交互台）**、**传感器同步与标定沙盒（15 项单测）**、**底盘-机械臂零空间全身协同（Whole-Body IK）沙盒（13 项单测）** 与全身耦合控制指南 | [方向总览](docs/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](docs/practices/mobile-manipulation/navigation-basics/placeholder.md) · [MPC / MPPI 沙盒](docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox.md) · [VLN](docs/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN 基础模型前沿](docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [VLN 拓扑沙盒](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [同步与标定沙盒](docs/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [全身协同 IK 沙盒](docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox.md) · [协同操作](docs/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **四足 Sim2Sim / Sim2Real 与 CPU 步态搜索** | 打通 Isaac Lab / MJX / SB3 → MuJoCo / 官方部署栈 / 浏览器 WASM 的跨引擎对齐与五阶段真机验收清单；配套纯标准库 **SysID 执行器辨识沙盒（10 项单测 + `SysidActuatorPlayground` 交互台）** 与轻依赖 **31 维傅里叶 CPG + CMA-ES 步态搜索（5 项用例）** / 100 组执行器扰动压测 | [Sim2Sim 指南](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real 指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [SysID 执行器沙盒](docs/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [CPU 步态搜索](docs/practices/quadruped/servo-gait-cmaes/index.md) |

<a id="精选实战-demo"></a>

## 🎬 精选实战 Demo

> 下表前 8 格为仿真 / 评测环境策略回放画面（非真机实拍），右下角 `ReBot-Act` 为真机实验记录。

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Unitree G1 12-DoF 人形机器人在 MuJoCo 中行走并抵抗 0.55 m/s 侧向推撞" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · 12-DoF 人形运控</a></b><br/>MuJoCo · LSTM 步态与 0.55 m/s 抗推撞恢复</sub>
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
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · ALOHA 双臂交接</a></b><br/>MuJoCo ALOHA · 动作分块模仿学习闭环评测</sub>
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

教程按网站核心栏目组织，推荐在网页版阅读以获得全文搜索、交互游乐场、探索打卡与一键复制 Markdown：

| 栏目 | 适合什么时候看 | 核心内容 | 入口 |
| :--- | :--- | :--- | :--- |
| **🧭 具身导论** | 刚入门，先建全局地图 | 什么是具身智能、发展脉络、技能与载体、核心挑战、技术栈、就业岗位、**技术路线全景图（L0–L3 / 硬件路径 / 专题速查）**与领域资源 | [开始阅读](https://datawhalechina.github.io/dive-into-embodied-ai/docs/introduction/intro) · [本地目录](docs/introduction/intro.md) |
| **📐 理论基础** | 带着问题查原理、补底座 | 大脑（RL 1–13 / VLA 1–23 / 世界模型 0–8 / RUA 0–9）、小脑（控制器 1–9）、感官（VLM 0–6 全量三语 / 感知标定 / 视触觉）、工程（仿真 1–7 / ROS 2 / 硬件生态与安全 1–3 / CAN & MCU） | [理论技能树](https://datawhalechina.github.io/dive-into-embodied-ai/foundations) · [本地目录](docs/foundations/intro.md) |
| **🛠️ 项目实战** | 跑通代码、解决真实问题 | **13 套纯标准库沙盒**（177 项单测）、具身排错手册与数据飞轮、Unitree G1 · WBC 基座与全身遥操作/HOI 前沿、四足（CS123 / Go2 MJX / Quaddle / CPU 步态搜索 / SysID 沙盒 / Sim2Sim & Sim2Real）、双足与轮腿（MicroDuck / Flamingo）、移动操作（SLAM / Nav2 / MPC-MPPI 避障沙盒 / VLN 与基础模型 / 标定与全身 IK 沙盒 / 协同）、机械臂与 VLA、SO-101 与 AMD ROCm | [项目中心](https://datawhalechina.github.io/dive-into-embodied-ai/practices) · [实战总览](docs/practices/intro.md) |
| **🕹️ /labs 游乐场与 3D 仿真** | 零配置直接上手体验 | **`/labs` 展厅 18 个实验室组件**（12 三语 UI + 6 仅中文 UI，含 **7 款机器人 MuJoCo WASM 在线仿真** 与 6 枚本地成就徽章）+ 另附 Quaddle 46 技能互动课（见 [模型库说明](simulation/README.md)） | [打开 /labs](https://datawhalechina.github.io/dive-into-embodied-ai/labs) · [3D 在线仿真](https://datawhalechina.github.io/dive-into-embodied-ai/simulation) · [实验速览表](#零配置浏览器交互实验室) |

<details open>
<summary>重点章节与全量实战直达链接</summary>

- **具身导论、资源枢纽与排错手册**：[1. 什么是具身智能](docs/introduction/1.what-is-embodied-ai.md) · [2. 发展脉络](docs/introduction/2.history.md) · [3. 机器人的技能](docs/introduction/3.tasks-and-skills.md) · [4. 具身智能的载体](docs/introduction/4.embodiments.md) · [5. 核心挑战](docs/introduction/5.challenges.md) · [6. 技术栈](docs/introduction/6.tech-stack.md) · [7. 就业岗位](docs/introduction/7.careers.md) · [领域资源枢纽](docs/introduction/resources/index.md) · [具身智能技术路线全景图（L0–L3 / 硬件门槛路径 / 专题速查）](docs/overview/embodied-ai-roadmap.md) · [具身策略调试与失效诊断手册](docs/overview/embodied-debugging-playbook.md)
- **理论基础（大脑与前沿）**：[强化学习（1–13 章）](docs/foundations/rl-for-robotics/1.intro.md) · [6. DQN 与可视化](docs/foundations/rl-for-robotics/6.dqn.mdx) · [13. HIL-SERL 与 RLPD 真机在线 RL](docs/foundations/rl-for-robotics/13.hil-serl-and-online-robot-rl.md) · [VLA 大模型（1–23 章）](docs/foundations/vla/vla-intro.md) · [10. RTC 与交互台](docs/foundations/vla/10.rtc_realtime_execution.md) · [13. 端侧三频与交互台](docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [14. 开源 VLA 横评](docs/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [15. 双臂与全身](docs/foundations/vla/15.bimanual-and-loco-manipulation.md) · [16. 人类视频与跨本体](docs/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [17. 视触觉与力感知 VLA（Sparsh / ForceVLA / Tactile-VLA）](docs/foundations/vla/17.tactile-and-force-aware-vla.md) · [18. 可变形物体操作](docs/foundations/vla/18.deformable-object-manipulation.md) · [19. 空间推理型 VLA 与新一代开源基座](docs/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [20. VLA 强化学习后训练前沿（SimpleVLA-RL / RLinf / GRPO）](docs/foundations/vla/20.vla-rl-post-training.md) · [21. 3D 空间表征、跨本体扩散与长程记忆 VLA](docs/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [22. 自适应动作分块与异步实时纠偏 VLA](docs/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [23. VLA 推理加速、量化压缩与投机解码前沿](docs/foundations/vla/23.vla-inference-acceleration-and-quantization.md) · [世界模型导读（0–8 章）](docs/foundations/world-model/0.intro.md) · [1. 综述与地图（仅中文）](docs/foundations/world-model/1.survey-and-map.md) · [4. 视频模型与 3DGS Real-to-Sim](docs/foundations/world-model/4.video-world-models-and-real2sim.md) · [5. 物理感知与策略自动评测](docs/foundations/world-model/5.world-model-eval-and-physics.md) · [6. WAM 与 V-JEPA 2-AC](docs/foundations/world-model/6.world-action-models-and-vjepa2.md) · [7. RL 仿真器与评测代理（DreamDojo / Ctrl-World / WoVR / GigaWorld-1）](docs/foundations/world-model/7.world-models-as-rl-simulators.md) · [8. 3DGS 迁移与开放词表 3D 场景图（SplatSim / RoboSplat / ManiGaussian(++) / ConceptGraphs / Hydra）](docs/foundations/world-model/8.gaussian-splatting-sim2real-and-scene-graphs.md) · [RUA 与 Agentic Robotics（0–9 章）](docs/foundations/agentic-robotics/0.intro.md) · [4. ROS 2 原生 MCP 桥接](docs/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [5. 多机协同 RUA 编排](docs/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. 约束式与代码化规划（Code as Policies / MOKA / ReKep）](docs/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. 实时 Harness 与 RUABench](docs/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. 安全对齐与 CBF（SafeVLA / RoboGuard / OSCBF / VLSA）](docs/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md) · [9. 失败归因与不确定性对齐（AHA / REFLECT / KnowNo / Guardian）](docs/foundations/agentic-robotics/9.failure-reasoning-and-uncertainty-alignment.md)
- **理论基础（控制、感知与工程）**：[控制器（1–9 章）](docs/foundations/controllers/intro.md) · [9. 最优控制与规划工程栈](docs/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [VLM 与视觉（0–6 章全量三语）](docs/foundations/vlm/0.intro.md) · [6. VLM→VLA](docs/foundations/vlm/6.vlm_to_vla.md) · [定位与触觉感知总览](docs/foundations/perception/placeholder.md) · [传感器标定与 sim2real（1–4 章）](docs/foundations/perception/1.sensor-calibration-sim2real.md) · [视触觉与灵巧手操作](docs/foundations/perception/tactile-and-dexterous-manipulation.md) · [仿真工具（1–7 章）](docs/foundations/simulation/1.intro.md) · [4. Gymnasium 与 Pyodide](docs/foundations/simulation/4.gymnasium.mdx) · [6. GPU 仿真引擎与世界基础模型选型](docs/foundations/simulation/6.gpu-simulators-and-world-models.md) · [7. Newton 可微物理与下一代评测基准](docs/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [ROS 2 基础](docs/foundations/robotics-and-ros2/0.intro.md)（[配套代码](codes/foundations/robotics-and-ros2/README.md)） · [机械结构入门](docs/foundations/hardware/placeholder.md) · [1. 执行器、遥操作与总线选型](docs/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [2. 物理安全工程与故障树分析](docs/foundations/hardware/2.physical-safety-and-fault-trees.md) · [3. 开源本体硬件生态](docs/foundations/hardware/3.open-source-hardware-ecosystem.md) · [CAN 与 MCU 通信](docs/foundations/communication/can-mcu.md)
- **人形与双足**：[Unitree G1 人形运控实战（4 篇）](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL & 跳墙课程](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo 两轮足（7 篇）](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [双足动态平衡与抗扰](docs/practices/humanoid/balance-control/placeholder.md) · [LIPM 抗推平衡沙盒（12 项单测）](docs/practices/humanoid/balance-control/lipm-sandbox.md) · [人形全身运动跟踪](docs/practices/humanoid/motion-tracking/placeholder.md) · [人形 WBC 基座前沿（HOVER / ExBody2 / ASAP / GEAR-SONIC）](docs/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [人形全身遥操作与 HOI 前沿（OmniH2O / TWIST2 / AMO / CLONE / HDMI）](docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [双足与人形高层任务规划](docs/practices/humanoid/task-planning-demo/placeholder.md)
- **四足与移动操作**：[CS123 四足（8 章）](docs/practices/quadruped/cs123/0.intro.md) · [CPU 步态搜索与执行器扰动压测（5 项用例）](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 运控 MJX（ROCm / CUDA）](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle 全栈课程（控制 · VLA · Harness）](docs/practices/quadruped/quaddle-mujoco/index.md) · [petoi at family](docs/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim 验证指南](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real 工程部署指南](docs/practices/quadruped/sim2real-guide/placeholder.md) · [SysID 执行器辨识沙盒（10 项单测 + 交互台）](docs/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [移动操作总览](docs/practices/mobile-manipulation/placeholder.md)（[SLAM / Nav2](docs/practices/mobile-manipulation/navigation-basics/placeholder.md) · [MPC / MPPI 避障沙盒（14 项单测）](docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox.md) · [VLN](docs/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN 基础模型前沿](docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [VLN 拓扑规划沙盒（12 项单测 + 交互台）](docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [传感器同步与标定沙盒（15 项单测）](docs/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [全身协同 IK 沙盒（13 项单测）](docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox.md) · [协同操作](docs/practices/mobile-manipulation/mobile-manip-demo/placeholder.md)）
- **机械臂、VLA 与 AMD 专区**：[MuJoCo 机械臂抓放](docs/practices/robot-arm/mujoco-arm-pick-place/index.md) · [RUA 机械臂 MCP 沙盒（25 项单测）](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [ReKep 2D 约束沙盒（13 项单测 + 交互台）](docs/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [物理安全包络沙盒（16 项单测 + 交互台）](docs/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [CBF-QP 安全滤波沙盒（12 项单测 + 交互台）](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) · [异步 RUA 时延沙盒（12 项单测）](docs/practices/robot-arm/async-rua-latency-sandbox/index.md) · [双臂协同阻抗与内力沙盒（11 项单测 + 交互台）](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [纯 CPU 布料冒烟沙盒（12 项单测）](codes/practices/robot-arm/deformable-cloth-sandbox) · [具身数据飞轮与开源评测基准](docs/practices/robot-arm/imitation-learning/placeholder.md) · [自动化轨迹生成与 BEHAVIOR-1K](docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [ACT 双臂](docs/practices/vla/act/index.md) · [ROS 2 机械臂控制](docs/practices/robot-arm/ros2-arm-control/placeholder.md) · [LeRobot + SO-101 真机](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [AMD ROCm 专区](docs/practices/amd/intro.md)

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
