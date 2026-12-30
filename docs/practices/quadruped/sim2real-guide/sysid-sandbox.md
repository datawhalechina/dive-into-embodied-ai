---
title: "单关节执行器系统辨识（SysID）与残差校准沙盒"
sidebar_label: "SysID 执行器辨识沙盒"
sidebar_position: 5
displayed_sidebar: practicesQuadrupedSidebar
description: "基于纯 Python 3 标准库的单关节准直驱（QDD）/直流执行器系统辨识（SysID）教学沙盒：转动惯量、粘性阻尼、库仑摩擦与纯离散延迟建模，ZOH 中点对齐、列归一化岭回归与 3×3 Jacobi 条件数诊断、四组真实实验输出及与全身辨识的诚实边界。"
---

# 单关节执行器系统辨识（SysID）与残差校准沙盒

在 [四足 Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder#gap-sources) 与 [Sim2Sim 验证实战指南 §2.5](/docs/practices/quadruped/sim2sim/placeholder#actuator-latency) 中，我们反复强调**执行器动力学偏差**（转子反射惯量、阻尼、库仑摩擦与力矩饱和）与**总线/控制纯滞后**是拉大 Sim2Real Gap 的首要根源。但在直接把机器人搬上测功机或跑全身辩识之前，工程师常常忽略三个足以毁掉整套辨识流程的基础陷阱：

1. **忽略离散零阶保持 (ZOH) 半拍偏移**：直接用未对齐的 `tau_cmd[k - d]` 回归中心差分角加速度 `ddq[k]`，会导致延迟估计系统性落在 `d` 与 `d + 1` 之间，阻尼与惯量双向偏移。
2. **混淆“未限幅指令”与“物理有效转矩”**：只要采集窗口里混入一部分转矩饱和采样，最小二乘就会用虚高的指令力矩解释受限的加速度，把惯量与阻尼严重拉偏。
3. **迷信低训练残差、忽略回归矩阵条件数**：在慢速常值/斜坡欠激励轨迹上，训练残差看似极小，参数却可能偏离真值 60%–95%，甚至把闭环速度跟踪变得更差。

为此，本教程在 [`codes/practices/quadruped/sysid-actuator-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/sysid-actuator-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / MuJoCo / NumPy）的单关节执行器系统辨识教学沙盒，配套 10 项确定性 `unittest` 单测与 4 组标准诊断实验。

:::note[验证边界与参数来源声明]
本沙盒是**纯 CPU 1-DoF 输出轴执行器教学代理**，文中所有默认惯量、阻尼、库仑摩擦、噪声标准差与转矩上限均为**理想化合成示例参数**（非实机测功台架实测数据）。文内全部辨识结果、残差能量、闭环 RMSE 与单测耗时均来自本仓库实际运行 `Python 3.14.5` 的真实输出。该沙盒**不能替代**多刚体动力学辨识、柔性传动/背隙建模、GPU 强化学习训练或实体机器人的台架标定与硬件安全验收。
:::

## 1. 沙盒定位与模块架构 \{#why-sysid}

整体辨识与留出集闭环验证流水线如下：

```mermaid
flowchart LR
    REF["激励轨迹生成器<br/>多频正弦 rich / 慢速斜坡 poor"] --> SIM["1-DoF 真实代理仿真<br/>FIFO 延迟 + 饱和 + RK4(ZOH) + 噪声"]
    SIM --> DIFF["中心差分角加速度<br/>严格剔除边界步 0 与 N-1"]
    DIFF --> ALIGN["ZOH 中点对齐与统一窗<br/>[d_max+1, N-2] + 可选饱和掩码"]
    ALIGN --> NORM["列归一化 + 3x3 Jacobi<br/>尺度无关条件数 kappa"]
    NORM --> RIDGE["部分主元高斯消元<br/>岭回归求解 (J, b, tau_c)"]
    RIDGE --> SWEEP["延迟网格扫描 d in [0, d_max]<br/>保留原始参数物理合法性检查"]
    SWEEP --> EVAL["独立留出集验证<br/>单步残差能量 + 闭环 PD+FF RMSE"]
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `actuator_model.py` | 1-DoF 输出轴真实代理模型、FIFO 离散输入延迟队列（长度 `d_ticks + 1`）、转矩饱和、子步 RK4（ZOH）、确定性 `random.Random` 测量噪声、输入严格校验及激励/留出轨迹生成器 | `ActuatorParams`、`DiscreteDelayQueue`、`rk4_step_zoh`、`simulate_actuator` |
| `sysid.py` | 中心差分角加速度、ZOH 中点力矩对齐、饱和配对掩码过滤、列归一化回归子、纯标准库 `3×3` 对称 Jacobi 特征分解、部分主元高斯消元岭回归、统一窗口延迟扫描与 4 组标准实验 | `jacobi_eigenvalues_3x3`、`solve_linear_3x3`、`fit_ridge_for_delay`、`sweep_delay_and_identify`、`run_experiment` |
| `run_sandbox.py` | CLI 入口，支持 `--experiment {nominal_id,delay_mismatch,friction_saturation,excitation_poor,all}`、`--json` 与 `--trace-out`；人类可读表头由运行时参数动态格式化 | `main`、`result_to_dict`、`format_human_report` |
| `tests/test_sysid_sandbox.py` | 10 项确定性 `unittest`：AST 零第三方依赖与禁动态执行审计、Jacobi 谱与岭回归解析核对、FIFO/饱和顺序、输入拒收、4 组实验诊断与比特级 CLI 确定性校验 | `TestPureStdlibAndSecurity`、`TestNumericalPrimitives`、`TestSysIdExperiments`、`TestDeterminismAndCLI` |

## 2. 单关节执行器代理模型与数学推导 \{#model-and-math}

### 2.1 输出轴动力学、饱和与 FIFO 离散延迟 \{#dynamics-and-delay}

将电机转子反射惯量 $N^2 J_m$ 与连杆惯量合并为等效输出轴转动惯量 $J$（反射惯量机理参见 [执行器、遥操作与总线选型 §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability)），并在零速附近用光滑双曲正切替代不连续的 $\operatorname{sign}(\dot{q})$ 符号函数，得到输出轴 1-DoF 执行器连续动力学如式 $\eqref{eq:sysid-dynamics}$ 所示：

$$
\begin{equation}\label{eq:sysid-dynamics}
J\,\ddot{q} + b\,\dot{q} + \tau_c \tanh\!\left(\frac{\dot{q}}{v_0}\right) = \tau_{\mathrm{eff}}
\end{equation}
$$

控制端第 $k$ 拍算出的力矩指令 $\tau_{\mathrm{cmd}}[k]$ 先经过容量为 $d_{\mathrm{ticks}} + 1$ 的先进先出（FIFO）队列模拟通信/驱动离散延迟，再被执行器硬件电流/转矩上限饱和裁剪，如式 $\eqref{eq:sysid-fifo-sat}$ 所示：

$$
\begin{equation}\label{eq:sysid-fifo-sat}
\tau_{\mathrm{eff}}[k] = \operatorname{clip}\!\bigl(\tau_{\mathrm{cmd}}[k - d_{\mathrm{ticks}}],\; -\tau_{\max},\; \tau_{\max}\bigr),
\qquad d_{\mathrm{ticks}} \in \mathbb{Z}_{\ge 0}
\end{equation}
$$

其中全部符号定义如下：

- $q, \dot{q}, \ddot{q}$：输出轴关节角（`rad`）、角速度（`rad/s`）与角加速度（`rad/s²`）；
- $J > 0$：折算至输出轴的总等效转动惯量（`kg·m²`）；
- $b \ge 0$：粘性阻尼系数（`N·m·s/rad`）；
- $\tau_c \ge 0$、$v_0 > 0$：库仑摩擦幅值（`N·m`）与平滑速度尺度（`rad/s`）；
- $\tau_{\mathrm{cmd}}[k]$、$\tau_{\mathrm{eff}}[k]$、$\tau_{\max} > 0$：原始指令转矩、物理有效输出转矩与饱和上限（`N·m`）；
- $d_{\mathrm{ticks}}$：纯离散输入滞后步数（在控制步长 $\Delta t = 0.005\text{ s}$ 下，`d = 1, 2, 3` 分别对应 `5, 10, 15 ms`）。

仿真积分在每个控制步 $[t_k, t_{k+1}]$ 内保持 $\tau_{\mathrm{eff}}[k]$ 为零阶保持（ZOH）常值，并执行 `substeps = 8` 个四阶龙格-库塔（RK4）子步。`ActuatorParams`、`DiscreteDelayQueue`、`rk4_step_zoh` 与 `simulate_actuator` 均严格拒绝 `bool`、`NaN`、`Inf`、非正 $J$、负阻尼/负摩擦或负延迟。

### 2.2 中心差分与 ZOH 中点对齐 \{#central-diff-zoh}

给定采样角速度序列 $\{\dot{q}[k]\}_{k=0}^{N-1}$，内部步的中心差分角加速度估计如式 $\eqref{eq:sysid-central-diff}$ 所示（严格剔除边界步 $k = 0$ 与 $k = N - 1$）：

$$
\begin{equation}\label{eq:sysid-central-diff}
\hat{\ddot{q}}[k] = \frac{\dot{q}[k+1] - \dot{q}[k-1]}{2\,\Delta t},
\qquad k \in [1,\, N - 2]
\end{equation}
$$

**本沙盒开发过程中实测复现的一个关键数值陷阱**：在 ZOH 仿真或数字驱动器中，$\tau_{\mathrm{eff}}[k]$ 在区间 $[t_k, t_{k+1}]$ 上保持常值，其等效作用中点位于 $t_k + 0.5\Delta t$；而 $\tau_{\mathrm{eff}}[k-1]$ 的中点位于 $t_k - 0.5\Delta t$。如果在回归中直接用单拍指令 $\tau_{\mathrm{cmd}}[k-d]$ 去对齐时刻 $t_k$ 的中心差分 $\hat{\ddot{q}}[k]$，那么候选 $d = d_{\mathrm{true}}$ 与 $d = d_{\mathrm{true}} + 1$ 各自偏离 $0.5\Delta t$！在本沙盒初版试跑中，这直接导致三组充分激励实验均把延迟错判为 $d_{\mathrm{true}} + 1$（例如 `nominal_id` 真值 `d = 2` 时，`d = 2` 残差 `RMSE = 0.03532`，`d = 3` 反而为 `0.03290`，且 `J / b / tau_c` 的均值恰好夹住真值）。

对 $[t_{k-1}, t_k]$ 与 $[t_k, t_{k+1}]$ 两段连续动力学积分后相加并除以 $2\Delta t$，可得到 $O(\Delta t^2)$ 二阶居中的 ZOH 中点对齐方程 $\eqref{eq:sysid-zoh-mid}$：

$$
\begin{equation}\label{eq:sysid-zoh-mid}
J\,\hat{\ddot{q}}[k] + b\,\dot{q}[k] + \tau_c\tanh\!\left(\frac{\dot{q}[k]}{v_0}\right)
\approx \bar{\tau}_{\mathrm{cmd}}[k; d]
\equiv \frac{\tau_{\mathrm{cmd}}[k - d] + \tau_{\mathrm{cmd}}[k - d - 1]}{2}
\end{equation}
$$

对所有候选延迟 $d \in [0, d_{\max}]$ 统一截取**完全相同的对齐索引窗** $k \in [d_{\max} + 1,\, N - 2]$（闭区间），即可保证 $k - d - 1 \ge 0$ 永不越界，并让不同 $d$ 面对同一批样本。当启用 `exclude_saturated=True` 时，只要配对指令 $\tau_{\mathrm{cmd}}[k - d]$ 或 $\tau_{\mathrm{cmd}}[k - d - 1]$ 任一触及 $\tau_{\max} - \epsilon_{\mathrm{sat}}$，即整拍剔除，防止半段饱和污染中点均值。

### 2.3 列归一化岭回归、Jacobi 条件数与延迟网格扫描 \{#ridge-jacobi-sweep}

构造原始回归矩阵 $\Phi \in \mathbb{R}^{M \times 3}$，第 $m$ 行特征为 $\phi_m = [\hat{\ddot{q}}[k_m],\, \dot{q}[k_m],\, \tanh(\dot{q}[k_m]/v_0)]$。由于三列物理量纲相差悬殊（本沙盒典型量级下角加速度达数十 `rad/s²`，而 $\tanh(\cdot)$ 有界于 `[-1, 1]`），若直接对 $\Phi^\top \Phi$ 求条件数，会因**单位尺度差异**误判共线性。

因此 `sysid.py` 先按各列 $L_2$ 范数 $s_j = \lVert \Phi_{:,j} \rVert_2$（$j \in \{0, 1, 2\}$）执行列归一化 $\tilde{\Phi}_{:,j} = \Phi_{:,j} / s_j$，得到对角线恒为 `1` 的对称半正定 Gram 矩阵 $G = \tilde{\Phi}^\top \tilde{\Phi}$，再求解无量纲岭回归正规方程 $\eqref{eq:sysid-ridge}$：

$$
\begin{equation}\label{eq:sysid-ridge}
\bigl(\tilde{\Phi}^\top \tilde{\Phi} + \lambda I_3\bigr)\,\tilde{\boldsymbol{\theta}} = \tilde{\Phi}^\top \mathbf{y},
\qquad \hat{\theta}_j = \frac{\tilde{\theta}_j}{s_j},
\qquad \hat{\boldsymbol{\theta}} = [\hat{J},\, \hat{b},\, \hat{\tau}_c]^\top
\end{equation}
$$

线性系统由带部分主元选择的高斯消元法 `solve_linear_3x3` 求解；同时使用纯标准库 `3×3` 对称 Jacobi 特征分解 `jacobi_eigenvalues_3x3` 计算 $G$ 的特征值 $0 \le \lambda_{\min} \le \lambda_{\mathrm{mid}} \le \lambda_{\max}$，并定义**尺度无关的归一化回归矩阵条件数** $\kappa(\tilde{\Phi})$ 如式 $\eqref{eq:sysid-kappa}$ 所示：

$$
\begin{equation}\label{eq:sysid-kappa}
\kappa(\tilde{\Phi}) = \sqrt{\frac{\lambda_{\max}(G)}{\lambda_{\min}(G)}}
\end{equation}
$$

外层在 $d \in [0, d_{\max}]$ 上网格扫描并取最小均方残差（MSE）者为选中模型，同时**不做任何静默钳位**：若原始岭回归解违反 $J > 0$、$b \ge 0$ 或 $\tau_c \ge 0$，则直接如实输出原始值并将 `raw_physically_valid` 置为 `False`；若 $\kappa(\tilde{\Phi})$ 超过 `kappa_warn_threshold = 30.0`，则发出 `HIGH_CONDITION_NUMBER` 告警并强制 `calibrated = False`。

## 3. 快速运行、CLI 与单元测试 \{#cli-and-tests}

在 `codes/practices/quadruped/sysid-actuator-sandbox/` 目录下执行（无需激活虚拟环境或安装任何第三方包）：

```bash
# 1. 运行全部 10 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 组标准实验（表头由运行时参数动态格式化）
python3 run_sandbox.py --experiment all

# 3. 输出严格有限数值的 JSON 报告（allow_nan=False）
python3 run_sandbox.py --experiment nominal_id --json

# 4. 导出确定性逐拍留出集 JSONL 追踪
python3 run_sandbox.py --experiment all --trace-out outputs/sysid_trace.jsonl
```

JSONL 文件每行对应留出评估窗 `[d_max+1, N_eval-2]` 内的一拍，包含以下有限数值/布尔字段：`experiment`、`tick`、`t`、`q_ref`、`dq_ref`、`q`、`dq`、`tau_cmd`、`tau_eff`、`tau_eff_mid`、`tau_pred_before`、`tau_pred_after`、`residual`（定义为 `tau_eff_mid - tau_pred_after`）以及 `saturated`（标记配对区间 `[k-1, k]` 是否触及转矩限幅）。

**实测单元测试结果**（`Python 3.14.5`，`python3 -m unittest discover -s tests -v`）：

- 运行结果：**`Ran 10 tests in 0.918s` / `OK`**；
- 覆盖断言：AST 静态零第三方依赖审计（仅 `sys.stdlib_module_names` 与本地模块）且严禁 `importlib`、`eval`、`exec`、`compile`、`__import__`；`3×3` Jacobi 解析谱与正交性校验；部分主元高斯消元与列归一化岭回归闭式核对；FIFO 延迟边界与饱和顺序；无效输入（`bool`/`NaN`/`Inf`/非正 $J$/负延迟/全饱和）拒收；4 组实验误差与诊断断言；两次运行 JSON 与 JSONL **字节级完全一致**（使用 `TemporaryDirectory` 隔离临时文件）。

## 4. 四组标准实验真实结果与工程诊断 \{#experiments}

### 4.1 实验预设参数（理想化合成值） \{#experiment-params}

四组实验统一采用 $\Delta t = 0.005\text{ s}$（`200 Hz`）、`substeps = 8`、`N_id = 1000`（`5.0 s`）、`N_eval = 800`（`4.0 s`，独立频率与相位的多频正弦留出集）、`d_max = 6`、$\lambda = 10^{-6}$、$v_0 = 0.08\text{ rad/s}$、`kappa_warn = 30.0`、测量噪声 $\sigma_q = 0.0005\text{ rad}$、$\sigma_{\dot{q}} = 0.004\text{ rad/s}$、$\sigma_\tau = 0.015\text{ N·m}$ 以及粗估 CAD 初值 `(J0=0.018, b0=0.06, tau_c0=0.10, d0=0)`：

| 实验名称 | 激励类型 | 真值 `J` (`kg·m²`) | 真值 `b` (`N·m·s/rad`) | 真值 `tau_c` (`N·m`) | 真值 `d_ticks` (`ms`) | `tau_max` (`N·m`) | 设计意图 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal_id` | 4 频正弦（`scale=1.0`） | `0.032` | `0.18` | `0.35` | `2`（`10.0`） | `8.0` | 验证充分激励无饱和下的参数与延迟精确恢复 |
| `delay_mismatch` | 4 频正弦（`scale=1.0`） | `0.032` | `0.18` | `0.35` | `3`（`15.0`） | `8.0` | 对照朴素固定 `d=0` 拟合与统一窗口延迟扫描 |
| `friction_saturation` | 4 频正弦（`scale=1.35`） | `0.032` | `0.22` | `0.72` | `1`（`5.0`） | `2.2` | 对照未掩码饱和样本与剔除饱和样本的偏差差异 |
| `excitation_poor` | 慢速近常速斜坡（`0.80 rad/s` + `0.002 rad` 微扰） | `0.032` | `0.18` | `0.35` | `1`（`5.0`） | `8.0` | 演示高条件数共线性、假低残差与拒标已标定机制 |

### 4.2 四组实验汇总实测表 \{#experiment-summary}

以下全部数值直接抄录自 `python3 run_sandbox.py --experiment all` 的实际终端输出：

| 实验 | 辨识结果 `(J_hat, b_hat, tc_hat, d_hat)` | 参数相对误差 `(J / b / tau_c)` | `kappa` | `valid_raw` / `calibrated` | 留出集残差能量（前 → 后） | 留出集闭环 `q RMSE`（前 → 后） | 留出集闭环 `dq RMSE`（前 → 后） |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`nominal_id`** | `(0.03203, 0.18210, 0.34521, 2)` | `0.08% / 1.17% / 1.37%` | `3.174` | `True / True` | `212.7033 → 0.3451`（`-99.84%`） | `0.04323 → 0.00255 rad`（`-94.11%`） | `0.49991 → 0.04361 rad/s` |
| **`delay_mismatch`** | `(0.03198, 0.18208, 0.34514, 3)` | `0.05% / 1.16% / 1.39%` | `3.140` | `True / True` | `229.0927 → 0.3674`（`-99.84%`） | `0.04395 → 0.00285 rad`（`-93.53%`） | `0.53281 → 0.04911 rad/s` |
| **`friction_saturation`** | `(0.03210, 0.22510, 0.70854, 1)` | `0.32% / 2.32% / 1.59%` | `3.389` | `True / True` | `461.7735 → 0.5007`（`-99.89%`） | `0.07036 → 0.00205 rad`（`-97.08%`） | `0.64577 → 0.03505 rad/s` |
| **`excitation_poor`** | `(0.01095, 0.00565, 0.49051, 0)` | `65.78% / 96.86% / 40.14%` | **`35.878`** | `True /` **`False`** | `203.5508 → 188.7735`（`-7.26%`） | `0.04297 → 0.03868 rad`（`-9.99%`） | `0.47977 →` **`0.54266 rad/s`** |

注：`nominal_id` 与 `delay_mismatch` 闭环 PD+FF 在前馈中按整数拍提前 `lead = d_hat`；剩余 `0.5 * dt = 2.5 ms` 的半拍 ZOH 相位差解释了辨识后仍存在的小幅速度误差（`0.04361` / `0.04911 rad/s`）。

### 4.3 三类典型失效诊断对照 \{#failure-diagnosis}

1. **延迟错配诊断**（`delay_mismatch`，真值 `d = 3 / 15.0 ms`）：在统一对齐窗口 `[7, 998]`（`992` 拍）上，朴素固定 `d = 0` 假设虽然未触发负值（`valid_raw = True`），但把阻尼严重压低至 `b_hat = 0.05477`（相对误差 `-69.6%`）、库仑摩擦虚高至 `tau_c_hat = 0.45161`（`+29.0%`），拟合 `RMSE = 0.14244`；而扫描选中 `d_hat = 3` 后 `RMSE` 骤降至 **`0.02893`**（下降约 **4.92 倍**）：

| 候选 `d` | 对应延迟 (`ms`) | `J_hat` | `b_hat` | `tc_hat` | 拟合 `RMSE` | `kappa` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0`（朴素假设） | `0.0` | `0.03507` | `0.05477` | `0.45161` | `0.14244` | `3.140` |
| `1` | `5.0` | `0.03430` | `0.09778` | `0.41661` | `0.09671` | `3.140` |
| `2` | `10.0` | `0.03327` | `0.14042` | `0.38082` | `0.05478` | `3.140` |
| **`3`**（扫描最优） | **`15.0`** | **`0.03198`** | **`0.18208`** | **`0.34514`** | **`0.02893`** | `3.140` |
| `4` | `20.0` | `0.03044` | `0.22245` | `0.30981` | `0.05012` | `3.140` |
| `5` | `25.0` | `0.02865` | `0.26123` | `0.27503` | `0.08578` | `3.140` |
| `6` | `30.0` | `0.02665` | `0.29813` | `0.24104` | `0.12088` | `3.140` |

2. **摩擦与转矩饱和掩码对照**（`friction_saturation`，真值 `tau_max = 2.20 N·m`）：辨识轨迹中 **`211/1000` 拍**（`21.1%`）触及饱和，配对 ZOH 掩码剔除了 `221/992` 拍（剩余 `771` 拍）。若**不做饱和掩码**（`unmasked_saturated`），回归器将未限幅的指令尖峰当作真实轴力矩，导致 `J_hat = 0.04161`（**高估 `+30.0%`**）、`b_hat = 0.48996`（**高估 `+122.7%`**）、`tau_c_hat = 0.50894`（**低估 `-29.3%`**）、拟合 `RMSE = 0.64958`；启用非饱和掩码后恢复至 `J_hat = 0.03210`（`0.32%`）、`b_hat = 0.22510`（`2.32%`）、`tau_c_hat = 0.70854`（`1.59%`）、`RMSE = 0.03947`（**降低约 16.46 倍**）。
3. **欠激励共线性陷阱**（`excitation_poor`）：在近常速慢斜坡轨迹上，候选 `d = 0` 的训练内 `RMSE` 仅 **`0.01913`**（甚至**低于** `nominal_id` 完美辨识的 `0.02671`！），且原始解恰好全为正值（`valid_raw = True`）。**单看训练误差和正负号极易被骗过**。然而列归一化 Jacobi 条件数高达 **`kappa = 35.878 > 30.0`**，沙盒立即触发 `HIGH_CONDITION_NUMBER` 告警并拒绝标记 `calibrated = True`。一旦切换到独立留出集，真相暴露无遗：参数误差高达 `65.78% / 96.86% / 40.14%`，延迟错判为 `d_hat = 0`，闭环速度 `dq RMSE` 甚至从 `0.47977` **恶化**到 `0.54266 rad/s`！

## 5. 诚实边界：单关节简化与真实全身辨识的差距 \{#limitations}

本沙盒刻意剥离了所有无关复杂度以突显回归与延迟辨识本身，**真机工程落地时必须正视以下六道鸿沟**：

1. **全身多体惯性耦合**：真实四足/机械臂关节方程为 $M(q)\ddot{q} + C(q,\dot{q})\dot{q} + g(q) + \tau_{\mathrm{fric}}(\dot{q}) = \tau_{\mathrm{eff}}$，惯量矩阵非对角项、科氏力/离心力与重力项随全身位形剧烈耦合，单关节独立辨识无法替代固定基/吊装多关节联合辨识或基于 URDF 最小惯性参数集的回归。
2. **浮动基座与地面接触**：足端着地时会引入未知地面反力（GRF）、接触刚度/阻尼、打滑切换与冲击冲量；因此执行器辨识通常必须在**悬空架空台架**或**隔离测功机**上完成，与接触摩擦标定分离。
3. **谐波柔轮弹性与齿轮背隙**：高减速比谐波减速器存在扭转柔性共振，普通直齿轮/舵机存在死区背隙（Backlash）与正反向非对称啮合效率（参见 [执行器、遥操作与总线选型 §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability)）；单刚体 + 光滑 `tanh` 模型无法捕捉换向空程冲击与二阶谐振峰。
4. **反电动势与母线电压跌落**：高速电动象限下反电动势 $K_e N|\dot{q}|$ 与电池内阻压降共同压瘪可用转矩包络（参见 [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/)），仅靠静态常值 `tau_max` 会高估高速爆发能力。
5. **温度漂移与润滑变化**：电机绕组铜阻随温升增大、磁钢性能衰减、减速器润滑脂粘度随温度下降，会导致连续运行数分钟后 $b$ 与 $\tau_c$ 漂移，往往需要冷机/热机分段标定或在线残差自适应。
6. **教学沙盒与安全验收边界**：纯 CPU 零依赖沙盒验证的是算法逻辑、数值条件数告警与代码契约，**绝不能替代**测功机台架辨识、总线示波/时间戳实测、热负载测温及硬件急停 / STO 安全验收。

## 6. 站内关联与进阶阅读 \{#related}

- **四足部署与跨引擎验证**：[Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)（Gap 对策、延迟拆解、PD 缓升与 L0–L3 急停验收） · [Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder)（§2.5 执行器路径与离散 FIFO 延迟模型）
- **硬件物理与执行器扰动**：[执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)（反射惯量 $N^2 J_m$、反向效率与力矩-转速包络） · [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/)（MuJoCo 中 `0/20/40 ms` 延迟、背隙与压降压测）
- **桌面平台辨识与传感器标定**：[Petoi Quaddle 第 12 章：系统辨识与四级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) · [传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real)
