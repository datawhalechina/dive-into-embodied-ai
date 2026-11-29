"""Pupper adapter and fault fixtures for the inspection benchmark."""

from dataclasses import dataclass
from math import atan2, cos, hypot, pi
from pathlib import Path

import mujoco
from PIL import Image

from lab_8_ball_chase.perception.ball_detector import detect_red_ball
from lab_8_ball_chase.starter import ChaseRobotState, MODEL_CHASE

WAYPOINTS = {
    "home": (0.0, 0.0),
    "A": (0.8, 0.0),
    "B": (2.2, 0.0),
    "north_a": (0.8, 0.75),
    "north_b": (2.2, 0.75),
}
ARRIVAL_RADIUS = 0.17
SENSOR_PERIOD = 0.1
MAX_FRAME_AGE = 0.25
MARKER_OFFSET = 0.39


@dataclass(frozen=True)
class Scenario:
    name: str
    blocked: bool = False
    drift: bool = False
    stale: bool = False


SCENARIOS = {
    scenario.name: scenario for scenario in (
        Scenario("nominal"),
        Scenario("blocked", blocked=True),
        Scenario("drift", drift=True),
        Scenario("stale", stale=True),
        Scenario("combined", blocked=True, drift=True, stale=True),
    )
}


def heading_error(goal, yaw):
    return (goal - yaw + pi) % (2 * pi) - pi


class InspectionSensors:
    finish = "home"
    waypoints = WAYPOINTS
    photo_tolerance = 0.24
    goal_tolerance = 0.24
    drift_axis = 0
    drift_sign = 1
    drift_rate = 0.24
    max_drift = 0.48
    localization_limit = 0.12
    command_units = ("linear_velocity_mps", "yaw_rate_rad_s")

    def setup_sensors(self, seed):
        self.renderer = mujoco.Renderer(self.model, height=240, width=320)
        self.drift_start = 1.0 + 0.2 * (seed % 5)
        self.drift_end = self.drift_start + 1.5
        self.odom_offset = 0.0
        self.relocalized = False
        self.first_b_capture = None
        self.last_frame = None
        if self.scenario.stale:
            self.last_frame = self.capture("home")
        self.capture_count = 0
        self.checks = []
        self.track = []
        self.obstacle_contacts = 0
        self.obstacle_id = self.model.geom("lane_barrier").id if self.scenario.blocked else None

    def close(self):
        self.renderer.close()

    def tick(self, vx=0.0, wz=0.0):
        def observe_contact(robot):
            self.obstacle_contacts += any(
                self.obstacle_id in (contact.geom1, contact.geom2) for contact in robot.data.contact
            )

        callback = observe_contact if self.obstacle_id is not None else None
        ok = self.step_cmd(vx, wz, SENSOR_PERIOD, frame_callback=callback)["ok"]
        truth = self.get_pose()
        self.track.append({
            "t": round(self.sim_time, 3), "truth": truth,
            "odom": self.odom(), "command": [round(vx, 3), round(wz, 3)],
        })
        return ok

    def lane_is_blocked(self):
        """Expose a map-level closure observation for the programmed barrier."""
        return self.obstacle_id is not None

    def odom(self):
        # Emulate an estimator channel from the simulated pose and an injected bias.
        pose = self.get_pose()
        if self.scenario.drift and not self.relocalized:
            self.odom_offset = min(self.max_drift, self.drift_rate * max(0.0, self.sim_time - self.drift_start))
        pose[self.drift_axis] = round(pose[self.drift_axis] + self.drift_sign * self.odom_offset, 3)
        return pose

    def localization_residual(self):
        # A noiseless simulated absolute fix stands in for an independent sensor.
        axis = self.drift_axis
        return abs(self.odom()[axis] - self.get_pose()[axis])

    def relocalize(self):
        if self.sim_time < self.drift_end:
            return False
        self.odom_offset = 0.0
        self.relocalized = True
        return True

    def capture(self, station):
        self.renderer.update_scene(self.data, camera="head_cam")
        return self.renderer.render().copy(), self.sim_time, station, self.get_pose()

    def collect_evidence(self, station):
        now = self.sim_time
        if station == "B" and self.first_b_capture is None:
            self.first_b_capture = now
        frozen = (
            self.scenario.stale and station == "B"
            and now - self.first_b_capture < 1.2 and self.last_frame is not None
        )
        if not frozen:
            self.last_frame = self.capture(station)
        rgb, stamped, source, pose = self.last_frame
        red = detect_red_ball(rgb)
        blue = detect_red_ball(rgb[:, :, ::-1].copy())
        color = "red" if red else "blue" if blue else "unknown"

        filename = f"{station}-{self.capture_count:02}.png"
        self.capture_count += 1
        Image.fromarray(rgb).save(self.output / filename)
        self.checks.append({
            "image": filename, "t": now, "stamp": stamped,
            "station": source, "pose": pose, "color": color,
        })
        return {"status": "CAPTURED", "image": filename, "stamp": stamped,
                "age": now - stamped, "color": color}


class InspectionSim(InspectionSensors, ChaseRobotState):
    def __init__(self, scenario, seed, output):
        self.scenario = scenario
        self.output = Path(output)
        spec = mujoco.MjSpec.from_file(str(MODEL_CHASE))
        spec.body("ball").first_geom().size[0] = 0.075
        spec.worldbody.add_geom(
            name="blue_panel", type=mujoco.mjtGeom.mjGEOM_SPHERE,
            pos=(WAYPOINTS["B"][0] + MARKER_OFFSET, 0.0, 0.22), size=(0.075, 0, 0),
            rgba=(0.08, 0.12, 0.95, 1), contype=0, conaffinity=0,
        )
        if scenario.blocked:
            spec.worldbody.add_geom(
                name="lane_barrier", type=mujoco.mjtGeom.mjGEOM_BOX,
                pos=(1.5, 0, 0.12), size=(0.1, 0.26, 0.12),
                rgba=(0.88, 0.63, 0.18, 1), contype=1, conaffinity=1,
            )
        super().__init__(model=spec.compile())
        self.reset()
        self.data.mocap_pos[0] = [WAYPOINTS["A"][0] + MARKER_OFFSET, 0, 0.22]
        mujoco.mj_forward(self.model, self.data)
        self.setup_sensors(seed)

    def navigate(self, target, *, check_localization):
        gx, gy = WAYPOINTS[target]
        for _ in range(160):
            if self.is_fallen():
                return "ROBOT_FALLEN"
            if check_localization and self.localization_residual() > self.localization_limit:
                return "LOCALIZATION_DIVERGED"
            x, y, yaw = self.odom()
            distance = hypot(gx - x, gy - y)
            error = heading_error(atan2(gy - y, gx - x), yaw)
            if distance <= ARRIVAL_RADIUS:
                return "ARRIVED" if self.tick() else "ROBOT_FALLEN"
            speed = min(0.47, max(0.23, 1.2 * distance))
            vx = speed * cos(error) if abs(error) < 0.7 else 0.0
            wz = max(-1.1, min(1.1, 2.1 * error))
            if not self.tick(vx, wz):
                return "ROBOT_FALLEN"
        return "NAV_TIMEOUT"

    def inspect(self, station, *, offset):
        for _ in range(40):
            x, y, yaw = self.odom()
            gx, gy = WAYPOINTS[station]
            error = heading_error(atan2(gy - y, gx + MARKER_OFFSET - x) + offset, yaw)
            if abs(error) < 0.14:
                break
            if not self.tick(wz=max(-0.9, min(0.9, 2 * error))):
                return {"status": "ROBOT_FALLEN"}
        else:
            return {"status": "VIEW_TIMEOUT"}

        return self.collect_evidence(station)
