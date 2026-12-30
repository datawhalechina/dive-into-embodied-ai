"""Pure-stdlib system identification (SysID) & residual calibration core.

Identifies output-shaft parameters theta = (J, b, tau_c) and discrete pure
command delay d_ticks in [0, d_max] for:

    0.5 * (tau_cmd[k - d] + tau_cmd[k - d - 1])
      ~= J * ddq[k] + b * dq[k] + tau_c * tanh(dq[k] / v0)

using ZOH midpoint torque alignment to match central-difference ddq[k] to O(dt^2).

Key numerical hygiene features:
1. Central-difference angular acceleration estimation strictly excluding edges.
2. Identical aligned window [d_max + 1, N - 2] across all delay candidates d.
3. Optional non-saturation masking so clipped commands do not bias theta.
4. Column-normalized regressor matrix with pure-stdlib 3x3 symmetric Jacobi
   eigendecomposition for a scale-invariant condition number kappa.
5. Partial-pivoting Gaussian elimination solving ridge-regularized normal
   equations (Phi_norm^T Phi_norm + lambda I) theta_norm = Phi_norm^T y.
6. Honest raw physical validity reporting without silent parameter clamping.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from actuator_model import (
    ActuatorParams,
    ReferenceFn,
    SensorNoiseConfig,
    SimulationTrace,
    generate_holdout_reference,
    generate_rich_id_reference,
    inverse_dynamics_torque,
    make_poor_excitation_reference,
    require_finite_real,
    require_int,
    simulate_actuator,
)

EXPERIMENT_NAMES: tuple[str, ...] = (
    "nominal_id",
    "delay_mismatch",
    "friction_saturation",
    "excitation_poor",
)


@dataclass(frozen=True)
class SysIdFit:
    """Identification result for a single candidate delay d_ticks."""

    delay_ticks: int
    inertia_hat: float
    damping_hat: float
    coulomb_hat: float
    raw_physically_valid: bool
    n_window_ticks: int
    n_samples_used: int
    n_excluded_saturated: int
    residual_energy: float
    residual_mse: float
    residual_rmse: float
    condition_number: float
    gram_eigenvalues: tuple[float, float, float]
    col_norms: tuple[float, float, float]
    ridge_lambda: float
    exclude_saturated: bool


@dataclass(frozen=True)
class HoldoutEval:
    """Comparison of initial CAD guess vs identified model on held-out data."""

    window_start: int
    window_end: int
    residual_energy_before: float
    residual_energy_after: float
    residual_rmse_before: float
    residual_rmse_after: float
    energy_reduction_pct: float
    tracking_q_rmse_before: float
    tracking_q_rmse_after: float
    tracking_dq_rmse_before: float
    tracking_dq_rmse_after: float
    tracking_rmse_reduction_pct: float
    eval_trace_rows: tuple[dict[str, float | int | bool | str], ...]


@dataclass(frozen=True)
class ExperimentConfig:
    """Full reproducible configuration for one SysID sandbox experiment."""

    name: str
    description: str
    true_params: ActuatorParams
    initial_guess: tuple[float, float, float, int]  # (J0, b0, tau_c0, d0)
    dt: float
    substeps: int
    n_id_steps: int
    n_eval_steps: int
    d_max: int
    ridge_lambda: float
    kappa_warn_threshold: float
    id_kp: float
    id_kd: float
    eval_kp: float
    eval_kd: float
    noise: SensorNoiseConfig
    id_seed: int
    eval_seed: int
    exclude_saturated: bool
    excitation_kind: str  # "rich" or "poor"
    excitation_scale: float
    sat_tol: float = 1e-6


@dataclass(frozen=True)
class ExperimentResult:
    """Complete result bundle for one experiment."""

    config: ExperimentConfig
    selected_fit: SysIdFit
    delay_sweep: tuple[SysIdFit, ...]
    baseline_fit: SysIdFit | None  # diagnostic comparison fit (e.g., naive d=0 or unmasked)
    baseline_label: str | None
    holdout: HoldoutEval
    id_saturated_count: int
    id_saturation_ratio: float
    param_rel_errors: dict[str, float]
    calibrated: bool
    warnings: tuple[str, ...]


def central_diff_accel(dq: Sequence[float], dt: float) -> tuple[list[float], int, int]:
    """Compute central-difference angular acceleration strictly on [1, N-2].

    Returns (ddq_full, first_valid_idx, last_valid_idx), where boundary entries
    0 and N-1 are filled with 0.0 and must never be used by callers.
    """
    step_dt = require_finite_real(dt, "dt")
    if step_dt <= 0.0:
        raise ValueError(f"dt must be > 0, got {step_dt}.")
    n = len(dq)
    if n < 3:
        raise ValueError(f"Need at least 3 samples for central difference, got {n}.")
    vals = [require_finite_real(v, f"dq[{i}]") for i, v in enumerate(dq)]
    ddq = [0.0] * n
    inv_2dt = 0.5 / step_dt
    for k in range(1, n - 1):
        ddq[k] = (vals[k + 1] - vals[k - 1]) * inv_2dt
    return ddq, 1, n - 2


def jacobi_eigenvalues_3x3(
    matrix: Sequence[Sequence[float]],
    *,
    tol: float = 1e-13,
    max_sweeps: int = 64,
) -> tuple[tuple[float, float, float], tuple[tuple[float, float, float], ...]]:
    """Pure-stdlib symmetric 3x3 Jacobi eigendecomposition.

    Returns (sorted_eigenvalues_asc, eigenvectors_as_columns_3x3).
    """
    if len(matrix) != 3 or any(len(row) != 3 for row in matrix):
        raise ValueError("Input matrix must be 3x3.")
    eps = require_finite_real(tol, "tol")
    if eps <= 0.0:
        raise ValueError(f"tol must be > 0, got {eps}.")
    sweeps = require_int(max_sweeps, "max_sweeps", minimum=1)

    a = [
        [require_finite_real(matrix[i][j], f"matrix[{i}][{j}]") for j in range(3)]
        for i in range(3)
    ]
    for i in range(3):
        for j in range(i + 1, 3):
            if abs(a[i][j] - a[j][i]) > 1e-9 * max(1.0, abs(a[i][j]), abs(a[j][i])):
                raise ValueError(f"Input matrix must be symmetric: a[{i}][{j}] != a[{j}][{i}].")
            avg = 0.5 * (a[i][j] + a[j][i])
            a[i][j] = avg
            a[j][i] = avg

    v = [
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 0.0, 1.0],
    ]

    pairs = ((0, 1), (0, 2), (1, 2))
    for _ in range(sweeps):
        p, q = max(pairs, key=lambda idx: abs(a[idx[0]][idx[1]]))
        off = abs(a[p][q])
        diag_scale = max(1.0, abs(a[0][0]), abs(a[1][1]), abs(a[2][2]))
        if off <= eps * diag_scale:
            break

        app = a[p][p]
        aqq = a[q][q]
        apq = a[p][q]
        tau = (aqq - app) / (2.0 * apq)
        sign_tau = 1.0 if tau >= 0.0 else -1.0
        t = sign_tau / (abs(tau) + math.sqrt(1.0 + tau * tau))
        c = 1.0 / math.sqrt(1.0 + t * t)
        s = t * c

        a[p][p] = app - t * apq
        a[q][q] = aqq + t * apq
        a[p][q] = 0.0
        a[q][p] = 0.0

        r = 3 - p - q
        arp = a[r][p]
        arq = a[r][q]
        a[r][p] = c * arp - s * arq
        a[p][r] = a[r][p]
        a[r][q] = s * arp + c * arq
        a[q][r] = a[r][q]

        for row in range(3):
            vrp = v[row][p]
            vrq = v[row][q]
            v[row][p] = c * vrp - s * vrq
            v[row][q] = s * vrp + c * vrq

    order = sorted(range(3), key=lambda i: a[i][i])
    evals = (a[order[0]][order[0]], a[order[1]][order[1]], a[order[2]][order[2]])
    evecs = tuple(
        tuple(v[row][col] for col in order)
        for row in range(3)
    )
    return evals, evecs


def solve_linear_3x3(
    matrix: Sequence[Sequence[float]],
    rhs: Sequence[float],
    *,
    pivot_tol: float = 1e-15,
) -> tuple[float, float, float]:
    """Solve 3x3 linear system M x = rhs using Gaussian elimination with partial pivoting."""
    if len(matrix) != 3 or any(len(row) != 3 for row in matrix):
        raise ValueError("matrix must be 3x3.")
    if len(rhs) != 3:
        raise ValueError("rhs must have length 3.")
    tol = require_finite_real(pivot_tol, "pivot_tol")
    if tol <= 0.0:
        raise ValueError(f"pivot_tol must be > 0, got {tol}.")

    aug = [
        [
            require_finite_real(matrix[i][0], f"matrix[{i}][0]"),
            require_finite_real(matrix[i][1], f"matrix[{i}][1]"),
            require_finite_real(matrix[i][2], f"matrix[{i}][2]"),
            require_finite_real(rhs[i], f"rhs[{i}]"),
        ]
        for i in range(3)
    ]

    for col in range(3):
        pivot_row = max(range(col, 3), key=lambda r: abs(aug[r][col]))
        if abs(aug[pivot_row][col]) < tol:
            raise ValueError(f"Singular or nearly singular 3x3 matrix at column {col}.")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]
        pivot = aug[col][col]
        for row in range(col + 1, 3):
            factor = aug[row][col] / pivot
            aug[row][col] = 0.0
            for j in range(col + 1, 4):
                aug[row][j] -= factor * aug[col][j]

    x = [0.0, 0.0, 0.0]
    for row in (2, 1, 0):
        acc = aug[row][3]
        for j in range(row + 1, 3):
            acc -= aug[row][j] * x[j]
        val = acc / aug[row][row]
        if not math.isfinite(val):
            raise ValueError("Linear solver produced non-finite solution.")
        x[row] = val
    return x[0], x[1], x[2]


def fit_ridge_for_delay(
    dq: Sequence[float],
    tau_cmd: Sequence[float],
    dt: float,
    *,
    delay_ticks: int,
    d_max: int,
    friction_vel_scale: float,
    tau_max: float,
    ridge_lambda: float = 1e-6,
    exclude_saturated: bool = True,
    sat_tol: float = 1e-6,
    tau_noise_offset: Sequence[float] | None = None,
) -> SysIdFit:
    """Fit (J, b, tau_c) by column-normalized ridge regression at delay d_ticks.

    All candidates d in [0, d_max] are evaluated on the identical aligned index
    window k in [d_max + 1, N - 2] inclusive.
    """
    n = len(dq)
    if n != len(tau_cmd):
        raise ValueError(f"dq length ({n}) must equal tau_cmd length ({len(tau_cmd)}).")
    if tau_noise_offset is not None and len(tau_noise_offset) != n:
        raise ValueError("tau_noise_offset length must match dq length.")

    step_dt = require_finite_real(dt, "dt")
    d = require_int(delay_ticks, "delay_ticks", minimum=0)
    dmax = require_int(d_max, "d_max", minimum=0)
    v0 = require_finite_real(friction_vel_scale, "friction_vel_scale")
    tmax = require_finite_real(tau_max, "tau_max")
    lam = require_finite_real(ridge_lambda, "ridge_lambda")
    tol = require_finite_real(sat_tol, "sat_tol")
    if d > dmax:
        raise ValueError(f"delay_ticks ({d}) must be <= d_max ({dmax}).")
    if v0 <= 0.0:
        raise ValueError(f"friction_vel_scale must be > 0, got {v0}.")
    if tmax <= 0.0:
        raise ValueError(f"tau_max must be > 0, got {tmax}.")
    if lam < 0.0:
        raise ValueError(f"ridge_lambda must be >= 0, got {lam}.")
    if tol < 0.0:
        raise ValueError(f"sat_tol must be >= 0, got {tol}.")
    if n < dmax + 5:
        raise ValueError(f"Need at least d_max + 5 = {dmax + 5} samples, got {n}.")

    tau_vals = [require_finite_real(v, f"tau_cmd[{i}]") for i, v in enumerate(tau_cmd)]
    noise_vals = (
        [0.0] * n
        if tau_noise_offset is None
        else [require_finite_real(v, f"tau_noise[{i}]") for i, v in enumerate(tau_noise_offset)]
    )
    ddq, _, _ = central_diff_accel(dq, step_dt)
    dq_vals = [require_finite_real(v, f"dq[{i}]") for i, v in enumerate(dq)]

    win_start = dmax + 1
    win_end = n - 2  # inclusive
    n_window = win_end - win_start + 1

    rows: list[tuple[float, float, float]] = []
    targets: list[float] = []
    excluded = 0
    for k in range(win_start, win_end + 1):
        cmd_cur = tau_vals[k - d]
        cmd_prev = tau_vals[k - d - 1]
        is_sat = (abs(cmd_cur) >= (tmax - tol)) or (abs(cmd_prev) >= (tmax - tol))
        if exclude_saturated and is_sat:
            excluded += 1
            continue
        # ZOH midpoint alignment matches central-difference acceleration at t_k to O(dt^2):
        # J * (dq[k+1] - dq[k-1]) / (2*dt) + b*dq[k] + tau_c*tanh(dq[k]/v0)
        #   ~= 0.5 * (tau_eff[k-1] + tau_eff[k])
        tau_mid = 0.5 * (cmd_cur + cmd_prev)
        rows.append((ddq[k], dq_vals[k], math.tanh(dq_vals[k] / v0)))
        targets.append(tau_mid + noise_vals[k])

    n_used = len(rows)
    if n_used < 3:
        raise ValueError(
            f"Only {n_used} usable samples remain for delay_ticks={d} "
            f"(excluded_saturated={excluded}); need at least 3."
        )

    col_sq = [0.0, 0.0, 0.0]
    for r0, r1, r2 in rows:
        col_sq[0] += r0 * r0
        col_sq[1] += r1 * r1
        col_sq[2] += r2 * r2
    col_norms = (math.sqrt(col_sq[0]), math.sqrt(col_sq[1]), math.sqrt(col_sq[2]))
    if any(norm <= 1e-12 for norm in col_norms):
        raise ValueError("Degenerate zero-energy regressor column encountered.")

    s0, s1, s2 = col_norms
    gram = [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]
    rhs = [0.0, 0.0, 0.0]
    for (r0, r1, r2), y in zip(rows, targets):
        n0 = r0 / s0
        n1 = r1 / s1
        n2 = r2 / s2
        gram[0][0] += n0 * n0
        gram[0][1] += n0 * n1
        gram[0][2] += n0 * n2
        gram[1][1] += n1 * n1
        gram[1][2] += n1 * n2
        gram[2][2] += n2 * n2
        rhs[0] += n0 * y
        rhs[1] += n1 * y
        rhs[2] += n2 * y
    gram[1][0] = gram[0][1]
    gram[2][0] = gram[0][2]
    gram[2][1] = gram[1][2]

    evals, _ = jacobi_eigenvalues_3x3(gram)
    lam_min, lam_max = evals[0], evals[2]
    if lam_min <= 1e-15:
        kappa = 1e12
    else:
        kappa = math.sqrt(max(0.0, lam_max) / lam_min)

    reg_gram = [
        [gram[i][j] + (lam if i == j else 0.0) for j in range(3)]
        for i in range(3)
    ]
    theta_norm = solve_linear_3x3(reg_gram, rhs)
    j_hat = theta_norm[0] / s0
    b_hat = theta_norm[1] / s1
    tc_hat = theta_norm[2] / s2

    res_energy = 0.0
    for (r0, r1, r2), y in zip(rows, targets):
        pred = j_hat * r0 + b_hat * r1 + tc_hat * r2
        err = y - pred
        res_energy += err * err

    mse = res_energy / float(n_used)
    rmse = math.sqrt(mse)
    raw_valid = (
        math.isfinite(j_hat)
        and math.isfinite(b_hat)
        and math.isfinite(tc_hat)
        and j_hat > 0.0
        and b_hat >= 0.0
        and tc_hat >= 0.0
    )

    return SysIdFit(
        delay_ticks=d,
        inertia_hat=j_hat,
        damping_hat=b_hat,
        coulomb_hat=tc_hat,
        raw_physically_valid=raw_valid,
        n_window_ticks=n_window,
        n_samples_used=n_used,
        n_excluded_saturated=excluded,
        residual_energy=res_energy,
        residual_mse=mse,
        residual_rmse=rmse,
        condition_number=kappa,
        gram_eigenvalues=evals,
        col_norms=col_norms,
        ridge_lambda=lam,
        exclude_saturated=exclude_saturated,
    )


def sweep_delay_and_identify(
    dq: Sequence[float],
    tau_cmd: Sequence[float],
    dt: float,
    *,
    d_max: int,
    friction_vel_scale: float,
    tau_max: float,
    ridge_lambda: float = 1e-6,
    exclude_saturated: bool = True,
    sat_tol: float = 1e-6,
    tau_noise_offset: Sequence[float] | None = None,
) -> tuple[SysIdFit, tuple[SysIdFit, ...]]:
    """Grid-sweep d_ticks in [0, d_max] on the identical aligned window."""
    dmax = require_int(d_max, "d_max", minimum=0)
    fits: list[SysIdFit] = []
    for d in range(dmax + 1):
        fit = fit_ridge_for_delay(
            dq,
            tau_cmd,
            dt,
            delay_ticks=d,
            d_max=dmax,
            friction_vel_scale=friction_vel_scale,
            tau_max=tau_max,
            ridge_lambda=ridge_lambda,
            exclude_saturated=exclude_saturated,
            sat_tol=sat_tol,
            tau_noise_offset=tau_noise_offset,
        )
        fits.append(fit)
    best = min(fits, key=lambda item: (item.residual_mse, item.delay_ticks))
    return best, tuple(fits)


def _rmse(errors: Sequence[float]) -> float:
    if not errors:
        raise ValueError("Cannot compute RMSE of empty sequence.")
    return math.sqrt(sum(e * e for e in errors) / float(len(errors)))


def evaluate_holdout(
    cfg: ExperimentConfig,
    fit: SysIdFit,
    eval_ref: ReferenceFn,
) -> HoldoutEval:
    """Compare coarse CAD guess vs identified parameters on held-out trajectory."""
    j0, b0, tc0, d0 = cfg.initial_guess

    # 1. Open-loop one-step inverse-dynamics prediction on identical held-out trace
    open_trace: SimulationTrace = simulate_actuator(
        cfg.true_params,
        eval_ref,
        n_steps=cfg.n_eval_steps,
        dt=cfg.dt,
        substeps=cfg.substeps,
        kp=cfg.eval_kp,
        kd=cfg.eval_kd,
        ff_params=None,
        noise=cfg.noise,
        seed=cfg.eval_seed,
    )
    ddq_meas, _, _ = central_diff_accel(open_trace.dq_meas, cfg.dt)
    win_start = cfg.d_max + 1
    win_end = cfg.n_eval_steps - 2

    res_before_sq = 0.0
    res_after_sq = 0.0
    n_eval = 0
    rows: list[dict[str, float | int | bool | str]] = []

    for k in range(win_start, win_end + 1):
        # Evaluate prediction of delayed shaft torque tau_eff[k] using true dynamics
        # shifted by candidate assumed delay d0 (before) vs d_hat (after).
        pred_before = inverse_dynamics_torque(
            open_trace.dq_meas[k],
            ddq_meas[k],
            j0,
            b0,
            tc0,
            cfg.true_params.friction_vel_scale,
        )
        pred_after = inverse_dynamics_torque(
            open_trace.dq_meas[k],
            ddq_meas[k],
            fit.inertia_hat,
            fit.damping_hat,
            fit.coulomb_hat,
            cfg.true_params.friction_vel_scale,
        )
        # ZOH midpoint torque centered at t_k aligns with central-difference ddq[k] to O(dt^2).
        cmd_b_cur = open_trace.tau_cmd[k - d0] if k - d0 >= 0 else 0.0
        cmd_b_prev = open_trace.tau_cmd[k - d0 - 1] if k - d0 - 1 >= 0 else 0.0
        cmd_a_cur = open_trace.tau_cmd[k - fit.delay_ticks] if k - fit.delay_ticks >= 0 else 0.0
        cmd_a_prev = (
            open_trace.tau_cmd[k - fit.delay_ticks - 1]
            if k - fit.delay_ticks - 1 >= 0
            else 0.0
        )
        tau_eff_mid = 0.5 * (open_trace.tau_eff[k] + open_trace.tau_eff[k - 1])
        is_sat_pair = open_trace.saturated[k] or open_trace.saturated[k - 1]
        if is_sat_pair:
            target_before = tau_eff_mid
            target_after = tau_eff_mid
        else:
            target_before = 0.5 * (cmd_b_cur + cmd_b_prev)
            target_after = 0.5 * (cmd_a_cur + cmd_a_prev)

        err_before = target_before - pred_before
        err_after = target_after - pred_after
        res_before_sq += err_before * err_before
        res_after_sq += err_after * err_after
        n_eval += 1

        rows.append(
            {
                "experiment": cfg.name,
                "tick": k,
                "t": open_trace.t[k],
                "q_ref": open_trace.q_ref[k],
                "dq_ref": open_trace.dq_ref[k],
                "q": open_trace.q_true[k],
                "dq": open_trace.dq_true[k],
                "tau_cmd": open_trace.tau_cmd[k],
                "tau_eff": open_trace.tau_eff[k],
                "tau_eff_mid": tau_eff_mid,
                "tau_pred_before": pred_before,
                "tau_pred_after": pred_after,
                "residual": tau_eff_mid - pred_after,
                "saturated": is_sat_pair,
            }
        )

    rmse_before = math.sqrt(res_before_sq / float(n_eval))
    rmse_after = math.sqrt(res_after_sq / float(n_eval))
    energy_red = 0.0 if res_before_sq <= 1e-15 else 100.0 * (res_before_sq - res_after_sq) / res_before_sq

    # 2. Closed-loop PD + feedforward tracking RMSE on the true actuator
    cl_before = simulate_actuator(
        cfg.true_params,
        eval_ref,
        n_steps=cfg.n_eval_steps,
        dt=cfg.dt,
        substeps=cfg.substeps,
        kp=cfg.eval_kp,
        kd=cfg.eval_kd,
        ff_params=(j0, b0, tc0),
        ff_lead_ticks=d0,
        noise=cfg.noise,
        seed=cfg.eval_seed + 1000,
    )
    cl_after = simulate_actuator(
        cfg.true_params,
        eval_ref,
        n_steps=cfg.n_eval_steps,
        dt=cfg.dt,
        substeps=cfg.substeps,
        kp=cfg.eval_kp,
        kd=cfg.eval_kd,
        ff_params=(fit.inertia_hat, fit.damping_hat, fit.coulomb_hat),
        ff_lead_ticks=fit.delay_ticks,
        noise=cfg.noise,
        seed=cfg.eval_seed + 1000,
    )

    q_err_before = [cl_before.q_ref[k] - cl_before.q_true[k] for k in range(win_start, win_end + 1)]
    q_err_after = [cl_after.q_ref[k] - cl_after.q_true[k] for k in range(win_start, win_end + 1)]
    dq_err_before = [cl_before.dq_ref[k] - cl_before.dq_true[k] for k in range(win_start, win_end + 1)]
    dq_err_after = [cl_after.dq_ref[k] - cl_after.dq_true[k] for k in range(win_start, win_end + 1)]

    q_rmse_before = _rmse(q_err_before)
    q_rmse_after = _rmse(q_err_after)
    dq_rmse_before = _rmse(dq_err_before)
    dq_rmse_after = _rmse(dq_err_after)
    track_red = 0.0 if q_rmse_before <= 1e-15 else 100.0 * (q_rmse_before - q_rmse_after) / q_rmse_before

    return HoldoutEval(
        window_start=win_start,
        window_end=win_end,
        residual_energy_before=res_before_sq,
        residual_energy_after=res_after_sq,
        residual_rmse_before=rmse_before,
        residual_rmse_after=rmse_after,
        energy_reduction_pct=energy_red,
        tracking_q_rmse_before=q_rmse_before,
        tracking_q_rmse_after=q_rmse_after,
        tracking_dq_rmse_before=dq_rmse_before,
        tracking_dq_rmse_after=dq_rmse_after,
        tracking_rmse_reduction_pct=track_red,
        eval_trace_rows=tuple(rows),
    )


def get_experiment_config(name: str) -> ExperimentConfig:
    """Return the canonical configuration for one of the 4 standard experiments."""
    base_noise = SensorNoiseConfig(q_std=0.0005, dq_std=0.004, tau_std=0.015)

    if name == "nominal_id":
        return ExperimentConfig(
            name="nominal_id",
            description="Rich multi-sine excitation with moderate noise and pure delay d=2 ticks (10 ms).",
            true_params=ActuatorParams(
                inertia=0.032,
                viscous_damping=0.18,
                coulomb_friction=0.35,
                friction_vel_scale=0.08,
                tau_max=8.0,
                delay_ticks=2,
            ),
            initial_guess=(0.018, 0.06, 0.10, 0),
            dt=0.005,
            substeps=8,
            n_id_steps=1000,
            n_eval_steps=800,
            d_max=6,
            ridge_lambda=1e-6,
            kappa_warn_threshold=30.0,
            id_kp=12.0,
            id_kd=0.70,
            eval_kp=10.0,
            eval_kd=0.60,
            noise=base_noise,
            id_seed=42,
            eval_seed=142,
            exclude_saturated=True,
            excitation_kind="rich",
            excitation_scale=1.0,
        )

    if name == "delay_mismatch":
        return ExperimentConfig(
            name="delay_mismatch",
            description="Larger discrete bus delay d=3 ticks (15 ms): compare naive d=0 vs aligned delay sweep.",
            true_params=ActuatorParams(
                inertia=0.032,
                viscous_damping=0.18,
                coulomb_friction=0.35,
                friction_vel_scale=0.08,
                tau_max=8.0,
                delay_ticks=3,
            ),
            initial_guess=(0.018, 0.06, 0.10, 0),
            dt=0.005,
            substeps=8,
            n_id_steps=1000,
            n_eval_steps=800,
            d_max=6,
            ridge_lambda=1e-6,
            kappa_warn_threshold=30.0,
            id_kp=12.0,
            id_kd=0.70,
            eval_kp=10.0,
            eval_kd=0.60,
            noise=base_noise,
            id_seed=43,
            eval_seed=143,
            exclude_saturated=True,
            excitation_kind="rich",
            excitation_scale=1.0,
        )

    if name == "friction_saturation":
        return ExperimentConfig(
            name="friction_saturation",
            description="Strong Coulomb friction and torque clipping: compare unmasked vs saturation-masked ID.",
            true_params=ActuatorParams(
                inertia=0.032,
                viscous_damping=0.22,
                coulomb_friction=0.72,
                friction_vel_scale=0.08,
                tau_max=2.2,
                delay_ticks=1,
            ),
            initial_guess=(0.018, 0.06, 0.10, 0),
            dt=0.005,
            substeps=8,
            n_id_steps=1000,
            n_eval_steps=800,
            d_max=6,
            ridge_lambda=1e-6,
            kappa_warn_threshold=30.0,
            id_kp=18.0,
            id_kd=0.90,
            eval_kp=10.0,
            eval_kd=0.60,
            noise=base_noise,
            id_seed=44,
            eval_seed=144,
            exclude_saturated=True,
            excitation_kind="rich",
            excitation_scale=1.35,
        )

    if name == "excitation_poor":
        return ExperimentConfig(
            name="excitation_poor",
            description="Slow near-constant-velocity ramp causing collinearity, high kappa, and uncalibrated rejection.",
            true_params=ActuatorParams(
                inertia=0.032,
                viscous_damping=0.18,
                coulomb_friction=0.35,
                friction_vel_scale=0.08,
                tau_max=8.0,
                delay_ticks=1,
            ),
            initial_guess=(0.018, 0.06, 0.10, 0),
            dt=0.005,
            substeps=8,
            n_id_steps=1000,
            n_eval_steps=800,
            d_max=6,
            ridge_lambda=1e-6,
            kappa_warn_threshold=30.0,
            id_kp=12.0,
            id_kd=0.70,
            eval_kp=10.0,
            eval_kd=0.60,
            noise=base_noise,
            id_seed=45,
            eval_seed=145,
            exclude_saturated=True,
            excitation_kind="poor",
            excitation_scale=1.0,
        )

    raise ValueError(f"Unknown experiment '{name}'. Expected one of {EXPERIMENT_NAMES}.")


def _build_id_reference(cfg: ExperimentConfig) -> ReferenceFn:
    if cfg.excitation_kind == "rich":
        return generate_rich_id_reference(scale=cfg.excitation_scale)
    if cfg.excitation_kind == "poor":
        return make_poor_excitation_reference(speed_rad_s=0.80, start_q=-2.0, wobble_amp=0.002, wobble_freq_hz=0.2)
    raise ValueError(f"Unsupported excitation_kind '{cfg.excitation_kind}'.")


def run_experiment(name: str) -> ExperimentResult:
    """Execute one deterministic SysID experiment end-to-end."""
    cfg = get_experiment_config(name)
    id_ref = _build_id_reference(cfg)
    eval_ref = generate_holdout_reference(scale=1.0 if name != "friction_saturation" else 0.85)

    id_trace = simulate_actuator(
        cfg.true_params,
        id_ref,
        n_steps=cfg.n_id_steps,
        dt=cfg.dt,
        substeps=cfg.substeps,
        kp=cfg.id_kp,
        kd=cfg.id_kd,
        ff_params=None,
        noise=cfg.noise,
        seed=cfg.id_seed,
        sat_tol=cfg.sat_tol,
    )

    # Extract exact shaft-tick torque measurement noise offset (tau_meas[k] - tau_delayed[k])
    # so every candidate d in the sweep observes the identical sensor noise realization at tick k.
    tau_noise_offset = [
        id_trace.tau_meas[k] - id_trace.tau_delayed[k]
        for k in range(cfg.n_id_steps)
    ]

    selected_fit, delay_sweep = sweep_delay_and_identify(
        id_trace.dq_meas,
        id_trace.tau_cmd,
        cfg.dt,
        d_max=cfg.d_max,
        friction_vel_scale=cfg.true_params.friction_vel_scale,
        tau_max=cfg.true_params.tau_max,
        ridge_lambda=cfg.ridge_lambda,
        exclude_saturated=cfg.exclude_saturated,
        sat_tol=cfg.sat_tol,
        tau_noise_offset=tau_noise_offset,
    )

    baseline_fit: SysIdFit | None = None
    baseline_label: str | None = None
    if name == "delay_mismatch":
        baseline_label = "naive_fixed_d0"
        baseline_fit = delay_sweep[0]
    elif name == "friction_saturation":
        baseline_label = "unmasked_saturated"
        baseline_fit = fit_ridge_for_delay(
            id_trace.dq_meas,
            id_trace.tau_cmd,
            cfg.dt,
            delay_ticks=selected_fit.delay_ticks,
            d_max=cfg.d_max,
            friction_vel_scale=cfg.true_params.friction_vel_scale,
            tau_max=cfg.true_params.tau_max,
            ridge_lambda=cfg.ridge_lambda,
            exclude_saturated=False,
            sat_tol=cfg.sat_tol,
            tau_noise_offset=tau_noise_offset,
        )

    holdout = evaluate_holdout(cfg, selected_fit, eval_ref)
    sat_count = sum(1 for flag in id_trace.saturated if flag)
    sat_ratio = sat_count / float(cfg.n_id_steps)

    tp = cfg.true_params
    rel_errors = {
        "inertia": abs(selected_fit.inertia_hat - tp.inertia) / tp.inertia,
        "viscous_damping": (
            abs(selected_fit.damping_hat - tp.viscous_damping) / tp.viscous_damping
            if tp.viscous_damping > 0.0
            else abs(selected_fit.damping_hat)
        ),
        "coulomb_friction": (
            abs(selected_fit.coulomb_hat - tp.coulomb_friction) / tp.coulomb_friction
            if tp.coulomb_friction > 0.0
            else abs(selected_fit.coulomb_hat)
        ),
    }

    warnings: list[str] = []
    if selected_fit.condition_number > cfg.kappa_warn_threshold:
        warnings.append(
            f"HIGH_CONDITION_NUMBER: kappa={selected_fit.condition_number:.2f} > "
            f"{cfg.kappa_warn_threshold:.1f}; excitation is collinear/poor, refuse calibrated label."
        )
    if not selected_fit.raw_physically_valid:
        warnings.append(
            "UNPHYSICAL_RAW_ESTIMATE: raw ridge estimate violated J > 0, b >= 0, or tau_c >= 0 "
            "(reported without silent clamping)."
        )
    if sat_ratio > 0.0:
        warnings.append(
            f"SATURATION_DETECTED: {sat_count}/{cfg.n_id_steps} ticks ({sat_ratio * 100.0:.1f}%) "
            f"clipped at +/-{tp.tau_max:.2f} N*m; exclude_saturated={cfg.exclude_saturated}."
        )

    calibrated = (
        selected_fit.raw_physically_valid
        and selected_fit.condition_number <= cfg.kappa_warn_threshold
    )

    return ExperimentResult(
        config=cfg,
        selected_fit=selected_fit,
        delay_sweep=delay_sweep,
        baseline_fit=baseline_fit,
        baseline_label=baseline_label,
        holdout=holdout,
        id_saturated_count=sat_count,
        id_saturation_ratio=sat_ratio,
        param_rel_errors=rel_errors,
        calibrated=calibrated,
        warnings=tuple(warnings),
    )
