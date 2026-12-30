---
title: "机械臂系列"
description: "机械臂与桌面操作项目总览：MuJoCo 连续控制与 DDPG、ACT 双臂模仿学习、π₀.₅ + RECAP 长时程 VLA、LeRobot + SO-101 真机部署、纯 CPU RUA MCP / ReKep 2D / 物理安全包络 / CBF-QP / 异步 RUA 时延 / 共形预测求助沙盒，以及双臂协同阻抗控制与内力分配沙盒。"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
---

# 机械臂系列

围绕机械臂与双臂桌面操作，串联**物理仿真与连续控制**（MuJoCo + DDPG）、**模仿学习与视觉-语言-动作大模型**（ACT + π₀.₅ RECAP），以及**开源工具链与低成本硬件部署**（LeRobot + SO-101）三条实战主线。

## 🗂️ 项目总览 \{#projects}

| 分类 | 项目 | 简介 |
| :--- | :--- | :--- |
| 仿真与连续控制 | [MuJoCo 仿真入门](./mujoco-arm-pick-place) | 搭建第一个 MuJoCo 物理环境，掌握 MJCF 模型加载与 Python 闭环控制接口 |
| 仿真与连续控制 | [DDPG 连续控制实验（3 篇）](./ddpg-mujoco/reacher-v5) | 用纯 PyTorch 单文件实现 DDPG，依次攻克 `InvertedPendulum`、`Reacher` 末端追踪与 `Pusher` 接触推物 |
| 模仿学习与双臂操作 | [ACT 双臂操作训练实战](/docs/practices/vla/act) | 基于 ALOHA Transfer Cube 示教数据完成 50k 训练、动作分块预测与 20 回合 MuJoCo 闭环评测 |
| AMD 专区实测 | [ACT 双臂操作训练｜AMD ROCm](/docs/practices/amd/vla-act) | 在 Radeon GPU 上以 BF16 完成 ACT 快速训练、断点续训、闭环评估与回放导出 |
| 长时程 VLA 复现 | [π₀.₅ + RECAP：LIBERO 复现](/docs/practices/vla/recap) | 基于 OpenPI 与 4,096 条 LIBERO rollout，跑通分布式价值头、优势标注与 ACP 策略微调 |
| 数据与算法讲义 | [LeRobot 中文课程讲义](./data-collection/lerobot-course) | 系统梳理经典机器人学瓶颈、`LeRobotDataset` 数据结构与端到端机器人学习工具链 |
| 真机部署 | [SO-101 + LeRobot 真机教程](./data-collection/so101-lerobot-real) | 完成 SO-101 机械臂串口连通、低风险回零安全检查与首次真机动作回放 |
| RUA 与安全执行 | [RUA 机械臂 MCP 沙盒实战](./rua-mcp-sandbox) | 纯 Python 3 标准库实现 20 Hz 桌面抓放沙盒、MCP JSON-RPC 2.0 契约、硬安全围栏、8 类故障注入与双帧时序自恢复 |
| RUA 与安全执行 | [ReKep 风格 2D 约束优化沙盒](./rekep-constraint-sandbox) | 纯 Python 3 标准库实现 2D `SE(2)` 刚体附着、阻尼 LM 多起点与防隧穿路径优化、冲突拒收及有界回溯监控（13 项单测） |
| RUA 与安全执行 | [物理安全包络与碰撞能量沙盒](./safety-envelope-sandbox) | 纯 Python 3 标准库实现 100 Hz 物理安全包络（SSM 闭式反解、两体碰撞力/压强与夹挤、反射惯量、减速度违背与严格急停复位，16 项单测） |
| RUA 与安全执行 | [控制屏障函数（CBF-QP）实时安全滤波沙盒](./cbf-safety-filter-sandbox) | 纯 Python 3 标准库实现 100 Hz 2D 点质量 CBF-QP 滤波（闭式单约束投影、精确 2D 有效集 KKT、双障碍对称死锁与漂移饱和不可行 `fail-closed`，12 项单测） |
| RUA 与安全执行 | [异步 Action-Stop 解耦 RUA 时延沙盒](./async-rua-latency-sandbox) | 纯 Python 3 标准库实现 100 Hz 合成教学基准：对比串行阻塞、3D 卸载与异步 `QuickSpotter` 在四档 $\gamma$、突发危险急停、尾部抖动与帧过期下的表现（12 项单测） |
| RUA 与安全执行 | [共形预测不确定性校准与主动求助决策沙盒](./conformal-abstention-sandbox) | 纯 Python 3 标准库实现 KnowNo 风格合成多选任务校准与三态路由：`Decimal` 精确分位数秩、$k > n \Rightarrow +\infty$ 保守求助、空集 `FAIL_CLOSED_ABSTAIN` 拒回退与分布漂移重校准（12 项单测） |
| 双臂协同与柔顺力控 | [双臂协同阻抗控制与内力分配沙盒](./bimanual-impedance-sandbox) | 纯 Python 3 标准库实现 `500 Hz` 6-DoF 双臂搬运沙盒、加权伪逆与 `m/mm` 不变性、零空间钳位与摩擦锥防滑救援 |
| 工程扩展 | [ROS 2 机械臂控制](./ros2-arm-control/placeholder) / [具身数据飞轮与评测基准](./imitation-learning/placeholder) / [自动化轨迹生成与 BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | `ros2_control` + MoveIt 2 真机控制链路、LeRobot 数据飞轮与五大开源基准，以及 MimicGen / DexMimicGen 轨迹扩增与 BEHAVIOR-1K 长程家务评测 |

## 🎬 典型演示 \{#demos}

### 模仿学习与 VLA 双臂 / 桌面操作 \{#vla-demos}

| [![ACT ALOHA 双臂方块交接](../vla/act/figs/act_50k_success.gif)](/docs/practices/vla/act)<br/>**[ACT · ALOHA 双臂方块交接](/docs/practices/vla/act)**<br/>50k 训练 · 100 帧动作块 · MuJoCo 20 回合评测 | [![ACT AMD ROCm 双臂操作](../amd/vla-act/figs/act_rocm_10k_success.gif)](/docs/practices/amd/vla-act)<br/>**[ACT · AMD ROCm 双臂操作](/docs/practices/amd/vla-act)**<br/>Radeon R9700 BF16 · 10k 快速收敛与闭环回放 | [![RECAP LIBERO 长时程操作与价值曲线](../vla/recap/videos/state_030_success_value.gif)](/docs/practices/vla/recap)<br/>**[π₀.₅ + RECAP · LIBERO 长时程操作](/docs/practices/vla/recap)**<br/>OpenPI 分布式价值预测 + ACP 优势条件微调 |
| :---: | :---: | :---: |

### MuJoCo 连续控制与 DDPG 机械臂基线 \{#ddpg-demos}

| [![DDPG InvertedPendulum 连续稳摆](./ddpg-mujoco/invertedpendulum-v5/figs/invertedpendulum-success.gif)](./ddpg-mujoco/invertedpendulum-v5)<br/>**[DDPG InvertedPendulum-v5](./ddpg-mujoco/invertedpendulum-v5)**<br/>Actor-Critic 连续动作空间最小可运行基线 | [![DDPG Reacher 二维机械臂目标追踪](./ddpg-mujoco/reacher-v5/reacher-success.gif)](./ddpg-mujoco/reacher-v5)<br/>**[DDPG Reacher-v5](./ddpg-mujoco/reacher-v5)**<br/>2-DoF 平面机械臂末端实时追踪随机目标点 | [![DDPG Pusher 七维机械臂推物](./ddpg-mujoco/pusher-v5/figs/pusher-baseline.gif)](./ddpg-mujoco/pusher-v5)<br/>**[DDPG Pusher-v5](./ddpg-mujoco/pusher-v5)**<br/>7-DoF 机械臂接触推物操作与稀疏奖励分析 |
| :---: | :---: | :---: |

### LeRobot 工具链与真机入门预览 \{#lerobot-demos}

| [![LeRobot 中文课程讲义封面](./data-collection/lerobot-course/figs/banner.webp)](./data-collection/lerobot-course)<br/>**[LeRobot 中文课程讲义](./data-collection/lerobot-course)**<br/>Unit 0–2 完整中文整理：运动学、数据集设计与机器人学习范式 | [![经典机器人学与机器人学习对比](./data-collection/lerobot-course/figs/classical-vs-robot-learning.webp)](./data-collection/so101-lerobot-real)<br/>**[SO-101 + LeRobot 真机教程](./data-collection/so101-lerobot-real)**<br/>从串口校验、安全回零到真实机械臂基础轨迹回放 |
| :---: | :---: |

## 🧭 内容大纲 \{#outline}

### 1. MuJoCo 仿真与 DDPG 连续控制 \{#mujoco-ddpg}

适合作为机械臂强化学习的第一站：所有 DDPG 脚本均为单文件纯 PyTorch 实现（约 330 行），便于对照公式逐行拆解 `ReplayBuffer`、目标网络软更新与探索噪声设计。

| 篇章 | 内容 |
| :--- | :--- |
| [MuJoCo 仿真入门](./mujoco-arm-pick-place) | MuJoCo 安装、MJCF 场景加载与 `mujoco.viewer` Python 交互控制 |
| [DDPG InvertedPendulum-v5](./ddpg-mujoco/invertedpendulum-v5) | 连续动作裁剪、TD 目标引导与 20k 步快速收敛验证 |
| [DDPG Reacher-v5](./ddpg-mujoco/reacher-v5) | 二维机械臂关节力矩控制、末端误差奖励与 GIF 录制导出 |
| [DDPG Pusher-v5](./ddpg-mujoco/pusher-v5) | 七自由度机械臂接触推物、多阶段奖励权衡与 250k 步基线对比 |

### 2. 模仿学习与 VLA 双臂 / 长时程操作 \{#vla-manipulation}

从经典的 CVAE + Transformer 动作分块策略（ACT），进阶到基于视觉-语言-动作基座模型（π₀.₅）的价值引导自我进化（RECAP）。

| 篇章 | 内容 |
| :--- | :--- |
| [ACT 双臂操作训练实战（CUDA）](/docs/practices/vla/act) | 50 条人类示教轨迹加载、100 帧 Action Chunking、bfloat16 训练与多回合成功率统计 |
| [ACT 双臂操作训练（AMD ROCm）](/docs/practices/amd/vla-act) | ROCm 独立依赖锁、Radeon R9700 BF16 训练吞吐实测、断点续训与闭环视频导出 |
| [π₀.₅ + RECAP：LIBERO 长时程复现](/docs/practices/vla/recap) | RLinf 数据校验、分布式价值头训练、优势标签生成、ACP 策略微调与 LIBERO 实时价值曲线可视化 |

### 3. LeRobot 数据工程与 SO-101 真机部署 \{#real-arm}

打通“数据集理解 → 工具链上手 → 真实机械臂安全上电执行”的最后一公里。

| 篇章 | 内容 |
| :--- | :--- |
| [LeRobot 中文课程讲义](./data-collection/lerobot-course) | Hugging Face Robotics Course Unit 0–2 中文重排：平面机械臂运动学、`LeRobotDataset` 时序结构与数据驱动方法演进 |
| [SO-101 + LeRobot 真机教程](./data-collection/so101-lerobot-real) | Ubuntu 环境配置、USB 串口与供电排查、Home 回零安全测试与真机动作回放清单 |
| [ROS 2 机械臂控制实战](./ros2-arm-control/placeholder) | `ros2_control` 硬件接口、MoveIt 2 轨迹规划与机械臂安全执行链路 |
| [具身数据飞轮与开源评测基准全景](./imitation-learning/placeholder) | LeRobotDataset 格式与陷阱、UMI vs 主从遥操作对比、真机/仿真/人类视频混训配方、五大开源基准横向对照与防评测过拟合清单 |
| [自动化轨迹生成与长程家务基准](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | MimicGen $\mathrm{SE}(3)$ 子任务扩增、DexMimicGen 双臂异步/协同/顺序约束、BEHAVIOR-1K（OmniGibson / BDDL / Object States）与纯 CPU 质量审计清单 |

### 4. RUA 运行时与安全执行 \{#rua-safety}

将 [RUA 理论第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 的执行外壳蓝图落地为零外部依赖的桌面机械臂最小闭环。

| 篇章 | 内容 |
| :--- | :--- |
| [RUA 机械臂 MCP 沙盒实战](./rua-mcp-sandbox) | MCP JSON-RPC 2.0 工具契约、单写者串行队列与幂等去重、制动距离限速、免节流锁存急停、`UNKNOWN_STATE` 隔离与 10 场景 `naive` vs `harness` 对照 |
| [ReKep 风格 2D 关系关键点约束优化沙盒](./rekep-constraint-sandbox) | 2D `SE(2)` 刚体附着传播、三类标量约束与 `fail-closed` 检查、阻尼 LM 活跃集雅可比与段中点防隧穿优化、四态冲突拒收及迟滞/熔断回溯监控 |
| [协作机器人物理安全包络与碰撞能量沙盒](./safety-envelope-sandbox) | ISO/TS 15066 直觉教学沙盒：两体碰撞力/压强与夹挤、反射惯量折算、SSM 保护性分离距离与闭式反解、帧龄耗尽 `fail-closed`、减速度违背告警与严格 `operator_ack is True` 复位（16 项单测） |
| [控制屏障函数（CBF-QP）实时安全滤波沙盒](./cbf-safety-filter-sandbox) | 2D 点质量速度级 CBF-QP 教学沙盒：圆盘与盒边界屏障、可选漂移与执行器饱和、闭式与精确 2D 有效集 KKT 求解、$\alpha$ 灵敏度、双障碍对称死锁检测与真实不可行 `fail-closed` 制动（12 项单测） |
| [异步 Action-Stop 解耦 RUA 调度与时延评测沙盒](./async-rua-latency-sandbox) | `100 Hz` 合成教学基准：对照串行阻塞、3D 感知卸载与 FlashRUA 风格 `QuickSpotter` 异步解耦在四档 $\gamma$ 时钟漂移、移动目标拦截、突发危险急停、慢规划尾部抖动突增与传感帧过期下的响应延迟、超调与制动距离（12 项单测） |
| [共形预测不确定性校准与主动求助决策（KnowNo 风格）沙盒](./conformal-abstention-sandbox) | 合成多选任务分布教学仿真：多可行答案最小非一致性分数、`Decimal` 精确分位数秩、$k > n \Rightarrow +\infty$ 保守兜底、空集 `FAIL_CLOSED_ABSTAIN` 拒回退 `argmax`、与 `greedy_argmax` / 固定阈值对比及分布漂移重校准（12 项单测） |

### 5. 双臂协同与柔顺力控 \{#bimanual-impedance}

将 [VLA 第 15 章闭链力学](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) 与 [6. 阻抗与力控](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox) 落地为零外部依赖的 6-DoF 双臂搬运仿真沙盒。

| 篇章 | 内容 |
| :--- | :--- |
| [双臂协同阻抗控制与内力分配仿真沙盒](./bimanual-impedance-sandbox) | 抓取矩阵对偶与功率守恒、特征长度加权伪逆与 `m/mm` 单位缩放不变性、零空间内力安全钳位、单侧接触与库伦静摩擦锥滑移、自适应增压防滑救援及 11 项确定性单测 |
