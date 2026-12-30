---
title: "人形全身运动跟踪（Motion Tracking）"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "人形机器人全身动作模仿与运动跟踪完整技术路线：SMPL 参数结构与优化式运动学重定向、伪影修复、RSI 与分层高斯跟踪奖励、上下肢动态耦合与三类 WBC 架构、残差 Sim2Real 校准及 Sim2Sim 核查清单。"
---

# 人形全身运动跟踪（Motion Tracking）

仅靠手工设计任务奖励（如速度跟踪与抬脚高度），很难让 20–30+ 自由度的人形机器人自然完成挥手、弯腰拾取、转身、舞蹈或高动态躲避动作。**全身运动跟踪**（Whole-Body Motion Tracking / DeepMimic 范式）将人类动作捕捉（MoCap）轨迹重定向到目标机器人运动学树，再由强化学习在真实物理接触与执行器约束下追踪参考动作，是当前通用人形运动控制的核心基座。

---

## 1. 全链路技术架构总览 \{#pipeline}

```mermaid
flowchart LR
    A["1. 人类动捕 / 视频估计<br/>AMASS / LAFAN1 / 单目姿态"] --> B["2. 运动学重定向<br/>SMPL 骨骼 -> 机器人 q_ref(t)"]
    B --> C["3. 物理可行性过滤<br/>足底滑移 / 穿透 / 限位 / 自碰撞"]
    C --> D["4. GPU 并行 RL 跟踪<br/>RSI + 高斯奖励 + 提前终止 + DR"]
    D --> E["5. 残差 Sim2Real 校准<br/>延迟 / 阻尼 / 摩擦辨识 + 残差叠加"]
    E --> F["6. ONNX 导出与 Sim2Sim / 部署<br/>MuJoCo / Unitree G1 闭环核验"]
```

| 阶段 | 核心输入 / 输出 | 典型频率与格式 | 关键质量门禁 |
| :--- | :--- | :--- | :--- |
| **1. 动捕采集与筛选** | 人体姿态序列（全局平移 + 关节旋转） | 30–120 Hz（SMPL / BVH） | 剔除丢帧、遮挡跳变与长时间非物理悬浮片段 |
| **2. 优化式重定向** | SMPL 关键点 / 朝向 → 机器人广义坐标 $\mathbf{q}_{\text{ref}}(t)$ | 重采样至控制频（如 `50 Hz`） | 核验足底高度、关节限位裕度与姿态连续性 |
| **3. 物理过滤与特征提取** | $\mathbf{q}_{\text{ref}}(t) \to (\mathbf{q}_{\text{ref}}, \dot{\mathbf{q}}_{\text{ref}}, \mathbf{p}_{\text{ee,ref}}, \text{contact})$ | `.npz` / 张量缓冲 | 剔除严重自碰撞、穿透与超额足底滑移帧 |
| **4. GPU 并行 RL 跟踪** | 本体 + 前瞻参考 → 关节目标动作 | `50 Hz` 策略 / `200–500 Hz` 物理 | 跟踪误差收敛、无“躺平/假起身”套利 |
| **5. 残差 Sim2Real 校准** | 辨识参数 / 小幅残差 $\pi_{\text{res}}$ | 同步控制周期（如 `20 ms`） | 零残差即基线；仅在受限幅值内修正执行器偏差 |
| **6. Sim2Sim / 上机核验** | `policy.onnx` + 配置契约 | WASM / C++ / DDS | 单帧数值误差 `< 1e-5`、多速度与外力推撞全量通过 |

---

## 2. 动捕参数结构与优化式运动学重定向 \{#retargeting}

### 2.1 SMPL 参数结构与机器人运动学树差异

常用公开动捕来源包括 **AMASS**（覆盖海量日常行走、跑跳与体操动作）与 **LAFAN1**（高质量长序列运动、转身与起身片段）。以主流 **SMPL** 家族为例：

- **人体参数化**：由形状系数 $\boldsymbol{\beta} \in \mathbb{R}^{10}$（控制身高、胖瘦与骨架比例）、全局根平移 $\mathbf{t} \in \mathbb{R}^3$ 与关节局部旋转向量 $\boldsymbol{\theta}$（标准 SMPL 含 24 个关节，即根部全局朝向与 23 个子关节相对旋转，每关节 3 自由度球铰旋转；扩展版 SMPL-X 进一步加入手部与面部参数）驱动。
- **与机器人本体的核心差异**：
  1. **关节拓扑不同**：人体肩、髋为同轴交汇的 3-DoF 球铰，而人形机器人（如 Unitree G1 29-DoF、H1 10-DoF、H1-2 12-DoF）通常由空间偏置的 1-DoF 旋转关节串联而成（`hip_pitch / roll / yaw` 轴线未必交于一点），且存在严格的机械硬限位。
  2. **连杆比例与质量分布不同**：人体大腿/小腿比、肩宽、脚掌尺寸与机器人差异显著，直接拷贝关节欧拉角会瞬间引起双脚悬空、膝盖打穿地面或手臂穿胸。
  3. **足底与接触语义不同**：人体脚掌具备足弓与脚趾屈伸，机器人多采用刚性平板或足底球形接触点（如 G1 12-DoF 仿真模型每只脚底仅设 4 个 `r = 5 mm` 的球形接触点）。

### 2.2 尺度对齐、足底锚定与 $SO(3)$ 优化式 IK

工程中标准做法是先按腿长与骨盆高度比例缩放人体根部轨迹并做**足底接地锚定**（将支撑脚最低点对齐 $z = 0$，避免整体悬浮或陷地），随后在每一帧求解带约束的非线性优化逆运动学（IK）：

$$
\begin{equation}\label{eq:ik-retargeting}
\min_{\mathbf{q}_t \in [\mathbf{q}_{\min}, \mathbf{q}_{\max}]}
\sum_{k \in \mathcal{K}} \Bigl(
  w_k^{\text{pos}} \bigl\|\mathbf{p}_k^{\text{robot}}(\mathbf{q}_t) - \mathbf{p}_k^{\text{target}}(t)\bigr\|^2
  + w_k^{\text{rot}} \bigl\|\operatorname{Log}\!\bigl((\mathbf{R}_k^{\text{target}}(t))^\top \mathbf{R}_k^{\text{robot}}(\mathbf{q}_t)\bigr)\bigr\|^2
\Bigr)
+ \lambda_{\text{vel}} \|\mathbf{q}_t - \mathbf{q}_{t-1}\|^2
+ \lambda_{\text{acc}} \|\mathbf{q}_t - 2\mathbf{q}_{t-1} + \mathbf{q}_{t-2}\|^2
\end{equation}
$$

其中：

- $\mathcal{K}$ 为关键连杆集合（通常包含骨盆、双脚、双手、肘/膝与躯干/头部），位置权重 $w_k^{\text{pos}}$ 对接触关键点（双脚）取更高权重；
- $\operatorname{Log}(\cdot): SO(3) \to \mathfrak{so}(3)$ 将相对旋转矩阵映射为轴角李代数误差向量，天然避免欧拉角万向锁与 $\pm \pi$ 跳变；
- $\lambda_{\text{vel}}$ 与 $\lambda_{\text{acc}}$ 分别约束一阶帧间速度与二阶加速度平滑度，防止 IK 在多解分支间来回跳变；
- 求解器还需显式附加关节位置上下限 $[\mathbf{q}_{\min}, \mathbf{q}_{\max}]$、速度限幅、地面防穿透（$z_{\text{foot}} \ge 0$）与连杆自碰撞安全间距约束。

**轨迹后处理**：将 $\mathbf{q}_{\text{ref}}(t)$ 按控制周期重采样至策略频率（如 `50 Hz`、`dt = 0.02 s`；四元数插值用 SLERP），先做低通滤波（如 Savitzky-Golay）再数值差分计算 $\dot{\mathbf{q}}_{\text{ref}}(t)$，避免微分放大高频噪声。

### 2.3 五类典型重定向伪影与修复策略

| 伪影类型 | 典型表现 | 根本原因 | 工程修复手段 |
| :--- | :--- | :--- | :--- |
| **足底滑移（Foot Skating）** | 支撑脚贴地但沿水平面不断“溜冰” | 人机腿长缩放不一致、地面接触标签缺失 | 在支撑相锁定脚掌水平世界坐标（加高位置/速度权重或后处理接触锚定），并校验支撑相切向速度 |
| **悬空或穿地（Floating / Penetration）** | 整段动作脚底离地数厘米或鞋底陷入地板 | 根部高度缩放误差、足底偏置未扣除 | 按实际碰撞体最低点而非脚踝原点做高度校准，在式 $\eqref{eq:ik-retargeting}$ 中加入 $z_{\text{foot}} \ge 0$ 约束并整体平移修正 |
| **奇异点与关节翻转（Singularity / Flip）** | 膝/肘伸直瞬间发生剧烈甩臂或 180° 翻转 | IK 接近伸直奇异位形，或未用 $SO(3)$ 误差导致欧拉角跳变 | 增大 $\lambda_{\text{vel}}$ 与阻尼最小二乘（Levenberg-Marquardt），统一采用李代数 $\operatorname{Log}$ 误差，用上一帧热启动（Warm-start）求解 |
| **自碰撞（Self-Collision）** | 双手穿入胸腹、摆动腿刮擦支撑腿 | 人体与机器人包络尺寸（躯干宽度/电池盒）不匹配 | 在优化目标或硬约束中加入关键连杆胶囊体最小间距排斥项；对极端交叠片段直接丢弃 |
| **偏航漂移（Yaw Drift）** | 长序列转身多圈后朝向与参考严重错位 | 单目视频估计累计误差或 IK 根部朝向权重偏低 | 提高骨盆 `rot` 权重，训练与观测阶段统一转至**锚点局部水平系**（yaw-aligned frame）消除绝对航向漂移影响 |

---

## 3. RL 跟踪训练核心机制与常见陷阱 \{#rl-tracking}

### 3.1 参考状态初始化（RSI）与“假起身”避坑铁律

若每个回合都从第 0 帧静止站姿起步，策略往往反复卡在前半段而无法探索到后半段高难动作。**参考状态初始化**（RSI）在每次 `reset` 时从轨迹中均匀（或按失败率加权，聚焦难帧）采样时刻 $t_0$，将 `qpos / qvel` 直接初始化至 $\mathbf{q}_{\text{ref}}(t_0), \dot{\mathbf{q}}_{\text{ref}}(t_0)$，大幅提升长序列学习效率。

:::danger[评测避坑铁律：警惕“RSI 瞬移假起身”！]
如 [Unitree G1 第 3 章：AMP 实录](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) 的真实踩坑记录所示：不少模仿学习配置在 `play` 模式仍保留了 `delay_reset_env_ratio = 1.0` 与 `max_delay_steps = 250`（约 `5 s`）。倒地机器人在 5 秒后会触发**强制重置**并由 RSI 直接**瞬移**到参考轨迹的站立帧，抽帧回放中极易伪装成“自主恢复”。**评测必须关闭延迟重置（例如设为 `max_delay_steps = 1e7`），连续记录 `root_z(t)` 与 `done/reset` 计数，并确保重置时同步清零历史动作缓存、相位与 LSTM 隐状态。**
:::

### 3.2 提前终止（Early Termination）

当躯干、髋、大腿等非足部连杆非法触地，或骨盆/关键点偏离参考轨迹超出阈值（如位置误差 `> 0.25–0.5 m`、姿态角偏差过大），以及物理出现数值异常（`nan_state`，如 MicroDuck 环境内置检查）时立即终止（`terminated`，不做价值自举），防止策略将大量采样浪费在“摔倒后胡乱挣扎”的无效状态中。时间耗尽则必须标记为 `truncated`，保留 Critic 对后续价值的正常自举。

### 3.3 分层高斯跟踪奖励

将关节角、关节速度、关键点位置、姿态误差与根部状态统一映射为有界高斯奖励，并叠加动作与力学正则 $\mathcal{R}_{\text{reg}}$（如 `action_rate`、`dof_acc`、力矩平方、足底滑移与自碰撞惩罚）：

$$
\begin{equation}\label{eq:tracking-reward}
r_{\text{track}} =
  w_q \exp\!\bigl(-\alpha_q \|\mathbf{q} - \mathbf{q}_{\text{ref}}\|^2\bigr)
  + w_{\dot{q}} \exp\!\bigl(-\alpha_{\dot{q}} \|\dot{\mathbf{q}} - \dot{\mathbf{q}}_{\text{ref}}\|^2\bigr)
  + w_{\text{ee}} \exp\!\bigl(-\alpha_{\text{ee}} \|\mathbf{p}_{\text{ee}} - \mathbf{p}_{\text{ee,ref}}\|^2\bigr)
  + w_{\text{rot}} \exp\!\bigl(-\alpha_{\text{rot}} \|\operatorname{Log}(\mathbf{R}_{\text{ref}}^\top \mathbf{R})\|^2\bigr)
  + w_{\text{root}} r_{\text{root}}
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

设计式 $\eqref{eq:tracking-reward}$ 时有两个关键权衡：

- **加法 vs 乘法组合**：加法各项独立提供梯度，适合多部位尚未对齐的冷启动阶段；乘法组合（如 MicroDuck 的 `standing_composite` / `posture_composite`）能强力堵死“只保一项高分、丢弃其余部位”的刷分套利。工程上常采用“宽核加法引导 + 窄核或乘法精修”的分层结构。
- **带宽系数 $\alpha$ 的尺度敏感性**：$\alpha$ 过大时误差稍大奖励即落入指数平坦区（零梯度）；$\alpha$ 过小又容忍松散追踪。应结合 [Unitree G1 第 1 章](/docs/practices/humanoid/unitree-g1/reward-and-training) 的量纲诊断原则，盯住训练日志中各项乘完权重与 `dt` 后的真实净贡献，而非只看配置数字。

### 3.4 前瞻参考观测与局部坐标系表达

Actor 观测除当前本体状态（局部角速度、投影重力、关节位置/速度、上一步动作）外，还需接入**未来若干帧参考目标**（如 `+0.02 s, +0.1 s, +0.2 s` 的相对位姿与关节角）或周期相位编码 $(\sin\phi, \cos\phi)$（如 Unitree G1 12-DoF 基线采用周期 `T = 0.8 s` 的二维相位输入），让策略提前预判重心转移与抬脚时机。

**关键细节**：所有参考关键点位置与朝向均应转换至**机器人当前骨盆/锚点的水平对齐局部系**（消除世界系绝对 $(x, y)$ 与偏航角），否则策略在训练场地原点学会的动作无法泛化到任意位置与朝向。

### 3.5 Teacher-Student 蒸馏与 AMP 对比

- **Teacher-Student（特权学习 + DAgger / 行为克隆）**：先让 Teacher 或 Critic 利用真实世界系线速度、精确接触力、摩擦系数与无噪参考目标快速收敛，再通过 **DAgger**（在 Student 自身滚动分布上向 Teacher 查询动作，避免离线 BC 的协变量偏移）蒸馏为仅依赖机载本体感知与目标指令的 Student 策略。
- **显式帧级跟踪 vs AMP 风格判别器**：帧级跟踪（式 $\eqref{eq:tracking-reward}$）适合精准复刻特定动作序列；**AMP** 则通过判别器给出风格先验，不强绑定时间戳（更适合自由速度行走）。但正如 [Unitree G1 第 3 章](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) 实测所示，若动捕数据只包含单条起身片段，AMP 仍可能无法覆盖俯卧/仰卧/侧躺等多模态恢复状态。

---

## 4. 上下肢动态耦合与三类全身控制架构 \{#upper-lower-coupling}

人形机器人并不是“装在双腿上的两只独立机械臂”。上肢挥动、弯腰伸手或持物负载会通过三条物理通道剧烈干扰下肢平衡：

1. **静态/准静态质心偏移**：双臂前伸或手持物体使整机 CoM 前移，直接压缩足底支撑多边形前缘裕度；甚至在小型本体上（如 `microduck_velocity_env_cfg.py` 注释记录其 `280 g` 头部占整机质量约 `38%`），上部组件摆动本身就会明显牵动行走平衡。
2. **俯仰 / 横滚反作用角动量扰动**：快速挥臂或躯干急停会产生 $\dot{L}_y, \dot{L}_x$，作为内部扰动项直接平移 CMP（详见 [双足动态平衡：质心角动量扩展与 CMP 模型](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp)）。
3. **偏航反作用力矩（$\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$）**：单臂快速前摆/挥击会在躯干施加反向偏航力矩，若支撑脚扭转摩擦不足或下肢未协同反向发力，会出现脚底打滑与航向持续漂移。

```mermaid
flowchart TB
    subgraph A1["架构 A：单体全身策略（Monolithic）"]
        MA["单一 RL 网络"] --> MJ["下肢 + 腰 + 双臂 29-DoF 联合输出"]
    end
    subgraph A2["架构 B：解耦上下肢（Decoupled）"]
        DL["下肢平衡/行走策略（12-DoF）"]
        DU["上肢 IK / 遥操作 / PD（17-DoF）"]
        DU -.->|"质心偏移与角动量扰动"| DL
    end
    subgraph A3["架构 C：分层 Latent WBC（GR00T / SONIC）"]
        VLA["上层 VLA / 规划器<br/>低频 Latent Action Token"] --> DEC["底层全身解码器（50 Hz）<br/>统筹 29-DoF 平衡与操作"]
    end
```

| 架构类型 | 代表形态 | 优势 | 局限与适用边界 |
| :--- | :--- | :--- | :--- |
| **1. 单体全身策略（Monolithic WBC）** | 单一策略直出 29-DoF 目标 | 能显式利用全身角动量抵消扰动，动态一致性与能效最优 | 维度高、训练成本大；新增操作技能常需联合重训，耦合调参难 |
| **2. 解耦上下肢（Decoupled）** | 下肢 RL 走路 + 上肢独立 IK / 轨迹跟踪 | 工程模块化强，上肢可快速接入遥操作或 MoveIt；便于单边调试 | 把上肢动力学当成未建模扰动；大幅挥臂或重载时易失稳（缓解：将上肢关节/负载状态喂给下肢观测做 DR） |
| **3. 分层 Latent WBC** | **NVIDIA GR00T WBC / GEAR-SONIC**（见 [Unitree G1 第 3 章](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc)） | 上层 VLA 专注“做什么”（低频 Latent Token），底层预训练解码器以 `50 Hz` 稳定协调 29-DoF“怎么做”，兼顾泛化与全身平衡 | 预训练与 3B 级 VLA 微调需多卡集群（4–64+ GPU）；单卡工作站更适合 MuJoCo 验证、C++20 + TensorRT / ONNX Runtime + SDK2 部署联调与客户端调试 |

关于双臂闭链抓取矩阵、上肢连续控制（如 Figure Helix `35-DoF`）与双足全身移动操作（`GR00T N1.7 + GEAR-SONIC`）的边界对照，详见 [VLA 第 15 章：双臂协同与全身移动操作前沿](/docs/foundations/vla/bimanual-and-loco-manipulation)；关于 **HOVER、ExBody2、ASAP 与 SONIC / GEAR-SONIC** 四代通用全身控制架构的原理拆解、公式形式化与多维对比，详见 [新一代人形全身通用控制与物理对齐前沿](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)；关于 **OmniH2O、TWIST/TWIST2、AMO、CLONE 与 HDMI** 从动捕棚到便携 VR/MR 闭环及单目视频免遥操作交互（HOI）的演进，详见 [人形全身遥操作、闭环纠偏与视频学交互前沿](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi)；关于深度感知高敏捷跑酷（**Extreme Parkour**、**Robot / Humanoid Parkour Learning**、**PHP**）、物理自适应高动态跟踪（**KungfuBot / PBHC**）与上肢弹簧阻抗柔顺安全人机交互（**GentleHumanoid**），详见 [足式/人形感知跑酷与柔顺上肢交互前沿](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance)。

---

## 5. 残差 Sim2Real 校准与物理边界 \{#residual-sim2real}

即便在 Isaac Gym / Isaac Lab / mjlab 中把跟踪奖励推到极高，真机上仍常因**执行器延迟、齿轮阻尼、库仑/Stribeck 摩擦、背隙、电压/力矩饱和及传感器安装误差**而出现相位滞后或高频振荡。

### 5.1 动作空间残差叠加（Zero Residual = Baseline）

在基础跟踪策略（或重定向参考轨迹 / 经典控制器）之上叠加小幅有界残差策略 $\pi_{\text{res}}$，是降低 Sim2Real 风险与样本成本的实用范式：

$$
\begin{equation}\label{eq:residual-action}
\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}\!\Bigl(
  \mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\;
  \mathbf{q}_{\min},\;
  \mathbf{q}_{\max}
\Bigr)
\end{equation}
$$

式 $\eqref{eq:residual-action}$ 中 $\mathbf{q}_t^{\text{base}}$ 为基线策略或参考轨迹输出的关节目标，$\pi_{\text{res}}(\mathbf{o}_t) \in [-1, 1]^n$ 为残差网络输出，$\mathbf{s}_{\text{res}}$ 为逐关节受限的残差幅值向量（$\odot$ 表示逐元素乘积）。

> **站内对照（四足小尺度原型）**：[Petoi Quaddle 第 4 章：残差 PPO 入门](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) 用完全相同的结构验证了“零残差即基线”的工程优势——其公式为 $q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\, a_t, -1.2, 1.2)$，并配合 `8 rad/s` 目标变化率限幅与 `±0.245 N·m` 舵机力矩上限。迁移到 20–30+ DoF 人形时，同样应优先约束 $\mathbf{s}_{\text{res}}$ 与动作变化率，确保残差网络失控时无法瞬间打满硬件极限。

### 5.2 关键物理参数辨识与验证边界

| 辨识 / 校准对象 | 常见建模失配 | 仓库内可对照的实现方式 |
| :--- | :--- | :--- |
| **通信与执行器延迟** | 总线/固件滞后导致相位落后与低阻尼发散 | Flamingo `DelayedPDActuatorCfg`（`0–20 ms`）；MicroDuck IMU 滞后 `0–1` 步、`joint_vel` 滞后 `1` 步 |
| **阻尼与摩擦模型** | 忽略静摩擦/粘滞损耗使仿真动作过于“轻快” | MicroDuck BAM 执行器与 `FrictionDRBamActuator`（摩擦预算与转子惯量 `dr.joint_armature` 按 `[0.9, 1.1]` 随机化） |
| **PD 增益与非均匀缩放** | 误将各关节 `action_scale` 当作统一常数（如 `0.25`） | 核对真实 `kp / kd / effort_limit`（如 G1 12-DoF 髋 `100/2`、膝 `150/4`、踝 `40/2`，29-DoF 需逐关节核验） |
| **质心与传感安装偏置** | 真实装机存在线缆/电池偏心与 IMU 倾角误差 | MicroDuck `±6°` 随机轴 IMU 安装偏差、`±0.015 rad` 编码器偏置、躯干 CoM `±15 mm` |

:::note[诚实声明：真实硬件校准边界]
上述延迟、阻尼与摩擦参数必须依据**真实机台阶跃/扫频响应或安全的台架试验（如 testbench）日志**辨识回填。本教程章节仅给出数学公式、工程校准流程与仓内仿真配置对照，**不包含也绝不捏造任何未经实测的人形真机动作跟踪误差曲线或真机部署成功率数据**。
:::

---

## 6. Sim2Sim 上线前核查清单与仓内实践 \{#practice}

导出 ONNX 准备从训练器切往 MuJoCo Sim2Sim 或真机前，逐项核查以下 7 条门禁（跨引擎排错详解见 [Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder)）：

- [ ] **关节与执行器按名映射**：禁止硬编码下标，显式建立 `policy_idx ↔ joint_id ↔ actuator_id` 映射（防 DFS / BFS 关节序错位）。
- [ ] **观测契约与坐标系符号一致**：核对四元数 `wxyz / xyzw` 顺序、局部系角速度、直立投影重力 `[0, 0, -1]`、参考帧的水平局部系变换，并将 `EmpiricalNormalization` / `VecNormalize` 统计量烘焙进 ONNX。
- [ ] **单帧数值合同验证**：在固定测试观测批次上校验 `max |a_torch - a_onnx| < 1e-5`（参考 Unitree G1 无状态 LSTM ONNX 实测 `max_err = 1.19e-6`、`127 KB`）。
- [ ] **控制周期与 PD 参数完全对齐**：确认物理步长、`decimation`（如 `50 Hz`）、`kp / kd`、非均匀 `action_scale` 与力矩限幅 `ctrlrange` 逐项一致。
- [ ] **重置完整性与防假恢复**：重置时清空 `last_action`、相位计数器与 LSTM 隐状态 `h / c`，调用 `mj_forward` 后再拼首帧；评估起身/极限抗推时关闭延迟重置。
- [ ] **安全护栏与异常防护**：启用 `nan_state` 拦截、倾角/超速/力矩饱和软件急停及 DDS 通信超时看门狗。
- [ ] **多指令与外力分向回归**：覆盖前进/后退/横移/原地转/静止以及矢状面与冠状面推撞（可执行仓库校验 `npm run check:simulation`）。

### 仓库内可直接延伸的实战入口

- **通用 WBC 基座与物理对齐前沿**：[新一代人形全身通用控制与物理对齐前沿：HOVER、ExBody2、ASAP 与 GEAR-SONIC](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)（多模式指令掩码蒸馏、关键点/速度解耦、仿真侧残差动作对齐与 FSQ 统一运动 token 空间）
- **全身遥操作、闭环纠偏与视频学交互前沿**：[人形全身遥操作、闭环纠偏与视频学交互前沿：OmniH2O、TWIST/TWIST2、AMO、CLONE 与 HDMI](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi)（动捕棚 → 便携 VR/MR 闭环与主动视角 → 单目人类视频免遥操作 HOI 演进、选型矩阵与漂移/失稳故障清单）
- **感知跑酷与柔顺上肢交互前沿**：[足式/人形感知跑酷与柔顺上肢交互前沿：Extreme Parkour、PHP、GentleHumanoid 与 KungfuBot/PBHC](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance)（特权高程与软穿透深度视觉跑酷、运动匹配串联、物理自适应高动态全身跟踪与肩-肘-腕弹簧阻抗柔顺安全交互）
- **周期相位简化跟踪**：[Unitree G1 人形运控总览](/docs/practices/humanoid/unitree-g1/)（12-DoF 47 维观测 + `T = 0.8 s` 相位编码 + 无状态 LSTM ONNX 部署） · [奖励函数拆解](/docs/practices/humanoid/unitree-g1/reward-and-training) · [AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **无需动捕的课程学习路线**：[MicroDuck 12 步跳墙课程](/docs/practices/humanoid/microduck-rl/wall-curriculum)（串联跑跳滚翻与 `5 cm` 矮墙，含 `PPOWithSymmetry` 对称损失与突破 180°–220° 仰面势阱的 midroll 反向课程）
- **动态平衡与残差对照**：[双足动态平衡与抗扰控制](/docs/practices/humanoid/balance-control/placeholder) · [Petoi Quaddle 残差 PPO 入门](/docs/practices/quadruped/quaddle-mujoco/residual-ppo)
- **跨仿真验证工具链**：[Flamingo ONNX 导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) · [Sim2Sim 验证实战指南](/docs/practices/quadruped/sim2sim/placeholder)
- **上层双臂与全身操作前沿**：[VLA 第 15 章：双臂协同与全身移动操作前沿（ALOHA / Helix / DexVLA）](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA 第 16 章：人类第一视角视频迁移与超大规模真机数据（EgoHumanoid / AgiBot World）](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **零配置在线试玩**：打开 [在线仿真实验室](/simulation)，在 **Unitree G1 / H1 / H1-2 / MicroDuck** 上直接按 `P` 体验闭环推撞恢复。
