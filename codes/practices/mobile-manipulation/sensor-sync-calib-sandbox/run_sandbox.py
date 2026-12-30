#!/usr/bin/env python3
"""Deterministic CLI runner for the pure-CPU sensor sync and extrinsic calibration sandbox."""

from __future__ import annotations

import argparse
import json
import math
import platform
from typing import Any, Dict, List

from clock_sync import (
    align_series_linear,
    compute_timing_error_budget,
    drift_accumulation_s,
    fit_affine_clock_ols,
    fit_affine_clock_robust,
    generate_synthetic_clock_stream,
    validate_clock_samples,
)
from projection_calib import (
    CameraIntrinsics,
    GuardLimits,
    check_radial_monotonicity,
    default_hand_eye_demo_pairs,
    evaluate_extrinsic_guard,
    inv_se3,
    make_se3,
    mat3_det,
    mat3_frobenius_diff,
    mat3_identity,
    mat3_mul,
    mat3_transpose,
    project_point,
    rep103_optical_to_base,
    rot_y,
    rot_z,
    run_projection_perturbation_diagnosis,
    verify_hand_eye_axxb,
)


def _r(value: float, digits: int = 6) -> float:
    return round(float(value), digits)


def run_clock_sync_experiment(
    *,
    seed: int = 42,
    true_offset_ms: float = 30.0,
    true_skew_ppm: float = 50.0,
    duration_check_s: float = 3600.0,
) -> Dict[str, Any]:
    raw_stream = generate_synthetic_clock_stream(
        n_samples=120,
        dt_s=1.0,
        t0_s=100.0,
        true_offset_s=true_offset_ms / 1000.0,
        true_skew_ppm=true_skew_ppm,
        jitter_std_s=0.00015,
        seed=seed,
        include_invalid_frames=True,
    )
    valid_samples, validity = validate_clock_samples(raw_stream, max_frame_age_s=0.25)
    ols = fit_affine_clock_ols(valid_samples, t0_s=100.0)
    robust = fit_affine_clock_robust(valid_samples, t0_s=100.0)

    # Also test exact noiseless reference recovery.
    clean_stream = generate_synthetic_clock_stream(
        n_samples=60,
        dt_s=1.0,
        t0_s=100.0,
        true_offset_s=true_offset_ms / 1000.0,
        true_skew_ppm=true_skew_ppm,
        jitter_std_s=0.0,
        outlier_specs=(),
        seed=seed,
    )
    clean_ols = fit_affine_clock_ols(clean_stream, t0_s=100.0)

    # Bounded linear interpolation demo (in-bounds, out-of-bounds, and gap rejection).
    ts = [0.0, 0.1, 0.2, 1.0]
    vals = [1.0, 1.2, 1.4, 3.0]
    aligned = align_series_linear(ts, vals, [-0.05, 0.15, 0.60, 1.05], max_gap_s=0.5)

    budget_30ms = compute_timing_error_budget(0.030, v_mps=1.5, omega_z_rps=0.35)
    drift_1h_s = drift_accumulation_s(true_skew_ppm, duration_check_s)

    return {
        "seed": seed,
        "true_offset_ms": _r(true_offset_ms, 3),
        "true_skew_ppm": _r(true_skew_ppm, 3),
        "validity": {
            "total_input": validity.total_input,
            "accepted_count": validity.accepted_count,
            "rejected_count": validity.rejected_count,
            "rejected_reasons": validity.rejected_reasons,
        },
        "noiseless_ols": {
            "offset_ms": _r(clean_ols.offset_s * 1000.0, 6),
            "skew_ppm": _r(clean_ols.skew_ppm, 6),
            "residual_max_abs_s": clean_ols.residual_max_abs_s,
        },
        "noisy_with_spikes": {
            "ols": {
                "offset_ms": _r(ols.offset_s * 1000.0, 4),
                "skew_ppm": _r(ols.skew_ppm, 4),
                "offset_err_ms": _r((ols.offset_s * 1000.0) - true_offset_ms, 4),
                "skew_err_ppm": _r(ols.skew_ppm - true_skew_ppm, 4),
                "residual_rmse_ms": _r(ols.residual_rmse_s * 1000.0, 4),
                "residual_max_abs_ms": _r(ols.residual_max_abs_s * 1000.0, 4),
            },
            "mad_huber_irls": {
                "offset_ms": _r(robust.offset_s * 1000.0, 4),
                "skew_ppm": _r(robust.skew_ppm, 4),
                "offset_err_ms": _r((robust.offset_s * 1000.0) - true_offset_ms, 4),
                "skew_err_ppm": _r(robust.skew_ppm - true_skew_ppm, 4),
                "inlier_count": robust.inlier_count,
                "outlier_count": robust.outlier_count,
                "outlier_indices": list(robust.outlier_indices),
                "inlier_rmse_ms": _r(robust.inlier_rmse_s * 1000.0, 4),
                "inlier_max_abs_ms": _r(robust.inlier_max_abs_s * 1000.0, 4),
                "iterations": robust.iterations,
            },
        },
        "drift_accumulation": {
            "skew_ppm": _r(true_skew_ppm, 3),
            "duration_s": _r(duration_check_s, 1),
            "accumulated_offset_ms": _r(drift_1h_s * 1000.0, 4),
        },
        "timing_error_budget_30ms": {
            "v_mps": _r(budget_30ms.v_mps, 2),
            "omega_z_rps": _r(budget_30ms.omega_z_rps, 2),
            "longitudinal_error_cm": _r(budget_30ms.longitudinal_error_m * 100.0, 4),
            "heading_error_deg": _r(budget_30ms.heading_error_deg, 4),
            "lateral_second_order_mm": _r(budget_30ms.lateral_second_order_m * 1000.0, 4),
        },
        "bounded_alignment_demo": [
            {
                "t_query_s": _r(a.t_query_s, 3),
                "accepted": a.accepted,
                "reason": a.reason,
                "value": None if a.value is None else _r(a.value, 4),
            }
            for a in aligned
        ],
    }


def run_projection_experiment() -> Dict[str, Any]:
    R_bo = rep103_optical_to_base()
    ortho_err = mat3_frobenius_diff(mat3_mul(mat3_transpose(R_bo), R_bo), mat3_identity())
    det_r = mat3_det(R_bo)

    T_bc = make_se3(R_bo, (0.20, 0.00, 0.50))
    inv_T = inv_se3(T_bc)
    inv_roundtrip_err = max(
        abs(sum(T_bc[i][k] * inv_T[k][j] for k in range(4)) - (1.0 if i == j else 0.0))
        for i in range(4)
        for j in range(4)
    )

    cam_pinhole = CameraIntrinsics(fx=800.0, fy=800.0, cx=640.0, cy=360.0, width=1280, height=720, k1=-0.18, k2=0.03)
    hfov_deg, vfov_deg = cam_pinhole.fov_deg()

    # Boundary rejections: behind camera, out of FOV, and wide-angle radial fold-back.
    behind = project_point((0.0, 0.0, -2.0), cam_pinhole)
    out_fov = project_point((2.0, 0.0, 1.0), cam_pinhole)
    cam_fold = CameraIntrinsics(fx=500.0, fy=500.0, cx=640.0, cy=360.0, width=1280, height=720, k1=-0.45, k2=0.0)
    fold_report = check_radial_monotonicity(1.10, k1=cam_fold.k1, k2=cam_fold.k2)
    folded = project_point((1.05, 0.0, 1.0), cam_fold)

    pert_rows = run_projection_perturbation_diagnosis()
    X, full_pairs, deg_pairs = default_hand_eye_demo_pairs()
    he_full = verify_hand_eye_axxb(X, full_pairs)
    he_deg = verify_hand_eye_axxb(X, deg_pairs)

    return {
        "rep103_check": {
            "det": _r(det_r, 9),
            "ortho_frobenius_err": ortho_err,
            "se3_inverse_max_err": inv_roundtrip_err,
        },
        "camera_fov_deg": {
            "hfov": _r(hfov_deg, 2),
            "vfov": _r(vfov_deg, 2),
        },
        "boundary_checks": {
            "behind_camera": {"accepted": behind.accepted, "reason": behind.reason},
            "out_of_fov": {"accepted": out_fov.accepted, "reason": out_fov.reason, "u": _r(out_fov.u or 0.0, 2)},
            "radial_fold_back": {
                "accepted": folded.accepted,
                "reason": folded.reason,
                "fold_back_detected": folded.fold_back_detected,
                "fold_back_radius": None if fold_report.fold_back_radius is None else _r(fold_report.fold_back_radius, 4),
                "min_derivative": _r(fold_report.min_derivative, 4),
            },
        },
        "perturbation_diagnosis": [
            {
                "depth_m": _r(r.depth_m, 1),
                "yaw_metric_mean_cm": _r(r.yaw_metric_mean_cm, 2),
                "yaw_px_mean": _r(r.yaw_px_mean, 2),
                "ty_px_mean": _r(r.ty_px_mean, 2),
                "no_distortion_px_max": _r(r.no_distortion_px_max, 2),
                "analytic_yaw_metric_cm": _r(r.analytic_yaw_metric_cm, 2),
                "analytic_yaw_px": _r(r.analytic_yaw_px, 2),
                "analytic_ty_px": _r(r.analytic_ty_px, 2),
            }
            for r in pert_rows
        ],
        "hand_eye_axxb": {
            "full_rank": {
                "pair_count": he_full.pair_count,
                "max_abs_matrix_err": he_full.max_abs_matrix_err,
                "max_rot_err_deg": he_full.max_rot_err_deg,
                "max_trans_err_m": he_full.max_trans_err_m,
                "max_angle_diff_deg": he_full.max_angle_diff_deg,
                "min_normal_eigenvalue": _r(he_full.min_normal_eigenvalue, 6),
                "condition_number": None if he_full.condition_number is None else _r(he_full.condition_number, 4),
                "observable": he_full.observable,
            },
            "single_axis_degenerate": {
                "pair_count": he_deg.pair_count,
                "max_abs_matrix_err": he_deg.max_abs_matrix_err,
                "min_normal_eigenvalue": he_deg.min_normal_eigenvalue,
                "condition_number": he_deg.condition_number,
                "observable": he_deg.observable,
            },
        },
    }


def run_guard_check_experiment() -> Dict[str, Any]:
    limits = GuardLimits(max_step_rot_deg=0.60, max_step_trans_m=0.02, max_cum_rot_deg=2.50, max_cum_trans_m=0.05)

    # Case 1: Nominal small step inside both step & cumulative bounds.
    T_anchor = make_se3(rep103_optical_to_base(), (0.20, 0.00, 0.50))
    T_prev = make_se3(mat3_mul(rot_z(math.radians(0.40)), rep103_optical_to_base()), (0.205, 0.002, 0.50))
    T_cand_ok = make_se3(mat3_mul(rot_z(math.radians(0.85)), rep103_optical_to_base()), (0.209, 0.004, 0.50))

    # Case 2: Excessive single step rotation (1.20 deg > 0.60 deg).
    T_cand_step = make_se3(mat3_mul(rot_z(math.radians(1.60)), rep103_optical_to_base()), (0.206, 0.002, 0.50))

    # Case 3: Small step from prev (+0.40 deg), but cumulative drift from anchor (+2.75 deg > 2.50 deg).
    T_prev_drift = make_se3(mat3_mul(rot_z(math.radians(2.35)), rep103_optical_to_base()), (0.20, 0.00, 0.50))
    T_cand_cum = make_se3(mat3_mul(rot_z(math.radians(2.75)), rep103_optical_to_base()), (0.20, 0.00, 0.50))

    # Case 4: +/-180 deg yaw wrap-around (geodesic step is 0.40 deg, NOT 359.60 deg).
    T_wrap_anchor = make_se3(rot_z(math.radians(179.80)), (0.0, 0.0, 0.0))
    T_wrap_cand = make_se3(rot_z(math.radians(-179.80)), (0.0, 0.0, 0.0))

    # Case 5: Gimbal-lock neighborhood (pitch = +90 deg) still yields exact geodesic step.
    T_gimbal_anchor = make_se3(rot_y(math.pi / 2.0), (0.0, 0.0, 0.0))
    T_gimbal_cand = make_se3(mat3_mul(rot_z(math.radians(0.30)), rot_y(math.pi / 2.0)), (0.0, 0.0, 0.0))

    cases = [
        ("nominal_within_guard", evaluate_extrinsic_guard(T_anchor, T_prev, T_cand_ok, limits)),
        ("step_rot_rejected", evaluate_extrinsic_guard(T_anchor, T_prev, T_cand_step, limits)),
        ("cum_rot_rejected", evaluate_extrinsic_guard(T_anchor, T_prev_drift, T_cand_cum, limits)),
        ("yaw_wrap_180_ok", evaluate_extrinsic_guard(T_wrap_anchor, T_wrap_anchor, T_wrap_cand, limits)),
        ("gimbal_pitch90_ok", evaluate_extrinsic_guard(T_gimbal_anchor, T_gimbal_anchor, T_gimbal_cand, limits)),
    ]

    return {
        "limits": {
            "max_step_rot_deg": limits.max_step_rot_deg,
            "max_step_trans_m": limits.max_step_trans_m,
            "max_cum_rot_deg": limits.max_cum_rot_deg,
            "max_cum_trans_m": limits.max_cum_trans_m,
        },
        "cases": [
            {
                "case": name,
                "guard_ok": ev.guard_ok,
                "step_rot_deg": _r(ev.step_rot_deg, 4),
                "step_trans_m": _r(ev.step_trans_m, 4),
                "cum_rot_deg": _r(ev.cum_rot_deg, 4),
                "cum_trans_m": _r(ev.cum_trans_m, 4),
                "violated_rules": list(ev.violated_rules),
            }
            for name, ev in cases
        ],
    }


def _print_table(title: str, rows: List[Dict[str, Any]]) -> None:
    print(f"\n=== {title} ===")
    if not rows:
        return
    headers = list(rows[0].keys())
    widths = {h: max(len(h), *(len(str(row[h])) for row in rows)) for h in headers}
    print(" | ".join(h.ljust(widths[h]) for h in headers))
    print("-+-".join("-" * widths[h] for h in headers))
    for row in rows:
        print(" | ".join(str(row[h]).ljust(widths[h]) for h in headers))


def run_experiments(
    experiment: str,
    *,
    seed: int = 42,
    true_offset_ms: float = 30.0,
    true_skew_ppm: float = 50.0,
    duration_check_s: float = 3600.0,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "python_version": platform.python_version(),
        "experiment": experiment,
    }
    if experiment in ("all", "clock-sync"):
        payload["clock_sync"] = run_clock_sync_experiment(
            seed=seed,
            true_offset_ms=true_offset_ms,
            true_skew_ppm=true_skew_ppm,
            duration_check_s=duration_check_s,
        )
    if experiment in ("all", "projection"):
        payload["projection"] = run_projection_experiment()
    if experiment in ("all", "guard-check"):
        payload["guard_check"] = run_guard_check_experiment()
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU sensor clock synchronization and camera-LiDAR extrinsic calibration sandbox"
    )
    parser.add_argument(
        "--experiment",
        choices=("all", "clock-sync", "projection", "guard-check"),
        default="all",
        help="Experiment suite to execute (default: all)",
    )
    parser.add_argument("--seed", type=int, default=42, help="Deterministic RNG seed (default: 42)")
    parser.add_argument("--offset-ms", type=float, default=30.0, help="True clock offset in ms (default: 30.0)")
    parser.add_argument("--skew-ppm", type=float, default=50.0, help="True clock skew in ppm (default: 50.0)")
    parser.add_argument(
        "--duration-check-s",
        type=float,
        default=3600.0,
        help="Drift accumulation horizon in seconds (default: 3600.0)",
    )
    parser.add_argument("--json", action="store_true", help="Emit deterministic structured JSON")
    args = parser.parse_args()

    payload = run_experiments(
        args.experiment,
        seed=args.seed,
        true_offset_ms=args.offset_ms,
        true_skew_ppm=args.skew_ppm,
        duration_check_s=args.duration_check_s,
    )

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False))
        return 0

    print(f"Sensor Sync & Extrinsic Calibration Sandbox (Python {payload['python_version']})")

    if "clock_sync" in payload:
        cs = payload["clock_sync"]
        val = cs["validity"]
        ols = cs["noisy_with_spikes"]["ols"]
        rob = cs["noisy_with_spikes"]["mad_huber_irls"]
        print(
            f"\n[clock-sync] total={val['total_input']} accepted={val['accepted_count']} "
            f"rejected={val['rejected_count']} reasons={val['rejected_reasons']}"
        )
        _print_table(
            f"Affine Clock Estimation (true offset={cs['true_offset_ms']:.1f} ms, skew={cs['true_skew_ppm']:.1f} ppm + 5 spikes)",
            [
                {
                    "method": "centered_ols",
                    "offset_ms": ols["offset_ms"],
                    "offset_err_ms": ols["offset_err_ms"],
                    "skew_ppm": ols["skew_ppm"],
                    "skew_err_ppm": ols["skew_err_ppm"],
                    "outliers": 0,
                    "rmse_ms": ols["residual_rmse_ms"],
                },
                {
                    "method": "mad_huber_irls",
                    "offset_ms": rob["offset_ms"],
                    "offset_err_ms": rob["offset_err_ms"],
                    "skew_ppm": rob["skew_ppm"],
                    "skew_err_ppm": rob["skew_err_ppm"],
                    "outliers": rob["outlier_count"],
                    "rmse_ms": rob["inlier_rmse_ms"],
                },
            ],
        )
        da = cs["drift_accumulation"]
        tb = cs["timing_error_budget_30ms"]
        print(
            f"drift_accumulation: {da['skew_ppm']} ppm * {da['duration_s']} s = {da['accumulated_offset_ms']} ms"
        )
        print(
            f"timing_error_budget (dt=30 ms, v={tb['v_mps']} m/s, w={tb['omega_z_rps']} rad/s): "
            f"dx={tb['longitudinal_error_cm']} cm, dtheta={tb['heading_error_deg']} deg, "
            f"dy_2nd={tb['lateral_second_order_mm']} mm"
        )
        print(f"robust_outlier_indices={rob['outlier_indices']}")
        _print_table("Bounded Linear Alignment Demo", cs["bounded_alignment_demo"])

    if "projection" in payload:
        pr = payload["projection"]
        print(
            f"\n[projection] REP-103 det={pr['rep103_check']['det']} "
            f"ortho_err={pr['rep103_check']['ortho_frobenius_err']:.2e} "
            f"se3_inv_err={pr['rep103_check']['se3_inverse_max_err']:.2e} "
            f"HFOV={pr['camera_fov_deg']['hfov']} deg VFOV={pr['camera_fov_deg']['vfov']} deg"
        )
        _print_table("Multi-Depth Perturbation Diagnosis", pr["perturbation_diagnosis"])
        bc = pr["boundary_checks"]
        print(
            f"boundary_checks: behind={bc['behind_camera']['reason']}, "
            f"out_of_fov={bc['out_of_fov']['reason']} (u={bc['out_of_fov']['u']}), "
            f"fold_back={bc['radial_fold_back']['reason']} "
            f"(r_fold={bc['radial_fold_back']['fold_back_radius']}, min_df={bc['radial_fold_back']['min_derivative']})"
        )
        he_f = pr["hand_eye_axxb"]["full_rank"]
        he_d = pr["hand_eye_axxb"]["single_axis_degenerate"]
        print(
            f"AX=XB full_rank: max|AX-XB|={he_f['max_abs_matrix_err']:.2e}, "
            f"lambda_min={he_f['min_normal_eigenvalue']}, observable={he_f['observable']}"
        )
        print(
            f"AX=XB single_axis: max|AX-XB|={he_d['max_abs_matrix_err']:.2e}, "
            f"lambda_min={he_d['min_normal_eigenvalue']:.2e}, observable={he_d['observable']}"
        )

    if "guard_check" in payload:
        gc = payload["guard_check"]
        print(f"\n[guard-check] limits={gc['limits']}")
        _print_table("SO(3) Geodesic Parameter Guard Cases", gc["cases"])

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
