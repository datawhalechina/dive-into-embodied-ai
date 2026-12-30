---
title: "足式/人形感知跑酷与柔顺上肢交互前沿：Extreme Parkour、PHP、GentleHumanoid 与 KungfuBot/PBHC"
sidebar_position: 6
displayed_sidebar: practicesHumanoidSidebar
description: "系统拆解足式与人形机器人从深度感知高敏捷跑酷（Extreme Parkour、Robot Parkour Learning、Humanoid Parkour Learning、PHP）、物理自适应高动态全身跟踪（KungfuBot / PBHC）到上肢弹簧阻抗柔顺安全人机交互（GentleHumanoid）的演进范式、概念数学形式化、许可选型矩阵、故障排查清单与真机安全/算力边界。"
---

# 足式/人形感知跑酷与柔顺上肢交互前沿：Extreme Parkour、PHP、GentleHumanoid 与 KungfuBot/PBHC

在前三篇人形运动控制教程——[人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder)、[新一代人形全身通用控制与物理对齐前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)与[人形全身遥操作、闭环纠偏与视频学交互前沿](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi)中，我们已经系统梳理了平地与常规地形上的动捕重定向、通用全身控制基座（HOVER / ExBody2 / ASAP / GEAR-SONIC）以及遥操作与人机交互采数范式。然而，当足式与人形机器人离开平坦实验场地、真正步入**非结构化障碍空间**与**近身人机共融场景**时，常规盲态行走与刚性位置跟踪立即暴露出三道硬核瓶颈：

1. **盲态稳态行走无法跨越大尺度非连续障碍**：仅靠本体感知（IMU + 关节编码器）与盲态抗推策略，机器人只能把凸起或坑洼当作接触瞬间才察觉的被动扰动；面对高台、宽沟、栏杆与低矮通道，必须依托前瞻视觉（尤其是机载前向深度相机）提前重塑起跳步态、起跳航向与全身角动量。
2. **高动态动作的物理可行性与跟踪带宽矛盾**：在高速武术踢击、腾空转身、撑跃攀爬等极限动态动作中，原始人类动捕数据往往混入违反机器人质心/摩擦/关节限位的不可行片段；同时，传统固定带宽的高斯跟踪奖励极易陷入“前期容差过窄拿不到梯度、后期容差过宽追不紧高难动作”的两难。
3. **刚性位置跟踪在近身人机接触中的安全悖论**：经典 RL 全身跟踪策略把一切外力视为待压制的干扰——一旦人类轻推手臂、牵引握手或机器人在狭小空间触碰易碎物，高刚度位置环立刻反向硬顶并输出接触力尖峰，既危及人员安全，也可能把双足自身推至倾覆。

本指南严格依据公开一手论文与官方开源仓库，围绕 **Extreme Parkour**、**Robot Parkour Learning**、**Humanoid Parkour Learning**、**Perceptive Humanoid Parkour**（PHP）、**KungfuBot / PBHC** 与 **GentleHumanoid** 六大代表性工作，拆解“深度感知高敏捷跑酷 → 物理自适应高动态全身跟踪 → 上肢弹簧阻抗柔顺交互”的技术脉络，给出概念化数学形式化、横向许可与工程矩阵、刚性跟踪与柔顺接触故障排查清单，以及真机安全与算力边界声明。

> [!NOTE]
> 本文为**公开一手文献与官方仓库技术综述**（并非本仓库在本地 GPU 或实体机器人上重新训练与实测的结果）。正文中方程用于**统一教学符号并直观呈现核心机制**，均已明确标注为概念教学形式化；具体网络超参数、奖励系数与传感器标定流程请以各篇 arXiv 原文及对应开源仓库实现为准。

---

## 1. 演进脉络与三类控制范式对比 \{#evolution-and-control-paradigms}

足式与人形机器人走向真实复杂物理世界，大致沿着三条既相互独立又在全身架构上加速汇合的技术主轴演进：从**盲态稳态行走**出发，分别向**外感知驱动的高敏捷越障跑酷**、**物理自适应的高动态全身动作跟踪**，以及**面向安全人机共融的上肢柔顺阻抗交互**突破。

```mermaid
flowchart LR
    BLIND["盲态稳态行走与刚性位置跟踪<br/>仅本体感知 / 固定带宽参考跟踪<br/>把障碍与外力视为被动扰动"]

    subgraph P1["范式 A：深度感知高敏捷跑酷"]
        EP["Extreme Parkour（ICRA 2024）<br/>arXiv:2309.14341 · 四足 A1<br/>特权 Scandots -> 深度蒸馏 + 自学习航向"]
        RPL["Robot Parkour Learning（CoRL 2023 Oral）<br/>arXiv:2309.05665 · 四足 A1 / Go1<br/>无动捕软穿透课程 -> 硬碰撞微调 + GRU"]
        HPL["Humanoid Parkour Learning（CoRL 2024）<br/>arXiv:2406.10759 · 人形 H1<br/>无动作先验深度视觉跑酷 + 手柄方向引导"]
        PHP["Perceptive Humanoid Parkour / PHP（RSS 2026）<br/>arXiv:2602.15827 · 人形 G1<br/>运动匹配串联原子技能 -> DAgger+RL 视觉学生"]
        EP --> HPL
        RPL --> HPL
        HPL --> PHP
    end

    subgraph P2["范式 B：物理自适应高动态全身跟踪"]
        PBHC["KungfuBot / PBHC（NeurIPS 2025）<br/>arXiv:2506.12851 · 人形 G1<br/>多步物理过滤重定向 + 双层自适应跟踪因子<br/>+ 非对称 Actor-Critic"]
    end

    subgraph P3["范式 C：上肢弹簧阻抗柔顺安全交互"]
        GH["GentleHumanoid（2025 预印本）<br/>arXiv:2511.04679 · 人形 G1 29-DoF<br/>肩-肘-腕弹簧阻抗参考动力学嵌入 WBC<br/>统一阻性/引导接触 + 任务可调安全力阈值"]
    end

    BLIND --> EP
    BLIND --> RPL
    BLIND --> PBHC
    BLIND --> GH
    PHP --> CONVERGE["未来融合方向<br/>外感知敏捷移动 + 高动态物理保真 + 安全柔顺交互"]
    PBHC --> CONVERGE
    GH --> CONVERGE
```

| 对比维度 | 范式 A：深度感知高敏捷跑酷 | 范式 B：物理自适应高动态全身跟踪 | 范式 C：上肢弹簧阻抗柔顺安全交互 |
| :--- | :--- | :--- | :--- |
| **代表系统** | **Extreme Parkour**、**Robot Parkour Learning**、**Humanoid Parkour Learning**、**PHP** | **KungfuBot / PBHC** | **GentleHumanoid** |
| **主观测通路** | 本体感知 + **机载前向深度相机**（训练期借助高程 Scandots / 地形特权信息）+ 低维速度或航向指令 | 本体感知 + 历史观测窗口 + 局部参考轨迹/相位（Critic 侧接入全局物理特权信息） | 本体感知 + 全身跟踪参考 + **接触力阈值条件 / 虚拟弹簧阻抗参考动力学** |
| **参考先验来源** | 无动作先验（软穿透课程或地形课程自发涌现）或**运动匹配串联**重定向人类原子技能（PHP） | 经多步物理可行性过滤与微分 IK 重定向的人类高动态动捕序列（武术、舞蹈等） | 人类运动先验 + 阻性接触锚点与人类姿态引导接触锚点联合建模 |
| **力交互特征** | 追求大冲击下的**短时爆发发力、足/手抓附与落地吸能**，环境以刚性不可移动地形障碍为主 | 追求高加速度、大角动量下的**精确瞬态轨迹跟踪与单/双脚稳健支撑**，外部接触以地面反力为主 | 主动管理**上肢与人类/易碎物体的持续接触力**，在“柔顺退让”与“受控支撑”间按任务调节 |
| **核心控制难点** | 深度噪点/盲区/帧率延迟、起跳时机耦合、跨技能长程平滑切换 | 原始参考含非物理违例、高动态动作对跟踪奖励带宽极其敏感、Sim2Real 滞后放大失稳 | 兼顾整条臂链运动学协调与下肢全身平衡，防止上肢让步破坏质心稳定或刚度失配颤振 |
| **典型适用边界** | 非结构化障碍穿越、高台攀爬、跨沟越栏、应急救援与野外敏捷巡检 | 复杂高动态全身技能表达、极限机动底层控制器预训练与动力学极限验证 | 近身人机协作（拥抱、握手、助起坐）、居家护理与易碎物接触丰富操作 |

---

## 2. 六大代表系统逐项拆解 \{#six-systems-breakdown}

本节严格核对 6 篇一手论文的作者团队、发表会议/年份、硬件平台、开源仓库与许可协议，聚焦各自的核心算法设计，**不引入未经同条件核验的跨论文定量榜单，绝不编造跳跃高度、速度、成功次数或训练时长**。

### 2.1 Extreme Parkour：特权 Scandots 与自学习航向深度蒸馏 \{#extreme-parkour}

- **一手信息**：*Extreme Parkour with Legged Robots*，发表于 **ICRA 2024**（[arXiv:2309.14341](https://arxiv.org/abs/2309.14341)），作者为 Xuxin Cheng、Kexin Shi、Ananye Agarwal 与 Deepak Pathak（Carnegie Mellon University）。官方项目页：[extreme-parkour.github.io](https://extreme-parkour.github.io/) · 开源仓库：[chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour) · 仓库许可：**CC BY-NC 4.0**（非商业使用；仓库依赖的 `legged_gym`、`rsl_rl`、`skrl` 等上游组件各自遵循原许可）。
- **验证本体**：Unitree A1 等低成本四足机器人，仅依赖单目机载前向深度相机与常规本体传感器。
- **核心设计**：
  1. **特权 Scandots 到低频深度相机的两阶段蒸馏**：第一阶段在仿真中为教师策略提供机身周围的稠密地形高程采样点（**scandots**）与环境物理特权信息，绕开高耗时图像渲染直接探索极限越障、跨沟、登台、倾斜坡面与倒立等敏捷技能；第二阶段将教师策略蒸馏为仅使用单目低频、带抖动噪声的前向深度图与本体感知的学生网络，直接零样本部署至真机。
  2. **自学习方向航向预测**（Self-Generated Heading）：面对倾斜障碍或需要调整助跑角度的狭窄跳点，传统方法强行追踪外部预设航向角往往把机器人逼入几何死角。Extreme Parkour 在统一框架内让策略结合前方几何自主预测期望航向方向，仅靠简化的前进速度与航向奖励即可激发连贯的助跑、对准与腾跃行为。
  3. **工程价值**：证明了无需昂贵激光雷达、无需手工拆分步态状态机、也无需动捕参考，低成本四足借助“特权地形点云 → 机载前向深度蒸馏”即可在真实野外场景展现极限运动能力。

### 2.2 Robot Parkour Learning：软动力学障碍穿透课程与 GRU 统一蒸馏 \{#robot-parkour-learning}

- **一手信息**：*Robot Parkour Learning*，发表于 **CoRL 2023 Oral**（[arXiv:2309.05665](https://arxiv.org/abs/2309.05665)），作者为 Ziwen Zhuang、Zipeng Fu、Jianren Wang、Christopher G. Atkeson、Sören Schwertfeger、Chelsea Finn 与 Hang Zhao。官方项目页：[robot-parkour.github.io](https://robot-parkour.github.io/) · 开源仓库：[ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) · 仓库许可：**MIT License**。
- **验证本体**：Unitree A1 / Go1 等四足机器人（单目前向深度视觉 + 本体感知）。
- **核心设计**：
  1. **免动捕参考的两阶段直接配点式 RL 课程**：高障碍攀爬、跨沟跳跃、低矮缝隙匍匐与窄道侧挤等动作如果一开始就施加严格刚体碰撞约束，随机探索的机器人会反复撞墙停滞、始终拿不到正向奖励。作者借鉴轨迹优化中的直接配点（direct collocation）思想，将强化学习拆为两个递进阶段：
     - **阶段一：软动力学障碍穿透 + 自动难度课程**：允许机器人身体以受罚但可穿越的“软动力学约束”部分穿透障碍物，配合自动难度升降课程，引导策略快速摸索出越障、伏低、侧身等宏观动作结构；
     - **阶段二：硬碰撞动力学微调**：切回严格不可穿透的真实刚体接触物理对策略进行微调，彻底消除穿模习惯，锤炼精确的蹬踏抓地与清障落脚控制。
  2. **多技能教师到统一 GRU 深度学生蒸馏**：针对不同障碍类别分别收敛特权专才策略后，统一蒸馏至单个包含 **GRU**（门控循环单元）的端到端视觉—本体感知策略。前向深度相机在机器人贴近或爬上障碍瞬间会出现近距盲区，GRU 隐状态负责记忆数帧前的障碍几何与自身姿态历史，使单一网络能够在真机上自主判别障碍形态并无缝触发对应跑酷技能。

### 2.3 Humanoid Parkour Learning：无动作先验人形端到端视觉跑酷 \{#humanoid-parkour-learning}

- **一手信息**：*Humanoid Parkour Learning*，发表于 **CoRL 2024**（[arXiv:2406.10759](https://arxiv.org/abs/2406.10759)），作者为 Ziwen Zhuang、Shenzhe Yao 与 Hang Zhao（上海期智研究院、上海科技大学与清华大学等团队）。官方项目页：[humanoid4parkour.github.io](https://humanoid4parkour.github.io/)。
- **代码仓库状态核实提醒**：尽管同一通讯/一作团队开源了面向四足机器人的 [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour)，但**官方目前尚未公开独立的人形跑酷完整代码仓库**。技术调研与工程排期切勿将四足开源仓误判为人形成品代码仓。
- **验证本体**：**Unitree H1** 全尺寸人形机器人（搭载机载前向深度相机）。
- **核心设计**：
  1. **无动作先验的端到端视觉全身跑酷**：将“无人类动捕参考、纯靠物理仿真课程自发涌现视觉跑酷技能”的范式首次系统推进至全尺寸双足人形。与四足相比，人形支撑多边形更窄、质心更高、起跳离地与双足着地瞬间的俯仰倾覆风险急剧放大。
  2. **特权训练 + 视觉循环蒸馏 + 手柄方向指令引导**：系统在仿真中借助特权状态训练高动态全身越障技能（覆盖登台、跨沟、跨栏与非结构化粗糙地形奔跑等），再蒸馏为仅依赖机载深度视觉与本体感知的端到端全身策略；部署阶段由操作员通过**手柄方向指令**控制期望行进与转向方向，机器人自主感知前方地形并决定技能切换时机。此外，论文还展示了覆写上肢动作以拓展至简单移动操作任务的接口灵活性。
  3. **与站内实践对照**：可结合本仓 [MicroDuck 12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum) 对照理解“无动捕参考、借助课程学习从零涌现跳障与翻滚恢复”在轻量双足与全尺寸视觉人形间的共性与算力/传感差距。

### 2.4 Perceptive Humanoid Parkour（PHP）：运动匹配串联与 DAgger+RL 视觉跑酷 \{#perceptive-humanoid-parkour}

- **一手信息**：*Perceptive Humanoid Parkour: Chaining Dynamic Human Skills via Motion Matching*，发表于 **RSS 2026**（[arXiv:2602.15827](https://arxiv.org/abs/2602.15827)），作者为 Zhen Wu、Xiaoyu Huang、Lujie Yang、Yuanhang Zhang、Koushil Sreenath、Xi Chen、Pieter Abbeel、Rocky Duan、Angjoo Kanazawa、Carmelo Sferrazza、Guanya Shi 与 C. Karen Liu（Amazon FAR、UC Berkeley、CMU 与 Stanford University）。官方项目页：[php-parkour.github.io](https://php-parkour.github.io/) · 开源仓库：[amazon-far/php_parkour](https://github.com/amazon-far/php_parkour) · 仓库许可：**Apache-2.0**。
- **验证本体**：**Unitree G1** 人形机器人（机载深度传感 + 本体感知）。
- **核心设计**：
  1. **破解无先验跑酷的“动作不自然与长程难串联”瓶颈**：纯靠奖励塑形从零摸索的人形跑酷策略，在面对需要手脚并用攀爬、撑跃（vault）、翻滚下台等复杂连招时，往往难以自发探索出自然类人的全身协调用力。**PHP** 提出将经典游戏动画领域的**运动匹配**（Motion Matching）引入物理人形跑酷，构建三阶段模块化闭环：
  2. **阶段一：特征空间最近邻运动匹配串联原子技能**：将重定向后的人类原子跑酷动捕片段提取运动学与接触特征，通过特征空间最近邻检索，把离散的跨步、攀爬、撑跃、翻滚等短片段平滑拼接为连贯的长时程全身参考轨迹，既保留自然人类动力学，又避免繁琐的手工动作状态机编排。
  3. **阶段二：RL 运动跟踪专家策略**：在物理仿真中向专家策略开放特权状态与障碍几何信息，使其高质量学会在真实多刚体接触与关节力矩约束下跟踪上述串联跑酷轨迹。
  4. **阶段三：DAgger + RL 混合蒸馏统一视觉学生策略**：将多技能专家通过 **DAgger 与 RL 联合目标**蒸馏进单一可部署学生策略——纯监督行为克隆（BC）在长程视觉跑酷中容易因微小位姿偏差引发级联失稳，叠加 RL 交互反馈后，学生策略仅凭借**机载深度相机观测与二维速度指令**即可实现上下文感知的自主技能决策，在多障碍组合场地中动态选择跨越、攀爬、撑跃或翻滚下台并应对扰动。

### 2.5 KungfuBot / PBHC：物理过滤与双层自适应高动态全身跟踪 \{#kungfubot-pbhc}

- **一手信息**：*KungfuBot: Physics-Based Humanoid Whole-Body Control for Learning Highly-Dynamic Skills*，发表于 **NeurIPS 2025**（[arXiv:2506.12851](https://arxiv.org/abs/2506.12851)），作者为 Weiji Xie、Jinrui Han、Jiakun Zheng、Huanyu Li、Xinzhe Liu、Jiyuan Shi、Weinan Zhang、Chenjia Bai 与 Xuelong Li（TeleAI、上海交通大学、华东理工大学、哈尔滨工业大学与上海科技大学）。官方项目页：[kungfubot.github.io](https://kungfubot.github.io/) · 开源仓库：[TeleHuman/PBHC](https://github.com/TeleHuman/PBHC) · 仓库许可：**CC BY-NC 4.0**（非商业使用）。
- **验证本体**：**Unitree G1** 人形机器人。
- **核心设计**：
  1. **瞄准极限高动态全身动作**（武术、踢击、复杂舞蹈）：与常规行走或缓慢挥手不同，高动态武术动作兼具极高关节角加速度、单脚瞬间大冲量支撑与剧烈角动量翻转，常规重定向和固定带宽跟踪奖励极易崩盘。
  2. **多步物理过滤与重定向流水线**：在 **PBHC**（Physics-Based Humanoid Control）第一阶段，系统从原始人类动作数据中提取 SMPL 参数，显式估算质心（CoM）与压力中心（CoP）等物理稳定性指标及足地接触掩码，先过滤修正违反机器人动力学与平衡边界的非物理帧，再经微分逆运动学与约束优化完成高质量重定向（可对照[运动跟踪 §2.3](/docs/practices/humanoid/motion-tracking/placeholder#retargeting)的五类重定向伪影修复思路）。
  3. **双层自适应跟踪因子课程**（Bi-Level Adaptive Tracking Factor）：将高斯跟踪奖励中的跟踪容差/带宽调节因子建模为双层优化问题，并在 RL 训练中依据当前实时跟踪误差动态在线更新——训练初期自动放宽容差以维持有效梯度，随策略熟练度上升逐步收紧容差，逼近高动态招式的精准动力学复现。
  4. **非对称 Actor-Critic 架构**：训练期 Critic 享有全局特权状态与向量化奖励结构以提供低方差、高准确度的价值估计，Actor 严格限定在可部署的局部本体感知观测内，从而支撑高动态技能向实体 Unitree G1 的稳定迁移。

### 2.6 GentleHumanoid：上肢弹簧阻抗嵌入与任务可调柔顺人机交互 \{#gentlehumanoid}

- **一手信息**：*GentleHumanoid: Learning Upper-body Compliance for Contact-rich Human and Object Interaction*（2025 年 arXiv 预印本，[arXiv:2511.04679](https://arxiv.org/abs/2511.04679)），作者为 Qingzhou Lu、Yao Feng、Baiyu Shi、Michael Piseno、Zhenan Bao 与 C. Karen Liu（Stanford University 与清华大学）。官方项目页：[gentle-humanoid.axell.top](https://gentle-humanoid.axell.top) · 开源仓库：[Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid)。
- **许可协议合规提醒**：截至本综述核验时，[Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid) 仓库根目录**暂无独立 `LICENSE` 文件**（开源仓库缺失独立许可文件并不等同于公有领域或商业授权）。在学术复现、代码二次分发或任何商业原型集成前，**务必锁定固定 commit 哈希并主动核查更新或征得原作者书面许可**。
- **验证本体**：**Unitree G1**（29-DoF）全身人形机器人。
- **核心设计**：
  1. **将肩—肘—腕虚拟弹簧阻抗动力学直接嵌入全身 RL 跟踪**：常规全身跟踪策略在无外力时表现流畅，一旦人手接触或物体阻挡就会因刚性位置闭环猛烈对抗。GentleHumanoid 不把柔顺性做成事后打补丁的单关节低增益 PD，而是在全身 RL 运动跟踪框架内显式嵌入跨越**肩、肘、腕整条运动学链**的虚拟弹簧—阻尼阻抗参考动力学，使外部受力沿整条上肢以类人运动学协调方式自然让步，同时由下肢平衡策略协同维持全身稳定。
  2. **统一阻性接触与引导接触**（Resistive & Guiding Contacts）：
     - **阻性接触**（Resistive Contact）：对应机器人主动压靠表面、拥抱或握持易碎物等场景，虚拟弹簧锚点固定在初始接触位置附近，以可控刚度输出平稳恢复力而不出现刚性冲击尖峰；
     - **引导接触**（Guiding Contact）：对应人类主动推拉、牵引握手或引导机器人双臂姿态的场景，弹簧锚点从人类全身运动数据集的合理姿态中采样，让机器人顺势协同移动而非僵硬对抗。
  3. **任务可调安全力阈值**（Task-Adjustable Force Threshold）：同一策略支持按交互任务实时调节接触力安全上限——在握手、轻抱或抓取脆弱物体等敏感交互中调低力阈值以保证极致柔和；在辅助人类从坐姿起身等需要有效力学承托的任务中按需提高力阈值，避免上肢过度软塌而失去支撑功能。

---

## 3. 核心机制的概念数学形式化 \{#core-mechanisms-and-formulations}

本节使用统一符号给出三类关键机制的**概念教学形式化方程**（旨在清晰揭示物理与优化直觉，并非逐项照搬某单一仓库的代码实现）。

### 3.1 软动力学穿透课程与物理自适应跟踪带宽调度 \{#curriculum-and-adaptive-tracking}

1. **软动力学障碍穿透课程**（对应 Robot Parkour Learning 思路）：记机器人连杆相对障碍物表面的有符号穿透深度为 $d_{\text{pen}}(\mathbf{s}_t) \ge 0$（未穿透时为 $0$），课程进度系数为 $\gamma_k \in [0, 1]$（随训练迭代 $k$ 与越障成功率自动单调递增）。在直接配点启发的软动力学阶段，环境允许有限深度穿透并对穿透施加随课程逐步收紧的惩罚；进入硬碰撞微调阶段（$\gamma_k = 1$）后彻底恢复不可穿透刚体约束：

$$
\begin{equation}\label{eq:soft-penetration-curriculum}
r_t^{\text{parkour}}(\gamma_k)
= r_t^{\text{prog}}(\mathbf{s}_t, \mathbf{a}_t)
- \mathcal{R}_{\text{reg}}(\mathbf{a}_t)
- w_{\text{pen}}(\gamma_k)\, \max\!\bigl(0,\; d_{\text{pen}}(\mathbf{s}_t) - \delta_{\text{allow}}(\gamma_k)\bigr)^2,
\qquad
\delta_{\text{allow}}(\gamma_k) = (1 - \gamma_k)\,\delta_0
\end{equation}
$$

式 $\eqref{eq:soft-penetration-curriculum}$ 清晰展示了两阶段课程的梯度桥接作用：其中 $r_t^{\text{prog}}$ 为前进与越障进展奖励，$\mathcal{R}_{\text{reg}}$ 为动作平滑与能耗正则；在探索初期（$\gamma_k \to 0$），允许穿透裕度 $\delta_{\text{allow}}(\gamma_k) \approx \delta_0$ 且穿透罚权重 $w_{\text{pen}}(\gamma_k)$ 较小，防止机器人一碰障就终止而困在零进展极小值；随着课程推进至硬碰撞微调（$\gamma_k \to 1$），$\delta_{\text{allow}} \to 0$ 并强制切换回严格零穿透碰撞引擎，逼迫策略收敛至物理可行的真实越障轨迹。

2. **双层自适应跟踪因子调度**（对应 KungfuBot / PBHC 思路）：在高动态全身跟踪中，记第 $j$ 项物理量（关节角、末端关键点或根部姿态）的实时跟踪误差为 $e_j(t)$，其高斯跟踪奖励写成 $\exp\!\bigl(-e_j(t)^2 / \sigma_j(k)^2\bigr)$。若容差带宽 $\sigma_j$ 设为固定小值，高速动作初期 $e_j(t) \gg \sigma_j$ 会使梯度陷入指数平坦区；若设为固定大值，后期又缺乏精细跟踪分辨力。PBHC 类机制引入按实时误差在线更新的**自适应跟踪因子** $\sigma_j(k)$（概念化递推如下）：

$$
\begin{equation}\label{eq:adaptive-tracking-factor}
\sigma_j(k+1) = \operatorname{clip}\!\Bigl(
  (1 - \eta)\,\sigma_j(k) + \eta\,\beta_j\,\bar{e}_j(k),\;
  \sigma_{j,\min},\;
  \sigma_{j,\max}
\Bigr),
\qquad
r_t^{\text{adapt}} = \sum_{j \in \mathcal{J}} w_j \exp\!\left(-\frac{e_j(t)^2}{\sigma_j(k)^2}\right)
\end{equation}
$$

式 $\eqref{eq:adaptive-tracking-factor}$ 中，$\bar{e}_j(k)$ 为第 $k$ 轮策略滚动统计的聚合跟踪误差，$\eta \in (0, 1)$ 为平滑更新步长，$\beta_j > 0$ 控制误差与目标带宽的匹配尺度，$[\sigma_{j,\min}, \sigma_{j,\max}]$ 防止带宽塌缩为零或无限放宽。借助式 $\eqref{eq:adaptive-tracking-factor}$，跟踪带宽随策略能力自动形成由宽到窄的闭环课程，无需针对每一段高难武术或舞蹈动作反复手工重调高斯系数。

### 3.2 刚性位置跟踪 vs 上肢弹簧阻抗参考修正与力阈值钳位 \{#rigid-vs-spring-impedance}

在[控制器第 6 章：阻抗与力控](/docs/foundations/controllers/impedance-force-control)中，我们已建立经典的末端虚拟弹簧—阻尼关系 $F = K(x^* - x) + D(\dot{x}^* - \dot{x})$ 与导纳位置修正直觉。当该原理嵌入 29-DoF 人形机器人的全身 RL 跟踪策略（如 **GentleHumanoid**）时，关键区别在于**不再盲目追随无接触参考轨迹 $\mathbf{x}_t^{\text{nom}}$，而是先经肩—肘—腕虚拟弹簧阻抗动力学把外部接触力映射为柔顺修正参考**。

记上肢关键部位（肩、肘、腕）当前的广义位姿与速度分别为 $\mathbf{x}_t^{\text{upper}}, \dot{\mathbf{x}}_t^{\text{upper}}$，虚拟弹簧锚点的目标广义位姿与速度分别为 $\mathbf{x}_t^{\text{anchor}}, \dot{\mathbf{x}}_t^{\text{anchor}}$（阻性接触锚定在接触建立位形，引导接触采样自人类引导姿态先验）。当外部接触引起上肢相对锚点产生偏转时，虚拟弹簧—阻尼交互动力学对应的名义恢复广义力可概念化表示为：

$$
\begin{equation}\label{eq:upper-spring-impedance}
\mathbf{f}_t^{\text{imp}}
= \mathbf{K}_p\bigl(\mathbf{x}_t^{\text{anchor}} - \mathbf{x}_t^{\text{upper}}\bigr)
+ \mathbf{K}_d\bigl(\dot{\mathbf{x}}_t^{\text{anchor}} - \dot{\mathbf{x}}_t^{\text{upper}}\bigr)
\end{equation}
$$

式 $\eqref{eq:upper-spring-impedance}$ 给出了名义弹簧阻抗恢复力：其中 $\mathbf{K}_p, \mathbf{K}_d \succ 0$ 分别为跨肩—肘—腕任务空间的刚度与阻尼矩阵。与传统刚性位置跟踪（等效于 $\mathbf{K}_p \to \infty$、强行把偏差拉回零）相比，式 $\eqref{eq:upper-spring-impedance}$ 在遭遇阻挡或人类推拉时天然产生有界柔顺形变。

为满足不同人机交互场景的差异化安全边界，进一步对期望交互力施加**任务可调安全力阈值** $F_{\max}^{\text{task}} > 0$ 的径向钳位，并由此导纳式修正送入全身跟踪策略的上肢目标位姿 $\tilde{\mathbf{x}}_t^{\text{ref}}$：

$$
\begin{equation}\label{eq:force-clamped-reference}
\mathbf{f}_t^{\text{safe}}
= \min\!\left(1,\; \frac{F_{\max}^{\text{task}}}{\|\mathbf{f}_t^{\text{imp}}\|_2 + \varepsilon}\right)\mathbf{f}_t^{\text{imp}},
\qquad
\tilde{\mathbf{x}}_t^{\text{ref}}
= \mathbf{x}_t^{\text{upper}} + \mathbf{K}_p^{-1}\Bigl(\mathbf{f}_t^{\text{safe}} - \mathbf{K}_d\bigl(\dot{\mathbf{x}}_t^{\text{anchor}} - \dot{\mathbf{x}}_t^{\text{upper}}\bigr)\Bigr)
\end{equation}
$$

式 $\eqref{eq:force-clamped-reference}$ 清晰呈现了安全力阈值与物理阻抗的协同机理（$\varepsilon > 0$ 为防除零小常数）：

- **未触及阈值**（$\|\mathbf{f}_t^{\text{imp}}\|_2 \le F_{\max}^{\text{task}}$）：缩放系数为 $1$、$\mathbf{f}_t^{\text{safe}} = \mathbf{f}_t^{\text{imp}}$，代入式 $\eqref{eq:upper-spring-impedance}$ 后精确还原 $\tilde{\mathbf{x}}_t^{\text{ref}} = \mathbf{x}_t^{\text{anchor}}$，上肢严格呈现 $(\mathbf{K}_p, \mathbf{K}_d)$ 定义的弹簧阻尼柔顺响应，既能轻柔接触也能顺畅响应人类引导；
- **触及阈值**（$\|\mathbf{f}_t^{\text{imp}}\|_2 > F_{\max}^{\text{task}}$）：恢复力被平滑钳位在安全球面 $\|\mathbf{f}_t^{\text{safe}}\|_2 = F_{\max}^{\text{task}}$ 上，等效于让参考位置主动随外力让步退让，彻底避免刚性跟踪下的冲击力尖峰；同时将该安全阈值条件输入全身策略，使下肢足底支撑与躯干重心在单/双臂让步或承托时同步保持平衡。

---

## 4. 六大系统横向工程与许可对比矩阵 \{#comparison-and-license-matrix}

下表严格汇总 6 项工作的已核实公开事实与开源许可边界；**因各论文实验本体、障碍几何、传感配置与评测协议互不相同，本表刻意不拼凑跨条件跳跃高度、跑动速度、成功率或训练时长榜单**。

| 对比维度 | **Extreme Parkour** | **Robot Parkour Learning** | **Humanoid Parkour Learning** | **PHP**（Perceptive Humanoid Parkour） | **KungfuBot / PBHC** | **GentleHumanoid** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **论文 / 会议 / 年份** | [arXiv:2309.14341](https://arxiv.org/abs/2309.14341)<br/>ICRA 2024 | [arXiv:2309.05665](https://arxiv.org/abs/2309.05665)<br/>CoRL 2023 Oral | [arXiv:2406.10759](https://arxiv.org/abs/2406.10759)<br/>CoRL 2024 | [arXiv:2602.15827](https://arxiv.org/abs/2602.15827)<br/>RSS 2026 | [arXiv:2506.12851](https://arxiv.org/abs/2506.12851)<br/>NeurIPS 2025 | [arXiv:2511.04679](https://arxiv.org/abs/2511.04679)<br/>2025 预印本 |
| **官方代码仓** | [chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour) | [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour) | 暂无独立公开人形仓（见项目页 [humanoid4parkour.github.io](https://humanoid4parkour.github.io/)） | [amazon-far/php_parkour](https://github.com/amazon-far/php_parkour) | [TeleHuman/PBHC](https://github.com/TeleHuman/PBHC) | [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid) |
| **开源许可状态** | **CC BY-NC 4.0**（非商用） | **MIT License** | 未开源独立人形代码 | **Apache-2.0** | **CC BY-NC 4.0**（非商用） | **仓库根目录暂无独立 LICENSE**（须按固定 commit 与作者核验授权） |
| **验证硬件平台** | Unitree A1 等低成本四足 | Unitree A1 / Go1 四足 | Unitree H1 全尺寸人形 | Unitree G1 人形 | Unitree G1 人形 | Unitree G1（29-DoF）人形 |
| **核心外感知与输入** | 机载单目前向深度相机 + 自学习航向 | 机载单目前向深度相机（GRU 记忆） | 机载前向深度相机 + 手柄方向指令 | 机载深度视觉 + 二维速度指令 | 本体感知 + 重定向参考轨迹（无外置视觉） | 本体感知 + 全身参考 + 任务可调安全力阈值 |
| **动作先验依赖** | 无动捕先验（地形课程涌现） | 无动捕先验（软穿透课程涌现） | 无动捕先验（仿真特权课程涌现） | **原子人类跑酷动捕 + 特征空间运动匹配串联** | **高动态人类动捕 + 多步物理过滤重定向** | **人类运动先验 + 阻性/引导接触弹簧锚点** |
| **核心算法亮点** | 特权 Scandots → 深度两阶段蒸馏 + 自生成航向 | 阶段一软穿透自动课程 → 阶段二硬碰撞微调 + GRU 蒸馏 | 端到端深度视觉全身跑酷 + 手柄转向引导 | 运动匹配长程拼装 → RL 专家 → DAgger+RL 视觉学生 | 多步物理过滤 + 双层自适应跟踪因子 + 非对称 Actor-Critic | 肩-肘-腕弹簧阻抗嵌入全身跟踪 + 阻性/引导统一 + 力阈值钳位 |
| **商用合规与工程定位** | 学术四足跑酷基准（注意 NC 条款） | 商用友好四足视觉跑酷入门基座 | 人形无先验视觉跑酷文献参考 | 商用友好（Apache-2.0）人形视觉跑酷模块化栈 | 学术高动态全身跟踪基准（注意 NC 条款） | 人形柔顺人机交互前沿参考（商用前须获明确授权） |

```mermaid
flowchart TD
    START{"你的核心工程目标是什么?"}
    START -->|"低成本四足做视觉越障且需商用友好许可"| Q1["Robot Parkour Learning<br/>（MIT · 软穿透课程 + GRU 蒸馏）"]
    START -->|"四足学术研究：单目前向深度 + 自主决定起跳航向"| Q2["Extreme Parkour<br/>（CC BY-NC 4.0 · Scandots 蒸馏）"]
    START -->|"人形长程多障碍深度视觉跑酷 + 商用友好代码栈"| Q3["Perceptive Humanoid Parkour / PHP<br/>（Apache-2.0 · 运动匹配 + DAgger+RL）"]
    START -->|"纯本体极限高动态全身动作（武术/高难舞蹈）"| Q4["KungfuBot / PBHC<br/>（CC BY-NC 4.0 · 物理过滤 + 自适应跟踪因子）"]
    START -->|"近身人机交互、助起坐或脆弱物体安全接触"| Q5["GentleHumanoid 范式<br/>（上肢弹簧阻抗嵌入 + 任务可调力阈值；先确认授权）"]
```

---

## 5. 刚性位置跟踪 vs 柔顺阻抗接触故障模式与排查清单 \{#rigid-vs-compliant-failures}

在从仿真实战迈向真机部署的过程中，高敏捷跑酷、极限刚性动作跟踪与柔顺上肢阻抗交互呈现出截然不同、甚至互为镜像的失效特征。下表汇总 8 类高频故障模式、成因与工程缓解手段：

| 序号 | 故障模式 | 常见所属范式 | 典型表现与核心诱因 | 排查观测指标 | 工程缓解手段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **刚性跟踪硬顶产生接触力尖峰与过流** | 刚性位置跟踪 / 高动态 WBC | 末端触碰人手、桌面或未建模障碍时，高刚度位置环试图强行消除位置误差，引发力矩激增与驱动器过流保护 | 对比关节指令位置与实测位置差 `|q_cmd - q|`、相电流/估计力矩峰值及接触瞬间力传感器跳变 | 引入式 $\eqref{eq:upper-spring-impedance}$–$\eqref{eq:force-clamped-reference}$ 的阻抗导纳层与安全力阈值钳位；非接触阶段与接触阶段分离增益上限 |
| **2** | **柔顺刚度过低导致任务坍塌或重力下垂** | 上肢柔顺阻抗交互 | 为追求安全把虚拟刚度 $\mathbf{K}_p$ 或力阈值 $F_{\max}^{\text{task}}$ 调得过低，导致持物下垂、助起坐时双臂塌陷无力 | 监测静止/负载下的稳态末端下垂量、重力前馈补偿残差与力阈值触发占比 | 补偿上肢精确重力项，按任务分级配置 $F_{\max}^{\text{task}}$（轻触低阈值、承托高阈值），避免一刀切超低刚度 |
| **3** | **阻尼不足诱发接触—弹开高频颤振** | 柔顺阻抗接触 / 刚柔过渡 | 接触刚性表面时虚拟阻尼 $\mathbf{K}_d$ 过小或力估测/通信链路存在纯延迟，能量持续注入造成高频弹跳（Contact Chattering） | 对末端速度、接触力估算值与 `action_rate` 做频谱分析，排查振荡频率是否与总线/策略延迟周期匹配 | 提高阻尼比并限制虚拟刚度上限（兼顾延迟稳定边界），对力估算信号加低相位滞后滤波并增加 `action_rate` 正则 |
| **4** | **上肢顺从让步与下肢平衡步态互博** | 全身柔顺交互（上柔下稳） | 上肢按阻抗规则大步退让时改变了整机质心与角动量，若下肢未感知该接触状态或仍按无外力轨迹行走，整机被拉倒 | 同步绘制上肢外力估算、投影重心相对支撑多边形裕度与足底打滑速度 | 将接触力条件与上肢柔顺参考统一纳入**全身联合策略**（如 GentleHumanoid 架构），训练期同步施加随机上肢推拉扰动 |
| **5** | **跟踪带宽失配导致早期梯度消失或后期发飘** | 高动态全身跟踪 | 固定高斯跟踪核过窄导致高难动作初期奖励恒近于零（策略摆烂站桩）；过宽则后期姿态松垮、落地歪斜 | 按训练迭代分项绘制各跟踪误差 $\bar{e}_j(k)$ 与对应指数奖励均值，检查是否长期贴近 `0` 或饱和于 `1` | 采用式 $\eqref{eq:adaptive-tracking-factor}$ 的**双层自适应跟踪因子**（PBHC 思路）动态调度带宽，并配合[运动跟踪 §3.1](/docs/practices/humanoid/motion-tracking/placeholder#rl-tracking) 的难帧加权 RSI |
| **6** | **深度盲区、运动模糊与强反光致起跳误判** | 深度感知跑酷 | 贴近障碍时超出深度相机最小测距、高速奔跑产生卷帘/运动模糊，或真机强反光地面制造大面积空洞，策略过早或过晚起跳 | 离线回放机载原始深度图、有效像素占比、深度帧率与时间戳滞后，核查仿真渲染噪声域覆盖度 | 在学生网络引入时序记忆（如 GRU）跨越近距盲区；训练期对深度图做随机空洞、帧延迟、曝光/外参抖动域随机化 |
| **7** | **软穿透阶段残留“穿障习惯”致真机绊倒** | 无先验跑酷（软→硬课程） | 阶段一软动力学允许穿模后，阶段二硬碰撞微调步数不足或脚部清障裕度偏小，仿真擦边而过但真机脚尖踢绊障碍 | 在硬碰撞仿真回放中统计摆动脚/小腿与障碍物最小几何间距及非足底擦碰计数 | 拉长阶段二硬碰撞微调并显式添加非足底擦碰惩罚与抬脚清障安全裕度，上线前强制做多尺寸障碍扰动回归 |
| **8** | **安全力阈值切换跳变或传感器零漂误触发** | 任务可调力阈值交互 | 在运行中阶跃切换 $F_{\max}^{\text{task}}$，或外力估算模型受关节摩擦/温度变化产生零漂，导致未接触时误触发力钳位 | 检查空载静止时的估计外力基线漂移量与任务切换瞬间的目标位姿一阶差分跳变 | 对 $F_{\max}^{\text{task}}$ 施加斜坡平滑过渡（rate-limited ramp），上电静止期执行力估算零偏校准，并设置异常估计值回退保护 |

---

## 6. 真机安全硬底线、GPU 算力门槛与诚实边界声明 \{#safety-and-compute-boundaries}

### 6.1 高敏捷跑酷与近身交互真机安全硬底线 \{#hardware-safety-guardrails}

高敏捷跑酷伴随大动能腾空跌落，而近身人机交互则把人员直接带入机器人运动包络内部——两者的硬件安全底线绝不可省略（完整电气隔离、抱闸与故障树方法详见[物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)）：

- [ ] **龙门吊架与保护安全绳**（Gantry / Belay）：无论开展四足/人形跃障（Extreme Parkour / PHP）、高动态武术动作（PBHC）还是上肢交互推拉测试（GentleHumanoid），初期均须全程挂接承重冗余的龙门吊架或防摔保护绳，确保失稳瞬间机身不会硬砸硬质地面或砸向测试人员。
- [ ] **高密度跌落缓冲垫**：在高动态跳跃、登台与落台测试区铺设足够厚度与面积的高密度缓冲垫，同时核查垫面静摩擦系数与仿真设定的一致性（过软过滑的垫面反而会诱发落地踝关节扭转打滑）。
- [ ] **双人值守与硬接线 STO / 物理急停**：现场严禁单人值守；安全员须全程处于视野无遮挡且位于机器人倒地包络之外的位置，手握直切动力母线 / **STO**（安全转矩关断）的独立硬接线物理急停开关，绝不能用软件键盘中断替代硬件急停。
- [ ] **逐级升速、升障与台架测力先行**：
  - 跑酷与高动态动作须严格遵循“**悬空空载通电 → 平地低速基线 → 低矮单障碍 → 逐步加高加距与多障串联**”的递增验收顺序；
  - 柔顺人机交互策略在允许真人近身接触前，必须先在**静态测力台架或拟人假人**上逐档核验不同 $F_{\max}^{\text{task}}$ 下的实测峰值接触力、退让响应时间与急停卸力表现，全部达标后再在受控环境下引入受训人员测试。
- [ ] **上线前 Sim2Sim 七条门禁**：任何导出至 ONNX / TensorRT 的策略在接入真机驱动前，必须全量通过[人形全身运动跟踪 §6 的 7 条 Sim2Sim 门禁](/docs/practices/humanoid/motion-tracking/placeholder#practice)（按名关节映射、观测与坐标系符号对齐、单帧数值误差校验、控制频率与 PD 增益一致、重置状态清零、软件异常拦截与多向推撞回归）。

### 6.2 四档 GPU 仿真训练资源门槛与适用范围 \{#compute-resource-tiers}

| 资源档位 | 典型硬件配置 | 适合本专题的学习、实验与验证范围 | 不建议强行尝试 |
| :--- | :--- | :--- | :--- |
| **第 1 档：纯 CPU / 笔记本** | 无独立 GPU，仅浏览器与 Python | 精读六大系统架构与式 $\eqref{eq:soft-penetration-curriculum}$–$\eqref{eq:force-clamped-reference}$ 推导；在[在线仿真实验室](/simulation)测试 G1 / H1 / Go2 抗推恢复；运行 [双臂阻抗沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox) 与 [LIPM 沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox) 直观验证力钳位与平衡边界 | 并行深度图像渲染与大规模全身 RL 跑酷训练 |
| **第 2 档：单卡工作站**（16–24 GB VRAM） | RTX 4080 / 4090 级单卡 | 复现轻量化四足特权跑酷基线、调试 **PBHC** 物理过滤重定向管线与单动作仿真训练、跑通 **PHP / GentleHumanoid** 开源推理与 MuJoCo Sim2Sim 验证 | 端到端并行多相机深度渲染的多技能大规模蒸馏 |
| **第 3 档：实验室多卡节点**（4–8× GPU） | A100 / H100 / H200 级多卡 | 完整运行两阶段特权到深度视觉跑酷蒸馏、**PHP** 多技能运动匹配专家与 DAgger+RL 视觉学生训练、**PBHC** 批量高动态技能训练及 **GentleHumanoid** 大范围接触扰动域随机化 | 跳过物理安全验收直接把未标定权重刷入真机 |
| **第 4 档：实体机器人 + 安全测试场** | 四足（Unitree A1 / Go1）或人形（Unitree H1 / G1 29-DoF）+ 龙门吊架 + 高密度护垫 + 测力台架 | 真实深度相机标定、逐级升障实测、PBHC 高动态真机核验、假人/测力台标定后的柔顺人机交互实测 | 无吊架/无护垫/无硬接线 STO 急停强行上机 |

### 6.3 诚实声明：纯文献综述与零幻觉验证边界 \{#validation-boundary}

:::note[诚实声明：纯文献综述边界与许可合规提醒]
1. **非本仓本地 GPU 训练或真机实测结果**：本文对 Extreme Parkour、Robot Parkour Learning、Humanoid Parkour Learning、PHP、KungfuBot / PBHC 与 GentleHumanoid 的机制拆解、作者团队、硬件平台、仓库地址与许可协议均核自公开 arXiv 页面、官方项目页与 GitHub 仓库，**并非本仓库在本地 GPU 集群或实体四足/人形机器人上复现训练与真机评测的产物**。
2. **严禁跨条件拼凑或捏造定量指标**：本文**不包含也绝不编造**任何未经核实的跳跃高度、越障距离、运行速度、任务成功次数、接触力实测曲线或 GPU 训练时长；如需具体实验条件下的定量结果，请直接核对第 8 节所列一手论文原文。
3. **开源许可与代码可用性须以立项前核查为准**：**Extreme Parkour** 与 **KungfuBot / PBHC** 为 **CC BY-NC 4.0**（限制商业用途）；**Humanoid Parkour Learning** 官方尚未公开独立人形代码仓；**GentleHumanoid** 仓库根目录当前无独立 `LICENSE` 文件，复用或商用前务必锁定固定 commit 并联系作者确认授权范围。
:::

---

## 7. 站内双向互链与译文状态 \{#internal-links}

- **人形运动跟踪、通用 WBC 与遥操作主线**（三语已译）：[人形全身运动跟踪（Motion Tracking）](/docs/practices/humanoid/motion-tracking/placeholder) · [新一代人形全身通用控制与物理对齐前沿（HOVER / ExBody2 / ASAP / GEAR-SONIC）](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [人形全身遥操作、闭环纠偏与视频学交互前沿（OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI）](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point 抗推沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **阻抗力控、触觉 VLA 与物理安全底座**（三语已译）：[控制器第 6 章：阻抗与力控](/docs/foundations/controllers/impedance-force-control) · [双臂协同阻抗与内力分配纯 CPU 沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [VLA 第 17 章：力感知与视触觉 VLA 前沿](/docs/foundations/vla/tactile-and-force-aware-vla) · [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)
- **跨仿真与 Sim2Real 验证体系**（三语已译）：[Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder) · [Sim2Real 部署指南](/docs/practices/quadruped/sim2real-guide/placeholder) · [Flamingo ONNX 导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) · [具身智能技术路线全景图](/docs/overview/embodied-ai-roadmap)
- **仓内人形实操对照**（三语已译）：[Unitree G1 第 3 章：AMP / 起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **仓内无动捕课程对照**（当前仅中文，EN/IT 页面会自动回退显示中文原页）：[MicroDuck 12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum)
- **零配置在线试玩**：打开[在线仿真实验室](/simulation)，在 **Unitree G1 / H1 / H1-2 / Go2 / MicroDuck** 上直接按 `P` 体验外力推撞与闭环恢复。

---

## 8. 一手论文、项目页与开源仓库 \{#references}

1. Cheng, X., Shi, K., Agarwal, A., & Pathak, D. (2024 / ICRA 2024). *Extreme Parkour with Legged Robots*. [arXiv:2309.14341](https://arxiv.org/abs/2309.14341) · [extreme-parkour.github.io](https://extreme-parkour.github.io/) · [chengxuxin/extreme-parkour](https://github.com/chengxuxin/extreme-parkour)（CC BY-NC 4.0）.
2. Zhuang, Z., Fu, Z., Wang, J., Atkeson, C. G., Schwertfeger, S., Finn, C., & Zhao, H. (2023 / CoRL 2023 Oral). *Robot Parkour Learning*. [arXiv:2309.05665](https://arxiv.org/abs/2309.05665) · [robot-parkour.github.io](https://robot-parkour.github.io/) · [ZiwenZhuang/parkour](https://github.com/ZiwenZhuang/parkour)（MIT License）.
3. Zhuang, Z., Yao, S., & Zhao, H. (2024 / CoRL 2024). *Humanoid Parkour Learning*. [arXiv:2406.10759](https://arxiv.org/abs/2406.10759) · [humanoid4parkour.github.io](https://humanoid4parkour.github.io/)（官方尚未公开独立人形代码仓）.
4. Wu, Z., Huang, X., Yang, L., Zhang, Y., Sreenath, K., Chen, X., Abbeel, P., Duan, R., Kanazawa, A., Sferrazza, C., Shi, G., & Liu, C. K. (2026 / RSS 2026). *Perceptive Humanoid Parkour: Chaining Dynamic Human Skills via Motion Matching*. [arXiv:2602.15827](https://arxiv.org/abs/2602.15827) · [php-parkour.github.io](https://php-parkour.github.io/) · [amazon-far/php_parkour](https://github.com/amazon-far/php_parkour)（Apache-2.0）.
5. Xie, W., Han, J., Zheng, J., Li, H., Liu, X., Shi, J., Zhang, W., Bai, C., & Li, X. (2025 / NeurIPS 2025). *KungfuBot: Physics-Based Humanoid Whole-Body Control for Learning Highly-Dynamic Skills*. [arXiv:2506.12851](https://arxiv.org/abs/2506.12851) · [kungfubot.github.io](https://kungfubot.github.io/) · [TeleHuman/PBHC](https://github.com/TeleHuman/PBHC)（CC BY-NC 4.0）.
6. Lu, Q., Feng, Y., Shi, B., Piseno, M., Bao, Z., & Liu, C. K. (2025). *GentleHumanoid: Learning Upper-body Compliance for Contact-rich Human and Object Interaction*. [arXiv:2511.04679](https://arxiv.org/abs/2511.04679) · [gentle-humanoid.axell.top](https://gentle-humanoid.axell.top) · [Axellwppr/gentle-humanoid](https://github.com/Axellwppr/gentle-humanoid)（仓库根目录暂无独立 LICENSE 文件，须以固定 commit 与作者授权为准）.
