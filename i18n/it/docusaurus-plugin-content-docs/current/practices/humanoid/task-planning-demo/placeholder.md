---
title: "Pianificazione dei compiti ad alto livello per bipedi e umanoidi: orchestrazione agentica a lungo orizzonte e ripristino delle anomalie"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "Guida ingegneristica al raccordo tra pianificazione semantica RUA / VLM a bassa frequenza, albero comportamentale deterministico con harness robotico e abilità a corpo intero / WBC ad alta frequenza per umanoidi: formalizzazione a doppia scala temporale, contratti di abilità e transizioni fluide, fallback di sicurezza a quattro livelli, matrice di autoripristino su nove anomalie e confini di validazione."
---

# Pianificazione dei compiti ad alto livello per bipedi e umanoidi: orchestrazione agentica a lungo orizzonte e ripristino delle anomalie

La locomozione basata su apprendimento per rinforzo consente a un robot bipede o umanoide di camminare in modo stabile, resistere a spinte esterne e persino rialzarsi da posizione prona o supina con politiche dedicate, ma di per sé non comprende compiti semantici multi-stadio come «raggiungi il tavolo, verifica la posizione della tazza rossa, chinati ad afferrarla e posala sul vassoio; se nel frattempo scivoli o vieni spinto a terra, rialzati autonomamente, riosserva la scena e prosegui». Non appena l'orizzonte si estende a interazioni fisiche multi-fase, collegare direttamente un grande modello linguistico a `walk()` o ai target articolari fa emergere rapidamente tre categorie di guasti sistemici: **l'inferenza lenta blocca il ciclo veloce di equilibrio, l'assenza di verifica contrattuale e di isolamento idempotente provoca esecuzioni duplicate o falsi completamenti, e i nuovi tentativi fuori controllo dopo caduta, slittamento, presa a vuoto o timeout di contatto degenerano il comportamento.**

Per colmare questo divario ingegneristico, questa guida si allinea ai contenuti del sito — i [capitoli 0–3 della linea teorica RUA](/docs/foundations/agentic-robotics/intro), [Unitree G1](/docs/practices/humanoid/unitree-g1/) (attualmente in cinese), [Equilibrio dinamico bipede](/docs/practices/humanoid/balance-control/placeholder), [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder), [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) e [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) — proponendo un blueprint ingegneristico completo che spazia da **architettura gerarchica a doppia scala temporale, primitive di abilità e transizioni fluide, fallback di sicurezza con albero comportamentale reattivo a quattro livelli, ripianificazione ReAct su finestra scorrevole a due fotogrammi, fino alla matrice di autoripristino per nove classi di guasti tipici**.

> **Disciplina delle prove e dichiarazione di blueprint**: i contratti JSON di abilità, la topologia dell'albero comportamentale e il codice Python di arbitrato dei gate presenti in questa guida sono tutti **blueprint architetturali concettuali**, e non il codice sorgente di un servizio di pianificazione per umanoidi a 29-DoF già distribuito nel repository; tutti i parametri quantitativi specifici sono tracciabili esclusivamente al codice sorgente e ai registri sperimentali verificati del sito (si veda la [Dichiarazione sui confini di validazione](#verification-boundary)) e **non includono alcun tasso di successo su compiti a lungo orizzonte su umanoide reale né latenze VLM non misurate**.

## 1. Architettura gerarchica di pianificazione dei compiti \{#hierarchical-architecture}

Far generare direttamente a un grande modello multimodale (VLM / LLM) obiettivi articolari a 12–29 dimensioni a 50 Hz urta contro la latenza di coda e non può garantire l'equilibrio dinamico né i margini fisici di sicurezza. La linea ingegneristica consolidata è un'**architettura gerarchica con disaccoppiamento veloce/lento**: il livello semantico a bassa frequenza decide «cosa fare e come arbitrare le anomalie», l'albero comportamentale deterministico con l'harness robotico (Robot Harness) decide «se è lecito eseguire, come commutare in sicurezza e come fermarsi su timeout», mentre il livello ad alta frequenza di abilità a corpo intero / WBC stabilisce «come coordinare gambe, vita e braccia per mantenere l'equilibrio ed eseguire il movimento».

```mermaid
flowchart TB
    U["Istruzione a lungo orizzonte in linguaggio naturale + osservazioni di bordo non privilegiate (RGB / propriocezione / calibrazione)"] --> PLAN["Livello di pianificazione semantica a bassa frequenza (RUA / VLM · invocazione asincrona guidata da eventi)<br/>Scomposizione in sotto-obiettivi · disambiguazione semantica · ripianificazione su anomalie aperte"]
    OFFLOAD["Scarico deterministico della percezione 3D<br/>Retroproiezione · stima posa/contatto · controllo appoggio e raggiungibilità"] --> PLAN

    subgraph HARNESS["Involucro di esecuzione deterministico (albero comportamentale + Robot Harness · FIFO a scrittore singolo)"]
        QUEUE["Deduplica idempotente idempotency_key + lock di versione expected_state_version"]
        GATE["Gate rigido di precondizione: età fotogramma fail-closed su None · residuo localizzazione · verticalità · UNKNOWN_STATE"]
        BT["Arbitro ad albero comportamentale reattivo su quattro livelli di priorità<br/>E-stop bloccante → rialzata da caduta → ripristino locale → sequenza principale"]
        TRANS["Transizione fluida tra abilità: EMA / interpolazione lineare · azzeramento fase e cache LSTM h/c · limite residuo"]
    end

    subgraph WBC["Livello ad alta frequenza di abilità a corpo intero e controllo (politica tipica 50 Hz / fisica o anello interno 200–1000 Hz)"]
        S1["Abilità di locomozione: walk_to / tracking di velocità (es. LSTM G1 12-DoF)"]
        S2["Abilità di ripristino: stand_up dedicata alla rialzata (regolarizzazione anti-salto mortale)"]
        S3["Abilità di interazione: look_at / reach_and_grasp / place_on / execute_motion_skill"]
        PD["PD articolare di basso livello / limite di coppia / controllo di impedenza o ammettenza + bus DDS / CAN"]
    end

    TV["Verificatore temporale indipendente a due fotogrammi (Temporal Verifier)<br/>Finestra scorrevole su ObservationSummary non privilegiati (seq crescente · t_stamp · postcondizioni)"]
    BYPASS["Bypass di sicurezza esente da throttling: safe_crouch_or_stop / estop (cache=False)<br/>Watchdog · blocco NaN · arresto di emergenza hardware indipendente / STO"]
    TRACE["Trace di audit in sola lettura (JSONL: timestamp monotonici, versione di stato e motivazioni di rifiuto)"]

    PLAN -->|"Tool Call con contratto strutturato di abilità"| QUEUE
    QUEUE --> GATE
    GATE --> BT
    BT --> TRANS
    TRANS --> S1
    TRANS --> S2
    TRANS --> S3
    S1 --> PD
    S2 --> PD
    S3 --> PD
    PD -->|"Snapshot di stato immutabile non privilegiato (seq, t_stamp, state_version)"| TV
    TV -->|"CONTINUE: avanza state_version"| PLAN
    TV -->|"RETRY / RECOVER: ricampionamento limitato o ripristino locale"| BT
    TV -->|"ABORT: segnala onestamente claimed_done=false"| BYPASS
    BYPASS -.->|"Aggira incondizionatamente throttling, deduplica e lock di versione"| PD
    GATE -.->|"Accoda eventi del gate"| TRACE
    TV -.->|"Accoda verdetti di verifica"| TRACE
```

Sul piano delle scale temporali questa stratificazione è coerente con [Deployment edge e architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) e con il [Capitolo 10 VLA: esecuzione in tempo reale RTC](/docs/foundations/vla/rtc_realtime_execution) (attualmente in cinese): l'agente a bassa frequenza viene risvegliato soltanto all'avvio del compito, al cambio di fase o davanti a un'anomalia non coperta (guidato da `event`), senza mai bloccare il ciclo chiuso ad alta frequenza né il percorso di arresto.

### Equazione formale a doppia scala temporale \{#dual-timescale-equation}

In linea con la notazione a doppia scala temporale del [Capitolo 1 RUA §1](/docs/foundations/agentic-robotics/from-vla-to-rua#formal-formulation), includendo esplicitamente sul lato ad alta frequenza l'arbitrato di sicurezza dell'albero comportamentale e la commutazione tra abilità a corpo intero dotate di stato nascosto, si ottiene la formulazione ad anello chiuso per compiti umanoidi a lungo orizzonte:

$$
\begin{equation}\label{eq:humanoid-agentic-loop}
(k_m, p_m) = \mathcal{A}(h_m, o_m, \mathcal{T}, \ell), \qquad
k_t = \mathcal{B}(x_t, e_t, k_m), \qquad
\mathbf{u}_t = \mathcal{H}\!\Bigl(x_t, e_t, \boldsymbol{\pi}_{k_t}(o_t, s_t, \mathbf{h}_t; p_{k_t})\Bigr)
\end{equation}
$$

I simboli e le convenzioni dimensionali nell'eq. $\eqref{eq:humanoid-agentic-loop}$ sono definiti nella tabella seguente:

| Simbolo | Convenzione di tipo / dimensione | Significato fisico e sistemistico |
| :--- | :--- | :--- |
| $m$ | Indice intero discreto | **Passo di pianificazione semantica a bassa frequenza** (guidato da `event`: attivato solo all'avvio, al completamento di un sotto-obiettivo o su anomalia non gestita, mai invocando il grande modello a ogni ciclo di controllo) |
| $t$ | Indice intero discreto | **Passo di controllo e arbitrato di esecuzione ad alta frequenza** (ad esempio `50 Hz` tipici al livello di politica umanoide, `dt = 0.02 s`; simulazione o anello interno sottostante fino a `200–1000 Hz` e oltre) |
| $\ell$ | Specifica del compito in linguaggio naturale | Istruzione multi-stadio a lungo orizzonte e vincoli assegnati dall'alto (oggetto bersaglio, area di deposizione e limiti di sicurezza) |
| $\mathcal{T}$ | Insieme finito di contratti di abilità | Whitelist delle primitive di abilità invocabili online (ad esempio `walk_to`, `look_at`, `reach_and_grasp`, `place_on`, `stand_up`, `execute_motion_skill`) |
| $h_m$ | Riepilogo storico strutturato | Avanzamento del compito mantenuto sul lato lento, fasi già verificate, contatori di fallimento e riepiloghi `SkillReceipt` in sola lettura (senza verità privilegiata del simulatore) |
| $o_m,\; o_t$ | Osservazioni multimodali non privilegiate | Immagini da telecamere di bordo/esterne e feature 3D scaricate deterministicamente al passo di pianificazione e di controllo (conservando il timestamp originale di acquisizione `t_stamp`) |
| $\mathcal{A}$ | Agente di ragionamento a bassa frequenza | Pianificatore RUA / VLM che emette l'identificativo dell'abilità desiderata $k_m \in \mathcal{T}$ e i rispettivi parametri semantici/bersaglio $p_m$ |
| $x_t$ | Stato della macchina a stati dell'Harness | Versione corrente del sotto-obiettivo `state_version`, timer di fase, contatori di retry/ripristino, flag `UNKNOWN_STATE` e flag di blocco `estop_latched` |
| $e_t$ | Metadati delle prove a runtime | Ingressi rigidi dei gate dotati di timestamp monotonico: età del fotogramma `t - t_stamp`, residuo di localizzazione, verticalità del corpo, stato dei contatti plantari, età dell'heartbeat e flag di finitezza numerica |
| $\mathcal{B}$ | Arbitro ad albero comportamentale reattivo | Determina su quattro livelli di priorità di sicurezza quale abilità $k_t$ sia **effettivamente attiva** al tick corrente (sovrascrivendo forzatamente la richiesta $k_m$ dell'alto in caso di E-stop bloccante o caduta) |
| $s_t$ | Vettore di stato propriocettivo | Posa/velocità angolare locale, gravità proiettata, angoli e velocità articolari, contatti plantari e stato della pinza (ad esempio `47` dimensioni nella baseline G1 a `12-DoF`) |
| $\mathbf{h}_t$ | Stato di memoria interno della politica | Cache persistenti tra passi (fase periodica del passo $\phi$, azione precedente `last_action` e stati nascosti LSTM `h_in / c_in`); **devono essere azzerati secondo regola al cambio di abilità** |
| $p_{k_t}$ | Parametri dell'abilità attiva | Parametri necessari all'esecuzione di $k_t$ (provenienti da $p_m$, oppure parametri fissi di sicurezza dell'albero comportamentale come arretramento o accovacciamento/arresto sicuro) |
| $\boldsymbol{\pi}_{k_t}$ | Politica di abilità a corpo intero | Controllore o rete di politica associata a $k_t$ (IK/MPC/PD classico, politica RL ONNX di cammino/rialzata, oppure decoder a corpo intero ad alta frequenza) |
| $\mathcal{H}$ | Involucro di esecuzione deterministico (Robot Harness) | Impone prima dell'attuatore gate di precondizione, interpolazione fluida di transizione, limiti di rampa e di coppia, Watchdog e intercettazione E-stop esente da throttling |
| $\mathbf{u}_t$ | Vettore di comando verso gli attuatori | Target articolari di posizione, velocità, coppia o comandi di arresto sicuro dopo il taglio di sicurezza (incluse uscite `safe_crouch_or_stop` / `estop`) |

### Confronto tra tre paradigmi di controllo a corpo intero (WBC) \{#wbc-paradigms}

Le abilità ad alta frequenza $\boldsymbol{\pi}_{k_t}$ collegate sotto l'albero comportamentale e l'Harness ricadono tipicamente in tre architetture di controllo (analisi dettagliata in [Tracking del movimento a corpo intero per umanoidi §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) e [Unitree G1 Capitolo 3 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc), attualmente in cinese):

| Architettura di backend | Modalità di accoppiamento del controllo | Punti di forza | Limiti principali e costo ingegneristico | Integrazione con l'Agentic Harness |
| :--- | :--- | :--- | :--- | :--- |
| **Politica monolitica a corpo intero (Monolithic WBC)** | Una singola rete RL genera congiuntamente target per gambe + vita + braccia (es. `29-DoF`) | Sfrutta esplicitamente il momento angolare dell'intero corpo per compensare disturbi, elevata coerenza dinamica | Alta dimensionalità di addestramento e forte accoppiamento di taratura; aggiungere nuove abilità richiede spesso ri-addestramento congiunto | Incapsulata come pacchetto completo `execute_motion_skill` o primitiva dedicata di manipolazione; alla commutazione richiede particolare cura nell'azzeramento cache e nella transizione fluida |
| **Arti superiori e inferiori disaccoppiati (Decoupled)** | Politica RL inferiore di locomozione (es. `G1 12-DoF`) + IK / tracking traiettorie / PD indipendente per gli arti superiori | Forte modularità ingegneristica: gli arti superiori integrano rapidamente teleoperazione o stack da tavolo e si verificano per regressione separata | Tratta oscillazione delle braccia e carico come disturbi non modellati; estensioni ampie o carichi elevati riducono il margine di equilibrio | Espone separatamente `walk_to` e `look_at` / `reach_and_grasp`, mentre l'Harness impone limiti di velocità, gate di postura in precondizione e accoppiamento nelle osservazioni inferiori |
| **Latent WBC gerarchico (es. GR00T WBC / SONIC)** | Il VLA superiore produce Latent Action Token a bassa frequenza; il decoder a corpo intero pre-addestrato (`GEAR-SONIC`) coordina tutti i `29-DoF` a `50 Hz` | Coniuga generalizzazione semantica aperta ed equilibrio dinamico a corpo intero, evitando che un grande VLA regredisca direttamente 29 giunti | Pre-addestramento e fine-tuning di VLA da ~3B (es. `Isaac-GR00T N1.7`) richiedono cluster multi-GPU (`4–64+ GPU`); una workstation a GPU singola (es. `RTX 4080 SUPER 16GB`) è adatta a integrazione MuJoCo, deployment C++20 + TensorRT / ONNX Runtime e debug del client di raccolta | L'Harness isola la generazione lenta dei Latent Token dalla decodifica veloce a `50 Hz`, sovrapponendo barriere di sicurezza rigide e verifica indipendente a due fotogrammi prima dell'attuazione |

## 2. Primitive di abilità (Skill Primitives) e commutazione fluida \{#skill-primitives}

Esporre direttamente al grande modello le interfacce articolari di basso livello è sia lento sia pericoloso; occorre incapsulare politiche e primitive di controllo di basso livello in **funzioni strumento dalla semantica netta, con classe di effetto collaterale dichiarata esplicitamente, precondizioni/postcondizioni integrate e ricevuta probatoria non privilegiata**.

### Tabella contrattuale delle primitive di abilità \{#skill-contract-table}

| Primitiva di abilità | Parametri d'ingresso tipici | `side_effect_class` | Precondizioni (gate deterministico) | Postcondizioni indipendenti (verifica non privilegiata) | Campi chiave di `SkillReceipt` non privilegiata |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `walk_to` | Posa relativa bersaglio `(dx, dy, dyaw)`, limite velocità di crociera, `timeout_s` | `reversible_motion` | `estop_latched == false`, `UNKNOWN_STATE == false`, età fotogramma e residuo di localizzazione entro limite, corpo eretto e stato bipede valido | Raggiunta tolleranza orizzontale/imbardata al bersaglio, corpo eretto e fermo a bassa velocità (coerenza su due fotogrammi), nessun allarme di collisione | `status`, `state_version_before/after`, `t_decision`, `t_stamp`, `pose_est`, `residual_m`, `upright_est`, `reason` |
| `look_at` | Angoli pitch/yaw bersaglio o ROI in pixel, `timeout_s` | `reversible_motion` (per interrogazioni d'immagine pure usare `get_observation` con `read_only`) | E-stop non bloccato, angoli nei limiti meccanici di collo/testa, timestamp del fotogramma valido (`t_stamp` non `None`) | Testa entro la tolleranza angolare bersaglio e stabilizzata, restituzione di fotogramma fresco (`seq` crescente) e risultato deterministico della retroproiezione 3D | `status`, `t_decision`, `t_stamp`, `seq`, `head_pose_est`, `det_summary`, `reason` |
| `reach_and_grasp` | Posa bersaglio e configurazione di presa calcolate da strumento 3D deterministico, forza di chiusura massima, `timeout_s` | `irreversible_contact` | E-stop non bloccato, nessun `UNKNOWN_STATE`, corpo eretto e ben fermo, fotogramma fresco, bersaglio entro l'inviluppo raggiungibile sul poligono di supporto attuale | **Verifica su due fotogrammi**: pinza chiusa e apertura/corrente/visuo-tattilità attestano presa non a vuoto, posa stimata dell'oggetto stabile con l'effettore finale; vietato fidarsi del solo `ok: true` | `status` (su timeout passa a `UNKNOWN_STATE`), `t_stamp`, `gripper_width_m`, `contact_est`, `ee_pose_est`, `obj_pos_est` |
| `place_on` | Posa 3D della superficie di appoggio bersaglio, soglia forza di rilascio, `timeout_s` | `irreversible_contact` | E-stop non bloccato, nessun `UNKNOWN_STATE`, verifica preventiva di oggetto trattenuto superata, base ferma in sicurezza, punto di appoggio entro spazio di lavoro e margini | **Verifica su due fotogrammi**: pinza aperta e sollevamento sicuro completato, posa stimata dell'oggetto entro la tolleranza dell'area bersaglio senza scivolamento né ribaltamento | `status` (su timeout passa a `UNKNOWN_STATE`), `t_stamp`, `gripper_width_m`, `obj_to_target_m`, `settled`, `reason` |
| `stand_up` | Identificativo modalità di recupero postura, limiti di coppia e accelerazione angolare, `timeout_s` | `irreversible_contact` (include contatto col suolo; su timeout richiede prima riosservazione in sola lettura) | E-stop non bloccato, nessuna sovracorrente/sovratemperatura/`NaN` non gestita, spazio libero circostante sufficiente all'inviluppo di rotolamento/rialzata | Registrazione continua di salita stabile di altezza e verticalità fino al supporto bipede (in validazione disattivare il reset ritardato contro la finta rialzata RSI) | `status` (su timeout passa a `UNKNOWN_STATE`), `t_stamp`, `root_z_est`, `upright_est`, `reset_count`, `reason` |
| `safe_crouch_or_stop` | `reason` (etichetta della causa di sicurezza) | Primitiva di bypass di sicurezza (`safetyBypass: true`, `cache=False`) | **Ammissione incondizionata**: aggira throttling, cache di idempotenza e lock `expected_state_version` | Commuta immediatamente in smorzamento/arresto o accovacciamento controllato per abbassare il baricentro (secondo capacità della piattaforma) e blocca tutti gli strumenti di scrittura non di sicurezza finché non ricorrono le condizioni di sblocco | `status`, `t_decision`, `reason`, `estop_latched` (**non viene scritta nella cache di idempotenza**) |
| `execute_motion_skill` | Nome abilità da registro (es. `kick`, `turn`, `crouch` validati), parametri e `timeout_s` | Dichiarata nel manifest dell'abilità (`reversible_motion` senza contatto, `irreversible_contact` per calci/spinte/trazioni) | Nome abilità presente nella whitelist del registro, corpo eretto nell'inviluppo iniziale specifico dell'abilità, nessun `UNKNOWN_STATE` | Verifica indipendente di posa finale dell'abilità, verticalità del corpo e stato dell'obiettivo (es. spostamento della palla o orientamento) | `status`, `skill_name`, `t_stamp`, `upright_est`, `post_evidence`, `reason` |

> **Semantica distinta di `reset_estop`**: a differenza di `safe_crouch_or_stop` / `estop` che passano sempre incondizionatamente con `cache=False`, lo sblocco `reset_estop` aggira sì throttling e lock `expected_state_version`, ma **conserva la deduplica su `idempotency_key` e impone `operator_ack: true`** (in linea con `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py`), impedendo che una vecchia ricevuta di reset ritrasmessa in rete sblocchi involontariamente un nuovo E-stop bloccante.

### Blueprint concettuale di contratto JSON per abilità \{#skill-contract-json}

Allineandosi ai [sei elementi del contratto di abilità del Capitolo 2 RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) (`preconditions`, `postconditions`, `idempotency_key` / `expected_state_version`, `timeout_s`, `side_effect_class`, `evidence_schema`) e alle convenzioni della sandbox MCP, segue un **blueprint architetturale concettuale** riferito all'allungamento e presa umanoide (i limiti `0.25 s` per età del fotogramma, `0.045 m` per residuo di localizzazione e `18.0 N` per forza di presa proxy riprendono a titolo illustrativo i valori predefiniti di Quaddle e della sandbox MCP RUA per bracci robotici; posa bersaglio, velocità e timeout sono esemplificativi e sull'hardware reale vanno ricalibrati tramite identificazione di sistema):

```json
{
  "tool": "reach_and_grasp",
  "side_effect_class": "irreversible_contact",
  "idempotency_key": "task018-cup-grasp-001",
  "expected_state_version": 42,
  "timeout_s": 6.0,
  "cancel_policy": "safe_crouch_or_stop_and_mark_unknown",
  "args": {
    "target_pose_base_m": [0.42, -0.08, 0.86],
    "approach_speed_mps": 0.12,
    "max_contact_force_n": 18.0
  },
  "preconditions": {
    "require_estop_clear": true,
    "require_no_unknown_state": true,
    "require_upright": true,
    "require_stationary_base": true,
    "max_frame_age_s": 0.25,
    "max_localization_residual_m": 0.045
  },
  "postconditions": {
    "require_dual_frame_increasing_seq": true,
    "require_fresh_frame": true,
    "require_gripper_closed": true,
    "require_non_empty_grasp_evidence": true,
    "require_obj_near_ee": true
  },
  "evidence_schema": {
    "required_fields": ["t_decision", "t_stamp", "seq", "state_version", "upright_est", "gripper_width_m", "contact_est"],
    "reject_on_missing_or_non_finite_timestamp": true
  }
}
```

### Guardrail per transizioni fluide e accoppiamento arti superiori/inferiori \{#skill-transition}

Nella commutazione tra più abilità, anche quando le singole politiche ONNX sono individualmente stabili, un «taglio secco diretto» provoca comunque cadute e picchi di sovracorrente. In ingegneria occorre applicare quattro guardrail di transizione:

1. **Intercettazione obbligatoria delle precondizioni (Precondition Interception)**: prima dell'avvio di qualsiasi abilità di moto o manipolazione, l'Harness valuta deterministicamente i gate di stato. Ad esempio, se rileva che il robot non è in posizione eretta, blocca forzatamente `walk_to`, `reach_and_grasp` o `execute_motion_skill` e instrada prioritariamente verso `stand_up`; se rileva `UNKNOWN_STATE`, blocca ogni strumento di scrittura lasciando passare soltanto la riosservazione in sola lettura.
2. **Smussamento di transizione e azzeramento delle cache di stato (Transition EMA & Cache Reset)**:
   - Durante la finestra di transizione dopo il cambio di pesi della politica (tipicamente `0.2–0.5 s` come esempio concettuale di progetto, da tarare sperimentalmente sulla risposta dinamica del robot e sui limiti di velocità degli attuatori), si applica un'interpolazione lineare o una media mobile esponenziale (EMA) sugli angoli articolari bersaglio per evitare gradini istantanei ai motori;
   - **Occorre azzerare simultaneamente le cache di stato storico della nuova politica**: l'azione precedente `last_action`, il contatore di fase periodica del passo $\phi$ (ad esempio la baseline Unitree G1 `12-DoF` usa una codifica di fase $[\sin 2\pi\phi, \cos 2\pi\phi]$ con periodo `T = 0.8 s`) e gli stati nascosti delle reti ricorrenti. Come mostrato nel [Capitolo 2 di Unitree G1 §3](/docs/practices/humanoid/unitree-g1/sim2sim-and-web#web-lstm-onnx) (attualmente in cinese) per il design LSTM ONNX stateless in `simulation/runtime/g1.mjs` nel browser (separazione esplicita di `h_in / c_in` e `h_out / c_out`, `64` dimensioni, `127 KB`, errore `1.19e-6`), il reset esplicito di `h / c / action` è condizione imprescindibile per prevenire la contaminazione da abilità precedenti.
3. **Vincoli di accoppiamento del momento angolare tra arti superiori e inferiori**: un umanoide non è «due braccia manipolatrici rigide montate sopra due gambe». Come analizzato in [Equilibrio dinamico bipede §2](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) e [Tracking del movimento a corpo intero §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling), la manipolazione con gli arti superiori perturba l'equilibrio tramite tre canali:
   - **Spostamento quasi-statico del CoM**: protendere le braccia in avanti o reggere un oggetto comprime il margine anteriore del poligono di supporto (particolarmente critico sulle piattaforme compatte, come annotato nel codice sorgente di MicroDuck dove la testa da `280 g` rappresenta circa il `38%` della massa totale e il tallone dista appena `20 mm` dall'asse della caviglia, costringendo a ridurre il limite di randomizzazione del CoM del torso da `±30 mm` a `±15 mm`);
   - **Disturbo da momento angolare in beccheggio e rollio**: bracciate rapide generano $\dot{L}_y, \dot{L}_x$ traslando direttamente il Punto di momento centroidale (CMP);
   - **Coppia di reazione in imbardata**: $\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$ si scarica al suolo attraverso il piede d'appoggio, innescando slittamento torsionale e deriva di orientamento quando l'attrito è insufficiente. Pertanto, nel passaggio a `reach_and_grasp` / `place_on` occorre limitare attivamente l'accelerazione angolare degli arti superiori, ridurre la velocità della base o passare alla stazione eretta stabile, fornendo se necessario la configurazione degli arti superiori alla politica inferiore.
4. **Protezione delle azioni residue (Zero Residual = Baseline)**: se si sovrappone una rete di calibrazione residua alla politica baseline o alla traiettoria di riferimento, si deve adottare la struttura limitata di [Tracking del movimento a corpo intero §5](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real) $\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}(\mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\, \mathbf{q}_{\min},\, \mathbf{q}_{\max})$ combinata con limiti al tasso di variazione dell'azione e alla coppia (si veda il prototipo quadrupede su scala ridotta [Quaddle Capitolo 4: Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo), attualmente in cinese, con fattore di scala `0.12`, tasso `8 rad/s` e limite servo `±0.245 N·m`), garantendo che un'eventuale divergenza del residuo non possa saturare all'istante i limiti fisici dell'hardware.

## 3. Fallback di sicurezza e arbitrato dei gate con albero comportamentale (Behavior Tree) \{#behavior-tree}

Rispetto alle macchine a stati finiti (FSM) scritte a mano, che tendono a degenerare in salti aggrovigliati, un **albero comportamentale reattivo (Reactive Behavior Tree, BT)** si adatta naturalmente ai compiti a lungo orizzonte per umanoidi: il nodo radice impiega un **Fallback a priorità (`?`)**, rivalutando dall'alto verso il basso in tempo reale a ogni ciclo di esecuzione e prelazionando immediatamente il compito principale non appena scatta una condizione di sicurezza a priorità più alta.

```mermaid
flowchart TB
    ROOT["? Nodo radice (Priority Fallback: rivalutazione da sinistra a destra a ogni ciclo)"]

    subgraph L1["Priorità 1: blocco E-stop / Watchdog / NaN"]
        B1["→ Sequenza 1"]
        C1["Condizione: estop_latched oppure timeout Watchdog oppure NaN/Inf in osservazioni/azioni"]
        A1["Azione: safe_crouch_or_stop / estop esente da throttling (cache=False)<br/>Blocco in attesa di reset_estop manuale (operator_ack=true) + STO hardware"]
        B1 --> C1
        B1 --> A1
    end

    subgraph L2["Priorità 2: protezione da caduta e rialzata autonoma"]
        B2["→ Sequenza 2"]
        C2["Condizione: perdita di equilibrio / rilevazione caduta (inclinazione o crollo altezza fuori soglia)"]
        A2["Azione: interrompe compito principale e azzera cache fase/LSTM → invoca stand_up dedicata<br/>(Verifica ad anello chiuso salita continua di root_z; su guasto/timeout passa ad arresto sicuro / UNKNOWN_STATE)"]
        B2 --> C2
        B2 --> A2
    end

    subgraph L3["Priorità 3: ripristino locale dei guasti (budget limitato)"]
        B3["? Fallback 3 (abilita solo lo strumento di ripristino pertinente)"]
        R_UNK["UNKNOWN_STATE → consente solo resolve_unknown_state in sola lettura"]
        R_STALE["Fotogramma vecchio / t_stamp assente → arresto fail-closed e ricampionamento con backoff"]
        R_SLIP["Slittamento / deriva localizzazione → rallenta/ferma ed esegue recover_relocalize"]
        R_GRASP["Presa a vuoto / scivolamento → apre pinza, arretra in sicurezza, riosserva e riafferra"]
        B3 --> R_UNK
        B3 --> R_STALE
        B3 --> R_SLIP
        B3 --> R_GRASP
    end

    subgraph L4["Priorità 4: sequenza del compito principale (vincolata da lock di versione e scrittore singolo)"]
        B4["→ Sequenza 4 (Main Task)"]
        M1["1. look_at + scarico deterministico della percezione 3D"]
        M2["2. walk_to di avvicinamento e arresto stabile (controllo plantare e residuo)"]
        M3["3. reach_and_grasp + verifica su due fotogrammi"]
        M4["4. Ripiegamento braccio e trasferimento a velocità ridotta al punto di posa"]
        M5["5. place_on + verifica su due fotogrammi"]
        B4 --> M1 --> M2 --> M3 --> M4 --> M5
    end

    ROOT --> B1
    ROOT --> B2
    ROOT --> B3
    ROOT --> B4
```

### Separazione della strategia di idempotenza per semantica di sicurezza \{#idempotency-safety-split}

Le primitive di sicurezza non vanno mai inserite «alla rinfusa» nella stessa tabella di cache idempotente, altrimenti si aprono due falle critiche: **un hit di cache può inghiottire un secondo E-stop**, oppure **la riproduzione di una vecchia ricevuta di reset può sbloccare per errore un nuovo E-stop**. Occorre separare rigorosamente le policy per semantica di sicurezza (in accordo con `codes/practices/robot-arm/rua-mcp-sandbox/mcp_server.py`):

| Classe di primitiva | Aggira throttling e lock `expected_state_version` | Entra nella deduplica idempotente `_seen` | Strategia di scrittura `cache` | Motivazione |
| :--- | :---: | :---: | :---: | :--- |
| **`safe_crouch_or_stop` / `estop`** | **Sì (posta prima del controllo di idempotenza)** | **No** | **`cache=False`** | E-stop e arresto sicuro devono raggiungere sempre e subito l'arbitrato di basso livello, senza mai essere cortocircuitati da vecchie ricevute né inquinare il registro |
| **`reset_estop`** | **Sì (può sbloccare attraverso versioni)** | **Sì (conserva deduplica)** | **`cache=True`** (e richiede `operator_ack: true`) | Impedisce che ritrasmissioni di rete o vecchi comandi di reset riattivati rimuovano un **nuovo** blocco E-stop |
| **Strumenti ordinari in sola lettura** (`get_observation`, `resolve_unknown_state`) | No (soggetti comunque al controllo Watchdog, ma richiamabili sotto `UNKNOWN_STATE`) | Gestiti secondo la chiave di idempotenza della richiesta | `cache=True` | Consente di rileggere in sicurezza lo stato fisico reale dopo un timeout; vietato fabbricare timestamp freschi |
| **Abilità ordinarie di scrittura** (`walk_to`, `reach_and_grasp`, `place_on`, `stand_up`, `execute_motion_skill`) | No (seguono rigorosamente coda FIFO e lock ottimistico) | **Sì** | `cache=True` | Impedisce che invii duplicati provochino doppi spostamenti o doppie spinte; disallineamenti di versione vengono respinti subito come `STALE_PLAN` |

### Blueprint concettuale di arbitrato dei gate in Python \{#python-gate-blueprint}

Il frammento seguente (blueprint architetturale concettuale) illustra come un involucro di esecuzione a scrittore singolo applichi all'arrivo di ogni richiesta il controllo `safe_frame_age` fail-closed, l'arresto di emergenza esente da throttling (`cache=False`), il `reset_estop` con deduplica e conferma dell'operatore, la prelazione da caduta e l'isolamento `UNKNOWN_STATE`:

```python
# Blueprint architetturale concettuale (non è un modulo eseguibile del repository;
# le interfacce reali vanno collegate al demone della piattaforma e allo STO hardware)
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal["OK", "REJECTED_PRECONDITION", "STALE_PLAN", "TIMED_OUT", "UNKNOWN_STATE"]


def safe_frame_age(now: float | None, t_stamp: float | None) -> float | None:
    """Calcola in sicurezza l'età del fotogramma: valori mancanti, booleani o non finiti (NaN/Inf) restituiscono None per attivare fail-closed."""
    def _finite(v: Any) -> bool:
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v))

    if not _finite(now) or not _finite(t_stamp):
        return None
    return float(now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    state_version_before: int
    state_version_after: int
    t_stamp: float | None
    reason: str
    replayed: bool = False


class HumanoidDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_crouch_or_stop(self, reason: str) -> None: ...
    def estop(self, reason: str) -> None: ...
    def reset_estop(self, operator_ack: bool) -> tuple[bool, str]: ...
    def check_watchdog(self, now: float) -> bool: ...
    def set_unknown_state(self, flag: bool, reason: str) -> None: ...
    def reset_policy_caches(self) -> None: ...
    def run_skill(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class HumanoidGateArbiter:
    def __init__(self, daemon: HumanoidDaemon) -> None:
        self._d = daemon
        self._seen: dict[str, SkillReceipt] = {}  # In produzione usare un registro persistente con TTL

    def _record(
        self, req: dict[str, Any], status: Verdict, ver_before: int,
        t_stamp: float | None, reason: str, *, cache: bool = True,
    ) -> SkillReceipt:
        after = self._d.snapshot()
        rec = SkillReceipt(
            idempotency_key=req["idempotency_key"], tool=req["tool"], status=status,
            state_version_before=ver_before, state_version_after=after["state_version"],
            t_stamp=t_stamp, reason=reason,
        )
        if cache:
            self._seen[rec.idempotency_key] = rec
        return rec

    def _obs_fresh_and_finite(self, snap: dict[str, Any], max_age_s: float) -> tuple[bool, str]:
        age = safe_frame_age(snap.get("t"), snap.get("t_stamp"))
        if age is None or age < 0.0:
            return False, "FRAME_TIMESTAMP_INVALID"
        if age > max_age_s:
            return False, f"FRAME_STALE:{age:.3f}s"
        if snap.get("has_nan_state", False):
            return False, "NAN_STATE_DETECTED"
        return True, "OK"

    def dispatch_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool, key = req["tool"], req["idempotency_key"]
        snap = self._d.snapshot()
        ver_before = snap["state_version"]

        # 1. Bypass di sicurezza esente da throttling prima del controllo di idempotenza, con cache=False
        if tool == "safe_crouch_or_stop":
            self._d.safe_crouch_or_stop(req.get("reason", "safe_stop"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "safe_stop", cache=False)
        if tool == "estop":
            self._d.estop(req.get("reason", "estop_requested"))
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "estop_latched", cache=False)

        # 2. Controllo di riproduzione idempotente (protegge scritture ordinarie e reset_estop senza riattuare l'hardware)
        if key in self._seen:
            c = self._seen[key]
            return SkillReceipt(
                c.idempotency_key, c.tool, c.status, c.state_version_before,
                c.state_version_after, c.t_stamp, f"idempotent_replay:{c.reason}", replayed=True,
            )

        # 2b. reset_estop aggira throttling e lock di versione, ma mantiene deduplica e impone operator_ack=True
        if tool == "reset_estop":
            ok, reason = self._d.reset_estop(operator_ack=req.get("args", {}).get("operator_ack") is True)
            return self._record(req, "OK" if ok else "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), reason)

        # 3. Priorità 1: rilevazione Watchdog e NaN
        if self._d.check_watchdog(snap["t"]) or snap.get("has_nan_state", False):
            self._d.estop("watchdog_or_nan")
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "watchdog_or_nan")

        # 4. Osservazione e riosservazione in sola lettura: consentono di interrogare lo stato reale in UNKNOWN_STATE o caduta
        pre = req.get("preconditions", {})
        if tool == "get_observation":
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "observed")
        if tool == "resolve_unknown_state":
            ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
            if not ok_obs:
                return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
            self._d.set_unknown_state(False, "reobserved_fresh_state")
            return self._record(req, "OK", ver_before, snap.get("t_stamp"), "unknown_state_resolved")

        # 5. Lock ottimistico, blocco E-stop e isolamento UNKNOWN_STATE
        if req["expected_state_version"] != ver_before:
            return self._record(req, "STALE_PLAN", ver_before, snap.get("t_stamp"), "state_version_mismatch")
        if snap.get("estop_latched"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "estop_latched")
        if snap.get("unknown_state"):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "unknown_state_locked")

        # 6. Età del fotogramma (fail-closed) e prelazione da caduta (Priorità 2)
        ok_obs, obs_reason = self._obs_fresh_and_finite(snap, pre.get("max_frame_age_s", 0.25))
        if not ok_obs:
            self._d.safe_crouch_or_stop(obs_reason)
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), obs_reason)
        if not snap.get("is_upright", False) and tool != "stand_up":
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "fallen_require_stand_up")
        if tool != "recover_relocalize" and snap.get("loc_residual_m", math.inf) > pre.get("max_localization_residual_m", 0.045):
            return self._record(req, "REJECTED_PRECONDITION", ver_before, snap.get("t_stamp"), "localization_diverged")

        # 7. Esecuzione abilità: azzeramento cache di fase e LSTM prima della commutazione; timeout su contatto -> UNKNOWN_STATE
        self._d.reset_policy_caches()
        side_effect: SideEffect = req["side_effect_class"]
        try:
            res = self._d.run_skill(tool, req.get("args", {}), float(req["timeout_s"]))
        except TimeoutError:
            self._d.safe_crouch_or_stop("skill_timeout")
            if side_effect == "irreversible_contact":
                self._d.set_unknown_state(True, f"{tool}_timeout")
                return self._record(req, "UNKNOWN_STATE", ver_before, snap.get("t_stamp"), "timeout_unknown_state")
            return self._record(req, "TIMED_OUT", ver_before, snap.get("t_stamp"), "timeout_safe_stop")
        return self._record(req, "OK", ver_before, res.get("t_stamp"), "skill_executed_pending_verify")
```

> **Nota**: il blueprint precedente contrassegna volutamente l'esito finale come `skill_executed_pending_verify`; il diritto effettivo di far avanzare la fase spetta al `TemporalVerifier` indipendente a due fotogrammi della sezione successiva, impedendo qualsiasi autocertificazione da parte dell'attuatore di basso livello.

## 4. Ciclo chiuso ReAct e ripianificazione delle anomalie \{#replanning}

Nel mondo fisico reale gli imprevisti sono inevitabili (caduta da spinta, slittamento plantare, scivolamento dell'oggetto o occlusione visiva). La pianificazione ad alto livello non può ridursi a uno script a ciclo aperto eseguito una volta sola, ma deve adottare un ciclo chiuso con verifica indipendente **Observe → Think → Act → Independent Verify**:

```mermaid
flowchart LR
    OBS["Observe<br/>Snapshot non privilegiato con t_stamp originale"] --> THINK["Think (bassa frequenza / guidato da eventi)<br/>RUA/VLM sceglie abilità o ripianifica"]
    THINK --> ACT["Act (via Behavior Tree + Harness)<br/>Verifica gate · azzeramento cache · esecuzione abilità"]
    ACT --> VER["Independent Verify<br/>TemporalVerifier a finestra scorrevole su due fotogrammi"]
    VER -->|"CONTINUE: coerenza su due fotogrammi e postcondizioni soddisfatte"| OBS
    VER -->|"RETRY / RECOVER: entro il budget"| ACT
    VER -->|"ABORT / eccezione pianificatore: max_retries=0"| STOP["safe_crouch_or_stop<br/>claimed_done=false + salvataggio Trace"]
```

1. **Verifica indipendente su finestra scorrevole a due fotogrammi (Dual-Frame Sliding Window)**: un singolo fotogramma può essere ingannato da motion blur, occlusioni momentanee o immagini vecchie in cache. In coerenza con il [Capitolo 2 RUA §4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) (e con l'approccio a finestra scorrevole a doppia vista di `Agentic Robot`) e con la [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox#verifier-state-machine), il verificatore consuma esclusivamente almeno due `ObservationSummary` consecutivi non privilegiati e controlla insieme: **`seq` strettamente crescente**, `t_stamp` sempre diverso da `None` con età entro il limite, residuo di localizzazione entro il limite, stato stazionario del robot e postcondizioni specifiche della fase (ad esempio la presa stabile non si giudica dalla sola chiusura della pinza, ma combinando ampiezza di apertura, contatto/corrente o evidenza visuo-tattile di slittamento).
2. **Divieto di autocertificazione dell'attuatore (No Self-Attestation)**: isolare fisicamente lo stato restituito dall'attuatore dai criteri indipendenti di accettazione. Due gruppi di test su sola CPU in questo repository quantificano direttamente il valore di questa regola:
   - **Confronto su 30 episodi con iniezione di guasti nel corridoio Quaddle** ([Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection), attualmente in cinese): esclusi gli scenari di corridoio bloccato in cui l'arresto è atteso, sia il gruppo `fixed` sia `event` con gate locali attivi raggiungono **`8/8` con zero falsi completamenti**, mentre il gruppo `step` privo di gate che si fida direttamente del ritorno al singolo passo ottiene appena **`2/8` di successi reali con `6` falsi completamenti**;
   - **Confronto su 10 scenari nella Sandbox MCP RUA per bracci robotici** ([Sandbox §4](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results)): la modalità `naive` (autocertificata) raggiunge solo `gt_ok=2/10` con **`8` falsi completamenti**, mentre la modalità `harness` raggiunge `gt_ok=8/10` (i restanti 2 sono scenari fuori inviluppo ed E-stop che richiedono arresto onesto) con **`false_completion=0`**; in particolare nello scenario `rpc_timeout`, `naive` riafferra alla cieca urtando e facendo cadere il cubo (errore `0.33106 m`), laddove `harness` blocca in `UNKNOWN_STATE`, riosserva prima di confermare e depone con precisione (errore `0.00024 m`).
3. **Guardrail di budget e disciplina `PlannerBackend max_retries=0`**:
   - Impostare per ogni singola abilità un timeout wall-clock, contatori indipendenti `retry_max` (per fotogrammi momentaneamente obsoleti o sfocati) e `recover_max` (per deriva o scivolamento), oltre a un budget complessivo di fase (confrontabile con `harness/mission_runner.py` di Quaddle: `--stage-budget` predefinito `60.0 s`, `inspect()` fino a `3` tentativi, `wait_for_fix()` fino a `35` tick = `3.5 s`);
   - **Divieto di ritentare alla cieca un pianificatore cloud lento**: in linea con l'implementazione `PlannerBackend` di Quaddle — `OpenAI(timeout=20, max_retries=0)` abbinata alla whitelist `allowed_actions` — se la chiamata di pianificazione va in timeout (`model_error`) o restituisce un'azione allucinata fuori whitelist (`model_invalid_action`), **non si effettua mai alcun retry automatico**, ma si degrada subito ad `abort` attivando l'arresto sicuro e salvando ingressi e uscite grezzi nel Trace JSONL.
4. **Distinzione tra ripristino nel singolo episodio (Acting) ed evoluzione tra episodi (Evolving)**: se una classe di guasti (ad esempio slittamento cronico, interferenza meccanica o bias di calibrazione) esaurisce ripetutamente il budget di ripristino, aggiungere nel prompt «riprova ancora» è inutile; occorre inviare i Trace strutturati al flusso offline di Building / Evolving descritto nel [Capitolo 3 RUA](/docs/foundations/agentic-robotics/building-and-evolving-agents) per correggere gli asset, ripetere l'identificazione di sistema o ri-addestrare la politica.

## 5. Matrice di autoripristino per anomalie nei compiti umanoidi a lungo orizzonte \{#recovery-matrix}

La tabella seguente integra i vincoli della dinamica bipede, i confini sperimentali verificati nel repository e i contratti runtime RUA, coprendo le **9 classi di guasti** più tipiche nei compiti a lungo orizzonte per umanoidi (tutti i valori quantitativi in tabella rimandano ai documenti o al codice sorgente corrispondenti nel repository; le soglie contrassegnate come valori illustrativi di default architetturale vanno rimisurate su robot reale tramite identificazione di sistema):

| Categoria di anomalia | Segnali caratteristici di attivazione | Gestione gate e idempotenza | Azione Behavior Tree / Verifier | Percorso deterministico di ripristino e confine di abort | Riferimenti verificati nel sito |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Slittamento plantare / degrado attrito / deriva d'imbardata** | Forza tangenziale prossima al cono di attrito statico $F_t \le \mu F_n$; oscillazioni rapide delle braccia generano $\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$ causando torsione plantare o deriva continua di rotta | Intercetta comandi ad alta accelerazione e ampie oscillazioni delle braccia, evitando accelerazione continua dell'instabilità | `RECOVER` (rallentamento locale e stabilizzazione postura) | Commuta su camminata stabile a bassa cadenza o raccoglie le braccia abbassando il CoM, limita l'accelerazione angolare superiore e riallinea la rotta; per limiti a basso attrito si veda lo sweep Flamingo ($\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$); esaurito il budget passa ad `ABORT` | [Equilibrio dinamico bipede](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp) · [Flamingo §5](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (attualmente in cinese) |
| **2. Caduta da spinta e trappola RSI da finta rialzata** | Spinta esterna oltre l'inviluppo di recupero (riferimenti: G1 12-DoF con spinta laterale `pushSpeed=0.55 m/s` mantiene `minZ > 0.65 m`, `minUp > 0.90`; 29-DoF AMP recupera da `300 N`, ma dopo spinta forte da `560 N` a terra fino a `root_z=0.07 m` in `12 s` si solleva solo a `~0.20 m`; MicroDuck cammino `±0.3 m/s` / presa `±0.15 m/s`) | Prelazione Priorità 2; blocca subito `walk_to` / `reach_and_grasp`; azzera cache fase e LSTM `h/c` | `RECOVER` (passa a `stand_up` dedicata) → `ABORT` se fallisce | Invoca `stand_up` dedicata addestrata su distribuzione iniziale multi-postura e regolarizzazione anti-salto mortale; **regola ferrea di accettazione**: disattivare il reset ritardato (vietato mantenere `delay_reset_env_ratio=1.0` / `max_delay_steps=250`, impostare a `1e7`) e registrare in continuo `root_z(t)` e `done/reset` contro il **teletrasporto RSI da finta rialzata**; su fallimento o timeout commuta a `safe_crouch_or_stop` | [Unitree G1 Capitolo 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (attualmente in cinese) · [Equilibrio bipede §3](/docs/practices/humanoid/balance-control/placeholder#rl-push-recovery) |
| **3. Presa a vuoto / scivolamento durante il trasporto** | Pinza chiusa ma apertura, corrente motore, segnale visuo-tattile di slittamento o visione a due fotogrammi mostrano mancata tenuta | Vieta falso completamento della presa; blocca ingresso a mano vuota nel trasferimento e in `place_on` | `RECOVER` (limitato da `recover_max`) | Arresta e rallenta la base, apre la pinza arretrando in sicurezza, richiama `look_at` e scarico 3D per confermare la posa prima di un nuovo tentativo limitato; esaurito il budget segnala onestamente il mancato completamento | [Percezione visuo-tattile e mano robotica articolata](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [Sandbox MCP RUA](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **4. Timeout su contatto irreversibile (`UNKNOWN_STATE`)** | Timeout RPC su `reach_and_grasp`, `place_on`, `stand_up` o apertura/spinta porta (`irreversible_contact`) | **Vietato ritentare alla cieca**; attiva subito `safe_crouch_or_stop` esente da throttling e blocca in `UNKNOWN_STATE`, impedendo ogni strumento di scrittura | `RECOVER` (prima sonda in sola lettura) | Consente solo `resolve_unknown_state` in sola lettura per riosservare presa/verticalità/contatto reali (come `rpc_timeout` nella sandbox, evitando secondi urti che facciano cadere l'oggetto); solo dopo conferma avanza, solleva o passa ad `ABORT` | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [Sandbox MCP RUA](/docs/practices/robot-arm/rua-mcp-sandbox#benchmark-results) |
| **5. Fotogramma obsoleto / timestamp mancante** | `t - t_stamp > max_frame_age_s` (valore predefinito Quaddle/sandbox `0.25 s`), oppure `t_stamp` pari a `None`, `NaN/Inf` o nel futuro | `safe_frame_age` **rifiuta fail-closed**; vietato passare immagini vecchie a VLM/VLA o usarle come prova di completamento | `RETRY` (ricampionamento con backoff limitato) | Invia subito arresto esente da throttling, ricampiona dopo backoff verificando `seq` strettamente crescente (come `combined` in Quaddle che intercetta il primo fotogramma vecchio di `11.3 s`); oltre `retry_max` passa ad `ABORT` | [ODO e timestamp](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) · [Quaddle Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) |
| **6. Deriva odometrica / residuo di localizzazione oltre soglia** | Scostamento tra odometria e stima visiva/Tag/loop-closure oltre il limite (valore predefinito Quaddle/sandbox `0.045 m`) | Blocca prosecuzione di `walk_to` e prese alla cieca, prevenendo urti contro il tavolo o falsi arrivi in stazione | `RECOVER` (arresto e rilocalizzazione) | Arresta subito la base e azzera la cache d'azione, esegue `recover_relocalize` / attende convergenza (limite Quaddle `wait_for_fix` pari a `3.5 s`); oltre il budget passa ad `ABORT` | [Quaddle Capitolo 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [ODO e timestamp](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) |
| **7. Invio duplicato / `STALE_PLAN`** | Ritrasmissione di rete colpisce la stessa `idempotency_key`, oppure E-stop / presa in carico manuale ha avanzato `state_version` | La coda a scrittore singolo riproduce la ricevuta originaria dal registro idempotente; disallineamento di versione respinto subito come `STALE_PLAN` | `CONTINUE` (riproduzione idempotente) o avvio ripianificazione | Azzera doppi spostamenti/spinte (`duplicate_execs=0`) ed esclude la riproduzione di vecchi comandi dopo intervento umano | [RUA §3.1](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) · [Sandbox MCP RUA](/docs/practices/robot-arm/rua-mcp-sandbox) |
| **8. Timeout del pianificatore / azione allucinata** | Errore di rete o timeout LLM/VLM (`model_error`) oppure emissione di azione assente dalla whitelist `allowed_actions` (`model_invalid_action`) | Vietato ritentare alla cieca la pianificazione (come `PlannerBackend` con `timeout=20 s`, `max_retries=0`) | `ABORT` | Degrada subito a `safe_crouch_or_stop`, registra I/O grezzi completi nel Trace per indagine offline e vieta l'esecuzione di azioni non registrate | [Quaddle Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#live-llm) (attualmente in cinese) |
| **9. E-stop / Watchdog / anomalia numerica NaN** | Arresto manuale, interruzione heartbeat (valore predefinito `OpenCatBridge`/sandbox `watchdog_timeout_s=1.5 s`) oppure `NaN/Inf` in osservazioni/inferenza (es. controllo `nan_state` su MicroDuck) | **Bypass di sicurezza Priorità 1** aggira throttling, deduplica e lock di versione (`cache=False`), bloccando l'E-stop | `ABORT` (blocco di arresto) | Interdice tutti gli strumenti di scrittura non di sicurezza; il ripristino software richiede `reset_estop` con deduplica idempotente e `operator_ack: true`; su umanoidi reali ad alta potenza occorre aggiungere E-stop fisico / interruzione alimentazione STO | [RUA §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Sandbox MCP §4.1](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix) · [CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) |

## 6. Matrice di collegamenti trasversali tra moduli \{#cross-module-links}

Nell'architettura complessiva del tutorial questa pagina funge da snodo tra **intelligenza agentica ad alto livello, controllo dinamico umanoide a corpo intero e involucro deterministico di sicurezza**, collegandosi in entrambe le direzioni ai seguenti moduli pubblicati:

| Ambito correlato | Ingressi ai capitoli del sito | Punto di raccordo con la pianificazione agentica per umanoidi |
| :--- | :--- | :--- |
| **Linea teorica RUA (Capitoli 0–3)** | [0. Introduzione alla serie](/docs/foundations/agentic-robotics/intro) · [1. Da VLA a RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [2. Runtime, contratti MCP e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [3. Building ed Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) | Fornisce la formalizzazione a doppia scala temporale, i sei elementi contrattuali, le equazioni di latenza/età fotogramma/frenata, il `TemporalVerifier` e l'evoluzione offline basata su Trace tra episodi |
| **Percorso completo Unitree G1** (tutti attualmente in cinese) | [Panoramica](/docs/practices/humanoid/unitree-g1/) · [1. Ricompense e dinamica di addestramento](/docs/practices/humanoid/unitree-g1/reward-and-training) · [2. Sim2Sim e LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [3. AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | Fornisce la specifica di reset esplicito `h/c` dell'LSTM stateless `12-DoF`, i confini di spinta AMP `29-DoF` (`300 N / 560 N`) con l'avviso contro la finta rialzata RSI, il Get-Up anti-salto mortale e l'architettura gerarchica GR00T WBC / SONIC |
| **Equilibrio dinamico bipede** | [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) | Poligono di supporto, LIPM / ICP (DCM), estensione CMP con momento angolare centroidale, cono di attrito statico e ricette anti-spinta MicroDuck / Flamingo / G1 |
| **Tracking a corpo intero** | [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) | Tre canali di accoppiamento dinamico arti superiori/inferiori, confronto tra tre backend WBC, formula residua di protezione Sim2Real e checklist pre-lancio Sim2Sim in 7 punti |
| **Percezione visuo-tattile e sincronizzazione temporale** | [Percezione visuo-tattile e mano robotica articolata](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) (attualmente in cinese) | Fornisce le prove posteriori di slittamento e contatto per `reach_and_grasp` / `place_on` e chiarisce gli scarti di timestamp tra frequenze eterogenee e l'immutabilità di `t_stamp` originale |
| **Multi-frequenza edge e bus di comunicazione** | [Deployment edge e architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Esecuzione in tempo reale RTC](/docs/foundations/vla/rtc_realtime_execution) (attualmente in cinese) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) | Isola il ragionamento semantico a bassa frequenza dal consumo dei chunk di azione a media/alta frequenza, dal controllo real-time rigido e dal bus fisico di E-stop / STO |
| **Manipolazione mobile (riferimento cross-piattaforma)** | [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder) | Confronta stazionamento IRM, trasporto a braccio ripiegato, catena estrinseca e matrice delle anomalie RUA a lungo orizzonte nello scenario base su ruote + braccio robotico |
| **Sandbox MCP RUA per bracci robotici** | [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (accesso diretto alla [Matrice sperimentale comparativa §4.1](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)) | Offre un'implementazione eseguibile in Python 3 puro senza dipendenze: FIFO a scrittore singolo, registro idempotente JSONL, `safe_frame_age`, `reset_estop(operator_ack)`, `UNKNOWN_STATE` e `TemporalVerifier` a due fotogrammi |
| **Pratica Quaddle Harness** (tutti attualmente in cinese) | [Capitolo 9: architettura Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) · [Capitolo 10: iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) · [Capitolo 11: ponte OpenCat](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) · [Capitolo 12: identificazione di sistema e accettazione a stadi](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) | Fornisce la matrice di guasti su 30 episodi `fixed/step/event`, `PlannerBackend max_retries=0`, `stop` / `estop` esenti da throttling e i gate di rilascio a stadi Level 0–4 |

## 7. Progetti correlati riproducibili direttamente nel repository \{#hands-on}

Sebbene il repository non distribuisca ancora una pipeline completa VLM ad anello chiuso su umanoide reale a 29-DoF, offre già molteplici punti di ingresso riproducibili da zero GPU al controllo multi-abilità, coprendo ogni strato di questa guida:

- **LLM Tool Calling + ciclo chiuso visivo (confronto introduttivo)** (attualmente in cinese): [CS123 Capitolo 7: controllo linguistico](/docs/practices/quadruped/cs123/llm-control) e [Capitolo 8: inseguimento palla con percezione visiva](/docs/practices/quadruped/cs123/perception) — mostrano come incapsulare l'andatura di base in Tool API e scomporre compiti multi-passo con un ciclo Function Calling / ReAct.
- **Pool di abilità di basso livello bipedi e curriculum learning** (attualmente in cinese): [Tutorial MicroDuck RL](/docs/practices/humanoid/microduck-rl/), [Note sperimentali e movimenti creativi](/docs/practices/humanoid/microduck-rl/experiment-notes) e [Curriculum in 12 passi di salto dell'ostacolo](/docs/practices/humanoid/microduck-rl/wall-curriculum) — costruiscono pesi separati per camminata, rialzata, raccolta, calcio e capovolta insieme a un curriculum di concatenamento delle azioni; occorre precisare con esattezza che **i 18 replay di modalità nello storico non implicano che tutti e 18 i comportamenti abbiano superato l'accettazione di completezza** (si vedano i criteri di selezione a condizioni fisse in `experiment-notes.md`).
- **Locomozione umanoide a scala reale e WBC gerarchico** (attualmente in cinese): [Panoramica controllo motorio Unitree G1](/docs/practices/humanoid/unitree-g1/) e [3. AMP / rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions) — per approfondire il deployment LSTM stateless `12-DoF`, i log reali di spinta AMP `29-DoF` e l'interfaccia gerarchica SONIC Latent Action.
- **Gerarchia VLA leggera e Harness incarnato (riproducibile su quadrupede)** (attualmente in cinese): [Quaddle Capitolo 6: architettura VLA e ingegneria dati](/docs/practices/quadruped/quaddle-mujoco/vla-data), [Capitolo 9: architettura Harness e divisione in cinque componenti](/docs/practices/quadruped/quaddle-mujoco/robot-harness) e [Capitolo 10: iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) — chiudono il ciclo «navigazione → gate di guasto → verifica indipendente → dry-run seriale» su sola CPU (`--skill-backend expert`) oppure con il prerequisito di 10 GB VRAM (SmolVLA).
- **Sandbox di contratti di protocollo e autoripristino su sola CPU (braccio robotico)**: [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) — zero dipendenze di terze parti, esegue in pochi secondi `17` unit test deterministici e il confronto completo su `10` scenari × `naive/harness`, mostrando dal vivo `UNKNOWN_STATE`, riproduzione idempotente e `TemporalVerifier` a due fotogrammi.
- **Laboratorio di simulazione online nel browser a zero configurazione**: apri il [laboratorio di simulazione online](/simulation), seleziona **Unitree G1**, **Unitree H1**, **Unitree H1-2** o **MicroDuck**, guida con `WASD / QE` e premi **`P`** per provare in tempo reale spinte esterne ad anello chiuso e recupero del passo (LSTM / PPO stateless in esecuzione dal vivo in MuJoCo WASM nel browser).

### Dichiarazione sui confini di validazione \{#verification-boundary}

:::note[Dichiarazione di trasparenza e confini di sicurezza su hardware reale]
- **I blueprint architetturali non sono codice distribuito**: il contratto JSON di abilità della Sezione 2, la topologia dell'albero comportamentale e il codice Python di arbitrato dei gate della Sezione 3 sono tutti **blueprint ingegneristici concettuali**, finalizzati a illustrare interfacce e invarianti coerenti con il Capitolo 2 della teoria RUA; non indicano che il repository contenga già un servizio di pianificazione pronto a pilotare un umanoide reale a 29-DoF.
- **Impegno a zero metriche inventate**: questa pagina **non riporta alcun tasso di successo su compiti a lungo orizzonte su umanoide reale, latenza di inferenza VLM end-to-end, throughput concorrente né classifiche su benchmark esterni non misurati e verificati nel repository**.
- **Tracciabilità dei parametri verificati**: tutti i valori numerici citati nel testo rimandano rigorosamente alla documentazione e al codice sorgente esistenti nel repository — Quaddle Harness / `OpenCatBridge` (`0.25 s` età fotogramma, `0.045 m` residuo localizzazione, `0.085 m` tolleranza stazione, `60.0 s` budget di fase, `timeout=20 s / max_retries=0`, `watchdog_timeout_s=1.5 s`, 30 episodi `8/8` zero falsi completamenti rispetto a `step` `2/8` con `6` falsi completamenti, primo fotogramma obsoleto `11.3 s` in `combined`); Sandbox MCP RUA per bracci robotici (10 scenari `naive` `gt_ok=2/10, false_completion=8` vs `harness` `gt_ok=8/10, false_completion=0`, errore `rpc_timeout` pari a `0.33106 m` vs `0.00024 m`); Unitree G1 (`pushSpeed=0.55 m/s` nel browser per `12-DoF`, `minZ > 0.65 m`, `minUp > 0.90`, LSTM stateless `127 KB / max_err = 1.19e-6`; `29-DoF` AMP recupero da `300 N` rispetto a caduta `560 N` con risalita a soli `~0.20 m` in `12 s` e trappola del reset ritardato RSI da finta rialzata); MicroDuck (spinta camminata `±0.3 m/s` e presa `±0.15 m/s`, tallone `20 mm` dietro l'asse della caviglia, testa `280 g` pari a circa `38%` della massa totale, limite CoM `±15 mm`, oltre alla precisazione che «i 18 replay di modalità nello storico non implicano che tutti e 18 abbiano superato l'accettazione di completezza»).
- **Prerequisiti per il deployment su robot reale**: prima di alimentare una piattaforma umanoide reale ad alta potenza occorre completare l'identificazione di sistema sull'hardware di destinazione (massa, inerzia, attrito, latenza motori, distanza di arresto in frenata), la calibrazione estrinseca, l'accettazione della rialzata continua con reset ritardato disattivato e avanzare per stadi secondo la [verifica a stadi del Capitolo 12 Quaddle](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese); **nessun E-stop software né guardrail dell'albero comportamentale può sostituire il pulsante fisico di arresto d'emergenza e il circuito hardware Safe Torque Off (STO)**.
:::
