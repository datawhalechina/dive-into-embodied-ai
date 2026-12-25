---
title: "petoi ai family · Scout hardware test plan"
sidebar_position: 15
displayed_sidebar: practicesQuaddleCourseSidebar
description: "First, reach one door and stop under supervision. This is a test plan for an early Scout development unit. Hardware results are pending."
---

# petoi ai family · Scout hardware test plan

First, reach one door and stop under supervision. This is a test plan for an early Scout development unit. Hardware results are pending.

## Inspect the actual Scout \{#hardware}

![Proposed camera, gimbal and body IMU layout](@site/docs/practices/quadruped/quaddle-mujoco/figs/petoi-ai-family/hardware.webp)

This diagram shows a proposal. Record board revision, power, ports, head travel and ranging functions. Check raw data access before ordering parts.

- **Camera and head.** Check timestamped RGB access. Retain working infrared ranging and yaw. Compare a fixed view against three yaw views with pitch locked before adding pitch control.

- **Six-axis IMU.** Reuse onboard raw gyro and accelerometer streams when available. Otherwise mount a sensor rigidly near the center of the back plate, away from the moving head.

## Staged tests \{#tests}

| Stage | Procedure | Record |
|---|---|---|
| 1 Bench | Hold still, then pan only. Calibrate intrinsics, per-angle extrinsics and sensor timing | Reprojection error, clock offsets, dropped frames, voltage dips |
| 2 Walking | Keep manual stop available. Walk slowly, turn, block the path, cover the camera and inject stale frames | Stopping distance, false starts and blur rate |
| 3 Mapping and pickup | Remap the physical rooms. Vary location, heading and light. Score separately with tape and angle marks | Correct fixes, rejections, false accepts and delay |
| 4 Reminder | Kitchen to bedroom via living room. Test a reply, silence and network loss | Arrivals, duplicates, false confirmations and completion |

## What happens offline? \{#edge}

Simulation uses a separate localization process over loopback on one computer. A home server will initially store maps, retrieve candidates and estimate pose. The robot will sample sensors, walk, stop for obstacles and reject expired results. Images stay local by default. Remote cloud service is future work.

**Exercise.** Delay a confident pre-pickup reply. The robot should stay stopped, reject the old result and replan only after a fresh verified scan. Silence must time out. Compare with [simulation recovery](./petoi-ai-family.md#recovery).
