---
title: "移动底盘 + 机械臂协同操作实战"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "端到端移动操作（Mobile Manipulation）工程指南：解耦分层/全身优化/联合策略对比、逆可达性图（IRM）与 Yoshikawa 可操作度停靠规划、AX=XB 手眼标定与 IBVS/PBVS/2.5D 视觉伺服、底盘-机械臂零空间与 QP 协调、RUA 失败回退状态机与免节流急停蓝图。"
---

# 移动底盘 + 机械臂协同操作实战

把机械臂装到移动底盘（或四足、人形躯干）上，远不只是“把导航脚本和抓取脚本顺序拼接”。底盘定位漂移会沿外参链放大为末端抓偏，停靠位姿不佳会让机械臂触碰桌沿或落入奇异构型，运动中观测帧龄与时间戳错位会让目标在世界系下“拖歪”，而抓取等不可逆物理接触一旦超时，盲目重试更会把已经夹稳的物体挤脱。

本指南承接 [移动操作方向总览](/docs/practices/mobile-manipulation/placeholder) 的统一架构与记号约定（**齐次变换下标为源坐标系、上标为目标坐标系**），沿“**控制范式对比 → IRM 停靠规划 → 手眼标定与视觉伺服 → 零空间/QP 全身协调 → RUA 状态机与失败回退 → 失效排查与验证边界**”给出可落地的工程设计蓝图。

## 1. 控制范式对比与分阶段演进 \{#control-paradigms}

移动操作的核心系统取舍，在于底盘自由度与机械臂自由度何时耦合、由谁负责安全约束：

| 控制范式 | 耦合与决策方式 | 核心优势 | 主要局限与工程代价 | 代表工作 | 典型适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **解耦分层（Navigate → Dock → Manipulate）** | 按时序切分：Nav2/VLN 导航到候选区并刹停底盘 → 局部视觉精定位 → 调用 MoveIt 2 或操作策略抓取 | 工程稳健、故障面隔离清晰、可直接复用成熟导航与桌面抓取栈 | 动作不连贯；在开门、拉抽屉、推车、长桌面拖拉等需持续边走边抓的任务中容易卡滞 | 经典服务机器人与工业移动抓取流水线 | 首个移动操作闭环、定点取放、实验室快速集成 |
| **全身反应式优化（Whole-Body IK / QP / MPC）** | 将底盘速度与机械臂关节速度/力矩纳入统一雅可比与二次规划（QP）或滚动时域 MPC，显式施加限位、碰撞与稳定性硬约束 | 动态借助底盘扩展手臂工作空间、远离奇异构型并平滑协调速度；约束可显式审计与调参 | 依赖较准确的运动学/动力学模型与外参标定；在线距离场计算、QP 求解与权重整定开销较高 | **NEO**（Haviland et al., 2022） | 开门/抽屉铰接体操作、狭窄空间伸手避障、边走边抓/拖拉 |
| **联合 / 模块化学习策略（Mobile ALOHA / OK-Robot / 分层 VLA+WBC）** | 端到端模仿学习联合输出底盘与双臂动作；或模块化拼接开放词表检测/导航/抓取原语；或上层 VLA 低频给意图、底层高频 WBC 保稳态 | 端到端路线可从遥操作数据学出复杂全身协同；模块化路线无需端到端重训即可零样本组装；分层路线兼顾语义泛化与高频平衡 | 端到端路线数据与安全包络验证成本高；模块化路线仍受单模块误差叠加影响；高自由度平台强依赖底层控制器边界 | **Mobile ALOHA**（Fu et al., 2024）、**OK-Robot**（Liu et al., 2024）、**GR00T WBC / SONIC**（见站内 [Unitree G1 拓展](/docs/practices/humanoid/unitree-g1/whole-body-extensions)） | 双臂长程家居操作、开放词表室内零样本取放、腿足/人形全身移动操作 |

> **代表路线核验说明**：**NEO**（Haviland, Sünderhauf & Corke, *IEEE RA-L* 2022）将移动底盘与机械臂视作统一运动学结构，通过反应式 QP 速度优化连续兼顾末端跟踪、关节限位、可操作度与避障，无需停顿重规划；**Mobile ALOHA**（Fu, Zhao & Finn, CoRL 2024）借助低成本全身遥操作采集双臂移动数据并与静态桌面数据联合训练模仿学习策略；**OK-Robot**（Liu et al., RSS 2024）则走“系统优先”路线，不做任务级端到端重训，而是集成预训练开放知识视觉语言模型、语义体素记忆与抓取/导航原语完成未见家居中的开放词表取放。

**分阶段工程落地建议**：

1. **阶段一（先通闭环与安全边界）**：优先落地**解耦分层 + IRM 停靠 + 局部视觉伺服**，把外参链、时间戳校验、收臂搬运与失败回退状态机跑成可重复、可诊断的稳定闭环；
2. **阶段二（针对强耦合子任务局部引入全身优化）**：仅在开门、拉拽、狭窄工位探入等“停死底盘就无解”的子任务上启用 Whole-Body IK / QP / MPC，其余转场阶段仍交还 Nav2 负责；
3. **阶段三（引入学习策略并保留高频确定性护栏）**：在数据采集与安全外壳就绪后，再引入联合模仿学习策略或“**高层低频 VLA + 底层高频 WBC**”分层架构（多频异步隔离详见 [端侧部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)），且绝不让低频大模型直接绕过限速、碰撞与急停仲裁。

## 2. 停靠位姿规划与逆可达性图（IRM） \{#base-placement}

“导航到了桌子前面，机械臂却差几厘米够不到，或者手肘一伸就撞上桌腿”是移动操作最常见的工程坑。根治方法不是人工硬编码固定停靠偏移量，而是沿“**前向可达性/能力图 → 逆可达性图（IRM） → 平面代价图求交**”系统反演底盘停靠域：

- **前向可达性 / 能力图（Capability Map）**：Zacharias, Borst & Hirzinger（IROS 2007）将机械臂三维工作空间离散为体素网格，在每个体素球面上采样多种末端接近姿态并求解逆运动学（IK），用方向可达覆盖率与运动学质量指标刻画“手臂在哪些位置、哪些朝向下最灵活”；
- **逆可达性图（Inverse Reachability Map, IRM）**：Vahrenkamp, Asfour & Dillmann（ICRA 2013）通过刚体变换反演，把“给定基座，哪里可抓”转变为“给定目标抓姿，基座应该停在哪里”，形成可离线预计算、在线快速查询的六自由度/平面分布；
- **开源工程实现参考（Reuleaux）**：Makhal & Goins（IEEE IRC 2018）在 ROS 生态中发布了开源工具包 **Reuleaux**，支持离线生成可达性图、能力图与多目标并集图，并基于逆向查询快速输出候选基座停靠集合。

为了在体素采样时区分“勉强伸直够到（近奇异）”与“处于高灵巧度舒适工作区”，常用 **Yoshikawa 可操作度指标**（Yoshikawa, *IJRR* 1985）量化当前关节构型 $\mathbf{q}_a$ 的局部速度传递能力：

$$
\begin{equation}\label{eq:mm-manipulability}
w(\mathbf{q}_a)
= \sqrt{\det\!\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)^\top\bigr)}
= \prod_{i=1}^{r} \sigma_i\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\bigr)
\end{equation}
$$

式 $\eqref{eq:mm-manipulability}$ 中各符号含义与工程边界如下：

| 符号 | 维度 / 单位 | 物理含义与边界说明 |
| :--- | :--- | :--- |
| $w(\mathbf{q}_a)$ | 非负标量 | Yoshikawa 可操作度，几何上正比于六维末端可操作椭球体积；越远离奇异点通常越大，奇异时退化为 $0$ |
| $\mathbf{q}_a$ | $\mathbb{R}^{n_a}$（`rad` 或 `m`） | 机械臂关节位形向量（需满足各关节上下限且无自碰撞） |
| ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathbb{R}^{r \times n_a}$ | 在 `arm_base` 坐标系下表达的机械臂基础雅可比矩阵（六维位姿任务取 $r = 6$，假定冗余或满秩 $n_a \ge r$） |
| $\sigma_i(\cdot)$ | 非负实数 | ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ 的第 $i$ 个奇异值（共 $r$ 个）；若接近奇异则最小奇异值 $\sigma_r \to 0$ |

> **量纲提醒**：混合线速度（`m/s`）与角速度（`rad/s`）行时，$w(\mathbf{q}_a)$ 受参考长度尺度影响，不宜跨不同臂长平台直接比较绝对数值；工程上常分别评估平移/旋转子块或做特征长度归一化，并同步叠加“球面方向 IK 通过率”过滤单向可达但无法调整夹爪姿态的边缘体素。

在离线得到一系列有效且高可操作度的 `arm_base` 下末端可达位姿 $\mathbf{T}_{ee}^{\text{arm}}$ 后，给定全局地图系下待抓物体的估计位姿 $\mathbf{T}_{\text{obj}}^{\text{map}}$ 与期望物体-夹爪抓姿 $\mathbf{T}_{\text{grasp}}^{\text{obj}}$（满足目标末端位姿 $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}$），按本教程“下标为源、上标为目标”的齐次变换约定，**IRM 停靠位姿反演方程**为：

$$
\begin{equation}\label{eq:mm-irm-transform}
\mathbf{T}_{\text{base}}^{\text{map}}
= \mathbf{T}_{ee}^{\text{map}}\,\bigl(\mathbf{T}_{ee}^{\text{base}}\bigr)^{-1}
= \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}\,\bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}\bigr)^{-1}
\end{equation}
$$

式 $\eqref{eq:mm-irm-transform}$ 中各符号含义（全部属于 $\mathrm{SE}(3)$ 刚体齐次变换矩阵，平移单位为 `m`）：

| 符号 | 源 → 目标变换 | 物理含义 |
| :--- | :--- | :--- |
| $\mathbf{T}_{\text{base}}^{\text{map}}$ | `base_link` → `map` | 反演得到的候选底盘停靠位姿（后续需按地面约束投影至 $\mathrm{SE}(2)$） |
| $\mathbf{T}_{ee}^{\text{map}}$ | `end_effector` → `map` | 期望执行抓取时末端执行器在全局地图系中的目标位姿 |
| $\mathbf{T}_{ee}^{\text{base}}$ | `end_effector` → `base_link` | 由前向可达性图样本与固定安装外参组合而成的末端相对底盘位姿，$\mathbf{T}_{ee}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}$ |
| $\mathbf{T}_{\text{obj}}^{\text{map}}$ | `object` → `map` | 感知模块估计的待抓物体在全局地图系中的位姿 |
| $\mathbf{T}_{\text{grasp}}^{\text{obj}}$ | `grasp` → `object` | 抓取规划器在物体局部系下生成的期望抓取位姿（含夹爪逼近轴与姿态） |
| $\mathbf{T}_{\text{arm}}^{\text{base}}$ | `arm_base` → `base_link` | 机械臂底座相对移动底盘原点的固定机械安装外参 |
| $\mathbf{T}_{ee}^{\text{arm}}$ | `end_effector` → `arm_base` | 离线可达性图中满足 IK、无自碰撞且达到可操作度阈值（式 $\eqref{eq:mm-manipulability}$）的采样样本 |

**从离线 IRM 到在线停靠的四步工程流程**：

1. **离线建图与压缩**：针对每台特定“底盘 + 机械臂”组合预计算可达样本，剔除关节逼近限位或可操作度过低的位姿，按体素离散存储 $\mathbf{T}_{ee}^{\text{base}}$ 与聚合权重（方向通过率与归一化可操作度）；
2. **反演与地面流形过滤**：在线代入式 $\eqref{eq:mm-irm-transform}$，仅保留底盘高度 $|z_{\text{base}}^{\text{map}} - z_{\text{floor}}| \le \varepsilon_z$ 且横滚/俯仰接近水平的样本，提取平面停靠位姿 $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}}) \in \mathrm{SE}(2)$；
3. **代价地图求交与安全裕度**：与 Nav2 Costmap 求交，剔除整机膨胀轮廓（`footprint`）碰撞桌脚/货架的候选点，并对导航路径代价、停靠区中心距离与局部可达密度加权排序——**切忌把停靠点选在可达区边缘**，必须为底盘定位误差留出缓冲裕度；
4. **停稳后切换局部视觉重定位**：沿用 [移动操作总览](/docs/practices/mobile-manipulation/placeholder#verification-boundary) 的警示口径，常见 SLAM / AMCL 停靠存在 **`3–8 cm`** 量级的典型定位偏差（该数值仅为工程警示量级，真实误差取决于传感器、地图质量与场地环境，并非跨平台通用基准）。因此底盘停稳刹停后**严禁直接按全局 `map` 坐标盲抓**，必须立即切换至机载头部或腕部相机的局部坐标系执行二次视觉确认与伺服对准。

## 3. 手眼标定与 IBVS/PBVS 视觉伺服 \{#visual-servoing}

停靠后的最后几厘米误差吸收，完全依赖精准的**手眼外参标定**与**局部视觉伺服闭环**。

### 3.1 逻辑标定链 vs ROS 2 `tf2` 单父树与 `AX = XB` 标定 \{#hand-eye-calibration}

移动操作平台常同时配置两种相机拓扑，二者各自适用于不同阶段：

| 拓扑类型 | 安装关系 | 典型视野与遮挡特点 | 主要误差敏感项 | 在移动操作中的常见分工 |
| :--- | :--- | :--- | :--- | :--- |
| **Eye-in-Hand（眼在手上）** | 相机刚性固连在末端法兰/腕部（`end_effector → wrist_camera`） | 随臂运动，接近物体时分辨率升高但易受夹爪自遮挡或过近失焦 | 机械臂关节零位、连杆弹性变形与手眼外参 $\mathbf{T}_{\text{cam}}^{ee}$ | 最后数厘米的近距局部视觉伺服、精细插接与抓握后腕部复核 |
| **Eye-to-Hand（眼在手外）** | 相机固定于底盘立柱/头部云台（`base_link → head_camera`） | 视野稳定、可同时看见目标与夹爪，但靠近抓取时末端可能遮挡目标 | 安装支架晃动、头颈云台回差、底盘-相机外参 $\mathbf{T}_{\text{cam}}^{\text{base}}$ 与角误差 $d\tan\delta$ | 全局目标确认、桌面场景建图、生成 IRM 候选停靠与粗逼近监控 |

> **逻辑标定链 vs ROS 2 `tf2` 单父树**：正如 [移动操作总览 §3.3](/docs/practices/mobile-manipulation/placeholder#extrinsic-chain) 所述，`map → odom → base_link → camera → arm_base → end_effector` 描述的是**逻辑误差传递与标定依赖顺序**；在 ROS 2 `tf2` 中每个坐标系只允许一个父节点，实际树结构应由 `base_link` 分别挂出头部相机分支（`base_link → head_camera`）与机械臂分支（`base_link → arm_base → ... → end_effector`），腕部相机再挂于 `end_effector → wrist_camera` 下。

求解相机与法兰/基座之间的未知刚体变换 $X$，经典方法是将多组位姿变化写成 **$AX = XB$** 矩阵方程（Tsai & Lenz, *IEEE TRA* 1989）。在严格沿用“下标为源、上标为目标”记号时，令静止标定板在相机系下的位姿观测为 $\mathbf{T}_{\text{board}}^{\text{cam}}$、机械臂正运动学给出的末端相对臂基座变换为 $\mathbf{T}_{ee}^{\text{arm}}$，任意两个激励姿态 $i, j$ 满足：

- **Eye-in-Hand**（未知量 $X = \mathbf{T}_{\text{cam}}^{ee}$，标定板固定于场景）：
  $$
  \underbrace{\bigl(\mathbf{T}_{ee,j}^{\text{arm}}\bigr)^{-1}\mathbf{T}_{ee,i}^{\text{arm}}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$
- **Eye-to-Hand**（未知量 $X = \mathbf{T}_{\text{cam}}^{\text{arm}}$，标定板刚性夹持于末端，随后可经 $\mathbf{T}_{\text{cam}}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\mathbf{T}_{\text{cam}}^{\text{arm}}$ 转至底盘系）：
  $$
  \underbrace{\mathbf{T}_{ee,j}^{\text{arm}}\bigl(\mathbf{T}_{ee,i}^{\text{arm}}\bigr)^{-1}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$

**Tsai & Lenz（1989）两阶段解耦求解要点**：

1. **先求旋转 $\mathbf{R}_X$**：利用刚体相似变换 $\mathbf{R}_{A,ij}\mathbf{R}_X = \mathbf{R}_X\mathbf{R}_{B,ij}$，以修正罗德里格斯向量线性求解旋转（几何上等价于对齐运动旋转轴）；
2. **再求平移 $\mathbf{t}_X$**：将 $\mathbf{R}_X$ 代回 $(\mathbf{R}_{A,ij} - \mathbf{I}_3)\mathbf{t}_X = \mathbf{R}_X\mathbf{t}_{B,ij} - \mathbf{t}_{A,ij}$ 线性最小二乘求解平移向量。

**现场标定四项必查验收**：
- **充分的非平行轴激励**：至少包含两组旋转轴不平行的运动对（实践中应覆盖多组大角度俯仰、横滚与偏航变化以及不同深度），否则线性系统秩亏、$\mathbf{t}_X$ 沿某方向发散；
- **旋转角一致性自检**：相似变换不改变旋转角，任意姿态对必须近似满足 $\theta(A_{ij}) \approx \theta(B_{ij})$；若系统性偏差显著，优先排查 `tf2` 逆变换方向写反、关节零偏或标定板角点误检；
- **多距离角误差核验**：按 [相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection) 所述，固定角度偏差 $\delta$ 在距离 $d$ 处造成约 $d\tan\delta$ 横向偏移，标定后必须在近、中、远多距离与不同俯仰角复核重投影残差；
- **时间戳对齐核验**：底盘或机械臂运动采帧时，严禁混用未同步图像与关节角（参见 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) 与 [在线标定与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)），建议每采一帧前先静止稳定并保留原始 `t_stamp`。

### 3.2 视觉伺服控制律与 IBVS / PBVS / 2.5D 对比 \{#ibvs-pbvs-comparison}

设当前图像或三维位姿中提取的视觉特征向量为 $\mathbf{s}(\mathbf{m}(t), \mathbf{a}) \in \mathbb{R}^{k}$、期望目标特征为 $\mathbf{s}^*$，对于静态目标，特征变化率与相机六维空间速度旋量 $\mathbf{v}_c = [v_{cx}, v_{cy}, v_{cz}, \omega_{cx}, \omega_{cy}, \omega_{cz}]^\top \in \mathbb{R}^6$ 满足 $\dot{\mathbf{s}} = \mathbf{L}_s \mathbf{v}_c$。按 Chaumette & Hutchinson（*IEEE RAM* 2006, 2007）的标准比例指数收敛设计（期望 $\dot{\mathbf{e}} = -\lambda_{\text{vs}}\mathbf{e}$），经典**视觉伺服速度控制律**为：

$$
\begin{equation}\label{eq:mm-visual-servo}
\mathbf{e}(t) = \mathbf{s}\bigl(\mathbf{m}(t),\, \mathbf{a}\bigr) - \mathbf{s}^*,
\qquad
\mathbf{v}_c = -\lambda_{\text{vs}}\,\widehat{\mathbf{L}}_s^{+}\,\mathbf{e}(t)
\end{equation}
$$

式 $\eqref{eq:mm-visual-servo}$ 中各符号含义与工程选项如下：

| 符号 | 维度 / 单位 | 物理含义与实现说明 |
| :--- | :--- | :--- |
| $\mathbf{e}(t)$ | $\mathbb{R}^k$ | 视觉特征误差向量（在目标停靠/对齐时收敛至 $\mathbf{0}$） |
| $\mathbf{s}(\mathbf{m}(t), \mathbf{a})$ | $\mathbb{R}^k$ | 当前视觉特征（如归一化图像点坐标、矩特征，或 PBVS 中的位姿参数），由原始图像测量 $\mathbf{m}(t)$ 与相机内参/标定参数 $\mathbf{a}$ 计算 |
| $\mathbf{s}^*$ | $\mathbb{R}^k$ | 期望抓取/预抓取对准参考特征（通常在示教位姿或由抓取位姿投影得到） |
| $\mathbf{v}_c$ | $\mathbb{R}^6$（`m/s`, `rad/s`） | 在**相机坐标系**下表达的期望相机线速度与角速度旋量；在 Eye-in-Hand 下通过相机雅可比映射至末端/全身速度指令 |
| $\lambda_{\text{vs}}$ | 正标量（`s⁻¹`） | 收敛增益，决定指数衰减速率；过大易诱发延迟振荡或特征甩出视野，工程上常配合自适应增益与速度限幅 |
| $\mathbf{L}_s,\; \widehat{\mathbf{L}}_s^{+}$ | $\mathbb{R}^{k \times 6},\; \mathbb{R}^{6 \times k}$ | 特征交互矩阵（Interaction Matrix / Image Jacobian）及其估计值的 Moore-Penrose 伪逆；常用近似为当前深度 $\widehat{\mathbf{L}}_s = \mathbf{L}_s$、期望深度 $\mathbf{L}_{s^*}$ 或对称均值 $\frac{1}{2}(\mathbf{L}_s + \mathbf{L}_{s^*})$ |

> **运动目标说明**：式 $\eqref{eq:mm-visual-servo}$ 默认目标静止（$\partial \mathbf{e}/\partial t = \mathbf{0}$）；若在移动操作中跟踪动态目标，需叠加前馈补偿项 $-\widehat{\mathbf{L}}_s^{+}\,\frac{\partial \mathbf{e}}{\partial t}$ 以抑制稳态拖尾误差。

三类经典视觉伺服方案的权衡如下（2.5D 混合方案出自 Malis, Chaumette & Boudet, *IEEE TRA* 1999）：

| 伺服方案 | 误差特征空间 $\mathbf{s}$ | 三维模型 / 深度需求 | 相机三维轨迹与 FOV 保持 | 标定误差敏感度与收敛隐患 | 移动操作推荐用法 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **IBVS（基于图像）** | 二维图像特征（如归一化点坐标、区域矩） | 无需完整 3D CAD，但 $\mathbf{L}_s$ 依赖特征点深度 $Z$（可用近似值或深度图） | 图像空间近似直线，但大角度绕光轴旋转时三维相机轨迹可能剧烈后退（“Chaumette 后退现象”） | 对相机内参和手眼外参静态误差**较鲁棒**；但存在**交互矩阵奇异与局部极小风险** | 停靠完成后的**最后近距精对准**（如对准瓶口、二维码或插孔边缘） |
| **PBVS（基于位姿）** | 相机与目标间的 3D 位姿误差（平移 $\mathbf{t}$ + 轴角 $\theta\mathbf{u}$） | 需已知目标 3D 几何模型或可靠 RGB-D / Tag 位姿解算 | 三维空间轨迹近似直线，物理意义直观 | 易因旋转过程中目标**甩出相机视野（FOV）**；对内参、外参和深度噪声更敏感 | 视野余量充足时的**中距预抓取逼近**或结合头部相机的位姿粗对齐 |
| **2.5D 混合视觉伺服** | 部分图像特征（如单点坐标 + $\log(Z/Z^*)$）与单应矩阵分解的旋转 $\theta\mathbf{u}$ | 无需完整 3D 模型，仅需单应分解或目标参考面近似（依赖深度比值而非绝对尺度） | 旋转与平移解耦，兼顾三维轨迹稳定与特征留在 FOV 内 | 在避免 PBVS 模型依赖与 IBVS 局部极小间取得折中；但对特征噪声与单应矩阵退化（如共面假设失效）敏感 | 大初始姿态偏差下的**预对齐过渡阶段**，可平滑衔接至末端接触或 IBVS 微调 |

## 4. 底盘-机械臂零空间全身协调 \{#whole-body-nullspace}

当任务需要底盘与机械臂同时平滑运动（如开门、拉抽屉、大范围擦拭或边接近边预伸手）时，我们直接衔接 [移动操作总览 §3.2](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) 已定义的全身微分运动学关系（即总览页式 `eq:mm-diff-kinematics`）：$\dot{\mathbf{x}}_{ee} = \mathbf{J}_{\text{wb}}(\mathbf{q})\boldsymbol{\xi} = [\mathbf{J}_b(\mathbf{q})\;\; \mathbf{J}_a(\mathbf{q})]\,[\boldsymbol{\nu}_b^\top\;\; \dot{\mathbf{q}}_a^\top]^\top$，其中 $\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\mathbf{S}(\mathbf{q}_b)$ 已内生耦合全向或差速非完整底盘约束。本节不再重复底盘几何矩阵展开，而直接讨论**冗余自由度如何分配**。

### 4.1 加权阻尼最小二乘与零空间投影 \{#nullspace-projection}

由于典型移动操作平台 $m_b + n_a > 6$，存在多余自由度可用于兼顾次级优化目标。融合加权阻尼最小二乘（奇异性鲁棒逆，Nakamura & Hanafusa, *ASME JDSMC* 1986）与零空间投影（Liégeois, *IEEE TSMC* 1977），得到**底盘-机械臂全身零空间协调控制律**：

$$
\begin{equation}\label{eq:mm-nullspace}
\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\,\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_{m_b + n_a} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\mathbf{J}_{\text{wb}}\bigr)\,\boldsymbol{\xi}_0
\end{equation}
$$

式 $\eqref{eq:mm-nullspace}$ 中各符号含义如下：

| 符号 | 维度 / 单位 | 物理含义与调参直觉 |
| :--- | :--- | :--- |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | 全身独立驱动速度指令（底盘机体系速度 $\boldsymbol{\nu}_b$ 与臂关节速度 $\dot{\mathbf{q}}_a$） |
| $\dot{\mathbf{x}}_{ee}^{\text{des}}$ | $\mathbb{R}^6$（`m/s`, `rad/s`） | 主任务期望末端旋量（可来自视觉伺服式 $\eqref{eq:mm-visual-servo}$ 的坐标转换或轨迹跟踪反馈） |
| $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ | $\mathbb{R}^{(m_b + n_a) \times (m_b + n_a)}$ | 正定对角加权矩阵：增大底盘权重 $\mathbf{W}_b$ 会优先驱动轻快的机械臂；接近臂限位或奇异时平滑调小 $\mathbf{W}_b$ 以引入底盘补偿 |
| $\lambda > 0$ | 标量 | 阻尼系数（Levenberg-Marquardt 项）；在靠近奇异构型时抑制逆雅可比速度爆炸，但会引入轻微跟踪误差 |
| $\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}$ | $\mathbb{R}^{(m_b + n_a) \times 6}$ | 全身雅可比的加权阻尼右伪逆 |
| $\boldsymbol{\xi}_0$ | $\mathbb{R}^{m_b + n_a}$ | 期望次级任务参考速度（常取势函数梯度上升 $\boldsymbol{\xi}_0 = k_0\,\mathbf{S}_{\text{red}}^\top\nabla_{\mathbf{q}} H(\mathbf{q})$，其中 $k_0 > 0$，$\mathbf{S}_{\text{red}} = \operatorname{diag}(\mathbf{S}(\mathbf{q}_b),\, \mathbf{I}_{n_a})$ 将广义梯度投影至独立驱动速度空间） |

:::warning[阻尼项 $\lambda > 0$ 导致的轻微任务泄漏边界]
当 $\lambda = 0$ 且 $\mathbf{J}_{\text{wb}}$ 满行秩时，$\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0} = \mathbf{I}_6$，第二项满足严格的零空间正交性 $\mathbf{J}_{\text{wb}}(\mathbf{I} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0}\mathbf{J}_{\text{wb}})\boldsymbol{\xi}_0 = \mathbf{0}$，次级任务完全不会扰动末端速度。然而一旦启用 $\lambda > 0$（生产中为防奇异几乎必须启用），$\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda} \ne \mathbf{I}_6$，导致**次级任务 $\boldsymbol{\xi}_0$ 会向主任务空间产生轻微泄漏**——在奇异点附近尤其明显。工程上应在远离奇异区使用极小阻尼或自适应阻尼，并在接近奇异或高阻尼激活时同步衰减 $k_0$，防止底座自发“顶偏”末端对准。

想亲手在浏览器或纯 CPU 上对比固定底盘不可达 vs 6-DoF 全身协同可达、量化 $\lambda = 0$ 正交误差与 $\lambda > 0$ 任务泄漏闭式恒等式以及奇异阻尼增益保护，可直接体验配套的 [移动操作底盘-机械臂零空间全身协同（Whole-Body IK）沙盒与交互演示台](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox#interactive-playground)（内置纯 TypeScript 浏览器交互台与纯 Python 3 标准库 13 项确定性单测，仅教学运动学验证，不含动力学或碰撞场）。
:::

### 4.2 典型次级任务、QP 硬约束与双时间尺度闭环 \{#qp-constraints-and-loop}

在式 $\eqref{eq:mm-nullspace}$ 的零空间中，工程上最常叠加以下三类可微势函数 $H(\mathbf{q})$（以梯度上升方向推动全身姿态向更健康区域演化）：

1. **可操作度梯度上升**：取 $H_{\text{man}}(\mathbf{q}_a) = w(\mathbf{q}_a)$（见式 $\eqref{eq:mm-manipulability}$），通过解析或有限差分梯度驱使手臂远离奇异构型，在末端前伸时平滑把底盘“拉过来”保持最佳臂型；
2. **关节限位居中**：取 $H_{\text{lim}}(\mathbf{q}_a) = -\frac{1}{2n_a}\sum_{i=1}^{n_a}\bigl(\frac{q_{a,i} - \bar{q}_{a,i}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\bigr)^2$（$\bar{q}_{a,i} = \frac{1}{2}(q_{a,i}^{\min} + q_{a,i}^{\max})$），把关节拉回行程中点，为后续接触调整预留裕度；
3. **目标航向保持**：取 $H_{\text{head}}(\mathbf{q}) = -\frac{1}{2}\operatorname{wrap}\bigl(\operatorname{atan2}(y_{\text{obj}} - y_b,\, x_{\text{obj}} - x_b) - \theta_b\bigr)^2$（将角度差折叠至 $(-\pi, \pi]$），使安装在前部的头部相机和手臂主工作区持续朝向待操作物体，降低视野丢失风险。

**为何生产控制器普遍将解析零空间升级为 QP？** 解析投影式 $\eqref{eq:mm-nullspace}$ 无法原生施加硬不等式约束。对齐 **NEO**（Haviland et al., 2022）及站内 [MPC 控制器原理](/docs/foundations/controllers/mpc)，生产级全身速度 QP 至少应显式列出以下约束清单：

- **运动学等式/松弛跟踪**：末端期望旋量跟踪项作为主导代价（或带松弛变量 $\boldsymbol{\epsilon}$ 的约束，确保不可达时仍可平稳降级而非求解失败）；
- **底盘与关节物理边界**：线速度/角速度上限、加速度/减速度斜坡限制（与制动距离包络联动）、非完整约束（差速底盘由 $\mathbf{S}_{\text{diff}}$ 内生满足）以及基于控制周期前瞻的关节位置软限位（防止撞上硬件挡块）；
- **自碰撞与环境避障**：基于有符号距离场（SDF）或胶囊体距离对底盘、桌沿、立柱施加速度阻尼器不等式（距离越小允许法向逼近速度越低）；
- **整机稳定性与接触切换**：搬运负载时的质心水平投影裕度/限速保护；一旦进入推门、拉抽屉或插接等物理接触阶段，按 [控制器第 6 章：阻抗与力控](/docs/foundations/controllers/impedance-force-control) 切换为阻抗或导纳控制并钳位接触力/关节力矩。

下面给出视觉伺服与全身协调的**双时间尺度闭环结构**：

```mermaid
flowchart LR
    subgraph SLOW["外环：低频语义规划与重定位（异步非阻塞）"]
        PLAN["任务规划器 / 语义状态机<br/>目标选择 · IRM 停靠域 · 异常处理"]
        DET["局部视觉检测与位姿/特征提取<br/>保留原始 t_stamp · 3D 感知卸载"]
    end

    subgraph FAST["内环：高频视觉伺服与全身协调（确定性闭环）"]
        VS["视觉伺服控制律（式 eq:mm-visual-servo）<br/>IBVS / PBVS / 2.5D 生成末端期望旋量"]
        WB["全身协调控制器<br/>零空间投影（式 eq:mm-nullspace）或 QP 硬约束求解"]
        GUARD["确定性安全护栏<br/>制动限速 · 斜坡裁剪 · 碰撞/力矩钳位 · 急停仲裁"]
    end

    HW["底盘驱动 + 机械臂伺服 / 阻抗接口<br/>编码器 · IMU · 夹爪电流与腕部观测"]

    PLAN -->|"目标特征 s* 与阶段约束"| VS
    DET -->|"特征误差 e(t)（校验帧龄后）"| VS
    VS -->|"末端期望旋量"| WB
    WB -->|"全身速度指令 xi"| GUARD
    GUARD -->|"安全速度 / 力矩指令"| HW
    HW -->|"关节状态 q, 位姿与原始 t_stamp"| WB
    HW -->|"带时间戳图像与本体快照"| DET
    HW -->|"独立状态回传与异常事件"| PLAN
```

## 5. 端到端状态机与 RUA 失败回退 \{#state-machine}

一个可长期稳定运行的移动操作 Demo，关键不在于“顺利工况能走多快”，而在于把遮挡、漂移、抓空、不可逆接触超时与急停等所有异常分支显式编码进状态机，并对齐 [RUA 理论第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 的副作用分级与独立验证纪律。

### 5.1 含异常分支的端到端状态机与回退矩阵 \{#recovery-matrix}

```mermaid
flowchart TB
    IDLE["IDLE：待命与自检"] --> NAV["NAVIGATE：全局导航至目标区"]
    NAV --> VIS["VISUAL_CONFIRM：局部视觉确认目标"]
    VIS --> DOCK["DOCK_IRM：IRM 停靠并刹停底盘"]
    DOCK --> SERVO["LOCAL_SERVO：局部视觉伺服对准"]
    SERVO --> GRASP["GRASP_EXECUTE：执行抓取（不可逆接触）"]
    GRASP --> VERIFY["GRASP_VERIFY：独立双帧抓握自检"]
    VERIFY --> TUCK["TUCK_ARM：收臂至紧凑低质心姿态"]
    TUCK --> TRANS["TRANSPORT：运输导航至放置区"]
    TRANS --> PLACE["PLACE_EXECUTE：执行放置（不可逆接触）"]
    PLACE --> DONE["DONE：独立核验完成"]

    RETRY["RETRY：有界退避重采（read_only / 幂等）"]
    RECOVER["RECOVER：有界确定性恢复（重定位 / 重规划 / 回撤）"]
    UNK["UNKNOWN_STATE：阻断一切写操作，仅允许只读重观测"]
    ABORT["ABORT：安全停步，诚实上报 claimed_done=false"]
    ESTOP["ESTOP：旁路免节流锁存急停 / 硬件 STO"]

    VIS -.->|"旧帧 / 瞬时模糊"| RETRY
    RETRY -.->|"预算未耗尽"| VIS
    VIS -.->|"目标未见 / 被遮挡"| RECOVER
    NAV -.->|"定位漂移 / 路径阻塞"| RECOVER
    DOCK -.->|"IRM 无碰撞交集"| RECOVER
    SERVO -.->|"特征丢失 / 超时"| RECOVER
    VERIFY -.->|"空夹闭合 / 滑脱"| RECOVER
    TUCK -.->|"包络或限位冲突"| RECOVER
    TRANS -.->|"途中滑脱 / 封路"| RECOVER
    RECOVER -.->|"回退重入 NAVIGATE / VIS"| NAV
    RECOVER -.->|"预算耗尽"| ABORT
    RETRY -.->|"预算耗尽"| ABORT

    GRASP -.->|"RPC 超时（严禁盲目重抓）"| UNK
    PLACE -.->|"RPC 超时（严禁盲目重放）"| UNK
    UNK -.->|"resolve_unknown_state 确认后"| RECOVER
    UNK -.->|"探测失败或超限"| ABORT

    NAV -.->|"越界 / 跌倒 / Watchdog"| ESTOP
    SERVO -.->|"速度尖峰 / 急停触发"| ESTOP
    GRASP -.->|"过力 / 急停触发"| ESTOP
    TRANS -.->|"急停触发"| ESTOP
    ESTOP -.->|"仅 operator_ack is True 可复位"| IDLE
```

各阶段异常回退规则如下（对齐 [RUA 第 2 章 §3.1 副作用分级](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) 与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)）：

| 阶段 / 异常 | 副作用等级 | `Temporal Verifier` 裁决 | 确定性恢复策略与硬边界 |
| :--- | :--- | :--- | :--- |
| **`NAVIGATE` 封路 / 定位漂移** | `reversible_motion` | `RECOVER` 或 `ABORT` | 定位残差超限则停步等待重定位；若地图报告无已验证绕行路径（`NO_VALIDATED_BYPASS`），禁止盲撞，直接 `ABORT` 并诚实上报 `claimed_done=false` |
| **`VISUAL_CONFIRM` 旧帧 / 遮挡** | `read_only` | `RETRY` / `RECOVER` | `t_stamp` 缺失、未来值或帧龄超限触发 fail-closed 拒收与退避重采；持续遮挡则切换主动观测角或回退至 `NAVIGATE` 换视角 |
| **`DOCK_IRM` 无可达无碰撞交集** | `reversible_motion` | `RECOVER` / `ABORT` | 扩大候选 IRM 停靠扇区或请上层重选接近方向；预算耗尽转 `ABORT` |
| **`LOCAL_SERVO` 特征丢失 / 超时** | `reversible_motion` | `RECOVER` | 立即 `safe_stop` 并退回预抓取观察位，重新执行 `VISUAL_CONFIRM`；禁止开环盲推进 |
| **`GRASP_EXECUTE` / `PLACE_EXECUTE` 超时** | **`irreversible_contact`** | `UNKNOWN_STATE` → `RECOVER` | **严禁盲目重试**；立即 `safe_stop` 并锁入 `UNKNOWN_STATE`，阻断一切写工具，仅允许只读 `resolve_unknown_state` 重观测真实状态后再决定抬升、回撤或中止 |
| **`GRASP_VERIFY` 空夹闭合 / 滑脱** | `read_only`（核验）+ `reversible_motion`（回撤） | `RECOVER` | 张开夹爪安全回撤，重进 `VISUAL_CONFIRM → DOCK_IRM → LOCAL_SERVO`；受 `recover_max` 严格限制 |
| **`TUCK_ARM` / `TRANSPORT` 途中异常** | `reversible_motion` | `RECOVER` / `ABORT` | 收臂冲突则先回到关节安全位再尝试；运输途中检测到持物丢失立即停步回退重抓或上报未完成 |
| **`ESTOP` / 越界 / Watchdog 超时** | **`safety_bypass`** | `ABORT` | **无条件绕过节流、去重与乐观锁**并锁存 `estop_latched=True`；复位须显式 `operator_ack is True`，且真机须配独立物理急停/STO 回路 |

**三个容易被忽略但至关重要的工程细节**：

1. **行进前必做“收臂（Tuck Arm）”**：带着伸出的机械臂启动底盘导航，不仅会突破 Nav2 Costmap 的静态 `footprint` 擦撞门框或货架，还会将整机（及负载）质心前移，大幅削弱加减速制动稳定裕度。必须确认手臂完全收拢并锁定后才允许释放 `TRANSPORT`；
2. **全链路外参对齐与时间戳保留**：所有位姿变换与图像观测均须保留原始采集时间戳 `t_stamp`，严禁在接收端被覆盖为“收到时刻”（见 [§3.1](#hand-eye-calibration) 与 [传感器外参与投影](/docs/foundations/perception/sensor-projection)）；
3. **抓握成功自检（Grasp Verify）**：绝不能仅凭 `gripper_closed == True` 判定抓稳——夹爪完全闭合可能只是“抓了个空气”。生产中应联合核验**夹爪开口宽度区间**、**电机电流/力矩反馈**与**腕部相机双帧一致性**（参考 [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) 与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)）。

### 5.2 Fail-Closed 概念架构蓝图（免节流急停与幂等拆分） \{#fail-closed-blueprint}

下面给出一段**概念架构蓝图**，演示执行外壳如何把“免节流急停前置、`reset_estop` 保留幂等去重、严格白名单、`None`/`bool`/`NaN`/`Inf` 数值校验、乐观锁与不可逆接触 `UNKNOWN_STATE` 隔离”落到同一单写者串行入口（注意：与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) 源码核对中提示的边界一致，这里显式用 `is True` 严格校验 `operator_ack`，避免 `bool("false") == True` 陷阱）：

```python
# 概念架构蓝图（非仓库可直接运行模块；真实硬件须接入独立实时进程 robotd 与物理急停/STO）
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["safety_bypass", "read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal[
    "OK", "REJECTED_ALLOWLIST", "REJECTED_INPUT", "REJECTED_PRECONDITION",
    "STALE_PLAN", "TIMED_OUT", "POSTCOND_FAILED", "UNKNOWN_STATE", "ESTOP_LATCHED",
]

ALLOWED_TOOLS: dict[str, SideEffect] = {
    "safe_stop": "safety_bypass",
    "estop": "safety_bypass",
    "reset_estop": "safety_bypass",
    "get_observation": "read_only",
    "resolve_unknown_state": "read_only",
    "navigate_to": "reversible_motion",
    "dock_irm": "reversible_motion",
    "local_servo": "reversible_motion",
    "tuck_arm": "reversible_motion",
    "grasp": "irreversible_contact",
    "place": "irreversible_contact",
}


def is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def is_strict_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def safe_frame_age(t_now: Any, t_stamp: Any) -> float | None:
    if not (is_finite_number(t_now) and is_finite_number(t_stamp)):
        return None
    if t_stamp > t_now:
        return None  # 拒绝未来时间戳（fail-closed）
    return float(t_now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    replayed: bool
    reason: str
    state_version_after: int


class MobileManipDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_stop(self, reason: str) -> None: ...
    def latch_estop(self, reason: str) -> None: ...
    def clear_estop(self) -> None: ...
    def run_with_timeout(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class FailClosedMMExecutor:
    def __init__(self, daemon: MobileManipDaemon, verifier: Any,
                 max_frame_age_s: float = 0.25, max_loc_residual_m: float = 0.045) -> None:
        self._daemon = daemon
        self._verifier = verifier
        self._max_frame_age_s = max_frame_age_s
        self._max_loc_residual_m = max_loc_residual_m
        self._seen: dict[str, SkillReceipt] = {}  # 生产环境须持久化为只追加账本
        self._unknown_state = False

    def submit_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool = req.get("tool")
        key = req.get("idempotency_key")
        args = req.get("args", {})
        if not isinstance(tool, str) or tool not in ALLOWED_TOOLS:
            return self._emit("", str(tool), "REJECTED_ALLOWLIST", False, "tool_not_in_allowlist", cache=False)

        # 1) safe_stop / estop 置于参数校验与幂等缓存之前且 cache=False：永不节流、永不去重、永不覆写账本
        if tool in ("safe_stop", "estop"):
            reason = str(args.get("reason", tool)) if isinstance(args, dict) else tool
            if tool == "estop":
                self._daemon.latch_estop(reason)
                return self._emit(str(key or ""), tool, "ESTOP_LATCHED", False, reason, cache=False)
            self._daemon.safe_stop(reason)
            return self._emit(str(key or ""), tool, "OK", False, reason, cache=False)

        if not isinstance(args, dict):
            return self._emit("", tool, "REJECTED_INPUT", False, "args_must_be_dict", cache=False)
        if not isinstance(key, str) or not key.strip():
            return self._emit("", tool, "REJECTED_INPUT", False, "missing_idempotency_key", cache=False)

        # 2) 幂等缓存查重（含 reset_estop：防止重放旧复位回执误解新急停）
        if key in self._seen:
            prev = self._seen[key]
            return SkillReceipt(prev.idempotency_key, prev.tool, prev.status, True, prev.reason, prev.state_version_after)

        # 3) reset_estop 绕过节流与版本锁，但严格要求 operator_ack is True（禁止 bool("false") 强转）
        if tool == "reset_estop":
            if args.get("operator_ack") is not True:
                return self._emit(key, tool, "REJECTED_PRECONDITION", False, "operator_ack_must_be_true", cache=True)
            self._daemon.clear_estop()
            return self._emit(key, tool, "OK", False, "estop_cleared", cache=True)

        # 4) 常规工具：乐观锁校验（排除 bool）
        snap = self._daemon.snapshot()
        exp_ver = req.get("expected_state_version")
        cur_ver = snap.get("state_version")
        if not (is_strict_int(exp_ver) and is_strict_int(cur_ver)) or exp_ver != cur_ver:
            return self._emit(key, tool, "STALE_PLAN", False, "state_version_mismatch", cache=True)

        side_effect = ALLOWED_TOOLS[tool]
        age = safe_frame_age(snap.get("t_now"), snap.get("t_stamp"))
        loc_res = snap.get("loc_residual_m")

        # 5) 统一校验超时预算（排除 None / bool / NaN / Inf / 非正数）
        default_timeout = 2.0 if side_effect == "read_only" else None
        timeout_s = req.get("timeout_s", default_timeout)
        if not is_finite_number(timeout_s) or float(timeout_s) <= 0.0:
            return self._emit(key, tool, "REJECTED_INPUT", False, "invalid_timeout_s", cache=True)

        # 6) 只读重观测允许在 UNKNOWN_STATE / ESTOP 下执行；其余写工具一律 fail-closed
        if side_effect == "read_only":
            try:
                raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
            except TimeoutError:
                return self._emit(key, tool, "TIMED_OUT", False, "read_only_timeout", cache=True)
            if tool == "resolve_unknown_state":
                if not isinstance(raw, dict):
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_obs_invalid", cache=True)
                obs_age = safe_frame_age(raw.get("t_now"), raw.get("t_stamp"))
                obs_res = raw.get("loc_residual_m")
                if obs_age is None or obs_age > self._max_frame_age_s:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_frame_invalid", cache=True)
                if not is_finite_number(obs_res) or float(obs_res) > self._max_loc_residual_m:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_loc_invalid", cache=True)
                self._unknown_state = False
            return self._emit(key, tool, "OK", False, "read_only_ok", cache=True)

        if snap.get("estop_latched") is True:
            return self._emit(key, tool, "ESTOP_LATCHED", False, "estop_latched", cache=True)
        if self._unknown_state:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "unknown_state_locked", cache=True)
        if age is None or age > self._max_frame_age_s:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "frame_stamp_invalid_or_stale", cache=True)
        if not is_finite_number(loc_res) or float(loc_res) > self._max_loc_residual_m:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "localization_residual_invalid_or_high", cache=True)

        try:
            raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
        except TimeoutError:
            self._daemon.safe_stop(f"{tool}_timeout")
            if side_effect == "irreversible_contact":
                self._unknown_state = True
                return self._emit(key, tool, "UNKNOWN_STATE", False, "irreversible_timeout_locked", cache=True)
            return self._emit(key, tool, "TIMED_OUT", False, "reversible_timeout_stopped", cache=True)

        ok, reason = self._verifier.verify_postcondition(tool, args, raw)
        return self._emit(key, tool, "OK" if ok else "POSTCOND_FAILED", False, reason, cache=True)

    def _emit(self, key: str, tool: str, status: Verdict, replayed: bool, reason: str, cache: bool) -> SkillReceipt:
        raw_ver = self._daemon.snapshot().get("state_version")
        ver_after = raw_ver if is_strict_int(raw_ver) else -1
        rec = SkillReceipt(key, tool, status, replayed, reason, ver_after)
        if cache and key:
            self._seen[key] = rec
        return rec
```

## 6. 典型失效模式与验证边界 \{#failure-modes}

下表归纳移动操作集成阶段最常出现的 7 类工程失效，给出根因、可观测信号与确定性缓解措施：

| 失效模式 | 物理 / 数学 / 工程根因 | 可观测诊断信号 | 确定性缓解措施 | 站内参考 |
| :--- | :--- | :--- | :--- | :--- |
| **1. 停靠后够不到或撞桌脚** | 未基于 IRM 反演停靠域，或停靠点紧贴可达边界、忽略 SLAM/AMCL 误差裕度与桌脚 Costmap 膨胀 | 逆解频繁失败、臂接近完全伸直（$w(\mathbf{q}_a) \to 0$）、MoveIt 2 报起始/目标碰撞 | 离线建立 IRM 并过滤低可操作度样本，求交时叠加定位误差缓冲裕度与整机 `footprint` | [§2 IRM](#base-placement) · [MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) |
| **2. 系统性偏抓 / 方向反转** | 手眼外参 `AX = XB` 求解时 `tf2` 变换方向写反、激励旋转轴平行秩亏，或安装偏航角误差 $\delta$ 随距离 $d$ 放大 | 标定对不满足 $\theta(A_{ij}) \approx \theta(B_{ij})$；不同距离下呈现一致方向的横向抓偏（约 $d\tan\delta$） | 核查 `tf2` 单父树方向与旋转角一致性；补齐非平行轴多姿态激励并做近/中/远多距离重投影复核 | [§3.1 手眼标定](#hand-eye-calibration) · [外参与投影](/docs/foundations/perception/sensor-projection) |
| **3. 运动中目标“拖歪”或伺服抖振** | 异频时间戳错位、缓冲区吐出旧帧且被接收端重写 `t_stamp`，或视觉伺服增益 $\lambda_{\text{vs}}$ 过大超出延迟稳定域 | 静止时对准准确、底盘/臂一动就偏；`t_now - t_stamp` 飙升；末端围绕目标高频往复振荡 | 保留原始采集时间戳并按 `t_stamp` 插值查询 `tf2`；入口启用帧龄 fail-closed 门禁，下调 $\lambda_{\text{vs}}$ 并叠加斜坡裁剪 | [ODO 与时间戳](/docs/foundations/perception/odo-timestamps-state-estimation) · [§3.2 视觉伺服](#ibvs-pbvs-comparison) |
| **4. 特征丢失 / 相机猛退或局部极小** | IBVS 大旋转引发三维后退、交互矩阵 $\mathbf{L}_s$ 逼近奇异，或 PBVS 旋转期间目标甩出有限 FOV | 视觉特征贴边消失、相机 Z 轴反向大幅拉远、误差平台期不下降 | 预对齐大姿态偏差改用 2.5D 或分步 PBVS → IBVS；设置 FOV 安全边距与丢失即 `safe_stop` 回退策略 | [§3.2 视觉伺服](#ibvs-pbvs-comparison) |
| **5. 底座与臂“顶牛”或奇异抖动** | 零空间阻尼 $\lambda$ 过小引发奇异速度尖峰，或 $\lambda > 0$ 时高增益次级任务 $k_0\boldsymbol{\xi}_0$ 泄漏扰动主任务；权重 $\mathbf{W}_b$ 突变 | 底盘与末端反向拉扯、关节速度贴限饱和、末端跟踪残差在奇异附近突变 | 采用平滑自适应阻尼并在高阻尼区衰减 $k_0$；对硬限位与避障约束升级为带松弛项的 QP 求解 | [§4 零空间协调](#whole-body-nullspace) · [MPC 原理](/docs/foundations/controllers/mpc) |
| **6. 搬运刮门框或启停倾翻** | 抓起后未执行 `TUCK_ARM` 收臂，实际扫掠包络大于 Nav2 `footprint` 且整机质心前移 | 转弯处机械臂擦碰障碍、急刹时前轮/机身抬头或 IMU 俯仰剧烈抖动 | 状态机强制先验证收臂完成再放行 `TRANSPORT`，并按负载状态收紧加减速斜坡上限 | [§5 状态机](#state-machine) |
| **7. 抓超时挤飞物体 / 急停被吞没** | 把 `irreversible_contact` 超时当作未执行而盲目重抓；将 `stop`/`estop` 混入普通节流或幂等缓存；`operator_ack` 用 `bool(...)` 强转 | 超时重发后物体滑落、触发急停后仍滑行或旧复位回执解除新急停 | `safe_stop`/`estop` 前置且 `cache=False`；`reset_estop` 保留幂等去重且严格校验 `is True`；不可逆超时锁入 `UNKNOWN_STATE` | [§5.2 蓝图](#fail-closed-blueprint) · [RUA MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) |

### 6.1 验证边界声明 \{#verification-boundary}

:::note[证据口径与验证边界]
- 本页为移动操作方向的**工程架构与实战集成指南**，**不包含新的整机仿真评测或真机实验数据**；文中不报告任何未经仓库实测核实的成功率、端到端推理延迟、帧率（FPS）或跨论文排行榜分数。
- 文中所列具体数值均严格追溯至已核实仓库既有文档与源码边界：`3–8 cm` SLAM / AMCL 停靠偏差沿用原占位页及 [移动操作总览](/docs/practices/mobile-manipulation/placeholder#verification-boundary)（作为常见工程警示量级，非跨平台通用基准）；`0.25 s` 帧龄上限与 `0.045 m` 定位残差上限对齐站内 [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 默认门禁参数；[§5.2](#fail-closed-blueprint) 的 Python 片段为**概念架构蓝图**，并非仓库内可直接执行的驱动代码。
- 外部学术文献（Yoshikawa 1985、Liégeois 1977、Nakamura & Hanafusa 1986、Tsai & Lenz 1989、Malis et al. 1999、Chaumette & Hutchinson 2006/2007、Zacharias et al. 2007、Vahrenkamp et al. 2013、Makhal & Goins 2018、Haviland et al. 2022、Fu et al. 2024、Liu et al. 2024）仅引用已核实的一手论文元数据与方法原理。
- 真机上电与闭环部署前，必须在目标平台实测外参标定误差、制动距离、链路延迟与关节力矩/接触力上限，并配备独立的物理急停/安全转矩关断（STO）回路（方法论详见 [Quaddle 系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)）。
:::

## 7. 站内实战组合、参考文献与下一步 \{#hands-on}

你可以直接组合本仓库已上线的成熟模块，按“单环节验证 → 确定性外壳 → 全链路协同”逐级搭建自己的移动操作闭环：

- **本方向前后衔接**：
  - [← 移动操作方向总览](/docs/practices/mobile-manipulation/placeholder)
  - [← 建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [← 视觉语言导航（VLN）实战](/docs/practices/mobile-manipulation/vision-language-nav/placeholder)
  - [→ 底盘-机械臂零空间全身协同（Whole-Body IK）沙盒](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox)（纯 Python 3 标准库、13 项单测）
- **站内可组合实战模块**：
  - **导航与 Harness**：[Petoi Quaddle VLA 数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [Quaddle Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - **抓取、操作与契约沙盒**：[MoveIt 2 规划项目](/docs/foundations/robotics-and-ros2/moveit2_project) · [ACT 双臂操作](/docs/practices/vla/act) · [π₀.₅ + RECAP（LIBERO 复现）](/docs/practices/vla/recap) · [SO-101 真机实战](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)
  - **高自由度全身控制参考**：[Unitree G1 全身控制拓展（GR00T WBC / SONIC）](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **核心理论前置**：
  - **坐标树与标定**：[运动学变换](/docs/foundations/robotics-and-ros2/kinematics_transform) · [tf2 坐标变换](/docs/foundations/robotics-and-ros2/tf2) · [传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [相机、LiDAR 与 IMU 外参与投影](/docs/foundations/perception/sensor-projection) · [在线标定与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)
  - **控制、力控与实时运行时**：[MPC 控制器原理](/docs/foundations/controllers/mpc) · [阻抗与力控](/docs/foundations/controllers/impedance-force-control) · [视触觉与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [RTC 实时执行](/docs/foundations/vla/rtc_realtime_execution) · [端侧部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [多机协同 RUA 编排与共享空间记忆](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)

### 7.1 已核实一手参考文献 \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Tsai, R. Y., & Lenz, R. K. (1989). *A New Technique for Fully Autonomous and Efficient 3D Robotics Hand/Eye Calibration*. IEEE Transactions on Robotics and Automation, 5(3), 345–358. DOI: [10.1109/70.34770](https://doi.org/10.1109/70.34770)
5. Malis, E., Chaumette, F., & Boudet, S. (1999). *2 1/2 D Visual Servoing*. IEEE Transactions on Robotics and Automation, 15(2), 238–250. DOI: [10.1109/70.760345](https://doi.org/10.1109/70.760345)
6. Chaumette, F., & Hutchinson, S. (2006). *Visual Servo Control, Part I: Basic Approaches*. IEEE Robotics & Automation Magazine, 13(4), 82–90. DOI: [10.1109/MRA.2006.250573](https://doi.org/10.1109/MRA.2006.250573)
7. Chaumette, F., & Hutchinson, S. (2007). *Visual Servo Control, Part II: Advanced Approaches*. IEEE Robotics & Automation Magazine, 14(1), 109–118. DOI: [10.1109/MRA.2007.339609](https://doi.org/10.1109/MRA.2007.339609)
8. Zacharias, F., Borst, C., & Hirzinger, G. (2007). *Capturing Robot Workspace Structure: Representing Robot Capabilities*. IEEE/RSJ International Conference on Intelligent Robots and Systems (IROS), 3229–3236. DOI: [10.1109/IROS.2007.4399105](https://doi.org/10.1109/IROS.2007.4399105)
9. Vahrenkamp, N., Asfour, T., & Dillmann, R. (2013). *Robot Placement Based on Reachability Inversion*. IEEE International Conference on Robotics and Automation (ICRA), 1970–1975. DOI: [10.1109/ICRA.2013.6630839](https://doi.org/10.1109/ICRA.2013.6630839)
10. Makhal, A., & Goins, A. K. (2018). *Reuleaux: Robot Base Placement by Reachability Analysis*. IEEE International Conference on Robotic Computing (IRC), 137–142. DOI: [10.1109/IRC.2018.00028](https://doi.org/10.1109/IRC.2018.00028)
11. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
12. Fu, Z., Zhao, T. Z., & Finn, C. (2024). *Mobile ALOHA: Learning Bimanual Mobile Manipulation with Low-Cost Whole-Body Teleoperation*. CoRL 2024. [arXiv:2401.02117](https://arxiv.org/abs/2401.02117)
13. Liu, P., Orru, Y., Vakil, J., Paxton, C., Shafiullah, N. M. M., & Pinto, L. (2024). *OK-Robot: What Really Matters in Integrating Open-Knowledge Models for Robotics*. RSS 2024. [arXiv:2401.12202](https://arxiv.org/abs/2401.12202)
