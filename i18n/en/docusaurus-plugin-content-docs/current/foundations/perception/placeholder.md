---
title: "Localization, touch, and perception systems overview"
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
description: "Overview of embodied AI perception systems: proprioception, visual/depth/LiDAR localization, tactile and foot contact estimation, multi-sensor fusion, and calibration learning path."
---

# Localization, touch, and perception systems overview

Robots do not live directly inside clean simulated state vectors; they operate on **timestamped, frame-referenced, noisy, and delayed sensor data streams**. A perception system is responsible both for understanding the external 3D world (vision, depth, point clouds, and semantics) and for accurately estimating the robot's own state and contact forces (proprioception, state estimation, and touch).

## 1. Three-layer architecture of embodied perception \{#architecture}

| Perception layer | Typical sensors | Output signals | Core role |
| :--- | :--- | :--- | :--- |
| **Proprioception** | Joint magnetic encoders, IMU (gyroscope + accelerometer), motor phase currents | Joint angles/velocities, body angular velocity, gravity projection, estimated torque | Essential foundation for 50–1000 Hz motion control and state estimation |
| **Contact & Tactile** | Foot pressure switches, 6-axis force/torque sensors, visuo-tactile sensors (e.g., GelSight) | Foot ground-contact state, normal/tangential contact forces, slip, and local geometry | Legged gait switching, slip prevention, compliant arm assembly, and preventing object crushing |
| **Exteroception** | RGB / RGB-D cameras, 3D LiDAR, event cameras | Images, depth maps, local elevation maps, 3D point clouds, and semantic features | Obstacle traversal perception, SLAM localization and mapping, object detection, and VLA decision inputs |

## 2. Core problems in localization and state estimation \{#localization-state-estimation}

1. **Legged and mobile base state estimation**: During high-speed motion, pure wheel or leg odometry accumulates drift from slip, while pure IMU integration diverges within seconds. In engineering practice, **EKF / UKF or a factor graph** typically fuses high-rate IMU data (200–1000 Hz), kinematic foot-contact constraints, and lower-rate visual/LiDAR odometry (10–30 Hz).
2. **Privileged information and implicit estimation (RL approach)**: In reinforcement-learning locomotion control, the policy often cannot directly observe exact base linear velocity or ground friction coefficients. **Asymmetric Actor-Critic** or **observation history encoding (RMA / Teacher-Student)** is commonly used so the policy can implicitly infer velocity and terrain properties from recent frames of proprioceptive observations.
3. **Timestamp and coordinate frame alignment**: Even a 20–50 ms clock offset or a few degrees of camera–IMU extrinsic calibration error can cause dynamic grasping to miss the target or misalign the elevation map with foot placements—one of the subtlest sources of Sim2Real performance drops.

## 3. Tactile sensing and contact-rich manipulation \{#tactile}

During insertion, unscrewing caps, grasping fragile objects, or blind locomotion over complex terrain, pure vision is often occluded by the hand or robot body:

- **Foot contact estimation**: Quadrupeds without foot force sensors typically use a **generalized momentum observer** or motor current residuals to estimate contact forces, combined with sudden spikes in foot acceleration to detect touchdown.
- **Manipulation touch**:
  - *Low-dimensional arrays / force-torque sensors*: Output 6-axis forces and torques directly ($F_x, F_y, F_z, \tau_x, \tau_y, \tau_z$), integrating naturally with [impedance and force control](/docs/foundations/controllers/impedance-force-control);
  - *Visuo-tactile sensors (e.g., GelSight / DIGIT)*: Use a miniature camera to capture elastomer surface deformation, outputting high-resolution contact textures and slip vectors that can feed directly into multimodal encoders for imitation learning or VLA policies (see [Visuo-tactile sensing & dexterous manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation)).

## 4. Perception learning path on this site \{#learning-path}

This section features 6 engineering deep-dive topics and 1 multimodal vision topic, recommended in problem-driven order (this overview, chapters 1–6, and the VLM guide—along with linked pages such as VLA foundation models, impedance and force control, and the mobile manipulation and navigation roadmap—are available in Chinese, English, and Italian; among the related projects below, Petoi Quaddle VLA and visual localization is available in Chinese and English, while CS123 Chapter 8 is currently in Chinese only and will display a Chinese fallback notice when opened on non-Chinese locales):

| Topic | Core problem addressed | Translation status | Interactive / further reading |
| :--- | :--- | :--- | :--- |
| [1. Sensor calibration and Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) | How coordinate transforms, time synchronization, and extrinsic calibration errors break real-robot closed-loop control | ZH / EN / IT | [Sensor Calibration Playground](/perception/sensor-calibration-playground) |
| [2. Odometry, timestamps, and state estimation](/docs/foundations/perception/odo-timestamps-state-estimation) | Odometry drift, multi-rate sensor alignment, and practical sensor-fusion state estimation | ZH / EN / IT | — |
| [3. Camera, LiDAR, and IMU extrinsics and projection](/docs/foundations/perception/sensor-projection) | Pinhole model, distortion correction, point-cloud-to-image projection, and hand-eye extrinsic calibration | ZH / EN / IT | — |
| [4. Online calibration, evaluation, and fault diagnosis](/docs/foundations/perception/online-calibration-diagnosis) | Runtime drift detection, online extrinsic fine-tuning, and common perception fault checklists | ZH / EN / IT | — |
| [5. Visuo-tactile sensing & dexterous manipulation](/docs/foundations/perception/tactile-and-dexterous-manipulation) | GelSight/DIGIT photometric stereo and slip detection, hybrid position/force & admittance control, dexterous hand retargeting, and tactile simulation trade-offs | ZH / EN / IT | [Impedance and force control](/docs/foundations/controllers/impedance-force-control) |
| [6. Visuo-tactile simulation engines & open tactile skins](/docs/foundations/perception/tactile-simulation-and-skins) | TACTO / Taxim / TacEx simulator evolution and trade-offs, glue-free replaceable AnySkin magnetic skin, selection matrices, and drift troubleshooting | ZH / EN / IT | [Force-aware & visuo-tactile VLA](/docs/foundations/vla/tactile-and-force-aware-vla) |
| [Vision-Language Models (VLM)](/docs/foundations/vlm/intro) | How ViT visual representations, vision-language alignment, and multimodal understanding connect to VLA | ZH / EN / IT | [VLA foundation models](/docs/foundations/vla/vla-intro) |

## Related projects \{#related-practices}

- [CS123 Chapter 8: Visual perception and closed-loop ball tracking](/docs/practices/quadruped/cs123/perception)
- [Petoi Quaddle From Zero to One · VLA and visual localization](/docs/practices/quadruped/quaddle-mujoco/vla-data)
- [Mobile manipulation and navigation roadmap](/docs/practices/mobile-manipulation/placeholder)
