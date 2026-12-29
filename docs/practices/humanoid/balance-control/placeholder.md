---
title: "双足动态平衡与抗扰控制"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "双足与两轮足机器人动态平衡原理与实战：支撑多边形与 CoP/ZMP 判据、LIPM 与瞬时捕获点（ICP/DCM）推导、质心角动量与 CMP 扩展、仓内 RL 抗推训练配方对照及定量压测协议。"
---

# 双足动态平衡与抗扰控制

与四足机器人拥有宽大的多点支撑多边形不同，双足与两轮足机器人本质上是**欠驱动倒立摆**：支撑面积窄、质心高、外力推撞或轻微地面起伏都会迅速放大倾倒力矩。本章从经典质心与压力中心判据出发，完整推导线性倒立摆（LIPM）、瞬时捕获点（ICP / DCM）与质心角动量 / CMP 扩展，再衔接本仓库 **MicroDuck RL**、**Flamingo** 与 **Unitree G1** 的真实抗推配置、常见失效模式与定量压测协议。

---

## 1. 支撑多边形、LIPM 与瞬时捕获点（ICP / DCM） \{#lipm-capture-point}

### 1.1 坐标系约定与 CoM / CoP / ZMP 判据

本章统一采用右手系机体/地面参考框架：

- $+x$ 轴指向**正前方**（矢状面运动方向）；
- $+y$ 轴指向**左侧**（冠状面横移方向）；
- $+z$ 轴**竖直向上**（重力加速度 $\mathbf{g} = [0, 0, -g]^\top$，地面对机器人的合反作用力 $\mathbf{F} = [F_x, F_y, F_z]^\top$）。

判断机器人是否会倾覆，需要区分两个边界概念：

- **支撑多边形（Support Polygon, $\mathcal{S}$）**：所有有效接触点在地面（$z = 0$）上的凸包。双足双脚着地时为涵盖双脚鞋底的凸包，单脚支撑时退化为单脚掌区域，两轮足机器人则进一步退化为连接左右轮触地点的**一条线段**。
- **CoM 投影 vs CoP / ZMP**：静态平衡要求质心（CoM）水平投影 $(x, y)$ 落在 $\mathcal{S}$ 内；动态行走中允许质心暂时越出 $\mathcal{S}$，只要**压力中心**（CoP）——与平地接触时的**零力矩点**（ZMP，水平倾覆力矩为零的地面点）重合——保持在支撑多边形内部（$p_x, p_y \in \mathcal{S}$），脚掌就不会绕鞋尖或鞋跟翻起。一旦所需恢复力矩迫使理想 ZMP 越过鞋底边缘，脚掌只能发生被动滚动倾覆。

### 1.2 线性倒立摆模型（LIPM）推导

假设机器人质心维持在常高度 $z_c$（$\ddot{z} = 0 \implies F_z = m g$）、地面平坦（$z_p = 0$），且暂忽略整机绕质心的角动量变化率（$\dot{\mathbf{L}} = \mathbf{0}$，将整机视为集中质量点）。对地面压力中心 $\mathbf{p} = [p_x, p_y, 0]^\top$ 列矢状面力矩平衡：

$$
m \ddot{x} z_c - m g (x - p_x) = 0
$$

移项即得**线性倒立摆模型（Linear Inverted Pendulum Model, LIPM）**：

$$
\begin{equation}\label{eq:lipm-dynamics}
\ddot{x} = \omega_0^2 (x - p_x), \qquad \omega_0 = \sqrt{\frac{g}{z_c}}
\end{equation}
$$

其中 $\omega_0$ 为倒立摆固有频率（单位 $\text{rad/s}$），$1 / \omega_0 = \sqrt{z_c / g}$ 是质心失稳发散的时间常数。冠状面满足完全同构的方程 $\ddot{y} = \omega_0^2 (y - p_y)$。

> **物理直觉**：质心高度越高，$\omega_0$ 越小、倾倒响应越慢（留给控制器反应的时间窗略长，但重力力臂也越大）；反之，微型双足（如 MicroDuck 站高约 $0.115\text{ m}$）的 $1/\omega_0 \approx 0.11\text{ s}$，几乎是全尺寸人形（如 Unitree G1 骨盆高约 $0.78\text{ m}$，$1/\omega_0 \approx 0.28\text{ s}$）的 $1/2.6$，对控制延迟与观测滞后更为敏感。

### 1.3 瞬时捕获点（ICP / DCM）一阶解耦

式 $\eqref{eq:lipm-dynamics}$ 是一个二阶不稳定系统，同时包含指数发散模态与指数收敛模态。引入**瞬时捕获点（Instantaneous Capture Point, ICP，又称发散运动分量 DCM）**：

$$
\xi_x = x + \frac{\dot{x}}{\omega_0}
$$

对 $\xi_x$ 求导并代入式 $\eqref{eq:lipm-dynamics}$，原二阶动力学立即解耦为两个一阶方程：

$$
\begin{equation}\label{eq:lipm-dcm}
\dot{x} = -\omega_0 (x - \xi_x), \qquad
\dot{\xi}_x = \omega_0 (\xi_x - p_x)
\end{equation}
$$

这一解耦揭示了双足平衡最核心的结构特性：

1. **质心天然追踪捕获点**：$\dot{x} = -\omega_0(x - \xi_x)$ 是**固有稳定**的一阶系统——只要能稳住 $\xi_x$，质心 $x$ 会以时间常数 $1/\omega_0$ 指数趋近 $\xi_x$。
2. **全部不稳定性集中在 $\xi_x$ 上**：若 $p_x$ 在未来保持不变，式 $\eqref{eq:lipm-dcm}$ 的解析解为 $\xi_x(t) = p_x + (\xi_x(0) - p_x)e^{\omega_0 t}$，任何初始偏差 $(\xi_x(0) - p_x) \ne 0$ 都会按 $e^{\omega_0 t}$ 指数放大！
3. **“捕获”的精确含义**：当外力推撞使机器人瞬间获得前向速度 $\dot{x} > 0$ 时，只要将支撑点（新落脚点）精准放到 $p_x = \xi_x(0) = x + \dot{x}/\omega_0$ 处，即可令 $\dot{\xi}_x = 0$；从能量角度看，恰好等价于初动能 $\frac{1}{2}m\dot{x}^2$ 在质心滑行至支点正上方时完全转化为倒立摆势能 $\frac{1}{2}m\omega_0^2(p_x - x)^2$。

### 1.4 三级抗扰恢复策略层级

由式 $\eqref{eq:lipm-dcm}$ 可直接推导双足面对不同强度扰动时的三级升级机制：

```mermaid
flowchart TD
    D["外部扰动注入<br/>计算捕获点 xi = x + dx_dt / omega_0"] --> C1{"xi 是否仍在<br/>当前足底支撑多边形 S 内?"}
    C1 -->|"是（小扰动）"| S1["1. 踝策略（Ankle Strategy）<br/>调节踝力矩移动 CoP p_x<br/>使 p_x 逼近或越过 xi"]
    C1 -->|"否（中等 / 大扰动）"| C2{"通过角动量变化 L_dot_y<br/>CMP 能否覆盖 xi?"}
    C2 -->|"是（中等扰动）"| S2["2. 髋 / 角动量策略（Hip & CMP）<br/>俯仰躯干或摆臂产生 L_dot_y<br/>将虚拟支点 CMP 推至足底外"]
    C2 -->|"否（大扰动或关节触限）"| S3["3. 迈步捕获策略（Stepping / Capture）<br/>快速抬腿跨步至 xi 附近<br/>重建支撑多边形（或轮式滚动追赶）"]
    S1 --> E["恢复直立：x 指数收敛至 p_x"]
    S2 --> E
    S3 --> E
```

| 平衡策略 | 适用扰动强度 | 物理机制 | 核心约束与局限 |
| :--- | :---: | :--- | :--- |
| **踝策略（Ankle）** | 小扰动 | 调整踝关节力矩移动足底压力中心 $p_x$，直接压制 $\xi_x - p_x$ | 受限于脚掌前后长度与地面静摩擦锥，通常仅能缓冲数厘米偏移 |
| **髋 / 质心角动量策略（Hip / CMP）** | 中等扰动 | 俯仰躯干、弯髋或摆动手臂产生角动量变化率 $\dot{L}_y$，将虚拟力矩支点移出鞋底 | 受限于关节行程、峰值转速/力矩，且无法无限持续施加角加速度 |
| **迈步恢复策略（Stepping）** | 大扰动 | 主动抬脚跨步，将下一支撑多边形中心移至捕获点 $\xi$ 附近 | 需要足够高的摆腿加速度、落点规划与地面附着系数 $\mu$ |

> **纯 CPU 动手验证**：想在不启动 GPU 或 MuJoCo 的前提下亲手验证式 $\eqref{eq:lipm-dynamics}$–$\eqref{eq:lipm-dcm}$ 的精确 ZOH 演化、非对称足底临界边界、观测延迟 Hopf 失稳与三级恢复切换，请前往 [LIPM + Capture Point 抗推平衡仿真沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)（零外部依赖 Python 标准库 + 12 项确定性单测）。

---

## 2. 质心角动量扩展与 CMP 模型 \{#angular-momentum-cmp}

真实人形与轮腿机器人并非质点。当机器人剧烈前倾弯腰、甩臂救场或被快速推撞时，整机绕质心的角动量变化率 $\dot{\mathbf{L}} \ne \mathbf{0}$，式 $\eqref{eq:lipm-dynamics}$ 的点质量假设不再成立。

### 2.1 右手法则符号约定与 CMP 方程推导

沿用第 1.1 节右手坐标系（$+x$ 前、$+y$ 左、$+z$ 上），地面对机器人的作用点为 CoP $\mathbf{p} = [p_x, p_y, 0]^\top$，相对质心 $\mathbf{c} = [x, y, z_c]^\top$ 的力臂向量为 $\mathbf{r} = \mathbf{p} - \mathbf{c} = [p_x - x,\; p_y - y,\; -z_c]^\top$。

绕质心的角动量定理给出 $\dot{\mathbf{L}} = \mathbf{r} \times \mathbf{F}$。取**俯仰轴（$+y$ 轴，指向左侧）分量**：按右手法则，四指从 $+z$ 弯向 $+x$，因此 $\dot{L}_y > 0$ **表示上身向前俯仰加速（点头前倾方向）**。展开叉乘得：

$$
\dot{L}_y = r_z F_x - r_x F_z = -z_c F_x + (x - p_x) F_z
$$

代入平动方程 $F_x = m\ddot{x}$ 与常高假设 $F_z = mg$，整理即得**质心角动量扩展动力学与质心力矩枢轴点（Centroidal Moment Pivot, CMP）方程**：

$$
\begin{equation}\label{eq:cmp-angular-momentum}
\ddot{x} = \omega_0^2 \bigl(x - p_{\text{cmp},x}\bigr), \qquad
p_{\text{cmp},x} = p_x + \frac{\dot{L}_y}{m g}
\end{equation}
$$

- **符号物理核验**：假设静止直立时 $x = p_x = 0$，机器人主动快速前俯躯干（$\dot{L}_y > 0$）。按式 $\eqref{eq:cmp-angular-momentum}$，$p_{\text{cmp},x} = +\dot{L}_y / (mg) > 0$（虚拟支点前移到鞋尖前方），从而产生向后的质心加速度 $\ddot{x} = -\omega_0^2 p_{\text{cmp},x} < 0$。这与日常经验完全吻合：身体即将向前栽倒时猛然前折腰或前挥臂，会借助反作用力把质心往后“拽”回来。
- **冠状面对应形式**：按同样的叉乘 $\dot{L}_x = r_y F_z - r_z F_y = (p_y - y)mg + z_c m\ddot{y}$，可得冠状面 CMP 满足 $p_{\text{cmp},y} = p_y - \frac{\dot{L}_x}{mg}$（注意符号与矢状面相反，根源在于右手法则下 $+x$ 轴正旋转使机身向 $-y$ 右侧倾倒）。
- **CoP 与 CMP 的本质区别**：CoP $p_x$ 必须严格留在实体足底支撑多边形 $\mathcal{S}$ 内；而 CMP $p_{\text{cmp},x}$ 是地面与“穿过质心的总地面反力作用线”的交点，只要存在 $\dot{L}_y \ne 0$，CMP 就可以**短时越出脚掌边界**，显著扩大不迈步即可挽回的捕获点容错区。同理，偏航方向的角动量变化 $\dot{L}_z$ 会转化为脚底扭转反作用力矩——若上肢快速挥动叠加支撑脚摩擦不足，会引发原地偏航打滑与航向漂移（详见 [人形全身运动跟踪：上下肢动态耦合](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling)）。

### 2.2 有限足底尺寸与两轮足非完整约束

将式 $\eqref{eq:cmp-angular-momentum}$ 落到真实机器人本体时，有两个极易被理论模型忽视的硬约束：

1. **有限足底尺寸直接锁死 CoP 裕度**：
   小型双足脚掌极短，CoM 随机化或装配偏差很容易突破静态支撑区间。以仓库内 MicroDuck 为例，`codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` 的审计注释明确指出：**其脚跟仅位于踝轴后方 `20 mm` 处**；此前把躯干质心随机化推到 `±30 mm` 时，随机化后的质心会完全落到支撑多边形之外，导致后向平衡无法学会并迫使策略收敛成高度紧张的快步态，最终将其收敛上限回调至 `±15 mm`。
2. **两轮足的非完整侧向约束（各向异性抗扰）**：
   如 [Flamingo 第 5 章](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) 所析，两轮足机器人底部只有一条双轮支撑线，两个水平方向表现出极端的物理不对称：
   - **矢状面（$x$ 轴）**：车轮可沿冲击方向主动滚动“追赶质心”，等价于动态移动 $p_x$ 来消化大冲量，因此 Flamingo 压测将前后扫描范围设为 $\Delta v_x \in [0.4, 1.4]\text{ m/s}$；
   - **冠状面（$y$ 轴）**：受车轮**非完整侧向无滑移约束**限制，车轮不能横向滚动，横向冲量绕接地点直接转化为剧烈横滚角动量（Roll）。机器人只能依赖受压侧缩腿、另一侧伸腿、`hip_joint` 侧摆与急转向将侧倾转变为前向倾角卸力，故横向压测范围明显更严苛（$\Delta v_y \in [0.3, 1.0]\text{ m/s}$）。
3. **静摩擦锥耦合**：无论踝策略移动 $p_x$ 还是轮子急加速，$F_t = \sqrt{F_x^2 + F_y^2} \le \mu F_n$ 都构成硬边界。当 $\mu$ 下降时，过大的瞬间力矩指令只会触发原地打滑空转并丧失恢复力，反而加剧倾覆。

---

## 3. 强化学习抗推训练配方与典型失效模式 \{#rl-push-recovery}

现代双足与轮腿策略通常不显式求解 LIPM / CMP，而是在 GPU 并行仿真中通过**速度冲量推撞 + 姿态/角动量正则 + 域随机化 + 约束/课程**自发涌现出“踝—髋—迈步”三级联动恢复行为。

### 3.1 MicroDuck RL：修正引用偏差并核对真实源码配置

:::note[引用勘误说明]
本页早期版本曾将 `±0.3 m/s` 的推撞范围归因于 [MicroDuck 实验记录与创意动作](/docs/practices/humanoid/microduck-rl/experiment-notes)。核查后确认 `experiment-notes.md` 仅记载固定条件离屏回放验收（如 `RollerStandUp`、`Velocity-Swizzle`、`BallKick-Flat` 与历史回放清单），**并未记录训练推撞参数**。下方全部数值均直接核对自 `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/` 目录下的真实环境配置文件。
:::

| 配置文件 | 任务定位 | `push_robot` 速度冲量区间 | 触发间隔 / 课程策略 |
| :--- | :--- | :---: | :--- |
| `microduck_velocity_env_cfg.py` | 平地 / 粗糙地行走 | `(-0.3, 0.3) m/s` | 每 `3.0–6.0 s` 触发（2026-07 审计由 `±0.5` 下调，因大于最大步行速度 `0.4 m/s` 的附加猛推会训出过度紧张的“惊弓之鸟”步态） |
| `microduck_velocity_rollers_env_cfg.py` | 轮滑速度跟踪 | `(-0.2, 0.2) m/s` | 每 `3.0–6.0 s` 触发（轮滑附着力更低，采用比步行更温和的推力） |
| `microduck_ground_pick_env_cfg.py` | 准静态俯身拾取 | `(-0.15, 0.15) m/s` | 训练间隔 `3.0–6.0 s`，`play` 放宽至 `2.0–4.0 s`（注释明确 `±0.3 m/s` 会将其在直立时也推倒） |
| `microduck_standup_env_cfg.py` | 坐姿 / 趴地自主起身 | 终值 `(-0.3, 0.3) m/s` | `push_curriculum`：`0 → ±0.08 (iter 500) → ±0.3 (iter 1000)`，保护早期翻身探索 |
| `microduck_ball_kick_env_cfg.py` | 单脚踢球并收势 | 终值 `(-0.3, 0.3) m/s` | `push_curriculum`：`0 → ±0.08 (iter 500) → ±0.3 (iter 1000)`，防止单腿摆动期被过早打断 |
| `microduck_sitstand_env_cfg.py` | 坐 ↔ 站双向切换 | 终值 `(-0.3, 0.3) m/s` | 显著延迟课程：`0 → ±0.05 (1000) → ±0.10 (1500) → ±0.20 (2000) → ±0.30 (2500)`，避免下降阶段被推翻导致“放弃坐下” |
| `microduck_roller_standup_env_cfg.py` | 轮滑状态起身 | 终值 `(-0.2, 0.2) m/s` | `push_curriculum`：`0 → ±0.08 (500) → ±0.2 (1000)` |
| `microduck_spin_env_cfg.py` / `microduck_roller_crouch_env_cfg.py` | 原地旋转 / 轮滑蹲伏 | `(-0.2, 0.2) m/s` | 恒定温和扰动 |
| `microduck_roulade_env_cfg.py` | 前滚翻基础技能 | 已移除（`del push_robot`） | 纯翻滚阶段关闭外力推撞 |

除推撞外，`microduck_velocity_env_cfg.py` 的抗扰配套配方同样极具参考价值：
- **姿态与角动量正则**：`upright`（权重 `2.0`、`std = √0.05`，修正此前 `1.0 / std²=0.1` 下 `4°` 前倾几乎免费且约 `2/3` 加速推倒为前向摔倒的问题）、`body_ang_vel`（`-0.05`）、`angular_momentum`（`-0.02`）、`action_rate_l2`（课程由 `-0.1` 渐进收紧至 `-1.0`）。
- **观测延迟与物理 DR**：`trunk_base` CoM 课程上限 `±15 mm`，头部 CoM 上限 `±10 mm`，足底摩擦 `(0.7, 1.3)`，IMU 随机轴安装偏差 `±6°`，编码器偏置 `±0.015 rad`，IMU 观测滞后 `0–1` 控制步、`joint_vel` 滞后 `1` 控制步，质量与惯量联合按 `[0.95, 1.05]` 通过 `dr.pseudo_inertia` 随机化。

### 3.2 Flamingo 两轮足：CaT 约束与各向异性压测机制

在 [Flamingo 第 3 章：约束式强化学习（CaT）](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) 中，轮足策略引入 ICRA 2024 的 **CaT（Constraints as Terminations，[arXiv:2403.18765](https://arxiv.org/abs/2403.18765)）**：不靠手工堆砌负惩罚权重，而是将越界量 $c_i \ge 0$ 经批次最大滑动平均（$\tau = 0.95$）归一化后映射为软虚拟终止概率 $\delta_t = \max_i p_i \in [0, 1]$，在不重置仿真的前提下将 GAE 有效折现率动态压缩为 $(1 - \delta_t)\gamma$（仅 `base_contact` 等硬约束取 $\delta_t = 1.0$ 物理重置）。典型软约束包括力矩饱和（`joint_effort`, `p_max = 0.05`）、关节超速（`vel_limits`, `p_max = 0.10`）、双腿对称对齐（`joint_align_*`, `p_max = 0.25`）与零速驻留（`stand_still`, `p_max = 0.25`）。

在 [Flamingo 第 5 章：鲁棒性与抗扰动评测](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) 的 `sim2sim_onnx/manager/` 模块中，四维压测源码包含三项关键物理细节：
- `PushManager.apply_push`：在 $t_{\text{push}} \in [5.0, 15.0]\text{ s}$ 注入瞬时速度脉冲，拆开测试**矢状面 $\Delta v_x \in [0.4, 1.4]\text{ m/s}$** 与**冠状面 $\Delta v_y \in [0.3, 1.0]\text{ m/s}$**；
- `InertiaManager.balance_inertia`：对随机化后的三轴主转动惯量执行排序钳位，强制满足刚体物理**三角不等式 $I_1 + I_2 \ge I_3$**，避免 MuJoCo 编译阶段抛出 `Error: inertia must satisfy A + B >= C`；
- `NoiseManager`：叠加关节角 $U(-0.04, 0.04)\text{ rad}$、关节角速度 $U(-1.5, 1.5)\text{ rad/s}$、陀螺仪 $U(-0.2, 0.2)\text{ rad/s}$ 及初始关节偏置 $U(-0.2, 0.2)\text{ rad}$。

> [!WARNING] 区分参考趋势与仓内实测结果
> [Flamingo 第 5 章 §5.4](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#benchmark-analysis) 列出的 **PPO vs CaT** 对比区间（如存活率与 $\text{TSR}$ 数值）属于**供读者核对复现实验的代表性趋势参考**，并非本仓库在本地 GPU / MuJoCo 上重新执行产生的实测基准，引用时切勿将其混作已复现的定量实验结论。

### 3.3 Unitree G1：已验证推撞边界与 RSI 假恢复陷阱

仓库内已记录的 Unitree G1 实测/仿真结果涵盖两组明确边界：

- **浏览器 WASM / MuJoCo 侧推测试（12-DoF G1 / 10-DoF H1 / 12-DoF H1-2）**：根据 [Sim2Sim 与浏览器 LSTM 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) 与 `simulation/models.json`，三款宇树人形策略均配置 `pushSpeed = 0.55 m/s` 瞬时侧向速度冲量；G1 在该侧推下保持连续直立恢复，最低骨盆高度 `minZ > 0.65 m`、最低直立度 `minUp > 0.90`。
- **29-DoF AMP 策略力脉冲边界（`Unitree-G1-AMP-Flat`）**：据 [AMP 动作模仿、起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) 记录，模型在 **300 N 侧向推力** 下下蹲至 `0.65 m` 后可**连续无重置恢复到 `0.77 m`**；但在 **560 N 硬推倒地**（`root_z = 0.07 m`）后 12 秒内仅能抬至约 `0.20 m`，无法自主爬起。

:::danger[评测避坑铁律：严防“RSI 延迟重置假恢复”！]
在带参考状态初始化（RSI）的动作模仿配置中，若评测模式仍保留 `delay_reset_env_ratio = 1.0` 与 `max_delay_steps = 250`（约 `5 s`），倒地机器人会在 5 秒后被**强制重置并瞬移**到动捕起身片段的随机一帧，视觉回放里极易伪装成“抗推倒地后自己站起来了”。**验收起身与极限抗推时必须关闭延迟重置（例如令 `max_delay_steps = 1e7`），并同步核验 `root_z(t)` 连续曲线与 `done/reset` 计数为零。**
:::

### 3.4 典型失效模式速查

| 失效现象 | 典型根因 | 工程修复抓手 |
| :--- | :--- | :--- |
| **步态永久紧张、大步碎跳（惊弓之鸟）** | 训练推撞幅度远超最大步行速度，或 CoM 随机化超出足底支撑多边形 | 将推力回落至与最大巡航速匹配（如 MicroDuck `±0.5 → ±0.3 m/s`），把 CoM 偏移锁在支撑边界内（`±15 mm`） |
| **过渡任务退化为“站在原地不动”** | 起身/坐下/踢球技能尚未探索成型就开启高强度推力 | 引入 `push_curriculum`，待核心技能成形后再分段升温（参考 `microduck_sitstand_env_cfg.py`） |
| **恢复瞬间电机过流保护 / 高频抽动** | 力矩长期打满饱和线，或缺少平滑惩罚与传感器噪声训练 | 监控 $\text{TSR}\%$，引入 CaT 软约束或 `action_rate_l2` 渐进收紧，并注入编码器/陀螺仪噪声 |
| **湿滑地面一推就劈叉或打滑摔倒** | 训练摩擦过窄（策略依赖无限抓地力硬扛）或轮足急加油门 | 做摩擦随机化与低 $\mu$ 阶梯压测，抑制急加速瞬时力矩峰值 |
| **MuJoCo 随机化模型编译报错** | 对刚体三轴主转动惯量独立加噪破坏三角不等式 | 按 `InertiaManager.balance_inertia` 排序钳位保证 $I_1 + I_2 \ge I_3$ |
| **评测曲线出现单步跳变“假站起”** | 残留延迟重置触发 RSI 瞬移 | 关闭延迟重置并联合记录 `root_z(t)` 与 `done/reset` 标志 |

---

## 4. 定量抗扰动压测协议 \{#benchmarking}

评估平衡策略不能只挑最顺滑的一条录屏。建议固定随机种子、运行 $N = 50$ 回合 × $T = 20\text{ s}$（$50\text{ Hz}$ 共 1000 策略步），且**务必拆开矢状面（$\pm x$）与冠状面（$\pm y$）独立扫描**，统一输出下表 6 项核心指标（脚本模板见 [Flamingo 第 5 章 §5.3](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#batch-script)）：

| 压测维度 | 测试方式（固定种子） | 核心量化指标与判定口径 |
| :--- | :--- | :--- |
| **存活率与失稳边界** | 矢状面（前/后 $\pm x$）与冠状面（左/右 $\pm y$）分别分级递增冲量（如 MicroDuck `0.05 → 0.4 m/s`，Flamingo `Δv_x: 0.4 → 1.4`、`Δv_y: 0.3 → 1.0 m/s`） | **存活率（`SR%`）**：跑满 `20 s` 且无非法连杆触地比例；以及各方向临界生存冲量 |
| **恢复耗时（$t_{\text{rec}}$）** | 记录施加冲量时刻至机体重新稳态的持续时间 | 回到 $\lvert \text{roll} \rvert, \lvert \text{pitch} \rvert < 5^\circ$ 且速度误差 `< 0.15 m/s` 所需秒数（对照 Flamingo 第 5 章口径） |
| **峰值倾角与最低高度** | 采样推撞后 `2 s` 窗口内的 `roll`、`pitch` 与根部高度 `z` 轨迹 | 最大倾角峰值、最低机身高度 `min z`、是否发生自碰撞 |
| **力矩饱和率（`TSR%`）** | 统计恢复期间计算力矩逼近上限比例 | 满足 $\lvert \tau_{\text{computed}} \rvert \ge 0.98\,\tau_{\max}$ 的关节控制步占比（评估真机过流发热裕度） |
| **零速扰动后漂移** | 指令保持 `[0, 0, 0]` 静止站立，注入单次脉冲 | 跨步恢复后能否重新静止、稳态水平漂移距离与残余速度 |
| **摩擦与惯量退化扫描** | 梯度降低地面摩擦（如 $\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$）并叠加偏心负载 / 传感器噪声 | 临界打滑摩擦系数 $\mu_{\text{crit}}$ 与各向异性敏感度 |

> **验证边界说明**：上表定义的是可复现的工程压测协议，本章节未在当前无 GPU 环境重跑 Flamingo 或 MicroDuck 的完整 50 回合统计；仓库内已落盘并可即时自动化复核的跨引擎检验命令为 `npm run check:simulation`。

---

## 5. 动手实验与跨本体延伸 \{#hands-on}

- **纯 CPU 零依赖 LIPM + Capture Point 仿真沙盒**：前往 [LIPM + Capture Point 抗推平衡仿真沙盒](/docs/practices/humanoid/balance-control/lipm-sandbox)，直接运行 `codes/practices/humanoid/lipm-capture-point-sandbox/` 下的确定性单测与 CLI，对比 `g1_scale` / `microduck_scale` 的踝、有界角动量 CMP、多步捕获临界边界与 `80 ms` 观测延迟敏感度。
- **零配置浏览器实时推撞实验**：打开 [在线仿真实验室](/simulation)，左侧选择以下任意双足/人形模型并点击 **外力推撞**（或聚焦画布后按快捷键 **`P`**）施加四向循环水平速度冲量（数值核对自 `simulation/models.json` 与 `src/components/SimulationLab/index.tsx`）：
  - **Unitree G1**（12-DoF LSTM，`pushSpeed = 0.55 m/s`）
  - **Unitree H1**（10-DoF LSTM，`pushSpeed = 0.55 m/s`）
  - **Unitree H1-2**（12-DoF LSTM，双轴踝，`pushSpeed = 0.55 m/s`）
  - **MicroDuck**（14-DoF PPO，XL330 BAM M6 电机模型 + `20 ms` 延迟，`pushSpeed = 0.25 m/s`）
  - 也可切换至四足模型 **Unitree Go2**（`0.75 m/s`）、**Pupper v3**（`0.35 m/s`）或 **Petoi Quaddle**（`0.18 m/s`）直观对比窄支撑双足与宽支撑四足的恢复差异。
- **Unitree G1 完整专题**：[Unitree G1 人形运控总览](/docs/practices/humanoid/unitree-g1/) · [1. 奖励函数与训练动力学](/docs/practices/humanoid/unitree-g1/reward-and-training) · [2. Sim2Sim 与浏览器 LSTM 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [3. AMP / 起身与 GR00T 全身控制](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **两轮足 Flamingo 6 章课程**：[0. 课程总览](/docs/practices/humanoid/flamingo-isaaclab/intro) · [3. 约束式强化学习（CaT）](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) · [5. 鲁棒性与抗扰动评测](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval)
- **MicroDuck 双足系列**：[MicroDuck RL 基础教程](/docs/practices/humanoid/microduck-rl/) · [12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum) · [实验记录与创意动作](/docs/practices/humanoid/microduck-rl/experiment-notes)
- **相邻专题与理论底座**：[人形全身运动跟踪](/docs/practices/humanoid/motion-tracking/placeholder) · [新一代人形全身通用控制与物理对齐前沿（HOVER / ExBody2 / ASAP / GEAR-SONIC）](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [控制器：PID → LQR → MPC](/docs/foundations/controllers/intro) · [PPO 强化学习控制](/docs/foundations/rl-for-robotics/ppo)
