"""Low-dimensional Fourier / sine-wave CPG and CS123 Ch.5 hand-crafted trot baseline.

Each leg's 3 joints follow a 1st + 2nd harmonic Fourier series around Pupper's
standing pose with left-right kinematic mirroring and diagonal trot phase offset:
    q_i(t) = q_default,i + s_i * ramp(t) * (c0 + a1*sin(phi) + b1*cos(phi)
                                            + a2*sin(2*phi) + b2*cos(2*phi))
Total search dimension = 31 (15 front-leg coeffs + 15 rear-leg coeffs + 1 frequency).
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np

from servo_model import DEFAULT_POSE, JOINT_LOWERS, JOINT_UPPERS, REPO_ROOT

# Verified on pupper_v3.xml: left joints are exact sign mirrors of right joints
# for symmetric forward/lift/splay motion.
LEG_SIGN = (
    np.array([+1.0, +1.0, +1.0]),  # FR
    np.array([-1.0, -1.0, -1.0]),  # FL
    np.array([+1.0, +1.0, +1.0]),  # RR
    np.array([-1.0, -1.0, -1.0]),  # RL
)
# Diagonal trot phase offsets: FR & RL in phase (0), FL & RR half-cycle later (pi).
TROT_PHASES = (0.0, math.pi, math.pi, 0.0)

FREQ_MIN = 0.9
FREQ_MAX = 3.0
RAMP_SECONDS = 0.35

# Parameter vector layout (31 floats):
#   [0:15]  front leg (3 joints x 5 terms: offset, sin1, cos1, sin2, cos2)
#   [15:30] rear  leg (3 joints x 5 terms: offset, sin1, cos1, sin2, cos2)
#   [30]    raw frequency scalar mapped via sigmoid to [FREQ_MIN, FREQ_MAX]
PARAM_DIM = 31

# Conservative bounds per coefficient (rad)
_PER_JOINT_BOUND = np.array([0.35, 0.55, 0.55, 0.25, 0.25], dtype=np.float64)
PARAM_UPPER = np.concatenate([np.tile(_PER_JOINT_BOUND, 6), np.array([3.5])])
PARAM_LOWER = -PARAM_UPPER


class FourierGaitCPG:
    """31-parameter symmetric diagonal-trot Fourier CPG for Pupper v3."""

    def __init__(self, params: np.ndarray) -> None:
        self.params = np.asarray(params, dtype=np.float64).copy()
        if self.params.shape != (PARAM_DIM,):
            raise ValueError(f"Expected {PARAM_DIM} parameters, got {self.params.shape}")
        self.front = self.params[:15].reshape(3, 5)
        self.rear = self.params[15:30].reshape(3, 5)
        sig = 1.0 / (1.0 + math.exp(-float(np.clip(self.params[30], -10.0, 10.0))))
        self.freq = FREQ_MIN + (FREQ_MAX - FREQ_MIN) * sig

    def __call__(self, t: float, qpos: np.ndarray | None = None, qvel: np.ndarray | None = None) -> np.ndarray:
        ramp = min(1.0, max(0.0, t) / RAMP_SECONDS)
        base_phi = 2.0 * math.pi * self.freq * t
        q_des = DEFAULT_POSE.copy()
        coeffs_by_leg = (self.front, self.front, self.rear, self.rear)

        for leg_idx in range(4):
            phi = base_phi + TROT_PHASES[leg_idx]
            basis = np.array(
                [1.0, math.sin(phi), math.cos(phi), math.sin(2.0 * phi), math.cos(2.0 * phi)],
                dtype=np.float64,
            )
            delta = coeffs_by_leg[leg_idx] @ basis
            q_des[3 * leg_idx : 3 * leg_idx + 3] += ramp * LEG_SIGN[leg_idx] * delta

        return np.clip(q_des, JOINT_LOWERS, JOINT_UPPERS)

    def to_dict(self, meta: dict[str, Any] | None = None) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "type": "fourier_cpg_31d",
            "freq_hz": self.freq,
            "params": [float(v) for v in self.params],
        }
        if meta:
            payload["meta"] = meta
        return payload

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FourierGaitCPG":
        return cls(np.asarray(data["params"], dtype=np.float64))

    def save(self, path: Path, meta: dict[str, Any] | None = None) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(self.to_dict(meta), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> tuple["FourierGaitCPG", dict[str, Any]]:
        data = json.loads(path.read_text(encoding="utf-8"))
        return cls.from_dict(data), data.get("meta", {})


def initial_trot_seed(freq_hz: float = 1.8) -> np.ndarray:
    """Physically sensible diagonal-trot initial guess (gentle hip swing + knee lift)."""
    x = np.zeros(PARAM_DIM, dtype=np.float64)
    front = x[:15].reshape(3, 5)
    rear = x[15:30].reshape(3, 5)
    # Joint 0 (hip pitch): sin swing forward/back; Joint 2 (knee): cos lift during swing
    for leg in (front, rear):
        leg[0, 1] = 0.16   # hip pitch sin
        leg[2, 2] = 0.14   # knee lift cos (90 deg out of phase with hip swing)
    r = float(np.clip((freq_hz - FREQ_MIN) / (FREQ_MAX - FREQ_MIN), 0.05, 0.95))
    x[30] = math.log(r / (1.0 - r))
    return x


class CS123HandcraftedTrot:
    """Reuses CS123 Chapter 5's exact hand-crafted open-loop trot + DLS IK on floating-base Pupper."""

    def __init__(
        self,
        t_cycle: float = 0.50,
        duty: float = 0.50,
        step_length: float = 0.050,
        step_height: float = 0.035,
        stand_height: float = 0.130,
        n_grid: int = 100,
    ) -> None:
        self.t_cycle = float(t_cycle)
        self.duty = float(duty)
        self.step_length = float(step_length)
        self.step_height = float(step_height)
        self.stand_height = float(stand_height)
        self.n_grid = int(n_grid)

        ch5_dir = REPO_ROOT / "codes" / "practices" / "quadruped" / "cs123" / "5.gait-control"
        if str(ch5_dir) not in sys.path:
            sys.path.insert(0, str(ch5_dir))
        from pupper_ik import HIP_OFFSETS, PupperLegIK  # type: ignore

        ik = PupperLegIK()
        offsets = {"FL": 0.0, "FR": 0.5, "RL": 0.5, "RR": 0.0}
        leg_to_slice = {
            "FR": slice(0, 3),
            "FL": slice(3, 6),
            "RR": slice(6, 9),
            "RL": slice(9, 12),
        }

        # Precompute one full gait cycle via Ch.5's exact numerical IK
        self.table = np.zeros((self.n_grid, 12), dtype=np.float64)
        q_seed = {
            "FR": DEFAULT_POSE[0:3].copy(),
            "FL": DEFAULT_POSE[3:6].copy(),
            "RR": DEFAULT_POSE[6:9].copy(),
            "RL": DEFAULT_POSE[9:12].copy(),
        }
        for i in range(self.n_grid):
            phase_global = i / self.n_grid
            for leg, phase_off in offsets.items():
                t_local = (phase_global - phase_off) % 1.0
                if t_local < self.duty:
                    s = t_local / self.duty
                    x_foot = self.step_length * (0.5 - s)
                    z_foot = -self.stand_height
                else:
                    s = (t_local - self.duty) / (1.0 - self.duty)
                    x_foot = self.step_length * (s - 0.5)
                    z_foot = -self.stand_height + self.step_height * math.sin(math.pi * s)
                foot_base = HIP_OFFSETS[leg] + np.array([x_foot, 0.0, z_foot], dtype=np.float64)
                q_leg = ik.ik(foot_base, leg=leg, q_seed=q_seed[leg])
                q_seed[leg] = q_leg
                self.table[i, leg_to_slice[leg]] = q_leg

    def __call__(self, t: float, qpos: np.ndarray | None = None, qvel: np.ndarray | None = None) -> np.ndarray:
        ramp = min(1.0, max(0.0, t) / RAMP_SECONDS)
        idx = int(((t / self.t_cycle) % 1.0) * self.n_grid) % self.n_grid
        q_target = DEFAULT_POSE + ramp * (self.table[idx] - DEFAULT_POSE)
        return np.clip(q_target, JOINT_LOWERS, JOINT_UPPERS)
