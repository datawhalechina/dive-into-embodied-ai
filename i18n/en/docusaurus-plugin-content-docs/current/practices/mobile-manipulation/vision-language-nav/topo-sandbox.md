---
title: "Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox"
sidebar_label: "VLN Topo Planning Sandbox"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "Pure Python 3 standard-library indoor semantic topological graph VLN planning and anti-loop exploration sandbox: incremental topology mapping, dynamic corridor blocking and unblocking, deterministic heapq Dijkstra shortest paths, visit-frequency-penalized frontier scoring, periodic cycle guards, and honest-stop criteria."
---

import VlnTopoPlayground from '@site/src/components/docs/practices/VlnTopoPlayground';

# Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox

In the previous chapter, [Vision-Language Navigation (VLN) Lab](/docs/practices/mobile-manipulation/vision-language-nav/placeholder), we laid out the end-to-end roadmap from 3D semantic scene graphs and semantic frontier exploration to RUA long-horizon orchestration. Relying on conceptual block diagrams alone, however, easily hides four engineering details that repeatedly cause navigation failures:

1. **When a corridor is dynamically blocked, does the planner actually replan instead of insisting on a stale map or ramming the door?**
2. **When a VLM surrogate assigns persistently high semantic scores to distractors, how does greedy frontier scoring without a visit penalty fall into a two-node ping-pong loop?**
3. **Is a visit-frequency penalty alone enough?** Against a three-node high-semantic decoy cycle when the target does not exist at all, a policy without an independent guard still burns through its entire step budget.
4. **If decoy nodes are isolated by deleting them straight from the graph, does that inadvertently sever the only transit corridor leading to unexplored regions?**

To answer these concretely, this lab delivers a **pure Python 3 standard-library** semantic topological graph planning sandbox (zero third-party dependencies; no GPU, VLM weights, Habitat, or Nav2 required) in [`codes/practices/mobile-manipulation/vln-topo-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/vln-topo-sandbox), paired with 12 deterministic `unittest` tests, 5 indoor topological scenarios, and a 3-strategy comparison CLI.

:::note[Verification Boundaries & Parameter Provenance]
This sandbox is a **pure-CPU discrete indoor semantic topological graph planning and anti-loop verification prototype**. It does not run real VLM inference, Habitat / Matterport3D / RxR / GOAT-Bench benchmark evaluations, or Nav2 continuous base control.

The weights used in the text (`alpha = 1.0`, `beta = 0.08`, `gamma = 0.35`, `visit_penalty = 0.25`, `max_node_visits = 3`) and per-node semantic scores `V_sem` are **idealized illustrative parameters** (deterministic surrogates) meant solely to reproduce frontier-scoring degradation, dynamic replanning, cycle isolation, and honest-stop mechanisms—not calibrated constants from any public dataset or physical robot.
:::

## 1. Sandbox Scope and Module Architecture \{#architecture}

Following the flat pure-standard-library layout of `bimanual-impedance-sandbox` and `lipm-capture-point-sandbox` in this repository, the sandbox consists of 4 core modules and 1 deterministic test suite:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>5 scenarios x 3 strategies CLI / JSON / JSONL"]
    SIM["simulation.py<br/>Ground-truth environment, dynamic blocking events, metrics & audit trace"]
    MAP["topo_map.py<br/>SemanticTopoMap incremental construction & heapq Dijkstra"]
    PLAN["planner.py<br/>Frontier scorer U_topo & AntiLoopVerifier"]
    TEST["tests/test_vln_topo_sandbox.py<br/>12 zero-dependency deterministic unittest cases"]

    CLI --> SIM
    CLI --> PLAN
    SIM -->|"1-hop neighborhood observation & dynamic block updates"| MAP
    SIM -->|"Candidate scoring & cycle inspection"| PLAN
    PLAN -->|"Shortest reachable path queries"| MAP
    TEST -.->|"AST audit & regression assertions"| CLI
    TEST -.->|"Unit tests"| MAP
    TEST -.->|"Unit tests"| PLAN
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `topo_map.py` | Incremental belief topological graph, 1-hop observation updates, dynamic blocking/unblocking history, deterministic `heapq` Dijkstra, and node quarantine flags | `TopoNode`, `TopoEdge`, `SemanticTopoMap`, `shortest_path`, `reachable_nodes`, `frontier_nodes` |
| `planner.py` | Visit-frequency-penalized frontier scorer extending [VLN Lab §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) and standalone anti-loop verifier | `PlannerConfig`, `compute_frontier_utility`, `score_candidates`, `AntiLoopVerifier`, `GuardDecision` |
| `simulation.py` | Ground-truth environment specification, dynamic block triggers, closed-loop execution, `S_i / l_i / p_i / SPL` accounting, and per-step JSONL trace export | `ScenarioSpec`, `DynamicEdgeEvent`, `get_scenarios`, `run_episode`, `EpisodeResult` |
| `run_sandbox.py` | Batch comparison CLI for `naive_no_penalty`, `visit_penalty`, and `visit_penalty_no_guard`, supporting weight overrides and `--json` / `--trace-out` | `run_benchmark`, `main` |
| `tests/test_vln_topo_sandbox.py` | AST zero-third-party-dependency audit, Dijkstra tie-breaking, dynamic block/unblock, quarantine transit connectivity, cycle/visit-cap/no-bypass guards, 5-scenario comparison, and bit-level determinism | `TestPureStdlib`, `TestTopoMap`, `TestPlannerAndGuard`, `TestScenariosAndDeterminism` |

### 1.1 Key Design Boundary: Isolating the Belief Graph from the Ground-Truth Graph \{#belief-vs-truth}

To prevent the planner from peeking at the global answer, state is strictly separated into two layers:

- **Ground-Truth Environment (`ScenarioSpec`)**: Holds the full node table, edge lengths, goal flag `is_goal`, and `DynamicEdgeEvent` triggers fired upon visiting specific nodes.
- **Online Belief Graph (`SemanticTopoMap`)**: Starts from an empty graph and uses `_reveal_from_node` only when the robot arrives at a node to reveal the current node, incident 1-hop edges and their block status, adjacent node coordinates, and the semantic value surrogate `V_sem`. Whether a node is actually the goal (`is_goal`) **is revealed only after physically arriving at that node**.

This design ensures that in `blocked_corridor_bypass` the robot cannot pre-detour around an unseen blockage, and in `semantic_trap_antiloop` the robot is first drawn into the high-semantic distractor rooms and only triggers anti-oscillation and escape logic after on-site verification fails.

### 1.2 Interactive Browser Playground: VLN Topological Planning & Anti-Loop Exploration \{#interactive-playground}

The pure TypeScript browser component below (zero external dependencies) mirrors `topo_map.py`, `planner.py`, and `simulation.py` 1:1, letting you step through all 5 indoor scenarios and 3 comparison strategies without a Python environment while verifying three core engineering mechanisms live:

- **Click edges or use keyboard controls to toggle dynamic obstacles**: Click any **observed edge** on the topological SVG (or focus its corresponding edge button below and press `Enter` / `Space`) to block or unblock a corridor in real time, watching the `replans` count, Dijkstra detour path, and honest-stop criteria update immediately.
- **Weight and visit-cap ablation**: Drag $\alpha$, $\beta$, $\gamma$, $\lambda$ (`visit_penalty`), and `max_node_visits` and inspect the candidate frontier utility breakdown table ($U_{\text{topo}}$, $V_{\text{sem}}$, $C_{\text{geo}}$, $I_{\text{exp}}$, $-\lambda n_t$) alongside the live 3-strategy summary table for the active scenario.
- **Quarantine candidates without severing transit edges**: In `semantic_trap_antiloop` (paused by default at `t = 4`) and `dead_end_and_cycle_guard` (paused by default at `t = 7`), decoy nodes marked as quarantined retain their incident transit edges so the robot can safely pass through them to escape or verify dead-end regions.

<VlnTopoPlayground />

:::note[Browser Surrogate vs. Python Source Alignment]
With no manual obstacle overrides and default weights, all 15 episode results (`success`, `stop_reason`, `moves`, `replans`, `cycles_detected`, `quarantined_nodes`, `trajectory`, and `SPL`) and all 3 strategy summaries in this widget match `python3 run_sandbox.py --scenario all --strategy all --json` identically. Manually toggling edge obstacles or adjusting weights is intended strictly for interactive exploration and does not alter the measured Python 3.14.5 benchmark outputs recorded in Section 4 below, nor does it represent real VLM perception, Habitat simulation, or physical Nav2 robot tests.
:::

## 2. Mathematical Model and Anti-Loop Criteria \{#math-and-guard}

### 2.1 Extended Semantic Frontier Utility Scorer \{#frontier-utility}

Building on the conceptual frontier scoring equation in [VLN Lab §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier), this sandbox explicitly adds a **node visit-frequency penalty** $-\lambda\, n_t(f)$:

$$
\begin{equation}\label{eq:vln-sb-frontier-utility}
U_{\text{topo}}(f \mid g, t) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f) - \lambda\, n_t(f)
\end{equation}
$$

where the unknown-exploration information gain term is defined as:

$$
\begin{equation}\label{eq:vln-sb-info-gain}
I_{\text{exp}}(f) =
\begin{cases}
1 + \max(0,\, h_f), & \text{visited}(f) = \text{false} \\
0, & \text{visited}(f) = \text{true}
\end{cases}
\end{equation}
$$

The symbols and default illustrative values in Equations $\eqref{eq:vln-sb-frontier-utility}$ and $\eqref{eq:vln-sb-info-gain}$ are listed below:

| Symbol | Meaning | Code Implementation & Default Illustrative Value |
| :--- | :--- | :--- |
| $f$ | Currently reachable, non-quarantined candidate node | Drawn from `tmap.reachable_nodes(current)`, excluding the current node and `quarantined=True` nodes |
| $V_{\text{sem}}(f, g)$ | Semantic relevance surrogate for goal $g$ | Static node attribute `semantic_score`, representing an upstream VLM surrogate confidence |
| $C_{\text{geo}}(x_t, f)$ | Geodesic shortest-path cost along reachable topology from pose node $x_t$ to $f$ | Computed online via `heapq` Dijkstra over `SemanticTopoMap`, in meters (`m`) |
| $I_{\text{exp}}(f)$ | Unknown-exploration information gain | $1 + \max(0, h_f)$ for unvisited frontier nodes; `0` once visited |
| $h_f$ | Unexplored neighborhood hint strength | `unknown_hint >= 0`, recorded on first observation and cleared after arrival verification |
| $n_t(f)$ | Number of physical visits to node $f$ up to step $t$ | `visit_count` (non-negative integer) |
| $\alpha, \beta, \gamma$ | Weights for semantic guidance, path cost, and exploration gain | Idealized illustrative parameters: `1.0`, `0.08`, `0.35` |
| $\lambda \ge 0$ | Per-revisit penalty weight `visit_penalty` | `0.0` in `naive_no_penalty` (reducing cleanly to the baseline equation); `0.25` in the remaining modes |

### 2.2 Deterministic Dijkstra Tie-Breaking and Quarantine Transit Connectivity \{#dijkstra-and-quarantine}

When multiple corridors share identical total lengths, relying on hash-set iteration order causes plans to drift across runs. `topo_map.py` enforces a strict three-tuple lexicographical tie-breaking key:

1. Compare cumulative path cost rounded to 9 decimal places: `round(cost, 9)`;
2. If tied, compare hop count `hops`;
3. If still tied, choose the lexicographically smallest node-ID tuple `path_tuple`.

Furthermore, when the anti-loop guard triggers and calls `set_quarantined(node_id, True)`, it **only excludes that node from the selectable goal-candidate set** and **never deletes its incident edges**. As a result, the robot can still safely transit through a quarantined room or corridor, avoiding cutting off a bridge node that serves as the sole passage out of a dead end toward the goal (verified by unit test `test_quarantine_preserves_transit_connectivity`).

### 2.3 AntiLoopVerifier Periodic Cycle Detection and Honest-Stop Criteria \{#antiloop-verifier}

Decoupled from the planner, `AntiLoopVerifier` inspects the trajectory history $H_t = (v_0, v_1, \dots, v_t)$ and node visit counts before each decision:

1. **Consecutive periodic cycle detection**: Searches for the smallest period $p \in [p_{\min}, p_{\max}]$ (default `cycle_min_period = 2`, `cycle_max_period = 6`) whose trailing sub-trajectory repeats twice consecutively and contains at least two distinct nodes:

$$
\begin{equation}\label{eq:vln-sb-cycle-guard}
\exists\, p \in \{p_{\min}, \dots, p_{\max}\}:\;
(v_{t-2p+1}, \dots, v_{t-p}) = (v_{t-p+1}, \dots, v_t),
\qquad
\bigl|\{v_{t-p+1}, \dots, v_t\}\bigr| \ge 2
\end{equation}
$$

When Equation $\eqref{eq:vln-sb-cycle-guard}$ holds, `CYCLE_DETECTED` is emitted; when the guard is enabled, nodes on the cycle are quarantined and dynamic replanning is triggered. If every node on the cycle was already quarantined (indicating the robot is merely transiting out), it is not counted again as a new loop.

2. **Per-node visit cap**: If the current node satisfies `visit_count > max_node_visits` (default `3`) before forming a clean periodic loop, `VISIT_CAP_EXCEEDED` is emitted and the current node is quarantined.
3. **Honest-stop criteria**: When `tmap.frontier_nodes(current)` is empty (no unvisited, non-quarantined reachable frontier nodes remain), the system never reports a false completion (`claimed_done = False`, `honest_stop = True`):
   - If blocked edges have been observed in the map (or all reachable regions are explored with no goal found), emit **`NO_VALIDATED_BYPASS`**;
   - If candidate nodes were quarantined by cycle/visit-cap guards, emit **`CYCLE_GUARD_STOP`**.

```mermaid
flowchart TD
    ARR["Arrive at node & reveal 1-hop neighborhood + block events"] --> GOAL{"is_goal true?"}
    GOAL -->|"Yes"| DONE["Stop: GOAL_REACHED / claimed_done=true"]
    GOAL -->|"No"| CHK["AntiLoopVerifier.check_motion"]
    CHK -->|"CYCLE_DETECTED or VISIT_CAP_EXCEEDED"| Q["If guard enabled: quarantine nodes & mark replan"]
    CHK -->|"OK"| EXH{"Any unvisited, non-quarantined reachable frontier?"}
    Q --> EXH
    EXH -->|"No, and blocked edge or full coverage"| STOP1["Honest stop: NO_VALIDATED_BYPASS / claimed_done=false"]
    EXH -->|"No, and quarantine triggered"| STOP2["Honest stop: CYCLE_GUARD_STOP / claimed_done=false"]
    EXH -->|"Yes"| SCORE["Compute U_topo on reachable non-quarantined candidates & sort deterministically"]
    SCORE --> MOVE["Advance one step along Dijkstra shortest path"]
    MOVE --> ARR
```

### 2.4 Metric Conventions and Dual-Dimension Aggregation \{#metrics-convention}

Per-episode path efficiency aligns with [VLN Lab §2](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics):

$$
\begin{equation}\label{eq:vln-sb-spl}
\text{SPL}_i = S_i\,\frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

Here $l_i$ is the **ground-truth shortest reachable path length after accounting for permanent corridor-blocking events**, and $p_i$ is the total edge length traversed by the robot. For unreachable or goal-free scenarios (`blocked_no_bypass`, `dead_end_and_cycle_guard`), $l_i$ is undefined, `S_i = 0`, and `SPL_i = 0.0`. The summary table therefore reports both **all-5-scenario averages** (`sr_all` / `spl_all`), **3-reachable-scenario averages** (`sr_reachable` / `spl_reachable`), and the **honest-stop rate on the 2 unreachable scenarios** (`honest_stop_rate_unreachable`), cleanly separating "failing to reach a goal" from "honest incompletion (safe stop) without false completion."

## 3. Five Deterministic Indoor Topological Scenarios \{#scenarios}

| Scenario | Goal Reachable? | Topology & Dynamic Event | Core Capability Tested |
| :--- | :---: | :--- | :--- |
| `nominal` | Reachable | 6-node multi-room apartment with clear semantic gradient and no blockages; `foyer -> living -> hallway -> kitchen` shortest path `7.5 m` | Incremental construction and baseline optimal path `SPL = 1.0` |
| `blocked_corridor_bypass` | Reachable | Reaching `corridor_gate` blocks `(corridor_gate, lab_goal)`; detour via north corridor `north_hall -> pantry -> lab_goal` (post-event `l_i = 11.0 m`) | Dynamic block detection, real-time `heapq` Dijkstra replanning, and detour cost accounting |
| `blocked_no_bypass` | Unreachable | Reaching `main_door` closes the sole fire door to `server_goal` (`fire_door_closed`) with no bypass | `NO_VALIDATED_BYPASS` honest stop, preventing endless back-and-forth spinning |
| `semantic_trap_antiloop` | Reachable | Two adjacent high-score distractors `trap_a (0.95)` and `trap_b (0.90)` form a semantic decoy, while the true goal lies past low-score `corridor_east (0.15)` (`l_i = 6.0 m`) | `SPL` gap across no-penalty infinite looping, slow visit-penalty-only escape, and fast cycle-guarded escape |
| `dead_end_and_cycle_guard` | Unreachable | Three-node high-score cycle `loop_a (0.95) - loop_b (0.93) - loop_c (0.91)` plus dead end `storage (0.25)`, with no goal in the scene | End-to-end period-3 cycle detection, loop quarantine, dead-end verification, and `CYCLE_GUARD_STOP` |

The three compared strategies are:

- **`naive_no_penalty`**: `visit_penalty = 0.0` with `AntiLoopVerifier` disabled, bounded only by the step budget.
- **`visit_penalty_no_guard`**: `visit_penalty = 0.25` with `AntiLoopVerifier` disabled, isolating the strength and limits of the penalty term alone.
- **`visit_penalty`**: `visit_penalty = 0.25` with `AntiLoopVerifier` enabled (`cycle_min_period = 2`, `cycle_max_period = 6`, `max_node_visits = 3`).

## 4. Measured Verification Results: Pure CPU · Python 3.14.5 \{#experiments}

All commands below were executed directly under `codes/practices/mobile-manipulation/vln-topo-sandbox/` with zero external dependencies.

### 4.1 Deterministic Unit Tests \{#unit-tests}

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

### 4.2 Full-Matrix Strategy Comparison Output \{#strategy-matrix}

Captured verbatim from `python3 run_sandbox.py --scenario all --strategy all`:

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

Key comparative takeaways:

- **Visit penalty vs. no penalty**: In `semantic_trap_antiloop`, `naive_no_penalty` ping-pongs between `trap_a` and `trap_b` for `20` moves until exhausting the step budget (`cycles = 16`, `S_i = 0`). Adding the visit-frequency penalty allows escape to the goal even without the guard (`10` moves, `SPL = 0.2727`).
- **Incremental value of the standalone guard**: Layering `AntiLoopVerifier` further trims `semantic_trap_antiloop` down to `8` moves (`SPL = 0.3333`, `cycles = 1`). Across the two unreachable scenarios, total moves drop from `18 + 20 = 38` under `visit_penalty_no_guard` to `4 + 9 = 13`, while the honest-stop rate rises from `0.0` to `1.0`. Across all 5 scenarios, cumulative moves fall from `67` (no penalty) and `57` (penalty only) to `30`, and total detected cycles drop from `42` / `12` to `2`.

### 4.3 Representative Cycle-Guard JSON Trace Excerpt \{#guard-traces}

Running `python3 run_sandbox.py --scenario dead_end_and_cycle_guard --strategy visit_penalty --json` yields the following recorded trajectory and guard event sequence:

```text
trajectory:
  ["start_hall", "atrium", "loop_a", "loop_b", "loop_c", "loop_a", "loop_b", "loop_c", "loop_b", "storage"]

guard_events (step 7 -> step 9):
  step 7: CYCLE_DETECTED (period=3, cycle_nodes=["loop_a", "loop_b", "loop_c"], quarantined loop_a/loop_b/loop_c)
  step 9: CYCLE_GUARD_STOP (node_id="storage", visit_count=1)
```

Note that after step 7, the robot still transits safely through the already quarantined node `loop_b` to inspect the sole unvisited dead-end `storage`, and only emits `CYCLE_GUARD_STOP` (`claimed_done = false`, `honest_stop = true`) at step 9 after confirming no goal is present—verifying the design choice to "quarantine candidates without severing topological transit."

Similarly, when running `visit_penalty` on `semantic_trap_antiloop`, step 4 captures the period-2 cycle `trap_a -> trap_b`, quarantines both decoys, and then routes via `trap_a -> junction -> corridor_east` to `workshop_goal` (`moves = 8`, `p_i = 18.0 m`, `SPL = 0.3333`, `cycles_detected = 1`).

## 5. One-Command Reproduction and JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/vln-topo-sandbox

# 1. Run all 12 deterministic unit tests
python3 -m unittest discover -s tests -v

# 2. Run the full 5-scenario x 3-strategy comparison matrix
python3 run_sandbox.py --scenario all --strategy all

# 3. Export structured JSON for a single scenario or run a penalty weight ablation
python3 run_sandbox.py --scenario semantic_trap_antiloop --json
python3 run_sandbox.py --scenario semantic_trap_antiloop --visit-penalty 0.50

# 4. Export a per-step JSONL trace (including known_nodes, blocked_edges, guard_status, and utility)
python3 run_sandbox.py --scenario semantic_trap_antiloop --strategy visit_penalty \
  --trace-out outputs/trap_guarded.jsonl
```

## 6. Verification Boundaries and Related Reading \{#references}

:::caution[Engineering Boundary Notice]
This sandbox intentionally abstracts away geometric perception, odometry drift, collision dynamics, and open-vocabulary VLM inference noise so you can harden **topological replanning and anti-loop state-machine logic** at zero cost. Before deploying onto a real indoor robot, you still must layer on continuous SLAM / Nav2 local obstacle avoidance, close-range dual-view semantic re-verification, frame-age and localization-residual gates using original acquisition timestamps, and a hardware E-Stop / STO loop independent of the software stack.
:::

- [Vision-Language Navigation (VLN) Lab (Main Chapter)](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) ([§3.1 Semantic Scene Graphs & Frontier Formula](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) · [§5 Failure Mode Matrix](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes))
- [Embodied Navigation VLA and Streaming VLN Foundation Models Frontier Guide: NaVILA, Uni-NaVid, StreamVLN, and InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) (compare with [Long-Horizon Failure Modes and Deterministic Safety Fallbacks](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models#long-horizon-failures-and-fallbacks))
- [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
- [Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- Companion deterministic harnesses & sandboxes in this repo: [Quaddle Ch. 9: Embodied Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)
