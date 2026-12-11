"""Train a multi-command residual PPO policy for Phase-1 Quaddle skills.

Saves policy.zip, vecnormalize.pkl, frozen obs_stats.npz, and metadata.json together.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import time

import numpy as np
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.env_util import make_vec_env
from stable_baselines3.common.vec_env import SubprocVecEnv, VecNormalize
import torch

from command_rl_env import QuaddleCommandEnv
from controller_skills import DEFAULT_LIBRARY_PATH, RL_LOCOMOTION_TOKENS, ROOT


class PeriodicSaveCallback(BaseCallback):
    def __init__(self, save_every_steps: int, out_dir: Path, vec_env: VecNormalize):
        super().__init__(verbose=0)
        self.save_every = save_every_steps
        self.out_dir = out_dir
        self.vec_env = vec_env
        self._last_saved = 0
        self._t0 = time.monotonic()

    def _on_step(self) -> bool:
        if self.num_timesteps - self._last_saved >= self.save_every:
            self._last_saved = self.num_timesteps
            elapsed = time.monotonic() - self._t0
            fps = self.num_timesteps / max(1e-6, elapsed)
            print(f"[PPO] steps={self.num_timesteps} wall={elapsed:.1f}s fps={fps:.0f}", flush=True)
        return True


def export_obs_stats(vec_env: VecNormalize, out_path: Path) -> None:
    np.savez(
        out_path,
        mean=vec_env.obs_rms.mean.astype(np.float32),
        var=vec_env.obs_rms.var.astype(np.float32),
        epsilon=np.float32(vec_env.epsilon),
        clip_obs=np.float32(vec_env.clip_obs),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=400_000)
    parser.add_argument("--envs", type=int, default=16)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--residual-scale", type=float, default=0.18)
    parser.add_argument("--library", type=Path, default=DEFAULT_LIBRARY_PATH)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs" / "command_ppo")
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(1)

    env_kwargs = {
        "library_path": args.library,
        "episode_seconds": 16.0,
        "switch_interval_range": (3.0, 5.0),
        "residual_scale": args.residual_scale,
        "randomize": True,
    }
    vec = make_vec_env(
        QuaddleCommandEnv,
        n_envs=args.envs,
        seed=args.seed,
        env_kwargs=env_kwargs,
        vec_env_cls=SubprocVecEnv if args.envs > 1 else None,
    )
    vec = VecNormalize(vec, norm_obs=True, norm_reward=True, clip_obs=10.0, clip_reward=10.0)

    n_steps = 512
    batch_size = 512
    model = PPO(
        "MlpPolicy",
        vec,
        device="cpu",
        seed=args.seed,
        verbose=1,
        n_steps=n_steps,
        batch_size=batch_size,
        n_epochs=8,
        learning_rate=lambda progress: 3e-4 * max(0.15, progress),
        gamma=0.992,
        gae_lambda=0.95,
        clip_range=0.2,
        ent_coef=0.002,
        vf_coef=0.5,
        max_grad_norm=0.5,
        policy_kwargs={"net_arch": [128, 128], "log_std_init": -1.6},
    )
    t0 = time.monotonic()
    try:
        cb = PeriodicSaveCallback(save_every_steps=50_000, out_dir=args.output, vec_env=vec)
        model.learn(total_timesteps=args.steps, callback=cb)
        model.save(args.output / "policy")
        vec.save(args.output / "vecnormalize.pkl")
        export_obs_stats(vec, args.output / "obs_stats.npz")
        meta = {
            "seed": args.seed,
            "requested_steps": args.steps,
            "actual_steps": int(model.num_timesteps),
            "wall_seconds": round(time.monotonic() - t0, 2),
            "envs": args.envs,
            "observation_dim": 52,
            "action_dim": 4,
            "control_hz": 100,
            "residual_scale_rad": args.residual_scale,
            "tokens": list(RL_LOCOMOTION_TOKENS),
            "model_sha256": hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest(),
            "library_sha256": hashlib.sha256(args.library.read_bytes()).hexdigest(),
            "versions": {
                name: importlib.metadata.version(name)
                for name in ("mujoco", "gymnasium", "stable-baselines3", "torch", "numpy")
            },
        }
        (args.output / "metadata.json").write_text(json.dumps(meta, indent=2) + "\n")
        print(f"Saved trained command PPO to {args.output} ({meta['actual_steps']} steps in {meta['wall_seconds']}s)", flush=True)
    finally:
        vec.close()


if __name__ == "__main__":
    main()
