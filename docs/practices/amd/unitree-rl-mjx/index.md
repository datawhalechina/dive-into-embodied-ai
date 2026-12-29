---
title: Go2 四足运控｜MJX（ROCm / CUDA）
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "基于 MuJoCo MJX / JAX 的 Unitree Go2 强化学习运动控制：同一份代码支持 AMD ROCm 与 NVIDIA CUDA 训练，导出 ONNX 直接接入官方 C++ 仿真部署栈。"
---

# Go2 四足运控｜MJX（ROCm / CUDA）

本项目将宇树官方 RL 训练套件 `unitree_rl_mjlab`（原依赖 CUDA-only 的 MuJoCo Warp）移植到 **MuJoCo MJX / JAX**，使**同一份训练代码和依赖锁文件**可以在 **AMD ROCm** 与 **NVIDIA CUDA** GPU 上完成收敛一致的训练，并将导出的 ONNX 策略直接装入**未改动的官方 C++ 部署与 Sim2Sim 栈**。

`Unitree Go2`　`MJX`　`JAX`　`AMD ROCm`　`CUDA`　`Sim2Sim`

:::tip[先零配置试玩训练好的 Go2 策略]
不想先配环境？可以直接前往 [在线仿真实验室](/simulation) 切换到 **Unitree Go2**，在浏览器中用键盘或触屏实时体验本仓库导出的 50 Hz PPO 行走策略。
:::

## 项目亮点与两代软件栈实测基线 \{#highlights}

源码位于仓库 `codes/practices/amd/unitree-rl-mjx/`，逐奖励项对齐上游参考提交 `unitree_rl_mjlab@1425b15f`，当前覆盖 **Go2 平地速度跟踪**任务。由于宿主机工具链已从 ROCm 7.2.4 演进至 ROCm 10.1 / 10.2，下表将**两代软件栈与两类评估口径**显式拆开记录，避免混比：

| 软件栈 / 硬件代际 | 系统与核心依赖 | 并行环境与峰值显存 | 完整 9.84 亿步训练耗时 / 吞吐 | 评估结果与验证口径 |
| :--- | :--- | :--- | :--- | :--- |
| **一代｜ROCm 7.2.4**（AMD R9700，`gfx1201`） | Ubuntu 24.04，`jax==0.11.0`，`jax-rocm7-plugin==0.11.0`，`mujoco==3.11.0`，需设 `XLA_FLAGS=--xla_gpu_enable_command_buffer=` | `4096` 环境；峰值约 **4.6 GB** | `seed0` 归档 `wall_s: 28,285.8 s`（约 **7.86 h**；三 seed 均值 `28,326.2 s` ≈ **7.87 h**，稳态中位吞吐 **35.2k steps/s**） | `metrics.jsonl` 终值 **`51.20`**（`seed0`）；`eval.json` 32 回合确定性留出 **`58.81`**（`lin_vel_error_mean=0.2260 m/s`，`ang_vel_error_mean=0.0749 rad/s`，存活 `1.0`） |
| **一代｜CUDA 12**（NVIDIA A40 / RTX 3090） | `jax==0.11.0`，`mujoco==3.11.0`（RTX 3090 归档为环境吞吐基准） | `4096` 环境；峰值约 **1.5 GB** | A40 `seed0` 归档 `wall_s: 21,117.8 s`（约 **5.87 h**；三 seed 均值 `19,664.3 s` ≈ **5.46 h**，稳态中位吞吐 **51.4k steps/s**） | `metrics.jsonl` 终值 **`51.34`**（`seed0`）；`eval.json` 32 回合确定性留出 **`58.82`**（`lin_vel_error_mean=0.2220 m/s`，`ang_vel_error_mean=0.0700 rad/s`，存活 `1.0`） |
| **二代｜ROCm 10.1.0**（AMD R9700，`gfx1201`） | Ubuntu 26.04.1 LTS，AMD `whl-next` 源 `jax==0.11.1+rocm10.1.0` | `4096` 环境（短预算验证，非完整训练） | `--num-timesteps 20971520`（实跑 `22,413,312` 步）耗时 **`835.7 s`**（约 **58.3k steps/s**） | 训练评估回报 `-10.65` → **`39.80`**（回合长度 `972.5 / 1000`）；ONNX 最大误差 **`1.13e-6`**；20 s 行走 **`7.77 m`**（`up_z` 均值 `0.9965`） |
| **二代｜ROCm 10.2.0**（AMD R9700，`gfx1201`） | Ubuntu 26.04.1 LTS，AMD `whl-next` 源 `jax==0.11.2+rocm10.2.0` | `4096` 环境（显存沿用同一训练图，未单列二代新峰值） | 完整 9.84 亿步实测 **`16,136 s`**（约 **4.48 h**，吞吐 **62.4k steps/s**，相对 ROCm 7.2.4 约 7.9 h 提速 **1.76×**） | 训练评估终值 **`51.20`**（回合长度 `1000 / 1000`）；ONNX 最大误差 **`1.91e-6`**（`up_z` 均值 `0.9995`）；全量单测 **`64 passed, 5 skipped`** |

> **证据追溯与口径边界**：
> - 一代归档数据全部来自 `codes/practices/amd/unitree-rl-mjx/benchmarks/results/`（`train-go2-r9700-full-seed0..2/`、`train-go2-a40-full-seed0..2/` 与 `2026-08-10-walltime-decomposition.json`）。**8 GB 显存**的 GPU 即可完成完整训练。
> - 二代 ROCm 10.1 / 10.2 数据追溯自 [1. 环境安装与硬件约束](/docs/practices/amd/unitree-rl-mjx/environment-setup#local-install) 已记录的实测日志；目前仓库尚未归档二代独立运行 `benchmarks/eval_policy.py` 生成的 `eval.json`，因此其 `51.20` 仅可与一代 `metrics.jsonl` 终值 **`51.20`** 同口径对照，不可与 `eval.json` 的 **`58.81 / 58.82`** 直接混比。
> - 仓库随附预训练成品 `policies/go2/velocity/v0/`（含 `exported/policy.onnx` 与 `params/deploy.yaml`，无 `params.bin`），源自 `train-go2-r9700-full-seed1/params.bin`（`eval.json` 线速度误差 `0.216 m/s`，导出验证 `max |JAX - ONNX| = 1.67e-06`），可直接跳过训练跑 Sim2Sim。
> - 官方 C++ 部署栈闭环对比见 [3. ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results)（`sim2sim-go2-v1/`）：前进 `vx=1.0` 从 MJX `0.930` 迁移至 **`0.847`**，横移 `vy=0.4` 从 `0.296` 降至 **`0.182`**，原地转 `wz=0.8` 从 `0.805` 降至 **`0.410`**。

## 端到端架构：MJX 训练 → ONNX 导出 → 官方 C++ 部署栈 \{#architecture}

下图展示从 MJCF 资产、MJX/JAX 并行训练与 `gfx1201` 绕过层，到 ONNX 数值合同门禁以及未修改官方 C++ 部署栈的完整数据流：

```mermaid
flowchart LR
    subgraph ASSETS["1. 资产与物理环境"]
        XML["go2.xml + 16 个 .obj 网格"]
        ENV["Go2VelocityFlat (200 Hz 物理 / 50 Hz 策略)"]
        XML --> ENV
    end

    subgraph TRAIN["2. GPU 并行训练 (ROCm / CUDA)"]
        PATCH["底层绕过层 (_device_put_replicated / _safe_permutation / command_buffer=)"]
        PPO["brax PPO (4096 并行 / 9.84 亿步 / ADAPTIVE_KL)"]
        OUT["产物 (params.bin / metrics.jsonl / trajectory.npz / run.json)"]
        ENV --> PPO
        PATCH --> PPO
        PPO --> OUT
    end

    subgraph EXPORT["3. ONNX 导出与数值合同门禁"]
        ONNX["build_policy_onnx (烘焙 Sub/Div / batch=1 / opset 17)"]
        CFG["deploy_config (生成 deploy.yaml 与 joint_ids_map)"]
        GATE["verify_export (256 样本 max abs(JAX - ONNX) ≤ 1e-5)"]
        OUT --> ONNX
        ENV --> CFG
        ONNX --> GATE
        CFG --> GATE
    end

    subgraph DEPLOY["4. 未修改官方 C++ 栈 (Linux)"]
        POL["policies/go2/velocity/v* (ONNX + deploy.yaml)"]
        CTRL["go2_ctrl (onnxruntime / 1 kHz PD / 状态机)"]
        DDS["DDS 回环 (-n lo)"]
        SIM["unitree_mujoco (MuJoCo 3.3.6 桥 + FIFO 手柄)"]
        GATE -->|"通过门禁"| POL
        POL --> CTRL
        CTRL <--> DDS
        DDS <--> SIM
    end
```

## 教程路线 \{#roadmap}

按下面 3 步顺序即可完整走通环境搭建、GPU 并行训练与跨仿真闭环：

| 章节 | 核心内容 |
| :--- | :--- |
| [1. 环境安装与硬件约束](/docs/practices/amd/unitree-rl-mjx/environment-setup) | 用 `uv` 安装 ROCm 7.2.4 / 10.1 / 10.2、CUDA 或 CPU 后端，SHA-256 校验拉取 Go2 可视网格，以及 `gfx1201` 约束与显存需求 |
| [2. 训练 Go2 速度策略](/docs/practices/amd/unitree-rl-mjx/training) | `rsl_rl ↔ brax` PPO 配置映射、底层绕过机制、两代栈耗时与评估口径对比、离线 GIF 渲染与训练排错 |
| [3. ONNX 导出与官方栈 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) | 导出 ONNX 并执行数值合同校验、编译未修改的官方 `unitree_mujoco` 与 `go2_ctrl` C++ 栈、FIFO 无手柄测试与稳态跟踪误差实测 |

## 仓库目录速览 \{#repo-layout}

```text
codes/practices/amd/unitree-rl-mjx/
├── src/unitree_rl_mjx/   # 环境、任务配置、训练入口（含绕过补丁）与策略导出
├── tests/                # CPU 可运行的 pytest 套件（缺 checkpoint 用例自动 skip）
├── benchmarks/           # 吞吐 / 收敛 / 排序缺陷 / Sim2Sim 度量与已发布 results/
├── policies/go2/velocity/# 预训练成品 v0/（policy.onnx + deploy.yaml + EXPORT.md）
├── notebooks/            # 端到端一键演示 notebook（go2_training_demo.ipynb）
└── scripts/              # fetch_go2_meshes.sh、setup_rocm.sh / setup_cuda.sh / setup_cpu.sh
```

## ROCm 与硬件常见故障排查 \{#troubleshooting}

| 现象 / 报错 | 根因定位 | 已核实处理方式 |
| :--- | :--- | :--- |
| **`gfx1201` 训练中途出现数值 `NaN`** | RDNA4 开启 XLA 命令缓冲会触发数值异常 | 所有 ROCm 训练命令显式携带 `export XLA_FLAGS=--xla_gpu_enable_command_buffer=` |
| **自定义 `--num-envs` 在 `4608–16384` 出现发散 / 重复索引** | `gfx1201` 的 1-D sort emitter 在该区间存在竞态缺陷 | 保持默认 **`4096`**，或改用 `≥ 32768`（路由至 `hipCUB`）；训练入口已内置 `_safe_permutation` 兜底 |
| **Ubuntu 26.04 + ROCm 10.1/10.2 安装后回落 CPU** | 系统用 `libamd_smi.so` 替代旧版 `librocm_smi64.so.1`，PyPI `jax-rocm7-plugin` 无法识别 | 导出 `/opt/rocm/core-10.2/lib` 到 `LD_LIBRARY_PATH`，从 AMD `whl-next` 源安装 `jax >= 0.11.1` 及对应 `jax-rocm10-plugin` / `jax-rocm10-pjrt`（提供 MJX Cholesky 所需的 `hipsolver_potrf_ffi`） |
| **多卡或带核显主机选错设备 / 无权访问 GPU** | 核显 `gfx1036` 不受支持，或当前用户不在 `render` / `video` 组 | 设置 `HIP_VISIBLE_DEVICES=0`，检查 `/dev/kfd`、`/dev/dri/renderD*` 与用户组，禁止用 `sudo` 掩盖权限 |
| **同进程连续大批量重编译触发段错误** | 连续大批量 XLA 重编译可能触发 HIP 队列段错误 | 基准脚本使用“每批量独立子进程 + 周期排空队列”；常规单次训练不受影响 |
| **环境加载时报找不到 `.obj` 网格** | 仓库不直接分发约 27 MB 的 16 个 Go2 可视网格 | 在 `codes/practices/amd/unitree-rl-mjx/` 下执行 `bash scripts/fetch_go2_meshes.sh`（带 SHA-256 校验） |
| **`export.install` 拒绝安装并报超差** | `verify_export` 在 256 个代表性观测上检测到 `max |JAX - ONNX| > 1e-5` | 核对 `params.bin` 是否由当前 `rl_cfg.py` 网络结构与 `env_cfgs.py` 观测顺序训练得到，勿手动跳过校验 |
| **启动后显存立刻占满约 75%** | JAX XLA 默认预分配显存池（并非真实峰值 4.6 GB） | 若需共享显卡或监控真实峰值，导出 `XLA_PYTHON_CLIENT_PREALLOCATE=false` |

## 延伸阅读与跨模块互链 \{#further-reading}

- **跨模块对比**：返回 [AMD 专区总览](/docs/practices/amd/intro) · 对比 CPU 物理混合架构 [玩转 Pupper 四足机器人](/docs/practices/amd/pupper-control/intro)
- **基础理论**：[控制器导览](/docs/foundations/controllers/intro) · [PPO 算法原理](/docs/foundations/rl-for-robotics/ppo)
- **跨物理引擎 Sim2Sim**：[四足 Sim2Sim 验证路线图](/docs/practices/quadruped/sim2sim/placeholder) · [Flamingo ONNX 导出与 MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)
- **端侧部署与安全**：[端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)（含 [待实测记录模板](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template)）· [RUA 运行时与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- **零配置体验**：[在线仿真实验室：试玩 Unitree Go2](/simulation)
