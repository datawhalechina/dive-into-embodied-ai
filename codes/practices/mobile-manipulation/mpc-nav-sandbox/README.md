# 纯 CPU 滚动时域 MPC / MPPI 避障轨迹跟踪仿真沙盒（零外部依赖）

本目录提供与 [纯 CPU 滚动时域 MPC / MPPI 避障轨迹跟踪仿真沙盒](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox) 对应的**纯 Python 3 标准库** 2D 差速/独轮车底盘轨迹规划与避障沙盒，无需 GPU、ROS 2、Nav2 或任何第三方包即可在普通笔记本 CPU 上复现：

- `kinematics.py`：2D 独轮车/差速运动学（RK2 中点离散积分）、航向角归一化（`(-π, π]`）、线/角速度盒约束与加速度斜坡裁剪（`project_control`）、平滑安全制动指令（`safe_decelerate_control`）、差速左右轮速换算及轨迹约束不变量校验器。
- `scenarios.py`：静态与匀速动态圆形障碍物前向预测、分段线性参考路径弧长投影与前瞻采样，以及四组确定性场景：`nominal_track`（双柱平滑换道）、`dynamic_obstacle`（动态障碍横穿走廊）、`short_horizon_trap`（凹形 U 障短视局部极小陷阱）与 `dead_end_stop`（完全封闭无可行通道安全停机）。
- `controllers.py`：三种控制器与闭环仿真器：
  - `MPPIController`：固定随机种子 + AR(1) 时间相关高斯扰动 + 闭环比例航向绕行种子 + Boltzmann/softmax 软最小化加权融合（仅在可行轨迹上归一化并监控有效样本数 `ESS` 与双峰平均碰撞回退 `bimodal_fallback`）；
  - `CEMController`：基于精英集合迭代更新高斯均值/方差的交叉熵滚动优化器（含精英保底防多峰均化退化）；
  - `GreedyShortHorizonController`：固定短视域（`H <= 4`）离散速度扇基线，用于复现局部极小陷阱与动态障碍逼近裕度下降。
  - 无可行通道或 `NaN`/`Inf` 非法状态均触发 **`fail-closed`** 安全停机（`SAFE_STOP_NO_CORRIDOR` / `FAIL_CLOSED_INVALID_INPUT`）并按加速度包络平滑制动至零速。
- `run_sandbox.py`：确定性 CLI，支持 `--experiment {nominal_track,dynamic_obstacle,short_horizon_trap,dead_end_stop,all}`、`--controller`、`--seed`、`--horizon`、`--temperature`、`--obstacle-speed`、`--no-ablations`、`--json` 与 `--trace-out`，并内置 `H` / `λ` / 动态障碍速度三组消融表。
- `tests/test_mpc_nav_sandbox.py`：14 项确定性 `unittest` 单元测试（无 `tests/__init__.py`，支持在沙盒目录内直接 `python3 -m unittest discover -s tests -v`），覆盖 AST 零第三方依赖与危险调用审计、运动学投影与等价性、全闭环速度/加速度硬约束不变量、短视陷入 vs 滚动绕行、动态障碍安全净距、无可行通道安全停机、即时 `NaN`/全碰撞 `fail-closed`、`H`/`λ`/障碍速度三组消融效应与跨运行比特级确定性 JSON/JSONL 导出。

## 快速运行

在 `codes/practices/mobile-manipulation/mpc-nav-sandbox/` 目录下执行：

```bash
# 1. 运行全部 14 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 组场景 × 3 种控制器及三组参数消融
python3 run_sandbox.py --experiment all

# 3. 输出确定性 JSON 与逐拍 JSONL 轨迹（示例：短视陷阱 + MPPI）
python3 run_sandbox.py --experiment short_horizon_trap --controller mppi \
  --seed 42 --horizon 28 --temperature 1.2 --no-ablations --json \
  --trace-out outputs/trap_mppi.jsonl

# 4. 覆写动态障碍横穿速度
python3 run_sandbox.py --experiment dynamic_obstacle --controller mppi --obstacle-speed 0.32
```

## 验证边界声明

本沙盒为**纯 CPU 2D 运动学教学与回归验证原型**：采用理想化圆形障碍、匀速线性障碍预测与简化软代价权重，**不能替代** `nav2_mppi_controller::MPPIController`、Pinocchio / Crocoddyl 全身动力学求解、真实传感器噪声与延迟标定、轮胎打滑/完整刚体接触仿真、认证安全 PLC 或独立硬件急停 / STO 回路。
