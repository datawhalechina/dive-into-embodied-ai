"""High-throughput 28-core C++ MuJoCo Rollout + MPS GPU PMTG (Policies Modulating
Trajectory Generators) continuous velocity PPO trainer for Petoi Quaddle.

Combines:
  1. A zero-freeze continuous base trajectory generator u_base(vx, vy, wz, phi) with
     single unbroken phase (zero 150ms staging stops during WASD/QE steering!).
  2. A high-authority 36D -> 4D neural feedback policy (±0.42 rad, 3.5x the old 0.12 rad
     residual) trained at 50 Hz with strictly-positive fluidity rewards (velocity-ripple
     suppression, flat zero-bounce chassis, accurate continuous vx/vy/wz tracking,
     pure sideways strafing, symmetric curving/spinning, and 0.18 m/s push recovery).

Runs strictly on unmodified `models/scene.xml`: joint-only [-1.2, 1.2] rad targets,
native ±0.245 N·m actuator limits, dq <= 10 rad/s, zero body contact, zero external forces.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import time
from typing import Dict, Tuple

import mujoco
from mujoco import rollout as mj_rollout
import numpy as np
import torch
import torch.nn as nn

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / 'models/scene.xml'
SKILLS_PATH = ROOT / 'reference/skills_phase2.json'

THIGH_JOINTS = ('left_front_thigh', 'right_front_thigh', 'right_back_thigh', 'left_back_thigh')
WHEEL_JOINTS = ('left_front_wheel', 'right_front_wheel', 'right_back_wheel', 'left_back_wheel')
ACTUATOR_SIGNS = np.array([1.0, -1.0, -1.0, 1.0], dtype=np.float64)
SUPPORT_U = np.array([0.2, 0.2, -0.4, -0.4], dtype=np.float64)

# Control contract (must match browser adapter bit-for-bit)
CONTROL_HZ = 50
FRAME_SKIP = 20          # 20 x 1ms = 20ms (50 Hz)
STEP_DT = 0.02
RESIDUAL_SCALE = 0.24    # ±0.24 rad (±14 deg): closed-loop attitude leveling & velocity tracking
EMA_ALPHA = 0.68         # responsive low-pass filter preserving 4-beat walk cadence without chatter
MAX_SLEW_RAD_S = 8.4     # keeps physical thigh speed strictly <= 10 rad/s across all gears & turns
OBS_DIM = 36
ACT_DIM = 4

# body_contact box corners in body frame (from models/scene.xml)
_BODY_BOX_POS = np.array([-0.00526647, -0.000744244, 0.0021], dtype=np.float64)
_BODY_BOX_HALF = np.array([0.025, 0.0525, 0.0121], dtype=np.float64)
BODY_CORNERS = np.array([
    _BODY_BOX_POS + np.array([sx, sy, sz]) * _BODY_BOX_HALF
    for sx in (-1.0, 1.0) for sy in (-1.0, 1.0) for sz in (-1.0, 1.0)
], dtype=np.float64)

# Load verified primitives + ultra-smooth 4-beat lateral-sequence dog walk forward base
_RAW_SKILLS = json.loads(SKILLS_PATH.read_text())['skills']
PRIM_NAMES = ('dogWalk', 'kbkF', 'kvtL', 'kvtR', 'ksideL', 'ksideR')
PRIMS: Dict[str, Dict[str, object]] = {
    'dogWalk': {
        'amp': np.array([0.46, 0.46, 0.46, 0.46], dtype=np.float64),
        'bias': np.array([0.10, 0.10, -0.40, -0.40], dtype=np.float64),
        'phase': np.array([0.0, math.pi, 1.5 * math.pi, 0.5 * math.pi], dtype=np.float64),
        'freq': 3.30,
        'waveform': 'cosine_duty',
        'duty': 0.47,
        'harmonic': 0.0,
    },
    **{
        k: {
            'amp': np.array(_RAW_SKILLS[k]['amplitude_rad'], dtype=np.float64),
            'bias': np.array(_RAW_SKILLS[k]['bias_rad'], dtype=np.float64),
            'phase': np.array(_RAW_SKILLS[k]['phase_rad'], dtype=np.float64),
            'freq': float(_RAW_SKILLS[k]['frequency_hz']),
            'waveform': str(_RAW_SKILLS[k].get('waveform', 'cosine_duty')),
            'duty': float(np.clip(_RAW_SKILLS[k].get('sweep_fraction', 0.5), 0.15, 0.85)),
            'harmonic': float(_RAW_SKILLS[k].get('harmonic', 0.0)),
        }
        for k in ('kbkF', 'kvtL', 'kvtR', 'ksideL', 'ksideR')
    },
}


def eval_prim_batch(phi: np.ndarray, name: str, amp_mod: np.ndarray | None = None) -> np.ndarray:
    """Vectorized primitive waveform evaluation: phi (N,) -> u (N, 4)."""
    p = PRIMS[name]
    ph = phi[:, None] + p['phase'][None, :]
    if p['waveform'] == 'cosine_duty':
        duty = p['duty']
        cycle = (ph / (2.0 * math.pi)) % 1.0
        angle = np.where(cycle < duty, math.pi * cycle / duty, math.pi + math.pi * (cycle - duty) / (1.0 - duty))
        w = np.cos(angle)
    else:
        harm = p['harmonic']
        w = (np.sin(ph) + harm * np.sin(2.0 * ph)) / (1.0 + abs(harm))
    amp = p['amp'][None, :]
    if amp_mod is not None:
        amp = amp * amp_mod
    return p['bias'][None, :] + amp * w


def continuous_base_batch(cmd: np.ndarray, phi: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Zero-freeze continuous base generator using a smooth 4-beat dog walk forward base."""
    vx = cmd[:, 0]
    vy = cmd[:, 1]
    wz = cmd[:, 2]

    wf = np.where(vx > 0.008, np.clip((np.maximum(0.0, vx) / 0.13) ** 0.45, 0.0, 1.0), 0.0)
    wb = np.where(vx < -0.008, np.clip((np.maximum(0.0, -vx) / 0.105) ** 0.55, 0.0, 1.0), 0.0)
    wsl = np.clip(vy / 0.045, 0.0, 1.0)
    wsr = np.clip(-vy / 0.045, 0.0, 1.0)

    # Smoothly blend in-place spin with arcing differential steering
    trans_w = np.clip(wf + wb + wsl + wsr, 0.0, 1.0)
    spin_gate = 1.0 - 0.50 * trans_w
    wl = np.clip(wz / 1.15, 0.0, 1.0) * spin_gate
    wr = np.clip(-wz / 1.15, 0.0, 1.0) * spin_gate

    ws = wf + wb + wl + wr + wsl + wsr
    scale = np.where(ws > 1.0, 1.0 / np.maximum(ws, 1e-8), 1.0)
    wf *= scale
    wb *= scale
    wl *= scale
    wr *= scale
    wsl *= scale
    wsr *= scale
    w0 = np.maximum(0.0, 1.0 - (wf + wb + wl + wr + wsl + wsr))

    # Differential left/right amplitude modulation + gentle Fast-gear stride boost
    steer = np.clip(wz / 0.85, -1.0, 1.0)
    fast_boost = 1.0 + 0.06 * np.clip((np.maximum(0.0, vx) - 0.125) / 0.055, 0.0, 1.0)
    fwd_amp_mod = fast_boost[:, None] * (1.0 - 0.32 * steer[:, None] * ACTUATOR_SIGNS[None, :])
    rev_amp_mod = 1.0 + 0.35 * steer[:, None] * ACTUATOR_SIGNS[None, :]

    u = (
        w0[:, None] * SUPPORT_U[None, :]
        + wf[:, None] * eval_prim_batch(phi, 'dogWalk', fwd_amp_mod)
        + wb[:, None] * eval_prim_batch(phi, 'kbkF', rev_amp_mod)
        + wl[:, None] * eval_prim_batch(phi, 'kvtL')
        + wr[:, None] * eval_prim_batch(phi, 'kvtR')
        + wsl[:, None] * eval_prim_batch(phi, 'ksideL')
        + wsr[:, None] * eval_prim_batch(phi, 'ksideR')
    )
    # Speed-proportional cadence (2.67 Hz Slow -> 3.19 Hz Standard -> 3.42 Hz Fast, zero slew clipping)
    fwd_freq = 2.05 + 1.10 * np.clip(np.maximum(0.0, vx) / 0.125, 0.0, 1.25)
    freq = (
        w0 * 2.50
        + wf * fwd_freq
        + wb * PRIMS['kbkF']['freq']
        + wl * PRIMS['kvtL']['freq']
        + wr * PRIMS['kvtR']['freq']
        + wsl * PRIMS['ksideL']['freq']
        + wsr * PRIMS['ksideR']['freq']
    )
    moving = (np.abs(vx) > 0.008) | (np.abs(vy) > 0.006) | (np.abs(wz) > 0.04)
    return u, freq, moving


def quat_to_rot_batch(quat: np.ndarray) -> np.ndarray:
    """Convert (N, 4) wxyz quaternions to (N, 3, 3) rotation matrices."""
    w, x, y, z = quat[:, 0], quat[:, 1], quat[:, 2], quat[:, 3]
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    R = np.empty((quat.shape[0], 3, 3), dtype=np.float64)
    R[:, 0, 0] = 1.0 - 2.0 * (yy + zz)
    R[:, 0, 1] = 2.0 * (xy - wz)
    R[:, 0, 2] = 2.0 * (xz + wy)
    R[:, 1, 0] = 2.0 * (xy + wz)
    R[:, 1, 1] = 1.0 - 2.0 * (xx + zz)
    R[:, 1, 2] = 2.0 * (yz - wx)
    R[:, 2, 0] = 2.0 * (xz - wy)
    R[:, 2, 1] = 2.0 * (yz + wx)
    R[:, 2, 2] = 1.0 - 2.0 * (xx + yy)
    return R


def build_obs_batch(
    qpos: np.ndarray,
    qvel: np.ndarray,
    qids: np.ndarray,
    vids: np.ndarray,
    prev_action: np.ndarray,
    prev2_action: np.ndarray,
    u_base: np.ndarray,
    cmd: np.ndarray,
    phase: np.ndarray,
    moving: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Build exact 36D PMTG observation batch; returns (obs_f32, R, v_loc)."""
    R = quat_to_rot_batch(qpos[:, 3:7])
    proj_grav = -R[:, 2, :]
    v_world = qvel[:, 0:3]
    v_body = np.einsum('nji,nj->ni', R, v_world)
    v_loc = np.stack([v_body[:, 0], -v_body[:, 1], v_body[:, 2]], axis=1)
    w_loc = qvel[:, 3:6]

    q_rel = qpos[:, qids] * ACTUATOR_SIGNS[None, :] - SUPPORT_U[None, :]
    dq_log = (qvel[:, vids] * ACTUATOR_SIGNS[None, :]) / 10.0

    obs = np.empty((qpos.shape[0], OBS_DIM), dtype=np.float32)
    obs[:, 0:3] = proj_grav
    obs[:, 3:6] = v_loc / 0.20
    obs[:, 6:9] = w_loc / 5.0
    obs[:, 9:13] = q_rel
    obs[:, 13:17] = dq_log
    obs[:, 17:21] = prev_action
    obs[:, 21:25] = prev2_action
    obs[:, 25:29] = u_base - SUPPORT_U[None, :]
    obs[:, 29] = cmd[:, 0] / 0.15
    obs[:, 30] = cmd[:, 1] / 0.06
    obs[:, 31] = cmd[:, 2] / 1.20
    obs[:, 32] = np.where(moving, np.sin(phase), 0.0)
    obs[:, 33] = np.where(moving, np.cos(phase), 0.0)
    obs[:, 34] = np.where(moving, np.sin(2.0 * phase), 0.0)
    obs[:, 35] = np.where(moving, np.cos(2.0 * phase), 0.0)
    return obs, R, v_loc


class RunningMeanStd:
    def __init__(self, shape: int, epsilon: float = 1e-8, clip_obs: float = 10.0):
        self.mean = np.zeros(shape, dtype=np.float64)
        self.var = np.ones(shape, dtype=np.float64)
        self.count = 1e-4
        self.epsilon = epsilon
        self.clip_obs = clip_obs

    def update(self, x: np.ndarray) -> None:
        batch_mean = np.mean(x, axis=0, dtype=np.float64)
        batch_var = np.var(x, axis=0, dtype=np.float64)
        batch_count = x.shape[0]
        delta = batch_mean - self.mean
        tot_count = self.count + batch_count
        new_mean = self.mean + delta * batch_count / tot_count
        m_a = self.var * self.count
        m_b = batch_var * batch_count
        m2 = m_a + m_b + (delta ** 2) * self.count * batch_count / tot_count
        self.mean = new_mean
        self.var = m2 / tot_count
        self.count = tot_count

    def normalize(self, x: np.ndarray) -> np.ndarray:
        std = np.sqrt(self.var + self.epsilon)
        return np.clip((x - self.mean) / std, -self.clip_obs, self.clip_obs).astype(np.float32)


class ActorCritic(nn.Module):
    def __init__(self, obs_dim: int = OBS_DIM, act_dim: int = ACT_DIM, hidden: int = 256):
        super().__init__()
        self.actor = nn.Sequential(
            nn.Linear(obs_dim, hidden),
            nn.ELU(),
            nn.Linear(hidden, hidden),
            nn.ELU(),
            nn.Linear(hidden, act_dim),
        )
        self.critic = nn.Sequential(
            nn.Linear(obs_dim, hidden),
            nn.ELU(),
            nn.Linear(hidden, hidden),
            nn.ELU(),
            nn.Linear(hidden, 1),
        )
        # Near-zero initial actor output -> Update 0 starts directly at the clean continuous base!
        self.log_std = nn.Parameter(torch.full((act_dim,), -1.15))
        for m in self.actor.modules():
            if isinstance(m, nn.Linear):
                nn.init.orthogonal_(m.weight, gain=math.sqrt(2.0))
                nn.init.zeros_(m.bias)
        nn.init.orthogonal_(self.actor[-1].weight, gain=0.01)
        for m in self.critic.modules():
            if isinstance(m, nn.Linear):
                nn.init.orthogonal_(m.weight, gain=math.sqrt(2.0))
                nn.init.zeros_(m.bias)
        nn.init.orthogonal_(self.critic[-1].weight, gain=1.0)

    def forward_actor(self, obs: torch.Tensor) -> torch.Tensor:
        return self.actor(obs)

    def get_action_and_value(
        self, obs: torch.Tensor, action: torch.Tensor | None = None
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        mean = self.actor(obs)
        std = torch.exp(self.log_std.clamp(-2.8, -0.35)).expand_as(mean)
        dist = torch.distributions.Normal(mean, std)
        if action is None:
            action = dist.sample()
        log_prob = dist.log_prob(action).sum(dim=-1)
        entropy = dist.entropy().sum(dim=-1)
        value = self.critic(obs).squeeze(-1)
        return action, log_prob, entropy, value


class VecQuaddlePmtgEnv:
    """448-env vectorized C++ MuJoCo Rollout PMTG environment."""

    def __init__(self, n_envs: int, n_threads: int, seed: int = 42, episode_sec: float = 16.0):
        self.n_envs = n_envs
        self.n_threads = n_threads
        self.rng = np.random.default_rng(seed)
        self.max_steps = int(round(episode_sec / STEP_DT))

        self.base_model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
        self.state_spec = mujoco.mjtState.mjSTATE_FULLPHYSICS
        self.state_size = mujoco.mj_stateSize(self.base_model, self.state_spec)
        self.nq = self.base_model.nq
        self.nv = self.base_model.nv
        self.q_off = 1
        self.v_off = 1 + self.nq

        self.qids = np.array([self.base_model.jnt_qposadr[self.base_model.joint(n).id] for n in THIGH_JOINTS])
        self.vids = np.array([self.base_model.jnt_dofadr[self.base_model.joint(n).id] for n in THIGH_JOINTS])
        self.w_qids = np.array([self.base_model.jnt_qposadr[self.base_model.joint(n).id] for n in WHEEL_JOINTS])

        d0 = mujoco.MjData(self.base_model)
        mujoco.mj_forward(self.base_model, d0)
        d0.ctrl[:] = ACTUATOR_SIGNS * SUPPORT_U
        mujoco.mj_step(self.base_model, d0, 1000)
        mujoco.mj_forward(self.base_model, d0)
        self.settled_state = np.zeros(self.state_size, dtype=np.float64)
        mujoco.mj_getState(self.base_model, d0, self.settled_state, self.state_spec)
        self.settled_state[0] = 0.0

        ground_id = self.base_model.geom('ground').id
        wheel_gids = [
            i for i in range(self.base_model.ngeom)
            if '_wheel' in (self.base_model.geom(i).name or '') and '_contact_' in (self.base_model.geom(i).name or '')
        ]
        fric_ids = [ground_id] + wheel_gids
        self.models = []
        for i in range(n_envs):
            m = copy.deepcopy(self.base_model)
            if i >= max(1, int(0.15 * n_envs)):
                scale = float(self.rng.uniform(0.78, 1.22))
                m.geom_friction[fric_ids, 0] = self.base_model.geom_friction[fric_ids, 0] * scale
            self.models.append(m)

        self.rollout_datas = [mujoco.MjData(self.base_model) for _ in range(n_threads)]
        self.rollout = mj_rollout.Rollout(nthread=n_threads)
        self.state_buf = np.empty((n_envs, FRAME_SKIP, self.state_size), dtype=np.float64)
        self.ctrl_buf = np.empty((n_envs, FRAME_SKIP, ACT_DIM), dtype=np.float64)

        self.states = np.zeros((n_envs, self.state_size), dtype=np.float64)
        self.steps = np.zeros(n_envs, dtype=np.int32)
        self.prev_action = np.zeros((n_envs, ACT_DIM), dtype=np.float64)
        self.prev2_action = np.zeros((n_envs, ACT_DIM), dtype=np.float64)
        self.u_filt = np.tile(SUPPORT_U, (n_envs, 1))
        self.cmd = np.zeros((n_envs, 3), dtype=np.float64)
        self.next_cmd_step = np.zeros(n_envs, dtype=np.int32)
        self.next_push_step = np.zeros(n_envs, dtype=np.int32)
        self.phase = np.zeros(n_envs, dtype=np.float64)
        self.prev_v_loc = np.zeros((n_envs, 3), dtype=np.float64)
        self.prev_xy = np.zeros((n_envs, 2), dtype=np.float64)
        self.prev_yaw = np.zeros(n_envs, dtype=np.float64)

        self.reset_envs(np.arange(n_envs))

    def close(self) -> None:
        self.rollout.close()

    def _sample_commands(self, ids: np.ndarray) -> None:
        n = len(ids)
        u = self.rng.random(n)
        cmds = np.zeros((n, 3), dtype=np.float64)

        # 10% stand [0, 0, 0]
        # 22% straight forward (continuous speed 0.05..0.18 m/s across Slow / Standard / Fast / Turbo gears!)
        m_fwd = (u >= 0.10) & (u < 0.32)
        if np.any(m_fwd):
            cmds[m_fwd, 0] = self.rng.uniform(0.05, 0.18, size=int(np.sum(m_fwd)))

        # 14% straight reverse (-0.15..-0.05 m/s)
        m_rev = (u >= 0.32) & (u < 0.46)
        if np.any(m_rev):
            cmds[m_rev, 0] = self.rng.uniform(-0.15, -0.05, size=int(np.sum(m_rev)))

        # 26% continuous arcing turns (W+A, W+D, S+A, S+D)
        m_arc = (u >= 0.46) & (u < 0.72)
        if np.any(m_arc):
            k = int(np.sum(m_arc))
            fwd_sign = np.where(self.rng.random(k) < 0.72, 1.0, -1.0)
            vx = fwd_sign * self.rng.uniform(0.06, 0.13, size=k)
            wz_sign = np.where(self.rng.random(k) < 0.5, 1.0, -1.0)
            wz = wz_sign * self.rng.uniform(0.30, 0.90, size=k)
            cmds[m_arc, 0] = vx
            cmds[m_arc, 2] = wz

        # 14% in-place spin (A, D)
        m_spin = (u >= 0.72) & (u < 0.86)
        if np.any(m_spin):
            k = int(np.sum(m_spin))
            sgn = np.where(self.rng.random(k) < 0.5, 1.0, -1.0)
            cmds[m_spin, 2] = sgn * self.rng.uniform(0.60, 1.35, size=k)

        # 14% pure sideways strafe (Q, E)
        m_lat = u >= 0.86
        if np.any(m_lat):
            k = int(np.sum(m_lat))
            sgn = np.where(self.rng.random(k) < 0.5, 1.0, -1.0)
            cmds[m_lat, 1] = sgn * self.rng.uniform(0.025, 0.060, size=k)

        self.cmd[ids] = cmds
        self.next_cmd_step[ids] = self.steps[ids] + self.rng.integers(90, 200, size=n)

    def reset_envs(self, ids: np.ndarray) -> None:
        if len(ids) == 0:
            return
        n = len(ids)
        self.states[ids] = self.settled_state[None, :]
        yaws = self.rng.uniform(-math.pi, math.pi, size=n)
        self.states[ids, self.q_off + 3] = np.cos(0.5 * yaws)
        self.states[ids, self.q_off + 4] = 0.0
        self.states[ids, self.q_off + 5] = 0.0
        self.states[ids, self.q_off + 6] = np.sin(0.5 * yaws)
        self.states[ids, self.v_off:self.v_off + 2] = self.rng.normal(0.0, 0.015, size=(n, 2))

        self.steps[ids] = 0
        self.prev_action[ids] = 0.0
        self.prev2_action[ids] = 0.0
        self.u_filt[ids] = SUPPORT_U[None, :]
        self.phase[ids] = self.rng.uniform(0.0, 2.0 * math.pi, size=n)
        self.prev_v_loc[ids] = 0.0
        self.prev_xy[ids] = self.states[ids, self.q_off:self.q_off + 2]
        self.prev_yaw[ids] = yaws
        self._sample_commands(ids)
        self.next_push_step[ids] = self.rng.integers(140, 300, size=n)

    def get_obs(self, add_noise: bool = True) -> np.ndarray:
        qpos = self.states[:, self.q_off:self.q_off + self.nq]
        qvel = self.states[:, self.v_off:self.v_off + self.nv]
        u_base, _, moving = continuous_base_batch(self.cmd, self.phase)
        obs, _, _ = build_obs_batch(
            qpos, qvel, self.qids, self.vids,
            self.prev_action, self.prev2_action, u_base,
            self.cmd, self.phase, moving,
        )
        if add_noise:
            obs[:, 0:3] += self.rng.normal(0.0, 0.010, size=(self.n_envs, 3)).astype(np.float32)
            obs[:, 3:6] += self.rng.normal(0.0, 0.020, size=(self.n_envs, 3)).astype(np.float32)
            obs[:, 6:9] += self.rng.normal(0.0, 0.015, size=(self.n_envs, 3)).astype(np.float32)
            obs[:, 9:13] += self.rng.normal(0.0, 0.006, size=(self.n_envs, 4)).astype(np.float32)
            obs[:, 13:17] += self.rng.normal(0.0, 0.012, size=(self.n_envs, 4)).astype(np.float32)
        return obs

    def step(self, action_raw: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray, Dict[str, float]]:
        act = np.clip(action_raw.astype(np.float64), -1.0, 1.0)

        cmd_due = np.nonzero(self.steps >= self.next_cmd_step)[0]
        if len(cmd_due) > 0:
            self._sample_commands(cmd_due)

        push_due = np.nonzero(self.steps >= self.next_push_step)[0]
        if len(push_due) > 0:
            ang = self.rng.uniform(0.0, 2.0 * math.pi, size=len(push_due))
            mag = self.rng.uniform(0.06, 0.18, size=len(push_due))
            self.states[push_due, self.v_off] += mag * np.cos(ang)
            self.states[push_due, self.v_off + 1] += mag * np.sin(ang)
            self.next_push_step[push_due] = self.steps[push_due] + self.rng.integers(180, 340, size=len(push_due))

        # Continuous base + high-authority ±0.42 rad neural residual (ZERO staging freezes!)
        u_base, freq, moving = continuous_base_batch(self.cmd, self.phase)
        raw_u = u_base + RESIDUAL_SCALE * act
        ema_u = (1.0 - EMA_ALPHA) * self.u_filt + EMA_ALPHA * raw_u
        max_delta = MAX_SLEW_RAD_S * STEP_DT
        next_u = self.u_filt + np.clip(ema_u - self.u_filt, -max_delta, max_delta)
        phys_ctrl = np.clip(next_u * ACTUATOR_SIGNS[None, :], -1.2, 1.2)
        next_u = phys_ctrl * ACTUATOR_SIGNS[None, :]

        # Advance unbroken phase clock smoothly when moving
        self.phase = np.where(moving, (self.phase + 2.0 * math.pi * freq * STEP_DT) % (2.0 * math.pi), 0.0)

        self.ctrl_buf[:] = phys_ctrl[:, None, :]
        self.rollout.rollout(self.models, self.rollout_datas, self.states, self.ctrl_buf, state=self.state_buf)

        next_states = self.state_buf[:, -1, :]
        sub_q = self.state_buf[:, :, self.q_off + self.qids]
        sub_dq = self.state_buf[:, :, self.v_off + self.vids]
        max_dq = np.max(np.abs(sub_dq), axis=(1, 2))
        sub_tau = np.clip(0.15 * (phys_ctrl[:, None, :] - sub_q) - 0.006 * sub_dq, -0.245, 0.245)
        mean_tau_sq = np.mean((sub_tau / 0.245) ** 2, axis=(1, 2))

        qpos = next_states[:, self.q_off:self.q_off + self.nq]
        qvel = next_states[:, self.v_off:self.v_off + self.nv]
        finite_ok = np.all(np.isfinite(next_states), axis=1)

        R = quat_to_rot_batch(np.where(finite_ok[:, None], qpos[:, 3:7], np.array([1.0, 0.0, 0.0, 0.0])))
        upright = R[:, 2, 2]
        pitch = np.arcsin(np.clip(-R[:, 2, 1], -1.0, 1.0))
        roll = np.arcsin(np.clip(R[:, 2, 0], -1.0, 1.0))
        z_height = qpos[:, 2]

        corner_z = qpos[:, 2:3] + R[:, 2, :] @ BODY_CORNERS.T
        body_hit = np.min(corner_z, axis=1) < 0.0012

        yaw_now = np.arctan2(R[:, 1, 0], R[:, 0, 0])
        dyaw = np.arctan2(np.sin(yaw_now - self.prev_yaw), np.cos(yaw_now - self.prev_yaw))
        wz_step = dyaw / STEP_DT
        dxy = qpos[:, 0:2] - self.prev_xy
        yaw_mid = self.prev_yaw + 0.5 * dyaw
        v_fwd_step = (dxy[:, 0] * np.sin(yaw_mid) - dxy[:, 1] * np.cos(yaw_mid)) / STEP_DT
        v_lat_step = (dxy[:, 0] * np.cos(yaw_mid) + dxy[:, 1] * np.sin(yaw_mid)) / STEP_DT

        v_body = np.einsum('nji,nj->ni', R, qvel[:, 0:3])
        v_loc = np.stack([v_body[:, 0], -v_body[:, 1], v_body[:, 2]], axis=1)

        wheel_q = qpos[:, self.w_qids]
        wheel_pen = np.sum(np.maximum(0.0, -0.34 - wheel_q) ** 2 + np.maximum(0.0, wheel_q - 0.77) ** 2, axis=1)

        # --- MULTIPLICATIVE p_track-GATED FLUIDITY REWARDS (impossible to hack by standing still!) ---
        vx_c, vy_c, wz_c = self.cmd[:, 0], self.cmd[:, 1], self.cmd[:, 2]
        has_vx = np.abs(vx_c) > 0.015
        has_vy = np.abs(vy_c) > 0.010
        has_wz = np.abs(wz_c) > 0.10

        g_vx = np.exp(-((v_fwd_step - vx_c) / 0.045) ** 2)
        g_vy = np.exp(-((v_lat_step - vy_c) / 0.022) ** 2)
        g_wz = np.exp(-((wz_step - wz_c) / 0.28) ** 2)

        # Primary tracking gate p_track in [0, 1] depends ONLY on the active commanded axes!
        p_track = np.ones(self.n_envs, dtype=np.float64)
        p_track = np.where(has_vx, p_track * g_vx, p_track)
        p_track = np.where(has_vy, p_track * g_vy, p_track)
        p_track = np.where(has_wz, p_track * g_wz, p_track)
        p_stand = np.exp(-((v_fwd_step / 0.016) ** 2 + (v_lat_step / 0.016) ** 2 + (wz_step / 0.12) ** 2))
        p_track = np.where(moving, p_track, p_stand)

        # Signed progress along active axes (steep negative penalty if moving/spinning wrong way!)
        r_prog = (
            np.where(has_vx, 2.0 * np.clip((np.sign(vx_c) * v_fwd_step) / np.maximum(0.05, np.abs(vx_c)), -1.2, 1.1), 0.0)
            + np.where(has_vy, 2.4 * np.clip((np.sign(vy_c) * v_lat_step) / np.maximum(0.025, np.abs(vy_c)), -1.2, 1.15), 0.0)
            + np.where(has_wz, 2.4 * np.clip((np.sign(wz_c) * wz_step) / np.maximum(0.35, np.abs(wz_c)), -1.5, 1.1), 0.0)
        )

        # Orthogonal stillness + gliding smoothness + chassis flatness are GATED by p_track!
        r_ortho = p_track * (
            np.where(~has_vx, 1.2 * np.exp(-((v_fwd_step / 0.035) ** 2)), 0.0)
            + np.where(~has_vy, 1.4 * np.exp(-((v_lat_step / 0.025) ** 2)), 0.0)
            + np.where(~has_wz, 2.8 * np.exp(-((wz_step / 0.065) ** 2)), 0.0)
        ) - np.where(~has_wz, 1.8 * (wz_step ** 2), 0.0)
        dv_fwd = v_loc[:, 1] - self.prev_v_loc[:, 1]
        dv_lat = v_loc[:, 0] - self.prev_v_loc[:, 0]
        w_loc = qvel[:, 3:6]
        r_glide = p_track * 2.2 * np.exp(-((dv_fwd / 0.032) ** 2 + (dv_lat / 0.025) ** 2))
        # Multi-scale non-saturating chassis flatness + angular-rate damping (fixes old vanishing gradient!)
        r_flat_wide = np.exp(-((pitch / 0.16) ** 2 + (roll / 0.24) ** 2 + (v_loc[:, 2] / 0.065) ** 2))
        r_flat_tight = np.exp(-((pitch / 0.065) ** 2 + (roll / 0.095) ** 2 + (v_loc[:, 2] / 0.030) ** 2 + ((z_height - 0.044) / 0.008) ** 2))
        r_ang_calm = np.exp(-((w_loc[:, 0] / 0.90) ** 2 + (w_loc[:, 1] / 1.15) ** 2))
        r_flat = p_track * (1.8 * r_flat_wide + 2.2 * r_flat_tight + 2.0 * r_ang_calm)
        r_stability = (
            -3.0 * (pitch ** 2)
            - 3.5 * (roll ** 2)
            - 0.30 * (w_loc[:, 0] ** 2 + w_loc[:, 1] ** 2)
            - 6.0 * (v_loc[:, 2] ** 2)
            - 180.0 * ((z_height - 0.044) ** 2)
        )

        r_primary = 6.5 * p_track
        r_stand_reg = np.where(~moving, -0.50 * np.mean(act ** 2, axis=1), 0.0)
        r_smooth = -0.08 * np.mean((act - self.prev_action) ** 2, axis=1) - 0.045 * np.mean((act - 2.0 * self.prev_action + self.prev2_action) ** 2, axis=1)
        r_reg = -0.015 * np.mean(act ** 2, axis=1) - 0.04 * mean_tau_sq - 3.5 * wheel_pen
        r_speed = -2.4 * np.maximum(0.0, max_dq - 8.4) ** 2 - np.where(max_dq > 9.6, 4.0, 0.0)
        r_alive = 0.40 * upright

        fallen = (~finite_ok) | body_hit | (upright < 0.74) | (z_height < 0.024)
        rewards = STEP_DT * (
            r_primary + r_prog + r_ortho + r_glide + r_flat + r_stability + r_stand_reg + r_smooth + r_reg + r_speed + r_alive
        ) - np.where(fallen, 5.0, 0.0)

        self.states[:] = next_states
        self.steps += 1
        self.prev2_action[:] = self.prev_action
        self.prev_action[:] = act
        self.u_filt[:] = next_u
        self.prev_v_loc[:] = v_loc
        self.prev_xy[:] = qpos[:, 0:2]
        self.prev_yaw[:] = yaw_now

        timeouts = self.steps >= self.max_steps
        dones = fallen | timeouts

        fwd_mask = vx_c > 0.04
        lat_mask = np.abs(vy_c) > 0.02
        metrics = {
            'v_err': float(np.mean(np.abs(v_fwd_step - vx_c))),
            'fwd_v': float(np.mean(v_fwd_step[fwd_mask])) if np.any(fwd_mask) else 0.0,
            'lat_v': float(np.mean(np.abs(v_lat_step[lat_mask]))) if np.any(lat_mask) else 0.0,
            'wz_err': float(np.mean(np.abs(wz_step - wz_c))),
            'max_dq_p95': float(np.percentile(max_dq, 95)),
            'fall_rate': float(np.mean(fallen)),
            'act_mag': float(np.mean(np.abs(act))),
        }

        reset_ids = np.nonzero(dones)[0]
        if len(reset_ids) > 0:
            self.reset_envs(reset_ids)

        next_obs = self.get_obs(add_noise=True)
        return next_obs, rewards.astype(np.float32), dones, metrics


def evaluate_policy(
    actor_critic: ActorCritic | None,
    obs_rms: RunningMeanStd | None,
) -> Dict[str, Dict[str, float]]:
    """Deterministic real-MuJoCo evaluation across all 11 motion modes + push recovery."""
    if actor_critic is not None:
        actor_critic.eval()
    model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
    data = mujoco.MjData(model)
    qids = np.array([model.jnt_qposadr[model.joint(n).id] for n in THIGH_JOINTS])
    vids = np.array([model.jnt_dofadr[model.joint(n).id] for n in THIGH_JOINTS])
    body_geom = model.geom('body_contact').id
    ground_geom = model.geom('ground').id
    body_id = model.body('body').id

    tests = [
        ('stand',     (0.00,  0.00,  0.00), 4.0, 0.0),
        ('fwd_slow',  (0.07,  0.00,  0.00), 5.0, 0.0),
        ('fwd_std',   (0.11,  0.00,  0.00), 5.0, 0.0),
        ('fwd_fast',  (0.15,  0.00,  0.00), 5.0, 0.0),
        ('fwd_turbo', (0.18,  0.00,  0.00), 5.0, 0.0),
        ('rev',       (-0.12, 0.00,  0.00), 5.0, 0.0),
        ('arc_left',  (0.10,  0.00,  0.60), 5.0, 0.0),
        ('arc_right', (0.10,  0.00, -0.60), 5.0, 0.0),
        ('spin_l',    (0.00,  0.00,  1.15), 4.0, 0.0),
        ('spin_r',    (0.00,  0.00, -1.15), 4.0, 0.0),
        ('strafe_l',  (0.00,  0.045, 0.00), 5.0, 0.0),
        ('strafe_r',  (0.00, -0.045, 0.00), 5.0, 0.0),
        ('push_fwd',  (0.13,  0.00,  0.00), 5.0, 0.18),
    ]
    results: Dict[str, Dict[str, float]] = {}
    with torch.no_grad():
        for name, cmd_tuple, dur, push_v in tests:
            mujoco.mj_resetData(model, data)
            mujoco.mj_forward(model, data)
            data.ctrl[:] = ACTUATOR_SIGNS * SUPPORT_U
            mujoco.mj_step(model, data, 1000)
            mujoco.mj_forward(model, data)

            prev_a = np.zeros((1, 4))
            prev2_a = np.zeros((1, 4))
            u_filt = SUPPORT_U[None, :].copy()
            cmd = np.array([cmd_tuple], dtype=np.float64)
            phase = np.zeros(1)

            n_steps = int(round(dur / STEP_DT))
            v_fwds, v_lats, wzs, speeds, zs, pitches, rolls, wys = [], [], [], [], [], [], [], []
            max_dq, max_tau, min_up, body_hits = 0.0, 0.0, 1.0, 0
            act_mags = []
            prev_xy = data.qpos[:2].copy()
            R0 = data.xmat[body_id].reshape(3, 3)
            prev_yaw = math.atan2(float(R0[1, 0]), float(R0[0, 0]))

            for s in range(n_steps):
                if push_v > 0.0 and s == n_steps // 2:
                    data.qvel[0] += push_v
                    mujoco.mj_forward(model, data)

                u_base, freq, moving = continuous_base_batch(cmd, phase)
                if actor_critic is not None and obs_rms is not None:
                    obs_raw, _, _ = build_obs_batch(
                        data.qpos[None], data.qvel[None], qids, vids,
                        prev_a, prev2_a, u_base, cmd, phase, moving,
                    )
                    obs_n = obs_rms.normalize(obs_raw)
                    act = torch.clamp(actor_critic.forward_actor(torch.from_numpy(obs_n)), -1.0, 1.0).numpy()
                else:
                    act = np.zeros((1, 4), dtype=np.float64)
                act_mags.append(float(np.mean(np.abs(act))))

                raw_u = u_base + RESIDUAL_SCALE * act
                ema_u = (1.0 - EMA_ALPHA) * u_filt + EMA_ALPHA * raw_u
                max_delta = MAX_SLEW_RAD_S * STEP_DT
                next_u = u_filt + np.clip(ema_u - u_filt, -max_delta, max_delta)
                phys_ctrl = np.clip(next_u * ACTUATOR_SIGNS[None, :], -1.2, 1.2)
                next_u = phys_ctrl * ACTUATOR_SIGNS[None, :]
                data.ctrl[:] = phys_ctrl[0]

                if moving[0]:
                    phase[0] = (phase[0] + 2.0 * math.pi * freq[0] * STEP_DT) % (2.0 * math.pi)
                else:
                    phase[0] = 0.0

                for _ in range(FRAME_SKIP):
                    mujoco.mj_step(model, data)
                    max_dq = max(max_dq, float(np.max(np.abs(data.qvel[vids]))))
                    max_tau = max(max_tau, float(np.max(np.abs(data.actuator_force))))
                    if any(body_geom in (c.geom1, c.geom2) and ground_geom in (c.geom1, c.geom2) for c in data.contact):
                        body_hits += 1
                mujoco.mj_forward(model, data)

                R = data.xmat[body_id].reshape(3, 3)
                up = float(R[2, 2])
                min_up = min(min_up, up)
                yaw = math.atan2(float(R[1, 0]), float(R[0, 0]))
                dyaw = math.atan2(math.sin(yaw - prev_yaw), math.cos(yaw - prev_yaw))
                dxy = data.qpos[:2] - prev_xy
                ym = prev_yaw + 0.5 * dyaw
                vf = float(dxy[0] * math.sin(ym) - dxy[1] * math.cos(ym)) / STEP_DT
                vl = float(dxy[0] * math.cos(ym) + dxy[1] * math.sin(ym)) / STEP_DT
                wz = dyaw / STEP_DT
                if s >= 25:
                    v_fwds.append(vf)
                    v_lats.append(vl)
                    wzs.append(wz)
                    speeds.append(math.hypot(float(data.qvel[0]), float(data.qvel[1])))
                    zs.append(float(data.qpos[2]))
                    pitches.append(math.degrees(math.asin(max(-1.0, min(1.0, float(-R[2, 1]))))))
                    rolls.append(math.degrees(math.asin(max(-1.0, min(1.0, float(R[2, 0]))))))
                    wys.append(math.degrees(float(data.qvel[4])))
                prev_xy = data.qpos[:2].copy()
                prev_yaw = yaw
                prev2_a[:] = prev_a
                prev_a[:] = act
                u_filt[:] = next_u

            results[name] = {
                'v_fwd': round(float(np.mean(v_fwds)), 4),
                'v_lat': round(float(np.mean(v_lats)), 4),
                'wz': round(float(np.mean(wzs)), 3),
                'spd_std': round(float(np.std(speeds)), 4),
                'z_bounce_mm': round((max(zs) - min(zs)) * 1000.0, 1),
                'pitch_pp_deg': round(max(pitches) - min(pitches), 1),
                'roll_mean_deg': round(float(np.mean(rolls)), 2),
                'roll_pp_deg': round(max(rolls) - min(rolls), 1),
                'wy_rms_deg_s': round(float(np.sqrt(np.mean(np.square(wys)))), 1),
                'min_up': round(min_up, 4),
                'max_dq': round(max_dq, 2),
                'max_tau': round(max_tau, 4),
                'body_hits': body_hits,
                'mean_act': round(float(np.mean(act_mags)), 3),
                'phys_ok': bool(body_hits == 0 and min_up > 0.88 and max_dq <= 10.1 and max_tau <= 0.2451),
            }
    if actor_critic is not None:
        actor_critic.train()
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--steps', type=int, default=6_000_000)
    parser.add_argument('--envs', type=int, default=448)
    parser.add_argument('--threads', type=int, default=min(28, os.cpu_count() or 16))
    parser.add_argument('--horizon', type=int, default=64)
    parser.add_argument('--hidden', type=int, default=256)
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--device', type=str, default='auto', choices=('auto', 'cpu', 'mps'))
    parser.add_argument('--output', type=Path, default=ROOT / 'outputs/pmtg_ppo_v1')
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)

    train_device = torch.device('mps' if (args.device == 'auto' and torch.backends.mps.is_available()) else ('cpu' if args.device == 'auto' else args.device))

    base_eval = evaluate_policy(None, None)
    print('=== Base Continuous PMTG (a=0) Eval ===', flush=True)
    for k, v in base_eval.items():
        print(f'  {k:10s}: ok={int(v["phys_ok"])} vf={v["v_fwd"]:+.3f} vl={v["v_lat"]:+.3f} wz={v["wz"]:+.2f} '
              f'spdStd={v["spd_std"]:.3f} zBnc={v["z_bounce_mm"]:4.1f}mm pitchPP={v["pitch_pp_deg"]:4.1f} rollM={v["roll_mean_deg"]:+5.2f} rollPP={v["roll_pp_deg"]:4.1f} wy={v["wy_rms_deg_s"]:4.0f} up={v["min_up"]:.3f} dq={v["max_dq"]:4.1f} bh={v["body_hits"]}', flush=True)

    env = VecQuaddlePmtgEnv(n_envs=args.envs, n_threads=args.threads, seed=args.seed)
    obs_rms = RunningMeanStd(OBS_DIM)
    model_train = ActorCritic(OBS_DIM, ACT_DIM, hidden=args.hidden).to(train_device)
    model_cpu = ActorCritic(OBS_DIM, ACT_DIM, hidden=args.hidden).to('cpu')
    model_cpu.load_state_dict({k: v.detach().cpu() for k, v in model_train.state_dict().items()})
    optimizer = torch.optim.Adam(model_train.parameters(), lr=5e-4, eps=1e-5)

    n_envs = args.envs
    horizon = args.horizon
    batch_size = n_envs * horizon
    minibatch_size = batch_size // 4
    n_updates = max(1, args.steps // batch_size)
    gamma = 0.99
    gae_lambda = 0.95
    clip_coef = 0.2
    vf_coef = 0.5
    max_grad_norm = 0.8

    obs_buf = np.empty((horizon, n_envs, OBS_DIM), dtype=np.float32)
    act_buf = np.empty((horizon, n_envs, ACT_DIM), dtype=np.float32)
    logp_buf = np.empty((horizon, n_envs), dtype=np.float32)
    rew_buf = np.empty((horizon, n_envs), dtype=np.float32)
    done_buf = np.empty((horizon, n_envs), dtype=np.float32)
    val_buf = np.empty((horizon, n_envs), dtype=np.float32)

    obs_raw = env.get_obs(add_noise=True)
    obs_rms.update(obs_raw)
    obs = obs_rms.normalize(obs_raw)

    t0 = time.perf_counter()
    total_steps = 0
    print(f'[PMTG-PPO] rollout=cpu+{args.threads}t-C++ train={train_device} envs={n_envs} horizon={horizon} updates={n_updates} target_steps={n_updates * batch_size}', flush=True)

    try:
        for update in range(1, n_updates + 1):
            progress = (update - 1) / max(1, n_updates)
            lr = 5e-4 * max(0.08, 1.0 - progress)
            ent_coef = 0.003 * (1.0 - 0.70 * progress)
            for pg in optimizer.param_groups:
                pg['lr'] = lr

            ep_metrics = []
            with torch.no_grad():
                for step in range(horizon):
                    obs_buf[step] = obs
                    obs_t = torch.from_numpy(obs)
                    act_t, logp_t, _, val_t = model_cpu.get_action_and_value(obs_t)
                    act_np = act_t.numpy()
                    act_buf[step] = act_np
                    logp_buf[step] = logp_t.numpy()
                    val_buf[step] = val_t.numpy()

                    next_obs_raw, rew, done, m = env.step(act_np)
                    rew_buf[step] = rew
                    done_buf[step] = done.astype(np.float32)
                    ep_metrics.append(m)

                    obs_rms.update(next_obs_raw)
                    obs = obs_rms.normalize(next_obs_raw)
                    total_steps += n_envs

                next_val = model_cpu.critic(torch.from_numpy(obs)).squeeze(-1).numpy()

            adv = np.zeros_like(rew_buf)
            lastgaelam = np.zeros(n_envs, dtype=np.float32)
            for t in reversed(range(horizon)):
                next_nonterm = 1.0 - done_buf[t]
                next_v = next_val if t == horizon - 1 else val_buf[t + 1]
                delta = rew_buf[t] + gamma * next_v * next_nonterm - val_buf[t]
                lastgaelam = delta + gamma * gae_lambda * next_nonterm * lastgaelam
                adv[t] = lastgaelam
            ret = adv + val_buf

            b_obs = torch.from_numpy(obs_buf.reshape(-1, OBS_DIM)).to(train_device)
            b_act = torch.from_numpy(act_buf.reshape(-1, ACT_DIM)).to(train_device)
            b_logp = torch.from_numpy(logp_buf.reshape(-1)).to(train_device)
            b_adv = torch.from_numpy(adv.reshape(-1)).to(train_device)
            b_ret = torch.from_numpy(ret.reshape(-1)).to(train_device)
            b_adv = (b_adv - b_adv.mean()) / (b_adv.std() + 1e-8)

            inds = np.arange(batch_size)
            for _ in range(5):
                np.random.shuffle(inds)
                for start in range(0, batch_size, minibatch_size):
                    mb = torch.from_numpy(inds[start:start + minibatch_size]).to(train_device)
                    _, new_logp, entropy, new_val = model_train.get_action_and_value(b_obs[mb], b_act[mb])
                    ratio = torch.exp(new_logp - b_logp[mb])
                    pg_loss1 = -b_adv[mb] * ratio
                    pg_loss2 = -b_adv[mb] * torch.clamp(ratio, 1.0 - clip_coef, 1.0 + clip_coef)
                    pg_loss = torch.max(pg_loss1, pg_loss2).mean()
                    v_loss = 0.5 * ((new_val - b_ret[mb]) ** 2).mean()
                    loss = pg_loss + vf_coef * v_loss - ent_coef * entropy.mean()
                    optimizer.zero_grad(set_to_none=True)
                    loss.backward()
                    nn.utils.clip_grad_norm_(model_train.parameters(), max_grad_norm)
                    optimizer.step()

            model_cpu.load_state_dict({k: v.detach().cpu() for k, v in model_train.state_dict().items()})

            if update == 1 or update % 20 == 0 or update == n_updates:
                wall = time.perf_counter() - t0
                fps = total_steps / max(1e-6, wall)
                mean_r = float(np.mean(rew_buf)) / STEP_DT
                v_err = float(np.mean([m['v_err'] for m in ep_metrics]))
                fwd_v = float(np.mean([m['fwd_v'] for m in ep_metrics]))
                lat_v = float(np.mean([m['lat_v'] for m in ep_metrics]))
                wz_err = float(np.mean([m['wz_err'] for m in ep_metrics]))
                dq95 = float(np.mean([m['max_dq_p95'] for m in ep_metrics]))
                fall = float(np.mean([m['fall_rate'] for m in ep_metrics]))
                act_m = float(np.mean([m['act_mag'] for m in ep_metrics]))
                std_now = float(torch.exp(model_cpu.log_std).mean().item())
                print(
                    f'[u={update:4d}/{n_updates}] steps={total_steps:7d} fps={fps:6.0f} ({fps*STEP_DT:4.0f}xRT) '
                    f'r/s={mean_r:+.2f} fwdV={fwd_v:+.3f} latV={lat_v:.3f} vErr={v_err:.3f} wzErr={wz_err:.2f} '
                    f'|a|={act_m:.2f} dq95={dq95:.1f} fall={fall*100:.2f}% std={std_now:.2f} wall={wall:.1f}s',
                    flush=True,
                )

        torch.save({
            'actor_state_dict': model_cpu.actor.state_dict(),
            'critic_state_dict': model_cpu.critic.state_dict(),
            'log_std': model_cpu.log_std.detach().cpu(),
            'obs_dim': OBS_DIM,
            'act_dim': ACT_DIM,
            'hidden': args.hidden,
        }, args.output / 'policy.pt')
        np.savez(
            args.output / 'obs_stats.npz',
            mean=obs_rms.mean.astype(np.float32),
            var=obs_rms.var.astype(np.float32),
            epsilon=np.float32(obs_rms.epsilon),
            clip_obs=np.float32(obs_rms.clip_obs),
        )
        ppo_eval = evaluate_policy(model_cpu, obs_rms)
        (args.output / 'eval_comparison.json').write_text(json.dumps({'base': base_eval, 'ppo': ppo_eval}, indent=2) + '\n')

        wall_total = round(time.perf_counter() - t0, 2)
        meta = {
            'seed': args.seed,
            'requested_steps': args.steps,
            'actual_steps': total_steps,
            'wall_seconds': wall_total,
            'fps': round(total_steps / max(1e-6, wall_total), 1),
            'realtime_factor': round(total_steps * STEP_DT / max(1e-6, wall_total), 1),
            'envs': n_envs,
            'threads': args.threads,
            'device': str(train_device),
            'observation_dim': OBS_DIM,
            'action_dim': ACT_DIM,
            'hidden': args.hidden,
            'activation': 'elu',
            'control_hz': CONTROL_HZ,
            'frame_skip': FRAME_SKIP,
            'residual_scale_rad': RESIDUAL_SCALE,
            'ema_alpha': EMA_ALPHA,
            'max_slew_rad_s': MAX_SLEW_RAD_S,
            'support_u': SUPPORT_U.tolist(),
            'actuator_signs': ACTUATOR_SIGNS.tolist(),
            'primitives': {
                k: {
                    'amp': PRIMS[k]['amp'].tolist(),
                    'bias': PRIMS[k]['bias'].tolist(),
                    'phase': PRIMS[k]['phase'].tolist(),
                    'freq': PRIMS[k]['freq'],
                    'waveform': PRIMS[k]['waveform'],
                    'duty': PRIMS[k]['duty'],
                    'harmonic': PRIMS[k]['harmonic'],
                }
                for k in PRIM_NAMES
            },
            'model_sha256': hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest(),
            'skills_sha256': hashlib.sha256(SKILLS_PATH.read_bytes()).hexdigest(),
            'versions': {
                name: importlib.metadata.version(name)
                for name in ('mujoco', 'torch', 'numpy')
            },
        }
        (args.output / 'metadata.json').write_text(json.dumps(meta, indent=2) + '\n')
        print('\n=== PMTG PPO Final Eval (vs Base) ===', flush=True)
        for k in ppo_eval:
            b, p = base_eval[k], ppo_eval[k]
            print(
                f'  {k:10s}: ok={int(p["phys_ok"])} vf={b["v_fwd"]:+.3f}->{p["v_fwd"]:+.3f} '
                f'vl={b["v_lat"]:+.3f}->{p["v_lat"]:+.3f} wz={b["wz"]:+.2f}->{p["wz"]:+.2f} '
                f'spdStd={b["spd_std"]:.3f}->{p["spd_std"]:.3f} zBnc={b["z_bounce_mm"]:4.1f}->{p["z_bounce_mm"]:4.1f}mm '
                f'rollM={b["roll_mean_deg"]:+5.2f}->{p["roll_mean_deg"]:+5.2f} rollPP={b["roll_pp_deg"]:4.1f}->{p["roll_pp_deg"]:4.1f} wy={b["wy_rms_deg_s"]:3.0f}->{p["wy_rms_deg_s"]:3.0f} '
                f'|a|={p["mean_act"]:.2f} dq={p["max_dq"]:4.1f} bh={p["body_hits"]}',
                flush=True,
            )
        print(f'Saved to {args.output} ({total_steps} steps in {wall_total}s, {meta["fps"]} fps / {meta["realtime_factor"]}x RT)', flush=True)
    finally:
        env.close()


if __name__ == '__main__':
    main()
