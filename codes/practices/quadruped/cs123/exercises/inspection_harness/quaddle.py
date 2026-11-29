"""Forward-only inspection adapter for the Quaddle MuJoCo controller."""

import math
import sys
from pathlib import Path

import mujoco
import numpy as np

from .simulation import InspectionSensors, Scenario, SENSOR_PERIOD

QUADDLE_DIR = Path(__file__).resolve().parents[3] / "quaddle-mujoco"
if str(QUADDLE_DIR) not in sys.path:
    sys.path.insert(0, str(QUADDLE_DIR))

from command_interaction import CommandController, yaw_deg

QUADDLE_SCENARIOS = {
    case.name: case for case in (
        Scenario("nominal"),
        Scenario("drift", drift=True),
        Scenario("stale", stale=True),
        Scenario("combined", drift=True, stale=True),
        Scenario("blocked", blocked=True),
    )
}


class QuaddleInspectionSim(InspectionSensors):
    finish = "finish"
    waypoints = {"home": (0, 0), "A": (0, -0.22), "B": (0, -0.48), "finish": (0, -0.65)}
    photo_tolerance = 0.085
    goal_tolerance = 0.085
    drift_axis = 1
    drift_sign = -1
    drift_rate = 0.065
    max_drift = 0.13
    localization_limit = 0.045
    command_units = ("walk_enable", "target_heading_deg")

    def __init__(self, scenario, seed, output):
        self.output = Path(output)
        self.scenario = scenario
        spec = mujoco.MjSpec.from_file(str(QUADDLE_DIR / "models" / "scene.xml"))
        spec.compiler.meshdir = str(QUADDLE_DIR / "models" / "assets")
        spec.body("body").add_camera(
            name="head_cam", pos=(0, -0.07, 0.035), xyaxes=(-1, 0, 0, 0, 0, 1), fovy=65,
        )
        for name, rgba in (("A", (1, 0.02, 0.02, 1)), ("B", (0.02, 0.04, 1, 1))):
            x, y = self.waypoints[name]
            spec.worldbody.add_geom(
                name=f"marker_{name}", type=mujoco.mjtGeom.mjGEOM_SPHERE,
                pos=(x, y - 0.16, 0.10), size=(0.022, 0, 0), rgba=rgba, contype=0, conaffinity=0,
            )
        if scenario.blocked:
            spec.worldbody.add_geom(
                name="lane_barrier", type=mujoco.mjtGeom.mjGEOM_BOX,
                pos=(0, -0.36, 0.04), size=(0.18, 0.015, 0.04),
                rgba=(0.7, 0.5, 0.12, 1), contype=1, conaffinity=2,
            )
        self.model = spec.compile()
        self.data = mujoco.MjData(self.model)
        self.controller = CommandController()
        self.body_id = self.model.body("body").id
        self.drive_mode = "stand"
        self.heading_deg = 0.0
        mujoco.mj_forward(self.model, self.data)
        self.step_cmd(0, 0, 2.0)
        self.setup_sensors(seed)
        self.drift_start = self.sim_time + 3.2 + 0.35 * (seed % 5)
        self.drift_end = self.drift_start + 1.6

    @property
    def sim_time(self):
        return float(self.data.time)

    def get_pose(self):
        x, y = self.data.qpos[:2]
        return [round(float(x), 3), round(float(y), 3), round(math.radians(yaw_deg(self.data)), 3)]

    def is_fallen(self):
        return bool(
            not np.isfinite(self.data.qpos).all()
            or self.data.xmat[self.body_id, 8] < 0.8
            or self.data.qpos[2] < 0.025
        )

    def step_cmd(self, vx, heading_deg, duration, *, frame_callback=None):
        mode = "walk" if vx > 0 else "stand"
        if (mode, heading_deg) != (self.drive_mode, self.heading_deg):
            self.controller.command(mode, heading_deg, self.sim_time)
            self.drive_mode, self.heading_deg = mode, heading_deg
        steps = round(duration / self.model.opt.timestep)
        for _ in range(steps):
            self.controller(self.data)
            mujoco.mj_step(self.model, self.data)
            if frame_callback is not None:
                frame_callback(self)
            if self.is_fallen():
                return {"ok": False}
        return {"ok": True}

    def navigate(self, target, *, check_localization):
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
            # Walking arcs with a bounded heading, in Quaddle's -Y forward frame.
            target_heading = math.degrees(math.atan2(gx - x, max(0.18, y - gy)))
            target_heading = max(-15, min(15, round(target_heading)))
            if not self.tick(1, target_heading):
                return "ROBOT_FALLEN"
        self.tick()
        return "NAV_TIMEOUT"

    def inspect(self, station, *, offset):
        if np.linalg.norm(self.data.qvel[:2]) > 0.02:
            return {"status": "UNSETTLED"}
        # Quaddle resamples from a stationary pose. Re-aiming would require walking.
        return self.collect_evidence(station)
