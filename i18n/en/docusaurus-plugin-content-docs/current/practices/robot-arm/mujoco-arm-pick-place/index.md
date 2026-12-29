---
sidebar_position: 1
title: "Getting Started with MuJoCo: Robot-Arm Modeling, IK Trajectories, and Grasp FSM"
displayed_sidebar: practicesRobotArmSidebar
description: "Build a self-contained MJCF reference model for a tabletop robot arm and parallel-jaw gripper from scratch, connecting the repository's verified DLS IK implementation, minimum-jerk quintic trajectories, a dual-criterion pick-and-place finite-state machine, and a friction-cone anti-slip tuning checklist."
---

# Getting Started with MuJoCo: Robot-Arm Modeling, IK Trajectories, and Grasp FSM

In [3. Getting Started with MuJoCo](/docs/foundations/simulation/mujoco) (currently in Chinese), we used a minimal `hello.xml` scene to drop a single box onto the floor. However, the moment you apply MuJoCo to a robot-arm pick-and-place task, four engineering hurdles appear right away: **How do you couple a two-finger gripper stably without self-collision blow-ups? How do you prevent numerical IK from exploding near singularities or overwriting the main simulation state? Why does the gripper report "closed" even though it grasped nothing? And when objects slip, bounce, or penetrate, which contact parameter should you tune first?**

This page expands the original minimal starter placeholder into a complete engineering guide connecting five core stages—**MJCF modeling → damped least squares (DLS) inverse kinematics → quintic trajectory interpolation → dual-criterion pick-and-place finite-state machine → friction-cone mechanics and troubleshooting**—cross-referenced against verified code and theory chapters in this repository.

:::note[Verification Scope Statement]
It has been verified that this repository currently **does not** contain a standalone `codes/practices/robot-arm/mujoco-arm-pick-place/` project directory (`codes/practices/robot-arm/` currently contains only `rua-mcp-sandbox/`), and the default workspace `python3` environment does not have `mujoco` or `numpy` preinstalled. Accordingly:

1. This page **does not fabricate an unexecuted project directory**, nor does it invent grasp success rates, contact force curves, simulation runtimes, or console benchmark outputs;
2. The complete tabletop arm MJCF and Python snippets provided below are **self-contained reference implementations** intended for you to save and run locally after installing `mujoco==3.7.0`;
3. All repository constants, parameters, and line numbers cited here are verified directly against the actual source files: `codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py`, `planar_3dof_ik.xml`, and `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py`.
:::

## 1. Project Positioning and Repository Cross-Reference \{#overview-and-roadmap}

Before modeling, clarify where this guide sits in the embodied AI robot-arm learning roadmap. It bridges introductory physics simulation with contact dynamics and safe execution harnesses, paving the way toward reinforcement learning, imitation learning, and real-robot deployment:

| Learning Stage | Repository Resource | Core Capability & Connection to This Page |
| :--- | :--- | :--- |
| **Physics Engine Onboarding** | [3. Getting Started with MuJoCo](/docs/foundations/simulation/mujoco) (currently in Chinese) · [3.1 MJCF Elements Reference](/docs/foundations/simulation/mjcf-element) (currently in Chinese) | Transition from a single falling box to multi-link kinematic trees, `<equality>` constraints, and `<actuator>` servos |
| **Verified Numerical IK Code** | [CS123 Chapter 3: Inverse Kinematics](/docs/practices/quadruped/cs123/inverse-kinematics) (currently in Chinese) · [IK Playground](/cs123/ik-playground) | Directly compare `mj_jacSite`, separate `ik_data` state isolation, and the DLS damping term in `ik_dls_triangle.py` |
| **Control & Contact Theory** | [4. Trajectory Tracking](/docs/foundations/controllers/trajectory-tracking) · [6. Impedance and Force Control](/docs/foundations/controllers/impedance-force-control) · [Tactile Sensing and Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) | Extend position servos and Coulomb friction cones to feedforward-feedback control, compliant impedance, and incipient slip detection |
| **Continuous-Control RL Baselines** | [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) (currently in Chinese) · [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) (currently in Chinese) | Contrast explicit IK + FSM pipelines against model-free continuous action policies |
| **Execution Safety & Dual-Criterion Verification** | [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) | Mirror `TemporalVerifier`'s anti-empty-grasp criteria (`>= 0.020 m` and `<= 0.045 m`), `UNKNOWN_STATE` isolation, and braking-distance speed caps |
| **Closed Chains & Engine Selection** | [Quaddle Chapter 1: Digital Twin & Closed-Chain Modeling](/docs/practices/quadruped/quaddle-mujoco/modeling) · [6. Modern Simulation Engine Selection Guide](/docs/foundations/simulation/gpu-simulators-and-world-models) | See how `<equality>` constraints carry over to quadruped closed-chain linkages and where MJX / Isaac Lab boundaries lie |
| **Imitation Learning & Real-Robot Stack** | [ACT Bimanual Manipulation Training](/docs/practices/vla/act) (currently in Chinese) · [ROS 2 Arm Control Guide](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [SO-101 Real-Robot Tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese) | Progress from a classical grasp FSM to Action Chunking, MoveIt 2, and serial bring-up on physical hardware |

## 2. Environment Setup and Core Simulation Loop \{#environment-and-workflow}

Consistent with [3. Getting Started with MuJoCo](/docs/foundations/simulation/mujoco) (currently in Chinese), use an isolated virtual environment pinned to `Python 3.12` and `mujoco==3.7.0` (`numpy` is installed automatically as a dependency or can be specified explicitly):

```bash
conda create -n mujoco-arm python=3.12 -y
conda activate mujoco-arm
python -m pip install --upgrade pip
pip install "mujoco==3.7.0" numpy
```

MuJoCo's minimal runtime mental model is always the same closed loop:

`MJCF string or XML file → MjModel (static structure & physics parameters) → MjData (dynamic state & contact buffers) → write control law to data.ctrl → mj_step(model, data)`

When writing pick-and-place scripts, you will typically alternate between **headless batch execution** and the **interactive passive viewer**:

| Execution Mode | Typical Entry Point | Use Case & Platform Notes |
| :--- | :--- | :--- |
| **Headless script** | Call `mujoco.mj_step(model, data)` directly | CI regression, multi-seed grasp sweeps, data logging, and headless servers |
| **Standalone model preview** | `python -m mujoco.viewer --mjcf=arm_pick_place.xml` | Quickly verify coordinate axes, joint limits, collision bitmasks, and initial poses after editing MJCF |
| **Script-driven passive viewer** | `with mujoco.viewer.launch_passive(model, data) as viewer:` | Run IK/FSM in Python while calling `viewer.sync()` to inspect contacts and trajectories; **on macOS, if GUI main-thread/GLFW restrictions apply, run with `mjpython script.py`** |

The core `MjData` fields and functions used most frequently by the pick-and-place FSM and IK solver are:

| Field / Function | Physical Meaning | Typical Role in Pick-and-Place |
| :--- | :--- | :--- |
| `data.qpos` / `data.qvel` | Generalized coordinates and generalized velocities (including 7-D pose and 6-D velocity for a `freejoint`) | Read joint angles, gripper slide travel, and the cube's free-body state |
| `data.ctrl` | Actuator control input array | Send joint position setpoints (`<position>` servo) or torques (`<motor>`) |
| `data.site_xpos[site_id]` | 3D world-frame position of a site marker | Read real-time `ee_site` grasp-center position to compute Cartesian tracking error |
| `data.contact` / `data.ncon` | Active contact list and count for the current step | Check whether finger pads actually contact the cube, graze the table, or penetrate |
| `mj_forward(model, ik_data)` | Evaluates forward kinematics and derived quantities without advancing time | Safely compute FK and Jacobians on a **separate** `ik_data` instance |
| `mj_step(model, data)` | Advances physics by one `model.opt.timestep` | Solve constraints and integrate dynamics in the main simulation loop |

## 3. MJCF Robot Arm and Parallel-Jaw Gripper Modeling \{#mjcf-arm-and-gripper}

### 3.1 Self-Contained Tabletop Arm & Parallel-Jaw Gripper Reference Model \{#mjcf-reference-model}

The reference MJCF below (saveable as `arm_pick_place.xml`) defines a **mesh-free** 4-DoF tabletop robot arm + symmetric two-finger parallel-jaw gripper + free cube + target placement zone. Its design deliberately enforces five engineering best practices:

1. **Collision bitmask separation (`contype` / `conaffinity`)**: MuJoCo generates a contact whenever `(a.contype & b.conaffinity) != 0` or `(b.contype & a.conaffinity) != 0`. Here `table` uses `1 / 6` (bit 0, colliding only with the cube and finger pads), `cube` uses `2 / 7` (bit 1, colliding with the table, finger pads, and any other cubes), and `finger_pad` uses `4 / 3` (bit 2, colliding with the table and cube while **preventing left/right pad self-collision**). Arm links and the visual target marker use `0 / 0` (in production robot models, retain simplified capsule colliders on links and exclude adjacent pairs via `<contact><exclude>`).
2. **Joint `armature` and `damping`**: Adding small reflected rotor inertia (`armature`) and viscous `damping` to lightweight links and sliding fingers dramatically improves the numerical conditioning of explicit position servos and contact transients.
3. **Synchronized parallel-jaw coupling**: The left and right fingers slide symmetrically along local `+Y` and `-Y`. An `<equality><joint joint1="gripper_left" joint2="gripper_right" polycoef="0 1 0 0 0"/>` constraint enforces `q_left = q_right`, allowing a single actuator to drive symmetric opening and closing (production models such as Robotiq or Panda grippers in `mujoco_menagerie` often achieve the same single-actuator coupling with `<tendon><fixed>`).
4. **Explicit geometric clearance**: The cube has half-extent `0.025 m` (full width `0.050 m`). The inner gap between finger pads is `0.004 m` at `q = 0` and opens to `0.094 m` at `q = 0.045 m` (leaving generous approach clearance). When the wrist points vertically downward (`j2 + j3 + j4 = π/2`) and `ee_site` sits at the cube center height `z = 0.025 m`, the bottom edge of each pad (`size_x = 0.020 m`) sits at `z = 0.005 m`, enveloping the cube body while keeping a `5 mm` safety clearance above the table.
5. **Elliptic friction cone & implicit position servos**: `<option cone="elliptic" impratio="10" timestep="0.002"/>` decouples tangential and normal constraint impedance to resist creep slip; the `kv` damping attribute inside `<position>` applies to MuJoCo 3.1+ (for earlier releases, move damping onto the `<joint>` element).

```xml title="arm_pick_place.xml (self-contained reference model; not compiled or run in the workspace's default environment)"
<mujoco model="desktop_arm_pick_place">
  <compiler angle="radian" autolimits="true"/>
  <option gravity="0 0 -9.81" timestep="0.002" integrator="implicitfast"
          cone="elliptic" impratio="10"/>

  <default>
    <joint damping="0.3" armature="0.02"/>
    <geom condim="4" friction="1.0 0.005 0.0001"
          solref="0.006 1" solimp="0.95 0.99 0.001 0.5 2"/>
    <default class="arm_visual">
      <geom contype="0" conaffinity="0" rgba="0.24 0.34 0.48 1"/>
    </default>
    <default class="finger_pad">
      <geom type="box" contype="4" conaffinity="3"
            condim="6" friction="1.2 0.02 0.001"
            solref="0.005 1" solimp="0.95 0.995 0.001 0.5 2"
            rgba="0.85 0.42 0.16 1"/>
    </default>
  </default>

  <worldbody>
    <light pos="0.6 -0.6 1.5" dir="-0.3 0.3 -1" diffuse="0.8 0.8 0.8"/>

    <!-- Worktable: contype=1, conaffinity=6 (collides with cube bit1 and finger_pad bit2) -->
    <geom name="table" type="plane" pos="0 0 0" size="1.0 1.0 0.05"
          contype="1" conaffinity="6" friction="0.8 0.005 0.0001"
          rgba="0.88 0.90 0.92 1"/>

    <!-- Target placement zone (visual marker only, no collision) -->
    <geom name="target_zone" type="cylinder" pos="0.36 0.22 0.001"
          size="0.055 0.001" contype="0" conaffinity="0"
          rgba="0.18 0.68 0.38 0.35"/>

    <!-- Robot arm base -->
    <body name="base_link" pos="0 0 0">
      <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.12"
            size="0.06" rgba="0.18 0.22 0.28 1"/>

      <!-- J1: base yaw (rotation around +Z) -->
      <body name="shoulder_base" pos="0 0 0.12">
        <inertial pos="0 0 0.03" mass="0.8" diaginertia="0.002 0.002 0.002"/>
        <joint name="j1_yaw" type="hinge" axis="0 0 1" range="-2.6 2.6"/>
        <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.06" size="0.045"/>

        <!-- J2: shoulder pitch (around +Y; positive angle pitches +X link toward -Z) -->
        <body name="upper_arm" pos="0 0 0.06">
          <inertial pos="0.14 0 0" mass="0.6" diaginertia="0.001 0.005 0.005"/>
          <joint name="j2_shoulder" type="hinge" axis="0 1 0" range="-1.2 1.8"/>
          <geom class="arm_visual" type="capsule" fromto="0 0 0 0.28 0 0" size="0.024"/>

          <!-- J3: elbow pitch -->
          <body name="forearm" pos="0.28 0 0">
            <inertial pos="0.13 0 0" mass="0.45" diaginertia="0.0008 0.0035 0.0035"/>
            <joint name="j3_elbow" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
            <geom class="arm_visual" type="capsule" fromto="0 0 0 0.26 0 0" size="0.020"/>

            <!-- J4: wrist pitch (when j2 + j3 + j4 = pi/2, local +X points straight along world -Z) -->
            <body name="wrist" pos="0.26 0 0">
              <inertial pos="0.04 0 0" mass="0.22" diaginertia="0.0004 0.0004 0.0004"/>
              <joint name="j4_wrist_pitch" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
              <geom class="arm_visual" type="box" pos="0.03 0 0"
                    size="0.015 0.055 0.015" rgba="0.32 0.36 0.42 1"/>

              <!-- Grasp center site (0.11 m from wrist joint, read by IK and FSM) -->
              <site name="ee_site" pos="0.11 0 0" size="0.008" rgba="0.95 0.2 0.2 0.8"/>

              <!-- Left finger: opens along local +Y; inner surface at y=+0.002 m when q=0 -->
              <body name="left_finger" pos="0.08 0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_left" type="slide" axis="0 1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="left_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>

              <!-- Right finger: opens along local -Y; inner surface at y=-0.002 m when q=0 -->
              <body name="right_finger" pos="0.08 -0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_right" type="slide" axis="0 -1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="right_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>
            </body>
          </body>
        </body>
      </body>
    </body>

    <!-- Free target cube (width 0.050 m, mass 0.05 kg): contype=2, conaffinity=7 -->
    <body name="cube" pos="0.42 0.0 0.025">
      <freejoint name="cube_free"/>
      <geom name="cube_geom" type="box" size="0.025 0.025 0.025" mass="0.05"
            contype="2" conaffinity="7" condim="4"
            friction="1.0 0.008 0.0005" rgba="0.18 0.50 0.88 1"/>
    </body>
  </worldbody>

  <!-- Parallel-jaw equality coupling: enforce gripper_left == gripper_right -->
  <equality>
    <joint name="gripper_sync" joint1="gripper_left" joint2="gripper_right"
           polycoef="0 1 0 0 0" solref="0.004 1"/>
  </equality>

  <!-- Position servo actuators (MuJoCo 3.1+ supports kv directly inside position) -->
  <actuator>
    <position name="act_j1" joint="j1_yaw"         kp="80"  kv="8"  ctrlrange="-2.6 2.6" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j2" joint="j2_shoulder"    kp="120" kv="12" ctrlrange="-1.2 1.8" forcelimited="true" forcerange="-25 25"/>
    <position name="act_j3" joint="j3_elbow"       kp="100" kv="10" ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j4" joint="j4_wrist_pitch" kp="60"  kv="6"  ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-12 12"/>
    <position name="act_gripper" joint="gripper_left" kp="300" kv="15" ctrlrange="0 0.045" forcelimited="true" forcerange="-25 25"/>
  </actuator>
</mujoco>
```

### 3.2 Contact & Solver Parameter Quick Reference \{#mjcf-contact-parameters}

Whether a grasp holds firmly or exhibits micro-slip, jitter, or interpenetration is governed largely by contact attributes under `<option>`, `<geom>`, and `<pair>`. Keep the `friction` dimensionality of `<geom>` (3 values) distinct from `<pair>` (5 values):

| Tag | Attribute | Typical Default / Format | Physical Meaning & Grasp Tuning Guidance |
| :--- | :--- | :--- | :--- |
| `<option>` | `cone` | `"pyramidal"` | Friction cone approximation: `pyramidal` is fast but couples normal and tangential forces; **`"elliptic"`** is recommended for grasping to reproduce an isotropic Coulomb cone |
| `<option>` | `impratio` | `1` | Ratio of tangential to normal impedance under an elliptic cone; raising this to `5–20` suppresses creep slip without inflating $\mu$ artificially |
| `<option>` | `noslip_iterations` | `0` (disabled) | Post-processing no-slip solver iterations; try `1–3` if static holds still drift slowly (slightly compromises inverse dynamics cleanliness) |
| `<option>` | `timestep` | `0.002` (s) | Simulation timestep; lower to `0.001` or `0.0005` if high-speed gripper impacts or very light objects diverge |
| `<geom>` | `condim` | `3` | Contact dimensionality: `1` frictionless, `3` sliding, `4` sliding + torsional (**minimum to stop spin between fingers**), `6` adds rolling friction |
| `<geom>` | `friction` | `"1 0.005 0.0001"` (3 values) | **`slide torsional rolling`**; two colliding geoms combine component-wise by taking the elementwise `max` by default |
| `<pair>` | `friction` | `"1 1 0.005 0.0001 0.0001"` (5 values) | **`tan1 tan2 spin roll1 roll2`**; explicitly overrides a specific geom pair and supports anisotropic friction |
| `<geom>` / `<pair>` | `solref` | `"0.02 1"` (`timeconst dampratio`) | Contact solver reference acceleration parameters (time constant and damping ratio); smaller `timeconst` makes contacts stiffer but requires a smaller timestep (keep at least `2 * timestep`) |
| `<geom>` / `<pair>` | `solimp` | `"0.9 0.95 0.001 0.5 2"` (5 values) | Impedance (`solimp`) parameters `d0 dwidth width midpoint power`; raising `d0`/`dwidth` (e.g. `0.95 0.99`) reduces soft sinking and penetration |
| `<geom>` / `<pair>` | `margin` / `gap` | `0` / `0` | Distance thresholds activating and sustaining contact detection ahead of geometric touch; `gap` creates a buffer band useful for planners or penetration debugging |

## 4. Damped Least Squares (DLS) IK and Smooth Trajectory Planning \{#dls-ik-and-trajectory}

### 4.1 Mathematical Form and Engineering Constraints of DLS IK \{#dls-ik-math}

Given current joint angles $\mathbf{q} \in \mathbb{R}^n$, forward-kinematics end-effector position $\mathbf{p}(\mathbf{q})$ (optionally stacked with orientation/pitch error), and task-space target $\mathbf{p}_{\text{des}}$, define the residual $\mathbf{e} = \mathbf{p}_{\text{des}} - \mathbf{p}(\mathbf{q})$. Near an outstretched singular configuration, the smallest singular value of the Jacobian $\mathbf{J}(\mathbf{q})$ approaches zero, causing an undamped pseudoinverse to emit explosive joint steps. **Damped Least Squares (DLS / Levenberg–Marquardt)** introduces a regularization term $\lambda^2 \mathbf{I}$ to suppress ill-conditioned amplification along singular directions:

$$
\begin{equation}\label{eq:dls-ik-step}
\Delta \mathbf{q} = \mathbf{J}^\top \bigl(\mathbf{J}\mathbf{J}^\top + \lambda^2 \mathbf{I}\bigr)^{-1} \mathbf{e},
\qquad
\mathbf{q}_{k+1} = \operatorname{clip}\!\bigl(\mathbf{q}_k + \alpha \,\Delta \mathbf{q},\; \mathbf{q}_{\min},\; \mathbf{q}_{\max}\bigr)
\end{equation}
$$

| Symbol | Meaning & Engineering Trade-Off |
| :--- | :--- |
| $\mathbf{J}(\mathbf{q}) \in \mathbb{R}^{m \times n}$ | Geometric Jacobian evaluated via `mujoco.mj_jacSite` (task dimension $m$ × joint velocity dimension $n$) |
| $\lambda > 0$ | Damping factor: too small a `lam` causes violent whipping near singularities; too large a `lam` slows convergence and leaves steady-state error |
| $\alpha \in (0, 1]$ | Step-size scaling factor paired with per-iteration joint limit clipping `clip(...)` to prevent linearized overshoot |
| $\mathbf{q}_{\min}, \mathbf{q}_{\max}$ | Physical joint lower and upper bounds from `model.jnt_range` |

:::warning[IK Must Use a Separate `ik_data = mujoco.MjData(model)`]
Every inner iteration tests a candidate $\mathbf{q}_k$ by calling `mujoco.mj_forward(model, ik_data)`. If you reuse the main simulation loop's `data`, `data.qpos` is **overwritten instantaneously** by IK trial guesses—causing physical bodies to teleport and making the PD controller see zero position error. Always allocate a dedicated `ik_data = mujoco.MjData(model)` during initialization.
:::

### 4.2 Comparison with the Verified Repository DLS IK Implementation \{#dls-ik-repo-comparison}

This repository's [CS123 Chapter 3: Inverse Kinematics](/docs/practices/quadruped/cs123/inverse-kinematics) (currently in Chinese) already ships a verified DLS IK script—`codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py` alongside `planar_3dof_ik.xml`. The table below aligns our 4-DoF tabletop arm design item by item with that implementation:

| Dimension | Verified Repo Files (`ik_dls_triangle.py` + `planar_3dof_ik.xml`) | This Page's Tabletop Arm Reference (`arm_pick_place.xml`) |
| :--- | :--- | :--- |
| **Model & Timestep** | `planar_3dof_ik.xml`: `gravity="0 0 0"`, `timestep="0.002"`, 3-joint planar arm, `end_site` | `arm_pick_place.xml`: `gravity="0 0 -9.81"`, `timestep="0.002"`, `cone="elliptic"`, `impratio="10"`, `ee_site` |
| **State Isolation** | Line 76 `ik_data = mujoco.MjData(model)`; lines 21/28 call `mj_forward` on `ik_data` | Reuses the exact same isolation pattern, adding `qpos_idx` / `dof_idx` indexing to coexist with `cube_free` |
| **Jacobian API** | Line 32 `mujoco.mj_jacSite(model, ik_data, jacp, jacr, end_id)`, slicing `jacp[:2, :3]` | Calls `mj_jacSite` identically, slicing `jacp[:, dof_idx]` and stacking a vertical wrist-pitch row (`j2 + j3 + j4 = π/2`) |
| **DLS Defaults** | Line 36 `lam=0.05`, `step=0.3`, `tol=1e-4`, `max_iter=200` (solved via `np.linalg.solve`) | Keeps `np.linalg.solve` (avoiding explicit matrix inversion) and adds `np.clip(q, q_low, q_high)` joint clamping |
| **Low-Level Actuation** | `<motor>` actuators with `ctrlrange="-4 4"`; lines 86/100–101 compute manual PD (`Kp=60.0`, `Kd=2.0`, `np.clip(tau, -4.0, 4.0)`) | Built-in `<position>` servos (`kp`/`kv` and `forcerange`), receiving target joint angles directly for implicit damped integration |

### 4.3 Minimum-Jerk Quintic Trajectory & Reference Loop Snippet \{#quintic-trajectory-and-code}

In a pick-and-place sequence, stepping the setpoint discontinuously from "above pre-grasp" to "contact descent" and then to "place" creates instantaneous jumps in velocity and acceleration—easily knocking the cube away or exciting gripper oscillation (see [4. Trajectory Tracking](/docs/foundations/controllers/trajectory-tracking) for control theory). Standard practice applies **minimum-jerk quintic scaling** over normalized time $\tau = \operatorname{clip}\!\bigl((t - t_0)/T,\, 0,\, 1\bigr)$:

$$
\begin{equation}\label{eq:quintic-scaling}
s(\tau) = 10\tau^3 - 15\tau^4 + 6\tau^5,
\qquad
\mathbf{p}_{\text{des}}(t) = \mathbf{p}_0 + s(\tau)\,(\mathbf{p}_1 - \mathbf{p}_0)
\end{equation}
$$

Equation $\eqref{eq:quintic-scaling}$ satisfies $s(0)=0, s(1)=1$ with zero boundary velocity $s'(0)=s'(1)=0$ and zero boundary acceleration $s''(0)=s''(1)=0$, yielding smooth starts and stops across every waypoint (pre-grasp, descend, lift, transit, and place).

```python title="pick_place_ref.py (self-contained reference implementation; install mujoco==3.7.0 and numpy locally to run)"
from enum import Enum, auto
import mujoco
import numpy as np

ARM_JOINTS = ["j1_yaw", "j2_shoulder", "j3_elbow", "j4_wrist_pitch"]


def quintic_blend(p0: np.ndarray, p1: np.ndarray, tau: float) -> np.ndarray:
    """Eq. (eq:quintic-scaling): quintic interpolation with zero start/end velocity and acceleration."""
    u = float(np.clip(tau, 0.0, 1.0))
    s = 10.0 * u**3 - 15.0 * u**4 + 6.0 * u**5
    return p0 + s * (p1 - p0)


def solve_dls_ik(
    model: mujoco.MjModel,
    ik_data: mujoco.MjData,
    ee_id: int,
    qpos_idx: list[int],
    dof_idx: list[int],
    q_low: np.ndarray,
    q_high: np.ndarray,
    q_init: np.ndarray,
    p_target: np.ndarray,
    target_pitch: float = np.pi / 2.0,
    w_pitch: float = 0.25,
    lam: float = 0.05,
    step: float = 0.3,
    tol: float = 1e-4,
    max_iter: int = 200,
) -> tuple[np.ndarray, float, int]:
    """Run joint-limited DLS IK on a separate ik_data instance (aligned with cs123/ik_dls_triangle.py)."""
    q = np.clip(q_init.copy(), q_low, q_high)
    jacp = np.zeros((3, model.nv))
    jacr = np.zeros((3, model.nv))
    pitch_row = np.array([[0.0, w_pitch, w_pitch, w_pitch]])

    for k in range(max_iter):
        ik_data.qpos[qpos_idx] = q
        mujoco.mj_forward(model, ik_data)
        p_now = ik_data.site_xpos[ee_id]
        e_pos = p_target - p_now
        e_pitch = w_pitch * (target_pitch - (q[1] + q[2] + q[3]))
        err = np.concatenate([e_pos, [e_pitch]])
        err_norm = float(np.linalg.norm(err))
        if err_norm < tol:
            return q, err_norm, k

        mujoco.mj_jacSite(model, ik_data, jacp, jacr, ee_id)
        J = np.vstack([jacp[:, dof_idx], pitch_row])
        JJt = J @ J.T
        dq = J.T @ np.linalg.solve(JJt + (lam ** 2) * np.eye(JJt.shape[0]), err)
        q = np.clip(q + step * dq, q_low, q_high)

    return q, err_norm, max_iter


class PickState(Enum):
    IDLE = auto()
    PRE_GRASP = auto()
    DESCEND = auto()
    CLOSE_GRASP = auto()
    VERIFY_GRASP = auto()
    LIFT = auto()
    MOVE_ABOVE_PLACE = auto()
    LOWER_PLACE = auto()
    RELEASE = auto()
    RETRACT = auto()
    RETRY_OPEN = auto()
    DONE = auto()
    SAFE_ABORT = auto()


def is_grasp_verified(
    gap_m: float,
    ee_pos: np.ndarray,
    obj_pos_est: np.ndarray,
    min_gap_m: float = 0.020,
    max_gap_m: float = 0.070,
    max_obj_dist_m: float = 0.045,
) -> bool:
    """Dual-criterion anti-empty-grasp check: jaws must not close on air, and the object must follow the end-effector."""
    obj_dist = float(np.linalg.norm(ee_pos - obj_pos_est))
    return (min_gap_m <= gap_m <= max_gap_m) and (obj_dist <= max_obj_dist_m)
```

:::tip[Two Details When Integrating the Reference Helpers into Your Main Loop]
1. Warm-start `q_init` using the previous step's IK solution (matching lines 91–97 of `ik_dls_triangle.py`) to accelerate convergence and avoid branch flipping between multiple IK solutions.
2. In a full pick-and-place loop, `obj_pos_est` may temporarily read `data.body("cube").xpos` while prototyping FSM transitions in simulation, but keep that interface decoupled from perception—otherwise, when migrating to vision/tactile sensing or real hardware, it is easy to mistake privileged ground-truth access for genuine grasp robustness.
:::

## 5. Pick-and-Place Finite-State Machine (FSM) and Anti-Empty-Grasp Verification \{#pick-place-fsm}

### 5.1 Complete State Transition Graph \{#fsm-diagram}

Writing an open-loop schedule such as "open at 1 s, descend at 2 s, close at 3 s" frequently produces "air transfers" in real contact simulation due to slip, tracking lag, or slight pose offsets. Production practice orchestrates the skill using a **finite-state machine (FSM)** equipped with dwell timers, timeout budgets, and rollback transitions:

```mermaid
flowchart TD
    IDLE["IDLE: Initialize arm pose and open gripper fully"] --> PRE_GRASP["PRE_GRASP: Move directly above cube"]
    PRE_GRASP -->|"Pose reached and settled"| DESCEND["DESCEND: Slow quintic descent to grasp center"]
    DESCEND -->|"z target reached"| CLOSE_GRASP["CLOSE_GRASP: Close jaws and dwell to build contact force"]
    CLOSE_GRASP -->|"Dwell complete or force settled"| VERIFY_GRASP{"VERIFY_GRASP: Dual-criterion anti-empty-grasp check"}
    VERIFY_GRASP -->|"Valid gap and object tracking"| LIFT["LIFT: Vertical lift to safe clearance"]
    VERIFY_GRASP -->|"Empty grasp or excessive offset"| RETRY_OPEN["RETRY_OPEN: Open jaws, retract, and increment retry counter"]
    RETRY_OPEN -->|"Retries within budget"| PRE_GRASP
    RETRY_OPEN -->|"Retry budget exhausted"| SAFE_ABORT["SAFE_ABORT: Halt motion and report failure"]
    LIFT -->|"Lift complete without slip"| MOVE_ABOVE_PLACE["MOVE_ABOVE_PLACE: Transit above target zone"]
    MOVE_ABOVE_PLACE -->|"Above target"| LOWER_PLACE["LOWER_PLACE: Smooth descent to place height"]
    LOWER_PLACE -->|"Table clearance reached"| RELEASE["RELEASE: Open jaws and dwell to release"]
    RELEASE -->|"Pads separated"| RETRACT["RETRACT: Vertical retract to safe height"]
    RETRACT -->|"Retract complete"| DONE["DONE: Task complete"]
    PRE_GRASP -.->|"Timeout / IK failed to converge"| SAFE_ABORT
    DESCEND -.->|"Timeout / unexpected collision"| SAFE_ABORT
    MOVE_ABOVE_PLACE -.->|"Mid-transit slip"| RETRY_OPEN
```

### 5.2 Per-State Control Policy, Dwell/Timeouts, and Dual-Criterion Verification \{#fsm-state-table}

For `arm_pick_place.xml` above (cube at `(0.42, 0.0, 0.025)` m, target zone at `(0.36, 0.22, 0.001)` m), recommended stage boundaries are summarized below (exact dwell times and tolerances must be calibrated in your local target environment):

| State | End-Effector Target (m) | Gripper Command `act_gripper` | Transition / Dwell Criteria & Fault Protection |
| :--- | :--- | :--- | :--- |
| `IDLE` | Initial safe hover pose | `0.045` (fully open) | Confirm joint states have no NaNs and jaws are open; jump to `SAFE_ABORT` if initial pose collides |
| `PRE_GRASP` | `(0.42, 0.0, 0.140)` | `0.045` (stay open) | Quintic trajectory finished and EE error `< 0.010 m`; enforce stage timeout against IK stalling |
| `DESCEND` | `(0.42, 0.0, 0.025)` | `0.045` | Approach noticeably slower to limit contact impact and avoid punting the cube |
| `CLOSE_GRASP` | Hold `(0.42, 0.0, 0.025)` | `0.000` (close & clamp) | Hold closed and dwell so spring-damper contact pressure builds and slip decays |
| `VERIFY_GRASP` | Hover or micro-lift `+0.01 m` | `0.000` | **Dual-criterion check** (see below); route failures to `RETRY_OPEN` instead of carrying air |
| `LIFT` | `(0.42, 0.0, 0.160)` | `0.000` | Continuously monitor object-to-EE distance during vertical lift to catch mid-lift slip |
| `MOVE_ABOVE_PLACE` | `(0.36, 0.22, 0.160)` | `0.000` | Cap peak acceleration (see Section 6 friction-cone bounds) to prevent swinging the cube loose |
| `LOWER_PLACE` | `(0.36, 0.22, 0.028)` | `0.000` | Stop `2–3 mm` above nominal table contact for a gentle drop, avoiding bounce |
| `RELEASE` | Hold `(0.36, 0.22, 0.028)` | `0.045` | Dwell until both finger pads clear the cube sides before lifting |
| `RETRACT` | `(0.36, 0.22, 0.160)` | `0.045` | Retract vertically so the jaws do not sweep the placed cube over; enter `DONE` on arrival |

**Why is dual-criterion anti-empty-grasp verification mandatory?**

Checking only `ctrl == 0.0` or "finger velocity has settled to zero" produces false positives: if the cube is nudged slightly off-center, the jaws close cleanly all the way to the empty limit `gap ≈ 0.004 m`. This matches the exact lesson in the repository's [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)—in `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py:27-28` and `244-250`, the independent dual-frame `TemporalVerifier` enforces both:

- `gripper_width_m >= GRIPPER_OBJECT_MIN_WIDTH_M` (`0.020 m`): confirms a physical object is held between the jaws rather than empty closure;
- `vec3_dist(ee_pos_est, obj_pos_est) <= OBJECT_NEAR_EE_MAX_M` (`0.045 m`): confirms the object is moving with the end-effector rather than dropped on the table.

For `arm_pick_place.xml`, the clear inner jaw gap is `gap = 0.004 + data.qpos[left_adr] + data.qpos[right_adr]`. Because a `0.050 m` cube yields `gap ≈ 0.050 m`, the reference helper `is_grasp_verified()` enforces `0.020 <= gap <= 0.070` together with the `<= 0.045 m` distance threshold. In distributed or asynchronous architectures, if an **irreversible contact** action such as grasping hits an RPC timeout, the runtime must enter `UNKNOWN_STATE` for read-only re-observation before deciding next steps—never blindly re-issuing `grasp` and knocking an already-held object loose.

## 6. Friction-Cone Anti-Slip Mechanics and Tuning Checklist \{#friction-cone-and-tuning}

### 6.1 Friction-Cone Constraint and Minimum Normal Grasp Force \{#friction-cone-math}

At a 3D contact point with normal force $f_n \ge 0$, orthogonal tangential friction components $(f_{t1}, f_{t2})$, and static friction coefficient $\mu_s$, the necessary and sufficient condition for no tangential slip is that the tangential force vector stays inside the **Coulomb / elliptic friction cone** (compare with deformation-based incipient slip detection in [Tactile Sensing and Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation)):

$$
\begin{equation}\label{eq:coulomb-friction-cone}
\sqrt{f_{t1}^2 + f_{t2}^2} \le \mu_s f_n
\end{equation}
$$

For a cube of mass $m$ held by a **symmetric two-finger parallel-jaw gripper**, if each finger supplies an equal normal force $F_n$ while accelerating upward at peak acceleration $a_{\max}$ (or an equivalent combined inertial load), the combined static friction across both pads must overcome gravity and inertia with safety factor $\gamma > 1$. Substituting into Eq. $\eqref{eq:coulomb-friction-cone}$ gives the minimum per-finger normal force estimate:

$$
\begin{equation}\label{eq:min-grasp-force}
2 \mu_s F_n \ge \gamma m (g + a_{\max})
\;\Longrightarrow\;
F_n \ge \gamma \frac{m (g + a_{\max})}{2 \mu_s}
\end{equation}
$$

Performing a back-of-the-envelope design check with this page's reference parameters (not measured outputs): taking $m = 0.05\text{ kg}$, $g = 9.81\text{ m/s}^2$, $a_{\max} = 2.0\text{ m/s}^2$, a conservative $\mu_s = 1.0$ (from `cube_geom`; combining via default elementwise `max` with the pad's `1.2` gives an even higher effective value), and safety factor $\gamma = 2.0$, Eq. $\eqref{eq:min-grasp-force}$ requires roughly $0.59\text{ N}$ of normal force per finger. Meanwhile, in `arm_pick_place.xml`, `act_gripper` has `kp = 300 N/m`; when clamping a `0.050 m` cube (`q_left ≈ 0.023 m` with `ctrl = 0.0`), the proportional term alone generates roughly $6.9\text{ N}$ of actuator pull (well within `forcerange = 25 N`). By virtual work under quasi-static equilibrium of the symmetric `<equality>` coupling, splitting that pull across the two fingers yields roughly $3.45\text{ N}$ per pad—leaving ample anti-slip margin over the $0.59\text{ N}$ requirement.

:::note[Why Torsional Friction (`condim=4/6`) Matters Just as Much]
Eq. $\eqref{eq:min-grasp-force}$ covers pure translational lifting through the center of mass. In real grasps, any offset between the grasp line and the cube's center of mass creates a gravitational torque about the contact normal. If `condim` remains at `3` (zero torsional friction), the cube will spin freely around the contact normal and drop out. Always configure finger-pad geoms with at least `condim="4"` and non-zero torsional friction (this reference model sets `condim="6"`).
:::

### 6.2 Seven Common Failure Modes and Step-by-Step Tuning Order \{#failure-modes-and-tuning}

When a grasp is unstable, **never start by cranking `friction` to `10` or multiplying `kp` by 10x**. Tune strictly from the bottom up in this sequence:

**`timestep` & mass/inertia ratios → `cone` / `impratio` / `condim` → `friction` → `solref` / `solimp` / `noslip_iterations` → trajectory acceleration & servo `kp`/`kv`**

| Failure Symptom | Likely Root Cause | Targeted Diagnosis & Fix |
| :--- | :--- | :--- |
| **1. Cube slips slowly during `LIFT`** | `pyramidal` cone coupling softens tangential hold, insufficient normal force, or low tangential friction | Verify `cone="elliptic"` and `impratio="10"`, check `kp` and `forcerange` against Eq. $\eqref{eq:min-grasp-force}$, then modestly raise pad `friction` or set `noslip_iterations="1..3"` |
| **2. High-speed bounce or high-frequency chatter on contact** | Timestep too large, `solref` too stiff, or extreme mass ratio | Reduce `timestep` to `0.001`, keep `solref[0] >= 2 * timestep` with damping ratio `>= 1.0`, and slow down `DESCEND` |
| **3. Soft sinking / cube penetrates pads or table** | Low `solimp` impedance, insufficient `margin`, or grip force far exceeding contact stiffness | Raise `solimp` to `"0.95 0.995 0.001 0.5 2"`, decrease `solref[0]` (paired with a smaller timestep), and check whether `forcerange` is excessive |
| **4. Cube twists or tilts between the two fingers** | `condim="3"` lacks torsional friction or grasp points miss the center of mass | Switch pads to `condim="4"` or `"6"`, raise the 2nd component (`torsional`) of 3-tuple `friction`, and re-center the grasp target |
| **5. Cube explodes on jaw closure or model goes `NaN`** | Left/right pads collide with each other, missing `armature`, or pads spawn embedded in cube | Verify `contype`/`conaffinity` (pads must never collide with each other), add `armature`/`damping` to fingers, and check `DESCEND` clearance |
| **6. IK twitches near full extension or workspace edges** | Target nears singular configuration or workspace boundary, `lam` too small, or no warm-start | Increase `lam` (e.g. `0.05 → 0.1`), clamp `step` and per-step delta, and always warm-start from the previous step's solution (see [CS123 Chapter 3](/docs/practices/quadruped/cs123/inverse-kinematics) (currently in Chinese)) |
| **7. Controller error stays 0 or objects teleport** | FK / Jacobian evaluation mutates the main simulation `data` | Isolate a dedicated `ik_data = mujoco.MjData(model)` strictly for `mj_forward` and `mj_jacSite` |

## 7. Related Reading and Official References \{#references-and-next}

### On-Site Learning Roadmap \{#related-reading}

- [3. Getting Started with MuJoCo](/docs/foundations/simulation/mujoco) (currently in Chinese) and [3.1 MJCF Elements Reference](/docs/foundations/simulation/mjcf-element) (currently in Chinese) — Zero-to-one setup and XML tag reference
- [CS123 Chapter 3: Inverse Kinematics](/docs/practices/quadruped/cs123/inverse-kinematics) (currently in Chinese) and [Interactive IK Playground](/cs123/ik-playground) — Inspect how damping `lam` behaves near singularities directly in the browser
- [4. Trajectory Tracking](/docs/foundations/controllers/trajectory-tracking) and [6. Impedance and Force Control](/docs/foundations/controllers/impedance-force-control) — Move from pure position tracking to feedforward dynamics and compliant force control
- [Tactile Sensing and Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) — Bridge rigid-body friction cones with optical tactile sensors and closed-loop slip suppression
- [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) (currently in Chinese) and [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) (currently in Chinese) — Continuous-control RL baselines for MuJoCo robot arms
- [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) — Dual-frame `TemporalVerifier`, braking-distance speed caps, and `UNKNOWN_STATE` fault self-recovery
- [ACT Bimanual Manipulation Training](/docs/practices/vla/act) (currently in Chinese) · [Embodied Data Flywheel & Open Benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) · [ROS 2 Arm Control Guide](/docs/practices/robot-arm/ros2-arm-control/placeholder)
- [Back to Robot Arm Series Overview](/docs/practices/robot-arm/placeholder)

### Official Documentation & Standard Model Zoo \{#official-references}

- [MuJoCo Documentation · Overview](https://mujoco.readthedocs.io/en/stable/overview.html)
- [MuJoCo Documentation · MJCF XML Reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html)
- [MuJoCo Documentation · Modeling Overview](https://mujoco.readthedocs.io/en/stable/modeling.html)
- [MuJoCo Documentation · Python Bindings](https://mujoco.readthedocs.io/en/stable/python.html)
- [MuJoCo Official GitHub Repository](https://github.com/google-deepmind/mujoco) and [Releases](https://github.com/google-deepmind/mujoco/releases)
- [`mujoco_menagerie` · Official Standard Robot Model Collection (including arms and grippers)](https://github.com/google-deepmind/mujoco_menagerie)
