---
title: "具身导航 VLA 与流式 VLN 基础模型前沿指南：NaVILA、Uni-NaVid、StreamVLN 与 InternVLA-N1"
sidebar_label: "VLN 基础模型前沿"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "系统拆解四代具身导航前沿代表——NaVILA、Uni-NaVid、StreamVLN 与 InternVLA-N1（DualVLN）：三代架构演进、已核实论文作者与代码/数据/模型许可区分、概念性上下文与 KV 缓存复杂度公式、经典 SLAM/Nav2 vs 语义拓扑前沿 vs VLN 基础模型工程权衡矩阵、长程失效模式与确定性安全回退。"
---

# 具身导航 VLA 与流式 VLN 基础模型前沿指南：NaVILA、Uni-NaVid、StreamVLN 与 InternVLA-N1

在 [视觉语言导航（VLN）实战](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) 中，我们建立了从离散 vs 连续基准、指标方程、3D 语义拓扑地图 / 场景图到 RUA 长程编排的主线认知；在 [建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder) 中，我们梳理了经典几何导航栈的 `tf2` 坐标树、Costmap 膨胀数学与 BehaviorTree.CPP 恢复机制。然而，当机器人真正走进布局不断变化、没有预先扫描点云地图、且同时面对自然语言指令与动态行人的未知室内场地时，传统导航范式很快会撞上新的工程天花板。

本文聚焦 2024–2026 年最具代表性的四项具身导航基础模型工作——**NaVILA**、**Uni-NaVid**、**StreamVLN** 与 **InternVLA-N1 / DualVLN**——沿“**范式迁移诱因 → 三代演进全景 → 四大代表工作核实拆解 → 多维工程权衡矩阵 → 长程失效模式与确定性安全回退 → 来源与验证边界**”给出面向工程选型与系统集成的深度参考。

:::note[证据口径与零捏造红线]
- **仅引一手核实元数据，零基准分数捏造**：文中四篇论文的标题、作者全表、arXiv 编号、录用会议、机构、官方 GitHub 仓库及开源许可均对照一手来源核实；**不罗列、不转引、不编造任何跨协议或未在本仓复现的 SR / SPL / NE / 端到端时延 / 显存占用数值**。
- **许可严格分层**：代码仓库开源协议不自动覆盖模型权重与训练数据集。文内对每项工作的代码、权重与上游数据集依赖分别注明核实口径；商用部署前须逐仓直查最新 `LICENSE` 文件与上游条款。
- **教学概念公式声明**：§3.3、§3.4 与 §5 中的编号方程（式 $\eqref{eq:vln-fm-naive-kv}$–$\eqref{eq:vln-fm-dual-rate}$）用于阐明上下文长度、KV 缓存增长及双系统异步陈旧窗口的**复杂度与工程直觉**，并非某套开源权重的逐层张量实现或实测硬件曲线。
:::

## 1. 为何从离线建图走向流式与双系统 VLN 基础模型 \{#why-streaming-and-dual-system}

经典的 **SLAM + Nav2** 管线与**语义拓扑前沿**路线在结构化场景中依然是最可靠、最易审计的工程底座，但面对开放世界与跨本体部署时暴露出四类结构性瓶颈：

1. **离线建图与高频环境变动的维护成本**：在办公楼、商超、实验室或家庭场景中，家具挪动、临时推车、关门与玻璃反光会让预先保存的 `.pgm/.yaml` 静态地图迅速过时；每次换场都要重跑建图、语义标注与回环修复，难以实现零样本即到即用。
2. **多传感器标定链的脆弱耦合**：依赖 LiDAR + RGB-D + 轮式里程计 + IMU 联合标定与严格时间同步（见 [传感器时间同步与外参投影校验沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)）虽然带来高几何精度，但外参微漂、深度空洞或透明材质穿透会沿建图与价值图投影链逐级放大。
3. **单一任务专才与语义接口碎片化**：分别维护 R2R 指令跟随、ObjectNav 目标物寻找、EQA 具身问答与人体跟随四套管线，既重复消耗训练/维护预算，也无法在同一回合内无缝切换复合需求。
4. **“慢思考”大模型与“快避障”物理控制的节拍冲突**：早期端到端 Video-LLM / VLA 导航模型直接把历史帧塞进不断膨胀的上下文并逐拍输出低层动作。一方面，随着导航步数拉长，视觉 Token 与 KV 缓存无界增长、推理耗时恶化；另一方面，在腿足机器人、人形本体或密集人群场景中，等待大模型前向完成再输出下一拍动作极易造成步态失稳、轨迹破碎与动态障碍避让滞后。

围绕上述矛盾，社区的演进重心从“**让机器人提前背熟地图**”转向“**用视频流驱动的泛化基础模型解决开放语义与长程记忆，同时用上下文压缩或双系统解耦守住实时执行与本体安全边界**”。

## 2. 三代具身导航架构演进全景 \{#architecture-evolution}

下图梳理了从经典几何建图导航、语义拓扑/前沿探索规划到新一代流式/统一/双系统 VLN 基础模型的三代架构演进主线，并标出本文拆解的四项代表工作各自攻克的工程瓶颈：

```mermaid
flowchart TB
    subgraph G1["第一代：经典几何建图与导航栈"]
        S1["LiDAR / RGB-D / IMU + 里程计<br/>SLAM Toolbox · AMCL · Costmap 2D · Nav2"]
        S1_NOTE["优势：确定性、高几何精度、易审计<br/>瓶颈：依赖预建图与闭集几何假设，缺开放语义"]
        S1 --- S1_NOTE
    end

    subgraph G2["第二代：3D 语义场景图与语义前沿探索"]
        S2A["分层 3D 语义场景图<br/>Hydra · ConceptGraphs · HOV-SG · SayPlan"]
        S2B["在线语义前沿 / 视觉扩散<br/>VLFM · NoMaD"]
        S2_NOTE["优势：支持开放词表查询与拓扑重规划<br/>瓶颈：仍依赖深度/定位投影，或缺乏统一多任务与连续快响应"]
        S2A --- S2_NOTE
        S2B --- S2_NOTE
    end

    subgraph G3["第三代：VLN 基础模型（去地图 / 流式 / 双系统）"]
        M1["NaVILA（RSS 2025）<br/>中层空间语言指令 + 底层 RL 运控解耦"]
        M2["Uni-NaVid（RSS 2025）<br/>纯单目 RGB + 在线视觉 Token 合并多任务统一"]
        M3["StreamVLN（ICRA 2026）<br/>SlowFast 混合上下文 + 体素 3D 剪枝 + 滑窗 KV"]
        M4["InternVLA-N1 / DualVLN（ICLR 2026）<br/>System 2 慢视觉接地 + System 1 快扩散轨迹"]
    end

    SAFE["外围确定性安全外壳（跨代通用）<br/>帧龄/定位门禁 · 局部避障反射/CBF-QP · 防死循环守卫 · 免节流急停/STO"]

    G1 -->|"叠加开放语义与场景拓扑"| G2
    G2 -->|"去离线地图 · 视频流端到端/统一表示"| M2
    G2 -->|"腿足动力学解耦"| M1
    M2 -->|"有界流式记忆与 KV 复用"| M3
    M1 -->|"显式像素 + 潜特征快慢双系统"| M4
    M3 -->|"融合长程上下文与异步快执行"| M4
    SAFE -.->|"fail-closed 护栏兜底"| G1
    SAFE -.->|"fail-closed 护栏兜底"| G2
    SAFE -.->|"fail-closed 护栏兜底"| G3
```

在阅读具体模型前，先从一张核实元数据总览表看清四项代表工作的**定位差异与开源许可分层**：

| 代表工作 | 论文与录用出处 | 机构 | 官方仓库 | 关键机制 | 代码仓库许可 | 权重 / 数据许可要点 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NaVILA** | [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) · RSS 2025 | UC San Diego、USC、NVIDIA | [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) | 高层 VLA 输出中层空间语言指令 + 底层 RL 步态控制 | **`Apache-2.0`** | 基座属 VILA / Llama 3 谱系；混合数据含外部数据集与 YouTube 取帧脚本，商用前须单独核查上游条款 |
| **Uni-NaVid** | [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) · RSS 2025 | 北京大学、Galbot、BAAI | [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) | 单目 RGB 在线视觉 Token 合并，统一四类导航任务 | **`MIT`** | 仓库注明改写部分代码以规避许可限制并排除 L3MVN；HF 权重带 `llama2` 标签（Vicuna / Llama 2 谱系），论文 `CC BY 4.0`、项目页 `CC BY-SA 4.0` |
| **StreamVLN** | [arXiv:2507.05240](https://arxiv.org/abs/2507.05240) · ICRA 2026 | 上海 AI 实验室、HKU、ZJU、SJTU | [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) | SlowFast 混合上下文 + 免训练体素 3D Token 剪枝 + 滑窗 KV 复用 | **`CC BY-NC-SA 4.0`** | 权重与 HF 轨迹集 `cywan/StreamVLN-Trajectory-Data`（门控访问）均标注 **`CC BY-NC-SA 4.0`**，仅限非商业学术研究 |
| **InternVLA-N1 / DualVLN** | [arXiv:2512.08186](https://arxiv.org/abs/2512.08186) · ICLR 2026 | 上海 AI 实验室、HKU、ZJU、清华大学 | [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) | 双系统解耦：System 2 慢 VLM 预测像素+潜目标，System 1 快 DiT 扩散生成连续轨迹 | **`MIT`**（平台代码） | **`InternVLA-N1` 模型权重与 `InternData-N1` 数据集均标注 `CC BY-NC-SA 4.0`**，与平台代码许可严格分离 |

> **企业选型许可警示**：注意 **代码许可 ≠ 权重与数据许可**。例如 `InternNav` 平台代码虽为宽松的 `MIT`，但其核心资产 `InternVLA-N1` 权重与 `InternData-N1` 数据集均为非商业 `CC BY-NC-SA 4.0`；`NaVILA` 与 `Uni-NaVid` 虽代码分别采用 `Apache-2.0` 与 `MIT`，其公开权重与训练集仍继承 Llama 3 / Llama 2 与 Matterport3D 等上游限制。任何商用立项前均须单独完成法务审计。

## 3. 四大代表基础模型深度拆解 \{#foundation-models-deep-dive}

### 3.1 NaVILA：腿足高层 VLA 与底层 RL 运控解耦 \{#navila}

- **论文与出处**：*NaVILA: Legged Robot Vision-Language-Action Model for Navigation*（[arXiv:2412.04453](https://arxiv.org/abs/2412.04453)，**RSS 2025**）。
- **核实作者全表**：An-Chieh Cheng、Yandong Ji、Zhaojing Yang、Zaitian Gongye、Xueyan Zou、Jan Kautz、Erdem Bıyık、Hongxu Yin、Sifei Liu、Xiaolong Wang（UC San Diego、University of Southern California、NVIDIA）。
- **官方仓库**：[`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA)（根目录 `LICENSE`：**`Apache-2.0`**；训练流程涉及外部数据集如 R2R、RxR、EnvDrop、ScanQA 及一般视频/图像指令微调数据，YouTube 旅游视频仅提供 ID 与抽帧脚本，未再分发原视频）。

**核心洞察与两层解耦架构**：面向四足与人形等高动力学风险的腿足本体，如果强行让低频 VLM 直接回归高频关节位置或力矩，既缺乏足够运动控制先验，也会因推理节拍抖动在上下楼梯、跨障或打滑时瞬间跌倒。**NaVILA** 的关键贡献在于引入**自然语言表述的中层空间动作接口**，将系统拆成两层：

1. **高层 VLA 规划层**（基于 VILA / Llama 3 谱系构建，仓库含 `navila-llama3-8b` 等检查点）：输入机载第一视角视频流与自然语言导航指令，不输出关节角，也不依赖全局预建地图，而是生成带定量空间含义的中层语言动作（例如“前进 75 cm”或特定转向指令）。
2. **底层 RL 视觉运动控制层**：由在仿真（如 NVIDIA Isaac Lab 及其 `NaVILA-Bench` 环境）中训练好的强化学习步态策略实时解析中层指令并结合本体感知/局部地形完成平衡、避障与落脚。论文在仿真及多款真实腿足平台（含 Unitree Go2、H1、G1 与 Booster T1）上验证了这一两层解耦思路。

**工程启发与局限**：
- 这种设计思路与站内 [Petoi Quaddle SmolVLA 模块](/docs/practices/quadruped/quaddle-mujoco/vla-data)（低频离散 Skill Token + 50 Hz 查表 CPG 步态）及 [人形 WBC 基座前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) 一脉相承：**把跌倒保护与地形适应隔离在高频底层，把跨房间语义推理留在高层**。
- **工程局限**：中层文本指令本质上是离散/低频的准开环子段（“先走 75 cm 再看”）；遇到突然闯入近场的动态行人时，高层 VLA 无法在单步文本执行中途做精细轨迹连续弯折，必须依赖底层避障/速度监控或上层抢占打断（abort/preempt）。

### 3.2 Uni-NaVid：在线视觉 Token 合并统一多导航任务 \{#uni-navid}

- **论文与出处**：*Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks*（[arXiv:2412.06224](https://arxiv.org/abs/2412.06224)，**RSS 2025**）。
- **核实作者全表**：Jiazhao Zhang、Kunyu Wang、Shaoan Wang、Minghan Li、Haoran Liu、Songlin Wei、Zhongyuan Wang、Zhizheng Zhang、He Wang（北京大学、Galbot、北京智源人工智能研究院 BAAI）。
- **官方仓库**：[`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid)（根目录 `LICENSE`：**`MIT`**；README 声明代码源自 LLaMA-VID 与 NaVid，开源版重写了部分函数以规避特定许可，并注明因许可限制未在 ObjectNav 模仿学习中采用 L3MVN 方法）。权重侧 Hugging Face 仓库 `Jzzhang/Uni-NaVid` 标注 `llama2`（Vicuna / Llama 2 谱系）；论文标注 `CC BY 4.0`，项目主页标注 `CC BY-SA 4.0`。

**核心洞察与统一机制**：继承前作 NaVid（RSS 2024）“**无地图、无深度、无里程计、无预置路点**”的纯单目 RGB 视频流定位，**Uni-NaVid** 进一步打破了导航任务割裂：

1. **四类任务统一 I/O 契约**：通过对齐输入观测与输出动作/回答格式，在单一视频 VLA 模型内同时支持 **VLN**（指令跟随）、**ObjectNav**（类别目标寻找）、**EQA**（具身问答）与 **Human Following**（动态人体跟随），并通过混合多任务训练促成跨任务协同（论文摘要披露收集了总计 360 万条多子任务导航训练样本）。
2. **启发自 Atkinson-Shiffrin 记忆模型的在线视觉 Token 合并**：若把连续视频帧的所有视觉 Patch 无限追加进 LLM 上下文，计算与显存开销会随步数急剧失控。Uni-NaVid 将历史视觉 Token 划分为三层动态维护：
   - **当前帧视觉 Token**：保留高分辨率细粒度信息，服务即时避障、地标确认与停靠判断；
   - **短期记忆 Token**：对近期历史帧做网格池化（grid pooling），在保留局部运动连续性的同时压缩空间冗余；
   - **长期记忆 Token**：对更早历史帧依据特征相似度合并，以受控规模保留全局已访语义线索。
3. **多步未来动作预测**：支持一次预测多步未来动作序列以缓解真实机器人执行时的阻塞与动作卡顿。

**工程启发与局限**：
- **纯单目 RGB 部署门槛低**，非常适合算力与传感器受限、或难以安装/标定昂贵 LiDAR 的轻型平台；多任务统一也为开放世界“边找边问再跟随”的长程复合交互提供范式。
- **工程局限**：缺乏显式度量深度使系统在面对纯白墙、镜面、极低光照与强尺度歧义场景时更容易产生距离误判或停靠过冲；同时，基于纯视觉特征相似度的合并可能把不同楼层/对称走廊的相似拐角误并到一起，诱发长程**语义漂移**（aliasing）。

### 3.3 StreamVLN：SlowFast 混合上下文与滑窗 KV 缓存流式推理 \{#streamvln}

- **论文与出处**：*StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling*（[arXiv:2507.05240](https://arxiv.org/abs/2507.05240)，**ICRA 2026**）。
- **核实作者全表**：Meng Wei、Chenyang Wan、Xiqian Yu、Tai Wang、Yuqiang Yang、Xiaohan Mao、Chenming Zhu、Wenzhe Cai、Hanqing Wang、Yilun Chen、Xihui Liu、Jiangmiao Pang（上海人工智能实验室、香港大学、浙江大学、上海交通大学）。
- **官方仓库**：[`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN)（根目录 `LICENSE`：**`CC BY-NC-SA 4.0`**；配套门控轨迹数据集 `cywan/StreamVLN-Trajectory-Data` 亦标注 **`CC BY-NC-SA 4.0`**，基于 Habitat / Matterport3D 收集，覆盖 R2R、RxR、EnvDrop、ScaleVLN 等指令来源）。

**为何单纯追加视频帧会引发 KV 缓存爆炸**？下面用教学概念式刻画一个朴素追加式 Video-LLM 导航智能体在回合步数 $t$ 下的上下文长度 $L_{\text{naive}}(t)$ 与 KV 缓存字节开销 $M_{\text{KV}}^{\text{naive}}(t)$：

$$
\begin{equation}\label{eq:vln-fm-naive-kv}
L_{\text{naive}}(t) = L_{\text{sys}} + L_{\text{inst}} + \sum_{\tau=1}^{t} \bigl(N_v + N_a\bigr),
\qquad
M_{\text{KV}}^{\text{naive}}(t) = 2\, n_L\, n_{\text{kv}}\, d_h\, b \cdot L_{\text{naive}}(t)
\end{equation}
$$

式 $\eqref{eq:vln-fm-naive-kv}$ 为**教学概念复杂度模型**（不对应某具体权重实测字节数），各符号含义如下：

| 符号 | 含义 / 单位 | 工程意义 |
| :--- | :--- | :--- |
| $L_{\text{sys}},\, L_{\text{inst}}$ | 系统提示词与自然语言导航指令 Token 数（`tokens`） | 回合内基本恒定，适合前置固化并复用 KV |
| $N_v,\, N_a$ | 单步新增视觉帧 Token 数与对应动作/对话 Token 数（`tokens`） | 未压缩时 $N_v$ 往往远大于 $N_a$，是膨胀主因 |
| $t$ | 当前回合已走过的决策步数（正整数） | 长程跨房间探索时 $t$ 可达数百至上千拍 |
| $n_L,\, n_{\text{kv}},\, d_h$ | Transformer 层数、KV 注意力头数（GQA 下可小于 Q 头数）与单头维度 | 决定每新增 1 个 Token 所消耗的固定 KV 状态体积 |
| $b$ | 单个缓存元素字节数（如 FP16/BF16 为 `2 bytes`） | 量化可按常数因子缩小体积，但**无法消除随 $t$ 的线性增长** |
| $2$ | 分别存储 Key 与 Value 两个张量 | 在自回归解码下，若不复用 KV 每次重算 Prefill 复杂度更达 $\mathcal{O}(L^2)$ |

式 $\eqref{eq:vln-fm-naive-kv}$ 清晰揭示了痛点：即使启用了基础 KV 缓存复用，长程导航中每一步的缓存占用仍按 $\mathcal{O}(t)$ 无界上涨，最终撑爆显存带宽并拖垮单步解码延迟。

**StreamVLN 的核心解药——SlowFast 混合上下文 + 免训练体素 3D 剪枝**：基于 **LLaVA-Video** 骨干将连续视觉、语言与动作建模为交错的多轮流式对话，并引入两条协同通路：

1. **Fast-streaming 对话上下文**：仅对最近固定窗口 $W$ 轮的观测—动作对话维护滑动窗口并**复用 KV 缓存**，保证当下决策能够低开销、流式地响应局部环境变化。
2. **Slow-updating 记忆上下文**：在滑窗退出或对话轮次间隔处，以较慢节奏将历史视觉帧压缩汇入长期记忆上下文；空间冗余消除采用**免训练的体素级 3D 感知 Token 剪枝**（Voxel-based Spatial Pruning）——利用深度信息将图像 Patch 反投影至统一三维空间体素网格，对落入同一体素的重复观测 Token 执行去重裁剪、优先保留最新或更具信息量的视角。相比平均池化，它更少破坏 Video-LLM 原有表征分布；相比逐对特征相似度矩阵，它具备明确的几何空间语义。

抽象为概念性**有界上下文预算式**：

$$
\begin{equation}\label{eq:vln-fm-bounded-context}
L_{\text{bound}}(t) = L_{\text{sys}} + L_{\text{inst}} + L_{\text{slow}}(t) + W \cdot \bigl(N_v + N_a\bigr),
\qquad
L_{\text{slow}}(t) \le B_{\text{mem}}
\end{equation}
$$

式 $\eqref{eq:vln-fm-bounded-context}$ 同样为**教学概念式**：其中 $W$ 为 Fast 滑窗保留的近期对话轮数，$L_{\text{slow}}(t)$ 为经 3D 体素剪枝（或如 Uni-NaVid 式特征合并）后的慢记忆 Token 数，受硬预算上限 $B_{\text{mem}}$ 约束。只要 $B_{\text{mem}}$ 与 $W$ 固定，推理显存与单步注意力的最坏上界即从无界 $\mathcal{O}(t)$ 收敛为**有界常数 $\mathcal{O}(B_{\text{mem}} + W N_v)$**（注：实际工程中仍需留意滑窗滑动带来的 KV 位置编码重排与 Eviction 边界开销，详见 §5）。

**工程权衡提醒**：引入基于深度的 3D 体素反投影显著提升了长走廊与重访区域的去重保真度，但代价是**重新引入了对深度输入与相机标定/相对位姿的依赖**——传感器选型上不再像 Uni-NaVid 那样“纯单目 RGB 极简”，而是介于纯 RGB 与重型 SLAM 建图之间。

### 3.4 InternVLA-N1 / DualVLN：双系统慢规划与快扩散执行基座 \{#internvla-n1-dualvln}

- **论文与出处**：*Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation*（[arXiv:2512.08186](https://arxiv.org/abs/2512.08186)，**ICLR 2026 Poster**）。
- **核实作者全表**：Meng Wei、Chenyang Wan、Jiaqi Peng、Xiqian Yu、Yuqiang Yang、Delin Feng、Wenzhe Cai、Chenming Zhu、Tai Wang、Jiangmiao Pang、Xihui Liu（上海人工智能实验室、香港大学、浙江大学、清华大学）。
- **官方仓库与生态**：[`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav)（平台代码许可：**`MIT`**；集成 Habitat 与 Isaac Sim 仿真评测及 `InternVLA-N1` 模型族，含 `InternVLA-N1-DualVLN`；其配套 `InternData-N1` 数据集与 `InternVLA-N1` Hugging Face 模型权重均标注 **`CC BY-NC-SA 4.0`**，**非商业用途**）。

**核心洞察——打破“单模型直出离散动作”的天花板**：无论 token 压缩做得多好，只要让一个数十亿参数的单一自回归 VLM 在每拍都同步输出离散低层动作（前进/左转/右转），都会面临三个先天短板：动作轨迹生硬碎片化、难以平滑躲避突然横穿的动态行人、端到端微调容易破坏预训练 VLM 的开放世界语义泛化。

**DualVLN / InternVLA-N1** 采用显式的**双系统异步认知解耦**：

1. **System 2**（慢速全局语义规划，“Ground Slow”）：由预训练 VLM（开源 `InternVLA-N1` 族基于 Qwen2.5-VL 谱系）在低频异步环上执行图文接地与长程指令理解，向底层同时输出两类互补接口：
   - **显式像素目标**（Pixel Goals）：在当前图像平面上标注的中期航点二维像素坐标，具备极高**人类可读性与调试可审计性**（可直接叠加在相机画面上核验大模型到底“想去哪”）；
   - **隐式潜特征目标**（Latent Features）：通过可学习查询提取的紧凑语义—空间表征，补充二维像素点难以表达的走廊走向、避让语义与任务阶段信息。
2. **System 1**（快速局部轨迹执行，“Move Fast”）：由轻量化多模态条件 **Diffusion Transformer**（DiT）策略在高频环上运行，同时融合最新 RGB 观测、显式像素目标与隐式潜特征，生成**平滑、连续的局部航行轨迹**并实时响应近场动态障碍。

**与站内三频异步体系的天然呼应**：DualVLN 的双系统分工与站内 [端侧三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) 及 [VLA 第 22 章：自适应动作分块与异步实时纠偏](/docs/foundations/vla/adaptive-action-chunking-and-correction) 高度同构。工程部署时仍必须显式量化 **System 2 陈旧目标保持窗口**——用教学概念式表述：

$$
\begin{equation}\label{eq:vln-fm-dual-rate}
\tau_{\text{hold}}^{\max} = T_{\text{s2}} + \delta_{\text{s2}},
\qquad
\Delta s_{\text{blind}} \approx v_{\max} \cdot \tau_{\text{hold}}^{\max}
\end{equation}
$$

式 $\eqref{eq:vln-fm-dual-rate}$ 为**教学概念时序边界式**：其中 $T_{\text{s2}}$ 为 System 2 规划触发周期（`s`），$\delta_{\text{s2}}$ 为 System 2 最坏单次推理与传输耗时（`s`），$v_{\max}$ 为底盘最大允许线速度（`m/s`）。即使 System 1 刷新率很高，在两次 System 2 更新之间它所追随的像素目标仍可能陈旧达 $\tau_{\text{hold}}^{\max}$，期间盲区前进位移量级达 $\Delta s_{\text{blind}}$——这正是为何在密集行人或快速拐角场景下，仍必须在 System 1 下游挂载独立的局部几何安全门禁或 CBF-QP 滤波（见 §5）。

**训练与生态优势**：解耦训练使 System 2 尽可能保留通用 VLM 的强开放语义泛化能力，而 System 1 则可复用 `InternNav` 统一管线跨越轮式、四足与人形多本体迁移；**工程局限**在于双系统联调需处理异步坐标系转换（当底盘在 System 2 推理期间已经移动或旋转，旧图像平面上的像素目标必须做位姿/视场补偿或重投影，否则会出现目标漂移甚至拉向墙体）。

## 4. 三代导航范式的多维工程权衡矩阵 \{#engineering-tradeoff-matrix}

下表严格从**定性架构特性与复杂度量级**出发，横向对比三代具身导航范式（不含跨协议排行榜定量分数，避免将 Matterport3D 离散图、Habitat 连续环境与真机不同本体指标混为一谈）：

| 工程维度 | 第一代：经典 SLAM + Nav2 | 第二代：3D 语义场景图 / 语义前沿探索 | 第三代：VLN 基础模型（NaVILA / Uni-NaVid / StreamVLN / DualVLN） |
| :--- | :--- | :--- | :--- |
| **延迟结构与控制节拍** | 规划器低频（如 BT 周期重规划）、局部控制器（RPP / DWB / MPPI）确定性高频；CPU 预算可控、尾延迟尖峰小 | 在线建图/VLM 价值打分处于慢速异步环，局部跟踪仍复用 Nav2 或扩散策略；首帧语义推理易成瓶颈 | 单系统流式（Uni-NaVid / StreamVLN）受 LLM 解码耗时约束；双系统/分层（NaVILA / DualVLN）将慢语义与快运动解耦以稳住控制节拍 |
| **内存与上下文复杂度** | 静态栅格与局部滚动窗口规模固定（$\mathcal{O}(A/r^2)$，$A$ 为面积，$r$ 为分辨率），无上下文膨胀 | 稠密语义特征地图随空间体积增长；物体中心场景图更紧凑但仍随物体数线性扩展 | 朴素 Video-LLM 呈 $\mathcal{O}(t)$ 无界膨胀（式 $\eqref{eq:vln-fm-naive-kv}$）；Token 合并/SlowFast 体素剪枝可压至有界 $\mathcal{O}(B_{\text{mem}} + W N_v)$（式 $\eqref{eq:vln-fm-bounded-context}$），但常需较高推理显存 |
| **可解释性与故障可审计性** | **极高**：`tf2` 树、占据栅格、膨胀梯度、代价 Critic 与行为树日志全链路可视化回放 | **较高**：可检查场景图物体节点、前沿价值热力图与拓扑 Dijkstra 路径 | **中等偏低**：纯端到端隐状态难审计；NaVILA 的中层语言指令与 DualVLN 的显式图像像素目标显著改善可观测性，但仍难给出形式化完备证明 |
| **传感器与地图依赖** | 强依赖预先建图（`.pgm/.yaml` 或 `.posegraph/.data`）、LiDAR/RGB-D、里程计与严格外参标定 | 离线场景图需预建；在线前沿（如 VLFM）免预建全图，但仍强依赖可靠深度与里程计投影 | **Uni-NaVid**：纯单目 RGB、无图无深度；**NaVILA**：单目视频 + 底层本体状态、免全局图；**StreamVLN**：视频 + 深度/空间信息用于 3D 体素剪枝；**DualVLN**：RGB 流 + 异步跨帧位姿对齐更佳 |
| **开放语义与跨任务泛化** | 弱：仅接受几何目标点 `(x, y, yaw)`，不理解自然语言地标与关系 | 强：借助 VLM/开放词表检测器理解物体查询与多房间层级关系 | **极强**：原生支持细粒度自由指令、跨房间常识推理与多任务统一（如 Uni-NaVid 融合 VLN / ObjectNav / EQA / 人体跟随） |
| **确定性安全回退边界** | 原生集成 `Collision Monitor`、`Velocity Smoother`、可验证足迹膨胀与严格进出条件 | 前沿打分前可硬过滤不可达/高危点，下游复用 Nav2 安全链与独立成环守卫 | **本身不具备安全保证**：必须外包确定性安全外壳（帧龄门禁、局部反射/CBF-QP、防死循环守卫与独立急停/STO） |
| **典型落地首选场景** | 固定园区/仓库/实验室高频重复巡检、对认证与零意外停机要求极严的产线 | 需长期复用的大型多楼层建筑、或有深度相机且不想重训大模型的未知室内搜索 | 缺乏离线地图、环境布置频繁改变、需直接理解自然语言或统一多任务交互的前沿研究与原型验证 |

## 5. 长程失效模式与确定性安全回退 \{#long-horizon-failures-and-fallbacks}

无论选用哪一代 VLN 基础模型，一旦任务时长从几十秒拉长到数十分钟、从空旷仿真走廊迁移到拥挤办公区，都会集中触发六类高频工程失效。**基础模型负责提出“语义上合理的目标或轨迹建议”，安全底线必须由独立于大模型权重的确定性外壳接管**：

```mermaid
flowchart TB
    OBS["传感器原始帧 + 位姿<br/>严格保留采集时间戳 t_stamp"] --> GATE["1. fail-closed 准入门禁<br/>帧龄 / 未来时间戳 / 定位残差校验"]
    GATE -->|"有效且新鲜"| VLN["VLN 基础模型<br/>NaVILA / Uni-NaVid / StreamVLN / DualVLN<br/>（含 SlowFast / Token 合并 / 双系统）"]
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| ESTOP["免节流软件急停旁路<br/>safe_stop / estop（绕过去重、节流与版本锁）"]
    VLN -->|"候选中层指令 / 像素目标 / 轨迹"| GUARD["2. 防死循环与语义复核守卫<br/>AntiLoopVerifier · 预算上限 · 双帧近距核验"]
    GUARD -->|"周期成环 / 预算耗尽 / 无已验证绕行"| HONEST["诚实停机：claimed_done = false<br/>上报 NO_VALIDATED_BYPASS / CYCLE_GUARD_STOP"]
    GUARD -->|"通过"| REFLEX["3. 高频局部反射 / CBF-QP 安全滤波<br/>近障抢占绕行 · 速度/加速度/碰撞不等式硬投影"]
    REFLEX -->|"QP 无解 / NaN / 近距撞击风险"| ESTOP
    REFLEX -->|"安全速度 / 步态指令"| HW["底层运控（Nav2 / CPG / RL WBC）"]
    ESTOP -.->|"最高优先级直达"| HW
    STO["4. 独立硬件急停 / 安全转矩关断 STO / SS1<br/>（脱离通用 OS 与软件栈）"] -.->|"硬切断"| HW
```

| 失效模式 | 模型 / 系统根因 | 可观测诊断信号 | 确定性安全回退策略与边界 | 站内联动参考 |
| :--- | :--- | :--- | :--- | :--- |
| **Token / KV 缓存爆炸与解码拖慢** | 长回合无界追加视频帧（式 $\eqref{eq:vln-fm-naive-kv}$），或体素剪枝/合并阈值失效导致 $L_{\text{slow}}(t)$ 失控 | 显存水位单调逼近阈值、单步解码耗时阶梯式拉长、出现 OOM 或推理超时 | 强制实施硬预算上限 $B_{\text{mem}}$（式 $\eqref{eq:vln-fm-bounded-context}$）；超阈值时执行安全降速/停步再触发记忆摘要重构，严禁放任解码卡死在运动途中 | [VLA 第 21 章：3D 与长程记忆](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [端侧三频异步架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) |
| **语义漂移与历史锚点错位** | 长期 Token 合并或滑窗淘汰丢弃关键转角/房间门牌线索；相似走廊诱发视觉混淆 | 重复造访同一房间、对同色干扰物反复触发高置信度前往、导航误差振荡不收敛 | 为起止锚点与已核验房间切换点建立外部轻量拓扑备忘（不被滑窗淘汰）；叠加 `AntiLoopVerifier` 周期检测、隔离诱饵候选而不断开通行边，并要求到达前近距双帧复核 | [VLN 拓扑规划沙盒（含交互台）](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [VLN 实战 §5](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes) |
| **动态行人避让失稳与双系统失步** | 单系统慢推理错过行人突入窗口；双系统陈旧目标保持 $\tau_{\text{hold}}^{\max}$（式 $\eqref{eq:vln-fm-dual-rate}$）期间底盘已大幅位移导致像素目标失配 | 轨迹逼近安全距离仍未减速、频繁左右切档抖动、重投影目标瞬时跳至墙体或行人身上 | 将基础模型输出视为**名义参考**，下游强制串联局部避障反射或速度级/操作空间 **CBF-QP 安全滤波**（不可行时 `fail-closed` 制动）；异步像素目标必须结合期间位姿变化做补偿，失配超限立即丢弃旧目标并回退停等 | [RUA 第 8 章：安全对齐与 CBF](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [CBF-QP 安全滤波沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox) |
| **停靠失灵**（早停 / 过冲 / 漏停） | 连续轨迹中“移动帧”远多于“停止帧”；制动滑行与传感延迟叠加导致掠过目标；双系统在接近期过早切换目标 | **$\text{OSR} \gg \text{SR}$**、末端停在容差外围反复微调晃动、误报到达 | 独立 Verifier 校验实际距离与双帧稳定性（绝不盲信策略自报 `STOP`）；近目标区启用速度斜坡限幅；不可达或超预算时诚实上报 `claimed_done = false`，严禁虚报完成 | [VLN 实战 §2 指标口径](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics) · [Quaddle 第 8 章](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) |
| **帧龄过期、定位发散与时间错位** | 相机缓冲返回过期旧帧、接收端覆写 `t_stamp`、轮速滑移导致 `odom` 漂移或深度—RGB 未对齐 | `t_now - t_stamp` 超限、出现未来时间戳 `t_stamp > t_now`、定位残差飙升 | 严禁覆盖采集时间戳；入口启用 **fail-closed 门禁**（参见站内 Quaddle Harness 示例阈值：帧龄 `0.25 s`、定位残差 `0.045 m`——部署前须按目标平台速度与传感器实测重新标定），任一项为 `None / NaN / Inf` 或越限即立即拒收停步并上报重定位 | [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [Quaddle 第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **进程挂死与控制通道堵塞** | 规划大模型网络抖动、队列积压、串口/DDS 拥塞导致安全停止被常规动作节流延迟 | Watchdog 心跳超时、RPC 长时间挂起、控制命令时间戳停滞 | 独立进程实现**免节流软件急停旁路**（`safe_stop` / `estop` / `force=True` 绕过去重、节流与乐观锁，复位须显式 `operator_ack is True`）；高功率物理本体必须配备脱离 OS 与大模型软件栈的**双通道硬件急停与 STO / SS1 回路** | [RUA 第 2 章 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [硬件第 2 章：物理安全与故障树](/docs/foundations/hardware/physical-safety-and-fault-trees) |

> **工程底线提醒**：任何运行在通用 GPU / CPU 上的大模型、流式 KV 调度器、防死循环守卫与 CBF-QP 软件滤波，**均不可替代**符合 ISO 10218-1/2:2025 等规范的认证安全 PLC、硬接线急停、安全转矩关断（STO / SS1）与机械限位保护。

## 6. 核实来源与验证边界声明 \{#verification-boundary}

**一手核实来源清单**：

1. **NaVILA**：An-Chieh Cheng, Yandong Ji, Zhaojing Yang, Zaitian Gongye, Xueyan Zou, Jan Kautz, Erdem Bıyık, Hongxu Yin, Sifei Liu, Xiaolong Wang. *NaVILA: Legged Robot Vision-Language-Action Model for Navigation*. **RSS 2025**, [arXiv:2412.04453](https://arxiv.org/abs/2412.04453). 官方代码仓库：[`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA)（`Apache-2.0`）。
2. **Uni-NaVid**：Jiazhao Zhang, Kunyu Wang, Shaoan Wang, Minghan Li, Haoran Liu, Songlin Wei, Zhongyuan Wang, Zhizheng Zhang, He Wang. *Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks*. **RSS 2025**, [arXiv:2412.06224](https://arxiv.org/abs/2412.06224). 官方代码仓库：[`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid)（`MIT`；权重带 `llama2` 谱系约束）。
3. **StreamVLN**：Meng Wei, Chenyang Wan, Xiqian Yu, Tai Wang, Yuqiang Yang, Xiaohan Mao, Chenming Zhu, Wenzhe Cai, Hanqing Wang, Yilun Chen, Xihui Liu, Jiangmiao Pang. *StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling*. **ICRA 2026**, [arXiv:2507.05240](https://arxiv.org/abs/2507.05240). 官方代码仓库：[`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN)（`CC BY-NC-SA 4.0`；门控轨迹集 `cywan/StreamVLN-Trajectory-Data` 同为 `CC BY-NC-SA 4.0`）。
4. **InternVLA-N1 / DualVLN**：Meng Wei, Chenyang Wan, Jiaqi Peng, Xiqian Yu, Yuqiang Yang, Delin Feng, Wenzhe Cai, Chenming Zhu, Tai Wang, Jiangmiao Pang, Xihui Liu. *Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation*. **ICLR 2026 Poster**, [arXiv:2512.08186](https://arxiv.org/abs/2512.08186). 官方平台仓库：[`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav)（平台代码 `MIT`；`InternVLA-N1` 模型权重与 `InternData-N1` 数据集 `CC BY-NC-SA 4.0`）。

**验证边界**：

- 本页面为**前沿架构综述、工程权衡分析与安全回退设计指南**，**未在当前环境中下载上述四套模型权重、亦未运行 Habitat / Matterport3D / Isaac Lab 仿真评测或真机部署实验**。
- 文中引用的所有站内具体门禁数值（如 Quaddle Harness 的 `0.25 s` 帧龄与 `0.045 m` 定位残差）均严格溯源至既有实测章节（`docs/practices/quadruped/quaddle-mujoco/`），并非四篇外部论文的官方默认参数。
- 面向真机上线前，团队须自行完成：独立法务许可审查（区分代码 / 权重 / 上游数据集）、目标场地与本体的延迟/制动距离实测、传感器外参标定与时钟同步核验，以及硬件急停/STO 回路联调。

## 7. 站内关联阅读 \{#related-reading}

- **移动操作与导航主线**：
  - [移动操作方向总览](/docs/practices/mobile-manipulation/placeholder)
  - [建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [视觉语言导航（VLN）实战主章](/docs/practices/mobile-manipulation/vision-language-nav/placeholder)（[§3.2 VLM / VLA 范式横评](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#vlm-vla-paradigms) · [§5 失效模式矩阵](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes)）
  - [语义拓扑图 VLN 规划与防死循环探索沙盒（纯 CPU · 含 `VlnTopoPlayground` 交互台）](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground)
  - [传感器时间同步与外参投影校验沙盒（纯 CPU · 14 项单测）](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)
  - [移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- **分层 VLA、异步部署与安全护栏底座**：
  - [Petoi Quaddle 第 6 章：VLA 分层架构与数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [第 8 章：端到端天花板与任务分解](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) · [第 9 章：具身 Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [第 10 章：故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - [人形 WBC 基座前沿（HOVER / ExBody2 / ASAP / GEAR-SONIC）](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)
  - [VLA 第 13 章：端侧三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [第 21 章：3D 空间表征与长程记忆 VLA](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [第 22 章：自适应动作分块与异步纠偏](/docs/foundations/vla/adaptive-action-chunking-and-correction)
  - [RUA 第 2 章：运行时安全与急停](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [第 8 章：安全对齐与 CBF 护栏](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [CBF-QP 安全滤波沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox) · [硬件第 2 章：物理安全工程与故障树](/docs/foundations/hardware/physical-safety-and-fault-trees)
