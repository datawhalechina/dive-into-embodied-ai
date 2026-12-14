---
title: "1. 数字孪生：从官方 URDF 到 MuJoCo 闭链模型"
sidebar_position: 2
displayed_sidebar: practicesQuaddleCourseSidebar
description: "解析 Petoi Quaddle 四舵机平行四连杆闭链机构、被动扭簧与滚轮足端近似、平衡站姿构建、坐标系约定与无限棋盘地面渲染。"
---

# 1. 数字孪生：从官方 URDF 到 MuJoCo 闭链模型

大多数四足教程面向 12 自由度串联腿（如 Go2、Pupper），每条腿的髋、大腿、小腿都有独立电机，URDF 树状结构就能直接导入仿真器。**Petoi Quaddle 则完全不同**：整机只有 **4 个主动舵机**，每条腿靠平行曲柄四连杆把单个大腿舵机的旋转转化为足端前后+上下复合摆动，并配被动弹性元件与脚轮足端。

本章解决最底层（L0）的问题：**如何把官方 URDF 忠实适配成能在 MuJoCo 与浏览器 WebAssembly 中稳定运行的闭链物理模型，并验证基础步行与停止？**

## Quaddle 机构的三个物理特征 \{#mechanism}

打开 `codes/practices/quadruped/quaddle-mujoco/build_model.py` 与 `models/scene.xml`，可以看到四个核心建模决定：

1. **闭链四连杆用 `<equality><connect>` 显式闭合**：标准 URDF 只支持树状运动学链，无法直接表达闭合回路。适配脚本保留官方 STL 外形与惯性参数，并在大腿与小腿连杆间添加等式连接约束，将闭环残差控制在 `< 2 mm`。
2. **被动扭簧近似弹性支撑**：实机腿部带有被动弹性预紧机构；当前仿真模型用被动关节扭转弹簧近似支撑特性，**没有实测标定弹簧预紧、迟滞与舵机死区**（完整模型边界见[附录 C](./physical-limits)）。
3. **滚轮足端的方向性**：足端并非各向同性的球形点足，而是带单向滚轮效应的接触结构。前期对照实验证实，将球足端替换为滚轮接触机制后，前向稳态步速从 ~14 mm/s 提升到 70–113 mm/s——在欠驱动机器人上，**仿真接触保真度往往比控制器本身更决定上限**。

:::warning[重要坐标系约定：前方是世界 −Y]

在本工程的 MuJoCo 模型中，机器人初始朝向的**前方是世界坐标系的 −Y 轴**，横向是 **X 轴**，竖直向上是 **+Z 轴**。后续所有步态、残差 PPO 奖励、VLA 方位角 `bearing` 和 Harness 走廊坐标都严格遵守 `-Y` 前向约定，切勿直接套用 `+X` 前向的其他四足代码。

:::

## 平衡站姿与本地启动运行 \{#setup}

在未加补偿时，Quaddle 的官方上电零位（power-on）是前倾蹲姿而非水平站姿。适配模型通过标定启动支撑偏置与 `gait.json` 的启动斜坡，实现平滑建立支撑接触：启动后先站立 2 秒建立稳定地面接触，再用 1.5 秒渐进拉起周期步态。

在 `codes/practices/quadruped/quaddle-mujoco/` 目录下（先按[总览页](./index.md#安装和运行)拉取 Git LFS 网格并安装 `.venv`）：

```bash
# macOS 图形查看器（自动通过 mjpython 并设置动态库路径）
./run.command --mode walk

# Linux 图形查看器
.venv/bin/python run_sim.py --mode walk

# 如需从官方固定 commit 重新生成 models/scene.xml
.venv/bin/python build_model.py
```

交互式查看器快捷键：

| 按键 | 功能 |
| :--- | :--- |
| `W` | 开始步行 |
| `S` | 平滑停止并站立（保留重力与接触） |
| `R` | 重置机器人位置与仿真时间 |
| 空格 | 暂停或继续物理步进 |
| `M` | 轮换站立、小幅摆动、步行模式 |
| 鼠标拖动 / 滚轮 | 旋转视角或缩放 |

机身移动完全由 4 个舵机的位置目标与足地接触摩擦产生，控制器**从不**向浮动基座施加外力。

## 无限棋盘地面：解决长距离行走“地面消失” \{#infinite-floor}

![连续步行 120 秒后，相机跟随机器人，棋盘地面仍然可见](./figs/ground-long-walk.webp)

早期场景使用有限尺寸 `size="2 2 0.1"`：碰撞平面虽是无限的，但渲染网格只覆盖中心 4×4 m，机器人走远后相机跟随会出现“浮在空中”的错觉。现统一采用 MuJoCo 无限平面配合世界坐标重复纹理：

```xml
<material name="floor" texture="grid"
          texuniform="true" texrepeat="16 16" reflectance="0.12" />
<geom name="ground" type="plane" size="0 0 0.1"
      material="floor" contype="1" conaffinity="2"
      friction="0.8 0.002 0.0001" />
```

前两个尺寸设为 `0` 开启无限平面渲染，`texuniform="true"` 确保棋盘格物理尺寸恒定，不改变任何碰撞或摩擦动力学。

## 基础步行验证与模型溯源 \{#validation}

四条腿采用四分之一周期错开的控制相位（左右腿相差半周期），默认步频约 `1.94 Hz`，前后腿标称摆幅约 `23°` / `28°`。使用以下命令复跑全套基础物理验证：

```bash
# 1. 默认平地 60 秒连续步行 + 停止检查
.venv/bin/python validate_walk.py --seconds 60

# 2. 站立与小幅摆动各 30 秒检查
.venv/bin/python run_sim.py --validate --duration 30

# 3. 对比当前低滑移步态与旧版高速步态（reference/previous-gait.json）
.venv/bin/python search_natural.py --compare

# 4. 生成 14 秒本地录制视频
.venv/bin/python render_demo.py --seconds 14 --output quaddle-coordinated
```

| 默认场景验收项 | 实测结果 |
| :--- | :--- |
| 连续步行 60 秒前进距离 | 约 `4.51 m`（均速约 `0.075 m/s`） |
| 最大横向偏离 | 约 `4.7 cm` |
| 机身高度标准差（对比旧步态） | 由 `1.67 mm` 降至 `0.66 mm` |
| 接触点平均切向滑移速度 | 由 `0.059 m/s` 降至 `0.047 m/s` |
| 机身触地、数值警告、外加推动力 | 均为 `0` |
| 步行切停止后稳态线速度 | `< 0.001 m/s` |

官方源文件及 MIT 许可证保存在 `codes/practices/quadruped/quaddle-mujoco/original/`，固定版本为 `d5ed8ccfd238f98c2c47eb47658ed23232b1a74d`，`source_manifest.json` 记录了全部文件校验值；`reports/floor_visibility.json` 保存了 120 秒连续行进的地面可见性检查记录。

## 动手思考 \{#exercise}

1. 运行 `search_natural.py --compare`，对比当前默认 `gait.json` 与 `reference/previous-gait.json` 的前进速度、机身弹跳与足端滑移，思考为什么“走得最快”的步态在后续接视觉或 VLA 时反而更容易翻车？
2. 尝试把 `scene.xml` 中全部碰撞几何体的摩擦系数统一改为 `0.6` 或 `1.0` 并运行 `validate_walk.py --seconds 20 --sensitivity`，观察哪一项指标最先越界。

完成物理模型与基础步行验证后，进入 [第 2 章：经典步态与 46 项技能库](./controller-skills)，建立全课程统一的底层技能契约。
