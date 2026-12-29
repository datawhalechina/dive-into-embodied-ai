---
title: "双足与人形高层任务规划：Agentic 长程技能编排与异常恢复"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "将低频 RUA / VLM 语义规划、确定性行为树与 Robot Harness 执行外壳和高频人形全身技能/WBC 衔接的工程指南：双时间尺度形式化、技能契约与无缝切换、四级安全回退、九类异常自恢复矩阵与验证边界。"
---

# 双足与人形高层任务规划：Agentic 长程技能编排与异常恢复

强化学习运控能让双足或人形机器人走得稳、抗得住外力推撞，甚至在专用策略下从俯卧/仰卧爬起来，但它本身并不理解“走到桌旁确认红杯子位置、弯腰抓起并放到托盘里；中途如果被打滑推倒，先自主起身再重观测继续”这类多步语义任务。一旦任务拉长到跨阶段物理交互，仅仅把大语言模型直接接到 `walk()` 或关节目标上，很快会暴露三类系统性失效：**慢速推理阻塞快回路平衡、缺少契约校验与幂等隔离导致的重复执行或误报完成，以及跌倒、打滑、空抓和接触超时后的失控重试。**

面向这一工程断层，本指南对齐站内 [RUA 理论主线第 0–3 章](/docs/foundations/agentic-robotics/intro) 与 [Unitree G1](/docs/practices/humanoid/unitree-g1/) / [双足动态平衡](/docs/practices/humanoid/balance-control/placeholder) / [人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder) / [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) / [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)，给出从**双时间尺度分层架构、技能原语与无缝切换、四级响应式行为树安全回退、双帧滑窗 ReAct 重规划，到九类典型故障自恢复矩阵**的完整工程蓝图。

> **证据口径与蓝图声明**：文中 JSON 技能契约、行为树拓扑与 Python 门禁仲裁代码均为**概念性架构蓝图**，并非仓库内已部署的 29-DoF 人形任务规划服务源码；所有具体定量参数均仅追溯至站内已核验源码与实验记录（详见 [验证边界声明](#verification-boundary)），**不包含任何未实测的人形真机长程任务成功率或 VLM 推理延迟数据**。

## 1. 分层任务规划架构 \{#hierarchical-architecture}

直接让多模态大模型（VLM / LLM）以 50 Hz 输出 12–29 维关节目标既受制于尾延迟，也无法守住动态平衡与物理安全底线。主流工程路线是**快慢解耦分层架构**：低频语义层负责“做什么与异常裁决”，确定性行为树与 Robot Harness 执行外壳负责“准不准做、怎么安全切换、超时怎么停”，高频全身技能 / WBC 负责“如何协调双腿、腰部与双臂保持平衡并执行动作”。

```mermaid
flowchart TB
    U["自然语言长程指令 + 非特权机载观测（RGB / 本体 / 标定）"] --> PLAN["低频语义规划层（RUA / VLM · event 驱动异步调用）<br/>子目标分解 · 语义消歧 · 开放异常重规划"]
    OFFLOAD["确定性 3D 感知卸载<br/>反投影 · 位姿/接触解算 · 落点与可达性检查"] --> PLAN

    subgraph HARNESS["确定性执行外壳（Behavior Tree + Robot Harness · 单写者 FIFO）"]
        QUEUE["幂等去重 idempotency_key + 版本锁 expected_state_version"]
        GATE["前置硬门禁：帧龄含 None 闭锁 · 定位残差 · 直立度 · UNKNOWN_STATE"]
        BT["四级优先级响应式行为树仲裁<br/>急停锁存 → 跌倒起身 → 局域恢复 → 主任务序列"]
        TRANS["技能切换平滑：EMA/线性插值 · 清相位与 LSTM h/c 缓存 · 残差限幅"]
    end

    subgraph WBC["高频全身技能与控制层（典型 50 Hz 策略 / 200–1000 Hz 物理或内环）"]
        S1["移动技能：walk_to / 速度跟踪（如 G1 12-DoF LSTM）"]
        S2["恢复技能：stand_up 专用起身（防空翻正则）"]
        S3["交互技能：look_at / reach_and_grasp / place_on / execute_motion_skill"]
        PD["底层关节 PD / 力矩限幅 / 阻抗或导纳控制 + DDS / CAN 通信"]
    end

    TV["独立双帧 Temporal Verifier<br/>滑窗非特权 ObservationSummary（递增 seq · t_stamp · 后置条件）"]
    BYPASS["免节流安全旁路：safe_crouch_or_stop / estop（cache=False）<br/>Watchdog · NaN 锁存 · 独立硬件急停 / STO"]
    TRACE["只读审计 Trace（JSONL：单调时间戳、状态版本与拒收原因）"]

    PLAN -->|"结构化技能契约 Tool Call"| QUEUE
    QUEUE --> GATE
    GATE --> BT
    BT --> TRANS
    TRANS --> S1
    TRANS --> S2
    TRANS --> S3
    S1 --> PD
    S2 --> PD
    S3 --> PD
    PD -->|"不可变非特权状态快照（seq, t_stamp, state_version）"| TV
    TV -->|"CONTINUE：推进 state_version"| PLAN
    TV -->|"RETRY / RECOVER：有界重采或局域恢复"| BT
    TV -->|"ABORT：如实上报 claimed_done=false"| BYPASS
    BYPASS -.->|"无条件绕过节流、去重与版本锁"| PD
    GATE -.->|"追加写门禁事件"| TRACE
    TV -.->|"追加写评审结论"| TRACE
```

该分层在时间尺度上与 [端侧部署与三频异步架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 及 [VLA 第 10 章：RTC 实时执行](/docs/foundations/vla/rtc_realtime_execution) 保持一致：低频 Agent 仅在任务启动、阶段切换或遇到未覆盖异常时被唤醒（`event` 驱动），绝不阻塞高频闭环与停机路径。

### 双时间尺度形式化方程 \{#dual-timescale-equation}

对齐 [RUA 第 1 章 §1](/docs/foundations/agentic-robotics/from-vla-to-rua#formal-formulation) 的双时间尺度记号，将行为树安全仲裁与带隐状态的全身技能切换显式纳入高频侧，得到面向人形长程任务的闭环形式化表述：

$$
\begin{equation}\label{eq:humanoid-agentic-loop}
(k_m, p_m) = \mathcal{A}(h_m, o_m, \mathcal{T}, \ell), \qquad
k_t = \mathcal{B}(x_t, e_t, k_m), \qquad
\mathbf{u}_t = \mathcal{H}\!\Bigl(x_t, e_t, \boldsymbol{\pi}_{k_t}(o_t, s_t, \mathbf{h}_t; p_{k_t})\Bigr)
\end{equation}
$$

式 $\eqref{eq:humanoid-agentic-loop}$ 中各符号含义与量纲约定如下：

| 符号 | 类型 / 维度约定 | 物理与系统含义 |
| :--- | :--- | :--- |
| $m$ | 离散整数索引 | **低频语义规划步**（`event` 驱动：仅在启动、子目标完成或未覆盖异常时触发，不在每个控制周期调用大模型） |
| $t$ | 离散整数索引 | **高频控制与执行仲裁步**（如人形策略层典型 `50 Hz`，`dt = 0.02 s`；底层仿真/内环可达 `200–1000 Hz` 或更高） |
| $\ell$ | 自然语言任务规范 | 上层输入的多阶段长程指令与约束目标（如目标物体、放置区域与安全限制） |
| $\mathcal{T}$ | 有限技能契约集合 | 在线允许调用的白名单技能原语集合（如 `walk_to`、`look_at`、`reach_and_grasp`、`place_on`、`stand_up`、`execute_motion_skill`） |
| $h_m$ | 结构化历史摘要 | 低频侧持有的任务进度、已验证阶段、失败计数与只读 `SkillReceipt` 摘要（不含仿真特权真值） |
| $o_m,\; o_t$ | 非特权多模态观测 | 规划步与控制步获取的机载/外部相机图像及确定性 3D 卸载特征（保留原始采集时间戳 `t_stamp`） |
| $\mathcal{A}$ | 低频推理智能体 | RUA / VLM 任务规划器，输出当前期望技能标识 $k_m \in \mathcal{T}$ 及其语义/目标参数 $p_m$ |
| $x_t$ | Harness 状态机状态 | 当前子目标版本 `state_version`、阶段计时、重试/恢复计数、`UNKNOWN_STATE` 标志与急停锁存标志 `estop_latched` |
| $e_t$ | 运行时证据元数据 | 带单调时间戳的硬门禁输入：帧龄 `t - t_stamp`、定位残差、机身直立度、足底接触状态、心跳年龄与数值有限性标志 |
| $\mathcal{B}$ | 响应式行为树仲裁器 | 按四级安全优先级决定当前拍**真正生效**的技能 $k_t$（例如急停锁存或跌倒时强制覆盖上层请求的 $k_m$） |
| $s_t$ | 本体感受状态向量 | 局部位姿/角速度、投影重力、关节角与角速度、足端接触与夹爪状态（例如 G1 12-DoF 基线观测为 `47` 维） |
| $\mathbf{h}_t$ | 策略内部记忆状态 | 跨步延续的状态缓存（如周期步态相位 $\phi$、上一拍动作 `last_action` 及 LSTM 隐状态 `h_in / c_in`）；**切换技能时必须按规则清零** |
| $p_{k_t}$ | 生效技能参数 | 执行当前技能 $k_t$ 所需的参数（来自 $p_m$，或来自行为树固定安全参数如回撤/安全蹲停参数） |
| $\boldsymbol{\pi}_{k_t}$ | 底层全身技能策略 | 对应 $k_t$ 的控制器或策略网络（经典 IK/MPC/PD、ONNX 行走/起身 RL 策略、或高频全身解码器） |
| $\mathcal{H}$ | 确定性执行外壳 | 在指令抵达执行器前强制执行前置门禁、过渡平滑插值、斜坡与力矩限幅、Watchdog 与免节流急停拦截 |
| $\mathbf{u}_t$ | 底层执行指令向量 | 经安全裁剪后的关节目标位姿、速度、力矩或安全停机指令（含 `safe_crouch_or_stop` / `estop` 输出） |

### 三类人形全身控制（WBC）后端选型对照 \{#wbc-paradigms}

行为树与 Harness 外壳下方接入的高频技能 $\boldsymbol{\pi}_{k_t}$ 通常呈现三类控制架构（详析见 [人形全身运动跟踪 §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) 与 [Unitree G1 第 3 章 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc)）：

| 后端架构 | 控制耦合方式 | 核心优势 | 主要局限与工程代价 | 与 Agentic Harness 衔接方式 |
| :--- | :--- | :--- | :--- | :--- |
| **单体全身策略（Monolithic WBC）** | 单一 RL 网络联合输出下肢 + 腰 + 双臂目标（如 `29-DoF`） | 显式利用全身角动量抵消扰动，动态一致性高 | 训练维数高、调参耦合重；新增交互技能常需联合重训 | 作为整包 `execute_motion_skill` 或专有操作原语封装，切换时需重点清缓存与平滑过渡 |
| **解耦上下肢（Decoupled）** | 下肢 RL 行走策略（如 `G1 12-DoF`）+ 上肢独立 IK / 轨迹跟踪 / PD | 工程模块化强，上肢可快速接入遥操作或桌面规划栈，易于分边回归 | 把上肢挥动与负载视为未建模扰动；大幅伸臂或重载易压窄平衡裕度 | 分别暴露 `walk_to` 与 `look_at` / `reach_and_grasp`，但由 Harness 施加限速、姿态前置门禁与下肢观测耦合 |
| **分层 Latent WBC（如 GR00T WBC / SONIC）** | 上层 VLA 输出低频 Latent Action Token，底层预训练全身解码器（`GEAR-SONIC`）以 `50 Hz` 统筹 `29-DoF` | 兼顾开放语义泛化与全身动态平衡，避免大参数 VLA 直接回归 29 关节 | 预训练与 3B 级 VLA（如 `Isaac-GR00T N1.7`）微调需多卡集群（`4–64+ GPU`）；单卡工作站（如 `RTX 4080 SUPER 16GB`）更适合 MuJoCo 联调、C++20 + TensorRT / ONNX Runtime 部署与采集客户端调试 | Harness 将低频 Latent Token 生成与底层 `50 Hz` 解码隔离在慢/快通道，并在解码输出前叠加硬安全围栏与独立双帧验收 |

## 2. 技能原语（Skill Primitives）与无缝切换 \{#skill-primitives}

直接向大模型暴露底层关节接口既慢又危险；必须将底层策略与控制原语封装为**语义清晰、显式声明副作用等级、自带前后置条件与非特权证据回执的工具函数**。

### 核心技能原语契约表 \{#skill-contract-table}

| 技能原语 | 典型输入参数 | `side_effect_class` | 前置条件（确定性门禁） | 独立后置条件（非特权核验） | 非特权 `SkillReceipt` 关键字段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `walk_to` | 目标相对位姿 `(dx, dy, dyaw)`、巡航限速、`timeout_s` | `reversible_motion` | `estop_latched == false`、`UNKNOWN_STATE == false`、帧龄与定位残差未超限、机身直立且双足状态合法 | 到达目标水平/偏航容差、机身保持直立与低速静止（双帧一致）、无碰撞告警 | `status`、`state_version_before/after`、`t_decision`、`t_stamp`、`pose_est`、`residual_m`、`upright_est`、`reason` |
| `look_at` | 目标俯仰/偏航角或像素兴趣区、`timeout_s` | `reversible_motion`（纯图像查询请改用 `read_only` 的 `get_observation`） | 急停未锁存、关节角在颈/头部限位内、帧时间戳有效（`t_stamp` 非 `None`） | 头部到达目标角容差并稳定，回传新鲜帧（递增 `seq`）与确定性 3D 反投影结果 | `status`、`t_decision`、`t_stamp`、`seq`、`head_pose_est`、`det_summary`、`reason` |
| `reach_and_grasp` | 确定性 3D 工具解算的目标位姿与抓取构型、夹持力上限、`timeout_s` | `irreversible_contact` | 急停未锁存、无 `UNKNOWN_STATE`、机身直立且停稳、帧龄新鲜、目标在当前支撑多边形可达包络内 | **双帧验证**：夹爪闭合且开口/电流/视触觉提示非空夹、物体估计位置随末端稳定保持；严禁只认 `ok: true` | `status`（超时转 `UNKNOWN_STATE`）、`t_stamp`、`gripper_width_m`、`contact_est`、`ee_pose_est`、`obj_pos_est` |
| `place_on` | 目标支撑面 3D 位姿、释放力阈值、`timeout_s` | `irreversible_contact` | 急停未锁存、无 `UNKNOWN_STATE`、前置持物核验通过、机身稳定停靠、放置点在工作空间与净距内 | **双帧验证**：夹爪张开并安全抬离、物体估计位姿落入目标区容差且无滑落/倾覆 | `status`（超时转 `UNKNOWN_STATE`）、`t_stamp`、`gripper_width_m`、`obj_to_target_m`、`settled`、`reason` |
| `stand_up` | 姿态恢复模式标识、力矩/角加速度安全上限、`timeout_s` | `irreversible_contact`（含地面接触；超时须先只读重观测） | 急停未锁存、无未处理硬件过流/过温/`NaN`、周围净空满足翻身包络 | 连续记录机身高度与直立度稳态爬升并满足双足支撑（评测必须关闭延迟重置，防 RSI 假起身） | `status`（超时转 `UNKNOWN_STATE`）、`t_stamp`、`root_z_est`、`upright_est`、`reset_count`、`reason` |
| `safe_crouch_or_stop` | `reason`（安全原因标签） | 安全旁路原语（`safetyBypass: true`，`cache=False`） | **无条件放行**：绕过节流、幂等缓存与 `expected_state_version` 锁 | 立即切换阻尼/静止或受控下蹲降重心状态（依据本体能力选择），并锁定非安全写工具直至满足恢复条件 | `status`、`t_decision`、`reason`、`estop_latched`（**不写入幂等缓存**） |
| `execute_motion_skill` | 注册表技能名（如经验证的 `kick`、`turn`、`crouch`）、参数与 `timeout_s` | 按技能清单声明（无接触为 `reversible_motion`，踢击/推拉等接触技能为 `irreversible_contact`） | 技能名在白名单注册表内、机身直立且满足该技能专属初始包络、无 `UNKNOWN_STATE` | 独立核验对应技能结束姿态、机身直立度及任务目标状态（如球位移或朝向） | `status`、`skill_name`、`t_stamp`、`upright_est`、`post_evidence`、`reason` |

> **关于 `reset_estop` 的独立语义**：与无条件放行且 `cache=False` 的 `safe_crouch_or_stop` / `estop` 不同，解除急停的 `reset_estop` 虽然绕过节流与 `expected_state_version` 锁，但**保留 `idempotency_key` 去重并强制要求 `operator_ack: true`**（与仓内 `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py` 一致），防止历史复位回执被网络重放而意外解除新的急停锁存。

### 概念性技能契约 JSON 蓝图 \{#skill-contract-json}

对齐 [RUA 第 2 章 §3.1 技能契约六要素](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements)（`preconditions`、`postconditions`、`idempotency_key` / `expected_state_version`、`timeout_s`、`side_effect_class`、`evidence_schema`）及 MCP 沙盒契约约定，下面以人形伸手抓取为例给出**概念性架构蓝图**（其中 `0.25 s` 帧龄、`0.045 m` 定位残差与 `18.0 N` 夹持力代理上限沿用仓内 Quaddle 与 RUA 机械臂 MCP 沙盒默认值作示意，目标位姿、速度与超时亦为示意值，真机必须按系统辨识重新标定）：

```json
{
  "tool": "reach_and_grasp",
  "side_effect_class": "irreversible_contact",
  "idempotency_key": "task018-cup-grasp-001",
  "expected_state_version": 42,
  "timeout_s": 6.0,
  "cancel_policy": "safe_crouch_or_stop_and_mark_unknown",
  "args": {
    "target_pose_base_m": [0.42, -0.08, 0.86],
    "approach_speed_mps": 0.12,
    "max_contact_force_n": 18.0
  },
  "preconditions": {
    "require_estop_clear": true,
    "require_no_unknown_state": true,
    "require_upright": true,
    "require_stationary_base": true,
    "max_frame_age_s": 0.25,
    "max_localization_residual_m": 0.045
  },
  "postconditions": {
    "require_dual_frame_increasing_seq": true,
    "require_fresh_frame": true,
    "require_gripper_closed": true,
    "require_non_empty_grasp_evidence": true,
    "require_obj_near_ee": true
  },
  "evidence_schema": {
    "required_fields": ["t_decision", "t_stamp", "seq", "state_version", "upright_est", "gripper_width_m", "contact_est"],
    "reject_on_missing_or_non_finite_timestamp": true
  }
}
```

### 技能无缝切换与上下肢耦合护栏 \{#skill-transition}

在多技能切换时，即便单个 ONNX 策略各自稳定，粗糙的“直接硬切”仍会诱发摔倒与过流。工程上必须落实四条切换护栏：

1. **前置条件强制拦截（Precondition Interception）**：任意运动或操作技能启动前由 Harness 确定性求值状态门禁。例如检测到机器人未处于直立状态时，强制拦截 `walk_to`、`reach_and_grasp` 或 `execute_motion_skill` 并优先路由至 `stand_up`；检测到 `UNKNOWN_STATE` 时阻断一切写工具，仅放行只读重观测。
2. **过渡平滑与状态缓存清零（Transition EMA & Cache Reset）**：
   - 在切换不同策略权重后的过渡窗口（概念设计中常取 `0.2–0.5 s`，具体须按本体动态响应与执行器限速实测整定）内，对目标关节角施加线性插值或指数滑动平均（EMA），避免电机出现瞬时阶跃冲击；
   - **必须同步清零新策略的历史状态缓存**：包括上一拍动作 `last_action`、周期步态相位计数器 $\phi$（例如 Unitree G1 `12-DoF` 基线采用周期 `T = 0.8 s` 的 $[\sin 2\pi\phi, \cos 2\pi\phi]$ 相位编码）以及循环网络的隐状态。正如 [Unitree G1 第 2 章 §3](/docs/practices/humanoid/unitree-g1/sim2sim-and-web#web-lstm-onnx) 在浏览器 `simulation/runtime/g1.mjs` 中展示的无状态 LSTM ONNX 设计（显式拆分 `h_in / c_in` 与 `h_out / c_out`，`64` 维，`127 KB`，误差 `1.19e-6`），显式重置 `h / c / action` 是杜绝旧技能历史污染的前提。
3. **上下肢角动量耦合约束**：人形并非“双腿上装了两只固定机械臂”。根据 [双足动态平衡 §2](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) 与 [人形全身运动跟踪 §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling)，上肢操作通过三条通道扰动平衡：
   - **准静态质心偏移**：前伸双臂或持物会压缩支撑多边形前缘裕度（在小型本体上尤其敏感，如 MicroDuck 源码注释记录其 `280 g` 头部约占整机质量 `38%`、脚跟距踝轴仅 `20 mm`，迫使其躯干 CoM 随机化上限从 `±30 mm` 回调至 `±15 mm`）；
   - **俯仰 / 横滚角动量扰动**：急挥臂产生 $\dot{L}_y, \dot{L}_x$，直接平移质心力矩枢轴点（CMP）；
   - **偏航反作用力矩**：$\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$ 经支撑脚传递到地面，摩擦不足时触发扭转打滑与航向漂移。因此切换到 `reach_and_grasp` / `place_on` 时应主动限制上肢角加速度、压低底盘速度或切入稳态站立，并在必要时把上肢构型反馈给下肢策略。
4. **残差动作保护（Zero Residual = Baseline）**：若在基线跟踪策略或参考轨迹上叠加残差校准网络，必须沿用 [人形全身运动跟踪 §5](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real) 的有界结构 $\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}(\mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\, \mathbf{q}_{\min},\, \mathbf{q}_{\max})$ 并叠加动作变化率与力矩上限（参见小尺度四足原型 [Quaddle 第 4 章：残差 PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) 的 `0.12` 幅值缩放、`8 rad/s` 变化率与 `±0.245 N·m` 舵机限幅），确保残差失控时无法瞬间打满硬件极限。

## 3. 行为树（Behavior Tree）安全回退与门禁仲裁 \{#behavior-tree}

相比容易膨胀成“面条跳转”的手写状态机（FSM），**响应式行为树（Reactive Behavior Tree）**天然适合人形长程任务：根节点采用**优先级回退（Fallback `?`）**，每个执行周期按从高到低顺序实时重评估，只要高优先级安全条件触发，就会立即抢占低优先级主任务。

```mermaid
flowchart TB
    ROOT["? 根节点（Priority Fallback：每周期自左向右实时重评估）"]

    subgraph L1["优先级 1：急停 / Watchdog / NaN 锁存"]
        B1["→ 序列 1"]
        C1["条件：estop_latched 或 Watchdog 超时 或 观测/动作含 NaN/Inf"]
        A1["动作：免节流 safe_crouch_or_stop / estop（cache=False）<br/>锁存等待人工 reset_estop(operator_ack=true) + 硬件 STO"]
        B1 --> C1
        B1 --> A1
    end

    subgraph L2["优先级 2：跌倒保护与自主起身"]
        B2["→ 序列 2"]
        C2["条件：机身失稳 / 跌倒检测触发（如倾角越界或高度骤降）"]
        A2["动作：中断主任务并清相位/LSTM 缓存 → 调用专用 stand_up<br/>（闭环核验连续 root_z 爬升；失败或超时转安全停机/UNKNOWN_STATE）"]
        B2 --> C2
        B2 --> A2
    end

    subgraph L3["优先级 3：局域故障恢复（有界预算）"]
        B3["? 回退 3（仅放行对应恢复工具）"]
        R_UNK["UNKNOWN_STATE → 仅允许只读 resolve_unknown_state 重观测"]
        R_STALE["旧帧 / t_stamp 缺失 → fail-closed 停步并退避重采"]
        R_SLIP["打滑 / 定位漂移 → 降速停步并执行重定位 recover_relocalize"]
        R_GRASP["空抓 / 滑脱 → 张爪安全回撤并局部重观测重抓"]
        B3 --> R_UNK
        B3 --> R_STALE
        B3 --> R_SLIP
        B3 --> R_GRASP
    end

    subgraph L4["优先级 4：主任务序列（受版本锁与单写者约束）"]
        B4["→ 序列 4（Main Task）"]
        M1["1. look_at + 确定性 3D 感知卸载"]
        M2["2. walk_to 接近并停稳（检查足底与残差）"]
        M3["3. reach_and_grasp 抓取 + 双帧核验"]
        M4["4. 收臂降速转移至放置位"]
        M5["5. place_on 放置 + 双帧核验"]
        B4 --> M1 --> M2 --> M3 --> M4 --> M5
    end

    ROOT --> B1
    ROOT --> B2
    ROOT --> B3
    ROOT --> B4
```

### 按安全语义拆分幂等策略 \{#idempotency-safety-split}

安全原语切忌“一刀切”塞进同一张幂等缓存表，否则会引入两类致命漏洞：**缓存命中吞掉第二次急停**，或者**历史复位回执重放误解除了新的急停**。必须按安全语义严格拆分（与 `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py` 一致）：

| 原语类别 | 是否绕过节流与 `expected_state_version` 锁 | 是否进入幂等去重 `_seen` | `cache` 写入策略 | 原因说明 |
| :--- | :---: | :---: | :---: | :--- |
| **`safe_crouch_or_stop` / `estop`** | **是（置于幂等检查之前）** | **否** | **`cache=False`** | 急停与安全停机必须每次立即直达底层仲裁，绝不能被旧回执短路或污染账本 |
| **`reset_estop`** | **是（可跨版本解锁）** | **是（保留去重）** | **`cache=True`**（且须 `operator_ack: true`） | 防止网络重传或旧复位指令重放时意外清除**新发生**的急停锁存 |
| **普通只读工具**（`get_observation`、`resolve_unknown_state`） | 否（仍受 Watchdog 检查，但允许在 `UNKNOWN_STATE` 下调用） | 按请求幂等键处理 | `cache=True` | 超时后可安全重读以查明物理现状，严禁伪造新鲜时间戳 |
| **普通写技能**（`walk_to`、`reach_and_grasp`、`place_on`、`stand_up`、`execute_motion_skill`） | 否（严格走 FIFO 队列与乐观锁） | **是** | `cache=True` | 防止重复派发造成两次微移/两次推挤；版本失配直接拒收为 `STALE_PLAN` |

### 概念性 Python 门禁仲裁蓝图 \{#python-gate-blueprint}

下面这段片段展示单写者执行外壳如何在每条技能请求到达时落实上述 `safe_frame_age` fail-closed 检查、免节流急停（`cache=False`）、带去重与人工确认的 `reset_estop`、跌倒抢占与 `UNKNOWN_STATE` 隔离：

```python
# 概念性架构蓝图（非仓库可直接运行模块；真实接口须对接平台守护进程与硬件 STO）
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal["OK", "REJECTED_PRECONDITION", "STALE_PLAN", "TIMED_OUT", "UNKNOWN_STATE"]


def safe_frame_age(now: float | None, t_stamp: float | None) -> float | None:
    """安全计算帧龄：缺失、布尔值或非有限值（NaN/Inf）一律返回 None 以触发 fail-closed。"""
    def _finite(v: Any) -> bool:
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v))

    if not _finite(now) or not _finite(t_stamp):
        return None
    return float(now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    state_version_before: int
    state_version_after: int
    t_stamp: float | None
    reason: str
    replayed: bool = False


class HumanoidDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_crouch_or_stop(self, reason: str) -> None: ...
    def estop(self, reason: str) -> None: ...
    def reset_estop(self, operator_ack: bool) -> tuple[bool, str]: ...
    def check_watchdog(self, now: float) -> bool: ...
    def set_unknown_state(self, flag: bool, reason: str) -> None: ...
    def reset_policy_caches(self) -> None: ...
    def run_skill(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class HumanoidGateArbiter:
    def __init__(self, daemon: HumanoidDaemon) -> None:
        self._d = daemon
        self._seen: dict[str, SkillReceipt] = {}  # 生产环境应使用带 TTL 的持久化账本

    def _record(
        self, req: dict[str, Any], status: Verdict, ver_before: int,
        t_stamp: float | None, reason: str, *, cache: bool = True,
    ) -> SkillReceipt:
        after = self._d.snapshot()
        rec = SkillReceipt(
            idempotency_key=req["idempotency_key"], tool=req["tool"], status=status,
            state_version_before=ver_before, state_version_after=after["state_version"],
            t_stamp=t_stamp, reason=reason,
        )
        if cache:
            self._seen[rec.idempotency_key] = rec
        return rec

    def _obs_fresh_and_finite(self, snap: dict[str, Any], max_age_s: float) -> tuple[bool, str]:
        age = safe_frame_age(snap.get("t"), snap.get("t_stamp"))
        if age is None or age < 0.0:
            return False, "FRAME_TIMESTAMP_INVALID"
        if age > max_age_s:
            return False, f"FRAME_STALE:{age:.3f}s"
        if snap.get("has_nan_state", False):
            return False, "NAN_STATE_DETECTED"
        return True, "OK"

    def dispatch_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool, key = req["tool"], req["idempotency_key"]
        snap = self._d.snapshot()
        ver_before = snap["state_version"]

        # 1. 免节流安全旁路置于幂等检查之前，且 cache=False
        if tool == "safe_crouch_or_stop":
            self._d.safe_crouch_or_stop(req.get("reason", "safe_stop"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "safe_stop", cache=False)
        if tool == "estop":
            self._d.estop(req.get("reason", "estop_requested"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "estop_latched", cache=False)

        # 2. 幂等重放检查（保护普通写技能与 reset_estop，不重复驱动硬件）
        if key in self._seen:
            c = self._seen[key]
            return SkillReceipt(
                c.idempotency_key, c.tool, c.status, c.state_version_before,
                c.state_version_after, c.t_stamp, f"idempotent_replay:{c.reason}", replayed=True,
            )

        # 2b. reset_estop 绕过节流与版本锁，但保留去重并强制 operator_ack=True
        if tool == "reset_estop":
            ok, reason = self._d.reset_estop(operator_ack=req.get("args", {}).get("operator_ack") is True)
            return self._record(req, "OK" if ok else "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), reason)

        # 3. 优先级 1：Watchdog 与 NaN 检测
        if self._d.check_watchdog(snap["t"]) or snap.get("has_nan_state", False):
            self._d.estop("watchdog_or_nan")
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "watchdog_or_nan")

        # 4. 只读观测与重观测：允许在 UNKNOWN_STATE 或跌倒态下查询真实状态
        pre = req.get("preconditions", {})
        if tool == "get_observation":
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "observed")
        if tool == "resolve_unknown_state":
            ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
            if not ok_obs:
                return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
            self._d.set_unknown_state(False, "reobserved_fresh_state")
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "unknown_state_resolved")

        # 5. 乐观锁、急停锁存与 UNKNOWN_STATE 隔离
        if req["expected_state_version"] != ver_before:
            return self._record(req, "STALE_PLAN", ver_before, snap.get("t_stamp"), "state_version_mismatch")
        if snap.get("estop_latched"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "estop_latched")
        if snap.get("unknown_state"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "unknown_state_locked")

        # 6. 帧龄（fail-closed）与优先级 2 跌倒抢占
        ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
        if not ok_obs:
            self._d.safe_crouch_or_stop(obs_reason)
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
        if not snap.get("is_upright", False) and tool != "stand_up":
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "fallen_require_stand_up")
        if tool != "recover_relocalize" and snap.get("loc_residual_m", math.inf) > pre.get("max_localization_residual_m", 0.045):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "localization_diverged")

        # 7. 执行技能：切换前清相位与 LSTM 缓存；接触类超时锁入 UNKNOWN_STATE
        self._d.reset_policy_caches()
        side_effect: SideEffect = req["side_effect_class"]
        try:
            res = self._d.run_skill(tool, req.get("args", {}), float(req["timeout_s"]))
        except TimeoutError:
            self._d.safe_crouch_or_stop("skill_timeout")
            if side_effect == "irreversible_contact":
                self._d.set_unknown_state(True, f"{tool}_timeout")
                return self._record(req, "UNKNOWN_STATE", ver_before, snap.get("t_stamp"), "timeout_unknown_state")
            return self._record(req, "TIMED_OUT", ver_before, snap.get("t_stamp"), "timeout_safe_stop")
        return self._record(req, "OK", ver_before, res.get("t_stamp"), "skill_executed_pending_verify")
```

> **提示**：上述蓝图把最终“是否成功”故意标为 `skill_executed_pending_verify`，真正的阶段推进权必须交给下一节的独立双帧 `TemporalVerifier`，避免底层执行器自证完成。

## 4. ReAct 闭环与异常重规划 \{#replanning}

真实物理世界必然出现意外（推撞摔倒、足底打滑、目标滑落或视野遮挡）。高层规划不能写成一次性开环脚本，而应采用带独立核验的 **Observe → Think → Act → Independent Verify** 闭环：

```mermaid
flowchart LR
    OBS["Observe<br/>带原始 t_stamp 的非特权快照"] --> THINK["Think（低频 / event 触发）<br/>RUA/VLM 选择技能或重规划"]
    THINK --> ACT["Act（经 Behavior Tree + Harness）<br/>门禁检查 · 缓存清零 · 技能执行"]
    ACT --> VER["Independent Verify<br/>双帧滑窗 TemporalVerifier"]
    VER -->|"CONTINUE：双帧一致且满足后置"| OBS
    VER -->|"RETRY / RECOVER：未超预算"| ACT
    VER -->|"ABORT / 规划器异常：max_retries=0"| STOP["safe_crouch_or_stop<br/>claimed_done=false + 留存 Trace"]
```

1. **双帧滑窗独立核验（Dual-Frame Sliding Window）**：单帧画面容易被运动模糊、遮挡掠过或缓存旧图欺骗。参考 [RUA 第 2 章 §4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier)（及 `Agentic Robot` 双视角滑窗思路）与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox#verifier-state-machine)，评审器仅消费至少两帧连续的非特权 `ObservationSummary`，同时校验：**`seq` 严格递增**、`t_stamp` 均非 `None` 且帧龄不超上限、定位残差未超限、机器人处于稳态静止，以及阶段专属后置条件（如抓稳不能只看夹爪闭合，必须叠加开口宽度、接触/电流或视触觉滑移证据）。
2. **严禁执行器自证完成（No Self-Attestation）**：把执行器的返回状态与独立验收判据物理隔离。本仓两组纯 CPU 实测已直接量化这一纪律的价值：
   - **Quaddle 走廊故障注入 30 回合对照**（[第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection)）：排除按预期停车的封路工况后，开启本地门禁的 `fixed` 与 `event` 组均达到 **`8/8` 零误报**，而关闭门禁且直接信任单步返回的 `step` 组仅真实通过 **`2/8`、产生 `6` 次误报完成**；
   - **RUA 机械臂 MCP 沙盒 10 场景对照**（[沙盒 §4](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results)）：`naive` 模式（自报完成）仅 `gt_ok=2/10` 且出现 **`8` 次误报完成**，而 `harness` 模式达到 `gt_ok=8/10`（其余 2 个为应诚实中止的越界与急停场景）且 **`false_completion=0`**；尤其在 `rpc_timeout` 场景下，`naive` 盲目重抓挤落方块（误差 `0.33106 m`），`harness` 锁入 `UNKNOWN_STATE` 并先重观测确认后稳妥放置（误差 `0.00024 m`）。
3. **预算护栏与 `PlannerBackend max_retries=0` 纪律**：
   - 为单个技能设置壁钟超时、独立 `retry_max`（针对瞬时旧帧/模糊）与 `recover_max`（针对漂移/滑脱），以及整段阶段预算（对照 Quaddle `harness/mission_runner.py` 中 `--stage-budget` 默认 `60.0 s`、`inspect()` 上限 `3` 次尝试、`wait_for_fix()` 上限 `35` tick = `3.5 s`）；
   - **禁止盲目重试慢速云端规划器**：对齐 Quaddle `PlannerBackend` 实现——`OpenAI(timeout=20, max_retries=0)` 配合 `allowed_actions` 白名单。规划请求超时（`model_error`）或返回非法幻觉动作（`model_invalid_action`）时**一律不自动重试**，立刻降级 `abort` 并触发安全停机，留存原始输入输出至 JSONL Trace。
4. **区分单回合恢复（Acting）与跨回合演化（Evolving）**：若某类故障（如持续性打滑、机构干涉或标定偏置）反复耗尽恢复预算，继续在 prompt 里增加“请再试一次”毫无意义；应把结构化 Trace 送入 [RUA 第 3 章](/docs/foundations/agentic-robotics/building-and-evolving-agents) 所述的离线 Building / Evolving 流程修复资产、重做 SysID 或重训策略。

## 5. 人形长程任务异常自恢复矩阵 \{#recovery-matrix}

下表整合双足动力学约束、仓内已核验实验边界与 RUA 运行时契约，覆盖人形长程任务中最典型的 **9 类故障**（表中所有量化值均追溯至仓内对应文档或源码，标注为“架构默认示意”的阈值在真机上须通过系统辨识重测）：

| 异常类别 | 典型触发特征 | 门禁与幂等处置 | 行为树 / Verifier 动作 | 确定性恢复路径与中止边界 | 站内核验参考 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. 足底打滑 / 摩擦退化 / 偏航漂移** | 切向反力逼近静摩擦锥 $F_t \le \mu F_n$；上肢快挥诱发 $\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$ 导致脚底扭滑或航向持续偏移 | 拦截高加速度指令与大幅挥臂，避免持续失稳加速 | `RECOVER`（局域降速稳姿） | 切换低步频稳态步态或收臂降质心，限制上肢角加速度并重新对齐航向；低摩擦边界参考 Flamingo 扫测（$\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$），超恢复预算转 `ABORT` | [双足动态平衡](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) · [Flamingo §5](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) |
| **2. 推撞跌倒与 RSI 假起身陷阱** | 外力推撞突破恢复包络（参考：G1 12-DoF 侧推 `pushSpeed=0.55 m/s` 可保 `minZ>0.65 m, minUp>0.90`；29-DoF AMP 可从 `300 N` 恢复，但 `560 N` 硬推倒地至 `root_z=0.07 m` 后 `12 s` 仅抬至 `~0.20 m`；MicroDuck 行走 `±0.3 m/s` / 拾取 `±0.15 m/s`） | 优先级 2 抢占；立即拦截 `walk_to` / `reach_and_grasp`；清相位与 LSTM `h/c` 缓存 | `RECOVER`（切入专用 `stand_up`）→ 失败则 `ABORT` | 调用多姿态初始分布与防空翻正则训练的专用 `stand_up`；**验收铁律**：必须关闭延迟重置（禁留 `delay_reset_env_ratio=1.0` / `max_delay_steps=250`，改为 `1e7`）并连续记录 `root_z(t)` 与 `done/reset` 防止 **RSI 瞬移假起身**；失败或超时切 `safe_crouch_or_stop` | [Unitree G1 第 3 章](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) · [双足平衡 §3](/docs/practices/humanoid/balance-control/placeholder#rl-push-recovery) |
| **3. 空抓 / 搬运途中滑落** | 夹爪闭合但开口宽度、电机电流、视触觉滑移信号或双帧视觉显示未持稳物体 | 禁止虚报抓取成功，拦截带空手进入转移与 `place_on` | `RECOVER`（受 `recover_max` 限制） | 停步降速、张爪安全回撤，重新调用 `look_at` 与 3D 卸载确认物体位姿后有界重抓；耗尽预算如实上报未完成 | [视触觉与灵巧手](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [RUA MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **4. 不可逆接触超时（`UNKNOWN_STATE`）** | `reach_and_grasp`、`place_on`、`stand_up` 或推拉门等 `irreversible_contact` 技能 RPC 超时 | **严禁盲目重试**；立即免节流 `safe_crouch_or_stop` 并锁入 `UNKNOWN_STATE`，阻断一切写工具 | `RECOVER`（先只读探测） | 仅放行只读 `resolve_unknown_state` 重观测真实持物/直立/接触状态（对照沙盒 `rpc_timeout` 避免二次挤压掉落）；确认后再推进、抬升或 `ABORT` | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [RUA MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results) |
| **5. 旧帧 / 时间戳缺失** | `t - t_stamp > max_frame_age_s`（仓内 Quaddle/沙盒默认 `0.25 s`），或 `t_stamp` 为 `None`、`NaN/Inf`、未来时刻 | `safe_frame_age` **fail-closed 拒收**；禁将旧图喂给 VLM/VLA 或作完成证据 | `RETRY`（有界退避重采） | 立即发免节流停步，退避后重采并校验 `seq` 严格递增（参考 Quaddle `combined` 拦截首帧帧龄 `11.3 s`）；超 `retry_max` 转 `ABORT` | [ODO 与时间戳](/docs/foundations/perception/odo-timestamps-state-estimation) · [Quaddle 第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **6. 里程计漂移 / 定位残差超限** | 里程计与视觉/Tag/回环估计偏差超上限（仓内 Quaddle/沙盒默认 `0.045 m`） | 拦截继续 `walk_to` 与盲抓，防止偏位撞桌或误报到站 | `RECOVER`（停步重定位） | 立即停步并清动作缓存，执行 `recover_relocalize` / 等待收敛（参考 Quaddle `wait_for_fix` `3.5 s` 上限）；超预算转 `ABORT` | [Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [ODO 与时间戳](/docs/foundations/perception/odo-timestamps-state-estimation) |
| **7. 重复下发 / `STALE_PLAN`** | 网络重传命中相同 `idempotency_key`，或急停/人工接管导致 `state_version` 已推进 | 单写者队列按幂等账本回放原回执；版本失配直接拒收为 `STALE_PLAN` | `CONTINUE`（幂等回放）或触发重规划 | 杜绝微移/推挤执行两次（`duplicate_execs=0`），杜绝人工干预后旧指令重放 | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [RUA MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **8. 规划器超时 / 幻觉动作** | LLM/VLM 网络异常/超时（`model_error`）或吐出不在 `allowed_actions` 白名单内的动作（`model_invalid_action`） | 规划调用禁盲目重试（对照 `PlannerBackend` `timeout=20 s`、`max_retries=0`） | `ABORT` | 立即降级 `safe_crouch_or_stop`，完整记录模型原始输入输出至 Trace 供离线排查，严禁执行未登记动作 | [Quaddle 第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#live-llm) |
| **9. 急停 / Watchdog / NaN 数值异常** | 人工急停、心跳断流（仓内 `OpenCatBridge`/沙盒默认 `watchdog_timeout_s=1.5 s`）或观测/推理出现 `NaN/Inf`（如 MicroDuck `nan_state` 检查） | **优先级 1 安全旁路**绕过节流、去重与版本锁（`cache=False`），锁存急停 | `ABORT`（停机锁存） | 阻断一切非安全写工具；软件复位须经保留幂等去重且带 `operator_ack: true` 的 `reset_estop`；高功率人形真机必须叠加物理急停 / STO 断电 | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [MCP 沙盒 §4.1](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) · [CAN 与 MCU](/docs/foundations/communication/can-mcu) |

## 6. 跨模块互链矩阵 \{#cross-module-links}

本页在整套教程体系中承担“**高层 Agentic 智能 ↔ 人形动态全身控制 ↔ 确定性安全外壳**”的枢纽角色，与以下已发布专题双向衔接：

| 关联领域 | 站内章节入口 | 与人形 Agentic 任务规划的衔接点 |
| :--- | :--- | :--- |
| **RUA 理论主线（第 0–3 章）** | [0. 系列导览](/docs/foundations/agentic-robotics/intro) · [1. 从 VLA 到 RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [2. 运行时、MCP 契约与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [3. Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | 提供双时间尺度公式、六要素技能契约、延迟/帧龄/制动上界方程、Temporal Verifier 与跨回合 Trace 演化方法 |
| **Unitree G1 全链路专题** | [总览](/docs/practices/humanoid/unitree-g1/) · [1. 奖励与训练动力学](/docs/practices/humanoid/unitree-g1/reward-and-training) · [2. Sim2Sim 与浏览器 LSTM](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [3. AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | 提供 12-DoF 无状态 LSTM 显式 `h/c` 重置规范、29-DoF AMP 推撞边界（`300 N / 560 N`）与 RSI 假起身警示、防空翻 Get-Up 与 GR00T WBC / SONIC 分层架构 |
| **双足动态平衡** | [双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder) | 支撑多边形、LIPM / ICP（DCM）、质心角动量 CMP 扩展、静摩擦锥约束与 MicroDuck / Flamingo / G1 抗推配方 |
| **全身运动跟踪** | [人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder) | 上下肢动态耦合三通道、三类 WBC 后端对比、残差 Sim2Real 保护公式与 Sim2Sim 上线前 7 条门禁 |
| **视触觉感知与时间同步** | [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) | 为 `reach_and_grasp` / `place_on` 提供滑移与接触后置证据，阐明异频时间戳偏差与原始 `t_stamp` 不可篡改原则 |
| **端侧多频与通信底座** | [端侧部署与三频异步架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RTC 实时执行](/docs/foundations/vla/rtc_realtime_execution) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) | 将低频语义推理与中/高频动作块消费、硬实时控制及物理急停 / STO 总线隔离开来 |
| **移动操作（跨本体参照）** | [移动操作总览](/docs/practices/mobile-manipulation/placeholder) | 对比轮式底盘 + 机械臂场景下的 IRM 停靠、收臂搬运、外参链与 RUA 长程任务异常矩阵 |
| **RUA 机械臂 MCP 沙盒** | [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)（直达 [§4.1 对照实验矩阵](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)） | 提供纯 Python 3 零依赖可运行实现：单写者 FIFO、JSONL 幂等账本、`safe_frame_age`、`reset_estop(operator_ack)`、`UNKNOWN_STATE` 与双帧 `TemporalVerifier` |
| **Quaddle Harness 实战** | [第 9 章：Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [第 10 章：故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [第 11 章：OpenCat 桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [第 12 章：系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | 提供 30 回合 `fixed/step/event` 故障矩阵、`PlannerBackend max_retries=0`、免节流 `stop` / `estop` 与 Level 0–4 分级上线门禁 |

## 7. 仓库内可直接动手复现的关联项目 \{#hands-on}

虽然本仓目前尚未交付 29-DoF 人形真机 VLM 全链路闭环工程，但已提供多条从零 GPU 到多技能运控的可复现入口，覆盖本指南每一层组件：

- **LLM Tool Calling + 视觉闭环（入门对照）**：[CS123 第 7 章：语言控制](/docs/practices/quadruped/cs123/llm-control) 与 [第 8 章：视觉感知追球](/docs/practices/quadruped/cs123/perception) —— 展示如何把底层步态封装为 Tool API，用 Function Calling / ReAct 循环拆解多步任务。
- **双足多技能底层池与课程学习**：[MicroDuck RL 教程](/docs/practices/humanoid/microduck-rl/)、[实验记录与创意动作](/docs/practices/humanoid/microduck-rl/experiment-notes) 与 [12 步跳墙越障课程](/docs/practices/humanoid/microduck-rl/wall-curriculum) —— 构建行走、起身、拾取、踢球与翻滚等独立技能权重及动作链课程；需准确说明：**MicroDuck 历史记录含 18 个模式回放，不代表全部通过完成度验收**（详见 `experiment-notes.md` 的固定条件筛选说明）。
- **全尺寸人形运控与分层 WBC**：[Unitree G1 人形运控总览](/docs/practices/humanoid/unitree-g1/) 与 [3. AMP / 起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions) —— 精读 12-DoF 无状态 LSTM 部署、29-DoF AMP 推撞实录与 SONIC Latent Action 分层接口。
- **轻量 VLA 分层与具身 Harness（四足可复现）**：[Quaddle 第 6 章：VLA 分层架构与数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data)、[第 9 章：Harness 架构与五元分工](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 与 [第 10 章：故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) —— 在纯 CPU（`--skill-backend expert`）或 10 GB 显存前提（SmolVLA）下打通“导航 → 故障门禁 → 独立评审 → 串口干跑”闭环。
- **纯 CPU 协议契约与故障自恢复沙盒（机械臂）**：[RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) —— 零第三方依赖，秒级运行 `17` 项确定性单测与 `10` 场景 × `naive/harness` 全量对照，直观验证 `UNKNOWN_STATE`、幂等回放与双帧 `TemporalVerifier`。
- **零配置浏览器在线仿真实验室**：打开 [在线仿真实验室](/simulation)，选择 **Unitree G1**、**Unitree H1**、**Unitree H1-2** 或 **MicroDuck**，使用 `WASD / QE` 控制并按 **`P`** 体验闭环外力推撞与跨步恢复（无状态 LSTM / PPO 在浏览器 WASM MuJoCo 中实时运行）。

### 验证边界声明 \{#verification-boundary}

:::note[诚实声明与真机安全边界]
- **架构蓝图非已部署代码**：本页第 2 节的 JSON 技能契约、第 3 节的行为树拓扑与 Python 门禁仲裁代码均为**概念性工程蓝图**，用于阐述与 RUA 理论第 2 章一致的接口与不变量，不代表仓库内已包含可直接驱动 29-DoF 人形真机的任务规划服务。
- **零虚构指标承诺**：本页**不报告任何未在仓库中实测核验的人形真机长程任务成功率、VLM 端到端推理延迟、并发吞吐或外部 Benchmark 排名**。
- **已核验参数溯源**：文中所引具体数值均严格追溯至仓库既有文档与源码——Quaddle Harness / `OpenCatBridge`（`0.25 s` 帧龄、`0.045 m` 定位残差、`0.085 m` 站点容差、`60.0 s` 阶段预算、`timeout=20 s / max_retries=0`、`watchdog_timeout_s=1.5 s`、30 回合 `8/8` 零误报 vs `step` `2/8` 含 `6` 次误报、`combined` 首帧旧图 `11.3 s`）；RUA 机械臂 MCP 沙盒（10 场景 `naive` `gt_ok=2/10, false_completion=8` vs `harness` `gt_ok=8/10, false_completion=0`，`rpc_timeout` 误差 `0.33106 m` vs `0.00024 m`）；Unitree G1（12-DoF 浏览器 `pushSpeed=0.55 m/s`、`minZ>0.65 m`、`minUp>0.90`、无状态 LSTM `127 KB / max_err=1.19e-6`；29-DoF AMP `300 N` 恢复 vs `560 N` 倒地 `12 s` 仅抬至 `~0.20 m` 及 RSI 延迟重置假起身陷阱）；MicroDuck（`±0.3 m/s` 行走与 `±0.15 m/s` 拾取推撞、脚跟位于踝轴后 `20 mm`、`280 g` 头部占比约 `38%`、CoM 上限 `±15 mm`、以及“历史记录含 18 个模式回放，不代表全部通过完成度验收”）。
- **真机部署前置条件**：在真实高功率人形本体上电前，必须完成目标硬件系统辨识（质量/惯量/摩擦/电机延迟/制动滑行距离）、外参标定、关闭延迟重置后的连续起身验收，并按 [Quaddle 第 12 章分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) 逐级推进；**任何软件急停与行为树护栏均不可替代独立的物理急停按钮与硬件安全转矩关断（STO）回路**。
:::
