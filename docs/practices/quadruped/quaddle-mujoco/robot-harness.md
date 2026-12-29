---
title: "9. 具身 Harness 架构：LLM、Agent、Harness 与 Skill 的五元分工"
sidebar_position: 10
displayed_sidebar: practicesQuaddleCourseSidebar
description: "厘清 LLM、Agent、Robot Harness、Skill 与底层控制器的职责边界，剖析事件驱动状态机、证据门禁与独立评审器设计，用 Quaddle 两站巡检跑通可验收任务。"
---

# 9. 具身 Harness 架构：LLM、Agent、Harness 与 Skill 的五元分工

第 8 章用“确定性编排器 + 反射层 + 冻结 L2 VLA 技能”打破了端到端小模型的架构天花板。但一旦把机器人放到真实任务里——传感器会漂移、相机缓存会卡死、通道会临时封堵、上层模型可能超时或吐出非法指令——你会发现：**把策略跑通只占工程的 30%，让系统在异常下依然可验证、不误报、能安全停车，靠的是具身 Harness（Robot Harness）**。

本章以 Quaddle **桌面两站巡检**（到 A 点停稳拍红色标记 → 到 B 点停稳拍蓝色标记 → 在终点区域停车）为载体，建立模块 4 的系统架构认知。

## 1. 五元分工：谁该做决策，谁该守底线？ \{#roles}

很多团队把所有逻辑一股脑塞进大语言模型 prompt，结果既慢、又贵，还把传感器过期、急停超时这类必须确定性执行的底线交给了概率采样。具身系统的健康分层应当明确五类组件的边界：

| 系统层级 | 核心职责 | 在 Quaddle 两站巡检 / VLA 任务中的实例 |
| :--- | :--- | :--- |
| **LLM（大语言模型）** | 根据自然语言任务、历史状态与候选集合做**低频语义判断** | 决定执行顺序（`A_then_B` / `red_then_blue`）或在条件变化时 `abort` |
| **Agent（规划包装）** | 组织任务上下文与允许动作列表（`allowed_actions`），向 LLM 发起调用并校验返回合法性 | `PlannerBackend`：默认零 API Key 确定性脚本（`fixture`），可热插拔真实 OpenAI 兼容模型（`openai`） |
| **Robot Harness（执行外壳）** | 维护任务状态机、调度技能、校验位姿与证据新鲜度、处理故障恢复与安全兜底、产出可回放日志 | 拒绝帧龄 `> 0.25 s` 的旧画面、检测定位残差 `> 4.5 cm` 停步重定位、限制补拍次数、记录失败原因与 `trace.json` |
| **Skill（原子技能）** | 封装可独立测试的闭环机器人能力（确定性控制器或 VLA 策略） | `navigate(A)`、`inspect(A)`、`vla_navigate(color)`、`stop()` |
| **底层控制器 / 固件** | 高频执行运动原语并守住关节/姿态物理约束 | 仿真 `CommandController` / `CPGStepper`；真机 `OpenCatBridge` |

```mermaid
flowchart TD
    U["用户发起任务（巡检或复合语言指令）"] --> H["Harness 建立任务状态机与安全门禁"]
    H -->|"低频：开始或遇到开放异常"| A["Agent 向可插拔 LLM 提交状态与候选动作"]
    A -->|"返回合法计划（非法或超时则降级 abort）"| S["Harness 调度 Skill（导航 / VLA / 拍照）"]
    S --> Q["Quaddle 行走、停稳、采集证据"]
    Q --> C{"位姿可信且证据新鲜有效？"}
    C -->|"满足门禁"| E["记录带时间戳证据，推进下一阶段或结束"]
    C -->|"已知可恢复故障"| F["本地确定性恢复：停步重定位或重拍"]
    F --> S
    C -->|"恢复耗尽 / 通道封闭 / 摔倒"| X["立刻安全停车，如实报告未完成"]
```

这种“低频语义判断 + 本地确定性执行外壳 + 可测试原子技能（含动作策略模型）”的思路，与具身前沿将长程规划和执行校验解耦的研究方向高度一致（参考 [CoRL The Harness](https://web.eecs.umich.edu/~stellayu/publication/2026harnessCoRLL.html) 与 [四足巡检 HROS](https://arxiv.org/abs/2609.11225)）。更完整的理论推导（端到端延迟预算、观测新鲜度边界、MCP 技能契约、`robotd`/持久化 Python 内核分层与 Temporal Verifier）见 [RUA 第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)。

## 2. 三种调度架构对比：`fixed` vs `step` vs `event` \{#supervisors}

为了用实验而不是口号证明 Harness 校验层的价值，本工程在同一份 MuJoCo 走廊模型、同一套步态和同一个独立评审器上，并行实现三种调度模式（源码位于 `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py`）：

| 调度模式 | 决策触发频率 | 本地定位/帧龄门禁 | 典型工程表现 |
| :--- | :--- | :---: | :--- |
| **`fixed`（固定规则）** | 零模型调用，硬编码固定路线 | 开启 | 无故障和已知故障都稳，但无法响应自然语言条件变更 |
| **`step`（逐步全托管）** | 每次导航/拍照/结束前都请 Agent 选下一步 | 关闭（直接相信单步返回） | 一旦出现定位漂移或缓存旧帧，立刻产生**误报完成（False Completion）** |
| **`event`（事件驱动 Harness）** | 仅在任务开始或开放异常时请 Agent 决策；高频监控下沉本地 | 开启（与 `fixed` 同款本地门禁） | 兼具任务灵活性与确定性可靠性，零误报且大幅减少 LLM 调用次数 |

## 3. 独立评审器与不可篡改的证据合同 \{#verifier}

具身系统验收的大忌是“**执行器自己说完成了就算完成**”。Harness 运行时把**执行记录**和**独立评审（Verifier）**彻底拆开：

1. **证据对象必须自带元信息**：每次拍摄记录必须同时绑定 `image` 路径、采集时刻 `t`、帧生成时间戳 `stamp`、真实来源站点 `station`、拍摄位姿 `pose` 与颜色识别结果 `color`。
2. **评审器只认物理真值与原始证据**：独立核验 5 条硬条件同时满足才判 `verified = true`：
   - A → B 访问顺序正确；
   - 拍摄真实位置落在该站点 `8.5 cm` 容差内，且图像来源确实是该站点；
   - 帧龄 `t - stamp <= 0.25 s` 且颜色与要求一致（A 红 / B 蓝）；
   - 最终停在终点区域 `8.5 cm` 内；
   - 全程障碍碰撞 `contact_ticks == 0` 且无摔倒。
3. **区分“未完成”和“误报完成”**：通道封闭时安全停住并上报 `claimed = false` 属于**正确行为**；拿着 A 站旧图当 B 站交差并声称 `claimed = true`，则被抓为致命的 `false_completion = true`。

## 4. 动手运行：名义走廊巡检与 HTML 回放 \{#reproduce}

课程已将 Quaddle 专用 Harness 统一收口到 `codes/practices/quadruped/quaddle-mujoco/harness/`（与第 1–8 章共享 `.venv` 或 `.venv-rl`，零外部 API Key 即可确定性运行）：

```bash
cd codes/practices/quadruped/quaddle-mujoco

# 在无故障名义场景下对比 fixed / step / event 三种调度，并生成交互式回放
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario nominal --mode all --seeds 0 \
  --output outputs/harness-nominal
```

运行完成后打开 `outputs/harness-nominal/index.html`：
- 左侧画布同步绘制**绿线（仿真真值轨迹）**与**橙线（模拟里程计）**，拖动时间轴可逐帧查看事件流；
- 右侧面板列出每张机载前视相机（`head_cam`）实拍画面、帧龄与“已采纳 / 已拒绝”判定；
- 原始日志保存在每个子目录的 `trace.json` 与根目录的 `summary.json`。

名义工况下三种模式都能拿满分——真正的差距只有在注入传感器故障和接入 VLA 后才会暴露。进入 [第 10 章：故障注入、可插拔 LLM 与 VLA-in-Harness 闭环实战](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)。

## 5. 关联章节与双向链接 \{#references}

- [RUA 理论第 0 章：系列导览与学习地图](/docs/foundations/agentic-robotics/intro)
- [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA 理论第 3 章：Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA 机械臂 MCP 沙盒实战：契约、护栏与故障自恢复](/docs/practices/robot-arm/rua-mcp-sandbox)（直达 [§4.1 延迟、帧龄与急停旁路对照实验矩阵](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)）
- [双足与人形高层任务规划：Agentic 长程技能编排与异常恢复](/docs/practices/humanoid/task-planning-demo/placeholder)
- [Quaddle 第 10 章：故障注入、可插拔 LLM 与 VLA-in-Harness 闭环实战](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
