---
title: "9. Embodied Harness Architecture: LLM, Agent, Harness & Skill Roles"
sidebar_position: 10
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Separate responsibilities across LLM, Agent, Robot Harness, Skill, and low-level controllers, and verify a two-station Quaddle inspection mission with an independent evaluator."
---

# 9. Embodied Harness Architecture: LLM, Agent, Harness & Skill Roles

Getting a policy to work under clean conditions is only 30% of embodied engineering. The remaining 70%—rejecting stale frames, halting on localization drift, stopping safely at blocked lanes, and preventing false completion reports—belongs to the **Embodied Harness (Robot Harness)**.

## 1. Five-Layer Responsibility Split \{#roles}

| Layer | Responsibility | Quaddle Inspection / VLA Example |
| :--- | :--- | :--- |
| **LLM** | Low-frequency semantic decisions over explicit candidate actions | Choose mission order (`A_then_B` / `red_then_blue`) or `abort` |
| **Agent** | Formats task state & `allowed_actions`, calls LLM, validates outputs | `PlannerBackend`: zero-API-key `fixture` default or live `openai` |
| **Robot Harness** | Owns mission state, dispatches skills, enforces pose & frame-age gates, manages retries & trace logs | Reject frames older than `0.25 s`, pause when drift `> 4.5 cm`, cap retries, emit `trace.json` |
| **Skill** | Self-contained, testable closed-loop robot capability (controller or VLA) | `navigate(A)`, `inspect(A)`, `vla_navigate(color)`, `stop()` |
| **Low-Level Controller / Firmware** | High-rate execution enforcing torque, speed, and stance limits | Sim `CommandController` / `CPGStepper`; Hardware `OpenCatBridge` |

```mermaid
flowchart TD
    U["User requests mission (inspection or compound language task)"] --> H["Harness initializes mission state & safety gates"]
    H -->|"Low-frequency: start or open-ended anomaly"| A["Agent submits state & allowed_actions to pluggable LLM"]
    A -->|"Returns valid plan (invalid/timeout -> abort)"| S["Harness invokes Skills (navigate / VLA / inspect)"]
    S --> Q["Quaddle walks, stabilizes, captures evidence"]
    Q --> C{"Pose trusted & evidence fresh?"}
    C -->|"Pass"| E["Save timestamped evidence; advance or finish"]
    C -->|"Recoverable fault"| F["Local deterministic recovery: relocalize or recapture"]
    F --> S
    C -->|"Retries exhausted / blocked / fallen"| X["Immediate safe_stop; honestly report incomplete"]
```

References: [CoRL The Harness](https://web.eecs.umich.edu/~stellayu/publication/2026harnessCoRLL.html) · [Quadruped Inspection HROS](https://arxiv.org/abs/2609.11225). For the full theoretical treatment—end-to-end latency budgets, observation freshness bounds, MCP skill contracts, `robotd` / persistent Python kernel layering, and the Temporal Verifier—see [RUA Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety).

## 2. Three Supervisors: `fixed` vs `step` vs `event` \{#supervisors}

`codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` benchmarks three supervisors over the exact same MuJoCo corridor and verifier:
- **`fixed`**: zero model calls, local drift & freshness guards active.
- **`step`**: queries the agent before every action without local verification gates—immediately exposes **false completions** under faults.
- **`event` (Event-Driven Harness)**: queries the agent at mission boundaries while executing high-frequency pose/frame guards locally.

## 3. Independent Verifier & Evidence Contract \{#verifier}

Execution never grades itself. Every capture binds `image`, capture time `t`, frame `stamp`, true source `station`, true `pose`, and detected `color`. The independent verifier marks `verified = true` only when all five hold simultaneously: valid `A → B` order, true capture pose within `8.5 cm` of the station, frame age `<= 0.25 s` with matching color, final pose within `8.5 cm` of `finish`, and zero obstacle contacts or falls.

## 4. Reproduce the Nominal Run & HTML Replay \{#reproduce}

```bash
cd codes/practices/quadruped/quaddle-mujoco

OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario nominal --mode all --seeds 0 \
  --output outputs/harness-nominal
```

Open `outputs/harness-nominal/index.html` to scrub synchronized ground-truth vs odometry trajectories, event logs, and onboard `head_cam` evidence frames.

Continue to [Chapter 10: Fault Injection, Pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults).

## 5. Related Chapters and Bidirectional Links \{#references}

- [RUA Theory Chapter 0: Series Guide & Learning Map](/docs/foundations/agentic-robotics/intro)
- [RUA Theory Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA Theory Chapter 3: Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA Robot-Arm MCP Sandbox: Contracts, Guardrails, and Fault Self-Recovery](/docs/practices/robot-arm/rua-mcp-sandbox) (direct link to [§4.1 Latency, Frame-Age, and E-Stop Bypass Experimental Matrix](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix))
- [Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery](/docs/practices/humanoid/task-planning-demo/placeholder)
- [Quaddle Chapter 10: Fault Injection, Pluggable LLM & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults)
