"""Train & evaluate a stair-climbing residual PPO policy on top of Phase-2 kqStep."""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import time
from typing import Any, Callable, Dict, Optional

import numpy as np
from stable_baselines3 import PPO
from stable_baselines3.common.env_util import make_vec_env
from stable_baselines3.common.vec_env import SubprocVecEnv, VecNormalize
import torch

from controller_skills import ROOT
from evaluate_command_ppo import load_frozen_policy
from search_skills_phase2 import PHASE2_LIBRARY_PATH
from stairs_rl_env import QuaddleStairsEnv
from train_command_ppo import PeriodicSaveCallback, export_obs_stats


STAIRS_BENCHMARK = [
    ("2mm x3 nominal",  dict(fixed_step_mm=2.0, fixed_yaw_deg=0.0,  fixed_x_m=0.0,    fixed_friction_scale=1.0)),
    ("3mm x3 nominal",  dict(fixed_step_mm=3.0, fixed_yaw_deg=0.0,  fixed_x_m=0.0,    fixed_friction_scale=1.0)),
    ("4mm x3 nominal",  dict(fixed_step_mm=4.0, fixed_yaw_deg=0.0,  fixed_x_m=0.0,    fixed_friction_scale=1.0)),
    ("4mm x3 yaw+3deg", dict(fixed_step_mm=4.0, fixed_yaw_deg=3.0,  fixed_x_m=0.0,    fixed_friction_scale=1.0)),
    ("4mm x3 yaw-3deg", dict(fixed_step_mm=4.0, fixed_yaw_deg=-3.0, fixed_x_m=0.0,    fixed_friction_scale=1.0)),
    ("4mm x3 lat+5mm",  dict(fixed_step_mm=4.0, fixed_yaw_deg=0.0,  fixed_x_m=0.005,  fixed_friction_scale=1.0)),
    ("4mm x3 lat-5mm",  dict(fixed_step_mm=4.0, fixed_yaw_deg=0.0,  fixed_x_m=-0.005, fixed_friction_scale=1.0)),
    ("4mm x3 fric 0.9", dict(fixed_step_mm=4.0, fixed_yaw_deg=0.0,  fixed_x_m=0.0,    fixed_friction_scale=0.9)),
    ("4mm x3 fric 1.1", dict(fixed_step_mm=4.0, fixed_yaw_deg=0.0,  fixed_x_m=0.0,    fixed_friction_scale=1.1)),
]


def eval_stairs_policy(policy_dir: Optional[Path], library: Path = PHASE2_LIBRARY_PATH) -> Dict[str, Any]:
    policy_fn, meta = (load_frozen_policy(policy_dir) if policy_dir else (None, None))
    rscale = float(meta["residual_scale_rad"]) if meta else 0.14
    out: Dict[str, Any] = {}
    for label, kw in STAIRS_BENCHMARK:
        env = QuaddleStairsEnv(library_path=library, episode_seconds=16.0, residual_scale=rscale, randomize=False, **kw)
        obs, _ = env.reset(seed=0)
        max_dq, max_tau, max_yaw, min_up, bh = 0.0, 0.0, 0.0, 1.0, 0
        last_info: Dict[str, Any] = {}
        while True:
            act = np.zeros(4, dtype=np.float32) if policy_fn is None else policy_fn(obs)
            obs, _, term, trunc, info = env.step(act)
            last_info = info
            max_dq = max(max_dq, float(info.get("max_dq", 0.0)))
            max_tau = max(max_tau, float(info.get("max_tau", 0.0)))
            max_yaw = max(max_yaw, abs(float(info.get("yaw_deg", 0.0))))
            min_up = min(min_up, float(info.get("upright", 1.0)))
            bh += int(bool(info.get("body_hit", False)))
            if term or trunc:
                break
        fwd = float(last_info.get("forward_m", 0.0))
        surf = float(last_info.get("climbed_surf_mm", 0.0))
        target_mm = kw["fixed_step_mm"] * 3.0
        passed = (
            bh == 0
            and min_up > 0.80
            and max_yaw < 25.0
            and max_dq <= 10.0
            and max_tau <= 0.245001
            and surf >= target_mm - 0.1
            and fwd >= 0.72
        )
        out[label] = {
            "passed": bool(passed),
            "forward_m": round(fwd, 4),
            "climbed_surf_mm": round(surf, 2),
            "target_surf_mm": target_mm,
            "max_yaw_deg": round(max_yaw, 2),
            "min_up": round(min_up, 4),
            "body_hits": bh,
            "max_dq": round(max_dq, 3),
        }
        env.close()
    return {
        "passed_count": sum(1 for v in out.values() if v["passed"]),
        "total_count": len(out),
        "cases": out,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=600_000)
    parser.add_argument("--envs", type=int, default=16)
    parser.add_argument("--seed", type=int, default=77)
    parser.add_argument("--residual-scale", type=float, default=0.14)
    parser.add_argument("--library", type=Path, default=PHASE2_LIBRARY_PATH)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs" / "stairs_ppo")
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(1)

    vec = make_vec_env(
        QuaddleStairsEnv,
        n_envs=args.envs,
        seed=args.seed,
        env_kwargs={"library_path": args.library, "episode_seconds": 15.0, "residual_scale": args.residual_scale, "randomize": True},
        vec_env_cls=SubprocVecEnv if args.envs > 1 else None,
    )
    vec = VecNormalize(vec, norm_obs=True, norm_reward=True, clip_obs=10.0, clip_reward=10.0)
    model = PPO(
        "MlpPolicy",
        vec,
        device="cpu",
        seed=args.seed,
        verbose=1,
        n_steps=512,
        batch_size=512,
        n_epochs=8,
        learning_rate=lambda progress: 3e-4 * max(0.15, progress),
        gamma=0.994,
        gae_lambda=0.95,
        clip_range=0.2,
        ent_coef=0.002,
        policy_kwargs={"net_arch": [128, 128], "log_std_init": -1.6},
    )
    t0 = time.monotonic()
    try:
        cb = PeriodicSaveCallback(50_000, args.output, vec)
        model.learn(total_timesteps=args.steps, callback=cb)
        model.save(args.output / "policy")
        vec.save(args.output / "vecnormalize.pkl")
        export_obs_stats(vec, args.output / "obs_stats.npz")
        meta = {
            "seed": args.seed,
            "requested_steps": args.steps,
            "actual_steps": int(model.num_timesteps),
            "wall_seconds": round(time.monotonic() - t0, 2),
            "observation_dim": 44,
            "action_dim": 4,
            "residual_scale_rad": args.residual_scale,
            "model_sha256": hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest(),
            "library_sha256": hashlib.sha256(args.library.read_bytes()).hexdigest(),
            "versions": {k: importlib.metadata.version(k) for k in ("mujoco", "gymnasium", "stable-baselines3", "torch", "numpy")},
        }
        (args.output / "metadata.json").write_text(json.dumps(meta, indent=2) + "\n")
    finally:
        vec.close()

    print("\n=== Head-to-Head Stairs Benchmark: Base kqStep vs Hybrid Stairs PPO ===", flush=True)
    base_res = eval_stairs_policy(None, args.library)
    ppo_res = eval_stairs_policy(args.output, args.library)
    comp = {"base": base_res, "ppo": ppo_res}
    (args.output / "stairs_comparison.json").write_text(json.dumps(comp, indent=2) + "\n")
    print(f"Base kqStep: {base_res['passed_count']}/{base_res['total_count']}  |  Hybrid Stairs PPO: {ppo_res['passed_count']}/{ppo_res['total_count']}", flush=True)
    for label, _ in STAIRS_BENCHMARK:
        b = base_res["cases"][label]
        p = ppo_res["cases"][label]
        print(
            f"  {label:18s} base({'PASS' if b['passed'] else 'FAIL'} fwd={b['forward_m']:+.2f} surf={b['climbed_surf_mm']:4.1f} yaw={b['max_yaw_deg']:4.1f} dq={b['max_dq']:5.2f}) "
            f"| ppo({'PASS' if p['passed'] else 'FAIL'} fwd={p['forward_m']:+.2f} surf={p['climbed_surf_mm']:4.1f} yaw={p['max_yaw_deg']:4.1f} dq={p['max_dq']:5.2f})",
            flush=True,
        )


if __name__ == "__main__":
    main()
