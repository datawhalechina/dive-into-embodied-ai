---
title: "控制屏障函数（CBF-QP）实时安全滤波仿真沙盒"
sidebar_label: "CBF-QP 安全滤波沙盒"
sidebar_position: 4
displayed_sidebar: practicesRobotArmSidebar
description: "基于纯 Python 3 标准库的 2D 点质量控制屏障函数（CBF-QP）实时安全滤波沙盒：圆盘障碍与工作空间盒边界、可选漂移项与执行器饱和、闭式单约束投影与精确 2D 有效集/顶点 KKT 求解、双障碍对称鞍点死锁检测、真实不可行 fail-closed 制动与 12 项确定性单测。"
---

# 控制屏障函数（CBF-QP）实时安全滤波仿真沙盒

在 [RUA 第 8 章：安全对齐、抗越狱护栏与控制屏障函数](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) 中，我们从一阶 CBF 的 Lie 导数条件推导到最小范数 CBF-QP 安全滤波器、相对阶 2 高阶 CBF（HOCBF）与 `fail-closed` 包装契约。但在真正把安全滤波器接上机器人之前，只看连续时间公式仍难直观回答五个关键工程问题：

1. **只靠限幅名义速度为什么会穿障，而一阶 CBF-QP 怎样做到“改动最小地绕开”？** 在相同几何与趋向目标控制律下，安全集合超零水平集 $h(x) \ge 0$ 的**前向不变性**（Forward Invariance）如何逐拍守住？
2. **小型 2D 多约束 CBF-QP 的最优解到底长什么样？** 它与单约束闭式半空间投影、`2×2` Cramer 约束对交点以及确定性破平有什么精确关系？
3. **类 $\mathcal{K}$ 增益 $\alpha$ 怎么影响激进度与安全裕度？** 为什么 $\alpha$ 越小介入越早、安全距离越大，而 $\alpha$ 过大又会在离散 Euler 步长下逼近边界并触发更急的转向？
4. **为什么无记忆的局部 CBF-QP 会在双障碍对称走廊前“合法地卡死”？** 如何在不违规、不崩溃的情况下，把对称鞍点死锁从普通停稳或求解不可行中精确识别出来？
5. **在什么情况下 CBF-QP 会真正返回 `infeasible`**（而非永远被 `u = (0, 0)` 满足）？ 当存在外部漂移项 $d$ 且受执行器幅值饱和限制，或者初始状态已轻度越界（$h(x) < 0$）时，为什么必须执行 `fail-closed` 紧急置零并锁存，而绝不能静默放行？

为此，本实战在 [`codes/practices/robot-arm/cbf-safety-filter-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/cbf-safety-filter-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU、NumPy、SciPy、OSQP 或 JAX）的 2D 点质量末端 CBF-QP 实时安全滤波教学沙盒，配套 5 类核心实验、UTF-8 JSONL 逐拍导出与 12 项确定性 `unittest` 单测（含 AST 纯标准库与禁动态执行审计）。

:::danger[教学免责声明与适用边界]
- **严禁误用为认证安全系统**：本沙盒仅用于**教学直觉与确定性单元测试验证**，**绝不可替代**经认证的安全控制器、安全 PLC、硬接线 STO / SS1 功能安全回路、正式 ISO 10218-1/2:2025 风险评估，或考虑刚体惯量矩阵与相对阶 2 动力学的**高维操作空间控制屏障函数实现**（如 `OSCBF`）。
- **合成教学参数声明**：代码中所有圆盘障碍半径、安全裕度、工作空间边界、漂移速度 $d$、类 $\mathcal{K}$ 增益 $\alpha$ 与执行器限幅均为明确标注的**合成教学示例参数**（非某款真机标定参数）。
- **物理漂移边界说明**：在漂移闭环实验 `infeasible_saturation` 中，软件层锁存 `fail-closed` 后输出 `u_safe = (0.0, 0.0)` 并停止仿真步进；但在真实物理系统中，清零软件速度指令**无法自动抵消外部物理漂移力或重力**，仍必须由常闭机械抱闸或硬件 STO / SS1 接管。
- **验证口径诚实声明**：正文全部单测与场景数值均逐字来自本轮本地 **Python 3.14.5**（纯 CPU）实跑输出；模型为 2D 点质量一阶速度接口（$\dot{x} = d + u$），不含多刚体动力学、感知噪声或执行器一阶滞后。
:::

## 1. 沙盒定位与滤波架构 \{#architecture}

沿用 [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) 的严格有限校验与 AST 审计范式，本沙盒按「**几何屏障与精确 2D QP 求解 → 100 Hz 前向欧拉闭环仿真与死锁/锁存监测 → 一键复现 CLI → AST 审计单测**」四层解耦：

```mermaid
flowchart TB
    GOAL["目标点 x_goal 与比例增益 kp<br/>名义速度 u_nom = kp * (x_goal - x)"] --> VAL{"严格输入校验<br/>有限二维向量、alpha > 0？"}
    OBS["圆盘障碍 h_i(x) 与四面盒边界<br/>可选漂移 d 与执行器盒 U"] --> VAL
    VAL -->|"否（bool/NaN/Inf/长度错）"| FC["fail-closed 安全关闭<br/>返回 u_safe = (0, 0) 并锁存"]
    VAL -->|"是"| BAR{"全部屏障 h_i(x) >= 0？"}
    BAR -->|"否（初始越界或已穿障）"| FC
    BAR -->|"是"| LIN["构造仿射 CBF 约束与执行器约束<br/>a_i^T u >= b_i 并按 ||a_i|| 归一化"]
    LIN --> QP["精确 2D 有效集 / 顶点枚举 KKT 求解<br/>0 约束 · 1 边界投影 · 2 非平行交点"]
    QP --> FEAS{"存在可行解且输出有限、长度为 2？"}
    FEAS -->|"否（漂移饱和冲突 / 空可行域）"| FC
    FEAS -->|"是"| OUT["下发最小范数 u_safe<br/>（SAFE_NOMINAL / SAFE_FILTERED）"]
    OUT --> EUL["前向欧拉推进 x_{k+1} = x_k + dt * (d + u_safe)<br/>检测双障碍对称鞍点死锁"]
    FC --> STOP["锁存 FAIL_CLOSED_LATCHED<br/>仅 operator_ack is True 且 h >= 0 可复位"]
    EUL --> LOG["JSONL 逐拍轨迹导出与统计汇总"]
```

| 源码文件 | 核心职责 | 关键函数 / 类 |
| :--- | :--- | :--- |
| `models.py` | 严格有限数值与二维向量校验（拒收 `bool`、`NaN`、`Inf`、字符串与错误长度）、圆盘与四面盒屏障、漂移项 $d$、单约束闭式半空间投影、归一化后的精确 2D 有效集/顶点 KKT 求解与高层 `fail-closed` 包装器 | `require_finite_number`、`require_vec2`、`validate_control_output`、`CircleObstacle`、`WorkspaceBox2D`、`ActuatorBox2D`、`solve_single_cbf_qp`、`solve_multi_cbf_qp`、`filter_cbf_qp` |
| `simulator.py` | 默认 `dt_s = 0.01 s`（`100 Hz`）确定性闭环 2D 前向欧拉仿真器；内置比例名义控制、CBF 开关对照、对称鞍点死锁检测器、`fail-closed` 锁存与严格 `operator_ack is True` 复位，以及 UTF-8 JSONL 导出 | `CBFSimConfig`、`SimTick`、`SimSummary`、`CBFPointMassSimulator`、`write_trace_jsonl` |
| `run_sandbox.py` | 一键复现 CLI，提供 5 类核心场景与参数扫描，支持 `--experiment`、`--json` 与 `--trace-out` | `run_unfiltered_collision`、`run_single_cbf`、`run_multi_obstacle_deadlock`、`run_alpha_sweep`、`run_infeasible_saturation` |
| `tests/test_cbf_safety_filter.py` | 12 项确定性 `unittest` 单测（含 AST 纯标准库与禁动态执行审计、闭式与多约束 `<1e-12` 一致性、$2\times 2$ Cramer 顶点破平、Euler 离散不变性恒等式、死锁与不可行闭锁、比特级确定性与 CLI 导出） | `TestPureStdlibAndSecurity`、`TestInputValidationAndFailClosed`、`TestQPSolverMath`、`TestSimulatorScenarios`、`TestDeterminismAndCLI` |

### 1.1 与站内安全沙盒的互补分工 \{#sandbox-comparison}

| 沙盒项目 | 建模对象与频率 | 核心安全不变量 | 与本沙盒的衔接 |
| :--- | :---: | :--- | :--- |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` 1D 人机逼近/制动与解析包络 | SSM 保护性分离距离、PFL 碰撞力/压强、帧龄过期与减速度违背锁存 | 解决“速度/距离与能量预算该设多大”；本沙盒解决“给定几何安全集如何逐拍投影 2D 控制向量” |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D 桌面抓放 MCP 契约 | JSON-RPC 工具契约、幂等账本、免节流急停与 `UNKNOWN_STATE` 隔离 | 负责上层智能体工具调用与运行期隔离；本沙盒对应 [RUA 第 8 章](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#defense-in-depth-architecture) 中的 L3 连续滤波层 |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | 2D $\mathrm{SE}(2)$ 路径约束优化 | 刚体附着、阻尼 LM 防隧穿路径规划、四态冲突拒收与有界回溯 | 偏向离线/阶段级几何轨迹求解；本沙盒是逐拍在线最小范数速度滤波 |
| **本沙盒 `cbf-safety-filter-sandbox`** | **`100 Hz` 2D 点质量速度级 CBF-QP** | **平方距离圆盘 + 盒边界前向不变性、可选漂移与饱和不可行 `fail-closed`、对称死锁检测** | **把 [RUA 第 8 章](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) 连续 CBF-QP 理论落为零依赖可验证代码** |

## 2. 物理直觉与数学推导 \{#math-derivation}

为避免与 [RUA 第 8 章](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) 的公式标签 `eq:cbf-*` 冲突，本节全部方程采用全局唯一标签 `eq:cbf-sf-*`。

### 2.1 带漂移与执行器饱和的 2D 点质量动力学 \{#dynamics-and-barriers}

考虑工作空间中末端参考点的连续时间一阶速度控制模型，其中 $x = [x_1, x_2]^\top \in \mathbb{R}^2$ 为平面位置，$u = [u_x, u_y]^\top \in \mathcal{U}$ 为受盒式幅值饱和约束的速度指令，$d = [d_x, d_y]^\top \in \mathbb{R}^2$ 为可选的外部常值漂移扰动（例如输送带牵引或未补偿偏置）：

$$
\begin{equation}\label{eq:cbf-sf-dynamics}
\dot{x} = d + u,
\qquad
u \in \mathcal{U} = [u_{x,\min},\, u_{x,\max}] \times [u_{y,\min},\, u_{y,\max}]
\end{equation}
$$

沙盒同时构造两类光滑屏障函数（超零水平集 $h_i(x) \ge 0$ 定义安全集合）：

$$
\begin{equation}\label{eq:cbf-sf-barriers}
\begin{aligned}
h_i^{\text{obs}}(x) &= \|x - c_i\|_2^2 - (R_i + m_i)^2, & \nabla h_i^{\text{obs}}(x) &= 2(x - c_i), \\
h_{\text{left}}(x) &= x_1 - x_{\min}, & \nabla h_{\text{left}} &= [+1,\, 0]^\top, \\
h_{\text{right}}(x) &= x_{\max} - x_1, & \nabla h_{\text{right}} &= [-1,\, 0]^\top, \\
h_{\text{bottom}}(x) &= x_2 - y_{\min}, & \nabla h_{\text{bottom}} &= [0,\, +1]^\top, \\
h_{\text{top}}(x) &= y_{\max} - x_2, & \nabla h_{\text{top}} &= [0,\, -1]^\top
\end{aligned}
\end{equation}
$$

这里特意采用**平方距离**形式而非 $\|x - c_i\|_2 - (R_i + m_i)$：前者处处 $C^\infty$ 可微且梯度为线性多项式，消除了圆心处的平方根奇异；同时下文 §2.3 会证明它在前向欧拉步进下自带一个非负曲率保守项。

沿式 $\eqref{eq:cbf-sf-dynamics}$ 对任意线性扩展类 $\mathcal{K}$ 增益 $\alpha > 0$ 施加一阶 CBF 条件 $\dot{h}_i + \alpha h_i \ge 0$，整理为关于控制量 $u$ 的仿射半空间约束 $a_i^\top u \ge b_i$：

$$
\begin{equation}\label{eq:cbf-sf-halfspace}
\underbrace{\nabla h_i(x)^\top}_{a_i^\top}\,u
\;\ge\;
\underbrace{-\alpha\,h_i(x) - \nabla h_i(x)^\top d}_{b_i}
\end{equation}
$$

### 2.2 单约束闭式投影与小型 2D 精确有效集求解 \{#qp-solvers}

当仅有一条半空间约束 $a^\top u \ge b$（$\|a\|_2 > 0$）且无额外执行器约束时，最小范数问题 $\min_u \frac{1}{2}\|u - u_{\text{nom}}\|_2^2$ 具有精确闭式欧氏投影解（`solve_single_cbf_qp`）：

$$
\begin{equation}\label{eq:cbf-sf-single-qp}
u^* = \begin{cases}
u_{\text{nom}}, & a^\top u_{\text{nom}} \ge b \\[6pt]
u_{\text{nom}} + \dfrac{b - a^\top u_{\text{nom}}}{\|a\|_2^2}\,a, & a^\top u_{\text{nom}} < b
\end{cases}
\end{equation}
$$

当同时包含圆盘障碍、四面盒边界与四面执行器盒限幅时，求解如下严格凸二维二次规划（`solve_multi_cbf_qp`）：

$$
\begin{equation}\label{eq:cbf-sf-multi-qp}
u^* = \arg\min_{u \in \mathbb{R}^2}\; \frac{1}{2}\,\|u - u_{\text{nom}}\|_2^2
\qquad \text{s.t.}\qquad
\hat{a}_k^\top u \ge \hat{b}_k, \quad k = 1, \dots, M
\end{equation}
$$

其中每条非零约束事先按法向范数单位归一化：$\hat{a}_k = a_k / \|a_k\|_2$、$\hat{b}_k = b_k / \|a_k\|_2$，从而消除圆盘平方距离梯度（与距圆心距离成正比）和单位盒法向之间的量纲差异，使可行容差 `feas_tol` 统一具有速度单位（`m/s`），且两向量行列式 $\det = \hat{a}_{i,x}\hat{a}_{j,y} - \hat{a}_{i,y}\hat{a}_{j,x} = \sin\theta_{ij}$ 直接反映夹角正弦。

根据二维严格凸 QP 的 KKT 条件，全局唯一最优解 $u^*$ 的活跃约束线性秩只能为 `0`、`1` 或 `2`：

- **秩 0**（零活跃约束）：若 $u_{\text{nom}}$ 已满足全部归一化约束，直接返回 `SAFE_NOMINAL`；
- **秩 1**（单边界投影）：逐条将 $u_{\text{nom}}$ 按式 $\eqref{eq:cbf-sf-single-qp}$ 正交投影至边界 $\hat{a}_i^\top u = \hat{b}_i$，保留满足全部约束的候选点；
- **秩 2**（非平行边界交点）：对所有满足 $|\det| > \text{det\_tol}$ 的约束对 $(i, j)$，用精确 $2 \times 2$ Cramer 法则求交点：

$$
u_x = \frac{\hat{b}_i \hat{a}_{j,y} - \hat{a}_{i,y} \hat{b}_j}{\det},
\qquad
u_y = \frac{\hat{a}_{i,x} \hat{b}_j - \hat{b}_i \hat{a}_{j,x}}{\det}
$$

在所有满足全部约束且分量有限的候选点中，选取目标 $\|u - u_{\text{nom}}\|_2^2$ 最小者，并以 `(cost_bucket, len(seed_idx), sorted_names, u_x, u_y)` 做确定性破平，同时计算并报告 KKT 驻点残差 $\|(u^* - u_{\text{nom}}) - \sum_{r}\lambda_r \hat{a}_r\|_2$（$\lambda_r \ge 0$）。若输入非法、任一初始 $h_i(x) < 0$、可行候选集为空或输出非有限/长度不为 2，则**一律 `fail-closed` 返回 `u_safe = (0.0, 0.0)`**。

### 2.3 离散时间前向欧拉不变性条件 \{#discrete-euler}

连续时间 CBF 定理默认输入连续更新。但在固定周期 $\Delta t$ 的数字控制环（前向欧拉 $x_{k+1} = x_k + \Delta t\,(d + u_k)$）下，必须显式检验两类屏障的离散递推：

1. **线性工作空间盒边界**（常梯度 $n$）：由于无二阶项，若 $h(x_k) \ge 0$ 且满足式 $\eqref{eq:cbf-sf-halfspace}$，则：

$$
\begin{equation}\label{eq:cbf-sf-euler-box}
h(x_{k+1}) = h(x_k) + \Delta t\,n^\top(d + u_k) \;\ge\; (1 - \alpha\,\Delta t)\,h(x_k)
\end{equation}
$$

因此离散前向不变性要求 $\alpha\,\Delta t \le 1$。若 $\alpha\,\Delta t > 1$，即便每拍都满足连续 CBF 不等式，单步欧拉外推也可能直接跨出墙外。

2. **平方距离圆盘障碍补集**（二次凸屏障）：对 $h_i(x_k + \Delta t\,v_k)$（其中 $v_k = d + u_k$）做精确代数展开，可得：

$$
\begin{equation}\label{eq:cbf-sf-euler-disk}
h_i(x_{k+1})
= h_i(x_k) + \Delta t\,\nabla h_i(x_k)^\top v_k + \Delta t^2\,\|v_k\|_2^2
\;\ge\; (1 - \alpha\,\Delta t)\,h_i(x_k) + \Delta t^2\,\|v_k\|_2^2
\end{equation}
$$

在无漂移（$d = 0$）时，多出的 $+\Delta t^2\,\|u_k\|_2^2 \ge 0$ 是严格非负的**曲率保守项**——因为圆盘补集是向外凸开的，沿切线迈出一小步只会离圆心更远。只要 $\alpha\,\Delta t \le 1$ 且 QP 可行，式 $\eqref{eq:cbf-sf-euler-disk}$ 在精确算术下无条件保持 $h_i(x_{k+1}) \ge 0$。需要警惕的是：**非平方有符号距离** $\|x - c_i\|_2 - R_{\text{eff}}$、**凹边界**（如把点限制在圆盘内部）以及**包含感知帧龄/执行延迟的系统**并不具备这项免费保守项，仍需叠加保守几何膨胀余量。

### 2.4 死锁与真实不可行的物理机制分析 \{#deadlock-and-infeasibility}

- **双障碍对称鞍点死锁**（可行但停滞）：将两个膨胀后重叠的圆盘障碍对称置于 $x$ 轴两侧 `(0.8, ±0.35)`（$R=0.25, m=0.12 \implies R_{\text{eff}}=0.37$）。当点质量沿 $y=0$ 逼近边界交点 $(0.8 - \sqrt{0.37^2 - 0.35^2},\, 0) = (0.68,\, 0.0)$ 时，位移向量为 $x - c_i = (-0.12, \mp 0.35)$；按式 $\eqref{eq:cbf-sf-barriers}$，平方距离屏障的真实约束梯度法向为 $\nabla h_i(x) = 2(x - c_i) = (-0.24, \mp 0.70)$，两条约束在交点处相加得 $-0.48\,u_x \ge 0 \implies u_x \le 0$。面对正向名义指令 $u_{\text{nom}} = (+v, 0)$，唯一最优可行解正是交点顶点 $u^* = (0, 0)$。随着 $h_i(t)$ 满足下界 $h_i(t) \ge h_i(0)e^{-\alpha t}$ 并渐近趋近于 $0$，机器人合法地安全停滞在距目标 `0.9200 m` 处。求解器全程 `feasible = True`、零碰撞，却永远无法到达目标——这是无记忆局部 CBF-QP 的经典结构性局限，工程上需配合上层全局路径规划或对称性破缺策略化解。
- **漂移 + 饱和导致的严格不可行**（无解必须 `fail-closed`）：当外部漂移 $d = 0$ 时，只要初始 $h_i \ge 0$，式 $\eqref{eq:cbf-sf-halfspace}$ 右端 $-\alpha h_i \le 0$，$u = (0, 0)$ 永远可行，很难演示真正的 QP 无解。引入向右漂移 $d = (0.60, 0.0)\text{ m/s}$、右墙 $x_{\max} = 1.0\text{ m}$、增益 $\alpha = 2.0$ 与执行器限幅 $u_x \in [-0.40, +0.40]\text{ m/s}$ 后，右墙 CBF 约束化为：

$$
-u_x \ge -2.0\,h_{\text{right}} + 0.60
\;\iff\;
u_x \le 2.0\,h_{\text{right}} - 0.60
$$

当 $h_{\text{right}} < (0.60 - 0.40)/2.0 = 0.10\text{ m}$（即 $x_1 > 0.90\text{ m}$）时，CBF 要求向左撤退的速度超过执行器所能提供的最大反向速度 `-0.40 m/s`，可行域严格为空——即使此时机器人仍在安全集内部（例如 `x = (0.95, 0.0)`、`h_right = 0.05 > 0`），也必须立即返回 `FAIL_CLOSED_INFEASIBLE` 与 `u_safe = (0.0, 0.0)` 并锁存停机。

## 3. 实测验证结果（纯 CPU） \{#experiments}

以下全部输出均在本轮于 `codes/practices/robot-arm/cbf-safety-filter-sandbox/` 使用 **Python 3.14.5**（纯 CPU，零第三方依赖）真实执行并逐字记录。

### 3.1 确定性单元测试（12 项全绿） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的逐字真实输出：

```text
test_bitwise_determinism_and_cli_exports (test_cbf_safety_filter.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths (test_cbf_safety_filter.TestInputValidationAndFailClosed.test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_cbf_safety_filter.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_discrete_euler_invariance_identity (test_cbf_safety_filter.TestQPSolverMath.test_discrete_euler_invariance_identity) ... ok
test_multi_constraint_vertex_cramer_and_deterministic_tie_break (test_cbf_safety_filter.TestQPSolverMath.test_multi_constraint_vertex_cramer_and_deterministic_tie_break) ... ok
test_single_cbf_closed_form_matches_multi_solver (test_cbf_safety_filter.TestQPSolverMath.test_single_cbf_closed_form_matches_multi_solver) ... ok
test_zero_constraints_and_actuator_clipping (test_cbf_safety_filter.TestQPSolverMath.test_zero_constraints_and_actuator_clipping) ... ok
test_alpha_sweep_monotonic_conservatism (test_cbf_safety_filter.TestSimulatorScenarios.test_alpha_sweep_monotonic_conservatism) ... ok
test_infeasible_drift_saturation_and_out_of_bounds_fail_closed (test_cbf_safety_filter.TestSimulatorScenarios.test_infeasible_drift_saturation_and_out_of_bounds_fail_closed) ... ok
test_multi_obstacle_symmetric_deadlock_detected (test_cbf_safety_filter.TestSimulatorScenarios.test_multi_obstacle_symmetric_deadlock_detected) ... ok
test_reset_requires_strict_bool_and_safe_state (test_cbf_safety_filter.TestSimulatorScenarios.test_reset_requires_strict_bool_and_safe_state) ... ok
test_unfiltered_collision_vs_single_cbf_invariance (test_cbf_safety_filter.TestSimulatorScenarios.test_unfiltered_collision_vs_single_cbf_invariance) ... ok

----------------------------------------------------------------------
Ran 12 tests in 1.551s

OK
```

### 3.2 五类场景与灵敏度扫描实测输出 \{#cli-results}

执行 `python3 run_sandbox.py --experiment all` 的逐字真实标准输出：

```text
=== CBF-QP Safety Filter Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: 2D point-mass velocity-level CBF-QP filter. CANNOT replace certified safety controllers, hardware STO/SS1 circuits, ISO 10218-1/2:2025 risk assessment, or full-dynamics high-DOF OSCBF implementations.

[unfiltered_collision] ticks=400 min_h=-0.0864 min_clr=-0.2400m collision=True goal_reached=True final_dist=0.0065m
[single_cbf] ticks=400 alpha=2.0 alpha*dt=0.020 min_h=0.0436 min_clr=0.0656m collision=False goal_reached=True goal_tick=308 int_ticks=129 fail_closed=0
[multi_obstacle_deadlock] min_h=0.0000 collision=False goal_reached=False deadlock=True tick=449 reason=symmetric_cbf_saddle final_x=(0.6800,0.0000) dist=0.9200m active=[obs_lower,obs_upper]
[alpha_sweep] a=0.5->tick0=0(h0=0.5536,min_h=0.1559,int=331,goal_t=431) | a=1.0->tick0=0(h0=0.5536,min_h=0.1171,int=158,goal_t=334) | a=2.0->tick0=0(h0=0.5536,min_h=0.0436,int=129,goal_t=308) | a=5.0->tick0=25(h0=0.2161,min_h=0.0044,int=87,goal_t=291) | a=10.0->tick0=39(h0=0.0817,min_h=0.0011,int=72,goal_t=290)
[infeasible:drift_sat] status=FAIL_CLOSED_INFEASIBLE h_right=0.0500 feasible=False u_safe=(0.0,0.0) reason=empty_feasible_set
[infeasible:init_oob]  status=FAIL_CLOSED_BARRIER_VIOLATED h_right=-0.0200 feasible=False u_safe=(0.0,0.0) reason=initial_barrier_violated:box_x_max
[infeasible:closed_lp] latched=True first_tick=55 min_h=0.0988 final_x=(0.9012,0.0000) halted=True reason=FAIL_CLOSED_INFEASIBLE:empty_feasible_set
```

### 3.3 关键实验结论速览 \{#key-takeaways}

| 实验场景 | 核心实测结果 | 工程启示 |
| :--- | :--- | :--- |
| **`unfiltered_collision`** | 仅执行器限幅无 CBF 滤波：`min_h = -0.0864`，最小净距 **`-0.2400 m`**（直接穿透圆盘），`collision = True` | 仅做速度饱和裁剪无法维持空间安全集不变性 |
| **`single_cbf`** | 开启 CBF（`alpha = 2.0`，`alpha*dt = 0.020 <= 1`）：`min_h = 0.0436`，最小净距 **`0.0656 m`**，零碰撞、零闭锁并在第 `308` 拍到达目标 | 最小范数投影沿障碍切向平滑绕行，兼顾安全与任务推进 |
| **`multi_obstacle_deadlock`** | 双障碍对称重叠：`min_h = 0.0000`（零穿障），第 `449` 拍识别 `symmetric_cbf_saddle`，停滞在 `(0.6800, 0.0000)`（距目标 `0.9200 m`），`obs_lower` 与 `obs_upper` 同时活跃 | 局部 CBF-QP 保障“不撞”但不保障“必达”；需配合全局规划或对称破缺机制 |
| **`alpha_sweep`** | `alpha` 从 `0.5` 升至 `10.0`：`min_h` 严格单调下降（`0.1559 → 0.0011`），介入拍数严格减少（`331 → 72`），达标拍数严格提前（`431 → 290`）；`alpha = 0.5 / 1.0 / 2.0` 在 `tick=0`（`h0 = 0.5536`）即开始保守干预，`alpha = 5.0 / 10.0` 推迟到第 `25 / 39` 拍 | 印证 [RUA 第 8 章 `AlphaAdj`](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#alphaadj) 直觉：小 `alpha` 更早更保守，大 `alpha` 更贴障更激进；同时注意 `alpha*dt <= 1` 上界 |
| **`infeasible_saturation`** | 单步漂移冲突在 `h_right = 0.0500 > 0` 下返回 `FAIL_CLOSED_INFEASIBLE` 与 `(0.0, 0.0)`；轻度越界 `h_right = -0.0200` 返回 `FAIL_CLOSED_BARRIER_VIOLATED`；闭环漂移在第 `55` 拍跨过 `x = 0.90` 理论阈值（`final_x = 0.9012`、`min_h = 0.0988`）后立即锁存并置零 | 漂移 + 执行器饱和会制造**安全集内部**的真实不可行 QP；不可用未监测松弛变量伪造“通过”，必须 `fail-closed` 并交由硬件制动接管 |

## 4. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/robot-arm/cbf-safety-filter-sandbox

# 1. 运行全部 12 项确定性单元测试（含 AST 纯标准库与禁动态执行审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 类场景与灵敏度扫描
python3 run_sandbox.py --experiment all

# 3. 按需导出结构化 JSON（便于接 CI 断言或绘图）
python3 run_sandbox.py --experiment single_cbf --json
python3 run_sandbox.py --experiment multi_obstacle_deadlock --json
python3 run_sandbox.py --experiment alpha_sweep --json
python3 run_sandbox.py --experiment infeasible_saturation --json

# 4. 导出全部逐拍仿真记录的 JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/cbf_trace.jsonl
```

## 5. 关联阅读与下一步 \{#references}

- [RUA 第 8 章：安全对齐、抗越狱护栏与控制屏障函数](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails)（理论主源：一阶 CBF、带松弛 CBF-QP、相对阶 2 HOCBF、`OSCBF / CBFpy`、`VLSA / AEGIS` 与 `AlphaAdj`）
- [控制器第 9 章：最优控制与规划工程栈（Pinocchio / Crocoddyl / cuRobo）](/docs/foundations/controllers/optimal-control-and-motion-gen-stack#internal-links)（从 2D 点质量迈向带刚体惯量矩阵 $M(q)$ 与距离场的高维动力学栈）
- [硬件第 2 章：物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees#cross-links-and-refs)（明确软件 CBF 与硬接线 STO / SS1、ISO 13849-1 Cat 3 / PL d 及 ISO 10218-1/2:2025 的职责边界）
- [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox)（16 项纯 CPU 单测：SSM 保护性分离距离、碰撞力/压强与夹挤、减速度包络与抱闸滞后坠落）
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（25 项纯 CPU 单测：MCP 工具契约、制动限速与 `UNKNOWN_STATE` 隔离）
- [ReKep 风格 2D 关系关键点约束优化沙盒](/docs/practices/robot-arm/rekep-constraint-sandbox)（11 项纯 CPU 单测：$\mathrm{SE}(2)$ 刚体附着、阻尼 LM 防隧穿绕障与有界回溯）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
