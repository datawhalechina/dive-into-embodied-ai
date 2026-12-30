---
sidebar_position: 6
title: SO-101 + LeRobot 真机教程
displayed_sidebar: practicesSo101CourseSidebar
---

# SO-101 + LeRobot 真机教程

这是一份最小可执行版本的真机入门流程，目标是让你尽快跑通：

1. 机械臂硬件连通；
2. LeRobot 环境可用；
3. 真机执行一次基础动作回放。

## 适用对象

- 已经完成至少一个仿真项目（如 CartPole / Reacher / Pusher）
- 希望从仿真过渡到真机执行
- 手里有可用的 SO-101 机械臂和控制主机

## 前置准备

- 一台 Linux 主机（建议 Ubuntu 22.04）
- Python 3.10+ 与可用虚拟环境
- 已安装 `git` 与 `pip`
- SO-101 机械臂已完成基础供电与通讯连接（**关键安全提醒**：若使用混合减速比主臂配高力矩从臂，`7.4 V` 主臂与 `12 V` 从臂严禁混接电源，详见 [执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)）

## 第一步：准备软件环境

```bash
python -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install lerobot
```

> 如果你已经在本仓库的统一环境里开发，优先复用现有环境，避免重复安装。

## 第二步：检查设备连通

连线完成后，先确认系统识别到了设备端口（示例）：

```bash
ls /dev/ttyUSB*
```

如果没有设备，先排查：

- USB 数据线是否为可传输型号（非仅充电）
- 供电是否稳定
- 串口权限是否正确

## 第三步：跑最小控制回路

建议先执行一个“低风险动作”测试：

- 回零（Home）
- 小范围单关节移动
- 停止与急停验证

在这一阶段，不要直接跑大幅度连续动作，先确认动作链路稳定和安全边界有效。

## 第四步：接入 LeRobot 数据与策略流程

最小目标：

1. 能读取一次示例轨迹/样本；
2. 能把动作序列发送到控制接口；
3. 能看到机械臂按预期完成一次短序列动作。

建议先从低速、短时序列开始，逐步增加动作长度和速度。

## 常见问题

- 机械臂抖动或卡顿：先降低速度与更新频率，再检查供电稳定性。
- 动作方向不一致：检查坐标系定义与关节映射顺序。
- 真机表现与仿真偏差大：先做动作范围收敛，再逐步做参数重标定。

## 推荐下一步

- 基于这个流程补一份“数据采集 -> 清洗 -> 回放”的完整实践记录。
- 把你在 SO-101 上验证通过的配置沉淀为项目模板，便于复用。
- 若需理解 SO-101 主/从臂混合减速比（`1:147` / `1:191` / `1:345`）、供电隔离防呆以及与 ALOHA / GELLO / UMI / VR 遥操作和总线选型的横向对比，延伸阅读 [执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)。
- 若需将机械臂接入标准运动规划与安全控制框架，延伸阅读 [ROS 2 机械臂控制实战](/docs/practices/robot-arm/ros2-arm-control/placeholder)（MoveIt 2 + `ros2_control` 硬件接口、轨迹时间参数化与真机分级上电验收）。
- 若准备在 SO-101 采集的 `LeRobotDataset` 上微调轻量视觉-语言-动作策略，延伸阅读 [VLA 第 14 章：开源轻量 VLA 与人形基座横评（SmolVLA 路线）](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla)（跳层裁剪、`~100M` Flow Matching 动作专家、Apache-2.0 协议与选型决策矩阵）。
- 若跑通 SO-101 后准备升级至多指灵巧手、7-DoF / 14-DoF 准直驱双臂或低成本双足人形，延伸阅读 [开源本体硬件生态](/docs/foundations/hardware/open-source-hardware-ecosystem)（横向对比 ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite，含 `LeRobot` 灵巧手学习栈、KER 被动主臂与 OpenArm Cell 评测舱及安全/许可边界）。
