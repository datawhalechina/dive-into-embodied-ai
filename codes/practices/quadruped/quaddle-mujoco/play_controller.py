"""Interactive MuJoCo viewer for ALL Petoi Quaddle Phase-1 + Phase-2 controller commands.

Mirrors the Petoi Q34B/Q37 gamepad mapping on keyboard, supports Program macro
recording/playback, Copy last combo, LT screen-expression HUD state, flat or
stair-climbing scenes (`--scene stairs_up`), and optional RL residual policies (`--policy`).

Launch on macOS via:
  .venv-rl/bin/mjpython play_controller.py
  .venv-rl/bin/mjpython play_controller.py --policy outputs/command_ppo_final
  .venv-rl/bin/mjpython play_controller.py --scene stairs_up
"""
from __future__ import annotations

import argparse
from pathlib import Path
from queue import SimpleQueue
import time
from typing import Optional

import mujoco
import mujoco.viewer

from controller_skills import PHASE2_LIBRARY_PATH, Phase1SkillController, ROOT, load_skill_library
from evaluate_command_ppo import load_frozen_policy
from gamepad_mapper import GamepadInput, PetoiGamepadMapper
from run_sim import camera_and_options
from scenarios import load_scene, make_scene

HELP = """
=== Petoi Quaddle Full Controller Simulator (Phase 1 + Phase 2) ===
8-Dir Walk (Left Stick):
  W / S / A / D     : kwkF / kbkF / kvtL (Spin L) / kvtR (Spin R)
  Q / E / Z / C     : kwkL / kwkR / kbkL / kbkR (Forward & Backward Turn Arcs)
  Space             : kup (Stand / Safe Stop)

Phase-1 Combination Gaits:
  1 / 2 / 3         : kcrF / kcrL / kcrR   (X + Pad/Stick: Low Crawl)
  4 / 5 / 6         : ktrF / ktrL / ktrR   (Y + Pad/Stick: Diagonal Trot)
  7 / 8             : ksideL / ksideR      (A + Pad L/R: Sideways)

Phase-2 Extended Gaits, Balance, Acrobatics & Stairs:
  9 / 0 / - / =     : kpaceF (Pace) / kbdF (Bound) / ktiptoeF (Tip-Toe) / kmarchF (March)
  [ / ] / \\         : kdragWkF (Drag) / kslide (Slide) / kglide (Glide)
  ; / ' / , / . / / : kqFrontScoot / kbackScoot / ktriCatF / ktriCatL / ktriCatR
  H / F / T / K     : khds (Handstand) / kqBiped (Biped) / kqDance (Dance) / krc (Recovery)
  F1 / F2 / F3 / F4 : kff (Front Leap) / kbf (Back Leap) / kflipRoll (Roll) / kjumpSlide (Jump)
  F5 / F6           : kqStepHalf (Direct Step) / kqStep (Full Stairs)

Postures & Right Stick:
  X / Y / B / L     : krest (Rest) / khi (Wave Hi) / calib (Zero) / kpd (Play Dead)
  I / U / J / `     : body_pose Pitch Up / Roll Right / Roll Left / Pitch Down

Gamepad Features:
  P / O / G / N / M : Macro / Copy / Gyro toggle / Eye Color / Eye Mood
  V / R / Backspace : Toggle RL residual / Reset / Disconnect safety (-> kup)
"""


def run_interactive(
    library_path: Path,
    policy_dir: Optional[Path] = None,
    scene_name: str = "flat",
    duration: float = 0.0,
) -> None:
    if scene_name == "flat":
        model = mujoco.MjModel.from_xml_path(str(ROOT / "models" / "scene.xml"))
        data = mujoco.MjData(model)
        mujoco.mj_forward(model, data)
    else:
        model, data, _ = load_scene(make_scene(scene_name))
    library = load_skill_library(library_path)

    policy_fn, policy_meta = (load_frozen_policy(policy_dir) if policy_dir else (None, None))
    rscale = float(policy_meta["residual_scale_rad"]) if policy_meta else 0.12
    rl_active = policy_fn is not None

    ctrl = Phase1SkillController(
        model,
        library=library,
        residual_policy=policy_fn if rl_active else None,
        residual_scale=rscale,
    )
    ctrl.set_command("kup", data)
    mapper = PetoiGamepadMapper("Q34B")
    events: SimpleQueue = SimpleQueue()

    print(HELP, flush=True)
    print(f"Scene: {scene_name} | Loaded {len(library['skills'])} skills from {library_path.name}", flush=True)
    if policy_dir:
        print(f"Loaded Command PPO policy from {policy_dir} (RL residual: ON; press V to toggle)", flush=True)

    direct_keys = {
        ord("W"): ("kwkF", (0.0, 0.0), False),
        ord("S"): ("kbkF", (0.0, 0.0), False),
        ord("A"): ("kvtL", (0.0, 0.0), False),
        ord("D"): ("kvtR", (0.0, 0.0), False),
        ord("Q"): ("kwkL", (0.0, 0.0), False),
        ord("E"): ("kwkR", (0.0, 0.0), False),
        ord("Z"): ("kbkL", (0.0, 0.0), False),
        ord("C"): ("kbkR", (0.0, 0.0), False),
        ord(" "): ("kup", (0.0, 0.0), False),
        ord("1"): ("kcrF", (0.0, 0.0), True),
        ord("2"): ("kcrL", (0.0, 0.0), True),
        ord("3"): ("kcrR", (0.0, 0.0), True),
        ord("4"): ("ktrF", (0.0, 0.0), True),
        ord("5"): ("ktrL", (0.0, 0.0), True),
        ord("6"): ("ktrR", (0.0, 0.0), True),
        ord("7"): ("ksideL", (0.0, 0.0), True),
        ord("8"): ("ksideR", (0.0, 0.0), True),
        ord("9"): ("kpaceF", (0.0, 0.0), True),
        ord("0"): ("kbdF", (0.0, 0.0), True),
        ord("-"): ("ktiptoeF", (0.0, 0.0), True),
        ord("="): ("kmarchF", (0.0, 0.0), True),
        ord("["): ("kdragWkF", (0.0, 0.0), True),
        ord("]"): ("kslide", (0.0, 0.0), True),
        ord("\\"): ("kglide", (0.0, 0.0), True),
        ord(";"): ("kqFrontScoot", (0.0, 0.0), True),
        ord("'"): ("kbackScoot", (0.0, 0.0), True),
        ord(","): ("ktriCatF", (0.0, 0.0), True),
        ord("."): ("ktriCatL", (0.0, 0.0), True),
        ord("/"): ("ktriCatR", (0.0, 0.0), True),
        ord("H"): ("khds", (0.0, 0.0), False),
        ord("F"): ("kqBiped", (0.0, 0.0), True),
        ord("T"): ("kqDance", (0.0, 0.0), True),
        ord("K"): ("krc", (0.0, 0.0), False),
        290: ("kff", (0.0, 0.0), True),         # GLFW F1
        291: ("kbf", (0.0, 0.0), True),         # GLFW F2
        292: ("kflipRoll", (0.0, 0.0), True),   # GLFW F3
        293: ("kjumpSlide", (0.0, 0.0), True),  # GLFW F4
        294: ("kqStepHalf", (0.0, 0.0), False), # GLFW F5
        295: ("kqStep", (0.0, 0.0), False),     # GLFW F6
        ord("X"): ("krest", (0.0, 0.0), False),
        ord("Y"): ("khi", (0.0, 0.0), False),
        ord("B"): ("calib", (0.0, 0.0), False),
        ord("L"): ("kpd", (0.0, 0.0), False),
        ord("I"): ("body_pose", (0.0, 1.0), False),
        ord("`"): ("body_pose", (0.0, -1.0), False),
        ord("J"): ("body_pose", (-1.0, 0.0), False),
        ord("U"): ("body_pose", (1.0, 0.0), False),
    }

    with mujoco.viewer.launch_passive(
        model, data, key_callback=events.put, show_left_ui=False, show_right_ui=False
    ) as viewer:
        cam, opt = camera_and_options(data)
        viewer.cam.lookat[:] = cam.lookat
        viewer.cam.distance, viewer.cam.azimuth, viewer.cam.elevation = cam.distance, cam.azimuth, cam.elevation
        viewer.opt.geomgroup[:] = opt.geomgroup
        viewer.opt.sitegroup[:] = opt.sitegroup
        t_start = time.monotonic()

        while viewer.is_running() and (duration <= 0 or time.monotonic() - t_start < duration):
            frame_t0 = time.monotonic()
            now = float(data.time)
            while not events.empty():
                key = events.get()
                if key == ord("R"):
                    mujoco.mj_resetData(model, data)
                    mujoco.mj_forward(model, data)
                    ctrl.reset_state(data.ctrl)
                    ctrl.set_command("kup", data)
                    print("[SIM] Reset -> kup", flush=True)
                elif key == ord("G"):
                    ctrl.gyro_enabled = not ctrl.gyro_enabled
                    print(f"[GYRO] {'ON' if ctrl.gyro_enabled else 'OFF'}", flush=True)
                elif key == ord("V") and policy_fn is not None:
                    rl_active = not rl_active
                    ctrl.residual_policy = policy_fn if rl_active else None
                    print(f"[RL RESIDUAL] {'ON' if rl_active else 'OFF'}", flush=True)
                elif key == ord("N"):
                    mapper.update(GamepadInput(lt=True, ry=0.8), now)
                    mapper.update(GamepadInput(lt=True, ry=0.0), now + 0.01)
                    mapper.update(GamepadInput(), now + 0.02)
                    print(f"[SCREEN] {mapper.screen.color_token} ({mapper.screen.summary()})", flush=True)
                elif key == ord("M"):
                    mapper.update(GamepadInput(lt=True, ry=-0.8), now)
                    mapper.update(GamepadInput(lt=True, ry=0.0), now + 0.01)
                    mapper.update(GamepadInput(), now + 0.02)
                    print(f"[SCREEN] {mapper.screen.mood_token} ({mapper.screen.summary()})", flush=True)
                elif key == ord("P"):
                    if not mapper.macro_recording and not mapper.macro_playing and not mapper.macro_steps:
                        mapper.macro_recording = True
                        mapper.macro_steps.clear()
                        mapper._macro_last_record_t = now
                        print("[MACRO] recording (press P again to save)", flush=True)
                    elif mapper.macro_recording:
                        mapper.macro_recording = False
                        print(f"[MACRO] saved {len(mapper.macro_steps)} steps (press P to replay)", flush=True)
                    elif mapper.macro_playing:
                        mapper.macro_playing = False
                        print("[MACRO] stopped", flush=True)
                    else:
                        mapper.macro_playing = True
                        mapper._macro_play_index = 0
                        mapper._macro_next_play_t = now
                        print(f"[MACRO] replaying {len(mapper.macro_steps)} steps", flush=True)
                elif key == ord("O") and mapper.last_combo_token:
                    ctrl.set_command(mapper.last_combo_token, data)
                    print(f"[COPY] -> {mapper.last_combo_token}", flush=True)
                elif key == 259:
                    mapper.disconnect(now)
                    mapper.reconnect()
                    ctrl.set_command("kup", data)
                    print("[DISCONNECT] macro cleared -> kup", flush=True)
                elif key in direct_keys:
                    tok, bp, is_combo = direct_keys[key]
                    if mapper.macro_playing:
                        mapper.macro_playing = False
                    if is_combo:
                        mapper.last_combo_token = tok
                    if mapper.macro_recording and len(mapper.macro_steps) < mapper.MAX_MACRO_STEPS:
                        from gamepad_mapper import MacroStep
                        delay = max(0.0, now - mapper._macro_last_record_t) if mapper.macro_steps else 0.0
                        mapper.macro_steps.append(MacroStep(delay_s=delay, token=tok, body_pose=bp))
                        mapper._macro_last_record_t = now
                    ctrl.set_command(tok, data, body_pose=bp)
                    extra = f" ({ctrl.recovery_status})" if tok == "krc" else ""
                    print(f"[CMD] {tok}{extra} pose={bp} (screen={mapper.screen.summary()})", flush=True)

            if mapper.macro_playing and mapper._macro_play_index < len(mapper.macro_steps):
                step = mapper.macro_steps[mapper._macro_play_index]
                if now >= mapper._macro_next_play_t:
                    ctrl.set_command(step.token, data, body_pose=step.body_pose)
                    print(f"[MACRO PLAY] {step.token}", flush=True)
                    mapper._macro_play_index += 1
                    if mapper._macro_play_index < len(mapper.macro_steps):
                        mapper._macro_next_play_t = now + mapper.macro_steps[mapper._macro_play_index].delay_s
                    else:
                        mapper.macro_playing = False

            for _ in range(16):
                ctrl(data)
                mujoco.mj_step(model, data)
            viewer.cam.lookat[:] = data.body("body").xpos
            viewer.sync()
            time.sleep(max(0.0, 0.016 - (time.monotonic() - frame_t0)))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", type=Path, default=PHASE2_LIBRARY_PATH)
    parser.add_argument("--policy", type=Path, default=None)
    parser.add_argument("--scene", type=str, default="flat", help="flat, stairs_up, uphill3, etc.")
    parser.add_argument("--duration", type=float, default=0.0)
    args = parser.parse_args()
    run_interactive(args.library, args.policy, args.scene, args.duration)


if __name__ == "__main__":
    main()

