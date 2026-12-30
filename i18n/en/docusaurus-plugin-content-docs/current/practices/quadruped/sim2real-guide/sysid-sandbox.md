---
title: "Single-Joint Actuator System Identification (SysID) & Residual Calibration Sandbox"
sidebar_label: "SysID Actuator Sandbox"
sidebar_position: 5
displayed_sidebar: practicesQuadrupedSidebar
description: "Pure Python 3 stdlib single-joint quasi-direct-drive (QDD) / DC actuator system identification (SysID) teaching sandbox: rotational inertia, viscous damping, Coulomb friction, and discrete pure delay modeling; ZOH midpoint alignment, column-normalized ridge least squares, and 3x3 Jacobi condition number diagnostics; real outputs from four standard experiments and honest boundaries against whole-body identification."
---

# Single-Joint Actuator System Identification (SysID) & Residual Calibration Sandbox

In the [Quadruped Sim2Real Engineering Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder#gap-sources) and [Sim2Sim Validation Practical Guide §2.5](/docs/practices/quadruped/sim2sim/placeholder#actuator-latency), we repeatedly highlight **actuator dynamics mismatches** (reflected rotor inertia, damping, Coulomb friction, and torque saturation) and **bus/control pure latency** as primary drivers of the Sim2Real Gap. Yet before mounting a robot on a dynamometer bench or running whole-body identification, engineers routinely overlook three basic pitfalls capable of ruining an entire identification pipeline:

1. **Ignoring the discrete zero-order-hold (ZOH) half-tick offset**: Regressing the central-difference angular acceleration `ddq[k]` directly against unaligned `tau_cmd[k - d]` systematically places the estimated delay between `d` and `d + 1`, biasing both inertia and damping.
2. **Conflating unclamped commands with physically effective torque**: As soon as a data-collection window mixes in torque-saturated samples, least squares explains constrained acceleration with inflated command torques, severely distorting inertia and damping estimates.
3. **Trusting low training residuals while ignoring the regressor condition number**: On slow constant-velocity or ramp trajectories with poor excitation, training residuals can look deceptively tiny while identified parameters drift 60%–95% from ground truth and even worsen closed-loop velocity tracking.

To make these mechanics transparent and reproducible, [`codes/practices/quadruped/sysid-actuator-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/sysid-actuator-sandbox) delivers a **pure Python 3 standard-library** single-joint actuator system identification (SysID) teaching sandbox (zero third-party dependencies—no GPU, MuJoCo, or NumPy required), complete with 10 deterministic `unittest` cases and 4 standard diagnostic experiments.

:::note[Validation Boundaries & Parameter Provenance]
This sandbox is a **pure-CPU 1-DoF output-shaft actuator teaching surrogate**. All default inertia, damping, Coulomb friction, noise standard deviation, and torque-limit parameters in this page are **idealized synthetic example values** (not physical dynamometer bench measurements). All identified parameters, residual energies, closed-loop RMSEs, and unit-test timings reported below come from actual runs in this repository on `Python 3.14.5`. This sandbox **cannot replace** multi-rigid-body dynamics identification, compliant transmission / backlash modeling, GPU reinforcement learning training, or dynamometer bench calibration and hardware safety acceptance on a physical robot.
:::

## 1. Sandbox Positioning & Module Architecture \{#why-sysid}

The end-to-end identification and held-out closed-loop verification pipeline is structured as follows:

```mermaid
flowchart LR
    REF["Excitation Trajectory Generator<br/>Multi-sine rich / slow ramp poor"] --> SIM["1-DoF Surrogate Simulator<br/>FIFO delay + saturation + RK4(ZOH) + noise"]
    SIM --> DIFF["Central-Difference Acceleration<br/>Strictly excludes boundary ticks 0 and N-1"]
    DIFF --> ALIGN["ZOH Midpoint Alignment & Common Window<br/>[d_max+1, N-2] + optional saturation mask"]
    ALIGN --> NORM["Column Normalization + 3x3 Jacobi<br/>Scale-invariant condition number kappa"]
    NORM --> RIDGE["Partial-Pivoting Gaussian Elimination<br/>Ridge least squares for (J, b, tau_c)"]
    RIDGE --> SWEEP["Delay Grid Sweep d in [0, d_max]<br/>Preserves raw physical validity checks"]
    SWEEP --> EVAL["Independent Held-Out Validation<br/>One-step residual energy + closed-loop PD+FF RMSE"]
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `actuator_model.py` | 1-DoF output-shaft surrogate model, FIFO discrete input delay queue (length `d_ticks + 1`), torque saturation, substepped RK4 (ZOH), deterministic `random.Random` measurement noise, strict input validation, and excitation / held-out trajectory generators | `ActuatorParams`, `DiscreteDelayQueue`, `rk4_step_zoh`, `simulate_actuator` |
| `sysid.py` | Central-difference angular acceleration, ZOH midpoint torque alignment, paired saturation mask filtering, column-normalized regressors, pure-stdlib `3×3` symmetric Jacobi eigendecomposition, partial-pivoting Gaussian elimination ridge solver, common-window delay sweep, and 4 standard experiments | `jacobi_eigenvalues_3x3`, `solve_linear_3x3`, `fit_ridge_for_delay`, `sweep_delay_and_identify`, `run_experiment` |
| `run_sandbox.py` | CLI entrypoint supporting `--experiment {nominal_id,delay_mismatch,friction_saturation,excitation_poor,all}`, `--json`, and `--trace-out`; human-readable headers dynamically formatted from runtime parameters | `main`, `result_to_dict`, `format_human_report` |
| `tests/test_sysid_sandbox.py` | 10 deterministic `unittest` tests: AST zero-third-party-dependency & forbidden-dynamic-execution audit, analytical `3×3` Jacobi spectrum and ridge checks, FIFO/saturation ordering, invalid-input rejection, 4-experiment diagnostics, and bit-level CLI determinism | `TestPureStdlibAndSecurity`, `TestNumericalPrimitives`, `TestSysIdExperiments`, `TestDeterminismAndCLI` |

## 2. Single-Joint Actuator Surrogate Model & Mathematical Derivation \{#model-and-math}

### 2.1 Output-Shaft Dynamics, Saturation & FIFO Discrete Delay \{#dynamics-and-delay}

Combining motor reflected rotor inertia $N^2 J_m$ and link inertia into an equivalent output-shaft rotational inertia $J$ (see [Actuators, teleoperation & bus selection §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability) for reflected inertia mechanics), and replacing the discontinuous $\operatorname{sign}(\dot{q})$ near zero velocity with a smooth hyperbolic tangent, yields the continuous 1-DoF output-shaft actuator dynamics in Eq. $\eqref{eq:sysid-dynamics}$:

$$
\begin{equation}\label{eq:sysid-dynamics}
J\,\ddot{q} + b\,\dot{q} + \tau_c \tanh\!\left(\frac{\dot{q}}{v_0}\right) = \tau_{\mathrm{eff}}
\end{equation}
$$

The torque command $\tau_{\mathrm{cmd}}[k]$ computed by the controller at tick $k$ first passes through a first-in-first-out (FIFO) queue of capacity $d_{\mathrm{ticks}} + 1$ to model discrete communication/driver latency, and is then clamped by the actuator's hardware current/torque limit as shown in Eq. $\eqref{eq:sysid-fifo-sat}$:

$$
\begin{equation}\label{eq:sysid-fifo-sat}
\tau_{\mathrm{eff}}[k] = \operatorname{clip}\!\bigl(\tau_{\mathrm{cmd}}[k - d_{\mathrm{ticks}}],\; -\tau_{\max},\; \tau_{\max}\bigr),
\qquad d_{\mathrm{ticks}} \in \mathbb{Z}_{\ge 0}
\end{equation}
$$

All symbols are defined as follows:

- $q, \dot{q}, \ddot{q}$: output-shaft joint angle (`rad`), angular velocity (`rad/s`), and angular acceleration (`rad/s²`);
- $J > 0$: total equivalent rotational inertia referred to the output shaft (`kg·m²`);
- $b \ge 0$: viscous damping coefficient (`N·m·s/rad`);
- $\tau_c \ge 0$, $v_0 > 0$: Coulomb friction torque amplitude (`N·m`) and smooth velocity regularization scale (`rad/s`);
- $\tau_{\mathrm{cmd}}[k]$, $\tau_{\mathrm{eff}}[k]$, $\tau_{\max} > 0$: raw commanded torque, physically effective output torque, and saturation ceiling (`N·m`);
- $d_{\mathrm{ticks}}$: discrete pure control delay in ticks (at control step $\Delta t = 0.005\text{ s}$, `d = 1, 2, 3` correspond to `5, 10, 15 ms`).

Integration holds $\tau_{\mathrm{eff}}[k]$ constant via zero-order hold (ZOH) over each control interval $[t_k, t_{k+1}]$ and advances `substeps = 8` fourth-order Runge–Kutta (RK4) substeps. `ActuatorParams`, `DiscreteDelayQueue`, `rk4_step_zoh`, and `simulate_actuator` all strictly reject `bool`, `NaN`, `Inf`, non-positive $J$, negative damping/friction, and negative delays.

### 2.2 Central Difference & ZOH Midpoint Alignment \{#central-diff-zoh}

Given a sampled angular-velocity sequence $\{\dot{q}[k]\}_{k=0}^{N-1}$, the central-difference angular acceleration on interior ticks is given by Eq. $\eqref{eq:sysid-central-diff}$ (strictly excluding boundary ticks $k = 0$ and $k = N - 1$):

$$
\begin{equation}\label{eq:sysid-central-diff}
\hat{\ddot{q}}[k] = \frac{\dot{q}[k+1] - \dot{q}[k-1]}{2\,\Delta t},
\qquad k \in [1,\, N - 2]
\end{equation}
$$

**A key numerical pitfall reproduced during sandbox development**: In ZOH simulation or digital motor drives, $\tau_{\mathrm{eff}}[k]$ stays constant across $[t_k, t_{k+1}]$, placing its effective action midpoint at $t_k + 0.5\Delta t$, whereas the midpoint of $\tau_{\mathrm{eff}}[k-1]$ lies at $t_k - 0.5\Delta t$. Directly regressing the central difference $\hat{\ddot{q}}[k]$ at $t_k$ against a single-tick command $\tau_{\mathrm{cmd}}[k-d]$ leaves both candidate $d = d_{\mathrm{true}}$ and candidate $d = d_{\mathrm{true}} + 1$ misaligned by $0.5\Delta t$! In early prototype runs of this sandbox, that half-tick offset caused all three richly excited experiments to misidentify the delay as $d_{\mathrm{true}} + 1$ (for instance, in `nominal_id` with ground truth `d = 2`, `d = 2` scored residual `RMSE = 0.03532` while `d = 3` scored `0.03290`, and their averaged `J / b / tau_c` bracketed the true values).

Integrating the continuous dynamics over $[t_{k-1}, t_k]$ and $[t_k, t_{k+1}]$, summing both intervals, and dividing by $2\Delta t$ yields the second-order-centered $O(\Delta t^2)$ ZOH midpoint alignment equation $\eqref{eq:sysid-zoh-mid}$:

$$
\begin{equation}\label{eq:sysid-zoh-mid}
J\,\hat{\ddot{q}}[k] + b\,\dot{q}[k] + \tau_c\tanh\!\left(\frac{\dot{q}[k]}{v_0}\right)
\approx \bar{\tau}_{\mathrm{cmd}}[k; d]
\equiv \frac{\tau_{\mathrm{cmd}}[k - d] + \tau_{\mathrm{cmd}}[k - d - 1]}{2}
\end{equation}
$$

Slicing every candidate delay $d \in [0, d_{\max}]$ over the **exact same aligned index window** $k \in [d_{\max} + 1,\, N - 2]$ (closed interval) guarantees $k - d - 1 \ge 0$ without out-of-bounds access and ensures all candidates are scored on the exact same sample set. When `exclude_saturated=True` is enabled, if either member of the paired command $(\tau_{\mathrm{cmd}}[k - d],\, \tau_{\mathrm{cmd}}[k - d - 1])$ hits $\tau_{\max} - \epsilon_{\mathrm{sat}}$, the entire tick is excluded so half-interval saturation cannot corrupt the midpoint average.

### 2.3 Column-Normalized Ridge Regression, Jacobi Condition Number & Delay Grid Sweep \{#ridge-jacobi-sweep}

Construct the raw regressor matrix $\Phi \in \mathbb{R}^{M \times 3}$ whose $m$-th row is $\phi_m = [\hat{\ddot{q}}[k_m],\, \dot{q}[k_m],\, \tanh(\dot{q}[k_m]/v_0)]$. Because the three columns span wildly different physical scales (in this sandbox, angular acceleration reaches tens of `rad/s²` while $\tanh(\cdot)$ is bounded in `[-1, 1]`), computing the condition number directly on $\Phi^\top \Phi$ misdiagnoses collinearity due to **unit-scale disparity**.

Therefore, `sysid.py` first normalizes each column by its $L_2$ norm $s_j = \lVert \Phi_{:,j} \rVert_2$ ($j \in \{0, 1, 2\}$) to form $\tilde{\Phi}_{:,j} = \Phi_{:,j} / s_j$, yielding a symmetric positive-semidefinite Gram matrix $G = \tilde{\Phi}^\top \tilde{\Phi}$ with unit diagonal, and then solves the dimensionless ridge least-squares normal equations $\eqref{eq:sysid-ridge}$:

$$
\begin{equation}\label{eq:sysid-ridge}
\bigl(\tilde{\Phi}^\top \tilde{\Phi} + \lambda I_3\bigr)\,\tilde{\boldsymbol{\theta}} = \tilde{\Phi}^\top \mathbf{y},
\qquad \hat{\theta}_j = \frac{\tilde{\theta}_j}{s_j},
\qquad \hat{\boldsymbol{\theta}} = [\hat{J},\, \hat{b},\, \hat{\tau}_c]^\top
\end{equation}
$$

The linear system is solved via partial-pivoting Gaussian elimination (`solve_linear_3x3`), while pure-stdlib `3×3` symmetric Jacobi eigendecomposition (`jacobi_eigenvalues_3x3`) extracts the eigenvalues $0 \le \lambda_{\min} \le \lambda_{\mathrm{mid}} \le \lambda_{\max}$ of $G$ to define the **scale-invariant column-normalized regressor condition number** $\kappa(\tilde{\Phi})$ in Eq. $\eqref{eq:sysid-kappa}$:

$$
\begin{equation}\label{eq:sysid-kappa}
\kappa(\tilde{\Phi}) = \sqrt{\frac{\lambda_{\max}(G)}{\lambda_{\min}(G)}}
\end{equation}
$$

The outer loop sweeps $d \in [0, d_{\max}]$ and selects the candidate with minimum mean-squared residual (MSE), **without silent clamping**: if the raw ridge solution violates $J > 0$, $b \ge 0$, or $\tau_c \ge 0$, the raw numbers are reported faithfully with `raw_physically_valid = False`; if $\kappa(\tilde{\Phi})$ exceeds `kappa_warn_threshold = 30.0`, a `HIGH_CONDITION_NUMBER` poor-excitation / collinearity warning is raised and `calibrated = False` is enforced.

## 3. Quick Start, CLI & Unit Tests \{#cli-and-tests}

Run from `codes/practices/quadruped/sysid-actuator-sandbox/` (no virtual environment activation or third-party packages required):

```bash
# 1. Run all 10 deterministic unit tests
python3 -m unittest discover -s tests -v

# 2. Run all 4 standard experiments (headers dynamically formatted from runtime params)
python3 run_sandbox.py --experiment all

# 3. Print a strictly finite JSON report (allow_nan=False)
python3 run_sandbox.py --experiment nominal_id --json

# 4. Export deterministic per-tick held-out JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/sysid_trace.jsonl
```

Each line in the JSONL file corresponds to one tick inside the held-out evaluation window `[d_max+1, N_eval-2]` and records finite numeric/boolean fields: `experiment`, `tick`, `t`, `q_ref`, `dq_ref`, `q`, `dq`, `tau_cmd`, `tau_eff`, `tau_eff_mid`, `tau_pred_before`, `tau_pred_after`, `residual` (defined as `tau_eff_mid - tau_pred_after`), and `saturated` (indicating whether the paired interval `[k-1, k]` hit torque saturation).

**Observed unit-test run** (`Python 3.14.5`, `python3 -m unittest discover -s tests -v`):

- Outcome: **`Ran 10 tests in 0.918s` / `OK`**;
- Verified coverage: AST static zero-third-party-dependency audit (allowing only `sys.stdlib_module_names` and local modules) forbidding `importlib`, `eval`, `exec`, `compile`, and `__import__`; analytical `3×3` Jacobi spectrum and orthogonality check; closed-form verification of partial-pivoting Gaussian elimination and column-normalized ridge least squares; FIFO delay boundary and saturation ordering; invalid-input rejection (`bool`/`NaN`/`Inf`/non-positive $J$/negative delay/all-saturated); accuracy and diagnostic assertions across all 4 experiments; and **byte-for-byte determinism** of JSON and JSONL outputs across repeated runs (isolated with `TemporaryDirectory`).

## 4. Real Results & Engineering Diagnostics Across Four Standard Experiments \{#experiments}

### 4.1 Experiment Preset Parameters (Idealized Synthetic Values) \{#experiment-params}

All four experiments share $\Delta t = 0.005\text{ s}$ (`200 Hz`), `substeps = 8`, `N_id = 1000` (`5.0 s`), `N_eval = 800` (`4.0 s`, held-out multi-sine trajectory with independent frequencies and phases), `d_max = 6`, $\lambda = 10^{-6}$, $v_0 = 0.08\text{ rad/s}$, `kappa_warn = 30.0`, measurement noise $\sigma_q = 0.0005\text{ rad}$, $\sigma_{\dot{q}} = 0.004\text{ rad/s}$, $\sigma_\tau = 0.015\text{ N·m}$, and coarse initial CAD guess `(J0=0.018, b0=0.06, tau_c0=0.10, d0=0)`:

| Experiment | Excitation Type | True `J` (`kg·m²`) | True `b` (`N·m·s/rad`) | True `tau_c` (`N·m`) | True `d_ticks` (`ms`) | `tau_max` (`N·m`) | Design Purpose |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal_id` | 4-frequency multi-sine (`scale=1.0`) | `0.032` | `0.18` | `0.35` | `2` (`10.0`) | `8.0` | Verify accurate parameter and delay recovery under rich excitation without saturation |
| `delay_mismatch` | 4-frequency multi-sine (`scale=1.0`) | `0.032` | `0.18` | `0.35` | `3` (`15.0`) | `8.0` | Contrast naive fixed `d=0` fitting against common-window delay sweeping |
| `friction_saturation` | 4-frequency multi-sine (`scale=1.35`) | `0.032` | `0.22` | `0.72` | `1` (`5.0`) | `2.2` | Contrast unmasked saturated samples against torque-saturation mask filtering |
| `excitation_poor` | Slow near-constant ramp (`0.80 rad/s` + `0.002 rad` ripple) | `0.032` | `0.18` | `0.35` | `1` (`5.0`) | `8.0` | Demonstrate high-kappa collinearity, misleadingly low training residual, and calibration refusal |

### 4.2 Summary Table of Measured Results Across Four Experiments \{#experiment-summary}

Every value below is transcribed directly from the actual terminal output of `python3 run_sandbox.py --experiment all`:

| Experiment | Identified `(J_hat, b_hat, tc_hat, d_hat)` | Relative Error `(J / b / tau_c)` | `kappa` | `valid_raw` / `calibrated` | Held-Out Residual Energy (Before → After) | Held-Out Closed-Loop `q RMSE` (Before → After) | Held-Out Closed-Loop `dq RMSE` (Before → After) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`nominal_id`** | `(0.03203, 0.18210, 0.34521, 2)` | `0.08% / 1.17% / 1.37%` | `3.174` | `True / True` | `212.7033 → 0.3451` (`-99.84%`) | `0.04323 → 0.00255 rad` (`-94.11%`) | `0.49991 → 0.04361 rad/s` |
| **`delay_mismatch`** | `(0.03198, 0.18208, 0.34514, 3)` | `0.05% / 1.16% / 1.39%` | `3.140` | `True / True` | `229.0927 → 0.3674` (`-99.84%`) | `0.04395 → 0.00285 rad` (`-93.53%`) | `0.53281 → 0.04911 rad/s` |
| **`friction_saturation`** | `(0.03210, 0.22510, 0.70854, 1)` | `0.32% / 2.32% / 1.59%` | `3.389` | `True / True` | `461.7735 → 0.5007` (`-99.89%`) | `0.07036 → 0.00205 rad` (`-97.08%`) | `0.64577 → 0.03505 rad/s` |
| **`excitation_poor`** | `(0.01095, 0.00565, 0.49051, 0)` | `65.78% / 96.86% / 40.14%` | **`35.878`** | `True /` **`False`** | `203.5508 → 188.7735` (`-7.26%`) | `0.04297 → 0.03868 rad` (`-9.99%`) | `0.47977 →` **`0.54266 rad/s`** |

Note: In `nominal_id` and `delay_mismatch`, closed-loop PD + feedforward advances the feedforward reference by an integer lead of `lead = d_hat` ticks; the remaining half-tick ZOH phase offset of `0.5 * dt = 2.5 ms` accounts for the small residual velocity tracking error after calibration (`0.04361` / `0.04911 rad/s`).

### 4.3 Diagnostic Comparisons Across Three Failure Modes \{#failure-diagnosis}

1. **Delay mismatch diagnosis** (`delay_mismatch`, ground truth `d = 3 / 15.0 ms`): On the common aligned window `[7, 998]` (`992` ticks), the naive fixed `d = 0` assumption produces positive signs (`valid_raw = True`), yet collapses damping to `b_hat = 0.05477` (`-69.6%` error) and inflates Coulomb friction to `tau_c_hat = 0.45161` (`+29.0%` error) with fit `RMSE = 0.14244`. Selecting `d_hat = 3` via the delay sweep slashes fit `RMSE` to **`0.02893`** (roughly a **4.92x reduction**):

| Candidate `d` | Delay (`ms`) | `J_hat` | `b_hat` | `tc_hat` | Fit `RMSE` | `kappa` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` (naive baseline) | `0.0` | `0.03507` | `0.05477` | `0.45161` | `0.14244` | `3.140` |
| `1` | `5.0` | `0.03430` | `0.09778` | `0.41661` | `0.09671` | `3.140` |
| `2` | `10.0` | `0.03327` | `0.14042` | `0.38082` | `0.05478` | `3.140` |
| **`3`** (sweep optimum) | **`15.0`** | **`0.03198`** | **`0.18208`** | **`0.34514`** | **`0.02893`** | `3.140` |
| `4` | `20.0` | `0.03044` | `0.22245` | `0.30981` | `0.05012` | `3.140` |
| `5` | `25.0` | `0.02865` | `0.26123` | `0.27503` | `0.08578` | `3.140` |
| `6` | `30.0` | `0.02665` | `0.29813` | `0.24104` | `0.12088` | `3.140` |

2. **Friction & torque-saturation mask comparison** (`friction_saturation`, ground truth `tau_max = 2.20 N·m`): **`211/1000` ticks** (`21.1%`) hit torque saturation in the identification rollout, and the paired ZOH mask drops `221/992` ticks (leaving `771` valid samples). Without the **torque-saturation mask** (`unmasked_saturated`), the regressor mistakes unclamped command spikes for physical shaft torque, yielding `J_hat = 0.04161` (**`+30.0%` overestimate**), `b_hat = 0.48996` (**`+122.7%` overestimate**), `tau_c_hat = 0.50894` (**`-29.3%` underestimate**), and fit `RMSE = 0.64958`. Enabling the non-saturated mask restores `J_hat = 0.03210` (`0.32%`), `b_hat = 0.22510` (`2.32%`), `tau_c_hat = 0.70854` (`1.59%`), and `RMSE = 0.03947` (**16.46x lower**).
3. **Poor-excitation collinearity trap** (`excitation_poor`): On the slow near-constant ramp, candidate `d = 0` achieves an in-sample training `RMSE` of just **`0.01913`**—even **lower** than `nominal_id`'s well-identified `0.02671`—and all raw parameters happen to be positive (`valid_raw = True`). **Looking solely at training RMSE and parameter signs is dangerously misleading.** However, the column-normalized Jacobi condition number spikes to **`kappa = 35.878 > 30.0`**, so the sandbox immediately triggers `HIGH_CONDITION_NUMBER` and refuses to mark `calibrated = True`. On the independent held-out test set, parameter errors reach `65.78% / 96.86% / 40.14%`, delay is misidentified as `d_hat = 0`, and closed-loop velocity `dq RMSE` actually **worsens** from `0.47977` to `0.54266 rad/s`!

## 5. Honest Boundaries: Single-Joint Simplification vs. Whole-Body Hardware SysID \{#limitations}

This sandbox strips away extraneous complexity to isolate regression alignment and delay identification. **Before deploying onto physical hardware, you must account for six major gaps:**

1. **Whole-body multi-body inertial coupling**: Full quadruped and manipulator dynamics obey $M(q)\ddot{q} + C(q,\dot{q})\dot{q} + g(q) + \tau_{\mathrm{fric}}(\dot{q}) = \tau_{\mathrm{eff}}$, where off-diagonal inertia terms, Coriolis/centrifugal forces, and gravity torques couple strongly across configurations. Single-joint SysID cannot replace suspended/fixed-base multi-joint identification or URDF base-inertial-parameter regression.
2. **Floating base & ground contact**: Foot–ground contact introduces unknown ground reaction forces (GRF), contact stiffness/damping, slip transitions, and impact impulses; actuator SysID must therefore be performed on a **suspended gantry stand** or **isolated dynamometer bench**, separate from contact-friction calibration.
3. **Harmonic flexspline compliance & gear backlash**: High-ratio harmonic drives exhibit torsional flexspline resonance, while spur gears and hobby servos exhibit deadband backlash and asymmetric forward/reverse meshing efficiency (see [Actuators, teleoperation & bus selection §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability)). A single rigid inertia + smooth `tanh` friction model cannot capture reversal deadband impacts or second-order resonant peaks.
4. **Back-EMF & bus voltage sag**: In the high-speed motoring quadrant, motor back-EMF $K_e N|\dot{q}|$ and battery internal-resistance voltage sag shrink the available torque–speed envelope (see [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/)); a constant static `tau_max` overestimates high-speed burst capability.
5. **Thermal drift & lubrication changes**: Winding copper resistance rises with temperature, permanent-magnet flux weakens slightly, and gearbox grease viscosity drops as the actuator warms up—causing $b$ and $\tau_c$ to drift over minutes of continuous operation and requiring cold/warm calibration splits or online residual adaptation.
6. **Teaching sandbox vs. hardware safety acceptance**: A pure-CPU zero-dependency sandbox validates algorithmic logic, condition-number warnings, and numerical contracts; it **never replaces** dynamometer bench SysID, oscilloscope/timestamp latency measurement, thermal-rise testing, or physical E-Stop / STO safety sign-off.

## 6. Related Links & Further Reading \{#related}

- **Quadruped deployment & cross-engine validation**: [Sim2Real Engineering Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder) (gap mitigations, latency breakdown, PD gain ramping, and L0–L3 tiered E-Stop) · [Sim2Sim Validation Practical Guide](/docs/practices/quadruped/sim2sim/placeholder) (§2.5 actuator paths and discrete FIFO latency model)
- **Hardware physics & actuator perturbations**: [Actuators, teleoperation & bus selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (reflected inertia $N^2 J_m$, reverse efficiency, and torque–speed envelopes) · [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/) (`0/20/40 ms` latency, backlash, and voltage-sag stress tests in MuJoCo)
- **Desktop platform SysID & sensor calibration**: [Petoi Quaddle Ch. 12: System ID & Four-Gate Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) · [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real)
