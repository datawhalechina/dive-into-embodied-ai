"""Unified navigation skill interface for Petoi Quaddle VLA-in-Harness.

Provides two interchangeable implementations of the same ``NavigationSkill`` contract:
1. ``ExpertNavigationSkill`` (CPU, zero GPU / zero checkpoints): deterministic bearing
   closed-loop controller matching ``collect_v5.py`` (0.4 s dwell + duty-asymmetric CPG).
2. ``SmolVLANavigationSkill`` (GPU/CPU with LeRobot checkpoint): wraps ``SmolVLAPolicy``
   with ACT-style temporal ensembling (``replan_steps=5``, ``ens_k=0.01``) and the exact
   ``eval_rollout_v5.quantize`` mapping to ``forward / steer_L / steer_R / stop``.

Both backends drive the exact same 50 Hz Quaddle CPG stepper so Harness state machines,
evidence checks, timeouts, and OpenCat dry-run bridges remain 100% backend-agnostic.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

import numpy as np

QUADDLE_DIR = Path(__file__).resolve().parents[1]

import sys

if str(QUADDLE_DIR) not in sys.path:
    sys.path.insert(0, str(QUADDLE_DIR))

import collect_v5 as cv
from eval_rollout_v5 import quantize


@dataclass(frozen=True)
class SkillObservation:
    """Standardized observation passed from Harness into any NavigationSkill."""

    sim_time: float
    instruction: str
    target_color: str
    servo_pos: np.ndarray  # shape (4,)
    vx_body: float
    wz_body: float
    bearing: float
    dist: float
    images: dict[str, np.ndarray] = field(default_factory=dict)  # camera1/2/3 RGB


@dataclass(frozen=True)
class SkillDecision:
    """Output of a single 10 Hz skill decision step."""

    skill: str  # forward | steer_L | steer_R | stop
    raw_action: tuple[float, float]
    arrived: bool
    backend: str
    telemetry: dict[str, float | str | bool] = field(default_factory=dict)


class NavigationSkill(Protocol):
    name: str
    requires_images: bool

    def reset(self, instruction: str, target_color: str) -> None: ...

    def decide(self, obs: SkillObservation) -> SkillDecision: ...


def resolve_vla_scene(scene_path: Path | None = None) -> Path:
    """Return an existing 3-block 3-camera VLA scene XML, building it on demand."""
    target = scene_path or (QUADDLE_DIR / "outputs" / "vla_harness_scene.xml")
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        cv.build_scene(target)
    return target


class CPGStepper:
    """50 Hz duty-asymmetric CPG stepper matching ``collect_v5.py`` / ``eval_ensemble_v5.py``."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.amp_scale = 0.0
        self.phase = 0.0

    def step(self, model, data, skill: str) -> None:
        import mujoco

        if skill == "stop":
            data.ctrl[:] = 0.0
            for _ in range(cv.SUB):
                mujoco.mj_step(model, data)
            return

        steer_now = {"steer_L": 1.0, "steer_R": -1.0}.get(skill, 0.0)
        self.amp_scale = min(1.0, self.amp_scale + cv.DT_CTRL / cv.RAMP_S)
        self.phase += 2.0 * math.pi * cv.FREQ * cv.DT_CTRL
        duty = np.full(4, cv.DUTY)
        if steer_now > 0:
            duty[list(cv.SIDE["L"])] *= 1.0 - steer_now * cv.STEER_LIMIT
            duty[list(cv.SIDE["R"])] *= 1.0 + steer_now * cv.STEER_LIMIT
        elif steer_now < 0:
            duty[list(cv.SIDE["L"])] *= 1.0 + abs(steer_now) * cv.STEER_LIMIT
            duty[list(cv.SIDE["R"])] *= 1.0 - abs(steer_now) * cv.STEER_LIMIT
        amps = cv.AMPS * self.amp_scale
        data.ctrl[:] = np.clip(
            cv.SIGNS * (cv.BIAS + amps * cv.wave_at(self.phase + cv.PHASE0, duty)),
            -cv.CTRL_MAX,
            cv.CTRL_MAX,
        )
        for _ in range(cv.SUB):
            mujoco.mj_step(model, data)


class ExpertNavigationSkill:
    """Deterministic zero-GPU navigation skill (bearing closed-loop + 0.4 s dwell)."""

    name = "expert"
    requires_images = False

    def __init__(
        self,
        *,
        deadzone_deg: float = 20.0,
        dwell_s: float = cv.DWELL_S,
        success_dist: float = cv.SUCCESS_DIST,
    ) -> None:
        self.deadzone = math.radians(deadzone_deg)
        self.dwell_s = float(dwell_s)
        self.success_dist = float(success_dist)
        self.reset("", "red")

    def reset(self, instruction: str, target_color: str) -> None:
        self._instruction = instruction
        self._target_color = target_color
        self._last_skill: str | None = None
        self._last_switch_t = -1e9
        self._turn_lock: str | None = None

    def decide(self, obs: SkillObservation) -> SkillDecision:
        if obs.dist < self.success_dist:
            self._last_skill = "stop"
            self._turn_lock = None
            return SkillDecision(
                skill="stop",
                raw_action=(0.0, 0.0),
                arrived=True,
                backend=self.name,
                telemetry={"dist_m": round(obs.dist, 4), "bearing_deg": round(math.degrees(obs.bearing), 1)},
            )

        if abs(obs.bearing) > self.deadzone:
            # Lock turn direction near +-180 deg to avoid chatter across the branch cut.
            if self._turn_lock is None or abs(obs.bearing) < math.radians(150.0):
                self._turn_lock = "steer_L" if obs.bearing > 0 else "steer_R"
            desired = self._turn_lock
        else:
            self._turn_lock = None
            desired = "forward"

        if (
            self._last_skill is not None
            and desired != self._last_skill
            and (obs.sim_time - self._last_switch_t) < self.dwell_s
        ):
            desired = self._last_skill
        elif desired != self._last_skill:
            self._last_switch_t = obs.sim_time
            self._last_skill = desired

        raw_map = {"forward": (1.0, 0.0), "steer_L": (0.0, 1.0), "steer_R": (0.0, -1.0), "stop": (0.0, 0.0)}
        return SkillDecision(
            skill=desired,
            raw_action=raw_map[desired],
            arrived=False,
            backend=self.name,
            telemetry={"dist_m": round(obs.dist, 4), "bearing_deg": round(math.degrees(obs.bearing), 1)},
        )


class SmolVLANavigationSkill:
    """SmolVLA 450M skill wrapped with ACT-style temporal ensembling (replan=5, k=0.01)."""

    name = "smolvla"
    requires_images = True

    def __init__(
        self,
        ckpt: Path | str,
        *,
        replan_steps: int = 5,
        ens_k: float = 0.01,
        dwell_s: float = cv.DWELL_S,
        success_dist: float = cv.SUCCESS_DIST,
        seed: int = 7000,
    ) -> None:
        import torch
        from lerobot.configs.policies import PreTrainedConfig
        from lerobot.policies import make_pre_post_processors
        from lerobot.policies.smolvla.modeling_smolvla import SmolVLAPolicy

        self.ckpt = str(ckpt)
        self.replan_steps = int(replan_steps)
        self.ens_k = float(ens_k)
        self.dwell_s = float(dwell_s)
        self.success_dist = float(success_dist)
        self._torch = torch
        self._device = "cuda" if torch.cuda.is_available() else "cpu"
        torch.manual_seed(seed)

        cfg = PreTrainedConfig.from_pretrained(self.ckpt)
        self._policy = SmolVLAPolicy.from_pretrained(self.ckpt).to(self._device)
        self._policy.eval()
        self._pre, self._post = make_pre_post_processors(cfg, policy_cfg_type="smolvla", device=self._device)
        self.reset("", "red")

    def reset(self, instruction: str, target_color: str) -> None:
        self._instruction = instruction
        self._target_color = target_color
        self._policy.reset()
        self._step_idx = 0
        self._chunks: list[tuple[int, np.ndarray]] = []
        self._last_skill: str | None = None
        self._last_switch_t = -1e9

    def decide(self, obs: SkillObservation) -> SkillDecision:
        if obs.dist < self.success_dist:
            self._last_skill = "stop"
            return SkillDecision(
                skill="stop",
                raw_action=(0.0, 0.0),
                arrived=True,
                backend=self.name,
                telemetry={"dist_m": round(obs.dist, 4), "bearing_deg": round(math.degrees(obs.bearing), 1)},
            )

        torch = self._torch
        state8 = np.concatenate(
            [
                obs.servo_pos.astype(np.float32),
                np.array([obs.vx_body, obs.wz_body, obs.bearing, obs.dist], dtype=np.float32),
            ]
        )
        if self._step_idx % self.replan_steps == 0:
            batch = {
                "observation.state": torch.from_numpy(state8),
                "task": obs.instruction or f"walk to the {obs.target_color} block",
            }
            for cam_key, rgb in obs.images.items():
                batch[f"observation.images.{cam_key}"] = (
                    torch.from_numpy(rgb).permute(2, 0, 1).float() / 255.0
                )
            proc = self._pre(batch)
            with torch.no_grad():
                chunk = self._policy.predict_action_chunk(proc)
                chunk = self._post(chunk).squeeze(0).cpu().numpy()
            self._chunks.append((self._step_idx, chunk))

        # ACT-style recency-weighted average over all active chunks covering self._step_idx
        preds, weights = [], []
        alive = []
        for start_idx, chunk in self._chunks:
            offset = self._step_idx - start_idx
            if 0 <= offset < len(chunk):
                preds.append(chunk[offset])
                weights.append(math.exp(-self.ens_k * offset))
                alive.append((start_idx, chunk))
        self._chunks = alive
        w = np.asarray(weights, dtype=np.float64)
        w /= w.sum()
        action = np.sum(np.asarray(preds, dtype=np.float64) * w[:, None], axis=0)
        self._step_idx += 1

        skill, _ = quantize(action)
        if (
            self._last_skill is not None
            and skill != self._last_skill
            and skill != "stop"
            and (obs.sim_time - self._last_switch_t) < self.dwell_s
        ):
            skill = self._last_skill
        elif skill != self._last_skill:
            self._last_switch_t = obs.sim_time
            self._last_skill = skill

        raw_pair = (float(action[0]), float(action[1]) if len(action) > 1 else 0.0)
        return SkillDecision(
            skill=skill,
            raw_action=raw_pair,
            arrived=False,
            backend=self.name,
            telemetry={
                "dist_m": round(obs.dist, 4),
                "bearing_deg": round(math.degrees(obs.bearing), 1),
                "active_chunks": len(self._chunks),
            },
        )


def build_navigation_skill(
    backend: str,
    *,
    ckpt: Path | str | None = None,
    replan_steps: int = 5,
    ens_k: float = 0.01,
    seed: int = 7000,
) -> NavigationSkill:
    if backend == "expert":
        return ExpertNavigationSkill()
    if backend == "smolvla":
        if not ckpt:
            raise ValueError("--ckpt is required when --skill-backend=smolvla")
        return SmolVLANavigationSkill(ckpt, replan_steps=replan_steps, ens_k=ens_k, seed=seed)
    raise ValueError(f"Unsupported skill backend: {backend!r}")
