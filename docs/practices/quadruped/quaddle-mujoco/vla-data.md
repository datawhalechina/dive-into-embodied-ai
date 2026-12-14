---
title: "6. VLA 分层架构与数据工程"
sidebar_position: 7
displayed_sidebar: practicesQuaddleCourseSidebar
description: "在统一的 quaddle-mujoco 环境上设计 10Hz SmolVLA + 50Hz CPG + 1kHz 物理三频分层架构，掌握离散 Skill 动作空间、专家闭环验证与 LeRobot v3.0 数据采集。"
---

# 6. VLA 分层架构与数据工程

前 5 章解决了“小脑”：机器人能稳稳走路、做 46 项手柄动作，还能靠残差 PPO 切换指令与爬 4 mm 台阶。但至今为止，机器人依然听不懂一句自然语言——**“walk to the red block”**。

从本章开始进入系统栈的 **L3 视觉-语言-动作层（VLA）**，并且全程统一在唯一的 **`codes/practices/quadruped/quaddle-mujoco/`** 环境中进行（不再混用历史归档的 `cs123` VLA 旧基线）。本章聚焦两个问题：
1. VLA 应该坐在机器人的哪一层？为什么让它输出**离散技能档位**而不是直接输出 4 个舵机角？
2. 怎样构造一条“专家本身先 100% 跑通、数据覆盖 OOD 后方与恢复状态”的 LeRobot v3.0 数据管线？

## 三频分层架构：决策、运控与物理各跑各的节奏 \{#hierarchy}

不要试图让 450M 参数的视觉-语言大模型以 100 Hz 直接去驱动闭链四连杆的四个舵机——推理延迟、数据量需求和抖动都会瞬间压垮桌面级显卡。正确做法是**按频率解耦**：

```mermaid
flowchart TB
    VLA["L3 SmolVLA 高层策略 (10 Hz, 450M)<br/>输入：3 路 320x320 RGB + 8 维状态 + 语言指令<br/>输出：2 维动作 [vx_dir, wz_dir] 量化为统一 Skill Token"]
    CPG["L1 查表 CPG 底层执行器 (50 Hz, 免学习)<br/>将 forward / steer_L / steer_R / stop 映射为四腿 duty 不对称周期波<br/>叠加 0.4s 切档驻留与 1.5s 起步斜坡"]
    SIM["L0 MuJoCo 闭链物理 (1 kHz)<br/>四舵机位置驱动 + 被动闭链连杆 + 滚轮足接触"]

    VLA -->|"每 0.1s 给出高层意图"| CPG
    CPG -->|"每 0.02s 更新 4 舵机目标"| SIM
```

- **高频稳定交给 L1**：CPG 控制器已具备原生 duty 不对称转向（左转 `1.22 rad/s`、右转 `0.61 rad/s`，转弯半径约 `2.6 cm`，准原地转且连续 10 秒不翻倒）。
- **语义与视觉分辨交给 L3**：SmolVLA 只需要看懂三路相机画面里红/绿/蓝三个 5 cm 积木的位置与颜色，结合文本指令决定“前进 / 左转 / 右转 / 停车”。
- **真机迁移接口干净**：仿真里离散档位 `forward / steer_L / steer_R / stop` 与真机 OpenCat 固件指令 `kwkF / ktrL / ktrR / kbalance` 天然 1:1 映射（见[第 11 章](./sim2real-opencat)）。

## 为什么选择 2 维 Skill Token 而不是连续速度？ \{#action-space}

在早期迭代中，团队曾尝试连续 `(vx, vy, ω)` 速度接口和带 `spin` 旗标的 3 维接口，但实测暴露出三条硬约束：
1. **仿真物理决定可执行域**：滚轮足端具有单向棘轮特性，仿真步态无横移、无倒挡；连续速度里不存在的负 `vx` 与 `vy` 只会让模型外推出无效指令。
2. **Flow Matching 输出幅值偏保守**：在离散目标分布下，Flow Matching 去噪输出往往落在 `±0.4` 而非严格的 `±1.0`，因此推理量化器采用**相对判别 + 互斥约束**（见 `eval_rollout_v5.py` 中的 `quantize()`）：
   - 若 `max(|vx|, |wz|) < 0.12` → `stop`；
   - 若 `|wz| > 0.5` 或 `(|wz| >= |vx| 且 |wz| > 0.15)` → `steer_L` / `steer_R`；
   - 否则若 `vx > 0` → `forward`（负 `vx` 截断置零）。
3. **统一后的 2 维动作编码**：

| Skill Token | 训练动作向量 `[vx_dir, wz_dir]` | 底层执行行为（仿真 / 真机） |
| :--- | :---: | :--- |
| `forward` | `(1.0, 0.0)` | 原始标称前进步态（`69.8 mm/s`、弹跳 `0.86 mm`） / `kwkF` |
| `steer_L` | `(0.0, +1.0)` | 左弱右强 duty 不对称准原地左转 / `ktrL` |
| `steer_R` | `(0.0, -1.0)` | 左强右弱 duty 不对称准原地右转 / `ktrR` |
| `stop` | `(0.0, 0.0)` | 零位平衡站稳（到达 `< 12 cm` 触发） / `kbalance` |

## 观测规格与特权信息边界 \{#observation}

每帧数据以 `10 Hz` 写入 LeRobot v3.0 数据集，包含四类字段：

| 字段 | 形状 / 类型 | 内容说明 |
| :--- | :--- | :--- |
| `observation.images.camera1/2/3` | `3 × (320, 320, 3)` RGB 视频 | 俯视（`overhead`）、前视（`front`）、斜视（`oblique`）三路相机 |
| `observation.state` | `float32[8]` | `[4 舵机角, vx, wz, bearing, dist]` |
| `action` | `float32[2]` | `[vx_dir, wz_dir]` 档位编码 |
| `task` | `str` | 自然语言指令，如 `"walk to the red block"` |

:::caution[明确标注特权信息：`bearing` 与 `dist`]

`observation.state` 的最后两维（目标相对方位角 `bearing` 与距离 `dist`）在仿真里由几何真值计算。它帮助 450M 模型在极少数据下快速聚焦颜色对齐与动作输出；迁移到真机时，这两维需要由**外置俯视相机颜色/标签定位**或**机载视觉目标跟踪器**提供（详见[第 12 章](./sim2real-acceptance)）。

:::

## 专家数据采集的四个关键工程细节 \{#expert-design}

采数据前，必须先验证脚本化专家本身能稳定解任务（v5 专家在两套随机种子共 21 场景中达到 **21/21 到达、零翻倒**）。`collect_v5.py` 的核心设计包含四条防踩坑规则：

1. **50% 后方目标过采样**：均匀随机朝向下，目标落在正后方的样本偏少且路径更长；主动将一半回合初始化在目标正后方 `±30°` 扇区，强迫策略学会“先大角度转向、再直行”。
2. **随机化方位死区（`±12° ~ ±40°`）**：如果所有专家轨迹都用固定死区，模型在边界极易出现“左转 ↔ 前进”振荡；每回合随机化死区能平滑决策边界。
3. **切档最小驻留 `0.4 s`**：禁止在死区临界线上逐帧高频切档，避免 CPG 振幅斜坡反复清零重爬导致近目标翻倒。
4. **恢复数据与 `seq-depart` 补丁**：
   - 常规集（252 条）+ 恢复集（`--recovery`，在专家接管前先执行随机转向扰动，教会模型从自旋偏态回到目标，共 100 条）= 352 条主数据集；
   - 追加 48 条 `collect_seq_depart.py`（“刚停在某色积木旁 → 立刻转向去另一色积木”），构成完整的 **400 条** 数据集。

## 动手：准备环境并运行一次采集冒烟 \{#reproduce}

VLA 训练与采集依赖 LeRobot 0.6.1 与 CUDA 环境（锁定在 `codes/practices/vla/act/uv.lock`，Python 3.12 + PyTorch CUDA）：

```bash
# 1. 在仓库根目录确认 LeRobot GPU 环境可用
cd codes/practices/vla/act
uv sync --frozen
uv run --no-sync python -c "import torch; print('CUDA:', torch.cuda.is_available())"

# 2. 切回统一的 quaddle-mujoco 目录，用 10 条数据跑通采集冒烟（验证三相机渲染与 LeRobot v3.0 落盘）
cd ../../quadruped/quaddle-mujoco
MUJOCO_GL=egl ../../vla/act/.venv/bin/python collect_v5.py \
  --episodes 10 --repo-id local/quaddle_nav_smoke --root outputs/dataset_smoke --seed 5000

# 3. 正式采集（常规 + 恢复数据示例；400 条约需 ~60 min EGL 渲染）
MUJOCO_GL=egl ../../vla/act/.venv/bin/python collect_v5.py \
  --episodes 252 --repo-id local/quaddle_nav_base --root outputs/dataset_base --seed 5000
MUJOCO_GL=egl ../../vla/act/.venv/bin/python collect_v5.py \
  --episodes 100 --recovery 6.0 --repo-id local/quaddle_nav_rec --root outputs/dataset_rec --seed 6000
```

:::warning[为什么用 `--no-sync` 或直接调用 `.venv/bin/python`？]

`uv run` 默认会按 `uv.lock` 校验并静默覆盖临时手动 `pip install` 的依赖。确认 `uv sync --frozen` 完成后，后续脚本统一用 `--no-sync` 或直接调用 `.venv/bin/python`，确保依赖栈稳定可复现。

:::

**成功信号**：`outputs/dataset_smoke/lerobot/` 下生成包含 `camera1/2/3` mp4 视频与 parquet 元数据的 LeRobotDataset v3.0 目录，且脚本打印每条成功回合的到达耗时；翻倒或超时（45 s）的回合会自动丢弃并补采。

拿到干净的数据集后，进入 [第 7 章：SmolVLA 微调、8.2× 加速与 Temporal Ensembling 破局](./vla-training)。
