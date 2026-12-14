---
title: "1. Digital Twin: Official URDF to MuJoCo Closed-Chain Model"
sidebar_position: 2
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Understand Petoi Quaddle's four-servo parallel four-bar linkage, passive spring and wheel-foot approximations, balanced stance setup, coordinate conventions, and infinite ground rendering."
---

# 1. Digital Twin: Official URDF to MuJoCo Closed-Chain Model

Most quadruped tutorials assume 12-DoF serial legs where every joint is directly actuated and maps straight from URDF to a physics engine. **Petoi Quaddle is fundamentally different**: it has only **four active servos**, relying on a closed parallel four-bar linkage per leg, passive elastic support, and wheel-tipped feet.

This chapter builds **Layer L0**: faithfully adapting the official URDF into a stable MuJoCo & browser WebAssembly model and verifying standing, walking, and stopping.

## Three Physical Traits of Quaddle \{#mechanism}

Inspecting `codes/practices/quadruped/quaddle-mujoco/build_model.py` and `models/scene.xml` reveals three core modeling decisions:

1. **Closed-loop linkage via `<equality><connect>`**: Standard URDF trees cannot represent kinematic loops. The adapter keeps official STL geometry and inertia while closing each thigh–leg four-bar loop explicitly (`< 2 mm` closure residual).
2. **Passive torsion spring approximation**: Physical elastic support is approximated with passive torsional joint springs; hardware preload, hysteresis, and servo deadband are not yet calibrated (see [Appendix C](./physical-limits)).
3. **Directional wheel-foot contact**: Replacing isotropic spherical feet (~14 mm/s cap) with wheel-like contact dynamics raised open-loop walking speed to 70–113 mm/s—on underactuated robots, **contact fidelity dominates controller cleverness**.

:::warning[Coordinate Convention: Forward is World −Y]

In this MuJoCo model, the robot's initial **forward direction is world −Y**, lateral is **X**, and vertical up is **+Z**. Every gait, PPO reward, VLA bearing formula, and Harness corridor waypoint follows `-Y` forward—never copy `+X` forward formulas blindly.

:::

## Balanced Stance & Local Startup \{#setup}

Quaddle's raw power-on pose pitches forward (`5.7°` crouch). The adapted controller establishes stable contact over a 2-second standing settle phase using a calibrated startup support bias, followed by a 1.5-second smooth gait ramp.

From `codes/practices/quadruped/quaddle-mujoco/` (after pulling LFS meshes and installing `.venv` per the [overview](./index.md#安装和运行)):

```bash
# macOS viewer (sets up mjpython and uv dynamic library paths)
./run.command --mode walk

# Linux viewer
.venv/bin/python run_sim.py --mode walk

# Rebuild models/scene.xml from the pinned official URDF
.venv/bin/python build_model.py
```

Viewer controls: `W` walk, `S` smooth stop & stand, `R` reset, `Space` pause/resume, `M` cycle stand/sway/walk, mouse drag/wheel to orbit and zoom. Motion arises purely from the four servo position targets and ground friction—never external base forces.

## Infinite Checkerboard Floor \{#infinite-floor}

![After 120 seconds of continuous walking, the camera tracks the robot and the checkerboard floor stays visible](@site/docs/practices/quadruped/quaddle-mujoco/figs/ground-long-walk.webp)

Early scenes used `size="2 2 0.1"`, making the rendered floor vanish once the robot walked beyond 2 m. Setting the first two dimensions to zero with `texuniform="true"` renders an infinite ground plane with constant world-space tile size without altering friction or collisions:

```xml
<material name="floor" texture="grid"
          texuniform="true" texrepeat="16 16" reflectance="0.12" />
<geom name="ground" type="plane" size="0 0 0.1"
      material="floor" contype="1" conaffinity="2"
      friction="0.8 0.002 0.0001" />
```

## Baseline Walking Checks & Provenance \{#validation}

Four legs follow quarter-cycle staggered phases (`~1.94 Hz`, nominal amplitudes `23°` front / `28°` rear). Run the baseline verification suite:

```bash
.venv/bin/python validate_walk.py --seconds 60
.venv/bin/python run_sim.py --validate --duration 30
.venv/bin/python search_natural.py --compare
.venv/bin/python render_demo.py --seconds 14 --output quaddle-coordinated
```

| Default-ground check | Measured result |
| :--- | :--- |
| 60 s continuous forward walk | `~4.51 m` (`~0.075 m/s` average) |
| Max lateral drift | `~4.7 cm` |
| Body height std (vs previous gait) | Reduced `1.67 mm → 0.66 mm` |
| Mean contact slip speed | Reduced `0.059 m/s → 0.047 m/s` |
| Body hits, warnings, artificial forces | All `0` |
| Stop check steady-state speed | `< 0.001 m/s` |

Pinned upstream files and MIT license live in `original/` (commit `d5ed8ccfd238f98c2c47eb47658ed23232b1a74d`, checksums in `source_manifest.json`).

## Exercises \{#exercise}

1. Run `search_natural.py --compare` and compare speed, bounce, and slip against `reference/previous-gait.json`. Why does a slightly slower, lower-bounce gait work far better once vision or VLA is added?
2. Run `validate_walk.py --seconds 20 --sensitivity` with uniform friction `0.6` and `1.0` to observe which metric fails first.

Continue to [Chapter 2: Gaits & 46-Skill Controller Deck](./controller-skills).
