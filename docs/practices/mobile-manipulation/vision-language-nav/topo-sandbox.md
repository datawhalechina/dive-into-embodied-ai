---
title: "语义拓扑图 VLN 规划与防死循环探索沙盒"
sidebar_label: "VLN 拓扑规划沙盒"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "纯 Python 3 标准库室内语义拓扑图 VLN 规划与防死循环探索沙盒：增量拓扑建图、动态封路与解封、heapq Dijkstra 确定性最短路径、访问频次惩罚前沿打分、周期成环守卫与诚实停机判据。"
---

import VlnTopoPlayground from '@site/src/components/docs/practices/VlnTopoPlayground';

# 语义拓扑图 VLN 规划与防死循环探索沙盒

在上一章 [视觉语言导航（VLN）实战](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) 中，我们梳理了从 3D 语义场景图、语义前沿探索到 RUA 长程编排的完整路线。然而，只停留在概念框图很容易掩盖四个反复导致导航失败的工程细节：

1. **动态封路时规划器是否真的重规划，而不是沿旧地图死磕或撞门？**
2. **当 VLM 代理对干扰物体给出持续偏高的语义分时，无访问惩罚的贪心前沿打分如何陷入双节点乒乓死循环？**
3. **单靠访问频次惩罚够不够？** 面对三节点高语义诱饵环路且目标根本不存在时，没有独立守卫的策略仍会把步数预算烧光。
4. **隔离诱饵节点时如果直接从图里删点，会不会顺带切断通往未知区域的唯一过道？**

为此，本实战在 [`codes/practices/mobile-manipulation/vln-topo-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/vln-topo-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / VLM 权重 / Habitat / Nav2）的语义拓扑图规划沙盒，配套 12 项确定性 `unittest` 单测、5 组室内拓扑场景与 3 种策略对照 CLI。

:::note[验证边界与参数来源声明]
本沙盒为**纯 CPU 离散室内语义拓扑图规划与防死循环验证原型**，不运行真实 VLM 推理、Habitat / Matterport3D / RxR / GOAT-Bench 基准评测或 Nav2 连续底盘控制。

文中权重参数（`alpha = 1.0`、`beta = 0.08`、`gamma = 0.35`、`visit_penalty = 0.25`、`max_node_visits = 3`）与各节点语义分 `V_sem` 均为**理想化确定性代理参数**，仅用于直观复现前沿打分退化、动态重规划、成环隔离与诚实停机机理，并非任何公开数据集的评测常数或真机标定值。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用仓内 `bimanual-impedance-sandbox` 与 `lipm-capture-point-sandbox` 的扁平纯标准库结构，沙盒由 4 个核心模块与 1 套确定性单测组成：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>5 场景 x 3 策略对照 CLI / JSON / JSONL"]
    SIM["simulation.py<br/>真值环境与动态封路事件 / 指标统计 / 审计轨迹"]
    MAP["topo_map.py<br/>SemanticTopoMap 增量建图与 heapq Dijkstra"]
    PLAN["planner.py<br/>前沿打分器 U_topo 与 AntiLoopVerifier"]
    TEST["tests/test_vln_topo_sandbox.py<br/>12 项零依赖确定性 unittest"]

    CLI --> SIM
    CLI --> PLAN
    SIM -->|"1 跳邻域观测与动态封路更新"| MAP
    SIM -->|"候选打分与成环审查"| PLAN
    PLAN -->|"最短可达路径查询"| MAP
    TEST -.->|"AST 审计与回归断言"| CLI
    TEST -.->|"单元测试"| MAP
    TEST -.->|"单元测试"| PLAN
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `topo_map.py` | 增量信念拓扑图、1 跳观测更新、动态封路/解封留痕、确定性 `heapq` Dijkstra 与隔离节点标记 | `TopoNode`、`TopoEdge`、`SemanticTopoMap`、`shortest_path`、`reachable_nodes`、`frontier_nodes` |
| `planner.py` | 扩展 [VLN 实战 §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) 的访问频次惩罚前沿打分器与独立防死循环验证器 | `PlannerConfig`、`compute_frontier_utility`、`score_candidates`、`AntiLoopVerifier`、`GuardDecision` |
| `simulation.py` | 真值环境定义、动态封路触发、闭环执行、`S_i / l_i / p_i / SPL` 核算与逐拍 JSONL trace 导出 | `ScenarioSpec`、`DynamicEdgeEvent`、`get_scenarios`、`run_episode`、`EpisodeResult` |
| `run_sandbox.py` | 批量对比 `naive_no_penalty`、`visit_penalty` 与 `visit_penalty_no_guard` 的 CLI，支持权重覆写与 `--json` / `--trace-out` | `run_benchmark`、`main` |
| `tests/test_vln_topo_sandbox.py` | AST 零第三方依赖审计、Dijkstra 平局裁决、动态封路/解封、隔离通行性、成环/访问上限/无绕行守卫、五场景对照与比特级确定性 | `TestPureStdlib`、`TestTopoMap`、`TestPlannerAndGuard`、`TestScenariosAndDeterminism` |

### 1.1 关键设计边界：信念图与真值图隔离 \{#belief-vs-truth}

为了杜绝规划器偷看全局答案，沙盒将状态严格拆成两层：

- **真值环境 `ScenarioSpec`**：持有完整节点表、边长、目标标记 `is_goal` 及按节点到访触发的动态封路事件 `DynamicEdgeEvent`。
- **在线信念图 `SemanticTopoMap`**：从空图起步，仅在机器人到达节点时通过 `_reveal_from_node` 获得当前节点、相邻 1 跳边及其封路状态、邻接节点坐标与代理语义分 `V_sem`；而节点是否真的是目标 `is_goal`，**必须物理到达该节点后才揭晓**。

这一设计保证了 `blocked_corridor_bypass` 中机器人不会提前绕开未知封路，也保证了 `semantic_trap_antiloop` 中机器人会先被高语义干扰房间吸引、实地复核失败后再触发防抖动与逃逸逻辑。

### 1.2 交互式浏览器演示台：VLN 拓扑规划与防死循环探索 \{#interactive-playground}

下面的纯 TypeScript 浏览器组件（零外部依赖）1:1 镜像 `topo_map.py`、`planner.py` 与 `simulation.py`，可在无 Python 环境下直接单步回放 5 组室内场景与 3 种对照策略，并实时验证以下工程机理：

- **点击边或键盘切换动态障碍**：在拓扑图 SVG 上点击任意**已观测边**（或聚焦下方对应边按钮后按 `Enter` / `Space`），即可对走廊实时封路或解封，观察 `replans` 计数、Dijkstra 规划路径绕行以及诚实停机判据的即时变化；
- **权重与访问上限消融**：拖拽 $\alpha$、$\beta$、$\gamma$、$\lambda$（`visit_penalty`）与 `max_node_visits`，对照下方候选用效分解表（$U_{\text{topo}}$、$V_{\text{sem}}$、$C_{\text{geo}}$、$I_{\text{exp}}$、$-\lambda n_t$）及同场景三策略汇总表；
- **隔离候选而不断边**：在 `semantic_trap_antiloop`（默认停在 `t = 4`）与 `dead_end_and_cycle_guard`（默认停在 `t = 7`）中，可直观看到被标记为「隔离」的诱饵节点仍保留通行连线，机器人可安全借道撤离或复核死胡同区域。

<VlnTopoPlayground />

:::note[浏览器代理与 Python 源码对照边界]
无手动障碍覆盖、使用默认权重时，该组件的全部 15 条回合结果（`success`、`stop_reason`、`moves`、`replans`、`cycles_detected`、`quarantined_nodes`、`trajectory` 与 `SPL`）及 3 组策略汇总均与 `python3 run_sandbox.py --scenario all --strategy all --json` 严格对齐。手动切换边障碍或调整权重仅用于在线教学推演，不改变后文第 4 节记录的 Python 3.14.5 基准输出，亦不代表真实 VLM 感知、Habitat 仿真或 Nav2 真机测试结果。
:::

## 2. 数学模型与防死循环判据 \{#math-and-guard}

### 2.1 扩展语义前沿效用打分器 \{#frontier-utility}

在 [VLN 实战 §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) 的概念前沿打分公式基础上，本沙盒显式加入**节点访问频次惩罚项** $-\lambda\, n_t(f)$：

$$
\begin{equation}\label{eq:vln-sb-frontier-utility}
U_{\text{topo}}(f \mid g, t) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f) - \lambda\, n_t(f)
\end{equation}
$$

其中未知探索信息增益项定义为：

$$
\begin{equation}\label{eq:vln-sb-info-gain}
I_{\text{exp}}(f) =
\begin{cases}
1 + \max(0,\, h_f), & \text{visited}(f) = \text{false} \\
0, & \text{visited}(f) = \text{true}
\end{cases}
\end{equation}
$$

式 $\eqref{eq:vln-sb-frontier-utility}$ 与式 $\eqref{eq:vln-sb-info-gain}$ 中各符号含义与默认示例取值如下：

| 符号 | 含义 | 代码实现与示例默认值 |
| :--- | :--- | :--- |
| $f$ | 当前可到达且未被隔离的候选节点 | 来自 `tmap.reachable_nodes(current)`，排除当前节点与 `quarantined=True` 节点 |
| $V_{\text{sem}}(f, g)$ | 目标 $g$ 对应的语义相关性代理分 | 节点静态属性 `semantic_score`，代表上游 VLM 代理置信度 |
| $C_{\text{geo}}(x_t, f)$ | 当前位姿节点 $x_t$ 到 $f$ 的最短可达拓扑路径代价 | 由 `SemanticTopoMap` 上的 `heapq` Dijkstra 实时计算，单位 `m` |
| $I_{\text{exp}}(f)$ | 未知探索信息增益 | 未访节点取 $1 + \max(0, h_f)$，已访节点归零 |
| $h_f$ | 未探索邻域线索强度 | `unknown_hint >= 0`，仅在首次观测时写入、到达核验后清零 |
| $n_t(f)$ | 截至时刻 $t$ 节点 $f$ 的物理到访次数 | `visit_count`（非负整数） |
| $\alpha, \beta, \gamma$ | 语义引导、路径代价与探索增益权衡系数 | 理想化示例值：`1.0`、`0.08`、`0.35` |
| $\lambda \ge 0$ | 单次重访惩罚权重 `visit_penalty` | `naive_no_penalty` 取 `0.0`（完全退化为基线方程）；其余模式取 `0.25` |

### 2.2 确定性 Dijkstra 平局裁决与隔离通行性 \{#dijkstra-and-quarantine}

多条走廊长度完全相等时，若依赖哈希集合遍历顺序，规划结果会在不同运行环境下漂移。`topo_map.py` 采用三元字典序键严格固化平局裁决：

1. 先比较保留 9 位小数的路径累计代价 `round(cost, 9)`；
2. 代价相同时比较跳数 `hops`；
3. 仍相同时按节点 ID 元组 `path_tuple` 字典序取最小者。

同时，当防死循环守卫触发并调用 `set_quarantined(node_id, True)` 时，仅将该节点**从可选目标候选集中屏蔽**，**绝不删除其相连边**。这样机器人仍可安全“借道穿过”已隔离的房间或走廊，避免把死胡同外唯一通向目标的桥节点误封死（参见单测 `test_quarantine_preserves_transit_connectivity`）。

### 2.3 AntiLoopVerifier 周期成环检测与诚实停机 \{#antiloop-verifier}

`AntiLoopVerifier` 与规划器解耦，在每次决策前依次审查轨迹历史 $H_t = (v_0, v_1, \dots, v_t)$ 与节点访问计数：

1. **连续周期成环检测**：查找最小周期 $p \in [p_{\min}, p_{\max}]$（默认 `cycle_min_period = 2`，`cycle_max_period = 6`），满足末尾连续重复两次且包含至少两个不同节点：

$$
\begin{equation}\label{eq:vln-sb-cycle-guard}
\exists\, p \in \{p_{\min}, \dots, p_{\max}\}:\;
(v_{t-2p+1}, \dots, v_{t-p}) = (v_{t-p+1}, \dots, v_t),
\qquad
\bigl|\{v_{t-p+1}, \dots, v_t\}\bigr| \ge 2
\end{equation}
$$

满足式 $\eqref{eq:vln-sb-cycle-guard}$ 时发出 `CYCLE_DETECTED`，在守卫启用模式下将环上节点标记隔离并触发重规划；若全部环上节点此前已处于隔离态（表示机器人只是借道撤离），则不重复记为新环路。

2. **单节点访问上限**：若当前节点 `visit_count > max_node_visits`（默认 `3`）且尚未形成规则周期，发出 `VISIT_CAP_EXCEEDED` 并隔离当前节点。
3. **诚实停机判据**：当 `tmap.frontier_nodes(current)` 为空（已无未访且未隔离的可达前沿）时，绝不虚报完成（`claimed_done = False`，`honest_stop = True`）：
   - 若地图中已观测到封路边（或全部可达区域已探索完但未见目标），输出 **`NO_VALIDATED_BYPASS`**；
   - 若存在被周期/访问上限隔离的候选节点，输出 **`CYCLE_GUARD_STOP`**。

```mermaid
flowchart TD
    ARR["到达节点并揭露 1 跳邻域与封路事件"] --> GOAL{"is_goal 为真?"}
    GOAL -->|"是"| DONE["停机：GOAL_REACHED / claimed_done=true"]
    GOAL -->|"否"| CHK["AntiLoopVerifier.check_motion"]
    CHK -->|"CYCLE_DETECTED 或 VISIT_CAP_EXCEEDED"| Q["启用守卫时隔离相关节点并标记重规划"]
    CHK -->|"OK"| EXH{"是否仍有未访未隔离可达前沿?"}
    Q --> EXH
    EXH -->|"否 且 存在封路或已遍历"| STOP1["诚实停机：NO_VALIDATED_BYPASS / claimed_done=false"]
    EXH -->|"否 且 曾触发隔离"| STOP2["诚实停机：CYCLE_GUARD_STOP / claimed_done=false"]
    EXH -->|"是"| SCORE["对可达非隔离候选计算 U_topo 并按确定性键排序"]
    SCORE --> MOVE["沿 Dijkstra 最短路径前进一步"]
    MOVE --> ARR
```

### 2.4 指标口径与双维度汇总 \{#metrics-convention}

单回合路径效率对齐 [VLN 实战 §2](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics)：

$$
\begin{equation}\label{eq:vln-sb-spl}
\text{SPL}_i = S_i\,\frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

其中 $l_i$ 取**计入永久封路事件后的真值最短可达路径长度**，$p_i$ 为机器人实际走过的总边长；对于不可达或无目标场景（`blocked_no_bypass`、`dead_end_and_cycle_guard`），$l_i$ 未定义、`S_i = 0`、`SPL_i = 0.0`。因此汇总表同时报告**全 5 场景均值**（`sr_all` / `spl_all`）、**3 个可达场景均值**（`sr_reachable` / `spl_reachable`）以及**2 个不可达场景的诚实停机率**（`honest_stop_rate_unreachable`），把“没走到目标”与“安全拒绝虚报”清晰分开。

## 3. 五组确定性室内拓扑场景 \{#scenarios}

| 场景名 | 目标可达性 | 结构与动态事件 | 核心检验能力 |
| :--- | :---: | :--- | :--- |
| `nominal` | 可达 | 6 节点多房间公寓，语义梯度清晰、无封路；`foyer -> living -> hallway -> kitchen` 最短 `7.5 m` | 增量发现与基线最短路径 `SPL = 1.0` |
| `blocked_corridor_bypass` | 可达 | 到达 `corridor_gate` 时触发 `(corridor_gate, lab_goal)` 封路；绕行北廊 `north_hall -> pantry -> lab_goal`（事件后 `l_i = 11.0 m`） | 动态封路感知、`heapq` Dijkstra 实时重规划与绕行代价量化 |
| `blocked_no_bypass` | 不可达 | 到达 `main_door` 时唯一通向 `server_goal` 的防火门关闭（`fire_door_closed`），无绕行路径 | `NO_VALIDATED_BYPASS` 诚实停机，杜绝原地往返空转 |
| `semantic_trap_antiloop` | 可达 | 两个相邻高分干扰房 `trap_a (0.95)` 与 `trap_b (0.90)` 构成语义诱饵，真目标位于低分东廊 `corridor_east (0.15)` 后（`l_i = 6.0 m`） | 对比无惩罚死循环、仅靠访问惩罚慢逃逸与周期守卫快速逃逸的 `SPL` 差距 |
| `dead_end_and_cycle_guard` | 不可达 | `loop_a (0.95) - loop_b (0.93) - loop_c (0.91)` 三节点高分环路 + 死胡同 `storage (0.25)`，场景中无目标 | 端到端触发周期 3 成环检测、隔离环路、复核死胡同并 `CYCLE_GUARD_STOP` |

三种对照策略如下：

- **`naive_no_penalty`**：`visit_penalty = 0.0`，关闭 `AntiLoopVerifier`，仅靠步数上限兜底。
- **`visit_penalty_no_guard`**：`visit_penalty = 0.25`，关闭 `AntiLoopVerifier`，检验纯惩罚项的能力与短板。
- **`visit_penalty`**：`visit_penalty = 0.25`，启用 `AntiLoopVerifier`（`cycle_min_period = 2`、`cycle_max_period = 6`、`max_node_visits = 3`）。

## 4. 实测验证结果：纯 CPU · Python 3.14.5 \{#experiments}

以下命令均在 `codes/practices/mobile-manipulation/vln-topo-sandbox/` 下真实执行，零外部依赖。

### 4.1 确定性单元测试 \{#unit-tests}

```text
test_antiloop_verifier_cycle_visit_cap_and_no_bypass (test_vln_topo_sandbox.TestPlannerAndGuard.test_antiloop_verifier_cycle_visit_cap_and_no_bypass) ... ok
test_frontier_utility_reduces_to_baseline_and_penalizes_visits (test_vln_topo_sandbox.TestPlannerAndGuard.test_frontier_utility_reduces_to_baseline_and_penalizes_visits) ... ok
test_quarantine_preserves_transit_connectivity (test_vln_topo_sandbox.TestPlannerAndGuard.test_quarantine_preserves_transit_connectivity) ... ok
test_zero_third_party_dependencies (test_vln_topo_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok
test_bit_determinism_and_cli_json_jsonl_export (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_bit_determinism_and_cli_json_jsonl_export) ... ok
test_blocked_no_bypass_honest_stop (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_blocked_no_bypass_honest_stop) ... ok
test_dead_end_and_cycle_guard_honest_stop (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_dead_end_and_cycle_guard_honest_stop) ... ok
test_nominal_and_blocked_corridor_bypass (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_nominal_and_blocked_corridor_bypass) ... ok
test_semantic_trap_antiloop_strategy_comparison (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_semantic_trap_antiloop_strategy_comparison) ... ok
test_dijkstra_shortest_path_and_deterministic_tie_break (test_vln_topo_sandbox.TestTopoMap.test_dijkstra_shortest_path_and_deterministic_tie_break) ... ok
test_dynamic_block_and_unblock_updates_reachability (test_vln_topo_sandbox.TestTopoMap.test_dynamic_block_and_unblock_updates_reachability) ... ok
test_frontier_excludes_visited_quarantined_and_unreachable (test_vln_topo_sandbox.TestTopoMap.test_frontier_excludes_visited_quarantined_and_unreachable) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.078s

OK
```

### 4.2 全矩阵策略对照输出 \{#strategy-matrix}

直接摘自 `python3 run_sandbox.py --scenario all --strategy all`：

```text
=== Episode Results ===
scenario                 | strategy               | S_i | honest | stop_reason           | l_i_m | p_i_m | SPL    | moves | replans | cycles | quarantined         
-------------------------+------------------------+-----+--------+-----------------------+-------+-------+--------+-------+---------+--------+---------------------
nominal                  | naive_no_penalty       | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
nominal                  | visit_penalty          | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
nominal                  | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
blocked_corridor_bypass  | naive_no_penalty       | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_corridor_bypass  | visit_penalty          | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_corridor_bypass  | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_no_bypass        | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 53.0  | 0.0    | 18    | 1       | 14     | -                   
blocked_no_bypass        | visit_penalty          | 0   | True   | NO_VALIDATED_BYPASS   | -     | 10.5  | 0.0    | 4     | 1       | 0      | -                   
blocked_no_bypass        | visit_penalty_no_guard | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 48.0  | 0.0    | 18    | 1       | 4      | -                   
semantic_trap_antiloop   | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | 6.0   | 40.0  | 0.0    | 20    | 0       | 16     | -                   
semantic_trap_antiloop   | visit_penalty          | 1   | False  | GOAL_REACHED          | 6.0   | 18.0  | 0.3333 | 8     | 1       | 1      | trap_a,trap_b       
semantic_trap_antiloop   | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 6.0   | 22.0  | 0.2727 | 10    | 0       | 4      | -                   
dead_end_and_cycle_guard | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 40.0  | 0.0    | 20    | 0       | 12     | -                   
dead_end_and_cycle_guard | visit_penalty          | 0   | True   | CYCLE_GUARD_STOP      | -     | 19.5  | 0.0    | 9     | 1       | 1      | loop_a,loop_b,loop_c
dead_end_and_cycle_guard | visit_penalty_no_guard | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 43.0  | 0.0    | 20    | 0       | 4      | -                   

=== Strategy Summary ===
strategy               | episodes | sr_all | spl_all | reachable_episodes | sr_reachable | spl_reachable | unreachable_episodes | honest_stop_rate_unreachable | total_moves | total_replans | total_cycles
-----------------------+----------+--------+---------+--------------------+--------------+---------------+----------------------+------------------------------+-------------+---------------+-------------
naive_no_penalty       | 5        | 0.4    | 0.3467  | 3                  | 0.6667       | 0.5778        | 2                    | 0.0                          | 67          | 2             | 42          
visit_penalty          | 5        | 0.6    | 0.4133  | 3                  | 1.0          | 0.6889        | 2                    | 1.0                          | 30          | 4             | 2           
visit_penalty_no_guard | 5        | 0.6    | 0.4012  | 3                  | 1.0          | 0.6687        | 2                    | 0.0                          | 57          | 2             | 12          
```

关键对照结论：

- **访问惩罚 vs 无惩罚**：在 `semantic_trap_antiloop` 中，`naive_no_penalty` 在 `trap_a` 与 `trap_b` 之间乒乓打转 `20` 步直至耗尽预算（`cycles = 16`、`S_i = 0`）；加入访问惩罚后即便不启用守卫也能逃逸抵达目标（`10` 步、`SPL = 0.2727`）。
- **独立守卫的增量价值**：叠加 `AntiLoopVerifier` 后，`semantic_trap_antiloop` 进一步压缩至 `8` 步（`SPL = 0.3333`、`cycles = 1`）；在两个不可达场景中，总步数从 `visit_penalty_no_guard` 的 `18 + 20 = 38` 步降至 `4 + 9 = 13` 步，且诚实停机率由 `0.0` 提升至 `1.0`。跨全 5 场景累计步数从 `67`（无惩罚）/ `57`（纯惩罚）降至 `30`，总成环事件从 `42` / `12` 降至 `2`。

### 4.3 典型成环守卫 JSON 轨迹摘录 \{#guard-traces}

在 `dead_end_and_cycle_guard` 上运行 `python3 run_sandbox.py --scenario dead_end_and_cycle_guard --strategy visit_penalty --json` 后，真实记录到的轨迹与守卫裁决序列如下：

```text
trajectory:
  ["start_hall", "atrium", "loop_a", "loop_b", "loop_c", "loop_a", "loop_b", "loop_c", "loop_b", "storage"]

guard_events (step 7 -> step 9):
  step 7: CYCLE_DETECTED (period=3, cycle_nodes=["loop_a", "loop_b", "loop_c"], quarantined loop_a/loop_b/loop_c)
  step 9: CYCLE_GUARD_STOP (node_id="storage", visit_count=1)
```

注意第 7 步之后，机器人仍经由已隔离节点 `loop_b` 安全借道前往唯一未访死胡同 `storage` 复核，确认无目标后才在第 9 步发出 `CYCLE_GUARD_STOP`（`claimed_done = false`、`honest_stop = true`），验证了“隔离候选而不截断拓扑通行”的设计。

同样，在 `semantic_trap_antiloop` 上运行 `visit_penalty` 时，第 4 步准确捕获周期 2 成环 `trap_a -> trap_b` 并隔离两处诱饵，随后经 `trap_a -> junction -> corridor_east` 抵达 `workshop_goal`（`moves = 8`、`p_i = 18.0 m`、`SPL = 0.3333`、`cycles_detected = 1`）。

## 5. 一键复现与 JSONL 轨迹导出 \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/vln-topo-sandbox

# 1. 运行全部 12 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 组场景 × 3 种策略矩阵对照
python3 run_sandbox.py --scenario all --strategy all

# 3. 输出单场景结构化 JSON 或覆写惩罚系数做消融
python3 run_sandbox.py --scenario semantic_trap_antiloop --json
python3 run_sandbox.py --scenario semantic_trap_antiloop --visit-penalty 0.50

# 4. 导出逐拍 JSONL 轨迹（包含 known_nodes、blocked_edges、guard_status 与 utility）
python3 run_sandbox.py --scenario semantic_trap_antiloop --strategy visit_penalty \
  --trace-out outputs/trap_guarded.jsonl
```

## 6. 验证边界与关联阅读 \{#references}

:::caution[工程边界提示]
本沙盒刻意抽象掉了几何感知、里程计漂移、碰撞动力学与开放词表 VLM 推理噪声，用于低成本固化**拓扑重规划与防死循环状态机逻辑**。面向真实室内机器人上线时，仍须叠加：连续 SLAM / Nav2 局部避障、近距双视角语义重验证、带原始时间戳的帧龄/定位残差门禁，以及独立于软件栈的硬件急停 / STO 回路。
:::

- [视觉语言导航（VLN）实战主章](/docs/practices/mobile-manipulation/vision-language-nav/placeholder)（[§3.1 语义场景图与前沿公式](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) · [§5 失效模式矩阵](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes)）
- [具身导航 VLA 与流式 VLN 基础模型前沿指南：NaVILA、Uni-NaVid、StreamVLN 与 InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models)（对照 [长程失效模式与确定性安全回退](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models#long-horizon-failures-and-fallbacks)）
- [建图与自主导航实战（SLAM + Nav2）](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
- [移动底盘 + 机械臂协同操作实战](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- 站内同风格确定性外壳与沙盒：[Quaddle 第 9 章：具身 Harness 架构](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)
