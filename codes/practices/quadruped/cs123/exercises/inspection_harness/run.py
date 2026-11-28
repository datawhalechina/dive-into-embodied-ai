"""Run identical MuJoCo inspection missions with three task supervisors."""

import argparse
import json
import os
from math import hypot
from pathlib import Path

from openai import OpenAI, OpenAIError

os.environ.setdefault("MUJOCO_GL", "egl")

from .simulation import InspectionSim, MAX_FRAME_AGE, SCENARIOS, WAYPOINTS

REQUIRED = {"A": "red", "B": "blue"}
MODES = ("fixed", "step", "event")
STATION_ORDERS = {"A_then_B": ("A", "B"), "B_then_A": ("B", "A")}


class Mission:
    def __init__(self, sim, mode, model, order):
        self.sim = sim
        self.mode = mode
        self.model = model
        self.order = order
        first, second = STATION_ORDERS[order]
        self.instructions = (
            f"Inspect the {REQUIRED[first]} marker at {first} first, "
            f"then the {REQUIRED[second]} marker at {second}. Return home after both inspections."
        )
        self.events = []
        self.evidence = {}
        self.station = "home"
        self.model_calls = 0
        self.fixture_decisions = 0
        self.claim = False
        self.visited = ()
        self.recovery_times = []
        if model and mode != "fixed":
            self.client = OpenAI(timeout=20, max_retries=0)

    def log(self, event, **details):
        self.events.append({"t": round(self.sim.sim_time, 3), "event": event, **details})

    def decide(self, default, choices, last_result):
        if self.mode == "fixed":
            return default
        if not self.model:
            self.fixture_decisions += 1
            self.log("fixture_decision", action=default, choices=choices)
            return default
        self.model_calls += 1
        prompt = {
            "mission": self.instructions, "station": self.station,
            "evidence": self.evidence, "allowed_actions": choices,
            "last_result": last_result,
        }
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": (
                        "Choose one of allowed_actions based on mission progress and robot feedback. "
                        "Reply with the action name alone. Abort if the mission cannot be completed."
                    )},
                    {"role": "user", "content": json.dumps(prompt)},
                ],
            )
        except OpenAIError as error:
            self.log("model_error", error=type(error).__name__)
            return "abort"
        answer = (response.choices[0].message.content or "").strip()
        action = answer if answer in choices else "abort"
        self.log("model_decision", action=action, choices=choices)
        return action

    def wait_for_fix(self):
        started = self.sim.sim_time
        self.log("relocalizing")
        for _ in range(35):
            if self.sim.relocalize():
                self.recovery_times.append(self.sim.sim_time - started)
                self.log("relocalized")
                return True
            if not self.sim.tick():
                return False
        return False

    def navigate(self, target):
        if {self.station, target} == {"home", "B"}:
            if not self.navigate("A"):
                return False
        crosses_lane = {self.station, target} == {"A", "B"}
        via = []
        if crosses_lane and self.sim.lane_is_blocked():
            self.log("route_blocked", origin=self.station, target=target)
            if self.mode == "step" and self.decide("bypass", ["bypass", "abort"], "ROUTE_BLOCKED") != "bypass":
                return False
            via = ["north_a", "north_b"] if self.station == "A" else ["north_b", "north_a"]
        self.log("route", destination=target, waypoints=[*via, target])

        for waypoint in [*via, target]:
            status = self.sim.navigate(waypoint, check_localization=self.mode != "step")
            self.log("navigation", waypoint=waypoint, status=status)
            if status == "LOCALIZATION_DIVERGED" and self.wait_for_fix():
                status = self.sim.navigate(waypoint, check_localization=True)
                self.log("navigation", waypoint=waypoint, status=status)
            if status != "ARRIVED":
                return False
        self.station = target
        return True

    def inspect(self, station):
        started = self.sim.sim_time
        for attempt, offset in enumerate((0.0, 0.18, -0.18)):
            result = self.sim.inspect(station, offset=offset)
            self.log("inspection", station=station, attempt=attempt + 1, **result)
            if result["status"] == "ROBOT_FALLEN":
                return False
            if result["status"] == "CAPTURED":
                fresh = result["age"] <= MAX_FRAME_AGE
                if self.mode == "step" or (fresh and result["color"] == REQUIRED[station]):
                    self.evidence[station] = result["image"]
                    if attempt:
                        self.recovery_times.append(self.sim.sim_time - started)
                    return True
                reason = "FRAME_STALE" if not fresh else "MARKER_UNCONFIRMED"
                self.log("evidence_rejected", station=station, reason=reason)
            if not all(self.sim.tick() for _ in range(7)):
                return False
        return False

    def run(self):
        order = self.order
        if self.mode == "event":
            order = self.decide(order, [*STATION_ORDERS, "abort"], "MISSION_STARTED")
            if order == "abort":
                return

        remaining = list(STATION_ORDERS[order])
        visited = []
        while remaining:
            station = remaining[0]
            if self.mode == "step":
                actions = [f"navigate_{name}" for name in remaining] + ["abort"]
                action = self.decide(f"navigate_{station}", actions, "READY")
                if action == "abort":
                    return
                station = action.removeprefix("navigate_")
            if not self.navigate(station):
                return
            if self.mode == "step" and self.decide(f"inspect_{station}", [f"inspect_{station}", "abort"], "ARRIVED") == "abort":
                return
            if not self.inspect(station):
                return
            remaining.remove(station)
            visited.append(station)

        if self.mode == "step" and self.decide("return", ["return", "abort"], "EVIDENCE_RECORDED") != "return":
            return
        self.claim = self.navigate("home") and len(self.evidence) == len(REQUIRED)
        self.visited = tuple(visited)

    def score(self):
        captures = {capture["image"]: capture for capture in self.sim.checks}
        valid = {}
        for station, image in self.evidence.items():
            capture = captures[image]
            valid[station] = (
                capture["station"] == station
                and capture["t"] - capture["stamp"] <= MAX_FRAME_AGE
                and capture["color"] == REQUIRED[station]
                and hypot(*(a - b for a, b in zip(capture["pose"][:2], WAYPOINTS[station]))) <= 0.24
            )
        returned = hypot(*self.sim.get_pose()[:2]) <= 0.24
        order_ok = self.visited == STATION_ORDERS[self.order]
        verified = (
            self.claim and returned and order_ok and all(valid.get(station) for station in REQUIRED)
            and self.sim.obstacle_contacts == 0 and not self.sim.is_fallen()
        )
        return {
            "claimed": self.claim, "verified": verified, "false_completion": self.claim and not verified,
            "returned": returned, "verified_order": order_ok, "verified_evidence": valid, "sim_seconds": round(self.sim.sim_time, 2),
            "recovery_seconds": [round(value, 2) for value in self.recovery_times],
            "model_calls": self.model_calls, "fixture_decisions": self.fixture_decisions,
            "contact_ticks": self.sim.obstacle_contacts, "fallen": self.sim.is_fallen(),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", choices=["all", *SCENARIOS], default="all")
    parser.add_argument("--mode", choices=["all", *MODES], default="all")
    parser.add_argument("--order", choices=STATION_ORDERS, default="A_then_B")
    parser.add_argument("--seeds", type=int, nargs="+", default=[0])
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--model", help="OpenAI-compatible model, with credentials from the environment")
    args = parser.parse_args()
    if len(args.seeds) != len(set(args.seeds)):
        parser.error("--seeds must be unique")
    if args.output.exists() and (not args.output.is_dir() or any(args.output.iterdir())):
        parser.error("--output must be a new or empty directory")
    args.output.mkdir(parents=True, exist_ok=True)
    records = []
    replays = []
    scenarios = SCENARIOS if args.scenario == "all" else [args.scenario]
    modes = MODES if args.mode == "all" else [args.mode]
    for scenario in scenarios:
        for seed in args.seeds:
            for mode in modes:
                run_dir = args.output / f"{scenario}-{seed}-{mode}"
                run_dir.mkdir()
                sim = InspectionSim(SCENARIOS[scenario], seed, run_dir)
                try:
                    mission = Mission(sim, mode, args.model, args.order)
                    mission.run()
                    score = mission.score()
                    run = {"scenario": scenario, "seed": seed, "mode": mode, "order": args.order, **score}
                    mission.log("finished", **score)
                    trace = {
                        "run": run, "events": mission.events, "track": sim.track,
                        "captures": sim.checks, "evidence": mission.evidence,
                    }
                    (run_dir / "trace.json").write_text(json.dumps(trace, indent=2) + "\n")
                    records.append(run)
                    replays.append({**trace, "folder": run_dir.name})
                    print(json.dumps(run), flush=True)
                finally:
                    sim.close()
    template = Path(__file__).with_name("replay.html").read_text(encoding="utf-8")
    replay_data = json.dumps({"runs": replays, "waypoints": WAYPOINTS}).replace("<", "\\u003c")
    (args.output / "index.html").write_text(template.replace("__RUN_DATA__", replay_data), encoding="utf-8")
    (args.output / "summary.json").write_text(json.dumps(records, indent=2) + "\n")


if __name__ == "__main__":
    main()
