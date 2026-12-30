"""Deterministic unit tests for the pure-CPU sensor sync and extrinsic calibration sandbox."""

from __future__ import annotations

import ast
import json
import math
from pathlib import Path
import subprocess
import sys
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from clock_sync import (  # noqa: E402
    ClockSample,
    align_series_linear,
    compute_timing_error_budget,
    drift_accumulation_s,
    fit_affine_clock_ols,
    fit_affine_clock_robust,
    generate_synthetic_clock_stream,
    interpolate_scalar_bounded,
    predict_host_time,
    validate_clock_samples,
)
from projection_calib import (  # noqa: E402
    CameraIntrinsics,
    GuardLimits,
    check_radial_monotonicity,
    default_hand_eye_demo_pairs,
    evaluate_extrinsic_guard,
    inv_se3,
    is_valid_so3,
    make_se3,
    mat3_det,
    mat3_frobenius_diff,
    mat3_identity,
    mat3_mul,
    mat3_transpose,
    project_point,
    rep103_optical_to_base,
    rot_x,
    rot_y,
    rot_z,
    run_projection_perturbation_diagnosis,
    se3_mul,
    so3_exp,
    so3_geodesic_angle_rad,
    so3_log,
    transform_point,
    verify_hand_eye_axxb,
)


class TestPureStdlib(unittest.TestCase):
    def test_zero_third_party_dependencies(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"clock_sync", "projection_calib", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "clock_sync.py",
            SANDBOX_DIR / "projection_calib.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "test_sensor_sync_calib_sandbox.py",
        ]
        for path in py_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")


class TestClockSync(unittest.TestCase):
    def test_input_validity_contract_rejects_bad_samples(self) -> None:
        samples = [
            ClockSample(10.0, 10.03, 10.035),           # ok
            ClockSample(0.0, 11.0, 11.005),             # zero sensor stamp
            ClockSample(math.nan, 11.1, 11.105),        # NaN
            ClockSample(math.inf, 11.2, 11.205),        # Inf
            ClockSample(True, 11.3, 11.305),            # type: ignore[arg-type] # bool
            ClockSample(9.5, 11.4, 11.405),             # backward sensor stamp
            ClockSample(10.0, 11.5, 11.505),            # duplicate sensor stamp
            ClockSample(11.0, 10.02, 10.025),           # backward host stamp
            ClockSample(11.5, 11.53, 11.50),            # negative frame age (future)
            ClockSample(12.0, 12.03, 12.60),            # stale frame age (> 0.25 s)
            ClockSample(12.5, 12.53, 12.54),            # ok
        ]
        accepted, report = validate_clock_samples(samples, max_frame_age_s=0.25)
        self.assertEqual(report.total_input, 11)
        self.assertEqual(report.accepted_count, 2)
        self.assertEqual(report.rejected_count, 9)
        self.assertEqual([s.t_sensor_s for s in accepted], [10.0, 12.5])
        self.assertEqual(report.rejected_reasons["non_positive_stamp"], 1)
        self.assertEqual(report.rejected_reasons["non_finite_or_bool_stamp"], 3)
        self.assertEqual(report.rejected_reasons["non_monotonic_sensor"], 2)
        self.assertEqual(report.rejected_reasons["non_monotonic_host"], 1)
        self.assertEqual(report.rejected_reasons["negative_frame_age"], 1)
        self.assertEqual(report.rejected_reasons["stale_frame_age"], 1)

    def test_noiseless_affine_estimation_exact_at_large_epoch(self) -> None:
        # At t0 = 100.0 s (local monotonic clock), IEEE-754 float64 resolution is ~1.4e-14 s.
        stream_local = generate_synthetic_clock_stream(
            n_samples=80,
            dt_s=0.5,
            t0_s=100.0,
            true_offset_s=0.030,
            true_skew_ppm=50.0,
            jitter_std_s=0.0,
            outlier_specs=(),
            seed=7,
        )
        ols_local = fit_affine_clock_ols(stream_local, t0_s=100.0)
        rob_local = fit_affine_clock_robust(stream_local, t0_s=100.0)
        self.assertLess(ols_local.residual_max_abs_s, 1e-12)
        self.assertAlmostEqual(ols_local.offset_s, 0.030, places=11)
        self.assertAlmostEqual(ols_local.skew_ppm, 50.0, places=6)
        self.assertEqual(rob_local.outlier_count, 0)
        self.assertLess(rob_local.inlier_max_abs_s, 1e-12)

        # At Unix epoch t0 = 1.7e9 s, float64 ULP is ~2.38e-7 s; centering keeps error within 1 ULP.
        t0 = 1_700_000_000.0
        stream = generate_synthetic_clock_stream(
            n_samples=80,
            dt_s=0.5,
            t0_s=t0,
            true_offset_s=0.030,
            true_skew_ppm=50.0,
            jitter_std_s=0.0,
            outlier_specs=(),
            seed=7,
        )
        ols = fit_affine_clock_ols(stream, t0_s=t0)
        rob = fit_affine_clock_robust(stream, t0_s=t0)
        self.assertLess(ols.residual_max_abs_s, 5e-7)
        self.assertAlmostEqual(ols.offset_s, 0.030, places=6)
        self.assertAlmostEqual(ols.skew_ppm, 50.0, places=2)
        self.assertEqual(rob.outlier_count, 0)
        self.assertLess(rob.inlier_max_abs_s, 5e-7)
        self.assertAlmostEqual(predict_host_time(t0 + 20.0, rob), t0 + 20.0 + 0.030 + 50e-6 * 20.0, places=6)

    def test_robust_mad_huber_rejects_scheduling_spikes(self) -> None:
        stream = generate_synthetic_clock_stream(seed=42)
        expected_outliers = tuple(i for i, s in enumerate(stream) if s.is_outlier_truth)
        ols = fit_affine_clock_ols(stream, t0_s=100.0)
        rob = fit_affine_clock_robust(stream, t0_s=100.0)

        self.assertEqual(rob.outlier_indices, expected_outliers)
        self.assertLess(abs(rob.offset_s - 0.030), 2e-4)
        self.assertLess(abs(rob.skew_ppm - 50.0), 3.0)
        self.assertLess(rob.inlier_rmse_s, 2.5e-4)
        # Plain OLS is visibly corrupted by the positive scheduling delay spikes.
        self.assertGreater(abs(ols.offset_s - 0.030), 5e-4)
        self.assertGreater(ols.residual_rmse_s, rob.inlier_rmse_s * 10.0)

    def test_50ppm_one_hour_accumulation_and_error_budget(self) -> None:
        acc_s = drift_accumulation_s(50.0, 3600.0)
        self.assertAlmostEqual(acc_s, 0.180, places=12)
        self.assertAlmostEqual(acc_s * 1000.0, 180.0, places=9)

        budget = compute_timing_error_budget(0.030, v_mps=1.5, omega_z_rps=0.35)
        self.assertAlmostEqual(budget.longitudinal_error_m, 0.045, places=12)
        self.assertAlmostEqual(budget.heading_error_rad, 0.0105, places=12)
        self.assertAlmostEqual(budget.heading_error_deg, math.degrees(0.0105), places=10)
        self.assertAlmostEqual(budget.lateral_second_order_m, 0.5 * 1.5 * 0.35 * 0.030 ** 2, places=12)

    def test_bounded_linear_interpolation_and_rejections(self) -> None:
        ts = [0.0, 0.1, 0.2, 1.0]
        vals = [10.0, 12.0, 14.0, 30.0]

        self.assertAlmostEqual(interpolate_scalar_bounded(ts, vals, 0.05, max_gap_s=0.5), 11.0, places=12)
        self.assertAlmostEqual(interpolate_scalar_bounded(ts, vals, 0.2, max_gap_s=0.5), 14.0, places=12)
        self.assertAlmostEqual(interpolate_scalar_bounded(ts, vals, 1.0, max_gap_s=0.5), 30.0, places=12)

        with self.assertRaises(ValueError):
            interpolate_scalar_bounded(ts, vals, -0.01, max_gap_s=0.5)
        with self.assertRaises(ValueError):
            interpolate_scalar_bounded(ts, vals, 1.01, max_gap_s=0.5)
        with self.assertRaises(ValueError):
            interpolate_scalar_bounded(ts, vals, 0.5, max_gap_s=0.5)
        with self.assertRaises(ValueError):
            interpolate_scalar_bounded([0.0, 0.2, 0.1], [1.0, 2.0, 3.0], 0.15)

        aligned = align_series_linear(ts, vals, [-0.05, 0.15, 0.60, 1.05, math.nan], max_gap_s=0.5)
        self.assertEqual([a.reason for a in aligned], ["out_of_bounds", "interpolated", "gap_exceeds_limit", "out_of_bounds", "non_finite_query"])
        self.assertAlmostEqual(aligned[1].value, 13.0, places=12)


class TestProjectionAndCalib(unittest.TestCase):
    def test_se3_chain_rep103_and_exact_inverse(self) -> None:
        R_bo = rep103_optical_to_base()
        self.assertTrue(is_valid_so3(R_bo))
        self.assertAlmostEqual(mat3_det(R_bo), 1.0, places=12)
        self.assertLess(mat3_frobenius_diff(mat3_mul(mat3_transpose(R_bo), R_bo), mat3_identity()), 1e-12)

        T_bc = make_se3(R_bo, (0.20, 0.00, 0.50))
        p_b = transform_point(T_bc, (0.0, 0.0, 2.0))
        self.assertAlmostEqual(p_b[0], 2.20, places=12)
        self.assertAlmostEqual(p_b[1], 0.00, places=12)
        self.assertAlmostEqual(p_b[2], 0.50, places=12)

        p_right = transform_point(T_bc, (0.10, 0.00, 2.00))
        self.assertAlmostEqual(p_right[1], -0.10, places=12)

        T_cb = inv_se3(T_bc)
        p_back = transform_point(T_cb, p_b)
        for a, b in zip(p_back, (0.0, 0.0, 2.0)):
            self.assertAlmostEqual(a, b, places=12)

        # Verify analytical inverse translation (-R^T t) differs from naive (-t).
        naive_t = (-0.20, 0.00, -0.50)
        exact_t = (T_cb[0][3], T_cb[1][3], T_cb[2][3])
        self.assertGreater(math.dist(naive_t, exact_t), 0.1)

        # Chain T_CL = inv(T_BC) @ T_BL
        T_bl = make_se3(rot_z(0.05), (0.0, 0.0, 0.80))
        T_cl = se3_mul(T_cb, T_bl)
        p_l = (3.0, 0.5, -0.3)
        p_via_base = transform_point(T_cb, transform_point(T_bl, p_l))
        p_via_chain = transform_point(T_cl, p_l)
        for a, b in zip(p_via_base, p_via_chain):
            self.assertAlmostEqual(a, b, places=12)

    def test_pinhole_fov_and_brown_conrady_projection(self) -> None:
        cam = CameraIntrinsics(fx=800.0, fy=800.0, cx=640.0, cy=360.0, width=1280, height=720, k1=-0.18, k2=0.03)
        hfov, vfov = cam.fov_deg()
        self.assertAlmostEqual(hfov, 77.3196, places=3)
        self.assertAlmostEqual(vfov, 48.4555, places=3)

        center = project_point((0.0, 0.0, 5.0), cam)
        self.assertTrue(center.accepted)
        self.assertAlmostEqual(center.u, 640.0, places=12)
        self.assertAlmostEqual(center.v, 360.0, places=12)

        off_axis = project_point((0.40, 0.20, 1.0), cam, apply_distortion=True)
        undist = project_point((0.40, 0.20, 1.0), cam, apply_distortion=False)
        self.assertTrue(off_axis.accepted and undist.accepted)
        # Barrel distortion (k1 < 0) pulls corners closer to the principal point.
        r_dist = math.hypot(off_axis.u - cam.cx, off_axis.v - cam.cy)
        r_undist = math.hypot(undist.u - cam.cx, undist.v - cam.cy)
        self.assertLess(r_dist, r_undist)

    def test_projection_rejects_behind_camera_fov_and_foldback(self) -> None:
        cam = CameraIntrinsics(fx=800.0, fy=800.0, cx=640.0, cy=360.0, width=1280, height=720, z_min=0.05)
        self.assertEqual(project_point((0.0, 0.0, 0.0), cam).reason, "behind_or_on_camera_plane")
        self.assertEqual(project_point((0.1, 0.1, -1.5), cam).reason, "behind_or_on_camera_plane")
        self.assertEqual(project_point((0.0, 0.0, 0.02), cam).reason, "below_min_depth")
        self.assertEqual(project_point((2.0, 0.0, 1.0), cam).reason, "out_of_fov")
        self.assertEqual(project_point((math.nan, 0.0, 1.0), cam).reason, "non_finite_point")

        # Pure k1 = -0.45 folds back analytically at r = 1 / sqrt(3 * 0.45) = 0.8606629658...
        cam_wide = CameraIntrinsics(fx=500.0, fy=500.0, cx=640.0, cy=360.0, width=1280, height=720, k1=-0.45)
        expected_r_fold = 1.0 / math.sqrt(3.0 * 0.45)
        mono_ok = check_radial_monotonicity(0.80, k1=-0.45)
        self.assertTrue(mono_ok.monotonic)
        mono_bad = check_radial_monotonicity(1.00, k1=-0.45)
        self.assertFalse(mono_bad.monotonic)
        self.assertAlmostEqual(mono_bad.fold_back_radius, expected_r_fold, places=9)

        folded = project_point((1.05, 0.0, 1.0), cam_wide)
        self.assertFalse(folded.accepted)
        self.assertTrue(folded.fold_back_detected)
        self.assertEqual(folded.reason, "radial_distortion_fold_back")

    def test_yaw_translation_sensitivity_scaling_laws(self) -> None:
        rows = run_projection_perturbation_diagnosis()
        by_d = {r.depth_m: r for r in rows}

        # Verify numerical alignment with Chapter 3 §6 reference values.
        self.assertAlmostEqual(by_d[2.0].yaw_metric_mean_cm, 3.49, delta=0.05)
        self.assertAlmostEqual(by_d[30.0].yaw_metric_mean_cm, 52.36, delta=0.05)
        self.assertAlmostEqual(by_d[2.0].yaw_px_mean, 14.16, delta=0.05)
        self.assertAlmostEqual(by_d[30.0].yaw_px_mean, 13.96, delta=0.05)
        self.assertAlmostEqual(by_d[2.0].ty_px_mean, 19.43, delta=0.05)
        self.assertAlmostEqual(by_d[30.0].ty_px_mean, 1.33, delta=0.05)
        self.assertAlmostEqual(by_d[2.0].no_distortion_px_max, 6.60, delta=0.05)
        self.assertLess(by_d[30.0].no_distortion_px_max, 0.01)

        # Scaling laws: yaw metric grows linearly with d; translation px decays ~1/d.
        ratio_metric = by_d[20.0].yaw_metric_mean_cm / by_d[2.0].yaw_metric_mean_cm
        self.assertAlmostEqual(ratio_metric, 10.0, delta=0.05)
        self.assertGreater(by_d[2.0].ty_px_mean, by_d[20.0].ty_px_mean * 9.0)

    def test_hand_eye_axxb_precision_and_observability(self) -> None:
        X, full_pairs, deg_pairs = default_hand_eye_demo_pairs()
        he_full = verify_hand_eye_axxb(X, full_pairs)
        self.assertLess(he_full.max_abs_matrix_err, 1e-13)
        self.assertLess(he_full.max_rot_err_deg, 1e-11)
        self.assertLess(he_full.max_trans_err_m, 1e-13)
        self.assertLess(he_full.max_angle_diff_deg, 1e-11)
        self.assertTrue(he_full.observable)
        self.assertGreater(he_full.min_normal_eigenvalue, 1e-2)

        he_deg = verify_hand_eye_axxb(X, deg_pairs)
        self.assertLess(he_deg.max_abs_matrix_err, 1e-13)
        self.assertFalse(he_deg.observable)
        self.assertLess(he_deg.min_normal_eigenvalue, 1e-12)

    def test_so3_log_exp_and_geodesic_guard_boundaries(self) -> None:
        # Round-trip exp(log(R)) == R across small, normal, near-pi, and exact pi regimes.
        test_rotations = [
            mat3_identity(),
            rot_x(1e-9),
            rot_z(math.radians(30.0)),
            mat3_mul(rot_y(math.pi / 2.0), rot_x(0.35)),
            rot_z(math.radians(179.99)),
            rot_x(math.pi),
            rot_y(math.pi),
            rot_z(math.pi),
        ]
        for R in test_rotations:
            w = so3_log(R)
            R_rec = so3_exp(w)
            self.assertLess(so3_geodesic_angle_rad(R, R_rec), 1e-8)

        limits = GuardLimits(max_step_rot_deg=0.60, max_step_trans_m=0.02, max_cum_rot_deg=2.50, max_cum_trans_m=0.05)
        T_anchor = make_se3(rep103_optical_to_base(), (0.20, 0.00, 0.50))
        T_prev = make_se3(mat3_mul(rot_z(math.radians(0.40)), rep103_optical_to_base()), (0.205, 0.002, 0.50))

        ev_ok = evaluate_extrinsic_guard(
            T_anchor, T_prev, make_se3(mat3_mul(rot_z(math.radians(0.85)), rep103_optical_to_base()), (0.209, 0.004, 0.50)), limits
        )
        self.assertTrue(ev_ok.guard_ok)
        self.assertEqual(ev_ok.violated_rules, ())

        ev_step = evaluate_extrinsic_guard(
            T_anchor, T_prev, make_se3(mat3_mul(rot_z(math.radians(1.60)), rep103_optical_to_base()), (0.206, 0.002, 0.50)), limits
        )
        self.assertFalse(ev_step.guard_ok)
        self.assertIn("step_rot_exceeded", ev_step.violated_rules)

        ev_cum = evaluate_extrinsic_guard(
            T_anchor,
            make_se3(mat3_mul(rot_z(math.radians(2.35)), rep103_optical_to_base()), (0.20, 0.00, 0.50)),
            make_se3(mat3_mul(rot_z(math.radians(2.75)), rep103_optical_to_base()), (0.20, 0.00, 0.50)),
            limits,
        )
        self.assertFalse(ev_cum.guard_ok)
        self.assertTrue(ev_cum.step_rot_ok)
        self.assertIn("cum_rot_exceeded", ev_cum.violated_rules)

        ev_trans = evaluate_extrinsic_guard(
            T_anchor, T_anchor, make_se3(rep103_optical_to_base(), (0.23, 0.00, 0.50)), limits
        )
        self.assertFalse(ev_trans.guard_ok)
        self.assertIn("step_trans_exceeded", ev_trans.violated_rules)

        # +/-180 deg wrap-around gives 0.40 deg geodesic step, NOT 359.60 deg.
        T_w1 = make_se3(rot_z(math.radians(179.80)), (0.0, 0.0, 0.0))
        T_w2 = make_se3(rot_z(math.radians(-179.80)), (0.0, 0.0, 0.0))
        ev_wrap = evaluate_extrinsic_guard(T_w1, T_w1, T_w2, limits)
        self.assertTrue(ev_wrap.guard_ok)
        self.assertAlmostEqual(ev_wrap.step_rot_deg, 0.40, places=9)

        # Gimbal-lock pitch = +90 deg neighborhood stays exact.
        T_g1 = make_se3(rot_y(math.pi / 2.0), (0.0, 0.0, 0.0))
        T_g2 = make_se3(mat3_mul(rot_z(math.radians(0.30)), rot_y(math.pi / 2.0)), (0.0, 0.0, 0.0))
        ev_gimbal = evaluate_extrinsic_guard(T_g1, T_g1, T_g2, limits)
        self.assertTrue(ev_gimbal.guard_ok)
        self.assertAlmostEqual(ev_gimbal.step_rot_deg, 0.30, places=9)


class TestCLI(unittest.TestCase):
    def test_cli_bit_determinism_all_experiments_and_json(self) -> None:
        cmd = [sys.executable, str(SANDBOX_DIR / "run_sandbox.py"), "--experiment", "all", "--json"]
        p1 = subprocess.run(cmd, check=True, capture_output=True, text=True)
        p2 = subprocess.run(cmd, check=True, capture_output=True, text=True)
        self.assertEqual(p1.stdout, p2.stdout)

        payload = json.loads(p1.stdout)
        for key in ("python_version", "clock_sync", "projection", "guard_check"):
            self.assertIn(key, payload)

        for exp, key in (
            ("clock-sync", "clock_sync"),
            ("projection", "projection"),
            ("guard-check", "guard_check"),
        ):
            proc = subprocess.run(
                [sys.executable, str(SANDBOX_DIR / "run_sandbox.py"), "--experiment", exp, "--json"],
                check=True,
                capture_output=True,
                text=True,
            )
            sub = json.loads(proc.stdout)
            self.assertIn(key, sub)

    def test_cli_human_readable_output(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(SANDBOX_DIR / "run_sandbox.py"), "--experiment", "all"],
            check=True,
            capture_output=True,
            text=True,
        )
        self.assertIn("Affine Clock Estimation", proc.stdout)
        self.assertIn("Multi-Depth Perturbation Diagnosis", proc.stdout)
        self.assertIn("SO(3) Geodesic Parameter Guard Cases", proc.stdout)

    def test_cli_clock_sync_title_reflects_custom_offset_and_skew(self) -> None:
        proc = subprocess.run(
            [
                sys.executable,
                str(SANDBOX_DIR / "run_sandbox.py"),
                "--experiment",
                "clock-sync",
                "--offset-ms",
                "12.5",
                "--skew-ppm",
                "80.0",
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        self.assertIn(
            "Affine Clock Estimation (true offset=12.5 ms, skew=80.0 ppm + 5 spikes)",
            proc.stdout,
        )


if __name__ == "__main__":
    unittest.main()
