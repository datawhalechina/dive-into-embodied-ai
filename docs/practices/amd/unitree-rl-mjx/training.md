---
title: 2. 训练 Go2 速度策略
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "使用 MuJoCo MJX 与 JAX 在单张 AMD 或 NVIDIA GPU 上完成 Unitree Go2 平地速度跟踪策略的冒烟训练、完整训练、配置映射与离线渲染。"
---

# 2. 训练 Go2 速度策略

本章训练 Go2 平地速度跟踪任务：物理仿真步长 `0.005 s`（200 Hz），`decimation=4` 对应策略控制频率 **`50 Hz`**（`0.02 s`），每回合 `1000` 步（`20 s`）。Actor 接收 7 项本体与命令观测（共 47 维：`base_ang_vel` 3、`projected_gravity` 3、`command` 3、`phase` 2、`joint_pos` 12、`joint_vel` 12、`actions` 12），Critic 在此基础上额外拼接特权观测（`base_lin_vel` 3 与四足高度、腾空时间、接触标记、接触力 24，合计 74 维），输出 12 个关节的位置目标。奖励与课程移植自 `unitree_rl_mjlab@1425b15f`，算法原理见 [PPO 算法基础](/docs/foundations/rl-for-robotics/ppo)。

所有命令默认在 `codes/practices/amd/unitree-rl-mjx/` 目录下运行。

## 冒烟训练 \{#smoke-training}

先用约 4000 万步确认整条链路（ROCm 机器必须携带 [上一节](./environment-setup#rdna4-constraints) 的 `XLA_FLAGS`）：

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --num-timesteps 41943040 --out-dir runs/go2-smoke
```

训练过程中每个评估点打印一行 `steps reward`；奖励应从负值起步（归档 `seed0` 初始约 `-10.68`）、数百万步内转正并持续上升（4000 万步时约 `40+`）。作为参考，归档的一代 ROCm 7.2.4 探针运行中，2000 万步（`train-go2-r9700-smoke-seed0`）耗时 `1,119.8 s`（约 18.7 分钟），4000 万步（`train-go2-r9700-40M-vram-seed0`）耗时 `1,710.5 s`（约 28.5 分钟，A40 为 `1,331.1 s`）。

## 完整训练与两代软件栈对比 \{#full-training}

不带 `--num-timesteps` 即训练公开预算 **`10001 × 4096 × 24 = 983,138,304` 步**（因 `brax` 对齐外层评估周期，归档日志实际终步为 `984,317,952`）：

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --out-dir runs/go2-full
```

### 两代软件栈耗时与评估口径对比 \{#stack-comparison}

阅读基准时必须区分两种评估指标：**训练循环内 `eval/episode_reward`**（写入 `metrics.jsonl`）与 **32 回合确定性留出评估 `eval.json`**（由 `benchmarks/eval_policy.py` 以 `seed_base=10000` 运行，冻结阈值基于 A40 `seed0` 设定：`lin_vel_error_mean ≤ 0.278`、`ang_vel_error_mean ≤ 0.0875`、`survival_rate ≥ 0.95`、`air_time_cv ≤ 0.333`、`episode_return_mean ≥ 52.9`）。

| 软件栈 / 归档标识 | 系统与 JAX | 墙钟时间 | 稳态吞吐 | `metrics.jsonl` 终值 | `eval.json` 32 回合留出 |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **ROCm 7.2.4｜R9700**（`seed0`） | Ubuntu 24.04，`jax==0.11.0` | `28,285.8 s`（约 **7.86 h**） | `35.3k steps/s` | `51.20` | **`58.81`**，`lin=0.2260`，`ang=0.0749`，存活 `1.0` |
| **ROCm 7.2.4｜R9700**（三 seed 均值） | 同上（`seed0..2`） | `28,326.2 s`（训练 `27,897.2 s` / 评估 `391.8 s`） | `35.2k steps/s` | — | 全部通过冻结阈值（`lin=0.2163–0.2260`，`return=58.77–58.81`） |
| **CUDA 12｜A40**（`seed0`） | `jax==0.11.0` | `21,117.8 s`（约 **5.87 h**） | `47.2k steps/s` | `51.34` | **`58.82`**，`lin=0.2220`，`ang=0.0700`，存活 `1.0` |
| **CUDA 12｜A40**（三 seed 均值） | 同上（`seed0..2`） | `19,664.3 s`（训练 `19,144.0 s` / 评估 `461.1 s`） | `51.4k steps/s` | — | 全部通过冻结阈值（`lin=0.2220–0.2294`，`return=58.75–58.82`） |
| **ROCm 10.1.0｜R9700**（短预算） | Ubuntu 26.04.1 LTS，`jax==0.11.1+rocm10.1.0` | `835.7 s`（`22,413,312` 步） | 约 `58.3k steps/s` | `39.80`（回合长 `972.5`） | 未归档 `eval.json`（ONNX 误差 `1.13e-6`） |
| **ROCm 10.2.0｜R9700**（完整预算） | Ubuntu 26.04.1 LTS，`jax==0.11.2+rocm10.2.0` | **`16,136 s`**（约 **4.48 h**） | **`62.4k steps/s`**（相对 7.2.4 提速 **1.76×**） | **`51.20`**（回合长 `1000`） | 未归档 `eval.json`（ONNX 误差 `1.91e-6`） |

**为什么二代 ROCm 提速显著？** 根据 `benchmarks/results/2026-08-10-walltime-decomposition.json` 的 4096 并行拆解，一代 ROCm 7.2.4 上每环境步 `28.37 µs` 中有 **`86.3%`**（`24.48 µs`）消耗在 **MJX rollout**，learner 与 wrapper 仅占 `3.89 µs`（A40 上 rollout 占 `60.8%`，`11.83 µs` / `19.45 µs`）。因此升级 ROCm 10.2.0 + `jax==0.11.2` 对物理步进核的加速直接转化为端到端墙钟下降。

**约 4.9 亿步处的预期回落**：在归档 `train-go2-r9700-full-seed0/metrics.jsonl` 中，回报于 `466,255,872` 步达到 `53.37`（`action_rate_l2=-165.52`，`is_terminated=0.0`），在 `518,062,080` 步短暂回落至 `47.45`（`action_rate_l2=-298.15`，`is_terminated=-1.56`），随后于 `569,868,288` 步恢复至 `50.31` 并在终步收敛至 `51.20`（A40 `seed0` 同步呈现 `53.45 → 48.07 → 50.17 → 51.34`）。注：当前源码 `go2_velocity_flat.py` 将 `info["episode_length_buf"]` 传入 `_resample_command` 以查询 `velocity_env_cfg.py` 的 `velocity_stages`（阈值 `5000 × 24 = 120,000`），阅读源码时请区分“历史归档曲线中的 4.9 亿步回落节点”与“单回合局部步数计数器传入方式”，复现实验时以 `metrics.jsonl` 中 `eval/avg_episode_length` 是否回稳至 `1000` 为判据。

## `rsl_rl ↔ brax` 核心 PPO 配置映射 \{#ppo-config-mapping}

下表严格对应 `src/unitree_rl_mjx/tasks/velocity/config/go2/rl_cfg.py` 中的 `unitree_go2_ppo_cfg()`：

| `rsl_rl` 参数名 | `brax` 参数名 | 设定值 |
| :--- | :--- | :--- |
| `actor/critic hidden_dims` | `{policy,value}_hidden_layer_sizes` | `(512, 256, 128)` |
| `activation elu` | `activation` | `linen.elu` |
| `obs_normalization` | `normalize_observations` | `True` |
| `GaussianDistribution` | `distribution_type` | `"normal"` |
| `init_std 1.0 (scalar)` | `init_noise_std` / `noise_std_type` | `1.0` / `"scalar"` |
| `value_loss_coef` | `vf_loss_coefficient` | `1.0` |
| `use_clipped_value_loss` | `clipping_epsilon_value` | `0.2`（与策略相同） |
| `clip_param` | `clipping_epsilon` | `0.2` |
| `entropy_coef` | `entropy_cost` | `0.01` |
| `num_learning_epochs` | `num_updates_per_batch` | `5` |
| `num_mini_batches` | `num_minibatches` | `4` |
| `learning_rate (adaptive)` | `learning_rate` + `ADAPTIVE_KL` | 初始 `1.0e-3`（KL 超出目标 2 倍时 `/1.5`，低于一半时 `×1.5`，钳位 `[1e-5, 1e-2]`） |
| `desired_kl` | `desired_kl` | `0.01` |
| `gamma` | `discounting` | `0.99` |
| `lam` | `gae_lambda` | `0.95` |
| `max_grad_norm` | `max_grad_norm` | `1.0` |
| `num_steps_per_env` | `unroll_length` | `24` |
| `num_envs` | `num_envs` / `batch_size` | `4096` / `1024` |
| `max_iterations 10001` | `num_timesteps` | `10001 * 4096 * 24`（`983,138,304`） |
| `timeout bootstrap (rsl_rl)` | `bootstrap_on_timeout` | `True` |

框架语义差异：`brax` 按**整环境轨迹**组织小批量（`batch_size` 个环境 × `unroll_length` 步），而 `rsl_rl` 对单条转移随机打乱，这是 `brax` 的不可配约定。此外 `episode_length: 1000`、`reward_scaling: 1.0`、`num_evals: 20` 仅作为训练与日志节拍参数存在于 `brax` 配置中。

## 训练链路与底层绕过机制 \{#training-pipeline}

`src/unitree_rl_mjx/train/go2_velocity.py` 在导入 `brax` 前后注入了三个**依赖缺陷绕过补丁**，并在环境外层补齐了超时自举字段映射。下图呈现完整训练数据流：

```mermaid
flowchart TB
    subgraph PATCHES["依赖与 gfx1201 绕过层 (go2_velocity.py)"]
        P1["_device_put_replicated (用 NamedSharding 补齐 JAX 0.11 移除的 API)"]
        P2["_safe_permutation (n 在 4096 至 32768 之间填充 0xFFFFFFFF 走 hipCUB)"]
        P3["_assert_replicated_unless_trivial (单卡跳过误判的 pmap 相等校验)"]
    end

    subgraph WRAP["环境与超时映射"]
        ENV["Go2VelocityFlat (物理 200 Hz / 控制 50 Hz / 域随机化)"]
        BW["wrapper.wrap_for_brax_training"]
        TO["_TimeoutFromTruncation (truncation -> info.time_out)"]
        ENV --> BW --> TO
    end

    subgraph LOOP["brax PPO 编译循环"]
        PPO["ppo_train.train (4096 并行 / unroll=24 / ADAPTIVE_KL)"]
        EVAL["定期 eval (写入 metrics.jsonl)"]
        PPO --> EVAL
    end

    subgraph SAVE["落盘与离线轨迹"]
        BIN["params.bin (brax_model.save_params)"]
        TRJ["trajectory.npz (_eval_trajectory 确定性评估)"]
        MAN["run.json (后端 / 设备 / XLA_FLAGS / 墙钟)"]
    end

    P1 --> PPO
    P2 --> PPO
    P3 --> PPO
    TO --> PPO
    PPO --> BIN
    BIN --> TRJ
    TRJ --> MAN
```

这三个补丁均对应可复现的实测证据：

1. **`_device_put_replicated`**：`jax==0.11.0` 移除了 `jax.device_put_replicated`，而 `brax 0.14.2` 的 `ppo.train` 仍在调用它，故使用 `Mesh` + `NamedSharding` 补齐等价语义。
2. **`_safe_permutation`**：根据 `benchmarks/results/2026-08-08-sort-defect-rocm-r9700.json`（每点 16 次试验），`gfx1201` 在 `n = 2048 / 3072 / 4096` 均 `0/16` 失败，但在 **`n = 4608`** 开始出现 `2/16` 失败、**`n = 12288`** 达 `9/16` 失败、**`n = 16384`** 的 `perm_index` / `perm_array` 更达 **`16/16` 失败**（输出重复与丢失元素）。`_safe_permutation` 对 `4096 < n < 32768` 的键拼接 `uint32(0xFFFFFFFF)` 哨兵至 `32768` 后走稳定的 `hipCUB` `argsort` 并截断 `[:n]`。
3. **`_assert_replicated_unless_trivial`**：单卡（`local_device_count() == 1`）上的复制关系平凡成立，而内置 `pmap` 相等校验会在 `gfx1201` 栈误判，多卡场景仍保留原始校验。
4. **`_TimeoutFromTruncation`**：`mujoco_playground` 的 episode wrapper 在 `info["truncation"]` 给出超时截断标记，而 `brax` PPO 开启 `bootstrap_on_timeout=True` 时读取 `info["time_out"]`，包装器负责字段桥接以免误把 20 s 截断当成跌倒。

## 输出文件 \{#outputs}

`--out-dir` 下会生成 4 个核心文件：

| 文件 | 内容 |
| :--- | :--- |
| `metrics.jsonl` | 逐评估点的回报、分项奖励、KL、学习率与训练吞吐（JSON Lines） |
| `params.bin` | 训练完成的策略参数（Brax 格式，下一节用于导出 ONNX） |
| `trajectory.npz` | 训练结束后一条确定性评估轨迹的 `qpos` 序列 |
| `run.json` | 运行清单：后端、设备、JAX/MuJoCo 版本、`XLA_FLAGS`、墙钟与随机种子 |

## 绘制训练曲线与留出评估 \{#plot-curve}

```python
import json
import matplotlib.pyplot as plt

rows = [json.loads(line) for line in open("runs/go2-smoke/metrics.jsonl")]
steps = [r["step"] for r in rows if "eval/episode_reward" in r]
reward = [r["eval/episode_reward"] for r in rows if "eval/episode_reward" in r]
plt.plot(steps, reward)
plt.xlabel("environment steps")
plt.ylabel("episode reward")
plt.show()
```

训练完成后，建议统一用 32 回合确定性留出脚本生成同口径 `eval.json`：

```bash
uv run python benchmarks/eval_policy.py runs/go2-full/params.bin --episodes 32 --seed-base 10000
```

## 离线渲染训练结果 \{#render-rollout}

`trajectory.npz` 配合任务自带的场景模型即可离线渲染步态 GIF（无头 Linux 服务器请在命令前加 `MUJOCO_GL=egl`）：

```python
import imageio
import mujoco
import numpy as np
from unitree_rl_mjx.envs import Go2VelocityFlat

env = Go2VelocityFlat()
qpos = np.load("runs/go2-smoke/trajectory.npz")["qpos"]

model = env.mj_model
model.vis.global_.offwidth, model.vis.global_.offheight = 960, 540
data = mujoco.MjData(model)
camera = mujoco.MjvCamera()
camera.type = mujoco.mjtCamera.mjCAMERA_TRACKING
camera.trackbodyid = model.body("base_link").id
camera.distance, camera.elevation, camera.azimuth = 1.6, -18, 125

renderer = mujoco.Renderer(model, height=540, width=960)
frames = []
for q in qpos[::4]:  # 50 Hz 轨迹取 1/4，12.5 fps 的 GIF 足够观察步态
  data.qpos[:] = q
  mujoco.mj_forward(model, data)
  renderer.update_scene(data, camera)
  frames.append(renderer.render().copy())
renderer.close()

imageio.mimsave("rollout.gif", frames, fps=13)
```

完整的一键交互版本见仓库内的 `notebooks/go2_training_demo.ipynb`。

## 训练、显存、课程回落与无头渲染排错 \{#troubleshooting}

| 现象 | 可能原因 | 排查与修复 |
| :--- | :--- | :--- |
| **loss / reward 突然变 `NaN`** | 漏设 `XLA_FLAGS=--xla_gpu_enable_command_buffer=`，或外部脚本绕开 `_safe_permutation` 导致排序损坏 | 检查 `run.json` 中 `xla_flags` 字段；确认从 `unitree_rl_mjx.train.go2_velocity` 启动 |
| **`AttributeError: jax.device_put_replicated`** | 独立脚本调用 `brax 0.14.2` 但未应用 JAX 0.11 shim | 复用 `go2_velocity.py` 中的 `_device_put_replicated` 补丁 |
| **单卡 `gfx1201` 报 `assert_is_replicated` 失败** | `pmap` 相等性校验在单卡 ROCm 上误判 | 确认未禁用 `_assert_replicated_unless_trivial` 补丁 |
| **显存占用虚高或 OOM** | JAX 默认预分配 75% 显存；或自定义过大 `--num-envs` | 设 `XLA_PYTHON_CLIENT_PREALLOCATE=false`；降配并行数时避开 `4608–16384` 区间 |
| **约 4.9 亿步回报短暂下降** | 预期波动（归档曲线 `53.37 → 47.45`，`action_rate_l2` 短期变负后回升） | 检查 `eval/avg_episode_length` 是否仍接近 `1000` 且后续周期恢复 `50+`，勿过早中断 |
| **终值 `51.20` 与 `eval.json` 的 `58.81` 不一致** | 口径差异：训练内评估 vs 32 回合确定性留出评估 | 同口径横向对比（统一使用 `eval_policy.py` 或统一对比 `metrics.jsonl` 终值） |
| **无头 Linux `mujoco.Renderer` 报错** | 缺少 X11 显示服务，未切换离屏渲染后端 | 设 `MUJOCO_GL=egl` 并确认 Mesa / AMDGPU EGL 库可用（图形栈与 HIP 计算栈分开排查） |
| **找不到 `benchmarks/results/.../params.bin`** | 仓库仅分发小体积 JSON/JSONL 证据文件，不分发大权重 | 自行训练生成，或直接拷贝 `policies/go2/velocity/v0/` 进入下一节 Sim2Sim |

## 导航与延伸阅读 \{#navigation}

- 教程串联：[← 1. 环境安装与硬件约束](./environment-setup) · [Go2 运控总览](/docs/practices/amd/unitree-rl-mjx) · [3. ONNX 导出与官方栈 Sim2Sim →](./sim2sim)
- 跨模块互链：[AMD 专区总览](/docs/practices/amd/intro) · [PPO 算法基础](/docs/foundations/rl-for-robotics/ppo) · [控制器导览](/docs/foundations/controllers/intro) · [端侧三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [四足 Sim2Sim 验证路线图](/docs/practices/quadruped/sim2sim/placeholder) · [Flamingo ONNX 与 Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)
