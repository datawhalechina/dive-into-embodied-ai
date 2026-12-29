---
title: "Manipolazione mobile"
sidebar_position: 1
displayed_sidebar: practicesMobileManipulationSidebar
description: "Panoramica sulla manipolazione mobile: dall'intera catena composta da mappatura e navigazione autonoma (SLAM + Nav2), navigazione visione-linguaggio (VLN), cinematica accoppiata navigazione-manipolazione a corpo intero, orchestrazione di compiti a lungo orizzonte con RUA e gate di sicurezza deterministici."
---

# Manipolazione mobile

Lo spazio di lavoro di un braccio robotico a base fissa è confinato a un piano di lavoro intorno al punto di fissaggio, mentre una piattaforma puramente mobile o un robot su gambe può solo modificare la propria posa senza trasformare attivamente il mondo fisico. La **manipolazione mobile** unisce il «raggiungere l'area bersaglio» e l'«interagire fisicamente in modo controllato con l'ambiente», rappresentando la modalità applicativa centrale per robotica di servizio domestica, logistica di magazzino, ispezione di laboratorio e robot umanoidi generalisti.

Tuttavia, la manipolazione mobile non consiste affatto nel «concatenare in sequenza uno script di navigazione e uno script di presa». È un tipico **problema di ingegneria di sistema fortemente accoppiato**: gli errori di localizzazione della base mobile si amplificano direttamente lungo la catena estrinseca fino all'errore di presa dell'effettore finale; l'accoppiamento inerziale tra base e braccio, lo spostamento del baricentro e la variazione dell'inviluppo di ingombro incidono direttamente sulla stabilità in partenza e arresto; i compiti a lungo orizzonte tra più stanze affrontano al contempo osservabilità parziale, contatti fisici non idempotenti e il conflitto tra scale temporali del ragionamento semantico lento e del controllo ad anello chiuso veloce. Questa pagina panoramica collega navigazione autonoma, navigazione visione-linguaggio (VLN), manipolazione coordinata, controllo accoppiato a corpo intero e orchestrazione a lungo orizzonte con l'agente per l'uso di robot (RUA), offrendo una vista architetturale unificata e punti di accesso per lo studio.

## 1. Panorama tecnologico: evoluzione delle capacità su quattro livelli \{#architecture}

```mermaid
flowchart TB
    L1["L1 Mappatura geometrica e navigazione autonoma: SLAM Toolbox · AMCL · Costmap · Nav2"]
    L2["L2 Navigazione visione-linguaggio (VLN): mappa semantica · grounding a vocabolario aperto · esplorazione tra stanze VLM / SmolVLA"]
    L3["L3 Avvicinamento e presa coordinata: mappa di raggiungibilità inversa (IRM) · visual servoing locale · MoveIt 2 / ACT / VLA"]
    L4["L4 Controllo a corpo intero e orchestrazione RUA a lungo orizzonte: Whole-Body IK / MPC / RL · harness robotico deterministico · verificatore temporale"]
    SAFE["Livello inferiore di sicurezza e limiti real-time: gate età fotogramma/residuo · coda seriale a singolo scrittore · impedenza/limite velocità · E-stop senza throttling / STO"]

    L1 -->|"map → odom → base_link e percorso sicuro"| L2
    L2 -->|"Localizzazione semantica del bersaglio e area candidata di avvicinamento"| L3
    L3 -->|"Posa di stazionamento raggiungibile, presa e ripiegamento del braccio"| L4
    L4 -.->|"Sotto-obiettivi a lungo orizzonte e ripianificazione da anomalie"| L2
    SAFE -.->|"Vincoli rigidi strato per strato e verifica con prove indipendenti"| L1
    SAFE -.->|"Vincoli rigidi strato per strato e verifica con prove indipendenti"| L3
    SAFE -.->|"Vincoli rigidi strato per strato e verifica con prove indipendenti"| L4
```

| Livello di capacità | Ingresso principale → Uscita | Contraddizione centrale risolta |
| :--- | :--- | :--- |
| **L1 Mappatura geometrica e navigazione autonoma** | LiDAR / profondità / IMU / odometria su ruote → `map → odom → base_link` e `/cmd_vel` | Spostarsi dal punto A al punto B in modo stabile e senza collisioni in presenza di ostacoli dinamici e deriva |
| **L2 Navigazione visione-linguaggio (VLN)** | Istruzioni in linguaggio naturale + visione di bordo → frontiere semantiche / waypoint o token di abilità motorie ad alto livello | Comprendere obiettivi a vocabolario aperto, relazioni spaziali e istruzioni lunghe, completando ricerca e avvicinamento in aree sconosciute o non viste |
| **L3 Avvicinamento e presa coordinata** | Posa 3D del bersaglio + Costmap + visione da polso/testa → posa di stazionamento, traiettoria di presa e postura di trasporto | Assorbire i residui della localizzazione globale, evitare urti contro il tavolo o singolarità ed eseguire in modo robusto presa, autoverifica e ripiegamento del braccio |
| **L4 Controllo a corpo intero e orchestrazione RUA** | Obiettivi di compito multifase + osservazioni non privilegiate su finestra scorrevole → comandi coordinati a corpo intero e stato verificabile del compito | Bilanciare la coordinazione dinamica durante il movimento con la verifica contrattuale, l'esecuzione idempotente e il ripristino dai guasti sotto inferenza lenta |

## 2. Indice delle sezioni pratiche nel sito \{#topics}

Questo percorso è composto da tre moduli pratici progressivi e si collega direttamente ai moduli del sito su controllo, percezione, VLA, harness su quadrupede e sandbox RUA:

| Fase | Sezione pratica | Contenuti principali e aspetti ingegneristici | Teoria correlata / Accessi trasversali |
| :--- | :--- | :--- | :--- |
| 1 | [Mappatura e navigazione autonoma (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (attualmente in cinese) | Mappatura con SLAM Toolbox, localizzazione AMCL, Costmap a tre strati, controllori Nav2 (RPP / DWB / MPPI) e checklist diagnostica ad alta frequenza | [Introduzione a ROS 2](/docs/foundations/robotics-and-ros2/intro) · [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) · [Principi del controllore MPC](/docs/foundations/controllers/mpc) (attualmente in cinese) |
| 2 | [Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) (attualmente in cinese) | Formulazione ObjectNav / VLN-CE, metriche SR / SPL / NE / OSR, confronto tra navigazione semantica VLM gerarchica e politiche VLA end-to-end o leggermente gerarchiche | [Ingegneria dati VLA con Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese; prerequisito di riproduzione 10 GB VRAM) · [Introduzione ai VLM](/docs/foundations/vlm/intro) · [Introduzione ai VLA](/docs/foundations/vla/vla-intro) |
| 3 | [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese) | Pianificazione della posa di stazionamento tramite mappa di raggiungibilità inversa (IRM), confronto tra schema disaccoppiato gerarchico e coordinamento a corpo intero, allineamento estrinseco end-to-end, ripiegamento del braccio in postura sicura e rami di anomalia della macchina a stati | [Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese) · [Manipolazione bimanuale con ACT](/docs/practices/vla/act) (attualmente in cinese) · [π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese) · [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) |

## 3. Accoppiamento navigazione-manipolazione a corpo intero \{#whole-body-coupling}

Quando la manipolazione mobile entra nella fase dei vincoli fisici reali — «raggiungere il bersaglio, afferrarlo saldamente e muoversi con continuità» — base mobile e braccio robotico non sono più due sottosistemi indipendenti: traslazione e imbardata della base modificano direttamente la posa dell'effettore finale, l'estensione del braccio altera l'inviluppo di ingombro complessivo e la posizione del centro di massa, mentre le forze di reazione del contatto si trasmettono indietro lungo la catena cinematica fino alla base e alle ruote o ai piedi.

### 3.1 Confronto qualitativo tra tre paradigmi di controllo \{#control-paradigms}

| Paradigma di controllo | Modalità di accoppiamento decisione-azione | Vantaggi principali | Limiti principali e costi ingegneristici | Scenari applicativi tipici | Accessi correlati nel sito |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Disaccoppiato gerarchico (Navigate → Dock → Manipulate)** | Separazione sequenziale: arrivo e arresto della base con Nav2/VLN → rilocalizzazione visiva locale → presa tramite MoveIt 2 o politica di manipolazione | Ingegneristicamente robusto, superficie di guasto ben isolata, moduli testabili e sottoponibili a regressione separatamente, riuso diretto di stack maturi di navigazione e manipolazione da tavolo | Movimenti discontinui; soggetto a stalli in compiti che richiedono coordinazione continua come apertura di porte, estrazione di cassetti, spinta di carrelli o trascinamento su piani lunghi | Primo anello chiuso di manipolazione mobile, pick-and-place a posizioni fisse, validazione rapida in laboratorio | [Modulo di manipolazione coordinata](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese) · [ACT](/docs/practices/vla/act) (attualmente in cinese) |
| **Ottimizzazione a corpo intero (Whole-Body IK / MPC / QP)** | Unifica velocità della base e velocità/coppie dei giunti del braccio in un singolo modello jacobiano, programmazione quadratica (QP) o MPC a orizzonte mobile, imponendo esplicitamente limiti di giunto, collisione e stabilità | Sfrutta dinamicamente la base per estendere l'area raggiungibile del braccio, allontanarsi dalle singolarità e coordinare in modo fluido le accelerazioni; vincoli verificabili e tarabili esplicitamente | Dipende da modelli cinematici/dinamici e calibrazioni estrinseche accurate; costo computazionale più elevato per risoluzione online, campi di distanza di collisione e taratura dei parametri | Manipolazione di corpi articolati come porte e cassetti, allungamento in spazi stretti con evitamento ostacoli, presa o trascinamento in movimento | [Principi MPC](/docs/foundations/controllers/mpc) (attualmente in cinese) · [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) (attualmente in cinese) |
| **Politica congiunta (Whole-Body RL / VLA)** | Politiche apprese end-to-end o gerarchiche che generano congiuntamente moto della base e obiettivi del braccio (oppure azioni latenti a bassa frequenza decodificate da un controllore a corpo intero ad alta frequenza) | Fa emergere una coordinazione naturale in presenza di contatti complessi, disturbi non modellati ed equilibrio ad alti gradi di libertà, riducendo le regole manuali di cambio stato | Alta dimensionalità di stato e azione, elevato costo di addestramento e verifica dell'inviluppo di sicurezza, minore interpretabilità; richiede di norma grandi volumi di dati sim/reali e gusci di sicurezza | Manipolazione mobile su robot su gambe o umanoidi sotto forti disturbi, generalizzazione multi-abilità in mondo aperto (spesso in schema gerarchico con controllo a corpo intero ad alta frequenza) | [Estensioni WBC GR00T su Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (attualmente in cinese) · [Introduzione ai VLA](/docs/foundations/vla/vla-intro) |

**Indicazione di evoluzione ingegneristica**: partendo da zero nella manipolazione mobile, conviene prima chiudere l'anello **disaccoppiato gerarchico + visual servoing locale** per validare la catena estrinseca e la macchina a stati, introducendo poi Whole-Body IK/QP/MPC per i sotto-compiti di apertura porte, trazione o coordinazione continua; sulle piattaforme ad alti gradi di libertà su gambe o umanoidi si può adottare ulteriormente lo schema gerarchico «VLA superiore a bassa frequenza per l'intento + controllo a corpo intero (WBC) inferiore ad alta frequenza per l'equilibrio» (si veda l'analisi di GR00T WBC / SONIC in [Estensioni di controllo a corpo intero per Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions), attualmente in cinese).

### 3.2 Formulazione della cinematica differenziale a corpo intero e definizione dei simboli \{#diff-kinematics}

Per una base mobile planare che trasporta un braccio robotico a $n_a$ gradi di libertà (DoF), si assuma la configurazione generalizzata $\mathbf{q} = [\mathbf{q}_b^\top,\, \mathbf{q}_a^\top]^\top \in \mathbb{R}^{n_b + n_a}$. Esprimendo il twist a sei dimensioni dell'effettore finale (velocità lineare e angolare) $\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top,\, \boldsymbol{\omega}_{ee}^\top]^\top \in \mathbb{R}^6$ in un sistema di riferimento comune (ad esempio `map` oppure `odom`), la **relazione di accoppiamento cinematico differenziale a corpo intero** tra base e braccio è:

$$
\begin{equation}\label{eq:mm-diff-kinematics}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_b(\mathbf{q}) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix}
= \mathbf{J}_b(\mathbf{q})\,\boldsymbol{\nu}_b + \mathbf{J}_a(\mathbf{q})\,\dot{\mathbf{q}}_a,
\qquad
\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}(\mathbf{q}_b)
\end{equation}
$$

In essa, il jacobiano di corpo rigido $\mathbf{J}_{\text{base}}(\mathbf{q})$ dalle velocità generalizzate della base planare al twist dell'effettore nel sistema di riferimento e la matrice dei vincoli cinematici della base $\mathbf{S}(\mathbf{q}_b)$ (tale che $\dot{\mathbf{q}}_b = \mathbf{S}(\mathbf{q}_b)\boldsymbol{\nu}_b$) valgono esplicitamente:

$$
\mathbf{J}_{\text{base}}(\mathbf{q}) =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{omni}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix},
\qquad
\mathbf{S}_{\text{diff}}(\mathbf{q}_b) =
\begin{bmatrix}
\cos\theta_b & 0 \\
\sin\theta_b & 0 \\
0 & 1
\end{bmatrix}
$$

Il sotto-jacobiano del braccio deve essere ruotato dal sistema `arm_base` allo stesso sistema di riferimento di $\dot{\mathbf{x}}_{ee}$: $\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}},\, \mathbf{R}_{\text{arm}}^{\text{map}}\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ (dove $\mathbf{R}_{\text{arm}}^{\text{map}} = \mathbf{R}_{\text{base}}^{\text{map}}(\theta_b)\,\mathbf{R}_{\text{arm}}^{\text{base}}$ trasforma i vettori da `arm_base` a `map`).

I simboli dell'equazione $\eqref{eq:mm-diff-kinematics}$ sono definiti come segue:

| Simbolo | Dimensione / Unità | Significato fisico |
| :--- | :--- | :--- |
| $\mathbf{q} = [\mathbf{q}_b^\top, \mathbf{q}_a^\top]^\top$ | $\mathbb{R}^{n_b + n_a}$ | Configurazione generalizzata a corpo intero: $\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ è la posa della base nel sistema di riferimento ($n_b = 3$, `m / m / rad`), $\mathbf{q}_a$ sono le coordinate di giunto del braccio (`rad` o `m`) |
| $n_a,\; m_b$ | Scalari (interi positivi) | Numero di giunti indipendenti del braccio $n_a$ e numero di gradi di libertà di velocità controllabili della base $m_b$ ($m_b = 3$ per base omnidirezionale, $m_b = 2$ per base differenziale anolonoma) |
| $\dot{\mathbf{x}}_{ee} = [\mathbf{v}_{ee}^\top, \boldsymbol{\omega}_{ee}^\top]^\top$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | Velocità lineare $\mathbf{v}_{ee}$ e velocità angolare $\boldsymbol{\omega}_{ee}$ dell'effettore finale nel sistema di riferimento comune |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | Vettore delle velocità indipendenti degli attuatori a corpo intero |
| $\boldsymbol{\nu}_b$ | $\mathbb{R}^{m_b}$ (`m/s`, `rad/s`) | Comando di velocità della base nel sistema corpo: $[v_x, v_y, \omega_z]^\top$ per base omnidirezionale, $[v_x, \omega_z]^\top$ per base differenziale |
| $\dot{\mathbf{q}}_a$ | $\mathbb{R}^{n_a}$ (`rad/s` o `m/s`) | Vettore delle velocità di giunto del braccio robotico |
| $\mathbf{J}_{\text{wb}}(\mathbf{q})$ | $\mathbb{R}^{6 \times (m_b + n_a)}$ | Matrice jacobiana a corpo intero nello spazio dei compiti, che concatena i contributi di base e braccio al twist dell'effettore |
| $\mathbf{J}_{\text{base}}(\mathbf{q})$ | $\mathbb{R}^{6 \times 3}$ | Mappa geometrica rigida dalla velocità generalizzata planare $\dot{\mathbf{q}}_b$ al twist dell'effettore; $(x_{ee} - x_b,\, y_{ee} - y_b)$ è il braccio di leva orizzontale dall'origine della base all'effettore |
| $\mathbf{S}(\mathbf{q}_b)$ | $\mathbb{R}^{3 \times m_b}$ | Matrice dei vincoli cinematici della base: $\mathbf{S}_{\text{omni}}$ per base omnidirezionale, $\mathbf{S}_{\text{diff}}$ per base differenziale anolonoma (soddisfa intrinsecamente il vincolo di slittamento laterale nullo $-\dot{x}_b\sin\theta_b + \dot{y}_b\cos\theta_b = 0$) |
| $\mathbf{J}_b(\mathbf{q}),\; \mathbf{J}_a(\mathbf{q})$ | $\mathbb{R}^{6 \times m_b},\; \mathbb{R}^{6 \times n_a}$ | Jacobiano equivalente della base $\mathbf{J}_b = \mathbf{J}_{\text{base}}\mathbf{S}$ e jacobiano del braccio $\mathbf{J}_a$ nel sistema di riferimento |
| $\mathbf{R}_{\text{arm}}^{\text{map}},\; {}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathrm{SO}(3),\; \mathbb{R}^{6 \times n_a}$ | Matrice di rotazione da `arm_base` al sistema di riferimento e jacobiano di base del braccio calcolato in `arm_base` |

**Intuizione per l'allocazione della ridondanza (minimi quadrati smorzati pesati e QP)**: poiché $m_b + n_a > 6$, l'equazione $\eqref{eq:mm-diff-kinematics}$ ammette in genere soluzioni ridondanti. In ingegneria, introducendo una matrice diagonale definita positiva dei pesi $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ e un coefficiente di smorzamento $\lambda > 0$ per minimizzare $\frac{1}{2}\|\dot{\mathbf{x}}_{ee}^{\text{des}} - \mathbf{J}_{\text{wb}}\boldsymbol{\xi}\|_2^2 + \frac{\lambda^2}{2}\boldsymbol{\xi}^\top \mathbf{W}\boldsymbol{\xi}$, si ottiene la soluzione ai minimi quadrati smorzati pesati:

$$
\boldsymbol{\xi} = \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1}\dot{\mathbf{x}}_{ee}^{\text{des}}
$$

Quando il bersaglio rientra nella zona di lavoro confortevole del braccio, si aumenta $\mathbf{W}_b$ (privilegiando il movimento del braccio leggero rispetto alla base pesante); quando il braccio si avvicina ai limiti di giunto o a configurazioni singolari, si riduce $\mathbf{W}_b$ (introducendo in modo fluido la compensazione della base). I controllori reali di produzione riscrivono di norma tale obiettivo come **QP**, proteggendo con vincoli rigidi l'inviluppo di velocità della base, i limiti di giunto, l'auto-collisione e il margine anti-ribaltamento dell'intero robot.

### 3.3 Catena delle coordinate estrinseche e allineamento temporale \{#extrinsic-chain}

La manipolazione mobile deve collegare localizzazione, percezione e manipolazione lungo un'unica catena di coordinate coerente sia geometricamente sia temporalmente:

```text
Catena logica di calibrazione e anello chiuso di percezione:
map → odom → base_link → camera → arm_base → end_effector
```

Seguendo la convenzione delle trasformazioni omogenee del tutorial (pedice per il sistema sorgente, apice per il sistema destinazione, coerente con il [Capitolo 2 RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety)), la posa globale dell'effettore finale e la posa del bersaglio rispetto alla base del braccio risultano:

$$
\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{odom}}^{\text{map}}\,\mathbf{T}_{\text{base}}^{\text{odom}}\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a),
\qquad
\mathbf{T}_{\text{obj}}^{\text{arm}} = \bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\bigr)^{-1}\mathbf{T}_{\text{cam}}^{\text{base}}\,\mathbf{T}_{\text{obj}}^{\text{cam}}
$$

> **Promemoria sulla topologia ad albero a singolo genitore in TF**: in ROS 2 `tf2` ogni sistema di riferimento può avere un solo nodo padre; pertanto la catena logica di calibrazione `map → odom → base_link → camera → arm_base → end_effector` riflette l'**ordine di propagazione degli errori e di calibrazione congiunta**. Nell'albero `tf2` effettivo, `base_link` aggancia di solito separatamente il ramo della telecamera su testa/telaio `base_link → camera` e il ramo del braccio `base_link → arm_base → ... → end_effector` (con l'ulteriore ramo `end_effector → wrist_camera` se è presente una telecamera hand-eye sul polso).

Due regole fondamentali sulla propagazione degli errori:
1. **L'errore angolare estrinseco si amplifica linearmente con la distanza**: come mostrato in [Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection) (attualmente in cinese), un errore fisso di imbardata estrinseca $\delta$ provoca alla distanza $d$ uno scostamento laterale pari circa a $d\tan\delta$; occorre quindi calibrare e verificare congiuntamente su distanze vicine, medie e lunghe.
2. **È vietato ignorare gli sfasamenti temporali tra frequenze diverse**: durante il moto della base, anche un ritardo fisso di poche decine di millisecondi tra telecamera ed encoder di odometria o giunto «trascina e distorce» la posizione del bersaglio nel sistema mondo (si veda [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation), attualmente in cinese). Tutte le osservazioni devono conservare il timestamp di acquisizione originale `t_stamp` ed eseguire il lookup interpolato in `tf2` a quell'istante esatto.

### 3.4 Tolleranza all'errore di stazionamento IRM, ripiegamento del braccio e raccordo con il controllo di forza \{#irm-tuck-impedance}

1. **Tolleranza all'errore di stazionamento IRM e visual servoing secondario**: tramite la **mappa di raggiungibilità inversa (IRM)** campionata offline, si inverte l'insieme delle pose di stazionamento $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}})$ che evitano gli ostacoli della Costmap (come le gambe del tavolo) mantenendo al contempo il bersaglio nella regione ad alta manipolabilità del braccio. La scelta dell'area di stazionamento deve riservare un margine per il residuo di localizzazione — come avverte il [modulo di manipolazione coordinata](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese), i metodi SLAM / AMCL comuni presentano scostamenti dell'ordine dei centimetri (quel documento indica `3–8 cm` come ordine di grandezza cautelativo tipico; il valore reale dipende da sensori, qualità della mappa e ambiente, e non costituisce una metrica universale). Pertanto, una volta fermata la base, è **severamente vietato afferrare alla cieca sulle coordinate globali `map`**: occorre passare al sistema locale della telecamera su testa o polso per eseguire rilocalizzazione visiva e regolazione fine tramite servoing.
2. **Ripiegare il braccio in postura di trasporto sicura (Tuck Arm)**: dopo l'autoverifica positiva della presa (combinando ampiezza di apertura della pinza, corrente motore o immagine della telecamera sul polso) e prima di riavviare la navigazione della base, è obbligatorio **ripiegare il braccio in postura di trasporto sicura** compatta e a baricentro basso: da un lato si riporta l'inviluppo di ingombro reale entro il vincolo `footprint` della Costmap di Nav2 per evitare urti in curva contro stipiti o scaffali; dall'altro si riporta il baricentro del carico dentro il poligono di appoggio della base, riducendo il rischio di ribaltamento in accelerazione e frenata.
3. **Raccordo con il controllo di forza al contatto (impedenza / ammettenza)**: aprire porte, tirare cassetti, pulire superfici o eseguire inserimenti trasmette le forze di reazione ambientale direttamente al braccio e alla base. Come illustrato in [Controllori, Capitolo 6: Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) (attualmente in cinese), un controllo puramente rigido di posizione può generare forze d'urto enormi già con errori di calibrazione millimetrici. Sulle piattaforme controllabili in coppia conviene attivare il controllo di impedenza nello spazio dei compiti $\mathbf{F} = \mathbf{K}_x(\mathbf{x}^* - \mathbf{x}) + \mathbf{D}_x(\dot{\mathbf{x}}^* - \dot{\mathbf{x}})$, ripartendo le coppie tramite il trasposto del jacobiano a corpo intero $\boldsymbol{\tau}_{\text{wb}} = \mathbf{J}_{\text{wb}}^\top \mathbf{F}$ (con saturazione della forza massima di contatto e delle coppie di giunto); su basi su ruote o bracci a basso costo che espongono solo interfacce di velocità o posizione occorre invece adottare il **controllo di ammettenza** (forza esterna misurata → massa-molla-smorzatore virtuale → correzione di velocità o posizione), integrato con il rilevamento dello slittamento e le soglie di forza descritti in [Percezione visuo-tattile e manipolazione con mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation) (per sistemi con mano robotica articolata).

## 4. Pianificazione agentica e orchestrazione RUA per compiti mobili a lungo orizzonte \{#agentic-orchestration}

I comandi a lungo orizzonte tra stanze diverse (ad esempio «vai al piano cucina a verificare la posizione della tazza, afferrala in sicurezza e riportala sulla scrivania in soggiorno») combinano disambiguazione semantica aperta, memoria di stato multifase, recupero da occlusioni e derive e contatti fisici irreversibili. Inserire tutto questo in un singolo modello end-to-end o in un ciclo ingenuo `LLM → subprocess` porta facilmente al fallimento per jitter di latenza, fotogrammi obsoleti in cache, reinvii duplicati o falso completamento autocertificato. Questa sezione allinea il [Capitolo 2 della teoria RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) e l'[architettura di inferenza asincrona edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) in un blueprint di orchestrazione per la manipolazione mobile.

### 4.1 Diagramma architetturale dell'orchestrazione RUA per compiti mobili a lungo orizzonte \{#rua-architecture}

```mermaid
flowchart TB
    subgraph PLAN["Livello semantico a bassa frequenza (Agent · circa 0.2–1 Hz, asincrono non bloccante)"]
        AGENT["Pianificatore di compiti LLM / VLM: scomposizione sotto-obiettivi, disambiguazione semantica e arbitraggio anomalie"]
        OFFLOAD["Scarico deterministico della percezione 3D: retroproiezione pixel / posa Tag / candidati di stazionamento IRM"]
    end

    subgraph HARNESS["Livello harness deterministico ed esecuzione contrattuale (Persistent Kernel + isolamento robotd)"]
        QUEUE["Coda seriale FIFO a singolo scrittore: deduplicazione idempotency_key + lock ottimistico expected_state_version"]
        GATE["Gate rigido di accesso: età fotogramma (incluso blocco None) · residuo localizzazione · workspace/footprint · classificazione effetti collaterali"]
        RATE["Limite velocità da distanza di frenata · taglio rampa accelerazione · saturazione impedenza/coppia"]
    end

    subgraph VERIFY["Livello indipendente di verifica temporale (Temporal Verifier)"]
        TV["ObservationSummary non privilegiato a doppia vista/doppio frame: seq crescente · t_stamp · post-condizioni di posa e presa"]
    end

    subgraph EXEC["Livello abilità di basso livello ed esecuzione ad alta frequenza"]
        NAV["Navigazione geometrica Nav2 / evitamento ostacoli locale"]
        VLN["Esplorazione semantica VLN (es. Quaddle SmolVLA)"]
        MANIP["Abilità di manipolazione: MoveIt 2 / ACT / VLA + ripiegamento del braccio"]
        CTRL["Anello chiuso ad alta frequenza: PD / impedenza / ammettenza e driver base-braccio"]
    end

    ESTOP["Bypass E-stop con blocco esente da throttling · Watchdog · STO hardware"]
    LOG["Trace di audit in sola lettura (JSONL: timestamp monotoni e motivazioni di rifiuto)"]

    AGENT -->|"Chiamata strumento MCP con chiave idempotente e lock di versione"| QUEUE
    OFFLOAD -->|"Pose 3D strutturate e aree di stazionamento (vietato calcolo mentale estrinseci da VLM)"| AGENT
    QUEUE --> GATE
    GATE -->|"Precondizioni superate"| RATE
    RATE --> NAV
    RATE --> VLN
    RATE --> MANIP
    NAV --> CTRL
    VLN --> CTRL
    MANIP --> CTRL
    CTRL -->|"Istantanea di stato immutabile non privilegiata (seq, t_stamp, version)"| TV
    TV -->|"CONTINUE: avanza state_version"| AGENT
    TV -->|"RETRY / RECOVER: ritentativo limitato o arretramento con rilocalizzazione"| QUEUE
    TV -->|"ABORT: incompleto onesto claimed_done=false"| ESTOP
    ESTOP -.->|"Bypassa incondizionatamente throttling, deduplicazione e lock di versione"| CTRL
    GATE -.->|"Audit in scrittura append-only"| LOG
    TV -.->|"Esito verifica in scrittura append-only"| LOG
```

Sul piano delle scale temporali, questa architettura si innesta rigorosamente sull'[architettura di inferenza asincrona edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture): l'agente a bassa frequenza si risveglia solo all'avvio del compito o su anomalie aperte (guidato da `event`); gli action chunk VLA/VLN a media frequenza sono disaccoppiati dal livello inferiore tramite inferenza asincrona (come [RTC](/docs/foundations/vla/rtc_realtime_execution), attualmente in cinese, e slot SPSC lock-free a triplo buffer); le barriere ad alta frequenza di PD, impedenza e limitazione di velocità girano in un processo deterministico isolato o su MCU. Per i prototipi eseguibili del guscio di esecuzione si può fare riferimento direttamente all'[harness incarnato di Quaddle](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) eseguibile su sola CPU e al [sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox).

### 4.2 Matrice di ripristino dalle anomalie nella manipolazione mobile a lungo orizzonte \{#recovery-matrix}

| Classe di anomalia | Condizione tipica di attivazione | Regole di gate ed effetti collaterali | Verdetto del `verificatore temporale` | Strategia deterministica di ripristino e limiti | Riferimenti nel sito |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Fotogramma scaduto / timestamp mancante (`FRAME_STALE`)** | `t - t_stamp > max_frame_age_s` oppure `t_stamp` è `None` / nel futuro | Rifiuto fail-closed; vietato passare frame obsoleti al VLA o usarli come prova di arrivo | `RETRY` | `stop` esente da throttling, nuova acquisizione dopo backoff con verifica di `seq` crescente; oltre `max_retries` passa ad `ABORT` | [Harness Quaddle](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) · [Sandbox MCP](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Residuo di localizzazione oltre soglia / deriva** | Scostamento tra odometria e loop-closure/Tag oltre il limite (es. `0.045 m` nel codice Quaddle) | Blocca proseguimento e presa alla cieca, prevenendo urti contro il tavolo o falsi arrivi | `RECOVER` | Arresto immediato, svuotamento cache e attesa di rilocalizzazione/correzione loop-closure; al superamento del budget di tempo/tentativi passa ad `ABORT` | [RUA §5](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) · [ODO e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) |
| **Stazionamento irraggiungibile / bersaglio occluso** | Nessuna intersezione priva di collisioni tra proiezione IRM e Costmap, oppure bersaglio non rilevato dalla visione locale | Vietato forzare piani attraverso gli ostacoli o afferrare alla cieca su vecchie coordinate globali | `RECOVER` | Passa a un settore di stazionamento IRM candidato alternativo, avvia ripianificazione Nav2 o rientra nell'osservazione attiva VLN; esaurito il budget passa ad `ABORT` | [Modulo di manipolazione coordinata](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese) |
| **Presa a vuoto / scivolamento durante il trasporto** | Pinza chiusa ma ampiezza di apertura, corrente o osservazione su doppio frame dal polso non soddisfano le post-condizioni di tenuta | Vietato dichiarare falsamente presa riuscita o avviare la fase di trasporto a vuoto | `RECOVER` | Apre la pinza e arretra in sicurezza, ripete il visual servoing locale per verificare la posa del bersaglio e riprova la presa (entro `recover_max`) | [Sandbox MCP](/docs/practices/robot-arm/rua-mcp-sandbox) · [Percezione visuo-tattile e mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation) |
| **Timeout su contatto irreversibile** | Timeout RPC di un'abilità `irreversible_contact` come `grasp`, `place`, spinta o trazione | **Severamente vietato ritentare alla cieca**; `safe_stop` immediato e blocco in `UNKNOWN_STATE` | `RECOVER` (prima sonda in sola lettura) | Blocca tutti gli strumenti di scrittura, consente solo l'ispezione in sola lettura `resolve_unknown_state` per ri-osservare lo stato reale prima di decidere se sollevare, posare o abortire | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [Sandbox MCP](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Reinvio duplicato / piano obsoleto** | Ritrasmissione di rete con stesso `idempotency_key`, oppure `state_version` già cambiato | La coda a singolo scrittore restituisce la ricevuta originale dal registro idempotente; la mancata corrispondenza di versione rifiuta con `STALE_PLAN` | `CONTINUE` (replay idempotente) oppure ripianificazione | Evita doppie esecuzioni di `push` o micro-spostamenti e impedisce il replay di vecchi comandi dopo E-stop o subentro umano | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| **Passaggio ostruito / nessuna deviazione validata** | Mappa o sensori segnalano corridoio bloccato senza percorso alternativo sicuro validato (`NO_VALIDATED_BYPASS`) | Vietata esplorazione alla cieca non validata o attraversamento in collisione | `ABORT` | Arresto sicuro senza collisioni, segnalazione onesta di `claimed_done=false` e causa del blocco al livello superiore o all'operatore | [Quaddle Cap. 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Cap. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) |
| **Timeout pianificazione / comando allucinato** | Timeout di rete LLM/VLM (`model_error`) o uscita fuori dalla whitelist `allowed_actions` | Vietato ritentare alla cieca le chiamate al pianificatore (cfr. `max_retries=0` di `PlannerBackend`) | `ABORT` | Degrada a `safe_stop`, registra ingressi e uscite grezzi nel Trace ed esclude l'esecuzione di azioni non registrate | [Quaddle Cap. 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) |
| **Fuori limiti / picco di velocità / ribaltamento / E-stop** | Superamento workspace soft/hard, energia di frenata oltre soglia, ribaltamento dell'assetto o timeout heartbeat Watchdog | Le primitive di bypass di sicurezza **scavalcano incondizionatamente throttling, deduplicazione e lock di versione** | `ABORT` | Attiva blocco `estop_latched` e arresta i motori; il ripristino richiede `operator_ack` esplicito e sulle piattaforme ad alta potenza è obbligatorio un E-stop/STO hardware | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) |

## 5. Prerequisiti teorici e collegamenti tra moduli \{#prerequisites}

| Modulo di conoscenza | Problema chiave risolto nella manipolazione mobile | Prerequisiti teorici consigliati | Accessi pratici corrispondenti |
| :--- | :--- | :--- | :--- |
| **Calibrazione percettiva e sincronizzazione temporale** | Eliminare errori estrinseci «base—telecamera—braccio», amplificazione con la distanza e disallineamenti di timestamp tra frequenze diverse | [Panoramica percezione](/docs/foundations/perception/placeholder) · [Calibrazione sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) (attualmente in cinese) · [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) · [Estrinseci e proiezione](/docs/foundations/perception/sensor-projection) (attualmente in cinese) · [Calibrazione online e diagnostica](/docs/foundations/perception/online-calibration-diagnosis) (attualmente in cinese) | [Mappatura e navigazione autonoma](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (attualmente in cinese) |
| **ROS 2, `tf2` e MoveIt 2** | Costruire un albero di coordinate `tf2` univoco, modellazione URDF/SRDF, trasformazioni cinematiche e pianificazione senza collisioni del braccio | [Introduzione a ROS 2](/docs/foundations/robotics-and-ros2/intro) · [Trasformazioni cinematiche](/docs/foundations/robotics-and-ros2/kinematics_transform) (attualmente in cinese) · [Trasformazioni tf2](/docs/foundations/robotics-and-ros2/tf2) (attualmente in cinese) · [Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese) | [Progetto di pianificazione MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_project) (attualmente in cinese) |
| **Controllo, MPC e controllo di impedenza e forza** | Inseguimento di traiettorie sotto vincoli a orizzonte mobile e controllo cedevole del contatto per apertura porte, pulizia o inserimenti | [Introduzione ai controllori](/docs/foundations/controllers/intro) · [Principi MPC](/docs/foundations/controllers/mpc) (attualmente in cinese) · [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) (attualmente in cinese) · [Percezione visuo-tattile e manipolazione con mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation) | [Modulo di manipolazione coordinata](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese) |
| **VLM, VLA e deployment edge a tre frequenze** | Integrare comprensione semantica aperta, action chunking, inferenza asincrona, isolamento multi-frequenza lato edge e bus di comunicazione | [Introduzione ai VLM](/docs/foundations/vlm/intro) · [Introduzione ai VLA](/docs/foundations/vla/vla-intro) · [Esecuzione in tempo reale RTC](/docs/foundations/vla/rtc_realtime_execution) (attualmente in cinese) · [Deployment edge e architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) | [Manipolazione bimanuale con ACT](/docs/practices/vla/act) (attualmente in cinese) · [π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese) · [Data flywheel embodied e panoramica dei benchmark](/docs/practices/robot-arm/imitation-learning/placeholder) |
| **RUA e pratica in sandbox** | Costruire pianificazione semantica a bassa frequenza + gate dell'harness deterministico + verifica indipendente e ripristino dai guasti riproducibile | [Introduzione a RUA](/docs/foundations/agentic-robotics/intro) · [Da VLA a RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [Runtime, contratti MCP e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building ed Evolving degli agenti](/docs/foundations/agentic-robotics/building-and-evolving-agents) | [Architettura Harness Quaddle](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Iniezione guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) · [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **Estensioni tra piattaforme e collaudo graduale** | Riprendere il controllo gerarchico a corpo intero degli umanoidi, l'identificazione di sistema e i quattro gate di messa in servizio su robot reale | [Identificazione di sistema e collaudo graduale Quaddle](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese) | [Estensioni di controllo a corpo intero per Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (attualmente in cinese) · [Tutorial hardware SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) |

## 6. Percorso di studio consigliato e limiti di verifica \{#learning-path}

1. **Consolidare prima le basi di ingegneria e percezione**: approfondisci [Trasformazioni di coordinate tf2](/docs/foundations/robotics-and-ros2/tf2) (attualmente in cinese), [Estrinseci e proiezione](/docs/foundations/perception/sensor-projection) (attualmente in cinese), [Allineamento ODO e timestamp](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) e [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) (attualmente in cinese), chiarendo come «errori estrinseci, scostamenti di timestamp e contatti rigidi» determinino direttamente il successo o il fallimento della manipolazione mobile.
2. **Chiudere prima i singoli anelli riproducibili**: con il **prerequisito di 10 GB di VRAM**, completa la navigazione visione-linguaggio e la scomposizione dei compiti tramite il [modulo VLA di Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese; abbinato al [Cap. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) e al [Cap. 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition), attualmente in cinese); affianca poi [ACT](/docs/practices/vla/act) (attualmente in cinese) o il [tutorial hardware SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) per chiudere l'anello della presa da tavolo.
3. **Aggiungere l'involucro deterministico e il ripristino dai guasti**: esegui senza GPU il [sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) e l'[iniezione guasti Quaddle](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese), osservando direttamente il comportamento distinto tra intercettazione di fotogrammi obsoleti, rilocalizzazione su deriva, isolamento in `UNKNOWN_STATE`, replay idempotente ed E-stop esente da throttling.
4. **Assemblare in sequenza ed evolvere gradualmente la manipolazione mobile**: leggi nell'ordine [Mappatura e navigazione autonoma](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (attualmente in cinese) → [Navigazione visione-linguaggio (VLN)](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) (attualmente in cinese) → [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese). Stabilizza prima la catena «schema disaccoppiato gerarchico + stazionamento IRM + visual servoing locale + ripiegamento del braccio in postura di trasporto sicura», per poi evolvere in modo progressivo verso Whole-Body IK/MPC o RL/VLA gerarchico a corpo intero per compiti fortemente accoppiati come apertura di porte, trazione o pick-and-place in movimento.

### Dichiarazione sui limiti di verifica \{#verification-boundary}

:::note[Perimetro delle evidenze e limiti di verifica]
- Questa pagina funge da **panoramica architetturale e mappa di studio** per l'area della manipolazione mobile e non include nuove valutazioni complete in simulazione né dati sperimentali su robot reale di manipolazione mobile; nel testo **non vengono riportati tassi di successo, latenze di inferenza end-to-end, throughput FPS o benchmark su hardware reale che non siano stati misurati e verificati in questo repository**.
- Tutti i prerequisiti tecnici e i parametri citati rimandano esclusivamente a documenti già verificati nel sito: il prerequisito di **10 GB di VRAM** per la riproduzione nel [modulo VLA di Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) e nel [Cap. 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese), i parametri di gate di `mission_runner.py` nel [Cap. 9 Quaddle](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese; età massima del fotogramma `0.25 s`, residuo di localizzazione `0.045 m`), l'ambito di verifica su sola CPU dei contratti cinematici e delle barriere di sicurezza nel [sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox), nonché l'indicazione di `3–8 cm` di scostamento di localizzazione riportata nel [modulo di manipolazione coordinata](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder) (attualmente in cinese) come riferimento cautelativo tipico (non una metrica uniforme tra piattaforme).
- Prima di alimentare e mettere in anello chiuso un robot reale, è obbligatorio eseguire sull'hardware target l'identificazione di sistema dei parametri cinematici e dinamici, la misura dell'errore di calibrazione estrinseca, della distanza di frenata, del ritardo di catena e dei limiti di coppia/forza di contatto, dotando la piattaforma di un circuito fisico indipendente di arresto di emergenza / STO (per la metodologia si veda [Identificazione di sistema e collaudo graduale Quaddle](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance), attualmente in cinese).
:::
