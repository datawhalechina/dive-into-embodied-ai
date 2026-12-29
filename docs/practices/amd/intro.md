---
title: AMD 专区
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "AMD 异构计算与端侧机器人实战导览：汇总 AUP Learning Cloud 与 Radeon AI PRO R9700 上全部 5 大项目、10 个子页面的已核实基线、异构计算栈映射、三频异步架构衔接、ROCm 共性陷阱与学习路径。"
---

# AMD 专区

探索具身智能算法在 AMD 平台上的云端体验、强化学习训练、模仿学习与端侧机器人部署路线。本专区围绕可复现的完整项目组织内容，覆盖环境配置、数值对齐、物理回归、结果验证与 Sim2Sim 闭环，统一服务于希望在 **AMD ROCm 与 Ryzen AI 生态** 上打通从算法到机器人的读者。

:::caution[验证边界与证据纪律声明]
本导览页所有定量数据均严格追溯至本专区各子页面已归档的 **AMD Radeon AI PRO R9700（`gfx1201`，32 GiB）训练/仿真记录** 与 **AUP Learning Cloud 平台参考规格**。本页**不包含任何未经本仓实测的 Ryzen AI NPU、嵌入式边缘设备、MIGraphX 或 ONNX Runtime 端侧推理延迟（ms）、FPS、量化掉点或真机实验数据**。

- AUP Learning Cloud 目前处于内测阶段，硬件型号、会话时长、存储与积分规则可能随官方通知调整；
- ROCm Warp 与 MuJoCo Warp 属于实验分支，单卡仿真回放或 reward 曲线上升不代表对所有 Radeon / Instinct 型号的兼容承诺，也不等同于多 seed 鲁棒性或真机安全验收；
- 若需在目标端侧硬件上开展延迟与抖动基准测试，请使用 [端侧三频架构：待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) 实测回填。
:::

## 1. 全景项目矩阵与实测基线 \{#project-matrix}

下表汇总 AMD 专区全部 5 个项目在各自子页面中的真实硬件、软件栈与核心结果（仅用于项目选型与复现核对，各项目超参数、物理后端与任务不同，不构成横向硬件 Benchmark）：

| 项目 | 源码目录 | 计算分工与硬件 | 软件栈版本 | 已核实核心基线（可追溯至子页） |
| :--- | :--- | :--- | :--- | :--- |
| [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) | 外部开源平台（AMD Research） | 云端 Ryzen AI APU（参考规格含 Max+ 395 / 9 HX 370） | JupyterHub、Code Server、ROCm 镜像 | 参考规格：Zen 5 + RDNA 3.5 + XDNA 2（约 50 TOPS）；默认 20 GB 持久化空间（`/home/jovyan`）、单次默认 20 分钟；**无本仓 NPU 实测推理数据** |
| [Go2 运控｜MJX](/docs/practices/amd/unitree-rl-mjx) | `codes/practices/amd/unitree-rl-mjx/` | 全流程 GPU 物理仿真与训练；R9700（`gfx1201`）vs CUDA A40 / RTX 3090 | ROCm 7.2.4（`jax-rocm7-plugin==0.11.0`）与 ROCm 10.1 / 10.2（`whl-next` 原生插件） | 4096 并行峰值显存：ROCm 约 **4.6 GB**、CUDA 约 **1.5 GB**；ROCm 7.2.4 完整 9.8 亿步约 **7.9 小时**（A40 约 **5.5 小时**）；升级 **ROCm 10.2.0 + `jax==0.11.2`** 后 9.84 亿步实测 **16,136 s（4.48 小时，62.4k steps/s，提速 1.76×）**，最终回报 **51.20**，ONNX 最大误差 **`1.91e-6`**（合同 `< 1e-5`） |
| [MicroDuck RL](/docs/practices/amd/microduck-rl) | `codes/practices/amd/microduck-rl/` | GPU 物理仿真（ROCm Warp）+ PPO；R9700（`gfx1201`） | ROCm SDK 7.2.4、PyTorch `2.9.1+rocm7.2.1`、ROCm Warp `1.13.0+rocm.0`（`6530951`）、MuJoCo Warp `3.8.1`（`9229bb9`）、`mjlab 1.3.0` | 三层兼容修复；5 cm 落球 200 step 动态接触回归 **`final_z=0.049633, max_contacts=1`**；单测 **`152 passed`**；固定 `seed=42` 两阶段累计 **1,500 次 PPO update**（9,216,000 transitions，wall time **2,215.2 s**），回放最优为 `model_750.pt`（4 s 位移 `0.3251 m`、均值 `0.0799 m/s`、误差 `0.0784 m/s`、`termination=0`） |
| [ACT 双臂操作训练](/docs/practices/amd/vla-act) | `codes/practices/amd/vla/act/` | BF16 训练 + MuJoCo EGL 闭环评测；R9700（32 GiB） | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`、`triton-rocm==3.6.0`、`lerobot==0.6.1`、TorchCodec `0.10.0` | 50 episodes / 20,000 frames / 50 Hz（`chunk_size=100`）；**10,001 步**（`batch=32`，lr `2e-5`）耗时 **3,028 s**（约 50 分 28 秒，约 3.35 step/s），峰值分配显存 **6.10 GiB**，最终 / 最低 loss `0.1214 / 0.0860`；20 回合评测成功率 **10/20（50%）**，平均最大 reward `2.70 / 4.0`，评测用时 `185.0 s` |
| [玩转 Pupper 四足机器人](/docs/practices/amd/pupper-control/intro) | `codes/practices/amd/cs123/6.rl_pupper` | 8 进程 CPU MuJoCo `3.7.0`（250 Hz）+ R9700 PPO MLP `[256, 256]`（50 Hz） | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`、SB3、Gymnasium | `v1`（300 万步）`58.97` 分 / 存活 83.4%；`v2 stable`（2000 万步，约 53 分 32 秒）`81.09` 分 / 100% / 全场景 RMSE `0.101 m/s`；`v3 precision`（追加 1000 万步，约 24 分 08 秒）综合 **`84.48`** 分 / 存活 **100%** / 全场景线速度 RMSE **`0.062 m/s`**（平移 `0.080 m/s`、偏航 `0.151 rad/s`、平均倾角 `3.45°`）；VLA 线为技能接口设计路线，**暂无实测延迟数值** |

:::note[Go2 训练基线口径说明]
[Go2 运控总览页](/docs/practices/amd/unitree-rl-mjx)、[环境安装页](/docs/practices/amd/unitree-rl-mjx/environment-setup) 与 [训练页](/docs/practices/amd/unitree-rl-mjx/training) 现已统一按两代软件栈拆分记录：**ROCm 7.2.4**（Ubuntu 24.04 + `jax==0.11.0`，`wall_s: 28,285.8 s`，训练评估终值 `51.20`，`eval.json` 32 回合 `58.81`），对比 **NVIDIA A40**（`21,117.8 s` / `58.82`）；以及 **Ubuntu 26.04.1 LTS + `whl-next`** 下的 **ROCm 10.1.0 + `jax==0.11.1`** 短预算验证（`22,413,312` 步耗时 `835.7 s`，吞吐约 `58.3k steps/s`，回报 `39.80`，ONNX 误差 `1.13e-6`，20 s 行走 `7.77 m`）与 **ROCm 10.2.0 + `jax==0.11.2`** 完整 9.84 亿步实测（`16,136 s` / `4.48 小时` / `62.4k steps/s` / 提速 `1.76×` / 终值 `51.20` / ONNX 误差 `1.91e-6`）。
:::

选型与复现时还应特别关注四条实测边界结论：

- **Go2 官方栈 Sim2Sim 跟踪偏差**：在同一检查点、去除前 2 s 瞬态后的稳态均值下，前进 `vx = 1.0 m/s` 从 MJX `0.93` 迁移至官方栈 `0.85`；横移 `vy = 0.4 m/s` 从 `0.30` 降至 `0.18`；原地转 `wz = 0.8 rad/s` 从 `0.81` 降至 `0.41`（受全碰撞场景、求解器与 1 kHz PD 路径差异影响，且训练偏航由航向伺服生成而部署栈直喂摇杆 `wz`）。
- **MicroDuck 反例与回放纪律**：`model_750.pt` 在 `lin_vel_x=0.15` 回放中仍仅达目标速度的约 53%，不可称为完全收敛；更关键的是，修复 broadphase 缓存前曾有一组 reward 高达 `45.4360`、`nan_state=0` 的作废运行，实际回放躯干高度降到 **`-78.45 m`**（穿地自由落体），说明必须以真实环境物理回放而非单一曲线作为验收标准。
- **ACT 与语言条件 VLA 的边界**：ACT 不接收自然语言指令，本质是连续动作模仿学习基线（适合建立 action chunking 与数据处理直觉）；其与 [NVIDIA RTX 4080 SUPER 50k 教程](/docs/practices/vla/act)（batch 8、lr `1e-5`、39 分 14 秒、50%）超参数不同，不可直接比较训练速度。
- **Pupper 已知失败与局限**：`v3 precision` 综合分数为项目内部排序指标而非通用标准；策略在 `0.4` 与 `0.6 m/s` 前向命令下跟踪稳定，但 **`vx = 0.2 m/s` 低速命令仍倾向原地站立**，后退与侧移略有超调、偏航略有欠跟踪；当前环境无 Domain Randomization、无足端力与历史帧，仅限确定性平地仿真，不能直接上真机。

### 子页面导航清单 \{#subpage-directory}

以下清单覆盖 AMD 专区全部 5 个项目、**10 个子页面**，统一采用规范站内路由：

| # | 所属项目 | 子页面入口 | 核心内容 | 验证状态 |
| ---: | :--- | :--- | :--- | :--- |
| 1 | AUP 云算力 | [AUP Learning Cloud 云算力](/docs/practices/amd/aup-learning-cloud) | 浏览器使用 Ryzen AI APU 的 JupyterHub / Code Server、与 Radeon Cloud 对比、`rocm-smi` 自检与 20 GB 持久化规范 | 内测平台参考规格（无本仓 NPU 实测） |
| 2 | Go2 MJX | [Go2 运控总览](/docs/practices/amd/unitree-rl-mjx) | 移植 `unitree_rl_mjlab@1425b15f` 的两代栈基线、MJX→ONNX→官方 C++ 架构图、ROCm 排错表与预训练成品 `policies/go2/velocity/v0/` | R9700（7.2.4 / 10.1 / 10.2）与 A40 基线已拆分对齐 |
| 3 | Go2 MJX | [1. 环境安装与硬件约束](/docs/practices/amd/unitree-rl-mjx/environment-setup) | `uv` 多后端安装、27 MB Go2 网格 SHA-256 校验、ROCm 10.1 / 10.2 `whl-next` 说明、`gfx1201` 已知约束与显存需求 | R9700（7.2.4 / 10.1 / 10.2）与 A40 / 3090 已实测 |
| 4 | Go2 MJX | [2. 训练 Go2 速度策略](/docs/practices/amd/unitree-rl-mjx/training) | `rsl_rl ↔ brax` PPO 配置映射、底层绕过补丁数据流、两代栈耗时与评估口径对比、离线 GIF 渲染与排错 | R9700 7.9 h（7.2.4）与 4.48 h（10.2.0）已实测 |
| 5 | Go2 MJX | [3. ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) | 归一化烘焙 ONNX + `deploy.yaml` 数值合同（`< 1e-5`）、未改动的官方 C++ 栈构建、DDS `-n lo` 与 FIFO 手柄测试、稳态误差对比 | R9700 导出与官方栈 Sim2Sim 闭环已实测 |
| 6 | MicroDuck RL | [MicroDuck RL｜AMD ROCm](/docs/practices/amd/microduck-rl) | 从源码编译 ROCm Warp / MuJoCo Warp、三层兼容修复、动态接触落球回归、1,500 次 update 续训、checkpoint 回放与作废反例 | R9700 实验分支已验证（`152 passed`） |
| 7 | ACT 双臂 | [ACT 双臂操作训练｜AMD ROCm](/docs/practices/amd/vla-act) | 隔离 ROCm 锁文件、BF16 10,001 步训练、断点续训、20 回合 MuJoCo EGL 闭环评测与 MP4/GIF/关键帧自动产物 | R9700 实测（`10/20`，`50%`） |
| 8 | Pupper 四足 | [玩转 Pupper 四足机器人](/docs/practices/amd/pupper-control/intro) | 双主线架构图、`v1/v2/v3` 已核实基线与 `vx=0.2 m/s` 边界表、ROCm/HIP/权限/EGL 排错表与项目交付要求 | 项目导览（Locomotion 已实测 / VLA 为设计规范） |
| 9 | Pupper 四足 | [Pupper Locomotion｜强化学习运动策略](/docs/practices/amd/pupper-control/locomotion) | HIP 语义与设备权限检查、48 维观测、12 维 PD 残差、12 项奖励、固定 15 回合基准、`v1/v2/v3` 实测曲线与 `vx=0.2 m/s` 失败分析 | R9700 2026-08-11 实测（`84.48` 分） |
| 10 | Pupper 四足 | [Pupper VLA｜视觉-语言-动作智能](/docs/practices/amd/pupper-control/vla) | 分层数据流与急停旁路图、`observe/walk/turn/stop/get_state` 契约规范（含超时/降级字段）与五层故障排查表 | 接口设计规范（暂无实测延迟数值） |

## 2. AMD 异构计算栈与端侧部署映射 \{#amd-heterogeneous-stack}

将具身智能从“单卡跑通仿真”推向“端侧闭环部署”，关键是把**离线高吞吐训练**、**低功耗异构推理**与**微秒级实时执行**放到匹配的硬件层。下表对照 AMD 生态中三类典型计算载体（未实测的端侧推理指标一律留空，不作外推）：

| 计算层级 | 典型硬件与核心架构 | 软件栈与官方入口 | 内存与实时特性 | 适合承担的具身工作负载 | 明确边界（不适合什么） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **独立 GPU 层**（工作站 / 服务器 / 云端） | Radeon AI PRO R9700（`gfx1201`，32 GiB）；云端 Radeon PRO W7900D（AMD Radeon Cloud） | [AMD ROCm 文档](https://rocm.docs.amd.com/)；PyTorch HIP（[HIP semantics](https://docs.pytorch.org/docs/main/notes/hip.html)）、JAX ROCm / `whl-next`、ROCm Warp / MuJoCo Warp | 独立高带宽显存，经 PCIe 与主机通信；运行普通 Linux 内核（CFS / EEVDF） | 大规模并行物理仿真训练（Go2 MJX、MicroDuck）、ACT / VLA 训练与微调、断点续训、离线闭环评测与 ONNX 导出验证 | 功耗与体积面向机房或桌面，不直接作为轻型机器人机载伺服控制器，也不可用其吞吐外推端侧 FPS |
| **Ryzen AI APU 层**（AI PC / 云端 AUP 端侧异构） | 参考 AUP 规格：Ryzen™ AI Max+ 395（Zen 5 16 核 + Radeon™ 8060S RDNA 3.5 + XDNA™ 2 约 50 TOPS）；Ryzen™ AI 9 HX 370（Zen 5 12 核 + Radeon™ 890M RDNA 3.5 + XDNA™ 2 约 50 TOPS） | [Ryzen AI Software 文档](https://ryzenai.docs.amd.com/)、[AMD ROCm 文档](https://rocm.docs.amd.com/)、[AUP Learning Cloud](https://tpe.aupcloud.io/)（[开源仓库](https://github.com/AMDResearch/aup-learning-cloud)） | CPU / iGPU / NPU 共享统一内存，减少主机到设备的数据拷贝；仍属通用 OS 调度域 | 课程练习、HIP/ROCm 验证、端侧异构部署原型探索、视觉/语言小规模推理与低功耗端侧实验 | **50 TOPS 仅为平台参考规格**，不代表 VLA 实测延迟；不可替代 `PREEMPT_RT` 或 MCU 的硬实时力矩闭环 |
| **嵌入式边缘 + MCU 实时层**（机载底盘与关节） | 运行 Linux 的嵌入式主控 / 工控机 + STM32 / DSP / FPGA 驱动板（裸机或 RTOS） | Linux `PREEMPT_RT`、`isolcpus`、`SCHED_FIFO`、`mlockall`；SocketCAN / EtherCAT / 串口协议（见 [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)） | 硬件定时器中断微秒级确定性、独立 Watchdog；经典 CAN `1 Mbps`（建议占有率 ≤ 50%–60%）、CAN-FD（数据段 `5–8 Mbps`）、EtherCAT（`100 Mbps`）、RS-485 / UART 串口 | `500 Hz–1 kHz` PD / 阻抗闭环、安全降级状态机、`10–20 kHz` FOC 电流环、断连纯阻尼卸力与物理急停联动 | 算力与内存受限，不适合运行大模型、重视觉编码器或在线强化学习训练 |

从独立 GPU 训练成果迁移到端侧异构设备或嵌入式主控时，工程上必须依次跨过三道验证关，而非直接搬运权重：

1. **数值合同关**：如 Go2 MJX 在导出阶段将观测归一化烘焙进 ONNX 图（`Sub` / `Div`），固定 `batch=1`，并在代表性观测上强制要求 JAX 与 ONNX 逐元素 `|Δ| < 1e-5`；否则拒绝安装。
2. **跨引擎与协议关**：先在原生 MuJoCo 或未改动的官方 C++ 部署栈完成 Sim2Sim 闭环，暴露关节顺序、求解器参数、PD 频率与指令语义差异（如 Go2 侧移/转向衰减与 Pupper 低速死区）。
3. **热稳态分位延迟关**：在目标 APU / 边缘主机外壳闭合、真实相机采集与通信并发负载下采集 **P50 / P95 / P99 / P99.9 / Max** 延迟与 `P99 / P50` 抖动比，确认不会在热节流下突破控制周期预算。

## 3. 与三频异步推理架构的衔接导图 \{#tri-rate-bridge}

在 [第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 中，系统将不同时间尺度的计算彻底解耦，防止慢速语义推理阻塞底层关节阻尼。下图展示 **AMD 专区训练/导出产物** 如何逐层接入 **Agent（~1 Hz）+ VLA/RL（~50 Hz）+ PD 与安全降级（~500 Hz–1 kHz）+ MCU 硬实时层**：

```mermaid
flowchart TB
    subgraph TRAIN["离线训练与数值合同导出（R9700 / ROCm）"]
        T1["Go2 MJX 导出 ONNX（烘焙 Sub/Div）与 deploy.yaml"]
        T2["MicroDuck Warp PPO 与动态接触 / 真实环境回放验收"]
        T3["ACT BF16（model.safetensors）与 20 回合 EGL 评测"]
        T4["Pupper PPO（48 维观测 -> 12 维 PD 残差）"]
    end

    subgraph L1["慢思考层：Agent / VLM（设计目标约 1 Hz）"]
        AG["多模态规划 / 自然语言解析 / 异常裁决"]
        SK["技能边界：observe / walk / turn / stop / get_state"]
    end

    subgraph L2["中频策略层：VLA / RL（设计目标约 50 Hz）"]
        OBS["多视角与本体状态快照（保留原始单调时间戳）"]
        POL["策略异步推理（GPU / NPU + RTC 引导）"]
        SPSC["无锁三缓冲 SPSC 动作块槽位（零撕裂交接）"]
    end

    subgraph L3["快控制层：PD 与安全降级（设计目标 500 Hz - 1 kHz）"]
        INT["50 Hz -> 500 Hz / 1 kHz 升采样限速插值"]
        FSM["四级降级安全状态机（L0 正常 -> L3 纯阻尼）"]
        PD["阻抗 / PD 混合控制与 NaN / 帧龄门禁"]
    end

    subgraph L4["硬实时固件层：MCU / 驱动器（10 - 20 kHz）"]
        DRV["FOC 电流环 / Watchdog / CAN 或 CAN-FD 或 EtherCAT 或串口"]
    end

    ESTOP["物理急停 / STO 断电回路（终极硬件旁路）"]

    T1 --> POL
    T2 --> POL
    T3 --> POL
    T4 --> POL

    AG --> SK
    SK -->|"离散子任务 / 模式切换（DDS RELIABLE）"| POL
    OBS --> POL
    POL -->|"完整动作块原子发布"| SPSC
    SPSC -->|"零阻塞读取最新快照"| INT
    INT --> FSM
    FSM --> PD
    PD -->|"现场总线周期帧"| DRV
    DRV -->|"编码器 / IMU / 故障码"| OBS
    ESTOP -->|"直接关断转矩 / 切断母线"| DRV
    ESTOP -.->|"免节流锁存状态通知"| FSM
```

> **设计节拍说明**：图中 `~1 Hz`、`~50 Hz` 与 `~500 Hz–1 kHz` 为控制架构**设计目标节拍**，并非 Ryzen AI NPU 或 R9700 端侧推理实测帧率。当前 AMD 专区已核实的频率锚点为：Go2 / ACT / Pupper 策略或示教数据周期 `50 Hz`（`20 ms`），Pupper 仿真物理步 `250 Hz`（`4 ms`），以及 Go2 官方部署栈 `1 kHz` PD 执行路径。

下表给出层级、推荐运行域、本仓锚点与失效降级机制的完整映射：

| 架构层级 | 推荐硬件与调度域 | 本仓理论与实战锚点 | 失效模式与降级契约 |
| :--- | :--- | :--- | :--- |
| **训练与导出层**（离线） | 独立 AMD GPU（R9700 / Radeon Cloud），普通 Linux | [Go2 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim)、[MicroDuck RL](/docs/practices/amd/microduck-rl)、[ACT BF16](/docs/practices/amd/vla-act)、[Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) | 导出误差超限（`≥ 1e-5`）直接拒绝安装；升级源码/ROCm 后必须重跑动态接触与多回合回放 |
| **Agent / VLM 慢思考层**（~1 Hz） | APU CPU 核、独立主机或云端服务（`SCHED_OTHER`） | [Pupper VLA 技能设计](/docs/practices/amd/pupper-control/vla)、[RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) | 推理超时或失联不阻塞下游；触发 `L1_AGENT_STALE` 降级并保守限速，禁直接下发关节力矩 |
| **VLA / RL 策略层**（~50 Hz） | GPU / APU iGPU / NPU（经后续实测选型）；独立推理进程 + [无锁三缓冲 SPSC](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#lock-free-spsc) | [ACT 双臂动作块](/docs/practices/amd/vla-act)、[RTC 实时执行](/docs/foundations/vla/rtc_realtime_execution)、[三频架构 AMD 注记](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#amd-rocm-notes) | 推理慢于 20 ms 或 chunk 断供时触发 `L2_VLA_UNDERRUN` 平滑减速，严禁保持陈旧高速指令 |
| **PD 与安全降级层**（500 Hz–1 kHz） | 嵌入式主控 / 隔离核（`PREEMPT_RT` + `isolcpus` + `SCHED_FIFO` + `mlockall`） | [控制器导览](/docs/foundations/controllers/intro)、[四级降级安全控制器](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#degraded-safety-controller)、Go2 `go2_ctrl`（DDS `-n lo`） | 发现 `NaN/Inf`、异常未来时间戳或 `L2` 超时立即升级 `L3` 纯阻尼卸力；急停复位须走独立旁路与幂等确认 |
| **MCU / 执行器与急停层**（10–20 kHz） | STM32 / DSP / FPGA 驱动板（裸机 / RTOS）+ 物理急停 / STO | [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)、[SO-101 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | 上位机崩溃或总线断连超时后硬件 Watchdog 独立切纯阻尼；物理急停直接切断母线或安全转矩关断 |

## 4. ROCm 实战共性工程陷阱与排错清单 \{#rocm-pitfalls}

综合本专区全部已核实实验日志，在 AMD 平台上跑通训练与仿真最常遇到以下 **5 类共性工程陷阱**，建议在启动长训前逐项自检：

| 陷阱类别 | 典型症状 / 误判风险 | 根因与已核实处理方法 | 对应来源子页 |
| :--- | :--- | :--- | :--- |
| **1. `cuda:0` HIP 语义与静默回退 CPU** | 看到日志打印 `cuda:0` 误以为装错 NVIDIA CUDA；误写 `torch.device("rocm")` 报错；环境异常时 `device="auto"` 悄悄在 CPU 跑数小时 | PyTorch ROCm 故意复用 `torch.cuda` API。自检时必须同时核验 `torch.version.hip` 非空、`torch.version.cuda` 为 `None`、`torch.cuda.get_device_name(0)` 为 AMD 设备并跑通一次真实张量前后向；训练脚本显式拒绝 CPU 回退（如 `require_rocm_device()`），带核显主机设 `HIP_VISIBLE_DEVICES=0` 排除不受支持的核显（如 `gfx1036`） | [AUP](/docs/practices/amd/aup-learning-cloud)、[ACT](/docs/practices/amd/vla-act)、[Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion)、[Go2 环境安装](/docs/practices/amd/unitree-rl-mjx/environment-setup) |
| **2. `/dev/kfd` 权限与 ROCm 10.x `whl-next` 插件迁移** | `torch.cuda.is_available()` 为 `False`；或在 Ubuntu 26.04 + ROCm 10.1/10.2 上装 PyPI `jax-rocm7-plugin` 后静默回落 CPU | 区分**系统层**（AMDGPU 驱动、`/dev/kfd`、`/dev/dri/renderD*`、`render`/`video` 用户组，禁靠 `sudo` 掩盖权限）与**项目层**（`.venv` wheel）。ROCm 10.x 用 `libamd_smi.so` 替代旧 `librocm_smi64.so.1`，须导出对应 `LD_LIBRARY_PATH`（如 `/opt/rocm/core-10.2/lib`）并从 `https://stable.repo.amd.com/rocm/whl-next/` 安装 `jax>=0.11.1` 及匹配的 `jax-rocm10-plugin` / `jax-rocm10-pjrt`（以提供 MJX Cholesky 所需的 `hipsolver_potrf_ffi`） | [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion)、[Go2 环境安装](/docs/practices/amd/unitree-rl-mjx/environment-setup) |
| **3. `gfx1201` 禁用 XLA Command Buffer 与排序缺陷区间** | RDNA4（`gfx1201`）训练出现数值 `NaN`；自定义并行环境数落在特定区间触发设备端排序错误；同进程连续重编译段错误 | 所有 ROCm JAX/MJX 训练命令必须附带 `export XLA_FLAGS=--xla_gpu_enable_command_buffer=`；避开 **`4608–16384`** 并行环境缺陷区间（默认 `4096` 安全，更大规模须 `≥ 32768` 走 `hipCUB` 路径）；基准脚本采用“每批量独立子进程 + 周期排空队列”规避 HIP 队列段错误 | [Go2 环境安装](/docs/practices/amd/unitree-rl-mjx/environment-setup)、[Go2 训练](/docs/practices/amd/unitree-rl-mjx/training) |
| **4. ROCm Warp Eager Stepping 与动态 Broadphase 回归** | `mjlab 1.3` 找不到 `warp.context`；嵌套 `hipGraph` capture 抛出异常或出现非有限状态；机器人穿地自由落体（`-78.45 m`）但 `nan_state=0` 且 reward 虚高到 `45.4360` | 禁止直接 `uv sync` 覆盖 `build_lib.py` 编译产物；缺失时补 `warp.context` 兼容别名；HIP 默认采用 **eager stepping** 并关闭 `mjlab` 外层 capture；每 HIP step 重算 broadphase 并增加躯干低于地面防御终止。升级源码 commit、ROCm 或 GPU 后必须重跑 5 cm 落球回归（目标通过记录为 `final_z=0.049633, max_contacts=1`）并结合真实环境回放验收 | [MicroDuck RL](/docs/practices/amd/microduck-rl) |
| **5. LeRobot `0.6.1` BF16 `use_amp` 与视频/评测环境坑** | 开启 AMP 时 `cuda:0` 字符串判断报错；无系统 FFmpeg 时 TorchCodec 无法解码；`lerobot-eval` 异步模式报 `Namespace gym_aloha not found`；无头渲染失败 | BF16 通过 `torch.autocast` 启用，并显式保持 LeRobot `0.6.1` 内部 `use_amp` 关闭；无系统 FFmpeg 共享库时切 `--video-backend pyav`；闭环评测显式加 `--eval.use_async_envs=false`；无显示器 Linux 生成 GIF/评测统一使用 `MUJOCO_GL=egl`（图形栈故障与 HIP 计算栈须分开排查） | [ACT 双臂](/docs/practices/amd/vla-act)、[Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) |

快速开工前，可用一段最小自检命令确认硬件与 HIP 环境就绪（ROCm 10.x / JAX 场景另加 `jax.default_backend()` 与 `XLA_FLAGS` 检查）：

```bash
ls -l /dev/kfd /dev/dri/renderD*
rocminfo | grep -E 'Name:|gfx[0-9]+'
python3 - <<'PY'
import torch
print("PyTorch:", torch.__version__, "HIP:", torch.version.hip, "CUDA:", torch.version.cuda)
assert torch.version.hip is not None and torch.cuda.is_available()
x = torch.ones(2, device="cuda:0")
print("Device:", torch.cuda.get_device_name(0), "Sum:", (x * 2).sum().item())
PY
```

## 5. 推荐学习路径与跨模块延伸 \{#learning-paths}

根据你手头的硬件条件与学习目标，选择以下三条路径之一切入：

1. **路径 A｜零硬件浏览器与云端体验（1–2 小时建立全景认知）**
   - 先打开 [在线仿真实验室](/simulation) 在浏览器零配置试玩本仓导出的 Unitree Go2 50 Hz PPO 策略；
   - 登录 [AUP Learning Cloud 云算力](/docs/practices/amd/aup-learning-cloud)，验证 `rocm-smi` 与 PyTorch HIP 张量自检，并熟悉 `/home/jovyan` 持久化与释放资源流程；
   - 同步补齐控制直觉与运行时安全概念：[控制器导览](/docs/foundations/controllers/intro) 与纯 Python 3 零依赖的 [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)。

2. **路径 B｜单卡 GPU 强化学习与 Sim2Sim 闭环（足式运控主线）**
   - 按顺序完成 Go2 MJX 三部曲：[环境安装与硬件约束](/docs/practices/amd/unitree-rl-mjx/environment-setup) → [训练 Go2 速度策略](/docs/practices/amd/unitree-rl-mjx/training) → [ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim)（若显存 ≥ 8 GB 即可启动，也可先复用成品策略 `policies/go2/velocity/v0/` 跑通官方栈闭环）；
   - 延伸阅读 [四足 Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder) 与 [Flamingo ONNX 导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)，掌握跨物理引擎对齐排查清单；
   - 若想对比 CPU 物理 + GPU PPO 混合架构，进入 [玩转 Pupper 四足机器人](/docs/practices/amd/pupper-control/intro) → [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion)；前置建模与步态控制见 [《从零到一搭建四足机器人》](/docs/practices/quadruped/cs123/intro) 与 [策略训练基础](/docs/practices/quadruped/cs123/rl-gait)。

3. **路径 C｜双足 / 双臂操作与 VLA 端侧系统进阶**
   - 进入 [MicroDuck RL｜AMD ROCm](/docs/practices/amd/microduck-rl) 并对照 [MicroDuck CUDA 教程](/docs/practices/humanoid/microduck-rl)，掌握动态接触回归、eager stepping 与以真实回放为导向的验收方法；
   - 进入 [ACT 双臂操作训练｜AMD ROCm](/docs/practices/amd/vla-act) 并对照 [RTX 4080 SUPER 版教程](/docs/practices/vla/act)，走通 10,001 步 BF16 训练与 20 回合 MuJoCo 闭环评测；
   - 阅读 [Pupper VLA 技能接口路线](/docs/practices/amd/pupper-control/vla)（衔接 [视觉感知](/docs/practices/quadruped/cs123/perception)、[语言控制](/docs/practices/quadruped/cs123/llm-control) 与 [Quaddle 经典步态与 46 项技能库](/docs/practices/quadruped/quaddle-mujoco/controller-skills)）；
   - 最终收束至系统部署与硬件链路：[端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)、[CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) 与 [SO-101 + LeRobot 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real)。
