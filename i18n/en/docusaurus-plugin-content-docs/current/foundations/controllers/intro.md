---
title: "0. Controllers overview"
sidebar_position: 1
displayed_sidebar: foundationsControllersSidebar
---

# 0. Controllers overview

Controllers sit at the layer of a robot system closest to the actuators. Higher-level models decide *what* to do, motion planning decides *how* the robot should move, and the controller makes the motors, joints, and end effectors actually follow the desired trajectory stably.

This tutorial is not a pure-math course on control theory; it builds an engineering progression:

```text
Error feedback
  -> PID / PD
  -> Discrete control and saturation
  -> State space and LQR
  -> Trajectory tracking
  -> MPC
  -> Impedance and force control
  -> ROS2 / simulation / RL / VLA integration
  -> Optimal control & motion-gen stack (Pinocchio / Crocoddyl / cuRobo)
```

After completing this series, you should be able to answer these questions:

- Why do robot tasks require closed-loop control?
- What problem does each of the three PID terms solve, and why does tuning cause oscillation, overshoot, or sluggish response?
- Why do real engineering systems have to care about sampling frequency, units, saturation, filtering, and integral windup?
- What additional model information do LQR and MPC exploit compared with PID?
- Why is pure position control insufficient for contact-rich tasks?
- How do controllers connect to MoveIt 2, `ros2_control`, MuJoCo, reinforcement learning policies, and VLA actions?
- Which layer do Pinocchio, Crocoddyl, and NVIDIA cuRobo each solve, and how do you choose among them by DoF, contact switching, and compute platform?

## Chapters \{#课程章节}

This overview and all Chapters 1–9 linked below are translated.

| Chapter | Topic | What you will learn |
|---|---|---|
| [1. Closed-loop control and PID](./feedback-pid) | Build control intuition from error feedback | Open-loop vs. closed-loop, P / I / D terms, PD joint control |
| [2. PID engineering](./pid-engineering) | Turn equations into reliable code | Discretization, saturation, anti-windup, derivative filtering, tuning workflow |
| [3. LQR](./state-space-lqr) | From single error to system state | State variables, linearization, Q and R weights, feedback gain |
| [4. Trajectory tracking](./trajectory-tracking) | Track a time-varying trajectory | Position / velocity / acceleration targets, feedforward + feedback, timing synchronization |
| [5. MPC](./mpc) | Receding-horizon optimization under constraints | Prediction horizon, cost functions, dynamics constraints, real-time solving |
| [6. Impedance and force control](./impedance-force-control) | Let robots contact the environment safely | Stiffness, damping, compliance, end-effector contact forces |
| [7. System integration](./integration) | Connect to real robot software stacks | `ros2_control`, MoveIt 2, MuJoCo, RL / VLA action interfaces |
| [8. Practice roadmap](./practice-roadmap) | Training plan from simulation to projects | Exercises, troubleshooting checklists, interview questions |
| [9. Optimal control & motion-gen stack](./optimal-control-and-motion-gen-stack) | Bridge equations and modern open-source stacks | Pinocchio analytical derivatives, Crocoddyl FDDP/BoxFDDP, cuRobo GPU collision-free trajectory optimization, and selection matrix |

## Where controllers fit in the control stack \{#控制栈位置}

A typical robot system can be divided into four layers:

| Layer | Inputs | Outputs | Common modules |
|---|---|---|---|
| Task layer | Instructions, target objects, scene state | Subtasks or target poses | VLA, LLM planner, finite state machines |
| Planning layer | Target poses, maps, robot model | Paths, trajectories, contact sequences | MoveIt 2, cuRobo, RRT, CHOMP, gait planning |
| Control layer | Desired trajectory, current state | Position / velocity / torque commands | PID, LQR, MPC, impedance control, Pinocchio / Crocoddyl |
| Actuation layer | Control commands | Motor currents, joint motion | Motor drivers, MCU, CAN, EtherCAT |

The core responsibility of a controller is to **reduce the gap between the desired state and the actual state**. This gap may be a joint angle error, an end-effector pose error, a center-of-mass velocity error, or a contact force error.

A common closed-loop form can be written as:

$$
\begin{equation}\label{eq:controllers-loop-law}
u_t = f(x_t, x_t^\*, \dot{x}_t^\*, \theta)
\end{equation}
$$

where $x_t$ is the current state, $x_t^\*$ is the target state, $u_t$ is the control input, and $\theta$ represents the controller parameters. Different controllers mainly differ in how the function $f$ is designed.

## Prerequisites \{#前置基础}

You do not need a complete classical control theory background before starting this tutorial, though it helps to have:

- Comfort reading arrays, loops, and functions in Python / C++.
- Familiarity with basic robotics quantities such as joint angles, joint velocities, torques, and end-effector poses.
- Experience with [Getting started with MuJoCo](/docs/foundations/simulation/mujoco) (currently in Chinese), or at least an understanding of how a simulator steps forward.
- If working with robot arms, a basic grasp of [Kinematics and coordinate transforms](/docs/foundations/robotics-and-ros2/kinematics_transform) (currently in Chinese).

If you want to get hands-on right away, start with [Actuators and PD control](/docs/practices/quadruped/cs123/pid-control) (currently in Chinese). That chapter runs single-joint closed-loop response, overshoot, damping, and steady-state error experiments, making it the best first building block for understanding controllers.
