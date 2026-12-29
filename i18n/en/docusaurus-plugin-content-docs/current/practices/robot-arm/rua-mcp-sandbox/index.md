---
sidebar_position: 1
title: "RUA Robot-Arm MCP Sandbox: Contracts, Guardrails, and Fault Self-Recovery"
displayed_sidebar: practicesRobotArmSidebar
description: "Build a zero-dependency, pure Python 3 standard-library 20 Hz tabletop arm kinematics sandbox aligned with RUA Theory Chapter 2—implementing MCP JSON-RPC 2.0 skill contracts, braking-distance speed limits, rate-limit-exempt latched emergency stops, UNKNOWN_STATE isolation, and dual-frame TemporalVerifier fault self-recovery."
---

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

On any laptop or CI container with Python 3 installed, all 17 deterministic unit tests and the 10-scenario × 2-mode comparison matrix finish in under 1 second.

## 2. Module Architecture and Mapping to Chapter 2 Theory \{#architecture}

The sandbox is layered as "**Contracts → Guardrails → Simulation & Fault Injection → Independent Temporal Verification → Single-Writer MCP Server**," mapping 1-to-1 onto the [four-layer runtime architecture in RUA Chapter 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture):

```mermaid
flowchart TB
    CLIENT["Caller / Upper Agent (run_sandbox.py or external MCP client)"]
    MCP["mcp_server.py: single-writer FIFO serial queue + idempotency ledger + state_version optimistic lock + --stdio JSON-RPC 2.0"]
    CONTRACTS["contracts.py: JSON Schema tool contracts, SkillRequest / SkillReceipt, unprivileged ObservationSummary"]
    GUARD["guardrails.py: 3D workspace envelope & keep-out zone, braking speed cap, ramp clipping, frame-age & residual gates, latched E-stop & Watchdog"]
    VER["verifier.py: independent dual-frame TemporalVerifier (CONTINUE / RETRY / RECOVER / ABORT)"]
    SIM["arm_sandbox.py: 20 Hz deterministic pick-and-place kinematics sim + 8 fault-injection classes + JSONL trace"]

    CLIENT -->|"MCP tools/call (idempotency_key + version lock)"| MCP
    MCP --> CONTRACTS
    MCP --> GUARD
    MCP -->|"Serialized safe execution"| SIM
    SIM -->|"Unprivileged ObservationSummary (preserving raw t_stamp)"| MCP
    MCP -->|"SkillReceipt + dual-frame sliding window"| VER
    VER -->|"RETRY / RECOVER dispatch"| CLIENT
    GUARD -.->|"Rate-limit-exempt bypass stop / estop"| SIM
```

| Source File | Core Responsibilities | Corresponding Chapter 2 Section |
| :--- | :--- | :--- |
| `contracts.py` | `TOOL_SPECS` (10 tool JSON Schemas), JSON-RPC 2.0 envelopes, `SkillRequest` / `SkillReceipt` / `ObservationSummary`, side-effect classes (`read_only` / `reversible_motion` / `irreversible_contact`), and `safe_frame_age()` failing closed on `None`/NaN/Inf | [§3.1 Six Elements of a Skill Contract](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| `guardrails.py` | Workspace envelope & `camera_pillar` keep-out box, braking-distance speed bound & acceleration ramp clipping, `0.25 s` frame-age & `0.045 m` localization-residual gates, rate-limit-exempt latched emergency stop & `1.5 s` Watchdog | [§5 Hard Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) |
| `arm_sandbox.py` | 20 Hz deterministic pick-and-place kinematics simulation (`DT_S = 0.05 s`), 8 fault-injection classes, privileged ground truth exposed only to the post-hoc evaluator, and JSONL trace logging | [§1.2 Partial Observability & Evidence Distortion](/docs/foundations/agentic-robotics/rua-runtime-and-safety#partial-observability) |
| `verifier.py` | Independent dual-frame sliding-window `TemporalVerifier` checking strictly increasing `seq`, freshness, localization residual, stationary speed, and stage postconditions with retry/recovery budgets | [§4 Temporal Verifier](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) |
| `mcp_server.py` | Single-writer FIFO serial queue, optional JSONL persistent idempotency ledger, `expected_state_version` optimistic locking (`STALE_PLAN`), `UNKNOWN_STATE` labeling on `irreversible_contact` timeout, and optional `--stdio` server loop | [§2 Layered Runtime Architecture](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `run_sandbox.py` | Full 10-scenario × (`naive` vs `harness`) comparison CLI with table and `--json` output plus trace export | [§6 Mapping & Reproducible Experiments](/docs/foundations/agentic-robotics/rua-runtime-and-safety#mapping-and-repro) |
| `tests/test_rua_sandbox.py` | 17 deterministic `unittest` cases covering contracts, guardrail equations, E-stop, Watchdog, safety-bypass dedupe semantics, persistent idempotency, `UNKNOWN_STATE`, `--stdio` round-trip, and the full scenario matrix | — |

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
| **1. Braking-latency envelope & velocity ramp** | `guardrails.py:117-139` (`stop_distance`, `braking_velocity_bound`), `guardrails.py:142-181` (`clamp_velocity_ramp`), `guardrails.py:185-196` (`SafetyConfig` defaults), `guardrails.py:272-303` (`limit_velocity_cmd`, `eff_tau` at line `283`), `arm_sandbox.py:210-216` (`frame_age_s=0.0` at line `215`) | `TestGuardrails.test_braking_velocity_bound_matches_equation` (`L117-130`), `TestGuardrails.test_velocity_ramp_and_spike_clamp` (`L132-136`) | `python3 -m unittest discover -s tests -k test_braking_velocity_bound_matches_equation -k test_velocity_ramp_and_spike_clamp -v` | `Ran 2 tests in 0.000s — OK`: `d_clear <= 0` strictly returns `0.0`; back-substituting `stop_distance(v_max, 0.10, 1.2)` recovers `0.08` (to 9 decimal places); increasing `tau` to `0.25 s` strictly decreases `v_max`; `a_max_dec=0` raises `ValueError`; clamping a `1.8 m/s` step with `dt=0.05 s`, `a_max_ramp=1.0 m/s²`, and `v_cap=0.35 m/s` sets `ramp_clamped=cap_clamped=True` with speed magnitude `0.05 m/s` |
| **2. Frame-age & non-finite timestamp fail-closed gates** | `contracts.py:56-58` (`is_finite_number` excluding `bool`/`NaN`/`Inf`), `contracts.py:95-103` (`safe_frame_age`), `contracts.py:227-229` (`ObservationSummary.frame_age`), `guardrails.py:227-259` (`check_observation_gates`: missing `240-242`, future `243-245`, stale `246-248`, invalid localization `249-251`, residual exceeded `252-258`), `arm_sandbox.py:281-313` (`inject_missing_stamp_once` and preserving stale `t_stamp`) | `TestContracts.test_safe_frame_age_handles_none_and_non_finite` (`L73-78`), `TestContracts.test_observation_frame_age_none_safe` (`L80-83`), `TestGuardrails.test_observation_gates_reject_missing_future_stale_and_drift` (`L138-147`) | `python3 -m unittest discover -s tests -k test_safe_frame_age_handles_none_and_non_finite -k test_observation_frame_age_none_safe -k test_observation_gates_reject_missing_future_stale_and_drift -v` | `Ran 3 tests in 0.000s — OK`: `None`/`NaN`/`Inf` all return `None`; missing timestamp is rejected as `FRAME_STAMP_MISSING`, future timestamp `t_stamp=1.5 > 1.0` as `FRAME_STAMP_FUTURE`, stale frame as `FRAME_STALE`, and `loc_residual_m=0.06` as `LOCALIZATION_DIVERGED`; fresh valid frame returns `(True, "OK")` |
| **3. E-stop bypass, Watchdog & idempotency-dedup split** | `contracts.py:519-563` (`safe_stop`/`estop`/`reset_estop` marked `safety_bypass=True`), `guardrails.py:305-331` (`should_throttle` exemption `314-318`, latch block `320-322`, throttling `324-327`), `guardrails.py:333-350` (`latch_estop`/`reset_estop`), `guardrails.py:355-365` (`check_watchdog`), `mcp_server.py:139-147` (`safe_stop`/`estop` evaluated before idempotency check with `cache=False`), `mcp_server.py:173-177` (`reset_estop` retains dedup, `bool(...)` at line `174`), `arm_sandbox.py:537-559` | `TestGuardrails.test_throttle_bypass_latch_estop_and_watchdog` (`L149-166`), `TestMcpServer.test_safety_bypass_dedupe_semantics` (`L238-333`) | `python3 -m unittest discover -s tests -k test_throttle_bypass_latch_estop_and_watchdog -k test_safety_bypass_dedupe_semantics -v` | `Ran 2 tests in 0.000s — OK`: `stop` bypasses throttling; reset without acknowledgement is rejected; heartbeat gap `1.6 s > 1.5 s` latches E-stop; duplicate key `e1` still triggers `estop` with `replayed=False`; replaying old key `r1` (`reset_estop(operator_ack=True)`) returns `replayed=True` without clearing a new E-stop; `estop` colliding on key `r1` still latches and does not overwrite the cached entry; duplicate key `s1` on `safe_stop` zeroes velocity again |
| **4. Irreversible / reversible timeout `UNKNOWN_STATE`** | `contracts.py:425-479` (`move_to` as `reversible_motion`, `grasp`/`place` as `irreversible_contact`), `contracts.py:494-504` (`resolve_unknown_state` as `read_only`), `mcp_server.py:198-224` (cleared via read-only re-observation), `mcp_server.py:240-241` (blocks subsequent write operations), `mcp_server.py:287-306` (`TimeoutError` branching), `arm_sandbox.py:371-379`, `425-451`, `497-508`, `561-564` | `TestMcpServer.test_unknown_state_and_reversible_timeout` (`L335-382`) | `python3 -m unittest discover -s tests -k test_unknown_state_and_reversible_timeout -v` | `Ran 1 test in 0.000s — OK`: `grasp` timeout returns `UNKNOWN_STATE` and sets `unknown_state=True`; subsequent `move_to` is rejected (`REJECTED_PRECONDITION`, reason contains `unknown_state`); `resolve_unknown_state` verifies a fresh observation, returns `OK`, and clears the flag; `move_to` timeout returns only `TIMED_OUT` with `unknown_state=False` |
| **5. Cross-restart persistent idempotency ledger & `STALE_PLAN`** | `contracts.py:268-282` (`SkillRequest.__post_init__`), `contracts.py:350-379` (`SkillReceipt` serialization), `mcp_server.py:65-90` (`_load_ledger`/`_persist_receipt`), `mcp_server.py:116-117` (`cache` controls persistence), `mcp_server.py:150-165` (cache hit replay without touching hardware), `mcp_server.py:227-233` (version mismatch returns `STALE_PLAN`) | `TestMcpServer.test_idempotency_persistence_and_stale_plan` (`L197-236`) | `python3 -m unittest discover -s tests -k test_idempotency_persistence_and_stale_plan -v` | `Ran 1 test in 0.002s — OK`: initial `move_to` returns `OK` with `replayed=False`; resubmitting the same key returns `replayed=True`; a new `RuaMcpServer` reloaded from `ledger.jsonl` still returns `replayed=True` on the same key with `sb2.metrics.total_ticks == 0`; version mismatch (`expected_state_version=0`) returns `STALE_PLAN` |

:::note[Two implementation boundaries identified by source inspection]
1. **Internal 20 Hz closed loop passes `frame_age_s=0.0` (`arm_sandbox.py:215`)**: `TabletopArmSandbox._advance_tick()` at `arm_sandbox.py:210-216` calls `limit_velocity_cmd(..., frame_age_s=0.0)`, so during live sandbox execution the current frame age is not added into `eff_tau` at `guardrails.py:283` (stale frames and missing timestamps are instead intercepted by the outer preconditions gate at `mcp_server.py:247-262` and the dual-frame `TemporalVerifier`; the frame-age term inside `eff_tau` currently takes effect only when calling `limit_velocity_cmd` directly). To tighten the braking bound dynamically with frame age while in motion, pass the latest observation's frame age into `_advance_tick()`.
2. **`reset_estop` reads `operator_ack` via `bool(...)` (`mcp_server.py:174`)**: `mcp_server.py:174` writes `ack = bool(req.args.get("operator_ack", False))` rather than strict `is True` validation. Although the JSON Schema at `contracts.py:557` declares `"type": "boolean"`, direct calls via `SkillRequest.from_dict()` / `submit_serial()` bypass JSON Schema validation, allowing truthy values such as `"false"` or `1` to coerce to `True`. Production implementations should enforce `req.args.get("operator_ack") is True` with strict type validation.
:::

## 5. One-Command Reproduction and `--stdio` MCP Integration \{#reproduce}

Run the commands below from the repository root to reproduce everything (CPU-only, under 1 second):

```bash
cd codes/practices/robot-arm/rua-mcp-sandbox

# 1. Run all 17 deterministic unit tests
python3 -m unittest discover -s tests -v

# 2. Run the full 10-scenario × (naive, harness) benchmark (add --json or --output-dir outputs/rua-run)
python3 run_sandbox.py --scenario all --mode both

# 3. Start the optional --stdio JSON-RPC 2.0 MCP server (with persistent ledger & trace export)
python3 mcp_server.py --stdio --scenario nominal --seed 0 \
  --ledger outputs/ledger.jsonl --trace outputs/trace.jsonl
```

Actual unit test summary from this run:

```text
Ran 17 tests in 0.102s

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
- [Quaddle Chapter 9: Embodied Harness Architecture: LLM, Agent, Harness & Skill Roles](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
- [Quaddle Chapter 10: Fault Injection, Pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
- [Quaddle Chapter 11: Sim2Real (Part 1): OpenCat Protocol, Serial Bridge & Bench Safety](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat)
- [Quaddle Chapter 12: Sim2Real (Part 2): System ID, Vision Localization & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
- [Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery](/docs/practices/humanoid/task-planning-demo/placeholder)
- [VLA Chapter 13: Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
