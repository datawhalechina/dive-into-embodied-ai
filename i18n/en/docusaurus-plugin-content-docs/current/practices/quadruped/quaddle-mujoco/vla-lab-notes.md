---
title: "Appendix B: SmolVLA Negative Results & Training Speed Ceiling"
sidebar_position: 97
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Archive of falsified hypotheses from Quaddle VLA iterations v1–v6: defective arc gears, six negative OOD levers, fast-gait failure, and why 8.2× is the lossless speedup ceiling."
---

# Appendix B: SmolVLA Negative Results & Training Speed Ceiling

Chapters 6–8 present the working recipe. This appendix preserves the **falsified hypotheses** from iterations v1–v6 so you avoid repeating costly dead ends.

## 1. Why Rear Targets Failed Early: Broken Arc Gears \{#arc-gear-failure}

| Candidate Turn Gear | Open/Closed-Loop Observation | Verdict |
| :--- | :--- | :--- |
| Weak frequency-split arc (1.5 / 2.5 Hz) | Net yaw rate ≈ 0 with random sign → deadzone limit cycle | ❌ Unusable |
| Strong frequency-split arc (1.0 / 3.0 Hz) | `wz ≈ ±0.3 rad/s`, tips over (`roll > 30°`) within ~2 s | ❌ Unsafe |
| Anti-phase equal amplitude | One-way wheel ratchet cancels phase offset → charges straight (`118 mm/s`) & tips | ❌ Rejected |
| **Unified duty-asymmetric steer** | `steer_L = 1.22` / `steer_R = 0.61 rad/s`, `~2.6 cm` radius, 10 s stable | ✅ **21/21 expert pass** |

## 2. Six Falsified Training-Side Levers Before Temporal Ensembling \{#six-falsified}

| Hypothesis Tested | Change | 20-ep Closed-Loop | Outcome |
| :--- | :--- | :---: | :--- |
| 1. Class imbalance | 90k-frame audit: 44% fwd / 32% left / 24% right, symmetric rear | — | ❌ Ruled out |
| 2. Flow-matching integration steps | Increased 10 → 20 denoising steps | No gain | ❌ Ruled out |
| 3. Quantizer extrapolation | Hard mutual-exclusion & `vx >= 0` clamp | `2 / 20` flat | ❌ Ruled out |
| 4. Longer training | 18k → 30k → 43k continuation | `6/20 → 5/20 → 2/20` | ❌ Overfitting |
| 5. 1D gear + longer recovery (v6) | `mode ∈ {-1, 0, +1}` + 15–30 s perturbations | `3/20`, `2/20` | ❌ Worse than 2D |
| 6. DAgger closed-loop recovery | Collected policy OOD spin states + expert labels (18k → 24k) | `3 / 20` | ❌ Failed to break spin lock |
| **ACT Temporal Ensembling (eval)** | **Zero retraining; replan=5, k=0.01 overlapping average** | **`17/20` → `18/20` (90%)** | ✅ **Breakthrough** |

## 3. Why Faster Gaits Hurt Closed-Loop VLA Navigation \{#fast-gait}

Boosting open-loop gait speed from `69.8 mm/s` to `108 mm/s` (+55%) dropped closed-loop binary navigation success to ~**24%**: higher momentum and bounce caused overshoots and falls under 10 Hz replanning and `0.4 s` dwell. Low vertical bounce (`0.86 mm`) beats peak straight-line speed.

## 4. Why 8.2× Is the Lossless Single-GPU Speedup Ceiling \{#speed-ceiling}

| Further Optimization Tested | Measured Result | Decision |
| :--- | :--- | :---: |
| **Frozen-prefix K/V cache** | `4.1 MB/frame` K/V exceeded storage read bandwidth (~600 MB/s), making batch-32 steps **~4× slower** | ❌ Rejected |
| **CUDA Graphs** | At `62.5 ms/step`, the loop is compute-bound (33 ms frozen prefill + 29 ms backward); zero gain + numerical drift | ❌ Rejected |

## 5. `seq-depart` Patch & Remaining Failure Root Cause \{#seq-depart}

Adding 48 `collect_seq_depart.py` demonstrations ("depart immediately from an arrived block toward a different color") and continuing from 18k → 22k (~30 min) raised L2 navigation to **18/20 (90%)** while holding L4 at **17/20 (85%)**; the 3 remaining L4-B failures stem from weak-side kinematic turning speed rather than orchestration or data scarcity.
