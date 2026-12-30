---
title: "Sim2Sim Validation Practical Guide"
sidebar_position: 3
displayed_sidebar: practicesQuadrupedSidebar
description: "Systematic cross-engine policy transfer alignment manual (Isaac Lab / MJX / SB3 → MuJoCo / Official Deployment Stack / Browser WASM) for legged robots: joint mapping, quaternion conventions, observation normalization, solver & friction, discrete FIFO actuator latency, three-layer ONNX verification, and in-repo empirical comparisons."
---

# Sim2Sim Validation Practical Guide

Before flashing an RL policy onto physical hardware, **Sim2Sim (cross-simulator zero-shot transfer)** is the lowest-cost and most effective stress test for catching silent engineering bugs. If a policy already drifts, oscillates, or falls between two physics engines, deploying it directly onto a real robot will almost certainly fail.

:::note[Validation Scope & Boundaries]
All parameters, indices, measured figures, and source paths in this guide trace back to archived models, scripts, and tutorial chapters in this repository, **with zero fabricated training curves, benchmark numbers, or physical hardware results**. The `0 / 20 / 40 ms` latency ablation cited from `servo-gait-cmaes` is a pure-simulation experiment in MuJoCo `3.7.0` (**not yet validated in closed-loop tests on physical quadruped hardware**); the generic name-binding, delay-queue, and three-layer verification Python snippets below are reusable conceptual reference skeletons (**not executed locally against external training frameworks such as Isaac Lab, PhysX, or GPU MJX**). For physical hardware calibration and safe bring-up procedures, continue to the [Quadruped Sim2Real Engineering Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder).
:::

## 1. Why Sim2Sim? \{#why-sim2sim}

Training simulators (such as Isaac Lab, MuJoCo MJX, and MuJoCo Warp) prioritize throughput and often use simplified collision bodies, fewer solver iterations, and idealized synchronous control steps. By contrast, deployment simulators and hardware-aligned runtimes (such as native MuJoCo C++, `unitree_mujoco` + DDS, or this project's browser `@mujoco/mujoco` WASM) sit much closer to real robots in **contact solving, actuator paths, sensor ordering, and communication latency**.

This repository has connected and archived six cross-engine and cross-runtime transfer pipelines:

| Transfer Pipeline | Platform | Policy / Model Format | Verification Method | Repo Entry Point |
| :--- | :--- | :--- | :--- | :--- |
| **MuJoCo MJX / JAX → Official `unitree_mujoco` + C++ Controller** | Unitree Go2 | ONNX (baked `Sub`/`Div`, `opset 17`) + `deploy.yaml` | 256-sample $\mu \pm 3\sigma$ static contract (`< 1e-5`) + closed-loop velocity tracking comparison | [Go2 ONNX Export & Official Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) |
| **MuJoCo MJX → Browser MuJoCo WASM** | Unitree Go2 | `policies/go2/velocity/v0/exported/policy.onnx` + `scene_go2.xml` | 5-command 50 Hz closed-loop automated regression (1500 inferences) | [Online Simulation Lab](/simulation) & `simulation/runtime/go2.mjs` |
| **Isaac Lab (PhysX 5) → Native MuJoCo** | Flamingo Wheeled Biped | ONNX (fused `EmpiricalNormalization`, `opset 11`) | TorchScript vs. ORT error `< 1e-5` + 50 Hz closed-loop & keyboard teleop | [Flamingo Policy Export & MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese) |
| **SB3 PyTorch (Python MuJoCo) → Browser MuJoCo WASM** | Pupper v3 | ONNX (unnormalized, `Clip[-1,1]`, `opset 17`) + `config.json` | **256 Gaussian-sampled ONNX numerical contract verification (`< 1e-5`) + 3 multi-yaw physics reference fixtures (`reference.json`)** | [Online Simulation Lab](/simulation) & `scripts/export-pupper-web.py` |
| **Official URDF → MuJoCo Closed-Chain Model / Browser WASM** | Petoi Quaddle | `<equality><connect>` four-bar MJCF + skill library / Residual PPO | Cross-checked on local Python `3.16.0` vs. web `@mujoco/mujoco@3.16.0` WASM (early GPU VLA ran on `3.8.1`) | [Quaddle Digital Twin Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling) & [Appendix C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes) |
| **TorchScript Stateful LSTM → Browser WASM** | Unitree G1 / H1 / H1-2 | Stateless ONNX (explicit `obs, h_in, c_in` interface; G1 is `127 KB`) | G1 `max_err = 1.19e-6` across 9 MuJoCo snapshots + 5-command & `0.55 m/s` lateral push regression | [G1 Sim2Sim & Browser LSTM Deployment](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese) & `simulation/runtime/g1.mjs` |

> **Correction Notice (Pupper v3 Verification Scope)**: `scripts/export-pupper-web.py` does *not* perform "256 physics reference alignments"; rather, it combines two complementary checks: (1) **256-sample static ONNX numerical contract verification** using standard normal samples `rng.normal(0, 1, (256, 53))` (seed `42`; archived `provenance.json` records `maxActionError = 1.5497e-06`), and (2) running `mj_forward` at three headings `yaw ∈ [0, 0.7, -0.4] rad` to generate **3 multi-yaw physics reference fixtures** in `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/web/reference.json`, which `scripts/check-simulation-models.mjs` verifies term-by-term for both `observation` and `action` inside browser WASM (threshold `< 1e-5`).

```mermaid
flowchart LR
    T["Training Simulator (Isaac Lab / MJX / SB3)"] --> C1["1. Name-Based Joint & Actuator Mapping"]
    C1 --> C2["2. Quaternions / Projected Gravity / Frames"]
    C2 --> C3["3. Scaling / Baked Normalization / History & Hidden State"]
    C3 --> C4["4. Solver / Friction / Closed-Chain Constraints"]
    C4 --> C5["5. Control Period / PD Loop / FIFO Latency"]
    C5 --> C6["6. Three-Layer ONNX & Per-Tick Divergence Check"]
    C6 --> R["Target Runtime (MuJoCo / Official Stack / WASM)"]
```

## 2. Six High-Frequency Sim2Sim Failure Roots and Alignment Manual \{#pitfalls}

In practice, most Sim2Sim failures stem not from weak policy generalization, but from **interface contract mismatches between training and deployment**. The six subsections below break down these pitfalls in priority debugging order.

### 2.1 Joint and Actuator Order Mapping: DFS/BFS Remapping and Name-Based Binding \{#joint-mapping}

Joint and actuator order mapping (BFS vs. DFS) is the #1 Sim2Sim killer. Different toolchains exporting the same robot may traverse joints **depth-first (DFS, finishing one leg before moving to the next)**, **breadth-first (BFS, alternating left/right by joint level)**, or in **vendor SDK motor-slot order**. Moreover, a floating-base `<freejoint>` occupies `qpos[0:7]` (3D position + 4D quaternion) and `qvel[0:6]` (3D linear velocity + 3D angular velocity).

Three canonical misalignment and mapping cases in this repository illustrate the issue:

| Platform & Files | Training / Policy Joint Order | Target Sim / SDK Order | Key Mapping & Common Pitfall |
| :--- | :--- | :--- | :--- |
| **Unitree Go2** (`go2.xml`, `go2_constants.py` vs. `scene_go2.xml`, `deploy_config.py`) | `FL / FR / RL / RR` (`hip → thigh → calf` per leg, 12D total) | `FR / FL / RR / RL` (`scene_go2.xml` `<actuator>` and `SDK_JOINT_ORDER`) | `deploy.yaml` specifies `joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`, indexing which policy output slot feeds each SDK motor slot |
| **Flamingo Wheeled Biped** (Isaac Lab vs. `flamingo_torque.xml`) | BFS left/right alternating: `[L_hip, R_hip, L_sh, R_sh, L_leg, R_leg, L_whl, R_whl]` | DFS tree order: left leg `qpos[7..10]`, `qvel[6..9]` → right leg `qpos[11..14]`, `qvel[10..13]` | Must reorder via `qpos[[7, 11, 8, 12, 9, 13]]` (dropping continuous wheel angles 10 & 14) and `qvel[[6, 10, 7, 11, 8, 12, 9, 13]]`; also check `<motor>` line by line |
| **Pupper v3** (`pupper_v3.xml` vs. CS123 `skeleton.xml`) | `front_r / front_l / back_r / back_l`, `_1 / _2 / _3` per leg | Same order, with physical chain **`HFE (±Y) → HAA (-X) → KFE (±Y)`** | **Warning**: The simplified morphology-sweep `skeleton.xml` in [CS123 Ch. 4](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese) §4.7.2 uses `HAA (X) → HFE (Y) → KFE (Y)` and `FL / FR / RL / RR` order—never mix it with hardware `pupper_v3.xml` |

**Engineering rule**: Never hardcode `qpos[7:19]` or `ctrl[i]` index correspondences in application code. Following `simulation/runtime/go2.mjs`, `pupper.mjs`, and `g1.mjs`, always perform **name-based binding** at initialization via `mj_name2id` and `actuator_trnid` with strict assertions:

```python
import mujoco
import numpy as np


def bind_joints_by_name(
    model: mujoco.MjModel,
    policy_joint_names: list[str],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Resolve MuJoCo qpos/qvel offsets and actuator indices by policy joint name; fail fast on missing or duplicate entries."""
    if len(policy_joint_names) != len(set(policy_joint_names)):
        raise ValueError("policy_joint_names contains duplicate entries.")

    qpos_adr, dof_adr, act_ids = [], [], []
    # actuator_trnid[:, 0] stores the driven joint id for mjTRN_JOINT actuators
    joint_to_act: dict[int, int] = {}
    for act_id in range(model.nu):
        trn_type = int(model.actuator_trntype[act_id])
        if trn_type != int(mujoco.mjtTrn.mjTRN_JOINT):
            continue
        jid = int(model.actuator_trnid[act_id, 0])
        if jid in joint_to_act:
            raise ValueError(f"Multiple actuators target joint id={jid}.")
        joint_to_act[jid] = act_id

    for name in policy_joint_names:
        jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, name)
        if jid < 0:
            raise KeyError(f"Joint '{name}' not found in MuJoCo model.")
        if jid not in joint_to_act:
            raise KeyError(f"No joint actuator bound to '{name}' (id={jid}).")
        qpos_adr.append(int(model.jnt_qposadr[jid]))
        dof_adr.append(int(model.jnt_dofadr[jid]))
        act_ids.append(joint_to_act[jid])

    return (
        np.asarray(qpos_adr, dtype=np.int32),
        np.asarray(dof_adr, dtype=np.int32),
        np.asarray(act_ids, dtype=np.int32),
    )
```

> See `codes/practices/amd/unitree-rl-mjx/src/unitree_rl_mjx/export/deploy_config.py` for Go2's detailed index mapping and `deploy.yaml` generator, and [Flamingo Ch. 4](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim#five-pitfalls) (currently in Chinese) for Flamingo's complete DFS/BFS slicing table.

### 2.2 Quaternion Conventions, Coordinate Frame Signs, and Angular Velocity Contracts \{#frames-quaternions}

A single swapped component order or missing matrix transpose in orientation and coordinate conventions can look harmless during `yaw = 0` stationary tests, only to flip the robot violently the moment it turns (e.g., `yaw = ±0.7 rad`).

**(1) Quaternion convention (`[w, x, y, z]` vs. `[x, y, z, w]`)**

- **MuJoCo** (`data.qpos[3:7]`, `framequat` sensors) and **Isaac Lab** (`isaaclab.utils.math`) consistently place the scalar part first: **`[w, x, y, z]`**;
- **ROS / ROS 2 messages** and **`scipy.spatial.transform.Rotation.from_quat()`** default to placing the scalar part last: **`[x, y, z, w]`**.

**(2) Mathematical definition of projected gravity and dependency-free inverse rotation**

Let $R(\mathbf{q}) \in \mathrm{SO}(3)$ be the body-to-world rotation matrix corresponding to unit quaternion $\mathbf{q} = [w, \mathbf{v}^\top]^\top$ (where $w \in \mathbb{R}$ is the scalar real part and $\mathbf{v} = [x, y, z]^\top \in \mathbb{R}^3$ is the vector imaginary part), and let $\mathbf{g}_w = [0, 0, -1]^\top$ be the unit world gravity vector. The projected gravity vector ($\mathbf{g}_b = R^\top [0, 0, -1]^\top$) in the body frame is defined in Eq. $\eqref{eq:proj-gravity}$:

$$
\begin{equation}\label{eq:proj-gravity}
\mathbf{g}_b = R(\mathbf{q})^\top \mathbf{g}_w = R(\mathbf{q})^\top \begin{bmatrix} 0 \\ 0 \\ -1 \end{bmatrix}
\end{equation}
$$

When standing upright and level, $\mathbf{g}_b$ must equal $[0, 0, -1]^\top$. If deployment reads MuJoCo's row-major `data.xmat` array directly (length 9, base offset `r = 9 * body_id`), Eq. $\eqref{eq:proj-gravity}$ simplifies to `[-rotation[r+6], -rotation[r+7], -rotation[r+8]]` (as implemented in `simulation/runtime/go2.mjs:23` and `g1.mjs:35-37`). Given a quaternion $\mathbf{q} = [w, \mathbf{v}^\top]^\top$, to avoid SciPy ordering ambiguity, apply the inverse rotation directly to any world-frame vector $\mathbf{u} \in \mathbb{R}^3$ via Eq. $\eqref{eq:quat-rot-inv}$:

$$
\begin{equation}\label{eq:quat-rot-inv}
\mathbf{t} = 2\,(-\mathbf{v}) \times \mathbf{u}, \qquad
R(\mathbf{q})^\top \mathbf{u} = \mathbf{u} + w\,\mathbf{t} + (-\mathbf{v}) \times \mathbf{t}
\end{equation}
$$

where the symbols are defined as follows: $\mathbf{u} \in \mathbb{R}^3$ is the world-frame vector to transform (set $\mathbf{u} = \mathbf{g}_w = [0, 0, -1]^\top$ for projected gravity), $\mathbf{t} \in \mathbb{R}^3$ is the intermediate cross-product vector, and $\times$ denotes the 3D cross product; ensure $\lVert \mathbf{q} \rVert_2 \approx 1$ before rotating.

```python
import numpy as np


def quat_rotate_inverse_wxyz(quat_wxyz: np.ndarray, vec_world: np.ndarray) -> np.ndarray:
    """Dependency-free inverse rotation from world frame to body frame; quat strictly uses [w, x, y, z]."""
    q = np.asarray(quat_wxyz, dtype=np.float64)
    v = np.asarray(vec_world, dtype=np.float64)
    if q.shape != (4,) or v.shape != (3,):
        raise ValueError(f"Expected shapes (4,) and (3,), got {q.shape} and {v.shape}.")
    norm = float(np.linalg.norm(q))
    if not np.isfinite(norm) or norm < 1e-9:
        raise ValueError(f"Invalid quaternion norm: {norm}")
    w, xyz = q[0] / norm, q[1:4] / norm
    t = 2.0 * np.cross(-xyz, v)
    return v + w * t + np.cross(-xyz, t)
```

**(3) Body forward-axis convention differences (`-Y` vs. `+X`)**

- **Unitree Go2 / Pupper v3**: Body forward is local **`+X`**, left is `+Y`, up is `+Z`;
- **Petoi Quaddle** ([Digital Twin Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling)): Initial facing forward is world **`-Y`**, lateral is `X`, and vertical up is `+Z`. Explicitly audit forward axes before porting gait rewards, navigation `bearing` angles, or velocity commands—never blindly reuse `+X`-forward code.

**(4) Real contract case: Pupper v3 applies an extra $R^\top$ rotation to `qvel[3:6]`**

In MuJoCo, `<freejoint>` `data.qvel[0:3]` is **world-frame linear velocity**, whereas `data.qvel[3:6]` is already **body-local angular velocity** (`simulation/runtime/go2.mjs:22` and `g1.mjs:32-34` both read `data.qvel[3:6]` directly). However, the archived Pupper v3 training environment `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/pupper_env.py:475` actually executes:

```python
ang_vel = rotation.T @ self.data.qvel[3:6]
```

applying an **extra $R^\top$ rotation** to an angular velocity that is already in the body frame. Because the archived checkpoint `pupper_ppo_8000000_steps.zip` converged under this exact observation contract, the browser runtime `simulation/runtime/pupper.mjs:23-24` explicitly chooses to **reproduce that transform faithfully** (calling `local(data.qvel.slice(3, 6))`) rather than "fixing it unilaterally" at deployment time.

> **Lesson**: The only valid criterion on the deployment side is **exact consistency with the observation transform seen by the trained weights**. Whenever you fix a frame bug in the training environment, you must retrain a new checkpoint, re-export the ONNX model, and regenerate `reference.json` together—never patch only one side.

### 2.3 Observation Scaling, Baked Normalization, History Stacking, and State Reset \{#obs-scaling-history}

When an identical neural network outputs erratic actions at deployment, the usual suspects are omitted or doubled normalization, reversed history stacking, or un-cleared recurrent states inside `reset()`. The table below summarizes the observation scaling and history stacking (newest-first) and baked normalization statistics (Sub/Div ONNX nodes) contracts across four in-repo pipelines:

| Platform & Source Path | Baked Normalization & ONNX Spec | Obs Dimension & Explicit Scaling | History Stacking / Hidden State | Action Post-Processing |
| :--- | :--- | :--- | :--- | :--- |
| **Unitree Go2** (`policy_onnx.py` + `deploy.yaml`) | **Baked `Sub` / `Div`** (`obs_mean`, `obs_std`) inside graph; `MatMul` + `Add` + `Elu(alpha=1.0)`; `opset 17`, `ir_version 10`, static `batch = 1` | `47`D (all `scale` entries in `deploy.yaml` equal `1.0`; `gait_phase` `period = 0.6`) | `history_length: 1` (single frame, includes 12D `last_action`) | Raw output `× 0.25 + default_joint_pos` |
| **Flamingo Wheeled Biped** (`_OnnxPolicyExporter` + `4.onnx-and-sim2sim.md`) | **Deep-copies and fuses `EmpiricalNormalization`** with Actor MLP `[512, 256, 128]` (`ELU`); `opset 11`, static `[1, D_actor] → [1, 8]` | `v1-ppo` uses `num_policy_stacks = 2` → **`59`D** (`2 × 28 + 3` commands); `qd × 0.15`, `omega × 0.25`, `cmd_yaw × 0.25`, knee `gear_ratio = -1.5` | **Newest-first**: `[o_t, o_{t-1}, cmd]`; unfilled slots **zero-padded** at reset | `clip(-1, 1)`; leg targets `× 1.0`, wheel targets `× 40.0` |
| **Pupper v3** (`export-pupper-web.py` + `pupper_env.py`) | **Unnormalized observations** (stated explicitly in `provenance.json`); manually built `Gemm(transB=1)` + `Tanh` + `Clip(-1, 1)`; `opset 17`, `ir_version 10`, `[1, 53] → [1, 12]` | `53`D (48 base + 3 gait one-hot + 2 phase), overall `clip(-100, 100)`; no extra scaling multipliers | Single frame (includes 12D raw `last_action`, **not** low-pass `filtered`) | `clip(-1, 1)` → EMA low-pass `ACTION_FILTER_ALPHA = 0.5` → `default + 0.5 × filtered` clamped to joint limits |
| **Unitree G1 12-DoF** (`unitree-g1-web/config.json` + `g1.mjs`) | Stateless LSTM ONNX (`127 KB`, `max_err = 1.19e-6` on `9` snapshots), explicit `(obs, h_in, c_in) → (action, h_out, c_out)` interface | `47`D: `angVelScale = 0.25`, `cmdScale = [2.0, 2.0, 0.25]`, `dofPosScale = 1.0`, `dofVelScale = 0.05`, `period = 0.8` | `h, c` both shaped `[1, 1, 64]` (shared `g1.mjs` runner with `H1` `41`D and `H1-2` `47`D) | `default + 0.25 × action` |

> **Critical detail warning**: In Pupper v3 (`pupper_env.py:336, 490`), the observation feeds back the clipped **raw `last_action`**, not the low-pass `filtered_action` that drives the PD position target. Mixing up those two buffers causes rapid closed-loop divergence within a few steps.

**Full Reset Checklist (execute every item before building frame-0 observation)**:

- [ ] Call `mj_resetData(model, data)` to clear derived physics buffers and external forces `xfrc_applied`;
- [ ] Set nominal standing height (e.g., Go2 `0.32 m`, Pupper `0.28 m`, G1 `0.793 m`), unit quaternion, and `default_joint_pos`, and ensure `qvel` is zeroed;
- [ ] Zero out **`last_action`** (12D or matching action dimension);
- [ ] Zero out action low-pass filter state **`filtered`** (e.g., Pupper `EMA` internal buffer);
- [ ] Reset **`ticks`**, **gait phase `gait_phase`**, and current **`command`** (if history stacking is enabled, zero-fill all history slots);
- [ ] For recurrent policies (LSTM), zero out explicit hidden states **`h` and `c`** (see `simulation/runtime/g1.mjs:61-63`);
- [ ] If an actuator communication delay queue is active (see §2.5), refill the entire **discrete FIFO latency ring buffer** with `default_joint_pos` so aggressive commands from the previous episode cannot leak through;
- [ ] **Finally, call `mj_forward(model, data)` once** to refresh `xmat`, `xpos`, and sensor outputs before calling `observation()` for frame 0.

### 2.4 Contact Solver, Friction Parameters, and Closed-Chain Model Differences \{#solver-friction}

Even with identical joint ordering, quaternions, and scaling, differences across physics engines or scene XML configurations introduce substantial contact-dynamics discrepancies. **NVIDIA PhysX 5** (Isaac Lab) uses a GPU Temporal Gauss-Seidel (TGS) rigid-body and contact solver, whereas **MuJoCo** uses a generalized-coordinate convex soft-contact solver governed by contact solver / elliptic friction cone (`cone="elliptic"`, `impratio`, `condim`), `solref`, and `solimp`.

Real solver and friction parameters across archived models and scenes in this repository compare as follows:

| Model / Scene File | Solver / Integrator Options | Collision & Friction Parameters | Joint Auxiliary Dynamics | Mechanism / Version Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Go2 Training Model** (`go2_constants.py` `FULL_COLLISION`) | `SIM_TIMESTEP = 0.005`, `iterations = 10`, `ls_iterations = 20` | Feet `condim = 3`, `priority = 1`, `friction = (0.6,)`, `solimp = (0.9, 0.95, 0.023)`; non-foot `condim = 1` | `hip/thigh` `armature = 0.01`, `calf` `armature = 0.02` | Assembled from `go2.xml`; deliberately does not reuse `scene_go2.xml` |
| **Go2 Official Scene** (`scene_go2.xml`) | `cone="elliptic"`, `impratio="100"` | Default geom `condim="1"`, `friction="0.4"`, `margin="0.001"`; feet `priority="1"`, `condim="6"`, `friction="0.4 0.02 0.01"` | Default `damping="0.1"`, `armature="0.01"`, `frictionloss="0.2"` | `<motor>` clamped at `hip/thigh ±23.7`, `calf ±45.43` |
| **Pupper v3** (`pupper_v3.xml`) | `cone="elliptic"`, `impratio="100"` | Collision geoms `condim="6"`, `solimp="0.015 1 0.015"`, `friction="0.8 0.02 0.01"` | `armature="0.0016"`, `damping="0.01"`, `frictionloss="0.01"` | Default `<general>` position-servo `biasprm` is overwritten at runtime (see §2.5) |
| **Petoi Quaddle** (`quaddle-mujoco/models/scene.xml`) | `timestep="0.001"`, `integrator="implicitfast"`, `iterations="80"`, `tolerance="1e-10"` | `ground` `friction="0.8 0.002 0.0001"`; wheeled-foot contact mesh `friction="0.8 0.001 0.0001"` | Passive torsion spring approximating elastic support | `<equality><connect>` closed-chain constraint + roller-foot contact mechanism |

**Quaddle closed-chain and MuJoCo minor-version sensitivity cases**:
- **Contact fidelity sets the underactuated speed ceiling**: On Petoi Quaddle, early spherical foot tips topped out around **`14 mm/s`**; introducing directional roller-foot contact geometry raised steady forward gait speed to **`70–113 mm/s`** (see [Quaddle Ch. 1](/docs/practices/quadruped/quaddle-mujoco/modeling#mechanism)).
- **Closed-chain four-bar linkages**: Standard URDF cannot represent closed kinematic loops; `models/scene.xml` closes the parallel four-bar linkages with four `<equality><connect ... solref="0.004 1" solimp="0.99 0.999 0.0001" />` constraints, keeping loop-closure residuals `< 2 mm`.
- **MuJoCo minor-version sensitivity**: The web runtime executes `@mujoco/mujoco@3.16.0` WebAssembly and local Python RL/Harness tests are verified on `3.16.0`, while early GPU VLA workstations ran `3.8.1`. Because deterministic contact simulation is sensitive to minor solver changes, record both the MuJoCo version and the `models/scene.xml` SHA-256 (`10d1990f12c2dc79b739b67203422ff8a0090a01e424dacf780b9a03d6015b83`, see [Appendix C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes)) when archiving reproductions.

**Empirical steady-state tracking comparison: Go2 MJX → Official `unitree_mujoco` Stack**

Measured on both stacks using the exact same checkpoint (steady-state mean after discarding the first 2 s transient; source: [Go2 Sim2Sim Empirical Analysis](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results) (currently in Chinese)):

| Command Segment | Target Command | Inside MJX Training Env | Official Stack Sim2Sim | Attenuation & Attribution |
| :--- | :--- | :---: | :---: | :--- |
| Forward | `vx = 1.0 m/s` | `0.93` | `0.85` | Transfers well |
| Lateral | `vy = 0.4 m/s` | `0.30` | `0.18` | Roughly halved; affected by `scene_go2.xml` full collisions, friction/solver settings, and the 1 kHz PD path |
| In-place turn | `wz = 0.8 rad/s` | `0.81` | `0.41` | Roughly halved; compounded by a semantic difference—training yaw came from a heading servo, whereas the official stack feeds raw joystick `wz` directly |

### 2.5 Control Period, Actuator Paths, and Discrete FIFO Latency Model \{#actuator-latency}

Control cadence and actuator implementation determine the real torque envelope delivered at the joints. Never conflate XML `<position>` / `<general>` position servos with `<motor>` + an explicit external PD loop:

| Platform | Physics `dt` | `decimation` / `frame_skip` | Policy Rate | Actuator Implementation, `kp / kd`, and Scaling |
| :--- | :---: | :---: | :---: | :--- |
| **Unitree Go2** (`go2.mjs` / `deploy.yaml`) | `0.005 s` | `4` | `50 Hz` | `<motor>` + external PD: `kp = [20, 20, 40]`, `kd = [1, 1, 2]`, `action_scale = 0.25`, `ctrlrange` clip |
| **Flamingo Wheeled Biped** (`4.onnx-and-sim2sim.md`) | `0.005 s` | `4` | `50 Hz` | `<motor>` + hybrid PD: hip/shoulder `100/1.5`, knee `120/1.5` (with `gear_ratio = -1.5`), wheel `kd_w = 0.7` |
| **Pupper v3** (`pupper_env.py` / `pupper.mjs`) | `0.004 s` | `5` | `50 Hz` | Affine `<general>` position servo: XML default `biasprm="0 -5.0 -0.1"`, **overwritten** at runtime to `kp = 5.0`, `kd = 0.25`, `action_scale = 0.5` |
| **Unitree G1 12-DoF** (`g1.mjs` / `config.json`) | `0.002 s` | `10` | `50 Hz` | `<motor>` + external PD: hip `100/2`, knee `150/4`, ankle `40/2`, `action_scale = 0.25` |
| **Petoi Quaddle** (`models/scene.xml`) | `0.001 s` | — (skill/residual driven) | `50–100 Hz` | Position actuators: `kp = 0.15`, `kv = 0.006`, `±0.245 N·m` torque limit |

The explicit torque-loop PD control law is given in Eq. $\eqref{eq:pd-law}$ (matching `simulation/runtime/go2.mjs:53-54` and `g1.mjs:90-94`):

$$
\begin{equation}\label{eq:pd-law}
\tau_i = \operatorname{clip}\!\Bigl(K_{p,i}\bigl(q_{\mathrm{des},i} - q_i\bigr) - K_{d,i}\,\dot{q}_i,\;\tau_{\min,i},\;\tau_{\max,i}\Bigr),
\qquad q_{\mathrm{des},i} = q_{\mathrm{default},i} + s_i\,a_i
\end{equation}
$$

where $i$ is the actuator index, $K_{p,i}$ and $K_{d,i}$ are proportional stiffness and damping gains, $q_i$ and $\dot{q}_i$ are current joint position and velocity, $s_i$ is the action scale factor, $a_i$ is the policy action output (in Pupper v3, clipped and EMA-filtered before scaling and joint-limit clamping), and $[\tau_{\min,i}, \tau_{\max,i}]$ corresponds to XML `ctrlrange` or `forcerange`.

**Discrete FIFO latency ring buffer**

Physical hardware and cross-process DDS transport introduce non-negligible control delay. Inside a `50 Hz` discrete control loop, an integer-step delay is modeled by a first-in-first-out (FIFO) queue of depth $d + 1$, as written in Eq. $\eqref{eq:fifo-delay}$:

$$
\begin{equation}\label{eq:fifo-delay}
\mathbf{u}_{\mathrm{eff}}[k] = \mathbf{u}_{\mathrm{cmd}}[k - d],
\qquad d \in \mathbb{Z}_{\ge 0},
\qquad T_{\mathrm{lat}} = d \cdot \Delta t_{\mathrm{ctrl}}
\end{equation}
$$

Symbol definitions and reset semantics:
- $k \in \mathbb{Z}_{\ge 0}$: discrete control step index;
- $d$: integer delay steps (at $\Delta t_{\mathrm{ctrl}} = 0.02\text{ s}$, `d = 0, 1, 2` correspond to `0, 20, 40 ms`);
- $\mathbf{u}_{\mathrm{cmd}}[k] \in \mathbb{R}^{n}$: raw joint target vector produced by the controller at step $k$ ($n$ is the number of actuated joints);
- $\mathbf{u}_{\mathrm{eff}}[k] \in \mathbb{R}^{n}$: delayed target vector actually executed by the inner PD loop at step $k$;
- **Reset semantics**: Queue capacity is fixed at $L = d + 1$; every `reset()` must fill all $d + 1$ slots with the nominal standing pose $\mathbf{q}_{\mathrm{default}}$, i.e., $\mathbf{u}_{\mathrm{cmd}}[-d] = \dots = \mathbf{u}_{\mathrm{cmd}}[-1] = \mathbf{q}_{\mathrm{default}}$. At each step, enqueue $\mathbf{u}_{\mathrm{cmd}}[k]$ first and then read the oldest head slot as $\mathbf{u}_{\mathrm{eff}}[k]$.

**Pure-simulation latency ablation evidence (`servo-gait-cmaes`, not yet run on physical hardware)**

The data below is cited from [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) (Pupper v3, MuJoCo `3.7.0`, `8 s` rollout, injecting control latency as a single isolated factor; **pure-simulation experiment, not validated on physical quadruped hardware**):

| Controller | `0 ms` (`d = 0`) | `20 ms` (`d = 1`) | `40 ms` (`d = 2`) |
| :--- | :---: | :---: | :---: |
| **`ideal_cmaes` (ideal sprint `2.10 Hz`)** | `+8.73 m` (stable) | `+5.57 m` (stable) | **`+2.39 m` (collapsed at `3.90 s`)** |
| **`robust_cmaes` (disturbance-aware `1.52 Hz`)** | `+4.68 m` (stable) | `+4.44 m` (stable) | **`+4.43 m` (stable)** |

Just `2` frames (`40 ms`) of communication delay causes the aggressive `+8.73 m` zero-delay sprint gait to collapse early. Whenever measured hardware loop latency approaches or exceeds `20–40 ms` (see [Sim2Real Guide §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency) for staged timestamp instrumentation), inject comparable FIFO delay randomization during training; if you want hands-on practice identifying actuator inertia, damping, friction, and discrete pure control delay `d_ticks` on pure CPU first (including ZOH midpoint alignment and poor-excitation warnings), run the [Single-Joint Actuator System Identification (SysID) Sandbox](/docs/practices/quadruped/sim2real-guide/sysid-sandbox).

Below is a pure-Python conceptual delay-queue helper patterned after `codes/practices/quadruped/servo-gait-cmaes/servo_model.py:277-321` (with defensive parameter validation):

```python
from collections import deque
import numpy as np


class DiscreteDelayQueue:
    """Discrete-step FIFO delay queue (conceptual reference implementation, capacity = delay_steps + 1)."""

    def __init__(self, delay_steps: int, fill_value: np.ndarray) -> None:
        if isinstance(delay_steps, bool) or not isinstance(delay_steps, int):
            raise TypeError("delay_steps must be a non-negative integer.")
        if delay_steps < 0:
            raise ValueError(f"delay_steps must be >= 0, got {delay_steps}.")
        init = self._validate_vec(fill_value, expected_shape=None)
        self._delay_steps = delay_steps
        self._shape = init.shape
        self._buffer: deque[np.ndarray] = deque(maxlen=delay_steps + 1)
        self.reset(init)

    @staticmethod
    def _validate_vec(vec: np.ndarray, expected_shape: tuple[int, ...] | None) -> np.ndarray:
        arr = np.asarray(vec, dtype=np.float64)
        if arr.ndim != 1 or arr.size == 0:
            raise ValueError(f"Expected non-empty 1D array, got shape {arr.shape}.")
        if expected_shape is not None and arr.shape != expected_shape:
            raise ValueError(f"Expected shape {expected_shape}, got {arr.shape}.")
        if not np.all(np.isfinite(arr)):
            raise ValueError("Command vector contains NaN or Inf.")
        return arr.copy()

    def reset(self, fill_value: np.ndarray) -> None:
        """Fill all d + 1 slots with a nominal safe pose (e.g., default_joint_pos)."""
        init = self._validate_vec(fill_value, self._shape)
        self._buffer.clear()
        for _ in range(self._delay_steps + 1):
            self._buffer.append(init.copy())

    def push_and_pop(self, cmd: np.ndarray) -> np.ndarray:
        """Enqueue current command u_cmd[k] and return delayed effective command u_eff[k] = u_cmd[k - d]."""
        validated = self._validate_vec(cmd, self._shape)
        self._buffer.append(validated)
        return self._buffer[0].copy()
```

### 2.6 Three-Layer Numerical Verification and Per-Tick Divergence Script \{#onnx-parity-script}

Before spending hours tuning physics parameters or recording videos, work top-down through this **three-layer verification funnel**—catching 90% of engineering bugs right at the starting line:

| Verification Layer | Input Construction & Comparison Target | Acceptance Gate | Immediate Root-Cause Diagnosis on Failure |
| :--- | :--- | :---: | :--- |
| **Layer 1 · Static ONNX Numerical Contract** | 256 observations sampled from $\mathcal{N}(\boldsymbol{\mu}, \operatorname{diag}(\boldsymbol{\sigma}^2))$ covering $\pm 3\sigma$ (or $\mathcal{N}(0, I)$ when unnormalized); compare training framework vs. ORT | $\max \lvert \mathbf{a}_{\mathrm{ref}} - \mathbf{a}_{\mathrm{onnx}} \rvert < 10^{-5}$ | Unsupported ops, missing `Sub`/`Div` or `Clip` layers, dtype/activation mismatch, or static `batch` dimension mismatch |
| **Layer 2 · Multi-Yaw Physics Reference Fixture** | `reference.json` snapshots at **non-zero yaw angles** (e.g., Pupper `yaw = 0, 0.7, -0.4 rad`) storing `qpos/qvel/cmd/[last_action, h, c]`; run `mj_forward` and compare both `obs` and `action` | Both `< 1e-5` | Swapped joint map, `wxyz/xyzw` quaternion swap, inverted $R$ vs. $R^\top$, or missed extra rotation/scaling contract (e.g., §2.2 Pupper case) |
| **Layer 3 · Closed-Loop Rollout Per-Tick Diff** | Starting from identical reset state, log `(obs, action, qpos, qvel)` every control tick and locate the first out-of-tolerance divergence tick **$t_{\mathrm{div}}$** | Stage-specific tol (e.g., tick-0 `obs`/`act < 1e-5`) | **$t_{\mathrm{div}} = 0$** → check reset / initial pose / hidden-state zeroing; **diverges at first foot strike** → check solver / friction / collision geoms; **exponential drift after cycles** → check PD gains, `decimation`, FIFO latency, or MuJoCo minor version |

Archived Layer 1/2 implementations in this repo include Go2 `policy_onnx.py:149-160` (`seed=0`, $\mu \pm 3\sigma$ over 256 samples), Pupper `scripts/export-pupper-web.py:51-71` (`seed=42`, 256 samples + 3 multi-yaw fixtures, archived error `1.5497e-06`), and Unitree G1 `check-simulation-models.mjs:99-112` (9 snapshots verifying `obs`/`hIn`/`cIn`/`action`, archived error `1.19e-6`).

Below is a generic **three-layer verification script skeleton** based on NumPy and ONNX Runtime (provided strictly as a workflow template; not executed locally against external training frameworks):

```python
from __future__ import annotations
import json
from pathlib import Path
from typing import Callable

import numpy as np
import onnxruntime as ort


def verify_three_layer_parity(
    onnx_path: Path,
    ref_infer_fn: Callable[[np.ndarray], np.ndarray],
    obs_mean: np.ndarray | None = None,
    obs_std: np.ndarray | None = None,
    fixtures_path: Path | None = None,
    build_obs_fn: Callable[[dict], np.ndarray] | None = None,
    ref_trace: dict[str, np.ndarray] | None = None,
    target_trace: dict[str, np.ndarray] | None = None,
    tol_static: float = 1e-5,
    tol_rollout: float = 1e-3,
    seed: int = 0,
) -> dict[str, float | int | None]:
    """Three-layer verification skeleton: static random contract -> multi-yaw fixtures -> first divergence tick t_div."""
    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    in_name = session.get_inputs()[0].name
    obs_dim = int(session.get_inputs()[0].shape[1])

    # Layer 1: Static batch=1 numerical contract (covering mean ± 3*std)
    rng = np.random.default_rng(seed)
    mu = np.zeros(obs_dim, dtype=np.float32) if obs_mean is None else np.asarray(obs_mean, dtype=np.float32)
    sd = np.ones(obs_dim, dtype=np.float32) if obs_std is None else np.asarray(obs_std, dtype=np.float32)
    samples = (mu + sd * rng.standard_normal((256, obs_dim))).astype(np.float32)
    onnx_out = np.vstack([session.run(None, {in_name: row[None, :]})[0] for row in samples])
    ref_out = np.asarray(ref_infer_fn(samples), dtype=np.float32)
    if not (np.all(np.isfinite(onnx_out)) and np.all(np.isfinite(ref_out))):
        raise ValueError("Layer 1 output contains NaN or Inf.")
    max_static_err = float(np.max(np.abs(ref_out - onnx_out)))
    if max_static_err >= tol_static:
        raise AssertionError(f"Layer 1 contract failed: max_err={max_static_err:.2e} >= {tol_static:.2e}")

    # Layer 2: Multi-yaw physics reference fixture alignment
    max_obs_err, max_act_err = 0.0, 0.0
    if fixtures_path is not None and build_obs_fn is not None:
        fixtures = json.loads(fixtures_path.read_text(encoding="utf-8"))
        for idx, fx in enumerate(fixtures):
            obs = np.asarray(build_obs_fn(fx), dtype=np.float32)
            ref_obs = np.asarray(fx["observation"], dtype=np.float32)
            ref_act = np.asarray(fx["action"], dtype=np.float32)
            obs_err = float(np.max(np.abs(obs - ref_obs)))
            act = session.run(None, {in_name: obs[None, :]})[0][0]
            act_err = float(np.max(np.abs(act - ref_act)))
            max_obs_err = max(max_obs_err, obs_err)
            max_act_err = max(max_act_err, act_err)
            if obs_err >= tol_static or act_err >= tol_static:
                raise AssertionError(
                    f"Layer 2 fixture[{idx}] mismatch: obs_err={obs_err:.2e}, act_err={act_err:.2e}"
                )

    # Layer 3: Closed-loop per-tick diff to locate first divergence tick t_div
    first_div_tick: int | None = None
    if ref_trace is not None and target_trace is not None:
        keys = ("obs", "action", "qpos", "qvel")
        steps = min(len(ref_trace["obs"]), len(target_trace["obs"]))
        for k in range(steps):
            errs = {key: float(np.max(np.abs(ref_trace[key][k] - target_trace[key][k]))) for key in keys}
            if any(v >= tol_rollout for v in errs.values()):
                first_div_tick = k
                break

    return {
        "max_static_err": max_static_err,
        "max_fixture_obs_err": max_obs_err,
        "max_fixture_act_err": max_act_err,
        "first_div_tick": first_div_tick,
    }
```

## 3. Automated Sim2Sim Acceptance Criteria \{#acceptance}

A rigorous Sim2Sim acceptance gate should never rely on a single demo clip—it should be codified into an automated regression script covering multi-directional commands and external pushes. The table below compares real CI assertions in `scripts/check-simulation.mjs` (Go2, 300 steps / 6 s per command, 1500 inferences total) and `scripts/check-simulation-models.mjs` (Pupper v3 500 steps / 10 s per command; G1/H1/H1-2 300 steps / 6 s per command):

| Test Case | Core Acceptance Criteria | Go2 WASM Thresholds (`check-simulation.mjs`) | Pupper v3 / G1 Reference Thresholds (`check-simulation-models.mjs`) |
| :--- | :--- | :--- | :--- |
| **Forward Walk** | Stable progress, no falls, no `NaN`, zero cheat forces `xfrc_applied == 0` | `vx = +0.6`: `x > 1.0 m`, `z > 0.18 m`, `R_zz > 0.80` | Pupper `vx = +0.4`: `x > 1.0 m`, `z > 0.12 m`, `R_zz > 0.86`; G1 `vx = +0.5`: `x > 1.5 m`, `R_zz > 0.95` |
| **Backward Walk** | Stable negative displacement without pitching backward | `vx = -0.3`: `x < -0.4 m`, `R_zz > 0.80` | Pupper `vx = -0.2`: `x < -0.5 m`; G1 `vx = -0.2`: `x < -0.5 m` |
| **Lateral Sidestep** | Effective lateral travel without spinning in place | `vy = +0.3`: `y > 0.3 m`, `R_zz > 0.80` | Pupper `vy = +0.2`: `y > 0.5 m`; G1 `vy = +0.2`: `y > 0.4 m` |
| **In-Place Turn** | Significant yaw quaternion change while staying upright | `wz = +0.6`: `abs(qpos[6]) > 0.30`, `R_zz > 0.80` | Pupper `wz = +0.4`: `abs(qpos[6]) > 0.30`; G1 `wz = +0.5`: `max abs(qpos[6]) > 0.40` |
| **Zero-Velocity Stand** | Stable stance, low drift, complete state zeroing after reset | `[0, 0, 0]`: horizontal drift `< 0.10 m`, `last_action` all zero | Pupper drift `< 0.25 m`; G1 drift `< 0.30 m` and `h, c` reset to all zero |
| **External Push Perturbation** | Maintain upright balance and recover locomotion after impulse | — (interactive `P` push available in [Online Simulation Lab](/simulation)) | G1 / H1 / H1-2: inject `qvel[1] += 0.55 m/s` mid-walk, recovery `R_zz > 0.90` |

Run the built-in cross-engine automated regression from the repository root (covering Go2, Pupper v3, G1, H1, H1-2, MicroDuck, and Worker communication checks):

```bash
npm run check:simulation
```

## 4. Next Steps and Related Repository Entry Points \{#next}

- **Proceed to Hardware Deployment**: After passing cross-engine verification, continue to the [Quadruped Sim2Real Engineering Deployment Guide](/docs/practices/quadruped/sim2real-guide/placeholder) for joint-zero verification, latency instrumentation, and safe bring-up, or start with the pure-CPU, zero-dependency [SysID Actuator Sandbox](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) to master inertia, damping, friction, and pure-delay identification.
- **Single-Factor Actuator Perturbation Stress-Testing**: Run [CPU Gait Search & Actuator Perturbation Stress-Testing](/docs/practices/quadruped/servo-gait-cmaes/) without a GPU to test torque-speed droop, `0/20/40 ms` delay, backlash, and battery sag.
- **End-to-End Cross-Engine Tutorials**: [Unitree Go2 MJX → Official Stack Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (currently in Chinese) · [Flamingo Isaac Lab → MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (currently in Chinese) · [Unitree G1 Sim2Sim & Browser LSTM Deployment](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese).
- **Closed-Chain & Hardware System Identification**: [Petoi Quaddle Digital Twin Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling) · [Quaddle Physical Limits & Version Notes](/docs/practices/quadruped/quaddle-mujoco/physical-limits) · [Quaddle System ID & Four-Gate Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance).
- **Sibling Track & Interactive Lab**: [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Online Simulation Lab](/simulation) (zero-setup browser playground for Go2 / Pupper v3 / G1 / Quaddle).
- **Cross-Layer Troubleshooting Overview**: [Embodied Policy Debugging and Failure Diagnosis Playbook (Sudden Sim2Real Instability, Contract Mismatches & Power/Thermal Limits)](/docs/overview/embodied-debugging-playbook#sim2real-instability).
