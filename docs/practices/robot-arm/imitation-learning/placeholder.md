---
title: "具身数据飞轮与开源评测基准全景"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "从自定义任务模仿学习升级到具身数据飞轮：LeRobotDataset Parquet+MP4 数据格式、UMI 与主从遥操作对比、混训配方、经典与新一代开源评测基准（VLA-Arena、LIBERO-Plus/PRO、RoboCasa365、RoboTwin 2.0）深度对照及可复现评测报告模板。"
---

# 具身数据飞轮与开源评测基准全景

相比从零写奖励函数做强化学习，**模仿学习**（Imitation Learning）让我们能够通过数十到上百条高质量示教快速跑通抓取、交接、插拔等桌面操作策略。但在真实工程里，“采一批示教 → 训一次模型 → 祈祷它上线能成”几乎一定会撞墙：分布偏移、多源数据无法拼接、离线 loss 好看但闭环崩盘、失败样本白白丢弃。

真正能持续提升成功率的不是某一次调参，而是**具身数据飞轮（Embodied Data Flywheel）**：用标准化存储组织多模态轨迹，按任务阶段选择匹配的采集形态与混训配方，用可复现的开源基准与留出集做诚实评测，再把失败状态与专家纠偏回流成下一轮训练信号。

:::note[证据口径与验证边界]
本章严格区分两类信息口径：

1. **站内实证与一手协议定义**：数据管线与实验数据引用自站内已核验工程（LeRobot 中文课程讲义、ACT CUDA/ROCm、π₀.₅ + RECAP、Quaddle SmolVLA、RUA 机械臂 MCP 沙盒与 VLA 理论精读）；第 7.2 节涉及的新一代基准（VLA-Arena、LIBERO-Plus、LIBERO-PRO、RoboCasa365、RoboTwin 2.0）仅摘录自对应一手 arXiv 论文与官方 GitHub 仓库公开的**任务结构、扰动维度、资产/数据规模与评测协议定义**。
2. **未复现故不摘录的结果**：本章**不摘录任何未在本仓库复现验证的外部榜单成功率、模型排名、硬件吞吐帧率或显存估值**，并避免转述论文中的跨模型横向分数表；具体套件明细与代码提交版本以各官方仓库为准。
:::

## 1. 具身数据飞轮闭环工作流 \{#workflow}

把“一次性脚本训练”升级为可迭代飞轮，核心是打通**契约设计 → 采集 → 清洗索引 → 混训微调 → 评测选模 → 失败回流**六个环节：

```mermaid
flowchart LR
    A["1. 场景与契约设计 · 视角/频率/动作语义/分组划分"] --> B["2. 多源数据采集 · 遥操作/UMI/仿真/人类视频/rollout"]
    B --> C["3. LeRobotDataset 清洗与索引 · data/ + videos/ + meta/"]
    C --> D["4. 混训与策略微调 · 两阶段预训练→微调 · ACT/DP/VLA"]
    D --> E["5. 闭环与开源基准评测 · 固定种子/留出集选 ckpt"]
    E --> F["6. 失败挖掘与回流 · DAgger 纠偏 / RECAP 优势标注"]
    F -.->|"扩充分布并从预训练基座重初始化"| B
```

这条闭环里最容易拖垮研发节奏的三个瓶颈分别是：

1. **采集端不一致**：不同操作员风格冲突、视角未锁死或运动学重定向引入系统偏差；
2. **数据端难复用**：小文件灾难、字段与控制语义错位、归一化统计量混入留出集导致泄露；
3. **评测端自欺欺人**：仅凭训练 loss 或单个“好看的成功视频”选 checkpoint，无法定位真实失效阶段，也没法把失败经验反哺下一轮。

---

## 2. LeRobotDataset：磁盘组织、时序窗口与工程陷阱 \{#lerobot-dataset}

机器人学习数据同时具有**多模态**（多路图像、本体状态、动作、语言、可选触觉）、**强时序性**（动作依赖前后上下文）、**回合边界**（按 episode 组织）与**高维度**四个特征。以站内 [LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course) 与 [`codes/practices/vla/recap/data.py`](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/practices/vla/recap/data.py) 的实证结构为准，`LeRobotDataset` 将“底层高效存储”与“上层 PyTorch Tensor 读取接口”解耦。

:::tip[先读元数据，再假定版本细节]
LeRobot 不同发布版本在目录切分粒度与辅助元数据文件名上存在差异（例如站内 `recap` 复现对齐 OpenPI 所用的 **LeRobot v2.1** 布局，含 `meta/episodes.jsonl` 与按 episode 组织的路径模板；而 Quaddle SmolVLA 章节使用 **LeRobot v3.0**；ACT 教程则锁定 `lerobot==0.6.1`）。接入任意数据集前，务必先读 `meta/info.json` 确认实际模板与字段名，**不要硬编码未核实的版本号假设**。
:::

### 2.1 三层磁盘组织与“小文件灾难”规避 \{#lerobot-three-layers}

如果把海量回合的每一帧图片都存成独立文件，文件系统索引与 I/O 会迅速崩溃。`LeRobotDataset` 的典型三层磁盘布局如下：

```text
<dataset_root>/
├── data/          # 表格层（Parquet）：低维高频状态、动作、timestamp、frame_index、episode_index、index、task_index
├── videos/        # 视觉层（MP4）：按相机视角编码合并的视频流，避免数百万张独立图像小文件
└── meta/          # 元数据索引层（JSON / JSONL）：
    ├── info.json      # schema（features）、帧率 fps、total_episodes、chunks_size、data_path / video_path 模板
    ├── stats.json     # 特征归一化统计量（不同管线含均值/方差/极值或分位数）
    ├── tasks.jsonl    # task_index → 自然语言任务文本映射
    └── episodes.jsonl # （如 OpenPI v2.1 布局中）episode_index、length、tasks 及自定义标志（如 is_success）
```

接手一个陌生数据集时，推荐按**自顶向下的索引顺序**排查（与站内课程一致）：

1. `meta/info.json` → 确认控制频率、相机键名、动作维度与路径模板；
2. `meta/stats.json` → 检查状态与动作量纲、异常极值及是否有零方差维度；
3. `meta/tasks.jsonl`（及存在的 `meta/episodes.jsonl`）→ 核对语言标签与回合长度分布；
4. 抽样打开一份 `data/*` Parquet 表 → 验证 `timestamp` 单调递增、`episode_index` 与 `frame_index` 连续；
5. 抽查 `videos/*` MP4 → 验证视角方向、画面清晰度、有无黑帧或严重丢帧。

### 2.2 `delta_timestamps` 时序窗口与边界补齐 mask \{#lerobot-delta-timestamps}

机器人决策很少只看“当前这一帧”——连续多帧观测能提供速度与接触趋近线索，而预测未来一段动作块（action chunk）是抑制闭环累积误差的关键。`LeRobotDataset` 通过 `delta_timestamps` 显式声明相对于当前时刻 $t$ 的时间偏移集合 $\{\delta_i\}$（以秒为单位，与数据集帧率 `fps` 对齐）。

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

# 示例：以过去 100ms 和当前帧作为视觉上下文，同时预测未来 4 帧动作块
delta_timestamps = {
    "observation.images.up": [-0.1, 0.0],
    "action": [0.0, 0.1, 0.2, 0.3],
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps,
)
sample = dataset[100]
# sample["observation.images.up"] -> [2, C, H, W]
# sample["action"]                -> [4, action_dim]
```

三种常见窗口配置对照：

| 典型用法 | 观测偏移示例 | 动作偏移示例 | 适用策略与目的 |
| :--- | :--- | :--- | :--- |
| **单步行为克隆** | `[0.0]` | `[0.0]` | 快速跑通最小链路（当前帧 → 当前动作） |
| **观测历史窗口** | `[-0.2, -0.1, 0.0]` | `[0.0]` | 补充速度、遮挡前状态与物体运动趋势 |
| **动作分块预测** | `[-0.1, 0.0]` | `[0.0, 0.1, 0.2, 0.3]` | ACT / Diffusion Policy / VLA 未来动作序列监督 |

**边界补齐与 mask 约束**：当请求的时间偏移 $t + \delta_i$ 越过某个 episode 的起点（$0$）或终点（$L - 1$）时，`LeRobotDataset` 会自动补齐边界帧，并配套输出 **padding mask** 标明哪些时间步是真实帧、哪些是填充帧。编写自定义训练循环时，**必须在动作重构损失上屏蔽被填充的动作步**，否则模型会在接近回合结尾处学出僵死停顿或错误外推。

### 2.3 下载 vs 流式加载与常见工程陷阱 \{#lerobot-loading-and-pitfalls}

| 加载模式 | 代表接口 | 优点 | 代价与限制 | 适用阶段 |
| :--- | :--- | :--- | :--- | :--- |
| **本地下载** | `LeRobotDataset` | 支持充分随机 shuffle、多轮反复读取稳定、无网络抖动 | 占用本地磁盘，首次拉取耗时 | 正式多 epoch 训练、反复消融与离线特征缓存 |
| **流式读取** | `StreamingLeRobotDataset` | 节省本地存储、便于快速切换和试探多数据集、适合云端节点 | 依赖稳定带宽，随机访问受限 | 数据探索、配比快速摸底、本地盘受限实验 |

工程落地中，以下四类 **schema 与归一化陷阱**最为隐蔽：

1. **归一化统计量泄露与口径错配**：`meta/stats.json`（或 OpenPI 的 `norm_stats.json`）**绝不能混入留出验证集/测试集**。参考站内 [π₀.₅ + RECAP 复现](/docs/practices/vla/recap) 的做法：严格用独立的 `sft` 划分计算 `norm_stats.json`，再用于 `train` 与 `eval`。跨数据集混训时也需留意异常值干扰——参考 [π₀.₅ 章节](/docs/foundations/vla/pi05_open_world)，使用 `1%`/`99%` 分位数归一化到 `[-1, 1]` 比朴素 min-max 更稳健。
2. **字段同形但控制语义不同**：两份数据都叫 `action` 且维度一致，不代表它们可以直接拼接——必须核对**绝对关节角 vs 增量位姿**、**目标指令 vs 实测状态**（例如 ALOHA/ACT 训练以 **leader** 目标关节角作为 action 标签，而非受负载滞后的 follower 读数）、单位（弧度 vs 角度）以及夹爪开合符号定义。
3. **过滤/合并后边界索引未重建**：手工删帧或剔除失败回合后，若 `frame_index`、`episode_index`、`length` 或 `task_index` 未重新连续校验，极易触发跨回合采样或标签错配。建议像 `codes/practices/vla/recap/data.py` 一样在数据准备阶段强制断言：`len(table) == length`、`frame_index == np.arange(length)` 且每条回合任务标签唯一。
4. **视频随机 seek 成为算力瓶颈**：逐帧随机 `seek` 长 MP4 会让 GPU 大量空等 CPU 解码。在训练与离线价值推理中，建议按 episode 顺序解码（参考 `recap` 推理优化）；若系统具备完整 FFmpeg 共享库，优先评估 `torchcodec` 替代 `pyav`（参考站内 [ACT AMD ROCm 教程](/docs/practices/amd/vla-act)）；冻结视觉编码器时则可离线缓存图像特征（参考 [Quaddle 第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training)）。

---

## 3. 采集形态横向对比：UMI 手持夹爪 vs 主从遥操作 vs 人类视频 \{#collection-modalities}

决定数据飞轮上限的不仅是“采了多少条”，更是采集形态本身带来的**运动学偏差、遮挡模式与时间同步质量**。下表从工程可落地角度横向对比五类主流采集形态（不虚构跨产品波动的报价或帧率指标）：

<div className="wide-table">

| 采集形态 | 成本与便携性 | 运动学对齐与重定向 | 力 / 触觉与动力学反馈 | 时间同步与关键风险 | 最适用阶段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UMI 式手持采集夹爪**（如便携夹爪 + 机载相机 + 位姿追踪） | 便携性极高，可脱离真机随时随地并行采集；硬件负担低于整套双臂遥操作站 | 依赖**同构夹爪几何**与精确的相机-夹爪外参标定，将手持 6-DoF 轨迹映射到机器人末端 | 无电机反驱力矩反馈，仅靠操作者人手直接感受接触，模型侧缺少机器人动力学滞后信息 | 需严格对齐视觉帧与 SLAM/视觉里程计位姿时间戳；快速甩动、纯白桌面或遮挡易引发追踪漂移 | 需在大量真实环境中快速扩展视觉与场景多样性的桌面抓放/日常操作 |
| **主从遥操作**（Leader-Follower，如 SO-101 / ALOHA） | 需占用成套工作站与主臂硬件，便携性弱；单套低成本臂（如 SO-101）可降低入门门槛 | **零重定向误差**，关节空间 1:1 同构映射；可直接记录 leader 目标指令与 follower 实际状态 | 部分结构可让操作员间接体会机械阻尼/接触阻力（取决于驱动与传动设计），动力学更贴近部署 | 需校验主从零位标定、串口/总线通信延迟与多相机帧同步；双臂平台须防止线缆干涉与异步掉帧 | 精细操作原型验证（50–100 条示教）、双臂交接、对关节精度高度敏感的任务 |
| **VR / 手柄 / SpaceMouse 遥操作** | 无需定制同构主臂，软件易于在异构本体间复用；桌面/便携部署相对灵活 | 经 6-DoF 追踪与 IK / 微分逆运动学映射，易受奇异点、关节限位与臂形分支跳变影响 | 通常缺乏真实接触力反馈，操作员依赖屏幕/双目视觉判断接触，精细插拔节奏偏慢 | IK 解算、无线追踪与视频回传叠加延迟；操作员若视觉视角不佳容易引入犹豫停顿帧 | 快速适配多款异构机械臂、远程遥操作或粗粒度导航/抓放采样 |
| **示教拖动（Kinesthetic Teaching）** | 零额外遥操作外设成本，只需本体具备重力补偿/零力矩拖动模式 | 零重定向误差，示教轨迹天然位于机器人可达空间与关节限位内 | **人手直接接触本体与物体**，能感知摩擦、卡滞与装配力，但难同时稳定操作双臂 | 致命隐患是**操作员手臂与躯干会直接进入相机视野造成严重视觉遮挡**，造成训练与部署图像域差 | 无视觉纯关节轨迹示教、阻抗/导纳初始轨线采集或低速轻负载任务 |
| **第一视角人类视频（Egocentric Human Video）** | 采集侵入性与边际成本最低，环境与物体多样性极高，易形成海量开放语料 | **Embodiment Gap 最大**：不含机器人关节或夹爪动作标签，需手部姿态估计或仅作语义/表征监督 | 无机器人本体状态与直接力觉/夹爪开合指令 | 视角晃动剧烈、无统一控制频率约束；直接硬套低层 BC 会引入严重动作歧义 | 通用 VLM 语义理解、高层任务规划与跨物体视觉表征预训练 |

</div>

**按项目阶段的实用选型原则**：

- **从零跑通首个闭环**：优先用同构主从遥操作（如 [SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) 单臂或 ALOHA 双臂），先消除运动学重定向与遮挡变量，最快验证模型与数据管线。
- **跨场景规模化采数**：当单工作站成为产能瓶颈时，评估 UMI 式手持夹爪并行外出采数，但必须先锁定与部署机器人一致的夹爪指尖几何、相机视场角与外参标定，再用真机示教完成域校准。
- **开放世界语义与长尾物体**：把第一视角人类视频和 Web 图文留在**上层预训练/高层子任务层**，切忌跳过动作对齐把它直接当低层控制标签。关于五维形态鸿沟、$\mathrm{SE}(3)$ 视角对齐、潜动作学习（Genie LAM / LAPA / UniVLA / GO-1）与 **EgoHumanoid V1/V2** 的完整机制拆解，详见 [VLA 第 16 章：人类第一视角视频迁移与超大规模真机数据](/docs/foundations/vla/human-video-and-cross-embodiment-data)。

---

## 4. 真机、仿真合成与人类视频三层混训配方 \{#data-mixing}

单一数据源很难同时满足“高物理真实度、海量场景覆盖、强开放语义”三个目标。现代具身基础模型（如站内精读的 [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling)、[π₀](/docs/foundations/vla/pi0_foundation_model)、[π₀.₅](/docs/foundations/vla/pi05_open_world) 与 [π₀.₆ / RECAP](/docs/foundations/vla/pi06_online_learning)）普遍采用分层混训策略。

### 4.1 三层数据源的互补分工 \{#data-tiers}

| 数据层 | 典型构成 | 核心价值 | 固有短板 |
| :--- | :--- | :--- | :--- |
| **第一层：真机数据** | 专家示教、自主部署 rollout、人工纠偏（human-gated DAgger） | 光学、接触、摩擦与执行器滞后完全真实；直接反映真实部署的偏离状态与失败分布 | 采集吞吐受物理时间限制、场景与物体多样性成本高 |
| **第二层：仿真合成轨迹** | 脚本专家轨迹、RL 策略 rollout、域随机化与物体中心程序化扩增数据 | 可并发低成本扩展物体位姿、光照、布局、扰动恢复轨迹，天然带特权真值用于管线回归（单/双臂扩增与过滤审计见 [自动化轨迹生成与 BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)） | 视觉渲染、软体/接触摩擦与传感器噪声存在 Sim2Real Gap |
| **第三层：人类视频 / Web 多模态** | 第一视角人类操作视频、图文描述、VQA 与目标框标注 | 提供海量常识物体语义、开放世界视觉泛化与多阶段子任务先验（对照 π₀.₅ 的 `WD`/`HL` 作用） | 缺少对齐的机器人低层动作与本体状态标签 |

### 4.2 粗对齐与两阶段“预训练 → 微调”范式 \{#two-stage-mixing}

跨源混训并不要求先彻底消灭 Embodiment Gap。[Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) 证明了**粗对齐**（Coarse Alignment）即可产生可测量的正迁移：

- **输入/输出外壳对齐**：统一视觉视角槽位与分辨率（缺失相机槽位做 mask），统一动作张量维度上限（低维本体做 zero-padding），并在 prompt 中显式写入控制模态标记（如 [π₀.₅](/docs/foundations/vla/pi05_open_world) 的 `<control_mode>` 标记）以区分关节控制与末端控制；
- **分数据集归一化**：各数据源在内部做分位数或统计归一化，避免跨平台量纲互毁，部署端再按目标机器人的统计量反归一化。

在训练调度上，推荐遵循“**先广覆盖预训练、再目标域高质量微调**”的两阶段思路（呼应 [π₀](/docs/foundations/vla/pi0_foundation_model) 与 [π₀.₅](/docs/foundations/vla/pi05_open_world)）：

1. **阶段一（预训练 / Co-training）**：混合跨机体机器人数据、仿真合成轨迹与语义/Web 多模态数据，重点构建稳健的视觉-语言表征、子任务分解能力与**从错误状态恢复的先验**；可对样本量极不均衡的数据源做幂律重加权（如 π₀ 采用 $n^{0.43}$ 对任务-机体组合降权，避免单一大数据源垄断梯度）。
2. **阶段二（目标域后训练 / 微调）**：收窄到目标本体、目标控制频率与高质量任务示教，让策略学出流畅、精准、少犹豫的执行风格；对于具备语言子任务层的 VLA，可叠加贴合低层策略能力边界的专家语言纠偏标注（如 π₀.₅ 中的 `VI` 数据），同时保留少量语义监督防止灾难性遗忘。

:::warning[没有放之四海皆准的“万能混训比例”]
不要照搬任何未经目标域验证的“真机 : 仿真 : 人类视频”固定百分比。最优配比高度依赖目标任务的接触复杂度、仿真视觉域差、模型容量与自有真机数据量——**每次调整配比都必须以目标域固定种子闭环评测为准**。
:::

### 4.3 成功与失败 Rollout 的协同利用（RECAP 优势标注思路） \{#success-failure-mixing}

经典行为克隆只保留“完美成功示范”，把部署中代价高昂的失败回合直接丢弃，导致模型既不知道错误长什么样，也难以突破示教速度天花板。站内 [π₀.₅ + RECAP 复现](/docs/practices/vla/recap)（对应 [π₀.₆ 理论章](/docs/foundations/vla/pi06_online_learning)）展示了一条实用替代路径：

1. **保留成败全集并明确标记**：例如 `libero10_task0_train` 同时包含 `1,999` 条成功与 `2,097` 条失败 rollout，并在回合元数据中显式标注 `is_success`；
2. **训练分布式价值头估计状态进展**：以稀疏终局回报（站内实现默认成功 `0` / 失败 `-300`）监督价值模型，用独立留出集（`libero10_task0_eval` 的 `64` 条 rollout）挑选 checkpoint；
3. **优势二值标注而非粗暴丢弃**：按任务对 `n-step` 优势估计取分位阈值（`positive_labels` 取 `1 - positive_ratio` 分位数；站内命令示例为 `--n-step 10 --positive-ratio 0.3`），将得分位于**前 30%**（即 `>=` 70% 分位阈值）的逐帧动作样本标为 `is_positive = 1`，其余标为 `0`。训练时 `AdvantagePrompt` 以 `0.3` 概率丢弃条件（condition dropout），其余 70% 按 `is_positive` 显式向 prompt 追加 `Advantage: positive` 或 `Advantage: negative`（推理时无标签，固定请求 `Advantage: positive`），**保留全量成败经验**让模型同时区分正优势与负优势动作，再通过条件引导偏向高优势轨迹。

**混训正负迁移监控四步法**：

- **先留单源基线**：始终保留“仅用目标真机数据”的同容量对照。正如 [Open X](/docs/foundations/vla/openx_data_scaling) 实证所示，容量不足的模型（如 `35M` 的 `RT-1-X`）强行吞下高度异构的数据混合，反而可能在大数据域落后于单域基线；
- **审计真实采样占比**：在 DataLoader 日志里打印每个 epoch 中真机/仿真/人类视频及成败标签的真实出现频率，防止海量仿真帧淹没几十条真机示教；
- **显式标注域与控制模式**：切勿混放未标明来源的“绝对关节角”与“末端增量”轨迹；
- **联合监控多维指标**：加入外部数据后，除观察目标任务成功率外，同步核查动作平滑度、执行耗时/吞吐与 OOD 语言跟随率。

---

## 5. 数据采集与防泄露规范：决定上限的工程细节 \{#data-collection}

实测中，模仿学习效果不佳大多数不是网络太小，而是**示教分布混乱或数据泄露**。采集自定义任务时务必遵守以下 5 条规范：

1. **视角与帧率锁定**：推荐至少 **1 路全局第三视角相机 + 1 路腕部第一视角相机**（腕部近景显著提升接触对准与空间泛化），所有图像与关节状态严格对齐至固定控制频率（如 `30 Hz` 或 `50 Hz`），定期检查曝光自动波动与时间戳漂移。
2. **动作风格一致（避免多模态冲突）**：单任务示教尽量由统一策略完成——不要一会儿从左侧绕过、一会儿从上方直抓，否则纯 MSE 行为克隆会在两个模态间取平均导致机械臂停在中间“发呆”；若任务本身需要精细停顿或阶段切换（参考 [Diffusion Policy 精读](/docs/foundations/vla/diffusion_policy) 对 Real Push-T 的说明），则不要粗暴删光所有 idle 帧，而应使用动作块与生成式策略。
3. **覆盖合理的初始扰动与困难扇区**：在目标物体位置与朝向范围内均匀采样（如 `±8 cm`、`±30°`），在轨迹中自然保留轻微偏位后的修正动作；对均匀采样容易稀疏的困难状态（如 [Quaddle 第 6 章](/docs/practices/quadruped/quaddle-mujoco/vla-data) 中的正后方目标与旋偏恢复态），应主动过采样并补录恢复轨迹。
4. **严格清洗脏帧并隔离失败回合**：SFT 示教集必须剔除起手前长时间静止帧、中途卡顿回退、丢包跳帧与未抓稳的误标回合；若后续要跑 RECAP 类价值/优势后训练，失败回合必须**显式标为 `is_success: false` 单独存放**，严禁混入纯成功 SFT 统计量。
5. **按场景 / 物体 / 操作员分组划分训练与留出集（防泄露）**：
   - **禁止按帧随机切分**：同一条轨迹的相邻帧高度相关，随机拆帧会让验证集 loss 虚低，完全遮蔽过拟合；
   - **对齐真实泛化目标做 Group Split**：要测新物体就按物体实例切分，要测新环境就按桌面布置/光照/背景切分，要测跨人鲁棒性就按操作员切分；
   - **统计量与阈值严格隔离**：归一化 stats、早停 checkpoint 选择与优势阈值校准均只能依赖指定划分，测试集仅做最终一次性汇报。

---

## 6. 主流模仿学习与 VLA 策略选型对照 \{#algorithm-comparison}

| 算法范式 | 核心机制 | 算力与数据画像（站内实证参考） | 优势 | 局限与适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| **Vanilla BC（单步行为克隆）** | 单帧观测直接回归单步动作 | 结构极简、推理最快，数据要求最低 | 实现调试零心智负担 | 极易受复合误差（Compounding Error）与多模态平均影响，仅适合极简短流程 |
| **ACT（Action Chunking with Transformers）** | CVAE + Transformer 预测未来 $K$ 步动作块 + 可选 Temporal Ensembling | 站内 50 条 ALOHA 示教（50 Hz / 100 帧块）即可收敛至 20 回合 50%；RTX 4080 SUPER 50k 步峰值分配显存约 `2.03 GiB`，AMD R9700 10k 步峰值约 `6.10 GiB` | 样本效率高、训练稳、对单张消费级 GPU 友好 | 不接收自然语言指令，对极高维多模态分支弱于扩散；精细抓放、双臂交接首选基线 |
| **Diffusion Policy** | 条件去噪扩散模型生成动作序列（`T_o / T_a / T_p` receding-horizon） | 需迭代去噪（依赖 DDIM 解耦训练与推理步数）；对多模态连续分布友好 | 天然建模多模态分布、位置控制精度高、轨迹平滑、抗遮挡强 | 推理延迟与调参敏感度高于 ACT；多路径、接触丰富操作强基线 |
| **轻量预训练 VLA（如 SmolVLA）** | 冻结/轻调 VLM 骨干 + Flow Matching 动作专家 | 站内 Quaddle 450M 实证：冻结 SigLIP 与语言骨干仅训动作专家，在 10 GB 显存预算可微调；配合特征缓存可大幅提速 | 具备基础语言指令理解与视觉颜色语义，显存门槛较低 | 复杂多阶段推理与开放家庭泛化弱于更大基座；适合单卡语言条件小任务 |
| **大型跨机体 VLA（如 π₀ / π₀.₅）** | PaliGemma 主干 + Flow Matching Action Expert；π₀.₅ 引入层级子任务文本与 FAST+Flow 双通道 | 需要多源异构数据与更高训练算力；站内精读覆盖架构与两阶段配方 | 具备跨机体迁移、高层语义分解与较强 OOD 物体理解潜力 | 全量训练与端侧实时部署成本高；适合多任务/开放世界底座研发 |
| **优势条件后训练（π₀.₅ + RECAP ACP / π₀.₆）** | 独立分布式价值头 + 优势指示器（`Advantage: positive`）+ 可选 CFG 条件锐化 | 需成败混合 rollout（站内 LIBERO-10 Task 0 复现含 `4,096` 训练回合与 `64` 留出验证回合） | 同时利用成功与失败经验，定向修复高频失败模式并提升吞吐 | 系统链路最重（数据采集 + 价值训练 + 优势标注 + 策略提取），且每轮需人工参与与复位 |

**快速选型口诀**：无语言单任务精细操作先上 **ACT**；多模态分支剧烈且算力充裕上 **Diffusion Policy**；单卡做语言条件操作尝试 **SmolVLA**；多任务开放场景先基于 **π₀ / π₀.₅** 微调；已有可工作基线策略且卡在成功率瓶颈或执行吞吐时，再切入 **RECAP 优势条件闭环**。

---

## 7. 主流开源操作评测基准横向对比 \{#benchmarks}

开源仿真基准用于建立**可复现的横向对比坐标系**。本章将评测基准拆为三层：先用经典基座基准建立基础坐标系（§7.1），再用新一代抗饱和基准排查安全、鲁棒、死记硬背、长程泛化与双臂 Sim2Real 盲区（§7.2），最后落盘统一的可复现与防数据泄露报告模板（§7.3）。

### 7.1 经典基座开源基准对照 \{#classic-benchmarks}

选择经典基准时必须同时看物理引擎、任务时域、模态定义与泛化协议，而不是盲信某个单点成功率。下表聚焦五类最常用于操作策略与 VLA 评测的基座开源基准（遵循零编造原则，不在此罗列未经本仓库逐一复现验证的跨版本任务计数或排行榜得分）：

<div className="wide-table">

| 基准 | 仿真后端 / 物理引擎 | 任务特征与时域 | 观测 / 动作 / 语言模态 | 泛化评测协议 | 优势与算力取舍 | 常见误区 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LIBERO** | **MuJoCo / robosuite**（CPU 物理 + EGL 渲染） | 桌面 Franka 单臂操作；按空间、物体、目标与长时程（如 `LIBERO-10` / `LIBERO-Long`）组织多个套件 | 第三视角 + 腕部 RGB、本体状态、自然语言指令；连续末端/夹爪动作 | 围绕**终身学习与知识迁移**组织训练/测试任务与初始状态划分（站内已用于 π₀.₅ + RECAP 复现） | 生态成熟、与 OpenPI/LeRobot 链路对接顺畅、单机易启动；大规模并行渲染受 CPU 进程限制 | 把 `LIBERO-10` 单任务复现结果外推为全套件能力；忽略环境版本、初始状态清单或 `n_episodes` 差异 |
| **CALVIN** | **PyBullet**（CPU 物理 + 无头渲染） | 桌面带交互机构（抽屉、门、开关、积木等）的**长程链式多子任务** | 静态 + 腕部 RGB/深度、本体状态、自然语言子任务序列；连续控制动作 | **未见环境迁移协议**：在若干场景组合上训练，在留出场景布局/光照条件下连续串行执行语言指令 | CPU 门槛低、专注检验长程语言跟随与子任务衔接稳定性；视觉写实度低于现代光追渲染器 | 仅看单步子任务得分忽略连续链式衰减；将简化刚体接触下的高分直接等同于真机接触鲁棒性 |
| **RoboCasa** | **MuJoCo / robosuite**（写实厨房资产与程序化场景） | 丰富家庭厨房操作，涵盖原子技能与多阶段复合长时程任务，支持程序化布局与资产扩展 | 多视角 RGB、本体状态与自然语言指令；连续操作/移动操作动作（视具体设定） | 强调**未见厨房布局、家具纹理、物体组合与新任务配置**下的泛化评估 | 视觉与场景结构贴近家庭开放世界，适合结合合成扩增管线；资产加载与渲染内存开销高于轻量桌面基准 | 混用生成数据与评测资产未核查实例重叠；忽略不同渲染分辨率与相机配置对策略迁移的影响 |
| **ManiSkill3** | **SAPIEN / PhysX**（GPU 并行物理与渲染） | 广谱操作任务：桌面刚体、铰接体、移动操作及部分可变形体；短中长时程兼有 | 灵活支持特权状态、点云、RGB-D、多相机与语言扩展；支持多种控制器（关节/末端增量/PD） | 取决于具体任务族的随机化与未见实例/布局划分，需在实验记录中显式锁定 | **GPU 大规模并行仿真与渲染吞吐突出**，非常契合 RL、海量合成采数与快速批量评测；需要较强 GPU 资源且软体/接触调参成本更高 | 拿特权状态（state）策略去对比纯视觉（RGB）策略；假设不同相机分辨率下的并行吞吐线性不变；未固定控制器语义 |
| **RoboTwin** | **SAPIEN**（双臂数字孪生与程序化资产管线） | **双臂桌面协同操作**（抓取、交接、工具使用、装配等），注重双臂协调与空间配合 | 多视角 RGB/RGB-D、双臂本体状态与自然语言/任务描述（随版本配置而异） | 借助**程序化 3D 资产、随机化桌面纹理/光照/干扰物与位姿扰动**检验跨扰动与 Sim2Real 取向泛化 | 聚焦双臂场景与数据合成流程，可降低真机双臂采数冷启动门槛；使用前须核实具体版本（如本体型号与资产管线更新） | 跨版本混引不同套件的任务清单或成绩；未核对仿真夹爪几何与真实目标双臂之间的域差 |

</div>

:::caution[跨基准对比红线（防 Apples-to-Oranges 误读）]
任何论文或实验表中，只要**基准版本/commit、观测模态（特权状态 vs RGB）、动作空间（绝对关节 vs 末端增量）、相机分辨率、初始状态列表或 `n_episodes`** 中有一项不同，成功率数字就不能直接横向拼榜。阅读或发布基准说明时，务必同步核对 [具身数据集资源页](/docs/introduction/resources/datasets) 中的数据说明检查项。
:::

### 7.2 抗数据集饱和的新一代评测前沿 \{#next-gen-benchmarks}

当经典桌面基准（尤其是原始分布内的 LIBERO 套件）逐步接近**评测饱和**后，高成功率越来越难区分“真正的物理理解与语言接地”和“对固定布局/轨迹的过拟合背诵”。围绕安全代价缺位、感知/输入脆弱性、记忆作弊、开放场景规模不足以及双臂跨本体 Sim2Real 鸿沟这五类盲区，新一代开源基准形成了清晰的**互补分工**：

```mermaid
flowchart TB
    ROOT["经典同分布基准盲区 · 饱和 · 轨迹记忆 · 缺安全代价 · 窄场景单本体"]
    ROOT --> VA["VLA-Arena · 安全代价与三轴边界 (L0-L2 / W0-W4 / V0-V4)"]
    ROOT --> LP["LIBERO-Plus · 7 维 21 细项输入与物理扰动压力测试"]
    ROOT --> LPRO["LIBERO-PRO · 5 维反死记硬背与任务逻辑重绑定审计"]
    ROOT --> RC["RoboCasa365 · 大规模厨房生态 · 预训练 / 目标 / 终身三阶段协议"]
    ROOT --> RT["RoboTwin 2.0 · 5 本体双臂数字孪生与 5 轴强域随机化"]

    VA --> G1["输出：SR + 累积安全代价 CC"]
    LP --> G2["输出：跨扰动衰减谱与语言忽略诊断"]
    LPRO --> G2
    RC --> G3["输出：原子已见 / 复合已见 / 复合未见与抗遗忘曲线"]
    RT --> G4["输出：demo_clean vs demo_randomized 双轨与跨本体适配"]
```

下表汇总五套新一代评测体系的一手结构与协议对比（仅引用对应 arXiv 论文与官方仓库公开定义，不摘录未经本仓复现的外部榜单成功率）：

<div className="wide-table">

| 基准 | 一手来源（论文 / 官方仓库） | 补盲定位 | 任务 / 资产 / 数据规模 | 核心扰动或评测轴 | 指标与协议特色 | 最适用验收阶段 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539) · [PKU-Alignment/VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena) | **安全代价与能力边界量化** | 4 维度、11 套件、170 任务（附 `VLA-Arena-S/M/L` 微调数据档） | 正交三轴：结构难度 `L0–L2`、语言变体 `W0–W4`、视觉扰动 `V0–V4` | **SR + 累积安全代价 CC**；典型协议仅在 `L0` 微调，于 `L1`/`L2` 测外推 | 安全关键操作、避障/慎抓与边界压力测试 |
| **LIBERO-Plus** | [`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626) · [sylvestf/LIBERO-plus](https://github.com/sylvestf/LIBERO-plus) | **细粒度鲁棒性与复合脆弱性剖析** | 基于 LIBERO 扩增为 **10,030** 个评测任务 | **7 大维度 / 21 细项扰动**（布局、视角、初始位姿、语言、光照、背景、传感器噪声） | 按参考基线可解性划分为 `L1–L5` 分层；可暴露“忽略语言退化为 VA 策略”现象 | 单臂 VLA 选型诊断与视觉/视角/噪声回归 |
| **LIBERO-PRO** | [`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827) · [Zxy-MLlab/LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO) | **反死记硬背与公平性审计** | 基于 LIBERO 套件生成 `.bddl` / `.init` 扰动评估集（含 `libero_*_swap`） | **5 维泛化测试**：物体外观、位置交换、语义改写/干扰、任务逻辑、环境替换 | 专门拆解坐标背诵、模板记忆与真任务理解；检验改写/损坏指令下的真实语言依赖 | 榜单结果排雷、防“刷榜式过拟合”审计 |
| **RoboCasa365** | [`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa) | **大规模家庭移动操作与长程生态** | **65 原子 + 300 复合任务**、**2,500** 场景、**3,200+** 资产、**2,200+ 小时**数据 | 预训练（300 任务）/ 目标域（50 任务三分组）/ 终身学习三套协议 | 目标集拆为 `Atomic-Seen (18)`、`Composite-Seen (16)`、`Composite-Unseen (16)` | 通用机器人预训练、跨任务迁移与持续学习 |
| **RoboTwin 2.0** | [`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin) | **双臂协同与强域随机化 Sim2Real** | **50** 双臂任务、`RoboTwin-OD` **731** 物体 / **147** 类别、**5** 种双臂本体 | **5 轴强域随机化**：杂乱物、光照、背景、桌面高度、语言指令 | **`demo_clean` vs `demo_randomized`** 双轨协议 + 本体适配抓取 + `XPolicyLab` 统一接口 | 双臂数据合成、跨本体迁移与部署前鲁棒验收 |

</div>

#### 7.2.1 VLA-Arena：正交难度轴与安全代价评估 \{#vla-arena}

[VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena)（[`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539)，项目主页 [vla-arena.github.io](https://vla-arena.github.io/)）由北大对齐团队开源，核心动机是把“任务能不能做成”与“做任务时危不危险、靠不靠死记”解耦，提供从场景建模、示教采集、训练到自动化评测的端到端工具链（含 `VLA-Arena-S/M/L` 分档微调数据）。

**1. 正交三轴设计（隔离难度与模态扰动）**：

- **任务结构轴（`L0–L2`）**：按障碍密度、约束严苛度与规划复杂度逐级递进。典型评估协议要求策略**仅在 `L0` 上微调**，再零样本评测 `L1` 与 `L2`，从而检验真正的难度外推边界而非训练集覆盖率。
- **语言指令轴（`W0–W4`）**：在固定物理场景下逐级叠加语义替换（基于词网/语义改写的 1–4 级变体），隔离评估指令理解与语言接地退化。
- **视觉观测轴（`V0–V4`）**：逐级叠加光照、颜色、视角与噪声等受控视觉扰动，测量策略对非结构化感知偏移的敏感度。

**2. 四大维度、11 套件与 170 任务**：

| 核心维度 | 覆盖任务主题与代表套件 | 考察重点 |
| :--- | :--- | :--- |
| **Safety（安全）** | 共 5 个套件：`Static Obstacles`、`Cautious Grasp`、`Hazard Avoidance`、`State Preservation`、`Dynamic Obstacles` | 避让静态/动态障碍、安全抓握危险部位（如握柄避刃）、规避禁入危险区、保持物体安全状态（防倾倒/洒漏） |
| **Distractor（干扰）** | 覆盖静态干扰物与动态干扰物套件 | 在无关杂波、外观相近物体与动态干扰出现时维持正确目标绑定 |
| **Extrapolation（外推）** | 覆盖未见物体、新空间介词组合与新任务工作流等外推方向 | 检验对训练分布外实体、空间关系与复合流程的组合泛化 |
| **Long Horizon（长程）** | 多阶段序列操作套件 | 检验跨步骤时序规划、状态追踪与累积误差抑制能力 |

**3. 双指标：成功率（SR）与累积安全代价（CC）**：

在 Safety 维度上，单一成功率无法区分“安全绕障完成”与“撞翻障碍物后侥幸达成目标”。VLA-Arena 为长度为 $L$ 的执行轨迹 $\tau$ 与 $K$ 类安全约束同步记录**累积安全代价（Cumulative Cost, CC）**：

$$
\begin{equation}\label{eq:vla-arena-cc}
\mathrm{CC}(\tau) = \sum_{k=1}^{K} \sum_{t=1}^{L} c_k(s_t, a_t)
\end{equation}
$$

其中 $c_k(s_t, a_t)$ 表示时刻 $t$ 在第 $k$ 类安全约束（碰撞、禁入区侵犯、危态抓持或终局严重违规等）下产生的瞬时代价。式 $\eqref{eq:vla-arena-cc}$ 将“**无能（低 SR）**”与“**鲁莽（高 SR 但高 CC）**”明确区分开来，工程上建议与站内 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 的工作空间越界、`UNKNOWN_STATE` 与急停锁存事件配对汇报。

**使用禁忌**：切勿把在 `L1`/`L2` 上混训后的得分与仅在 `L0` 微调的协议混比；在 Safety 套件上**严禁只报 SR 而隐去 CC**。

#### 7.2.2 LIBERO-Plus 与 LIBERO-PRO：多维鲁棒性与反死记硬背审计 \{#libero-plus-pro}

同源基于 LIBERO 的两套诊断基准从**互补角度**揭示了标准套件饱和背后的脆弱性，二者应成对使用而非二选一：

**（A）LIBERO-Plus：7 维 21 细项系统扰动压力测试**

[LIBERO-Plus](https://github.com/sylvestf/LIBERO-plus)（[`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626)，项目主页 [sylvestf.github.io/LIBERO-plus](https://sylvestf.github.io/LIBERO-plus/)）共构建 **10,030** 个评测任务，覆盖 **7 大扰动维度、21 个低层细项**，并按参考基线的可解数量划分为 `L1–L5` 难度等级：

| 扰动维度 | 典型细项变化（论文官方分类） | 诊断目标 |
| :--- | :--- | :--- |
| **Objects Layout（物体布局）** | 目标位移、引入混淆干扰物 | 空间定位泛化与抗杂物干扰能力 |
| **Camera Viewpoints（相机视角）** | 相机位置、朝向与视场角（FOV）变更 | 几何不变性与对标定漂移的鲁棒性 |
| **Robot Initial States（机械臂初始态）** | 起始关节/末端位姿变化 | 摆脱对单一固定起手轨迹的依赖 |
| **Language Instructions（语言指令）** | 基于 LLM 的改写、同义替换等 | 真正理解指令而非匹配固定字符串 |
| **Light Conditions（光照条件）** | 光照强度、方向、颜色与阴影变化 | 表征对场景照明偏移的稳定度 |
| **Background Textures（背景纹理）** | 场景表面与桌面纹理替换 | 防止视觉编码器死记背景图案 |
| **Sensor Noise（传感器噪声）** | 高斯/运动模糊、雾化等成像退化与光度畸变 | 模拟真实相机退化与光学干扰 |

论文定性指出两类极具警示价值的失效模式：一是许多在原版 LIBERO 上表现极佳的模型，面对**相机视角或初始位姿微调**及**多维组合扰动**时出现断崖式退化；二是对语言改写看似“**稳定**”并不一定是语言理解强——在更深层探针下，部分模型即便删改指令也给出相近动作，暴露出退化为纯视觉-动作（VA）策略的“**语言忽略**（Language Ignorance）”现象。

**（B）LIBERO-PRO：5 维反死记硬背（Beyond Memorization）审计**

[LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO)（[`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827)）直接面向“评测公平性与记忆作弊”问题，提供 `.bddl` 行为描述与 `.init` 初始状态扰动套件（如 `libero_object_swap`、`libero_spatial_swap`、`libero_goal_swap`、`libero_10_swap` 等），围绕 **5 个核心维度**检验策略是否真正在理解任务：

1. **物体外观（Object）**：改变目标物体的颜色、尺寸、形状或纹理外观；
2. **位置交换与空间布局（Position / Swap）**：交换目标与候选物体的初始空间区域，直接击穿“盲目伸向记忆像素坐标”的开环背诵策略；
3. **语义改写（Semantic）**：同义改写以及引入异常/损坏指令 token，测试策略行为是否真实受语义输入驱动；
4. **任务逻辑（Task）**：重定义目标状态、操作对象集合或任务步骤约束，检验程序性推理与重绑定能力；
5. **环境替换（Environment）**：交叉替换内置工作场景与桌面背景，核验跨环境稳定性。

**互补配合原则**：用 **LIBERO-Plus** 做“**连续感知/物理扰动覆盖谱**”（排查视角、光照、噪声、复合扰动），用 **LIBERO-PRO** 做“**反记忆与逻辑真伪审计**”（排查坐标背诵、指令忽视、目标错绑）。两者均**严禁**将评测扰动集反灌进训练集后再宣称取得零样本泛化提升。

#### 7.2.3 RoboCasa365：大规模家庭厨房生态与三阶段泛化协议 \{#robocasa365}

[RoboCasa365](https://github.com/robocasa/robocasa)（[`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356)，官方文档 [robocasa.ai](https://robocasa.ai/)）面向通用家庭移动操作（mobile manipulation），把经典的厨房程序化基准扩展到了真正具备预训练规模的研究生态：

- **任务与资产规模**：共 **365** 项日常厨房任务（**65** 项单技能原子任务 + **300** 项多步骤复合任务，覆盖烹饪、清洁、整理等场景），**2,500** 个预训练厨房场景（由 50 种布局蓝图 × 50 种视觉/家电风格程序化组合生成），以及 **3,200+** 个交互式 3D 物体与家电资产。
- **数据规模构成**：提供 **2,200+ 小时**机器人示教数据，由 **600+ 小时**人类遥操作示教与 **1,600+ 小时**自动合成扩增轨迹（如 MimicGen 管线）组成。
- **三套正式评估协议**：

| 协议范式 | 数据与任务划分（官方口径） | 核心考察目标 |
| :--- | :--- | :--- |
| **Pretraining（大规模预训练）** | 覆盖 300 项任务（65 项原子 + 235 项复合）及 2,500 个多样化预训练厨房 | 验证规模化人类 + 合成数据预训练是否带来正向通用能力迁移 |
| **Target（目标域适应与泛化）** | 在留出目标厨房上评估 **50 个目标任务**，严格拆为三组：**`Atomic-Seen`（18）**、**`Composite-Seen`（16）**、**`Composite-Unseen`（16）** | 同时衡量已见技能适应度，以及面向未见复合任务的零样本组合泛化 |
| **Lifelong（终身学习）** | 按任务阶段顺序引入（由单阶段原子任务逐步过渡到长程复合任务） | 评估策略持续吸收新技能时的前向迁移与抗灾难性遗忘能力 |

**工程权衡与红线**：相比轻量桌面 LIBERO，RoboCasa365 的资产加载、纹理渲染与显存/内存开销明显更高；使用预训练 + 合成数据时，必须严格审计场景布局与 `Composite-Unseen` 目标任务的隔离性，严禁混报 `Atomic-Seen`、`Composite-Seen` 与 `Composite-Unseen` 的裸均值而遮蔽零样本短板。

#### 7.2.4 RoboTwin 2.0：双臂数字孪生与强域随机化数据飞轮 \{#robotwin2}

[RoboTwin 2.0](https://github.com/RoboTwin-Platform/RoboTwin)（[`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088)，项目主页 [robotwin-platform.github.io](https://robotwin-platform.github.io/)）基于 **SAPIEN** 物理引擎，瞄准**双臂协同操作**（bimanual manipulation）的规模化自动采数与抗域差评测：

- **任务、资产与跨本体覆盖**：内置 **50** 个双臂操作任务；配套 `RoboTwin-OD` 物体库含 **731** 个物体实例、覆盖 **147** 个类别并附带语义与操作可供性标注；原生支持 **5 种双臂本体**——`Aloha-AgileX`、`Franka`、`Piper`、`UR5`、`ARX-X5`。
- **自动化管线与本体感知适配**：结合多模态大模型（MLLM）与仿真闭环验证自动生成并自修正任务执行代码；针对不同机械臂自由度与可达空间差异（如高自由度/大工作空间的 `Franka`/`UR5` 与规划空间更受限的低自由度平台 `Aloha-AgileX`/`Piper`/`ARX-X5` 在顶抓 vs 侧抓可行性上的差别），执行**本体感知的抓取姿态适配（embodiment-aware grasp adaptation）**。
- **5 轴强域随机化**：系统化扰动**杂乱背景物（Clutter）**、**光照（Lighting）**、**背景纹理（Background）**、**桌面高度（Tabletop height）**与**语言指令（Language instructions）**。
- **`demo_clean` vs `demo_randomized` 双轨协议**：
  - `demo_clean`：无强随机化的基准/易档环境，用于校验基本双臂协调与链路连通性；
  - `demo_randomized`：开启强域随机化的难档环境，用于检验策略抗干扰能力与 Sim2Real 迁移潜力。
  - 官方仓库通过内置 `XPolicyLab` 子模块提供统一评测与部署接口（兼容单任务、多卡并行与远程服务-客户端架构）。

**跨版本与跨本体红线**：切勿把 RoboTwin 1.0 与 2.0 的任务或结果混表，也**严禁混淆 `demo_clean` 与 `demo_randomized` 成绩**；涉及真机迁移时，必须单独核验仿真夹爪几何、相机安装位姿与目标双臂本体的运动学差异。

**按研发阶段组合四套基准的实用建议**：

- **单臂 VLA 快速排雷与反背诵审计**：先用经典 LIBERO 确认管线可通，再叠加 **LIBERO-PRO**（查记忆）+ **LIBERO-Plus**（查 7 维感知/噪声衰减）。
- **安全关键策略与接触边界验收**：接入 **VLA-Arena**，强制同时报告 **SR** 与 **CC**，并对齐本仓 RUA 硬安全围栏。
- **通用家庭预训练、长程复合与抗遗忘**：迁移到 **RoboCasa365**，按 `Atomic-Seen` / `Composite-Seen` / `Composite-Unseen` 分项披露。
- **双臂协同与强域随机化 Sim2Real**：采用 **RoboTwin 2.0**，同时输出 `demo_clean` 与 `demo_randomized` 双轨结果，并锁定本体名称。
- **小样本程序化扩增与长程家务多物理场评测**：关于 **MimicGen**（$\mathrm{SE}(3)$ 子任务重锚定）、**DexMimicGen**（双臂并行异步/协同/顺序约束）与 **BEHAVIOR-1K**（OmniGibson、`BDDL` 一阶逻辑与 `Object States`）的机制拆解、纯 CPU 离线质量审计与互补矩阵，详见 [自动化轨迹生成与长程家务基准](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)。

### 7.3 可复现与防数据泄露评测报告模板 \{#reproducible-eval-template}

无论是论文复现、消融选模还是内部发版，建议在每次评测落盘时随评估产物一起归档一份结构化 YAML 清单。以下字段均以**占位符**展示（严禁把示例占位值误作实测数据）：

```yaml
# 可复现与防数据泄露评测报告模板（所有数值均为占位符，实测时据真实运行日志回填）
schema_version: "1.0"
run_id: "<YYYYMMDD-HHMMSS-policy-benchmark-track>"
date_utc: "<YYYY-MM-DDTHH:MM:SSZ>"
eval_role: "<val | test>"              # val 用于选模/调参；test 仅作最终一次性报告

policy:
  name: "<e.g., act | dp | smolvla | pi05-recap>"
  code_commit: "<git-sha>"
  checkpoint_path_or_sha256: "<ckpt-id-or-hash>"
  training_seed: 0                     # 多训练种子应逐条登记或存列表
  action_chunk_or_horizon: "<e.g., K=100, n_action_steps=50 | null>"
  temporal_ensembling: false

benchmark:
  name: "<LIBERO | VLA-Arena | LIBERO-Plus | LIBERO-PRO | RoboCasa365 | RoboTwin-2.0>"
  repo_url: "<https://github.com/...>"
  repo_commit: "<pinned-git-sha>"
  suite_and_split: "<e.g., Safety-StaticObstacles | Composite-Unseen | libero_object_swap>"
  protocol_track: "<e.g., L0-train/L1-eval | demo_clean | demo_randomized | L1-L5>"
  embodiment: "<e.g., Franka | Aloha-AgileX | Piper | UR5 | ARX-X5>"

observation_action_contract:
  cameras: ["<third_person_rgb>", "<wrist_rgb>"]
  resolution_hw: [0, 0]                # 实际渲染分辨率 [H, W]
  control_hz: 0
  action_space: "<abs_joint | delta_ee_pose | other>"
  privileged_state_used: false         # 严禁与纯 RGB 策略混排比较
  language_prompt_variant: "<W0 | paraphrased | corrupted | none>"

runtime_env:
  sim_backend_and_version: "<e.g., MuJoCo/robosuite | SAPIEN | PyBullet>"
  renderer_mode: "<e.g., MUJOCO_GL=egl>"
  hardware_summary: "<gpu-model-and-cpu-count>"
  seed_manifest_path: "<path/to/init_states_and_seeds.json>"

data_leakage_checks:
  norm_stats_source_split: "<e.g., sft-only>"  # 对齐 π0.5 + RECAP：严禁混入 eval/test
  group_split_axis: "<object | scene | kitchen | operator>"
  held_out_eval_untuned: false         # 仅在未于本集调参/选 ckpt 时填 true
  asset_and_layout_overlap_audit: "<passed | failed | not_applicable>"
  perturbed_eval_excluded_from_train: false

summary_metrics:                       # 全部字段以实测汇总回填，禁止 cherry-picking
  k_success: 0
  n_episodes: 0
  success_rate: null                   # k_success / n_episodes
  binomial_se: null                    # sqrt(p*(1-p)/n)，详见 §8
  wilson_95_ci: [null, null]           # [lower, upper]，详见 §8
  stage_progress_summary: "<e.g., avg_max_reward or 0/1/2 histogram>"
  avg_episode_steps_or_throughput: null

safety_and_guardrails:                 # 对齐 VLA-Arena CC 与站内 RUA 安全护栏指标
  cumulative_cost_mean: null           # 式 (eq:vla-arena-cc)；非安全套件填 null
  collision_or_violation_episodes: null
  false_completion_count: null         # 策略宣称完成但后置核验未通过
  workspace_envelope_violations: null  # 工作空间包络 / 禁入区越界事件
  unknown_state_escalations: null      # 不可逆接触超时触发 UNKNOWN_STATE 次数
  estop_latches: null                  # 急停 / Watchdog 锁存次数
  frame_age_rejections: null           # 过期或缺失时间戳拒收次数

failure_analysis:
  failure_bank_ref: "<path/to/failure_bank_cases.json>"
  top_failure_modes: []                # 如 ["early_grasp", "viewpoint_drift", "chunk_jitter"]
  video_selection_rule: "<e.g., auto-shortest-success-and-median-failure>"
  notes_and_limitations: "<非确定性波动、环境限制或未测维度>"
```

**填表与评审七条硬红线**：

1. **严禁跨轨道混拼**：同一张对比表内，`benchmark.repo_commit`、`observation_action_contract`、`protocol_track`（如 `demo_clean` vs `demo_randomized`、`L0` vs `L1/L2`、`Atomic-Seen` vs `Composite-Unseen`）与 `n_episodes` 必须一致。
2. **强制统计不确定度**：裸百分比不具比较意义；务必附带 `k/n`、二项标准误与 95% Wilson 置信区间（计算与解读见 [§8 闭环评测与统计波动](#evaluation-debugging)）。
3. **隔离归一化与选模划分**：`norm_stats_source_split` 必须严格独立于 `eval`/`test`（参照站内 [π₀.₅ + RECAP 复现](/docs/practices/vla/recap)），且 `val` 与最终 `test` 不可复用同一批种子反复挑 checkpoint（见 [§8.2 防评测过拟合检查清单](#anti-overfitting-checklist)）。
4. **安全指标不可静音**：在安全关键任务或 VLA-Arena Safety 套件上，必须同时登记 `cumulative_cost_mean` 以及对齐 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [RUA 运行时安全理论](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 的 `false_completion_count`、越界、`UNKNOWN_STATE`、急停与帧龄拒收计数，杜绝“鲁莽高成功率”。
5. **反作弊与扰动集隔离**：`perturbed_eval_excluded_from_train` 必须如实填写；若对 LIBERO-Plus/PRO 或 RoboTwin 强随机化分布做了定向数据扩增训练，必须重新命名为域内微调结果，不得冒充零样本泛化。
6. **绑定 Failure Bank 闭环**：把高频失效初始状态固化进 `failure_bank_ref`（呼应 [§8.2 防评测过拟合检查清单](#anti-overfitting-checklist)），每次重训回流后同时检验旧失败修复率与新回归问题。
7. **视频仅作定性辅证**：演示 MP4/GIF 必须写明自动筛选规则（`video_selection_rule`），并随附全量 `summary_metrics` 与数据说明检查项（参见 [具身数据集](/docs/introduction/resources/datasets)）。

:::note 若采用世界模型代理评测须附加防误判审计
当评估环境不是刚体物理仿真或真机、而是生成式/离散扩散世界模型代理（如 RoboScape、WorldEval 或 dWorldEval 类框架）时，切勿把代理得分直接并入上方 `summary_metrics` 或用于取代 `safety_and_guardrails`。请在 YAML 清单中另行挂载 `world_model_proxy` 扩展字段，并严格执行零动作/反向动作负对照、失败种子必现回放与假阳性率分策略标定；完整规范与检查清单见[物理感知世界模型与策略自动评测](/docs/foundations/world-model/world-model-eval-and-physics#hybrid-eval-framework)。
:::

---

## 8. 闭环评测、高频失败排查与防评测过拟合清单 \{#evaluation-debugging}

**训练 Loss 下降绝不等于闭环成功率高！** 站内两套独立实验都留下了醒目实证：

- **Offline Loss 降、在线闭环崩**：在 [Quaddle 第 7 章 SmolVLA 单变量对照](/docs/practices/quadruped/quaddle-mujoco/vla-training)中，352 条数据上的训练 loss 从 18k 步的 `0.073` 一路降到 30k 步的 `0.054` 乃至 43k 步的更低值，但 20 集闭环成功率却从 **`6/20`（30%）→ `5/20`（25%）→ `2/20`（10%）** 发生严重过拟合崩塌。
- **20 回合成功率的统计波动极大**：站内 [ACT CUDA（50k）](/docs/practices/vla/act) 与 [ACT AMD ROCm（10k）](/docs/practices/amd/vla-act) 在 20 回合 MuJoCo 评测中均实测得到 **`10/20`（50%）**，且 CUDA 实验曾出现单次评估恰好失败、扩到 10 回合为 60%、最终 20 回合落回 50% 的波动。按二项分布估计，当真实成功率 $p = 0.5$、评估回合数 $n = 20$ 时，单次评测的标准误高达：

$$
\mathrm{SE} = \sqrt{\frac{p(1 - p)}{n}} = \sqrt{\frac{0.5 \times 0.5}{20}} \approx 0.112 \;\;(11.2\text{ 个百分点})
$$

对应的 95% Wilson 置信区间约为 $[29.9\%, 70.1\%]$。换句话说，在 20 回合里从 45% 涨到 55%（仅差 2 个回合）完全可能只是抽样噪声，不足以宣称策略有显著改进！即使扩大到 $n = 64$（如 [π₀.₅ + RECAP](/docs/practices/vla/recap) 用于验证价值模型的 `libero10_task0_eval` 留出集，含 `27` 成功、`37` 失败 rollout，以此在 `10k` MSE `0.03620` / MAE `0.11694` 与 `20k` MSE `0.03750` / MAE `0.11565` 之间客观选模），在 $p = 0.5$ 时标准误仍有 $6.25$ 个百分点。

### 8.1 高频闭环失败排查表 \{#failure-troubleshooting}

| 常见失败现象 | 核心原因 | 工程解法 |
| :--- | :--- | :--- |
| **机械臂移到物体旁边停住不动** | 示教数据包含过多“起手静止前导帧”或不同方向绕行的多模态冲突 | 裁掉无意义静止前导帧、改用 ACT / Diffusion Policy 动作块或生成式建模 |
| **夹爪总是提前闭合或擦边抓空** | 缺少腕部近景视角、相机-状态时间戳不同步、或动作块执行过长 | 加装腕部相机、核对时间戳延迟、适当缩短执行步长（`n_action_steps` / `T_a`） |
| **训练位姿能成，物体偏移几厘米就失败** | 初始物体分布覆盖太窄，出现 Covariate Shift | 扩大采样的空间与朝向网格，并对高频偏离状态做 **DAgger 式纠偏补采** |
| **换个光照或桌面背景立刻失效** | 视觉编码器过拟合背景纹理 | 启用随机裁剪 / ColorJitter 增强，冻结或低学习率微调预训练视觉骨干 |
| **chunk 边界反复抖动或原地自旋锁死** | 等整段动作队列耗尽才重规划，相邻 chunk 预测方向跳变滑入 OOD 状态 | 提高重规划频率并启用 ACT 式 **Temporal Ensembling**（站内 Quaddle 18k 模型免重训由 `6/20` 升至 `17/20`） |
| **训练 Loss 持续降低但闭环成功率回落** | 小样本多轮训练过拟合离线示教分布 | 降低 epoch/步数上限、按留出集指标与固定种子 rollout 早停选模 |

### 8.2 防评测过拟合检查清单 \{#anti-overfitting-checklist}

在宣称任何模型、数据配比或算法改动“更强”之前，逐条核对以下 7 项：

- [ ] **固定种子与相同初始状态**：对照实验必须共用同一套初始位姿列表与随机种子（如 ACT AMD 版固定 `--seed=1000`；RECAP 要求在相同初始化状态上对比 ACP 与起始策略）。
- [ ] **全量汇总 + 分阶段得分，严禁 Cherry-picking**：主指标必须报告全量 `k/n` 成功率与分阶段进度（如 ACT 的 `avg_max_reward` 及失败分布 `0/1/2`）；GIF/MP4 仅作定性演示，并写明自动筛选规则（例如 `make_eval_artifacts.py` 选最短成功回合）。
- [ ] **报告置信度而非裸百分比**：小样本（如 `n=20`）仅作冒烟回归；比较接近的模型时同步给出 `k/n`、标准误或扩大评估回合数与多训练种子均值。
- [ ] **隔离“选模集（Val）”与“最终测试集（Test）”**：若反复在同一个留出集（如同一批 20 种子或 64 条 rollout）上挑 checkpoint、调 `n_action_steps` 或 CFG 系数，该集合已经被隐式过拟合，重大结论须在未调参的新场景/新种子集上复验。
- [ ] **记录环境与非确定性边界**：写明仿真后端、渲染模式（如 `MUJOCO_GL=egl`）、向量环境差异（如 LeRobot 0.6.1 下 `gym_aloha` 异步 worker 兼容问题）及 GPU 非确定性波动（如 Quaddle 三次独立评测 `17/17/16` 的 `±1` 回合差异）。
- [ ] **同步度量吞吐与安全护栏违规**：参考 [π₀.₆](/docs/foundations/vla/pi06_online_learning) 与 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)，除成功率外同时记录完成耗时/throughput、自恢复次数以及“假完成（false completion）”/工作空间越界事件。
- [ ] **维护失败回归库（Failure Bank）**：把部署或基准中反复出现的失败初始状态固化成专项回归测试，数据回流重训后逐项核验“旧坑是否填平、新坑是否出现”。

---

## 9. 站内完整实战、数据资源与理论入口 \{#hands-on}

- **ACT 双臂操作实战**：[ACT 双臂操作训练实战（CUDA）](/docs/practices/vla/act) · [ACT 双臂操作训练（AMD ROCm）](/docs/practices/amd/vla-act)
- **LeRobot 数据格式与低成本真机采数**：[LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course) · [SO-101 + LeRobot 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real)
- **长时程后训练与轻量 VLA 闭环**：[π₀.₅ + RECAP（LIBERO 复现）](/docs/practices/vla/recap) · [Quaddle 第 6 章：VLA 数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data) · [Quaddle 第 7 章：SmolVLA 微调与 Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
- **数据飞轮与程序化扩增延伸**：[自动化轨迹生成与长程家务基准：MimicGen、DexMimicGen 与 BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)
- **执行安全与契约校验**：[RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) · [机械臂系列总览](/docs/practices/robot-arm/placeholder)
- **数据资源与开源基准索引**：[具身数据集](/docs/introduction/resources/datasets)
- **理论底座与论文精读**：[数据工程与模仿学习理论](/docs/foundations/rl-for-robotics/imitation-learning) · [ACT 原理精读](/docs/foundations/vla/act_action_chunking) · [Diffusion Policy 原理精读](/docs/foundations/vla/diffusion_policy) · [Open X-Embodiment 与数据扩展](/docs/foundations/vla/openx_data_scaling) · [π₀ 架构与训练配方](/docs/foundations/vla/pi0_foundation_model) · [π₀.₅ 开放世界与分层执行](/docs/foundations/vla/pi05_open_world) · [π₀.₆ 在线闭环与优势策略](/docs/foundations/vla/pi06_online_learning) · [人类第一视角视频迁移与超大规模真机数据（VLA 第 16 章）](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [物理感知世界模型与策略自动评测（RoboScape / WorldEval / dWorldEval）](/docs/foundations/world-model/world-model-eval-and-physics)
