---
title: "纯 CPU 滚动时域 MPC / MPPI 避障轨迹跟踪仿真沙盒"
sidebar_label: "MPC / MPPI 避障沙盒"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "纯 Python 3 标准库 2D 差速/独轮车底盘滚动时域轨迹规划与避障沙盒：RK2 离散积分、速度与加速度硬约束投影、动态圆形障碍预测、MPPI 软最小化与精英保底 CEM 采样控制器、双峰平均回退、无可行通道安全停机及 H/λ/障碍速度三组消融。"
---

# 纯 CPU 滚动时域 MPC / MPPI 避障轨迹跟踪仿真沙盒

在上一章 [建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder) 中，我们拆解了 `nav2_mppi_controller::MPPIController` 的 [Boltzmann 软最小化更新](/docs/practices/mobile-manipulation/navigation-basics/placeholder#planner-controller-selection) 以及速度平滑链与碰撞监控器。但如果不亲手跑一遍闭环滚动优化，很容易忽视四个决定避障成败的底层细节：

1. **为什么不能只在规划完成后再对输出速度做限幅？** 若前向滚演忽略加速度斜坡，采样器会高估瞬时转向与制动能力，真机执行时就会在拐角发生过冲或擦墙；
2. **预测时域 $H$ 太短究竟会导致什么失效？** 面对凹形障碍物时，短视贪心策略只会盯着当前欧氏距离最短的方向钻进口袋，无法在单个规划窗内看见绕行翼尖的收益；
3. **温度系数 $\lambda$ 如何量化控制“激进抖动 vs 平滑迟钝”的权衡？** 仅靠肉眼看曲线不够直观，结合有效样本数（ESS）与角速度总变差才能定位合理工作区间；
4. **当障碍物彻底封死所有通道时，采样控制器该输出什么？** 如果继续把撞墙轨迹混入加权均值或输出最后一次脏指令，就会导致无保护碰撞；此时必须触发 **fail-closed** 安全制动停机，并核查双峰平均（左绕 + 右绕）是否切中障碍中心。

为此，本实战在 [`codes/practices/mobile-manipulation/mpc-nav-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/mpc-nav-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / ROS 2 / Nav2）的 2D 独轮车/差速底盘滚动时域规划与避障沙盒，配套 4 组确定性场景、3 种控制器（MPPI / CEM / 短视贪心基线）、3 组参数消融与 14 项确定性 `unittest` 单测。

:::note[教学简化与验证边界声明]
本沙盒为**纯 CPU 2D 运动学教学与回归验证原型**，采用刚体圆盘包络、静态/匀速直线预测圆形障碍物与简化代价权重。它**不能替代** `nav2_mppi_controller::MPPIController`、Pinocchio / Crocoddyl 全身动力学求解、真实传感器噪声与延迟标定、轮胎打滑/完整多刚体接触动力学仿真、认证安全 PLC 或独立硬件急停 / STO 回路。

正文所有单测输出、场景指标与消融数值均摘自本仓库在 **Python 3.14.5**（纯 CPU）上的真实运行结果，不包含任何未复现的性能毫秒数、真机实验或外部公开基准数据。
:::

---

## 1. 沙盒模块架构与闭环数据流 \{#architecture}

沙盒沿用仓内 `vln-topo-sandbox` 的扁平零依赖约定（`tests/` 下不放置 `__init__.py`，直接通过 `SANDBOX_DIR` 注入路径支持沙盒目录内运行 `unittest discover -s tests -v`）：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>4 场景 × 3 控制器 + H/λ/障碍速度消融<br/>确定性 JSON / JSONL CLI"]
    SC["scenarios.py<br/>静态/动态圆形障碍预测<br/>ReferencePath 弧长投影 + 4 组确定性场景"]
    CTRL["controllers.py<br/>MPPI / CEM / Greedy<br/>双峰回退 + fail-closed 安全停机 + 闭环评估"]
    KIN["kinematics.py<br/>2D 独轮车 RK2 中点积分<br/>速度/加速度硬约束投影与安全制动"]
    TEST["tests/test_mpc_nav_sandbox.py<br/>14 项零依赖单测 + AST 安全审计"]

    CLI --> SC
    CLI --> CTRL
    CTRL -->|"前瞻参考轨迹与动态障碍预测"| SC
    CTRL -->|"严格受限离散前向滚演"| KIN
    TEST -.->|"AST 审计与全量回归"| CLI
    TEST -.->|"不变量校验"| KIN
    TEST -.->|"行为与消融断言"| CTRL
```

| 文件 | 核心职责 | 关键导出接口 |
| :--- | :--- | :--- |
| `kinematics.py` | 2D 独轮车/差速离散 RK2 积分、航向角归一化、速度盒与加速度斜坡硬约束投影、差速轮速换算与轨迹不变量校验 | `State2D`、`Control2D`、`ChassisLimits`、`project_control`、`safe_decelerate_control`、`step_unicycle`、`check_limits_invariant` |
| `scenarios.py` | 匀速直线圆形障碍预测、分段线性参考路径弧长投影与前瞻采样、`nominal_track` / `dynamic_obstacle` / `short_horizon_trap` / `dead_end_stop` 四场景 | `Obstacle2D`、`Waypoint2D`、`ReferencePath`、`ScenarioSpec`、`get_scenario`、`EXPERIMENT_NAMES` |
| `controllers.py` | 固定随机种子 MPPI（AR(1) 相关噪声 + 闭环比例绕行种子 + 可行集 softmax）、精英保底 CEM、短视贪心基线与闭环仿真器 | `CostWeights`、`evaluate_rollout`、`MPPIController`、`CEMController`、`GreedyShortHorizonController`、`run_episode` |
| `run_sandbox.py` | 确定性 CLI 与三组参数消融汇总（无非确定性墙钟时间戳，保障 JSON / JSONL 跨运行比特级一致） | `run_benchmark`、`main` |
| `tests/test_mpc_nav_sandbox.py` | AST 零第三方依赖与无危险调用审计、滚演等价性、全闭环硬约束不变量、绕行/停机/消融与 CLI 导出验证 | `TestPureStdlibAndSecurity`、`TestKinematicsAndLimits`、`TestScenariosAndControllers`、`TestDeterminismAndCLI` |

---

## 2. 数学模型与控制更新机制 \{#math-model}

### 2.1 2D 独轮车中点离散积分与硬约束投影 \{#kinematics-constraints}

设规划状态为 $\mathbf{x}_k = [x_k, y_k, \theta_k, v_k, \omega_k]^\top$，其中 $(x_k, y_k)$ 为世界系位置，$\theta_k \in (-\pi, \pi]$ 为归一化航向角，$(v_k, \omega_k)$ 为上一拍实际执行的本体线速度与角速度。给定原始候选指令 $\tilde{\mathbf{u}}_k = [\tilde{v}_k, \tilde{\omega}_k]^\top$、上一拍已执行指令 $\mathbf{u}_{k-1}$ 与离散周期 $\Delta t > 0$，**硬约束投影**同时施加线/角速度盒约束与加速度斜坡约束：

$$
\begin{equation}\label{eq:mpcsb-constraints}
\begin{aligned}
v_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{v}_k,\, v_{\min},\, v_{\max}),\; v_{k-1} - a_{\mathrm{lin},\max}\Delta t,\; v_{k-1} + a_{\mathrm{lin},\max}\Delta t\Bigr), \\
\omega_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{\omega}_k,\, -\omega_{\max},\, \omega_{\max}),\; \omega_{k-1} - a_{\mathrm{ang},\max}\Delta t,\; \omega_{k-1} + a_{\mathrm{ang},\max}\Delta t\Bigr).
\end{aligned}
\end{equation}
$$

将式 $\eqref{eq:mpcsb-constraints}$ 得到的合法控制输入 $(v_k, \omega_k)$ 代入 **RK2 中点积分**（较显式欧拉更能保持转弯圆弧精度）：

$$
\begin{equation}\label{eq:mpcsb-unicycle-rk2}
\begin{aligned}
\theta_{\mathrm{mid}} &= \theta_k + \frac{1}{2}\omega_k \Delta t, \\
x_{k+1} &= x_k + v_k \cos(\theta_{\mathrm{mid}})\,\Delta t, \\
y_{k+1} &= y_k + v_k \sin(\theta_{\mathrm{mid}})\,\Delta t, \\
\theta_{k+1} &= \operatorname{wrap}_{(-\pi,\pi]}\bigl(\theta_k + \omega_k \Delta t\bigr).
\end{aligned}
\end{equation}
$$

因为**每一条采样滚演**在代入式 $\eqref{eq:mpcsb-unicycle-rk2}$ 积分前都先通过式 $\eqref{eq:mpcsb-constraints}$ 投影，控制器内部看到的未来状态与闭环执行器真实响应严格一致，从源头杜绝“优化器幻想超限转向”。若触发安全停机，制动函数 `safe_decelerate_control` 只是将 $\tilde{\mathbf{u}}_k = (0, 0)$ 送入同一投影器，从而沿最大允许减速度平滑刹停至零速。

对于轴距为 $L$ 的差速底盘，左右轮线速度可通过 `compute_wheel_speeds` 换算为 $v_{\mathrm{left}} = v - \tfrac{1}{2}\omega L$、$v_{\mathrm{right}} = v + \tfrac{1}{2}\omega L$。

### 2.2 动态障碍预测与滚演代价泛函 \{#cost-function}

第 $i$ 个圆形障碍物在未来时刻 $t_k = t_0 + k\Delta t$ 的中心由常速直线模型预测为 $(x_{o,i}(t_k), y_{o,i}(t_k)) = (x_{o,i,0} + v_{x,i} t_k,\, y_{o,i,0} + v_{y,i} t_k)$。机器人圆盘（半径 $r_{\mathrm{robot}}$）到障碍物的**有符号净距**定义为：

$$
\begin{equation}\label{eq:mpcsb-obs-clearance}
c_{k,i} = \sqrt{\bigl(x_k - x_{o,i}(t_k)\bigr)^2 + \bigl(y_k - y_{o,i}(t_k)\bigr)^2} - \bigl(r_{o,i} + r_{\mathrm{robot}}\bigr),
\qquad
c_k = \min_i c_{k,i}.
\end{equation}
$$

$c_k \le 0$ 表示发生碰撞（该候选轨迹标记为不可行）；$0 < c_k < d_{\mathrm{safe}}$ 时施加与 [Nav2 指数膨胀代价](/docs/practices/mobile-manipulation/navigation-basics/placeholder#inflation-math) 同源的指数软排斥项。对长度为 $H$ 的候选控制序列，累计代价为：

$$
\begin{equation}\label{eq:mpcsb-rollout-cost}
\begin{aligned}
S\!\left(\mathbf{u}_{0:H-1}\right) &= \sum_{k=1}^{H} \Bigl[
w_{\mathrm{pos}}\,\|\mathbf{p}_k - \mathbf{p}_k^*\|_2^2
+ w_{\theta}\,\Delta\theta_k^2
+ w_{\mathrm{goal}}\,\|\mathbf{p}_k - \mathbf{p}_g\|_2
+ \ell_{\mathrm{obs}}(c_k) \\
&\qquad + w_v(v_k - v_{\mathrm{ref}})^2
+ w_\omega\omega_k^2
+ w_{\Delta v}(v_k - v_{k-1})^2
+ w_{\Delta\omega}(\omega_k - \omega_{k-1})^2
+ w_{\mathrm{rev}}\,\min(v_k, 0)^2
\Bigr] \\
&\quad + w_{T,\mathrm{pos}}\,\|\mathbf{p}_H - \mathbf{p}_H^*\|_2^2
+ w_{T,\mathrm{goal}}\,\|\mathbf{p}_H - \mathbf{p}_g\|_2.
\end{aligned}
\end{equation}
$$

其中式 $\eqref{eq:mpcsb-rollout-cost}$ 的障碍项 $\ell_{\mathrm{obs}}(c_k)$ 在式 $\eqref{eq:mpcsb-obs-clearance}$ 给出 $c_k \le 0$ 时取 $w_{\mathrm{coll}}(1 + |c_k|)$（$w_{\mathrm{coll}} = 10^4$），在 $0 < c_k < d_{\mathrm{safe}}$ 时取 $w_{\mathrm{obs}}\exp(-\alpha_{\mathrm{obs}} c_k)$，否则为 $0$。

| 符号 | 含义 | 默认示例取值 |
| :--- | :--- | :--- |
| $H$ | 滚动预测时域步数（总预测时长 $H\Delta t$） | 场景默认 `18` / `20` / `28`（`greedy` 硬上限 `4`） |
| $\Delta t$ | 离散仿真与控制周期 | `0.1 s` |
| $r_{\mathrm{robot}}$ | 机器人等效圆盘半径 | `0.25 m` |
| $w_{\mathrm{pos}}, w_{T,\mathrm{pos}}$ | 过程与终端参考路径位置跟踪权重 | `0.22`、`0.8` |
| $w_{\mathrm{goal}}, w_{T,\mathrm{goal}}$ | 过程与终端目标欧氏牵引权重 | `1.2`、`42.0` |
| $w_{\theta}$ | 航向误差权重 | `0.06` |
| $w_{\mathrm{obs}}, \alpha_{\mathrm{obs}}, w_{\mathrm{coll}}$ | 膨胀软斥力幅值、衰减系数与硬碰撞罚项 | `12.0`、`6.0`、`1.0e4` |
| $w_v, w_\omega, w_{\Delta v}, w_{\Delta\omega}, w_{\mathrm{rev}}$ | 速度跟踪、角速度能量、控制差分平滑与倒车惩罚 | `0.85`、`0.10`、`1.1`、`0.50`、`1.8` |

### 2.3 AR(1) 相关噪声、MPPI 可行集软最小化与精英保底 CEM \{#sampling-controllers}

在离散纯白噪声扰动下，相邻时间步的角速度会正负抵消，导致长时域轨迹只能围着标称线小幅抖动，很难扫出绕过宽障碍物的大弧线。因此 MPPI 与 CEM 均采用 **AR(1) 时间相关高斯扰动**（默认相关系数 $\rho = 0.65$）：

$$
\begin{equation}\label{eq:mpcsb-ar1-noise}
\boldsymbol{\epsilon}_k = \rho\,\boldsymbol{\epsilon}_{k-1} + \sqrt{1 - \rho^2}\,\operatorname{diag}(\sigma_v, \sigma_\omega)\,\mathbf{z}_k,
\qquad
\mathbf{z}_k \sim \mathcal{N}(\mathbf{0}, \mathbf{I}_2).
\end{equation}
$$

此外（式 $\eqref{eq:mpcsb-ar1-noise}$ 仅产生局部连续扰动），为保证在对称凹形口袋内能公平评估左右绕行模态而不依赖任意航向碰运气，首轮候选池中会同时注入若干**闭环比例航向绕行种子**（向目标方向偏转 $\pm 90^\circ$ 侧移绕行、微幅倒车避让后侧移、中弧线绕障及原地制动序列）。

在 **MPPI** 中，先剔除所有发生碰撞的轨迹（令可行候选集合为 $\mathcal{F}$），仅在 $\mathcal{F}$ 上计算 Boltzmann / softmax 权重与**有效样本数**（Effective Sample Size，ESS）：

$$
\begin{equation}\label{eq:mpcsb-mppi-weights}
w_j = \frac{\exp\!\left(-\frac{S_j - S_{\min}}{\lambda}\right)}{\sum_{m \in \mathcal{F}} \exp\!\left(-\frac{S_m - S_{\min}}{\lambda}\right)},
\qquad
\mathbf{u}_k^{\mathrm{blend}} = \sum_{j \in \mathcal{F}} w_j\,\mathbf{u}_k^{(j)},
\qquad
\mathrm{ESS} = \frac{1}{\sum_{j \in \mathcal{F}} w_j^2}.
\end{equation}
$$

式 $\eqref{eq:mpcsb-mppi-weights}$ 中的 $\mathrm{ESS} \in [1, |\mathcal{F}|]$ 直接刻画了加权平均的集中度：$\lambda$ 越低，$\mathrm{ESS} \to 1$（近乎胜者通吃）；$\lambda$ 越高，$\mathrm{ESS} \to |\mathcal{F}|$（均匀平均）。

:::warning[经典 MPPI 双峰平均碰撞陷阱与回退]
即便每条可行样本都安全避开了障碍，如果左侧绕行与右侧绕行得分相近，凸组合 $\mathbf{u}^{\mathrm{blend}}$ 仍可能**直直穿过障碍中心**。因此 `MPPIController` 在输出前会重新对 $\mathbf{u}^{\mathrm{blend}}$ 执行一次滚演校验：一旦发现混合均值落入碰撞区（或明显劣于最优可行样本），立刻回退至最低代价可行样本并记录 `bimodal_fallback = True`（后文 `short_horizon_trap` 实测就真实触发了 `1` 次该保护）。
:::

在 **CEM** 中，算法从 warm-start 均值序列出发执行 $I = 3$ 轮迭代采样，每轮选取前 $M$ 条（默认约 20%）最低代价精英序列集合 $\mathcal{E}$，按动量系数 $\alpha_{\mathrm{cem}} = 0.7$ 更新高斯分布：

$$
\begin{equation}\label{eq:mpcsb-cem-update}
\boldsymbol{\mu}_k \leftarrow \alpha_{\mathrm{cem}}\,\frac{1}{|\mathcal{E}|}\sum_{e \in \mathcal{E}} \mathbf{u}_k^{(e)} + (1 - \alpha_{\mathrm{cem}})\,\boldsymbol{\mu}_k,
\qquad
\boldsymbol{\sigma}_k \leftarrow \operatorname{clip}\!\left(\operatorname{std}_{e \in \mathcal{E}}\bigl(\mathbf{u}_k^{(e)}\bigr),\; \boldsymbol{\sigma}_{\min},\; \boldsymbol{\sigma}_{\max}\right).
\end{equation}
$$

由于经典单峰高斯精英均值同样可能把左右双峰折中进 U 形口袋，本实现在式 $\eqref{eq:mpcsb-cem-update}$ 更新后采用**精英保底**策略：若更新后的 $\boldsymbol{\mu}$ 发生碰撞或代价高于全局最优可行精英，则直接回退执行该最优可行精英。

### 2.4 `fail-closed` 安全停机状态机 \{#fail-closed}

```mermaid
flowchart TD
    OBS["读取状态 x_t 与障碍预测"] --> VAL{"状态与时间是否有限<br/>(非 NaN / Inf)?"}
    VAL -->|"否"| FC_IN["FAIL_CLOSED_INVALID_INPUT<br/>立即输出 (0, 0)"]
    VAL -->|"是"| ROLL["受限采样滚演 + 代价与碰撞评估"]
    ROLL --> FEAS{"可行轨迹数 |F| > 0?"}
    FEAS -->|"否（通道瞬时封死）"| FC_STOP["SAFE_STOP_NO_CORRIDOR<br/>按加速度包络平滑制动"]
    FEAS -->|"是"| BLEND["MPPI/CEM 融合与重滚演校验<br/>（碰撞则触发 bimodal_fallback）"]
    BLEND --> PROG{"长期无进展且低速?"}
    PROG -->|"是（不可达场景）"| FC_STOP2["SAFE_STOP_NO_CORRIDOR<br/>平滑刹停至 (0.0, 0.0)"]
    PROG -->|"是（可达场景陷局部极小）"| STALL["STALLED_LOCAL_MIN<br/>平滑刹停并标记失败"]
    PROG -->|"否"| EXEC["执行 u_0 并推进 RK2 状态"]
```

---

## 3. 四组确定性场景与对照控制器 \{#scenarios}

| 场景名 | 可达性 | 障碍与几何特征 | 核心检验能力 |
| :--- | :---: | :--- | :--- |
| `nominal_track` | 可达 | 折线平滑换道（`(0,0) → (2.5,0) → (5.0,1.0) → (7.8,1.0)`）+ 2 根错位静态立柱 | 基线跟踪精度（`mean_cte`）、平滑度与速度/加速度硬约束不变量 |
| `dynamic_obstacle` | 可达 | 直走廊 + 1 个匀速横穿动态障碍（`x0=4.0, y0=-1.92, vy=0.32 m/s, r=0.42 m`）+ 上下护栏 | 前瞻时间对齐预测避让、与短视基线的安全净距对比 |
| `short_horizon_trap` | 可达 | 正前方 `x=3.15` 处的凹形 U 状屏障（`y ∈ [-0.66, +0.66]`），翼尖向来车方向略弯 | 复现短视基线 / 短 `H` 陷入局部极小 vs 长时域 MPPI / CEM 绕行逃逸 |
| `dead_end_stop` | 不可达 | 起始位置四周被重叠圆障碍完全合围的封闭死胡同（无宽度大于 $2r_{\mathrm{robot}}$ 的缺口） | 无可行通道 **`fail-closed`** 安全停机、零碰撞与最终完全静止（`0.0, 0.0`） |

三种控制器分别为：**`mppi`**（`batch_size = 84`、默认 `λ = 1.2`）、**`cem`**（`batch_size = 64`、`iterations = 3`、`elite_frac = 0.2`、`alpha = 0.7`）以及 **`greedy`**（固定短视域上限 `H <= 4`、4×7 恒速扇形离散网格）。

---

## 4. 实测验证结果：纯 CPU · Python 3.14.5 \{#experiments}

以下命令均在 `codes/practices/mobile-manipulation/mpc-nav-sandbox/` 下真实执行，零外部依赖。

### 4.1 确定性单元测试 \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的真实输出：

```text
test_bitwise_determinism_and_cli_json_jsonl_export (test_mpc_nav_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_json_jsonl_export) ... ok
test_angle_wrap_and_input_validation (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_angle_wrap_and_input_validation) ... ok
test_closed_loop_limits_invariant_across_all_scenarios (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_closed_loop_limits_invariant_across_all_scenarios) ... ok
test_fast_rollout_matches_reference_unicycle_rollout (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_fast_rollout_matches_reference_unicycle_rollout) ... ok
test_velocity_and_acceleration_projection_and_wheel_speeds (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_velocity_and_acceleration_projection_and_wheel_speeds) ... ok
test_zero_third_party_dependencies_and_no_dangerous_calls (test_mpc_nav_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dangerous_calls) ... ok
test_dead_end_stop_fail_closed_zero_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dead_end_stop_fail_closed_zero_collision) ... ok
test_dynamic_obstacle_avoidance_clearance (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dynamic_obstacle_avoidance_clearance) ... ok
test_horizon_ablation_phase_transition (test_mpc_nav_sandbox.TestScenariosAndControllers.test_horizon_ablation_phase_transition) ... ok
test_instant_fail_closed_on_zero_corridor_and_nan_state (test_mpc_nav_sandbox.TestScenariosAndControllers.test_instant_fail_closed_on_zero_corridor_and_nan_state) ... ok
test_nominal_track_reaches_goal_without_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_nominal_track_reaches_goal_without_collision) ... ok
test_obstacle_speed_ablation_effect (test_mpc_nav_sandbox.TestScenariosAndControllers.test_obstacle_speed_ablation_effect) ... ok
test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes (test_mpc_nav_sandbox.TestScenariosAndControllers.test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes) ... ok
test_temperature_ablation_ess_monotonicity (test_mpc_nav_sandbox.TestScenariosAndControllers.test_temperature_ablation_ess_monotonicity) ... ok

----------------------------------------------------------------------
Ran 14 tests in 23.206s

OK
```

### 4.2 全矩阵实验与三组参数消融 \{#ablation-results}

直接摘自 `python3 run_sandbox.py --experiment all` 的实测输出：

```text
=== Episode Matrix ===
scenario           | ctrl   | H  | goal  | coll  | safe_stop | stop_reason           | steps | path_m | min_clr_m | mean_cte | lim_ok | bimod
-------------------+--------+----+-------+-------+-----------+-----------------------+-------+--------+-----------+----------+--------+------
nominal_track      | mppi   | 18 | True  | False | False     | GOAL_REACHED          | 101   | 7.5844 | 0.5002    | 0.1038   | True   | 0    
nominal_track      | cem    | 18 | True  | False | False     | GOAL_REACHED          | 99    | 7.5608 | 0.4369    | 0.1392   | True   | 0    
nominal_track      | greedy | 4  | True  | False | False     | GOAL_REACHED          | 119   | 7.59   | 0.5138    | 0.1541   | True   | 0    
dynamic_obstacle   | mppi   | 20 | True  | False | False     | GOAL_REACHED          | 110   | 8.2008 | 0.4264    | 0.4414   | True   | 0    
dynamic_obstacle   | cem    | 20 | True  | False | False     | GOAL_REACHED          | 109   | 8.2164 | 0.436     | 0.4112   | True   | 0    
dynamic_obstacle   | greedy | 4  | True  | False | False     | GOAL_REACHED          | 145   | 7.8523 | 0.2111    | 0.1614   | True   | 0    
short_horizon_trap | mppi   | 28 | True  | False | False     | GOAL_REACHED          | 97    | 7.6473 | 0.3246    | 0.6303   | True   | 1    
short_horizon_trap | cem    | 28 | True  | False | False     | GOAL_REACHED          | 99    | 7.8058 | 0.3109    | 0.6027   | True   | 0    
short_horizon_trap | greedy | 4  | False | False | False     | STALLED_LOCAL_MIN     | 75    | 2.2086 | 0.3514    | 0.0      | True   | 0    
dead_end_stop      | mppi   | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 52    | 0.9554 | 0.3907    | 0.0619   | True   | 0    
dead_end_stop      | cem    | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 49    | 0.973  | 0.3793    | 0.0548   | True   | 0    
dead_end_stop      | greedy | 4  | False | False | True      | SAFE_STOP_NO_CORRIDOR | 38    | 0.897  | 0.403     | 0.0      | True   | 0    

=== Ablation: horizon_sweep_short_horizon_trap ===
H  | goal  | coll  | stop_reason       | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
---+-------+-------+-------------------+-------+--------+-----------+----------+----------+---------
4  | False | False | STALLED_LOCAL_MIN | 72    | 2.4274 | 0.188     | 0.0144   | 52.062   | 0.0396  
8  | False | False | STALLED_LOCAL_MIN | 71    | 2.3686 | 0.324     | 0.0154   | 21.559   | 0.0592  
14 | False | False | STALLED_LOCAL_MIN | 77    | 2.3592 | 0.3285    | 0.0694   | 9.567    | 0.0831  
22 | False | False | STALLED_LOCAL_MIN | 73    | 2.306  | 0.3273    | 0.0264   | 2.92     | 0.1048  
28 | True  | False | GOAL_REACHED      | 97    | 7.6473 | 0.3246    | 0.6303   | 1.673    | 0.1759  

=== Ablation: temperature_sweep_nominal_track ===
lambda | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
-------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.15   | True | False | GOAL_REACHED | 100   | 7.5704 | 0.5795    | 0.1337   | 1.086    | 0.1385  
0.6    | True | False | GOAL_REACHED | 100   | 7.5757 | 0.5124    | 0.125    | 1.531    | 0.1075  
1.5    | True | False | GOAL_REACHED | 102   | 7.596  | 0.5124    | 0.1024   | 4.897    | 0.0963  
5.0    | True | False | GOAL_REACHED | 106   | 7.547  | 0.5414    | 0.1041   | 24.31    | 0.0449  
20.0   | True | False | GOAL_REACHED | 104   | 7.683  | 0.5338    | 0.0832   | 66.599   | 0.1976  

=== Ablation: obstacle_speed_sweep_dynamic_obstacle ===
obs_v | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.0   | True | False | GOAL_REACHED | 103   | 7.7109 | 1.2142    | 0.0572   | 2.759    | 0.102   
0.25  | True | False | GOAL_REACHED | 106   | 7.9053 | 0.4367    | 0.2367   | 2.389    | 0.1146  
0.32  | True | False | GOAL_REACHED | 110   | 8.2008 | 0.4264    | 0.4414   | 2.405    | 0.1099  
0.45  | True | False | GOAL_REACHED | 107   | 7.8922 | 0.437     | 0.287    | 2.61     | 0.1111  
```

关键定量结论：

- **全量硬约束不变量**：12 组主矩阵实验的 `lim_ok` 全部为 `True`、碰撞数均为 `0`；`dead_end_stop` 下三种控制器均以 `SAFE_STOP_NO_CORRIDOR` 安全停机（最小净距 `>= 0.3793 m`，MPPI 终末实测速度 `final_speed_v = 0.0`、`final_speed_omega = 0.0`）。
- **动态障碍前瞻收益**：在 `dynamic_obstacle` 中，MPPI / CEM 分别在 `110` / `109` 步抵达终点并保持 `0.4264 m` / `0.4360 m` 净距；`greedy` 因缺乏时间展开预测而被逼近至 `0.2111 m`（净距腰斩）且多耗 `35–36` 步。
- **时域长度 $H$ 相变效应**：`short_horizon_trap` 中，`greedy`（`H = 4`）与 MPPI 的 `H ∈ {4, 8, 14, 22}` 均困在凹形屏障前触发 `STALLED_LOCAL_MIN`；直到 **`H = 28`**（预测 `2.8 s` 足够越过翼尖看到终点欧氏距离下降）才发生相变绕出（`GOAL_REACHED`，`97` 步），并在途中真实捕获并安全化解 `1` 次双峰平均碰撞回退（`bimod = 1`，见 `run_sandbox.py --experiment short_horizon_trap --controller mppi --no-ablations --json` 实测 `final_goal_dist_m = 0.3978`、`max_lin_accel = 1.5`、`max_ang_accel = 3.6`）。
- **温度系数 $\lambda$ 的 ESS 与平滑 U 形权衡**：在 `nominal_track` 上，随着 $\lambda$ 从 `0.15` 升至 `20.0`，`mean_ess` 严格单调递增（`1.086 → 1.531 → 4.897 → 24.31 → 66.599`）；角速度总变差 `tv_omega` 先从激进的 `0.1385` 降至甜点 `0.0449`（`λ = 5.0`），在过度平滑的 `λ = 20.0` 时又因响应滞后引发晚修正而反弹至 `0.1976`。
- **动态障碍横穿速度消融**：`obs_v = 0.0`（障碍停在车道外）时 `min_clr_m = 1.2142 m`、`mean_cte = 0.0572 m`；当 `obs_v = 0.32 m/s` 与机器人抵达 `x = 4.0` 的时刻精确交汇时，绕行幅度达到峰值（`path_m = 8.2008 m`、`mean_cte = 0.4414 m`、`min_clr_m = 0.4264 m`）；速度进一步提高至 `0.45 m/s` 时障碍提前穿过交汇点，绕行幅度和路径长度相应回落。

---

## 5. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/mpc-nav-sandbox

# 1. 运行全部 14 项确定性单元测试（含 AST 安全与零第三方依赖审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 组场景 × 3 种控制器及 H / λ / 障碍速度三组消融
python3 run_sandbox.py --experiment all

# 3. 导出单个场景的确定性 JSON 与逐拍 JSONL 轨迹
python3 run_sandbox.py --experiment short_horizon_trap --controller mppi \
  --seed 42 --horizon 28 --temperature 1.2 --no-ablations --json \
  --trace-out outputs/trap_mppi.jsonl

# 4. 单独覆写动态障碍横穿速度并观察净距变化
python3 run_sandbox.py --experiment dynamic_obstacle --controller mppi \
  --obstacle-speed 0.32
```

---

## 6. 双向互链与延伸阅读 \{#references}

- **Nav2 工程部署主章**：[建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder)（对照 `Costmap 2D` 指数膨胀数学与 `nav2_mppi_controller::MPPIController` 的 YAML 调参骨架）
- **控制理论主线**：[5. MPC](/docs/foundations/controllers/mpc)（滚动时域优化与平滑惩罚） · [9. 最优控制与规划工程栈](/docs/foundations/controllers/optimal-control-and-motion-gen-stack)（对比 Pinocchio / Crocoddyl 多接触 FDDP 与 NVIDIA cuRobo GPU 并行无碰撞运动生成）
- **同域纯 CPU 沙盒**：[语义拓扑图 VLN 规划与防死循环探索沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)（高层离散拓扑规划 + 防死循环守卫，与本沙盒底层连续轨迹跟踪上下衔接）
