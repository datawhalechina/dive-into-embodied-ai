---
title: "具身数据飞轮与开源评测基准全景"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "从自定义任务模仿学习升级到具身数据飞轮：LeRobotDataset Parquet+MP4 数据格式、UMI 手持夹爪与主从遥操作对比、真机/仿真/人类视频混训配方、五大开源基准横向对照与防评测过拟合清单。"
---

# 具身数据飞轮与开源评测基准全景

相比从零写奖励函数做强化学习，**模仿学习（Imitation Learning）**让我们能够通过数十到上百条高质量示教快速跑通抓取、交接、插拔等桌面操作策略。但在真实工程里，“采一批示教 → 训一次模型 → 祈祷它上线能成”几乎一定会撞墙：分布偏移、多源数据无法拼接、离线 loss 好看但闭环崩盘、失败样本白白丢弃。

真正能持续提升成功率的不是某一次调参，而是**具身数据飞轮（Embodied Data Flywheel）**：用标准化存储组织多模态轨迹，按任务阶段选择匹配的采集形态与混训配方，用可复现的开源基准与留出集做诚实评测，再把失败状态与专家纠偏回流成下一轮训练信号。

:::note[证据口径与验证边界]
本章综合站内已核验的工程实证（LeRobot 中文课程讲义、ACT CUDA/ROCm、π₀.₅ + RECAP、Quaddle SmolVLA 与 VLA 理论精读）以及主流采集范式、开源评测基准的结构化对比。文中**不引用未在本仓库核实的排行榜分数、硬件吞吐帧率、显存估值或跨版本变化的任务总数**；具体基准套件与最新协议以各官方仓库为准。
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
- **开放世界语义与长尾物体**：把第一视角人类视频和 Web 图文留在**上层预训练/高层子任务层**，切忌跳过动作对齐把它直接当低层控制标签。

---

## 4. 真机、仿真合成与人类视频三层混训配方 \{#data-mixing}

单一数据源很难同时满足“高物理真实度、海量场景覆盖、强开放语义”三个目标。现代具身基础模型（如站内精读的 [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling)、[π₀](/docs/foundations/vla/pi0_foundation_model)、[π₀.₅](/docs/foundations/vla/pi05_open_world) 与 [π₀.₆ / RECAP](/docs/foundations/vla/pi06_online_learning)）普遍采用分层混训策略。

### 4.1 三层数据源的互补分工 \{#data-tiers}

| 数据层 | 典型构成 | 核心价值 | 固有短板 |
| :--- | :--- | :--- | :--- |
| **第一层：真机数据** | 专家示教、自主部署 rollout、人工纠偏（human-gated DAgger） | 光学、接触、摩擦与执行器滞后完全真实；直接反映真实部署的偏离状态与失败分布 | 采集吞吐受物理时间限制、场景与物体多样性成本高 |
| **第二层：仿真合成轨迹** | 脚本专家轨迹、RL 策略 rollout、域随机化生成数据 | 可并发低成本扩展物体位姿、光照、布局、扰动恢复轨迹，天然带特权真值用于管线回归 | 视觉渲染、软体/接触摩擦与传感器噪声存在 Sim2Real Gap |
| **第三层：人类视频 / Web 多模态** | 第一视角人类操作视频、图文描述、VQA 与目标框标注 | 提供海量常识物体语义、开放世界视觉泛化与多阶段子任务先验（对照 π₀.₅ 的 `WD`/`HL` 作用） | 缺少对齐的机器人低层动作与本体状态标签 |

### 4.2 粗对齐与两阶段“预训练 → 微调”范式 \{#two-stage-mixing}

跨源混训并不要求先彻底消灭 Embodiment Gap。[Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) 证明了**粗对齐（Coarse Alignment）**即可产生可测量的正迁移：

- **输入/输出外壳对齐**：统一视觉视角槽位与分辨率（缺失相机槽位做 mask），统一动作张量维度上限（低维本体做 zero-padding），并在 prompt 中显式写入控制模态标记（如 [π₀.₅](/docs/foundations/vla/pi05_open_world) 的 `<control_mode>` 标记）以区分关节控制与末端控制；
- **分数据集归一化**：各数据源在内部做分位数或统计归一化，避免跨平台量纲互毁，部署端再按目标机器人的统计量反归一化。

在训练调度上，推荐遵循**“先广覆盖预训练、再目标域高质量微调”**的两阶段思路（呼应 [π₀](/docs/foundations/vla/pi0_foundation_model) 与 [π₀.₅](/docs/foundations/vla/pi05_open_world)）：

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

开源仿真基准用于建立**可复现的横向对比坐标系**。选择基准时必须同时看物理引擎、任务时域、模态定义与泛化协议，而不是盲信某个单点成功率。下表聚焦五类最常用于操作策略与 VLA 评测的开源基准（遵循零编造原则，不在此罗列未经本仓库逐一复现验证的跨版本任务计数或排行榜得分）：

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
- **执行安全与契约校验**：[RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) · [机械臂系列总览](/docs/practices/robot-arm/placeholder)
- **数据资源与开源基准索引**：[具身数据集](/docs/introduction/resources/datasets)
- **理论底座与论文精读**：[数据工程与模仿学习理论](/docs/foundations/rl-for-robotics/imitation-learning) · [ACT 原理精读](/docs/foundations/vla/act_action_chunking) · [Diffusion Policy 原理精读](/docs/foundations/vla/diffusion_policy) · [Open X-Embodiment 与数据扩展](/docs/foundations/vla/openx_data_scaling) · [π₀ 架构与训练配方](/docs/foundations/vla/pi0_foundation_model) · [π₀.₅ 开放世界与分层执行](/docs/foundations/vla/pi05_open_world) · [π₀.₆ 在线闭环与优势策略](/docs/foundations/vla/pi06_online_learning)
