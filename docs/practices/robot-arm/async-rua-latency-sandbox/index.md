---
title: "异步 Action-Stop 解耦 RUA 调度与时延评测沙盒"
sidebar_label: "异步 RUA 时延沙盒"
sidebar_position: 5
displayed_sidebar: practicesRobotArmSidebar
description: "纯 Python 3 标准库实现 100 Hz 教学级异步 Action-Stop 解耦 RUA 调度与时延敏感任务评测沙盒：对比串行阻塞、3D 感知卸载与 FlashRUA 风格异步解耦（QuickSpotter）在四档时钟推进倍率 gamma、移动目标拦截、突发危险急停、慢规划器尾部抖动与传感帧过期场景下的延迟、超调与制动距离，含 12 项确定性单测与 AST 安全审计。"
---

# 异步 Action-Stop 解耦 RUA 调度与时延评测沙盒

在 [RUA 理论第 7 章：实时 RUA 架构演进、开源统一 Harness 与动态评测基准](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) 中，我们系统梳理了**长程推理-实时延迟两难**（Horizon–Latency Dilemma），并给出了同步回合延迟分解、`QuickSpotter` 异步抢占裕度以及绑定墙钟流速的时钟推进倍率 $\gamma$ 三组核心方程。但在只读公式与架构图时，读者仍难直观验证四个关键工程问题：

1. **为什么“离线暂停时钟”评测会系统性地掩盖延迟崩溃？** 当 $\gamma = 0$（`Offline`）切换至 $\gamma \in \{1/8,\, 1/4,\, 1\}$ 时，慢推理等待时间如何以物理漂移的形式吃光移动目标的抓取窗口？
2. **仅做 3D 感知卸载与精简推理**（架构 B）**够用吗？** 当突发危险在动作执行期间出现时，只要“什么时候停下来”仍与慢规划器耦合在同一条回合通道上，反应延迟和制动距离会发生什么？
3. **即便慢规划器本身更慢且遭遇尾部抖动突增，异步解耦**（架构 C）**还能守住急停边界吗？** 把 `QuickSpotter` 轻量停止核查器与免节流旁路抢占剥离出来后，制动距离对规划器抖动有多强的隔离能力？
4. **如果负责抢占的 `QuickSpotter` 自己读到了过期帧、缺失时间戳或超时卡顿怎么办？** 为什么必须配合 `fail-closed` 门禁、`UNKNOWN_STATE` 接触隔离以及严格 `operator_ack is True` 的急停复位，而绝不能静默继续执行？

为此，本实战在 [`codes/practices/robot-arm/async-rua-latency-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/async-rua-latency-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU、VLM、Isaac Sim 或 MuJoCo）的 `100 Hz`（`dt_s = 0.01 s`）教学级调度对比沙盒，复用 [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) 与 [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) 的严格数值校验、AST 安全审计与教学免责声明范式，配套 4 类可复现实验、UTF-8 JSONL 逐拍 trace 导出与 12 项确定性 `unittest` 单测。

:::danger[教学免责声明与适用边界]
- **合成确定性教学基准**：本沙盒中全部耗时分项、巡航速度、制动减速度、帧龄上限与场景几何均为明确标注的**合成教学占位参数**，仅用于直观理解调度拓扑差异与运行确定性单元测试。
- **零冒充与零夸大声明**：本沙盒**不等价、亦绝不冒充**官方 `RUABench` 榜单成绩、`Fast-RUA` / `FlashRUA` / `RUAcc-3D` 论文实测数据，或任何真实 GPU/VLM 端侧推理时延。
- **严禁误用为认证安全系统**：软件层的 `QuickSpotter` 与 `SafetyInterlock` **绝不可替代**经认证的安全控制器、安全 PLC、硬接线 `STO / SS1` 功能安全回路、正式 ISO 10218-1/2:2025 风险评估或带刚体惯量与接触动力学的真实机器人台架压测。
- **验证口径诚实声明**：正文全部单测与 CLI 输出均逐字来自本地 **Python 3.14.5**（纯 CPU，零第三方依赖）真实运行结果。
:::

## 1. 沙盒架构与三代调度对比 \{#architecture}

沙盒采用“**参数与方程校验**（`models.py`）→ **100 Hz 确定性仿真器**（`simulator.py`）→ **一键复现 CLI**（`run_sandbox.py`）→ **AST 审计与行为单测**（`tests/`）”四层结构，将 [RUA 第 7 章三代演进架构](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks#evolution-diagram) 压缩为可直接对照消融的三个调度配置（`SchedulerProfile`）：

```mermaid
flowchart TB
    subgraph A["架构 A：serial_blocking（串行阻塞式 RUA）"]
        direction LR
        A1["观测采集"] --> A2["心算 3D 几何 + 冗长思考 + 整段生成"]
        A2 --> A3["阻塞执行"]
        A3 --> A1
    end

    subgraph B["架构 B：offloaded_serial（3D 卸载 + 精简推理）"]
        direction LR
        B1["观测采集"] --> B2["3D 工具卸载 + 精简推理 + 紧凑调用"]
        B2 --> B3["同步短段执行"]
        B3 --> B1
    end

    subgraph C["架构 C：flash_async_decoupled（动作-停止异步解耦）"]
        direction TB
        C1["慢规划器（可较慢且允许尾部抖动）"] --> C2["可复用微动作原语流"]
        C2 --> C3["100 Hz 物理执行器"]
        C4["实时观测帧 + 原始 t_stamp"] --> C5["QuickSpotter 轻量停止核查 + fail-closed 门禁"]
        C5 -->|"免节流旁路 bypass_stop()"| C6["SafetyInterlock（UNKNOWN_STATE / 急停锁存）"]
        C6 -->|"立即制动"| C3
    end
```

### 1.1 异步抢占与 `UNKNOWN_STATE` 互锁时序 \{#preemption-sequence}

```mermaid
sequenceDiagram
    participant SP as "慢规划器（Slow Planner）"
    participant EX as "微动作执行器（100 Hz）"
    participant QS as "QuickSpotter + 帧龄门禁"
    participant SI as "SafetyInterlock（免节流旁路）"

    SP->>EX: "下发可复用微动作原语（附副作用等级）"
    par 异步并行运行
        loop "实时监测（校验 t_mono / t_frame_stamp / spotter_latency_s）"
            QS->>QS: "check_spotter_gate() 检查缺失 / 未来 / 过期 / 超时"
        end
    and 连续推进
        EX->>EX: "100 Hz 沿 +x 以 v_cruise 巡航推进"
    end
    QS->>SI: "命中危险或门禁失效 → bypass_stop(cache=False)"
    SI->>EX: "跳过慢规划器等待，仅隔 tau_act 进入常减速度制动"
    Note over SI,EX: "若副作用为 irreversible_contact，立即置 UNKNOWN_STATE 并拦截写操作"
    SI-->>SP: "仅放行 read_only 重观测；急停复位严格要求 operator_ack is True"
```

### 1.2 核心文件与站内安全沙盒分工 \{#module-overview}

| 源码文件 | 核心职责 | 关键符号 / 类 |
| :--- | :--- | :--- |
| `models.py` | 教学免责声明、严格有限数值校验（拒收 `bool`、`None`、`NaN`、`Inf`）、三类合成架构配置、延迟分解、时钟漂移、闭式制动距离、`check_preempt_margin`、`check_spotter_gate` 帧龄 `fail-closed` 门禁及 `SafetyInterlock` | `TEACHING_DISCLAIMER`、`require_finite_number`、`SchedulerProfile`、`default_profiles`、`compute_turn_latency`、`compute_idle_sim_drift`、`compute_stopping_distance`、`check_spotter_gate`、`SafetyInterlock` |
| `simulator.py` | 默认 `dt_s = 0.01 s`（`100 Hz`）确定性仿真器，单拍内采用精确常减速度运动学积分，覆盖移动目标拦截、突发危险急停、尾部抖动隔离与传感故障套件，支持 UTF-8 JSONL trace 导出 | `SandboxConfig`、`TraceRecord`、`simulate_moving_target`、`simulate_hazard_stop`、`simulate_stale_observation_suite`、`write_trace_jsonl` |
| `run_sandbox.py` | 一键复现 CLI，支持 `--experiment {serial_vs_async,sudden_hazard_stop,jitter_spike,stale_observation,all}`、`--json`、`--trace-out`，标题动态读取真实 Python 版本与运行时参数 | `run_serial_vs_async`、`run_sudden_hazard_stop`、`run_jitter_spike`、`run_stale_observation`、`main` |
| `tests/test_async_rua_latency.py` | 12 项确定性 `unittest` 单测（含全部 `.py` 文件 AST 纯标准库与禁动态执行审计、严格输入与边界校验、闭式与仿真制动一致性、四档 $\gamma$ 消融、异步严格占优、抖动隔离、故障 `fail-closed`、比特级确定性与 CLI 子进程导出验证） | `TestPureStdlibAndSecurity`、`TestValidationAndClosedFormMath`、`TestSchedulingScenarios`、`TestDeterminismAndCLI` |

| 沙盒项目 | 仿真频率与建模对象 | 核心验证维度 | 与本沙盒的衔接 |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D 桌面抓放 MCP 服务 | JSON-RPC 工具契约、持久化幂等账本、`UNKNOWN_STATE`、Policy Graph 回滚边与单通道制动限速 | 侧重**协议与工具执行契约**；本沙盒聚焦**慢规划 vs 快停止异步拓扑与 $\gamma$ 时钟耦合** |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` 1D 人机碰撞与包络 | SSM 保护性分离距离、PFL 碰撞力/压强与夹挤、反射惯量、减速度违背与抱闸滞后 | 给出**物理能量与包络预算**；本沙盒量化**调度结构造成的反应延迟与超调差异** |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` 2D 点质量 CBF-QP | 圆盘/盒边界前向不变性、对称鞍点死锁、漂移饱和不可行 `fail-closed` | 负责**逐拍控制向量安全滤波**；本沙盒验证**上层 RUA 动作-停止异步解耦** |
| **本沙盒 `async-rua-latency-sandbox`** | **`100 Hz` 1D 移动目标 / 突发危险** | **三代架构时延对比、`gamma` 时钟漂移消融、尾部抖动隔离、帧龄/监测超时 `fail-closed`** | **把 [RUA 第 7 章](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) 与 [VLA 第 13 章](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 的快慢解耦落为纯 CPU 可验证实验** |

## 2. 数学模型与合成参数说明 \{#math-model}

为避免与站内既有章节方程标签冲突，本节全部公式使用全局唯一标签 `eq:async-rua-*`。

### 2.1 同步回合延迟分解与时钟耦合漂移 \{#turn-latency-and-dilation}

对于串行回合制架构（`serial_blocking` 与 `offloaded_serial`），单次“看—想—调—执”回合总耗时分解为：

$$
\begin{equation}\label{eq:async-rua-turn-latency}
T_{\text{turn}} = \underbrace{T_{\text{cap}} + T_{\text{geom}} + T_{\text{think}} + T_{\text{gen}} + T_{\text{guard}} + T_{\text{jitter}}}_{T_{\text{wall}}^{\text{agent}}} + T_{\text{exec}}
\end{equation}
$$

其中 $T_{\text{wall}}^{\text{agent}}$ 为执行器等待推理输出的阻塞墙钟时间。在采用物理时间推进倍率 $\gamma \in \{0,\, 1/8,\, 1/4,\, 1\}$（对应公开 `RUABench` 结构规格的四档计时模式）的动态评测中，每轮同步等待期间物理世界白白推进的等效空闲仿真时长为：

$$
\begin{equation}\label{eq:async-rua-clock-dilation}
\Delta t_{\text{sim}}^{\text{idle}} = \gamma \cdot T_{\text{wall}}^{\text{agent}}
\end{equation}
$$

当 $\gamma = 0$（`Offline`）时，$\Delta t_{\text{sim}}^{\text{idle}} \equiv 0$，无论推理多慢，目标物体在思考期间都被冻结；一旦切至 $\gamma = 1$（`Online-Real-Time`），每一秒思考都会让运动目标按 $v_{\text{target}} \cdot T_{\text{wall}}^{\text{agent}}$ 实打实逃离抓取窗口。

### 2.2 闭式急停制动距离与异步抢占裕度 \{#stopping-and-margin}

设危险出现时末端巡航速度为 $v \ge 0$、制动命令真正作用到执行器前经历的总反应延迟为 $\tau_{\text{react}} \ge 0$、最大常减速度为 $a_{\text{brake}} > 0$，则闭式总停机距离由**未制动滑行距离** $d_{\text{react}}$ 与**常减速度制动距离** $d_{\text{brake}}$ 两部分构成：

$$
\begin{equation}\label{eq:async-rua-stopping-distance}
d_{\text{stop}} = d_{\text{react}} + d_{\text{brake}} = v\,\tau_{\text{react}} + \frac{v^2}{2\,a_{\text{brake}}}
\end{equation}
$$

在 `flash_async_decoupled` 架构下，只要 `check_spotter_gate()` 校验通过（非空有限时间戳、$0 \le t_{\text{mono}} - t_{\text{frame\_stamp}} \le a_{\max}$、且 $0 \le \tau_{\text{spot}} \le \tau_{\text{spot}}^{\max}$），停机关键路径就完全摆脱慢规划器 $T_{\text{think}}$ 与 $T_{\text{jitter}}$，转而由轻量监测与旁路抢占通道决定：

$$
\begin{equation}\label{eq:async-rua-preempt-margin}
\tau_{\text{react}}^{\text{async}} = a_{\text{spot}} + \tau_{\text{spot}} + \tau_{\text{preempt}} + \tau_{\text{act}} \le \tau_{\text{react}}^{\max},
\qquad
v_{\text{rel}}\,\tau_{\text{react}}^{\text{async}} + \frac{v_{\text{rel}}^2}{2\,a_{\text{brake}}} \le r_{\text{margin}}
\end{equation}
$$

其中 $\tau_{\text{act}}$ 为三种架构共享的底层驱动/总线制动生效地板延迟（合成默认值 `0.02 s`）。为使离散 `100 Hz` 仿真与闭式方程 $\eqref{eq:async-rua-stopping-distance}$ 严格对齐，仿真器在每个 `10 ms` 制动子拍内使用精确常减速度积分 $x \leftarrow x + v h - \frac{1}{2}a_{\text{brake}} h^2$（$h = \min(\Delta t,\, v/a_{\text{brake}})$）。

### 2.3 三类合成架构参数表（教学占位参数） \{#synthetic-profiles}

下表参数均为**显式标注的合成教学占位值**（共享物理默认值：`dt_s = 0.01 s`、`v_cruise_mps = 0.40 m/s`、`a_brake_mps2 = 1.60 m/s²`、`tau_act_s = 0.02 s`、`target_start_m = 0.30 m`、`target_speed_mps = 0.05 m/s`、`target_exit_m = 0.85 m`、`intercept_tol_m = 0.035 m`、`hazard_trigger_s = 0.50 s`、`hazard_x_m = 0.36 m`）：

| 架构配置 | `t_cap` | `t_geom` | `t_think` | `t_gen` | `t_guard` | `t_exec` | $T_{\text{wall}}^{\text{agent}}$ | 异步抢占与 `QuickSpotter` 参数 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`serial_blocking`** | `0.02 s` | `0.40 s` | `0.80 s` | `0.30 s` | `0.01 s` | `0.25 s` | **`1.53 s`** | 关闭（停止与慢规划耦合） |
| **`offloaded_serial`** | `0.02 s` | `0.05 s` | `0.22 s` | `0.08 s` | `0.01 s` | `0.20 s` | **`0.38 s`** | 关闭（停止与精简规划仍耦合） |
| **`flash_async_decoupled`** | `0.02 s` | `0.05 s` | **`0.45 s`** | `0.10 s` | `0.01 s` | `0.06 s` | `0.63 s`（离线路径） | 开启：`a_spot=0.02 s`、`tau_spot=0.03 s`、`tau_preempt=0.01 s`、`max_frame_age=0.25 s`、`max_spotter_latency=0.15 s`、首次原语派发 `0.08 s` |

> **特意设计的对照点**：`flash_async_decoupled` 的慢规划器思考时间 `t_think_s = 0.45 s` **故意设得比** `offloaded_serial`（`0.22 s`）**更慢一倍以上**。这正是为了通过定量对照证明：决定紧急制动安全边界的核心是**控制流拓扑是否将停止判定剥离出慢规划回路**，而不单纯是把主模型压缩得更小。

## 3. 实测验证结果（纯 CPU） \{#experiments}

以下全部输出均在本轮于 `codes/practices/robot-arm/async-rua-latency-sandbox/` 使用 **Python 3.14.5**（纯 CPU，零第三方依赖）真实运行并逐字记录。

### 3.1 确定性单元测试（12 项全绿） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的逐字真实输出：

```text
test_bitwise_determinism_and_cli_exports (test_async_rua_latency.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_async_rua_latency.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clock_dilation_ablation_exposes_offline_illusion (test_async_rua_latency.TestSchedulingScenarios.test_clock_dilation_ablation_exposes_offline_illusion) ... ok
test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed (test_async_rua_latency.TestSchedulingScenarios.test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed) ... ok
test_gamma_dilation_rejects_invalid_inputs (test_async_rua_latency.TestSchedulingScenarios.test_gamma_dilation_rejects_invalid_inputs) ... ok
test_jitter_spike_isolates_async_emergency_stop (test_async_rua_latency.TestSchedulingScenarios.test_jitter_spike_isolates_async_emergency_stop) ... ok
test_serial_vs_async_hierarchy_at_realtime (test_async_rua_latency.TestSchedulingScenarios.test_serial_vs_async_hierarchy_at_realtime) ... ok
test_spotter_gate_exact_boundaries_and_negative_latency (test_async_rua_latency.TestSchedulingScenarios.test_spotter_gate_exact_boundaries_and_negative_latency) ... ok
test_stale_observation_fail_closed_and_unknown_state_isolation (test_async_rua_latency.TestSchedulingScenarios.test_stale_observation_fail_closed_and_unknown_state_isolation) ... ok
test_sudden_hazard_async_strictly_beats_serial_and_offloaded (test_async_rua_latency.TestSchedulingScenarios.test_sudden_hazard_async_strictly_beats_serial_and_offloaded) ... ok
test_rejects_bool_nan_inf_none_and_bad_profile (test_async_rua_latency.TestValidationAndClosedFormMath.test_rejects_bool_nan_inf_none_and_bad_profile) ... ok
test_turn_latency_braking_and_margin_formulas (test_async_rua_latency.TestValidationAndClosedFormMath.test_turn_latency_braking_and_margin_formulas) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.418s

OK
```

### 3.2 四类实验实测输出 \{#cli-results}

执行 `python3 run_sandbox.py --experiment all` 的逐字真实标准输出：

```text
=== Async Action-Stop Decoupled RUA Latency Sandbox (Python 3.14.5, 100 Hz, dt=0.01s, stdlib only) ===
Params (synthetic): v_cruise=0.40m/s a_brake=1.60m/s^2 hazard_x=0.36m
Note: Synthetic deterministic teaching benchmark only (stdlib Python). All timing and kinematics parameters are educational placeholders; NOT equivalent to real RUABench scores, published paper timings, or certified functional safety / hardware STO/SS1 systems.

[serial_vs_async] (moving-target interception across clock-dilation modes)
  mode=Offline          gamma=0.0   profile=serial_blocking        ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Online-Slow      gamma=0.125 profile=serial_blocking        ok=True  esc=False turns=4  sim_t=1.635s idle_drift=0.7650s err=0.0338m
  mode=Online-Slow      gamma=0.125 profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.980s idle_drift=0.1900s err=0.0330m
  mode=Online-Slow      gamma=0.125 profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.770s idle_drift=0.0100s err=0.0345m
  mode=Online-Medium    gamma=0.25  profile=serial_blocking        ok=True  esc=False turns=4  sim_t=2.510s idle_drift=1.5300s err=0.0335m
  mode=Online-Medium    gamma=0.25  profile=offloaded_serial       ok=True  esc=False turns=5  sim_t=1.305s idle_drift=0.4750s err=0.0333m
  mode=Online-Medium    gamma=0.25  profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.780s idle_drift=0.0200s err=0.0350m
  mode=Online-Real-Time gamma=1.0   profile=serial_blocking        ok=False esc=True  turns=7  sim_t=12.210s idle_drift=10.7100s err=0.3105m
  mode=Online-Real-Time gamma=1.0   profile=offloaded_serial       ok=True  esc=False turns=6  sim_t=3.370s idle_drift=2.2800s err=0.0325m
  mode=Online-Real-Time gamma=1.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.850s idle_drift=0.0800s err=0.0345m

[sudden_hazard_stop] (nominal emergency braking without tail jitter)
  profile=serial_blocking        react=1.550s d_react=0.6200m d_brake=0.0500m d_stop=0.6700m x_stop=0.8700m overshoot=0.5100m violated=True
  profile=offloaded_serial       react=0.400s d_react=0.1600m d_brake=0.0500m d_stop=0.2100m x_stop=0.4100m overshoot=0.0500m violated=True
  profile=flash_async_decoupled  react=0.080s d_react=0.0320m d_brake=0.0500m d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[jitter_spike] (slow-planner tail spike +1.20s)
  profile=serial_blocking        react=2.750s d_stop=1.1500m x_stop=1.3500m overshoot=0.9900m violated=True
  profile=offloaded_serial       react=1.600s d_stop=0.6900m x_stop=0.8900m overshoot=0.5300m violated=True
  profile=flash_async_decoupled  react=0.080s d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[stale_observation] all_fail_closed=True stale_stops=5 good_reset=True replay_safe=True
  case=stale_frame      gate_ok=False reason=FRAME_STALE               action=SAFE_STOP verdict=UNKNOWN_STATE
  case=missing_stamp    gate_ok=False reason=INVALID_TELEMETRY         action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=future_stamp     gate_ok=False reason=FRAME_STAMP_FUTURE        action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=spotter_timeout  gate_ok=False reason=SPOTTER_LATENCY_EXCEEDED  action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=closed_loop_0.30 react=0.030s d_stop=0.0620m violated=False reason=FRAME_STALE verdict=UNKNOWN_STATE
```

### 3.3 实验现象与工程启示 \{#key-takeaways}

| 实验场景 | 核心实测结果 | 工程陷阱与架构启示 |
| :--- | :--- | :--- |
| **`serial_vs_async`**（四档 $\gamma$ 消融） | `Offline (0×)` 下三种架构完全打平（`0.760 s`，`idle_drift = 0.0000 s`）；一旦切至 `Online-Real-Time (1×)`，`serial_blocking` 累计 `10.7100 s` 空闲漂移并错失目标（`err = 0.3105 m`），`offloaded_serial` 耗时 `3.370 s`（漂移 `2.2800 s`）截获成功，而 `flash_async_decoupled` 仅用 `0.850 s`（漂移 `0.0800 s`）完成拦截 | **警惕“暂停时钟幻觉”**：只在离线冷冻环境下跑通的长思维链，切回 `1×` 实时物理流速时会瞬间暴露时间窗失配（对齐式 $\eqref{eq:async-rua-clock-dilation}$） |
| **`sudden_hazard_stop`**（突发危险急停） | 机械制动段三者完全一致（`d_brake = 0.0500 m`），但反应滑行段拉出量级差：`serial_blocking`（`1.550 s`、`d_stop = 0.6700 m`、超调 `0.5100 m`）> `offloaded_serial`（`0.400 s`、`0.2100 m`、超调 `0.0500 m`）> `flash_async_decoupled`（**`0.080 s`**、**`0.0820 m`**、超调 **`0.0000 m`**） | 仅压低单回合耗时只能缩减超调，无法消除耦合风险；将停止判定移交轻量 `QuickSpotter` 后，即便慢规划器 `t_think` 更慢，急停仍严格不越界 |
| **`jitter_spike`**（`+1.20 s` 尾部抖动） | 慢规划器叠加 `+1.20 s` 长尾延迟后，两条耦合架构的反应时间同步暴涨 `+1.20 s`（超调分别恶化至 `0.9900 m` 与 `0.5300 m`）；`flash_async_decoupled` 维持 `0.080 s` / `0.0820 m` / `0.0000 m` 完全不变 | **最坏尾部延迟决定了物理安全边界**：在未做快慢解耦的系统中，一次偶然的 GC、长解码或显存排队就能直接击穿安全包络 |
| **`stale_observation`**（故障 `fail-closed`） | 过期帧（`0.30 s > 0.25 s`）、缺失时间戳 `None`、未来时间戳、监测超期（`0.22 s > 0.15 s`）与闭环过期帧（`react = 0.030 s`、`d_stop = 0.0620 m`）全部触发 `SAFE_STOP`；不可逆接触抢占锁存 `UNKNOWN_STATE` 并屏蔽写动作；非布尔 `operator_ack`（如 `1`/`"true"`/`"false"`）全被拒收；重放旧复位键不会解除新一次急停 | 异步监测本身也可能失效：必须对时间戳和监测延迟实施 `fail-closed`，并用严格布尔 `operator_ack is True` 与幂等账本防重放误解新锁 |

## 4. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/robot-arm/async-rua-latency-sandbox

# 1. 运行全部 12 项确定性单元测试（含 AST 零第三方依赖与禁动态执行审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 类实验（文本对照表）
python3 run_sandbox.py --experiment all

# 3. 单独导出结构化 JSON（便于接 CI 断言或绘图）
python3 run_sandbox.py --experiment serial_vs_async --json
python3 run_sandbox.py --experiment sudden_hazard_stop --json
python3 run_sandbox.py --experiment jitter_spike --json
python3 run_sandbox.py --experiment stale_observation --json

# 4. 导出全部逐拍仿真记录的 UTF-8 JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/async_rua_trace.jsonl
```

## 5. 关联阅读与下一步 \{#references}

- [RUA 理论第 7 章：实时 RUA 架构演进、开源统一 Harness 与动态评测基准](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)（理论主源：`OpenRUA`、`uni-robot-agent`、`Fast-RUA`、`FlashRUA`、`RUABench` 四档 $\gamma$ 规格与 `RUAcc-3D`）
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（25 项纯 CPU 单测：MCP JSON-RPC 2.0 契约、单写者串行队列、制动限速与 Policy Graph 回滚边）
- [VLA 第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)（`Agent 1 Hz / VLA 50 Hz / PD 500 Hz` 进程隔离、无锁三缓冲 SPSC、四级降级安全状态机与 `TriRateTimelinePlayground`）
- [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox)（16 项纯 CPU 单测：SSM 保护性分离距离、碰撞力/压强与抱闸滞后坠落）
- [控制屏障函数（CBF-QP）实时安全滤波沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox)（12 项纯 CPU 单测：2D 速度级 CBF-QP、对称死锁检测与漂移饱和不可行 `fail-closed`）
- [硬件第 2 章：物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto)（软件监测与硬接线 `STO / SS1` 的职责边界）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
