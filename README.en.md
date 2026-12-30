<div align="center">
  <img src="static/img/embodied-ai-learning.webp" width="100%" alt="Embodied AI workbench with a simulation, robot arm, quadruped, and humanoid" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>An open course for learning embodied AI from foundations to full-stack robotics</b></p>

<p align="center">
  <a href="README.md" lang="zh-Hans">中文</a> · <b>English</b> · <a href="README.it.md" lang="it">Italiano</a>
</p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/en/"><img alt="Online Tutorial" src="https://img.shields.io/badge/Docs-Online%20Tutorial-2563eb?style=flat-square" /></a>
  <a href="#course-outline"><img alt="Languages: Chinese, English, Italian" src="https://img.shields.io/badge/i18n-%E4%B8%AD%E6%96%87%20%7C%20EN%20%7C%20IT-0f766e?style=flat-square" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation"><img alt="Browser Simulation: 7 Robots" src="https://img.shields.io/badge/Browser%20Sim-7%20Robots-4f46e5?style=flat-square" /></a>
  <a href="#zero-setup-browser-interactive-labs"><img alt="Browser Interactive Labs: 13+ Live" src="https://img.shields.io/badge/Interactive%20Labs-13%2B%20Live-7c3aed?style=flat-square" /></a>
  <a href="#pure-cpu-reproducible-python-sandbox-matrix"><img alt="Pure-CPU Zero-Dependency Sandboxes: 10 Suites · 135 Tests" src="https://img.shields.io/badge/CPU%20Sandboxes-10%20Suites%20%C2%B7%20135%20Tests-334155?style=flat-square" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="License: CC BY-NC-SA 4.0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>
</p>

<h3 align="center">🤝 Supported by</h3>

<p align="center">
  <a href="i18n/en/docusaurus-plugin-content-docs/current/practices/amd/intro.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo_amd_wht.svg" />
      <source media="(prefers-color-scheme: light)" srcset="assets/logo/logo_amd.svg" />
      <img src="assets/logo/logo_amd.svg" width="220" alt="AMD University Program" />
    </picture>
  </a>
</p>

> [!TIP]
> **📖 Read online: [Open the course →](https://datawhalechina.github.io/dive-into-embodied-ai/en/)** ｜ **🎮 Browser sim: [7 robots →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation)** ｜ **🧪 Interactive labs: [Zero-setup lab matrix →](#zero-setup-browser-interactive-labs)** ｜ **💻 Pure-CPU sandboxes: [10 Suites · 135 stdlib tests →](#pure-cpu-reproducible-python-sandbox-matrix)**

> [!NOTE]
> **Translation scope (verified against 215 source docs: EN 157 · IT 135 · EN-only 22 · Chinese-only 58):**
> - **Translated in both English & Italian (135 docs):** README, site UI/navigation, simulation model guides (`simulation/README.en.md` & `README.it.md`), complete Introduction (`introduction/` & `resources/`, 13 docs), `overview/` (`embodied-ai-roadmap.md` & `embodied-debugging-playbook.md`, 2 docs), Foundations skill tree, **RUA & Agentic Robotics ch. 0–8 (9 docs)** (incl. ROS 2 native MCP bridge, multi-robot orchestration, CaP/MOKA/ReKep constraint planning, real-time harness/RUABench & safety alignment/jailbreak guardrails/CBF), **VLA** (intro + ch. 1–22, **23 docs**, incl. tri-rate deployment, open-weights comparison, bimanual/loco-manipulation, human video/cross-embodiment, visuo-tactile/force-aware VLA, deformable object manipulation, spatial-reasoning VLAs & next-gen open foundations, RL post-training frontiers, 3D spatial / cross-embodiment diffusion / long-horizon memory VLAs, and adaptive action chunking / async real-time correction VLAs), **Controllers** (intro + ch. 1–9, 10 docs), **Perception & Visuo-Tactile** (6 docs: overview, calibration/sim2real ch. 1–4, tactile & dexterous manipulation), **Hardware** (4 docs: overview, actuators/teleop/bus selection, physical safety & fault-tree analysis, open-source hardware ecosystem), **World Models ch. 0 & 2–7 (7 docs)** (DreamerV3, CarDreamer, video & 3DGS Real-to-Sim, physics evaluation, WAM / V-JEPA 2-AC, RL simulators / evaluation proxies), **VLM intro + ch. 1–6 (7 docs)**, **ROS 2 overview (`0.intro.md`)**, **Simulation ch. 1, 2, 3, 3.1, 6 & 7 (`1.intro.md`, `2.isaac_sim.md`, `3.mujoco.md`, `3.1.mjcf-element.md`, `6.gpu-simulators-and-world-models.md` & `7.newton-physics-and-nextgen-benchmarks.md`, 6 docs)**, **RL for Robotics** (ch. 1, 3, 4, 7, 10 PPO, 11 SAC, 13 HIL-SERL/RLPD & quick reference, 8 docs), Projects overview, **`practices/amd/` (5 docs: `intro.md`, `pupper-control/{intro,vla}.md`, `unitree-rl-mjx/{index,training}.md`)**, **Humanoid (7 docs)** (overview, balance control, `lipm-sandbox`, motion tracking, `wbc-foundation-models`, `whole-body-teleop-and-hoi`, task planning), **Robot Arm (11 docs)** (overview, `mujoco-arm-pick-place`, `rua-mcp-sandbox`, `rekep-constraint-sandbox`, `safety-envelope-sandbox`, `cbf-safety-filter-sandbox`, `bimanual-impedance-sandbox`, embodied data flywheel/`imitation-learning`, `automated-data-and-behavior1k`, `ros2-arm-control`, `so101-lerobot-real`), **Mobile Manipulation (7 docs)** (overview, SLAM/Nav2, VLN, `vln-foundation-models`, `topo-sandbox`, `sensor-sync-calib-sandbox`, cooperative manipulation), and **Quadruped (7 docs)** (`petoi-at-family` 2 docs, Sim2Sim & Sim2Real guides, `sysid-sandbox`, and `quaddle-mujoco/{controller-skills,optimization}.md`).
> - **English-only — Italian still in Chinese (22 docs):** RL ch. 2 (`mdp`), 5 (`temporal-difference`), and 6 (`dqn`) (3 docs); `practices/quadruped/placeholder.md`; `practices/quadruped/servo-gait-cmaes/index.md`; the other 14 docs in `practices/quadruped/quaddle-mujoco/` (16 total in EN vs 2 in IT); and `practices/vla/quaddle/` (3 docs).
> - **Still in Chinese in both EN & IT (58 docs):** `foundations/world-model/1.survey-and-map.md`, `foundations/communication/can-mcu.md`, RL ch. 8 / 9 / 12 (3 docs), `foundations/robotics-and-ros2/` ch. 1–12 (12 docs), `foundations/simulation/` ch. 4–5 (2 docs), 3 remaining `overview/` guides (`algorithm-engineer-transition`, `learning-path`, `robotics-and-ros2-roadmap`), 6 `practices/amd/` sub-project docs (`aup-learning-cloud.md`, `microduck-rl/index.md`, `pupper-control/locomotion.md`, `unitree-rl-mjx/{environment-setup,sim2sim}.md`, `vla-act/index.md`; `intro.md` and 4 sub-project docs are trilingual), 15 `practices/humanoid/` sub-project docs (`unitree-g1` 4, `microduck-rl` 4, `flamingo-isaaclab` 7), `practices/quadruped/cs123/` (9 docs), 4 `practices/robot-arm/` docs (`data-collection/` 1 & `ddpg-mujoco/` 3), and `practices/vla/{act,recap}/index.md` (2 docs). Untranslated pages display an honest Chinese-content notice on the website, and the language menu switches between 中文, English, and Italiano on the same page.

## 🎯 About this project

An open-source course taking you from beginner concepts to full-stack engineering in embodied AI. Centered on the real-world **perception–decision–control** closed loop, it connects VLM multimodal foundations with sensor calibration and visuo-tactile perception, classical control (ch. 1–9, incl. Pinocchio / Crocoddyl / cuRobo) and RL, VLA ch. 1–22 (including bimanual/loco-manipulation, human video/cross-embodiment, visuo-tactile/force-aware models, deformable object manipulation, spatial-reasoning VLAs & next-gen open foundations, RL post-training frontiers, 3D spatial / cross-embodiment diffusion / long-horizon memory VLAs, and adaptive action chunking / async real-time correction VLAs) with tri-rate edge deployment, world models ch. 0 & 2–7 (video & 3DGS Real-to-Sim, physics evaluation, WAM / V-JEPA 2-AC, and RL simulators / evaluation proxies; ch. 1 survey & map remains Chinese-only), RUA (Robot-Use Agent) ch. 0–8 (ROS 2 MCP bridging, multi-robot orchestration, Code as Policies / MOKA / ReKep constraint planning, real-time harness/RUABench, and safety alignment/jailbreak guardrails/CBF), simulation ch. 1–7 (incl. GPU simulator selection, Newton differentiable multi-solver physics, and VLABench/RoboMME/RoboChallenge benchmarks), and open-source hardware ecosystem / physical safety engineering (ch. 1–3)—turning principles into runnable, verifiable code across zero-setup browser interactive labs, pure-CPU reproducible sandboxes, GPU training, and real-robot checklists.

## 🧭 Getting started

Embodied AI spans many disciplines—**you do not need to finish all the theory before building**. Follow three practical steps:

1. **Build a learning map first**: skim the [Introduction](i18n/en/docusaurus-plugin-content-docs/current/introduction/intro.md) to grasp core concepts, robot skills, platforms, and how the stack fits together (or jump straight into the [Zero-setup browser interactive labs](#zero-setup-browser-interactive-labs)).
2. **Study foundations with concrete questions**: pick an area that interests you, look up chapters in [Foundations](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) on demand, and diagnose failures with the [Embodied Policy Debugging & Failure Playbook](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md).
3. **Solve real problems through projects**: run a full loop in [Projects](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices)—reproducing, tuning, and debugging in pure-CPU sandboxes, simulation, or real hardware.

### Quick entry by hardware tier

| Hardware tier | Recommended path | Key entry points |
| :--- | :--- | :--- |
| **Browser zero-setup** (no local install) | Drive 7 RL robots with live push recovery, explore 9 new interactive playgrounds (incl. bimanual impedance, VLN topological planning, ReKep 2D constraints, physical safety envelope, and QDD actuator SysID calibration), plus CS123 PD/FK/IK and sensor calibration micro-labs | [Interactive Labs Matrix](#zero-setup-browser-interactive-labs) · [Simulation Lab](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) · [Quaddle Interactive Course](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/quaddle-mujoco#live-demo) |
| **Pure CPU** (zero / light deps) | Run 10 pure-stdlib sandboxes (**135 unit tests**) in ~14 s to verify contracts/constraints/safety envelopes/CBF-QP/mechanics/cloth/topology/balance/clock & extrinsic calibration/actuator SysID, or use light-dep MuJoCo + NumPy for gait search and actuator stress tests | [Pure-CPU Sandbox Matrix](#pure-cpu-reproducible-python-sandbox-matrix) · [Quaddle Track A](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/robot-harness.md) · [Debugging Playbook](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md) |
| **Single GPU** (CUDA / AMD ROCm) | Fine-tune edge VLAs, bimanual imitation learning, and parallel legged/humanoid RL policies | [Quaddle SmolVLA](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT Bimanual (ZH)](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [GPU Simulators](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton & Benchmarks](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [AMD ROCm Zone](i18n/en/docusaurus-plugin-content-docs/current/practices/amd/intro.md) |
| **Real hardware & integration** | Size actuators, buses, and physical safety (STO / FTA), select open-source dexterous hands, bimanual arms, or low-cost humanoid platforms, align joint zeros and latency budgets, and wire ROS 2 MCP with staged E-stop checks | [Actuators & Buses](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [Physical Safety & FTA](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [Open-Source Hardware Ecosystem](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [SO-101 + LeRobot](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [OpenCat Serial Bridge](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Sim2Real Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

<a id="zero-setup-browser-interactive-labs"></a>

## 🧪 Zero-Setup Browser Interactive Labs

No Python, CUDA, or MuJoCo installation required—open your browser to interactively inspect RL locomotion, safety guardrails, action-chunk smoothing, tri-rate async fallback, inverted-pendulum push recovery, bimanual cooperative impedance / internal-force allocation, VLN topological planning & anti-loop exploration, ReKep 2D relational keypoint constraint detouring, collaborative-robot physical safety envelopes, and QDD actuator system identification (SysID) ridge regression and delay calibration.

| Interactive lab | Core experiment | Launch online | Local source doc |
| :--- | :--- | :--- | :--- |
| **7-Robot MuJoCo WASM Simulation Lab** | Drive `Quaddle` / `Go2` / `G1` / `H1` / `H1-2` / `Pupper v3` / `MicroDuck` across 4 physical arenas and 4 360° backdrops with live push-recovery tests | [Open Simulation Lab →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) | [Model Guide](simulation/README.en.md) |
| **RUA Safety Guardrail Playground (`RuaSafetyPlayground`)** | Compare `naive` vs `harness` safety guardrails while injecting packet loss, stale frames, and pose drift; watch braking limits, `UNKNOWN_STATE` isolation, and self-recovery | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/rua-mcp-sandbox#interactive-playground) | [RUA MCP Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) |
| **Action Chunking & RTC Playground (`ActionChunkingPlayground`)** | Tune inference delay `d`, execution horizon `s`, and guidance `β` to compare hard switching, seam inpainting, and smooth async RTC trajectories | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/foundations/vla/rtc_realtime_execution#action-chunking-playground) | [VLA Ch. 10 RTC](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/10.rtc_realtime_execution.md) |
| **Tri-Rate Timeline & Fallback Simulator (`TriRateTimelinePlayground`)** | Visualize `Agent 1 Hz / VLA 50 Hz / PD 500 Hz` lock-free triple-buffer SPSC timing, inference jitter, and the 4-level degraded safety state machine | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#interactive-timeline-playground) | [VLA Ch. 13 Tri-Rate](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) |
| **LIPM + Capture Point Balance Lab (`LipmBalancePlayground`)** | Switch G1 / MicroDuck scales and push impulses to inspect instantaneous capture point (DCM), asymmetric foot bounds, bounded-CMP hip strategy, and multi-step capture | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/humanoid/balance-control/lipm-sandbox#interactive-playground) | [LIPM Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) |
| **Bimanual Cooperative Impedance & Internal-Force Playground (`BimanualImpedancePlayground`)** | 1:1 mirror of the 500 Hz 6-DoF closed-chain sandbox: switch 7 presets, tune target internal force, friction, calibration offset & external wrench impulses, and inspect the Coulomb friction cone, null-space clamping & `m/mm` scale invariance | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) | [Bimanual Impedance Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) |
| **VLN Topological Planning & Anti-Loop Exploration Playground (`VlnTopoPlayground`)** | 1:1 mirror of the pure-stdlib topological planning sandbox: step through 5 indoor scenarios × 3 strategies, click edges or use the keyboard to block/unblock corridors live, tune `α / β / γ / λ` and visit caps, and inspect Dijkstra detours, candidate quarantine without severing transit edges & honest-stop criteria | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) | [VLN Topo Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) |
| **ReKep 2D Relational Keypoint Constraint & Detour Playground (`RekepConstraintPlayground`)** | 1:1 mirror of the pure-stdlib damped LM solver: switch 4 presets, tune obstacle disk / safety margin, toggle segment-midpoint anti-tunneling constraints to compare chord-tunneling rejection, compare `straight_only` vs `multi_init`, and scrub iteration snapshots | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) | [ReKep 2D Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) |
| **Cobot Physical Safety Envelope & Collision Energy Playground (`SafetyEnvelopePlayground`)** | 1:1 mirror of the pure-stdlib 100 Hz safety envelope simulator: switch 6 pedagogical presets, tune speed / mass / contact area / padding stiffness & sensor frame age, contrast clamping vs. pressure-first breach, SSM stacked breakdown, `5.0 vs. 1.5 m/s²` braking curves, 40 ms brake lag & unthrottled E-stop / strict boolean reset drill | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) | [Safety Envelope Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) |
| **QDD Actuator SysID Ridge & Delay Calibration Playground (`SysidActuatorPlayground`)** | 1:1 mirror of the pure-stdlib 1-DoF actuator SysID sandbox: switch 4 diagnostic presets, tune delay `d_ticks`, Coulomb friction `τ_c`, log regularization `λ`, excitation / perturbation amplitude & saturation mask, and inspect parameter errors, delay RMSE valley, `κ` log gauge & closed-loop PD+FF step / held-out waveforms | [Open Playground →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground) | [SysID Actuator Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) |
| **CS123 Control & Kinematics Micro-Labs (PD / FK / IK)** | Three standalone browser pages: tune `Kp / Kd` response curves, drag joint angles for forward kinematics, and test damped least-squares (DLS) IK near singularities | [PD (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/pd-playground) · [FK (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/fk-playground) · [IK (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/ik-playground) | [CS123 Quadruped (ZH)](docs/practices/quadruped/cs123/0.intro.md) |
| **Online Sensor Extrinsic Calibration Lab** | Adjust camera–LiDAR/body extrinsics and inspect reprojection errors to see how calibration residuals degrade downstream perception and grasping | [Open Lab (ZH) →](https://datawhalechina.github.io/dive-into-embodied-ai/perception/sensor-calibration-playground) | [Calibration & sim2real](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) |
| **Quaddle Interactive Course (46 Controller Skills)** | Official `@mujoco/mujoco` WASM running the unmodified closed-chain MJCF model with `WASD` locomotion, virtual gamepad, and 48-step macro recording | [30-Second Demo →](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/quaddle-mujoco#live-demo) | [Quaddle Course](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/index.md) |

> Note: The 4 standalone CS123 PD / FK / IK and sensor extrinsic calibration micro-lab pages currently have Chinese-only UIs. All 10 embedded multilingual interactive labs (`RuaSafetyPlayground`, `ActionChunkingPlayground`, `TriRateTimelinePlayground`, `LipmBalancePlayground`, `BimanualImpedancePlayground`, `VlnTopoPlayground`, `RekepConstraintPlayground`, `SafetyEnvelopePlayground`, `SysidActuatorPlayground`, and `QuaddleSimulator`) plus the online Simulation Lab are wired into site i18n with complete EN and IT UI catalogs (the Quaddle course page prose is translated in English, while Italian still falls back to Chinese for the surrounding text).

<a id="pure-cpu-reproducible-python-sandbox-matrix"></a>

## 💻 Pure-CPU Reproducible Python Sandbox Matrix

Every sandbox runs directly on a laptop CPU. The table below **strictly distinguishes zero-dependency sandboxes (pure Python 3 stdlib—10 suites totaling 135 passing unit tests verified in this repo) from light-dependency simulation (MuJoCo + NumPy)**:

| Sandbox project | Dependency boundary | Unit tests | Core verification & one-line commands | Guide / Code |
| :--- | :--- | :---: | :--- | :--- |
| **`rua-mcp-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **25 OK** | 20 Hz pick-and-place, 10-scenario fault matrix, braking limits, `UNKNOWN_STATE` isolation, Policy Graph & `--stdio` MCP: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Code](codes/practices/robot-arm/rua-mcp-sandbox) |
| **`rekep-constraint-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **11 OK** | 2D `SE(2)` rigid attachment, damped LM multi-start & segment-midpoint anti-tunneling detour, conflict rejection, `NaN` fail-closed & hysteresis/breaker backtrack monitor (**also paired with browser playground** `RekepConstraintPlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [Playground](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) · [Code](codes/practices/robot-arm/rekep-constraint-sandbox) |
| **`safety-envelope-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **16 OK** | 100 Hz physical safety envelope (closed-form SSM inverse, two-body collision force/pressure & clamping, reflected inertia, decel fault, brake-lag drop & strict E-stop reset, **also paired with browser playground** `SafetyEnvelopePlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [Playground](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) · [Code](codes/practices/robot-arm/safety-envelope-sandbox) |
| **`cbf-safety-filter-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **12 OK** | 100 Hz 2D point-mass velocity-level CBF-QP safety filter (disks & box bounds, optional drift & actuator saturation, closed-form single-constraint projection & exact 2D active-set KKT, symmetric two-obstacle deadlock & true infeasible `fail-closed`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) · [Code](codes/practices/robot-arm/cbf-safety-filter-sandbox) |
| **`bimanual-impedance-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **11 OK** | 500 Hz 6-DoF closed-chain bimanual control, characteristic-length weighted pseudoinverse `m/mm` scale invariance, null-space internal-force clamping & unilateral friction-cone slip rescue (**also paired with browser playground** `BimanualImpedancePlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Playground](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) · [Code](codes/practices/robot-arm/bimanual-impedance-sandbox) |
| **`deformable-cloth-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **12 OK** | 3D mass-spring cloth sheet (structural/shear/bending), dual-corner folding trajectory, explicit vs. semi-implicit (symplectic) Euler stability comparison & over-stretch/energy-divergence/`NaN`/`Inf` detection: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [VLA Ch. 18](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [Code](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **`vln-topo-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **12 OK** | Incremental belief topological mapping, dynamic blockage/clearing, `heapq` Dijkstra, visit-penalized frontier scoring, `AntiLoopVerifier` cycle guard & honest halting (**also paired with browser playground** `VlnTopoPlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --scenario all --strategy all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Playground](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [Code](codes/practices/mobile-manipulation/vln-topo-sandbox) |
| **`sensor-sync-calib-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **14 OK** | Affine clock skew & MAD/Huber scheduling-spike rejection, bounded linear interpolation, `SE(3)`/REP-103 & analytical Brown-Conrady fold-back detection, `AX=XB` observability & `SO(3)` geodesic angle guard: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Code](codes/practices/mobile-manipulation/sensor-sync-calib-sandbox) |
| **`lipm-capture-point-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **12 OK** | Exact ZOH vs RK4 comparison, ankle / bounded-CMP hip / multi-step capture, FIFO latency Hopf instability boundary & static friction-cone disk criterion: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Code](codes/practices/humanoid/lipm-capture-point-sandbox) |
| **`sysid-actuator-sandbox`** | **Zero-dep** (pure Python 3 stdlib) | **10 OK** | 1-DoF QDD/DC actuator SysID (ZOH midpoint alignment, saturation masking, column-normalized ridge regression & `3×3` Jacobi condition-number diagnostics, delay sweep `[0, d_max]`, poor-excitation rejection & held-out closed-loop PD+FF check, **also paired with browser playground** `SysidActuatorPlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [Playground](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground) · [Code](codes/practices/quadruped/sysid-actuator-sandbox) |
| **`servo-gait-cmaes`** | **Light-dep** (`mujoco>=3.7` + `numpy`, etc.) | **5 cases** | 31-D Fourier CPG + pure-NumPy CMA-ES gait search, 100-trial stress test across torque-speed droop / backlash / voltage sag / RMS thermal load: `pytest -q tests/test_servo_gait.py` · `search_gait.py` / `stress_test.py` | [Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) · [Code](codes/practices/quadruped/servo-gait-cmaes) |

> [!NOTE]
> **Verification boundary:** All 10 pure-stdlib sandboxes (**135 unit tests** total) pass deterministically under `python3 -m unittest discover` (~`13.95 s` combined) to verify interface contracts, constraint optimization, simplified safety-envelope intuition, 2D CBF-QP filtering, numerical conservation, integrator stability, clock skew/extrinsic geometry, actuator SysID diagnostics, state machines, and simplified mechanics; `servo-gait-cmaes` (**5** `pytest` cases in `tests/test_servo_gait.py`) requires MuJoCo 3.x + NumPy (e.g., reusing the CS123 `.venv`). Pure-CPU sandboxes **cannot replace** dedicated PBD/XPBD/FEM soft-body engines, full multi-rigid-body contact dynamics simulation, GPU policy training, or real-hardware bench / certified safety-PLC / STO safety sign-off.

## 🗺️ Curriculum panorama

```mermaid
flowchart TB
    subgraph L0["1. Introduction and Resource Hub"]
        INTRO["Intro 1-7 · Resources (Papers / Data / OSS / Tools) · Roadmap · Debugging Playbook"]
    end

    subgraph L1["2. Sensing, Control, and Engineering Base"]
        SENS["VLM 0-6 (EN/IT) · Calibration · Visuo-Tactile and Dexterous Hands"]
        CTRL["Controllers 1-9 · PID / LQR / MPC / Impedance Control / Pinocchio·Crocoddyl·cuRobo"]
        ENG["Simulators 1-7 (incl. GPU / Newton and Benchmarks) · ROS 2 · Hardware Ecosystem and Safety 1-3 · CAN and MCU"]
    end

    subgraph L2["3. Brain, Policies, and Frontier Systems"]
        RL["RL for Robotics 1-13 · HIL-SERL / RLPD · Imitation Learning and Quick Ref"]
        VLA["VLA ch. 1-22 · RTC / Tri-Rate (10,13) · OSS (14) · Bimanual/Cross-Emb/Tactile/Cloth/Reasoning/RL Post-Training/3D & Memory/Adaptive Chunking (15-22)"]
        WM["World Models 0 & 2-7 · DreamerV3 / CarDreamer · Video/3DGS Real2Sim · Physics Eval · WAM / V-JEPA 2-AC · RL Simulators / Eval Proxies"]
        RUA["RUA ch. 0-8 · Runtime and Safety · ROS 2 MCP · Multi-Robot · Constraint Planning · Real-Time Harness/RUABench · SafeVLA/CBF"]
    end

    subgraph L3["4. Multi-Embodiment Projects, Interactive Labs, and CPU Sandboxes"]
        LEGGED["Quadrupeds / Bipeds / Humanoids · G1 · WBC Foundations and Whole-Body Teleop/HOI · MicroDuck / Flamingo / CS123 / Quaddle / SysID"]
        MOB["Mobile Manipulation · SLAM / Nav2 / VLN and Foundation Models / Topo and Calib Sandboxes / Whole-Body"]
        ARM["Arms and Data Flywheel · LeRobot / MimicGen·BEHAVIOR-1K / ACT / RECAP / SO-101 / ReKep 2D / Safety Envelope / CBF-QP / Bimanual Playground and Cloth Sandboxes"]
        LAB["9 New Playgrounds and Online Labs (10 Embedded Multilingual) · 10 Zero-Dep Sandboxes (135 Tests) · CPU Gait Search"]
    end

    L0 --> L1
    SENS --> VLA
    SENS --> WM
    SENS --> RUA
    CTRL --> RL
    CTRL --> VLA
    ENG --> WM
    ENG --> RUA
    RL --> LEGGED
    VLA --> ARM
    VLA --> MOB
    WM --> ARM
    RUA --> MOB
    RUA --> LAB
    L1 --> LEGGED
    L1 --> MOB
```

## 🚀 Flagship Pillars & Frontier Highlights

| Flagship pillar | Key highlights & verification scope | Direct links |
| :--- | :--- | :--- |
| **RUA & Agentic Robotics Stack (ch. 0–8)** | Chapters 0–8 cover the shift from VLA to RUA, runtime & safety, `Building / Evolving`, **native ROS 2 MCP bridging**, **multi-robot orchestration / shared scene graphs**, **Code as Policies / MOKA / ReKep constraint planning**, **real-time harnesses / dynamic RUABench**, and **safety alignment / jailbreak guardrails / CBF (SafeVLA / RoboGuard / OSCBF / VLSA / AlphaAdj)**; paired with a pure-stdlib arm sandbox (**25 unit tests**), **ReKep 2D constraint sandbox** (11 unit tests + `RekepConstraintPlayground` playground), **CBF-QP safety filter sandbox** (12 unit tests), Policy Graph, and live `RuaSafetyPlayground` | [Overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [Multi-Robot](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. Constraint Planning](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. Real-Time Harness & RUABench](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. Safety Alignment & CBF](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md) · [MCP Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [ReKep 2D Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [CBF-QP Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) |
| **VLA ch. 1–22 · Bimanual / Cross-Embodiment / Tactile / Deformable / Spatial Reasoning / RL Post-Training / 3D & Memory / Adaptive Chunking** | Connects RT-1/2, OpenVLA, ACT, Diffusion Policy, π₀–π₀.₇, and RTC (`ActionChunkingPlayground`), ch. 13 tri-rate edge deployment (`TriRateTimelinePlayground`), ch. 14 open-weights comparison, plus **ch. 15 bimanual & loco-manipulation**, **ch. 16 human video & cross-embodiment**, **ch. 17 visuo-tactile & force-aware VLA** (`Sparsh / ForceVLA / Tactile-VLA`), **ch. 18 deformable object manipulation** (SoftGym / GarmentLab / DexGarmentLab), **ch. 19 spatial-reasoning VLAs & next-gen open foundations** (MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6, WALL-OSS-0.5), **ch. 20 VLA RL post-training frontiers** (SimpleVLA-RL / RLinf / RLinf-VLA / GRPO), **ch. 21 3D spatial representations, cross-embodiment diffusion & long-horizon memory VLAs** (SpatialVLA, PointVLA, BridgeVLA / ++, RDT2, MemoryVLA / ++ / SimpleMemVLA), and **ch. 22 adaptive action chunking & async real-time correction VLAs** (A2C2, AAC, Knowing When to Stop, GeoAAC, CA³C, VLA-Rolling); paired with the pure-stdlib **bimanual impedance sandbox (11 unit tests, incl. `BimanualImpedancePlayground`)** and **cloth smoke sandbox (12 unit tests)** | [VLA Guide](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Ch. 13 Tri-Rate](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Ch. 14 OSS](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [Ch. 15 Bimanual](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/15.bimanual-and-loco-manipulation.md) · [Ch. 16 Cross-Emb](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [Ch. 17 Tactile](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/17.tactile-and-force-aware-vla.md) · [Ch. 18 Deformable](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [Ch. 19 Spatial Reasoning](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [Ch. 20 RL Post-Training](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/20.vla-rl-post-training.md) · [Ch. 21 3D & Memory VLAs](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [Ch. 22 Adaptive Chunking](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [Bimanual Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Cloth Sandbox](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **World Models (ch. 0 & 2–7), Physics Evaluation, WAM & RL Simulators** | Compares latent RSSM (DreamerV3 / CarDreamer), action-conditioned video diffusion, and dual-engine 3DGS Real-to-Sim alignment (ch. 1 survey & map is Chinese-only); ch. 5 dissects internet-prior self-healing hallucinations and benchmarks **RoboScape / WorldEval / dWorldEval** three-layer evaluation pipelines; ch. 6 unpacks the unified World-Action Model (WAM) paradigm with **V-JEPA 2-AC / Cosmos Policy / DreamZero**; ch. 7 dives into **DreamDojo / Ctrl-World / WoVR / GigaWorld-1 & WMBench** across continuous latent actions, pose-conditioned memory, KIR/PACE, and action-faithfulness roadmaps | [Overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Ch. 1 Survey & Map (ZH)](docs/foundations/world-model/1.survey-and-map.md) · [Ch. 4 Video & 3DGS](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [Ch. 5 Physics Eval](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/5.world-model-eval-and-physics.md) · [Ch. 6 WAM & V-JEPA 2-AC](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/6.world-action-models-and-vjepa2.md) · [Ch. 7 RL Simulators & Eval Proxies](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/7.world-models-as-rl-simulators.md) |
| **Modern GPU Simulators, Newton Benchmarks, Open-Source Hardware & Physical Safety** | Simulation ch. 6 compares MuJoCo Playground / MJWarp, Isaac Lab (PhysX / Newton), Genesis, and NVIDIA Cosmos; **ch. 7 dives into the differentiable multi-solver Newton engine (Warp + OpenUSD + Kamino, etc.), VLABench / RoboMME / RoboChallenge (Table30 / V2) benchmarks, and the Real2Sim2Real hybrid loop**; Hardware ch. 1–3 cover actuators/teleop/CAN-FD & EtherCAT budgets, ISO 10218-1/2:2025, STO/FTA fault-tree checklists, and four open-source hardware ecosystems (ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite); paired with the pure-stdlib **physical safety envelope sandbox (16 unit tests + `SafetyEnvelopePlayground` playground)** and **CBF-QP safety filter sandbox (12 unit tests)** | [GPU Simulators](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton & Next-Gen Benchmarks](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [Actuators & Buses](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [Physical Safety & FTA](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [Open-Source Hardware Ecosystem](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [Safety Envelope Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [CBF-QP Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) |
| **Optimal Control & Motion-Gen Stack (Controllers 1–9: Pinocchio / Crocoddyl / cuRobo)** | Connects PID engineering, LQR, trajectory tracking, MPC, impedance/force control, and `ros2_control` integration; **ch. 9 dissects Pinocchio (Lie-group rigid-body dynamics & first-order analytical derivatives), Crocoddyl (multi-contact DDP / FDDP / BoxFDDP MPC), and NVIDIA cuRobo (GPU-parallel FK/IK, Mesh/TSDF/ESDF collision fields & B-spline minimum-jerk collision-free trajectories)**—responsibility boundaries, selection matrix, and engineering pitfalls (conceptual API skeletons, zero fabricated benchmarks) | [Controllers Guide](i18n/en/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [9. Optimal Control & Motion-Gen Stack](i18n/en/docusaurus-plugin-content-docs/current/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [MoveIt 2 Basics (ZH)](docs/foundations/robotics-and-ros2/10.moveit2_basics.md) |
| **Humanoid WBC Foundations, Whole-Body Teleop/HOI & LIPM Push-Recovery Sandbox** | Breaks down **HOVER / ExBody2 / ASAP / GEAR-SONIC** whole-body control and dynamics alignment, plus **OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI** from MoCap studios to portable VR/MR closed-loop control and teleoperation-free monocular video HOI; paired with the pure-stdlib **LIPM + Capture Point sandbox (12 unit tests)** and live `LipmBalancePlayground` | [WBC Foundations](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [Whole-Body Teleop & HOI](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [LIPM Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Unitree G1 (ZH)](docs/practices/humanoid/unitree-g1/index.md) |
| **VLM ch. 0–6 (Full EN/IT) & Visuo-Tactile Perception** | Complete Transformer → LLM → ViT → visual alignment → multimodal fusion → VLM→VLA track (all 7 docs trilingual), connected to calibration ch. 1–4, the pure-stdlib **sensor sync & extrinsic verification sandbox (14 unit tests)**, and GelSight / DIGIT visuo-tactile dexterous manipulation | [VLM Intro](i18n/en/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [VLM→VLA](i18n/en/docusaurus-plugin-content-docs/current/foundations/vlm/6.vlm_to_vla.md) · [Visuo-Tactile](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Calibration & sim2real](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Sync & Calib Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) |
| **Debugging Playbook, Data Flywheel & Resource Hub** | **Embodied Policy Debugging & Failure Playbook** provides triage trees and minimal isolation experiments for five failure classes (oscillation, air-grasps, forgetting, Sim2Real instability, reward hacking), paired with the LeRobot data flywheel, **MimicGen / DexMimicGen procedural trajectory augmentation & BEHAVIOR-1K long-horizon household benchmark**, and refreshed resource hub | [Debugging Playbook](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md) · [Data Flywheel](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [Automated Augmentation & BEHAVIOR-1K](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [Resource Hub](i18n/en/docusaurus-plugin-content-docs/current/introduction/resources/index.md) |
| **Mobile Manipulation (SLAM / Nav2 / VLN / Foundation Models / Whole-Body)** | Four-layer architecture: SLAM Toolbox + Costmap + Nav2, open-vocabulary VLN, **VLN foundation models frontier** (NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1 DualVLN), **pure-stdlib VLN topological anti-loop sandbox (12 unit tests + `VlnTopoPlayground` playground)**, **sensor sync & calibration sandbox (14 unit tests)**, and coupled base–arm whole-body differential kinematics | [Overview](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN Foundation Models](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [VLN Topo Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Sync & Calib Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Coop Manip](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **Quadruped Sim2Sim / Sim2Real & CPU Gait Search** | Cross-engine alignment (Isaac Lab / MJX / SB3 → MuJoCo / official stack / WASM), five-stage hardware commissioning & E-stop checklist, pure-stdlib **SysID actuator sandbox (10 unit tests + `SysidActuatorPlayground` playground)**, and light-dep **31-D Fourier CPG + CMA-ES gait search (5 pytest cases)** with 100-trial actuator stress tests | [Sim2Sim Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [SysID Actuator Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [CPU Gait Search](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) |

## 🎬 Featured project demos

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Unitree G1 12-DoF humanoid walking and recovering from a 0.55 m/s lateral push in MuJoCo" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · 12-DoF Humanoid RL (ZH)</a></b><br/>LSTM gait · Sim2Sim &amp; 0.55 m/s push recovery</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="MicroDuck biped stable walking gait playback" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · Stable biped walking (ZH)</a></b><br/>mjlab + MuJoCo Warp · Parallel PPO (ROCm / CUDA)</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Flamingo wheel-legged robots running in parallel in Isaac Lab" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · Wheel-legged swarm RL (ZH)</a></b><br/>Isaac Lab · Dynamic balance &amp; PPO / CaT control</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="CS123 quadruped visual perception and closed-loop ball chasing" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">Build a quadruped from scratch (ZH)</a></b><br/>MuJoCo + RL gaits + closed-loop visual chase</sub>
    </td>
    <td align="center" width="33%">
      <a href="i18n/en/docusaurus-plugin-content-docs/current/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Quaddle four-servo robot performing end-to-end SmolVLA visual-language navigation" />
      </a>
      <br/><sub><b><a href="i18n/en/docusaurus-plugin-content-docs/current/practices/vla/quaddle/index.md">Quaddle · SmolVLA Navigation</a></b><br/>10 GB VRAM · Vision-language control &amp; CPG gait</sub>
    </td>
    <td align="center" width="33%">
      <a href="i18n/en/docusaurus-plugin-content-docs/current/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Pupper quadruped velocity-command tracking trained on AMD ROCm" />
      </a>
      <br/><sub><b><a href="i18n/en/docusaurus-plugin-content-docs/current/practices/amd/pupper-control/intro.md">AMD ROCm · Quadruped RL</a></b><br/>Native Radeon GPU · Velocity tracking benchmark</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="π0.5 + RECAP long-horizon manipulation and value curve in LIBERO" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · Long-horizon VLA (ZH)</a></b><br/>LIBERO benchmark · Value modeling &amp; RL post-training</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT transferring a block between two arms in ALOHA simulation" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · ALOHA bimanual transfer (ZH)</a></b><br/>Action-chunking imitation · MuJoCo evaluation</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="ReBot-Act robot arm using an ACT policy on real hardware" />
      <br/><sub><b>ReBot-Act · Real-robot imitation</b><br/>Physical arm · Visual block pick-and-place</sub>
    </td>
  </tr>
</table>

> Browse more quadruped, biped, arm, and AMD ROCm tutorials in **[Projects →](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices)**, or try 7 live robots—Unitree Go2, Unitree G1 / H1 / H1-2 humanoids, Pupper v3, MicroDuck, and Quaddle—across 4 arenas and 4 360° backdrops with push recovery right in your browser in **[Simulation →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation)**.

<a id="course-outline"></a>

## 🗂️ Course outline

The course is organized around four top-level website sections (use the web version for full-text search, interactive demos, and one-click Markdown copy):

| Section | When to use it | What it covers | Links |
| :--- | :--- | :--- | :--- |
| **🧭 Introduction** | Start here for the big picture | Concepts, history, skills, platforms, challenges, technology stack, career roles, roadmap, and curated resources | [Read online](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/introduction/intro) · [Repo index](i18n/en/docusaurus-plugin-content-docs/current/introduction/intro.md) |
| **📐 Foundations** | Look up principles as questions arise | Brain (RL 1–13 / VLA 1–22 / World Models 0 & 2–7 / RUA 0–8), Cerebellum (Controllers 1–9), Sensing (VLM 0–6 EN/IT / calibration / visuo-tactile), Engineering (simulation 1–7 / ROS 2 / hardware ecosystem & physical safety 1–3 / CAN &amp; MCU) | [Foundations hub](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) · [Skill tree](i18n/en/docusaurus-plugin-content-docs/current/foundations/intro.md) |
| **🛠️ Projects** | Run code and solve concrete tasks | **10 zero-dep stdlib sandboxes (135 unit tests)**, debugging playbook & data flywheel, Unitree G1 · WBC foundations & whole-body teleop/HOI, quadrupeds (CS123 / Go2 MJX / Quaddle / CPU gait search / SysID sandbox / Sim2Sim &amp; Sim2Real), bipeds &amp; wheel-legged (MicroDuck / Flamingo), **mobile manipulation (SLAM / Nav2 / VLN & foundation models / calib sandbox / coop)**, arms &amp; VLA, SO-101, and AMD ROCm | [Projects hub](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices) · [Overview](i18n/en/docusaurus-plugin-content-docs/current/practices/intro.md) |
| **🎮 Simulation** | Try robots with zero setup | Go2, G1 / H1 / H1-2 humanoids, Pupper v3 &amp; MicroDuck learned policies with push recovery, Quaddle continuous gait &amp; 46 skills, plus 9 new playgrounds / 10 embedded multilingual labs (see [model guide](simulation/README.en.md)) | [Launch in browser](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) · [Labs matrix](#zero-setup-browser-interactive-labs) |

<details open>
<summary>Quick links to key chapters &amp; all projects</summary>

- **Introduction, resources &amp; playbook**: [1. What is embodied AI](i18n/en/docusaurus-plugin-content-docs/current/introduction/1.what-is-embodied-ai.md) · [2. Brief history](i18n/en/docusaurus-plugin-content-docs/current/introduction/2.history.md) · [3. Robot skills](i18n/en/docusaurus-plugin-content-docs/current/introduction/3.tasks-and-skills.md) · [4. Platforms](i18n/en/docusaurus-plugin-content-docs/current/introduction/4.embodiments.md) · [5. Key challenges](i18n/en/docusaurus-plugin-content-docs/current/introduction/5.challenges.md) · [6. Technology stack](i18n/en/docusaurus-plugin-content-docs/current/introduction/6.tech-stack.md) · [7. Career roles](i18n/en/docusaurus-plugin-content-docs/current/introduction/7.careers.md) · [Resources](i18n/en/docusaurus-plugin-content-docs/current/introduction/resources/index.md) · [Embodied AI roadmap](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-ai-roadmap.md) · [Debugging &amp; failure playbook](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md)
- **Foundations (Brain &amp; frontier)**: [RL for robotics (ch. 1–13)](i18n/en/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/1.intro.md) · [13. HIL-SERL & RLPD real-world online RL](i18n/en/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/13.hil-serl-and-online-robot-rl.md) · [VLA models (ch. 1–22)](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [10. RTC &amp; playground](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/10.rtc_realtime_execution.md) · [13. Tri-rate &amp; playground](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [14. Open-weights VLA](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [15. Bimanual &amp; loco-manip](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/15.bimanual-and-loco-manipulation.md) · [16. Human video &amp; cross-emb](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [17. Visuo-tactile &amp; force VLA (Sparsh / ForceVLA / Tactile-VLA)](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/17.tactile-and-force-aware-vla.md) · [18. Deformable manipulation](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [19. Spatial-reasoning VLAs &amp; next-gen foundations](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [20. VLA RL post-training frontiers (SimpleVLA-RL / RLinf / GRPO)](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/20.vla-rl-post-training.md) · [21. 3D spatial, cross-embodiment diffusion &amp; memory VLAs](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [22. Adaptive action chunking &amp; async real-time correction VLAs](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [World models (ch. 0 &amp; 2–7)](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [1. Survey &amp; map (ZH)](docs/foundations/world-model/1.survey-and-map.md) · [4. Video &amp; 3DGS Real-to-Sim](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [5. Physics evaluation](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/5.world-model-eval-and-physics.md) · [6. WAM &amp; V-JEPA 2-AC](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/6.world-action-models-and-vjepa2.md) · [7. RL simulators &amp; evaluation proxies (DreamDojo / Ctrl-World / WoVR / GigaWorld-1)](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/7.world-models-as-rl-simulators.md) · [RUA &amp; Agentic Robotics (ch. 0–8)](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [4. ROS 2 native MCP bridge](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [5. Multi-robot orchestration](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. Constraint-based planning (Code as Policies / MOKA / ReKep)](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. Real-Time Harness &amp; RUABench](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. Safety Alignment &amp; CBF (SafeVLA / RoboGuard / OSCBF / VLSA)](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md)
- **Foundations (Control, sensing &amp; engineering)**: [Controllers (ch. 1–9)](i18n/en/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [9. Optimal control &amp; motion-gen stack](i18n/en/docusaurus-plugin-content-docs/current/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [VLM &amp; vision (ch. 0–6 EN/IT)](i18n/en/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [6. VLM→VLA](i18n/en/docusaurus-plugin-content-docs/current/foundations/vlm/6.vlm_to_vla.md) · [Perception &amp; tactile overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/placeholder.md) · [Calibration &amp; sim2real (ch. 1–4)](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Visuo-tactile &amp; dexterous hands](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Simulation (ch. 1–7)](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/1.intro.md) · [6. GPU simulators &amp; world models](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [7. Newton differentiable physics &amp; next-gen benchmarks](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [ROS 2 overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/robotics-and-ros2/0.intro.md) ([code](codes/foundations/robotics-and-ros2/README.en.md)) · [Mechanical design](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/placeholder.md) · [1. Actuators, teleop &amp; buses](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [2. Physical safety &amp; FTA](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [3. Open-source hardware ecosystem](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [CAN &amp; MCU (ZH)](docs/foundations/communication/can-mcu.md)
- **Humanoids &amp; bipeds**: [Unitree G1 humanoid RL (ZH)](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL &amp; wall-jump (ZH)](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo wheel-legged (ZH)](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Dynamic balance](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/placeholder.md) · [LIPM push-recovery sandbox (12 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Motion tracking](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/placeholder.md) · [WBC foundation models](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [Whole-body teleop &amp; HOI (OmniH2O / TWIST2 / AMO / CLONE / HDMI)](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [Task planning](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupeds &amp; mobile manipulation**: [CS123 quadruped (ZH)](docs/practices/quadruped/cs123/0.intro.md) · [CPU gait search &amp; stress test (5 cases)](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 RL MJX](i18n/en/docusaurus-plugin-content-docs/current/practices/amd/unitree-rl-mjx/index.md) · [Quaddle full-stack course](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/index.md) · [petoi at family](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [SysID actuator sandbox (10 tests + playground)](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.mdx) · [Mobile manipulation](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) ([SLAM / Nav2](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN foundation models](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [VLN topo sandbox (12 tests + playground)](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Sensor sync &amp; calib sandbox (14 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Coop manip](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md))
- **Arms, VLA &amp; AMD zone**: [RUA arm MCP sandbox (25 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [ReKep 2D constraint sandbox (11 tests + playground)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [Physical safety envelope sandbox (16 tests + playground)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [CBF-QP safety filter sandbox (12 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) · [Bimanual impedance sandbox (11 tests + playground)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Pure-CPU cloth smoke sandbox (12 tests)](codes/practices/robot-arm/deformable-cloth-sandbox) · [MuJoCo arm pick-and-place](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/mujoco-arm-pick-place/index.md) · [Embodied data flywheel &amp; benchmarks](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [Automated trajectory generation &amp; BEHAVIOR-1K](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [ACT bimanual (ZH)](docs/practices/vla/act/index.md) · [ROS 2 arm control](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/ros2-arm-control/placeholder.md) · [SO-101 + LeRobot](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [AMD ROCm zone](i18n/en/docusaurus-plugin-content-docs/current/practices/amd/intro.md)

</details>

## 👥 Study groups

Datawhale organizes periodic open study groups and cohort check-ins around this tutorial, with cohort paths, reading guides, and materials published in this repository as they launch.

- **Stay notified**: **Star / Watch** this repository or follow **Datawhale on WeChat** below for upcoming cohort announcements.
- **Start self-paced now**: follow the three-step path or hardware tier table above and open a [GitHub Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) if you have questions or topic requests.

## 💻 Local preview

```bash
sh local-build.sh
```

Open the URL printed in the terminal to preview the site; press `Ctrl+C` to stop. See the [contributing guide](CONTRIBUTING.md#本地预览) (in Chinese) for details.

## ⭐ Star history

<p align="center">
  <a href="assets/star-history.svg">
    <img src="assets/star-history.svg" width="900" alt="Dive into Embodied AI star history chart" />
  </a>
</p>

## 🙌 How to contribute

Contributions of all kinds are welcome—whether you are learning embodied AI for the first time or building simulation, algorithm, and hardware systems:

- **Fixes &amp; feedback**: spot an error in equations, code, links, or wording? Open an [Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) or submit a PR.
- **Tutorials &amp; projects**: help expand open topics or contribute new simulation experiments, paper reproductions, real-robot guides, or browser simulation models.
- **Translations**: help keep the English (`i18n/en/`) and Italian (`i18n/it/`) docs synchronized.

### Contribution workflow

1. Fork and clone the repository, then install Git LFS and pull binary assets (`git lfs install && git lfs pull`).
2. Switch to the Node.js version in `.nvmrc` and preview locally with `sh local-build.sh` or `npm run dev`.
3. Use WebP for new raster images (`npm run assets:webp`), and run `npm run assets:webp:check` and `npm run build` before committing.
4. Open a Pull Request against `master` summarizing your changes and checks. See [CONTRIBUTING.md](CONTRIBUTING.md) (in Chinese) for full guidelines.

## 🤝 Contributors

### Core contributors

* Jiang Ji (江季) [@johnjim0816](https://github.com/johnjim0816), author of [Easy RL](https://github.com/datawhalechina/easy-rl), reinforcement learning researcher.
* Huang Xiao (黄潇) [@huang-xiao-01](https://github.com/huang-xiao-01), Tongji University graduate, intelligent-driving algorithm engineer.
* Sun Chengchao (孙成超) [@scchy](https://github.com/scchy), contributor to Quaddle VLA navigation training and simulation tutorials.

### Other contributors

* Kang Bo (康博) [@bokang-ugent](https://github.com/bokang-ugent), co-founder of nobl.ai and visiting professor at Ghent University, Belgium.
* Luo Ruyi (罗如意) [@ruyiluo](https://github.com/ruyiluo), national award winner in the smart car competition and lead of the FunRec open source project.
* YirongZheng [@Yirzzzz](https://github.com/Yirzzzz), contributor to RECAP reproduction on LIBERO long-horizon tasks and reward-function visualization.
* Ariestar [@Ariestar](https://github.com/Ariestar), contributor to MDP formula formatting and Docusaurus admonition fixes.

<a id="follow-us"></a>

## 🤝 Collaboration & Contact

**WeChat ID for collaboration**: `HeZiJun0816`

<table align="center">
  <tr>
    <th align="center" scope="col" width="50%">WeChat discussion group</th>
    <th align="center" scope="col" width="50%">Datawhale on WeChat</th>
  </tr>
  <tr>
    <td align="center" valign="middle">
      <a href="assets/wechat-group.webp">
        <img src="assets/wechat-group.webp" width="280" alt="QR code for the Embodied AI WeChat group; click to view the full-size image" />
      </a>
    </td>
    <td align="center" valign="middle">
      <img src="https://raw.githubusercontent.com/datawhalechina/pumpkin-book/master/res/qrcode.jpeg" width="180" height="180" alt="Datawhale WeChat QR code" />
    </td>
  </tr>
  <tr>
    <td align="center"><p align="center">Scan to discuss embodied AI learning and practice</p></td>
    <td align="center"><p align="center">Scan to follow Datawhale on WeChat.</p></td>
  </tr>
</table>

If the group QR code has expired, add the WeChat ID above to ask about joining.

## 📄 License

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Creative Commons license" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>

This work is licensed under the [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License](http://creativecommons.org/licenses/by-nc-sa/4.0/).
