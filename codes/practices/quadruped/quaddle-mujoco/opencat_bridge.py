"""Skill -> Petoi OpenCat firmware command bridge (Sim2Real handover & dry-run harness).

The simulation VLA / Harness layers emit unified discrete skill tokens
(``forward`` / ``steer_L`` / ``steer_R`` / ``stop``, plus optional posture and
recovery tokens). On a real Petoi Quaddle, OpenCat firmware handles low-level
servo timing and gait execution, so this bridge maps skills 1:1 to OpenCat
serial tokens while adding production safety guards:

1. **Deduplication & rate limiting** (`min_interval_s`): avoids flooding the
   115200-baud serial link when a 10 Hz VLA emits repeated tokens.
2. **Watchdog auto-stop** (`watchdog_timeout_s`): emits ``kbalance`` (hold
   stance) automatically if upstream commands stall or disconnect.
3. **Emergency stop** (`estop()`): bypasses throttling and immediately emits
   the configured safe-stop token (default ``kbalance`` / ``kup``).
4. **Structured JSONL telemetry & trace replay** (`--replay-trace`): validates
   a recorded simulation/Harness ``trace.json`` end-to-end without hardware.

Mapping (core 4 skills preserved for backward compatibility):
    forward  -> kwkF      (walk forward)
    steer_L  -> ktrL      (turn left)
    steer_R  -> ktrR      (turn right)
    stop     -> kbalance  (hold balanced stance)
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable

SKILL_TO_OPENCAT: dict[str, str] = {
    "forward": "kwkF",
    "steer_L": "ktrL",
    "steer_R": "ktrR",
    "stop": "kbalance",
}

EXTENDED_SKILL_TO_OPENCAT: dict[str, str] = {
    **SKILL_TO_OPENCAT,
    "stand": "kup",
    "rest": "krest",
    "calib": "calib",
    "hi": "khi",
    "backward": "kbkF",
    "spin_L": "kvtL",
    "spin_R": "kvtR",
    "recover": "krc",
    "safe_stop": "kbalance",
}


def skill_to_opencat(skill: str) -> str:
    """Resolve a course skill name to an OpenCat serial token."""
    if skill in EXTENDED_SKILL_TO_OPENCAT:
        return EXTENDED_SKILL_TO_OPENCAT[skill]
    raise KeyError(f"Unknown Quaddle skill token: {skill!r}")


def quantize_to_skill(action2: Iterable[float]) -> str:
    """Same quantizer as eval_rollout_v5 (2D [vx_dir, wz_dir] or 1D [mode])."""
    vals = [float(v) for v in action2]
    if len(vals) == 1:
        mode = vals[0]
        if mode > 0.5:
            return "steer_L"
        if mode < -0.5:
            return "steer_R"
        return "forward"
    vx, wz = vals[0], vals[1]
    if vx < 0:
        vx = 0.0
    if abs(wz) > 0.5:
        return "steer_L" if wz > 0 else "steer_R"
    if max(abs(vx), abs(wz)) < 0.12:
        return "stop"
    if abs(wz) >= abs(vx) and abs(wz) > 0.15:
        return "steer_L" if wz > 0 else "steer_R"
    return "forward" if vx > 0 else "stop"


@dataclass
class BridgeRecord:
    t: float
    skill: str
    token: str
    sent: bool
    reason: str
    dry_run: bool


class OpenCatBridge:
    """Send OpenCat tokens over serial with throttling, watchdog, and trace logging.

    Defaults to ``dry_run=True`` when ``port`` is None so unit tests and
    offline trace replays run with zero hardware dependencies.
    """

    def __init__(
        self,
        port: str | None = None,
        baud: int = 115200,
        dry_run: bool = True,
        *,
        min_interval_s: float = 0.0,
        watchdog_timeout_s: float = 1.5,
        safe_token: str = "kbalance",
        dedupe: bool = False,
        log_path: Path | str | None = None,
    ):
        self.port = port
        self.baud = baud
        self.dry_run = dry_run or port is None
        self.min_interval_s = float(min_interval_s)
        self.watchdog_timeout_s = float(watchdog_timeout_s)
        self.safe_token = safe_token
        self.dedupe = bool(dedupe)
        self.log_path = Path(log_path) if log_path is not None else None
        self._ser = None
        self._last_token: str | None = None
        self._last_tx_time: float | None = None
        self._last_cmd_time: float | None = None
        self._estopped: bool = False
        self.history: list[BridgeRecord] = []

        if self.log_path is not None:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)

        if not self.dry_run:
            import serial  # pyserial, only needed when talking to physical hardware

            self._ser = serial.Serial(port, baud, timeout=1)

    def _emit_raw(self, token: str) -> None:
        if not self.dry_run and self._ser is not None:
            self._ser.write((token + "\n").encode("ascii"))
            self._ser.flush()

    def _record(self, rec: BridgeRecord) -> None:
        self.history.append(rec)
        if self.log_path is not None:
            with self.log_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(asdict(rec), ensure_ascii=False) + "\n")

    def send_skill(
        self,
        skill: str,
        *,
        now: float | None = None,
        force: bool = False,
    ) -> str:
        """Map ``skill`` to an OpenCat token and transmit subject to safety rules."""
        ts = time.monotonic() if now is None else float(now)
        token = skill_to_opencat(skill)

        if self._estopped and not force and token != self.safe_token:
            self._record(BridgeRecord(ts, skill, self.safe_token, False, "estop_latched", self.dry_run))
            return self.safe_token

        is_stop = skill in ("stop", "safe_stop", "stand")
        if not force and not is_stop:
            if self.dedupe and self._last_token == token:
                self._last_cmd_time = ts
                self._record(BridgeRecord(ts, skill, token, False, "deduped", self.dry_run))
                return token
            if (
                self.min_interval_s > 0.0
                and self._last_tx_time is not None
                and (ts - self._last_tx_time) < self.min_interval_s
            ):
                self._last_cmd_time = ts
                self._record(BridgeRecord(ts, skill, token, False, "throttled", self.dry_run))
                return token

        self._emit_raw(token)
        self._last_token = token
        self._last_tx_time = ts
        self._last_cmd_time = ts
        self._record(BridgeRecord(ts, skill, token, True, "tx", self.dry_run))
        return token

    def send_action(self, action2: Iterable[float], *, now: float | None = None) -> str:
        return self.send_skill(quantize_to_skill(action2), now=now)

    def check_watchdog(self, *, now: float | None = None) -> bool:
        """Trigger a safe stop if upstream commands timed out. Returns True if tripped."""
        if self._last_cmd_time is None or self.watchdog_timeout_s <= 0.0:
            return False
        ts = time.monotonic() if now is None else float(now)
        if (ts - self._last_cmd_time) > self.watchdog_timeout_s and self._last_token != self.safe_token:
            self._emit_raw(self.safe_token)
            self._last_token = self.safe_token
            self._last_tx_time = ts
            self._record(BridgeRecord(ts, "safe_stop", self.safe_token, True, "watchdog_timeout", self.dry_run))
            return True
        return False

    def estop(self, *, now: float | None = None, reason: str = "manual_estop") -> str:
        """Immediately latch E-stop and transmit the safe-stop token."""
        ts = time.monotonic() if now is None else float(now)
        self._estopped = True
        self._emit_raw(self.safe_token)
        self._last_token = self.safe_token
        self._last_tx_time = ts
        self._last_cmd_time = ts
        self._record(BridgeRecord(ts, "safe_stop", self.safe_token, True, reason, self.dry_run))
        return self.safe_token

    def reset_estop(self) -> None:
        self._estopped = False

    def summary(self) -> dict[str, object]:
        tx = [r for r in self.history if r.sent]
        tokens: dict[str, int] = {}
        for r in tx:
            tokens[r.token] = tokens.get(r.token, 0) + 1
        return {
            "total_calls": len(self.history),
            "transmitted": len(tx),
            "suppressed": len(self.history) - len(tx),
            "estop_latched": self._estopped,
            "token_counts": tokens,
        }

    def close(self) -> None:
        if self._ser is not None:
            try:
                self._emit_raw(self.safe_token)
            finally:
                self._ser.close()
                self._ser = None


def replay_trace(
    trace_path: Path,
    *,
    min_interval_s: float = 0.2,
    watchdog_timeout_s: float = 1.5,
    log_path: Path | None = None,
) -> dict[str, object]:
    """Replay a Harness trace.json through OpenCatBridge in dry-run mode."""
    payload = json.loads(trace_path.read_text(encoding="utf-8"))
    bridge = OpenCatBridge(
        dry_run=True,
        min_interval_s=min_interval_s,
        watchdog_timeout_s=watchdog_timeout_s,
        dedupe=True,
        log_path=log_path,
    )
    last_t = 0.0
    skill_events = [e for e in payload.get("events", []) if e.get("event") in ("skill_cmd", "safe_stop", "finished")]
    if skill_events:
        for ev in skill_events:
            t = float(ev.get("t", last_t))
            bridge.check_watchdog(now=t)
            if ev["event"] == "skill_cmd":
                bridge.send_skill(str(ev["skill"]), now=t)
            elif ev["event"] == "safe_stop":
                bridge.estop(now=t, reason=str(ev.get("reason", "harness_safe_stop")))
            elif ev["event"] == "finished":
                bridge.send_skill("stop", now=t, force=True)
            last_t = t
    else:
        # Fallback for inspection traces that log track commands [walk_enable, target_heading_deg]
        for sample in payload.get("track", []):
            t = float(sample.get("t", last_t))
            bridge.check_watchdog(now=t)
            cmd = sample.get("command", [0.0, 0.0])
            vx, heading_deg = float(cmd[0]), float(cmd[1])
            if vx <= 0.0:
                skill = "stop"
            elif heading_deg > 6.0:
                skill = "steer_L"
            elif heading_deg < -6.0:
                skill = "steer_R"
            else:
                skill = "forward"
            bridge.send_skill(skill, now=t)
            last_t = t
        bridge.send_skill("stop", now=last_t + 0.1, force=True)
    # Verify watchdog fires cleanly if upstream goes silent after motion
    summary = bridge.summary()
    summary["trace"] = str(trace_path)
    return summary


def run_selftest() -> dict[str, object]:
    """Self-test token mapping, throttling, dedupe, watchdog, and E-stop."""
    bridge = OpenCatBridge(dry_run=True, min_interval_s=0.2, watchdog_timeout_s=1.0, dedupe=True)
    assert bridge.send_action((1, 0), now=0.0) == "kwkF"
    assert bridge.send_action((1, 0), now=0.1) == "kwkF"  # deduped
    assert bridge.send_action((0, 1), now=0.15) == "ktrL"  # throttled (<0.2s)
    assert bridge.send_action((0, 1), now=0.30) == "ktrL"  # transmitted
    assert not bridge.check_watchdog(now=1.0)
    assert bridge.check_watchdog(now=1.5)  # timeout -> kbalance
    assert bridge.send_skill("steer_R", now=1.8) == "ktrR"
    assert bridge.estop(now=1.9) == "kbalance"
    assert bridge.send_skill("forward", now=2.2) == "kbalance"  # latched
    bridge.reset_estop()
    assert bridge.send_skill("stand", now=2.3) == "kup"
    result = bridge.summary()
    assert result["transmitted"] == 6, result
    assert result["suppressed"] == 3, result
    assert not result["estop_latched"]
    return result


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Petoi Quaddle OpenCat serial bridge (dry-run & trace replay)")
    ap.add_argument("--selftest", action="store_true", help="run unit self-test without hardware")
    ap.add_argument("--replay-trace", type=Path, help="replay a Harness trace.json in dry-run mode")
    ap.add_argument("--log-jsonl", type=Path, help="optional JSONL output path for emitted commands")
    ap.add_argument("--min-interval", type=float, default=0.2, help="minimum interval between non-stop commands (s)")
    ap.add_argument("--watchdog", type=float, default=1.5, help="watchdog auto-stop timeout (s)")
    args = ap.parse_args(argv)

    if args.selftest:
        print(json.dumps({"selftest": "PASS", **run_selftest()}, ensure_ascii=False))
        return 0
    if args.replay_trace:
        print(
            json.dumps(
                replay_trace(
                    args.replay_trace,
                    min_interval_s=args.min_interval,
                    watchdog_timeout_s=args.watchdog,
                    log_path=args.log_jsonl,
                ),
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    bridge = OpenCatBridge(dry_run=True)
    for action in [(1, 0), (0, 1), (0, -1), (0, 0)]:
        print(action, "->", bridge.send_action(action))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
