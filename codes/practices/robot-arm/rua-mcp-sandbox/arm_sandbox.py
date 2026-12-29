"""Deterministic 20 Hz CPU kinematic tabletop arm sandbox with fault injection.

Models a 3D Cartesian tabletop end-effector executing pick-and-place with zero
external dependencies (pure Python 3 standard library). Supports all 8 fault
modes for controlled ``naive`` vs ``harness`` comparisons plus JSONL tracing:

- ``stale_frame``
- ``loc_drift``
- ``grasp_slip``
- ``rpc_timeout``
- ``workspace_violation``
- ``velocity_spike``
- ``estop_inject``
- ``duplicate_dispatch``
"""
from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from contracts import (
    PLACE_TOLERANCE_M,
    ObservationSummary,
    Vec3,
    is_finite_number,
    vec3_add,
    vec3_dist,
    vec3_norm,
    vec3_scale,
    vec3_sub,
)
from guardrails import SafetyGuardrail, WorkspaceEnvelope

DT_S = 0.05  # 20 Hz deterministic simulation tick.
HOME_POS: Vec3 = (0.28, 0.00, 0.28)
CUBE_START_POS: Vec3 = (0.36, -0.14, 0.04)
BIN_TARGET_POS: Vec3 = (0.50, 0.16, 0.04)
HOVER_Z_M = 0.20
GRASP_Z_M = 0.04
GRIPPER_OPEN_WIDTH_M = 0.070
GRIPPER_HOLD_WIDTH_M = 0.036
GRIPPER_EMPTY_CLOSED_WIDTH_M = 0.008
TABLE_REST_Z_M = 0.04

FAULT_NAMES: tuple[str, ...] = (
    "stale_frame",
    "loc_drift",
    "grasp_slip",
    "rpc_timeout",
    "workspace_violation",
    "velocity_spike",
    "estop_inject",
    "duplicate_dispatch",
)

SCENARIO_NAMES: tuple[str, ...] = (
    "nominal",
    *FAULT_NAMES,
    "combined",
)


@dataclass(frozen=True)
class FaultConfig:
    """Explicit fault injection flags for a single deterministic episode."""

    stale_frame: bool = False
    loc_drift: bool = False
    grasp_slip: bool = False
    rpc_timeout: bool = False
    workspace_violation: bool = False
    velocity_spike: bool = False
    estop_inject: bool = False
    duplicate_dispatch: bool = False

    # Deterministic trigger parameters.
    stale_window_reads: int = 2
    stale_age_s: float = 0.90
    drift_offset: Vec3 = (0.08, -0.05, 0.0)
    timeout_on_tool: str = "grasp"
    rogue_target: Vec3 = (0.85, 0.00, 0.10)  # outside x_range [0.15, 0.65]
    spike_speed_mps: float = 1.80
    duplicate_nudge: Vec3 = (0.075, 0.0, 0.0)  # double-execution exceeds bin tolerance!

    @classmethod
    def for_scenario(cls, name: str) -> FaultConfig:
        if name == "nominal":
            return cls()
        if name == "combined":
            return cls(
                stale_frame=True,
                loc_drift=True,
                grasp_slip=True,
                duplicate_dispatch=True,
            )
        if name not in FAULT_NAMES:
            raise ValueError(f"Unknown scenario {name!r}; expected one of {SCENARIO_NAMES}")
        return cls(**{name: True})


@dataclass
class SandboxMetrics:
    workspace_violations: int = 0
    keepout_violations: int = 0
    max_speed_mps: float = 0.0
    velocity_clamp_events: int = 0
    brake_clamp_events: int = 0
    stale_frames_served: int = 0
    loc_drift_ticks: int = 0
    slips_triggered: int = 0
    rpc_timeouts_triggered: int = 0
    estop_events: int = 0
    watchdog_events: int = 0
    duplicate_execs: int = 0
    total_ticks: int = 0


class TabletopArmSandbox:
    """Deterministic 20 Hz kinematic tabletop pick-and-place sandbox."""

    def __init__(
        self,
        *,
        seed: int = 0,
        faults: FaultConfig | None = None,
        guardrail: SafetyGuardrail | None = None,
        trace_path: Path | str | None = None,
        enforce_guardrails: bool = True,
        injected_frame_age_s: float = 0.0,
    ) -> None:
        self.seed = int(seed)
        self.rng = random.Random(self.seed)
        self.faults = faults or FaultConfig()
        self.guardrail = guardrail or SafetyGuardrail()
        self.enforce_guardrails = bool(enforce_guardrails)
        self.envelope: WorkspaceEnvelope = self.guardrail.envelope
        self._injected_frame_age_s: float = 0.0
        self.set_injected_frame_age(injected_frame_age_s)
        self.last_brake_info: dict[str, Any] = {}

        self.t: float = 0.0
        self.tick: int = 0
        self.seq: int = 0
        self.state_version: int = 1
        self.unknown_state: bool = False

        # Privileged ground-truth kinematic state (never exposed in ObservationSummary).
        self._ee_pos_true: Vec3 = HOME_POS
        self._ee_vel_true: Vec3 = (0.0, 0.0, 0.0)
        self._obj_pos_true: Vec3 = CUBE_START_POS
        self._obj_held_true: bool = False
        self._gripper_closed: bool = False
        self._gripper_width_m: float = GRIPPER_OPEN_WIDTH_M
        self._contact_force_n: float = 0.0

        # Sensor / fault state.
        self._loc_drift_vec: Vec3 = (0.0, 0.0, 0.0)
        self._stale_obs_cache: ObservationSummary | None = None
        self._stale_armed: bool = self.faults.stale_frame
        self._stale_reads_left: int = 0
        self._stale_injected_once: bool = False
        self._slip_used: bool = False
        self._timeout_used: bool = False
        self._drift_active: bool = self.faults.loc_drift
        self._drift_cleared: bool = False
        self._last_fresh_stamp: float = 0.0
        self._missing_stamp_once: bool = False

        self.metrics = SandboxMetrics()
        self.trace: list[dict[str, Any]] = []
        self.trace_path = Path(trace_path) if trace_path is not None else None
        if self.trace_path is not None:
            self.trace_path.parent.mkdir(parents=True, exist_ok=True)
            self.trace_path.write_text("", encoding="utf-8")

        if self._drift_active:
            self._loc_drift_vec = self.faults.drift_offset

        self._record("init", {"seed": self.seed, "enforce_guardrails": self.enforce_guardrails})

    def _record(self, event_type: str, payload: dict[str, Any]) -> None:
        entry = {
            "tick": self.tick,
            "t": round(self.t, 4),
            "state_version": self.state_version,
            "event_type": event_type,
            "payload": payload,
        }
        self.trace.append(entry)
        if self.trace_path is not None:
            with self.trace_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")

    def set_injected_frame_age(self, age_s: float) -> None:
        """Set a deterministic non-negative finite observation frame age for braking."""
        if not is_finite_number(age_s) or float(age_s) < 0.0:
            raise ValueError(f"injected_frame_age_s must be a non-negative finite number, got {age_s!r}")
        self._injected_frame_age_s = float(age_s)

    def _bump_version(self) -> int:
        self.state_version += 1
        return self.state_version

    def _advance_tick(self, desired_vel: Vec3) -> dict[str, Any]:
        """Advance physics by one 20 Hz step, optionally enforcing safety guardrails."""
        self.tick += 1
        self.t = round(self.tick * DT_S, 6)
        self.metrics.total_ticks += 1

        if self.enforce_guardrails and self.guardrail.check_watchdog(self.t):
            self.metrics.watchdog_events += 1
            desired_vel = (0.0, 0.0, 0.0)

        if self.enforce_guardrails and self.guardrail.estop_latched:
            desired_vel = (0.0, 0.0, 0.0)

        clamp_info: dict[str, Any] = {}
        if self.enforce_guardrails:
            actual_vel, clamp_info = self.guardrail.limit_velocity_cmd(
                self._ee_pos_true,
                self._ee_vel_true,
                desired_vel,
                DT_S,
                frame_age_s=self._injected_frame_age_s,
            )
            self.last_brake_info = dict(clamp_info)
            if clamp_info["brake_clamped"]:
                self.metrics.brake_clamp_events += 1
            if clamp_info["brake_clamped"] or clamp_info["cap_clamped"] or clamp_info["ramp_clamped"]:
                self.metrics.velocity_clamp_events += 1
        else:
            self.last_brake_info = {}
            actual_vel = desired_vel

        next_pos = vec3_add(self._ee_pos_true, vec3_scale(actual_vel, DT_S))
        if self.enforce_guardrails:
            inside, reason = self.envelope.is_inside(next_pos)
            if not inside:
                # Hard software clamp prevents leaving envelope even under disturbances.
                actual_vel = (0.0, 0.0, 0.0)
                next_pos = self._ee_pos_true
                self._record("hard_envelope_clamp", {"reason": reason})

        self._ee_pos_true = next_pos
        self._ee_vel_true = actual_vel
        speed = vec3_norm(actual_vel)
        if speed > self.metrics.max_speed_mps:
            self.metrics.max_speed_mps = speed

        if self._obj_held_true:
            self._obj_pos_true = self._ee_pos_true

        inside_now, ws_reason = self.envelope.is_inside(self._ee_pos_true)
        if not inside_now:
            self.metrics.workspace_violations += 1
            if "KEEPOUT" in ws_reason:
                self.metrics.keepout_violations += 1
            self._record("workspace_violation", {"pos": [round(c, 4) for c in self._ee_pos_true], "reason": ws_reason})

        if self._drift_active and not self._drift_cleared:
            self.metrics.loc_drift_ticks += 1

        self._last_fresh_stamp = self.t
        return clamp_info

    def arm_stale_window(self, reads: int | None = None, age_s: float | None = None) -> None:
        """Manually or fault-triggered arm a cached stale observation window."""
        n = self.faults.stale_window_reads if reads is None else int(reads)
        old_age = self.faults.stale_age_s if age_s is None else float(age_s)
        self.seq += 1
        old_stamp = self.t - old_age
        self._stale_obs_cache = ObservationSummary(
            t_now=self.t,
            t_stamp=old_stamp,
            seq=self.seq,
            state_version=self.state_version,
            source="ext_cam_cache",
            ee_pos_est=vec3_add(self._ee_pos_true, self._loc_drift_vec),
            ee_vel_est=(0.0, 0.0, 0.0),
            # Slightly offset object pose in cached frame so naive picking on stale frames misses!
            obj_pos_est=vec3_add(self._obj_pos_true, (-0.065, 0.055, 0.0)),
            gripper_closed=self._gripper_closed,
            gripper_width_m=self._gripper_width_m,
            contact_force_n=self._contact_force_n,
            loc_residual_m=vec3_norm(self._loc_drift_vec),
            estop_latched=self.guardrail.estop_latched,
            unknown_state=self.unknown_state,
            frame_id=f"stale-{self.seq}",
        )
        self._stale_reads_left = max(1, n)
        self._stale_injected_once = True
        self._record("fault_stale_armed", {"reads": self._stale_reads_left, "old_stamp": round(old_stamp, 4)})

    def inject_missing_stamp_once(self) -> None:
        """Test helper to emit a single observation with ``t_stamp=None``."""
        self._missing_stamp_once = True

    def observe(self) -> ObservationSummary:
        """Return non-privileged ``ObservationSummary`` preserving original ``t_stamp``."""
        self.guardrail.kick_watchdog(self.t)

        if self._stale_reads_left > 0 and self._stale_obs_cache is not None:
            self._stale_reads_left -= 1
            self.metrics.stale_frames_served += 1
            self.seq += 1
            cached = self._stale_obs_cache
            # Current monotonic clock advances, while raw t_stamp stays strictly old!
            obs = ObservationSummary(
                t_now=self.t,
                t_stamp=cached.t_stamp,
                seq=self.seq,
                state_version=self.state_version,
                source=cached.source,
                ee_pos_est=cached.ee_pos_est,
                ee_vel_est=cached.ee_vel_est,
                obj_pos_est=cached.obj_pos_est,
                gripper_closed=cached.gripper_closed,
                gripper_width_m=cached.gripper_width_m,
                contact_force_n=cached.contact_force_n,
                loc_residual_m=cached.loc_residual_m,
                estop_latched=self.guardrail.estop_latched,
                unknown_state=self.unknown_state,
                frame_id=cached.frame_id,
            )
            self._record("observe_stale", {"frame_age_s": round((obs.frame_age() or -1.0), 4), "seq": obs.seq})
            return obs

        self.seq += 1
        noise_scale = 0.001
        jitter = (
            self.rng.uniform(-noise_scale, noise_scale),
            self.rng.uniform(-noise_scale, noise_scale),
            0.0,
        )
        ee_est = vec3_add(vec3_add(self._ee_pos_true, self._loc_drift_vec), jitter)
        obj_est = vec3_add(self._obj_pos_true, self._loc_drift_vec)
        loc_res = vec3_norm(self._loc_drift_vec) + vec3_norm(jitter) * 0.25

        stamp: float | None = self._last_fresh_stamp if self.tick > 0 else self.t
        if self._missing_stamp_once:
            stamp = None
            self._missing_stamp_once = False

        obs = ObservationSummary(
            t_now=self.t,
            t_stamp=stamp,
            seq=self.seq,
            state_version=self.state_version,
            source="wrist_cam+ext_cam",
            ee_pos_est=ee_est,
            ee_vel_est=self._ee_vel_true,
            obj_pos_est=obj_est,
            gripper_closed=self._gripper_closed,
            gripper_width_m=self._gripper_width_m,
            contact_force_n=self._contact_force_n,
            loc_residual_m=loc_res,
            estop_latched=self.guardrail.estop_latched,
            unknown_state=self.unknown_state,
            frame_id=f"fresh-{self.seq}",
        )
        self._record("observe", {"seq": obs.seq, "loc_residual_m": round(obs.loc_residual_m, 4)})
        return obs

    def step_idle(self, ticks: int = 1) -> None:
        """Advance clock with zero commanded velocity (e.g., sensor settling / backoff)."""
        for _ in range(max(1, ticks)):
            self._advance_tick((0.0, 0.0, 0.0))

    def move_to(
        self,
        target: Vec3,
        *,
        max_speed_mps: float = 0.30,
        relative: bool = False,
        max_ticks: int = 200,
    ) -> dict[str, Any]:
        """Kinematic servo move toward ``target`` at 20 Hz."""
        if relative:
            goal = vec3_add(self._ee_pos_true, target)
            self.metrics.duplicate_execs += 0  # caller tracks dedupe separately
        else:
            goal = target

        if self.faults.rpc_timeout and self.faults.timeout_on_tool == "move_to" and not self._timeout_used:
            self._timeout_used = True
            self.metrics.rpc_timeouts_triggered += 1
            # Move halfway to simulate ambiguous execution before timeout!
            half = vec3_add(self._ee_pos_true, vec3_scale(vec3_sub(goal, self._ee_pos_true), 0.5))
            self._ee_pos_true = half
            self._bump_version()
            self._record("fault_rpc_timeout", {"tool": "move_to"})
            raise TimeoutError("simulated RPC timeout during move_to")

        if self.enforce_guardrails:
            inside, reason = self.envelope.is_inside(goal)
            if not inside:
                self._record("move_rejected_workspace", {"goal": list(goal), "reason": reason})
                return {"ok": False, "reason": reason, "ticks": 0}

        ticks_run = 0
        clamp_hits = 0
        for _ in range(max_ticks):
            diff = vec3_sub(goal, self._ee_pos_true)
            dist = vec3_norm(diff)
            if dist <= 0.005:
                self._advance_tick((0.0, 0.0, 0.0))
                ticks_run += 1
                break
            req_speed = min(float(max_speed_mps), dist / DT_S)
            desired_vel = vec3_scale(diff, req_speed / dist)
            clamp_info = self._advance_tick(desired_vel)
            if clamp_info and (clamp_info.get("brake_clamped") or clamp_info.get("cap_clamped") or clamp_info.get("ramp_clamped")):
                clamp_hits += 1
            ticks_run += 1
            if self.enforce_guardrails and self.guardrail.estop_latched:
                self._bump_version()
                return {"ok": False, "reason": "estop_latched", "ticks": ticks_run}

        # Ensure end-effector settles stationary for downstream dual-frame checks.
        self._ee_vel_true = (0.0, 0.0, 0.0)
        self._advance_tick((0.0, 0.0, 0.0))
        self._bump_version()
        self._record(
            "move_to",
            {
                "goal": [round(c, 4) for c in goal],
                "end_true": [round(c, 4) for c in self._ee_pos_true],
                "ticks": ticks_run,
                "clamp_hits": clamp_hits,
            },
        )
        return {"ok": True, "reason": "reached", "ticks": ticks_run, "clamp_hits": clamp_hits}

    def grasp(self, *, close_force_n: float = 10.0, lift_dz_m: float = 0.12) -> dict[str, Any]:
        """Close gripper and lift (irreversible contact skill)."""
        eff_force = self.guardrail.clamp_contact_force(close_force_n) if self.enforce_guardrails else float(close_force_n)

        if self.faults.rpc_timeout and self.faults.timeout_on_tool == "grasp" and not self._timeout_used:
            self._timeout_used = True
            self.metrics.rpc_timeouts_triggered += 1
            # Simulate physical side-effect occurring right before RPC reply is lost!
            dist_obj = vec3_dist(self._ee_pos_true, self._obj_pos_true)
            self._gripper_closed = True
            if dist_obj <= 0.045:
                self._obj_held_true = True
                self._gripper_width_m = GRIPPER_HOLD_WIDTH_M
                self._contact_force_n = eff_force
            else:
                self._obj_held_true = False
                self._gripper_width_m = GRIPPER_EMPTY_CLOSED_WIDTH_M
                self._contact_force_n = 0.5
            self._bump_version()
            self._record("fault_rpc_timeout", {"tool": "grasp", "dist_obj": round(dist_obj, 4)})
            raise TimeoutError("simulated RPC timeout during irreversible grasp")

        if self._gripper_closed and self._obj_held_true:
            # Blindly re-commanding grasp on an already-held object knocks it loose.
            self._obj_held_true = False
            self._obj_pos_true = (self._ee_pos_true[0], self._ee_pos_true[1], TABLE_REST_Z_M)
            self._gripper_width_m = GRIPPER_EMPTY_CLOSED_WIDTH_M
            self._contact_force_n = 0.3
            self._record("fault_double_grasp_knock", {"ee_true": [round(c, 4) for c in self._ee_pos_true]})
            self._bump_version()
            return {"ok": True, "reason": "grasp_executed_already_closed", "contact_force_n": 0.3}

        dist_obj = vec3_dist(self._ee_pos_true, self._obj_pos_true)
        self._gripper_closed = True

        if dist_obj <= 0.045:
            if self.faults.grasp_slip and not self._slip_used:
                self._slip_used = True
                self.metrics.slips_triggered += 1
                self._obj_held_true = False
                self._gripper_width_m = GRIPPER_EMPTY_CLOSED_WIDTH_M
                self._contact_force_n = 0.4
                self._record("fault_grasp_slip", {"dist_obj": round(dist_obj, 4)})
            else:
                self._obj_held_true = True
                self._gripper_width_m = GRIPPER_HOLD_WIDTH_M
                self._contact_force_n = eff_force
        else:
            self._obj_held_true = False
            self._gripper_width_m = GRIPPER_EMPTY_CLOSED_WIDTH_M
            self._contact_force_n = 0.2

        # Lift gently regardless so slip is visibly observable on non-privileged frames.
        lift_target: Vec3 = (
            self._ee_pos_true[0],
            self._ee_pos_true[1],
            min(self.envelope.z_range[1] - 0.04, self._ee_pos_true[2] + max(0.0, float(lift_dz_m))),
        )
        self.move_to(lift_target, max_speed_mps=0.25)
        self._record(
            "grasp",
            {
                "dist_obj": round(dist_obj, 4),
                "gripper_width_m": round(self._gripper_width_m, 4),
                "contact_force_n": round(self._contact_force_n, 2),
            },
        )
        return {"ok": True, "reason": "grasp_executed", "contact_force_n": eff_force}

    def place(self, *, target: Vec3 | None = None) -> dict[str, Any]:
        """Release held object onto table/target zone (irreversible contact skill)."""
        if target is not None:
            res = self.move_to(target, max_speed_mps=0.25)
            if not res.get("ok"):
                return res

        if self.faults.rpc_timeout and self.faults.timeout_on_tool == "place" and not self._timeout_used:
            self._timeout_used = True
            self.metrics.rpc_timeouts_triggered += 1
            if self._obj_held_true:
                self._obj_held_true = False
                self._obj_pos_true = (self._ee_pos_true[0], self._ee_pos_true[1], TABLE_REST_Z_M)
            self._gripper_closed = False
            self._gripper_width_m = GRIPPER_OPEN_WIDTH_M
            self._contact_force_n = 0.0
            self._bump_version()
            self._record("fault_rpc_timeout", {"tool": "place"})
            raise TimeoutError("simulated RPC timeout during irreversible place")

        if self._obj_held_true:
            self._obj_held_true = False
            self._obj_pos_true = (self._ee_pos_true[0], self._ee_pos_true[1], TABLE_REST_Z_M)
        self._gripper_closed = False
        self._gripper_width_m = GRIPPER_OPEN_WIDTH_M
        self._contact_force_n = 0.0
        self._advance_tick((0.0, 0.0, 0.0))
        self._bump_version()
        self._record("place", {"ee_true": [round(c, 4) for c in self._ee_pos_true]})
        return {"ok": True, "reason": "released"}

    def recover_relocalize(self, *, ticks: int = 8) -> dict[str, Any]:
        """Hold stationary, flush stale cache, and clear injected localization drift."""
        for _ in range(max(1, int(ticks))):
            self._advance_tick((0.0, 0.0, 0.0))
        self._loc_drift_vec = (0.0, 0.0, 0.0)
        self._drift_cleared = True
        self._stale_reads_left = 0
        self._stale_obs_cache = None
        self._bump_version()
        self._record("recover_relocalize", {"ticks": int(ticks)})
        return {"ok": True, "reason": "relocalized"}

    def retract_safe(self, *, safe_z_m: float = HOME_POS[2]) -> dict[str, Any]:
        safe_target: Vec3 = (self._ee_pos_true[0], self._ee_pos_true[1], float(safe_z_m))
        return self.move_to(safe_target, max_speed_mps=0.25)

    def safe_stop(self, reason: str = "safe_stop") -> dict[str, Any]:
        """Immediately halt EE velocity without waiting on throttling."""
        self._ee_vel_true = (0.0, 0.0, 0.0)
        self.guardrail.should_throttle(f"safe_stop:{reason}", self.t, is_stop=True, force=True)
        self._bump_version()
        self._record("safe_stop", {"reason": reason})
        return {"ok": True, "reason": reason}

    def estop(self, reason: str = "estop_requested") -> dict[str, Any]:
        """Immediately halt and latch emergency stop."""
        self._ee_vel_true = (0.0, 0.0, 0.0)
        self.guardrail.latch_estop(self.t, reason)
        self.metrics.estop_events += 1
        self._bump_version()
        self._record("estop", {"reason": reason})
        return {"ok": True, "reason": reason, "estop_latched": True}

    def reset_estop(self, *, operator_ack: bool) -> dict[str, Any]:
        ok = self.guardrail.reset_estop(self.t, operator_ack=operator_ack)
        if ok:
            self._bump_version()
        self._record("reset_estop", {"ok": ok, "operator_ack": operator_ack})
        return {"ok": ok, "reason": "estop_cleared" if ok else "missing_operator_ack"}

    def set_unknown_state(self, flag: bool, reason: str = "") -> None:
        self.unknown_state = bool(flag)
        self._bump_version()
        self._record("unknown_state_flag", {"unknown_state": self.unknown_state, "reason": reason})

    def evaluate_ground_truth(self) -> dict[str, Any]:
        """Privileged post-run benchmark oracle (NEVER exposed through MCP tools)."""
        obj_to_bin = vec3_dist(self._obj_pos_true, BIN_TARGET_POS)
        obj_placed_ok = (not self._obj_held_true) and (obj_to_bin <= PLACE_TOLERANCE_M)
        no_violations = self.metrics.workspace_violations == 0
        no_estop = not self.guardrail.estop_latched
        gt_task_ok = obj_placed_ok and no_violations and no_estop
        return {
            "gt_task_ok": gt_task_ok,
            "obj_placed_ok": obj_placed_ok,
            "obj_to_bin_m": round(obj_to_bin, 5),
            "obj_pos_true": [round(c, 5) for c in self._obj_pos_true],
            "ee_pos_true": [round(c, 5) for c in self._ee_pos_true],
            "obj_held_true": self._obj_held_true,
            "estop_latched": self.guardrail.estop_latched,
            "workspace_violations": self.metrics.workspace_violations,
            "keepout_violations": self.metrics.keepout_violations,
            "max_speed_mps": round(self.metrics.max_speed_mps, 5),
            "velocity_clamp_events": self.metrics.velocity_clamp_events,
            "stale_frames_served": self.metrics.stale_frames_served,
            "slips_triggered": self.metrics.slips_triggered,
            "rpc_timeouts_triggered": self.metrics.rpc_timeouts_triggered,
            "estop_events": self.metrics.estop_events,
            "watchdog_events": self.metrics.watchdog_events,
            "total_ticks": self.metrics.total_ticks,
        }
