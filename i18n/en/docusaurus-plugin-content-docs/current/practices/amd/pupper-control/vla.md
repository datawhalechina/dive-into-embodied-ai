---
title: "Pupper VLA | Vision-Language-Action Intelligence"
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "Integrating visual perception, language understanding, and Pupper locomotion skills: layered dataflow, Skill input/output and timeout-degradation contracts, and a layered troubleshooting matrix."
---

# Pupper VLA | Vision-Language-Action Intelligence

This track takes Pupper from "able to walk" to "able to understand tasks and act." The final demo can start from a clear, verifiable objective:

> **Find the red ball and walk to it.**

The system needs to localize the target from visual input, parse natural-language instructions, select and invoke bounded locomotion skills, and judge task completion from execution feedback.

:::caution[Interface Design Specification Notice]
All **Skill contracts, timeout configuration fields, degradation states, and layered dataflows** on this page are **interface design specifications** (Design Contracts) and **contain no unmeasured VLA inference latency, FPS, VRAM footprint, quantization drop, or real-robot task success rate figures** (latency should be measured in ms once benchmarked). For latency and jitter benchmarking on target hardware, record measurements using the [Tri-Rate Edge Architecture: Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template).
:::

## Experimental Objectives {#goals}

- Build camera input and scene perception interfaces with monotonic timestamps;
- Convert natural-language instructions into verifiable structured task descriptions;
- Design stable Action / Skill interfaces with explicit bounds and fallback semantics;
- Connect Vision-Language understanding, task decision-making, Pupper execution, and an independent E-stop bypass;
- Record inference latency, resource usage, and failure cases reproducibly on AMD platforms.

## Layered Dataflow and Safety-Bypass Architecture {#architecture}

The VLA layer should never output per-step target angles or torques for all 12 joints directly. A safer architecture establishes an **explicit Skill contract boundary** and a **rate-limit-exempt E-stop bypass** between slow semantic reasoning and `50 Hz` real-time locomotion control, aligned with the [Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) and [RUA Runtime and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety):

```mermaid
flowchart TB
    subgraph SENSE["1. Perception Layer"]
        CAM["RGB Camera Frames (monotonic timestamp)"]
        STATE["Proprioceptive State (pose / vel / attitude)"]
        DET["Object Detection and Spatial Relation Estimation (with confidence)"]
        CAM --> DET
    end

    subgraph PLAN["2. Language Parsing and Task Layer (Low-Rate Async)"]
        CMD["Natural Language Command (e.g., Find the red ball and walk to it)"]
        PARSE["Structured Parsing and Grounding (target / attributes / constraints)"]
        DEC["Task Decision and Replanning"]
        CMD --> PARSE
        DET --> PARSE
        PARSE --> DEC
    end

    subgraph SKILL["3. Skill Contract Boundary (No Direct Joint Torques)"]
        GATE["Bounds / Frame-Age / Confidence / Mutual-Exclusion Arbitration"]
        API["observe / walk / turn / stop / get_state"]
        DEC -->|"structured JSON call"| GATE --> API
    end

    subgraph CTRL["4. Real-Time Locomotion Layer (50 Hz Policy + 250 Hz Physics)"]
        LOCO["Pupper Locomotion (48-dim obs -> 12-dim PD residuals)"]
        PD["Low-Level PD Position Control and Clamping (MuJoCo 250 Hz)"]
        ROBOT["Pupper Sim Body / Actuators"]
        API -->|"bounded (vx, vy, wz)"| LOCO --> PD --> ROBOT
    end

    ESTOP["5. Independent E-Stop Bypass (Timeout / Fault / Manual Trigger)"]
    ESTOP -.->|"rate-limit-exempt preemption to stop / damp"| API
    ESTOP -.->|"protective braking"| PD
    ROBOT -->|"state and fault codes"| STATE
    STATE --> API
    API -->|"execution result / error_code / timestamp"| DEC
```

## Experimental Modules {#modules}

| Module | Contents | Stage Deliverable |
| :--- | :--- | :--- |
| 01 Experiment Introduction | Define task scenarios, success criteria, and failure modes | Demo acceptance criteria |
| 02 Visual Input | Acquire camera images with unified timestamps, frames, and preprocessing | Stable visual input |
| 03 Natural Language Commands | Parse targets, attributes, actions, and constraints | Structured task description |
| 04 Vision-Language Understanding | Recognize targets and their spatial relation to the robot | Target and scene state |
| 05 Action / Skill Interface | Encapsulate move, turn, stop, observe, and state query | Callable skill set |
| 06 VLA Pipeline | Connect perception, planning, execution, and feedback | Observable task loop |
| 07 Pupper Execution | Translate high-level actions into low-level motion commands | Robot execution logs |
| 08 AMD Platform Experiments | Log inference environment, latency, resource usage, and results | Reproducible experiment log |
| 09 Complete Demo | Complete tasks under multiple objects, occlusion, or changing commands | Video, trajectory, and report |

## Skill Interface Contract Specification {#skill-contracts}

The table below is an **interface design specification** (**not hardware-measured performance**): all timeouts and frame-age limits are expressed as configurable field names to be populated only after thermal steady-state benchmarking on target hardware—never hardcode guesswork thresholds.

| Skill | Input Parameters & Bounds | Output Schema | Timeout Config Field | Fault & Fallback Action |
| :--- | :--- | :--- | :--- | :--- |
| **`observe`** | `target_query`, `min_confidence`, `max_frame_age_s` (rejects stale frames) | `found`, `bbox / bearing / est_dist`, `confidence`, `frame_ts`, `error_code` | `observe_timeout_s` | If frame age exceeds limit, no target found, or confidence is too low, return `found=false`, trigger no motion, and yield to replanning or `stop` |
| **`walk`** | `vx`, `vy`, `duration_s` (clamped within training range; avoid assuming linear response in the `vx=0.2 m/s` deadband identified in `./locomotion`) | `status`, `elapsed_s`, `actual_vel_mean`, `terminated`, `error_code` | `walk_timeout_s` (capped alongside `duration_s`) | Reject out-of-bounds inputs; immediately switch to `stop` on fall risk, attitude limit breach, or heartbeat loss |
| **`turn`** | `wz`, `angle_rad` or `duration_s` (caps max angular velocity and per-call yaw) | `status`, `delta_yaw`, `elapsed_s`, `error_code` | `turn_timeout_s` | Reject excessive angular velocity; on timeout or under-tracking, halt rotation and return actual yaw delta for replanning |
| **`stop`** | No required args (`reason` optional log field); must be **idempotent, highest-priority, non-blocking** | `stopped`, `residual_vel`, `ts` | `stop_deadline_s` (hard deadline guard) | Preempts any active skill on fault, mutex conflict, or E-stop; holds damped standing under zero-velocity command |
| **`get_state`** | No required args | `pose`, `vel`, `tilt_deg`, `active_skill`, `last_error`, `state_ts` | `state_timeout_s` | If fresh state is unavailable or `NaN/Inf` appears, alert safety layer immediately and trigger `stop` |

> **Coupling with Verified Locomotion Boundaries**: [Pupper Locomotion](./locomotion) (currently in Chinese)'s `v3 precision` policy tracks stably at `vx = 0.4 / 0.6 m/s`, but **at `vx = 0.2 m/s` it still tends to stand in place**, with slight overshoot in backward/lateral motion and slight under-tracking in yaw. Therefore the `walk` / `turn` skill wrapper must rely on closed-loop `get_state` feedback rather than open-loop timing to estimate distance, and **must not deploy the current deterministic flat-sim policy directly onto real hardware**.

## Layered Troubleshooting Matrix {#troubleshooting}

When a task fails, isolate across these 5 layers in order so perception or graphics issues are never misdiagnosed as PPO or LLM bugs:

| Fault Layer | Typical Symptoms | Root-Cause Checks | Isolation and Recovery |
| :--- | :--- | :--- | :--- |
| **1. Perception Layer** | Jittering bounding boxes, inverted bearings, stale frames flagged | Camera extrinsics/frame misaligned with body frame; missing monotonic timestamps reading cached frames; swapped RGB channels | Replay `observe` alone with the language model disabled; enforce `frame_ts` and `max_frame_age_s` gates |
| **2. Grounding / Language Layer** | Distractor chosen as target, invalid skill names, moving on low confidence | Insufficient prompt constraints; non-structured model output; missing secondary confidence check | Enforce strict schema validation and enum allowlists on all model outputs; downgrade low confidence to `observe` or `stop` |
| **3. Skill Contract Layer** | `walk` and `turn` race concurrently, out-of-range args, skill hangs without returning | Missing mutex / single-FSM arbitration; missing timeout guards or `stop` lacks top preemption priority | Enforce `*_timeout_s` via monotonic clock; unconditionally invoke idempotent `stop` on fault/timeout and log `error_code` |
| **4. Locomotion Execution Layer** | `walk(vx=0.2)` stands in place, backward/lateral overshoot, insufficient turn angle | Hitting `v3 precision` low-speed deadband or cross-axis tracking limits; open-loop timing without `get_state` feedback | Check underlying policy bounds against the [Pupper Locomotion fixed benchmark](./locomotion) (currently in Chinese), then add feedback stop conditions in the skill layer |
| **5. ROCm and EGL Layer** | `torch.version.hip` is `None`, `/dev/kfd` permission denied, or offscreen render crash | Host driver/group vs. Python wheel mismatch, or headless server missing `MUJOCO_GL=egl` | Run HIP tensor self-check and `rocminfo` first to verify compute, then debug the EGL / Mesa graphics stack separately |

## Reusing Existing Capabilities {#reuse}

This track does not repeat Pupper assembly, kinematics, or low-level control. Before starting, complete [Build a Quadruped from Scratch](/docs/practices/quadruped/cs123/intro) (Ch. 0–2 translated; Ch. 3–8 currently in Chinese) or prepare equivalent models and skill interfaces:

- Vision and language foundations: [CS123 Visual Perception](/docs/practices/quadruped/cs123/perception) (currently in Chinese) and [CS123 Language Control](/docs/practices/quadruped/cs123/llm-control) (currently in Chinese);
- Locomotion policy backend: [Pupper Locomotion](./locomotion) (currently in Chinese);
- Skill-library design reference: [Quaddle Classical Gaits and 46-Skill Library](/docs/practices/quadruped/quaddle-mujoco/controller-skills).

## Acceptance Criteria and Target Measurements {#acceptance}

- Commands, visual inputs, model outputs, skill calls, and execution outcomes are all logged with monotonic timestamps;
- Demo success criteria are objectively verifiable—for instance, target distance falls within threshold and the robot comes to a safe stop via `stop`;
- Every Skill implements parameter bounds checking, timeout exit, structured error-code return, and highest-priority `stop` preemption;
- At least four failure modes are covered: missing target, low recognition confidence, stale frames, and locomotion execution failure;
- On target AMD hardware, follow the [Tri-Rate Edge Architecture: Target Hardware Measurement Template](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) to record actual **P50 / P95 / P99 / P99.9 / Max** latencies, resource utilization, success rates, and representative failure cases.

Once the baseline demo works, you can expand to more colors and object categories, composite commands, dynamic targets, and multi-turn feedback—keeping an independently verifiable success criterion for each extension.

## Further Reading and Cross-Module Links {#further-reading}

- In-project navigation: [Explore the Pupper Quadruped](/docs/practices/amd/pupper-control/intro) · [Pupper Locomotion](./locomotion) (currently in Chinese) · [AMD Track Overview](/docs/practices/amd/intro)
- Theory and safety: [VLA Series Guide](/docs/foundations/vla/vla-intro) · [Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RUA Runtime and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Controllers Overview](/docs/foundations/controllers/intro)
