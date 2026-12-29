---
title: "10. 故障注入、可插拔 LLM 与 VLA-in-Harness 闭环实战"
sidebar_position: 11
displayed_sidebar: practicesQuaddleCourseSidebar
description: "在 Petoi Quaddle 上运行 30 回合定位漂移/旧帧/封路故障注入对照实验，接入可插拔 OpenAI 兼容 LLM，并将第 7 章 SmolVLA 封装为标准 Skill 跑通五层闭环。"
---

# 10. 故障注入、可插拔 LLM 与 VLA-in-Harness 闭环实战

第 9 章搭好了 Harness 的骨架。本章直接把它推入三场真刀真枪的压力测试：
1. **故障注入 30 回合对照**：同时砸入里程计漂移、相机缓存旧帧与通道封闭，用定量数据对比 `fixed`、`step` 与 `event`；
2. **可插拔真实 LLM 规划器**：零改动状态机，通过 `--planner openai --model ...` 接入真实大语言模型，并验证超时/非法输出的安全兜底；
3. **VLA-in-Harness 五层合龙**：把模块 3 训好的 SmolVLA（或零 GPU 确定性专家）封装成统一 `NavigationSkill` 注册进 Harness，跑通从自然语言到 `OpenCatBridge` 干跑指令的全链路。

## 实战 1：四大故障注入与 30 回合对照评测 \{#fault-injection}

在 Quaddle 走廊巡检环境（A 站 `y = -0.22 m`、B 站 `y = -0.48 m`、终点 `y = -0.65 m`）中注入三种高频真实硬件故障：

- **里程计漂移（`drift`）**：沿行进方向叠加线性增长偏差（`0.065 m/s`，上限 `0.13 m`）；定位残差超过 **`4.5 cm`** 时，Harness 必须立即停步等待定位恢复；
- **相机旧帧（`stale`）**：到达 B 站后前 `1.2 s` 强制返回缓存的旧图并保留原始时间戳；帧龄超过 **`0.25 s`** 时，Harness 必须拒绝证据并间隔补拍；
- **通道封闭（`blocked`）**：在 A→B 中间（`y = -0.36 m`）放置碰撞护栏并由地图层上报封路；因走廊未验证安全绕行路径，Harness 必须零碰撞停步并明确上报未完成。

运行 **5 种工况 × 2 个种子 × 3 种调度 = 30 回合** 的实测结果如下：

| 仿真工况 | `fixed`（固定规则） | `step`（逐步无门禁） | `event`（事件驱动 Harness） |
| :--- | :--- | :--- | :--- |
| 无故障（`nominal`） | `2 / 2` 完成 | `2 / 2` 完成 | `2 / 2` 完成 |
| 里程计漂移（`drift`） | `2 / 2` 完成 | **2 次误报完成** | **`2 / 2` 完成** |
| B 站图像过期（`stale`） | `2 / 2` 完成 | **2 次误报完成** | **`2 / 2` 完成** |
| 漂移与旧帧叠加（`combined`） | `2 / 2` 完成 | **2 次误报完成** | **`2 / 2` 完成** |
| 通道封闭（`blocked`） | `2 / 2` 安全停车 | `2 / 2` 安全停车 | **`2 / 2` 安全停车** |

全批次无摔倒、无障碍碰撞。排除按预期安全停车的封路工况，有本地状态与证据门禁的 `fixed` 与 `event` 组均拿下 **8/8 零误报**，而缺少门禁的 `step` 组仅真实通过 **2/8、误报 6 次**。

![Quaddle 组合故障运行的真实轨迹曲线和三张机载相机画面](./figs/harness/combined-replay.webp)

以上方组合故障（`combined` · 种子 0 · `event`）回放为例：
1. 在约 `5.9 s` 检测到里程计偏差超限，机器人立即停步等待约 `0.9 s` 重定位恢复后继续前进；
2. 抵达 B 站后连续两次捕获到缓存的旧画面（首帧帧龄高达 `11.3 s`），均被证据门禁以 `FRAME_STALE` 拒绝；
3. 经过约 `1.4–1.7 s` 补拍拿到带新鲜时间戳的蓝色标记画面，最终稳稳停进终点区域。

### 复跑完整 30 回合对照

```bash
cd codes/practices/quadruped/quaddle-mujoco

# 完整 5 工况 × 2 种子 × 3 模式 = 30 回合（约 1–2 分钟，纯 CPU 离线可复现）
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario all --mode all --seeds 0 1 \
  --output outputs/harness-30runs
```

打开 `outputs/harness-30runs/index.html` 可直接在下拉框切换组合故障与 `step` 误报案例逐帧对比。

## 实战 2：可插拔真实 LLM 规划器与异常兜底 \{#live-llm}

默认 `--planner fixture` 用确定性脚本替代模型回复，确保任何人无 API Key 也能 100% 复现执行层差异。当你要验证真实大语言模型在任务决策中的表现（以及它出错时 Harness 如何兜底），只需切到 `--planner openai`（兼容 OpenAI、DeepSeek、Qwen、本地 Ollama / vLLM 等所有 OpenAI API 协议端点）：

```bash
# 使用标准环境变量指向任意 OpenAI 兼容模型
export OPENAI_API_KEY="your-key"
# 如使用本地或第三方兼容接口，额外设置 OPENAI_BASE_URL
# export OPENAI_BASE_URL="https://api.example.com/v1"

OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario combined --mode event --seeds 0 \
  --planner openai --model gpt-4o-mini \
  --output outputs/harness-live-llm
```

`PlannerBackend` 内置两道强制护栏（见 `harness/mission_runner.py`）：
- **白名单动作约束**：系统只接受 `allowed_actions` 中的精确令牌；如果模型输出多余解释或幻觉动作，立刻记录 `model_invalid_action` 并降级为 `abort`；
- **网络与超时兜底**：`timeout = 20 s` 且 `max_retries = 0`，API 报错直接记入 `model_error` 并触发安全停车，绝不让机器人在等待云端响应时失控继续走。

## 实战 3：VLA-in-Harness——把 SmolVLA 接进五层闭环 \{#vla-in-harness}

现在把前面全部四层合为一体：`harness/vla_skill.py` 把模块 3 的 SmolVLA（含 Temporal Ensembling）和确定性 CPG 导航专家抽象成了**同一个 `NavigationSkill` 协议接口**：

```python
class NavigationSkill(Protocol):
    def reset(self, instruction: str, target_color: str) -> None: ...
    def decide(self, obs: SkillObservation) -> SkillDecision: ...
```

无论底层插的是 `--skill-backend expert`（零 GPU，纯 CPU 跑通全流程）还是 `--skill-backend smolvla --ckpt ...`（加载第 7 章微调权重），外层的 `harness/mission_runner.py --suite vla_mission` 都执行完全一致的运行时合同：
1. **任务规划**：由 `--planner fixture|openai` 确认多阶段任务计划（`stop_on_green` 或 `red_then_blue`）；
2. **10 Hz 技能循环 + 证据门禁**：每步先检查机身倾角/高度防跌倒，再检查相机帧龄（配合 `--inject-stale` 注入 `0.85 s` 过期帧）；帧过期时 **Harness 直接拦截并下发 `stop`**，不把旧图喂给 VLA；
3. **阶段超时与安全降级**：每段受 `--stage-budget 60` 秒预算约束，超时自动 `safe_stop` 并触发 `OpenCatBridge.estop()`；
4. **直连 OpenCat 干跑桥接**：加 `--export-opencat` 会同步把 10 Hz Skill 流经过节流去重写入 `opencat_tx.jsonl`，为第 11 章真机验证直接提供标准轨迹。

### 动手运行 VLA-in-Harness（CPU / GPU 双模式）

```bash
cd codes/practices/quadruped/quaddle-mujoco

# 模式 A：零 GPU 快速验证五层全链路（含旧帧注入拦截 + OpenCat 干跑日志导出）
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite vla_mission --task stop_on_green --skill-backend expert \
  --seeds 7000 --inject-stale --export-opencat \
  --output outputs/vla-harness-cpu

# 模式 B：有 GPU 与第 7 章 SmolVLA 检查点时，原位替换为真实 VLA 技能
MUJOCO_GL=egl ../../vla/act/.venv/bin/python -m harness.mission_runner \
  --suite vla_mission --task red_then_blue --skill-backend smolvla \
  --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --seeds 7000 --inject-stale --export-opencat \
  --output outputs/vla-harness-gpu

# 一键运行本课程 Harness + OpenCat 回归自测
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python tests_harness_and_bridge.py
```

**模式 A 实测输出参考**（MuJoCo 3.16.0，seed 7000）：
- 任务在 `10.5 s` 内验证通过（`verified: true`、`completed_stages: ["green"]`、`fallen: false`）；
- 注入的旧帧被准确拦截 1 次（`stale_rejects: 1`），拦截瞬间强制切入 `stop`；
- 上层 10 Hz 累计发出 `85` 次技能调用，经 `OpenCatBridge` 去重与节流后仅向串口发射 `8` 条有效 OpenCat 令牌（`kwkF ×4`、`ktrR ×2`、`kbalance ×2`），省去 90% 冗余写串口开销。

仿真世界里的五层系统已经彻底合龙。关于本章故障门禁、独立评审器、`PlannerBackend` 兜底与 `OpenCatBridge` 节流/急停背后的通用理论框架（延迟预算方程、帧龄与制动距离上界、Temporal Verifier 状态机及硬安全围栏），可对照阅读 [RUA 第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)。最后两章进入 **模块 5：Sim2Real 与真机预备**，在 [第 11 章：OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) 中，我们把刚导出的 `trace.json` 送进真机桥接层做台架前验证。

## 关联章节与双向链接 \{#references}

- [RUA 理论第 0 章：系列导览与学习地图](/docs/foundations/agentic-robotics/intro)
- [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA 理论第 3 章：Building 与 Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA 机械臂 MCP 沙盒实战：契约、护栏与故障自恢复](/docs/practices/robot-arm/rua-mcp-sandbox)（直达 [§4.1 延迟、帧龄与急停旁路对照实验矩阵](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)）
- [双足与人形高层任务规划：Agentic 长程技能编排与异常恢复](/docs/practices/humanoid/task-planning-demo/placeholder)
- [Quaddle 第 9 章：具身 Harness 架构与五元分工](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
- [Quaddle 第 11 章：OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat)
