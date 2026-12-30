---
title: "Sim2Sim 验证实战指南"
sidebar_position: 3
displayed_sidebar: practicesQuadrupedSidebar
description: "腿足机器人跨物理引擎策略迁移（Isaac Lab / MJX / SB3 → MuJoCo / 官方部署栈 / 浏览器 WASM）的系统对齐手册：关节映射、四元数约定、观测归一化、求解器与摩擦、执行器 FIFO 延迟、三层 ONNX 校验与本仓库实测对照。"
---

# Sim2Sim 验证实战指南

在把强化学习策略直接烧录到真机之前，**Sim2Sim（跨仿真器零样本迁移）** 是成本最低、暴露工程隐性 Bug 最有效的“压力测试关”。如果在两个物理引擎之间策略就已经跑偏、抖动甚至摔倒，直接上真机几乎必然失败。

:::note[验证边界说明]
本手册所有参数、索引、实测数据与源码路径均追溯至本仓库已归档的模型、脚本与教程章节，**不包含任何虚构的训练曲线、基准数值或真机实验结果**。文中引用 `servo-gait-cmaes` 的 `0 / 20 / 40 ms` 延迟消融属于 MuJoCo `3.7.0` 纯仿真实验（**尚未在实体四足硬件上完成闭环验证**）；后文给出的通用绑定、延迟队列与三层校验 Python 片段属于可复用的概念性参考骨架，**未在本地执行外部训练框架（Isaac Lab / PhysX / GPU MJX）**。如需真机标定与上机保护流程，请继续阅读 [四足 Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)。
:::

## 1. 为什么要做 Sim2Sim？ \{#why-sim2sim}

训练仿真器（如 Isaac Lab、MuJoCo MJX、MuJoCo Warp）为了吞吐最大化，常使用简化的碰撞体、较少的求解器迭代次数和理想化的同步控制步；而部署仿真器或真机运行时（如原生 MuJoCo C++、`unitree_mujoco` + DDS、或本项目的浏览器 `@mujoco/mujoco` WASM）在**接触求解、执行器路径、传感器顺序和通信延迟**上更接近真机。

本仓库目前打通并归档了多条跨物理引擎与跨运行时的真实迁移链路：

| 迁移链路 | 载体 | 策略 / 模型格式 | 校验方式 | 仓库实战入口 |
| :--- | :--- | :--- | :--- | :--- |
| **MuJoCo MJX / JAX → 官方 `unitree_mujoco` + C++ 控制器** | Unitree Go2 | ONNX（烘焙 `Sub`/`Div`，`opset 17`）+ `deploy.yaml` | 256 组 $\mu \pm 3\sigma$ 静态合同（`< 1e-5`）+ 闭环速度跟踪对照 | [Go2 ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) |
| **MuJoCo MJX → 浏览器 MuJoCo WASM** | Unitree Go2 | `policies/go2/velocity/v0/exported/policy.onnx` + `scene_go2.xml` | 5 组指令 50 Hz 闭环（1500 次推理）自动化回归 | [在线仿真实验室](/simulation) & `simulation/runtime/go2.mjs` |
| **Isaac Lab（PhysX 5）→ 原生 MuJoCo** | Flamingo 两轮足 | ONNX（融合 `EmpiricalNormalization`，`opset 11`） | TorchScript vs ORT 误差 `< 1e-5` + 50 Hz 闭环与键盘遥控 | [Flamingo 策略导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) |
| **SB3 PyTorch（Python MuJoCo）→ 浏览器 MuJoCo WASM** | Pupper v3 | ONNX（无归一化，`Clip[-1,1]`，`opset 17`）+ `config.json` | **256 组高斯采样 ONNX 数值合同校验（`< 1e-5`）+ 3 组多航向物理 fixture（`reference.json`）** | [在线仿真实验室](/simulation) & `scripts/export-pupper-web.py` |
| **官方 URDF → MuJoCo 闭链模型 / 浏览器 WASM** | Petoi Quaddle | `<equality><connect>` 四连杆 MJCF + 技能库 / 残差 PPO | 本地 Python `3.16.0` 与网页 `@mujoco/mujoco@3.16.0` WASM 对照（早期 GPU VLA 曾用 `3.8.1`） | [Quaddle 数字孪生建模](/docs/practices/quadruped/quaddle-mujoco/modeling) & [附录 C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes) |
| **TorchScript 有状态 LSTM → 浏览器 WASM** | Unitree G1 / H1 / H1-2 | 无状态 ONNX（显式 `obs, h_in, c_in` 接口，G1 为 `127 KB`） | G1 在 9 组 MuJoCo 快照上 `max_err = 1.19e-6` + 5 指令与 `0.55 m/s` 侧推回归 | [G1 Sim2Sim 与浏览器 LSTM 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) & `simulation/runtime/g1.mjs` |

> **勘误说明（Pupper v3 校验口径）**：`scripts/export-pupper-web.py` 的实际流程并非“256 组物理参考对齐”，而是两类互补校验：① 用标准正态随机采样 `rng.normal(0, 1, (256, 53))`（种子 `42`）执行 **256 组静态 ONNX 数值合同校验**（归档记录 `provenance.json` 中 `maxActionError = 1.5497e-06`）；② 在 `yaw ∈ [0, 0.7, -0.4] rad` 三个航向角下运行 `mj_forward`，生成 **3 组多航向物理 fixture** 写入 `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/web/reference.json`，再由 `scripts/check-simulation-models.mjs` 在浏览器 WASM 侧逐项比对 `observation` 与 `action`（阈值 `< 1e-5`）。

```mermaid
flowchart LR
    T["训练仿真器 (Isaac Lab / MJX / SB3)"] --> C1["1. 关节与执行器按名映射"]
    C1 --> C2["2. 四元数 / 重力投影 / 坐标系"]
    C2 --> C3["3. 缩放 / 归一化烘焙 / 历史与隐状态"]
    C3 --> C4["4. 求解器 / 摩擦 / 闭链约束"]
    C4 --> C5["5. 控制周期 / PD 环 / FIFO 延迟"]
    C5 --> C6["6. 三层 ONNX 与逐帧分歧校验"]
    C6 --> R["目标运行时 (MuJoCo / 官方栈 / WASM)"]
```

## 2. 六大高频 Sim2Sim 掉点根源与对齐手册 \{#pitfalls}

实测中绝大多数 Sim2Sim 失败并非策略泛化差，而是**训练侧与部署侧的接口契约错位**。以下 6 个子节按排查优先级逐项拆解。

### 2.1 关节与执行器顺序错位：DFS/BFS 映射与按名绑定 \{#joint-mapping}

关节顺序错位是 Sim2Sim 头号杀手。不同工具链导出同一个机器人时，可能分别采用**深度优先遍历（DFS，写完一条腿再写下一条腿）**、**广度优先遍历（BFS，按关节层级左右交替）**或**厂商 SDK 电机槽位序**，且浮动基座 `<freejoint>` 会额外占用 `qpos[0:7]`（3 维位置 + 4 维四元数）和 `qvel[0:6]`（3 维线速度 + 3 维角速度）。

本仓库内三个最典型的错位与映射案例如下：

| 平台与文件 | 训练 / 策略关节顺序 | 目标仿真 / SDK 顺序 | 关键映射与易踩坑提醒 |
| :--- | :--- | :--- | :--- |
| **Unitree Go2**（`go2.xml`、`go2_constants.py` vs `scene_go2.xml`、`deploy_config.py`） | `FL / FR / RL / RR`（每腿 `hip → thigh → calf`，共 12 维） | `FR / FL / RR / RL`（`scene_go2.xml` `<actuator>` 与 `SDK_JOINT_ORDER`） | `deploy.yaml` 写明 `joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`，表示每个 SDK 槽位取策略输出向量的哪个下标 |
| **Flamingo 两轮足**（Isaac Lab vs `flamingo_torque.xml`） | BFS 左右交替：`[L_hip, R_hip, L_sh, R_sh, L_leg, R_leg, L_whl, R_whl]` | DFS 树序：左腿 `qpos[7..10]`、`qvel[6..9]` → 右腿 `qpos[11..14]`、`qvel[10..13]` | 必须用 `qpos[[7, 11, 8, 12, 9, 13]]`（剔除 10、14 两个连续轮角）和 `qvel[[6, 10, 7, 11, 8, 12, 9, 13]]` 重排；同时逐行核对 `<motor>` 顺序 |
| **Pupper v3**（`pupper_v3.xml` vs CS123 `skeleton.xml`） | `front_r / front_l / back_r / back_l`，单腿 `_1 / _2 / _3` | 同左，且实机链序为 **`HFE (±Y) → HAA (-X) → KFE (±Y)`** | **警示**：[CS123 第 4 章](/docs/practices/quadruped/cs123/quadruped-mjcf) §4.7.2 用于形态扫描的简化骨架 `skeleton.xml` 采用 `HAA (X) → HFE (Y) → KFE (Y)` 且按 `FL / FR / RL / RR` 排列，切勿与实机 `pupper_v3.xml` 混用 |

**工程准则**：严禁在业务代码里硬编码 `qpos[7:19]` 或 `ctrl[i]` 下标对应关系。参考 `simulation/runtime/go2.mjs`、`pupper.mjs` 与 `g1.mjs` 的做法，统一在初始化阶段通过 `mj_name2id` 与 `actuator_trnid` **按名绑定**并做严格断言：

```python
import mujoco
import numpy as np


def bind_joints_by_name(
    model: mujoco.MjModel,
    policy_joint_names: list[str],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """按策略关节名解析 MuJoCo qpos/qvel 偏移及执行器下标，缺失或重复立即报错。"""
    if len(policy_joint_names) != len(set(policy_joint_names)):
        raise ValueError("policy_joint_names contains duplicate entries.")

    qpos_adr, dof_adr, act_ids = [], [], []
    # actuator_trnid[:, 0] 对 mjTRN_JOINT 类型执行器保存其驱动的 joint id
    joint_to_act: dict[int, int] = {}
    for act_id in range(model.nu):
        trn_type = int(model.actuator_trntype[act_id])
        if trn_type != int(mujoco.mjtTrn.mjTRN_JOINT):
            continue
        jid = int(model.actuator_trnid[act_id, 0])
        if jid in joint_to_act:
            raise ValueError(f"Multiple actuators target joint id={jid}.")
        joint_to_act[jid] = act_id

    for name in policy_joint_names:
        jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, name)
        if jid < 0:
            raise KeyError(f"Joint '{name}' not found in MuJoCo model.")
        if jid not in joint_to_act:
            raise KeyError(f"No joint actuator bound to '{name}' (id={jid}).")
        qpos_adr.append(int(model.jnt_qposadr[jid]))
        dof_adr.append(int(model.jnt_dofadr[jid]))
        act_ids.append(joint_to_act[jid])

    return (
        np.asarray(qpos_adr, dtype=np.int32),
        np.asarray(dof_adr, dtype=np.int32),
        np.asarray(act_ids, dtype=np.int32),
    )
```

> Go2 详细索引对照与 `deploy.yaml` 自动生成逻辑见 `codes/practices/amd/unitree-rl-mjx/src/unitree_rl_mjx/export/deploy_config.py`；Flamingo 的 DFS/BFS 完整切片表见 [Flamingo 第 4 章](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim#five-pitfalls)。

### 2.2 四元数约定、坐标系符号与角速度契约 \{#frames-quaternions}

姿态表示和坐标系约定只要差一个分量顺序或一次转置，在 `yaw = 0` 的原地测试里可能暂时不显眼，一旦机器人转向（如 `yaw = ±0.7 rad`）就会立刻失控翻转。

**（1）四元数顺序：`[w, x, y, z]` vs `[x, y, z, w]`**

- **MuJoCo**（`data.qpos[3:7]`、`framequat` 传感器）与 **Isaac Lab**（`isaaclab.utils.math`）统一使用实部在前的 **`[w, x, y, z]`**；
- **ROS / ROS 2 消息** 与 **`scipy.spatial.transform.Rotation.from_quat()`** 默认使用实部在后的 **`[x, y, z, w]`**。

**（2）投影重力向量数学定义与零依赖逆旋转**

设机身相对于世界系的旋转矩阵为 $R(\mathbf{q}) \in \mathrm{SO}(3)$（对应单位四元数 $\mathbf{q} = [w, \mathbf{v}^\top]^\top$，其中 $w \in \mathbb{R}$ 为标量实部、$\mathbf{v} = [x, y, z]^\top \in \mathbb{R}^3$ 为向量虚部），世界系单位重力方向为 $\mathbf{g}_w = [0, 0, -1]^\top$，则机身坐标系下的投影重力向量 $\mathbf{g}_b$ 定义如式 $\eqref{eq:proj-gravity}$ 所示：

$$
\begin{equation}\label{eq:proj-gravity}
\mathbf{g}_b = R(\mathbf{q})^\top \mathbf{g}_w = R(\mathbf{q})^\top \begin{bmatrix} 0 \\ 0 \\ -1 \end{bmatrix}
\end{equation}
$$

水平直立静止时必须满足 $\mathbf{g}_b = [0, 0, -1]^\top$。若部署端直接拿行主序数组 `data.xmat`（长度 9，下标 `r = 9 * body_id`），式 $\eqref{eq:proj-gravity}$ 等价于 `[-rotation[r+6], -rotation[r+7], -rotation[r+8]]`（`simulation/runtime/go2.mjs:23` 与 `g1.mjs:35-37` 均采用此写法）。若输入为四元数 $\mathbf{q} = [w, \mathbf{v}^\top]^\top$，为避免 SciPy 顺序歧义，对任意世界系向量 $\mathbf{u} \in \mathbb{R}^3$ 可直接按式 $\eqref{eq:quat-rot-inv}$ 执行逆旋转：

$$
\begin{equation}\label{eq:quat-rot-inv}
\mathbf{t} = 2\,(-\mathbf{v}) \times \mathbf{u}, \qquad
R(\mathbf{q})^\top \mathbf{u} = \mathbf{u} + w\,\mathbf{t} + (-\mathbf{v}) \times \mathbf{t}
\end{equation}
$$

其中符号定义如下：$\mathbf{u} \in \mathbb{R}^3$ 为世界系待变换向量（求投影重力时取 $\mathbf{u} = \mathbf{g}_w = [0, 0, -1]^\top$），$\mathbf{t} \in \mathbb{R}^3$ 为中间叉积向量，$\times$ 为三维向量叉积；使用前须保证 $\lVert \mathbf{q} \rVert_2 \approx 1$。

```python
import numpy as np


def quat_rotate_inverse_wxyz(quat_wxyz: np.ndarray, vec_world: np.ndarray) -> np.ndarray:
    """零依赖逆旋转：将世界系 vec_world 映射至机身系，quat 严格为 [w, x, y, z]。"""
    q = np.asarray(quat_wxyz, dtype=np.float64)
    v = np.asarray(vec_world, dtype=np.float64)
    if q.shape != (4,) or v.shape != (3,):
        raise ValueError(f"Expected shapes (4,) and (3,), got {q.shape} and {v.shape}.")
    norm = float(np.linalg.norm(q))
    if not np.isfinite(norm) or norm < 1e-9:
        raise ValueError(f"Invalid quaternion norm: {norm}")
    w, xyz = q[0] / norm, q[1:4] / norm
    t = 2.0 * np.cross(-xyz, v)
    return v + w * t + np.cross(-xyz, t)
```

**（3）机体前向轴约定差异（`-Y` vs `+X`）**

- **Unitree Go2 / Pupper v3**：机身前方为局部 **`+X`**，左为 `+Y`，上为 `+Z`；
- **Petoi Quaddle**（[数字孪生建模](/docs/practices/quadruped/quaddle-mujoco/modeling)）：初始朝向的前方为世界 **`-Y`**，横向为 `X`，竖直向上为 `+Z`。移植步态奖励、导航方位角 `bearing` 或速度指令前务必显式核对前向轴，切勿直接套用 `+X` 前向代码。

**（4）真实契约案例：Pupper v3 对 `qvel[3:6]` 额外施加 $R^\top$ 旋转**

在 MuJoCo 中，`<freejoint>` 的 `data.qvel[0:3]` 是**世界系线速度**，而 `data.qvel[3:6]` 已经是**机身局部系角速度**（`simulation/runtime/go2.mjs:22` 与 `g1.mjs:32-34` 均直接读取 `data.qvel[3:6]`）。但本仓库归档的 Pupper v3 训练环境 `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/pupper_env.py:475` 实际执行了：

```python
ang_vel = rotation.T @ self.data.qvel[3:6]
```

即对本已处于机身系的角速度**额外施加了一次 $R^\top$ 旋转**。因为归档检查点 `pupper_ppo_8000000_steps.zip` 是在这一观测契约下训练收敛的，所以浏览器运行时 `simulation/runtime/pupper.mjs:23-24` 明确选择**忠实复现**该变换（调用 `local(data.qvel.slice(3, 6))`），而不是在部署端“自作主张修掉它”。

> **教训**：部署端唯一正确的标准是**与训练权重实际见到的观测变换严格一致**。任何时候如果确实想修正训练环境的坐标系 Bug，必须同步重训新检查点、重新导出 ONNX 并更新 `reference.json`，绝不能只改单边代码。

### 2.3 观测缩放、归一化烘焙、历史堆叠与状态重置 \{#obs-scaling-history}

同一张神经网络在部署端输出异常，常见根因是“忘了做或重复做了归一化”、历史滑动窗口顺序放反，或 `reset()` 漏清了循环状态。下表汇总本仓库四条真实链路的观测与导出契约：

| 平台与源码路径 | 归一化烘焙与 ONNX 规格 | 观测维度与显式缩放 | 历史堆叠 / 隐状态顺序 | 动作后处理 |
| :--- | :--- | :--- | :--- | :--- |
| **Unitree Go2**（`policy_onnx.py` + `deploy.yaml`） | **烘焙 `Sub` / `Div`**（`obs_mean`, `obs_std`）进图；`MatMul` + `Add` + `Elu(alpha=1.0)`；`opset 17`、`ir_version 10`、固定 `batch = 1` | `47` 维（`deploy.yaml` 中各项 `scale` 全为 `1.0`；`gait_phase` `period = 0.6`） | `history_length: 1`（单帧，含 12 维 `last_action`） | 原始输出乘 `0.25` 加 `default_joint_pos` |
| **Flamingo 两轮足**（`_OnnxPolicyExporter` + `4.onnx-and-sim2sim.md`） | **深拷贝融合 `EmpiricalNormalization`** 与 Actor MLP `[512, 256, 128]`（`ELU`）；`opset 11`、静态 `[1, D_actor] → [1, 8]` | `v1-ppo` 使用 `num_policy_stacks = 2` → **`59` 维**（`2 × 28 + 3` 指令）；`qd × 0.15`、`omega × 0.25`、`cmd_yaw × 0.25`、膝 `gear_ratio = -1.5` | **最新帧在前**：`[o_t, o_{t-1}, cmd]`，重置时未填满槽位**零填充** | `clip(-1, 1)`；腿目标 `× 1.0`，轮目标 `× 40.0` |
| **Pupper v3**（`export-pupper-web.py` + `pupper_env.py`） | **无观测归一化**（`provenance.json` 已明示）；手动构建 `Gemm(transB=1)` + `Tanh` + `Clip(-1, 1)`；`opset 17`、`ir_version 10`、`[1, 53] → [1, 12]` | `53` 维（48 基础 + 3 步态 one-hot + 2 相位），整体 `clip(-100, 100)`；无额外缩放乘数 | 单帧（含 12 维原始 `last_action`，注意**不是**滤波后的 `filtered`） | `clip(-1, 1)` → EMA 低通 `ACTION_FILTER_ALPHA = 0.5` → `default + 0.5 × filtered` 限位裁剪 |
| **Unitree G1 12-DoF**（`unitree-g1-web/config.json` + `g1.mjs`） | 无状态 LSTM ONNX（`127 KB`，`9` 组快照 `max_err = 1.19e-6`），显式接口 `(obs, h_in, c_in) → (action, h_out, c_out)` | `47` 维：`angVelScale = 0.25`、`cmdScale = [2.0, 2.0, 0.25]`、`dofPosScale = 1.0`、`dofVelScale = 0.05`、`period = 0.8` | `h, c` 形状均为 `[1, 1, 64]`（与 `H1` `41` 维、`H1-2` `47` 维共享 `g1.mjs`） | `default + 0.25 × action` |

> **关键细节警示**：Pupper v3 的 `pupper_env.py:336, 490` 喂回观测的是裁剪后的**原始 `last_action`**，而非经过低通滤波的 `filtered_action`；而真正送入 PD 位置目标的是 `filtered_action`。这类微小的状态口径差异一旦混用，多步闭环会迅速发散。

**全量重置清单（在构造第 0 帧观测前逐项执行）**：

- [ ] 调用 `mj_resetData(model, data)` 清空物理派生缓冲与外力项 `xfrc_applied`；
- [ ] 设置标称机身高度（如 Go2 `0.32 m`、Pupper `0.28 m`、G1 `0.793 m`）、单位四元数与默认关节角 `default_joint_pos`，并确保 `qvel` 归零；
- [ ] 清零 **`last_action`**（12 维或对应动作维）；
- [ ] 清零动作低通滤波状态 **`filtered`**（如 Pupper `EMA` 内部缓存）；
- [ ] 重置 **`ticks`**、**步态相位 `gait_phase`** 与当前指令 **`command`**（若启用历史帧堆叠，用零向量填满全部历史槽位）；
- [ ] 对于循环策略（LSTM），将显式隐状态 **`h` 与 `c`** 全部清零（参见 `simulation/runtime/g1.mjs:61-63`）；
- [ ] 若启用执行器通信延迟队列（见 §2.5），用 `default_joint_pos` 重新填满整个 **FIFO 延迟缓冲区**，避免携带上一回合残留的激进指令；
- [ ] **最后调用一次 `mj_forward(model, data)`** 更新 `xmat`、`xpos` 与传感器数据，再调用 `observation()` 拼装第 0 帧观测。

### 2.4 接触求解器、摩擦参数与闭链模型差异 \{#solver-friction}

即使关节顺序、四元数与缩放完全一致，不同物理引擎或同一引擎的不同场景 XML 参数仍会带来可观的接触动力学偏差。**NVIDIA PhysX 5**（Isaac Lab）采用 GPU 时间高斯-赛德尔（TGS）刚体与接触求解器；而 **MuJoCo** 采用广义坐标下的凸优化软接触求解器（由 `cone`、`impratio`、`condim`、`solref`、`solimp` 控制）。

本仓库内典型场景与训练模型的真实求解/摩擦参数对照如下：

| 模型 / 场景文件 | 求解器 / 积分器选项 | 碰撞体与摩擦参数 | 关节附加动力学 | 特殊机构 / 版本说明 |
| :--- | :--- | :--- | :--- | :--- |
| **Go2 训练模型**（`go2_constants.py` `FULL_COLLISION`） | `SIM_TIMESTEP = 0.005`，`iterations = 10`，`ls_iterations = 20` | 足端 `condim = 3`、`priority = 1`、`friction = (0.6,)`、`solimp = (0.9, 0.95, 0.023)`；非足端 `condim = 1` | `hip/thigh` `armature = 0.01`，`calf` `armature = 0.02` | 训练按 `go2.xml` 组装，刻意不复用 `scene_go2.xml` |
| **Go2 官方场景**（`scene_go2.xml`） | `cone="elliptic"`、`impratio="100"` | 默认 geom `condim="1"`、`friction="0.4"`、`margin="0.001"`；足端 `priority="1"`、`condim="6"`、`friction="0.4 0.02 0.01"` | 默认 `damping="0.1"`、`armature="0.01"`、`frictionloss="0.2"` | `<motor>` 限幅 `hip/thigh ±23.7`、`calf ±45.43` |
| **Pupper v3**（`pupper_v3.xml`） | `cone="elliptic"`、`impratio="100"` | 碰撞 geom `condim="6"`、`solimp="0.015 1 0.015"`、`friction="0.8 0.02 0.01"` | `armature="0.0016"`、`damping="0.01"`、`frictionloss="0.01"` | 默认 `<general>` 位置伺服 `biasprm` 运行时会被覆盖（见 §2.5） |
| **Petoi Quaddle**（`quaddle-mujoco/models/scene.xml`） | `timestep="0.001"`、`integrator="implicitfast"`、`iterations="80"`、`tolerance="1e-10"` | 地面 `ground` `friction="0.8 0.002 0.0001"`；轮足接触网格 `friction="0.8 0.001 0.0001"` | 被动扭簧近似弹性支撑 | `<equality><connect>` 闭链约束 + 滚轮接触机制 |

**Quaddle 闭链与 MuJoCo 小版本敏感性案例**：
- **接触保真度决定欠驱动上限**：在 Petoi Quaddle 上，早期球足端上限仅约 **`14 mm/s`**；引入定向滚轮接触机制后，前向稳态步速提升至 **`70–113 mm/s`**（详见 [Quaddle 第 1 章](/docs/practices/quadruped/quaddle-mujoco/modeling#mechanism)）。
- **闭链四连杆约束**：标准 URDF 无法表达闭环连杆，`models/scene.xml` 使用四条 `<equality><connect ... solref="0.004 1" solimp="0.99 0.999 0.0001" />` 将平行四连杆闭合，闭环残差控制在 `< 2 mm`。
- **MuJoCo 版本敏感性**：网页运行 `@mujoco/mujoco@3.16.0` WebAssembly，本地 Python RL/Harness 已在 `3.16.0` 验证，而早期 GPU VLA 工作台曾在 `3.8.1` 运行。确定性接触仿真对小版本数值敏感，归档复现时务必同步记录 MuJoCo 版本与 `models/scene.xml` SHA-256（`10d1990f12c2dc79b739b67203422ff8a0090a01e424dacf780b9a03d6015b83`，见 [附录 C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes)）。

**真实稳态跟踪对照：Go2 MJX → 官方 `unitree_mujoco` 栈**

使用同一份检查点在两边实测（去除前 2 秒瞬态后的稳态均值，来源：[Go2 Sim2Sim 实测分析](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results)）：

| 指令段 | 目标指令 | MJX 训练环境内 | 官方栈 Sim2Sim | 衰减与归因说明 |
| :--- | :--- | :---: | :---: | :--- |
| 前进 | `vx = 1.0 m/s` | `0.93` | `0.85` | 迁移良好 |
| 横移 | `vy = 0.4 m/s` | `0.30` | `0.18` | 约减半；受 `scene_go2.xml` 全碰撞、摩擦/求解器参数与 1 kHz PD 路径影响 |
| 原地转 | `wz = 0.8 rad/s` | `0.81` | `0.41` | 约减半；另存在已知语义差异——训练偏航由航向伺服生成，官方栈直接将摇杆作为原始 `wz` |

### 2.5 控制周期、执行器路径与离散 FIFO 延迟模型 \{#actuator-latency}

控制节拍与执行器实现方式决定了电机实际输出的力矩包络。切勿把 XML 里的 `<position>` / `<general>` 位置伺服与 `<motor>` + 外部显式 PD 混为一谈：

| 平台 | 物理步长 `dt` | `decimation` / `frame_skip` | 策略频率 | 执行器实现与 `kp / kd` / 缩放 |
| :--- | :---: | :---: | :---: | :--- |
| **Unitree Go2**（`go2.mjs` / `deploy.yaml`） | `0.005 s` | `4` | `50 Hz` | `<motor>` + 外部 PD：`kp = [20, 20, 40]`、`kd = [1, 1, 2]`、`action_scale = 0.25`、`ctrlrange` 裁剪 |
| **Flamingo 两轮足**（`4.onnx-and-sim2sim.md`） | `0.005 s` | `4` | `50 Hz` | `<motor>` + 混合 PD：髋/肩 `100/1.5`、膝 `120/1.5`（含 `gear_ratio = -1.5`）、轮 `kd_w = 0.7` |
| **Pupper v3**（`pupper_env.py` / `pupper.mjs`） | `0.004 s` | `5` | `50 Hz` | 仿射 `<general>` 位置伺服：XML 默认 `biasprm="0 -5.0 -0.1"`，运行时**覆写**为 `kp = 5.0`、`kd = 0.25`、`action_scale = 0.5` |
| **Unitree G1 12-DoF**（`g1.mjs` / `config.json`） | `0.002 s` | `10` | `50 Hz` | `<motor>` + 外部 PD：髋 `100/2`、膝 `150/4`、踝 `40/2`、`action_scale = 0.25` |
| **Petoi Quaddle**（`models/scene.xml`） | `0.001 s` | —（技能/残差驱动） | `50–100 Hz` | 位置执行器：`kp = 0.15`、`kv = 0.006`、`±0.245 N·m` 力矩限幅 |

显式力矩环 PD 控制律如式 $\eqref{eq:pd-law}$ 所示（与 `simulation/runtime/go2.mjs:53-54`、`g1.mjs:90-94` 一致）：

$$
\begin{equation}\label{eq:pd-law}
\tau_i = \operatorname{clip}\!\Bigl(K_{p,i}\bigl(q_{\mathrm{des},i} - q_i\bigr) - K_{d,i}\,\dot{q}_i,\;\tau_{\min,i},\;\tau_{\max,i}\Bigr),
\qquad q_{\mathrm{des},i} = q_{\mathrm{default},i} + s_i\,a_i
\end{equation}
$$

其中 $i$ 为执行器索引，$K_{p,i}$、$K_{d,i}$ 为刚度与阻尼系数，$q_i$、$\dot{q}_i$ 为当前关节位置与速度，$s_i$ 为动作缩放系数，$a_i$ 为策略动作输出（Pupper v3 先经过裁剪与 EMA 滤波再乘缩放并做软硬限位钳位），$[\tau_{\min,i}, \tau_{\max,i}]$ 对应 XML 的 `ctrlrange` 或 `forcerange`。

**离散 FIFO 环形缓冲延迟模型**

真机与跨进程 DDS 通信存在不可忽略的控制延迟。在 `50 Hz` 离散控制循环中，可用深度为 $d + 1$ 的先进先出（FIFO）队列模拟整数步延迟，如式 $\eqref{eq:fifo-delay}$ 所示：

$$
\begin{equation}\label{eq:fifo-delay}
\mathbf{u}_{\mathrm{eff}}[k] = \mathbf{u}_{\mathrm{cmd}}[k - d],
\qquad d \in \mathbb{Z}_{\ge 0},
\qquad T_{\mathrm{lat}} = d \cdot \Delta t_{\mathrm{ctrl}}
\end{equation}
$$

符号定义与重置语义：
- $k \in \mathbb{Z}_{\ge 0}$：离散控制步索引；
- $d$：延迟步数（在 $\Delta t_{\mathrm{ctrl}} = 0.02\text{ s}$ 下，`d = 0, 1, 2` 分别对应 `0, 20, 40 ms`）；
- $\mathbf{u}_{\mathrm{cmd}}[k] \in \mathbb{R}^{n}$：第 $k$ 步控制器刚算出的原始关节目标向量（$n$ 为受控关节数）；
- $\mathbf{u}_{\mathrm{eff}}[k] \in \mathbb{R}^{n}$：第 $k$ 步内环 PD 实际执行的滞后目标向量；
- **重置语义**：队列容量固定为 $L = d + 1$；每次 `reset()` 必须用标称站姿 $\mathbf{q}_{\mathrm{default}}$ 填满全部 $d + 1$ 个槽位，即等价于规定 $\mathbf{u}_{\mathrm{cmd}}[-d] = \dots = \mathbf{u}_{\mathrm{cmd}}[-1] = \mathbf{q}_{\mathrm{default}}$。每步先入队 $\mathbf{u}_{\mathrm{cmd}}[k]$ 再读取队首槽位作为 $\mathbf{u}_{\mathrm{eff}}[k]$。

**纯仿真延迟消融证据（`servo-gait-cmaes`，尚未上真机）**

以下数据引自本仓库 [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation)（Pupper v3，MuJoCo `3.7.0`，`8 s` 回合，仅注入控制延迟单一因素，**纯仿真实验，未在实体四足硬件验证**）：

| 控制器 | `0 ms`（`d = 0`） | `20 ms`（`d = 1`） | `40 ms`（`d = 2`） |
| :--- | :---: | :---: | :---: |
| **`ideal_cmaes`（纯理想高速 `2.10 Hz`）** | `+8.73 m`（稳） | `+5.57 m`（稳） | **`+2.39 m`（`3.90 s` 摔倒）** |
| **`robust_cmaes`（扰动感知 `1.52 Hz`）** | `+4.68 m`（稳） | `+4.44 m`（稳） | **`+4.43 m`（稳）** |

仅 `2` 帧（`40 ms`）通信延迟就足以让零延迟环境下狂奔 `+8.73 m` 的激进步态提前摔倒。如果真机实测环路延迟逼近或超过 `20–40 ms`（分段打点法见 [Sim2Real 指南 §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)），应在训练阶段显式注入同量级 FIFO 延迟随机化；如需先在纯 CPU 上动手辨识执行器惯量/阻尼/摩擦与离散纯滞后 `d_ticks`（含 ZOH 中点对齐与欠激励告警），可直接运行 [单关节执行器系统辨识（SysID）沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox)。

下面是一个参照 `codes/practices/quadruped/servo-gait-cmaes/servo_model.py:277-321` 编写的纯 Python 概念性延迟队列辅助类（含防御性参数校验）：

```python
from collections import deque
import numpy as np


class DiscreteDelayQueue:
    """离散控制步 FIFO 延迟队列（参考概念实现，容量 = delay_steps + 1）。"""

    def __init__(self, delay_steps: int, fill_value: np.ndarray) -> None:
        if isinstance(delay_steps, bool) or not isinstance(delay_steps, int):
            raise TypeError("delay_steps must be a non-negative integer.")
        if delay_steps < 0:
            raise ValueError(f"delay_steps must be >= 0, got {delay_steps}.")
        init = self._validate_vec(fill_value, expected_shape=None)
        self._delay_steps = delay_steps
        self._shape = init.shape
        self._buffer: deque[np.ndarray] = deque(maxlen=delay_steps + 1)
        self.reset(init)

    @staticmethod
    def _validate_vec(vec: np.ndarray, expected_shape: tuple[int, ...] | None) -> np.ndarray:
        arr = np.asarray(vec, dtype=np.float64)
        if arr.ndim != 1 or arr.size == 0:
            raise ValueError(f"Expected non-empty 1D array, got shape {arr.shape}.")
        if expected_shape is not None and arr.shape != expected_shape:
            raise ValueError(f"Expected shape {expected_shape}, got {arr.shape}.")
        if not np.all(np.isfinite(arr)):
            raise ValueError("Command vector contains NaN or Inf.")
        return arr.copy()

    def reset(self, fill_value: np.ndarray) -> None:
        """用标称安全姿态（如 default_joint_pos）填满全部 d + 1 个槽位。"""
        init = self._validate_vec(fill_value, self._shape)
        self._buffer.clear()
        for _ in range(self._delay_steps + 1):
            self._buffer.append(init.copy())

    def push_and_pop(self, cmd: np.ndarray) -> np.ndarray:
        """推入当前步指令 u_cmd[k]，返回生效的滞后指令 u_eff[k] = u_cmd[k - d]。"""
        validated = self._validate_vec(cmd, self._shape)
        self._buffer.append(validated)
        return self._buffer[0].copy()
```

### 2.6 三层数值校验体系与逐帧分歧定位脚本 \{#onnx-parity-script}

在投入时间调物理参数或录视频前，按以下**三层校验漏斗**从快到慢收敛，能把 90% 的工程 Bug 精准拦截在起跑线：

| 校验层级 | 输入构造与对齐对象 | 验收阈值 | 失败时的直接排查结论 |
| :--- | :--- | :---: | :--- |
| **Layer 1 · 静态 ONNX 数值合同** | 256 组按 $\mathcal{N}(\boldsymbol{\mu}, \operatorname{diag}(\boldsymbol{\sigma}^2))$ 采样覆盖 $\pm 3\sigma$ 的观测（无归一化时用 $\mathcal{N}(0, I)$），对比训练框架与 ORT | $\max \lvert \mathbf{a}_{\mathrm{ref}} - \mathbf{a}_{\mathrm{onnx}} \rvert < 10^{-5}$ | 算子不兼容、缺失 `Sub`/`Div` 或 `Clip` 层、权重精度/激活函数错配、静态 `batch` 维度错位 |
| **Layer 2 · 多航向物理 fixture** | `reference.json` 固化多组**非零偏航角**快照（如 Pupper `yaw = 0, 0.7, -0.4 rad`）含 `qpos/qvel/cmd/[last_action, h, c]`，运行 `mj_forward` 逐项比对 `obs` 与 `action` | 两者均 $< 10^{-5}$ | 关节序错位、四元数 `wxyz/xyzw` 错位、$R$ 与 $R^\top$ 转置反了、额外旋转/缩放契约不符（如 §2.2 Pupper 案例） |
| **Layer 3 · 闭环 rollout 逐帧 diff** | 从统一重置态起步逐控制步记录 `(obs, action, qpos, qvel)`，定位首个超阈值分歧帧 **$t_{\mathrm{div}}$** | 按阶段设容差（例：`obs`/`act` 首帧 `< 1e-5`） | **$t_{\mathrm{div}} = 0$** → 查重置/初态/隐状态清零；**首次触地时刻发散** → 查求解器/摩擦/接触体；**数周期后指数漂移** → 查 PD 增益、`decimation`、FIFO 延迟或 MuJoCo 小版本 |

本仓库已落地 Layer 1/2 范例：Go2 `policy_onnx.py:149-160`（`seed=0`，$\mu \pm 3\sigma$ 256 样本）、Pupper `scripts/export-pupper-web.py:51-71`（`seed=42`，256 样本 + 3 组多航向 fixture，归档误差 `1.5497e-06`）以及 Unitree G1 `check-simulation-models.mjs:99-112`（9 组快照校验 `obs`/`hIn`/`cIn`/`action`，归档误差 `1.19e-6`）。

以下为基于 NumPy / ONNX Runtime 的**三层通用校验脚本骨架**（仅作流程模板演示，未在本地连接外部训练框架执行）：

```python
from __future__ import annotations
import json
from pathlib import Path
from typing import Callable

import numpy as np
import onnxruntime as ort


def verify_three_layer_parity(
    onnx_path: Path,
    ref_infer_fn: Callable[[np.ndarray], np.ndarray],
    obs_mean: np.ndarray | None = None,
    obs_std: np.ndarray | None = None,
    fixtures_path: Path | None = None,
    build_obs_fn: Callable[[dict], np.ndarray] | None = None,
    ref_trace: dict[str, np.ndarray] | None = None,
    target_trace: dict[str, np.ndarray] | None = None,
    tol_static: float = 1e-5,
    tol_rollout: float = 1e-3,
    seed: int = 0,
) -> dict[str, float | int | None]:
    """三层校验骨架：静态随机合同 -> 多航向 fixture -> 闭环首个分歧帧 t_div。"""
    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    in_name = session.get_inputs()[0].name
    obs_dim = int(session.get_inputs()[0].shape[1])

    # Layer 1: 静态 batch=1 数值合同 (覆盖 mean ± 3*std)
    rng = np.random.default_rng(seed)
    mu = np.zeros(obs_dim, dtype=np.float32) if obs_mean is None else np.asarray(obs_mean, dtype=np.float32)
    sd = np.ones(obs_dim, dtype=np.float32) if obs_std is None else np.asarray(obs_std, dtype=np.float32)
    samples = (mu + sd * rng.standard_normal((256, obs_dim))).astype(np.float32)
    onnx_out = np.vstack([session.run(None, {in_name: row[None, :]})[0] for row in samples])
    ref_out = np.asarray(ref_infer_fn(samples), dtype=np.float32)
    if not (np.all(np.isfinite(onnx_out)) and np.all(np.isfinite(ref_out))):
        raise ValueError("Layer 1 output contains NaN or Inf.")
    max_static_err = float(np.max(np.abs(ref_out - onnx_out)))
    if max_static_err >= tol_static:
        raise AssertionError(f"Layer 1 contract failed: max_err={max_static_err:.2e} >= {tol_static:.2e}")

    # Layer 2: 多航向物理 fixture 对齐
    max_obs_err, max_act_err = 0.0, 0.0
    if fixtures_path is not None and build_obs_fn is not None:
        fixtures = json.loads(fixtures_path.read_text(encoding="utf-8"))
        for idx, fx in enumerate(fixtures):
            obs = np.asarray(build_obs_fn(fx), dtype=np.float32)
            ref_obs = np.asarray(fx["observation"], dtype=np.float32)
            ref_act = np.asarray(fx["action"], dtype=np.float32)
            obs_err = float(np.max(np.abs(obs - ref_obs)))
            act = session.run(None, {in_name: obs[None, :]})[0][0]
            act_err = float(np.max(np.abs(act - ref_act)))
            max_obs_err = max(max_obs_err, obs_err)
            max_act_err = max(max_act_err, act_err)
            if obs_err >= tol_static or act_err >= tol_static:
                raise AssertionError(
                    f"Layer 2 fixture[{idx}] mismatch: obs_err={obs_err:.2e}, act_err={act_err:.2e}"
                )

    # Layer 3: 闭环逐帧 diff 定位首个分歧帧 t_div
    first_div_tick: int | None = None
    if ref_trace is not None and target_trace is not None:
        keys = ("obs", "action", "qpos", "qvel")
        steps = min(len(ref_trace["obs"]), len(target_trace["obs"]))
        for k in range(steps):
            errs = {key: float(np.max(np.abs(ref_trace[key][k] - target_trace[key][k]))) for key in keys}
            if any(v >= tol_rollout for v in errs.values()):
                first_div_tick = k
                break

    return {
        "max_static_err": max_static_err,
        "max_fixture_obs_err": max_obs_err,
        "max_fixture_act_err": max_act_err,
        "first_div_tick": first_div_tick,
    }
```

## 3. 自动化 Sim2Sim 验收标准 \{#acceptance}

一份合格的 Sim2Sim 验收不应只看一段演示视频，建议固化成覆盖多方向指令与扰动的自动化回归脚本。下表对照本仓库 `scripts/check-simulation.mjs`（Go2，每指令 300 步 / 6 s，共 1500 次推理）与 `scripts/check-simulation-models.mjs`（Pupper v3 每指令 500 步 / 10 s，G1/H1/H1-2 每指令 300 步 / 6 s）的真实 CI 断言：

| 测试工况 | 核心验收项 | Go2 WASM 脚本阈值（`check-simulation.mjs`） | Pupper v3 / G1 参考阈值（`check-simulation-models.mjs`） |
| :--- | :--- | :--- | :--- |
| **直行前进** | 稳定推进、无摔倒、无 `NaN`、零外加作弊力 `xfrc_applied == 0` | `vx = +0.6`：`x > 1.0 m`，`z > 0.18 m`，`R_zz > 0.80` | Pupper `vx = +0.4`：`x > 1.0 m`，`z > 0.12 m`，`R_zz > 0.86`；G1 `vx = +0.5`：`x > 1.5 m`，`R_zz > 0.95` |
| **倒退** | 负向稳定位移、姿态不后仰倾覆 | `vx = -0.3`：`x < -0.4 m`，`R_zz > 0.80` | Pupper `vx = -0.2`：`x < -0.5 m`；G1 `vx = -0.2`：`x < -0.5 m` |
| **侧向横移** | 横向有效移动、不原地打转 | `vy = +0.3`：`y > 0.3 m`，`R_zz > 0.80` | Pupper `vy = +0.2`：`y > 0.5 m`；G1 `vy = +0.2`：`y > 0.4 m` |
| **原地转向** | 偏航四元数分量明显变化、机身直立 | `wz = +0.6`：`abs(qpos[6]) > 0.30`，`R_zz > 0.80` | Pupper `wz = +0.4`：`abs(qpos[6]) > 0.30`；G1 `wz = +0.5`：`max abs(qpos[6]) > 0.40` |
| **零速站立** | 站姿稳定、低漂移、重置后状态全清零 | `[0, 0, 0]`：水平漂移 `< 0.10 m`，`last_action` 为全 0 | Pupper 漂移 `< 0.25 m`；G1 漂移 `< 0.30 m` 且 `h, c` 重置全 0 |
| **外力推撞扰动** | 施加瞬时速度冲量后维持直立并恢复推进 | —（可参考 [在线仿真实验室](/simulation) `P` 键推撞） | G1 / H1 / H1-2：行进中注入 `qvel[1] += 0.55 m/s`，恢复期 `R_zz > 0.90` |

在仓库根目录运行内置跨引擎自动化校验（覆盖 Go2、Pupper v3、G1、H1、H1-2、MicroDuck 及 Worker 通信检查）：

```bash
npm run check:simulation
```

## 4. 下一步与站内关联入口 \{#next}

- **进入真机部署**：完成跨引擎验证后，前往 [四足 Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder) 执行关节零位核查、延迟打点与安全上机，或先用纯 CPU 零依赖的 [SysID 执行器辨识沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) 掌握惯量/阻尼/摩擦与纯滞后辨识。
- **单因素压测执行器缺陷**：无需 GPU，直接运行 [CPU 步态搜索与执行器扰动压测](/docs/practices/quadruped/servo-gait-cmaes/)，对照扭矩-转速衰减、0/20/40 ms 延迟、背隙与电池压降。
- **端到端跨引擎实战教程**：[Unitree Go2 MJX → 官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) · [Flamingo Isaac Lab → MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) · [Unitree G1 Sim2Sim 与浏览器 LSTM 部署](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)。
- **闭链与真机系统辨识专题**：[Petoi Quaddle 数字孪生建模](/docs/practices/quadruped/quaddle-mujoco/modeling) · [Quaddle 物理硬边界与版本差异](/docs/practices/quadruped/quaddle-mujoco/physical-limits) · [Quaddle 系统辨识与四级验收](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)。
- **兄弟专题与交互验证**：[人形动作跟踪与全身控制](/docs/practices/humanoid/motion-tracking/placeholder) · [在线仿真实验室](/simulation)（零配置浏览器体验 Go2 / Pupper v3 / G1 / Quaddle）。
- **跨层排障总览**：[具身策略调试与失效诊断实战手册（Sim2Real 突然失稳、契约错位与供电热边界）](/docs/overview/embodied-debugging-playbook#sim2real-instability)。
