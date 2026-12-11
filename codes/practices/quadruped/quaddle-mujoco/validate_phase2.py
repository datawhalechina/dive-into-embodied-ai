"""Comprehensive Phase-2 physical, functional, recovery, acrobatic, and stair validation."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import mujoco
import numpy as np

from controller_skills import (
    ACTUATOR_SIGNS,
    PHASE2_LIBRARY_PATH,
    Phase1SkillController,
    ROOT,
    SIDES,
    body_pitch_roll,
    body_yaw,
    load_skill_library,
)
from evaluate_command_ppo import load_frozen_policy
from run_sim import closure_error
from scenarios import load_scene
from search_acrobatics_phase2 import eval_keyframe_skill
from search_skills_phase2 import eval_gait_rich
from search_stairs_phase2 import _make_stairs_scene, eval_on_stairs
from train_stairs_ppo import STAIRS_BENCHMARK, eval_stairs_policy


def validate_krc_multifault(library: Dict[str, Any]) -> Dict[str, Any]:
    """Validate closed-loop IMU-aware recovery (krc) across 5 reachable fault states + supine boundary."""
    m = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    bid = m.body("body").id
    bg = m.geom("body_contact").id
    gr = m.geom("ground").id
    vids = [m.jnt_dofadr[m.joint(s + "_thigh").id] for s in SIDES]

    def run_fault(name: str, setup_fn) -> Dict[str, Any]:
        d = mujoco.MjData(m)
        mujoco.mj_forward(m, d)
        setup_fn(m, d)
        mujoco.mj_forward(m, d)
        start_up = float(d.xmat[bid, 8])
        start_z = float(d.qpos[2])
        p0, r0 = body_pitch_roll(d, bid)

        ctrl = Phase1SkillController(m, library=library)
        ctrl.reset_state(d.ctrl)
        ctrl.set_command("krc", d)
        status_init = ctrl.recovery_status
        max_v, max_tau, max_cl = 0.0, 0.0, 0.0
        bh_end = 0
        for k in range(2400):
            ctrl(d)
            mujoco.mj_step(m, d)
            max_v = max(max_v, float(np.max(np.abs(d.qvel[vids]))))
            max_tau = max(max_tau, float(np.max(np.abs(d.actuator_force))))
            if k % 5 == 0:
                mujoco.mj_forward(m, d)
                max_cl = max(max_cl, closure_error(d))
                if k >= 1800 and any(bg in (c.geom1, c.geom2) and gr in (c.geom1, c.geom2) for c in d.contact):
                    bh_end += 1
        mujoco.mj_forward(m, d)
        end_up = float(d.xmat[bid, 8])
        end_z = float(d.qpos[2])
        recovered = end_up > 0.95 and end_z > 0.042 and bh_end == 0 and max_v <= 10.0 and max_cl < 0.002 and max_tau <= 0.245001
        return {
            "fault": name,
            "status_init": status_init,
            "status_end": ctrl.recovery_status,
            "start_up": round(start_up, 3),
            "start_z_mm": round(start_z * 1000, 1),
            "start_pitch_deg": round(math.degrees(p0), 1),
            "start_roll_deg": round(math.degrees(r0), 1),
            "end_up": round(end_up, 3),
            "end_z_mm": round(end_z * 1000, 1),
            "bh_end": bh_end,
            "max_dq": round(max_v, 2),
            "max_closure_mm": round(max_cl * 1000, 2),
            "recovered": bool(recovered),
        }

    def setup_belly_flat(m, d):
        cur = d.ctrl.copy()
        tgt = ACTUATOR_SIGNS * np.array([1.15, 1.15, 1.15, 1.15])
        for _ in range(1200):
            cur += np.clip(tgt - cur, -3.0 * 0.001, 3.0 * 0.001)
            d.ctrl[:] = cur; mujoco.mj_step(m, d)

    def setup_krest(m, d):
        c = Phase1SkillController(m, library=library); c.set_command("krest", d)
        for _ in range(1800): c(d); mujoco.mj_step(m, d)

    def setup_kpd(m, d):
        c = Phase1SkillController(m, library=library); c.set_command("kpd", d)
        for _ in range(1800): c(d); mujoco.mj_step(m, d)

    def setup_nose_down(m, d):
        a = math.radians(-65.0) / 2.0
        d.qpos[2] = 0.055; d.qpos[3:7] = [math.cos(a), math.sin(a), 0.0, 0.0]
        for _ in range(300): mujoco.mj_step(m, d)

    def setup_butt_sit(m, d):
        # Create authentic stuck pitch=+45 deg / up=0.70 butt-sit fault state
        for dur, u in [(0.3, [1.15, 1.15, 1.15, 1.15]), (0.25, [-1.15, -1.15, -1.15, -1.15]), (0.35, [0.8, 0.8, 1.15, 1.15]), (0.5, [0.2, 0.2, -0.4, -0.4])]:
            tgt = ACTUATOR_SIGNS * np.array(u)
            for _ in range(int(dur * 1000)):
                d.ctrl[:] += np.clip(tgt - d.ctrl, -8.0 * 0.001, 8.0 * 0.001)
                mujoco.mj_step(m, d)

    def setup_supine(m, d):
        d.qpos[2] = 0.015; d.qpos[3:7] = [0.0, 0.0, 1.0, 0.0]
        for _ in range(300): mujoco.mj_step(m, d)

    cases = {}
    for name, fn in [
        ("belly_flat", setup_belly_flat),
        ("krest", setup_krest),
        ("kpd_side_slump", setup_kpd),
        ("nose_down_65deg", setup_nose_down),
        ("butt_sit_45deg", setup_butt_sit),
    ]:
        cases[name] = run_fault(name, fn)
    supine = run_fault("flat_supine_boundary", setup_supine)
    supine_handled = supine["status_init"] == "unreachable_supine" and supine["max_closure_mm"] < 2.0
    all_reachable_ok = all(v["recovered"] for v in cases.values())
    return {
        "passed": bool(all_reachable_ok and supine_handled),
        "reachable_passed": f"{sum(v['recovered'] for v in cases.values())}/{len(cases)}",
        "supine_boundary_detected": bool(supine_handled),
        "supine_note": "Geometrically unreachable under unchanged scene.xml +/-1.2 rad clamp (min foot tip z = 11.3 mm above floor across full range).",
        "cases": cases,
        "supine_boundary": supine,
    }


def validate_phase2(library_path: Path, stairs_policy_dir: Optional[Path] = None) -> Dict[str, Any]:
    lib = load_skill_library(library_path)
    results: Dict[str, Any] = {}

    # --- A. Extended Gaits (strict dq <= 10.0, bh == 0, closure < 2 mm, torque <= 0.245) ---
    gait_checks = {
        "kpaceF":       lambda r: {"progress": r["forward_m"] > 0.25, "heading": r["max_yaw_err_deg"] < 20.0},
        "kbdF":         lambda r: {"progress": r["forward_m"] > 0.30, "heading": r["max_yaw_err_deg"] < 20.0},
        "ktiptoeF":     lambda r: {"progress": r["forward_m"] > 0.25, "tall_stance": r["mean_z_m"] >= 0.045, "heading": r["max_yaw_err_deg"] < 20.0},
        "kmarchF":      lambda r: {"progress": r["forward_m"] > 0.30, "high_lift": r["max_tip_lift_mm"] >= 18.0, "heading": r["max_yaw_err_deg"] < 20.0},
        "kdragWkF":     lambda r: {"progress": r["forward_m"] > 0.20, "heading": r["max_yaw_err_deg"] < 20.0},
        "kslide":       lambda r: {"progress": r["forward_m"] > 0.35, "low_bounce": r["z_std_m"] < 0.0022, "heading": r["max_yaw_err_deg"] < 20.0},
        "kqFrontScoot": lambda r: {"progress": r["forward_m"] > 0.15, "heading": r["max_yaw_err_deg"] < 20.0},
        "kbackScoot":   lambda r: {"progress_back": r["forward_m"] < -0.30, "heading": r["max_yaw_err_deg"] < 20.0},
        "ktriCatF":     lambda r: {"progress": r["forward_m"] > 0.30, "heading": r["max_yaw_err_deg"] < 20.0},
        "ktriCatL":     lambda r: {"progress": r["body_fwd_m"] > 0.15, "turn_left": r["delta_yaw_deg"] > 20.0},
        "ktriCatR":     lambda r: {"progress": r["body_fwd_m"] > 0.15, "turn_right": r["delta_yaw_deg"] < -20.0},
        "kvt2L":        lambda r: {"spin_left": r["delta_yaw_deg"] > 200.0, "tight_radius": r["xy_radius_m"] < 0.08},
        "kvt2R":        lambda r: {"spin_right": r["delta_yaw_deg"] < -200.0, "tight_radius": r["xy_radius_m"] < 0.08},
    }
    for tok, fn in gait_checks.items():
        r = eval_gait_rich(lib["skills"][tok], seconds=6.0)
        base = {
            "complete": r["complete"],
            "no_body_contact": r["body_hits"] == 0,
            "upright": r["min_up"] > 0.80,
            "joint_speed": r["max_joint_speed"] <= 10.0,
            "torque": r["max_torque"] <= 0.245001,
            "closure": r["max_closure"] < 0.002,
        }
        c = {**base, **fn(r)}
        results[tok] = {"passed": all(c.values()), "checks": c, "metrics": r}

    # --- B. Choreography, Glide, Balance & Multi-Fault Recovery (strict dq <= 10.0) ---
    r_dance = eval_keyframe_skill(lib["skills"]["kqDance"])
    c_dance = {
        "finite": r_dance["finite"],
        "no_body_contact": r_dance["body_hits_all"] == 0,
        "pitch_rhythm": (r_dance["max_pitch_deg"] - r_dance["min_pitch_deg"]) >= 12.0,
        "roll_rhythm": (r_dance["max_roll_deg"] - r_dance["min_roll_deg"]) >= 20.0,
        "returned_kup": r_dance["end_up"] > 0.96 and r_dance["end_z_m"] > 0.042,
        "joint_speed": r_dance["max_joint_speed"] <= 10.0,
        "torque": r_dance["max_torque"] <= 0.245001,
        "closure": r_dance["max_closure"] < 0.002,
    }
    results["kqDance"] = {"passed": all(c_dance.values()), "checks": c_dance, "metrics": r_dance}

    r_glide = eval_keyframe_skill(lib["skills"]["kglide"])
    c_glide = {
        "finite": r_glide["finite"],
        "no_body_contact": r_glide["body_hits_all"] == 0,
        "forward_glide": r_glide["forward_m"] > 0.06,
        "returned_kup": r_glide["end_up"] > 0.96 and r_glide["end_z_m"] > 0.042,
        "joint_speed": r_glide["max_joint_speed"] <= 10.0,
        "torque": r_glide["max_torque"] <= 0.245001,
        "closure": r_glide["max_closure"] < 0.002,
    }
    results["kglide"] = {"passed": all(c_glide.values()), "checks": c_glide, "metrics": r_glide}

    r_hds = eval_keyframe_skill(lib["skills"]["khds"])
    c_hds = {
        "finite": r_hds["finite"],
        "nose_down_pitch": r_hds["min_pitch_deg"] <= -35.0,
        "rear_pair_lifted": r_hds["max_rear_pair_z_mm"] >= 40.0,
        "returned_kup": r_hds["end_up"] > 0.96 and r_hds["end_z_m"] > 0.042 and r_hds["body_hits_end"] == 0,
        "joint_speed": r_hds["max_joint_speed"] <= 10.0,
        "torque": r_hds["max_torque"] <= 0.245001,
        "closure": r_hds["max_closure"] < 0.002,
    }
    results["khds"] = {"passed": all(c_hds.values()), "checks": c_hds, "metrics": r_hds}

    r_bip = eval_keyframe_skill(lib["skills"]["kqBiped"])
    c_bip = {
        "finite": r_bip["finite"],
        "nose_up_pitch": r_bip["max_pitch_deg"] >= 35.0,
        "front_pair_lifted": r_bip["max_front_pair_z_mm"] >= 60.0,
        "returned_kup": r_bip["end_up"] > 0.96 and r_bip["end_z_m"] > 0.042 and r_bip["body_hits_end"] == 0,
        "joint_speed": r_bip["max_joint_speed"] <= 10.0,
        "torque": r_bip["max_torque"] <= 0.245001,
        "closure": r_bip["max_closure"] < 0.002,
    }
    results["kqBiped"] = {"passed": all(c_bip.values()), "checks": c_bip, "metrics": r_bip}

    results["krc"] = validate_krc_multifault(lib)

    # --- C. Explosive Dynamic Acrobatics (native torque <= 0.245 Nm, closure < 2 mm, upright landing!) ---
    # Note: explosive stunts exceed conservative 10 rad/s walking cap; full 360° flips are
    # honestly reported as unachieved under scene.xml's +/-1.2 rad / kp=0.15 impulse limits.
    acro_rules = {
        "kjumpSlide": lambda r: {"aerial_flight": r["max_air_ms"] >= 50, "forward_leap": r["forward_m"] >= 0.04, "height_surge": r["max_z_m"] >= 0.060},
        "kbf":        lambda r: {"back_pitch_surge": r["max_pitch_deg"] >= 70.0, "height_surge": r["max_z_m"] >= 0.075},
        "kff":        lambda r: {"front_pitch_surge": r["min_pitch_deg"] <= -60.0, "height_surge": r["max_z_m"] >= 0.075},
        "kflipRoll":  lambda r: {"aerial_roll_hop": r["max_air_ms"] >= 20, "roll_excursion": (r["max_roll_deg"] - r["min_roll_deg"]) >= 45.0},
    }
    for tok, fn in acro_rules.items():
        r = eval_keyframe_skill(lib["skills"][tok])
        c = {
            "finite": r["finite"],
            "upright_landing": r["end_up"] > 0.95 and r["end_z_m"] > 0.042 and r["body_hits_end"] == 0,
            "torque": r["max_torque"] <= 0.245001,
            "closure": r["max_closure"] < 0.002,
            **fn(r),
        }
        results[tok] = {
            "passed": all(c.values()),
            "dynamic_burst_stunt": True,
            "full_360_somersault_achieved": False,
            "checks": c,
            "metrics": r,
        }

    # --- D. Step Climbing (kqStepHalf 4mm x1 & kqStep 2/3/4mm x3, Base vs Hybrid Stairs PPO) ---
    r_half = eval_on_stairs(lib["skills"]["kqStepHalf"], step_mm=4.0, n_steps=1, seconds=10.0)
    results["kqStepHalf_4mm_x1"] = {"passed": r_half["passed"], "metrics": r_half}

    r_full_base = eval_on_stairs(lib["skills"]["kqStep"], step_mm=4.0, n_steps=3, seconds=16.0)
    results["kqStep_4mm_x3_base"] = {"passed": r_full_base["passed"], "metrics": r_full_base}

    stairs_bench = {"base": eval_stairs_policy(None, library_path)}
    if stairs_policy_dir and stairs_policy_dir.exists():
        stairs_bench["ppo"] = eval_stairs_policy(stairs_policy_dir, library_path)
        results["kqStep_stairs_ppo_suite"] = {
            "passed": stairs_bench["ppo"]["passed_count"] >= stairs_bench["base"]["passed_count"] and stairs_bench["ppo"]["cases"]["4mm x3 nominal"]["passed"],
            "base_pass": f"{stairs_bench['base']['passed_count']}/{stairs_bench['base']['total_count']}",
            "ppo_pass": f"{stairs_bench['ppo']['passed_count']}/{stairs_bench['ppo']['total_count']}",
            "cases": stairs_bench["ppo"]["cases"],
        }

    passed_count = sum(1 for v in results.values() if v["passed"])
    return {
        "passed": passed_count == len(results),
        "passed_count": passed_count,
        "total_count": len(results),
        "model_sha256": hashlib.sha256((ROOT / "models/scene.xml").read_bytes()).hexdigest(),
        "library_sha256": hashlib.sha256(library_path.read_bytes()).hexdigest(),
        "stairs_comparison": stairs_bench,
        "results": results,
    }


def render_phase2_media(
    library_path: Path,
    grid_png: Optional[Path],
    video_mp4: Optional[Path],
    stairs_policy_dir: Optional[Path] = None,
) -> None:
    from PIL import Image, ImageDraw
    import imageio.v2 as imageio

    lib = load_skill_library(library_path)
    m = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
    opt = mujoco.MjvOption()
    opt.geomgroup[3] = 0
    opt.sitegroup[:] = 0
    cam = mujoco.MjvCamera()
    cam.distance, cam.azimuth, cam.elevation = 0.30, 138, -22

    if grid_png:
        tiles = [
            ("kpaceF (Pace)", "kpaceF", 2.8, False),
            ("kbdF (Bound)", "kbdF", 2.8, False),
            ("ktiptoeF (Tip-Toe)", "ktiptoeF", 2.8, False),
            ("kmarchF (High March)", "kmarchF", 2.8, False),
            ("kdragWkF (Drag Walk)", "kdragWkF", 2.8, False),
            ("kslide (Wheel Slide)", "kslide", 2.8, False),
            ("kqFrontScoot", "kqFrontScoot", 2.8, False),
            ("kbackScoot", "kbackScoot", 2.8, False),
            ("khds (Handstand -49.5°)", "khds", 0.72, False),
            ("kqBiped (Biped +46.7°)", "kqBiped", 0.75, False),
            ("kjumpSlide (85ms Air)", "kjumpSlide", 0.42, False),
            ("kqStep (4mm x3 Stairs)", "kqStep", 8.5, True),
        ]
        w, h = 360, 260
        imgs = []
        for label, tok, sample_t, on_stairs in tiles:
            if on_stairs:
                sc = _make_stairs_scene(4.0, 3)
                ms, ds, _ = load_scene(sc)
                ctrl = Phase1SkillController(ms, library=lib)
                ctrl.set_command("kup", ds)
                for _ in range(1000): ctrl(ds); mujoco.mj_step(ms, ds)
                ctrl.set_command("kqStep", ds); ctrl._heading_ref = 0.0
                for _ in range(round(sample_t * 1000)): ctrl(ds); mujoco.mj_step(ms, ds)
                mujoco.mj_forward(ms, ds)
                rend = mujoco.Renderer(ms, height=h, width=w)
                cam.lookat[:] = ds.body("body").xpos
                rend.update_scene(ds, camera=cam, scene_option=opt)
                frame = Image.fromarray(rend.render())
                rend.close()
            else:
                d = mujoco.MjData(m)
                mujoco.mj_forward(m, d)
                ctrl = Phase1SkillController(m, library=lib)
                ctrl.set_command("kup", d)
                for _ in range(1000): ctrl(d); mujoco.mj_step(m, d)
                ctrl.set_command(tok, d)
                for _ in range(round(sample_t * 1000)): ctrl(d); mujoco.mj_step(m, d)
                mujoco.mj_forward(m, d)
                rend = mujoco.Renderer(m, height=h, width=w)
                cam.lookat[:] = d.body("body").xpos
                rend.update_scene(d, camera=cam, scene_option=opt)
                frame = Image.fromarray(rend.render())
                rend.close()
            dr = ImageDraw.Draw(frame)
            dr.rectangle([0, 0, w, 26], fill=(18, 22, 30))
            dr.text((8, 6), label, fill=(240, 245, 255))
            imgs.append(frame)
        grid = Image.new("RGB", (4 * w, 3 * h), (15, 18, 24))
        for i, im in enumerate(imgs):
            grid.paste(im, ((i % 4) * w, (i // 4) * h))
        grid_png.parent.mkdir(parents=True, exist_ok=True)
        grid.save(grid_png)
        print(f"Rendered Phase-2 grid to {grid_png}", flush=True)

    if video_mp4:
        video_mp4.parent.mkdir(parents=True, exist_ok=True)
        writer = imageio.get_writer(str(video_mp4), fps=25, macro_block_size=None)
        w, h = 640, 480
        cam.distance, cam.azimuth, cam.elevation = 0.34, 138, -23

        # Part 1: Flat-ground Phase-2 extended gaits + choreography + handstand + biped + aerial stunts
        flat_sched = [
            (0.0,  "khds",         "khds | Click A (Handstand -49.5 deg)"),
            (2.8,  "kqBiped",      "kqBiped | RB+Up (Biped +46.7 deg)"),
            (5.6,  "kqDance",      "kqDance | RT+Down (Dance)"),
            (9.6,  "kjumpSlide",   "kjumpSlide | B+Right (85ms Aerial Leap)"),
            (11.4, "kbf",          "kbf | B+Down (+89.8 deg Back-Pitch Leap)"),
            (13.4, "kff",          "kff | B+Up (-74.9 deg Front-Pitch Leap)"),
            (15.4, "kpaceF",       "kpaceF | A+StickDown (Ipsilateral Pace)"),
            (18.0, "kbdF",         "kbdF | Y+PadDown (Fore-Aft Bound)"),
            (20.6, "kmarchF",      "kmarchF | A+PadDown (High-Lift March)"),
            (23.2, "kslide",       "kslide | Y+StickDown (Smooth Slide)"),
            (25.8, "kbackScoot",   "kbackScoot | RB+Down (Back Scoot)"),
            (28.4, "kup",          "kup | Safe Stop"),
        ]
        d = mujoco.MjData(m)
        mujoco.mj_forward(m, d)
        ctrl = Phase1SkillController(m, library=lib)
        ctrl.set_command("kup", d)
        for _ in range(1000): ctrl(d); mujoco.mj_step(m, d)
        t0 = float(d.time)
        rend = mujoco.Renderer(m, height=h, width=w)
        idx = 0
        cur_lbl = flat_sched[0][2]
        for step in range(round(29.6 * 1000)):
            rt = float(d.time) - t0
            while idx < len(flat_sched) and rt + 1e-9 >= flat_sched[idx][0]:
                _, tok, cur_lbl = flat_sched[idx]
                ctrl.set_command(tok, d)
                idx += 1
            ctrl(d); mujoco.mj_step(m, d)
            if step % 40 == 0:
                mujoco.mj_forward(m, d)
                cam.lookat[:] = d.body("body").xpos
                rend.update_scene(d, camera=cam, scene_option=opt)
                im = Image.fromarray(rend.render())
                dr = ImageDraw.Draw(im)
                dr.rectangle([0, 0, w, 36], fill=(16, 20, 28))
                dr.text((12, 10), f"{cur_lbl}  |  z={d.qpos[2]*1000:4.1f}mm", fill=(240, 246, 255))
                writer.append_data(np.asarray(im))
        rend.close()

        # Part 2: Real 4 mm x 3 Stairs Climb!
        from stairs_rl_env import QuaddleStairsEnv
        policy_fn, meta = (load_frozen_policy(stairs_policy_dir) if (stairs_policy_dir and stairs_policy_dir.exists()) else (None, None))
        rscale = float(meta["residual_scale_rad"]) if meta else 0.12
        env = QuaddleStairsEnv(library_path=library_path, episode_seconds=14.0, residual_scale=rscale, randomize=False, fixed_step_mm=4.0)
        obs, _ = env.reset(seed=0)
        rend_s = mujoco.Renderer(env.model, height=h, width=w)
        tag = "Hybrid Stairs PPO" if policy_fn else "Parametric kqStep"
        for k in range(1400):
            act = np.zeros(4, dtype=np.float32) if policy_fn is None else policy_fn(obs)
            obs, _, term, trunc, info = env.step(act)
            if k % 4 == 0:
                cam.lookat[:] = env.data.body("body").xpos
                rend_s.update_scene(env.data, camera=cam, scene_option=opt)
                im = Image.fromarray(rend_s.render())
                dr = ImageDraw.Draw(im)
                dr.rectangle([0, 0, w, 36], fill=(16, 20, 28))
                dr.text((12, 10), f"kqStep | 4mm x 3 Stairs ({tag})  |  fwd={info['forward_m']:+.2f}m  climbed={info['climbed_surf_mm']:.0f}/12mm", fill=(240, 246, 255))
                writer.append_data(np.asarray(im))
            if term or trunc:
                break
        rend_s.close()
        env.close()
        writer.close()
        print(f"Rendered Phase-2 showcase video to {video_mp4} ({video_mp4.stat().st_size / 1024:.0f} KB)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", type=Path, default=PHASE2_LIBRARY_PATH)
    parser.add_argument("--stairs-policy", type=Path, default=None)
    parser.add_argument("--output", type=Path, default=ROOT / "outputs" / "phase2_validation.json")
    parser.add_argument("--render", type=Path, default=None)
    parser.add_argument("--video", type=Path, default=None)
    args = parser.parse_args()

    rep = validate_phase2(args.library, args.stairs_policy)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(rep, indent=2) + "\n")
    print(f"=== Phase-2 Validation: {rep['passed_count']}/{rep['total_count']} passed ===", flush=True)
    for name, item in rep["results"].items():
        st = "PASS" if item["passed"] else "FAIL"
        failed = [k for k, v in item.get("checks", {}).items() if not v]
        m = item.get("metrics", {})
        extra = ""
        if "forward_m" in m and "max_joint_speed" in m:
            extra = f"fwd={m['forward_m']:+.3f}m dq={m['max_joint_speed']:.2f}"
        elif "reachable_passed" in item:
            extra = f"reachable={item['reachable_passed']} supine_boundary={item['supine_boundary_detected']}"
        elif "ppo_pass" in item:
            extra = f"base={item['base_pass']} ppo={item['ppo_pass']}"
        fstr = f" FAILED={failed}" if failed else ""
        print(f"  [{st}] {name:26s} {extra}{fstr}", flush=True)
    if args.render or args.video:
        render_phase2_media(args.library, args.render, args.video, args.stairs_policy)
    raise SystemExit(0 if rep["passed"] else 1)


if __name__ == "__main__":
    main()
