---
title: "Cobot Physical Safety Envelope & Collision Energy Sandbox"
sidebar_label: "Physical safety envelope sandbox"
sidebar_position: 3
displayed_sidebar: practicesRobotArmSidebar
description: "Pure Python 3 standard-library collaborative-robot physical safety envelope teaching sandbox (ISO/TS 15066 intuition): two-body collision energy/force/pressure vs. clamping, reflected-inertia conversion, protective separation distance & closed-form SSM speed inversion, 100 Hz deterministic braking simulation, rate-limit-exempt latched E-stop, and 16 unit tests."
---

# Cobot Physical Safety Envelope & Collision Energy Sandbox

In [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees), we derived the Speed and Separation Monitoring (SSM) protective separation distance equation, the two-body spring–mass peak impact force formula, reflected rotor inertia conversion, and hardwired STO / SS1 with fail-safe brake drop timing for collaborative applications. Yet reading equations and tables alone rarely builds crisp engineering intuition around four concrete questions:

1. **Why is clamping so much more dangerous than a free-recoil impact?** For the exact same `4 kg` lightweight arm, when a human body part is pinned against a rigid benchtop ($m_H \to \infty$), by how much do reduced mass, collision kinetic energy, and peak impact force actually jump?
2. **If total contact force stays below the budget ceiling, how can a collision still cause serious injury?** When effective contact area shrinks from a rounded compliant guard of `20 cm²` down to a sharp edge of `2 cm²`, how does peak contact pressure breach the limit first?
3. **If sensor frame age spikes by just `0.25 s`, how much safety margin gets eaten?** Why must a safety monitor immediately execute a `fail-closed` E-stop latch whenever frame age exceeds the maximum allowance or a missing/`NaN` timestamp arrives?
4. **When braking deceleration degrades or an E-stop arrives inside a throttling window, how does the system hold the line?** Why must reset confirmation enforce strict `operator_ack is True` validation, and transition solely to a zero-speed standby state?

To answer these concretely, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies; no GPU, NumPy, MuJoCo, or ROS 2 required) educational cobot physical safety envelope and collision energy sandbox in [`codes/practices/robot-arm/safety-envelope-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/safety-envelope-sandbox), complete with 6 core scenarios, parameter sensitivity / reflected-inertia sweeps, and 16 deterministic `unittest` cases (including AST pure-stdlib and no-dynamic-execution audits).

:::danger[Pedagogical disclaimer & copyright/compliance boundaries]
- **Never misuse as a certification tool**: This sandbox is built strictly for **educational intuition and unit-test verification**. It **cannot replace** certified safety PLCs, hardwired STO / SS1 functional-safety loops, physical collision testing with a biofidelic force gauge, or formal ISO compliance risk assessments.
- **Does NOT include ISO/TS 15066 Annex A limit tables**: Neither this sandbox nor this tutorial **reproduces, embeds, or fabricates** the copyrighted numerical force/pressure limit tables for the 29 human body regions in ISO/TS 15066:2016 Annex A (or corresponding ISO 10218-2:2025 clauses). Parameters used in code—such as `force_limit_n = 100.0 N`, `pressure_limit_pa = 250_000.0 Pa`, and `effective_area_m2 = 2.0e-3 m²` (versus `2.0e-4 m²` for the sharp-edge contrast)—are **explicitly labeled synthetic pedagogical example parameters** (with force budgets and collision/SSM parameters aligned with [Hardware Chapter 2 §2.3](/docs/foundations/hardware/physical-safety-and-fault-trees#python-teaching-example)).
- **Honest verification scope**: All unit-test and scenario figures reported below come directly from local **Python 3.14.5** (CPU-only) execution in this session. The sandbox is a 1D rigid-body point-contact pedagogical proxy and omits multi-body full-dynamics operational-space inertia matrices $M(q)$, tissue viscoelastic damping, and real sensor-noise identification.
:::

## 1. Sandbox Positioning & Module Architecture \{#architecture}

Following the zero-dependency pure-stdlib design of [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) and [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox), this sandbox cleanly decouples "**Analytical safety models → 100 Hz deterministic monitor loop → Scenario & sweep CLI → AST-audited unit tests**":

```mermaid
flowchart TB
    CMD["Upper motion command v_cmd<br/>(with non-stop throttling window)"] --> GATE["Safety monitor: 100 Hz closed loop (simulator.py)"]
    SENS["Human-robot separation & sensor frame_age_s"] --> GATE
    ESTOP["Unthrottled E-stop bypass estop_request"] --> LATCH["E-stop latch ESTOP_LATCHED<br/>(strict operator_ack is True resets to SAFE_IDLE)"]

    GATE --> AGE{"frame_age_s finite, non-negative, <= 0.25 s?"}
    AGE -->|"No (missing/NaN/Inf/stale)"| LATCH
    AGE -->|"Yes"| SSM["SSM separation S_p & closed-form inverse v_ssm_cap"]
    SSM --> PFL["PFL impact model v_pfl_cap<br/>(dual force & pressure constraints)"]
    PFL --> LIM["Target speed clamping & decel-envelope monitoring"]
    SSM -->|"sep <= S_p (latched until standstill)"| BRK["Controlled / emergency braking"]
    LATCH --> BRK
    LIM --> BRK
    BRK --> DEC{"Measured decel >= 5.0 m/s^2?"}
    DEC -->|"No (degraded violation)"| LATCH
    DEC -->|"Yes"| KIN["1D kinematics update & first-contact peak evaluation"]
    KIN --> LOG["Per-tick JSONL export & summary aggregation"]
```

| Source file | Core responsibilities | Key functions / classes |
| :--- | :--- | :--- |
| `models.py` | Strict finite-number validation (rejecting `bool`, `NaN`, invalid `Inf`, and invalid negatives), reduced mass, series stiffness, reflected-inertia equivalent mass, impact evaluation (force + pressure), SSM distance & closed-form inverse, deceleration-envelope check, and brake-lag drop diagnostics | `require_finite_number`, `reduced_mass`, `series_stiffness`, `effective_rotational_mass`, `evaluate_impact`, `compute_ssm_distance`, `ssm_max_robot_speed`, `check_braking_envelope`, `diagnose_brake_drop` |
| `simulator.py` | `100 Hz` (`dt_s = 0.01 s`) deterministic 1D human–robot approach and braking simulator; non-stop command throttling (`0.05 s`), rate-limit-exempt E-stop bypass, `fail-closed` frame-age gating, SSM standstill hysteresis hold, deceleration-violation latching, strict `operator_ack is True` reset to `SAFE_IDLE`, and JSONL export | `RobotSafetyConfig`, `SimTick`, `SimSummary`, `SafetyEnvelopeSimulator`, `write_trace_jsonl` |
| `run_sandbox.py` | One-command CLI for 6 safety scenarios and 3 sensitivity / reflected-inertia sweeps, supporting `--experiment`, `--json`, and `--trace-out` | `run_nominal_cruise`, `run_overspeed_collision`, `run_clamping_vs_transient`, `run_stale_frame_margin`, `run_estop_braking`, `run_decel_fault`, `run_sensitivity` |
| `tests/test_safety_envelope.py` | 16 deterministic `unittest` cases covering AST pure-stdlib & no-`eval`/`exec`/`compile`/`__import__` security checks, line-by-line alignment with Hardware Ch. 2 §2.3 examples, `< 1e-12` inverse round-trip error, pressure-first breach, stale-frame & E-stop latching, bitwise determinism, and CLI exports | `TestPureStdlibAndSecurity`, `TestInputValidation`, `TestPhysicsModels`, `TestSimulatorScenarios`, `TestDeterminismAndCLI` |

### 1.1 Responsibility Split with Sibling Sandboxes \{#sandbox-comparison}

| Sandbox project | Control rate & DoF | Primary safety focus | `reset_estop` acknowledgement check |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D tabletop pick-and-place kinematics | MCP JSON-RPC 2.0 contracts, idempotent ledger, `UNKNOWN_STATE` isolation & Policy Graph self-recovery | `bool(...)` (flagged in [§4.1 boundary notes](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)) |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | 2D $\mathrm{SE}(2)$ trajectory optimization | Rigid attachment, damped LM anti-tunneling obstacle avoidance, conflict rejection & bounded backtrack monitor | `clear_fault_latch()` explicit finite-observation unlock |
| **This sandbox `safety-envelope-sandbox`** | **`100 Hz` 1D approach/braking & analytical envelopes** | **SSM separation distance & closed-form inverse, two-body collision force/pressure & clamping, reflected inertia, decel-envelope violations & brake-lag drop** | **Strict `operator_ack is True`** (rejects `1` / `"true"` truthy values), transitions only to `SAFE_IDLE` at standstill |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` 2D point-mass velocity-level CBF-QP | Disk + box forward invariance, optional drift & actuator saturation, exact 2D KKT solving, symmetric deadlock detection & true infeasible `fail-closed` | Strict `operator_ack is True` and all barriers $h_i(x) \ge 0$ |

## 2. Core Mathematical Models & Closed-Form Inversion \{#math-models}

This sandbox implements directly the four core equations from [Hardware Chapter 2](/docs/foundations/hardware/physical-safety-and-fault-trees) (labels `eq:safety-ssm-distance`, `eq:safety-reduced-mass`, `eq:safety-impact-force`, and `eq:safety-eff-mass-inertia`), while completing the code layer with **dual force–pressure constraints**, **cancellation-free closed-form SSM speed inversion**, and **brake-lag free-fall diagnostics**.

### 2.1 Two-Body Collision Energy, Dual Force–Pressure Constraints & Clamping Degeneration \{#impact-and-pressure}

Given the robot's normal effective mass at contact $m_R > 0$, the struck human body part's effective mass $m_H \in (0, +\infty]$, and the series equivalent contact stiffness $k$ (computed from $1/k = 1/k_H + 1/k_R$, with $k_R = +\infty$ for a rigid shell):

$$
\begin{equation}\label{eq:ses-impact-pressure}
\mu = \begin{cases}
\dfrac{m_R\,m_H}{m_R + m_H}, & m_H < +\infty \text{ (transient free impact)} \\[8pt]
m_R, & m_H = +\infty \text{ (quasi-static clamping)}
\end{cases},
\qquad
F_{\max} = v_{\text{rel}}\sqrt{\mu\,k},
\qquad
p_{\max} = \frac{F_{\max}}{A_{\text{eff}}}
\end{equation}
$$

When both the pedagogical force ceiling $F_{\text{limit}}$ and pedagogical pressure ceiling $p_{\text{limit}}$ are active simultaneously, the maximum allowable relative speed is governed by whichever constraint is **tighter** (`limiting_factor` is reported as `"force"`, `"pressure"`, or `"tie"`):

$$
\begin{equation}\label{eq:ses-v-rel-max}
v_{\text{rel,max}} = \min\!\left(\frac{F_{\text{limit}}}{\sqrt{\mu\,k}},\;\frac{p_{\text{limit}}\,A_{\text{eff}}}{\sqrt{\mu\,k}}\right)
\end{equation}
$$

During the first few milliseconds of a high-bandwidth impact—before software impedance stiffness can react—the joint's reflected rotor inertia $J_{\text{ref}} = N^2 J_m$ projects directly through the moment arm $r$ as the contact-point equivalent mass $m_{R,\text{rot}} = (J_{\text{link}} + N^2 J_m) / r^2$.

### 2.2 SSM Protective Separation Distance & Cancellation-Free Closed-Form Inversion \{#ssm-closed-form-inverse}

Let $T_{\text{eff}} = T_r + a_{\text{frame}}$ be the conservative effective reaction time including sensor frame age (`frame_age_s` must be a non-negative finite real number $\le 0.25\text{ s}$; otherwise the monitor latches `fail-closed` E-stop immediately). The SSM protective separation distance satisfies:

$$
\begin{equation}\label{eq:ses-ssm-forward}
S_p(v_r, a_{\text{frame}})
= \underbrace{v_h\!\left(T_{\text{eff}} + \frac{v_r}{a_{\text{dec}}}\right)}_{S_h}
+ \underbrace{v_r\,T_{\text{eff}}}_{S_r}
+ \underbrace{\frac{v_r^2}{2\,a_{\text{dec}}}}_{S_s}
+ C + Z_d + Z_r
\end{equation}
$$

Define the static standstill margin $S_0 = v_h T_{\text{eff}} + C + Z_d + Z_r$, the remaining net clearance available for robot motion $d_{\text{avail}} = S_{\text{sep}} - S_0$, and the auxiliary term $b = a_{\text{dec}} T_{\text{eff}} + v_h \ge 0$. When $d_{\text{avail}} \le 0$, `ssm_max_robot_speed()` strictly returns `0.0`; otherwise it evaluates the rationalized numerator form of the positive root, completely eliminating floating-point cancellation when $2 a_{\text{dec}} d_{\text{avail}} \ll b^2$:

$$
\begin{equation}\label{eq:ses-ssm-inverse}
v_{r,\max}
= \sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} - b
= \frac{2\,a_{\text{dec}}\,d_{\text{avail}}}{\sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} + b}
\end{equation}
$$

Notice that when $v_h = C = Z_d = Z_r = 0$, Equation $\eqref{eq:ses-ssm-inverse}$ reduces identically to the [RUA MCP Sandbox braking speed-bound equation](/docs/practices/robot-arm/rua-mcp-sandbox#braking-and-ramp)—mathematically unifying both tutorial tracks.

### 2.3 Braking Deceleration Envelope & Brake-Lag Free-Fall Diagnostics \{#braking-and-drop}

- **Per-tick deceleration envelope**: During active E-stop or SSM protective braking, each tick computes the measured deceleration $a_{\text{meas}} = (v_{k-1} - v_k) / \Delta t$. If the robot has not yet reached standstill ($v_k > 0$) and $a_{\text{meas}} + 10^{-9} < a_{\min}$, the monitor immediately declares a deceleration-envelope violation and latches `DECEL_ENVELOPE_VIOLATION` (while allowing kinematics to coast at the true degraded physical deceleration—never "faking stronger brakes with a software alarm").
- **Brake-closing lag on non-self-locking axes**: For ball screws or low-ratio QDD vertical axes, firing STO first and waiting for a fail-safe spring-applied electromagnetic brake to close over lag $t_{\text{lag}}$ yields free-fall impact speed $v_{\text{drop}} = g\,t_{\text{lag}}$ and drop distance $h_{\text{drop}} = \frac{1}{2} g\,t_{\text{lag}}^2$ (with pedagogical defaults $t_{\text{lag}} = 40\text{ ms}$ and $g = 9.81\text{ m/s}^2$, giving $h_{\text{drop}} = 7.85\text{ mm}$ and $v_{\text{drop}} = 0.392\text{ m/s}$)—highlighting why vertical gravity-loaded axes should prefer **SS1** (Stop Cat 1).

## 3. Measured Verification Results (CPU-Only) \{#experiments}

All commands below were executed locally in `codes/practices/robot-arm/safety-envelope-sandbox/` using **Python 3.14.5** (CPU-only, zero third-party dependencies).

### 3.1 Deterministic Unit Tests (16/16 Passing) \{#unit-tests}

Verbatim output from running `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_safety_envelope.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_and_invalid_negatives (test_safety_envelope.TestInputValidation.test_rejects_bool_nan_inf_and_invalid_negatives) ... ok
test_braking_envelope_and_brake_drop_kinematics (test_safety_envelope.TestPhysicsModels.test_braking_envelope_and_brake_drop_kinematics) ... ok
test_clamping_vs_transient_and_padding_lever (test_safety_envelope.TestPhysicsModels.test_clamping_vs_transient_and_padding_lever) ... ok
test_hardware_ch2_section23_impact_cases_match (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_impact_cases_match) ... ok
test_hardware_ch2_section23_reflected_inertia_and_ssm (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_reflected_inertia_and_ssm) ... ok
test_pressure_exceeded_before_force_when_area_shrinks (test_safety_envelope.TestPhysicsModels.test_pressure_exceeded_before_force_when_area_shrinks) ... ok
test_ssm_closed_form_inverse_round_trip (test_safety_envelope.TestPhysicsModels.test_ssm_closed_form_inverse_round_trip) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_safety_envelope.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clamping_vs_transient_scenario (test_safety_envelope.TestSimulatorScenarios.test_clamping_vs_transient_scenario) ... ok
test_decel_fault_detected_and_stopping_distance (test_safety_envelope.TestSimulatorScenarios.test_decel_fault_detected_and_stopping_distance) ... ok
test_estop_unthrottled_latch_and_strict_operator_ack (test_safety_envelope.TestSimulatorScenarios.test_estop_unthrottled_latch_and_strict_operator_ack) ... ok
test_nominal_cruise_safe_and_clean (test_safety_envelope.TestSimulatorScenarios.test_nominal_cruise_safe_and_clean) ... ok
test_overspeed_collision_unprotected_vs_pfl_vs_protected (test_safety_envelope.TestSimulatorScenarios.test_overspeed_collision_unprotected_vs_pfl_vs_protected) ... ok
test_sensitivity_sweeps_monotonic (test_safety_envelope.TestSimulatorScenarios.test_sensitivity_sweeps_monotonic) ... ok
test_stale_frame_margin_and_missing_fail_closed (test_safety_envelope.TestSimulatorScenarios.test_stale_frame_margin_and_missing_fail_closed) ... ok

----------------------------------------------------------------------
Ran 16 tests in 0.194s

OK
```

### 3.2 Six Scenarios & Sensitivity Sweep Output \{#cli-results}

Verbatim standard output from running `python3 run_sandbox.py --experiment all`:

```text
=== Safety Envelope Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: does NOT reproduce ISO/TS 15066 Annex A limit tables and CANNOT replace certified safety PLCs, biomechanical dynamometer measurements, or formal ISO compliance assessment.

[nominal_cruise] ticks=200 min_sep=1.116m max_sp=0.378m estop=False impact=False decel_faults=0
[overspeed_collision:unprotected] impact=True v_imp=0.800m/s F_max=198.5N p_max=99.2kPa f_exc=True p_exc=False min_sep=0.000m
[overspeed_collision:pfl_only] impact=True v_imp=0.403m/s F_max=100.0N p_max=50.0kPa f_exc=False p_exc=False min_sep=0.000m
[overspeed_collision:ssm_and_pfl] impact=False v_imp=0.000m/s F_max=0.0N p_max=0.0kPa f_exc=False p_exc=False min_sep=0.282m
[clamping:A_light_free_rigid] mR=4.0 mH=2.5 mu=1.538 k=40000.0 Ek=0.192J F=124.0N p=62.0kPa v_max=0.403m/s limit=force safe=False
[clamping:B_light_clamping_rigid] mR=4.0 mH=inf mu=4.000 k=40000.0 Ek=0.500J F=200.0N p=100.0kPa v_max=0.250m/s limit=force safe=False
[clamping:C_heavy_free_rigid] mR=10.0 mH=2.5 mu=2.000 k=40000.0 Ek=0.250J F=141.4N p=70.7kPa v_max=0.354m/s limit=force safe=False
[clamping:D_heavy_free_padded] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=34.0kPa v_max=0.736m/s limit=force safe=True
[clamping:E_heavy_free_padded_sharp_edge] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=339.7kPa v_max=0.368m/s limit=pressure safe=False
[stale_frame_margin] age=0.00s->Sp=0.518m | age=0.10s->Sp=0.738m | age=0.20s->Sp=0.958m | age=0.25s->Sp=1.068m
                     stale_faults=50 estop=True reason=FRAME_STALE final_v=0.000m/s
[estop_braking] tick=51 reset_moving=False latched_after_invalid=True valid_reset=True post_state=SAFE_IDLE post_v=0.000m/s brake_lag=40ms drop=7.85mm v_drop=0.392m/s hint=SS1
[decel_fault:nominal_decel] brake_dist=0.064m decel_faults=0 estop=False reason=none
[decel_fault:degraded_decel] brake_dist=0.213m decel_faults=53 estop=True reason=DECEL_ENVELOPE_VIOLATION
             stopping_distance_ratio=3.33x
[sensitivity:inertia] N=6->m_rot=0.0144kg N=100->m_rot=4.0000kg ratio=277.78x
[sensitivity:padding] kR=5000->F=47.1N(vmax=1.061) | kR=12000->F=67.9N(vmax=0.736) | kR=40000->F=100.0N(vmax=0.500) | kR=inf->F=141.4N(vmax=0.354)
[sensitivity:ssm_Tr]  Tr=0.05s->Sp=0.510m | Tr=0.10s->Sp=0.630m | Tr=0.20s->Sp=0.870m | Tr=0.35s->Sp=1.230m | Tr=0.50s->Sp=1.590m
```

### 3.3 Key Engineering Takeaways at a Glance \{#key-takeaways}

| Scenario / sweep | Key measured contrast | Physical & safety engineering insight |
| :--- | :--- | :--- |
| **`overspeed_collision`** | Unprotected `0.800 m/s` hits at `198.5 N` (exceeded); PFL-only caps speed to `0.403 m/s` and hits at `100.0 N`; SSM + PFL maintains `min_sep = 0.282 m` with zero contact | PFL bounds worst-case impact energy while SSM eliminates unintended contact—they complement rather than replace each other |
| **`clamping_vs_transient`** | Cases A–D match Hardware Ch. 2 §2.3 (`124.0 / 200.0 / 141.4 / 67.9 N`); Case E keeps `F = 67.9 N < 100 N` yet a `10×` area reduction spikes pressure to **`339.7 kPa > 250 kPa`** | **Pressure frequently breaches limits before total force**: even with soft padding, chamfer edges and eliminate exposed bolt heads or sharp corners |
| **`stale_frame_margin`** | At `v_r = 0.60 m/s`, growing frame age from `0.00 s` to `0.25 s` expands $S_p$ from `0.518 m` to **`1.068 m`** (more than doubling); hitting `0.30 s` immediately latches `FRAME_STALE` and stops | Frame age directly consumes separation margin; missing, `NaN`/`Inf`, negative, `bool`, and expired frame ages must always fail closed |
| **`estop_braking`** | After tick `50` (`t = 0.50 s`) accepts a regular command, E-stop bypasses throttling on tick `51` (only `0.01 s` later, strictly inside the `0.05 s` throttle window) and latches immediately; reset while moving is rejected; `False`/`0`/`1`/`"true"`/`"false"`/`None`/`[True]` are all rejected; only standstill `operator_ack is True` enters `SAFE_IDLE` (`0.000 m/s`); `40 ms` brake lag yields **`7.85 mm`** free fall | E-stop must be rate-limit-exempt and latched; strict identity checking prevents truthy non-bool unlocks; vertical non-self-locking axes should prefer **SS1** |
| **`decel_fault`** | Nominal `5.0 m/s²` stops in **`0.064 m`** (zero faults); degradation to `1.5 m/s²` stretches stopping distance to **`0.213 m`** (**`3.33×`**), raising `53` fault ticks and latching `DECEL_ENVELOPE_VIOLATION` | Never assume motors always deliver nominal deceleration—monitor actual deceleration continuously throughout braking |
| **`sensitivity`** | `N=6` vs. `N=100` equivalent reflected mass is `0.0144 kg` vs. `4.0000 kg` (**`277.78×`**); sweeping $T_r$ from `0.05 s` to `0.50 s` grows $S_p$ linearly to `1.590 m` (slope $v_h + v_r = 2.40\text{ m/s}$) | Directly matches Exercises 1–2 in [Hardware Ch. 2 §6.3](/docs/foundations/hardware/physical-safety-and-fault-trees#exercises); when comparing QDD vs. harmonic drives, always check real rotor $J_m$ alongside $N^2$ |

## 4. One-Command Reproduction & JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/robot-arm/safety-envelope-sandbox

# 1. Run all 16 deterministic unit tests (incl. AST pure-stdlib & no-dynamic-exec audit)
python3 -m unittest discover -s tests -v

# 2. Run all 6 scenarios and 3 sensitivity sweeps
python3 run_sandbox.py --experiment all

# 3. Export structured JSON on demand (for CI assertions or plotting)
python3 run_sandbox.py --experiment clamping_vs_transient --json
python3 run_sandbox.py --experiment stale_frame_margin --json
python3 run_sandbox.py --experiment sensitivity --json

# 4. Export per-tick JSONL traces across all simulations
python3 run_sandbox.py --experiment all --trace-out outputs/safety_trace.jsonl
```

## 5. Related Reading & Next Steps \{#references}

- [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) (primary theory source: standards evolution, §2.3 worked examples, STO / SS1 dual chains, FTA, and the 5-stage hardware sign-off checklist)
- [RUA Chapter 8: Safety Alignment, Anti-Jailbreak Guardrails, and Control Barrier Functions](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) (defense-in-depth bridge from semantic alignment and LTL anti-jailbreak guardrails to CBF-QP / HOCBF continuous-control safety filtering)
- [Control Barrier Function (CBF-QP) Real-Time Safety Filter Sandbox](/docs/practices/robot-arm/cbf-safety-filter-sandbox) (12 CPU-only unit tests verifying 2D disk/box forward invariance, symmetric saddle deadlock, and drift+saturation infeasible `fail-closed` braking)
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (25 CPU-only unit tests verifying MCP JSON-RPC 2.0 contracts, braking speed limits, and `UNKNOWN_STATE` self-recovery)
- [ReKep-Style 2D Relational Keypoint Constraint Optimization Sandbox](/docs/practices/robot-arm/rekep-constraint-sandbox) (11 CPU-only unit tests verifying $\mathrm{SE}(2)$ rigid attachment, anti-tunneling obstacle avoidance, and bounded backtrack monitoring)
- [Robot arm series overview](/docs/practices/robot-arm/placeholder)
