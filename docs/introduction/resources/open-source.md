---
title: 开源项目
description: 按领域汇总具身智能 VLA 与模仿学习框架、RUA 智能体工具箱及 ROS 2 MCP 桥接生态（澄清无单一垄断官方仓库），关联一手仓库与站内教程。
sidebar_position: 12
displayed_sidebar: introductionSidebar
---

# 开源项目

按技术栈领域检索原始代码仓库、开源协议边界与站内实践入口。复现时务必同时记录**代码 commit、数据集版本、预训练权重版本与对应许可证**，避免把“仓库代码开源协议”自动等同于“权重商用许可”。

## VLA 与模仿学习框架 \{#vla-frameworks}

<div className="wide-table">

| 项目 | 核心定位与生态要点 | 一手来源 | 站内学习 |
| :--- | :--- | :--- | :--- |
| **LeRobot + `smolvla_base`** | 统一 `LeRobotDataset` 数据格式、多策略训练与端侧部署工具链；`smolvla_base` 提供轻量 Flow Matching VLA 权重（`Apache-2.0`） | [huggingface/lerobot](https://github.com/huggingface/lerobot) · [官方文档](https://huggingface.co/docs/lerobot) · [`lerobot/smolvla_base`](https://huggingface.co/lerobot/smolvla_base) | [LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course) · [第 14 章 §2 SmolVLA](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Quaddle SmolVLA 训练](/docs/practices/quadruped/quaddle-mujoco/vla-training) |
| **OpenVLA** | 开源 7B 视觉语言动作模型训练与微调基线，采用离散动作 token 自回归预测 | [openvla/openvla](https://github.com/openvla/openvla) · [项目主页](https://openvla.github.io/) | [第 5 章：OpenVLA 复现与关键取舍](/docs/foundations/vla/openvla_engineering) |
| **OpenVLA-OFT** | 面向 OpenVLA 的并行解码、动作分块、连续回归与 FiLM（OFT+）优化微调配方；**注意：代码 `MIT` 不等于基座权重 `MIT`** | [moojink/openvla-oft](https://github.com/moojink/openvla-oft) · [项目主页](https://openvla-oft.github.io/) | [第 14 章 §3 OpenVLA-OFT](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) |
| **openpi** | Physical Intelligence 开源的 π₀ / π₀.₅ / π₀-FAST 模型权重、微调与推理参考实现（含 LIBERO 等客户端对接示例） | [Physical-Intelligence/openpi](https://github.com/Physical-Intelligence/openpi) | [第 8 章 π₀](/docs/foundations/vla/pi0_foundation_model) · [第 9 章 π₀.₅](/docs/foundations/vla/pi05_open_world) · [第 10 章 RTC](/docs/foundations/vla/rtc_realtime_execution) · [π₀.₅ + RECAP 复现](/docs/practices/vla/recap) |
| **Isaac-GR00T + `GR00T-WholeBodyControl`** | 人形双系统 VLA 代码库与跨机体适配器；区分 **`GR00T-N1-2B` 基线**与后续 **`N1.7 + GEAR-SONIC`**（`50 Hz` WBC）发行线 | [NVIDIA/Isaac-GR00T](https://github.com/NVIDIA/Isaac-GR00T) · [`nvidia/GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) | [第 14 章 §4.3 演进区分](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Unitree G1 全身进阶](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **ACT** | Action Chunking with Transformers 原始双臂精细操作与 ALOHA 仿真代码 | [tonyzhaozh/act](https://github.com/tonyzhaozh/act) · [项目主页](https://tonyzhaozh.github.io/aloha/) | [第 6 章 ACT](/docs/foundations/vla/act_action_chunking) · [ACT 双臂操作训练](/docs/practices/vla/act) |
| **Diffusion Policy** | 基于条件去噪扩散的连续动作块视觉运动策略参考实现 | [real-stanford/diffusion_policy](https://github.com/real-stanford/diffusion_policy) · [项目主页](https://diffusion-policy.cs.columbia.edu/) | [第 7 章 Diffusion Policy](/docs/foundations/vla/diffusion_policy) |

</div>

选型前核查提示：OpenVLA-OFT 依赖的 Llama 2 衍生权重、以及 GR00T N1 系列预训练权重均适用各自独立的模型许可条款，不同于代码与权重同为 `Apache-2.0` 的 SmolVLA；具体条款对照见 [第 14 章 §6–§7](/docs/foundations/vla/open-weights-vla-and-humanoid-models#selection-and-benchmark)。

## RUA 与机器人智能体工具箱 \{#rua-and-agent-toolkits}

围绕 **Acting / Building / Evolving** 三大范式的开源执行外壳与智能体工具箱（横向机制对比详见 [RUA 第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison)）：

<div className="wide-table">

| 项目 | 主范式与架构亮点 | 一手来源 | 站内学习 |
| :--- | :--- | :--- | :--- |
| **Berkeley BART** | Building + Evolving：包含 `RoboSimStudio`（Real2Sim）、`Graph-as-Policy`（导出 ROS 2 节点，部署期无需在线 LLM）与 `VABAR` 变体基准 | [BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit](https://github.com/BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit) | [RUA 第 3 章 Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) |
| **OpenRUA** | Acting（嵌入回合内轻量 Building）：极简“工作区即外壳”，通用代码智能体直连原生 ROS 2 接口与文档 | [terminalworld/OpenRUA](https://github.com/terminalworld/OpenRUA) · [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) | [RUA 第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Fast-RUA** | Acting + Evolving：卸载空间计算至专用 3D 工具，并对开源权重模型做精简轨迹 SFT + 仿真 RL 后训练降低决策延迟 | [roboterax/Fast-RUA](https://github.com/roboterax/Fast-RUA) · [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) | [RUA 第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **uni-robot-agent** | Acting：四层模块化统一外壳，禁用仿真特权信息，支持多仿真平台与双臂真机及开源/闭源模型切换 | [Open-RUA/uni-robot-agent](https://github.com/Open-RUA/uni-robot-agent) · [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) | [RUA 第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Hebbian RUA** | Acting：Agent / Runtime+Compiler / Motor Controller 三层分离，任务经编译器校验生成不可变编译任务并留存 Trace（MIT） | [Hebbian-Robotics/rua](https://github.com/Hebbian-Robotics/rua) | [RUA 第 1 章 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |

</div>

若希望在**零 GPU、零 ROS 2、零付费 API Key** 的环境下先验证 MCP 协议契约、帧龄门禁、幂等去重与免节流锁存急停，可直接运行站内 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 与 [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness)。

## ROS 2 MCP 生态（`mcp_server_ros2`） \{#ros2-mcp-ecosystem}

:::important 命名澄清：无单一垄断官方仓库
**ROS 2 生态中目前并无单一垄断的官方 `mcp_server_ros2` 仓库。** `mcp_server_ros2` 只是社区对“将 ROS 2 图自省与技能接口封装为 [Model Context Protocol（MCP）](https://modelcontextprotocol.io/) 服务端”这一架构模式的统称。实际选型须按底层传输拓扑（原生 `rclpy` 直连 DDS vs `rosbridge` WebSocket 代理）与只读/安全边界区分：
:::

<div className="wide-table">

| 开源仓库 | 许可证 | 通信架构 | 核心差异与只读 / 安全边界 | 适用定位 |
| :--- | :---: | :--- | :--- | :--- |
| **[`wise-vision/ros2_mcp`](https://github.com/wise-vision/ros2_mcp)** | `MPL-2.0` | 原生 `rclpy` 直连 DDS | 支持 `ROS2_MCP_READONLY=1` / `--read-only` 的 **fail-closed 只读模式**（`server/tool_safety.py` 强制分类，只读时直接从 `tools/list` 卸载写入工具） | 容器化部署与严格只读观测/调试 |
| **[`LCAS/ros2_mcp`](https://github.com/LCAS/ros2_mcp)** | `Apache-2.0` | 原生 `rclpy` 直连 DDS | 偏系统图自省、工作区自定义消息感知与经 `cv_bridge` 向 VLM 提取图像；开启写入控制需在部署侧补齐只读隔离与安全护栏 | 教学、VLM 视觉调试与节点图自省 |
| **[`proxi666/amazing-ros2-mcp`](https://github.com/proxi666/amazing-ros2-mcp)** | `Apache-2.0` | 原生 `rclpy` 后台 spin + FastMCP | 内置 Nav2 导航/航点工具、dry-run 模式、话题黑名单与 `/cmd_vel` 速度钳位 | 移动机器人与 Nav2 仿真原型联调 |
| **[`robotmcp/ros-mcp-server`](https://github.com/robotmcp/ros-mcp-server)** | `Apache-2.0` | `rosbridge_server` + `rosapi` WebSocket 代理 | 跨网段无共享 DDS、兼容 ROS 1 与 ROS 2；未内置确定性技能契约，真机场景须自行叠加白名单与硬件急停旁路 | 混合 ROS 1/2 车队与远程容器桥接 |
| **[`kakimochi/ros2-mcp-server`](https://github.com/kakimochi/ros2-mcp-server)** | `MIT` | 原生 `rclpy` + FastMCP | 极简 `/cmd_vel` 定时发布示例，缺少默认拒绝白名单、独立后置核验与硬件看门狗 | 仅作最小入门参考，**勿直接用于真机** |

</div>

更完整的 DDS vs `rosbridge` 架构权衡、技能契约设计与非幂等 Action 生命周期管理，见 [RUA 第 4 章：ROS 2 原生 MCP 桥接与实时技能节点工程指南](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) 与 [RUA 第 5 章：多机协同编排](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration)。

查找仿真引擎底座请看 [仿真与工具](./tools)，查找数据集与评测基准请看 [具身数据集](./datasets)，查找原论文请看 [论文与研究](./papers)。

整理与来源核对：2026-12-29。
