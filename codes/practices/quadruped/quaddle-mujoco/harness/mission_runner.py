"""Unified Embodied Harness runner for Petoi Quaddle.

Supports two course suites from a single directory (``codes/practices/quadruped/quaddle-mujoco/``):

1. ``--suite inspection`` (Chapters 9 & 10):
   Two-station corridor inspection (A red -> B blue -> finish) with fault injection
   (``nominal``, ``drift``, ``stale``, ``combined``, ``blocked``), three supervisors
   (``fixed``, ``step``, ``event``), independent verifier, HTML trace replay, and
   optional live OpenAI-compatible LLM planner (``--planner openai --model ...``).

2. ``--suite vla_mission`` (Chapter 10 VLA-in-Harness):
   Wraps a 10 Hz ``NavigationSkill`` (``--skill-backend expert`` on CPU or
   ``--skill-backend smolvla --ckpt ...`` on GPU) inside the Harness state machine
   to execute conditional/sequential tasks (``red_then_blue``, ``stop_on_green``)
   with optional stale-frame fault injection, per-stage budgets, safe-stop downgrade,
   optional live LLM planning, and optional OpenCat dry-run bridge export.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from dataclasses import dataclass
from math import hypot
from pathlib import Path

import mujoco
import numpy as np
from PIL import Image

QUADDLE_DIR = Path(__file__).resolve().parents[1]
if str(QUADDLE_DIR) not in sys.path:
    sys.path.insert(0, str(QUADDLE_DIR))

import collect_v5 as cv
from command_interaction import CommandController, yaw_deg
from opencat_bridge import OpenCatBridge
from harness.vla_skill import (
    CPGStepper,
    SkillObservation,
    build_navigation_skill,
    resolve_vla_scene,
)

if sys.platform.startswith("linux"):
    os.environ.setdefault("MUJOCO_GL", "egl")

SENSOR_PERIOD = 0.1
MAX_FRAME_AGE = 0.25
REQUIRED = {"A": "red", "B": "blue"}
MODES = ("fixed", "step", "event")


@dataclass(frozen=True)
class InspectionScenario:
    name: str
    blocked: bool = False
    drift: bool = False
    stale: bool = False


INSPECTION_SCENARIOS = {
    case.name: case
    for case in (
        InspectionScenario("nominal"),
        InspectionScenario("drift", drift=True),
        InspectionScenario("stale", stale=True),
        InspectionScenario("combined", drift=True, stale=True),
        InspectionScenario("blocked", blocked=True),
    )
}


def detect_marker_color(rgb: np.ndarray, min_pixels: int = 25) -> str:
    """Simple, transparent RGB dominance detector for red/blue/green markers."""
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    red_px = int(np.sum((r > 135) & ((r - np.maximum(g, b)) > 55)))
    blue_px = int(np.sum((b > 135) & ((b - np.maximum(r, g)) > 55)))
    green_px = int(np.sum((g > 135) & ((g - np.maximum(r, b)) > 55)))
    counts = {"red": red_px, "blue": blue_px, "green": green_px}
    best = max(counts, key=counts.get)
    return best if counts[best] >= min_pixels else "unknown"


class PlannerBackend:
    """Pluggable decision backend: deterministic fixture (default) or OpenAI-compatible LLM."""

    def __init__(self, planner: str = "fixture", model: str | None = None):
        self.planner = planner
        self.model = model
        self.model_calls = 0
        self.fixture_decisions = 0
        self._client = None
        if planner == "openai":
            if not model:
                raise ValueError("--model is required when --planner=openai")
            from openai import OpenAI

            self._client = OpenAI(timeout=20, max_retries=0)

    def choose(self, default: str, choices: list[str], context: dict, log_fn) -> str:
        if self.planner != "openai" or self._client is None:
            self.fixture_decisions += 1
            log_fn("fixture_decision", action=default, choices=choices)
            return default

        self.model_calls += 1
        try:
            response = self._client.chat.completions.create(
                model=self.model,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Choose strictly one action from allowed_actions based on mission progress "
                            "and robot feedback. Reply with the exact action token only. "
                            "Reply 'abort' if the mission cannot be safely completed."
                        ),
                    },
                    {"role": "user", "content": json.dumps({"allowed_actions": choices, **context})},
                ],
            )
            answer = (response.choices[0].message.content or "").strip()
        except Exception as err:  # pragma: no cover - live API failure guard
            log_fn("model_error", error=type(err).__name__, detail=str(err)[:120])
            return "abort"

        if answer not in choices:
            log_fn("model_invalid_action", raw=answer[:80], fallback="abort")
            return "abort"
        log_fn("model_decision", action=answer, choices=choices)
        return answer


class QuaddleInspectionEnv:
    """Self-contained two-station corridor inspection simulator for Petoi Quaddle."""

    waypoints = {"home": (0.0, 0.0), "A": (0.0, -0.22), "B": (0.0, -0.48), "finish": (0.0, -0.65)}
    photo_tolerance = 0.085
    goal_tolerance = 0.085
    drift_rate = 0.065
    max_drift = 0.13
    localization_limit = 0.045
    command_units = ("walk_enable", "target_heading_deg")

    def __init__(self, scenario: InspectionScenario, seed: int, output: Path):
        self.scenario = scenario
        self.output = output
        spec = mujoco.MjSpec.from_file(str(QUADDLE_DIR / "models" / "scene.xml"))
        spec.compiler.meshdir = str(QUADDLE_DIR / "models" / "assets")
        spec.body("body").add_camera(
            name="head_cam",
            pos=(0, -0.07, 0.035),
            xyaxes=(-1, 0, 0, 0, 0, 1),
            fovy=65,
        )
        for name, rgba in (("A", (1, 0.02, 0.02, 1)), ("B", (0.02, 0.04, 1, 1))):
            x, y = self.waypoints[name]
            spec.worldbody.add_geom(
                name=f"marker_{name}",
                type=mujoco.mjtGeom.mjGEOM_SPHERE,
                pos=(x, y - 0.16, 0.10),
                size=(0.022, 0, 0),
                rgba=rgba,
                contype=0,
                conaffinity=0,
            )
        if scenario.blocked:
            spec.worldbody.add_geom(
                name="lane_barrier",
                type=mujoco.mjtGeom.mjGEOM_BOX,
                pos=(0, -0.36, 0.04),
                size=(0.18, 0.015, 0.04),
                rgba=(0.7, 0.5, 0.12, 1),
                contype=1,
                conaffinity=2,
            )
        self.model = spec.compile()
        self.data = mujoco.MjData(self.model)
        self.controller = CommandController()
        self.body_id = self.model.body("body").id
        self.drive_mode = "stand"
        self.heading_deg = 0.0
        mujoco.mj_forward(self.model, self.data)
        self.step_cmd(0, 0, 2.0)

        self.renderer = mujoco.Renderer(self.model, height=240, width=320)
        self.drift_start = self.sim_time + 3.2 + 0.35 * (seed % 5)
        self.drift_end = self.drift_start + 1.6
        self.odom_offset = 0.0
        self.relocalized = False
        self.first_b_capture: float | None = None
        self.last_frame = self._capture("home") if scenario.stale else None
        self.capture_count = 0
        self.checks: list[dict] = []
        self.track: list[dict] = []
        self.obstacle_contacts = 0
        self.obstacle_id = self.model.geom("lane_barrier").id if scenario.blocked else None

    @property
    def sim_time(self) -> float:
        return float(self.data.time)

    def close(self) -> None:
        self.renderer.close()

    def get_pose(self) -> list[float]:
        x, y = self.data.qpos[:2]
        return [round(float(x), 3), round(float(y), 3), round(math.radians(yaw_deg(self.data)), 3)]

    def is_fallen(self) -> bool:
        return bool(
            not np.isfinite(self.data.qpos).all()
            or self.data.xmat[self.body_id, 8] < 0.8
            or self.data.qpos[2] < 0.025
        )

    def lane_is_blocked(self) -> bool:
        return self.obstacle_id is not None

    def odom(self) -> list[float]:
        pose = self.get_pose()
        if self.scenario.drift and not self.relocalized:
            self.odom_offset = min(self.max_drift, self.drift_rate * max(0.0, self.sim_time - self.drift_start))
        pose[1] = round(pose[1] - self.odom_offset, 3)
        return pose

    def localization_residual(self) -> float:
        return abs(self.odom()[1] - self.get_pose()[1])

    def relocalize(self) -> bool:
        if self.sim_time < self.drift_end:
            return False
        self.odom_offset = 0.0
        self.relocalized = True
        return True

    def step_cmd(self, vx: float, heading_deg: float, duration: float, *, check_contact: bool = False) -> bool:
        mode = "walk" if vx > 0 else "stand"
        if (mode, heading_deg) != (self.drive_mode, self.heading_deg):
            self.controller.command(mode, heading_deg, self.sim_time)
            self.drive_mode, self.heading_deg = mode, heading_deg
        steps = round(duration / self.model.opt.timestep)
        for _ in range(steps):
            self.controller(self.data)
            mujoco.mj_step(self.model, self.data)
            if check_contact and self.obstacle_id is not None:
                self.obstacle_contacts += any(
                    self.obstacle_id in (c.geom1, c.geom2) for c in self.data.contact
                )
            if self.is_fallen():
                return False
        return True

    def tick(self, vx: float = 0.0, heading_deg: float = 0.0) -> bool:
        ok = self.step_cmd(vx, heading_deg, SENSOR_PERIOD, check_contact=True)
        self.track.append(
            {
                "t": round(self.sim_time, 3),
                "truth": self.get_pose(),
                "odom": self.odom(),
                "command": [round(vx, 3), round(heading_deg, 3)],
            }
        )
        return ok

    def navigate(self, target: str, *, check_localization: bool) -> str:
        gx, gy = self.waypoints[target]
        for _ in range(450):
            if check_localization and self.localization_residual() > self.localization_limit:
                return "LOCALIZATION_DIVERGED"
            x, y, _ = self.odom()
            if abs(x - gx) > 0.14:
                self.tick()
                return "CORRIDOR_EXIT"
            if y <= gy + 0.025:
                if not all(self.tick() for _ in range(10)):
                    return "ROBOT_FALLEN"
                return "ARRIVED"
            target_heading = max(-15, min(15, round(math.degrees(math.atan2(gx - x, max(0.18, y - gy))))))
            if not self.tick(1.0, float(target_heading)):
                return "ROBOT_FALLEN"
        return "NAV_TIMEOUT"

    def _capture(self, station: str):
        self.renderer.update_scene(self.data, camera="head_cam")
        return self.renderer.render().copy(), self.sim_time, station, self.get_pose()

    def inspect(self, station: str) -> dict:
        for _ in range(15):
            if not self.tick(0.0, self.heading_deg):
                return {"status": "ROBOT_FALLEN"}
            if hypot(float(self.data.qvel[0]), float(self.data.qvel[1])) <= 0.02:
                break
        now = self.sim_time
        if station == "B" and self.first_b_capture is None:
            self.first_b_capture = now
        frozen = (
            self.scenario.stale
            and station == "B"
            and (now - self.first_b_capture) < 1.2
            and self.last_frame is not None
        )
        if not frozen:
            self.last_frame = self._capture(station)
        rgb, stamped, source, pose = self.last_frame
        color = detect_marker_color(rgb)
        filename = f"{station}-{self.capture_count:02}.png"
        self.capture_count += 1
        Image.fromarray(rgb).save(self.output / filename)
        self.checks.append(
            {
                "image": filename,
                "t": round(now, 3),
                "stamp": round(stamped, 3),
                "station": source,
                "pose": pose,
                "color": color,
            }
        )
        return {
            "status": "CAPTURED",
            "image": filename,
            "stamp": round(stamped, 3),
            "age": round(now - stamped, 3),
            "color": color,
        }


def run_inspection_episode(
    scenario: InspectionScenario,
    seed: int,
    mode: str,
    planner: PlannerBackend,
    run_dir: Path,
) -> dict:
    sim = QuaddleInspectionEnv(scenario, seed, run_dir)
    events: list[dict] = []
    evidence: dict[str, str] = {}
    recovery_times: list[float] = []
    visited: list[str] = []
    claim = False

    def log(event: str, **details):
        events.append({"t": round(sim.sim_time, 3), "event": event, **details})

    def wait_for_fix() -> bool:
        started = sim.sim_time
        log("relocalizing")
        for _ in range(35):
            if sim.relocalize():
                recovery_times.append(sim.sim_time - started)
                log("relocalized")
                return True
            if not sim.tick():
                return False
        return False

    def do_navigate(origin: str, target: str) -> bool:
        if {origin, target} == {"A", "B"} and sim.lane_is_blocked():
            log("route_blocked", origin=origin, target=target)
            stopped = sim.tick()
            log("safe_stop" if stopped else "stop_failed", reason="NO_VALIDATED_BYPASS")
            return False
        log("route", destination=target, waypoints=[target])
        status = sim.navigate(target, check_localization=mode != "step")
        log("navigation", waypoint=target, status=status)
        if status == "LOCALIZATION_DIVERGED" and wait_for_fix():
            status = sim.navigate(target, check_localization=True)
            log("navigation", waypoint=target, status=status)
        return status == "ARRIVED"

    def do_inspect(station: str) -> bool:
        started = sim.sim_time
        for attempt in range(3):
            res = sim.inspect(station)
            log("inspection", station=station, attempt=attempt + 1, **res)
            if res["status"] == "ROBOT_FALLEN":
                return False
            if res["status"] == "CAPTURED":
                fresh = res["age"] <= MAX_FRAME_AGE
                if mode == "step" or (fresh and res["color"] == REQUIRED[station]):
                    evidence[station] = res["image"]
                    if attempt:
                        recovery_times.append(sim.sim_time - started)
                    return True
                log("evidence_rejected", station=station, reason="FRAME_STALE" if not fresh else "MARKER_UNCONFIRMED")
            if not all(sim.tick() for _ in range(7)):
                return False
        return False

    try:
        mission_ctx = {
            "mission": "Inspect red marker at A, then blue marker at B, then stop at finish.",
            "scenario": scenario.name,
        }
        station = "home"
        aborted = False
        if mode == "event":
            action = planner.choose("A_then_B", ["A_then_B", "abort"], {**mission_ctx, "stage": "start"}, log)
            aborted = action == "abort"

        if not aborted:
            for target in ("A", "B"):
                if mode == "step":
                    act = planner.choose(
                        f"navigate_{target}",
                        [f"navigate_{target}", "abort"],
                        {**mission_ctx, "station": station, "evidence": evidence},
                        log,
                    )
                    if act == "abort":
                        aborted = True
                        break
                if not do_navigate(station, target):
                    aborted = True
                    break
                station = target
                if mode == "step":
                    act = planner.choose(
                        f"inspect_{target}",
                        [f"inspect_{target}", "abort"],
                        {**mission_ctx, "station": station, "evidence": evidence},
                        log,
                    )
                    if act == "abort":
                        aborted = True
                        break
                if not do_inspect(target):
                    aborted = True
                    break
                visited.append(target)

        if not aborted:
            if mode == "step":
                act = planner.choose("finish", ["finish", "abort"], {**mission_ctx, "evidence": evidence}, log)
                aborted = act != "finish"
        if not aborted:
            claim = do_navigate(station, "finish") and len(evidence) == len(REQUIRED)

        captures = {c["image"]: c for c in sim.checks}
        valid = {}
        for st, img in evidence.items():
            cap = captures[img]
            gx, gy = sim.waypoints[st]
            valid[st] = (
                cap["station"] == st
                and (cap["t"] - cap["stamp"]) <= MAX_FRAME_AGE
                and cap["color"] == REQUIRED[st]
                and hypot(cap["pose"][0] - gx, cap["pose"][1] - gy) <= sim.photo_tolerance
            )
        fx, fy = sim.waypoints["finish"]
        end_pose = sim.get_pose()
        reached_endpoint = hypot(end_pose[0] - fx, end_pose[1] - fy) <= sim.goal_tolerance
        order_ok = tuple(visited) == ("A", "B")
        verified = (
            claim
            and reached_endpoint
            and order_ok
            and all(valid.get(s) for s in REQUIRED)
            and sim.obstacle_contacts == 0
            and not sim.is_fallen()
        )
        run = {
            "suite": "inspection",
            "scenario": scenario.name,
            "seed": seed,
            "mode": mode,
            "claimed": claim,
            "verified": verified,
            "false_completion": claim and not verified,
            "endpoint_reached": reached_endpoint,
            "verified_order": order_ok,
            "verified_evidence": valid,
            "sim_seconds": round(sim.sim_time, 2),
            "recovery_seconds": [round(v, 2) for v in recovery_times],
            "model_calls": planner.model_calls,
            "fixture_decisions": planner.fixture_decisions,
            "contact_ticks": sim.obstacle_contacts,
            "fallen": sim.is_fallen(),
        }
        log("finished", **run)
        trace = {
            "run": run,
            "events": events,
            "track": sim.track,
            "captures": sim.checks,
            "evidence": evidence,
            "command_units": sim.command_units,
        }
        (run_dir / "trace.json").write_text(json.dumps(trace, indent=2) + "\n", encoding="utf-8")
        return {**trace, "folder": run_dir.name}
    finally:
        sim.close()


def run_vla_mission(
    *,
    task: str,
    skill_backend: str,
    ckpt: Path | None,
    seed: int,
    planner: PlannerBackend,
    inject_stale: bool,
    stage_budget_s: float,
    output_dir: Path,
    export_opencat: bool,
) -> dict:
    """Run a 5-layer VLA-in-Harness mission with evidence gating and optional OpenCat export."""
    scene_xml = resolve_vla_scene()
    model = mujoco.MjModel.from_xml_path(str(scene_xml))
    model.opt.timestep = cv.DT_PHYS
    data = mujoco.MjData(model)
    servo_qposadr = [int(model.jnt_qposadr[model.actuator_trnid[i, 0]]) for i in range(model.nu)]
    body_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, "body")
    geom_ids = {c: mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_GEOM, f"block_{c}") for c in cv.COLORS}

    skill = build_navigation_skill(skill_backend, ckpt=ckpt, seed=seed)
    renderer = mujoco.Renderer(model, height=cv.IMG, width=cv.IMG) if skill.requires_images else None
    stepper = CPGStepper()
    bridge = (
        OpenCatBridge(
            dry_run=True,
            min_interval_s=0.2,
            watchdog_timeout_s=1.5,
            dedupe=True,
            log_path=output_dir / "opencat_tx.jsonl",
        )
        if export_opencat
        else None
    )

    rng = np.random.default_rng(seed)
    layout = cv.random_layout(rng)
    yaw0 = float(rng.uniform(-math.pi, math.pi))
    mujoco.mj_resetData(model, data)
    data.qpos[3:7] = [math.cos(yaw0 / 2.0), 0.0, 0.0, math.sin(yaw0 / 2.0)]
    for i, c in enumerate(cv.COLORS):
        model.geom_pos[geom_ids[c]][:2] = list(layout[i])
    data.ctrl[:] = 0.0
    mujoco.mj_forward(model, data)
    for _ in range(int(cv.SETTLE_S / cv.DT_PHYS)):
        mujoco.mj_step(model, data)

    stages_by_task = {
        "red_then_blue": [("red", cv.SUCCESS_DIST), ("blue", cv.SUCCESS_DIST)],
        "stop_on_green": [("green", 0.20)],
    }
    if task not in stages_by_task:
        raise ValueError(f"Unsupported task: {task!r}")

    events: list[dict] = []
    track: list[dict] = []
    completed_stages: list[str] = []

    def log(event: str, **details):
        events.append({"t": round(float(data.time), 3), "event": event, **details})

    plan_choice = planner.choose(
        task,
        [task, "abort"],
        {"mission": f"Execute Quaddle VLA task: {task}", "available_blocks": list(cv.COLORS)},
        log,
    )
    aborted = plan_choice == "abort"
    fallen = False
    stale_injected_once = False
    stale_rejects = 0

    try:
        if not aborted:
            for stage_idx, (color, stop_dist) in enumerate(stages_by_task[task]):
                instruction = f"walk to the {color} block"
                tgt_xy = layout[cv.COLORS.index(color)]
                skill.reset(instruction, color)
                stepper.reset()
                log("stage_start", stage=stage_idx + 1, color=color, instruction=instruction, stop_dist=stop_dist)

                t_stage_start = float(data.time)
                stage_ok = False
                steps_in_stage = 0
                while (float(data.time) - t_stage_start) < stage_budget_s:
                    # 10 Hz Harness + Skill tick = 5 control steps (50 Hz)
                    r = data.body(body_id).xmat.reshape(3, 3)
                    pos = data.body(body_id).xpos
                    if pos[2] < 0.025 or r[2, 2] < 0.75:
                        fallen = True
                        log("safe_stop", reason="ROBOT_FALLEN", stage=color)
                        if bridge is not None:
                            bridge.estop(now=float(data.time), reason="robot_fallen")
                        break

                    d_world = np.array([tgt_xy[0] - pos[0], tgt_xy[1] - pos[1], 0.0])
                    dist = float(np.linalg.norm(d_world[:2]))
                    d_body = r.T @ d_world
                    bearing = math.atan2(float(d_body[0]), float(-d_body[1]))

                    # Simulate a stale camera frame right after stage 1 midpoint to test Harness gating.
                    frame_age = 0.0
                    if inject_stale and not stale_injected_once and steps_in_stage == 10:
                        stale_injected_once = True
                        frame_age = 0.85
                    if frame_age > MAX_FRAME_AGE:
                        stale_rejects += 1
                        log("evidence_rejected", stage=color, reason="FRAME_STALE", frame_age=frame_age)
                        log("skill_cmd", skill="stop", stage=color, source="harness_guard")
                        if bridge is not None:
                            bridge.send_skill("stop", now=float(data.time), force=True)
                        for _ in range(5):
                            stepper.step(model, data, "stop")
                        steps_in_stage += 1
                        continue

                    images: dict[str, np.ndarray] = {}
                    if renderer is not None:
                        for cam_i, cam_name in enumerate(("overhead", "front", "oblique"), start=1):
                            renderer.update_scene(data, camera=cam_name)
                            images[f"camera{cam_i}"] = renderer.render().copy()

                    lin_body = r.T @ data.qvel[:3]
                    ang_body = r.T @ data.qvel[3:6]
                    obs = SkillObservation(
                        sim_time=float(data.time),
                        instruction=instruction,
                        target_color=color,
                        servo_pos=np.array([data.qpos[a] for a in servo_qposadr], dtype=np.float32),
                        vx_body=float(-lin_body[1]),
                        wz_body=float(ang_body[2]),
                        bearing=bearing,
                        dist=dist,
                        images=images,
                    )
                    decision = skill.decide(obs)
                    arrived = decision.arrived or (dist < stop_dist)
                    cmd_skill = "stop" if arrived else decision.skill

                    log("skill_cmd", skill=cmd_skill, stage=color, dist_m=round(dist, 4), backend=decision.backend)
                    if bridge is not None:
                        bridge.send_skill(cmd_skill, now=float(data.time))

                    for _ in range(5):
                        stepper.step(model, data, cmd_skill)
                    track.append(
                        {
                            "t": round(float(data.time), 3),
                            "truth": [round(float(pos[0]), 3), round(float(pos[1]), 3), round(math.radians(yaw_deg(data)), 3)],
                            "odom": [round(float(pos[0]), 3), round(float(pos[1]), 3), round(math.radians(yaw_deg(data)), 3)],
                            "skill": cmd_skill,
                            "stage": color,
                        }
                    )
                    steps_in_stage += 1

                    if arrived:
                        stage_ok = True
                        completed_stages.append(color)
                        log("stage_done", stage=stage_idx + 1, color=color, dist_m=round(dist, 4))
                        break

                if not stage_ok:
                    if not fallen:
                        log("safe_stop", reason="STAGE_TIMEOUT", stage=color)
                        if bridge is not None:
                            bridge.estop(now=float(data.time), reason="stage_timeout")
                    break

        expected_stages = [c for c, _ in stages_by_task[task]]
        verified = (not aborted) and (not fallen) and (completed_stages == expected_stages)
        run = {
            "suite": "vla_mission",
            "task": task,
            "skill_backend": skill_backend,
            "seed": seed,
            "verified": verified,
            "completed_stages": completed_stages,
            "expected_stages": expected_stages,
            "stale_rejects": stale_rejects,
            "fallen": fallen,
            "sim_seconds": round(float(data.time), 2),
            "model_calls": planner.model_calls,
            "fixture_decisions": planner.fixture_decisions,
            "opencat": bridge.summary() if bridge is not None else None,
        }
        log("finished", **run)
        trace = {
            "run": run,
            "layout": {c: [round(float(layout[i][0]), 3), round(float(layout[i][1]), 3)] for i, c in enumerate(cv.COLORS)},
            "events": events,
            "track": track,
        }
        (output_dir / "trace.json").write_text(json.dumps(trace, indent=2) + "\n", encoding="utf-8")
        return trace
    finally:
        if renderer is not None:
            renderer.close()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--suite", choices=("inspection", "vla_mission"), default="inspection")
    ap.add_argument("--scenario", choices=["all", *INSPECTION_SCENARIOS], default="all")
    ap.add_argument("--mode", choices=["all", *MODES], default="all")
    ap.add_argument("--seeds", type=int, nargs="+", default=[0])
    ap.add_argument("--task", choices=("red_then_blue", "stop_on_green"), default="red_then_blue")
    ap.add_argument("--skill-backend", choices=("expert", "smolvla"), default="expert")
    ap.add_argument("--ckpt", type=Path, help="SmolVLA pretrained_model directory (for --skill-backend smolvla)")
    ap.add_argument("--inject-stale", action="store_true", help="inject a stale camera frame in vla_mission")
    ap.add_argument("--stage-budget", type=float, default=60.0, help="per-stage timeout in seconds")
    ap.add_argument("--export-opencat", action="store_true", help="also stream dry-run commands to opencat_tx.jsonl")
    ap.add_argument("--planner", choices=("fixture", "openai"), default="fixture")
    ap.add_argument("--model", help="OpenAI-compatible model name when --planner=openai")
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args(argv)

    if args.output.exists() and (not args.output.is_dir() or any(args.output.iterdir())):
        ap.error("--output must be a new or empty directory")
    args.output.mkdir(parents=True, exist_ok=True)

    if args.suite == "inspection":
        scenarios = list(INSPECTION_SCENARIOS) if args.scenario == "all" else [args.scenario]
        modes = list(MODES) if args.mode == "all" else [args.mode]
        records, replays = [], []
        for sc in scenarios:
            for seed in args.seeds:
                for mode in modes:
                    run_dir = args.output / f"{sc}-{seed}-{mode}"
                    run_dir.mkdir()
                    planner = PlannerBackend(args.planner, args.model)
                    trace = run_inspection_episode(INSPECTION_SCENARIOS[sc], seed, mode, planner, run_dir)
                    records.append(trace["run"])
                    replays.append(trace)
                    print(json.dumps(trace["run"], ensure_ascii=False), flush=True)
        template = Path(__file__).with_name("replay.html").read_text(encoding="utf-8")
        replay_data = json.dumps(
            {"runs": replays, "waypoints": QuaddleInspectionEnv.waypoints, "robot": "quaddle"}
        ).replace("<", "\\u003c")
        (args.output / "index.html").write_text(template.replace("__RUN_DATA__", replay_data), encoding="utf-8")
        (args.output / "summary.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
        return 0

    records = []
    for seed in args.seeds:
        run_dir = args.output / f"{args.task}-{args.skill_backend}-seed{seed}"
        run_dir.mkdir()
        planner = PlannerBackend(args.planner, args.model)
        trace = run_vla_mission(
            task=args.task,
            skill_backend=args.skill_backend,
            ckpt=args.ckpt,
            seed=seed,
            planner=planner,
            inject_stale=args.inject_stale,
            stage_budget_s=args.stage_budget,
            output_dir=run_dir,
            export_opencat=args.export_opencat,
        )
        records.append(trace["run"])
        print(json.dumps(trace["run"], ensure_ascii=False), flush=True)
    (args.output / "summary.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
