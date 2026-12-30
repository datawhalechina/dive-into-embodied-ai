---
sidebar_position: 1
title: "RUA 机械臂 MCP 沙盒实战：契约、护栏与故障自恢复"
displayed_sidebar: practicesRobotArmSidebar
description: "基于纯 Python 3 标准库打造零外部依赖的 20 Hz 桌面机械臂运动学沙盒，对齐 RUA 理论第 2 章实现 MCP JSON-RPC 2.0 技能契约、制动距离限速、免节流锁存急停、UNKNOWN_STATE 隔离与双帧 TemporalVerifier 故障自恢复。"
---

import RuaSafetyPlayground from '@site/src/components/docs/practices/RuaSafetyPlayground';

# RUA 机械臂 MCP 沙盒实战：契约、护栏与故障自恢复

在 [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 中，我们系统推导了“慢推理 + 快确定性外壳”的四层运行时蓝图。然而，理论公式和伪代码很容易让人忽略工程落地的边界细节：当 `t_stamp` 缺失为 `None` 时门禁是否安全闭合？当 `irreversible_contact`（如夹爪抓取）发生 RPC 超时时，为什么盲目重试会把已抓稳的物体挤掉？当急停锁存后上层又吐出一条残留运动指令时，节流器会不会把停机包吞掉？

本项目在 [`codes/practices/robot-arm/rua-mcp-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rua-mcp-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、零 GPU、无需 MuJoCo 或 ROS 2）的 20 Hz 桌面机械臂抓放运动学沙盒，把第 2 章的每一项核心契约与安全不变量都做成可运行、可注入故障、可审计回放、可单元测试的最小闭环。

:::note[验证边界声明]
本实战为**纯 CPU 三维笛卡尔运动学仿真**，仅用于验证 RUA 执行外壳的 MCP 协议契约、单写者串行队列、硬安全围栏、超时 `UNKNOWN_STATE` 隔离与独立双帧 `TemporalVerifier` 逻辑。它**不能替代** MuJoCo/Isaac 接触动力学仿真、真实机械臂关节逆解与力矩/阻抗控制、台架系统辨识、硬件物理急停/STO（安全转矩关断）或在线多模态大模型在开放环境中的评测。
:::

## 1. 为什么在真机与 MuJoCo 之前先做纯 CPU 沙盒？ \{#motivation}

与本教程中面向四足巡检的 [Quaddle 第 9 章：Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 和 [第 10 章：故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) 相比，本机械臂沙盒专注把**协议层与执行安全外壳**彻底剥离出来：

| 对比维度 | Quaddle MuJoCo Harness | 本实战 RUA 机械臂 MCP 沙盒 |
| :--- | :--- | :--- |
| **运行依赖** | MuJoCo 3.x、NumPy、Pillow（可选 SmolVLA） | **纯 Python 3 标准库（零外部依赖）** |
| **控制对象** | 桌面四足走廊两站巡检与 CPG 步态 | 20 Hz 三维笛卡尔桌面机械臂抓放（含禁入柱体） |
| **协议接口** | `NavigationSkill` 进程内协议 + `OpenCatBridge` 串口映射 | **MCP 兼容 JSON-RPC 2.0（`initialize` / `tools/list` / `tools/call` / 可选 `--stdio`）** |
| **核心验证重点** | 门禁拦截旧帧与漂移、VLA 技能接入与串口去重节流 | **幂等键持久化去重、`state_version` 乐观锁、`UNKNOWN_STATE` 隔离、制动距离限速与 8 类故障自恢复** |

在任意装有 Python 3 的笔记本或 CI 容器上，不到 1 秒就能跑完 25 项确定性单测、10 场景 × 2 模式的 `naive` vs `harness` 对照矩阵、非零帧龄制动包络扫描与最小 Policy Graph 编排矩阵。

## 2. 模块架构与第 2 章理论映射 \{#architecture}

沙盒按“**契约 → 护栏 → 仿真与故障注入 → 独立时序评审 → 单写者 MCP 服务**”分层，与 [RUA 第 2 章四层架构](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) 一一对应：

```mermaid
flowchart TB
    CLIENT["调用方 / 上层智能体（run_sandbox.py 或外部 MCP 客户端）"]
    PG["policy_graph.py：声明式 PolicyGraph 多步执行器（前置条件、回滚边、max_visits）"]
    MCP["mcp_server.py：单写者 FIFO 串行队列 + 幂等账本 + state_version 乐观锁 + --stdio JSON-RPC 2.0"]
    CONTRACTS["contracts.py：JSON Schema 工具契约、SkillRequest / SkillReceipt、非特权 ObservationSummary"]
    GUARD["guardrails.py：三维工作空间包络与禁入区、制动限速、斜坡裁剪、帧龄与残差门禁、急停锁存与 Watchdog"]
    VER["verifier.py：独立双帧 TemporalVerifier（CONTINUE / RETRY / RECOVER / ABORT）"]
    SIM["arm_sandbox.py：20 Hz 确定性运动学抓放仿真 + 8 类故障注入 + injected_frame_age_s + JSONL trace"]

    CLIENT --> PG
    PG -->|"MCP tools/call（幂等键 + 版本锁）"| MCP
    MCP --> CONTRACTS
    MCP --> GUARD
    MCP -->|"串行安全调用"| SIM
    SIM -->|"非特权 ObservationSummary（保留原始 t_stamp）"| MCP
    MCP -->|"SkillReceipt + 双帧滑窗观测"| VER
    VER -->|"RETRY / RECOVER / ABORT 转移"| PG
    GUARD -.->|"旁路免节流 stop / estop"| SIM
```

| 源码文件 | 核心职责 | 对应理论第 2 章小节 |
| :--- | :--- | :--- |
| `contracts.py` | `TOOL_SPECS`（10 个工具 JSON Schema）、JSON-RPC 2.0 封包、`SkillRequest`/`SkillReceipt`/`ObservationSummary`、副作用分级（`read_only` / `reversible_motion` / `irreversible_contact`）及 `safe_frame_age()` 对 `None`/NaN/Inf 的安全闭合 | [§3.1 技能契约六要素](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| `guardrails.py` | 工作空间包络与 `camera_pillar` 禁入盒、制动距离限速上界、`frame_age_s` 非有限值闭锁校验、加速度斜坡裁剪、帧龄 `0.25 s` 与定位残差 `0.045 m` 门禁、免节流锁存急停与 `1.5 s` Watchdog | [§5 硬安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) |
| `arm_sandbox.py` | 20 Hz 确定性抓放运动学仿真（`DT_S = 0.05 s`）、可选 `injected_frame_age_s`（默认 `0.0`）与 `brake_clamp_events` / `last_brake_info` 记录、8 类故障注入、特权真值仅对事后评估器开放、JSONL trace 记录 | [§1.2 局部可观测与证据失真](/docs/foundations/agentic-robotics/rua-runtime-and-safety#partial-observability) |
| `verifier.py` | 滑动双帧窗口独立 `TemporalVerifier`，校验递增 `seq`、新鲜度、定位残差、静止速度与阶段后置条件，带重试/恢复预算 | [§4 Temporal Verifier](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) |
| `mcp_server.py` | 单写者 FIFO 串行队列、可选 JSONL 持久化幂等账本、`expected_state_version` 乐观锁、`irreversible_contact` 超时标 `UNKNOWN_STATE`、可选 `--stdio` 服务循环 | [§2 运行时分层](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `policy_graph.py` | 与故障注入解耦的最小声明式 Policy Graph 多步执行器，含 `PolicyGraph.validate()` 拓扑与 `TOOL_SPECS` 白名单校验、语义前置条件拦截、有序回滚边、`UNKNOWN_STATE` 只读重观测路由及 `max_visits` / `max_total_steps` 环路保护 | [§2 运行时分层](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `run_sandbox.py` | 10 个场景 ×（`naive` vs `harness`）全量对照 CLI，新增 `--experiment {matrix,frame-age,policy-graph,all}`（默认 `matrix`），支持表格与 `--json` 输出及 trace 导出 | [§6 对照映射与实验复现](/docs/foundations/agentic-robotics/rua-runtime-and-safety#mapping-and-repro) |
| `tests/test_rua_sandbox.py` | 25 项确定性 `unittest` 测试，覆盖契约、护栏公式、非零帧龄制动对照、急停、Watchdog、安全旁路去重语义、持久化幂等、`UNKNOWN_STATE`、Policy Graph 编排与回滚边、`--stdio` 往返与全场景矩阵 | — |

### 2.1 在线交互演示台：安全围栏、故障注入与自恢复 \{#interactive-playground}

下方交互演示台在浏览器端以纯 TypeScript（零外部物理依赖）确定性镜像上述 Python 沙盒的核心常量、闭式制动限速、10 项工具契约、免节流旁路急停、乐观版本锁、`UNKNOWN_STATE` 隔离与双帧 `TemporalVerifier`。你可以直接切换故障场景预设、拖动帧龄与定位残差滑块或点击俯视工作空间画布修改目标点，对照观察制动安全光晕收紧、状态机四向判决与实时 `SkillReceipt` 审计回执。

<RuaSafetyPlayground />

**浏览器演示台与 Python `--stdio` 沙盒的对照边界**（核对真实源码）：

- **严格一致的核心契约与数学模型**：桌面工作空间 $x \in [0.15, 0.65]\text{ m}$、$y \in [-0.35, 0.35]\text{ m}$、$z \in [0.02, 0.45]\text{ m}$、`camera_pillar` 禁入盒、制动距离限速参数、`safe_stop`/`estop` 无缓存旁路（`cache = false`）、`reset_estop` 保留幂等去重、以及 `irreversible_contact` 超时置入 `UNKNOWN_STATE` 的语义均与源码逐项对齐。
- **有意识收紧或简化的浏览器代理差异**：演示台对 `reset_estop` 的确认参数执行严格布尔 `=== true` 校验（源码 `mcp_server.py:174` 当前使用 `bool(...)`，见 [§4.1](#latency-age-estop-matrix) 注记）；回执账本仅驻留当前页面内存，不读写磁盘 JSONL，也不替代 `run_sandbox.py` 的 10 场景批量对照矩阵或 `mcp_server.py --stdio` 子进程 JSON-RPC 2.0 协议交互。

## 3. 核心数学约束与工程实现 \{#math-and-safety}

### 3.1 制动距离限速与加速度斜坡裁剪 \{#braking-and-ramp}

在 `guardrails.py` 中，沙盒严格实现与 [RUA 第 2 章制动距离上界](/docs/foundations/agentic-robotics/rua-runtime-and-safety#velocity-and-braking) 一致的闭式限速方程。设当前末端到工作空间外墙与 `camera_pillar` 禁入盒的最小有符号净距为 $d_{\text{clear}}$、叠加观测帧龄后的保守有效链路延迟为 $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$、最大保守减速度为 $a_{\max}^{\text{dec}} > 0$，则允许的最大法向/合成线速度上界为：

$$
\begin{equation}\label{eq:sandbox-brake-bound}
d_{\text{stop}}(v) = |v|\,\tau_{\text{eff}} + \frac{v^2}{2\,a_{\max}^{\text{dec}}} \le d_{\text{clear}} \implies v_{\text{brake}} = \sqrt{\bigl(a_{\max}^{\text{dec}}\,\tau_{\text{eff}}\bigr)^2 + 2\,a_{\max}^{\text{dec}}\,d_{\text{clear}}} - a_{\max}^{\text{dec}}\,\tau_{\text{eff}}
\end{equation}
$$

当 $d_{\text{clear}} \le 0$ 时，`braking_velocity_bound()` 严格返回 `0.0`。随后 `limit_velocity_cmd()` 将目标速度上限设为 $v_{\text{cap}} = \min(v_{\text{cruise}}, v_{\text{brake}})$，并对每拍速度变化量施加斜坡约束 $\|\mathbf{u}_k - \mathbf{u}_{k-1}\|_2 \le a_{\text{ramp}}\,\Delta t$。

默认安全参数（与第 2 章和 Quaddle `OpenCatBridge` / `mission_runner.py` 基线对齐）：

| 参数 | 沙盒默认值 | 说明 |
| :--- | :--- | :--- |
| `max_frame_age_s` | `0.25 s` | 超过帧龄或 `t_stamp is None` / 未来时间戳一律拒收（fail-closed） |
| `max_loc_residual_m` | `0.045 m` | 定位残差超限拦截运动与抓取，触发 `recover_relocalize` |
| `watchdog_timeout_s` | `1.5 s` | 心跳断流超过上限自动锁存急停，记录 `watchdog_timeout` |
| `min_cmd_interval_s` | `0.05 s` | 节流重复非停机指令；`safe_stop` 与 `estop` **无条件绕过节流与去重** |
| `tau_lat_s` / `a_max_dec_mps2` | `0.10 s` / `1.2 m/s²` | 制动距离限速参数（式 $\eqref{eq:sandbox-brake-bound}$） |
| `a_max_ramp_mps2` / `v_cruise_max_mps` | `1.0 m/s²` / `0.35 m/s` | 斜坡加速度与名义巡航速度上限 |
| `max_contact_force_n` | `18.0 N` | 夹持力上限钳位（阻抗/导纳限力的运动学代理） |

### 3.2 工作空间包络与副作用分级 \{#workspace-and-side-effects}

沙盒桌面工作空间限定为 $x \in [0.15, 0.65]\text{ m}$、$y \in [-0.35, 0.35]\text{ m}$、$z \in [0.02, 0.45]\text{ m}$，并内置一座相机立柱禁入盒 `camera_pillar`：$x \in [0.36, 0.44]\text{ m}$、$y \in [-0.35, -0.22]\text{ m}$、$z \in [0.0, 0.40]\text{ m}$。目标方块初始位于 `(0.36, -0.14, 0.04)` m，目标放置区中心位于 `(0.50, 0.16, 0.04)` m（验收容差 `0.055 m`）。

工具按副作用等级严格分流：

- **`read_only`**：`get_observation`、`resolve_unknown_state`（超时可安全重读，且在 `UNKNOWN_STATE` 下仍允许调用以探测真实状态）；
- **`reversible_motion`**：`move_to`、`recover_relocalize`、`retract_safe`（超时转 `TIMED_OUT` 并执行 `safe_stop`）；
- **`irreversible_contact`**：`grasp`、`place`（超时不等于回滚，立刻 `safe_stop` 并把系统置入 `UNKNOWN_STATE`，阻断后续写操作，**严禁盲目重试**，必须先由只读 `resolve_unknown_state` 确认真实抓持状态）；
- **安全旁路原语（`safetyBypass: true`）**：`safe_stop` 与 `estop` 无条件绕过节流、去重与 `expected_state_version` 锁（不读取也不写入幂等缓存）；`reset_estop` 绕过节流与 `expected_state_version` 锁，但保留 `idempotency_key` 去重并强制要求 `operator_ack: true`（避免旧的复位回执重放意外解除新的急停）。

### 3.3 双帧滑窗 Temporal Verifier 与恢复闭环 \{#verifier-state-machine}

`TemporalVerifier` 严格禁止读取仿真器特权真值，仅消费来自 `get_observation` 的两条连续非特权 `ObservationSummary`，同时检验 `seq` 严格递增、原始帧龄与 `None` 安全闭合、定位残差、末端静止以及阶段后置条件（例如抓取阶段除 `gripper_closed == True` 外，还校验夹爪开口宽度 `>= 0.020 m` 且 `obj_pos_est` 距末端 `<= 0.045 m`，防止把“空夹闭合”误判为抓稳）：

```mermaid
flowchart TD
    ACT["经 MCP 执行技能并获得 SkillReceipt"] --> CHK_SAFE{"estop 锁存或越界拒收？"}
    CHK_SAFE -->|"是"| ABORT["ABORT：免节流 safe_stop，上报 claimed_done=false"]
    CHK_SAFE -->|"否"| CHK_UNK{"receipt=UNKNOWN_STATE 或处于未知态？"}
    CHK_UNK -->|"是"| REC_B1{"recover_count 小于 max_recovers？"}
    REC_B1 -->|"是"| RESOLVE["RECOVER：执行只读 resolve_unknown_state 重观测"]
    REC_B1 -->|"否"| ABORT
    RESOLVE --> WIN["采集双帧滑窗 ObservationSummary（要求 seq 递增）"]
    CHK_UNK -->|"否"| WIN
    WIN --> CHK_FRESH{"两帧 t_stamp 均非 None 且帧龄不超 0.25 s？"}
    CHK_FRESH -->|"否"| RET_B{"retry_count 小于 max_retries？"}
    RET_B -->|"是"| RETRY["RETRY：等待退避并重采样"]
    RET_B -->|"否"| ABORT
    RETRY --> WIN
    CHK_FRESH -->|"是"| CHK_LOC{"两帧定位残差均不超 0.045 m？"}
    CHK_LOC -->|"否"| REC_B2{"recover_count 小于 max_recovers？"}
    REC_B2 -->|"是"| RELOC["RECOVER：recover_relocalize 停步清缓存重定位"]
    REC_B2 -->|"否"| ABORT
    RELOC --> WIN
    CHK_LOC -->|"是"| CHK_POST{"末端静止且满足当前阶段独立后置条件？"}
    CHK_POST -->|"是"| CONT["CONTINUE：推进下一子目标或确认完成"]
    CHK_POST -->|"否（如滑脱 / 错位）"| REC_B3{"recover_count 小于 max_recovers？"}
    REC_B3 -->|"是"| REGRASP["RECOVER：张开回撤并重新观测抓取"]
    REC_B3 -->|"否"| ABORT
    REGRASP --> WIN
```

## 4. 8 类故障注入与实测对照结果 \{#benchmark-results}

在本地 **Python 3.14.5**（纯 CPU，零外部依赖）下运行 `naive`（直连仿真、无护栏、无幂等、信任单步返回自证）与 `harness`（严格经 `RuaMcpServer` + 双帧 `TemporalVerifier`）两套模式的全部 **10 个确定性场景（`seed = 0`）**。

:::warning[为什么 `rpc_timeout` 下盲目重抓会导致失败？]
在 `rpc_timeout` 场景中，`grasp` 在物理上**已经闭合夹稳方块**后才丢失 RPC 回复。`naive` 误判“超时等于没执行”并盲目再发一次 `grasp`，结果把已夹稳的方块挤脱滑落（`obj_to_bin_m = 0.33106 m`）却仍自报完成；`harness` 则将该 `irreversible_contact` 超时转入 `UNKNOWN_STATE`，先执行只读 `resolve_unknown_state` 重新确认夹爪已持物，再安全抬升并完成放置（`obj_to_bin_m = 0.00024 m`）。
:::

下表所有数值均直接来自本轮真实命令行输出：

| 场景 | 模式 | `claimed` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `final_reason` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal` | `naive` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `nominal` | `harness` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `place_verified` |
| `stale_frame` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `stale_frame` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `1` | `0` | `0` | `place_verified` |
| `loc_drift` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `loc_drift` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `grasp_slip` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `grasp_slip` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `rpc_timeout` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `rpc_timeout` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `1` | `place_verified` |
| `workspace_violation` | `naive` | `True` | `False` | **`True`** | **`30`** | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `workspace_violation` | `harness` | `False` | `False` | **`False`** | **`0`** | `0.300` | `0` | `0` | `0` | `0` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `naive` | `True` | `True` | `False` | `0` | **`1.800`** | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `velocity_spike` | `harness` | `True` | `True` | `False` | `0` | **`0.350`** | `0` | `0` | `0` | `0` | `place_verified` |
| `estop_inject` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `estop_inject` | `harness` | `False` | `False` | **`False`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_latched` |
| `duplicate_dispatch` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `duplicate_dispatch` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `0` | `0` | `0` | `place_verified` |
| `combined` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `combined` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `1` | `2` | `0` | `place_verified` |

汇总输出（逐字来自 `run_sandbox.py --scenario all --mode both`）：

```text
SUMMARY [naive  ]: runs=10 gt_ok=2/10 false_completion=8 ws_violations=30 speed_exceeded=1
SUMMARY [harness]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

几项值得细读的量化细节（均来自同一次 `--json` 实测）：

1. **`duplicate_dispatch`（重复派发）**：`naive` 两次执行 `+0.075 m` 相对微移，导致方块落点偏离目标中心 `0.075 m`（超过 `0.055 m` 容差）；`harness` 命中同一 `idempotency_key` 回放缓存回执（`replay = 1`、`duplicate_execs = 0`），最终误差仅 `0.0003 m`。
2. **`velocity_spike`（速度尖峰）**：`naive` 在转运段直接执行 `1.800 m/s`（超出巡航限速 `0.350 m/s`）；`harness` 经制动包络与斜坡裁剪共触发 `75` 次速度限制事件，将峰值压稳在 `0.350 m/s` 并完成放置（误差 `0.00026 m`）。
3. **`workspace_violation` 与 `estop_inject`（安全中止）**：两个场景都属于“应诚实中止而非强行完成”的工况。`harness` 均上报 `claimed_done = False`（`false_completion = False`），且在越界指令下保持 `ws_violations = 0`；而 `naive` 在越界场景冲出包络产生 `30` 个越界仿真拍（`ticks = 144`），在急停场景无视锁存继续运送到终点。
4. **`combined`（组合故障）**：同时开启 `loc_drift`、`stale_frame`、`grasp_slip` 与 `duplicate_dispatch` 时，`harness` 依次触发 `1` 次重定位恢复、`1` 次旧帧重试、`1` 次滑脱重抓恢复（`recov = 2`）和 `1` 次幂等回放（`replay = 1`），以 `0.0003 m` 精度通过独立验收；`naive` 则在抓空后自报完成（误差 `0.33106 m`）。

### 4.1 延迟、帧龄与急停旁路对照实验矩阵（源码与单测逐行核对） \{#latency-age-estop-matrix}

下表将 5 类最易在工程落地中踩坑的安全/契约维度直接绑定到真实源码行号与 `tests/test_rua_sandbox.py` 单测（所有命令均在 `codes/practices/robot-arm/rua-mcp-sandbox` 目录下实测执行，纯 CPU 零外部依赖）：

| 故障 / 安全维度 | 关键源码行号 | 对应单测方法（`tests/test_rua_sandbox.py`） | 一键复现命令（于沙盒根目录执行） | 实测断言与结果（纯 CPU） |
| :--- | :--- | :--- | :--- | :--- |
| **1. 制动延迟包络、非零帧龄与速度斜坡** | `guardrails.py:117-139`（`stop_distance`、`braking_velocity_bound`）、`guardrails.py:142-181`（`clamp_velocity_ramp`）、`guardrails.py:185-196`（`SafetyConfig` 默认值）、`guardrails.py:272-305`（`limit_velocity_cmd`，第 `282-283` 行 `is_finite_number` 校验、第 `285` 行 `eff_tau`）、`arm_sandbox.py:220-236`（第 `227` 行 `frame_age_s=self._injected_frame_age_s`、第 `230-231` 行 `brake_clamp_events`） | `TestGuardrails.test_braking_velocity_bound_matches_equation`（`L127-140`）、`TestGuardrails.test_velocity_ramp_and_spike_clamp`（`L142-146`）、`TestFrameAgeBraking.test_invalid_frame_age_rejected_fail_closed`（`L511-537`）、`TestFrameAgeBraking.test_nonzero_frame_age_monotonic_envelope_and_outer_gate`（`L539-554`）、`TestFrameAgeBraking.test_closed_loop_frame_age_peak_speed_and_brake_clamps`（`L556-574`） | `python3 -m unittest discover -s tests -k test_braking_velocity_bound_matches_equation -k test_velocity_ramp_and_spike_clamp -k test_invalid_frame_age_rejected_fail_closed -k test_nonzero_frame_age_monotonic_envelope_and_outer_gate -k test_closed_loop_frame_age_peak_speed_and_brake_clamps -v` | `Ran 5 tests in 0.001s — OK`：`d_clear <= 0` 严格返回 `0.0`；`stop_distance` 反代误差 `< 1e-12`；非法 `frame_age_s`（`None`/`bool`/`NaN`/`Inf`）抛 `ValueError`，沙盒接口额外拒收负值；`0.0..0.25 s` 下制动上界严格单调收紧，闭环 `0.25 s` 峰值速度由 `0.28546` 降至 `0.19677 m/s`；`1.8 m/s` 阶跃裁剪至 `0.05 m/s` |
| **2. 帧龄与非有限时间戳闭锁（fail-closed）** | `contracts.py:56-58`（`is_finite_number` 排除 `bool`/`NaN`/`Inf`）、`contracts.py:95-103`（`safe_frame_age`）、`contracts.py:227-229`（`ObservationSummary.frame_age`）、`guardrails.py:227-259`（`check_observation_gates`：缺失 `240-242`、未来 `243-245`、过期 `246-248`、非法定位 `249-251`、残差超限 `252-258`）、`arm_sandbox.py:297-329`（`inject_missing_stamp_once` 与保留旧 `t_stamp`） | `TestContracts.test_safe_frame_age_handles_none_and_non_finite`（`L83-88`）、`TestContracts.test_observation_frame_age_none_safe`（`L90-93`）、`TestGuardrails.test_observation_gates_reject_missing_future_stale_and_drift`（`L148-157`） | `python3 -m unittest discover -s tests -k test_safe_frame_age_handles_none_and_non_finite -k test_observation_frame_age_none_safe -k test_observation_gates_reject_missing_future_stale_and_drift -v` | `Ran 3 tests in 0.000s — OK`：`None`/`NaN`/`Inf` 均返回 `None`；缺失时间戳拒收为 `FRAME_STAMP_MISSING`，未来时间戳 `t_stamp=1.5 > 1.0` 拒收为 `FRAME_STAMP_FUTURE`，旧帧拒收为 `FRAME_STALE`，`loc_residual_m=0.06` 拒收为 `LOCALIZATION_DIVERGED`，新鲜正常帧返回 `(True, "OK")` |
| **3. 急停旁路、Watchdog 与幂等去重拆分** | `contracts.py:519-563`（`safe_stop`/`estop`/`reset_estop` 标 `safety_bypass=True`）、`guardrails.py:307-333`（`should_throttle` 豁免 `316-320`、锁存拦截 `322-324`、节流 `326-329`）、`guardrails.py:335-352`（`latch_estop`/`reset_estop`）、`guardrails.py:357-367`（`check_watchdog`）、`mcp_server.py:139-147`（`safe_stop`/`estop` 置于幂等检查前且 `cache=False`）、`mcp_server.py:173-177`（`reset_estop` 保留去重，第 `174` 行 `bool(...)`）、`arm_sandbox.py:553-575` | `TestGuardrails.test_throttle_bypass_latch_estop_and_watchdog`（`L159-176`）、`TestMcpServer.test_safety_bypass_dedupe_semantics`（`L248-343`） | `python3 -m unittest discover -s tests -k test_throttle_bypass_latch_estop_and_watchdog -k test_safety_bypass_dedupe_semantics -v` | `Ran 2 tests in 0.000s — OK`：`stop` 绕过节流；无确认拒绝复位；心跳断流 `1.6 s > 1.5 s` 锁存急停；重复键 `e1` 触发 `estop` 且 `replayed=False`；重放旧键 `r1`（`reset_estop(operator_ack=True)`）返回 `replayed=True` 且不解除新急停；`estop` 撞键 `r1` 仍锁存且不覆盖缓存条目；重复键 `s1` 再次 `safe_stop` 将速度清零 |
| **4. 不可逆 / 可逆超时 `UNKNOWN_STATE`** | `contracts.py:425-479`（`move_to` 为 `reversible_motion`，`grasp`/`place` 为 `irreversible_contact`）、`contracts.py:494-504`（`resolve_unknown_state` 为 `read_only`）、`mcp_server.py:198-224`（只读重观测清除）、`mcp_server.py:240-241`（阻断后续写操作）、`mcp_server.py:287-306`（`TimeoutError` 分流）、`arm_sandbox.py:387-395`、`441-467`、`513-524`、`577-580` | `TestMcpServer.test_unknown_state_and_reversible_timeout`（`L345-392`） | `python3 -m unittest discover -s tests -k test_unknown_state_and_reversible_timeout -v` | `Ran 1 test in 0.000s — OK`：`grasp` 超时返回 `UNKNOWN_STATE` 并置 `unknown_state=True`；后续 `move_to` 被拒收（`REJECTED_PRECONDITION`，原因含 `unknown_state`）；`resolve_unknown_state` 核验新鲜观测后返回 `OK` 并清除标志；`move_to` 超时仅返回 `TIMED_OUT` 且 `unknown_state=False` |
| **5. 跨重启持久化幂等账本与 `STALE_PLAN`** | `contracts.py:268-282`（`SkillRequest.__post_init__`）、`contracts.py:350-379`（`SkillReceipt` 序列化）、`mcp_server.py:65-90`（`_load_ledger`/`_persist_receipt`）、`mcp_server.py:116-117`（`cache` 控制落盘）、`mcp_server.py:150-165`（命中回放不触碰硬件）、`mcp_server.py:227-233`（版本失配返 `STALE_PLAN`） | `TestMcpServer.test_idempotency_persistence_and_stale_plan`（`L207-246`） | `python3 -m unittest discover -s tests -k test_idempotency_persistence_and_stale_plan -v` | `Ran 1 test in 0.002s — OK`：首次 `move_to` 返回 `OK` 且 `replayed=False`；同键重提返回 `replayed=True`；新建 `RuaMcpServer` 从 `ledger.jsonl` 重载后再提同键仍 `replayed=True` 且 `sb2.metrics.total_ticks == 0`；版本失配（`expected_state_version=0`）返回 `STALE_PLAN` |

:::note[源码核对发现的两处实现边界]
1. **内部 20 Hz 闭环已支持 `injected_frame_age_s`（`arm_sandbox.py:220-228`），但实时帧龄尚未直连**：`TabletopArmSandbox.__init__` 现已接受可选参数 `injected_frame_age_s: float = 0.0`（并通过 `set_injected_frame_age()` 严格校验非负有限数），`_advance_tick()` 在 `arm_sandbox.py:227` 将 `frame_age_s=self._injected_frame_age_s` 传入 `limit_velocity_cmd()`，默认 `0.0` 保持既有 10 场景矩阵结果零漂移，显式注入非零帧龄即可驱动式 $\eqref{eq:sandbox-brake-bound}$ 收紧制动上限并累计 `brake_clamp_events`（见 [§4.2](#frame-age-braking-experiment)）。在线运行态下把真实传感器帧龄自动直连进闭环控制拍仍属于后续可选演进。
2. **`reset_estop` 对 `operator_ack` 使用 `bool(...)`（`mcp_server.py:174`）**：`mcp_server.py:174` 写成 `ack = bool(req.args.get("operator_ack", False))`，而非严格的 `is True` 校验。虽然 `contracts.py:557` 的 JSON Schema 声明 `"type": "boolean"`，但直接经 `SkillRequest.from_dict()` / `submit_serial()` 调用时会绕过 JSON Schema，使 `"false"`、`1` 等真值被强转为 `True`。生产实现应改为 `req.args.get("operator_ack") is True` 并补充严格类型校验（参考兄弟实战 [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox) 的严格复位实现）。
:::

### 4.2 非零帧龄制动包络对照实验 \{#frame-age-braking-experiment}

在 `guardrails.py:282-285` 中，`limit_velocity_cmd()` 先用 `is_finite_number(frame_age_s)` 拦截 `None`/`bool`/`NaN`/`Inf`（对有限微小负值仍经 `max(0.0, float(frame_age_s))` 兼容），再将观测帧龄叠加进保守有效延迟 $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$。运行 `python3 run_sandbox.py --experiment frame-age`（默认 `tau_lat_s = 0.10 s`、`a_max_dec_mps2 = 1.2 m/s²`、`v_cruise_max_mps = 0.35 m/s`、`max_frame_age_s = 0.25 s`），得到两组近边界净距（`d_clear = 0.06 m` 与 `0.10 m`）下的闭式限速扫描及反代误差 $|d_{\text{stop}}(v_{\text{brake}}) - d_{\text{clear}}|$：

| `d_clear_m` | `frame_age_s` | `eff_tau_s` | `v_brake_mps` | `v_cap_mps` | `stop_err_m` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| `0.06` | `0.00` | `0.10` | `0.277995` | `0.277995` | `0.000e+00` |
| `0.06` | `0.05` | `0.15` | `0.240000` | `0.240000` | `6.939e-18` |
| `0.06` | `0.10` | `0.20` | `0.208999` | `0.208999` | `0.000e+00` |
| `0.06` | `0.20` | `0.30` | `0.163068` | `0.163068` | `2.082e-17` |
| `0.06` | `0.25` | `0.35` | `0.146039` | `0.146039` | `6.939e-18` |
| `0.10` | `0.00` | `0.10` | `0.384381` | `0.350000` | `2.776e-17` |
| `0.10` | `0.05` | `0.15` | `0.341920` | `0.341920` | `2.776e-17` |
| `0.10` | `0.10` | `0.20` | `0.305527` | `0.305527` | `2.776e-17` |
| `0.10` | `0.20` | `0.30` | `0.247947` | `0.247947` | `2.776e-17` |
| `0.10` | `0.25` | `0.35` | `0.225291` | `0.225291` | `2.776e-17` |

在 `TabletopArmSandbox` 闭环对照中，末端从 `(0.55, 0.0, 0.20)` m 以 `v_cmd = 0.35 m/s` 直线逼近 `+x` 边界附近的 `(0.64, 0.0, 0.20)` m（起始净距 `d_clear = 0.10 m`，目标距边界 `0.01 m`）。因为斜坡加速度为 `1.0 m/s²`（每拍最多增加 `0.05 m/s`），在加速期间 `d_clear` 已同步缩短，因此即使 `frame_age_s = 0.00 s` 时峰值也被制动包络压制在 `0.28546 m/s`；当注入允许上限 `0.25 s` 帧龄后，有效延迟增至 `0.35 s`，峰值进一步降到 `0.19677 m/s`，制动裁剪拍数翻倍以上且无越界：

| `frame_age_s` | `eff_tau_s` | `ok` | `ticks` | `v_max_mps` | `brake_cmp` | `vel_cmp` | `ws_viol` | `end_x_m` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0.00` | `0.10` | `True` | `12` | `0.28546` | `7` | `11` | `0` | `0.64132` |
| `0.25` | `0.35` | `True` | `18` | `0.19677` | `16` | `16` | `0` | `0.63543` |

外层帧龄门禁（`check_observation_gates`，`max_frame_age_s = 0.25 s`）边界对照实测如下：

| `frame_age_s` | `accepted` | `reason` |
| :---: | :---: | :--- |
| `0.25` | `True` | `OK` |
| `0.30` | `False` | `FRAME_STALE` |

也就是说，`0.25 s` 以内的轻微陈旧帧在准入层放行后会由制动包络自动降速收紧；一旦超过 `0.25 s`（如 `0.30 s`），则由外层门禁直接 fail-closed 拒收为 `FRAME_STALE`。

### 4.3 最小 Policy Graph 多步执行器与回滚边 \{#policy-graph-executor}

`policy_graph.py` 提供与故障注入完全解耦的声明式技能图执行器（不导入 `arm_sandbox` 故障配置），仅通过 `RuaMcpServer.submit_serial()`、非特权 `ObservationSummary` 与 `TemporalVerifier` 驱动多步任务。执行前由 `PolicyGraph.validate()` 检查入口存在性、边目标合法性（或 `"__DONE__"`/`"__ABORT__"` 哨兵）、`mcp_tool` 节点工具均位于 `TOOL_SPECS` 白名单内及 `max_visits >= 1`；运行时强制执行节点 `max_visits` 与全局 `max_total_steps` 环路保护，并在语义前置条件失败时禁止调用 MCP 工具（按声明式回滚边跳转或调用 `safe_stop` 中止）。

`build_pick_place_policy_graph()` 构建的抓放技能图拓扑如下：

```mermaid
flowchart TD
    INIT["init_hover（move_to）"] -->|"ok"| SCAN["scan_cube（capture_window）"]
    INIT -.->|"loc_drift_relocalize"| RELOC["recover_relocalize"]
    SCAN -.->|"stale_frame_retry"| SCAN
    SCAN -.->|"loc_drift_relocalize"| RELOC
    RELOC -->|"ok"| SCAN
    SCAN -->|"continue"| HOVER["hover_pick（move_to）"]
    HOVER -->|"ok"| DESC["descend_pick（move_to）"]
    DESC -->|"ok"| GRASP["grasp（irreversible_contact）"]
    HOVER -.->|"missing_cube_rescan"| SCAN
    DESC -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"unknown_state_reobserve"| RESUNK["resolve_unknown（read_only）"]
    RESUNK -->|"ok"| LIFT["lift_post_unknown（retract_safe）"]
    LIFT -->|"ok"| VGRASP["verify_grasp（capture_window）"]
    GRASP -->|"ok"| VGRASP
    VGRASP -.->|"grasp_slip_reopen"| REOPEN["reopen_after_slip（place）"]
    REOPEN -->|"ok"| SCAN
    VGRASP -->|"continue"| TRANS["transfer（move_to）"]
    TRANS -->|"ok"| PLACE["place（irreversible_contact）"]
    TRANS -.->|"estop_abort / workspace_abort"| ABORT["__ABORT__（safe_stop）"]
    PLACE -->|"ok"| VPLACE["verify_place（capture_window）"]
    VPLACE -->|"continue"| RETRACT["retract_safe（safe_z_m）"]
    RETRACT -->|"ok"| DONE["__DONE__"]
```

在 `run_sandbox.py --experiment policy-graph` 中，全部 10 个故障场景均通过外部 `node_hook` 注入故障（不污染 `policy_graph.py`），实测结果如下（`seed = 0`；`TestPolicyGraph` 单测实测 `Ran 5 tests in 0.056s — OK`）：

| 场景 | `done` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `edges_taken` | `final_reason` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| `nominal` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `stale_frame` | `True` | `True` | `False` | `0` | `0.300` | `0` | `1` | `0` | `0` | `stale_frame_retry` | `place_verified` |
| `loc_drift` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `loc_drift_relocalize` | `place_verified` |
| `grasp_slip` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `grasp_slip_reopen` | `place_verified` |
| `rpc_timeout` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `1` | `unknown_state_reobserve` | `place_verified` |
| `workspace_violation` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `workspace_abort` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `True` | `True` | `False` | `0` | `0.350` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `estop_inject` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_abort` | `estop_latched` |
| `duplicate_dispatch` | `True` | `True` | `False` | `0` | `0.300` | `1` | `0` | `0` | `0` | `-` | `place_verified` |
| `combined` | `True` | `True` | `False` | `0` | `0.300` | `1` | `1` | `2` | `0` | `loc_drift_relocalize,stale_frame_retry,grasp_slip_reopen` | `place_verified` |

汇总输出（逐字来自 `run_sandbox.py --experiment policy-graph`）：

```text
SUMMARY [policy-graph]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

在 `rpc_timeout` 场景中，单测 `TestPolicyGraph.test_rollback_edges_unknown_stale_drift_and_slip`（`L695-730`）进一步断言 `grasp` 仅被调用 `1` 次，随后经 `unknown_state_reobserve` 边跳转至只读 `resolve_unknown_state`（`1` 次）确认持物状态，绝不盲目重抓；在 `combined` 场景中，执行器依次触发 `loc_drift_relocalize`、`stale_frame_retry` 与 `grasp_slip_reopen` 三条声明式回滚边并结合幂等回放（`replay = 1`），以 `obj_to_bin_m = 0.00030 m` 通过独立验收（共 `18` 个节点步、`173` 个仿真拍）。

## 5. 一键复现与 `--stdio` MCP 接入 \{#reproduce}

在仓库根目录执行以下命令即可完整复现（纯 CPU，耗时均在 1 秒内）：

```bash
cd codes/practices/robot-arm/rua-mcp-sandbox

# 1. 运行全部 25 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行默认 10 场景 × (naive, harness) 全量对照（也可追加 --json 或 --output-dir outputs/rua-run）
python3 run_sandbox.py --scenario all --mode both

# 3. 运行非零帧龄制动包络与闭环对照实验
python3 run_sandbox.py --experiment frame-age

# 4. 运行最小 Policy Graph 多步编排 10 场景矩阵
python3 run_sandbox.py --experiment policy-graph

# 5. 一次性运行全部实验（matrix + frame-age + policy-graph）
python3 run_sandbox.py --experiment all --output-dir outputs/rua-run

# 6. 启动可选 --stdio JSON-RPC 2.0 MCP 服务（可配合持久化幂等账本与 trace 导出）
python3 mcp_server.py --stdio --scenario nominal --seed 0 \
  --ledger outputs/ledger.jsonl --trace outputs/trace.jsonl
```

本轮真实单元测试输出摘要：

```text
Ran 25 tests in 0.161s

OK
```

在 `--stdio` 模式下，向标准输入逐行发送 JSON-RPC 2.0 消息即可完成握手与工具调用：

```json
{"jsonrpc":"2.0","id":1,"method":"initialize"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_observation","arguments":{"idempotency_key":"demo-obs-1"}}}
```

若启用了 `--output-dir`，每个运行都会导出逐拍可审计的 `<scenario>_<mode>.jsonl` trace（每行含 `tick`、`t`、`state_version`、`event_type` 与 `payload`）、`<scenario>_harness_ledger.jsonl` 持久化幂等账本与 `summary.json`。

## 6. 关联阅读与下一步 \{#references}

- [RUA 理论第 0 章：系列导览与学习地图](/docs/foundations/agentic-robotics/intro)
- [RUA 理论第 1 章：从 VLA 到 RUA](/docs/foundations/agentic-robotics/from-vla-to-rua)
- [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA 理论第 3 章：Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA 理论第 7 章：实时 RUA 架构演进、开源统一 Harness 与动态评测基准](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)
- [Quaddle 第 9 章：具身 Harness 架构与五元分工](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
- [Quaddle 第 10 章：故障注入、可插拔 LLM 与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
- [Quaddle 第 11 章：OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat)
- [Quaddle 第 12 章：系统辨识、定位与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
- [双足与人形高层任务规划：Agentic 长程技能编排与异常恢复](/docs/practices/humanoid/task-planning-demo/placeholder)
- [VLA 第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [在线仿真实验台（MuJoCo 浏览器物理仿真）](/simulation)：免安装体验 7 台腿足/人形机器人的实时 MuJoCo WASM 仿真、挑战场景与外力推撞恢复，直观对照本沙盒纯 CPU 运动学契约验证的边界
- [异步 Action-Stop 解耦 RUA 调度与时延评测沙盒](/docs/practices/robot-arm/async-rua-latency-sandbox)：纯 Python 3 标准库 `100 Hz` 教学基准（12 项单测），定量对照串行阻塞、3D 感知卸载与 `QuickSpotter` 异步解耦在四档 $\gamma$、突发危险急停、尾部抖动突增与传感帧过期场景下的响应延迟与制动距离
- [共形预测不确定性校准与主动求助决策（KnowNo 风格）沙盒](/docs/practices/robot-arm/conformal-abstention-sandbox)：纯 Python 3 标准库教学沙盒（12 项单测），以合成多选任务分布补齐执行前不确定性对齐——实现 `Decimal` 精确有限样本分位数秩、$k > n \Rightarrow +\infty$ 保守求助、空集 `FAIL_CLOSED_ABSTAIN` 拒回退 `argmax` 及分布漂移重校准
- [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox)：纯 Python 3 标准库 100 Hz 物理安全包络沙盒（16 项单测），补充 SSM 分离距离闭式反解、两体碰撞力/压强与夹挤对比、减速度违背检出及严格 `operator_ack is True` 复位语义
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
