---
title: "Bimanual Cooperative Impedance Control and Internal-Force Allocation Sandbox"
sidebar_label: "Bimanual impedance & internal-force sandbox"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
description: "Pure Python 3 standard-library 6-DoF bimanual cooperative impedance control and internal-force allocation simulation sandbox: grasp-matrix duality, characteristic-length weighted pseudoinverse with m/mm unit-scaling invariance, null-space internal-force clamping, unilateral friction-cone slip, and 5 reproducible experiments."
---

import BimanualImpedancePlayground from '@site/src/components/docs/practices/BimanualImpedancePlayground';

# Bimanual Cooperative Impedance Control and Internal-Force Allocation Sandbox

In [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) and [6. Impedance and Force Control](/docs/foundations/controllers/impedance-force-control), we derived the bimanual closed-chain grasp matrix $\mathbf{G}$, internal-force null-space orthogonal decomposition, and object-space compliant impedance control law. Looking only at equations, however, makes it easy to miss four engineering details that determine whether a real bimanual system succeeds or fails:

1. **Why does an unweighted pseudoinverse produce completely different force allocations under `m` versus `mm` units?** (VLA Chapter 15 §8.4 Exercise 1.)
2. **How large a transient squeeze spike does a mere `2 mm` rigid follower calibration offset create under independent position PD control?**
3. **How can we safely clamp internal squeeze force to $f_{\text{int},\max}$ without disturbing the desired net motion wrench $\mathbf{w}_O^{\text{des}}$ on the object?**
4. **When insufficient grip force breaches the static friction cone, can internal-force clamping alone prevent slip—and how many millimeters does the box slip when adaptive anti-slip squeeze rescue is enabled?**

To answer these questions concretely, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies, no GPU, MuJoCo, or NumPy required) `500 Hz` 6-DoF bimanual cooperative transport simulation sandbox in [`codes/practices/robot-arm/bimanual-impedance-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/bimanual-impedance-sandbox), complete with 11 deterministic `unittest` cases and 5 reproducible experiments.

:::note[Verification scope and parameter provenance]
This sandbox is a **CPU-only 6-DoF rigid-body box and dual-grasp-point mechanics simulation**, built solely to verify grasp-matrix duality, characteristic-length weighted pseudoinverses with unit-scaling invariance, object-space compliant impedance absorbing calibration errors, internal-force null-space clamping, and unilateral normal contact / Coulomb static friction-cone slip criteria. It **cannot replace** multi-body articulated dynamics simulators (such as MuJoCo or Isaac Lab), bimanual inverse kinematics and singularity planning, real 6-axis force/torque sensor noise identification, deformable-object contact mechanics, or physical hardware emergency-stop / Safe Torque Off (STO) validation.

Among the default parameters, only the box side length `0.4 m` and grasp offsets $\mathbf{r}_L = (-0.2, 0, 0)^\top\text{ m}$, $\mathbf{r}_R = (0.2, 0, 0)^\top\text{ m}$, $\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$ match [VLA Chapter 15 §8.4 Exercise 1](/docs/foundations/vla/bimanual-and-loco-manipulation#exercises); all remaining mass, friction, gain, force-limit, slip-threshold, external-wrench impulse, and follower-offset values are explicitly declared as **idealized illustrative parameters** (not real-hardware calibrations).
:::

## 1. Sandbox Scope and Module Architecture \{#architecture}

Following the flat pure-standard-library pattern of [`lipm-capture-point-sandbox`](/docs/practices/humanoid/balance-control/lipm-sandbox) and [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox), the sandbox consists of 5 Python source files and 1 zero-dependency unit-test suite:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>matrix / slip / overlimit / disturbance / duality CLI"]
    SIM["simulation.py<br/>500 Hz RK4 6-DoF rigid body + wrench/offset disturbance + JSONL trace"]
    CTRL["controller.py<br/>rigid_independent / impedance_unprotected / impedance_protected"]
    MECH["mechanics.py<br/>Grasp matrix G / weight W / G_W^+ / null space / contact & friction cone"]
    LA["linalg.py<br/>Pure Python dense matrices / skew / Gaussian elimination / SO(3) exp & log"]
    TEST["tests/test_bimanual_sandbox.py<br/>11 zero-dependency deterministic unit tests (with AST audit)"]

    CLI --> SIM
    CLI --> MECH
    SIM -->|"Pose / velocity / trajectory & follower offset"| CTRL
    CTRL -->|"12D wrench cmd f_cmd = f_mot + alpha*f_int"| SIM
    SIM -->|"Unilateral contact & Coulomb friction cone eval"| MECH
    CTRL --> MECH
    MECH --> LA
    CTRL --> LA
    SIM --> LA
    TEST -.->|"Regression assertions"| CLI
    TEST -.->|"Regression assertions"| SIM
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `linalg.py` | 3D/6D/12D dense matrix operations, skew-symmetric cross-product matrix `[r]_x`, partial-pivoted Gaussian elimination solver & inverse, `SO(3)` exp/log maps (with small-angle Taylor and near-$\pi$ branches), and orthonormal re-projection | `skew`, `solve`, `inv`, `so3_exp`, `so3_log`, `orthonormalize_so3` |
| `mechanics.py` | 6-DoF rigid-body box parameters, grasp matrix $\mathbf{G}$, characteristic-length weight $\mathbf{W}$, weighted right pseudoinverse $\mathbf{G}_W^+$, null-space projection, power-conservation check, and unilateral contact / Coulomb friction-cone model | `BimanualParams`, `build_grasp_matrix`, `build_weight_matrix`, `weighted_right_pseudoinverse`, `evaluate_contact` |
| `controller.py` | Three comparative control modes (rigid independent PD baseline, unprotected object-space impedance, and null-space clamped impedance with optional adaptive anti-slip squeeze rescue) | `ControllerConfig`, `ControlOutput`, `BimanualController` |
| `simulation.py` | `500 Hz` deterministic RK4 rigid-body Newton–Euler dynamics, quintic minimum-jerk trajectory, pad slip displacement accumulation, external wrench impulse / follower offset injection, and optional JSONL trace export | `DisturbanceEvent`, `BiasEvent`, `SimulationConfig`, `run_simulation` |
| `run_sandbox.py` | One-command reproduction of 5 experiment suites (supporting `--experiment {matrix,slip,overlimit,disturbance,duality,all}`, `--json`, and `--trace-out`) | `run_duality_and_scaling`, `main` |
| `tests/test_bimanual_sandbox.py` | AST zero-third-party-dependency audit, linear algebra & `SO(3)` round-trip, duality & unit-scaling invariance, unilateral separation & 5 scenario regression assertions, bit-level determinism, and CLI export checks | `TestPureStdlib`, `TestLinalgAndSO3`, `TestGraspDualityAndScaling`, `TestSimulationScenarios` |

### 1.1 Idealized Illustrative Parameters and Frame Conventions \{#params-and-frames}

The sandbox uses a right-handed coordinate system ($+z$ vertically upward, $g = 9.81\text{ m/s}^2$). The object frame $\{O\}$ is fixed at the center of mass of a uniform cubic box, and the left and right grasp frames $\{L\}, \{R\}$ are initially aligned in orientation with $\{O\}$ ($\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$). The inward unit normals pushing into the box are defined as $\mathbf{n}_L = (+1, 0, 0)^\top$ and $\mathbf{n}_R = (-1, 0, 0)^\top$.

| Parameter | Default Value | Provenance |
| :--- | :---: | :--- |
| Box dimensions `size_xyz` (m) | `(0.4, 0.4, 0.4)` | Aligned with VLA Ch. 15 §8.4 Exercise 1 |
| Grasp-point offsets `r_left` / `r_right` (m) | `(-0.2, 0, 0)` / `(0.2, 0, 0)` | Aligned with VLA Ch. 15 §8.4 Exercise 1 |
| Characteristic length `char_length_m` (m) | `0.2` | Half box width `l_c` |
| Box mass `mass_kg` (kg) | `2.0` | Idealized illustrative parameter ($mg = 19.62\text{ N}$) |
| Static friction `mu_static` / kinetic ratio `mu_kinetic_ratio` | `0.50` / `0.85` ($\mu_k = 0.425$) | Idealized illustrative parameter |
| Per-arm normal safety cap `f_int_max_n` (N) | `60.0` | Idealized illustrative parameter |
| Drop criteria `max_slip_m` (m) / `drop_z_margin_m` (m) | `0.030` / `0.15` | Idealized illustrative parameter |
| Step size `dt_s` (s) / duration `duration_s` (s) | `0.002` (`500 Hz`) / `2.5` | Idealized illustrative parameter |
| Transport trajectory (quintic min-jerk, `1.5 s`) | `(0, 0, 0.50) → (0.35, 0.15, 0.70)` m | Idealized illustrative parameter |
| Rigid independent PD gains `k_rigid_pos` / `d_rigid_pos` | `80000 N/m` / `400 N·s/m` | Idealized illustrative parameter |
| Object-space impedance gains `k_obj_pos` / `d_obj_pos` | `400 N/m` / `60 N·s/m` | Idealized illustrative parameter |
| Object-space orientation gains `k_obj_rot` / `d_obj_rot` | `18 N·m/rad` / `3 N·m·s/rad` | Idealized illustrative parameter |

### 1.2 Interactive Browser Playground: Bimanual Cooperative Impedance and Internal-Force Allocation \{#interactive-playground}

The interactive playground below ports all 5 Python source files of this sandbox (`linalg.py`, `mechanics.py`, `controller.py`, `simulation.py`, and `run_sandbox.py`) 1:1 into pure TypeScript in the browser (zero external dependencies). It lets you switch across 7 reproducible scenario presets with one click, adjust the control mode, adaptive anti-slip squeeze toggle `adaptive_squeeze`, desired grip internal force `f_grip_des_n`, normal safety cap `f_int_max_n`, static friction coefficient `mu_static`, 3D follower calibration offsets, and external force/torque impulses in real time, and simultaneously inspect the front (`x–z`) contact-force vectors, dual-arm Coulomb static/kinetic friction cone phase plot, 3-track synchronized diagnostic time series, and a collapsible live verification table for grasp duality and `m/mm` unit-scaling invariance.

<BimanualImpedancePlayground />

**Browser proxy vs. Python source alignment boundary** (cross-checked against `codes/practices/robot-arm/bimanual-impedance-sandbox/`):

- **Core models with strict numerical alignment**: 6-DoF rigid-body Newton–Euler `500 Hz` RK4 integration, `SO(3)` `exp`/`log` maps and Gram-Schmidt orthonormal re-projection, grasp matrix $\mathbf{G}$, characteristic-length weighted pseudoinverse $\mathbf{G}_W^+$, null-space projection matrix $\mathbf{N}$, unilateral tensile separation and Coulomb static/kinetic friction-cone slip-braking criteria, all three control modes, and slew-rate-limited `adaptive_squeeze` ramps are mirrored item-for-item from the Python source. Cross-checking all 17 rows of the scenario matrix via `node --experimental-strip-types` against `python3 run_sandbox.py --experiment all --json` matches every integer status and termination tick, with maximum absolute floating-point error within $8 \times 10^{-13}$, while `runDualityAndScaling()` reproduces the exact duality residuals and `50% / 50%` split under pure $M_z$ loading.
- **Intentional interactive and boundary differences**: the browser proxy keeps the replay trajectory array in page memory rather than reading or writing local JSONL trace files; the `mu_static` slider on the control panel modifies only the environment's ground-truth friction coefficient while keeping the controller's internal `mu_estimate` fixed at the Python default of `0.50` (to observe anti-slip margin behavior under friction-model mismatch); external disturbances and follower offsets retain each scenario's default active time window (such as `[0.5, 0.8) s` or `[0.0, 2.5) s`); and the Python CLI remains authoritative for the full 17-row batch matrix comparison and 11-case regression unit tests.

## 2. Core Mechanics Derivations and Constraint Equations \{#math-and-constraints}

### 2.1 Grasp-Matrix Duality and Power Conservation \{#grasp-duality}

Using "linear force first, torque second" twist/wrench ordering, stack the 6D contact wrenches applied by the left and right arms at their grasp points as $\mathbf{f}_c = [\mathbf{f}_L^\top, \boldsymbol{\tau}_L^\top, \mathbf{f}_R^\top, \boldsymbol{\tau}_R^\top]^\top \in \mathbb{R}^{12}$. The grasp matrix $\mathbf{G} = [\mathbf{G}_L, \mathbf{G}_R] \in \mathbb{R}^{6 \times 12}$ maps contact wrenches to the net resultant external wrench $\mathbf{w}_O$ at the object origin, standing in exact transpose duality with the velocity mapping:

$$
\begin{equation}\label{eq:bimanual-sim-grasp}
\mathbf{G}_i = \begin{bmatrix} \mathbf{R}_{Oi} & \mathbf{0}_{3\times 3} \\ [\mathbf{r}_i]_\times \mathbf{R}_{Oi} & \mathbf{R}_{Oi} \end{bmatrix},
\qquad
\mathbf{w}_O = \mathbf{G}\,\mathbf{f}_c,
\qquad
\mathbf{V}_c = \mathbf{G}^\top \mathbf{V}_O
\end{equation}
$$

This immediately yields the power-conservation identity $\mathbf{f}_c^\top \mathbf{V}_c = \mathbf{f}_c^\top (\mathbf{G}^\top \mathbf{V}_O) = (\mathbf{G}\mathbf{f}_c)^\top \mathbf{V}_O = \mathbf{w}_O^\top \mathbf{V}_O$, which the sandbox directly asserts to be within floating-point rounding error via `power_conservation_error()`.

### 2.2 Characteristic-Length Weighted Pseudoinverse and Internal-Force Null-Space Decomposition \{#weighted-nullspace}

For full-row-rank $\mathbf{G} \in \mathbb{R}^{6 \times 12}$, choosing an unweighted identity matrix $\mathbf{W} = \mathbf{I}_{12}$ mixes newtons (`N`) and newton-meters (`N·m`). Introducing a characteristic length $l_c > 0$ (defaulting to half the box width, `0.2 m`) forms a symmetric positive-definite normalization weight matrix:

$$
\begin{equation}\label{eq:bimanual-sim-weight}
\mathbf{W} = \operatorname{diag}\!\bigl(1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2},\, 1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2}\bigr)
\end{equation}
$$

so that every term in the quadratic cost $\mathbf{f}_c^\top \mathbf{W} \mathbf{f}_c = \sum_i (\|\mathbf{f}_i\|_2^2 + \|\boldsymbol{\tau}_i / l_c\|_2^2)$ shares uniform `[N²]` units. Defining the weighted right pseudoinverse $\mathbf{G}_W^+ = \mathbf{W}^{-1}\mathbf{G}^\top(\mathbf{G}\mathbf{W}^{-1}\mathbf{G}^\top)^{-1}$, any desired motion wrench $\mathbf{w}_O^{\text{des}}$ and internal-force reference $\boldsymbol{\eta} \in \mathbb{R}^{12}$ decompose orthogonally as:

$$
\begin{equation}\label{eq:bimanual-sim-nullspace}
\mathbf{f}_c = \underbrace{\mathbf{G}_W^+ \mathbf{w}_O^{\text{des}}}_{\mathbf{f}_{\text{mot}}}
+ \underbrace{\bigl(\mathbf{I}_{12} - \mathbf{G}_W^+ \mathbf{G}\bigr)\boldsymbol{\eta}}_{\mathbf{f}_{\text{int}}},
\qquad
\mathbf{G}\,\mathbf{f}_{\text{int}} = \mathbf{0}_6,
\qquad
\mathbf{f}_{\text{mot}}^\top \mathbf{W}\,\mathbf{f}_{\text{int}} = 0
\end{equation}
$$

When length units change from `m` to `mm` (scale factor $s = 1000$, writing $\mathbf{S} = \operatorname{diag}(1,1,1,s,s,s)$ and $\mathbf{S}_{12} = \operatorname{diag}(\mathbf{S}, \mathbf{S})$), we have $\mathbf{G}' = \mathbf{S}\mathbf{G}\mathbf{S}_{12}^{-1}$ and $\mathbf{W}' = \mathbf{S}_{12}^{-1}\mathbf{W}\mathbf{S}_{12}^{-1}$. Substituting into Equation $\eqref{eq:bimanual-sim-nullspace}$ gives $\mathbf{G}_{W'}'^+ \mathbf{w}_O' = \mathbf{S}_{12}(\mathbf{G}_W^+ \mathbf{w}_O)$ and $\mathbf{N}_{W'}'(\mathbf{S}_{12}\boldsymbol{\eta}) = \mathbf{S}_{12}(\mathbf{N}_W \boldsymbol{\eta})$ exactly—making the physical force and torque allocation **strictly unit-scaling invariant**. Under a pure $z$-axis torque load $\mathbf{w}_O = [0,0,0,0,0,M_z]^\top$ with $\mathbf{r}_L = (-l_c, 0, 0)^\top$ and $\mathbf{r}_R = (l_c, 0, 0)^\top$, the force-couple contribution and wrist-torque contribution split evenly at `50% / 50%`.

### 2.3 Object-Space Compliant Impedance and Null-Space Safety Clamping \{#impedance-and-clamp}

Orientation error is defined on the $\mathrm{SO}(3)$ Lie algebra. Denoting the rotation-matrix exponential map (Rodrigues' formula) and logarithmic map as:

$$
\begin{equation}\label{eq:bimanual-sim-so3}
\mathbf{e}_R = \operatorname{log}\!\bigl(\mathbf{R}_{WO}^\top \mathbf{R}_{WO}^{\text{des}}\bigr)^{\vee} \in \mathbb{R}^3,
\qquad
\dot{\mathbf{R}}_{WO} = \mathbf{R}_{WO}\,[\boldsymbol{\omega}_O]_\times
\end{equation}
$$

the desired net wrench in object space combines compliant spring-damper feedback with Newton–Euler gravity and inertial feedforward:

$$
\begin{equation}\label{eq:bimanual-sim-impedance}
\mathbf{w}_O^{\text{des}} =
\begin{bmatrix}
\mathbf{K}_p\,\mathbf{e}_p + \mathbf{D}_p\,\dot{\mathbf{e}}_p + {}^{\{O\}}\mathbf{R}_{W}\,m\bigl(\mathbf{a}_{W}^{\text{des}} - \mathbf{g}_W\bigr) \\
\mathbf{K}_r\,\mathbf{e}_R + \mathbf{D}_r\,\bigl(\boldsymbol{\omega}_O^{\text{des}} - \boldsymbol{\omega}_O\bigr) + \mathbf{I}_O \dot{\boldsymbol{\omega}}_O^{\text{des}} + \boldsymbol{\omega}_O \times (\mathbf{I}_O \boldsymbol{\omega}_O)
\end{bmatrix}
\end{equation}
$$

In `impedance_protected` mode, the safety guardrail **scales only the null-space internal wrench $\mathbf{f}_{\text{int}}^{\text{raw}}$ by a scalar factor $\alpha \in [0, 1]$**:

$$
\begin{equation}\label{eq:bimanual-sim-clamp}
\mathbf{f}_c = \mathbf{f}_{\text{mot}} + \alpha\,\mathbf{f}_{\text{int}}^{\text{raw}},
\qquad
\alpha = \min_{i \in \{L, R\},\, f_{n,i}^{\text{int}} > 0}
\left(1,\; \frac{f_{\text{int},\max}}{f_{n,i}^{\text{int}}},\; \frac{\max(0,\, f_{\text{int},\max} - f_{n,i}^{\text{mot}})}{f_{n,i}^{\text{int}}}\right)
\end{equation}
$$

Because $\mathbf{G}(\alpha\,\mathbf{f}_{\text{int}}^{\text{raw}}) = \alpha\,\mathbf{G}\mathbf{f}_{\text{int}}^{\text{raw}} = \mathbf{0}_6$, Equation $\eqref{eq:bimanual-sim-clamp}$ strictly caps per-arm normal squeeze force at or below $f_{\text{int},\max}$ while **preserving the desired object motion wrench $\mathbf{w}_O^{\text{des}}$ with zero error**.

When `adaptive_squeeze=True` is also enabled, the controller monitors the tangential utilization ratio $\eta_i = \|\mathbf{f}_{t,i}\|_2 / (\hat{\mu} f_{n,i})$ at every tick; whenever $\eta_i > 0.85$ or $f_{n,i} \le 0$, it computes the required normal compression with a `1.25` safety factor and ramps grip smoothly within `f_int_max_n` and a `500 N/s` slew-rate limit (emulating a local tactile anti-slip closed loop).

### 2.4 Unilateral Normal Contact and Coulomb Static Friction-Cone Slip Model \{#contact-and-friction}

Flat-pad grippers cannot pull on the box. Letting the normal compressive component of arm $i$'s commanded force in the grasp frame be $f_{n,i} = \mathbf{f}_i \cdot \mathbf{n}_i$ and the tangential component be $\mathbf{f}_{t,i} = \mathbf{f}_i - f_{n,i}\mathbf{n}_i$, the unilateral contact constraint and Coulomb static/kinetic friction cone condition are:

$$
\begin{equation}\label{eq:bimanual-sim-friction}
f_{n,i} > 0,
\qquad
\|\mathbf{f}_{t,i}\|_2 \le \mu_s f_{n,i}
\quad\text{(clamped to }\mu_k f_{n,i}\text{ once sliding)}
\end{equation}
$$

- **Tensile separation** ($f_{n,i} \le 0$): sets `separated = True`, zeroes the actual transmitted wrench for that arm, and lets the box accelerate downward under gravity while accumulating slip.
- **Static friction breach** ($\|\mathbf{f}_{t,i}\|_2 > \mu_s f_{n,i}$): sets `friction_violated = True` and clamps the tangential force transmitted to the box down to kinetic friction $\mu_k f_{n,i}$; the residual force drives pad slip velocity and displacement over an effective half-mass $m_{\text{eff}} = m/2$. Once normal force rises enough to restore tangential margin, remaining kinetic friction brakes the slip velocity back down until re-stick occurs.
- **Scope boundary**: this model checks translational Coulomb static friction cones and unilateral normal separation; it does not include torsional/spin soft-finger friction ellipses.

## 3. Control-Mode Comparison and Closed-Loop Simulation Architecture \{#control-modes}

| Control Mode | Position Error Handling | Internal-Force Allocation & Clamping | Anti-Slip Squeeze Rescue |
| :--- | :--- | :--- | :--- |
| `rigid_independent` | Left and right arms independently track desired grasp points with high stiffness (`80000 N/m`); follower calibration bias directly turns into closed-chain squeeze/tension | No null-space decomposition; nominal preload `f_grip_des_n` added directly with no upper clamp | None |
| `impedance_unprotected` | Object-space compliant impedance (`400 N/m`); follower bias manifests gently as `0.5 * bias` average object pose offset | Characteristic-length weighted pseudoinverse $\mathbf{G}_W^+$ + null-space projection, but **no $f_{\text{int},\max}$ clamping** | None |
| `impedance_protected` | Same as above (object-space compliant impedance + `SO(3)` orientation error + Newton–Euler feedforward) | Equation $\eqref{eq:bimanual-sim-clamp}$ null-space scaling clamp, guaranteeing $f_{n,i} \le f_{\text{int},\max}$ and $\mathbf{G}\mathbf{f}_{\text{int}} = \mathbf{0}$ | Optional `adaptive_squeeze=True` |

```mermaid
flowchart TD
    TRAJ["Quintic min-jerk trajectory + wrench impulse + follower offset"] --> CTRL["BimanualController.compute()"]
    CTRL -->|"12D wrench cmd f_cmd"| CONT["evaluate_contact()<br/>Unilateral tension check + Coulomb static/kinetic cone"]
    CONT -->|"f_n <= 0"| SEP["Separated: transmitted wrench zeroed + free-fall slip"]
    CONT -->|"f_t > mu_s * f_n"| SLIP["Sliding: tangential clamped to mu_k * f_n + slip integration"]
    CONT -->|"Sticking"| STICK["Lossless transfer of f_cmd (kinetic friction brakes any prior slip)"]
    SEP --> RK4["500 Hz RK4 6-DoF Newton-Euler step + SO(3) Gram-Schmidt"]
    SLIP --> RK4
    STICK --> RK4
    RK4 --> STOP{"slip >= 0.030 m or z drop > 0.15 m?"}
    STOP -->|"Yes"| DROP["Mark dropped=True & terminate"]
    STOP -->|"No"| NEXT["Advance to next tick (optional JSONL trace)"]
```

## 4. Measured CPU Verification Results \{#experiments}

All commands below were executed on CPU in `codes/practices/robot-arm/bimanual-impedance-sandbox/` under **Python 3.14.5** (zero external dependencies).

### 4.1 Deterministic Unit Tests \{#unit-tests}

```text
test_duality_nullspace_power_and_unit_invariance (test_bimanual_sandbox.TestGraspDualityAndScaling.test_duality_nullspace_power_and_unit_invariance) ... ok
test_unilateral_contact_and_friction_cone (test_bimanual_sandbox.TestGraspDualityAndScaling.test_unilateral_contact_and_friction_cone) ... ok
test_skew_solve_and_inv (test_bimanual_sandbox.TestLinalgAndSO3.test_skew_solve_and_inv) ... ok
test_so3_exp_log_round_trip (test_bimanual_sandbox.TestLinalgAndSO3.test_so3_exp_log_round_trip) ... ok
test_zero_third_party_dependencies (test_bimanual_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok
test_determinism_and_cli_json_jsonl_export (test_bimanual_sandbox.TestSimulationScenarios.test_determinism_and_cli_json_jsonl_export) ... ok
test_disturbance_and_slave_offset_recovery (test_bimanual_sandbox.TestSimulationScenarios.test_disturbance_and_slave_offset_recovery) ... ok
test_low_grip_slip_and_adaptive_rescue (test_bimanual_sandbox.TestSimulationScenarios.test_low_grip_slip_and_adaptive_rescue) ... ok
test_nominal_zero_slip_zero_overlimit (test_bimanual_sandbox.TestSimulationScenarios.test_nominal_zero_slip_zero_overlimit) ... ok
test_overlimit_excess_grip_and_2mm_bias (test_bimanual_sandbox.TestSimulationScenarios.test_overlimit_excess_grip_and_2mm_bias) ... ok
test_tensile_separation_drops_object (test_bimanual_sandbox.TestSimulationScenarios.test_tensile_separation_drops_object) ... ok

----------------------------------------------------------------------
Ran 11 tests in 1.612s

OK
```

### 4.2 Five Comparative Experiment Suites \{#experiment-results}

Captured directly from `python3 run_sandbox.py --experiment all`:

```text
=== Scenario Matrix ===
case                 | mode                  | adapt | drop  | reason        | slip_t | slip_m | sep   | ovl   | clamp | max_fn | max_fint | util   | max_err_m | end_err_m
---------------------+-----------------------+-------+-------+---------------+--------+--------+-------+-------+-------+--------+----------+--------+-----------+----------
nominal              | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 0.00     | 0.606  | 0.00108   | 0.00000  
nominal              | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
nominal              | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
slip_low_grip        | rigid_independent     | False | True  | slip_exceeded | 17     | 0.0364 | False | False | 0     | 12.19  | 0.00     | 45.009 | 0.00274   | 0.00274  
slip_low_grip        | impedance_unprotected | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_low_grip        | impedance_protected   | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_rescue          | impedance_protected   | True  | False | ok            | 15     | 0.0061 | False | False | 0     | 27.90  | 27.00    | 1.509  | 0.00186   | 0.00000  
overlimit_cmd_95n    | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 0.00     | 0.220  | 0.00108   | 0.00000  
overlimit_cmd_95n    | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 95.00    | 0.220  | 0.00109   | 0.00000  
overlimit_cmd_95n    | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 1250  | 60.00  | 60.00    | 0.355  | 0.00109   | 0.00000  
overlimit_bias_2mm   | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 195.00 | 0.00     | 0.561  | 0.00105   | 0.00100  
overlimit_bias_2mm   | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
overlimit_bias_2mm   | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
tensile_separation   | rigid_independent     | False | True  | slip_exceeded | 14     | 0.0374 | True  | False | 0     | 0.32   | 0.00     | inf    | 0.00385   | 0.00385  
disturbance_recovery | rigid_independent     | False | False | ok            | 2      | 0.0020 | False | True  | 0     | 194.31 | 0.00     | 1.800  | 0.00150   | 0.00150  
disturbance_recovery | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  
disturbance_recovery | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  

=== Duality & Unit Scaling Invariance (VLA Ch.15 Ex.1) ===
weighting     | right_inv_err | null_res | w_ortho  | power_err | m_vs_mm_mot | m_vs_mm_int | invariant
--------------+---------------+----------+----------+-----------+-------------+-------------+----------
unweighted_I  | 1.57e-16      | 2.22e-16 | 1.32e-16 | 0.00e+00  | 4.81e+00    | 3.85e+00    | False    
char_length_W | 0.00e+00      | 1.11e-16 | 0.00e+00 | 0.00e+00  | 0.00e+00    | 5.55e-17    | True     
projector_idempotence_err: 0.00e+00
pure_mz_split: force_moment=0.5000 N*m, wrist_torque=0.5000 N*m
```

Key engineering takeaways (each directly observed in the output above):

1. **`nominal`** (standard transport with `35 N` preload): all three modes show zero slip, zero separation, and zero overlimit, with steady-state end error `0.00000 m` and peak friction utilization `0.606 < 1.0`.
2. **`slip_low_grip` & `slip_rescue`** (`12 N` insufficient grip): merely supporting `9.81 N` gravity share per arm requires at least `19.62 N` normal force at $\mu_s = 0.50$. All three non-adaptive modes drop due to slip (`slip_exceeded`; `rigid_independent` applies stiff vertical shear as the box falls, yielding `util = 45.009` and exceeding `0.030 m` pad slip in `17` ticks at only `0.00274 m` drop). With `adaptive_squeeze=True`, `slip_rescue` smoothly ramps squeeze up to `27.00 N` (`max_fn = 27.90 N`) within `15` ticks (`30 ms`), arrests the slip after `0.0061 m`, and completes transport (`end_err_m = 0.00000 m`).
3. **`overlimit_cmd_95n`** (excessive commanded squeeze): both `rigid_independent` and `impedance_unprotected` output `95.90 N` (`ovl = True`); `impedance_protected` clamps via Equation $\eqref{eq:bimanual-sim-clamp}$ across all `1250` ticks to exactly `60.00 N` (`ovl = False`) while preserving `end_err_m = 0.00000 m`.
4. **`overlimit_bias_2mm` & `tensile_separation`** (`2 mm` rigid calibration offset): under an inward `2 mm` offset, `rigid_independent` spikes transiently to `195.00 N` (`ovl = True`, far above the `115 N` steady state); both object-space impedance modes absorb the offset compliantly at `35.90 N` (`ovl = False`), settling at `0.00100 m` (half of `2 mm`). When zero preload meets an outward `2 mm` offset (`tensile_separation`), unilateral tension immediately separates (`sep = True`, `util = inf`) and drops the box.
5. **`disturbance_recovery`** (external wrench impulse + follower step offset): over `0.5–0.8 s`, a `(0, 10, -6) N` and `0.8 N·m` disturbance is applied alongside a `(-2, 2, -1) mm` follower offset. `rigid_independent` spikes to `194.31 N` with `2` slip ticks (`util = 1.800`); `impedance_protected` yields compliantly up to `0.02555 m` to absorb the impact while keeping `max_fn = 35.93 N` and `util = 0.885` with zero slip and zero overlimit, then converges cleanly to `0.00150 m` (exactly half the `3 mm` offset norm) once the disturbance ends.
6. **`duality_and_scaling`** (VLA Ch. 15 Exercise 1): unweighted $\mathbf{W} = \mathbf{I}_{12}$ satisfies null-space orthogonality and power conservation at a fixed unit, but switching `m` to `mm` causes motion and internal-force discrepancies of `4.81` and `3.85` (`invariant = False`). Characteristic-length weighting $\mathbf{W}$ keeps `m`-vs-`mm` discrepancies at `0.00e+00` (motion) and `5.55e-17` (internal force) (`invariant = True`), and splits pure $M_z$ load evenly at `0.5000 / 0.5000 N·m` between force couple and wrist torques.

## 5. One-Command Reproduction and JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/robot-arm/bimanual-impedance-sandbox

# 1. Run all 11 deterministic unit tests (including AST zero-external-dependency audit)
python3 -m unittest discover -s tests -v

# 2. Run all 5 experiment suites (scenario matrix + grasp duality & m/mm scaling invariance)
python3 run_sandbox.py --experiment all

# 3. Export structured JSON results for an individual suite
python3 run_sandbox.py --experiment duality --json
python3 run_sandbox.py --experiment overlimit --json

# 4. Export per-tick JSONL trajectory for low-grip adaptive anti-slip rescue
python3 run_sandbox.py --trace-out outputs/slip_rescue.jsonl \
  --mode impedance_protected --f-grip 12.0 --adaptive
```

Each JSONL line includes `tick`, `t`, `pos_x`/`pos_y`/`pos_z`, `des_x`/`des_y`/`des_z`, `pos_err_m`, `fn_left_n`/`fn_right_n`, `ft_left_n`/`ft_right_n`, `util_max`, `slip_disp_m`, `separated`, `clamped`, `clamp_alpha`, and `f_grip_state_n`, ready for plotting grip-force ramp-up and slip-arrest curves in Python/Matplotlib.

## 6. Related Reading and Next Steps \{#references}

- [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) (§2 closed-chain mechanics & §8.4 Exercise 1)
- [6. Impedance and Force Control](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox)
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (tool contracts, hard safety guardrails, and `UNKNOWN_STATE` isolation)
- [LIPM + Capture Point Push-Recovery Balance Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox) (companion pure-standard-library control sandbox)
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
