---
title: "Sensor Time Synchronization & Extrinsic Projection Verification Sandbox"
sidebar_label: "Sensor sync & calibration sandbox"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Pure Python 3 standard-library perception calibration minimal closed-loop sandbox: affine clock skew and MAD/Huber robust estimation, input contracts and bounded linear interpolation, SE(3)/REP-103 and Brown-Conrady distortion fold-back bounds, AX=XB observability, multi-depth extrinsic sensitivity, and SO(3) Lie-algebra parameter guards."
---

# Sensor Time Synchronization & Extrinsic Projection Verification Sandbox

In mobile manipulation and multi-sensor perception pipelines, the hardest bugs to isolate are rarely caused by an underpowered backend optimizer. Instead, they stem from **broken input clock contracts, OS scheduling spikes pulling skew estimates off-slope, inverted signs in extrinsic matrix inversion, wide-angle distortion polynomials silently folding back, or online updates bypassing Lie-algebra bound guards**. Reading equations alone leaves five common engineering blind spots:

1. **For the exact same affine clock fit, why can just a few OS scheduling-spike frames drag the ordinary least squares (OLS) slope off course?**
2. **At Unix epoch timestamps near $1.7 \times 10^9\ \mathrm{s}$, why does direct regression lose significant precision unless centered first?**
3. **At what normalized radius does a wide-angle lens's Brown-Conrady polynomial begin "non-monotonic fold-back," and how can a closed-form derivative catch it exactly?**
4. **Why can an eye-in-hand $AX = XB$ setup satisfy `max|AX - XB| ~ 1e-16` while its translation component remains unobservable due to single-axis rotation degeneracy?**
5. **Why do Euler-angle difference guards falsely reject or fail near $\pm 180^\circ$ wrap-around and $\pm 90^\circ$ gimbal lock?**

To answer these concretely, this lab delivers a **pure Python 3 stdlib** (zero third-party dependencies; no GPU, ROS 2, OpenCV, or NumPy required) minimal closed-loop perception calibration sandbox in [`codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/sensor-sync-calib-sandbox), directly linking Perception Theory Chapters 2–4 with 14 deterministic `unittest` tests and a three-experiment CLI.

:::note[Verification Boundaries & Parameter Provenance]
This sandbox is a **pure-CPU synthetic clock and rigid-body/imaging geometry minimal closed-loop verification prototype**. It does not run physical camera/LiDAR drivers, PTP/PPS hardware synchronization, rolling-shutter / per-point motion deskewing on real recordings, or physical thermal-drift calibration.

The parameters used here (`true_offset_ms = 30.0`, `true_skew_ppm = 50.0`, `jitter_std_s = 0.00015`, intrinsics `fx = fy = 800.0`, distortion `k1 = -0.18, k2 = 0.03`, and guard limits `0.60° / 0.02 m / 2.50° / 0.05 m`) are **deterministic teaching synthetic parameters aligned with Perception Theory Chapters 2–4**, rather than factory-measured specifications of any specific commercial sensor.
:::

## 1. Sandbox Scope and Module Architecture \{#architecture}

Following the flat pure-standard-library layout of the sibling [VLN Topo Planning Sandbox](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox), the sandbox consists of 3 runtime modules and 1 deterministic unit-test suite:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>--experiment {all,clock-sync,projection,guard-check} / --json"]
    CLK["clock_sync.py<br/>Input contract · Centered OLS · Theil-Sen/Huber/MAD · Bounded interpolation"]
    PRJ["projection_calib.py<br/>SE(3)/REP-103 · Brown-Conrady fold-back · AX=XB · SO(3) guard"]
    TEST["tests/test_sensor_sync_calib_sandbox.py<br/>14 zero-dependency deterministic unittest cases + AST audit"]

    CLI --> CLK
    CLI --> PRJ
    PRJ -->|"Reuses is_finite_real numerical check"| CLK
    TEST -.->|"AST dependency audit & contract assertions"| CLI
    TEST -.->|"Clock & interpolation boundary tests"| CLK
    TEST -.->|"Geometry / observability / guard tests"| PRJ
```

| File | Core Responsibility | Key Interfaces |
| :--- | :--- | :--- |
| `clock_sync.py` | Affine clock offset / skew modeling, input-contract checks, synthetic scheduling-spike injection, OLS and MAD/Huber robust estimation, bounded linear interpolation, and first/second-order spatial-timing error budgets | `ClockSample`, `validate_clock_samples`, `fit_affine_clock_ols`, `fit_affine_clock_robust`, `drift_accumulation_s`, `compute_timing_error_budget`, `interpolate_scalar_bounded`, `align_series_linear` |
| `projection_calib.py` | Column-vector $\mathrm{SE}(3)$ chains and analytical inverse, REP-103 `FLU <-> RDF` rotation, pinhole and Brown-Conrady projection with closed-form radial fold-back detection, $AX = XB$ consistency and observability, multi-depth perturbation diagnosis, and $\mathrm{SO}(3)$ geodesic angular distance guards | `CameraIntrinsics`, `rep103_optical_to_base`, `inv_se3`, `check_radial_monotonicity`, `project_point`, `verify_hand_eye_axxb`, `run_projection_perturbation_diagnosis`, `so3_exp`, `so3_log`, `evaluate_extrinsic_guard` |
| `run_sandbox.py` | Deterministic CLI supporting human-readable tables or `allow_nan=False` structured JSON per experiment, plus seed and offset/skew/duration overrides | `run_clock_sync_experiment`, `run_projection_experiment`, `run_guard_check_experiment`, `main` |
| `tests/test_sensor_sync_calib_sandbox.py` | AST zero-third-party-dependency audit, contract rejections, large-epoch precision, spike rejection, skew accumulation, interpolation gaps, projection bounds, sensitivity scaling laws, hand-eye degeneracy, `±180°` / gimbal-lock guards, and bit-level CLI determinism | `TestPureStdlib`, `TestClockSync`, `TestProjectionAndCalib`, `TestCLI` |

## 2. Theory Alignment and Core Algorithm Derivations \{#math-and-algorithms}

### 2.1 Centered Affine Clock Model and MAD/Huber Robust Estimation \{#clock-sync-model}

Extending the affine clock model in [Odometry, timestamps, and state estimation](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency), let the reference start time be $t_0$, raw sensor timestamp be $t_s(k)$, and host reference timestamp be $t_h(k)$. Defining relative elapsed time $u_k = t_s(k) - t_0$ and observed clock offset $y_k = t_h(k) - t_s(k)$ yields a centered formulation immune to catastrophic cancellation at large Unix epochs:

$$
\begin{equation}\label{eq:ssc-affine-clock}
\begin{aligned}
t_h(k) &= t_0 + (1 + \alpha)\bigl(t_s(k) - t_0\bigr) + \Delta t_0 + \epsilon_k, \\
y_k &= t_h(k) - t_s(k) = \Delta t_0 + \alpha\,u_k + \epsilon_k
\end{aligned}
\end{equation}
$$

Each symbol and unit in $\eqref{eq:ssc-affine-clock}$ is defined as follows:

| Symbol | Meaning and Units | Implementation Notes |
| :--- | :--- | :--- |
| $t_0, t_s(k), t_h(k)$ | Reference start, sensor sample stamp, and host reference stamp ($\mathrm{s}$) | Following the **input-validity-first principle**, `validate_clock_samples` filters non-finite values, `bool`, zero/negative stamps, non-monotonic stamps, and negative/stale frame age before estimation |
| $u_k, y_k$ | Relative elapsed sample time and directly observed clock difference ($\mathrm{s}$) | Subtracting $t_0$ prevents squared Unix-epoch terms ($\approx 1.7 \times 10^9\ \mathrm{s}$) from losing floating-point significant digits |
| $\alpha, \Delta t_0$ | Crystal frequency clock skew / drift rate (dimensionless, commonly in $\mathrm{ppm}=10^{-6}$) and fixed offset / transport latency at $t_0$ ($\mathrm{s}$) | Drift accumulated over duration $T$ is $\alpha T$; e.g., $50\ \mathrm{ppm} \times 3600\ \mathrm{s} = 180.0\ \mathrm{ms}$ |
| $\epsilon_k$ | Gaussian random jitter plus asymmetric positive scheduling spikes ($\mathrm{s}$) | Driver queuing and bus arbitration spikes are one-sided positive, severely biasing OLS slope |

Given non-negative weights $w_k$, denote weighted means $\bar{u} = \frac{\sum w_k u_k}{\sum w_k}$ and $\bar{y} = \frac{\sum w_k y_k}{\sum w_k}$. The closed-form centered weighted least-squares solution is:

$$
\begin{equation}\label{eq:ssc-centered-ols}
\hat{\alpha} = \frac{\sum_k w_k (u_k - \bar{u})(y_k - \bar{y})}{\sum_k w_k (u_k - \bar{u})^2},
\qquad
\widehat{\Delta t}_0 = \bar{y} - \hat{\alpha}\bar{u}
\end{equation}
$$

To prevent one-sided scheduling spikes from corrupting the very first iterate, `fit_affine_clock_robust` runs a deterministic three-stage pipeline:

1. **Deterministic Theil-Sen median-slope initialization**: takes the median pairwise slope $\alpha^{(0)}$ across strictly increasing timestamp pairs $(i, j)$ and the median intercept $\Delta t_0^{(0)}$ (zero randomness, remaining breakdown-stable below roughly $29\%$ outliers);
2. **MAD scale and Huber IRLS iterations**: computes residuals $r_k = y_k - (\Delta t_0 + \alpha u_k)$, estimates robust scale $\hat{\sigma} = \max\bigl(1.4826\,\operatorname{median}|r_k - \operatorname{median}(r)|,\; 10^{-9}\bigr)$, sets tuning threshold $\delta = 1.345\,\hat{\sigma}$ with weights $w_k = 1$ ($|r_k|\le \delta$) or $\delta / |r_k|$ ($|r_k| > \delta$), and iterates $\eqref{eq:ssc-centered-ols}$ until parameter changes fall below `1e-12`;
3. **MAD outlier rejection and inlier refit**: rejects frames with $|r_k - \operatorname{median}(r)| > 3.5\,\hat{\sigma}$, performs an unbiased equal-weight OLS refit on the inlier set, and outputs both rejected indices and inlier `RMSE`.

In addition, for any query timestamp $t_q$, `interpolate_scalar_bounded` uses binary search to locate adjacent frames $t_i \le t_q \le t_{i+1}$ and **strictly rejects** queries outside the sequence bounds (`out_of_bounds`) or spanning a gap wider than `max_gap_s` (`gap_exceeds_limit`), forbidding silent extrapolation or linear bridging across dropped-packet blackouts.

### 2.2 SE(3) Chains, Analytical Brown-Conrady Fold-Back Criterion, and AX=XB Observability \{#projection-and-axxb}

Aligned with [Camera, LiDAR, and IMU extrinsics and projection](/docs/foundations/perception/sensor-projection#se3-and-frame-conventions), `projection_calib.py` strictly adopts the **column-vector convention** $T_{CL} = T_{BC}^{-1} T_{BL}$ and analytical inverse $[R^\top,\; -R^\top \mathbf{t};\; \mathbf{0}^\top,\; 1]$ (ruling out the common $-\mathbf{t}$ bug), embedding the REP-103 forward-facing rotation $R_{\text{base},\text{opt}}$ with live checks for $R^\top R = I_3$ and $\det(R)=+1$.

In pinhole and Brown-Conrady forward projection (with **radial and tangential distortion**), beyond strictly enforcing $Z_C > Z_{\min} > 0$ (preventing points behind the camera from inverting) and image bounds $0 \le u < W,\; 0 \le v < H$, the sandbox provides a closed-form check for **non-monotonic fold-back** of wide-FOV distortion polynomials: letting $u = r^2 = x_n^2 + y_n^2$, the radial distortion map $f(r) = r(1 + k_1 r^2 + k_2 r^4 + k_3 r^6)$ stays strictly increasing on $[0, r^2]$ if and only if its derivative remains positive everywhere on $[0, r^2]$:

$$
\begin{equation}\label{eq:ssc-radial-fold}
g(u) \equiv f'(\sqrt{u}) = 1 + 3 k_1 u + 5 k_2 u^2 + 7 k_3 u^3 > 0,
\qquad
\forall\, u \in [0,\, r^2]
\end{equation}
$$

Because $g(u)$ in $\eqref{eq:ssc-radial-fold}$ is a cubic polynomial in $u$, its stationary points only require solving the quadratic equation $g'(u) = 3 k_1 + 10 k_2 u + 21 k_3 u^2 = 0$! Comparing the minimum of $g(u)$ across endpoints $\{0, r^2\}$ and any interior real roots, whenever $\min g(u) \le 0$ the module pinpoints the first fold-back radius $r_{\text{fold}}$ via bisection and rejects the point (`radial_distortion_fold_back`). For pure $k_1 = -0.45$, for example, the analytical fold-back radius is $r_{\text{fold}} = 1 / \sqrt{3 \times 0.45} \approx 0.8607$.

In the hand-eye consistency audit, for eye-in-hand relative motion pairs $A_k = (T_{BE}^{(j)})^{-1} T_{BE}^{(i)}$ and $B_k = T_{CT}^{(j)}(T_{CT}^{(i)})^{-1}$, in addition to verifying `max|A_k X - X B_k|` and the similarity rotation-angle invariant $|\theta(A_k) - \theta(B_k)|$, the module explicitly accumulates the translation normal matrix:

$$
M^\top M = \sum_k (R_{A_k} - I_3)^\top (R_{A_k} - I_3) \in \mathbb{R}^{3 \times 3}
$$

and computes its minimum/maximum eigenvalues and condition number using pure-stdlib classical Jacobi rotations. When excitation covers only a single rotation axis (such as pure planar yaw around $z$), $\lambda_{\min}(M^\top M) = 0$ and the module accurately flags **`observable = False`** even when residuals hit machine zero.

### 2.3 SO(3) Lie-Algebra Geodesic Angular Distance Guard \{#so3-param-guard}

Aligned with [Online calibration, evaluation, and fault diagnosis](/docs/foundations/perception/online-calibration-diagnosis#lie-algebra-param-guards), the guard simultaneously bounds **single-step change from the previous parameters** and **cumulative change relative to the trusted anchor**:

$$
\begin{equation}\label{eq:ssc-so3-guard}
\begin{aligned}
\theta_{\text{step}} &= \bigl\|\operatorname{Log}(R_{\text{prev}}^\top R_{\text{cand}})^\vee\bigr\|_2 \le \theta_{\text{step}}^{\max}, \qquad
d_{\text{step}} = \|\mathbf{t}_{\text{cand}} - \mathbf{t}_{\text{prev}}\|_2 \le d_{\text{step}}^{\max}, \\
\theta_{\text{cum}} &= \bigl\|\operatorname{Log}(R_{\text{anchor}}^\top R_{\text{cand}})^\vee\bigr\|_2 \le \theta_{\text{cum}}^{\max}, \qquad
d_{\text{cum}} = \|\mathbf{t}_{\text{cand}} - \mathbf{t}_{\text{anchor}}\|_2 \le d_{\text{cum}}^{\max}
\end{aligned}
\end{equation}
$$

`so3_log` uses a numerically stable three-branch evaluation by angle: Taylor expansion for $\theta < 10^{-6}$ to avoid $0/\sin 0$, the standard $\theta/(2\sin\theta)$ formula in the regular range, and near $\pi$ ($\theta \ge \pi - 10^{-4}$) extracting the unit axis from the largest diagonal entry of $(R + I_3)/2$ signed by the skew-symmetric part—returning the exact minimum **geodesic angular distance** across both `±180°` wrap-around and `pitch = ±90°` gimbal lock.

## 3. Measured Verification Results: Pure CPU · Python 3.14.5 \{#experiments}

All outputs below were recorded by directly executing `Python 3.14.5` locally inside `codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/` (zero third-party packages).

### 3.1 Deterministic Unit Tests (14/14 Passed) \{#unit-tests}

Exact output from running `python3 -m unittest discover -s tests -v`:

```text
test_cli_bit_determinism_all_experiments_and_json (test_sensor_sync_calib_sandbox.TestCLI.test_cli_bit_determinism_all_experiments_and_json) ... ok
test_cli_human_readable_output (test_sensor_sync_calib_sandbox.TestCLI.test_cli_human_readable_output) ... ok
test_50ppm_one_hour_accumulation_and_error_budget (test_sensor_sync_calib_sandbox.TestClockSync.test_50ppm_one_hour_accumulation_and_error_budget) ... ok
test_bounded_linear_interpolation_and_rejections (test_sensor_sync_calib_sandbox.TestClockSync.test_bounded_linear_interpolation_and_rejections) ... ok
test_input_validity_contract_rejects_bad_samples (test_sensor_sync_calib_sandbox.TestClockSync.test_input_validity_contract_rejects_bad_samples) ... ok
test_noiseless_affine_estimation_exact_at_large_epoch (test_sensor_sync_calib_sandbox.TestClockSync.test_noiseless_affine_estimation_exact_at_large_epoch) ... ok
test_robust_mad_huber_rejects_scheduling_spikes (test_sensor_sync_calib_sandbox.TestClockSync.test_robust_mad_huber_rejects_scheduling_spikes) ... ok
test_hand_eye_axxb_precision_and_observability (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_hand_eye_axxb_precision_and_observability) ... ok
test_pinhole_fov_and_brown_conrady_projection (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_pinhole_fov_and_brown_conrady_projection) ... ok
test_projection_rejects_behind_camera_fov_and_foldback (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_projection_rejects_behind_camera_fov_and_foldback) ... ok
test_se3_chain_rep103_and_exact_inverse (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_se3_chain_rep103_and_exact_inverse) ... ok
test_so3_log_exp_and_geodesic_guard_boundaries (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_so3_log_exp_and_geodesic_guard_boundaries) ... ok
test_yaw_translation_sensitivity_scaling_laws (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_yaw_translation_sensitivity_scaling_laws) ... ok
test_zero_third_party_dependencies (test_sensor_sync_calib_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok

----------------------------------------------------------------------
Ran 14 tests in 0.351s

OK
```

Note: `test_noiseless_affine_estimation_exact_at_large_epoch` verifies both a local monotonic clock (`t0 = 100.0 s`, max residual `< 1e-12 s`) and a Unix-epoch timestamp (`t0 = 1.7e9 s`, where 1 IEEE-754 `float64` ULP is roughly `2.38e-7 s`, yielding post-centering residuals `< 5e-7 s`), directly demonstrating why centering is essential against large-epoch numerical degradation.

### 3.2 Full CLI Reference Output (`--experiment all`) \{#cli-output}

Quoted directly from `python3 run_sandbox.py --experiment all`:

```text
Sensor Sync & Extrinsic Calibration Sandbox (Python 3.14.5)

[clock-sync] total=125 accepted=120 rejected=5 reasons={'negative_frame_age': 1, 'non_finite_or_bool_stamp': 1, 'non_monotonic_sensor': 1, 'non_positive_stamp': 1, 'stale_frame_age': 1}

=== Affine Clock Estimation (true offset=30.0 ms, skew=50.0 ppm + 5 spikes) ===
method         | offset_ms | offset_err_ms | skew_ppm | skew_err_ppm | outliers | rmse_ms
---------------+-----------+---------------+----------+--------------+----------+--------
centered_ols   | 30.6212   | 0.6212        | 57.2178  | 7.2178       | 0        | 5.1106 
mad_huber_irls | 29.9919   | -0.0081       | 50.2502  | 0.2502       | 5        | 0.1366 
drift_accumulation: 50.0 ppm * 3600.0 s = 180.0 ms
timing_error_budget (dt=30 ms, v=1.5 m/s, w=0.35 rad/s): dx=4.5 cm, dtheta=0.6016 deg, dy_2nd=0.2362 mm
robust_outlier_indices=[18, 42, 67, 89, 105]

=== Bounded Linear Alignment Demo ===
t_query_s | accepted | reason            | value
----------+----------+-------------------+------
-0.05     | False    | out_of_bounds     | None 
0.15      | True     | interpolated      | 1.3  
0.6       | False    | gap_exceeds_limit | None 
1.05      | False    | out_of_bounds     | None 

[projection] REP-103 det=1.0 ortho_err=0.00e+00 se3_inv_err=0.00e+00 HFOV=77.32 deg VFOV=48.46 deg

=== Multi-Depth Perturbation Diagnosis ===
depth_m | yaw_metric_mean_cm | yaw_px_mean | ty_px_mean | no_distortion_px_max | analytic_yaw_metric_cm | analytic_yaw_px | analytic_ty_px
--------+--------------------+-------------+------------+----------------------+------------------------+-----------------+---------------
2.0     | 3.49               | 14.16       | 19.43      | 6.6                  | 3.49                   | 13.96           | 20.0          
5.0     | 8.73               | 14.0        | 7.96       | 0.43                 | 8.73                   | 13.96           | 8.0           
10.0    | 17.45              | 13.97       | 4.0        | 0.05                 | 17.46                  | 13.96           | 4.0           
20.0    | 34.9               | 13.97       | 2.0        | 0.01                 | 34.91                  | 13.96           | 2.0           
30.0    | 52.36              | 13.96       | 1.33       | 0.0                  | 52.37                  | 13.96           | 1.33          
boundary_checks: behind=behind_or_on_camera_plane, out_of_fov=out_of_fov (u=1856.0), fold_back=radial_distortion_fold_back (r_fold=0.8607, min_df=-0.6335)
AX=XB full_rank: max|AX-XB|=2.22e-16, lambda_min=0.223211, observable=True
AX=XB single_axis: max|AX-XB|=2.22e-16, lambda_min=0.00e+00, observable=False

[guard-check] limits={'max_step_rot_deg': 0.6, 'max_step_trans_m': 0.02, 'max_cum_rot_deg': 2.5, 'max_cum_trans_m': 0.05}

=== SO(3) Geodesic Parameter Guard Cases ===
case                 | guard_ok | step_rot_deg | step_trans_m | cum_rot_deg | cum_trans_m | violated_rules       
---------------------+----------+--------------+--------------+-------------+-------------+----------------------
nominal_within_guard | True     | 0.45         | 0.0045       | 0.85        | 0.0098      | []                   
step_rot_rejected    | False    | 1.2          | 0.001        | 1.6         | 0.0063      | ['step_rot_exceeded']
cum_rot_rejected     | False    | 0.4          | 0.0          | 2.75        | 0.0         | ['cum_rot_exceeded'] 
yaw_wrap_180_ok      | True     | 0.4          | 0.0          | 0.4         | 0.0         | []                   
gimbal_pitch90_ok    | True     | 0.3          | 0.0          | 0.3         | 0.0         | []                   
```

### 3.3 Interpretation of Key Measured Findings \{#key-findings}

1. **Gap between OLS and robust estimation under scheduling spikes**: injecting just 5 positive-biased scheduling spikes (18–32 ms) into 120 valid samples inflates `centered_ols` offset error to **`+0.6212 ms`** and skew error to **`+7.2178 ppm`** (full-set RMSE `5.1106 ms`). By contrast, `mad_huber_irls` (8 iterations) achieves 100% precision and recall on all 5 outlier indices `[18, 42, 67, 89, 105]`, cutting offset error to **`-0.0081 ms`** and skew error to **`+0.2502 ppm`** (inlier RMSE **`0.1366 ms`**).
2. **One-hour unreset drift and spatio-temporal error**: `50.0 ppm × 3600.0 s = 180.0 ms` matches theory exactly; at $v = 1.5\ \mathrm{m/s}$, $\omega_z = 0.35\ \mathrm{rad/s}$, and $30\ \mathrm{ms}$ residual latency, along-track position error reaches `4.5 cm`, heading phase lag reaches `0.6016 deg`, and second-order lateral turn offset reaches `0.2362 mm` (JSON output also records noiseless reference OLS `residual_max_abs_s = 1.72e-14` and `mad_huber_irls` inlier max absolute residual `0.3929 ms`).
3. **Projection boundaries and observability gaps must be modeled explicitly**: the multi-depth diagnosis reproduces the scaling laws of [Extrinsics and Projection §6](/docs/foundations/perception/sensor-projection#projection-experiment) (`1° yaw` 3D lateral deviation grows from `3.49 cm @ 2 m` to `52.36 cm @ 30 m` while pixel shift stays around `14 px`; `5 cm` translation pixel shift decays from `19.43 px @ 2 m` to `1.33 px @ 30 m`). Meanwhile, the `single_axis` degenerate pair yields `max|AX - XB| = 2.22e-16` yet `lambda_min = 0.00e+00`, proving that small reprojection or matrix residuals never guarantee unique extrinsic identifiability.
4. **Lie-algebra guards eliminate Euler-angle pathologies**: in `cum_rot_rejected`, a single step of just `0.4°` (below the `0.6°` step limit) is still caught by the `2.5°` cumulative limit (`2.75°`); under both Euler-angle hazard cases—`yaw_wrap_180_ok` (`+179.8° -> -179.8°`) and `gimbal_pitch90_ok` (`pitch = +90°`)—the geodesic angular distance guard evaluates exact `0.4°` and `0.3°` steps and passes cleanly.

JSON mode additionally exposes complete `noiseless_ols` and hand-eye rotation/translation/condition-number metrics (`full_rank` achieves `max_rot_err_deg = 5.80e-15`, `max_trans_err_m = 1.65e-16`, `max_angle_diff_deg = 7.11e-15`, and `condition_number = 3.5636`), and unit tests confirm byte-for-byte identical stdout across two `--experiment all --json` subprocess invocations.

## 4. One-Command Reproduction \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/sensor-sync-calib-sandbox

# 1. Run all 14 deterministic unit tests (including the AST zero-dependency audit)
python3 -m unittest discover -s tests -v

# 2. Run all three experiment suites (human-readable tables)
python3 run_sandbox.py --experiment all

# 3. Run individual experiments or emit deterministic structured JSON
python3 run_sandbox.py --experiment all --json
python3 run_sandbox.py --experiment clock-sync --offset-ms 30 --skew-ppm 50
python3 run_sandbox.py --experiment projection
python3 run_sandbox.py --experiment guard-check
```

## 5. Verification Boundaries & Further Reading \{#references}

:::caution[Engineering Boundary Notice]
This sandbox intentionally strips out real hardware drivers, optical calibration-target corner-detection noise, rolling shutter, per-point LiDAR motion blur, IMU thermal drift, and CAN/Ethernet network queuing models so you can lock down **time-contract checks, robust skew estimation, projection-boundary rejection, hand-eye observability audits, and $\mathrm{SO}(3)$ guard logic** at near-zero cost. Production mobile-manipulation deployment still requires hardware PTP/PPS/trigger synchronization, field calibration across near/mid/far ranges and multi-axis excitation, held-out sample reprojection acceptance, and controlled release pipelines with atomic writes and automatic rollback.
:::

- Theory track: [Sensor calibration and sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [Odometry, timestamps, and state estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [Camera, LiDAR, and IMU extrinsics and projection](/docs/foundations/perception/sensor-projection) · [Online calibration, evaluation, and fault diagnosis](/docs/foundations/perception/online-calibration-diagnosis)
- Interactive lab: [Sensor Calibration Playground](/perception/sensor-calibration-playground) (currently in Chinese — this standalone micro-lab currently provides a Chinese-only UI)
- Sibling pure-stdlib sandboxes: [VLN Topo Planning Sandbox](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) · [Bimanual Cooperative Impedance Control and Internal-Force Allocation Sandbox](/docs/practices/robot-arm/bimanual-impedance-sandbox)
