<div align="center">
  <img src="static/img/embodied-ai-learning.webp" width="100%" alt="Banco di lavoro di IA incarnata con simulazione, braccio, quadrupede e umanoide" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>Un corso aperto per imparare l'IA incarnata dalle basi all'ingegneria full-stack</b></p>

<p align="center">
  <a href="README.md" lang="zh-Hans">中文</a> · <a href="README.en.md" lang="en">English</a> · <b>Italiano</b>
</p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/"><img alt="Tutorial online" src="https://img.shields.io/badge/Docs-Tutorial%20online-2563eb?style=flat-square" /></a>
  <a href="#course-outline"><img alt="Lingue: cinese, inglese, italiano" src="https://img.shields.io/badge/i18n-%E4%B8%AD%E6%96%87%20%7C%20EN%20%7C%20IT-0f766e?style=flat-square" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation"><img alt="Simulazione nel browser: 7 robot" src="https://img.shields.io/badge/Browser%20Sim-7%20Robots-4f46e5?style=flat-square" /></a>
  <a href="i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md"><img alt="Sandbox RUA MCP solo CPU: 25 test" src="https://img.shields.io/badge/CPU%20Sandbox-RUA%20MCP%20%C2%B7%2025%20Tests-334155?style=flat-square" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza CC BY-NC-SA 4.0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>
</p>

<h3 align="center">🤝 Con il supporto di</h3>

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
> **📖 [Apri il corso in italiano →](https://datawhalechina.github.io/dive-into-embodied-ai/it/)** ｜ **🎮 Zero configurazione: [Prova 7 robot nel browser →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)**

> [!NOTE]
> **Ambito delle traduzioni (`it` vs `en`):**
> - **Disponibile in italiano (questa edizione):** README, interfaccia/navigazione, guida modelli di simulazione (`simulation/README.it.md`), Introduzione completa (`introduction/` e `resources/`) e `overview/embodied-ai-roadmap.md`, albero dei Fondamenti, **RUA e Agentic Robotics cap. 0–4** (incl. bridge MCP nativo per ROS 2), **VLA** (introduzione + cap. 1–14, incl. architettura tri-frequenza e confronto modelli open-weights), **Controllori** (introduzione + cap. 1–8), **Percezione e visuo-tattile** (panoramica, calibrazione/sim2real cap. 1–4, tatto e manipolazione destrezza), **Meccanica e hardware** (panoramica, attuatori/teleoperazione/bus, sicurezza fisica e albero dei guasti), **Modelli del mondo** (introduzione, DreamerV3, CarDreamer, modelli video e 3DGS Real-to-Sim), **VLM** (introduzione + cap. 1–6), panoramiche **ROS 2 / Simulazione**, **RL per la robotica** (cap. 1, 3, 4, 7, 10 PPO, 11 SAC e guida rapida), panoramica Progetti, **sandbox RUA MCP per braccio**, **sandbox impedenza e forze bimanuali**, **Data Flywheel e benchmark**, **controllo braccio ROS 2** e panoramica bracci, **Manipolazione mobile (5 pagine: panoramica, SLAM/Nav2, VLN, sandbox di pianificazione topologica VLN, manipolazione cooperativa)**, **umanoidi (4 pagine: panoramica, equilibrio, motion tracking, pianificazione compiti)**, **guide Sim2Sim e Sim2Real per quadrupedi**, **petoi at family (2 pagine)** e, dentro `quaddle-mujoco/`, **`controller-skills.md`** e **`optimization.md`**.
> - **Differenze tra IT ed EN:** l'inglese copre inoltre l'intero corso Quaddle MuJoCo (panoramica, 12 capitoli e 3 appendici), gli appunti Quaddle VLA (`practices/vla/quaddle/`), `servo-gait-cmaes`, `practices/quadruped/placeholder.md` e i capitoli RL 2 (`mdp`), 5 (`temporal-difference`) e 6 (`dqn`). In italiano tali pagine rimangono attualmente in cinese.
> - **Ancora in cinese (sia IT sia EN):** `world-model/1.survey-and-map.md`, `foundations/communication/can-mcu.md`, sottocapitoli dettagliati di `robotics-and-ros2` / `simulation`, altre 3 guide in `overview/`, capitoli RL 8 / 9 / 12, `cs123`, `unitree-g1`, `microduck-rl`, `flamingo-isaaclab`, `vla/act`, `vla/recap`, `so101-lerobot-real` e `lerobot-course`, `ddpg-mujoco`, `mujoco-arm-pick-place` e la sezione `practices/amd/` ROCm. Le pagine non tradotte mostrano un avviso esplicito sul contenuto in cinese; il menu lingue consente di passare tra 中文, English e Italiano sulla stessa pagina.

## 🎯 Il progetto

Un corso aperto per accompagnare dallo studio introduttivo all'ingegneria full-stack dell'IA incarnata. Costruito attorno al ciclo reale **percezione–decisione–controllo**, collega calibrazione e percezione visuo-tattile, controllo classico e RL, modelli VLA con esecuzione tri-frequenza su edge, modelli del mondo e 3DGS Real-to-Sim, e RUA (Robot-Use Agent) con harness di sicurezza MCP su ROS 2—trasformando la teoria in codice eseguibile e verificabile tra simulazione browser, sandbox CPU, addestramento GPU e checklist per hardware reale.

## 🧭 Da dove iniziare

L'IA incarnata unisce molte discipline: **non serve completare tutta la teoria prima di iniziare**. Segui tre passi pratici:

1. **Costruisci una mappa**: scorri rapidamente l'[Introduzione](i18n/it/docusaurus-plugin-content-docs/current/introduction/intro.md) per capire concetti, abilità, piattaforme e tecnologie (oppure prova subito la [Simulazione](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) nel browser).
2. **Approfondisci la teoria con domande mirate**: parti dall'area che ti interessa e consulta i [Fondamenti](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) quando serve.
3. **Risolvi problemi reali con i progetti**: completa un percorso nei [Progetti](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) tra sandbox, simulazione e hardware, imparando tramite riproduzione, taratura e debug.

### Percorsi rapidi per fascia hardware

| Fascia hardware | Percorso consigliato | Accessi diretti |
| :--- | :--- | :--- |
| **Browser zero setup** (nessuna installazione) | Guida 7 robot RL in 4 arene fisiche con test di recupero da spinta | [Laboratorio simulazione](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) · [Corso interattivo Quaddle (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/quadruped/quaddle-mujoco) |
| **Solo CPU** (dipendenze minime / nulle) | Esegui i test della sandbox MCP, impedenza e ripartizione forze bimanuali, pianificazione topologica semantica VLN anti-ciclo, ricerca andature CMA-ES, fault injection e teoria | [Sandbox RUA MCP](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Sandbox impedenza bimanuale](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Sandbox topologica VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Ricerca andature CPU (ZH)](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Quaddle Traccia A (ZH)](docs/practices/quadruped/quaddle-mujoco/robot-harness.md) |
| **Singola GPU** (CUDA / AMD ROCm) | Fine-tuning VLA su edge, imitazione bimanuale e RL parallelo per quadrupedi/bipedi | [Quaddle SmolVLA (ZH)](docs/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT bimanuale (ZH)](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [Sezione AMD ROCm (ZH)](docs/practices/amd/intro.md) |
| **Hardware reale e integrazione** | Allinea zeri articolari e budget di latenza su bus reali, ROS 2 e arresto di emergenza | [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [Bridge OpenCat (ZH)](docs/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

## 🗺️ Mappa panoramica del corso

```mermaid
flowchart TB
    subgraph L0["1. Introduzione e mappa di apprendimento"]
        INTRO["Intro 1-7 · Abilità e piattaforme · Stack · Risorse · Roadmap"]
    end

    subgraph L1["2. Percezione, controllo e base ingegneristica"]
        SENS["VLM e visione · Calibrazione · Visuo-tattile e mani destrezza"]
        CTRL["Controllori 1-8 · PID / LQR / MPC / Impedenza"]
        ENG["MuJoCo / Isaac Sim · ROS 2 · Meccanica · CAN e MCU"]
    end

    subgraph L2["3. Decisione e architetture di frontiera"]
        RL["RL per robotica 1-12 · Imitazione e guida rapida"]
        VLA["VLA cap. 1-14 · Tri-frequenza edge · Confronto open-weights"]
        WM["Modelli del mondo · DreamerV3 / CarDreamer · Video e 3DGS Real-to-Sim"]
        RUA["RUA e Agentic Robotics 0-4 · Harness · Bridge ROS 2 MCP"]
    end

    subgraph L3["4. Progetti, data flywheel e laboratori zero setup"]
        LEGGED["Quadrupedi / bipedi / umanoidi · G1 / MicroDuck / Flamingo / CS123 / Quaddle"]
        MOB["Manipolazione mobile · SLAM / Nav2 / VLN / Controllo whole-body"]
        ARM["Bracci e data flywheel · LeRobot / ACT / RECAP / SO-101 / Benchmark"]
        LAB["Sandbox CPU e simulazione browser · RUA MCP 25 test · 7 robot live"]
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

## 🚀 Pilastri principali e approfondimenti di frontiera

| Pilastro | Contenuti chiave e perimetro di verifica | Accessi diretti |
| :--- | :--- | :--- |
| **Stack RUA e Agentic Robotics** | I cap. 0–4 coprono la transizione da VLA a RUA, runtime a bassa latenza, `Building / Evolving` e **bridge MCP nativo per ROS 2**; affiancati dalla sandbox braccio in Python 3 puro senza dipendenze (**25 test unitari deterministici** verificati nel repo), matrice di 10 scenari di guasto, limiti di frenata, isolamento `UNKNOWN_STATE` e Policy Graph dichiarativo | [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [Sandbox CPU](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) |
| **VLA (14 capitoli) e deploy tri-frequenza edge** | Da RT-1/2, OpenVLA, ACT, Diffusion Policy, π₀–π₀.₇ e RTC fino al cap. 13 (**Agent 1 Hz / VLA 50 Hz / PD 500 Hz** + MCU 10–20 kHz) con disaccoppiamento SPSC lock-free a triplo buffer e degrado sicuro a 4 livelli, e al cap. 14 con confronto open-weights **SmolVLA / OpenVLA-OFT / GR00T N1** | [Guida VLA](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Cap. 13 Tri-frequenza](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Cap. 14 Open-weights](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) |
| **Modelli video del mondo e 3DGS Real-to-Sim** | Confronto tra RSSM latente (DreamerV3 / CarDreamer), diffusione video condizionata alle azioni e JEPA; analisi di cinque allucinazioni da contatto non liscio e pipeline a doppio motore per allineare rendering 3DGS e fisica rigida | [Modelli del mondo](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Video e 3DGS](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) |
| **Percezione visuo-tattile e manipolazione destrezza** | Approfondimento su sensori ottici GelSight / DIGIT, fotometria stereo e ricostruzione Poisson, rilevamento slittamento, commutazione forza/impedenza e retargeting IK per mani multifinger, integrato con calibrazione cap. 1–4 | [Visuo-tattile](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Calibrazione e sim2real](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) |
| **Data flywheel incarnato e benchmark aperti** | Evoluzione della sezione imitation learning: layout a tre strati `Parquet + MP4` di `LeRobotDataset`, finestre `delta_timestamps`, confronto UMI vs teleoperazione master-slave, ricette multi-sorgente, confronto benchmark aperti e checklist anti-overfitting | [Data flywheel](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) |
| **Manipolazione mobile (SLAM / Nav2 / VLN / Whole-Body)** | Architettura a quattro livelli: SLAM Toolbox + Costmap + Nav2, navigazione visivo-linguistica VLN, **sandbox solo CPU di pianificazione topologica semantica e anti-ciclo (12 test unitari)**, docking con mappa di raggiungibilità inversa (IRM) e cinematica differenziale accoppiata base–braccio | [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [Sandbox topologica VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Cooperazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **Quadrupedi Sim2Sim / Sim2Real e andature su CPU** | Allineamento dei contratti tra motori fisici (Isaac Lab / MJX / SB3 → MuJoCo / stack ufficiale / WASM), checklist hardware in 5 fasi con arresto di emergenza e ricerca CPG Fourier 31D + CMA-ES solo CPU con stress test attuatori | [Guida Sim2Sim](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [Andature CPU (ZH)](docs/practices/quadruped/servo-gait-cmaes/index.md) |

## 🎬 Demo in evidenza

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Umanoide Unitree G1 12-DoF che cammina e recupera una spinta laterale da 0,55 m/s in MuJoCo" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · Umanoide 12-DoF (ZH)</a></b><br/>Politica LSTM · Sim2Sim e recupero da spinta</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="Riproduzione della camminata stabile del bipede MicroDuck" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · Camminata bipede (ZH)</a></b><br/>mjlab + MuJoCo Warp · PPO parallelo (ROCm / CUDA)</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Robot ruote-zampe Flamingo simulati in parallelo su Isaac Lab" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · RL parallelo ruote-zampe (ZH)</a></b><br/>Isaac Lab · Equilibrio dinamico e PPO / CaT</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="Quadrupede CS123 con percezione visiva e inseguimento palla" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">Quadrupede da zero (ZH)</a></b><br/>MuJoCo + andature RL + inseguimento visivo</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Robot Quaddle in navigazione end-to-end SmolVLA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/quaddle/index.md">Quaddle · Navigazione SmolVLA (ZH)</a></b><br/>10 GB VRAM · Controllo VLA e andatura CPG</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Quadrupede Pupper addestrato su AMD ROCm" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/pupper-control/intro.md">AMD ROCm · Locomozione quadrupede (ZH)</a></b><br/>GPU Radeon nativa · Inseguimento di velocità</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="π0.5 + RECAP manipolazione a lungo orizzonte e curva di valore in LIBERO" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · VLA lungo orizzonte (ZH)</a></b><br/>Benchmark LIBERO · Valore e post-addestramento RL</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT trasferisce un blocco tra due bracci in simulazione ALOHA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · Trasferimento bimanuale ALOHA (ZH)</a></b><br/>Imitazione a blocchi · Valutazione MuJoCo</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="Braccio ReBot-Act con politica ACT su hardware reale" />
      <br/><sub><b>ReBot-Act · Imitazione su robot reale</b><br/>Braccio fisico · Prelievo e posa visivi</sub>
    </td>
  </tr>
</table>

> Scopri altri progetti su quadrupedi, bipedi, bracci e AMD ROCm nei **[Progetti →](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices)**, oppure prova 7 robot live—Unitree Go2, umanoidi Unitree G1 / H1 / H1-2, Pupper v3, MicroDuck e Quaddle—in 4 arene fisiche con 4 sfondi a 360° e test di spinta nel browser nella **[Simulazione →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)**.

<a id="course-outline"></a>

## 🗂️ Contenuti del corso

Il corso è organizzato nelle quattro sezioni principali del sito (usa la versione web per ricerca, demo interattive e copia in Markdown):

| Sezione | Quando usarla | Contenuti principali | Link |
| :--- | :--- | :--- | :--- |
| **🧭 Introduzione** | All'inizio, per la visione d'insieme | Concetti, storia, abilità, piattaforme, sfide, tecnologie, profili professionali, roadmap e risorse | [Leggi online](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/introduction/intro) · [Indice repo](i18n/it/docusaurus-plugin-content-docs/current/introduction/intro.md) |
| **📐 Fondamenti** | Per chiarire i principi quando serve | Cervello (RL / VLA 14 cap. / Modelli del mondo / RUA 0–4), Cervelletto (Controllori 1–8), Percezione (VLM / calibrazione / visuo-tattile), Ingegneria (simulazione / ROS 2 / meccanica / CAN &amp; MCU) | [Hub fondamenti](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) · [Mappa](i18n/it/docusaurus-plugin-content-docs/current/foundations/intro.md) |
| **🛠️ Progetti** | Per eseguire codice e risolvere compiti reali | **Sandbox RUA MCP solo CPU**, **Data flywheel**, Unitree G1 umanoide, quadrupedi (CS123 / Go2 MJX / Quaddle / andature CPU / Sim2Sim &amp; Sim2Real), bipedi e ruote-zampe (MicroDuck / Flamingo), **manipolazione mobile (SLAM / Nav2 / VLN / cooperazione)**, bracci e VLA, SO-101 e AMD ROCm | [Hub progetti](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) · [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/practices/intro.md) |
| **🎮 Simulazione** | Per provare subito senza configurazione | Politiche apprese Go2, umanoidi G1 / H1 / H1-2, Pupper v3 e MicroDuck con test di spinta, più Quaddle continuo e 46 abilità (vedi [guida modelli](simulation/README.it.md)) | [Apri nel browser](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) |

<details open>
<summary>Collegamenti rapidi ai capitoli e a tutti i progetti</summary>

- **Introduzione e roadmap**: [1. Che cos'è l'IA incarnata](i18n/it/docusaurus-plugin-content-docs/current/introduction/1.what-is-embodied-ai.md) · [2. Breve storia](i18n/it/docusaurus-plugin-content-docs/current/introduction/2.history.md) · [3. Abilità robotiche](i18n/it/docusaurus-plugin-content-docs/current/introduction/3.tasks-and-skills.md) · [4. Piattaforme](i18n/it/docusaurus-plugin-content-docs/current/introduction/4.embodiments.md) · [5. Sfide principali](i18n/it/docusaurus-plugin-content-docs/current/introduction/5.challenges.md) · [6. Tecnologie e moduli](i18n/it/docusaurus-plugin-content-docs/current/introduction/6.tech-stack.md) · [7. Profili professionali](i18n/it/docusaurus-plugin-content-docs/current/introduction/7.careers.md) · [Risorse](i18n/it/docusaurus-plugin-content-docs/current/introduction/resources/index.md) · [Roadmap IA incarnata](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-ai-roadmap.md)
- **Fondamenti (Cervello e frontiera)**: [Rinforzo (RL)](i18n/it/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/1.intro.md) · [VLA (cap. 1–14)](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Deploy tri-frequenza edge](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Confronto VLA open-weights](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [Modelli del mondo](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Video e 3DGS Real-to-Sim](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [RUA e Agentic Robotics (cap. 0–4)](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [Bridge MCP nativo ROS 2](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md)
- **Fondamenti (Controllo, percezione e ingegneria)**: [Controllori (cap. 1–8)](i18n/it/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [Percezione visiva e VLM](i18n/it/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [Percezione e tatto](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/placeholder.md) · [Calibrazione e sim2real (cap. 1–4)](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Visuo-tattile e mani destrezza](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Simulazione](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/1.intro.md) · [ROS 2](i18n/it/docusaurus-plugin-content-docs/current/foundations/robotics-and-ros2/0.intro.md) ([codice](codes/foundations/robotics-and-ros2/README.it.md)) · [Meccanica](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/placeholder.md) · [Sicurezza fisica e analisi ad albero dei guasti](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [CAN e MCU (ZH)](docs/foundations/communication/can-mcu.md)
- **Umanoidi e bipedi**: [Unitree G1 umanoide RL (ZH)](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL e salto (ZH)](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo ruote-zampe (ZH)](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Equilibrio dinamico](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/placeholder.md) · [Motion tracking](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/placeholder.md) · [Pianificazione compiti](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupedi e manipolazione mobile**: [CS123 quadrupede (ZH)](docs/practices/quadruped/cs123/0.intro.md) · [Ricerca andature su CPU (ZH)](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 RL MJX (ZH)](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle: 46 abilità e skill](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/controller-skills.md) · [Quaddle: miglioramenti e limiti](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/optimization.md) · [petoi at family](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/petoi-at-family/index.md) · [Guida Sim2Sim](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [Manipolazione mobile](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) ([SLAM / Nav2](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [Sandbox topologica VLN (12 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Cooperazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md))
- **Bracci, VLA e sezione AMD**: [Sandbox RUA MCP (25 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Sandbox impedenza e forze bimanuali (11 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Data flywheel e benchmark](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [ACT bimanuale (ZH)](docs/practices/vla/act/index.md) · [Controllo braccio ROS 2](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/ros2-arm-control/placeholder.md) · [SO-101 + LeRobot (ZH)](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [Sezione AMD ROCm (ZH)](docs/practices/amd/intro.md)

</details>

## 👥 Gruppi di studio

Datawhale organizza periodicamente gruppi di studio aperti attorno a questo corso, raccogliendo nel repository percorsi, guide ai capitoli e materiali man mano che vengono avviati.

- **Resta aggiornato**: aggiungi **Star / Watch** a questo repository oppure segui **Datawhale su WeChat** in fondo alla pagina per le prossime iscrizioni.
- **Inizia subito in autonomia**: segui il percorso in tre passi o la tabella hardware qui sopra e apri una [Issue su GitHub](https://github.com/datawhalechina/dive-into-embodied-ai/issues) per domande o proposte di nuovi temi.

## 💻 Anteprima locale

```bash
sh local-build.sh
```

Apri l'URL mostrato nel terminale per visualizzare il sito; premi `Ctrl+C` per fermare il server. Consulta la [guida ai contributi](CONTRIBUTING.md#本地预览) (in cinese) per i dettagli.

## ⭐ Storico delle stelle

<p align="center">
  <a href="assets/star-history.svg">
    <img src="assets/star-history.svg" width="900" alt="Storico delle stelle di Dive into Embodied AI" />
  </a>
</p>

## 🙌 Come contribuire

Qualsiasi contributo è benvenuto, sia da chi sta iniziando sia da chi lavora su simulazione, algoritmi o hardware:

- **Correzioni e suggerimenti**: se trovi errori in formule, codice, link o testo, apri una [Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) o una PR.
- **Tutorial e progetti**: aiuta ad ampliare i temi aperti o proponi nuovi esperimenti di simulazione, riproduzioni di articoli, guide su robot reali o modelli per la simulazione online.
- **Traduzioni**: aiuta a mantenere allineate le versioni inglese (`i18n/en/`) e italiana (`i18n/it/`).

### Procedura di invio

1. Fai fork e clona il repository, poi installa Git LFS e scarica i file multimediali (`git lfs install && git lfs pull`).
2. Usa la versione di Node.js indicata in `.nvmrc` e verifica le modifiche in locale con `sh local-build.sh` o `npm run dev`.
3. Converti le nuove immagini raster in WebP (`npm run assets:webp`) ed esegui `npm run assets:webp:check` e `npm run build` prima del commit.
4. Apri una Pull Request verso `master` descrivendo modifiche e verifiche. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) (in cinese) per i dettagli.

## 🤝 Collaboratori

### Collaboratori principali

* Jiang Ji (江季) [@johnjim0816](https://github.com/johnjim0816), autore di [Easy RL](https://github.com/datawhalechina/easy-rl), ricercatore sul rinforzo.
* Huang Xiao (黄潇) [@huang-xiao-01](https://github.com/huang-xiao-01), laureato a Tongji, ingegnere di algoritmi per la guida intelligente.
* Sun Chengchao (孙成超) [@scchy](https://github.com/scchy), collaboratore ai tutorial di simulazione e addestramento alla navigazione VLA con Quaddle.

### Altri collaboratori

* Kang Bo (康博) [@bokang-ugent](https://github.com/bokang-ugent), cofondatore di nobl.ai e professore ospite all'Università di Gand, Belgio.
* Luo Ruyi (罗如意) [@ruyiluo](https://github.com/ruyiluo), premio nazionale nella competizione di veicoli intelligenti e responsabile di FunRec.
* YirongZheng [@Yirzzzz](https://github.com/Yirzzzz), collaboratore alla riproduzione di RECAP su attività a lungo orizzonte in LIBERO e alla visualizzazione della funzione di ricompensa.
* Ariestar [@Ariestar](https://github.com/Ariestar), collaboratore alle correzioni della formattazione delle formule MDP e dei blocchi di avviso di Docusaurus.

<a id="seguici"></a>

## 🤝 Collaborazioni e contatti

**ID WeChat per collaborazioni**: `HeZiJun0816`

<table align="center">
  <tr>
    <th align="center" scope="col" width="50%">Gruppo di discussione su WeChat</th>
    <th align="center" scope="col" width="50%">Datawhale su WeChat</th>
  </tr>
  <tr>
    <td align="center" valign="middle">
      <a href="assets/wechat-group.webp">
        <img src="assets/wechat-group.webp" width="280" alt="Codice QR del gruppo WeChat sull'IA incarnata; fai clic per vedere l'immagine a dimensione intera" />
      </a>
    </td>
    <td align="center" valign="middle">
      <img src="https://raw.githubusercontent.com/datawhalechina/pumpkin-book/master/res/qrcode.jpeg" width="180" height="180" alt="Codice QR di Datawhale su WeChat" />
    </td>
  </tr>
  <tr>
    <td align="center"><p align="center">Scansiona per discutere di studio e pratica dell'IA incarnata</p></td>
    <td align="center"><p align="center">Scansiona il codice QR per seguire Datawhale su WeChat.</p></td>
  </tr>
</table>

Se il codice QR del gruppo è scaduto, aggiungi l'ID WeChat indicato sopra per chiedere come entrare.

## 📄 Licenza

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza Creative Commons" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>

Quest'opera è distribuita con licenza [Creative Commons Attribuzione-NonCommerciale-CondividiAlloStessoModo 4.0 Internazionale](http://creativecommons.org/licenses/by-nc-sa/4.0/).
