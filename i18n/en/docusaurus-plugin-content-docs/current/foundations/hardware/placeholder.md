---
title: "Mechanical structures and actuator selection"
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
description: "Embodied AI hardware fundamentals: degrees of freedom and morphology, motors and gearboxes (QDD / harmonic / planetary), end-effectors and dexterous hands, and robot selection trade-offs."
---

# Mechanical structures and actuator selection

Algorithms ultimately act on the physical world through mechanical structures that transmit force and displacement. Understanding a robot's degrees of freedom, transmission chain, actuator characteristics, and mass distribution not only guides real-hardware selection, but also directly affects simulation modeling (URDF / MJCF), reward design, and Sim2Real success.

## 1. Morphology and degrees of freedom (DoF) design \{#morphology-dof}

A robot's mechanical morphology determines its workspace, dynamic behavior, and control difficulty:

| Morphology | Typical DoF | Physical characteristics | Core control and learning challenges |
| :--- | :--- | :--- | :--- |
| **Tabletop robot arm** | 6–7 DoF (single arm) + 1–2 DoF gripper | Fixed base, rigid kinematic chain, high-precision position control | Collision avoidance, contact force control, long-horizon manipulation generalization |
| **Quadruped robot** | 12 DoF (3 DoF per leg: Hip Roll / Pitch + Knee) | Floating base, four-point static/dynamic support | Complex-terrain gaits, foot slip, external disturbance rejection |
| **Two-wheeled legged / wheel-legged** | 6–8 DoF (leg joints + hub motors) | Underactuated inverted pendulum + high-speed wheeled cruising | Continuous dynamic balance, obstacle jumping, and velocity–pitch coupling |
| **Bipedal / humanoid** | 12 DoF (lower body only) up to 29–43+ DoF (full body with dexterous hands) | High center of mass, narrow support polygon, multi-contact switching | High-dimensional coordination, energy efficiency, fall recovery, and whole-body manipulation |

- **Serial kinematic chains vs. closed-loop linkages**: Most industrial arms and mainstream legged robots use serial kinematic trees (naturally expressed in URDF). Some lightweight robots (such as [Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/) or parallel ankle pushrod linkages on certain humanoids) contain closed four-bar linkages, which must be explicitly closed in MuJoCo using `<equality><connect>` constraints.
- **Mass centralization (low leg inertia)**: Highly dynamic legged robots place hip, thigh, and calf drive motors as close to the hip/torso as possible (transmitting torque to the knee via linkages or timing belts), reducing distal swing inertia so rapid stepping and landing impacts are easier to control.

## 2. Motors and gearboxes: actuators set the control ceiling \{#actuators}

At the core of every robot joint is a combination of **motor + gearbox + encoder + driver**. Different gear ratios lead to vastly different backdrivability and force-control performance:

| Transmission type | Typical gear ratio | Strengths | Limitations | Typical applications |
| :--- | :---: | :--- | :--- | :--- |
| **Quasi-Direct Drive (QDD, outer-rotor brushless + single-stage planetary gearbox)** | `6:1 – 12:1` | Low reflected inertia, high backdrivability, impact resistance, phase-current torque estimation | High heating under sustained high torque, no self-locking when unpowered | Unitree Go2 / G1, MIT Cheetah, wheel-legged robots |
| **Harmonic drive (strain-wave gear)** | `50:1 – 160:1` | Zero backlash, high repeatability, high reduction ratio, compact form factor | Low impact tolerance, non-backdrivable, requires external torque sensors | Collaborative robot arms, some industrial humanoid upper bodies |
| **Bus servos (e.g., Feetech / Dynamixel)** | `100:1 – 300:1` | Integrated driver and magnetic encoder, low cost, easy wiring | Pronounced gear backlash, thermal drift, voltage sag, and nonlinear friction | SO-101, Pupper, MicroDuck, tabletop teaching platforms |

- **Reflected rotor inertia (armature)**: Motor rotor inertia $J_m$ reflected to the joint output shaft across gear ratio $N$ is amplified by $N^2$ ($J_{\text{ref}} = N^2 J_m$). If `armature` is omitted in MJCF during simulation, the policy can easily jitter or diverge on real hardware.
- **Voltage sag and high-fidelity actuator modeling**: Low-cost servos experience battery voltage sag, static Coulomb friction, and gear backlash when multiple joints exert torque simultaneously (see the BAM actuator and backlash modeling in [MicroDuck RL](/docs/practices/humanoid/microduck-rl/) (currently in Chinese)).
- **In-depth topic derivations**: For full mechanical derivations of Quasi-Direct Drive (QDD), harmonic drives (strain-wave gears), linear actuators (ball screw vs. planetary roller screw), and serial bus servos (Feetech STS3215), along with low-cost teleoperation architecture comparisons and a CAN-FD / EtherCAT bus selection matrix, see [Actuators, teleoperation & bus selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture).

## 3. End-effectors and sensor mounting \{#end-effectors}

- **Two-finger parallel gripper**: Low control dimensionality (1 DoF), durable, and well-suited for imitation learning (such as ALOHA and SO-101), covering over 80% of pick-and-place and tabletop manipulation tasks.
- **Multi-finger dexterous hand (6–20+ DoF)**: Supports in-hand reorientation, tool use, and multi-finger coordination, but comes with complex contact modeling and higher sensor and calibration maintenance costs (for a cross-platform comparison of open-source dexterous hands, bimanual arms, and low-cost humanoids, see [Open-source robot hardware ecosystem](/docs/foundations/hardware/open-source-hardware-ecosystem)).
- **Mechanical sensor mounting**: The stiffness of mounts for cameras (wrist first-person + fixed third-person cameras), IMUs, and LiDAR directly determines extrinsic stability—flexible mounts introduce high-frequency vibration and extrinsic drift during fast locomotion (see [Sensor calibration and Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real)).

## 4. Simulation modeling and hardware selection checklist \{#checklist}

When bringing a real robot accurately into simulation (or selecting hardware for teaching and research), focus on checking the following 6 items:

1. **Mass / center of mass (CoM) / inertia**: CAD exports frequently omit batteries, wiring harnesses, and onboard compute weights, causing forward/backward pitch bias on the real robot.
2. **Joint limits and zero-position definition**: Verify that positive joint directions, soft limits, and real encoder zero offsets match identically between URDF/MJCF and physical hardware.
3. **Peak torque–speed envelope**: Constrain simulation outputs with the real motor's torque–speed curve so policies do not learn "super-physical" motions.
4. **Control and communication bandwidth**: Identify the maximum stable closed-loop frequency supported by the low-level bus (CAN / CAN-FD / UART serial / EtherCAT) (see [CAN and MCU communication](/docs/foundations/communication/can-mcu)).
5. **Maintenance and spare-part costs**: For teaching and algorithm validation, prioritize open-source platforms with easy 3D printing or standardized off-the-shelf parts (such as SO-101, Pupper, and MicroDuck).
6. **Collision geometry simplification**: Approximate physics collision shapes with capsules, spheres, and boxes while keeping visual meshes strictly for rendering; this substantially increases parallel throughput and reduces contact-solver singularities.

## Further reading and related projects \{#next-steps}

Linked chapters without an English translation yet will open in Chinese with a translation notice.

- **Low-level communication and controllers**: [Actuators, teleoperation & bus selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) · [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Open-source robot hardware ecosystem](/docs/foundations/hardware/open-source-hardware-ecosystem) · [CAN and MCU communication](/docs/foundations/communication/can-mcu) (currently in Chinese) · [Controllers: PID → LQR → MPC](/docs/foundations/controllers/intro)
- **Modeling and projects**: [CS123 Chapter 4: Building a quadruped MJCF](/docs/practices/quadruped/cs123/quadruped-mjcf) (currently in Chinese) · [Flamingo body and actuator modeling](/docs/practices/humanoid/flamingo-isaaclab/robot-and-env) (currently in Chinese) · [SO-101 + LeRobot real-robot tutorial](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (currently in Chinese)
