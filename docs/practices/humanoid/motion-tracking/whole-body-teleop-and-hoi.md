---
title: "人形全身遥操作、闭环纠偏与视频学交互前沿：OmniH2O、TWIST/TWIST2、AMO、CLONE 与 HDMI"
sidebar_position: 5
displayed_sidebar: practicesHumanoidSidebar
description: "系统拆解人形全身遥操作与人机交互（HOI）三大输入范式演进：动捕棚高保真模仿（TWIST）、便携 VR/MR 闭环与主动视角（OmniH2O / TWIST2 / AMO / CLONE）到单目人类视频免遥操作（HDMI），含概念公式、工程选型矩阵、长程漂移与接触失稳故障清单及安全/算力边界。"
---

# 人形全身遥操作、闭环纠偏与视频学交互前沿：OmniH2O、TWIST/TWIST2、AMO、CLONE 与 HDMI

在[人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder)与[新一代人形全身通用控制与物理对齐前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)中，我们先后建立了**单轨迹运动跟踪底座**与**通用 WBC 控制架构**（HOVER / ExBody2 / ASAP / GEAR-SONIC）。然而，一旦工程目标从“仿真里跟稳参考动作”迈向“**让真机人形稳定走出数米、弯腰拾取地面物体、推门搬箱，并持续低成本采集高质量示教数据**”，团队很快会面临另外三道系统级难题：

1. **采集基础设施与规模化矛盾**：专业光学动捕棚（如 OptiTrack）精度高、延迟可控，但场地固定、造价昂贵、难以铺开到百台级家庭/工业场景；去掉动捕棚转向便携 VR/MR 后，又容易丢掉全身下肢协调性。
2. **长程开环漂移与观测遮挡**：仅靠头显相对位姿开环驱动人形移动时，微小的步态滑移与航向偏差会在数米内持续累积；固定视角相机则在下蹲、转身和双手操作时频繁自遮挡，迫使操作员盲操。
3. **遥操作吞吐天花板与接触丰富交互**（HOI）：即便遥操作再流畅，每条长时程交互数据仍需要真人穿戴设备实时执行；能否进一步直接从无约束单目人类视频中迁移“人与物体接触交互”的全身技能，绕开实时遥操作瓶颈？

本文围绕 **OmniH2O**、**TWIST**、**TWIST2**、**AMO**、**CLONE** 与 **HDMI** 六项代表性工作，梳理人形全身遥操作与人机交互（HOI）如何沿“**动捕棚 → 便携 VR/MR 闭环与主动视角 → 单目人类视频免遥操作**”三条路线演进，并给出概念化公式、工程选型矩阵、长程漂移与接触失稳故障清单，以及诚实的安全与算力边界。

> [!NOTE]
> 本文属于**一手公开文献与开源仓库综合综述**（非本仓本地 GPU 训练或真机复现结果）。文中数学公式用于**统一教学符号、直观阐明各路线核心机制**，并已明确标注为概念化表达；具体张量维度、网络结构、超参数与奖励权重请以各篇 arXiv 原文及官方开源仓库为准。

---

## 1. 演进脉络与三大输入模态全景 \{#evolution-and-modalities}

```mermaid
flowchart LR
    subgraph M1["模态 A：专业动捕棚（高精度基准）"]
        TW["TWIST（CoRL 2025）<br/>arXiv:2505.02833<br/>OptiTrack 实时动捕 + GMR 重定向<br/>+ 未来帧特权蒸馏"]
    end

    subgraph M2["模态 B：便携 VR/MR 闭环与主动视角（去动捕棚规模化）"]
        OH["OmniH2O（CoRL 2024）<br/>arXiv:2406.08858<br/>人类运动学通用接口<br/>VR / RGB / 语言（GPT-4o）"]
        AMO["AMO（RSS 2025）<br/>arXiv:2505.03738<br/>轨迹优化 + RL 适配器<br/>扩展深蹲与拾取工作空间"]
        CL["CLONE（CoRL 2025）<br/>arXiv:2506.08931<br/>MoE 全身策略 + LiDAR 里程计<br/>闭环纠偏抑制长程漂移"]
        TW2["TWIST2（2025 预印本）<br/>arXiv:2511.02832<br/>PICO 4 Ultra + 自研 2-DoF 主动颈部<br/>+ 分层视觉运动策略"]
    end

    subgraph M3["模态 C：单目人类视频（免遥操作 HOI）"]
        HD["HDMI（2025 预印本）<br/>arXiv:2509.16757<br/>单目 RGB 人-物轨迹重建<br/>+ 统一物体表征 / 残差动作 / 接触奖励"]
    end

    OH --> TW
    TW --> TW2
    OH --> CL
    OH --> AMO
    OH --> HD
    TW2 --> DATA["大规模第一视角具身数据集<br/>& 自主分层 VLA / 视觉运动策略"]
    CL --> DATA
    HD --> DATA
```

| 输入模态阶段 | 典型传感与场地前置 | 代表系统 | 核心优势 | 主要工程瓶颈 |
| :--- | :--- | :--- | :--- | :--- |
| **模态 A：专业光学动捕棚** | 固定多相机红外阵列、反光标记点穿戴与标定 | **TWIST** | 人体姿态捕捉高频低噪，适合验证全身模仿控制器性能上限 | 场地不可移动、成本高、难以大规模分散采集 |
| **模态 B：便携 VR/MR 闭环与主动视角** | 消费级头显/手柄（如 PICO 4 Ultra、Apple Vision Pro）、可选主动颈部双目相机或机载 LiDAR | **OmniH2O**、**AMO**、**CLONE**、**TWIST2** | 摆脱动捕棚束缚，支持跨房间移动操作、第一视角主动避遮挡与规模化数据采集 | 头显遮挡丢帧、无线视频流延迟、开环长程漂移与人机形态映射失配 |
| **模态 C：单目人类视频**（免遥操作） | 无约束单目 RGB 视频与离线重建/分割管线 | **HDMI** | 采集端无需真机与穿戴设备，直接复用真实人类与物体交互视频 | 单目深度歧义、遮挡与缺失物理接触力，需仿真侧交互奖励与残差机制补齐 |

---

## 2. 六大代表系统逐项拆解 \{#six-systems-breakdown}

### 2.1 OmniH2O：通用人类运动学接口与多模态遥操作 \{#omnih2o}

- **一手信息**：*OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*，发表于 **CoRL 2024**（[arXiv:2406.08858](https://arxiv.org/abs/2406.08858)），作者为 Tairan He、Zhengyi Luo、Xialin He、Wenli Xiao、Chong Zhang、Weinan Zhang、Kris Kitani、Changliu Liu 与 Guanya Shi（CMU 与上海交通大学等团队）。官方项目页：[omni.human2humanoid.com](https://omni.human2humanoid.com) · 开源仓库：[LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid)。
- **核心机制**：OmniH2O 将**人类运动学姿态**（human kinematic pose）抽象为通用控制接口，使同一套底层全身控制器同时兼容 **VR 头显实时遥操作、普通 RGB 相机姿态估计、自然语言/语音指令**（如接入 GPT-4o 等基础模型）以及从人类示教学习的自主策略。
- **训练流水线**（概念化表达）：系统先对大规模人类动作数据做重定向与数据增强，再采用**特权教师—学生强化学习蒸馏**（privileged teacher-student）：仿真教师 $\pi_T$ 依托完整特权物理状态与密集跟踪参考，将其全身平衡与灵巧操作能力蒸馏给仅依赖真机可观测稀疏传感与目标关键点的可部署学生 $\pi_S$：

$$
\begin{equation}\label{eq:omnih2o-distill}
\min_{\theta}\; \mathbb{E}_{\tau \sim \pi_S}\Bigl[
  \bigl\|
    \pi_S\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{g}_t^{\text{kin}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{g}_t^{\text{full}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

式 $\eqref{eq:omnih2o-distill}$ 为机制概念化表达：其中 $\mathbf{g}_t^{\text{kin}}$ 表示由 VR、RGB 或高层模型统一转换而来的稀疏人类运动学目标（如头/手/关键关节位姿），$\mathbf{s}_t^{\text{prop}}$ 与 $\mathbf{h}_t^{\text{hist}}$ 为真机本体感知与历史窗口。

- **验证平台与开源产出**：在配备灵巧手（如 Inspire Hands）的全尺寸 **Unitree H1** 上展示了全身移动操作，并开源了含 6 类日常全身控制任务的 **OmniH2O-6** 数据集。
- **边界与衔接**：OmniH2O 奠定了“以人类运动学接口统一遥操作与自主”的范式；其底层部署生态可与 [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) 及本仓[新一代 WBC 基座前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)对照阅读。

### 2.2 TWIST：动捕棚高保真模仿与未来帧特权蒸馏 \{#twist}

- **一手信息**：*TWIST: Teleoperated Whole-Body Imitation System*，发表于 **CoRL 2025**（[arXiv:2505.02833](https://arxiv.org/abs/2505.02833)），作者为 Yanjie Ze、Zixuan Chen、João Pedro Araújo、Zi-ang Cao、Xue Bin Peng、Jiajun Wu 与 C. Karen Liu（Stanford University 与 Simon Fraser University）。开源仓库：[YanjieZe/TWIST](https://github.com/YanjieZe/TWIST)。
- **核心机制**：TWIST 聚焦于**全身紧耦合的统一神经控制器**：在动捕棚内利用 **OptiTrack**（如 `120 Hz`）实时采集人体全身运动，经在线通用运动重定向（**GMR**，General Motion Retargeting）映射为机器人目标轨迹，再由单个神经网络同步驱动双足行走、蹲伏、全身操作与高动态表达动作。
- **未来帧特权蒸馏**（RL + BC）：实时遥操作中，机器人无法预知操作员未来动作；但仿真训练的教师策略 $\pi_T$ 却能直接访问**特权未来参考帧序列** $\mathbf{r}_{t+1:t+H}^{\text{ref}}$ 与真值物理状态，从而提前调整重心预判落脚。TWIST 通过结合强化学习与行为克隆（RL + BC）的**特权蒸馏**，将这份前瞻性压缩进仅依赖历史因果观测的学生策略 $\pi_S$：

$$
\begin{equation}\label{eq:twist-privilege}
\mathcal{L}_{\text{TWIST}}(\theta)
= \mathcal{L}_{\text{RL}}(\pi_\theta)
+ \lambda_{\text{BC}}\,\mathbb{E}\Bigl[
  \bigl\|
    \pi_\theta\bigl(\mathbf{o}_t^{\text{causal}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{r}_t^{\text{ref}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{r}_{t:t+H}^{\text{ref}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

式 $\eqref{eq:twist-privilege}$ 为机制概念化表达：保留 $\mathcal{L}_{\text{RL}}$ 有助于防止纯离线克隆在物理接触失配下失稳，而 $\lambda_{\text{BC}}$ 项把教师利用未来帧学得的平滑步态转移与重心预判先验注入实时学生网络。

- **硬件与仓库线索**：主要验证平台为 **Unitree G1**（本体 `29-DoF`；仓库公开说明底层跟踪控制器采用 `23` 个主动自由度）。[YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) 提供教师/学生训练脚本、`sim2sim` 验证脚本以及基于 `unitree_sdk2_python` 的 `sim2real` 部署入口。
- **核心局限**：高度依赖 OptiTrack 等昂贵动捕设施，限制了跨场地部署与多操作员并行采集效率——这直接催生了后续的 **TWIST2**。

### 2.3 TWIST2：去动捕棚便携采集、主动双自由度颈部与分层视觉运动策略 \{#twist2}

- **一手信息**：*TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System*（2025 年 arXiv 预印本，[arXiv:2511.02832](https://arxiv.org/abs/2511.02832)），作者为 Yanjie Ze、Siheng Zhao、Weizhuo Wang、Angjoo Kanazawa、Rocky Duan、Pieter Abbeel、Guanya Shi、Jiajun Wu 与 C. Karen Liu（Amazon FAR、Stanford、USC、UC Berkeley 与 CMU）。官方项目页：[yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · 开源仓库：[amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · 开源数据集：[twist-data.github.io](https://twist-data.github.io)。
- **核心硬件与设计**（成本口径务必区分）：
  1. **PICO 4 Ultra VR 全身追踪**：替代 OptiTrack 动捕棚，便携获取实时人体全身运动输入；
  2. **自研 2-DoF 主动机器人颈部**（约 `$250`）：使用 **Dynamixel `XC330-T288`** 舵机实现偏航（yaw）与俯仰（pitch）两自由度主动转头，搭载立体相机（如 ZED Mini）向操作员回传第一视角（egocentric）立体视觉，消除下蹲与伸手时的严重自遮挡；
  3. **分层自主视觉运动策略**：基于采集到的第一视角全身示教数据训练分层视觉运动策略，底层 `50 Hz` 运动跟踪控制器负责 Unitree G1 的全身稳定执行，上层策略基于第一视角图像自主完成灵巧操作与动态踢击等全身任务。

:::warning[成本口径核实提醒：约 `$250` 仅指自研 2-DoF 主动颈部组件]
引用 TWIST2 的公开成本数据时务必避免张冠李戴：**`~$250` 仅指自研双自由度主动颈部机构组件费用**，**不包含** PICO 4 Ultra VR 头显、立体相机（如 ZED Mini）、手部末端或 **Unitree G1** 人形机器人整机本体成本。实际实验室搭建预算须按全套 BOM 单独核算（另见[硬件第 1 章：执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)）。
:::

- **论文摘要报告吞吐与仓库线索**：论文摘要报告该系统可在约 **15 分钟内采集 100 条示教**（论文摘要报告值，**非本仓复现**；具体任务定义与操作员熟练度请查阅原文）。官方仓库 [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) 组织了 `teleop.sh`（遥操作与采集）、`train.sh`（通用跟踪器与视觉运动策略训练）、`eval.sh` 与 `sim2real.sh` 等流水线脚本。

### 2.4 AMO：轨迹优化与强化学习耦合的超灵巧空间扩展 \{#amo}

- **一手信息**：*AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*，发表于 **RSS 2025**（[arXiv:2505.03738](https://arxiv.org/abs/2505.03738)），作者为 Jialong Li、Xuxin Cheng、Tianshu Huang、Shiqi Yang、Ri-Zhao Qiu 与 Xiaolong Wang（UC San Diego / OpenTeleVision 生态）。开源仓库：[OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO)。
- **核心痛点与洞察**：常规基于动捕数据集训练的 RL 策略存在明显的**数据分布偏置**（distribution bias）——遇到深蹲、极限前倾、低位拾取等分布外（O.O.D.）全身姿态指令时，纯模仿策略容易塌缩、踉跄或拒绝下蹲，显著压缩机器人实际操作工作空间。
- **核心机制**（概念化表达）：AMO 将**仿真到现实强化学习**（RL）与**轨迹优化**（TO）结合，构建混合数据集并引入可实时响应分布外全身目标的**自适应模块 / 适配器**（如 MLP 适配网络），将高层遥操作指令（兼容 `OpenTeleVision/TeleVision` 沉浸式 VR 生态）转化为动力学一致的全身参考，再交由底层 RL 策略零样本部署执行：

$$
\begin{equation}\label{eq:amo-hybrid}
\mathbf{u}_t^{\text{ref}} = \operatorname{Adapter}_\phi\bigl(\mathbf{c}_t^{\text{wb}},\; \mathbf{s}_t^{\text{prop}}\bigr),
\qquad
\mathbf{a}_t = \pi_\theta\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{u}_t^{\text{ref}}\bigr)
\end{equation}
$$

式 $\eqref{eq:amo-hybrid}$ 概念化表达了“**优化先验 + 学习适应**”的双层分工：$\mathbf{c}_t^{\text{wb}}$ 为包含躯干高度、俯仰角、根速度与双臂末端位姿等超灵巧全身命令；轨迹优化提供跨平衡边界的可行姿态样本，适配器 $\operatorname{Adapter}_\phi$ 缓解混合训练分布偏置并支持实时泛化至未见过的 O.O.D. 组合姿态。

- **硬件与仓库线索**：在仿真（MuJoCo）与真机 **Unitree G1**（29-DoF）上验证了深蹲、大幅弯腰与地面拾取等扩展工作空间任务。官方仓库 [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) 提供模型交互、MuJoCo 仿真与策略部署代码，与 [Open-TeleVision](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-paradigms) 主动立体视觉遥操作生态自然衔接。

### 2.5 CLONE：MoE 全身策略与激光雷达闭环纠偏抑制长程漂移 \{#clone}

- **一手信息**：*CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*，发表于 **CoRL 2025**（[arXiv:2506.08931](https://arxiv.org/abs/2506.08931)），作者为 Yixuan Li、Yutang Lin、Jieming Cui、Tengyu Liu、Wei Liang、Yixin Zhu 与 Siyuan Huang（北京理工大学 BIT、北京通用人工智能研究院 BIGAI 与北京大学 PKU）。官方项目页：[humanoid-clone.github.io](https://humanoid-clone.github.io/) · 开源仓库：[humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE)。
- **核心痛点**：早期便携 VR/MR 遥操作普遍存在两大缺陷——① 为了站稳而**解耦上下肢控制**，牺牲了弯腰捡地物等自然协调动作；② 缺少机器人全球位置反馈，**开环运行**在长时程、长距离行走中必然积累严重位置与航向漂移。
- **双核心机制**（概念化表达）：
  1. **混合专家全身统一策略**（MoE）：仅以商业 MR 头显（如 Apple Vision Pro，借助 `VisionProTeleop`）提供的**头部 3D 位置与双手 6D 位姿**作为极简输入，经教师—学生蒸馏训练 **MoE 门控全身策略**，根据当前运动状态与操作意图自适应组合专家子网络，兼顾行走稳定性与蹲地抓物等大幅度全身协调。
  2. **LiDAR 里程计闭环误差修正**：在机器人端接入激光雷达惯性里程计（官方仓库生态集成 **`FAST_LIO`**），将实测全局位置估计 $\hat{\mathbf{p}}_t^{\text{lio}}$ 实时反馈给参考目标误差回路，压制多米级长程轨迹中的累积漂移：

$$
\begin{equation}\label{eq:clone-closed-loop}
\mathbf{e}_t^{\text{root}} = \mathbf{p}_t^{\text{mr,ref}} - \hat{\mathbf{p}}_t^{\text{lio}},
\qquad
\mathbf{a}_t = \sum_{i=1}^{K} g_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)\,
  \pi_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)
\end{equation}
$$

式 $\eqref{eq:clone-closed-loop}$ 为机制概念化表达：$\mathbf{e}_t^{\text{root}}$ 将开环速度/位姿跟随升级为**全球位置闭环纠偏**，而门控权重 $g_i$（$\sum_i g_i = 1$）与专家策略 $\pi_i$ 共同覆盖行走、转身、下蹲拾取等多技能切换。

- **开源生态线索**：使用 **PHC** 做参考运动重定向并结合增强后的 AMASS 派生数据集；[humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) 仓库包含与 `RoboVerse` 的集成说明、检查点及面向 **Unitree G1** 的训练/推理流程。

### 2.6 HDMI：单目人类视频免遥操作与接触丰富 HOI 协同跟踪 \{#hdmi}

- **一手信息**：*HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos*（2025 年 arXiv 预印本，[arXiv:2509.16757](https://arxiv.org/abs/2509.16757)），作者为 Haoyang Weng、Yitang Li、Nikhil Sobanbabu、Zihan Wang、Zhengyi Luo、Tairan He、Deva Ramanan 与 Guanya Shi（CMU LeCAR Lab）。官方项目页：[hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · 开源仓库：[LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI)。
- **核心定位**：前五项工作均围绕“如何更低成本、更低漂移、更协调地**遥操作**人形”展开；**HDMI**（*HumanoiD iMitation for Interaction*）则跳出遥操作采数框架，直接从**无约束单目 RGB 人类示范视频**中学习接触丰富的人形—物体交互（HOI，Humanoid-Object Interaction）全身技能（如连续开门通行、搬运箱体等）。
- **流水线与三大技术设计**：先从单目视频中提取人体与物体三维轨迹并重定向为结构化数据集（仓库采用 `motion.npz` 格式），再在物理仿真中训练**机器人—物体协同跟踪 RL 策略**（robot-object co-tracking）。论文摘要明确提出三项关键设计以克服视频参考缺少精准接触动力学与数据稀缺的问题：
  1. **统一物体表征**（Unified Object Representation）：兼容不同几何形状与交互语义的物体状态编码；
  2. **残差动作空间**（Residual Action Space）：在基础参考动作之上叠加有界残差探索，稳定高难姿态与接触修正（可对照[运动跟踪 §5.1](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real) 的残差结构直觉）；
  3. **通用交互奖励**（General Interaction / Contact Reward）：弥补单目视频估计中常见的穿模/悬空与接触缺失，显式激励有效物理接触维持与物体运动目标达成。

$$
\begin{equation}\label{eq:hdmi-co-tracking}
r_t^{\text{HOI}} = w_{\text{rob}}\, r_{\text{track}}^{\text{rob}}(\mathbf{s}_t^{\text{rob}}, \mathbf{s}_t^{\text{rob,ref}})
+ w_{\text{obj}}\, r_{\text{track}}^{\text{obj}}(\mathbf{s}_t^{\text{obj}}, \mathbf{s}_t^{\text{obj,ref}})
+ w_{\text{int}}\, r_{\text{interaction}}(\mathbf{p}_t^{\text{hand/body}}, \mathcal{O}_t, c_t^{\text{contact}})
- \mathcal{R}_{\text{reg}}
\end{equation}
$$

式 $\eqref{eq:hdmi-co-tracking}$ 为机制概念化表达：单纯提高人体运动学追踪 $r_{\text{track}}^{\text{rob}}$ 往往导致机器人“隔空比划动作”却推不开门或搬不动箱；引入物体轨迹项 $r_{\text{track}}^{\text{obj}}$ 与物理接触交互项 $r_{\text{interaction}}$ 后，RL 得以在物理引擎内自动补全视频里看不见的施力方向与接触维持。

- **硬件与仓库线索**：在 **Unitree G1** 上零样本展示了开门通行与箱体操作等 HOI 技能。[LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) 基于 **Isaac Sim / Isaac Lab** 构建，采用可组合 MDP 组件、Hydra 配置、`tensordict` 与 `torchrl` 数据流管线。

---

## 3. 六大系统多维工程选型矩阵 \{#selection-matrix}

下表严格汇总各篇 arXiv 摘要、官方项目页与 GitHub 仓库中已核实的公开信息；**跨论文口径不一致或未经本仓核实的 MPJPE、端到端延迟与真机成功率数值一律不作编造拼表**：

| 对比维度 | **OmniH2O** | **TWIST** | **TWIST2** | **AMO** | **CLONE** | **HDMI** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **论文 / 状态 / 仓库** | [arXiv:2406.08858](https://arxiv.org/abs/2406.08858)（CoRL 2024）<br/>[LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid) | [arXiv:2505.02833](https://arxiv.org/abs/2505.02833)（CoRL 2025）<br/>[YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) | [arXiv:2511.02832](https://arxiv.org/abs/2511.02832)（2025 预印本）<br/>[amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) | [arXiv:2505.03738](https://arxiv.org/abs/2505.03738)（RSS 2025）<br/>[OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) | [arXiv:2506.08931](https://arxiv.org/abs/2506.08931)（CoRL 2025）<br/>[humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) | [arXiv:2509.16757](https://arxiv.org/abs/2509.16757)（2025 预印本）<br/>[LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) |
| **输入模态与外置依赖** | 人类运动学接口（VR / RGB 相机 / 语音 + GPT-4o） | OptiTrack 光学动捕棚（实时标记点流） | **PICO 4 Ultra** VR + 自研 **2-DoF 主动颈部** + 立体相机 | 全身命令（可接 `OpenTeleVision` VR 生态） | 商业 MR 头显（头 3D + 手 6D）+ 机载 **LiDAR**（`FAST_LIO`） | **无约束单目 RGB 人类视频**（免实时遥操作） |
| **核心策略与对齐机制** | 特权教师 → 稀疏传感学生蒸馏；通用运动学接口 | GMR 在线重定向 + 未来帧特权教师 → RL+BC 学生 | `50 Hz` 全身跟踪器 + 分层自主视觉运动策略 | **轨迹优化 + RL** 混合数据与实时适配器（抗 O.O.D.） | **MoE 门控全身策略** + 全局位置闭环误差修正 | **机器人-物体协同跟踪**（统一物体表征 + 残差动作 + 接触奖励） |
| **代表硬件与成本边界** | Unitree H1（配灵巧手） | Unitree G1（29-DoF 本体；公开跟踪控制 23-DoF） | Unitree G1（`~$250` **仅指**自研 2-DoF `XC330-T288` 颈部，不含头显/相机/整机） | Unitree G1（29-DoF，MuJoCo + 真机） | Unitree G1（需机载 LiDAR / 里程计支持） | Unitree G1（零样本部署开门/搬箱等 HOI） |
| **解决的核心瓶颈** | 统一多种人类控制入口与灵巧手自主 | 全身紧耦合高保真动态模仿基线 | 去动捕棚低成本便携化、第一视角避遮挡与采数吞吐 | 缓解数据分布偏置，扩展深蹲/弯腰极限工作空间 | 压制长程开环位置漂移并保留全身协调 | 摆脱实时遥操作，从单目视频学接触丰富交互 |
| **规模化数据 / 自主就绪度** | 开源 **OmniH2O-6**（6 类日常任务） | 偏高保真演示，受限于动捕场地 | **高**（摘要报告约 15 分钟采 100 条示教，非本仓复现；配套 [twist-data](https://twist-data.github.io)） | 中（偏超灵巧控制底座与作业空间扩展） | 中高（专注长时程场景交互采数保真） | **极高潜能**（复用野外视频，但单技能需物理仿真训练） |

> **为什么上表不列 MPJPE、控制延迟或跨系统真机成功率排行？** 六项工作横跨 H1 与 G1、动捕棚与无标记 VR、单目视频重建与真机闭环，各自任务集、场地长度、计时起点与硬件防护协议完全不同。脱离原文实验边界硬拼数字排行榜会直接误导工程选型；具体分项指标请以对应 arXiv 论文实验章节为准。

```mermaid
flowchart TD
    Q{"你的当前核心诉求是什么?"}
    Q -->|"已有 OptiTrack 动捕棚，追求高保真全身动作基准"| T1["TWIST（GMR + 未来帧特权蒸馏）"]
    Q -->|"无动捕棚，希望低门槛便携规模化采第一视角数据"| T2["TWIST2（PICO 4 Ultra + 2-DoF 主动颈部）"]
    Q -->|"长距离移动 + 蹲地拾取，最怕开环位置漂移"| C1["CLONE（MoE + FAST_LIO 闭环位置纠偏）"]
    Q -->|"重点攻克深蹲/极限弯腰等 O.O.D. 操作空间"| A1["AMO（轨迹优化 + RL 适配器）"]
    Q -->|"一套接口兼容 VR、普通 RGB 与高层语言规划"| O1["OmniH2O（通用运动学接口 + OmniH2O-6）"]
    Q -->|"没有遥操作硬件，想从人类视频学推门/搬箱 HOI"| H1["HDMI（单目人-物重建 + 接触交互奖励）"]
```

---

## 4. 长程漂移与接触失稳故障清单 \{#drift-and-contact-failures}

全身遥操作与 HOI 策略从仿真上机后，最常见的失效往往不是“完全站不起来”，而是**缓慢漂移、偶发跳变与接触失稳**。下表整理了 7 类高频故障及排查路径：

| 故障现象 | 典型诱发链路 | 定位与排查方法 | 工程缓解手段 |
| :--- | :--- | :--- | :--- |
| **长程行走位置与偏航漂移** | 开环相对速度/位姿跟随下，足底微滑移与 IMU 航向漂移随时间积分发散 | 同步记录参考根轨迹与外部基准/LiDAR 里程计轨迹，按行走距离分段检查 `Δx / Δy / Δyaw` 累积斜率 | 引入 **CLONE 式闭环位置反馈**（如机载 `FAST_LIO`），或在局部任务区设置周期性视觉重定位锚点 |
| **VR / MR 遮挡丢帧引发猛烈甩臂** | 手柄/手部短暂出头显视野或重定位瞬间，目标位姿产生大阶跃直接灌入策略或 IK | 检查输入追踪流帧间位姿差 `‖Δp‖ / ‖Log(ΔR)‖` 与时间戳间隔（frame age），对照机器人力矩突变时刻 | 启用**阻尼最小二乘 IK**（DLS）+ 单拍角速度限幅（参见[硬件 §2.2](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-matrix)）及帧龄超时平滑冻结 |
| **主动颈部/视频流延迟引发操作员过冲** | 双目编码-无线传输-头显解码延迟过大，叠加颈部舵机相位滞后，导致抓取反复来回修偏 | 使用单调时钟分别打点相机采集、编码发送、头显显示与指令回传，排查 Wi-Fi 丢包与排队抖动 | 降低不必要的视频分辨率/缓存队列，将遥操作网段独立隔离，必要时对颈部跟随角速度做平滑限幅 |
| **深蹲/弯腰时重心前冲或关节顶限位** | 人类身高/腿长与机器人比例不匹配，或目标姿态超出训练动捕覆盖的分布外区域 | 对比重定向后的关节裕度 `min(q - q_min, q_max - q)` 与足底压力/投影重心是否越过支撑多边形前缘 | 在线重定向中加入自碰撞与限位约束；针对深蹲/低位拾取采用 **AMO 式轨迹优化扩充训练分布** |
| **视频学 HOI “隔空挥手”或物体脱手穿模** | 单目 RGB 重建存在深度歧义、遮挡跳变，导致参考轨迹中手与物体本就未建立稳定接触 | 在仿真回放中分别绘制机器人末端与物体表面距离曲线及接触力脉冲，核查是否只在空追运动学误差 | 采用 **HDMI 式机器人-物体协同跟踪**、残差动作空间与通用接触交互奖励，并在离线数据管线剔除严重穿模片段 |
| **MoE 门控或技能切换瞬间抖动** | 极端指令落在两类专家边界附近，门控权重在相邻控制拍之间高频跳变 | 记录每一拍专家权重向量 $g_i(t)$ 与关节指令一阶差分 `action_rate`，观察抖动是否与门控翻跳同步 | 在奖励中加入 `action_rate / dof_acc` 平滑惩罚，必要时在部署侧对门控输入做轻度低通或迟滞缓冲 |
| **快速挥臂/重载搬箱拖垮下肢平衡** | 上下肢解耦控制把双臂与负载当成未建模扰动，反向角动量冲击使支撑脚打滑 | 同步检视上肢角动量变化与支撑脚切向滑移速度，确认是否在上臂加减速峰值时刻出现偏航扭转 | 切向统一全身联合策略或分层 WBC；若保留解耦方案，须将上肢状态与载荷质量随机化纳入下肢观测与训练 |

---

## 5. VR/真机安全急停防护、采集边界与 GPU 算力门槛 \{#safety-and-compute-boundaries}

### 5.1 物理急停、软件护栏与操作员安全边界 \{#safety-guardrails}

与桌面小机械臂不同，全尺寸或中型人形在遥操作过程中**人机共处或近距离同场**，且操作员佩戴头显后**周边环境态势感知严重下降**。进入真机联调前必须同时落位以下防护（电气、抱闸与故障树详解见[物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)）：

- [ ] **双人值守与物理急停**（E-stop / STO）：佩戴 VR/MR 头显的操作员**严禁单独上机**；现场须设专职安全员，视线无遮挡且全程手握直切动力母线/STO 的物理急停开关。
- [ ] **高动态保护吊架**（Gantry / Belay）：调试深蹲、大幅弯腰（AMO/CLONE）、动态踢击（TWIST2）或开门推箱（HDMI）等动作时，全程挂设防摔保护绳并留出机器人倒地包络净空。
- [ ] **断链看门狗与平滑冻结**：VR 追踪流、网络 UDP/DDS、主动颈部或 `FAST_LIO` 里程计任一节点超时，控制器须**立刻停止追随新阶跃**，平滑保持或切换至安全软阻尼卸力态，严禁重连瞬间跳变。
- [ ] **里程计退化检测**：依赖 LiDAR 里程计（如 CLONE 的 `FAST_LIO`）时，在长玻璃幕墙、纯白走廊或强动态人群场景需监控点云配准残差与帧率，避免里程计飞点直接驱动全局位置闭环修正。
- [ ] **关节软限位、速度/力矩钳位**：在重定向、IK 与底层伺服三级同时施加硬限幅，并将软限位较机械硬止点适当内缩；上电前逐轴低力矩点动核对极性与零位。

### 5.2 硬件采集前置与 GPU 算力门槛分层 \{#compute-and-data-tiers}

| 资源档位 | 典型配置 | 适配本专题的学习与验证范围 | 不建议强行尝试 |
| :--- | :--- | :--- | :--- |
| **第 1 档：纯 CPU / 笔记本** | 无独显，仅浏览器与 Python | 精读六项工作原理与选型矩阵；在[在线仿真实验室](/simulation)体验 G1/H1/H1-2 闭环推撞；运行 [LIPM 沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)理解质心与抗扰边界 | 运行 Isaac Lab / MuJoCo 大规模全身 RL 训练 |
| **第 2 档：单卡工作站**（16–24 GB VRAM） | RTX 4080 / 4090 级 | 复现单技能 `sim2sim` 验证、调试 `GMR` 重定向与 `AMO` / `TWIST` / `TWIST2` 推理部署客户端、小规模 `HDMI` 场景冒烟试验 | 全量重训多技能大规模 MoE / 视觉运动基础策略 |
| **第 3 档：实验室多卡节点**（4–8× GPU） | A100 / H100 / H200 级 | 完整训练单任务/多任务全身教师—学生蒸馏、**HDMI** 多交互技能并行训练、**TWIST2** 分层视觉运动策略迭代 | 从零复刻工业级多百小时大规模基座预训练 |
| **第 4 档：整机 + 采集套件** | 人形真机（如 Unitree G1 / H1）+ 保护吊架 + 传感套件 | **TWIST**（须自备 OptiTrack 动捕棚）、**TWIST2**（PICO 4 Ultra + 自研 2-DoF 主动颈部与立体相机）、**CLONE**（MR 头显 + 机载 LiDAR）、**HDMI**（单目视频采集 + 真机零样本核验） | 跳过 Sim2Sim 门禁与悬空测试直接全速下地 |

### 5.3 诚实声明：纯文献综合与验证边界 \{#validation-boundary}

:::note[诚实声明：验证边界与证据来源]
1. **纯文献综合，非本仓复现**：本文关于 OmniH2O、TWIST、TWIST2、AMO、CLONE 与 HDMI 的方法机制、作者与机构信息、开源仓库、硬件配置及公开口径（如 TWIST2 约 `$250` 自研双自由度颈部组件与论文摘要报告的“15 分钟约 100 条示教”）均核自公开 arXiv 页面、官方项目页与 GitHub 仓库，**并非本仓库在本地 GPU、VR 设备或实体人形机器人上复现与实测的数据**。
2. **零捏造定量指标**：本文**不包含也绝不捏造**任何跟踪误差（MPJPE / MPKPE）、端到端遥操作延迟毫秒数、任务成功率或跨系统真机排行榜。
3. **上机准入底线**：将任何遥操作或 HOI 策略迁往实体人形前，须逐项通过[运动跟踪 §6 的 7 条 Sim2Sim 门禁](/docs/practices/humanoid/motion-tracking/placeholder#practice)与[硬件 §4 上电前安全检查表](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety)。
:::

---

## 6. 站内双向互链与译文状态 \{#internal-links}

- **运动跟踪与动态平衡主线**（三语已译）：[人形全身运动跟踪（Motion Tracking）](/docs/practices/humanoid/motion-tracking/placeholder) · [新一代人形全身通用控制与物理对齐前沿（HOVER / ExBody2 / ASAP / GEAR-SONIC）](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [足式/人形感知跑酷与柔顺上肢交互前沿（Extreme Parkour / PHP / GentleHumanoid / KungfuBot）](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder) · [LIPM + Capture Point 抗推沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **硬件、遥操作与物理安全底座**（三语已译）：[执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)（含 ALOHA / GELLO / SO-101 / UMI / Open-TeleVision 对比、阻尼最小二乘 IK 与 CAN-FD / EtherCAT 预算） · [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) · [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation)
- **上层双臂与人类视频迁移前沿**（三语已译）：[VLA 第 15 章：双臂协同与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA 第 16 章：人类第一视角视频迁移与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **跨引擎 Sim2Sim 实战对照**（三语已译）：[Flamingo ONNX 导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)
- **仓内人形实操对照**（三语已译）：[Unitree G1 第 3 章：AMP / 起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **仓内无动捕课程对照**（当前仅中文，EN/IT 页面会自动回退显示中文原页）：[MicroDuck 12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum)
- **零配置在线试玩**：打开[在线仿真实验室](/simulation)，直接在 **Unitree G1 / H1 / H1-2 / MicroDuck** 上体验闭环推撞恢复。

---

## 7. 一手论文、项目页与开源仓库 \{#references}

1. He, T., Luo, Z., He, X., Xiao, W., Zhang, C., Zhang, W., Kitani, K., Liu, C., & Shi, G. (2024 / CoRL 2024). *OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*. [arXiv:2406.08858](https://arxiv.org/abs/2406.08858) · [omni.human2humanoid.com](https://omni.human2humanoid.com) · [LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid).
2. Ze, Y., Chen, Z., Araújo, J. P., Cao, Z.-A., Peng, X. B., Wu, J., & Liu, C. K. (2025 / CoRL 2025). *TWIST: Teleoperated Whole-Body Imitation System*. [arXiv:2505.02833](https://arxiv.org/abs/2505.02833) · [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST).
3. Ze, Y., Zhao, S., Wang, W., Kanazawa, A., Duan, R., Abbeel, P., Shi, G., Wu, J., & Liu, C. K. (2025). *TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System*. [arXiv:2511.02832](https://arxiv.org/abs/2511.02832) · [yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · [twist-data.github.io](https://twist-data.github.io).
4. Li, J., Cheng, X., Huang, T., Yang, S., Qiu, R.-Z., & Wang, X. (2025 / RSS 2025). *AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*. [arXiv:2505.03738](https://arxiv.org/abs/2505.03738) · [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO).
5. Li, Y., Lin, Y., Cui, J., Liu, T., Liang, W., Zhu, Y., & Huang, S. (2025 / CoRL 2025). *CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*. [arXiv:2506.08931](https://arxiv.org/abs/2506.08931) · [humanoid-clone.github.io](https://humanoid-clone.github.io/) · [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE).
6. Weng, H., Li, Y., Sobanbabu, N., Wang, Z., Luo, Z., He, T., Ramanan, D., & Shi, G. (2025). *HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos*. [arXiv:2509.16757](https://arxiv.org/abs/2509.16757) · [hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI).
