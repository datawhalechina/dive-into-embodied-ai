---
title: "Articoli e ricerca"
description: "Articoli fondazionali e di frontiera 2025–2026 sull'IA incarnata organizzati per filone di ricerca (apprendimento per imitazione, VLA e modelli umanoidi, modelli del mondo e pre-addestramento su azioni latenti, agenti RUA, simulazione GPU e benchmark), con fonti primarie e capitoli del sito."
sidebar_position: 10
displayed_sidebar: introductionSidebar
---

# Articoli e ricerca

Questa pagina organizza articoli originali, pagine ufficiali di progetto e analisi approfondite del sito lungo l'evoluzione tecnica del settore. Ogni voce riporta esclusivamente **link primari verificati, i corrispondenti capitoli del sito e una sintesi mirata del problema di ricerca affrontato**; per evitare qualsiasi allucinazione accademica, non compila liste complete di autori non verificate né riporta tassi di successo o accelerazioni di classifiche non riprodotti alle stesse condizioni in questo repository.

## Imitazione e generazione delle azioni \{#imitation-learning}

### ACT · Learning Fine-Grained Bimanual Manipulation with Low-Cost Hardware \{#act}

**2023 · Manipolazione bimanuale / apprendimento per imitazione / blocchi di azioni**

Studia come un hardware bimanuale a basso costo possa eseguire manipolazione fine a partire da un numero limitato di dimostrazioni umane, predicendo un intero blocco di azioni future (action chunking) per attenuare l'accumulo di errori su orizzonti lunghi.

- Fonti originali: [arXiv:2304.13705](https://arxiv.org/abs/2304.13705) · [Homepage del progetto](https://tonyzhaozh.github.io/aloha/)
- Nel sito: [Cap. 6: Architettura e meccanismi chiave di ACT](/docs/foundations/vla/act_action_chunking) · [Cap. 15: Frontiere della cooperazione bimanuale e loco-manipolazione](/docs/foundations/vla/bimanual-and-loco-manipulation)
- Pratica: [Addestramento bimanuale ACT (attualmente in cinese)](/docs/practices/vla/act)

### Diffusion Policy · Visuomotor Policy Learning via Action Diffusion \{#diffusion-policy}

**2023 · Politiche visuomotorie / modelli di diffusione / azioni continue**

Modella la generazione di sequenze di azioni continue come processo condizionato di rimozione del rumore, rappresentando in modo naturale distribuzioni multimodali delle azioni e mantenendo la coerenza del controllo tramite esecuzione a orizzonte mobile.

- Fonti originali: [arXiv:2303.04137](https://arxiv.org/abs/2303.04137) · [Homepage del progetto](https://diffusion-policy.cs.columbia.edu/)
- Nel sito: [Cap. 7: Modellazione delle azioni con Diffusion Policy](/docs/foundations/vla/diffusion_policy)

## Modelli visione-linguaggio-azione (VLA) \{#vla}

A partire dalla modellazione sequenziale con discretizzazione delle azioni in token, questo filone collega il pre-addestramento visivo-linguistico su scala Web al controllo robotico; per la visione d'insieme consulta la [guida introduttiva ai VLA](/docs/foundations/vla/vla-intro) e il [Cap. 1: Dai LLM alle politiche robotiche](/docs/foundations/vla/vla_landscape).

### RT-1 · Robotics Transformer for Real-World Control at Scale \{#rt1}

**2022 · Tokenizzazione delle azioni / controllo sequenziale**

Dimostra che traiettorie reali multi-compito su larga scala possono essere modellate end-to-end da un unico Transformer, quantizzando le azioni continue in bin discreti per migliorare la controllabilità ingegneristica in addestramento e inferenza.

- Fonti originali: [arXiv:2212.06817](https://arxiv.org/abs/2212.06817) · [Homepage del progetto](https://robotics-transformer1.github.io/) · [Repository del codice](https://github.com/google-research/robotics_transformer)
- Nel sito: [Cap. 2: Architettura e scelte progettuali di RT-1](/docs/foundations/vla/rt1_architecture)

### RT-2 · Vision-Language-Action Models Transfer Web Knowledge to Robotic Control \{#rt2}

**2023 · Trasferimento semantico / co-fine-tuning**

Adatta direttamente modelli visione-linguaggio pre-addestrati in politiche robotiche, studiando come il co-fine-tuning su dati immagine-testo dal Web e azioni robotiche trasferisca la semantica a mondo aperto alla scelta dei comandi di controllo.

- Fonti originali: [arXiv:2307.15818](https://arxiv.org/abs/2307.15818) · [Homepage del progetto](https://robotics-transformer2.github.io/)
- Nel sito: [Cap. 3: Trasferimento semantico e co-fine-tuning in RT-2](/docs/foundations/vla/rt2_semantic_transfer)

### OpenVLA · An Open-Source Vision-Language-Action Model \{#openvla}

**2024 · VLA open source / pre-addestramento tra corpi robotici diversi / fine-tuning**

Pre-addestra un VLM open source su dimostrazioni di più robot rendendo pubblici sia i pesi sia il codice di addestramento, consentendo alla comunità di studiare la generalizzazione tra compiti e i compromessi di adattamento su una base condivisa.

- Fonti originali: [arXiv:2406.09246](https://arxiv.org/abs/2406.09246) · [Homepage del progetto](https://openvla.github.io/) · [Repository ufficiale](https://github.com/openvla/openvla)
- Nel sito: [Cap. 5: Riproduzione e scelte ingegneristiche di OpenVLA](/docs/foundations/vla/openvla_engineering)
- Risorse correlate: [Dataset di IA incarnata](./datasets) · [Progetti open source](./open-source)

## Frontiera VLA 2025–2026 e modelli fondazionali umanoidi \{#vla-frontier}

In questa fase l'attenzione della ricerca si sposta dalla sola fattibilità della generalizzazione tra compiti verso **efficienza di inferenza, gerarchia a lungo orizzonte nel mondo aperto, esecuzione asincrona in tempo reale, apprendimento online a ciclo chiuso, controllo guidabile e deployment leggero open-weights o gerarchico su umanoidi**.

<div className="wide-table">

| Articolo / Modello | Anno | Fonti primarie | Capitoli nel sito | Posizionamento del problema di ricerca |
| :--- | :---: | :--- | :--- | :--- |
| **OpenVLA-OFT** | 2025 | [arXiv:2502.19645](https://arxiv.org/abs/2502.19645) · [Homepage](https://openvla-oft.github.io/) · [Repository](https://github.com/moojink/openvla-oft) | [Cap. 14 §3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) | Supera lentezza e limiti di precisione della decodifica autoregressiva discreta ottimizzando la ricetta di fine-tuning di OpenVLA con decodifica parallela, action chunking e regressione continua (con modulazione FiLM). |
| **SmolVLA** | 2025 | [arXiv:2506.01844](https://arxiv.org/abs/2506.01844) · [Pagina HF](https://huggingface.co/papers/2506.01844) · [Pesi base](https://huggingface.co/lerobot/smolvla_base) | [Cap. 14 §2](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Addestramento SmolVLA su Quaddle (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/vla-training) | VLA leggero orientato a GPU consumer e dati della comunità (con action expert Flow Matching e stack di inferenza asincrono), abbassando la barriera di addestramento e deployment edge. |
| **π₀** | 2024 | [arXiv:2410.24164](https://arxiv.org/abs/2410.24164) · [Blog ufficiale](https://www.pi.website/blog/pi0) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Cap. 8: Architettura e ricetta di addestramento di π₀](/docs/foundations/vla/pi0_foundation_model) | Combina un backbone VLM con un action expert basato su Flow Matching per esplorare la scalabilità di un unico modello fondazionale di blocchi di azioni continue tra corpi robotici diversi su compiti destri e generali. |
| **π₀.₅** | 2025 | [arXiv:2504.16054](https://arxiv.org/abs/2504.16054) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Cap. 9: Mondo aperto ed esecuzione gerarchica di π₀.₅](/docs/foundations/vla/pi05_open_world) · [Riproduzione π₀.₅ + RECAP (attualmente in cinese)](/docs/practices/vla/recap) | Affronta la generalizzazione a lungo orizzonte in ambienti domestici reali mai visti: predice prima sotto-compiti testuali di alto livello e li traduce con l'action expert continuo, co-addestrando su sorgenti eterogenee. |
| **RTC** | 2025 | [arXiv:2506.07339](https://arxiv.org/abs/2506.07339) · [`openpi`](https://github.com/Physical-Intelligence/openpi) | [Cap. 10: Esecuzione in tempo reale RTC e delivery di sistema](/docs/foundations/vla/rtc_realtime_execution) · [Cap. 13 Architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) | Risolve a tempo di inferenza, senza modificare la ricetta di addestramento, le discontinuità tra blocchi di azioni di politiche a flusso o diffusione quando la latenza di inferenza supera sensibilmente il periodo di controllo. |
| **π\*₀.₆ / RECAP** | 2025 | [arXiv:2511.14759](https://arxiv.org/abs/2511.14759) | [Cap. 11: Ciclo chiuso online e politiche condizionate al vantaggio di π₀.₆](/docs/foundations/vla/pi06_online_learning) · [Riproduzione π₀.₅ + RECAP (attualmente in cinese)](/docs/practices/vla/recap) | Trasforma successi ed errori raccolti in esercizio in stime di valore e supervisione condizionata al vantaggio, portando i VLA dal behavior cloning statico al miglioramento iterativo online a ciclo chiuso. |
| **π₀.₇** | 2026 | [arXiv:2604.15483](https://arxiv.org/abs/2604.15483) | [Cap. 12: Controllabilità e generalizzazione composizionale in π₀.₇](/docs/foundations/vla/pi07_steerable_emergence) | Estende il prompt multimodale condizionato (linguaggio, metadati, modalità di controllo e immagini sub-obiettivo), spostando il baricentro da "cosa fare" a "come eseguirlo e come generalizzare per composizione". |
| **GR00T N1** (baseline articolo) | 2025 | [arXiv:2503.14734](https://arxiv.org/abs/2503.14734) · [`Isaac-GR00T`](https://github.com/NVIDIA/Isaac-GR00T) · [`GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) | [Cap. 14 §4.3 Distinzione evolutiva](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Estensioni whole-body Unitree G1 (attualmente in cinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | Modello fondazionale umanoide a doppio sistema (System 2 di ragionamento visivo-linguistico + System 1 DiT Flow Matching) abbinato ad adattatori cross-embodiment e piramide di dati a tre livelli. |

</div>

:::note Confine tra versioni: distinguere la baseline di GR00T N1 dalle release successive
Nella tabella precedente, **`GR00T N1`** ([arXiv:2503.14734](https://arxiv.org/abs/2503.14734), `nvidia/GR00T-N1-2B`) indica esclusivamente la baseline pubblicata a marzo 2025 a doppio sistema (Eagle-2 + DiT). La linea evolutiva ufficiale successiva **`GR00T N1.7` + `GEAR-SONIC`** (`3B`, backbone di ragionamento `Cosmos-Reason2-2B`, controllo whole-body a `50 Hz`, [`NVlabs/GR00T-WholeBodyControl`](https://github.com/NVlabs/GR00T-WholeBodyControl)) differisce per numero di parametri, architettura del backbone e interfacce di uscita: non mescolarne configurazioni o metriche. Vedi [Cap. 14 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).
:::

## Modelli del mondo e pre-addestramento su video / azioni latenti \{#world-models}

Questa sezione collega tre filoni principali: addestramento e pianificazione nell'immaginazione in spazio latente, modelli di base del mondo generativi su video ed estrazione di prior di azioni latenti da video umani privi di etichette di azione. Per una mappa generale consulta la [guida ai modelli del mondo](/docs/foundations/world-model/intro) e la [rassegna dei modelli del mondo (attualmente in cinese)](/docs/foundations/world-model/survey-and-map).

<div className="wide-table">

| Articolo / Modello | Anno | Fonti primarie | Capitoli nel sito | Posizionamento del problema di ricerca |
| :--- | :---: | :--- | :--- | :--- |
| **DreamerV3** | 2023 | [arXiv:2301.04104](https://arxiv.org/abs/2301.04104) · [Implementazione di riferimento](https://github.com/danijar/dreamerv3) | [Esperimento DreamerV3 su braccio](/docs/foundations/world-model/dreamerv3-reacher) · [Esperimento CarDreamer all'incrocio](/docs/foundations/world-model/cardreamer-right-turn) | Apprende simultaneamente nello spazio latente RSSM modello del mondo e actor-critic nell'immaginazione con iperparametri generali, riducendo la taratura specifica per singolo dominio di controllo. |
| **TD-MPC2** | 2023 | [arXiv:2310.16828](https://arxiv.org/abs/2310.16828) | [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Costruisce un modello del mondo a dinamica implicita privo di decoder per pixel, migliorando robustezza ed efficienza di pianificazione nel controllo continuo multi-compito. |
| **NVIDIA Cosmos** (articolo della piattaforma fondazionale) | 2025 | [arXiv:2501.03575](https://arxiv.org/abs/2501.03575) · [`NVIDIA/Cosmos`](https://github.com/NVIDIA/Cosmos) | [Cap. 6 §2.4 Piattaforma Cosmos](/docs/foundations/simulation/gpu-simulators-and-world-models#nvidia-cosmos) · [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Propone una piattaforma di modelli di base del mondo per la Physical AI (famiglie Predict / Transfer / Reason) a supporto di rollout video, data augmentation controllata e ragionamento fisico; **nota: questo identificativo si riferisce solo all'articolo iniziale della piattaforma fondazionale, non alle versioni derivate successive**. |
| **DreamGen** | 2025 | [arXiv:2505.12705](https://arxiv.org/abs/2505.12705) | [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Genera traiettorie neurali video con un modello del mondo e assegna pseudo-etichette di azione tramite dinamica inversa per ampliare la distribuzione di addestramento delle politiche robotiche. |
| **V-JEPA 2** | 2025 | [arXiv:2506.09985](https://arxiv.org/abs/2506.09985) | [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Esegue comprensione, predizione futura e pianificazione zero-shot condizionata all'azione (V-JEPA 2-AC) in uno spazio di rappresentazione video auto-supervisionato senza decodifica in pixel. |
| **WorldVLA** | 2025 | [arXiv:2506.21539](https://arxiv.org/abs/2506.21539) | [Modelli del mondo video e Real2Sim](/docs/foundations/world-model/video-world-models-and-real2sim) | Predice simultaneamente azioni e osservazioni visive future in un'architettura autoregressiva condivisa, esplorando l'unificazione tra politica d'azione e modello del mondo. |
| **LAPA** | 2024 | [arXiv:2410.11758](https://arxiv.org/abs/2410.11758) | [Cap. 16: Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Apprende rappresentazioni discrete di azioni latenti su video Internet privi di etichette di azione robotica per pre-addestrare a basso costo modelli visivo-motori generali. |
| **UniVLA** | 2025 | [arXiv:2505.06111](https://arxiv.org/abs/2505.06111) | [Cap. 16: Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Filtra le dinamiche irrilevanti di sfondo e punto di vista mediante uno spazio di azioni latenti centrato sul compito, abilitando il trasferimento unificato tra video e corpi robotici diversi. |
| **EgoHumanoid** | 2026 | [arXiv:2602.10106](https://arxiv.org/abs/2602.10106) | [Cap. 16: Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Sfrutta dimostrazioni umane in prima persona senza intervento del robot per aprire nuove sorgenti di dati nella loco-manipolazione umanoide in ambiente naturale e affrontare l'allineamento di vista. |
| **EgoHumanoid-V2** | 2026 | [arXiv:2609.37181](https://arxiv.org/abs/2609.37181) | [Cap. 16: Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data) | Approfondisce il trasferimento coordinato di abilità whole-body dall'uomo al robot umanoide, attenuando il disallineamento dinamico tra morfologie durante l'accoppiamento locomozione-manipolazione. |

</div>

## Agenti d'uso robotico (RUA) e coordinamento \{#agentic-robotics}

Questo filone sposta l'attenzione da "come una singola politica predice l'azione successiva" a "come modelli multimodali generali e agenti di codice operano i robot in sicurezza tramite contratti degli strumenti, involucri esecutivi e verifica indipendente". La linea teorica completa comprende [Guida RUA](/docs/foundations/agentic-robotics/intro), [Cap. 1 Evoluzione e tre paradigmi](/docs/foundations/agentic-robotics/from-vla-to-rua), [Cap. 2 Runtime e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety), [Cap. 3 Building ed Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents), [Cap. 4 Bridge ROS 2 MCP](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) e [Cap. 5 Orchestrazione multi-robot](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration).

<div className="wide-table">

| Articolo / Sistema | Anno | Fonti primarie | Capitoli nel sito | Posizionamento del problema di ricerca |
| :--- | :---: | :--- | :--- | :--- |
| **Agentic Robot** | 2025 | [arXiv:2505.23450](https://arxiv.org/abs/2505.23450) | [Cap. 1 §3 Confronto tra sistemi](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Coordina pianificatore, esecutore VLA e verificatore temporale a doppia vista mediante procedure d'azione standardizzate (SAP) per ridurre la deriva di stato nella manipolazione da tavolo a lungo orizzonte. |
| **OpenRUA** | 2026 | [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) · [Repository](https://github.com/terminalworld/OpenRUA) | [Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) · [Cap. 3 Building/Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | Adotta un design minimale "workspace-as-harness", collegando direttamente agenti di codice generali alle interfacce ROS 2 native e alla documentazione per manipolazione visuomotoria zero-shot. |
| **Fast-RUA** | 2026 | [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) · [Repository](https://github.com/roboterax/Fast-RUA) | [Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Scarica i calcoli di proiezione geometrica su strumenti 3D dedicati e applica SFT su traiettorie compatte più post-addestramento RL in simulazione a modelli open-weights per comprimere la latenza decisionale online. |
| **uni-robot-agent** | 2026 | [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) · [Repository](https://github.com/Open-RUA/uni-robot-agent) | [Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) | Fornisce un involucro esecutivo unificato a quattro livelli che esclude le informazioni privilegiate della simulazione, consentendo di valutare modelli open e closed-weights su più simulatori e robot bimanuali reali con un'interfaccia comune. |

</div>

Per sperimentare subito involucri esecutivi e controlli di sicurezza, visita la [Sandbox MCP RUA per braccio robotico](/docs/practices/robot-arm/rua-mcp-sandbox) e l'[architettura Quaddle Harness (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/robot-harness).

## Indice degli articoli su simulazione GPU e benchmark \{#gpu-simulation-papers}

Per evitare duplicazioni tra più pagine, i confronti dettagliati dei protocolli di simulazione e dei benchmark sono raccolti rispettivamente in [Simulazione e strumenti](./tools) e [Dataset di IA incarnata](./datasets); qui sono mantenuti i collegamenti rapidi su arXiv:

- **Framework di simulazione parallela GPU** (approfondimenti in [Simulazione e strumenti](./tools#physics-and-gpu-sim) e [Cap. 6](/docs/foundations/simulation/gpu-simulators-and-world-models)):
  - **MuJoCo Playground**: [arXiv:2502.08844](https://arxiv.org/abs/2502.08844) (raccolta pronta all'uso di ambienti di apprendimento robotico paralleli su GPU)
  - **Isaac Lab**: [arXiv:2511.04831](https://arxiv.org/abs/2511.04831) (framework modulare di robot learning multimodale con backend PhysX / OvPhysX / Newton)
- **Dataset reali su larga scala** (dettagli in [Dataset · Dati di robot reali](./datasets#real-robot-data)):
  - **Open X-Embodiment**: [arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · **DROID**: [arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · **BridgeData V2**: [arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · **AgiBot World Colosseo**: [arXiv:2503.06669](https://arxiv.org/abs/2503.06669)
- **Benchmark di valutazione di nuova generazione** (dettagli in [Dataset · Benchmark di nuova generazione](./datasets#next-gen-benchmarks)):
  - **VLA-Arena**: [arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · **LIBERO-Plus**: [arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · **LIBERO-PRO**: [arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · **RoboCasa365**: [arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · **RoboTwin 2.0**: [arXiv:2506.18088](https://arxiv.org/abs/2506.18088)

Aggiornamento e verifica delle fonti: 2026-12-29.
