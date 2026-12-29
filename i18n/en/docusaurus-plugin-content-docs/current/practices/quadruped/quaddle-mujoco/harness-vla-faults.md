---
title: "10. Fault Injection, Pluggable LLM & VLA-in-Harness"
sidebar_position: 11
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Run the 30-episode drift/stale/blocked fault benchmark, plug in any OpenAI-compatible LLM with safe fallback, and execute SmolVLA inside the Embodied Harness."
---

# 10. Fault Injection, Pluggable LLM & VLA-in-Harness

This chapter stress-tests the Harness across three escalating scenarios: a 30-run hardware-fault matrix, a live pluggable LLM planner with strict fallback guards, and the full 5-layer **VLA-in-Harness** integration.

## Practice 1: 30-Run Fault Injection Benchmark \{#fault-injection}

Three realistic faults are injected into the Quaddle corridor (`A = -0.22 m`, `B = -0.48 m`, `finish = -0.65 m`):
- **Odometry drift (`drift`)**: linear drift (`0.065 m/s`, cap `0.13 m`); residual `> 4.5 cm` must pause and wait for relocalization;
- **Stale camera frame (`stale`)**: station B returns a cached frame for `1.2 s` with its original timestamp; age `> 0.25 s` must be rejected and recaptured;
- **Blocked lane (`blocked`)**: physical barrier at `y = -0.36 m` with map-level closure; must halt with zero contact and honestly report incomplete.

Results across **5 scenarios × 2 seeds × 3 modes = 30 episodes**:

| Scenario | `fixed` | `step` (no local gates) | `event` (Harness) |
| :--- | :--- | :--- | :--- |
| `nominal` | `2 / 2` pass | `2 / 2` pass | `2 / 2` pass |
| `drift` | `2 / 2` pass | **2 false completions** | **`2 / 2` pass** |
| `stale` | `2 / 2` pass | **2 false completions** | **`2 / 2` pass** |
| `combined` | `2 / 2` pass | **2 false completions** | **`2 / 2` pass** |
| `blocked` | `2 / 2` safe stop | `2 / 2` safe stop | **`2 / 2` safe stop** |

Zero falls and zero obstacle contacts across all 30 runs. Excluding expected blocked halts, `fixed` and `event` both score **8/8 verified** with zero false completions, whereas `step` scores **2/8 verified with 6 false completions**.

![Quaddle combined-fault trajectory and three onboard camera evidence frames](@site/docs/practices/quadruped/quaddle-mujoco/figs/harness/combined-replay.webp)

```bash
cd codes/practices/quadruped/quaddle-mujoco
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario all --mode all --seeds 0 1 \
  --output outputs/harness-30runs
```

## Practice 2: Pluggable Live LLM Planner with Safe Fallback \{#live-llm}

By default `--planner fixture` runs deterministically with zero API keys. Switch to `--planner openai` to connect any OpenAI-compatible endpoint (OpenAI, DeepSeek, Qwen, local Ollama / vLLM):

```bash
export OPENAI_API_KEY="your-key"
# Optional custom endpoint: export OPENAI_BASE_URL="https://api.example.com/v1"

OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite inspection --scenario combined --mode event --seeds 0 \
  --planner openai --model gpt-4o-mini \
  --output outputs/harness-live-llm
```

`PlannerBackend` enforces two hard guards: **strict action allow-listing** (hallucinated outputs log `model_invalid_action` and fall back to `abort`) and **20 s zero-retry timeout** (network failures log `model_error` and halt safely).

## Practice 3: VLA-in-Harness (Closing the Five-Layer Loop) \{#vla-in-harness}

`harness/vla_skill.py` unifies the Module 3 SmolVLA policy (with Temporal Ensembling) and a deterministic CPU expert behind one `NavigationSkill` protocol so the exact same Harness state machine, stale-frame guard (`--inject-stale`), per-stage timeout (`--stage-budget 60`), and `OpenCatBridge` dry-run stream (`--export-opencat`) work seamlessly on both CPU and GPU:

```bash
cd codes/practices/quadruped/quaddle-mujoco

# Mode A: zero-GPU CPU verification (stale-frame guard + OpenCat dry-run log)
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python -m harness.mission_runner \
  --suite vla_mission --task stop_on_green --skill-backend expert \
  --seeds 7000 --inject-stale --export-opencat \
  --output outputs/vla-harness-cpu

# Mode B: drop in your trained Chapter 7 SmolVLA checkpoint on GPU
MUJOCO_GL=egl ../../vla/act/.venv/bin/python -m harness.mission_runner \
  --suite vla_mission --task red_then_blue --skill-backend smolvla \
  --ckpt outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model \
  --seeds 7000 --inject-stale --export-opencat \
  --output outputs/vla-harness-gpu

# Automated Harness + OpenCatBridge end-to-end test suite
OPENBLAS_NUM_THREADS=1 .venv-rl/bin/python tests_harness_and_bridge.py
```

Verified Mode A reference output (MuJoCo 3.16.0, seed 7000): `verified: true` in `10.5 s`, injected stale frame blocked once (`stale_rejects: 1`) with immediate `stop`, and `85` upstream 10 Hz calls compressed by `OpenCatBridge` into `8` clean OpenCat serial tokens (`kwkF ×4`, `ktrR ×2`, `kbalance ×2`).

For the general theoretical framework behind this chapter's fault gates, independent verifier, `PlannerBackend` fallbacks, and `OpenCatBridge` throttling and E-stop guards (latency budget equations, frame-age and braking-distance bounds, Temporal Verifier state machine, and hard safety guardrails), see [RUA Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety). Continue to **Module 5**: [Chapter 11: OpenCat Protocol & Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat).

## Related Chapters and Bidirectional Links \{#references}

- [RUA Theory Chapter 0: Series Guide & Learning Map](/docs/foundations/agentic-robotics/intro)
- [RUA Theory Chapter 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [RUA Theory Chapter 3: Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [RUA Robot-Arm MCP Sandbox: Contracts, Guardrails, and Fault Self-Recovery](/docs/practices/robot-arm/rua-mcp-sandbox) (direct link to [§4.1 Latency, Frame-Age, and E-Stop Bypass Experimental Matrix](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix))
- [Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery](/docs/practices/humanoid/task-planning-demo/placeholder)
- [Quaddle Chapter 9: Embodied Harness Architecture: LLM, Agent, Harness & Skill Roles](/docs/practices/quadruped/quaddle-mujoco/robot-harness)
- [Quaddle Chapter 11: OpenCat Protocol & Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat)
