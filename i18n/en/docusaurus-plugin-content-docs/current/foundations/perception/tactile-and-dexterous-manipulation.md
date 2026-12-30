---
title: "Visuo-tactile sensing & dexterous manipulation"
sidebar_position: 6
displayed_sidebar: foundationsOverviewSidebar
description: "Deep dive into GelSight / DIGIT optical visuo-tactile photometric stereo and Poisson height reconstruction, marker slip detection, Raibert–Craig hybrid position/force and impedance/admittance control switching, multi-finger dexterous hand keypoint/vector inverse-kinematics retargeting, tactile simulation trade-offs, and multimodal policy integration."
---

# Visuo-tactile sensing & dexterous manipulation

In **contact-rich manipulation** tasks—such as tabletop grasping, precision peg-in-hole insertion, unscrewing bottle caps, or holding fragile objects—third-person and wrist-mounted cameras are easily occluded by the palm, fingers, and the workpiece itself, while pure rigid position control produces severe impact forces or slip-and-drop failures from just a few millimeters of geometric error. **Visuo-tactile sensing** encodes contact interface deformation into high-resolution images and pairs with hybrid position/force or impedance control and multi-finger dexterous hand kinematics, closing the missing final few millimeters of physical feedback in the visuomotor loop.

This chapter builds upon [Localization, touch, and perception systems overview](./placeholder) and [6. Impedance and force control](/docs/foundations/controllers/impedance-force-control), following the progression "sensing imaging & slip estimation → contact control closed loop → dexterous hand teleoperation retargeting → tactile simulation & multimodal policy integration → failure modes & deployment checklist." It presents only verified physical principles, classical formulations, and findings already documented in this repository, **without citing any unverified external benchmark success rates or fabricated experimental curves**.

## 1. Why Contact-Rich Manipulation Cannot Rely on Vision and Position Control Alone \{#why-tactile-dexterity}

When advancing a robot arm or dexterous hand from "reaching a target pose in free space" to "sustaining controlled contact forces in an uncertain environment," pure vision paired with pure position control hits three physical blind spots at once:

| Physical blind spot | Typical failure of pure vision / pure position control | Complementary value of visuo-tactile and contact feedback |
| :--- | :--- | :--- |
| **In-hand and contact-patch occlusion** | Wrist cameras are blocked by finger links and cannot tell whether a plug is tilted or an object sits flush against the palm | Directly observes internal contact geometry contours, edge orientation, and contact patch area |
| **Unobservable force and friction** | Pixel appearance cannot distinguish "lightly touching" from "crushing," nor can it directly reflect static friction margins | Infers normal contact load and local slip trends from elastomer compression depth and tangential marker displacement |
| **Amplification of millimeter-scale pose errors** | Tiny eccentricities in peg-in-hole or snap-fit assembly are amplified by stiff position loops into huge reaction forces and jamming | Supplies low-latency local error signals for hybrid position/force control, impedance/admittance compliance, and slip-triggered grip loops |

In multi-finger dexterous hand scenarios, these challenges compound further: high degrees of freedom, frequent contact/non-contact mode switches across fingers, and the need to map human demonstrations onto anthropomorphic or non-anthropomorphic robot hands with different kinematics. Consequently, a complete contact manipulation stack must solve three problems together: **seeing the contact (tactile representation)**, **controlling the contact (force/impedance and anti-slip closed loop)**, and **mapping motion (dexterous retargeting and policy integration)**.

## 2. Optical Visuo-Tactile Sensing: From Elastomer Deformation to Geometry and Slip \{#visuo-tactile-sensing}

### 2.1 GelSight and DIGIT Hardware Stack and Imaging Pipeline \{#gelsight-digit-hardware}

Represented by **GelSight** (Yuan, Dong, & Adelson, 2017) and the compact, low-cost **DIGIT** sensor (Lambeta et al., 2020), optical visuo-tactile sensors share a core principle: converting a "hard-to-wire micron-scale 3D tactile array" into "a miniature camera observing elastomer deformation under controlled illumination." From the contact surface down to the electrical signal, a typical hardware stack comprises five layers:

1. **Optical Elastomer & Reflective Membrane**: The outer layer is soft transparent silicone (such as a polydimethylsiloxane/elastomer formulation) coated with an opaque reflective membrane to isolate ambient light and the target object's intrinsic surface texture. Some configurations embed or print regularly spaced **markers** on or inside the elastomer to explicitly track tangential shear and torsion.
2. **Light Guide & Transparent Support Plate (Acrylic / Glass Window)**: Bears normal pressure and guides lateral LED illumination while preventing excessive bulk subsidence of the elastomer that would push the surface out of focus.
3. **Directional Multi-Color Illumination (Directional RGB LEDs)**: Injects narrow-band red, green, and blue light from distinct azimuth angles at grazing incidence so different surface slopes (surface normal orientations) map to distinguishable color combinations.
4. **Miniature Wide-Angle Optics and CMOS Camera**: Mounted at the cavity base to image the back of the elastomer with fixed intrinsics; compared with free-space cameras, the optical path is enclosed and fixed-focus, requiring only one-time calibration under controlled imaging conditions.
5. **Triggering, Timestamping, and Host Interface (USB / Embedded ISP)**: Streams RGB frames with monotonic timestamps to the host controller; during deployment, clocks must be aligned with joint encoders and wrist cameras (see [Sensor calibration and Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) and [Odometry, timestamps, and state estimation](/docs/foundations/perception/odo-timestamps-state-estimation)).

Their engineering trade-offs differ by emphasis: the classic **GelSight** lineage prioritizes high-fidelity optical geometric calibration and dense surface normal map / marker inversion, making it well suited for precision insertion, texture analysis, and slip mechanics studies; **DIGIT** lowers the mechanical and maintenance barrier for parallel deployment across every fingertip of a multi-finger dexterous hand via a compact housing, modular quick-swap elastomer gel pads, and a small form factor.

### 2.2 Photometric Stereo Normal Reconstruction and Poisson Surface Integration \{#photometric-stereo-poisson}

Under a single fixed camera viewpoint, **photometric stereo** (Woodham, 1980) uses intensity responses from multiple known directional light sources to recover the surface normal map at every pixel. Under an ideal Lambertian diffuse reflectance assumption, the brightness at pixel $(u, v)$ under the $k$-th light source (or its difference response after subtracting the unloaded background frame) obeys a linear relation. Stacking $K$ ($K \ge 3$, typically provided by the RGB directional color channels) channels into vector form yields the least-squares estimate:

$$
\begin{equation}\label{eq:tactile-photometric-stereo}
\mathbf{i}(u, v) = \mathbf{L}\,\mathbf{g}(u, v), \qquad
\mathbf{g}(u, v) = \rho(u, v)\,\mathbf{n}(u, v), \qquad
\hat{\mathbf{g}}(u, v) = (\mathbf{L}^\top \mathbf{L})^{-1}\mathbf{L}^\top \mathbf{i}(u, v), \qquad
\hat{\mathbf{n}}(u, v) = \frac{\hat{\mathbf{g}}(u, v)}{\|\hat{\mathbf{g}}(u, v)\|_2 + \varepsilon}
\end{equation}
$$

| Symbol | Meaning and dimension convention |
| :--- | :--- |
| $(u, v)$ | Pixel coordinates in the sensor image plane |
| $K$ | Number of independent directional light sources (or color channels), requiring $K \ge 3$ with linearly independent lighting directions |
| $\mathbf{i}(u, v) \in \mathbb{R}^K$ | Observed brightness vector at pixel $(u, v)$ across $K$ channels (typically background-subtracted relative to the unloaded reference frame) |
| $\mathbf{L} = [\mathbf{l}_1, \dots, \mathbf{l}_K]^\top \in \mathbb{R}^{K \times 3}$ | Directional lighting matrix whose rows $\mathbf{l}_k^\top$ are unit vectors pointing toward the $k$-th light source, satisfying $\operatorname{rank}(\mathbf{L}) = 3$ |
| $\rho(u, v) > 0$ | Effective local surface albedo |
| $\mathbf{n}(u, v) = (n_x, n_y, n_z)^\top \in \mathbb{R}^3$ | Unit surface normal pointing outward from the elastomer (or toward the chosen reference side), satisfying $\|\mathbf{n}\|_2 = 1$ |
| $\mathbf{g}(u, v), \hat{\mathbf{g}}(u, v) \in \mathbb{R}^3$ | Albedo-scaled surface normal vector and its least-squares estimate |
| $\varepsilon > 0$ | Small numerical constant preventing division by zero in shadowed or low-SNR pixels |

> **Engineering Reality Check**: Real GelSight / DIGIT cavities are compact, lateral illumination varies significantly across pixel locations, and elastomer coatings often exhibit specular highlights and internal inter-reflections. Consequently, the strict linear Lambertian model in $\eqref{eq:tactile-photometric-stereo}$ serves only as a theoretical starting point. In practice, systems capture an unloaded background frame $\mathbf{i}_0$ for difference correction, press **calibration spheres of known radius** against the gel pad to collect samples, and build a lookup table (LUT) or lightweight MLP mapping color-difference features $(\Delta R, \Delta G, \Delta B)$ (and optionally pixel coordinates $(u, v)$) to local surface gradients $(p, q)$.

Let $h(x, y)$ denote the height field (indentation depth map) in the sensor frame, with surface equation $F(x, y, z) = z - h(x, y) = 0$. Taking the normal $\hat{\mathbf{n}}$ on the $n_z > 0$ side, surface gradients $(p, q)$ satisfy $p = \partial h / \partial x = -n_x / n_z$ and $q = \partial h / \partial y = -n_y / n_z$ (if an engineering coordinate convention defines indentation depth as negative or flips the positive normal sign, invert signs consistently). Minimizing the gradient integration error $\iint_\Omega \bigl[(\partial_x h - p)^2 + (\partial_y h - q)^2\bigr]\,\mathrm{d}x\,\mathrm{d}y$ gives the Euler–Lagrange **Poisson partial differential equation (Poisson PDE)**:

$$
\begin{equation}\label{eq:tactile-poisson-reconstruction}
\frac{\partial^2 h}{\partial x^2} + \frac{\partial^2 h}{\partial y^2} = \frac{\partial p}{\partial x} + \frac{\partial q}{\partial y} \quad \text{in } \Omega, \qquad
\left. h \right|_{\partial \Omega} = 0
\end{equation}
$$

| Symbol | Meaning and engineering notes |
| :--- | :--- |
| $\Omega \subset \mathbb{R}^2$ | Effective elastomer imaging and contact reconstruction domain |
| $\partial \Omega$ | Domain boundary (typically along the undeformed outer rim of the elastomer) |
| $h(x, y)$ | Continuous height field (in discrete implementations, a 2D depth/indentation grid scaled by pixel calibration) |
| $p(x, y) = \partial h / \partial x,\; q(x, y) = \partial h / \partial y$ | Local surface slope field obtained from $\eqref{eq:tactile-photometric-stereo}$ or a calibrated lookup table |
| $\left. h \right\vert_{\partial \Omega} = 0$ | Homogeneous Dirichlet boundary condition assuming zero height along the unpressed outer border; alternatively, Neumann conditions $\nabla h \cdot \boldsymbol{\nu}\vert_{\partial \Omega} = (p, q)^\top \cdot \boldsymbol{\nu}$ may be used on free boundaries |

On a discrete pixel grid, $\eqref{eq:tactile-poisson-reconstruction}$ admits a fast direct solver via the **Discrete Sine Transform (DST)** under homogeneous Dirichlet boundaries (or FFT / conjugate-gradient solvers under periodic or mixed boundaries). Because integration acts as a low-pass operator, even a tiny global bias in the calibrated slope field gets amplified into low-frequency artifacts—manifesting as a slowly "doming" or "tilted" reconstructed base plane. Implementations therefore typically pair Poisson integration with unloaded-frame zeroing and boundary mask constraints.

### 2.3 Marker Tangential Deformation, Coulomb Friction Cone, and Slip Detection \{#marker-slip-detection}

Recovering only the normal height field $h(x, y)$ is still insufficient to detect **incipient slip** or tangential torsion, because on smooth rigid objects the normal indentation profile may barely change just before slip occurs. Engineering pipelines combine sparse marker tracking printed on the elastomer with the **Coulomb friction cone** criterion from contact mechanics.

Let $\hat{f}_n(t)$ denote the estimated normal force over the contact region and $\hat{\mathbf{f}}_t(t) = (\hat{f}_x, \hat{f}_y)^\top$ the estimated tangential force vector. Inside the active contact mask $\mathcal{M}_c$, track marker displacement vectors $\mathbf{d}_j(t) = \mathbf{p}_j(t) - \mathbf{p}_j(0)$ and their finite-difference velocities $\dot{\mathbf{d}}_j(t)$ (with $\bar{\dot{\mathbf{d}}}(t)$ denoting the mean velocity across the contact patch). Non-slipping contact requires the tangential force to stay inside the friction cone; when the tangential load approaches the cone boundary, or when peripheral micro-slip causes a sharp jump in marker velocity dispersion, the slip alert indicator $\mathcal{S}(t) \in \{0, 1\}$ fires:

$$
\begin{equation}\label{eq:tactile-friction-cone-slip}
\|\mathbf{f}_t\|_2 \le \mu f_n \;\; (f_n > 0), \qquad
\mathcal{S}(t) = \mathbf{1}\!\left[
\frac{\|\hat{\mathbf{f}}_t(t)\|_2}{\max(\hat{f}_n(t), f_\varepsilon)} > \gamma \mu
\;\;\lor\;\;
\operatorname{Var}_{j \in \mathcal{M}_c}\!\bigl(\dot{\mathbf{d}}_j(t) - \bar{\dot{\mathbf{d}}}(t)\bigr) > \sigma_{\text{slip}}^2
\right]
\end{equation}
$$

| Symbol | Meaning and unit convention |
| :--- | :--- |
| $\mathbf{f}_t, \hat{\mathbf{f}}_t(t) \in \mathbb{R}^2$ | True and estimated tangential contact force (N), calibrated from the elastomer tangential deformation field or fused with a wrist F/T sensor |
| $f_n, \hat{f}_n(t) \in \mathbb{R}$ | True and estimated normal contact force (N), with $f_n = 0$ out of contact |
| $\mu > 0$ | Effective static friction coefficient between the elastomer and target surface (dimensionless; depends on material, moisture, and aging) |
| $f_\varepsilon > 0$ | Small positive threshold (N) preventing denominator collapse during initial touch or separation |
| $\gamma \in (0, 1)$ | Friction-cone safety margin factor for early warning before $\|\mathbf{f}_t\|_2 = \mu f_n$ is breached |
| $\mathcal{M}_c$ | Index set of markers currently inside the active contact patch |
| $\dot{\mathbf{d}}_j(t), \bar{\dot{\mathbf{d}}}(t)$ | Tangential velocity of marker $j$ and mean tangential velocity inside $\mathcal{M}_c$ (m/s or px/s) |
| $\operatorname{Var}_{j \in \mathcal{M}_c}(\cdot)$ | Relative velocity variance inside the contact patch, capturing non-uniform shear ("sticking center, slipping periphery") |
| $\sigma_{\text{slip}}^2 > 0$ | Slip variance threshold empirically calibrated for sensor resolution, elastomer Shore hardness, and frame rate |
| $\mathbf{1}[\cdot], \mathcal{S}(t) \in \{0, 1\}$ | Indicator function and binary slip event flag (often smoothed into a continuous slip risk score in deployment) |

> **Key Physical Distinction**: During **incipient slip**, the center of the contact patch remains stuck while the perimeter begins to peel loose, causing relative marker velocity variance to spike sharply. Once **gross slip** begins, however, all markers may translate nearly uniformly in the same direction, causing variance to drop back down—so monitoring sudden spikes in mean velocity or running the force-ratio criterion in parallel (as in the logical OR inside $\eqref{eq:tactile-friction-cone-slip}$) is essential.

The Mermaid pipeline below connects both branches (normal geometry reconstruction and tangential slip estimation):

```mermaid
flowchart LR
    RAW["Raw RGB visuo-tactile frame"] --> DIFF["Unloaded background subtraction & bad-frame filter"]
    DIFF --> PS["Photometric stereo / indentation LUT mapping"]
    PS --> GRAD["Surface normal n and gradients p, q"]
    GRAD --> POISSON["Poisson PDE solver (DST / FFT)"]
    POISSON --> HEIGHT["Height field h(x, y) & normal force proxy"]
    DIFF --> MARKER["Marker detection & temporal tracking"]
    MARKER --> DISP["Tangential displacement d_j & relative velocity variance"]
    DISP --> SLIP["Friction-cone margin & slip indicator S(t)"]
    HEIGHT --> SLIP
    HEIGHT --> OUT["Fused tactile observation: geometry + force + slip"]
    SLIP --> OUT
```

## 3. Contact-Rich Manipulation Control: Hybrid Position/Force, Impedance/Admittance Switching, and Slip Closed Loop \{#contact-rich-control}

Once height fields, contact force estimates, and slip flags are available, the arm and fingers must **respond to external forces with appropriate compliance**. Extending the task-space impedance formulation ($\tau = J(q)^\top F$) and admittance concepts established in [6. Impedance and force control](/docs/foundations/controllers/impedance-force-control), this section translates "how to separate force- and position-controlled axes," "when to switch between impedance and admittance," and "how to drive grip force from slip events" into executable equations.

### 3.1 Raibert–Craig Hybrid Position/Force Control Selection Matrix \{#hybrid-force-position}

During surface wiping, sliding along a rail, or peg-in-hole assembly, physical constraints along different degrees of freedom are orthogonal: normal to a surface requires force control, whereas moving tangent to the surface requires position or velocity control. **Hybrid position/force control** (Raibert & Craig, 1981) introduces a diagonal selection matrix $S$ in the task/compliance frame $\{C\}$ to partition the control space into orthogonal, complementary force-controlled and position-controlled subspaces:

$$
\begin{equation}\label{eq:tactile-hybrid-selection}
\boldsymbol{\tau} = J_c(q)^\top \Bigl[
S\,\mathbf{f}_{\text{cmd}} + (I_6 - S)\,\bigl(K_x \mathbf{e}_x + D_x \dot{\mathbf{e}}_x + \mathbf{f}_{\text{ff}}\bigr)
\Bigr] + \mathbf{h}(q, \dot{q}), \qquad
S = \operatorname{diag}(s_1, \dots, s_6), \;\; s_i \in \{0, 1\}
\end{equation}
$$

| Symbol | Meaning and dimension convention |
| :--- | :--- |
| $\boldsymbol{\tau} \in \mathbb{R}^{n_q}$ | Robot joint torque command vector ($n_q$ joint degrees of freedom) |
| $J_c(q) \in \mathbb{R}^{6 \times n_q}$ | End-effector geometric Jacobian expressed in the task/compliance frame $\{C\}$ |
| $S \in \mathbb{R}^{6 \times 6}$ | Binary diagonal selection matrix: $s_i = 1$ selects force control, $s_i = 0$ selects position/orientation control, satisfying $S(I_6 - S) = \mathbf{0}$ |
| $I_6 \in \mathbb{R}^{6 \times 6}$ | $6 \times 6$ identity matrix |
| $\mathbf{f}_{\text{cmd}} \in \mathbb{R}^6$ | Desired wrench in the force-controlled subspace (typically $\mathbf{f}_{\text{cmd}} = \mathbf{f}_d + K_{fp}(\mathbf{f}_d - \hat{\mathbf{f}}_c)$, combining desired force and force-error feedback) |
| $\mathbf{e}_x, \dot{\mathbf{e}}_x \in \mathbb{R}^6$ | Pose error ($\mathbf{x}_d - \mathbf{x}$, using an $\mathrm{SO}(3)$ rotation error vector for orientation) and velocity error in the position-controlled subspace, consistent with [6.4 Task-space impedance control](/docs/foundations/controllers/impedance-force-control) |
| $K_x, D_x \in \mathbb{R}^{6 \times 6}$ | Positive-definite diagonal stiffness and damping gain matrices for the position subspace (translational and rotational axes have distinct units and must be tuned separately; consistent with [6.4 Task-space impedance control](/docs/foundations/controllers/impedance-force-control)) |
| $\mathbf{f}_{\text{ff}} \in \mathbb{R}^6$ | Force feedforward term for known dynamics or expected friction |
| $\mathbf{h}(q, \dot{q}) \in \mathbb{R}^{n_q}$ | Gravity and Coriolis/centrifugal compensation vector |

In peg-in-hole assembly practice, a common allocation under $\eqref{eq:tactile-hybrid-selection}$ assigns low stiffness or force control along the **insertion axis** (preventing hard jamming when the peg shoulder hits the hole chamfer) while maintaining compliant search along the **lateral eccentricity plane and tilt angles** informed by tactile edge-torque feedback. Whenever tactile or 6-axis F/T readings show a sudden spike in lateral wedging force, the controller backs off insertion depth and triggers a small spiral or tilt search.

### 3.2 Task-Space Impedance/Admittance Switching and Slip-Triggered Grip Force Closed Loop \{#impedance-admittance-slip-loop}

The Raibert–Craig scheme assumes constraint normals are known in advance. During **initial contact transients, continuously curved surfaces, or sudden free-space-to-contact transitions**, hard switching of $S$ easily excites step-response chattering. In those regimes, **impedance control** (Hogan, 1985; see [6.2–6.4 Impedance control](/docs/foundations/controllers/impedance-force-control)) and **admittance control** (see [6.5 Admittance control](/docs/foundations/controllers/impedance-force-control)) are preferred:

- **Torque-controlled platforms (e.g., low-gear-ratio QDD actuators or cobots with joint torque sensors)**: Run task-space impedance directly—taking pose error as input and outputting a virtual wrench mapped through $J^\top$ to joint torques—offering natural passivity against high-frequency impact.
- **Position/velocity-controlled platforms (e.g., most industrial arms and position-loop servo dexterous hands)**: Run an outer **admittance control** loop that integrates external force deviations to generate a compliant reference trajectory $\mathbf{x}_c$ tracked by the inner position servo:

$$
\begin{equation}\label{eq:tactile-admittance-law}
M_d (\ddot{\mathbf{x}}_c - \ddot{\mathbf{x}}_d) + D_d (\dot{\mathbf{x}}_c - \dot{\mathbf{x}}_d) + K_d (\mathbf{x}_c - \mathbf{x}_d) = \mathbf{f}_{\text{ext}} - \mathbf{f}_d
\end{equation}
$$

| Symbol | Meaning and engineering notes |
| :--- | :--- |
| $M_d, D_d, K_d \in \mathbb{R}^{6 \times 6}$ | Desired virtual mass/inertia, virtual damping, and virtual stiffness matrices (positive definite; often tuned to critical or slight overdamping to avoid bounce) |
| $\mathbf{x}_d, \dot{\mathbf{x}}_d, \ddot{\mathbf{x}}_d \in \mathbb{R}^6$ | Nominal desired pose, velocity, and acceleration from the planner or policy (rotational components expressed in the Lie-algebra tangent space) |
| $\mathbf{x}_c, \dot{\mathbf{x}}_c, \ddot{\mathbf{x}}_c \in \mathbb{R}^6$ | Compliant reference pose, velocity, and acceleration sent to the low-level position/velocity servo after admittance filtering |
| $\mathbf{f}_{\text{ext}} \in \mathbb{R}^6$ | External contact wrench inferred from visuo-tactile normal/tangential estimates or measured by a wrist 6-axis F/T sensor (bias- and gravity-compensated) |
| $\mathbf{f}_d \in \mathbb{R}^6$ | Desired interaction wrench (can be set to $\mathbf{0}$ during free-space motion or passive yielding) |

A quick sign sanity check on $\eqref{eq:tactile-admittance-law}$: when $\mathbf{f}_d = \mathbf{0}$ and an object pushes the end-effector along $+z$ ($f_{\text{ext}, z} > 0$), steady state gives $K_d(x_{c,z} - x_{d,z}) = f_{\text{ext}, z} > 0$, so the compliant target shifts toward $+z$ to yield and relieve contact force. **Engineering warning**: against very stiff environments (such as a metal tabletop), choosing too small a virtual mass $M_d$ or operating with noticeable force-sensing latency can cause high-frequency ringing in an outer admittance loop; always pair it with low-pass filtering, a minimum virtual inertia floor, and safety clamping (see [6.7 Safety boundaries](/docs/foundations/controllers/impedance-force-control)).

When multi-finger hands or parallel grippers hold objects with unknown friction, a **slip-triggered grip force closed loop** is layered on top to track the minimum sufficient normal force between "dropping" and "crushing":

$$
\begin{equation}\label{eq:tactile-slip-grip-loop}
F_n^{\text{ref}}(t + \Delta t) = \operatorname{clip}\!\Bigl(
F_n^{\text{ref}}(t) + k_s \mathcal{S}(t)\,\Delta t - k_r \bigl(1 - \mathcal{S}(t)\bigr)\bigl(F_n^{\text{ref}}(t) - F_{\min}\bigr)\Delta t,\;
F_{\min},\; F_{\max}
\Bigr)
\end{equation}
$$

| Symbol | Meaning and unit convention |
| :--- | :--- |
| $F_n^{\text{ref}}(t) \in \mathbb{R}$ | Current target normal grip force for the fingers or gripper (N) |
| $\Delta t > 0$ | Control update period (s), matched to the actual tactile slip estimator or outer force-loop rate |
| $\mathcal{S}(t) \in \{0, 1\}$ | Slip trigger flag from $\eqref{eq:tactile-friction-cone-slip}$ (can be smoothly replaced by a continuous slip confidence score) |
| $k_s > 0$ | Grip-force ramp-up rate upon slip detection (N/s), governing how fast slip is arrested |
| $k_r > 0$ | Gentle relaxation coefficient during no-slip intervals ($\text{s}^{-1}$, requiring $0 < k_r \Delta t < 1$ in discrete updates) to prevent sustained over-squeezing |
| $F_{\min}, F_{\max}$ | Minimum holding force and maximum safe force limit (N): the former preserves tactile contact observability, while the latter protects fragile objects and actuators |
| $\operatorname{clip}(\cdot, F_{\min}, F_{\max})$ | Hard saturation clamping operator |

In deployed versions of $\eqref{eq:tactile-slip-grip-loop}$, engineers usually add a **dwell timer**: after each slip-triggered force increase, relaxation is paused for several ticks to avoid a "relax → slip → tighten" limit-cycle oscillation right at the friction boundary.

```mermaid
flowchart TB
    PLAN["Upper task / VLA: target pose x_d, force f_d, axis selection S"] --> GATE{"Low-level interface & contact state"}
    TACT["Visuo-tactile & 6-axis F/T: f_ext, slip flag S(t)"] --> SLIPCTRL["Slip-triggered grip force loop F_n_ref"]
    TACT --> GATE
    SLIPCTRL --> LIMIT["Safety clamping: max force / max torque / loss-of-contact fallback"]
    GATE -->|"Torque-controllable platform"| HYBRID["Raibert-Craig hybrid control or task-space impedance"]
    GATE -->|"Position-loop platform"| ADMIT["Outer admittance filter produces compliant reference x_c"]
    ADMIT --> PD["Inner position / velocity servo"]
    HYBRID --> LIMIT
    PD --> LIMIT
    LIMIT --> ROBOT["Robot arm & dexterous hand actuation"]
    ROBOT -->|"Encoders + elastomer deformation"| TACT
```

## 4. Multi-Finger Dexterous Hand Teleoperation and Keypoint/Vector Retargeting \{#dexterous-retargeting}

Compared with a single-DOF parallel gripper, a **multi-finger dexterous hand** (6–20+ DOFs; see [Mechanics and actuator selection](/docs/foundations/hardware/placeholder) and the ORCA Hand / LEAP Hand comparison in [Open-source robot hardware ecosystem](/docs/foundations/hardware/open-source-hardware-ecosystem)) faces a central obstacle in teleoperation data collection and demonstration transfer: **human and robot hands do not share a one-to-one mapping in link lengths, joint axis placement, thumb opposition angle, or DOF count.** Copying human joint angles dimension-by-dimension (joint-space mapping) often causes fingertips to miss a pinch or repeatedly self-collide, so industry and research rely on **keypoint / vector inverse-kinematics (IK) kinematic retargeting**.

The core idea is to align **functional task vectors** in task space—such as vectors from the palm to each fingertip, or **pinch relative vectors** between the thumb tip and index/middle/ring fingertips to preserve opposition semantics—while solving a constrained joint-space optimization problem with temporal smoothing and collision avoidance:

$$
\begin{equation}\label{eq:tactile-ik-retargeting}
\mathbf{q}_t^\* = \arg\min_{\mathbf{q} \in [\mathbf{q}_{\min}, \mathbf{q}_{\max}]}
\left[
\sum_{i \in \mathcal{V}} w_i \bigl\|\mathbf{v}_i^{\text{robot}}(\mathbf{q}) - \beta_i \mathbf{v}_i^{\text{human}}(t)\bigr\|_2^2
+ \lambda_{\text{sm}} \|\mathbf{q} - \mathbf{q}_{t-1}^\*\|_2^2
+ \lambda_{\text{col}} \sum_{(a, b) \in \mathcal{P}} \max\!\bigl(0,\, d_{\text{safe}} - d_{ab}(\mathbf{q})\bigr)^2
\right]
\end{equation}
$$

| Symbol | Meaning and engineering notes |
| :--- | :--- |
| $\mathbf{q} \in \mathbb{R}^{n_h}$ | Independent actuated joint angle vector of the dexterous hand (for underactuated or linkage-coupled fingers, passive joints enter forward kinematics via coupling relations) |
| $[\mathbf{q}_{\min}, \mathbf{q}_{\max}]$ | Soft joint box limits, typically inset from mechanical hard stops by a safety margin |
| $\mathbf{q}_t^\*, \mathbf{q}_{t-1}^\*$ | Optimal target joint angles at the current and previous control steps |
| $\mathcal{V}$ | Set of key task vectors (e.g., palm-to-fingertip vectors, thumb-to-index pinch vector, adjacent-finger spacing vectors) |
| $\mathbf{v}_i^{\text{robot}}(\mathbf{q}) \in \mathbb{R}^3$ | $i$-th task vector computed via robot forward kinematics (FK), expressed in a unified palm coordinate frame |
| $\mathbf{v}_i^{\text{human}}(t) \in \mathbb{R}^3$ | Corresponding human task vector extracted from hand mocap, VR gloves, or visual pose estimation (must align strictly with the robot palm axes) |
| $\beta_i > 0$ | Morphological scaling factor compensating for palm-width and phalanx-length differences so pinches neither hover apart nor over-penetrate |
| $w_i > 0$ | Tracking weight for each task vector (precision pinching typically assigns higher weight to the thumb–index opposition vector) |
| $\lambda_{\text{sm}} > 0$ | Temporal smoothing weight suppressing null-space jitter and sensor noise amplification (must be scaled consistently with squared length units of $w_i$) |
| $\mathcal{P}$ | Set of link/phalanx collision pairs monitored for self-collision or inter-finger interference (including fingertip-to-fingertip and fingertip-to-palm) |
| $d_{ab}(\mathbf{q})$ | Signed distance between collision geometries of links $a$ and $b$ (positive when separated, negative when penetrating) |
| $d_{\text{safe}} > 0, \lambda_{\text{col}} > 0$ | Minimum clearance threshold and quadratic collision-penetration penalty weight |

```mermaid
flowchart LR
    CAP["Input source: VR glove / optical mocap / visual hand pose"] --> KP["Keypoint extraction & palm-frame alignment"]
    KP --> VEC["Construct functional vectors & morphological scaling beta_i"]
    VEC --> OPT["Constrained IK optimization solver"]
    OPT --> MAP["Coupled / underactuated joint mapping & velocity limits"]
    MAP --> HAND["Dexterous hand low-level actuators"]
    TAC["Fingertip visuo-tactile feedback (optional)"] -->|"Over-squeeze / slip correction"| MAP
```

In dexterous retargeting practice, three pitfalls most often cause configurations that look clean offline to fail on real hardware:

1. **Morphological mismatch and "hovering pinch / penetrating pinch"**: Applying a single uniform scale factor $\beta$ across all vectors means that if the robot thumb is proportionally shorter than a human thumb, the human fingers touch while the robot fingertips still leave a gap; conversely, if the robot hand is larger, commands drive the fingertips into one another. In practice, engineers **calibrate $\beta_i$ per pinch task vector** and hand off grip force control to tactile or motor-current feedback once contact is made.
2. **Self-collision and geometric penetration**: The soft penalty in $\eqref{eq:tactile-ik-retargeting}$ can still allow transient mesh interpenetration when $\lambda_{\text{col}}$ is too small or solver step sizes are too large. Before deploying to real hardware, sweep target trajectories in MuJoCo or a kinematic checker using simplified capsule collision pairs—paying special attention to index/middle finger adduction and thumb opposition trajectories.
3. **Tracking noise and underactuated coupling mismatch**: Monocular visual hand tracking jumps easily under occlusion. Beyond $\lambda_{\text{sm}}$ smoothing and low-pass filtering, tendon-driven or linkage-underactuated hands must encode mimic coupling ratios and motor stroke saturation inside the IK constraints so unreachable postures are never repeatedly fed to the actuators.

## 5. Tactile Simulation Trade-Offs and Multimodal Policy Integration \{#tactile-sim-and-policies}

### 5.1 Analytic/Rendering-Driven, Calibration-LUT, and Continuum Elastomer Coupled Simulation Comparison \{#tactile-simulation-tradeoffs}

Training policies with tactile inputs or validating control loops at scale in simulation faces the classic three-way trade-off among **physical fidelity, simulation throughput, and Sim2Real gap**. The table below qualitatively compares three mainstream visuo-tactile simulation paradigms (without citing unverified local frame rates or success percentages):

| Simulation paradigm | Representative approach | Core modeling principle | Normal geometry & texture | Tangential force / marker slip | Calibration & modeling cost | Compute throughput profile | Main Sim2Real gaps & suited stage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Rendering-driven optical simulation** | **TACTO** (Wang et al., 2022) | Once a physics engine (e.g., PyBullet) resolves contact poses, off-screen rasterization renders depth and multi-color lighting to synthesize images | Generates high-resolution local contours and depth profiles cleanly | Raw rigid-body contact poses lack true elastomer shear strain and usually require extra heuristic or proxy models | Low–medium (configure optical materials, light directions, and camera parameters) | Depends on GPU/CPU rendering pipeline; faster than FEM, but much slower than pure low-dimensional state physics steps | Optical shadows diverge from real elastomer non-uniform scattering and creep; suited for rapid prototyping, visuo-tactile pretraining, and curriculum setup |
| **Data/LUT-calibrated simulation** | **Taxim** (Si & Yuan, 2022) | Uses a small set of real indentation calibration samples to fit a "contact height/gradient → RGB image" optical mapping, combined with elastomer deformation approximations (such as multi-layer height superposition) | Color appearance closely matches the real sensor's optical response | Marker displacement models can be layered onto deformation approximations, though large shear and hysteresis remain hard to capture fully | Medium (requires collecting sphere-indentation calibration samples on the target physical sensor) | Lookup and local image operations are lightweight, enabling batch offline synthesis and small-to-medium-scale RL | Requires recalibration after swapping sensor batches, membrane wear, or recoating; suited for hardware-aligned (e.g., GelSight) data alignment and policy fine-tuning |
| **Continuum / FEM elastomer coupled simulation** | Finite Element Method (FEM) or elastic contact coupled simulation | Directly solves elastomer constitutive mechanics, large-deformation contact complementarity, and Coulomb friction fields before driving optical or marker outputs | Captures continuous indentation, rounded edge wrapping, and contact-area evolution | Highest theoretical fidelity; can explicitly reproduce partial sticking, peripheral micro-slip, and tangential hysteresis | High (requires identifying hyperelastic constitutive parameters, friction parameters, and fine meshing) | Highest per-step compute cost; high-resolution parallel sampling is substantially costlier than the first two classes | Still bounded by real membrane aging, viscoelastic relaxation, and object micro-roughness; suited for fine contact-mechanics analysis, high-risk assembly validation, or offline Teacher reference generation |

> **Practical Hybrid Workflow**: Production teams rarely rely on a single simulator from end to end. A common trajectory is **validating control laws, rewards, and asymmetric observation interfaces in rigid-body physics simulation → adding TACTO / Taxim-level lightweight tactile observations for policy exploration and multimodal encoder warm-up → aligning optical distributions and slip thresholds on a small set of real teleoperation or online interaction data**. For a deep dive into **TACTO**, **Taxim**, **TacEx** (GPU IPC soft-body FEM), and the glue-free swappable magnetic skin **AnySkin**, along with hardware and simulator selection matrices, continue to [Visuo-tactile simulation engines & open-source tactile skins](./tactile-simulation-and-skins).

### 5.2 Engineering Patterns for Integrating Tactile Representations into RL and VLA Policies \{#multimodal-policy-integration}

Looking back at a classic milestone documented on this site: the [OpenAI dexterous hand studies](/docs/introduction/history) (2018 in-hand block reorientation, arXiv:1808.00177; 2019 one-handed Rubik's cube solving, arXiv:1910.07113) relied primarily on **PPO** (see [PPO algorithm](/docs/foundations/rl-for-robotics/ppo)) with massive Domain Randomization plus external vision and proprioception for Sim2Real transfer, rather than high-resolution visuo-tactile skin. That highlights an important engineering principle: **for rigid-body manipulation cleanly observable from multi-view cameras, vision + proprioception + domain randomization is already remarkably strong; once tasks enter heavy occlusion, fragile objects, blind insertion, or unknown friction coefficients, tactile sensing becomes the key to breaking the observability bottleneck.**

When feeding touch into reinforcement learning (PPO / [SAC](/docs/foundations/rl-for-robotics/sac)), [imitation learning](/docs/foundations/rl-for-robotics/imitation-learning) (currently in Chinese), or [VLA policies](/docs/foundations/vla/vla-intro), engineering systems generally adopt four fusion patterns:

1. **Pixel-Level Image Encoding Fusion (Early / Mid Visual-Tactile Fusion)**: Encodes RGB tactile frames alongside wrist/third-person camera images through lightweight CNN/ViT backbones into tokens, concatenates them with proprioceptive states, and feeds the action head or diffusion/chunking policy. Pros: preserves rich contact texture; cons: prone to overfitting specific elastomer base colors, dust, or surface scratches (apply background subtraction and random brightness/color-jitter augmentation before deployment).
2. **Explicit Geometric and Marker-Flow Representations (Geometric / Flow Tokens)**: Runs the Section 2 pipeline first to extract compact physical statistics (contact area, indentation centroid, estimated normal/tangential force, mean shear, and relative velocity variance) before feeding the policy. Transfers more robustly across sensor batches and Sim2Real, at the cost of discarding fine-grained texture semantics.
3. **Dual-Rate Hierarchical Integration (Slow Policy + Fast Reflex)**: Because VLA inference often runs at only a few Hz to ~15 Hz, high-rate slip suppression and contact-force clamping must never block waiting for a large model. A more reliable architecture lets the **low-frequency VLA/RL policy output nominal trajectories and desired contact forces/stiffness, while the high-frequency control loop directly evaluates $\eqref{eq:tactile-friction-cone-slip}$ and $\eqref{eq:tactile-slip-grip-loop}$ for millisecond-scale anti-slip and admittance yielding** (fully consistent with the safety layering in [6. Impedance and force control](/docs/foundations/controllers/impedance-force-control)).
4. **Asymmetric Actor-Critic (Privileged Contact State)**: During simulation training, the Critic reads exact contact forces, local friction coefficients, and ground-truth object poses, whereas the Actor receives only deployment-available proprioception, observation history, and degraded tactile representations (such as noisy markers or coarse contact maps), reducing policy dependence on idealized ground-truth forces.

## 6. Typical Failure Modes and Real-Robot Deployment Engineering Checklist \{#failure-modes-checklist}

| Failure mode | Typical on-robot symptom | Root-cause localization direction | Engineering mitigation |
| :--- | :--- | :--- | :--- |
| **Elastomer wear, delamination, or indentation hysteresis** | Ghost residuals in unloaded frames; phantom bumps in the height field without contact | Reflective membrane scratched by sharp parts, silicone aging, or adhesive bubbles | Establish unloaded health-check baselines and periodic recalibration; use quick-swap gel cartridges (e.g., DIGIT-style pads) |
| **Light leakage and specular highlight artifacts** | Biased normal maps or false contact peaks under bright ambient lighting | Gaps in housing light seals or localized peeling of the reflective coating | Improve light-tight sealing; add saturated-pixel detection and automatic unloaded reference re-capture |
| **Low-frequency Poisson integration drift** | Flat contact surfaces reconstruct as a "curved ramp" or slowly float upward | Systematic gradient zero-bias in photometric stereo or LUT calibration | Enforce $\left.h\right\vert_{\partial\Omega}=0$ boundary constraints, unloaded difference zeroing, and high-pass / edge-flattening post-processing |
| **Marker tracking loss or missed gross slip** | Sudden jumps in the velocity field under large deformation, or variance unexpectedly dropping | Occlusion, insufficient frame rate, or relying solely on variance while ignoring gross rigid-body slip | Run the friction-cone force ratio and mean-velocity jump in parallel ($\eqref{eq:tactile-friction-cone-slip}$), with tracking-loss fallback |
| **Multi-rate timestamp misalignment** | Dynamic contact transients "trigger force control before indentation appears" or oscillate with lag | Buffered USB frame buildup in the visuo-tactile stream out of sync with joint encoders or wrist cameras | Unify hardware or monotonic clock sources; drop stale frames and check frame age and topic rates before fusion |
| **Admittance/hybrid ringing or stiff-soft switching shock** | Arm vibrates upon hitting a rigid surface and trips over-current E-stop | Excessive stiffness $K_d$, overly small virtual inertia $M_d$, delayed force signals, or hard switching of $S$ | Ramp stiffness and desired forces smoothly, increase damping ratio and signal filtering, and enforce hard force/torque clamps |
| **Retargeting self-collision or morphological over-squeeze** | Fingertips graze or collide on hardware; underactuated motors stall or crush objects | Mismatched scale factors $\beta_i$, $\lambda_{\text{col}}$ too small, or omitted coupling ratios | Calibrate pinch-vector scales individually, sweep link clearances in simulation first, and layer tactile/current force limits |
| **Sim2Real shear/optical domain gap** | Tactile policy trained in sim continuously triggers false slip alarms or misses grasps on real hardware | Rendered images omit real elastomer scratches and non-uniform lighting; friction/viscoelastic mismatch | Prefer background-subtracted or geometric/flow features, combined with small-batch real calibration data and domain randomization fine-tuning |

**Minimum 6-item pre-deployment checklist for real hardware**:

1. **Unloaded and standard-indenter self-check**: On power-up, verify that the mean and variance of the unloaded difference frame lie within nominal bounds, and press a known spherical or stepped calibration block to confirm gradient directions and normal depth sign conventions.
2. **Timestamp and frame-age gate**: Confirm that `header.stamp` values from the visuo-tactile stream, wrist cameras, and joint encoders increase monotonically without long-tail buffer backlog.
3. **Dual-channel incipient and gross slip validation**: Manually induce both micro-slip and rapid drag on a non-fragile test object to verify that alert latency in $\eqref{eq:tactile-friction-cone-slip}$ and upper force clamping in $\eqref{eq:tactile-slip-grip-loop}$ work cleanly without limit-cycle chatter.
4. **Control safety boundaries**: Verify that maximum normal force $F_{\max}$, joint torque limits, velocity caps, and "loss-of-contact fallback mode" are all active for stiff-contact tasks.
5. **Retargeting and joint-limit dry run**: Replay target teleoperation trajectories end-to-end in unloaded space and simulation, checking soft joint limits, minimum self-collision clearance, and coupled-finger synchronization.
6. **Low-speed staged commissioning**: Progress strictly through "unloaded free motion → soft-object trial grasps → compliant rigid-contact assembly → closed-loop policy takeover," logging synchronized tactile frames, wrenches, and joint trajectories at each stage for post-mortem review.

## 7. Further Reading, References, and Exercises \{#references-and-exercises}

**Further Reading on This Site**

- **Perception and calibration foundation**: [Localization, touch, and perception systems overview](./placeholder) · [Visuo-tactile simulation engines & open-source tactile skins](./tactile-simulation-and-skins) · [Sensor calibration and Sim2Real](/docs/foundations/perception/sensor-calibration-sim2real) · [Odometry, timestamps, and state estimation](/docs/foundations/perception/odo-timestamps-state-estimation)
- **Contact control and kinematics**: [6. Impedance and force control](/docs/foundations/controllers/impedance-force-control) · [Controllers guide](/docs/foundations/controllers/intro) · [Kinematics and coordinate transforms](/docs/foundations/robotics-and-ros2/kinematics_transform) (currently in Chinese) · [FK/IK implementation](/docs/foundations/robotics-and-ros2/fk_ik_implementation) (currently in Chinese)
- **Hardware, simulation, and learning policies**: [Mechanics and actuator selection](/docs/foundations/hardware/placeholder) · [Open-source robot hardware ecosystem](/docs/foundations/hardware/open-source-hardware-ecosystem) · [Getting started with MuJoCo](/docs/foundations/simulation/mujoco) · [PPO algorithm](/docs/foundations/rl-for-robotics/ppo) · [SAC algorithm](/docs/foundations/rl-for-robotics/sac) · [Imitation learning](/docs/foundations/rl-for-robotics/imitation-learning) (currently in Chinese) · [VLA foundation models](/docs/foundations/vla/vla-intro) · [VLA Chapter 15: Bimanual Manipulation and Whole-Body Loco-Manipulation Frontier](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Chapter 17: Force-Aware and Visuo-Tactile VLA Frontier (Sparsh, ForceVLA, and Tactile-VLA)](/docs/foundations/vla/tactile-and-force-aware-vla)
- **Hands-on projects and historical context**: [Robot arm series overview](/docs/practices/robot-arm/placeholder) · [Brief history of embodied AI (including OpenAI 2018/2019 dexterous hand milestones)](/docs/introduction/history)

**Classic References (Verified Principles and Sources Only)**

1. **Woodham, R. J. (1980).** *Photometric method for determining surface orientation from multiple images.* — Establishes photometric stereo for recovering surface normal maps from multiple directional light sources (corresponding to $\eqref{eq:tactile-photometric-stereo}$).
2. **Raibert, M. H., & Craig, J. J. (1981).** *Hybrid Position/Force Control of Manipulators.* — Introduces the orthogonal selection-matrix decomposition of position and force subspaces in a constraint frame (corresponding to $\eqref{eq:tactile-hybrid-selection}$).
3. **Hogan, N. (1985).** *Impedance Control: An Approach to Manipulation.* — Formulates impedance control to shape end-effector interaction behavior as controllable virtual stiffness, damping, and inertia.
4. **Yuan, W., Dong, S., & Adelson, E. H. (2017).** *GelSight: High-Resolution Robot Tactile Sensors for Estimating Geometry and Force.* — Systematically presents the GelSight paradigm combining an elastomer coating, directional RGB lighting, photometric stereo reconstruction, and marker slip analysis.
5. **Lambeta, M., et al. (2020).** *DIGIT: A Novel Design for a Low-Cost Compact High-Resolution Tactile Sensor with Application to In-Hand Manipulation.* — Introduces the compact, modular, low-cost DIGIT visuo-tactile sensor tailored for fingertip integration.
6. **Wang, S., Lambeta, M., Chou, P.-W., & Calandra, R. (2022).** *TACTO: A Fast, Flexible, and Open-Source Simulator for High-Resolution Vision-Based Tactile Sensors.* — Open-source rendering-driven simulator for high-resolution visuo-tactile sensors.
7. **Si, Z., & Yuan, W. (2022).** *Taxim: An Example-Based Simulation Model for GelSight Tactile Sensors.* — Example-based optical calibration and deformation simulation model for GelSight sensors.
8. **OpenAI (2018, 2019).** [Learning Dexterous In-Hand Manipulation](https://arxiv.org/abs/1808.00177) (2018) and [Solving Rubik's Cube with a Robot Hand](https://arxiv.org/abs/1910.07113) (2019) — Milestones in PPO plus large-scale domain randomization for dexterous in-hand manipulation documented in this site's [History](/docs/introduction/history).

**Thought & CPU-Reproducible Exercises**

1. **Poisson Integration Numerical Experiment (Pure NumPy/SciPy)**: Synthesize a hemispherical indentation height field $h_{\text{gt}}(x, y)$, compute its analytical gradients $(p, q)$, and inject varying levels of zero-mean Gaussian noise plus tiny constant biases $(+b_p, +b_q)$. Implement a discrete Poisson solver for $\eqref{eq:tactile-poisson-reconstruction}$ using DST, observe the low-frequency doming artifact introduced by constant gradient bias, and verify the effect of $\left.h\right|_{\partial\Omega}=0$ and gradient mean-subtraction preprocessing.
2. **Slip-Triggered Closed-Loop Simulation (Pure Python)**: Construct a 1-DOF grasping model with a time-varying unknown friction coefficient $\mu(t)$ and step tangential disturbances. Implement and compare three controllers using $\eqref{eq:tactile-slip-grip-loop}$—"relative velocity variance only," "parallel friction-cone ratio + variance," and "no dwell timer vs. dwell timer"—comparing their grip-force waveforms during gross slip transients and steady holding.
3. **2D Three-Joint Opposition Scaling Experiment**: Build a planar "human two-finger" and "robot two-finger" model with mismatched phalanx length ratios. Compare direct joint-angle copying against thumb–index pinch-vector IK retargeting via $\eqref{eq:tactile-ik-retargeting}$ to inspect hovering gaps or fingertip penetration at closure, and test extreme inputs after removing the collision penalty ($\lambda_{\text{col}} = 0$).
