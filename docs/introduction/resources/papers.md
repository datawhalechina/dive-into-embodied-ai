---
title: 论文与研究
description: 按研究脉络整理具身智能经典奠基与 2025–2026 前沿论文（模仿学习、VLA 与人形基座、世界模型与潜动作预训练、RUA 智能体协同、GPU 仿真与基准索引），关联一手来源与站内章节。
sidebar_position: 10
displayed_sidebar: introductionSidebar
---

# 论文与研究

本页按技术演进脉络组织原论文、官方主页与站内深度解读。每条条目仅提供**核验过的一手入口、对应站内章节与一句研究问题定位**；为坚持零幻觉原则，本页不拼贴未经核实的完整作者表，也不转引未经本仓同条件复现的榜单成功率或提速数字。

## 模仿学习与动作生成 \{#imitation-learning}

### ACT · Learning Fine-Grained Bimanual Manipulation with Low-Cost Hardware \{#act}

**2023 · 双臂操作 / 模仿学习 / 动作分块**

研究低成本双臂硬件如何仅凭有限人类示教完成精细操作：通过一次预测一段未来动作块（action chunking）缓解长时序模仿学习中的误差累积。

- 原始来源：[arXiv:2304.13705](https://arxiv.org/abs/2304.13705) · [项目主页](https://tonyzhaozh.github.io/aloha/)
- 站内阅读：[第 6 章：ACT 架构与关键机制](/docs/foundations/vla/act_action_chunking) · [第 15 章：双臂协同与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation)
- 动手实践：[ACT 双臂操作训练](/docs/practices/vla/act)

### Diffusion Policy · Visuomotor Policy Learning via Action Diffusion \{#diffusion-policy}

**2023 · 视觉运动策略 / 扩散模型 / 连续动作**

将机器人连续动作序列生成建模为条件去噪过程，用以自然表达多模态动作分布并结合滚动执行保持控制连贯。

- 原始来源：[arXiv:2303.04137](https://arxiv.org/abs/2303.04137) · [项目主页](https://diffusion-policy.cs.columbia.edu/)
- 站内阅读：[第 7 章：Diffusion Policy 动作建模](/docs/foundations/vla/diffusion_policy)

## 视觉语言动作模型 \{#vla}

从“把动作离散成 token 的序列建模”出发，打通互联网视觉语言预训练与机器人控制；系统演进全貌可先看 [VLA 导读](/docs/foundations/vla/vla-intro) 与 [第 1 章：从 LLM 到机器人策略](/docs/foundations/vla/vla_landscape)。

### RT-1 · Robotics Transformer for Real-World Control at Scale \{#rt1}

**2022 · 动作 Token 化 / 序列控制**

验证大规模多任务真机轨迹可由统一 Transformer 端到端建模，将连续动作量化为离散 bin 以提升推理与训练的工程可控性。

- 原始来源：[arXiv:2212.06817](https://arxiv.org/abs/2212.06817) · [项目主页](https://robotics-transformer1.github.io/) · [代码仓库](https://github.com/google-research/robotics_transformer)
- 站内阅读：[第 2 章：RT-1 架构与关键取舍](/docs/foundations/vla/rt1_architecture)

### RT-2 · Vision-Language-Action Models Transfer Web Knowledge to Robotic Control \{#rt2}

**2023 · 语义迁移 / 联合微调**

把预训练视觉语言模型直接改造成机器人策略，研究如何通过网络图文与机器人动作联合微调将开放世界语义迁移到控制指令选择。

- 原始来源：[arXiv:2307.15818](https://arxiv.org/abs/2307.15818) · [项目主页](https://robotics-transformer2.github.io/)
- 站内阅读：[第 3 章：RT-2 语义迁移与联合微调](/docs/foundations/vla/rt2_semantic_transfer)

### OpenVLA · An Open-Source Vision-Language-Action Model \{#openvla}

**2024 · 开源 VLA / 跨机器人预训练 / 微调**

将开源 VLM 接入多机器人示教预训练并完整开放模型权重与训练代码，使社区得以在统一基座上研究跨任务泛化与下游微调取舍。

- 原始来源：[arXiv:2406.09246](https://arxiv.org/abs/2406.09246) · [项目主页](https://openvla.github.io/) · [官方仓库](https://github.com/openvla/openvla)
- 站内阅读：[第 5 章：OpenVLA 复现与关键取舍](/docs/foundations/vla/openvla_engineering)
- 相关资源：[具身数据集](./datasets) · [开源项目](./open-source)

## 2025–2026 VLA 前沿与人形基座 \{#vla-frontier}

这一阶段的研究重点从“能不能跨任务泛化”进一步转向**推理效率、开放世界长程分层、实时异步执行、在线经验闭环、可引导控制以及开源轻量与人形全身分层部署**。

<div className="wide-table">

| 论文 / 模型 | 年份 | 一手来源 | 站内章节 | 一句研究问题定位 |
| :--- | :---: | :--- | :--- | :--- |
| **OpenVLA-OFT** | 2025 | [arXiv:2502.19645](https://arxiv.org/abs/2502.19645) · [项目主页](https://openvla-oft.github.io/) · [仓库](https://github.com/moojink/openvla-oft) | [第 14 章 §3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) | 针对原生自回归离散解码慢与精度受限问题，以并行解码、动作分块与连续回归（含 FiLM 调制）优化 OpenVLA 微调配方。 |
| **SmolVLA** | 2025 | [arXiv:2506.01844](https://arxiv.org/abs/2506.01844) · [HF 论文页](https://huggingface.co/papers/2506.01844) · [基座权重](https://huggingface.co/lerobot/smolvla_base) | [第 14 章 §2](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Quaddle SmolVLA 训练](/docs/practices/quadruped/quaddle-mujoco/vla-training) | 面向消费级显卡与社区数据的轻量级 VLA（搭配 Flow Matching 动作专家与异步推理栈），降低端侧训练与部署门槛。 |
| **π₀** | 2024 | [arXiv:2410.24164](https://arxiv.org/abs/2410.24164) · [官方博客](https://www.pi.website/blog/pi0) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [第 8 章：π₀ 架构与训练配方](/docs/foundations/vla/pi0_foundation_model) | 将 VLM 主干与 Flow Matching 动作专家结合，探索同一套跨机体连续动作块基础模型在灵巧与通用操作上的缩放配方。 |
| **π₀.₅** | 2025 | [arXiv:2504.16054](https://arxiv.org/abs/2504.16054) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [第 9 章：π₀.₅ 开放世界与分层执行](/docs/foundations/vla/pi05_open_world) · [π₀.₅ + RECAP 复现](/docs/practices/vla/recap) | 解决未见真实家庭中的长程开放世界泛化：先预测高层子任务文本，再以连续动作专家落地执行，并协同异构多源训练数据。 |
| **RTC** | 2025 | [arXiv:2506.07339](https://arxiv.org/abs/2506.07339) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [第 10 章：RTC 实时执行与系统交付](/docs/foundations/vla/rtc_realtime_execution) · [第 13 章端侧三频架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) | 在不改变训练配方的推理期，用异步引导补全解决流/扩散动作分块策略在推理延迟显著高于控制周期时的接缝跳变。 |
| **π\*₀.₆ / RECAP** | 2025 | [arXiv:2511.14759](https://arxiv.org/abs/2511.14759) | [第 11 章：π₀.₆ 在线闭环与优势策略](/docs/foundations/vla/pi06_online_learning) · [π₀.₅ + RECAP 复现](/docs/practices/vla/recap) | 将部署期的成败经验转化为价值估计与优势条件监督，使 VLA 从静态行为克隆转向可在线迭代改进的闭环系统。 |
| **π₀.₇** | 2026 | [arXiv:2604.15483](https://arxiv.org/abs/2604.15483) | [第 12 章：π₀.₇ 可引导与组合泛化](/docs/foundations/vla/pi07_steerable_emergence) | 扩展多模态条件 prompt（语言、元数据、控制模式与子目标图），把控制重点从“做什么”推进到“按何种方式做与组合泛化”。 |
| **GR00T N1**（论文基线） | 2025 | [arXiv:2503.14734](https://arxiv.org/abs/2503.14734) · [`Isaac-GR00T`](https://github.com/NVIDIA/Isaac-GR00T) · [`GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) | [第 14 章 §4.3 演进区分](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Unitree G1 进阶](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | 双系统通用人形基础模型（System 2 视觉语言推理 + System 1 Flow Matching DiT），配合跨机体适配器与三级数据金字塔。 |

</div>

:::note 版本边界提示：区分 GR00T N1 论文基线与后续发行线
上表中 **`GR00T N1`**（[arXiv:2503.14734](https://arxiv.org/abs/2503.14734)，`nvidia/GR00T-N1-2B`）仅指 2025 年 3 月发表的双系统论文基线（Eagle-2 + DiT）。后续官方演进发行线中的 **`GR00T N1.7` + `GEAR-SONIC`**（`3B`、`Cosmos-Reason2-2B` 推理骨干、`50 Hz` 全身运控，[`NVlabs/GR00T-WholeBodyControl`](https://github.com/NVlabs/GR00T-WholeBodyControl)）在参数量、骨干架构与输出接口上均已不同，切勿混引配置或指标。详见 [第 14 章 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution)。
:::

## 世界模型与视频 / 潜动作预训练 \{#world-models}

本板块连接“在隐空间想象中训练/规划”、“生成式视频世界基础模型”以及“从无动作人类视频抽取潜动作先验”三条主线。全局综述地图可配合阅读 [世界模型导览](/docs/foundations/world-model/intro) 与 [世界模型综述解读](/docs/foundations/world-model/survey-and-map)。

<div className="wide-table">

| 论文 / 模型 | 年份 | 一手来源 | 站内章节 | 一句研究问题定位 |
| :--- | :---: | :--- | :--- | :--- |
| **DreamerV3** | 2023 | [arXiv:2301.04104](https://arxiv.org/abs/2301.04104) · [参考实现](https://github.com/danijar/dreamerv3) | [DreamerV3 机械臂实验](/docs/foundations/world-model/dreamerv3-reacher) · [CarDreamer 路口实验](/docs/foundations/world-model/cardreamer-right-turn) | 以通用超参数在 RSSM 隐空间中同步学习世界模型与想象 actor-critic，跨多种控制域降低任务专属调参成本。 |
| **TD-MPC2** | 2023 | [arXiv:2310.16828](https://arxiv.org/abs/2310.16828) | [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | 构建无像素解码器的隐式动力学世界模型，面向多任务连续控制提升鲁棒性与规划效率。 |
| **NVIDIA Cosmos**（基础平台论文） | 2025 | [arXiv:2501.03575](https://arxiv.org/abs/2501.03575) · [`NVIDIA/Cosmos`](https://github.com/NVIDIA/Cosmos) | [第 6 章 §2.4 Cosmos 平台](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos) · [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | 提出面向物理 AI 的世界基础模型平台（Predict / Transfer / Reason 三族）以服务视频推演、受控视觉增广与物理常识推理；**注：该编号仅指基础平台论文，不等同于后续各代衍生权重版本**。 |
| **DreamGen** | 2025 | [arXiv:2505.12705](https://arxiv.org/abs/2505.12705) | [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | 利用视频世界模型生成神经轨迹视频，再经逆动力学赋予伪动作标签以扩充机器人策略训练分布。 |
| **V-JEPA 2** | 2025 | [arXiv:2506.09985](https://arxiv.org/abs/2506.09985) | [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | 无需像素重建解码，在自监督视频表征空间完成理解、未来预测与动作条件零样本规划（V-JEPA 2-AC）。 |
| **WorldVLA** | 2025 | [arXiv:2506.21539](https://arxiv.org/abs/2506.21539) | [视频世界模型与 Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | 在共享自回归架构下同时预测动作与未来视觉观测，探索动作策略与世界模型的统一建模。 |
| **LAPA** | 2024 | [arXiv:2410.11758](https://arxiv.org/abs/2410.11758) | [第 16 章：人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) | 在缺乏真机动作标签的互联网视频上学习离散潜动作表征（latent action），用于低成本预训练通用视觉动作模型。 |
| **UniVLA** | 2025 | [arXiv:2505.06111](https://arxiv.org/abs/2505.06111) | [第 16 章：人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) | 通过任务中心的潜动作空间过滤无关背景与视角动态，打通跨视频、跨本体的统一预训练迁移。 |
| **EgoHumanoid** | 2026 | [arXiv:2602.10106](https://arxiv.org/abs/2602.10106) | [第 16 章：人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) | 利用无机器人介入的第一视角人类演示解锁野外人形移动操作（loco-manipulation）数据来源与视角对齐问题。 |
| **EgoHumanoid-V2** | 2026 | [arXiv:2609.37181](https://arxiv.org/abs/2609.37181) | [第 16 章：人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data) | 进一步聚焦人类到人形机器人的协调全身技能迁移，缓解移动与操作耦合时的跨形态动力学失配。 |

</div>

## RUA 智能体与协同 \{#agentic-robotics}

这一专题从“单个策略如何预测下一步动作”上抬到“通用多模态模型与代码智能体如何通过工具契约、执行外壳与独立验证安全操作机器人”。完整理论主线覆盖 [RUA 导览](/docs/foundations/agentic-robotics/intro)、[第 1 章演进与三大范式](/docs/foundations/agentic-robotics/from-vla-to-rua)、[第 2 章运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)、[第 3 章 Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)、[第 4 章 ROS 2 MCP 桥接](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) 与 [第 5 章多机协同编排](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration)。

<div className="wide-table">

| 论文 / 系统 | 年份 | 一手来源 | 站内章节 | 一句研究问题定位 |
| :--- | :---: | :--- | :--- | :--- |
| **Agentic Robot** | 2025 | [arXiv:2505.23450](https://arxiv.org/abs/2505.23450) | [第 1 章 §3 系统横评](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | 以标准化动作规程（SAP）协同规划器、VLA 执行器与双视角时序评审器，缓解长程桌面操作中的状态失真。 |
| **OpenRUA** | 2026 | [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) · [仓库](https://github.com/terminalworld/OpenRUA) | [第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) · [第 3 章 Building/Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | 采用极简“工作区即外壳”设计，让通用代码智能体直连原生 ROS 2 接口与文档实现零样本视觉运动操作。 |
| **Fast-RUA** | 2026 | [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) · [仓库](https://github.com/roboterax/Fast-RUA) | [第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | 将几何投影计算卸载给专用 3D 工具，并对开源权重模型做精简轨迹 SFT 与仿真强化学习后训练以压缩在线决策延迟。 |
| **uni-robot-agent** | 2026 | [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) · [仓库](https://github.com/Open-RUA/uni-robot-agent) | [第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | 提供屏蔽仿真特权信息的四层统一执行外壳，支持开源与闭源模型在多仿真平台及双臂真机上按统一接口评测。 |

</div>

动手验证执行外壳与安全门禁可进入 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [Quaddle Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness)。

## GPU 仿真与基准论文索引 \{#gpu-simulation-papers}

避免论文在多页重复罗列，仿真框架与数据基准的详细协议对比分别汇总在 [仿真与工具](./tools) 和 [具身数据集](./datasets)，这里保留 arXiv 快速检索入口：

- **GPU 并行仿真框架**（详解见 [仿真与工具](./tools#physics-and-gpu-sim) 与 [第 6 章](/docs/foundations/simulation/gpu-simulators-and-world-models)）：
  - **MuJoCo Playground**：[arXiv:2502.08844](https://arxiv.org/abs/2502.08844)（开箱即用 GPU 并行机器人学习环境集合）
  - **Isaac Lab**：[arXiv:2511.04831](https://arxiv.org/abs/2511.04831)（支持 PhysX / OvPhysX / Newton 多后端的多模态机器人学习框架）
- **大规模真机数据集**（详解见 [具身数据集 · 真实机器人数据](./datasets#real-robot-data)）：
  - **Open X-Embodiment**：[arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · **DROID**：[arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · **BridgeData V2**：[arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · **AgiBot World Colosseo**：[arXiv:2503.06669](https://arxiv.org/abs/2503.06669)
- **新一代评测基准**（详解见 [具身数据集 · 新一代评测基准](./datasets#next-gen-benchmarks)）：
  - **VLA-Arena**：[arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · **LIBERO-Plus**：[arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · **LIBERO-PRO**：[arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · **RoboCasa365**：[arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · **RoboTwin 2.0**：[arXiv:2506.18088](https://arxiv.org/abs/2506.18088)

整理与来源核对：2026-12-29。
