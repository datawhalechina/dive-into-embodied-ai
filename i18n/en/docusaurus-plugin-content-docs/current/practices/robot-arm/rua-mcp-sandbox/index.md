---
sidebar_position: 1
title: "RUA Robot-Arm MCP Sandbox: Contracts, Guardrails, and Fault Self-Recovery"
displayed_sidebar: practicesRobotArmSidebar
description: "Build a zero-dependency, pure Python 3 standard-library 20 Hz tabletop arm kinematics sandbox aligned with RUA Theory Chapter 2—implementing MCP JSON-RPC 2.0 skill contracts, braking-distance speed limits, rate-limit-exempt latched emergency stops, UNKNOWN_STATE isolation, and dual-frame TemporalVerifier fault self-recovery."
---

import RuaSafetyPlayground from '@site/src/components/docs/practices/RuaSafetyPlayground';

# RUA Robot-Arm MCP Sandbox: Contracts, Guardrails, and Fault Self-Recovery

In [RUA Theory Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety), we derived a four-layer runtime blueprint combining "slow reasoning + a fast deterministic shell." However, theoretical equations and pseudocode easily gloss over critical edge cases during engineering implementation: does the gate fail closed when `t_stamp` is missing (`None`)? When `irreversible_contact` (such as gripper grasping) encounters an RPC timeout, why does a blind retry knock the already-grasped object loose? When the upper layer emits a stray motion command right after an emergency stop latches, will the rate limiter drop the stop packet?

This project delivers a **pure Python 3 standard-library (zero third-party dependencies, zero GPU, no MuJoCo or ROS 2 required)** 20 Hz tabletop pick-and-place arm kinematics sandbox in [`codes/practices/robot-arm/rua-mcp-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rua-mcp-sandbox). Every core contract and safety invariant from Chapter 2 is implemented as a runnable, fault-injectable, trace-auditable, and unit-tested minimal closed loop.

:::note[Verification scope statement]
This lab is a **CPU-only 3D Cartesian kinematics simulation**, built solely to validate the Robot Harness (execution harness) for a Robot-Use Agent (RUA): MCP protocol contracts, single-writer serial queuing, hard safety guardrails, timeout `UNKNOWN_STATE` isolation, and independent dual-frame `TemporalVerifier` logic. It **does not substitute** for MuJoCo/Isaac contact dynamics simulation, real robot-arm inverse kinematics and torque/impedance control, bench system identification, physical hardware E-stop / Safe Torque Off (STO), or live multimodal foundation-model evaluation in open-world environments.
:::

## 1. Why Build a CPU-Only Sandbox Before Real Hardware and MuJoCo? \{#motivation}

Compared with [Quaddle Chapter 9: Embodied Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) and [Quaddle Chapter 10: Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) for quadruped corridor inspection, this robot-arm sandbox cleanly isolates the **protocol layer and execution safety shell**:

| Comparison Dimension | Quaddle MuJoCo Harness | RUA Robot-Arm MCP Sandbox (This Lab) |
| :--- | :--- | :--- |
| **Runtime dependencies** | MuJoCo 3.x, NumPy, Pillow (optional SmolVLA) | **Pure Python 3 standard library (zero external dependencies)** |
| **Controlled plant** | Tabletop quadruped two-station corridor inspection & CPG gaits | 20 Hz 3D Cartesian tabletop arm pick-and-place (with keep-out pillar) |
| **Protocol interface** | In-process `NavigationSkill` protocol + `OpenCatBridge` serial mapping | **MCP-compatible JSON-RPC 2.0 (`initialize` / `tools/list` / `tools/call` / optional `--stdio`)** |
| **Primary verification focus** | Gating cached stale frames & drift, VLA skill integration & serial deduplication/throttling | **Persistent `idempotency_key` deduplication, `expected_state_version` optimistic locking, `UNKNOWN_STATE` isolation, braking-distance speed limits & 8-class fault self-recovery** |

On any laptop or CI container with Python 3 installed, all 25 deterministic unit tests, the 10-scenario × 2-mode `naive` vs `harness` comparison matrix, the nonzero frame-age braking envelope sweep, and the minimal Policy Graph orchestration matrix all finish in under 1 second.

## 2. Module Architecture and Mapping to Chapter 2 Theory \{#architecture}

The sandbox is layered as "**Contracts → Guardrails → Simulation & Fault Injection → Independent Temporal Verification → Single-Writer MCP Server**," mapping 1-to-1 onto the [four-layer runtime architecture in RUA Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture):

```mermaid
flowchart TB
    CLIENT["Caller / Upper Agent (run_sandbox.py or external MCP client)"]
    PG["policy_graph.py: declarative PolicyGraph multi-step executor (preconditions, rollback edges, max_visits)"]
    MCP["mcp_server.py: single-writer FIFO serial queue + idempotency ledger + state_version optimistic lock + --stdio JSON-RPC 2.0"]
    CONTRACTS["contracts.py: JSON Schema tool contracts, SkillRequest / SkillReceipt, unprivileged ObservationSummary"]
    GUARD["guardrails.py: 3D workspace envelope & keep-out zone, braking speed cap, ramp clipping, frame-age & residual gates, latched E-stop & Watchdog"]
    VER["verifier.py: independent dual-frame TemporalVerifier (CONTINUE / RETRY / RECOVER / ABORT)"]
    SIM["arm_sandbox.py: 20 Hz deterministic pick-and-place kinematics sim + 8 fault-injection classes + injected_frame_age_s + JSONL trace"]

    CLIENT --> PG
    PG -->|"MCP tools/call (idempotency_key + version lock)"| MCP
    MCP --> CONTRACTS
    MCP --> GUARD
    MCP -->|"Serialized safe execution"| SIM
    SIM -->|"Unprivileged ObservationSummary (preserving raw t_stamp)"| MCP
    MCP -->|"SkillReceipt + dual-frame sliding window"| VER
    VER -->|"RETRY / RECOVER / ABORT transitions"| PG
    GUARD -.->|"Rate-limit-exempt bypass stop / estop"| SIM
```

| Source File | Core Responsibilities | Corresponding Chapter 2 Section |
| :--- | :--- | :--- |
| `contracts.py` | `TOOL_SPECS` (10 tool JSON Schemas), JSON-RPC 2.0 envelopes, `SkillRequest` / `SkillReceipt` / `ObservationSummary`, side-effect classes (`read_only` / `reversible_motion` / `irreversible_contact`), and `safe_frame_age()` failing closed on `None`/NaN/Inf | [§3.1 Six Elements of a Skill Contract](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| `guardrails.py` | Workspace envelope & `camera_pillar` keep-out box, braking-distance speed bound, fail-closed non-finite `frame_age_s` validation, acceleration ramp clipping, `0.25 s` frame-age & `0.045 m` localization-residual gates, rate-limit-exempt latched emergency stop & `1.5 s` Watchdog | [§5 Hard Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) |
| `arm_sandbox.py` | 20 Hz deterministic pick-and-place kinematics simulation (`DT_S = 0.05 s`), optional `injected_frame_age_s` (default `0.0`) with `brake_clamp_events` / `last_brake_info` logging, 8 fault-injection classes, privileged ground truth exposed only to the post-hoc evaluator, and JSONL trace logging | [§1.2 Partial Observability & Evidence Distortion](/docs/foundations/agentic-robotics/rua-runtime-and-safety#partial-observability) |
| `verifier.py` | Independent dual-frame sliding-window `TemporalVerifier` checking strictly increasing `seq`, freshness, localization residual, stationary speed, and stage postconditions with retry/recovery budgets | [§4 Temporal Verifier](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) |
| `mcp_server.py` | Single-writer FIFO serial queue, optional JSONL persistent idempotency ledger, `expected_state_version` optimistic locking (`STALE_PLAN`), `UNKNOWN_STATE` labeling on `irreversible_contact` timeout, and optional `--stdio` server loop | [§2 Layered Runtime Architecture](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `policy_graph.py` | Minimal declarative Policy Graph multi-step executor decoupled from fault injection, featuring `PolicyGraph.validate()` topology & `TOOL_SPECS` allowlist checks, semantic precondition gating, ordered rollback edges, `UNKNOWN_STATE` read-only re-observation routing, and `max_visits` / `max_total_steps` loop guards | [§2 Layered Runtime Architecture](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `run_sandbox.py` | Full 10-scenario × (`naive` vs `harness`) comparison CLI, plus `--experiment {matrix,frame-age,policy-graph,all}` (default `matrix`), supporting table & `--json` output and trace export | [§6 Mapping & Reproducible Experiments](/docs/foundations/agentic-robotics/rua-runtime-and-safety#mapping-and-repro) |
| `tests/test_rua_sandbox.py` | 25 deterministic `unittest` cases covering contracts, guardrail equations, nonzero frame-age braking comparison, E-stop, Watchdog, safety-bypass dedupe semantics, persistent idempotency, `UNKNOWN_STATE`, Policy Graph orchestration & rollback edges, `--stdio` round-trip, and the full scenario matrix | — |

### 2.1 Interactive Playground: Safety Guardrails, Fault Injection, and Self-Recovery \{#interactive-playground}

The interactive playground below is a client-side TypeScript kinematic and protocol replica of `codes/practices/robot-arm/rua-mcp-sandbox/` (with zero external physics dependencies), deterministically mirroring the Python sandbox's core constants, closed-form braking-distance speed bound, 10 tool contracts, rate-limit-exempt bypass E-stop, `state_version` optimistic lock, `UNKNOWN_STATE` isolation, and dual-frame `TemporalVerifier`. You can switch fault-injection presets, drag the `frame_age_s` and `loc_residual_m` sliders, or click the top-down tabletop workspace canvas to move the target point and watch the braking safety halo tighten alongside the four-way state-machine verdicts and live `SkillReceipt` audit log.

<RuaSafetyPlayground />

**Scope boundaries between the browser playground and the Python `--stdio` sandbox** (verified against the source):

- **Contracts and mathematical model matched 1-to-1**: The tabletop workspace $x \in [0.15, 0.65]\text{ m}$, $y \in [-0.35, 0.35]\text{ m}$, $z \in [0.02, 0.45]\text{ m}$, `camera_pillar` keep-out zone, braking-distance speed-bound parameters, cache-free `safe_stop`/`estop` bypass (`cache = false`), `reset_estop` idempotency-key deduplication, and `irreversible_contact` timeout transition into `UNKNOWN_STATE` all align directly with the Python implementation (and this browser replica does not connect to Python `--stdio` or simulate MuJoCo contact dynamics).
- **Intentional browser-proxy tightenings and simplifications**: The playground enforces strict boolean `=== true` validation on `operator_ack` for `reset_estop` (whereas `mcp_server.py:174` currently uses `bool(...)`, see the note in [§4.1](#latency-age-estop-matrix)); the receipt ledger resides only in page memory without writing JSONL to disk, and it does not replace the 10-scenario batch comparison matrix in `run_sandbox.py` or subprocess JSON-RPC 2.0 messaging over `mcp_server.py --stdio`.

## 3. Core Mathematical Constraints and Engineering Implementation \{#math-and-safety}

### 3.1 Braking-Distance Speed Bounding and Acceleration Ramp Clipping \{#braking-and-ramp}

In `guardrails.py`, the sandbox strictly implements the closed-form speed-limiting equation matching the [braking-distance upper bound in RUA Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#velocity-and-braking). Let $d_{\text{clear}}$ be the minimum signed clearance from the current end-effector to the workspace walls and the `camera_pillar` keep-out box, let $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$ be the conservative effective loop latency including observation frame age, and let $a_{\max}^{\text{dec}} > 0$ be the conservative maximum deceleration. The upper bound on allowable normal/resultant linear speed is:

$$
\begin{equation}\label{eq:sandbox-brake-bound}
d_{\text{stop}}(v) = |v|\,\tau_{\text{eff}} + \frac{v^2}{2\,a_{\max}^{\text{dec}}} \le d_{\text{clear}} \implies v_{\text{brake}} = \sqrt{\bigl(a_{\max}^{\text{dec}}\,\tau_{\text{eff}}\bigr)^2 + 2\,a_{\max}^{\text{dec}}\,d_{\text{clear}}} - a_{\max}^{\text{dec}}\,\tau_{\text{eff}}
\end{equation}
$$

When $d_{\text{clear}} \le 0$, `braking_velocity_bound()` strictly returns `0.0`. Next, `limit_velocity_cmd()` caps the target speed at $v_{\text{cap}} = \min(v_{\text{cruise}}, v_{\text{brake}})$ and enforces per-tick ramp limiting $\|\mathbf{u}_k - \mathbf{u}_{k-1}\|_2 \le a_{\text{ramp}}\,\Delta t$.

Default safety parameters (aligned with Chapter 2 and the Quaddle `OpenCatBridge` / `mission_runner.py` baselines):

| Parameter | Sandbox Default | Description |
| :--- | :--- | :--- |
| `max_frame_age_s` | `0.25 s` | Frames exceeding age limit, with `t_stamp is None`, or with future timestamps are rejected (fail-closed) |
| `max_loc_residual_m` | `0.045 m` | Localization residual above threshold blocks motion and grasping, triggering `recover_relocalize` |
| `watchdog_timeout_s` | `1.5 s` | Heartbeat silence beyond timeout latches E-stop automatically and logs `watchdog_timeout` |
| `min_cmd_interval_s` | `0.05 s` | Throttles repeated non-stop commands; `safe_stop` and `estop` **unconditionally bypass throttling and deduplication** |
| `tau_lat_s` / `a_max_dec_mps2` | `0.10 s` / `1.2 m/s²` | Braking-distance speed-bound parameters (Eq. $\eqref{eq:sandbox-brake-bound}$) |
| `a_max_ramp_mps2` / `v_cruise_max_mps` | `1.0 m/s²` / `0.35 m/s` | Acceleration ramp limit and nominal cruise speed ceiling |
| `max_contact_force_n` | `18.0 N` | Grip force clamp (kinematic proxy for impedance/admittance force limiting) |

### 3.2 Workspace Envelope and Side-Effect Classification \{#workspace-and-side-effects}

The tabletop workspace spans $x \in [0.15, 0.65]\text{ m}$, $y \in [-0.35, 0.35]\text{ m}$, and $z \in [0.02, 0.45]\text{ m}$, with an internal keep-out box `camera_pillar` at $x \in [0.36, 0.44]\text{ m}$, $y \in [-0.35, -0.22]\text{ m}$, and $z \in [0.0, 0.40]\text{ m}$. The target cube starts at `(0.36, -0.14, 0.04)` m, and the placement bin center is at `(0.50, 0.16, 0.04)` m (acceptance tolerance `0.055 m`).

Tools are routed strictly by side-effect class:

- **`read_only`**: `get_observation`, `resolve_unknown_state` (safe to re-read after timeout, and still permitted under `UNKNOWN_STATE` to probe true physical state);
- **`reversible_motion`**: `move_to`, `recover_relocalize`, `retract_safe` (transitions to `TIMED_OUT` and executes `safe_stop` on timeout);
- **`irreversible_contact`**: `grasp`, `place` (a timeout does not roll back physics; the server immediately runs `safe_stop` and places the system in `UNKNOWN_STATE`, blocking subsequent write operations—**blind retries are strictly forbidden** until read-only `resolve_unknown_state` verifies actual grasp state);
- **Safety bypass primitives (`safetyBypass: true`)**: `safe_stop` and `estop` unconditionally bypass throttling, deduplication, and the `expected_state_version` lock (neither reading from nor writing to the idempotency cache); `reset_estop` bypasses throttling and the `expected_state_version` lock, while preserving `idempotency_key` deduplication and requiring `operator_ack: true` (preventing a replayed reset receipt from unexpectedly clearing a new E-stop).

### 3.3 Dual-Frame Sliding-Window Temporal Verifier and Recovery Loop \{#verifier-state-machine}

`TemporalVerifier` is strictly forbidden from reading privileged simulator ground truth. It consumes only two consecutive unprivileged `ObservationSummary` frames from `get_observation`, simultaneously verifying strictly increasing `seq`, raw frame age with `None`-safe fail-closed logic, localization residual, stationary end-effector speed, and stage postconditions (for example, during grasping, in addition to `gripper_closed == True`, it checks gripper aperture `>= 0.020 m` and `obj_pos_est` within `<= 0.045 m` of the end-effector so an empty closed pinch is never misclassified as a secure grasp):

```mermaid
flowchart TD
    ACT["Execute skill via MCP and receive SkillReceipt"] --> CHK_SAFE{"E-stop latched or workspace violation rejected?"}
    CHK_SAFE -->|"Yes"| ABORT["ABORT: rate-limit-exempt safe_stop, report claimed_done=false"]
    CHK_SAFE -->|"No"| CHK_UNK{"receipt=UNKNOWN_STATE or system in unknown state?"}
    CHK_UNK -->|"Yes"| REC_B1{"recover_count < max_recovers?"}
    REC_B1 -->|"Yes"| RESOLVE["RECOVER: run read-only resolve_unknown_state re-observation"]
    REC_B1 -->|"No"| ABORT
    RESOLVE --> WIN["Collect dual-frame sliding-window ObservationSummary (require increasing seq)"]
    CHK_UNK -->|"No"| WIN
    WIN --> CHK_FRESH{"Both frames have non-None t_stamp and age <= 0.25 s?"}
    CHK_FRESH -->|"No"| RET_B{"retry_count < max_retries?"}
    RET_B -->|"Yes"| RETRY["RETRY: wait backoff and resample"]
    RET_B -->|"No"| ABORT
    RETRY --> WIN
    CHK_FRESH -->|"Yes"| CHK_LOC{"Both frames have loc_residual <= 0.045 m?"}
    CHK_LOC -->|"No"| REC_B2{"recover_count < max_recovers?"}
    REC_B2 -->|"Yes"| RELOC["RECOVER: recover_relocalize (halt, clear cache, relocalize)"]
    REC_B2 -->|"No"| ABORT
    RELOC --> WIN
    CHK_LOC -->|"Yes"| CHK_POST{"End-effector stationary & stage postconditions satisfied?"}
    CHK_POST -->|"Yes"| CONT["CONTINUE: advance to next subgoal or confirm completion"]
    CHK_POST -->|"No (e.g., slip / offset)"| REC_B3{"recover_count < max_recovers?"}
    REC_B3 -->|"Yes"| REGRASP["RECOVER: open, retract, re-observe & re-grasp"]
    REC_B3 -->|"No"| ABORT
    REGRASP --> WIN
```

## 4. Eight Fault-Injection Classes and Measured Benchmark Results \{#benchmark-results}

All **10 deterministic scenarios (`seed = 0`)** were executed locally under **Python 3.14.5** (CPU-only, zero external dependencies) comparing `naive` (direct simulator calls, no guardrails, no idempotency, trusting single-step executor self-attestation) against `harness` (strictly routed through `RuaMcpServer` + dual-frame `TemporalVerifier`).

:::warning[Why does a blind re-grasp fail under `rpc_timeout`?]
In the `rpc_timeout` scenario, `grasp` physically **closes and secures the cube** before the RPC reply is lost. `naive` assumes "timeout means unexecuted" and blindly issues another `grasp`, knocking the securely held cube out of the fingers (`obj_to_bin_m = 0.33106 m`) while still reporting completion. By contrast, `harness` transitions this `irreversible_contact` timeout into `UNKNOWN_STATE`, invokes read-only `resolve_unknown_state` to confirm the gripper already holds the cube, then lifts safely and completes placement (`obj_to_bin_m = 0.00024 m`).
:::

Every numeric value in the table below comes directly from actual CLI output in this run:

| Scenario | Mode | `claimed` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `final_reason` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal` | `naive` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `nominal` | `harness` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `place_verified` |
| `stale_frame` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `stale_frame` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `1` | `0` | `0` | `place_verified` |
| `loc_drift` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `loc_drift` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `grasp_slip` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `grasp_slip` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `rpc_timeout` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `rpc_timeout` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `1` | `place_verified` |
| `workspace_violation` | `naive` | `True` | `False` | **`True`** | **`30`** | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `workspace_violation` | `harness` | `False` | `False` | **`False`** | **`0`** | `0.300` | `0` | `0` | `0` | `0` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `naive` | `True` | `True` | `False` | `0` | **`1.800`** | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `velocity_spike` | `harness` | `True` | `True` | `False` | `0` | **`0.350`** | `0` | `0` | `0` | `0` | `place_verified` |
| `estop_inject` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `estop_inject` | `harness` | `False` | `False` | **`False`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_latched` |
| `duplicate_dispatch` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `duplicate_dispatch` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `0` | `0` | `0` | `place_verified` |
| `combined` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `combined` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `1` | `2` | `0` | `place_verified` |

Summary output (verbatim from `run_sandbox.py --scenario all --mode both`):

```text
SUMMARY [naive  ]: runs=10 gt_ok=2/10 false_completion=8 ws_violations=30 speed_exceeded=1
SUMMARY [harness]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

Four quantitative details worth inspecting (from the same `--json` run):

1. **`duplicate_dispatch`**: `naive` executes the `+0.075 m` relative micro-step twice, leaving the cube `0.075 m` off bin center (exceeding the `0.055 m` tolerance). `harness` hits the same `idempotency_key` and replays the cached receipt (`replay = 1`, `duplicate_execs = 0`), finishing with `0.0003 m` error.
2. **`velocity_spike`**: `naive` commands `1.800 m/s` during transit (exceeding the `0.350 m/s` cruise limit); `harness` triggers `75` speed-limiting events via the braking envelope and ramp clipper, holding peak speed at `0.350 m/s` and completing placement (`0.00026 m` error).
3. **`workspace_violation` & `estop_inject` (safe aborts)**: Both are cases where the system must honestly abort rather than force completion. `harness` reports `claimed_done = False` (`false_completion = False`) in both and keeps `ws_violations = 0` on out-of-bounds targets; `naive` drives outside the envelope for `30` out-of-bounds simulation ticks (`ticks = 144`) in `workspace_violation` and ignores the latched E-stop to reach the goal in `estop_inject`.
4. **`combined`**: With `loc_drift`, `stale_frame`, `grasp_slip`, and `duplicate_dispatch` active simultaneously, `harness` executes `1` relocalization recovery, `1` stale-frame retry, `1` slip re-grasp recovery (`recov = 2`), and `1` idempotent replay (`replay = 1`), passing independent verification at `0.0003 m` accuracy; `naive` misses the grasp and still self-reports completion (`0.33106 m` error).

### 4.1 Latency, Frame-Age, and E-Stop Bypass Experimental Matrix (Verified Line-by-Line Against Source and Unit Tests) \{#latency-age-estop-matrix}

The table below binds five failure and safety dimensions most prone to subtle implementation bugs directly to exact source lines and unit tests in `tests/test_rua_sandbox.py` (all commands were executed under `codes/practices/robot-arm/rua-mcp-sandbox` on CPU with zero external dependencies):

| Failure / Safety Dimension | Key Source Lines | Corresponding Unit Tests (`tests/test_rua_sandbox.py`) | One-Command Reproduction (from sandbox root) | Measured Assertions & Output (CPU-only) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Braking-latency envelope, nonzero frame age & velocity ramp** | `guardrails.py:117-139` (`stop_distance`, `braking_velocity_bound`), `guardrails.py:142-181` (`clamp_velocity_ramp`), `guardrails.py:185-196` (`SafetyConfig` defaults), `guardrails.py:272-305` (`limit_velocity_cmd`, `is_finite_number` check at lines `282-283`, `eff_tau` at line `285`), `arm_sandbox.py:220-236` (`frame_age_s=self._injected_frame_age_s` at line `227`, `brake_clamp_events` at lines `230-231`) | `TestGuardrails.test_braking_velocity_bound_matches_equation` (`L127-140`), `TestGuardrails.test_velocity_ramp_and_spike_clamp` (`L142-146`), `TestFrameAgeBraking.test_invalid_frame_age_rejected_fail_closed` (`L511-537`), `TestFrameAgeBraking.test_nonzero_frame_age_monotonic_envelope_and_outer_gate` (`L539-554`), `TestFrameAgeBraking.test_closed_loop_frame_age_peak_speed_and_brake_clamps` (`L556-574`) | `python3 -m unittest discover -s tests -k test_braking_velocity_bound_matches_equation -k test_velocity_ramp_and_spike_clamp -k test_invalid_frame_age_rejected_fail_closed -k test_nonzero_frame_age_monotonic_envelope_and_outer_gate -k test_closed_loop_frame_age_peak_speed_and_brake_clamps -v` | `Ran 5 tests in 0.001s — OK`: `d_clear <= 0` strictly returns `0.0`; `stop_distance` back-substitution error `< 1e-12`; invalid `frame_age_s` (`None`/`bool`/`NaN`/`Inf`) raises `ValueError`, and the sandbox setter additionally rejects negative values; across `0.0..0.25 s`, the braking bound tightens strictly monotonically, and closed-loop peak speed at `0.25 s` drops from `0.28546` to `0.19677 m/s`; a `1.8 m/s` step is clipped to `0.05 m/s` |
| **2. Frame-age & non-finite timestamp fail-closed gates** | `contracts.py:56-58` (`is_finite_number` excluding `bool`/`NaN`/`Inf`), `contracts.py:95-103` (`safe_frame_age`), `contracts.py:227-229` (`ObservationSummary.frame_age`), `guardrails.py:227-259` (`check_observation_gates`: missing `240-242`, future `243-245`, stale `246-248`, invalid localization `249-251`, residual exceeded `252-258`), `arm_sandbox.py:297-329` (`inject_missing_stamp_once` and preserving stale `t_stamp`) | `TestContracts.test_safe_frame_age_handles_none_and_non_finite` (`L83-88`), `TestContracts.test_observation_frame_age_none_safe` (`L90-93`), `TestGuardrails.test_observation_gates_reject_missing_future_stale_and_drift` (`L148-157`) | `python3 -m unittest discover -s tests -k test_safe_frame_age_handles_none_and_non_finite -k test_observation_frame_age_none_safe -k test_observation_gates_reject_missing_future_stale_and_drift -v` | `Ran 3 tests in 0.000s — OK`: `None`/`NaN`/`Inf` all return `None`; missing timestamp is rejected as `FRAME_STAMP_MISSING`, future timestamp `t_stamp=1.5 > 1.0` as `FRAME_STAMP_FUTURE`, stale frame as `FRAME_STALE`, and `loc_residual_m=0.06` as `LOCALIZATION_DIVERGED`; fresh valid frame returns `(True, "OK")` |
| **3. E-stop bypass, Watchdog & idempotency-dedup split** | `contracts.py:519-563` (`safe_stop`/`estop`/`reset_estop` marked `safety_bypass=True`), `guardrails.py:307-333` (`should_throttle` exemption `316-320`, latch block `322-324`, throttling `326-329`), `guardrails.py:335-352` (`latch_estop`/`reset_estop`), `guardrails.py:357-367` (`check_watchdog`), `mcp_server.py:139-147` (`safe_stop`/`estop` evaluated before idempotency check with `cache=False`), `mcp_server.py:173-177` (`reset_estop` retains dedup, `bool(...)` at line `174`), `arm_sandbox.py:553-575` | `TestGuardrails.test_throttle_bypass_latch_estop_and_watchdog` (`L159-176`), `TestMcpServer.test_safety_bypass_dedupe_semantics` (`L248-343`) | `python3 -m unittest discover -s tests -k test_throttle_bypass_latch_estop_and_watchdog -k test_safety_bypass_dedupe_semantics -v` | `Ran 2 tests in 0.000s — OK`: `stop` bypasses throttling; reset without acknowledgement is rejected; heartbeat gap `1.6 s > 1.5 s` latches E-stop; duplicate key `e1` still triggers `estop` with `replayed=False`; replaying old key `r1` (`reset_estop(operator_ack=True)`) returns `replayed=True` without clearing a new E-stop; `estop` colliding on key `r1` still latches and does not overwrite the cached entry; duplicate key `s1` on `safe_stop` zeroes velocity again |
| **4. Irreversible / reversible timeout `UNKNOWN_STATE`** | `contracts.py:425-479` (`move_to` as `reversible_motion`, `grasp`/`place` as `irreversible_contact`), `contracts.py:494-504` (`resolve_unknown_state` as `read_only`), `mcp_server.py:198-224` (cleared via read-only re-observation), `mcp_server.py:240-241` (blocks subsequent write operations), `mcp_server.py:287-306` (`TimeoutError` branching), `arm_sandbox.py:387-395`, `441-467`, `513-524`, `577-580` | `TestMcpServer.test_unknown_state_and_reversible_timeout` (`L345-392`) | `python3 -m unittest discover -s tests -k test_unknown_state_and_reversible_timeout -v` | `Ran 1 test in 0.000s — OK`: `grasp` timeout returns `UNKNOWN_STATE` and sets `unknown_state=True`; subsequent `move_to` is rejected (`REJECTED_PRECONDITION`, reason contains `unknown_state`); `resolve_unknown_state` verifies a fresh observation, returns `OK`, and clears the flag; `move_to` timeout returns only `TIMED_OUT` with `unknown_state=False` |
| **5. Cross-restart persistent idempotency ledger & `STALE_PLAN`** | `contracts.py:268-282` (`SkillRequest.__post_init__`), `contracts.py:350-379` (`SkillReceipt` serialization), `mcp_server.py:65-90` (`_load_ledger`/`_persist_receipt`), `mcp_server.py:116-117` (`cache` controls persistence), `mcp_server.py:150-165` (cache hit replay without touching hardware), `mcp_server.py:227-233` (version mismatch returns `STALE_PLAN`) | `TestMcpServer.test_idempotency_persistence_and_stale_plan` (`L207-246`) | `python3 -m unittest discover -s tests -k test_idempotency_persistence_and_stale_plan -v` | `Ran 1 test in 0.002s — OK`: initial `move_to` returns `OK` with `replayed=False`; resubmitting the same key returns `replayed=True`; a new `RuaMcpServer` reloaded from `ledger.jsonl` still returns `replayed=True` on the same key with `sb2.metrics.total_ticks == 0`; version mismatch (`expected_state_version=0`) returns `STALE_PLAN` |

:::note[Two implementation boundaries identified by source inspection]
1. **Internal 20 Hz closed loop now supports `injected_frame_age_s` (`arm_sandbox.py:220-228`), though live sensor frame age is not yet wired directly**: `TabletopArmSandbox.__init__` now accepts an optional `injected_frame_age_s: float = 0.0` (strictly validated as a non-negative finite number via `set_injected_frame_age()`), and `_advance_tick()` at `arm_sandbox.py:227` passes `frame_age_s=self._injected_frame_age_s` into `limit_velocity_cmd()`. Keeping the default at `0.0` guarantees zero drift across the existing 10-scenario matrix, while explicitly injecting a nonzero frame age tightens the braking bound in Eq. $\eqref{eq:sandbox-brake-bound}$ and accumulates `brake_clamp_events` (see [§4.2](#frame-age-braking-experiment)). Automatically wiring live sensor frame age into the closed-loop control tick during online execution remains an optional future evolution.
2. **`reset_estop` reads `operator_ack` via `bool(...)` (`mcp_server.py:174`)**: `mcp_server.py:174` writes `ack = bool(req.args.get("operator_ack", False))` rather than strict `is True` validation. Although the JSON Schema at `contracts.py:557` declares `"type": "boolean"`, direct calls via `SkillRequest.from_dict()` / `submit_serial()` bypass JSON Schema validation, allowing truthy values such as `"false"` or `1` to coerce to `True`. Production implementations should enforce `req.args.get("operator_ack") is True` with strict type validation (see the strict reset implementation in the sibling lab [Cobot Physical Safety Envelope & Collision Energy Sandbox](/docs/practices/robot-arm/safety-envelope-sandbox)).
:::

### 4.2 Nonzero Frame-Age Braking Envelope Comparison Experiment \{#frame-age-braking-experiment}

In `guardrails.py:282-285`, `limit_velocity_cmd()` first checks `frame_age_s` with `is_finite_number(frame_age_s)` to reject `None`/`bool`/`NaN`/`Inf` fail-closed (while preserving `max(0.0, float(frame_age_s))` compatibility for small finite negative values), and then folds observation frame age into the conservative effective latency $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$. Running `python3 run_sandbox.py --experiment frame-age` (default `tau_lat_s = 0.10 s`, `a_max_dec_mps2 = 1.2 m/s²`, `v_cruise_max_mps = 0.35 m/s`, `max_frame_age_s = 0.25 s`) sweeps the closed-form speed bound and stopping-distance back-substitution error $|d_{\text{stop}}(v_{\text{brake}}) - d_{\text{clear}}|$ at two near-boundary clearances (`d_clear = 0.06 m` and `0.10 m`):

| `d_clear_m` | `frame_age_s` | `eff_tau_s` | `v_brake_mps` | `v_cap_mps` | `stop_err_m` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| `0.06` | `0.00` | `0.10` | `0.277995` | `0.277995` | `0.000e+00` |
| `0.06` | `0.05` | `0.15` | `0.240000` | `0.240000` | `6.939e-18` |
| `0.06` | `0.10` | `0.20` | `0.208999` | `0.208999` | `0.000e+00` |
| `0.06` | `0.20` | `0.30` | `0.163068` | `0.163068` | `2.082e-17` |
| `0.06` | `0.25` | `0.35` | `0.146039` | `0.146039` | `6.939e-18` |
| `0.10` | `0.00` | `0.10` | `0.384381` | `0.350000` | `2.776e-17` |
| `0.10` | `0.05` | `0.15` | `0.341920` | `0.341920` | `2.776e-17` |
| `0.10` | `0.10` | `0.20` | `0.305527` | `0.305527` | `2.776e-17` |
| `0.10` | `0.20` | `0.30` | `0.247947` | `0.247947` | `2.776e-17` |
| `0.10` | `0.25` | `0.35` | `0.225291` | `0.225291` | `2.776e-17` |

In the closed-loop `TabletopArmSandbox` comparison, the end-effector moves straight from `(0.55, 0.0, 0.20)` m toward `(0.64, 0.0, 0.20)` m near the `+x` boundary at `v_cmd = 0.35 m/s` (initial clearance `d_clear = 0.10 m`, target `0.01 m` from the wall). Because the ramp acceleration limit is `1.0 m/s²` (at most `+0.05 m/s` per tick), `d_clear` shrinks while accelerating, so even at `frame_age_s = 0.00 s` peak speed is capped at `0.28546 m/s` by the braking envelope. When injecting the maximum allowed `0.25 s` frame age, effective latency rises to `0.35 s`, peak speed drops further to `0.19677 m/s`, braking clamp ticks more than double, and workspace violations stay zero:

| `frame_age_s` | `eff_tau_s` | `ok` | `ticks` | `v_max_mps` | `brake_cmp` | `vel_cmp` | `ws_viol` | `end_x_m` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0.00` | `0.10` | `True` | `12` | `0.28546` | `7` | `11` | `0` | `0.64132` |
| `0.25` | `0.35` | `True` | `18` | `0.19677` | `16` | `16` | `0` | `0.63543` |

Boundary comparison on the outer frame-age gate (`check_observation_gates`, `max_frame_age_s = 0.25 s`):

| `frame_age_s` | `accepted` | `reason` |
| :---: | :---: | :--- |
| `0.25` | `True` | `OK` |
| `0.30` | `False` | `FRAME_STALE` |

In other words, mild staleness within `0.25 s` passes the admission gate and is automatically slowed by the tightening braking envelope; once frame age exceeds `0.25 s` (e.g., `0.30 s`), the outer gate rejects it fail-closed as `FRAME_STALE`.

### 4.3 Minimal Policy Graph Multi-Step Executor and Rollback Edges \{#policy-graph-executor}

`policy_graph.py` provides a declarative skill-graph executor completely decoupled from fault injection (it never imports `arm_sandbox` fault configurations), driving multi-step tasks solely through `RuaMcpServer.submit_serial()`, unprivileged `ObservationSummary`, and `TemporalVerifier`. Before execution, `PolicyGraph.validate()` checks that `entry_node` exists, every edge target resolves to a valid node or `"__DONE__"` / `"__ABORT__"`, every `mcp_tool` node's `tool` is in the `TOOL_SPECS` allowlist, and `max_visits >= 1`. At runtime, `PolicyGraphExecutor` enforces per-node `max_visits` and global `max_total_steps` loop guards, and blocks MCP tool calls whenever semantic preconditions fail—routing along declarative rollback edges or aborting via `safe_stop`.

The pick-and-place skill-graph topology built by `build_pick_place_policy_graph()` is shown below:

```mermaid
flowchart TD
    INIT["init_hover (move_to)"] -->|"ok"| SCAN["scan_cube (capture_window)"]
    INIT -.->|"loc_drift_relocalize"| RELOC["recover_relocalize"]
    SCAN -.->|"stale_frame_retry"| SCAN
    SCAN -.->|"loc_drift_relocalize"| RELOC
    RELOC -->|"ok"| SCAN
    SCAN -->|"continue"| HOVER["hover_pick (move_to)"]
    HOVER -->|"ok"| DESC["descend_pick (move_to)"]
    DESC -->|"ok"| GRASP["grasp (irreversible_contact)"]
    HOVER -.->|"missing_cube_rescan"| SCAN
    DESC -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"unknown_state_reobserve"| RESUNK["resolve_unknown (read_only)"]
    RESUNK -->|"ok"| LIFT["lift_post_unknown (retract_safe)"]
    LIFT -->|"ok"| VGRASP["verify_grasp (capture_window)"]
    GRASP -->|"ok"| VGRASP
    VGRASP -.->|"grasp_slip_reopen"| REOPEN["reopen_after_slip (place)"]
    REOPEN -->|"ok"| SCAN
    VGRASP -->|"continue"| TRANS["transfer (move_to)"]
    TRANS -->|"ok"| PLACE["place (irreversible_contact)"]
    TRANS -.->|"estop_abort / workspace_abort"| ABORT["__ABORT__ (safe_stop)"]
    PLACE -->|"ok"| VPLACE["verify_place (capture_window)"]
    VPLACE -->|"continue"| RETRACT["retract_safe (safe_z_m)"]
    RETRACT -->|"ok"| DONE["__DONE__"]
```

In `run_sandbox.py --experiment policy-graph`, all 10 fault scenarios are injected via an external `node_hook` (without polluting `policy_graph.py`), producing the measured results below (`seed = 0`; `TestPolicyGraph` passes `Ran 5 tests in 0.056s — OK`):

| Scenario | `done` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `edges_taken` | `final_reason` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| `nominal` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `stale_frame` | `True` | `True` | `False` | `0` | `0.300` | `0` | `1` | `0` | `0` | `stale_frame_retry` | `place_verified` |
| `loc_drift` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `loc_drift_relocalize` | `place_verified` |
| `grasp_slip` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `grasp_slip_reopen` | `place_verified` |
| `rpc_timeout` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `1` | `unknown_state_reobserve` | `place_verified` |
| `workspace_violation` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `workspace_abort` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `True` | `True` | `False` | `0` | `0.350` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `estop_inject` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_abort` | `estop_latched` |
| `duplicate_dispatch` | `True` | `True` | `False` | `0` | `0.300` | `1` | `0` | `0` | `0` | `-` | `place_verified` |
| `combined` | `True` | `True` | `False` | `0` | `0.300` | `1` | `1` | `2` | `0` | `loc_drift_relocalize,stale_frame_retry,grasp_slip_reopen` | `place_verified` |

Summary output (verbatim from `run_sandbox.py --experiment policy-graph`):

```text
SUMMARY [policy-graph]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

In `rpc_timeout`, `TestPolicyGraph.test_rollback_edges_unknown_stale_drift_and_slip` (`L695-730`) further asserts that `grasp` is invoked only `1` time and then routed along `unknown_state_reobserve` to read-only `resolve_unknown_state` (`1` call) to confirm grasp state—never blindly re-grasping. In `combined`, the executor sequentially fires three declarative rollback edges (`loc_drift_relocalize`, `stale_frame_retry`, and `grasp_slip_reopen`) alongside idempotent replay (`replay = 1`), passing independent verification at `obj_to_bin_m = 0.00030 m` (`18` node steps, `173` simulation ticks).

## 5. One-Command Reproduction and `--stdio` MCP Integration \{#reproduce}

Run the commands below from the repository root to reproduce everything (CPU-only, under 1 second):

```bash
cd codes/practices/robot-arm/rua-mcp-sandbox

# 1. Run all 25 deterministic unit tests
python3 -m unittest discover -s tests -v

# 2. Run the default 10-scenario × (naive, harness) benchmark (add --json or --output-dir outputs/rua-run)
python3 run_sandbox.py --scenario all --mode both

# 3. Run the nonzero frame-age braking envelope and closed-loop comparison experiment
python3 run_sandbox.py --experiment frame-age

# 4. Run the minimal Policy Graph multi-step orchestration 10-scenario matrix
python3 run_sandbox.py --experiment policy-graph

# 5. Run all experiments at once (matrix + frame-age + policy-graph)
python3 run_sandbox.py --experiment all --output-dir outputs/rua-run

# 6. Start the optional --stdio JSON-RPC 2.0 MCP server (with persistent ledger & trace export)
python3 mcp_server.py --stdio --scenario nominal --seed 0 \
  --ledger outputs/ledger.jsonl --trace outputs/trace.jsonl
```

Actual unit test summary from this run:

```text
Ran 25 tests in 0.161s

OK
```

In `--stdio` mode, send line-delimited JSON-RPC 2.0 messages to standard input to complete the handshake and call tools:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_observation","arguments":{"idempotency_key":"demo-obs-1"}}}
```

When `--output-dir` is enabled, each run exports per-tick auditable `<scenario>_<mode>.jsonl` traces (each line containing `tick`, `t`, `state_version`, `event_type`, and `payload`), a persistent `<scenario>_harness_ledger.jsonl` idempotency ledger, and `summary.json`.

## 6. Related Reading and Next Steps \{#references}

- [RUA Theory Chapter 0: Series Guide & Learning Map](/docs/foundations/agentic-robotics/intro)
- [RUA Theory Chapter 1: From VLA to RUA](/docs/foundations/agentic-robotics/from-vla-to-rua)
- [RUA Theory Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA Theory Chapter 3: Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA Theory Chapter 7: Real-Time RUA Architectures, Open-Source Unified Harnesses, and Dynamic Evaluation Benchmarks](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)
- [Quaddle Chapter 9: Embodied Harness Architecture: LLM, Agent, Harness & Skill Roles](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
- [Quaddle Chapter 10: Fault Injection, Pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
- [Quaddle Chapter 11: Sim2Real (Part 1): OpenCat Protocol, Serial Bridge & Bench Safety](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat)
- [Quaddle Chapter 12: Sim2Real (Part 2): System ID, Vision Localization & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
- [Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery](/docs/practices/humanoid/task-planning-demo/placeholder)
- [VLA Chapter 13: Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [Online Simulation Lab (Browser MuJoCo Physics)](/simulation): try zero-setup live MuJoCo WASM simulation with 7 legged and humanoid robots, challenge arenas, and push recovery to contrast with this sandbox's CPU-only kinematic contract verification
- [Asynchronous Action-Stop Decoupled RUA Scheduling and Latency Benchmark Sandbox](/docs/practices/robot-arm/async-rua-latency-sandbox): pure Python 3 standard-library `100 Hz` teaching benchmark (12 unit tests), quantitatively comparing serial blocking, 3D perception offloading, and `QuickSpotter` async decoupling across four $\gamma$ tiers, sudden-hazard emergency stops, tail-jitter spikes, and stale sensor frames
- [Conformal Prediction Uncertainty Calibration and Active Help-Seeking (KnowNo-Style) Sandbox](/docs/practices/robot-arm/conformal-abstention-sandbox): pure Python 3 standard-library teaching sandbox (12 unit tests) adding pre-execution uncertainty alignment on synthetic multiple-choice task distributions—implementing `Decimal` exact finite-sample quantile ranks, $k > n \Rightarrow +\infty$ conservative help-seeking, empty-set `FAIL_CLOSED_ABSTAIN` without `argmax` fallback, and distribution-shift recalibration
- [Cobot Physical Safety Envelope & Collision Energy Sandbox](/docs/practices/robot-arm/safety-envelope-sandbox): pure Python 3 standard-library 100 Hz physical safety-envelope sandbox (16 unit tests), complementing this lab with closed-form SSM separation-distance inversion, two-body collision force/pressure vs. clamping comparison, deceleration-envelope violation detection, and strict `operator_ack is True` reset semantics
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
