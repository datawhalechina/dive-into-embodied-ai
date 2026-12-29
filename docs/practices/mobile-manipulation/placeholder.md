---
title: "移动操作"
sidebar_position: 1
displayed_sidebar: practicesMobileManipulationSidebar
description: "移动操作方向总览：串联自主建图导航（SLAM + Nav2）、视觉语言导航（VLN）、全身导航-操作耦合运动学、RUA 长程任务编排与确定性安全门禁全链路。"
---

# 移动操作

固定底座机械臂的工作空间被局限在安装点周围的一张桌面以内，而纯移动底盘或腿足机器人只能改变自身位姿、无法主动改造物理世界。**移动操作（Mobile Manipulation）** 将“到达目标区域”与“和环境发生受控物理交互”合二为一，是家庭服务、仓储物流、实验室巡检与通用人形机器人的核心落地形态。

但移动操作绝非“把导航脚本和抓取脚本顺序拼接”。它是一个典型的**强耦合系统工程问题**：底盘定位偏差会沿外参链直接放大为末端抓取误差；底盘与机械臂的惯性耦合、重心偏移与包络变化会直接影响启停稳定性；长程跨房间任务同时面对局部可观测、非幂等物理接触以及慢速语义推理与快速闭环控制的时间尺度矛盾。本总览页串联站内导航、视觉语言导航（VLN）、协同操作、全身耦合控制与 RUA 长程编排能力，提供统一架构视图与学习入口。

## 1. 技术全景：四层能力演进 \{#architecture}

```mermaid
flowchart TB
    L1["L1 几何建图与自主导航：SLAM Toolbox · AMCL · Costmap · Nav2"]
    L2["L2 视觉语言导航（VLN）：语义地图 · 开放词表定位 · VLM / SmolVLA 跨房间探索"]
    L3["L3 停靠与协同抓取：IRM 逆可达性图 · 局部视觉伺服 · MoveIt 2 / ACT / VLA"]
    L4["L4 全身控制与 RUA 长程编排：Whole-Body IK / MPC / RL · 确定性 Harness · Temporal Verifier"]
    SAFE["底层安全与实时边界：帧龄/残差门禁 · 单写者串行 · 阻抗/限速 · 免节流急停/STO"]

    L1 -->|"map → odom → base_link 与安全路径"| L2
    L2 -->|"目标语义定位与候选接近区域"| L3
    L3 -->|"可达停靠位姿、抓取与收臂搬运原语"| L4
    L4 -.->|"长程子目标与异常重规划"| L2
    SAFE -.->|"逐层硬约束与独立证据核验"| L1
    SAFE -.->|"逐层硬约束与独立证据核验"| L3
    SAFE -.->|"逐层硬约束与独立证据核验"| L4
```

| 能力层级 | 核心输入 → 输出 | 要解决的核心矛盾 |
| :--- | :--- | :--- |
| **L1 几何建图与自主导航** | LiDAR / 深度 / IMU / 轮式里程计 → `map → odom → base_link` 与 `/cmd_vel` | 在动态障碍与漂移条件下稳定、无碰撞地从 A 点到 B 点 |
| **L2 视觉语言导航（VLN）** | 自然语言指令 + 机载视觉 → 语义前沿/航点或高层运动技能令牌 | 理解开放词表目标、空间关系与长指令，在未知或未见区域完成寻址与停靠 |
| **L3 停靠与协同抓取** | 目标三维位姿 + Costmap + 腕部/头部视觉 → 停靠位姿、抓取轨迹与搬运姿态 | 吸收全局定位残差、避免撞桌/奇异点，并稳健完成抓取、自检与收臂 |
| **L4 全身控制与 RUA 长程编排** | 多阶段任务目标 + 滑窗非特权观测 → 全身协调指令与可验证任务状态 | 兼顾边走边抓的动力学协调，以及慢推理下的契约校验、幂等执行与失败自恢复 |

## 2. 站内专题导航 \{#topics}

本方向由三篇递进实战专题组成，并直接衔接站内控制、感知、VLA、四足 Harness 与 RUA 沙盒模块：

| 阶段 | 专题 | 核心内容与工程关注点 | 配套理论 / 跨模块实战入口 |
| :--- | :--- | :--- | :--- |
| 1 | [建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder) | SLAM Toolbox 建图、AMCL 定位、三层 Costmap、Nav2 控制器（RPP / DWB / MPPI）与高频排错清单 | [ROS 2 教程](/docs/foundations/robotics-and-ros2/intro) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [MPC 控制器原理](/docs/foundations/controllers/mpc) |
| 2 | [视觉语言导航（VLN）实战](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) | ObjectNav / VLN-CE 任务形态、SR / SPL / NE / OSR 指标、分层 VLM 语义导航 vs 端到端/轻分层 VLA 路线对比 | [Petoi Quaddle VLA 数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data)（10 GB 显存复现前提）· [VLM 导读](/docs/foundations/vlm/intro) · [VLA 导读](/docs/foundations/vla/vla-intro) |
| 3 | [移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) | 逆可达性图（IRM）停靠规划、解耦分层 vs 全身协同对比、全链路外参对齐、收臂搬运与状态机异常分支 | [MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) · [ACT 双臂操作](/docs/practices/vla/act) · [π₀.₅ + RECAP](/docs/practices/vla/recap) · [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |

## 3. 全身导航-操作耦合 \{#whole-body-coupling}

移动操作一旦进入“够得着、抓得稳、走得顺”的真实物理约束阶段，底盘与机械臂就不再是彼此无关的两个子系统：底盘的平移和偏航直接改变机械臂末端位姿，手臂伸展改变整机扫掠包络与质心位置，接触反作用力又会沿运动链回传至底盘与轮胎/足端。

### 3.1 三种控制范式定性对比 \{#control-paradigms}

| 控制范式 | 决策与动作耦合方式 | 核心优势 | 主要局限与工程代价 | 典型适用场景 | 站内相关入口 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **解耦分层（Navigate → Dock → Manipulate）** | 按时序切分：Nav2/VLN 到达停稳并刹停底盘 → 局部视觉精定位 → 调用 MoveIt 2 或操作策略抓取 | 工程稳健、故障面隔离清晰、模块可独立回归与调试，能直接复用成熟导航与桌面操作栈 | 动作不连贯；在开门、拉抽屉、推车、长桌面拖拉等需要持续协同的任务中容易卡滞 | 首个移动操作闭环、定点取放、实验室快速验证 | [协同操作专题](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) · [ACT](/docs/practices/vla/act) |
| **全身优化（Whole-Body IK / MPC / QP）** | 将底盘速度与机械臂关节速度/力矩纳入同一雅可比模型、二次规划（QP）或滚动时域 MPC，显式施加限位、碰撞与稳定性约束 | 可动态借助底盘扩展手臂可达区、远离奇异点并平滑协调加速度；约束可显式审计与调参 | 依赖较准确的运动学/动力学模型与外参标定；在线求解、碰撞距离场与参数整定开销较高 | 开门/抽屉铰接体操作、狭窄空间避障伸手、边走边抓/拖拉 | [MPC 原理](/docs/foundations/controllers/mpc) · [阻抗与力控](/docs/foundations/controllers/impedance-force-control) |
| **联合策略（Whole-Body RL / VLA）** | 端到端或分层学习策略联合输出底盘运动与手臂目标（或输出低频潜变量动作交由高频全身控制器解码） | 可在复杂接触、未建模扰动与多自由度平衡场景下涌现自然协同，减少手工状态切换规则 | 状态与动作维数高、训练与安全包络验证成本高、可解释性较弱，通常需要大量仿真/真机数据与安全外壳约束 | 强扰动腿足/人形移动操作、开放世界多技能泛化（常与高频 WBC 分层配合） | [Unitree G1 GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) · [VLA 导读](/docs/foundations/vla/vla-intro) |

**工程演进建议**：从零落地移动操作时，建议先跑通**解耦分层 + 局部视觉伺服闭环**以验证外参链与状态机，再针对开门、拉拽或持续协同子任务引入全身 IK/QP/MPC；在腿足或人形等高自由度平台上，可进一步采用“上层 VLA 低频给意图 + 底层高频全身控制器保平衡”的分层路线（参考站内 [Unitree G1 全身控制拓展](/docs/practices/humanoid/unitree-g1/whole-body-extensions) 对 GR00T WBC / SONIC 的架构拆解）。

### 3.2 全身微分运动学公式与符号定义 \{#diff-kinematics}

对于承载 $n_a$ 自由度机械臂的平面移动底盘，取广义位形 $\mathbf{q} = [\mathbf{q}_b^\top,\, \mathbf{q}_a^\top]^\top \in \mathbb{R}^{n_b + n_a}$。以统一参考系（如 `map` 或 `odom`）表达末端六维旋量（线速度与角速度）$\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top,\, \boldsymbol{\omega}_{ee}^\top]^\top \in \mathbb{R}^6$，底盘与机械臂的**全身微分运动学耦合关系**为：

$$
\begin{equation}\label{eq:mm-diff-kinematics}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_b(\mathbf{q}) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix}
= \mathbf{J}_b(\mathbf{q})\,\boldsymbol{\nu}_b + \mathbf{J}_a(\mathbf{q})\,\dot{\mathbf{q}}_a,
\qquad
\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}(\mathbf{q}_b)
\end{equation}
$$

其中，平面底盘广义速度到末端参考系旋量的刚体雅可比 $\mathbf{J}_{\text{base}}(\mathbf{q})$ 与底盘运动学约束矩阵 $\mathbf{S}(\mathbf{q}_b)$（满足 $\dot{\mathbf{q}}_b = \mathbf{S}(\mathbf{q}_b)\boldsymbol{\nu}_b$）具体为：

$$
\mathbf{J}_{\text{base}}(\mathbf{q}) =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{omni}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{diff}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & 0 \\
\sin\theta_b & 0 \\
0 & 1
\end{bmatrix}
$$

机械臂子雅可比需由 `arm_base` 系旋转至与 $\dot{\mathbf{x}}_{ee}$ 相同的参考系：$\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}},\, \mathbf{R}_{\text{arm}}^{\text{map}}\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$（其中 $\mathbf{R}_{\text{arm}}^{\text{map}} = \mathbf{R}_{\text{base}}^{\text{map}}(\theta_b)\,\mathbf{R}_{\text{arm}}^{\text{base}}$ 将向量从 `arm_base` 映射至 `map`）。

式 $\eqref{eq:mm-diff-kinematics}$ 中各符号含义如下：

| 符号 | 维度 / 单位 | 物理含义 |
| :--- | :--- | :--- |
| $\mathbf{q} = [\mathbf{q}_b^\top, \mathbf{q}_a^\top]^\top$ | $\mathbb{R}^{n_b + n_a}$ | 全身广义位形：$\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ 为参考系下底盘位姿（$n_b = 3$，`m / m / rad`），$\mathbf{q}_a$ 为机械臂关节角（`rad` 或 `m`） |
| $n_a,\; m_b$ | 标量（正整数） | 机械臂独立关节数 $n_a$ 与底盘可控速度维数 $m_b$（全向底盘 $m_b = 3$，差速非完整底盘 $m_b = 2$） |
| $\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top, \boldsymbol{\omega}_{ee}^\top]^\top$ | $\mathbb{R}^6$（`m/s`, `rad/s`） | 统一参考系下的末端线速度 $\mathbf{v}_{ee}$ 与角速度 $\boldsymbol{\omega}_{ee}$ |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | 全身独立驱动速度向量 |
| $\boldsymbol{\nu}_b$ | $\mathbb{R}^{m_b}$（`m/s`, `rad/s`） | 机体系底盘速度指令：全向底盘为 $[v_x, v_y, \omega_z]^\top$，差速底盘为 $[v_x, \omega_z]^\top$ |
| $\dot{\mathbf{q}}_a$ | $\mathbb{R}^{n_a}$（`rad/s` 或 `m/s`） | 机械臂各关节速度向量 |
| $\mathbf{J}_{\text{wb}}(\mathbf{q})$ | $\mathbb{R}^{6 \times (m_b + n_a)}$ | 全身任务空间雅可比矩阵，拼接底盘与机械臂对末端旋量的贡献 |
| $\mathbf{J}_{\text{base}}(\mathbf{q})$ | $\mathbb{R}^{6 \times 3}$ | 底盘平面广义速度 $\dot{\mathbf{q}}_b$ 到末端旋量的刚体几何映射；$(x_{ee} - x_b,\, y_{ee} - y_b)$ 为底盘原点指向末端的水平力臂 |
| $\mathbf{S}(\mathbf{q}_b)$ | $\mathbb{R}^{3 \times m_b}$ | 底盘运动学约束矩阵：全向取 $\mathbf{S}_{\text{omni}}$，差速非完整底盘取 $\mathbf{S}_{\text{diff}}$（内生满足侧滑为零约束 $-\dot{x}_b\sin\theta_b + \dot{y}_b\cos\theta_b = 0$） |
| $\mathbf{J}_b(\mathbf{q}),\; \mathbf{J}_a(\mathbf{q})$ | $\mathbb{R}^{6 \times m_b},\; \mathbb{R}^{6 \times n_a}$ | 参考系下的底盘等价雅可比 $\mathbf{J}_b = \mathbf{J}_{\text{base}}\mathbf{S}$ 与机械臂雅可比 $\mathbf{J}_a$ |
| $\mathbf{R}_{\text{arm}}^{\text{map}},\; {}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathrm{SO}(3),\; \mathbb{R}^{6 \times n_a}$ | `arm_base` 至参考系的旋转矩阵，以及在 `arm_base` 系内计算的机械臂基础雅可比 |

**冗余分配直觉（加权阻尼最小二乘与 QP）**：由于 $m_b + n_a > 6$，式 $\eqref{eq:mm-diff-kinematics}$ 通常存在冗余解。工程上可通过正定对角权重矩阵 $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ 与阻尼系数 $\lambda > 0$ 最小化 $\frac{1}{2}\|\dot{\mathbf{x}}_{ee}^{\text{des}} - \mathbf{J}_{\text{wb}}\boldsymbol{\xi}\|_2^2 + \frac{\lambda^2}{2}\boldsymbol{\xi}^\top \mathbf{W}\boldsymbol{\xi}$，得到加权阻尼最小二乘解：

$$
\boldsymbol{\xi} = \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1}\dot{\mathbf{x}}_{ee}^{\text{des}}
$$

目标处于臂内舒适工作区时增大 $\mathbf{W}_b$（优先动轻快的机械臂而非沉重底盘）；手臂逼近关节限位或奇异构型时减小 $\mathbf{W}_b$（平滑引入底盘补偿）。实际生产控制器通常将上述目标改写为 **QP**，以硬约束形式同时保护底盘速度包络、关节限位、自碰撞与整机防倾翻边界。

### 3.3 外参坐标链与时间对齐 \{#extrinsic-chain}

移动操作必须把定位、感知与操作串联在一条几何与时间均严格一致的坐标链上：

```text
逻辑标定与感知闭环链：
map → odom → base_link → camera → arm_base → end_effector
```

按本教程齐次变换记号（下标为源坐标系，上标为目标坐标系，与 [RUA 第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 保持一致），末端全局位姿与目标相对臂基座的位姿分别由下式组合：

$$
\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{odom}}^{\text{map}}\,\mathbf{T}_{\text{base}}^{\text{odom}}\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a),
\qquad
\mathbf{T}_{\text{obj}}^{\text{arm}} = \bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\bigr)^{-1}\mathbf{T}_{\text{cam}}^{\text{base}}\,\mathbf{T}_{\text{obj}}^{\text{cam}}
$$

> **TF 单父树拓扑提醒**：在 ROS 2 `tf2` 中每个坐标系只能有一个父节点，因此逻辑标定链 `map → odom → base_link → camera → arm_base → end_effector` 反映的是**误差传递与联合标定顺序**；实际 `tf2` 树通常由 `base_link` 分别挂接头部/车身相机分支 `base_link → camera` 与机械臂分支 `base_link → arm_base → ... → end_effector`（若装有腕部手眼相机，则再增加 `end_effector → wrist_camera`）。

两条核心误差传播纪律：
1. **外参角误差随距离线性放大**：正如 [相机、LiDAR 与 IMU 外参与投影](/docs/foundations/perception/sensor-projection) 所述，固定偏航外参误差 $\delta$ 在距离 $d$ 处会造成约 $d\tan\delta$ 的横向偏移，必须在近、中、远多距离联合标定与复核。
2. **严禁忽略异频时间戳偏差**：底盘运动过程中，即使相机与里程计或关节编码器之间仅存在数十毫秒的固定延迟，也会把目标在世界系下“拖歪”（见 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation)）。所有观测必须保留原始采集时间戳 `t_stamp`，并用对应时刻的 `tf2` 插值查询变换。

### 3.4 IRM 停靠误差容限、收臂搬运与接触力控衔接 \{#irm-tuck-impedance}

1. **IRM 停靠误差容限与二次视觉伺服**：利用离线采样的**逆可达性图（Inverse Reachability Map, IRM）**反演既避开桌脚/障碍 Costmap、又让目标处于机械臂高可操作度区域的停靠集合 $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}})$。停靠域选型必须为定位残差留出缓冲裕度——如 [协同操作专题](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) 提示，常见 SLAM / AMCL 存在数厘米级偏差（该文以 `3–8 cm` 为典型工程警示量级；实际数值取决于传感器、地图质量与场地，非通用指标）。因此底盘停稳后**严禁按全局 `map` 坐标盲抓**，必须切换至头部或腕部相机的局部坐标系执行视觉重定位与伺服精调。
2. **收臂搬运（Tuck Arm）**：抓取成功自检（综合夹爪开口宽度、电机电流或腕部相机画面）后、重新启动底盘导航前，必须将手臂收拢至紧凑低质心的安全搬运姿态：一方面把实际扫掠包络压回 Nav2 Costmap 的 `footprint` 约束以内，防止转弯擦撞门框/货架；另一方面将负载质心拉回底盘支撑多边形内部，降低加减速倾翻风险。
3. **接触力控衔接（阻抗 / 导纳控制）**：推门、拉抽屉、擦拭或插接等任务会把环境反作用力直接传入机械臂与底盘。如 [控制器第 6 章：阻抗与力控](/docs/foundations/controllers/impedance-force-control) 所示，纯刚性位置控制在毫米级标定误差下即可诱发巨大冲击力。可力矩控制平台宜启用任务空间阻抗控制 $\mathbf{F} = \mathbf{K}_x(\mathbf{x}^* - \mathbf{x}) + \mathbf{D}_x(\dot{\mathbf{x}}^* - \dot{\mathbf{x}})$，经全身雅可比转置 $\boldsymbol{\tau}_{\text{wb}} = \mathbf{J}_{\text{wb}}^\top \mathbf{F}$ 分配力矩（同时钳位最大接触力与关节力矩）；仅开放速度/位置接口的轮式底盘或低成本机械臂，则应采用**导纳控制**（实测外力 → 虚拟质量-弹簧-阻尼 → 速度/位置修正）并配合 [视触觉与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) 中的滑移监测与力阈值保护。

## 4. Agentic 规划与 RUA 长程移动任务编排 \{#agentic-orchestration}

跨房间长程指令（例如“去厨房桌面确认杯子位置、安全抓起并送回客厅书桌”）同时涉及开放语义消歧、多阶段状态记忆、遮挡与漂移恢复以及不可逆物理接触。把此类任务直接塞进端到端单模型或朴素 `LLM → subprocess` 循环，极易因延迟抖动、缓存旧帧、重复派发或自证完成而失效。本节对齐站内 [RUA 理论第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 与 [端侧三频异步部署架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)，给出面向移动操作的编排蓝图。

### 4.1 RUA 长程移动任务编排架构图 \{#rua-architecture}

```mermaid
flowchart TB
    subgraph PLAN["低频语义规划层（Agent · 约 0.2–1 Hz，异步非阻塞）"]
        AGENT["LLM / VLM 任务规划器：子目标分解、语义消歧与异常裁决"]
        OFFLOAD["确定性 3D 感知卸载：像素反投影 / Tag 位姿 / IRM 停靠候选计算"]
    end

    subgraph HARNESS["确定性 Harness 与契约执行层（Persistent Kernel + robotd 隔离）"]
        QUEUE["单写者 FIFO 串行队列：idempotency_key 去重 + expected_state_version 乐观锁"]
        GATE["硬准入门禁：帧龄（含 None 闭锁）· 定位残差 · 工作空间/footprint · 副作用分级"]
        RATE["制动距离限速 · 加速度斜坡裁剪 · 阻抗/力矩钳位"]
    end

    subgraph VERIFY["独立时序评审层（Temporal Verifier）"]
        TV["双视角/双帧滑窗非特权 ObservationSummary：递增 seq · t_stamp · 位姿与夹持后置条件"]
    end

    subgraph EXEC["底层技能与高频执行层"]
        NAV["Nav2 几何导航 / 局部避障"]
        VLN["VLN 语义探索（如 Quaddle SmolVLA）"]
        MANIP["操作技能：MoveIt 2 / ACT / VLA + 收臂搬运"]
        CTRL["高频闭环：PD / 阻抗 / 导纳与底盘-臂驱动器"]
    end

    ESTOP["旁路免节流锁存急停 · Watchdog · 硬件 STO"]
    LOG["只读审计日志 Trace（JSONL：单调时间戳与拒收原因）"]

    AGENT -->|"带幂等键与版本锁的 MCP 工具调用"| QUEUE
    OFFLOAD -->|"结构化 3D 位姿与停靠区（禁止 VLM 心算外参）"| AGENT
    QUEUE --> GATE
    GATE -->|"前置校验通过"| RATE
    RATE --> NAV
    RATE --> VLN
    RATE --> MANIP
    NAV --> CTRL
    VLN --> CTRL
    MANIP --> CTRL
    CTRL -->|"不可变非特权状态快照（seq, t_stamp, version）"| TV
    TV -->|"CONTINUE：推进 state_version"| AGENT
    TV -->|"RETRY / RECOVER：有界重试或回撤重定位"| QUEUE
    TV -->|"ABORT：诚实未完成 claimed_done=false"| ESTOP
    ESTOP -.->|"无条件绕过节流、去重与版本锁"| CTRL
    GATE -.->|"追加写审计"| LOG
    TV -.->|"追加写评审结论"| LOG
```

该架构在时间尺度上与 [端侧三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 严格衔接：低频 Agent 仅在任务开始或开放异常时被唤醒（`event` 驱动）；中频 VLA/VLN 动作块通过异步推理（如 [RTC](/docs/foundations/vla/rtc_realtime_execution) 与无锁三缓冲 SPSC 槽位）与底层解耦；高频 PD / 阻抗 / 限速护栏运行在独立确定性进程或 MCU 中。具体到执行外壳的实现原型，可直接对照纯 CPU 可跑通的 [Quaddle 具身 Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)。

### 4.2 长程移动操作异常恢复矩阵 \{#recovery-matrix}

| 异常类别 | 典型触发条件 | 门禁与副作用规则 | `Temporal Verifier` 裁决 | 确定性恢复策略与边界 | 站内参考 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **帧过期 / 时间戳缺失** | `t - t_stamp > max_frame_age_s` 或 `t_stamp` 为 `None` / 未来值 | fail-closed 拒收；禁止将旧帧喂给 VLA 或作为到达证据 | `RETRY` | 免节流 `stop`，退避后重采并校验 `seq` 递增；超过 `max_retries` 转 `ABORT` | [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **定位残差超限 / 漂移** | 里程计与回环/Tag 偏差超过残差上限（如 Quaddle 源码设为 `0.045 m`） | 拦截继续行走与盲抓，防止偏位撞桌或误报到站 | `RECOVER` | 立即停步、清缓存并等待重定位/闭环修正；超时间/次数预算转 `ABORT` | [RUA §5](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) · [ODO 与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) |
| **停靠不可达 / 目标被遮挡** | IRM 投影与 Costmap 无无碰撞交集，或局部视觉未检出目标 | 禁止强行规划穿过障碍或按旧全局坐标盲抓 | `RECOVER` | 切换候选 IRM 停靠扇区、触发 Nav2 重规划或重新进入 VLN 主动观测；耗尽预算转 `ABORT` | [协同操作专题](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) |
| **抓空 / 搬运途中滑脱** | 夹爪闭合但开口宽度、电流或双帧腕部观测不满足持物后置条件 | 禁止虚报抓取成功，阻止带空手执行运输阶段 | `RECOVER` | 张开夹爪并安全回撤，重新局部视觉伺服确认目标位姿后重抓（受 `recover_max` 限制） | [MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) · [视触觉与灵巧手](/docs/foundations/perception/tactile-and-dexterous-manipulation) |
| **不可逆接触超时** | `grasp` / `place` / 推拉等 `irreversible_contact` 技能 RPC 超时 | **严禁盲目重试**；立即 `safe_stop` 并锁入 `UNKNOWN_STATE` | `RECOVER`（先只读探测） | 阻断一切写工具，仅允许只读 `resolve_unknown_state` 重观测真实状态后再决定抬升、放置或中止 | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **重复派发 / 过时计划** | 网络重传命中相同 `idempotency_key`，或 `state_version` 已变化 | 单写者队列按幂等账本回放原回执；版本不匹配报 `STALE_PLAN` 拒收 | `CONTINUE`（幂等回放）或重规划 | 避免 `push` / 微移被执行两次，杜绝急停或人工接管后的旧指令重放 | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| **通道封闭 / 无已验证绕行** | 地图/传感器报告走廊封死且无已验证安全绕行路径（`NO_VALIDATED_BYPASS`） | 禁止无验证盲探或碰撞穿行 | `ABORT` | 零碰撞安全停步，如实上报 `claimed_done=false` 与阻塞根因，交由上层或人工决策 | [Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **规划超时 / 非法幻觉指令** | LLM/VLM 网络超时（`model_error`）或输出不在 `allowed_actions` 白名单 | 规划调用禁盲目重试（参考 `PlannerBackend` 的 `max_retries=0`） | `ABORT` | 降级 `safe_stop`，留存原始输入输出至 Trace，严禁执行未登记动作 | [Quaddle 第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **越界 / 速度尖峰 / 跌倒 / 急停** | 超出软硬工作空间、制动能耗超限、姿态倾覆或 Watchdog 心跳超时 | 安全旁路原语**无条件绕过节流、去重与版本锁** | `ABORT` | 锁存急停 `estop_latched` 并停机；复位需显式 `operator_ack`，高功率本体须配硬件急停/STO | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) |

## 5. 理论前置与跨专题衔接 \{#prerequisites}

| 知识模块 | 在移动操作中解决的关键问题 | 推荐理论前置 | 对应实战入口 |
| :--- | :--- | :--- | :--- |
| **感知标定与时间同步** | 消除“底盘—相机—机械臂”外参偏差、距离放大误差与异频时间戳错位 | [感知总览](/docs/foundations/perception/placeholder) · [传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [外参与投影](/docs/foundations/perception/sensor-projection) · [在线标定与故障诊断](/docs/foundations/perception/online-calibration-diagnosis) | [建图与自主导航实战](/docs/practices/mobile-manipulation/navigation-basics/placeholder) |
| **ROS 2、`tf2` 与 MoveIt 2** | 构建唯一 `tf2` 坐标树、URDF/SRDF 建模、运动学变换与无碰撞臂规划 | [ROS 2 导览](/docs/foundations/robotics-and-ros2/intro) · [运动学变换](/docs/foundations/robotics-and-ros2/kinematics_transform) · [tf2 坐标变换](/docs/foundations/robotics-and-ros2/tf2) · [MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) | [MoveIt 2 规划项目](/docs/foundations/robotics-and-ros2/moveit2_project) |
| **控制、MPC 与阻抗力控** | 实现约束下滚动轨迹跟踪，以及开门/擦拭/插接所需的柔顺接触力控 | [控制器导览](/docs/foundations/controllers/intro) · [MPC 原理](/docs/foundations/controllers/mpc) · [阻抗与力控](/docs/foundations/controllers/impedance-force-control) · [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) | [协同操作专题](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) |
| **VLM、VLA 与三频端侧部署** | 融合开放语义理解、动作分块、异步推理与端侧多频隔离/通信总线 | [VLM 导读](/docs/foundations/vlm/intro) · [VLA 导读](/docs/foundations/vla/vla-intro) · [RTC 实时执行](/docs/foundations/vla/rtc_realtime_execution) · [端侧部署与三频异步架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu) | [ACT 双臂操作](/docs/practices/vla/act) · [π₀.₅ + RECAP](/docs/practices/vla/recap) · [具身数据飞轮与评测全景](/docs/practices/robot-arm/imitation-learning/placeholder) |
| **RUA 与沙盒实战** | 构建低频语义规划 + 确定性 Harness 门禁 + 独立验证与可回放故障恢复 | [RUA 导览](/docs/foundations/agentic-robotics/intro) · [从 VLA 到 RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [运行时、MCP 契约与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | [Quaddle Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **跨本体延伸与分级验收** | 借鉴人形全身控制分层、系统辨识与真机上线四级门禁 | [Quaddle 系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | [Unitree G1 全身控制拓展](/docs/practices/humanoid/unitree-g1/whole-body-extensions) · [SO-101 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real) |

## 6. 推荐学习路线与验证边界 \{#learning-path}

1. **先打牢工程与感知底座**：优先掌握 [tf2 坐标变换](/docs/foundations/robotics-and-ros2/tf2)、[外参与投影](/docs/foundations/perception/sensor-projection)、[ODO 与时间戳对齐](/docs/foundations/perception/odo-timestamps-state-estimation) 以及 [阻抗与力控](/docs/foundations/controllers/impedance-force-control)，明确“外参误差、时间戳偏差与刚性接触”如何直接决定移动操作成败。
2. **先打通单环节可复现闭环**：在 **10 GB 显存前提**下，通过 [Petoi Quaddle VLA 模块](/docs/practices/quadruped/quaddle-mujoco/vla-data)（配合 [第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training) 与 [第 8 章](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)）跑通视觉语言导航与任务分解；并结合 [ACT](/docs/practices/vla/act) 或 [SO-101 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real) 打通桌面抓取。
3. **补上确定性外壳与故障自恢复**：零 GPU 运行 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [Quaddle 故障注入](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)，亲手观察旧帧拦截、定位漂移重定位、`UNKNOWN_STATE` 隔离、幂等回放与免节流急停的行为差异。
4. **按顺序组装并逐级演进移动操作**：依次精读 [建图与自主导航实战](/docs/practices/mobile-manipulation/navigation-basics/placeholder) → [视觉语言导航（VLN）实战](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) → [移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)。先稳定“解耦分层 + IRM 停靠 + 局部视觉伺服 + 收臂搬运”，再面向开门、拉拽或移动中抓放等强耦合任务平滑演进至 Whole-Body IK/MPC 或分级全身 RL/VLA。

### 验证边界声明 \{#verification-boundary}

:::note[证据口径与验证边界]
- 本页为移动操作方向的**架构总览与学习导航页**，不包含新的移动操作整机仿真评测或真机实验数据；文中**不报告任何未在本仓库实测核实的成功率、端到端推理延迟、帧率吞吐或真机基准成绩**。
- 所涉具体工程前提与参数均仅追溯至站内已核实文档：[Petoi Quaddle VLA 模块](/docs/practices/quadruped/quaddle-mujoco/vla-data)（及 [第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training)）的 **10 GB 显存**复现前提、[Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 中 `mission_runner.py` 的门禁参数（`0.25 s` 帧龄、`0.045 m` 定位残差）、[RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 的纯 CPU 运动学契约/护栏验证范围，以及 [协同操作专题](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) 中作为常见工程警示提示的 `3–8 cm` 定位偏差说明（非跨平台统一基准）。
- 真机上电与闭环部署前，必须按目标底盘与机械臂实测系统辨识运动学/动力学参数、外参标定误差、制动距离、链路延迟与力矩/接触力上限，并配备独立的物理急停/STO 回路（方法论参见 [Quaddle 系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)）。
:::
