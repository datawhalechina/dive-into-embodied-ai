---
title: "Serie bracci robotici"
description: "Panoramica dei progetti su bracci robotici e manipolazione da tavolo: controllo continuo in MuJoCo e DDPG, apprendimento per imitazione bimanuale con ACT, VLA a lungo orizzonte con π₀.₅ + RECAP, deployment su hardware reale con LeRobot + SO-101, sandbox su sola CPU RUA MCP / ReKep 2D / inviluppo di sicurezza fisico / filtraggio di sicurezza CBF-QP / latenza RUA asincrona / astensione conforme, e sandbox di controllo d'impedenza bimanuale e ripartizione delle forze interne."
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
---

# Serie bracci robotici

Incentrata su bracci robotici e manipolazione bimanuale da tavolo, questa sezione collega tre filoni pratici principali: **simulazione fisica e controllo continuo (MuJoCo + DDPG)**, **apprendimento per imitazione e modelli fondazionali visione-linguaggio-azione (ACT + π₀.₅ RECAP)**, nonché **toolchain open source e deployment su hardware a basso costo (LeRobot + SO-101)**.

## 🗂️ Panoramica dei progetti \{#projects}

| Categoria | Progetto | Descrizione |
| :--- | :--- | :--- |
| Simulazione e controllo continuo | [Primi passi con MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) | Configura il primo ambiente fisico MuJoCo e acquisisci padronanza nel caricamento dei modelli MJCF e nell'interfaccia Python di controllo ad anello chiuso |
| Simulazione e controllo continuo | [Esperimenti di controllo continuo DDPG (3 parti)](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) | Implementa DDPG in un unico file in puro PyTorch per affrontare in sequenza `InvertedPendulum`, l'inseguimento dell'estremità con `Reacher` e la spinta di oggetti con contatto in `Pusher` |
| Apprendimento per imitazione e manipolazione bimanuale | [Addestramento alla manipolazione bimanuale con ACT](/docs/practices/vla/act) | Addestramento a 50k passi sui dati di dimostrazione ALOHA Transfer Cube, previsione a blocchi di azioni (Action Chunking) e valutazione ad anello chiuso su 20 episodi in MuJoCo |
| Verifica nell'area AMD | [Addestramento alla manipolazione bimanuale con ACT｜AMD ROCm](/docs/practices/amd/vla-act) | Addestramento rapido di ACT in BF16 su GPU Radeon, ripresa dai checkpoint, valutazione ad anello chiuso ed esportazione delle riproduzioni |
| Riproduzione VLA a lungo orizzonte | [π₀.₅ + RECAP: riproduzione in LIBERO](/docs/practices/vla/recap) | Basato su OpenPI e 4.096 rollout di LIBERO: addestramento della testa di valore distribuita, annotazione dei vantaggi e fine-tuning della politica ACP (advantage-conditioned policy) |
| Dispense su dati e algoritmi | [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) | Sintesi sistematica dei colli di bottiglia della robotica classica, della struttura dati `LeRobotDataset` e della toolchain end-to-end di apprendimento robotico |
| Deployment su hardware reale | [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | Connettività seriale del braccio robotico SO-101, verifiche di sicurezza per il ritorno a basso rischio alla posizione di home e prima riproduzione di azioni su robot reale |
| RUA ed esecuzione sicura | [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) | Sandbox da tavolo pick-and-place a 20 Hz nella sola libreria standard di Python 3, contratti JSON-RPC 2.0 MCP, barriere di sicurezza rigide, iniezione di 8 classi di guasti e auto-ripristino temporale a doppio fotogramma |
| RUA ed esecuzione sicura | [Sandbox di ottimizzazione a vincoli 2D in stile ReKep](/docs/practices/robot-arm/rekep-constraint-sandbox) | Implementazione nella sola libreria standard Python 3 di attacco rigido 2D `SE(2)`, ottimizzazione multi-start LM smorzata e di percorso anti-tunneling, rifiuto dei conflitti e monitoraggio con backtracking limitato (13 unit test) |
| RUA ed esecuzione sicura | [Sandbox su inviluppo di sicurezza fisico ed energia d'urto](/docs/practices/robot-arm/safety-envelope-sandbox) | Implementazione nella sola libreria standard Python 3 di inviluppo di sicurezza fisico a 100 Hz (inversione in forma chiusa SSM, forza/pressione d'urto a due corpi e schiacciamento, inerzia riflessa, violazione decelerazione e ripristino rigoroso E-stop, 16 unit test) |
| RUA ed esecuzione sicura | [Sandbox di filtraggio di sicurezza CBF-QP in tempo reale](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | Implementazione nella sola libreria standard Python 3 di filtraggio CBF-QP a 100 Hz su punto materiale 2D (proiezione in forma chiusa a singolo vincolo, KKT esatto 2D a insieme attivo, stallo simmetrico con due ostacoli e `fail-closed` su inammissibilità con deriva/saturazione, 12 unit test) |
| RUA ed esecuzione sicura | [Sandbox di latenza RUA asincrona disaccoppiata Action-Stop](/docs/practices/robot-arm/async-rua-latency-sandbox) | Benchmark didattico sintetico a 100 Hz nella sola libreria standard Python 3: confronto tra blocco seriale, offloading 3D e `QuickSpotter` asincrono sotto quattro livelli $\gamma$, arresto d'emergenza per pericolo improvviso, jitter di coda e scadenza dei frame (12 unit test) |
| RUA ed esecuzione sicura | [Sandbox di calibrazione dell'incertezza con predizione conforme e richiesta attiva di aiuto](/docs/practices/robot-arm/conformal-abstention-sandbox) | Calibrazione sintetica a scelta multipla stile KnowNo e instradamento a tre stati nella sola libreria standard Python 3: rango del quantile esatto con `Decimal`, fallback conservativo $k > n \Rightarrow +\infty$, `FAIL_CLOSED_ABSTAIN` su insieme vuoto senza fallback e ricalibrazione su spostamento di distribuzione (12 unit test) |
| Controllo bimanuale e cedevole | [Sandbox per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox) | Sandbox di trasporto bimanuale a 6-DoF a `500 Hz` nella sola libreria standard Python 3, pseudo-inversa pesata e invarianza `m/mm`, clamping nello spazio nullo e recupero anti-slittamento su cono d'attrito |
| Estensioni ingegneristiche | [Controllo bracci con ROS 2](/docs/practices/robot-arm/ros2-arm-control/placeholder) / [Data flywheel embodied e benchmark di valutazione](/docs/practices/robot-arm/imitation-learning/placeholder) / [Generazione automatica di traiettorie e BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | Catena di controllo su robot reale con `ros2_control` + MoveIt 2, data flywheel LeRobot e cinque benchmark open source, oltre all'espansione di traiettorie con MimicGen / DexMimicGen e alla valutazione domestica a lungo orizzonte con BEHAVIOR-1K |

## 🎬 Dimostrazioni principali \{#demos}

### Apprendimento per imitazione e manipolazione bimanuale / da tavolo VLA \{#vla-demos}

| [![Passaggio bimanuale del cubo con ACT su ALOHA](@site/docs/practices/vla/act/figs/act_50k_success.gif)](/docs/practices/vla/act)<br/>**[ACT · Passaggio bimanuale del cubo su ALOHA](/docs/practices/vla/act)**<br/>Addestramento 50k · Blocchi d'azione da 100 frame · Valutazione su 20 episodi in MuJoCo | [![Manipolazione bimanuale con ACT su AMD ROCm](@site/docs/practices/amd/vla-act/figs/act_rocm_10k_success.gif)](/docs/practices/amd/vla-act)<br/>**[ACT · Manipolazione bimanuale su AMD ROCm](/docs/practices/amd/vla-act)**<br/>Radeon R9700 BF16 · Convergenza rapida a 10k e riproduzione ad anello chiuso | [![Manipolazione a lungo orizzonte con RECAP su LIBERO e curva di valore](@site/docs/practices/vla/recap/videos/state_030_success_value.gif)](/docs/practices/vla/recap)<br/>**[π₀.₅ + RECAP · Manipolazione a lungo orizzonte su LIBERO](/docs/practices/vla/recap)**<br/>Previsione distribuita del valore con OpenPI + fine-tuning condizionato al vantaggio con ACP |
| :---: | :---: | :---: |

### Controllo continuo in MuJoCo e baseline DDPG per bracci robotici \{#ddpg-demos}

| [![Stabilizzazione continua del pendolo con DDPG InvertedPendulum](@site/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5/figs/invertedpendulum-success.gif)](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5)<br/>**[DDPG InvertedPendulum-v5](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5)**<br/>Baseline minima eseguibile Actor-Critic in spazio d'azione continuo | [![Inseguimento del bersaglio con braccio planare 2D DDPG Reacher](@site/docs/practices/robot-arm/ddpg-mujoco/reacher-v5/reacher-success.gif)](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5)<br/>**[DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5)**<br/>Inseguimento in tempo reale di un bersaglio casuale con l'estremità di un braccio planare a 2-DoF | [![Spinta di oggetti con braccio robotico a 7 dimensioni DDPG Pusher](@site/docs/practices/robot-arm/ddpg-mujoco/pusher-v5/figs/pusher-baseline.gif)](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5)<br/>**[DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5)**<br/>Manipolazione di spinta con contatto su braccio a 7-DoF e analisi delle ricompense sparse |
| :---: | :---: | :---: |

### Anteprima della toolchain LeRobot e primi passi su hardware reale \{#lerobot-demos}

| [![Copertina delle dispense del corso LeRobot in cinese](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/banner.webp)](/docs/practices/robot-arm/data-collection/lerobot-course)<br/>**[Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course)**<br/>Riorganizzazione completa in cinese delle Unità 0–2: cinematica, progettazione dei dataset e paradigmi di apprendimento robotico | [![Confronto tra robotica classica e apprendimento robotico](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/classical-vs-robot-learning.webp)](/docs/practices/robot-arm/data-collection/so101-lerobot-real)<br/>**[Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real)**<br/>Dalla verifica della porta seriale e ritorno sicuro alla posizione di home alla riproduzione di traiettorie di base su braccio reale |
| :---: | :---: |

## 🧭 Struttura dei contenuti \{#outline}

### 1. Simulazione MuJoCo e controllo continuo DDPG \{#mujoco-ddpg}

Ideale come primo punto di ingresso per l'apprendimento per rinforzo sui bracci robotici: tutti gli script DDPG sono implementati in un singolo file in puro PyTorch (circa 330 righe), così da poter confrontare riga per riga `ReplayBuffer`, aggiornamento soft della rete target e progettazione del rumore di esplorazione con le formule.

| Parte | Contenuto |
| :--- | :--- |
| [Primi passi con MuJoCo](/docs/practices/robot-arm/mujoco-arm-pick-place) | Installazione di MuJoCo, caricamento di scene MJCF e controllo interattivo in Python con `mujoco.viewer` |
| [DDPG InvertedPendulum-v5](/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5) | Clipping delle azioni continue, bootstrapping dell'obiettivo TD e verifica di convergenza rapida in 20k passi |
| [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) | Controllo in coppia dei giunti del braccio planare 2D, ricompensa sull'errore dell'effettore finale ed esportazione di registrazioni GIF |
| [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) | Spinta di oggetti con contatto su braccio a 7 gradi di libertà, compromessi nelle ricompense multifase e confronto di baseline a 250k passi |

### 2. Apprendimento per imitazione e manipolazione bimanuale / a lungo orizzonte VLA \{#vla-manipulation}

Dalle politiche classiche di Action Chunking con CVAE + Transformer (ACT) all'auto-miglioramento guidato dal valore basato su modelli fondazionali visione-linguaggio-azione (π₀.₅) con RECAP.

| Parte | Contenuto |
| :--- | :--- |
| [Addestramento alla manipolazione bimanuale con ACT (CUDA)](/docs/practices/vla/act) | Caricamento di 50 traiettorie dimostrative umane, Action Chunking a 100 frame, addestramento `bfloat16` e statistiche del tasso di successo su più episodi |
| [Addestramento alla manipolazione bimanuale con ACT (AMD ROCm)](/docs/practices/amd/vla-act) | Lock isolato delle dipendenze ROCm, benchmark del throughput di addestramento BF16 su Radeon R9700, ripresa dai checkpoint ed esportazione video ad anello chiuso |
| [π₀.₅ + RECAP: riproduzione a lungo orizzonte in LIBERO](/docs/practices/vla/recap) | Validazione dati con RLinf, addestramento distribuito della testa di valore, generazione delle etichette di vantaggio, fine-tuning della politica ACP e visualizzazione in tempo reale della curva di valore su LIBERO |

### 3. Ingegneria dei dati con LeRobot e deployment reale su SO-101 \{#real-arm}

Colma l'ultimo miglio tra «comprensione del dataset → padronanza della toolchain → esecuzione sicura sotto tensione su un braccio robotico reale».

| Parte | Contenuto |
| :--- | :--- |
| [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) | Riorganizzazione in cinese delle Unità 0–2 dell'Hugging Face Robotics Course: cinematica di bracci planari, struttura temporale di `LeRobotDataset` ed evoluzione dei metodi guidati dai dati |
| [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | Configurazione dell'ambiente Ubuntu, diagnostica di porta seriale USB e alimentazione, test di sicurezza di ritorno alla posizione di home e checklist di riproduzione delle azioni su robot reale |
| [Controllo di bracci robotici con ROS 2](/docs/practices/robot-arm/ros2-arm-control/placeholder) | Interfaccia hardware `ros2_control`, pianificazione di traiettorie con MoveIt 2 e catena di esecuzione sicura per bracci robotici |
| [Data flywheel embodied e panoramica dei benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder) | Formato e insidie di `LeRobotDataset`, confronto UMI vs teleoperazione leader-follower, ricette di co-addestramento robot reale / simulazione / video umani, confronto incrociato di cinque benchmark open source e checklist contro l'overfitting nella valutazione |
| [Generazione automatica di traiettorie e benchmark domestici a lungo orizzonte](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k) | Espansione dei sottocompiti in $\mathrm{SE}(3)$ con MimicGen, vincoli bimanuali asincroni/di coordinamento/sequenziali con DexMimicGen, BEHAVIOR-1K (OmniGibson / BDDL / Object States) e checklist di audit di qualità su sola CPU |

### 4. Runtime RUA ed esecuzione sicura \{#rua-safety}

Trasforma il blueprint dell'infrastruttura di esecuzione del [Capitolo 2 della teoria RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) in un anello chiuso minimo da tavolo su braccio robotico privo di dipendenze esterne.

| Parte | Contenuto |
| :--- | :--- |
| [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) | Contratti di strumenti MCP JSON-RPC 2.0, coda seriale a scrittore singolo e deduplica idempotente, limitazione di velocità con distanza di frenata, arresto di emergenza con blocco esente da limitazione della frequenza, isolamento `UNKNOWN_STATE` e confronto `naive` vs `harness` su 10 scenari |
| [Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D in stile ReKep](/docs/practices/robot-arm/rekep-constraint-sandbox) | Propagazione con attacco rigido 2D `SE(2)`, tre classi di vincoli scalari e verifica `fail-closed`, jacobiana su insieme attivo con LM smorzato e ottimizzazione anti-tunneling con punto medio di segmento, rifiuto dei conflitti a quattro stati e monitoraggio con backtracking a isteresi e interruttore di budget |
| [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox) | Sandbox didattica su intuizione ISO/TS 15066: forza/pressione d'urto a due corpi e schiacciamento, conversione dell'inerzia riflessa, distanza di separazione protettiva SSM e inversione in forma chiusa, `fail-closed` su età fotogramma scaduta, allarme per violazione decelerazione e ripristino rigoroso `operator_ack is True` (16 unit test) |
| [Sandbox di filtraggio di sicurezza CBF-QP in tempo reale](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | Sandbox didattica CBF-QP a livello di velocità su punto materiale 2D: barriere a disco e bordi della scatola, deriva opzionale e saturazione dell'attuatore, risoluzione in forma chiusa ed esatta 2D KKT a insieme attivo, sensibilità a $\alpha$, rilevamento dello stallo simmetrico con due ostacoli e frenata `fail-closed` su inammissibilità reale (12 unit test) |
| [Sandbox di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione della latenza](/docs/practices/robot-arm/async-rua-latency-sandbox) | Benchmark didattico sintetico a `100 Hz`: confronto tra RUA seriale bloccante, offloading della percezione 3D e disaccoppiamento asincrono con `QuickSpotter` in stile FlashRUA su deriva temporale a quattro livelli $\gamma$, intercettazione di bersagli mobili, arresto di emergenza per pericolo improvviso, picco di jitter di coda della pianificazione lenta e scadenza dei frame sensore, misurando latenza di reazione, superamento e distanza di frenata (12 unit test) |
| [Sandbox di calibrazione dell'incertezza con predizione conforme e richiesta attiva di aiuto (stile KnowNo)](/docs/practices/robot-arm/conformal-abstention-sandbox) | Simulazione didattica su distribuzione sintetica a scelta multipla: punteggio di non conformità minimo su più risposte ammissibili, rango del quantile esatto con `Decimal`, fallback conservativo $k > n \Rightarrow +\infty$, `FAIL_CLOSED_ABSTAIN` su insieme vuoto senza fallback ad `argmax`, confronto con `greedy_argmax` / soglia fissa e ricalibrazione su spostamento di distribuzione (12 unit test) |

### 5. Controllo bimanuale e cedevole \{#bimanual-impedance}

Trasforma la [meccanica a catena chiusa del Capitolo 15 VLA](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) e il [6. Controllo d'impedenza e controllo di forza](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox) in una sandbox di simulazione per il trasporto bimanuale a 6-DoF priva di dipendenze esterne.

| Parte | Contenuto |
| :--- | :--- |
| [Sandbox di simulazione per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox) | Dualità della matrice di presa e conservazione della potenza, pseudo-inversa destra pesata con lunghezza caratteristica e invarianza di scala `m/mm`, clamping di sicurezza della forza interna nello spazio nullo, contatto unilaterale e slittamento sul cono d'attrito statico di Coulomb, recupero anti-slittamento con aumento adattivo della pressione e 11 unit test deterministici |
