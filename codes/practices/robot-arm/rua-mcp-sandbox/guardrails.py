"""Deterministic safety guardrails for the CPU RUA robot-arm sandbox.

Implements the hard safety invariants from Chapter 2 §5:
- 3D Cartesian workspace envelope and keepout zones
- Braking-distance velocity upper bound (eq:rua-velocity-brake-bound)
- Acceleration ramp clamping and speed ceiling
- Frame freshness (0.25 s) and localization residual (0.045 m) gates
- Non-throttled latched emergency stop and 1.5 s watchdog timeout
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from contracts import (
    MAX_FRAME_AGE_S,
    MAX_LOC_RESIDUAL_M,
    ObservationSummary,
    Vec3,
    is_finite_number,
    safe_frame_age,
    vec3_norm,
    vec3_scale,
    vec3_sub,
    vec3_add,
)


@dataclass(frozen=True)
class KeepoutZone:
    """Axis-aligned 3D keepout box inside the tabletop workspace."""

    name: str
    x_range: tuple[float, float]
    y_range: tuple[float, float]
    z_range: tuple[float, float]

    def contains(self, pos: Vec3) -> bool:
        x, y, z = pos
        return (
            self.x_range[0] <= x <= self.x_range[1]
            and self.y_range[0] <= y <= self.y_range[1]
            and self.z_range[0] <= z <= self.z_range[1]
        )

    def signed_distance(self, pos: Vec3) -> float:
        """Positive outside the box, <= 0 inside/on boundary."""
        x, y, z = pos
        dx = max(self.x_range[0] - x, 0.0, x - self.x_range[1])
        dy = max(self.y_range[0] - y, 0.0, y - self.y_range[1])
        dz = max(self.z_range[0] - z, 0.0, z - self.z_range[1])
        outside = math.sqrt(dx * dx + dy * dy + dz * dz)
        if outside > 0.0:
            return outside
        # Inside: negative distance to nearest face.
        penetration = min(
            x - self.x_range[0],
            self.x_range[1] - x,
            y - self.y_range[0],
            self.y_range[1] - y,
            z - self.z_range[0],
            self.z_range[1] - z,
        )
        return -penetration


DEFAULT_KEEPOUT_ZONES: tuple[KeepoutZone, ...] = (
    KeepoutZone(
        name="camera_pillar",
        x_range=(0.36, 0.44),
        y_range=(-0.35, -0.22),
        z_range=(0.0, 0.40),
    ),
)


@dataclass(frozen=True)
class WorkspaceEnvelope:
    """3D Cartesian workspace bounds plus internal keepout zones."""

    x_range: tuple[float, float] = (0.15, 0.65)
    y_range: tuple[float, float] = (-0.35, 0.35)
    z_range: tuple[float, float] = (0.02, 0.45)
    keepout_zones: tuple[KeepoutZone, ...] = DEFAULT_KEEPOUT_ZONES

    def is_inside(self, pos: Vec3) -> tuple[bool, str]:
        if any(not is_finite_number(c) for c in pos):
            return False, "NON_FINITE_COORDINATE"
        x, y, z = pos
        if not (self.x_range[0] <= x <= self.x_range[1]):
            return False, f"WORKSPACE_X_OUT_OF_RANGE:{x:.3f}"
        if not (self.y_range[0] <= y <= self.y_range[1]):
            return False, f"WORKSPACE_Y_OUT_OF_RANGE:{y:.3f}"
        if not (self.z_range[0] <= z <= self.z_range[1]):
            return False, f"WORKSPACE_Z_OUT_OF_RANGE:{z:.3f}"
        for zone in self.keepout_zones:
            if zone.contains(pos):
                return False, f"KEEPOUT_ZONE_VIOLATION:{zone.name}"
        return True, "OK"

    def distance_to_boundary(self, pos: Vec3) -> float:
        """Signed clearance to the nearest workspace wall or keepout box (m)."""
        x, y, z = pos
        wall_clearance = min(
            x - self.x_range[0],
            self.x_range[1] - x,
            y - self.y_range[0],
            self.y_range[1] - y,
            z - self.z_range[0],
            self.z_range[1] - z,
        )
        zone_clearances = [zone.signed_distance(pos) for zone in self.keepout_zones]
        return min([wall_clearance, *zone_clearances])


def stop_distance(speed_mps: float, tau_lat_s: float, a_max_dec: float) -> float:
    """Worst-case stopping distance d_stop(v) = |v|*tau_lat + v^2 / (2*a_max_dec)."""
    if a_max_dec <= 0.0:
        raise ValueError("a_max_dec must be > 0")
    if tau_lat_s < 0.0:
        raise ValueError("tau_lat_s must be >= 0")
    v = abs(float(speed_mps))
    return v * tau_lat_s + (v * v) / (2.0 * a_max_dec)


def braking_velocity_bound(d_clear: float, tau_lat_s: float, a_max_dec: float) -> float:
    """Closed-form speed upper bound matching Chapter 2 eq:rua-velocity-brake-bound.

    |v| <= sqrt((a_max_dec * tau_lat)^2 + 2 * a_max_dec * d_clear) - a_max_dec * tau_lat
    """
    if a_max_dec <= 0.0:
        raise ValueError("a_max_dec must be > 0")
    if tau_lat_s < 0.0:
        raise ValueError("tau_lat_s must be >= 0")
    if d_clear <= 0.0:
        return 0.0
    b = a_max_dec * tau_lat_s
    return max(0.0, math.sqrt(b * b + 2.0 * a_max_dec * float(d_clear)) - b)


def clamp_velocity_ramp(
    prev_vel: Vec3,
    target_vel: Vec3,
    dt_s: float,
    a_max_ramp: float,
    v_cap: float,
) -> tuple[Vec3, bool, bool]:
    """Apply Euclidean acceleration ramp limiting and speed cap.

    Returns ``(clamped_vel, ramp_clamped, cap_clamped)``.
    """
    if dt_s <= 0.0:
        raise ValueError("dt_s must be > 0")
    if a_max_ramp <= 0.0:
        raise ValueError("a_max_ramp must be > 0")
    cap = max(0.0, float(v_cap))

    cap_clamped = False
    desired = target_vel
    speed_in = vec3_norm(desired)
    if speed_in > cap:
        desired = vec3_scale(desired, cap / speed_in) if speed_in > 0.0 else (0.0, 0.0, 0.0)
        cap_clamped = True

    ramp_clamped = False
    delta = vec3_sub(desired, prev_vel)
    max_delta = a_max_ramp * dt_s
    delta_norm = vec3_norm(delta)
    if delta_norm > max_delta:
        out = vec3_add(prev_vel, vec3_scale(delta, max_delta / delta_norm))
        ramp_clamped = True
    else:
        out = desired

    out_norm = vec3_norm(out)
    if out_norm > cap:
        out = vec3_scale(out, cap / out_norm) if out_norm > 0.0 else (0.0, 0.0, 0.0)
        cap_clamped = True

    return out, ramp_clamped, cap_clamped


@dataclass(frozen=True)
class SafetyConfig:
    """Deterministic safety parameters for the CPU arm sandbox."""

    max_frame_age_s: float = MAX_FRAME_AGE_S
    max_loc_residual_m: float = MAX_LOC_RESIDUAL_M
    watchdog_timeout_s: float = 1.5
    min_cmd_interval_s: float = 0.05
    tau_lat_s: float = 0.10
    a_max_dec_mps2: float = 1.2
    a_max_ramp_mps2: float = 1.0
    v_cruise_max_mps: float = 0.35
    max_contact_force_n: float = 18.0


class SafetyGuardrail:
    """Stateful deterministic guardrail protecting the simulated manipulator."""

    def __init__(
        self,
        config: SafetyConfig | None = None,
        envelope: WorkspaceEnvelope | None = None,
    ) -> None:
        self.config = config or SafetyConfig()
        self.envelope = envelope or WorkspaceEnvelope()
        self._estop_latched: bool = False
        self._estop_reason: str = ""
        self._last_heartbeat_t: float | None = None
        self._last_tx_t: float | None = None
        self._last_cmd_sig: str | None = None
        self.events: list[dict[str, Any]] = []

    @property
    def estop_latched(self) -> bool:
        return self._estop_latched

    @property
    def estop_reason(self) -> str:
        return self._estop_reason

    def _log(self, now: float, event: str, detail: dict[str, Any]) -> None:
        self.events.append({"t": round(now, 6), "event": event, **detail})

    def check_observation_gates(
        self,
        obs: ObservationSummary,
        now: float,
        *,
        max_frame_age_s: float | None = None,
        max_loc_residual_m: float | None = None,
    ) -> tuple[bool, str]:
        """Fail-closed freshness and localization residual checks."""
        age_limit = self.config.max_frame_age_s if max_frame_age_s is None else float(max_frame_age_s)
        loc_limit = self.config.max_loc_residual_m if max_loc_residual_m is None else float(max_loc_residual_m)

        age = safe_frame_age(now, obs.t_stamp)
        if age is None:
            self._log(now, "gate_reject", {"reason": "FRAME_STAMP_MISSING"})
            return False, "FRAME_STAMP_MISSING"
        if age < -1e-6:
            self._log(now, "gate_reject", {"reason": "FRAME_STAMP_FUTURE", "age_s": round(age, 6)})
            return False, "FRAME_STAMP_FUTURE"
        if age > age_limit:
            self._log(now, "gate_reject", {"reason": "FRAME_STALE", "age_s": round(age, 6)})
            return False, "FRAME_STALE"
        if not is_finite_number(obs.loc_residual_m) or obs.loc_residual_m < 0.0:
            self._log(now, "gate_reject", {"reason": "LOCALIZATION_INVALID"})
            return False, "LOCALIZATION_INVALID"
        if obs.loc_residual_m > loc_limit:
            self._log(
                now,
                "gate_reject",
                {"reason": "LOCALIZATION_DIVERGED", "loc_residual_m": round(obs.loc_residual_m, 6)},
            )
            return False, "LOCALIZATION_DIVERGED"
        return True, "OK"

    def check_workspace_target(self, target: Vec3, now: float) -> tuple[bool, str]:
        ok, reason = self.envelope.is_inside(target)
        if not ok:
            self._log(now, "workspace_reject", {"target": [round(c, 4) for c in target], "reason": reason})
        return ok, reason

    def clamp_contact_force(self, requested_n: float) -> float:
        if not is_finite_number(requested_n) or requested_n < 0.0:
            return 0.0
        return min(float(requested_n), self.config.max_contact_force_n)

    def limit_velocity_cmd(
        self,
        curr_pos: Vec3,
        prev_vel: Vec3,
        desired_vel: Vec3,
        dt_s: float,
        *,
        frame_age_s: float = 0.0,
    ) -> tuple[Vec3, dict[str, Any]]:
        """Bound EE velocity via workspace braking clearance and acceleration ramp."""
        if not is_finite_number(frame_age_s):
            raise ValueError(f"frame_age_s must be a finite number, got {frame_age_s!r}")
        d_clear = max(0.0, self.envelope.distance_to_boundary(curr_pos))
        eff_tau = self.config.tau_lat_s + max(0.0, float(frame_age_s))
        v_brake = braking_velocity_bound(d_clear, eff_tau, self.config.a_max_dec_mps2)
        v_cap = min(self.config.v_cruise_max_mps, v_brake)

        v_in_norm = vec3_norm(desired_vel)
        out_vel, ramp_clamped, cap_clamped = clamp_velocity_ramp(
            prev_vel, desired_vel, dt_s, self.config.a_max_ramp_mps2, v_cap
        )
        v_out_norm = vec3_norm(out_vel)
        info = {
            "d_clear_m": round(d_clear, 6),
            "eff_tau_s": round(eff_tau, 6),
            "v_brake_bound_mps": round(v_brake, 6),
            "v_cap_mps": round(v_cap, 6),
            "v_in_mps": round(v_in_norm, 6),
            "v_out_mps": round(v_out_norm, 6),
            "brake_clamped": v_in_norm > v_brake + 1e-9,
            "cap_clamped": cap_clamped,
            "ramp_clamped": ramp_clamped,
        }
        return out_vel, info

    def should_throttle(
        self,
        cmd_sig: str,
        now: float,
        *,
        is_stop: bool = False,
        force: bool = False,
    ) -> tuple[bool, str]:
        """Rate-limit repeated non-stop commands while unconditionally exempting stops."""
        if force or is_stop:
            self._last_tx_t = now
            self._last_cmd_sig = cmd_sig
            self._log(now, "throttle_bypass", {"sig": cmd_sig, "is_stop": is_stop, "force": force})
            return False, "bypass"

        if self._estop_latched:
            self._log(now, "blocked_by_estop", {"sig": cmd_sig})
            return True, "estop_latched"

        if self._last_cmd_sig == cmd_sig and self._last_tx_t is not None:
            if (now - self._last_tx_t) < self.config.min_cmd_interval_s:
                self._log(now, "throttled", {"sig": cmd_sig, "dt_s": round(now - self._last_tx_t, 6)})
                return True, "throttled"

        self._last_tx_t = now
        self._last_cmd_sig = cmd_sig
        return False, "allow"

    def latch_estop(self, now: float, reason: str) -> None:
        """Unconditionally latch emergency stop (never throttled)."""
        self._estop_latched = True
        self._estop_reason = reason
        self._last_tx_t = now
        self._last_cmd_sig = "estop"
        self._log(now, "estop_latched", {"reason": reason})

    def reset_estop(self, now: float, *, operator_ack: bool) -> bool:
        """Clear latched emergency stop only upon explicit operator acknowledgement."""
        if not operator_ack:
            self._log(now, "estop_reset_denied", {"reason": "missing_operator_ack"})
            return False
        self._estop_latched = False
        self._estop_reason = ""
        self._last_heartbeat_t = now
        self._log(now, "estop_reset", {"operator_ack": True})
        return True

    def kick_watchdog(self, now: float) -> None:
        self._last_heartbeat_t = float(now)

    def check_watchdog(self, now: float) -> bool:
        """Trigger latched estop if upstream heartbeat stalls past watchdog_timeout_s."""
        if self._last_heartbeat_t is None:
            self._last_heartbeat_t = float(now)
            return False
        gap = float(now) - self._last_heartbeat_t
        if gap > self.config.watchdog_timeout_s:
            if not self._estop_latched:
                self.latch_estop(now, f"watchdog_timeout:{gap:.3f}s")
            return True
        return False
