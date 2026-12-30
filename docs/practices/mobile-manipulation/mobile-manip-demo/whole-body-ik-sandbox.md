---
title: "移动操作底盘-机械臂零空间全身协同（Whole-Body IK）沙盒"
sidebar_label: "全身协同 IK 沙盒"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "纯 Python 3 标准库实现平面全向底盘（m_b=3）+ 三连杆机械臂（n_a=3，6-DoF 追踪 SE(2) 位姿）全身协调逆运动学（Whole-Body IK）教学沙盒：解析 FK/雅可比、3×3 部分主元高斯消元与 Jacobi 奇异值分解、Yoshikawa 可操作度、加权阻尼最小二乘伪逆（DLS）、零空间关节限位回避与任务泄漏量化、自适应阻尼保护与 13 项确定性单测。"
---

# 移动操作底盘-机械臂零空间全身协同（Whole-Body IK）沙盒

在 [移动底盘 + 机械臂协同操作实战 §4](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) 中，我们给出了全身微分运动学、加权阻尼最小二乘伪逆（DLS）与零空间投影方程；在 [控制器第 9 章：最优控制与规划工程栈](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) 中，我们又拆解了 Pinocchio、Crocoddyl 与 cuRobo 等工业级求解器栈。但在直接上三维刚体引擎或 QP 求解器之前，读者往往仍有四个最核心的直觉问题难以只靠静态公式验证：

1. **同样一套机械臂，为什么“底盘停死”会卡在可达边界而“全身协同”却能高可操作度收敛？** 当目标距离超出臂展时，固定底盘如何被迫拉伸至共线奇异（$w \to 0$）？
2. **$\lambda = 0$ 与 $\lambda > 0$ 的零空间投影到底差多少？** 教科书说“次级任务绝不干扰末端”，但生产中一旦开启阻尼 $\lambda > 0$，**任务泄漏**（Task Leakage）究竟有多大、它服从哪条闭式恒等式？
3. **靠近共线奇异点时，为什么极小阻尼会炸出数百倍速度尖峰？** DLS 奇异增益上界 $1/(2\lambda)$ 在闭环里如何发挥保护作用，平滑自适应阻尼在临界阈值 $\sigma_{\text{thr}}$ 附近又有什么调参陷阱？
4. **为什么混合了线速度与角速度的 Yoshikawa 可操作度要警惕量纲？** 用纯标准库通过 Gram 矩阵 $\mathbf{J}\mathbf{J}^\top$ 求奇异值时，浮点舍入地板为何会落在 $O(\sqrt{\varepsilon_{\text{mach}}}) \approx 1.5 \times 10^{-8}$？

为此，本实战在 [`codes/practices/mobile-manipulation/whole-body-ik-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/whole-body-ik-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU、MuJoCo、Pinocchio 或 ROS 2）的平面 6-DoF 全身协调逆运动学教学沙盒，配套四组对照实验、UTF-8 JSONL 逐拍轨迹导出与 13 项确定性 `unittest` 单元测试。

:::danger[教学免责声明与适用边界]
- **合成确定性纯运动学教学基准**：本沙盒仅建模平面全向底盘（$n_b = m_b = 3$）+ 三连杆平面旋转臂（$n_a = 3$），追踪 $\mathrm{SE}(2)$ 位姿 $[x_{ee}, y_{ee}, \phi_{ee}]^\top$，**不包含**刚体动力学、质心倾翻约束、碰撞距离场（SDF）、接触力/阻抗或电机/制动器滞后。
- **零冒充基准声明**：本沙盒**不构成**对 Pinocchio、Crocoddyl、NVIDIA cuRobo、MoveIt 2 或 NEO（Haviland et al., 2022）的性能对比，也不对应任何真机或 GPU 评测成绩。
- **无网页交互台与安全替代声明**：本沙盒仅提供本地命令行与 Python 单元测试（当前不配套浏览器交互演示台）。软件层速度缩放与限位夹紧**绝不可替代**三维 QP 全身控制器、碰撞检测、ISO 10218-1/2:2025 风险评估或硬接线急停 / 安全转矩关断（STO）回路。
- **验证口径诚实声明**：正文全部单测与 CLI 数值均逐字取自本地 **Python 3.14.5**（纯 CPU，零第三方依赖）真实运行结果。
:::

## 1. 沙盒结构与四组对照实验设计 \{#architecture}

沙盒沿用站内纯标准库沙盒的“**核心运动学与线性代数**（`kinematics.py`）→ **闭环仿真与实验套件**（`simulator.py`）→ **确定性 CLI**（`run_sandbox.py`）→ **AST 安全审计与数值单测**（`tests/`）”四层解耦设计：

```mermaid
flowchart LR
    M["PlanarMobileManipulator<br/>全向底盘 m_b=3 + 3 连杆臂 n_a=3"] --> FK["解析 FK 与全身雅可比<br/>T_ee^map · J_wb = [J_base S_omni | J_a]"]
    FK --> LA["纯标准库线性代数<br/>3×3 部分主元高斯消元 · 对称 Jacobi EVD"]
    LA --> DLS["加权 DLS 伪逆与自适应阻尼<br/>J^{#,W,lambda} · 零空间投影 N"]
    H["关节限位居中势函数<br/>H_lim(q_a) 梯度与阻尼衰减"] --> DLS
    DLS --> SAT["统一比例速度饱和缩放<br/>保持末端速度方向"]
    SAT --> INT["闭环积分与限位夹紧<br/>S_omni 积分 · q_a 硬钳位 · fail-closed"]
    INT --> OUT["JSON 摘要（sort_keys / allow_nan=False）<br/>UTF-8 JSONL TraceRecord 逐拍轨迹"]
    INT -.->|"下一拍状态 q_k"| FK
```

| 源码文件 | 核心职责 | 关键符号 / 接口 |
| :--- | :--- | :--- |
| `kinematics.py` | 教学免责声明、严格输入校验（拒收 `bool`、`None`、`NaN`、`Inf`）、解析正运动学、世界/机体系全身雅可比、纯标准库 `3×3` 部分主元高斯消元与 Jacobi 特征值分解、Yoshikawa 可操作度（含可选特征长度缩放）、加权 DLS 伪逆、零空间投影、阻尼衰减与关节限位居中势函数梯度 | `TEACHING_DISCLAIMER`、`PlanarMobileManipulator`、`forward_kinematics`、`whole_body_jacobian`、`whole_body_jacobian_body`、`solve_3x3_gaussian`、`jacobi_eigenvalues_3x3_sym`、`yoshikawa_manipulability`、`weighted_dls_pseudoinverse`、`adaptive_damping`、`whole_body_ik_step_velocity` |
| `simulator.py` | `dt_s = 0.02 s`（`50 Hz`）确定性闭环 IK 积分、方向保持统一比例速度饱和、关节硬限位夹紧、四组对照实验与 JSONL 轨迹写入 | `SimConfig`、`TraceRecord`、`scale_velocity_uniform`、`simulate_ik_rollout`、`run_fixed_base_fail`、`run_coordinated_reach`、`run_joint_limit_nullspace`、`run_singularity_damping`、`write_trace_jsonl` |
| `run_sandbox.py` | 确定性 CLI：支持 `--experiment`、`--json`（`sort_keys=True`、`allow_nan=False`）、`--trace-out`，人类可读标题随所选实验动态变化 | `EXPERIMENT_NAMES`、`run_selected_experiments`、`main` |
| `tests/test_whole_body_ik.py` | 13 项确定性 `unittest`：零第三方依赖与禁动态执行 AST 审计、非法输入 `fail-closed`、中心有限差分雅可比校验、Jacobi 与共线奇异、高斯消元主元交换、`λ=0` 正交与 `λ>0` 任务泄漏闭式恒等式、DLS `1/(2λ)` 增益上界、四组实验断言与 CLI 比特级确定性往返 | `TestPureStdlibAndSecurity`、`TestValidationAndLinearAlgebra`、`TestDifferentialKinematicsAndDLS`、`TestExperimentsAndCLI` |

### 1.1 默认平面模型与限位参数 \{#default-model}

本沙盒默认构造的合成教学模型参数如下（均可在 Python API 中自定义并触发严格合法性校验）：

| 参数 | 默认值 | 含义与边界 |
| :--- | :--- | :--- |
| `link_lengths` | `(0.45, 0.40, 0.25)` m | 三连杆臂长，臂基座到末端最大水平伸展半径 $R_{\max} = 1.10\ \text{m}$ |
| `mount_xy`、`mount_yaw` | `(0.20, 0.0)` m、`0.0` rad | 机械臂底座相对 `base_link` 原点的固定安装外参 $\mathbf{T}_{\text{arm}}^{\text{base}}$ |
| `q_a_min` / `q_a_max` | `(-2.2, -2.4, -2.2)` / `(2.2, 2.4, 2.2)` rad | 三关节对称位置硬限位（强制 `q_a_min[i] < q_a_max[i]`） |
| `xi_max` | `(0.50, 0.50, 1.00, 1.50, 1.80, 2.00)` | 独立驱动速度上限（`m/s`、`m/s`、`rad/s`、`rad/s`、`rad/s`、`rad/s`） |
| `pos_tol_m` / `ori_tol_rad` | `0.005` m / `0.01` rad | 闭环收敛判据 |

## 2. 数学模型与符号定义 \{#math-model}

本节复用 [移动操作总览](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) 与 [协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) 的齐次记号约定（**下标为源坐标系、上标为目标坐标系**），全部公式标签使用全局唯一命名空间 `eq:wbik-*`。

### 2.1 平面正运动学与全身雅可比 \{#fk-and-jacobian}

取全身广义位形 $\mathbf{q} = [x_b, y_b, \theta_b, q_1, q_2, q_3]^\top \in \mathbb{R}^6$，其中 $\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ 为底盘在世界系下的平面位姿（$n_b = m_b = 3$），$\mathbf{q}_a = [q_1, q_2, q_3]^\top$ 为三连杆转角（$n_a = 3$）。记臂底座相对底盘安装偏置为 $(m_x, m_y, \psi_{\text{mount}})$，各连杆在世界系下的累计朝向为 $\psi_1 = \theta_b + \psi_{\text{mount}} + q_1$、$\psi_2 = \psi_1 + q_2$、$\psi_3 = \psi_2 + q_3$，则末端位姿 $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{base}}^{\text{map}}(\mathbf{q}_b)\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a)$ 展开为：

$$
\begin{equation}\label{eq:wbik-fk}
\begin{aligned}
x_a &= x_b + m_x\cos\theta_b - m_y\sin\theta_b, & y_a &= y_b + m_x\sin\theta_b + m_y\cos\theta_b, \\
x_{ee} &= x_a + \sum_{k=1}^{3} \ell_k \cos\psi_k, & y_{ee} &= y_a + \sum_{k=1}^{3} \ell_k \sin\psi_k, \qquad \phi_{ee} = \operatorname{wrap}(\psi_3)
\end{aligned}
\end{equation}
$$

取独立驱动速度指令 $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top = [v_x, v_y, \omega_z, \dot{q}_1, \dot{q}_2, \dot{q}_3]^\top \in \mathbb{R}^6$（$\boldsymbol{\nu}_b$ 表达在 `base_link` 机体系下），对式 $\eqref{eq:wbik-fk}$ 求导即得世界系平面 $3\times 6$ 全身雅可比：

$$
\begin{equation}\label{eq:wbik-jacobian}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}_{\text{omni}}(\mathbf{q}_b) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix},
\quad
\mathbf{J}_{\text{base}} =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 1
\end{bmatrix},
\quad
\mathbf{S}_{\text{omni}} =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix}
\end{equation}
$$

其中 $\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}}(\theta_b + \psi_{\text{mount}}),\, 1\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$。若需在底盘机体系下表达，只需左乘正交旋转矩阵 $\operatorname{diag}(\mathbf{R}_{\text{map}}^{\text{base}}(\theta_b), 1)$，奇异值保持严格不变（单测 `test_wrap_angle_and_body_frame_jacobian` 已验证）。

### 2.2 Yoshikawa 可操作度、量纲缩放与 Gram 矩阵浮点地板 \{#manipulability}

沿用 Yoshikawa（1985）的定义，并支持通过特征长度 $L_c > 0$ 将角速度行（`rad/s`）换算为等效线速度（`m/s`）以便跨臂长比较：

$$
\begin{equation}\label{eq:wbik-manipulability}
\mathbf{J}_{\text{scaled}} = \operatorname{diag}(1, 1, L_c)\,\mathbf{J},
\qquad
w(\mathbf{J}) = \sqrt{\det\!\bigl(\mathbf{J}\mathbf{J}^\top\bigr)} = \prod_{i=1}^{3} \sigma_i(\mathbf{J})
\end{equation}
$$

:::warning[混合量纲与 Gram 矩阵精度边界]
1. **混合量纲提醒**：未缩放时（$L_c$ 缺省），任务空间同时包含平移（`m/s`）与旋转（`rad/s`），因此原始可操作度 `w_raw` 受参考长度尺度影响，不宜跨不同臂长平台直接比较绝对值；显式传入 `char_length_m = L_c` 后，角速度行按 $L_c$ 等比例放大（单测已校验 `w(L_c=2.0) == 2 * w(L_c=1.0)`）。
2. **Gram 矩阵舍入地板**：纯标准库实现通过对对称 $3\times 3$ 矩阵 $\mathbf{J}\mathbf{J}^\top$ 执行循环 Jacobi 特征值分解再开方求 $\sigma_i$。在严格共线奇异（$q_a = \mathbf{0}$）下，未旋转时（$\theta_b = 0$）雅可比第 0 行恒零、$\sigma_3$ 精确到 `< 1e-12`；但旋转至 $\theta_b = 0.4\ \text{rad}$ 后，$\mathbf{J}\mathbf{J}^\top$ 将奇异值平方，浮点舍入误差落在 $O(\varepsilon_{\text{mach}})$，开方后给出 $O(\sqrt{\varepsilon_{\text{mach}}}) \approx 7.45 \times 10^{-9}$。这是 Gram 特征值方法的经典数值特征，而非运动学模型误差。
:::

### 2.3 加权 DLS 伪逆、奇异增益上界与任务泄漏闭式恒等式 \{#dls-and-leakage}

融合加权阻尼最小二乘（Nakamura & Hanafusa, 1986）与零空间投影（Liégeois, 1977），令正定对角权重 $\mathbf{W} = \operatorname{diag}(W_1, \dots, W_n) \succ 0$、阻尼系数 $\lambda \ge 0$：

$$
\begin{equation}\label{eq:wbik-dls-nullspace}
\mathbf{J}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}^\top\bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}^{\#,\mathbf{W},\lambda}\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
\end{equation}
$$

对于标准无权情形（$\mathbf{W} = \mathbf{I}$），若 $\mathbf{J}$ 的奇异值为 $\sigma_i$，则阻尼逆将每个奇异方向放大为：

$$
\begin{equation}\label{eq:wbik-dls-gain}
g(\sigma_i, \lambda) = \frac{\sigma_i}{\sigma_i^2 + \lambda^2} \le \frac{1}{2\lambda} \qquad (\lambda > 0)
\end{equation}
$$

上界 $\frac{1}{2\lambda}$ 恰好在 $\sigma_i = \lambda$ 处取得，从而杜绝奇异点处的速度爆炸。同时，把式 $\eqref{eq:wbik-dls-nullspace}$ 左乘 $\mathbf{J}$ 可直接推导出**零空间任务泄漏的精确闭式恒等式**：

$$
\begin{equation}\label{eq:wbik-nullspace-leak}
\mathbf{J}\bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
= \lambda^2 \bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1}\,\mathbf{J}\boldsymbol{\xi}_0
\end{equation}
$$

由式 $\eqref{eq:wbik-nullspace-leak}$ 一眼可见：只要 $\lambda = 0$ 且 $\mathbf{J}$ 行满秩，右端恒为零；一旦 $\lambda > 0$，泄漏项与 $\lambda^2$ 显式耦合，并会在接近奇异方向时变得尤为显著。

### 2.4 平滑自适应阻尼与关节限位居中势函数 \{#adaptive-and-potential}

沙盒同时内置两项常用工程组件：

$$
\begin{equation}\label{eq:wbik-adaptive-damping}
\lambda(\sigma_{\min}) =
\begin{cases}
\lambda_{\min}, & \sigma_{\min} \ge \sigma_{\text{thr}}, \\
\sqrt{\lambda_{\min}^2 + \lambda_{\max}^2\bigl(1 - (\sigma_{\min}/\sigma_{\text{thr}})^2\bigr)}, & 0 \le \sigma_{\min} < \sigma_{\text{thr}}
\end{cases}
\end{equation}
$$

$$
\begin{equation}\label{eq:wbik-limit-potential}
H_{\text{lim}}(\mathbf{q}_a)
= -\frac{1}{2n_a}\sum_{i=1}^{n_a}\left(\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\right)^2,
\qquad
\frac{\partial H_{\text{lim}}}{\partial q_{a,i}}
= -\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{n_a\bigl(q_{a,i}^{\max} - q_{a,i}^{\min}\bigr)^2}
\end{equation}
$$

当启用高阻尼衰减开关（`attenuate_by_damping=True`）时，次级任务增益按 $1 / (1 + (\lambda / \lambda_{\text{ref}})^2)$ 平滑退让，避免高阻尼区底座把末端“顶偏”。

## 3. 一键复现与实测结果 \{#repro-and-results}

### 3.1 单元测试与 CLI 命令 \{#cli-commands}

在仓库根目录切换进入沙盒目录后即可零依赖运行（也支持从任意路径传入 `-s` 与 `-t`）：

```bash
cd codes/practices/mobile-manipulation/whole-body-ik-sandbox

# 1) 运行全部 13 项单元测试（含 AST 零第三方依赖与禁动态执行安全审计）
python3 -m unittest discover -s tests -v

# 2) 运行全部四组对比实验（人类可读输出，标题随所选实验动态变化）
python3 run_sandbox.py --experiment all

# 3) 运行单个实验并导出确定性 JSON（sort_keys=True, allow_nan=False）与 UTF-8 JSONL 轨迹
python3 run_sandbox.py --experiment joint_limit_nullspace --json --trace-out /tmp/wbik_trace.jsonl
```

### 3.2 单元测试实测摘要 \{#unittest-summary}

以下输出来自本地 **Python 3.14.5**（纯 CPU，零第三方依赖）：

```text
Ran 13 tests in 1.476s

OK
```

13 项测试覆盖：AST 零第三方依赖与禁用 `eval`/`exec`/`compile`/`__import__`、非有限/布尔/非法限位 `fail-closed`、`3×3` 部分主元高斯消元与奇异拒收、Jacobi 对称特征值分解与旋转/未旋转共线奇异、`wrap_angle` 与机体系雅可比正交不变性、世界系全身雅可比中心有限差分校验（`< 1e-6`）、$\lambda = 0$ 严格正交（`<= 1e-11`）与式 $\eqref{eq:wbik-nullspace-leak}$ 闭式泄漏恒等式（`< 1e-12`）、DLS 增益上界 $1/(2\lambda)$ 与自适应阻尼调度、方向保持统一比例速度饱和、三组核心实验对比以及 CLI 动态标题/比特级确定性/`--trace-out` JSONL 时间单调性往返校验。

### 3.3 四组实验 CLI 实测输出 \{#cli-output}

以下为 `python3 run_sandbox.py --experiment all` 的完整真实终端输出（未做手工修改）：

```text
Whole-Body IK Sandbox (Python 3.14.5) — experiment: all
Disclaimer: Synthetic deterministic planar teaching sandbox (Python 3 stdlib only, zero third-party deps). Models a 2D omnidirectional base (m_b=3) + 3-link planar arm (n_a=3) tracking SE(2) pose [x, y, phi]^T with no dynamics, collision field, or actuator lag. It does NOT benchmark Pinocchio, Crocoddyl, cuRobo, MoveIt 2, or NEO, and must NOT replace 3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or hardware E-stop/STO circuits.

[fixed_base_fail]
  target_dist_from_mount=1.7847 m (max_reach=1.1000 m)
  converged=False final_pos_err=0.684658 m final_ori_err=0.000432 rad
  w_raw: init=0.115959 -> final=0.000000 (min=0.000000) sigma_min_final=0.000000
  sat_steps=14/220 max_sat_ratio=11.2400

[coordinated_reach]
  converged=True converge_step=112 final_pos_err=0.000006 m final_ori_err=0.000002 rad
  base_travel=0.7255 m w_raw: init=2.546396 -> final=2.555130 (min=2.546396) w_scaled_final=2.555130
  limit_margin_min: init=0.3542 -> final=0.3800 sat_steps=54/220

[joint_limit_nullspace]
  one_step_leak: lambda=0 -> 1.164e-17, lambda=0.15 -> 0.001287, lambda=0.15(attenuated) -> 0.000396
  no_nullspace: h_limit -0.083335 -> -0.083335, margin_min 0.0795 -> 0.0795, final_pos_err=0.000000 m, max_leak=0.000e+00, base_travel=0.0000 m
  nullspace_exact_lambda0: h_limit -0.083335 -> -0.057152, margin_min 0.0795 -> 0.1412, final_pos_err=0.000012 m, max_leak=6.724e-17, base_travel=0.1912 m
  nullspace_damped_015: h_limit -0.083335 -> -0.057149, margin_min 0.0795 -> 0.1412, final_pos_err=0.000283 m, max_leak=1.287e-03, base_travel=0.1909 m

[singularity_damping]
  exact_collinear: sigmas=[2.1097981285, 0.4937123219, 0.0] w_raw=0.000e+00
  gain_bounds: 1/(2*1e-4)=5000.0, 1/(2*0.10)=5.0000 (at sigma=0.10: 5.0000)
  tiny_damping_1e4: peak_gain_ratio=645.4139, peak_raw_xi_norm=616.2604, max_sat_ratio=279.5257, sat_steps=23/120, final_pos_err=0.000286 m, max_damping=0.0001
  fixed_damping_010: peak_gain_ratio=4.5688, peak_raw_xi_norm=2.1613, max_sat_ratio=1.0174, sat_steps=4/120, final_pos_err=0.001568 m, max_damping=0.1000
  adaptive_damping: peak_gain_ratio=11.7964, peak_raw_xi_norm=5.1557, max_sat_ratio=2.3335, sat_steps=11/120, final_pos_err=0.007439 m, max_damping=0.2500
```

## 4. 实验现象与工程洞察 \{#insights}

| 实验组 | 关键对照数据（实测） | 核心工程启发 |
| :--- | :--- | :--- |
| **`fixed_base_fail` vs `coordinated_reach`** | 目标距臂基座 `1.7847 m`（> `1.1000 m`）：固定底盘卡在 `0.684658 m`、`w_raw` 塌缩至 `1e-8`（显示为 `0.000000`）；6-DoF 全身协同仅用 `112` 步（`2.24 s`）收敛至 `0.000006 m`，底盘行驶 `0.7255 m`、全程 `min_w_raw = 2.546396`、`max_damping = 0.0` | **底盘自由度不仅是扩大工作空间**，还让臂全程避开低可操作度奇异区（此处 $\sigma_{\min}$ 始终 $\ge 0.9335 \gg 0.08$，自适应阻尼根本无需介入）；注：固定底盘 `w_raw` 仅含臂 $3\times 3$ 子块，不可与 6-DoF 的 $3\times 6$ `w_raw` 直接按等尺度比较绝对倍差，但两者相对各自健康构型的退化趋势（`0.116 → 0` vs `2.546 → 2.555`）截然相反 |
| **`joint_limit_nullspace`** | 从贴近关节限位处（`margin_min = 0.0795`）保持末端不动：无零空间始终停在原地；$\lambda = 0$ 时底盘自主滑动 `0.1912 m` 将 `margin_min` 提升至 **`0.1412`**（`H_lim: -0.083335 → -0.057152`），最大速度泄漏仅 `6.724e-17`；$\lambda = 0.15$ 时泄漏跃升约 13 个数量级至 **`1.287e-03`**（末端微偏 `0.000283 m`），开启衰减（`lambda_ref = 0.10`）后单步泄漏按 $1/(1+1.5^2)$ 降至 `0.000396` | 解析零空间**只有在无阻尼满秩区才是严格正交的**；生产中若常开大阻尼，务必同步按式 $\eqref{eq:wbik-adaptive-damping}$ 控制阻尼介入区间并衰减 $k_0$ |
| **`singularity_damping`** | 共线奇异（$q_a = \mathbf{0}$）实测 $\sigma_3 = 0.0$、$w = 0.0$。近奇异（`q_a = [0, 0.005, -0.005]`）启动时：极小阻尼 `1e-4` 峰值增益达 **`645.4139`**、原始超限比 **`279.5257`**；固定阻尼 `0.10` 将峰值增益压在 **`4.5688 ≤ 5.0`**（`1/(2×0.10)`），仅 `4` 步轻微饱和并于第 `97` 步收敛至 `0.001568 m`；自适应阻尼（`λ_max = 0.25, σ_thr = 0.08`）把峰值速度由 `616.2604` 压至 `5.1557`，但在 `120` 步内仅抵近 `0.007439 m`（尚未过 `0.005 m` 阈值） | **一个容易忽略的调参细节**：二次平滑自适应阻尼在 $\sigma_{\min}$ 逼近阈值 $\sigma_{\text{thr}} = 0.08$ 时已将 $\lambda$ 迅速降至 $0$，此时无阻尼逆增益约为 $1/\sigma_{\text{thr}} = 12.5$（实测峰值 `11.7964`）；同时起初较大的 $\lambda_{\max} = 0.25$ 延缓了脱离奇异的速度——工程上必须在**峰值速度抑制**与**脱离奇异收敛速率**之间折中整定 `sigma_thr` 与 `lambda_max` |

## 5. 站内互链与已核实参考文献 \{#links-and-references}

### 5.1 站内双向互链 \{#internal-links}

- **本方向衔接**：[← 移动操作方向总览](/docs/practices/mobile-manipulation/placeholder)（全向/差速全身微分运动学公式） · [← 移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace)（IRM 停靠、手眼标定、视觉伺服与 RUA 失败回退状态机） · [传感器同步与外参标定沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [VLN 拓扑规划沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
- **控制与求解器工程栈**：[控制器第 9 章：最优控制与规划工程栈](/docs/foundations/controllers/optimal-control-and-motion-gen-stack)（从教学级 DLS / 零空间平滑过渡到 Pinocchio / Crocoddyl / cuRobo 三维动力学与无碰撞轨迹优化） · [控制器第 5 章：MPC](/docs/foundations/controllers/mpc) · [双臂协同阻抗与内力沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox)

### 5.2 已核实一手参考文献 \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
