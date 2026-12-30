---
title: "新一代人形全身通用控制与物理对齐前沿：HOVER、ExBody2、ASAP 与 GEAR-SONIC"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "系统拆解四代人形全身控制（WBC）前沿路线：HOVER 多模式指令掩码蒸馏、ExBody2 关键点/速度解耦与自动筛选、ASAP 两阶段残差动作物理对齐，以及 SONIC / GEAR-SONIC 大规模动捕扩展与 FSQ 统一运动 token 空间。"
---

# 新一代人形全身通用控制与物理对齐前沿：HOVER、ExBody2、ASAP 与 GEAR-SONIC

在[人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder)中，我们建立了从人类动捕重定向、参考状态初始化（RSI）、高斯跟踪奖励到上下肢耦合与 Sim2Sim 核查的完整工程底座。然而，一旦目标从“复刻某一段动作”升级为“**一台通用人形机器人既能走、能蹲、能挥手舞蹈，又能完成高动态跳跃与语言驱动的全身移动操作**”，传统单任务策略很快会撞上四道结构性瓶颈：

1. **指令空间碎片化**：导航偏好根部速度指令，上肢操作偏好关节角或末端位姿，VR 遥操作偏好头手 3D 关键点。为每种模式单独训练策略，既难维护也难以在同一回合内平滑切换。
2. **形态差异与数据脏噪**：直接模仿人类全球坐标关键点极易因骨架比例、质心和力矩上限不同而摔倒；海量动捕数据里也混杂大量物理不可行片段。
3. **高动态 Sim2Real 动力学失配**：保守的域随机化（DR）和手工系统辨识（SysID）难以捕捉齿轮背隙、顺应性、复杂摩擦与执行器滞后，在敏捷技能上容易出现相位落后或失稳。
4. **高层 VLA 与底层 29-DoF 的接口断层**：直接让数十亿参数的视觉-语言-动作大模型（VLA）高频回归全身关节角极易失衡，亟需紧凑、稳定且跨模式共享的底层运动表示。

本指南系统拆解 **HOVER**、**ExBody2**、**ASAP** 与 **SONIC / GEAR-SONIC** 四项代表性工作，梳理它们如何分别攻克上述四道瓶颈，并明确各自的数学形式化、算力/数据门槛、诚实验证边界与站内实践衔接路径。

---

## 1. 演进脉络全景 \{#evolution-roadmap}

四条路线并非彼此孤立，而是沿着“**统一控制接口 → 提升表现力与数据质量 → 对齐真机动力学 → 扩展规模并对接 VLA**”的主轴层层推进：

```mermaid
flowchart LR
    BASE["传统单任务基线<br/>周期相位步态 / DeepMimic / AMP"] --> HOVER["HOVER（ICRA 2025）<br/>arXiv:2410.21229<br/>统一多模式指令掩码 + Oracle 蒸馏"]
    BASE --> EXB["ExBody2（2024）<br/>arXiv:2412.13196<br/>关键点与速度解耦 + Teacher 自动筛选"]
    HOVER --> ASAP["ASAP（RSS 2025）<br/>arXiv:2502.01143<br/>两阶段残差动作模型 Sim2Real 物理对齐"]
    EXB --> ASAP
    HOVER --> SONIC["SONIC / GEAR-SONIC（2025）<br/>arXiv:2511.07820<br/>大规模动捕扩展 + FSQ 64 维统一 Token"]
    EXB --> SONIC
    ASAP --> SONIC
    SONIC --> VLA["上层语义与交互接口<br/>Isaac-GR00T N1.7 / VR 遥操作 / 实时运动学规划"]
```

| 演进阶段 | 核心发问 | 关键技术转折 | 与站内既有体系的衔接点 |
| :--- | :--- | :--- | :--- |
| **指令统一（HOVER）** | 能否用一个紧凑策略通吃导航、遥操作与操作指令？ | 把全身运动学模仿作为公共底座，用上/下肢独立掩码做多模式 DAgger 蒸馏 | 对应[运动跟踪 §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) 的架构演进 |
| **表现力与筛选（ExBody2）** | 如何在保证下肢稳健的同时学出丰富全身动作？ | 局部系关键点跟踪与根/全身速度解耦，Teacher 过滤物理不可行片段 | 缓解[运动跟踪 §2.3](/docs/practices/humanoid/motion-tracking/placeholder#retargeting) 的形态失配与脏数据问题 |
| **物理对齐（ASAP）** | 当 DR 与手工 SysID 仍跟不上敏捷动作时怎么办？ | 用真机轨迹训练仿真侧 $\Delta \mathbf{a}$ 模型修正动力学，再微调策略零样本部署 | 对照[Quaddle 残差 PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo)（部署期残差 vs 仿真期对齐） |
| **规模化与接口（SONIC）** | 运动跟踪能否像大模型一样靠规模涌现通用先验？ | 扩展模型/数据/算力，引入 FSQ 64 维统一运动 token 空间支撑 VR 与 VLA | 对接 [Unitree G1 第 3 章](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc)、[VLA 第 14 章 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) 与 [VLA 第 15 章](/docs/foundations/vla/bimanual-and-loco-manipulation) |

> [!NOTE]
> 本文中的数学方程用于**统一教学符号与直观呈现各路线核心机制**，并已明确标注为概念化形式化表达；具体张量维度、网络层数与奖励权重请以各论文原文与官方开源仓库实现为准。

---

## 2. HOVER：多模式指令掩码与 Oracle 蒸馏 \{#hover-multi-mode}

### 2.1 研究背景与核心洞察 \{#hover-insight}

**HOVER**（*Humanoid Versatile Controller*，`arXiv:2410.21229`，发表于 ICRA 2025，开源仓库 [NVlabs/HOVER](https://github.com/NVlabs/HOVER)）由 CMU、NVIDIA、UC Berkeley、UT Austin 与 UC San Diego 联合团队提出（Tairan He、Wenli Xiao、Toru Lin、Zhengyi Luo、Zhenjia Xu、Zhenyu Jiang、Jan Kautz、Changliu Liu、Guanya Shi、Xiaolong Wang、Linxi "Jim" Fan 与 Yuke Zhu）。

它的出发点非常直白：导航需要根部速度/朝向，桌面操作需要上肢关节角，VR 遥操作（如头显与手柄）需要头手 3D 位置。如果为每一种输入空间分别训练专才策略（specialist），系统不仅臃肿，也无法在同一条任务轨迹内无缝切换模式。HOVER 的核心洞察是：**全身运动学动作模仿（full-body kinematic motion imitation）是覆盖各类人形任务的公共抽象**，只需将多模式稀疏/异构指令蒸馏进同一个紧凑网络，即可得到统一通用控制器（论文涵盖超过 **15 种**控制模式，项目报道参数规模约 **1.5M** 并在 Unitree H1 等平台上零样本迁移）。

### 2.2 指令掩码机制与 Oracle-Student 蒸馏形式化 \{#hover-formulation}

HOVER 将多模式统一控制器拆为两步：**先训全知特权 Oracle**（PPO），**再用指令掩码经 DAgger 蒸馏为 Student 通用策略**。

记完整全身参考指令向量为 $\mathbf{c}_t = \bigl[\mathbf{c}_t^{\text{root}},\; \mathbf{c}_t^{\text{dof}},\; \mathbf{c}_t^{\text{kp}}\bigr]$，分别涵盖根部运动状态（线速度/朝向/高度等）、局部关节角以及三维关键点位姿。在 Student 蒸馏阶段，从模式集合与稀疏度分布中采样上肢/下肢独立的二值掩码 $\mathbf{m}_t = \mathbf{m}_t^{\text{mode}} \odot \mathbf{m}_t^{\text{sparse}} \in \{0, 1\}^{d_c}$：

$$
\begin{equation}\label{eq:hover-masked-cmd}
\tilde{\mathbf{c}}_t = \mathbf{m}_t \odot \mathbf{c}_t, \qquad
\mathbf{o}_t^{\text{stu}} = \bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \tilde{\mathbf{c}}_t,\; \mathbf{m}_t\bigr)
\end{equation}
$$

式 $\eqref{eq:hover-masked-cmd}$ 为机制概念化表达：

- $\odot$ 表示逐元素乘积；**模式掩码** $\mathbf{m}_t^{\text{mode}}$ 决定当前激活哪一类控制语义（例如仅保留根速度 + 双腕 3D 位姿，模拟移动操作），**稀疏掩码** $\mathbf{m}_t^{\text{sparse}}$（如对上下肢独立按伯努利分布采样）则迫使策略在部分信息缺失时依赖全身运动先验合理补全其余关节。
- 显式将 $\mathbf{m}_t$ 拼入 Student 观测 $\mathbf{o}_t^{\text{stu}}$，能消除“指令为 0”与“该通道被屏蔽”的语义歧义；$\mathbf{s}_t^{\text{prop}}$ 与 $\mathbf{h}_t^{\text{hist}}$ 分别表示机载本体状态与历史观测窗口。

在 DAgger 迭代中，让 Student $\pi_\theta$ 在仿真环境中按自身分布滚动采样轨迹 $\mathcal{D}_k$，并向已收敛的特权全知教师 $\pi_{\text{oracle}}(\cdot \mid \mathbf{s}_t^{\text{priv}}, \mathbf{c}_t)$（拥有完整参考目标 $\mathbf{c}_t$ 与特权物理状态 $\mathbf{s}_t^{\text{priv}}$）查询动作标签，最小化蒸馏损失：

$$
\begin{equation}\label{eq:hover-dagger}
\min_{\theta}\; \mathbb{E}_{(\mathbf{o}_t^{\text{stu}},\, \mathbf{s}_t^{\text{priv}},\, \mathbf{c}_t,\, \mathbf{m}_t) \sim \mathcal{D}_k}
\Bigl[
  \bigl\|\pi_\theta\bigl(\mathbf{o}_t^{\text{stu}}\bigr) - \pi_{\text{oracle}}\bigl(\mathbf{s}_t^{\text{priv}}, \mathbf{c}_t\bigr)\bigr\|_2^2
\Bigr]
\end{equation}
$$

### 2.3 工程实现线索与局限 \{#hover-engineering}

- **仓库流程锚点**：依据 [NVlabs/HOVER](https://github.com/NVlabs/HOVER) 公开说明，第一步通过 `scripts/rsl_rl/train_teacher_policy.py` 在大规模重定向人类动捕（如 AMASS）上使用 Isaac Lab + PPO 训练 Oracle；第二步通过 `scripts/rsl_rl/train_student_policy.py` 配置 `distill_mask_modes = DISTILL_MASK_MODES_ALL` 与 `distill_mask_sparsity_randomization_enabled = False` 训练通用 Student（专才与通用配置默认均关闭稀疏度随机化）。需注意概念与代码实现的差异：论文公式中引入了按伯努利分布采样的概念化稀疏掩码 $\mathbf{m}_t^{\text{sparse}}$，但官方仓库 README 明确建议关闭稀疏度随机化，指出当前按论文实现的随机化策略可能导致动作歧义（motion ambiguity）。
- **核心优势**：运行时仅需切换掩码向量 $\mathbf{m}_t$ 即可在同一回合内从“纯速度行走”切换至“头手 3D 跟踪”或“上肢关节控制”，无需重新加载模型或经历策略跳变。
- **边界与局限**：HOVER 主要解决**控制接口统一**问题；若真机执行器存在严重未建模动力学偏差，纯仿真训练策略在极高动态敏捷动作上仍受限于 Sim2Real 鸿沟（这正是 ASAP 重点攻关之处）。

---

## 3. ExBody2：关键点与速度解耦及自动化数据筛选 \{#exbody2-decoupling}

### 3.1 研究背景与核心痛点 \{#exbody2-insight}

**ExBody2**（*Advanced Expressive Humanoid Whole-Body Control*，`arXiv:2412.13196`，关联开源仓库 [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2)，沿袭早期 ExBody 路线）由 Mazeyu Ji、Xuanbin Peng、Fangchen Liu、Jialong Li、Ge Yang、Xuxin Cheng 与 Xiaolong Wang（UCSD、UC Berkeley、MIT 等团队）提出。

它的核心出发点是：早期全身模仿方法常把**全局三维关键点精确追随**与**下肢落脚稳定**硬绑在一起，一旦人类动作包含大跨步、急转身或超出机器人力矩/关节限位的姿态，僵硬地追踪全球坐标会瞬间拖垮重心平衡；此外，原始动捕数据集里充斥大量“看起来酷但对目标机器人物理不可行”的片段，强行训练反而污染梯度。

### 3.2 关键点—速度解耦与两步 Teacher-Student 过滤 \{#exbody2-formulation}

ExBody2 用两项互补设计破解上述难题：

1. **全身速度跟踪与关键点跟踪解耦**（Keypoint-Velocity Decoupling）：将用于表达姿态风格的关键点（body landmarks）变换到机器人**局部坐标系**中追踪，不再强锁世界坐标绝对偏移；同时用独立的**速度跟踪项**驱动整机与根部推进，避免局部摆动误差干扰整体平衡与行进。概念化目标可写为：

$$
\begin{equation}\label{eq:exbody2-decoupling}
r_t^{\text{exb2}} =
  w_{\text{vel}}\, r_{\text{vel}}\!\bigl(\mathbf{v}_t^{\text{root}}, \mathbf{v}_t^{\text{ref}}\bigr)
  + w_{\text{kp}}\, r_{\text{kp}}\!\bigl(\mathbf{p}_{t,\text{local}}^{\text{kp}}, \mathbf{p}_{t,\text{local}}^{\text{kp,ref}}\bigr)
  + w_{\text{dof}}\, r_{\text{dof}}\!\bigl(\mathbf{q}_t, \mathbf{q}_t^{\text{ref}}\bigr)
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

式 $\eqref{eq:exbody2-decoupling}$ 表达的是解耦思想（非逐项复刻论文权重表）：局部系关键点项负责“**姿势像不像人**”（挥手、蹲伏、舞蹈、出拳等表现力），根速度与平衡项负责“**能不能稳稳走住**”，$\mathcal{R}_{\text{reg}}$ 则抑制过激力矩与抖动。这与本仓[运动跟踪 §3.3](/docs/practices/humanoid/motion-tracking/placeholder#rl-tracking) 讨论的高斯跟踪奖励与锚点局部系思想一脉相承。

2. **Teacher 生成中间数据并自动过滤脏动作**：先训练拥有特权观测（真值根速度、精确连杆位置及环境物理属性）的 Teacher 策略在大量人类动捕与仿真数据上学习模仿，再让 Teacher 滚动生成**更符合机器人自身运动学约束的中间轨迹**，并依据追踪表现与摔倒/失稳判据**自动剔除物理不可行片段**，最后把精选后的可行技能蒸馏进仅依赖机载传感器的 Student 策略，部署至 Unitree G1 / H1 等平台完成行走、下蹲与舞蹈等全身表现力动作。

### 3.3 通用性与单动作精度的根本权衡 \{#exbody2-tradeoff}

ExBody2 论文摘要明确揭示了一个在工程立项中极易被忽视的规律：**“泛化覆盖面”与“特定动作追踪精度”之间存在显著权衡（versatility vs. tracking fidelity）**。论文报告在少量目标动作上对策略继续微调，能够明显提升这组动作的表现精度，但代价是其余动作的通用表现出现退化。

> **工程启示**：不要指望单一中小容量网络在零微调下同时做到“数百种动作全覆盖”和“高难单舞步丝滑无瑕”。产品原型阶段应先确定边界：展示特定节目或高频重复技能可做**定向微调专才**，构建通用底盘控制器则应保留**广泛数据多样性**并关注下节的动力学对齐或第 5 节的规模化方案。

---

## 4. ASAP：两阶段残差动作模型 Sim2Real 物理对齐 \{#asap-physics-alignment}

### 4.1 为什么常规 DR 与手工 SysID 困不住敏捷技能？ \{#asap-insight}

**ASAP**（*Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*，`arXiv:2502.01143`，RSS 2025，开源仓库 [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP)）由 CMU 与 NVIDIA 团队提出（Tairan He、Jiawei Gao、Wenli Xiao、Yuanhang Zhang、Zi Wang、Jiashun Wang、Zhengyi Luo、Guanqi He、Nikhil Sobanbabu、Chaoyi Pan、Zeji Yi、Guannan Qu、Kris Kitani、Jessica Hodgins、Linxi "Jim" Fan、Yuke Zhu、Changliu Liu 与 Guanya Shi）。

在执行跳跃、急停踢击、深蹲等**高动态敏捷全身动作**时，传统 Sim2Real 手段陷入两难：

- **域随机化**（DR）靠把摩擦、阻尼与质量区间拉宽来换鲁棒性，但范围过大往往逼出保守、迟钝的动作，牺牲动态爆发力；
- **手工系统辨识**（SysID）擅长标定刚体质量或单轴电机常数，却难以刻画复杂耦合下的传动背隙、未建模接触顺应性、线束阻尼与真实控制延迟。

### 4.2 两阶段残差动作对齐方程 \{#asap-formulation}

ASAP 提出**不盲调物理引擎参数，而是直接用真机轨迹在“动作空间”学习一个补偿模型 $\Delta \mathbf{a}_\phi$ 来拉齐仿真与现实转移**，完整闭环分为两个阶段：

**阶段一：预训练与真机轨迹采集**。在仿真器（如 IsaacGym）中利用重定向人类动捕预训练基础运动跟踪策略 $\pi_{\text{pre}}$，随后部署到物理机器人（如 Unitree G1）或跨仿真目标引擎（IsaacSim / Genesis）滚动采集真实轨迹序列 $\mathcal{D}_{\text{real}} = \{(\mathbf{s}_t^r, \mathbf{a}_t^r, \mathbf{s}_{t+1}^r)\}$（注意仓库数据管线显式要求保存真实执行的 `"action"` 键）。

**阶段二（a）：训练仿真侧残差动作模型**（Delta Action Model）。在仿真转移函数 $f_{\text{sim}}$ 的输入动作上叠加可学习修正量 $\Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)$，通过最小化仿真预测下一状态与实测下一状态的偏差，使“仿真器 + $\Delta \mathbf{a}_\phi$”的闭环转移逼近真实物理：

$$
\begin{equation}\label{eq:asap-delta-model}
\min_{\phi}\; \mathbb{E}_{(\mathbf{s}_t^r,\, \mathbf{a}_t^r,\, \mathbf{s}_{t+1}^r) \sim \mathcal{D}_{\text{real}}}
\Bigl[
  \bigl\|f_{\text{sim}}\bigl(\mathbf{s}_t^r,\; \mathbf{a}_t^r + \Delta \mathbf{a}_\phi(\mathbf{s}_t^r, \mathbf{a}_t^r)\bigr) - \mathbf{s}_{t+1}^r\bigr\|_{\mathbf{W}}^2
\Bigr]
\end{equation}
$$

（注：式 $\eqref{eq:asap-delta-model}$ 为概念化单步对齐写法，其中 $\mathbf{W}$ 为状态分量权重矩阵；实际实现也可结合多步滚动与历史窗口输入，并须避免对真实接触跳变产生过拟合。）

**阶段二（b）：冻结 $\Delta \mathbf{a}_\phi$ 并微调策略，部署时移除**。将学得的 $\Delta \mathbf{a}_\phi$ 冻结并嵌入仿真环境步进回路：

$$
\begin{equation}\label{eq:asap-aligned-sim}
\mathbf{s}_{t+1}^{\text{aligned}} = f_{\text{sim}}\bigl(\mathbf{s}_t,\; \mathbf{a}_t + \Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)\bigr),
\qquad
\pi_{\text{pre}} \xrightarrow{\;\text{RL 微调于对齐仿真}\;} \pi_{\text{ft}}
\end{equation}
$$

在对齐后的物理环境里用强化学习微调得到 $\pi_{\text{ft}}$。**关键工程差异在于推理期**：微调后的 $\pi_{\text{ft}}$ 已经吸收了真实物理响应规律，**真机部署时直接运行 $\pi_{\text{ft}}$ 即可，无需在线挂载残差动作模型 $\Delta \mathbf{a}_\phi$**。

### 4.3 与站内 Quaddle 残差 PPO 的本质对比 \{#asap-vs-quaddle}

> **站内对照**：[Petoi Quaddle 第 4 章：残差 PPO 入门](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) 采用的是**部署期策略侧残差**：$q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\,a_t, -1.2, 1.2)$，其残差网络 $a_t = \pi_{\text{res}}(o_t)$ **在运行时持续叠加于基准步态之上**（零残差即基线），适合小尺度舵机机器人低成本稳步提效。而 **ASAP** 的 $\Delta \mathbf{a}_\phi$ 属于**仿真侧物理失配矫正器**：仅在训练微调阶段修正仿真器，部署时只留一个干净的主策略 $\pi_{\text{ft}}$，不会增加端侧推理延迟或双网络失控耦合风险。两者都围绕“受限动作残差”做文章，但作用位置与生命周期截然不同。

此外，[LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) 基于 `HumanoidVerse` / `Human2Humanoid` 生态组织，支持跨引擎验证（如 IsaacGym → IsaacSim、IsaacGym → Genesis），是学习“跨仿真 Sim2Sim + 真机闭环物理对齐”的优质开源样板。

---

## 5. SONIC / GEAR-SONIC：大规模动捕扩展与 FSQ 统一运动 Token \{#sonic-gear-sonic}

### 5.1 把运动跟踪“做大”：三大扩展维度 \{#sonic-scaling}

**SONIC**（*Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*，`arXiv:2511.07820`，官方代码生态 [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl)）由 NVIDIA GEAR / NVlabs 团队发布（Zhengyi Luo、Ye Yuan、Tingwu Wang、Chenran Li、Fernando Castañeda 等共同一作，Linxi "Jim" Fan 与 Yuke Zhu 联合指导）。

此前的神经人形控制器普遍参数小、行为集合窄、只在少数几张 GPU 上训练。SONIC 的核心主张是：**只要拥有多样且大规模的人类动捕数据，运动跟踪本身就是天然的可扩展预训练任务**——无需为每种新技能手工设计繁琐奖励函数，只需沿着三个轴同步扩展（**以下均为论文摘要报告规模，非本仓复现**）：

| 扩展维度 | SONIC 论文摘要报告规模 | 证据标注 |
| :--- | :--- | :--- |
| **网络参数量** | **1.2M–42M 参数** | 论文摘要报告规模，非本仓复现 |
| **动捕数据体量** | **>100M 帧**（来自约 700 小时动捕） | 论文摘要报告规模，非本仓复现 |
| **训练算力消耗** | **约 21,000 GPU 小时（21k GPU hours）** | 论文摘要报告规模，非本仓复现 |

论文报告在此规模下，控制器展现出随算力与数据多样性稳步提升的扩展特性，并能够泛化至未见过的动作，使大规模运动跟踪成为通用人形控制的坚实基座。

### 5.2 FSQ 64 维统一运动 Token 空间与跨接口解耦 \{#sonic-fsq-tokens}

除了算力与数据扩展，SONIC 在工程接口上的另一项关键设计是引入基于 **FSQ（Finite Scalar Quantization，有限标量量化）** 的通用运动分词器，将异构来源的参考运动压缩进紧凑的 **64 维统一潜空间（motion token space）**。其概念化编码—量化—解码链路可表示为：

$$
\begin{equation}\label{eq:sonic-fsq}
\mathbf{z}_t = Q_{\text{FSQ}}\!\bigl(E_\psi(\mathbf{m}_t^{\text{ref}})\bigr) \in \mathcal{T}^{64},
\qquad
\mathbf{a}_t = D_\omega\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{z}_t\bigr)
\end{equation}
$$

式 $\eqref{eq:sonic-fsq}$ 概念化展示了三类关键模块：

1. **多源编码器 $E_\psi$**：将人类动捕片段、单目视频姿态、VR 遥操作目标或实时运动学规划器输出统一映射到潜向量；
2. **FSQ 量化瓶颈 $Q_{\text{FSQ}}$**：将每一维连续输出离散量化到有限标量网格上（无需复杂向量量化码本维护，抑制码本坍缩），形成结构规整的 **64 维运动 token**（位于 $\mathcal{T}^{64}$）；
3. **全身控制解码器 $D_\omega$**：结合机器人当前本体感知 $\mathbf{s}_t^{\text{prop}}$ 与 $\mathbf{z}_t$，在 `50 Hz` 下直接输出关节目标（例如 Unitree G1 的 `29-DoF` 全身指令），由底层伺服执行。

```mermaid
flowchart LR
    VR["VR 遥操作 / 头手追踪"] --> ENC["统一运动编码器 E"]
    KP["实时运动学规划器<br/>（导航 / 交互控制）"] --> ENC
    MC["人类动捕 / 视频估计"] --> ENC
    VLA["高层 VLA 模型<br/>（如 Isaac-GR00T N1.7）"] -->|"直接预测低频<br/>FSQ Motion Token"| FSQ["64 维 FSQ<br/>统一运动 Token 空间"]
    ENC --> FSQ
    FSQ --> DEC["GEAR-SONIC 底层解码器<br/>（50 Hz，结合本体状态）"]
    DEC --> DEPLOY["C++20 + TensorRT / ONNX Runtime<br/>Unitree SDK2 实时控制"]
    DEPLOY --> ROB["人形本体（如 Unitree G1 29-DoF）"]
```

**为什么上层 VLA 预测 FSQ Token 远优于直接回归全身关节角？** 高维连续 SMPL 姿态或 29-DoF 关节轨迹不仅维度高、相位敏感，且微小的预测噪声就可能破坏双足平衡；经 FSQ 约束后的紧凑 token 空间自带“人类物理可行运动先验”，大幅降低了多模态 Transformer 的学习难度，也让 **VR 遥操作、实时运动学规划与自主 VLA 移动操作共享同一套底层控制器**。这正对应本仓 [Unitree G1 第 3 章 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) 与 [VLA 第 14 章 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) 拆解的 `Isaac-GR00T N1.7 + GEAR-SONIC` 分层部署架构。

---

## 6. 四大路线多维横向对比 \{#comparison-matrix}

下表仅汇总各论文摘要、官方项目页与开源仓库中可核实的公开信息；**未核实或论文未统一口径的定量指标一律留空/标注，绝不编造横向排行榜**：

| 对比维度 | **HOVER** | **ExBody2** | **ASAP** | **SONIC / GEAR-SONIC** |
| :--- | :--- | :--- | :--- | :--- |
| **论文 / 会议 / 开源仓库** | [arXiv:2410.21229](https://arxiv.org/abs/2410.21229)（ICRA 2025）<br/>[NVlabs/HOVER](https://github.com/NVlabs/HOVER) | [arXiv:2412.13196](https://arxiv.org/abs/2412.13196)<br/>[jimazeyu/exbody2](https://github.com/jimazeyu/exbody2) | [arXiv:2502.01143](https://arxiv.org/abs/2502.01143)（RSS 2025）<br/>[LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) | [arXiv:2511.07820](https://arxiv.org/abs/2511.07820)<br/>[NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) |
| **核心攻克瓶颈** | 控制模式碎片化（导航/操作/遥操作） | 全球关键点追踪失衡 + 不可行脏数据 | 敏捷技能高动态 Sim2Real 动力学失配 | 通用 WBC 规模上限 + VLA/VR 统一接口 |
| **核心控制与对齐机制** | 上/下肢独立模式+稀疏掩码；特权 Oracle → DAgger 蒸馏（15+ 模式） | 局部关键点与速度解耦；Teacher 生成并自动过滤不可行动作 → Student | 两阶段：预训 + 真机数据训练仿真侧 $\Delta \mathbf{a}$ 模型 → 对齐仿真微调（部署期移除） | 大规模动捕跟踪预训练 + **FSQ 64 维统一运动 token 空间** + 实时运动学规划器 |
| **公开报告规模（非本仓复现）** | 项目报道约 `1.5M` 参数紧凑策略 | 人类动捕 + 仿真筛选混合数据（具体总小时数不作未核实估算） | 需少量目标/真机滚动轨迹训练 $\Delta \mathbf{a}$ 模型（跨 IsaacGym/IsaacSim/Genesis） | **1.2M–42M 参数 / >100M 帧 / 700 小时动捕 / 21,000 GPU 小时**（论文摘要值） |
| **代表硬件与部署形态** | Unitree H1 等（零样本迁移） | Unitree G1 / H1（行走、下蹲、舞蹈等） | Unitree G1（敏捷跳跃/踢击/全身技能） | Unitree G1（29-DoF，C++20 + TensorRT/ORT + SDK2，50 Hz） |
| **对上层 VLA / 交互友好度** | 高（切换掩码即可接手柄/VR/上肢规划） | 中（聚焦全身表现力动作跟踪与定向微调） | 中（专注底层动态保真，可作为上游控制器底座） | **极高**（统一 FSQ token 原生桥接 VR 与 `GR00T N1.7` 等 VLA） |
| **典型软件栈 / 生态** | Isaac Lab + `rsl_rl` | Isaac Gym + RL/蒸馏框架 | `HumanoidVerse` / `Human2Humanoid`（多引擎） | Isaac Lab 生态 + C++20 推理部署栈 |

> **为什么上表没有 MPJPE / MPKPE、成功率、延迟或真机连续运行时长？** 不同论文采用的动捕测试集、裁剪长度、机器型号（H1 vs G1 12/29-DoF）、控制频率与硬件防护条件各不相同，脱离原文复现实验条件拼凑横向表格极易误导工程选型。读者如需查阅分任务指标，请直接核对对应 arXiv 原文实验章节。

---

## 7. 硬件、动捕与算力门槛及诚实验证边界 \{#thresholds-and-boundary}

### 7.1 四档现实资源门槛与推荐路线 \{#resource-tiers}

| 资源档位 | 典型配置 | 可实操范围 | 不建议强行尝试 |
| :--- | :--- | :--- | :--- |
| **第 1 档：纯 CPU / 笔记本** | 无独显，仅浏览器与 Python | 阅读原理、运行 [LIPM 沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)、在[在线仿真实验室](/simulation)测试 G1/H1/MicroDuck 推撞、跑 [Quaddle 残差 PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) 小尺度对照 | 大规模并行 Isaac Lab / 动捕重训练 |
| **第 2 档：单卡工作站（16–24 GB VRAM）** | RTX 4080 / 4090 级 | 复现单任务 G1 12-DoF 基线、跑通 **HOVER / ExBody2 / ASAP** 的小规模调试与 Sim2Sim 验证、联调 **GEAR-SONIC** C++ 部署栈与推理客户端 | 复现 SONIC 级全量预训练（21k GPU 小时） |
| **第 3 档：实验室多卡节点（4–8× GPU）** | A100 / H100 / H200 级 | 完成 AMP 29-DoF（本仓曾用单卡 H200 约 11 h 跑 25k 轮）、完整 HOVER/ExBody2 蒸馏、微调 `ASAP` 与 `GR00T N1.7` 下游适配 | 从零全量训练百M帧级 WBC 基座 |
| **第 4 档：大规模训练集群（数十至上百 GPU）** | 分布式训练 + 高速存储 | 采集/清洗数百小时动捕与多源视频、复现 **SONIC** 量级预训练与跨本体通用基座迭代 | 个人或课程教学直接启动 |

**数据与传感器前置要求**：

- **动捕与重定向**：AMASS / LAFAN1 等公开数据集需先经历[运动跟踪 §2](/docs/practices/humanoid/motion-tracking/placeholder#retargeting) 的尺度对齐、足底锚定、李代数 $SO(3)$ IK 与五类伪影过滤；商业或私有动捕（光学/惯性套装、VR 头手追踪）需统一坐标系与采样率。
- **真机采集闭环**：ASAP 类方法需要具备安全吊架/保护绳、可靠的状态估计（IMU + 关节编码器，必要时叠加外部动捕真值对齐根位置）、高频完整日志（**必须同步落盘发送给电机的原始 `"action"` 指令与硬件时间戳**）以及紧急制动/软阻尼保护。

### 7.2 诚实声明：零幻觉与验证边界 \{#validation-boundary}

:::note[诚实声明：验证边界与证据来源]
1. **文献级综述而非本仓训练复现**：本文关于 HOVER、ExBody2、ASAP 与 SONIC / GEAR-SONIC 的方法机制、作者团队、开源仓库与公开规模（如 SONIC 摘要报告的 `>100M` 帧、`700` 小时动捕、`1.2M–42M` 参数与 `21k` GPU 小时）均核自公开 arXiv 摘要、项目页与官方仓库，**并非本仓库在本地 GPU 或实体人形机器人上重新训练与评测的结果**。
2. **零捏造定量指标**：本文**不包含也绝不捏造**任何未经核实或跨条件拼接的跟踪误差（MPJPE / MPKPE）、任务成功率、端侧推理延迟或真机连续运行时长数据。
3. **上机安全底线**：任何仿真策略迁入实体人形前，必须逐项通过[运动跟踪 §6 的 7 条 Sim2Sim 门禁](/docs/practices/humanoid/motion-tracking/placeholder#practice)，并结合真实台架辨识、悬空限速试运行与物理急停/吊架保护。
:::

---

## 8. 选型决策图与站内实践互链 \{#selection-and-links}

### 8.1 面向项目的路线选型决策图 \{#selection-guide}

```mermaid
flowchart TD
    Q0{"你的项目目标是什么?"}
    Q0 -->|"学习双足平衡与 RL 基础"| B1["站内 G1 12-DoF 周期相位基线<br/>+ LIPM 沙盒 + 在线仿真推撞"]
    Q0 -->|"无动捕，靠课程完成敏捷越障/起身"| B2["MicroDuck 12 步跳墙课程<br/>（对称损失 + midroll 反向课程）"]
    Q0 -->|"单一策略兼顾导航/遥操作/上肢控制"| H1["HOVER 多模式指令掩码蒸馏"]
    Q0 -->|"重点提升舞蹈/挥手等全身动作表现力"| E1["ExBody2 局部关键点/速度解耦<br/>+ 自动数据筛选"]
    Q0 -->|"仿真能跑但真机高动态动作发飘/落后"| A1["先排查 Sim2Sim 门禁与残差基线<br/>再评估 ASAP 仿真侧 Δa 对齐"]
    Q0 -->|"对接 VLA / VR 实现全身移动操作"| S1["GEAR-SONIC 预训练底座<br/>（FSQ Token）+ Isaac-GR00T N1.7"]
```

### 8.2 站内双向互链与译文状态 \{#internal-links}

- **运动跟踪与动态平衡主线**（三语已译）：[人形全身运动跟踪（Motion Tracking）](/docs/practices/humanoid/motion-tracking/placeholder) · [人形全身遥操作、闭环纠偏与视频学交互前沿（OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI）](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [足式/人形感知跑酷与柔顺上肢交互前沿（Extreme Parkour / PHP / GentleHumanoid / KungfuBot）](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point 仿真沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **模型驱动最优控制与运动规划互补**：[控制器第 9 章：最优控制与规划工程栈（Pinocchio / Crocoddyl / cuRobo）](/docs/foundations/controllers/optimal-control-and-motion-gen-stack)（对比基于解析动力学与预定义接触序列的全身最优控制，以及面向学习型策略的避障与动力学校验）
- **VLA 前沿与端侧三频栈（三语已译）**：[VLA 第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [VLA 第 14 章：开源轻量 VLA 与 GR00T N1 演进](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [VLA 第 15 章：双臂协同与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA 第 16 章：人类第一视角视频迁移与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **残差 PPO 对照**（EN 已译，IT 当前回退至中文原页）：[Petoi Quaddle 第 4 章：残差 PPO 入门与零残差基线](/docs/practices/quadruped/quaddle-mujoco/residual-ppo)
- **Unitree G1 进阶实战**（三语已译）：[Unitree G1 第 3 章：AMP、起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **无动捕跳墙课程**（当前仅中文，EN/IT 自动回退至中文原页）：[MicroDuck 12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum)
- **零配置在线实验**：打开[在线仿真实验室](/simulation)，在 Unitree G1 / H1 / H1-2 / MicroDuck 上体验闭环推撞恢复。

---

## 9. 一手论文与开源仓库 \{#references}

1. He, T., Xiao, W., Lin, T., Luo, Z., Xu, Z., Jiang, Z., Kautz, J., Liu, C., Shi, G., Wang, X., Fan, L., & Zhu, Y. (2024 / ICRA 2025). *HOVER: Versatile Neural Whole-Body Controller for Humanoid Robots*. [arXiv:2410.21229](https://arxiv.org/abs/2410.21229) · [NVlabs/HOVER](https://github.com/NVlabs/HOVER).
2. Ji, M., Peng, X., Liu, F., Li, J., Yang, G., Cheng, X., & Wang, X. (2024). *ExBody2: Advanced Expressive Humanoid Whole-Body Control*. [arXiv:2412.13196](https://arxiv.org/abs/2412.13196) · [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2).
3. He, T., Gao, J., Xiao, W., Zhang, Y., Wang, Z., Wang, J., Luo, Z., He, G., Sobanbabu, N., Pan, C., Yi, Z., Qu, G., Kitani, K., Hodgins, J., Fan, L., Zhu, Y., Liu, C., & Shi, G. (2025 / RSS 2025). *ASAP: Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*. [arXiv:2502.01143](https://arxiv.org/abs/2502.01143) · [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP).
4. Luo, Z., Yuan, Y., Wang, T., Li, C., Castañeda, F., Chen, S., Cao, Z.-A., Li, J., Minor, D., Ben, Q., Park, J., Sami, D., Wang, Z., Da, X., Ding, R., Hogg, C., Song, L., Lim, E., Jeong, E., He, T., Xue, H., Xiao, W., Yuen, S., Kautz, J., Chang, Y., Iqbal, U., Fan, L., & Zhu, Y. (2025). *SONIC: Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*. [arXiv:2511.07820](https://arxiv.org/abs/2511.07820) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl).
