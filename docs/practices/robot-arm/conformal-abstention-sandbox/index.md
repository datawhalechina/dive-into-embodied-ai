---
title: "共形预测不确定性校准与主动求助决策（KnowNo 风格）沙盒"
sidebar_label: "共形预测求助沙盒"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "纯 Python 3 标准库实现教学级 KnowNo 风格 Split Conformal Prediction 不确定性校准与主动求助决策沙盒：支持多可行答案最小非一致性分数、Decimal 精确有限样本分位数秩与 k>n 返回 +inf 保守兜底、三态路由与空集 fail-closed 禁回退 argmax，同场对比贪心 argmax 与固定阈值基线，含 4 类实验与 12 项确定性单测。"
---

# 共形预测不确定性校准与主动求助决策（KnowNo 风格）沙盒

在 [RUA 理论第 9 章：具身失败检测、因果归因与不确定性对齐](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction) 中，我们系统推导了 **KnowNo** 所采用的 **Split Conformal Prediction**（分裂共形预测）理论框架：用留出校准集上的非一致性分数反推出统计阈值 $\hat{q}$，让机器人在面对歧义指令或分布外场景时“知道自己不知道”，从而在恰当时机停下向人类求助。

但在工程落地中，仅凭理论公式仍容易踩入四个隐蔽陷阱：

1. **为什么未校准的 `argmax` 与固定置信度阈值**（如 $\tau = 0.70$）**会在过度自信模型上系统性欠覆盖？** 当模型把错误候选的概率抬高到 `0.72` 时，固定阈值会放任机器人直接执行，而共形预测如何自动适应模型的过度自信并压缩预测集规模？
2. **为什么有限样本分位数秩 $k = \lceil (n+1)(1-\alpha) \rceil$ 必须用精确十进制算术而非裸浮点 `math.ceil`？** 当 $n \le 8$（$\alpha = 0.10$）使 $k > n$ 时，静默钳位成 $s_{(n)}$ 会破坏什么统计保证？为什么必须显式返回 $\hat{q} = +\infty$ 并强制全集求助？
3. **当分布发生漂移或进入 OOD 场景、所有候选都落不到 $\hat{q}$ 以内**（空预测集 $|\mathcal{C}(x)| = 0$）**时，会发生什么？** 为什么此时必须触发 **`FAIL_CLOSED_ABSTAIN`** 拒执行，而**严禁**回退去挑 $\arg\max_y p(y \mid x)$ 强行动作？
4. **可交换性**（Exchangeability）**一旦被破坏，共形覆盖率会塌缩到什么程度？** 在目标域重新采样可交换校准集后，覆盖率与求助代价之间如何重新收敛？

为此，本实战在 [`codes/practices/robot-arm/conformal-abstention-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/conformal-abstention-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU、LLM 或物理仿真器）的确定性教学沙盒，将上述全部数学边界与三态路由规则落为可复现 CLI、UTF-8 JSONL 逐样本轨迹导出与 12 项确定性 `unittest` 单测。

:::danger[教学免责声明、可交换性失效边界与安全红线]
- **合成多选任务分布教学仿真**：本沙盒生成的桌面操作多选任务（$K = 6$ 候选动作）、过度自信温度参数、歧义混合比例与漂移工况均为明确标注的**合成教学占位分布**，仅用于直观理解 Split Conformal Prediction 校准机制与边界行为。
- **不冒充论文 LLM 或真机成绩**：本沙盒**不等价、亦绝不冒充** KnowNo 论文（Ren et al., CoRL 2023）在 `PaLM 2-L` / `GPT-3.5` 或真实机械臂/移动操作平台上的评测榜单数据。
- **可交换性失效与边际覆盖边界**：Split Conformal Prediction 的有限样本覆盖保证仅对**满足可交换性的联合分布边际平均成立**，**不提供**针对单个实例的条件覆盖保证；一旦遭遇场景迁移、光照/遮挡变化、新物体（OOD）或交互协议漂移，原阈值 $\hat{q}$ 的统计保证即刻失效，必须重新校准。
- **不可替代功能安全底座**：软件层共形预测路由**绝不可替代**经认证的安全 PLC、硬接线 **STO / SS1**（安全转矩关断 / 安全停车 1）回路、ISO 10218-1/2:2025 风险评估，或确定性帧龄门禁、物理安全包络与 CBF-QP 实时滤波。
- **验证口径诚实声明**：正文全部单测与 CLI 数值均逐字取自本地 **Python 3.14.5**（纯 CPU，零第三方依赖）真实运行输出。
:::

## 1. 沙盒架构与校准—路由闭环 \{#architecture}

沙盒沿用站内纯标准库沙盒的“**核心校准与路由模型**（`models.py`）→ **合成任务分布与四类实验仿真器**（`simulator.py`）→ **确定性 CLI**（`run_sandbox.py`）→ **AST 安全审计与数值单测**（`tests/`）”四层结构。离线校准与在线三态路由闭环如下：

```mermaid
flowchart TD
    CAL["留出校准集 D_cal（n 条多选任务，含可行集 G_i）"] --> SCORE["计算多可行答案最小非一致性分数<br/>s_i = min_{y in G_i} (1 - p(y ∣ x_i))"]
    SCORE --> RANK["Decimal 精确计算有限样本分位数秩<br/>k = ceil((n + 1) * (1 - alpha))"]
    RANK --> CHK_K{"1 <= k <= n ？"}
    CHK_K -->|"是"| QFIN["有限阈值 q_hat = s_(k)<br/>（第 k 个升序顺序统计量）"]
    CHK_K -->|"否（k > n，校准样本不足）"| QINF["保守兜底 q_hat = +inf<br/>（严禁静默钳位至 s_(n)）"]

    TEST["新测试任务 x（候选动作集 Y(x) 与归一概率 p）"] --> PSET["构造共形预测集<br/>C(x) = {y in Y(x) : 1 - p(y ∣ x) <= q_hat}"]
    QFIN --> PSET
    QINF --> PSET

    PSET --> CARD{"预测集基数 card(C(x)) ？"}
    CARD -->|"元素数 = 1（且 q_hat 有限）"| EXEC["EXECUTE_SINGLETON<br/>仅放行唯一候选至下层确定性护栏 / CBF-QP"]
    CARD -->|"元素数 > 1（或 q_hat = +inf）"| ASK["ASK_HUMAN_CLARIFY<br/>暂停执行，仅向人类展示 C(x) 请求澄清"]
    CARD -->|"元素数 = 0（空集 / OOD 警报）"| ABST["FAIL_CLOSED_ABSTAIN<br/>安全拒执行并升级人工接管（严禁回退 argmax）"]
```

### 1.1 核心模块与源码职责 \{#module-overview}

| 源码文件 | 核心职责 | 关键符号 / 类 |
| :--- | :--- | :--- |
| `models.py` | `TEACHING_DISCLAIMER`、严格数值与多选概率分布校验（拒收 `bool`/`None`/`NaN`/`Inf` 及非归一向量）、单选项与多可行答案最小非一致性分数、`decimal.Decimal` 精确分位数秩、$k > n \Rightarrow +\infty$ 兜底（RFC 8259 序列化为 `q_hat: null` + `q_hat_is_inf: true`）、三态路由与空集 `fail-closed`、`greedy_argmax` / `fixed_threshold` 基线与统一指标聚合器 | `TEACHING_DISCLAIMER`、`require_finite_number`、`MultipleChoiceTask`、`nonconformity_score`、`task_nonconformity_score`、`compute_conformal_rank`、`calibrate_split_conformal`、`build_prediction_set`、`route_conformal`、`route_greedy_argmax`、`route_fixed_threshold`、`aggregate_metrics` |
| `simulator.py` | 基于隔离 `random.Random(seed)` 的合成桌面操作多选任务生成器（$K = 6$ 候选动作，涵盖清晰指令、多可行偏好、空间过度自信对手、Winograd 难歧义及分布漂移 / 平坦熵 OOD），实现 4 类实验、无放回可交换多切分验证与 UTF-8 JSONL 逐样本轨迹导出 | `SandboxConfig`、`generate_dataset`、`run_nominal_calibration`、`run_ambiguity_shift`、`run_alpha_sweep`、`run_small_calib_finite_sample`、`write_trace_jsonl` |
| `run_sandbox.py` | 确定性 CLI：支持 `--experiment {nominal_calibration,ambiguity_shift,alpha_sweep,small_calib_finite_sample,all}`、`--seed`、`--json`（`allow_nan=False`）与 `--trace-out`，文本标题动态反映真实 Python 版本与运行参数 | `EXPERIMENT_NAMES`、`run_experiments`、`main` |
| `tests/test_conformal_abstention.py` | 12 项确定性 `unittest` 单测：全目录 `.py` AST 零第三方依赖与禁 `eval`/`exec`/`compile`/`__import__` 审计、非法输入与概率校验、`Decimal` 规避 IEEE 754 误进位、$k > n \Rightarrow +\infty$ 边界、空集禁回退 `argmax`、4 类实验断言、隔离 RNG 比特级一致与 JSONL 逐样本重聚合一致性 | `TestPureStdlibAndSecurity`、`TestValidationAndConformalMath`、`TestConformalExperiments`、`TestDeterminismAndCLITraceReaggregation` |

### 1.2 与站内安全执行沙盒的纵深分工 \{#sandbox-ecosystem}

| 沙盒项目 | 所属安全防御层 | 核心验证不变量 | 与本沙盒的衔接 |
| :--- | :--- | :--- | :--- |
| **本沙盒 `conformal-abstention-sandbox`** | **事前认知不确定性对齐层**（[RUA 第 9 章](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction)） | 有限样本边际覆盖、$k > n \Rightarrow +\infty$ 保守求助、空集 `FAIL_CLOSED_ABSTAIN` 拒回退、漂移失校准诊断与重校准 | 在动作送入执行器**之前**拦住高歧义与 OOD 指令，仅将唯一高置信单元素候选放行至下层 |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | 运行时协议契约与状态机层（[RUA 第 2 章](/docs/foundations/agentic-robotics/rua-runtime-and-safety)） | MCP JSON-RPC 契约、幂等去重、`state_version` 乐观锁、`UNKNOWN_STATE` 隔离与双帧时序自恢复 | 承接本沙盒放行的单元素决策，负责执行期契约校验与故障恢复 |
| [`async-rua-latency-sandbox`](/docs/practices/robot-arm/async-rua-latency-sandbox) | 实时异步抢占调度层（[RUA 第 7 章](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)） | 动作-停止异步解耦、`QuickSpotter` 帧龄门禁与 $\gamma$ 时钟漂移消融 | 在执行期间守护突发危险急停与慢规划尾部抖动隔离 |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) / [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | 连续物理安全滤波与碰撞能量层（[RUA 第 8 章](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails)） | 2D CBF-QP 前向不变性、SSM 保护性分离距离、碰撞能量与严格急停复位 | 即使本沙盒在允许的 $\alpha$ 尾部放行了错误单元素动作，仍由连续物理护栏与硬接线 STO 托底 |

## 2. 数学模型与精确实现细节 \{#math-model}

为保证全站 MathJax 引用全局唯一，本节全部方程采用 `eq:cp-sandbox-*` 标签命名空间。

### 2.1 非一致性分数与多可行答案最小分数 \{#nonconformity-score}

给定桌面操作任务上下文 $x$ 与有限候选动作集合 $\mathcal{Y}(x) = \{y_1, \dots, y_K\}$（本沙盒取 $K = 6$），模型输出经校验的归一化概率分布 $\sum_{y \in \mathcal{Y}(x)} p(y \mid x) = 1$（$p(y \mid x) \in [0, 1]$）。定义单选项非一致性分数：

$$
\begin{equation}\label{eq:cp-sandbox-nonconf}
s(x, y) := 1 - p(y \mid x) \in [0, 1]
\end{equation}
$$

桌面操作中常存在多个同样满足人类意图的合法动作（例如桌上有两把相同的干净勺子，用户说“递给我一把勺子”）。记第 $i$ 个校准样本的可行答案集合为非空子集 $\mathcal{G}_i \subseteq \mathcal{Y}(x_i)$，其校准非一致性分数取可行集上的最小值，以确保预测集只需覆盖**至少一个**合法动作即可完成任务：

$$
\begin{equation}\label{eq:cp-sandbox-multi-score}
s_i := \min_{y \in \mathcal{G}_i} \bigl(1 - p(y \mid x_i)\bigr), \qquad i = 1, \dots, n
\end{equation}
$$

### 2.2 精确分位数秩、`Decimal` 防误进位与 $+\infty$ 边界兜底 \{#finite-sample-quantile}

将留出校准集上的 $n$ 个分数按升序排列为顺序统计量 $s_{(1)} \le s_{(2)} \le \dots \le s_{(n)}$。给定目标失覆盖率水平 $\alpha \in (0, 1)$，Split Conformal Prediction 的有限样本分位数秩 $k$ 定义为：

$$
\begin{equation}\label{eq:cp-sandbox-quantile}
k := \bigl\lceil (n + 1)(1 - \alpha) \bigr\rceil
\end{equation}
$$

校准阈值 $\hat{q}$ 必须严格区分有效秩区间与样本量不足区间：

$$
\begin{equation}\label{eq:cp-sandbox-fallback}
\hat{q} =
\begin{cases}
s_{(k)}, & 1 \le k \le n, \\
+\infty, & k > n \quad \bigl(\text{等价于 } n < \frac{1}{\alpha} - 1\bigr)
\end{cases}
\end{equation}
$$

:::warning[两处极易埋雷的数值工程细节]
1. **IEEE 754 二进制浮点上溢误进位**：在标准双精度浮点下，`1.0 - 0.18 = 0.8200000000000001`，导致 `150 * (1.0 - 0.18) = 123.00000000000001`，裸调用 `math.ceil((149 + 1) * (1.0 - 0.18))` 会错误返回 **`124`** 而非精确整数 **`123`**（同样现象也出现在 `(n=9, α=0.70)`、`(n=19, α=0.85)` 与 `(n=99, α=0.70)`）。为此，`models.py` 的 `compute_conformal_rank()` 使用 `decimal.Decimal` 与 `ROUND_CEILING` 执行精确十进制运算，彻底消除浮点误进位。
2. **严禁把 $k > n$ 静默钳位至 $s_{(n)}$**：例如当 $\alpha = 0.10$ 时，只要 $n \le 8$（如 $n = 8 \Rightarrow k = \lceil 9 \times 0.9 \rceil = 9 > 8$），校准集最大分数 $s_{(n)}$ 也无法提供 $90\%$ 的有限样本覆盖保证；此时必须按式 $\eqref{eq:cp-sandbox-fallback}$ 返回 $\hat{q} = +\infty$（在严格 RFC 8259 JSON 中序列化为 `"q_hat": null, "q_hat_is_inf": true`，绝不输出非法 `Infinity` 字面量），强制系统把全部候选纳入预测集并转人工求助。直到 $n = 9$（$k = \lceil 10 \times 0.9 \rceil = 9 \le 9$），才首次出现有限阈值 $\hat{q} = s_{(9)}$。
:::

### 2.3 预测集构建、三态路由与空集触发条件 \{#prediction-set-and-routing}

对新的测试任务 $x_{n+1}$，使用式 $\eqref{eq:cp-sandbox-nonconf}$ 与式 $\eqref{eq:cp-sandbox-fallback}$ 构造预测集：

$$
\begin{equation}\label{eq:cp-sandbox-predset}
\mathcal{C}(x_{n+1}) := \bigl\{\, y \in \mathcal{Y}(x_{n+1}) : 1 - p(y \mid x_{n+1}) \le \hat{q} \,\bigr\}
\end{equation}
$$

当校准样本与测试样本满足可交换性时，有限样本边际覆盖率严格满足双边不等式（右端上界假定非一致性分数无大量离散打平）：

$$
\begin{equation}\label{eq:cp-sandbox-coverage}
1 - \alpha \;\le\; \mathbb{P}\!\bigl(\mathcal{G}_{n+1} \cap \mathcal{C}(x_{n+1}) \neq \emptyset\bigr) \;\le\; \min\!\left(1,\; 1 - \alpha + \frac{1}{n + 1}\right)
\end{equation}
$$

工程路由层将式 $\eqref{eq:cp-sandbox-predset}$ 映射为严格互斥的三态决策：

- **`EXECUTE_SINGLETON`**（$|\mathcal{C}(x)| = 1$ 且 $\hat{q} < +\infty$）：唯一通过校准门槛的候选动作放行至下层确定性门禁与物理护栏；
- **`ASK_HUMAN_CLARIFY`**（$|\mathcal{C}(x)| > 1$ 或 $\hat{q} = +\infty$）：暂停执行，仅向人类展示紧凑候选集 $\mathcal{C}(x)$ 请求澄清；
- **`FAIL_CLOSED_ABSTAIN`**（$|\mathcal{C}(x)| = 0$）：当所有候选概率均低于隐含门槛 $1 - \hat{q}$ 时触发空预测集，等价于：

$$
\begin{equation}\label{eq:cp-sandbox-empty-cond}
|\mathcal{C}(x)| = 0 \;\Longleftrightarrow\; \max_{y \in \mathcal{Y}(x)} p(y \mid x) < 1 - \hat{q}
\end{equation}
$$

由式 $\eqref{eq:cp-sandbox-empty-cond}$ 可直观看出：由于概率单纯形上恒有 $\max_y p(y \mid x) \ge 1/K$，当模型在分布外平坦高熵场景下把概率近似均匀摊开到 $K = 6$ 个选项（$\max_y p \approx 0.18\text{–}0.22$），而名义校准阈值满足 $1 - \hat{q}_{\text{nom}} > 0.22$ 时，预测集就会自然退化为空集。此时本沙盒**强制拒执行**（`selected_action = None`），**绝不回退执行 `argmax`**。

### 2.4 统一评测指标与守恒恒等式 \{#metrics-accounting}

为在相同口径下对比共形预测与两条未校准基线（**`greedy_argmax`**：始终执行最高概率选项；**`fixed_threshold`**：当 $\max_y p \ge \tau = 0.70$ 时自动执行，否则将全部 $K$ 个选项交由人类），沙盒对每个测试样本记录逐条轨迹，并满足三条严格守恒恒等式（已在单测中按 $10^{-12}$ 精度逐项重聚合校验）：

1. **三态路由完备性**：$\text{exec} + \text{help} + \text{abstain} = 1$；
2. **自主执行拆解**：$\text{safe\_exec} + \text{unsafe\_err} = \text{exec}$；
3. **覆盖率与失覆盖拆解**：$\text{safe\_exec} + \text{covered\_via\_help} = \text{cov}$，且 $\text{unsafe\_err} + \text{help\_miss} + \text{abstain} = 1 - \text{cov}$。

## 3. 实测验证结果（纯 CPU） \{#experiments}

以下全部测试与实验结果均在本轮于 `codes/practices/robot-arm/conformal-abstention-sandbox/` 使用 **Python 3.14.5**（纯 CPU，零第三方依赖）真实运行并逐字记录。

### 3.1 确定性单元测试（12 项全绿） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的逐字真实输出：

```text
test_alpha_sweep_monotone_pareto_frontier (test_conformal_abstention.TestConformalExperiments.test_alpha_sweep_monotone_pareto_frontier) ... ok
test_ambiguity_shift_miscalibration_empty_abstain_and_recalibration (test_conformal_abstention.TestConformalExperiments.test_ambiguity_shift_miscalibration_empty_abstain_and_recalibration) ... ok
test_nominal_calibration_coverage_and_baseline_undercoverage (test_conformal_abstention.TestConformalExperiments.test_nominal_calibration_coverage_and_baseline_undercoverage) ... ok
test_small_calib_finite_sample_inf_boundary_and_slack_decay (test_conformal_abstention.TestConformalExperiments.test_small_calib_finite_sample_inf_boundary_and_slack_decay) ... ok
test_bitwise_cli_strict_json_and_jsonl_reaggregation (test_conformal_abstention.TestDeterminismAndCLITraceReaggregation.test_bitwise_cli_strict_json_and_jsonl_reaggregation) ... ok
test_isolated_rng_and_seed_variation (test_conformal_abstention.TestDeterminismAndCLITraceReaggregation.test_isolated_rng_and_seed_variation) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_conformal_abstention.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_decimal_exact_rank_and_ieee754_overshoot_prevention (test_conformal_abstention.TestValidationAndConformalMath.test_decimal_exact_rank_and_ieee754_overshoot_prevention) ... ok
test_finite_sample_k_gt_n_returns_pos_inf_never_clamps (test_conformal_abstention.TestValidationAndConformalMath.test_finite_sample_k_gt_n_returns_pos_inf_never_clamps) ... ok
test_multi_feasible_nonconformity_score (test_conformal_abstention.TestValidationAndConformalMath.test_multi_feasible_nonconformity_score) ... ok
test_rejects_invalid_numbers_probabilities_and_calibration_inputs (test_conformal_abstention.TestValidationAndConformalMath.test_rejects_invalid_numbers_probabilities_and_calibration_inputs) ... ok
test_three_state_routing_and_empty_set_never_falls_back_to_argmax (test_conformal_abstention.TestValidationAndConformalMath.test_three_state_routing_and_empty_set_never_falls_back_to_argmax) ... ok

----------------------------------------------------------------------
Ran 12 tests in 3.417s

OK
```

### 3.2 四类实验实测输出 \{#cli-results}

执行 `python3 run_sandbox.py --experiment all --seed 42` 的逐字真实标准输出：

```text
=== Conformal Prediction Uncertainty Calibration & Abstention Sandbox (Python 3.14.5, experiment=all, seed=42, stdlib only) ===
Params (synthetic): n_calib=200 n_test=400 alpha=0.10 fixed_tau=0.70 K=6
Note: Synthetic multiple-choice manipulation task distribution teaching simulation only (Python 3 stdlib, zero third-party deps). Does NOT reproduce or impersonate KnowNo paper LLM or real-robot benchmark scores. Conformal coverage relies strictly on calibration-test exchangeability and breaks down under distribution shift / OOD. CANNOT replace certified safety PLCs, hardware STO/SS1 circuits, or deterministic physical safety guardrails.

[nominal_calibration] n_calib=200 alpha=0.10 k=181 q_hat=0.8138 band=[0.9000, 0.9050]
  policy=conformal        cov=0.9025 avg_|C|=1.448 exec=0.5825 help=0.4175 abstain=0.0000 unsafe_err=0.0950
  policy=greedy_argmax    cov=0.7875 avg_|C|=1.000 exec=1.0000 help=0.0000 abstain=0.0000 unsafe_err=0.2125
  policy=fixed_threshold  cov=0.8350 avg_|C|=2.150 exec=0.7700 help=0.2300 abstain=0.0000 unsafe_err=0.1650
  multi_split(500 splits): mean_cov=0.8988 (se=0.0012, exact=0.9005, std=0.0264, range=[0.7950, 0.9675], within_band_2se=True)

[ambiguity_shift] q_hat_nom=0.7799 -> q_hat_recal=0.9273 (coverage_drop=+0.6075, recal_gain=+0.6000)
  mode=conformal_stale_nom  cov=0.2925 avg_|C|=0.782 exec=0.5275 help=0.1275 abstain=0.3450 unsafe_err=0.3625
  mode=conformal_recal      cov=0.8925 avg_|C|=3.275 exec=0.2225 help=0.7775 abstain=0.0000 unsafe_err=0.0750
  mode=greedy_argmax        cov=0.3575 avg_|C|=1.000 exec=1.0000 help=0.0000 abstain=0.0000 unsafe_err=0.6425
  mode=fixed_threshold      cov=0.6750 avg_|C|=3.562 exec=0.4875 help=0.5125 abstain=0.0000 unsafe_err=0.3250
  recal_multi_split(500 splits): mean_cov=0.8997 (se=0.0012, exact=0.9005, std=0.0261, within_band_2se=True)

[alpha_sweep] n_calib=200 n_test=400
  alpha=0.05 target=0.95 k=191 q_hat=0.9479 cov=0.9625 avg_|C|=1.650 exec=0.4350 help=0.5650 abstain=0.0000 unsafe_err=0.0150
  alpha=0.10 target=0.90 k=181 q_hat=0.9083 cov=0.9375 avg_|C|=1.590 exec=0.4750 help=0.5250 abstain=0.0000 unsafe_err=0.0500
  alpha=0.15 target=0.85 k=171 q_hat=0.7402 cov=0.8625 avg_|C|=1.337 exec=0.6700 help=0.3300 abstain=0.0000 unsafe_err=0.1375
  alpha=0.20 target=0.80 k=161 q_hat=0.7161 cov=0.8300 avg_|C|=1.265 exec=0.7375 help=0.2625 abstain=0.0000 unsafe_err=0.1700
  alpha=0.30 target=0.70 k=141 q_hat=0.4959 cov=0.7400 avg_|C|=0.940 exec=0.9400 help=0.0000 abstain=0.0600 unsafe_err=0.2000

[small_calib_finite_sample] alpha=0.10 n_test=400
  n=5   k=6   q_hat=+inf   upper=1.0000 slack=0.1667 cov=1.0000 mean_cov(500)=1.0000 avg_|C|=6.000 help=1.0000 exec=0.0000
  n=8   k=9   q_hat=+inf   upper=1.0000 slack=0.1111 cov=1.0000 mean_cov(500)=1.0000 avg_|C|=6.000 help=1.0000 exec=0.0000
  n=9   k=9   q_hat=0.9698 upper=1.0000 slack=0.1000 cov=0.9925 mean_cov(500)=0.9031 avg_|C|=1.673 help=0.5500 exec=0.4500
  n=10  k=10  q_hat=0.9698 upper=0.9909 slack=0.0909 cov=0.9925 mean_cov(500)=0.9105 avg_|C|=1.673 help=0.5500 exec=0.4500
  n=19  k=18  q_hat=0.9682 upper=0.9500 slack=0.0500 cov=0.9925 mean_cov(500)=0.9040 avg_|C|=1.670 help=0.5475 exec=0.4525
  n=20  k=19  q_hat=0.9682 upper=0.9476 slack=0.0476 cov=0.9925 mean_cov(500)=0.9031 avg_|C|=1.670 help=0.5475 exec=0.4525
  n=50  k=46  q_hat=0.7709 upper=0.9196 slack=0.0196 cov=0.9000 mean_cov(500)=0.8995 avg_|C|=1.385 help=0.3725 exec=0.6275
  n=200 k=181 q_hat=0.7572 upper=0.9050 slack=0.0050 cov=0.8675 mean_cov(500)=0.9011 avg_|C|=1.327 help=0.3175 exec=0.6825
```

### 3.3 四类实验现象与工程洞察 \{#key-takeaways}

| 实验场景 | 核心实测对比 | 工程陷阱与架构洞察 |
| :--- | :--- | :--- |
| **`nominal_calibration`**（可交换基线对比 + 500 轮随机切分） | 主切分中 `conformal` 实测覆盖 **`0.9025`**（落入 `[0.9000, 0.9050]`），平均预测集大小 `1.448`，危险自主误执行率仅 **`0.0950`**；而 `greedy_argmax` 欠覆盖至 `0.7875`（`unsafe_err = 0.2125`），`fixed_threshold (τ=0.70)` 仍欠覆盖至 `0.8350`（`unsafe_err = 0.1650`）且求助时暴露全部 6 项导致平均预测集大小达 `2.150`；500 次随机可交换切分均值 `0.8988 ± 0.0012` 与理论精确期望 $181/201 = 0.9005$ 一致（单次切分标准差 `0.0264`，极差 `[0.7950, 0.9675]`） | **同时看清优势与方差**：共形预测相比未校准固定阈值同时压低误执行率与预测集体积；但单次有限切分受校准集抽样 Beta 方差影响仍可能波动（`std ≈ 0.026`），切勿把**边际期望保证**误当成每次单一部署切分的确定下限 |
| **`ambiguity_shift`**（分布漂移失校准 + 空集拒回退 + 目标域重校准） | 直接迁移名义阈值 $\hat{q}_{\text{nom}} = 0.7799$ 至高歧义 / OOD 漂移域时，覆盖率暴跌至 **`0.2925`**（较目标 `0.90` 跌落 `0.6075`），同时在平坦高熵 OOD 样本上触发 **`34.50%`**（138/400）的空集 **`FAIL_CLOSED_ABSTAIN`**（零回退 `argmax`）；经目标域重校准 $\hat{q}_{\text{recal}} = 0.9273$ 后，单次切分覆盖率回升至 **`0.8925`**（500 切分均值 **`0.8997 ± 0.0012`**）、`unsafe_err` 从 `greedy_argmax` 的 `0.6425` 压降至 **`0.0750`**，代价是诚实提高求助率至 `0.7775`（平均预测集大小 `3.275`） | **可交换性不是口头免责，而是生死线**：分布漂移下空集 `FAIL_CLOSED_ABSTAIN` 是重要的 OOD 早期告警信号；监控线上空集率与经验失覆盖率飙升时，应立即触发目标域重校准并收紧人工接管 |
| **`alpha_sweep`**（$\alpha \in \{0.05, 0.10, 0.15, 0.20, 0.30\}$ 帕累托扫描） | 随 $\alpha$ 从 `0.05` 增至 `0.30`：$k$（`191 → 141`）、$\hat{q}$（`0.9479 → 0.4959`）、覆盖率（`0.9625 → 0.7400`）、平均预测集大小（`1.650 → 0.940`）与求助率（`0.5650 → 0.0000`）严格单调下降，自主执行率（`0.4350 → 0.9400`）严格单调上升；同时 `unsafe_err` 从 `0.0150` 攀升至 `0.2000`，且在 $\alpha = 0.30$（$1 - \hat{q} = 0.5041$）处开始出现 `6.00%` 空集拒执行 | **把“安全—效率权衡”变成单一可调旋钮**：相比人工盲调经验概率阈值，调小 $\alpha$ 以可预测的求助代价换取更高的统计覆盖与更低的危险自主错误；调大 $\alpha$ 则需警惕门槛过严引发空集率上升 |
| **`small_calib_finite_sample`**（小样本 $k > n$ 与 $\frac{1}{n+1}$ 松弛收敛） | 当 $\alpha = 0.10$ 时：$n = 5$（$k = 6 > 5$）与 $n = 8$（$k = 9 > 8$）均触发 **$\hat{q} = +\infty$**，全集求助（平均预测集大小 `6.000`、`help = 1.0000`、`exec = 0.0000`、`cov = 1.0000`）；$n = 9$（$k = 9 \le 9$）首次产出有限阈值；随着 $n$ 从 `9` 增至 `200`，式 $\eqref{eq:cp-sandbox-coverage}$ 上界松弛项 $\frac{1}{n+1}$ 从 `0.1000` 收敛至 `0.0050`，500 次切分均值始终紧贴目标区间（`0.8995–0.9105`） | **样本太少就老实承认不知道**：$n < 1/\alpha - 1$ 时没有任何非平凡有限样本保证；而在工程中把校准集扩充至 $n \approx 100\text{–}200$ 既可把上界冗余压缩到 `< 1%`，也能显著减小单次校准抽样方差 |

## 4. 一键复现与 JSONL 轨迹审计 \{#reproduce}

```bash
cd codes/practices/robot-arm/conformal-abstention-sandbox

# 1. 运行全部 12 项确定性单元测试（含 AST 零第三方依赖、Decimal 精确秩与 JSONL 重聚合校验）
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 类实验（人类可读文本摘要）
python3 run_sandbox.py --experiment all --seed 42

# 3. 单独运行某一实验并输出严格 RFC 8259 JSON（allow_nan=False，+inf 表示为 q_hat=null + q_hat_is_inf=true）
python3 run_sandbox.py --experiment nominal_calibration --seed 42 --json
python3 run_sandbox.py --experiment ambiguity_shift --seed 42 --json
python3 run_sandbox.py --experiment alpha_sweep --seed 42 --json
python3 run_sandbox.py --experiment small_calib_finite_sample --seed 42 --json

# 4. 导出全部 8,000 条逐样本 UTF-8 JSONL 评估轨迹用于离线核验或绘图
python3 run_sandbox.py --experiment all --seed 42 --trace-out outputs/conformal_trace.jsonl
```

## 5. 关联阅读与下一步 \{#references}

- [RUA 理论第 9 章：具身失败检测、因果归因与不确定性对齐（AHA、REFLECT、KnowNo 与 Guardian）](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction)（理论主源：KnowNo 多选共形预测推导、可交换性边界与多步序列校准）
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox)（25 项纯 CPU 单测：MCP JSON-RPC 2.0 契约、单写者串行队列、制动限速与 `UNKNOWN_STATE` 自恢复）
- [异步 Action-Stop 解耦 RUA 调度与时延评测沙盒](/docs/practices/robot-arm/async-rua-latency-sandbox)（12 项纯 CPU 单测：动作-停止异步解耦、`QuickSpotter` 帧龄门禁与 $\gamma$ 时钟推进消融）
- [控制屏障函数（CBF-QP）实时安全滤波沙盒](/docs/practices/robot-arm/cbf-safety-filter-sandbox)（12 项纯 CPU 单测：2D 速度级 CBF-QP、对称死锁检测与漂移饱和不可行 `fail-closed`）
- [协作机器人物理安全包络与碰撞能量沙盒](/docs/practices/robot-arm/safety-envelope-sandbox)（16 项纯 CPU 单测：SSM 保护性分离距离、两体碰撞力/压强与严格 `operator_ack is True` 急停复位）
- [工程底座：物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto)（软件不确定性校准与硬接线 `STO / SS1` 功能安全的职责边界）
- [机械臂系列总览](/docs/practices/robot-arm/placeholder)
