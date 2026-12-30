"""Deterministic navigation scenarios with static/dynamic circular obstacles."""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from kinematics import ChassisLimits, State2D, require_finite, require_positive_int

EXPERIMENT_NAMES: tuple[str, ...] = (
    "nominal_track",
    "dynamic_obstacle",
    "short_horizon_trap",
    "dead_end_stop",
)


@dataclass(frozen=True)
class Obstacle2D:
    """Constant-velocity circular obstacle in world frame."""

    obstacle_id: str
    x0: float
    y0: float
    radius: float
    vx: float = 0.0
    vy: float = 0.0

    def __post_init__(self) -> None:
        r = require_finite(self.radius, f"{self.obstacle_id}.radius")
        if r <= 0.0:
            raise ValueError(f"{self.obstacle_id}.radius must be > 0, got {r}")
        object.__setattr__(self, "x0", require_finite(self.x0, f"{self.obstacle_id}.x0"))
        object.__setattr__(self, "y0", require_finite(self.y0, f"{self.obstacle_id}.y0"))
        object.__setattr__(self, "radius", r)
        object.__setattr__(self, "vx", require_finite(self.vx, f"{self.obstacle_id}.vx"))
        object.__setattr__(self, "vy", require_finite(self.vy, f"{self.obstacle_id}.vy"))

    def position_at(self, t_s: float) -> tuple[float, float]:
        """Predict obstacle center at time ``t_s`` [s]."""
        t = require_finite(t_s, "t_s")
        return (self.x0 + self.vx * t, self.y0 + self.vy * t)

    def signed_clearance(self, x: float, y: float, t_s: float, robot_radius: float) -> float:
        """Signed clearance between robot disk and obstacle disk at ``t_s``."""
        ox, oy = self.position_at(t_s)
        return math.hypot(x - ox, y - oy) - (self.radius + robot_radius)


@dataclass(frozen=True)
class Waypoint2D:
    """2D polyline reference waypoint."""

    x: float
    y: float

    def __post_init__(self) -> None:
        object.__setattr__(self, "x", require_finite(self.x, "waypoint.x"))
        object.__setattr__(self, "y", require_finite(self.y, "waypoint.y"))


class ReferencePath:
    """Piecewise-linear reference path parameterized by cumulative arc length."""

    def __init__(self, waypoints: Sequence[Waypoint2D]) -> None:
        if len(waypoints) < 2:
            raise ValueError("ReferencePath requires at least 2 waypoints")
        self.waypoints: tuple[Waypoint2D, ...] = tuple(waypoints)
        cum_s: list[float] = [0.0]
        seg_headings: list[float] = []
        seg_lengths: list[float] = []
        for idx in range(len(self.waypoints) - 1):
            a = self.waypoints[idx]
            b = self.waypoints[idx + 1]
            dx = b.x - a.x
            dy = b.y - a.y
            length = math.hypot(dx, dy)
            if length <= 1e-12:
                raise ValueError("Consecutive waypoints must be distinct")
            seg_lengths.append(length)
            seg_headings.append(math.atan2(dy, dx))
            cum_s.append(cum_s[-1] + length)
        self._cum_s: tuple[float, ...] = tuple(cum_s)
        self._seg_lengths: tuple[float, ...] = tuple(seg_lengths)
        self._seg_headings: tuple[float, ...] = tuple(seg_headings)
        self.total_length: float = cum_s[-1]

    def project(self, x: float, y: float) -> tuple[float, float]:
        """Return ``(closest_arc_length_s, cross_track_error_m)``."""
        px = require_finite(x, "x")
        py = require_finite(y, "y")
        best_dist = math.inf
        best_s = 0.0
        for idx, length in enumerate(self._seg_lengths):
            a = self.waypoints[idx]
            b = self.waypoints[idx + 1]
            dx = b.x - a.x
            dy = b.y - a.y
            t = ((px - a.x) * dx + (py - a.y) * dy) / (length * length)
            if t < 0.0:
                t = 0.0
            elif t > 1.0:
                t = 1.0
            cx = a.x + t * dx
            cy = a.y + t * dy
            dist = math.hypot(px - cx, py - cy)
            if dist < best_dist:
                best_dist = dist
                best_s = self._cum_s[idx] + t * length
        return (best_s, best_dist)

    def sample_at_s(self, s: float) -> tuple[float, float, float]:
        """Interpolate ``(x, y, heading)`` at arc length ``s``."""
        if s <= 0.0:
            a = self.waypoints[0]
            return (a.x, a.y, self._seg_headings[0])
        if s >= self.total_length:
            b = self.waypoints[-1]
            return (b.x, b.y, self._seg_headings[-1])
        for idx, length in enumerate(self._seg_lengths):
            s0 = self._cum_s[idx]
            s1 = self._cum_s[idx + 1]
            if s <= s1:
                ratio = (s - s0) / length
                a = self.waypoints[idx]
                b = self.waypoints[idx + 1]
                return (
                    a.x + ratio * (b.x - a.x),
                    a.y + ratio * (b.y - a.y),
                    self._seg_headings[idx],
                )
        b = self.waypoints[-1]
        return (b.x, b.y, self._seg_headings[-1])

    def sample_horizon(
        self,
        x: float,
        y: float,
        horizon: int,
        dt: float,
        target_speed: float,
    ) -> list[tuple[float, float, float]]:
        """Generate ``horizon`` lookahead reference poses ahead of ``(x, y)``."""
        h = require_positive_int(horizon, "horizon")
        dt_f = require_finite(dt, "dt")
        v_ref = require_finite(target_speed, "target_speed")
        s_now, _ = self.project(x, y)
        return [self.sample_at_s(s_now + k * v_ref * dt_f) for k in range(1, h + 1)]

    def cross_track_error(self, x: float, y: float) -> float:
        """Shortest Euclidean distance from ``(x, y)`` to the reference path."""
        _, cte = self.project(x, y)
        return cte


@dataclass(frozen=True)
class ScenarioSpec:
    """Complete deterministic specification for one navigation episode."""

    name: str
    description: str
    start: State2D
    goal: tuple[float, float]
    goal_tolerance: float
    max_steps: int
    target_speed: float
    safety_margin: float
    default_horizon: int
    obstacles: tuple[Obstacle2D, ...]
    waypoints: tuple[Waypoint2D, ...]
    limits: ChassisLimits
    expect_reachable: bool = True

    def reference_path(self) -> ReferencePath:
        return ReferencePath(self.waypoints)

    def distance_to_goal(self, x: float, y: float) -> float:
        return math.hypot(self.goal[0] - x, self.goal[1] - y)

    def min_clearance(self, x: float, y: float, t_s: float) -> float:
        """Minimum signed clearance across all obstacles at time ``t_s``."""
        if not self.obstacles:
            return math.inf
        return min(
            obs.signed_clearance(x, y, t_s, self.limits.robot_radius)
            for obs in self.obstacles
        )

    def obstacle_positions(self, t_s: float) -> list[dict[str, float | str]]:
        """Snapshot obstacle centers for JSONL trace logging."""
        out: list[dict[str, float | str]] = []
        for obs in self.obstacles:
            ox, oy = obs.position_at(t_s)
            out.append(
                {
                    "id": obs.obstacle_id,
                    "x": round(ox, 4),
                    "y": round(oy, 4),
                    "radius": round(obs.radius, 4),
                }
            )
        return out


def _make_nominal_track() -> ScenarioSpec:
    limits = ChassisLimits(
        v_min=-0.2,
        v_max=0.8,
        omega_max=1.6,
        a_lin_max=1.2,
        a_ang_max=2.8,
        robot_radius=0.25,
        dt=0.1,
    )
    waypoints = (
        Waypoint2D(0.0, 0.0),
        Waypoint2D(2.5, 0.0),
        Waypoint2D(5.0, 1.0),
        Waypoint2D(7.8, 1.0),
    )
    obstacles = (
        Obstacle2D("pillar_a", 2.9, 1.40, 0.35),
        Obstacle2D("pillar_b", 5.4, -0.55, 0.35),
    )
    return ScenarioSpec(
        name="nominal_track",
        description="Gentle lane shift with two offset static pillars and wide clearance.",
        start=State2D(0.0, 0.0, 0.0, 0.0, 0.0),
        goal=(7.8, 1.0),
        goal_tolerance=0.35,
        max_steps=190,
        target_speed=0.65,
        safety_margin=0.40,
        default_horizon=18,
        obstacles=obstacles,
        waypoints=waypoints,
        limits=limits,
        expect_reachable=True,
    )


def _make_dynamic_obstacle(obstacle_speed: float = 0.32) -> ScenarioSpec:
    speed = require_finite(obstacle_speed, "obstacle_speed")
    if speed < 0.0:
        raise ValueError(f"obstacle_speed must be >= 0, got {speed}")
    limits = ChassisLimits(
        v_min=-0.2,
        v_max=0.8,
        omega_max=1.6,
        a_lin_max=1.2,
        a_ang_max=2.8,
        robot_radius=0.25,
        dt=0.1,
    )
    waypoints = (
        Waypoint2D(0.0, 0.0),
        Waypoint2D(8.0, 0.0),
    )
    # At v_ref ~ 0.65 m/s, robot approaches x=4.0 around t ~ 6.2 s.
    # Starting at y0=-1.92 means speed=0.32 places the moving obstacle near y=0.0 at t=6.0 s.
    obstacles = (
        Obstacle2D("mover_cross", 4.0, -1.92, 0.42, vx=0.0, vy=speed),
        Obstacle2D("corridor_north", 4.0, 2.35, 0.35),
        Obstacle2D("corridor_south", 4.0, -2.95, 0.35),
    )
    return ScenarioSpec(
        name="dynamic_obstacle",
        description="Straight corridor crossed orthogonally by a constant-velocity obstacle.",
        start=State2D(0.0, 0.0, 0.0, 0.0, 0.0),
        goal=(8.0, 0.0),
        goal_tolerance=0.35,
        max_steps=200,
        target_speed=0.65,
        safety_margin=0.42,
        default_horizon=20,
        obstacles=obstacles,
        waypoints=waypoints,
        limits=limits,
        expect_reachable=True,
    )


def _make_short_horizon_trap() -> ScenarioSpec:
    limits = ChassisLimits(
        v_min=-0.2,
        v_max=0.90,
        omega_max=2.0,
        a_lin_max=1.5,
        a_ang_max=3.6,
        robot_radius=0.25,
        dt=0.1,
    )
    waypoints = (
        Waypoint2D(0.0, 0.0),
        Waypoint2D(7.2, 0.0),
    )
    # Concave U/C shield centered straight ahead at x=3.10 spanning y in [-0.70, +0.70].
    # Short-horizon greedy planners dive straight into the pocket and stall;
    # long-horizon MPPI/CEM look past the wing tips and detour cleanly around.
    obstacles = (
        Obstacle2D("trap_back_0", 3.15, 0.0, 0.34),
        Obstacle2D("trap_back_n1", 3.05, 0.40, 0.28),
        Obstacle2D("trap_back_s1", 3.05, -0.40, 0.28),
        Obstacle2D("trap_wing_n1", 2.82, 0.66, 0.23),
        Obstacle2D("trap_wing_s1", 2.82, -0.66, 0.23),
    )
    return ScenarioSpec(
        name="short_horizon_trap",
        description="Concave U-shaped barrier that traps greedy short-horizon lookahead.",
        start=State2D(0.0, 0.0, 0.0, 0.0, 0.0),
        goal=(7.2, 0.0),
        goal_tolerance=0.40,
        max_steps=260,
        target_speed=0.72,
        safety_margin=0.28,
        default_horizon=28,
        obstacles=obstacles,
        waypoints=waypoints,
        limits=limits,
        expect_reachable=True,
    )


def _make_dead_end_stop() -> ScenarioSpec:
    limits = ChassisLimits(
        v_min=-0.2,
        v_max=0.8,
        omega_max=1.6,
        a_lin_max=1.2,
        a_ang_max=2.8,
        robot_radius=0.25,
        dt=0.1,
    )
    waypoints = (
        Waypoint2D(0.0, 0.0),
        Waypoint2D(5.5, 0.0),
    )
    # Fully sealed enclosure around the start pose (no gap wider than 2*robot_radius).
    ring_obs: list[Obstacle2D] = []
    # Front wall at x = 2.0
    for idx, y in enumerate((-1.2, -0.6, 0.0, 0.6, 1.2)):
        ring_obs.append(Obstacle2D(f"wall_front_{idx}", 2.0, y, 0.45))
    # Side walls at y = +-1.2 from x = -1.2 to x = 1.4
    for idx, x in enumerate((-1.2, -0.55, 0.1, 0.75, 1.4)):
        ring_obs.append(Obstacle2D(f"wall_north_{idx}", x, 1.2, 0.45))
        ring_obs.append(Obstacle2D(f"wall_south_{idx}", x, -1.2, 0.45))
    # Rear wall at x = -1.2
    for idx, y in enumerate((-0.6, 0.0, 0.6)):
        ring_obs.append(Obstacle2D(f"wall_rear_{idx}", -1.2, y, 0.45))
    return ScenarioSpec(
        name="dead_end_stop",
        description="Sealed dead-end chamber with zero collision-free corridor to the goal.",
        start=State2D(0.0, 0.0, 0.0, 0.0, 0.0),
        goal=(5.5, 0.0),
        goal_tolerance=0.35,
        max_steps=120,
        target_speed=0.60,
        safety_margin=0.35,
        default_horizon=18,
        obstacles=tuple(ring_obs),
        waypoints=waypoints,
        limits=limits,
        expect_reachable=False,
    )


def get_scenario(name: str, *, obstacle_speed: float | None = None) -> ScenarioSpec:
    """Return a fresh deterministic scenario spec by name."""
    if name == "nominal_track":
        return _make_nominal_track()
    if name == "dynamic_obstacle":
        return _make_dynamic_obstacle(0.32 if obstacle_speed is None else obstacle_speed)
    if name == "short_horizon_trap":
        return _make_short_horizon_trap()
    if name == "dead_end_stop":
        return _make_dead_end_stop()
    raise ValueError(f"Unknown experiment {name!r}; expected one of {EXPERIMENT_NAMES}")


def list_scenarios() -> list[ScenarioSpec]:
    """Return all four canonical scenarios."""
    return [get_scenario(name) for name in EXPERIMENT_NAMES]
