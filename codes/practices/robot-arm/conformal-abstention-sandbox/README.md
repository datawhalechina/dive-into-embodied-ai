# 共形预测不确定性校准与主动求助决策（KnowNo 风格）沙盒（纯 CPU · 零外部依赖）

本目录提供与 [共形预测不确定性校准与主动求助决策沙盒](/docs/practices/robot-arm/conformal-abstention-sandbox) 对应的**纯 Python 3 标准库**教学沙盒（零第三方依赖、无需 GPU、LLM 或物理仿真器），将 [RUA 第 9 章：具身失败检测、因果归因与不确定性对齐](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction) 中的 Split Conformal Prediction 有限样本分位数校准、边界兜底、三态路由与可交换性失效诊断落为可运行、可断言、可导出 JSONL 逐样本轨迹的确定性闭环：

- `models.py`：显式声明 `TEACHING_DISCLAIMER`、严格数值与多选概率分布校验 `require_finite_number` / `validate_probability_distribution`（拒收 `bool`、`None`、`NaN`、`Inf` 及非归一分布）、非一致性分数 $s(x, y) = 1 - p(y \mid x)$ 与多可行答案最小分数 $s_i = \min_{y \in \mathcal{G}_i}(1 - p(y \mid x_i))$、基于 `decimal.Decimal` 精确算术的分位数秩 $k = \lceil (n + 1)(1 - \alpha) \rceil$（规避 IEEE 754 浮点误进位）与 $k > n \Rightarrow \hat{q} = +\infty$ 兜底（严禁静默钳位至 $s_{(n)}$）、预测集 $\mathcal{C}(x)$ 与三态路由（`|C|=1` `EXECUTE_SINGLETON`、`|C|>1` `ASK_HUMAN_CLARIFY`、`|C|=0` `FAIL_CLOSED_ABSTAIN` 严禁回退 `argmax`），以及 `greedy_argmax` 与 `fixed_threshold`（$\tau = 0.70$）基线策略和统一指标聚合器。
- `simulator.py`：基于隔离的 `random.Random(seed)` 生成合成桌面操作多选任务分布（$K = 6$ 候选动作，含适度过度自信温度、多可行答案与分布漂移 / OOD 工况），提供 `nominal_calibration`、`ambiguity_shift`、`alpha_sweep` 与 `small_calib_finite_sample` 四类实验及严格 RFC 8259 UTF-8 JSONL 逐样本轨迹导出 `write_trace_jsonl`。
- `run_sandbox.py`：一键复现 CLI，支持 `--experiment {nominal_calibration,ambiguity_shift,alpha_sweep,small_calib_finite_sample,all}`、`--seed`、`--json`（`allow_nan=False`，`+inf` 表示为 `q_hat: null` + `q_hat_is_inf: true`）与 `--trace-out`，文本标题动态读取真实 Python 版本与运行参数。
- `tests/test_conformal_abstention.py`：12 项确定性 `unittest` 单测（含全部 `.py` 文件 AST 零第三方依赖与禁 `eval`/`exec`/`compile`/`__import__` 审计、非法输入与浮点边界校验、`Decimal` 规避 IEEE 754 误进位、$k > n \Rightarrow +\infty$ 边界、空集 `FAIL_CLOSED_ABSTAIN` 拒回退、有限样本覆盖率区间校验、分布漂移失校准与重校准恢复、`alpha` 单调帕累托前沿、隔离 RNG 比特级一致及 JSONL 逐样本重聚合一致性）。

## 快速运行

在 `codes/practices/robot-arm/conformal-abstention-sandbox/` 目录下执行：

```bash
# 1. 运行全部 12 项确定性单元测试（含 AST 安全审计）
python3 -m unittest discover -s tests -v

# 2. 一键运行全部 4 类实验（文本对照表）
python3 run_sandbox.py --experiment all --seed 42

# 3. 单独运行指定实验或输出严格 RFC 8259 JSON
python3 run_sandbox.py --experiment nominal_calibration --seed 42 --json
python3 run_sandbox.py --experiment ambiguity_shift --seed 42 --json
python3 run_sandbox.py --experiment alpha_sweep --seed 42 --json
python3 run_sandbox.py --experiment small_calib_finite_sample --seed 42 --json

# 4. 导出全部逐样本评估记录的 UTF-8 JSONL trace
python3 run_sandbox.py --experiment all --seed 42 --trace-out outputs/conformal_trace.jsonl
```

## 教学免责声明与验证边界

> **重要声明**：本沙盒为**合成多选任务分布教学仿真**（纯 Python 3 标准库，零外部依赖），所有概率生成参数、过度自信温度与漂移比例均为明确标注的合成教学占位值。本沙盒**不等价亦绝不冒充** KnowNo 论文在 `PaLM 2-L` / `GPT-3.5` 或真机上的实测榜单成绩；共形预测有限样本覆盖保证**严格依赖校准集与测试集可交换性**，一旦遭遇分布漂移或 OOD 场景即会失效并须重新校准；软件层不确定性路由**绝不可替代**经认证的安全 PLC、硬接线 `STO / SS1` 功能安全回路、ISO 10218-1/2:2025 风险评估或确定性物理安全围栏 / CBF-QP 滤波。
