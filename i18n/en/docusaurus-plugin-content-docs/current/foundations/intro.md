---
title: Foundations overview
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
---

# Foundations: build your embodied AI engineering stack by capability

The foundations knowledge map is organized around what downstream hands-on projects need, helping you locate capability gaps across four layers—Brain (decision-making), Cerebellum (motion control), Senses (perception), and Engineering—before diving into the relevant modules.

If you are new to the field, start with the [Introduction](/docs/introduction/intro): it covers embodied AI concepts, history, robot skills, physical platforms, key challenges, the technology stack, and career paths.

## Available modules \{#当前可学习模块}

This overview and most modules listed below (12 of 15 links, including RL, VLA, World Models, RUA, Controllers, VLM, Perception, Simulation, ROS2, and Mechanical structures) are translated; the remaining Chinese-only pages (Motion planning / MoveIt 2, CAN and MCU communication, and Imitation learning) and untranslated sub-chapters display a translation notice when opened.

| Capability layer | Module | Core question | Supports |
| --- | --- | --- | --- |
| Brain: Decision-making | [Reinforcement learning and control](./rl-for-robotics/intro) | How is RL applied to robots, including imitation learning (data-driven policy learning)? | Quadruped, biped, and robot arm projects |
| Brain: Decision-making | [Vision–language–action models (VLA)](./vla/vla-intro) | What are current embodied foundation models doing? | VLA projects |
| Brain: Decision-making | [World models](./world-model/intro) | How are world models applied in embodied scenarios? | VLA projects |
| Brain: Decision-making | [Robot-Use Agents (RUA)](./agentic-robotics/intro) | How do foundation models and coding agents drive and evolve robot systems via tools, verification, and a Harness? | Quadruped, robot arm, and VLA-in-Harness projects |
| Cerebellum: Motion control | [Reinforcement learning for control](./rl-for-robotics/ppo) | How does policy learning connect to continuous control and robot tasks? | Quadruped, biped, and robot arm projects |
| Cerebellum: Motion control | [Controllers](./controllers/intro) | How do you progress from PID and LQR to MPC, impedance control, and ROS2 / simulation integration? | Joint control, trajectory tracking, and mobile robot projects |
| Cerebellum: Motion control | [Motion planning](./robotics-and-ros2/moveit2_basics) | How do you move from robot models and coordinate trees into a MoveIt 2 planning loop? | Robot arm and mobile manipulation projects |
| Senses: Perception | [Vision–language models (VLM)](./vlm/intro) | How do multimodal models understand images and language? | VLA projects |
| Senses: Perception | [Localization, touch, and sensor calibration](./perception/placeholder) | How does a robot perceive its environment, contact states, and sensor reliability? | Mobile manipulation, quadruped, and humanoid projects |
| Senses / Engineering | [Sensor calibration and sim2real](./perception/sensor-calibration-sim2real) | How do coordinate frames, timestamps, and extrinsic errors affect real-robot closed loops? | Hardware deployment, sim2real, and data replay |
| Engineering | [Simulation tools](./simulation/intro) | How do you run robots in simulation? | All hands-on projects |
| Engineering | [ROS2](./robotics-and-ros2/intro) | How do coordinate transforms, FK/IK, tf2, URDF, and MoveIt 2 connect into one system? | Robot arm, quadruped, and all hands-on projects |
| Engineering | [CAN and MCU communication](./communication/can-mcu) | How do the host computer, MCU, and actuators communicate reliably? | Hardware deployment and hardware integration |
| Engineering | [Mechanical structures](./hardware/placeholder) | How do links, joints, motors, and end effectors form a robot body? | Platform selection and hardware projects |
| Engineering | [Imitation learning](./rl-for-robotics/imitation-learning) | How do you train policies from demonstration data? | LeRobot, VLA, and robot arm projects |
