"""Pure-stdlib affine clock synchronization, input contract checks, and bounded alignment.

Aligns with docs/foundations/perception/2.odo-timestamps-state-estimation.md (Eq. eq:odo-clock-skew):
    t_h(k) = t_0 + (1 + alpha) * (t_s(k) - t_0) + delta_t_0 + eps_k
Rewritten in centered offset coordinates u_k = t_s(k) - t_0, y_k = t_h(k) - t_s(k) to avoid
floating-point cancellation at large Unix epoch timestamps:
    y_k = delta_t_0 + alpha * u_k + eps_k
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
import math
import random
from typing import Dict, List, Optional, Sequence, Tuple


def is_finite_real(value: object) -> bool:
    """Return True iff value is a finite int/float and explicitly NOT a bool."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


@dataclass(frozen=True)
class ClockSample:
    """Single paired timestamp observation between a sensor clock and host reference clock."""

    t_sensor_s: float
    t_host_s: float
    receive_time_s: Optional[float] = None
    is_outlier_truth: bool = False


@dataclass(frozen=True)
class ValidityReport:
    """Summary returned by input-validity contract filtering."""

    total_input: int
    accepted_count: int
    rejected_count: int
    rejected_reasons: Dict[str, int]
    rejected_indices: Tuple[int, ...]


@dataclass(frozen=True)
class AffineClockEstimate:
    """Estimated affine clock model parameters and residual diagnostics."""

    method: str
    t0_s: float
    offset_s: float
    skew_ratio: float
    skew_ppm: float
    residual_rmse_s: float
    residual_max_abs_s: float
    inlier_count: int
    outlier_count: int
    outlier_indices: Tuple[int, ...]
    inlier_rmse_s: float
    inlier_max_abs_s: float
    iterations: int


@dataclass(frozen=True)
class TimingErrorBudget:
    """First-order longitudinal/heading and second-order lateral error from residual latency."""

    delta_t_res_s: float
    v_mps: float
    omega_z_rps: float
    longitudinal_error_m: float
    heading_error_rad: float
    heading_error_deg: float
    lateral_second_order_m: float


@dataclass(frozen=True)
class AlignedMeasurement:
    """Outcome of querying a scalar time series via bounded linear interpolation."""

    t_query_s: float
    accepted: bool
    reason: str
    value: Optional[float]
    left_index: Optional[int]
    right_index: Optional[int]
    gap_s: Optional[float]


def _median(values: Sequence[float]) -> float:
    if not values:
        raise ValueError("Cannot compute median of an empty sequence.")
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2 == 1:
        return s[mid]
    return 0.5 * (s[mid - 1] + s[mid])


def validate_clock_samples(
    samples: Sequence[ClockSample],
    *,
    reject_zero_stamp: bool = True,
    require_monotonic_host: bool = True,
    max_frame_age_s: float = 0.25,
) -> Tuple[List[ClockSample], ValidityReport]:
    """Enforce fail-closed input-validity contracts before clock estimation.

    Checks performed in order for each incoming sample:
      1. Finite non-bool sensor/host timestamps.
      2. Strictly positive timestamps when reject_zero_stamp is True (rejects zero/negative stamps).
      3. Strictly monotonic sensor timestamp relative to the last accepted sample.
      4. Strictly monotonic host timestamp relative to the last accepted sample (optional).
      5. When receive_time_s is present: finite non-bool, non-negative frame age (no future host
         timestamp), and frame age <= max_frame_age_s.
    """
    if not is_finite_real(max_frame_age_s) or float(max_frame_age_s) < 0.0:
        raise ValueError("max_frame_age_s must be a finite non-negative number.")

    accepted: List[ClockSample] = []
    reasons: Dict[str, int] = {}
    rejected_indices: List[int] = []
    last_sensor: Optional[float] = None
    last_host: Optional[float] = None

    def reject(idx: int, reason: str) -> None:
        reasons[reason] = reasons.get(reason, 0) + 1
        rejected_indices.append(idx)

    for idx, sample in enumerate(samples):
        if not (is_finite_real(sample.t_sensor_s) and is_finite_real(sample.t_host_s)):
            reject(idx, "non_finite_or_bool_stamp")
            continue
        t_s = float(sample.t_sensor_s)
        t_h = float(sample.t_host_s)

        if reject_zero_stamp and (t_s <= 0.0 or t_h <= 0.0):
            reject(idx, "non_positive_stamp")
            continue
        if last_sensor is not None and t_s <= last_sensor:
            reject(idx, "non_monotonic_sensor")
            continue
        if require_monotonic_host and last_host is not None and t_h <= last_host:
            reject(idx, "non_monotonic_host")
            continue

        t_recv: Optional[float] = None
        if sample.receive_time_s is not None:
            if not is_finite_real(sample.receive_time_s):
                reject(idx, "non_finite_or_bool_receive_time")
                continue
            t_recv = float(sample.receive_time_s)
            age_s = t_recv - t_h
            if age_s < 0.0:
                reject(idx, "negative_frame_age")
                continue
            if age_s > float(max_frame_age_s):
                reject(idx, "stale_frame_age")
                continue

        accepted.append(
            ClockSample(
                t_sensor_s=t_s,
                t_host_s=t_h,
                receive_time_s=t_recv,
                is_outlier_truth=bool(sample.is_outlier_truth),
            )
        )
        last_sensor = t_s
        last_host = t_h

    report = ValidityReport(
        total_input=len(samples),
        accepted_count=len(accepted),
        rejected_count=len(rejected_indices),
        rejected_reasons=dict(sorted(reasons.items())),
        rejected_indices=tuple(rejected_indices),
    )
    return accepted, report


def generate_synthetic_clock_stream(
    *,
    n_samples: int = 120,
    dt_s: float = 1.0,
    t0_s: float = 100.0,
    true_offset_s: float = 0.030,
    true_skew_ppm: float = 50.0,
    jitter_std_s: float = 0.00015,
    outlier_specs: Sequence[Tuple[int, float]] = (
        (18, 0.018),
        (42, 0.025),
        (67, 0.032),
        (89, 0.021),
        (105, 0.029),
    ),
    base_rx_latency_s: float = 0.004,
    seed: int = 42,
    include_invalid_frames: bool = False,
) -> List[ClockSample]:
    """Generate a deterministic synthetic sensor-host clock stream with optional spikes/faults."""
    if n_samples < 2:
        raise ValueError("n_samples must be at least 2.")
    if dt_s <= 0.0 or not is_finite_real(dt_s):
        raise ValueError("dt_s must be finite and positive.")
    if jitter_std_s < 0.0 or not is_finite_real(jitter_std_s):
        raise ValueError("jitter_std_s must be finite and non-negative.")

    rng = random.Random(seed)
    alpha = true_skew_ppm * 1e-6
    outlier_map = {int(idx): float(delay_s) for idx, delay_s in outlier_specs}

    stream: List[ClockSample] = []
    for k in range(n_samples):
        u_k = k * dt_s
        t_s = t0_s + u_k
        eps_k = rng.gauss(0.0, jitter_std_s) if jitter_std_s > 0.0 else 0.0
        spike_s = outlier_map.get(k, 0.0)
        t_h = t0_s + (1.0 + alpha) * u_k + true_offset_s + eps_k + spike_s
        t_recv = t_h + base_rx_latency_s
        stream.append(
            ClockSample(
                t_sensor_s=t_s,
                t_host_s=t_h,
                receive_time_s=t_recv,
                is_outlier_truth=k in outlier_map,
            )
        )

    if include_invalid_frames and n_samples >= 60:
        faults = [
            (5, ClockSample(t_sensor_s=0.0, t_host_s=t0_s + 5.0, receive_time_s=t0_s + 5.004)),
            (12, ClockSample(t_sensor_s=math.nan, t_host_s=t0_s + 12.0, receive_time_s=t0_s + 12.004)),
            (25, ClockSample(t_sensor_s=t0_s + 23.0, t_host_s=t0_s + 25.0, receive_time_s=t0_s + 25.004)),
            (38, ClockSample(t_sensor_s=t0_s + 37.5, t_host_s=t0_s + 37.6, receive_time_s=t0_s + 38.4)),
            (51, ClockSample(t_sensor_s=t0_s + 50.5, t_host_s=t0_s + 50.6, receive_time_s=t0_s + 50.55)),
        ]
        # Insert in reverse index order so original sample indices stay predictable.
        for pos, bad in reversed(faults):
            stream.insert(pos, bad)

    return stream


def _weighted_centered_ols(
    us: Sequence[float],
    ys: Sequence[float],
    weights: Sequence[float],
) -> Tuple[float, float]:
    w_sum = sum(weights)
    if w_sum <= 0.0:
        raise ValueError("Sum of weights must be strictly positive.")
    u_bar = sum(w * u for w, u in zip(weights, us)) / w_sum
    y_bar = sum(w * y for w, y in zip(weights, ys)) / w_sum
    s_uu = sum(w * (u - u_bar) ** 2 for w, u in zip(weights, us))
    if s_uu <= 0.0:
        raise ValueError("Sensor timestamps have zero variance; skew is unobservable.")
    s_uy = sum(w * (u - u_bar) * (y - y_bar) for w, u, y in zip(weights, us, ys))
    alpha = s_uy / s_uu
    offset = y_bar - alpha * u_bar
    return offset, alpha


def _theil_sen_init(us: Sequence[float], ys: Sequence[float]) -> Tuple[float, float]:
    """Deterministic pairwise-median slope initializer for high outlier robustness."""
    n = len(us)
    if n < 2:
        raise ValueError("At least 2 samples are required.")
    stride = 1 if n <= 200 else max(1, n // 150)
    slopes: List[float] = []
    for i in range(0, n - 1, stride):
        ui, yi = us[i], ys[i]
        for j in range(i + 1, n, stride):
            du = us[j] - ui
            if du > 0.0:
                slopes.append((ys[j] - yi) / du)
    if not slopes:
        raise ValueError("Cannot compute initial slope: no strictly increasing timestamp pairs.")
    alpha0 = _median(slopes)
    offset0 = _median([y - alpha0 * u for u, y in zip(us, ys)])
    return offset0, alpha0


def _build_estimate(
    method: str,
    t0_s: float,
    offset_s: float,
    alpha: float,
    us: Sequence[float],
    ys: Sequence[float],
    outlier_indices: Sequence[int],
    iterations: int,
) -> AffineClockEstimate:
    outlier_set = set(outlier_indices)
    residuals = [y - (offset_s + alpha * u) for u, y in zip(us, ys)]
    inlier_res = [r for idx, r in enumerate(residuals) if idx not in outlier_set]
    n_all = len(residuals)
    rmse_all = math.sqrt(sum(r * r for r in residuals) / n_all)
    max_abs_all = max(abs(r) for r in residuals)
    if inlier_res:
        inlier_rmse = math.sqrt(sum(r * r for r in inlier_res) / len(inlier_res))
        inlier_max = max(abs(r) for r in inlier_res)
    else:
        inlier_rmse = rmse_all
        inlier_max = max_abs_all

    return AffineClockEstimate(
        method=method,
        t0_s=t0_s,
        offset_s=offset_s,
        skew_ratio=alpha,
        skew_ppm=alpha * 1e6,
        residual_rmse_s=rmse_all,
        residual_max_abs_s=max_abs_all,
        inlier_count=len(inlier_res),
        outlier_count=len(outlier_set),
        outlier_indices=tuple(sorted(outlier_set)),
        inlier_rmse_s=inlier_rmse,
        inlier_max_abs_s=inlier_max,
        iterations=iterations,
    )


def fit_affine_clock_ols(
    samples: Sequence[ClockSample],
    *,
    t0_s: Optional[float] = None,
) -> AffineClockEstimate:
    """Fit t_h - t_s = offset + alpha * (t_s - t_0) via centered ordinary least squares."""
    if len(samples) < 2:
        raise ValueError("fit_affine_clock_ols requires at least 2 valid samples.")
    ref_t0 = float(samples[0].t_sensor_s) if t0_s is None else float(t0_s)
    us = [float(s.t_sensor_s) - ref_t0 for s in samples]
    ys = [float(s.t_host_s) - float(s.t_sensor_s) for s in samples]
    weights = [1.0] * len(samples)
    offset, alpha = _weighted_centered_ols(us, ys, weights)
    return _build_estimate("centered_ols", ref_t0, offset, alpha, us, ys, (), iterations=1)


def fit_affine_clock_robust(
    samples: Sequence[ClockSample],
    *,
    t0_s: Optional[float] = None,
    mad_threshold: float = 3.5,
    huber_k: float = 1.345,
    scale_floor_s: float = 1e-9,
    max_iter: int = 25,
    tol: float = 1e-12,
) -> AffineClockEstimate:
    """Fit affine clock parameters using Theil-Sen init, Huber IRLS, and MAD outlier rejection."""
    if len(samples) < 3:
        raise ValueError("fit_affine_clock_robust requires at least 3 valid samples.")
    if mad_threshold <= 0.0 or huber_k <= 0.0 or scale_floor_s <= 0.0:
        raise ValueError("mad_threshold, huber_k, and scale_floor_s must be positive.")

    ref_t0 = float(samples[0].t_sensor_s) if t0_s is None else float(t0_s)
    us = [float(s.t_sensor_s) - ref_t0 for s in samples]
    ys = [float(s.t_host_s) - float(s.t_sensor_s) for s in samples]

    offset, alpha = _theil_sen_init(us, ys)
    iterations = 0

    for it in range(1, max_iter + 1):
        iterations = it
        residuals = [y - (offset + alpha * u) for u, y in zip(us, ys)]
        med_r = _median(residuals)
        mad = _median([abs(r - med_r) for r in residuals])
        sigma = max(1.4826 * mad, scale_floor_s)
        delta = huber_k * sigma

        weights = [1.0 if abs(r) <= delta else delta / abs(r) for r in residuals]
        new_offset, new_alpha = _weighted_centered_ols(us, ys, weights)
        if abs(new_offset - offset) <= tol and abs(new_alpha - alpha) <= tol:
            offset, alpha = new_offset, new_alpha
            break
        offset, alpha = new_offset, new_alpha

    # Identify outliers via MAD on the converged Huber residuals, then refit clean OLS on inliers.
    final_res = [y - (offset + alpha * u) for u, y in zip(us, ys)]
    med_final = _median(final_res)
    mad_final = _median([abs(r - med_final) for r in final_res])
    sigma_final = max(1.4826 * mad_final, scale_floor_s)
    outlier_indices = [
        idx for idx, r in enumerate(final_res) if abs(r - med_final) > mad_threshold * sigma_final
    ]

    inlier_count = len(samples) - len(outlier_indices)
    if inlier_count >= 2:
        outlier_set = set(outlier_indices)
        in_us = [u for idx, u in enumerate(us) if idx not in outlier_set]
        in_ys = [y for idx, y in enumerate(ys) if idx not in outlier_set]
        offset, alpha = _weighted_centered_ols(in_us, in_ys, [1.0] * len(in_us))

    return _build_estimate(
        "mad_huber_irls",
        ref_t0,
        offset,
        alpha,
        us,
        ys,
        outlier_indices,
        iterations=iterations,
    )


def predict_host_time(t_sensor_s: float, estimate: AffineClockEstimate) -> float:
    """Map a raw sensor timestamp onto the host reference clock using an affine estimate."""
    if not is_finite_real(t_sensor_s):
        raise ValueError("t_sensor_s must be finite and not bool.")
    return estimate.t0_s + (1.0 + estimate.skew_ratio) * (float(t_sensor_s) - estimate.t0_s) + estimate.offset_s


def drift_accumulation_s(skew_ppm: float, duration_s: float) -> float:
    """Accumulated clock offset delta_t = alpha * duration_s caused by crystal skew."""
    if not (is_finite_real(skew_ppm) and is_finite_real(duration_s)):
        raise ValueError("skew_ppm and duration_s must be finite numbers.")
    return (float(skew_ppm) * 1e-6) * float(duration_s)


def compute_timing_error_budget(
    delta_t_res_s: float,
    *,
    v_mps: float = 1.5,
    omega_z_rps: float = 0.35,
) -> TimingErrorBudget:
    """Evaluate spatial and heading error formulas from Eq. eq:odo-clock-skew."""
    if not (is_finite_real(delta_t_res_s) and is_finite_real(v_mps) and is_finite_real(omega_z_rps)):
        raise ValueError("Timing error budget inputs must be finite numbers.")
    dt = float(delta_t_res_s)
    v = float(v_mps)
    w = float(omega_z_rps)
    longitudinal = v * dt
    heading_rad = w * dt
    lateral_2nd = 0.5 * v * w * dt * dt
    return TimingErrorBudget(
        delta_t_res_s=dt,
        v_mps=v,
        omega_z_rps=w,
        longitudinal_error_m=longitudinal,
        heading_error_rad=heading_rad,
        heading_error_deg=math.degrees(heading_rad),
        lateral_second_order_m=lateral_2nd,
    )


def interpolate_scalar_bounded(
    timestamps_s: Sequence[float],
    values: Sequence[float],
    t_query_s: float,
    *,
    max_gap_s: float = 0.5,
) -> float:
    """Perform bounded linear interpolation on a strictly increasing series (no extrapolation)."""
    if len(timestamps_s) != len(values) or len(timestamps_s) < 2:
        raise ValueError("timestamps_s and values must have equal length >= 2.")
    if not is_finite_real(t_query_s):
        raise ValueError("t_query_s must be finite and not bool.")
    if not is_finite_real(max_gap_s) or float(max_gap_s) <= 0.0:
        raise ValueError("max_gap_s must be finite and positive.")

    ts = [float(t) for t in timestamps_s]
    vs = [float(v) for v in values]
    for i, (t, v) in enumerate(zip(timestamps_s, values)):
        if not (is_finite_real(t) and is_finite_real(v)):
            raise ValueError(f"Non-finite or bool entry at index {i}.")
        if i > 0 and ts[i] <= ts[i - 1]:
            raise ValueError("timestamps_s must be strictly increasing.")

    tq = float(t_query_s)
    if tq < ts[0] or tq > ts[-1]:
        raise ValueError(f"Query timestamp {tq} lies outside [{ts[0]}, {ts[-1]}]; extrapolation disabled.")

    pos = bisect_right(ts, tq)
    if pos == len(ts):
        # Exact match on the final sample.
        return vs[-1]
    left = pos - 1
    right = pos
    if tq == ts[left]:
        return vs[left]
    gap = ts[right] - ts[left]
    if gap > float(max_gap_s):
        raise ValueError(f"Interpolation gap {gap:.6f}s exceeds max_gap_s={float(max_gap_s):.6f}s.")
    u = (tq - ts[left]) / gap
    return (1.0 - u) * vs[left] + u * vs[right]


def align_series_linear(
    timestamps_s: Sequence[float],
    values: Sequence[float],
    query_times_s: Sequence[float],
    *,
    max_gap_s: float = 0.5,
) -> List[AlignedMeasurement]:
    """Align a scalar series to query timestamps, recording explicit rejection reasons."""
    results: List[AlignedMeasurement] = []
    ts_ok = len(timestamps_s) == len(values) and len(timestamps_s) >= 2
    if not ts_ok:
        raise ValueError("timestamps_s and values must have equal length >= 2.")
    for i, (t, v) in enumerate(zip(timestamps_s, values)):
        if not (is_finite_real(t) and is_finite_real(v)):
            raise ValueError(f"Non-finite or bool entry at index {i}.")
        if i > 0 and float(t) <= float(timestamps_s[i - 1]):
            raise ValueError("timestamps_s must be strictly increasing.")

    ts = [float(t) for t in timestamps_s]
    for q in query_times_s:
        if not is_finite_real(q):
            results.append(AlignedMeasurement(float("nan") if isinstance(q, float) else 0.0, False, "non_finite_query", None, None, None, None))
            continue
        tq = float(q)
        if tq < ts[0] or tq > ts[-1]:
            results.append(AlignedMeasurement(tq, False, "out_of_bounds", None, None, None, None))
            continue
        pos = bisect_right(ts, tq)
        if pos == len(ts):
            results.append(AlignedMeasurement(tq, True, "exact_endpoint", float(values[-1]), len(ts) - 1, len(ts) - 1, 0.0))
            continue
        left, right = pos - 1, pos
        gap = ts[right] - ts[left]
        if tq == ts[left]:
            results.append(AlignedMeasurement(tq, True, "exact_knot", float(values[left]), left, left, 0.0))
            continue
        if gap > float(max_gap_s):
            results.append(AlignedMeasurement(tq, False, "gap_exceeds_limit", None, left, right, gap))
            continue
        val = interpolate_scalar_bounded(timestamps_s, values, tq, max_gap_s=max_gap_s)
        results.append(AlignedMeasurement(tq, True, "interpolated", val, left, right, gap))
    return results
