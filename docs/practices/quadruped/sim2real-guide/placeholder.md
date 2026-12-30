---
title: "Sim2Real 工程部署指南"
sidebar_position: 4
displayed_sidebar: practicesQuadrupedSidebar
description: "将四足强化学习策略安全部署到真机硬件的完整工程流程：五大 Gap 对策、关节顺序/极性/零位核查、观测契约与端到端延迟分解、PD 增益渐变、保护绳与 L0–L3 分级急停流程、五阶段上机验收清单与故障排查。"
---

# Sim2Real 工程部署指南

Sim2Sim 验证通过后，策略与真实物理世界之间仍然存在 **Sim2Real Gap**：电机热衰减、通信抖动、传感器噪声、结构弹性与地面摩擦不确定性。本指南总结一套面向四足机器人的工程化 Sim2Real 落地与安全防护流程，可直接打印或转成电子工单带进实验室执行。

:::note[验证边界说明]
本页整理的是四足真机部署的工程方法、可打印核查表模板与本仓库已有仿真/协议组件引用。**文中所有真机实测字段均留空（`____`）待实验室硬件填入，绝不含虚构的实机测试数据。** 网站构建与文档检查仅验证链接、公式引用、多语言结构与静态页面渲染，**不能替代**实体四足机器人上的标定、热负载测温、供电压降测试与硬件急停/STO（安全转矩关断）验证。
:::

## 1. Sim2Real Gap 的五大来源与对策 \{#gap-sources}

| 差异来源 | 真机典型表现 | 训练期对策 | 部署期对策 | 仓库参照 |
| :--- | :--- | :--- | :--- | :--- |
| **执行器动力学** | 电机电流饱和、温升后扭矩下降、齿轮背隙与库仑摩擦 | 电机力矩限幅、PD 增益随机化、摩擦/转子惯量随机化、扭矩-转速衰减 | 标定真实 `kp / kd`、严格按实机峰值限制指令变化率与连续 RMS 热负载 | [SysID 执行器辨识沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [CPU 步态搜索与扰动压测](/docs/practices/quadruped/servo-gait-cmaes/) |
| **通信与推理延迟** | 从采样到力矩生效存在显著环路延迟，引起腿部震荡或相位滞后 | 对观测或动作引入 1–3 步延迟随机化（如 50 Hz 下 20–60 ms） | 固定实时推理线程优先级、拆解并监控端到端 P50/P95/P99 耗时 | 本页 [§4](#obs-frame-latency) · [SysID 延迟扫描](/docs/practices/quadruped/sim2real-guide/sysid-sandbox#failure-diagnosis) · [Quaddle 第 12 章](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) |
| **质量与质心偏差** | 加装电池、雷达或计算盒后重心前后/左右偏移 | 随机化机身与负载质量、惯量张量及 CoM 偏移 | 实测称重并更新 URDF/MJCF 惯性参数 | [CS123 第 4 章](/docs/practices/quadruped/cs123/quadruped-mjcf) |
| **IMU 与编码器误差** | IMU 安装倾角偏置、陀螺仪零偏、关节零位与极性误差 | 观测注入噪声、IMU 安装角小幅随机旋转与编码器偏置 | 上电静态零偏标定、按名映射关节、单关节极性与机械限位校准 | 本页 [§3](#joint-zero-direction) · [传感器标定](/docs/foundations/perception/sensor-calibration-sim2real) |
| **地面接触与摩擦** | 瓷砖打滑、地毯阻力大、碎石/门槛局部冲击 | 地面摩擦系数（如 `0.3–1.3`）与恢复系数随机化 + 随机外力推撞 | 防滑足垫维护、低摩擦地面下调最大指令速度 | [Quaddle 附录 C](/docs/practices/quadruped/quaddle-mujoco/physical-limits) |

## 2. 真机实时部署软件架构 \{#deployment-architecture}

真机切忌把强化学习推理和电机通信写进无保护的阻塞循环，标准架构拆分为**三层解耦**：

```mermaid
flowchart LR
    A["低层硬件接口 / DDS / CAN / 串口<br/>500-1000 Hz 采样与力矩下发"] --> B["状态整理与安全监控<br/>零位偏置 / 限幅 / 倾覆保护 / E-Stop"]
    B --> C["策略推理线程 (ONNX / TensorRT)<br/>50 Hz 定时触发，推理小于 2 ms"]
    C --> B
    B --> A
```

- **有限状态机（FSM）**：至少包含 `Passive（阻尼保护）` → `FixStand（PD 缓慢起立）` → `Velocity（RL 策略接管）` → `E-Stop（紧急软切阻尼）` 四个状态。仓库内有两类典型实现可供对照：
  - **Unitree Go2 官方栈状态机**：`Passive → FixStand → Velocity`，通过手柄组合键切换——`LT + ↑` 进入 `FixStand`、`RT + A` 进入 `Velocity`、`LT + B` 退回 `Passive`（详见 [Go2 ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim#closed-loop-run)）。
  - **Petoi Quaddle 串口桥接（`OpenCatBridge`）**：位于 `codes/practices/quadruped/quaddle-mujoco/opencat_bridge.py`，以 ASCII 串口（默认 `115200 baud`）对接固件技能令牌，在回放与 CLI 入口默认开启 `min_interval_s=0.2`、`dedupe=True` 与 `watchdog_timeout_s=1.5`；所有 `stop / safe_stop / stand` 指令强制豁免节流与去重；心跳超时（`check_watchdog()`）会自动下发 `kbalance`（**不会**置位锁存急停，后续运动指令仍可放行），只有调用 `estop()` 才会下发 `kbalance` 并锁存急停状态（须显式调用 `reset_estop()` 解除）（注：`OpenCatBridge.__init__` 本身以 `min_interval_s=0.0`、`dedupe=False` 为类构造默认值，上机前须显式传参启用护栏；详见 [Quaddle 第 11 章](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards)）。
- **推理运行时选择**：优先在机载 CPU / NPU 上运行静态图 **ONNX Runtime**（关闭动态内存分配、固定单线程避免核间抖动）或 **TensorRT**，确保 50 Hz 控制周期（20 ms）下推理耗时目标稳定低于 2 ms，P99 抖动可控；导出前须确认训练框架与 ONNX 运行时的数值合同满足最大逐元素绝对误差 `< 1e-5`（参见 [Sim2Sim 数值合同验证](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)）。

## 3. 关节顺序、极性方向、机械零位与软限位核查 \{#joint-zero-direction}

真机首次切入闭环前，头号致伤/打齿根因不是策略泛化不足，而是**关节索引错位、正方向反号或零位偏置未扣除**。

**（1）按名映射规则（禁止硬编码下标）**

训练环境、MJCF/URDF 文件与厂商 SDK 的 `<actuator>` 或总线 ID 排列顺序往往不一致。启动脚本必须以**关节名称字符串**为唯一键，显式建立 `policy_idx ↔ sdk_joint_name ↔ actuator_id` 双向映射表并在启动时做全集合断言：

```python
def build_joint_map(
    policy_names: list[str],
    sdk_name_to_id: dict[str, int],
) -> list[int]:
    """按关节名解析策略下标对应的底层执行器 ID，缺失或重名立即报错中止。"""
    if len(policy_names) != len(set(policy_names)):
        raise ValueError("policy_names contains duplicate joint names.")
    missing = [name for name in policy_names if name not in sdk_name_to_id]
    if missing:
        raise KeyError(f"Missing joints in SDK map: {missing}")
    ids = [sdk_name_to_id[name] for name in policy_names]
    if len(ids) != len(set(ids)):
        raise ValueError("Multiple policy joints map to the same actuator ID.")
    return ids
```

**（2）右手定则极性检验**

- **定义核对**：在 `base_link` 坐标系中，伸出右手大拇指指向该关节的**正转轴方向**，其余四指弯曲方向即该关节角度 `+q` 增大的物理方向。注意 MuJoCo 局部 `axis="0 0 1"` 需叠加父/子 `body` 的 `quat` 旋转后再判断是否与机身 `±Y` / `±X` 轴重合（参见 [CS123 第 4 章 quat 与 axis 解读](/docs/practices/quadruped/cs123/quadruped-mjcf)）。
- **悬空点动**：吊离地面、低力矩限幅下，逐一给单个关节发送 `±0.05 rad` 至 `±0.10 rad` 的小幅阶跃或慢正弦指令，目视核对摆动方向与仿真 viewer 完全一致，并同时检查回传编码器读数增量符号与指令符号一致。

**（3）典型平台关节链顺序差异提醒**

| 平台与模型文件 | 单腿关节链（从机身向外） | 腿序与命名示例 | 易混淆陷阱 |
| :--- | :--- | :--- | :--- |
| **Pupper v3（实机与 `pupper_v3.xml`）** | `HFE (±Y) → HAA (-X) → KFE (±Y)` | `front_r / front_l / back_r / back_l`（`_1 / _2 / _3`） | CS123 §4.7.2 用于形态扫描的简化骨架 `skeleton.xml` 采用 `HAA → HFE → KFE` 且按 `FL / FR / RL / RR` 输出，切勿与实机 `pupper_v3.xml` 混用 |
| **Unitree Go2（`scene_go2.xml`）** | `HAA → HFE → KFE` | `FR / FL / RR / RL`（`*_hip / *_thigh / *_calf_joint`） | 部分训练框架默认按 `FL / FR / RL / RR` 排列，部署时必须按名映射到 `deploy.yaml` 与 SDK |

**（4）软件软限位余量**

控制端不得直接将机械硬止点写入软件限幅，应在实测硬限位 `[q_hw_min, q_hw_max]` 内收缩安全余量 $\Delta q_{\mathrm{margin}}$（依齿轮背隙与过冲特性预留，常见工程初值取 `0.05–0.10 rad`），同时配置位置与指令变化率钳位：

$$
q_{\mathrm{soft,min}} = q_{\mathrm{hw,min}} + \Delta q_{\mathrm{margin}}, \qquad
q_{\mathrm{soft,max}} = q_{\mathrm{hw,max}} - \Delta q_{\mathrm{margin}}
$$

**（5）可打印 12 关节机械零位、软限位与编码器偏置核查表（以 Pupper v3 为示例模板）**

表中“仿真参考限位”与“默认站姿 `DEFAULT_POSE`”直接取自仓库 `codes/practices/quadruped/cs123/assets/mjcfs/pupper_v3.xml` 与 `6.rl_pupper/pupper_env.py`；右侧四列须在实体机器人上实测填写，迁移 Go2 或其他平台时请替换为对应 `deploy.yaml` 关节清单。

| 下标 | 关节名（Pupper v3） | 链序作用 | 仿真参考限位 (rad) | 默认站姿 (rad) | 实测零位偏置 (rad) | 极性一致 (Pass/Fail) | 实测软限位 `[min, max]` (rad) | 核验人 / 日期 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` | `leg_front_r_1` | HFE（髋俯仰） | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `1` | `leg_front_r_2` | HAA（髋外展/内收） | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `2` | `leg_front_r_3` | KFE（膝俯仰） | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `3` | `leg_front_l_1` | HFE（髋俯仰） | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `4` | `leg_front_l_2` | HAA（髋外展/内收） | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `5` | `leg_front_l_3` | KFE（膝俯仰） | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |
| `6` | `leg_back_r_1` | HFE（髋俯仰） | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `7` | `leg_back_r_2` | HAA（髋外展/内收） | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `8` | `leg_back_r_3` | KFE（膝俯仰） | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `9` | `leg_back_l_1` | HFE（髋俯仰） | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `10` | `leg_back_l_2` | HAA（髋外展/内收） | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `11` | `leg_back_l_3` | KFE（膝俯仰） | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |

## 4. 观测契约、IMU 零偏与端到端延迟分解 \{#obs-frame-latency}

**（1）观测向量与坐标系契约核对清单**

上机前必须逐项确认实机观测构造与训练环境完全同构（参见 [Sim2Sim 排查清单](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)）：

- **四元数顺序**：MuJoCo（`framequat` / `qpos[3:7]`）使用 **`[w, x, y, z]`**，而 ROS 消息及部分姿态库使用 **`[x, y, z, w]`**。混用会导致投影重力与机体系速度瞬间错乱；接入驱动后须做单位四元数范数检查与绕单轴转动符号核验。
- **机身系角速度**：确认部署端读取的陀螺仪数据位于**机身局部坐标系**（对应 MuJoCo `gyro` / 自由关节 `qvel[3:6]`），而非世界坐标系。静止放置于水平面采集一段窗口均值以扣除静态零偏，并监控运行时温漂。
- **静止重力投影**：机器人水平直立静止时，机身坐标系下的单位重力投影向量必须接近 **`[0, 0, -1]`**（检查四元数旋转是否漏取逆 `quat_inv` 或旋转矩阵漏转置）。依次轻抬机头、机尾、左侧与右侧，确认 $g_x$、$g_y$ 分量符号与仿真一致。
- **归一化统计量（`EmpiricalNormalization` / `VecNormalize`）**：确认运行均值与方差已**烘焙进 ONNX 计算图**（`Sub` / `Div` 节点），避免部署端遗漏归一化或重复归一化；对实机日志回放检查观测分量的均值、极值及是否存在 `NaN` / `Inf`。

**（2）端到端环路延迟分解公式与打点方法**

从传感器物理采样到执行器产生有效力矩的总环路延迟 $T_{\mathrm{loop}}$ 按链路拆解如式 $\eqref{eq:loop-latency}$ 所示：

$$
\begin{equation}\label{eq:loop-latency}
T_{\mathrm{loop}} = T_{\mathrm{sample}} + T_{\mathrm{bus,up}} + T_{\mathrm{infer}} + T_{\mathrm{bus,down}} + T_{\mathrm{act}}
\end{equation}
$$

其中全部符号定义如下（单位统一为 `ms`）：

- $T_{\mathrm{loop}}$：单次闭环从物理状态采样时刻到执行器产生目标方向力矩响应的**端到端总环路延迟**；
- $T_{\mathrm{sample}}$：IMU 与关节编码器的**采样、滤波及驱动缓存等待耗时**（包含 USB-Serial 聚合定时器等缓冲延时，详见 [CAN 与 MCU 通信排障](/docs/foundations/communication/can-mcu#troubleshooting)）；
- $T_{\mathrm{bus,up}}$：传感器状态帧从 MCU/驱动器经 CAN / DDS / 串口**上行传输并进入控制进程队列的耗时**；
- $T_{\mathrm{infer}}$：控制进程完成观测拼接、归一化、ONNX/TensorRT 推理及安全门限裁剪的**计算耗时**；
- $T_{\mathrm{bus,down}}$：控制指令帧从主控**下行发送至驱动板并完成解析入列的耗时**；
- $T_{\mathrm{act}}$：驱动板电流环建立、机械背隙啮合及舵机/电机**从收帧到产生有效输出转矩的响应耗时**。

**打点方法**：在同一主机进程内一律使用单调时钟（如 Python `time.monotonic_ns()` 或 C++ `CLOCK_MONOTONIC`）记录 `T_infer` 与收发时间戳，严禁使用会受 NTP 校时跳变的墙上时钟；跨主机/MCU 环节依赖 `header.stamp` 或硬件同步时间戳对齐（参见 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation)）。在稳定运行至少 `1000` 个控制周期后汇总 P50、P95、P99 与最大值。

**（3）端到端延迟待实测统计表（实验现场填写）**

| 延迟分量 | 对应打点边界 | 待测 P50 (ms) | 待测 P95 (ms) | 待测 P99 (ms) | 待测 Max (ms) | 工程参考与关联 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| $T_{\mathrm{sample}}$ | 传感器中断/硬件戳 → 驱动发布戳 | `____` | `____` | `____` | `____` | 排查 FTDI `latency_timer` 等驱动聚合缓冲 |
| $T_{\mathrm{bus,up}}$ | 驱动发送戳 → 控制线程收帧戳 | `____` | `____` | `____` | `____` | 关注总线负载率与丢包重传毛刺 |
| $T_{\mathrm{infer}}$ | 观测打包开始 → 安全限幅完成 | `____` | `____` | `____` | `____` | 50 Hz（20 ms）周期下目标稳定 `< 2 ms` |
| $T_{\mathrm{bus,down}}$ | 控制帧发出戳 → MCU/驱动回执戳 | `____` | `____` | `____` | `____` | 区分协议 RTT 与单向耗时，避免翻倍误算 |
| $T_{\mathrm{act}}$ | 驱动收指令 → 电流/位置首次响应 | `____` | `____` | `____` | `____` | 悬空阶跃实测；可叠加背隙空程耗时 |
| **$T_{\mathrm{loop}}$（总计）** | 见式 $\eqref{eq:loop-latency}$ | `____` | `____` | `____` | `____` | 与训练期延迟随机化上界（如 1–3 步）对齐 |

**（4）与仓库仿真延迟压测及系统辨识指标的衔接**

- **纯仿真 FIFO 延迟压测参考（[`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation)）**：在 MuJoCo 3.7.0 纯仿真（50 Hz 离散环形队列，**尚未经过真机闭环验证**）中，单独注入 `0 / 20 / 40 ms`（`0 / 1 / 2` 步）延迟时，理想高速步态 `ideal_cmaes` 在 `20 ms` 尚可维持（`+5.57 m`），但在 **`40 ms` 时于 `3.90 s` 摔倒**（`+2.39 m`）；而经扰动感知搜索得到的 `robust_cmaes` 在 `40 ms` 下仍保持稳定（`+4.43 m`）。该结果定量提示：实测 $T_{\mathrm{loop}}$ 若逼近或超过训练假设，必须扩大训练延迟随机化范围或先降增益/降频。
- **桌面舵机级时间延迟辨识（[Quaddle 第 12 章](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id)）**：对于采用固件步态与外部视觉闭环的平台，应同步实测三项宏观延迟并回灌至桥接与 Harness 门禁——命令—起动延迟 $T_{\mathrm{start}}$、命令—刹停延迟 $T_{\mathrm{stop}}$ 以及相机帧端到端延迟 $T_{\mathrm{cam}}$，分别用于校准 `min_interval_s`、到站停稳等待窗口与 `MAX_FRAME_AGE`。

## 5. 目标位姿与 PD 增益渐变策略 \{#pd-ramp-strategy}

机器人刚上电或刚从 `Passive` 切入 `FixStand` 时，当前关节角 $q_0$ 往往与标称站姿 $q_{\mathrm{stand}}$ 相差较大。若直接一步下发满额刚度 $k_{p,\mathrm{nom}}$ 与目标角 $q_{\mathrm{stand}}$，会产生巨大的瞬时力矩阶跃，极易拉爆峰值电流触发 BEC 掉电保护、打坏齿轮甚至甩伤操作员。

**（1）分段线性缓升公式**

在起立过渡窗口 $t \in [t_0,\, t_0 + T_{\mathrm{ramp}}]$ 内，按归一化进度 $\alpha(t)$ 同步缓升参考位姿与 PD 增益，如式 $\eqref{eq:pd-ramp}$ 所示：

$$
\begin{equation}\label{eq:pd-ramp}
\begin{aligned}
\alpha(t) &= \mathrm{clip}\!\left(\frac{t - t_0}{T_{\mathrm{ramp}}},\, 0,\, 1\right), \\
q_{\mathrm{ref}}(t) &= \bigl(1 - \alpha(t)\bigr)\,q_0 + \alpha(t)\,q_{\mathrm{stand}}, \\
k_p(t) &= k_{p,\min} + \alpha(t)\,\bigl(k_{p,\mathrm{nom}} - k_{p,\min}\bigr), \\
k_d(t) &= k_{d,\min} + \alpha(t)\,\bigl(k_{d,\mathrm{nom}} - k_{d,\min}\bigr)
\end{aligned}
\end{equation}
$$

随后以 $\tau(t) = \mathrm{clip}\!\big(k_p(t)\,(q_{\mathrm{ref}}(t) - q) - k_d(t)\,\dot{q},\, -\tau_{\max},\, \tau_{\max}\big)$ 下发限幅力矩。全部符号定义如下：

- $t$、$t_0$、$T_{\mathrm{ramp}}$：当前单调时刻、缓升启动时刻与缓升总时长（`s`），工程上必须满足 $T_{\mathrm{ramp}} > 0$；
- $\alpha(t) \in [0, 1]$：归一化缓升进度系数（超出窗口后钳位在 `0` 或 `1`）；
- $q_0$、$q_{\mathrm{stand}}$、$q_{\mathrm{ref}}(t)$：切入瞬间锁存的实测初始关节角向量、目标站姿关节角向量与时刻 $t$ 的平滑参考角向量（`rad`）；
- $k_p(t)$、$k_{p,\min}$、$k_{p,\mathrm{nom}}$：时刻 $t$ 的比例刚度、起始安全微刚度与标称站立刚度（`N·m/rad`）；
- $k_d(t)$、$k_{d,\min}$、$k_{d,\mathrm{nom}}$：时刻 $t$ 的阻尼系数、起始安全阻尼（要求 $k_{d,\min} > 0$，防止刚上电无阻尼塌落）与标称站立阻尼（`N·m·s/rad`）；
- $q$、$\dot{q}$、$\tau_{\max}$：当前实测关节角（`rad`）、关节角速度（`rad/s`）与软限幅力矩上限（`N·m`）。

**（2）2–3 s 工程示例模板与 CS123 第 6 章边界说明**

- **起步模板（非已验证真机基准）**：在悬空与保护绳起立阶段，可将 $T_{\mathrm{ramp}}$ 设为 **`2.0–3.0 s`**，起始取 $k_{p,\min} = 0$（或极小值）与轻量阻尼 $k_{d,\min} > 0$，在 $q_{\mathrm{ref}}(t)$ 平滑插值到位且实测跟踪误差收敛后，再允许从 `FixStand` 切入 `Velocity`。切忌在 `Velocity` 首帧跳过残差渐变或动作滤波。
- **CS123 第 6 章仿真参数边界**：在 [CS123 第 6 章](/docs/practices/quadruped/cs123/rl-gait)（`6.rl_pupper/pupper_env.py`）中，控制周期为 `50 Hz`（`DT_CONTROL = 0.02 s`，`DT_PHYSICS = 0.004 s`），采用 `KP = 5.0`、`KD = 0.25`、`ACTION_SCALE = 0.5`（注：`pupper_v3.xml` 默认 `<general>` 为 `kp = 5.0, kd = 0.1`、`forcerange = [-3, 3] N·m`）。该环境**不含质量/摩擦/PD 域随机化、观测噪声与动作延迟**，仅用于平地仿真速度跟踪，**不可**不加缓升与台架标定直接照搬上满电真机（参见 [CS123 第 1 章 PD 阻尼与积分饱和](/docs/practices/quadruped/cs123/pid-control)）。

**（3）纯 Python 概念示例（零外部依赖，含参数合法性与除零防护）**

```python
from __future__ import annotations

import math
from typing import Sequence


def compute_pd_ramp_step(
    t: float | None,
    t0: float | None,
    t_ramp: float,
    q_init: Sequence[float],
    q_stand: Sequence[float],
    q_meas: Sequence[float],
    dq_meas: Sequence[float],
    kp_min: float,
    kp_nom: float,
    kd_min: float,
    kd_nom: float,
    tau_limit: float,
) -> tuple[list[float], list[float], float, float, float]:
    """按式 (eq:pd-ramp) 计算单拍 PD 缓升参考角、限幅力矩与当前增益。"""
    if t is None or t0 is None:
        raise ValueError("Timestamps t and t0 must not be None.")
    scalars = (t, t0, t_ramp, kp_min, kp_nom, kd_min, kd_nom, tau_limit)
    if not all(
        isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        for v in scalars
    ):
        raise ValueError("All scalar parameters must be finite real numbers.")
    if t_ramp <= 0.0:
        raise ValueError("t_ramp must be strictly positive.")
    if kp_min < 0.0 or kp_nom < kp_min or kd_min <= 0.0 or kd_nom < kd_min or tau_limit <= 0.0:
        raise ValueError("Require 0 <= kp_min <= kp_nom, 0 < kd_min <= kd_nom, and tau_limit > 0.")

    n = len(q_init)
    if n == 0 or not (len(q_stand) == len(q_meas) == len(dq_meas) == n):
        raise ValueError("Joint vectors must be non-empty and share identical length.")
    for name, vec in (("q_init", q_init), ("q_stand", q_stand), ("q_meas", q_meas), ("dq_meas", dq_meas)):
        if not all(
            isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
            for x in vec
        ):
            raise ValueError(f"{name} contains non-finite or non-numeric entries.")

    alpha = min(1.0, max(0.0, (float(t) - float(t0)) / float(t_ramp)))
    kp = float(kp_min) + alpha * (float(kp_nom) - float(kp_min))
    kd = float(kd_min) + alpha * (float(kd_nom) - float(kd_min))

    q_ref: list[float] = []
    tau_cmd: list[float] = []
    for q0_i, qs_i, q_i, dq_i in zip(q_init, q_stand, q_meas, dq_meas):
        qr_i = (1.0 - alpha) * float(q0_i) + alpha * float(qs_i)
        tau_i = kp * (qr_i - float(q_i)) - kd * float(dq_i)
        tau_i = min(float(tau_limit), max(-float(tau_limit), tau_i))
        q_ref.append(qr_i)
        tau_cmd.append(tau_i)

    return q_ref, tau_cmd, kp, kd, alpha
```

**（4）缓升与运行期中止判据**

发生下列任一情况时，立即中止缓升并切入 L2/L3 急停（不得强行继续抬高 `kp`）：

- **过流与母线压降**：总电流逼近 BEC 连续限流值或电池母线电压明显跌向 MCU 欠压复位线（纯仿真参照 [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo) 中 `robust_cmaes` 的 100 组综合扰动压测：`5A` 过小 BEC 因总电流超 `5.0 A` 触发 `100/100` 过流掉电摔倒，中位最低电压保持在 `6.74 V`、并未跌破 `4.8 V` 欠压阈值；真正逼近 `4.5 V` 欠压复位阈值的是 `6.6 V / 0.22 Ω` 旧电池，其中位最低电压被拉至 `4.72 V`）。
- **RMS 热负载预警与判负**：参考 `servo-gait-cmaes/servo_model.py` 中的纯仿真热负载指标 `RMS(τ_i / τ_stall)`——**`> 36%` 触发连续温升预警**、**`> 50%` 触发过热中止**；实机还必须同步依据电机/舵机数据手册监测外壳与驱动板实测温度及额定持续电流（注意虚标低力矩舵机会显著抬高相对自身堵转力矩的真实 RMS 占比）。
- **跟踪异常或姿态超限**：任一关节长时间顶在软限位或跟踪误差异常增大（疑似机械卡滞/连杆勾绳）、出现剧烈高频嗡鸣、或机身倾斜超出安全保护角（CS123 第 6 章仿真终止条件为 `up_in_body_z < cos(0.52)`，即约 `30°`；真机中止阈值应按平台高度与重心更保守地设定）。

## 6. 保护绳规范、双人协作与 L0–L3 分级急停流程 \{#safety-harness-estop}

**（1）吊装与松弛保护绳机械要求**

- **承重与连接点**：吊架与挂绳额定承载须充分高于整机质量及坠落冲击载荷；挂点优先选在机身刚性主框架靠近质心上方，严禁拴在脆弱外壳、雷达支架或电源线束上，并确保绳索不干涉关节连杆运动包络。
- **两态长度设定**：阶段 2（悬空干跑）将四足完全悬离地面；阶段 3–4（落地测试）保持保护绳**自然松弛不承力**（避免替策略分担重力或引入虚假俯仰力矩），同时长度足以在四足塌陷时于机身/传感器砸地前稳稳接住。
- **场地防护**：地面铺设高密度缓冲垫，标出清晰的脚部/连杆夹点禁入半径；所有外露线缆提前扎紧固定，避免挂扯。

**（2）双人协作职责分工（首次上机严禁单人操作）**

| 角色 | 站位与手持装备 | 核心职责 | 明确口令与交接 |
| :--- | :--- | :--- | :--- |
| **主操作员（Operator）** | 位于机器人侧后方安全距离外，监控终端/遥控器与实时遥测曲线 | 负责状态机切换、指令限幅、核查延迟/电流/温度与日志落盘 | 每次切态前高声通报（“准备上电” → “切入 FixStand” → “切入 Velocity”），得到回应后方可执行 |
| **安全员（急停手 / 扶绳手）** | 站在侧面可无遮挡触达物理急停按钮与保护绳的位置，手不离开急停/挂绳 | 随时准备拍下硬件急停并在失稳瞬间提拉保护绳承重；发现异常拥有**一票否决权** | 回应“急停就绪 / 绳已就位”；一旦触发异常立即喊“急停”并先断动力电，再待静止后复位 |

**（3）L0–L3 分级急停流程图与安全旁路/幂等复位契约**

```mermaid
flowchart TD
    L0["L0 正常运行: Velocity 策略闭环<br/>实时监控帧龄 / 残差 / 电流 / 温度 / 姿态"] --> CHK1{"轻度异常?<br/>如帧龄抖动 / 残差偏高 / 电流预警"}
    CHK1 -->|"是"| L1["L1 降级冻结: 指令归零或速度限幅<br/>保持平衡姿态并告警记录"]
    L1 --> REC1{"异常窗口内自动恢复<br/>且未触发新故障?"}
    REC1 -->|"是"| L0
    REC1 -->|"否"| L2["L2 锁存软急停: 免节流旁路 (safetyBypass)<br/>切纯阻尼 kp=0, kd>0 或 kbalance，锁存 estop"]
    CHK1 -->|"否"| CHK2{"中重度异常?<br/>倾覆 / 心跳超时 / RMS 超 50% / 软急停按键"}
    CHK2 -->|"是"| L2
    CHK2 -->|"否"| L0
    L2 --> CHK3{"软急停失效 / 失控甩腿 /<br/>过流冒烟 / 人工拍下急停?"}
    CHK3 -->|"是"| L3["L3 硬件急停: 物理急停断动力母线 / STO<br/>保护绳与缓冲垫承重，严禁软件自动复电"]
    CHK3 -->|"否"| INS["人工现场排障与零位/供电复检"]
    L3 --> INS
    INS --> RST["reset_estop 显式复位:<br/>保留 idempotency_key 去重 + 强制 operator_ack=true"]
    RST --> PASS["回到 Passive 阻尼待命<br/>严禁直接跳回 Velocity"]
```

- **单次紧急停机绕过节流与去重（Single-Shot Bypass）**：`safe_stop` 与 `estop` 属于最高优先级安全原语，**必须无条件绕过指令节流、去重与乐观版本锁（`expected_state_version`），不读取也不写入幂等缓存**，防止总线拥塞或上层连发指令时把急停包吞掉。这与 [Quaddle 第 11 章 `OpenCatBridge`](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards) 的 `stop / safe_stop / stand` 豁免策略（及 `watchdog_timeout_s=1.5` 断流自动下发 `kbalance` 但不锁存，锁存急停须调用 `estop()`）一脉相承。
- **急停复位（`reset_estop`）幂等去重与显式人工确认契约**：与停机原语不同，**`reset_estop` 允许绕过节流与 `expected_state_version` 锁，但必须保留 `idempotency_key` 幂等去重，并强制要求显式 `operator_ack: true`**，以防止网络重传的旧复位回执意外解除新锁存的急停（该契约在仓库 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox#workspace-and-side-effects) 中已实现完整单测；注：Quaddle 仓内最小脚本 `opencat_bridge.py` 的 `reset_estop()` 当前为无参示例方法，上机接入远程服务或 Agent 时应补齐幂等键与人工确认字段）。硬件 STO / SS1 双通道急停原理与故障树排查见 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto)。

## 7. 五阶段安全上机验收清单（严禁跳步） \{#bringup-checklist}

每次更换策略权重、修改观测代码、变更硬件线束或调整 PD 增益后，必须按顺序通过以下五关；任一阶段为 `Fail` 立即退回前一关，严禁带病推进。表中同步标注与 [Quaddle 第 12 章四级门禁（Level 0–4）](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#staged-acceptance) 的对应关系：

| 阶段 | 核心操作 | 硬性 Pass/Fail 门禁 | 对应 Quaddle 门禁 | 实测记录 / 判定 |
| :--- | :--- | :--- | :--- | :---: |
| **阶段 1：离线回放与数值对齐（Dry Run）** | 用真机录制日志（`rosbag` / CSV）离线喂给部署端推理与状态整理代码；核查 `build_joint_map`、四元数顺序、`EmpiricalNormalization` 与 `safe_stop`/`reset_estop` 契约 | 观测无 `NaN`/`Inf` 或异常跳变；静止重力投影接近 `[0, 0, -1]`；训练框架 vs ONNX 最大逐元素误差 `< 1e-5`；离线断联必触发 Watchdog 与急停锁存 | **Level 0（离线回放）** | `____` / `[ ] Pass [ ] Fail` |
| **阶段 2：悬空吊装干跑（Air-Test）** | 四足完全悬空，双手远离连杆夹点，急停手就位；依次完成单关节小幅点动、PD 缓升 `FixStand` 与极小前向指令 `Velocity` | 12 关节按表极性 100% 一致；缓升过程无反向猛甩与异响；`T_loop` P95/P99 与 `T_infer` 已打点入表且在预算内；心跳中断与人工急停响应确认 | **Level 0（架空台架）** | `____` / `[ ] Pass [ ] Fail` |
| **阶段 3：保护绳落地零速站立** | 平地铺设缓冲垫并挂好松弛保护绳；从 `FixStand` 缓升站稳后切入策略零速指令 `[0, 0, 0]` 持续观察至少 `30 s` | 无持续高频嗡鸣震荡或明显单向漂移；母线电压未跌近欠压复位线；关节 RMS 负载低于 `36%` 预警线且无局部异常发烫 | **Level 1（起步准备）** | `____` / `[ ] Pass [ ] Fail` |
| **阶段 4：低速平地闭环测试** | 将最大速度指令限幅至标称值的 **30%–50%**，依次测试直行、停稳、小幅转向与侧移，并实测一次急停与 `reset_estop` 人工确认复位 | 指令跟踪方向正确且停稳无明显滑冲；单次软急停绕过节流即刻进入阻尼保护（`kp = 0, kd > 0` 或 `kbalance`）；`reset_estop` 需 `operator_ack: true` 且回放旧回执不误解锁 | **Level 1–2（单站/多站闭环）** | `____` / `[ ] Pass [ ] Fail` |
| **阶段 5：渐进放开与抗扰验证** | 逐步恢复目标速度上限，在胶垫、木地板、短绒地毯与受控轻推条件下完整记录指令速度、估计速度、电流、温度、帧龄与推理耗时；进阶可叠加旧帧/遮挡/封闭故障注入 | 无失控摔倒、无碰撞与误报完成；全部异常与降级均能在 Trace 中完整追溯；实测数据回灌仿真域随机化与容差阈值 | **Level 3–4（故障注入与智能层进阶）** | `____` / `[ ] Pass [ ] Fail` |

**上机签收记录表（每轮测试独立留档）**

| 字段 | 填写内容（严禁留假数据） | 字段 | 填写内容 |
| :--- | :--- | :--- | :--- |
| 测试日期 / 场地地面 | `____` | 策略版本 / SHA-256 | `____` |
| 标定表版本（§3） | `____` | ONNX 对齐最大误差 | `____`（要求 `< 1e-5`） |
| 电池初始开路电压 / BEC 额定 | `____ V / ____ A` | 实测 $T_{\mathrm{loop}}$ P95 / P99 | `____ / ____ ms` |
| 主操作员签字 | `____` | 安全员（急停手）签字 | `____` |
| 本轮最高通过阶段 | `____` | 综合判定 | `[ ] Pass  [ ] Fail  [ ] Hold` |

## 8. 常见真机故障快速诊断 \{#troubleshooting}

| 现象 | 最常见原因 | 排查动作 |
| :--- | :--- | :--- |
| **切入策略瞬间剧烈甩腿 / 趴地** | 关节映射表错位、符号取反、HFE/HAA 链序混淆或归一化统计量缺失 | 立刻触发急停并断动力，回到阶段 1 逐关节打印 `qpos - default` 与 `action`，核查按名映射与 ONNX 烘焙 |
| **站立时腿部高频嗡鸣抖动** | 实机控制延迟偏大、`kp` 过高或 `action_rate` 惩罚不足 | 降低实机 `kp` / 适度提高 `kd` 测试，核查 `T_loop` P99 与动作低通滤波 |
| **原地一直往某一侧歪着走** | IMU 安装倾角偏置、质心未居中或关节零位偏移 | 静止平地读取重力投影向量是否接近 `[0, 0, -1]`，重标关节零点、称重核对质心与 IMU 偏置 |
| **在瓷砖上迈步打滑摔倒** | 训练摩擦范围过窄（偏高）或足端落脚切向速度过大 | 扩宽训练摩擦下限至 `0.3–0.4`、适当提高 `foot_slip` 惩罚并在低摩擦地面下调指令上限 |
| **PD 缓升起立阶段突然冲击 / 异响或过流** | 跳过缓升直接上满 `kp`、锁存的 `q_0` 与当前姿态不符、或机械卡滞/连杆勾绳 | 立刻急停检查连杆与保护绳干涉；核验 `t_ramp`（如 `2–3 s`）、`kd_min > 0` 与 `compute_pd_ramp_step` 参数边界 |
| **端到端延迟增大导致相位滞后 / 步态发散** | USB 聚合缓冲、非实时线程被抢占、总线丢帧重传或推理核间抖动 | 按式 $\eqref{eq:loop-latency}$ 分段打点定位尖峰；核查 FTDI `latency_timer`、CAN 总线负载率与 ONNX 单线程绑定（参见 `servo-gait-cmaes` 0/20/40 ms 压测规律） |
| **电池压降 / BEC 限流引发重启掉电** | 电池老化内阻过高、低电量放电、BEC 持续电流余量不足 | 记录母线最低电压与峰值总电流，检查电源线压降与接头接触电阻；**先排供电天花板，再调控制算法** |
| **四元数顺序错位或 IMU 零偏未扣导致翻转/慢漂** | MuJoCo `[w, x, y, z]` 与 ROS `[x, y, z, w]` 混淆、旋转漏取逆或温漂未扣 | 静态与四向手倾检验重力投影 `[0, 0, -1]` 符号；重新采集静止窗口均值并校验角速度坐标系 |
| **急停复位后旧指令或旧复位回执重放导致误启动** | `reset_estop` 缺少幂等去重或人工确认、上位机队列残留旧运动命令 | 清空指令队列并回到 `Passive`；强制 `safe_stop`/`estop` 旁路免缓存，`reset_estop` 保留 `idempotency_key` 去重并校验 `operator_ack: true` |

## 9. 关联基础与实战 \{#related}

- **前置理论与通信基础**：[物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) · [传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)
- **CS123 四足核心章节**：[第 1 章：执行器与 PD 控制](/docs/practices/quadruped/cs123/pid-control) · [第 4 章：搭建四足机器人（MJCF 与关节链）](/docs/practices/quadruped/cs123/quadruped-mjcf) · [第 6 章：策略训练（PPO）](/docs/practices/quadruped/cs123/rl-gait) · [第 8 章：视觉感知](/docs/practices/quadruped/cs123/perception)
- **Petoi Quaddle 真机迁移专题**：[第 11 章：OpenCat 协议与串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [第 12 章：系统辨识与四级分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) · [附录 C：物理硬边界与模型近似](/docs/practices/quadruped/quaddle-mujoco/physical-limits)
- **跨仿真压测与兄弟平台**：[四足 Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder) · [SysID 执行器辨识沙盒（纯 CPU 零依赖）](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/) · [Unitree Go2 官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) · [RUA 机械臂 MCP 沙盒（契约与急停复位）](/docs/practices/robot-arm/rua-mcp-sandbox) · [SO-101 真机安全测试](/docs/practices/robot-arm/data-collection/so101-lerobot-real)
- **跨层排障总览**：[具身策略调试与失效诊断实战手册（Sim2Real 突然失稳与故障复盘卡）](/docs/overview/embodied-debugging-playbook#sim2real-instability)
