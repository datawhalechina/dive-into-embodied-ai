---
title: "自动化轨迹生成与长程家务基准：MimicGen、DexMimicGen 与 BEHAVIOR-1K"
sidebar_position: 7
displayed_sidebar: practicesRobotArmSidebar
toc_max_heading_level: 3
description: "打通从“少量人工示教程序化扩增”到“长程多物理场家庭仿真评测”的工程链路：深度拆解 MimicGen（SE(3) 刚体变换与插值拼接陷阱）、DexMimicGen（双臂并行异步、协同与顺序约束及自碰撞风险）与 BEHAVIOR-1K（OmniGibson、BDDL 一阶逻辑、Object States 与 Challenge 协议），附与站内基准的互补矩阵、纯 CPU 离线质量审计概念骨架、GPU 集群执行边界与空白待实测模板。"
---

# 自动化轨迹生成与长程家务基准：MimicGen、DexMimicGen 与 BEHAVIOR-1K

在上一篇 [具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder) 中，我们已经建立了标准数据存储（`LeRobotDataset`）、三层混训与抗饱和评测基座；在 [VLA 第 16 章：人类第一视角视频迁移与超大规模真机数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) 中，也剖析了纯遥操作受物理墙钟时间限制的扩展天花板。然而，在“50 条桌面遥操作起步”与“跨场景、长程、多物理场家庭通用操作”之间，还缺关键的一环：**如何用少量种子人工示教低成本合成大量可行轨迹，并在真正贴近日常家庭物理复杂度的长程基准上做诚实评测？**

本章围绕一条完整的互补链路展开：

- **单臂/通用操作程序化扩增**：**MimicGen**（以物体为中心的 $\mathrm{SE}(3)$ 子任务切分与轨迹重锚定）；
- **双臂灵巧操作程序化扩增**：**DexMimicGen**（面向双臂与多指灵巧手的并行异步、协同与顺序约束编排）；
- **长程家务多物理场仿真评测**：**BEHAVIOR-1K** 与 **OmniGibson** 仿真栈（覆盖刚体、可变形体、流体、`BDDL` 一阶逻辑目标与 `Object States` 语义物理状态）。

:::note[证据口径与零编造边界]
本章严格遵循以下证据纪律：

1. **论文与仓库一手事实**：MimicGen（`arXiv:2310.17596`，CoRL 2023）、DexMimicGen（`arXiv:2410.24185`，ICRA 2025）与 BEHAVIOR-1K（CoRL 2022 初步版 / `arXiv:2403.09227` 2024 扩展版）的任务规模、架构机制与许可协议，均核对自对应一手 arXiv 摘要、项目主页与官方 GitHub 仓库。正文中出现的源示教量与合成规模等数字均明确标注为**论文摘要公开背景值，非本仓复现结果**。
2. **零编造约束**：本章**不摘录、不推算、不编造**任何未在本仓复现验证的分任务成功率、跨模型排行榜分数、扩增倍率推演、硬件吞吐帧率或显存估值。
3. **纯文档与 CPU 边界**：本章为技术指南与质量审计规范；§7.1 提供的 Python 审计骨架为**概念验证参考代码**（非本仓已跑通的实测管线），§7.3 为空白待实测回填表，不预填任何估计值。
:::

---

## 1. 为什么需要程序化扩增与长程家务基准 \{#why-automation-and-long-horizon}

纯人工遥操作在项目早期（验证最小闭环、获取高信噪比种子示教）不可替代，但一旦进入**位姿覆盖扩展、多物体泛化与双臂协同数据放大**阶段，它立刻撞上三堵墙：

1. **物理时间不可加速**：1 小时真机遥操作最多换来约 1 小时有效原始轨迹（扣除重置、失败与卡顿后更少）；在双臂或灵巧手平台上，操作员认知负荷更高，采集吞吐进一步衰减。
2. **覆盖分布高度稀疏**：人工示教往往集中于少数舒适桌面区域与初始摆放，很难密集遍历工作空间边角、大范围朝向旋转与异构干扰物组合；策略一旦在闭环中轻微偏位，极易跌入未见过分布（covariate shift）。
3. **短时程刚体基准掩盖真实瓶颈**：桌面“抓起方块放到碗里”这类短流程刚体任务在同分布设定下已趋于饱和，无法暴露**跨房间导航、开门取物、倾倒液体、加热烹饪、擦拭吸收、柔性布料处理与长程子任务衔接**等家庭真实难题。

因此，现代仿真数据工程把两端连成互补闭环：

- **上游扩增端**（MimicGen / DexMimicGen）：放大少量高质量人工示教的**空间与布局覆盖密度**，让策略在仿真中以可控成本获得更多通过物理验证的轨迹样本；
- **下游评测端**（BEHAVIOR-1K / OmniGibson）：用接近人类日常需求的**长程、多物理场、一阶逻辑可判分**基准检验策略是否真正具备状态理解与持续执行能力，而非背诵某张桌面的短程像素轨迹。

---

## 2. 程序化数据扩增与过滤校验流水线 \{#augmentation-pipeline}

把“手动采一次、脚本批量放大”变成可审计的数据工厂，核心是在**扩增生成**与**训练入库**之间强制插入**仿真物理检验 + 纯 CPU 离线审计 + 防泄露分组划分**三道闸门：

```mermaid
flowchart LR
    SEED["少量人工种子示教 · source_demo_id"] --> SEG["物体中心子任务切分 · 绑定参考物体与终止信号"]
    SEG --> MODE{"单臂还是双臂？"}
    MODE -->|"单臂/顺序操作 · MimicGen"| WARP["SE(3) 刚体变换 + 段间插值拼接"]
    MODE -->|"双臂/灵巧手 · DexMimicGen"| SCHED["三类子任务编排 · Parallel / Coordination / Sequential"]
    WARP --> SIM["GPU 并行仿真执行 Rollout · 物理与任务成功判定"]
    SCHED --> SIM
    SIM --> AUDIT["纯 CPU 离线质量审计 · Schema / 限位跳变 / 距离粗检 / 卡死帧"]
    AUDIT -->|"异常告警并显式记录"| QUAR["隔离区 · 不静默截断 · 失败统计归因"]
    AUDIT -->|"通过校验"| SPLIT["Group Split 防泄露划分 · 按 source_demo_id / 场景 / 物体"]
    SPLIT --> STORE["统一落盘 · LeRobotDataset / 训练与留出验证池"]
    STORE --> EVAL["长程家务仿真评测 · BEHAVIOR-1K / OmniGibson / BDDL"]
    EVAL -.->|"失败初始态回流 Failure Bank"| SEED
```

这条流水线有两个常被忽视的关键工程原则：

1. **绝不静默丢弃或悄悄截断失败样本**：仿真 rollout 失败比例与 CPU 审计命中条目本身就是定位插值撞障、IK 奇异、自碰撞或时序死锁的一手诊断信号，必须完整记录原因码，而不是只留下“好看的成功集”。
2. **扩增血缘必须贯穿防泄露切分**：只要 500 条合成轨迹源自同一条人工示教 `source_demo_id`，它们就共享相似的抓取方向、节奏与动作风格；验证集/测试集划分必须把同一血缘组锁死在同一侧，否则评估指标会被严重高估。

---

## 3. MimicGen：以物体为中心的 SE(3) 轨迹扩增 \{#mimicgen}

**MimicGen**（Mandlekar 等，CoRL 2023，[`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596)，项目主页 [mimicgen.github.io](https://mimicgen.github.io/)，官方仓库 [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen)）是机器人模仿学习中极具代表性的自动化轨迹生成系统。

> **论文公开规模与许可口径**：据一手论文摘要与官方仓库说明（**均为论文报告背景值，非本仓复现**），MimicGen 仅以少量人工示教为种子（论文摘要报道约 `200` 条跨多任务人工示教），在 `18` 项涵盖接触丰富、长时程与高精度装配的仿真及真机任务上自动生成了超过 `50,000` 条多样化示教轨迹。官方仓库采用代码与数据**分离许可**：代码为 **NVIDIA Source Code License**，公开数据集为 **CC-BY 4.0**。

### 3.1 子任务切分与源示教绑定 \{#mimicgen-subtask-segmentation}

MimicGen 的核心洞察在于：多数桌面操作任务并非一段不可拆分的整体轨迹，而是由一系列**以物体为中心**（object-centric）的子任务按顺序拼接而成——例如“伸手抓住咖啡豆袋”“移至研磨机上方倾倒”“把咖啡杯移到出水口下”。

因此，管线首先对少量源人工示教执行两步准备：

1. **子任务切分**（Subtask Segmentation）：根据任务结构把每条源示教拆分为若干有序子任务段 $s_1, s_2, \dots, s_M$，并定义每个子任务的**终止信号**（termination signal，例如夹爪闭合且物体抬起、两物体相对距离低于阈值等）。
2. **参考物体绑定**（Object Frame Binding）：为每个子任务指定唯一的参考物体 $o_i$（例如抓取杯子阶段绑定“杯子”，插入槽位阶段绑定“目标底座”），在仿真中记录源示教该子任务起始时刻参考物体相对世界系 $\{W\}$ 的刚体位姿 ${}^{W}\mathbf{T}_{o_i} \in \mathrm{SE}(3)$，以及该段末端执行器轨迹 ${}^{W}\mathbf{T}_{e,\text{src}}(t) \in \mathrm{SE}(3)$（$t \in [t_i^{\text{start}}, t_i^{\text{end}}]$）。

当新场景初始化后，MimicGen 从源示教池中挑选合适源段，读取新场景下参考物体的当前位姿 ${}^{W}\mathbf{T}_{o_i'} \in \mathrm{SE}(3)$，将源末端轨迹整体重锚定到新物体坐标系下，并在仿真环境中**真正执行闭环/控制器跟踪并检查任务是否成功**——只有满足任务成功判据的 rollout 才会入库。

### 3.2 SE(3) 刚体变换式与维度说明 \{#mimicgen-se3-warping}

保持**末端执行器相对参考物体的刚体位姿不变**，即要求 ${}^{o_i'}\mathbf{T}_{e,\text{new}}(t) = {}^{o_i}\mathbf{T}_{e,\text{src}}(t) = \bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)$（其中 $\{o_i'\}$ 表示新场景参考物体的局部系）。由此得到新场景世界系 $\{W\}$ 下的目标末端轨迹变换式：

$$
\begin{equation}\label{eq:mimicgen-se3-warp}
{}^{W}\mathbf{T}_{e,\text{new}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,\bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,{}^{o_i}\mathbf{T}_{e,\text{src}}(t)
\end{equation}
$$

将齐次矩阵 $\mathbf{T} = \begin{bmatrix}\mathbf{R} & \mathbf{p} \\ \mathbf{0}^\top & 1\end{bmatrix}$ 展开，旋转与平移分量分别为：

- **旋转分量**：$\mathbf{R}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \mathbf{R}_{e,\text{src}}(t)$；
- **平移分量**：$\mathbf{p}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \bigl(\mathbf{p}_{e,\text{src}}(t) - \mathbf{p}_{o_i}\bigr) + \mathbf{p}_{o_i'}$。

式 $\eqref{eq:mimicgen-se3-warp}$ 中各符号维度与物理假设如下：

| 符号 | 维度 / 群结构 | 物理含义 |
| :--- | :--- | :--- |
| ${}^{W}\mathbf{T}_{o_i},\, {}^{W}\mathbf{T}_{o_i'}$ | $\mathrm{SE}(3)$（平移单位 `m`） | 源示教与新场景中子任务 $i$ 参考物体在世界系 $\{W\}$ 下的齐次位姿 |
| ${}^{W}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$（平移单位 `m`） | 源示教中时刻 $t$ 的末端执行器（TCP）世界位姿 |
| ${}^{o_i}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$（平移单位 `m`） | 源示教中末端执行器相对参考物体局部系 $\{o_i\}$ 的相对位姿 |
| ${}^{W}\mathbf{T}_{e,\text{new}}(t)$ | $\mathrm{SE}(3)$（平移单位 `m`） | 变换后在新场景中待跟踪的目标末端执行器世界位姿 |
| $\mathbf{R}_{o_i}, \mathbf{R}_{o_i'}, \mathbf{R}_{e,\text{src}}(t)$ | $\mathrm{SO}(3)$（$3\times 3$ 正交阵，无量纲） | 对应刚体在世界系下的姿态旋转矩阵，满足 $\mathbf{R}^{-1} = \mathbf{R}^\top$ |
| $\mathbf{p}_{o_i}, \mathbf{p}_{o_i'}, \mathbf{p}_{e,\text{src}}(t)$ | $\mathbb{R}^3$（`m`） | 对应刚体原点在世界系下的三维位置向量 |

**隐式物理前提**（脱离任意一条都会导致变换失真）：

1. **刚体与局部固定假设**：参考物体近似为刚体，且在关键接触建立前其几何形状与抓握相对位姿关系不变；
2. **统一末端 TCP 与夹爪语义**：新旧场景使用几何与抓取点一致的夹爪/工具坐标系（跨本体迁移时必须重新核验可达空间与末端偏移）；
3. **无未建模大位移干扰**：变换只对齐单个当前参考物体，不自动推理周围无关障碍物的新位置。

### 3.3 线性插值拼接陷阱与适用边界 \{#mimicgen-stitching-pitfalls}

执行式 $\eqref{eq:mimicgen-se3-warp}$ 后，一个必然出现的工程问题是**段间不连续**：新场景中上一个子任务结束时机械臂的实际末端位姿 ${}^{W}\mathbf{T}_{e,\text{cur}}$，通常与下一个子任务变换后的起点 ${}^{W}\mathbf{T}_{e,\text{new}}(t_i^{\text{start}})$ 存在显著空间距离。

MimicGen 的基础做法是在二者之间通过**线性插值**（位置线性插值 + 姿态插值，如球面线性插值/轴角过渡）生成过渡步，再衔接变换后的子任务轨迹。工程上必须警惕以下六类典型陷阱：

1. **直线弦撞障**（Chord Collision）：线性插值不具备避障规划能力——当中间隔着杯沿、机箱边缘、隔板或已放置的物体时，末端会沿直线横扫撞翻物体或触发硬碰撞（对比站内 [ReKep 2D 约束沙盒](/docs/practices/robot-arm/rekep-constraint-sandbox) 中弦中点防隧穿问题的直觉）。
2. **腕部翻转与 IK 分支跳变**：当源/新参考物体存在较大旋转差时，直线姿态插值或底层逆运动学（IK）可能逼近奇异点、触发腕关节 $180^\circ$ 剧烈翻转或超出关节限位。
3. **动力学与接触失配**：当物体摩擦系数、质量或夹爪闭合速度变化时，按源节奏开环回放抓取与释放步骤极易出现“提前松爪掉落”或“偏半厘米擦边弹飞”；**因此绝不能跳过仿真物理执行与终局成功验证**。
4. **软体、流体与滑移失效**：布料、绳缆、颗粒与液体不存在单一稳定的局部刚体坐标系 $\mathrm{SE}(3)$，直接套用刚体变换无法保持物理一致性（软体建模边界详见 [VLA 第 18 章：可变形物体操作](/docs/foundations/vla/deformable-object-manipulation)）。
5. **源示教风格固化与恢复轨迹匮乏**：生成的轨迹本质上是源人工示教的几何变体，既会放大源示教中的不良习惯（如过长犹豫停顿或冗余绕行），也**不会自动生成**“抓歪后松开重抓”的自然恢复轨迹。
6. **源轨迹依赖与验证泄露**：尽管数量被大幅扩增，底层多样性仍受限于有限的 `source_demo_id` 与参考物体几何变化；必须配合 [§7.1 的 Group Split 防泄露原则](#cpu-quality-audit) 与真实未见实例评测检验泛化。

---

## 4. DexMimicGen：双臂灵巧操作的子任务编排与约束 \{#dexmimicgen}

当目标从单臂平行夹爪扩展到**双臂机械臂与多指灵巧手**（bimanual dexterous manipulation）时，MimicGen 简单的“单队列顺序串行”假设立刻失效：两只手有时需要各自独立干活以提高效率，有时必须严丝合缝地共同举起或交接物体，有时又必须严守“左手稳住容器、右手再倾倒”的先后逻辑。

**DexMimicGen**（Jiang、Xie、Lin 等，ICRA 2025，[`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185)，项目主页 [dexmimicgen.github.io](https://dexmimicgen.github.io/)，官方仓库 [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen)）正是针对这一问题扩展的自动化双臂灵巧数据生成系统。

> **论文公开规模与许可口径**：据一手论文摘要与官方仓库说明（**均为论文报告背景值，非本仓复现**），DexMimicGen 从 `60` 条源人工示教出发，在 `9` 项多样化双臂灵巧操作任务中自动生成了超过 `21,000` 条仿真示教，并展示了从仿真到真实人形机器人任务（如易拉罐分拣）的迁移验证。官方仓库代码遵循 **NVIDIA License / NVIDIA Source Code License**，配套公开数据集遵循 **CC-BY 4.0**（使用或二次分发前请以所固定 commit 的 `LICENSE` 文件原文为准）。

### 4.1 三类双臂子任务分类 \{#dexmimicgen-subtask-taxonomy}

设左右臂分别为 $a \in \{L, R\}$，每条臂被拆分为各自的子任务序列 $\{s_{a,k}\}$。DexMimicGen 根据跨臂耦合强度，把双臂子任务划分为三类：

| 子任务类型 | 跨臂耦合关系 | 队列与同步机制 | 典型家务/操作示例 |
| :--- | :--- | :--- | :--- |
| **Parallel / Asynchronous**（并行异步） | 低（各自操作独立目标物体） | 左右臂维护**独立动作队列**，各自按所绑定物体执行式 $\eqref{eq:mimicgen-se3-warp}$ 的变换并按自身速率推进，不强制逐帧等齐 | 左手抓起罐子 A、右手同时抓起罐子 B；双臂各自清扫或收纳不同桌面物体 |
| **Coordination**（协同同步） | 极高（共同操作同一物体或密切配合） | 左右臂在**时间相位与空间相对位姿**上强制同步推进，保持双末端协同约束，避免错位拉扯或失手掉落 | 双手共同抬起大托盘/箱体、双臂空间交接（handover）、双手配合拆装 |
| **Sequential**（顺序约束） | 有向依赖（前置条件约束） | 通过显式**顺序约束**（ordering constraints）阻断后继臂启动，直到前驱臂满足子任务终止条件（$s_{a,k} \prec s_{b,j}$） | 左手先打开抽屉/扶稳碗，右手再放入物体；一手先拔开瓶盖/托住杯子，另一手再倾倒 |

### 4.2 顺序约束、异步队列与双臂自碰撞风险 \{#dexmimicgen-constraints-and-risks}

记子任务 $s_{a,k}$ 的实际执行时间区间为 $[t_{a,k}^{\text{start}}, t_{a,k}^{\text{end}}]$：

- 对任意声明了**顺序约束**的有向边 $s_{a,k} \prec s_{b,j}$，执行器强制要求 $t_{b,j}^{\text{start}} \ge t_{a,k}^{\text{end}}$——即只有臂 $a$ 的前置子任务真正触发终止信号后，臂 $b$ 才被允许从其动作队列出队执行 $s_{b,j}$；
- 对**并行异步**子任务，不添加跨臂前驱边，允许因物体位移距离不同导致左右臂耗时不等；
- 对**协同**子任务，则要求左右臂同步进入并保持步进对齐，减少因一方滞后引起的相对位姿漂移。

把这种编排机制推向真实双臂灵巧手时，必须正视四类高发工程风险：

1. **双臂自碰撞**（Bimanual Self-Collision）：当左右物体各自随机摆放到靠近中线的位置时，两臂分别按各自参考物体做 $\mathrm{SE}(3)$ 变换并执行直线插值过渡，哪怕单臂各自相对桌子无碰撞，也极易在空中轨迹交汇处发生**臂–臂或手–手自碰撞**。尤其在异步模式下，某次随机偏移改变了单臂到达中线的时间窗，会把原本安全的交错飞行变成正面撞击。
2. **时序死锁与前置漏判**：若顺序约束 $s_{a,k} \prec s_{b,j}$ 依赖严格的物理终止信号（如“罐子已完全立稳在托盘内”），一旦前置臂抓取滑落或卡住，后继臂会永久等待触发超时；反之若终止判据写得过松（如仅看时间步耗尽），就会导致右手在左手尚未扶稳时提前松手或倾倒。
3. **协同阶段的闭链内力放大**：在 `Coordination` 子任务中，双臂与刚性被操作物体形成闭运动链。微小的相对位姿误差、变换近似或 IK 跟踪滞后，都会在刚性物体内部转化为巨大的挤压或剪切内力（力学机理与单位不变性验证见 [VLA 第 15 章：双臂协同操作与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation) 及纯 CPU 沙盒 [双臂协同阻抗控制与内力分配沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox)）。
4. **多指灵巧手接触敏感度倍增**：相较于平行夹爪，多指灵巧手的指尖接触点更小、摩擦冗余更窄，源示教中微米/毫米级的相对偏移在物体位姿变换与控制器跟踪误差叠加后可能直接导致滑脱或指节互卡，因此**多指灵巧手合成数据必须经高保真接触物理验证与严格过滤**。

---

## 5. BEHAVIOR-1K：长程家务基准与 OmniGibson 仿真栈 \{#behavior1k}

解决了“如何把少量示教扩增成多样化轨迹”之后，下一个直击本质的问题是：**如何科学评测一个机器人是否真的能做长程日常家务，而不是只会在空白桌面上抓积木？**

### 5.1 基准规模、演化脉络与许可边界 \{#behavior1k-scope-and-license}

**BEHAVIOR-1K** 由斯坦福大学等机构联合提出（初步版本发表于 **CoRL 2022**，PMLR；扩展版本见 [`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227)，官方仓库 [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K)）。

> **论文公开规模与许可口径**：据一手 arXiv 摘要（**论文报告背景值，非本仓复现**），BEHAVIOR-1K 基于人类需求调查设计，涵盖 **`1,000` 项日常人类活动**（如清洁、烹饪、整理、园艺与办公杂务），落地于 **`50` 个多样化交互场景**（住宅、办公室、花园、餐厅等），包含 **`9,000+` 个具备语义与物理属性标注的交互物体**。许可方面需特别区分：**仓库源码采用 MIT License**，但所依赖的底层仿真平台（如 NVIDIA Isaac Sim / Omniverse）、第三方 3D 场景/物体资产及数据包分别受**独立的 EULA 与数据集服务条款约束**（例如安装脚本中需显式确认的 NVIDIA EULA 与 BEHAVIOR Data Bundle 协议）。商业使用、云端镜像分发或二次再发布资产前，务必逐项审查相应协议文本。

### 5.2 OmniGibson 多物理场仿真栈 \{#behavior1k-omnigibson}

支撑 BEHAVIOR-1K 的底层引擎是 **OmniGibson**（构建于 NVIDIA Omniverse / Isaac Sim 生态之上）。与偏重轻量刚体接触的经典基准（如 PyBullet 版 CALVIN 或早期 MuJoCo 桌面基准）相比，OmniGibson 的关键跃迁在于同时面向家庭长程任务提供：

- **多物理场建模能力**：支持刚体、带关节/铰链的可交互家具（门、抽屉、烤箱、开关）、可变形体/布料，以及流体与颗粒介质交互；
- **丰富光学与多模态渲染**：支持高分辨率 RGB-D、语义/实例分割与多相机配置（具体渲染模式与传感器组合依任务与硬件算力配置而异）；
- **高语义密度场景**：将几何资产与房间拓扑、可交互物体状态机绑定，使“倒一杯热水并把湿毛巾放在架子上”这类跨房间、跨物态任务成为可自动初始化和自动判分的仿真环境。

**工程算力权衡**：这种高保真多物理场能力并非免费午餐——OmniGibson 对 GPU 显存、渲染管线、资产磁盘空间与场景冷启动时间的要求远高于轻量 CPU/桌面仿真器。关于主流 GPU 仿真器（Isaac Lab / MuJoCo Warp / Genesis / OmniGibson）的定位取舍，可交叉阅读 [仿真工具第 6 章：GPU 仿真引擎与世界基础模型选型](/docs/foundations/simulation/gpu-simulators-and-world-models)。

### 5.3 BDDL 一阶逻辑定义与 Object States \{#behavior1k-bddl-and-states}

BEHAVIOR-1K 之所以能把 1,000 项开放日常活动变成**可自动化初始化、可机器验证目标**的评测基准，核心依赖两层抽象：

1. **BDDL**（Behavior Domain Definition Language）：受规划领域经典 PDDL 启发的形式化一阶逻辑语言，用来描述每个活动的参与者集合（`:objects`）、初始状态约束（`:init`）以及成功判定的目标逻辑公式（`:goal`）。下面展示一段**概念示意**（仅用于说明 BDDL 语法直觉，非某特定官方任务版本原文件逐字拷贝）：

```lisp
;; 概念示意：说明 BDDL 如何以一阶逻辑表达“切片后放入碗中并保持桌面工具归位”
(define (problem slice_vegetable_concept_demo)
  (:domain omnigibson)
  (:objects
    apple.n.01_1 - apple.n.01
    bowl.n.01_1 - bowl.n.01
    knife.n.01_1 - knife.n.01
    countertop.n.01_1 - countertop.n.01
  )
  (:init
    (ontop apple.n.01_1 countertop.n.01_1)
    (ontop bowl.n.01_1 countertop.n.01_1)
    (ontop knife.n.01_1 countertop.n.01_1)
    (not (sliced apple.n.01_1))
  )
  (:goal
    (and
      (sliced apple.n.01_1)
      (forall (?slice - apple.n.01)
        (inside ?slice bowl.n.01_1))
    )
  )
)
```

2. **Object States**（语义与物理扩展状态）：底层物理引擎只维护位置、速度与接触冲量，无法直接回答“苹果切开了吗”“毛巾湿透了吗”“牛排烤熟了吗”。OmniGibson 为可状态化物体挂接了一组 `Object States`，把物理条件映射为可读写的语义谓词：
   - **空间拓扑态**：如 `ontop`、`inside`、`nextto`（支撑、包含与邻近关系）；
   - **热与物态变化**：如 `temperature`（温度）、`cooked`、`frozen`（在热源附近升温或达到烹饪/冷冻阈值）；
   - **流体与表面附着**：如 `soaked`（吸液浸湿）、`covered` / `stained`（表面沾染/涂覆）；
   - **结构与功能开关**：如 `sliced`（切割分裂）、`open`（门/抽屉开启）、`toggled_on`（电器开启）。

**必须认清的近似边界**：`Object States` 是面向长程任务语义评测的工程抽象。例如，物体升温、吸液浸湿或切割状态转换通常采用基于接触/邻近/阈值的物理启发式或简化模型，而非完整的有限元热传导、多相流体动力学或断裂力学。因此，在 BEHAVIOR-1K 上满足 `(soaked cloth)` 或 `(cooked food)` 证明策略完成了**语义正确的操作流程与粗粒度物理交互**，但不能直接等同于真实厨房里的精细刀工力学或热化学控制保真度。

### 5.4 BEHAVIOR Challenge 评测协议与防作弊边界 \{#behavior1k-challenge-protocol}

基于 BEHAVIOR-1K 的年度 **BEHAVIOR Challenge**（具体年份赛题列表、本体约束与评分细节以对应年度官方仓库/规则为准）围绕**长程移动操作**设计了比单步桌面基准更立体的评测维度：

- **部分完成度 / Q-score**（目标谓词满足度）：长程任务往往包含多步骤与复合子目标，纯二元 `0/1` 成功率在早期研究中信号过于稀疏。官方评测引入按 **BDDL 目标条件/子句满足比例**衡量的任务得分（如 `Q-score`）配合完整任务成功率，区分“一步未动”与“已完成 80% 关键步骤但差最后一步收尾”；
- **执行效率与环境扰动代价**：除目标达成度外，评测通常还关注**仿真耗时**、**底盘移动距离 / 关节运动代价**以及**无关物体扰动/错位程度**（disarrangement）——避免策略靠“一路横冲直撞推翻满屋家具”侥幸满足单一目标谓词（呼应 [VLA-Arena 安全代价 CC](/docs/practices/robot-arm/imitation-learning/placeholder#vla-arena) 的设计哲学）。

**评测报告四条防混淆红线**：

1. **锁定赛事年份、代码 commit 与任务子集**：不同年份 Challenge 的资产版本、任务子集、本体接口与评分公式可能演进，绝不能跨届混表横比。
2. **严禁混淆观测权限**：区分“读取特权 `Object States` / 物体真值位姿的规划器”与“仅依赖机载 RGB-D + 本体状态的端到端视觉策略”。
3. **隔离场景与实例**：若使用官方示教数据或仿真扩增数据微调，必须核查是否与留出评估场景/物体初始化实例重合。
4. **同步披露成本与扰动**：不要只报单个最高 `Q-score` 而隐去完整成功率、超时比例、移动距离与无关物体打乱/碰撞统计。

---

## 6. 与站内基准生态的互补对比矩阵 \{#ecosystem-comparison}

MimicGen、DexMimicGen 与 BEHAVIOR-1K 并非互相替代，而是与站内 [具身数据飞轮 §7](/docs/practices/robot-arm/imitation-learning/placeholder#benchmarks) 覆盖的 LIBERO、RoboCasa365 和 RoboTwin 2.0 构成“**轨迹合成 → 桌面/厨房泛化 → 双臂强域随机化 → 长程多物理场家务**”的分层栈：

<div className="wide-table">

| 系统 / 基准 | 角色定位 | 底层仿真与技术栈 | 目标本体与任务焦点 | 核心扩增 / 评测机制 | 许可与资产核查要点 | 算力边界与常见误区 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MimicGen**（[`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596)） | **自动化数据生成器**（单臂为主） | 兼容 robosuite / MuJoCo 等仿真栈（含 Isaac 生态延伸） | 单臂高精度装配、多阶段桌面操作与部分移动任务 | 物体中心子任务切分 + 式 $\eqref{eq:mimicgen-se3-warp}$ $\mathrm{SE}(3)$ 变换 + 线性插值拼接 + 仿真验证 | 代码：**NVIDIA Source Code License**；公开数据：**CC-BY 4.0** | 大规模 rollout 需 GPU/多核并发；误区：把刚体变换用于软体/流体或跳过物理成功验证 |
| **DexMimicGen**（[`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185)） | **自动化数据生成器**（双臂灵巧手） | 仿真双臂与灵巧手环境 | 双臂协同与多指灵巧手操作（含人形分拣等） | 三类子任务：**Parallel/Asynchronous**、**Coordination**、**Sequential** 顺序约束 | 代码：**NVIDIA License / NVIDIA Source Code License**；数据：**CC-BY 4.0**（以 commit 原文为准） | 接触与碰撞检查开销高；误区：忽略双臂异步自碰撞与闭链内力误差 |
| **BEHAVIOR-1K**（[`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227)） | **长程多物理场评测基准** | **OmniGibson**（Omniverse / Isaac Sim） | 移动操作与日常家务（`1,000` 活动 / `50` 场景 / `9,000+` 物体） | **BDDL** 一阶逻辑目标 + **Object States** + `Q-score` 与效率/扰动指标 | 代码：**MIT License**；第三方 3D 资产、数据集与 Isaac Sim 运行时受**独立 EULA / TOS** 约束 | 对 GPU 显存、磁盘与渲染算力要求最高；误区：跨届混比、将特权状态与纯视觉结果混排 |
| **LIBERO**（站内 [§7.1](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks)） | 经典单臂桌面基座基准 | MuJoCo / robosuite（CPU 物理 + EGL） | 单臂桌面空间/物体/目标/长程套件 | 终身学习与知识迁移划分（常配合 LIBERO-Plus/PRO 防饱和诊断） | 遵循其官方开源仓库许可 | 单机易启动、生态成熟；误区：将同分布原版饱和成绩等同于真实泛化 |
| **RoboCasa365**（[`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356)，站内 [§7.2.3](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365)） | 厨房生态预训练与评测基准 | MuJoCo / robosuite 写实厨房资产 | 家庭厨房移动操作（原子 + 复合任务） | 预训练 / 目标域（已见与未见复合）/ 终身学习三协议（数据管线融合 MimicGen 类扩增） | 遵循 `robocasa/robocasa` 仓库与资产许可 | 渲染与内存开销高于 LIBERO；误区：混报 `Atomic-Seen` 与 `Composite-Unseen` 均值 |
| **RoboTwin 2.0**（[`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088)，站内 [§7.2.4](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2)） | 双臂数字孪生生成与评测 | SAPIEN 物理引擎 | `5` 种双臂本体协同操作与 Sim2Real | 本体适配抓取 + 5 轴强域随机化 + `demo_clean` vs `demo_randomized` 双轨 | 遵循 `RoboTwin-Platform/RoboTwin` 与资产许可 | 需核对仿真与真机夹爪几何差异；误区：混淆 clean 与 randomized 轨道成绩 |

</div>

**务实选型组合建议**：

- **单臂桌面快速扩增与策略消融**：少量遥操作 → **MimicGen** 生成多样初始位姿轨迹 → 用 **LIBERO** + **LIBERO-Plus / LIBERO-PRO** 做鲁棒性与反记忆体检；
- **厨房/移动操作大规模合成与迁移**：结合 **RoboCasa365** 的程序化厨房场景与合成管线，严格分开 `Composite-Unseen` 目标评测；
- **双臂协同与灵巧手数据冷启动**：用 **DexMimicGen** 处理三类双臂子任务并严检自碰撞，叠加 **RoboTwin 2.0** 的 `demo_clean` / `demo_randomized` 双轨域随机化验收；
- **终极长程家务与多物理场验证**：当策略跨过桌面与刚体阶段后，再迁入 **BEHAVIOR-1K / OmniGibson** 做长程 `BDDL` 目标、`Object States`、效率与环境扰动综合评估。

---

## 7. 纯 CPU 离线质量审计清单与 GPU 仿真集群边界 \{#cpu-audit-and-gpu-boundary}

并不是所有环节都必须等拿到多卡 GPU 集群才能开工。把**数据质量审计与防泄露检查**前移到纯 CPU 本地机器，往往能在启动昂贵 GPU 训练前提前拦下绝大部分致命数据 bug。

### 7.1 纯 CPU 可执行的离线质量审计清单 \{#cpu-quality-audit}

| 审计维度 | 检查内容（纯 CPU 可完成） | 典型暴露的合成数据故障 | 处置原则 |
| :--- | :--- | :--- | :--- |
| **1. Schema 与时间戳单调性** | 必填键完整、无 `NaN`/`Inf`、`timestamp` 严格递增、`dt` 波动阈值、`(episode_index, frame_index)` 连续性 | 多进程导出错位、视频/状态掉帧、浮点异常值污染归一化统计量 | **显式报错并记录 episode ID**，修复导出管线而非跳过异常 |
| **2. 关节限位与跳变阈值** | 关节位置落在配置软/硬限位 `[q_min, q_max]` 内；单步位移/速度 $\Delta q / \Delta t$ 未越过物理上限 | 插值段触发 IK 分支翻转、腕部 $180^\circ$ 跳变、弧度/角度单位混用 | 标记可疑帧区间与峰值通道，交回仿真/规划侧复核 |
| **3. 夹爪–物体几何距离粗检** | *仅在包含特权物体位姿/包围盒日志时可执行*：闭合抓取时刻 TCP–目标中心欧氏距离阈值、过渡段对已知障碍 AABB/包围球的侵入粗检 | 参考物体绑定错误、源示教夹爪过早闭合、直线插值横穿障碍物中心 | **声明粗检 ≠ 精确网格碰撞**：命中仅作告警复查，不代替仿真物理接触引擎 |
| **4. 重复卡死帧过滤诊断** | 连续低运动幅值/全零动作增量、或连续相同图像哈希的持续时长占比 | 顺序约束等待死锁、仿真物理卡死、遥操作起手长时间犹豫帧 | **报告停滞区间与占比**，结合任务语义人工裁决（严禁无条件删掉任务必需的稳定停顿） |
| **5. Group Split 防泄露核验** | 以 `source_demo_id`、场景布局 ID、物体实例 ID 等分组键检查 `train` / `val` / `test` 集合交集为空；归一化统计量仅由 `train` 计算 | 同一条源人工示教扩增出的轨迹同时落入训练与验证集，制造虚假高分 | **硬性门禁**：任意血缘键交集非空直接阻断训练 |

下面是一份**纯 Python 3 标准库概念验证参考骨架**（**注意：本段为教学参考骨架，非本仓已针对具体数据集实测运行的生产脚本**；所有阈值均为可配置占位参数，函数**只输出结构化告警报告，绝不做静默截断、删帧或原地覆写原始数据**）：

```python
"""
概念参考骨架（纯 Python 3 标准库）：自动化扩增轨迹离线质量审计。
声明：非本仓已运行实测脚本；所有数值阈值均为占位示例，接入具体本体前须据规格标定。
原则：只报告可疑索引与原因码，严禁静默截断、删帧或原地覆盖原始数据。
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Dict, List, Mapping, Optional, Sequence, Set, Tuple


@dataclass(frozen=True)
class AuditConfig:
    expected_dt_s: float  # 控制周期（秒），例如由 meta/info.json fps 倒数填入
    dt_rel_tol: float  # 允许的相对时间戳抖动比例
    q_min: Sequence[float]  # 各关节下限（与 q 维度、单位严格一致）
    q_max: Sequence[float]  # 各关节上限
    max_joint_step_rad: Sequence[float]  # 单步最大允许关节跳变量
    stall_eps: float  # 判定静止/卡死的关节位移范数阈值
    max_stall_run_steps: int  # 连续静止告警阈值（步数）
    grasp_prox_max_m: Optional[float] = None  # 可选：TCP-目标物体粗检距离阈值（米）


@dataclass
class EpisodeAuditReport:
    episode_id: str
    source_demo_id: str
    flags: List[str] = field(default_factory=list)
    details: Dict[str, List[Tuple[int, str]]] = field(default_factory=dict)

    def add_issue(self, code: str, frame_idx: int, message: str) -> None:
        if code not in self.flags:
            self.flags.append(code)
        self.details.setdefault(code, []).append((frame_idx, message))


def _all_finite(values: Sequence[float]) -> bool:
    return all(math.isfinite(float(v)) for v in values)


def _euclid(a: Sequence[float], b: Sequence[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def audit_episode(
    episode: Mapping[str, object],
    cfg: AuditConfig,
) -> EpisodeAuditReport:
    """对单条轨迹执行只读质量审计，不修改也不截断输入数据。"""
    ep_id = str(episode.get("episode_id", "<missing>"))
    src_id = str(episode.get("source_demo_id", "<missing>"))
    report = EpisodeAuditReport(episode_id=ep_id, source_demo_id=src_id)

    for key in ("timestamps_s", "joint_pos", "episode_id", "source_demo_id"):
        if key not in episode:
            report.add_issue("MISSING_FIELD", -1, f"missing required key: {key}")
    if "MISSING_FIELD" in report.flags:
        return report

    ts = episode["timestamps_s"]  # type: ignore[assignment]
    qs = episode["joint_pos"]  # type: ignore[assignment]
    if len(ts) != len(qs) or len(ts) < 2:
        report.add_issue("LENGTH_MISMATCH", -1, f"len(ts)={len(ts)}, len(qs)={len(qs)}")
        return report

    n_dof = len(cfg.q_min)
    if not (len(cfg.q_max) == n_dof and len(cfg.max_joint_step_rad) == n_dof):
        raise ValueError("AuditConfig joint dimension mismatch")

    stall_run = 0
    for i in range(len(ts)):
        t_i = float(ts[i])
        q_i = qs[i]
        if not math.isfinite(t_i) or len(q_i) != n_dof or not _all_finite(q_i):
            report.add_issue("NON_FINITE_OR_DOF", i, "invalid timestamp or joint vector")
            stall_run = 0
            continue

        # 1) 关节软/硬限位核查
        for j, q_val in enumerate(q_i):
            if q_val < cfg.q_min[j] or q_val > cfg.q_max[j]:
                report.add_issue("JOINT_LIMIT", i, f"joint {j}={q_val:.4f} out of bounds")

        # 2) 时间戳单调性、步长抖动、关节跳变与连续卡死检测
        if i > 0 and math.isfinite(float(ts[i - 1])) and len(qs[i - 1]) == n_dof and _all_finite(qs[i - 1]):
            dt = t_i - float(ts[i - 1])
            if dt <= 0.0:
                report.add_issue("NON_MONOTONIC_TS", i, f"dt={dt:.6f} <= 0")
            elif abs(dt - cfg.expected_dt_s) > cfg.dt_rel_tol * cfg.expected_dt_s:
                report.add_issue("DT_JITTER", i, f"dt={dt:.6f} vs expected={cfg.expected_dt_s:.6f}")

            diffs = [abs(q_i[j] - qs[i - 1][j]) for j in range(n_dof)]
            for j, d_j in enumerate(diffs):
                if d_j > cfg.max_joint_step_rad[j]:
                    report.add_issue("JOINT_JUMP", i, f"joint {j} step={d_j:.4f} exceeds threshold")

            if math.sqrt(sum(d * d for d in diffs)) < cfg.stall_eps:
                stall_run += 1
                if stall_run == cfg.max_stall_run_steps:
                    report.add_issue("STALL_RUN", i, f"stalled >= {stall_run} consecutive steps")
            else:
                stall_run = 0

    # 3) 可选：夹爪闭合时刻 TCP-目标物体粗检（需要特权位姿日志；不替代精确碰撞检测）
    if cfg.grasp_prox_max_m is not None:
        tcp = episode.get("tcp_pos_m")
        obj = episode.get("target_obj_pos_m")
        grasp_events = episode.get("grasp_close_indices")
        if tcp is not None and obj is not None and grasp_events is not None:
            for idx in grasp_events:  # type: ignore[union-attr]
                if 0 <= idx < len(tcp) and 0 <= idx < len(obj):  # type: ignore[arg-type]
                    dist = _euclid(tcp[idx], obj[idx])  # type: ignore[index]
                    if dist > cfg.grasp_prox_max_m:
                        report.add_issue("GRASP_PROX_COARSE", idx, f"dist={dist:.4f}m > {cfg.grasp_prox_max_m:.4f}m")

    return report


def check_group_split_disjoint(
    splits: Mapping[str, Sequence[Mapping[str, object]]],
    group_keys: Sequence[str] = ("source_demo_id", "scene_id", "object_instance_id"),
) -> List[str]:
    """核验训练/验证/测试划分在扩增血缘与场景/物体分组键上零重叠。"""
    violations: List[str] = []
    split_names = list(splits.keys())
    for key in group_keys:
        seen: Dict[str, Set[str]] = {}
        for name in split_names:
            seen[name] = {str(ep[key]) for ep in splits[name] if key in ep and ep[key] is not None}
        for i in range(len(split_names)):
            for j in range(i + 1, len(split_names)):
                overlap = sorted(seen[split_names[i]] & seen[split_names[j]])
                if overlap:
                    violations.append(
                        f"LEAKAGE on '{key}' between {split_names[i]} and {split_names[j]}: "
                        f"{len(overlap)} overlapping group(s)"
                    )
    return violations
```

### 7.2 必须交由 GPU 仿真集群执行的边界 \{#gpu-execution-boundary}

下表清晰界定纯 CPU 无法胜任、必须在具备合适 GPU 与存储资源的训练/仿真节点上执行的步骤：

| 工作负载 | 为何不能停留在纯 CPU 笔记本 | 所需硬件与产物边界 |
| :--- | :--- | :--- |
| **MimicGen / DexMimicGen 大规模并行 Rollout** | 多接触物理步进 + 多视角 RGB-D 渲染 + 大批量成功重试验证受吞吐与显存瓶颈制约 | GPU 渲染/物理集群 + 固定仓库 commit 与随机种子清单，产出带 `source_demo_id` 的 Parquet/HDF5/MP4 与失败原因日志 |
| **BEHAVIOR-1K / OmniGibson 多物理场运行** | 依赖 NVIDIA Omniverse / Isaac Sim 运行时，包含软体、流体/颗粒、`Object States` 状态更新与复杂室内光影渲染 | 满足 Isaac Sim 驱动与显存规格的 RTX GPU 节点、独立大磁盘存储资产包、并显式审查与接受对应 EULA / TOS |
| **下游 VLA / ACT / Diffusion Policy 训练与闭环评测** | 视觉编码器训练、大规模视频解码与固定种子多回合渲染评测需要 GPU 算力 | 遵循 [可复现评测报告模板](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template)，同步汇报 `k/n`、95% Wilson CI、安全代价与失败回放规则 |

### 7.3 空白待实测回填记录表 \{#measurement-template}

在目标 GPU 仿真集群上实际跑通数据扩增或 BEHAVIOR-1K 评测后，按以下模板逐条据真实运行日志回填（**严禁预填估计值或挪用论文摘要数字**）：

| 实验标识 | 管线 / 仓库 commit | 任务与本体 | 源示教 $N_{\text{src}}$ | 尝试生成 $N_{\text{try}}$ | 通过物理 + CPU 审计 $N_{\text{pass}}$ | 主要失败/拦截原因 | 硬件与并行度 | 吞吐 / 耗时 | 下游固定种子 SR（`k/n`, 95% Wilson CI） | `source_demo_id` 隔离审计 | 备注 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| `<MimicGen run>` | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 |
| `<DexMimicGen run>` | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 | 待实测 |
| `<BEHAVIOR-1K eval>` | 待实测 | 待实测 | N/A | N/A | N/A | 待实测 | 待实测 | 待实测 | 待实测（含 `Q-score` 与扰动代价） | 待实测 | 待实测 |

---

## 8. 站内互链与一手参考文献 \{#links-and-references}

### 8.1 站内双向互链 \{#internal-links}

- **数据飞轮、机械臂总览与跨本体理论**：[具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder) · [机械臂系列总览](/docs/practices/robot-arm/placeholder) · [VLA 第 16 章：人类第一视角视频迁移与超大规模真机数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [具身数据集资源页](/docs/introduction/resources/datasets)
- **双臂、软体、仿真器与安全沙盒**：[VLA 第 15 章：双臂协同操作与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA 第 18 章：可变形物体操作](/docs/foundations/vla/deformable-object-manipulation) · [仿真工具第 6 章：GPU 仿真引擎与世界基础模型选型](/docs/foundations/simulation/gpu-simulators-and-world-models) · [仿真工具第 7 章：Newton 可微物理与下一代评测基准](/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks) · [双臂协同阻抗控制与内力分配沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)
- **LeRobot 真机、ACT / RECAP 复现与模仿学习基础**（当前仅中文）：[LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course) · [SO-101 + LeRobot 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [ACT 双臂操作训练实战](/docs/practices/vla/act) · [π₀.₅ + RECAP（LIBERO 复现）](/docs/practices/vla/recap) · [数据工程与模仿学习理论](/docs/foundations/rl-for-robotics/imitation-learning)

### 8.2 一手参考文献 \{#references}

1. Mandlekar, A., Nasiriany, S., Wen, B., Akinola, I., Narang, Y., Fan, L., Zhu, Y., & Fox, D. (2023). *MimicGen: A Data Generation System for Scalable Robot Learning using Human Demonstrations*. Conference on Robot Learning (CoRL) 2023. [arXiv:2310.17596](https://arxiv.org/abs/2310.17596) · [项目主页](https://mimicgen.github.io/) · [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen)（代码：NVIDIA Source Code License；数据：CC-BY 4.0）.
2. Jiang, Z., Xie, Y., Lin, K., Xu, Z., Wan, W., Mandlekar, A., Fan, L., & Zhu, Y. (2024/2025). *DexMimicGen: Automated Data Generation for Bimanual Dexterous Manipulation via Imitation Learning*. ICRA 2025. [arXiv:2410.24185](https://arxiv.org/abs/2410.24185) · [项目主页](https://dexmimicgen.github.io/) · [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen)（代码：NVIDIA License / NVIDIA Source Code License；数据：CC-BY 4.0，以所固定 commit 的 `LICENSE` 原文为准）.
3. Li, C., Zhang, R., Wong, J., Gokmen, C., Srivastava, S., Martín-Martín, R., Wang, C., Levine, G., Ai, W., Martinez, B., Yin, H., Lingelbach, M., Hwang, M., Hiranaka, A., Garlanka, S., Aydin, A., Lee, S., Sun, J., Anvari, M., Sharma, M., Bansal, D., Hunter, S., Kim, K.-Y., Lou, A., Matthews, C. R., Villa-Renteria, I., Tang, J. H., Tang, C., Xia, F., Li, Y., Savarese, S., Gweon, H., Liu, C. K., Wu, J., & Fei-Fei, L. (2022/2024). *BEHAVIOR-1K: A Human-Centered, Embodied AI Benchmark with 1,000 Everyday Activities and Realistic Simulation*（CoRL 2022 初步版，PMLR；2024 arXiv 扩展版）. [arXiv:2403.09227](https://arxiv.org/abs/2403.09227) · [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K)（代码：MIT License；第三方 3D 资产、数据集与 Isaac Sim 运行时受独立 EULA / 服务条款约束）.
4. RoboCasa365（站内详见 [§7.2.3](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365)）：[`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa).
5. RoboTwin 2.0（站内详见 [§7.2.4](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2)）：[`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin).
