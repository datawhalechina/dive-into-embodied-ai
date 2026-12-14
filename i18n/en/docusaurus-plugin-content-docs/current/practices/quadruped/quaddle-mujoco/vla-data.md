---
title: "6. VLA Hierarchy & Data Engineering"
sidebar_position: 7
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Design the 10Hz SmolVLA + 50Hz CPG + 1kHz physics hierarchy in the unified quaddle-mujoco environment, covering discrete skill tokens, expert validation, and LeRobot v3.0 collection."
---

# 6. VLA Hierarchy & Data Engineering

Chapters 1–5 built the robot's low-level locomotion stack. Now we enter **Layer L3 (Vision-Language-Action)**—consolidated exclusively in **`codes/practices/quadruped/quaddle-mujoco/`** (no mixing with the archived `cs123` VLA prototype)—to make Quaddle understand natural language instructions such as `"walk to the red block"`.

## Three-Frequency Hierarchy \{#hierarchy}

Running a 450M-parameter VLM directly at 100 Hz on raw servo angles wastes GPU bandwidth and destabilizes closed-chain gaits. Instead, we separate rates cleanly:

```mermaid
flowchart TB
    VLA["L3 SmolVLA High-Level Policy (10 Hz, 450M)<br/>Input: 3x 320x320 RGB + 8D State + Language Instruction<br/>Output: 2D Action [vx_dir, wz_dir] quantized to Skill Tokens"]
    CPG["L1 Lookup CPG Executor (50 Hz, Training-Free)<br/>Maps forward / steer_L / steer_R / stop to duty-asymmetric leg waves<br/>with 0.4s switch dwell and 1.5s startup ramp"]
    SIM["L0 MuJoCo Closed-Chain Physics (1 kHz)<br/>4 Servo Position Targets + Passive Linkages + Wheel Feet"]

    VLA -->|"High-level intent every 0.1s"| CPG
    CPG -->|"Servo targets every 0.02s"| SIM
```

- **L1 handles high-rate stability**: native duty-asymmetric steering turns at `1.22 rad/s` (left) and `0.61 rad/s` (right) within a `~2.6 cm` radius without tipping.
- **L3 handles color & language grounding**: SmolVLA reads three camera streams (`overhead`, `front`, `oblique`) and selects `forward / steer_L / steer_R / stop`.
- **Clean Sim2Real seam**: these four discrete skills map 1:1 to OpenCat firmware tokens `kwkF / ktrL / ktrR / kbalance` (Chapter 11).

## Why 2D Skill Tokens Beat Continuous Velocities in Simulation \{#action-space}

1. **Physical feasibility**: Quaddle's wheel-foot ratchet in simulation has no reliable lateral strafe or reverse gear; continuous `(vx, vy, ω)` exposes unreachable action regions.
2. **Conservative Flow Matching magnitudes**: denoised outputs often sit near `±0.4` rather than `±1.0`, so `eval_rollout_v5.quantize()` uses relative comparison + mutual exclusion (`max(|vx|,|wz|) < 0.12 → stop`, `|wz| > 0.5` or `(|wz| >= |vx| and |wz| > 0.15) → steer_L/R`, else `forward` when `vx > 0`).

| Skill Token | Action `[vx_dir, wz_dir]` | Low-level execution (Sim / Hardware) |
| :--- | :---: | :--- |
| `forward` | `(1.0, 0.0)` | Nominal CPG walk (`69.8 mm/s`, `0.86 mm` bounce) / `kwkF` |
| `steer_L` | `(0.0, +1.0)` | Duty-asymmetric left pivot / `ktrL` |
| `steer_R` | `(0.0, -1.0)` | Duty-asymmetric right pivot / `ktrR` |
| `stop` | `(0.0, 0.0)` | Balanced stance (`< 12 cm` arrival) / `kbalance` |

## Observation Schema & Privileged State \{#observation}

Logged at `10 Hz` in LeRobot v3.0 format:
- `observation.images.camera1/2/3`: three `320×320` RGB videos (`overhead`, `front`, `oblique`).
- `observation.state`: `float32[8]` = `[4 servo angles, vx, wz, bearing, dist]`.
- `action`: `float32[2]` = `[vx_dir, wz_dir]`.
- `task`: natural language string `"walk to the {color} block"`.

:::caution[Explicit Privileged Information: `bearing` & `dist`]

`state[6:8]` (`bearing`, `dist`) comes from simulator ground truth so a 450M model converges cleanly from ~400 demonstrations. On hardware, Chapter 12 replaces these channels with overhead camera localization or an onboard target-color tracker.

:::

## Four Data Engineering Rules (`collect_v5.py`) \{#expert-design}

First verify the scripted expert itself solves the task (**21/21 arrival, zero falls** across two seed suites). Then apply four rules during collection:
1. **50% rear-target oversampling** (`±30°` behind the robot) to force large reorientation maneuvers;
2. **Per-episode randomized deadzone (`±12°–40°`)** to smooth the turn/forward boundary;
3. **Minimum `0.4 s` switch dwell** to prevent amplitude-ramp chatter near the target;
4. **Recovery + `seq-depart` augmentation**: 252 nominal + 100 perturbed recovery (`--recovery 6.0`) + 48 `collect_seq_depart.py` episodes = **400 total episodes**.

## Reproduce Collection Smoke Test \{#reproduce}

```bash
# 1. Verify locked LeRobot 0.6.1 CUDA environment
cd codes/practices/vla/act
uv sync --frozen
uv run --no-sync python -c "import torch; print('CUDA:', torch.cuda.is_available())"

# 2. Switch to quaddle-mujoco and run a 10-episode smoke collection
cd ../../quadruped/quaddle-mujoco
MUJOCO_GL=egl ../../vla/act/.venv/bin/python collect_v5.py \
  --episodes 10 --repo-id local/quaddle_nav_smoke --root outputs/dataset_smoke --seed 5000
```

Continue to [Chapter 7: SmolVLA Fine-Tuning, 8.2× Speedup & Temporal Ensembling](./vla-training).
