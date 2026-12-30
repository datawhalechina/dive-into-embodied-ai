---
title: "Mapping & Autonomous Navigation Lab (SLAM + Nav2)"
sidebar_position: 2
displayed_sidebar: practicesMobileManipulationSidebar
description: "Engineering guide to autonomous navigation with ROS 2 Jazzy, SLAM Toolbox, and Nav2: REP-105 TF tree and time synchronization, SLAM mapping and posegraph serialization, AMCL KLD localization, Costmap 2D plugins and exponential inflation math, Nav2 global/local planners (NavFn / Smac / RPP / DWB / MPPI), BehaviorTree.CPP scheduling, and troubleshooting."
---

# Mapping & Autonomous Navigation Lab (SLAM + Nav2)

Getting a mobile robot safely, reliably, and repeatably from point A to point B is the geometric foundation for both Vision-Language Navigation (VLN) and mobile manipulation. Whenever low-level localization drifts, timestamps skew, stale costmap ghosts accumulate, or recovery behaviors clip the environment, even the strongest high-level foundation model or grasping policy will fail before reaching its target.

Taking **ROS 2 (Jazzy syntax conventions) + SLAM Toolbox + Nav2** as its engineering backbone, this guide breaks down the autonomous navigation dataflow, coordinate tree and time synchronization, mapping and localization loops, Costmap 2D plugins and inflation cost math, global and local planner selection with YAML tuning pitfalls, default BehaviorTree.CPP scheduling, and high-frequency troubleshooting.

> **ROS 2 Jazzy Plugin Naming Note**: Starting with ROS 2 Jazzy, plugin names in Nav2 parameter files uniformly use double-colon namespaces (for example, `nav2_smac_planner::SmacPlannerHybrid`) rather than the slash syntax from older releases (Iron and earlier, e.g., `nav2_smac_planner/SmacPlannerHybrid`). Always verify plugin separators and parameter renames first when migrating YAML configs across releases.

---

## 1. Standard Autonomous Navigation Dataflow and Coordinate Tree \{#nav2-pipeline}

Autonomous navigation is not a single algorithm; it is a network of closed-loop servers wired together by a **`tf2` coordinate tree + dual-layer costmaps + an asynchronous behavior tree**. A typical runtime dataflow looks like this:

```mermaid
flowchart LR
    subgraph SENS["Sensing & State Estimation"]
        S["Sensors<br/>LiDAR / Depth Camera / IMU / Wheel Encoders"]
        EKF["Odometry / EKF Fusion<br/>robot_localization<br/>Publishes odom → base_link and /odom"]
        LOC["Localization / Mapping<br/>SLAM Toolbox or AMCL<br/>Publishes map → odom"]
    end

    subgraph MAP["Costmap Layers (Costmap 2D)"]
        GCM["Global Costmap<br/>map frame · Static Map + Obstacles + Inflation"]
        LCM["Local Costmap<br/>odom frame · Rolling Window + Obstacles/Voxel + Inflation"]
    end

    subgraph NAV["Nav2 Planning & Scheduling Core"]
        BT["BT Navigator<br/>BehaviorTree.CPP<br/>Periodic Replanning & Tiered Recovery"]
        PS["Planner Server<br/>NavFn / SmacPlannerHybrid"]
        CS["Controller Server<br/>RPP / DWB / MPPI"]
    end

    subgraph POST["Velocity Post-Processing & Safety Guardrails"]
        VS["Velocity Smoother<br/>Velocity & Acceleration Envelope Clamping"]
        CM["Collision Monitor<br/>Near-Field Safety Polygon / PointCloud Interception"]
        BASE["Base / Legged Low-Level Motion Controller"]
    end

    S --> EKF
    S --> LOC
    S --> GCM
    S --> LCM
    EKF -->|"odom → base_link"| LOC
    EKF -->|"odom → base_link"| LCM
    LOC -->|"map → odom"| GCM
    GCM --> PS
    LCM --> CS
    BT -->|"ComputePathToPose"| PS
    PS -->|"Global Path"| BT
    BT -->|"FollowPath"| CS
    CS -->|"cmd_vel_nav"| VS
    VS -->|"cmd_vel_smoothed"| CM
    CM -->|"cmd_vel"| BASE
    EKF -.->|"State feedback"| CS
    CM -.->|"Collision warning / stop"| BT
```

### 1.1 REP-105 Single-Parent TF Tree and Cross-Rate Time Synchronization \{#rep105-tf2}

ROS 2 navigation strictly follows the **REP-105** coordinate-frame convention (see [tf2 Coordinate Transforms](/docs/foundations/robotics-and-ros2/tf2) (currently in Chinese) for fundamentals). Understanding the division of labor between the two dynamic transforms is the first prerequisite for diagnosing drift, ghosting, and pose jumps:

| Transform Edge | Typical Publisher | Continuity & Drift Characteristics | Role in the Navigation Stack |
| :--- | :--- | :--- | :--- |
| **`odom → base_link`** | Wheel/legged odometry or `robot_localization` EKF (fusing IMU) | **Locally continuous and smooth, but inevitably drifts over time** | Supports the Local Costmap rolling window and high-rate local controller tracking, preventing localization jumps from disrupting velocity commands |
| **`map → odom`** | SLAM Toolbox (mapping/localization mode) or AMCL | **Eliminates global cumulative drift, but allows small discrete jumps** | Anchors the global static map, waypoint goals, and Global Costmap to real physical space |
| **`base_link → <sensor>`** | `robot_state_publisher` (URDF) or static broadcaster | Rigid fixed extrinsics (if an arm is mounted, extends into `arm_base → ... → end_effector`) | Projects laser scans, depth point clouds, and IMU measurements accurately into the body and map frames |

**Hard single-parent constraint in `tf2`**: In `tf2`, every child frame **can have only one parent**. Common engineering failures include:
1. **Dual broadcasters fighting over `map → odom`**: Launching `slam_toolbox` and `amcl` simultaneously (or running two odometry-fusion nodes both publishing `odom → base_link`) causes severe tearing and flickering of laser scans and the robot model in RViz;
2. **Inverted extrinsic direction across branches**: Reversing the rotation or sign of `base_link → lidar_link` (see [Cameras, LiDAR, and IMU Extrinsics & Projection](/docs/foundations/perception/sensor-projection)) amplifies into pronounced ghosting on distant corners—a yaw extrinsic error $\delta$ produces roughly $d\tan\delta$ lateral offset at distance $d$.

**Cross-rate timestamps and `transform_tolerance` risks**: LiDARs, depth cameras, IMUs, and odometry sample at different rates and arrive asynchronously over DDS (see [Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation)). Every message relies on `header.stamp` to query interpolated poses from the `tf2` buffer at that exact acquisition time:
- **Inconsistent clock sources**: Forgetting to set `use_sim_time: true` uniformly in simulation, or missing NTP/PTP synchronization across multi-host hardware, directly triggers `Extrapolation into the future/past` errors, causing point clouds to be dropped or controllers to pause;
- **`transform_tolerance` too small** (Nav2 Costmap default `0.3` s): Triggers frequent TF timeout errors and stop-and-retry pauses during brief CPU spikes or network packet drops;
- **`transform_tolerance` too large**: Suppresses warnings on the surface while silently applying **stale poses** to newly arrived laser scans—during rapid in-place rotation (angular velocity $\omega$), even a brief lag $\Delta t$ swings a wall at range $d$ off by roughly $d\,\omega\,\Delta t$, smearing curved "ghost walls" into the costmap.

> **Engineering rule**: Ensure monotonic, synchronized clock sources and accurate `odom`/extrinsic calibration first before deciding whether to modestly relax `transform_tolerance`; **never inflate the tolerance to mask real clock latency or process stalls**.

---

## 2. SLAM Mapping and AMCL Localization Loop \{#slam-localization}

Before deploying navigation, commit to an explicit runtime strategy: **during mapping**, you need simultaneous mapping and drift correction (SLAM); **during normal operation**, choose one—either `map_server` + **AMCL** (using a static occupancy grid) or **SLAM Toolbox localization mode** (using a serialized pose graph). Both paths **publish `map → odom` and must never run concurrently**.

### 2.1 Online Mapping and Pose-Graph Serialization (SLAM Toolbox) \{#slam-toolbox}

**SLAM Toolbox** is the standard 2D laser SLAM solution in ROS 2, built around a clean front-end / back-end split:
- **Front-end (Scan Matching)**: Uses the `odom` transform as an initial prior and performs correlative/optimization-based scan matching between consecutive keyframe laser scans to estimate relative motion and suppress short-term wheel slip;
- **Back-end (Pose Graph Optimization & Loop Closure)**: Stores keyframe poses as nodes and scan-match/odometry constraints as edges; when the robot revisits previously mapped areas, it searches for loop-closure candidates and, upon verification, runs global nonlinear optimization to absorb accumulated translation and heading drift in one pass.

**Critical file-format boundary (`.pgm/.yaml` vs. `.posegraph/.data`)**:

| Export Method | Generated Files | Preserves Pose Graph? | Intended Use Case | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **`save_map` / `map_saver_cli`** | `<name>.pgm` + `<name>.yaml` | **No (lossy export)** | Static occupancy grid loaded by `nav2_map_server` + `AMCL` | Discards all historical scans and graph topology; **cannot be used for lifelong mapping or `slam_toolbox` localization mode** |
| **`/slam_toolbox/serialize_map`** | `<name>.posegraph` + `<name>.data` | **Yes (lossless serialization)** | Continued mapping, map merging, or `slam_toolbox` `mode: localization` (elastic sliding-window pose-graph localization) | Must pass `map_file_name` without extension; file size grows with mapped area and keyframe count |

**Mapping best practices and common degenerate failure modes**:
1. **Slow down angular velocity and ensure loop-closure coverage**: Deliberately reduce turning rates and max linear speed while mapping, and return to the starting area after looping each room to trigger at least one clean loop closure, minimizing scan motion distortion and cumulative angular tilt;
2. **Degenerate environments (e.g., long featureless corridors)**: Against long, parallel, smooth corridor walls lacking doorframes or geometric protrusions, observability along the corridor's longitudinal axis degrades; front-end scan matching tends to "slip and compress" (making the corridor shorter or longer), requiring more reliable wheel/IMU odometry or complementary visual/fiducial features;
3. **Glass facades, mirrors, and reflective floors**: Laser beams pass through transparent glass to hit outdoor objects or bounce off mirrors to create phantom walls, polluting the occupancy grid—clean the static map offline, fuse complementary depth/ultrasonic sensors, and rely on real-time local obstacle layers at runtime;
4. **Dense dynamic pedestrians**: Temporary pedestrians or moving carts baked into the static map cause permanent global detours later; map during low-traffic windows or clean `.pgm` artifacts and manage the `localization` window carefully.

### 2.2 Adaptive Localization on a Known Map (AMCL) \{#amcl}

**Adaptive Monte Carlo Localization (AMCL)** approximates the robot's posterior pose distribution $p(x_t, y_t, \theta_t \mid z_{1:t}, u_{1:t}, m)$ on a known `map` using a weighted particle set, iterating through "motion-model sampling → laser-likelihood weighting → resampling."

- **KLD adaptive particle sampling**: Uses Kullback-Leibler distance (KLD) statistics over occupied state-space grid bins—expanding particle count toward `max_particles` (Nav2 default `2000`) when pose uncertainty is high (startup or global relocalization) and shrinking down toward `min_particles` (default `500`) after convergence to save compute. **Version parameter note**: ROS 1's `kld_err` / `kld_z` were renamed to **`pf_err`** (default `0.05`) and **`pf_z`** (default `0.99`) in Nav2 AMCL.
- **Odometry motion-model noise (`alpha1`–`alpha4`)**: Aligned with Nav2 official definitions (all default to `0.2`):
  - `alpha1`: **Rotation noise from rotation** (increase if heading particles stay too tight during in-place turns);
  - `alpha2`: **Rotation noise from translation** (check when heading drifts while driving straight);
  - `alpha3`: **Translation noise from translation** (longitudinal distance spread during straight motion);
  - `alpha4`: **Translation noise from rotation** (translational center jitter during in-place turns);
  - (Omnidirectional bases also include lateral translation noise `alpha5`.) *Remember: inflating `alpha` values only models true stochastic noise and cannot cure systematic errors such as wrong wheel diameter calibration or an inverted IMU sign.*
- **Laser observation likelihood models (`laser_model_type`)**:
  - `"likelihood_field"` (Nav2 default): Precomputes a distance field to the nearest obstacle in the map and evaluates laser endpoints via fast table lookup—smooth and computationally cheap;
  - `"likelihood_field_prob"`: Adds beam skipping on top of the likelihood field, improving robustness when large unmapped temporary obstacles (such as newly placed boxes) appear;
  - `"beam"`: Classic ray-by-ray physical mixture model with finer occlusion modeling but heavier compute cost; most deployments prefer the first two.
- **Initial pose relocalization and the kidnapped robot problem**: On startup, AMCL relies on `set_initial_pose` or `/initialpose` published from RViz; if the start pose is completely unknown, call `/reinitialize_global_localization` to scatter particles globally and rotate slowly to converge. For recovery after the robot is physically moved (kidnapped), `recovery_alpha_slow` and `recovery_alpha_fast` (both `0.0`, i.e., disabled by default) inject random particles when average observation likelihood plunges—**but enable these cautiously in highly symmetric office corridors or warehouse aisles**, where occasional occlusion can jump particles into a symmetric corridor.

### 2.3 Minimal Verification Workflow for Saving Maps and Switching Localization \{#slam-cli-checks}

After finishing online mapping, export **both** the occupancy grid (for AMCL) and the serialized pose graph (to preserve continued mapping and `slam_toolbox` localization):

```bash
# 1. Export static occupancy grid (generates .pgm and .yaml; omit extension)
ros2 run nav2_map_server map_saver_cli -f ~/maps/lab_map

# 2. Export grid via SLAM Toolbox service (optional, equivalent to step 1)
ros2 service call /slam_toolbox/save_map slam_toolbox/srv/SaveMap \
  "{name: {data: '/abs/path/to/lab_map'}}"

# 3. Losslessly serialize full pose graph (generates .posegraph and .data for continued mapping/localization)
ros2 service call /slam_toolbox/serialize_map slam_toolbox/srv/SerializePoseGraph \
  "{filename: '/abs/path/to/lab_map'}"

# 4. Verify TF tree topology (single parent per child, no dual broadcasters) and live transforms
ros2 run tf2_tools view_frames
ros2 run tf2_ros tf2_echo map base_link

# 5. Verify latched Durability QoS on /map (must be transient_local) and laser scan rate
ros2 topic info /map --verbose
ros2 topic hz /scan
```

When switching to **SLAM Toolbox localization mode** (instead of `map_server + amcl`), explicitly specify `map_file_name` without any file extension:

```yaml
slam_toolbox:
  ros__parameters:
    mode: localization
    map_file_name: /abs/path/to/lab_map  # Omit .posegraph / .data suffix, and never pass .yaml
    map_start_at_dock: false             # Pair with map_start_pose or RViz /initialpose as needed
```

---

## 3. Costmap 2D Plugins and Exponential Inflation Math \{#costmap-controllers}

Nav2 uses **`nav2_costmap_2d`** to fuse the static map and live sensor observations into discrete grid costs for fast collision checking and gradient-based obstacle avoidance by planners and controllers.

### 3.1 Global vs. Local Costmap Roles and Plugin Stack \{#costmap-layers}

| Dimension | Global Costmap | Local Costmap |
| :--- | :--- | :--- |
| **Reference frame `global_frame`** | `map` (globally anchored) | `odom` (continuous without jumps, avoiding control interruption) |
| **Window mode `rolling_window`** | `false` (covers the full static map) | `true` (high-rate robot-centered rolling window) |
| **Served module** | `planner_server` (computes global reference path) | `controller_server` (avoids dynamic obstacles and tracks locally) |
| **Typical plugin stack** | `StaticLayer` → `ObstacleLayer` / `VoxelLayer` → `InflationLayer` | `VoxelLayer` / `ObstacleLayer` → `InflationLayer` (typically omits `StaticLayer`) |

Core plugin responsibilities and boundaries:
1. **`nav2_costmap_2d::StaticLayer`**: Subscribes to `/map` (`transient_local` QoS) to load walls and fixed structures; note that when `track_unknown_space: true`, unknown cells remain `255`, working alongside the planner's `allow_unknown` setting to govern exploration into unknown space.
2. **`nav2_costmap_2d::ObstacleLayer`**: Processes 2D `LaserScan` data for both obstacle marking and raytraced free-space clearing. Its limitation is purely planar occupancy—it cannot distinguish an overhanging tabletop edge from a support structure the base could clear underneath.
3. **`nav2_costmap_2d::VoxelLayer`**: Maintains 3D voxel columns and projects them down onto the 2D costmap grid, suited for depth cameras and 3D point clouds. Key parameters include:
   - `min_obstacle_height` / `max_obstacle_height`: Filters out floor noise and ceilings/overhead fixtures;
   - `z_resolution` (default `0.2` m) and `z_voxels` (default `10`; due to underlying bitmask packing, **hard upper limit is `16`**);
   - `mark_threshold` (default `0`): Minimum occupied voxels in a vertical column required before projecting an obstacle to 2D, useful for suppressing single-pixel depth speckles;
   - **3D raytracing advantage**: Tilted depth cameras clear departing chairs or pedestrians accurately via 3D rays, reducing mis-clearing or lingering ghosts compared to planar `ObstacleLayer`. For dense multi-beam 3D LiDARs under tight CPU budgets, evaluate the external community plugin STVL (Spatio-Temporal Voxel Layer).
4. **`nav2_costmap_2d::InflationLayer`**: Inflates an exponentially decaying safety buffer outward by Euclidean distance from lethal obstacles so planners naturally steer away from corners and reduce grazing risk.

### 3.2 Cell Cost Values and Exponential Inflation Decay Model \{#inflation-math}

Nav2 `nav2_costmap_2d` encodes semantic cell costs as unsigned bytes (`0–255`), verified against the official `inflation_layer.hpp` and constant definitions:

| Constant Name | Cell Value | Physical Semantics |
| :--- | :--- | :--- |
| `FREE_SPACE` | `0` | Completely free traversable space |
| Inflation gradient band | `1–252` | Soft-cost buffer beyond the inscribed radius and within `inflation_radius` (higher closer to walls) |
| `INSCRIBED_INFLATED_OBSTACLE` | `253` | **Inscribed lethal inflation zone**: Placing the robot center in this cell guarantees its inscribed circle collides with an obstacle |
| `LETHAL_OBSTACLE` | `254` | **Lethal obstacle cell**: Actual occupied obstacle |
| `NO_INFORMATION` | `255` | Unknown cell (not yet observed by sensors or uncovered by the static map) |

Let $d$ denote the Euclidean distance from a free cell center to the nearest lethal obstacle cell center (in discrete grids, grid step count multiplied by map `resolution`). Nav2's `InflationLayer::computeCost` maps distance to cost as:

$$
\begin{equation}\label{eq:nav2-inflation-cost}
\operatorname{cost}(d) =
\begin{cases}
254, & d = 0, \\
253, & 0 < d \le r_{\text{inscribed}}, \\
\left\lfloor 252\,e^{-\alpha\,(d - r_{\text{inscribed}})} \right\rfloor, & r_{\text{inscribed}} < d \le r_{\text{inflation}}, \\
0, & d > r_{\text{inflation}}.
\end{cases}
\end{equation}
$$

The symbols in Equation $\eqref{eq:nav2-inflation-cost}$ are defined below:

| Symbol | Nav2 Parameter / Meaning | Units | Engineering Constraint |
| :--- | :--- | :--- | :--- |
| $d$ | Euclidean distance from cell to nearest lethal obstacle cell | `m` | Discretization step is bounded by costmap `resolution` |
| $r_{\text{inscribed}}$ | **Inscribed radius** automatically derived from `robot_radius` or polygonal `footprint` + `footprint_padding` | `m` | Non-circular robots must ensure physical bounding geometry matches `footprint` |
| $r_{\text{inflation}}$ | `inflation_radius` (inflation action radius) | `m` | Must exceed the robot's inscribed radius; for non-circular bases, covering the circumscribed radius (including `footprint_padding`) is recommended for corner clearance |
| $\alpha$ | `cost_scaling_factor` (exponential decay coefficient) | `1/m` | $\alpha > 0$; factor `252` comes from `INSCRIBED_INFLATED_OBSTACLE - 1 = 253 - 1` |
| $\operatorname{cost}(d)$ | Final cell cost after floor truncation (`unsigned char`) | Dimensionless (`0–254`) | If cost has not decayed near `0` at $d = r_{\text{inflation}}$, a sharp cost cliff appears |

**Physical intuition for `cost_scaling_factor` ($\alpha$)**:
- **Increasing $\alpha$** → steeper exponential decay, dropping rapidly from `253` to low cost near walls: suited for **narrow doorways and tight aisles** (allowing the robot to commit through), at the expense of weaker centering pull in open hallways;
- **Decreasing $\alpha$** → gentler decay with a wide high-cost halo: keeps paths firmly centered in wide corridors, but overlapping halos from both sides of a doorway elevate center cost and can trigger repeated stops or planning failures;
- **Step-cliff check**: If $\alpha$ is too small while $r_{\text{inflation}}$ is tight, Equation $\eqref{eq:nav2-inflation-cost}$ remains well above `0` at $d = r_{\text{inflation}}$, creating a sudden drop to zero at the boundary that causes local controllers to hug and oscillate along the inflation rim.

**`footprint` vs. `robot_radius` and dynamic mobile-manipulation footprints**:
- Use `robot_radius` only for nearly circular bases; rectangular bases, bumpers, or mobile manipulators with protruding sensors or arms **must use polygonal `footprint`** (`footprint` overrides `robot_radius` when both are specified), paired with `footprint_padding` (default `0.01` m) for safety margin;
- When a mobile manipulator's envelope changes drastically between tuck-arm carry and extended reach, Nav2 Costmap supports updating the polygon dynamically via the `~/footprint` topic (and remember that a non-circular platform's rotating corner radius exceeds its inscribed radius, so turning inside narrow doors still requires collision checking).

### 3.3 Costmap YAML Configuration and Raytracing Pitfalls \{#costmap-yaml}

Below is a **Jazzy-syntax skeleton for `local_costmap`** (exact values must be calibrated against real base dimensions, sensor mounting height/range, and compute budget—not used as a universal benchmark):

```yaml
local_costmap:
  local_costmap:
    ros__parameters:
      global_frame: odom
      robot_base_frame: base_link
      rolling_window: true
      width: 4
      height: 4
      resolution: 0.05
      update_frequency: 5.0
      publish_frequency: 2.0
      transform_tolerance: 0.3
      # Use polygonal footprint (ordered closed vertices in meters) for non-circular bases; overrides robot_radius
      footprint: "[[0.30, 0.22], [0.30, -0.22], [-0.30, -0.22], [-0.30, 0.22]]"
      footprint_padding: 0.02
      plugins: ["voxel_layer", "inflation_layer"]

      voxel_layer:
        plugin: "nav2_costmap_2d::VoxelLayer"
        enabled: true
        origin_z: 0.0
        z_resolution: 0.05
        z_voxels: 16           # Nav2 hard limit is 16 layers (0.05 * 16 = 0.80 m height coverage)
        mark_threshold: 0
        publish_voxel_map: false
        observation_sources: scan depth_points

        scan:
          topic: /scan
          data_type: "LaserScan"
          marking: true
          clearing: true       # Pitfall: defaults to false; forgetting this leaves dynamic obstacles permanently
          inf_is_valid: true   # Pitfall: required when open space returns inf, otherwise rays cannot clear old ghosts
          min_obstacle_height: 0.05
          max_obstacle_height: 0.80
          obstacle_max_range: 3.0
          raytrace_max_range: 3.5   # Always enforce obstacle_max_range < raytrace_max_range

        depth_points:
          topic: /camera/depth/points
          data_type: "PointCloud2"
          marking: true
          clearing: true
          min_obstacle_height: 0.08 # Slightly above floor to avoid angled noise marking the ground as a wall
          max_obstacle_height: 0.78
          obstacle_max_range: 2.5
          raytrace_max_range: 3.0

      inflation_layer:
        plugin: "nav2_costmap_2d::InflationLayer"
        inflation_radius: 0.55      # Must exceed inscribed radius; cover circumscribed radius (+ padding) for non-circular bases
        cost_scaling_factor: 4.0
```

**Three most common silent costmap pitfalls**:
1. **`clearing` defaults to `false`**: Setting `marking: true` while omitting `clearing: true` leaves behind an unerasable "invisible wall" after a pedestrian walks past;
2. **`obstacle_max_range >= raytrace_max_range`**: Obstacles marked near the outer edge of `obstacle_max_range` cannot be reached and cleared by shorter raytrace beams once they move away—always enforce **`obstacle_max_range < raytrace_max_range`**;
3. **Full-range `inf` in `LaserScan` without `inf_is_valid: true`**: Many 2D LiDARs report `inf` rather than a finite max range in open space; ignoring `inf` by default prevents rays pointing down empty hallways from clearing prior obstacles. At the same time, avoid setting `raytrace_max_range` beyond the sensor's reliable range where distant glass or noise could erase real walls.

---

## 4. Local Planning and Nav2 Behavior Tree Scheduling \{#local-controllers}

### 4.1 Global Planner and Local Controller Comparison \{#planner-controller-selection}

**Global planners (`planner_server`)**:

| Plugin Name (Jazzy) | Search Mechanism | Kinematic Constraints | Typical Use Cases |
| :--- | :--- | :--- | :--- |
| **`nav2_navfn_planner::NavfnPlanner`** | 2D grid Dijkstra / A* (`use_astar`) | No minimum turning-radius or heading constraints | Differential/omnidirectional drives, near-circular bases, rapid prototyping |
| **`nav2_smac_planner::SmacPlannerHybrid`** | $\mathrm{SE}(2)$ **Hybrid-A\*** (Dubins / Reeds-Shepp analytic expansions) | Explicitly enforces minimum turning radius, reverse penalty, and polygonal footprint collision checks | Ackermann vehicles, U-turns in tight aisles, off-center or arm-equipped non-circular mobile bases |

**Local controllers (`controller_server`)**:

| Plugin Name (Jazzy) | Core Mechanism | Supported Bases | Strengths & Limitations |
| :--- | :--- | :--- | :--- |
| **`nav2_regulated_pure_pursuit_controller::RegulatedPurePursuitController`** (`Regulated Pure Pursuit (RPP)`) | Geometric lookahead tracking + curvature slowdown + obstacle proximity slowdown | Differential / Ackermann | Extremely lightweight, smooth on straights and gentle curves; **lacks active lateral sampling to dodge around obstacles**, mainly slowing or pausing for replanning when blocked |
| **`dwb_core::DWBLocalPlanner`** (`DWB`) | Discrete velocity-space sampling $(v_x, v_y, \omega_z)$ forward integration, scored by weighted **critics** | Differential / Omnidirectional / Quadruped | Modular and interpretable with mature community tuning experience; discrete sampling and competing critic weights can cause jitter or local minima in narrow doors |
| **`nav2_mppi_controller::MPPIController`** (`MPPI`) | **CPU SIMD-vectorized** stochastic sampling receding-horizon MPC (no separate GPU required), rolling out batches of noisy control sequences and fusing via soft-minimum weighting | Differential (`DiffDrive`) / Omnidirectional (`Omni`) / Ackermann (`Ackermann`) | Typically achieves better trajectory smoothness and dynamic obstacle avoidance than traditional DWB; CPU cost scales noticeably with `batch_size × time_steps` |

**MPPI soft-minimum control update intuition**: Connecting directly to the receding-horizon optimization concepts in [5. MPC Controller Principles](/docs/foundations/controllers/mpc), MPPI requires no analytic objective gradients; instead, it rolls out $K$ (`batch_size`) noisy control sequences $\{\mathbf{u}^{(k)}\}$ over $H$ (`time_steps`) steps, evaluates cumulative trajectory cost $S_k$ across enabled critics, and combines them via Boltzmann / softmax weights:

$$
\begin{equation}\label{eq:nav2-mppi-update}
\mathbf{u}_t^* = \sum_{k=1}^{K} w_k\,\mathbf{u}_t^{(k)},
\qquad
w_k = \frac{\exp\!\left(-\frac{1}{\lambda}\bigl(S_k - S_{\min}\bigr)\right)}{\sum_{j=1}^{K}\exp\!\left(-\frac{1}{\lambda}\bigl(S_j - S_{\min}\bigr)\right)}
\end{equation}
$$

In Equation $\eqref{eq:nav2-mppi-update}$:
- $K$: Sampling batch size (`batch_size`);
- $\mathbf{u}_t^{(k)}$: Candidate control input (e.g., linear and angular velocity components) of the $k$-th trajectory at future step $t$;
- $S_k$: Total accumulated cost of the $k$-th trajectory summed across all active critics;
- $S_{\min} = \min_{j=1,\dots,K} S_j$: Minimum-cost shift for numerical stability without altering normalized weights;
- $\lambda > 0$: **Temperature parameter (`temperature`)**. Lower $\lambda$ concentrates weights onto a few lowest-cost trajectories (more decisive/aggressive, but prone to jitter); higher $\lambda$ spreads weights across more candidates (smoother and more conservative, but slower to react).

### 4.2 DWB and MPPI Key Parameter Skeletons and Tuning Pitfalls \{#controller-yaml}

**Quick reference for common DWB critics**:
- `PathDist`: Penalizes lateral deviation of trajectory endpoints from the global path;
- `PathAlign`: Penalizes misalignment between robot heading/position and the global path tangent (excessive weight suppresses obstacle avoidance detours);
- `GoalDist`: Pulls the robot toward the global goal position;
- `GoalAlign`: Encourages aligning the robot heading with the goal orientation near the endpoint;
- `BaseObstacle`: Queries the local costmap to penalize trajectories approaching high-cost or lethal cells;
- `RotateToGoal`: Permits in-place rotation to align with the goal yaw once inside `xy_goal_tolerance` (must not trigger premature spinning before arrival);
- `Oscillation`: Tracks recent velocity sign reversals to penalize back-and-forth or side-to-side zero-progress dithering.

Below is a mutually exclusive **DWB / MPPI skeleton** inside Jazzy `controller_server` (values are structural examples only and must be calibrated to real base dynamics and onboard CPU headroom):

```yaml
controller_server:
  ros__parameters:
    controller_frequency: 20.0
    controller_plugins: ["FollowPath"]

    # Option A: DWBLocalPlanner
    FollowPath:
      plugin: "dwb_core::DWBLocalPlanner"
      max_vel_x: 0.4
      max_vel_theta: 1.0
      acc_lim_x: 0.8
      acc_lim_theta: 1.5
      sim_time: 1.7
      critics: ["RotateToGoal", "Oscillation", "BaseObstacle", "GoalAlign", "PathAlign", "PathDist", "GoalDist"]
      BaseObstacle.scale: 0.02
      PathAlign.scale: 32.0
      PathDist.scale: 32.0
      GoalAlign.scale: 24.0
      GoalDist.scale: 24.0
      RotateToGoal.scale: 32.0

    # Option B: MPPIController (choose either Option A or Option B for FollowPath)
    # FollowPath:
    #   plugin: "nav2_mppi_controller::MPPIController"
    #   time_steps: 56
    #   model_dt: 0.05           # Prediction horizon T = time_steps * model_dt = 2.8 s; typically matches 1/controller_frequency
    #   batch_size: 2000
    #   iteration_count: 1
    #   motion_model: "DiffDrive" # Options: DiffDrive / Omni / Ackermann
    #   temperature: 0.3
    #   vx_std: 0.2
    #   wz_std: 0.4
    #   vx_max: 0.5
    #   vx_min: -0.2
    #   wz_max: 1.5
    #   critics: ["ConstraintCritic", "CostCritic", "GoalCritic", "GoalAngleCritic", "PathAlignCritic", "PathFollowCritic", "PathAngleCritic", "PreferForwardCritic"]
```

**High-frequency tuning pitfalls**:
- **DWB critic weight conflict**: When `PathAlign`/`PathDist` dwarfs `GoalDist`, the robot insists on sticking to the old path and stalls instead of detouring around a temporary obstacle; if `BaseObstacle.scale` is too small it grazes corners, whereas if it is too large it refuses to enter doorways;
- **Mismatch between MPPI `model_dt` and `controller_frequency`**: When the forward-rollout step size diverges significantly from the actual control period, predicted trajectories fall out of phase with physical execution, causing snaking around turns;
- **Imbalanced MPPI exploration noise (`vx_std` / `wz_std`)**: Too narrow fails to sample escape maneuvers out of U-shaped traps or tight bends; too wide causes the mean control to wander each cycle, requiring larger `batch_size` or higher `temperature`;
- **Ignoring the post-processing velocity chain and low-level envelope**: Nav2 Jazzy's default chain is `controller_server → cmd_vel_nav → velocity_smoother → cmd_vel_smoothed → collision_monitor → cmd_vel`. **Always check launch remaps for conflicts** (never allow two nodes to write `/cmd_vel` simultaneously or accidentally bypass `collision_monitor`). When interfacing with quadruped or humanoid RL gait controllers, tighten `max_vel_*` / `acc_lim_*` inside the low-level policy's actually trackable velocity envelope to prevent slip or yaw overshoot.

### 4.3 BehaviorTree.CPP Default Navigation Tree and Recovery Strategy \{#behavior-tree}

Nav2's `bt_navigator` orchestrates "periodic replanning + local tracking + tiered recovery" via **BehaviorTree.CPP**. The core control flow of the default single-goal tree `navigate_to_pose_w_replanning_and_recovery.xml` is structured as follows (node parameters and exact ordering can be customized per XML):

```mermaid
flowchart TB
    ROOT["RecoveryNode: NavigateRecovery<br/>(number_of_retries = 6)"]

    subgraph MAIN["Main Branch: Navigation & Periodic Replanning"]
        PIPE["PipelineSequence: NavigateWithReplanning"]
        RATE["RateController<br/>(typically 1 Hz)"]
        REC_P["RecoveryNode: ComputePathToPose"]
        ACT_P["Action: ComputePathToPose<br/>Calls Planner Server"]
        CLR_G["ClearEntireCostmap<br/>(global_costmap)"]
        REC_F["RecoveryNode: FollowPath"]
        ACT_F["Action: FollowPath<br/>Calls Controller Server"]
        CLR_L["ClearEntireCostmap<br/>(local_costmap)"]
    end

    subgraph RECOV["Global Recovery Branch (Triggered After Main Failure)"]
        RFB["ReactiveFallback: RecoveryFallback"]
        GOAL["Condition: GoalUpdated<br/>Preempts recovery immediately on new goal"]
        RR["RoundRobin: RecoveryActions<br/>Escalates across successive failures"]
        SEQ_CLR["Sequence: ClearingActions<br/>ClearEntireCostmap (local + global)"]
        SPIN["Action: Spin<br/>In-place rotation scan"]
        WAIT["Action: Wait<br/>Wait for dynamic obstacle to clear"]
        BACK["Action: BackUp<br/>Short straight reverse"]
    end

    ROOT -->|"Main branch"| PIPE
    ROOT -->|"On failure retry"| RFB
    PIPE --> RATE
    RATE --> REC_P
    REC_P -->|"Primary"| ACT_P
    REC_P -->|"Failure recovery"| CLR_G
    PIPE --> REC_F
    REC_F -->|"Primary"| ACT_F
    REC_F -->|"Failure recovery"| CLR_L
    RFB -->|"1. Priority preemption"| GOAL
    RFB -->|"2. No new goal"| RR
    RR --> SEQ_CLR
    RR --> SPIN
    RR --> WAIT
    RR --> BACK
```

**Key node semantics**:
- **`PipelineSequence`**: Unlike a standard `Sequence` (which stalls downstream children while an earlier child returns `RUNNING`), once upstream `ComputePathToPose` succeeds, subsequent ticks concurrently drive downstream `FollowPath` while `RateController` periodically refreshes the global path on the move;
- **`RateController`**: Caps global planner invocation rate (e.g., `1 Hz`) so frequent replans do not starve the control loop's CPU budget;
- **`RecoveryNode`**: Pairs a primary child, a recovery child, and a retry budget—attempting local `ClearEntireCostmap` inside planning/control first before bubbling failures up to the top-level `NavigateRecovery`;
- **`ReactiveFallback` + `GoalUpdated`**: Ensures that if a new goal arrives from the user or upper-level planner during `Wait`/`Spin`/`BackUp`, the stale recovery action is preempted immediately;
- **`RoundRobin`**: Cycles to the **next recovery action** on each main-branch failure rather than rigidly restarting from the first action every time.

**Physical applicability limits and mobile-manipulation safety red lines**:
1. **`ClearEntireCostmap` is not a cure-all**: It only clears transient ghosts briefly; the very next sensor frame will re-mark real obstacles. If the blockage stems from `clearing: false` or bad extrinsics, clearing simply causes a loop of bumping into walls and re-clearing;
2. **Geometric collision risk of `Spin`**: A rectangular base or protruding sensor rig sweeps a **circumscribed diagonal radius** much larger than its inscribed radius—executing an in-place spin inside a narrow doorway or beside table legs readily clips side walls;
3. **Rear blind-spot risk of `BackUp`**: Platforms equipped only with forward RGB-D or a front-facing LiDAR are **blind behind them** while reversing; never enable long `backup_dist` in crowded spaces or without rear-obstacle sensing;
4. **Unstowed arm hazard (hard mobile-manipulation constraint)**: Once a mounted arm leaves its compact **tuck arm (safe stow posture)**, the whole robot's swept radius far exceeds the base `footprint`. **Never permit `Spin` or `BackUp` recovery behaviors while the arm is extended**—gate rotation/reverse recoveries behind behavior-tree preconditions, or enforce deterministic arm stowing and dynamic `~/footprint` updates before moving;
5. **Physical safety baseline**: Nav2 software recoveries and `Collision Monitor` never replace an independent hardware E-Stop / STO circuit decoupled from the main compute process.

---

## 5. High-Frequency Troubleshooting Checklist and Verification Boundaries \{#troubleshooting}

| Symptom | First Commands / Diagnostic Views | Common Root Causes | Engineering Fixes |
| :--- | :--- | :--- | :--- |
| **Spins in place or fails immediately after goal start** | `ros2 topic echo /cmd_vel`; inspect Local Costmap and footprint polygon in RViz | Excessive `inflation_radius` or distorted `footprint` places the robot center inside `253`/`254` cost cells | Verify measured `footprint` dimensions and units (m); tune `cost_scaling_factor` and `inflation_radius` so the center remains in low-cost cells |
| **Ghosting, smearing, or skewed walls in laser scans** | `ros2 run tf2_tools view_frames`; turn slowly in RViz with `LaserScan` Decay enabled | `odom` scale error, inverted IMU yaw, wrong LiDAR extrinsic angle, or oversized `transform_tolerance` masking lag | Calibrate wheel radius/heading and LiDAR extrinsics in order (see [Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real)); eliminate the lag source |
| **Terminal flooded with `Extrapolation Error` / TF timeouts** | `ros2 run tf2_ros tf2_echo map base_link`; `ros2 param get <node> use_sim_time` | Mismatched `use_sim_time`, unsynchronized multi-host clocks, dual broadcasters on `map → odom`, or CPU saturation delaying TF | Unify `use_sim_time` and NTP/PTP; confirm a single publisher per TF edge; resolve high-rate point-cloud CPU bottlenecks |
| **Ghosts linger permanently after dynamic obstacles leave** | Inspect costmap YAML observation-source flags and whether `/scan` contains `inf` | `clearing` left at default `false`, `raytrace_max_range <= obstacle_max_range`, or `inf_is_valid: false` | Explicitly set `clearing: true`, keep `obstacle_max_range < raytrace_max_range`, and enable `inf_is_valid: true` for LiDARs reporting `inf` |
| **Repeated emergency stops, retries, or oscillation in narrow doors** | Compare doorway clear width against `footprint` + `padding` + inflation curve (Equation $\eqref{eq:nav2-inflation-cost}$) | `cost_scaling_factor` too small (leaving center cost high), excessive `footprint_padding`, or coarse `resolution` | Increase `cost_scaling_factor` for steeper decay, verify `padding`, refine `resolution` if needed, and align `progress_checker` tolerances |
| **DWB / MPPI jitters or stalls at turns and near goals** | Plot controller output `cmd_vel_nav`; inspect `goal_checker` tolerances | Competing DWB critic weights (`PathAlign` overriding avoidance/progress); mismatched MPPI `model_dt`, low `temperature`, or goal tolerance tighter than localization jitter | Validate baseline traversal first before tuning critics layer by layer; align MPPI `model_dt` with control period; leave realistic localization margin in `xy_goal_tolerance` |
| **Base/legged platform overshoots, slips, or ignores `/cmd_vel`** | `ros2 topic info /cmd_vel --verbose`; compare commanded vs. measured base velocity | Missing/conflicting `cmd_vel_nav → cmd_vel_smoothed → cmd_vel` remaps (dual writers or bypassed smoother); commands exceed low-level RL gait envelope | Ensure only the final node publishes `/cmd_vel`; clamp `max_vel_*` / `acc_lim_*` and `velocity_smoother` inside the measured low-level envelope |
| **Map fails to load or AMCL particles never converge** | `ros2 topic info /map --verbose`; inspect lifecycle node states | `/map` lacks `transient_local` QoS so late subscribers miss it; or `slam_toolbox` localization accidentally passed `.yaml` | Confirm `map_server` is active with matching QoS; initialize AMCL via `/initialpose`; pass only the extensionless `.posegraph/.data` basename to `slam_toolbox` localization |
| **Mobile-manipulation recovery clips tables or shelves** | Replay BT state-transition logs alongside arm joint states | `Spin`/`BackUp` triggered while the arm is unstowed, or blind grasping in `map` coordinates ignoring post-stop localization residual | Gate unstowed-arm recovery actions in the BT, force arm tuck and `~/footprint` update before moving, and switch to local visual servoing before grasping |

### 5.1 Verification Boundary Statement \{#verification-boundary}

:::note[Evidence Scope and Verification Boundaries]
- This chapter is an engineering design and tuning reference for **ROS 2 Jazzy + SLAM Toolbox + Nav2**. All cost constants (`0 / 253 / 254 / 255`), Equation $\eqref{eq:nav2-inflation-cost}$, the voxel layer cap (`z_voxels <= 16`), default parameter behaviors (such as `clearing: false` and `pf_err`/`pf_z`), and behavior-tree node structures align with official Nav2 and SLAM Toolbox source code and documentation.
- This chapter **reports no unverified localization error numbers, planning latencies, CPU utilization figures, frame rates, or success-rate benchmarks** not directly measured in this repository; all YAML snippets serve strictly as structural configuration skeletons rather than universal optimal parameters for any specific robot.
- Before physical deployment, verify on the target base and site: joint wheel/IMU/extrinsic calibration, measured braking distances and velocity envelopes, narrow-passage and rear blind-spot collision margins, and an independent physical E-Stop / STO loop.
:::

---

## 6. Prerequisites and Next Steps \{#next-steps}

- **Track Overview**: [Mobile Manipulation](/docs/practices/mobile-manipulation/placeholder)
- **ROS 2 & Coordinate Foundations**: [ROS 2 Tutorial Overview](/docs/foundations/robotics-and-ros2/intro) · [tf2 Coordinate Transforms](/docs/foundations/robotics-and-ros2/tf2) (currently in Chinese)
- **Perception Calibration & State Estimation (Four-Chapter Sequence)**: [Perception, Localization & Tactile Overview](/docs/foundations/perception/placeholder) · [1. Sensor Calibration & Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) · [2. Odometry, Timestamps & State Estimation](/docs/foundations/perception/odo-timestamps-state-estimation) · [3. Cameras, LiDAR & IMU Extrinsics and Projection](/docs/foundations/perception/sensor-projection) · [4. Online Calibration, Evaluation & Fault Diagnosis](/docs/foundations/perception/online-calibration-diagnosis)
- **Control Theory Connection**: [5. MPC Controller Principles](/docs/foundations/controllers/mpc) · [Pure-CPU Receding-Horizon MPC / MPPI Obstacle-Avoidance Trajectory-Tracking Sandbox](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox) (zero-dependency verification of velocity/acceleration hard constraints, dynamic obstacle clearance, myopic local minima vs. receding-horizon detours, `fail-closed` safe stop, and `H/λ/obstacle-speed` ablations)
- **Next Mobile Manipulation Labs**: [Vision-Language Navigation (VLN) Lab →](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) · [VLN Foundation Models Frontier Guide (NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1) →](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) · [Mobile Base + Robot Arm Coordinated Manipulation Lab →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
