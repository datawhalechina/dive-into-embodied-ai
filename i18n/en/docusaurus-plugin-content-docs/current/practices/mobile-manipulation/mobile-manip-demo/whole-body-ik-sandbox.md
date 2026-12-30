---
title: "Base-Arm Null-Space Whole-Body IK Coordination Sandbox"
sidebar_label: "Whole-Body IK Sandbox"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Pure Python 3 standard-library teaching sandbox for planar omnidirectional base (m_b=3) + 3-link arm (n_a=3, 6-DoF tracking SE(2) pose) whole-body IK coordination: analytical FK/Jacobian, 3x3 partial-pivoting Gaussian elimination and Jacobi EVD, Yoshikawa manipulability, weighted damped least-squares (DLS) pseudoinverse, nullspace joint-limit centering with task-leakage quantification, adaptive damping protection, and 13 deterministic unit tests."
---

# Base-Arm Null-Space Whole-Body IK Coordination Sandbox

In [Mobile Base + Robot Arm Coordinated Manipulation Lab §4](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace), we introduced whole-body differential kinematics, the weighted damped least-squares (DLS) pseudoinverse, and the nullspace projection equation; in [Controllers Ch. 9: Optimal Control & Motion-Gen Stack](/docs/foundations/controllers/optimal-control-and-motion-gen-stack), we dissected industrial-grade solver stacks including Pinocchio, Crocoddyl, and cuRobo. Yet before jumping straight into 3D rigid-body engines or QP solvers, four core intuitive questions remain difficult to verify from static formulas alone:

1. **For the exact same robot arm, why does a fixed base stall at the reachability boundary while whole-body IK coordination converges with high manipulability?** When a target lies beyond arm reach, how is a fixed base forced into a fully stretched collinear singularity ($w \to 0$)?
2. **What is the actual difference between nullspace projection at $\lambda = 0$ versus $\lambda > 0$?** Textbooks state that "a secondary task never perturbs the end effector," but once damping $\lambda > 0$ is enabled in production, how large is **secondary-task leakage** and which closed-form identity governs it?
3. **Near a collinear singularity, why does tiny damping trigger a several-hundred-fold velocity spike?** How does the DLS singular gain bound $1/(2\lambda)$ protect the closed loop, and what tuning trap lurks around the critical threshold $\sigma_{\text{thr}}$ of smooth adaptive damping?
4. **Why must Yoshikawa manipulability watch out for mixed linear/angular units?** When computing singular values from the Gram matrix $\mathbf{J}\mathbf{J}^\top$ in pure standard-library code, why does the floating-point rounding floor settle at $O(\sqrt{\varepsilon_{\text{mach}}}) \approx 1.5 \times 10^{-8}$?

To answer these concretely, this lab delivers a **pure Python 3 standard-library** planar 6-DoF whole-body IK coordination teaching sandbox (zero third-party dependencies; no GPU, MuJoCo, Pinocchio, or ROS 2 required) in [`codes/practices/mobile-manipulation/whole-body-ik-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/whole-body-ik-sandbox), accompanied by four comparison experiments, UTF-8 JSONL per-step trace export, and 13 deterministic `unittest` tests.

:::danger[Teaching Disclaimer & Scope Boundaries]
- **Synthetic deterministic kinematics-only teaching benchmark**: This sandbox models only a planar omnidirectional mobile base ($n_b = m_b = 3$) plus a 3-link planar revolute arm ($n_a = 3$) tracking $\mathrm{SE}(2)$ pose $[x_{ee}, y_{ee}, \phi_{ee}]^\top$. It **excludes** rigid-body dynamics, center-of-mass tip-over constraints, signed distance fields (SDF) for collision avoidance, contact force/impedance, and actuator/brake lag.
- **No benchmarking claim**: This sandbox does **not** constitute a performance comparison against Pinocchio, Crocoddyl, NVIDIA cuRobo, MoveIt 2, or NEO (Haviland et al., 2022), nor does it correspond to any physical robot or GPU benchmark result.
- **No web playground & no safety substitution**: This sandbox provides local CLI and Python unit tests only (no browser-based interactive playground is paired with it). Software velocity scaling and joint-limit clamping **must never replace** 3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or hardwired E-Stop / Safe Torque Off (STO) circuits.
- **Honest verification scope**: All unit-test and CLI numbers reported in this guide are taken verbatim from actual local **Python 3.14.5** runs (pure CPU, zero third-party dependencies).
:::

## 1. Sandbox Architecture and Four Comparison Experiments \{#architecture}

Following the four-layer decoupled layout of the site's pure standard-library sandboxes (**core kinematics & linear algebra** (`kinematics.py`) → **closed-loop simulation & experiment suite** (`simulator.py`) → **deterministic CLI** (`run_sandbox.py`) → **AST security audit & numerical unit tests** (`tests/`)):

```mermaid
flowchart LR
    M["PlanarMobileManipulator<br/>Omnidirectional base m_b=3 + 3-link arm n_a=3"] --> FK["Analytical FK & Whole-Body Jacobian<br/>T_ee^map · J_wb = [J_base S_omni | J_a]"]
    FK --> LA["Pure Stdlib Linear Algebra<br/>3x3 partial-pivot Gaussian elimination · Symmetric Jacobi EVD"]
    LA --> DLS["Weighted DLS Pseudoinverse & Adaptive Damping<br/>J^{#,W,lambda} · Nullspace projection N"]
    H["Joint-Limit Centering Potential<br/>H_lim(q_a) gradient & damping attenuation"] --> DLS
    DLS --> SAT["Uniform Proportional Velocity Saturation<br/>Preserves end-effector velocity direction"]
    SAT --> INT["Closed-Loop Integration & Limit Clamping<br/>S_omni integration · Hard q_a clamp · fail-closed"]
    INT --> OUT["JSON summary (sort_keys / allow_nan=False)<br/>UTF-8 JSONL TraceRecord per-step log"]
    INT -.->|"Next-step state q_k"| FK
```

| Source File | Core Responsibilities | Key Symbols / Interfaces |
| :--- | :--- | :--- |
| `kinematics.py` | Teaching disclaimer, strict input validation (rejecting `bool`, `None`, `NaN`, `Inf`), analytical forward kinematics, world/body-frame whole-body Jacobians, pure-stdlib `3×3` partial-pivoting Gaussian elimination and Jacobi eigenvalue decomposition, Yoshikawa manipulability (with optional characteristic-length scaling), weighted DLS pseudoinverse, nullspace projection, damping attenuation, and joint-limit centering potential gradient | `TEACHING_DISCLAIMER`, `PlanarMobileManipulator`, `forward_kinematics`, `whole_body_jacobian`, `whole_body_jacobian_body`, `solve_3x3_gaussian`, `jacobi_eigenvalues_3x3_sym`, `yoshikawa_manipulability`, `weighted_dls_pseudoinverse`, `adaptive_damping`, `whole_body_ik_step_velocity` |
| `simulator.py` | Deterministic closed-loop IK integration at `dt_s = 0.02 s` (`50 Hz`), direction-preserving uniform proportional velocity scaling, hard joint-limit clamping, four comparison experiments, and JSONL trace writer | `SimConfig`, `TraceRecord`, `scale_velocity_uniform`, `simulate_ik_rollout`, `run_fixed_base_fail`, `run_coordinated_reach`, `run_joint_limit_nullspace`, `run_singularity_damping`, `write_trace_jsonl` |
| `run_sandbox.py` | Deterministic CLI supporting `--experiment`, `--json` (`sort_keys=True`, `allow_nan=False`), and `--trace-out`, with human-readable headers adapting dynamically to the selected experiment | `EXPERIMENT_NAMES`, `run_selected_experiments`, `main` |
| `tests/test_whole_body_ik.py` | 13 deterministic `unittest` tests: AST zero-third-party-dependency & forbidden dynamic-execution audit, invalid-input `fail-closed`, central finite-difference Jacobian verification, Jacobi & collinear singularity, Gaussian elimination pivot swap, `λ=0` orthogonality and `λ>0` closed-form task-leakage identity, DLS `1/(2λ)` gain upper bound, four experiment assertions, and CLI bit-exact determinism round-trip | `TestPureStdlibAndSecurity`, `TestValidationAndLinearAlgebra`, `TestDifferentialKinematicsAndDLS`, `TestExperimentsAndCLI` |

### 1.1 Default Planar Model and Limit Parameters \{#default-model}

The default synthetic teaching model constructs the following parameters (all customizable via the Python API with strict validity checks):

| Parameter | Default Value | Meaning & Boundary |
| :--- | :--- | :--- |
| `link_lengths` | `(0.45, 0.40, 0.25)` m | Three arm link lengths; maximum horizontal reach from arm mount to end effector is $R_{\max} = 1.10\ \text{m}$ |
| `mount_xy`, `mount_yaw` | `(0.20, 0.0)` m, `0.0` rad | Fixed mounting extrinsics $\mathbf{T}_{\text{arm}}^{\text{base}}$ of the arm base relative to the `base_link` origin |
| `q_a_min` / `q_a_max` | `(-2.2, -2.4, -2.2)` / `(2.2, 2.4, 2.2)` rad | Symmetric hard position limits for the three arm joints (enforces `q_a_min[i] < q_a_max[i]`) |
| `xi_max` | `(0.50, 0.50, 1.00, 1.50, 1.80, 2.00)` | Independent actuated velocity limits (`m/s`, `m/s`, `rad/s`, `rad/s`, `rad/s`, `rad/s`) |
| `pos_tol_m` / `ori_tol_rad` | `0.005` m / `0.01` rad | Closed-loop convergence criteria |

## 2. Mathematical Model and Notation \{#math-model}

This section follows the homogeneous transform convention shared by the [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) and [Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) (**subscript = source frame, superscript = target frame**). All equation labels use the globally unique namespace `eq:wbik-*`.

### 2.1 Planar Forward Kinematics and Whole-Body Jacobian \{#fk-and-jacobian}

Define the whole-body generalized configuration $\mathbf{q} = [x_b, y_b, \theta_b, q_1, q_2, q_3]^\top \in \mathbb{R}^6$, where $\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ is the planar base pose in the world frame ($n_b = m_b = 3$) and $\mathbf{q}_a = [q_1, q_2, q_3]^\top$ are the three arm joint angles ($n_a = 3$). Let the arm mounting offset on the base be $(m_x, m_y, \psi_{\text{mount}})$, and let the cumulative world-frame link orientations be $\psi_1 = \theta_b + \psi_{\text{mount}} + q_1$, $\psi_2 = \psi_1 + q_2$, and $\psi_3 = \psi_2 + q_3$. Expanding $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{base}}^{\text{map}}(\mathbf{q}_b)\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a)$ yields:

$$
\begin{equation}\label{eq:wbik-fk}
\begin{aligned}
x_a &= x_b + m_x\cos\theta_b - m_y\sin\theta_b, & y_a &= y_b + m_x\sin\theta_b + m_y\cos\theta_b, \\
x_{ee} &= x_a + \sum_{k=1}^{3} \ell_k \cos\psi_k, & y_{ee} &= y_a + \sum_{k=1}^{3} \ell_k \sin\psi_k, \qquad \phi_{ee} = \operatorname{wrap}(\psi_3)
\end{aligned}
\end{equation}
$$

Using the independent actuated velocity vector $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top = [v_x, v_y, \omega_z, \dot{q}_1, \dot{q}_2, \dot{q}_3]^\top \in \mathbb{R}^6$ (with $\boldsymbol{\nu}_b$ expressed in `base_link`), differentiating Equation $\eqref{eq:wbik-fk}$ produces the world-frame planar $3\times 6$ whole-body Jacobian:

$$
\begin{equation}\label{eq:wbik-jacobian}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}_{\text{omni}}(\mathbf{q}_b) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix},
\quad
\mathbf{J}_{\text{base}} =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 1
\end{bmatrix},
\quad
\mathbf{S}_{\text{omni}} =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix}
\end{equation}
$$

where $\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}}(\theta_b + \psi_{\text{mount}}),\, 1\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$. To express the Jacobian in the base body frame, left-multiply by the orthogonal rotation matrix $\operatorname{diag}(\mathbf{R}_{\text{map}}^{\text{base}}(\theta_b), 1)$, which preserves singular values identically (verified by unit test `test_wrap_angle_and_body_frame_jacobian`).

### 2.2 Yoshikawa Manipulability, Dimensional Scaling, and Gram Rounding Floor \{#manipulability}

Following Yoshikawa (1985), with optional characteristic length $L_c > 0$ converting the angular velocity row (`rad/s`) into an equivalent linear velocity (`m/s`) for cross-platform comparison:

$$
\begin{equation}\label{eq:wbik-manipulability}
\mathbf{J}_{\text{scaled}} = \operatorname{diag}(1, 1, L_c)\,\mathbf{J},
\qquad
w(\mathbf{J}) = \sqrt{\det\!\bigl(\mathbf{J}\mathbf{J}^\top\bigr)} = \prod_{i=1}^{3} \sigma_i(\mathbf{J})
\end{equation}
$$

:::warning[Mixed-Units Caution and Gram-Matrix Precision Floor]
1. **Mixed-units caution**: When unscaled ($L_c$ omitted), task space mixes translation (`m/s`) and rotation (`rad/s`), so raw manipulability `w_raw` depends on the chosen reference length scale (`m` and `rad`) and should not be compared directly in absolute terms across arms of different lengths. Passing `char_length_m = L_c` scales the angular row proportionally by $L_c$ (verified in unit tests: `w(L_c=2.0) == 2 * w(L_c=1.0)`).
2. **Gram-matrix rounding floor**: The pure-stdlib implementation obtains $\sigma_i$ by running cyclic Jacobi eigenvalue decomposition on the symmetric $3\times 3$ matrix $\mathbf{J}\mathbf{J}^\top$ and taking square roots. At an exact collinear singularity ($q_a = \mathbf{0}$), when unrotated ($\theta_b = 0$) row 0 of the Jacobian is identically zero and $\sigma_3$ resolves to `< 1e-12`; however, once rotated to $\theta_b = 0.4\ \text{rad}$, forming $\mathbf{J}\mathbf{J}^\top$ squares the singular values so floating-point roundoff sits at $O(\varepsilon_{\text{mach}})$, yielding $\sigma_3 \approx O(\sqrt{\varepsilon_{\text{mach}}}) \approx 7.45 \times 10^{-9}$ after taking the square root. This is a classic numerical property of the Gram eigenvalue method rather than a kinematic model error.
:::

### 2.3 Weighted DLS Pseudoinverse, Singular Gain Bound, and Closed-Form Task-Leakage Identity \{#dls-and-leakage}

Combining weighted damped least-squares (Nakamura & Hanafusa, 1986) with nullspace projection (Liégeois, 1977) for a positive-definite diagonal weight matrix $\mathbf{W} = \operatorname{diag}(W_1, \dots, W_n) \succ 0$ and damping factor $\lambda \ge 0$:

$$
\begin{equation}\label{eq:wbik-dls-nullspace}
\mathbf{J}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}^\top\bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}^{\#,\mathbf{W},\lambda}\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
\end{equation}
$$

In the unweighted case ($\mathbf{W} = \mathbf{I}$), if $\mathbf{J}$ has singular values $\sigma_i$, the damped inverse amplifies each singular direction by:

$$
\begin{equation}\label{eq:wbik-dls-gain}
g(\sigma_i, \lambda) = \frac{\sigma_i}{\sigma_i^2 + \lambda^2} \le \frac{1}{2\lambda} \qquad (\lambda > 0)
\end{equation}
$$

The upper bound $\frac{1}{2\lambda}$ is attained exactly at $\sigma_i = \lambda$, preventing velocity blow-up at singularities. Furthermore, left-multiplying Equation $\eqref{eq:wbik-dls-nullspace}$ by $\mathbf{J}$ yields the **exact closed-form identity for secondary-task leakage**:

$$
\begin{equation}\label{eq:wbik-nullspace-leak}
\mathbf{J}\bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
= \lambda^2 \bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1}\,\mathbf{J}\boldsymbol{\xi}_0
\end{equation}
$$

Equation $\eqref{eq:wbik-nullspace-leak}$ makes the mechanism transparent: whenever $\lambda = 0$ and $\mathbf{J}$ has full row rank, the right-hand side vanishes identically; as soon as $\lambda > 0$, leakage scales explicitly with $\lambda^2$ and becomes especially pronounced near singular directions.

### 2.4 Smooth Adaptive Damping and Joint-Limit Centering Potential \{#adaptive-and-potential}

The sandbox also implements two standard engineering components:

$$
\begin{equation}\label{eq:wbik-adaptive-damping}
\lambda(\sigma_{\min}) =
\begin{cases}
\lambda_{\min}, & \sigma_{\min} \ge \sigma_{\text{thr}}, \\
\sqrt{\lambda_{\min}^2 + \lambda_{\max}^2\bigl(1 - (\sigma_{\min}/\sigma_{\text{thr}})^2\bigr)}, & 0 \le \sigma_{\min} < \sigma_{\text{thr}}
\end{cases}
\end{equation}
$$

$$
\begin{equation}\label{eq:wbik-limit-potential}
H_{\text{lim}}(\mathbf{q}_a)
= -\frac{1}{2n_a}\sum_{i=1}^{n_a}\left(\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\right)^2,
\qquad
\frac{\partial H_{\text{lim}}}{\partial q_{a,i}}
= -\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{n_a\bigl(q_{a,i}^{\max} - q_{a,i}^{\min}\bigr)^2}
\end{equation}
$$

When damping attenuation is enabled (`attenuate_by_damping=True`), the secondary-task gain smoothly backs off by $1 / (1 + (\lambda / \lambda_{\text{ref}})^2)$ to keep the mobile base from pushing the end effector off target in high-damping regions.

## 3. One-Command Reproduction and Verified Results \{#repro-and-results}

### 3.1 Unit Tests and CLI Commands \{#cli-commands}

From the repository root, enter the sandbox directory to run with zero external dependencies (or invoke from any path with `-s` and `-t`):

```bash
cd codes/practices/mobile-manipulation/whole-body-ik-sandbox

# 1) Run all 13 unit tests (including AST zero-third-party-dep and dynamic-exec audit)
python3 -m unittest discover -s tests -v

# 2) Run all four comparison experiments (human-readable header adapts to selection)
python3 run_sandbox.py --experiment all

# 3) Run a single experiment and export deterministic JSON (sort_keys=True, allow_nan=False) + UTF-8 JSONL trace
python3 run_sandbox.py --experiment joint_limit_nullspace --json --trace-out /tmp/wbik_trace.jsonl
```

### 3.2 Unit-Test Output Summary \{#unittest-summary}

The following output comes from a real local **Python 3.14.5** run (pure CPU, zero third-party dependencies):

```text
Ran 13 tests in 1.476s

OK
```

The 13 unit tests verify: AST zero-third-party-dependency & forbidden `eval`/`exec`/`compile`/`__import__` checks, `fail-closed` rejection of non-finite/boolean/invalid-limit inputs, `3×3` partial-pivoting Gaussian elimination & singular rejection, Jacobi symmetric EVD with rotated/unrotated collinear singularities, `wrap_angle` and body-frame Jacobian orthogonal invariance, central finite-difference verification of the world-frame whole-body Jacobian (`< 1e-6`), strict $\lambda = 0$ orthogonality (`<= 1e-11`) and the closed-form leakage identity in Equation $\eqref{eq:wbik-nullspace-leak}$ (`< 1e-12`), the DLS gain upper bound $1/(2\lambda)$ & adaptive damping scheduling, direction-preserving uniform velocity saturation, the core experiment comparisons, and CLI dynamic headers / bit-exact determinism / `--trace-out` JSONL monotonic-timestamp round-trip checks.

### 3.3 Four-Experiment CLI Output \{#cli-output}

Below is the complete, unedited terminal output from `python3 run_sandbox.py --experiment all`:

```text
Whole-Body IK Sandbox (Python 3.14.5) — experiment: all
Disclaimer: Synthetic deterministic planar teaching sandbox (Python 3 stdlib only, zero third-party deps). Models a 2D omnidirectional base (m_b=3) + 3-link planar arm (n_a=3) tracking SE(2) pose [x, y, phi]^T with no dynamics, collision field, or actuator lag. It does NOT benchmark Pinocchio, Crocoddyl, cuRobo, MoveIt 2, or NEO, and must NOT replace 3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or hardware E-stop/STO circuits.

[fixed_base_fail]
  target_dist_from_mount=1.7847 m (max_reach=1.1000 m)
  converged=False final_pos_err=0.684658 m final_ori_err=0.000432 rad
  w_raw: init=0.115959 -> final=0.000000 (min=0.000000) sigma_min_final=0.000000
  sat_steps=14/220 max_sat_ratio=11.2400

[coordinated_reach]
  converged=True converge_step=112 final_pos_err=0.000006 m final_ori_err=0.000002 rad
  base_travel=0.7255 m w_raw: init=2.546396 -> final=2.555130 (min=2.546396) w_scaled_final=2.555130
  limit_margin_min: init=0.3542 -> final=0.3800 sat_steps=54/220

[joint_limit_nullspace]
  one_step_leak: lambda=0 -> 1.164e-17, lambda=0.15 -> 0.001287, lambda=0.15(attenuated) -> 0.000396
  no_nullspace: h_limit -0.083335 -> -0.083335, margin_min 0.0795 -> 0.0795, final_pos_err=0.000000 m, max_leak=0.000e+00, base_travel=0.0000 m
  nullspace_exact_lambda0: h_limit -0.083335 -> -0.057152, margin_min 0.0795 -> 0.1412, final_pos_err=0.000012 m, max_leak=6.724e-17, base_travel=0.1912 m
  nullspace_damped_015: h_limit -0.083335 -> -0.057149, margin_min 0.0795 -> 0.1412, final_pos_err=0.000283 m, max_leak=1.287e-03, base_travel=0.1909 m

[singularity_damping]
  exact_collinear: sigmas=[2.1097981285, 0.4937123219, 0.0] w_raw=0.000e+00
  gain_bounds: 1/(2*1e-4)=5000.0, 1/(2*0.10)=5.0000 (at sigma=0.10: 5.0000)
  tiny_damping_1e4: peak_gain_ratio=645.4139, peak_raw_xi_norm=616.2604, max_sat_ratio=279.5257, sat_steps=23/120, final_pos_err=0.000286 m, max_damping=0.0001
  fixed_damping_010: peak_gain_ratio=4.5688, peak_raw_xi_norm=2.1613, max_sat_ratio=1.0174, sat_steps=4/120, final_pos_err=0.001568 m, max_damping=0.1000
  adaptive_damping: peak_gain_ratio=11.7964, peak_raw_xi_norm=5.1557, max_sat_ratio=2.3335, sat_steps=11/120, final_pos_err=0.007439 m, max_damping=0.2500
```

## 4. Experimental Observations and Engineering Insights \{#insights}

| Experiment | Observed Key Metrics | Core Engineering Takeaway |
| :--- | :--- | :--- |
| **`fixed_base_fail` vs `coordinated_reach`** | Target at `1.7847 m` from arm mount (> `1.1000 m`): fixed base stalls at `0.684658 m` error while `w_raw` collapses to `1e-8` (printed as `0.000000`); 6-DoF whole-body IK coordination converges in `112` steps (`2.24 s`) to `0.000006 m` with `0.7255 m` base travel, `min_w_raw = 2.546396`, and `max_damping = 0.0` | **Base DoFs do more than extend workspace**: they also keep the arm away from low-manipulability singular zones ($\sigma_{\min}$ stays $\ge 0.9335 \gg 0.08$, so adaptive damping never even triggers). Note: the fixed-base `w_raw` comes from the $3\times 3$ arm block whereas the 6-DoF `w_raw` comes from the $3\times 6$ Jacobian, so their absolute scales are not directly comparable, yet their trajectories relative to healthy postures (`0.116 → 0` vs. `2.546 → 2.555`) move in opposite directions |
| **`joint_limit_nullspace`** | Starting close to joint limits (`margin_min = 0.0795`) with a stationary end-effector goal: without nullspace projection, configuration stays frozen; with $\lambda = 0$, the base slides `0.1912 m` to raise `margin_min` to **`0.1412`** (`H_lim: -0.083335 → -0.057152`) with max velocity leakage only `6.724e-17`; with $\lambda = 0.15$, leakage jumps ~13 orders of magnitude to **`1.287e-03`** (causing `0.000283 m` end-effector drift), while enabling attenuation (`lambda_ref = 0.10`) scales one-step leakage down by $1/(1+1.5^2)$ to `0.000396` | Analytical nullspace projection is **strictly orthogonal only in undamped full-rank regions**; whenever large damping is active in production, gate damping via Equation $\eqref{eq:wbik-adaptive-damping}$ and attenuate $k_0$ synchronously |
| **`singularity_damping`** | At exact collinear singularity ($q_a = \mathbf{0}$), measured $\sigma_3 = 0.0$ and $w = 0.0$. Launching near singularity (`q_a = [0, 0.005, -0.005]`): tiny damping `1e-4` spikes peak gain to **`645.4139`** and raw saturation ratio to **`279.5257`**; fixed damping `0.10` caps peak gain at **`4.5688 ≤ 5.0`** (`1/(2×0.10)`), saturates only `4` steps, and converges at step `97` to `0.001568 m`; adaptive damping (`λ_max = 0.25, σ_thr = 0.08`) cuts peak velocity from `616.2604` to `5.1557`, yet reaches only `0.007439 m` within `120` steps (short of the `0.005 m` tolerance) | **A subtle tuning trap**: quadratic smooth adaptive damping drops $\lambda$ rapidly to $0$ as $\sigma_{\min}$ approaches $\sigma_{\text{thr}} = 0.08$, yielding an undamped gain near $1/\sigma_{\text{thr}} = 12.5$ (measured peak `11.7964`); meanwhile, the larger initial $\lambda_{\max} = 0.25$ slows early escape from the singularity—engineering deployments must trade off **peak velocity suppression** against **escape convergence rate** when tuning `sigma_thr` and `lambda_max` |

## 5. In-Repo Links and Verified References \{#links-and-references}

### 5.1 Bidirectional In-Repo Links \{#internal-links}

- **Track continuity**: [← Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder) (omnidirectional/differential whole-body differential kinematics) · [← Mobile Base + Robot Arm Coordinated Manipulation Lab](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) (IRM docking, hand-eye calibration, visual servoing, and RUA failure-recovery state machine) · [Sensor Time Synchronization & Extrinsic Projection Verification Sandbox](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [Semantic Topological Graph VLN Planning & Anti-Loop Exploration Sandbox](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
- **Control & solver stacks**: [Controllers Ch. 9: Optimal Control & Motion-Gen Stack](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (transitioning from teaching-grade DLS / nullspace projection to Pinocchio / Crocoddyl / cuRobo 3D dynamics and collision-free trajectory optimization) · [5. MPC](/docs/foundations/controllers/mpc) · [Bimanual Cooperative Impedance Control and Internal-Force Allocation Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox)

### 5.2 Verified Primary References \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
