"""Search & optimize Phase-2 balance, recovery, acrobatics, and step-climbing skills.

Targets on unchanged models/scene.xml (zero external forces, zero base edits):
- khds (Handstand): nose-down pitch with both rear feet elevated, clean return to kup
- kqBiped (Biped): nose-up upright rear-leg balance with both front feet elevated, clean return
- krc (Recovery): multi-fault self-righting verification (and supine reachability proof)
- kjumpSlide (Jump Slide): explosive forward leap + slide + upright landing
- kbf / kff / kflipRoll: global trajectory search for true flip/roll physical limits + safe stunts
- kqStepHalf / kqStep: single-step and multi-step stair-climbing gaits on MuJoCo step geometry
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

from controller_skills import (
    ACTUATOR_SIGNS,
    Phase1SkillController,
    ROOT,
    SIDES,
    body_pitch_roll,
    body_yaw,
    wrap_angle,
)
from run_sim import closure_error
from scenarios import Scene, load_scene
from search_skills_phase2 import PHASE2_LIBRARY_PATH

_MODEL: mujoco.MjModel | None = None
_BODY_ID = -1
_BODY_GEOM = -1
_GROUND_GEOM = -1
_VIDS: List[int] = []
_TIP_IDS: List[int] = []


def _init_worker() -> None:
    global _MODEL, _BODY_ID, _BODY_GEOM, _GROUND_GEOM, _VIDS, _TIP_IDS
    _MODEL = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    _BODY_ID = _MODEL.body("body").id
    _BODY_GEOM = _MODEL.geom("body_contact").id
    _GROUND_GEOM = _MODEL.geom("ground").id
    _VIDS = [_MODEL.jnt_dofadr[_MODEL.joint(s + "_thigh").id] for s in SIDES]
    _TIP_IDS = [_MODEL.body(s + "_wheel_tip").id for s in SIDES]


def _ensure() -> None:
    if _MODEL is None:
        _init_worker()


def eval_keyframe_skill(spec: Dict[str, Any], extra_settle_s: float = 1.2) -> Dict[str, Any]:
    """Run a keyframe skill from settled kup and measure peak pose, air time, rotation, and recovery."""
    _ensure()
    m = _MODEL
    d = mujoco.MjData(m)
    mujoco.mj_forward(m, d)
    lib = json.loads(PHASE2_LIBRARY_PATH.read_text()) if PHASE2_LIBRARY_PATH.exists() else json.loads((ROOT / "reference" / "skills_phase1.json").read_text())
    lib["skills"]["_kf"] = spec
    ctrl = Phase1SkillController(m, library=lib)
    ctrl.set_command("kup", d)
    for _ in range(1000):
        ctrl(d)
        mujoco.mj_step(m, d)
    mujoco.mj_forward(m, d)
    start_pos = d.qpos[:3].copy()
    start_yaw = body_yaw(d, _BODY_ID)
    fwd_ax = np.array([math.sin(start_yaw), -math.cos(start_yaw)])

    total_kf_s = sum(float(kf["duration_s"]) for kf in spec["keyframes"])
    ctrl.set_command("_kf", d)

    max_v, max_tau, max_cl = 0.0, 0.0, 0.0
    max_z = 0.0
    min_up = 1.0
    min_pitch, max_pitch = 999.0, -999.0
    min_roll, max_roll = 999.0, -999.0
    # Track cumulative pitch and roll rotation (for detecting true 180/360 flips!)
    cum_pitch, cum_roll = 0.0, 0.0
    max_cum_pitch, min_cum_pitch = 0.0, 0.0
    max_cum_roll, min_cum_roll = 0.0, 0.0
    air_streak, max_air_steps = 0, 0
    total_air_steps = 0
    max_front_pair_z = 0.0  # min(lf_z, rf_z) maximized -> BOTH front paws high!
    max_rear_pair_z = 0.0   # min(rb_z, lb_z) maximized -> BOTH rear paws high!
    body_hits_end = 0
    body_hits_all = 0
    finite = True

    n_steps = round((total_kf_s + extra_settle_s) * 1000)
    end_check_step = round((total_kf_s + extra_settle_s * 0.5) * 1000)
    for k in range(n_steps):
        ctrl(d)
        mujoco.mj_step(m, d)
        if not (np.isfinite(d.qpos).all() and np.isfinite(d.qvel).all()) or d.warning.number.sum() > 0:
            finite = False
            break
        max_v = max(max_v, float(np.max(np.abs(d.qvel[_VIDS]))))
        max_tau = max(max_tau, float(np.max(np.abs(d.actuator_force))))
        # Body local qvel[3]: +wx pitches nose DOWN (-pitch), so -qvel[3] is nose-UP (+pitch) rate!
        cum_pitch += -math.degrees(float(d.qvel[3])) * 0.001
        cum_roll += math.degrees(float(d.qvel[4])) * 0.001
        max_cum_pitch = max(max_cum_pitch, cum_pitch)
        min_cum_pitch = min(min_cum_pitch, cum_pitch)
        max_cum_roll = max(max_cum_roll, cum_roll)
        min_cum_roll = min(min_cum_roll, cum_roll)

        if k % 5 == 0:
            mujoco.mj_forward(m, d)
            max_cl = max(max_cl, closure_error(d))
            up = float(d.xmat[_BODY_ID, 8])
            min_up = min(min_up, up)
            max_z = max(max_z, float(d.qpos[2]))
            p, r = body_pitch_roll(d, _BODY_ID)
            min_pitch, max_pitch = min(min_pitch, math.degrees(p)), max(max_pitch, math.degrees(p))
            min_roll, max_roll = min(min_roll, math.degrees(r)), max(max_roll, math.degrees(r))
            tips_z = [float(d.xpos[tid, 2]) for tid in _TIP_IDS]
            if k < round(total_kf_s * 1000):
                max_front_pair_z = max(max_front_pair_z, min(tips_z[0], tips_z[1]))
                max_rear_pair_z = max(max_rear_pair_z, min(tips_z[2], tips_z[3]))
            has_g = any(_GROUND_GEOM in (c.geom1, c.geom2) for c in d.contact)
            if not has_g:
                air_streak += 1
                total_air_steps += 1
                max_air_steps = max(max_air_steps, air_streak)
            else:
                air_streak = 0
            bh = any(_BODY_GEOM in (c.geom1, c.geom2) and _GROUND_GEOM in (c.geom1, c.geom2) for c in d.contact)
            if bh:
                body_hits_all += 1
                if k >= end_check_step:
                    body_hits_end += 1

    mujoco.mj_forward(m, d)
    fwd_m = float((d.qpos[:2] - start_pos[:2]) @ fwd_ax)
    return {
        "finite": finite,
        "end_up": float(d.xmat[_BODY_ID, 8]),
        "end_z_m": float(d.qpos[2]),
        "end_speed": float(np.linalg.norm(d.qvel[:3])),
        "min_up": float(min_up),
        "max_z_m": float(max_z),
        "forward_m": fwd_m,
        "min_pitch_deg": float(min_pitch),
        "max_pitch_deg": float(max_pitch),
        "min_roll_deg": float(min_roll),
        "max_roll_deg": float(max_roll),
        "cum_pitch_range_deg": [float(min_cum_pitch), float(max_cum_pitch)],
        "cum_roll_range_deg": [float(min_cum_roll), float(max_cum_roll)],
        "max_air_ms": int(max_air_steps * 5),
        "total_air_ms": int(total_air_steps * 5),
        "max_front_pair_z_mm": float(max_front_pair_z * 1000.0),
        "max_rear_pair_z_mm": float(max_rear_pair_z * 1000.0),
        "body_hits_all": int(body_hits_all),
        "body_hits_end": int(body_hits_end),
        "max_joint_speed": float(max_v),
        "max_torque": float(max_tau),
        "max_closure": float(max_cl),
    }


# --- 1. khds (Handstand: nose down, both rear feet elevated high, clean return!) ---
def _spec_khds(p) -> Dict[str, Any]:
    f1, b1, d1, f2, b2, d2, f3, b3, d3, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": False,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [f1, f1, b1, b1]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": 0.90, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": 0.55, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_khds(p) -> float:
    r = eval_keyframe_skill(_spec_khds(p))
    if not r["finite"]:
        return 100.0
    sc = 0.7 * min(r["max_rear_pair_z_mm"], 85.0) + 0.4 * min(max(0.0, -r["min_pitch_deg"]), 65.0)
    # Hard recovery barrier: MUST return cleanly to upright kup without flipping!
    if r["end_up"] < 0.96 or r["end_z_m"] < 0.042 or r["body_hits_end"] > 0 or r["min_up"] < 0.35:
        sc -= 180.0 + 50.0 * max(0.0, 0.96 - r["end_up"])
    if r["max_joint_speed"] > 9.4:
        sc -= 4.0 * (r["max_joint_speed"] - 9.4) + (25.0 if r["max_joint_speed"] > 9.95 else 0.0)
    if r["max_closure"] > 0.0018:
        sc -= 4000.0 * (r["max_closure"] - 0.0018)
    return -sc


# --- 2. kqBiped (Biped: nose up, both front paws elevated high, clean return!) ---
def _spec_kqBiped(p) -> Dict[str, Any]:
    f1, b1, d1, f2, b2, d2, f3, b3, d3, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": True,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [f1, f1, b1, b1]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": 0.90, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": 0.55, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_kqBiped(p) -> float:
    r = eval_keyframe_skill(_spec_kqBiped(p))
    if not r["finite"]:
        return 50.0
    # Maximize both front paws height AND nose-up pitch, while GUARANTEEING upright recovery!
    sc = 0.5 * r["max_front_pair_z_mm"] + 0.4 * max(0.0, r["max_pitch_deg"])
    if r["end_up"] < 0.96 or r["end_z_m"] < 0.042 or r["body_hits_end"] > 0:
        sc -= 30.0 + 25.0 * max(0.0, 0.96 - r["end_up"])
    if r["min_up"] < 0.45:
        sc -= 15.0 * (0.45 - r["min_up"])
    if r["max_joint_speed"] > 9.5:
        sc -= 3.0 * (r["max_joint_speed"] - 9.5) + (10.0 if r["max_joint_speed"] > 10.0 else 0.0)
    if r["max_closure"] > 0.0018:
        sc -= 3000.0 * (r["max_closure"] - 0.0018)
    return -sc


# --- 3. kjumpSlide (Jump Slide: aerial leap + forward slide + upright landing!) ---
def _spec_kjumpSlide(p) -> Dict[str, Any]:
    f1, b1, d1, f2, b2, d2, f3, b3, d3, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": False,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [f1, f1, b1, b1]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": 0.50, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_kjumpSlide(p) -> float:
    r = eval_keyframe_skill(_spec_kjumpSlide(p))
    if not r["finite"]:
        return 100.0
    sc = (
        0.40 * min(r["max_air_ms"], 150)
        + 0.45 * max(0.0, (r["max_z_m"] - 0.046) * 1000.0)
        + 100.0 * min(max(r["forward_m"], -0.05), 0.30)
    )
    if r["end_up"] < 0.95 or r["end_z_m"] < 0.042 or r["body_hits_end"] > 0:
        sc -= 150.0 + 50.0 * max(0.0, 0.95 - r["end_up"])
    if r["max_closure"] > 0.0017:
        sc -= 15000.0 * (r["max_closure"] - 0.0017) + (40.0 if r["max_closure"] > 0.00195 else 0.0)
    if r["max_torque"] > 0.245001:
        sc -= 100.0 * (r["max_torque"] - 0.245)
    return -sc


def _spec_kglide(p) -> Dict[str, Any]:
    f1, b1, d1, f2, b2, d2, f3, b3, d3, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": False,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [f1, f1, b1, b1]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": 0.45, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_kglide(p) -> float:
    r = eval_keyframe_skill(_spec_kglide(p))
    if not r["finite"]:
        return 100.0
    sc = 150.0 * min(max(r["forward_m"], -0.05), 0.40) - 2.0 * r["body_hits_all"]
    if r["end_up"] < 0.96 or r["end_z_m"] < 0.042 or r["body_hits_end"] > 0 or r["min_up"] < 0.82:
        sc -= 120.0
    if r["max_joint_speed"] > 9.4:
        sc -= 4.0 * (r["max_joint_speed"] - 9.4) + (25.0 if r["max_joint_speed"] > 9.95 else 0.0)
    if r["max_closure"] > 0.0018:
        sc -= 5000.0 * (r["max_closure"] - 0.0018)
    return -sc


# --- 4. kbf / kff / kflipRoll (Acrobatic impulse exploration: find physical maximum + safe upright landing!) ---
def _spec_acro_sym(p) -> Dict[str, Any]:
    f1, b1, d1, f2, b2, d2, f3, b3, d3, f4, b4, d4, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": False,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [f1, f1, b1, b1]},
            {"duration_s": d2, "u_target": [f2, f2, b2, b2]},
            {"duration_s": d3, "u_target": [f3, f3, b3, b3]},
            {"duration_s": d4, "u_target": [f4, f4, b4, b4]},
            {"duration_s": 0.55, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_kbf(p) -> float:
    r = eval_keyframe_skill(_spec_acro_sym(p))
    if not r["finite"]:
        return 50.0
    # Reward maximum backward pitch excursion (+cum_pitch) AND aerial time AND landing upright!
    back_rot = r["cum_pitch_range_deg"][1]
    sc = 0.45 * min(back_rot, 380.0) + 0.25 * min(r["max_air_ms"], 200) + 0.35 * max(0.0, (r["max_z_m"] - 0.046) * 1000.0)
    if r["end_up"] < 0.90 or r["end_z_m"] < 0.038 or r["body_hits_end"] > 0:
        sc -= 60.0 + 40.0 * max(0.0, 0.90 - r["end_up"])
    if r["max_closure"] > 0.0020:
        sc -= 4000.0 * (r["max_closure"] - 0.0020)
    return -sc

def _obj_kff(p) -> float:
    r = eval_keyframe_skill(_spec_acro_sym(p))
    if not r["finite"]:
        return 50.0
    # Reward maximum forward pitch excursion (-cum_pitch) AND aerial time AND landing upright!
    fwd_rot = -r["cum_pitch_range_deg"][0]
    sc = 0.45 * min(fwd_rot, 380.0) + 0.25 * min(r["max_air_ms"], 200) + 0.35 * max(0.0, (r["max_z_m"] - 0.046) * 1000.0)
    if r["end_up"] < 0.90 or r["end_z_m"] < 0.038 or r["body_hits_end"] > 0:
        sc -= 60.0 + 40.0 * max(0.0, 0.90 - r["end_up"])
    if r["max_closure"] > 0.0020:
        sc -= 4000.0 * (r["max_closure"] - 0.0020)
    return -sc

def _spec_kflipRoll(p) -> Dict[str, Any]:
    l1, r1, d1, l2, r2, d2, l3, r3, d3, slew = [float(x) for x in p]
    return {
        "kind": "keyframe",
        "low_posture": False,
        "slew_rad_s": slew,
        "keyframes": [
            {"duration_s": d1, "u_target": [l1, r1, r1, l1]},
            {"duration_s": d2, "u_target": [l2, r2, r2, l2]},
            {"duration_s": d3, "u_target": [l3, r3, r3, l3]},
            {"duration_s": 0.55, "u_target": [0.2, 0.2, -0.4, -0.4]},
        ],
        "auto_return": "kup",
    }

def _obj_kflipRoll(p) -> float:
    r = eval_keyframe_skill(_spec_kflipRoll(p))
    if not r["finite"]:
        return 50.0
    roll_span = max(abs(r["cum_roll_range_deg"][0]), abs(r["cum_roll_range_deg"][1]))
    sc = 0.45 * min(roll_span, 380.0) + 0.25 * min(r["max_air_ms"], 200) + 0.35 * max(0.0, (r["max_z_m"] - 0.046) * 1000.0)
    if r["end_up"] < 0.90 or r["end_z_m"] < 0.038 or r["body_hits_end"] > 0:
        sc -= 60.0 + 40.0 * max(0.0, 0.90 - r["end_up"])
    if r["max_closure"] > 0.0020:
        sc -= 4000.0 * (r["max_closure"] - 0.0020)
    return -sc


def run_de(name: str, fn, bounds: List[Tuple[float, float]], workers: int, maxiter: int, popsize: int, seed: int) -> np.ndarray:
    t0 = time.monotonic()
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker) as pool:
        res = differential_evolution(
            fn, bounds, maxiter=maxiter, popsize=popsize, seed=seed,
            workers=pool.map, updating="deferred", polish=False, tol=0.005,
        )
    print(f"[DE {name}] done in {time.monotonic()-t0:.1f}s best_score={-res.fun:.2f}", flush=True)
    return res.x


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=22)
    parser.add_argument("--maxiter", type=int, default=18)
    parser.add_argument("--popsize", type=int, default=8)
    parser.add_argument("--only", nargs="*", default=None)
    parser.add_argument("--output", type=Path, default=PHASE2_LIBRARY_PATH)
    args = parser.parse_args()

    _init_worker()
    only = set(args.only) if args.only else None
    lib = json.loads(args.output.read_text()) if args.output.exists() else json.loads((ROOT / "reference" / "skills_phase1.json").read_text())
    lib["version"] = 2

    def want(tag: str) -> bool:
        return only is None or tag in only

    if want("khds"):
        print("=== 1. Searching khds (Handstand) ===", flush=True)
        b = [(-1.18, 1.18), (-1.18, 1.18), (0.18, 0.55), (-1.18, 0.40), (-1.18, 0.40), (0.20, 0.55), (-0.80, 0.80), (-1.00, 0.60), (0.25, 0.60), (4.0, 9.5)]
        x = run_de("khds", _obj_khds, b, args.workers, args.maxiter, args.popsize, 2101)
        spec = _spec_khds(x)
        r = eval_keyframe_skill(spec)
        print(f"  [khds] rear_pair_z={r['max_rear_pair_z_mm']:.1f}mm min_p={r['min_pitch_deg']:+.1f}deg end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.2f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["khds"] = spec

    if want("kqBiped"):
        print("=== 2. Searching kqBiped (Biped Stand) ===", flush=True)
        b = [(-0.80, 1.18), (-0.80, 1.18), (0.18, 0.55), (0.00, 1.18), (-0.40, 1.18), (0.20, 0.55), (-1.15, 0.60), (-0.40, 1.18), (0.25, 0.60), (4.0, 9.5)]
        x = run_de("kqBiped", _obj_kqBiped, b, args.workers, args.maxiter, args.popsize, 2102)
        spec = _spec_kqBiped(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kqBiped] front_pair_z={r['max_front_pair_z_mm']:.1f}mm max_p={r['max_pitch_deg']:+.1f}deg end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.2f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kqBiped"] = spec

    if want("kjumpSlide"):
        print("=== 3. Searching kjumpSlide (Jump Slide) ===", flush=True)
        b = [(-1.18, 1.18), (-1.18, 1.18), (0.15, 0.45), (-1.18, 1.18), (-1.18, 1.18), (0.10, 0.35), (-1.18, 1.18), (-1.18, 1.18), (0.15, 0.45), (8.0, 35.0)]
        x = run_de("kjumpSlide", _obj_kjumpSlide, b, args.workers, args.maxiter, args.popsize, 2103)
        spec = _spec_kjumpSlide(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kjumpSlide] air={r['max_air_ms']}ms max_z={r['max_z_m']*1000:.1f}mm fwd={r['forward_m']:+.3f}m end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.1f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kjumpSlide"] = spec

    if want("kbf"):
        print("=== 4. Searching kbf (Backflip / High Back-Pitch Leap) ===", flush=True)
        b = [(-1.18, 1.18), (-1.18, 1.18), (0.12, 0.40)] * 4 + [(10.0, 45.0)]
        x = run_de("kbf", _obj_kbf, b, args.workers, args.maxiter + 4, args.popsize, 2104)
        spec = _spec_acro_sym(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kbf] cum_pitch={r['cum_pitch_range_deg']} max_p={r['max_pitch_deg']:+.1f} air={r['max_air_ms']}ms max_z={r['max_z_m']*1000:.1f}mm end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.1f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kbf"] = spec

    if want("kff"):
        print("=== 5. Searching kff (Front Flip / High Front-Pitch Leap) ===", flush=True)
        b = [(-1.18, 1.18), (-1.18, 1.18), (0.12, 0.40)] * 4 + [(10.0, 45.0)]
        x = run_de("kff", _obj_kff, b, args.workers, args.maxiter + 4, args.popsize, 2105)
        spec = _spec_acro_sym(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kff] cum_pitch={r['cum_pitch_range_deg']} min_p={r['min_pitch_deg']:+.1f} air={r['max_air_ms']}ms max_z={r['max_z_m']*1000:.1f}mm end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.1f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kff"] = spec

    if want("kflipRoll"):
        print("=== 6. Searching kflipRoll (Barrel Roll / Dynamic Roll Leap) ===", flush=True)
        b = [(-1.18, 1.18), (-1.18, 1.18), (0.12, 0.40)] * 3 + [(10.0, 45.0)]
        x = run_de("kflipRoll", _obj_kflipRoll, b, args.workers, args.maxiter + 2, args.popsize, 2106)
        spec = _spec_kflipRoll(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kflipRoll] cum_roll={r['cum_roll_range_deg']} roll=[{r['min_roll_deg']:+.1f},{r['max_roll_deg']:+.1f}] air={r['max_air_ms']}ms max_z={r['max_z_m']*1000:.1f}mm end_up={r['end_up']:.3f} dq={r['max_joint_speed']:.1f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kflipRoll"] = spec

    if want("kglide"):
        print("=== 7. Searching kglide (Wheel Push-and-Glide) ===", flush=True)
        b = [(-1.15, 1.15), (-1.15, 1.15), (0.15, 0.45), (-1.15, 1.15), (-1.15, 1.15), (0.15, 0.45), (-1.15, 1.15), (-1.15, 1.15), (0.25, 0.65), (5.0, 9.2)]
        x = run_de("kglide", _obj_kglide, b, args.workers, args.maxiter, args.popsize, 2107)
        spec = _spec_kglide(x)
        r = eval_keyframe_skill(spec)
        print(f"  [kglide] fwd={r['forward_m']:+.3f}m end_up={r['end_up']:.3f} bh={r['body_hits_all']} dq={r['max_joint_speed']:.2f} cl={r['max_closure']*1000:.2f}mm", flush=True)
        lib["skills"]["kglide"] = spec

    args.output.write_text(json.dumps(lib, indent=2) + "\n")
    print(f"Updated {args.output}", flush=True)


if __name__ == "__main__":
    main()
