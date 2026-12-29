# 协作机器人物理安全包络与碰撞能量沙盒（纯 CPU · 零外部依赖）

本目录提供与 [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox) 对应的**纯 Python 3 标准库**教学沙盒（零第三方依赖、无需 GPU、NumPy、MuJoCo 或 ROS 2），把 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees) 的核心方程与急停语义落为可运行、可注入故障、可导出 JSONL 轨迹与可单元测试的最小闭环：

- `models.py`：严格数值校验（拒收 `bool`、`NaN`、非法 `Inf` 与非法负值）、两体约化质量 `reduced_mass`、串联缓冲刚度 `series_stiffness`、反射转子惯量等效质量 `effective_rotational_mass`、碰撞动能/峰值力/峰值压强与允许相对速度评估 `evaluate_impact`（区分瞬态自由回弹与 `m_H = inf` 准静态夹挤）、SSM 保护性分离距离 `compute_ssm_distance` 及去抵消闭式速度反解 `ssm_max_robot_speed`、单拍制动减速度包络校验 `check_braking_envelope` 以及非自锁垂直轴抱闸闭合滞后自由落体诊断 `diagnose_brake_drop`。
- `simulator.py`：`100 Hz`（`dt_s = 0.01 s`）确定性一维人机逼近与制动闭环仿真器，内置非停机指令节流对照、免节流急停锁存旁路、缺失/非法/过期传感帧龄 `fail-closed` 拦截、SSM 保护触发、减速度包络违背告警、严格 `operator_ack is True` 人工复位语义（复位后仅回到 `SAFE_IDLE`，不自动恢复高速巡航）与 JSONL 逐拍导出。
- `run_sandbox.py`：一键复现 CLI，支持 `--experiment {nominal_cruise,overspeed_collision,clamping_vs_transient,stale_frame_margin,estop_braking,decel_fault,sensitivity,all}`、`--json` 与 `--trace-out`。
- `tests/test_safety_envelope.py`：16 项确定性 `unittest` 单测（含 AST 零第三方依赖与禁 `eval`/`exec`/`compile`/`__import__` 审计、硬件第 2 章 §2.3 算例数值逐项复核、闭式速度反解误差 `< 1e-12`、面积缩小致压强先越界、帧龄耗尽与 `None`/`NaN`/`Inf`/负值/`bool` 闭锁、急停旁路与严格复位校验、减速度违背、灵敏度单调性、比特级确定性与 CLI 导出）。

## 快速运行

在 `codes/practices/robot-arm/safety-envelope-sandbox/` 目录下执行：

```bash
# 1. 运行全部 16 项确定性单元测试（含 AST 审计）
python3 -m unittest discover -s tests -v

# 2. 一键运行全部 6 类场景与参数灵敏度扫描
python3 run_sandbox.py --experiment all

# 3. 单独运行指定场景或输出 JSON
python3 run_sandbox.py --experiment clamping_vs_transient --json
python3 run_sandbox.py --experiment stale_frame_margin --json
python3 run_sandbox.py --experiment estop_braking --json

# 4. 导出全部逐拍仿真与扫描记录的 JSONL 日志
python3 run_sandbox.py --experiment all --trace-out outputs/safety_trace.jsonl
```

## 教学免责声明与验证边界

> **重要声明**：本沙盒仅用于**教学直觉与单元测试验证**，所有接触力上限（如 `100.0 N`）、压强上限（如 `250 kPa`）、质量、刚度与接触面积均为明确标注的**合成教学示例参数**。本沙盒**不转载、不嵌入也不捏造**受版权保护的 ISO/TS 15066:2016 附录 A（或 ISO 10218-2:2025 对应条款）29 个人体部位力/压强限值表数值，且**绝不可替代**经认证的安全 PLC、硬接线 STO/SS1 安全回路、生物力学测力计碰撞实测或正式 ISO 合规风险评估。
