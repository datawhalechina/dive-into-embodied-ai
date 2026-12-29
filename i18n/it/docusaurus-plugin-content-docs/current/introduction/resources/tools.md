---
title: "Simulazione e strumenti"
description: "Raccolta di motori fisici e piattaforme di simulazione parallela GPU per l'IA incarnata (MuJoCo, MuJoCo Playground, Newton, Isaac Lab, Genesis, PyBullet) e interfacce per ambienti RL (Gymnasium), con link alla documentazione ufficiale e ai laboratori del sito."
sidebar_position: 13
displayed_sidebar: introductionSidebar
---

# Simulazione e strumenti

Consulta i principali motori di simulazione, le interfacce standard e le guide pratiche del sito in base al paradigma di calcolo sottostante e al posizionamento ingegneristico. Per un confronto approfondito della formulazione matematica dei solutori, della matrice hardware/OS e delle pipeline di dati sintetici, leggi in parallelo [Simulazione Cap. 6: Modelli di base del mondo fisico e scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models).

## Motori fisici e simulazione parallela GPU \{#physics-and-gpu-sim}

<div className="wide-table">

| Strumento / Ecosistema | Posizionamento e caratteristiche chiave | Accesso ufficiale | Nel sito |
| :--- | :--- | :--- | :--- |
| **MuJoCo** (con `mujoco_menagerie` e `MuJoCo Warp`) | Dinamica in coordinate generalizzate e contatti con ottimizzazione convessa liscia; mantiene ufficialmente la libreria di modelli `mujoco_menagerie`; insieme a NVIDIA sviluppa la versione GPU nativa Warp `MuJoCo Warp` (`MJWarp`) | [Sito ufficiale](https://mujoco.org/) · [`google-deepmind/mujoco`](https://github.com/google-deepmind/mujoco) · [`mujoco_menagerie`](https://github.com/google-deepmind/mujoco_menagerie) · [`mujoco_warp`](https://github.com/google-deepmind/mujoco_warp) | [3. MuJoCo: primi passi (attualmente in cinese)](/docs/foundations/simulation/mujoco) · [3.1 Riferimento elementi MJCF (attualmente in cinese)](/docs/foundations/simulation/mjcf-element) · [Progetto presa con braccio in MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) · [Panoramica Quaddle (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco) |
| **MuJoCo Playground** | Raccolta pronta all'uso di ambienti RL paralleli su backend accelerati MuJoCo (MJX / percorsi accelerati), dedicata a quadrupedi, umanoidi, bracci e mani destre con percorso Sim2Real | [arXiv:2502.08844](https://arxiv.org/abs/2502.08844) · [Homepage](https://playground.mujoco.org) · [`google-deepmind/mujoco_playground`](https://github.com/google-deepmind/mujoco_playground) | [6. Scelta dei simulatori moderni §2.1](/docs/foundations/simulation/gpu-simulators-and-world-models#mujoco-ecosystem) |
| **Newton** | Motore fisico multi-solutore open source `Apache-2.0` basato su NVIDIA Warp (sotto la Linux Foundation), con API unificata `Model / State / SolverBase` che incapsula `MJWarp`, Kamino e solutori per corpi deformabili e granulari | [`newton-physics/newton`](https://github.com/newton-physics/newton) · [Documentazione ufficiale](https://newton-physics.github.io/newton/) | [6. Scelta dei simulatori moderni §2.2](/docs/foundations/simulation/gpu-simulators-and-world-models#isaac-lab) |
| **Isaac Lab** | Framework modulare per robot learning parallelo su GPU; i backend fisici intercambiabili supportano `PhysX 5` (con ray tracing RTX completo di `Isaac Sim` e workflow USD), la libreria standalone `OvPhysX` e `Newton` | [arXiv:2511.04831](https://arxiv.org/abs/2511.04831) · [Documentazione ufficiale](https://isaac-sim.github.io/IsaacLab/main/index.html) · [`isaac-sim/IsaacLab`](https://github.com/isaac-sim/IsaacLab) | [2. Isaac Sim: primi passi (attualmente in cinese)](/docs/foundations/simulation/isaac_sim) · [Corso pratico Flamingo (attualmente in cinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Genesis** | Piattaforma di simulazione multifisica unificata (`Apache-2.0`); accoppia nello stesso stato di scena Python corpi rigidi, `MPM`, `FEM`, `SPH`, `PBD/XPBD` e solutori fluidi appoggiandosi al compilatore cross-piattaforma Quadrants | [`Genesis-Embodied-AI/genesis-world`](https://github.com/Genesis-Embodied-AI/genesis-world) | [6. Scelta dei simulatori moderni §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **PyBullet** | Interfaccia Python leggera per Bullet Physics SDK, con poche dipendenze e adatta a script di prototipazione didattica e verifiche rapide headless `DIRECT` | [`bulletphysics/bullet3`](https://github.com/bulletphysics/bullet3) · [Guida rapida](https://github.com/bulletphysics/bullet3/blob/master/docs/pybullet_quickstart_guide/PyBulletQuickstartGuide.md.html) | [5. PyBullet: primi passi (attualmente in cinese)](/docs/foundations/simulation/pybullet) |

</div>

:::note Due equivoci ricorrenti nell'ecosistema
1. **`NVIDIA Cosmos` non è un motore fisico per corpi rigidi**: Cosmos ([arXiv:2501.03575](https://arxiv.org/abs/2501.03575)) è una piattaforma di modelli di base del mondo fisici generativi (Predict / Transfer / Reason) pensata per data augmentation visiva, rollout video e filtraggio di plausibilità fisica, e non risolve coni d'attrito né coppie di giunto; vedi [Articoli e ricerca · Modelli del mondo](./papers#world-models) e [Simulazione Cap. 6 §2.4](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos).
2. **`Madrona-MJX` è deprecato**: i tutorial precedenti lo consigliavano per il rendering batch su MJX, ma i manutentori ufficiali hanno interrotto lo sviluppo attivo; per nuovi progetti di RL visivo conviene orientarsi sui percorsi di rendering integrati in `MuJoCo Warp`.
:::

## Interfacce RL e laboratori del sito \{#rl-and-eval-interfaces}

<div className="wide-table">

| Strumento / Sandbox | Uso principale | Accesso ufficiale / repository | Nel sito |
| :--- | :--- | :--- | :--- |
| **Gymnasium** | Livello API standard per ambienti di reinforcement learning (`reset` / `step` / spazi di osservazione e azione, compatibile con controllo classico, MuJoCo e altri backend) | [Documentazione ufficiale](https://gymnasium.farama.org/) | [4. Gymnasium: primi passi (attualmente in cinese)](/docs/foundations/simulation/gymnasium) |
| **Stack della serie Quaddle MuJoCo** | Laboratorio end-to-end su quadrupede da tavolo: modellazione MJCF, skill di controllo, fine-tuning SmolVLA con cache, iniezione guasti con Harness e bridge OpenCat | Progetto open source del tutorial | [Panoramica Quaddle (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco) · [Fine-tuning SmolVLA (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Robot Harness (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **Unitree G1 Sim2Sim e Web** | Validazione cross-simulazione di politiche ONNX senza stato latente nascosto e runtime interattivo nel browser | Progetto open source del tutorial | [Sim2Sim e deployment Web (attualmente in cinese)](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [Estensioni whole-body GR00T (attualmente in cinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **Sandbox MCP RUA per braccio robotico** | Sandbox di verifica a 20 Hz per cinematica e barriere di sicurezza in sola libreria standard Python 3 (zero GPU / zero ROS 2 / zero MuJoCo) | Progetto open source del tutorial | [Pratica Sandbox MCP RUA per braccio robotico](/docs/practices/robot-arm/rua-mcp-sandbox) |

</div>

Le suite di valutazione su manipolazione, sicurezza e robustezza (LIBERO, VLA-Arena, LIBERO-Plus / LIBERO-PRO, RoboCasa365, RoboTwin 2.0) sono raccolte in [Dataset di IA incarnata · Benchmark di nuova generazione](./datasets#next-gen-benchmarks).

## Guida rapida alla scelta \{#selection-guide}

| Vincoli e obiettivi | Cosa valutare per primo | Prossimo passo |
| :--- | :--- | :--- |
| **Senza GPU dedicata / macOS / studio di contatti e controllo** | MuJoCo su CPU (con `mujoco_menagerie`) o PyBullet, abbinati a Gymnasium | [Panoramica sulla simulazione](/docs/foundations/simulation/intro) · [Presa con braccio robotico in MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) |
| **RL parallelo su larga scala per quadrupedi o mani destre con flessibilità hardware** | MuJoCo Playground (linea MJX / `MuJoCo Warp`, verificando le differenze tra backend CUDA e ROCm) | [Matrice decisionale del Cap. 6](/docs/foundations/simulation/gpu-simulators-and-world-models#decision-matrix-and-flowchart) |
| **Sensori multimodali RTX, asset USD industriali o multi-solutore Newton** | Isaac Lab (con backend `PhysX 5` / `OvPhysX` / `Newton`) | [Corso pratico Flamingo su Isaac Lab (attualmente in cinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Prototipi di ricerca con accoppiamento rigidi + deformabili / granulari / fluidi** | Genesis (`genesis-world`, `Apache-2.0`; valida prima la stabilità dei contatti su scene minimali) | [Cap. 6 §2.3](/docs/foundations/simulation/gpu-simulators-and-world-models#genesis) |
| **Verifica a zero GPU dei contratti degli strumenti e dei gate di sicurezza di un agente** | `rua-mcp-sandbox` in puro Python oppure `Quaddle Harness` | [Sandbox MCP RUA per braccio robotico](/docs/practices/robot-arm/rua-mcp-sandbox) · [Quaddle Harness (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |

Per i framework di addestramento consulta [Progetti open source](./open-source); per gli articoli originali e i modelli del mondo vedi [Articoli e ricerca](./papers).

Aggiornamento e verifica delle fonti: 2026-12-29.
