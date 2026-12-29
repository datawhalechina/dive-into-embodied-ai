# ReKep 风格 2D 关系关键点约束优化沙盒（纯 CPU · 零外部依赖）

本目录提供与 [ReKep 风格 2D 关系关键点约束优化沙盒](/docs/practices/robot-arm/rekep-constraint-sandbox) 对应的**纯 Python 3 标准库** 2D `SE(2)` 关系关键点约束优化与阶段回溯监控沙盒，无需 GPU、OmniGibson、DINOv2、VLM API、SciPy 或 NumPy 即可复现：

- `geometry.py`：平面 `SE(2)` 位姿 `Pose2D(x, y, theta)`、工作空间盒边界 `WorkspaceBounds2D`、齐次变换与解析逆、刚体附着关键点前向传播 `k_j(q) = R(theta) R(theta_0)^T (k_{j,0} - p_0) + p`、角度归一化以及含列主元与奇异/非有限保护的稠密高斯消元求解器。
- `constraints.py`：命名标量关系约束 `ConstraintSpec`（满足判据 `c(K) <= 0`）、阶段定义 `StageSpec`（分离瞬时 `subgoal_constraints`、`path_constraints` 与持久前置不变量 `persistent_invariants`）、四类构造器（`align_to_target`、`obstacle_clearance`、`keep_level_upright`、`keypoint_distance`）及 `NaN`/`Inf` 与退化几何 `fail-closed` 检查。
- `optimizer.py`：最小化 `0.5 * sum_k w_k * max(0, c_k)^2 + 0.5 * w_reg * ||q - q_ref||_S^2` 的阻尼 Levenberg-Marquardt 优化器（活跃约束集中心有限差分雅可比、Marquardt 对角阻尼、投影 Armijo 回溯线搜索与工作空间裁剪），包含：
  - 确定性多起点子目标求解器 `solve_subgoal()`；
  - 含段中点（`s=0.5`）防隧穿约束与确定性左右正弦绕行初值的节点耦合路径求解器 `solve_path()`；
  - 严格状态分类与结构化冲突诊断（`CONVERGED` / `INFEASIBLE_CONFLICT` / `MAX_ITER_EXCEEDED` / `INVALID_INPUT_NAN`，仅在全部硬约束 `<= eps_feas` 时设 `safe_to_execute=True`，否则 `pose=None` / `trajectory=()` 且按残差降序给出冲突约束清单）。
- `monitor.py`：有界阶段回溯监控器 `BoundedBacktrackMonitor`（对齐第 6 章 §5.3），强制迟滞带 `bt_tol > sat_tol`、有限回溯预算 `max_backtracks` 熔断、`UNKNOWN_STATE` 锁存停机以及独立校验交接标记 `DONE_NEEDS_INDEPENDENT_VERIFY`。
- `run_sandbox.py`：一键复现 CLI，支持 `--experiment {nominal,detour,conflict-obstacle,conflict-contradiction,backtrack,all}`、`--json` 与 `--trace-out`。
- `tests/test_rekep_sandbox.py`：11 项确定性 `unittest` 单测（含 AST 零第三方依赖及禁 `eval`/`exec`/`compile`/`__import__` 审计、`SE(2)` 与刚体附着往返、列主元消元、解析雅可比核对、成功收敛与绕障防隧穿、鞍点多起点逃逸、冲突拒收与 `MAX_ITER_EXCEEDED` 区分、`NaN`/`Inf` fail-closed、迟滞回溯熔断与锁存、比特级确定性与 CLI JSON/JSONL 导出）。

## 快速运行

在 `codes/practices/robot-arm/rekep-constraint-sandbox/` 目录下执行：

```bash
# 1. 运行全部 11 项确定性单元测试（含 AST 审计）
python3 -m unittest discover -s tests -v

# 2. 一键运行全部 5 组教学场景
python3 run_sandbox.py --experiment all

# 3. 单独运行指定场景或输出 JSON
python3 run_sandbox.py --experiment detour --json
python3 run_sandbox.py --experiment conflict-obstacle --json
python3 run_sandbox.py --experiment conflict-contradiction --json
python3 run_sandbox.py --experiment backtrack

# 4. 导出全部轨迹/迭代/监控步骤的 JSONL 日志
python3 run_sandbox.py --experiment all --trace-out outputs/rekep_trace.jsonl
```

## 参数与验证边界声明

本沙盒内全部几何尺寸、关键点偏置、障碍圆盘半径、安全裕度与求解容差均为**教学理想化示例参数**（非真机标定值）。它属于**纯 CPU 2D `SE(2)` 简化教学沙盒**，**不是**原论文 3D `SE(3)` ReKep（DINOv2 语义关键点提取 + VLM 约束代码生成 + Dual Annealing 全局探索与 SLSQP 局部精化 + OmniGibson/真机）的完整复现，不能替代 3D 逆运动学、全身碰撞检查、视觉遮挡跟踪或真机硬件安全/STO 验收，也不报告任何论文基准成功率。
