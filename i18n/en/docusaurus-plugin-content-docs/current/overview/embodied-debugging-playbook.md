---
title: "Embodied Policy Debugging and Failure Diagnosis Playbook"
sidebar_position: 4
description: "A cross-layer failure troubleshooting playbook for VLA, imitation learning, reinforcement learning, and quadruped/humanoid/arm systems: covering global symptom triage, unified decision tree, delay and frame-age equations, hypothesis checks and minimal isolation tests for five high-frequency failures (jitter & oscillation, empty grasp & systematic offset, long-horizon step forgetting, sudden Sim2Real instability, and RL reward hacking), and a printable blank failure postmortem card."
---

# Embodied Policy Debugging and Failure Diagnosis Playbook

In embodied AI engineering, the biggest time sink is rarely "switching to a larger model"—it is **searching at the wrong debugging layer when an anomaly appears**: adding training steps when the real culprit is an action-chunk seam jump and missing temporal ensembling; tuning PPO reward weights overnight when the real culprit is a swapped joint order or a current-limited BEC brownout; or tripling dataset size when an end-to-end model lacks an external phase state machine.

This playbook consolidates verified empirical failure records scattered across [VLA](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), [RL Theory](/docs/foundations/rl-for-robotics/intro), the [Imitation Learning Data Flywheel](/docs/practices/robot-arm/imitation-learning/placeholder), [RUA Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety), and [Quadruped Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder) / [Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder) into a single executable **layered diagnostic protocol**: secure safety first, use the triage matrix and decision tree to locate the layer, and then falsify hypotheses one by one strictly following **"Symptom → Hypothesis check → Minimal isolation test → Fix"**.

:::note[Evidence and Verification Scope]
All quantitative values, error bounds, ablation comparisons, and failure cases in this playbook trace strictly back to archived, verifiable tutorial documents and source code in this repository (VLA Ch. 10/13 literature background, Quaddle `vla-lab-notes` / `vla-decomposition` / `harness-vla-faults` / `sim2real-opencat`, `servo-gait-cmaes` pure-simulation stress tests, `sim2sim` and `sim2real-guide`, and Unitree G1 10,000-iteration training logs). **This playbook contains no unverified external paper benchmarks, measured hardware FPS numbers, or real-robot logs**; all hardware-measurement fields in Section 9's postmortem card are intentionally left blank (`____`) to be filled in during live testing. Website builds and document checks validate static pages, links, anchors, and equation references only—they **cannot replace** benchtop system identification, thermal load testing, battery sag testing, or physical E-Stop / Safe Torque Off (STO) acceptance on the target robot.
:::

---

## 1. Global Symptom Triage Matrix \{#symptom-triage}

Whenever a robot exhibits abnormal behavior, **the first step is never editing code or retraining—it is securing the scene and isolating the minimal physical or software layer responsible**. The table below maps the five most frequent failure modes to the first layer to inspect, immediate safety actions, and minimal 1-minute discriminator metrics:

| Typical Observable Symptom | First Layer to Check (by Probability) | Immediate Safety Action | Minimal Discriminator Metric (Check Within 1 Min) | Jump to Chapter |
| :--- | :--- | :--- | :--- | :--- |
| **High-frequency buzzing, joint jitter, chunk-seam jumps, or periodic pauses** | Inference scheduling / cross-rate interpolation / clock domain / quantization-sensitive layers | Lower stiffness `kp` or cap speed; switch to `Passive` damping if needed | `P99/P50` inference jitter ratio, control-period peak-to-peak jitter $J_{\text{pd}}$, adjacent chunk seam $\lVert \Delta a \rVert$ | [§4 Jitter & Oscillation](#jitter-oscillation) |
| **Offline loss drops steadily, but closed-loop misses grasps, drifts, or spin-locks in place** | Eval post-processing / expert coverage / data contract / camera extrinsics | Pause adding steps or collecting more data; freeze current ckpt and save videos | Multi-episode fixed-seed success rate (`≥20` eps), dataset distribution & expert audit, feature norm & extrinsic residual | [§5 Empty Grasp & Offset](#empty-grasp-bias) |
| **Single-step skills work, but multi-stage tasks skip steps, loop retries, or trigger false completion** | Task orchestration / frame-age gate / localization drift / idempotency contract | Abort autonomous mission immediately; forbid blind retries on `irreversible_contact` | `a_frame = t - t_stamp`, localization residual, independent verifier `false_completion` count | [§6 Long-Horizon Step Forgetting](#long-horizon-forgetting) |
| **Fails immediately on another simulator, thrashes legs on enable, or browns out after a few steps** | Joint/quaternion contract / solver / latency / power BEC & thermal load | Hit hardware E-Stop / STO to cut actuator power; attach safety tether before debugging | Layer 1–3 ONNX errors & `t_div`, static projected gravity $\mathbf{g}_b$, min bus voltage & RMS% | [§7 Sudden Sim2Real Instability](#sim2real-instability) |
| **Training return climbs with bizarre posture, instant suicide, or ideal champion fails under perturbations** | Reward scaling / truncation logic / unmodeled physics exploit | Stop blindly tweaking `scale` weights; inspect per-term logs & physical metrics first | **Dimensionally scaled net contribution** per term, `episode_length`, adaptive LR & `noise_std` | [§8 RL Reward Hacking](#reward-hacking) |

---

## 2. Unified Troubleshooting Decision Tree \{#decision-tree}

The diagram below connects initial anomaly observation to the exact chapter for running minimal isolation tests. The core discipline is **bottom-up elimination: clear hard faults first (power/safety/contracts) → then timing and runtime harness (latency/frame age/state machine) → finally policy and data (replanning/distribution/rewards)**, avoiding wasted GPU retraining before low-level hardware or interface bugs are ruled out.

```mermaid
flowchart TD
    START["Observed abnormal behavior or eval degradation"] --> SAFE{"Leg thrashing / smoke / overcurrent / collision risk?"}
    SAFE -->|"Yes"| ESTOP["Execute L2/L3 E-Stop immediately and cut actuator power; archive logs and video"]
    ESTOP --> HW{"Instant instability on enable/mode switch or sudden brownout reboot?"}
    SAFE -->|"No"| HW

    HW -->|"Yes"| CH4["Go to §7 Sudden Sim2Real Instability: check bus voltage, BEC limit, joint map, quaternion, and 3-layer ONNX"]
    HW -->|"No"| WHERE{"Did the failure occur during offline training or closed-loop execution?"}

    WHERE -->|"Offline training / abnormal return curve"| CH5["Go to §8 RL Reward Hacking: check scaled term contributions, only_positive_rewards, episode_length, and exploits"]
    WHERE -->|"Closed-loop run (sim or hardware)"| MULTI{"Single-step skill works, but multi-stage skips steps / false completion / stale frame bypass?"}

    MULTI -->|"Yes"| CH3["Go to §6 Long-Horizon Step Forgetting: check task decomposition, MAX_FRAME_AGE, localization residual, idempotency, and verifier"]
    MULTI -->|"No"| JITTER{"High-frequency jitter / freezes / chunk-seam jumps?"}

    JITTER -->|"Yes"| CH1["Go to §4 Jitter & Oscillation: check d <= H - s, monotonic clock, SPSC isolation, 50->500 Hz interp, and ensembling"]
    JITTER -->|"No"| CH2["Go to §5 Empty Grasp & Offset: check expert closed-loop, data contract, extrinsics, norm leak, and OOD spin"]

    CH1 --> EXP["Run single-variable minimal isolation test per chapter"]
    CH2 --> EXP
    CH3 --> EXP
    CH4 --> EXP
    CH5 --> EXP
    EXP --> FIX["Record before/after metrics -> fill §9 Postmortem Card -> lock regression test"]
```

---

## 3. Quantitative Criteria for Latency, Frame Age, and Action Seams \{#timing-math}

Before diving into the five failure chapters, we unify three recurring quantitative equations (sourced respectively from [VLA Ch. 10 RTC](/docs/foundations/vla/rtc_realtime_execution), [VLA Ch. 13 Tri-Rate Deployment](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timing-equations), [RUA Ch. 2 Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness), and [Sim2Real §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)).

### 3.1 Inference Delay Steps and Continuous Chunk-Supply Constraint \{#eq-delay-steps}

Let the policy control period be $\Delta t$, the total single-pass policy inference latency (including networking and preprocessing) be $\delta$, the predicted action chunk length (prediction horizon) be $H$, and the committed steps executed per cycle (execution horizon) be $s$. The delay step count $d$ and non-starvation constraint are given by Eq. $\eqref{eq:dbg-delay-steps}$:

$$
\begin{equation}\label{eq:dbg-delay-steps}
d := \left\lfloor \frac{\delta}{\Delta t} \right\rfloor, \qquad d \le H - s
\end{equation}
$$

Symbol definitions in Eq. $\eqref{eq:dbg-delay-steps}$:

| Symbol | Meaning & Units |
| :--- | :--- |
| $d$ | Number of control steps spanned by a single inference pass (dimensionless non-negative integer) |
| $\delta$ | Total single-pass inference latency from observation dispatch to new chunk availability (`s`; use P99 in engineering, not mean) |
| $\Delta t$ | Action chunk consumption period (`s`, e.g., `0.02 s` at `50 Hz`) |
| $H$ | Total predicted steps in an action chunk (prediction horizon) |
| $s$ | Steps committed per execution cycle (execution horizon, $1 \le s \le H$) |

When $d > H - s$, the active chunk runs dry before the next arrives, causing **synchronous pauses/freezes**; even when $d \le H - s$ holds, naive asynchronous hard switching can still induce **acceleration jumps and mode switches** across chunk boundaries.

### 3.2 End-to-End Loop Latency Breakdown and Effective Frame Age \{#eq-loop-staleness}

For high-rate control loops, the total end-to-end loop latency $T_{\text{loop}}$ from sensor sampling to actuator torque generation and the effective frame age $a_{\text{eff}}(t)$ accounting for clock skew are written in Eq. $\eqref{eq:dbg-loop-staleness}$:

$$
\begin{equation}\label{eq:dbg-loop-staleness}
T_{\text{loop}} = T_{\text{sample}} + T_{\text{bus,up}} + T_{\text{infer}} + T_{\text{bus,down}} + T_{\text{act}}, \qquad
a_{\text{eff}}(t) = \max\bigl(0,\, t - \hat{t}_s\bigr) + \lvert \Delta t_{\text{skew}} \rvert_{\max} \le a_{\max}
\end{equation}
$$

Symbol definitions in Eq. $\eqref{eq:dbg-loop-staleness}$ (all in `s`, or consistently converted to `ms` when profiling):

| Symbol | Meaning & Measurement Boundary |
| :--- | :--- |
| $T_{\text{loop}}$ | End-to-end latency from physical state sampling to actuator torque response in the commanded direction |
| $T_{\text{sample}}$ | Sensor exposure/ADC sampling, filtering, and driver aggregation buffering (e.g., USB-Serial `latency_timer`) |
| $T_{\text{bus,up}}$ | Uplink transit of state frames over CAN / DDS / serial into the control process queue |
| $T_{\text{infer}}$ | Observation assembly, normalization, inference compute, and safety clamping |
| $T_{\text{bus,down}}$ | Downlink transit of control frames to the driver board/MCU and queue parsing |
| $T_{\text{act}}$ | Current-loop build-up, mechanical backlash take-up, and initial effective actuator torque |
| $t$, $\hat{t}_s$ | Current monotonic master clock reading (`CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW`) at the gate and the raw sample timestamp mapped to the reference domain |
| $\lvert \Delta t_{\text{skew}} \rvert_{\max}$ | Conservative upper bound on residual clock skew across oscillators or hosts (never overwrite $\hat{t}_s$ with receive time) |
| $a_{\text{eff}}(t)$, $a_{\max}$ | Conservative effective frame age including skew, and the hard frame-age ceiling allowed by the operating mode |

> **Critical Pitfall**: If you observe $\hat{t}_s > t + J_{\text{trig}}$ ("future timestamp"), never clamp it to `0` and pass it silently—treat it immediately as a clock-sync fault and fail-closed.

### 3.3 Coupled Frame-Age and Velocity Braking Margin Constraint \{#eq-brake-margin}

Stale frames are dangerous because the physical robot does not pause while waiting for an image. Substituting effective frame age $a_{\text{eff}}(t)$ from Eq. $\eqref{eq:dbg-loop-staleness}$ into the braking safety condition yields Eq. $\eqref{eq:dbg-brake-margin}$:

$$
\begin{equation}\label{eq:dbg-brake-margin}
v_{\max}\bigl(a_{\text{eff}}(t) + \tau_{\text{stop}}\bigr) + d_{\text{brake}} \le r_{\text{safe}}
\end{equation}
$$

Symbol definitions in Eq. $\eqref{eq:dbg-brake-margin}$:

| Symbol | Meaning & Units |
| :--- | :--- |
| $v_{\max}$ | Upper bound on allowed linear velocity of the body or end-effector in the current mode (`m/s`) |
| $\tau_{\text{stop}}$ | Worst-case path latency from gate stop decision to the actuator receiving the stop command (`s`) |
| $d_{\text{brake}}$ | Physical coasting/braking distance after the stop command takes effect (`m`) |
| $r_{\text{safe}}$ | Allowed safety clearance or station arrival tolerance in the current scenario (`m`) |

**Repository-Verified Timescale Reference Anchors** (strictly cited from repository docs, containing no unmeasured edge inference FPS):

| Source Document | Reference Values | Engineering Implication for Troubleshooting |
| :--- | :--- | :--- |
| [VLA Ch. 10 RTC](/docs/foundations/vla/rtc_realtime_execution) (literature context) | At 50 Hz, $\Delta t = 20\text{ ms}$; 3B KV prefill ~`46 ms` (+ ~`13 ms` wired network); accelerated 7B OpenVLA ~`321 ms`; bimanual $\pi_{0.5}$ GPU ~`76 ms` (vanilla) to `97 ms` (RTC, + ~`10–20 ms` remote LAN) | Single large-model passes generally far exceed a `20 ms` tick and must be asynchronous while satisfying Eq. $\eqref{eq:dbg-delay-steps}$ |
| [RUA Ch. 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness) / Quaddle Harness | `MAX_FRAME_AGE = 0.25 s`, `localization_limit = 0.045 m`, station/goal tolerance `0.085 m` | Frames older than `0.25 s` must be rejected; before real-robot tests, back-calculate via Eq. $\eqref{eq:dbg-brake-margin}$ with measured $v_{\max}, \tau_{\text{stop}}, d_{\text{brake}}$ |
| [VLA Ch. 13 Tri-Rate Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timescale-table) (design target) | Agent `~0.2–1 Hz` / VLA `50 Hz` consumption / PD `500 Hz` (`2 ms`) / MCU `10–20 kHz` (`50–100 µs`) | Fast control loop budgets must never include LLM/GPU inference time; physical process isolation is mandatory |

---

## 4. Failure 1: Jitter & Oscillation and Action-Chunk Seam Jumps \{#jitter-oscillation}

**Typical Symptoms**: The robot suddenly "hiccups" or snaps direction on a fixed beat, oscillates rapidly left-right in a spin-lock in place, exhibits high-frequency joint buzzing and heating while standing/walking, or shows periodic torque spikes when bridging a 50 Hz VLA into a 500 Hz PD loop.

### 4.1 Hypothesis Check \{#jitter-hypotheses}

| ID | Competing Hypothesis | Physical / Software Mechanism | Observable Signature |
| :--- | :--- | :--- | :--- |
| **H1** | **Chunk-boundary mode jump or delay exhaustion** | Synchronous inference overruns causing pauses (violating Eq. $\eqref{eq:dbg-delay-steps}$), or naive async hard-splicing between incompatible chunk modes inducing OOD spin-lock | Jitter period equals $s \cdot \Delta t$ exactly; intra-chunk motion is smooth and jumps occur only on chunk switches |
| **H2** | **Cross-rate Zero-Order Hold (ZOH) or scheduling jitter** | 50 Hz node drives 500 Hz loop with step holds; Python GIL / GC / mutex priority inversion preempts RT core; `CLOCK_REALTIME` misuse; DDS default `RELIABLE` causing head-of-line blocking | `50 Hz` step harmonics in spectrum, or stochastic `5–30 ms` control-period spikes |
| **H3** | **Actuator delay / stiffness mismatch or quantization noise** | Loop delay $T_{\text{loop}}$ erodes damping phase margin; excessive `kp`, insufficient `kd` or `action_rate`; excessive high-speed gait bounce; aggressive INT8 PTQ on Action Expert | Self-excited buzzing persists even under static constant commands; amplitude drops immediately on lowering `kp` or reverting to FP16/BF16 |

### 4.2 Minimal Isolation Tests \{#jitter-experiment}

1. **Test A (Split Chunk Boundaries vs. Low-Level Loop)**: Replace the upper-level policy with a constant zero-velocity or smooth sinusoidal command while keeping the exact same 500 Hz PD loop and communication bus. If buzzing disappears, the primary cause is **H1** or Action Expert numerics; if jitter persists, lock onto **H2/H3**.
2. **Test B (Zero-Retrain Temporal Ensembling Comparison)**: Following [Quaddle Ch. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training#temporal-ensembling) and [Appendix B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified), compare "replan after exhausting full chunk" vs. "overlapping exponential-weighted chunks (e.g., `replan=5, k=0.01`)" across identical fixed random seeds **without modifying weights or retraining**.
   - **Repository-Verified Evidence**: On Quaddle SmolVLA `18k` checkpoint, fixed-queue chunk replanning scored only **`6/20` (30%)**, frequently entering in-place spin-locks on rear targets; enabling ACT-style Temporal Ensembling (`replan=5, k=0.01`) at evaluation time alone jumped success directly to **`17/20`–`18/20` (85–90%, 17/17/16 across three independent runs)**.
3. **Test C (Single-Factor Latency & Gait-Speed Ablation)**:
   - Hold the policy fixed in simulation and sweep a FIFO delay queue across `0 / 20 / 40 ms` (cf. [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) pure MuJoCo `3.7.0` stress test: `ideal_cmaes` drops from `+8.73 m` to `+5.57 m` and **falls at `3.90 s` under `40 ms` (`+2.39 m`)**; `robust_cmaes` holds steady at `+4.68 / +4.44 / +4.43 m`).
   - Simultaneously verify whether base gait speed was pushed too high: Quaddle Appendix B confirms that raising open-loop forward speed from `69.8 mm/s` to `108 mm/s` (+55%) caused 10 Hz binary-VLA closed-loop navigation success to collapse to ~**`24%`**—high vertical bounce and inertia amplify replanning overshoot (steady low bounce `0.86 mm` beats peak straight-line speed).
4. **Test D (Percentile Latency & Precision Fallback Comparison)**: Instrument the full chain with `CLOCK_MONOTONIC_RAW` per Eq. $\eqref{eq:dbg-loop-staleness}$ to log `P50 / P95 / P99 / P99.9 / Max` and `P99/P50`; temporarily revert a quantized Action Expert to FP16/BF16 and compare end-effector jitter amplitude.

### 4.3 Fixes \{#jitter-fix}

- **Policy & Seam Layer (Addresses H1)**:
  - Immediate mitigation: enable **Temporal Ensembling** over overlapping chunks ($\hat{a}_t = \sum_i w_i a_{t\mid t_i}/\sum_i w_i,\; w_i = \exp(-k(t-t_i))$) or implement async producer-consumer + Guided Inference / soft masking per [VLA Ch. 10 RTC](/docs/foundations/vla/rtc_realtime_execution) for continuous seams.
  - Ensure $d \le H - s$ in Eq. $\eqref{eq:dbg-delay-steps}$; if $d$ chronically exceeds the budget, cut inference overhead or modestly widen the prediction margin rather than shrinking $s$ further.
- **Runtime & Comms Layer (Addresses H2)**:
  - Implement [VLA Ch. 13 tri-rate async decoupling](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#tri-rate-processes): isolate Agent / VLA / `robotd_pd` into separate processes, configure `isolcpus` + `SCHED_FIFO` + `mlockall` on the control core, and replace mutexes with **lock-free / wait-free triple-buffer SPSC slots** to eliminate priority inversion.
  - Route high-rate images through POSIX `shm_open` + `mmap` + SeqLock zero-copy; explicitly configure DDS **`BEST_EFFORT` + `KEEP_LAST(1)`** on `500 Hz` `LowState / LowCmd`—never leave default `RELIABLE` enabled where it causes head-of-line blocking.
  - Insert **slew-rate-limited linear interpolation** between 50 Hz and 500 Hz to eliminate ZOH step impulses; standardize all control and timeout checks on `CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW`.
- **Control & Numerical Precision Layer (Addresses H3)**:
  - Reduce hardware `kp`, moderately raise `kd`, or enable action low-pass filtering (ensuring `last_action` in observations matches training contracts—see §7), and inject 1–3 steps of delay randomization plus `action_rate` penalty during training.
  - During quantization, keep the **Action Expert, LayerNorm/RMSNorm, and normalization statistics in FP16/BF16 or FP32** to prevent multi-step denoising from amplifying low-bit PTQ errors.

---

## 5. Failure 2: Empty Grasp & Systematic Offset, Distribution Shift, and "Loss Drops While Closed-Loop Collapses" \{#empty-grasp-bias}

**Typical Symptoms**: Training L1 / Flow Matching loss declines smoothly, yet closed-loop evaluation consistently misses grasps by several centimeters, ignores rear targets, spins endlessly in the same OOD state, or looks great in one "cherry-picked success GIF" while batch evaluation plunges.

### 5.1 Hypothesis Check \{#bias-hypotheses}

| ID | Competing Hypothesis | Physical / Software Mechanism | Observable Signature |
| :--- | :--- | :--- | :--- |
| **H1** | **Covariate shift & overfitting (more steps hurt)** | BC errors compound over rollouts, or continued training on small datasets overfits static visual textures; or replanning/quantization introduces systematic extrapolation | Training loss hits a new low, while early/mid ckpts outperform late ckpts in closed-loop eval |
| **H2** | **Defective expert/data contract or leakage** | Expert tips over in certain sectors and gets silently filtered; `leader` target angles mixed with lagged `follower` readings; `stats.json` leaked held-out set; broken `frame_index` after frame deletion; missing loss mask on padded frames | Consistent failure in a fixed quadrant/pose range, or near-zero offline reconstruction error with biased online amplitude/direction |
| **H3** | **Camera extrinsic/depth offset or tiny eval sample** | Bracket micro-shift, stale intrinsic/extrinsic calibration, or unsynchronized timestamps cause systematic cm-level grasp offsets; drawing conclusions from 1–5 videos misleads via variance | Grasp error vector forms a constant bias in workspace or scales linearly with depth |

### 5.2 Minimal Isolation Tests \{#bias-experiment}

1. **Test A (Multi-Ckpt + Multi-Episode Fixed-Seed Sweep—Reject Single-Video Self-Deception)**: Evaluate early, mid, and late checkpoints on the same fixed seeds for at least **20 closed-loop episodes**.
   - **Repository-Verified Evidence**: In [ACT Bimanual Cube Transfer](/docs/practices/vla/act) (currently in Chinese) (RTX 4080 SUPER, `50k` steps, L1 loss `0.0631`), a single failed episode reached a max reward of only `2/4`; extending to 10 episodes yielded `60%`; and the final 20-episode closed-loop evaluation achieved **`10/20` (50%)**. A single success clip is never a convergence criterion.
2. **Test B (Full-Sector Expert Audit—Check Upstream Data Before Model)**: Re-run the data-collection scripted expert (or human demo replay) in closed loop across the high-failure sectors.
   - **Repository-Verified Evidence**: [Quaddle Appendix B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#arc-gear-failure) initially attributed rear-target failures to "insufficient data coverage," until an 8-gait sweep revealed the arc steering gears themselves were failing (weak diff-freq `1.5/2.5 Hz` deadband oscillation, strong diff-freq `1.0/3.0 Hz` roll `> 30°` tip-over in ~`2 s`, anti-phase equal-amplitude cancellation sprinting `118 mm/s` into tip-over). Switching to duty-asymmetric steering (`steer_L = 1.22` / `steer_R = 0.61 rad/s`) brought the expert to **`21/21`** first, making the data usable.
3. **Test C (Apply the Quaddle Six-Falsified-Controls Mindset—Don't Trust Intuitive Levers Blindly)**: In [Quaddle Appendix B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified), facing a `2/20 → 6/20` plateau, the team tested and **falsified all 6 common training-side hypotheses** one variable at a time:
   - ① 90k-frame gear distribution audit (forward 44% / left 32% / right 24%, rear symmetric) → ❌ ruled out;
   - ② Flow Matching denoising steps `10 → 20` → ❌ tied with 10 steps;
   - ③ Quantizer mutual-exclusion hard clamp on negative `vx` → ❌ flat at `2/20`;
   - ④ Simply adding training steps `18k → 30k → 43k` → ❌ **degraded `6/20 → 5/20 → 2/20` due to overfitting**;
   - ⑤ Single-channel 1D action + 15–30 s long recovery → ❌ `3/20` and `2/20`, both worse than 2D baseline `6/20`;
   - ⑥ **DAgger closed-loop collection on policy spin OOD states + expert correction retraining (`18k → 24k`)** → ❌ **only `3/20`**, failing to break the spin-lock!
   - Switching without weight changes to eval-time **Temporal Ensembling (`replan=5, k=0.01`)** jumped to **`17/20 → 18/20` (90%)**; subsequently adding 48 targeted `seq-depart` episodes (large-angle departure right next to blocks) and fine-tuning to `22k` stabilized L2 `18/20` and L4 `17/20`.
4. **Test D (Read-Only Data Contract & Extrinsic Reprojection Audit)**: Inspect `meta/info.json` → `meta/stats.json` → Parquet `timestamp/frame_index/episode_index` → MP4 frame orientation (see [Embodied Data Flywheel §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset)); verify camera reprojection residuals on known calibration corners or fixed tabletop landmarks (see [Sensor Calibration](/docs/foundations/perception/sensor-calibration-sim2real) and [Online Calibration & Diagnosis](/docs/foundations/perception/online-calibration-diagnosis)).

### 5.3 Fixes \{#bias-fix}

- **Clear Distribution & Eval Illusions First**: Report confidence intervals and per-stage failure breakdowns over `≥20` fixed-seed episodes; when extra steps hurt closed-loop score, stop early and roll back to the peak closed-loop ckpt, testing eval-time smoothing (Temporal Ensembling) and full-sector expert audits before launching DAgger or extra collection.
- **Fix Hard Data-Contract Bugs**:
  - Compute normalization stats (`stats.json` / `norm_stats.json`) strictly on the training split—never leak validation/held-out sets;
  - Unify `action` physical semantics (absolute joint angles vs. delta poses, radians vs. degrees, **`leader` commands vs. lagged `follower` readings**, gripper open/close sign);
  - Assert `len(table) == length` and `frame_index == np.arange(length)` after trimming/merging, and **apply a loss mask to boundary padding frames**.
- **Targeted Gap-Filling Instead of Blind Doubling**: When a concrete state hole is confirmed (like Quaddle's close-to-block departure `seq-depart`), collect only that sub-distribution and verify with low-LR short fine-tuning against a regression suite.
- **Fix Geometric Offsets via Deterministic Calibration**: For physical mount/camera shifts, re-calibrate intrinsics and `T_cam^base` with a calibration version stamp—never try to "memorize" stale extrinsics via VLM prompts or extra demos.

---

## 6. Failure 3: Long-Horizon Step Forgetting, False Completion, and Stale-Frame Mismatches \{#long-horizon-forgetting}

**Typical Symptoms**: Single-step grasping or "walk to red block" works well, yet once the task upgrades to "obstacle avoidance" or "visit red then blue, stop on green," the policy skips steps, dithers back and forth, finishes using cached stale images, or **re-executes non-idempotent actions or reports false completion** after odometry drift or RPC timeouts.

### 6.1 Hypothesis Check \{#forgetting-hypotheses}

| ID | Competing Hypothesis | Physical / Software Mechanism | Observable Signature |
| :--- | :--- | :--- | :--- |
| **H1** | **End-to-end reactive policy exceeds memory capacity** | Small reactive models with frozen backbones lack an explicit external state machine to track multi-stage order, conditional triggers, and local safety repulsion simultaneously | L3/L4 success stalls or drops slightly even after doubling data/steps; typical failures include skipping stage 1 or colliding with non-target blocks |
| **H2** | **Missing gates allow stale frames, drift, and self-certified false completion** | Driver/buffer returns stale images without checking original $t_{\text{stamp}}$ (violating Eqs. $\eqref{eq:dbg-loop-staleness}$ and $\eqref{eq:dbg-brake-margin}$); execution function trusts `ok: true` without an independent verifier | Trajectory logs show persistent localization residual breaches, or `completed = true` reported while the robot is outside tolerance at capture time |
| **H3** | **Non-idempotent retries & concurrent state races** | Blind retry of `push` / `rotate` after network timeout (compounding physical side effects); missing `idempotency_key` and `expected_state_version` optimistic locks; `stop` swallowed by regular throttling | Same logical sub-goal executed twice, or logs show conflicting concurrent commands and delayed E-Stop |

### 6.2 Minimal Isolation Tests \{#forgetting-experiment}

1. **Test A (Strip Stage Memory: End-to-End vs. Frozen Atomic Skills + Deterministic Orchestration)**: Keep random seeds, pass criteria, and L2 weights **byte-identical**, and split the composite task into "deterministic state machine + local reflex layer + frozen single-step skill."
   - **Repository-Verified Evidence** ([Quaddle Ch. 8 `vla-decomposition`](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition)): Scaling end-to-end data from `200 eps / 6k steps` to `600 eps / 12k steps` (`×3` data, `×2` steps) saw **L3 obstacle avoidance edge down from `3/20` (15%) to `2/20` (10%)** and **L4 conditional composition remain stuck at `0/20` (0%)**. Freezing L2 (`skill_nav(color)`) and adding an external non-target block reflex (`< 15 cm`, `±100°` turn for `0.8 s` followed by clearing the Ensembling cache) plus a stage orchestrator achieved—**with zero retraining and zero weight changes**:
     - **L3 obstacle avoidance**: `10% (2/20)` → **`80% (16/20)`**;
     - **L4 conditional composition**: `0% (0/20)` → **`85% (17/20)`** (`stop_on_green` `10/10`; `red_then_blue` red leg `10/10`, handoff `10/10`, blue leg `7/10`, with the remaining 3 misses traced to the low-level kinematic weak-side turning ceiling of `~5°/s` near blocks).
2. **Test B (Fault-Injection Matrix: Local Guardrails On vs. Off)**: Inject odometry drift, cached stale frames, and blocked lanes on a fixed simulation corridor, comparing unguarded vs. guarded runtime harnesses.
   - **Repository-Verified Evidence** ([Quaddle Ch. 10 `harness-vla-faults`](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection) and [RUA Ch. 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#verified-evidence), **5 scenarios × 2 seeds × 3 schedulers = 30 episodes**, CPU-only):
     - Under `blocked` lane faults, all three schedulers stopped safely with zero collisions (`2/2`);
     - Excluding `blocked`, guarded `fixed` and `event` schedulers (`MAX_FRAME_AGE = 0.25 s`, `localization_limit = 0.045 m`, tolerance `0.085 m`) both achieved **`8/8` with zero false completions**; unguarded `step` achieved only **`2/8` genuine passes and produced `6/8` false completions**.
     - `combined` seed 0 (`event`) trace: drift `> 4.5 cm` caught around `5.9 s`, stopped for `0.9 s` to relocalize; rejected cached stale frame at station B (initial age `11.3 s`), re-captured a fresh blue frame after `1.4–1.7 s`, and stopped within the `8.5 cm` tolerance.
3. **Test C (Stale-Frame Rejection & Serial Deduplication Dry Run)**: Run `vla_mission` with `--inject-stale` (`0.85 s` stale frame) and inspect the serial bridge log.
   - **Repository-Verified Evidence** (`stop_on_green` · `expert` · seed `7000` · MuJoCo `3.16.0`): `verified: true` within `10.5 s` with `stale_rejects: 1` forcing `stop`; across `85` skill calls from the `10 Hz` layer, `OpenCatBridge` throttling/dedup emitted only **`8` effective serial tokens** (~`90%` redundant serial write savings).

### 6.3 Fixes \{#forgetting-fix}

- **Architectural Layering (Addresses H1)**: Stop forcing end-to-end weights to act as a multi-stage state machine; freeze validated short-horizon skills behind a standard `Skill` protocol (e.g., `NavigationSkill`), and delegate **stage transitions, per-stage timeouts (e.g., `60 s`), and local avoidance reflexes** to a deterministic orchestrator or declarative Policy Graph (see [RUA Robot Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)).
- **Observation Freshness & Independent Verifier (Addresses H2)**:
  - Preserve original monotonic `t_stamp` on every sensor frame and enforce Eqs. $\eqref{eq:dbg-loop-staleness}$ and $\eqref{eq:dbg-brake-margin}$ at every tick; reject stale frames or localization breaches into bounded `RETRY / RECOVER` (e.g., `3.5 s` relocalization cap, max `3` re-captures) before `ABORT`.
  - Physically decouple "executor return" from the **Temporal Verifier**: the verifier consumes only immutable sliding-window evidence `(t, stamp, station/camera_id, pose, image/color)` and explicitly tracks `false_completion`; enforce `timeout = 20 s`, `max_retries = 0`, and an `allowed_actions` allowlist on external planners.
- **Idempotency Locks, Unknown State & Throttle-Exempt E-Stop (Addresses H3)**:
  - Route all state-mutating MCP skills through a **single-writer FIFO serial queue** carrying `idempotency_key` and optimistic `expected_state_version`; mark `irreversible_contact` timeouts as **`UNKNOWN_STATE`** and re-observe read-only before any retry.
  - `stop / safe_stop / estop` **unconditionally bypass throttling, deduplication, and version locks** (verify constructor defaults: e.g., `OpenCatBridge.__init__` defaults to `min_interval_s=0.0, dedupe=False`, so enable `0.2 s / True` at the entry point, and note that only `estop()` latches while `check_watchdog()` sends `kbalance` without latching).

---

## 7. Failure 4: Sudden Sim2Real Instability, Swapped Leg Thrashing, and Power/Thermal Cutouts \{#sim2real-instability}

**Typical Symptoms**: The policy runs stably in its training simulator, yet on transfer to another simulator (MJX / Isaac Lab → MuJoCo / official stack / WASM) or immediately upon enabling on real hardware, legs thrash violently, the robot flips sideways, slips on tile floors, or reboots/browns out after a few steps while servos overheat.

### 7.1 Hypothesis Check \{#sim2real-hypotheses}

| ID | Competing Hypothesis | Physical / Software Mechanism | Observable Signature |
| :--- | :--- | :--- | :--- |
| **H1** | **Cross-sim / deployment contract mismatch (most common)** | Swapped joint order/signs (DFS vs. BFS / SDK slots), `wxyz` vs. `xyzw` quaternion swap, extra/missing $R^\top$ rotation, missing/duplicated normalization, unzeroed hidden/FIFO state, or solver/friction mismatch | Violent backward leg kick on frame 0, or `yaw = 0` looks fine while `yaw = ±0.7 rad` flips immediately |
| **H2** | **Power ceiling or thermal load breach (clear hardware first)** | Continuous BEC current limiting, high internal resistance of aged batteries triggering MCU brownout reset under load, or overrated servos running near stall-torque RMS overheat limits | Whole robot resets/powers off mid-stride before divergence, or joint torque fades sharply as motors heat up |
| **H3** | **Unmodeled actuator latency, backlash, or low friction** | Real loop has unrandomized `20–40 ms` delay, gear backlash deadband, or lower floor friction; or jumping straight from `Passive` to full `kp` triggers inrush current spikes | Air-test jogging passes, but ground start or acceleration slips/tips, or stand-up trips overcurrent |

### 7.2 Minimal Isolation Tests \{#sim2real-experiment}

1. **Test A (Three-Layer ONNX Numerical Contract & First Divergence Tick `t_div`)**: Follow the top-down funnel in [Sim2Sim Guide §2.6](/docs/practices/quadruped/sim2sim/placeholder#onnx-parity-script) before ever touching the floor:
   - **Layer 1 (Static Contract)**: Feed 256 samples drawn from $\mu \pm 3\sigma$ (or $\mathcal{N}(0, I)$ if unnormalized) through training framework vs. ORT; require $\max|\Delta| < 10^{-5}$ (e.g., Pupper v3 archived `1.5497e-06`; Unitree G1 stateless LSTM ONNX is `127 KB`, 9 snapshots `max_err = 1.19e-6`).
   - **Layer 2 (Multi-Yaw Physics Fixtures)**: Verify `observation` and `action` at non-zero yaw angles (e.g., `yaw = 0, 0.7, -0.4 rad`)—exposes joint mapping and quaternion/rotation transpose bugs.
   - **Layer 3 (Per-Tick Rollout Diff for `t_div`)**: `t_div = 0` points to reset/initial state/hidden-state/FIFO zeroing; divergence at first foot strike points to solver/friction/closed-chain constraints; drift after several cycles points to PD gains, `decimation`, delay, or MuJoCo minor versions (e.g., Quaddle web/local `3.16.0` vs. earlier GPU VLA `3.8.1`).
2. **Test B (Quick Audit Against Six Verified High-Risk Contract Mismatches)**:

| Contract Dimension | Repository-Verified High-Risk Cases | Mandatory Verification Action |
| :--- | :--- | :--- |
| **Joint Order & Chain Sequence** | **Go2** training `FL/FR/RL/RR` vs. `scene_go2.xml` / SDK `FR/FL/RR/RL` (`joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`); **Pupper v3** `pupper_v3.xml` uses `HFE (±Y) → HAA (-X) → KFE (±Y)`—never confuse with CS123 simplified `skeleton.xml` (`HAA → HFE → KFE`, `FL/FR/RL/RR`); **Flamingo** BFS vs. DFS slice permutation | Never hardcode indices; bind by name via `mj_name2id` / `actuator_trnid` at startup, and jog each joint `±0.05–0.10 rad` in air to verify right-hand-rule polarity |
| **Quaternion & Projected Gravity** | MuJoCo / Isaac Lab use **`[w, x, y, z]`**, ROS / SciPy default to **`[x, y, z, w]`**; Go2/Pupper forward `+X`, Quaddle forward **`-Y`** | Static level reading of $\mathbf{g}_b$ must sit near **`[0, 0, -1]`**; check signs with 4-way hand tilt |
| **Special Training-Time Obs Contracts** | **Pupper v3** `pupper_env.py:475` applies an extra `rotation.T` to `qvel[3:6]` that is already in body frame, and feeds raw clipped `last_action` instead of EMA `filtered_action` back into obs | **The sole ground truth is strict parity with the weights' actual training contract** (`pupper.mjs:23-24` faithfully reproduces it); fixing the bug requires simultaneous retrain + re-export |
| **Baked Normalization & Reset** | Go2 bakes `Sub/Div` (`opset 17`); Pupper v3 has no norm; G1 LSTM uses explicit `(obs, h_in, c_in)` | Check for missing or double normalization; on reset, zero `last_action`, `filtered`, `h/c`, and fill FIFO with default stance |
| **Solver, Friction & Closed Chains** | Go2 MJX → official stack tracking (`vx: 0.93 → 0.85`, `vy: 0.30 → 0.18`, `wz: 0.81 → 0.41`); Quaddle ball feet `14 mm/s` vs. rollers `70–113 mm/s`, closed-chain `<equality><connect>` residual `< 2 mm` | Archive model SHA-256 and MuJoCo version; run multi-command regression (`npm run check:simulation`) |
| **Actuator Type & PD Path** | Pupper `pupper_v3.xml` default `biasprm` is overridden at runtime to `kp = 5.0, kd = 0.25`; Go2 `<motor>` + external PD `kp=[20, 20, 40]`, `kd=[1, 1, 2]` | Never mix up `<position>`/`<general>` with `<motor>` external PD; verify `dt`, `decimation`, and `ctrlrange` |

3. **Test C (Power Ceiling & Thermal Load Audit—Clear Power Before Tuning Control)**: Following [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo) 100-world perturbed stress tests in MuJoCo `3.7.0` (**pure simulation, not yet validated on physical hardware**):
   - **Undersized `5A` BEC**: Even `robust_cmaes` (which passed `100/100` on healthy power) suffered **`100/100` overcurrent brownout falls** on a `5A` BEC (single-factor fall at `0.26 s`; critically, median min voltage remained `6.74 V` without hitting the `4.8 V` brownout threshold—watching voltage alone misses overcurrent trips!).
   - **High-Resistance Aged Pack (`6.6 V / 0.22 Ω`)**: `robust_cmaes` fell to `79/100` (`21` brownout-reset falls) with **median min voltage dragged down to `4.72 V`** (single-factor `4.68 V`, right against the `4.5 V` brownout reset); `ideal_cmaes` collapsed to `0/100` (`60` brownouts).
   - **Healthy Power (`2S LiPo + 15A BEC`) Baseline**: `robust_cmaes` passed **`100/100`** (`7.02 V`, RMS `23.5%`, 0 brownouts), whereas `ideal_cmaes` scored only `6/100` (`77` falls, `11` brownouts).
   - **RMS Thermal Redlines**: Track `RMS(τ_i / τ_stall)`—**`> 36%` triggers continuous thermal warning** and **`> 50%` triggers overheating abort**; on overrated servos whose true torque is `50%` of spec, an apparent `24.7%` load represents **`49.4%`** of true stall torque and will silently burn out windings.

### 7.3 Fixes \{#sim2real-fix}

- **Enforce Five-Stage Bring-Up—Never Skip Gates**: Execute [Sim2Real Guide §7](/docs/practices/quadruped/sim2real-guide/placeholder#bringup-checklist) strictly in order—**Offline Replay (Dry Run) → Suspended Air-Test → Tethered Zero-Velocity Stand (≥30 s) → Low-Speed Flat Ground (30%–50% cap) → Progressive Unlock & Disturbance Checks**; require a two-person crew on first bring-up (Lead Operator + Safety Spotter with veto power).
- **Smooth Stand-Up & Power Hardening**: Use a `2.0–3.0 s` piecewise-linear **PD ramp** for `FixStand` ($k_{d,\min} > 0$, soft joint limits inset by $\Delta q_{\text{margin}}$ such as `0.05–0.10 rad` from hard stops); upgrade to a high-headroom BEC / low-resistance healthy battery and verify terminal drop before tuning control gains.
- **Lock Down L0–L3 Tiered E-Stop & Idempotent Reset Contracts**:
  - `L0 Normal` → `L1 Degraded Freeze` (minor frame-age/residual/current warning) → **`L2 Latched Soft E-Stop`** (tilt / heartbeat timeout / `RMS > 50%` / soft E-Stop: via `safetyBypass` **unconditionally bypass throttling, dedup, and optimistic version locks** to engage pure damping `kp=0, kd>0` or `kbalance` and latch) → **`L3 Hardware E-Stop / STO`** (physically cuts actuator bus; software auto-reclose forbidden).
  - **Explicit `reset_estop` Contract**: May bypass throttling and `expected_state_version`, but **must retain `idempotency_key` deduplication and enforce `operator_ack: true`** (preventing replayed reset packets from clearing a newly latched E-Stop), and may only transition back to `Passive` standby—never directly to `Velocity` (see [RUA Robot Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) contract unit tests).

---

## 8. Failure 5: RL Reward Hacking, Early-Death Suicide, and Scale Illusion \{#reward-hacking}

**Typical Symptoms**: Training return climbs steadily while the robot stands rigidly frozen, spasms on the floor, exploits collision spikes to "launch" for points, or intentionally falls immediately to truncate negative penalties; or late-training return dips and developers prematurely kill a converging run; or an ideal-sim "speed champion" collapses instantly under any perturbation.

### 8.1 Hypothesis Check \{#reward-hypotheses}

| ID | Competing Hypothesis | Physical / Software Mechanism | Observable Signature |
| :--- | :--- | :--- | :--- |
| **H1** | **Intentional early-death suicide or standing idle (unclipped negative sum)** | Per-step regularization penalties sum negative, so falling immediately minimizes cumulative loss; or standing still earns safe `alive` points more reliably than stepping | `episode_length` collapses short (early death), or `episode_length` hits max while velocity tracking error equals full command |
| **H2** | **Scale illusion from reading raw `scale` numbers alone** | Misreading `scale = -2.5e-7` as "barely active" and `scale = -20.0` as "harsh penalty," ignoring $10^7\times$ differences in the underlying squared state magnitudes | Changing one weight by 10× either does nothing or instantly freezes the gait / triggers violent jitter |
| **H3** | **Optimizer exploiting sim loopholes or misdiagnosing late-training dips** | PPO / CMA-ES exploits zero-delay / zero-thermal / infinite-power loopholes in ideal sim; or late-stage exploration-vs-smoothness rebalancing at full `episode_length` is mistaken for collapse | Ideal champion's pass rate plummets under perturbations; or total return dips while `episode_length` stays pinned at max |

### 8.2 Minimal Isolation Tests \{#reward-experiment}

1. **Test A (Scaled Net-Contribution Breakdown + `episode_length` Co-Inspection)**: Never stare at total return alone! Pull logged **post-`scale * dt` net contributions** for every term alongside `episode_length`, `noise_std`, and KL adaptive learning rate.
   - **Repository-Verified Evidence** ([Unitree G1 16 Reward Terms & 10,000-Iter PPO Training Dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese)):
     - **Anti-suicide clip**: Setting **`only_positive_rewards = True`** in `unitree_rl_gym` clips negative per-step sums to `0`, preventing early-death loss avoidance; 4 positive terms (`tracking_lin_vel +1.0`, `tracking_ang_vel +0.5`, `contact +0.18`, `alive +0.15`) and 12 negative regularizers shape "survive first, then walk well" (`episode_length ≥ 1000`, full 20 s, reached by iteration `1,135`).
     - **Raw `scale` vs. true scaled contribution**: `dof_acc` has raw weight **`-2.5e-7`**, yet because squared joint accelerations reach $10^5$, its net contribution over the final 500 iterations reaches **`-0.089`** (the third-largest regularizer!); conversely, `feet_swing_height` has raw weight **`-20.0`**, yet because $(0.08\text{ m})^2 = 0.0064$ and converged error is tiny, its net contribution is only **`-0.0094`**. Core net contributions in the same window: `tracking_lin_vel +0.802`, `contact +0.298`, `tracking_ang_vel +0.187`, `alive +0.149`, `action_rate -0.114`, `dof_vel -0.088`, `lin_vel_z / ang_vel_xy / hip_pos` at `-0.045` each, `torques -0.043`, `orientation -0.0045`.
     - **Late dip ≠ training collapse**: After iteration `8,000`, smoothed total return dipped from near peak (raw peak `23.110 @ 5,285`, smoothed `22.614 @ 5,539`) down to **`17.42` (iter `9,021`)** before rebounding to **`20.36`**, while **`episode_length` stayed locked in the `993–1002` full-length band**, adaptive LR held steady at `1.30e-3`, and `noise_std` converged within `0.41–0.53`—this is dynamic rebalancing between velocity tracking, smoothness regularization, and exploration noise, **not policy collapse**.
2. **Test B ("Reward Exploit" Counterexample Stress Test—Applies to Black-Box Search Too)**: Drop a high-scoring ideal-sim policy into non-ideal perturbed worlds (e.g., [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#failure-cases) pure sim): `ideal_cmaes` exploited zero droop, zero delay, and infinite power to sprint **`+8.73 m` (RMS `44.2%`, peak `18.3–23.2 A`)**, then crashed to **`6/100` (`77` falls, `11` brownouts)** across 100 combined perturbed worlds.
3. **Test C (Zero-Velocity & Large-Tilt Anti-Cheat Probes)**: Force `(vx, vy, wz) = (0, 0, 0)` vs. non-zero commands during evaluation to check net drift, and verify whether abnormal terminations (e.g., CS123 Ch. 6 `up_in_body_z < cos(0.52)`, ~`30°`) or artificial cheat forces `xfrc_applied != 0` are occurring.

### 8.3 Fixes \{#reward-fix}

- **Eliminate Early Suicide & Standing Idle (Addresses H1)**: Balance positive/negative terms and verify `only_positive_rewards = True` (or design a proper termination penalty so healthy tracking returns vastly exceed standing `alive` returns); if idle standing persists, check whether the Gaussian kernel width $\sigma$ of `tracking_lin_vel` is too narrow to provide initial gradient.
- **Tune by True Scaled Contribution (Addresses H2)**: Change only `1` term at a time while locking all others, targeting steady-state logged contribution ratios (e.g., ensuring no smoothness penalty drowns out velocity tracking, and no safety boundary penalty vanishes to zero).
- **Bake Physical Reality into Objectives & Constraints Instead of Post-Hoc Patching (Addresses H3)**: Enable torque-speed envelopes, FIFO control delay, friction/mass randomization, and RMS thermal penalties inside training/search (cf. `robust_cmaes` cross-world objective `0.55 × mean + 0.45 × min`, raising combined stress-test pass rate from `6/100` to `100/100`); never rely on soft rewards alone for hard safety limits (tilt, soft limits, overcurrent)—backstop them with low-level hard safety guardrails (§7.3).
- **Interpret Late Fluctuations Rationally**: Declare training collapse **only when `episode_length` clearly craters, `noise_std` diverges, or physical tracking metrics degrade together**; otherwise keep multiple mid/late checkpoints and select using a unified closed-loop benchmark.

---

## 9. Printable Blank Failure Postmortem Card \{#postmortem-card}

After any non-trivial failure in simulation or the hardware lab, copy or print this card for standalone archival. **Never enter estimated numbers or placeholder fake data—leave all unmeasured fields blank as `____`.**

### A. Basic Info & Environment Baseline \{#postmortem-baseline}

| Field | Entry | Field | Entry |
| :--- | :--- | :--- | :--- |
| Incident ID / Date | `____` | Robot Platform / Serial No. | `____` |
| Lead Operator / Safety Spotter | `____ / ____` | Repo Commit / Config Version | `____` |
| Policy Checkpoint Path / SHA-256 | `____` | Simulator / MuJoCo / Runtime Version | `____` |
| Battery Open-Circuit V / Internal R (if any) | `____ V / ____ Ω` | BEC Rated Continuous Current | `____ A` |
| Floor Surface / Ambient Temp | `____ / ____ °C` | Tether & E-Stop Readiness | `[ ] Ready  [ ] N/A (Sim Only)` |

### B. Symptom Triage & Key Measured Fingerprints \{#postmortem-symptoms}

| Field | Entry | Field | Entry |
| :--- | :--- | :--- | :--- |
| Primary Failure Category | `[ ] Jitter/Osc  [ ] Empty Grasp  [ ] Horizon Forgetting  [ ] Sim2Real  [ ] Reward Hack` | Trigger Stage (§7 5-Stage / Offline) | `____` |
| First Trigger Time / First Divergence Tick $t_{\text{div}}$ | `____ s / tick ____` | ONNX Layer 1/2 Max Abs Error | `____` |
| Static Projected Gravity $\mathbf{g}_b$ | `[____, ____, ____]` | Observation Frame Age $a_{\text{frame}}$ (Max) | `____ s` |
| End-to-End $T_{\text{loop}}$ P50 / P95 / P99 / Max | `____ / ____ / ____ / ____ ms` | `P99 / P50` Jitter Ratio | `____` |
| Min Bus Voltage / Peak Total Current | `____ V / ____ A` | Hottest Joint ID / RMS Load % | `____ / ____ %` |
| Triggered E-Stop Tier (L0–L3) & Reason Code | `____` | Raw Video / Trace JSONL Path | `____` |

### C. Hypothesis Checks, Minimal Isolation Tests & Fix Sign-Off \{#postmortem-resolution}

| Hypothesis ID | Hypothesis Description | Minimal Single-Variable Setup (Cmd / Seed) | Quantitative Before → After | Conclusion |
| :--- | :--- | :--- | :--- | :---: |
| **H1** | `____` | `____` | `____ → ____` | `[ ] Confirmed  [ ] Falsified  [ ] Pending` |
| **H2** | `____` | `____` | `____ → ____` | `[ ] Confirmed  [ ] Falsified  [ ] Pending` |
| **H3** | `____` | `____` | `____ → ____` | `[ ] Confirmed  [ ] Falsified  [ ] Pending` |

| Sign-Off Item | Entry |
| :--- | :--- |
| One-Sentence Root Cause Summary | `____` |
| Immediate Mitigation | `____` |
| Permanent Fix & Linked PR / Commit | `____` |
| Locked Regression Test (Script / Assertions / Seeds) | `____` |
| Reviewer Sign-Off / Overall Verdict | `____` · `[ ] Pass  [ ] Fail  [ ] Hold` |

---

## 10. Related Reading & Troubleshooting Toolbox \{#related}

- **Overview & Learning Entry Points**: [Embodied AI Approaches Overview](/docs/overview/embodied-ai-roadmap) · [Learning Path Overview](/docs/overview/learning-path) (currently in Chinese) · [Online Simulation Lab](/simulation) (zero-setup browser playground for Go2 / Pupper v3 / G1 / Quaddle with `P`-key push disturbance)
- **Timing, Low-Latency Deployment & Safety Harnesses**:
  - [VLA Ch. 10: RTC Real-Time Execution and System Delivery](/docs/foundations/vla/rtc_realtime_execution)
  - [VLA Ch. 13: Edge Low-Latency Deployment and Tri-Rate Asynchronous Inference Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [RUA Ch. 2: Low-Latency Runtime Architecture, MCP Tool Contracts, Temporal Verifiers, and Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
  - [RUA Ch. 9: Embodied Failure Detection, Causal Attribution, and Uncertainty Alignment (AHA / REFLECT / KnowNo / Guardian)](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment) (extending offline human triage to online automated attribution and conformal-prediction active help-seeking)
  - [Perception: ODO, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) · [Online Calibration, Evaluation & Fault Diagnosis](/docs/foundations/perception/online-calibration-diagnosis) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese)
- **Imitation Learning, VLA Negative Experiments & Task Decomposition**:
  - [Embodied Data Flywheel & Open Benchmark Landscape](/docs/practices/robot-arm/imitation-learning/placeholder) · [ACT Bimanual Manipulation Training](/docs/practices/vla/act) (currently in Chinese) · [Imitation Learning Theory](/docs/foundations/rl-for-robotics/imitation-learning) (currently in Chinese)
  - [Quaddle Ch. 7: SmolVLA Fine-Tuning & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Ch. 8: VLA Ceiling & Task Decomposition](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) · [Appendix B: Negative Experiments & Speed Ceiling](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes)
  - [Quaddle Ch. 10: Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [Ch. 11: OpenCat Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Ch. 12: System ID & Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance)
- **Cross-Simulator Contracts, Hardware Safety & RL Reward Dynamics**:
  - [Quadruped Sim2Sim Validation Guide](/docs/practices/quadruped/sim2sim/placeholder) · [Quadruped Sim2Real Engineering Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder) · [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/)
  - [Go2 Locomotion: ONNX Export & Official-Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) · [Unitree G1: Reward Functions & 10,000-Iter Training Dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese) · [Unitree G1: Sim2Sim & Browser LSTM Deployment](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese)
  - [RUA Robot Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) · [RL & Control Introduction](/docs/foundations/rl-for-robotics/intro)

**CPU-Only Offline Reproducible Troubleshooting Commands** (run from repo root or respective subproject after setting up per README):
- `npm run check:simulation` (browser WASM cross-engine automated regression covering Go2 / Pupper v3 / G1 / H1 / H1-2 / MicroDuck)
- `codes/practices/quadruped/servo-gait-cmaes/`: `stress_test.py` (13 single-factor ablations and 100-world combined perturbation stress test)
- `codes/practices/quadruped/quaddle-mujoco/`: `python -m harness.mission_runner --suite inspection --scenario all --mode all --seeds 0 1` and `opencat_bridge.py --selftest`
- `codes/practices/robot-arm/rua-mcp-sandbox/`: pure Python 3 stdlib unit tests for MCP contracts, stale frames, and E-Stop bypass
