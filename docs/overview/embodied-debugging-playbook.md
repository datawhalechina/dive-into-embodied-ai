---
title: "具身策略调试与失效诊断实战手册"
sidebar_position: 4
description: "面向 VLA、模仿学习、强化学习与四足/人形/机械臂系统的跨层失效排查手册：覆盖全局症状分诊、统一决策树、延迟与帧龄方程，五大高频故障（抽搐震荡、空抓偏置、长程忘步、Sim2Real 突然失稳、RL 奖励作弊）的假设检验与最小隔离实验，以及可打印空白故障复盘记录卡。"
---

# 具身策略调试与失效诊断实战手册

在具身智能工程里，最消耗时间的往往不是“再换一个更大的模型”，而是**面对一个异常现象时找错了排查层级**：明明是动作块接缝跳变与时间集成缺失，却反复加训练步数；明明是关节顺序错位或电源 BEC 限流掉电，却通宵调 PPO 奖励权重；明明是端到端模型缺少外部阶段状态机，却把数据集盲目扩到三倍。

本手册把全站散落在 [VLA](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)、[RL 理论](/docs/foundations/rl-for-robotics/intro)、[模仿学习数据飞轮](/docs/practices/robot-arm/imitation-learning/placeholder)、[RUA 安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 与 [四足 Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder) / [Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder) 中的实证踩坑记录收束为一套可执行的**分层诊断协议**：先保安全、再看分诊表与决策树定层，随后严格按“**症状 → 假设检验 → 最小隔离实验 → 修复方案**”逐项证伪。

:::note[证据与验证边界声明]
本手册中出现的所有定量数值、误差界、消融对照与失败案例，均严格追溯至本仓库已归档并可核验的教程文档与源代码（VLA 第 10/13 章论文背景、Quaddle `vla-lab-notes` / `vla-decomposition` / `harness-vla-faults` / `sim2real-opencat`、`servo-gait-cmaes` 纯仿真压测、`sim2sim` 与 `sim2real-guide`、以及 Unitree G1 10,000 轮训练日志）。**本手册不包含任何未经核实的外部论文基准、硬件实测 FPS 或真机日志**；第 9 节复盘记录卡中的所有硬件实测字段均留空（`____`）待实验现场填写。网站构建与文档检查仅验证静态页面、链接、锚点与公式引用，**不能替代**目标机器人上的台架系统辨识、热负载测温、电池压降测试与物理急停/STO（安全转矩关断）验收。
:::

---

## 1. 全局症状分诊矩阵 \{#symptom-triage}

机器人一旦出现异常行为，**第一步永远不是改代码或重训模型，而是保护现场并定位失效所属的最小物理/软件层级**。下表将五类最高频失效映射至首查层级、即时安全动作与最小判别指标：

| 典型外显症状 | 首查层级（按概率排序） | 即时安全动作 | 最小判别指标（1 分钟内可核查） | 直达专章 |
| :--- | :--- | :--- | :--- | :--- |
| **高频嗡鸣、关节抽搐、chunk 接缝猛跳或周期性停顿** | 推理调度 / 跨频插值 / 时钟域 / 量化敏感层 | 降低刚度 `kp` 或限速，必要时切 `Passive` 阻尼 | `P99/P50` 推理抖动比、控制周期峰峰抖动 $J_{\text{pd}}$、相邻 chunk 首尾 $\lVert \Delta a \rVert$ | [§4 抽搐震荡与接缝跳变](#jitter-oscillation) |
| **离线 Loss 稳步下降，闭环却空抓、偏置、原地自旋锁死** | 评估后处理 / 专家分布 / 数据契约 / 相机外参 | 暂停继续堆步数或堆数据，冻结当前 ckpt 留存录像 | 多回合固定种子成功率（`≥20` 集）、数据分布与专家自检、特征归一化与外参残差 | [§5 空抓偏置与分布偏移](#empty-grasp-bias) |
| **单步动作正常，多阶段任务漏步、反复重试或误报完成** | 任务编排 / 帧龄门禁 / 定位漂移 / 幂等契约 | 立即中止自动任务，禁止向 `irreversible_contact` 盲目重试 | `a_frame = t - t_stamp`、定位残差、独立评审器 `false_completion` 计数 | [§6 长程忘步与误报完成](#long-horizon-forgetting) |
| **跨引擎一跑就翻车、上电猛甩腿、走几秒突然重启掉电** | 关节/四元数契约 / 求解器 / 延迟 / 供电 BEC 与热负载 | 拍硬件急停/STO 断动力电，挂好保护绳再排查 | Layer 1–3 ONNX 误差与 `t_div`、静止重力投影 $\mathbf{g}_b$、最低母线电压与 RMS% | [§7 Sim2Real 突然失稳](#sim2real-instability) |
| **训练回报高但姿态怪异、开局秒死，或理想冠军遇扰动秒崩** | 奖励量纲 / 截断逻辑 / 未建模物理约束漏洞 | 暂停盲改权重 `scale`，先看分项日志与物理指标 | 各子项**乘量纲后净贡献**、`episode_length`、自适应学习率与 `noise_std` | [§8 RL 奖励作弊与量纲错觉](#reward-hacking) |

---

## 2. 统一排障决策树 \{#decision-tree}

下图串联了从“观察异常”到“落回具体专章执行最小隔离实验”的标准分诊顺序。核心纪律是**自底向上排硬伤（供电/安全/契约）→ 再查时序与运行壳（延迟/帧龄/状态机）→ 最后查策略与数据（重规划/分布/奖励）**，避免在底层硬件或接口错误未排除前浪费 GPU 重训。

```mermaid
flowchart TD
    START["观察到异常行为或评测退化"] --> SAFE{"是否涉及甩腿 / 冒烟 / 过流 / 撞障风险?"}
    SAFE -->|"是"| ESTOP["立即执行 L2/L3 急停与断动力电，留存日志与录像"]
    ESTOP --> HW{"上电或切态瞬间即失稳 / 突然掉电重启?"}
    SAFE -->|"否"| HW

    HW -->|"是"| CH4["转 §7 Sim2Real 突然失稳: 核查供电电压、BEC 限流、关节映射、四元数与三层 ONNX"]
    HW -->|"否"| WHERE{"问题发生在离线训练阶段还是闭环运行阶段?"}

    WHERE -->|"离线训练 / 回报曲线异常"| CH5["转 §8 RL 奖励作弊: 核查量纲净贡献、only_positive_rewards、episode_length 与漏洞"]
    WHERE -->|"闭环运行（仿真或真机）"| MULTI{"单步技能正常，但多阶段漏步 / 误报完成 / 旧帧绕过?"}

    MULTI -->|"是"| CH3["转 §6 长程忘步: 核查任务分解、MAX_FRAME_AGE、定位残差、幂等锁与独立评审"]
    MULTI -->|"否"| JITTER{"是否呈现高频抖动 / 停顿 / chunk 接缝跳变?"}

    JITTER -->|"是"| CH1["转 §4 抽搐震荡: 核查 d <= H - s、单调时钟、SPSC 隔离、50->500 Hz 插值与时间集成"]
    JITTER -->|"否"| CH2["转 §5 空抓偏置: 核查专家闭环、数据契约、外参标定、归一化泄露与 OOD 自旋"]

    CH1 --> EXP["按专章执行单变量最小隔离实验"]
    CH2 --> EXP
    CH3 --> EXP
    CH4 --> EXP
    CH5 --> EXP
    EXP --> FIX["记录量化前后对照 -> 填写 §9 复盘卡 -> 固化回归测试"]
```

---

## 3. 延迟、帧龄与动作接缝的定量判据 \{#timing-math}

在进入五大故障专章前，先统一三组反复用到的核心定量方程（分别源自 [VLA 第 10 章 RTC](/docs/foundations/vla/rtc_realtime_execution)、[VLA 第 13 章三频异步部署](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timing-equations)、[RUA 第 2 章安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness) 与 [Sim2Real 第 4 节](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)）。

### 3.1 推理延迟步数与动作块不断供约束 \{#eq-delay-steps}

设策略控制周期为 $\Delta t$、单次策略推理（含网络与预处理）总延迟为 $\delta$，模型每次预测长度（prediction horizon）为 $H$ 的动作块并执行前 $s$ 步（execution horizon），则延迟步数 $d$ 与不断供约束写作式 $\eqref{eq:dbg-delay-steps}$：

$$
\begin{equation}\label{eq:dbg-delay-steps}
d := \left\lfloor \frac{\delta}{\Delta t} \right\rfloor, \qquad d \le H - s
\end{equation}
$$

式 $\eqref{eq:dbg-delay-steps}$ 中各符号含义：

| 符号 | 含义与单位 |
| :--- | :--- |
| $d$ | 单次推理横跨的控制步数（无量纲非负整数） |
| $\delta$ | 从观测发出到新动作块就绪的单次总推理耗时（`s`，工程应取 P99 而非均值） |
| $\Delta t$ | 动作块消费周期（`s`，如 `50 Hz` 对应 `0.02 s`） |
| $H$ | 预测动作块总步数（prediction horizon） |
| $s$ | 每次实际承诺执行的步数（execution horizon，满足 $1 \le s \le H$） |

当 $d > H - s$ 时，当前动作块在下一段到达前就会耗尽，引发**同步停顿（freeze/pause）**；即便 $d \le H - s$ 成立，朴素异步硬切仍可能在相邻 chunk 边界引发**加速度跳变与模式切换**。

### 3.2 端到端环路延迟分解与有效帧龄 \{#eq-loop-staleness}

对高频控制闭环，从传感器采样到执行器产生力矩的总环路延迟 $T_{\text{loop}}$ 与计入时钟偏斜后的有效帧龄 $a_{\text{eff}}(t)$ 写作式 $\eqref{eq:dbg-loop-staleness}$：

$$
\begin{equation}\label{eq:dbg-loop-staleness}
T_{\text{loop}} = T_{\text{sample}} + T_{\text{bus,up}} + T_{\text{infer}} + T_{\text{bus,down}} + T_{\text{act}}, \qquad
a_{\text{eff}}(t) = \max\bigl(0,\, t - \hat{t}_s\bigr) + \lvert \Delta t_{\text{skew}} \rvert_{\max} \le a_{\max}
\end{equation}
$$

式 $\eqref{eq:dbg-loop-staleness}$ 中各符号含义（单位均为 `s`，或打点时统一换算为 `ms`）：

| 符号 | 含义与测量边界 |
| :--- | :--- |
| $T_{\text{loop}}$ | 物理状态采样至执行器响应的目标方向力矩之间的端到端总延迟 |
| $T_{\text{sample}}$ | 传感器曝光/ADC 采样、滤波与驱动聚合缓冲耗时（如 USB-Serial `latency_timer`） |
| $T_{\text{bus,up}}$ | 状态帧经 CAN / DDS / 串口上行进入控制进程队列的耗时 |
| $T_{\text{infer}}$ | 观测拼接、归一化、推理计算与安全门限裁剪耗时 |
| $T_{\text{bus,down}}$ | 控制帧下行至驱动板/MCU 并解析入列的耗时 |
| $T_{\text{act}}$ | 电流环建立、机械背隙啮合及执行器首次产生有效转矩的响应耗时 |
| $t$、$\hat{t}_s$ | 门禁当前单调主时钟读数（`CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW`）与折算到参考域的原始采样时间戳 |
| $\lvert \Delta t_{\text{skew}} \rvert_{\max}$ | 多晶振或跨主机时钟同步的保守残余偏斜上界（严禁用接收时刻重写 $\hat{t}_s$） |
| $a_{\text{eff}}(t)$、$a_{\max}$ | 计入偏斜后的保守有效帧龄，以及运行模式允许的硬性帧龄上限 |

> **关键防坑**：若观测到 $\hat{t}_s > t + J_{\text{trig}}$（“未来时间戳”），严禁把它钳位为 `0` 静默放行，而应直接判定为时钟同步故障并闭锁（fail-closed）。

### 3.3 帧龄-速度制动裕度耦合约束 \{#eq-brake-margin}

旧帧之所以危险，是因为机器人物理运动不会在等待图像时暂停。将式 $\eqref{eq:dbg-loop-staleness}$ 的有效帧龄 $a_{\text{eff}}(t)$ 代入制动安全条件，得到式 $\eqref{eq:dbg-brake-margin}$：

$$
\begin{equation}\label{eq:dbg-brake-margin}
v_{\max}\bigl(a_{\text{eff}}(t) + \tau_{\text{stop}}\bigr) + d_{\text{brake}} \le r_{\text{safe}}
\end{equation}
$$

式 $\eqref{eq:dbg-brake-margin}$ 中各符号含义：

| 符号 | 含义与单位 |
| :--- | :--- |
| $v_{\max}$ | 当前控制模式下机身或末端允许的最大线速度上界（`m/s`） |
| $\tau_{\text{stop}}$ | 从门禁判停到执行器真正收到停机指令的最坏链路延迟（`s`） |
| $d_{\text{brake}}$ | 停机指令生效后的物理滑行制动距离（`m`） |
| $r_{\text{safe}}$ | 当前场景允许的安全净距或站点到达容差（`m`） |

**仓库已核实时间尺度参考锚点**（均严格引自仓内文件，不含未经实测的端侧推理 FPS）：

| 来源文件 | 参考数值 | 对排障的工程含义 |
| :--- | :--- | :--- |
| [VLA 第 10 章 RTC](/docs/foundations/vla/rtc_realtime_execution)（论文背景） | 50 Hz 下 $\Delta t = 20\text{ ms}$；3B KV prefill 约 `46 ms`（另加有线网络约 `13 ms`）；7B OpenVLA 加速实现约 `321 ms`；双臂 $\pi_{0.5}$ GPU 约 `76 ms`（vanilla）至 `97 ms`（RTC，远程另加约 `10–20 ms` LAN） | 单次大模型推理普遍远超单拍 `20 ms`，必须异步化并满足式 $\eqref{eq:dbg-delay-steps}$ |
| [RUA 第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness) / Quaddle Harness | `MAX_FRAME_AGE = 0.25 s`、`localization_limit = 0.045 m`、站点/终点容差 `0.085 m` | 超过 `0.25 s` 的旧帧必须拒绝；真机前须用实测 $v_{\max}, \tau_{\text{stop}}, d_{\text{brake}}$ 按式 $\eqref{eq:dbg-brake-margin}$ 回算 |
| [VLA 第 13 章三频架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timescale-table)（设计目标） | Agent `~0.2–1 Hz` / VLA `50 Hz` 消费 / PD `500 Hz`（`2 ms`）/ MCU `10–20 kHz`（`50–100 µs`） | 快控制环预算绝不能包含 LLM/GPU 推理耗时，必须物理进程隔离 |

---

## 4. 故障一：抽搐震荡与动作接缝跳变 \{#jitter-oscillation}

**典型症状**：机器人按固定节拍突然“顿一下”或方向猛切、原地快速左右摇摆自旋锁死、站立/行进时关节高频嗡鸣发热，或在 50 Hz VLA 接 500 Hz PD 底层时出现周期性力矩毛刺。

### 4.1 假设检验 \{#jitter-hypotheses}

| 编号 | 竞争假设 | 物理/软件机理 | 可观测特征 |
| :--- | :--- | :--- | :--- |
| **H1** | **chunk 边界模式跳变或延迟耗尽** | 同步推理超时停顿（违反式 $\eqref{eq:dbg-delay-steps}$）或朴素异步硬拼两个不同轨迹模式的 chunk，诱发 OOD 自旋锁死 | 抖动周期严格等于 $s \cdot \Delta t$，单块内部平滑、仅在换块拍跳变 |
| **H2** | **跨频零阶保持（ZOH）或并发调度抖动** | 50 Hz 节点对 500 Hz 环直接阶跃保持；Python GIL / GC / 互斥锁优先级反转打断实时核；混用 `CLOCK_REALTIME`；DDS 用默认 `RELIABLE` 引起队头阻塞 | 频谱出现 `50 Hz` 阶跃谐波，或随机出现 `5–30 ms` 级控制周期尖峰 |
| **H3** | **执行器延迟/刚度失配或量化噪声放大** | 环路延迟 $T_{\text{loop}}$ 吞噬阻尼相位裕度；`kp` 过高、`kd` 或 `action_rate` 不足；高速步态弹跳过大；Action Expert 误用激进 INT8 PTQ | 静态指令下仍自激嗡鸣，降 `kp` 或切回 FP16/BF16 后幅度立刻下降 |

### 4.2 最小隔离实验 \{#jitter-experiment}

1. **实验 A（切开 chunk 边界 vs 底层环）**：把上层策略替换成恒定零速或纯平滑正弦指令，保留相同 500 Hz PD 与通信链路运行。若嗡鸣消失，主因在 **H1** 或 Action Expert 数值；若依旧抖动，直接锁定 **H2/H3**。
2. **实验 B（零重训时间集成对照）**：参照 [Quaddle 第 7 章](/docs/practices/quadruped/quaddle-mujoco/vla-training#temporal-ensembling) 与 [附录 B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified)，在**不改权重、不重训**前提下，固定同一批随机种子对比“整块耗尽后重规划”与“重叠块指数加权（如 `replan=5, k=0.01`）”。
   - **仓内已核实实证**：Quaddle SmolVLA `18k` checkpoint 固定队列重规划仅 **`6/20`（30%）**，频繁在后方目标触发原地自旋锁；仅在评估端开启 ACT 式 Temporal Ensembling（`replan=5, k=0.01`），成功率直接跃升至 **`17/20`–`18/20`（85–90%，三次独立评测 17/17/16）**。
3. **实验 C（单因素时间延迟与步态速度消融）**：
   - 在仿真中固定策略，仅通过 FIFO 延迟队列扫 `0 / 20 / 40 ms`（参照 [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) 纯 MuJoCo `3.7.0` 压测：`ideal_cmaes` 从 `+8.73 m` 降至 `+5.57 m` 并在 **`40 ms` 下于 `3.90 s` 摔倒（`+2.39 m`）**；`robust_cmaes` 稳定维持 `+4.68 / +4.44 / +4.43 m`）。
   - 同时检查是否盲目拉高了底层步态速度：Quaddle 附录 B 证实开环直行从 `69.8 mm/s` 提到 `108 mm/s`（+55%）后，接进 10 Hz 二值 VLA 闭环导航成功率反而骤降至约 **`24%`**——高弹跳与高惯性会放大重规划过冲（稳态低弹跳 `0.86 mm` 优于极限直线速度）。
4. **实验 D（分位延迟与精度回退对照）**：按式 $\eqref{eq:dbg-loop-staleness}$ 全链路使用 `CLOCK_MONOTONIC_RAW` 记录 `P50 / P95 / P99 / P99.9 / Max` 及 `P99/P50`；将量化后的 Action Expert 临时切回 FP16/BF16 对照末端抖动幅值。

### 4.3 修复方案 \{#jitter-fix}

- **策略与接缝层（解 H1）**：
  - 短期止血：启用 **Temporal Ensembling** 重叠块指数加权平均（$\hat{a}_t = \sum_i w_i a_{t\mid t_i}/\sum_i w_i,\; w_i = \exp(-k(t-t_i))$）或按 [VLA 第 10 章 RTC](/docs/foundations/vla/rtc_realtime_execution) 实施异步生产者-消费者 + Guided Inference / soft masking 保证接缝连续。
  - 确保满足式 $\eqref{eq:dbg-delay-steps}$ 的 $d \le H - s$；若 $d$ 长期越界，优先缩小推理开销或适度增大预测余量，而非继续缩短 $s$。
- **运行时与通信层（解 H2）**：
  - 落地 [VLA 第 13 章三频异步解耦](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#tri-rate-processes)：独立进程隔离 Agent / VLA / `robotd_pd`，控制核配置 `isolcpus` + `SCHED_FIFO` + `mlockall`，用**无锁/无等待三缓冲 SPSC 槽位**取代互斥锁消除优先级反转。
  - 高频图像走 POSIX `shm_open` + `mmap` + SeqLock 零拷贝；`500 Hz` `LowState / LowCmd` 显式配置 DDS **`BEST_EFFORT` + `KEEP_LAST(1)`**，严禁默认 `RELIABLE` 引起队头阻塞。
  - 50 Hz → 500 Hz 之间加入**带斜率限幅的一阶线性插值**，消除 ZOH 阶跃脉冲；全部控制与超时判定统一使用 `CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW`。
- **控制与数值精度层（解 H3）**：
  - 降低实机 `kp`、适度增加 `kd` 或启用动作低通滤波（注意观测中 `last_action` 须与训练期契约一致，见 §7），在训练阶段显式注入 1–3 步延迟随机化与 `action_rate` 惩罚。
  - 量化时保留 **Action Expert、LayerNorm/RMSNorm 与归一化统计量为 FP16/BF16 或 FP32**，避免多步去噪放大低比特 PTQ 误差。

---

## 5. 故障二：空抓偏置、分布偏移与“Loss 降但闭环崩” \{#empty-grasp-bias}

**典型症状**：训练 L1 / Flow Matching loss 一路漂亮下降，但闭环一跑总是固定偏移几厘米空抓、漏判后方目标、反复在同一个 OOD 状态打转，或者单个“成功 GIF”很好看但批量评测成功率骤降。

### 5.1 假设检验 \{#bias-hypotheses}

| 编号 | 竞争假设 | 物理/软件机理 | 可观测特征 |
| :--- | :--- | :--- | :--- |
| **H1** | **协变量偏移与过拟合（训练久反更差）** | BC 误差随时间步累积，或小数据集反复续训过拟合静态视觉纹理；甚至动作重规划/量化引入系统性外推 | 训练 Loss 创新低，但早中期 ckpt 闭环分数高于后期 ckpt |
| **H2** | **专家/数据契约本身有缺陷或泄露** | 专家在部分扇区会翻倒而被静默过滤；`leader` 目标角与 `follower` 滞后实测混用；`stats.json` 混入留出集；删帧后 `frame_index` 断链；padding 帧未加 loss mask | 某个固定象限/姿态段必败，或离线重构预测完美但在线幅值/方向偏斜 |
| **H3** | **相机外参/深度投影偏移或评估样本太少** | 实机相机支架微移、内外参标定过期或未校正时间戳导致抓取目标系统性偏几厘米；仅靠 1–5 个视频下结论导致随机方差误导 | 空抓误差向量在工作空间内呈稳定常数偏移或随深度线性放大 |

### 5.2 最小隔离实验 \{#bias-experiment}

1. **实验 A（多 ckpt + 多回合固定种子扫描，拒绝单视频自欺）**：在同一组固定种子、至少 **20 个闭环回合**上评估早/中/晚多个 checkpoint。
   - **仓内已核实实证**：在 [ACT 双臂方块交接](/docs/practices/vla/act)（RTX 4080 SUPER，`50k` 步，L1 loss `0.0631`）中，单次失败回合最大 reward 仅 `2/4`；扩展到 10 回合时为 `60%`；最终 20 回合闭环为 **`10/20`（50%）**。单个成功视频绝不能作为收敛判据。
2. **实验 B（专家全扇区自检，先查数据上游再改模型）**：让采集数据所用的脚本专家（或人类示教回放）在失败高频扇区重新跑完闭环。
   - **仓内已核实实证**：[Quaddle 附录 B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#arc-gear-failure) 早期以为“目标在正后方必败 = 数据覆盖不足”，但扫 8 组候选步态发现是弧线转向档本身失效（弱差频 `1.5/2.5 Hz` 死区振荡、强差频 `1.0/3.0 Hz` 约 `2 s` 后 roll `> 30°` 翻倒、反相同幅因单向滚轮抵消冲刺 `118 mm/s` 翻倒）；切换到 duty 不对称转向（`steer_L = 1.22` / `steer_R = 0.61 rad/s`）后，专家先达 **`21/21`**，数据才变得可用。
3. **实验 C（严格复现 Quaddle 六大证伪对照思维——不要盲信直觉杠杆）**：在 [Quaddle 附录 B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified) 中，面对 `2/20 → 6/20` 瓶颈，团队逐项单变量测试并**证伪了全部 6 个常见训练侧假设**：
   - ① 90k 帧档位分布均衡审计（前进 44% / 左转 32% / 右转 24%，后方对称）→ ❌ 排除；
   - ② Flow Matching 去噪步数 `10 → 20` → ❌ 与 10 步持平；
   - ③ 量化器互斥硬约束截断负 `vx` → ❌ `2/20` 持平；
   - ④ 单纯加训练步数 `18k → 30k → 43k` → ❌ **`6/20 → 5/20 → 2/20` 过拟合恶化**；
   - ⑤ 单通道 1D 动作 + 15–30 s 长扰动恢复 → ❌ `3/20`、`2/20` 均劣于 2D 基线 `6/20`；
   - ⑥ **DAgger 闭环采集策略自旋 OOD 态 + 专家纠偏重训（`18k → 24k`）** → ❌ **仅 `3/20`**，未能打破自旋锁！
   - 直到不改权重切换到评估期 **Temporal Ensembling（`replan=5, k=0.01`）** 才升至 **`17/20 → 18/20`（90%）**；之后针对性补采 48 条 `seq-depart`（贴块大角起步分布空洞）续训至 `22k`，才进一步稳定 L2 `18/20` 与 L4 `17/20`。
4. **实验 D（数据契约与外参投影只读核验）**：逐项核查 `meta/info.json` → `meta/stats.json` → Parquet `timestamp/frame_index/episode_index` → MP4 抽帧方向（参见 [具身数据飞轮 §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset)）；在已知标定板角点或固定桌面特征上检验相机重投影残差（参见 [传感器标定](/docs/foundations/perception/sensor-calibration-sim2real) 与 [在线标定与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)）。

### 5.3 修复方案 \{#bias-fix}

- **先排分布与评估假象**：固定随机种子 + `≥20` 回合汇报置信区间与失败阶段分布；发现“加步数反而掉点”时立刻早停回退到峰值闭环 ckpt，并先试评估期平滑（Temporal Ensembling）与专家全扇区体检，再决定是否启动 DAgger 或补采。
- **修复数据契约硬 bug**：
  - 归一化统计量（`stats.json` / `norm_stats.json`）严格仅在训练集计算，严禁混入验证/留出集；
  - 统一 `action` 物理语义（绝对关节角 vs 增量位姿、弧度 vs 角度、**`leader` 指令 vs 滞后 `follower` 读数**、夹爪开合符号）；
  - 删帧或合并后强制断言 `len(table) == length` 且 `frame_index == np.arange(length)`，并在动作重构损失中**屏蔽边界 padding mask**。
- **定向补采而非盲目倍增**：若确认存在具体状态空洞（如 Quaddle 贴块转向起步的 `seq-depart`），仅补采该子分布并配合低学习率短续训验证回归集。
- **几何偏置归确定性标定**：对固定夹具/相机偏移，重测内外参与 `T_cam^base` 并记录标定版本戳，拒绝试图用 VLM prompt 或额外数据硬“背”过期外参。

---

## 6. 故障三：长程忘步、误报完成与旧帧失配 \{#long-horizon-forgetting}

**典型症状**：单步抓取或“走到红块”表现不错，但任务一旦升级为“避障绕行”或“先去红块再去蓝块、看到绿块就停”，策略就开始漏步、来回徘徊、拿缓存旧图像交差，甚至在里程计早已漂移或 RPC 超时后**重复执行非幂等动作或误报任务已完成**。

### 6.1 假设检验 \{#forgetting-hypotheses}

| 编号 | 竞争假设 | 物理/软件机理 | 可观测特征 |
| :--- | :--- | :--- | :--- |
| **H1** | **端到端反应式策略超出架构记忆上限** | 冻结骨干的反应式小模型没有显式外部状态机，难以同时维护多阶段顺序、条件触发与局部安全排斥 | 数据倍增后 L3/L4 成功率原地踏步甚至略降，常见“跳过第一步”或直撞非目标块 |
| **H2** | **无门禁导致旧帧、漂移与自证误报** | 驱动/缓冲返回过期图像但未校验原始 $t_{\text{stamp}}$（违反式 $\eqref{eq:dbg-loop-staleness}$ 与 $\eqref{eq:dbg-brake-margin}$）；执行函数只看 `ok: true` 不经独立评审器复核 | 轨迹曲线显示定位残差持续超限，或拍照时刻机器人不在容差内却报 `completed = true` |
| **H3** | **非幂等重试与并发抢占状态** | 网络超时后盲目重试 `push` / `rotate`（物理副作用重复叠加）；缺乏 `idempotency_key` 与 `expected_state_version` 乐观锁；`stop` 被普通节流器吞掉 | 同一逻辑子目标被执行两次，或日志出现并发冲突指令与急停延迟生效 |

### 6.2 最小隔离实验 \{#forgetting-experiment}

1. **实验 A（剥离阶段记忆：端到端 vs 冻结原子技能 + 确定性编排）**：保持随机种子、判据与 L2 底层权重**逐字节不变**，把复合任务拆成“确定性状态机 + 局部反射层 + 冻结单步技能”。
   - **仓内已核实实证**（[Quaddle 第 8 章 `vla-decomposition`](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)）：将端到端数据从 `200 集 / 6k 步` 扩到 `600 集 / 12k 步`（数据 `×3`、步数 `×2`），**L3 避障反从 `3/20`（15%）略降至 `2/20`（10%）**，**L4 条件组合始终 `0/20`（0%）**。冻结 L2（`skill_nav(color)`）并外挂非目标块反射层（`< 15 cm`、`±100°` 转向 `0.8 s` 后清空 Ensembling 缓存）与阶段编排器后，**零重训、零改权重**：
     - **L3 避障**：`10% (2/20)` → **`80% (16/20)`**；
     - **L4 条件组合**：`0% (0/20)` → **`85% (17/20)`**（“看到绿停” `10/10`，“先红后蓝”红段 `10/10`、切换 `10/10`、蓝段 `7/10`；残余 3 次归因于贴块起步弱侧仅 `~5°/s` 的底层运动学瓶颈）。
2. **实验 B（故障注入对照矩阵：开/关本地门禁）**：在固定仿真走廊注入里程计漂移、缓存旧帧与封路故障，对比无门禁与带门禁运行外壳。
   - **仓内已核实实证**（[Quaddle 第 10 章 `harness-vla-faults`](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection) 与 [RUA 第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety#verified-evidence)，**5 工况 × 2 种子 × 3 调度 = 30 回合**纯 CPU 对照）：
     - `blocked` 封路工况下三组均 `2/2` 零碰撞安全停车；
     - 排除封路后，启用门禁（`MAX_FRAME_AGE = 0.25 s`、`localization_limit = 0.045 m`、容差 `0.085 m`）的 `fixed` 与 `event` 均达 **`8/8` 零误报完成**；关闭门禁的 `step` 仅 **`2/8` 真实通过并产生 `6/8` 误报完成**。
     - `combined` 种子 0（`event`）回放：约 `5.9 s` 检出漂移 `> 4.5 cm` 停步 `0.9 s` 重定位；B 站拒收缓存旧帧（首帧帧龄 `11.3 s`），约 `1.4–1.7 s` 补拍获新鲜蓝帧，最终在 `8.5 cm` 容差内停稳。
3. **实验 C（旧帧拦截与串口去重干跑）**：在 `vla_mission` 中开启 `--inject-stale`（注入 `0.85 s` 旧帧）并导出串口日志。
   - **仓内已核实实证**（`stop_on_green` · `expert` · 种子 `7000` · MuJoCo `3.16.0`）：`10.5 s` 内 `verified: true`、`stale_rejects: 1` 触发强制 `stop`；`10 Hz` 层 `85` 次技能调用经 `OpenCatBridge` 节流去重后仅发 **`8` 条有效令牌**（约省 `90%` 冗余写串口）。

### 6.3 修复方案 \{#forgetting-fix}

- **架构分层（解 H1）**：停止用端到端权重硬扛多阶段状态机；将已验证的高成功率短程技能冻结为标准 `Skill`（如 `NavigationSkill` 协议），把**阶段切换、每段超时预算（如 `60 s`）与局部避障反射**交给确定性编排器或声明式 Policy Graph（参见 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)）。
- **观测新鲜度与独立评审器（解 H2）**：
  - 所有传感帧保留原始单调 `t_stamp`，门禁逐拍强校验式 $\eqref{eq:dbg-loop-staleness}$ 与式 $\eqref{eq:dbg-brake-margin}$；旧帧或异常定位残差直接拒绝并进入有界 `RETRY / RECOVER`（如定位重收敛等待上限 `3.5 s`，补拍最多 `3` 次），耗尽即 `ABORT`。
  - 物理分离“执行器返回”与 **Temporal Verifier**：评审器只采纳含 `(t, stamp, station/camera_id, pose, image/color)` 的不可变滑窗证据，显式统计 `false_completion`；对外部规划器强制设 `timeout = 20 s`、`max_retries = 0` 与 `allowed_actions` 白名单。
- **幂等锁、未知态与免节流急停（解 H3）**：
  - 所有改变物理状态的 MCP 技能经**单写者 FIFO 串行队列**执行，携带 `idempotency_key` 与 `expected_state_version` 乐观锁；对 `irreversible_contact` 超时一律标记 **`UNKNOWN_STATE`**，先只读重观测严禁盲目重试。
  - `stop / safe_stop / estop` **无条件绕过节流、去重与版本锁**（并注意核对构造默认参数：如 `OpenCatBridge.__init__` 默认 `min_interval_s=0.0, dedupe=False`，须在入口显式开启 `0.2 s / True`，且仅 `estop()` 置位锁存，`check_watchdog()` 仅下发 `kbalance` 不锁存）。

---

## 7. 故障四：Sim2Real 突然失稳、错位甩腿与供电热掉电 \{#sim2real-instability}

**典型症状**：训练环境内跑得稳稳当当，但换到另一个仿真引擎（MJX / Isaac Lab → MuJoCo / 官方栈 / WASM）或刚上真机切态瞬间就猛烈甩腿、朝某方向歪着翻转、在瓷砖上打滑，或者迈出几步后整机突然断电复位、舵机发烫退磁。

### 7.1 假设检验 \{#sim2real-hypotheses}

| 编号 | 竞争假设 | 物理/软件机理 | 可观测特征 |
| :--- | :--- | :--- | :--- |
| **H1** | **跨仿真/部署契约错位（最常见）** | 关节顺序/正反号错误（DFS vs BFS / SDK 槽位）、四元数 `wxyz` 与 `xyzw` 混淆、多余/缺失 $R^\top$ 旋转、缺失或重复归一化、隐状态/FIFO 队列未清零、求解器/摩擦差异 | 上电首帧即剧烈反向甩腿，或 `yaw = 0` 尚可、`yaw = ±0.7 rad` 立即翻转 |
| **H2** | **供电天花板或热负载越线（硬件必先排）** | BEC 持续限流保护、老化电池高内阻大电流压降触发 MCU 欠压复位、低力矩/虚标舵机实际相对自身堵转力矩的 RMS 热负载贴近过热红线 | 动作未达预期前整机突然断电/重启，或运行几分钟后关节力矩明显萎缩发烫 |
| **H3** | **执行器延迟、背隙或低摩擦未覆盖** | 真机存在未随机化的 `20–40 ms` 环路延迟、齿轮背隙死区或更低地面摩擦系数，且直接从 `Passive` 跳满 `kp` 引发启动电流冲击 | 悬空点动正常、落地起步或加减速瞬态打滑倾覆，或起立瞬间触发过流 |

### 7.2 最小隔离实验 \{#sim2real-experiment}

1. **实验 A（三层 ONNX 数值合同与首个分歧帧 `t_div` 定位）**：按 [Sim2Sim 指南 §2.6](/docs/practices/quadruped/sim2sim/placeholder#onnx-parity-script) 从快到慢漏斗式排查，先绝不直接上电碰地面：
   - **Layer 1（静态合同）**：256 组按 $\mu \pm 3\sigma$（无归一化用 $\mathcal{N}(0, I)$）采样的输入对比训练框架 vs ORT，要求 $\max|\Delta| < 10^{-5}$（如 Pupper v3 归档 `1.5497e-06`；Unitree G1 无状态 LSTM ONNX 体积 `127 KB`，9 组快照 `max_err = 1.19e-6`）。
   - **Layer 2（多航向物理 fixture）**：用非零偏航角（如 `yaw = 0, 0.7, -0.4 rad`）核对 `observation` 与 `action`——抓出关节映射与四元数/旋转矩阵转置 bug。
   - **Layer 3（闭环逐帧 diff 找 `t_div`）**：`t_div = 0` 查初态/重置/隐状态/FIFO 填零；首次触地发散查求解器/摩擦/闭链约束；数周期后漂移查 PD 增益、`decimation`、延迟或 MuJoCo 小版本（如 Quaddle 网页与本地 `3.16.0` vs 早期 GPU VLA `3.8.1`）。
2. **实验 B（仓库六大高频契约错位快检对照表）**：

| 契约维度 | 仓库已核实高危案例 | 必做核验动作 |
| :--- | :--- | :--- |
| **关节顺序与链序** | **Go2** 训练 `FL/FR/RL/RR` vs `scene_go2.xml` / SDK `FR/FL/RR/RL`（`joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`）；**Pupper v3** 实机 `pupper_v3.xml` 为 `HFE (±Y) → HAA (-X) → KFE (±Y)`，切勿混用 CS123 简化 `skeleton.xml`（`HAA → HFE → KFE`, `FL/FR/RL/RR`）；**Flamingo** BFS vs DFS 切片重排 | 禁止硬编码下标；初始化用 `mj_name2id` / `actuator_trnid` **按名绑定**，悬空逐关节发 `±0.05–0.10 rad` 核对右手定则极性 |
| **四元数与投影重力** | MuJoCo / Isaac Lab 用 **`[w, x, y, z]`**，ROS / SciPy 默认 **`[x, y, z, w]`**；Go2/Pupper 前向 `+X`，Quaddle 前向 **`-Y`** | 静止水平读取 $\mathbf{g}_b$ 必须接近 **`[0, 0, -1]`**，四向手倾逐轴验正负号 |
| **训练期特殊观测契约** | **Pupper v3** `pupper_env.py:475` 对本已处于机身系的 `qvel[3:6]` 额外施加了 `rotation.T`；且喂回观测的是原始裁剪 `last_action` 而非 EMA `filtered_action` | **唯一标准是与权重实际训练契约严格一致**（`pupper.mjs:23-24` 忠实复现），要修 Bug 必须训练与部署同步重训重导 |
| **归一化烘焙与重置** | Go2 烘焙 `Sub/Div`（`opset 17`）；Pupper v3 无归一化；G1 LSTM 显式 `(obs, h_in, c_in)` | 检查是否漏做或重复归一化；reset 时清零 `last_action`、`filtered`、`h/c` 并用默认站姿填满 FIFO |
| **求解器、摩擦与闭链** | Go2 MJX → 官方栈稳态跟踪（`vx: 0.93 → 0.85`，`vy: 0.30 → 0.18`，`wz: 0.81 → 0.41`）；Quaddle 球足 `14 mm/s` vs 滚轮 `70–113 mm/s`、闭链 `<equality><connect>` 残差 `< 2 mm` | 归档模型 SHA-256 与 MuJoCo 版本，执行多指令自动化回归（`npm run check:simulation`） |
| **执行器类型与 PD 路径** | Pupper `pupper_v3.xml` 默认 `biasprm` 运行时被覆写为 `kp = 5.0, kd = 0.25`；Go2 `<motor>` + 外部 PD `kp=[20, 20, 40]`、`kd=[1, 1, 2]` | 切勿混淆 `<position>`/`<general>` 与 `<motor>` 外部 PD，核对 `dt`、`decimation` 与 `ctrlrange` |

3. **实验 C（供电天花板与热负载边界核查——先排电源，再调算法）**：参照 [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo) 在 MuJoCo `3.7.0` 下的 100 组综合扰动压测（**纯仿真，尚未经实体硬件验证**）：
   - **过小 `5A` BEC**：即便在健康电源上 `100/100` 通过的 `robust_cmaes`，换上 `5A` BEC 后触发 **`100/100` 过流掉电摔倒**（单因素 `0.26 s` 摔倒；注意中位最低电压仍维持 `6.74 V`，并未触发 `4.8 V` 欠压报警，仅看电压表容易漏诊过流保护！）。
   - **高内阻旧电池（`6.6 V / 0.22 Ω`）**：`robust_cmaes` 掉至 `79/100`（`21` 次欠压复位摔倒），**中位最低电压被拉至 `4.72 V`**（单因素 `4.68 V`，紧逼 `4.5 V` 欠压复位线）；`ideal_cmaes` 直接 `0/100`（`60` 次掉电）。
   - **健康供电（`2S LiPo + 15A BEC`）对照**：`robust_cmaes` **`100/100`**（`7.02 V`、RMS `23.5%`、0 掉电），而 `ideal_cmaes` 仅 `6/100`（`77` 次摔倒、`11` 次掉电）。
   - **RMS 热负载红线**：按 `RMS(τ_i / τ_stall)` 监控——**`> 36%` 触发连续温升预警**、**`> 50%` 触发过热中止**；若遇真实力矩缩水至 `50%` 的虚标舵机，`24.7%` 的表观负载相对自身真实堵转力矩已达 **`49.4%`**，极易隐性烧毁。

### 7.3 修复方案 \{#sim2real-fix}

- **严守五阶段上机门禁，绝不跳步**：按 [Sim2Real 指南 §7](/docs/practices/quadruped/sim2real-guide/placeholder#bringup-checklist) 顺序执行——**离线回放（Dry Run）→ 悬空吊装干跑（Air-Test）→ 保护绳落地零速站立（≥30 s）→ 低速平地（30%–50% 限幅）→ 渐进放开与抗扰**；首次上机强制双人协作（主操作员 + 急停手拥有一票否决权）。
- **平滑起立与供电加固**：起立 `FixStand` 使用 `2.0–3.0 s` 分段线性 **PD 缓升**（$k_{d,\min} > 0$，软限位向硬止点内收余量 $\Delta q_{\text{margin}}$ 如 `0.05–0.10 rad`）；先换足余量 BEC / 低内阻健康电池并核查端子压降，再微调控制参数。
- **固化 L0–L3 分级急停与幂等复位契约**：
  - `L0 正常闭环` → `L1 降级冻结`（轻度帧龄/残差/电流预警）→ **`L2 锁存软急停`**（倾覆 / 心跳超时 / `RMS > 50%` / 软急停按键：以 `safetyBypass` **无条件绕过节流、去重与乐观版本锁**切纯阻尼 `kp=0, kd>0` 或 `kbalance` 并锁存）→ **`L3 硬件急停 / STO`**（物理断动力母线，禁止软件自动复电）。
  - **`reset_estop` 显式复位契约**：允许绕过节流与 `expected_state_version` 锁，但**必须保留 `idempotency_key` 幂等去重并强制 `operator_ack: true`**（防止旧复位回执重放误解除新锁存的急停），且复位后只允许回到 `Passive` 待命，严禁直接跳回 `Velocity`（参考 [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox) 契约单测）。

---

## 8. 故障五：RL 奖励作弊、早死自杀与量纲错觉 \{#reward-hacking}

**典型症状**：训练回报一路攀升但机器人原地僵站、倒地抽搐、利用异常碰撞“飞起”刷分、主动撞翻提前结束回合以避开负惩罚；或者训练后期总回报突然回落，开发者慌忙改权重杀掉本可收敛的实验；又或者理想仿真“速度冠军”一加任何扰动立刻崩盘。

### 8.1 假设检验 \{#reward-hypotheses}

| 编号 | 竞争假设 | 物理/软件机理 | 可观测特征 |
| :--- | :--- | :--- | :--- |
| **H1** | **主动早死自杀或原地摆烂（负总和未截断）** | 步级正则惩罚合计长期为负，策略发现“立刻摔倒终止”累积负分最少，或“死站不动”比迈步稳赚 `alive` 正分 | `episode_length` 被压得很短（早死），或 `episode_length` 满长但速度跟踪误差接近目标全值 |
| **H2** | **只看 raw `scale` 数字的量纲错觉** | 误把 `scale = -2.5e-7` 当作“几乎没开”、把 `scale = -20.0` 当作“严厉惩罚”，忽略状态量平方项本身量级差达 $10^7$ 倍 | 改某一项权重 10 倍要么毫无变化，要么瞬间把步态压死或诱发剧烈抖动 |
| **H3** | **优化器钻仿真漏洞或误诊后期回报波动** | PPO / CMA-ES 在理想仿真中榨干无延迟/无热限/无压降漏洞刷高分；或在后期 `episode_length` 已满长稳定时把探索与平滑再平衡误判为“训崩” | 理想冠军在扰动压测下通过率暴跌；或总回报波动但 `episode_length` 贴死满长上限 |

### 8.2 最小隔离实验 \{#reward-experiment}

1. **实验 A（量纲净贡献分解与 `episode_length` 联查）**：严禁只盯总回报单条曲线！立即拉出各子项**乘以 `scale * dt` 后的日志净贡献**，并联查 `episode_length`、`noise_std` 与 KL 自适应学习率。
   - **仓内已核实实证**（[Unitree G1 16 项奖励与 10,000 轮 PPO 训练动力学](/docs/practices/humanoid/unitree-g1/reward-and-training)）：
     - **防早死机制**：在 `unitree_rl_gym` 中配置 **`only_positive_rewards = True`**，把单步负总和截断至 `0`，阻止策略靠主动早死止损；4 个正激励项（`tracking_lin_vel +1.0`、`tracking_ang_vel +0.5`、`contact +0.18`、`alive +0.15`）与 12 个负正则项协同塑造“先活着再走好”（`episode_length ≥ 1000` 满长 20 s 于第 `1,135` 轮率先通关）。
     - **raw `scale` vs 真实量纲贡献对照**：`dof_acc` 配置权重仅 **`-2.5e-7`**，但因关节加速度平方量级可达 $10^5$，最后 500 轮净贡献达 **`-0.089`**（是第三大正则项！）；反观 `feet_swing_height` 配置权重高达 **`-20.0`**，但因 $(0.08\text{ m})^2 = 0.0064$ 且收敛后误差很小，最后 500 轮净贡献仅 **`-0.0094`**。同期核心净贡献为：`tracking_lin_vel +0.802`、`contact +0.298`、`tracking_ang_vel +0.187`、`alive +0.149`、`action_rate -0.114`、`dof_vel -0.088`、`lin_vel_z / ang_vel_xy / hip_pos` 各 `-0.045`、`torques -0.043`、`orientation -0.0045`。
     - **后期回落 ≠ 训崩**：第 `8,000` 轮后平滑总回报从峰值附近（最高 `23.110 @ 5,285`、平滑峰值 `22.614 @ 5,539`）下探至最低 **`17.42`（第 `9,021` 轮）** 再回升至 **`20.36`**，但同期 **`episode_length` 始终稳在 `993–1002` 满长区间**，且自适应学习率稳在 `1.30e-3`、`noise_std` 收敛在 `0.41–0.53`——这是速度跟踪、平滑正则与探索噪声之间的动态再平衡，**不是策略崩溃摔倒**！
2. **实验 B（“奖励钻漏洞”反例压测——不限 RL，黑盒优化同样如此）**：把理想环境里搜出高分的策略丢进非理想扰动压测（如 [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#failure-cases) 纯仿真）：`ideal_cmaes` 榨干无衰减、零延迟、无限电源漏洞拿到 **`+8.73 m`（RMS `44.2%`，峰值 `18.3–23.2 A`）**，在 100 组综合扰动下立刻跌成 **`6/100`（摔倒 `77` 次、掉电 `11` 次）**。
3. **实验 C（零速度与大姿态角反作弊探针）**：在策略评估时强制注入 `(vx, vy, wz) = (0, 0, 0)` 与非零指令对比净位移，并检查是否触发异常终止条件（如 CS123 第 6 章 `up_in_body_z < cos(0.52)` 约 `30°`）或异常 `xfrc_applied != 0` 外加作弊力。

### 8.3 修复方案 \{#reward-fix}

- **杜绝早死与原地摆烂（解 H1）**：核查正/负回报平衡与 `only_positive_rewards = True`（或设计合理终止惩罚并确保健康跟踪任务的总步奖励显著高于静止 `alive` 收益）；若仍摆烂，检查 `tracking_lin_vel` 高斯核宽度 $\sigma$ 是否过窄导致早期完全吃不到梯度。
- **按“真实量纲贡献”调参（解 H2）**：每次只改 `1` 个分项并锁定其余权重，目标依据训练稳态日志里各子项的净贡献占比（例如避免某一项控制平滑惩罚彻底压过速度跟踪正激励，或某项安全边界惩罚几乎为零）。
- **把物理现实写进目标与约束，而非仅靠后期擦屁股（解 H3）**：在搜索/训练环境里显式开启力矩-转速包络、FIFO 控制延迟、摩擦/质量随机化与 RMS 热负载惩罚（对照 `robust_cmaes` `0.55 × mean + 0.45 × min` 跨世界目标，把综合扰动通过率从 `6/100` 拉至 `100/100`）；对硬安全边界（倾覆、软限位、过流）绝不单靠软奖励祈祷，而交由底层硬安全围栏（§7.3）兜底。
- **理性判读后期波动**：只有在 **`episode_length` 明显塌缩、`noise_std` 异常发散或物理跟踪指标同步恶化** 时才判定训练崩溃；否则保留多个中间与后期 checkpoint 用统一闭环基准选模。

---

## 9. 空白可打印故障复盘记录卡 \{#postmortem-card}

每次在仿真或实验室真机遇到非平凡故障后，复制或打印下表独立归档。**严禁填写估算值或占位假数据，未测量项一律留空 `____`。**

### A. 基本信息与环境基线 \{#postmortem-baseline}

| 字段 | 填写内容 | 字段 | 填写内容 |
| :--- | :--- | :--- | :--- |
| 事件编号 / 日期 | `____` | 机器人平台 / 序列号 | `____` |
| 主操作员 / 安全员 | `____ / ____` | 仓库 Commit / 配置版本 | `____` |
| 策略权重路径 / SHA-256 | `____` | 仿真器 / MuJoCo / 运行时版本 | `____` |
| 电池开路电压 / 内阻（如有） | `____ V / ____ Ω` | BEC 额定持续电流 | `____ A` |
| 地面材质 / 环境温度 | `____ / ____ °C` | 保护绳与急停就绪状态 | `[ ] 已就绪  [ ] 未适用(纯仿真)` |

### B. 症状定位与关键实测指纹 \{#postmortem-symptoms}

| 字段 | 填写内容 | 字段 | 填写内容 |
| :--- | :--- | :--- | :--- |
| 故障主分类 | `[ ] 抽搐震荡  [ ] 空抓偏置  [ ] 长程忘步  [ ] Sim2Real失稳  [ ] 奖励作弊` | 触发阶段（§7 五阶段 / 离线） | `____` |
| 首次触发时间 / 首个分歧帧 $t_{\text{div}}$ | `____ s / tick ____` | ONNX Layer 1/2 最大绝对误差 | `____` |
| 静止重力投影 $\mathbf{g}_b$ | `[____, ____, ____]` | 观测帧龄 $a_{\text{frame}}$（Max） | `____ s` |
| 端到端 $T_{\text{loop}}$ P50 / P95 / P99 / Max | `____ / ____ / ____ / ____ ms` | `P99 / P50` 抖动比 | `____` |
| 最低母线电压 / 峰值总电流 | `____ V / ____ A` | 最热关节编号 / RMS 负载% | `____ / ____ %` |
| 触发急停等级（L0–L3）与原因码 | `____` | 原始录像 / Trace JSONL 路径 | `____` |

### C. 假设检验、最小隔离实验与修复签收 \{#postmortem-resolution}

| 假设编号 | 假设内容 | 最小单变量实验设置（命令 / Seed） | 量化前 → 后对照 | 结论 |
| :--- | :--- | :--- | :--- | :---: |
| **H1** | `____` | `____` | `____ → ____` | `[ ] 证实  [ ] 证伪  [ ] 待测` |
| **H2** | `____` | `____` | `____ → ____` | `[ ] 证实  [ ] 证伪  [ ] 待测` |
| **H3** | `____` | `____` | `____ → ____` | `[ ] 证实  [ ] 证伪  [ ] 待测` |

| 收尾项 | 填写内容 |
| :--- | :--- |
| 根因一句话总结 | `____` |
| 临时止血措施 | `____` |
| 根治方案与关联 PR / Commit | `____` |
| 固化回归测试（脚本 / 断言 / Seed） | `____` |
| 复检人签字 / 综合判定 | `____` · `[ ] Pass  [ ] Fail  [ ] Hold` |

---

## 10. 站内关联阅读与排障工具箱 \{#related}

- **总览与学习入口**：[具身智能技术路线全景图](/docs/overview/embodied-ai-roadmap) · [学习路径总览](/docs/overview/learning-path) · [在线仿真实验室](/simulation)（零配置浏览器体验 Go2 / Pupper v3 / G1 / Quaddle 与 `P` 键推撞抗扰）
- **时序、低延迟部署与安全外壳**：
  - [VLA 第 10 章：RTC 实时执行与系统交付](/docs/foundations/vla/rtc_realtime_execution)
  - [VLA 第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [RUA 第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
  - [RUA 第 9 章：具身失败检测、因果归因与不确定性对齐（AHA / REFLECT / KnowNo / Guardian）](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment)（从人工离线分诊延伸至在线自动归因与共形预测主动求助）
  - [感知：ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [在线标定、评测与故障诊断](/docs/foundations/perception/online-calibration-diagnosis) · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)
- **模仿学习、VLA 阴性实验与任务分解**：
  - [具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder) · [ACT 双臂操作训练实战](/docs/practices/vla/act) · [模仿学习理论](/docs/foundations/rl-for-robotics/imitation-learning)
  - [Quaddle 第 7 章：SmolVLA 微调与时间集成](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [第 8 章：VLA 天花板与任务分解](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) · [附录 B：阴性实验与提速天花板](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)
  - [Quaddle 第 10 章：故障注入与 VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [第 11 章：OpenCat 串口桥接](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [第 12 章：系统辨识与分级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
- **跨仿真契约、真机安全与 RL 奖励动力学**：
  - [四足 Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder) · [四足 Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder) · [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/)
  - [Go2 运控：ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) · [Unitree G1：奖励函数与 10,000 轮训练动力学](/docs/practices/humanoid/unitree-g1/reward-and-training) · [Unitree G1：Sim2Sim 与浏览器 LSTM 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)
  - [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) · [强化学习与控制导论](/docs/foundations/rl-for-robotics/intro)

**纯 CPU 可离线复跑的排障参照命令**（在仓库根目录或对应子项目按 README 准备环境后执行）：
- `npm run check:simulation`（浏览器 WASM 跨引擎自动化回归，覆盖 Go2 / Pupper v3 / G1 / H1 / H1-2 / MicroDuck）
- `codes/practices/quadruped/servo-gait-cmaes/`：`stress_test.py`（13 项单因素消融与 100 世界综合扰动压测）
- `codes/practices/quadruped/quaddle-mujoco/`：`python -m harness.mission_runner --suite inspection --scenario all --mode all --seeds 0 1` 与 `opencat_bridge.py --selftest`
- `codes/practices/robot-arm/rua-mcp-sandbox/`：纯 Python 3 标准库 MCP 契约、旧帧与急停旁路单测
