<div align="center">
    <img src="static/img/embodied-ai-learning.webp" width="100%" alt="Embodied AI workbench with a simulation, robot arm, quadruped, and humanoid" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>An open course for learning embodied AI through hands-on projects</b></p>

<p align="center"><a href="README.md" lang="zh-Hans">中文</a> · <b>English</b> · <a href="README.it.md" lang="it">Italiano</a></p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/en/"><img alt="Live Site" src="https://img.shields.io/badge/Live%20Site-Open%20Course-0066cc" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/en/labs"><img alt="Interactive Labs" src="https://img.shields.io/badge/Interactive%20Labs-20%20Labs-7c3aed" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation"><img alt="3D Simulation" src="https://img.shields.io/badge/3D%20Simulation-7%20Robots-059669" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="License" src="https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey" /></a>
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
> **📖 Read online: [Open the interactive site →](https://datawhalechina.github.io/dive-into-embodied-ai/en/)** · **[20 Browser Labs →](https://datawhalechina.github.io/dive-into-embodied-ai/en/labs)** · **[3D Simulation →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation)**
>
> Most flagship foundations (RL, VLA, World Models, RUA &amp; Agentic Robotics, Controllers, Perception, Hardware) and core practice guides are available in 中文, English, and Italiano; untranslated pages automatically display a clear language notice.

## 🎯 About this project

An open-source course taking you from beginner concepts to real engineering in embodied AI. Centered on the real-world **perception–decision–control** closed loop, it connects perception and visuotactile sensing, RL / VLA / world models / RUA (Robot-Use Agents), planning and motion control, and simulation and deployment—bringing theory into runnable browser labs, pure-CPU sandboxes, GPU simulation, and real robots.

## 🧭 Getting started

Embodied AI spans many disciplines—**you do not need to finish all the theory before building**. Follow three practical steps:

1. **Build a learning map first**: skim the [Introduction](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/introduction/intro) for the big picture, or jump straight into the [Interactive Labs](https://datawhalechina.github.io/dive-into-embodied-ai/en/labs) and [3D Simulation](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) with zero setup.
2. **Learn theory on demand**: pick the topic that excites you most and use the [Foundations Skill Tree](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) as you go.
3. **Solve real problems through projects**: choose a [Hands-on Project](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices) to close the loop across pure-CPU sandboxes, simulation, or physical hardware.

## 🎬 Featured demos

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Unitree G1 12-DoF humanoid walking in MuJoCo and recovering from a 0.55 m/s lateral push" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · 12-DoF Humanoid Control</a></b><br/>LSTM locomotion · Sim2Sim &amp; 0.55 m/s push recovery</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="MicroDuck bipedal robot walking playback" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · Bipedal Walking</a></b><br/>mjlab + MuJoCo Warp · GPU PPO (ROCm / CUDA)</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Flamingo wheel-legged robot in parallel Isaac Lab simulation" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · Parallel Wheel-Legged RL</a></b><br/>Isaac Lab · dynamic balance &amp; PPO / CaT control</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="CS123 quadruped visual perception and closed-loop ball chasing" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">Build a Quadruped from Scratch</a></b><br/>MuJoCo + RL gaits + visual ball chasing</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Quaddle four-servo robot performing vision-language navigation with SmolVLA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/quaddle/index.md">Quaddle · SmolVLA Navigation</a></b><br/>10 GB VRAM · vision-language control &amp; CPG gaits</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Pupper quadruped velocity command tracking on AMD ROCm" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/pupper-control/intro.md">AMD ROCm · Quadruped Control</a></b><br/>Native Radeon GPU acceleration · command tracking</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="pi0.5 + RECAP executing long-horizon manipulation in LIBERO with value curves" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · Long-Horizon VLA</a></b><br/>LIBERO evaluation · value model &amp; RL post-training</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT completing bimanual cube transfer in ALOHA simulation" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · ALOHA Bimanual Transfer</a></b><br/>Action chunking imitation · MuJoCo closed-loop eval</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="ReBot-Act physical robot arm pick-and-place with ACT policy" />
      <br/><sub><b>ReBot-Act · Real-Robot Imitation</b><br/>Physical robot arm · visual pick-and-place</sub>
    </td>
  </tr>
</table>

> Browse all quadruped, humanoid, robot-arm, and pure-CPU sandbox guides in the **[Projects Directory →](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices)**, or test Unitree Go2 / G1 / H1 / H1-2, Pupper v3, MicroDuck, and Quaddle directly in the browser via **[3D Simulation →](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation)**.

## 🗂️ Curriculum outline

The course is organized around five main sections on the website, with full-text search, interactive playgrounds, and one-click Markdown copy:

| Section | When to read | Highlights | Links |
| :--- | :--- | :--- | :--- |
| **🧭 Introduction** | Start here for the big picture | What embodied AI is, history, skills &amp; embodiments, challenges, tech stack, careers, and resources | [Start reading](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/introduction/intro) · [Local docs](docs/introduction/intro.md) |
| **📐 Foundations** | Look up theory as you build | Brain (RL / VLA / World Models / **RUA &amp; Agentic**), Cerebellum (Control / Planning), Senses (VLM / Calibration / Tactile), Engineering (Simulation / ROS 2 / Hardware &amp; Safety / CAN) | [Skill Tree](https://datawhalechina.github.io/dive-into-embodied-ai/en/foundations) · [Local docs](docs/foundations/intro.md) |
| **🛠️ Projects** | Build runnable end-to-end systems | **Unitree G1 Humanoid**, Quadrupeds (CS123 / Go2 MJX / Quaddle), Bipeds (MicroDuck / Flamingo), **Mobile Manipulation (Nav2 / VLN)**, Robot Arms &amp; VLA, **Pure-CPU Sandboxes**, AMD ROCm | [Projects](https://datawhalechina.github.io/dive-into-embodied-ai/en/practices) · [Local docs](docs/practices/intro.md) |
| **🧪 Interactive Labs** | Learn by dragging and tweaking | 20 zero-setup browser labs: RUA safety guardrails, async RUA latency, CBF-QP filter, tri-rate jitter, LIPM balance, ReKep, Action Chunking vs RTC, MPC / MPPI avoidance, bimanual impedance, VLN topo, PD/FK/IK | [Open Arcade](https://datawhalechina.github.io/dive-into-embodied-ai/en/labs) |
| **🎮 3D Simulation** | Play with 3D robots in browser | 7 interactive MuJoCo robots with RL walking, gait comparison, and live push-recovery tests (see [model library](simulation/README.md)) | [Launch Sim](https://datawhalechina.github.io/dive-into-embodied-ai/en/simulation) |

<details>
<summary>Quick links to key chapters &amp; hands-on projects</summary>

- **Introduction**: [What is Embodied AI](docs/introduction/1.what-is-embodied-ai.md) · [History](docs/introduction/2.history.md) · [Tasks &amp; Skills](docs/introduction/3.tasks-and-skills.md) · [Embodiments](docs/introduction/4.embodiments.md) · [Challenges](docs/introduction/5.challenges.md) · [Tech Stack](docs/introduction/6.tech-stack.md) · [Careers](docs/introduction/7.careers.md) · [Resources](docs/introduction/resources/index.md) · [Technical Roadmap](docs/overview/embodied-ai-roadmap.md)
- **Foundations**: [RL for Robotics](docs/foundations/rl-for-robotics/1.intro.md) · [VLA Models](docs/foundations/vla/vla-intro.md) · [World Models](docs/foundations/world-model/0.intro.md) · [RUA &amp; Agentic Robotics](docs/foundations/agentic-robotics/0.intro.md) · [Controllers](docs/foundations/controllers/intro.md) · [VLM](docs/foundations/vlm/0.intro.md) · [Perception &amp; Tactile](docs/foundations/perception/placeholder.md) · [Sensor Calibration](docs/foundations/perception/1.sensor-calibration-sim2real.md) · [Visuo-Tactile Simulation &amp; Skins](docs/foundations/perception/tactile-simulation-and-skins.md) · [Simulation](docs/foundations/simulation/1.intro.md) · [ROS 2](docs/foundations/robotics-and-ros2/0.intro.md) · [Hardware &amp; Safety](docs/foundations/hardware/placeholder.md) · [CAN &amp; MCU](docs/foundations/communication/can-mcu.md)
- **Humanoids &amp; Bipeds**: [Unitree G1](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo Isaac Lab](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Balance Control &amp; LIPM](docs/practices/humanoid/balance-control/placeholder.md) · [Motion Tracking](docs/practices/humanoid/motion-tracking/placeholder.md) · [Perceptive Parkour &amp; Compliance](docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance.md) · [Task Planning](docs/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupeds &amp; Mobile Manipulation**: [CS123 Quadruped](docs/practices/quadruped/cs123/0.intro.md) · [CPU Gait Search](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 MJX](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle VLA Nav](docs/practices/quadruped/quaddle-mujoco/index.md) · [Petoi AT](docs/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real](docs/practices/quadruped/sim2real-guide/placeholder.md) · [Mobile Manipulation](docs/practices/mobile-manipulation/placeholder.md) · [MPC / MPPI Sandbox](docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox.mdx)
- **Robot Arms, RUA Sandboxes &amp; AMD**: [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [ACT Bimanual](docs/practices/vla/act/index.md) · [RUA MCP Sandbox](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [Async RUA Latency Sandbox](docs/practices/robot-arm/async-rua-latency-sandbox/index.mdx) · [CBF-QP Sandbox](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) · [Bimanual Impedance Sandbox](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [ROS 2 Arm Control](docs/practices/robot-arm/ros2-arm-control/placeholder.md) · [Data Flywheel &amp; Benchmarks](docs/practices/robot-arm/imitation-learning/placeholder.md) · [SO-101 + LeRobot](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [AMD ROCm Section](docs/practices/amd/intro.md)

</details>

## 👥 Study groups

Datawhale regularly runs open study cohorts around this course, adding cohort guides and reading notes to the repository over time.

- **Get cohort updates**: **Star / Watch** this repository or follow **Datawhale on WeChat** at the bottom of the page.
- **Start self-paced now**: follow the three-step path above and open a [GitHub Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) if you have questions or topic requests.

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
- **Tutorials &amp; projects**: fill in placeholder chapters or contribute new simulation experiments, paper reproductions, real-robot guides, or browser simulation models.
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

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Creative Commons license" src="https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey" /></a>

This work is licensed under the [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License](http://creativecommons.org/licenses/by-nc-sa/4.0/).
