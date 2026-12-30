---
title: "Sim2Real Engineering Deployment Guide"
sidebar_position: 4
displayed_sidebar: practicesQuadrupedSidebar
description: "Complete engineering workflow for safely deploying quadruped RL policies onto real hardware: five Sim2Real gap mitigations, joint order/polarity/zero checks, observation contracts & end-to-end loop latency breakdown, PD gain ramping, safety tether & L0–L3 tiered E-Stop procedure, five-stage hardware bring-up checklist, and troubleshooting."
---

# Sim2Real Engineering Deployment Guide

Even after passing Sim2Sim verification, a clear **Sim2Real Gap** remains between simulation and physical reality: motor thermal derating, communication jitter, sensor noise, structural compliance, and uncertain ground friction. This guide consolidates a repeatable engineering workflow and safety protocol for deploying quadruped policies onto physical hardware—ready to print or convert into an electronic lab checklist.

:::note[Validation Scope & Boundaries]
This page organizes hardware deployment procedures, printable verification table templates, and references to existing simulation and protocol components in this repository. **All physical hardware measurement fields are intentionally left blank (`____`) to be filled in on your lab hardware, with zero fabricated hardware test data.** Website builds and doc checks validate links, equation references, multilingual structure, and static page rendering only; they **cannot replace** physical quadruped calibration, thermal load testing, supply voltage-sag checks, or hardware E-Stop / Safe Torque Off (STO) validation.
:::

## 1. Five Sources of the Sim2Real Gap and Mitigations \{#gap-sources}

| Gap Source | Typical Hardware Symptom | Training-Time Mitigation | Deployment-Time Mitigation | Repo Reference |
| :--- | :--- | :--- | :--- | :--- |
| **Actuator dynamics** | Motor current saturation, torque drop after heating, gear backlash & Coulomb friction | Torque clipping, PD gain randomization, friction/rotor-inertia randomization, torque-speed droop | Calibrate real `kp / kd`, strictly cap command slew rate & continuous RMS thermal duty cycle against hardware peak limits | [SysID Actuator Sandbox](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/) |
| **Communication & inference latency** | Significant end-to-end loop latency from sampling to torque actuation, causing leg oscillation or phase lag | Inject 1–3 step observation or action delay randomization (e.g., 20–60 ms at 50 Hz) | Pin real-time inference thread priority; profile and monitor end-to-end P50/P95/P99 latency | [§4](#obs-frame-latency) · [SysID Delay Sweep](/docs/practices/quadruped/sim2real-guide/sysid-sandbox#failure-diagnosis) · [Quaddle Ch. 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) |
| **Mass & CoM offset** | Fore-aft or lateral Center-of-Mass shift after mounting batteries, LiDAR, or compute boards | Randomize body/payload mass, inertia tensors, and CoM offsets | Weigh the assembled robot and update URDF/MJCF inertial parameters | [CS123 Ch. 4](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese) |
| **IMU & encoder errors** | IMU mounting tilt bias, gyro bias drift, joint zero offset & polarity sign errors | Inject observation noise, small random IMU mounting rotations, and encoder offsets | Run static power-on zero-bias calibration, map joints by name, and verify single-joint polarity & mechanical limits | [§3](#joint-zero-direction) · [Sensor Calibration](/docs/foundations/perception/sensor-calibration-sim2real) |
| **Ground contact & friction** | Slipping on tile floors, high drag on carpet, local impacts over gravel or thresholds | Randomize ground friction (e.g., `0.3–1.3`), restitution, and random external pushes | Maintain anti-slip foot pads and lower maximum velocity commands on low-friction floors | [Quaddle Appendix C](/docs/practices/quadruped/quaddle-mujoco/physical-limits) |

## 2. Real-Time Hardware Deployment Software Architecture \{#deployment-architecture}

Never place RL policy inference and motor bus communication inside an unguarded blocking loop on real hardware. Decouple the deployment stack into **three layers**:

```mermaid
flowchart LR
    A["Low-Level Hardware Interface / DDS / CAN / Serial<br/>500-1000 Hz sampling & torque dispatch"] --> B["State Assembly & Safety Monitor<br/>Zero offset / Clamping / Tilt protection / E-Stop"]
    B --> C["Policy Inference Thread (ONNX / TensorRT)<br/>50 Hz timer-triggered, inference under 2 ms"]
    C --> B
    B --> A
```

- **Finite State Machine (FSM)**: Include at least four states: `Passive (damping protection)` → `FixStand (slow PD stand-up)` → `Velocity (RL policy control)` → `E-Stop (emergency soft damping)`. Two concrete reference stacks exist in this repository:
  - **Unitree Go2 Official Stack FSM**: `Passive → FixStand → Velocity`, switched via gamepad combos—`LT + ↑` enters `FixStand`, `RT + A` enters `Velocity`, and `LT + B` drops back to `Passive` (see [Go2 ONNX Export & Official Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim#closed-loop-run) (currently in Chinese)).
  - **Petoi Quaddle Serial Bridge (`OpenCatBridge`)**: Located at `codes/practices/quadruped/quaddle-mujoco/opencat_bridge.py`, interfacing with firmware skill tokens over ASCII serial (`115200 baud` default). Its replay and CLI entrypoints enable `min_interval_s=0.2`, `dedupe=True`, and `watchdog_timeout_s=1.5` by default; all `stop / safe_stop / stand` commands are unconditionally exempt from throttling and deduplication; a watchdog timeout (`check_watchdog()`) automatically dispatches `kbalance` (without latching E-Stop, so subsequent motion commands can still pass through), whereas only calling `estop()` dispatches `kbalance` and latches the E-Stop state (requiring an explicit `reset_estop()` call to clear) (note: `OpenCatBridge.__init__` defaults to `min_interval_s=0.0` and `dedupe=False`, so hardware runners must pass these guard arguments explicitly; see [Quaddle Ch. 11](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards)).
- **Inference Runtime Selection**: Prefer static-graph **ONNX Runtime** (with dynamic memory allocation disabled and single-threaded pinning to avoid cross-core jitter) or **TensorRT** on the onboard CPU/NPU. Target `< 2 ms` inference time with bounded P99 jitter within a 50 Hz control cycle (20 ms). Before exporting, verify that the numerical contract between the training framework and ONNX Runtime achieves a max element-wise absolute error `< 1e-5` (see [Sim2Sim numerical contract validation](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)).

## 3. Joint Order, Polarity Direction, Mechanical Zero & Soft Limit Checks \{#joint-zero-direction}

Before closing the loop for the first time on hardware, the #1 root cause of broken gears or injury is not poor policy generalization—it is **swapped joint indices, inverted positive rotation signs, or unsubtracted zero offsets**.

**(1) Name-Based Mapping Rule (Never Hardcode Array Indices)**

Training environments, MJCF/URDF descriptions, and vendor SDK `<actuator>` or bus IDs frequently order joints differently. Startup scripts must use the **joint name string** as the canonical key, explicitly construct a bidirectional `policy_idx ↔ sdk_joint_name ↔ actuator_id` lookup, and assert full-set coverage at boot:

```python
def build_joint_map(
    policy_names: list[str],
    sdk_name_to_id: dict[str, int],
) -> list[int]:
    """Resolve low-level actuator IDs by joint name; fail fast on duplicates or missing keys."""
    if len(policy_names) != len(set(policy_names)):
        raise ValueError("policy_names contains duplicate joint names.")
    missing = [name for name in policy_names if name not in sdk_name_to_id]
    if missing:
        raise KeyError(f"Missing joints in SDK map: {missing}")
    ids = [sdk_name_to_id[name] for name in policy_names]
    if len(ids) != len(set(ids)):
        raise ValueError("Multiple policy joints map to the same actuator ID.")
    return ids
```

**(2) Right-Hand Rule Polarity Verification**

- **Convention check**: In the `base_link` frame, point your right thumb along the joint's **positive rotation axis**; the curl of your remaining four fingers defines the physical direction of increasing `+q`. Note that a local MuJoCo `axis="0 0 1"` must be composed with parent/child `body` `quat` rotations before checking alignment with body `±Y` / `±X` axes (see [CS123 Ch. 4 quat & axis guide](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese)).
- **Suspended jog test**: With the robot hoisted off the ground and under a low torque clamp, send small `±0.05 rad` to `±0.10 rad` step or slow sine targets to one joint at a time. Visually verify that the physical swing direction matches the simulation viewer, and confirm that the returned encoder delta shares the same sign as the command.

**(3) Kinematic Chain Order Pitfalls Across Platforms**

| Platform & Model File | Per-Leg Chain (Body Outward) | Leg Order & Naming Example | Common Pitfall |
| :--- | :--- | :--- | :--- |
| **Pupper v3 (Hardware & `pupper_v3.xml`)** | `HFE (±Y) → HAA (-X) → KFE (±Y)` | `front_r / front_l / back_r / back_l` (`_1 / _2 / _3`) | The simplified morphology-sweep `skeleton.xml` in CS123 §4.7.2 uses `HAA → HFE → KFE` and `FL / FR / RL / RR` ordering—never mix it with hardware `pupper_v3.xml` |
| **Unitree Go2 (`scene_go2.xml`)** | `HAA → HFE → KFE` | `FR / FL / RR / RL` (`*_hip / *_thigh / *_calf_joint`) | Several RL frameworks default to `FL / FR / RL / RR`; always map by name into `deploy.yaml` and the SDK |

**(4) Software Soft-Limit Margins**

Never write mechanical hard-stop angles directly as controller position limits. Shrink inward from the measured hard limits `[q_hw_min, q_hw_max]` by a safety margin $\Delta q_{\mathrm{margin}}$ (sized for gear backlash and overshoot, typically `0.05–0.10 rad` as a starting point), and clamp both target positions and slew rates:

$$
q_{\mathrm{soft,min}} = q_{\mathrm{hw,min}} + \Delta q_{\mathrm{margin}}, \qquad
q_{\mathrm{soft,max}} = q_{\mathrm{hw,max}} - \Delta q_{\mathrm{margin}}
$$

**(5) Printable 12-Joint Mechanical Zero, Soft-Limit & Encoder Offset Checklist (Pupper v3 Template)**

The "Sim Ref Limits" and "Default Pose (`DEFAULT_POSE`)" columns below are taken directly from `codes/practices/quadruped/cs123/assets/mjcfs/pupper_v3.xml` and `6.rl_pupper/pupper_env.py` in this repository. Fill the four rightmost columns from actual hardware measurements; when migrating to Go2 or another platform, swap in the corresponding `deploy.yaml` joint list.

| Index | Joint Name (Pupper v3) | Chain Role | Sim Ref Limits (rad) | Default Pose (rad) | Measured Zero Offset (rad) | Polarity Match (Pass/Fail) | Measured Soft Limits `[min, max]` (rad) | Verifier / Date |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` | `leg_front_r_1` | HFE (Hip Pitch) | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `1` | `leg_front_r_2` | HAA (Hip Abd/Add) | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `2` | `leg_front_r_3` | KFE (Knee Pitch) | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `3` | `leg_front_l_1` | HFE (Hip Pitch) | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `4` | `leg_front_l_2` | HAA (Hip Abd/Add) | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `5` | `leg_front_l_3` | KFE (Knee Pitch) | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |
| `6` | `leg_back_r_1` | HFE (Hip Pitch) | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `7` | `leg_back_r_2` | HAA (Hip Abd/Add) | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `8` | `leg_back_r_3` | KFE (Knee Pitch) | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `9` | `leg_back_l_1` | HFE (Hip Pitch) | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `10` | `leg_back_l_2` | HAA (Hip Abd/Add) | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `11` | `leg_back_l_3` | KFE (Knee Pitch) | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |

## 4. Observation Contract, IMU Bias & End-to-End Latency Breakdown \{#obs-frame-latency}

**(1) Observation Vector & Coordinate-Frame Contract**

Before powering actuators on hardware, confirm item by item that deployment observation construction is strictly isomorphic to training (see [Sim2Sim troubleshooting checklist](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)):

- **Quaternion component order**: MuJoCo (`framequat` / `qpos[3:7]`) uses **`[w, x, y, z]`**, whereas ROS messages and some orientation libraries use **`[x, y, z, w]`**. Swapping them scrambles projected gravity and body-frame velocity immediately; verify unit quaternion norm and single-axis rotation signs as soon as the IMU driver connects.
- **Body-frame angular velocity**: Confirm the gyro reading ingested by the deployment stack is in the **body-local frame** (matching MuJoCo `gyro` / freejoint `qvel[3:6]`), not the world frame. Collect a stationary window mean on a level floor to subtract static bias and monitor runtime thermal drift.
- **Static projected gravity**: When the robot stands level and still, the body-frame unit gravity projection vector must stay close to **`[0, 0, -1]`** (check for a missing `quat_inv` or un-transposed rotation matrix). Gently tilt the nose, tail, left side, and right side up in turn and confirm that the signs of $g_x$ and $g_y$ match simulation.
- **Normalization statistics (`EmpiricalNormalization` / `VecNormalize`)**: Verify whether running mean and variance are **baked into the ONNX graph** (`Sub` / `Div` nodes) to prevent omitted or double normalization; replay real hardware logs to check observation means, extrema, and absence of `NaN` / `Inf`.

**(2) End-to-End Loop Latency Breakdown & Instrumentation**

From physical sensor sampling to effective actuator torque generation, total end-to-end loop latency $T_{\mathrm{loop}}$ decomposes across the pipeline as shown in Eq. $\eqref{eq:loop-latency}$:

$$
\begin{equation}\label{eq:loop-latency}
T_{\mathrm{loop}} = T_{\mathrm{sample}} + T_{\mathrm{bus,up}} + T_{\mathrm{infer}} + T_{\mathrm{bus,down}} + T_{\mathrm{act}}
\end{equation}
$$

where every term is defined as follows (in `ms`):

- $T_{\mathrm{loop}}$: **end-to-end loop latency** from physical state sampling in a closed-loop tick to the actuator producing torque in the commanded direction;
- $T_{\mathrm{sample}}$: **sampling, filtering, and driver buffer dwell latency** of the IMU and joint encoders (including USB-Serial aggregation timer delays; see [CAN & MCU Communication Troubleshooting](/docs/foundations/communication/can-mcu#troubleshooting) (currently in Chinese));
- $T_{\mathrm{bus,up}}$: **uplink transport latency** for sensor state frames traveling from the MCU/driver over CAN / DDS / serial into the control process queue;
- $T_{\mathrm{infer}}$: **compute latency** inside the control process for observation packing, normalization, ONNX/TensorRT inference, and safety clamping;
- $T_{\mathrm{bus,down}}$: **downlink transport and parse latency** for command frames traveling from the host controller to the motor driver queue;
- $T_{\mathrm{act}}$: **actuator response latency** from frame receipt at the driver board through current-loop rise and gear backlash take-up until net output torque appears.

**Instrumentation method**: Within the same host process, always use a monotonic clock (such as Python `time.monotonic_ns()` or C++ `CLOCK_MONOTONIC`) for `T_infer` and TX/RX timestamps—never wall-clock time that can jump under NTP sync. Cross-host/MCU boundaries rely on `header.stamp` or hardware-synchronized timestamps (see [ODO, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation)). Aggregate P50, P95, P99, and Max over at least `1000` steady control cycles.

**(3) End-to-End Latency Measurement Sheet (Fill On Hardware)**

| Latency Term | Instrumentation Boundaries | Measured P50 (ms) | Measured P95 (ms) | Measured P99 (ms) | Measured Max (ms) | Engineering Notes & Reference |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| $T_{\mathrm{sample}}$ | Sensor interrupt / HW stamp → Driver publish stamp | `____` | `____` | `____` | `____` | Check FTDI `latency_timer` and driver aggregation buffers |
| $T_{\mathrm{bus,up}}$ | Driver TX stamp → Control thread RX stamp | `____` | `____` | `____` | `____` | Watch bus load and packet-drop retransmission spikes |
| $T_{\mathrm{infer}}$ | Observation pack start → Safety clamp complete | `____` | `____` | `____` | `____` | Target `< 2 ms` consistently inside a 50 Hz (20 ms) cycle |
| $T_{\mathrm{bus,down}}$ | Control TX stamp → MCU/driver ACK stamp | `____` | `____` | `____` | `____` | Distinguish protocol RTT vs one-way latency to avoid 2× miscounting |
| $T_{\mathrm{act}}$ | Driver RX command → First current/position response | `____` | `____` | `____` | `____` | Measure via suspended step test; includes gear backlash take-up |
| **$T_{\mathrm{loop}}$ (Total)** | See Eq. $\eqref{eq:loop-latency}$ | `____` | `____` | `____` | `____` | Align against training delay randomization upper bound (e.g., 1–3 steps) |

**(4) Connecting to Repository Latency Ablations & System Identification**

- **Pure-simulation FIFO latency ablation ([`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation))**: In MuJoCo 3.7.0 pure simulation (50 Hz discrete ring buffer, **not yet validated in physical closed-loop hardware tests**), injecting `0 / 20 / 40 ms` (`0 / 1 / 2` step) delays alone lets the ideal high-speed `ideal_cmaes` gait survive `20 ms` (`+5.57 m`) but causes it to **collapse at `3.90 s` under `40 ms`** (`+2.39 m`), whereas the disturbance-aware `robust_cmaes` gait remains stable at `40 ms` (`+4.43 m`). Quantitatively, if measured $T_{\mathrm{loop}}$ approaches or exceeds the training assumption, expand training delay randomization or reduce gains/cadence first.
- **Desktop servo-level latency ID ([Quaddle Ch. 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id))**: For platforms combining firmware gaits with external vision loops, measure three macroscopic delays and feed them back into the bridge and Harness gates—command-to-motion lag $T_{\mathrm{start}}$, command-to-standstill lag $T_{\mathrm{stop}}$, and end-to-end camera frame age $T_{\mathrm{cam}}$, calibrating `min_interval_s`, settle wait windows, and `MAX_FRAME_AGE` respectively.

## 5. Target Pose and PD Gain Ramp Strategy \{#pd-ramp-strategy}

Right after power-on or transitioning from `Passive` into `FixStand`, the measured joint pose $q_0$ often differs substantially from the nominal standing pose $q_{\mathrm{stand}}$. Commanding full stiffness $k_{p,\mathrm{nom}}$ and $q_{\mathrm{stand}}$ in a single step creates an instantaneous torque spike that can trip BEC overcurrent/brownout protection, strip gears, or whip the legs violently.

**(1) Piecewise-Linear Ramp Equations**

During the stand-up transition window $t \in [t_0,\, t_0 + T_{\mathrm{ramp}}]$, smoothly interpolate both the reference pose and the PD gains using the normalized progress $\alpha(t)$ in Eq. $\eqref{eq:pd-ramp}$:

$$
\begin{equation}\label{eq:pd-ramp}
\begin{aligned}
\alpha(t) &= \mathrm{clip}\!\left(\frac{t - t_0}{T_{\mathrm{ramp}}},\, 0,\, 1\right), \\
q_{\mathrm{ref}}(t) &= \bigl(1 - \alpha(t)\bigr)\,q_0 + \alpha(t)\,q_{\mathrm{stand}}, \\
k_p(t) &= k_{p,\min} + \alpha(t)\,\bigl(k_{p,\mathrm{nom}} - k_{p,\min}\bigr), \\
k_d(t) &= k_{d,\min} + \alpha(t)\,\bigl(k_{d,\mathrm{nom}} - k_{d,\min}\bigr)
\end{aligned}
\end{equation}
$$

Then dispatch the clamped torque command $\tau(t) = \mathrm{clip}\!\big(k_p(t)\,(q_{\mathrm{ref}}(t) - q) - k_d(t)\,\dot{q},\, -\tau_{\max},\, \tau_{\max}\big)$. All symbols are defined below:

- $t$, $t_0$, $T_{\mathrm{ramp}}$: current monotonic timestamp, ramp start timestamp, and total ramp duration (`s`); engineering implementations must enforce $T_{\mathrm{ramp}} > 0$;
- $\alpha(t) \in [0, 1]$: normalized ramp progress factor (clamped to `0` or `1` outside the window);
- $q_0$, $q_{\mathrm{stand}}$, $q_{\mathrm{ref}}(t)$: measured initial joint angles latched at entry, target standing joint angles, and smooth reference joint angles at time $t$ (`rad`);
- $k_p(t)$, $k_{p,\min}$, $k_{p,\mathrm{nom}}$: proportional stiffness at time $t$, safe initial micro-stiffness, and nominal standing stiffness (`N·m/rad`);
- $k_d(t)$, $k_{d,\min}$, $k_{d,\mathrm{nom}}$: damping gain at time $t$, safe initial damping (require $k_{d,\min} > 0$ to prevent undamped collapse at startup), and nominal standing damping (`N·m·s/rad`);
- $q$, $\dot{q}$, $\tau_{\max}$: measured joint angles (`rad`), joint angular velocities (`rad/s`), and software torque clamp (`N·m`).

**(2) 2–3 s Engineering Template & CS123 Ch. 6 Boundary Note**

- **Starter template (not a verified hardware baseline)**: During suspended and tethered stand-up, set $T_{\mathrm{ramp}}$ to **`2.0–3.0 s`**, start with $k_{p,\min} = 0$ (or a tiny stiffness) and light damping $k_{d,\min} > 0$, and allow `FixStand → Velocity` only after $q_{\mathrm{ref}}(t)$ finishes interpolating and tracking error settles. Never skip residual blending or action filtering on the first frame of `Velocity`.
- **CS123 Ch. 6 simulation parameter boundaries**: In [CS123 Ch. 6](/docs/practices/quadruped/cs123/rl-gait) (currently in Chinese) (`6.rl_pupper/pupper_env.py`), the control loop runs at `50 Hz` (`DT_CONTROL = 0.02 s`, `DT_PHYSICS = 0.004 s`) with `KP = 5.0`, `KD = 0.25`, and `ACTION_SCALE = 0.5` (note: `pupper_v3.xml` `<general>` defaults are `kp = 5.0, kd = 0.1`, `forcerange = [-3, 3] N·m`). That environment contains **no mass/friction/PD domain randomization, observation noise, or action latency**—it is strictly for flat-ground velocity tracking in simulation and **must not** be copied onto full-power hardware without ramping and bench calibration (see [CS123 Ch. 1: PD damping & integral windup](/docs/practices/quadruped/cs123/pid-control) (currently in Chinese)).

**(3) Pure-Python Concept Reference (Zero External Dependencies, Input & Division-by-Zero Guards)**

```python
from __future__ import annotations

import math
from typing import Sequence


def compute_pd_ramp_step(
    t: float | None,
    t0: float | None,
    t_ramp: float,
    q_init: Sequence[float],
    q_stand: Sequence[float],
    q_meas: Sequence[float],
    dq_meas: Sequence[float],
    kp_min: float,
    kp_nom: float,
    kd_min: float,
    kd_nom: float,
    tau_limit: float,
) -> tuple[list[float], list[float], float, float, float]:
    """Compute one PD gain-ramp step (reference pose, clamped torques, active gains) per Eq. (eq:pd-ramp)."""
    if t is None or t0 is None:
        raise ValueError("Timestamps t and t0 must not be None.")
    scalars = (t, t0, t_ramp, kp_min, kp_nom, kd_min, kd_nom, tau_limit)
    if not all(
        isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        for v in scalars
    ):
        raise ValueError("All scalar parameters must be finite real numbers.")
    if t_ramp <= 0.0:
        raise ValueError("t_ramp must be strictly positive.")
    if kp_min < 0.0 or kp_nom < kp_min or kd_min <= 0.0 or kd_nom < kd_min or tau_limit <= 0.0:
        raise ValueError("Require 0 <= kp_min <= kp_nom, 0 < kd_min <= kd_nom, and tau_limit > 0.")

    n = len(q_init)
    if n == 0 or not (len(q_stand) == len(q_meas) == len(dq_meas) == n):
        raise ValueError("Joint vectors must be non-empty and share identical length.")
    for name, vec in (("q_init", q_init), ("q_stand", q_stand), ("q_meas", q_meas), ("dq_meas", dq_meas)):
        if not all(
            isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
            for x in vec
        ):
            raise ValueError(f"{name} contains non-finite or non-numeric entries.")

    alpha = min(1.0, max(0.0, (float(t) - float(t0)) / float(t_ramp)))
    kp = float(kp_min) + alpha * (float(kp_nom) - float(kp_min))
    kd = float(kd_min) + alpha * (float(kd_nom) - float(kd_min))

    q_ref: list[float] = []
    tau_cmd: list[float] = []
    for q0_i, qs_i, q_i, dq_i in zip(q_init, q_stand, q_meas, dq_meas):
        qr_i = (1.0 - alpha) * float(q0_i) + alpha * float(qs_i)
        tau_i = kp * (qr_i - float(q_i)) - kd * float(dq_i)
        tau_i = min(float(tau_limit), max(-float(tau_limit), tau_i))
        q_ref.append(qr_i)
        tau_cmd.append(tau_i)

    return q_ref, tau_cmd, kp, kd, alpha
```

**(4) Ramp & Runtime Abort Criteria**

If any condition below occurs, abort the ramp immediately and drop to L2/L3 E-Stop (never force `kp` higher):

- **Overcurrent & bus voltage sag**: Total bus current approaches the BEC continuous limit or battery bus voltage sags toward the MCU brownout reset threshold (pure-simulation reference for `robust_cmaes` in [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo): across 100 perturbed worlds, an undersized `5A` BEC triggered `100/100` overcurrent cutouts and falls as total current exceeded `5.0 A`, while median minimum bus voltage stayed at `6.74 V` rather than dropping below its `4.8 V` brownout threshold; by contrast, an aged `6.6 V / 0.22 Ω` pack sagged to a median minimum of `4.72 V`, dangerously close to the `4.5 V` brownout reset cutoff).
- **RMS thermal duty cycle warnings & failure gates**: Following the pure-simulation thermal indicator `RMS(τ_i / τ_stall)` in `servo-gait-cmaes/servo_model.py`—**`> 36%` triggers a continuous thermal warning** and **`> 50%` triggers an overheating failure abort**. On real hardware, also monitor actual housing/driver temperatures and rated continuous current from your motor/servo datasheet (note that overrated hobby servos with lower true stall torque exhibit a disproportionately higher real RMS load).
- **Tracking divergence or attitude limit breach**: Any joint pins against a soft limit, tracking error diverges (suspected mechanical binding or linkage snagging the tether), sustained high-frequency buzzing appears, or body tilt exceeds the safety cone (CS123 Ch. 6 simulation termination uses `up_in_body_z < cos(0.52)`, roughly `30°`; real hardware thresholds should be set conservatively based on robot height and CoM).

## 6. Safety Tether Specs, Two-Person Protocol & L0–L3 Tiered E-Stop \{#safety-harness-estop}

**(1) Overhead Hoist (Gantry) & Slack Safety Tether Requirements**

- **Load rating & attachment points**: The overhead hoist (gantry) and safety tether must be rated well above total robot mass plus dynamic drop shock loads. Anchor to the rigid structural frame above the Center of Mass—never tie onto thin cosmetic shells, LiDAR brackets, or power harnesses—and verify full clearance across the entire joint workspace envelope.
- **Two-state tether length**: In Stage 2 (suspended air-test), suspend all four feet clear of the floor. In Stages 3–4 (ground tests), keep the safety tether **naturally slack and unloaded** during normal stance/walking (so it neither carries robot weight nor injects artificial pitch torques), while short enough to catch the chassis before body or sensors hit the floor on collapse.
- **Workspace protection**: Cover the test floor with high-density foam mats, mark a clear pinch-hazard keep-out radius around legs and linkages, and strain-relief/tie down all loose cables beforehand.

**(2) Two-Person Operating Protocol (No Solo First Bring-Up)**

| Role | Station & Gear | Core Responsibilities | Callouts & Handover |
| :--- | :--- | :--- | :--- |
| **Lead Operator** | Outside safe standoff radius behind/beside the robot, monitoring terminal, RC transmitter & live telemetry | Executes FSM transitions, command clamping, latency/current/temperature checks & trace logging | Calls out every transition loudly ("Powering on" → "Entering FixStand" → "Entering Velocity") and waits for confirmation before acting |
| **Safety Spotter (E-Stop & Tether)** | Positioned at side with unobstructed access to the physical E-Stop button and safety tether; hands stay on E-Stop/tether | Ready to hit hardware E-Stop and take load on the safety tether the instant instability appears; holds **unconditional veto power** | Confirms "E-Stop armed / Tether ready"; on anomaly shouts "E-Stop!", cuts actuator power first, and waits for full standstill before reset |

**(3) L0–L3 Tiered E-Stop Flowchart & Safety-Bypass / Idempotent-Reset Contract**

```mermaid
flowchart TD
    L0["L0 Normal Operation: Velocity Policy Closed-Loop<br/>Monitor frame age / tracking residual / current / temp / attitude"] --> CHK1{"Minor anomaly?<br/>Frame-age jitter / elevated residual / current warn"}
    CHK1 -->|"Yes"| L1["L1 Degraded Freeze: Zero commands or clamp velocity<br/>Hold balanced stance and log warning"]
    L1 --> REC1{"Auto-recovered within window<br/>with no new faults?"}
    REC1 -->|"Yes"| L0
    REC1 -->|"No"| L2["L2 Latched Soft E-Stop: safetyBypass<br/>Switch to damping mode (kp=0, kd>0) or kbalance, latch estop"]
    CHK1 -->|"No"| CHK2{"Moderate/Severe anomaly?<br/>Tilt limit / watchdog timeout / RMS > 50% / soft E-Stop"}
    CHK2 -->|"Yes"| L2
    CHK2 -->|"No"| L0
    L2 --> CHK3{"Soft E-Stop ineffective / violent thrashing /<br/>overcurrent smoke / manual E-Stop pressed?"}
    CHK3 -->|"Yes"| L3["L3 Hardware E-Stop: Cut power bus / STO<br/>Tether & mats catch load; no software auto-reclose"]
    CHK3 -->|"No"| INS["Manual inspection & zero/power re-verification"]
    L3 --> INS
    INS --> RST["reset_estop explicit recovery:<br/>Keep idempotency_key dedupe + require operator_ack=true"]
    RST --> PASS["Return to Passive damping standby<br/>Never jump straight back to Velocity"]
```

- **Single-Shot Bypass for Emergency Stop (`safetyBypass`)**: `safe_stop` and `estop` are highest-priority safety primitives. They **must unconditionally bypass throttling, deduplication, and optimistic version locks (`expected_state_version`), neither reading from nor writing to the idempotency cache**, preventing congested buses or bursty upstream commands from dropping an E-Stop packet. This aligns directly with the `stop / safe_stop / stand` exemptions (and `watchdog_timeout_s=1.5` fallback to `kbalance` without latching; latching E-Stop requires `estop()`) in [Quaddle Ch. 11 `OpenCatBridge`](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards).
- **Idempotent Deduplication & Explicit Human Ack for `reset_estop`**: Unlike stop primitives, **`reset_estop` may bypass throttling and `expected_state_version`, but must retain `idempotency_key` deduplication and strictly require `operator_ack: true`** so that a replayed network reset packet can never clear a newly latched E-Stop (this contract is unit-tested end to end in the [RUA Robot Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox#workspace-and-side-effects); note that Quaddle's minimal `opencat_bridge.py` helper exposes a no-arg `reset_estop()` stub—add explicit idempotency keys and human confirmation before wiring it to remote services or agents). For dual-channel hardware STO / SS1 E-stop principles and fault-tree troubleshooting, see [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto).

## 7. Five-Stage Hardware Bring-Up Checklist (No Skipped Gates) \{#bringup-checklist}

After every policy weight update, observation edit, wiring change, or PD gain adjustment, pass all five stages strictly in order. Any `Fail` immediately reverts to the previous stage—never advance with unresolved faults. The table also maps each stage to [Quaddle Ch. 12 Four-Gate Acceptance (Level 0–4)](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#staged-acceptance):

| Stage | Core Procedure | Hard Pass/Fail Gate | Quaddle Gate Mapping | Record / Verdict |
| :--- | :--- | :--- | :--- | :---: |
| **Stage 1: Offline Replay & Numerical Alignment (Dry Run)** | Feed recorded hardware logs (`rosbag` / CSV) offline into deployment state assembly and inference; verify `build_joint_map`, quaternion order, `EmpiricalNormalization`, and `safe_stop`/`reset_estop` contracts | Zero `NaN`/`Inf` or spikes in observations; static projected gravity near `[0, 0, -1]`; training vs ONNX max element-wise error `< 1e-5`; simulated disconnect reliably triggers watchdog & E-Stop latch | **Level 0 (Offline Replay)** | `____` / `[ ] Pass [ ] Fail` |
| **Stage 2: Suspended Air-Test** | Suspend all four feet clear of the floor, hands outside linkage pinch zones, spotter on E-Stop; run single-joint jogs, PD-ramped `FixStand`, and tiny forward commands in `Velocity` | 100% joint polarity match across all 12 joints; zero reverse kick or grinding during ramp; `T_loop` P95/P99 & `T_infer` logged within budget; heartbeat loss & manual E-Stop verified | **Level 0 (Bench / Elevated)** | `____` / `[ ] Pass [ ] Fail` |
| **Stage 3: Tethered Ground Zero-Velocity Stand** | Lay foam mats and attach slack safety tether; ramp into `FixStand`, stabilize, then engage policy with `[0, 0, 0]` velocity command for at least `30 s` | No sustained high-frequency buzzing or unidirectional drift; bus voltage stays well above brownout reset; joint RMS load `< 36%` warning threshold and no abnormal motor heating | **Level 1 (Ready to Start)** | `____` / `[ ] Pass [ ] Fail` |
| **Stage 4: Low-Speed Flat-Ground Closed-Loop** | Cap max velocity commands to **30%–50%** of nominal; test straight walking, crisp stops, gentle turns, and lateral steps, plus one live E-Stop and `reset_estop` recovery | Command tracking direction matches and stops without heavy overshoot; single-shot soft E-Stop bypasses throttling immediately into damping (`kp = 0, kd > 0` or `kbalance`); `reset_estop` enforces `operator_ack: true` and ignores replayed receipts | **Level 1–2 (Single/Multi-Station Closed-Loop)** | `____` / `[ ] Pass [ ] Fail` |
| **Stage 5: Progressive Unlock & Disturbance Checks** | Gradually raise speed caps across rubber mat, hardwood, and low-pile carpet while logging commanded vs estimated velocity, current, temperature, frame age, and inference time; optionally inject stale-frame, occlusion, and blocked-lane faults | Zero uncontrolled falls, collisions, or false completions; every anomaly and fallback fully traceable in logs; field measurements fed back into simulation domain randomization & tolerances | **Level 3–4 (Fault Injection & Intelligence Stack)** | `____` / `[ ] Pass [ ] Fail` |

**Hardware Bring-Up Sign-Off Sheet (Archive One Per Test Session)**

| Field | Entry (No Fabricated Data) | Field | Entry |
| :--- | :--- | :--- | :--- |
| Test Date / Floor Surface | `____` | Policy Version / SHA-256 | `____` |
| Calibration Sheet Rev (§3) | `____` | ONNX Max Alignment Error | `____` (require `< 1e-5`) |
| Battery Open-Circuit V / BEC Rating | `____ V / ____ A` | Measured $T_{\mathrm{loop}}$ P95 / P99 | `____ / ____ ms` |
| Lead Operator Signature | `____` | Safety Spotter (E-Stop) Signature | `____` |
| Highest Stage Passed | `____` | Overall Verdict | `[ ] Pass  [ ] Fail  [ ] Hold` |

## 8. Rapid Hardware Troubleshooting \{#troubleshooting}

| Symptom | Most Likely Root Cause | Diagnostic & Recovery Action |
| :--- | :--- | :--- |
| **Violent leg thrashing or instant collapse on policy engagement** | Swapped joint map, inverted polarity sign, `HFE`/`HAA` chain mismatch, or missing normalization stats | Hit E-Stop and cut power immediately; return to Stage 1, print `qpos - default` and `action` per joint, and verify name-based mapping + ONNX baking |
| **High-frequency leg buzzing while standing** | Excess real-world loop latency, `kp` too high, or insufficient `action_rate` penalty | Lower hardware `kp` / raise `kd` slightly, inspect `T_loop` P99, and check action low-pass filtering |
| **Persistent sideways drift when commanded straight** | IMU mounting tilt bias, off-center CoM, or joint zero-offset error | Read static projected gravity on a level floor (`[0, 0, -1]`), re-zero joints, and verify weighed CoM & IMU bias |
| **Slipping and falling on tile floors** | Training friction randomization too narrow/high or excessive foot-strike tangential velocity | Widen training friction lower bound to `0.3–0.4`, increase `foot_slip` penalty, and reduce speed caps on smooth floors |
| **Sudden jerk, clunk, or overcurrent during PD stand-up ramp** | Ramp bypassed (instant full `kp`), stale latched `q_0`, or mechanical binding / tether snag | Trigger E-Stop and check linkage & tether clearance; verify `t_ramp` (`2–3 s`), `kd_min > 0`, and `compute_pd_ramp_step` bounds |
| **Phase lag or gait divergence as loop latency grows** | USB aggregation buffering, OS preemption of non-RT threads, bus packet drops, or inference core hopping | Profile each stage via Eq. $\eqref{eq:loop-latency}$; check FTDI `latency_timer`, CAN bus load, and single-thread ONNX pinning (cf. `servo-gait-cmaes` `0/20/40 ms` ablation) |
| **Unexpected reboot or brownout under load** | Aged battery with high internal resistance, low state of charge, or undersized BEC continuous rating | Log minimum bus voltage and peak total current, inspect wire/connector contact resistance; **fix power headroom before tuning control** |
| **Instant flip or slow attitude drift from IMU/quaternion mismatch** | MuJoCo `[w, x, y, z]` vs ROS `[x, y, z, w]` swap, missing inverse rotation, or unsubtracted gyro thermal drift | Check static `[0, 0, -1]` gravity vector and 4-way tilt signs; re-collect static gyro bias window and verify angular velocity frame |
| **Unintended motion after `reset_estop` due to replayed packet or queued command** | `reset_estop` lacks idempotency deduplication or human ack, or stale motion commands remain queued | Flush command buffers and return to `Passive`; keep `safe_stop`/`estop` cache-free, enforce `idempotency_key` + `operator_ack: true` on `reset_estop` |

## 9. Related Foundations & Practice Guides \{#related}

- **Foundations & Communications**: [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese)
- **CS123 Quadruped Core Chapters**: [Ch. 1: Actuators & PD Control](/docs/practices/quadruped/cs123/pid-control) (currently in Chinese) · [Ch. 4: Build a Quadruped (MJCF & Joint Chains)](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese) · [Ch. 6: Policy Training (PPO)](/docs/practices/quadruped/cs123/rl-gait) (currently in Chinese) · [Ch. 8: Visual Perception](/docs/practices/quadruped/cs123/perception) (currently in Chinese)
- **Petoi Quaddle Hardware Transfer Track**: [Ch. 11: OpenCat Protocol & Serial Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Ch. 12: System ID & Four-Gate Staged Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) · [Appendix C: Physical Limits & Model Bounds](/docs/practices/quadruped/quaddle-mujoco/physical-limits)
- **Cross-Simulator Stress Testing & Sibling Platforms**: [Quadruped Sim2Sim Validation Guide](/docs/practices/quadruped/sim2sim/placeholder) · [SysID Actuator Sandbox (Pure CPU, Zero Dependencies)](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/) · [Unitree Go2 Official Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) · [RUA Robot Arm MCP Sandbox (Contracts & E-Stop Reset)](/docs/practices/robot-arm/rua-mcp-sandbox) · [SO-101 Hardware Safety Testing](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese)
- **Cross-Layer Troubleshooting Overview**: [Embodied Policy Debugging and Failure Diagnosis Playbook (Sudden Sim2Real Instability & Postmortem Card)](/docs/overview/embodied-debugging-playbook#sim2real-instability)
