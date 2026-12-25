---
title: "Petoi Quaddle 从零到一：控制 · VLA · Harness"
sidebar_position: 1
displayed_sidebar: practicesQuaddleCourseSidebar
description: "围绕 Petoi Quaddle 四舵机桌面四足机器人，构建从闭链建模、46 项技能库、残差 PPO、10GB 显存 SmolVLA、具身 Harness 到 OpenCat 真机桥接的完整 12 章全栈实战课程。"
---

# Petoi Quaddle 从零到一：控制 · VLA · Harness

import QuaddleSimulator from '@site/src/components/QuaddleSimulator';

如果给你一台只有 **4 个主动舵机** 的桌面四足机器人 [Petoi Quaddle](https://huggingface.co/petoi/quaddle)，你能把它做到什么程度？能不能从最底层的闭链机构建模与周期步态起步，一路走完 **46 项手柄技能库 → 残差 PPO 爬台阶 → 10GB 显存 SmolVLA 语言视觉导航 → 具身 Harness 容错与 VLA-in-Harness 编排 → OpenCat 真机桥接** 的全栈闭环？

本课程给出一条可复现、诚实标注物理与算法边界的端到端工程路线。全课以同一份未修改的 MuJoCo 闭链模型（`codes/practices/quadruped/quaddle-mujoco/models/scene.xml`）和同一套底层技能契约为底座，你可以先在浏览器里直接试玩，再按自己的硬件条件选择对应学习路线。

**petoi ai family** · [家庭空间仿真实践](/docs/practices/quadruped/quaddle-mujoco/petoi-ai-family) · [Scout 真机验证计划](/docs/practices/quadruped/quaddle-mujoco/petoi-ai-family-real)

## 30 秒在线体验：浏览器实时 MuJoCo 仿真 \{#live-demo}

<QuaddleSimulator />

点击“加载在线仿真”后自动获得键盘焦点，可直接按 `WASD` / 方向键即按即走，或点击“经典行走”体验周期步态，再切换到下方 **Petoi 手柄面板** 试玩全部 **46 项官方手柄指令**（8 向行走、招手/倒立/双足立、右摇杆机身姿态、仿真 OLED 眼睛、48 步 `Program` 宏录制与蓝牙手柄接入）。

- “停止并站立”仍保留重力与接触计算；“暂停物理”才会冻结仿真。
- 网页端运行官方 `@mujoco/mujoco` 3.16.0 WebAssembly，与本地 Python 工程共享同一份 MJCF 与技能库，不依赖后端服务，也不从视频读取动作。

<details>
<summary>展开本地原生录制演示视频（作为运行效果参考）</summary>

<video controls playsInline preload="metadata" src={require('./figs/quaddle-walking.mp4').default} style={{width: '100%'}} />

</details>

## 五层具身系统栈：本课程怎样串起控制、RL、VLA 与 Harness \{#architecture}

初学具身智能最容易陷入“看了一堆离散脚本，却拼不成系统”的困境。本课程不按论文热点拼盘，而是自底向上搭建同一台机器人的**五层解耦系统栈**，每一章只负责夯实一层并守住层间契约：

```mermaid
flowchart TB
    L4["L4 具身 Harness 与 Agent 层：任务状态机 / 证据门禁 / 故障注入 / 可插拔 LLM / VLA-in-Harness"]
    L3["L3 VLA 视觉-语言-动作层 (10 Hz)：SmolVLA 450M + 8.2x 缓存微调 + Temporal Ensembling"]
    L2["L2 强化学习增强层 (100 Hz)：残差 PPO (±0.12 rad) 多指令切换与 4mm 台阶鲁棒性"]
    L1["L1 经典控制与技能原语层 (50-100 Hz)：CPG 独立相位钟 / 46 项手柄技能 / 安全停步"]
    L0["L0 本体与数字孪生层 (1 kHz)：官方 URDF 到 MuJoCo 闭链模型 / 浏览器 WASM / OpenCatBridge"]

    L4 -->|"调用 Skill 并校验帧龄与位姿"| L3
    L4 -->|"直接调度确定性技能与安全停车"| L1
    L3 -->|"输出统一 Skill Token (forward / steer_L / steer_R / stop)"| L1
    L2 -->|"叠加受限关节残差"| L1
    L1 -->|"仿真写 4 舵机位置目标 / 真机发 OpenCat 令牌"| L0
```

这套分层设计直接回答了具身工程里的三个核心问题：
1. **为什么要先打磨低层原语？** Quaddle 每条腿只有 1 个主动舵机，配被动闭链四连杆与滚轮足端。物理模型保真度与可靠的转向/停步原语，决定了上层强化学习与 VLA 能否收敛。
2. **为什么 VLA 之后还需要具身 Harness？** 10GB 显存微调的 SmolVLA + Temporal Ensembling 在 L2 单步视觉导航能做到 **90%**，但在 L3 避障（10%）和 L4 条件组合（0%）即使数据翻 3 倍依然卡死；把 VLA 封装为标准 Skill 接入编排、反射与证据校验外壳（Harness）后，L3/L4 跃升至 **80% / 85%**，且面对里程计漂移、旧帧和封路能做到零误报完成。
3. **仿真策略如何平滑迁移到真机？** 只要上下层通过统一的 Skill Token 契约对话，仿真时底层接 MuJoCo CPG/残差 PPO，真机时通过 `OpenCatBridge` 接 OpenCat 固件步态，上层 VLA 与 Harness 架构无需推倒重写。

## 三条学习路线：按你的设备对号入座 \{#tracks}

| 学习路线 | 硬件与算力需求 | 建议阅读章节 | 完成后你会收获 |
| :--- | :--- | :--- | :--- |
| **路线 A · 纯 CPU 与系统工程** | 任意 macOS / Linux 电脑（无需 GPU） | 第 0–3、9–10（脚本技能版）、11（dry-run） | 闭链建模、46 项手柄技能校验、多地形量化评测、Robot Harness 两站巡检 30 回合故障注入与 HTML 回放 |
| **路线 B · 全栈具身算法** | Linux + ≥10GB NVIDIA GPU | 第 0–10 全量 + 附录 A–C | 残差 PPO（52 维多指令 / 44 维 4mm 台阶 9/9）、10GB 显存 SmolVLA 微调与 8.2× 提速、L1–L4 达标闭环与 **VLA-in-Harness** |
| **路线 C · 真机预备与 Sim2Real** | 路线 A/B + Petoi Quaddle 实体硬件 + 相机 | 第 0–12 全量 | `OpenCatBridge` 节流/Watchdog/急停验证、系统辨识标定表、特权状态视觉替代与四级真机门禁验收 |

## 12 章主线与 3 篇附录地图 \{#syllabus}

| 模块 | 章节 | 核心主题 | 代表性实测指标 / 交付 |
| :--- | :--- | :--- | :--- |
| **模块 1 · 建模与经典控制** | [1. 数字孪生与闭链建模](/docs/practices/quadruped/quaddle-mujoco/modeling) | 官方 URDF → MuJoCo 闭链、`ctrl=0` 平衡站姿、无限地面 | 30 s 站立零警告、闭链残差 `< 2 mm` |
| | [2. 经典步态与 46 项技能库](/docs/practices/quadruped/quaddle-mujoco/controller-skills) | 独立相位钟 CPG、手柄状态机、46 项指令与统一 Skill 契约 | Phase 1（25/25）与 Phase 2（25/25）全通过 |
| | [3. 多地形测试与边界诊断](/docs/practices/quadruped/quaddle-mujoco/experiments) | 平地停走、上下坡、台阶、坑洼、跑步量化验收与失败归因 | 基础 7 项通过 + 失败回放与 JSON 诊断 |
| **模块 2 · 强化学习运控** | [4. 残差 PPO 入门与基线对比](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) | 32 维 `QuaddleResidualEnv`、8 项分项奖励与零残差基线对照 | 完整训练、保存、加载与随机化评估链路 |
| | [5. 进阶 RL：多指令与 4mm 爬阶](/docs/practices/quadruped/quaddle-mujoco/advanced-ppo) | 52 维多指令 PPO、44 维台阶 PPO 与训练/推理 `max\|Δqpos\|=0` 对齐 | 15/15 多指令零摔倒；4mm×3 台阶 **5/9 → 9/9** |
| **模块 3 · VLA 视觉-语言-动作** | [6. VLA 分层架构与数据工程](/docs/practices/quadruped/quaddle-mujoco/vla-data) | 10Hz/50Hz/1kHz 三频架构、专家采集、后方过采样与 LeRobot v3.0 | 统一 `quaddle-mujoco` v5 专家闭环 21/21 |
| | [7. SmolVLA 微调与时间集成](/docs/practices/quadruped/quaddle-mujoco/vla-training) | 10GB 显存冻结骨干微调、8.2× 缓存提速、Temporal Ensembling 破 OOD | L1 **100%**；L2 导航 30% → **90%（18/20）** |
| | [8. VLA 天花板与任务分解](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) | 端到端数据扩 3 倍仍失败的实证、反射层与确定性编排器破局 | L3 避障 10% → **80%**；L4 组合 0% → **85%** |
| **模块 4 · 具身 Harness** | [9. Harness 架构与五元分工](/docs/practices/quadruped/quaddle-mujoco/robot-harness) | LLM / Agent / Harness / Skill / 控制器边界与状态机、独立评审器 | 明确 `fixed` / `step` / `event` 架构权衡 |
| | [10. 故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) | 漂移/旧帧/封路 30 回合对照、可插拔 OpenAI 规划器、VLA 接入 Harness | `event` 组 8/8 零误报；VLA-in-Harness + 旧帧拦截至停 |
| **模块 5 · Sim2Real 与真机预备** | [11. OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) | 仿真与真机差异、OpenCat 令牌、`OpenCatBridge` 节流/Watchdog/Trace 回放 | 零硬件完成 `--selftest` 与仿真 Trace 离线回放 |
| | [12. 系统辨识、定位与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | 延迟/漂移标定回灌、俯视/机载视觉替代特权信息、四级门禁验收 | 完整现场标定与分级验收交付清单 |
| **附录 · 研发复盘与边界** | [附录 A：高频慢行与优化瓶颈](/docs/practices/quadruped/quaddle-mujoco/optimization) | 3.34 Hz 高频慢行（2/6 → 6/6）与未通关场景复盘 | 冻结复测对照表与 73 回合原始日志 |
| | [附录 B：VLA 阴性实验与提速天花板](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) | 弧线档缺陷、DAgger/过拟合证伪、K/V 缓存与 CUDA graphs 否决实证 | 避开常见调参死胡同的工程证据库 |
| | [附录 C：物理硬边界与模型近似](/docs/practices/quadruped/quaddle-mujoco/physical-limits) | 仰躺翻背 `11.3 mm` 不可达证明、爆发动作 vs 空翻、版本与近似边界 | 全课程诚实边界总览 |

## 统一代码仓与环境准备 \{#安装和运行}

本课程所有源码统一收敛在仓库的 **`codes/practices/quadruped/quaddle-mujoco/`** 目录下（早期 `cs123/7.quaddle-mjcf` 与 `vla/quaddle-data` 仅作历史归档，课程不再混用）。模型 STL 网格由 Git LFS 管理，首次运行前请务必在仓库根目录先拉取真实文件：

```bash
git lfs pull --include="codes/practices/quadruped/quaddle-mujoco/models/assets/**"
cd codes/practices/quadruped/quaddle-mujoco
```

按你走的学习路线，只需安装对应的隔离虚拟环境（避免相互污染依赖）：

| 环境目录 | 依赖锁文件 | 适用章节 | 安装命令 |
| :--- | :--- | :--- | :--- |
| `.venv` | `requirements.lock` | 第 1–3、9–11 章（纯 CPU 物理仿真、手柄技能、Harness、OpenCat） | `uv venv --python 3.12 .venv && uv pip sync --python .venv/bin/python requirements.lock` |
| `.venv-rl` | `requirements-rl.lock` | 第 4–5 章（残差 PPO + 多场景基线 + 也可直接跑第 9–11 章 Harness） | `uv venv --python 3.12 .venv-rl && uv pip sync --python .venv-rl/bin/python requirements-rl.lock` |
| `codes/practices/vla/act` | `uv.lock`（LeRobot 0.6.1 + CUDA） | 第 6–8、10 章（SmolVLA 采集、微调与 GPU 闭环评测） | `cd ../../vla/act && uv sync --frozen` |

完成 `.venv` 安装后，执行一次快速冒烟检查确认本地环境就绪：

```bash
# macOS 图形窗口（Linux 执行 .venv/bin/python run_sim.py --mode walk）
./run.command --mode walk
# 无图形窗口的确定性校验（30 秒站立与小幅摆动）
.venv/bin/python run_sim.py --validate --duration 30
```

一切正常后，进入 [第 1 章：数字孪生与闭链建模](/docs/practices/quadruped/quaddle-mujoco/modeling)，拆解 Quaddle 的四连杆物理模型。
