---
title: "双臂协同阻抗控制与内力分配仿真沙盒"
sidebar_label: "双臂阻抗与内力沙盒"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
description: "基于纯 Python 3 标准库的 6-DoF 双臂协同阻抗控制与内力分配仿真沙盒：抓取矩阵对偶、特征长度加权伪逆与 m/mm 单位缩放不变性、零空间内力钳位、单侧摩擦锥滑移及 5 组可复现实验。"
---

import BimanualImpedancePlayground from '@site/src/components/docs/practices/BimanualImpedancePlayground';

# 双臂协同阻抗控制与内力分配仿真沙盒

在 [VLA 第 15 章：双臂协同操作与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) 与 [6. 阻抗与力控](/docs/foundations/controllers/impedance-force-control) 中，我们推导了双臂闭链抓取矩阵 $\mathbf{G}$、内力零空间正交分解与物体空间柔顺阻抗控制律。但只看方程很容易忽略四类决定工程成败的细节：

1. **为什么未加权伪逆会在 `m` 与 `mm` 单位制下给出截然不同的力分配？**（即 VLA 第 15 章 §8.4 习题 1。）
2. **区区 `2 mm` 的刚性从臂标定偏差，在独立位置 PD 控制下究竟会放大出多大的瞬态挤压尖峰？**
3. **如何在严格不扰动期望物体运动旋量 $\mathbf{w}_O^{\text{des}}$ 的前提下，把夹持内力安全钳位至 $f_{\text{int},\max}$？**
4. **当夹持力不足导致库伦静摩擦锥失守时，内力钳位本身能否防滑？加上防滑自适应增压救援后又会滑移多少毫米？**

为此，本实战在 [`codes/practices/robot-arm/bimanual-impedance-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/bimanual-impedance-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / MuJoCo / NumPy）的 `500 Hz` 6-DoF 双臂协同搬运仿真沙盒，配套 11 项确定性 `unittest` 单测与 5 组可复现实验。

:::note[验证边界与参数来源声明]
本沙盒为**纯 CPU 6-DoF 刚体箱体与双抓取点力学仿真**，仅用于验证抓取矩阵对偶、特征长度加权伪逆与单位缩放不变性、物体空间柔顺阻抗吸收标定误差、零空间内力钳位以及单侧法向接触/库伦静摩擦锥滑移判据。它**不能替代**多刚体关节动力学仿真（如 MuJoCo / Isaac Lab）、双臂逆运动学与奇异位形规划、真实六维力传感器噪声辨识、可变形物体接触力学或真机硬件安全急停/STO 验收。

在预设参数中，仅默认箱体边长 `0.4 m` 及抓取点偏移 $\mathbf{r}_L = (-0.2, 0, 0)^\top\text{ m}$、$\mathbf{r}_R = (0.2, 0, 0)^\top\text{ m}$、$\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$ 对齐站内 [VLA 第 15 章 §8.4 习题 1](/docs/foundations/vla/bimanual-and-loco-manipulation#exercises)；其余质量、摩擦系数、控制增益、力上限、滑移阈值、外力脉冲与从臂偏移均显式声明为**理想化示例参数**（非真机标定值）。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用仓库内 [`lipm-capture-point-sandbox`](/docs/practices/humanoid/balance-control/lipm-sandbox) 与 [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) 的扁平纯标准库范式，沙盒由 5 个 Python 源文件与 1 套零依赖单测构成：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>matrix / slip / overlimit / disturbance / duality CLI"]
    SIM["simulation.py<br/>500 Hz RK4 6-DoF 刚体 + 外力/偏移扰动 + JSONL trace"]
    CTRL["controller.py<br/>rigid_independent / impedance_unprotected / impedance_protected"]
    MECH["mechanics.py<br/>抓取矩阵 G / 权重 W / G_W^+ / 零空间 / 接触与摩擦锥"]
    LA["linalg.py<br/>纯 Python 稠密矩阵 / skew / 高斯消元 / SO(3) exp & log"]
    TEST["tests/test_bimanual_sandbox.py<br/>11 项零依赖确定性 unittest（含 AST 审计）"]

    CLI --> SIM
    CLI --> MECH
    SIM -->|"位姿 / 速度 / 轨迹与从臂偏移"| CTRL
    CTRL -->|"12D 旋量指令 f_cmd = f_mot + alpha*f_int"| SIM
    SIM -->|"单侧接触与库伦摩擦锥评估"| MECH
    CTRL --> MECH
    MECH --> LA
    CTRL --> LA
    SIM --> LA
    TEST -.->|"回归断言"| CLI
    TEST -.->|"回归断言"| SIM
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `linalg.py` | 3D/6D/12D 稠密矩阵运算、反对称叉积矩阵 `[r]_x`、列主元高斯消元求解与求逆、`SO(3)` exp/log 映射（含小角泰勒与近 $\pi$ 分支）及正交重投影 | `skew`、`solve`、`inv`、`so3_exp`、`so3_log`、`orthonormalize_so3` |
| `mechanics.py` | 6-DoF 刚体箱体参数、抓取矩阵 $\mathbf{G}$、特征长度权重 $\mathbf{W}$、加权右伪逆 $\mathbf{G}_W^+$、零空间投影、功率守恒校验与单侧接触/库伦摩擦锥模型 | `BimanualParams`、`build_grasp_matrix`、`build_weight_matrix`、`weighted_right_pseudoinverse`、`evaluate_contact` |
| `controller.py` | 三种对比控制模式（刚性独立 PD 基线、无钳位物体空间阻抗、零空间钳位与可选防滑自适应增压救援阻抗） | `ControllerConfig`、`ControlOutput`、`BimanualController` |
| `simulation.py` | `500 Hz` 确定性 RK4 刚体牛顿-欧拉动力学、五次最小加加速度轨迹、pad 滑移位移累积、外力脉冲/从臂偏移注入与可选 JSONL 轨迹导出 | `DisturbanceEvent`、`BiasEvent`、`SimulationConfig`、`run_simulation` |
| `run_sandbox.py` | 一键复现 5 组实验（支持 `--experiment {matrix,slip,overlimit,disturbance,duality,all}`、`--json`、`--trace-out`） | `run_duality_and_scaling`、`main` |
| `tests/test_bimanual_sandbox.py` | AST 零外部依赖审计、线性代数与 `SO(3)` 往返、对偶与单位缩放不变性、单侧接触分离与 5 组场景回归断言、比特级确定性与 CLI 导出校验 | `TestPureStdlib`、`TestLinalgAndSO3`、`TestGraspDualityAndScaling`、`TestSimulationScenarios` |

### 1.1 理想化示例参数与坐标约定 \{#params-and-frames}

沙盒采用右手坐标系（$+z$ 竖直向上，$g = 9.81\text{ m/s}^2$）。物体坐标系 $\{O\}$ 固连于均匀立方体箱体质心，左右抓取坐标系 $\{L\}, \{R\}$ 初始与 $\{O\}$ 姿态对齐（$\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$）。向箱体内部施压的单位法向定义为 $\mathbf{n}_L = (+1, 0, 0)^\top$、$\mathbf{n}_R = (-1, 0, 0)^\top$。

| 参数 | 默认值 | 来源性质 |
| :--- | :---: | :--- |
| 箱体尺寸 `size_xyz` (m) | `(0.4, 0.4, 0.4)` | 对齐 VLA 第 15 章 §8.4 习题 1 |
| 抓取点偏移 `r_left` / `r_right` (m) | `(-0.2, 0, 0)` / `(0.2, 0, 0)` | 对齐 VLA 第 15 章 §8.4 习题 1 |
| 特征长度 `char_length_m` (m) | `0.2` | 半箱宽 `l_c` |
| 箱体质量 `mass_kg` (kg) | `2.0` | 理想化示例参数（$mg = 19.62\text{ N}$） |
| 静摩擦系数 `mu_static` / 动摩擦比 `mu_kinetic_ratio` | `0.50` / `0.85`（即 $\mu_k = 0.425$） | 理想化示例参数 |
| 单臂法向安全上限 `f_int_max_n` (N) | `60.0` | 理想化示例参数 |
| 脱落判据 `max_slip_m` (m) / `drop_z_margin_m` (m) | `0.030` / `0.15` | 理想化示例参数 |
| 仿真步长 `dt_s` (s) / 总时长 `duration_s` (s) | `0.002`（`500 Hz`）/ `2.5` | 理想化示例参数 |
| 搬运轨迹（五次最小加加速度，`1.5 s`） | `(0, 0, 0.50) → (0.35, 0.15, 0.70)` m | 理想化示例参数 |
| 刚性独立 PD 增益 `k_rigid_pos` / `d_rigid_pos` | `80000 N/m` / `400 N·s/m` | 理想化示例参数 |
| 物体空间阻抗增益 `k_obj_pos` / `d_obj_pos` | `400 N/m` / `60 N·s/m` | 理想化示例参数 |
| 物体空间姿态增益 `k_obj_rot` / `d_obj_rot` | `18 N·m/rad` / `3 N·m·s/rad` | 理想化示例参数 |

### 1.2 交互式浏览器演示台：双臂协同阻抗与内力分配 \{#interactive-playground}

下方交互演示台在浏览器内以纯 TypeScript（零外部依赖）1:1 移植本沙盒的 5 个 Python 源文件（`linalg.py`、`mechanics.py`、`controller.py`、`simulation.py`、`run_sandbox.py`），支持在 7 组可复现预设之间一键切换，实时调整控制模式、防滑自适应增压开关 `adaptive_squeeze`、目标夹持内力 `f_grip_des_n`、法向安全上限 `f_int_max_n`、静摩擦系数 `mu_static`、从臂三维标定偏差与外部扰动力/力矩脉冲，并同步检视正面（`x–z`）受力矢量、双臂库伦静/动摩擦锥相图、三轨诊断时序图以及可折叠的“抓取对偶与 `m/mm` 缩放不变性”实时校验表。

<BimanualImpedancePlayground />

**浏览器代理与 Python 源码对照边界**（核对 `codes/practices/robot-arm/bimanual-impedance-sandbox/`）：

- **严格数值对齐的核心模型**：6-DoF 刚体牛顿-欧拉 `500 Hz` RK4 积分、`SO(3)` `exp`/`log` 与 Gram-Schmidt 重投影、抓取矩阵 $\mathbf{G}$、特征长度加权伪逆 $\mathbf{G}_W^+$、零空间投影矩阵 $\mathbf{N}$、单侧法向受拉分离与库伦静/动摩擦锥滑移制动判据、三种控制模式及 `adaptive_squeeze` 限速增压均与 Python 源码逐项镜像；以 `node --experimental-strip-types` 与 `python3 run_sandbox.py --experiment all --json` 核对全部 17 行场景矩阵，所有整值状态与停机拍号一致，浮点指标最大绝对误差不超过 $8 \times 10^{-13}$，`runDualityAndScaling()` 对偶残差与纯 $M_z$ 载荷 `50% / 50%` 分配一致。
- **有意识保留的交互与边界差异**：浏览器端仅在当前页面内存维护回放轨迹数组，不读写本地文件系统 JSONL trace；控制面板暴露的 `mu_static` 滑块仅修改物理环境真值摩擦系数，控制器内部的 `mu_estimate` 仍固定为 Python 默认值 `0.50`（用于观察摩擦模型失配下的防滑裕度边界）；外部扰动与从臂偏移默认沿用对应场景的作用时间窗（如 `[0.5, 0.8) s` 或 `[0.0, 2.5) s`），批量 17 行矩阵对照与 11 项回归单测仍以 Python CLI 为准。

## 2. 核心力学推导与约束方程 \{#math-and-constraints}

### 2.1 抓取矩阵对偶与功率守恒 \{#grasp-duality}

采用“线力在前、力矩在后”的旋量排序，将左右两臂施加于抓取点的 6 维力旋量堆叠为 $\mathbf{f}_c = [\mathbf{f}_L^\top, \boldsymbol{\tau}_L^\top, \mathbf{f}_R^\top, \boldsymbol{\tau}_R^\top]^\top \in \mathbb{R}^{12}$。抓取矩阵 $\mathbf{G} = [\mathbf{G}_L, \mathbf{G}_R] \in \mathbb{R}^{6 \times 12}$ 映射接触力旋量到物体原点净外力旋量 $\mathbf{w}_O$，并与速度映射严格互为转置：

$$
\begin{equation}\label{eq:bimanual-sim-grasp}
\mathbf{G}_i = \begin{bmatrix} \mathbf{R}_{Oi} & \mathbf{0}_{3\times 3} \\ [\mathbf{r}_i]_\times \mathbf{R}_{Oi} & \mathbf{R}_{Oi} \end{bmatrix},
\qquad
\mathbf{w}_O = \mathbf{G}\,\mathbf{f}_c,
\qquad
\mathbf{V}_c = \mathbf{G}^\top \mathbf{V}_O
\end{equation}
$$

由此直接导出功率守恒恒等式 $\mathbf{f}_c^\top \mathbf{V}_c = \mathbf{f}_c^\top (\mathbf{G}^\top \mathbf{V}_O) = (\mathbf{G}\mathbf{f}_c)^\top \mathbf{V}_O = \mathbf{w}_O^\top \mathbf{V}_O$，沙盒在 `power_conservation_error()` 中直接断言其残差处于浮点舍入量级。

### 2.2 特征长度加权伪逆与内力零空间分解 \{#weighted-nullspace}

对于满行秩的 $\mathbf{G} \in \mathbb{R}^{6 \times 12}$，直接取未加权单位阵 $\mathbf{W} = \mathbf{I}_{12}$ 会混淆牛顿（`N`）与牛·米（`N·m`）的量纲。引入特征长度 $l_c > 0$（默认取半箱宽 `0.2 m`）构造对称正定归一化权重矩阵：

$$
\begin{equation}\label{eq:bimanual-sim-weight}
\mathbf{W} = \operatorname{diag}\!\bigl(1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2},\, 1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2}\bigr)
\end{equation}
$$

使得二次型代价 $\mathbf{f}_c^\top \mathbf{W} \mathbf{f}_c = \sum_i (\|\mathbf{f}_i\|_2^2 + \|\boldsymbol{\tau}_i / l_c\|_2^2)$ 各项统一具备 `[N²]` 量纲。令加权右伪逆为 $\mathbf{G}_W^+ = \mathbf{W}^{-1}\mathbf{G}^\top(\mathbf{G}\mathbf{W}^{-1}\mathbf{G}^\top)^{-1}$，任意期望运动旋量 $\mathbf{w}_O^{\text{des}}$ 与期望内力参考 $\boldsymbol{\eta} \in \mathbb{R}^{12}$ 正交分解为：

$$
\begin{equation}\label{eq:bimanual-sim-nullspace}
\mathbf{f}_c = \underbrace{\mathbf{G}_W^+ \mathbf{w}_O^{\text{des}}}_{\mathbf{f}_{\text{mot}}}
+ \underbrace{\bigl(\mathbf{I}_{12} - \mathbf{G}_W^+ \mathbf{G}\bigr)\boldsymbol{\eta}}_{\mathbf{f}_{\text{int}}},
\qquad
\mathbf{G}\,\mathbf{f}_{\text{int}} = \mathbf{0}_6,
\qquad
\mathbf{f}_{\text{mot}}^\top \mathbf{W}\,\mathbf{f}_{\text{int}} = 0
\end{equation}
$$

当长度单位由 `m` 缩放为 `mm`（系数 $s = 1000$，记 $\mathbf{S} = \operatorname{diag}(1,1,1,s,s,s)$、$\mathbf{S}_{12} = \operatorname{diag}(\mathbf{S}, \mathbf{S})$）时，有 $\mathbf{G}' = \mathbf{S}\mathbf{G}\mathbf{S}_{12}^{-1}$ 且 $\mathbf{W}' = \mathbf{S}_{12}^{-1}\mathbf{W}\mathbf{S}_{12}^{-1}$，代入式 $\eqref{eq:bimanual-sim-nullspace}$ 严格满足 $\mathbf{G}_{W'}'^+ \mathbf{w}_O' = \mathbf{S}_{12}(\mathbf{G}_W^+ \mathbf{w}_O)$ 与 $\mathbf{N}_{W'}'(\mathbf{S}_{12}\boldsymbol{\eta}) = \mathbf{S}_{12}(\mathbf{N}_W \boldsymbol{\eta})$，物理力与力矩分配**严格单位缩放不变**。而在 $\mathbf{r}_L = (-l_c, 0, 0)^\top$、$\mathbf{r}_R = (l_c, 0, 0)^\top$ 的纯绕 $z$ 轴力矩加载 $\mathbf{w}_O = [0,0,0,0,0,M_z]^\top$ 下，力偶贡献与手腕力矩贡献精确按 `50% / 50%` 对分。

### 2.3 物体空间柔顺阻抗与零空间安全钳位 \{#impedance-and-clamp}

姿态误差在 $\mathrm{SO}(3)$ 李代数上定义。记旋转矩阵指数映射（Rodrigues 公式）与对数映射为：

$$
\begin{equation}\label{eq:bimanual-sim-so3}
\mathbf{e}_R = \operatorname{log}\!\bigl(\mathbf{R}_{WO}^\top \mathbf{R}_{WO}^{\text{des}}\bigr)^{\vee} \in \mathbb{R}^3,
\qquad
\dot{\mathbf{R}}_{WO} = \mathbf{R}_{WO}\,[\boldsymbol{\omega}_O]_\times
\end{equation}
$$

物体空间期望净力旋量综合柔顺弹簧阻尼与牛顿-欧拉重力/惯性前馈：

$$
\begin{equation}\label{eq:bimanual-sim-impedance}
\mathbf{w}_O^{\text{des}} =
\begin{bmatrix}
\mathbf{K}_p\,\mathbf{e}_p + \mathbf{D}_p\,\dot{\mathbf{e}}_p + {}^{\{O\}}\mathbf{R}_{W}\,m\bigl(\mathbf{a}_{W}^{\text{des}} - \mathbf{g}_W\bigr) \\
\mathbf{K}_r\,\mathbf{e}_R + \mathbf{D}_r\,\bigl(\boldsymbol{\omega}_O^{\text{des}} - \boldsymbol{\omega}_O\bigr) + \mathbf{I}_O \dot{\boldsymbol{\omega}}_O^{\text{des}} + \boldsymbol{\omega}_O \times (\mathbf{I}_O \boldsymbol{\omega}_O)
\end{bmatrix}
\end{equation}
$$

在 `impedance_protected` 模式下，安全护栏**仅对零空间内力向量 $\mathbf{f}_{\text{int}}^{\text{raw}}$ 乘以标量缩放因子 $\alpha \in [0, 1]$**：

$$
\begin{equation}\label{eq:bimanual-sim-clamp}
\mathbf{f}_c = \mathbf{f}_{\text{mot}} + \alpha\,\mathbf{f}_{\text{int}}^{\text{raw}},
\qquad
\alpha = \min_{i \in \{L, R\},\, f_{n,i}^{\text{int}} > 0}
\left(1,\; \frac{f_{\text{int},\max}}{f_{n,i}^{\text{int}}},\; \frac{\max(0,\, f_{\text{int},\max} - f_{n,i}^{\text{mot}})}{f_{n,i}^{\text{int}}}\right)
\end{equation}
$$

因为 $\mathbf{G}(\alpha\,\mathbf{f}_{\text{int}}^{\text{raw}}) = \alpha\,\mathbf{G}\mathbf{f}_{\text{int}}^{\text{raw}} = \mathbf{0}_6$，式 $\eqref{eq:bimanual-sim-clamp}$ 在把单臂法向夹持力严格压在 $f_{\text{int},\max}$ 以内的同时，**零误差保留期望物体运动旋量 $\mathbf{w}_O^{\text{des}}$**。

当额外启用 `adaptive_squeeze=True` 时，控制器逐拍监测切向利用率 $\eta_i = \|\mathbf{f}_{t,i}\|_2 / (\hat{\mu} f_{n,i})$；一旦 $\eta_i > 0.85$ 或 $f_{n,i} \le 0$，即以安全系数 `1.25` 计算所需法向压紧力并受 `f_int_max_n` 与 `500 N/s` 升力速率限制平滑增压（模拟局部触觉防滑闭环）。

### 2.4 单侧法向接触与库伦静摩擦锥滑移模型 \{#contact-and-friction}

平垫夹爪无法对箱体施加拉力。设第 $i$ 臂指令力在抓取系下的法向压紧分量为 $f_{n,i} = \mathbf{f}_i \cdot \mathbf{n}_i$、切向分量为 $\mathbf{f}_{t,i} = \mathbf{f}_i - f_{n,i}\mathbf{n}_i$，则单侧接触与库伦静/动摩擦锥判据为：

$$
\begin{equation}\label{eq:bimanual-sim-friction}
f_{n,i} > 0,
\qquad
\|\mathbf{f}_{t,i}\|_2 \le \mu_s f_{n,i}
\quad\text{（打滑后切向力钳位至 }\mu_k f_{n,i}\text{）}
\end{equation}
$$

- **受拉分离**（$f_{n,i} \le 0$）：标记 `separated = True`，该臂实际传递力旋量置零，箱体在重力下加速下坠并累计滑移。
- **静摩擦失守**（$\|\mathbf{f}_{t,i}\|_2 > \mu_s f_{n,i}$）：标记 `friction_violated = True`，传递到箱体的切向力被钳位至动摩擦 $\mu_k f_{n,i}$，差额力驱动等效半质量 $m_{\text{eff}} = m/2$ 上的接触垫滑移速度与位移累积；一旦法向力提升使切向恢复裕度，可用剩余动摩擦制动滑移速度直至重新粘着（re-stick）。
- **边界说明**：本模型检查平动库伦静摩擦锥与单侧法向分离，未将扭转/自旋软指摩擦椭圆纳入判据。

## 3. 控制模式对比与仿真闭环架构 \{#control-modes}

| 控制模式 | 位置误差处理 | 内力分配与钳位 | 防滑增压救援 |
| :--- | :--- | :--- | :--- |
| `rigid_independent` | 左右臂各自以高刚度（`80000 N/m`）独立追踪期望抓取点，从臂标定偏差直接变为闭链挤压/拉扯力 | 无零空间分解，叠加名义预紧力 `f_grip_des_n`，无上限钳位 | 无 |
| `impedance_unprotected` | 物体空间柔顺阻抗（`400 N/m`），从臂偏差仅以 `0.5 * bias` 表现为柔和的物体均值位姿偏移 | 特征长度加权伪逆 $\mathbf{G}_W^+$ + 零空间投影，但**无 $f_{\text{int},\max}$ 钳位** | 无 |
| `impedance_protected` | 同上（物体空间柔顺阻抗 + `SO(3)` 姿态误差 + 牛顿-欧拉前馈） | 式 $\eqref{eq:bimanual-sim-clamp}$ 零空间缩放钳位，确保 $f_{n,i} \le f_{\text{int},\max}$ 且 $\mathbf{G}\mathbf{f}_{\text{int}} = \mathbf{0}$ | 可选 `adaptive_squeeze=True` |

```mermaid
flowchart TD
    TRAJ["五次最小加加速度轨迹 + 外力脉冲 + 从臂偏移"] --> CTRL["BimanualController.compute()"]
    CTRL -->|"12D 指令旋量 f_cmd"| CONT["evaluate_contact()<br/>单侧受拉检查 + 库伦静/动摩擦锥"]
    CONT -->|"f_n <= 0"| SEP["分离：传递旋量置零 + 自由落体滑移累积"]
    CONT -->|"f_t > mu_s * f_n"| SLIP["打滑：切向钳位 mu_k * f_n + 滑移位移累积"]
    CONT -->|"粘着"| STICK["无损传递 f_cmd（滑移若存在则动摩擦制动）"]
    SEP --> RK4["500 Hz RK4 6-DoF 牛顿-欧拉步进 + SO(3) Gram-Schmidt 正交化"]
    SLIP --> RK4
    STICK --> RK4
    RK4 --> STOP{"slip >= 0.030 m 或 下坠超 0.15 m?"}
    STOP -->|"是"| DROP["标记 dropped=True 并终止"]
    STOP -->|"否"| NEXT["进入下一拍（可选写 JSONL trace）"]
```

## 4. 实测验证结果（纯 CPU） \{#experiments}

以下命令均在本轮于 `codes/practices/robot-arm/bimanual-impedance-sandbox/` 以 **Python 3.14.5**（纯 CPU，零外部依赖）真实执行。

### 4.1 确定性单元测试 \{#unit-tests}

```text
test_duality_nullspace_power_and_unit_invariance (test_bimanual_sandbox.TestGraspDualityAndScaling.test_duality_nullspace_power_and_unit_invariance) ... ok
test_unilateral_contact_and_friction_cone (test_bimanual_sandbox.TestGraspDualityAndScaling.test_unilateral_contact_and_friction_cone) ... ok
test_skew_solve_and_inv (test_bimanual_sandbox.TestLinalgAndSO3.test_skew_solve_and_inv) ... ok
test_so3_exp_log_round_trip (test_bimanual_sandbox.TestLinalgAndSO3.test_so3_exp_log_round_trip) ... ok
test_zero_third_party_dependencies (test_bimanual_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok
test_determinism_and_cli_json_jsonl_export (test_bimanual_sandbox.TestSimulationScenarios.test_determinism_and_cli_json_jsonl_export) ... ok
test_disturbance_and_slave_offset_recovery (test_bimanual_sandbox.TestSimulationScenarios.test_disturbance_and_slave_offset_recovery) ... ok
test_low_grip_slip_and_adaptive_rescue (test_bimanual_sandbox.TestSimulationScenarios.test_low_grip_slip_and_adaptive_rescue) ... ok
test_nominal_zero_slip_zero_overlimit (test_bimanual_sandbox.TestSimulationScenarios.test_nominal_zero_slip_zero_overlimit) ... ok
test_overlimit_excess_grip_and_2mm_bias (test_bimanual_sandbox.TestSimulationScenarios.test_overlimit_excess_grip_and_2mm_bias) ... ok
test_tensile_separation_drops_object (test_bimanual_sandbox.TestSimulationScenarios.test_tensile_separation_drops_object) ... ok

----------------------------------------------------------------------
Ran 11 tests in 1.612s

OK
```

### 4.2 五组实验对照结果 \{#experiment-results}

直接摘自 `python3 run_sandbox.py --experiment all` 的真实标准输出：

```text
=== Scenario Matrix ===
case                 | mode                  | adapt | drop  | reason        | slip_t | slip_m | sep   | ovl   | clamp | max_fn | max_fint | util   | max_err_m | end_err_m
---------------------+-----------------------+-------+-------+---------------+--------+--------+-------+-------+-------+--------+----------+--------+-----------+----------
nominal              | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 0.00     | 0.606  | 0.00108   | 0.00000  
nominal              | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
nominal              | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
slip_low_grip        | rigid_independent     | False | True  | slip_exceeded | 17     | 0.0364 | False | False | 0     | 12.19  | 0.00     | 45.009 | 0.00274   | 0.00274  
slip_low_grip        | impedance_unprotected | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_low_grip        | impedance_protected   | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_rescue          | impedance_protected   | True  | False | ok            | 15     | 0.0061 | False | False | 0     | 27.90  | 27.00    | 1.509  | 0.00186   | 0.00000  
overlimit_cmd_95n    | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 0.00     | 0.220  | 0.00108   | 0.00000  
overlimit_cmd_95n    | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 95.00    | 0.220  | 0.00109   | 0.00000  
overlimit_cmd_95n    | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 1250  | 60.00  | 60.00    | 0.355  | 0.00109   | 0.00000  
overlimit_bias_2mm   | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 195.00 | 0.00     | 0.561  | 0.00105   | 0.00100  
overlimit_bias_2mm   | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
overlimit_bias_2mm   | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
tensile_separation   | rigid_independent     | False | True  | slip_exceeded | 14     | 0.0374 | True  | False | 0     | 0.32   | 0.00     | inf    | 0.00385   | 0.00385  
disturbance_recovery | rigid_independent     | False | False | ok            | 2      | 0.0020 | False | True  | 0     | 194.31 | 0.00     | 1.800  | 0.00150   | 0.00150  
disturbance_recovery | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  
disturbance_recovery | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  

=== Duality & Unit Scaling Invariance (VLA Ch.15 Ex.1) ===
weighting     | right_inv_err | null_res | w_ortho  | power_err | m_vs_mm_mot | m_vs_mm_int | invariant
--------------+---------------+----------+----------+-----------+-------------+-------------+----------
unweighted_I  | 1.57e-16      | 2.22e-16 | 1.32e-16 | 0.00e+00  | 4.81e+00    | 3.85e+00    | False    
char_length_W | 0.00e+00      | 1.11e-16 | 0.00e+00 | 0.00e+00  | 0.00e+00    | 5.55e-17    | True     
projector_idempotence_err: 0.00e+00
pure_mz_split: force_moment=0.5000 N*m, wrist_torque=0.5000 N*m
```

关键工程洞察（均直接对应上述实测输出）：

1. **`nominal`**（常规搬运，`35 N` 预紧）：三种模式均零滑落、零分离、零超限，稳态终点误差 `0.00000 m`，摩擦利用率峰值 `0.606 < 1.0`。
2. **`slip_low_grip` 与 `slip_rescue`**（`12 N` 夹持力不足）：仅靠 `9.81 N` 重力分享就需要至少 `19.62 N` 法向力（$\mu_s = 0.50$）。三种未开启防滑增压的模式均触发滑移掉落（`slip_exceeded`；其中 `rigid_independent` 因在箱体下坠时施加大刚度垂直剪切力而呈现 `util = 45.009` 并于 `17` 拍、下坠仅 `0.00274 m` 时垫面滑移超 `0.030 m` 终止）；开启 `adaptive_squeeze=True` 的 `slip_rescue` 在 `15` 拍（`30 ms`）内将压紧力平滑升至 `27.00 N`（峰值法向力 `27.90 N`），在接触垫微滑 `0.0061 m` 后稳稳刹住并完成搬运（`end_err_m = 0.00000 m`）。
3. **`overlimit_cmd_95n`**（指令内力超限）：`rigid_independent` 与 `impedance_unprotected` 均输出 `95.90 N`（触发 `ovl = True`）；`impedance_protected` 在全部 `1250` 拍内由式 $\eqref{eq:bimanual-sim-clamp}$ 精确钳位至 `60.00 N`（`ovl = False`），终点误差仍为 `0.00000 m`。
4. **`overlimit_bias_2mm` 与 `tensile_separation`**（`2 mm` 刚性标定偏差）：向内 `2 mm` 偏差下，`rigid_independent` 产生高达 `195.00 N` 的瞬态冲击挤压尖峰（`ovl = True`，远超稳态 `115 N`）；两种物体空间阻抗模式则将该偏差柔顺吸收，法向力保持 `35.90 N`（`ovl = False`），终点偏移 `0.00100 m` 恰为 `2 mm` 的一半。当零预紧力遭遇向外 `2 mm` 偏差（`tensile_separation`）时，单侧受拉立即分离（`sep = True`、`util = inf`），箱体滑落。
5. **`disturbance_recovery`**（外力脉冲 + 从臂阶跃偏移）：`0.5–0.8 s` 施加 `(0, 10, -6) N` 与 `0.8 N·m` 扰动并叠加 `(-2, 2, -1) mm` 从臂偏移。`rigid_independent` 瞬态峰值达 `194.31 N` 并产生 `2` 拍微滑（`util = 1.800`）；`impedance_protected` 允许 `0.02555 m` 柔顺退让吸收冲击，全程保持 `max_fn = 35.93 N`、`util = 0.885`、零滑落零超限，扰动撤除后精准收敛至 `0.00150 m`（恰好等于 `3 mm` 偏移向量模长的一半）。
6. **`duality_and_scaling`**（VLA 第 15 章习题 1）：未加权 $\mathbf{W} = \mathbf{I}_{12}$ 虽然在固定单位下满足零空间正交与功率守恒，但把 `m` 改为 `mm` 后运动分配与内力分配最大偏差分别达 `4.81` 与 `3.85`（`invariant = False`）；而特征长度加权 $\mathbf{W}$ 在 `m` 与 `mm` 间运动分配差为 `0.00e+00`、内力分配差为 `5.55e-17`（`invariant = True`），纯 $M_z$ 载荷下力偶与手腕力矩严格按 `0.5000 / 0.5000 N·m` 平分。

## 5. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/robot-arm/bimanual-impedance-sandbox

# 1. 运行全部 11 项确定性单元测试（含 AST 零外部依赖审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 组实验（场景矩阵 + 抓取对偶与 m/mm 缩放不变性）
python3 run_sandbox.py --experiment all

# 3. 单独导出某组实验的 JSON 结构化结果
python3 run_sandbox.py --experiment duality --json
python3 run_sandbox.py --experiment overlimit --json

# 4. 导出低夹持力自适应防滑救援的逐拍 JSONL 轨迹
python3 run_sandbox.py --trace-out outputs/slip_rescue.jsonl \
  --mode impedance_protected --f-grip 12.0 --adaptive
```

导出的每行 JSONL 记录包含 `tick`、`t`、`pos_x`/`pos_y`/`pos_z`、`des_x`/`des_y`/`des_z`、`pos_err_m`、`fn_left_n`/`fn_right_n`、`ft_left_n`/`ft_right_n`、`util_max`、`slip_disp_m`、`separated`、`clamped`、`clamp_alpha` 与 `f_grip_state_n`，可直接用 Python/Matplotlib 绘制夹持力爬坡与滑移刹停曲线。

## 6. 关联阅读与下一步 \{#references}

- [VLA 第 15 章：双臂协同操作与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation)（§2 闭链力学推导与 §8.4 习题 1）
- [6. 阻抗与力控](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox)
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（协议契约、硬安全围栏与 `UNKNOWN_STATE` 隔离）
- [LIPM + Capture Point 抗推平衡仿真沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)（同款纯标准库控制沙盒）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
