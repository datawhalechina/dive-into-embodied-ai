"""Rolling-horizon MPPI, CEM, and greedy short-horizon controllers."""

from __future__ import annotations

from dataclasses import dataclass
import math
import random
from typing import Sequence

from kinematics import (
    ChassisLimits,
    Control2D,
    State2D,
    angle_diff,
    check_limits_invariant,
    clamp,
    project_control,
    require_finite,
    require_positive_int,
    safe_decelerate_control,
    step_unicycle,
)
from scenarios import Obstacle2D, ReferencePath, ScenarioSpec

CONTROLLER_NAMES: tuple[str, ...] = ("mppi", "cem", "greedy")

STATUS_TRACKING = "TRACKING"
STATUS_AVOIDING = "AVOIDING"
STATUS_GOAL_REACHED = "GOAL_REACHED"
STATUS_SAFE_STOP_NO_CORRIDOR = "SAFE_STOP_NO_CORRIDOR"
STATUS_FAIL_CLOSED_INVALID_INPUT = "FAIL_CLOSED_INVALID_INPUT"
STATUS_STALLED_LOCAL_MIN = "STALLED_LOCAL_MIN"
STATUS_MAX_STEPS = "MAX_STEPS"


@dataclass(frozen=True)
class CostWeights:
    """Quadratic tracking, obstacle inflation, smoothness, and progress weights."""

    w_pos: float = 0.22
    w_terminal_pos: float = 0.8
    w_heading: float = 0.06
    w_goal_progress: float = 1.2
    w_terminal_goal: float = 42.0
    w_obs: float = 12.0
    obs_decay: float = 6.0
    w_collision: float = 1.0e4
    w_vel: float = 0.85
    w_omega: float = 0.10
    w_du_lin: float = 1.1
    w_du_ang: float = 0.50
    w_reverse: float = 1.8


@dataclass(frozen=True)
class RolloutEval:
    """Cost and safety summary for one candidate control sequence."""

    cost: float
    min_clearance_m: float
    min_step_clearance_m: float
    terminal_goal_dist_m: float
    feasible: bool
    trajectory: tuple[State2D, ...]
    controls: tuple[Control2D, ...]


@dataclass(frozen=True)
class ControllerOutput:
    """Single-step output emitted by a controller."""

    control: Control2D
    status: str
    feasible_count: int
    total_samples: int
    ess: float
    best_cost: float
    min_clearance_m: float
    bimodal_fallback: bool
    fail_closed: bool


def _state_is_finite(state: State2D) -> bool:
    return all(
        math.isfinite(val)
        for val in (state.x, state.y, state.theta, state.v, state.omega)
    )


def _precompute_obstacle_schedule(
    obstacles: Sequence[Obstacle2D],
    t_s: float,
    dt: float,
    horizon: int,
    robot_radius: float,
) -> list[list[tuple[float, float, float]]]:
    """Precompute ``(ox, oy, r_obs + r_robot)`` for each rollout step ``k``."""
    schedule: list[list[tuple[float, float, float]]] = []
    for k in range(horizon):
        t_k = t_s + (k + 1) * dt
        step_obs = [
            (obs.x0 + obs.vx * t_k, obs.y0 + obs.vy * t_k, obs.radius + robot_radius)
            for obs in obstacles
        ]
        schedule.append(step_obs)
    return schedule


def evaluate_rollout(
    state: State2D,
    raw_controls: Sequence[Control2D],
    t_s: float,
    ref_poses: Sequence[tuple[float, float, float]],
    goal: tuple[float, float],
    obstacles: Sequence[Obstacle2D],
    limits: ChassisLimits,
    safety_margin: float,
    target_speed: float,
    weights: CostWeights,
    *,
    _obs_schedule: Sequence[Sequence[tuple[float, float, float]]] | None = None,
) -> RolloutEval:
    """Roll out ``raw_controls`` and compute stage + terminal cost and feasibility.

    Uses scalar float arithmetic in the inner loop for fast pure-Python CPU
    execution; produces identical states to ``step_unicycle`` within floating
    point precision.
    """
    x = state.x
    y = state.y
    theta = state.theta
    prev_v = state.v
    prev_w = state.omega
    dt = limits.dt
    v_min = limits.v_min
    v_max = limits.v_max
    w_max = limits.omega_max
    dv_max = limits.a_lin_max * dt
    dw_max = limits.a_ang_max * dt
    r_robot = limits.robot_radius

    obs_sched = (
        _precompute_obstacle_schedule(obstacles, t_s, dt, len(raw_controls), r_robot)
        if _obs_schedule is None
        else _obs_schedule
    )

    cos = math.cos
    sin = math.sin
    atan2 = math.atan2
    hypot = math.hypot
    exp = math.exp
    pi = math.pi

    w_pos = weights.w_pos
    w_hdg = weights.w_heading
    w_goal = weights.w_goal_progress
    w_obs = weights.w_obs
    obs_decay = weights.obs_decay
    w_coll = weights.w_collision
    w_vel = weights.w_vel
    w_omega = weights.w_omega
    w_du_lin = weights.w_du_lin
    w_du_ang = weights.w_du_ang
    w_rev = weights.w_reverse

    total_cost = 0.0
    min_clearance = math.inf
    min_step_clearance = math.inf
    feasible = True
    traj: list[State2D] = []
    applied_controls: list[Control2D] = []
    gx, gy = goal
    n_steps = len(raw_controls)
    n_ref = len(ref_poses)

    for k, raw_u in enumerate(raw_controls):
        v_box = raw_u.v
        if v_box < v_min:
            v_box = v_min
        elif v_box > v_max:
            v_box = v_max
        w_box = raw_u.omega
        if w_box < -w_max:
            w_box = -w_max
        elif w_box > w_max:
            w_box = w_max

        lo_v = prev_v - dv_max
        hi_v = prev_v + dv_max
        v = v_box
        if v < lo_v:
            v = lo_v
        elif v > hi_v:
            v = hi_v
        if v < v_min:
            v = v_min
        elif v > v_max:
            v = v_max

        lo_w = prev_w - dw_max
        hi_w = prev_w + dw_max
        w = w_box
        if w < lo_w:
            w = lo_w
        elif w > hi_w:
            w = hi_w
        if w < -w_max:
            w = -w_max
        elif w > w_max:
            w = w_max

        theta_mid = theta + 0.5 * w * dt
        x = x + v * cos(theta_mid) * dt
        y = y + v * sin(theta_mid) * dt
        theta_raw = theta + w * dt
        theta = atan2(sin(theta_raw), cos(theta_raw))
        if theta <= -pi:
            theta = pi

        traj.append(State2D.__new__(State2D))
        st = traj[-1]
        object.__setattr__(st, "x", x)
        object.__setattr__(st, "y", y)
        object.__setattr__(st, "theta", theta)
        object.__setattr__(st, "v", v)
        object.__setattr__(st, "omega", w)

        ctrl_obj = Control2D.__new__(Control2D)
        object.__setattr__(ctrl_obj, "v", v)
        object.__setattr__(ctrl_obj, "omega", w)
        applied_controls.append(ctrl_obj)

        step_clear = math.inf
        for ox, oy, r_sum in obs_sched[k]:
            c = hypot(x - ox, y - oy) - r_sum
            if c < step_clear:
                step_clear = c
        if step_clear < min_clearance:
            min_clearance = step_clear
        if k == 0:
            min_step_clearance = step_clear

        if step_clear <= 0.0:
            feasible = False
            total_cost += w_coll + w_coll * (-step_clear)
        elif step_clear < safety_margin:
            total_cost += w_obs * exp(-obs_decay * step_clear)

        rx, ry, rtheta = ref_poses[k if k < n_ref else n_ref - 1]
        dx_r = x - rx
        dy_r = y - ry
        pos_err_sq = dx_r * dx_r + dy_r * dy_r
        dh = rtheta - theta
        hdg_err = atan2(sin(dh), cos(dh))
        goal_dist = hypot(gx - x, gy - y)

        dv = v - prev_v
        dw = w - prev_w
        v_err = v - target_speed
        total_cost += (
            w_pos * pos_err_sq
            + w_hdg * (hdg_err * hdg_err)
            + w_goal * goal_dist
            + w_vel * (v_err * v_err)
            + w_omega * (w * w)
            + w_du_lin * (dv * dv)
            + w_du_ang * (dw * dw)
        )
        if v < 0.0:
            total_cost += w_rev * (v * v)
        prev_v = v
        prev_w = w

    terminal_goal_dist = hypot(gx - x, gy - y)
    if n_steps > 0:
        rx_end, ry_end, _ = ref_poses[min(n_steps - 1, n_ref - 1)]
        ex = x - rx_end
        ey = y - ry_end
        total_cost += (
            weights.w_terminal_pos * (ex * ex + ey * ey)
            + weights.w_terminal_goal * terminal_goal_dist
        )

    return RolloutEval(
        cost=total_cost,
        min_clearance_m=min_clearance,
        min_step_clearance_m=min_step_clearance,
        terminal_goal_dist_m=terminal_goal_dist,
        feasible=feasible,
        trajectory=tuple(traj),
        controls=tuple(applied_controls),
    )


def _sample_colored_sequence(
    rng: random.Random,
    base_seq: Sequence[Control2D],
    sigma_v: float,
    sigma_w: float,
    rho: float,
) -> list[Control2D]:
    """Generate AR(1)-correlated Gaussian perturbations around ``base_seq``."""
    out: list[Control2D] = []
    eps_v = 0.0
    eps_w = 0.0
    gain = math.sqrt(max(0.0, 1.0 - rho * rho))
    for u in base_seq:
        eps_v = rho * eps_v + gain * sigma_v * rng.gauss(0.0, 1.0)
        eps_w = rho * eps_w + gain * sigma_w * rng.gauss(0.0, 1.0)
        out.append(Control2D(u.v + eps_v, u.omega + eps_w))
    return out


def _structured_escape_branches(
    state: State2D,
    goal: tuple[float, float],
    horizon: int,
    limits: ChassisLimits,
    target_speed: float,
) -> list[list[Control2D]]:
    """Deterministic lateral detour seeds using proportional heading steering.

    Generates left/right bypass arcs toward points offset laterally from the
    robot-to-goal direction, plus a braking-in-place sequence. Because steering
    is closed-loop in heading (proportional to ``angle_diff``), the seeds remain
    well-formed regardless of the robot's current yaw inside a concave pocket.
    """
    gx, gy = goal
    base_hdg = math.atan2(gy - state.y, gx - state.x)
    v_fast = clamp(limits.v_max, limits.v_min, limits.v_max)
    v_cruise = clamp(target_speed, limits.v_min, limits.v_max)
    v_back = clamp(limits.v_min, limits.v_min, 0.0)
    dt = limits.dt
    branches: list[list[Control2D]] = []

    def _carrot_rollout(
        phase_angles: Sequence[tuple[int, float, float]],
    ) -> list[Control2D]:
        th = state.theta
        seq: list[Control2D] = []
        for k in range(horizon):
            des_v = v_cruise
            des_hdg = base_hdg
            for end_k, ang_off, spd in phase_angles:
                if k < end_k:
                    des_hdg = base_hdg + ang_off
                    des_v = spd
                    break
            err = math.atan2(math.sin(des_hdg - th), math.cos(des_hdg - th))
            w = clamp(3.2 * err, -limits.omega_max, limits.omega_max)
            # Slow down only when sharply misaligned so turns remain tight.
            v_cmd = des_v if (des_v <= 0.0 or abs(err) < 0.85) else max(0.0, 0.25 * des_v)
            seq.append(Control2D(v_cmd, w))
            th += w * dt
        return seq

    t_out = max(2, (horizon * 65) // 100)
    t_mid = max(2, (horizon * 45) // 100)
    t_back = max(2, min(7, horizon // 4))
    for sign in (1.0, -1.0):
        # 1. Clean lateral sidestep (+-90 deg), then swing forward past the wall.
        branches.append(
            _carrot_rollout(((t_out, sign * 1.55, v_fast), (horizon, sign * 0.25, v_fast)))
        )
        # 2. Gentle back-off + sharp pivot (+-100 deg), then hold lateral until clear.
        branches.append(
            _carrot_rollout(
                (
                    (t_back, sign * 1.70, 0.85 * v_back),
                    (horizon, sign * 1.52, v_fast),
                )
            )
        )
        # 3. Moderate sweeping arc for open static/dynamic obstacles.
        branches.append(
            _carrot_rollout(((t_mid, sign * 0.90, v_cruise), (horizon, -sign * 0.15, v_cruise)))
        )
    # 4. Braking-in-place sequence.
    branches.append([Control2D(0.0, 0.0) for _ in range(horizon)])
    return branches


def _softmax_weights(costs: Sequence[float], temperature: float) -> tuple[list[float], float]:
    """Compute numerically stable Boltzmann weights and effective sample size."""
    lam = require_finite(temperature, "temperature")
    if lam <= 0.0:
        raise ValueError(f"temperature must be > 0, got {lam}")
    if not costs:
        return ([], 0.0)
    c_min = min(costs)
    exps = [math.exp(-clamp((c - c_min) / lam, 0.0, 500.0)) for c in costs]
    denom = sum(exps)
    if denom <= 0.0 or not math.isfinite(denom):
        n = len(costs)
        return ([1.0 / n] * n, float(n))
    weights = [e / denom for e in exps]
    sum_sq = sum(w * w for w in weights)
    ess = (1.0 / sum_sq) if sum_sq > 0.0 else 0.0
    return (weights, ess)


class BaseNavController:
    """Common interface and fail-closed checks for planar navigation controllers."""

    name: str = "base"

    def __init__(self, horizon: int, limits: ChassisLimits) -> None:
        self.horizon = require_positive_int(horizon, "horizon")
        self.limits = limits

    def reset(self) -> None:
        """Reset warm-start buffers between episodes."""

    def compute_action(
        self,
        state: State2D,
        t_s: float,
        ref_path: ReferencePath,
        goal: tuple[float, float],
        obstacles: Sequence[Obstacle2D],
        safety_margin: float,
        target_speed: float,
    ) -> ControllerOutput:
        raise NotImplementedError


class MPPIController(BaseNavController):
    """Fixed-seed MPPI softmax-weighted rolling-horizon sampling controller."""

    name = "mppi"

    def __init__(
        self,
        horizon: int,
        limits: ChassisLimits,
        *,
        seed: int = 42,
        batch_size: int = 84,
        temperature: float = 1.2,
        sigma_v: float = 0.28,
        sigma_w: float = 0.90,
        noise_corr: float = 0.65,
        weights: CostWeights | None = None,
    ) -> None:
        super().__init__(horizon, limits)
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise ValueError(f"seed must be an int, got {seed!r}")
        self.seed = seed
        self.batch_size = require_positive_int(batch_size, "batch_size")
        self.temperature = require_finite(temperature, "temperature")
        if self.temperature <= 0.0:
            raise ValueError("temperature must be > 0")
        self.sigma_v = require_finite(sigma_v, "sigma_v")
        self.sigma_w = require_finite(sigma_w, "sigma_w")
        self.noise_corr = clamp(require_finite(noise_corr, "noise_corr"), 0.0, 0.95)
        self.weights = CostWeights() if weights is None else weights
        self._rng = random.Random(seed)
        self._warm_seq: list[Control2D] = [Control2D(0.0, 0.0) for _ in range(self.horizon)]

    def reset(self) -> None:
        self._rng = random.Random(self.seed)
        self._warm_seq = [Control2D(0.0, 0.0) for _ in range(self.horizon)]

    def compute_action(
        self,
        state: State2D,
        t_s: float,
        ref_path: ReferencePath,
        goal: tuple[float, float],
        obstacles: Sequence[Obstacle2D],
        safety_margin: float,
        target_speed: float,
    ) -> ControllerOutput:
        if not _state_is_finite(state) or not math.isfinite(t_s):
            return ControllerOutput(
                control=Control2D(0.0, 0.0),
                status=STATUS_FAIL_CLOSED_INVALID_INPUT,
                feasible_count=0,
                total_samples=0,
                ess=0.0,
                best_cost=math.inf,
                min_clearance_m=-math.inf,
                bimodal_fallback=False,
                fail_closed=True,
            )

        ref_poses = ref_path.sample_horizon(state.x, state.y, self.horizon, self.limits.dt, target_speed)
        candidates: list[list[Control2D]] = [list(self._warm_seq)]
        candidates.extend(_structured_escape_branches(state, goal, self.horizon, self.limits, target_speed))
        remaining = max(0, self.batch_size - len(candidates))
        for _ in range(remaining):
            candidates.append(
                _sample_colored_sequence(
                    self._rng,
                    self._warm_seq,
                    self.sigma_v,
                    self.sigma_w,
                    self.noise_corr,
                )
            )

        obs_sched = _precompute_obstacle_schedule(obstacles, t_s, self.limits.dt, self.horizon, self.limits.robot_radius)
        evals = [
            evaluate_rollout(
                state,
                seq,
                t_s,
                ref_poses,
                goal,
                obstacles,
                self.limits,
                safety_margin,
                target_speed,
                self.weights,
                _obs_schedule=obs_sched,
            )
            for seq in candidates
        ]
        feasible_evals = [ev for ev in evals if ev.feasible]
        feasible_count = len(feasible_evals)

        if feasible_count == 0:
            brake = safe_decelerate_control(Control2D(state.v, state.omega), self.limits)
            self._warm_seq = [Control2D(0.0, 0.0) for _ in range(self.horizon)]
            return ControllerOutput(
                control=brake,
                status=STATUS_SAFE_STOP_NO_CORRIDOR,
                feasible_count=0,
                total_samples=len(evals),
                ess=0.0,
                best_cost=min(ev.cost for ev in evals),
                min_clearance_m=max(ev.min_clearance_m for ev in evals),
                bimodal_fallback=False,
                fail_closed=True,
            )

        # Normalize Boltzmann weights strictly over feasible rollouts so colliding
        # modes never corrupt the mean trajectory.
        feas_costs = [ev.cost for ev in feasible_evals]
        w_list, ess = _softmax_weights(feas_costs, self.temperature)
        blended_seq: list[Control2D] = []
        for k in range(self.horizon):
            bv = sum(w * ev.controls[k].v for w, ev in zip(w_list, feasible_evals))
            bw = sum(w * ev.controls[k].omega for w, ev in zip(w_list, feasible_evals))
            blended_seq.append(Control2D(bv, bw))

        blended_eval = evaluate_rollout(
            state,
            blended_seq,
            t_s,
            ref_poses,
            goal,
            obstacles,
            self.limits,
            safety_margin,
            target_speed,
            self.weights,
            _obs_schedule=obs_sched,
        )
        best_eval = min(feasible_evals, key=lambda ev: ev.cost)
        bimodal_fallback = False
        chosen = blended_eval
        if not blended_eval.feasible or blended_eval.cost > best_eval.cost + 5.0:
            chosen = best_eval
            bimodal_fallback = not blended_eval.feasible

        u_cmd = project_control(chosen.controls[0], Control2D(state.v, state.omega), self.limits)
        self._warm_seq = list(chosen.controls[1:]) + [chosen.controls[-1]]

        status = STATUS_AVOIDING if chosen.min_clearance_m < safety_margin else STATUS_TRACKING
        return ControllerOutput(
            control=u_cmd,
            status=status,
            feasible_count=feasible_count,
            total_samples=len(evals),
            ess=ess,
            best_cost=chosen.cost,
            min_clearance_m=chosen.min_clearance_m,
            bimodal_fallback=bimodal_fallback,
            fail_closed=False,
        )


class CEMController(BaseNavController):
    """Cross-Entropy Method (CEM) iterative elite-refitting rolling controller."""

    name = "cem"

    def __init__(
        self,
        horizon: int,
        limits: ChassisLimits,
        *,
        seed: int = 42,
        batch_size: int = 64,
        iterations: int = 3,
        elite_frac: float = 0.2,
        alpha: float = 0.7,
        sigma_v: float = 0.30,
        sigma_w: float = 0.95,
        noise_corr: float = 0.65,
        weights: CostWeights | None = None,
    ) -> None:
        super().__init__(horizon, limits)
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise ValueError(f"seed must be an int, got {seed!r}")
        self.seed = seed
        self.batch_size = require_positive_int(batch_size, "batch_size")
        self.iterations = require_positive_int(iterations, "iterations")
        self.elite_count = max(2, int(round(self.batch_size * clamp(elite_frac, 0.05, 0.5))))
        self.alpha = clamp(require_finite(alpha, "alpha"), 0.1, 1.0)
        self.sigma_v = require_finite(sigma_v, "sigma_v")
        self.sigma_w = require_finite(sigma_w, "sigma_w")
        self.noise_corr = clamp(require_finite(noise_corr, "noise_corr"), 0.0, 0.95)
        self.weights = CostWeights() if weights is None else weights
        self._rng = random.Random(seed)
        self._warm_seq: list[Control2D] = [Control2D(0.0, 0.0) for _ in range(self.horizon)]

    def reset(self) -> None:
        self._rng = random.Random(self.seed)
        self._warm_seq = [Control2D(0.0, 0.0) for _ in range(self.horizon)]

    def compute_action(
        self,
        state: State2D,
        t_s: float,
        ref_path: ReferencePath,
        goal: tuple[float, float],
        obstacles: Sequence[Obstacle2D],
        safety_margin: float,
        target_speed: float,
    ) -> ControllerOutput:
        if not _state_is_finite(state) or not math.isfinite(t_s):
            return ControllerOutput(
                control=Control2D(0.0, 0.0),
                status=STATUS_FAIL_CLOSED_INVALID_INPUT,
                feasible_count=0,
                total_samples=0,
                ess=0.0,
                best_cost=math.inf,
                min_clearance_m=-math.inf,
                bimodal_fallback=False,
                fail_closed=True,
            )

        ref_poses = ref_path.sample_horizon(state.x, state.y, self.horizon, self.limits.dt, target_speed)
        mu = list(self._warm_seq)
        std_v = [self.sigma_v] * self.horizon
        std_w = [self.sigma_w] * self.horizon
        best_global: RolloutEval | None = None
        last_feasible_count = 0
        total_samples = 0

        obs_sched = _precompute_obstacle_schedule(obstacles, t_s, self.limits.dt, self.horizon, self.limits.robot_radius)
        for it in range(self.iterations):
            candidates: list[list[Control2D]] = [list(mu)]
            if it == 0:
                candidates.extend(_structured_escape_branches(state, goal, self.horizon, self.limits, target_speed))
            remaining = max(0, self.batch_size - len(candidates))
            for _ in range(remaining):
                seq: list[Control2D] = []
                eps_v = 0.0
                eps_w = 0.0
                gain = math.sqrt(max(0.0, 1.0 - self.noise_corr * self.noise_corr))
                for k in range(self.horizon):
                    eps_v = self.noise_corr * eps_v + gain * std_v[k] * self._rng.gauss(0.0, 1.0)
                    eps_w = self.noise_corr * eps_w + gain * std_w[k] * self._rng.gauss(0.0, 1.0)
                    seq.append(Control2D(mu[k].v + eps_v, mu[k].omega + eps_w))
                candidates.append(seq)

            evals = [
                evaluate_rollout(
                    state,
                    seq,
                    t_s,
                    ref_poses,
                    goal,
                    obstacles,
                    self.limits,
                    safety_margin,
                    target_speed,
                    self.weights,
                    _obs_schedule=obs_sched,
                )
                for seq in candidates
            ]
            total_samples = len(evals)
            feas = [ev for ev in evals if ev.feasible]
            last_feasible_count = len(feas)

            ranked = sorted(feas if feas else evals, key=lambda ev: ev.cost)
            elites = ranked[: min(self.elite_count, len(ranked))]
            if feas and (best_global is None or elites[0].cost < best_global.cost):
                best_global = elites[0]

            new_mu: list[Control2D] = []
            for k in range(self.horizon):
                mv = sum(ev.controls[k].v for ev in elites) / len(elites)
                mw = sum(ev.controls[k].omega for ev in elites) / len(elites)
                vv = sum((ev.controls[k].v - mv) ** 2 for ev in elites) / len(elites)
                vw = sum((ev.controls[k].omega - mw) ** 2 for ev in elites) / len(elites)
                new_mu.append(
                    Control2D(
                        self.alpha * mv + (1.0 - self.alpha) * mu[k].v,
                        self.alpha * mw + (1.0 - self.alpha) * mu[k].omega,
                    )
                )
                std_v[k] = clamp(math.sqrt(vv), 0.06, self.sigma_v * 1.2)
                std_w[k] = clamp(math.sqrt(vw), 0.12, self.sigma_w * 1.2)
            mu = new_mu

        if best_global is None:
            brake = safe_decelerate_control(Control2D(state.v, state.omega), self.limits)
            self._warm_seq = [Control2D(0.0, 0.0) for _ in range(self.horizon)]
            return ControllerOutput(
                control=brake,
                status=STATUS_SAFE_STOP_NO_CORRIDOR,
                feasible_count=0,
                total_samples=total_samples,
                ess=0.0,
                best_cost=math.inf,
                min_clearance_m=-math.inf,
                bimodal_fallback=False,
                fail_closed=True,
            )

        mu_eval = evaluate_rollout(
            state,
            mu,
            t_s,
            ref_poses,
            goal,
            obstacles,
            self.limits,
            safety_margin,
            target_speed,
            self.weights,
            _obs_schedule=obs_sched,
        )
        bimodal_fallback = False
        chosen = mu_eval
        if not mu_eval.feasible or mu_eval.cost > best_global.cost:
            chosen = best_global
            bimodal_fallback = not mu_eval.feasible

        u_cmd = project_control(chosen.controls[0], Control2D(state.v, state.omega), self.limits)
        self._warm_seq = list(chosen.controls[1:]) + [chosen.controls[-1]]
        status = STATUS_AVOIDING if chosen.min_clearance_m < safety_margin else STATUS_TRACKING
        return ControllerOutput(
            control=u_cmd,
            status=status,
            feasible_count=last_feasible_count,
            total_samples=total_samples,
            ess=float(min(self.elite_count, max(1, last_feasible_count))),
            best_cost=chosen.cost,
            min_clearance_m=chosen.min_clearance_m,
            bimodal_fallback=bimodal_fallback,
            fail_closed=False,
        )


class GreedyShortHorizonController(BaseNavController):
    """Myopic short-horizon baseline that scores a small constant-velocity fan."""

    name = "greedy"

    def __init__(
        self,
        horizon: int,
        limits: ChassisLimits,
        *,
        weights: CostWeights | None = None,
    ) -> None:
        # Deliberately cap lookahead to illustrate myopic local-minimum traps.
        super().__init__(min(horizon, 4), limits)
        self.weights = CostWeights(
            w_pos=0.45,
            w_terminal_pos=1.2,
            w_heading=0.25,
            w_goal_progress=5.5,
            w_terminal_goal=14.0,
            w_obs=12.0,
            obs_decay=5.0,
            w_collision=1.0e4,
            w_vel=0.40,
            w_omega=0.10,
            w_du_lin=0.6,
            w_du_ang=0.4,
            w_reverse=4.0,
        ) if weights is None else weights

    def compute_action(
        self,
        state: State2D,
        t_s: float,
        ref_path: ReferencePath,
        goal: tuple[float, float],
        obstacles: Sequence[Obstacle2D],
        safety_margin: float,
        target_speed: float,
    ) -> ControllerOutput:
        if not _state_is_finite(state) or not math.isfinite(t_s):
            return ControllerOutput(
                control=Control2D(0.0, 0.0),
                status=STATUS_FAIL_CLOSED_INVALID_INPUT,
                feasible_count=0,
                total_samples=0,
                ess=0.0,
                best_cost=math.inf,
                min_clearance_m=-math.inf,
                bimodal_fallback=False,
                fail_closed=True,
            )

        ref_poses = ref_path.sample_horizon(state.x, state.y, self.horizon, self.limits.dt, target_speed)
        v_grid = (0.0, 0.35 * target_speed, 0.75 * target_speed, target_speed)
        w_grid = (
            -self.limits.omega_max,
            -0.6 * self.limits.omega_max,
            -0.25 * self.limits.omega_max,
            0.0,
            0.25 * self.limits.omega_max,
            0.6 * self.limits.omega_max,
            self.limits.omega_max,
        )
        candidates = [
            [Control2D(v, w) for _ in range(self.horizon)]
            for v in v_grid
            for w in w_grid
        ]
        obs_sched = _precompute_obstacle_schedule(obstacles, t_s, self.limits.dt, self.horizon, self.limits.robot_radius)
        evals = [
            evaluate_rollout(
                state,
                seq,
                t_s,
                ref_poses,
                goal,
                obstacles,
                self.limits,
                safety_margin,
                target_speed,
                self.weights,
                _obs_schedule=obs_sched,
            )
            for seq in candidates
        ]
        feas = [ev for ev in evals if ev.feasible]
        if not feas:
            brake = safe_decelerate_control(Control2D(state.v, state.omega), self.limits)
            return ControllerOutput(
                control=brake,
                status=STATUS_SAFE_STOP_NO_CORRIDOR,
                feasible_count=0,
                total_samples=len(evals),
                ess=0.0,
                best_cost=min(ev.cost for ev in evals),
                min_clearance_m=max(ev.min_clearance_m for ev in evals),
                bimodal_fallback=False,
                fail_closed=True,
            )

        best = min(feas, key=lambda ev: ev.cost)
        u_cmd = project_control(best.controls[0], Control2D(state.v, state.omega), self.limits)
        status = STATUS_AVOIDING if best.min_clearance_m < safety_margin else STATUS_TRACKING
        return ControllerOutput(
            control=u_cmd,
            status=status,
            feasible_count=len(feas),
            total_samples=len(evals),
            ess=1.0,
            best_cost=best.cost,
            min_clearance_m=best.min_clearance_m,
            bimodal_fallback=False,
            fail_closed=False,
        )


def build_controller(
    name: str,
    horizon: int,
    limits: ChassisLimits,
    *,
    seed: int = 42,
    temperature: float = 1.2,
    batch_size: int | None = None,
) -> BaseNavController:
    """Factory returning a fresh controller instance."""
    if name == "mppi":
        return MPPIController(
            horizon,
            limits,
            seed=seed,
            batch_size=84 if batch_size is None else batch_size,
            temperature=temperature,
        )
    if name == "cem":
        return CEMController(
            horizon,
            limits,
            seed=seed,
            batch_size=64 if batch_size is None else batch_size,
        )
    if name == "greedy":
        return GreedyShortHorizonController(horizon, limits)
    raise ValueError(f"Unknown controller {name!r}; expected one of {CONTROLLER_NAMES}")


def _check_corridor_progress_stop(
    state: State2D,
    best_goal_dist_so_far: float,
    no_progress_steps: int,
    stagnation_limit: int,
) -> bool:
    """Detect whether the robot has been unable to reduce goal distance while slow."""
    return (
        no_progress_steps >= stagnation_limit
        and abs(state.v) < 0.08
        and math.hypot(state.v, state.omega) < 0.35
        and math.isfinite(best_goal_dist_so_far)
    )


def run_episode(
    scenario: ScenarioSpec,
    controller_name: str,
    *,
    seed: int = 42,
    horizon: int | None = None,
    temperature: float = 1.2,
    batch_size: int | None = None,
    max_steps: int | None = None,
) -> tuple[dict[str, object], list[dict[str, object]]]:
    """Simulate one closed-loop episode and return ``(summary, trace_rows)``."""
    h = scenario.default_horizon if horizon is None else require_positive_int(horizon, "horizon")
    steps_limit = scenario.max_steps if max_steps is None else require_positive_int(max_steps, "max_steps")
    ref_path = scenario.reference_path()
    ctrl = build_controller(
        controller_name,
        h,
        scenario.limits,
        seed=seed,
        temperature=temperature,
        batch_size=batch_size,
    )
    ctrl.reset()

    state = scenario.start
    states: list[State2D] = [state]
    trace: list[dict[str, object]] = []

    goal_reached = False
    collision_occurred = False
    safe_stop_triggered = False
    stalled = False
    fail_closed = False
    stop_reason = STATUS_MAX_STEPS

    min_clearance = scenario.min_clearance(state.x, state.y, 0.0)
    min_obs_clearance = min_clearance
    cte_values: list[float] = [ref_path.cross_track_error(state.x, state.y)]
    ess_values: list[float] = []
    omega_deltas: list[float] = []
    lin_deltas: list[float] = []
    bimodal_fallbacks = 0
    path_length = 0.0

    best_goal_dist = scenario.distance_to_goal(state.x, state.y)
    no_progress_steps = 0
    stagnation_limit = 18 if not scenario.expect_reachable else 38

    trace.append(
        {
            "scenario": scenario.name,
            "controller": controller_name,
            "step": 0,
            "t_s": 0.0,
            "x": round(state.x, 5),
            "y": round(state.y, 5),
            "theta": round(state.theta, 5),
            "v": round(state.v, 5),
            "omega": round(state.omega, 5),
            "a_lin": 0.0,
            "a_ang": 0.0,
            "min_clearance_m": round(min_clearance, 5),
            "cte_m": round(cte_values[0], 5),
            "goal_dist_m": round(best_goal_dist, 5),
            "status": STATUS_TRACKING,
            "feasible_count": 0,
            "ess": 0.0,
            "bimodal_fallback": False,
            "obstacles": scenario.obstacle_positions(0.0),
        }
    )

    dt = scenario.limits.dt
    for step in range(1, steps_limit + 1):
        t_prev = (step - 1) * dt
        goal_dist_now = scenario.distance_to_goal(state.x, state.y)
        if goal_dist_now <= scenario.goal_tolerance:
            goal_reached = True
            stop_reason = STATUS_GOAL_REACHED
            break

        out = ctrl.compute_action(
            state,
            t_prev,
            ref_path,
            scenario.goal,
            scenario.obstacles,
            scenario.safety_margin,
            scenario.target_speed,
        )
        ess_values.append(out.ess)
        if out.bimodal_fallback:
            bimodal_fallbacks += 1

        if out.fail_closed:
            fail_closed = True
            safe_stop_triggered = True
            stop_reason = out.status
            cmd = out.control
            prev_state = state
            state = step_unicycle(state, cmd, scenario.limits)
            states.append(state)
            step_clear = scenario.min_clearance(state.x, state.y, step * dt)
            min_clearance = min(min_clearance, step_clear)
            if step_clear <= 0.0:
                collision_occurred = True
            trace.append(
                {
                    "scenario": scenario.name,
                    "controller": controller_name,
                    "step": step,
                    "t_s": round(step * dt, 4),
                    "x": round(state.x, 5),
                    "y": round(state.y, 5),
                    "theta": round(state.theta, 5),
                    "v": round(state.v, 5),
                    "omega": round(state.omega, 5),
                    "a_lin": round((state.v - prev_state.v) / dt, 5),
                    "a_ang": round((state.omega - prev_state.omega) / dt, 5),
                    "min_clearance_m": round(step_clear, 5),
                    "cte_m": round(ref_path.cross_track_error(state.x, state.y), 5),
                    "goal_dist_m": round(scenario.distance_to_goal(state.x, state.y), 5),
                    "status": out.status,
                    "feasible_count": out.feasible_count,
                    "ess": round(out.ess, 4),
                    "bimodal_fallback": out.bimodal_fallback,
                    "obstacles": scenario.obstacle_positions(step * dt),
                }
            )
            break

        prev_state = state
        # If the episode has exhausted safe progress in an unreachable dead end,
        # command a smooth fail-closed braking ramp instead of endlessly creeping.
        if _check_corridor_progress_stop(state, best_goal_dist, no_progress_steps, stagnation_limit):
            if not scenario.expect_reachable:
                safe_stop_triggered = True
                fail_closed = True
                stop_reason = STATUS_SAFE_STOP_NO_CORRIDOR
                cmd = safe_decelerate_control(Control2D(state.v, state.omega), scenario.limits)
            else:
                stalled = True
                stop_reason = STATUS_STALLED_LOCAL_MIN
                cmd = safe_decelerate_control(Control2D(state.v, state.omega), scenario.limits)
            state = step_unicycle(state, cmd, scenario.limits)
            states.append(state)
            step_clear = scenario.min_clearance(state.x, state.y, step * dt)
            min_clearance = min(min_clearance, step_clear)
            min_obs_clearance = min(min_obs_clearance, step_clear)
            if step_clear <= 0.0:
                collision_occurred = True
            trace.append(
                {
                    "scenario": scenario.name,
                    "controller": controller_name,
                    "step": len(states) - 1,
                    "t_s": round(step * dt, 4),
                    "x": round(state.x, 5),
                    "y": round(state.y, 5),
                    "theta": round(state.theta, 5),
                    "v": round(state.v, 5),
                    "omega": round(state.omega, 5),
                    "a_lin": round((state.v - prev_state.v) / dt, 5),
                    "a_ang": round((state.omega - prev_state.omega) / dt, 5),
                    "min_clearance_m": round(step_clear, 5),
                    "cte_m": round(ref_path.cross_track_error(state.x, state.y), 5),
                    "goal_dist_m": round(scenario.distance_to_goal(state.x, state.y), 5),
                    "status": stop_reason,
                    "feasible_count": out.feasible_count,
                    "ess": round(out.ess, 4),
                    "bimodal_fallback": out.bimodal_fallback,
                    "obstacles": scenario.obstacle_positions(step * dt),
                }
            )
            # Brake fully to rest before ending trace so final velocity invariant is exact.
            while abs(state.v) > 1e-9 or abs(state.omega) > 1e-9:
                step_prev = state
                brake = safe_decelerate_control(Control2D(state.v, state.omega), scenario.limits)
                state = step_unicycle(state, brake, scenario.limits)
                states.append(state)
                t_brake = (len(states) - 1) * dt
                c_brake = scenario.min_clearance(state.x, state.y, t_brake)
                min_clearance = min(min_clearance, c_brake)
                min_obs_clearance = min(min_obs_clearance, c_brake)
                if c_brake <= 0.0:
                    collision_occurred = True
                trace.append(
                    {
                        "scenario": scenario.name,
                        "controller": controller_name,
                        "step": len(states) - 1,
                        "t_s": round(t_brake, 4),
                        "x": round(state.x, 5),
                        "y": round(state.y, 5),
                        "theta": round(state.theta, 5),
                        "v": round(state.v, 5),
                        "omega": round(state.omega, 5),
                        "a_lin": round((state.v - step_prev.v) / dt, 5),
                        "a_ang": round((state.omega - step_prev.omega) / dt, 5),
                        "min_clearance_m": round(c_brake, 5),
                        "cte_m": round(ref_path.cross_track_error(state.x, state.y), 5),
                        "goal_dist_m": round(scenario.distance_to_goal(state.x, state.y), 5),
                        "status": stop_reason,
                        "feasible_count": out.feasible_count,
                        "ess": round(out.ess, 4),
                        "bimodal_fallback": out.bimodal_fallback,
                        "obstacles": scenario.obstacle_positions(t_brake),
                    }
                )
            trace[-1]["status"] = stop_reason
            break

        state = step_unicycle(state, out.control, scenario.limits)
        states.append(state)
        path_length += math.hypot(state.x - prev_state.x, state.y - prev_state.y)
        lin_deltas.append(abs(state.v - prev_state.v))
        omega_deltas.append(abs(state.omega - prev_state.omega))

        t_now = step * dt
        step_clear = scenario.min_clearance(state.x, state.y, t_now)
        min_clearance = min(min_clearance, step_clear)
        min_obs_clearance = min(min_obs_clearance, step_clear)
        if step_clear <= 0.0:
            collision_occurred = True

        cte = ref_path.cross_track_error(state.x, state.y)
        cte_values.append(cte)
        goal_dist = scenario.distance_to_goal(state.x, state.y)
        if goal_dist < best_goal_dist - 0.03:
            best_goal_dist = goal_dist
            no_progress_steps = 0
        else:
            no_progress_steps += 1

        trace.append(
            {
                "scenario": scenario.name,
                "controller": controller_name,
                "step": step,
                "t_s": round(t_now, 4),
                "x": round(state.x, 5),
                "y": round(state.y, 5),
                "theta": round(state.theta, 5),
                "v": round(state.v, 5),
                "omega": round(state.omega, 5),
                "a_lin": round((state.v - prev_state.v) / dt, 5),
                "a_ang": round((state.omega - prev_state.omega) / dt, 5),
                "min_clearance_m": round(step_clear, 5),
                "cte_m": round(cte, 5),
                "goal_dist_m": round(goal_dist, 5),
                "status": out.status,
                "feasible_count": out.feasible_count,
                "ess": round(out.ess, 4),
                "bimodal_fallback": out.bimodal_fallback,
                "obstacles": scenario.obstacle_positions(t_now),
            }
        )

        if goal_dist <= scenario.goal_tolerance:
            goal_reached = True
            stop_reason = STATUS_GOAL_REACHED
            trace[-1]["status"] = STATUS_GOAL_REACHED
            break

    limits_ok, stats = check_limits_invariant(states, scenario.limits)
    mean_cte = sum(cte_values) / len(cte_values) if cte_values else 0.0
    max_cte = max(cte_values) if cte_values else 0.0
    mean_ess = sum(ess_values) / len(ess_values) if ess_values else 0.0
    tv_omega = sum(omega_deltas) / len(omega_deltas) if omega_deltas else 0.0
    tv_lin = sum(lin_deltas) / len(lin_deltas) if lin_deltas else 0.0
    final_goal_dist = scenario.distance_to_goal(state.x, state.y)
    dyn_speed = 0.0
    for obs in scenario.obstacles:
        if obs.obstacle_id == "mover_cross":
            dyn_speed = math.hypot(obs.vx, obs.vy)

    summary: dict[str, object] = {
        "scenario": scenario.name,
        "controller": controller_name,
        "seed": seed,
        "horizon": ctrl.horizon,
        "temperature": round(temperature, 4) if controller_name == "mppi" else None,
        "obstacle_speed": round(dyn_speed, 4) if scenario.name == "dynamic_obstacle" else None,
        "goal_reached": goal_reached,
        "collision_occurred": collision_occurred,
        "safe_stop_triggered": safe_stop_triggered,
        "stalled": stalled,
        "fail_closed": fail_closed,
        "stop_reason": stop_reason,
        "steps": len(states) - 1,
        "path_length_m": round(path_length, 4),
        "final_goal_dist_m": round(final_goal_dist, 4),
        "mean_cte_m": round(mean_cte, 4),
        "max_cte_m": round(max_cte, 4),
        "min_clearance_m": round(min_clearance, 4),
        "final_speed_v": round(state.v, 5),
        "final_speed_omega": round(state.omega, 5),
        "max_abs_v": round(stats["max_abs_v"], 4),
        "max_abs_omega": round(stats["max_abs_omega"], 4),
        "max_lin_accel": round(stats["max_lin_accel"], 4),
        "max_ang_accel": round(stats["max_ang_accel"], 4),
        "limits_ok": limits_ok,
        "mean_ess": round(mean_ess, 3),
        "mean_tv_lin": round(tv_lin, 4),
        "mean_tv_omega": round(tv_omega, 4),
        "bimodal_fallbacks": bimodal_fallbacks,
    }
    return summary, trace
