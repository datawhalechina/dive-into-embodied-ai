"""Search & validate Phase-2 step-climbing gaits (kqStepHalf & kqStep) on MuJoCo stairs.

Tests on real scenarios.py step geometry (unchanged models/scene.xml, zero external forces,
zero base edits, driven joint speed <= 10 rad/s, torque <= 0.245 Nm, closure < 2 mm).
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path
import time
from typing import Any, Dict, List, Tuple

import mujoco
import numpy as np
from scipy.optimize import differential_evolution

from controller_skills import Phase1SkillController, ROOT, SIDES, body_yaw
from run_sim import closure_error
from scenarios import Scene, load_scene, make_scene
from search_skills_phase2 import PHASE2_LIBRARY_PATH

_STAIR4_MODEL = None
_STAIR4_SCENE = None
_STAIR2_MODEL = None
_STAIR2_SCENE = None


def _make_stairs_scene(step_mm: float, n_steps: int = 3) -> Scene:
    sc = Scene(f"stairs_{step_mm}mm_x{n_steps}", f"{step_mm}mm x {n_steps}")
    for j in range(n_steps):
        sc.box(
            f"step_{j}",
            -0.3,
            0.3,
            0.18 + j * 0.12,
            0.30 + j * 0.12 if j < n_steps - 1 else 1.8,
            (step_mm / 1000.0) * (j + 1),
        )
    sc.goal_m = 0.72 if n_steps >= 3 else 0.36
    return sc


def _init_worker() -> None:
    global _STAIR4_MODEL, _STAIR4_SCENE, _STAIR2_MODEL, _STAIR2_SCENE
    _STAIR4_SCENE = make_scene("stairs_up")  # official 4mm x 3 stairs, goal 0.72m
    _STAIR4_MODEL, _, _ = load_scene(_STAIR4_SCENE)
    _STAIR2_SCENE = _make_stairs_scene(2.0, 3)
    _STAIR2_MODEL, _, _ = load_scene(_STAIR2_SCENE)


def eval_on_stairs(
    spec: Dict[str, Any],
    step_mm: float = 4.0,
    n_steps: int = 3,
    seconds: float = 16.0,
    init_yaw_deg: float = 0.0,
    init_x_m: float = 0.0,
    friction_scale: float = 1.0,
) -> Dict[str, Any]:
    """Run a gait spec on real MuJoCo stairs and return complete physical + climbing metrics."""
    if _STAIR4_MODEL is None:
        _init_worker()
    if step_mm == 4.0 and n_steps == 3:
        m, sc = _STAIR4_MODEL, _STAIR4_SCENE
    elif step_mm == 2.0 and n_steps == 3:
        m, sc = _STAIR2_MODEL, _STAIR2_SCENE
    else:
        sc = _make_stairs_scene(step_mm, n_steps)
        m, _, _ = load_scene(sc)

    saved_fric = m.geom_friction.copy()
    if abs(friction_scale - 1.0) > 1e-6:
        m.geom_friction[:, 0] *= friction_scale

    d = mujoco.MjData(m)
    d.qpos[0] += init_x_m
    if abs(init_yaw_deg) > 1e-6:
        a = math.radians(init_yaw_deg) / 2.0
        d.qpos[3:7] = [math.cos(a), 0.0, 0.0, math.sin(a)]
    mujoco.mj_forward(m, d)

    lib = json.loads(PHASE2_LIBRARY_PATH.read_text())
    lib["skills"]["_step"] = spec
    ctrl = Phase1SkillController(m, library=lib)
    ctrl.set_command("kup", d)

    bid = m.body("body").id
    bg = m.geom("body_contact").id
    vids = [m.jnt_dofadr[m.joint(s + "_thigh").id] for s in SIDES]

    for _ in range(1200):
        ctrl(d)
        mujoco.mj_step(m, d)
    mujoco.mj_forward(m, d)
    # Lock heading reference to world 0 deg (straight up the stairs!)
    ctrl.set_command("_step", d)
    ctrl._heading_ref = 0.0

    max_v, max_tau, max_cl = 0.0, 0.0, 0.0
    min_up = 1.0
    max_yaw = 0.0
    body_hits = 0
    finite = True
    ext_forces = 0

    for k in range(round(seconds * 1000)):
        ctrl(d)
        mujoco.mj_step(m, d)
        if not (np.isfinite(d.qpos).all() and np.isfinite(d.qvel).all()) or d.warning.number.sum() > 0:
            finite = False
            break
        ext_forces += int(np.any(d.xfrc_applied) or np.any(d.qfrc_applied))
        max_v = max(max_v, float(np.max(np.abs(d.qvel[vids]))))
        max_tau = max(max_tau, float(np.max(np.abs(d.actuator_force))))
        if k % 5 == 0:
            mujoco.mj_forward(m, d)
            max_cl = max(max_cl, closure_error(d))
            up = float(d.xmat[bid, 8])
            min_up = min(min_up, up)
            max_yaw = max(max_yaw, abs(math.degrees(body_yaw(d, bid))))
            if any(bg in (c.geom1, c.geom2) for c in d.contact):
                body_hits += 1
            if up < 0.65:
                break

    mujoco.mj_forward(m, d)
    m.geom_friction[:] = saved_fric
    fwd_m = float(-d.qpos[1])
    lat_m = float(d.qpos[0])
    surf_mm = sc.surface_height(lat_m, float(d.qpos[1])) * 1000.0
    target_mm = step_mm * n_steps
    passed = (
        finite
        and ext_forces == 0
        and body_hits == 0
        and min_up > 0.80
        and max_yaw < 25.0
        and max_v <= 10.0
        and max_tau <= 0.245001
        and max_cl < 0.002
        and surf_mm >= target_mm - 0.1
        and fwd_m >= sc.goal_m
    )
    return {
        "passed": bool(passed),
        "finite": bool(finite),
        "forward_m": round(fwd_m, 4),
        "lateral_m": round(lat_m, 4),
        "climbed_surf_mm": round(surf_mm, 2),
        "target_surf_mm": round(target_mm, 2),
        "max_yaw_deg": round(max_yaw, 2),
        "min_up": round(min_up, 4),
        "body_hits": int(body_hits),
        "max_joint_speed": round(max_v, 3),
        "max_torque": round(max_tau, 5),
        "max_closure": round(max_cl, 6),
        "ext_forces": ext_forces,
    }


def _spec_step(p) -> Dict[str, Any]:
    af, ab, bf, bb, hz, sweep, prb, plb, kp, ki, slim, slew = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [af, af, ab, ab],
        "bias_rad": [bf, bf, bb, bb],
        "phase_rad": [0.0, math.pi, prb, plb],
        "frequency_hz": hz,
        "waveform": "cosine_duty",
        "sweep_fraction": sweep,
        "harmonic": 0.0,
        "ramp_seconds": 0.6,
        "heading_mode": "hold",
        "heading_kp": kp,
        "heading_kd": 0.04,
        "heading_ki": ki,
        "steering_limit": slim,
        "steering_profile": "amplitude",
        "steering_sign": 1.0,
        "max_target_speed_rad_s": slew,
    }


def _obj_stairs4(p) -> float:
    spec = _spec_step(p)
    r4 = eval_on_stairs(spec, step_mm=4.0, n_steps=3, seconds=14.0)
    # Also evaluate mild yaw perturbation (+2 deg) so we don't overfit to 0 deg!
    r4_p = eval_on_stairs(spec, step_mm=4.0, n_steps=3, seconds=14.0, init_yaw_deg=2.0)
    r2 = eval_on_stairs(spec, step_mm=2.0, n_steps=3, seconds=12.0)

    def score_one(r: Dict[str, Any], w_goal: float = 1.0) -> float:
        sc = (
            18.0 * min(r["forward_m"], 0.95)
            + 1.5 * r["climbed_surf_mm"]
            - 0.12 * max(0.0, r["max_yaw_deg"] - 8.0)
            - (6.0 if r["max_yaw_deg"] > 24.0 else 0.0)
            - 3.0 * r["body_hits"]
            - 20.0 * max(0.0, 0.85 - r["min_up"])
            - 2.5 * max(0.0, r["max_joint_speed"] - 9.2)
            - (12.0 if r["max_joint_speed"] > 9.95 else 0.0)
            - 2500.0 * max(0.0, r["max_closure"] - 0.0018)
        )
        if r["passed"]:
            sc += 8.0 * w_goal
        return sc

    total = 1.0 * score_one(r4, 1.0) + 0.6 * score_one(r4_p, 0.8) + 0.5 * score_one(r2, 0.5)
    return -total


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=22)
    parser.add_argument("--maxiter", type=int, default=18)
    parser.add_argument("--popsize", type=int, default=8)
    parser.add_argument("--output", type=Path, default=PHASE2_LIBRARY_PATH)
    args = parser.parse_args()

    _init_worker()
    lib = json.loads(args.output.read_text())
    km = lib["skills"]["kmarchF"]
    print("Seed kmarchF params:", km["amplitude_rad"][0], km["amplitude_rad"][2], km["bias_rad"][0], km["bias_rad"][2], km["frequency_hz"], km["sweep_fraction"], km["phase_rad"][2], km["phase_rad"][3], flush=True)

    bounds = [
        (0.32, 0.72), (0.28, 0.70),      # af, ab
        (-0.65, 0.35), (-0.65, 0.35),    # bf, bb
        (1.1, 2.5), (0.25, 0.75),        # hz, sweep
        (0.0, 2 * math.pi), (0.0, 2 * math.pi),  # prb, plb
        (0.10, 0.90), (0.0, 0.25),       # kp, ki
        (0.10, 0.35), (5.0, 8.2),        # slim, slew
    ]
    # Seed initial population around kmarchF so DE starts right near the 4mm-climbing basin!
    seed_vec = np.array([
        km["amplitude_rad"][0], km["amplitude_rad"][2],
        km["bias_rad"][0], km["bias_rad"][2],
        km["frequency_hz"], km["sweep_fraction"],
        km["phase_rad"][2] % (2 * math.pi), km["phase_rad"][3] % (2 * math.pi),
        0.45, 0.08, 0.22, 6.8,
    ])
    lo, hi = np.array(bounds).T
    rng = np.random.default_rng(3101)
    n_pop = args.popsize * len(bounds)
    init_pop = rng.uniform(lo, hi, size=(n_pop, len(bounds)))
    for i in range(min(24, n_pop)):
        init_pop[i] = np.clip(seed_vec + rng.normal(scale=0.10, size=len(bounds)) * (hi - lo), lo, hi)
    init_pop[0] = np.clip(seed_vec, lo, hi)

    t0 = time.monotonic()
    with ProcessPoolExecutor(max_workers=args.workers, initializer=_init_worker) as pool:
        res = differential_evolution(
            _obj_stairs4,
            bounds,
            init=init_pop,
            maxiter=args.maxiter,
            seed=3101,
            workers=pool.map,
            updating="deferred",
            polish=False,
            tol=0.005,
        )
    print(f"[DE kqStep] done in {time.monotonic()-t0:.1f}s best_score={-res.fun:.2f}", flush=True)
    kqStep = _spec_step(res.x)
    # Also create kqStepHalf (direct single-step climbing: same proven high-lift climber, brisker ramp)
    kqStepHalf = json.loads(json.dumps(kqStep))
    kqStepHalf["ramp_seconds"] = 0.35

    print("=== Evaluating kqStep on 2mm, 3mm, 4mm Stairs + Perturbations ===", flush=True)
    for label, kwargs in [
        ("2mm x3 nominal", dict(step_mm=2.0, n_steps=3, seconds=14.0)),
        ("3mm x3 nominal", dict(step_mm=3.0, n_steps=3, seconds=16.0)),
        ("4mm x1 (kqStepHalf)", dict(step_mm=4.0, n_steps=1, seconds=10.0)),
        ("4mm x3 nominal", dict(step_mm=4.0, n_steps=3, seconds=16.0)),
        ("4mm x3 yaw+3deg", dict(step_mm=4.0, n_steps=3, seconds=16.0, init_yaw_deg=3.0)),
        ("4mm x3 yaw-3deg", dict(step_mm=4.0, n_steps=3, seconds=16.0, init_yaw_deg=-3.0)),
        ("4mm x3 lat+5mm", dict(step_mm=4.0, n_steps=3, seconds=16.0, init_x_m=0.005)),
        ("4mm x3 lat-5mm", dict(step_mm=4.0, n_steps=3, seconds=16.0, init_x_m=-0.005)),
        ("4mm x3 fric 0.9", dict(step_mm=4.0, n_steps=3, seconds=16.0, friction_scale=0.9)),
        ("4mm x3 fric 1.1", dict(step_mm=4.0, n_steps=3, seconds=16.0, friction_scale=1.1)),
    ]:
        r = eval_on_stairs(kqStepHalf if "Half" in label else kqStep, **kwargs)
        print(f"  [{'PASS' if r['passed'] else 'FAIL'}] {label:20s} fwd={r['forward_m']:+.3f}m surf={r['climbed_surf_mm']:4.1f}/{r['target_surf_mm']:.0f}mm yaw={r['max_yaw_deg']:5.1f}deg up={r['min_up']:.3f} bh={r['body_hits']:3d} dq={r['max_joint_speed']:5.2f} cl={r['max_closure']*1000:.2f}mm", flush=True)

    lib["skills"]["kqStep"] = kqStep
    lib["skills"]["kqStepHalf"] = kqStepHalf
    args.output.write_text(json.dumps(lib, indent=2) + "\n")
    print(f"Saved kqStep & kqStepHalf to {args.output}", flush=True)


if __name__ == "__main__":
    main()
