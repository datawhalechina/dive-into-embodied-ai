---
title: "8. End-to-End VLA Ceilings & Task Decomposition (L3/L4 Breakthrough)"
sidebar_position: 9
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Demonstrate why scaling end-to-end data 3× fails on L3 obstacle avoidance (10%) and L4 conditional composition (0%), and break both ceilings to 80%/85% via task decomposition without retraining."
---

# 8. End-to-End VLA Ceilings & Task Decomposition (L3/L4 Breakthrough)

Once L2 navigation hits **90%**, it is tempting to assume collecting 3× more demonstrations will automatically solve obstacle avoidance (**L3**) and conditional multi-stage tasks (**L4**). Controlled experiments prove the opposite: small frozen-backbone VLAs hit a **structural architecture ceiling**, which task decomposition breaks immediately without modifying a single model weight.

## 1. End-to-End Scaling Failure Evidence \{#end-to-end-ceiling}

| Benchmark | 200 eps + 6k steps (End-to-End) | 600 eps + 12k steps (End-to-End) | Target | Verdict |
| :--- | :---: | :---: | :---: | :--- |
| **L1 Instruction Following** | **100%** | — | ≥ 90% | ✅ Fits end-to-end |
| **L2 Visual Navigation** | **90%** (18k + Ensembling) | — | ≥ 70% | ✅ Fits end-to-end |
| **L3 Obstacle Avoidance** | `3 / 20` (15%) | `2 / 20` (10%) | ≥ 50% | ❌ 3× data slightly degrades performance |
| **L4 Conditional Composition** | `0 / 20` (0%) | `0 / 20` (0%) | Trigger + Order | ❌ Fails stage memory & switching |

## 2. Breaking Both Ceilings Without Retraining \{#decomposition}

Freeze the verified L2 model as an atomic skill (`skill_nav(color)`) and wrap it with two lightweight deterministic layers sharing the exact same state interface as the policy:

```mermaid
flowchart LR
    CMD["Compound Language Goal<br/>e.g. Go to red then blue"] --> ORCH["Deterministic Orchestrator (L4)<br/>Stage plan + arrival gate + 60s stage budget"]
    ORCH -->|"Re-issues native prompt: walk to the red/blue block"| SKILL["Frozen L2 SmolVLA Skill (10 Hz)<br/>Temporal Ensembling (replan=5, k=0.01)"]
    SKILL --> REFLEX["Non-Target Obstacle Reflex (L3)<br/>Steer away 0.8s if obstacle < 15cm ahead (±100°)"]
    REFLEX --> CPG["L1 50 Hz CPG Executor"]
```

### L3 Decomposed Result: **10% → 80% (16/20)**

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L3_decomposed_16of20.mp4').default} style={{width: '100%'}} />

### L4 Decomposed Result: **0% → 85% (17/20)**

- `"stop when you see green"`: **10 / 10 (100%)**;
- `"go to red then blue"`: red **10 / 10**, stage switching **10 / 10**, blue **7 / 10** (the 3 remaining failures trace to weak-side kinematic turning speed `~5°/s` when departing close to the first block).

<video controls playsInline preload="metadata" src={require('@site/docs/practices/vla/quaddle/figs/quaddle_L4_decomposed_17of20.mp4').default} style={{width: '100%'}} />

| Level | End-to-End SmolVLA | Decomposed (Reusing L2 Skill) | Key Reason |
| :--- | :---: | :---: | :--- |
| **L1** | **100%** | — | Direct single-step language-to-gear grounding |
| **L2** | **90%** | — | Temporal ensembling removes chunk conflicts |
| **L3** | 10% (2/20) | **80% (16/20)** | Local safety reflex enforces clearance deterministically |
| **L4** | 0% (0/20) | **85% (17/20)** | Explicit state machine guarantees trigger & stage order |

## 3. Reproduce L3 / L4 Decomposed Evaluations \{#reproduce}

```bash
PY=../../vla/act/.venv/bin/python
CKPT=outputs/smolvla_quaddle_v5/checkpoints/last/pretrained_model

MUJOCO_GL=egl $PY eval_l3_decomposed.py --ckpt $CKPT --episodes 20 --seed 7000 \
  --reflex-r 0.15 --reflex-dwell 0.8 --out outputs/rollout_l3_decomposed.gif

MUJOCO_GL=egl $PY eval_l4_decomposed.py --ckpt $CKPT --episodes 20 --seed 7000 \
  --max-s 60 --out outputs/rollout_l4_decomposed.gif
```

## 4. From Ad-Hoc Scripts to an Embodied Harness \{#bridge-to-harness}

When sensor drift, frozen camera frames, blocked lanes, or dynamic replanning enter the picture, ad-hoc orchestrator scripts are no longer enough. Continue to **Module 4**: [Chapter 9: Harness Architecture & 5-Layer Roles](./robot-harness).
