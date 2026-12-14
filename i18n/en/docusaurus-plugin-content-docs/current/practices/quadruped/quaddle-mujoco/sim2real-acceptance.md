---
title: "12. Sim2Real (Part 2): System ID, Vision Localization & Staged Acceptance"
sidebar_position: 13
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Complete Petoi Quaddle hardware handover blueprint: system identification table, two-stage vision localization replacing privileged state, unified replay logs, and 4-gate acceptance criteria."
---

# 12. Sim2Real (Part 2): System ID, Vision Localization & Staged Acceptance

Sending valid serial tokens is only half of Sim2Real. Physical deployment requires measuring real delays and drift, replacing simulator ground truth (`pose`, `bearing`, `dist`) with real cameras, and progressing through staged safety gates.

## 1. Measure the Gap First, Then Feed Back into Simulation \{#system-id}

| Identification Axis | Measurement Protocol | Metrics to Record on Hardware | Where It Feeds Back |
| :--- | :--- | :--- | :--- |
| **Motion response** | Record 5 runs each of forward, left/right turn, and stop across battery states and surfaces | Startup lag (ms), steady speed (mm/s), turn rates (°/s), braking distance (cm), lateral drift (cm/m) | Harness arrival tolerances, stage budgets & MuJoCo domain randomization |
| **End-to-end latency** | Timestamp command TX, first physical motion, stop TX, full standstill, and camera capture-to-receive | $T_{\mathrm{start}}$, $T_{\mathrm{stop}}$, $T_{\mathrm{cam}}$ distributions | `OpenCatBridge.min_interval_s`, settle wait window & `MAX_FRAME_AGE` |
| **Spatial calibration** | Compute overhead camera intrinsics and homography to arena coordinates | Reprojection error (px), ground pose accuracy (mm), station & ROI coordinates | Shared coordinate map between MuJoCo and physical desk arena |
| **Onboard vision (optional)** | Verify timestamped RGB streaming on optional AI vision module; calibrate tilt & FOV | Effective fps, detection range (cm), color pixel threshold | Calibrate `detect_marker_color()` and onboard inspection gate |

## 2. Replacing Privileged Simulation State in Two Stages \{#vision-localization}

```mermaid
flowchart LR
    subgraph P1["Stage 1: Overhead USB Camera (Fastest Bring-Up)"]
        OH["Fixed Overhead USB Camera"] --> TAG["Back-mounted AprilTag / ArUco -> (x, y, yaw)"]
        OH --> BLK["Red / Green / Blue Block Detector -> (x_t, y_t)"]
        TAG --> GEO["Compute Real bearing / dist + Frame Timestamp"]
        BLK --> GEO
    end
    subgraph P2["Stage 2: Optional Onboard Camera"]
        ONB["Onboard RGB Stream"] --> EVID["First-Person Marker Evidence + Frame-Age Gate"]
    end
    GEO --> H["Unified Harness / VLA Observation Interface"]
    EVID --> H
```

- **Stage 1 (Recommended first hardware milestone)**: a fixed overhead USB camera plus a printed AprilTag on Quaddle's back simultaneously delivers global pose for Harness relocalization, real `bearing/dist` for VLA, and timestamped ROI inspection evidence.
- **Stage 2 (Onboard extension)**: once an optional onboard RGB module streams verified timestamps, validate first-person evidence capture and `FRAME_STALE` recovery independently.

## 3. Unified Replay Logging \{#unified-logging}

Record every hardware run in the exact `trace.json` schema used by Chapter 10 (`task_id`, skill state, OpenCat TX timestamps, pose samples, capture timestamps/ages, evidence paths, and termination reason). Always push a manually walked real sensor log through the offline Harness and `OpenCatBridge --dry-run` before enabling physical actuators.

## 4. Four-Gate Staged Acceptance (Capstone Project) \{#staged-acceptance}

| Gate | Scope | Exit Criteria to Advance |
| :--- | :--- | :--- |
| **Gate 0 · Bench & Replay** | Elevated token checks + offline dry-run replay with stale frames, drops, and disconnects | 100% expected token direction; disconnect reliably triggers `kbalance`; manual E-stop verified |
| **Gate 1 · Single Station** | Low-speed start → station A (or single block) → stabilize & capture valid evidence | ≥ 10 runs logging landing & braking error; freeze site tolerances from data |
| **Gate 2 · Two-Station / Sequence** | Full `A → B → finish` inspection or `red → blue` VLA-in-Harness mission | ≥ 9 / 10 runs with valid fresh evidence & endpoint stop; all raw traces archived |
| **Gate 3 · Fault Acceptance** | Inject stale frames, occlude AprilTag, and flag blocked lane in map layer | ≥ 5 runs per fault, **0 false completions & 0 obstacle contacts**; every stop/recovery traceable |
| **Gate 4 · Intelligence Comparison (Optional)** | Same robot & Harness: compare fixed plan vs live LLM conditional tasks, and expert vs fine-tuned SmolVLA | Report plan accuracy, completion rate, latency, and smoothness over full trial sets |

## 5. Course Wrap-Up \{#wrap-up}

Across Chapters 0–12, you built a portable five-layer embodied AI methodology on a 4-servo robot: **L0/L1** physical modeling & reliable skill primitives, **L2** bit-exact residual RL, **L3** 10GB-VRAM SmolVLA with temporal ensembling and task decomposition, **L4** fault-tolerant Embodied Harness with pluggable LLMs and VLA-in-Harness, and **L5** hardware-ready OpenCat bridging and staged acceptance. Keep [Appendices A](./optimization), [B](./vla-lab-notes), and [C](./physical-limits) handy as engineering references whenever pushing into new hardware or tasks.
