---
title: Pupper VLA｜视觉-语言-动作智能
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "融合视觉感知、语言理解与 Pupper 运动技能，定义分层数据流、Skill 输入输出与超时降级契约以及故障隔离排查表。"
---

# Pupper VLA｜视觉-语言-动作智能

这个方向把 Pupper 从“能走”推进到“能理解任务并行动”。最终 Demo 可以从一个清晰、可验证的目标开始：

> **找到红色的球并走过去。**

系统需要从视觉输入中定位目标，理解自然语言指令，选择并调用受限的运动技能，再根据执行反馈判断任务是否完成。

:::caution[接口设计规范声明]
本页所有 **Skill 契约、超时配置字段、降级状态与分层数据流** 均为**接口设计规范**（Design Contract），**不包含任何未经本仓实测的 VLA 推理延迟、FPS、显存占用、量化掉点或真机任务成功率数据**（延迟单位后续按 ms 采集）。涉及目标硬件的延迟与抖动基准测试，请使用 [端侧三频架构：待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) 实测回填。
:::

## 实验目标 \{#goals}

- 建立相机输入与带单调时间戳的场景感知接口；
- 将自然语言指令转换为可校验的结构化任务描述；
- 设计稳定、带边界约束与降级语义的 Action / Skill 接口；
- 串联 Vision-Language 理解、任务决策、Pupper 执行与独立急停旁路；
- 在 AMD 平台上按可复现口径记录推理延迟、资源占用与异常案例。

## 分层数据流与安全旁路架构 \{#architecture}

VLA 层不应直接生成 12 个关节的每步目标角或力矩。更稳妥的架构是在慢速语义推理与 `50 Hz` 实时运控之间建立**显式 Skill 契约边界**和**免节流急停旁路**，设计理念与 [端侧三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 及 [RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 对齐：

```mermaid
flowchart TB
    subgraph SENSE["1. 感知层"]
        CAM["RGB 相机帧 (单调时间戳)"]
        STATE["本体状态 (位姿 / 速度 / 姿态)"]
        DET["目标检测与空间关系估计 (含置信度)"]
        CAM --> DET
    end

    subgraph PLAN["2. 语言解析与任务层 (低频异步)"]
        CMD["自然语言指令 (如：找到红色的球并走过去)"]
        PARSE["结构化解析与 Grounding (目标 / 属性 / 约束)"]
        DEC["任务决策与重规划"]
        CMD --> PARSE
        DET --> PARSE
        PARSE --> DEC
    end

    subgraph SKILL["3. 技能契约边界 (严禁直出关节力矩)"]
        GATE["参数边界 / 帧龄 / 置信度 / 互斥仲裁"]
        API["observe / walk / turn / stop / get_state"]
        DEC -->|"JSON 结构化调用"| GATE --> API
    end

    subgraph CTRL["4. 实时运控层 (50 Hz 策略 + 250 Hz 物理)"]
        LOCO["Pupper Locomotion (48 维观测 -> 12 维 PD 残差)"]
        PD["底层 PD 位置控制与限幅 (MuJoCo 250 Hz)"]
        ROBOT["Pupper 仿真体 / 执行器"]
        API -->|"受限 (vx, vy, wz)"| LOCO --> PD --> ROBOT
    end

    ESTOP["5. 独立急停旁路 (超时 / 异常 / 人工触发)"]
    ESTOP -.->|"免节流抢占并执行 stop / 卸力"| API
    ESTOP -.->|"保护性制动"| PD
    ROBOT -->|"状态与故障码回流"| STATE
    STATE --> API
    API -->|"执行结果 / 错误码 / 时间戳"| DEC
```

## 实验主线 \{#modules}

| 模块 | 内容 | 阶段产出 |
| :--- | :--- | :--- |
| 01 实验介绍 | 定义任务场景、成功条件与失败类型 | Demo 验收标准 |
| 02 视觉输入 | 获取相机图像并统一时间戳、坐标与预处理 | 稳定的视觉输入 |
| 03 自然语言指令 | 解析目标、属性、动作与约束 | 结构化任务描述 |
| 04 Vision-Language 理解 | 识别目标及其与机器人的空间关系 | 目标与场景状态 |
| 05 Action / Skill 接口 | 封装移动、转向、停止、观察与状态查询 | 可调用技能集合 |
| 06 VLA Pipeline | 串联感知、规划、执行和反馈 | 可观测的任务流程 |
| 07 Pupper 执行 | 将高层动作转换为底层运动命令 | 机器人执行记录 |
| 08 AMD 平台实验 | 记录推理环境、延迟、资源占用与结果 | 可复现实验记录 |
| 09 完整 Demo | 在多目标、遮挡或指令变化下完成任务 | 视频、轨迹与结果报告 |

## Skill 接口契约规范 \{#skill-contracts}

以下表格为**接口设计规范**（**非硬件实测性能**）：所有超时与帧龄上限均以可配置字段名表达，需在目标平台热稳态实测后再填写具体数值，严禁硬编码拍脑袋阈值。

| Skill | 输入参数与边界约束 | 输出结构 | 超时配置字段 | 异常与降级动作 |
| :--- | :--- | :--- | :--- | :--- |
| **`observe`** | `target_query`, `min_confidence`, `max_frame_age_s`（拒绝陈旧帧） | `found`, `bbox / bearing / est_dist`, `confidence`, `frame_ts`, `error_code` | `observe_timeout_s` | 帧龄超限、未检出或置信度不足时返回 `found=false`，不触发移动并交回上层重规划或 `stop` |
| **`walk`** | `vx`, `vy`, `duration_s`（限幅至训练范围以内，避开 `./locomotion` 已定位的 `vx=0.2 m/s` 低速死区假设） | `status`, `elapsed_s`, `actual_vel_mean`, `terminated`, `error_code` | `walk_timeout_s`（须与 `duration_s` 联动封顶） | 参数越界直接拒收；遇跌倒倾向、姿态超限或心跳中断立即转入 `stop` |
| **`turn`** | `wz`, `angle_rad` 或 `duration_s`（限制最大角速度与单次最大转角） | `status`, `delta_yaw`, `elapsed_s`, `error_code` | `turn_timeout_s` | 角速度超限拒收；超时或欠跟踪未收敛时停止旋转并返回实际转角供重规划 |
| **`stop`** | 无必选参数（`reason` 可选日志字段）；须保持**幂等、最高优先级、非阻塞** | `stopped`, `residual_vel`, `ts` | `stop_deadline_s`（硬上限保护） | 任何异常、互斥冲突或急停信号均可抢占触发；零速度指令下维持站立阻尼保护 |
| **`get_state`** | 无必选参数 | `pose`, `vel`, `tilt_deg`, `active_skill`, `last_error`, `state_ts` | `state_timeout_s` | 无法读取最新状态或检测到 `NaN/Inf` 时立即向安全层上报并触发 `stop` |

> **与运动策略实测边界的联动**：[Pupper Locomotion](./locomotion) 的 `v3 precision` 策略在 `vx = 0.4 / 0.6 m/s` 跟踪稳定，但 **`vx = 0.2 m/s` 仍倾向原地站立**；后退与侧移略有超调，偏航略有欠跟踪。因此 `walk` / `turn` 技能封装层必须依赖 `get_state` 的闭环反馈而非开环时长估算距离，且**不可将当前确定性平地仿真策略直接上真机**。

## 分层故障排查表 \{#troubleshooting}

出现任务失败时，按以下 5 层逐级隔离，避免把感知或图形栈问题误判为 PPO 或大模型问题：

| 故障层级 | 典型症状 | 根因排查项 | 隔离与恢复手段 |
| :--- | :--- | :--- | :--- |
| **1. 感知层** | 目标框抖动、空间方位反向、误报旧画面 | 相机外参/坐标系与机身系不一致；缺少单调时间戳导致读到缓存帧；RGB 预处理通道颠倒 | 在关闭语言模型的情况下单独回放 `observe`；校验 `frame_ts` 与 `max_frame_age_s` 门禁 |
| **2. Grounding / 语言层** | 把干扰物当目标、输出非法技能名或低置信度仍强行前进 | 提示词约束不足；模型未输出结构化 JSON；缺失置信度二次校验 | 对所有模型输出做 Schema 强校验与枚举白名单；低置信度一律降级为 `observe` 或 `stop` |
| **3. 技能契约层** | `walk` 与 `turn` 同时竞争指令、参数超界、技能卡死不返回 | 缺乏互斥锁 / 单一状态机仲裁；未配置超时保护或 `stop` 未设最高抢占优先级 | 用单调时钟强制执行 `*_timeout_s`；异常与超时无条件调用幂等 `stop` 并记录 `error_code` |
| **4. 运控执行层** | `walk(vx=0.2)` 原地站立、后退侧移过冲、转向角度不足 | 命中 `v3 precision` 低速死区或跨指令精度边界；开环计时未结合 `get_state` 修正 | 先对照 [Pupper Locomotion 固定基准](./locomotion) 确认底层策略边界，再在技能层引入反馈停止条件 |
| **5. ROCm 与 EGL 层** | `torch.version.hip` 为 `None`、`/dev/kfd` 无权限或离屏渲染报错 | 系统驱动/用户组与 Python wheel 分层错误，或无头服务器未设 `MUJOCO_GL=egl` | 先跑 HIP 张量自检与 `rocminfo` 验证计算栈，再单独排查 EGL / Mesa 图形栈 |

## 复用已有能力 \{#reuse}

本方向不重复讲解 Pupper 搭建、运动学或底层控制。开始前请先完成 [《从零到一搭建四足机器人》](/docs/practices/quadruped/cs123/intro)，或准备等价的模型与技能接口：

- 视觉与语言基础：[CS123 视觉感知](/docs/practices/quadruped/cs123/perception) 与 [CS123 语言控制](/docs/practices/quadruped/cs123/llm-control)；
- 运动策略后端：[Pupper Locomotion](./locomotion)；
- 技能库设计参考：[Quaddle 经典步态与 46 项技能库](/docs/practices/quadruped/quaddle-mujoco/controller-skills)。

## 完成标准与待实测记录 \{#acceptance}

- 指令、视觉输入、模型输出、技能调用和执行结果均带单调时间戳完整记录；
- Demo 成功条件可客观判断，例如目标距离进入阈值且机器人经 `stop` 安全停稳；
- 每个 Skill 均实现参数范围校验、超时退出、错误码返回与最高优先级 `stop` 抢占；
- 至少覆盖目标缺失、识别置信度不足、帧陈旧与运动执行失败四类异常场景；
- 在 AMD 目标硬件上按 [端侧三频架构：待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) 如实记录 **P50 / P95 / P99 / P99.9 / Max** 延迟、资源占用、成功率与典型失败案例。

完成基础 Demo 后，可逐步扩展颜色与物体类别、组合指令、动态目标和多轮反馈，但每次扩展都应保留可独立验证的成功条件。

## 延伸阅读与跨模块互链 \{#further-reading}

- 项目内导航：[Pupper 四足机器人导览](/docs/practices/amd/pupper-control/intro) · [Pupper Locomotion](./locomotion) · [AMD 专区总览](/docs/practices/amd/intro)
- 理论与安全：[VLA 系列导读](/docs/foundations/vla/vla-intro) · [端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [控制器导览](/docs/foundations/controllers/intro)
