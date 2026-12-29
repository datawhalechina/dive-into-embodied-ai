---
title: "Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "Engineering guide bridging low-frequency RUA / VLM semantic planning, deterministic Behavior Trees and a Robot Harness execution shell, and high-frequency humanoid whole-body skills/WBC: dual-timescale formalization, skill contracts and seamless transitions, four-tier safety fallbacks, nine-class self-recovery matrix, and verification boundaries."
---

# Bipedal and Humanoid High-Level Task Planning: Agentic Long-Horizon Skill Orchestration and Fault Recovery

Reinforcement learning locomotion lets a biped or humanoid walk steadily, absorb external pushes, and even stand back up from prone or supine poses under a dedicated recovery policy—yet it has no notion of multi-step semantic tasks such as *"walk to the table, confirm where the red cup is, bend down to pick it up, and place it on the tray; if a slip or push knocks you down mid-way, stand up autonomously, re-observe, and resume."* Once tasks stretch across sequential physical interactions, wiring a large language model directly to `walk()` or joint targets quickly exposes three systemic failure modes: **slow reasoning blocking fast-loop balance, duplicate execution or false completion caused by missing contract checks and idempotency isolation, and runaway retries after falls, slips, empty grasps, or contact timeouts.**

To bridge this engineering gap, this guide aligns the site's [RUA theory track (Chapters 0–3)](/docs/foundations/agentic-robotics/intro) with [Unitree G1](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) · [Bipedal Dynamic Balance](/docs/practices/humanoid/balance-control/placeholder) · [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) · [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox), delivering an end-to-end engineering blueprint spanning **dual-timescale hierarchical architecture, skill primitives and seamless transitions, four-tier reactive Behavior Tree safety fallbacks, dual-frame sliding-window ReAct replanning, and a nine-class fault self-recovery matrix**.

> **Evidence Scope and Blueprint Notice**: All JSON skill contracts, Behavior Tree topologies, and Python gate-arbitration snippets in this guide are **conceptual architectural blueprints**, not deployed 29-DoF humanoid task-planning service code in this repository. All quantitative parameters trace strictly to verified in-repo source code and experimental records (see [Verification Boundary Statement](#verification-boundary)), and **this page contains no unmeasured physical-humanoid long-horizon success rates or VLM inference latency claims**.

## 1. Hierarchical Task-Planning Architecture \{#hierarchical-architecture}

Having a multimodal foundation model (VLM / LLM) directly output 12–29D joint targets at 50 Hz fails both because of tail latency and because it cannot uphold dynamic balance or physical safety invariants. The standard engineering solution is a **fast-slow decoupled hierarchical architecture**: the low-frequency semantic layer decides *what to do and how to adjudicate exceptions*, the deterministic Behavior Tree and Robot Harness execution shell enforce *whether a skill is permitted, how transitions are smoothed, and how timeouts stop safely*, and the high-frequency whole-body skill / WBC layer executes *coordinated leg, waist, and arm motion while maintaining balance*.

```mermaid
flowchart TB
    U["Natural-language long-horizon instruction + unprivileged onboard observations (RGB / proprioception / calibration)"] --> PLAN["Low-frequency semantic planning layer (RUA / VLM · event-driven async calls)<br/>Subgoal decomposition · semantic disambiguation · open-world exception replanning"]
    OFFLOAD["Deterministic 3D perception offloading<br/>Back-projection · pose/contact estimation · foothold & reachability checks"] --> PLAN

    subgraph HARNESS["Deterministic Execution Shell (Behavior Tree + Robot Harness · Single-Writer FIFO)"]
        QUEUE["Idempotency dedup idempotency_key + optimistic lock expected_state_version"]
        GATE["Precondition hard gates: frame age incl. None fail-closed · loc residual · uprightness · UNKNOWN_STATE"]
        BT["Four-tier priority reactive Behavior Tree arbiter<br/>Latched E-stop → Fall stand-up → Local recovery → Main task sequence"]
        TRANS["Skill transition smoothing: EMA/linear interp · reset phase & LSTM h/c caches · residual clipping"]
    end

    subgraph WBC["High-Frequency Whole-Body Skill & Control Layer (typically 50 Hz policy / 200–1000 Hz physics or inner loop)"]
        S1["Locomotion skill: walk_to / velocity tracking (e.g., G1 12-DoF LSTM)"]
        S2["Recovery skill: dedicated stand_up (anti-backflip regularization)"]
        S3["Interaction skills: look_at / reach_and_grasp / place_on / execute_motion_skill"]
        PD["Low-level joint PD / torque limits / impedance or admittance control + DDS / CAN bus"]
    end

    TV["Independent Dual-Frame Temporal Verifier<br/>Sliding-window unprivileged ObservationSummary (increasing seq · t_stamp · postconditions)"]
    BYPASS["Unthrottled safety bypass: safe_crouch_or_stop / estop (cache=False)<br/>Watchdog · NaN latch · independent hardware E-Stop / STO"]
    TRACE["Append-only audit Trace (JSONL: monotonic timestamps, state versions, and rejection reasons)"]

    PLAN -->|"Structured skill contract Tool Call"| QUEUE
    QUEUE --> GATE
    GATE --> BT
    BT --> TRANS
    TRANS --> S1
    TRANS --> S2
    TRANS --> S3
    S1 --> PD
    S2 --> PD
    S3 --> PD
    PD -->|"Immutable unprivileged state snapshot (seq, t_stamp, state_version)"| TV
    TV -->|"CONTINUE: advance state_version"| PLAN
    TV -->|"RETRY / RECOVER: bounded resampling or local recovery"| BT
    TV -->|"ABORT: report claimed_done=false honestly"| BYPASS
    BYPASS -.->|"Unconditionally bypasses rate limits, dedup & version lock"| PD
    GATE -.->|"Append gate events"| TRACE
    TV -.->|"Append verification verdicts"| TRACE
```

Across timescales, this hierarchy aligns with [Edge Deployment and Tri-Rate Asynchronous Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) and [VLA Chapter 10: RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution) (currently in Chinese): the low-frequency agent is woken only on task start, stage transitions, or uncovered exceptions (`event`-driven) and never blocks the high-frequency closed loop or halt path.

### Dual-Timescale Formalization \{#dual-timescale-equation}

Following the dual-timescale notation in [RUA Chapter 1 §1](/docs/foundations/agentic-robotics/from-vla-to-rua#formal-formulation), and explicitly incorporating Behavior Tree safety arbitration and hidden-state whole-body skill switching on the fast side, yields the closed-loop formalization for long-horizon humanoid tasks:

$$
\begin{equation}\label{eq:humanoid-agentic-loop}
(k_m, p_m) = \mathcal{A}(h_m, o_m, \mathcal{T}, \ell), \qquad
k_t = \mathcal{B}(x_t, e_t, k_m), \qquad
\mathbf{u}_t = \mathcal{H}\!\Bigl(x_t, e_t, \boldsymbol{\pi}_{k_t}(o_t, s_t, \mathbf{h}_t; p_{k_t})\Bigr)
\end{equation}
$$

In Equation $\eqref{eq:humanoid-agentic-loop}$, each symbol and its type/dimensional convention are defined as follows:

| Symbol | Type / Dimensional Convention | Physical and System Meaning |
| :--- | :--- | :--- |
| $m$ | Discrete integer index | **Low-frequency semantic planning step** (`event`-driven: triggered only at startup, subgoal completion, or uncovered faults—never invoked on every control tick) |
| $t$ | Discrete integer index | **High-frequency control and execution arbitration step** (e.g., `50 Hz` policy tier, `dt = 0.02 s`; underlying physics or inner torque loop typically `200–1000 Hz` or higher) |
| $\ell$ | Natural-language task specification | Multi-stage long-horizon instruction and task constraints (e.g., target object, placement zone, and safety bounds) |
| $\mathcal{T}$ | Finite set of skill contracts | Whitelisted online skill primitives (e.g., `walk_to`, `look_at`, `reach_and_grasp`, `place_on`, `stand_up`, `execute_motion_skill`) |
| $h_m$ | Structured history summary | Task progress held on the slow side: verified stages, failure counts, and read-only `SkillReceipt` summaries (no privileged simulator ground truth) |
| $o_m,\; o_t$ | Unprivileged multimodal observations | Onboard/external camera images and deterministic 3D offloaded features acquired at planning and control steps (preserving original capture timestamp `t_stamp`) |
| $\mathcal{A}$ | Low-frequency reasoning agent | RUA / VLM task planner outputting desired skill ID $k_m \in \mathcal{T}$ and its semantic/target parameters $p_m$ |
| $x_t$ | Harness state-machine state | Current subgoal `state_version`, stage timer, retry/recovery counters, `UNKNOWN_STATE` flag, and latched E-stop flag `estop_latched` |
| $e_t$ | Runtime evidence metadata | Monotonically timestamped hard-gate inputs: frame age `t - t_stamp`, localization residual, torso uprightness, foot contact state, heartbeat age, and numerical finiteness flag |
| $\mathcal{B}$ | Reactive Behavior Tree arbiter | Resolves the **actually active** skill $k_t$ on the current tick by four-tier safety priority (e.g., overriding upstream $k_m$ during latched E-stop or fall recovery) |
| $s_t$ | Proprioceptive state vector | Local orientation/angular velocity, projected gravity, joint positions/velocities, foot contacts, and gripper state (e.g., `47`D observation in the G1 12-DoF baseline) |
| $\mathbf{h}_t$ | Policy internal memory state | Cross-step recurrent buffers (e.g., periodic gait phase $\phi$, `last_action`, and LSTM hidden state `h_in / c_in`); **must be reset deterministically upon skill switching** |
| $p_{k_t}$ | Active skill parameters | Parameters governing the active skill $k_t$ (either $p_m$ or fixed Behavior Tree safety parameters such as safe retract/crouch targets) |
| $\boldsymbol{\pi}_{k_t}$ | Low-level whole-body skill policy | Controller or neural policy for $k_t$ (classical IK/MPC/PD, ONNX locomotion/stand-up RL policy, or high-frequency whole-body decoder) |
| $\mathcal{H}$ | Deterministic execution shell | Enforces precondition gates, transition smoothing interpolation, slew-rate and torque limits, watchdog checks, and unthrottled E-stop interception before commands reach actuators |
| $\mathbf{u}_t$ | Low-level actuator command vector | Safety-clipped joint target positions, velocities, torques, or safe-halt commands (including `safe_crouch_or_stop` / `estop` outputs) |

### Comparison of Three Humanoid Whole-Body Control (WBC) Backends \{#wbc-paradigms}

Beneath the Behavior Tree and Harness shell, the high-frequency skill $\boldsymbol{\pi}_{k_t}$ typically follows one of three control paradigms (detailed in [Whole-Body Humanoid Motion Tracking §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) and [Unitree G1 Chapter 3 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (currently in Chinese)):

| Backend Architecture | Control Coupling | Core Advantages | Primary Limitations & Engineering Cost | Integration with Agentic Harness |
| :--- | :--- | :--- | :--- | :--- |
| **Monolithic WBC** | Single RL network jointly outputs leg + waist + dual-arm targets (e.g., `29-DoF`) | Exploits whole-body angular momentum to reject disturbances with high dynamic consistency | High-dimensional training and heavy reward coupling; new interaction skills often require joint retraining | Wrapped as a holistic `execute_motion_skill` or dedicated manipulation primitive; transitions must prioritize cache clearing and smoothing |
| **Decoupled Upper / Lower Body** | Lower-body RL locomotion policy (e.g., `G1 12-DoF`) + independent upper-body IK / trajectory tracking / PD | High modularity; upper body easily connects to teleop or tabletop stacks with independent regression tests | Treats arm swings and payloads as unmodeled disturbances; large reaches or heavy loads erode balance margin | Exposes `walk_to` alongside `look_at` / `reach_and_grasp` separately, while the Harness enforces speed caps, posture gates, and upper-limb observation coupling |
| **Hierarchical Latent WBC (e.g., GR00T WBC / SONIC)** | Upper VLA outputs low-frequency Latent Action Tokens; pretrained whole-body decoder (`GEAR-SONIC`) coordinates `29-DoF` at `50 Hz` | Combines open-world semantic generalization with whole-body dynamic balance, avoiding direct 29-joint regression by a multi-billion-parameter VLA | Pretraining and fine-tuning a 3B-class VLA (e.g., `Isaac-GR00T N1.7`) require multi-GPU clusters (`4–64+ GPUs`); single-GPU workstations (e.g., `RTX 4080 SUPER 16GB`) suit MuJoCo co-simulation, C++20 + TensorRT / ONNX Runtime deployment, and data-collection client debugging | Harness isolates slow Latent Token generation from `50 Hz` decoding across slow/fast channels and applies hard safety fences plus dual-frame verification on the decoded output |

## 2. Skill Primitives and Seamless Transitions \{#skill-primitives}

Exposing raw joint-level interfaces directly to a foundation model is both too slow and unsafe. Low-level policies and controllers must be wrapped into **tool primitives with crisp semantics, explicit side-effect classes, deterministic preconditions/postconditions, and unprivileged evidence receipts**.

### Core Skill Primitive Contract Table \{#skill-contract-table}

| Skill Primitive | Typical Input Arguments | `side_effect_class` | Preconditions (Deterministic Gate) | Independent Postconditions (Unprivileged Verification) | Key Unprivileged `SkillReceipt` Fields |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `walk_to` | Relative target pose `(dx, dy, dyaw)`, cruise speed limit, `timeout_s` | `reversible_motion` | `estop_latched == false`, `UNKNOWN_STATE == false`, frame age and localization residual within bounds, torso upright, valid stance state | Reached target horizontal/yaw tolerance, torso upright and low-speed stationary (dual-frame consistent), no collision alert | `status`, `state_version_before/after`, `t_decision`, `t_stamp`, `pose_est`, `residual_m`, `upright_est`, `reason` |
| `look_at` | Target pitch/yaw angles or pixel ROI, `timeout_s` | `reversible_motion` (use `read_only` `get_observation` for image-only queries) | E-stop unlatched, joint angles within neck/head limits, valid frame timestamp (`t_stamp` not `None`) | Head settled within target angle tolerance, returning fresh frame (strictly increasing `seq`) and deterministic 3D back-projection | `status`, `t_decision`, `t_stamp`, `seq`, `head_pose_est`, `det_summary`, `reason` |
| `reach_and_grasp` | Target pose and grasp configuration solved by deterministic 3D tools, force cap, `timeout_s` | `irreversible_contact` | E-stop unlatched, no `UNKNOWN_STATE`, torso upright and stationary, fresh frame, target within current support-polygon reach envelope | **Dual-frame verification**: gripper closed with opening/current/visuotactile evidence confirming non-empty grasp and object tracking end-effector stably; never trust `ok: true` alone | `status` (`UNKNOWN_STATE` on timeout), `t_stamp`, `gripper_width_m`, `contact_est`, `ee_pose_est`, `obj_pos_est` |
| `place_on` | Target support-surface 3D pose, release force threshold, `timeout_s` | `irreversible_contact` | E-stop unlatched, no `UNKNOWN_STATE`, prior object-held verification passed, torso stably docked, placement pose within workspace & clearance | **Dual-frame verification**: gripper opened and safely lifted clear; estimated object pose inside target zone tolerance without sliding or tipping | `status` (`UNKNOWN_STATE` on timeout), `t_stamp`, `gripper_width_m`, `obj_to_target_m`, `settled`, `reason` |
| `stand_up` | Recovery posture mode ID, torque/angular-accel safety caps, `timeout_s` | `irreversible_contact` (ground contact; timeout requires read-only re-observation first) | E-stop unlatched, no unhandled overcurrent/overtemp/`NaN`, surrounding clearance covers roll-over envelope | Continuous rise in torso height and uprightness confirmed onto bipedal support (evaluation must disable delayed reset to block RSI fake stand-up) | `status` (`UNKNOWN_STATE` on timeout), `t_stamp`, `root_z_est`, `upright_est`, `reset_count`, `reason` |
| `safe_crouch_or_stop` | `reason` (safety reason tag) | Safety bypass primitive (`safetyBypass: true`, `cache=False`) | **Unconditional pass**: bypasses rate limits, idempotency cache, and `expected_state_version` lock | Immediately enters damped/stationary halt or controlled CoM-lowering crouch (chosen by platform capability) and locks non-safety write tools until recovery criteria hold | `status`, `t_decision`, `reason`, `estop_latched` (**never written to idempotency cache**) |
| `execute_motion_skill` | Registered skill name (e.g., validated `kick`, `turn`, `crouch`), parameters, `timeout_s` | Declared per skill manifest (`reversible_motion` if contact-free; `irreversible_contact` for kicking/pushing/pulling) | Skill name present in whitelisted registry, torso upright and inside skill-specific initial envelope, no `UNKNOWN_STATE` | Independently verifies terminal posture, torso uprightness, and task target state (e.g., ball displacement or heading) | `status`, `skill_name`, `t_stamp`, `upright_est`, `post_evidence`, `reason` |

> **Independent Semantics of `reset_estop`**: Unlike `safe_crouch_or_stop` / `estop` (which pass unconditionally with `cache=False`), `reset_estop` bypasses rate limits and the `expected_state_version` lock **while retaining `idempotency_key` deduplication and requiring `operator_ack: true`** (matching `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py`). This prevents a replayed historical reset packet from accidentally clearing a newly latched emergency stop.

### Conceptual Skill Contract JSON Blueprint \{#skill-contract-json}

Aligned with the six contract elements in [RUA Chapter 2 §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) (`preconditions`, `postconditions`, `idempotency_key` / `expected_state_version`, `timeout_s`, `side_effect_class`, `evidence_schema`) and the MCP sandbox conventions, the snippet below shows a **conceptual architectural blueprint** for humanoid reaching and grasping (using `0.25 s` frame age, `0.045 m` localization residual, and `18.0 N` proxy grip-force cap from the in-repo Quaddle and RUA robot-arm MCP sandbox defaults as illustrative values; target pose, speed, and timeout are illustrative and must be re-calibrated via system identification on real hardware):

```json
{
  "tool": "reach_and_grasp",
  "side_effect_class": "irreversible_contact",
  "idempotency_key": "task018-cup-grasp-001",
  "expected_state_version": 42,
  "timeout_s": 6.0,
  "cancel_policy": "safe_crouch_or_stop_and_mark_unknown",
  "args": {
    "target_pose_base_m": [0.42, -0.08, 0.86],
    "approach_speed_mps": 0.12,
    "max_contact_force_n": 18.0
  },
  "preconditions": {
    "require_estop_clear": true,
    "require_no_unknown_state": true,
    "require_upright": true,
    "require_stationary_base": true,
    "max_frame_age_s": 0.25,
    "max_localization_residual_m": 0.045
  },
  "postconditions": {
    "require_dual_frame_increasing_seq": true,
    "require_fresh_frame": true,
    "require_gripper_closed": true,
    "require_non_empty_grasp_evidence": true,
    "require_obj_near_ee": true
  },
  "evidence_schema": {
    "required_fields": ["t_decision", "t_stamp", "seq", "state_version", "upright_est", "gripper_width_m", "contact_est"],
    "reject_on_missing_or_non_finite_timestamp": true
  }
}
```

### Seamless Skill Transitions and Upper-Lower-Body Coupling Guardrails \{#skill-transition}

When switching between multiple skills, even if every individual ONNX policy is stable in isolation, naive "hard switching" still triggers falls and actuator overcurrent. Four transition guardrails are mandatory in engineering:

1. **Precondition Interception**: Before launching any locomotion or manipulation skill, the Harness deterministically evaluates state gates. For instance, if the robot is detected as non-upright, it blocks `walk_to`, `reach_and_grasp`, and `execute_motion_skill` and routes priority to `stand_up`; if `UNKNOWN_STATE` is set, it blocks every write tool and permits only read-only re-observation.
2. **Transition Smoothing and State-Cache Reset (Transition EMA & Cache Reset)**:
   - Over the transition window after switching policy weights (commonly `0.2–0.5 s` as an illustrative engineering parameter in conceptual design; exact duration must be tuned from platform dynamics and actuator slew-rate limits), apply linear interpolation or Exponential Moving Average (EMA) blending to joint targets so motors do not suffer instantaneous step shocks;
   - **Synchronously reset the new policy's historical state caches**: this includes `last_action`, periodic gait phase counters $\phi$ (for example, the Unitree G1 `12-DoF` baseline uses a $[\sin 2\pi\phi, \cos 2\pi\phi]$ phase encoding with period `T = 0.8 s`), and recurrent network hidden states. Just as [Unitree G1 Chapter 2 §3](/docs/practices/humanoid/unitree-g1/sim2sim-and-web#web-lstm-onnx) (currently in Chinese) demonstrates with its stateless LSTM ONNX export in `simulation/runtime/g1.mjs` (explicitly splitting `h_in / c_in` and `h_out / c_out`, `64`-dim, `127 KB`, max error `1.19e-6`), explicitly zeroing `h / c / action` prevents state contamination from the previous skill.
3. **Upper-Lower-Body Angular Momentum Coupling Constraints**: A humanoid is never "two fixed manipulator arms bolted onto legs." As derived in [Bipedal Dynamic Balance §2](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) and [Whole-Body Humanoid Motion Tracking §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling), upper-body manipulation perturbs balance through three channels:
   - **Quasi-static CoM shift**: Extending arms forward or carrying a payload compresses the front margin of the support polygon (especially acute on compact hardware: MicroDuck source comments note that its `280 g` head accounts for roughly `38%` of total mass with the heel only `20 mm` behind the ankle axis, forcing torso CoM randomization limits to be tightened from `±30 mm` to `±15 mm`);
   - **Pitch / roll angular-momentum disturbance**: Fast arm swings generate $\dot{L}_y, \dot{L}_x$, directly shifting the Centroidal Moment Point (CMP);
   - **Yaw reaction torque**: $\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$ transmits through the stance foot to the ground, triggering torsional slip and heading drift whenever friction is limited. Transitions into `reach_and_grasp` or `place_on` should therefore actively cap upper-limb angular acceleration, slow down or halt the base into steady stance, and feed upper-limb configuration back to the lower-body policy where needed.
4. **Residual Action Protection (Zero Residual = Baseline)**: When layering a residual calibration network over a baseline tracking policy or reference trajectory, enforce the bounded formulation from [Whole-Body Humanoid Motion Tracking §5](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real), $\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}(\mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\, \mathbf{q}_{\min},\, \mathbf{q}_{\max})$, combined with slew-rate and torque limits (compare the small-scale quadruped [Quaddle Chapter 4: Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) caps of `0.12` amplitude scaling, `8 rad/s` slew rate, and `±0.245 N·m` servo torque limits) so a runaway residual cannot saturate hardware limits in a single tick.

## 3. Behavior Tree Safety Fallbacks and Gate Arbitration \{#behavior-tree}

Compared with hand-written finite state machines (FSMs) that rapidly balloon into spaghetti transitions, a **Reactive Behavior Tree (BT)** fits long-horizon humanoid missions naturally: its root is a **priority fallback (`?`)** re-evaluated left-to-right on every execution cycle, so any higher-priority safety condition immediately preempts the lower-priority main task.

```mermaid
flowchart TB
    ROOT["? Root Node (Priority Fallback: re-evaluated left-to-right every tick)"]

    subgraph L1["Priority 1: E-Stop / Watchdog / NaN Latch"]
        B1["→ Sequence 1"]
        C1["Condition: estop_latched OR Watchdog timeout OR NaN/Inf in obs/action"]
        A1["Action: unthrottled safe_crouch_or_stop / estop (cache=False)<br/>Latch until human reset_estop(operator_ack=true) + hardware STO"]
        B1 --> C1
        B1 --> A1
    end

    subgraph L2["Priority 2: Fall Protection & Autonomous Stand-Up"]
        B2["→ Sequence 2"]
        C2["Condition: Body instability / fall detected (e.g., tilt out of bounds or root_z drop)"]
        A2["Action: preempt main task & clear phase/LSTM caches → call dedicated stand_up<br/>(Verify continuous root_z climb; on failure/timeout enter safe stop / UNKNOWN_STATE)"]
        B2 --> C2
        B2 --> A2
    end

    subgraph L3["Priority 3: Local Fault Recovery (Bounded Budget)"]
        B3["? Fallback 3 (permit only matching recovery tool)"]
        R_UNK["UNKNOWN_STATE → permit only read-only resolve_unknown_state re-observation"]
        R_STALE["Stale frame / missing t_stamp → fail-closed halt & backoff resample"]
        R_SLIP["Slip / localization drift → decelerate/stop & run recover_relocalize"]
        R_GRASP["Empty grasp / slip-drop → open gripper, safe retract, re-observe & retry grasp"]
        B3 --> R_UNK
        B3 --> R_STALE
        B3 --> R_SLIP
        B3 --> R_GRASP
    end

    subgraph L4["Priority 4: Main Task Sequence (Version-Locked & Single-Writer)"]
        B4["→ Sequence 4 (Main Task)"]
        M1["1. look_at + deterministic 3D perception offloading"]
        M2["2. walk_to approach & settle (check foot stance & residual)"]
        M3["3. reach_and_grasp + dual-frame verification"]
        M4["4. Tuck arms & low-speed transfer to placement site"]
        M5["5. place_on + dual-frame verification"]
        B4 --> M1 --> M2 --> M3 --> M4 --> M5
    end

    ROOT --> B1
    ROOT --> B2
    ROOT --> B3
    ROOT --> B4
```

### Splitting Idempotency Policies by Safety Semantics \{#idempotency-safety-split}

Safety primitives must never be lumped into a single uniform idempotency cache—doing so introduces two fatal bugs: **a cache hit swallowing a second emergency stop**, or **a replayed historical reset clearing a brand-new E-stop latch**. Policies must be split by safety semantics (consistent with `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py`):

| Primitive Category | Bypasses Rate Limit & `expected_state_version` Lock? | Recorded in Idempotency `_seen` Table? | `cache` Write Policy | Rationale |
| :--- | :---: | :---: | :---: | :--- |
| **`safe_crouch_or_stop` / `estop`** | **Yes (evaluated before idempotency lookup)** | **No** | **`cache=False`** | Emergency and safe-halt commands must reach low-level arbitration immediately on every call—never short-circuited by stale receipts or polluting the ledger |
| **`reset_estop`** | **Yes (unlocks across state versions)** | **Yes (retains deduplication)** | **`cache=True`** (requires `operator_ack: true`) | Prevents network retries or replayed reset messages from inadvertently clearing a **newly triggered** E-stop latch |
| **Read-only tools** (`get_observation`, `resolve_unknown_state`) | No (still subject to Watchdog checks, but permitted under `UNKNOWN_STATE`) | Handled per request idempotency key | `cache=True` | Allows safe re-reading after timeouts to determine physical state; never fabricates fresh timestamps |
| **Standard write skills** (`walk_to`, `reach_and_grasp`, `place_on`, `stand_up`, `execute_motion_skill`) | No (strictly serialized via FIFO queue and optimistic locking) | **Yes** | `cache=True` | Prevents duplicate dispatches from executing micro-moves or pushes twice; version mismatches reject immediately as `STALE_PLAN` |

### Conceptual Python Gate Arbiter Blueprint \{#python-gate-blueprint}

The following conceptual architectural blueprint illustrates how a single-writer execution shell enforces `safe_frame_age` fail-closed checks, unthrottled E-stop (`cache=False`), deduplicated human-acknowledged `reset_estop`, fall preemption, and `UNKNOWN_STATE` isolation on every incoming skill request:

```python
# Conceptual architectural blueprint (not a directly runnable repository module;
# real hardware interfaces must bind to platform daemons and hardware STO)
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal["OK", "REJECTED_PRECONDITION", "STALE_PLAN", "TIMED_OUT", "UNKNOWN_STATE"]


def safe_frame_age(now: float | None, t_stamp: float | None) -> float | None:
    """Compute frame age safely: missing, bool, or non-finite (NaN/Inf) inputs return None to trigger fail-closed."""
    def _finite(v: Any) -> bool:
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v))

    if not _finite(now) or not _finite(t_stamp):
        return None
    return float(now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    state_version_before: int
    state_version_after: int
    t_stamp: float | None
    reason: str
    replayed: bool = False


class HumanoidDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_crouch_or_stop(self, reason: str) -> None: ...
    def estop(self, reason: str) -> None: ...
    def reset_estop(self, operator_ack: bool) -> tuple[bool, str]: ...
    def check_watchdog(self, now: float) -> bool: ...
    def set_unknown_state(self, flag: bool, reason: str) -> None: ...
    def reset_policy_caches(self) -> None: ...
    def run_skill(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class HumanoidGateArbiter:
    def __init__(self, daemon: HumanoidDaemon) -> None:
        self._d = daemon
        self._seen: dict[str, SkillReceipt] = {}  # Use a TTL-backed persistent ledger in production

    def _record(
        self, req: dict[str, Any], status: Verdict, ver_before: int,
        t_stamp: float | None, reason: str, *, cache: bool = True,
    ) -> SkillReceipt:
        after = self._d.snapshot()
        rec = SkillReceipt(
            idempotency_key=req["idempotency_key"], tool=req["tool"], status=status,
            state_version_before=ver_before, state_version_after=after["state_version"],
            t_stamp=t_stamp, reason=reason,
        )
        if cache:
            self._seen[rec.idempotency_key] = rec
        return rec

    def _obs_fresh_and_finite(self, snap: dict[str, Any], max_age_s: float) -> tuple[bool, str]:
        age = safe_frame_age(snap.get("t"), snap.get("t_stamp"))
        if age is None or age < 0.0:
            return False, "FRAME_TIMESTAMP_INVALID"
        if age > max_age_s:
            return False, f"FRAME_STALE:{age:.3f}s"
        if snap.get("has_nan_state", False):
            return False, "NAN_STATE_DETECTED"
        return True, "OK"

    def dispatch_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool, key = req["tool"], req["idempotency_key"]
        snap = self._d.snapshot()
        ver_before = snap["state_version"]

        # 1. Unthrottled safety bypass evaluated BEFORE idempotency check, with cache=False
        if tool == "safe_crouch_or_stop":
            self._d.safe_crouch_or_stop(req.get("reason", "safe_stop"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "safe_stop", cache=False)
        if tool == "estop":
            self._d.estop(req.get("reason", "estop_requested"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "estop_latched", cache=False)

        # 2. Idempotency replay check (protects standard write skills and reset_estop without re-driving hardware)
        if key in self._seen:
            c = self._seen[key]
            return SkillReceipt(
                c.idempotency_key, c.tool, c.status, c.state_version_before,
                c.state_version_after, c.t_stamp, f"idempotent_replay:{c.reason}", replayed=True,
            )

        # 2b. reset_estop bypasses throttling/version lock, yet keeps dedup and requires operator_ack=True
        if tool == "reset_estop":
            ok, reason = self._d.reset_estop(operator_ack=req.get("args", {}).get("operator_ack") is True)
            return self._record(req, "OK" if ok else "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), reason)

        # 3. Priority 1: Watchdog & NaN detection
        if self._d.check_watchdog(snap["t"]) or snap.get("has_nan_state", False):
            self._d.estop("watchdog_or_nan")
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "watchdog_or_nan")

        # 4. Read-only observation & re-observation: allowed under UNKNOWN_STATE or fallen state to inspect truth
        pre = req.get("preconditions", {})
        if tool == "get_observation":
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "observed")
        if tool == "resolve_unknown_state":
            ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
            if not ok_obs:
                return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
            self._d.set_unknown_state(False, "reobserved_fresh_state")
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "unknown_state_resolved")

        # 5. Optimistic locking, latched E-stop, and UNKNOWN_STATE isolation
        if req["expected_state_version"] != ver_before:
            return self._record(req, "STALE_PLAN", ver_before, snap.get("t_stamp"), "state_version_mismatch")
        if snap.get("estop_latched"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "estop_latched")
        if snap.get("unknown_state"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "unknown_state_locked")

        # 6. Frame-age gate (fail-closed) & Priority 2 fall preemption
        ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
        if not ok_obs:
            self._d.safe_crouch_or_stop(obs_reason)
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
        if not snap.get("is_upright", False) and tool != "stand_up":
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "fallen_require_stand_up")
        if tool != "recover_relocalize" and snap.get("loc_residual_m", math.inf) > pre.get("max_localization_residual_m", 0.045):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "localization_diverged")

        # 7. Skill execution: reset phase & LSTM caches before switching; contact timeouts lock into UNKNOWN_STATE
        self._d.reset_policy_caches()
        side_effect: SideEffect = req["side_effect_class"]
        try:
            res = self._d.run_skill(tool, req.get("args", {}), float(req["timeout_s"]))
        except TimeoutError:
            self._d.safe_crouch_or_stop("skill_timeout")
            if side_effect == "irreversible_contact":
                self._d.set_unknown_state(True, f"{tool}_timeout")
                return self._record(req, "UNKNOWN_STATE", ver_before, snap.get("t_stamp"), "timeout_unknown_state")
            return self._record(req, "TIMED_OUT", ver_before, snap.get("t_stamp"), "timeout_safe_stop")
        return self._record(req, "OK", ver_before, res.get("t_stamp"), "skill_executed_pending_verify")
```

> **Note**: The blueprint intentionally marks successful execution as `skill_executed_pending_verify`; authority to advance the stage must belong exclusively to the independent dual-frame `TemporalVerifier` described below so that low-level executors can never self-certify completion.

## 4. ReAct Closed Loop and Exception Replanning \{#replanning}

The physical world inevitably injects disturbances (push-induced falls, foot slips, dropped objects, or visual occlusion). High-level planning must never be written as a one-shot open-loop script; it must run as an **Observe → Think → Act → Independent Verify** closed loop with an external verifier:

```mermaid
flowchart LR
    OBS["Observe<br/>Unprivileged snapshot with raw t_stamp"] --> THINK["Think (low-freq / event-driven)<br/>RUA/VLM selects skill or replans"]
    THINK --> ACT["Act (via Behavior Tree + Harness)<br/>Gate check · cache reset · skill execution"]
    ACT --> VER["Independent Verify<br/>Dual-frame sliding-window TemporalVerifier"]
    VER -->|"CONTINUE: dual-frame consistent & postconditions met"| OBS
    VER -->|"RETRY / RECOVER: within budget"| ACT
    VER -->|"ABORT / planner fault: max_retries=0"| STOP["safe_crouch_or_stop<br/>claimed_done=false + save Trace"]
```

1. **Dual-Frame Sliding-Window Independent Verification**: Single frames are easily fooled by motion blur, transient occlusion, or cached stale images. Following [RUA Chapter 2 §4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) (and the dual-view sliding-window design of `Agentic Robot`) plus the [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox#verifier-state-machine), the verifier consumes at least two consecutive unprivileged `ObservationSummary` frames and simultaneously checks: **strictly increasing `seq`**, non-`None` `t_stamp` within frame-age limits, bounded localization residual, stationary settled robot state, and stage-specific postconditions (e.g., grasping cannot rely on gripper closure alone—it must combine opening width, contact/current, or visuotactile slip evidence).
2. **No Self-Attestation by Executors**: Physically decouple executor return codes from independent acceptance criteria. Two CPU-only controlled benchmarks in this repository directly quantify the value of this rule:
   - **Quaddle 30-Episode Corridor Fault-Injection Study** ([Chapter 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection)): Excluding blocked-corridor episodes where halting is the expected outcome, both `fixed` and `event` modes with local Harness gates enabled achieved **`8/8` with zero false completions**, whereas `step` mode (gates disabled, trusting single-step executor returns) achieved only **`2/8` true passes alongside `6` false completions**;
   - **RUA Robot-Arm MCP Sandbox 10-Scenario Benchmark** ([Sandbox §4](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results)): `naive` mode (self-attestation) reached only `gt_ok=2/10` with **`8` false completions**, whereas `harness` mode reached `gt_ok=8/10` (the remaining 2 being out-of-bounds and E-stop scenarios that must abort honestly) with **`false_completion=0`**; notably under `rpc_timeout`, `naive` blindly re-grasped and knocked the block away (`0.33106 m` error), while `harness` latched `UNKNOWN_STATE`, re-observed first, and placed accurately (`0.00024 m` error).
3. **Budget Guardrails and `PlannerBackend max_retries=0` Discipline**:
   - Enforce wall-clock timeouts per skill, separate `retry_max` (transient stale/blurred frames) and `recover_max` (drift/slip), and stage-level budgets (matching Quaddle `harness/mission_runner.py` defaults of `--stage-budget` `60.0 s`, `inspect()` cap of `3` attempts, and `wait_for_fix()` cap of `35` ticks = `3.5 s`);
   - **Never blindly retry slow cloud planners**: Mirroring Quaddle's `PlannerBackend`—`OpenAI(timeout=20, max_retries=0)` paired with an `allowed_actions` whitelist—whenever a planning request times out (`model_error`) or emits an unregistered hallucinated action (`model_invalid_action`), **never auto-retry**; immediately degrade to `abort` with safe stop and archive the raw input/output to the JSONL Trace.
4. **Distinguish Within-Episode Recovery (Acting) from Cross-Episode Evolution (Evolving)**: When a failure mode (e.g., persistent foot slip, mechanical interference, or calibration bias) repeatedly exhausts its recovery budget, appending "please try again" to prompts achieves nothing; route the structured Trace into the offline Building / Evolving pipeline described in [RUA Chapter 3](/docs/foundations/agentic-robotics/building-and-evolving-agents) to fix assets, re-run system identification, or retrain policies.

## 5. Humanoid Long-Horizon Fault Self-Recovery Matrix \{#recovery-matrix}

The matrix below integrates bipedal dynamics constraints, verified in-repo experimental bounds, and RUA runtime contracts across the **9 most representative failure modes** in long-horizon humanoid tasks (every quantitative value traces to in-repo docs/code; thresholds noted as architectural defaults must be re-measured via system identification on physical hardware):

| Fault Category | Typical Trigger Signature | Gate & Idempotency Handling | Behavior Tree / Verifier Action | Deterministic Recovery Path & Abort Boundary | Verified In-Repo References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Foot Slip / Friction Loss / Yaw Drift** | Tangential reaction force approaches static friction cone $F_t \le \mu F_n$; fast arm swing induces $\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$, causing sole torsion slip or sustained heading drift | Intercept high-acceleration commands and wide arm swings to halt compounding instability | `RECOVER` (local deceleration & stance stabilization) | Switch to lower-cadence steady gait or tuck arms to lower CoM, cap upper-limb angular acceleration, and re-align heading; refer to Flamingo friction sweeps ($\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$); escalate to `ABORT` if budget exhausted | [Bipedal Dynamic Balance](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) · [Flamingo §5](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (currently in Chinese) |
| **2. Push-Induced Fall & RSI Fake Stand-Up Trap** | External impulse exceeds recovery envelope (reference: G1 12-DoF lateral push `pushSpeed=0.55 m/s` preserves `minZ>0.65 m, minUp>0.90`; 29-DoF AMP recovers from `300 N`, whereas `560 N` knockdown to `root_z=0.07 m` lifts only to `~0.20 m` in `12 s`; MicroDuck walking `±0.3 m/s` / pick `±0.15 m/s`) | Priority-2 preemption; immediately block `walk_to` / `reach_and_grasp`; reset phase & LSTM `h/c` caches | `RECOVER` (enter dedicated `stand_up`) → `ABORT` on failure | Invoke dedicated `stand_up` trained with multi-pose initial distributions and anti-flip regularization; **strict acceptance rule**: disable delayed reset (never leave `delay_reset_env_ratio=1.0` / `max_delay_steps=250`—set to `1e7`) and log continuous `root_z(t)` plus `done/reset` to catch **RSI teleportation exploits**; on failure/timeout trigger `safe_crouch_or_stop` | [Unitree G1 Ch. 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (currently in Chinese) · [Bipedal Balance §3](/docs/practices/humanoid/balance-control/placeholder#rl-push-recovery) |
| **3. Empty Grasp / Mid-Transport Slip-Drop** | Gripper closes, yet opening width, motor current, visuotactile slip signal, or dual-frame vision shows no secure object hold | Block false grasp completion; forbid empty-handed transition into transfer or `place_on` | `RECOVER` (bounded by `recover_max`) | Halt base, open gripper, retract safely, re-run `look_at` and 3D offloading to locate the object, and perform bounded re-grasp; report incomplete honestly once budget expires | [Tactile & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [RUA MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **4. Irreversible Contact Timeout (`UNKNOWN_STATE`)** | RPC timeout during `reach_and_grasp`, `place_on`, `stand_up`, or door push/pull (`irreversible_contact` skill) | **Never blindly retry**; trigger unthrottled `safe_crouch_or_stop`, latch `UNKNOWN_STATE`, and block all write tools | `RECOVER` (read-only probe first) | Permit only read-only `resolve_unknown_state` to re-observe true hold/upright/contact state (preventing double-crush drops as in sandbox `rpc_timeout`); resume, lift clear, or `ABORT` only after confirmation | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [RUA MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results) |
| **5. Stale Frame / Missing Timestamp** | `t - t_stamp > max_frame_age_s` (in-repo Quaddle/sandbox default `0.25 s`), or `t_stamp` is `None`, `NaN/Inf`, or in the future | `safe_frame_age` enforces **fail-closed rejection**; never feed stale images to VLM/VLA or use them as completion evidence | `RETRY` (bounded backoff resampling) | Issue unthrottled halt, back off, resample, and enforce strictly increasing `seq` (cf. Quaddle `combined` catching a `11.3 s` stale initial frame); `ABORT` past `retry_max` | [ODO & Timestamps](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) · [Quaddle Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) |
| **6. Odometry Drift / Localization Residual Exceeded** | Discrepancy between odometry and visual/Tag/loop-closure estimate exceeds limit (in-repo Quaddle/sandbox default `0.045 m`) | Block further `walk_to` or blind grasping to prevent offset table collisions or false arrival | `RECOVER` (stop & relocalize) | Halt immediately, clear action caches, run `recover_relocalize` / await convergence (cf. Quaddle `wait_for_fix` `3.5 s` cap); `ABORT` if budget exhausted | [Quaddle Ch. 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [ODO & Timestamps](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) |
| **7. Duplicate Dispatch / `STALE_PLAN`** | Network retry hits an existing `idempotency_key`, or E-stop/human takeover has already incremented `state_version` | Single-writer queue replays original receipt from idempotency ledger; version mismatch rejects immediately as `STALE_PLAN` | `CONTINUE` (idempotent replay) or trigger replanning | Eliminates double micro-moves/pushes (`duplicate_execs=0`) and blocks stale plans from replaying after human intervention | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [RUA MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **8. Planner Timeout / Hallucinated Action** | LLM/VLM network error/timeout (`model_error`) or action outside `allowed_actions` whitelist (`model_invalid_action`) | Never auto-retry planner calls (cf. `PlannerBackend` `timeout=20 s`, `max_retries=0`) | `ABORT` | Immediately degrade to `safe_crouch_or_stop`, log raw model I/O to Trace for offline diagnosis, and never execute unregistered actions | [Quaddle Ch. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#live-llm) |
| **9. E-Stop / Watchdog / `NaN` Numerical Fault** | Human E-stop, heartbeat loss (in-repo `OpenCatBridge`/sandbox default `watchdog_timeout_s=1.5 s`), or `NaN/Inf` in observation/inference (e.g., MicroDuck `nan_state` check) | **Priority-1 safety bypass** skips throttling, dedup, and version lock (`cache=False`), latching E-stop | `ABORT` (latched halt) | Block all non-safety write tools; software unlock requires `reset_estop` with idempotency dedup and `operator_ack: true`; high-power humanoids require physical E-Stop / STO power cutoff | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [MCP Sandbox §4.1](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) · [CAN & MCU](/docs/foundations/communication/can-mcu) (currently in Chinese) |

## 6. Cross-Module Interconnection Matrix \{#cross-module-links}

Within this curriculum, this page serves as the hub connecting **high-level Agentic intelligence ↔ dynamic humanoid whole-body control ↔ deterministic safety shells**, linking bidirectionally with the following modules:

| Related Domain | In-Repo Chapter Links | Connection to Humanoid Agentic Task Planning |
| :--- | :--- | :--- |
| **RUA Theory Track (Ch. 0–3)** | [0. Series Overview](/docs/foundations/agentic-robotics/intro) · [1. From VLA to RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [2. Runtime, MCP Contracts & Safety Guardrails](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [3. Building & Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | Supplies the dual-timescale formulation, six-element skill contract, latency/staleness/braking-distance bounds, Temporal Verifier, and cross-episode Trace evolution loop |
| **Unitree G1 Full-Stack Series** | [Overview](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) · [1. Rewards & Training Dynamics](/docs/practices/humanoid/unitree-g1/reward-and-training) (currently in Chinese) · [2. Sim2Sim & Browser LSTM](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (currently in Chinese) · [3. AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) | Provides the 12-DoF stateless LSTM explicit `h/c` reset spec, 29-DoF AMP push bounds (`300 N / 560 N`) & RSI fake stand-up warnings, anti-flip Get-Up, and GR00T WBC / SONIC layered architecture |
| **Bipedal Dynamic Balance** | [Bipedal Dynamic Balance & Disturbance Rejection](/docs/practices/humanoid/balance-control/placeholder) | Support polygon, LIPM / ICP (DCM), centroidal angular momentum CMP extension, static friction cone constraints, and MicroDuck / Flamingo / G1 push-recovery recipes |
| **Whole-Body Motion Tracking** | [Whole-Body Humanoid Motion Tracking](/docs/practices/humanoid/motion-tracking/placeholder) | Three upper-lower coupling channels, three WBC backend trade-offs, residual Sim2Real protection formula, and 7 pre-deployment Sim2Sim gates |
| **Visuotactile Perception & Time Sync** | [Tactile Sensing & Dexterous Manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) (currently in Chinese) | Supplies slip and contact postcondition evidence for `reach_and_grasp` / `place_on` and explains multi-rate timestamp skew and raw `t_stamp` immutability |
| **Edge Tri-Rate & Fieldbus Backbone** | [Edge Deployment & Tri-Rate Architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [RTC Real-Time Execution](/docs/foundations/vla/rtc_realtime_execution) (currently in Chinese) · [CAN & MCU Communication](/docs/foundations/communication/can-mcu) (currently in Chinese) | Isolates low-frequency semantic reasoning from mid/high-frequency action-chunk consumption, hard real-time control, and physical E-Stop / STO buses |
| **Mobile Manipulation (Cross-Embodiment)** | [Mobile Manipulation Overview](/docs/practices/mobile-manipulation/placeholder) | Contrasts IRM docking, arm-tucked transport, extrinsic calibration chains, and RUA long-horizon fault matrices on wheeled-base + arm systems |
| **RUA Robot-Arm MCP Sandbox** | [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) (direct link to [§4.1 Experimental Matrix](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)) | Delivers a zero-dependency pure-Python 3 runnable implementation: single-writer FIFO, JSONL idempotency ledger, `safe_frame_age`, `reset_estop(operator_ack)`, `UNKNOWN_STATE`, and dual-frame `TemporalVerifier` |
| **Quaddle Harness Practice** | [Ch. 9: Harness Architecture](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Ch. 10: Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [Ch. 11: OpenCat Bridge](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Ch. 12: System ID & Tiered Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | Provides the 30-episode `fixed/step/event` fault matrix, `PlannerBackend max_retries=0`, unthrottled `stop` / `estop`, and Level 0–4 staged deployment gates |

## 7. Reproducible In-Repo Projects for Hands-On Practice \{#hands-on}

While this repository does not yet ship an end-to-end physical 29-DoF humanoid VLM closed-loop deployment, it already provides reproducible hands-on entry points covering every architectural layer—from zero-GPU protocol sandboxes to multi-skill bipedal locomotion:

- **LLM Tool Calling + Vision Closed Loop (Introductory Reference)**: [CS123 Chapter 7: Language Control](/docs/practices/quadruped/cs123/llm-control) (currently in Chinese) and [Chapter 8: Visual Ball-Chasing Perception](/docs/practices/quadruped/cs123/perception) (currently in Chinese) — demonstrate wrapping low-level gaits into Tool APIs and decomposing multi-step tasks via Function Calling / ReAct loops.
- **Bipedal Multi-Skill Policy Pool & Curriculum Learning**: [MicroDuck RL Tutorial](/docs/practices/humanoid/microduck-rl/) (currently in Chinese), [Experiment Notes & Creative Motions](/docs/practices/humanoid/microduck-rl/experiment-notes) (currently in Chinese), and [12-Step Wall-Jump & Roll Curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) (currently in Chinese) — build standalone skill policies for walking, stand-up, picking, kicking, and rolling plus chained curricula; note accurately that **the 18 mode playbacks in the MicroDuck historical records do not imply that all 18 motions passed completion acceptance** (see the fixed-condition filtering notes in `experiment-notes.md`).
- **Full-Size Humanoid Locomotion & Hierarchical WBC**: [Unitree G1 Humanoid Locomotion Overview](/docs/practices/humanoid/unitree-g1/) (currently in Chinese) and [3. AMP, Get-Up & GR00T Whole-Body Control](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (currently in Chinese) — examine 12-DoF stateless LSTM deployment, 29-DoF AMP push records, and the SONIC Latent Action hierarchical interface.
- **Lightweight VLA Layering & Embodied Harness (Quadruped Reproducible)**: [Quaddle Chapter 6: VLA Hierarchical Architecture & Data Engineering](/docs/practices/quadruped/quaddle-mujoco/vla-data), [Chapter 9: Harness Architecture & Five-Element Split](/docs/practices/quadruped/quaddle-mujoco/robot-harness), and [Chapter 10: Fault Injection & VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) — complete the "navigation → fault gates → independent verification → serial dry-run" loop on CPU (`--skill-backend expert`) or with 10 GB VRAM (SmolVLA).
- **Zero-GPU Protocol Contract & Fault-Recovery Sandbox (Robot Arm)**: [RUA Robot-Arm MCP Sandbox](/docs/practices/robot-arm/rua-mcp-sandbox) — zero third-party dependencies, running `17` deterministic unit tests and a full `10`-scenario × `naive/harness` comparison in seconds to verify `UNKNOWN_STATE`, idempotent replay, and dual-frame `TemporalVerifier`.
- **Zero-Setup Browser Online Simulation Lab**: Open the [Online Simulation Lab](/simulation), select **Unitree G1**, **Unitree H1**, **Unitree H1-2**, or **MicroDuck**, steer with `WASD / QE`, and press **`P`** to trigger closed-loop external pushes and stepping recovery (stateless LSTM / PPO running live in browser WASM MuJoCo).

### Verification Boundary Statement \{#verification-boundary}

:::note[Honesty Statement and Physical Robot Safety Boundaries]
- **Architectural Blueprints Are Not Deployed Code**: The JSON skill contract in §2, Behavior Tree topology in §3, and Python gate-arbitration snippet are **conceptual engineering blueprints** illustrating interfaces and invariants aligned with RUA Chapter 2, and do not represent a ready-to-deploy 29-DoF physical humanoid task-planning service inside this repository.
- **Zero Fabricated Metrics Pledge**: This page **reports no unmeasured physical-humanoid long-horizon task success rates, end-to-end VLM inference latencies, concurrency throughput numbers, or external benchmark rankings**.
- **Provenance of Verified Numbers**: All quantitative figures cited here trace strictly to existing repository documentation and source code—Quaddle Harness / `OpenCatBridge` (`0.25 s` frame age, `0.045 m` localization residual, `0.085 m` station tolerance, `60.0 s` stage budget, `timeout=20 s / max_retries=0`, `watchdog_timeout_s=1.5 s`, 30-episode `8/8` zero false completions vs `step` `2/8` with `6` false completions, `combined` `11.3 s` stale first frame); RUA Robot-Arm MCP Sandbox (10-scenario `naive` `gt_ok=2/10, false_completion=8` vs `harness` `gt_ok=8/10, false_completion=0`, `rpc_timeout` error `0.33106 m` vs `0.00024 m`); Unitree G1 (12-DoF browser `pushSpeed=0.55 m/s`, `minZ>0.65 m`, `minUp>0.90`, stateless LSTM `127 KB / max_err=1.19e-6`; 29-DoF AMP `300 N` recovery vs `560 N` knockdown lifting only to `~0.20 m` in `12 s`, plus RSI delayed-reset fake stand-up trap); MicroDuck (`±0.3 m/s` walking and `±0.15 m/s` pick pushes, heel `20 mm` behind ankle axis, `280 g` head ~`38%` of total mass, CoM cap `±15 mm`, and the exact note that *"the 18 mode playbacks in the historical records do not imply that all 18 motions passed completion acceptance"*).
- **Physical Deployment Prerequisites**: Before energizing real high-power humanoid hardware, teams must complete target-hardware system identification (mass/inertia/friction/motor delay/braking coast-down distance), extrinsic calibration, continuous stand-up verification with delayed resets disabled, and staged progression following [Quaddle Chapter 12 Tiered Acceptance](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance); **no software E-stop or Behavior Tree guardrail can ever substitute for an independent physical E-stop button and hardware Safe Torque Off (STO) circuit**.
:::
