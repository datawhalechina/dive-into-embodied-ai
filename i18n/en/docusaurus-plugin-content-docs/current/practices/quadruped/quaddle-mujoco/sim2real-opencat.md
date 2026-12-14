---
title: "11. Sim2Real (Part 1): OpenCat Protocol, Serial Bridge & Bench Safety"
sidebar_position: 12
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Bridge the sim-to-real interface on Petoi Quaddle using OpenCat serial tokens, rate limiting, watchdog auto-stop, latched E-stop, and hardware-free trace replay."
---

# 11. Sim2Real (Part 1): OpenCat Protocol, Serial Bridge & Bench Safety

Before powering real servos on a desk, validate every communication guard offline. Module 5 delivers a **hardware-ready Sim2Real interface & acceptance kit**: verify throttling, watchdog timeouts, E-stop latching, and simulation trace replays without hardware first, then switch `dry_run=False` with a real serial port when hardware arrives.

## 1. Four Core Sim-vs-Real Differences \{#sim-vs-real}

| Layer | MuJoCo Simulation | Physical Petoi Quaddle | Transfer Strategy |
| :--- | :--- | :--- | :--- |
| **Low-level gaits (L1)** | `CPGStepper` (50–100 Hz servo angles) | Onboard OpenCat firmware gaits | Map discrete Skill Tokens 1:1 to OpenCat instead of porting sim CPG |
| **Reverse & steering** | Wheel ratchet lacks reliable reverse | Native OpenCat `kbwF` / `kbkF` & tuned turns | Start from the verified 4-skill core subset, then expand |
| **Springs & latency** | Uncalibrated torsion springs, zero UART lag | Real spring preload, battery sag, 115200-baud lag | Measure real latencies & braking distance and feed back into sim (Ch 12) |
| **State & localization** | Ground-truth `pose`, `bearing`, `dist` | Requires overhead camera or onboard vision module | Keep observation schema fixed; swap sensor adapters (Ch 12) |

## 2. OpenCat Serial Token Mapping \{#opencat-protocol}

Based on the [Petoi Serial Protocol](https://docs.petoi.com/apis/serial-protocol) and [Petoi Quaddle specifications](https://www.petoi.com/pages/quaddle-educational-robot-kit), `opencat_bridge.py` maps unified course skills as follows:

| Course Skill | OpenCat Token | Meaning | Tier |
| :--- | :---: | :--- | :--- |
| `forward` | `kwkF` | Walk forward | Core 4-skill VLA / Harness contract |
| `steer_L` | `ktrL` | Turn left | Core 4-skill VLA / Harness contract |
| `steer_R` | `ktrR` | Turn right | Core 4-skill VLA / Harness contract |
| `stop` / `safe_stop` | `kbalance` | Hold balanced stance | Core 4-skill VLA / Harness contract |
| `stand` / `rest` / `calib` | `kup` / `krest` / `calib` | Stand, rest/relax, calibration pose | Extended posture & safety tokens |
| `backward` / `spin_L` / `spin_R` / `recover` | `kbkF` / `kvtL` / `kvtR` / `krc` | Reverse, pivot spin, recovery | Enable after confirming on physical firmware |

Always verify exact firmware version and supported tokens over a bench serial terminal before closing the loop on physical hardware.

## 3. Four Safety Guards in `OpenCatBridge` \{#bridge-guards}

1. **Deduplication & rate limiting** (`dedupe=True`, `min_interval_s=0.2`): suppresses repeated non-stop commands from a 10 Hz VLA while **always exempting `stop / safe_stop / stand`** for zero-latency braking.
2. **Watchdog auto-stop** (`watchdog_timeout_s=1.5`): `check_watchdog()` automatically emits `kbalance` if upstream commands stall.
3. **Latched E-stop** (`estop()` / `reset_estop()`): immediately transmits `kbalance` and blocks all motion commands until explicitly reset.
4. **Structured JSONL TX logs** (`log_path`): records every transmitted and suppressed command with timestamps for post-run alignment against Harness traces.

## 4. Hardware-Free Dry-Run Self-Test & Trace Replay \{#reproduce}

```bash
cd codes/practices/quadruped/quaddle-mujoco

# 1. Self-test mapping, dedupe, throttling, watchdog, and E-stop latch
.venv-rl/bin/python opencat_bridge.py --selftest

# 2. Replay Chapter 10 trace.json through OpenCatBridge in dry-run mode
.venv-rl/bin/python opencat_bridge.py \
  --replay-trace outputs/vla-harness-cpu/stop_on_green-expert-seed7000/trace.json \
  --min-interval 0.2 --watchdog 1.5 \
  --log-jsonl outputs/opencat-replay.jsonl
```

Expected signals: `--selftest` reports `"selftest": "PASS"` (`transmitted: 6, suppressed: 3`), and `--replay-trace` verifies every emitted token and clean `kbalance` termination.

## 5. Pre-Power Bench Safety Checklist \{#bench-checklist}

- [ ] **Elevated stand test first**: verify `calib`, `kup`, `kbalance`, `kwkF`, `ktrL`, `ktrR` with feet off the ground;
- [ ] **Battery check**: avoid low-voltage runs that skew turning bias and latency;
- [ ] **Arena barriers & physical kill**: enclose the desktop arena and keep physical power cutoff / `estop()` within reach;
- [ ] **Disconnect drill**: halt heartbeat transmission mid-walk and verify `watchdog_timeout_s` reliably triggers `kbalance`.

Continue to the final chapter: [Chapter 12: System ID, Vision Localization & Staged Acceptance](./sim2real-acceptance).
