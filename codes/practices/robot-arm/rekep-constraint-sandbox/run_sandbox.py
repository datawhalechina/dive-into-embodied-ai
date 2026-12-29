"""One-click CLI runner for the pure-CPU 2D ReKep-style constraint sandbox.

All geometric dimensions, obstacle radii, margins, and tolerances in this file
are explicitly declared as idealized educational example parameters (NOT real
robot calibration values). Pure Python 3 standard library implementation.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import platform
from typing import Any

from constraints import (
    ConstraintSpec,
    Keypoints,
    StageSpec,
    make_align_to_target_constraint,
    make_keep_level_upright_constraint,
    make_keypoint_distance_constraint,
    make_obstacle_clearance_constraint,
)
from geometry import Pose2D, WorkspaceBounds2D
from monitor import BoundedBacktrackMonitor
from optimizer import SolverConfig, solve_path, solve_subgoal

# Keypoint indices for the side-view 2D teapot-and-cup teaching scene:
KP_BODY = 0    # Rigidly attached teapot body center
KP_SPOUT = 1   # Rigidly attached teapot spout tip
KP_TOP = 2     # Rigidly attached teapot top axis point (+y local)
KP_CUP = 3     # Static environment cup rim
KP_GRIP = 4    # Gripper tip (used in grasp-invariant backtracking demo)

ATTACHED_TEAPOT = (KP_BODY, KP_SPOUT, KP_TOP)

# Idealized teaching workspace bounds (meters, radians; NOT hardware limits).
DEFAULT_BOUNDS = WorkspaceBounds2D(
    x_min=-0.10,
    x_max=0.90,
    y_min=0.00,
    y_max=0.65,
    theta_min=-0.80,
    theta_max=0.80,
)

# Idealized local offsets of teapot keypoints relative to KP_BODY at theta=0.
TEAPOT_SPOUT_OFFSET = (0.12, 0.02)
TEAPOT_TOP_OFFSET = (0.00, 0.10)

EXPERIMENT_NAMES = (
    "nominal",
    "detour",
    "conflict-obstacle",
    "conflict-contradiction",
    "backtrack",
)


def _make_scene_keypoints(start: Pose2D, cup_rim: tuple[float, float]) -> Keypoints:
    return (
        (start.x, start.y),
        (start.x + TEAPOT_SPOUT_OFFSET[0], start.y + TEAPOT_SPOUT_OFFSET[1]),
        (start.x + TEAPOT_TOP_OFFSET[0], start.y + TEAPOT_TOP_OFFSET[1]),
        cup_rim,
        (start.x, start.y),
    )


def _upright_constraint() -> ConstraintSpec:
    # min_cos_upright=0.94 corresponds to arccos(0.94) ~= 19.95 deg max tilt.
    return make_keep_level_upright_constraint(
        "keep_teapot_upright",
        KP_BODY,
        KP_TOP,
        min_cos_upright=0.94,
        ref_axis=(0.0, 1.0),
        kind="path",
        description="Keep teapot vertical axis within ~19.95 deg of +y (teaching parameter).",
    )


def run_nominal() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Convergent pouring transfer with low side obstacle cleared by straight chord."""
    start = Pose2D(0.10, 0.18, 0.0)
    cup = (0.54, 0.18)
    kp0 = _make_scene_keypoints(start, cup)
    cfg = SolverConfig()

    sub_constraints = (
        make_align_to_target_constraint(
            "spout_above_cup",
            KP_SPOUT,
            KP_CUP,
            offset=(0.0, 0.10),
            tol_m=0.012,
            kind="subgoal",
        ),
        _upright_constraint(),
        make_obstacle_clearance_constraint(
            "body_clear_low_vase",
            KP_BODY,
            (0.28, 0.05),
            obstacle_radius_m=0.05,
            safety_margin_m=0.02,
            kind="path",
        ),
    )
    path_constraints = (
        _upright_constraint(),
        make_obstacle_clearance_constraint(
            "body_clear_low_vase",
            KP_BODY,
            (0.28, 0.05),
            obstacle_radius_m=0.05,
            safety_margin_m=0.02,
            kind="path",
        ),
        make_obstacle_clearance_constraint(
            "spout_clear_low_vase",
            KP_SPOUT,
            (0.28, 0.05),
            obstacle_radius_m=0.05,
            safety_margin_m=0.02,
            kind="path",
        ),
    )

    sub = solve_subgoal(
        sub_constraints,
        kp0,
        start,
        start,
        DEFAULT_BOUNDS,
        attached_indices=ATTACHED_TEAPOT,
        config=cfg,
    )
    assert sub.pose is not None
    path = solve_path(
        start,
        sub.pose,
        path_constraints,
        kp0,
        start,
        DEFAULT_BOUNDS,
        num_segments=10,
        attached_indices=ATTACHED_TEAPOT,
        config=cfg,
    )

    trace = [
        {"experiment": "nominal", "kind": "path_node", "node_index": i, **p.to_dict()}
        for i, p in enumerate(path.trajectory)
    ]
    summary = {
        "experiment": "nominal",
        "subgoal": sub.to_dict(),
        "path": path.to_dict(),
    }
    return summary, trace


def run_detour() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Tall fragile vase sits directly on the straight chord; detour seed clears it."""
    start = Pose2D(0.10, 0.22, 0.0)
    cup = (0.64, 0.22)
    vase_center = (0.34, 0.22)
    vase_radius = 0.08
    vase_margin = 0.025
    kp0 = _make_scene_keypoints(start, cup)
    cfg = SolverConfig()

    path_constraints = (
        _upright_constraint(),
        make_obstacle_clearance_constraint(
            "body_clear_tall_vase",
            KP_BODY,
            vase_center,
            obstacle_radius_m=vase_radius,
            safety_margin_m=vase_margin,
            kind="path",
        ),
        make_obstacle_clearance_constraint(
            "spout_clear_tall_vase",
            KP_SPOUT,
            vase_center,
            obstacle_radius_m=vase_radius,
            safety_margin_m=vase_margin,
            kind="path",
        ),
    )
    sub_constraints = (
        make_align_to_target_constraint(
            "spout_above_cup",
            KP_SPOUT,
            KP_CUP,
            offset=(0.0, 0.10),
            tol_m=0.012,
            kind="subgoal",
        ),
    ) + path_constraints

    sub = solve_subgoal(
        sub_constraints,
        kp0,
        start,
        start,
        DEFAULT_BOUNDS,
        attached_indices=ATTACHED_TEAPOT,
        config=cfg,
    )
    assert sub.pose is not None
    # Compare straight-only initialization vs straight + deterministic left/right detours.
    straight_only = solve_path(
        start,
        sub.pose,
        path_constraints,
        kp0,
        start,
        DEFAULT_BOUNDS,
        num_segments=10,
        attached_indices=ATTACHED_TEAPOT,
        detour_amplitudes=(),
        config=cfg,
    )
    path = solve_path(
        start,
        sub.pose,
        path_constraints,
        kp0,
        start,
        DEFAULT_BOUNDS,
        num_segments=10,
        attached_indices=ATTACHED_TEAPOT,
        detour_amplitudes=(0.20, 0.34),
        config=cfg,
    )
    min_body_dist = (
        min(math.hypot(p.x - vase_center[0], p.y - vase_center[1]) for p in path.trajectory)
        if path.trajectory
        else None
    )
    trace = [
        {"experiment": "detour", "kind": "path_node", "node_index": i, **p.to_dict()}
        for i, p in enumerate(path.trajectory)
    ]
    summary = {
        "experiment": "detour",
        "vase_center": list(vase_center),
        "required_clearance_m": vase_radius + vase_margin,
        "min_body_dist_m": min_body_dist,
        "subgoal": sub.to_dict(),
        "straight_only": straight_only.to_dict(),
        "path": path.to_dict(),
    }
    return summary, trace


def run_conflict_obstacle() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Target spout position lies inside a forbidden obstacle disk -> INFEASIBLE_CONFLICT."""
    start = Pose2D(0.10, 0.20, 0.0)
    cup = (0.50, 0.22)
    target_spout = (cup[0], cup[1] + 0.04)
    kp0 = _make_scene_keypoints(start, cup)
    constraints = (
        make_align_to_target_constraint(
            "spout_inside_cup_target",
            KP_SPOUT,
            KP_CUP,
            offset=(0.0, 0.04),
            tol_m=0.010,
            kind="subgoal",
        ),
        make_obstacle_clearance_constraint(
            "spout_clear_keepout_zone",
            KP_SPOUT,
            target_spout,
            obstacle_radius_m=0.09,
            safety_margin_m=0.03,
            kind="path",
        ),
        _upright_constraint(),
    )
    sub = solve_subgoal(
        constraints,
        kp0,
        start,
        start,
        DEFAULT_BOUNDS,
        attached_indices=ATTACHED_TEAPOT,
        config=SolverConfig(),
    )
    trace = [
        {"experiment": "conflict-obstacle", "kind": "cost_iter", "iter": i, "objective": c}
        for i, c in enumerate(sub.cost_history)
    ]
    return {"experiment": "conflict-obstacle", "subgoal": sub.to_dict()}, trace


def run_conflict_contradiction() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Two mutually exclusive spout alignment constraints -> INFEASIBLE_CONFLICT."""
    start = Pose2D(0.40, 0.22, 0.0)
    # Place cup A at KP_CUP (0.25, 0.26) and cup B at KP_GRIP (0.60, 0.26).
    kp0: Keypoints = (
        (start.x, start.y),
        (start.x + TEAPOT_SPOUT_OFFSET[0], start.y + TEAPOT_SPOUT_OFFSET[1]),
        (start.x + TEAPOT_TOP_OFFSET[0], start.y + TEAPOT_TOP_OFFSET[1]),
        (0.25, 0.26),
        (0.60, 0.26),
    )
    constraints = (
        make_align_to_target_constraint(
            "spout_at_left_cup",
            KP_SPOUT,
            KP_CUP,
            offset=(0.0, 0.0),
            tol_m=0.012,
            kind="subgoal",
        ),
        make_align_to_target_constraint(
            "spout_at_right_cup",
            KP_SPOUT,
            KP_GRIP,
            offset=(0.0, 0.0),
            tol_m=0.012,
            kind="subgoal",
        ),
        _upright_constraint(),
    )
    sub = solve_subgoal(
        constraints,
        kp0,
        start,
        start,
        DEFAULT_BOUNDS,
        attached_indices=ATTACHED_TEAPOT,
        config=SolverConfig(),
    )
    trace = [
        {"experiment": "conflict-contradiction", "kind": "cost_iter", "iter": i, "objective": c}
        for i, c in enumerate(sub.cost_history)
    ]
    return {"experiment": "conflict-contradiction", "subgoal": sub.to_dict()}, trace


def _build_backtrack_stages() -> tuple[StageSpec, StageSpec]:
    grasp_subgoal = make_align_to_target_constraint(
        "gripper_near_handle",
        KP_GRIP,
        KP_BODY,
        offset=(0.0, 0.0),
        tol_m=0.015,
        kind="subgoal",
    )
    grasp_invariant = make_keypoint_distance_constraint(
        "hold_handle_invariant",
        KP_GRIP,
        KP_BODY,
        max_dist_m=0.020,
        kind="invariant",
    )
    pour_subgoal = make_align_to_target_constraint(
        "spout_above_cup",
        KP_SPOUT,
        KP_CUP,
        offset=(0.0, 0.10),
        tol_m=0.015,
        kind="subgoal",
    )
    stage_0 = StageSpec(
        stage_id=0,
        name="grasp_handle",
        subgoal_constraints=(grasp_subgoal,),
    )
    stage_1 = StageSpec(
        stage_id=1,
        name="align_spout_above_cup",
        subgoal_constraints=(pour_subgoal,),
        persistent_invariants={0: (grasp_invariant,)},
    )
    return stage_0, stage_1


def run_backtrack() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Demonstrate hysteresis band, bounded backtrack recovery, budget abort, and NaN latch."""
    stages = _build_backtrack_stages()
    cup = (0.50, 0.18)

    # Sub-trace A: hysteresis absorbs 0.04m slip (viol=0.02 <= bt_tol=0.03),
    # 0.08m slip triggers BACKTRACK_TO_0, then re-grasp reaches DONE_NEEDS_INDEPENDENT_VERIFY.
    mon_recover = BoundedBacktrackMonitor(stages, sat_tol=0.0, bt_tol=0.03, max_backtracks=3)
    recovery_frames: list[tuple[str, Keypoints]] = [
        ("grasped", ((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), cup, (0.11, 0.18))),
        ("minor_slip_in_hysteresis", ((0.20, 0.26), (0.32, 0.28), (0.20, 0.36), cup, (0.16, 0.26))),
        ("major_slip_triggers_bt", ((0.25, 0.26), (0.37, 0.28), (0.25, 0.36), cup, (0.17, 0.26))),
        ("regrasp_ok", ((0.25, 0.26), (0.37, 0.28), (0.25, 0.36), cup, (0.25, 0.26))),
        ("spout_aligned_verify", ((0.38, 0.26), (0.50, 0.28), (0.38, 0.36), cup, (0.38, 0.26))),
    ]
    recover_log: list[dict[str, Any]] = []
    for label, kp in recovery_frames:
        res = mon_recover.step(kp)
        recover_log.append({"frame": label, **res.to_dict()})

    # Sub-trace B: repeated major slips exhaust max_backtracks=2 -> ABORT_BACKTRACK_BUDGET.
    mon_abort = BoundedBacktrackMonitor(stages, sat_tol=0.0, bt_tol=0.03, max_backtracks=2)
    abort_frames: list[tuple[str, Keypoints]] = [
        ("grasp_1", ((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), cup, (0.10, 0.18))),
        ("slip_1", ((0.20, 0.24), (0.32, 0.26), (0.20, 0.34), cup, (0.12, 0.24))),
        ("grasp_2", ((0.20, 0.24), (0.32, 0.26), (0.20, 0.34), cup, (0.20, 0.24))),
        ("slip_2", ((0.30, 0.24), (0.42, 0.26), (0.30, 0.34), cup, (0.22, 0.24))),
        ("grasp_3", ((0.30, 0.24), (0.42, 0.26), (0.30, 0.34), cup, (0.30, 0.24))),
        ("slip_3_exhaust", ((0.35, 0.24), (0.47, 0.26), (0.35, 0.34), cup, (0.25, 0.24))),
    ]
    abort_log: list[dict[str, Any]] = []
    for label, kp in abort_frames:
        res = mon_abort.step(kp)
        abort_log.append({"frame": label, **res.to_dict()})

    # Sub-trace C: NaN keypoint trips UNKNOWN_STATE fail-closed latch.
    mon_nan = BoundedBacktrackMonitor(stages, sat_tol=0.0, bt_tol=0.03, max_backtracks=3)
    nan_res = mon_nan.step(((0.10, 0.18), (math.nan, 0.20), (0.10, 0.28), cup, (0.10, 0.18)))
    after_nan_res = mon_nan.step(((0.10, 0.18), (0.22, 0.20), (0.10, 0.28), cup, (0.10, 0.18)))
    nan_log = [
        {"frame": "nan_obs", **nan_res.to_dict()},
        {"frame": "post_nan_remains_latched", **after_nan_res.to_dict()},
    ]

    trace = [
        {"experiment": "backtrack", "subtrace": "recover", **entry} for entry in recover_log
    ] + [
        {"experiment": "backtrack", "subtrace": "abort", **entry} for entry in abort_log
    ] + [
        {"experiment": "backtrack", "subtrace": "nan", **entry} for entry in nan_log
    ]
    summary = {
        "experiment": "backtrack",
        "hysteresis": {"sat_tol": 0.0, "bt_tol": 0.03},
        "recover_trace": recover_log,
        "abort_trace": abort_log,
        "nan_trace": nan_log,
    }
    return summary, trace


_RUNNERS = {
    "nominal": run_nominal,
    "detour": run_detour,
    "conflict-obstacle": run_conflict_obstacle,
    "conflict-contradiction": run_conflict_contradiction,
    "backtrack": run_backtrack,
}


def run_experiments(selection: str = "all") -> tuple[dict[str, Any], list[dict[str, Any]]]:
    names = list(EXPERIMENT_NAMES) if selection == "all" else [selection]
    results: dict[str, Any] = {}
    traces: list[dict[str, Any]] = []
    for name in names:
        summary, trace = _RUNNERS[name]()
        results[name] = summary
        traces.extend(trace)
    payload = {
        "python_version": platform.python_version(),
        "sandbox_scope": "2D SE(2) pure-CPU educational sandbox; not a 3D SE(3) DINOv2/VLM/OmniGibson reproduction",
        "parameters_note": "All geometry, obstacle radii, margins, and tolerances are idealized educational example parameters (NOT hardware calibration values).",
        "experiments": results,
    }
    return payload, traces


def _format_human(payload: dict[str, Any]) -> str:
    lines = [
        f"=== ReKep-Style 2D SE(2) Constraint Sandbox (Python {payload['python_version']}) ===",
        f"Note: {payload['parameters_note']}",
        "",
    ]
    exps = payload["experiments"]

    if "nominal" in exps:
        sub = exps["nominal"]["subgoal"]
        path = exps["nominal"]["path"]
        sub_pose = (
            f"({sub['pose']['x']:.4f}, {sub['pose']['y']:.4f}, {sub['pose']['theta']:.4f})"
            if sub["pose"] is not None
            else "None"
        )
        lines.append(
            f"[nominal] subgoal={sub['status']} safe={sub['safe_to_execute']} "
            f"max_viol={sub['max_hard_violation']:.2e} pose={sub_pose}"
        )
        p_len = f"{path['path_length_m']:.4f}m" if path["path_length_m"] is not None else "None"
        p_viol = f"{path['max_hard_violation']:.2e}" if path["max_hard_violation"] is not None else "None"
        lines.append(
            f"          path={path['status']} safe={path['safe_to_execute']} "
            f"init={path['selected_init']} len={p_len} "
            f"max_viol={p_viol} iters={path['iterations']}"
        )

    if "detour" in exps:
        d = exps["detour"]
        so = d["straight_only"]
        path = d["path"]
        if so["max_hard_violation"] is not None:
            lines.append(
                f"[detour]  straight_only={so['status']} safe={so['safe_to_execute']} "
                f"max_viol={so['max_hard_violation']:.4e}"
            )
        else:
            lines.append(f"[detour]  straight_only={so['status']} safe={so['safe_to_execute']}")
        min_d = f"{d['min_body_dist_m']:.4f}m" if d["min_body_dist_m"] is not None else "None"
        p_len = f"{path['path_length_m']:.4f}m" if path["path_length_m"] is not None else "None"
        p_viol = f"{path['max_hard_violation']:.2e}" if path["max_hard_violation"] is not None else "None"
        lines.append(
            f"          multi_init={path['status']} safe={path['safe_to_execute']} "
            f"init={path['selected_init']} len={p_len} "
            f"min_body_dist={min_d} (req>={d['required_clearance_m']:.3f}m) max_viol={p_viol}"
        )

    for key in ("conflict-obstacle", "conflict-contradiction"):
        if key in exps:
            sub = exps[key]["subgoal"]
            conf_names = [f"{c['name']}={c['residual']:.4f}" for c in sub["conflicting_constraints"]]
            lines.append(
                f"[{key}] status={sub['status']} safe={sub['safe_to_execute']} "
                f"pose={sub['pose']} conflicts=[{', '.join(conf_names)}]"
            )

    if "backtrack" in exps:
        b = exps["backtrack"]
        rec_actions = [f"{e['frame']}:{e['action']}" for e in b["recover_trace"]]
        abt_actions = [f"{e['frame']}:{e['action']}" for e in b["abort_trace"]]
        nan_actions = [f"{e['frame']}:{e['action']}" for e in b["nan_trace"]]
        lines.append(f"[backtrack:recover] {' -> '.join(rec_actions)}")
        lines.append(f"[backtrack:abort]   {' -> '.join(abt_actions)}")
        lines.append(f"[backtrack:nan]     {' -> '.join(nan_actions)}")

    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Pure-CPU 2D SE(2) ReKep-style relational keypoint constraint sandbox."
    )
    parser.add_argument(
        "--experiment",
        choices=("all",) + EXPERIMENT_NAMES,
        default="all",
        help="Experiment scenario to run (default: all).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print structured JSON summary instead of human-readable report.",
    )
    parser.add_argument(
        "--trace-out",
        type=Path,
        default=None,
        help="Optional output path for JSONL waypoint/iteration/monitor trace.",
    )
    args = parser.parse_args(argv)

    payload, traces = run_experiments(args.experiment)
    if args.trace_out is not None:
        args.trace_out.parent.mkdir(parents=True, exist_ok=True)
        with args.trace_out.open("w", encoding="utf-8") as handle:
            for row in traces:
                handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True))
    else:
        print(_format_human(payload))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
