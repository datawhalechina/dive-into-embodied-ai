---
title: "ReKep-Style 2D Relational Keypoint Constraint Optimization Sandbox"
sidebar_label: "ReKep 2D constraint sandbox"
sidebar_position: 2
displayed_sidebar: practicesRobotArmSidebar
description: "Pure Python 3 standard-library 2D SE(2) relational keypoint constraint optimization sandbox: rigid-body attachment propagation, hinge residuals, damped Levenberg-Marquardt sub-goal and path solving, infeasible conflict rejection, bounded backtrack monitor, and 11 deterministic unit tests."
---

# ReKep-Style 2D Relational Keypoint Constraint Optimization Sandbox

In [6. Constraint-Based and Code-as-Policies Planning: Code as Policies, MOKA, and ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies), we traced how ReKep bridges high-level semantics and continuous trajectory optimization using scalar relational constraints $c(\mathbf{K}) \le 0$, alongside the stage-backtracking blueprint in [Section 5.3](/docs/foundations/agentic-robotics/constraint-and-code-as-policies#rekep-hierarchy-backtrack). Reading equations and pseudocode alone, however, makes it difficult to observe four engineering details that determine whether an implementation succeeds or fails:

1. **Why does penalizing only discrete path nodes allow chord tunneling through circular obstacles**, while adding segment-midpoint constraints suppresses the maximum violation?
2. **When a goal lies inside an obstacle keep-out zone or two hard constraints contradict each other**, how does a numerical optimizer distinguish `INFEASIBLE_CONFLICT` from `MAX_ITER_EXCEEDED` and strictly refuse to dispatch pseudo-solutions when infeasible?
3. **Why must a backtrack monitor separate persistent precondition invariants from transient sub-goals**, and enforce both a hysteresis band `bt_tol > sat_tol` and a circuit-breaker budget `max_backtracks`?
4. **When `NaN`/`Inf` enters perception inputs or custom cost functions**, how does the system enforce a strict `fail-closed` latched stop?

To make these mechanisms tangible, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies; no GPU, NumPy, SciPy, OmniGibson, or VLM API required) 2D $\mathrm{SE}(2)$ relational keypoint constraint optimization educational sandbox in [`codes/practices/robot-arm/rekep-constraint-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rekep-constraint-sandbox), complete with 5 one-command reproducible scenarios and 11 deterministic `unittest` cases (including AST zero-dependency and no-dynamic-execution audits).

:::note[Evidence Scope, Parameter Provenance, and Verification Boundary]
- **Idealized educational example parameters**: All workspace box bounds, teapot keypoint offsets, vase obstacle radii, safety margins, upright cosine thresholds, solver tolerances, and backtrack budgets in this sandbox are explicitly declared as **idealized educational example parameters** (not real-hardware calibration values).
- **Not a full 3D ReKep reproduction**: This sandbox is a CPU-only 2D $\mathrm{SE}(2)$ planar educational simplification. It does not include DINOv2 feature proposal, VLM constraint code generation, 3D $\mathrm{SE}(3)$ Dual Annealing / SLSQP, or OmniGibson / physical robot deployment, and it **reports no paper benchmark success rates, speedup multipliers, or real-robot metrics**.
- **Engineering scope**: Built solely to verify rigid-body attachment, hinge-residual optimization, anti-tunneling sampling, conflict rejection, and bounded backtracking logic; it cannot replace 3D inverse kinematics, full-body mesh collision checking, multi-view keypoint tracking, or physical hardware emergency-stop / Safe Torque Off (STO) acceptance testing.
:::

## 1. Sandbox Scope and Module Architecture \{#architecture}

Following the flat pure-standard-library pattern of [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) and [`bimanual-impedance-sandbox`](/docs/practices/robot-arm/bimanual-impedance-sandbox), this sandbox consists of 5 core Python modules and 1 deterministic unit-test suite:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>nominal / detour / conflict-* / backtrack CLI"]
    OPT["optimizer.py<br/>Damped LM multi-start sub-goal + coupled path solver + conflict diagnostics"]
    MON["monitor.py<br/>BoundedBacktrackMonitor (hysteresis / circuit breaker / UNKNOWN_STATE latch)"]
    CON["constraints.py<br/>ConstraintSpec / StageSpec / four constraint builders + fail-closed"]
    GEO["geometry.py<br/>SE(2) Pose2D / rigid attachment propagation / partial-pivoted Gaussian elimination"]
    TEST["tests/test_rekep_sandbox.py<br/>11 zero-dependency deterministic unit tests (with AST security audit)"]

    CLI --> OPT
    CLI --> MON
    OPT --> CON
    OPT --> GEO
    MON --> CON
    CON --> GEO
    TEST -.->|"Regression & AST audit"| CLI
    TEST -.->|"Regression assertions"| OPT
    TEST -.->|"Regression assertions"| MON
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `geometry.py` | 2D $\mathrm{SE}(2)$ poses and box-bound clamping, homogeneous transforms and analytical inverses, rigid-body attachment keypoint forward propagation, angle wrapping, and partial-pivoted dense Gaussian elimination (with singular/non-finite exception guards) | `Pose2D`, `WorkspaceBounds2D`, `propagate_attached_keypoints`, `solve_linear_system`, `wrap_angle` |
| `constraints.py` | Named scalar constraints (`c(K) <= 0` satisfied), `StageSpec` separating transient sub-goal/path constraints from persistent invariants, four common constraint builders, and `fail-closed` evaluation on `NaN`/`Inf` or degenerate axes | `ConstraintSpec`, `StageSpec`, `make_align_to_target_constraint`, `make_obstacle_clearance_constraint`, `make_keep_level_upright_constraint`, `make_keypoint_distance_constraint` |
| `optimizer.py` | Active-set central finite-difference Jacobian, Marquardt diagonal damping, projected Armijo line search, multi-start `solve_subgoal()`, `solve_path()` with segment-midpoint constraints and left/right sinusoidal detour seeds, and four-state diagnostics | `SolverConfig`, `active_subgoal_jacobian`, `solve_subgoal`, `solve_path`, `STATUS_*` |
| `monitor.py` | Bounded stage backtrack monitor: persistent invariants checked first, mandatory `bt_tol > sat_tol` hysteresis band, `max_backtracks` circuit breaker, `UNKNOWN_STATE` fault latching, and independent verification handoff | `MonitorStepResult`, `BoundedBacktrackMonitor` |
| `run_sandbox.py` | One-command reproduction CLI for 5 pouring/detour/conflict/backtrack scenarios, supporting `--experiment`, `--json`, and `--trace-out` | `run_nominal`, `run_detour`, `run_conflict_obstacle`, `run_conflict_contradiction`, `run_backtrack` |
| `tests/test_rekep_sandbox.py` | 11 deterministic unit tests: AST pure-stdlib & no-dynamic-exec audit, $\mathrm{SE}(2)$ round-trip, analytical Jacobian cross-check, anti-tunneling, saddle-point escape, conflict vs. timeout distinction, `NaN` fail-closed, and CLI export checks | `TestPureStdlibAndSecurity`, `TestGeometry`, `TestConstraintsAndFailClosed`, `TestOptimizer`, `TestBacktrackMonitor`, `TestDeterminismAndCLI` |

### 1.1 Scenario Keypoints and Illustrative Parameter Conventions \{#params-and-keypoints}

The sandbox uses a side-view tabletop $x\text{–}y$ plane ($+y$ vertically upward; lengths in `m`, angles in `rad`). All scenarios share 5 planar keypoint indices and the following **idealized educational example parameters**:

| Keypoint / Parameter | Definition or Default Value | Attachment / Notes |
| :--- | :---: | :--- |
| `KP_BODY` (index `0`) | Teapot center of mass (local `(0.00, 0.00)`) | Rigidly attached to end-effector pose $q$ |
| `KP_SPOUT` (index `1`) | Teapot spout tip (local `(0.12, 0.02)`) | Rigidly attached to end-effector pose $q$ |
| `KP_TOP` (index `2`) | Teapot top-axis reference point (local `(0.00, 0.10)`) | Rigidly attached to end-effector pose $q$; defines vertical axis orientation |
| `KP_CUP` (index `3`) | Cup rim target point | Static environment keypoint |
| `KP_GRIP` (index `4`) | Gripper fingertip (or second target cup rim) | Models grasp slip in the backtrack scenario and the right-hand cup rim in the contradiction scenario |
| Workspace bounds `DEFAULT_BOUNDS` | $x \in [-0.10, 0.90]\text{ m}$, $y \in [0.00, 0.65]\text{ m}$, $\theta \in [-0.80, 0.80]\text{ rad}$ | Idealized example parameter |
| Upright constraint `min_cos_upright` | `0.94` (max tilt angle $\arccos(0.94) \approx 19.95^\circ$) | Idealized example parameter |
| Hard-constraint feasibility tolerance `eps_feas` | `1e-3` (`1 mm` position / `0.001` direction cosine) | Idealized example parameter |
| Regularization & smoothness weights | `reg_weight=1e-4`, `smooth_vel_weight=1e-3`, `smooth_acc_weight=3e-3`, `path_constraint_scale=50.0` | Idealized example parameter |
| Backtrack hysteresis & breaker | `sat_tol=0.0`, `bt_tol=0.03`, `max_backtracks=3` (`2` for the abort drill) | Idealized example parameter |

## 2. Core Mathematical Model and Solving Mechanism \{#math-model}

### 2.1 $\mathrm{SE}(2)$ Rigid-Body Attachment Forward Propagation \{#se2-attachment}

Let the end-effector pose be $q = (p_x, p_y, \theta) \in \mathrm{SE}(2)$, let the stage-start reference pose be $q_0 = (p_{0,x}, p_{0,y}, \theta_0)$, and denote the 2D rotation matrix by $\mathbf{R}(\theta) \in \mathrm{SO}(2)$. For all keypoints belonging to the rigidly attached set $j \in \mathcal{G}$, their predicted positions follow the planar rigid-body attachment equation (the 2D specialization of $\mathbf{T}_{ee}\mathbf{T}_{ee,0}^{-1}\tilde{\mathbf{k}}_{j,0}$ in Theory Chapter 6):

$$
\begin{equation}\label{eq:rekep2d-attach}
\mathbf{k}_j(q) = \mathbf{R}(\theta)\,\mathbf{R}(\theta_0)^\top \bigl(\mathbf{k}_{j,0} - \mathbf{p}_0\bigr) + \mathbf{p}, \qquad j \in \mathcal{G}
\end{equation}
$$

Unattached environment keypoints (such as the cup rim) retain their current observed coordinates. `test_se2_round_trip_and_rigid_attachment` directly verifies Equation $\eqref{eq:rekep2d-attach}$ against the $3 \times 3$ homogeneous matrix product $\mathbf{T}(q)\mathbf{T}(q_0)^{-1}$ within floating-point precision, along with pairwise distance invariance inside the rigid body.

### 2.2 Core Scalar Relational Constraints and `fail-closed` Protection \{#scalar-constraints}

By convention, $c(\mathbf{K}) \le 0$ denotes constraint satisfaction. Whenever any keypoint contains `NaN`/`Inf`, an index is out of bounds, or a reference vector is degenerate (such as $\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2 < 10^{-6}$), every constraint builder immediately returns the positive violation penalty `FAIL_CLOSED_VIOLATION = 1.0`. In parallel, the optimizer layer immediately halts and returns `INVALID_INPUT_NAN` if non-finite values appear in inputs or evaluations.

$$
\begin{equation}\label{eq:rekep2d-constraints}
\begin{aligned}
c_{\text{align}}(\mathbf{K}) &= \|\mathbf{k}_s - (\mathbf{k}_t + \boldsymbol{\delta})\|_2 - \epsilon_{\text{tol}}, \\
c_{\text{obs}}(\mathbf{K})   &= (R_{\text{obs}} + m_{\text{safe}}) - \|\mathbf{k}_b - \mathbf{o}\|_2, \\
c_{\text{up}}(\mathbf{K})    &= \cos_{\min} - \frac{\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}}{\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2} \cdot \hat{\mathbf{e}}_y
\end{aligned}
\end{equation}
$$

In addition, `make_keypoint_distance_constraint` expresses the persistent invariant "still holding the teapot handle" in the backtrack scenario ($\|\mathbf{k}_{\text{grip}} - \mathbf{k}_{\text{body}}\|_2 - d_{\max} \le 0$).

### 2.3 Hinge-Residual Least Squares and Damped Levenberg-Marquardt Updates \{#damped-lm}

For the sub-goal solver, we build a least-squares objective combining hinge violation terms and reference-pose regularization (where the angle difference $\Delta_\theta$ is normalized to $(-\pi, \pi]$ via `wrap_angle`, and the scaling matrix is $\mathbf{S} = \operatorname{diag}(1, 1, 0.25)$):

$$
\begin{equation}\label{eq:rekep2d-subgoal-obj}
J(q) = \frac{1}{2} \sum_{k} w_k \max\!\bigl(0,\, c_k(\mathbf{K}(q))\bigr)^2
     + \frac{1}{2} w_{\text{reg}} \| q - q_{\text{ref}} \|_{\mathbf{S}}^2
     = \frac{1}{2} \| \mathbf{r}(q) \|_2^2
\end{equation}
$$

To prevent central finite differences across the $c_k = 0$ hinge boundary from suffering half-slope attenuation, `active_subgoal_jacobian` **first differentiates the underlying smooth function $c_k(\mathbf{K}(q))$ with central finite differences and then writes Jacobian rows only for the active set $\{k \mid c_k > 0\}$**. Each iteration solves the normal equations with Marquardt diagonal damping ($D_{ii} = \max\bigl((\mathbf{J}_r^\top \mathbf{J}_r)_{ii}, 1\bigr)$) via partial-pivoted Gaussian elimination and accepts a descent step through projected Armijo backtracking line search:

$$
\begin{equation}\label{eq:rekep2d-lm-step}
\bigl(\mathbf{J}_r^\top \mathbf{J}_r + \lambda\,\mathbf{D}\bigr)\,\Delta q = -\mathbf{J}_r^\top \mathbf{r}(q),
\qquad
q_{\text{trial}} = \Pi_{\mathcal{W}}\bigl(q + \alpha\,\Delta q\bigr)
\end{equation}
$$

In the node-coupled path solver `solve_path()`, the endpoints $q_0$ and $q_M$ are held fixed while all interior nodes $q_1, \dots, q_{M-1}$ (default $M = 10$, giving $27$ scalar degrees of freedom) are optimized jointly. Beyond interior-node constraints, the residual vector appends two engineering guardrails:

1. **Segment-midpoint constraints** ($s = 0.5$, split `0.5` / `0.5` across adjacent nodes by the chain rule): prevent the chord between adjacent nodes from bowing into an obstacle interior when nodes skim the keep-out disk boundary (chord tunneling); final validation further checks zero tunneling at $s \in \{0.25, 0.5, 0.75\}$.
2. **First- and second-order smoothness regularization**: penalize inter-node displacements (`smooth_vel_weight`) and second-difference bending (`smooth_acc_weight`), paired with deterministic left/right sinusoidal detour initializations (`straight`, plus `±0.20 m` and `±0.34 m` arc offsets) to select the lowest-objective feasible trajectory.

### 2.4 Strict Four-State Diagnostics and Zero-Pseudo-Solution Policy \{#status-and-conflict}

| Return Status | Trigger Condition | `safe_to_execute` | Dispatched Solution (`pose` / `trajectory`) |
| :--- | :--- | :---: | :--- |
| `CONVERGED` | All inputs and evaluations are finite, and **all** hard-constraint residuals (including interpolated path subsamples) are $\le \epsilon_{\text{feas}}$ | `True` | Returns the converged pose or collision-free trajectory |
| `INFEASIBLE_CONFLICT` | The best-start iterate reached a stationary minimum (stalled gradient, step size, or cost), yet hard constraints remain $> \epsilon_{\text{feas}}$ | `False` | Forced to `None` / `()`; reports `conflicting_constraints` sorted by descending residual |
| `MAX_ITER_EXCEEDED` | The best-start iterate has not reached stationarity when hitting `max_iter` and hard constraints remain unsatisfied | `False` | Forced to `None` / `()`; preserves residual list for diagnostics |
| `INVALID_INPUT_NAN` | Input poses/keypoints/bounds, configuration, or callback costs contain `NaN`/`Inf` or raise exceptions | `False` | Forced to `None` / `()`; blocks execution |

### 2.5 Bounded Stage Backtrack Monitor \{#backtrack-monitor}

`BoundedBacktrackMonitor` directly implements the hysteresis and circuit-breaker discipline from Theory Chapter 6: its constructor strictly requires $\epsilon_{\text{bt}} > \epsilon_{\text{sat}}$ (raising `ValueError` otherwise). At each step, it checks persistent precondition invariants $\mathcal{P}_{\text{inv}}$ first (triggering `BACKTRACK_TO_{stage_id}` for the earliest violated stage) before evaluating current sub-goal constraints. Once backtracks reach `max_backtracks`, it latches into `ABORT_BACKTRACK_BUDGET`; any non-finite observation or constraint latches into `UNKNOWN_STATE` (requiring explicit finite re-observation via `clear_fault_latch()` to clear). After all stages pass, it emits `DONE_NEEDS_INDEPENDENT_VERIFY` and **refuses self-certification**.

## 3. Measured Verification Results (CPU-Only) \{#experiments}

All commands below were executed locally in `codes/practices/robot-arm/rekep-constraint-sandbox/` using **Python 3.14.5** (CPU-only, zero third-party dependencies).

### 3.1 Deterministic Unit Tests (11/11 Passing) \{#unit-tests}

Actual output from running `python3 -m unittest discover -s tests -v`:

```text
test_hysteresis_backtrack_abort_and_nan_latch (test_rekep_sandbox.TestBacktrackMonitor.test_hysteresis_backtrack_abort_and_nan_latch) ... ok
test_constraint_signs_degeneracy_and_nan_fail_closed (test_rekep_sandbox.TestConstraintsAndFailClosed.test_constraint_signs_degeneracy_and_nan_fail_closed) ... ok
test_bitwise_determinism_and_cli_exports (test_rekep_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_linear_solver_pivoting_and_singular_guard (test_rekep_sandbox.TestGeometry.test_linear_solver_pivoting_and_singular_guard) ... ok
test_se2_round_trip_and_rigid_attachment (test_rekep_sandbox.TestGeometry.test_se2_round_trip_and_rigid_attachment) ... ok
test_conflict_rejections_and_max_iter_distinction (test_rekep_sandbox.TestOptimizer.test_conflict_rejections_and_max_iter_distinction) ... ok
test_jacobian_and_damping_stability (test_rekep_sandbox.TestOptimizer.test_jacobian_and_damping_stability) ... ok
test_nan_and_inf_inputs_fail_closed (test_rekep_sandbox.TestOptimizer.test_nan_and_inf_inputs_fail_closed) ... ok
test_nominal_and_detour_convergence_without_tunneling (test_rekep_sandbox.TestOptimizer.test_nominal_and_detour_convergence_without_tunneling) ... ok
test_saddle_point_multi_start_escapes_obstacle_center (test_rekep_sandbox.TestOptimizer.test_saddle_point_multi_start_escapes_obstacle_center) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_rekep_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok

----------------------------------------------------------------------
Ran 11 tests in 5.821s

OK
```

### 3.2 Five-Scenario One-Command Reproduction Output \{#cli-results}

Actual stdout from running `python3 run_sandbox.py --experiment all`:

```text
=== ReKep-Style 2D SE(2) Constraint Sandbox (Python 3.14.5) ===
Note: All geometry, obstacle radii, margins, and tolerances are idealized educational example parameters (NOT hardware calibration values).

[nominal] subgoal=CONVERGED safe=True max_viol=4.12e-05 pose=(0.4085, 0.2559, 0.0102)
          path=CONVERGED safe=True init=straight len=0.3177m max_viol=-5.99e-02 iters=1
[detour]  straight_only=CONVERGED safe=True max_viol=3.7786e-04
          multi_init=CONVERGED safe=True init=detour_left_0.34 len=0.4463m min_body_dist=0.1070m (req>=0.105m) max_viol=2.36e-04
[conflict-obstacle] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_inside_cup_target=0.0550, spout_clear_keepout_zone=0.0550]
[conflict-contradiction] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_at_right_cup=0.1632, spout_at_left_cup=0.1628]
[backtrack:recover] grasped:ADVANCE_TO_1 -> minor_slip_in_hysteresis:RESOLVE_STAGE_1 -> major_slip_triggers_bt:BACKTRACK_TO_0 -> regrasp_ok:ADVANCE_TO_1 -> spout_aligned_verify:DONE_NEEDS_INDEPENDENT_VERIFY
[backtrack:abort]   grasp_1:ADVANCE_TO_1 -> slip_1:BACKTRACK_TO_0 -> grasp_2:ADVANCE_TO_1 -> slip_2:BACKTRACK_TO_0 -> grasp_3:ADVANCE_TO_1 -> slip_3_exhaust:ABORT_BACKTRACK_BUDGET
[backtrack:nan]     nan_obs:UNKNOWN_STATE -> post_nan_remains_latched:UNKNOWN_STATE
```

Key numerical verification details (all matching the measured output above and `--experiment detour --json`):

1. **`nominal`**: Converges in just `1` iteration from the straight initialization with path length `0.3177 m` and maximum hard-constraint value `-5.99e-02` (ample clearance margin).
2. **`detour`** (tall vase obstacle centered at `(0.34, 0.22)`, keep-out radius `0.08 + 0.025 = 0.105 m`): In a reproducible ablation under default `SolverConfig`—zeroing the midpoint residual slice in `_path_residual_vector` and marking `mid_raws` inactive so midpoint Jacobian rows are skipped—optimizing discrete nodes alone suffers chord sag and is rejected as `INFEASIBLE_CONFLICT` by segment subsampling: `straight_only` reaches max violation `2.5021e-03 > 1e-3` (`spout_clear_tall_vase`, `node_index=3`, `obj=1.0686e-05`), and multi-init (`detour_left_0.20`) reaches `2.4306e-03 > 1e-3` (`spout_clear_tall_vase`, `node_index=2`, `obj=1.0505e-05`; identical max violations for `segment_subsamples=2` and `4`). With segment-midpoint residuals enabled, both `straight_only` (objective `1.0550e-05`, `len=0.4459 m`, max residual `3.7786e-04`) and multi-init converge, while `detour_left_0.34` wins with a slightly lower objective (`1.0538e-05`) and smaller residual (`2.36e-04`, `min_body_dist=0.1070 m >= 0.105 m`); meanwhile, the sub-goal phase selects the elevated multi-start seed `selected_start_index=2`.
3. **`conflict-obstacle`**: The goal coincides with the keep-out disk center (keep-out radius `0.12 m`, alignment tolerance `0.01 m`). Measured symmetric residuals stall at `0.0550` on both constraints (matching the theoretical lower bound $(0.12 - 0.01)/2 = 0.0550$), returning `INFEASIBLE_CONFLICT` with `pose=None`.
4. **`conflict-contradiction`**: Left and right cup rims sit `0.35 m` apart (each with tolerance `0.012 m`), giving a theoretical minimum max-residual of $(0.35 - 0.024)/2 = 0.1630$; measured output yields `spout_at_right_cup=0.1632` and `spout_at_left_cup=0.1628`, cleanly rejecting with `pose=None`.
5. **`backtrack`**: A `0.04 m` minor slip (constraint value `0.02 <= bt_tol=0.03`) is absorbed by the hysteresis band without false backtracking; a `0.08 m` major slip (constraint value `0.06 > 0.03`) correctly backtracks to stage `0` and yields `DONE_NEEDS_INDEPENDENT_VERIFY` after re-grasping and re-aligning; repeated breaches exhaust budget `2` and latch into `ABORT_BACKTRACK_BUDGET`; injecting `NaN` immediately latches `UNKNOWN_STATE`.

## 4. Engineering Gap: 2D Educational Sandbox vs. Paper 3D ReKep \{#gap-vs-paper}

To prevent readers from mistaking this educational sandbox for a full reproduction of the original paper (Huang et al., CoRL 2024, [`arXiv:2409.01652`](https://arxiv.org/abs/2409.01652)), the table below contrasts every dimension of simplification and engineering gap:

| Dimension | This Repo's 2D `SE(2)` CPU-Only Sandbox | Original Paper's 3D `SE(3)` ReKep |
| :--- | :--- | :--- |
| **Spatial Degrees of Freedom** | Planar `SE(2)` (`x, y, theta`, 3 DoF) | Full 3D `SE(3)` (translation + rotation, 6 DoF) |
| **Keypoint Source & Tracking** | 5 manually defined 2D educational keypoints (no image input, no occlusion) | RGB-D + segmentation + DINOv2 feature proposal + online 3D keypoint tracking |
| **Constraint Generation** | Hard-coded Python builders (zero LLM/VLM calls) | VLM (e.g., GPT-4o) decomposes stages from keypoint-annotated images and writes Python cost functions |
| **Solver Stack** | Pure stdlib damped LM + central finite differences + deterministic multi-start / sinusoidal detour seeds | Global sampling exploration (Dual Annealing) + gradient local refinement (SLSQP) |
| **Trajectory Parameterization** | 10-segment polyline interior nodes + segment-midpoint anti-tunneling check | Continuous spline control-point path interpolation (with 3D collision cost and IK/self-collision bounds) |
| **Simulation & Hardware Base** | No physics engine; pure geometric algebra; no robot-arm drivers attached | OmniGibson simulation environment and real robot-arm closed-loop control |
| **Safety Isolation & Backtracking** | AST-audited zero-dependency / zero-`exec`, four-state pseudo-solution rejection, hysteresis & circuit-breaker monitor | Runtime must be wrapped in an OS-isolated sandbox, frame-age gates, and an independent verifier (see Ch. 6 §8) |
| **Benchmark Reporting Scope** | Reports only the 11 unit tests and 5 geometric scenario measurements in this repo | This repo **does not reproduce** and **does not quote** any paper success rates or latency numbers |

## 5. One-Command Reproduction and JSONL Export \{#reproduce}

```bash
cd codes/practices/robot-arm/rekep-constraint-sandbox

# 1. Run all 11 deterministic unit tests (including AST zero-dependency & no-exec/eval audit)
python3 -m unittest discover -s tests -v

# 2. Run all 5 experimental scenarios
python3 run_sandbox.py --experiment all

# 3. Export structured JSON for specific scenarios
python3 run_sandbox.py --experiment detour --json
python3 run_sandbox.py --experiment conflict-contradiction --json

# 4. Export full path nodes, optimizer iterations, and backtrack monitor JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/rekep_trace.jsonl
```

## 6. Related Reading and Next Steps \{#references}

- [6. Constraint-Based and Code-as-Policies Planning: Code as Policies, MOKA, and ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies) (§5.2 rigid attachment, §5.3 stage backtracking, and §8 safety guardrails)
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (frame-age gates, idempotency ledgers, `UNKNOWN_STATE` isolation, and independent verifier)
- [Bimanual Cooperative Impedance Control and Internal-Force Allocation Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox) (matching pure standard-library control & mechanics sandbox)
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
