---
title: "ReKep 风格 2D 关系关键点约束优化沙盒"
sidebar_label: "ReKep 2D 约束沙盒"
sidebar_position: 2
displayed_sidebar: practicesRobotArmSidebar
description: "基于纯 Python 3 标准库的 2D SE(2) 关系关键点约束优化沙盒：刚体附着传播、铰链残差、阻尼 Levenberg-Marquardt 子目标与路径求解、不可行冲突拒收、有界回溯监控器及 11 项确定性单测。"
---

# ReKep 风格 2D 关系关键点约束优化沙盒

在 [6. 约束式与代码化具身规划：Code as Policies、MOKA 与 ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies) 中，我们梳理了 ReKep 用标量关系约束 $c(\mathbf{K}) \le 0$ 桥接高层语义与连续轨迹优化的思想，以及 [第 5.3 节](/docs/foundations/agentic-robotics/constraint-and-code-as-policies#rekep-hierarchy-backtrack) 的阶段回溯蓝图。但只看数学式与伪代码，读者很难亲手观察四类决定工程成败的细节：

1. **为什么仅惩罚离散路径节点会导致圆盘障碍发生弦隧穿**（chord tunneling），而加入段中点约束能压低最大违背？
2. **当目标落入障碍禁入区，或两条硬约束互相矛盾时**，数值优化器怎样区分 `INFEASIBLE_CONFLICT` 与 `MAX_ITER_EXCEEDED`，并在不可行时严禁下发伪解？
3. **为什么回溯监控器必须把持久不变量与瞬时子目标拆开**，并强制 `bt_tol > sat_tol` 迟滞带与 `max_backtracks` 熔断上限？
4. **在感知输入或自定义代价函数混入 `NaN`/`Inf` 时**，系统如何执行严格的 `fail-closed` 停机锁存？

为此，本实战在 [`codes/practices/robot-arm/rekep-constraint-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rekep-constraint-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖，无需 GPU、NumPy、SciPy、OmniGibson 或 VLM API）的 2D $\mathrm{SE}(2)$ 关系关键点约束优化教学沙盒，配套 5 组一键复现场景与 11 项确定性 `unittest` 单元测试（含 AST 纯标准库与禁动态执行审计）。

:::note[证据口径、参数性质与验证边界声明]
- **教学理想化示例参数**：沙盒内全部工作空间盒边界、茶壶关键点偏移、花瓶障碍半径、安全裕度、直立余弦阈值、求解容差与回溯预算均显式声明为**教学理想化示例参数**（非真机标定值）。
- **绝非完整 3D ReKep 复现**：本沙盒是纯 CPU 2D $\mathrm{SE}(2)$ 平面教学简化版，不含 DINOv2 特征提议、VLM 约束代码生成、3D $\mathrm{SE}(3)$ Dual Annealing / SLSQP 或 OmniGibson / 真机部署，也**不报告任何论文基准成功率、提速倍数或真机数据**。
- **工程边界**：仅用于验证刚体附着、铰链残差优化、防隧穿采样、冲突拒收与有界回溯逻辑；不可替代 3D 逆运动学、全身网格碰撞检查、多视角关键点跟踪或真机硬件急停/STO 验收。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用仓内 [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [`bimanual-impedance-sandbox`](/docs/practices/robot-arm/bimanual-impedance-sandbox) 的扁平纯标准库范式，本沙盒由 5 个核心 Python 模块与 1 套确定性单测构成：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>nominal / detour / conflict-* / backtrack CLI"]
    OPT["optimizer.py<br/>阻尼 LM 多起点子目标 + 节点耦合路径求解 + 冲突诊断"]
    MON["monitor.py<br/>BoundedBacktrackMonitor（迟滞 / 熔断 / UNKNOWN_STATE 锁存）"]
    CON["constraints.py<br/>ConstraintSpec / StageSpec / 四类约束 + fail-closed"]
    GEO["geometry.py<br/>SE(2) Pose2D / 刚体附着传播 / 列主元高斯消元"]
    TEST["tests/test_rekep_sandbox.py<br/>11 项零依赖确定性 unittest（含 AST 安全审计）"]

    CLI --> OPT
    CLI --> MON
    OPT --> CON
    OPT --> GEO
    MON --> CON
    CON --> GEO
    TEST -.->|"回归与 AST 审计"| CLI
    TEST -.->|"回归断言"| OPT
    TEST -.->|"回归断言"| MON
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `geometry.py` | 2D $\mathrm{SE}(2)$ 位姿与盒边界裁剪、齐次变换与解析逆、刚体附着关键点前向传播、角度归一化与列主元稠密高斯消元（含奇异/非有限异常保护） | `Pose2D`、`WorkspaceBounds2D`、`propagate_attached_keypoints`、`solve_linear_system`、`wrap_angle` |
| `constraints.py` | 命名标量约束（`c(K) <= 0` 为满足）、分离瞬时子目标/路径约束与持久不变量的 `StageSpec`、四类常用约束构造器与 `NaN`/`Inf` 及退化轴 `fail-closed` 评估 | `ConstraintSpec`、`StageSpec`、`make_align_to_target_constraint`、`make_obstacle_clearance_constraint`、`make_keep_level_upright_constraint`、`make_keypoint_distance_constraint` |
| `optimizer.py` | 活跃约束集中心有限差分雅可比、Marquardt 对角阻尼、投影 Armijo 线搜索、多起点 `solve_subgoal()`、含段中点约束与左右正弦绕行初值的 `solve_path()` 及四态诊断 | `SolverConfig`、`active_subgoal_jacobian`、`solve_subgoal`、`solve_path`、`STATUS_*` |
| `monitor.py` | 有界阶段回溯监控器：持久不变量优先检查、强制 `bt_tol > sat_tol` 迟滞带、`max_backtracks` 熔断、`UNKNOWN_STATE` 故障锁存与独立验收交接 | `MonitorStepResult`、`BoundedBacktrackMonitor` |
| `run_sandbox.py` | 5 组倒水/避障/冲突/回溯场景一键复现 CLI，支持 `--experiment`、`--json` 与 `--trace-out` | `run_nominal`、`run_detour`、`run_conflict_obstacle`、`run_conflict_contradiction`、`run_backtrack` |
| `tests/test_rekep_sandbox.py` | 11 项确定性单测：AST 纯标准库与禁动态执行审计、$\mathrm{SE}(2)$ 往返、解析雅可比核对、防隧穿、鞍点逃逸、冲突与超时区分、`NaN` fail-closed 与 CLI 导出 | `TestPureStdlibAndSecurity`、`TestGeometry`、`TestConstraintsAndFailClosed`、`TestOptimizer`、`TestBacktrackMonitor`、`TestDeterminismAndCLI` |

### 1.1 场景关键点与理想化参数约定 \{#params-and-keypoints}

沙盒采用桌面侧视 $x\text{–}y$ 平面（$+y$ 竖直向上，长度单位 `m`，转角单位 `rad`）。所有场景共用 5 个二维关键点索引与以下**教学理想化示例参数**：

| 关键点 / 参数 | 定义或默认值 | 附着属性 / 说明 |
| :--- | :---: | :--- |
| `KP_BODY`（索引 `0`） | 茶壶质心（局部 `(0.00, 0.00)`） | 刚体附着于末端位姿 $q$ |
| `KP_SPOUT`（索引 `1`） | 茶壶壶嘴尖端（局部 `(0.12, 0.02)`） | 刚体附着于末端位姿 $q$ |
| `KP_TOP`（索引 `2`） | 茶壶顶轴参考点（局部 `(0.00, 0.10)`） | 刚体附着于末端位姿 $q$，用于计算竖直轴朝向 |
| `KP_CUP`（索引 `3`） | 水杯杯口目标点 | 静止环境关键点 |
| `KP_GRIP`（索引 `4`） | 夹爪指尖（或第二目标杯口） | 回溯场景用于演示抓取滑脱，互斥场景用于表示右侧杯口 |
| 工作空间边界 `DEFAULT_BOUNDS` | $x \in [-0.10, 0.90]\text{ m}$，$y \in [0.00, 0.65]\text{ m}$，$\theta \in [-0.80, 0.80]\text{ rad}$ | 理想化示例参数 |
| 直立约束 `min_cos_upright` | `0.94`（对应 $\arccos(0.94) \approx 19.95^\circ$ 最大倾角） | 理想化示例参数 |
| 硬约束可行容差 `eps_feas` | `1e-3`（位置 `1 mm` / 方向余弦 `0.001`） | 理想化示例参数 |
| 正则与平滑权重 | `reg_weight=1e-4`、`smooth_vel_weight=1e-3`、`smooth_acc_weight=3e-3`、`path_constraint_scale=50.0` | 理想化示例参数 |
| 回溯迟滞与熔断 | `sat_tol=0.0`、`bt_tol=0.03`、`max_backtracks=3`（中止演练用 `2`） | 理想化示例参数 |

## 2. 核心数学模型与求解机制 \{#math-model}

### 2.1 $\mathrm{SE}(2)$ 刚体附着前向传播 \{#se2-attachment}

设末端位姿为 $q = (p_x, p_y, \theta) \in \mathrm{SE}(2)$，阶段起始参考位姿为 $q_0 = (p_{0,x}, p_{0,y}, \theta_0)$，二维旋转矩阵记为 $\mathbf{R}(\theta) \in \mathrm{SO}(2)$。对所有属于刚体附着集 $j \in \mathcal{G}$ 的关键点，其预测位置由二维版本刚体附着式给出（对应理论第 6 章式 $\mathbf{T}_{ee}\mathbf{T}_{ee,0}^{-1}\tilde{\mathbf{k}}_{j,0}$ 的平面特化）：

$$
\begin{equation}\label{eq:rekep2d-attach}
\mathbf{k}_j(q) = \mathbf{R}(\theta)\,\mathbf{R}(\theta_0)^\top \bigl(\mathbf{k}_{j,0} - \mathbf{p}_0\bigr) + \mathbf{p}, \qquad j \in \mathcal{G}
\end{equation}
$$

非附着环境关键点（如杯口）保持当前观测坐标不变。`test_se2_round_trip_and_rigid_attachment` 直接核对了式 $\eqref{eq:rekep2d-attach}$ 与 $3 \times 3$ 齐次矩阵 $\mathbf{T}(q)\mathbf{T}(q_0)^{-1}$ 在浮点精度下的一致性以及刚体内两点间距不变性。

### 2.2 三类核心标量关系约束与 `fail-closed` 保护 \{#scalar-constraints}

统一采用 $c(\mathbf{K}) \le 0$ 表示约束满足。遇到任意关键点含 `NaN`/`Inf`、索引越界或向量退化（如 $\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2 < 10^{-6}$）时，所有约束构造器立即返回正违背惩罚 `FAIL_CLOSED_VIOLATION = 1.0`；同时优化器层在检测到输入或评估非有限值时直接中止并返回 `INVALID_INPUT_NAN`。

$$
\begin{equation}\label{eq:rekep2d-constraints}
\begin{aligned}
c_{\text{align}}(\mathbf{K}) &= \|\mathbf{k}_s - (\mathbf{k}_t + \boldsymbol{\delta})\|_2 - \epsilon_{\text{tol}}, \\
c_{\text{obs}}(\mathbf{K})   &= (R_{\text{obs}} + m_{\text{safe}}) - \|\mathbf{k}_b - \mathbf{o}\|_2, \\
c_{\text{up}}(\mathbf{K})    &= \cos_{\min} - \frac{\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}}{\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2} \cdot \hat{\mathbf{e}}_y
\end{aligned}
\end{equation}
$$

此外，`make_keypoint_distance_constraint` 用于表达回溯场景中的「仍握持壶柄」持久不变量（$\|\mathbf{k}_{\text{grip}} - \mathbf{k}_{\text{body}}\|_2 - d_{\max} \le 0$）。

### 2.3 铰链残差最小二乘与阻尼 Levenberg-Marquardt 更新 \{#damped-lm}

对于子目标求解器，构造含铰链违背项与参考位姿正则项的最小二乘目标（角度差 $\Delta_\theta$ 经 `wrap_angle` 归一化至 $(-\pi, \pi]$，缩放矩阵 $\mathbf{S} = \operatorname{diag}(1, 1, 0.25)$）：

$$
\begin{equation}\label{eq:rekep2d-subgoal-obj}
J(q) = \frac{1}{2} \sum_{k} w_k \max\!\bigl(0,\, c_k(\mathbf{K}(q))\bigr)^2
     + \frac{1}{2} w_{\text{reg}} \| q - q_{\text{ref}} \|_{\mathbf{S}}^2
     = \frac{1}{2} \| \mathbf{r}(q) \|_2^2
\end{equation}
$$

为避免铰链函数在 $c_k = 0$ 边界处因中心差分跨零产生半斜率折损，`active_subgoal_jacobian` **先对原始光滑函数 $c_k(\mathbf{K}(q))$ 求中心有限差分，再仅对活跃集 $\{k \mid c_k > 0\}$ 写入对应雅可比行**。每步求解带 Marquardt 对角阻尼的正规方程（$D_{ii} = \max\bigl((\mathbf{J}_r^\top \mathbf{J}_r)_{ii}, 1\bigr)$），通过列主元高斯消元与投影 Armijo 回溯线搜索接受下降步：

$$
\begin{equation}\label{eq:rekep2d-lm-step}
\bigl(\mathbf{J}_r^\top \mathbf{J}_r + \lambda\,\mathbf{D}\bigr)\,\Delta q = -\mathbf{J}_r^\top \mathbf{r}(q),
\qquad
q_{\text{trial}} = \Pi_{\mathcal{W}}\bigl(q + \alpha\,\Delta q\bigr)
\end{equation}
$$

在节点耦合路径求解器 `solve_path()` 中，固定起终点 $q_0, q_M$，同时优化全部内部节点 $q_1, \dots, q_{M-1}$（默认 $M = 10$，共 $27$ 个标量自由度）。残差向量除内部节点约束外，还额外拼接两项工程护栏：

1. **段中点约束**（$s = 0.5$，链式法则权重各占相邻节点 `0.5`）：防止相邻节点贴着圆盘外切时连线弦弓形切入障碍内部（弦隧穿）；终检阶段进一步在 $s \in \{0.25, 0.5, 0.75\}$ 上校验零隧穿。
2. **一阶与二阶平滑正则**：分别惩罚相邻节点位移（`smooth_vel_weight`）与二阶差分弯折（`smooth_acc_weight`），并配合确定性左右正弦绕行初值（`straight` 及 `±0.20 m`、`±0.34 m` 弧线偏移）对比选取最低目标可行轨迹。

### 2.4 严格四态诊断与绝不下发伪解原则 \{#status-and-conflict}

| 返回状态 | 触发条件 | `safe_to_execute` | 下发解（`pose` / `trajectory`） |
| :--- | :--- | :---: | :--- |
| `CONVERGED` | 所有输入与评估有限，且**全部**硬约束残差（含路径插值子采样）$\le \epsilon_{\text{feas}}$ | `True` | 返回收敛位姿或无碰撞轨迹 |
| `INFEASIBLE_CONFLICT` | 最优起点已抵达平稳极小值（梯度、步长或代价停滞），但仍存在硬约束 $> \epsilon_{\text{feas}}$ | `False` | 强制为 `None` / `()`，按残差降序输出 `conflicting_constraints` |
| `MAX_ITER_EXCEEDED` | 最优起点未平稳且触达 `max_iter` 上限，尚不满足硬约束 | `False` | 强制为 `None` / `()`，保留残差清单供诊断 |
| `INVALID_INPUT_NAN` | 输入位姿/关键点/边界、配置或回调代价出现 `NaN`/`Inf`/异常 | `False` | 强制为 `None` / `()`，阻断执行 |

### 2.5 有界阶段回溯监控器 \{#backtrack-monitor}

`BoundedBacktrackMonitor` 严格落实理论第 6 章的迟滞与熔断纪律：构造时强制校验 $\epsilon_{\text{bt}} > \epsilon_{\text{sat}}$（否则直接抛 `ValueError`）。每步先检查持久前置不变量 $\mathcal{P}_{\text{inv}}$（最早违背阶段优先触发 `BACKTRACK_TO_{stage_id}`），若无不变量越界再核对当前子目标；回溯次数达到 `max_backtracks` 时锁入 `ABORT_BACKTRACK_BUDGET`，观测或约束出现非有限值时锁入 `UNKNOWN_STATE`（需显式传入有限重观测调用 `clear_fault_latch()` 方可解锁）；全部阶段完成后输出 `DONE_NEEDS_INDEPENDENT_VERIFY`，**拒绝自证完成**。

## 3. 实测验证结果（纯 CPU） \{#experiments}

以下命令均在本轮于 `codes/practices/robot-arm/rekep-constraint-sandbox/` 使用 **Python 3.14.5**（纯 CPU，零第三方依赖）真实执行。

### 3.1 确定性单元测试（11 项全绿） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的真实输出：

```text
test_hysteresis_backtrack_abort_and_nan_latch (test_rekep_sandbox.TestBacktrackMonitor.test_hysteresis_backtrack_abort_and_nan_latch) ... ok
test_constraint_signs_degeneracy_and_nan_fail_closed (test_rekep_sandbox.TestConstraintsAndFailClosed.test_constraint_signs_degeneracy_and_nan_fail_closed) ... ok
test_bitwise_determinism_and_cli_exports (test_rekep_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_linear_solver_pivoting_and_singular_guard (test_rekep_sandbox.TestGeometry.test_linear_solver_pivoting_and_singular_guard) ... ok
test_se2_round_trip_and_rigid_attachment (test_rekep_sandbox.TestGeometry.test_se2_round_trip_and_rigid_attachment) ... ok
test_conflict_rejections_and_max_iter_distinction (test_rekep_sandbox.TestOptimizer.test_conflict_rejections_and_max_iter_distinction) ... ok
test_jacobian_and_damping_stability (test_rekep_sandbox.TestOptimizer.test_jacobian_and_damping_stability) ... ok
test_nan_and_inf_inputs_fail_closed (test_rekep_sandbox.TestOptimizer.test_nan_and_inf_inputs_fail_closed) ... ok
test_nominal_and_detour_convergence_without_tunneling (test_rekep_sandbox.TestOptimizer.test_nominal_and_detour_convergence_without_tunneling) ... ok
test_saddle_point_multi_start_escapes_obstacle_center (test_rekep_sandbox.TestOptimizer.test_saddle_point_multi_start_escapes_obstacle_center) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_rekep_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok

----------------------------------------------------------------------
Ran 11 tests in 5.821s

OK
```

### 3.2 五组场景一键复现输出 \{#cli-results}

执行 `python3 run_sandbox.py --experiment all` 的真实标准输出：

```text
=== ReKep-Style 2D SE(2) Constraint Sandbox (Python 3.14.5) ===
Note: All geometry, obstacle radii, margins, and tolerances are idealized educational example parameters (NOT hardware calibration values).

[nominal] subgoal=CONVERGED safe=True max_viol=4.12e-05 pose=(0.4085, 0.2559, 0.0102)
          path=CONVERGED safe=True init=straight len=0.3177m max_viol=-5.99e-02 iters=1
[detour]  straight_only=CONVERGED safe=True max_viol=3.7786e-04
          multi_init=CONVERGED safe=True init=detour_left_0.34 len=0.4463m min_body_dist=0.1070m (req>=0.105m) max_viol=2.36e-04
[conflict-obstacle] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_inside_cup_target=0.0550, spout_clear_keepout_zone=0.0550]
[conflict-contradiction] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_at_right_cup=0.1632, spout_at_left_cup=0.1628]
[backtrack:recover] grasped:ADVANCE_TO_1 -> minor_slip_in_hysteresis:RESOLVE_STAGE_1 -> major_slip_triggers_bt:BACKTRACK_TO_0 -> regrasp_ok:ADVANCE_TO_1 -> spout_aligned_verify:DONE_NEEDS_INDEPENDENT_VERIFY
[backtrack:abort]   grasp_1:ADVANCE_TO_1 -> slip_1:BACKTRACK_TO_0 -> grasp_2:ADVANCE_TO_1 -> slip_2:BACKTRACK_TO_0 -> grasp_3:ADVANCE_TO_1 -> slip_3_exhaust:ABORT_BACKTRACK_BUDGET
[backtrack:nan]     nan_obs:UNKNOWN_STATE -> post_nan_remains_latched:UNKNOWN_STATE
```

关键数值核对（全部对应上述实测输出，以及 `--experiment detour --json` 返回字段）：

1. **`nominal`**：直连初值仅 `1` 轮即收敛，路径长度 `0.3177 m`，硬约束最大值为 `-5.99e-02`（留有充足余量）。
2. **`detour`**（高花瓶障碍中心 `(0.34, 0.22)`，禁入半径 `0.08 + 0.025 = 0.105 m`）：消融对比中，在默认 `SolverConfig` 下关闭 `_path_residual_vector` 的段中点残差切片并将 `mid_raws` 置为非活跃（同步跳过段中点雅可比行），仅优化离散节点会因弦弓形下陷被子采样检查拒收为 `INFEASIBLE_CONFLICT`——实测 `straight_only` 最大违背 `2.5021e-03 > 1e-3`（`spout_clear_tall_vase`，`node_index=3`，`obj=1.0686e-05`），多初值方案（`detour_left_0.20`）最大违背 `2.4306e-03 > 1e-3`（`spout_clear_tall_vase`，`node_index=2`，`obj=1.0505e-05`；`segment_subsamples=2` 与 `4` 最大违背一致）；加入段中点残差后，`straight_only`（目标 `1.0550e-05`、`len=0.4459 m`、最大残差 `3.7786e-04`）与多初值方案均收敛，且 `detour_left_0.34` 以略低目标（`1.0538e-05`）与更小残差（`2.36e-04`、`min_body_dist=0.1070 m >= 0.105 m`）胜出；同时子目标阶段选中了抬高后的多起点种子 `selected_start_index=2`。
3. **`conflict-obstacle`**：目标点与禁入圆盘圆心重合（禁入半径 `0.12 m`，对准容差 `0.01 m`），实测双侧残差对称停在 `0.0550`（恰等于理论下界 $(0.12 - 0.01)/2 = 0.0550$），返回 `INFEASIBLE_CONFLICT` 且 `pose=None`。
4. **`conflict-contradiction`**：左侧与右侧杯口相距 `0.35 m`（容差各 `0.012 m`），理论最小最大残差为 $(0.35 - 0.024)/2 = 0.1630$；实测输出 `spout_at_right_cup=0.1632`、`spout_at_left_cup=0.1628`，准确拒收且 `pose=None`。
5. **`backtrack`**：`0.04 m` 轻微滑移（约束值 `0.02 <= bt_tol=0.03`）被迟滞带吸收，未误触发回溯；`0.08 m` 严重滑脱（约束值 `0.06 > 0.03`）正确回退至阶段 `0` 并在重抓对齐后交出 `DONE_NEEDS_INDEPENDENT_VERIFY`；连续超限在预算 `2` 耗尽后锁入 `ABORT_BACKTRACK_BUDGET`；注入 `NaN` 立即锁入 `UNKNOWN_STATE`。

## 4. 工程差距对照：2D 教学沙盒 vs 论文 3D ReKep \{#gap-vs-paper}

为避免读者将本教学沙盒误读为原论文（Huang et al., CoRL 2024, [`arXiv:2409.01652`](https://arxiv.org/abs/2409.01652)）的完整复现，下表逐项列出简化边界与工程差距：

| 维度 | 本仓 2D `SE(2)` 纯 CPU 教学沙盒 | 原论文 3D `SE(3)` ReKep |
| :--- | :--- | :--- |
| **空间自由度** | 平面 `SE(2)`（`x, y, theta`，3 自由度） | 三维 `SE(3)`（平移 + 旋转，6 自由度） |
| **关键点来源与跟踪** | 手工定义的 5 个二维教学关键点（无图像输入、无遮挡） | RGB-D + 分割 + DINOv2 特征提议 + 在线三维关键点跟踪 |
| **约束生成方式** | 硬编码 Python 构造器（零 LLM/VLM 调用） | VLM（如 GPT-4o）根据关键点标记图自动分解阶段并生成 Python 代价函数 |
| **求解器组合** | 纯标准库阻尼 LM + 中心有限差分 + 确定性多起点/左右正弦绕行初值 | 采样全局探索（Dual Annealing）+ 梯度局部精化（SLSQP） |
| **轨迹参数化** | 10 段折线内部节点 + 段中点防隧穿校验 | 连续样条控制点路径插值（含三维碰撞代价与 IK/自碰撞约束） |
| **仿真与硬件底座** | 无物理引擎，纯几何代数；不接机械臂驱动 | OmniGibson 仿真环境及真实机械臂闭环 |
| **安全隔离与回溯** | AST 审计零依赖零 `exec`、四态拒收伪解、迟滞与熔断监控 | 运行期须外接 OS 级隔离沙箱、帧龄门禁与独立评审器（见第 6 章 §8） |
| **基准数据口径** | 仅报告本仓 11 项单测与 5 组几何场景实测值 | 本仓**未复现**且**不转引**任何论文成功率或延迟数据 |

## 5. 一键复现与 JSONL 导出 \{#reproduce}

```bash
cd codes/practices/robot-arm/rekep-constraint-sandbox

# 1. 运行全部 11 项确定性单元测试（含 AST 零依赖与禁 exec/eval 审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 组实验场景
python3 run_sandbox.py --experiment all

# 3. 导出指定场景结构化 JSON
python3 run_sandbox.py --experiment detour --json
python3 run_sandbox.py --experiment conflict-contradiction --json

# 4. 导出全部路径节点、优化迭代与回溯监控 JSONL 日志
python3 run_sandbox.py --experiment all --trace-out outputs/rekep_trace.jsonl
```

## 6. 关联阅读与下一步 \{#references}

- [6. 约束式与代码化具身规划：Code as Policies、MOKA 与 ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies)（§5.2 刚体附着、§5.3 阶段回溯与 §8 安全围栏）
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（帧龄门禁、幂等账本、`UNKNOWN_STATE` 隔离与独立评审器）
- [双臂协同阻抗控制与内力分配仿真沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox)（同款纯标准库控制与力学沙盒）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
