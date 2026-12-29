---
title: "CPU Gait Search & Actuator Perturbation Stress-Testing"
description: "No GPU required: search a 31-parameter Fourier gait on Pupper v3 in MuJoCo 3.x using pure-NumPy CMA-ES, then stress-test it against torque-speed droop, latency, gear backlash, battery voltage sag, and RMS thermal load."
sidebar_position: 2
displayed_sidebar: practicesQuadrupedSidebar
---

# CPU Gait Search & Actuator Perturbation Stress-Testing

In [CS123 Chapter 5 (Gait Control)](/docs/practices/quadruped/cs123/gait-control), we hand-tuned cycle period, duty factor, and phase offsets to build open-loop gaits, and then jumped straight to deep reinforcement learning (PPO) in [Chapter 6 (Policy Training)](/docs/practices/quadruped/cs123/rl-gait). Between hand-crafted gaits and full RL sits a clean **CPU-only** stepping stone: **parameterize each joint as a low-order Fourier sine series and search its parameters directly in MuJoCo using CMA-ES**.

More importantly, both [Petoi Quaddle Appendix C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#model-approximations) and [CS123 Chapter 6](/docs/practices/quadruped/cs123/rl-gait) note that nominal simulation relies on idealized position servos without **torque-speed droop, control latency, gear backlash/deadband, battery voltage sag, or continuous thermal load limits**. Using the repository's own **Pupper v3 model and MuJoCo 3.x environment**, this white-box lab lets you toggle every actuator imperfection independently and watch firsthand **how a gait that sprints 8.73 m in 8 s in ideal simulation collapses immediately under realistic faults**—and how folding those faults and thermal limits into a CPU CMA-ES search yields a robust gait that passes `100/100` perturbed worlds.

:::note Scope & limitations
All results on this page come strictly from **MuJoCo 3.7.0 simulation** with **no physical hardware validation**. Torque-speed droop, latency, backlash, battery internal resistance, and thermal duty-cycle thresholds are lumped engineering approximations grounded in typical servo datasheets and published measurements. Treat this lab as a pre-deployment simulation stress test, not a substitute for bench identification or staged hardware bring-up (see the [Sim2Real engineering guide](/docs/practices/quadruped/sim2real-guide/placeholder)).
:::

## 1. Why add this lab between hand-crafted gaits and PPO? \{#motivation}

| Approach | Reference | Parameters | GPU needed? | Feedback loop | Strengths & limits |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Hand-crafted gait + IK** | [CS123 Ch. 5](/docs/practices/quadruped/cs123/gait-control) | 5–10 scalars | No | Joint PD only | Transparent, but hard to balance floating-base dynamics by hand once the base weld is removed |
| **Fourier CPG + CMA-ES (this lab)** | [`servo-gait-cmaes`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/servo-gait-cmaes) | 31D | **No (1–2 min on CPU)** | Joint PD (optional IMU) | Zero GPU, ~110 lines of pure NumPy optimizer, trivial to inject actuator faults and ablate failure cases; fixed cadence with no multi-command velocity tracking |
| **Deep RL (PPO)** | [CS123 Ch. 6](/docs/practices/quadruped/cs123/rl-gait) / [Go2 MJX](/docs/practices/amd/unitree-rl-mjx) | Tens of thousands of weights | GPU recommended | Full-state closed loop | Tracks `(vx, vy, wz)` velocity commands and actively recovers balance, at higher compute and tuning complexity |

All source code lives in [`codes/practices/quadruped/servo-gait-cmaes/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/servo-gait-cmaes), reusing CS123's shared `assets/mjcfs/pupper_v3.xml` (`3.17 kg`, 12 hinge joints, `3.0 N·m` nominal stall torque) and existing MuJoCo 3.x environment with no extra optimizer packages.

## 2. Parameterizing a quadruped trot with 31 sine coefficients \{#fourier-cpg}

In `pupper_v3.xml`, the 12 joints are ordered `FR / FL / RR / RL`, with left-leg joint axes mirrored in sign relative to the right side ($s_l = -1$ for symmetric forward swing, splay, and knee flexion). Around Pupper's default standing pose $q_{\text{default}}$, each joint target follows a **DC offset + 1st & 2nd harmonic Fourier series**:

$$
q_{\text{des}, (l,j)}(t) = q_{\text{default}, (l,j)} + s_l \cdot \mathrm{ramp}(t) \cdot \Big(c_{0} + a_1 \sin\phi_l + b_1 \cos\phi_l + a_2 \sin(2\phi_l) + b_2 \cos(2\phi_l)\Big)
$$

where:

- $\phi_l(t) = 2\pi f t + \varphi_l$, with diagonal trot phases $\varphi_{\text{FR}} = \varphi_{\text{RL}} = 0$ and $\varphi_{\text{FL}} = \varphi_{\text{RR}} = \pi$;
- the front leg pair (`FR/FL`) shares 15 coefficients (3 joints × 5 terms), the rear pair (`RR/RL`) shares 15 coefficients, and 1 scalar sets the cadence $f \in [0.9, 3.0]\text{ Hz}$—just **31 parameters** in total;
- $\mathrm{ramp}(t) = \min(1, t / 0.35)$ smoothly blends from standing into periodic motion to avoid an initial current spike.

With only 31 continuous variables, a ~110-line pure-NumPy **CMA-ES** (`cmaes.py`) running across CPU workers evaluates thousands of full MuJoCo rollouts in seconds to two minutes without gradients or a GPU.

## 3. White-box non-ideal actuator, battery & thermal modeling \{#servo-physics}

In `servo_model.py`, we switch `pupper_v3.xml`'s 12 actuators into **explicit torque mode** inside a `250 Hz` physics (`dt = 0.004 s`) / `50 Hz` control (`0.02 s`) loop so every physical defect can be toggled cleanly:

| Imperfection | Physical model & implementation | Stress-test range / threshold |
| :--- | :--- | :--- |
| **① Torque-speed droop** | DC servo back-EMF envelope: in the motoring quadrant ($\tau \cdot \dot{q} > 0$), available torque is clamped to $\tau_{\max}(v)\cdot\max\!\big(0, 1 - \lvert\dot{q}\rvert/\omega_{\max}(v)\big)$; braking retains full stall torque | $\tau_{\text{stall}} = 3.0\text{ N}\cdot\text{m}$, $\omega_{\text{nl}} = 7.0\text{ rad/s}$ |
| **② Control / bus latency** | Discrete 50 Hz FIFO queue delaying commanded joint angles by $d$ control steps | `0 / 20 / 40 ms` (`0 / 1 / 2` ticks) |
| **③ Gear backlash & deadband** | Explicit motor-side angle $q_{\text{motor}}$ referred to the output shaft: free play inside $\pm\delta_{\text{play}}/2$ transmits zero torque until gear teeth engage, combined with an electric deadband $\lvert\Delta q\rvert \le \delta_{\text{db}}$ | `2°–4°` mechanical play + `0.6°–1.0°` deadband |
| **④ Battery voltage sag & brownout** | 12-servo bus current $I_{\text{tot}} = \sum_i \big(I_{\text{idle}} + (I_{\text{stall}}-I_{\text{idle}})\frac{\lvert\tau_i\rvert}{\tau_{\text{stall}}}\big)$ pulls down $V_{\text{load}} = V_{\text{oc}} - I_{\text{tot}} R_{\text{int}}$, scaling both $\tau_{\max}$ and $\omega_{\max}$; exceeding $I_{\text{limit}}$ or dropping below $V_{\text{brownout}}$ triggers a `0.25 s` torque-cut reset | 3 power presets: `2S LiPo + 15A BEC`, `Aged 6.6V / 0.22Ω pack`, `Undersized 5A BEC` |
| **⑤ Thermal load (RMS metric)** | Winding copper heating scales with $I^2 \propto \tau^2$; tracked per joint as $\mathrm{RMS}(\tau_i / \tau_{\text{stall}})$ over the episode | `> 36%` continuous thermal warning, `> 50%` overheating failure |

In the 100-world Monte Carlo stress test, we combine these actuator faults with floor friction randomization ($\mu \in [0.45, 1.20]$), mass variation ($\pm 15\%$), thermal/copy torque derating ($70\%\text{–}100\%$), PD stiffness spread, initial joint offset noise ($\pm 0.03\text{ rad}$), and a random-direction `0.25 m/s` horizontal push over `0.10 s`.

![Battery voltage sag traces, DC servo torque-speed droop envelope, and continuous thermal margin](@site/docs/practices/quadruped/servo-gait-cmaes/figs/actuator-physics-traces.webp)

The right panel explains in a single glance why an ideal-sim sprint breaks on real servos: **the ideal-only CMA-ES gait operates at `6.2 rad/s` RMS joint speed and `44.2%` RMS torque—literally outside the `7.4 V` DC motor torque-speed envelope**. Turning on realistic back-EMF droop immediately starves it of torque and destabilizes its cadence. In contrast, the fault-aware robust CMA-ES gait pulls its operating point down to `3.8 rad/s` and `23.5%` RMS, staying comfortably inside the envelope even when bus voltage sags to `6.0 V`.

## 4. Reproducible CPU runs: ideal sprint vs fault-aware robust search \{#cpu-search}

Reuse CS123's existing MuJoCo 3.x environment (or any Python 3.11+ venv with `mujoco numpy matplotlib pillow pytest`):

```bash
cd codes/practices/quadruped/servo-gait-cmaes
PY=../cs123/.venv/bin/python

# 1. Run 5 unit tests covering CMA-ES, droop math, backlash, and brownout (< 1 s)
"$PY" -m pytest -q tests/test_servo_gait.py

# 2. Ideal-only CPU CMA-ES search (~7.3 s on 12 CPU workers, 1,080 rollouts)
"$PY" search_gait.py --mode ideal --seed 0 --out reports/ideal_gait.json

# 3. Fault-aware 3-stage CPU CMA-ES search (~129.8 s on 12 CPU workers, 10,360 rollouts)
"$PY" search_gait.py --mode robust --seed 0 --out reports/robust_gait.json

# 4. Run unified 13-condition ablation + 300-world Monte Carlo stress test (~20 s)
"$PY" stress_test.py --ideal reports/ideal_gait.json --robust reports/robust_gait.json \
    --worlds 100 --out reports/stress_test_results.json

# 5. Re-render all 4 WebP figures used on this page
"$PY" render_figures.py
```

`--mode robust` uses a three-stage fault curriculum (`severity: 0.45 → 0.80 → 1.00`, evaluating `3 → 5 → 6` perturbed worlds per candidate), blends average and worst-case fitness (`0.55 × mean + 0.45 × min`), and penalizes RMS torque above `28% / 36%` as well as electrical brownouts.

![CPU CMA-ES convergence curves and 100-world Monte Carlo pass rates across power supplies](@site/docs/practices/quadruped/servo-gait-cmaes/figs/monte-carlo-and-search.webp)

Rendering `ideal_cmaes` and `robust_cmaes` side by side under the exact same realistic fault bundle (`40 ms` latency, `2°` backlash, `82%` torque, `μ = 0.65`, `2S LiPo + 15A BEC`, and a `0.25 m/s` lateral push) makes the Sim2Real fragility unmistakable:

![Side-by-side Pupper v3 MuJoCo rollout comparison: ideal sprint vs fault collapse at 1.52 s vs robust walk](@site/docs/practices/quadruped/servo-gait-cmaes/figs/gait-rollout-comparison.webp)

## 5. Single-factor ablations, 100-world stress tests & failure cases \{#stress-test}

All three controllers are evaluated over identical `8 s` rollouts (full JSON archived in `reports/stress_test_results.json`, MuJoCo 3.7.0, `seed=2026`):

1. **`cs123_trot`**: [CS123 Chapter 5](/docs/practices/quadruped/cs123/gait-control)'s exact hand-crafted open-loop trot + numerical IK, placed onto the **unwelded floating-base** Pupper;
2. **`ideal_cmaes`**: naive `2.10 Hz` gait found in 7.3 s on CPU in ideal simulation;
3. **`robust_cmaes`**: fault-aware `1.52 Hz` gait found in 129.8 s on CPU across the three-stage curriculum.

### 5.1 13-condition single-factor disturbance ablation \{#single-factor-ablation}

![13-condition single-factor servo and environment disturbance ablation](@site/docs/practices/quadruped/servo-gait-cmaes/figs/single-factor-ablation.webp)

| Single-factor test (8 s episode) | `cs123_trot` (floating) | `ideal_cmaes` (2.10 Hz) | `robust_cmaes` (1.52 Hz) |
| :--- | :--- | :--- | :--- |
| Ideal sim (no droop/delay/play/sag) | `-0.10 m` (upright, RMS 27.8%) | **`+8.73 m`** (upright, RMS **44.2%**, peak `18.3 A`) | `+4.68 m` (upright, RMS 30.4%, peak `11.4 A`) |
| + Torque-speed droop ($\omega_{\text{nl}} = 7\text{ rad/s}$) | `-0.10 m` (upright) | `+5.58 m` (**-36% speed**) | `+4.45 m` (upright, RMS 26.3%) |
| + `20 ms` control delay | `-0.10 m` (upright) | `+5.57 m` (upright) | `+4.44 m` (upright) |
| + `40 ms` control delay | `-0.10 m` (upright) | **`+2.39 m` (fell @ 3.90 s)** | **`+4.43 m` (upright)** |
| + `2°` backlash + `0.6°` deadband | `-0.21 m` (upright) | **`+0.69 m` (fell @ 1.28 s)** | **`+4.83 m` (upright)** |
| + `4°` backlash + `1.0°` deadband | `-0.36 m` (upright) | `+5.80 m` (upright, lucky phase match) | **`+4.78 m` (upright)** |
| + `70%` torque (warm windings) | `-0.10 m` (upright) | **`+0.38 m` (fell @ 1.20 s)** | **`+4.28 m` (upright, RMS 24.9%)** |
| + `50%` torque (weak/fake servos) | `-0.10 m` (upright) | **`+0.29 m` (fell @ 1.00 s)** | `+3.86 m` (upright, **49.4% of own stall**) |
| + Low friction ($\mu = 0.45$) | `-0.08 m` (upright) | `+5.11 m` (upright) | `+4.22 m` (upright) |
| + `0.25 m/s` lateral push ($t = 4\text{ s}$) | `-0.13 m` (upright) | `+5.52 m` (`0.67 m` lateral drift) | `+4.45 m` (only `0.09 m` drift) |
| + Healthy `2S LiPo + 15A BEC` | `-0.10 m` (min `7.06 V`) | **`+0.55 m` (`23.2 A` cutoff, fell @ 1.28 s)** | **`+4.40 m` (min `7.00 V`, 0 brownouts)** |
| + Aged pack (`6.6 V, 0.22 Ω`) | `-0.09 m` (min `4.80 V`) | **`+0.22 m` (`4.49 V` brownout, fell @ 0.68 s)** | `+3.68 m` (min `4.68 V`, near cutoff) |
| + Undersized `5A BEC` | **`-0.02 m` (fell @ 0.38 s)** | **`-0.01 m` (fell @ 0.28 s)** | **`-0.01 m` (fell @ 0.26 s)** |

### 5.2 100-world Monte Carlo stress test across power supplies \{#monte-carlo}

A world passes if the robot stays upright for `8 s` and advances at least $\max(0.30 \times d_{\text{ideal}}, 0.30\text{ m})$. Verdict rules: `WALKS` requires $\ge 90\%$ pass rate, zero brownouts, and mean max RMS $\le 36\%$; `< 50%` pass rate or overheating (`> 50%` RMS) fails (`DOES NOT WALK`).

| Controller | Power supply | Passed | Fell | Median dist | Mean max RMS | Median min V | Brownout worlds | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `cs123_trot` | `2S LiPo + 15A BEC` | `0/100` | `0` | `-0.27 m` | `28.0%` | `7.05 V` | `0` | `DOES NOT WALK` |
| `ideal_cmaes` | `2S LiPo + 15A BEC` | **`6/100`** | **`77`** | `+0.59 m` | `36.1%` | `6.94 V` | `11` | `DOES NOT WALK` |
| `ideal_cmaes` | `Aged 6.6V / 0.22Ω` | `0/100` | `79` | `+0.30 m` | `28.6%` | `4.53 V` | `60` | `DOES NOT WALK` |
| **`robust_cmaes`** | **`2S LiPo + 15A BEC`** | **`100/100`** | **`0`** | **`+4.62 m`** | **`23.5%`** | **`7.02 V`** | **`0`** | **`WALKS`** |
| `robust_cmaes` | `Aged 6.6V / 0.22Ω` | `79/100` | `21` | `+3.46 m` | `24.7%` | `4.72 V` | `21` | `WALKS, WITH PROBLEMS` |
| `robust_cmaes` | `Undersized 5A BEC` | **`0/100`** | **`100`** | `-0.01 m` | `10.0%` | `6.74 V` | `100` | `DOES NOT WALK` |

### 5.3 Four failure cases worth keeping \{#failure-cases}

Preserving negative results is the core lesson of this lab:

1. **Failure Case 1 — Kinematic stepping ≠ floating-base propulsion (`cs123_trot`: `0/100`)**:
   Chapter 5 welded the base to inspect leg phase and foot clearance. Dropping that exact open-loop trot onto an unwelded floating base stays upright without falling yet drifts slightly backward (`-0.10 m` ideal, `-0.27 m` perturbed). True locomotion requires optimizing against floating-base contact dynamics.
2. **Failure Case 2 — Ideal-sim speed champion collapses under real servos (`ideal_cmaes`: `8.73 m → 6/100`, `77` falls)**:
   Optimizing ideal speed exploits infinite motor bandwidth, zero latency, and unlimited current, settling on a `2.10 Hz` sprint (`6.2 rad/s` RMS speed, `18.3–23.2 A` peak current). It crashes under `40 ms` delay (`3.90 s`), `2°` play (`1.28 s`), `70%` torque (`1.20 s`), and even trips a healthy `15A BEC` (`1.28 s`). Notice also that it accidentally survives `4°` play (`5.80 m`) while falling at `2°` play (`1.28 s`)—a classic sign of fragile phase sensitivity, proving why single-point checks mislead and 100-world sweeps are necessary.
3. **Failure Case 3 — Hardware power ceilings cannot be trained away (`5A BEC`: `0/100`; `Aged pack`: `79/100`)**:
   Even `robust_cmaes` (`100/100` on healthy power) drops to `0/100` on an undersized `5A BEC` (trips cutoff within `0.26 s` in every world) and degrades to `79/100` on a high-resistance aged battery (`21` brownouts near `4.5 V`). On hardware, check bus voltage sag and BEC continuous current margin before tuning controllers.
4. **Failure Case 4 — Hidden thermal failure on weak/fake servos (`50%` torque)**:
   `robust_cmaes` still walks `3.86 m` without falling when torque is halved, but its `24.7%` nominal RMS becomes **`24.7% / 0.50 = 49.4%`** of a weak copy's *actual* `1.5 N·m` stall torque—sitting right on the `50%` overheating cliff where real hobby servos burn out in minutes.

## 6. Boundaries, limitations & next steps \{#limits}

- **What this lab solves**: Builds hands-on intuition in 2 minutes on any laptop CPU for parametric gait search, non-ideal actuator modeling, and 100-world Monte Carlo stress testing.
- **What it does not replace**:
  1. The Fourier CPG here is **open-loop and fixed-cadence**—it does not track arbitrary `(vx, vy, wz)` velocity commands or execute closed-loop capture-point recovery. For closed-loop policies, continue to [CS123 Chapter 6 (PPO)](/docs/practices/quadruped/cs123/rl-gait) or [Unitree Go2 MJX](/docs/practices/amd/unitree-rl-mjx).
  2. Backlash, voltage sag, and RMS heating are lumped approximations and omit 3D-printed frame compliance, cable drag, and real servo-to-servo variance. Always follow the [Sim2Real engineering guide](/docs/practices/quadruped/sim2real-guide/placeholder) before running on physical hardware.
- **Suggested extensions**:
  1. Add a 6D IMU feedback matrix (`roll, pitch, yaw` and angular rates) inside `FourierGaitCPG.__call__` and compare open-loop vs lightweight IMU feedback under larger pushes (`0.45 m/s`).
  2. Wrap a trained [CS123 Chapter 6](/docs/practices/quadruped/cs123/rl-gait) PPO checkpoint as `controller_fn(t, qpos, qvel)` inside `servo_model.py` to test how an unrandomized RL policy degrades under `40 ms` delay and `2°` backlash—then add those faults back into RL training.

## 7. Acknowledgements & further reading \{#references}

- This practice was directly inspired by community [Issue #36](https://github.com/datawhalechina/dive-into-embodied-ai/issues/36) (`@abdumutalipabay0`). For empirical hobby-servo strength measurements, thermal bounds, battery sizing, and an independent multi-world exam specification, see [itwalks](https://github.com/abdumutalipabay0/itwalks) (MIT) and its [validation/EXAM.md](https://github.com/abdumutalipabay0/itwalks/blob/main/validation/EXAM.md).
- Nikolaus Hansen, *The CMA Evolution Strategy: A Tutorial* ([arXiv:1604.00772](https://arxiv.org/abs/1604.00772)).
- Related chapters: [CS123 Ch. 5 · Gait Control](/docs/practices/quadruped/cs123/gait-control) · [CS123 Ch. 6 · Policy Training](/docs/practices/quadruped/cs123/rl-gait) · [Quaddle Appendix C · Physical Limits](/docs/practices/quadruped/quaddle-mujoco/physical-limits) · [Sim2Sim validation guide](/docs/practices/quadruped/sim2sim/placeholder) · [Sim2Real engineering guide](/docs/practices/quadruped/sim2real-guide/placeholder).
