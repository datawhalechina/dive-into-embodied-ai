# 语义拓扑图 VLN 规划与防死循环探索沙盒（纯 CPU · 零外部依赖）

本目录提供与 [语义拓扑图 VLN 规划与防死循环探索沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) 对应的**纯 Python 3 标准库**室内语义拓扑图规划沙盒，无需 GPU、VLM 权重、Habitat、Nav2 或任何第三方包即可复现：

- `topo_map.py`：增量语义拓扑图 `SemanticTopoMap`（真值环境与机器人在线信念图严格隔离）、1 跳邻域逐步揭露、动态封路/解封与事件留痕、`heapq` Dijkstra 最短可达路径（按 `(round(cost, 9), hops, path_tuple)` 确定性平局裁决）及隔离节点保持通行拓扑语义。
- `planner.py`：在 [VLN 实战 §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) 概念前沿效用方程基础上扩展访问频次惩罚项的确定性前沿打分器 `U_topo(f | g, t)`，以及独立 `AntiLoopVerifier`（周期 `p ∈ [2, 6]` 成环检测、单节点访问上限、`NO_VALIDATED_BYPASS` 与 `CYCLE_GUARD_STOP` 诚实停机判据）。
- `simulation.py`：五组确定性室内拓扑场景（`nominal`、`blocked_corridor_bypass`、`blocked_no_bypass`、`semantic_trap_antiloop`、`dead_end_and_cycle_guard`），支持闭环执行、动态封路触发、真实 `S_i / l_i / p_i / SPL` 指标统计与逐拍 JSONL 轨迹导出。
- `run_sandbox.py`：一键对照 `naive_no_penalty`、`visit_penalty` 与 `visit_penalty_no_guard` 三种策略的 CLI（支持 `--scenario`、`--strategy`、`--json`、`--trace-out` 及权重覆写参数）。
- `tests/test_vln_topo_sandbox.py`：12 项确定性 `unittest` 单元测试（含 AST 零第三方依赖审计、Dijkstra 平局裁决、动态封路/解封、隔离节点通行性、成环/访问上限/无绕行守卫、五场景策略对照、比特级确定性与 CLI JSON/JSONL 导出）。

## 快速运行

在 `codes/practices/mobile-manipulation/vln-topo-sandbox/` 目录下执行：

```bash
# 1. 运行全部确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 5 组场景 × 3 种策略对照实验
python3 run_sandbox.py --scenario all --strategy all

# 3. 输出结构化 JSON 或导出单回合逐拍 JSONL 轨迹
python3 run_sandbox.py --scenario semantic_trap_antiloop --json
python3 run_sandbox.py --scenario semantic_trap_antiloop --strategy visit_penalty \
  --trace-out outputs/trap_guarded.jsonl
```

## 验证边界声明

本沙盒为**纯 CPU 离散语义拓扑图规划与防死循环验证原型**；权重系数 `alpha / beta / gamma / visit_penalty` 与各节点语义分 `V_sem` 均为**理想化确定性代理参数**，并非真实 VLM 推理分数、Habitat/Matterport3D/RxR/GOAT-Bench 基准结果或 Nav2 连续控制评测。真机部署仍须结合连续定位建图、局部避障、视觉重验证与独立硬件急停/STO 回路。
