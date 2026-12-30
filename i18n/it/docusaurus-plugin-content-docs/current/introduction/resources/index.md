---
title: "Risorse"
description: "Raccolta tematica di articoli classici e di frontiera 2025–2026, dataset e benchmark, progetti open source e strumenti di simulazione per l'IA incarnata, collegati alle fonti primarie e ai capitoli del sito."
sidebar_position: 9
displayed_sidebar: introductionSidebar
---

# Risorse

Questa sezione raccoglie articoli, dataset, benchmark di valutazione, framework open source e strumenti di simulazione più utilizzati nello studio, nella riproduzione e nello sviluppo dell'IA incarnata. Tutte le voci seguono due principi: **includere soltanto link e identificativi verificati nei capitoli del sito o nelle fonti primarie ufficiali, senza riportare tassi di successo di classifiche non riprodotti**, e collegare in modo bidirezionale le risorse esterne alle spiegazioni teoriche, ai progetti pratici e ai modelli di valutazione del sito.

## Esplora per tipo di risorsa \{#by-type}

<div className="wide-table">

| Categoria | Ambito coperto (classici → frontiera 2025–2026) | Punti di ingresso rappresentativi |
| :--- | :--- | :--- |
| [Articoli e ricerca](/docs/introduction/resources/papers) | Apprendimento per imitazione, VLA classici, VLA open/closed-weights e modelli fondazionali umanoidi 2025–2026, modelli del mondo e pre-addestramento su video/azioni latenti, agenti RUA, indice simulazione GPU e benchmark | ACT, Diffusion Policy, RT-1/2, OpenVLA-OFT, SmolVLA, π₀–π₀.₇, GR00T N1, Cosmos, V-JEPA 2, OpenRUA, Fast-RUA |
| [Dataset di IA incarnata](/docs/introduction/resources/datasets) | Dati reali di manipolazione tra corpi robotici diversi, suite di simulazione classiche e benchmark di nuova generazione su costo di sicurezza, robustezza, anti-memorizzazione, lungo orizzonte mobile e randomizzazione bimanuale | Open X-Embodiment, DROID, BridgeData V2, AgiBot World, LIBERO, VLA-Arena, LIBERO-Plus/PRO, RoboCasa365, RoboTwin 2.0 |
| [Progetti open source](/docs/introduction/resources/open-source) | Framework di addestramento VLA e imitation learning, toolkit per l'involucro esecutivo degli agenti RUA e confronto dell'ecosistema `mcp_server_ros2` (senza un unico repository ufficiale monopolistico) | LeRobot + `smolvla_base`, OpenVLA-OFT, `openpi`, Isaac-GR00T, Berkeley BART, OpenRUA, `uni-robot-agent`, `wise-vision/ros2_mcp` |
| [Simulazione e strumenti](/docs/introduction/resources/tools) | Motori di dinamica dei corpi rigidi, framework di simulazione GPU paralleli multi-backend, solutori multifisici unificati, interfacce RL standard ed esercitazioni cross-simulazione e Web | MuJoCo (inclusi `mujoco_menagerie` e MJWarp), MuJoCo Playground, Newton, Isaac Lab, Genesis, Gymnasium, PyBullet |

</div>

## Percorsi rapidi per obiettivo di studio \{#reading-routes}

Se non sai da quale pagina iniziare, puoi seguire uno dei cinque percorsi rapidi qui sotto in base al tuo obiettivo:

<div className="wide-table">

| Obiettivo di studio | Risorse esterne consigliate per prime | Capitoli teorici del sito | Progetti pratici e modelli del sito |
| :--- | :--- | :--- | :--- |
| **Principianti** | [MuJoCo e Gymnasium](/docs/introduction/resources/tools) · [ACT / Diffusion Policy](/docs/introduction/resources/papers#imitation-learning) | [Introduzione all'IA incarnata](/docs/introduction/intro) · [Panoramica dei fondamenti](/docs/foundations/intro) · [Panoramica sulla simulazione](/docs/foundations/simulation/intro) | [Panoramica dei progetti](/docs/practices/intro) · [Presa con braccio robotico in MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) · [Addestramento bimanuale ACT (attualmente in cinese)](/docs/practices/vla/act) |
| **VLA avanzato** | [VLA classici](/docs/introduction/resources/papers#vla) · [Frontiera VLA 2025–2026 e modelli umanoidi](/docs/introduction/resources/papers#vla-frontier) · [Framework open source per VLA](/docs/introduction/resources/open-source#vla-frameworks) | [Guida introduttiva ai VLA](/docs/foundations/vla/vla-intro) · [Cap. 1 Panorama VLA](/docs/foundations/vla/vla_landscape) · [Cap. 13 Architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Cap. 14 Confronto open-weights](/docs/foundations/vla/open-weights-vla-and-humanoid-models) | [Riproduzione π₀.₅ + RECAP (attualmente in cinese)](/docs/practices/vla/recap) · [Addestramento SmolVLA su Quaddle (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Estensioni whole-body Unitree G1 (attualmente in cinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **Modelli del mondo e simulazione GPU** | [Articoli su modelli del mondo e azioni latenti](/docs/introduction/resources/papers#world-models) · [Motori fisici e simulazione GPU](/docs/introduction/resources/tools#physics-and-gpu-sim) | [Guida ai modelli del mondo](/docs/foundations/world-model/intro) · [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) · [Scelta di simulatori GPU e modelli di base del mondo](/docs/foundations/simulation/gpu-simulators-and-world-models) | [Esperimento DreamerV3 su braccio](/docs/foundations/world-model/dreamerv3-reacher) · [Esperimento CarDreamer all'incrocio](/docs/foundations/world-model/cardreamer-right-turn) · [Corso pratico Flamingo su Isaac Lab (cap. 0–2 tradotti; cap. 3–6 in cinese)](/docs/practices/humanoid/flamingo-isaaclab/intro) |
| **Agenti RUA e strumenti MCP** | [Indice articoli RUA](/docs/introduction/resources/papers#agentic-robotics) · [Toolkit RUA](/docs/introduction/resources/open-source#rua-and-agent-toolkits) · [Ecosistema ROS 2 MCP](/docs/introduction/resources/open-source#ros2-mcp-ecosystem) | [Guida RUA](/docs/foundations/agentic-robotics/intro) · [Cap. 2 Runtime e sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Cap. 4 Bridge ROS 2 MCP](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) | [Sandbox MCP RUA per braccio robotico](/docs/practices/robot-arm/rua-mcp-sandbox) · [Architettura Quaddle Harness (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/robot-harness) |
| **Audit di valutazione e riproducibilità** | [Dati di robot reali](/docs/introduction/resources/datasets#real-robot-data) · [Benchmark di nuova generazione](/docs/introduction/resources/datasets#next-gen-benchmarks) | [Cap. 4 Scala dei dati Open X](/docs/foundations/vla/openx_data_scaling) · [Cap. 16 Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data) | [Data flywheel embodied e panorama dei benchmark](/docs/practices/robot-arm/imitation-learning/placeholder) · [Modello YAML di valutazione riproducibile](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) |

</div>

## Collega le risorse all'apprendimento \{#connect-to-learning}

- **Costruisci prima la visione d'insieme**: parti dall'[introduzione all'IA incarnata](/docs/introduction/intro) per chiarire corpi robotici, compiti, stack tecnologico e confini delle sfide.
- **Leggi gli articoli come compromessi ingegneristici**: entra nei percorsi tematici dei [fondamenti](/docs/foundations/intro) (come [VLA](/docs/foundations/vla/vla-intro), [modelli del mondo](/docs/foundations/world-model/intro), [RUA](/docs/foundations/agentic-robotics/intro) e [simulazione](/docs/foundations/simulation/intro)) per capire, tramite formule, schemi architetturali e modi di guasto, perché ogni approccio è progettato in un certo modo.
- **Verifica in un ciclo chiuso riproducibile**: scegli nei [progetti pratici](/docs/practices/intro) un'attività adatta alle tue risorse di calcolo; quando confronti modelli, esegui benchmark o riproduci articoli, utilizza il [modello di rapporto di valutazione riproducibile e anti-leakage](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template) per fissare commit del codice, semi casuali, tracce del protocollo e campi del costo di sicurezza.
- **Verifica versioni e licenze**: nei modelli esterni accade spesso che la licenza del repository di codice sia diversa da quella dei pesi pre-addestrati, e linee di rilascio successive (come la baseline dell'articolo `GR00T N1` rispetto a `N1.7 + GEAR-SONIC`) differiscono sensibilmente; prima dell'uso controlla sempre versione e file `LICENSE` nella fonte primaria indicata da ciascuna voce.

Aggiornamento e verifica delle fonti: 2026-12-29.
