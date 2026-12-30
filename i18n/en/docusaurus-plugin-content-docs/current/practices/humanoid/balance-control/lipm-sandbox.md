---
title: "LIPM + Capture Point Push-Recovery Balance Sandbox"
sidebar_label: "LIPM Balance Sandbox"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Pure Python 3 stdlib 2D LIPM + Capture Point push-recovery balance sandbox: exact analytical ZOH vs. RK4 reference, three-tier disturbance controller (ankle / bounded-CMP hip / multi-step capture), observation-latency Hopf instability boundary, static friction cone disk criterion, and reproducible experiments."
---

import LipmBalancePlayground from '@site/src/components/docs/practices/LipmBalancePlayground';

# LIPM + Capture Point Push-Recovery Balance Sandbox

In the previous chapter [Bipedal Dynamic Balance and Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point), we derived the constant-height Linear Inverted Pendulum Model (LIPM), the Instantaneous Capture Point (ICP / Divergent Component of Motion, DCM), and the Centroidal Moment Pivot (CMP), and compared reinforcement-learning push-recovery recipes across MicroDuck, Flamingo, and Unitree G1 in this repository. However, looking at equations alone makes it easy to miss four engineering boundaries that decide whether hardware stays upright:

1. **How tightly does an asymmetric foot sole squeeze the backward stability margin?** (For example, MicroDuck's heel sits only `20 mm` behind the ankle axis.)
2. **What are the exact closed-form critical boundaries of bounded angular-momentum CMP and step-length-limited multi-step capture, and can a closed-loop controller hug them?**
3. **Under the exact same observation latency (e.g., `80 ms`), why does a miniature biped oscillate and fall while a full-size humanoid stays stable?**
4. **As ground friction coefficient $\mu$ drops, when does the controller's lateral restoring force first pierce the static friction cone disk?**

To answer these concretely, this lab delivers a **pure Python 3 standard-library (zero third-party dependencies, no GPU / MuJoCo / NumPy required)** 2D LIPM + Capture Point push-recovery balance sandbox in [`codes/practices/humanoid/lipm-capture-point-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/humanoid/lipm-capture-point-sandbox), accompanied by 12 deterministic `unittest` checks and 5 reproducible experiments.

:::note[Verification Boundaries and Parameter Provenance]
This sandbox is a **pure-CPU 2D constant-height point-mass LIPM simulation** intended for intuition and verification of ICP/DCM decoupling, ankle/hip-CMP/multi-step capture limits, observation-latency sensitivity, and static friction cone bounds. It **cannot replace** multi-rigid-body contact dynamics (such as MuJoCo or Isaac Lab), full-size joint torque and actuator saturation constraints, hardware IMU/encoder calibration, or RL policy evaluation.

Among the preset parameters, only **`g1_scale.z_c = 0.78 m`**, **`microduck_scale.z_c = 0.115 m`** (cited from [Bipedal Dynamic Balance and Disturbance Rejection §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)), and **`microduck_scale.foot_x_min = -0.020 m`** (cited from line 858 of `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py`, noting the heel lies `20 mm` behind the ankle axis) come from in-repo documentation and source code. All remaining nominal masses, toe lengths, foot widths, angular-momentum budgets, step lengths, swing durations, and friction coefficients are **idealized example parameters (not hardware CAD measurements)**.
:::

## 1. Sandbox Scope and Module Architecture \{#architecture}

Following the flat pure-stdlib layout convention of `rua-mcp-sandbox` in this repository, the sandbox comprises 4 core modules and 1 deterministic unit-test suite:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>Scenario matrix / bisection sweep / latency / energy / friction cone CLI"]
    SIM["simulation.py<br/>PushEvent + FIFO observation latency queue + JSONL trace"]
    CTRL["controller.py<br/>Ankle -> bounded-CMP hip -> multi-step capture + closed-form bounds"]
    CORE["lipm.py<br/>Exact ZOH / RK4 / DCM / CMP / effective pivot / friction cone"]
    TEST["tests/test_lipm_sandbox.py<br/>12 zero-dependency deterministic unittest checks"]

    CLI --> SIM
    CLI --> CTRL
    CLI --> CORE
    SIM -->|"Delayed obs LipmState"| CTRL
    CTRL -->|"CoP + L_dot + CMP + foothold"| SIM
    SIM -->|"True physics step & GRF check"| CORE
    CTRL --> CORE
    TEST -.->|"Regression assertions"| CLI
    TEST -.->|"Regression assertions"| SIM
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `lipm.py` | Constant-height decoupled 2D LIPM, ZOH and RK4 integration, DCM/CMP, effective pivot with external forces, orbital energy, static friction cone disk check, and dual-scale presets | `RobotParams`, `LipmState`, `step_zoh`, `step_rk4`, `check_friction_cone`, `orbital_energy` |
| `controller.py` | Three-tier push-recovery controller (ankle / bounded angular-momentum CMP / multi-step capture with swing-duration extrapolation and `min_step_width` anti-self-collision guard) and closed-form critical bounds | `compute_control`, `compute_optimal_foot_placement`, `critical_dcm_*`, `critical_impulse_velocity` |
| `simulation.py` | Instantaneous velocity impulse and finite-duration force-pulse injection, FIFO latency queue, fall/recovery criteria, friction cone check, and optional JSONL trajectory export | `PushEvent`, `SimulationConfig`, `SimulationResult`, `run_simulation` |
| `run_sandbox.py` | One-command reproducible experiment suite (supports `--experiment {matrix,bisection,delay,energy,friction,all}`, `--json`, `--trace-out`) | `bisection_critical_impulse`, `main` |
| `tests/test_lipm_sandbox.py` | AST zero-external-dependency audit, integrator agreement, DCM conservation, energy equivalence, asymmetric bounds, CMP, multi-step anti-self-collision, latency Hopf instability, friction cone, and bisection convergence | `TestPureStdlib`, `TestLipmDynamics`, `TestControllersAndBounds` |

### 1.1 Preset Parameters and Source Audit \{#presets}

Following the right-handed coordinate convention in [the previous chapter §1.1](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point) ($+x$ forward, $+y$ left, $+z$ vertically upward, $g = 9.81\text{ m/s}^2$), the two built-in presets are:

| Parameter | `g1_scale` | `microduck_scale` | Source Nature |
| :--- | :---: | :---: | :--- |
| CoM height `z_c` (m) | `0.78` | `0.115` | Cited in-repo ([Balance Control §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)) |
| Natural frequency $\omega_0 = \sqrt{g / z_c}$ (rad/s) | `3.546` | `9.236` | Computed from `z_c` and `g = 9.81` |
| Divergence time constant $1 / \omega_0$ (s) | `0.282` | `0.108` | Computed from `z_c` and `g = 9.81` |
| Heel boundary `foot_x_min` (m) | `-0.070` | **`-0.020`** | MicroDuck from `microduck_velocity_env_cfg.py:858`; G1 is illustrative |
| Toe boundary `foot_x_max` (m) | `0.130` | `0.035` | Idealized example parameter |
| Half foot width `foot_y_half` (m) | `0.045` | `0.022` | Idealized example parameter |
| Nominal mass `mass` (kg) | `35.0` | `0.85` | Idealized example parameter |
| Angular-momentum rate limit $\dot{L}_{y,\max} / \dot{L}_{x,\max}$ (N·m) | `60.0 / 35.0` | `0.20 / 0.12` | Idealized example parameter |
| Angular-momentum budget $L_{y,\max} / L_{x,\max}$ (N·m·s) | `12.0 / 7.0` | `0.020 / 0.012` | Idealized example parameter (full-rate duration `0.20 s` / `0.10 s`) |
| Nominal / min / max step width (m) | `0.18 / 0.12 / 0.40` | `0.06 / 0.04 / 0.12` | Idealized example parameter |
| Max forward/backward step length `max_step_length` (m) | `0.45` | `0.09` | Idealized example parameter |
| Swing duration `step_duration` (s) | `0.30` | `0.16` | Idealized example parameter |
| Default static friction coefficient `friction_coeff` | `0.70` | `0.70` | Idealized example parameter |

### 1.2 Interactive Online Lab: Dynamic Balance and Push Recovery \{#interactive-playground}

The interactive lab below mirrors the dual-scale presets above as well as the analytical ZOH propagation, three-tier disturbance-rejection controller, FIFO observation-latency queue, Hopf critical delay, and static friction cone disk criterion from `lipm.py`, `controller.py`, and `simulation.py` in pure TypeScript (zero external physics dependencies) directly in the browser. You can switch across 13 typical scenario presets, tune CoM height `z_c`, push impulse magnitude and direction angle, constant force-pulse duration, `max_step_length`, observation latency, DCM gain `k_p`, static friction coefficient, and the slip-termination toggle in real time, and scrub the synchronized timeline cursor across the isotropic top-down 2D balance plane, sagittal side-view inverted pendulum, and diagnostic time-series plots.

<LipmBalancePlayground />

**Browser Proxy vs. Python Source Alignment Boundaries**:

- **Faithfully mirrored dynamics and criteria**: The right-handed coordinate convention, dual-scale presets, `step_zoh` analytical transition, DCM/CMP, effective-pivot external force injection, three-tier recovery logic (including the `min_step_width` anti-self-collision guard), FIFO latency queue, Hopf critical delay, and true-circle static friction cone disk all match `codes/practices/humanoid/lipm-capture-point-sandbox/`.
- **Two readability and boundary refinements**: First, stance-foot coordinates are saved prior to switching stance feet at touchdown to compute step width, avoiding zeroed-out observed step widths on minimal swing-tick counts (such as 1 tick). Second, the closed-form critical KPI explicitly distinguishes the **single-support reference** (`foot_y_half`) from the **double-support initial envelope** (`w_nom / 2 + foot_y_half`), and uses a support-rectangle ray approximation under oblique push angles.
- **Parameter provenance and scope limits**: Only `g1_scale.z_c = 0.78 m`, `microduck_scale.z_c = 0.115 m`, and `microduck_scale.foot_x_min = -0.020 m` come from in-repo documentation and source code; all remaining nominal masses, toe lengths, angular-momentum budgets, step lengths, swing durations, and friction coefficients are idealized example values. The browser component does not run RK4 cross-checks, batch bisection sweeps, or JSONL file exports, and does not replace multi-rigid-body contact simulation in MuJoCo / Isaac Lab or hardware experiments.

## 2. Mathematical Derivations and Closed-Form Bounds \{#math-and-bounds}

### 2.1 Exact Zero-Order-Hold (ZOH) Propagation and Effective Pivot Force Injection \{#zoh-and-pivot}

For any constant Center of Pressure $(p_x, p_y)$, centroidal angular momentum rate $(\dot{L}_x, \dot{L}_y)$, and horizontal external force $(F_{\text{ext},x}, F_{\text{ext},y})$, following the right-hand-rule sign convention from [the previous chapter §2.1](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp), the Centroidal Moment Pivot (CMP) is $p_{\text{cmp},x} = p_x + \dot{L}_y/(mg)$ and $p_{\text{cmp},y} = p_y - \dot{L}_x/(mg)$. Absorbing the horizontal external force into an **effective pivot** yields:

$$
\begin{equation}\label{eq:lipm-sb-peff}
\ddot{x} = \omega_0^2\bigl(x - p_{\text{cmp},x}\bigr) + \frac{F_{\text{ext},x}}{m}
= \omega_0^2\bigl(x - p_{\text{eff},x}\bigr), \qquad
p_{\text{eff},x} = p_{\text{cmp},x} - \frac{F_{\text{ext},x}}{m\omega_0^2}
\end{equation}
$$

When $p_{\text{eff},x}$ is held piecewise constant over a single control step $\Delta t$, equation $\eqref{eq:lipm-sb-peff}$ admits an **exact zero-order-hold (ZOH) analytical propagation** with zero truncation error:

$$
\begin{equation}\label{eq:lipm-sb-zoh}
\begin{bmatrix} x_{k+1} - p_{\text{eff},x} \\ \dot{x}_{k+1} \end{bmatrix}
=
\begin{bmatrix}
\cosh(\omega_0 \Delta t) & \frac{1}{\omega_0}\sinh(\omega_0 \Delta t) \\
\omega_0\sinh(\omega_0 \Delta t) & \cosh(\omega_0 \Delta t)
\end{bmatrix}
\begin{bmatrix} x_k - p_{\text{eff},x} \\ \dot{x}_k \end{bmatrix}
\end{equation}
$$

The coronal plane ($y$-axis) satisfies the isomorphic transition equation. `lipm.py` also provides a classical fourth-order Runge-Kutta integrator (`step_rk4`) as an independent numerical cross-check. The 2D orbital energy about a fixed pivot $\mathbf{p} = (p_x, p_y)$ is defined as:

$$
\begin{equation}\label{eq:lipm-sb-energy}
E = \frac{1}{2} m \bigl(\dot{x}^2 + \dot{y}^2\bigr)
- \frac{1}{2} m \omega_0^2 \bigl((x - p_x)^2 + (y - p_y)^2\bigr)
\end{equation}
$$

Under free evolution, $E$ is strictly conserved; moreover, when the Instantaneous Capture Point $\xi = x + \dot{x}/\omega_0$ coincides with the pivot ($\xi_x = p_x, \xi_y = p_y$), we have $\dot{x} = -\omega_0(x - p_x)$, and equation $\eqref{eq:lipm-sb-energy}$ vanishes identically.

### 2.2 Three-Tier Closed-Form Critical Bounds and Observation-Latency Hopf Instability \{#closed-form-bounds}

Starting from upright standstill ($x_0 = y_0 = \dot{x}_0 = \dot{y}_0 = 0$, support center at the origin) and disturbed by an instantaneous velocity impulse $\Delta v$, the initial Capture Point offset is $|\xi(0)| = |\Delta v| / \omega_0$. Let $d_{\text{edge}}$ denote the foot-sole edge distance in the push direction (e.g., `foot_x_max` forward, `|foot_x_min|` backward). The closed-form critical capture bounds for each tier are:

1. **Ankle strategy (no angular momentum, no stepping)**: requires $|\xi(0)| \le d_{\text{edge}}$, i.e., $|\Delta v_{\text{crit}}^{\text{ankle}}| = \omega_0 d_{\text{edge}}$.
2. **Bounded angular-momentum CMP hip strategy**: let the maximum virtual pivot extension be $\Delta p = \dot{L}_{\max}/(mg)$ and the full-rate duration be $T_L = L_{\max}/\dot{L}_{\max}$. Applying full angular-momentum rate at the sole edge over $[0, T_L]$ so that $\xi(T_L) = d_{\text{edge}}$ right as the budget is exhausted, solving $\xi(T_L) = d_{\text{edge}} + \Delta p + (\xi(0) - d_{\text{edge}} - \Delta p)e^{\omega_0 T_L}$ gives:

$$
\begin{equation}\label{eq:lipm-sb-cmp-bound}
|\xi_{\text{crit}}^{\text{CMP}}| = d_{\text{edge}} + \Delta p \bigl(1 - e^{-\omega_0 T_L}\bigr)
\end{equation}
$$

> **Modeling note**: Equation $\eqref{eq:lipm-sb-cmp-bound}$ assumes that angular acceleration returns to zero once the momentum limit $L_{\max}$ is reached (without forcing a reverse braking impulse within the same single-support window), representing the idealized upper bound of bounded-angular-momentum CMP. Once the DCM returns inside the foot sole, `controller.py` uses `40%` of the remaining CoP margin to smoothly unwind $L$ back to zero. Outside the support polygon, the controller uses **bang-bang full-rate angular-momentum saturation** (switching back to a proportional law prematurely outside the foot wastes momentum budget and causes early divergence—a discrepancy caught and fixed by bisection verification during development).

3. **$N$-step optimal foothold capture**: given swing duration $T_{\text{sw}}$ and maximum reachable single-step length $L_{\max}^{\text{step}}$, pressing the stance CoP to the leading edge during each swing to maximize deceleration yields a geometric series over $N$ steps:

$$
\begin{equation}\label{eq:lipm-sb-nstep-bound}
|\xi_{\text{crit}}^{(N)}| = d_{\text{edge}} + L_{\max}^{\text{step}} \sum_{k=1}^{N} e^{-k \omega_0 T_{\text{sw}}}
\end{equation}
$$

Taking $N \to \infty$ gives the ultimate multi-step capturability boundary:

$$
\begin{equation}\label{eq:lipm-sb-infstep-bound}
|\xi_{\text{crit}}^{(\infty)}| = d_{\text{edge}} + \frac{L_{\max}^{\text{step}}}{e^{\omega_0 T_{\text{sw}}} - 1}
\end{equation}
$$

4. **Observation-latency degradation and Hopf oscillatory instability boundary**: suppose there is a pure observation latency $\tau_d > 0$. From an "open-loop optimal reaction" viewpoint, the CoP remains stuck at the origin during $[0, \tau_d]$ after the push while the DCM grows exponentially by $e^{\omega_0 \tau_d}$, so the **optimal delayed upper bound** decays exponentially:

$$
\begin{equation}\label{eq:lipm-sb-delay-bound}
|\Delta v_{\text{crit}}^{\text{delayed}}(\tau_d)| = |\Delta v_{\text{crit}}(0)|\, e^{-\omega_0 \tau_d}
\end{equation}
$$

However, closed-loop linear proportional feedback $p = (1 + k_p)\xi(t - \tau_d)$ has characteristic equation $s - \omega_0 + \omega_0(1 + k_p)e^{-s\tau_d} = 0$. Setting $s = j\omega$ and solving the real and imaginary parts simultaneously yields the **Hopf critical latency of closed-loop linear stability**:

$$
\begin{equation}\label{eq:lipm-sb-hopf-crit}
\omega_0 \tau_{\text{crit}}(k_p) = \frac{\arccos\!\left(\frac{1}{1 + k_p}\right)}{\sqrt{(1 + k_p)^2 - 1}}
\end{equation}
$$

Substituting the default gain $k_p = 1.5$ gives the dimensionless threshold $\omega_0 \tau_{\text{crit}} \approx 0.5060$: for `g1_scale` ($\omega_0 \approx 3.546$), this corresponds to **`142.7 ms`**, whereas for `microduck_scale` ($\omega_0 \approx 9.236$), it is only **`54.8 ms`**. Consequently, at `80 ms` latency, even a tiny disturbance far below equation $\eqref{eq:lipm-sb-delay-bound}$ causes over-limit divergence (oscillatory fall) on the miniature biped under high-gain proportional feedback!

### 2.3 Static Friction Cone Disk Criterion \{#friction-cone}

Under the constant-height assumption, the vertical ground reaction force is $F_z = mg$, and the horizontal ground reaction forces are $F_x = \frac{mg}{z_c}(x - p_{\text{cmp},x})$ and $F_y = \frac{mg}{z_c}(y - p_{\text{cmp},y})$. The Coulomb static friction cone constraint $\sqrt{F_x^2 + F_y^2} \le \mu F_z$ reduces to a pure geometric disk:

$$
\begin{equation}\label{eq:lipm-sb-friction-disk}
\sqrt{\bigl(x - p_{\text{cmp},x}\bigr)^2 + \bigl(y - p_{\text{cmp},y}\bigr)^2} \le \mu z_c
\end{equation}
$$

At every tick, the sandbox computes the utilization ratio $\eta = F_t / (\mu F_z)$, recording `friction_violated` and the number of violation ticks by default (diagnostic mode), or optionally terminating immediately on the first slip when `slip_causes_fall=True`.

## 3. Control Flow and Bipedal Anti-Self-Collision Logic \{#control-flow}

```mermaid
flowchart TD
    PUSH["Disturbance injection: instantaneous velocity impulse or finite-duration force pulse"] --> FIFO["FIFO observation latency queue (length round(delay_s / dt))"]
    FIFO --> SW{"In swing phase (in_swing)?"}
    SW -->|"Yes"| HOLD["Hold optimal swing-phase stance CoP; count down to touchdown & switch stance foot"]
    SW -->|"No"| IN{"Is observed DCM inside current support rectangle S?"}
    IN -->|"Yes"| ANK["1. Ankle strategy: p_des = xi + k_p*(xi - ref) clamped to S"]
    IN -->|"No"| ESC{"Stepping allowed and steps < max_steps?"}
    ESC -->|"No"| CMP["2. If CMP enabled: bang-bang full L_dot outside foot; zero once L_max is exhausted"]
    ESC -->|"Yes"| STEP["3. Stepping capture: extrapolate xi_td after T_sw, plan optimal foothold"]
    STEP --> GUARD["Reachable step-length clamp + min_step_width anti-self-collision guard"]
    ANK --> UNW["If CMP enabled and DCM inside foot, smoothly unwind L using 40% CoP margin"]
    UNW --> INT["Exact ZOH / RK4 physics step + friction cone disk check"]
    CMP --> INT
    HOLD --> INT
    GUARD --> INT
```

- **Transition from 2D double support to lateral/forward stepping**: `stepping` mode starts by default from double-support stance (left foot at $(0, +w_{\text{nom}}/2)$, right foot at $(0, -w_{\text{nom}}/2)$). Under a pure forward push, one foot is chosen as the stance foot and an internal lateral CoP offset during the swing phase steers $\xi_y(T_{\text{sw}})$ cleanly to the opposite nominal step width, avoiding "stepping forward while tipping sideways." Conversely, when double support receives a moderate lateral push (e.g., `dv_y = 0.45 m/s`), the biped absorbs it with the ankle strategy without lifting a foot; if a lateral push occurs from **single-support** stance (`g1_single_lat_step`, `dv_y = 0.55 m/s`), it steps outward in `1` step with step width `0.364 m >= 0.12 m` (in contrast, lifting the loaded outer foot once double support has already crossed the lateral edge would amplify tipping via the far stance foot—a real bipedal physical constraint verified while debugging the scenario suite).

## 4. Experimental Verification Results (Pure CPU · Python 3.14.5) \{#experiments}

All commands below were executed directly in `codes/practices/humanoid/lipm-capture-point-sandbox/` with zero external dependencies and completed in under `1 s`.

### 4.1 Deterministic Unit Tests \{#unit-tests}

```text
test_ankle_asymmetric_forward_backward_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_ankle_asymmetric_forward_backward_boundaries) ... ok
test_bisection_converges_to_closed_form_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_bisection_converges_to_closed_form_boundaries) ... ok
test_cmp_bounded_budget_recovery_and_failure (tests.test_lipm_sandbox.TestControllersAndBounds.test_cmp_bounded_budget_recovery_and_failure) ... ok
test_delay_sensitivity_microduck_vs_g1 (tests.test_lipm_sandbox.TestControllersAndBounds.test_delay_sensitivity_microduck_vs_g1) ... ok
test_determinism_and_jsonl_trace_export (tests.test_lipm_sandbox.TestControllersAndBounds.test_determinism_and_jsonl_trace_export) ... ok
test_friction_cone_violation_detection (tests.test_lipm_sandbox.TestControllersAndBounds.test_friction_cone_violation_detection) ... ok
test_multistep_capture_and_min_step_width_guard (tests.test_lipm_sandbox.TestControllersAndBounds.test_multistep_capture_and_min_step_width_guard) ... ok
test_cmp_sign_convention_right_hand_rule (tests.test_lipm_sandbox.TestLipmDynamics.test_cmp_sign_convention_right_hand_rule) ... ok
test_dcm_stationary_capture_conservation (tests.test_lipm_sandbox.TestLipmDynamics.test_dcm_stationary_capture_conservation) ... ok
test_orbital_energy_and_impulse_pulse_equivalence (tests.test_lipm_sandbox.TestLipmDynamics.test_orbital_energy_and_impulse_pulse_equivalence) ... ok
test_zoh_matches_rk4_reference (tests.test_lipm_sandbox.TestLipmDynamics.test_zoh_matches_rk4_reference) ... ok
test_zero_third_party_dependencies (tests.test_lipm_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.735s

OK
```

### 4.2 Scenario Matrix Measured Output \{#exp-matrix}

Captured directly from `python3 run_sandbox.py --experiment all`:

```text
=== Scenario Matrix ===
case                | robot           | mode     | recovered | fallen | reason        | steps | strategies     | max_dcm_m | max_fric_util | fric_viol | min_step_w_m
--------------------+-----------------+----------+-----------+--------+---------------+-------+----------------+-----------+---------------+-----------+-------------
g1_ankle_fwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 0.238         | False     | None        
g1_ankle_fwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.4256    | 1.184         | True      | None        
g1_ankle_bwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.062     | 0.128         | False     | None        
g1_ankle_bwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.472     | 1.283         | True      | None        
g1_cmp_fwd_ok       | g1_scale        | hip_cmp  | True      | False  | ok            | 0     | ankle,hip_cmp  | 0.1974    | 0.558         | False     | None        
g1_cmp_fwd_fail     | g1_scale        | hip_cmp  | False     | True   | tilt_exceeded | 0     | ankle,hip_cmp  | 1.432     | 1.19          | True      | None        
g1_step1_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.5519    | 0.594         | False     | 0.18        
g1_step2_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.7058    | 0.514         | False     | 0.12        
g1_step3_fwd_fail   | g1_scale        | stepping | False     | True   | tilt_exceeded | 3     | ankle,stepping | 1.7922    | 1.184         | True      | 0.12        
g1_double_lat_ankle | g1_scale        | stepping | True      | False  | ok            | 0     | ankle          | 0.1269    | 0.247         | False     | None        
g1_single_lat_step  | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.3584    | 0.355         | False     | 0.364       
g1_force_pulse_ok   | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.5743    | 0.518         | False     | 0.12        
g1_low_mu_violation | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 1.111         | True      | None        
microduck_bwd_ok    | microduck_scale | ankle    | True      | False  | ok            | 0     | ankle          | 0.0173    | 0.248         | False     | None        
microduck_bwd_fail  | microduck_scale | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 0.2048    | 1.142         | True      | None        
microduck_step_ok   | microduck_scale | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.1093    | 0.631         | False     | 0.06        
microduck_step_fail | microduck_scale | stepping | False     | True   | tilt_exceeded | 2     | ankle,stepping | 0.2349    | 1.057         | True      | 0.06        
```

A noteworthy physical phenomenon: `g1_force_pulse_ok` injects a constant force pulse over `50 ms` whose total momentum equals a `0.90 m/s` impulse; even though an instantaneous `0.95 m/s` impulse (`g1_step1_fwd_ok`) needs only `1` step to capture, this finite-duration pulse requires `2` steps (`min_step_w_m = 0.12`), because the full impulse has not finished arriving when step 1 is triggered and the continuing external force pushes the Capture Point further forward by touchdown.

### 4.3 Bisection Critical Boundaries vs. Closed-Form Analytical Solutions \{#exp-bisection}

```text
=== Bisection vs Closed-Form Critical Impulse ===
robot           | mode     | direction | n_steps | theory_dv_mps | sim_dv_mps | abs_err_mps | rel_err_pct
----------------+----------+-----------+---------+---------------+------------+-------------+------------
g1_scale        | ankle    | +x        | 0       | 0.46103       | 0.46103    | 0.0         | 0.0        
g1_scale        | ankle    | -x        | 0       | 0.24825       | 0.24825    | 0.0         | 0.0        
g1_scale        | hip_cmp  | +x        | 0       | 0.77585       | 0.77585    | 0.0         | 0.0        
g1_scale        | hip_cmp  | -x        | 0       | 0.56307       | 0.56307    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 1       | 1.01177       | 1.01177    | 0.0         | 0.0        
g1_scale        | stepping | -x        | 1       | 0.79899       | 0.79899    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 2       | 1.20183       | 1.20183    | 0.0         | 0.0        
microduck_scale | ankle    | +x        | 0       | 0.32326       | 0.32326    | 0.0         | 0.0        
microduck_scale | ankle    | -x        | 0       | 0.18472       | 0.18472    | 0.0         | 0.0        
microduck_scale | hip_cmp  | +x        | 0       | 0.45682       | 0.45682    | 0.0         | 0.0        
microduck_scale | stepping | +x        | 1       | 0.51291       | 0.51291    | 0.0         | 0.0        
microduck_scale | stepping | -x        | 1       | 0.37437       | 0.37437    | 0.0         | 0.0        
```

All 12 30-iteration bisection sweeps match the closed-form formulas $\eqref{eq:lipm-sb-cmp-bound}$–$\eqref{eq:lipm-sb-nstep-bound}$ to 5 decimal places (`abs_err_mps = 0.0`), clearly illustrating the forward/backward asymmetry caused by uneven soles (e.g., `g1_scale` forward ankle limit `0.46103 m/s` vs. backward `0.24825 m/s`; `microduck_scale` backward ankle limit drops to `0.18472 m/s` under its `20 mm` heel).

### 4.4 Observation-Latency Sensitivity and the Hopf Cliff \{#exp-delay}

```text
=== Observation Delay Sensitivity (Ankle +x) ===
robot           | omega_0 | hopf_crit_s | delay_s | theory_dv_mps | sim_dv_mps | ret_theory_pct | ret_sim_pct
----------------+---------+-------------+---------+---------------+------------+----------------+------------
g1_scale        | 3.546   | 0.1427      | 0.0     | 0.46103       | 0.46103    | 100.0          | 100.0      
g1_scale        | 3.546   | 0.1427      | 0.04    | 0.40006       | 0.40006    | 86.77          | 86.77      
g1_scale        | 3.546   | 0.1427      | 0.08    | 0.34715       | 0.34715    | 75.3           | 75.3       
g1_scale        | 3.546   | 0.1427      | 0.1     | 0.32338       | 0.32338    | 70.14          | 70.14      
microduck_scale | 9.236   | 0.0548      | 0.0     | 0.32326       | 0.32326    | 100.0          | 100.0      
microduck_scale | 9.236   | 0.0548      | 0.04    | 0.22341       | 0.22341    | 69.11          | 69.11      
microduck_scale | 9.236   | 0.0548      | 0.08    | 0.1544        | 0.0        | 47.76          | 0.0        
microduck_scale | 9.236   | 0.0548      | 0.1     | 0.12836       | 0.0        | 39.71          | 0.0        
```

:::warning[Why does `microduck_scale` plunge to `0.0%` at `80 ms` latency?]
By equation $\eqref{eq:lipm-sb-hopf-crit}$, at the default gain `k_p = 1.5`, the closed-loop Hopf critical latency of `microduck_scale` is only `0.0548 s`. Thus at `0.04 s`, simulation matches the theoretical limit `0.22341 m/s` (`69.11%`) exactly, whereas by `0.08 s` even a tiny `0.001 m/s` perturbation triggers oscillatory divergence (reducing the gain to `k_p = 0.5` restores recovery at `0.05 m/s`, as verified in `test_delay_sensitivity_microduck_vs_g1`). At the same `80 ms` latency, `g1_scale` has a Hopf limit of `0.1427 s` and still retains `75.3%` of its margin.
:::

### 4.5 ZOH / RK4 Agreement, Orbital Energy, and Friction Cone Sweep \{#exp-energy-friction}

```text
=== ZOH / RK4 / Energy / Pulse Equivalence ===
dt_s: 0.005
horizon_s: 0.5
zoh_vs_rk4_pos_err_m: 6.453434261435982e-11
zoh_vs_rk4_vel_err_mps: 1.6083202285907186e-10
orbital_energy_drift_j: 2.0261570199409107e-15
orbital_energy_at_capture_j: 4.440892098500626e-16
impulse_dcm_m: 0.11279056936741785
pulse_5ms_dcm_m: 0.11379650632218379
pulse_vs_impulse_dcm_err_m: 0.001005936954765932

=== Friction Cone Sweep (G1 Ankle +x, dv_x=0.40 m/s) ===
mu   | recovered | max_friction_util | friction_violated | violation_ticks
-----+-----------+-------------------+-------------------+----------------
0.8  | True      | 0.2083            | False             | 0              
0.5  | True      | 0.3333            | False             | 0              
0.3  | True      | 0.5556            | False             | 0              
0.2  | True      | 0.8333            | False             | 0              
0.15 | True      | 1.1111            | True              | 7              
0.1  | True      | 1.6667            | True              | 39             
```

After `0.5 s` (100 ticks), ZOH and RK4 differ in position by only `6.45e-11 m`, orbital energy drift remains at double-precision floating-point rounding (`2.03e-15 J`), and dropping $\mu$ from `0.20` to `0.15` immediately detects `7` friction-cone violation ticks (utilization `1.1111 > 1.0`) in diagnostic mode.

## 5. One-Command Reproduction and JSONL Trajectory Export \{#reproduce}

```bash
cd codes/practices/humanoid/lipm-capture-point-sandbox

# 1. Run all 12 deterministic unit tests
python3 -m unittest discover -s tests -v

# 2. Run all 5 experiments
python3 run_sandbox.py --experiment all

# 3. Output bisection sweep results as JSON
python3 run_sandbox.py --experiment bisection --json

# 4. Export per-tick JSONL trajectory for G1 two-step forward capture recovery
python3 run_sandbox.py --experiment matrix --trace-out outputs/g1_step2.jsonl \
  --robot g1_scale --mode stepping --dv-x 1.15
```

Each exported JSONL line records `tick`, `t`, `x`/`y`, `dx`/`dy`, `xi_x`/`xi_y`, `cop_x`/`cop_y`, `cmp_x`/`cmp_y`, `L_x`/`L_y`, `L_dot_x`/`L_dot_y`, `grf_x`/`grf_y`/`grf_z`, `f_t`, `friction_util`, `friction_violated`, `stance_x`/`stance_y`, `in_swing`, `steps_taken`, `strategy`, and `step_triggered`, making it straightforward to plot and inspect trajectories in Python/Matplotlib.

## 6. Related Reading and Next Steps \{#references}

- [Bipedal Dynamic Balance and Disturbance Rejection (Theory, RL Recipes & Stress-Test Protocols)](/docs/practices/humanoid/balance-control/placeholder)
- [Online Simulation Lab (Real-Time Browser MuJoCo Push Experiments)](/simulation): switch between Unitree G1, H1, H1-2, and MicroDuck to directly contrast multi-rigid-body contact dynamics with the boundaries of this pure-CPU LIPM sandbox
- [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder)
- [Controllers: PID → LQR → MPC](/docs/foundations/controllers/intro)
- Related humanoid and wheeled-biped tracks in this repo: [Unitree G1 Humanoid Locomotion](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) · [Flamingo Wheeled-Biped Isaac Lab Course](/docs/practices/humanoid/flamingo-isaaclab/intro) (Ch. 0–2 translated in EN & IT; Ch. 3–6 in Chinese) · [MicroDuck RL Biped Series](/docs/practices/humanoid/microduck-rl/) (currently in Chinese)
