"""Deterministic unit tests for the pure-CPU 3D mass-spring cloth sandbox."""

from __future__ import annotations

import ast
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SANDBOX_DIR = Path(__file__).resolve().parent.parent
if str(SANDBOX_DIR) not in sys.path:
    sys.path.insert(0, str(SANDBOX_DIR))

from cloth_sim import (  # noqa: E402
    ClothConfig,
    ClothState,
    PinSchedule,
    build_springs,
    count_springs_by_kind,
    create_flat_state,
    default_compare_configs,
    default_fold_setup,
    default_overstretch_setup,
    detect_instability,
    run_simulation,
)


class TestPureStdlib(unittest.TestCase):
    def test_zero_third_party_dependencies(self) -> None:
        stdlib = set(sys.stdlib_module_names)
        local_modules = {"cloth_sim", "run_sandbox"}
        py_files = [
            SANDBOX_DIR / "cloth_sim.py",
            SANDBOX_DIR / "run_sandbox.py",
            SANDBOX_DIR / "tests" / "__init__.py",
            SANDBOX_DIR / "tests" / "test_cloth_sandbox.py",
        ]
        for path in py_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertIn(top, stdlib | local_modules, f"{path}: disallowed import {top}")


class TestClothPhysicsAndTopology(unittest.TestCase):
    def test_topology_spring_counts(self) -> None:
        for n in (4, 6):
            cfg = ClothConfig(grid_size=n)
            springs = build_springs(cfg)
            counts = count_springs_by_kind(springs)
            self.assertEqual(counts["structural"], 2 * n * (n - 1))
            self.assertEqual(counts["shear"], 2 * (n - 1) * (n - 1))
            self.assertEqual(counts["bending"], 2 * n * (n - 2))
            self.assertEqual(len(springs), sum(counts.values()))

    def test_flat_rest_equilibrium(self) -> None:
        cfg = ClothConfig(grid_size=6, dt_s=0.002, steps=400, z_init_m=0.0)
        res = run_simulation("rest", cfg, PinSchedule(mode="rest"))
        self.assertFalse(res.unstable)
        self.assertFalse(res.nan_or_inf)
        self.assertLess(res.max_stretch_ratio or 0.0, 1.001)
        self.assertLess(res.ground_penetration_max_m or 0.0, 0.002)
        self.assertLess(res.max_speed_m_s or 0.0, 0.05)

    def test_ground_penalty_support_prevents_tunneling(self) -> None:
        cfg = ClothConfig(grid_size=6, dt_s=0.002, steps=500, z_init_m=0.12)
        res = run_simulation("drop", cfg, PinSchedule(mode="rest"))
        self.assertFalse(res.unstable)
        self.assertLess(res.ground_penetration_max_m or 0.0, 0.025)
        self.assertGreater(res.min_z_m or 0.0, -0.025)

    def test_deterministic_replay(self) -> None:
        cfg, sched = default_fold_setup()
        r1 = run_simulation("fold", cfg, sched)
        r2 = run_simulation("fold", cfg, sched)
        self.assertEqual(r1.to_public_dict(), r2.to_public_dict())
        self.assertEqual(r1._final_positions, r2._final_positions)

    def test_semi_implicit_fold_convergence(self) -> None:
        cfg, sched = default_fold_setup()
        res = run_simulation("fold", cfg, sched)
        self.assertFalse(res.unstable, f"unexpected instability: {res.instability_reasons}")
        self.assertEqual(res.steps_completed, res.steps_requested)
        self.assertGreater(res.fold_progress or 0.0, 0.75)
        self.assertGreater(res.fold_angle_deg or 0.0, 120.0)
        self.assertLess(res.corner_gap_m or 99.0, 0.12)
        self.assertLess(res.max_stretch_ratio or 99.0, cfg.max_stretch_ratio)
        self.assertLess(res.ground_penetration_max_m or 99.0, 0.01)


class TestInstabilityDetectorsAndCLI(unittest.TestCase):
    def test_overstretch_detector_triggers(self) -> None:
        cfg, sched = default_overstretch_setup()
        res = run_simulation("overstretch", cfg, sched)
        self.assertTrue(res.unstable)
        self.assertTrue(res.stretch_limit_exceeded)
        self.assertIn("stretch_limit_exceeded", res.instability_reasons)
        self.assertIsNotNone(res.trigger_step)
        self.assertGreater(res.max_stretch_ratio or 0.0, cfg.max_stretch_ratio)

    def test_explicit_euler_diverges_while_semi_implicit_stays_stable(self) -> None:
        cfg_semi, cfg_exp, sched, ripple_z = default_compare_configs()
        res_semi = run_simulation(
            "compare_semi_implicit", cfg_semi, sched, initial_perturbation_z=ripple_z
        )
        res_exp = run_simulation(
            "compare_explicit", cfg_exp, sched, initial_perturbation_z=ripple_z
        )
        self.assertFalse(res_semi.unstable, f"semi_implicit failed: {res_semi.instability_reasons}")
        self.assertEqual(res_semi.steps_completed, res_semi.steps_requested)
        self.assertTrue(res_exp.unstable)
        self.assertTrue(res_exp.energy_exploded or res_exp.nan_or_inf or res_exp.stretch_limit_exceeded)
        self.assertLess(res_exp.steps_completed, res_exp.steps_requested)

    def test_nan_inf_detector_catches_corrupted_state(self) -> None:
        cfg = ClothConfig(grid_size=4)
        springs = build_springs(cfg)
        base = create_flat_state(cfg)
        for bad in (float("nan"), float("inf")):
            pos = list(base.positions)
            pos[0] = (bad, 0.0, 0.0)
            st = ClothState(positions=pos, velocities=list(base.velocities))
            rep = detect_instability(st, springs, cfg, energy_ref_j=0.1)
            self.assertTrue(rep.unstable)
            self.assertTrue(rep.nan_or_inf)
            self.assertIn("nan_or_inf", rep.reasons)

    def test_energy_divergence_detector(self) -> None:
        cfg = ClothConfig(grid_size=4, energy_explosion_ratio=10.0, energy_floor_j=0.05)
        springs = build_springs(cfg)
        base = create_flat_state(cfg)
        # Inject huge uniform velocity so stretch stays 1.0 but kinetic energy explodes.
        vel = [(20.0, 0.0, 0.0) for _ in base.velocities]
        st = ClothState(positions=list(base.positions), velocities=vel)
        rep = detect_instability(st, springs, cfg, energy_ref_j=0.05)
        self.assertTrue(rep.unstable)
        self.assertTrue(rep.energy_exploded)
        self.assertFalse(rep.stretch_limit_exceeded)
        self.assertIn("energy_exploded", rep.reasons)

    def test_cli_experiments_and_json_output(self) -> None:
        script = SANDBOX_DIR / "run_sandbox.py"
        for exp in ("fold", "overstretch", "compare", "all"):
            proc = subprocess.run(
                [sys.executable, str(script), "--experiment", exp, "--json"],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            data = json.loads(proc.stdout)
            if exp == "all":
                self.assertEqual(set(data.keys()), {"fold", "overstretch", "compare"})
            else:
                self.assertIn(exp, data)
            for key, items in data.items():
                self.assertIsInstance(items, list)
                self.assertGreaterEqual(len(items), 1)
                for row in items:
                    self.assertIn("unstable", row)
                    self.assertIn("n_springs", row)
                    self.assertEqual(key in ("fold", "overstretch", "compare"), True)

    def test_cli_trace_jsonl_export(self) -> None:
        script = SANDBOX_DIR / "run_sandbox.py"
        with tempfile.TemporaryDirectory() as tmp:
            trace_file = Path(tmp) / "fold_trace.jsonl"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(script),
                    "--experiment",
                    "fold",
                    "--trace-out",
                    str(trace_file),
                    "--json",
                ],
                cwd=str(SANDBOX_DIR),
                capture_output=True,
                text=True,
                check=True,
            )
            summary = json.loads(proc.stdout)["fold"][0]
            self.assertFalse(summary["unstable"])
            self.assertEqual(summary["trace_rows"], 750)
            lines = trace_file.read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(lines), 750)
            prev_step = 0
            prev_t = -1.0
            for line in lines:
                self.assertNotIn("NaN", line)
                self.assertNotIn("Infinity", line)
                row = json.loads(line)
                self.assertGreater(row["step"], prev_step)
                self.assertGreater(row["time_s"], prev_t)
                self.assertTrue(math.isfinite(row["total_energy_j"]))
                prev_step = row["step"]
                prev_t = row["time_s"]
            last = json.loads(lines[-1])
            self.assertGreater(last["fold_angle_deg"], 120.0)


if __name__ == "__main__":
    unittest.main()
