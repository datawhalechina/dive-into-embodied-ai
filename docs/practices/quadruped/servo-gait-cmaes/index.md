---
title: "CPU 步态搜索与执行器扰动压测"
description: "无需 GPU：在 MuJoCo 3.x 与 CS123 Pupper v3 上用 31 维正弦波 + 纯 NumPy CMA-ES 搜索四足步态，并用扭矩-转速衰减、控制延迟、齿轮背隙、电池压降与 RMS 热负载做 100 组扰动压测与失败样本分析。"
sidebar_position: 2
displayed_sidebar: practicesQuadrupedSidebar
---

# CPU 步态搜索与执行器扰动压测

在 [CS123 第 5 章（步态控制）](/docs/practices/quadruped/cs123/gait-control) 中，我们通过手工设定周期、占空比和相位生成开环步态；而在 [第 6 章（策略训练）](/docs/practices/quadruped/cs123/rl-gait) 中，又直接跨入了基于强化学习的 PPO 闭环策略。这两章之间其实存在一条非常适合**纯 CPU 入门**的中间路线：**把每个关节的目标角写成几项正弦波（傅里叶 CPG），直接用黑盒演化策略 CMA-ES 在 MuJoCo 里搜出能走的步态参数**。

更重要的是，[Petoi Quaddle 附录 C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#model-approximations) 与 [CS123 第 6 章](/docs/practices/quadruped/cs123/rl-gait) 都曾指出：基础仿真往往采用理想位置伺服，尚未引入真实的**扭矩-转速衰减、控制延迟、齿轮背隙/死区、电池电压跌落与连续热负载限制**。本练习用仓库自有的 **Pupper v3 模型与 MuJoCo 3.x 环境**搭建了一套全白盒、可逐项开关的扰动压测实验，带你亲眼看到：**一个在理想仿真里 8 秒狂奔 8.73 米的步态，加上真实舵机非理想特性后会如何瞬间崩盘**，以及把扰动和热约束写进搜索目标后，如何在纯 CPU 上找到一个 `100/100` 通过综合扰动的鲁棒步态。

:::note 范围与局限说明
本页所有结果均来自 MuJoCo 3.7.0 纯仿真实验，**尚未在实体四足硬件上完成闭环验证**；执行器衰减、延迟、背隙、电池内阻与热负载红线均为基于常见舵机数据手册与公开测量的工程近似，适合做算法上线前的仿真压力测试，不能替代真机标定与上机保护流程（真机上线请参见 [Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)）。
:::

## 1. 为什么在手写步态和 PPO 之间补这个练习？ \{#motivation}

| 路线 | 典型代表 | 优化维度 | 是否需要 GPU | 反馈闭环 | 主要长处与局限 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **手工参数 + IK** | [CS123 第 5 章](/docs/practices/quadruped/cs123/gait-control) | 5–10 个物理量 | 否 | 仅关节 PD | 直观易懂，但拆掉机身焊接后靠手工很难配平浮动基座动力学 |
| **参数化正弦波 + CMA-ES（本练习）** | [`servo-gait-cmaes`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/servo-gait-cmaes) | 31 维 | **否（纯 CPU 1–2 分钟）** | 仅关节 PD（可选加 IMU） | 零 GPU、代码百余行、极易把各种执行器故障直接放进搜索和消融；缺点是固定节奏，无多方向速度跟踪 |
| **深度强化学习（PPO）** | [CS123 第 6 章](/docs/practices/quadruped/cs123/rl-gait) / [Go2 MJX](/docs/practices/amd/unitree-rl-mjx) | 数万神经网络权重 | 推荐 GPU（CPU 偏慢） | 全状态闭环 | 能响应 `(vx, vy, wz)` 连续指令并主动救姿，但调参和环境搭建成本更高 |

完整代码位于仓库 [`codes/practices/quadruped/servo-gait-cmaes/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/servo-gait-cmaes)，直接复用 CS123 公共模型 `assets/mjcfs/pupper_v3.xml`（总重 `3.17 kg`，12 个转动关节，标称峰值力矩 `3.0 N·m`）和已有 MuJoCo 3.x 虚拟环境，无需安装额外黑盒优化库。

## 2. 用 31 个正弦参数描述四足小跑步态 \{#fourier-cpg}

在 `pupper_v3.xml` 中，四条腿的 12 个关节按 `FR / FL / RR / RL` 排列，且左右腿的 3 个关节轴在镜像坐标系下呈严格反号关系（对前迈、外展与屈膝动作，左腿相对右腿乘以系数 $s_l = -1$）。我们在默认站姿 $q_{\text{default}}$ 周围，用**偏置 + 基频 + 二次谐波**的傅里叶级数生成每条腿 3 个关节的目标角：

$$
q_{\text{des}, (l,j)}(t) = q_{\text{default}, (l,j)} + s_l \cdot \mathrm{ramp}(t) \cdot \Big(c_{0} + a_1 \sin\phi_l + b_1 \cos\phi_l + a_2 \sin(2\phi_l) + b_2 \cos(2\phi_l)\Big)
$$

其中：

- $\phi_l(t) = 2\pi f t + \varphi_l$，对角小跑相位设为 $\varphi_{\text{FR}} = \varphi_{\text{RL}} = 0$、$\varphi_{\text{FL}} = \varphi_{\text{RR}} = \pi$；
- 前腿对（`FR/FL`）共享 15 个系数（3 关节 × 5 项），后腿对（`RR/RL`）共享 15 个系数，加上 1 个全局步频 $f \in [0.9, 3.0]\text{ Hz}$，总搜索维度只有 **31 维**；
- $\mathrm{ramp}(t) = \min(1, t / 0.35)$ 保证机器人从站姿平滑过渡进周期步态，避免起步瞬间拉爆电流。

因为只有 31 个连续实数，一份 ~110 行纯 NumPy 实现的 **CMA-ES**（`cmaes.py`）配合多核 CPU 并行，几秒到两分钟就能跑完数千至上万次完整 MuJoCo 仿真，不需要求梯度，也不需要 GPU。

## 3. 白盒执行器非理想建模与热/供电约束 \{#servo-physics}

在 `servo_model.py` 中，我们将 `pupper_v3.xml` 的 12 个执行器切换为**显式力矩输入**，在 `250 Hz` 物理步（`dt = 0.004 s`）和 `50 Hz` 控制周期（`0.02 s`）内逐项显式模拟五类真实硬件缺陷，方便单因素消融：

| 非理想项 | 物理模型与实现方式 | 默认压测范围 / 阈值 |
| :--- | :--- | :--- |
| **① 扭矩-转速衰减** | 直流舵机反电动势线性包络：电动象限（$\tau \cdot \dot{q} > 0$）内可用力矩受限于 $\tau_{\max}(v)\cdot\max\!\big(0, 1 - \lvert\dot{q}\rvert/\omega_{\max}(v)\big)$，制动象限保留满堵转力矩 | $\tau_{\text{stall}} = 3.0\text{ N}\cdot\text{m}$，$\omega_{\text{nl}} = 7.0\text{ rad/s}$ |
| **② 控制与总线延迟** | 50 Hz 离散 FIFO 环形队列，将控制器输出延迟 $d$ 帧后送入关节 PD | `0 / 20 / 40 ms`（`0 / 1 / 2` 步） |
| **③ 齿轮背隙与死区** | 维护折算到输出轴的电机侧角状态 $q_{\text{motor}}$：在 $\pm\delta_{\text{play}}/2$ 间隙内自由空转不传力矩，啮合后才传力；同时对 $\lvert\Delta q\rvert \le \delta_{\text{db}}$ 施加电死区 | `2°–4°` 机械背隙 + `0.6°–1.0°` 电死区 |
| **④ 电池压降与掉电** | 12 路总电流 $I_{\text{tot}} = \sum_i \big(I_{\text{idle}} + (I_{\text{stall}}-I_{\text{idle}})\frac{\lvert\tau_i\rvert}{\tau_{\text{stall}}}\big)$ 拉低母线电压 $V_{\text{load}} = V_{\text{oc}} - I_{\text{tot}} R_{\text{int}}$，同时按比例削弱 $\tau_{\max}$ 与 $\omega_{\max}$；超限流或低于 $V_{\text{brownout}}$ 触发 `0.25 s` 掉电复位 | 对比三组供电：`2S LiPo + 15A BEC`、`6.6V / 0.22Ω 高内阻旧电池`、`5A 过小 BEC` |
| **⑤ 热负载（RMS 指标）** | 铜损发热正比于 $I^2 \propto \tau^2$，按单关节统计整个回合的均方根负载 $\mathrm{RMS}(\tau_i / \tau_{\text{stall}})$ | `> 36%` 连续温升预警，`> 50%` 过热判负 |

除了执行器缺陷，100 组综合扰动还同步引入地面摩擦随机化（$\mu \in [0.45, 1.20]$）、整机质量偏差（$\pm 15\%$）、舵机热衰退/个体差异（$70\%\text{–}100\%$ 扭矩）、刚度偏差、初始关节角误差（$\pm 0.03\text{ rad}$）以及随机时刻与方向的 `0.25 m/s` 水平推撞（持续 `0.10 s`）。

![电池压降曲线、DC 舵机扭矩-转速包络与热负载安全区](./figs/actuator-physics-traces.webp)

右图直接揭示了为什么“理想世界里跑得飞快”的步态在真实舵机上会失灵：**纯理想 CMA-ES 搜出的高速步态，其最热关节 RMS 转速高达 `6.2 rad/s`、RMS 力矩达 `44.2%`，直接落在了 `7.4 V` 直流电机扭矩-转速包络之外**，一旦开启真实反电动势衰减就会立刻丢速并失稳；而扰动感知 CMA-ES 步态主动把工作点压回到 `3.8 rad/s`、`23.5%` RMS，即使电池压降到 `6.0 V` 仍稳稳留在包络和热安全区内部。

## 4. 纯 CPU 复现步骤：理想高速 vs 扰动鲁棒搜索 \{#cpu-search}

直接复用仓库里 CS123 的 MuJoCo 3.x 环境（在任意装有 `mujoco numpy matplotlib pillow pytest` 的 Python 3.11+ 环境下同样可直接运行）：

```bash
cd codes/practices/quadruped/servo-gait-cmaes
PY=../cs123/.venv/bin/python

# 1. 运行 5 项单元测试，验证 CMA-ES、扭矩-转速包络、背隙与掉电逻辑（< 1 s）
"$PY" -m pytest -q tests/test_servo_gait.py

# 2. 纯理想环境 CMA-ES 搜索（12 核 CPU 约 7.3 s，1,080 次 rollout）
"$PY" search_gait.py --mode ideal --seed 0 --out reports/ideal_gait.json

# 3. 扰动感知三阶段 CMA-ES 搜索（12 核 CPU 约 129.8 s，10,360 次 rollout）
"$PY" search_gait.py --mode robust --seed 0 --out reports/robust_gait.json

# 4. 统一跑 3 组控制器 × 13 项单因素消融 × 300 组蒙特卡洛扰动压测（约 20 s）
"$PY" stress_test.py --ideal reports/ideal_gait.json --robust reports/robust_gait.json \
    --worlds 100 --out reports/stress_test_results.json

# 5. 重新渲染本页全部 4 张 WebP 图像
"$PY" render_figures.py
```

`--mode robust` 采用三阶段渐进课程（扰动强度 `0.45 → 0.80 → 1.00`，每候选评估 `3 → 5 → 6` 组不同扰动世界），并在目标函数中对平均分与最差世界分加权（`0.55 × mean + 0.45 × min`），同时叠加超过 `28% / 36%` RMS 负载的温升惩罚与掉电惩罚。

![纯 CPU CMA-ES 收敛曲线与三种供电下的 100 世界通过率](./figs/monte-carlo-and-search.webp)

把 `ideal_cmaes` 和 `robust_cmaes` 放进同一组真实扰动（`40 ms` 延迟、`2°` 背隙、`82%` 扭矩、`μ = 0.65`、`2S LiPo + 15A BEC`、`0.25 m/s` 侧向推撞）中并排渲染，反差一目了然：

![Pupper v3 三组回放对比：纯理想高速步态在理想中狂奔、在扰动中第 1.52 秒栽倒，鲁棒步态同扰动下稳定前进](./figs/gait-rollout-comparison.webp)

## 5. 单因素消融、100 组压测与失败样本拆解 \{#stress-test}

为了把问题拆透，我们将三个控制器放入完全一致的 `8 s` 测试基准（全部实测数据归档于 `reports/stress_test_results.json`，MuJoCo 3.7.0，`seed=2026`）：

1. **`cs123_trot`**：直接复现 [CS123 第 5 章](/docs/practices/quadruped/cs123/gait-control) 的手写开环 Trot + 数值 IK，但**拆掉机身 `base weld`** 放回浮动基座地面；
2. **`ideal_cmaes`**：纯理想环境搜索 7.3 s 得到的 `2.10 Hz` 高速步态；
3. **`robust_cmaes`**：三阶段扰动感知搜索 129.8 s 得到的 `1.52 Hz` 鲁棒步态。

### 5.1 13 项单因素扰动消融对照 \{#single-factor-ablation}

![13 项单因素执行器与环境扰动消融对照图](./figs/single-factor-ablation.webp)

| 单因素工况（8 s 回合） | `cs123_trot`（手写拆焊接） | `ideal_cmaes`（纯理想 2.10 Hz） | `robust_cmaes`（鲁棒 1.52 Hz） |
| :--- | :--- | :--- | :--- |
| 理想仿真（无衰减/延迟/背隙/压降） | `-0.10 m`（稳，RMS 27.8%） | **`+8.73 m`**（稳，RMS **44.2%**，峰值 `18.3 A`） | `+4.68 m`（稳，RMS 30.4%，峰值 `11.4 A`） |
| 仅加扭矩-转速衰减（$\omega_{\text{nl}} = 7\text{ rad/s}$） | `-0.10 m`（稳） | `+5.58 m`（**掉速 36%**） | `+4.45 m`（稳，RMS 26.3%） |
| 仅加 `20 ms` 控制延迟 | `-0.10 m`（稳） | `+5.57 m`（稳） | `+4.44 m`（稳） |
| 仅加 `40 ms` 控制延迟 | `-0.10 m`（稳） | **`+2.39 m`（3.90 s 摔倒）** | **`+4.43 m`（稳）** |
| 仅加 `2°` 齿轮背隙 + `0.6°` 死区 | `-0.21 m`（稳） | **`+0.69 m`（1.28 s 摔倒）** | **`+4.83 m`（稳）** |
| 仅加 `4°` 齿轮背隙 + `1.0°` 死区 | `-0.36 m`（稳） | `+5.80 m`（未摔，相位偶合） | **`+4.78 m`（稳）** |
| 仅降 `70%` 扭矩（温升衰减） | `-0.10 m`（稳） | **`+0.38 m`（1.20 s 摔倒）** | **`+4.28 m`（稳，RMS 24.9%）** |
| 仅降 `50%` 扭矩（虚标/劣质舵机） | `-0.10 m`（稳） | **`+0.29 m`（1.00 s 摔倒）** | `+3.86 m`（未摔，**占自身力矩 49.4%**） |
| 低摩擦地面（$\mu = 0.45$） | `-0.08 m`（稳） | `+5.11 m`（稳） | `+4.22 m`（稳） |
| `0.25 m/s` 侧向推撞（$t = 4\text{ s}$） | `-0.13 m`（稳） | `+5.52 m`（侧偏 `0.67 m`） | `+4.45 m`（侧偏仅 `0.09 m`） |
| 正常供电（`2S LiPo + 15A BEC`） | `-0.10 m`（最低 `7.06 V`） | **`+0.55 m`（峰值 `23.2 A` 过流掉电，1.28 s 摔倒）** | **`+4.40 m`（最低 `7.00 V`，0 掉电）** |
| 高内阻旧电池（`6.6 V, 0.22 Ω`） | `-0.09 m`（最低 `4.80 V`） | **`+0.22 m`（跌破 `4.49 V` 掉电，0.68 s 摔倒）** | `+3.68 m`（最低 `4.68 V`，逼近掉电线） |
| 过小 BEC（`5A` 限流保护） | **`-0.02 m`（0.38 s 掉电摔倒）** | **`-0.01 m`（0.28 s 掉电摔倒）** | **`-0.01 m`（0.26 s 掉电摔倒）** |

### 5.2 三种供电 × 100 组综合扰动蒙特卡洛压测 \{#monte-carlo}

通过标准：回合内不摔倒，且前向位移 $\ge \max(0.30 \times d_{\text{ideal}}, 0.30\text{ m})$；通过率 $\ge 90\%$、无掉电且热负载 $\le 36\%$ 判为 `WALKS`，低于 `50%` 或过热判为 `DOES NOT WALK`。

| 控制器 | 供电预设 | 通过率 | 摔倒数 | 中位位移 | 均值最大 RMS | 中位最低电压 | 掉电世界数 | 判定 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `cs123_trot` | `2S LiPo + 15A BEC` | `0/100` | `0` | `-0.27 m` | `28.0%` | `7.05 V` | `0` | `DOES NOT WALK` |
| `ideal_cmaes` | `2S LiPo + 15A BEC` | **`6/100`** | **`77`** | `+0.59 m` | `36.1%` | `6.94 V` | `11` | `DOES NOT WALK` |
| `ideal_cmaes` | `6.6V / 0.22Ω 旧电池` | `0/100` | `79` | `+0.30 m` | `28.6%` | `4.53 V` | `60` | `DOES NOT WALK` |
| **`robust_cmaes`** | **`2S LiPo + 15A BEC`** | **`100/100`** | **`0`** | **`+4.62 m`** | **`23.5%`** | **`7.02 V`** | **`0`** | **`WALKS`** |
| `robust_cmaes` | `6.6V / 0.22Ω 旧电池` | `79/100` | `21` | `+3.46 m` | `24.7%` | `4.72 V` | `21` | `WALKS, WITH PROBLEMS` |
| `robust_cmaes` | `过小 5A BEC` | **`0/100`** | **`100`** | `-0.01 m` | `10.0%` | `6.74 V` | `100` | `DOES NOT WALK` |

### 5.3 四类典型失败样本拆解 \{#failure-cases}

保留失败样本是本练习最核心的教学价值。上面数据里出现了 4 种在真实机器人工程中反复上演的典型失败：

1. **失败样本 ①：固定基座能跑 ≠ 浮动基座能走（`cs123_trot`：`0/100`）**
   第 5 章为了直观核对相位和足端轨迹，给机身加了 `base weld`；一旦拆掉焊接放回地面，未针对整机质心偏移和落地反弹调优的对称开环 Trot 虽然不摔，但净位移为 `-0.10 m`（扰动中位 `-0.27 m`），几乎原地打滑。这说明**运动学轨迹正确只是起点，真正往前走必须把浮动基座动力学拉进优化闭环**。
2. **失败样本 ②：理想仿真“刷分冠军”遇现实秒崩（`ideal_cmaes`：`8.73 m → 6/100`）**
   只追求理想速度的 CMA-ES 疯狂榨干无衰减、零延迟、无限电源的仿真漏洞，找到一个 `2.10 Hz`、RMS 转速 `6.2 rad/s`、峰值电流 `18.3–23.2 A` 的激进冲刺步态。结果单独加 `40 ms` 延迟（`3.90 s` 摔）、`2°` 背隙（`1.28 s` 摔）、`70%` 扭矩（`1.20 s` 摔）或哪怕健康的 `15A BEC`（`1.28 s` 过流重启摔）都会直接翻车，100 组综合扰动摔掉 77 次。另外你也会注意到它在 `4°` 背隙下“碰巧没摔”（`5.80 m`）而在 `2°` 下直接摔倒——这正是**脆弱高频步态对相位误差极度敏感的非线性表现**，不能靠单点幸运跑定论。
3. **失败样本 ③：硬件供电天花板无法靠算法绕过（`5A BEC`：`0/100`；`旧电池`：`79/100`）**
   即便是 `100/100` 通过健康供电压测的 `robust_cmaes`，换上过小的 `5A BEC` 也会在 `0.26 s` 内 100% 触发过流掉电摔倒；换上高内阻低电量电池时，母线电压被走路电流拉到 `4.68–4.72 V` 临界线，一旦叠加随机重负载世界就会跌破 `4.5 V` 复位，通过率掉到 `79/100`。这提醒我们在真机排错时，**先查供电电压跌落和 BEC 持续电流余量，再调控制算法**。
4. **失败样本 ④：虚标/劣质舵机的隐性热杀手（`50% 扭矩` 下的 `robust_cmaes`）**
   在单因素 `50% 扭矩` 测试中，`robust_cmaes` 依然能稳步走完 `3.86 m` 且不摔倒；但请注意：表格中的 `24.7%` 是相对于标称 `3.0 N·m` 堵转力矩计算的，对于内部电机缩水一半、真实堵转力矩只有 `1.5 N·m` 的虚标舵机而言，实际相对自身力矩的 RMS 负载已经达到 **`24.7% / 0.50 = 49.4%`**，紧贴 `50%` 过热红线——装上实机可能走几分钟就会发热退磁甚至烧毁。

## 6. 边界、局限与进阶方向 \{#limits}

- **本练习能做什么**：在零 GPU 笔记本上 2 分钟内建立“参数化步态搜索 + 执行器非理想扰动建模 + 蒙特卡洛压测”的完整工程直觉，直观理解为什么 Sim2Real 不能只看理想仿真速度。
- **本练习不能替代什么**：
  1. 本练习中的傅里叶 CPG 是**纯开环周期步态**，不会根据遥控速度指令 `(vx, vy, wz)` 灵活加减速或转向，也不能在大幅失衡时主动迈步救姿——这些闭环能力需要进入 [CS123 第 6 章（PPO 策略训练）](/docs/practices/quadruped/cs123/rl-gait) 或 [Unitree Go2 MJX 运控](/docs/practices/amd/unitree-rl-mjx) 学习；
  2. 仿真中的背隙、压降、热负载均为集总参数近似，未涵盖 3D 打印结构柔性变形、线缆拖拽、齿轮打齿与实测舵机个体差异；真机落地前务必按 [Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder) 执行称重、单舵机实测标定与五阶段保护上机。
- **动手扩展建议**：
  1. 在 `gait_cpg.py` 中给 `FourierGaitCPG.__call__` 加上 6 维 IMU 反馈项（`roll, pitch, yaw` 及角速度），用 `search_gait.py` 对比**开环 vs 加轻量 IMU 反馈**在大推撞（如 `0.45 m/s`）下的抗扰差异；
  2. 将 [CS123 第 6 章](/docs/practices/quadruped/cs123/rl-gait) 训练好的 PPO 策略包装成 `controller_fn(t, qpos, qvel)` 接入 `servo_model.py`，观察未做延迟/背隙域随机化的 PPO 策略在 `40 ms` 延迟与 `2°` 背隙下的表现，再回头把延迟与扭矩衰减加进 PPO 训练环境做对照。

## 7. 致谢与延伸参考 \{#references}

- 本练习的选题方向与舵机扰动压测思路受到社区 [Issue #36](https://github.com/datawhalechina/dive-into-embodied-ai/issues/36)（`@abdumutalipabay0`）的直接启发；其开源项目 [itwalks](https://github.com/abdumutalipabay0/itwalks)（MIT）及测试规范 [validation/EXAM.md](https://github.com/abdumutalipabay0/itwalks/blob/main/validation/EXAM.md) 系统梳理了常见廉价舵机的实测力矩折扣、温升计算、电池压降与多世界考评方法，值得对照延伸阅读。
- Nikolaus Hansen, *The CMA Evolution Strategy: A Tutorial*（[arXiv:1604.00772](https://arxiv.org/abs/1604.00772)）。
- 站内关联阅读：[CS123 第 5 章 · 步态控制](/docs/practices/quadruped/cs123/gait-control) · [CS123 第 6 章 · 策略训练](/docs/practices/quadruped/cs123/rl-gait) · [Quaddle 附录 C · 物理硬边界与模型近似](/docs/practices/quadruped/quaddle-mujoco/physical-limits) · [Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder) · [Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)。
