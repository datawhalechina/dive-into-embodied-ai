# 控制屏障函数（CBF-QP）实时安全滤波沙盒（纯 CPU · 零外部依赖）

本目录提供与 [控制屏障函数（CBF-QP）实时安全滤波沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox) 对应的**纯 Python 3 标准库**教学沙盒（零第三方依赖、无需 GPU、NumPy、SciPy、OSQP 或 JAX），将 [RUA 第 8 章：安全对齐、抗越狱护栏与控制屏障函数](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) 的一阶 CBF-QP 最小范数安全滤波器落为可运行、可复现死锁与不可行失效、可导出 JSONL 轨迹与可单元测试的最小闭环：

- `models.py`：严格数值与向量校验（`require_finite_number`、`require_vec2`、`validate_control_output`），圆盘障碍屏障 $h_i(x)=\|x-c_i\|_2^2-(R_i+m_i)^2$ 与四面工作空间盒边界屏障，支持可选漂移项 $d$（$\dot{x}=d+u$），单约束闭式半空间投影 `solve_single_cbf_qp`，以及归一化约束后的小型 2D 精确有效集/顶点枚举 KKT 求解器 `solve_multi_cbf_qp`（零约束、单边界投影、非平行约束对 $2\times 2$ Cramer 交点与确定性破平）与高层 `fail-closed` 包装器 `filter_cbf_qp`（输入非法、初始 $h<0$、可行域为空或输出非有限/长度不符时一律返回 `u_safe=(0.0, 0.0)`）。
- `simulator.py`：默认 `dt_s = 0.01 s`（`100 Hz`）确定性闭环 2D 点质量前向欧拉仿真器，包含比例趋向目标名义控制、CBF 开关对照、双障碍对称鞍点死锁检测器、`fail-closed` 锁存与严格 `operator_ack is True` 人工复位，以及 UTF-8 JSONL 逐拍导出 `write_trace_jsonl`。注释明确记录离散 Euler 边界条件（盒边界要求 $\alpha\Delta t\le 1$；圆盘平方距离补集在无漂移下具有 $+\Delta t^2\|u\|_2^2$ 保守项）。
- `run_sandbox.py`：一键复现 CLI，支持 `--experiment {unfiltered_collision,single_cbf,multi_obstacle_deadlock,alpha_sweep,infeasible_saturation,all}`、`--json` 与 `--trace-out`。
- `tests/test_cbf_safety_filter.py`：12 项确定性 `unittest` 单测（含 AST 零第三方依赖与禁 `eval`/`exec`/`compile`/`__import__` 审计、严格输入/长度/非正 $\alpha$ 校验、闭式与多约束 `<1e-12` 一致、精确 $2\times 2$ Cramer 顶点与确定性破平、Euler 离散不变性恒等式、无滤波碰撞 vs 单 CBF 前向不变性、双障碍对称死锁识别、$\alpha$ 灵敏度单调性、真实漂移饱和冲突与轻度越界 `fail-closed` 制动、严格复位校验、比特级确定性与 CLI JSON/JSONL 导出）。

## 快速运行

在 `codes/practices/robot-arm/cbf-safety-filter-sandbox/` 目录下执行：

```bash
# 1. 运行全部 12 项确定性单元测试（含 AST 审计）
python3 -m unittest discover -s tests -v

# 2. 一键运行全部 5 类实验与灵敏度扫描
python3 run_sandbox.py --experiment all

# 3. 单独运行指定场景或输出 JSON
python3 run_sandbox.py --experiment single_cbf --json
python3 run_sandbox.py --experiment multi_obstacle_deadlock --json
python3 run_sandbox.py --experiment infeasible_saturation --json

# 4. 导出全部逐拍仿真记录的 JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/cbf_trace.jsonl
```

## 教学免责声明与验证边界

> **重要声明**：本沙盒仅用于**教学直觉与单元测试验证**，所有障碍半径、安全裕度、漂移速度、类 $\mathcal{K}$ 增益 $\alpha$ 与执行器限幅均为明确标注的**合成教学示例参数**。本沙盒为一阶速度级 2D 点质量 CBF-QP 教学模型，**绝不可替代**经认证的安全控制器、安全 PLC、硬接线 STO / SS1 功能安全回路、ISO 10218-1/2:2025 风险评估，或考虑刚体惯量矩阵与相对阶 2 的高维操作空间控制屏障函数实现（如 OSCBF）。
