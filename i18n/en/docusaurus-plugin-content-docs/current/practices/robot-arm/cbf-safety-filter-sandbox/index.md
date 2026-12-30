---
title: "Control Barrier Function (CBF-QP) Real-Time Safety Filter Sandbox"
sidebar_label: "CBF-QP safety filter sandbox"
sidebar_position: 4
displayed_sidebar: practicesRobotArmSidebar
description: "Pure Python 3 standard-library 2D point-mass Control Barrier Function (CBF-QP) real-time safety filter sandbox: disk obstacles & workspace box barriers, optional drift & actuator saturation, closed-form single-constraint projection & exact 2D active-set/vertex KKT solver, two-obstacle symmetric saddle deadlock detection, true infeasible fail-closed braking, and 12 deterministic unit tests."
---

# Control Barrier Function (CBF-QP) Real-Time Safety Filter Sandbox

In [RUA Chapter 8: Safety Alignment, Anti-Jailbreak Guardrails, and Control Barrier Functions](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails), we derived first-order CBF Lie-derivative conditions, minimum-norm CBF-QP safety filters, relative-degree-2 Higher-Order CBFs (HOCBF), and `fail-closed` wrapper contracts. Yet before wiring a safety filter onto a real robot, continuous-time equations alone rarely give crisp engineering answers to five concrete questions:

1. **Why does clipping a nominal velocity still penetrate an obstacle, while a first-order CBF-QP "steers around with minimal intervention"?** Under identical geometry and goal-reaching control, how is **forward invariance** of the safe superlevel set $h(x) \ge 0$ preserved tick by tick?
2. **What does the optimal solution of a small 2D multi-constraint CBF-QP actually look like?** How does it relate precisely to closed-form single-constraint half-space projection, `2×2` Cramer pairwise constraint intersections, and deterministic tie-breaking?
3. **How does the class-$\mathcal{K}$ parameter $\alpha$ trade off aggressiveness against safety margin?** Why does a smaller $\alpha$ intervene earlier with larger clearance, while an overly large $\alpha$ hugs the boundary and triggers sharper turns under discrete Euler stepping?
4. **Why can a memoryless local CBF-QP "legally get stuck" in front of a symmetric two-obstacle corridor?** How do you distinguish a symmetric saddle deadlock from normal goal settling or solver infeasibility without collisions or crashes?
5. **When does a CBF-QP genuinely return `infeasible`** (instead of always being satisfied by `u = (0, 0)`)? Under an external drift velocity $d$ combined with actuator amplitude saturation—or when the initial state already slightly violates $h(x) < 0$—why must the filter execute `fail-closed` emergency zeroing and latching rather than silently passing commands through?

To answer these questions concretely, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies; no GPU, NumPy, SciPy, OSQP, or JAX required) 2D point-mass end-effector CBF-QP real-time safety filter teaching sandbox in [`codes/practices/robot-arm/cbf-safety-filter-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/cbf-safety-filter-sandbox), complete with 5 core experiments, per-tick UTF-8 JSONL exports, and 12 deterministic `unittest` cases (including AST pure-stdlib and no-dynamic-execution audits).

:::danger[Pedagogical disclaimer & applicability boundaries]
- **Never misuse as a certified safety system**: This sandbox is built strictly for **educational intuition and deterministic unit-test verification**. It **cannot replace** certified safety controllers, safety PLCs, hardwired STO / SS1 functional-safety loops, formal ISO 10218-1/2:2025 risk assessments, or **high-DoF Operational Space Control Barrier Function (`OSCBF`) implementations** that account for rigid-body inertia matrices and relative-degree-2 dynamics.
- **Synthetic pedagogical parameters**: All disk obstacle radii, safety margins, workspace bounds, drift velocities $d$, class-$\mathcal{K}$ gains $\alpha$, and actuator limits in the code are **explicitly labeled synthetic teaching parameters** (not calibrated specs of any physical robot).
- **Physical drift boundary**: In the closed-loop drift experiment `infeasible_saturation`, latching `fail-closed` in software outputs `u_safe = (0.0, 0.0)` and halts simulation stepping; in a real physical system, however, zeroing a software velocity command **cannot automatically counteract external physical drift forces or gravity**, which must still be arrested by fail-safe mechanical brakes or hardware STO / SS1.
- **Honest verification scope**: All unit-test and scenario numbers reported below come verbatim from local **Python 3.14.5** (CPU-only) execution in this session. The plant is a 2D point-mass first-order velocity interface ($\dot{x} = d + u$) without multi-body dynamics, perception noise, or first-order actuator lag.
:::

## 1. Sandbox Positioning & Filter Architecture \{#architecture}

Following the strict finite-number validation and AST-audit conventions of [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox), this sandbox cleanly decouples "**Geometric barriers & exact 2D QP solver → 100 Hz forward-Euler closed-loop simulator & deadlock/latch monitor → One-command reproduction CLI → AST-audited unit tests**":

```mermaid
flowchart TB
    GOAL["Goal x_goal & proportional gain kp<br/>Nominal control u_nom = kp * (x_goal - x)"] --> VAL{"Strict input check<br/>Finite 2D vectors & alpha > 0?"}
    OBS["Disk barriers h_i(x) & 4-wall box bounds<br/>Optional drift d & actuator box U"] --> VAL
    VAL -->|"No (bool/NaN/Inf/bad length)"| FC["fail-closed emergency stop<br/>Return u_safe = (0, 0) & latch"]
    VAL -->|"Yes"| BAR{"All barriers h_i(x) >= 0?"}
    BAR -->|"No (initial OOB or penetrated)"| FC
    BAR -->|"Yes"| LIN["Build affine CBF & actuator constraints<br/>a_i^T u >= b_i normalized by ||a_i||"]
    LIN --> QP["Exact 2D active-set / vertex KKT solver<br/>0 active - 1-wall projection - 2 non-parallel pair"]
    QP --> FEAS{"Feasible & output finite, len == 2?"}
    FEAS -->|"No (drift+saturation conflict / empty set)"| FC
    FEAS -->|"Yes"| OUT["Emit minimum-norm u_safe<br/>(SAFE_NOMINAL / SAFE_FILTERED)"]
    OUT --> EUL["Forward Euler x_{k+1} = x_k + dt * (d + u_safe)<br/>Detect symmetric 2-obstacle saddle deadlock"]
    FC --> STOP["Latch FAIL_CLOSED_LATCHED<br/>Reset only via operator_ack is True & h >= 0"]
    EUL --> LOG["Per-tick JSONL trace export & summary"]
```

| Source file | Core responsibilities | Key functions / classes |
| :--- | :--- | :--- |
| `models.py` | Strict finite-number and 2D-vector validation (rejecting `bool`, `NaN`, `Inf`, strings, and bad lengths), disk and 4-wall box barriers, drift term $d$, closed-form single-constraint half-space projection, normalized exact 2D active-set / vertex-enumeration KKT solver, and high-level `fail-closed` wrapper | `require_finite_number`, `require_vec2`, `validate_control_output`, `CircleObstacle`, `WorkspaceBox2D`, `ActuatorBox2D`, `solve_single_cbf_qp`, `solve_multi_cbf_qp`, `filter_cbf_qp` |
| `simulator.py` | Default `dt_s = 0.01 s` (`100 Hz`) deterministic closed-loop 2D forward-Euler simulator; proportional nominal control, CBF on/off comparison, symmetric saddle deadlock detector, `fail-closed` latching with strict `operator_ack is True` reset, and UTF-8 JSONL export | `CBFSimConfig`, `SimTick`, `SimSummary`, `CBFPointMassSimulator`, `write_trace_jsonl` |
| `run_sandbox.py` | One-command CLI covering 5 core scenarios and parameter sweeps, supporting `--experiment`, `--json`, and `--trace-out` | `run_unfiltered_collision`, `run_single_cbf`, `run_multi_obstacle_deadlock`, `run_alpha_sweep`, `run_infeasible_saturation` |
| `tests/test_cbf_safety_filter.py` | 12 deterministic `unittest` cases (AST pure-stdlib & no-dynamic-exec audit, `<1e-12` single vs. multi solver match, $2\times 2$ Cramer vertex tie-breaking, Euler discrete invariance identity, deadlock & infeasible latching, bitwise determinism, and CLI exports) | `TestPureStdlibAndSecurity`, `TestInputValidationAndFailClosed`, `TestQPSolverMath`, `TestSimulatorScenarios`, `TestDeterminismAndCLI` |

### 1.1 Complementary Role Among In-Repo Safety Sandboxes \{#sandbox-comparison}

| Sandbox project | Modeled plant & rate | Core safety invariants | Connection to this sandbox |
| :--- | :---: | :--- | :--- |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` 1D human–robot approach/braking & analytical envelopes | SSM protective separation distance, PFL impact force/pressure, frame-age expiration & deceleration-violation latching | Answers "how large speed/distance and energy budgets should be"; this sandbox answers "how to project 2D control vectors tick by tick given a geometric safe set" |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` 3D tabletop pick-and-place MCP contracts | JSON-RPC tool contracts, idempotent ledger, rate-limit-exempt E-stop & `UNKNOWN_STATE` isolation | Handles upper-level agent tool calls and runtime isolation; this sandbox implements the L3 continuous filtering layer in [RUA Chapter 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#defense-in-depth-architecture) |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | 2D $\mathrm{SE}(2)$ path constraint optimization | Rigid attachment, damped LM anti-tunneling path planning, 4-state conflict rejection & bounded backtracking | Focuses on offline/stage-level geometric path optimization; this sandbox performs tick-by-tick online minimum-norm velocity filtering |
| **This sandbox `cbf-safety-filter-sandbox`** | **`100 Hz` 2D point-mass velocity-level CBF-QP** | **Squared-distance disk + box forward invariance, optional drift & saturation infeasible `fail-closed`, symmetric deadlock detection** | **Turns [RUA Chapter 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) continuous CBF-QP theory into zero-dependency verifiable code** |

## 2. Physical Intuition & Mathematical Derivation \{#math-derivation}

To avoid colliding with the `eq:cbf-*` equation labels in [RUA Chapter 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails), every equation in this section uses globally unique labels `eq:cbf-sf-*`.

### 2.1 2D Point-Mass Dynamics with Drift and Actuator Saturation \{#dynamics-and-barriers}

Consider a continuous-time first-order velocity-controlled end-effector reference point in a 2D workspace, where $x = [x_1, x_2]^\top \in \mathbb{R}^2$ is planar position, $u = [u_x, u_y]^\top \in \mathcal{U}$ is the velocity command subject to box actuator amplitude saturation, and $d = [d_x, d_y]^\top \in \mathbb{R}^2$ is an optional constant external drift / disturbance velocity (such as conveyor pull or an uncompensated bias):

$$
\begin{equation}\label{eq:cbf-sf-dynamics}
\dot{x} = d + u,
\qquad
u \in \mathcal{U} = [u_{x,\min},\, u_{x,\max}] \times [u_{y,\min},\, u_{y,\max}]
\end{equation}
$$

The sandbox constructs two families of smooth barrier functions (whose superlevel set $h_i(x) \ge 0$ defines the safe set):

$$
\begin{equation}\label{eq:cbf-sf-barriers}
\begin{aligned}
h_i^{\text{obs}}(x) &= \|x - c_i\|_2^2 - (R_i + m_i)^2, & \nabla h_i^{\text{obs}}(x) &= 2(x - c_i), \\
h_{\text{left}}(x) &= x_1 - x_{\min}, & \nabla h_{\text{left}} &= [+1,\, 0]^\top, \\
h_{\text{right}}(x) &= x_{\max} - x_1, & \nabla h_{\text{right}} &= [-1,\, 0]^\top, \\
h_{\text{bottom}}(x) &= x_2 - y_{\min}, & \nabla h_{\text{bottom}} &= [0,\, +1]^\top, \\
h_{\text{top}}(x) &= y_{\max} - x_2, & \nabla h_{\text{top}} &= [0,\, -1]^\top
\end{aligned}
\end{equation}
$$

Using the **squared-distance** barrier instead of $\|x - c_i\|_2 - (R_i + m_i)$ is deliberate: it is $C^\infty$ differentiable everywhere with a linear gradient, eliminating the square-root singularity at the disk center; furthermore, §2.3 shows that under forward-Euler stepping it carries an automatic non-negative curvature conservatism term.

Enforcing the first-order CBF condition $\dot{h}_i + \alpha h_i \ge 0$ along Equation $\eqref{eq:cbf-sf-dynamics}$ for any linear extended class-$\mathcal{K}$ parameter $\alpha > 0$ yields an affine half-space constraint $a_i^\top u \ge b_i$ in the control input $u$:

$$
\begin{equation}\label{eq:cbf-sf-halfspace}
\underbrace{\nabla h_i(x)^\top}_{a_i^\top}\,u
\;\ge\;
\underbrace{-\alpha\,h_i(x) - \nabla h_i(x)^\top d}_{b_i}
\end{equation}
$$

### 2.2 Closed-Form Single-Constraint Projection & Exact 2D Active-Set Solver \{#qp-solvers}

When only a single half-space constraint $a^\top u \ge b$ ($\|a\|_2 > 0$) is present without additional actuator bounds, the minimum-norm problem $\min_u \frac{1}{2}\|u - u_{\text{nom}}\|_2^2$ admits an exact closed-form Euclidean projection (`solve_single_cbf_qp`):

$$
\begin{equation}\label{eq:cbf-sf-single-qp}
u^* = \begin{cases}
u_{\text{nom}}, & a^\top u_{\text{nom}} \ge b \\[6pt]
u_{\text{nom}} + \dfrac{b - a^\top u_{\text{nom}}}{\|a\|_2^2}\,a, & a^\top u_{\text{nom}} < b
\end{cases}
\end{equation}
$$

When disk obstacles, all four workspace box boundaries, and all four actuator box bounds act together, the sandbox solves the strictly convex 2D quadratic program (`solve_multi_cbf_qp`):

$$
\begin{equation}\label{eq:cbf-sf-multi-qp}
u^* = \arg\min_{u \in \mathbb{R}^2}\; \frac{1}{2}\,\|u - u_{\text{nom}}\|_2^2
\qquad \text{s.t.}\qquad
\hat{a}_k^\top u \ge \hat{b}_k, \quad k = 1, \dots, M
\end{equation}
$$

Each nonzero constraint is pre-normalized by its normal norm: $\hat{a}_k = a_k / \|a_k\|_2$ and $\hat{b}_k = b_k / \|a_k\|_2$. This removes unit scaling mismatch between squared-distance disk gradients (proportional to distance from the disk center) and unit box normals, gives the feasibility tolerance `feas_tol` uniform velocity units (`m/s`), and ensures the pairwise determinant $\det = \hat{a}_{i,x}\hat{a}_{j,y} - \hat{a}_{i,y}\hat{a}_{j,x} = \sin\theta_{ij}$ directly measures the sine of the angle between constraint normals.

By the KKT conditions of a strictly convex 2D QP, the linear rank of active constraints at the unique global optimum $u^*$ can only be `0`, `1`, or `2`:

- **Rank 0** (zero active constraints): if nominal control $u_{\text{nom}}$ already satisfies every normalized constraint, return `SAFE_NOMINAL` directly;
- **Rank 1** (single-boundary projection): project $u_{\text{nom}}$ orthogonally onto each constraint boundary $\hat{a}_i^\top u = \hat{b}_i$ via Equation $\eqref{eq:cbf-sf-single-qp}$ and retain all feasible candidates;
- **Rank 2** (non-parallel boundary intersection): for every pair $(i, j)$ with $|\det| > \text{det\_tol}$, compute the exact $2 \times 2$ Cramer intersection:

$$
u_x = \frac{\hat{b}_i \hat{a}_{j,y} - \hat{a}_{i,y} \hat{b}_j}{\det},
\qquad
u_y = \frac{\hat{a}_{i,x} \hat{b}_j - \hat{b}_i \hat{a}_{j,x}}{\det}
$$

Among all finite candidates satisfying every constraint, the solver picks the one minimizing $\|u - u_{\text{nom}}\|_2^2$ with deterministic tie-breaking `(cost_bucket, len(seed_idx), sorted_names, u_x, u_y)`, and computes the KKT stationarity residual $\|(u^* - u_{\text{nom}}) - \sum_{r}\lambda_r \hat{a}_r\|_2$ ($\lambda_r \ge 0$). If any input is invalid, any initial $h_i(x) < 0$, the feasible candidate set is empty, or the output is non-finite or not length 2, the wrapper **always fails closed and returns `u_safe = (0.0, 0.0)`**.

### 2.3 Discrete-Time Forward-Euler Invariance Conditions \{#discrete-euler}

Continuous-time CBF theory assumes continuous input updates. Under a fixed-period $\Delta t$ digital control loop (forward Euler $x_{k+1} = x_k + \Delta t\,(d + u_k)$), the discrete recurrences of both barrier families must be checked explicitly:

1. **Linear workspace box boundaries** (constant normal $n$): with no second-order term, whenever $h(x_k) \ge 0$ and Equation $\eqref{eq:cbf-sf-halfspace}$ holds:

$$
\begin{equation}\label{eq:cbf-sf-euler-box}
h(x_{k+1}) = h(x_k) + \Delta t\,n^\top(d + u_k) \;\ge\; (1 - \alpha\,\Delta t)\,h(x_k)
\end{equation}
$$

Thus discrete forward invariance requires $\alpha\,\Delta t \le 1$. If $\alpha\,\Delta t > 1$, a single Euler step can overshoot outside a wall even when the continuous CBF inequality holds at every tick.

2. **Squared-distance disk complements** (convex quadratic barrier): expanding $h_i(x_k + \Delta t\,v_k)$ exactly (with $v_k = d + u_k$) yields:

$$
\begin{equation}\label{eq:cbf-sf-euler-disk}
h_i(x_{k+1})
= h_i(x_k) + \Delta t\,\nabla h_i(x_k)^\top v_k + \Delta t^2\,\|v_k\|_2^2
\;\ge\; (1 - \alpha\,\Delta t)\,h_i(x_k) + \Delta t^2\,\|v_k\|_2^2
\end{equation}
$$

With zero drift ($d = 0$), the extra $+\Delta t^2\,\|u_k\|_2^2 \ge 0$ is a strictly non-negative **curvature conservatism term**—because the exterior of a disk is convex, a tangential step only moves farther from the center. Whenever $\alpha\,\Delta t \le 1$ and the QP is feasible, Equation $\eqref{eq:cbf-sf-euler-disk}$ preserves $h_i(x_{k+1}) \ge 0$ unconditionally in exact arithmetic. Beware, however, that **unsquared signed distance** $\|x - c_i\|_2 - R_{\text{eff}}$, **concave boundaries** (such as confining a point *inside* a disk), and **systems with frame age or actuation delay** do not enjoy this free conservatism and still require geometric inflation margins.

### 2.4 Physical Mechanisms of Deadlock and True Infeasibility \{#deadlock-and-infeasibility}

- **Two-obstacle symmetric saddle deadlock** (feasible yet stalled): Place two inflated overlapping disks symmetrically about the $x$-axis at `(0.8, ±0.35)` ($R=0.25, m=0.12 \implies R_{\text{eff}}=0.37$). When the point mass approaches their boundary intersection along $y=0$ at $(0.8 - \sqrt{0.37^2 - 0.35^2},\, 0) = (0.68,\, 0.0)$, the displacement vectors are $x - c_i = (-0.12, \mp 0.35)$; by Equation $\eqref{eq:cbf-sf-barriers}$, the true squared-distance constraint gradient normals are $\nabla h_i(x) = 2(x - c_i) = (-0.24, \mp 0.70)$, and summing the two constraints at the intersection enforces $-0.48\,u_x \ge 0 \implies u_x \le 0$. Facing a forward nominal command $u_{\text{nom}} = (+v, 0)$, the unique optimal feasible control is the intersection vertex $u^* = (0, 0)$. As $h_i(t)$ approaches $0$ asymptotically while satisfying the lower bound $h_i(t) \ge h_i(0)e^{-\alpha t}$, the robot safely and legally stalls `0.9200 m` short of the goal. Throughout the run, `feasible = True` with zero collisions, yet the goal is never reached—a classic structural limitation of memoryless local CBF-QP filters that requires a higher-level global planner or symmetry-breaking perturbation.
- **Strict infeasibility from drift + saturation** (unsolvable, must `fail-closed`): When drift $d = 0$ and initial $h_i \ge 0$, the right-hand side of Equation $\eqref{eq:cbf-sf-halfspace}$ satisfies $-\alpha h_i \le 0$, so $u = (0, 0)$ is always feasible and true QP infeasibility is rarely exposed. Introducing rightward drift $d = (0.60, 0.0)\text{ m/s}$, right wall $x_{\max} = 1.0\text{ m}$, gain $\alpha = 2.0$, and actuator box $u_x \in [-0.40, +0.40]\text{ m/s}$ turns the right-wall CBF constraint into:

$$
-u_x \ge -2.0\,h_{\text{right}} + 0.60
\;\iff\;
u_x \le 2.0\,h_{\text{right}} - 0.60
$$

Whenever $h_{\text{right}} < (0.60 - 0.40)/2.0 = 0.10\text{ m}$ (i.e., $x_1 > 0.90\text{ m}$), the CBF demands a leftward retreat faster than the actuator's maximum reverse speed `-0.40 m/s`, making the feasible set strictly empty—even while the robot is still strictly inside the safe set (for example, `x = (0.95, 0.0)` with `h_right = 0.05 > 0`). The filter must immediately return `FAIL_CLOSED_INFEASIBLE` with `u_safe = (0.0, 0.0)` and latch a halt.

## 3. Measured Verification Results (CPU-Only) \{#experiments}

All outputs below were executed verbatim in `codes/practices/robot-arm/cbf-safety-filter-sandbox/` using **Python 3.14.5** (CPU-only, zero third-party dependencies).

### 3.1 Deterministic Unit Tests (12/12 Passing) \{#unit-tests}

Verbatim output from running `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_cbf_safety_filter.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths (test_cbf_safety_filter.TestInputValidationAndFailClosed.test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_cbf_safety_filter.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_discrete_euler_invariance_identity (test_cbf_safety_filter.TestQPSolverMath.test_discrete_euler_invariance_identity) ... ok
test_multi_constraint_vertex_cramer_and_deterministic_tie_break (test_cbf_safety_filter.TestQPSolverMath.test_multi_constraint_vertex_cramer_and_deterministic_tie_break) ... ok
test_single_cbf_closed_form_matches_multi_solver (test_cbf_safety_filter.TestQPSolverMath.test_single_cbf_closed_form_matches_multi_solver) ... ok
test_zero_constraints_and_actuator_clipping (test_cbf_safety_filter.TestQPSolverMath.test_zero_constraints_and_actuator_clipping) ... ok
test_alpha_sweep_monotonic_conservatism (test_cbf_safety_filter.TestSimulatorScenarios.test_alpha_sweep_monotonic_conservatism) ... ok
test_infeasible_drift_saturation_and_out_of_bounds_fail_closed (test_cbf_safety_filter.TestSimulatorScenarios.test_infeasible_drift_saturation_and_out_of_bounds_fail_closed) ... ok
test_multi_obstacle_symmetric_deadlock_detected (test_cbf_safety_filter.TestSimulatorScenarios.test_multi_obstacle_symmetric_deadlock_detected) ... ok
test_reset_requires_strict_bool_and_safe_state (test_cbf_safety_filter.TestSimulatorScenarios.test_reset_requires_strict_bool_and_safe_state) ... ok
test_unfiltered_collision_vs_single_cbf_invariance (test_cbf_safety_filter.TestSimulatorScenarios.test_unfiltered_collision_vs_single_cbf_invariance) ... ok

----------------------------------------------------------------------
Ran 12 tests in 1.551s

OK
```

### 3.2 Five Scenarios & Sensitivity Sweep Output \{#cli-results}

Verbatim standard output from running `python3 run_sandbox.py --experiment all`:

```text
=== CBF-QP Safety Filter Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: 2D point-mass velocity-level CBF-QP filter. CANNOT replace certified safety controllers, hardware STO/SS1 circuits, ISO 10218-1/2:2025 risk assessment, or full-dynamics high-DOF OSCBF implementations.

[unfiltered_collision] ticks=400 min_h=-0.0864 min_clr=-0.2400m collision=True goal_reached=True final_dist=0.0065m
[single_cbf] ticks=400 alpha=2.0 alpha*dt=0.020 min_h=0.0436 min_clr=0.0656m collision=False goal_reached=True goal_tick=308 int_ticks=129 fail_closed=0
[multi_obstacle_deadlock] min_h=0.0000 collision=False goal_reached=False deadlock=True tick=449 reason=symmetric_cbf_saddle final_x=(0.6800,0.0000) dist=0.9200m active=[obs_lower,obs_upper]
[alpha_sweep] a=0.5->tick0=0(h0=0.5536,min_h=0.1559,int=331,goal_t=431) | a=1.0->tick0=0(h0=0.5536,min_h=0.1171,int=158,goal_t=334) | a=2.0->tick0=0(h0=0.5536,min_h=0.0436,int=129,goal_t=308) | a=5.0->tick0=25(h0=0.2161,min_h=0.0044,int=87,goal_t=291) | a=10.0->tick0=39(h0=0.0817,min_h=0.0011,int=72,goal_t=290)
[infeasible:drift_sat] status=FAIL_CLOSED_INFEASIBLE h_right=0.0500 feasible=False u_safe=(0.0,0.0) reason=empty_feasible_set
[infeasible:init_oob]  status=FAIL_CLOSED_BARRIER_VIOLATED h_right=-0.0200 feasible=False u_safe=(0.0,0.0) reason=initial_barrier_violated:box_x_max
[infeasible:closed_lp] latched=True first_tick=55 min_h=0.0988 final_x=(0.9012,0.0000) halted=True reason=FAIL_CLOSED_INFEASIBLE:empty_feasible_set
```

### 3.3 Key Experimental Takeaways at a Glance \{#key-takeaways}

| Scenario | Key measured result | Engineering insight |
| :--- | :--- | :--- |
| **`unfiltered_collision`** | Actuator-clipped nominal control without CBF filtering: `min_h = -0.0864`, minimum clearance **`-0.2400 m`** (cuts straight through the disk), `collision = True` | Velocity saturation clipping alone cannot maintain spatial safe-set invariance |
| **`single_cbf`** | CBF enabled (`alpha = 2.0`, `alpha*dt = 0.020 <= 1`): `min_h = 0.0436`, minimum clearance **`0.0656 m`**, zero collisions, zero fail-closed events, goal reached at tick `308` | Minimum-norm projection curves smoothly along the obstacle tangent, balancing safety and task progress |
| **`multi_obstacle_deadlock`** | Two overlapping symmetric disks: `min_h = 0.0000` (zero penetration), `symmetric_cbf_saddle` flagged at tick `449`, stalled at `(0.6800, 0.0000)` (`0.9200 m` from goal) with `obs_lower` and `obs_upper` both active | Local CBF-QP guarantees "no collision" but not "liveness/goal reachability"; pair with global planning or symmetry breaking |
| **`alpha_sweep`** | Raising `alpha` from `0.5` to `10.0`: `min_h` drops monotonically (`0.1559 → 0.0011`), intervention ticks drop strictly (`331 → 72`), and goal-arrival tick decreases (`431 → 290`); `alpha = 0.5 / 1.0 / 2.0` begin intervening conservatively at `tick=0` (`h0 = 0.5536`), whereas `alpha = 5.0 / 10.0` delay until ticks `25 / 39` | Confirms the intuition of [`AlphaAdj` in RUA Chapter 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#alphaadj): smaller `alpha` is earlier and more conservative, larger `alpha` hugs closer and acts later—while respecting the `alpha*dt <= 1` upper bound |
| **`infeasible_saturation`** | Single-step drift conflict at `h_right = 0.0500 > 0` returns `FAIL_CLOSED_INFEASIBLE` with `(0.0, 0.0)`; slight boundary violation `h_right = -0.0200` returns `FAIL_CLOSED_BARRIER_VIOLATED`; closed-loop drift crosses the theoretical `x = 0.90` threshold at tick `55` (`final_x = 0.9012`, `min_h = 0.0988`) and immediately latches zero output | Drift + actuator saturation creates genuine QP infeasibility **inside the safe set**; never mask infeasibility with unmonitored slack variables—fail closed and hand off to hardware braking |

## 4. One-Command Reproduction & JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/robot-arm/cbf-safety-filter-sandbox

# 1. Run all 12 deterministic unit tests (incl. AST pure-stdlib & no-dynamic-exec audit)
python3 -m unittest discover -s tests -v

# 2. Run all 5 scenarios and the alpha sensitivity sweep
python3 run_sandbox.py --experiment all

# 3. Export structured JSON on demand (for CI assertions or plotting)
python3 run_sandbox.py --experiment single_cbf --json
python3 run_sandbox.py --experiment multi_obstacle_deadlock --json
python3 run_sandbox.py --experiment alpha_sweep --json
python3 run_sandbox.py --experiment infeasible_saturation --json

# 4. Export per-tick JSONL traces across all simulations
python3 run_sandbox.py --experiment all --trace-out outputs/cbf_trace.jsonl
```

## 5. Related Reading & Next Steps \{#references}

- [RUA Chapter 8: Safety Alignment, Anti-Jailbreak Guardrails, and Control Barrier Functions](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) (primary theory source: first-order CBF, slack-relaxed CBF-QP, relative-degree-2 HOCBF, `OSCBF / CBFpy`, `VLSA / AEGIS`, and `AlphaAdj`)
- [Controllers Chapter 9: Optimal Control and Motion-Gen Stack (Pinocchio / Crocoddyl / cuRobo)](/docs/foundations/controllers/optimal-control-and-motion-gen-stack#internal-links) (stepping from a 2D point mass to high-DoF dynamics stacks with rigid-body inertia matrices $M(q)$ and signed distance fields)
- [Hardware Chapter 2: Physical Safety Engineering and Fault-Tree Analysis](/docs/foundations/hardware/physical-safety-and-fault-trees#cross-links-and-refs) (defining the responsibility boundary between software CBFs and hardwired STO / SS1, ISO 13849-1 Cat 3 / PL d, and ISO 10218-1/2:2025)
- [Cobot Physical Safety Envelope and Collision Energy Sandbox](/docs/practices/robot-arm/safety-envelope-sandbox) (16 CPU-only unit tests: SSM protective separation distance, collision force/pressure & clamping, deceleration envelopes, and brake-lag drop)
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (25 CPU-only unit tests: MCP tool contracts, braking speed limits, and `UNKNOWN_STATE` isolation)
- [ReKep-Style 2D Relational Keypoint Constraint Optimization Sandbox](/docs/practices/robot-arm/rekep-constraint-sandbox) (11 CPU-only unit tests: $\mathrm{SE}(2)$ rigid attachment, damped LM anti-tunneling obstacle avoidance, and bounded backtracking)
- [Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)
