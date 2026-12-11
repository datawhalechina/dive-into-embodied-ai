"""Rigorous physical, functional, transition, and gamepad validation for Quaddle Phase-1 skills."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import mujoco
import numpy as np

from controller_skills import (
    DEFAULT_LIBRARY_PATH,
    Phase1SkillController,
    ROOT,
    SIDES,
    body_pitch_roll,
    body_yaw,
    load_skill_library,
    wrap_angle,
)
from evaluate_command_ppo import load_frozen_policy
from gamepad_mapper import (
    EYE_COLORS,
    EYE_MOODS,
    GamepadInput,
    PetoiGamepadMapper,
    remap_raw_q37_face_buttons,
)
from run_sim import closure_error


def test_gamepad_mapper() -> Dict[str, Any]:
    """Unit-test Petoi Q34B/Q37 gamepad semantics, macro recorder, and disconnect safety."""
    checks: Dict[str, bool] = {}

    # 1. Q37 raw swap
    checks["q37_swap"] = remap_raw_q37_face_buttons(True, False, True, False) == (False, True, False, True)

    gm = PetoiGamepadMapper("Q34B")
    t = 0.0

    # 2. Left stick 8 directions + center -> kup
    dir_expectations = [
        ((0.0, 0.9), "kwkF"),
        ((0.0, -0.9), "kbkF"),
        ((-0.9, 0.0), "kvtL"),
        ((0.9, 0.0), "kvtR"),
        ((-0.7, 0.7), "kwkL"),
        ((0.7, 0.7), "kwkR"),
        ((-0.7, -0.7), "kbkL"),
        ((0.7, -0.7), "kbkR"),
        ((0.0, 0.0), "kup"),
    ]
    ok_8 = True
    for (lx, ly), expected in dir_expectations:
        t += 0.1
        ev = gm.update(GamepadInput(lx=lx, ly=ly), t)
        if gm.active_token != expected or not any(e.token == expected for e in ev):
            ok_8 = False
    checks["lstick_8dir_and_center"] = ok_8

    # 3. Hold-before-stick combination priority + Copy shortcut
    t += 0.1
    gm.update(GamepadInput(y=True), t)
    t += 0.1
    gm.update(GamepadInput(y=True, ly=0.9), t)
    combo_ok = gm.active_token == "ktrF" and gm.last_combo_token == "ktrF"
    t += 0.1
    gm.update(GamepadInput(), t)  # release Y + stick -> must NOT fire single-click khi!
    combo_ok &= gm.active_token != "khi"
    t += 0.1
    gm.update(GamepadInput(a=True), t)
    t += 0.1
    gm.update(GamepadInput(a=True, dpad_x=-1), t)
    combo_ok &= gm.active_token == "ksideL" and gm.last_combo_token == "ksideL"
    t += 0.1
    gm.update(GamepadInput(), t)
    t += 0.1
    gm.update(GamepadInput(copy=True), t)
    combo_ok &= gm.active_token == "ksideL"
    t += 0.1
    gm.update(GamepadInput(), t)
    checks["combos_and_copy"] = combo_ok

    # 4. Single clicks & long presses (X=krest, Y=khi, B=calib, LB long=kpd, LB short=krc)
    click_ok = True
    for btn, expected, dur in [("x", "krest", 0.1), ("y", "khi", 0.1), ("b", "calib", 0.1), ("lb", "kpd", 0.75), ("lb", "krc", 0.15)]:
        t += 0.1
        gm.update(GamepadInput(**{btn: True}), t)
        t += dur
        gm.update(GamepadInput(), t)
        click_ok &= gm.active_token == expected
    checks["clicks_and_long_presses"] = click_ok

    # 5. LT + Right Stick screen colors, expressions, moods, and suppression of LT step-climb
    t += 0.1
    gm.update(GamepadInput(lt=True), t)
    colors_seen = []
    for _ in range(len(EYE_COLORS)):
        t += 0.1
        ev = gm.update(GamepadInput(lt=True, ry=0.8), t)
        colors_seen.extend(e.token for e in ev if e.source == "screen")
        t += 0.1
        gm.update(GamepadInput(lt=True, ry=0.0), t)
    t += 0.1
    ev_l = gm.update(GamepadInput(lt=True, rx=-0.8), t)
    t += 0.1
    ev_r = gm.update(GamepadInput(lt=True, rx=0.8), t)
    t += 0.1
    ev_c = gm.update(GamepadInput(lt=True, rx=0.0), t)
    moods_seen = []
    for _ in range(len(EYE_MOODS)):
        t += 0.1
        ev_d = gm.update(GamepadInput(lt=True, ry=-0.8), t)
        moods_seen.extend(e.token for e in ev_d if e.source == "screen")
        t += 0.1
        gm.update(GamepadInput(lt=True, ry=0.0), t)
    t += 0.1
    ev_rel = gm.update(GamepadInput(), t)  # release LT after screen use: must NOT trigger kqStep*
    checks["lt_screen_and_suppress"] = (
        len(colors_seen) == len(EYE_COLORS)
        and colors_seen[-1] == "vcb"
        and any(e.token == "veL" for e in ev_l)
        and any(e.token == "vel" for e in ev_r) and any(e.token == "veT" for e in ev_r)
        and any(e.token == "vet" for e in ev_c)
        and moods_seen == ["veP", "veH", "veS", "ves"]
        and not any(e.token in ("kqStep", "kqStepHalf") for e in ev_rel)
    )

    # 6. Right stick without LT -> body_pose -> center kup
    t += 0.1
    gm.update(GamepadInput(rx=0.6, ry=-0.5), t)
    bp_ok = gm.active_token == "body_pose" and abs(gm.active_body_pose[0] - 0.6) < 1e-6
    t += 0.1
    gm.update(GamepadInput(), t)
    bp_ok &= gm.active_token == "kup"
    checks["rstick_body_pose"] = bp_ok

    # 7. Program 48-step macro recording, timed playback, interruption & disconnect safety
    t += 0.1
    gm.update(GamepadInput(program=True), t)
    t += 1.05
    ev_rec = gm.update(GamepadInput(program=True), t)
    macro_ok = gm.macro_recording and any("[MACRO] recording" in e.token for e in ev_rec)
    t += 0.1
    gm.update(GamepadInput(), t)
    t += 0.2
    gm.update(GamepadInput(ly=0.9), t)       # kwkF
    t += 0.3
    gm.update(GamepadInput(lx=-0.9), t)      # kvtL
    t += 0.2
    gm.update(GamepadInput(), t)             # kup
    # Stop & save macro via short click
    t += 0.1
    gm.update(GamepadInput(program=True), t)
    t += 0.1
    gm.update(GamepadInput(), t)
    macro_ok &= (not gm.macro_recording) and [s.token for s in gm.macro_steps] == ["kwkF", "kvtL", "kup"]
    # Start playback via short click
    t += 0.1
    gm.update(GamepadInput(program=True), t)
    t += 0.1
    played = [e.token for e in gm.update(GamepadInput(), t) if e.source == "macro"]
    for _ in range(10):
        t += 0.1
        for e in gm.update(GamepadInput(), t):
            if e.source == "macro":
                played.append(e.token)
    macro_ok &= played == ["kwkF", "kvtL", "kup"]
    # Disconnect / Pair clears macro and emits kup
    t += 0.1
    ev_disc = gm.update(GamepadInput(pair=True), t)
    macro_ok &= (not gm.connected) and len(gm.macro_steps) == 0 and any(e.token == "kup" for e in ev_disc)
    checks["macro_and_disconnect"] = macro_ok

    return {"passed": all(checks.values()), "checks": checks}


def _check_phys_base(stats: Dict[str, Any]) -> Dict[str, bool]:
    return {
        "finite": bool(stats["finite"]),
        "monotonic_time": bool(stats["monotonic_time"]),
        "no_warnings": stats["warnings"] == 0,
        "no_external_forces": stats["ext_force_steps"] == 0,
        "loop_closure": stats["max_closure_m"] < 0.002,
        "torque_limit": stats["max_torque_Nm"] <= 0.245001,
        "joint_speed": stats["max_joint_speed_rad_s"] <= 10.0,
    }


def _run_sim_episode(
    model: mujoco.MjModel,
    library: Dict[str, Any],
    schedule: List[Tuple[float, str, Tuple[float, float]]],
    duration_s: float,
    residual_policy: Optional[Callable[[np.ndarray], np.ndarray]] = None,
    residual_scale: float = 0.18,
    settle_s: float = 1.2,
) -> Dict[str, Any]:
    d = mujoco.MjData(model)
    mujoco.mj_forward(model, d)
    ctrl = Phase1SkillController(model, library=library, residual_policy=residual_policy, residual_scale=residual_scale)
    ctrl.set_command("kup", d)

    body_id = model.body("body").id
    body_geom = model.geom("body_contact").id
    ground_geom = model.geom("ground").id
    vids = [model.jnt_dofadr[model.joint(s + "_thigh").id] for s in SIDES]
    foot_sets = [
        {i for i in range(model.ngeom) if (model.geom(i).name or "").startswith(s + "_wheel") and "_contact_" in (model.geom(i).name or "")}
        for s in SIDES
    ]

    for _ in range(round(settle_s * 1000)):
        ctrl(d)
        mujoco.mj_step(model, d)
    mujoco.mj_forward(model, d)

    t0 = float(d.time)
    start_pos = d.qpos[:3].copy()
    start_yaw = body_yaw(d, body_id)
    fwd_axis = np.array([math.sin(start_yaw), -math.cos(start_yaw)])
    left_axis = np.array([math.cos(start_yaw), math.sin(start_yaw)])

    sched_idx = 0
    finite, monotonic = True, True
    last_t = float(d.time)
    ext_force_steps = 0
    max_v, max_tau, max_cl = 0.0, 0.0, 0.0
    min_up = 1.0
    body_hits = 0
    unwrapped_yaw = 0.0
    prev_yaw = start_yaw
    max_yaw_err = 0.0
    xy_radius = 0.0
    body_fwd_m = 0.0
    body_lat_m = 0.0
    prev_xy = start_pos[:2].copy()
    zs, pitches, rolls, lf_zs, rf_zs = [], [], [], [], []
    liftoffs = np.zeros(4, dtype=int)
    prev_active = np.zeros(4, dtype=bool)
    snapshots: List[Dict[str, Any]] = []

    n_steps = round(duration_s * 1000)
    for k in range(n_steps):
        rel_t = float(d.time) - t0
        while sched_idx < len(schedule) and rel_t + 1e-9 >= schedule[sched_idx][0]:
            _, tok, bp = schedule[sched_idx]
            ctrl.set_command(tok, d, body_pose=bp)
            sched_idx += 1
        ctrl(d)
        mujoco.mj_step(model, d)
        finite &= bool(np.isfinite(d.qpos).all() and np.isfinite(d.qvel).all())
        monotonic &= bool(d.time > last_t)
        last_t = float(d.time)
        ext_force_steps += int(np.any(d.xfrc_applied) or np.any(d.qfrc_applied))
        max_v = max(max_v, float(np.max(np.abs(d.qvel[vids]))))
        max_tau = max(max_tau, float(np.max(np.abs(d.actuator_force))))
        if k % 5 == 0:
            mujoco.mj_forward(model, d)
            max_cl = max(max_cl, closure_error(d))
            rot = d.xmat[body_id].reshape(3, 3)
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

            g_ids = {c.geom2 if c.geom1 == ground_geom else c.geom1 for c in d.contact if ground_geom in (c.geom1, c.geom2)}
            bh = int(body_geom in g_ids)
            body_hits += bh
            active = np.array([bool(fs & g_ids) for fs in foot_sets], dtype=bool)
            liftoffs += (prev_active & ~active)
            prev_active = active

            p, r = body_pitch_roll(d, body_id)
            zs.append(float(d.qpos[2]))
            pitches.append(math.degrees(p))
            rolls.append(math.degrees(r))
            lf_zs.append(float(d.body("left_front_wheel_tip").xpos[2]))
            rf_zs.append(float(d.body("right_front_wheel_tip").xpos[2]))
            if k % 100 == 0:
                snapshots.append({
                    "t": round(rel_t, 2),
                    "token": ctrl.token,
                    "z": float(d.qpos[2]),
                    "up": up,
                    "pitch_deg": math.degrees(p),
                    "roll_deg": math.degrees(r),
                    "yaw_deg": math.degrees(unwrapped_yaw),
                    "speed": float(np.linalg.norm(d.qvel[:3])),
                    "body_hit": bh,
                    "q": [float(d.joint(s + "_thigh").qpos[0]) for s in SIDES],
                })

    mujoco.mj_forward(model, d)
    dxy_total = d.qpos[:2] - start_pos[:2]
    return {
        "finite": finite,
        "monotonic_time": monotonic,
        "warnings": int(d.warning.number.sum()),
        "ext_force_steps": ext_force_steps,
        "max_closure_m": round(max_cl, 6),
        "max_torque_Nm": round(max_tau, 5),
        "max_joint_speed_rad_s": round(max_v, 3),
        "min_upright": round(min_up, 4),
        "end_upright": round(float(d.xmat[body_id, 8]), 4),
        "end_z_m": round(float(d.qpos[2]), 4),
        "mean_z_m": round(float(np.mean(zs[len(zs)//5:])), 4),
        "end_speed_m_s": round(float(np.linalg.norm(d.qvel[:3])), 5),
        "body_hits": body_hits,
        "forward_m": round(float(dxy_total @ fwd_axis), 4),
        "lateral_m": round(float(dxy_total @ left_axis), 4),
        "body_fwd_m": round(body_fwd_m, 4),
        "body_lat_m": round(body_lat_m, 4),
        "delta_yaw_deg": round(math.degrees(unwrapped_yaw), 2),
        "max_yaw_err_deg": round(math.degrees(max_yaw_err), 2),
        "xy_radius_m": round(xy_radius, 4),
        "lf_max_z_m": round(max(lf_zs), 4),
        "rf_max_z_m": round(max(rf_zs), 4),
        "pitch_range_deg": [round(min(pitches), 2), round(max(pitches), 2)],
        "roll_range_deg": [round(min(rolls), 2), round(max(rolls), 2)],
        "liftoffs": liftoffs.tolist(),
        "end_q_rad": [round(float(d.joint(s + "_thigh").qpos[0]), 4) for s in SIDES],
        "snapshots": snapshots,
    }


def validate_all(
    library_path: Path,
    policy_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    model = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    library = load_skill_library(library_path)
    policy_fn, policy_meta = (load_frozen_policy(policy_dir) if policy_dir else (None, None))
    rscale = float(policy_meta["residual_scale_rad"]) if policy_meta else 0.18

    results: Dict[str, Any] = {}
    results["gamepad_mapper"] = test_gamepad_mapper()

    # --- Postures & Behaviors ---
    # 1. kup
    s = _run_sim_episode(model, library, [(0.0, "kup", (0.0, 0.0))], 3.0, policy_fn, rscale)
    c = {**_check_phys_base(s), "no_body_contact": s["body_hits"] == 0, "upright": s["min_upright"] > 0.95, "height": s["end_z_m"] > 0.042, "still": s["end_speed_m_s"] < 0.01}
    results["kup"] = {"passed": all(c.values()), "checks": c, "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # 2. calib -> kup (allow static gravity sag on PD servos with kp=0.15)
    s = _run_sim_episode(model, library, [(0.0, "calib", (0.0, 0.0)), (2.2, "kup", (0.0, 0.0))], 4.2, policy_fn, rscale)
    mid = [x for x in s["snapshots"] if 1.8 <= x["t"] <= 2.1][-1]
    c = {**_check_phys_base(s), "no_body_contact": s["body_hits"] == 0, "near_zero_joints": max(abs(q) for q in mid["q"]) < 0.20, "recovered_kup": s["end_upright"] > 0.95 and s["end_z_m"] > 0.042}
    results["calib"] = {"passed": all(c.values()), "checks": c, "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # 3. krest -> kup
    s = _run_sim_episode(model, library, [(0.0, "krest", (0.0, 0.0)), (2.5, "kup", (0.0, 0.0))], 5.0, policy_fn, rscale)
    mid = [x for x in s["snapshots"] if 2.0 <= x["t"] <= 2.4][-1]
    c = {**_check_phys_base(s), "lowered_z": mid["z"] < 0.034, "hold_still": mid["speed"] < 0.01, "recovered_kup": s["end_upright"] > 0.95 and s["end_z_m"] > 0.042 and s["snapshots"][-1]["body_hit"] == 0}
    results["krest"] = {"passed": all(c.values()), "checks": c, "hold_z_m": round(mid["z"], 4), "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # 4. kpd -> kup
    s = _run_sim_episode(model, library, [(0.0, "kpd", (0.0, 0.0)), (2.5, "kup", (0.0, 0.0))], 5.0, policy_fn, rscale)
    mid = [x for x in s["snapshots"] if 2.0 <= x["t"] <= 2.4][-1]
    c = {**_check_phys_base(s), "lowered_z": mid["z"] < 0.034, "dramatic_roll": abs(mid["roll_deg"]) > 18.0, "hold_still": mid["speed"] < 0.01, "recovered_kup": s["end_upright"] > 0.95 and s["end_z_m"] > 0.042 and s["snapshots"][-1]["body_hit"] == 0}
    results["kpd"] = {"passed": all(c.values()), "checks": c, "hold_z_m": round(mid["z"], 4), "hold_roll_deg": round(mid["roll_deg"], 2), "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # 5. khi (wave hi + auto-return to kup)
    s = _run_sim_episode(model, library, [(0.0, "khi", (0.0, 0.0))], 4.0, policy_fn, rscale)
    c = {**_check_phys_base(s), "no_body_contact": s["body_hits"] == 0, "lf_paw_lifted": s["lf_max_z_m"] >= 0.014, "rf_planted": s["rf_max_z_m"] < 0.012, "auto_returned_kup": s["end_upright"] > 0.95 and s["end_z_m"] > 0.042}
    results["khi"] = {"passed": all(c.values()), "checks": c, "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # 6. body_pose (4 cardinal directions + recovery)
    bp_sched = [
        (0.0, "body_pose", (0.0, 1.0)),
        (1.6, "body_pose", (0.0, -1.0)),
        (3.2, "body_pose", (-1.0, 0.0)),
        (4.8, "body_pose", (1.0, 0.0)),
        (6.4, "kup", (0.0, 0.0)),
    ]
    s = _run_sim_episode(model, library, bp_sched, 8.2, policy_fn, rscale)
    pitch_span = s["pitch_range_deg"][1] - s["pitch_range_deg"][0]
    roll_span = s["roll_range_deg"][1] - s["roll_range_deg"][0]
    c = {**_check_phys_base(s), "no_body_contact": s["body_hits"] == 0, "upright": s["min_upright"] > 0.85, "pitch_span": pitch_span >= 12.0, "roll_span": roll_span >= 20.0, "recovered_kup": s["end_upright"] > 0.95 and s["end_z_m"] > 0.042}
    results["body_pose"] = {"passed": all(c.values()), "checks": c, "pitch_span_deg": round(pitch_span, 2), "roll_span_deg": round(roll_span, 2), "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # --- Locomotion Gaits (6s each) ---
    gait_rules = {
        "kwkF": lambda r: {"progress": r["forward_m"] > 0.25, "heading": r["max_yaw_err_deg"] < 20.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kbkF": lambda r: {"progress_back": r["forward_m"] < -0.15, "heading": r["max_yaw_err_deg"] < 25.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kwkL": lambda r: {"progress": r["body_fwd_m"] > 0.12, "turn_left": r["delta_yaw_deg"] > 20.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kwkR": lambda r: {"progress": r["body_fwd_m"] > 0.12, "turn_right": r["delta_yaw_deg"] < -20.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kbkL": lambda r: {"progress_back": r["body_fwd_m"] < -0.10, "turn_left": r["delta_yaw_deg"] > 15.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kbkR": lambda r: {"progress_back": r["body_fwd_m"] < -0.10, "turn_right": r["delta_yaw_deg"] < -15.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kvtL": lambda r: {"spin_left": r["delta_yaw_deg"] > 80.0, "tight_radius": r["xy_radius_m"] < 0.12, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "kvtR": lambda r: {"spin_right": r["delta_yaw_deg"] < -80.0, "tight_radius": r["xy_radius_m"] < 0.12, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "kcrF": lambda r: {"progress": r["forward_m"] > 0.12, "low_profile": r["mean_z_m"] < 0.041, "heading": r["max_yaw_err_deg"] < 20.0, "upright": r["min_upright"] > 0.85, "no_body_contact": r["body_hits"] == 0},
        "kcrL": lambda r: {"progress": r["body_fwd_m"] > 0.08, "turn_left": r["delta_yaw_deg"] > 15.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "kcrR": lambda r: {"progress": r["body_fwd_m"] > 0.08, "turn_right": r["delta_yaw_deg"] < -15.0, "upright": r["min_upright"] > 0.84, "no_body_contact": r["body_hits"] == 0},
        "ktrF": lambda r: {"progress_fast": r["forward_m"] > 0.30, "heading": r["max_yaw_err_deg"] < 20.0, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "ktrL": lambda r: {"progress": r["body_fwd_m"] > 0.15, "turn_left": r["delta_yaw_deg"] > 20.0, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "ktrR": lambda r: {"progress": r["body_fwd_m"] > 0.15, "turn_right": r["delta_yaw_deg"] < -20.0, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "ksideL": lambda r: {"lateral_left": r["body_lat_m"] > 0.05, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
        "ksideR": lambda r: {"lateral_right": r["body_lat_m"] < -0.05, "upright": r["min_upright"] > 0.82, "no_body_contact": r["body_hits"] == 0},
    }
    for tok, rule_fn in gait_rules.items():
        if tok not in library["skills"]:
            results[tok] = {"passed": False, "error": "missing_in_library"}
            continue
        s = _run_sim_episode(model, library, [(0.0, tok, (0.0, 0.0))], 6.0, policy_fn, rscale)
        c = {**_check_phys_base(s), **rule_fn(s)}
        results[tok] = {"passed": all(c.values()), "checks": c, "metrics": {k: v for k, v in s.items() if k != "snapshots"}}

    # --- Cross-Skill Transition Sequences ---
    seq1 = [
        (0.0, "krest", (0.0, 0.0)),
        (2.2, "kup", (0.0, 0.0)),
        (4.0, "khi", (0.0, 0.0)),
        (8.0, "kpd", (0.0, 0.0)),
        (10.2, "kup", (0.0, 0.0)),
        (12.2, "kwkF", (0.0, 0.0)),
        (15.2, "kup", (0.0, 0.0)),
    ]
    s1 = _run_sim_episode(model, library, seq1, 17.0, policy_fn, rscale)
    c1 = {**_check_phys_base(s1), "upright_end": s1["end_upright"] > 0.95, "end_still": s1["end_speed_m_s"] < 0.015, "no_body_contact": s1["body_hits"] == 0}
    results["transition_postures_to_walk"] = {"passed": all(c1.values()), "checks": c1, "metrics": {k: v for k, v in s1.items() if k != "snapshots"}}

    seq2 = [
        (0.0, "kwkF", (0.0, 0.0)),
        (3.5, "kvtL", (0.0, 0.0)),
        (7.0, "kbkF", (0.0, 0.0)),
        (10.5, "ktrF", (0.0, 0.0)),
        (14.0, "kcrF", (0.0, 0.0)),
        (17.5, "ksideL", (0.0, 0.0)),
        (21.0, "kup", (0.0, 0.0)),
    ]
    s2 = _run_sim_episode(model, library, seq2, 23.0, policy_fn, rscale)
    c2 = {**_check_phys_base(s2), "no_body_contact": s2["body_hits"] == 0, "upright": s2["min_upright"] > 0.80, "end_still": s2["end_speed_m_s"] < 0.015}
    results["transition_locomotion_chain"] = {"passed": all(c2.values()), "checks": c2, "metrics": {k: v for k, v in s2.items() if k != "snapshots"}}

    passed_count = sum(1 for v in results.values() if v["passed"])
    return {
        "passed": passed_count == len(results),
        "passed_count": passed_count,
        "total_count": len(results),
        "policy_dir": str(policy_dir) if policy_dir else None,
        "model_sha256": hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest(),
        "library_sha256": hashlib.sha256(library_path.read_bytes()).hexdigest(),
        "results": results,
    }


def render_contact_sheet(library_path: Path, out_image: Path, policy_dir: Optional[Path] = None) -> None:
    """Render labeled MuJoCo snapshots of key Phase-1 skills into a single visual grid."""
    from PIL import Image, ImageDraw

    model = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    library = load_skill_library(library_path)
    policy_fn, policy_meta = (load_frozen_policy(policy_dir) if policy_dir else (None, None))
    rscale = float(policy_meta["residual_scale_rad"]) if policy_meta else 0.18

    tiles = [
        ("kup (Stand)", "kup", (0.0, 0.0), 1.5),
        ("krest (Rest)", "krest", (0.0, 0.0), 2.0),
        ("kpd (Play dead)", "kpd", (0.0, 0.0), 2.0),
        ("khi (Wave Hi)", "khi", (0.0, 0.0), 0.72),
        ("body_pose Up", "body_pose", (0.0, 1.0), 1.5),
        ("body_pose Roll L", "body_pose", (-1.0, 0.0), 1.5),
        ("kwkF (Walk Fwd)", "kwkF", (0.0, 0.0), 3.0),
        ("kbkF (Walk Back)", "kbkF", (0.0, 0.0), 3.0),
        ("kvtL (Spin Left)", "kvtL", (0.0, 0.0), 3.0),
        ("kcrF (Low Crawl)", "kcrF", (0.0, 0.0), 3.0),
        ("ktrF (Diag Trot)", "ktrF", (0.0, 0.0), 3.0),
        ("ksideL (Sideways)", "ksideL", (0.0, 0.0), 3.0),
    ]
    w, h = 360, 260
    renderer = mujoco.Renderer(model, height=h, width=w)
    cam = mujoco.MjvCamera()
    cam.distance, cam.azimuth, cam.elevation = 0.28, 138, -22
    opt = mujoco.MjvOption()
    opt.geomgroup[3] = 0
    opt.sitegroup[:] = 0

    imgs = []
    for label, tok, bp, sample_t in tiles:
        d = mujoco.MjData(model)
        mujoco.mj_forward(model, d)
        ctrl = Phase1SkillController(model, library=library, residual_policy=policy_fn, residual_scale=rscale)
        ctrl.set_command("kup", d)
        for _ in range(1000):
            ctrl(d); mujoco.mj_step(model, d)
        ctrl.set_command(tok, d, body_pose=bp)
        for _ in range(round(sample_t * 1000)):
            ctrl(d); mujoco.mj_step(model, d)
        mujoco.mj_forward(model, d)
        cam.lookat[:] = d.body("body").xpos
        renderer.update_scene(d, camera=cam, scene_option=opt)
        frame = Image.fromarray(renderer.render())
        draw = ImageDraw.Draw(frame)
        draw.rectangle([0, 0, w, 26], fill=(18, 22, 30))
        draw.text((8, 6), label, fill=(240, 245, 255))
        imgs.append(frame)
    renderer.close()

    cols, rows = 4, 3
    grid = Image.new("RGB", (cols * w, rows * h), (15, 18, 24))
    for i, im in enumerate(imgs):
        grid.paste(im, ((i % cols) * w, (i // cols) * h))
    out_image.parent.mkdir(parents=True, exist_ok=True)
    grid.save(out_image)
    print(f"Rendered contact sheet to {out_image}", flush=True)


def render_showcase_video(library_path: Path, out_mp4: Path, policy_dir: Optional[Path] = None) -> None:
    """Render a continuous multi-skill MuJoCo physics showcase video with HUD overlay."""
    from PIL import Image, ImageDraw
    import imageio.v2 as imageio

    model = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    library = load_skill_library(library_path)
    policy_fn, policy_meta = (load_frozen_policy(policy_dir) if policy_dir else (None, None))
    rscale = float(policy_meta["residual_scale_rad"]) if policy_meta else 0.12
    tag = "Hybrid PPO" if policy_fn is not None else "Parametric"

    schedule = [
        (0.0,  "kup",       (0.0, 0.0), "kup | Stand (Center)"),
        (1.2,  "krest",     (0.0, 0.0), "krest | Click X (Rest)"),
        (3.2,  "kup",       (0.0, 0.0), "kup | Stand Up"),
        (4.6,  "khi",       (0.0, 0.0), "khi | Click Y (Wave Hi)"),
        (8.0,  "kpd",       (0.0, 0.0), "kpd | Long LB (Play Dead)"),
        (10.0, "kup",       (0.0, 0.0), "kup | Recover"),
        (11.4, "body_pose", (0.0, 1.0), "body_pose | RStick Up (Pitch)"),
        (12.8, "body_pose", (-1.0, 0.0), "body_pose | RStick Left (Roll)"),
        (14.2, "kup",       (0.0, 0.0), "kup | Center"),
        (15.2, "kwkF",      (0.0, 0.0), "kwkF | LStick Up (Walk Fwd)"),
        (18.0, "kwkL",      (0.0, 0.0), "kwkL | LStick UL (Walk Left)"),
        (20.5, "kvtL",      (0.0, 0.0), "kvtL | LStick Left (Spin L)"),
        (23.0, "kbkF",      (0.0, 0.0), "kbkF | LStick Down (Walk Back)"),
        (25.8, "kcrF",      (0.0, 0.0), "kcrF | X+Up (Low Crawl)"),
        (28.5, "ktrF",      (0.0, 0.0), "ktrF | Y+Up (Diag Trot)"),
        (31.2, "ksideL",    (0.0, 0.0), "ksideL | A+PadL (Sideways L)"),
        (34.2, "ksideR",    (0.0, 0.0), "ksideR | A+PadR (Sideways R)"),
        (37.2, "kup",       (0.0, 0.0), "kup | Safe Stop"),
    ]
    total_s = 38.8
    d = mujoco.MjData(model)
    mujoco.mj_forward(model, d)
    ctrl = Phase1SkillController(model, library=library, residual_policy=policy_fn, residual_scale=rscale)
    ctrl.set_command("kup", d)
    for _ in range(1000):
        ctrl(d)
        mujoco.mj_step(model, d)
    mujoco.mj_forward(model, d)

    t0 = float(d.time)
    body_id = model.body("body").id
    renderer = mujoco.Renderer(model, height=480, width=640)
    cam = mujoco.MjvCamera()
    cam.distance, cam.azimuth, cam.elevation = 0.34, 138, -24
    opt = mujoco.MjvOption()
    opt.geomgroup[3] = 0
    opt.sitegroup[:] = 0

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    writer = imageio.get_writer(str(out_mp4), fps=25, macro_block_size=None)
    idx = 0
    cur_label = schedule[0][3]
    for step in range(round(total_s * 1000)):
        rt = float(d.time) - t0
        while idx < len(schedule) and rt + 1e-9 >= schedule[idx][0]:
            _, tok, bp, cur_label = schedule[idx]
            ctrl.set_command(tok, d, body_pose=bp)
            idx += 1
        ctrl(d)
        mujoco.mj_step(model, d)
        if step % 40 == 0:
            mujoco.mj_forward(model, d)
            cam.lookat[:] = d.body("body").xpos
            renderer.update_scene(d, camera=cam, scene_option=opt)
            im = Image.fromarray(renderer.render())
            dr = ImageDraw.Draw(im)
            dr.rectangle([0, 0, 640, 36], fill=(16, 20, 28))
            spd = float(np.linalg.norm(d.qvel[:2]))
            yaw_d = math.degrees(body_yaw(d, body_id))
            dr.text((12, 10), f"{cur_label}  |  t={rt:4.1f}s  z={d.qpos[2]*1000:4.1f}mm  v={spd:.2f}m/s  yaw={yaw_d:+5.0f}deg  [{tag}]", fill=(240, 246, 255))
            writer.append_data(np.asarray(im))
    writer.close()
    renderer.close()
    print(f"Rendered showcase video to {out_mp4} ({out_mp4.stat().st_size / 1024:.0f} KB)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", type=Path, default=DEFAULT_LIBRARY_PATH)
    parser.add_argument("--policy", type=Path, default=None, help="Optional trained command PPO directory")
    parser.add_argument("--output", type=Path, default=ROOT / "outputs" / "phase1_validation.json")
    parser.add_argument("--render", type=Path, default=None, help="Optional contact sheet PNG path")
    parser.add_argument("--video", type=Path, default=None, help="Optional showcase MP4 path")
    args = parser.parse_args()

    report = validate_all(args.library, args.policy)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(f"=== Phase-1 Validation: {report['passed_count']}/{report['total_count']} passed ===", flush=True)
    for name, item in report["results"].items():
        status = "PASS" if item["passed"] else "FAIL"
        m = item.get("metrics", {})
        extra = ""
        if "forward_m" in m:
            extra = f"fwd={m['forward_m']:+.3f}m lat={m['body_lat_m']:+.3f}m dyaw={m['delta_yaw_deg']:+.1f}deg z={m['mean_z_m']*1000:.1f}mm up={m['min_upright']:.3f} dq={m['max_joint_speed_rad_s']:.2f}"
        failed_keys = [k for k, v in item.get("checks", {}).items() if not v]
        fail_str = f" FAILED={failed_keys}" if failed_keys else ""
        print(f"  [{status}] {name:28s} {extra}{fail_str}", flush=True)
    if args.render:
        render_contact_sheet(args.library, args.render, args.policy)
    if args.video:
        render_showcase_video(args.library, args.video, args.policy)
    raise SystemExit(0 if report["passed"] else 1)


if __name__ == "__main__":
    main()
