"""Head-to-head evaluation: Base Parametric Controller vs Hybrid Command-Conditioned PPO."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
from stable_baselines3 import PPO

from command_rl_env import QuaddleCommandEnv
from controller_skills import DEFAULT_LIBRARY_PATH, RL_LOCOMOTION_TOKENS, ROOT


def load_frozen_policy(policy_dir: Path) -> Tuple[Callable[[np.ndarray], np.ndarray], Dict[str, Any]]:
    meta = json.loads((policy_dir / "metadata.json").read_text())
    stats = np.load(policy_dir / "obs_stats.npz")
    mean = stats["mean"]
    var = stats["var"]
    eps = float(stats["epsilon"])
    clip_obs = float(stats["clip_obs"])
    model = PPO.load(policy_dir / "policy", device="cpu")

    def predict(obs: np.ndarray) -> np.ndarray:
        normed = np.clip((obs - mean) / np.sqrt(var + eps), -clip_obs, clip_obs).astype(np.float32)
        act, _ = model.predict(normed, deterministic=True)
        return np.asarray(act, dtype=float)

    return predict, meta


def rollout(
    env: QuaddleCommandEnv,
    policy_fn: Optional[Callable[[np.ndarray], np.ndarray]],
    seed: int,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    obs, _ = env.reset(seed=seed, options=options)
    total_reward = 0.0
    max_dq = 0.0
    max_tau = 0.0
    min_up = 1.0
    body_hits = 0
    v_fwds, v_lats, wzs = [], [], []
    fallen = False
    steps = 0
    while True:
        act = np.zeros(4, dtype=np.float32) if policy_fn is None else policy_fn(obs)
        obs, reward, terminated, truncated, info = env.step(act)
        total_reward += reward
        steps += 1
        max_dq = max(max_dq, float(info.get("max_dq", 0.0)))
        max_tau = max(max_tau, float(info.get("max_tau", 0.0)))
        min_up = min(min_up, float(info.get("upright", 1.0)))
        body_hits += int(bool(info.get("body_hit", False)))
        v_fwds.append(float(info.get("v_fwd", 0.0)))
        v_lats.append(float(info.get("v_lat", 0.0)))
        wzs.append(float(info.get("wz", 0.0)))
        if terminated or truncated:
            fallen = bool(terminated)
            break
    return {
        "reward": round(total_reward, 4),
        "steps": steps,
        "fallen": fallen,
        "body_hits": body_hits,
        "min_up": round(min_up, 4),
        "max_dq": round(max_dq, 3),
        "max_tau": round(max_tau, 4),
        "mean_v_fwd": round(float(np.mean(v_fwds[50:])) if len(v_fwds) > 50 else float(np.mean(v_fwds)), 4),
        "mean_v_lat": round(float(np.mean(v_lats[50:])) if len(v_lats) > 50 else float(np.mean(v_lats)), 4),
        "mean_wz": round(float(np.mean(wzs[50:])) if len(wzs) > 50 else float(np.mean(wzs)), 4),
        "phys_ok": (not fallen) and body_hits == 0 and max_dq <= 10.0 and max_tau <= 0.245001,
    }


SWITCH_SCHEDULES: List[Tuple[str, List[Tuple[float, str]]]] = [
    ("walk_spin_back_stand", [(0.0, "kwkF"), (3.5, "kvtL"), (7.0, "kbkF"), (10.5, "kvtR"), (13.5, "kup")]),
    ("gait_carousel", [(0.0, "kcrF"), (3.5, "ktrF"), (7.0, "ksideL"), (10.5, "ksideR"), (13.5, "kup")]),
    ("turn_arcs", [(0.0, "kwkL"), (3.5, "kwkR"), (7.0, "kbkL"), (10.5, "kbkR"), (13.5, "kup")]),
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--policy", type=Path, required=True)
    parser.add_argument("--library", type=Path, default=DEFAULT_LIBRARY_PATH)
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    policy_fn, meta = load_frozen_policy(args.policy)
    rscale = float(meta["residual_scale_rad"])

    report: Dict[str, Any] = {"per_skill": {}, "switches_nominal": {}, "switches_randomized": {}}

    # 1. Per-skill nominal comparison (6s each)
    env_single = QuaddleCommandEnv(library_path=args.library, episode_seconds=6.0, residual_scale=rscale, randomize=False)
    base_wins, rl_wins = 0, 0
    for tok in RL_LOCOMOTION_TOKENS:
        rb = rollout(env_single, None, seed=100, options={"token": tok})
        rp = rollout(env_single, policy_fn, seed=100, options={"token": tok})
        report["per_skill"][tok] = {"base": rb, "ppo": rp, "delta_reward": round(rp["reward"] - rb["reward"], 4)}
        if rp["reward"] > rb["reward"] and rp["phys_ok"]:
            rl_wins += 1
        elif rb["reward"] >= rp["reward"] and rb["phys_ok"]:
            base_wins += 1
    env_single.close()

    # 2. Multi-command transition schedules (nominal & randomized seeds)
    for name, sched in SWITCH_SCHEDULES:
        env_nom = QuaddleCommandEnv(library_path=args.library, episode_seconds=16.0, residual_scale=rscale, randomize=False, fixed_schedule=sched)
        rb = rollout(env_nom, None, seed=200)
        rp = rollout(env_nom, policy_fn, seed=200)
        report["switches_nominal"][name] = {"base": rb, "ppo": rp, "delta_reward": round(rp["reward"] - rb["reward"], 4)}
        env_nom.close()

        env_rnd = QuaddleCommandEnv(library_path=args.library, episode_seconds=16.0, residual_scale=rscale, randomize=True, fixed_schedule=sched)
        b_list, p_list = [], []
        for s in range(5):
            b_list.append(rollout(env_rnd, None, seed=1000 + s))
            p_list.append(rollout(env_rnd, policy_fn, seed=1000 + s))
        report["switches_randomized"][name] = {
            "base_mean_reward": round(float(np.mean([x["reward"] for x in b_list])), 4),
            "ppo_mean_reward": round(float(np.mean([x["reward"] for x in p_list])), 4),
            "base_phys_pass": f"{sum(x['phys_ok'] for x in b_list)}/{len(b_list)}",
            "ppo_phys_pass": f"{sum(x['phys_ok'] for x in p_list)}/{len(p_list)}",
            "base_falls": sum(x["fallen"] for x in b_list),
            "ppo_falls": sum(x["fallen"] for x in p_list),
        }
        env_rnd.close()

    report["summary"] = {
        "per_skill_base_phys_pass": f"{sum(v['base']['phys_ok'] for v in report['per_skill'].values())}/{len(report['per_skill'])}",
        "per_skill_ppo_phys_pass": f"{sum(v['ppo']['phys_ok'] for v in report['per_skill'].values())}/{len(report['per_skill'])}",
        "per_skill_base_mean_reward": round(float(np.mean([v["base"]["reward"] for v in report["per_skill"].values()])), 4),
        "per_skill_ppo_mean_reward": round(float(np.mean([v["ppo"]["reward"] for v in report["per_skill"].values()])), 4),
        "rl_wins_single": rl_wins,
        "base_wins_single": base_wins,
    }
    out_path = args.output or (args.policy / "evaluation_comparison.json")
    out_path.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["summary"], indent=2))
    print("\n--- Per-Skill ---")
    for tok, v in report["per_skill"].items():
        b, p = v["base"], v["ppo"]
        print(f"{tok:8s} base(R={b['reward']:6.2f} ok={int(b['phys_ok'])} vf={b['mean_v_fwd']:+.3f} vl={b['mean_v_lat']:+.3f} wz={b['mean_wz']:+.2f} dq={b['max_dq']:4.1f}) "
              f"ppo(R={p['reward']:6.2f} ok={int(p['phys_ok'])} vf={p['mean_v_fwd']:+.3f} vl={p['mean_v_lat']:+.3f} wz={p['mean_wz']:+.2f} dq={p['max_dq']:4.1f}) dR={v['delta_reward']:+.2f}")
    print("\n--- Switches (Nominal) ---")
    for name, v in report["switches_nominal"].items():
        print(f"{name:22s} base(R={v['base']['reward']:6.2f} ok={int(v['base']['phys_ok'])} dq={v['base']['max_dq']:4.1f}) "
              f"ppo(R={v['ppo']['reward']:6.2f} ok={int(v['ppo']['phys_ok'])} dq={v['ppo']['max_dq']:4.1f}) dR={v['delta_reward']:+.2f}")
    print("\n--- Switches (Randomized x5) ---")
    for name, v in report["switches_randomized"].items():
        print(f"{name:22s} base(R={v['base_mean_reward']:6.2f} pass={v['base_phys_pass']} falls={v['base_falls']}) "
              f"ppo(R={v['ppo_mean_reward']:6.2f} pass={v['ppo_phys_pass']} falls={v['ppo_falls']})")


if __name__ == "__main__":
    main()
