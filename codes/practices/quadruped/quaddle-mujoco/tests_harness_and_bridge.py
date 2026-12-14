"""End-to-end verification tests for Quaddle OpenCatBridge & Embodied Harness.

Runs on CPU with MuJoCo (no GPU, no API key, no physical robot required):
  .venv-rl/bin/python tests_harness_and_bridge.py
"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

from harness.mission_runner import main as run_harness_cli
from opencat_bridge import replay_trace, run_selftest


def test_opencat_bridge_selftest() -> None:
    res = run_selftest()
    assert res["transmitted"] == 6
    assert res["suppressed"] == 3


def test_inspection_harness_faults() -> None:
    with tempfile.TemporaryDirectory(prefix="quaddle_insp_") as tmp:
        out = Path(tmp) / "run"
        rc = run_harness_cli(
            [
                "--suite",
                "inspection",
                "--scenario",
                "combined",
                "--mode",
                "event",
                "--seeds",
                "0",
                "--output",
                str(out),
            ]
        )
        assert rc == 0
        summary = json.loads((out / "summary.json").read_text(encoding="utf-8"))
        assert len(summary) == 1
        assert summary[0]["verified"] is True, summary[0]
        assert summary[0]["false_completion"] is False
        assert summary[0]["contact_ticks"] == 0
        assert (out / "index.html").exists()

        replay_res = replay_trace(out / "combined-0-event" / "trace.json")
        assert replay_res["transmitted"] > 0

        out_blocked = Path(tmp) / "blocked"
        rc = run_harness_cli(
            [
                "--suite",
                "inspection",
                "--scenario",
                "blocked",
                "--mode",
                "event",
                "--seeds",
                "0",
                "--output",
                str(out_blocked),
            ]
        )
        assert rc == 0
        summary_b = json.loads((out_blocked / "summary.json").read_text(encoding="utf-8"))
        assert summary_b[0]["claimed"] is False
        assert summary_b[0]["contact_ticks"] == 0


def test_vla_in_harness_and_opencat_replay() -> None:
    with tempfile.TemporaryDirectory(prefix="quaddle_vla_h_") as tmp:
        out = Path(tmp) / "vla"
        rc = run_harness_cli(
            [
                "--suite",
                "vla_mission",
                "--task",
                "stop_on_green",
                "--skill-backend",
                "expert",
                "--seeds",
                "7000",
                "--inject-stale",
                "--export-opencat",
                "--output",
                str(out),
            ]
        )
        assert rc == 0
        summary = json.loads((out / "summary.json").read_text(encoding="utf-8"))
        assert len(summary) == 1
        rec = summary[0]
        assert rec["verified"] is True, rec
        assert rec["stale_rejects"] == 1, rec
        assert rec["opencat"]["transmitted"] > 0

        trace_path = out / "stop_on_green-expert-seed7000" / "trace.json"
        replayed = replay_trace(trace_path)
        assert replayed["transmitted"] > 0


if __name__ == "__main__":
    test_opencat_bridge_selftest()
    print("[PASS] opencat_bridge selftest")
    test_inspection_harness_faults()
    print("[PASS] inspection harness combined + blocked")
    test_vla_in_harness_and_opencat_replay()
    print("[PASS] vla-in-harness + stale guard + opencat replay")
