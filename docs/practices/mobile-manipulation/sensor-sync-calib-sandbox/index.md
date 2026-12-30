---
title: "传感器时间同步与外参投影校验沙盒"
sidebar_label: "传感器同步与标定沙盒"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "纯 Python 3 标准库感知标定最小闭环沙盒：仿射时钟偏斜与 MAD/Huber 稳健估计、输入契约与有界线性插值、SE(3)/REP-103 与 Brown-Conrady 畸变折返边界、AX=XB 可观性、多深度外参敏感度及 SO(3) 李代数参数守卫。"
---

# 传感器时间同步与外参投影校验沙盒

在移动操作与多传感器感知链路中，真正让人难以定位的故障往往不是后端优化器不够复杂，而是**输入时钟契约失守、调度尖峰拉偏偏斜估计、外参求逆符号写反、大广角畸变多项式悄然折返，或在线更新绕过了李代数越界守卫**。仅凭理论公式阅读，读者很容易在下面五个工程问题上产生盲区：

1. **同样是仿射时钟拟合，为什么几帧操作系统调度尖峰就能把普通最小二乘（OLS）的斜率带偏？**
2. **在接近 $1.7 \times 10^9\ \mathrm{s}$ 的 Unix 纪元时间戳下，为什么直接回归会损失有效精度，必须先中心化？**
3. **广角镜头的 Brown-Conrady 多项式在什么归一化半径开始发生“非单调折返”，如何用闭式导数精确拦截？**
4. **眼在手上 $AX = XB$ 满足 `max|AX - XB| ~ 1e-16`，为什么仍可能因为单转轴退化导致平移分量不可观？**
5. **用欧拉角差值做在线外参守卫时，为什么会在 $\pm 180^\circ$ 环绕和 $\pm 90^\circ$ 万向锁附近误拦或失灵？**

为此，本实战在 [`codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/sensor-sync-calib-sandbox) 交付一套**纯 Python 3 标准库**（零第三方依赖、无需 GPU / ROS 2 / OpenCV / NumPy）的感知标定最小闭环沙盒，直接串联站内感知理论第 2–4 章，配套 14 项确定性 `unittest` 单元测试与三实验子命令 CLI。

:::note[验证边界与参数来源声明]
本沙盒为**纯 CPU 合成时钟与刚体/成像几何最小闭环验证原型**，不运行真实相机/LiDAR 驱动、PTP/PPS 硬件对时、卷帘快门/逐点运动去畸变实拍数据或真机热漂移标定。

文中参数（`true_offset_ms = 30.0`、`true_skew_ppm = 50.0`、`jitter_std_s = 0.00015`、内参 `fx = fy = 800.0`、畸变 `k1 = -0.18, k2 = 0.03` 以及守卫阈值 `0.60° / 0.02 m / 2.50° / 0.05 m`）均为**对齐感知理论第 2–4 章的确定性教学合成参数**，并非任何特定商用传感器的出厂实测指标。
:::

## 1. 沙盒定位与模块架构 \{#architecture}

沿用同级 [VLN 拓扑规划沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) 的扁平纯标准库结构，沙盒由 3 个运行模块与 1 套确定性单元测试组成：

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>--experiment {all,clock-sync,projection,guard-check} / --json"]
    CLK["clock_sync.py<br/>输入契约 · 中心化 OLS · Theil-Sen/Huber/MAD · 有界插值"]
    PRJ["projection_calib.py<br/>SE(3)/REP-103 · Brown-Conrady 折返 · AX=XB · SO(3) 守卫"]
    TEST["tests/test_sensor_sync_calib_sandbox.py<br/>14 项零依赖确定性 unittest + AST 审计"]

    CLI --> CLK
    CLI --> PRJ
    PRJ -->|"复用 is_finite_real 数值校验"| CLK
    TEST -.->|"AST 依赖审计与契约断言"| CLI
    TEST -.->|"时钟与插值边界测试"| CLK
    TEST -.->|"几何 / 可观性 / 守卫测试"| PRJ
```

| 文件 | 核心职责 | 关键接口 |
| :--- | :--- | :--- |
| `clock_sync.py` | 仿射时钟偏移/偏斜建模、输入契约校验、调度尖峰合成注入、OLS 与 MAD/Huber 稳健估计、有界线性插值与时空一阶/二阶误差公式 | `ClockSample`、`validate_clock_samples`、`fit_affine_clock_ols`、`fit_affine_clock_robust`、`drift_accumulation_s`、`compute_timing_error_budget`、`interpolate_scalar_bounded`、`align_series_linear` |
| `projection_calib.py` | 列向量 $\mathrm{SE}(3)$ 链与解析逆、REP-103 `FLU <-> RDF` 旋转、针孔与 Brown-Conrady 投影及闭式径向折返检测、$AX = XB$ 一致性与可观性、多深度扰动诊断、$\mathrm{SO}(3)$ 测地角距守卫 | `CameraIntrinsics`、`rep103_optical_to_base`、`inv_se3`、`check_radial_monotonicity`、`project_point`、`verify_hand_eye_axxb`、`run_projection_perturbation_diagnosis`、`so3_exp`、`so3_log`、`evaluate_extrinsic_guard` |
| `run_sandbox.py` | 确定性 CLI，支持分实验输出可读表格或 `allow_nan=False` 结构化 JSON，支持种子与偏置/偏斜/时长覆写 | `run_clock_sync_experiment`、`run_projection_experiment`、`run_guard_check_experiment`、`main` |
| `tests/test_sensor_sync_calib_sandbox.py` | AST 零第三方依赖审计、契约拒收、大纪元精度、尖峰剔除、偏斜累积、插值断档、投影边界、敏感度标度律、手眼退化、`±180°`/万向锁守卫与 CLI 比特级确定性 | `TestPureStdlib`、`TestClockSync`、`TestProjectionAndCalib`、`TestCLI` |

## 2. 理论对齐与核心算法推导 \{#math-and-algorithms}

### 2.1 中心化仿射时钟模型与 MAD/Huber 稳健估计 \{#clock-sync-model}

承接 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency) 的仿射时钟模型，令参考起点为 $t_0$，传感器原始时间戳为 $t_s(k)$，主控参考时间戳为 $t_h(k)$。定义相对时间 $u_k = t_s(k) - t_0$ 与观测钟差 $y_k = t_h(k) - t_s(k)$，可将映射方程改写为抗大纪元相消误差的中心化形式：

$$
\begin{equation}\label{eq:ssc-affine-clock}
\begin{aligned}
t_h(k) &= t_0 + (1 + \alpha)\bigl(t_s(k) - t_0\bigr) + \Delta t_0 + \epsilon_k, \\
y_k &= t_h(k) - t_s(k) = \Delta t_0 + \alpha\,u_k + \epsilon_k
\end{aligned}
\end{equation}
$$

式 $\eqref{eq:ssc-affine-clock}$ 中各符号含义与量纲如下：

| 符号 | 含义与量纲 | 实现要点 |
| :--- | :--- | :--- |
| $t_0, t_s(k), t_h(k)$ | 参考起点、传感器采样戳与主控参考戳（$\mathrm{s}$） | 进入估计前先经 `validate_clock_samples` 过滤非有限、`bool`、零/负戳、非单调及负/超龄帧 |
| $u_k, y_k$ | 相对采样时长与直接观测钟差（$\mathrm{s}$） | 减去 $t_0$ 后避免 Unix 纪元量级（约 $1.7 \times 10^9\ \mathrm{s}$）平方项丢失有效位数 |
| $\alpha, \Delta t_0$ | 晶振频差偏斜率（无量纲，常以 $\mathrm{ppm}=10^{-6}$ 表示）与 $t_0$ 处固定偏移（$\mathrm{s}$） | 时长 $T$ 内累积偏移为 $\alpha T$；例如 $50\ \mathrm{ppm} \times 3600\ \mathrm{s} = 180.0\ \mathrm{ms}$ |
| $\epsilon_k$ | 高斯抖动与非对称正向调度尖峰（$\mathrm{s}$） | 驱动排队/仲裁尖峰呈单侧正偏，会严重拉偏普通最小二乘斜率 |

给定非负权重 $w_k$，记加权均值 $\bar{u} = \frac{\sum w_k u_k}{\sum w_k}$、$\bar{y} = \frac{\sum w_k y_k}{\sum w_k}$，中心化加权最小二乘闭合解为：

$$
\begin{equation}\label{eq:ssc-centered-ols}
\hat{\alpha} = \frac{\sum_k w_k (u_k - \bar{u})(y_k - \bar{y})}{\sum_k w_k (u_k - \bar{u})^2},
\qquad
\widehat{\Delta t}_0 = \bar{y} - \hat{\alpha}\bar{u}
\end{equation}
$$

为了避免单侧调度尖峰在第一步就污染初值，`fit_affine_clock_robust` 执行三段确定性流程：

1. **Theil-Sen 确定性中位斜率初始化**：对严格递增时间戳配对 $(i, j)$ 取斜率中位数 $\alpha^{(0)}$，再取截距中位数 $\Delta t_0^{(0)}$（零随机性，在离群比例低于约 $29\%$ 时稳定收敛）；
2. **MAD 尺度与 Huber IRLS 迭代**：计算残差 $r_k = y_k - (\Delta t_0 + \alpha u_k)$，以 $\hat{\sigma} = \max\bigl(1.4826\,\operatorname{median}|r_k - \operatorname{median}(r)|,\; 10^{-9}\bigr)$ 估计鲁棒尺度，令阈值 $\delta = 1.345\,\hat{\sigma}$，权重取 $w_k = 1$（$|r_k|\le \delta$）或 $\delta / |r_k|$（$|r_k| > \delta$），重复代入式 $\eqref{eq:ssc-centered-ols}$ 直至参数变化低于 `1e-12`；
3. **MAD 离群剔除与内点精拟合**：剔除满足 $|r_k - \operatorname{median}(r)| > 3.5\,\hat{\sigma}$ 的异常帧，在内点集上执行无偏等权 OLS 精拟合，并同步输出被剔除索引与内点 `RMSE`。

此外，对任意给定查询时刻 $t_q$，`interpolate_scalar_bounded` 使用二分查找定位相邻帧 $t_i \le t_q \le t_{i+1}$，当 $t_q$ 越过序列起止边界（`out_of_bounds`）或相邻帧间隔超过 `max_gap_s`（`gap_exceeds_limit`）时**严格拒收**，禁止静默外推或跨丢包黑洞线性补全。

### 2.2 SE(3) 链、Brown-Conrady 畸变折返解析判据与 AX=XB 可观性 \{#projection-and-axxb}

承接 [相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection#se3-and-frame-conventions)，`projection_calib.py` 严格采用列向量约定 $T_{CL} = T_{BC}^{-1} T_{BL}$ 与解析逆矩阵 $[R^\top,\; -R^\top \mathbf{t};\; \mathbf{0}^\top,\; 1]$（杜绝 $-\mathbf{t}$ 常见误写），内置 REP-103 正前向旋转矩阵 $R_{\text{base},\text{opt}}$ 并实时校验 $R^\top R = I_3$ 与 $\det(R)=+1$。

在针孔与 Brown-Conrady 前向投影中，除严格校验 $Z_C > Z_{\min} > 0$（防止相机后方点倒映）与图像边界 $0 \le u < W,\; 0 \le v < H$ 外，本沙盒针对大视场畸变多项式的**非单调折返**（fold-back）给出了闭式检测条件：令 $u = r^2 = x_n^2 + y_n^2$，径向畸变映射 $f(r) = r(1 + k_1 r^2 + k_2 r^4 + k_3 r^6)$ 保持单调递增的充要条件为其在 $[0, r^2]$ 上导数恒正：

$$
\begin{equation}\label{eq:ssc-radial-fold}
g(u) \equiv f'(\sqrt{u}) = 1 + 3 k_1 u + 5 k_2 u^2 + 7 k_3 u^3 > 0,
\qquad
\forall\, u \in [0,\, r^2]
\end{equation}
$$

由于式 $\eqref{eq:ssc-radial-fold}$ 中 $g(u)$ 是关于 $u$ 的三次多项式，其驻点只需解二次方程 $g'(u) = 3 k_1 + 10 k_2 u + 21 k_3 u^2 = 0$ 即可精确枚举！比较端点 $\{0, r^2\}$ 与区间内实根处 $g(u)$ 的最小值：一旦 $\min g(u) \le 0$，即用二分法精确定位首个折返半径 $r_{\text{fold}}$ 并拒收该点（标记 `radial_distortion_fold_back`）。例如纯 $k_1 = -0.45$ 时，解析折返临界半径为 $r_{\text{fold}} = 1 / \sqrt{3 \times 0.45} \approx 0.8607$。

在手眼一致性审计中，对于眼在手上相对运动对 $A_k = (T_{BE}^{(j)})^{-1} T_{BE}^{(i)}$ 与 $B_k = T_{CT}^{(j)}(T_{CT}^{(i)})^{-1}$，除验证 `max|A_k X - X B_k|` 与相似变换角度不变量 $|\theta(A_k) - \theta(B_k)|$ 外，模块显式累加平移法矩阵：

$$
M^\top M = \sum_k (R_{A_k} - I_3)^\top (R_{A_k} - I_3) \in \mathbb{R}^{3 \times 3}
$$

并用纯标准库经典 Jacobi 旋转求解最小/最大特征值与条件数。当仅包含单转轴激励（如纯绕 $z$ 轴平面转弯）时，$\lambda_{\min}(M^\top M) = 0$，即使残差达机器零级仍被准确判定为 **`observable = False`**。

### 2.3 SO(3) 李代数测地角距守卫 \{#so3-param-guard}

承接 [在线标定、评测与故障诊断](/docs/foundations/perception/online-calibration-diagnosis#lie-algebra-param-guards)，守卫同时约束**相对上一版单步变化**与**相对可信锚点累计变化**：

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

`so3_log` 按角度分三段数值稳定求解：$\theta < 10^{-6}$ 时用泰勒展开避免 $0/\sin 0$；常规区间用 $\theta/(2\sin\theta)$；接近 $\pi$（$\theta \ge \pi - 10^{-4}$）时从 $(R + I_3)/2$ 最大对角元提取单位转轴并结合反对称部分定号，确保在 `±180°` 环绕与 `pitch = ±90°` 万向锁邻域均返回精确最小测地角。

## 3. 实测验证结果：纯 CPU · Python 3.14.5 \{#experiments}

以下全部输出均在本机 `codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/` 下真实执行 `Python 3.14.5` 获取（零第三方包）。

### 3.1 确定性单元测试（14 项全部通过） \{#unit-tests}

执行 `python3 -m unittest discover -s tests -v` 的真实输出：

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

说明：`test_noiseless_affine_estimation_exact_at_large_epoch` 同时验证了本地单调时钟（`t0 = 100.0 s`，最大残差 `< 1e-12 s`）与 Unix 纪元量级（`t0 = 1.7e9 s`，IEEE-754 `float64` 单 ULP 约 `2.38e-7 s`，中心化后残差 `< 5e-7 s`），直观展示了中心化对消除大纪元数值退化的必要性。

### 3.2 全量 CLI 对照输出（`--experiment all`） \{#cli-output}

直接摘自 `python3 run_sandbox.py --experiment all`：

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

### 3.3 关键实测结论解读 \{#key-findings}

1. **调度尖峰对 OLS 与稳健估计的差距**：在 120 帧有效样本中仅注入 5 帧正偏调度尖峰（18–32 ms），`centered_ols` 偏移误差即扩大至 **`+0.6212 ms`**、偏斜误差达 **`+7.2178 ppm`**（全量 RMSE `5.1106 ms`）；而 `mad_huber_irls`（8 轮迭代）以 100% 精确率/召回率捕获全部 5 个离群索引 `[18, 42, 67, 89, 105]`，将偏移误差压至 **`-0.0081 ms`**、偏斜误差压至 **`+0.2502 ppm`**（内点 RMSE **`0.1366 ms`**）。
2. **一小时未重置漂移与时空误差**：`50.0 ppm × 3600.0 s = 180.0 ms` 与理论完全吻合；在 $v = 1.5\ \mathrm{m/s}$、$\omega_z = 0.35\ \mathrm{rad/s}$、残余延迟 $30\ \mathrm{ms}$ 下，沿航向位置偏差 `4.5 cm`、航向相位滞后 `0.6016 deg`、转弯二阶横向偏移 `0.2362 mm`（JSON 输出亦记录无噪参考 OLS `residual_max_abs_s = 1.72e-14` 及 `mad_huber_irls` 内点最大绝对残差 `0.3929 ms`）。
3. **投影边界与可观性缺口必须显式建模**：多深度诊断精确复现了 [外参与投影 §6](/docs/foundations/perception/sensor-projection#projection-experiment) 的标度律（`1° yaw` 三维横向偏差从 `3.49 cm @ 2 m` 增至 `52.36 cm @ 30 m`，像素偏差稳定约 `14 px`；`5 cm` 平移像素偏差从 `19.43 px @ 2 m` 衰减至 `1.33 px @ 30 m`）。同时，`single_axis` 退化对虽给出 `max|AX - XB| = 2.22e-16`，但最小特征值 `lambda_min = 0.00e+00`，证明“残差小”绝不等于“外参唯一可解”。
4. **李代数守卫消除欧拉角病态**：`cum_rot_rejected` 中单步变化仅 `0.4°`（低于步长限值 `0.6°`），仍被累计上限 `2.5°` 拦截（`2.75°`）；而在 `yaw_wrap_180_ok`（`+179.8° -> -179.8°`）与 `gimbal_pitch90_ok`（`pitch = +90°`）两种欧拉角高危场景下，测地角距守卫均准确输出 `0.4°` 与 `0.3°` 并正常放行。

JSON 模式下额外包含完整 `noiseless_ols` 与手眼旋转/平移/条件数明细（实测 `full_rank` 组 `max_rot_err_deg = 5.80e-15`、`max_trans_err_m = 1.65e-16`、`max_angle_diff_deg = 7.11e-15`、`condition_number = 3.5636`），两次子进程调用 `--experiment all --json` 的标准输出已由单测确认字节级完全一致。

## 4. 一键复现命令 \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/sensor-sync-calib-sandbox

# 1. 运行全部 14 项确定性单元测试（含 AST 零依赖审计）
python3 -m unittest discover -s tests -v

# 2. 运行全部三组实验（可读表格）
python3 run_sandbox.py --experiment all

# 3. 单独运行子实验或输出确定性结构化 JSON
python3 run_sandbox.py --experiment all --json
python3 run_sandbox.py --experiment clock-sync --offset-ms 30 --skew-ppm 50
python3 run_sandbox.py --experiment projection
python3 run_sandbox.py --experiment guard-check
```

## 5. 验证边界与关联阅读 \{#references}

:::caution[工程边界提示]
本沙盒刻意剥离了真实硬件驱动、光学标定靶角点检测噪声、卷帘快门、LiDAR 逐点运动模糊、IMU 温漂与 CAN/Ethernet 网络排队模型，用于低成本固化**时间契约校验、稳健偏斜估计、投影边界拒收、手眼可观性审计与 $\mathrm{SO}(3)$ 守卫逻辑**。真实移动操作机器人上线仍须结合：硬件 PTP/PPS/触发对时、覆盖近中远与多轴激励的实地标定、留出样本重投影验收，以及带原子写入与自动回滚的受控发布流水线。
:::

- 理论主线：[传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection) · [在线标定、评测与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)
- 交互实验：[传感器标定交互实验](/perception/sensor-calibration-playground)（注：当前独立微实验页面仅提供中文界面）
- 同系列纯标准库沙盒：[VLN 拓扑规划与防死循环沙盒](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) · [双臂协同阻抗与内力沙盒](/docs/practices/robot-arm/bimanual-impedance-sandbox)
