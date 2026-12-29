---
title: "Bipedal Dynamic Balance and Disturbance Rejection"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Principles and practice of dynamic balance for biped and wheeled-biped robots: support polygon and CoP/ZMP criteria, LIPM and Instantaneous Capture Point (ICP/DCM) derivation, centroidal angular momentum and CMP extension, in-repo RL push-recovery recipes, and quantitative stress-test protocols."
---

# Bipedal Dynamic Balance and Disturbance Rejection

Unlike quadrupeds with wide multi-point support polygons, biped and wheeled-biped robots are inherently **underactuated inverted pendulums**: narrow support areas and high centers of mass cause external pushes or minor terrain irregularities to rapidly amplify tipping moments. Starting from classical Center of Mass (CoM) and Center of Pressure (CoP) criteria, this chapter derives the Linear Inverted Pendulum Model (LIPM), the Instantaneous Capture Point (ICP / Divergent Component of Motion, DCM), and the centroidal angular momentum / Centroidal Moment Point (CMP) extension, then connects them to real push-recovery configurations, common failure modes, and quantitative stress-test protocols across **MicroDuck RL**, **Flamingo**, and **Unitree G1** in this repository.

---

## 1. Support Polygon, LIPM, and Instantaneous Capture Point (ICP / DCM) \{#lipm-capture-point}

### 1.1 Coordinate Convention and CoM / CoP / ZMP Criteria \{#11-坐标系约定与-com--cop--zmp-判据}

Throughout this chapter, we adopt a right-handed body/ground reference frame:

- $+x$ axis points **forward** (motion in the sagittal plane);
- $+y$ axis points **left** (lateral motion in the coronal plane);
- $+z$ axis points **vertically upward** (gravitational acceleration $\mathbf{g} = [0, 0, -g]^\top$, resultant ground reaction force on the robot $\mathbf{F} = [F_x, F_y, F_z]^\top$).

Determining whether a robot will tip over requires distinguishing two boundary concepts:

- **Support Polygon ($\mathcal{S}$)**: The convex hull of all active contact points on the ground ($z = 0$). During double-support stance on a biped, $\mathcal{S}$ is the convex hull enclosing both foot soles; during single-support stance, it shrinks to the single sole area; on a wheeled biped, it further degenerates into a **single line segment** connecting the left and right wheel contact points.
- **CoM Projection vs. CoP / ZMP**: Static balance requires the horizontal projection $(x, y)$ of the Center of Mass (CoM) to remain inside $\mathcal{S}$. Dynamic walking allows the CoM to temporarily leave $\mathcal{S}$, provided the **Center of Pressure (CoP)**—which coincides on flat ground with the **Zero Moment Point (ZMP)**, the ground point where horizontal tipping moments vanish—stays inside the support polygon ($p_x, p_y \in \mathcal{S}$) so that the foot does not roll over its toe or heel. Once the required restoring torque would force the ideal ZMP past the sole edge, the foot undergoes passive tipping rotation.

### 1.2 Linear Inverted Pendulum Model (LIPM) Derivation \{#12-线性倒立摆模型lipm推导}

Assume the robot maintains a constant CoM height $z_c$ ($\ddot{z} = 0 \implies F_z = m g$) over flat ground ($z_p = 0$), and temporarily neglect the rate of change of centroidal angular momentum ($\dot{\mathbf{L}} = \mathbf{0}$, treating the robot as a point mass). Taking sagittal-plane moment balance about the ground CoP $\mathbf{p} = [p_x, p_y, 0]^\top$ gives:

$$
m \ddot{x} z_c - m g (x - p_x) = 0
$$

Rearranging yields the **Linear Inverted Pendulum Model (LIPM)**:

$$
\begin{equation}\label{eq:lipm-dynamics}
\ddot{x} = \omega_0^2 (x - p_x), \qquad \omega_0 = \sqrt{\frac{g}{z_c}}
\end{equation}
$$

Here $\omega_0$ is the natural frequency of the inverted pendulum ($\text{rad/s}$), and $1 / \omega_0 = \sqrt{z_c / g}$ is the time constant of CoM divergence. The coronal plane obeys the isomorphic equation $\ddot{y} = \omega_0^2 (y - p_y)$.

> **Physical intuition**: A higher CoM produces a smaller $\omega_0$ and slower tipping dynamics (giving the controller a slightly longer reaction window, albeit with a larger gravitational moment arm). Conversely, a miniature biped (such as MicroDuck at roughly $0.115\text{ m}$ standing height) has $1/\omega_0 \approx 0.11\text{ s}$—nearly $1/2.6$ that of a full-size humanoid (such as Unitree G1 at roughly $0.78\text{ m}$ pelvis height, $1/\omega_0 \approx 0.28\text{ s}$)—making it far more sensitive to control latency and observation lag.

### 1.3 First-Order Decoupling via Instantaneous Capture Point (ICP / DCM) \{#13-瞬时捕获点icp--dcm一阶解耦}

Equation $\eqref{eq:lipm-dynamics}$ is an unstable second-order system containing both an exponentially diverging mode and an exponentially converging mode. Introducing the **Instantaneous Capture Point (ICP)**, also known as the **Divergent Component of Motion (DCM)**:

$$
\xi_x = x + \frac{\dot{x}}{\omega_0}
$$

Differentiating $\xi_x$ and substituting $\eqref{eq:lipm-dynamics}$ decouples the second-order dynamics into two first-order equations:

$$
\begin{equation}\label{eq:lipm-dcm}
\dot{x} = -\omega_0 (x - \xi_x), \qquad
\dot{\xi}_x = \omega_0 (\xi_x - p_x)
\end{equation}
$$

This decoupling reveals the core structural property of bipedal balance:

1. **The CoM naturally tracks the Capture Point**: $\dot{x} = -\omega_0(x - \xi_x)$ is an **inherently stable** first-order system—as long as $\xi_x$ is stabilized, the CoM $x$ converges exponentially toward $\xi_x$ with time constant $1/\omega_0$.
2. **All instability is concentrated in $\xi_x$**: If $p_x$ remains constant, the analytical solution to $\eqref{eq:lipm-dcm}$ is $\xi_x(t) = p_x + (\xi_x(0) - p_x)e^{\omega_0 t}$, so any initial offset $(\xi_x(0) - p_x) \ne 0$ grows exponentially as $e^{\omega_0 t}$.
3. **Exact meaning of "capture"**: When an external push instantaneously imparts forward velocity $\dot{x} > 0$, placing the pivot (the new foothold) exactly at $p_x = \xi_x(0) = x + \dot{x}/\omega_0$ sets $\dot{\xi}_x = 0$. From an energy perspective, the initial kinetic energy $\frac{1}{2}m\dot{x}^2$ converts completely into inverted-pendulum potential energy $\frac{1}{2}m\omega_0^2(p_x - x)^2$ just as the CoM comes to rest directly above the pivot.

### 1.4 Three-Tier Disturbance Recovery Hierarchy \{#14-三级抗扰恢复策略层级}

Equation $\eqref{eq:lipm-dcm}$ directly induces a three-tier escalation hierarchy as disturbance magnitude grows:

```mermaid
flowchart TD
    D["External disturbance injected<br/>Compute Capture Point xi = x + dx_dt / omega_0"] --> C1{"Is xi still inside<br/>current foot support polygon S?"}
    C1 -->|"Yes (small disturbance)"| S1["1. Ankle strategy<br/>Modulate ankle torque to shift CoP p_x<br/>toward or past xi"]
    C1 -->|"No (moderate / large disturbance)"| C2{"Via angular momentum rate L_dot_y<br/>can CMP reach xi?"}
    C2 -->|"Yes (moderate disturbance)"| S2["2. Hip / angular-momentum strategy<br/>Pitch torso or swing arms to generate L_dot_y<br/>pushing virtual pivot CMP outside the sole"]
    C2 -->|"No (large disturbance or joint limits)"| S3["3. Stepping / capture strategy<br/>Rapidly lift and step toward xi<br/>to rebuild support polygon (or roll to catch up)"]
    S1 --> E["Upright recovery: x converges exponentially to p_x"]
    S2 --> E
    S3 --> E
```

| Balance Strategy | Disturbance Magnitude | Physical Mechanism | Core Constraints & Limitations |
| :--- | :---: | :--- | :--- |
| **Ankle strategy** | Small | Modulates ankle torque to shift the foot CoP $p_x$, directly suppressing $\xi_x - p_x$ | Limited by foot length and ground static friction cone; typically absorbs only a few centimeters of offset |
| **Hip / angular-momentum strategy** | Moderate | Pitches the torso, bends the hips, or swings the arms to generate centroidal angular momentum rate $\dot{L}_y$, shifting the virtual moment pivot beyond the sole edge | Limited by joint range of motion and peak velocity/torque; angular acceleration cannot be sustained indefinitely |
| **Stepping strategy** | Large | Actively lifts a foot and steps to relocate the next support polygon near the Capture Point $\xi$ | Requires high swing-leg acceleration, foothold planning, and sufficient ground friction coefficient $\mu$ |

> **Pure-CPU Hands-On Verification**: To verify the exact ZOH evolution of $\eqref{eq:lipm-dynamics}$–$\eqref{eq:lipm-dcm}$, asymmetric sole critical bounds, observation-latency Hopf instability, and three-tier recovery switching without launching a GPU or MuJoCo, visit the [LIPM + Capture Point Push-Recovery Balance Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox) (zero-dependency Python stdlib + 12 deterministic unit tests).

---

## 2. Centroidal Angular Momentum Extension and the CMP Model \{#angular-momentum-cmp}

Real humanoids and wheeled-leg robots are not point masses. When a robot pitches its torso sharply forward, swings its arms to recover, or absorbs a fast impulse, the rate of change of centroidal angular momentum $\dot{\mathbf{L}} \ne \mathbf{0}$, and the point-mass assumption of $\eqref{eq:lipm-dynamics}$ breaks down.

### 2.1 Right-Hand-Rule Sign Convention and CMP Equation Derivation \{#21-右手法则符号约定与-cmp-方程推导}

Using the right-handed frame from Section 1.1 ($+x$ forward, $+y$ left, $+z$ up), the ground reaction force acts at the CoP $\mathbf{p} = [p_x, p_y, 0]^\top$, with moment arm $\mathbf{r} = \mathbf{p} - \mathbf{c} = [p_x - x,\; p_y - y,\; -z_c]^\top$ relative to the CoM $\mathbf{c} = [x, y, z_c]^\top$.

The centroidal angular momentum theorem gives $\dot{\mathbf{L}} = \mathbf{r} \times \mathbf{F}$. Taking the **pitch axis ($+y$, pointing left)** component: by the right-hand rule (curling fingers from $+z$ toward $+x$), $\dot{L}_y > 0$ **corresponds to forward pitch acceleration of the upper body (nodding forward)**. Expanding the cross product gives:

$$
\dot{L}_y = r_z F_x - r_x F_z = -z_c F_x + (x - p_x) F_z
$$

Substituting the translational equation $F_x = m\ddot{x}$ and constant-height condition $F_z = mg$ yields the **centroidal angular momentum extension and Centroidal Moment Point (CMP) equation**:

$$
\begin{equation}\label{eq:cmp-angular-momentum}
\ddot{x} = \omega_0^2 \bigl(x - p_{\text{cmp},x}\bigr), \qquad
p_{\text{cmp},x} = p_x + \frac{\dot{L}_y}{m g}
\end{equation}
$$

- **Sign verification**: Suppose the robot stands upright at $x = p_x = 0$ and actively pitches its torso forward rapidly ($\dot{L}_y > 0$). By $\eqref{eq:cmp-angular-momentum}$, $p_{\text{cmp},x} = +\dot{L}_y / (mg) > 0$ (the virtual pivot shifts ahead of the toes), inducing backward CoM acceleration $\ddot{x} = -\omega_0^2 p_{\text{cmp},x} < 0$. This matches physical experience: when about to fall forward, snapping the waist or arms forward generates a reaction force that pulls the CoM backward.
- **Coronal-plane counterpart**: Applying the same cross product $\dot{L}_x = r_y F_z - r_z F_y = (p_y - y)mg + z_c m\ddot{y}$ gives the coronal CMP $p_{\text{cmp},y} = p_y - \frac{\dot{L}_x}{mg}$ (note the opposite sign relative to the sagittal plane, because a positive rotation about $+x$ rolls the body toward $-y$, i.e., to the right).
- **Essential difference between CoP and CMP**: The CoP $p_x$ must stay strictly inside the physical foot support polygon $\mathcal{S}$. By contrast, the CMP $p_{\text{cmp},x}$ is the ground intersection of the line of action of the resultant ground reaction force passing through the CoM; whenever $\dot{L}_y \ne 0$, the CMP can **temporarily step outside the sole boundary**, significantly enlarging the Capture Point region recoverable without taking a step. Likewise, yaw angular momentum rate $\dot{L}_z$ converts into a ground torsional reaction torque—if rapid arm swings combine with insufficient stance-foot friction, the robot suffers yaw slip and heading drift (see [Whole-Body Humanoid Motion Tracking: Upper-Lower-Body Dynamic Coupling](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling)).

### 2.2 Finite Foot Size and Wheeled-Biped Nonholonomic Constraints \{#22-有限足底尺寸与两轮足非完整约束}

When applying $\eqref{eq:cmp-angular-momentum}$ to real hardware, two hard physical constraints are frequently overlooked by idealized models:

1. **Finite foot dimensions directly limit CoP margin**:
   Small bipeds have very short soles, so CoM randomization or assembly offsets can easily exceed the static support zone. For example, in MicroDuck, audit comments in `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` explicitly note that **the heel sits only `20 mm` behind the ankle axis**. When trunk CoM randomization was previously pushed to `±30 mm`, the randomized CoM fell completely outside the support polygon, making backward balance unlearnable and forcing the policy into a tense, hurried gait; the randomization range was therefore reduced back to `±15 mm`.
2. **Nonholonomic lateral constraint on wheeled bipeds (anisotropic disturbance rejection)**:
   As analyzed in [Flamingo Chapter 5](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (currently in Chinese), a wheeled biped rests on a single line connecting its two wheels, creating extreme horizontal anisotropy:
   - **Sagittal plane ($x$-axis)**: The wheels can actively roll along the push direction to "chase the CoM," effectively shifting $p_x$ dynamically to absorb large impulses; Flamingo stress tests therefore sweep $\Delta v_x \in [0.4, 1.4]\text{ m/s}$.
   - **Coronal plane ($y$-axis)**: Subject to the **nonholonomic no-lateral-slip wheel constraint**, wheels cannot roll sideways. A lateral impulse converts directly around the contact line into severe roll angular momentum. The robot can only compress the loaded leg, extend the opposite leg, swing `hip_joint` laterally, and steer sharply to convert lateral tilt into forward pitch—hence the stricter lateral sweep $\Delta v_y \in [0.3, 1.0]\text{ m/s}$.
3. **Static friction cone coupling**: Whether shifting $p_x$ via ankle torque or accelerating wheels rapidly, $F_t = \sqrt{F_x^2 + F_y^2} \le \mu F_n$ remains a hard boundary. When $\mu$ drops, overly aggressive torque spikes cause wheel spin or foot slip, destroying restoring forces and accelerating the fall.

---

## 3. RL Push-Recovery Recipes and Typical Failure Modes \{#rl-push-recovery}

Modern bipedal and wheeled-leg policies rarely solve LIPM / CMP explicitly online; instead, GPU-parallel RL training combines **velocity-impulse pushes, posture/angular-momentum regularization, domain randomization, and constraints/curricula** so that coordinated "ankle–hip–stepping" recovery emerges naturally.

### 3.1 MicroDuck RL: Correcting Reference Drift and Auditing Real Configs \{#31-microduck-rl修正引用偏差并核对真实源码配置}

:::note[Citation Correction]
Earlier drafts of this page attributed the `±0.3 m/s` push range to [MicroDuck: experiment notes & creative motions](/docs/practices/humanoid/microduck-rl/experiment-notes) (currently in Chinese). A source audit confirmed that `experiment-notes.md` only documents fixed-condition offscreen playback acceptance runs (such as `RollerStandUp`, `Velocity-Swizzle`, `BallKick-Flat`, and historical playback logs) and **does not record training push parameters**. All values below are verified directly against the environment configs under `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/`.
:::

| Config File | Task Scope | `push_robot` Velocity Impulse Range | Trigger Interval / Curriculum |
| :--- | :--- | :---: | :--- |
| `microduck_velocity_env_cfg.py` | Flat / rough walking | `(-0.3, 0.3) m/s` | Every `3.0–6.0 s` (reduced from `±0.5` in the 2026-07 audit, because pushes exceeding the `0.4 m/s` max walk speed produced an overly tense, jumpy gait) |
| `microduck_velocity_rollers_env_cfg.py` | Roller-skating velocity tracking | `(-0.2, 0.2) m/s` | Every `3.0–6.0 s` (gentler pushes than walking due to lower roller traction) |
| `microduck_ground_pick_env_cfg.py` | Quasi-static crouch picking | `(-0.15, 0.15) m/s` | `3.0–6.0 s` in training, `2.0–4.0 s` in `play` (comments note `±0.3 m/s` knocks it over even when standing) |
| `microduck_standup_env_cfg.py` | Seated / prone stand-up | Final `(-0.3, 0.3) m/s` | `push_curriculum`: `0 → ±0.08 (iter 500) → ±0.3 (iter 1000)` to protect early roll-over exploration |
| `microduck_ball_kick_env_cfg.py` | Single-leg kick & recovery | Final `(-0.3, 0.3) m/s` | `push_curriculum`: `0 → ±0.08 (iter 500) → ±0.3 (iter 1000)` to avoid disrupting single-leg swing prematurely |
| `microduck_sitstand_env_cfg.py` | Bidirectional sit ↔ stand | Final `(-0.3, 0.3) m/s` | Heavily delayed curriculum: `0 → ±0.05 (1000) → ±0.10 (1500) → ±0.20 (2000) → ±0.30 (2500)` so pushes during descent do not discourage sitting |
| `microduck_roller_standup_env_cfg.py` | Roller stand-up | Final `(-0.2, 0.2) m/s` | `push_curriculum`: `0 → ±0.08 (500) → ±0.2 (1000)` |
| `microduck_spin_env_cfg.py` / `microduck_roller_crouch_env_cfg.py` | In-place spin / roller crouch | `(-0.2, 0.2) m/s` | Constant mild disturbance |
| `microduck_roulade_env_cfg.py` | Forward roll base skill | Removed (`del push_robot`) | External pushes disabled during pure rolling |

Beyond push velocity ranges, `microduck_velocity_env_cfg.py` pairs several complementary anti-disturbance settings:
- **Posture and angular-momentum regularization**: `upright` (weight `2.0`, `std = √0.05`, fixing an earlier `1.0 / std²=0.1` setting where a `4°` forward lean was nearly free and roughly `2/3` of accelerated pushes tipped forward), `body_ang_vel` (`-0.05`), `angular_momentum` (`-0.02`), and `action_rate_l2` (curriculum tightening from `-0.1` to `-1.0`).
- **Observation latency and physical DR**: `trunk_base` CoM cap `±15 mm`, head CoM cap `±10 mm`, foot friction `(0.7, 1.3)`, IMU random axis mounting offset `±6°`, encoder offset `±0.015 rad`, IMU lag `0–1` control steps, `joint_vel` lag `1` control step, and joint mass/inertia scaling `[0.95, 1.05]` via `dr.pseudo_inertia`.

### 3.2 Flamingo Wheeled Biped: CaT Constraints and Anisotropic Stress Testing \{#32-flamingo-两轮足cat-约束与各向异性压测机制}

In [Flamingo Chapter 3: Constrained RL (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) (currently in Chinese), the wheeled-leg policy adopts ICRA 2024 **CaT (Constraints as Terminations, [arXiv:2403.18765](https://arxiv.org/abs/2403.18765))**: instead of manually tuning stacked negative penalty weights, constraint violations $c_i \ge 0$ are normalized by an exponential moving batch maximum ($\tau = 0.95$) and mapped to a stochastic virtual termination probability $\delta_t = \max_i p_i \in [0, 1]$, dynamically compressing the GAE effective discount factor to $(1 - \delta_t)\gamma$ without resetting the physics simulation (hard resets with $\delta_t = 1.0$ are reserved for events like `base_contact`). Typical soft constraints include torque saturation (`joint_effort`, `p_max = 0.05`), joint overspeed (`vel_limits`, `p_max = 0.10`), bilateral leg alignment (`joint_align_*`, `p_max = 0.25`), and zero-velocity standstill (`stand_still`, `p_max = 0.25`).

In the `sim2sim_onnx/manager/` module of [Flamingo Chapter 5: Robustness & Disturbance Evaluation](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (currently in Chinese), the four-dimensional stress-test source code highlights three key physical details:
- `PushManager.apply_push`: Injects instantaneous velocity impulses at $t_{\text{push}} \in [5.0, 15.0]\text{ s}$, testing **sagittal $\Delta v_x \in [0.4, 1.4]\text{ m/s}$** and **coronal $\Delta v_y \in [0.3, 1.0]\text{ m/s}$** separately;
- `InertiaManager.balance_inertia`: Sorts and clamps randomized principal moments of inertia so that the rigid-body **triangle inequality $I_1 + I_2 \ge I_3$** holds, preventing MuJoCo compile errors (`Error: inertia must satisfy A + B >= C`);
- `NoiseManager`: Injects joint position noise $U(-0.04, 0.04)\text{ rad}$, joint velocity noise $U(-1.5, 1.5)\text{ rad/s}$, gyroscope noise $U(-0.2, 0.2)\text{ rad/s}$, and initial joint offset $U(-0.2, 0.2)\text{ rad}$.

> [!WARNING] Distinguish Reference Trends from In-Repo Benchmarks
> The **PPO vs. CaT** comparison ranges (such as survival rate and $\text{TSR}$) in [Flamingo Chapter 5 §5.4](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#benchmark-analysis) (currently in Chinese) are **representative reference trends for readers verifying reproduced runs**, not local GPU / MuJoCo measurements executed in this repository. Never cite them as locally reproduced experimental results.

### 3.3 Unitree G1: Verified Push Boundaries and the RSI False-Recovery Pitfall \{#33-unitree-g1已验证推撞边界与-rsi-假恢复陷阱}

Recorded simulation and evaluation boundaries for Unitree G1 in this repository span two clear regimes:

- **Browser WASM / MuJoCo lateral push test (12-DoF G1 / 10-DoF H1 / 12-DoF H1-2)**: Per [Sim2Sim and Browser LSTM Deployment](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese) and `simulation/models.json`, all three Unitree humanoid policies apply `pushSpeed = 0.55 m/s` instantaneous lateral velocity impulses; G1 maintains continuous upright recovery with minimum pelvis height `minZ > 0.65 m` and minimum uprightness `minUp > 0.90`.
- **29-DoF AMP force-impulse boundary (`Unitree-G1-AMP-Flat`)**: As documented in [AMP Motion Imitation, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (currently in Chinese), the policy dips to `0.65 m` under a **300 N lateral push** and **recovers continuously back to `0.77 m` without reset**; however, after a **560 N knock-down** (`root_z = 0.07 m`), it only lifts to roughly `0.20 m` within 12 s and cannot stand up autonomously.

:::danger[Evaluation Rule: Prevent "RSI Delayed-Reset False Recovery"!]
In motion-imitation configs using Reference State Initialization (RSI), leaving `delay_reset_env_ratio = 1.0` and `max_delay_steps = 250` (about `5 s`) enabled during evaluation causes a fallen robot to be **force-reset and teleported** 5 s later to a random standing frame in the mocap clip—easily masquerading in replay videos as "standing back up after being knocked down." **Always disable delayed resets during stand-up and limit-push evaluations (e.g., set `max_delay_steps = 1e7`) and verify both a continuous `root_z(t)` curve and zero `done/reset` triggers.**
:::

### 3.4 Quick Reference for Common Failure Modes \{#34-典型失效模式速查}

| Failure Symptom | Typical Root Cause | Engineering Fix |
| :--- | :--- | :--- |
| **Perpetually tense, choppy gait ("skittish" stepping)** | Training push amplitude far exceeds max walking speed, or CoM randomization leaves the foot support polygon | Scale pushes down to match cruise speed (e.g., MicroDuck `±0.5 → ±0.3 m/s`) and clamp CoM offset inside support bounds (`±15 mm`) |
| **Transition skill collapses into "standing still"** | High-magnitude pushes enabled before sit/stand/kick skills stabilize | Add `push_curriculum` to ramp disturbances in stages after core skills emerge (see `microduck_sitstand_env_cfg.py`) |
| **Motor overcurrent trips or high-frequency jitter on recovery** | Torque stays pinned at saturation, or action-rate penalties and sensor noise are missing | Track $\text{TSR}\%$, add CaT soft constraints or anneal `action_rate_l2`, and inject encoder/gyro noise |
| **Leg split or slip-and-fall on slick floors** | Friction randomization too narrow (policy relies on infinite grip) or overly aggressive wheel acceleration | Randomize friction wider, run low-$\mu$ stepped sweeps, and limit instantaneous torque spikes |
| **MuJoCo compile error on randomized inertia** | Independent noise on principal moments violates rigid-body triangle inequality | Sort and clamp moments via `InertiaManager.balance_inertia` so $I_1 + I_2 \ge I_3$ |
| **Single-step jump ("fake stand-up") in eval plots** | Leftover delayed reset triggers RSI teleportation | Disable delayed resets and log `root_z(t)` alongside `done/reset` flags |

---

## 4. Quantitative Disturbance Stress-Test Protocol \{#benchmarking}

Evaluating a balance policy requires more than cherry-picking a smooth clip. Run $N = 50$ episodes × $T = 20\text{ s}$ (1,000 policy steps at `50 Hz`) under fixed random seeds, **separately sweeping the sagittal ($\pm x$) and coronal ($\pm y$) planes**, and report all six metrics below (script template in [Flamingo Chapter 5 §5.3](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#batch-script) (currently in Chinese)):

| Stress-Test Dimension | Test Protocol (Fixed Seeds) | Quantitative Metrics & Pass Criteria |
| :--- | :--- | :--- |
| **Survival rate & failure boundary** | Separately step impulse magnitude along sagittal ($\pm x$) and coronal ($\pm y$) axes (e.g., MicroDuck `0.05 → 0.4 m/s`, Flamingo `Δv_x: 0.4 → 1.4`, `Δv_y: 0.3 → 1.0 m/s`) | **Survival Rate (`SR%`)**: fraction completing `20 s` without illegal link contact; critical survival impulse per direction |
| **Recovery time ($t_{\text{rec}}$)** | Measure elapsed time from impulse injection to steady-state recovery | Seconds required to return within $\lvert \text{roll} \rvert, \lvert \text{pitch} \rvert < 5^\circ$ and velocity error `< 0.15 m/s` (aligned with Flamingo Ch. 5) |
| **Peak tilt & minimum height** | Sample `roll`, `pitch`, and root height `z` over the `2 s` post-push window | Maximum angular excursion, minimum base height `min z`, and self-collision check |
| **Torque Saturation Ratio (`TSR%`)** | Count control steps during recovery where computed torque approaches actuator limits | Fraction of joint steps satisfying $\lvert \tau_{\text{computed}} \rvert \ge 0.98\,\tau_{\max}$ (hardware thermal/overcurrent margin) |
| **Zero-velocity post-push drift** | Command `[0, 0, 0]` stationary stance and inject a single impulse | Whether the robot settles back to standstill, steady-state horizontal drift, and residual speed |
| **Friction & inertia degradation sweep** | Step ground friction down (e.g., $\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$) with off-center payload / sensor noise | Critical slip coefficient $\mu_{\text{crit}}$ and directional sensitivity |

> **Verification boundary**: This table defines a reproducible engineering stress-test protocol; no full 50-episode GPU sweep for Flamingo or MicroDuck was re-executed in the current GPU-free environment. The cross-engine check immediately runnable in this repo is `npm run check:simulation`.

---

## 5. Hands-On Labs and Cross-Embodiment Extensions \{#hands-on}

- **Pure-CPU zero-dependency LIPM + Capture Point simulation sandbox**: Visit the [LIPM + Capture Point Push-Recovery Balance Sandbox](/docs/practices/humanoid/balance-control/lipm-sandbox) to run the deterministic unit tests and CLI under `codes/practices/humanoid/lipm-capture-point-sandbox/` directly, comparing `g1_scale` vs. `microduck_scale` across ankle, bounded-CMP hip, multi-step capture critical bounds, and `80 ms` observation-latency sensitivity.
- **Zero-setup browser real-time push lab**: Open the [online simulation lab](/simulation), pick any biped/humanoid model on the left, and click **Push** (or focus the canvas and press **`P`**) to apply cycling 4-way horizontal velocity impulses (verified against `simulation/models.json` and `src/components/SimulationLab/index.tsx`):
  - **Unitree G1** (12-DoF LSTM, `pushSpeed = 0.55 m/s`)
  - **Unitree H1** (10-DoF LSTM, `pushSpeed = 0.55 m/s`)
  - **Unitree H1-2** (12-DoF LSTM, dual-axis ankle, `pushSpeed = 0.55 m/s`)
  - **MicroDuck** (14-DoF PPO, XL330 BAM M6 actuator + `20 ms` delay, `pushSpeed = 0.25 m/s`)
  - You can also switch to quadrupeds **Unitree Go2** (`0.75 m/s`), **Pupper v3** (`0.35 m/s`), or **Petoi Quaddle** (`0.18 m/s`) to contrast narrow-support bipeds with wide-support quadrupeds.
- **Unitree G1 track**: [Unitree G1 locomotion overview](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) · [1. Rewards & training dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese) · [2. Sim2Sim & browser LSTM](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese) · [3. AMP, Get-Up & GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese)
- **Flamingo wheeled-biped 6-chapter course**: [0. Course overview](/docs/practices/humanoid/flamingo-isaaclab/intro) (currently in Chinese) · [3. Constrained RL (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) (currently in Chinese) · [5. Robustness & disturbance evaluation](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (currently in Chinese)
- **MicroDuck biped series**: [MicroDuck RL foundations](/docs/practices/humanoid/microduck-rl/) (currently in Chinese) · [12-step wall-jump curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese) · [Experiment notes & creative motions](/docs/practices/humanoid/microduck-rl/experiment-notes) (currently in Chinese)
- **Adjacent topics & theory foundations**: [Whole-body humanoid motion tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Next-Generation Humanoid Whole-Body Control and Physics-Alignment Frontier (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [Controllers: PID → LQR → MPC](/docs/foundations/controllers/intro) · [PPO reinforcement learning control](/docs/foundations/rl-for-robotics/ppo)
