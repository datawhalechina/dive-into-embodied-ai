---
title: "Asynchronous Action-Stop Decoupled RUA Scheduling and Latency Benchmark Sandbox"
sidebar_label: "Async RUA latency sandbox"
sidebar_position: 5
displayed_sidebar: practicesRobotArmSidebar
description: "Pure Python 3 standard-library 100 Hz teaching sandbox for asynchronous Action-Stop decoupled RUA scheduling and latency-sensitive task evaluation: compares serial blocking, 3D perception offloading, and FlashRUA-style async decoupling (QuickSpotter) across four clock-dilation gamma tiers, moving-target interception, sudden-hazard emergency stops, slow-planner tail-jitter spikes, and stale sensor frames, with 12 deterministic unit tests and AST security audits."
---

# Asynchronous Action-Stop Decoupled RUA Scheduling and Latency Benchmark Sandbox

In [RUA Theory Chapter 7: Real-Time RUA Architectures, Open-Source Unified Harnesses, and Dynamic Evaluation Benchmarks](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks), we analyzed the **Horizon–Latency Dilemma** and established three core equations for synchronous turn latency decomposition, `QuickSpotter` asynchronous preemption braking margin, and the wall-clock-coupled simulation clock multiplier $\gamma$. Reading equations and architecture diagrams alone, however, rarely makes four concrete engineering questions self-evident:

1. **Why does "offline paused-clock" evaluation systematically mask latency collapse?** When switching from $\gamma = 0$ (`Offline`) to $\gamma \in \{1/8,\, 1/4,\, 1\}$, how does slow-reasoning wait time turn into physical drift that eats up a moving target's grasp window?
2. **Is 3D perception offloading plus concise reasoning alone** (Architecture B) **enough?** When a sudden hazard appears mid-motion, what happens to reaction latency and stopping distance as long as "deciding when to stop" remains coupled to the slow planner on the same turn channel?
3. **Even when the slow planner itself is slower and hits a tail-jitter spike, can action–stop async decoupling** (Architecture C) **still hold the emergency braking boundary?** Once a lightweight `QuickSpotter` stop checker and rate-limit-exempt bypass preemption are separated out, how strongly is stopping distance isolated from planner jitter?
4. **What if the `QuickSpotter` responsible for preemption itself receives stale frames, missing timestamps, or stalls past its latency budget?** Why must it pair with `fail-closed` gating, `UNKNOWN_STATE` contact isolation, and strict `operator_ack is True` E-stop reset rather than silently continuing execution?

To answer these questions directly, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies; no GPU, VLM, Isaac Sim, or MuJoCo required) `100 Hz` (`dt_s = 0.01 s`) pedagogical scheduling comparison sandbox in [`codes/practices/robot-arm/async-rua-latency-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/async-rua-latency-sandbox). Reusing the strict numeric validation, AST security audit, and pedagogical disclaimer conventions of [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) and [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox), it provides 4 reproducible experiments, per-tick UTF-8 JSONL trace exports, and 12 deterministic `unittest` cases.

:::danger[Pedagogical disclaimer & applicability boundaries]
- **Synthetic deterministic teaching benchmark**: All timing breakdowns, cruise speeds, braking decelerations, frame-age limits, and scene geometries in this sandbox are explicitly labeled **synthetic teaching placeholder parameters**, intended solely for building intuition about scheduling topology differences and running deterministic unit tests.
- **Zero-impersonation and zero-exaggeration statement**: This sandbox is **NOT equivalent to and does NOT claim or reproduce** official `RUABench` leaderboard scores, `Fast-RUA` / `FlashRUA` / `RUAcc-3D` paper measurements, or any real GPU/VLM edge inference latencies.
- **Never misuse as a certified safety system**: Software-layer `QuickSpotter` and `SafetyInterlock` **cannot replace** certified safety controllers, safety PLCs, hardwired `STO / SS1` functional-safety circuits, formal ISO 10218-1/2:2025 risk assessments, or physical robot bench stress tests incorporating rigid-body inertia and contact dynamics.
- **Honest verification scope**: All unit-test and CLI outputs reported below come verbatim from local **Python 3.14.5** (CPU-only, zero third-party dependencies) execution.
:::

## 1. Sandbox Architecture and Three-Generation Scheduling Comparison \{#architecture}

The sandbox follows a four-layer pipeline—"**Parameter & equation validation** (`models.py`) → **100 Hz deterministic simulator** (`simulator.py`) → **One-command reproduction CLI** (`run_sandbox.py`) → **AST audit & behavioral unit tests** (`tests/`)"—condensing the [three-generation evolutionary diagram in RUA Chapter 7](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks#evolution-diagram) into three directly ablatable `SchedulerProfile` configurations:

```mermaid
flowchart TB
    subgraph A["Architecture A: serial_blocking (serial blocking RUA)"]
        direction LR
        A1["Observation capture"] --> A2["Mental 3D geometry + verbose CoT + full-script generation"]
        A2 --> A3["Blocking execution"]
        A3 --> A1
    end

    subgraph B["Architecture B: offloaded_serial (3D perception offloading + concise reasoning)"]
        direction LR
        B1["Observation capture"] --> B2["3D tool offloading + concise reasoning + compact calls"]
        B2 --> B3["Synchronous short-segment execution"]
        B3 --> B1
    end

    subgraph C["Architecture C: flash_async_decoupled (action–stop async decoupling)"]
        direction TB
        C1["Slow Planner (allowed to be slower and suffer tail jitter)"] --> C2["Reusable micro-action primitive stream"]
        C2 --> C3["100 Hz physical actuator"]
        C4["Live observation frame + raw t_stamp"] --> C5["QuickSpotter lightweight stop checker + fail-closed gate"]
        C5 -->|"Rate-limit-exempt bypass_stop()"| C6["SafetyInterlock (UNKNOWN_STATE / E-stop latch)"]
        C6 -->|"Immediate braking"| C3
    end
```

### 1.1 Asynchronous Preemption and `UNKNOWN_STATE` Interlock Sequence \{#preemption-sequence}

```mermaid
sequenceDiagram
    participant SP as "Slow Planner"
    participant EX as "Micro-Action Executor (100 Hz)"
    participant QS as "QuickSpotter + Frame-Age Gate"
    participant SI as "SafetyInterlock (Rate-Limit-Exempt Bypass)"

    SP->>EX: "Dispatch reusable micro-action primitive (with side-effect class)"
    par Asynchronous parallel execution
        loop "Live monitoring (check t_mono / t_frame_stamp / spotter_latency_s)"
            QS->>QS: "check_spotter_gate() checks missing / future / stale / timeout"
        end
    and Continuous advancement
        EX->>EX: "Advance along +x at v_cruise at 100 Hz"
    end
    QS->>SI: "Hazard detected or gate fails → bypass_stop(cache=False)"
    SI->>EX: "Skip Slow Planner wait; enter constant-deceleration braking after tau_act"
    Note over SI,EX: "If side-effect is irreversible_contact, latch UNKNOWN_STATE and block writes"
    SI-->>SP: "Allow only read_only re-observation; E-stop reset strictly requires operator_ack is True"
```

### 1.2 Core Source Files and Division of Labor Across In-Repo Safety Sandboxes \{#module-overview}

| Source File | Core Responsibilities | Key Symbols / Classes |
| :--- | :--- | :--- |
| `models.py` | Pedagogical disclaimer, strict finite-number validation (rejecting `bool`, `None`, `NaN`, `Inf`), three synthetic architecture profiles, latency decomposition, clock drift, closed-form stopping distance, `check_preempt_margin`, `check_spotter_gate` `fail-closed` frame-age gate, and `SafetyInterlock` | `TEACHING_DISCLAIMER`, `require_finite_number`, `SchedulerProfile`, `default_profiles`, `compute_turn_latency`, `compute_idle_sim_drift`, `compute_stopping_distance`, `check_spotter_gate`, `SafetyInterlock` |
| `simulator.py` | Default `dt_s = 0.01 s` (`100 Hz`) deterministic simulator using exact constant-deceleration kinematics per tick; covers moving-target interception, sudden-hazard braking, tail-jitter isolation, and sensor-fault suite, with UTF-8 JSONL trace export | `SandboxConfig`, `TraceRecord`, `simulate_moving_target`, `simulate_hazard_stop`, `simulate_stale_observation_suite`, `write_trace_jsonl` |
| `run_sandbox.py` | One-command CLI supporting `--experiment {serial_vs_async,sudden_hazard_stop,jitter_spike,stale_observation,all}`, `--json`, and `--trace-out`; banner dynamically reads actual Python version and runtime parameters | `run_serial_vs_async`, `run_sudden_hazard_stop`, `run_jitter_spike`, `run_stale_observation`, `main` |
| `tests/test_async_rua_latency.py` | 12 deterministic `unittest` cases (AST pure-stdlib & no-dynamic-execution audit across all `.py` files, strict input and boundary validation, closed-form vs. simulation braking agreement, four-tier $\gamma$ ablation, strict async dominance, jitter isolation, `fail-closed` fault handling, bitwise determinism, and CLI subprocess export checks) | `TestPureStdlibAndSecurity`, `TestValidationAndClosedFormMath`, `TestSchedulingScenarios`, `TestDeterminismAndCLI` |

| Sandbox Project | Simulation Rate & Modeled Plant | Primary Verification Dimension | Connection to This Sandbox |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D tabletop pick-and-place MCP service | JSON-RPC tool contracts, persistent idempotency ledger, `UNKNOWN_STATE`, Policy Graph rollback edges & single-channel braking speed cap | Focuses on **protocol and tool-execution contracts**; this sandbox focuses on **slow-planning vs. fast-stop async topology and $\gamma$ clock coupling** |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` 1D human–robot collision & envelope | SSM protective separation distance, PFL collision force/pressure & clamping, reflected inertia, deceleration violation & brake-release lag | Provides **physical energy and envelope budgets**; this sandbox quantifies **reaction latency and overshoot caused by scheduler topology** |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` 2D point-mass CBF-QP | Disk/box forward invariance, symmetric saddle deadlock & drift-saturation infeasible `fail-closed` | Performs **tick-by-tick control-vector safety filtering**; this sandbox verifies **upper-layer RUA action–stop async decoupling** |
| **This sandbox `async-rua-latency-sandbox`** | **`100 Hz` 1D moving target / sudden hazard** | **Three-generation latency comparison, `gamma` clock-drift ablation, tail-jitter isolation, frame-age/monitor-timeout `fail-closed`** | **Turns fast–slow decoupling from [RUA Chapter 7](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) and [VLA Chapter 13](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) into CPU-verifiable experiments** |

## 2. Mathematical Model and Synthetic Parameters \{#math-model}

To avoid colliding with equation labels in existing chapters, all equations in this section use globally unique `eq:async-rua-*` labels.

### 2.1 Synchronous Turn Latency Decomposition and Clock-Coupled Drift \{#turn-latency-and-dilation}

For serial turn-based architectures (`serial_blocking` and `offloaded_serial`), the total duration of a single "observe–think–call–execute" turn decomposes as:

$$
\begin{equation}\label{eq:async-rua-turn-latency}
T_{\text{turn}} = \underbrace{T_{\text{cap}} + T_{\text{geom}} + T_{\text{think}} + T_{\text{gen}} + T_{\text{guard}} + T_{\text{jitter}}}_{T_{\text{wall}}^{\text{agent}}} + T_{\text{exec}}
\end{equation}
$$

where $T_{\text{wall}}^{\text{agent}}$ is the blocking wall-clock duration during which the actuator waits for reasoning output. Under dynamic evaluation with physical clock advancement multiplier $\gamma \in \{0,\, 1/8,\, 1/4,\, 1\}$ (matching the four-tier timing specification of public `RUABench`), the equivalent idle simulation duration that elapses in the physical world per synchronous wait is:

$$
\begin{equation}\label{eq:async-rua-clock-dilation}
\Delta t_{\text{sim}}^{\text{idle}} = \gamma \cdot T_{\text{wall}}^{\text{agent}}
\end{equation}
$$

When $\gamma = 0$ (`Offline`), $\Delta t_{\text{sim}}^{\text{idle}} \equiv 0$, so regardless of how slowly the model thinks, the target object remains frozen during reasoning; once switched to $\gamma = 1$ (`Online-Real-Time`), every second of thinking allows a moving target to escape the grasp window by $v_{\text{target}} \cdot T_{\text{wall}}^{\text{agent}}$.

### 2.2 Closed-Form Emergency Stopping Distance and Async Preemption Braking Margin \{#stopping-and-margin}

Let $v \ge 0$ be the end-effector cruise speed when a hazard appears, $\tau_{\text{react}} \ge 0$ be the total reaction latency before the braking command acts on the actuator, and $a_{\text{brake}} > 0$ be the maximum constant deceleration. The closed-form total stopping distance consists of the **unbraked coast distance** $d_{\text{react}}$ plus the **constant-deceleration braking distance** $d_{\text{brake}}$:

$$
\begin{equation}\label{eq:async-rua-stopping-distance}
d_{\text{stop}} = d_{\text{react}} + d_{\text{brake}} = v\,\tau_{\text{react}} + \frac{v^2}{2\,a_{\text{brake}}}
\end{equation}
$$

Under `flash_async_decoupled`, whenever `check_spotter_gate()` passes (non-null finite timestamps, $0 \le t_{\text{mono}} - t_{\text{frame\_stamp}} \le a_{\max}$, and $0 \le \tau_{\text{spot}} \le \tau_{\text{spot}}^{\max}$), the stop-critical path detaches completely from the slow planner's $T_{\text{think}}$ and $T_{\text{jitter}}$, governed instead by lightweight monitoring and bypass preemption:

$$
\begin{equation}\label{eq:async-rua-preempt-margin}
\tau_{\text{react}}^{\text{async}} = a_{\text{spot}} + \tau_{\text{spot}} + \tau_{\text{preempt}} + \tau_{\text{act}} \le \tau_{\text{react}}^{\max},
\qquad
v_{\text{rel}}\,\tau_{\text{react}}^{\text{async}} + \frac{v_{\text{rel}}^2}{2\,a_{\text{brake}}} \le r_{\text{margin}}
\end{equation}
$$

where $\tau_{\text{act}}$ is the low-level drive/fieldbus braking-actuation floor shared across all three architectures (synthetic default `0.02 s`). To keep discrete `100 Hz` stepping strictly aligned with closed-form Equation $\eqref{eq:async-rua-stopping-distance}$, the simulator integrates each `10 ms` braking substep using exact constant-deceleration kinematics $x \leftarrow x + v h - \frac{1}{2}a_{\text{brake}} h^2$ ($h = \min(\Delta t,\, v/a_{\text{brake}})$).

### 2.3 Three Synthetic Architecture Profiles (Teaching Placeholder Parameters) \{#synthetic-profiles}

All parameters below are **explicitly labeled synthetic teaching placeholders** (shared physics defaults: `dt_s = 0.01 s`, `v_cruise_mps = 0.40 m/s`, `a_brake_mps2 = 1.60 m/s²`, `tau_act_s = 0.02 s`, `target_start_m = 0.30 m`, `target_speed_mps = 0.05 m/s`, `target_exit_m = 0.85 m`, `intercept_tol_m = 0.035 m`, `hazard_trigger_s = 0.50 s`, `hazard_x_m = 0.36 m`):

| Profile | `t_cap` | `t_geom` | `t_think` | `t_gen` | `t_guard` | `t_exec` | $T_{\text{wall}}^{\text{agent}}$ | Async Preemption & `QuickSpotter` Parameters |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`serial_blocking`** | `0.02 s` | `0.40 s` | `0.80 s` | `0.30 s` | `0.01 s` | `0.25 s` | **`1.53 s`** | Disabled (stopping coupled to slow planner) |
| **`offloaded_serial`** | `0.02 s` | `0.05 s` | `0.22 s` | `0.08 s` | `0.01 s` | `0.20 s` | **`0.38 s`** | Disabled (stopping still coupled to concise planner) |
| **`flash_async_decoupled`** | `0.02 s` | `0.05 s` | **`0.45 s`** | `0.10 s` | `0.01 s` | `0.06 s` | `0.63 s` (offline path) | Enabled: `a_spot=0.02 s`, `tau_spot=0.03 s`, `tau_preempt=0.01 s`, `max_frame_age=0.25 s`, `max_spotter_latency=0.15 s`, initial primitive dispatch `0.08 s` |

> **Deliberate experimental control**: `flash_async_decoupled`'s slow-planner thinking time `t_think_s = 0.45 s` is **intentionally set more than twice as slow as** `offloaded_serial` (`0.22 s`). This controlled contrast proves quantitatively that what determines the emergency-braking safety boundary is **whether the control-flow topology decouples stop decisions from the slow planning loop**, not merely shrinking the main model.

## 3. Measured Verification Results (CPU-Only) \{#experiments}

All outputs below were executed locally in `codes/practices/robot-arm/async-rua-latency-sandbox/` under **Python 3.14.5** (CPU-only, zero third-party dependencies) and recorded verbatim.

### 3.1 Deterministic Unit Tests (12/12 Passing) \{#unit-tests}

Verbatim output of `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_async_rua_latency.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_async_rua_latency.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clock_dilation_ablation_exposes_offline_illusion (test_async_rua_latency.TestSchedulingScenarios.test_clock_dilation_ablation_exposes_offline_illusion) ... ok
test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed (test_async_rua_latency.TestSchedulingScenarios.test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed) ... ok
test_gamma_dilation_rejects_invalid_inputs (test_async_rua_latency.TestSchedulingScenarios.test_gamma_dilation_rejects_invalid_inputs) ... ok
test_jitter_spike_isolates_async_emergency_stop (test_async_rua_latency.TestSchedulingScenarios.test_jitter_spike_isolates_async_emergency_stop) ... ok
test_serial_vs_async_hierarchy_at_realtime (test_async_rua_latency.TestSchedulingScenarios.test_serial_vs_async_hierarchy_at_realtime) ... ok
test_spotter_gate_exact_boundaries_and_negative_latency (test_async_rua_latency.TestSchedulingScenarios.test_spotter_gate_exact_boundaries_and_negative_latency) ... ok
test_stale_observation_fail_closed_and_unknown_state_isolation (test_async_rua_latency.TestSchedulingScenarios.test_stale_observation_fail_closed_and_unknown_state_isolation) ... ok
test_sudden_hazard_async_strictly_beats_serial_and_offloaded (test_async_rua_latency.TestSchedulingScenarios.test_sudden_hazard_async_strictly_beats_serial_and_offloaded) ... ok
test_rejects_bool_nan_inf_none_and_bad_profile (test_async_rua_latency.TestValidationAndClosedFormMath.test_rejects_bool_nan_inf_none_and_bad_profile) ... ok
test_turn_latency_braking_and_margin_formulas (test_async_rua_latency.TestValidationAndClosedFormMath.test_turn_latency_braking_and_margin_formulas) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.418s

OK
```

### 3.2 Measured Output Across the Four Experiments \{#cli-results}

Verbatim stdout from `python3 run_sandbox.py --experiment all`:

```text
=== Async Action-Stop Decoupled RUA Latency Sandbox (Python 3.14.5, 100 Hz, dt=0.01s, stdlib only) ===
Params (synthetic): v_cruise=0.40m/s a_brake=1.60m/s^2 hazard_x=0.36m
Note: Synthetic deterministic teaching benchmark only (stdlib Python). All timing and kinematics parameters are educational placeholders; NOT equivalent to real RUABench scores, published paper timings, or certified functional safety / hardware STO/SS1 systems.

[serial_vs_async] (moving-target interception across clock-dilation modes)
  mode=Offline          gamma=0.0   profile=serial_blocking        ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Online-Slow      gamma=0.125 profile=serial_blocking        ok=True  esc=False turns=4  sim_t=1.635s idle_drift=0.7650s err=0.0338m
  mode=Online-Slow      gamma=0.125 profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.980s idle_drift=0.1900s err=0.0330m
  mode=Online-Slow      gamma=0.125 profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.770s idle_drift=0.0100s err=0.0345m
  mode=Online-Medium    gamma=0.25  profile=serial_blocking        ok=True  esc=False turns=4  sim_t=2.510s idle_drift=1.5300s err=0.0335m
  mode=Online-Medium    gamma=0.25  profile=offloaded_serial       ok=True  esc=False turns=5  sim_t=1.305s idle_drift=0.4750s err=0.0333m
  mode=Online-Medium    gamma=0.25  profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.780s idle_drift=0.0200s err=0.0350m
  mode=Online-Real-Time gamma=1.0   profile=serial_blocking        ok=False esc=True  turns=7  sim_t=12.210s idle_drift=10.7100s err=0.3105m
  mode=Online-Real-Time gamma=1.0   profile=offloaded_serial       ok=True  esc=False turns=6  sim_t=3.370s idle_drift=2.2800s err=0.0325m
  mode=Online-Real-Time gamma=1.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.850s idle_drift=0.0800s err=0.0345m

[sudden_hazard_stop] (nominal emergency braking without tail jitter)
  profile=serial_blocking        react=1.550s d_react=0.6200m d_brake=0.0500m d_stop=0.6700m x_stop=0.8700m overshoot=0.5100m violated=True
  profile=offloaded_serial       react=0.400s d_react=0.1600m d_brake=0.0500m d_stop=0.2100m x_stop=0.4100m overshoot=0.0500m violated=True
  profile=flash_async_decoupled  react=0.080s d_react=0.0320m d_brake=0.0500m d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[jitter_spike] (slow-planner tail spike +1.20s)
  profile=serial_blocking        react=2.750s d_stop=1.1500m x_stop=1.3500m overshoot=0.9900m violated=True
  profile=offloaded_serial       react=1.600s d_stop=0.6900m x_stop=0.8900m overshoot=0.5300m violated=True
  profile=flash_async_decoupled  react=0.080s d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[stale_observation] all_fail_closed=True stale_stops=5 good_reset=True replay_safe=True
  case=stale_frame      gate_ok=False reason=FRAME_STALE               action=SAFE_STOP verdict=UNKNOWN_STATE
  case=missing_stamp    gate_ok=False reason=INVALID_TELEMETRY         action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=future_stamp     gate_ok=False reason=FRAME_STAMP_FUTURE        action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=spotter_timeout  gate_ok=False reason=SPOTTER_LATENCY_EXCEEDED  action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=closed_loop_0.30 react=0.030s d_stop=0.0620m violated=False reason=FRAME_STALE verdict=UNKNOWN_STATE
```

### 3.3 Key Experimental Findings and Engineering Takeaways \{#key-takeaways}

| Scenario | Key Measured Result | Engineering Pitfall & Architectural Takeaway |
| :--- | :--- | :--- |
| **`serial_vs_async`** (four-tier $\gamma$ ablation) | At `Offline (0×)`, all three architectures tie (`0.760 s`, `idle_drift = 0.0000 s`); once switched to `Online-Real-Time (1×)`, `serial_blocking` accumulates `10.7100 s` of idle drift and misses the target (`err = 0.3105 m`), `offloaded_serial` finishes in `3.370 s` (`2.2800 s` drift), while `flash_async_decoupled` intercepts in just `0.850 s` (`0.0800 s` drift) | **Beware the "paused-clock illusion"**: long chains of thought that pass frozen offline evaluations expose severe time-window mismatches immediately at `1×` real-time physical pacing (Eq. $\eqref{eq:async-rua-clock-dilation}$) |
| **`sudden_hazard_stop`** (sudden hazard E-stop) | Mechanical deceleration distance is identical across all three (`d_brake = 0.0500 m`), but reaction coasting separates orders of magnitude: `serial_blocking` (`1.550 s`, `d_stop = 0.6700 m`, overshoot `0.5100 m`) > `offloaded_serial` (`0.400 s`, `0.2100 m`, overshoot `0.0500 m`) > `flash_async_decoupled` (**`0.080 s`**, **`0.0820 m`**, overshoot **`0.0000 m`**) | Cutting per-turn latency alone only shrinks overshoot without removing coupling risk; delegating stop verdicts to lightweight `QuickSpotter` holds the stopping boundary even with a slower `t_think` planner |
| **`jitter_spike`** (`+1.20 s` tail jitter) | Adding `+1.20 s` slow-planner tail delay inflates reaction time by `+1.20 s` on both coupled architectures (overshoot worsens to `0.9900 m` and `0.5300 m`); `flash_async_decoupled` stays completely invariant at `0.080 s` / `0.0820 m` / `0.0000 m` | **Worst-case tail latency governs physical safety margins**: without fast–slow decoupling, a single GC pause, long decode, or VRAM queue spike breaks through the safety envelope |
| **`stale_observation`** (fault `fail-closed`) | Stale frame (`0.30 s > 0.25 s`), missing timestamp `None`, future timestamp, spotter timeout (`0.22 s > 0.15 s`), and closed-loop stale frame (`react = 0.030 s`, `d_stop = 0.0620 m`) all trigger `SAFE_STOP`; `irreversible_contact` preemption latches `UNKNOWN_STATE` and blocks writes; non-bool `operator_ack` (`1`/`"true"`/`"false"`) is rejected; replaying an old reset key never clears a new E-stop | Async monitoring itself can fail: timestamps and spotter latency require `fail-closed` gating, strict boolean `operator_ack is True`, and an idempotency ledger that blocks replay-clearing a fresh E-stop |

## 4. One-Command Reproduction and JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/robot-arm/async-rua-latency-sandbox

# 1. Run all 12 deterministic unit tests (including AST pure-stdlib & no-dynamic-exec audits)
python3 -m unittest discover -s tests -v

# 2. Run all 4 experiments (human-readable comparison tables)
python3 run_sandbox.py --experiment all

# 3. Export structured JSON per experiment (for CI assertions or plotting)
python3 run_sandbox.py --experiment serial_vs_async --json
python3 run_sandbox.py --experiment sudden_hazard_stop --json
python3 run_sandbox.py --experiment jitter_spike --json
python3 run_sandbox.py --experiment stale_observation --json

# 4. Export per-tick UTF-8 JSONL traces across all scenarios
python3 run_sandbox.py --experiment all --trace-out outputs/async_rua_trace.jsonl
```

## 5. Related Reading and Next Steps \{#references}

- [RUA Theory Chapter 7: Real-Time RUA Architectures, Open-Source Unified Harnesses, and Dynamic Evaluation Benchmarks](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) (primary theory source: `OpenRUA`, `uni-robot-agent`, `Fast-RUA`, `FlashRUA`, `RUABench` four-tier $\gamma$ spec, and `RUAcc-3D`)
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (25 CPU-only unit tests: MCP JSON-RPC 2.0 contracts, single-writer serial queue, braking speed limits, and Policy Graph rollback edges)
- [VLA Chapter 13: Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) (`Agent 1 Hz / VLA 50 Hz / PD 500 Hz` process isolation, lock-free triple-buffered SPSC, four-level degraded safety controller, and `TriRateTimelinePlayground`)
- [Cobot Physical Safety Envelope & Collision Energy Sandbox](/docs/practices/robot-arm/safety-envelope-sandbox) (16 CPU-only unit tests: SSM protective separation distance, impact force/pressure, and brake-release lag drop)
- [Control Barrier Function (CBF-QP) Real-Time Safety Filter Sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) (12 CPU-only unit tests: 2D velocity-level CBF-QP, symmetric deadlock detection, and drift-saturation infeasible `fail-closed`)
- [Hardware Chapter 2: Physical Safety Engineering & Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto) (responsibility boundary between software watchdogs and hardwired `STO / SS1`)
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
