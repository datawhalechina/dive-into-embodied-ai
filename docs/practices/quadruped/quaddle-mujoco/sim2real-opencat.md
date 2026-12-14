---
title: "11. Sim2Real（上）：OpenCat 协议、串口桥接与台架安全"
sidebar_position: 12
displayed_sidebar: practicesQuaddleCourseSidebar
description: "梳理 Petoi Quaddle 仿真与真机的核心差异、OpenCat 串口指令协议，并通过增强版 OpenCatBridge 在无实体硬件时完成节流、Watchdog 超时停车、急停与仿真 Trace 回放验证。"
---

# 11. Sim2Real（上）：OpenCat 协议、串口桥接与台架安全

很多仿真教程在最后一段草草写一句“把动作发给真机即可”，结果一上电就遇到串口塞车、断联失控、指令映射不一致或舵机打齿。本章与第 12 章组成 **模块 5（Sim2Real 接口与验收预备版）**：在真机尚未上桌前，先把所有通信契约、安全护栏和离线回放测试彻底跑通；等真机到位时，只需把 `dry_run=True` 切为真实串口号即可平滑交接。

## 1. 仿真与 Quaddle 真机的四个核心差异 \{#sim-vs-real}

在动手接串口前，必须清楚知道“哪些仿真层该保留、哪些该交给真机固件”：

| 系统层级 | 仿真环境（MuJoCo） | 真机环境（Petoi Quaddle） | 迁移策略 |
| :--- | :--- | :--- | :--- |
| **底层步态生成（L1）** | `gait_controller.py` / `CPGStepper`（50–100 Hz 写 4 舵机角） | OpenCat 固件内置调优步态（含前走、转向、平衡、倒退） | **不把仿真 CPG 强搬上真机**，而是 1:1 映射为 OpenCat 技能令牌 |
| **倒退与转向能力** | 滚轮单向棘轮近似，仿真中无可靠倒挡 | OpenCat 固件提供 `kbwF` / `kbkF` 与平滑全向步态 | 真机扩展能力天然更强，但先从已验证的 4 档核心子集起步 |
| **被动弹性与舵机延迟** | 扭簧近似、无串口与通信抖动 | 真实弹簧预紧、电池压降、115200 波特串口延迟 | 通过系统辨识测出真实延迟与制动距离并回灌仿真（见第 12 章） |
| **状态观测与定位** | 仿真真值提供 `pose`、`bearing`、`dist` | 无免费世界真值，需要外部俯视相机或机载视觉模块 | 保持观测结构不变，替换底层传感器适配器（见第 12 章） |

## 2. OpenCat 串口协议与统一令牌映射 \{#opencat-protocol}

Petoi 机器人家族采用简洁的 ASCII 串口协议（默认波特率 `115200`，详见 [Petoi 串口协议文档](https://docs.petoi.com/apis/serial-protocol) 与 [Petoi Quaddle 官方规格](https://www.petoi.com/pages/quaddle-educational-robot-kit)）。`codes/practices/quadruped/quaddle-mujoco/opencat_bridge.py` 维护了两级映射：

| 课程 Skill Token | OpenCat 令牌 | 含义与用途 | 类别 |
| :--- | :---: | :--- | :--- |
| `forward` | `kwkF` | 向前行走 | VLA / Harness 核心 4 档 |
| `steer_L` | `ktrL` | 向左转向 | VLA / Harness 核心 4 档 |
| `steer_R` | `ktrR` | 向右转向 | VLA / Harness 核心 4 档 |
| `stop` / `safe_stop` | `kbalance` | 保持平衡站姿（默认安全停步） | VLA / Harness 核心 4 档 |
| `stand` | `kup` | 标准站立（手柄断联归位） | 扩展姿态与安全令牌 |
| `rest` | `krest` | 趴下休息并卸力 | 扩展姿态与安全令牌 |
| `calib` | `calib` | 舵机零位标定姿态 | 扩展姿态与安全令牌 |
| `backward` / `spin_L` / `spin_R` / `recover` | `kbkF` / `kvtL` / `kvtR` / `krc` | 倒退、原地旋与恢复 | 真机现场核对后启用 |

:::warning[真机上电前必须先做固件命令核对]

不同批次与固件版本的 Petoi OpenCat 令牌可能存在细微差异（例如停稳使用 `kbalance` 还是 `kup`、倒退使用 `kbkF` 还是 `kbwF`）。实体硬件到货后，**第一步**先用串口终端逐条手动确认本机固件版本、可用令牌清单和实测停车距离，再把确认后的映射写入 `OpenCatBridge`。

:::

## 3. 生产级 `OpenCatBridge` 的四道安全护栏 \{#bridge-guards}

直接把 10 Hz 的 VLA 输出原样 `ser.write()` 塞给串口是一个常见坑：连续 10 次发 `kwkF` 不仅挤占 MCU 指令队列，而且一旦上位机卡死断流，机器人会一直保持最后一条行走指令冲出桌面。

升级后的 `opencat_bridge.py` 在保持向后兼容的前提下内置了四道保护：

1. **去重与节流（`dedupe=True`, `min_interval_s=0.2`）**：连续相同的非停步指令自动抑制，相邻非停步指令间隔不小于 `200 ms`；**所有 `stop / safe_stop / stand` 指令强制豁免节流**，确保随时刹停零延迟。
2. **Watchdog 心跳超时自动停车（`watchdog_timeout_s=1.5`）**：主循环定期调用 `check_watchdog()`，只要超过设定时间未收到新指令且当前不在安全姿态，自动向串口发送 `kbalance`。
3. **锁存急停（`estop()` / `reset_estop()`）**：一旦 Harness 检测到跌倒、超时或人工按下急停，立即发送 `kbalance` 并锁存急停状态；在显式调用 `reset_estop()` 之前，拦截一切后续运动指令。
4. **结构化 JSONL 通信日志（`log_path`）**：每一条发出与被抑制的指令都按时间戳落盘，便于与 Harness `trace.json` 和相机帧做离线时间对齐。

## 4. 零硬件演练：自测与仿真 Trace 离线回放 \{#reproduce}

即使手头还没有实体 Quaddle，也可以立即完成全套桥接逻辑与回放验收：

```bash
cd codes/practices/quadruped/quaddle-mujoco

# 1. 运行 OpenCatBridge 单元测试（验证映射、去重、节流、Watchdog 与急停锁存）
.venv-rl/bin/python opencat_bridge.py --selftest

# 2. 用第 10 章生成的 VLA-in-Harness 或巡检 trace.json 做干跑回放，并导出 JSONL 指令流
.venv-rl/bin/python opencat_bridge.py \
  --replay-trace outputs/vla-harness-cpu/stop_on_green-expert-seed7000/trace.json \
  --min-interval 0.2 --watchdog 1.5 \
  --log-jsonl outputs/opencat-replay.jsonl
```

**成功信号**：
- `--selftest` 输出 `{"selftest": "PASS", "total_calls": 9, "transmitted": 6, "suppressed": 3, ...}`；
- `--replay-trace` 输出完整统计 JSON（例如 `total_calls: 85, transmitted: 8, suppressed: 77`），检查 `outputs/opencat-replay.jsonl` 确认无未知令牌、首尾均以 `kbalance` 安全收尾。

## 5. 真机上电台架安全清单（硬件就位时使用） \{#bench-checklist}

拿到实体 Quaddle 准备切出 `dry_run=False` 前，请逐条打勾：
- [ ] **架空台架优先**：首次串口联调先将 Quaddle 架空（四足离地），逐条验证 `calib`、`kup`、`kbalance`、`kwkF`、`ktrL`、`ktrR` 方向与预期一致；
- [ ] **电池与供电保护**：确认电池电压处于健康区间（低电量会导致舵机响应变慢、横漂加剧）；
- [ ] **物理急停与围挡**：桌面四周加装低矮缓冲围挡，并保持一键物理断电/串口 `estop()` 触手可及；
- [ ] **拔线断联演练**：在行走状态下人为停止发送心跳，实测 `watchdog_timeout_s` 到期后是否稳定切入 `kbalance`。

串口通信和安全停机就绪后，进入本课程最后一章——[第 12 章：系统辨识、视觉定位替换与四级分级验收](./sim2real-acceptance)，完成从仿真到物理世界的闭环交付方案。
