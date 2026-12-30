---
title: "协作机器人物理安全包络与碰撞能量沙盒"
sidebar_label: "物理安全包络沙盒"
sidebar_position: 3
displayed_sidebar: practicesRobotArmSidebar
description: "基于纯 Python 3 标准库的协作机器人物理安全包络教学沙盒（ISO/TS 15066 直觉）：两体碰撞能量/力/压强与夹挤对比、反射惯量折算、SSM 保护性分离距离与闭式速度反解、100 Hz 确定性制动仿真、免节流急停锁存与 16 项单测。"
---

# 协作机器人物理安全包络与碰撞能量沙盒

在 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) 中，我们系统推导了协作应用安全框架下的 SSM 保护性分离距离方程、两体弹簧-质量碰撞峰值力公式、反射转子惯量折算，以及硬接线 STO / SS1 与失电抱闸防坠落时序。但只读公式与表格，很难在工程直觉上回答四个具体问题：

1. **为什么夹挤比自由回弹碰撞危险得多？** 同一台 `4 kg` 轻量化臂，一旦人体部位抵住刚性台面（$m_H \to \infty$），约化质量、碰撞动能与峰值力究竟各自放大多少？
2. **总接触力明明低于预算上限，为什么还是会造成严重伤害？** 当有效接触面积从钝圆护套的 `20 cm²` 缩小到锐边棱角的 `2 cm²` 时，峰值压强会怎样抢先越界？
3. **感知帧龄仅飙升 `0.25 s`，安全裕度会被吃掉多少？** 为什么超过最大允许帧龄或收到缺失/`NaN` 时间戳时，安全监控器必须立即执行 `fail-closed` 急停锁存？
4. **当制动减速度衰减或急停被节流窗口夹击时，系统如何守住底线？** 为什么复位确认必须执行严格的 `operator_ack is True` 校验，而且复位后只能回到零速待命态？

为此，本实战在 [`codes/practices/robot-arm/safety-envelope-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/safety-envelope-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU、NumPy、MuJoCo 或 ROS 2）的教学级协作机器人物理安全包络与碰撞能量沙盒，配套 6 类核心场景、参数灵敏度/反射惯量扫描与 16 项确定性 `unittest` 单测（含 AST 纯标准库与禁动态执行审计）。

:::danger[教学免责声明与版权/合规边界]
- **严禁误用为认证工具**：本沙盒仅用于**教学直觉与单元测试验证**，**绝不可替代**经认证的安全 PLC、硬接线 STO / SS1 功能安全回路、生物力学测力计碰撞实测或正式 ISO 合规风险评估。
- **不包含 ISO/TS 15066 附录 A 限值表**：本沙盒及本教程**不转载、不嵌入也不捏造**受版权保护的 ISO/TS 15066:2016 附录 A（或 ISO 10218-2:2025 对应条款）29 个人体部位力/压强限值表具体数值。代码中使用的 `force_limit_n = 100.0 N`、`pressure_limit_pa = 250_000.0 Pa`、`effective_area_m2 = 2.0e-3 m²`（及锐边对照 `2.0e-4 m²`）等全部为**明确标注的合成教学示例参数**（其中力预算与碰撞/SSM 参数对齐 [硬件第 2 章 §2.3](/docs/foundations/hardware/physical-safety-and-fault-trees#python-teaching-example)）。
- **验证口径诚实声明**：正文全部单测与场景数字均直接来自本轮本地 **Python 3.14.5**（纯 CPU）实跑输出；本沙盒为一维刚体点接触教学代理，不含多刚体全动力学操作空间惯量矩阵 $M(q)$、组织黏弹性阻尼或真实传感器噪声辨识。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用仓内 [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) 的零依赖纯标准库范式，本沙盒将“**解析安全模型 → 100 Hz 确定性监控闭环 → 场景与扫描 CLI → AST 审计单测**”分层解耦：

```mermaid
flowchart TB
    CMD["上层运动指令 v_cmd<br/>（含非停机节流窗口）"] --> GATE["安全监控器：100 Hz 闭环（simulator.py）"]
    SENS["人机间距与传感帧龄 frame_age_s"] --> GATE
    ESTOP["免节流急停旁路 estop_request"] --> LATCH["急停锁存器 ESTOP_LATCHED<br/>（严格 operator_ack is True 复位至 SAFE_IDLE）"]

    GATE --> AGE{"帧龄有限、非负且 <= 0.25 s？"}
    AGE -->|"否（缺失/NaN/Inf/过期）"| LATCH
    AGE -->|"是"| SSM["SSM 分离距离 S_p 与闭式反解 v_ssm_cap"]
    SSM --> PFL["PFL 碰撞模型 v_pfl_cap<br/>（力上限与压强上限双约束）"]
    PFL --> LIM["目标速度钳位与减速度包络监测"]
    SSM -->|"sep <= S_p（锁存至停稳）"| BRK["受控/紧急制动执行"]
    LATCH --> BRK
    LIM --> BRK
    BRK --> DEC{"实际减速度 >= 5.0 m/s^2？"}
    DEC -->|"否（衰减违背）"| LATCH
    DEC -->|"是"| KIN["一维运动学更新与首次接触峰值评估"]
    KIN --> LOG["JSONL 逐拍导出与统计汇总"]
```

| 源码文件 | 核心职责 | 关键函数 / 类 |
| :--- | :--- | :--- |
| `models.py` | 严格有限数值校验（排斥 `bool`、`NaN`、非法 `Inf` 与非法负值）、约化质量、串联刚度、反射惯量等效质量、碰撞评估（力 + 压强）、SSM 距离与闭式反解、减速度包络校验与抱闸滞后坠落诊断 | `require_finite_number`、`reduced_mass`、`series_stiffness`、`effective_rotational_mass`、`evaluate_impact`、`compute_ssm_distance`、`ssm_max_robot_speed`、`check_braking_envelope`、`diagnose_brake_drop` |
| `simulator.py` | `100 Hz`（`dt_s = 0.01 s`）确定性一维人机逼近与制动仿真器；内置非停机指令节流（`0.05 s`）、免节流急停旁路、帧龄 `fail-closed`、SSM 停稳滞回保持、减速度违背锁存、严格 `operator_ack is True` 复位至 `SAFE_IDLE` 与 JSONL 导出 | `RobotSafetyConfig`、`SimTick`、`SimSummary`、`SafetyEnvelopeSimulator`、`write_trace_jsonl` |
| `run_sandbox.py` | 提供 6 类安全场景与 3 组灵敏度/反射惯量扫描的一键复现 CLI，支持 `--experiment`、`--json` 与 `--trace-out` | `run_nominal_cruise`、`run_overspeed_collision`、`run_clamping_vs_transient`、`run_stale_frame_margin`、`run_estop_braking`、`run_decel_fault`、`run_sensitivity` |
| `tests/test_safety_envelope.py` | 16 项确定性 `unittest` 单测，覆盖 AST 纯标准库与禁 `eval`/`exec`/`compile`/`__import__` 审计、硬件第 2 章 §2.3 算例逐项对齐、反解误差 `< 1e-12`、压强先越界、帧龄耗尽与急停锁存、比特级确定性与 CLI 导出 | `TestPureStdlibAndSecurity`、`TestInputValidation`、`TestPhysicsModels`、`TestSimulatorScenarios`、`TestDeterminismAndCLI` |

### 1.1 与兄弟沙盒的职责分工 \{#sandbox-comparison}

| 沙盒项目 | 控制频率与自由度 | 核心安全关注点 | `reset_estop` 确认校验 |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D 桌面抓放运动学 | MCP JSON-RPC 2.0 契约、幂等账本、`UNKNOWN_STATE` 隔离与 Policy Graph 自恢复 | `bool(...)`（已在 [§4.1 边界注记](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) 标记） |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | 2D $\mathrm{SE}(2)$ 轨迹优化 | 刚体附着、阻尼 LM 防隧穿绕障、冲突拒收与有界回溯监控 | `clear_fault_latch()` 显式有限观测解锁 |
| **本沙盒 `safety-envelope-sandbox`** | **`100 Hz` 1D 逼近/制动与解析包络** | **SSM 分离距离与闭式反解、两体碰撞力/压强与夹挤、反射惯量、减速度违背与抱闸滞后坠落** | **严格 `operator_ack is True`**（拒收 `1` / `"true"` 等真值），停稳后仅进入 `SAFE_IDLE` |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` 2D 点质量速度级 CBF-QP | 圆盘 + 盒边界前向不变性、可选漂移与执行器饱和、精确 2D KKT 求解、对称死锁检测与真实不可行 `fail-closed` | 严格 `operator_ack is True` 且全部屏障 $h_i(x) \ge 0$ |

## 2. 核心数学模型与闭式反解 \{#math-models}

本沙盒直接对接 [硬件第 2 章](/docs/foundations/hardware/physical-safety-and-fault-trees) 的四条核心方程（标签 `eq:safety-ssm-distance`、`eq:safety-reduced-mass`、`eq:safety-impact-force` 与 `eq:safety-eff-mass-inertia`），并在代码层补齐了**压强双约束**、**无抵消误差的闭式 SSM 速度反解**与**抱闸自由落体诊断**。

### 2.1 两体碰撞能量、压强双约束与夹挤退化 \{#impact-and-pressure}

给定机器人接触法向有效质量 $m_R > 0$、人体部位等效质量 $m_H \in (0, +\infty]$ 与串联等效接触刚度 $k$（由 $1/k = 1/k_H + 1/k_R$ 计算，刚性外壳取 $k_R = +\infty$）：

$$
\begin{equation}\label{eq:ses-impact-pressure}
\mu = \begin{cases}
\dfrac{m_R\,m_H}{m_R + m_H}, & m_H < +\infty \text{（瞬态自由碰撞）} \\[8pt]
m_R, & m_H = +\infty \text{（准静态夹挤）}
\end{cases},
\qquad
F_{\max} = v_{\text{rel}}\sqrt{\mu\,k},
\qquad
p_{\max} = \frac{F_{\max}}{A_{\text{eff}}}
\end{equation}
$$

在教学力上限 $F_{\text{limit}}$ 与教学压强上限 $p_{\text{limit}}$ 同时生效时，最大允许相对速度由两者中**更严苛**的一侧主导（`limiting_factor` 标记为 `"force"`、`"pressure"` 或 `"tie"`）：

$$
\begin{equation}\label{eq:ses-v-rel-max}
v_{\text{rel,max}} = \min\!\left(\frac{F_{\text{limit}}}{\sqrt{\mu\,k}},\;\frac{p_{\text{limit}}\,A_{\text{eff}}}{\sqrt{\mu\,k}}\right)
\end{equation}
$$

而在高带宽撞击的头几毫秒内，软件阻抗刚度尚未及响应，关节反射转子惯量 $J_{\text{ref}} = N^2 J_m$ 直接通过力臂 $r$ 折算为接触点等效质量 $m_{R,\text{rot}} = (J_{\text{link}} + N^2 J_m) / r^2$。

### 2.2 SSM 保护性分离距离与去抵消闭式速度反解 \{#ssm-closed-form-inverse}

设叠加传感帧龄后的保守有效反应时间为 $T_{\text{eff}} = T_r + a_{\text{frame}}$（`frame_age_s` 必须为非负有限实数且 $\le 0.25\text{ s}$，否则直接 `fail-closed` 锁存急停），则 SSM 保护性分离距离满足：

$$
\begin{equation}\label{eq:ses-ssm-forward}
S_p(v_r, a_{\text{frame}})
= \underbrace{v_h\!\left(T_{\text{eff}} + \frac{v_r}{a_{\text{dec}}}\right)}_{S_h}
+ \underbrace{v_r\,T_{\text{eff}}}_{S_r}
+ \underbrace{\frac{v_r^2}{2\,a_{\text{dec}}}}_{S_s}
+ C + Z_d + Z_r
\end{equation}
$$

令静态静止裕度为 $S_0 = v_h T_{\text{eff}} + C + Z_d + Z_r$、可用于机器人运动的剩余净距为 $d_{\text{avail}} = S_{\text{sep}} - S_0$，并定义辅助量 $b = a_{\text{dec}} T_{\text{eff}} + v_h \ge 0$。当 $d_{\text{avail}} \le 0$ 时，`ssm_max_robot_speed()` 严格返回 `0.0`；否则采用分子有理化形式求正根，彻底消除 $2 a_{\text{dec}} d_{\text{avail}} \ll b^2$ 时的浮点相消误差：

$$
\begin{equation}\label{eq:ses-ssm-inverse}
v_{r,\max}
= \sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} - b
= \frac{2\,a_{\text{dec}}\,d_{\text{avail}}}{\sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} + b}
\end{equation}
$$

注意当 $v_h = C = Z_d = Z_r = 0$ 时，式 $\eqref{eq:ses-ssm-inverse}$ 精确退化为 [RUA MCP 沙盒制动限速方程](/docs/practices/robot-arm/rua-mcp-sandbox#braking-and-ramp)——两条教程主线在数学上完全统一。

### 2.3 制动减速度包络与抱闸滞后自由落体诊断 \{#braking-and-drop}

- **单拍减速度包络**：在主动急停或 SSM 保护性停机制动期间，每拍计算实测减速度 $a_{\text{meas}} = (v_{k-1} - v_k) / \Delta t$；若尚未完全停稳（$v_k > 0$）且 $a_{\text{meas}} + 10^{-9} < a_{\min}$，立即判定减速度包络违背并锁存 `DECEL_ENVELOPE_VIOLATION`（同时保持实际物理衰减后的减速度继续滑行，绝不“用软件报警伪造更强的刹车力”）。
- **非自锁轴抱闸闭合滞后**：对于滚珠丝杠或低齿比 QDD 等非自锁垂直轴，若先发 STO 再等待电磁抱闸闭合滞后 $t_{\text{lag}}$，自由落体速度与坠落高度为 $v_{\text{drop}} = g\,t_{\text{lag}}$、$h_{\text{drop}} = \frac{1}{2} g\,t_{\text{lag}}^2$（默认教学示例 $t_{\text{lag}} = 40\text{ ms}$、$g = 9.81\text{ m/s}^2$ 给出 $h_{\text{drop}} = 7.85\text{ mm}$、$v_{\text{drop}} = 0.392\text{ m/s}$），提示垂直负载轴优先采用 **SS1**（Stop Cat 1）。

## 3. 实测验证结果（纯 CPU） \{#experiments}

以下命令均在本轮于 `codes/practices/robot-arm/safety-envelope-sandbox/` 使用 **Python 3.14.5**（纯 CPU，零第三方依赖）真实执行。

### 3.1 确定性单元测试（16 项全绿） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的逐字真实输出：

```text
test_bitwise_determinism_and_cli_exports (test_safety_envelope.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_and_invalid_negatives (test_safety_envelope.TestInputValidation.test_rejects_bool_nan_inf_and_invalid_negatives) ... ok
test_braking_envelope_and_brake_drop_kinematics (test_safety_envelope.TestPhysicsModels.test_braking_envelope_and_brake_drop_kinematics) ... ok
test_clamping_vs_transient_and_padding_lever (test_safety_envelope.TestPhysicsModels.test_clamping_vs_transient_and_padding_lever) ... ok
test_hardware_ch2_section23_impact_cases_match (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_impact_cases_match) ... ok
test_hardware_ch2_section23_reflected_inertia_and_ssm (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_reflected_inertia_and_ssm) ... ok
test_pressure_exceeded_before_force_when_area_shrinks (test_safety_envelope.TestPhysicsModels.test_pressure_exceeded_before_force_when_area_shrinks) ... ok
test_ssm_closed_form_inverse_round_trip (test_safety_envelope.TestPhysicsModels.test_ssm_closed_form_inverse_round_trip) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_safety_envelope.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clamping_vs_transient_scenario (test_safety_envelope.TestSimulatorScenarios.test_clamping_vs_transient_scenario) ... ok
test_decel_fault_detected_and_stopping_distance (test_safety_envelope.TestSimulatorScenarios.test_decel_fault_detected_and_stopping_distance) ... ok
test_estop_unthrottled_latch_and_strict_operator_ack (test_safety_envelope.TestSimulatorScenarios.test_estop_unthrottled_latch_and_strict_operator_ack) ... ok
test_nominal_cruise_safe_and_clean (test_safety_envelope.TestSimulatorScenarios.test_nominal_cruise_safe_and_clean) ... ok
test_overspeed_collision_unprotected_vs_pfl_vs_protected (test_safety_envelope.TestSimulatorScenarios.test_overspeed_collision_unprotected_vs_pfl_vs_protected) ... ok
test_sensitivity_sweeps_monotonic (test_safety_envelope.TestSimulatorScenarios.test_sensitivity_sweeps_monotonic) ... ok
test_stale_frame_margin_and_missing_fail_closed (test_safety_envelope.TestSimulatorScenarios.test_stale_frame_margin_and_missing_fail_closed) ... ok

----------------------------------------------------------------------
Ran 16 tests in 0.194s

OK
```

### 3.2 六类场景与灵敏度扫描实测输出 \{#cli-results}

执行 `python3 run_sandbox.py --experiment all` 的逐字真实标准输出：

```text
=== Safety Envelope Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: does NOT reproduce ISO/TS 15066 Annex A limit tables and CANNOT replace certified safety PLCs, biomechanical dynamometer measurements, or formal ISO compliance assessment.

[nominal_cruise] ticks=200 min_sep=1.116m max_sp=0.378m estop=False impact=False decel_faults=0
[overspeed_collision:unprotected] impact=True v_imp=0.800m/s F_max=198.5N p_max=99.2kPa f_exc=True p_exc=False min_sep=0.000m
[overspeed_collision:pfl_only] impact=True v_imp=0.403m/s F_max=100.0N p_max=50.0kPa f_exc=False p_exc=False min_sep=0.000m
[overspeed_collision:ssm_and_pfl] impact=False v_imp=0.000m/s F_max=0.0N p_max=0.0kPa f_exc=False p_exc=False min_sep=0.282m
[clamping:A_light_free_rigid] mR=4.0 mH=2.5 mu=1.538 k=40000.0 Ek=0.192J F=124.0N p=62.0kPa v_max=0.403m/s limit=force safe=False
[clamping:B_light_clamping_rigid] mR=4.0 mH=inf mu=4.000 k=40000.0 Ek=0.500J F=200.0N p=100.0kPa v_max=0.250m/s limit=force safe=False
[clamping:C_heavy_free_rigid] mR=10.0 mH=2.5 mu=2.000 k=40000.0 Ek=0.250J F=141.4N p=70.7kPa v_max=0.354m/s limit=force safe=False
[clamping:D_heavy_free_padded] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=34.0kPa v_max=0.736m/s limit=force safe=True
[clamping:E_heavy_free_padded_sharp_edge] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=339.7kPa v_max=0.368m/s limit=pressure safe=False
[stale_frame_margin] age=0.00s->Sp=0.518m | age=0.10s->Sp=0.738m | age=0.20s->Sp=0.958m | age=0.25s->Sp=1.068m
                     stale_faults=50 estop=True reason=FRAME_STALE final_v=0.000m/s
[estop_braking] tick=51 reset_moving=False latched_after_invalid=True valid_reset=True post_state=SAFE_IDLE post_v=0.000m/s brake_lag=40ms drop=7.85mm v_drop=0.392m/s hint=SS1
[decel_fault:nominal_decel] brake_dist=0.064m decel_faults=0 estop=False reason=none
[decel_fault:degraded_decel] brake_dist=0.213m decel_faults=53 estop=True reason=DECEL_ENVELOPE_VIOLATION
             stopping_distance_ratio=3.33x
[sensitivity:inertia] N=6->m_rot=0.0144kg N=100->m_rot=4.0000kg ratio=277.78x
[sensitivity:padding] kR=5000->F=47.1N(vmax=1.061) | kR=12000->F=67.9N(vmax=0.736) | kR=40000->F=100.0N(vmax=0.500) | kR=inf->F=141.4N(vmax=0.354)
[sensitivity:ssm_Tr]  Tr=0.05s->Sp=0.510m | Tr=0.10s->Sp=0.630m | Tr=0.20s->Sp=0.870m | Tr=0.35s->Sp=1.230m | Tr=0.50s->Sp=1.590m
```

### 3.3 关键工程结论速览 \{#key-takeaways}

| 场景 / 扫描 | 关键实测对照 | 物理与安全工程启示 |
| :--- | :--- | :--- |
| **`overspeed_collision`** | 未防护 `0.800 m/s` 撞击 `198.5 N`（超限）；仅 PFL 限速至 `0.403 m/s` 撞击 `100.0 N`；SSM + PFL 联合防护保持 `min_sep = 0.282 m` 且零接触 | PFL 限制最坏接触能量，SSM 进一步消除非预期接触，两者互补而非互相替代 |
| **`clamping_vs_transient`** | A–D 逐项复核硬件第 2 章 §2.3（`124.0 / 200.0 / 141.4 / 67.9 N`）；E 保持 `F = 67.9 N < 100 N` 但面积缩小 `10×` 使压强跃升至 **`339.7 kPa > 250 kPa`** | **压强常常先于总力越界**：即便选用了软质缓冲层，也必须倒圆角并消除暴露螺钉头与锐边 |
| **`stale_frame_margin`** | `v_r = 0.60 m/s` 下，帧龄由 `0.00 s` 增至 `0.25 s` 使 $S_p$ 从 `0.518 m` 膨胀到 **`1.068 m`**（翻倍有余）；升至 `0.30 s` 立即锁存 `FRAME_STALE` 并停稳 | 帧龄上升直接吞噬安全距离；缺失、`NaN`/`Inf`、负值、`bool` 与超时帧龄必须一律 `fail-closed` |
| **`estop_braking`** | 第 `50` 拍（`t = 0.50 s`）接受常规指令后，仅隔 `0.01 s` 落在 `0.05 s` 节流窗内的第 `51` 拍急停旁路仍立即锁存；运动中复位被拒；`False`/`0`/`1`/`"true"`/`"false"`/`None`/`[True]` 均被拒；仅停稳后 `operator_ack is True` 进入 `SAFE_IDLE`（`0.000 m/s`）；`40 ms` 抱闸滞后对应自由落体 **`7.85 mm`** | 急停必须免节流并锁存；严格类型校验防止非布尔真值误复位；非自锁垂直轴应优先采用 **SS1** |
| **`decel_fault`** | 标称 `5.0 m/s²` 制动距 **`0.064 m`**（零违背）；衰减至 `1.5 m/s²` 时制动距拉长为 **`0.213 m`**（**`3.33×`**），触发 `53` 拍违背并锁存 `DECEL_ENVELOPE_VIOLATION` | 不能默认电机永远提供标称减速度，制动期间需持续监控实际减速度包络 |
| **`sensitivity`** | `N=6` vs `N=100` 等效反射质量为 `0.0144 kg` vs `4.0000 kg`（**`277.78×`**）；$T_r$ 从 `0.05 s` 增至 `0.50 s` 使 $S_p$ 线性增至 `1.590 m`（斜率 $v_h + v_r = 2.40\text{ m/s}$） | 对应 [硬件第 2 章 §6.3 练习 1–2](/docs/foundations/hardware/physical-safety-and-fault-trees#exercises) 的量化直觉；比较 QDD 与谐波时还须同时核对真实转子 $J_m$ |

## 4. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/robot-arm/safety-envelope-sandbox

# 1. 运行全部 16 项确定性单元测试（含 AST 纯标准库与禁动态执行审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 6 类场景与 3 组灵敏度扫描
python3 run_sandbox.py --experiment all

# 3. 按需导出结构化 JSON（便于接 CI 断言或绘图）
python3 run_sandbox.py --experiment clamping_vs_transient --json
python3 run_sandbox.py --experiment stale_frame_margin --json
python3 run_sandbox.py --experiment sensitivity --json

# 4. 导出全部逐拍仿真记录的 JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/safety_trace.jsonl
```

## 5. 关联阅读与下一步 \{#references}

- [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)（理论主源：标准演进、§2.3 示例算例、STO / SS1 双链路、FTA 与五阶段真机验收签核表）
- [RUA 第 8 章：安全对齐、抗越狱护栏与控制屏障函数](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails)（从语义对齐、LTL 抗越狱护栏到 CBF-QP / HOCBF 连续控制安全滤波的纵深防御衔接）
- [控制屏障函数（CBF-QP）实时安全滤波仿真沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox)（12 项纯 CPU 单测，验证 2D 圆盘/盒边界前向不变性、对称鞍点死锁与漂移饱和不可行 `fail-closed` 制动）
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（25 项纯 CPU 单测，验证 MCP JSON-RPC 2.0 契约、制动限速与 `UNKNOWN_STATE` 自恢复）
- [ReKep 风格 2D 关系关键点约束优化沙盒](/docs/practices/robot-arm/rekep-constraint-sandbox)（11 项纯 CPU 单测，验证 $\mathrm{SE}(2)$ 刚体附着、防隧穿避障与有界回溯监控）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
