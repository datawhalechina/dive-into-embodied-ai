"""Parallel evolutionary search for Phase-2 Petoi Quaddle extended gaits & choreography.

Builds reference/skills_phase2.json (extending reference/skills_phase1.json without
modifying any Phase-1 skill). Strict joint-only control on unchanged models/scene.xml.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
from pathlib import Path
import time
from typing import Any, Dict, List, Tuple

import mujoco
import numpy as np
from scipy.optimize import differential_evolution

from controller_skills import (
    DEFAULT_LIBRARY_PATH,
    Phase1SkillController,
    ROOT,
    SIDES,
    body_yaw,
    wrap_angle,
)
from run_sim import closure_error
import search_skills as ss

PHASE2_LIBRARY_PATH = ROOT / "reference" / "skills_phase2.json"

_MODEL: mujoco.MjModel | None = None
_BODY_ID = -1
_BODY_GEOM = -1
_GROUND_GEOM = -1
_VIDS: List[int] = []
_FOOT_SETS: List[set] = []
_TIP_BODY_IDS: List[int] = []


def _init_worker() -> None:
    global _MODEL, _BODY_ID, _BODY_GEOM, _GROUND_GEOM, _VIDS, _FOOT_SETS, _TIP_BODY_IDS
    ss._init_worker()
    _MODEL = ss._MODEL
    _BODY_ID = ss._BODY_ID
    _BODY_GEOM = ss._BODY_GEOM
    _GROUND_GEOM = ss._GROUND_GEOM
    _VIDS = ss._VIDS
    _FOOT_SETS = ss._FOOT_SETS
    _TIP_BODY_IDS = [_MODEL.body(s + "_wheel_tip").id for s in SIDES]


def eval_gait_rich(spec: Dict[str, Any], seconds: float = 5.5, settle_s: float = 1.2) -> Dict[str, Any]:
    """Extended gait evaluator measuring foot lift heights, contact fractions, bounce, and air time."""
    if _MODEL is None:
        _init_worker()
    m = _MODEL
    d = mujoco.MjData(m)
    mujoco.mj_forward(m, d)
    lib = json.loads(DEFAULT_LIBRARY_PATH.read_text())
    lib["skills"]["_cand"] = spec
    ctrl = Phase1SkillController(m, library=lib)
    ctrl.set_command("kup", d)
    for _ in range(round(settle_s * 1000)):
        ctrl(d)
        mujoco.mj_step(m, d)
    mujoco.mj_forward(m, d)

    start_pos = d.qpos[:3].copy()
    start_yaw = body_yaw(d, _BODY_ID)
    fwd_axis = np.array([math.sin(start_yaw), -math.cos(start_yaw)])
    left_axis = np.array([math.cos(start_yaw), math.sin(start_yaw)])

    ctrl.set_command("_cand", d)
    max_v, max_tau, max_cl = 0.0, 0.0, 0.0
    min_up = 1.0
    body_hits = 0
    max_yaw_err = 0.0
    unwrapped_yaw = 0.0
    prev_yaw = start_yaw
    prev_xy = start_pos[:2].copy()
    body_fwd_m = 0.0
    body_lat_m = 0.0
    xy_radius = 0.0
    zs: List[float] = []
    pitches: List[float] = []
    max_tip_z = np.zeros(4)
    contacts = np.zeros(4, dtype=int)
    prev_active = np.zeros(4, dtype=bool)
    liftoffs = np.zeros(4, dtype=int)
    air_samples = 0
    samples = 0
    finite = True

    n_steps = round(seconds * 1000)
    for k in range(n_steps):
        ctrl(d)
        mujoco.mj_step(m, d)
        if not (np.isfinite(d.qpos).all() and np.isfinite(d.qvel).all()) or d.warning.number.sum() > 0:
            finite = False
            break
        max_v = max(max_v, float(np.max(np.abs(d.qvel[_VIDS]))))
        max_tau = max(max_tau, float(np.max(np.abs(d.actuator_force))))
        if k % 5 == 0:
            mujoco.mj_forward(m, d)
            max_cl = max(max_cl, closure_error(d))
            rot = d.xmat[_BODY_ID].reshape(3, 3)
            up = float(rot[2, 2])
            min_up = min(min_up, up)
            yaw = math.atan2(float(rot[1, 0]), float(rot[0, 0]))
            unwrapped_yaw += wrap_angle(yaw - prev_yaw)
            prev_yaw = yaw
            max_yaw_err = max(max_yaw_err, abs(wrap_angle(yaw - start_yaw)))

            cur_xy = d.qpos[:2].copy()
            dxy = cur_xy - prev_xy
            prev_xy = cur_xy
            body_fwd_m += float(dxy @ np.array([math.sin(yaw), -math.cos(yaw)]))
            body_lat_m += float(dxy @ np.array([math.cos(yaw), math.sin(yaw)]))
            xy_radius = max(xy_radius, float(np.linalg.norm(cur_xy - start_pos[:2])))

            g_ids = {c.geom2 if c.geom1 == _GROUND_GEOM else c.geom1 for c in d.contact if _GROUND_GEOM in (c.geom1, c.geom2)}
            if _BODY_GEOM in g_ids:
                body_hits += 1
            if up < 0.65:
                break
            if k >= 800:
                zs.append(float(d.qpos[2]))
                fwd_z = float(-rot[2, 1])
                pitches.append(math.degrees(math.asin(np.clip(fwd_z, -1.0, 1.0))))
                active = np.array([bool(fs & g_ids) for fs in _FOOT_SETS], dtype=bool)
                contacts += active
                liftoffs += (prev_active & ~active)
                prev_active = active
                if not g_ids:
                    air_samples += 1
                for j, bid_t in enumerate(_TIP_BODY_IDS):
                    max_tip_z[j] = max(max_tip_z[j], float(d.xpos[bid_t, 2]))
                samples += 1

    complete = finite and min_up >= 0.65 and k >= n_steps - 10
    dxy_tot = d.qpos[:2] - start_pos[:2]
    return {
        "complete": bool(complete),
        "forward_m": float(dxy_tot @ fwd_axis),
        "lateral_m": float(dxy_tot @ left_axis),
        "body_fwd_m": float(body_fwd_m),
        "body_lat_m": float(body_lat_m),
        "delta_yaw_deg": math.degrees(unwrapped_yaw),
        "yaw_rate_rad_s": float(unwrapped_yaw / seconds),
        "max_yaw_err_deg": math.degrees(max_yaw_err),
        "xy_radius_m": float(xy_radius),
        "mean_z_m": float(np.mean(zs)) if zs else float(d.qpos[2]),
        "z_std_m": float(np.std(zs)) if zs else 0.05,
        "pitch_ptp_deg": float(np.ptp(pitches)) if pitches else 0.0,
        "min_up": float(min_up),
        "body_hits": int(body_hits),
        "max_joint_speed": float(max_v),
        "max_torque": float(max_tau),
        "max_closure": float(max_cl),
        "liftoffs": liftoffs.tolist(),
        "contact_frac": (contacts / max(1, samples)).tolist(),
        "mean_tip_lift_mm": float(np.mean(max_tip_z) * 1000.0),
        "max_tip_lift_mm": float(np.max(max_tip_z) * 1000.0),
        "air_ms": int(air_samples * 5),
    }


def _pen(r: Dict[str, Any], speed_cap: float = 9.2, up_min: float = 0.84) -> float:
    p = 0.0
    if not r["complete"]:
        p += 12.0
    if r["body_hits"] > 0:
        p += 3.0 + 0.05 * r["body_hits"]
    if r["min_up"] < up_min:
        p += 15.0 * (up_min - r["min_up"])
    if r["max_joint_speed"] > speed_cap:
        p += 1.5 * (r["max_joint_speed"] - speed_cap) + (4.0 if r["max_joint_speed"] > 9.9 else 0.0)
    if r["max_torque"] > 0.245:
        p += 20.0 * (r["max_torque"] - 0.245)
    if r["max_closure"] > 0.0018:
        p += 2000.0 * (r["max_closure"] - 0.0018)
    return p


def _base_gait_dict(amps, biases, phases, hz, sweep, harm=0.0, slew=7.5) -> Dict[str, Any]:
    return {
        "kind": "gait",
        "amplitude_rad": [float(x) for x in amps],
        "bias_rad": [float(x) for x in biases],
        "phase_rad": [float(x) for x in phases],
        "frequency_hz": float(hz),
        "waveform": "cosine_duty" if abs(harm) < 0.05 else "harmonic",
        "sweep_fraction": float(sweep),
        "harmonic": float(harm),
        "ramp_seconds": 0.6,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "heading_ki": 0.0,
        "steering_limit": 0.15,
        "steering_profile": "bias",
        "max_target_speed_rad_s": float(slew),
    }


# 1. kpaceF: Ipsilateral pairing [0, pi, pi+off, off] (LF+LB vs RF+RB)
def _spec_kpaceF(p):
    af, ab, bf, bb, hz, sweep, off = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, math.pi, math.pi + off, off], hz, sweep, slew=7.5)

def _obj_kpaceF(p):
    r = eval_gait_rich(_spec_kpaceF(p), 5.5)
    v = r["forward_m"] / 5.5
    return -(30.0 * min(v, 0.10) - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - 15.0 * r["z_std_m"] - _pen(r))


# 2. kbdF: Bounding gait [0, off, pi, pi+off] (front pair vs back pair)
def _spec_kbdF(p):
    af, ab, bf, bb, hz, sweep, off = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, off, math.pi, math.pi + off], hz, sweep, slew=8.5)

def _obj_kbdF(p):
    r = eval_gait_rich(_spec_kbdF(p), 5.5)
    v = r["forward_m"] / 5.5
    # Reward fast forward bounding + lively pitch rhythm & foot lift
    sc = 32.0 * min(v, 0.14) + 0.04 * min(r["pitch_ptp_deg"], 20.0) + 0.04 * min(r["mean_tip_lift_mm"], 20.0)
    sc -= 2.0 * abs(r["lateral_m"]) + 0.07 * r["max_yaw_err_deg"] + _pen(r, speed_cap=9.4, up_min=0.80)
    return -sc


# 3. ktiptoeF: Tall high-posture walk (z >= 47mm)
def _spec_ktiptoeF(p):
    af, ab, bf, bb, hz, sweep, prb, plb = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, math.pi, prb, plb], hz, sweep, slew=7.0)

def _obj_ktiptoeF(p):
    r = eval_gait_rich(_spec_ktiptoeF(p), 5.5)
    v = r["forward_m"] / 5.5
    gate = float(np.clip((v - 0.020) / 0.030, 0.0, 1.0))
    z_mm = r["mean_z_m"] * 1000.0
    # Push mean_z clearly above 47.5 mm while walking briskly forward
    tall_bonus = gate * 0.45 * (z_mm - 44.0)
    sc = 24.0 * min(v, 0.075) + tall_bonus - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - 15.0 * r["z_std_m"] - _pen(r, speed_cap=9.0, up_min=0.90)
    if v < 0.030:
        sc -= 3.0 * (0.030 - v) / 0.030
    return -sc


# 4. kmarchF: High-lift stepping march
def _spec_kmarchF(p):
    af, ab, bf, bb, hz, sweep, prb, plb = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, math.pi, prb, plb], hz, sweep, slew=8.0)

def _obj_kmarchF(p):
    r = eval_gait_rich(_spec_kmarchF(p), 5.5)
    v = r["forward_m"] / 5.5
    gate = float(np.clip((v - 0.025) / 0.030, 0.0, 1.0))
    lift_bonus = gate * 0.25 * min(r["mean_tip_lift_mm"], 25.0)
    sc = 22.0 * min(v, 0.075) + lift_bonus - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - _pen(r, speed_cap=9.2, up_min=0.84)
    if min(r["liftoffs"]) < 4:
        sc -= 1.0
    return -sc


# 5. kdragWkF: Front legs pull strongly (af >= 0.35), rear legs drag low (ab <= 0.16)
def _spec_kdragWkF(p):
    af, ab, bf, bb, hz, sweep, prf, prb, harm = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, prf, prb, prb + math.pi], hz, sweep, harm=harm, slew=7.5)

def _obj_kdragWkF(p):
    r = eval_gait_rich(_spec_kdragWkF(p), 5.5)
    v = r["forward_m"] / 5.5
    sc = 36.0 * min(v, 0.09) - 2.0 * abs(r["lateral_m"]) - 0.06 * r["max_yaw_err_deg"] - _pen(r, speed_cap=9.2, up_min=0.84)
    return -sc


# 6. kslide: Ultra-smooth low-bounce forward skate/slide (high ground contact fraction)
def _spec_kslide(p):
    af, ab, bf, bb, hz, sweep, prf, prb, plb = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, prf, prb, plb], hz, sweep, slew=7.5)

def _obj_kslide(p):
    r = eval_gait_rich(_spec_kslide(p), 5.5)
    v = r["forward_m"] / 5.5
    gate = float(np.clip((v - 0.030) / 0.035, 0.0, 1.0))
    mean_cf = float(np.mean(r["contact_frac"]))
    # Smooth wheel-skimming slide: fast forward, tiny z_std, high contact fraction!
    sc = 30.0 * min(v, 0.10) + gate * (2.0 * mean_cf - 60.0 * r["z_std_m"]) - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - _pen(r, speed_cap=9.0, up_min=0.92)
    return -sc


# 7. kqFrontScoot: Front-pair synchronized scoot forward (LF+RF in phase, tiny rear motion)
def _spec_kqFrontScoot(p):
    af, ab, bf, bb, hz, sweep, p_rear = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, 0.0, p_rear, p_rear], hz, sweep, slew=8.0)

def _obj_kqFrontScoot(p):
    r = eval_gait_rich(_spec_kqFrontScoot(p), 5.5)
    v = r["forward_m"] / 5.5
    return -(34.0 * min(v, 0.10) - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - _pen(r, speed_cap=9.2, up_min=0.84))


# 8. kbackScoot: Rear-dominant synchronized/asymmetric scoot backward (ab >= 0.35, af <= 0.28)
def _spec_kbackScoot(p):
    af, ab, bf, bb, hz, sweep, p_rf, p_rb, p_lb, harm = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, p_rf, p_rb, p_lb], hz, sweep, harm=harm, slew=8.0)

def _obj_kbackScoot(p):
    r = eval_gait_rich(_spec_kbackScoot(p), 5.5)
    v = -r["forward_m"] / 5.5
    return -(38.0 * min(v, 0.10) - 2.0 * abs(r["lateral_m"]) - 0.06 * r["max_yaw_err_deg"] - _pen(r, speed_cap=9.2, up_min=0.84))


def _spec_ktriCatR(p):
    a0, a1, a2, a3, b0, b1, b2, b3, p1, p2, p3, hz, sweep = p
    return _base_gait_dict([a0, a1, a2, a3], [b0, b1, b2, b3], [0.0, p1, p2, p3], hz, sweep, slew=7.5)

def _obj_ktriCatR(p):
    r = eval_gait_rich(_spec_ktriCatR(p), 5.5)
    fwd = r["body_fwd_m"] / 5.5
    dyaw = -r["delta_yaw_deg"]
    sc = (
        28.0 * min(fwd, 0.085)
        + 0.06 * min(max(dyaw, 0.0), 95.0)
        - (4.0 if dyaw < 30.0 else 0.0)
        - (4.0 if fwd < 0.035 else 0.0)
        - _pen(r, speed_cap=9.0, up_min=0.88)
    )
    return -sc


# 9. ktriCatF: Tripod 3-leg-support smooth feline gait (staggered 3-beat contact >= 0.70)
def _spec_ktriCatF(p):
    af, ab, bf, bb, hz, sweep, p1, p2, p3 = p
    return _base_gait_dict([af, af, ab, ab], [bf, bf, bb, bb], [0.0, p1, p2, p3], hz, sweep, slew=7.5)

def _obj_ktriCatF(p):
    r = eval_gait_rich(_spec_ktriCatF(p), 5.5)
    v = r["forward_m"] / 5.5
    mean_cf = float(np.mean(r["contact_frac"]))
    gate = float(np.clip((v - 0.030) / 0.035, 0.0, 1.0))
    # Encourage ~75% duty cycle per leg (tripod support: ~3 legs on ground at any instant)
    tripod_bonus = gate * (1.8 - 4.0 * abs(mean_cf - 0.75))
    return -(28.0 * min(v, 0.09) + tripod_bonus - 2.0 * abs(r["lateral_m"]) - 0.07 * r["max_yaw_err_deg"] - 15.0 * r["z_std_m"] - _pen(r, speed_cap=9.0, up_min=0.88))


# 10. kvt2L: Ultra-tight precision pivot left (smaller xy_radius < 0.022 m, crisp moderate spin!)
def _spec_kvt2L(p):
    a0, a1, a2, a3, b0, b1, b2, b3, p1, p2, p3, hz, sweep = p
    return _base_gait_dict([a0, a1, a2, a3], [b0, b1, b2, b3], [0.0, p1, p2, p3], hz, sweep, slew=7.0)

def _obj_kvt2L(p):
    r = eval_gait_rich(_spec_kvt2L(p), 5.0)
    # Maximize yaw rate while keeping xy_radius strictly ultra-tight (< 2 cm!)
    sc = 6.0 * min(r["yaw_rate_rad_s"], 1.4) - 25.0 * max(0.0, r["xy_radius_m"] - 0.015) - _pen(r, speed_cap=9.0, up_min=0.90)
    return -sc

def _obj_kvt2R(p):
    r = eval_gait_rich(_spec_kvt2L(p), 5.0)
    sc = 6.0 * min(-r["yaw_rate_rad_s"], 1.4) - 25.0 * max(0.0, r["xy_radius_m"] - 0.015) - _pen(r, speed_cap=9.0, up_min=0.90)
    return -sc


def run_de(name: str, fn, bounds: List[Tuple[float, float]], workers: int, maxiter: int, popsize: int, seed: int) -> np.ndarray:
    t0 = time.monotonic()
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker) as pool:
        res = differential_evolution(
            fn, bounds, maxiter=maxiter, popsize=popsize, seed=seed,
            workers=pool.map, updating="deferred", polish=False, tol=0.005,
        )
    print(f"[DE {name}] done in {time.monotonic()-t0:.1f}s best_score={-res.fun:.3f}", flush=True)
    return res.x


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=22)
    parser.add_argument("--maxiter", type=int, default=18)
    parser.add_argument("--popsize", type=int, default=7)
    parser.add_argument("--only", nargs="*", default=None)
    parser.add_argument("--output", type=Path, default=PHASE2_LIBRARY_PATH)
    args = parser.parse_args()

    _init_worker()
    only = set(args.only) if args.only else None
    if only and args.output.exists():
        lib = json.loads(args.output.read_text())
    else:
        lib = json.loads(DEFAULT_LIBRARY_PATH.read_text())
        lib["version"] = 2

    def want(name: str) -> bool:
        return only is None or name in only

    if want("kpaceF"):
        print("=== 1. Searching kpaceF (Ipsilateral Pace) ===", flush=True)
        b = [(0.20, 0.62), (0.20, 0.62), (-0.65, 0.35), (-0.65, 0.35), (1.4, 3.0), (0.28, 0.72), (-0.20, 0.20)]
        x = run_de("kpaceF", _obj_kpaceF, b, args.workers, args.maxiter, args.popsize, 1101)
        spec = _spec_kpaceF(x)
        lib["skills"]["kpaceF"] = ss._calibrate_heading_hold(spec, "kpaceF", seconds=6.0)

    if want("kbdF"):
        print("=== 2. Searching kbdF (Fore-Aft Bound) ===", flush=True)
        b = [(0.25, 0.70), (0.25, 0.70), (-0.65, 0.40), (-0.65, 0.40), (2.0, 3.5), (0.28, 0.72), (-0.20, 0.20)]
        x = run_de("kbdF", _obj_kbdF, b, args.workers, args.maxiter, args.popsize, 1102)
        spec = _spec_kbdF(x)
        lib["skills"]["kbdF"] = ss._calibrate_heading_hold(spec, "kbdF", seconds=6.0)

    if want("ktiptoeF"):
        print("=== 3. Searching ktiptoeF (Tall Tip-Toe Walk) ===", flush=True)
        b = [(0.14, 0.42), (0.14, 0.45), (-0.70, 0.25), (-0.75, 0.15), (1.4, 2.8), (0.28, 0.72), (0.0, 2*math.pi), (0.0, 2*math.pi)]
        x = run_de("ktiptoeF", _obj_ktiptoeF, b, args.workers, args.maxiter, args.popsize, 1103)
        spec = _spec_ktiptoeF(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [ktiptoeF raw] fwd={r['forward_m']:+.3f}m z={r['mean_z_m']*1000:.1f}mm up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["ktiptoeF"] = ss._calibrate_heading_hold(spec, "ktiptoeF", seconds=6.0)

    if want("kmarchF"):
        print("=== 4. Searching kmarchF (High-Lift March) ===", flush=True)
        b = [(0.30, 0.68), (0.30, 0.68), (-0.65, 0.40), (-0.65, 0.40), (1.2, 2.4), (0.25, 0.75), (0.0, 2*math.pi), (0.0, 2*math.pi)]
        x = run_de("kmarchF", _obj_kmarchF, b, args.workers, args.maxiter, args.popsize, 1104)
        spec = _spec_kmarchF(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [kmarchF raw] fwd={r['forward_m']:+.3f}m lift={r['mean_tip_lift_mm']:.1f}mm max_lift={r['max_tip_lift_mm']:.1f}mm up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kmarchF"] = ss._calibrate_heading_hold(spec, "kmarchF", seconds=6.0)

    if want("kdragWkF"):
        print("=== 5. Searching kdragWkF (Front-Pull Drag Walk) ===", flush=True)
        b = [(0.35, 0.72), (0.02, 0.16), (-0.70, 0.50), (-0.85, 0.50), (1.2, 2.8), (0.25, 0.75), (0.0, 2*math.pi), (0.0, 2*math.pi), (-0.4, 0.4)]
        x = run_de("kdragWkF", _obj_kdragWkF, b, args.workers, args.maxiter, args.popsize, 1155)
        spec = _spec_kdragWkF(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [kdragWkF raw] fwd={r['forward_m']:+.3f}m z={r['mean_z_m']*1000:.1f}mm up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kdragWkF"] = ss._calibrate_heading_hold(spec, "kdragWkF", seconds=6.0)

    if want("kslide"):
        print("=== 6. Searching kslide (Smooth Wheel Slide) ===", flush=True)
        b = [(0.18, 0.55), (0.18, 0.55), (-0.65, 0.35), (-0.65, 0.35), (1.6, 3.0), (0.25, 0.75), (0.0, 2*math.pi), (0.0, 2*math.pi), (0.0, 2*math.pi)]
        x = run_de("kslide", _obj_kslide, b, args.workers, args.maxiter, args.popsize, 1106)
        spec = _spec_kslide(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [kslide raw] fwd={r['forward_m']:+.3f}m z_std={r['z_std_m']*1000:.2f}mm cf={np.mean(r['contact_frac']):.2f} up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kslide"] = ss._calibrate_heading_hold(spec, "kslide", seconds=6.0)

    if want("kqFrontScoot"):
        print("=== 7. Searching kqFrontScoot (Front-Pair Scoot Forward) ===", flush=True)
        b = [(0.25, 0.70), (0.02, 0.22), (-0.65, 0.45), (-0.65, 0.45), (1.4, 3.2), (0.25, 0.75), (0.0, 2*math.pi)]
        x = run_de("kqFrontScoot", _obj_kqFrontScoot, b, args.workers, args.maxiter, args.popsize, 1107)
        spec = _spec_kqFrontScoot(x)
        lib["skills"]["kqFrontScoot"] = ss._calibrate_heading_hold(spec, "kqFrontScoot", seconds=6.0)

    if want("kbackScoot"):
        print("=== 8. Searching kbackScoot (Rear-Dominant Scoot Backward) ===", flush=True)
        b = [(0.02, 0.28), (0.32, 0.72), (-0.70, 0.55), (-0.70, 0.55), (1.2, 3.0), (0.25, 0.75), (0.0, 2*math.pi), (0.0, 2*math.pi), (0.0, 2*math.pi), (-0.4, 0.4)]
        x = run_de("kbackScoot", _obj_kbackScoot, b, args.workers, args.maxiter, args.popsize, 1158)
        spec = _spec_kbackScoot(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [kbackScoot raw] fwd={r['forward_m']:+.3f}m up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kbackScoot"] = ss._calibrate_heading_hold(spec, "kbkF", seconds=6.0)

    if want("ktriCatR"):
        print("=== 9b. Searching ktriCatR (Tripod Walk Right) ===", flush=True)
        b = [
            (0.18, 0.58), (0.18, 0.58), (0.18, 0.58), (0.18, 0.58),
            (-0.65, 0.35), (-0.65, 0.35), (-0.65, 0.35), (-0.65, 0.35),
            (0.0, 2*math.pi), (0.0, 2*math.pi), (0.0, 2*math.pi),
            (1.3, 2.5), (0.25, 0.75),
        ]
        x = run_de("ktriCatR", _obj_ktriCatR, b, args.workers, args.maxiter, args.popsize, 1159)
        spec = _spec_ktriCatR(x)
        r = eval_gait_rich(spec, 6.0)
        print(f"  [ktriCatR] body_fwd={r['body_fwd_m']:+.3f}m dyaw={r['delta_yaw_deg']:+.1f}deg up={r['min_up']:.3f} dq={r['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["ktriCatR"] = spec

    if want("ktriCatF"):
        print("=== 9. Searching ktriCatF (Tripod Walk) & ktriCatL/R ===", flush=True)
        b = [(0.20, 0.55), (0.20, 0.58), (-0.65, 0.35), (-0.65, 0.35), (1.3, 2.5), (0.25, 0.75), (0.0, 2*math.pi), (0.0, 2*math.pi), (0.0, 2*math.pi)]
        x = run_de("ktriCatF", _obj_ktriCatF, b, args.workers, args.maxiter, args.popsize, 1109)
        spec = _spec_ktriCatF(x)
        lib["skills"]["ktriCatF"] = ss._calibrate_heading_hold(spec, "ktriCatF", seconds=6.0)
        lib["skills"]["ktriCatL"] = ss._calibrate_turn_arc(lib["skills"]["ktriCatF"], "ktriCatL", +1, expect_backward=False)
        lib["skills"]["ktriCatR"] = ss._calibrate_turn_arc(lib["skills"]["ktriCatF"], "ktriCatR", -1, expect_backward=False)

    if want("kvt2"):
        print("=== 10. Searching kvt2L & kvt2R (Ultra-Tight Pivot) ===", flush=True)
        b = [
            (0.15, 0.62), (0.15, 0.62), (0.15, 0.62), (0.15, 0.62),
            (-0.65, 0.65), (-0.65, 0.65), (-0.65, 0.65), (-0.65, 0.65),
            (0.0, 2*math.pi), (0.0, 2*math.pi), (0.0, 2*math.pi),
            (1.4, 3.0), (0.25, 0.75),
        ]
        xl = run_de("kvt2L", _obj_kvt2L, b, args.workers, args.maxiter, args.popsize, 1110)
        xr = run_de("kvt2R", _obj_kvt2R, b, args.workers, args.maxiter, args.popsize, 1111)
        s_l, s_r = _spec_kvt2L(xl), _spec_kvt2L(xr)
        rl, rr = eval_gait_rich(s_l, 6.0), eval_gait_rich(s_r, 6.0)
        print(f"  [kvt2L] dyaw={rl['delta_yaw_deg']:+.1f}deg rad={rl['xy_radius_m']*1000:.1f}mm up={rl['min_up']:.3f} dq={rl['max_joint_speed']:.2f}", flush=True)
        print(f"  [kvt2R] dyaw={rr['delta_yaw_deg']:+.1f}deg rad={rr['xy_radius_m']*1000:.1f}mm up={rr['min_up']:.3f} dq={rr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kvt2L"] = s_l
        lib["skills"]["kvt2R"] = s_r

    if want("choreo"):
        # 11. kqDance (rhythmic expressive dance: roll shimmy + pitch nod + paw tap + bounce + return)
        support = lib["support_u"]
        lib["skills"]["kqDance"] = {
            "kind": "keyframe",
            "low_posture": False,
            "slew_rad_s": 5.0,
            "keyframes": [
                {"duration_s": 0.35, "u_target": [-0.30, 0.50, 0.20, -0.60]},   # roll right + nod
                {"duration_s": 0.35, "u_target": [0.50, -0.30, -0.60, 0.20]},   # roll left
                {"duration_s": 0.30, "u_target": [-0.25, -0.25, 0.00, 0.00]},   # pitch up bounce
                {"duration_s": 0.30, "u_target": [0.55, 0.55, -0.65, -0.65]},   # pitch down bow
                {"duration_s": 0.32, "u_target": [1.10, -0.20, 0.10, 0.80]},    # left paw flourish!
                {"duration_s": 0.30, "u_target": [0.25, -0.20, 0.10, 0.80]},
                {"duration_s": 0.32, "u_target": [-0.20, 1.10, 0.80, 0.10]},    # right paw flourish!
                {"duration_s": 0.30, "u_target": [-0.20, 0.25, 0.80, 0.10]},
                {"duration_s": 0.32, "u_target": [-0.30, 0.50, 0.20, -0.60]},   # sway right
                {"duration_s": 0.32, "u_target": [0.50, -0.30, -0.60, 0.20]},   # sway left
                {"duration_s": 0.45, "u_target": support},
            ],
            "auto_return": "kup",
        }
        # 12. kglide (forward launch impulse -> wheel-roll glide posture -> smooth return)
        lib["skills"]["kglide"] = {
            "kind": "keyframe",
            "low_posture": False,
            "slew_rad_s": 7.5,
            "keyframes": [
                {"duration_s": 0.35, "u_target": [0.75, 0.75, 0.20, 0.20]},     # coil forward
                {"duration_s": 0.22, "u_target": [-0.65, -0.65, -0.95, -0.95]}, # kick backward -> launch forward!
                {"duration_s": 0.45, "u_target": [0.45, 0.45, -0.55, -0.55]},   # wheel-glide coast 1
                {"duration_s": 0.22, "u_target": [-0.65, -0.65, -0.95, -0.95]}, # second push kick
                {"duration_s": 0.55, "u_target": [0.50, 0.50, -0.60, -0.60]},   # long wheel coast
                {"duration_s": 0.45, "u_target": support},
            ],
            "auto_return": "kup",
        }

    lib["model_sha256"] = hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest()
    lib["note"] = "Phase-1 + Phase-2 Petoi Quaddle controller skills searched on unchanged local MuJoCo model; joint targets only."
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(lib, indent=2) + "\n")
    print(f"Saved Phase-1+2 skill library to {args.output}", flush=True)


if __name__ == "__main__":
    main()
