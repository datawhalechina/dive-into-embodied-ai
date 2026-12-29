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
  <a href="i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md"><img alt="Pure-CPU RUA MCP Sandbox: 25 Tests" src="https://img.shields.io/badge/CPU%20Sandbox-RUA%20MCP%20%C2%B7%2025%20Tests-334155?style=flat-square" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="License: CC BY-NC-SA 4.0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>
</p>

<h3 align="center">🤝 Supported by</h3>

<p align="center">
  <a href="docs/practices/amd/intro.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo_amd_wht.svg" />
      <source media="(prefers-color-scheme: light)" srcset="assets/logo/logo_amd.svg" />
      <img src="assets/logo/logo_amd.svg" width="220" alt="AMD University Program" />
    </picture>
  </a>
</p>

> [!TIP]
> **📖 Read online: [Open the course →](https://datawhalechina.github.io/dive-into-embodied-ai/en/)** ｜ **🎮 Zero setup: [Launch 7 robots in browser simulation →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation)**

> [!NOTE]
> **Translation scope (`en` vs `it`):**
> - **Translated in English (this edition):** README, site UI/navigation, simulation model guide (`simulation/README.en.md`), complete Introduction (`introduction/` & `resources/`) and `overview/embodied-ai-roadmap.md`, Foundations skill tree, **RUA & Agentic Robotics ch. 0–4** (incl. ROS 2 native MCP bridge), **VLA** (intro + ch. 1–14, incl. tri-rate edge deployment & open-weights comparison), **Controllers** (intro + ch. 1–8), **Perception & Visuo-Tactile** (overview, calibration/sim2real ch. 1–4, tactile & dexterous manipulation), **Hardware** (overview, actuators/teleop/bus selection, physical safety & fault-tree analysis), **World Models** (intro, DreamerV3, CarDreamer, video world models & 3DGS Real-to-Sim), **VLM** (intro + ch. 1–6), overviews for **ROS 2 / Simulation**, **RL for Robotics** (ch. 1–7, 10 PPO, 11 SAC & quick reference), Projects overview, **RUA Arm MCP Sandbox**, **Bimanual Impedance & Internal-Force Sandbox**, **Embodied Data Flywheel & Benchmarks**, **ROS 2 arm control** & arm overview, **Mobile Manipulation (all 5 pages: overview, SLAM/Nav2, VLN, VLN topological planning sandbox, cooperative manipulation)**, **Humanoid overview / balance / motion tracking / task planning (4 pages)**, **Quadruped overview, Sim2Sim & Sim2Real guides, petoi at family (2 pages)**, **`servo-gait-cmaes`**, the full **Quaddle MuJoCo course** (overview, 12 chapters & 3 appendices), and **Quaddle VLA notes** (`practices/vla/quaddle/`).
> - **EN vs IT differences:** English additionally covers the full Quaddle MuJoCo course, Quaddle VLA notes, `servo-gait-cmaes`, `practices/quadruped/placeholder.md`, and RL ch. 2 (`mdp`), 5 (`temporal-difference`), and 6 (`dqn`). Italian currently translates `optimization.md` and `controller-skills.md` inside `quaddle-mujoco/` and RL ch. 1, 3, 4, 7, 10, 11 plus the quick reference.
> - **Still in Chinese (both EN & IT):** `world-model/1.survey-and-map.md`, `foundations/communication/can-mcu.md`, detailed sub-chapters of `robotics-and-ros2` / `simulation`, 3 remaining `overview/` guides, RL ch. 8 / 9 / 12, `cs123`, `unitree-g1`, `microduck-rl`, `flamingo-isaaclab`, `vla/act`, `vla/recap`, `so101-lerobot-real` & `lerobot-course`, `ddpg-mujoco`, `mujoco-arm-pick-place`, and the `practices/amd/` ROCm zone. Untranslated pages display an honest Chinese-content notice on the website, and the language menu switches between 中文, English, and Italiano on the same page.

## 🎯 About this project

An open-source course taking you from beginner concepts to full-stack engineering in embodied AI. Centered on the real-world **perception–decision–control** closed loop, it connects sensor calibration and visuo-tactile perception, classical control and RL, VLA models with tri-rate edge deployment, world models and 3DGS Real-to-Sim, and RUA (Robot-Use Agent) / ROS 2 MCP safety harnesses—turning principles into runnable, verifiable code across browser simulations, pure-CPU sandboxes, GPU training, and real-robot checklists.

## 🧭 Getting started

Embodied AI spans many disciplines—**you do not need to finish all the theory before building**. Follow three practical steps:

1. **Build a learning map first**: skim the [Introduction](i18n/en/docusaurus-plugin-content-docs/current/introduction/intro.md) to grasp core concepts, robot skills, platforms, and how the stack fits together (or jump straight into [Simulation](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) in your browser).
2. **Study foundations with concrete questions**: pick an area that interests you and explore the matching chapters in [Foundations](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) on demand.
3. **Solve real problems through projects**: run a full loop in [Projects](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices)—reproducing, tuning, and debugging in sandboxes, simulation, or real hardware.

### Quick entry by hardware tier

| Hardware tier | Recommended path | Key entry points |
| :--- | :--- | :--- |
| **Browser zero-setup** (no local install) | Drive 7 RL robots across 4 physical arenas with live push-recovery tests | [Simulation Lab](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) · [Quaddle Interactive Course](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/quaddle-mujoco) |
| **Pure CPU** (zero / light deps) | Run MCP safety-harness tests, bimanual impedance & internal-force allocation, VLN semantic topological anti-loop planning, CMA-ES gait search, fault injection, and theory | [RUA MCP Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Bimanual Impedance Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [VLN Topo Planning Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [CPU Gait Search](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) · [Quaddle Track A](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/robot-harness.md) |
| **Single GPU** (CUDA / AMD ROCm) | Fine-tune edge VLAs, bimanual imitation learning, and parallel legged RL | [Quaddle SmolVLA](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT Bimanual (ZH)](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [AMD ROCm Zone (ZH)](docs/practices/amd/intro.md) |
| **Real hardware & integration** | Align joint zeros and latency budgets across hardware buses, ROS 2, and e-stop gates | [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [OpenCat Serial Bridge](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Sim2Real Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

## 🗺️ Curriculum panorama

```mermaid
flowchart TB
    subgraph L0["1. Introduction and Learning Map"]
        INTRO["Intro 1-7 · Skills and Platforms · Tech Stack · Resources · Roadmap"]
    end

    subgraph L1["2. Sensing, Control, and Engineering Base"]
        SENS["VLM and Vision · Calibration · Visuo-Tactile and Dexterous Hands"]
        CTRL["Controllers 1-8 · PID / LQR / MPC / Impedance Control"]
        ENG["MuJoCo / Isaac Sim · ROS 2 · Mechanics · CAN and MCU"]
    end

    subgraph L2["3. Brain, Policies, and Frontier Systems"]
        RL["RL for Robotics 1-12 · Imitation Learning and Quick Ref"]
        VLA["VLA ch. 1-14 · Tri-Rate Edge Deployment · Open-Weights Comparison"]
        WM["World Models · DreamerV3 / CarDreamer · Video and 3DGS Real-to-Sim"]
        RUA["RUA and Agentic Robotics 0-4 · Harness · ROS 2 MCP Bridge"]
    end

    subgraph L3["4. Embodied Projects, Data Flywheel, and Zero-Setup Labs"]
        LEGGED["Quadrupeds / Bipeds / Humanoids · G1 / MicroDuck / Flamingo / CS123 / Quaddle"]
        MOB["Mobile Manipulation · SLAM / Nav2 / VLN / Whole-Body Coupling"]
        ARM["Arms and Data Flywheel · LeRobot / ACT / RECAP / SO-101 / Benchmarks"]
        LAB["Pure-CPU Sandbox and Browser Sim · RUA MCP 25 Tests · 7 Live Robots"]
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
| **RUA & Agentic Robotics Stack** | Chapters 0–4 cover the shift from VLA to RUA, low-latency runtimes, `Building / Evolving`, and **ROS 2 native MCP bridging**; paired with a zero-dependency Python 3 arm sandbox (**25 deterministic unit tests** verified in the repo), 10-scenario fault matrix, braking-distance limits, `UNKNOWN_STATE` isolation, and a declarative Policy Graph | [Overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [CPU Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) |
| **VLA (14 Chapters) & Tri-Rate Edge Deployment** | Covers RT-1/2, OpenVLA, ACT, Diffusion Policy, π₀–π₀.₇, and RTC, extended with ch. 13 **Agent 1 Hz / VLA 50 Hz / PD 500 Hz** (+ 10–20 kHz MCU) lock-free triple-buffer SPSC decoupling and 4-level fallback, plus ch. 14 **SmolVLA / OpenVLA-OFT / GR00T N1** open-weights comparison | [VLA Guide](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Ch. 13 Tri-Rate](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Ch. 14 Open Weights](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) |
| **Generative Video World Models & 3DGS Real-to-Sim** | Compares latent RSSM (DreamerV3 / CarDreamer), action-conditioned video diffusion, and JEPA; dissects five non-smooth contact hallucinations where pixel metrics fail, and lays out dual-engine 3DGS visual + rigid-body physics alignment | [World Models](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Video & 3DGS](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) |
| **Visuo-Tactile Perception & Dexterous Manipulation** | Breaks down GelSight / DIGIT optical imaging, photometric stereo and Poisson height reconstruction, slip detection, hybrid force/impedance switching, and multi-finger IK retargeting alongside sensor calibration ch. 1–4 | [Visuo-Tactile](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Calibration & sim2real](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) |
| **Embodied Data Flywheel & Open Benchmarks** | Upgraded from imitation learning: `LeRobotDataset` `Parquet + MP4` three-layer layout, `delta_timestamps` windows, UMI vs leader-follower teleop, multi-source mixing recipes, open benchmark comparison, and anti-overfitting checklist | [Data Flywheel](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) |
| **Mobile Manipulation (SLAM / Nav2 / VLN / Whole-Body)** | Four-layer architecture covering SLAM Toolbox + Costmap + Nav2, open-vocabulary VLN, **pure-CPU semantic topological planning & anti-loop sandbox (12 unit tests)**, inverse reachability map (IRM) docking, and coupled base–arm whole-body differential kinematics | [Overview](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN Topo Sandbox](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Coop Manip](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **Quadruped Sim2Sim / Sim2Real & CPU Gait Search** | Cross-engine contract alignment (Isaac Lab / MJX / SB3 → MuJoCo / official stack / WASM), five-stage hardware commissioning & e-stop checklist, and pure-CPU 31-D Fourier CPG + CMA-ES gait search with actuator stress tests | [Sim2Sim Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real Guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [CPU Gait Search](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) |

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
      <a href="docs/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Pupper quadruped velocity-command tracking trained on AMD ROCm" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/pupper-control/intro.md">AMD ROCm · Quadruped RL (ZH)</a></b><br/>Native Radeon GPU · Velocity tracking benchmark</sub>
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
| **📐 Foundations** | Look up principles as questions arise | Brain (RL / VLA 14 ch. / World Models / RUA ch. 0–4), Cerebellum (Controllers 1–8), Sensing (VLM / calibration / visuo-tactile), Engineering (simulation / ROS 2 / hardware / CAN &amp; MCU) | [Foundations hub](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) · [Skill tree](i18n/en/docusaurus-plugin-content-docs/current/foundations/intro.md) |
| **🛠️ Projects** | Run code and solve concrete tasks | **RUA MCP pure-CPU sandbox**, **Embodied Data Flywheel**, Unitree G1 humanoid, quadrupeds (CS123 / Go2 MJX / Quaddle / CPU gait search / Sim2Sim &amp; Sim2Real), bipeds &amp; wheel-legged (MicroDuck / Flamingo), **mobile manipulation (SLAM / Nav2 / VLN / coop)**, arms &amp; VLA, SO-101, and AMD ROCm | [Projects hub](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices) · [Overview](i18n/en/docusaurus-plugin-content-docs/current/practices/intro.md) |
| **🎮 Simulation** | Try robots with zero setup | Go2, G1 / H1 / H1-2 humanoids, Pupper v3 &amp; MicroDuck learned policies with push recovery, plus Quaddle continuous gait &amp; 46 skills (see [model guide](simulation/README.en.md)) | [Launch in browser](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) |

<details open>
<summary>Quick links to key chapters &amp; all projects</summary>

- **Introduction &amp; roadmap**: [1. What is embodied AI](i18n/en/docusaurus-plugin-content-docs/current/introduction/1.what-is-embodied-ai.md) · [2. Brief history](i18n/en/docusaurus-plugin-content-docs/current/introduction/2.history.md) · [3. Robot skills](i18n/en/docusaurus-plugin-content-docs/current/introduction/3.tasks-and-skills.md) · [4. Platforms](i18n/en/docusaurus-plugin-content-docs/current/introduction/4.embodiments.md) · [5. Key challenges](i18n/en/docusaurus-plugin-content-docs/current/introduction/5.challenges.md) · [6. Technology stack](i18n/en/docusaurus-plugin-content-docs/current/introduction/6.tech-stack.md) · [7. Career roles](i18n/en/docusaurus-plugin-content-docs/current/introduction/7.careers.md) · [Resources](i18n/en/docusaurus-plugin-content-docs/current/introduction/resources/index.md) · [Embodied AI roadmap](i18n/en/docusaurus-plugin-content-docs/current/overview/embodied-ai-roadmap.md)
- **Foundations (Brain &amp; frontier)**: [RL for robotics](i18n/en/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/1.intro.md) · [VLA models (ch. 1–14)](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Tri-rate edge deployment](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Open-weights VLA comparison](i18n/en/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [World models](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Video models &amp; 3DGS Real-to-Sim](i18n/en/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [RUA &amp; Agentic Robotics (ch. 0–4)](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [ROS 2 native MCP bridge](i18n/en/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md)
- **Foundations (Control, sensing &amp; engineering)**: [Controllers (ch. 1–8)](i18n/en/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [Visual perception &amp; VLMs](i18n/en/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [Perception &amp; tactile overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/placeholder.md) · [Calibration &amp; sim2real (ch. 1–4)](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Visuo-tactile &amp; dexterous hands](i18n/en/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Simulation tools](i18n/en/docusaurus-plugin-content-docs/current/foundations/simulation/1.intro.md) · [ROS 2 overview](i18n/en/docusaurus-plugin-content-docs/current/foundations/robotics-and-ros2/0.intro.md) ([code](codes/foundations/robotics-and-ros2/README.en.md)) · [Mechanical design](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/placeholder.md) · [Physical safety &amp; fault-tree analysis](i18n/en/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [CAN &amp; MCU (ZH)](docs/foundations/communication/can-mcu.md)
- **Humanoids &amp; bipeds**: [Unitree G1 humanoid RL (ZH)](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL &amp; wall-jump (ZH)](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo wheel-legged (ZH)](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Dynamic balance](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/placeholder.md) · [Motion tracking](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/placeholder.md) · [Task planning](i18n/en/docusaurus-plugin-content-docs/current/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupeds &amp; mobile manipulation**: [CS123 quadruped (ZH)](docs/practices/quadruped/cs123/0.intro.md) · [CPU gait search &amp; actuator stress test](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 RL MJX (ZH)](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle full-stack course](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/index.md) · [petoi at family](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real guide](i18n/en/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [Mobile manipulation](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) ([SLAM / Nav2](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [VLN topo planning sandbox (12 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Coop manip](i18n/en/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md))
- **Arms, VLA &amp; AMD zone**: [RUA arm MCP sandbox (25 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Bimanual impedance &amp; internal-force sandbox (11 tests)](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Embodied data flywheel &amp; benchmarks](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [ACT bimanual (ZH)](docs/practices/vla/act/index.md) · [ROS 2 arm control](i18n/en/docusaurus-plugin-content-docs/current/practices/robot-arm/ros2-arm-control/placeholder.md) · [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [AMD ROCm zone (ZH)](docs/practices/amd/intro.md)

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
