"""Command-conditioned residual RL Gymnasium environment for Petoi Quaddle Phase-1 skills.

Trains a single 44D -> 4D residual PPO policy on top of Phase1SkillController to:
1. Track commanded body-frame velocity / yaw-rate / height across locomotion skills
   (stand, 8-dir walk, in-place spin, crawl, trot, sideways).
2. Stabilize mid-episode cross-command transitions without body contact or joint overspeed.
3. Generalize across mild friction and initial-heading perturbations.

Never edits floating-base state or applies external forces during episodes.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import gymnasium as gym
from gymnasium import spaces
import mujoco
import numpy as np

from controller_skills import (
    COMMAND_SPECS,
    DEFAULT_LIBRARY_PATH,
    Phase1SkillController,
    RL_LOCOMOTION_TOKENS,
    ROOT,
    SIDES,
    body_local_velocity,
    body_yaw,
    load_skill_library,
    wrap_angle,
)


# Weighted skill sampling so hard skills (back, spin, trot, sideways, transitions) get rich coverage
DEFAULT_SAMPLING_WEIGHTS: Dict[str, float] = {
    "kup": 1.0,
    "kwkF": 1.2,
    "kbkF": 1.8,
    "kwkL": 1.0,
    "kwkR": 1.0,
    "kbkL": 1.1,
    "kbkR": 1.1,
    "kvtL": 1.6,
    "kvtR": 1.6,
    "kcrF": 1.2,
    "kcrL": 0.9,
    "kcrR": 0.9,
    "ktrF": 1.6,
    "ktrL": 1.0,
    "ktrR": 1.0,
    "ksideL": 2.0,
    "ksideR": 2.0,
}


class QuaddleCommandEnv(gym.Env):
    """Multi-command residual RL environment with mid-episode skill switching."""

    metadata = {"render_modes": []}

    def __init__(
        self,
        library_path: Optional[Path] = None,
        episode_seconds: float = 16.0,
        switch_interval_range: Tuple[float, float] = (3.0, 5.0),
        residual_scale: float = 0.18,
        randomize: bool = True,
        fixed_schedule: Optional[Sequence[Tuple[float, str]]] = None,
        allowed_tokens: Optional[Sequence[str]] = None,
    ):
        super().__init__()
        self.model = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
        self.data = mujoco.MjData(self.model)
        self.library = load_skill_library(library_path or DEFAULT_LIBRARY_PATH)
        self.frame_skip = 10  # 100 Hz control over 1 kHz physics
        self.dt = self.model.opt.timestep * self.frame_skip
        self.max_steps = round(episode_seconds / self.dt)
        self.switch_interval_range = switch_interval_range
        self.residual_scale = float(residual_scale)
        self.randomize = bool(randomize)
        self.fixed_schedule = list(fixed_schedule) if fixed_schedule is not None else None

        all_tokens = [t for t in (allowed_tokens or RL_LOCOMOTION_TOKENS) if t in self.library["skills"]]
        if not all_tokens:
            raise ValueError("No valid locomotion tokens found in skill library")
        self.tokens: List[str] = all_tokens
        w = np.array([DEFAULT_SAMPLING_WEIGHTS.get(t, 1.0) for t in self.tokens], dtype=float)
        self.token_probs = w / w.sum()

        self.body_id = self.model.body("body").id
        self.body_geom = self.model.geom("body_contact").id
        self.ground_geom = self.model.geom("ground").id
        self.vids = np.array([self.model.jnt_dofadr[self.model.joint(s + "_thigh").id] for s in SIDES])
        self.original_friction = self.model.geom_friction.copy()
        self.friction_ids = [self.ground_geom] + [
            i for i in range(self.model.ngeom)
            if "_wheel" in (self.model.geom(i).name or "") and "_contact_" in (self.model.geom(i).name or "")
        ]

        self.action_space = spaces.Box(-1.0, 1.0, shape=(4,), dtype=np.float32)
        self.observation_space = spaces.Box(-np.inf, np.inf, shape=(52,), dtype=np.float32)

        self.controller = Phase1SkillController(
            self.model, library=self.library, control_hz=100, residual_scale=self.residual_scale
        )
        self.steps = 0
        self._done = True
        self._next_switch_step = 0
        self._schedule_idx = 0
        self._segment_start_yaw = 0.0
        self._prev_yaw = 0.0
        self._prev_xy = np.zeros(2, dtype=float)
        self._prev_action = np.zeros(4, dtype=float)
        self._command_targets: Dict[str, Tuple[float, float, float, float]] = self._derive_command_targets()

    def _derive_command_targets(self) -> Dict[str, Tuple[float, float, float, float]]:
        """Derive achievable target (v_fwd, v_lat, wz, z) per token from COMMAND_SPECS and library."""
        out: Dict[str, Tuple[float, float, float, float]] = {}
        for tok, (vf, vl, wz, zc, _fam) in COMMAND_SPECS.items():
            out[tok] = (vf, vl, wz, zc)
        return out

    def _sample_next_token(self, current: Optional[str]) -> str:
        if len(self.tokens) == 1:
            return self.tokens[0]
        for _ in range(8):
            cand = str(self.np_random.choice(self.tokens, p=self.token_probs))
            if cand != current:
                return cand
        return self.tokens[0]

    def reset(self, *, seed: Optional[int] = None, options: Optional[Dict[str, Any]] = None):
        super().reset(seed=seed)
        mujoco.mj_resetData(self.model, self.data)
        self.model.geom_friction[:] = self.original_friction
        if self.randomize:
            yaw = float(self.np_random.uniform(-0.08, 0.08))
            self.data.qpos[3:7] = [math.cos(yaw / 2.0), 0.0, 0.0, math.sin(yaw / 2.0)]
            scale = float(self.np_random.uniform(0.88, 1.12))
            self.model.geom_friction[self.friction_ids, 0] = self.original_friction[self.friction_ids, 0] * scale
        mujoco.mj_forward(self.model, self.data)

        self.controller.reset_state(self.data.ctrl)
        self.controller.set_command("kup", self.data)
        # Settle smoothly in support stance before episode begins (1.2 s)
        for _ in range(1200):
            self.controller(self.data)
            mujoco.mj_step(self.model, self.data)
        mujoco.mj_forward(self.model, self.data)

        self.steps = 0
        self._done = False
        self._prev_action.fill(0.0)
        self._schedule_idx = 0

        if self.fixed_schedule is not None:
            init_tok = self.fixed_schedule[0][1]
            self._schedule_idx = 1
            self.controller.set_command(init_tok, self.data)
        elif options and "token" in options:
            self.controller.set_command(str(options["token"]), self.data)
            self._next_switch_step = self.max_steps + 10
        else:
            first_tok = self._sample_next_token(None)
            self.controller.set_command(first_tok, self.data)
            lo, hi = self.switch_interval_range
            self._next_switch_step = round(float(self.np_random.uniform(lo, hi)) / self.dt)

        self._segment_start_yaw = body_yaw(self.data, self.body_id)
        self._prev_yaw = self._segment_start_yaw
        self._prev_xy = self.data.qpos[:2].copy()
        obs = self.controller.build_rl_observation(self.data)
        return obs, {"token": self.controller.token}

    def step(self, action):
        if self._done:
            raise RuntimeError("Call reset() before stepping a new episode")
        action = np.asarray(action, dtype=float)
        if action.shape != (4,) or not np.isfinite(action).all():
            raise ValueError("Expected 4 finite residual actions")
        action = np.clip(action, -1.0, 1.0)

        # Handle scheduled or randomized mid-episode command switching
        ep_t = self.steps * self.dt
        if self.fixed_schedule is not None:
            while self._schedule_idx < len(self.fixed_schedule) and ep_t + 1e-9 >= self.fixed_schedule[self._schedule_idx][0]:
                self.controller.set_command(self.fixed_schedule[self._schedule_idx][1], self.data)
                self._segment_start_yaw = body_yaw(self.data, self.body_id)
                self._schedule_idx += 1
        elif self.steps >= self._next_switch_step:
            next_tok = self._sample_next_token(self.controller.token)
            self.controller.set_command(next_tok, self.data)
            self._segment_start_yaw = body_yaw(self.data, self.body_id)
            lo, hi = self.switch_interval_range
            self._next_switch_step = self.steps + round(float(self.np_random.uniform(lo, hi)) / self.dt)

        self.controller.step_control(self.data, residual_action=action)

        fallen = False
        body_hit = False
        max_dq = 0.0
        max_tau = 0.0
        for _ in range(self.frame_skip):
            before = float(self.data.time)
            mujoco.mj_step(self.model, self.data)
            if self.data.time <= before or not np.isfinite(self.data.qpos).all() or self.data.warning.number.sum() > 0:
                self._done = True
                return np.zeros(52, dtype=np.float32), -4.0, True, False, {"failure": "nonfinite"}
            max_dq = max(max_dq, float(np.max(np.abs(self.data.qvel[self.vids]))))
            max_tau = max(max_tau, float(np.max(np.abs(self.data.actuator_force))))
            if any(
                self.body_geom in (c.geom1, c.geom2) and self.ground_geom in (c.geom1, c.geom2)
                for c in self.data.contact
            ):
                body_hit = True
        mujoco.mj_forward(self.model, self.data)
        self.steps += 1

        upright = float(self.data.xmat[self.body_id, 8])
        z_height = float(self.data.qpos[2])
        fallen = body_hit or upright < 0.72 or z_height < 0.023

        # Step-averaged body-frame velocities from actual pose delta over dt (noise-free!)
        yaw_now = body_yaw(self.data, self.body_id)
        wz = wrap_angle(yaw_now - self._prev_yaw) / self.dt
        dxy = self.data.qpos[:2] - self._prev_xy
        yaw_mid = wrap_angle(self._prev_yaw + 0.5 * wrap_angle(yaw_now - self._prev_yaw))
        v_fwd = float(dxy @ np.array([math.sin(yaw_mid), -math.cos(yaw_mid)])) / self.dt
        v_lat = float(dxy @ np.array([math.cos(yaw_mid), math.sin(yaw_mid)])) / self.dt
        v_up = float(self.data.qvel[2])
        self._prev_yaw = yaw_now
        self._prev_xy = self.data.qpos[:2].copy()

        tok = self.controller.token
        vf_cmd, vl_cmd, wz_cmd, z_cmd = self._command_targets[tok]
        fam = COMMAND_SPECS[tok][4]

        # Skill-aware dense tracking reward (with signed progress to prevent slow-down hacking)
        if fam == "stand":
            r_track = (
                1.2 * math.exp(-((v_fwd / 0.02) ** 2 + (v_lat / 0.02) ** 2 + (wz / 0.15) ** 2))
                - 0.25 * float(np.mean(action ** 2))
            )
            r_heading = 0.0
        elif fam == "spin":
            sgn = 1.0 if wz_cmd > 0 else -1.0
            r_track = (
                1.1 * math.exp(-((wz - wz_cmd) / 0.30) ** 2)
                + 0.7 * float(np.clip((sgn * wz) / max(0.2, abs(wz_cmd)), -0.5, 1.15))
                + 0.4 * math.exp(-((v_fwd / 0.04) ** 2 + (v_lat / 0.04) ** 2))
            )
            r_heading = 0.0
        elif fam == "sideways":
            sgn = 1.0 if vl_cmd > 0 else -1.0
            yaw_err = abs(wrap_angle(yaw_now - self._segment_start_yaw))
            # Linear signed lateral progress ensures moving sideways strictly beats slowing down
            r_track = (
                45.0 * float(np.clip(sgn * v_lat, -0.02, 0.06))
                + 0.8 * math.exp(-((v_lat - vl_cmd) / 0.020) ** 2)
                + 0.25 * math.exp(-(v_fwd / 0.035) ** 2)
            )
            r_heading = -0.90 * (yaw_err ** 2)
        elif fam in ("walk_arc",) or abs(wz_cmd) > 1e-3:
            sgn_w = 1.0 if wz_cmd > 0 else -1.0
            sgn_f = 1.0 if vf_cmd >= 0 else -1.0
            r_track = (
                0.75 * math.exp(-((v_fwd - vf_cmd) / 0.04) ** 2)
                + 0.35 * float(np.clip((sgn_f * v_fwd) / max(0.03, abs(vf_cmd)), -0.3, 1.15))
                + 0.85 * math.exp(-((wz - wz_cmd) / 0.16) ** 2)
                + 0.65 * float(np.clip((sgn_w * wz) / max(0.08, abs(wz_cmd)), -0.4, 1.2))
            )
            r_heading = 0.0
        else:
            # Straight walk_fwd, walk_back, crawl, trot
            yaw_err = abs(wrap_angle(yaw_now - self._segment_start_yaw))
            sgn_f = 1.0 if vf_cmd >= 0 else -1.0
            r_track = (
                1.1 * math.exp(-((v_fwd - vf_cmd) / 0.04) ** 2)
                + 0.45 * float(np.clip((sgn_f * v_fwd) / max(0.04, abs(vf_cmd)), -0.3, 1.15))
                + 0.25 * math.exp(-(v_lat / 0.03) ** 2)
                + 0.25 * math.exp(-(wz / 0.20) ** 2)
            )
            r_heading = -0.80 * (yaw_err ** 2)

        # Common physical quality & safety terms
        r_upright = 0.35 * upright
        r_height = -0.35 * ((z_height - z_cmd) / 0.012) ** 2
        r_bounce = -0.06 * (v_up / 0.10) ** 2
        r_speed = -2.5 * max(0.0, max_dq - 8.6) ** 2 - (12.0 if max_dq > 9.5 else 0.0)
        r_effort = -0.02 * float(np.mean((self.data.actuator_force / 0.245) ** 2))
        r_smooth = -0.04 * float(np.mean((action - self._prev_action) ** 2))
        r_res = -0.025 * float(np.mean(action ** 2))

        terms = {
            "track": r_track,
            "heading": r_heading,
            "upright": r_upright,
            "height": r_height,
            "bounce": r_bounce,
            "joint_speed": r_speed,
            "effort": r_effort,
            "smooth": r_smooth,
            "residual": r_res,
        }
        reward = self.dt * sum(terms.values()) - (4.0 if fallen else 0.0)
        self._prev_action = action.copy()

        terminated = bool(fallen)
        truncated = bool(self.steps >= self.max_steps and not terminated)
        self._done = terminated or truncated
        obs = self.controller.build_rl_observation(self.data)
        info = {
            "token": tok,
            "v_fwd": v_fwd,
            "v_lat": v_lat,
            "wz": wz,
            "upright": upright,
            "z_height": z_height,
            "max_dq": max_dq,
            "max_tau": max_tau,
            "body_hit": body_hit,
            "fallen": terminated,
            "reward_terms": terms,
        }
        return obs, float(reward), terminated, truncated, info
