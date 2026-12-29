---
title: "Dataset di IA incarnata"
description: "Dataset di robot reali su larga scala (Open X-Embodiment, DROID, BridgeData V2, AgiBot World), suite classica LIBERO e posizionamento protocollare dei benchmark di nuova generazione 2025–2026."
sidebar_position: 11
displayed_sidebar: introductionSidebar
---

# Dataset di IA incarnata

Questa pagina raccoglie i dati di dimostrazione reale e i benchmark di simulazione utilizzabili per addestrare e valutare politiche robotiche. Prima di scegliere una sorgente dati, verifica il corpo robotico, le viste osservative, la semantica delle azioni e la frequenza di controllo per assicurarti che siano coerenti con il tuo obiettivo di pre-addestramento, fine-tuning o valutazione di regressione. Qui sono riportati esclusivamente link ufficiali primari e struttura dei protocolli, **senza incollare numeri di tasso di successo provenienti da classifiche esterne non riprodotte in questo repository**.

## Dati di robot reali \{#real-robot-data}

### Open X-Embodiment (OXE) \{#open-x-embodiment}

Raccoglie traiettorie di manipolazione reale provenienti da numerose istituzioni e piattaforme robotiche in un'organizzazione standardizzata dei dati; è il punto di partenza classico per studiare il data mixing tra corpi robotici diversi e le leggi di scala delle politiche generaliste.

- Tipo di dati: traiettorie reali eterogenee di manipolazione; osservazioni, spazio delle azioni e campi linguistici variano sensibilmente tra sottoinsiemi.
- Accesso: [arXiv:2310.08864](https://arxiv.org/abs/2310.08864) · [Homepage ufficiale e catalogo dei dati](https://robotics-transformer-x.github.io/).
- Cosa verificare prima dell'uso: semantica di controllo di ogni sottoinsieme (assoluta/incrementale, posizione/velocità), frequenza di campionamento, dimensione e licenze indipendenti; il co-addestramento sull'intero dataset con modelli di piccola capacità può introdurre trasferimento negativo.
- Nel sito: [Cap. 4: Dati Open X e trasferimento tra corpi robotici diversi](/docs/foundations/vla/openx_data_scaling) · [Cap. 16: Video umani e dati tra corpi robotici diversi](/docs/foundations/vla/human-video-and-cross-embodiment-data).

### DROID \{#droid}

Progetto di raccolta distribuita su larga scala in ambienti reali domestici e da tavolo non strutturati ("in-the-wild"), progettato per coprire un'ampia varietà di scene, inquadrature e disturbi ambientali autentici.

- Tipo di dati: traiettorie distribuite di manipolazione su braccio robotico reale con immagini multi-vista, stato propriocettivo e annotazioni linguistiche del compito.
- Accesso: [arXiv:2403.12945](https://arxiv.org/abs/2403.12945) · [Homepage ufficiale](https://droid-dataset.github.io/) · [Codice piattaforma su GitHub](https://github.com/droid-dataset/droid).
- Cosa verificare prima dell'uso: modalità di campionamento e controllo e partizioni dei sottoinsiemi, calcolando separatamente le statistiche di normalizzazione quando si combina con altre sorgenti (il Capitolo 5 documenta l'esperienza ingegneristica di OpenVLA nella regolazione del peso di DROID nella fase finale).
- Nel sito: [Cap. 5: Riproduzione e scelte ingegneristiche di OpenVLA](/docs/foundations/vla/openvla_engineering).

### BridgeData V2 \{#bridgedata-v2}

Dataset di manipolazione multi-compito costruito attorno a bracci da tavolo a basso costo, ampiamente impiegato per studi sulla generalizzazione tra compiti, ablazioni e selezione iniziale delle ricette architetturali VLA.

- Tipo di dati: dimostrazioni reali da tavolo a singolo braccio su dimensioni di generalizzazione visiva, motoria, fisica, semantica e di grounding linguistico.
- Accesso: [arXiv:2308.12952](https://arxiv.org/abs/2308.12952) · [Homepage ufficiale](https://rail-berkeley.github.io/bridgedata/) · [`rail-berkeley/bridge_data_v2`](https://github.com/rail-berkeley/bridge_data_v2).
- Cosa verificare prima dell'uso: formato dei dati grezzi, convenzioni sui punti di vista delle telecamere e scomposizione dei compiti di valutazione (alcuni protocolli distinguono tra successo completo e parziale).
- Nel sito: [Cap. 5: Riproduzione e scelte ingegneristiche di OpenVLA](/docs/foundations/vla/openvla_engineering).

### AgiBot World (Colosseo) \{#agibot-world}

In contrasto con l'aggregazione eterogenea non uniforme, AgiBot World rappresenta una piattaforma dati reale su larghissima scala basata su "hardware omogeneo + controllo qualità standardizzato", pensata per pre-addestrare politiche embodied generali su lungo orizzonte, cooperazione bimanuale e scenari multipli.

- Tipo di dati: traiettorie reali su larga scala con risorse associate di digital twin e challenge (dataset pubblici ospitati nello spazio Hugging Face dell'organizzazione).
- Accesso: [arXiv:2503.06669](https://arxiv.org/abs/2503.06669) · [Homepage ufficiale](https://agibot-world.com/) · [`OpenDriveLab/AgiBot-World`](https://github.com/OpenDriveLab/AgiBot-World) · [Pagina Hugging Face](https://huggingface.co/agibot-world) (ad esempio [`AgiBotWorld-Beta`](https://huggingface.co/datasets/agibot-world/AgiBotWorld-Beta)).
- Cosa verificare prima dell'uso: data card, dimensioni di download e clausole di licenza delle singole release (Alpha / Beta / rilasci successivi), nonché i confini di trasferimento tra corpi robotici diversi (il passaggio da piattaforma omogenea a bracci eterogenei richiede comunque adattatori e post-addestramento sul dominio target).
- Nel sito: [Cap. 16: Trasferimento da video umani e dati reali su larghissima scala](/docs/foundations/vla/human-video-and-cross-embodiment-data).

## Dati di simulazione e benchmark \{#simulation-benchmarks}

### LIBERO \{#libero}

Benchmark classico di manipolazione incentrato sull'apprendimento continuo e sul trasferimento di conoscenze, dotato di ambienti simulati, suite di compiti e dimostrazioni: resta un punto di partenza pratico per verificare la connettività di base delle pipeline di imitation learning e VLA.

- Tipo di dati: compiti simulati da tavolo e traiettorie dimostrate (incluse le suite classiche spatial, object, goal e long-horizon).
- Accesso: [codice ufficiale, download dei dati e descrizione dei compiti](https://github.com/Lifelong-Robot-Learning/LIBERO).
- Cosa verificare prima dell'uso: versione delle suite, partizioni train/test e configurazione delle osservazioni; le suite classiche mostrano oggi rischi di saturazione e memorizzazione delle traiettorie, quindi selezioni e rilasci formali vanno affiancati ai benchmark diagnostici di nuova generazione descritti sotto.
- Nel sito: [π₀.₅ + RECAP: riproduzione end-to-end su compiti LIBERO a lungo orizzonte (attualmente in cinese)](/docs/practices/vla/recap) · [Confronto tra benchmark classici](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks).

## Benchmark di nuova generazione \{#next-gen-benchmarks}

Per superare i limiti dei benchmark classici in-distribution — saturazione, memorizzazione cieca delle coordinate, assenza di quantificazione del costo di sicurezza e copertura ristretta a un solo corpo robotico — tra il 2025 e il 2026 la comunità ha sviluppato cinque suite complementari. La tabella seguente riassume esclusivamente le **dimensioni ufficiali di protocollo e posizionamento strutturale** (analisi approfondita e modello YAML sono in [Data flywheel embodied e panorama dei benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder#next-gen-benchmarks)):

<div className="wide-table">

| Benchmark | Fonti primarie (articolo / repository) | Lacuna coperta | Struttura principale / dimensioni di protocollo (specifica ufficiale) | Regole anti-confronto improprio |
| :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [arXiv:2512.22539](https://arxiv.org/abs/2512.22539) · [`PKU-Alignment/VLA-Arena`](https://github.com/PKU-Alignment/VLA-Arena) · [Homepage](https://vla-arena.github.io/) | **Costo di sicurezza e limiti di capacità** | 4 dimensioni (Safety / Distractor / Extrapolation / Long Horizon), 11 suite, 170 compiti; tre assi ortogonali `L0–L2`, `W0–W4`, `V0–V4`; doppia metrica **SR + costo cumulativo di sicurezza (CC)** | Non confrontare punteggi ottenuti con addestramento misto `L1`/`L2` contro protocolli di estrapolazione addestrati solo su `L0`; nella suite Safety non riportare il solo SR nascondendo il CC |
| **LIBERO-Plus** | [arXiv:2510.13626](https://arxiv.org/abs/2510.13626) · [`sylvestf/LIBERO-plus`](https://github.com/sylvestf/LIBERO-plus) · [Homepage](https://sylvestf.github.io/LIBERO-plus/) | **Stress test su perturbazioni percettive e fisiche** | Estende LIBERO a **10.030** compiti; copre **7 dimensioni di perturbazione / 21 fattori fini** (layout, vista, posa iniziale, linguaggio, illuminazione, sfondo, rumore dei sensori) con livelli `L1–L5` | Vietato reimmettere il set di valutazione perturbato nel training spacciandolo per generalizzazione zero-shot; verificare la sonda di degenerazione per ignoranza del linguaggio |
| **LIBERO-PRO** | [arXiv:2510.03827](https://arxiv.org/abs/2510.03827) · [`Zxy-MLlab/LIBERO-PRO`](https://github.com/Zxy-MLlab/LIBERO-PRO) | **Audit anti-memorizzazione ed equità** | Complementare a LIBERO-Plus; fornisce suite di perturbazione `.bddl` / `.init` (come `libero_*_swap`) che scompongono la memorizzazione lungo **5 assi** (aspetto oggetto, scambio posizioni, parafrasi semantica, logica del compito, sostituzione ambiente) | Consigliato in coppia con LIBERO-Plus per separare la "fragilità alle perturbazioni continue" dalla "memorizzazione di coordinate e template" |
| **RoboCasa365** | [arXiv:2603.04356](https://arxiv.org/abs/2603.04356) · [`robocasa/robocasa`](https://github.com/robocasa/robocasa) · [Documentazione](https://robocasa.ai/) | **Manipolazione mobile domestica su larga scala e lungo orizzonte** | **65 compiti atomici + 300 compiti composti**, **2.500** cucine, **3.200+** asset, **2.200+ ore** di dati; definisce tre protocolli: pre-addestramento, dominio target (`Atomic-Seen` / `Composite-Seen` / `Composite-Unseen`) e apprendimento continuo | Non aggregare i tre gruppi target in una sola media grezza nascondendo i limiti su `Composite-Unseen`; verificare l'isolamento dei layout di scena |
| **RoboTwin 2.0** | [arXiv:2506.18088](https://arxiv.org/abs/2506.18088) · [`RoboTwin-Platform/RoboTwin`](https://github.com/RoboTwin-Platform/RoboTwin) · [Homepage](https://robotwin-platform.github.io/) | **Cooperazione bimanuale e Sim2Real con forte randomizzazione** | Basato su SAPIEN; **50** compiti bimanuali, `RoboTwin-OD` con **731** oggetti / **147** categorie, **5** corpi robotici bimanuali; **5 assi di randomizzazione di dominio** e doppia traccia **`demo_clean` vs `demo_randomized`** | Non mescolare risultati 1.0 e 2.0 nella stessa tabella ed evitare di confondere i punteggi `demo_clean` con `demo_randomized` |

</div>

In ogni salvataggio di valutazione è consigliabile archiviare contestualmente il [modello di rapporto di valutazione riproducibile e anti-leakage](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template), fissando commit del benchmark, traccia del protocollo, elenco dei semi, costo di sicurezza e contratto osservazioni/azioni.

## Cosa verificare nella documentazione dei dati \{#reading-dataset-docs}

| Aspetto | Cosa confermare |
| :--- | :--- |
| Corpo robotico e compito | Singolo braccio, bimanuale, manipolazione mobile o umanoide; presa, composizione a lungo orizzonte o evitamento ostacoli sotto disturbo |
| Osservazioni | Viste delle telecamere, risoluzione delle immagini, stato dei giunti, istruzioni linguistiche e allineamento temporale |
| Azioni | Angoli di giunto o pose dell'effettore, controllo assoluto o incrementale, unità di misura, convenzione di segno della pinza e frequenza di controllo |
| Statistiche e partizioni | Che le statistiche di normalizzazione escludano rigorosamente validation/test; split dei dati, traiettorie duplicate e traccia di protocollo |
| Accesso e utilizzo | Formato (es. `LeRobotDataset` / RLDS), dimensioni, modalità di download o streaming, licenza e requisiti di citazione |

Per studiare l'organizzazione su disco a tre livelli di `LeRobotDataset` e il campionamento a finestra temporale, consulta [Data flywheel embodied §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset) e le [dispense LeRobot (attualmente in cinese)](/docs/practices/robot-arm/data-collection/lerobot-course).

Aggiornamento e verifica delle fonti: 2026-12-29.
