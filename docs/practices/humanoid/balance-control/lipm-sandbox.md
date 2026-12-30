---
title: "LIPM + Capture Point 抗推平衡仿真沙盒"
sidebar_label: "LIPM 抗推平衡沙盒"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "基于纯 Python 3 标准库的二维 LIPM + Capture Point 抗推平衡仿真沙盒：精确解析 ZOH 与 RK4 对照、三级抗扰控制器（踝 / 有界 CMP 髋 / 多步捕获）、观测延迟 Hopf 失稳边界、静摩擦锥圆盘判据与可复现实验。"
---

import LipmBalancePlayground from '@site/src/components/docs/practices/LipmBalancePlayground';

# LIPM + Capture Point 抗推平衡仿真沙盒

在上一章 [双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point) 中，我们推导了常高线性倒立摆（LIPM）、瞬时捕获点（ICP / DCM）与质心力矩枢轴点（CMP），并对比了仓库内 MicroDuck、Flamingo 与 Unitree G1 的强化学习抗推配方。然而，仅看公式容易忽略四个决定真机成败的工程边界：

1. **非对称足底到底把后向裕度压窄了多少？**（例如 MicroDuck 脚跟仅在踝轴后方 `20 mm`。）
2. **有界角动量 CMP 与有限步幅多步捕获的闭式临界边界究竟是多少，闭环控制器能否贴合它？**
3. **完全相同的观测延迟（例如 `80 ms`），为什么微型双足比全尺寸人形更容易直接振荡摔倒？**
4. **当路面摩擦系数 $\mu$ 下降时，控制器的横向恢复力何时会率先刺穿静摩擦锥圆盘？**

为此，本实战在 [`codes/practices/humanoid/lipm-capture-point-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/humanoid/lipm-capture-point-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / MuJoCo / NumPy）的二维 LIPM + Capture Point 抗推平衡仿真沙盒，配套 12 项确定性 `unittest` 单测与 5 组可复现实验。

:::note[验证边界与参数来源声明]
本沙盒为**纯 CPU 二维常高集中质量点 LIPM 仿真**，仅用于直观验证 ICP/DCM 解耦、踝/髋 CMP/多步捕获边界、观测延迟敏感度与静摩擦锥约束；它**不能替代**多刚体接触动力学仿真（如 MuJoCo / Isaac Lab）、全尺寸关节力矩与电机饱和约束、真机 IMU/编码器标定或强化学习策略评测。

在预设参数中，仅 **`g1_scale.z_c = 0.78 m`**、**`microduck_scale.z_c = 0.115 m`**（引自 [双足动态平衡与抗扰控制 §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)）以及 **`microduck_scale.foot_x_min = -0.020 m`**（引自 `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` 第 858 行关于脚跟位于踝轴后方 `20 mm` 的注释）来自仓内文档与源码；其余名义质量、脚趾长度、足宽、角动量预算、步幅、摆动时长与摩擦系数均为**理想化示例参数（非实机标定值）**。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用仓库内 `rua-mcp-sandbox` 的扁平纯标准库组织约定，沙盒共包含 4 个核心模块与 1 套确定性单测：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>场景矩阵 / 二分扫描 / 延迟 / 能量 / 摩擦锥 CLI"]
    SIM["simulation.py<br/>PushEvent + FIFO 观测延迟队列 + JSONL trace"]
    CTRL["controller.py<br/>踝策略 -> 有界 CMP 髋策略 -> 多步捕获 + 闭式边界"]
    CORE["lipm.py<br/>精确 ZOH / RK4 / DCM / CMP / 有效支点 / 摩擦锥"]
    TEST["tests/test_lipm_sandbox.py<br/>12 项零依赖确定性 unittest"]

    CLI --> SIM
    CLI --> CTRL
    CLI --> CORE
    SIM -->|"延迟观测 LipmState"| CTRL
    CTRL -->|"CoP + L_dot + CMP + 落脚点"| SIM
    SIM -->|"真实物理步进与 GRF 校验"| CORE
    CTRL --> CORE
    TEST -.->|"回归断言"| CLI
    TEST -.->|"回归断言"| SIM
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `lipm.py` | 常高解耦二维 LIPM、ZOH 与 RK4 积分、DCM/CMP、外力有效支点、轨道能量、静摩擦锥圆盘判据及双尺度预设 | `RobotParams`、`LipmState`、`step_zoh`、`step_rk4`、`check_friction_cone`、`orbital_energy` |
| `controller.py` | 三级抗扰恢复控制器（踝 / 有界角动量 CMP / 含摆动时长外推与 `min_step_width` 防自碰的多步捕获）及闭式临界边界 | `compute_control`、`compute_optimal_foot_placement`、`critical_dcm_*`、`critical_impulse_velocity` |
| `simulation.py` | 瞬时速度冲量与有限时长外力脉冲注入、FIFO 延迟队列、跌倒/恢复判定、摩擦锥检测与可选 JSONL 轨迹导出 | `PushEvent`、`SimulationConfig`、`SimulationResult`、`run_simulation` |
| `run_sandbox.py` | 一键复现实验套件（支持 `--experiment {matrix,bisection,delay,energy,friction,all}`、`--json`、`--trace-out`） | `bisection_critical_impulse`、`main` |
| `tests/test_lipm_sandbox.py` | AST 零外部依赖审计、积分一致性、DCM 守恒、能量等效、非对称边界、CMP、多步防自碰、延迟 Hopf 失稳、摩擦锥与二分收敛 | `TestPureStdlib`、`TestLipmDynamics`、`TestControllersAndBounds` |

### 1.1 预设参数与来源核对 \{#presets}

沿用 [上一章 §1.1](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point) 的右手坐标系（$+x$ 向前、$+y$ 向左、$+z$ 竖直向上，$g = 9.81\text{ m/s}^2$）。两组内置预设如下：

| 参数 | `g1_scale` | `microduck_scale` | 来源性质 |
| :--- | :---: | :---: | :--- |
| 质心高度 `z_c` (m) | `0.78` | `0.115` | 仓内引用（[平衡控制 §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)） |
| 固有频率 $\omega_0 = \sqrt{g / z_c}$ (rad/s) | `3.546` | `9.236` | 由 `z_c` 与 `g = 9.81` 计算 |
| 发散时间常数 $1 / \omega_0$ (s) | `0.282` | `0.108` | 由 `z_c` 与 `g = 9.81` 计算 |
| 脚跟边界 `foot_x_min` (m) | `-0.070` | **`-0.020`** | MicroDuck 引自 `microduck_velocity_env_cfg.py:858`；G1 为示例值 |
| 脚趾边界 `foot_x_max` (m) | `0.130` | `0.035` | 理想化示例参数 |
| 单脚半宽 `foot_y_half` (m) | `0.045` | `0.022` | 理想化示例参数 |
| 名义质量 `mass` (kg) | `35.0` | `0.85` | 理想化示例参数 |
| 角动量变化率上限 $\dot{L}_{y,\max} / \dot{L}_{x,\max}$ (N·m) | `60.0 / 35.0` | `0.20 / 0.12` | 理想化示例参数 |
| 角动量预算上限 $L_{y,\max} / L_{x,\max}$ (N·m·s) | `12.0 / 7.0` | `0.020 / 0.012` | 理想化示例参数（对应满额持续时长 `0.20 s` / `0.10 s`） |
| 名义 / 最小 / 最大步宽 (m) | `0.18 / 0.12 / 0.40` | `0.06 / 0.04 / 0.12` | 理想化示例参数 |
| 最大前/后步幅 `max_step_length` (m) | `0.45` | `0.09` | 理想化示例参数 |
| 摆动相时长 `step_duration` (s) | `0.30` | `0.16` | 理想化示例参数 |
| 默认静摩擦系数 `friction_coeff` | `0.70` | `0.70` | 理想化示例参数 |

### 1.2 在线交互实验室：动态平衡与推力恢复 \{#interactive-playground}

下方交互实验室在浏览器内以纯 TypeScript（零外部物理依赖）精确镜像上表双尺度预设以及 `lipm.py`、`controller.py`、`simulation.py` 的解析 ZOH 积分、三级抗扰控制器、FIFO 观测延迟队列、Hopf 临界延迟与静摩擦锥圆盘判据。你可以切换 13 组典型场景预设，实时调节质心高度 `z_c`、推力冲量大小与方向角、恒力脉冲持续时长、最大步幅、观测延迟、DCM 增益 `k_p`、静摩擦系数与打滑中止开关，并在等比例俯视 2D 平面、矢状面侧视倒立摆和同步诊断时序图之间联动拖动时间游标。

<LipmBalancePlayground />

**浏览器代理与 Python 源码对照边界**：

- **精确对齐的动力学与判据**：右手系坐标约定、双尺度预设、`step_zoh` 解析转移、DCM/CMP、有效支点外力注入、三级恢复逻辑（含防自碰 `min_step_width` 钳位）、FIFO 延迟队列、Hopf 临界延迟与真圆形静摩擦锥圆盘均与 `codes/practices/humanoid/lipm-capture-point-sandbox/` 一致。
- **两项可读性与边界修正**：一是在触发迈步、切换支撑脚前预先保存支撑脚坐标以计算步宽，避免极小摆动拍数（如 1 拍）下观测步宽被记为零；二是在闭式临界 KPI 中显式区分**单脚支撑参考**（`foot_y_half`）与**双脚支撑初始包络**（`w_nom / 2 + foot_y_half`），并在斜向推力角下采用支撑矩形射线近似。
- **参数来源与简化范围**：仅 `g1_scale.z_c = 0.78 m`、`microduck_scale.z_c = 0.115 m` 与 `microduck_scale.foot_x_min = -0.020 m` 引自仓内文档与源码；其余名义质量、脚趾长度、角动量预算、步幅、摆动时长与摩擦系数均为理想化示例值。浏览器端不执行 RK4 对照、二分批量扫描或 JSONL 文件导出，也不替代 MuJoCo / Isaac Lab 多刚体接触仿真或真机实验。

## 2. 核心数学推导与闭式边界 \{#math-and-bounds}

### 2.1 精确解析零阶保持（ZOH）与有效支点外力注入 \{#zoh-and-pivot}

对任意常值压力中心 $(p_x, p_y)$、质心角动量变化率 $(\dot{L}_x, \dot{L}_y)$ 与水平外力 $(F_{\text{ext},x}, F_{\text{ext},y})$，遵循 [上一章 §2.1](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) 的右手法则符号约定，质心力矩枢轴点（CMP）为 $p_{\text{cmp},x} = p_x + \dot{L}_y/(mg)$、$p_{\text{cmp},y} = p_y - \dot{L}_x/(mg)$。将水平外力并入**有效支点（effective pivot）**：

$$
\begin{equation}\label{eq:lipm-sb-peff}
\ddot{x} = \omega_0^2\bigl(x - p_{\text{cmp},x}\bigr) + \frac{F_{\text{ext},x}}{m}
= \omega_0^2\bigl(x - p_{\text{eff},x}\bigr), \qquad
p_{\text{eff},x} = p_{\text{cmp},x} - \frac{F_{\text{ext},x}}{m\omega_0^2}
\end{equation}
$$

在单个控制步 $\Delta t$ 内保持 $p_{\text{eff},x}$ 不变时，式 $\eqref{eq:lipm-sb-peff}$ 具有无截断误差的**精确解析零阶保持**（ZOH）状态转移：

$$
\begin{equation}\label{eq:lipm-sb-zoh}
\begin{bmatrix} x_{k+1} - p_{\text{eff},x} \\ \dot{x}_{k+1} \end{bmatrix}
=
\begin{bmatrix}
\cosh(\omega_0 \Delta t) & \frac{1}{\omega_0}\sinh(\omega_0 \Delta t) \\
\omega_0\sinh(\omega_0 \Delta t) & \cosh(\omega_0 \Delta t)
\end{bmatrix}
\begin{bmatrix} x_k - p_{\text{eff},x} \\ \dot{x}_k \end{bmatrix}
\end{equation}
$$

冠状面 $y$ 满足同构转移方程。`lipm.py` 同时提供经典四阶龙格-库塔（`step_rk4`）作为独立数值对照。绕固定支点 $\mathbf{p} = (p_x, p_y)$ 的二维轨道能量定义为：

$$
\begin{equation}\label{eq:lipm-sb-energy}
E = \frac{1}{2} m \bigl(\dot{x}^2 + \dot{y}^2\bigr)
- \frac{1}{2} m \omega_0^2 \bigl((x - p_x)^2 + (y - p_y)^2\bigr)
\end{equation}
$$

自由演化下 $E$ 严格守恒；且当瞬时捕获点 $\xi = x + \dot{x}/\omega_0$ 恰好重合于支点（$\xi_x = p_x, \xi_y = p_y$）时，有 $\dot{x} = -\omega_0(x - p_x)$，式 $\eqref{eq:lipm-sb-energy}$ 恒为零。

### 2.2 三级抗扰闭式临界边界与观测延迟 Hopf 失稳 \{#closed-form-bounds}

从静止直立（$x_0 = y_0 = \dot{x}_0 = \dot{y}_0 = 0$，支撑中心位于原点）受瞬时速度冲量 $\Delta v$ 扰动，初始捕获点偏移为 $|\xi(0)| = |\Delta v| / \omega_0$。设某方向上的足底边界距离为 $d_{\text{edge}}$（如前向取 `foot_x_max`，后向取 `|foot_x_min|`），则各级策略的闭式临界捕获边界如下：

1. **踝策略（无角动量、无迈步）**：要求 $|\xi(0)| \le d_{\text{edge}}$，即 $|\Delta v_{\text{crit}}^{\text{ankle}}| = \omega_0 d_{\text{edge}}$。
2. **有界角动量 CMP 髋策略**：记最大虚拟支点外延 $\Delta p = \dot{L}_{\max}/(mg)$、满额持续时长 $T_L = L_{\max}/\dot{L}_{\max}$。在 $[0, T_L]$ 内于足底边缘叠加满额角动量变化率，令 $t = T_L$ 耗尽预算时恰好有 $\xi(T_L) = d_{\text{edge}}$，由 $\xi(T_L) = d_{\text{edge}} + \Delta p + (\xi(0) - d_{\text{edge}} - \Delta p)e^{\omega_0 T_L}$ 解得：

$$
\begin{equation}\label{eq:lipm-sb-cmp-bound}
|\xi_{\text{crit}}^{\text{CMP}}| = d_{\text{edge}} + \Delta p \bigl(1 - e^{-\omega_0 T_L}\bigr)
\end{equation}
$$

> **建模说明**：式 $\eqref{eq:lipm-sb-cmp-bound}$ 假设达到角动量上限 $L_{\max}$ 后角加速度归零（不强制在同一单支撑窗内施加反向制动冲量），代表有界角动量 CMP 在理想化意义下的上界；当 DCM 回到足底内部后，`controller.py` 利用剩余 CoP 裕度的 `40%` 平滑卸载 $L$ 回到零。且当 $\xi$ 位于支撑多边形外部时，控制器采用 **bang-bang 满额角动量饱和**（此前若在足外过早切回比例律会浪费预算并提前失稳，该差异已在开发自测中被二分扫描捕获并修正）。

3. **$N$ 步最优落脚点捕获**：若摆动相时长为 $T_{\text{sw}}$、单步最大可达步幅为 $L_{\max}^{\text{step}}$，每次摆动期间将支撑脚 CoP 压至前缘以最大化减速，递推 $N$ 步等比级数即得：

$$
\begin{equation}\label{eq:lipm-sb-nstep-bound}
|\xi_{\text{crit}}^{(N)}| = d_{\text{edge}} + L_{\max}^{\text{step}} \sum_{k=1}^{N} e^{-k \omega_0 T_{\text{sw}}}
\end{equation}
$$

令 $N \to \infty$ 即得极限多步可捕获边界：

$$
\begin{equation}\label{eq:lipm-sb-infstep-bound}
|\xi_{\text{crit}}^{(\infty)}| = d_{\text{edge}} + \frac{L_{\max}^{\text{step}}}{e^{\omega_0 T_{\text{sw}}} - 1}
\end{equation}
$$

4. **观测延迟退化与 Hopf 振荡失稳界**：设存在纯观测延迟 $\tau_d > 0$。在“开环最优反应”视角下，推撞后的 $[0, \tau_d]$ 窗口内 CoP 滞留原点，DCM 先按 $e^{\omega_0 \tau_d}$ 指数发散，因而**最优延迟上界**按指数衰减：

$$
\begin{equation}\label{eq:lipm-sb-delay-bound}
|\Delta v_{\text{crit}}^{\text{delayed}}(\tau_d)| = |\Delta v_{\text{crit}}(0)|\, e^{-\omega_0 \tau_d}
\end{equation}
$$

然而，闭环线性比例反馈 $p = (1 + k_p)\xi(t - \tau_d)$ 的特征方程为 $s - \omega_0 + \omega_0(1 + k_p)e^{-s\tau_d} = 0$。令 $s = j\omega$ 联立实部与虚部，可得**闭环线性稳定性的 Hopf 临界延迟**：

$$
\begin{equation}\label{eq:lipm-sb-hopf-crit}
\omega_0 \tau_{\text{crit}}(k_p) = \frac{\arccos\!\left(\frac{1}{1 + k_p}\right)}{\sqrt{(1 + k_p)^2 - 1}}
\end{equation}
$$

代入默认增益 $k_p = 1.5$ 得无量纲临界值 $\omega_0 \tau_{\text{crit}} \approx 0.5060$：对 `g1_scale`（$\omega_0 \approx 3.546$）相当于 **`142.7 ms`**，而对 `microduck_scale`（$\omega_0 \approx 9.236$）仅 **`54.8 ms`**。这意味着在 `80 ms` 延迟下，即便扰动远小于式 $\eqref{eq:lipm-sb-delay-bound}$ 的理论值，高增益比例反馈也会在微型双足上发生发散振荡！

### 2.3 静摩擦锥圆盘判据 \{#friction-cone}

常高假设下竖直反力 $F_z = mg$，水平地面反作用力为 $F_x = \frac{mg}{z_c}(x - p_{\text{cmp},x})$、$F_y = \frac{mg}{z_c}(y - p_{\text{cmp},y})$。库仑静摩擦锥圆盘约束 $\sqrt{F_x^2 + F_y^2} \le \mu F_z$ 等价于纯粹的几何圆盘：

$$
\begin{equation}\label{eq:lipm-sb-friction-disk}
\sqrt{\bigl(x - p_{\text{cmp},x}\bigr)^2 + \bigl(y - p_{\text{cmp},y}\bigr)^2} \le \mu z_c
\end{equation}
$$

沙盒逐拍计算利用率 $\eta = F_t / (\mu F_z)$，默认记录 `friction_violated` 与越界拍数（诊断模式），也可通过 `slip_causes_fall=True` 在首次打滑时立即中止。

## 3. 控制流程与双足防自碰逻辑 \{#control-flow}

```mermaid
flowchart TD
    PUSH["外力注入：瞬时速度冲量或有限时长力脉冲"] --> FIFO["FIFO 观测延迟队列（长度 round(delay_s / dt)）"]
    FIFO --> SW{"是否处于摆动相 in_swing?"}
    SW -->|"是"| HOLD["保持摆动期最优支撑 CoP，倒计时落地切换支撑脚"]
    SW -->|"否"| IN{"观测 DCM 是否在当前支撑矩形 S 内?"}
    IN -->|"是"| ANK["1. 踝策略：p_des = xi + k_p*(xi - ref) 钳位至 S"]
    IN -->|"否"| ESC{"是否允许迈步且 steps < max_steps?"}
    ESC -->|"否"| CMP["2. 若启用 CMP：足外 bang-bang 满额 L_dot，耗尽 L_max 后置零"]
    ESC -->|"是"| STEP["3. 迈步捕获：外推摆动时长 T_sw 后的 xi_td，规划最优落脚点"]
    STEP --> GUARD["可达步幅钳位 + 最小步宽 min_step_width 防自碰"]
    ANK --> UNW["若启用 CMP 且 DCM 在足内，用 40% 余量平滑卸载 L"]
    UNW --> INT["精确 ZOH / RK4 物理步进 + 摩擦锥圆盘检测"]
    CMP --> INT
    HOLD --> INT
    GUARD --> INT
```

- **二维双支撑向侧向/前向迈步过渡**：`stepping` 模式默认从双脚站立（左脚 $(0, +w_{\text{nom}}/2)$、右脚 $(0, -w_{\text{nom}}/2)$）出发。受纯前向推撞时，支撑脚选取一侧并通过在摆动期调节支撑脚 CoP 内部偏置将横向 $\xi_y(T_{\text{sw}})$ 精准送达对侧名义步宽，避免“迈前步却横向摔倒”。而当双支撑下遭受中等侧向推撞（如 `dv_y = 0.45 m/s`）时，双足无需抬腿即可用踝策略消化；若从**单脚支撑**状态遭遇侧推（`g1_single_lat_step`，`dv_y = 0.55 m/s`），则向外跨出 `1` 步捕获且步宽 `0.364 m >= 0.12 m`（反过来，若双支撑已经越过侧缘再强行抬起承重外侧脚，反而会被远端支撑脚放大倾倒——这是我们在场景调试中验证的真实双足物理约束）。

## 4. 实测验证结果（纯 CPU · Python 3.14.5） \{#experiments}

以下命令均在本轮于 `codes/practices/humanoid/lipm-capture-point-sandbox/` 真实执行，零外部依赖、总耗时不足 `1 s`。

### 4.1 确定性单元测试 \{#unit-tests}

```text
test_ankle_asymmetric_forward_backward_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_ankle_asymmetric_forward_backward_boundaries) ... ok
test_bisection_converges_to_closed_form_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_bisection_converges_to_closed_form_boundaries) ... ok
test_cmp_bounded_budget_recovery_and_failure (tests.test_lipm_sandbox.TestControllersAndBounds.test_cmp_bounded_budget_recovery_and_failure) ... ok
test_delay_sensitivity_microduck_vs_g1 (tests.test_lipm_sandbox.TestControllersAndBounds.test_delay_sensitivity_microduck_vs_g1) ... ok
test_determinism_and_jsonl_trace_export (tests.test_lipm_sandbox.TestControllersAndBounds.test_determinism_and_jsonl_trace_export) ... ok
test_friction_cone_violation_detection (tests.test_lipm_sandbox.TestControllersAndBounds.test_friction_cone_violation_detection) ... ok
test_multistep_capture_and_min_step_width_guard (tests.test_lipm_sandbox.TestControllersAndBounds.test_multistep_capture_and_min_step_width_guard) ... ok
test_cmp_sign_convention_right_hand_rule (tests.test_lipm_sandbox.TestLipmDynamics.test_cmp_sign_convention_right_hand_rule) ... ok
test_dcm_stationary_capture_conservation (tests.test_lipm_sandbox.TestLipmDynamics.test_dcm_stationary_capture_conservation) ... ok
test_orbital_energy_and_impulse_pulse_equivalence (tests.test_lipm_sandbox.TestLipmDynamics.test_orbital_energy_and_impulse_pulse_equivalence) ... ok
test_zoh_matches_rk4_reference (tests.test_lipm_sandbox.TestLipmDynamics.test_zoh_matches_rk4_reference) ... ok
test_zero_third_party_dependencies (tests.test_lipm_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.735s

OK
```

### 4.2 场景矩阵实测输出 \{#exp-matrix}

直接摘自 `python3 run_sandbox.py --experiment all`：

```text
=== Scenario Matrix ===
case                | robot           | mode     | recovered | fallen | reason        | steps | strategies     | max_dcm_m | max_fric_util | fric_viol | min_step_w_m
--------------------+-----------------+----------+-----------+--------+---------------+-------+----------------+-----------+---------------+-----------+-------------
g1_ankle_fwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 0.238         | False     | None        
g1_ankle_fwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.4256    | 1.184         | True      | None        
g1_ankle_bwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.062     | 0.128         | False     | None        
g1_ankle_bwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.472     | 1.283         | True      | None        
g1_cmp_fwd_ok       | g1_scale        | hip_cmp  | True      | False  | ok            | 0     | ankle,hip_cmp  | 0.1974    | 0.558         | False     | None        
g1_cmp_fwd_fail     | g1_scale        | hip_cmp  | False     | True   | tilt_exceeded | 0     | ankle,hip_cmp  | 1.432     | 1.19          | True      | None        
g1_step1_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.5519    | 0.594         | False     | 0.18        
g1_step2_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.7058    | 0.514         | False     | 0.12        
g1_step3_fwd_fail   | g1_scale        | stepping | False     | True   | tilt_exceeded | 3     | ankle,stepping | 1.7922    | 1.184         | True      | 0.12        
g1_double_lat_ankle | g1_scale        | stepping | True      | False  | ok            | 0     | ankle          | 0.1269    | 0.247         | False     | None        
g1_single_lat_step  | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.3584    | 0.355         | False     | 0.364       
g1_force_pulse_ok   | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.5743    | 0.518         | False     | 0.12        
g1_low_mu_violation | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 1.111         | True      | None        
microduck_bwd_ok    | microduck_scale | ankle    | True      | False  | ok            | 0     | ankle          | 0.0173    | 0.248         | False     | None        
microduck_bwd_fail  | microduck_scale | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 0.2048    | 1.142         | True      | None        
microduck_step_ok   | microduck_scale | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.1093    | 0.631         | False     | 0.06        
microduck_step_fail | microduck_scale | stepping | False     | True   | tilt_exceeded | 2     | ankle,stepping | 0.2349    | 1.057         | True      | 0.06        
```

值得注意的物理现象：`g1_force_pulse_ok` 注入的是与 `0.90 m/s` 冲量总动量相等、持续 `50 ms` 的恒力脉冲，尽管瞬时 `0.95 m/s`（`g1_step1_fwd_ok`）仅需 `1` 步即可捕获，该有限时长脉冲却需要 `2` 步（`min_step_w_m = 0.12`），原因在于触发第一步时冲量尚未完全注入，后续外力持续推高了落地瞬间的捕获点。

### 4.3 二分扫描临界边界 vs 解析闭式解 \{#exp-bisection}

```text
=== Bisection vs Closed-Form Critical Impulse ===
robot           | mode     | direction | n_steps | theory_dv_mps | sim_dv_mps | abs_err_mps | rel_err_pct
----------------+----------+-----------+---------+---------------+------------+-------------+------------
g1_scale        | ankle    | +x        | 0       | 0.46103       | 0.46103    | 0.0         | 0.0        
g1_scale        | ankle    | -x        | 0       | 0.24825       | 0.24825    | 0.0         | 0.0        
g1_scale        | hip_cmp  | +x        | 0       | 0.77585       | 0.77585    | 0.0         | 0.0        
g1_scale        | hip_cmp  | -x        | 0       | 0.56307       | 0.56307    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 1       | 1.01177       | 1.01177    | 0.0         | 0.0        
g1_scale        | stepping | -x        | 1       | 0.79899       | 0.79899    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 2       | 1.20183       | 1.20183    | 0.0         | 0.0        
microduck_scale | ankle    | +x        | 0       | 0.32326       | 0.32326    | 0.0         | 0.0        
microduck_scale | ankle    | -x        | 0       | 0.18472       | 0.18472    | 0.0         | 0.0        
microduck_scale | hip_cmp  | +x        | 0       | 0.45682       | 0.45682    | 0.0         | 0.0        
microduck_scale | stepping | +x        | 1       | 0.51291       | 0.51291    | 0.0         | 0.0        
microduck_scale | stepping | -x        | 1       | 0.37437       | 0.37437    | 0.0         | 0.0        
```

全部 12 组 30 轮二分扫描均与闭式公式 $\eqref{eq:lipm-sb-cmp-bound}$–$\eqref{eq:lipm-sb-nstep-bound}$ 在 5 位小数内完全重合（`abs_err_mps = 0.0`），清晰展示了非对称足底带来的前后向差距（如 `g1_scale` 前向踝极限 `0.46103 m/s` vs 后向 `0.24825 m/s`；`microduck_scale` 受 `20 mm` 脚跟限制，后向踝极限仅 `0.18472 m/s`）。

### 4.4 观测延迟敏感度与 Hopf 断崖 \{#exp-delay}

```text
=== Observation Delay Sensitivity (Ankle +x) ===
robot           | omega_0 | hopf_crit_s | delay_s | theory_dv_mps | sim_dv_mps | ret_theory_pct | ret_sim_pct
----------------+---------+-------------+---------+---------------+------------+----------------+------------
g1_scale        | 3.546   | 0.1427      | 0.0     | 0.46103       | 0.46103    | 100.0          | 100.0      
g1_scale        | 3.546   | 0.1427      | 0.04    | 0.40006       | 0.40006    | 86.77          | 86.77      
g1_scale        | 3.546   | 0.1427      | 0.08    | 0.34715       | 0.34715    | 75.3           | 75.3       
g1_scale        | 3.546   | 0.1427      | 0.1     | 0.32338       | 0.32338    | 70.14          | 70.14      
microduck_scale | 9.236   | 0.0548      | 0.0     | 0.32326       | 0.32326    | 100.0          | 100.0      
microduck_scale | 9.236   | 0.0548      | 0.04    | 0.22341       | 0.22341    | 69.11          | 69.11      
microduck_scale | 9.236   | 0.0548      | 0.08    | 0.1544        | 0.0        | 47.76          | 0.0        
microduck_scale | 9.236   | 0.0548      | 0.1     | 0.12836       | 0.0        | 39.71          | 0.0        
```

:::warning[为什么 `microduck_scale` 在 `80 ms` 延迟下骤降至 `0.0%`？]
根据式 $\eqref{eq:lipm-sb-hopf-crit}$，默认增益 `k_p = 1.5` 下 `microduck_scale` 的闭环 Hopf 临界延迟仅 `0.0548 s`。因此 `0.04 s` 时实测精确贴合理论值 `0.22341 m/s`（`69.11%`），而到了 `0.08 s` 时即便仅施加 `0.001 m/s` 微扰也会振荡失稳（若将增益下调至 `k_p = 0.5`，`0.05 m/s` 即可恢复，详见单测 `test_delay_sensitivity_microduck_vs_g1`）；同延迟下 `g1_scale` 的 Hopf 界为 `0.1427 s`，仍稳稳保留 `75.3%` 裕度。
:::

### 4.5 ZOH / RK4 一致性、轨道能量与摩擦锥扫描 \{#exp-energy-friction}

```text
=== ZOH / RK4 / Energy / Pulse Equivalence ===
dt_s: 0.005
horizon_s: 0.5
zoh_vs_rk4_pos_err_m: 6.453434261435982e-11
zoh_vs_rk4_vel_err_mps: 1.6083202285907186e-10
orbital_energy_drift_j: 2.0261570199409107e-15
orbital_energy_at_capture_j: 4.440892098500626e-16
impulse_dcm_m: 0.11279056936741785
pulse_5ms_dcm_m: 0.11379650632218379
pulse_vs_impulse_dcm_err_m: 0.001005936954765932

=== Friction Cone Sweep (G1 Ankle +x, dv_x=0.40 m/s) ===
mu   | recovered | max_friction_util | friction_violated | violation_ticks
-----+-----------+-------------------+-------------------+----------------
0.8  | True      | 0.2083            | False             | 0              
0.5  | True      | 0.3333            | False             | 0              
0.3  | True      | 0.5556            | False             | 0              
0.2  | True      | 0.8333            | False             | 0              
0.15 | True      | 1.1111            | True              | 7              
0.1  | True      | 1.6667            | True              | 39             
```

ZOH 与 RK4 在 `0.5 s`（100 拍）后的位置偏差仅 `6.45e-11 m`，轨道能量漂移处于双精度浮点舍入量级（`2.03e-15 J`），且当 $\mu$ 从 `0.20` 降至 `0.15` 时，诊断模式立即精准捕获 `7` 拍摩擦锥越界（利用率 `1.1111 > 1.0`）。

## 5. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/humanoid/lipm-capture-point-sandbox

# 1. 运行全部 12 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 组实验
python3 run_sandbox.py --experiment all

# 3. 以 JSON 格式输出二分扫描结果
python3 run_sandbox.py --experiment bisection --json

# 4. 导出 G1 两步前向捕获恢复的逐拍 JSONL 轨迹
python3 run_sandbox.py --experiment matrix --trace-out outputs/g1_step2.jsonl \
  --robot g1_scale --mode stepping --dv-x 1.15
```

导出的每行 JSONL 记录包含 `tick`、`t`、`x`/`y`、`dx`/`dy`、`xi_x`/`xi_y`、`cop_x`/`cop_y`、`cmp_x`/`cmp_y`、`L_x`/`L_y`、`L_dot_x`/`L_dot_y`、`grf_x`/`grf_y`/`grf_z`、`f_t`、`friction_util`、`friction_violated`、`stance_x`/`stance_y`、`in_swing`、`steps_taken`、`strategy` 与 `step_triggered`，便于直接用 Python/Matplotlib 绘图复盘。

## 6. 关联阅读与下一步 \{#references}

- [双足动态平衡与抗扰控制（理论推导、RL 配方与压测协议）](/docs/practices/humanoid/balance-control/placeholder)
- [在线仿真实验室（MuJoCo 浏览器实时推撞实验）](/simulation)：切换 Unitree G1、H1、H1-2 与 MicroDuck 直观对比多刚体接触动力学与本纯 CPU LIPM 沙盒的边界
- [人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder)
- [控制器：PID → LQR → MPC](/docs/foundations/controllers/intro)
- 仓内人形与轮足延伸专题：[Unitree G1 人形运控实战（中文原文）](/docs/practices/humanoid/unitree-g1/) · [两轮足 Flamingo · Isaac Lab 课程（第 0–2 章三语已译，第 3–6 章中文原文）](/docs/practices/humanoid/flamingo-isaaclab/intro) · [MicroDuck RL 双足系列（中文原文）](/docs/practices/humanoid/microduck-rl/)
