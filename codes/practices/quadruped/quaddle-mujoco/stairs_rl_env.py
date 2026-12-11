"""Multi-height stair-climbing residual RL environment for Quaddle (kqStep + PPO).

Trains a 44D -> 4D residual PPO policy on top of the Phase-2 kqStep climber across
2 mm, 3 mm, and 4 mm x 3-step MuJoCo stairs with yaw, lateral, and friction randomization.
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
    Phase1SkillController,
    ROOT,
    SIDES,
    body_local_velocity,
    body_yaw,
    wrap_angle,
)
from search_skills_phase2 import PHASE2_LIBRARY_PATH
from search_stairs_phase2 import _make_stairs_scene
from scenarios import load_scene


class QuaddleStairsEnv(gym.Env):
    """Residual PPO environment on top of kqStep for robust 2/3/4 mm stair climbing."""

    metadata = {"render_modes": []}

    def __init__(
        self,
        library_path: Path = PHASE2_LIBRARY_PATH,
        step_heights_mm: Sequence[float] = (2.0, 3.0, 4.0, 4.0, 4.0),
        episode_seconds: float = 15.0,
        residual_scale: float = 0.14,
        randomize: bool = True,
        fixed_step_mm: Optional[float] = None,
        fixed_yaw_deg: float = 0.0,
        fixed_x_m: float = 0.0,
        fixed_friction_scale: float = 1.0,
    ):
        super().__init__()
        self.library = __import__("json").loads(Path(library_path).read_text())
        self.step_heights_mm = list(step_heights_mm)
        self.fixed_step_mm = fixed_step_mm
        self.fixed_yaw_deg = float(fixed_yaw_deg)
        self.fixed_x_m = float(fixed_x_m)
        self.fixed_friction_scale = float(fixed_friction_scale)
        self.randomize = bool(randomize)
        self.residual_scale = float(residual_scale)

        # Pre-compile unique stair height models once per worker for fast resets!
        unique_h = sorted(set(self.step_heights_mm + ([fixed_step_mm] if fixed_step_mm is not None else [])))
        self._scenes: Dict[float, Any] = {}
        self._models: Dict[float, mujoco.MjModel] = {}
        self._orig_frictions: Dict[float, np.ndarray] = {}
        for h in unique_h:
            sc = _make_stairs_scene(h, 3)
            m, _, _ = load_scene(sc)
            self._scenes[h] = sc
            self._models[h] = m
            self._orig_frictions[h] = m.geom_friction.copy()

        self.cur_h = unique_h[-1]
        self.scene = self._scenes[self.cur_h]
        self.model = self._models[self.cur_h]
        self.data = mujoco.MjData(self.model)
        self.frame_skip = 10
        self.dt = self.model.opt.timestep * self.frame_skip
        self.max_steps = round(episode_seconds / self.dt)

        self.action_space = spaces.Box(-1.0, 1.0, shape=(4,), dtype=np.float32)
        self.observation_space = spaces.Box(-np.inf, np.inf, shape=(44,), dtype=np.float32)

        self._bind_model_ids()
        self.controller = Phase1SkillController(
            self.model, library=self.library, control_hz=100, residual_scale=self.residual_scale
        )
        self.steps = 0
        self._done = True
        self._prev_action = np.zeros(4, dtype=float)
        self._prev_fwd = 0.0
        self._max_fwd = 0.0

    def _bind_model_ids(self) -> None:
        self.body_id = self.model.body("body").id
        self.body_geom = self.model.geom("body_contact").id
        self.qids = np.array([self.model.jnt_qposadr[self.model.joint(s + "_thigh").id] for s in SIDES])
        self.vids = np.array([self.model.jnt_dofadr[self.model.joint(s + "_thigh").id] for s in SIDES])
        self.foot_sets = [
            {i for i in range(self.model.ngeom) if (self.model.geom(i).name or "").startswith(s + "_wheel") and "_contact_" in (self.model.geom(i).name or "")}
            for s in SIDES
        ]

    def _terrain_lookahead(self) -> np.ndarray:
        """Sample 10 relative terrain heights ahead of robot (2 lateral tracks x 5 forward offsets)."""
        x0, y0, z_cur = float(self.data.qpos[0]), float(self.data.qpos[1]), self.scene.surface_height(float(self.data.qpos[0]), float(self.data.qpos[1]))
        yaw = body_yaw(self.data, self.body_id)
        fwd = np.array([math.sin(yaw), -math.cos(yaw)])
        left = np.array([math.cos(yaw), math.sin(yaw)])
        vals = []
        for lat in (-0.032, 0.032):
            for df in (0.02, 0.05, 0.08, 0.12, 0.16):
                px = x0 + df * fwd[0] + lat * left[0]
                py = y0 + df * fwd[1] + lat * left[1]
                vals.append((self.scene.surface_height(px, py) - z_cur) / 0.01)
        return np.array(vals, dtype=np.float32)

    def _foot_contacts(self) -> np.ndarray:
        # Check whether each foot has any non-body ground/step contact
        c_geoms = set()
        for c in self.data.contact:
            c_geoms.add(c.geom1)
            c_geoms.add(c.geom2)
        return np.array([1.0 if (fs & c_geoms) else 0.0 for fs in self.foot_sets], dtype=np.float32)

    def build_obs(self) -> np.ndarray:
        rot = self.data.xmat[self.body_id].reshape(3, 3)
        proj_grav = rot.T @ np.array([0.0, 0.0, -1.0])
        v_loc, w_loc = body_local_velocity(self.model, self.data, self.body_id)
        yaw = body_yaw(self.data, self.body_id)
        z_surf = self.scene.surface_height(float(self.data.qpos[0]), float(self.data.qpos[1]))
        rel_z = (float(self.data.qpos[2]) - z_surf - 0.044) / 0.02
        obs = np.concatenate((
            proj_grav,                                 # 3
            v_loc / 0.10,                              # 3
            w_loc / 5.0,                               # 3
            self.data.qpos[self.qids],                 # 4
            self.data.qvel[self.vids] / 10.0,          # 4
            self._prev_action,                         # 4
            self.controller._base_target,              # 4
            np.array([
                math.sin(self.controller._phase_angle),
                math.cos(self.controller._phase_angle),
                math.sin(yaw),
                math.cos(yaw),
                float(self.data.qpos[0]) / 0.10,
                rel_z,
            ]),                                        # 6
            self._foot_contacts(),                     # 4
            self._terrain_lookahead(),                 # 10 (total = 45? Wait: 3+3+3+4+4+4+4+6+4+10 = 45 -> keep 9 lookahead? Or 45D!)
        )).astype(np.float32)
        return obs[:44]

    def reset(self, *, seed: Optional[int] = None, options: Optional[Dict[str, Any]] = None):
        super().reset(seed=seed)
        if self.fixed_step_mm is not None:
            self.cur_h = float(self.fixed_step_mm)
        elif options and "step_mm" in options:
            self.cur_h = float(options["step_mm"])
        else:
            self.cur_h = float(self.np_random.choice(self.step_heights_mm))

        self.scene = self._scenes[self.cur_h]
        self.model = self._models[self.cur_h]
        self.model.geom_friction[:] = self._orig_frictions[self.cur_h]
        self.data = mujoco.MjData(self.model)
        self._bind_model_ids()

        if self.randomize:
            yaw_deg = float(self.np_random.uniform(-3.8, 3.8))
            x_off = float(self.np_random.uniform(-0.006, 0.006))
            fscale = float(self.np_random.uniform(0.85, 1.15))
        else:
            yaw_deg = self.fixed_yaw_deg
            x_off = self.fixed_x_m
            fscale = self.fixed_friction_scale

        self.model.geom_friction[:, 0] *= fscale
        self.data.qpos[0] += x_off
        if abs(yaw_deg) > 1e-6:
            a = math.radians(yaw_deg) / 2.0
            self.data.qpos[3:7] = [math.cos(a), 0.0, 0.0, math.sin(a)]
        mujoco.mj_forward(self.model, self.data)

        self.controller = Phase1SkillController(
            self.model, library=self.library, control_hz=100, residual_scale=self.residual_scale
        )
        self.controller.set_command("kup", self.data)
        for _ in range(1200):
            self.controller(self.data)
            mujoco.mj_step(self.model, self.data)
        mujoco.mj_forward(self.model, self.data)

        self.controller.set_command("kqStep", self.data)
        self.controller._heading_ref = 0.0
        self.steps = 0
        self._done = False
        self._prev_action.fill(0.0)
        self._prev_fwd = float(-self.data.qpos[1])
        self._max_fwd = self._prev_fwd
        return self.build_obs(), {"step_mm": self.cur_h}

    def step(self, action):
        if self._done:
            raise RuntimeError("Call reset() before stepping")
        action = np.clip(np.asarray(action, dtype=float), -1.0, 1.0)
        self.controller.step_control(self.data, residual_action=action)

        body_hit = False
        max_dq = 0.0
        max_tau = 0.0
        for _ in range(self.frame_skip):
            before = float(self.data.time)
            mujoco.mj_step(self.model, self.data)
            if self.data.time <= before or not np.isfinite(self.data.qpos).all() or self.data.warning.number.sum() > 0:
                self._done = True
                return np.zeros(44, dtype=np.float32), -5.0, True, False, {"failure": "nonfinite"}
            max_dq = max(max_dq, float(np.max(np.abs(self.data.qvel[self.vids]))))
            max_tau = max(max_tau, float(np.max(np.abs(self.data.actuator_force))))
            if any(self.body_geom in (c.geom1, c.geom2) for c in self.data.contact):
                body_hit = True
        mujoco.mj_forward(self.model, self.data)
        self.steps += 1

        upright = float(self.data.xmat[self.body_id, 8])
        yaw = body_yaw(self.data, self.body_id)
        fwd = float(-self.data.qpos[1])
        lat = float(self.data.qpos[0])
        surf_z = self.scene.surface_height(lat, float(self.data.qpos[1]))
        rel_z = float(self.data.qpos[2]) - surf_z

        fallen = body_hit or upright < 0.72 or rel_z < 0.022 or abs(math.degrees(yaw)) > 35.0 or abs(lat) > 0.25

        # Progress along stairs + strong heading centering + strict joint-speed barrier!
        dfwd = fwd - self._prev_fwd
        self._prev_fwd = fwd
        new_best = max(0.0, fwd - self._max_fwd)
        self._max_fwd = max(self._max_fwd, fwd)

        # Cap forward speed reward around 0.075 m/s so PPO climbs steadily without spiking dq > 10!
        v_fwd = dfwd / self.dt
        r_prog = 18.0 * min(v_fwd, 0.078) + 25.0 * min(new_best, 0.0008)
        r_climb = 2.5 * (surf_z / max(0.006, 3.0 * self.cur_h / 1000.0))
        r_heading = -4.0 * (yaw ** 2) - 1.5 * ((lat / 0.12) ** 2)
        r_upright = 0.45 * upright
        r_speed = -6.0 * max(0.0, max_dq - 8.0) ** 2 - (30.0 if max_dq > 9.3 else 0.0)
        r_smooth = -0.08 * float(np.mean((action - self._prev_action) ** 2))
        r_res = -0.03 * float(np.mean(action ** 2))
        r_effort = -0.02 * float(np.mean((self.data.actuator_force / 0.245) ** 2))

        reward = self.dt * (r_prog + r_climb + r_heading + r_upright + r_speed + r_smooth + r_res + r_effort) - (5.0 if fallen else 0.0)
        self._prev_action = action.copy()
        terminated = bool(fallen)
        truncated = bool(self.steps >= self.max_steps and not terminated)
        self._done = terminated or truncated
        info = {
            "forward_m": fwd,
            "lateral_m": lat,
            "climbed_surf_mm": surf_z * 1000.0,
            "yaw_deg": math.degrees(yaw),
            "upright": upright,
            "max_dq": max_dq,
            "max_tau": max_tau,
            "body_hit": body_hit,
            "step_mm": self.cur_h,
        }
        return self.build_obs(), float(reward), terminated, truncated, info
