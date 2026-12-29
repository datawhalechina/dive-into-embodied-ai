---
title: 具身数据集
description: 汇总具身智能大规模真实机器人数据集（Open X-Embodiment、DROID、BridgeData V2、AgiBot World）、经典 LIBERO 套件与 2025–2026 新一代评测基准协议定位。
sidebar_position: 11
displayed_sidebar: introductionSidebar
---

# 具身数据集

这里收集可用于机器人策略训练的真实示教数据与仿真评测基准。选型前先核对机器人本体、观测视角、动作语义与控制频率，再决定它是否匹配你的预训练、微调或回归评测目标。本页仅记录一手官方入口与协议结构定位，**不拼贴未经本仓复现的外部榜单成功率数字**。

## 真实机器人数据 \{#real-robot-data}

### Open X-Embodiment（OXE） \{#open-x-embodiment}

汇集多机构、多种机器人平台的真实操作轨迹，并提供标准化数据组织，是研究跨本体数据混合与通用策略缩放律的经典起点。

- 数据类型：异构真实机器人操作轨迹，观测、动作空间与语言字段随子数据集差异较大。
- 获取入口：[arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · [官方项目主页与数据目录](https://robotics-transformer-x.github.io/)。
- 使用前查看：各子数据集的控制语义（绝对/增量、位置/速度）、采样频率、体积及独立许可证；小容量模型全量混训存在负迁移风险。
- 站内阅读：[第 4 章：Open X 数据与跨机体迁移](/docs/foundations/vla/openx_data_scaling) · [第 16 章：人类视频与跨本体数据](/docs/foundations/vla/human-video-and-cross-embodiment-data)。

### DROID \{#droid}

面向“野外（in-the-wild）”真实多样化桌面与家庭环境的大规模分布式采数项目，强调跨场景、跨视角与真实非结构化干扰覆盖。

- 数据类型：分布式真实机械臂操作轨迹，含多视角图像、本体状态与任务语言标注。
- 获取入口：[arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · [官方项目主页](https://droid-dataset.github.io/) · [GitHub 平台代码](https://github.com/droid-dataset/droid)。
- 使用前查看：不同采样/控制模式与子集划分，并在跨源混训中独立计算归一化统计量（第 5 章记录了 OpenVLA 在最后阶段调整 DROID 混合权重的工程经验）。
- 站内阅读：[第 5 章：OpenVLA 复现与关键取舍](/docs/foundations/vla/openvla_engineering)。

### BridgeData V2 \{#bridgedata-v2}

围绕低成本桌面机械臂构建的多任务操作数据集，常被用作跨任务泛化研究、消融验证以及 VLA 架构早期配方筛选的基准数据源。

- 数据类型：真实桌面单臂操作示教轨迹，覆盖视觉、运动、物理、语义与语言接地等泛化维度。
- 获取入口：[arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · [官方项目主页](https://rail-berkeley.github.io/bridgedata/) · [`rail-berkeley/bridge_data_v2`](https://github.com/rail-berkeley/bridge_data_v2)。
- 使用前查看：原始数据格式、相机视角约定与评估任务拆解（部分基准协议区分完全成功与部分成功记分）。
- 站内阅读：[第 5 章：OpenVLA 复现与关键取舍](/docs/foundations/vla/openvla_engineering)。

### AgiBot World（Colosseo） \{#agibot-world}

区别于松散异构聚合路线，AgiBot World 代表“同构硬件 + 标准化质检”的超大规模真实操作数据平台，面向长程、双臂协同与多场景通用具身策略预训练。

- 数据类型：规模化真实机器人操作轨迹与数字孪生/挑战赛配套集合（公开数据集托管于 Hugging Face 组织空间）。
- 获取入口：[arXiv:2503.06669](https://arxiv.org/abs/2503.06669) · [官方主页](https://agibot-world.com/) · [`OpenDriveLab/AgiBot-World`](https://github.com/OpenDriveLab/AgiBot-World) · [Hugging Face 组织主页](https://huggingface.co/agibot-world)（如 [`AgiBotWorld-Beta`](https://huggingface.co/datasets/agibot-world/AgiBotWorld-Beta)）。
- 使用前查看：各子版本（如 Alpha / Beta / 后续年份发布集合）的数据卡、下载体积、许可条款与跨本体迁移边界（从同构平台迁往异构机械臂仍需适配器与目标域后训练）。
- 站内阅读：[第 16 章：人类视频迁移与超大规模真机数据](/docs/foundations/vla/human-video-and-cross-embodiment-data)。

## 仿真数据与评测基准 \{#simulation-benchmarks}

### LIBERO \{#libero}

围绕终身机器人学习与知识迁移组织的经典操作基准，提供仿真环境、任务套件与示教轨迹，是验证模仿学习与 VLA 基础管线连通性的常用起点。

- 数据类型：仿真桌面操作任务与示教轨迹（含空间、物体、目标、长程等经典套件）。
- 获取入口：[官方代码、数据下载与任务说明](https://github.com/Lifelong-Robot-Learning/LIBERO)。
- 使用前查看：任务套件版本、训练/测试划分与观测设定；注意经典套件现已面临饱和与轨迹记忆风险，正式选型或发版应叠加下方新一代诊断基准。
- 站内阅读：[π₀.₅ + RECAP：LIBERO 长时程任务全流程复现](/docs/practices/vla/recap) · [经典基座基准对照](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks)。

## 新一代评测基准 \{#next-gen-benchmarks}

为应对经典同分布基准饱和、盲目背诵轨迹坐标、缺乏安全代价量化及单本体窄场景等局限，2025–2026 社区演化出五套互补的评测体系。下表仅摘要**一手官方协议维度与结构定位**（逐项深度拆解与 YAML 评测模板见 [具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder#next-gen-benchmarks)）：

<div className="wide-table">

| 基准 | 一手来源（论文 / 仓库） | 补盲定位 | 核心结构 / 协议维度（官方口径） | 关键防混比红线 |
| :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · [`PKU-Alignment/VLA-Arena`](https://github.com/PKU-Alignment/VLA-Arena) · [主页](https://vla-arena.github.io/) | **安全代价与能力边界量化** | 4 维度（Safety / Distractor / Extrapolation / Long Horizon）、11 套件、170 任务；正交三轴 `L0–L2`、`W0–W4`、`V0–V4`；双指标 **SR + 累积安全代价 CC** | 勿把 `L1`/`L2` 混训得分与仅 `L0` 微调外推协议混比；Safety 套件禁止只报 SR 隐去 CC |
| **LIBERO-Plus** | [arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · [`sylvestf/LIBERO-plus`](https://github.com/sylvestf/LIBERO-plus) · [主页](https://sylvestf.github.io/LIBERO-plus/) | **多维感知与物理扰动压力测试** | 基于 LIBERO 扩增为 **10,030** 个任务；覆盖 **7 大扰动维度 / 21 细项**（布局、视角、初始位姿、语言、光照、背景、传感器噪声）与 `L1–L5` 分层 | 严禁把评测扰动集反灌进训练集后冒充零样本泛化；关注语言忽略退化探针 |
| **LIBERO-PRO** | [arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · [`Zxy-MLlab/LIBERO-PRO`](https://github.com/Zxy-MLlab/LIBERO-PRO) | **反死记硬背与公平性审计** | 与 LIBERO-Plus 互补；提供 `.bddl` / `.init` 扰动套件（如 `libero_*_swap`），围绕物体外观、位置交换、语义改写、任务逻辑、环境替换 **5 维**拆解记忆作弊 | 建议与 LIBERO-Plus 成对运行，分别审计“连续扰动脆弱性”与“坐标/模板背诵” |
| **RoboCasa365** | [arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · [`robocasa/robocasa`](https://github.com/robocasa/robocasa) · [文档](https://robocasa.ai/) | **大规模家庭移动操作与长程生态** | **65 原子 + 300 复合任务**、**2,500** 厨房场景、**3,200+** 资产、**2,200+ 小时**数据；设预训练、目标域（`Atomic-Seen` / `Composite-Seen` / `Composite-Unseen`）与终身学习三套协议 | 禁止混报三个目标分组的裸均值掩盖未见复合任务短板；核查场景布局隔离性 |
| **RoboTwin 2.0** | [arXiv:2506.18088](https://arxiv.org/abs/2506.18088) · [`RoboTwin-Platform/RoboTwin`](https://github.com/RoboTwin-Platform/RoboTwin) · [主页](https://robotwin-platform.github.io/) | **双臂协同与强域随机化 Sim2Real** | 基于 SAPIEN；**50** 双臂任务、`RoboTwin-OD` **731** 物体 / **147** 类别、**5** 种双臂本体；**5 轴强域随机化**与 **`demo_clean` vs `demo_randomized`** 双轨协议 | 勿将 1.0 与 2.0 混表，禁止混淆 `demo_clean` 与 `demo_randomized` 成绩 |

</div>

每次评测落盘时，建议同时归档 [可复现与防数据泄露评测报告模板](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template)，把基准 commit、协议轨道、种子清单、安全代价与观测/动作契约一并锁定。

## 阅读数据说明时看什么 \{#reading-dataset-docs}

| 关注点 | 需要确认的内容 |
| :--- | :--- |
| 本体与任务 | 单臂、双臂、移动操作或人形；抓取、长程复合或抗扰避障等任务范围 |
| 观测 | 相机视角、图像分辨率、本体关节状态、语言指令及时间戳对齐方式 |
| 动作 | 关节角或末端位姿、绝对或增量控制、单位、夹爪符号与控制频率 |
| 统计与划分 | 归一化统计量是否严格排除验证/测试集；数据划分、重复轨迹与评测协议轨道 |
| 获取与使用 | 格式（如 `LeRobotDataset` / RLDS）、体积、下载或流式方式、许可证与引用要求 |

需要系统学习 `LeRobotDataset` 三层磁盘组织与时间窗口读取，可以进入 [具身数据飞轮 §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset) 与 [LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course)。

整理与来源核对：2026-12-29。
