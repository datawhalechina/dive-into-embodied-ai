---
sidebar_position: 0
title: "导读"
displayed_sidebar: foundationsVlaSidebar
---

# 视觉-语言-动作模型(VLA)系列导读

**先修建议**
- 具备 Transformer 与自回归建模基础。
- 熟悉视觉编码器的基本概念（如 ViT、对比学习）。
- 了解机器人控制中的状态、动作与控制频率。

**本节目标**
- 建立 VLA 系列的总体学习地图与章节关系。
- 明确本系列围绕的核心技术问题与演进主线。
- 给出按目标导向的阅读顺序，降低后续章节切入成本。

视觉-语言-动作模型（Vision-Language-Action, VLA）把图像观测、语言指令与连续控制统一到同一条策略建模链路中。本章作为导读，先说明“为什么出现 VLA、这一系列覆盖什么、应如何阅读”，为后续各章的模型与工程细节提供统一上下文。

## 1. 本系列关注什么

核心关注四个问题：

- VLA 为什么出现，它相对传统 BC/RL 解决了什么问题
- 动作表征为什么会分化为 token 化与连续生成两条路线
- 数据规模、模型结构、部署系统如何共同决定效果上限
- 从"会做"到"可控、可学、可泛化"，下一代 VLA 的关键约束是什么

## 2. 适用读者与前置知识

适合希望系统阅读 VLA 论文与工程实现的读者，尤其是需要理解 RT-1、RT-2、OpenVLA、ACT、Diffusion Policy、pi0/pi0.5/pi0.6/pi0.7 技术链路的场景。

前置建议：

- Transformer / 自回归建模基础
- 基本视觉编码器概念（ViT、对比学习）
- 机器人控制中的状态、动作、控制频率基本概念

## 3. 知识地图

```text
图像观测 + 语言指令
  -> 视觉编码与语义对齐
  -> VLM / LLM 主干
  -> 动作建模（token / diffusion / flow matching）
  -> 实时执行系统（chunking / async control）
  -> 在线数据回流与策略更新
```

## 4. 章节安排

| 章节 | 核心主题 | 主要问题 |
|------|----------|----------|
| 1 | VLA 全景与演化脉络 | 为什么 VLA 会成为具身智能主线 |
| 2 | RT-1 架构决策 | 3 Hz 与 256 bin 背后的工程权衡 |
| 3 | RT-2 语义迁移 | 为什么 VLM 语义会在机器人上涌现 |
| 4 | Open X-Embodiment | 跨机体数据如何标准化与混合 |
| 5 | OpenVLA 工程化 | 闭源范式如何被开源复现 |
| 6 | ACT 动作分块 | 如何压制长时序误差累积 |
| 7 | Diffusion Policy | 连续多模态动作分布如何建模 |
| 8 | pi0 基础模型 | VLM + 动作专家如何分工协同 |
| 9 | pi0.5 开放世界 | 跨场景泛化为何需要层级语义 |
| 10 | RTC 实时执行 | 慢推理如何嵌入硬实时控制 |
| 11 | pi0.6 在线学习 | 部署经验如何反向驱动策略提升 |
| 12 | pi0.7 可引导性 | 语言引导与组合泛化如何落地 |
| 13 | 端侧部署与三频异步推理 | Agent 1Hz / VLA 50Hz / PD 500Hz 如何低延迟解耦与安全降级 |
| 14 | 开源轻量 VLA 与人形基座横评 | SmolVLA、OpenVLA-OFT 与 GR00T N1 怎么选、怎么接端侧三频 |
| 15 | 双臂协同与全身移动操作前沿 | ALOHA 谱系、Figure Helix 双系统与 DexVLA 如何迈向闭链柔顺与全身耦合 |
| 16 | 人类视频迁移与超大规模真机数据 | EgoHumanoid、潜动作学习、AgiBot World 与跨本体预训练配方如何协同突破数据天花板 |
| 17 | 力感知与视触觉 VLA 前沿 | Sparsh 自监督触觉表征、ForceVLA 动态路由与 Tactile-VLA 如何突破纯视觉接触盲区 |
| 18 | 可变形物体操作前沿 | SoftGym、GarmentLab 与 DexGarmentLab 在布料/衣物仿真、数据采集、HALO 分层策略与 Sim2Real 的演进及纯 CPU 布料冒烟沙盒 |
| 19 | 空间推理型 VLA 与新一代开源基座 | MolmoAct / MolmoAct2、InternVLA-M1、GR00T N1.5/N1.6 与 WALL-OSS-0.5 的深度/轨迹推理、逐层 KV 流匹配、FLARE 隐式对齐与梯度桥接共训 |
| 20 | VLA 强化学习后训练前沿 | SimpleVLA-RL、RLinf / RLinf-VLA 与 GRPO 如何以稀疏结果奖励、动态采样与异构 GPU 流水线推进规模化仿真 RL 后训练 |
| 21 | 3D 空间表征、跨本体扩散与长程记忆 VLA | SpatialVLA、PointVLA、BridgeVLA / BridgeVLA++、RDT2（VQ / FM / UltraFast）与 MemoryVLA / MemoryVLA++ / SimpleMemVLA 的几何注入、正交热图对齐、万小时 UMI 规模化与长程记忆机制 |
| 22 | 自适应动作分块与异步实时纠偏 VLA | A2C2、AAC、Knowing When to Stop、GeoAAC、CA³C 与 VLA-Rolling 的逐拍残差纠偏、动作/注意力熵与去噪几何自适应截断、世界模型后果共识及尾段复用与置信度引导去噪预算 |
| 23 | VLA 推理加速、量化压缩与投机解码前沿 | VLA-Cache、EfficientVLA、TinyVLA、BitVLA 与 Spec-VLA 的跨帧静态视觉 token KV 复用、结构化剪枝与头缓存协同、紧凑主干+扩散头协同、原生 1-bit 三值量化蒸馏与松弛接收投机解码 |
| 24 | 快速流匹配与一致性蒸馏策略前沿 | Consistency Policy、OneDP、FlowPolicy 与 ManiFlow 的 1–3 步 CTM 轨迹蒸馏、逆向 KL 单步分数蒸馏、3D 速度场自一致性 Flow Matching 与显式步长 Δτ 连续时间一致性流训练及 DiT-X 架构 |

## 5. 阅读建议

- 推荐顺序:`1 -> 2 -> 3 -> ... -> 23 -> 24`
- 若偏工程部署:优先读 `5 -> 10 -> 13 -> 14 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 11`
- 若偏开源选型:优先读 `5 -> 8 -> 14 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 15 -> 16 -> 17 -> 18 -> 13`
- 若偏动作建模:优先读 `6 -> 7 -> 8 -> 9 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`
- 若偏接触与力/触觉操作:优先读 `6 -> 7 -> 8 -> 13 -> 15 -> 17 -> 18`
- 若偏数据与扩规模:优先读 `4 -> 8 -> 9 -> 16 -> 19 -> 21 -> 18 -> 11 -> 20`
- 若偏强化学习后训练:优先读 `5 -> 8 -> 11 -> 14 -> 20`
- 若偏前沿趋势:优先读 `1 -> 9 -> 11 -> 12 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`

## 6. 章节目录

- [1. 一条从语言到动作的线](/docs/foundations/vla/vla_landscape)
- [2. RT-1:为什么是 3 Hz,为什么是 256 个 bin](/docs/foundations/vla/rt1_architecture)
- [3. RT-2:一个机械臂怎么学会了"把苹果放到数字 3 上"](/docs/foundations/vla/rt2_semantic_transfer)
- [4. Open X:数据与跨机体迁移](/docs/foundations/vla/openx_data_scaling)
- [5. OpenVLA:复现与关键取舍](/docs/foundations/vla/openvla_engineering)
- [6. ACT:当误差以 $O(L^T)$ 增长时,你该怎么办](/docs/foundations/vla/act_action_chunking)
- [7. Diffusion Policy:动作建模](/docs/foundations/vla/diffusion_policy)
- [8. pi0:架构与训练配方](/docs/foundations/vla/pi0_foundation_model)
- [9. pi0.5:开放世界与分层执行](/docs/foundations/vla/pi05_open_world)
- [10. RTC:实时执行与系统交付](/docs/foundations/vla/rtc_realtime_execution)
- [11. pi0.6:在线闭环与优势策略](/docs/foundations/vla/pi06_online_learning)
- [12. pi0.7:可引导与组合泛化(终篇)](/docs/foundations/vla/pi07_steerable_emergence)
- [13. 端侧低延迟部署与三频异步推理架构（Agent 1Hz + VLA 50Hz + PD 500Hz）](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [14. 开源轻量 VLA 与人形基座横评：SmolVLA、OpenVLA-OFT 与 GR00T N1](/docs/foundations/vla/open-weights-vla-and-humanoid-models)
- [15. 双臂协同操作与全身移动操作前沿：ALOHA、Helix 与 DexVLA](/docs/foundations/vla/bimanual-and-loco-manipulation)
- [16. 人类第一视角视频迁移与超大规模真机数据：EgoHumanoid、AgiBot World 与跨本体预训练](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- [17. 力感知与视触觉 VLA 前沿：Sparsh、ForceVLA 与 Tactile-VLA](/docs/foundations/vla/tactile-and-force-aware-vla)
- [18. 可变形物体操作前沿：SoftGym、GarmentLab 与 DexGarmentLab](/docs/foundations/vla/deformable-object-manipulation)
- [19. 空间推理型 VLA 与新一代开源基座演进：MolmoAct / MolmoAct2、InternVLA-M1、GR00T N1.5/N1.6 与 WALL-OSS-0.5](/docs/foundations/vla/action-reasoning-and-nextgen-open-vlas)
- [20. VLA 强化学习后训练前沿：SimpleVLA-RL、RLinf / RLinf-VLA 与 GRPO 规模化](/docs/foundations/vla/vla-rl-post-training)
- [21. 3D 空间表征、跨本体扩散与长程记忆 VLA：SpatialVLA、PointVLA、BridgeVLA、RDT2 与 MemoryVLA](/docs/foundations/vla/spatial-3d-and-memory-vlas)
- [22. 自适应动作分块与异步实时纠偏 VLA：A2C2、AAC、GeoAAC、CA³C 与 VLA-Rolling](/docs/foundations/vla/adaptive-action-chunking-and-correction)
- [23. VLA 推理加速、量化压缩与投机解码前沿：VLA-Cache、EfficientVLA、TinyVLA、BitVLA 与 Spec-VLA](/docs/foundations/vla/vla-inference-acceleration-and-quantization)
- [24. 快速流匹配与一致性蒸馏策略前沿：Consistency Policy、OneDP、FlowPolicy 与 ManiFlow](/docs/foundations/vla/fast-flow-and-consistency-policies)

## 7. 与世界模型（WAM）主线的协同阅读 \{#world-model-bridge}

反应式 VLA 直接将多模态观测映射为可执行动作，而前沿的**世界动作模型**（World-Action Models, WAM）进一步将“未来世界演化预测”与“动作生成”耦合进统一框架：

- [世界模型(World Model)导读](/docs/foundations/world-model/intro)：建立模型化 RL、生成式视频世界模型与 JEPA 三条路线总览
- [世界模型第 6 章：世界动作模型（World-Action Models）前沿：DreamZero、Cosmos Policy 与 V-JEPA 2-AC 统一范式](/docs/foundations/world-model/world-action-models-and-vjepa2)：对比端到端反应式 VLA 与潜空间 JEPA 规划、潜帧注入策略-世界-价值统一体及 14B 视频扩散联合动作范式，附设计空间矩阵、多卡 GPU 算力边界与工程陷阱
- [世界模型第 4 章：生成式视频世界模型与 3DGS Real-to-Sim 物理对齐](/docs/foundations/world-model/video-world-models-and-real2sim) 与 [第 5 章：物理感知世界模型与策略自动评测](/docs/foundations/world-model/world-model-eval-and-physics)：分别深入接触幻觉成因与防自愈幻觉的策略自动评测门禁
