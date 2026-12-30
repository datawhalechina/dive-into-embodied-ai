---
title: "Pure-CPU Receding-Horizon MPC / MPPI Obstacle-Avoidance Trajectory-Tracking Sandbox"
sidebar_label: "MPC / MPPI Obstacle Sandbox"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "Pure Python 3 standard-library 2D differential-drive / unicycle receding-horizon trajectory planning and obstacle-avoidance sandbox: RK2 discrete integration, hard velocity and acceleration constraint projection, dynamic circular obstacle prediction, MPPI soft-minimum and elite-preserving CEM sampling controllers, bimodal-mean fallback, fail-closed safe stop with no feasible corridor, and H/λ/obstacle-speed ablations."
---

# Pure-CPU Receding-Horizon MPC / MPPI Obstacle-Avoidance Trajectory-Tracking Sandbox

In the previous chapter, [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder), we unpacked `nav2_mppi_controller::MPPIController`'s [Boltzmann soft-minimum update](/docs/practices/mobile-manipulation/navigation-basics/placeholder#planner-controller-selection), velocity smoother chain, and collision monitor. Without running closed-loop receding-horizon optimization yourself, however, it is easy to overlook four low-level details that govern whether obstacle avoidance succeeds or fails:

1. **Why can't you simply clamp output velocities after planning finishes?** If forward rollouts ignore acceleration ramps, the sampler overestimates instantaneous turning and braking authority, causing corner overshoot or wall grazing on physical hardware;
2. **What exact failure occurs when the prediction horizon $H$ is too short?** Facing a concave obstacle, a myopic greedy policy stares at the direction of shortest current Euclidean distance, walks straight into the pocket, and cannot see the payoff of detouring around the wing tips within a single planning window;
3. **How do you quantify the "aggressive jitter vs. sluggish smoothing" trade-off of the temperature parameter $\lambda$?** Visual inspection of curves alone is imprecise; combining Effective Sample Size (ESS) with angular-velocity total variation pinpoints the viable operating regime;
4. **When obstacles completely seal every corridor, what should a sampling controller output?** Blending colliding trajectories into a weighted mean or repeating the last stale command causes unprotected collisions; the controller must instead trigger a **fail-closed** safe braking stop and check whether bimodal averaging (left detour + right detour) cuts straight through the obstacle center.

To address these concretely, this lab delivers a **pure Python 3 standard-library** (zero third-party dependencies; no GPU, ROS 2, or Nav2 required) 2D unicycle / differential-drive receding-horizon planning and obstacle-avoidance sandbox in [`codes/practices/mobile-manipulation/mpc-nav-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/mpc-nav-sandbox), paired with 4 deterministic scenarios, 3 controllers (MPPI / CEM / greedy short-horizon baseline), 3 parameter ablations, and 14 deterministic `unittest` cases.

:::note[Pedagogical Simplification & Verification Boundary]
This sandbox is a **pure-CPU 2D kinematic pedagogical and regression-verification prototype** using rigid disk envelopes, static/constant-velocity linear circular obstacle prediction, and simplified cost weights. It **cannot replace** `nav2_mppi_controller::MPPIController`, Pinocchio / Crocoddyl whole-body dynamics solvers, real sensor noise and latency calibration, tire slip or full multi-rigid-body contact dynamics simulation, certified safety PLCs, or independent hardware E-Stop / STO loops.

All unit-test outputs, scenario metrics, and ablation numbers reported here are taken directly from real runs in this repository on **Python 3.14.5** (pure CPU), with zero unverified millisecond timings, real-robot trials, or external public benchmark numbers.
:::

---

## 1. Sandbox Module Layout and Closed-Loop Dataflow \{#architecture}

The sandbox follows the repository's flat zero-dependency `vln-topo-sandbox` convention (no `__init__.py` inside `tests/`, injecting `SANDBOX_DIR` onto `sys.path` so `unittest discover -s tests -v` runs directly inside the sandbox directory):

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>4 scenarios x 3 controllers + H/lambda/obstacle-speed ablations<br/>Deterministic JSON / JSONL CLI"]
    SC["scenarios.py<br/>Static & dynamic circular obstacle prediction<br/>ReferencePath arc-length projection + 4 deterministic scenarios"]
    CTRL["controllers.py<br/>MPPI / CEM / Greedy<br/>Bimodal fallback + fail-closed safe stop + closed-loop eval"]
    KIN["kinematics.py<br/>2D unicycle RK2 midpoint integration<br/>Hard velocity/acceleration projection & safe braking"]
    TEST["tests/test_mpc_nav_sandbox.py<br/>14 zero-dependency unit tests + AST security audit"]

    CLI --> SC
    CLI --> CTRL
    CTRL -->|"Lookahead reference trajectory & dynamic obstacle prediction"| SC
    CTRL -->|"Strictly constrained discrete forward rollouts"| KIN
    TEST -.->|"AST audit & full regression"| CLI
    TEST -.->|"Invariant verification"| KIN
    TEST -.->|"Behavior & ablation assertions"| CTRL
```

| File | Core Responsibility | Key Exported Interfaces |
| :--- | :--- | :--- |
| `kinematics.py` | 2D unicycle / differential-drive discrete RK2 integration, heading wrap, velocity-box and acceleration-ramp hard constraint projection, differential wheel-speed conversion, and trajectory invariant checking | `State2D`, `Control2D`, `ChassisLimits`, `project_control`, `safe_decelerate_control`, `step_unicycle`, `check_limits_invariant` |
| `scenarios.py` | Constant-velocity linear circular obstacle prediction, piecewise-linear reference path arc-length projection and lookahead sampling, and four scenarios (`nominal_track` / `dynamic_obstacle` / `short_horizon_trap` / `dead_end_stop`) | `Obstacle2D`, `Waypoint2D`, `ReferencePath`, `ScenarioSpec`, `get_scenario`, `EXPERIMENT_NAMES` |
| `controllers.py` | Fixed-seed MPPI (AR(1) correlated noise + closed-loop proportional detour seeds + feasible-set softmax), elite-preserving CEM, greedy short-horizon baseline, and closed-loop simulator | `CostWeights`, `evaluate_rollout`, `MPPIController`, `CEMController`, `GreedyShortHorizonController`, `run_episode` |
| `run_sandbox.py` | Deterministic CLI and three parameter-ablation summaries (no nondeterministic wall-clock timestamps, preserving bit-level JSON / JSONL consistency across runs) | `run_benchmark`, `main` |
| `tests/test_mpc_nav_sandbox.py` | AST zero-third-party-dependency and dangerous-call audit, rollout equivalence, closed-loop hard constraint invariants, detour/stop/ablation checks, and CLI export verification | `TestPureStdlibAndSecurity`, `TestKinematicsAndLimits`, `TestScenariosAndControllers`, `TestDeterminismAndCLI` |

---

## 2. Mathematical Model and Control Update Mechanism \{#math-model}

### 2.1 2D Unicycle Midpoint Discrete Integration and Hard Constraint Projection \{#kinematics-constraints}

Let the planning state be $\mathbf{x}_k = [x_k, y_k, \theta_k, v_k, \omega_k]^\top$, where $(x_k, y_k)$ is the world-frame position, $\theta_k \in (-\pi, \pi]$ is the normalized heading angle, and $(v_k, \omega_k)$ are the body linear and angular velocities actually executed at the previous step. Given a raw candidate command $\tilde{\mathbf{u}}_k = [\tilde{v}_k, \tilde{\omega}_k]^\top$, the previously executed command $\mathbf{u}_{k-1}$, and discrete period $\Delta t > 0$, **hard constraint projection** simultaneously enforces linear/angular velocity box limits and acceleration ramp limits:

$$
\begin{equation}\label{eq:mpcsb-constraints}
\begin{aligned}
v_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{v}_k,\, v_{\min},\, v_{\max}),\; v_{k-1} - a_{\mathrm{lin},\max}\Delta t,\; v_{k-1} + a_{\mathrm{lin},\max}\Delta t\Bigr), \\
\omega_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{\omega}_k,\, -\omega_{\max},\, \omega_{\max}),\; \omega_{k-1} - a_{\mathrm{ang},\max}\Delta t,\; \omega_{k-1} + a_{\mathrm{ang},\max}\Delta t\Bigr).
\end{aligned}
\end{equation}
$$

The admissible control input $(v_k, \omega_k)$ produced by Equation $\eqref{eq:mpcsb-constraints}$ is fed into **RK2 midpoint integration** (preserving turning-arc accuracy better than explicit Euler):

$$
\begin{equation}\label{eq:mpcsb-unicycle-rk2}
\begin{aligned}
\theta_{\mathrm{mid}} &= \theta_k + \frac{1}{2}\omega_k \Delta t, \\
x_{k+1} &= x_k + v_k \cos(\theta_{\mathrm{mid}})\,\Delta t, \\
y_{k+1} &= y_k + v_k \sin(\theta_{\mathrm{mid}})\,\Delta t, \\
\theta_{k+1} &= \operatorname{wrap}_{(-\pi,\pi]}\bigl(\theta_k + \omega_k \Delta t\bigr).
\end{aligned}
\end{equation}
$$

Because **every sampled rollout** is projected through Equation $\eqref{eq:mpcsb-constraints}$ before integration via Equation $\eqref{eq:mpcsb-unicycle-rk2}$, the future states seen inside the controller match the closed-loop actuator response strictly, eliminating "optimizer fantasy turns" beyond physical limits at the source. When a safe stop is triggered, `safe_decelerate_control` simply passes $\tilde{\mathbf{u}}_k = (0, 0)$ into the exact same projector, smoothly braking to zero speed along the maximum allowed deceleration.

For a differential-drive base with wheelbase $L$, left and right wheel linear speeds are converted via `compute_wheel_speeds` as $v_{\mathrm{left}} = v - \tfrac{1}{2}\omega L$ and $v_{\mathrm{right}} = v + \tfrac{1}{2}\omega L$.

### 2.2 Dynamic Obstacle Prediction and Rollout Cost Functional \{#cost-function}

The center of the $i$-th circular obstacle at future time $t_k = t_0 + k\Delta t$ is predicted by a constant-velocity linear model as $(x_{o,i}(t_k), y_{o,i}(t_k)) = (x_{o,i,0} + v_{x,i} t_k,\, y_{o,i,0} + v_{y,i} t_k)$. The **signed clearance margin** between the robot disk (radius $r_{\mathrm{robot}}$) and the obstacles is defined as:

$$
\begin{equation}\label{eq:mpcsb-obs-clearance}
c_{k,i} = \sqrt{\bigl(x_k - x_{o,i}(t_k)\bigr)^2 + \bigl(y_k - y_{o,i}(t_k)\bigr)^2} - \bigl(r_{o,i} + r_{\mathrm{robot}}\bigr),
\qquad
c_k = \min_i c_{k,i}.
\end{equation}
$$

$c_k \le 0$ indicates a collision (marking the candidate trajectory infeasible); when $0 < c_k < d_{\mathrm{safe}}$, an exponential soft repulsion term sharing the same mathematical form as [Nav2 exponential inflation cost](/docs/practices/mobile-manipulation/navigation-basics/placeholder#inflation-math) is applied. For a candidate control sequence of length $H$, the cumulative cost is:

$$
\begin{equation}\label{eq:mpcsb-rollout-cost}
\begin{aligned}
S\!\left(\mathbf{u}_{0:H-1}\right) &= \sum_{k=1}^{H} \Bigl[
w_{\mathrm{pos}}\,\|\mathbf{p}_k - \mathbf{p}_k^*\|_2^2
+ w_{\theta}\,\Delta\theta_k^2
+ w_{\mathrm{goal}}\,\|\mathbf{p}_k - \mathbf{p}_g\|_2
+ \ell_{\mathrm{obs}}(c_k) \\
&\qquad + w_v(v_k - v_{\mathrm{ref}})^2
+ w_\omega\omega_k^2
+ w_{\Delta v}(v_k - v_{k-1})^2
+ w_{\Delta\omega}(\omega_k - \omega_{k-1})^2
+ w_{\mathrm{rev}}\,\min(v_k, 0)^2
\Bigr] \\
&\quad + w_{T,\mathrm{pos}}\,\|\mathbf{p}_H - \mathbf{p}_H^*\|_2^2
+ w_{T,\mathrm{goal}}\,\|\mathbf{p}_H - \mathbf{p}_g\|_2.
\end{aligned}
\end{equation}
$$

In Equation $\eqref{eq:mpcsb-rollout-cost}$, the obstacle term $\ell_{\mathrm{obs}}(c_k)$ equals $w_{\mathrm{coll}}(1 + |c_k|)$ ($w_{\mathrm{coll}} = 10^4$) when Equation $\eqref{eq:mpcsb-obs-clearance}$ gives $c_k \le 0$, $w_{\mathrm{obs}}\exp(-\alpha_{\mathrm{obs}} c_k)$ when $0 < c_k < d_{\mathrm{safe}}$, and $0$ otherwise.

| Symbol | Meaning | Default / Example Value |
| :--- | :--- | :--- |
| $H$ | Receding prediction horizon steps (total prediction duration $H\Delta t$) | Scenario defaults `18` / `20` / `28` (`greedy` hard cap `4`) |
| $\Delta t$ | Discrete simulation and control period | `0.1 s` |
| $r_{\mathrm{robot}}$ | Equivalent robot disk radius | `0.25 m` |
| $w_{\mathrm{pos}}, w_{T,\mathrm{pos}}$ | Stage and terminal reference-path position tracking weights | `0.22`, `0.8` |
| $w_{\mathrm{goal}}, w_{T,\mathrm{goal}}$ | Stage and terminal Euclidean goal-attraction weights | `1.2`, `42.0` |
| $w_{\theta}$ | Heading error weight | `0.06` |
| $w_{\mathrm{obs}}, \alpha_{\mathrm{obs}}, w_{\mathrm{coll}}$ | Soft inflation repulsion magnitude, decay factor, and hard collision penalty | `12.0`, `6.0`, `1.0e4` |
| $w_v, w_\omega, w_{\Delta v}, w_{\Delta\omega}, w_{\mathrm{rev}}$ | Speed tracking, angular-rate energy, control-difference smoothing, and reverse penalty | `0.85`, `0.10`, `1.1`, `0.50`, `1.8` |

### 2.3 AR(1) Correlated Noise, MPPI Feasible-Set Soft-Minimum, and Elite-Preserving CEM \{#sampling-controllers}

Under discrete pure white-noise perturbations, angular velocities across adjacent steps cancel out in sign, keeping long-horizon rollouts jittering narrowly around the nominal line instead of sweeping wide arcs around broad obstacles. Both MPPI and CEM therefore use **AR(1) temporally correlated Gaussian perturbations** (default correlation coefficient $\rho = 0.65$):

$$
\begin{equation}\label{eq:mpcsb-ar1-noise}
\boldsymbol{\epsilon}_k = \rho\,\boldsymbol{\epsilon}_{k-1} + \sqrt{1 - \rho^2}\,\operatorname{diag}(\sigma_v, \sigma_\omega)\,\mathbf{z}_k,
\qquad
\mathbf{z}_k \sim \mathcal{N}(\mathbf{0}, \mathbf{I}_2).
\end{equation}
$$

Furthermore (since Equation $\eqref{eq:mpcsb-ar1-noise}$ only generates local continuous perturbations), to ensure both left and right detour modes inside a symmetric concave pocket are evaluated fairly without relying on lucky initial headings, the first-round candidate pool also injects several **closed-loop proportional heading detour seeds** (lateral detours deflected $\pm 90^\circ$ relative to the goal direction, slight reverse-then-sidestep escapes, medium-arc obstacle bypasses, and in-place braking sequences).

In **MPPI**, all colliding trajectories are discarded first (leaving the feasible candidate set $\mathcal{F}$), and Boltzmann / softmax weights together with the **Effective Sample Size (ESS)** are computed strictly over $\mathcal{F}$:

$$
\begin{equation}\label{eq:mpcsb-mppi-weights}
w_j = \frac{\exp\!\left(-\frac{S_j - S_{\min}}{\lambda}\right)}{\sum_{m \in \mathcal{F}} \exp\!\left(-\frac{S_m - S_{\min}}{\lambda}\right)},
\qquad
\mathbf{u}_k^{\mathrm{blend}} = \sum_{j \in \mathcal{F}} w_j\,\mathbf{u}_k^{(j)},
\qquad
\mathrm{ESS} = \frac{1}{\sum_{j \in \mathcal{F}} w_j^2}.
\end{equation}
$$

In Equation $\eqref{eq:mpcsb-mppi-weights}$, $\mathrm{ESS} \in [1, |\mathcal{F}|]$ directly measures how concentrated the weighted average is: lower $\lambda$ drives $\mathrm{ESS} \to 1$ (near winner-take-all), while higher $\lambda$ drives $\mathrm{ESS} \to |\mathcal{F}|$ (near uniform averaging).

:::warning[Classic MPPI Bimodal-Mean Collision Trap and Fallback]
Even when every feasible sample safely clears an obstacle, if left-side and right-side detours receive comparable costs, their convex blend $\mathbf{u}^{\mathrm{blend}}$ can still **drive straight through the obstacle center**. `MPPIController` therefore re-rolls out $\mathbf{u}^{\mathrm{blend}}$ for verification before issuing an output: whenever the blended sequence enters collision (or scores markedly worse than the best feasible sample), it immediately falls back to the lowest-cost feasible sample and records `bimodal_fallback = True` (which actually triggers `1` time in the measured `short_horizon_trap` run below).
:::

In **CEM**, starting from a warm-start mean sequence, the solver runs $I = 3$ iterative sampling rounds, selecting the top $M$ (default ~20%) lowest-cost elite sequences $\mathcal{E}$ each round and updating the Gaussian distribution with momentum $\alpha_{\mathrm{cem}} = 0.7$:

$$
\begin{equation}\label{eq:mpcsb-cem-update}
\boldsymbol{\mu}_k \leftarrow \alpha_{\mathrm{cem}}\,\frac{1}{|\mathcal{E}|}\sum_{e \in \mathcal{E}} \mathbf{u}_k^{(e)} + (1 - \alpha_{\mathrm{cem}})\,\boldsymbol{\mu}_k,
\qquad
\boldsymbol{\sigma}_k \leftarrow \operatorname{clip}\!\left(\operatorname{std}_{e \in \mathcal{E}}\bigl(\mathbf{u}_k^{(e)}\bigr),\; \boldsymbol{\sigma}_{\min},\; \boldsymbol{\sigma}_{\max}\right).
\end{equation}
$$

Because a classic unimodal Gaussian elite mean can similarly average left and right modes into a U-shaped pocket, this implementation applies **elite preservation** after Equation $\eqref{eq:mpcsb-cem-update}$: if the updated mean $\boldsymbol{\mu}$ collides or has higher cost than the globally best feasible elite, it falls back directly to executing that best feasible elite.

### 2.4 `fail-closed` Safe-Stop State Machine \{#fail-closed}

```mermaid
flowchart TD
    OBS["Read state x_t & obstacle predictions"] --> VAL{"Are state & time finite<br/>(no NaN / Inf)?"}
    VAL -->|"No"| FC_IN["FAIL_CLOSED_INVALID_INPUT<br/>Output (0, 0) immediately"]
    VAL -->|"Yes"| ROLL["Constrained sampling rollouts + cost & collision eval"]
    ROLL --> FEAS{"Feasible trajectories |F| > 0?"}
    FEAS -->|"No (corridor instantaneously sealed)"| FC_STOP["SAFE_STOP_NO_CORRIDOR<br/>Decelerate smoothly within acceleration envelope"]
    FEAS -->|"Yes"| BLEND["MPPI/CEM blending & re-rollout check<br/>(triggers bimodal_fallback on collision)"]
    BLEND --> PROG{"Prolonged zero progress & low speed?"}
    PROG -->|"Yes (unreachable scenario)"| FC_STOP2["SAFE_STOP_NO_CORRIDOR<br/>Brake smoothly to (0.0, 0.0)"]
    PROG -->|"Yes (reachable scenario in local min)"| STALL["STALLED_LOCAL_MIN<br/>Brake smoothly and mark failure"]
    PROG -->|"No"| EXEC["Execute u_0 and advance RK2 state"]
```

---

## 3. Four Deterministic Scenarios and Baseline Controllers \{#scenarios}

| Scenario Name | Reachable | Obstacle & Geometry Layout | Core Capability Tested |
| :--- | :---: | :--- | :--- |
| `nominal_track` | Reachable | Piecewise-smooth lane-change track (`(0,0) → (2.5,0) → (5.0,1.0) → (7.8,1.0)`) + 2 staggered static pillars | Baseline tracking accuracy (`mean_cte`), smoothness, and velocity/acceleration hard-constraint invariants |
| `dynamic_obstacle` | Reachable | Straight corridor + 1 constant-velocity crossing dynamic obstacle (`x0=4.0, y0=-1.92, vy=0.32 m/s, r=0.42 m`) + upper/lower guardrails | Lookahead time-aligned predictive avoidance and clearance margin comparison vs. myopic baseline |
| `short_horizon_trap` | Reachable | Concave U-shaped barrier directly ahead at `x=3.15` (`y ∈ [-0.66, +0.66]`), with wing tips curving slightly back toward oncoming traffic | Reproducing myopic baseline / short-$H$ local-minimum traps vs. long-horizon MPPI / CEM detour escape |
| `dead_end_stop` | Unreachable | Closed dead-end fully encircled by overlapping circular obstacles around the start pose (no gap wider than $2r_{\mathrm{robot}}$) | **Fail-closed** safe stop with no feasible corridor, zero collisions, and complete final standstill (`0.0, 0.0`) |

The three controllers are: **`mppi`** (`batch_size = 84`, default `λ = 1.2`), **`cem`** (`batch_size = 64`, `iterations = 3`, `elite_frac = 0.2`, `alpha = 0.7`), and **`greedy`** (fixed short-horizon cap `H <= 4`, discrete 4×7 constant-velocity fan grid).

---

## 4. Measured Verification Results: Pure CPU · Python 3.14.5 \{#experiments}

All commands below were executed verbatim inside `codes/practices/mobile-manipulation/mpc-nav-sandbox/` with zero external dependencies.

### 4.1 Deterministic Unit Tests \{#unit-tests}

Actual output of `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_json_jsonl_export (test_mpc_nav_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_json_jsonl_export) ... ok
test_angle_wrap_and_input_validation (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_angle_wrap_and_input_validation) ... ok
test_closed_loop_limits_invariant_across_all_scenarios (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_closed_loop_limits_invariant_across_all_scenarios) ... ok
test_fast_rollout_matches_reference_unicycle_rollout (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_fast_rollout_matches_reference_unicycle_rollout) ... ok
test_velocity_and_acceleration_projection_and_wheel_speeds (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_velocity_and_acceleration_projection_and_wheel_speeds) ... ok
test_zero_third_party_dependencies_and_no_dangerous_calls (test_mpc_nav_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dangerous_calls) ... ok
test_dead_end_stop_fail_closed_zero_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dead_end_stop_fail_closed_zero_collision) ... ok
test_dynamic_obstacle_avoidance_clearance (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dynamic_obstacle_avoidance_clearance) ... ok
test_horizon_ablation_phase_transition (test_mpc_nav_sandbox.TestScenariosAndControllers.test_horizon_ablation_phase_transition) ... ok
test_instant_fail_closed_on_zero_corridor_and_nan_state (test_mpc_nav_sandbox.TestScenariosAndControllers.test_instant_fail_closed_on_zero_corridor_and_nan_state) ... ok
test_nominal_track_reaches_goal_without_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_nominal_track_reaches_goal_without_collision) ... ok
test_obstacle_speed_ablation_effect (test_mpc_nav_sandbox.TestScenariosAndControllers.test_obstacle_speed_ablation_effect) ... ok
test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes (test_mpc_nav_sandbox.TestScenariosAndControllers.test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes) ... ok
test_temperature_ablation_ess_monotonicity (test_mpc_nav_sandbox.TestScenariosAndControllers.test_temperature_ablation_ess_monotonicity) ... ok

----------------------------------------------------------------------
Ran 14 tests in 23.206s

OK
```

### 4.2 Full Experiment Matrix and Three Parameter Ablations \{#ablation-results}

Verbatim output from `python3 run_sandbox.py --experiment all`:

```text
=== Episode Matrix ===
scenario           | ctrl   | H  | goal  | coll  | safe_stop | stop_reason           | steps | path_m | min_clr_m | mean_cte | lim_ok | bimod
-------------------+--------+----+-------+-------+-----------+-----------------------+-------+--------+-----------+----------+--------+------
nominal_track      | mppi   | 18 | True  | False | False     | GOAL_REACHED          | 101   | 7.5844 | 0.5002    | 0.1038   | True   | 0    
nominal_track      | cem    | 18 | True  | False | False     | GOAL_REACHED          | 99    | 7.5608 | 0.4369    | 0.1392   | True   | 0    
nominal_track      | greedy | 4  | True  | False | False     | GOAL_REACHED          | 119   | 7.59   | 0.5138    | 0.1541   | True   | 0    
dynamic_obstacle   | mppi   | 20 | True  | False | False     | GOAL_REACHED          | 110   | 8.2008 | 0.4264    | 0.4414   | True   | 0    
dynamic_obstacle   | cem    | 20 | True  | False | False     | GOAL_REACHED          | 109   | 8.2164 | 0.436     | 0.4112   | True   | 0    
dynamic_obstacle   | greedy | 4  | True  | False | False     | GOAL_REACHED          | 145   | 7.8523 | 0.2111    | 0.1614   | True   | 0    
short_horizon_trap | mppi   | 28 | True  | False | False     | GOAL_REACHED          | 97    | 7.6473 | 0.3246    | 0.6303   | True   | 1    
short_horizon_trap | cem    | 28 | True  | False | False     | GOAL_REACHED          | 99    | 7.8058 | 0.3109    | 0.6027   | True   | 0    
short_horizon_trap | greedy | 4  | False | False | False     | STALLED_LOCAL_MIN     | 75    | 2.2086 | 0.3514    | 0.0      | True   | 0    
dead_end_stop      | mppi   | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 52    | 0.9554 | 0.3907    | 0.0619   | True   | 0    
dead_end_stop      | cem    | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 49    | 0.973  | 0.3793    | 0.0548   | True   | 0    
dead_end_stop      | greedy | 4  | False | False | True      | SAFE_STOP_NO_CORRIDOR | 38    | 0.897  | 0.403     | 0.0      | True   | 0    

=== Ablation: horizon_sweep_short_horizon_trap ===
H  | goal  | coll  | stop_reason       | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
---+-------+-------+-------------------+-------+--------+-----------+----------+----------+---------
4  | False | False | STALLED_LOCAL_MIN | 72    | 2.4274 | 0.188     | 0.0144   | 52.062   | 0.0396  
8  | False | False | STALLED_LOCAL_MIN | 71    | 2.3686 | 0.324     | 0.0154   | 21.559   | 0.0592  
14 | False | False | STALLED_LOCAL_MIN | 77    | 2.3592 | 0.3285    | 0.0694   | 9.567    | 0.0831  
22 | False | False | STALLED_LOCAL_MIN | 73    | 2.306  | 0.3273    | 0.0264   | 2.92     | 0.1048  
28 | True  | False | GOAL_REACHED      | 97    | 7.6473 | 0.3246    | 0.6303   | 1.673    | 0.1759  

=== Ablation: temperature_sweep_nominal_track ===
lambda | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
-------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.15   | True | False | GOAL_REACHED | 100   | 7.5704 | 0.5795    | 0.1337   | 1.086    | 0.1385  
0.6    | True | False | GOAL_REACHED | 100   | 7.5757 | 0.5124    | 0.125    | 1.531    | 0.1075  
1.5    | True | False | GOAL_REACHED | 102   | 7.596  | 0.5124    | 0.1024   | 4.897    | 0.0963  
5.0    | True | False | GOAL_REACHED | 106   | 7.547  | 0.5414    | 0.1041   | 24.31    | 0.0449  
20.0   | True | False | GOAL_REACHED | 104   | 7.683  | 0.5338    | 0.0832   | 66.599   | 0.1976  

=== Ablation: obstacle_speed_sweep_dynamic_obstacle ===
obs_v | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.0   | True | False | GOAL_REACHED | 103   | 7.7109 | 1.2142    | 0.0572   | 2.759    | 0.102   
0.25  | True | False | GOAL_REACHED | 106   | 7.9053 | 0.4367    | 0.2367   | 2.389    | 0.1146  
0.32  | True | False | GOAL_REACHED | 110   | 8.2008 | 0.4264    | 0.4414   | 2.405    | 0.1099  
0.45  | True | False | GOAL_REACHED | 107   | 7.8922 | 0.437     | 0.287    | 2.61     | 0.1111  
```

Key quantitative findings:

- **Full hard-constraint invariant**: All 12 episodes in the main matrix pass `lim_ok = True` with `0` collisions; under `dead_end_stop`, all three controllers stop safely with `SAFE_STOP_NO_CORRIDOR` (`min_clr_m >= 0.3793 m`, with MPPI reaching measured terminal velocities `final_speed_v = 0.0` and `final_speed_omega = 0.0`).
- **Dynamic obstacle lookahead payoff**: In `dynamic_obstacle`, MPPI / CEM reach the goal in `110` / `109` steps while preserving `0.4264 m` / `0.4360 m` clearance; lacking time-unrolled prediction, `greedy` closes to `0.2111 m` (halving clearance) and takes `35–36` extra steps.
- **Horizon $H$ phase-transition effect**: In `short_horizon_trap`, `greedy` (`H = 4`) and MPPI with `H ∈ {4, 8, 14, 22}` all stall in front of the concave barrier (`STALLED_LOCAL_MIN`); only at **`H = 28`** (a `2.8 s` lookahead long enough to clear the wing tips and see Euclidean goal distance decrease) does a phase transition occur (`GOAL_REACHED` in `97` steps), cleanly catching and resolving `1` bimodal-mean collision fallback along the way (`bimod = 1`, with `run_sandbox.py --experiment short_horizon_trap --controller mppi --no-ablations --json` measuring `final_goal_dist_m = 0.3978`, `max_lin_accel = 1.5`, and `max_ang_accel = 3.6`).
- **Temperature $\lambda$ ESS vs. smoothness U-shaped trade-off**: On `nominal_track`, as $\lambda$ increases from `0.15` to `20.0`, `mean_ess` rises strictly monotonically (`1.086 → 1.531 → 4.897 → 24.31 → 66.599`); angular-velocity total variation `tv_omega` first drops from aggressive `0.1385` to a sweet spot of `0.0449` (`λ = 5.0`), then rebounds to `0.1976` at over-smoothed `λ = 20.0` due to sluggish lag triggering late corrections.
- **Dynamic obstacle crossing-speed ablation**: At `obs_v = 0.0` (obstacle parked outside the lane), `min_clr_m = 1.2142 m` and `mean_cte = 0.0572 m`; at `obs_v = 0.32 m/s`, where the obstacle intercepts the robot's arrival at `x = 4.0`, detour amplitude peaks (`path_m = 8.2008 m`, `mean_cte = 0.4414 m`, `min_clr_m = 0.4264 m`); raising speed further to `0.45 m/s` lets the obstacle cross ahead of the intersection, reducing detour amplitude and path length accordingly.

---

## 5. One-Command Reproduction and JSONL Trace Export \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/mpc-nav-sandbox

# 1. Run all 14 deterministic unit tests (including AST security & zero-third-party-dep audit)
python3 -m unittest discover -s tests -v

# 2. Run all 4 scenarios x 3 controllers plus H / lambda / obstacle-speed ablations
python3 run_sandbox.py --experiment all

# 3. Export deterministic JSON and per-step JSONL trace for a single episode
python3 run_sandbox.py --experiment short_horizon_trap --controller mppi \
  --seed 42 --horizon 28 --temperature 1.2 --no-ablations --json \
  --trace-out outputs/trap_mppi.jsonl

# 4. Override dynamic obstacle crossing speed and inspect clearance changes
python3 run_sandbox.py --experiment dynamic_obstacle --controller mppi \
  --obstacle-speed 0.32
```

---

## 6. Bidirectional Links and Further Reading \{#references}

- **Nav2 engineering main chapter**: [Mapping & Autonomous Navigation Lab (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (compare `Costmap 2D` exponential inflation math and `nav2_mppi_controller::MPPIController` YAML tuning skeletons)
- **Control theory track**: [5. MPC](/docs/foundations/controllers/mpc) (receding-horizon optimization and smoothing penalties) · [9. Optimal control & motion-gen stack](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (contrast Pinocchio / Crocoddyl multi-contact FDDP and NVIDIA cuRobo GPU-parallel collision-free motion generation)
- **Sibling pure-CPU sandbox**: [Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) (high-level discrete topological planning + cycle guardrails, pairing naturally above this sandbox's low-level continuous trajectory tracking)
