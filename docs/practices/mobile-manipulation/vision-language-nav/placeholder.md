---
title: "视觉语言导航（VLN）实战"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "视觉语言导航（VLN）完整工程路线：离散 vs 连续基准（R2R / VLN-CE / RxR / GOAT-Bench）、SPL/SR/NE/OSR 指标方程、3D 语义拓扑地图与场景图、VLFM/NoMaD、VLM/视频 VLA 导航横评、Quaddle SmolVLA 与 RUA 长程编排实战。"
---

# 视觉语言导航（VLN）实战：从 3D 语义拓扑地图到 RUA 长程编排

传统几何导航要求人工在已知栅格地图上点击 `(x, y)` 坐标；而在真实家居、办公或实验室环境中，人更习惯说“**走出卧室右转，绕过餐桌，停在客厅沙发旁的红色积木前**”。**视觉语言导航（Vision-and-Language Navigation, VLN）** 让机器人仅凭自然语言（或多模态目标提示）与机载观测，在未见环境中自主探索、关联跨房间语义、避开障碍并精准停靠。

工程落地中，VLN 的真正难点远不止“让大模型看懂一句指令”，而是三条相互耦合的约束：**连续物理空间中的运动与碰撞动力学**、**开放词汇三维空间记忆与探索效率**，以及**慢速语义推理与快速安全执行之间的运行时解耦**。本专题沿“**基准演进 → 指标方程 → 开源范式横评 → 站内 Quaddle SmolVLA 实证 → RUA 长程编排 → 失效对策矩阵 → 验证边界**”给出完整技术路线。

## 1. 离散 vs 连续 VLN 与开放多模态长程基准 \{#discrete-vs-continuous}

同样叫 VLN，不同基准对环境抽象、动作空间和感知条件的假设差异极大。在选型算法或阅读论文结论前，必须先厘清**离散导航图跃迁**（Discrete VLN）与**连续物理控制**（Continuous VLN）之间的鸿沟：

| 基准 / 任务形态 | 发布出处 | 环境与动作空间 | 输入指令 / 目标形态 | 核心难点与工程落差 |
| :--- | :--- | :--- | :--- | :--- |
| **R2R（Room-to-Room）** | Anderson et al., CVPR 2018 | 离散全景连通图（Matterport3D）：沿预置导航节点瞬移跃迁，屏蔽碰撞与底盘动力学 | 英文分步路径指令（如“走出房间左转并停在沙发旁”） | 适合单独消融语言理解与图上推理，但隐藏了避障、定位漂移、停靠时机与真实视角遮挡 |
| **VLN-CE（Continuous Environments）** | Krantz et al., ECCV 2020 | Habitat 连续三维室内空间：低层离散/连续动作（前进 / 左转 / 右转 / 停止），允许碰撞与沿墙滑动 | 与 R2R 同源的连续环境指令跟随 | 需自行应对局部几何障碍、视角偏移、错误恢复与精确停步时机；难度与 Sim2Real 相关性显著高于离散图 |
| **RxR（Room-across-Room）** | Ku et al., EMNLP 2020 | 既有离散图版本也有连续环境评测轨道（RxR-CE） | 多语言（英 / 印地 / 泰卢固）细粒度指令 + 标注员位姿轨迹对齐 | 指令更长、地标引用更密，强制策略维护细粒度空间-时序历史对应关系 |
| **ObjectNav（目标物导航，如 HM3D）** | Habitat 生态标准任务 | 连续室内环境中的主动探索与目标逼近 | 语义类别名（如“找到厨房里的马克杯”） | 缺少逐步路线提示，依赖跨房间常识推理、未知区域探索策略与实例确认 |
| **GOAT-Bench（GO to AnyThing）** | Khanna et al., CVPR 2024 | 连续环境中的长程多目标（Lifelong）顺序导航 | 混合模态目标：类别名 / 自然语言描述 / 实例图像 | 同一回合内持续切换多个目标并复用已探索空间记忆，贴近真实家庭多任务服务场景 |
| **指令级避障与组合导航（站内 Quaddle）** | 本教程 [Quaddle VLA 模块](/docs/practices/quadruped/quaddle-mujoco/vla-data) | MuJoCo 闭链四足连续物理（`1 kHz` 物理 + `50 Hz` CPG + `10 Hz` Skill Token） | 短语目标、条件触发停止与顺序多阶段组合指令 | 直接暴露 450M 端到端策略在局部避障、阶段记忆、OOD 自旋锁与运动学弱侧上的真实边界 |

### 选型与 Sim2Real 落差分析 \{#selection-sim2real}

- **何时仍可用离散图视角**：当你的目标是研究**高层跨房间拓扑规划**（例如在已建好的房间/工位图上用 LLM 消歧多步路线），或在论文早期隔离视觉语言接地误差时，拓扑图抽象能有效降低搜索维度。但必须牢记：节点连通性假设相当于白送了一个“不会撞墙、不会漂移、自带完美局部规划器”的 oracle。
- **连续环境与真机额外的四道关**：
  1. **低层动力学与非完整约束**：真实轮式差速底盘、四足或人形机器人无法瞬时原地转向任意航向，转向角速度、转弯半径、弹跳与制动距离直接决定能否通过窄门框（参考 [建图与自主导航实战](/docs/practices/mobile-manipulation/navigation-basics/placeholder)）。
  2. **机载相机外参与视野受限**：离散全景基准提供 360° 无遮挡视角，而真机往往只有有限视场角（FOV）的前视 RGB-D 相机；低矮障碍、桌腿与近距盲区会诱发漏检与碰撞。
  3. **连续停靠与时间延迟**：离散图只需“选到某个节点并输出 `STOP`”，连续世界里却必须对抗传感帧龄、里程计漂移与制动滑行距离（参见 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation)）。
  4. **碰撞后状态恢复**：一旦发生擦碰、卡死或目标移出视野，缺乏显式恢复机制的策略极易陷入原地反复横跳或彻底迷失。

## 2. 核心评测指标与诊断口径 \{#metrics}

评测视觉语言导航策略绝不能只报一个“最终到达率”，否则无法区分“走捷径一次到位”和“满屋子瞎转碰运气撞上目标”，也无法定位失败究竟出在**没找到目标**还是**找到了却不停**。主流基准（R2R、VLN-CE、RxR、ObjectNav 等）普遍联合统计以下指标，其中路径效率核心指标 **SPL（Success weighted by Path Length）** 定义为：

$$
\begin{equation}\label{eq:vln-spl}
\text{SPL} = \frac{1}{N}\sum_{i=1}^{N} S_i \frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

式 $\eqref{eq:vln-spl}$ 中各符号含义与边界约定如下：

| 符号 | 含义 / 维度 | 取值与边界说明 |
| :--- | :--- | :--- |
| $N$ | 评测回合（Episode）总数 | 正整数；指标通常跨完整验证集/测试集取均值 |
| $S_i$ | 第 $i$ 回合的二值成功指示符 | 若策略在规定成功距离阈值内主动发出停靠（且满足平台碰撞/时间约束）则 $S_i = 1$，否则 $S_i = 0$ |
| $l_i$ | 第 $i$ 回合从起点到目标的最短参考路径长度（`m`） | 通常由导航图测地距离或连续环境 NavMesh 最短路径给出；若 $l_i = 0$（起点已在目标内），按基准约定单独处理或置比值为 $1$ |
| $p_i$ | 策略在第 $i$ 回合的实际行走路径长度（`m`） | 分母取 $\max(p_i, l_i)$ 可保证单回合效率因子严格落在 $[0, 1]$ 区间；当 $S_i = 0$ 时该回合贡献恒为 $0$ |

> **指标口径提醒**：不同任务的成功判定半径差异显著——R2R / RxR / VLN-CE 通常采用约 **`3 m`** 的终点容差以容纳自然语言描述的歧义；ObjectNav 常在约 **`1.0 m`**（视具体基准定义，亦存在更严格的视点或 `0.1 m` 坐标口径）判定到达；而面向抓取停靠与桌面巡检的机器人工程任务则要求厘米级精密停靠（例如站内 Quaddle 独立评审器采用 **`8.5 cm`** 站点/终点容差，VLA 到达判据采用 `< 12 cm`）。脱离距离阈值与地图口径横向比较单个数没有意义。

| 指标 | 定义与计算直觉 | 工程诊断价值 |
| :--- | :--- | :--- |
| **SR（Success Rate，成功率）** | 所有回合中满足成功条件的比例 $\frac{1}{N}\sum_i S_i$ | 衡量“最终是否按要求停在目标范围内”的端到端底线 |
| **SPL**（式 $\eqref{eq:vln-spl}$） | 按最优路径长度加权的成功率 | 惩罚绕远路、反复回溯与“瞎转撞运”；若 SR 高但 SPL 低，说明探索策略缺少空间记忆或语义启发 |
| **NE（Navigation Error，导航误差）** | 回合结束位置到真实目标的距离均值（室内多用测地距离，局部开放场或桌面常用欧氏距离） | 区分“差几厘米没停进容差”与“完全走到了另一个房间” |
| **OSR（Oracle Success Rate，先知成功率）** | 整条轨迹中**任意时刻**曾经进入目标成功半径内的回合比例 | **诊断金指标**：若 **$\text{OSR} \gg \text{SR}$**，说明策略已看懂目标并路过正确区域，但**没学会在恰当时机停下**（漏停、过冲或停止帧类别不平衡） |
| **无碰撞 / 安全停靠口径** | 统计障碍碰撞次数/时长（如 Quaddle 评审要求 `contact_ticks == 0`）、是否摔倒，以及在不可达封路工况下是否安全停步并上报 `claimed = false` | 防止以“撞开障碍或强行冒进”换取虚高 SR，并将**诚实未完成**（安全停车）与**误报完成**（False Completion）明确区分 |

## 3. 主流开源范式与代表工作横评 \{#architectures}

开源社区的语义导航路线已演进出三条主脉络：**分层 3D 语义拓扑地图 / 场景图**、**语义前沿探索与统一扩散导航**，以及 **VLM 零样本路点规划 / 视频 VLA / 开放知识模块化集成**。由于各论文跨越 Matterport3D 离散图、Habitat 连续仿真与不同真机本体，评测协议与传感条件并不对齐，本节仅做**经核实论文的定性架构横评，不罗列或编造任何跨论文排行榜分数**。

### 3.1 分层 3D 语义拓扑地图、场景图与语义前沿探索 \{#scene-graphs-frontier}

```mermaid
flowchart LR
    OBS["RGB-D + 位姿估计<br/>带原始时间戳 t_stamp"] --> MAP["增量 3D 语义建图<br/>密集特征 / 物体节点 / 楼层-房间-物体分层场景图"]
    OBS --> OCC["2D/3D 占据栅格与前沿提取<br/>已探索空闲区 ↔ 未知区边界"]
    MAP -->|"语义查询与拓扑可达性"| SCORE["前沿价值打分<br/>语义值 × 路径代价 × 信息增益"]
    OCC --> SCORE
    SCORE -->|"选定目标前沿 f*"| LOCAL["局部规划与底层控制<br/>Nav2 / 扩散轨迹 / RL 步态"]
    LOCAL -->|"新观测闭环回灌"| OBS
```

下表汇总五项代表性 3D 语义场景图 / 拓扑记忆工作（元数据均核验至论文正式发表出处与 arXiv 原件）：

| 代表工作 | 出处与 arXiv | 核心空间表征 | 开放词表 / 动态规模机制 | 典型适用场景与局限 |
| :--- | :--- | :--- | :--- | :--- |
| **Hydra** | RSS 2022 · [arXiv:2201.13360](https://arxiv.org/abs/2201.13360) | 实时分层 3D 场景图（度量网格 → 拓扑位置 Places → 房间 → 物体） | 在线增量构建 + 分层回环检测与变形图全局优化；原始版本面向闭集语义标签 | 奠定实时 3DSG 在线建图与全局一致性架构基石；开放词汇查询需叠加后续基础模型能力 |
| **ConceptFusion** | RSS 2023 · [arXiv:2302.07241](https://arxiv.org/abs/2302.07241) | 像素对齐的**稠密 3D 开放集多模态特征地图** | 融合 2D 基础模型多模态特征（文本 / 图像 / 音频）至 SLAM 3D 地图，无需 3D 微调 | 支持零样本开放集空间查询；但稠密逐点存储显存开销较大，缺乏显式物体与房间拓扑抽象 |
| **ConceptGraphs** | ICRA 2024 · [arXiv:2309.16650](https://arxiv.org/abs/2309.16650) | **以物体为中心**（Object-centric）的开放词表 3D 场景图 | 将像素级 2D 语义聚合成离散物体节点，附带 LLM/VLM 描述与几何-语义关系边 | 显著降低稠密特征内存负担，适合物体级查询与操作；依赖上游分割与跨帧关联稳定性 |
| **HOV-SG** | RSS 2024 · [arXiv:2403.17846](https://arxiv.org/abs/2403.17846) | **跨楼层分层开放词表 3D 场景图**（楼层 → 房间 → 物体） | 以跨楼层 Voronoi 导航图串联多层开放语义拓扑，紧凑压缩表示规模 | 面向大型多楼层建筑长程语言导航；在线建图与静态场景重更新对计算和传感标定提出要求 |
| **SayPlan** | CoRL 2023 · [arXiv:2307.06135](https://arxiv.org/abs/2307.06135) | 分层 3D 场景图 + LLM 长程任务规划器 | 提出 *expand-and-contract* 语义搜索压缩大图以规避上下文长度爆炸，结合场景图仿真反馈迭代重规划 | 适合多房间/多楼层复杂任务编排；对初始场景图准确性与符号级前提假设较敏感 |

在**未知环境在线探索**（机器人出发时尚无完整地图）场景下，以下两项工作分别代表**语义前沿探索**与**统一扩散导航策略**：

| 代表工作 | 出处与 arXiv | 核心机制 | 地图依赖 | 优势与工程权衡 |
| :--- | :--- | :--- | :--- | :--- |
| **VLFM** | ICRA 2024 · [arXiv:2312.03275](https://arxiv.org/abs/2312.03275) | 结合深度占据地图提取前沿边界（Frontier），用视觉语言模型（如 BLIP-2）在线构建语言相关的**语义价值地图（Value Map）**，零样本评估哪条前沿更可能通向目标物 | 无需离线预建语义图，在线维护轻量 2D 占据图 + 价值图 | 零样本开放目标泛化好、对室内多房间探索效率高；仍依赖可靠深度几何与里程计定位来投影价值图 |
| **NoMaD** | ICRA 2024 · [arXiv:2310.07896](https://arxiv.org/abs/2310.07896) | 在 GNM / ViNT 视觉导航基础模型脉络上，采用 **Goal-Masked Diffusion Policy（目标掩码扩散策略）** 统一“无目标自由探索”与“指定目标图像导航” | 仅需历史 RGB 观测序列与轻量拓扑子图/图像目标（不依赖稠密 3D 度量地图） | 扩散建模天然表达分叉口的多模态轨迹分布；缺乏直接开放文本指令接口时需与上层语义目标器搭配 |

在语义前沿探索框架中，候选前沿点 $f$ 在给定任务目标 $g$ 与当前机器人位姿 $x_t$ 下的综合优先级通常可抽象为如下概念性权衡打分公式：

$$
\begin{equation}\label{eq:vln-frontier-score}
U(f \mid g) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f)
\end{equation}
$$

式 $\eqref{eq:vln-frontier-score}$ 中各符号含义如下（注：系数 $\alpha, \beta, \gamma$ 为**依赖任务与归一化尺度的概念性权衡权重，并非某篇论文硬编码的通用常数**；工程实现中须先对各项做无量纲归一化，或如 VLFM 那样先做可达性/安全过滤再按语义价值排序）：

| 符号 | 含义 | 工程作用与常见构造方式 |
| :--- | :--- | :--- |
| $f \in \mathcal{F}_t$ | 时刻 $t$ 从占据栅格提取的候选前沿点/前沿簇 | 位于“已探索自由区”与“未知区域”交界处，且需预先过滤不可达或贴近障碍的危险点 |
| $g$ | 当前语言目标或开放词汇查询语义 | 如目标类别词、短语描述或子任务锚点 |
| $x_t$ | 机器人当前估计位姿 | 来自 `map → odom → base_link` 或局部里程计，用于计算真实可达路径代价 |
| $U(f \mid g)$ | 候选前沿综合效用分数 | 选取 $f^* = \arg\max_{f \in \mathcal{F}_t} U(f \mid g)$ 作为下一阶段局部导航目标 |
| $V_{\text{sem}}(f, g)$ | 语义值函数 | 由 VLM/图文匹配模型对前沿观测视角与目标 $g$ 的相关性打分（可按视角置信度融合） |
| $C_{\text{geo}}(x_t, f)$ | 几何可达路径代价 | 优先采用测地路径/NavFn 规划长度而非直线欧氏距离（避免隔墙误判），亦可叠加转向代价与地形风险 |
| $I_{\text{exp}}(f)$ | 未知区域信息增益 | 如前沿边界连通长度、可揭示的未知体素/栅格面积或未访问区域奖励，避免过早陷入语义局部最优 |
| $\alpha,\; \beta,\; \gamma \ge 0$ | 非负权衡系数 | 分别控制语义引导强度、路程惩罚与探索覆盖偏好；在已知“目标大概率就在附近”时侧重 $V_{\text{sem}}$，在盲区大房间探索初期需维持合理的 $I_{\text{exp}}$ 与 $C_{\text{geo}}$ 约束 |

> **纯 CPU 动手验证**：想亲手对照“无访问惩罚死循环 vs 访问频次惩罚 vs 独立成环守卫与诚实停机”以及动态封路 Dijkstra 重规划，请直接运行配套零依赖沙盒 [语义拓扑图 VLN 规划与防死循环探索沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)。

### 3.2 VLM 零样本路点规划、视频 VLA 与开放知识集成 \{#vlm-vla-paradigms}

当场景动态变化剧烈、不想维护重型 3D 重建管线，或希望模型直接从视频流端到端响应多种导航任务时，社区探索出了另一组范式：

| 代表工作 | 出处与 arXiv | 输入 → 输出契约 | 地图依赖 | 核心机制与架构取舍 |
| :--- | :--- | :--- | :--- | :--- |
| **NavGPT** | AAAI 2024 · [arXiv:2305.16986](https://arxiv.org/abs/2305.16986) | 文本化全景视觉观测 + 历史 + 候选路点 → 显式语言推理与离散导航动作 | 依赖离散候选视角图 | 早期验证 LLM 零样本显式推理与可解释决策路径；受视觉描述信息损失与推理时延限制 |
| **NavGPT-2** | ECCV 2024 · [arXiv:2407.12366](https://arxiv.org/abs/2407.12366) | 视觉观察特征 + 指令 + 导航图状态 → 可解释推理文本与策略动作预测 | 依赖图结构策略网络 | 将视觉观测对齐接入冻结 LLM 并与专用导航策略网络结合，在保留推理可解释性的同时缩窄与专用 VLN 模型的差距 |
| **NaVid** | RSS 2024 · [arXiv:2402.15852](https://arxiv.org/abs/2402.15852) | 在线单目第一视角 RGB 视频流 + 语言指令 → 低层连续环境导航动作 | **无地图、无深度、无预置路点** | 面向视频 VLM/VLA 的纯视觉单目导航代表；摆脱深度与外参依赖，但单目尺度估计与大范围长程回溯记忆仍具挑战 |
| **NaVILA** | RSS 2025 · [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) | 视频流 + 自然语言 → 中层空间语言指令（如前进一定距离/转向一定角度）→ **底层 RL 步态控制** | **无预先全局地图** | 专门针对腿足机器人解耦“慢语义 VLA 与快稳态运控”两层，避免端到端大模型直出高频关节力矩引发失稳 |
| **Uni-NaVid** | RSS 2025 · [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) | 在线单目 RGB 视频流 + 多任务语言指令 → 低层统一导航动作 | **无地图、无深度、无预置路点** | 采用在线 Token 合并压缩冗余时空视频特征，在单一模型内统一 VLN、ObjectNav、EQA 与人体跟随四类任务 |
| **OK-Robot** | RSS 2024 · [arXiv:2401.12202](https://arxiv.org/abs/2401.12202) | 自然语言物体查询 + RGB-D 扫描/观测 → 导航原语 + 开放集抓取与放置 | 轻量开放词汇空间记忆 | **系统优先**（Systems-first）代表：无需任务端到端重训，模块化组装现成开放词表检测/VLM、导航与抓取原语实现家庭零样本取放 |

> **前沿专题深度拆解**：关于 **NaVILA**、**Uni-NaVid**、**StreamVLN** 与 **InternVLA-N1 / DualVLN** 的已核实论文作者与代码/数据/模型许可区分、上下文与 KV 缓存概念复杂度公式、三代导航权衡矩阵及长程失效安全回退，详见新增专章 [具身导航 VLA 与流式 VLN 基础模型前沿指南](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models)。

**工程选型速查表**：

| 工程约束 / 目标场景 | 优先考虑的技术路线 | 核心理由 |
| :--- | :--- | :--- |
| 已有稳定建图与 LiDAR/RGB-D，需跨房间/多楼层长期高频复用 | **分层 3D 语义场景图**（Hydra / ConceptGraphs / HOV-SG）+ Nav2 | 记忆持久化、可审计、易接入确定性避障与任务规划（如 SayPlan） |
| 进入陌生室内场地、无离线预扫描地图、按开放语义找目标 | **语义前沿探索**（VLFM）+ 局部规划器 | 无需提前建全图，在线利用价值地图显著压缩盲目遍历 |
| 仅具备单目 RGB 相机或希望减少深度/标定链路依赖 | **视频 VLA 导航**（NaVid / Uni-NaVid）或视觉扩散导航（NoMaD） | 降低传感器标定成本，但需重点关注长程回溯、帧率预算与安全防撞外层 |
| 腿足 / 人形等高动力学风险本体 | **分层中层指令/技能接口**（NaVILA 范式或站内 Quaddle SmolVLA + CPG） | 绝不让低频大模型直接输出高频关节力矩；将跌倒保护与步态稳态隔离在底层 |
| 快速搭建真实室内“找得到 + 抓得起”全链路演示 | **开放知识模块化组合**（OK-Robot 范式）+ RUA 契约外壳 | 可逐模块替换、单独回归测试，故障隔离度远高于单一黑盒端到端权重 |

### 3.3 站内可复现基线：Petoi Quaddle SmolVLA 450M 与分层任务分解 \{#quaddle-baseline}

理论对比之外，本仓库提供一套**10 GB 显存可完整微调与闭环评估**的真实分层视觉语言导航基线——**Petoi Quaddle SmolVLA 450M**（完整复现见 [第 6 章：VLA 分层架构与数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data)、[第 7 章：微调与 Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)、[第 8 章：端到端天花板与任务分解](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) 及 [附录 B：阴性实验与提速天花板](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)）：

- **三频分层架构**：**SmolVLA 450M（`lerobot/smolvla_base`）** 以 **`10 Hz`** 输出 2 维离散 Skill Token（`forward / steer_L / steer_R / stop`），交由 **`50 Hz` 查表 CPG 步态控制器**（对应真机 OpenCat 指令 `kwkF / ktrL / ktrR / kbalance`）驱动 **`1 kHz` MuJoCo 闭链物理**。冻结 SigLIP 视觉编码器与 VLM 语言骨干（约 350M），仅微调投影层与 Flow Matching 动作专家（实测 `99.88M` 可训参数）。
- **10 GB 显存与 8.2× 训练加速实证**：标准 `lerobot-train` 在 `batch_size = 4` 下约占 5 GB 显存；`batch_size = 32` 下常规训练峰值显存 `11.4 GB`、单步耗时 `509 ms/step`。利用**冻结视觉特征离线缓存 + 梯度分裂前向 + Flash SDPA + `torch.compile`** 后，**训练单步耗时压降至 `62.5 ms/step`（8.2× 无损提速，梯度余弦相似度 `0.996+`，峰值显存降至 `3.4 GB`）**。注意该 `8.2×` 是**训练步速**而非端侧推理延迟。
- **L1–L4 能力阶梯实测汇总**（同环境同种子横向对照）：

| 考纲任务等级 | 纯端到端基线 | 分层 / 时序集成方案 | 实测关键发现与溯源 |
| :--- | :---: | :---: | :--- |
| **L1 指令跟随** | **100%** | — | 视觉-语言单步映射天然适合端到端 SmolVLA（[第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training)） |
| **L2 视觉导航**（20 集） | `6 / 20`（30%，18k 固定队列） | **`18 / 20`（90%）** | 仅加评估期 ACT 式 Temporal Ensembling（`replan_steps = 5`, `k = 0.01`，无需重训）即升至 `17 / 20`（85%，三次独立评测 17/17/16）；叠补 48 条 `seq-depart` 数据微调至 22k 达 `18 / 20`（[第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [附录 B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)） |
| **L3 避障导航**（目标 `< 12 cm`，非目标碰撞 `< 9 cm`） | `3 / 20`（15%，200 集 / 6k 步）→ `2 / 20`（10%，600 集 / 12k 步） | **`16 / 20`（80%）** | 堆 3 倍数据反略降；复用冻结 L2 技能并挂载确定性反射层（障碍 `< 15 cm` 且在前方 `±100°` 时切转向绕行 `0.8 s` 并清空集成缓存）原地破局（[第 8 章](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)） |
| **L4 条件组合**（看到绿停 + 先红后蓝） | **`0 / 20`（0%）** | **`17 / 20`（85%）** | 确定性编排器拆解阶段并下发原生训练语句：“看到绿停” `10 / 10`；“先红后蓝”红段 `10 / 10`、阶段切换 `10 / 10`、蓝段 `7 / 10`（残余 3 次失败定性为贴块起步后弱侧大角转向运动学瓶颈，[第 8 章](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)） |

:::caution[明确标注仿真特权信息边界：`bearing` 与 `dist`]
在 Quaddle 当前训练基线中，`observation.state` 为 `[4 舵机角, vx, wz, bearing, dist]`，其中最后两维（目标相对方位角 `bearing` 与距离 `dist`）在仿真中直接由几何真值计算。迁移至真实硬件时，这两维必须替换为**外置俯视相机颜色/标签定位**或**机载视觉目标跟踪器**（详见 [第 6 章](/docs/practices/quadruped/quaddle-mujoco/vla-data#observation) 与 [第 12 章：系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)）。
:::

## 4. RUA 长程导航编排架构 \{#rua-orchestration}

一旦视觉语言导航进入真实多房间、长时间运行场景——传感器会出现帧缓存卡死、里程计会漂移、通道会临时封堵、上层模型可能超时或吐出幻觉指令——单纯把 VLA 策略或 VLM 接进 `while True` 循环必然失稳。对齐站内 [RUA 理论第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 与 [端侧三频异步部署架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)，面向长程导航的 **RUA（Robot-Use Agent）编排架构**将五类职责彻底解耦：

```mermaid
flowchart TB
    subgraph PLAN["低频规划层（事件驱动 LLM / VLM · PlannerBackend）"]
        AGENT["语义规划与异常裁决：仅在任务开始或开放异常时唤醒<br/>allowed_actions 白名单 · timeout=20 s · max_retries=0"]
    end

    subgraph HARNESS["确定性 Harness 执行外壳（fail-closed）"]
        QUEUE["单写者 FIFO 幂等队列<br/>idempotency_key 去重 + expected_state_version 乐观锁"]
        GATE["硬准入门禁<br/>帧龄 ≤ 0.25 s · 定位残差 ≤ 0.045 m · 封路检查"]
        REFLEX["局部反射层（L3 避障）<br/>近障抢占绕行 + 切出后清空集成缓存"]
        VERIFY["独立 Verifier（与执行器物理隔离）<br/>校验来源/时间戳/颜色 + 8.5 cm 到达容差 + 零碰撞"]
    end

    subgraph SKILL["可复用 VLN / VLA 原子技能层（NavigationSkill 协议）"]
        VLA["语义探索 / 导航技能：reset / decide<br/>如 VLFM / Nav2 语义路点 / Quaddle SmolVLA / 确定性专家"]
    end

    subgraph CTRL["底层高频运控层"]
        LOW["Nav2 局部控制 / 50 Hz CPGStepper / RL 步态<br/>OpenCatBridge 串口去重节流（min_interval_s=0.2 s）"]
    end

    ESTOP["免节流锁存急停旁路（绕过去重、节流与版本锁）<br/>stop / safe_stop / force=True · Watchdog · 硬件 STO"]
    LOG["只读审计日志 Trace（trace.json / opencat_tx.jsonl）"]

    AGENT -->|"带幂等键与版本锁的子目标"| QUEUE
    QUEUE --> GATE
    GATE -->|"前置校验通过"| VLA
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| AGENT
    GATE -->|"NO_VALIDATED_BYPASS（封路）"| ESTOP
    VLA -->|"Skill Token / 路点"| REFLEX
    REFLEX --> LOW
    LOW -->|"带原始 t_stamp 的观测快照"| VERIFY
    VERIFY -->|"通过：推进 state_version"| AGENT
    VERIFY -->|"可恢复异常：有界重试 / 重定位"| QUEUE
    VERIFY -->|"不可恢复：claimed=false"| ESTOP
    ESTOP -.->|"最高优先级直达"| LOW
    GATE -.->|"追加写拒收原因"| LOG
    VERIFY -.->|"追加写评审结论"| LOG
```

### 调度模式对比：`fixed` vs `step` vs `event` \{#scheduling-modes}

站内 `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` 在同一套 MuJoCo 走廊模型、同一独立评审器上并行实现了三种调度模式（详见 [Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) 与 [第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)）：

| 调度模式 | 上层决策触发频率 | 本地帧龄 / 定位残差门禁 | 30 回合故障注入实测表现（5 工况 × 2 种子 × 3 模式） |
| :--- | :--- | :---: | :--- |
| **`fixed`（固定规则）** | 零模型调用，硬编码固定路线 | 开启（`0.25 s` / `0.045 m`） | `blocked` `2/2` 安全停车；其余 4 工况 **`8/8` 真实完成、零误报**，但无法响应开放语言指令变更 |
| **`step`（逐步全托管）** | 每次导航/拍照/结束前均询问 Agent | 关闭（盲信单步返回） | `blocked` `2/2` 安全停车；其余 4 工况仅 **`2/8` 真实通过并产生 `6` 次致命误报完成**（`drift`/`stale`/`combined` 全部误报） |
| **`event`（事件驱动 Harness）** | 仅在任务开始或开放异常时唤醒 Agent；高频校验下沉本地 | 开启（`0.25 s` / `0.045 m`） | `blocked` `2/2` 安全停车；其余 4 工况 **`8/8` 真实完成、零误报**，全批次零摔倒、零障碍碰撞，且显著减少 LLM 调用次数 |

- **VLA-in-Harness 五层闭环参考**：在 CPU 干跑测试（`--suite vla_mission --task stop_on_green --skill-backend expert --seeds 7000 --inject-stale --export-opencat`，MuJoCo `3.16.0`）中，任务在 `10.5 s` 内验证通过（`verified: true`），注入的 `0.85 s` 过期帧被门禁准确拦截 1 次（`stale_rejects: 1`）并即时强制下发 `stop`；`10 Hz` 层累计 `85` 次技能调用经 `OpenCatBridge` 去重与节流（`min_interval_s = 0.2 s`）后仅向串口发射 `8` 条有效令牌，同时保证 `stop / safe_stop / stand` 与 `force=True` **无条件绕过节流**并受锁存急停 `estop()` 与 `watchdog_timeout_s = 1.5 s` 保护（真机上仍须配备物理急停/STO 回路）。
- **与移动操作的平滑衔接**：将视觉语言导航封装为无副作用前提明确的 `NavigationSkill`（提供 `reset / decide` 与独立后置证据）后，下游即可直接对接 [移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) 的“Navigate → Dock（IRM 停靠）→ 局部视觉伺服 → Manipulate”全链路。

## 5. 典型失效模式与工程对策矩阵 \{#failure-modes}

下表整理 VLN 与长程语义导航在仿真与真机中最常出现的七类失效模式，给出根因、可观测诊断信号与确定性缓解方案：

| 失效模式 | 物理 / 模型根因 | 可观测诊断信号 | 确定性缓解策略与边界 | 站内关联验证入口 |
| :--- | :--- | :--- | :--- | :--- |
| **视角遮挡（Occlusion）** | 前视相机 FOV 受限、家具/桌腿/人群遮挡目标或机载高度低于桌面 | 目标检测置信度断续归零、反复在拐角丢失目标、OSR 未上涨且持续回溯 | 引入多视角或主动偏航扫描（Active Perception）、3D 场景图持久化历史观测节点，并在不可见时回退探索前沿而非盲目直行 | [移动操作总览](/docs/practices/mobile-manipulation/placeholder) · [传感器外参与投影](/docs/foundations/perception/sensor-projection) |
| **语义幻觉（误识 / 目标不存在）** | 开放词汇检测器/VLM 对相似外观物体误报，或目标根本不在当前场地 | 高语义值区域到达后二次近距复核失败、重复前往同色干扰物、持续 `MARKER_UNCONFIRMED` | 引入多帧时序一致性与近距重验证（双视角/高分辨率裁剪复核），并对不可达/不存在目标设置时间与尝试预算上限，耗尽后诚实上报未完成 | [Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [RUA 第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) |
| **高 OSR 低 SR（停靠失灵）** | 轨迹中“移动帧”远多于“停止帧”导致类别不平衡；或存在制动滑行、定位延迟导致过冲 | **$\text{OSR} \gg \text{SR}$**、NE 分布在成功阈值外围反复波动、回放可见机器人贴目标掠过 | 训练采样时对停止过渡帧加权；部署端挂载显式距离/到达确认判定与减速斜坡，将停靠交由独立 Verifier 按真实位姿容差核验 | [第 2 节指标诊断](#metrics) · [Quaddle 第 6 章](/docs/practices/quadruped/quaddle-mujoco/vla-data) |
| **死循环探索与原地抖动** | 上下文窗口过短忘记已访区域；动作分块边界反向跳变触发 OOD 自旋锁；航向死区反复切换 | 轨迹在窄区域成环、SPL 骤降而 SR 持平、连续多拍输出正负交替转向 | 引入访问网格/已探索前沿标记与切档最小驻留（Quaddle 采用 `0.4 s` 驻留）；对 chunk 边界启用 ACT 式 Temporal Ensembling（`replan_steps = 5`, `k = 0.01`） | [Quaddle 第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [附录 B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) |
| **里程计漂移 / 缓存旧帧** | 轮速滑移/步态累积误差、相机缓冲队列返回过期画面且接收端覆盖时间戳 | `t - t_stamp` 飙升、真值轨迹与 `odom` 分离、发生 `FRAME_STALE` 或 `LOCALIZATION_DIVERGED`、无门禁 `step` 组频现误报 | 严禁重写采集时间戳 `t_stamp`；在 Harness 入口启用 fail-closed 门禁（如 Quaddle 阈值 `0.25 s` 帧龄与 `0.045 m` 定位残差），超限立即停步重定位或退避补拍 | [Quaddle 第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [ODO 与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) |
| **走廊封闭（`NO_VALIDATED_BYPASS`）** | 动态护栏/关门/堆积杂物截断原路径，地图层无已验证安全绕行通路 | 规划器持续无解、代价地图致命膨胀闭合、状态机触发 `route_blocked` | 严禁无验证盲撞试探；触发免节流 `safe_stop` 并记录 `NO_VALIDATED_BYPASS`，向规划层或人工如实上报 `claimed = false` 与阻塞位置 | [Quaddle 第 9 章](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [第 10 章](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **跨光照 / 跨仿真器 Sim2Real 掉点** | 颜色偏移、反光阴影、相机安装倾角/内参差异、地面摩擦与执行器延迟未建模 | 离线/仿真指标正常而换场地或真机成功率陡降、误检率随色温漂移 | 训练期加入亮度/色温/随机裁剪与相机姿态扰动增强；实测内参外参与制动延迟并按四级门禁从台架逐步放量 | [Quaddle 第 11 章](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [第 12 章](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) |

## 6. 验证边界声明与理论/实战入口 \{#hands-on}

### 6.1 验证边界声明 \{#verification-boundary}

:::note[证据口径与验证边界]
- 本页面为视觉语言导航（VLN）方向的**体系综述、架构指南与站内实证汇总页**，**未在当前任务中运行新的 Habitat、Matterport3D、HM3D、RxR 或 GOAT-Bench 排行榜评测**；文中所有外部论文（Hydra、ConceptFusion、ConceptGraphs、HOV-SG、SayPlan、VLFM、NoMaD、NavGPT、NavGPT-2、NaVid、NaVILA、Uni-NaVid、OK-Robot）均仅依据经核实的一手论文元数据做**定性架构横评**，绝不拼凑跨协议排行榜数值。
- 全文所有定量工程参数与实验结果（SmolVLA 450M、`10 GB` 显存预算、`509 ms/step → 62.5 ms/step` 的 `8.2×` **训练**加速、L1–L4 成功率、30 回合故障注入矩阵、`0.25 s` 帧龄、`0.045 m` 定位残差、`8.5 cm` 容差、`NO_VALIDATED_BYPASS`、`timeout = 20 s` / `max_retries = 0`、`min_interval_s = 0.2 s` 与 `watchdog_timeout_s = 1.5 s`）均严格溯源至 `docs/practices/quadruped/quaddle-mujoco/` 章节、`codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` 与 `opencat_bridge.py`（见 [RUA 第 2 章 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop)）。
- 如 [§3.3](#quaddle-baseline) 所示，Quaddle 当前 VLA 策略观测包含仿真几何真值 `bearing` 与 `dist`；真实机器人部署前必须完成视觉定位替换、系统辨识（速度/减速度/制动距离与链路延迟实测），并配置独立的硬件急停/安全转矩关断（STO）回路。
:::

### 6.2 理论前置、跨模块联动与实战入口 \{#related-links}

- **站内可复现导航与 Harness 实战**：
  - [语义拓扑图 VLN 规划与防死循环探索沙盒（纯 CPU · 12 项单测）](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
  - [具身导航 VLA 与流式 VLN 基础模型前沿指南：NaVILA、Uni-NaVid、StreamVLN 与 InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models)
  - [Petoi Quaddle 第 6 章：VLA 分层架构与数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data)
  - [Petoi Quaddle 第 7 章：SmolVLA 微调、8.2× 加速与 Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
  - [Petoi Quaddle 第 8 章：端到端 VLA 天花板与任务分解（L3/L4）](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)
  - [Petoi Quaddle 附录 B：阴性实验与提速天花板实证](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)
  - [Petoi Quaddle 第 9 章：具身 Harness 架构与五元分工](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
  - [Petoi Quaddle 第 10 章：故障注入、可插拔 LLM 与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
  - [Petoi Quaddle 第 11 章：OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [第 12 章：系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
  - [CS123 第 7 章：语言控制（LLM 工具调用框架）](/docs/practices/quadruped/cs123/llm-control) · [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)
- **基础理论与系统支撑**：
  - [多模态大模型基础（VLM 导读）](/docs/foundations/vlm/intro) · [VLA 大模型演进导读](/docs/foundations/vla/vla-intro) · [端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [RUA 与 Agentic Robotics 导览](/docs/foundations/agentic-robotics/intro) · [从 VLA 到 RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [低延迟运行时、MCP 契约与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
  - [世界模型第 8 章：3DGS Sim2Real 渲染迁移与开放词表 3D 场景图（SplatSim / RoboSplat / ManiGaussian(++) / ConceptGraphs / Hydra）](/docs/foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs)
  - [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [相机、LiDAR 与 IMU 外参与投影](/docs/foundations/perception/sensor-projection)
- **本方向前后衔接**：
  - [← 移动操作方向总览](/docs/practices/mobile-manipulation/placeholder) · [← 建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder) · [移动底盘 + 机械臂协同操作实战 →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
