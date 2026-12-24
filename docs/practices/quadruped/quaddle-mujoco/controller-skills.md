---
title: "2. 经典步态与 46 项技能库：手柄状态机与统一 Skill 契约"
sidebar_position: 3
displayed_sidebar: practicesQuaddleCourseSidebar
description: "在 MuJoCo 与浏览器中完整复现 Petoi Quaddle 手柄的 46 项运动指令、OLED 表情、48 步宏录制与统一底层 Skill 契约，并衔接第 5 章残差 PPO 增强。"
---

# 2. 经典步态与 46 项技能库：手柄状态机与统一 Skill 契约

import QuaddleSimulator from '@site/src/components/QuaddleSimulator';

在第 1 章让模型稳定站立与直行之后，本章构建系统栈的 **L1 经典控制与技能原语层**。参照 [Petoi Quaddle 官方手柄文档](https://guide.petoi.com/product/quaddle-under-construction/control-and-program/controller)，我们将手柄上的**全部 46 项运动与姿态指令**、**OLED 眼部颜色/表情**、**48 步 `Program` 宏录制**以及 **Q34B / Q37 / BM769 按键状态机**完整带入同一份未修改的 MuJoCo 闭环模型（`models/scene.xml`），同时向下统一为四舵机安全接口、向上为后续 **VLA（第 6–8 章）**、**具身 Harness（第 9–10 章）** 与 **OpenCat 真机桥接（第 11 章）** 确立统一的离散技能原语（`forward / steer_L / steer_R / stop` 及扩展姿态/恢复令牌）。

所有控制器严格只写四个大腿舵机的 `[-1.2, 1.2] rad` 位置目标，不施加外部推动力、不修改浮动基座状态，也不替换默认步态 `gait.json`。与前序篇章一样，这些仿真通过均针对当前模型和标称/扰动仿真条件，不代表真机已标定或实测通过。

## 在线体验：46 项手柄指令与蓝牙手柄 \{#live-simulator}

<QuaddleSimulator defaultTab="pad" />

加载仿真后，除了原有的“经典行走”与“停止并站立”之外，可在下方 Petoi 手柄面板中切换四个标签页：

- **遥控与姿态**：左摇杆 8 向行走与原地旋转（`kwkF`/`kbkF`/`kwkL`/`kwkR`/`kbkL`/`kbkR`/`kvtL`/`kvtR`/`kup`）、单键姿态与闭环恢复（`khi`/`krest`/`kpd`/`calib`/`krc`），以及连续 2D 右摇杆全身俯仰/横滚控制（`body_pose`）。
- **组合步态（26）**：Phase 1 匍匐/小跑/横移组合与 Phase 2 全部扩展步态、摇摆舞蹈（`kqDance`）及踏阶步态（`kqStepHalf`/`kqStep`）。
- **特技与 OLED**：前手倒立（`khds`）、后足双足立（`kqBiped`）、爆发特技脉冲（`kjumpSlide`/`kbf`/`kff`/`kflipRoll`），以及 `LT + 右摇杆` 对应的 7 色 OLED 眼睛与 4 种表情/倾听/说话状态。
- **手柄与宏录制**：支持浏览器原生 Web Gamepad API 接入真实蓝牙/USB 手柄（含 Q37 `A↔B`/`X↔Y` 丝印自动互换、断连自动 `kup` 安全归位），以及 48 步 `Program` 宏录制回放与 `Copy` 快捷重复。

## 混合控制架构与手柄状态机 \{#architecture}

为了在仅有 4 个驱动舵机和被动连杆的欠驱动机构上兼顾稳定动作库、平滑切技与地形自适应，工程采用“状态机 + 参数化底层技能库 + 残差 PPO 增强”的三层结构：

| 层级 | Python 实现 | 浏览器 WASM 实现 | 职责 |
| --- | --- | --- | --- |
| 手柄语义层 | `gamepad_mapper.py` | `web/gamepad.mjs` | Q34B/Q37/BM769 按键映射、8 向/4 向滞回（0.50/0.30）、组合优先、`LT` 屏控抑制踏阶、48 步宏、`Copy`、断连发 `kup` |
| 参数化底层控制器 | `controller_skills.py` + `reference/skills_phase2.json` | `web/skills.mjs` + `skills_phase2.json` | 100 Hz 关节位置控制，支持 `posture`、`body_pose`、`keyframe`、`gait` 与闭环 `recovery`，含跨技能中立过渡与斜率限幅 |
| 残差 PPO 增强 | `command_rl_env.py`（52 维）与 `stairs_rl_env.py`（44 维） | `web/command_ppo.onnx`（94 KB，`/simulation` 默认 100 Hz 开启） | 在 `[-0.12, +0.12] rad` 范围内学习状态反馈残差，提升多指令切换稳健性与 4 mm × 3 级上台阶通过率 |

**训练/部署严格对齐**：Python 推理端在 `_compute_base_u()` 推进相位前查询残差策略，并直接使用 `mj_objectVelocity(..., flg_local=1)` 获取机身局部角速度，验证单步与长序列 `max|Δqpos| = 0.00e+00`。

## Phase 1：22 项核心技能与多指令残差 PPO \{#phase1}

Phase 1 覆盖单键基础动作（`kup`、`calib`、`krest`、`khi`、`kpd`）、右摇杆全身姿态（`body_pose`）、左摇杆 8 向行走与原地旋转，以及爬行/小跑/横移组合，共 22 项运动技能，完整校验报告保存在 `reports/phase1_controller_skills.json`。

![Phase 1 核心手柄技能关键帧总览](./figs/controller/phase1-skills-grid.webp)

<video controls playsInline preload="none" src={require('./figs/controller/phase1-showcase.mp4').default} poster={require('./figs/controller/phase1-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

- **物理检查 25/25 全部通过**（含 7 项手柄状态机单元测试、22 项单技能验收及跨技能无缝切换测试），所有动作满足无机身触地（低姿态除外）、无外加力、闭环残差 `< 2 mm`、舵机力矩 `< 0.245 N·m`、实际关节峰值速度 `≤ 10 rad/s`。
- **代表性实测指标（6 秒步态 / 完整姿态周期）**：前行 `kwkF` `+0.423 m`、后退 `kbkF` `-0.552 m`、左前转 `kwkL` `+112.9°`、右前转 `kwkR` `-117.0°`、原地左/右旋 `kvtL` `+378.9°`（半径 `3.2 cm`）/ `kvtR` `-480°+`、坐起招手 `khi` 抬左前爪 `33.6 mm` 并自动回 `kup`、右摇杆 `body_pose` 俯仰行程 `16.3°` / 横滚行程 `26.0°`。
- **52 维命令条件残差 PPO（802,816 步）**：在 17 项移动/站立指令的统一评估中，Base 与混合 PPO 均为 **17/17 物理通过**，混合 PPO 在 **15/17 单技能**上取得更高回报（均值 `7.8813 → 8.0934`），在 15 组随机化多指令切换测试中 **15/15 零摔倒通过**。

## Phase 2：24 项扩展步态、特技、故障恢复与上台阶 \{#phase2}

Phase 2 补齐了官方手柄表中的全部剩余 24 项技能，完整报告保存在 `reports/phase2_controller_skills.json`，总计 **25/25 项校验通过**。

![Phase 2 扩展步态、平衡特技、故障恢复与 4 mm 台阶关键帧总览](./figs/controller/phase2-skills-grid.webp)

<video controls playsInline preload="none" src={require('./figs/controller/phase2-showcase.mp4').default} poster={require('./figs/controller/phase2-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

| 类别 | 指令令牌 | 仿真关键实测结果 | 备注 |
| --- | --- | --- | --- |
| 扩展直行与特殊步态 | `kpaceF`、`kbdF`、`ktiptoeF`、`kmarchF`、`kdragWkF`、`kslide`、`kqFrontScoot`、`kbackScoot`、`kglide` | 6 秒前行 `0.247–0.647 m`，后蹭 `kbackScoot` `-0.615 m`；全部 `bh = 0`、`dq ≤ 9.49 rad/s` | `kslide` 稳态高度标准差 `1.05 mm`；`kmarchF` 最高抬足 `24.2 mm` |
| 三足步态、快旋与舞蹈 | `ktriCatF/L/R`、`kvt2L/R`、`kqDance` | `kvt2L` `+434.7°`、`kvt2R` `-480.9°`；`kqDance` 俯仰/横滚节律摇摆且 `bh = 0`、`dq = 8.88 rad/s` | 全部在严格关节限速与零触地下通过 |
| 高动态平衡姿势 | `khds`（倒立）、`kqBiped`（双足立） | `khds` 低头 `-49.5°` 抬后足 `64.3 mm`（`dq = 9.30`）；`kqBiped` 抬头 `+46.7°` 抬前足 `108.1 mm`（`dq = 7.96`） | 均安全自动回到 `kup` 站稳（`end_up = 0.992`） |
| 爆发特技脉冲 | `kjumpSlide`、`kbf`、`kff`、`kflipRoll` | `kjumpSlide` 连续腾空 `85 ms`；`kbf` 仰角 `+89.8°`；`kff` 俯冲 `-74.9°`；`kflipRoll` 腾空 `30 ms` 滚转 `-77.6°` | 满足 `±0.245 N·m` 与 `< 2 mm` 闭环并直立落地，但超出保守行走 `10 rad/s` 门槛（见下文边界说明） |
| 闭环故障恢复 | `krc` | 趴平、`krest`、`kpd` 侧倒、`-65°` 低头、`+45°` 坐臀 **5/5 恢复通过**（`dq ≤ 7.49 rad/s`） | 仰躺翻背触发安全边界检测，不盲目乱蹬 |
| 台阶攀爬 | `kqStepHalf`、`kqStep` | `kqStepHalf` 过 4 mm 单阶；`kqStep` + 44 维台阶残差 PPO 在 9 组 2/3/4 mm 台阶与扰动上 **9/9 全通过** | 详见下一节对照表 |

### 4 mm × 3 级上台阶：参数步态 vs 残差 PPO \{#stairs-ppo}

在保持模型动力学与 `±0.245 N·m`、`dq ≤ 10 rad/s`、`max_yaw < 25°`、`bh = 0` 全部验收门槛不变的前提下，我们为 `kqStep` 分别搜索了基准攀爬步态（`5/9` 通过），并在其上训练 44 维台阶残差 PPO（704,512 步，`residual_scale = 0.12 rad`，随机化 2/3/4 mm 台高、初始偏航、横向偏移与摩擦倍率 `0.85–1.15`），最终实现 **9/9 全部通过**：

| 测试条件 | 基准 `kqStep`（5/9） | 混合台阶 PPO（9/9） | 攀爬高度 | 混合 PPO 最大偏航 | 混合 PPO 关节峰值 |
| --- | --- | --- | ---: | ---: | ---: |
| `2mm × 3` 标称 | ❌ 偏航 `26.12°` | ✅ 通过（`1.410 m`） | 6.0 mm | `16.55°` | `9.14 rad/s` |
| `3mm × 3` 标称 | ✅ 通过（`1.229 m`） | ✅ 通过（`1.410 m`） | 9.0 mm | `13.39°` | `9.10 rad/s` |
| `4mm × 3` 标称 | ✅ 通过（`1.227 m`） | ✅ 通过（`1.288 m`） | 12.0 mm | `12.61°` | `8.46 rad/s` |
| `4mm × 3` 航向 `+3°` | ✅ 通过（`1.048 m`） | ✅ 通过（`1.215 m`） | 12.0 mm | `15.09°` | `8.45 rad/s` |
| `4mm × 3` 航向 `-3°` | ❌ 偏航 `27.20°` | ✅ 通过（`1.289 m`） | 12.0 mm | `15.34°` | `8.52 rad/s` |
| `4mm × 3` 横偏 `+5 mm` | ❌ 关节超速 `11.18` | ✅ 通过（`1.296 m`） | 12.0 mm | `14.09°` | `8.67 rad/s` |
| `4mm × 3` 横偏 `-5 mm` | ✅ 通过（`1.215 m`） | ✅ 通过（`1.207 m`） | 12.0 mm | `14.29°` | `9.21 rad/s` |
| `4mm × 3` 摩擦 `×0.9` | ✅ 通过（`1.173 m`） | ✅ 通过（`1.241 m`） | 12.0 mm | `13.63°` | `8.97 rad/s` |
| `4mm × 3` 摩擦 `×1.1` | ❌ 关节超速 `10.20` | ✅ 通过（`1.267 m`） | 12.0 mm | `15.53°` | `8.96 rad/s` |

注意：44 维台阶残差 PPO 的观测包含仿真器提供的局部前方台阶高度前瞻与世界真值状态，尚未接入实机视觉或里程计估计；且 4 mm × 3 级属于针对该微型四足尺寸设计的探索级台阶，不代表可攀爬家用楼梯。关于 52 维多指令 PPO 与 44 维台阶 PPO 的环境封装、域随机化与完整训练复盘，详见[第 5 章：进阶 RL](./advanced-ppo)。

### 坦诚的物理与几何边界 \{#recovery-and-limits}

在严格不改物理模型、不加外力作弊的约束下，实验也明确测出了当前仿真模型的三条硬边界：

1. **完全仰躺翻背（`up = -1.0`, `z = 14.2 mm`）几何不可达**：当机背贴地平躺时，遍历四舵机全部 `[-1.2, 1.2] rad` 行程，四只脚轮最低点仍高出地面至少 **`11.3 mm`**，零腿地接触；即便全速惯性甩腿，`max(up + 1)` 也仅有 `0.0002`。因此 `krc` 会准确识别 `unreachable_supine` 状态并停止无效动作，而在全部 5 种可达跌倒姿态下 5/5 恢复直立。
2. **爆发特技脉冲不等同于 360° 空中翻滚**：在 `kp = 0.15`、`±1.2 rad` 位置限幅与 `±0.245 N·m` 标称舵机力矩下，`kjumpSlide`、`kbf`、`kff`、`kflipRoll` 只能产生单次强冲击（`dq = 11.4–18.0 rad/s`，高于保守行走 `10 rad/s` 门槛）并安全回落四足站稳，无法完成 360° 整周后空翻/前空翻。
3. **仿真近似与真机差距**：弹簧仍以被动关节扭簧近似、舵机无实测死区与延迟标定，且浏览器默认运行确定性参数库 `skills_phase2.json`。向实机迁移前需逐项标定弹簧预紧、摩擦、舵机行程与实际固件协议。

## 本地复现与训练命令 \{#reproduce}

在仓库 `codes/practices/quadruped/quaddle-mujoco/` 目录下（先按[入门页](./index.md#安装和运行)拉取 Git LFS 网格并安装 `.venv-rl`）：

```bash
# 1. 启动交互式 MuJoCo 查看器（支持全部 46 项指令、宏录制、OLED 状态与可选残差 PPO）
.venv-rl/bin/python launch.py --script play_controller.py
# 加载 4 mm x 3 台阶场景（或叠加已训练的残差 PPO 策略目录）
.venv-rl/bin/python launch.py --script play_controller.py --scene stairs_up

# 2. 完整运行 Phase 1（25/25）与 Phase 2（25/25）确定性验证套件
.venv-rl/bin/python validate_skills.py
.venv-rl/bin/python validate_phase2.py

# 3. 从头复训 52 维多指令残差 PPO（80 万步）与 44 维台阶残差 PPO（70 万步）
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_command_ppo.py \
  --steps 800000 --envs 8 --seed 42 --output outputs/command_ppo_final
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_stairs_ppo.py \
  --steps 700000 --envs 8 --seed 78 --output outputs/stairs_ppo_v2
```

在仓库根目录执行 `npm run check:quaddle-web` 可用真实 `@mujoco/mujoco@3.16.0` WebAssembly 在 Node 中一次性回归验证经典 60 秒步行、全部 46 项技能加载、方向/恢复校验与 JS 手柄状态机。更多模型近似与硬边界汇总见[附录 C：物理硬边界与模型近似](./physical-limits)，接下来进入[第 3 章：多地形测试与边界诊断](./experiments)。
