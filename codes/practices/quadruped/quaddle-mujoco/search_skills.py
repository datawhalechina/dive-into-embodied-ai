"""Parallel evolutionary search for Phase-1 Petoi Quaddle skills in MuJoCo.

Searches physically valid, joint-only parameters (no external forces, no base
state edits) on the unchanged models/scene.xml and writes reference/skills_phase1.json.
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
    ACTUATOR_SIGNS,
    DEFAULT_LIBRARY_PATH,
    Phase1SkillController,
    ROOT,
    SIDES,
    body_pitch_roll,
    body_yaw,
    build_default_skill_library,
    wrap_angle,
)
from run_sim import closure_error

_MODEL: mujoco.MjModel | None = None
_BODY_ID: int = -1
_BODY_GEOM: int = -1
_GROUND_GEOM: int = -1
_VIDS: List[int] = []
_FOOT_SETS: List[set] = []


def _init_worker() -> None:
    global _MODEL, _BODY_ID, _BODY_GEOM, _GROUND_GEOM, _VIDS, _FOOT_SETS
    _MODEL = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    _BODY_ID = _MODEL.body("body").id
    _BODY_GEOM = _MODEL.geom("body_contact").id
    _GROUND_GEOM = _MODEL.geom("ground").id
    _VIDS = [_MODEL.jnt_dofadr[_MODEL.joint(s + "_thigh").id] for s in SIDES]
    _FOOT_SETS = [
        {i for i in range(_MODEL.ngeom) if (_MODEL.geom(i).name or "").startswith(s + "_wheel") and "_contact_" in (_MODEL.geom(i).name or "")}
        for s in SIDES
    ]


def _ensure_worker() -> None:
    if _MODEL is None:
        _init_worker()


def _mirror_gait(spec: Dict[str, Any]) -> Dict[str, Any]:
    """Mirror a gait left <-> right: [LF, RF, RB, LB] -> [RF, LF, LB, RB]."""
    perm = [1, 0, 3, 2]
    out = json.loads(json.dumps(spec))
    for key in ("amplitude_rad", "bias_rad", "phase_rad"):
        vals = out[key]
        out[key] = [vals[i] for i in perm]
    if "target_yaw_rate_rad_s" in out:
        out["target_yaw_rate_rad_s"] = -float(out["target_yaw_rate_rad_s"])
    return out


def eval_gait_spec(spec: Dict[str, Any], seconds: float = 6.0, settle_s: float = 1.2) -> Dict[str, Any]:
    """Simulate a single gait spec from standing and measure full physical metrics."""
    _ensure_worker()
    m = _MODEL
    d = mujoco.MjData(m)
    mujoco.mj_forward(m, d)
    lib = build_default_skill_library()
    lib["skills"]["_cand"] = spec
    ctrl = Phase1SkillController(m, library=lib)
    ctrl.set_command("kup", d)
    for _ in range(round(settle_s * 1000)):
        ctrl(d)
        mujoco.mj_step(m, d)
    mujoco.mj_forward(m, d)

    start_pos = d.qpos[:3].copy()
    start_yaw = body_yaw(d, _BODY_ID)
    # Start-frame unit axes in world XY: forward = (-sin(yaw), -cos(yaw))? Wait:
    # At yaw=0: body X=(1,0,0) [left], body -Y=(0,-1,0) [forward].
    # General yaw: body X=(cos y, sin y, 0), body -Y=(sin y, -cos y, 0).
    fwd_axis = np.array([math.sin(start_yaw), -math.cos(start_yaw)])
    left_axis = np.array([math.cos(start_yaw), math.sin(start_yaw)])

    ctrl.set_command("_cand", d)
    max_v = 0.0
    max_tau = 0.0
    max_cl = 0.0
    min_up = 1.0
    body_hits = 0
    max_yaw_err = 0.0
    unwrapped_yaw = 0.0
    prev_yaw = start_yaw
    zs: List[float] = []
    xy_radius = 0.0
    contacts = np.zeros(4, dtype=int)
    prev_active = np.zeros(4, dtype=bool)
    liftoffs = np.zeros(4, dtype=int)
    samples = 0
    finite = True
    diag_mismatch_sum = 0.0
    body_fwd_dist = 0.0
    body_lat_dist = 0.0
    prev_xy = start_pos[:2].copy()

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
            dyaw = wrap_angle(yaw - prev_yaw)
            unwrapped_yaw += dyaw
            prev_yaw = yaw
            max_yaw_err = max(max_yaw_err, abs(wrap_angle(yaw - start_yaw)))

            cur_xy = d.qpos[:2].copy()
            dxy = cur_xy - prev_xy
            prev_xy = cur_xy
            cur_fwd = np.array([math.sin(yaw), -math.cos(yaw)])
            cur_left = np.array([math.cos(yaw), math.sin(yaw)])
            body_fwd_dist += float(dxy @ cur_fwd)
            body_lat_dist += float(dxy @ cur_left)
            xy_radius = max(xy_radius, float(np.linalg.norm(cur_xy - start_pos[:2])))

            g_ids = {c.geom2 if c.geom1 == _GROUND_GEOM else c.geom1 for c in d.contact if _GROUND_GEOM in (c.geom1, c.geom2)}
            if _BODY_GEOM in g_ids:
                body_hits += 1
            if up < 0.65:
                break
            if k >= 800:
                zs.append(float(d.qpos[2]))
                active = np.array([bool(fs & g_ids) for fs in _FOOT_SETS], dtype=bool)
                contacts += active
                liftoffs += (prev_active & ~active)
                prev_active = active
                diag_mismatch_sum += 0.5 * (abs(int(active[0]) - int(active[2])) + abs(int(active[1]) - int(active[3])))
                samples += 1

    complete = finite and min_up >= 0.65 and k >= n_steps - 10
    dxy_total = d.qpos[:2] - start_pos[:2]
    fwd_m = float(dxy_total @ fwd_axis)
    lat_m = float(dxy_total @ left_axis)
    mean_z = float(np.mean(zs)) if zs else float(d.qpos[2])
    z_std = float(np.std(zs)) if zs else 0.05
    return {
        "complete": bool(complete),
        "finite": bool(finite),
        "forward_m": fwd_m,
        "lateral_m": lat_m,
        "body_fwd_m": float(body_fwd_dist),
        "body_lat_m": float(body_lat_dist),
        "delta_yaw_rad": float(unwrapped_yaw),
        "delta_yaw_deg": math.degrees(unwrapped_yaw),
        "yaw_rate_rad_s": float(unwrapped_yaw / seconds),
        "max_yaw_err_deg": math.degrees(max_yaw_err),
        "xy_radius_m": float(xy_radius),
        "mean_z_m": mean_z,
        "z_std_m": z_std,
        "min_up": float(min_up),
        "body_hits": int(body_hits),
        "max_joint_speed": float(max_v),
        "max_torque": float(max_tau),
        "max_closure": float(max_cl),
        "liftoffs": liftoffs.tolist(),
        "contact_frac": (contacts / max(1, samples)).tolist(),
        "diag_mismatch": float(diag_mismatch_sum / max(1, samples)),
    }


def _common_penalty(r: Dict[str, Any], speed_cap: float = 9.2) -> float:
    pen = 0.0
    if not r["complete"]:
        pen += 12.0
    if r["body_hits"] > 0:
        pen += 3.0 + 0.05 * r["body_hits"]
    if r["min_up"] < 0.85:
        pen += 15.0 * (0.85 - r["min_up"])
    if r["max_joint_speed"] > speed_cap:
        pen += 1.5 * (r["max_joint_speed"] - speed_cap) + (4.0 if r["max_joint_speed"] > 9.9 else 0.0)
    if r["max_torque"] > 0.245:
        pen += 20.0 * (r["max_torque"] - 0.245)
    if r["max_closure"] > 0.0018:
        pen += 2000.0 * (r["max_closure"] - 0.0018)
    pen += 25.0 * r["z_std_m"]
    return pen


# --- 1. Backward walk (kbkF) ---
def _spec_kbkF(p: np.ndarray) -> Dict[str, Any]:
    af, ab, bf, bb, hz, sweep, prf, prb, plb, harm = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [af, af, ab, ab],
        "bias_rad": [bf, bf, bb, bb],
        "phase_rad": [0.0, prf, prb, plb],
        "frequency_hz": hz,
        "waveform": "cosine_duty" if abs(harm) < 0.05 else "harmonic",
        "sweep_fraction": sweep,
        "harmonic": harm,
        "ramp_seconds": 0.6,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.25,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 6.5,
    }


def _obj_kbkF(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_kbkF(p), seconds=5.5)
    back_speed = -r["forward_m"] / 5.5
    score = 22.0 * min(back_speed, 0.09) - 2.0 * abs(r["lateral_m"]) - 0.08 * r["max_yaw_err_deg"] - _common_penalty(r)
    # Encourage actual backward progress along body -fwd too
    score += 6.0 * min(-r["body_fwd_m"] / 5.5, 0.09)
    if min(r["liftoffs"]) < 2:
        score -= 0.5
    return -score


# --- 2. In-place / tight-radius Spin Left (kvtL) ---
def _spec_kvtL(p: np.ndarray) -> Dict[str, Any]:
    a0, a1, a2, a3, b0, b1, b2, b3, p1, p2, p3, hz, sweep = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [a0, a1, a2, a3],
        "bias_rad": [b0, b1, b2, b3],
        "phase_rad": [0.0, p1, p2, p3],
        "frequency_hz": hz,
        "waveform": "cosine_duty",
        "sweep_fraction": sweep,
        "harmonic": 0.0,
        "ramp_seconds": 0.5,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.0,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 6.5,
    }


def _obj_kvtL(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_kvtL(p), seconds=5.0)
    # Reward positive CCW yaw rate (+Z), keep XY drift tight!
    yaw_rate = r["yaw_rate_rad_s"]
    score = 6.0 * min(yaw_rate, 1.0) - 6.0 * max(0.0, r["xy_radius_m"] - 0.03) - _common_penalty(r)
    return -score


# --- 3. Low-profile Crawl (kcrF) ---
def _spec_kcrF(p: np.ndarray) -> Dict[str, Any]:
    af, ab, bf, bb, hz, sweep, prb, plb = [float(x) for x in p]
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
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.25,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 5.5,
    }


def _obj_kcrF(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_kcrF(p), seconds=5.5)
    fwd_speed = r["forward_m"] / 5.5
    # Require genuine forward crawl speed BEFORE rewarding low crouch height!
    z_mm = r["mean_z_m"] * 1000.0
    progress_gate = float(np.clip((fwd_speed - 0.015) / 0.030, 0.0, 1.0))
    height_bonus = progress_gate * max(0.0, 2.5 - 0.18 * abs(z_mm - 35.0))
    if z_mm > 39.0:
        height_bonus -= 1.2 * (z_mm - 39.0) / 5.0
    score = (
        32.0 * min(fwd_speed, 0.060)
        + height_bonus
        - 2.0 * abs(r["lateral_m"])
        - 0.06 * r["max_yaw_err_deg"]
        - _common_penalty(r, speed_cap=8.5)
    )
    if fwd_speed < 0.025:
        score -= 4.0 * (0.025 - fwd_speed) / 0.025
    return -score


# --- 4. Diagonal Trot (ktrF) ---
def _spec_ktrF(p: np.ndarray) -> Dict[str, Any]:
    af, ab, bf, bb, hz, sweep, diag_off = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [af, af, ab, ab],
        "bias_rad": [bf, bf, bb, bb],
        "phase_rad": [0.0, math.pi, diag_off, math.pi + diag_off],
        "frequency_hz": hz,
        "waveform": "cosine_duty",
        "sweep_fraction": sweep,
        "harmonic": 0.0,
        "ramp_seconds": 0.6,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.25,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 8.5,
    }


def _obj_ktrF(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_ktrF(p), seconds=5.5)
    fwd_speed = r["forward_m"] / 5.5
    score = (
        36.0 * min(fwd_speed, 0.16)
        - 0.25 * r["diag_mismatch"]
        - 1.8 * abs(r["lateral_m"])
        - 0.06 * r["max_yaw_err_deg"]
        - _common_penalty(r, speed_cap=9.4)
    )
    if min(r["liftoffs"]) < 3:
        score -= 0.4
    return -score


# --- 5. Sideways Left (ksideL, +X body lateral) ---
def _spec_ksideL(p: np.ndarray) -> Dict[str, Any]:
    a0, a1, a2, a3, b0, b1, b2, b3, p1, p2, p3, hz, sweep, harm = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [a0, a1, a2, a3],
        "bias_rad": [b0, b1, b2, b3],
        "phase_rad": [0.0, p1, p2, p3],
        "frequency_hz": hz,
        "waveform": "cosine_duty" if abs(harm) < 0.05 else "harmonic",
        "sweep_fraction": sweep,
        "harmonic": harm,
        "ramp_seconds": 0.4,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.0,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 8.5,
    }


def _obj_ksideL(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_ksideL(p), seconds=5.5)
    lat_speed = r["body_lat_m"] / 5.5
    world_lat_speed = r["lateral_m"] / 5.5
    # Do NOT kill mid-cycle yaw rocking; penalize only net yaw drift & forward drift!
    score = (
        45.0 * min(lat_speed, 0.10)
        + 25.0 * min(world_lat_speed, 0.10)
        - 4.0 * abs(r["forward_m"] / 5.5)
        - 0.03 * abs(r["delta_yaw_deg"])
        - 0.02 * max(0.0, r["max_yaw_err_deg"] - 25.0)
        - _common_penalty(r, speed_cap=9.4)
    )
    return -score


def _obj_ksideR(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_ksideL(p), seconds=5.5)
    lat_speed = -r["body_lat_m"] / 5.5
    world_lat_speed = -r["lateral_m"] / 5.5
    score = (
        45.0 * min(lat_speed, 0.10)
        + 25.0 * min(world_lat_speed, 0.10)
        - 4.0 * abs(r["forward_m"] / 5.5)
        - 0.03 * abs(r["delta_yaw_deg"])
        - 0.02 * max(0.0, r["max_yaw_err_deg"] - 25.0)
        - _common_penalty(r, speed_cap=9.2)
    )
    return -score


def _spec_ktr_turn(p: np.ndarray) -> Dict[str, Any]:
    a0, a1, a2, a3, b0, b1, b2, b3, hz, sweep, diag_off = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [a0, a1, a2, a3],
        "bias_rad": [b0, b1, b2, b3],
        "phase_rad": [0.0, math.pi, diag_off, math.pi + diag_off],
        "frequency_hz": hz,
        "waveform": "cosine_duty",
        "sweep_fraction": sweep,
        "harmonic": 0.0,
        "ramp_seconds": 0.6,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "steering_limit": 0.0,
        "steering_profile": "amplitude",
        "max_target_speed_rad_s": 8.0,
    }


def _obj_ktrL(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_ktr_turn(p), seconds=5.5)
    fwd_speed = r["body_fwd_m"] / 5.5
    dyaw = r["delta_yaw_deg"]
    # Want brisk forward diagonal trot + clean left turn (+25..+95 deg)
    score = (
        28.0 * min(fwd_speed, 0.10)
        + 0.05 * min(max(dyaw, -10.0), 90.0)
        - (3.0 if dyaw < 22.0 else 0.0)
        - (3.0 if fwd_speed < 0.035 else 0.0)
        - _common_penalty(r, speed_cap=9.2)
    )
    return -score


def _obj_ktrR(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_ktr_turn(p), seconds=5.5)
    fwd_speed = r["body_fwd_m"] / 5.5
    dyaw = -r["delta_yaw_deg"]
    score = (
        28.0 * min(fwd_speed, 0.10)
        + 0.05 * min(max(dyaw, -10.0), 90.0)
        - (3.0 if dyaw < 22.0 else 0.0)
        - (3.0 if fwd_speed < 0.035 else 0.0)
        - _common_penalty(r, speed_cap=9.2)
    )
    return -score


def _spec_kwkL(p: np.ndarray) -> Dict[str, Any]:
    a0, a1, a2, a3, b0, b1, b2, b3, p1, p2, p3, hz, sweep = [float(x) for x in p]
    return {
        "kind": "gait",
        "amplitude_rad": [a0, a1, a2, a3],
        "bias_rad": [b0, b1, b2, b3],
        "phase_rad": [0.0, p1, p2, p3],
        "frequency_hz": hz,
        "waveform": "cosine_duty",
        "sweep_fraction": sweep,
        "harmonic": 0.0,
        "ramp_seconds": 0.6,
        "heading_mode": "none",
        "heading_kp": 0.0,
        "heading_kd": 0.0,
        "heading_ki": 0.0,
        "steering_limit": 0.0,
        "steering_profile": "bias",
        "max_target_speed_rad_s": 6.5,
    }


def _obj_kwkL(p: np.ndarray) -> float:
    r = eval_gait_spec(_spec_kwkL(p), seconds=5.5)
    fwd = r["body_fwd_m"] / 5.5
    dyaw = r["delta_yaw_deg"]
    sc = (
        28.0 * min(fwd, 0.085)
        + 0.06 * min(max(dyaw, 0.0), 100.0)
        - 0.03 * max(0.0, dyaw - 120.0)
        - (4.0 if dyaw < 45.0 else 0.0)
        - (4.0 if fwd < 0.040 else 0.0)
        - _common_penalty(r, speed_cap=8.8)
    )
    return -sc


def _calibrate_heading_hold(spec: Dict[str, Any], name: str, seconds: float = 8.0) -> Dict[str, Any]:
    """Screen heading-hold feedback sign and gain on a discovered straight gait."""
    best_spec = json.loads(json.dumps(spec))
    best_eval = eval_gait_spec(best_spec, seconds=seconds)
    best_score = -1e9
    for profile in ("amplitude", "bias"):
        for sign in (1.0, -1.0):
            for kp in (0.0, 0.15, 0.30, 0.55):
                cand = json.loads(json.dumps(spec))
                cand["heading_mode"] = "hold" if kp > 0 else "none"
                cand["heading_kp"] = kp
                cand["heading_kd"] = 0.03 if kp > 0 else 0.0
                cand["heading_ki"] = 0.05 if kp > 0 else 0.0
                cand["steering_profile"] = profile
                cand["steering_sign"] = sign
                cand["steering_limit"] = 0.20 if profile == "amplitude" else 0.12
                r = eval_gait_spec(cand, seconds=seconds)
                if not r["complete"] or r["body_hits"] > 0 or r["max_joint_speed"] > 9.6:
                    continue
                prog = -r["forward_m"] if name == "kbkF" else r["forward_m"]
                sc = 10.0 * prog - 0.15 * r["max_yaw_err_deg"] - 2.0 * abs(r["lateral_m"]) - 0.3 * max(0.0, r["max_joint_speed"] - 8.8)
                if sc > best_score:
                    best_score = sc
                    best_spec = cand
                    best_eval = r
    print(f"  [calibrate {name}] prog={best_eval['forward_m']:+.3f}m lat={best_eval['lateral_m']:+.3f}m yaw_max={best_eval['max_yaw_err_deg']:.1f}deg dq={best_eval['max_joint_speed']:.2f} profile={best_spec['steering_profile']} sign={best_spec.get('steering_sign',1)} kp={best_spec['heading_kp']}", flush=True)
    return best_spec


def _calibrate_turn_arc(base_spec: Dict[str, Any], name: str, direction: int, expect_backward: bool = False) -> Dict[str, Any]:
    """Create a verified left (+1) or right (-1) turning-arc gait from a straight gait."""
    best_spec = None
    best_score = -1e9
    best_eval = None
    # Try differential bias/amplitude offsets and target_yaw_rate
    for mode in ("bias_asym", "amp_asym", "closed_loop"):
        for delta in (0.08, 0.14, 0.20, 0.28, 0.36):
            cand = json.loads(json.dumps(base_spec))
            cand["heading_mode"] = "none"
            cand["heading_kp"] = 0.0
            cand["heading_kd"] = 0.0
            cand["heading_ki"] = 0.0
            if mode == "bias_asym":
                # Left legs indices 0,3; Right legs indices 1,2
                for idx in (0, 3):
                    cand["bias_rad"][idx] = float(np.clip(cand["bias_rad"][idx] + direction * delta, -0.95, 0.95))
                for idx in (1, 2):
                    cand["bias_rad"][idx] = float(np.clip(cand["bias_rad"][idx] - direction * delta, -0.95, 0.95))
            elif mode == "amp_asym":
                # Increase outer side amplitude, decrease inner side amplitude
                for idx in (0, 3):
                    cand["amplitude_rad"][idx] = float(np.clip(cand["amplitude_rad"][idx] * (1.0 - direction * delta), 0.08, 0.70))
                for idx in (1, 2):
                    cand["amplitude_rad"][idx] = float(np.clip(cand["amplitude_rad"][idx] * (1.0 + direction * delta), 0.08, 0.70))
            else:
                cand["heading_mode"] = "turn_rate"
                cand["target_yaw_rate_rad_s"] = 0.25 * direction
                cand["heading_kp"] = max(0.35, float(base_spec.get("heading_kp", 0.35)))
                cand["heading_kd"] = 0.03
                cand["heading_ki"] = 0.15
                cand["steering_limit"] = 0.30 if cand.get("steering_profile", "amplitude") == "amplitude" else 0.18
            r = eval_gait_spec(cand, seconds=6.0)
            if not r["complete"] or r["body_hits"] > 0 or r["min_up"] < 0.84 or r["max_joint_speed"] > 9.5:
                continue
            signed_yaw = direction * r["delta_yaw_deg"]
            prog = -r["body_fwd_m"] if expect_backward else r["body_fwd_m"]
            # Want solid turning (30-110 deg in 6s) AND solid forward/backward motion (>0.15 m)
            if signed_yaw < 15.0 or prog < 0.10:
                continue
            sc = 0.08 * min(signed_yaw, 110.0) + 6.0 * min(prog, 0.50) - 0.5 * max(0.0, r["max_joint_speed"] - 8.8) - 20.0 * r["z_std_m"]
            if sc > best_score:
                best_score = sc
                best_spec = cand
                best_eval = r
    if best_spec is None:
        # Fallback: try opposite sign on amp_asym / bias_asym
        for mode in ("bias_asym", "amp_asym"):
            for delta in (-0.12, -0.22, -0.32):
                cand = json.loads(json.dumps(base_spec))
                cand["heading_mode"] = "none"
                cand["heading_kp"] = 0.0
                if mode == "bias_asym":
                    for idx in (0, 3):
                        cand["bias_rad"][idx] = float(np.clip(cand["bias_rad"][idx] + direction * delta, -0.95, 0.95))
                    for idx in (1, 2):
                        cand["bias_rad"][idx] = float(np.clip(cand["bias_rad"][idx] - direction * delta, -0.95, 0.95))
                else:
                    for idx in (0, 3):
                        cand["amplitude_rad"][idx] = float(np.clip(cand["amplitude_rad"][idx] * (1.0 - direction * delta), 0.08, 0.70))
                    for idx in (1, 2):
                        cand["amplitude_rad"][idx] = float(np.clip(cand["amplitude_rad"][idx] * (1.0 + direction * delta), 0.08, 0.70))
                r = eval_gait_spec(cand, seconds=6.0)
                if not r["complete"] or r["body_hits"] > 0 or r["min_up"] < 0.84 or r["max_joint_speed"] > 9.5:
                    continue
                signed_yaw = direction * r["delta_yaw_deg"]
                prog = -r["body_fwd_m"] if expect_backward else r["body_fwd_m"]
                if signed_yaw > 10.0 and prog > 0.08:
                    sc = 0.08 * min(signed_yaw, 110.0) + 6.0 * min(prog, 0.50)
                    if sc > best_score:
                        best_score = sc
                        best_spec = cand
                        best_eval = r
    if best_spec is None:
        best_spec = json.loads(json.dumps(base_spec))
        best_eval = eval_gait_spec(best_spec, seconds=6.0)
    print(f"  [turn {name}] body_fwd={best_eval['body_fwd_m']:+.3f}m dyaw={best_eval['delta_yaw_deg']:+.1f}deg min_up={best_eval['min_up']:.3f} dq={best_eval['max_joint_speed']:.2f}", flush=True)
    return best_spec


def _optimize_hi() -> Dict[str, Any]:
    """Optimize khi (wave hi) for high paw lift + clean 3 waves + 100% upright recovery."""
    _ensure_worker()
    m = _MODEL
    best_cfg = None
    best_score = -1e9
    best_info = None
    # Grid search safe tripod weight shifts that lift LF high without locking on the rear
    for rf in (-0.35, -0.20, -0.05):
        for rb in (-0.15, 0.00, 0.12):
            for lb in (0.45, 0.65, 0.85, 1.00):
                for lf_hi in (1.15, 1.18):
                    for lf_lo in (0.15, 0.35):
                        kfs = [
                            {"duration_s": 0.40, "u_target": [0.35, rf, rb, lb]},
                            {"duration_s": 0.28, "u_target": [lf_hi, rf, rb, lb]},
                            {"duration_s": 0.24, "u_target": [lf_lo, rf, rb, lb]},
                            {"duration_s": 0.24, "u_target": [lf_hi, rf, rb, lb]},
                            {"duration_s": 0.24, "u_target": [lf_lo, rf, rb, lb]},
                            {"duration_s": 0.24, "u_target": [lf_hi, rf, rb, lb]},
                            {"duration_s": 0.45, "u_target": [0.20, 0.20, -0.40, -0.40]},
                        ]
                        lib = build_default_skill_library()
                        lib["skills"]["khi"]["keyframes"] = kfs
                        lib["skills"]["khi"]["slew_rad_s"] = 5.5
                        d = mujoco.MjData(m)
                        mujoco.mj_forward(m, d)
                        ctrl = Phase1SkillController(m, library=lib)
                        ctrl.set_command("kup", d)
                        for _ in range(1000):
                            ctrl(d); mujoco.mj_step(m, d)
                        ctrl.set_command("khi", d)
                        lf_z, rf_z = [], []
                        max_v = 0.0
                        min_up = 1.0
                        bh = 0
                        total_s = sum(x["duration_s"] for x in kfs)
                        for k in range(int((total_s + 1.0) * 1000)):
                            ctrl(d); mujoco.mj_step(m, d)
                            max_v = max(max_v, float(np.max(np.abs(d.qvel[_VIDS]))))
                            if k % 5 == 0:
                                mujoco.mj_forward(m, d)
                                up = float(d.xmat[_BODY_ID, 8])
                                min_up = min(min_up, up)
                                if any(_BODY_GEOM in (c.geom1, c.geom2) and _GROUND_GEOM in (c.geom1, c.geom2) for c in d.contact):
                                    bh += 1
                                if k < int((total_s - 0.45) * 1000):
                                    lf_z.append(float(d.body("left_front_wheel_tip").xpos[2]))
                                    rf_z.append(float(d.body("right_front_wheel_tip").xpos[2]))
                        mujoco.mj_forward(m, d)
                        end_up = float(d.xmat[_BODY_ID, 8])
                        if bh > 0 or end_up < 0.97 or max_v > 9.4:
                            continue
                        lf_max_mm = max(lf_z) * 1000.0
                        rf_max_mm = max(rf_z) * 1000.0
                        # Want high LF lift while RF stays planted!
                        sc = lf_max_mm - 0.8 * max(0.0, rf_max_mm - 4.0) - 0.5 * max(0.0, max_v - 8.0)
                        if sc > best_score:
                            best_score = sc
                            best_cfg = lib["skills"]["khi"]
                            best_info = (lf_max_mm, rf_max_mm, min_up, end_up, max_v, rf, rb, lb)
    print(f"  [khi] lf_max={best_info[0]:.1f}mm rf_max={best_info[1]:.1f}mm min_up={best_info[2]:.3f} end_up={best_info[3]:.3f} dq={best_info[4]:.2f} params={best_info[5:]}", flush=True)
    return best_cfg


def run_de(name: str, obj_fn, bounds: List[Tuple[float, float]], workers: int, maxiter: int, popsize: int, seed: int) -> np.ndarray:
    t0 = time.monotonic()
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker) as pool:
        res = differential_evolution(
            obj_fn,
            bounds,
            maxiter=maxiter,
            popsize=popsize,
            seed=seed,
            workers=pool.map,
            updating="deferred",
            polish=False,
            tol=0.005,
        )
    print(f"[DE {name}] done in {time.monotonic()-t0:.1f}s best_score={-res.fun:.3f}", flush=True)
    return res.x


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=16)
    parser.add_argument("--maxiter", type=int, default=22)
    parser.add_argument("--popsize", type=int, default=8)
    parser.add_argument("--only", nargs="*", default=None, help="Subset of stages: khi kwkF kbkF kvtL kcrF ktrF ksideL")
    parser.add_argument("--output", type=Path, default=DEFAULT_LIBRARY_PATH)
    args = parser.parse_args()

    _init_worker()
    only = set(args.only) if args.only else None
    if only and args.output.exists():
        lib = json.loads(args.output.read_text())
    else:
        lib = build_default_skill_library()
        lib["skills"]["krest"] = {
            "kind": "posture",
            "u_target": [1.15, 1.15, -1.05, -1.05],
            "slew_rad_s": 2.4,
            "low_posture": True,
        }
        lib["skills"]["kpd"] = {
            "kind": "posture",
            "u_target": [1.18, -0.50, -0.95, 1.18],
            "slew_rad_s": 2.8,
            "low_posture": True,
        }
        lib["skills"]["body_pose"] = {
            "kind": "body_pose",
            "base_u": [0.10, 0.10, -0.30, -0.30],
            "pitch_front_gain": -0.36,
            "pitch_back_gain": 0.28,
            "roll_left_gain": -0.45,
            "roll_right_gain": 0.45,
            "slew_rad_s": 3.5,
            "low_posture": False,
        }

    def want(tag: str) -> bool:
        return only is None or tag in only

    if want("khi"):
        print("=== 1. Optimizing khi (Wave Hi) ===", flush=True)
        lib["skills"]["khi"] = _optimize_hi()

    if want("kwkF"):
        print("=== 2. Calibrating kwkF & kwkL/kwkR ===", flush=True)
        lib["skills"]["kwkF"] = _calibrate_heading_hold(lib["skills"]["kwkF"], "kwkF")
        lib["skills"]["kwkL"] = _calibrate_turn_arc(lib["skills"]["kwkF"], "kwkL", +1, expect_backward=False)
        lib["skills"]["kwkR"] = _calibrate_turn_arc(lib["skills"]["kwkF"], "kwkR", -1, expect_backward=False)

    if want("kbkF"):
        print("=== 3. Searching kbkF (Walk Backward) ===", flush=True)
        b_bk = [
            (0.15, 0.65), (0.15, 0.65),
            (-0.65, 0.65), (-0.65, 0.65),
            (1.0, 2.8), (0.25, 0.75),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi), (0.0, 2 * math.pi),
            (-0.35, 0.35),
        ]
        x_bk = run_de("kbkF", _obj_kbkF, b_bk, args.workers, args.maxiter, args.popsize, seed=101)
        kbkF_raw = _spec_kbkF(x_bk)
        r_bk = eval_gait_spec(kbkF_raw, seconds=8.0)
        print(f"  [kbkF raw] fwd={r_bk['forward_m']:+.3f}m lat={r_bk['lateral_m']:+.3f}m yaw_max={r_bk['max_yaw_err_deg']:.1f}deg min_up={r_bk['min_up']:.3f} bh={r_bk['body_hits']} dq={r_bk['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kbkF"] = _calibrate_heading_hold(kbkF_raw, "kbkF")
        lib["skills"]["kbkL"] = _calibrate_turn_arc(lib["skills"]["kbkF"], "kbkL", +1, expect_backward=True)
        lib["skills"]["kbkR"] = _calibrate_turn_arc(lib["skills"]["kbkF"], "kbkR", -1, expect_backward=True)

    if want("kvtL"):
        print("=== 4. Searching kvtL (In-Place Spin Left) & mirroring kvtR ===", flush=True)
        b_vt = [
            (0.10, 0.65), (0.10, 0.65), (0.10, 0.65), (0.10, 0.65),
            (-0.65, 0.65), (-0.65, 0.65), (-0.65, 0.65), (-0.65, 0.65),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi), (0.0, 2 * math.pi),
            (1.2, 3.0), (0.25, 0.75),
        ]
        x_vt = run_de("kvtL", _obj_kvtL, b_vt, args.workers, args.maxiter + 4, args.popsize, seed=202)
        kvtL = _spec_kvtL(x_vt)
        kvtR = _mirror_gait(kvtL)
        r_vtl = eval_gait_spec(kvtL, seconds=6.0)
        r_vtr = eval_gait_spec(kvtR, seconds=6.0)
        print(f"  [kvtL] dyaw={r_vtl['delta_yaw_deg']:+.1f}deg ({r_vtl['yaw_rate_rad_s']:+.2f}rad/s) rad={r_vtl['xy_radius_m']:.3f}m up={r_vtl['min_up']:.3f} bh={r_vtl['body_hits']} dq={r_vtl['max_joint_speed']:.2f}", flush=True)
        print(f"  [kvtR] dyaw={r_vtr['delta_yaw_deg']:+.1f}deg ({r_vtr['yaw_rate_rad_s']:+.2f}rad/s) rad={r_vtr['xy_radius_m']:.3f}m up={r_vtr['min_up']:.3f} bh={r_vtr['body_hits']} dq={r_vtr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kvtL"] = kvtL
        lib["skills"]["kvtR"] = kvtR

    if want("kcrF"):
        print("=== 5. Searching kcrF (Low-Profile Crawl) & kcrL/kcrR ===", flush=True)
        b_cr = [
            (0.20, 0.55), (0.20, 0.58),
            (-0.75, 0.70), (-0.75, 0.70),
            (0.9, 1.8), (0.25, 0.75),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi),
        ]
        x_cr = run_de("kcrF", _obj_kcrF, b_cr, args.workers, args.maxiter, args.popsize, seed=304)
        kcrF_raw = _spec_kcrF(x_cr)
        r_cr = eval_gait_spec(kcrF_raw, seconds=6.0)
        print(f"  [kcrF raw] fwd={r_cr['forward_m']:+.3f}m z={r_cr['mean_z_m']*1000:.1f}mm yaw_max={r_cr['max_yaw_err_deg']:.1f}deg up={r_cr['min_up']:.3f} bh={r_cr['body_hits']} dq={r_cr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kcrF"] = _calibrate_heading_hold(kcrF_raw, "kcrF")
        lib["skills"]["kcrL"] = _calibrate_turn_arc(lib["skills"]["kcrF"], "kcrL", +1, expect_backward=False)
        lib["skills"]["kcrR"] = _calibrate_turn_arc(lib["skills"]["kcrF"], "kcrR", -1, expect_backward=False)

    if want("ktrF"):
        print("=== 6. Searching ktrF (Diagonal Trot) & ktrL/ktrR ===", flush=True)
        b_tr = [
            (0.20, 0.72), (0.20, 0.72),
            (-0.75, 0.65), (-0.75, 0.50),
            (2.2, 3.6), (0.25, 0.75),
            (-0.35, 0.35),
        ]
        x_tr = run_de("ktrF", _obj_ktrF, b_tr, args.workers, args.maxiter + 4, args.popsize, seed=405)
        ktrF_raw = _spec_ktrF(x_tr)
        r_tr = eval_gait_spec(ktrF_raw, seconds=6.0)
        print(f"  [ktrF raw] fwd={r_tr['forward_m']:+.3f}m ({r_tr['forward_m']/6:.3f}m/s) diag_err={r_tr['diag_mismatch']:.2f} yaw_max={r_tr['max_yaw_err_deg']:.1f}deg up={r_tr['min_up']:.3f} bh={r_tr['body_hits']} dq={r_tr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["ktrF"] = _calibrate_heading_hold(ktrF_raw, "ktrF")
        lib["skills"]["ktrL"] = _calibrate_turn_arc(lib["skills"]["ktrF"], "ktrL", +1, expect_backward=False)
        lib["skills"]["ktrR"] = _calibrate_turn_arc(lib["skills"]["ktrF"], "ktrR", -1, expect_backward=False)

    if want("ksideL"):
        print("=== 7. Searching ksideL (Sideways Left) & mirroring ksideR ===", flush=True)
        b_sd = [
            (0.15, 0.70), (0.15, 0.70), (0.15, 0.70), (0.15, 0.70),
            (-0.75, 0.75), (-0.75, 0.75), (-0.75, 0.75), (-0.75, 0.75),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi), (0.0, 2 * math.pi),
            (1.2, 3.4), (0.25, 0.75), (-0.45, 0.45),
        ]
        x_sd = run_de("ksideL", _obj_ksideL, b_sd, args.workers, args.maxiter + 6, args.popsize, seed=506)
        ksideL = _spec_ksideL(x_sd)
        ksideR = _mirror_gait(ksideL)
        r_sl = eval_gait_spec(ksideL, seconds=6.0)
        r_sr = eval_gait_spec(ksideR, seconds=6.0)
        print(f"  [ksideL] lat={r_sl['lateral_m']:+.3f}m body_lat={r_sl['body_lat_m']:+.3f}m fwd={r_sl['forward_m']:+.3f}m dyaw={r_sl['delta_yaw_deg']:+.1f}deg up={r_sl['min_up']:.3f} bh={r_sl['body_hits']} dq={r_sl['max_joint_speed']:.2f}", flush=True)
        print(f"  [ksideR] lat={r_sr['lateral_m']:+.3f}m body_lat={r_sr['body_lat_m']:+.3f}m fwd={r_sr['forward_m']:+.3f}m dyaw={r_sr['delta_yaw_deg']:+.1f}deg up={r_sr['min_up']:.3f} bh={r_sr['body_hits']} dq={r_sr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["ksideL"] = ksideL
        lib["skills"]["ksideR"] = ksideR

    if want("ksideR"):
        print("=== 8. Searching ksideR independently (Sideways Right) ===", flush=True)
        b_sd = [
            (0.15, 0.70), (0.15, 0.70), (0.15, 0.70), (0.15, 0.70),
            (-0.75, 0.75), (-0.75, 0.75), (-0.75, 0.75), (-0.75, 0.75),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi), (0.0, 2 * math.pi),
            (1.2, 3.4), (0.25, 0.75), (-0.45, 0.45),
        ]
        x_sr = run_de("ksideR", _obj_ksideR, b_sd, args.workers, args.maxiter + 4, args.popsize, seed=606)
        ksideR = _spec_ksideL(x_sr)
        r_sr = eval_gait_spec(ksideR, seconds=6.0)
        print(f"  [ksideR] lat={r_sr['lateral_m']:+.3f}m body_lat={r_sr['body_lat_m']:+.3f}m fwd={r_sr['forward_m']:+.3f}m dyaw={r_sr['delta_yaw_deg']:+.1f}deg up={r_sr['min_up']:.3f} bh={r_sr['body_hits']} dq={r_sr['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["ksideR"] = ksideR

    if want("ktrL") or want("ktrR"):
        b_tt = [
            (0.20, 0.68), (0.20, 0.68), (0.18, 0.68), (0.18, 0.68),
            (-0.70, 0.60), (-0.70, 0.60), (-0.70, 0.50), (-0.70, 0.50),
            (2.0, 3.4), (0.25, 0.75), (-0.35, 0.35),
        ]
        if want("ktrL"):
            print("=== 9. Searching ktrL (Diagonal Trot Left) ===", flush=True)
            x_tl = run_de("ktrL", _obj_ktrL, b_tt, args.workers, args.maxiter, args.popsize, seed=707)
            ktrL = _spec_ktr_turn(x_tl)
            r_tl = eval_gait_spec(ktrL, seconds=6.0)
            print(f"  [ktrL] body_fwd={r_tl['body_fwd_m']:+.3f}m dyaw={r_tl['delta_yaw_deg']:+.1f}deg up={r_tl['min_up']:.3f} bh={r_tl['body_hits']} dq={r_tl['max_joint_speed']:.2f}", flush=True)
            lib["skills"]["ktrL"] = ktrL
        if want("ktrR"):
            print("=== 10. Searching ktrR (Diagonal Trot Right) ===", flush=True)
            x_trr = run_de("ktrR", _obj_ktrR, b_tt, args.workers, args.maxiter, args.popsize, seed=808)
            ktrR = _spec_ktr_turn(x_trr)
            r_trr = eval_gait_spec(ktrR, seconds=6.0)
            print(f"  [ktrR] body_fwd={r_trr['body_fwd_m']:+.3f}m dyaw={r_trr['delta_yaw_deg']:+.1f}deg up={r_trr['min_up']:.3f} bh={r_trr['body_hits']} dq={r_trr['max_joint_speed']:.2f}", flush=True)
            lib["skills"]["ktrR"] = ktrR

    if want("kwkL"):
        print("=== 11. Searching symmetric brisk kwkL (Walk Forward-Left) ===", flush=True)
        b_wl = [
            (0.20, 0.60), (0.20, 0.60), (0.20, 0.60), (0.20, 0.60),
            (-0.65, 0.25), (-0.65, 0.25), (-0.65, 0.25), (-0.65, 0.25),
            (0.0, 2 * math.pi), (0.0, 2 * math.pi), (0.0, 2 * math.pi),
            (1.5, 2.3), (0.30, 0.72),
        ]
        x_wl = run_de("kwkL", _obj_kwkL, b_wl, args.workers, args.maxiter, args.popsize, seed=909)
        kwkL = _spec_kwkL(x_wl)
        r_wl = eval_gait_spec(kwkL, seconds=6.0)
        print(f"  [kwkL] body_fwd={r_wl['body_fwd_m']:+.3f}m dyaw={r_wl['delta_yaw_deg']:+.1f}deg wz={r_wl['yaw_rate_rad_s']:+.2f} up={r_wl['min_up']:.3f} bh={r_wl['body_hits']} dq={r_wl['max_joint_speed']:.2f}", flush=True)
        lib["skills"]["kwkL"] = kwkL

    lib["model_sha256"] = hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest()
    lib["note"] = "Phase-1 Petoi Quaddle controller skills searched on unchanged local MuJoCo model; joint targets only."
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(lib, indent=2) + "\n")
    print(f"Saved Phase-1 skill library to {args.output}", flush=True)


if __name__ == "__main__":
    main()
