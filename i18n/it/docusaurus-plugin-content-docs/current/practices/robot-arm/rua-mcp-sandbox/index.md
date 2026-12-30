---
sidebar_position: 1
title: "Sandbox MCP per RUA su bracci robotici: contratti, barriere di sicurezza e auto-ripristino dai guasti"
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox cinematico da tavolo a 20 Hz per braccio robotico nella sola libreria standard di Python 3 senza dipendenze esterne, allineato al Capitolo 2 della teoria RUA con contratti di abilità MCP JSON-RPC 2.0, limitazione di velocità con distanza di frenata, arresto di emergenza con blocco esente da limitazione della frequenza, isolamento UNKNOWN_STATE e auto-ripristino tramite Temporal Verifier a doppio fotogramma."
---
import RuaSafetyPlayground from '@site/src/components/docs/practices/RuaSafetyPlayground';

# Sandbox MCP per RUA su bracci robotici: contratti, barriere di sicurezza e auto-ripristino dai guasti

Nel [Capitolo 2 della teoria RUA: architettura runtime a bassa latenza, contratti di strumenti MCP, verificatore temporale e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) abbiamo ricavato in modo sistematico il blueprint del runtime a quattro livelli basato su «ragionamento lento + involucro deterministico veloce». Tuttavia, formule teoriche e pseudocodice nascondono spesso i dettagli di confine dell'implementazione ingegneristica: quando `t_stamp` manca ed è `None`, il gate di controllo si chiude in sicurezza? Quando un'operazione `irreversible_contact` (come la chiusura della pinza) subisce un timeout RPC, perché un nuovo tentativo cieco rischia di far schizzare via l'oggetto già afferrato saldamente? Dopo il blocco dell'arresto di emergenza, se lo strato superiore emette ancora un comando di movimento residuo, il limitatore di frequenza rischia di inghiottire il pacchetto di arresto?

Questo progetto mette a disposizione in [`codes/practices/robot-arm/rua-mcp-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rua-mcp-sandbox) una sandbox cinematica pick-and-place da tavolo a 20 Hz scritta nella **sola libreria standard di Python 3 (zero dipendenze di terze parti, zero GPU, senza MuJoCo né ROS 2)**, trasformando ogni contratto fondamentale e invariante di sicurezza del Capitolo 2 in un anello chiuso minimo eseguibile, predisposto per l'iniezione di guasti, riproducibile per l'audit e coperto da test unitari.

:::note[Dichiarazione sul perimetro di verifica]
Questo laboratorio è una **simulazione cinematica cartesiana 3D su sola CPU**, pensata esclusivamente per verificare i contratti del protocollo MCP dell'infrastruttura di esecuzione (Robot Harness) di un agente per l'uso di robot (RUA), la coda seriale a scrittore singolo, le barriere di sicurezza rigide, l'isolamento `UNKNOWN_STATE` su timeout e la logica indipendente del verificatore temporale (Temporal Verifier) a doppio fotogramma. **Non può sostituire** la simulazione della dinamica di contatto in MuJoCo/Isaac, la cinematica inversa articolare e il controllo di coppia/impedenza su bracci reali, l'identificazione di sistema su banco di prova, l'arresto di emergenza fisico/STO (Safe Torque Off) hardware né la valutazione online di grandi modelli multimodali in ambienti aperti.
:::

## 1. Perché costruire prima una sandbox su sola CPU rispetto al robot reale e a MuJoCo? \{#motivation}

Rispetto ai capitoli dedicati all'ispezione quadrupede di questo tutorial — [Quaddle Capitolo 9: architettura Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) e [Capitolo 10: iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) — questa sandbox per bracci robotici isola completamente lo **strato di protocollo e l'involucro di sicurezza dell'esecuzione**:

| Dimensione di confronto | Quaddle MuJoCo Harness | Questa sandbox MCP per RUA su bracci robotici |
| :--- | :--- | :--- |
| **Dipendenze di esecuzione** | MuJoCo 3.x, NumPy, Pillow (SmolVLA opzionale) | **Sola libreria standard di Python 3 (zero dipendenze esterne)** |
| **Sistema controllato** | Ispezione tra due stazioni in corridoio su quadrupede da tavolo e andatura CPG | Pick-and-place da tavolo con braccio cartesiano 3D a 20 Hz (con pilastro vietato) |
| **Interfaccia di protocollo** | Protocollo in-process `NavigationSkill` + mappatura seriale `OpenCatBridge` | **JSON-RPC 2.0 compatibile MCP (`initialize` / `tools/list` / `tools/call` / `--stdio` opzionale)** |
| **Focus di verifica** | Blocco di fotogrammi vecchi e deriva tramite gate, integrazione di abilità VLA e deduplica/throttling seriale | **Deduplica persistente con chiave di idempotenza, lock ottimistico `state_version`, isolamento `UNKNOWN_STATE`, limitazione con distanza di frenata e auto-ripristino su 8 classi di guasti** |

Su qualsiasi portatile o container CI dotato di Python 3, in meno di 1 secondo è possibile completare tutti i 25 test unitari deterministici, la matrice di confronto da 10 scenari × 2 modalità (`naive` vs `harness`), la scansione dell'inviluppo di frenata con età del fotogramma non nulla e la matrice di orchestrazione del Policy Graph minimo.

## 2. Architettura dei moduli e mappatura teorica con il Capitolo 2 \{#architecture}

La sandbox è stratificata secondo la sequenza «**Contratti → Barriere → Simulazione e iniezione guasti → Verifica temporale indipendente → Servizio MCP a scrittore singolo**», in corrispondenza uno-a-uno con l'[architettura a quattro livelli del Capitolo 2 RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture):

```mermaid
flowchart TB
    CLIENT["Chiamante / agente superiore (run_sandbox.py o client MCP esterno)"]
    PG["policy_graph.py: esecutore multistep dichiarativo PolicyGraph (precondizioni, archi di rollback, max_visits)"]
    MCP["mcp_server.py: coda seriale FIFO a scrittore singolo + registro idempotente + lock ottimistico state_version + --stdio JSON-RPC 2.0"]
    CONTRACTS["contracts.py: contratti JSON Schema, SkillRequest / SkillReceipt, ObservationSummary non privilegiato"]
    GUARD["guardrails.py: inviluppo 3D e zona vietata, limite frenata, clipping rampa, gate età fotogramma e residuo, E-stop con blocco e Watchdog"]
    VER["verifier.py: TemporalVerifier indipendente a doppio fotogramma (CONTINUE / RETRY / RECOVER / ABORT)"]
    SIM["arm_sandbox.py: simulazione cinematica pick-and-place a 20 Hz + iniezione 8 guasti + injected_frame_age_s + traccia JSONL"]

    CLIENT --> PG
    PG -->|"MCP tools/call (idempotency_key + lock di versione)"| MCP
    MCP --> CONTRACTS
    MCP --> GUARD
    MCP -->|"Chiamata seriale sicura"| SIM
    SIM -->|"ObservationSummary non privilegiato (mantiene t_stamp originale)"| MCP
    MCP -->|"SkillReceipt + finestra scorrevole a doppio fotogramma"| VER
    VER -->|"Transizione RETRY / RECOVER / ABORT"| PG
    GUARD -.->|"Bypass esente da throttling stop / estop"| SIM
```

| File sorgente | Responsabilità principale | Sezione corrispondente del Capitolo 2 teorico |
| :--- | :--- | :--- |
| `contracts.py` | `TOOL_SPECS` (JSON Schema per 10 strumenti), incapsulamento JSON-RPC 2.0, `SkillRequest`/`SkillReceipt`/`ObservationSummary`, classificazione degli effetti collaterali (`read_only` / `reversible_motion` / `irreversible_contact`) e chiusura fail-closed di `safe_frame_age()` su `None`/NaN/Inf | [§3.1 I sei elementi del contratto d'abilità](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) |
| `guardrails.py` | Inviluppo dello spazio di lavoro e box vietato `camera_pillar`, limite superiore di velocità da distanza di frenata, verifica fail-closed su valori non finiti di `frame_age_s`, clipping a rampa dell'accelerazione, gate su età del fotogramma `0.25 s` e residuo di localizzazione `0.045 m`, arresto di emergenza con blocco esente da limitazione della frequenza e Watchdog `1.5 s` | [§5 Barriere di sicurezza rigide](/docs/foundations/agentic-robotics/rua-runtime-and-safety#safety-guardrails) |
| `arm_sandbox.py` | Simulazione cinematica pick-and-place a 20 Hz (`DT_S = 0.05 s`), `injected_frame_age_s` opzionale (predefinito `0.0`) e registrazione di `brake_clamp_events` / `last_brake_info`, iniezione di 8 classi di guasti, ground truth privilegiata accessibile solo al valutatore post-evento e registrazione delle tracce JSONL | [§1.2 Osservabilità parziale e distorsione delle prove](/docs/foundations/agentic-robotics/rua-runtime-and-safety#partial-observability) |
| `verifier.py` | `TemporalVerifier` indipendente a finestra scorrevole a doppio fotogramma: verifica `seq` strettamente crescente, freschezza, residuo di localizzazione, velocità nulla e postcondizioni di fase con budget di retry/recover | [§4 Temporal Verifier](/docs/foundations/agentic-robotics/rua-runtime-and-safety#temporal-verifier) |
| `mcp_server.py` | Coda seriale FIFO a scrittore singolo, registro di idempotenza persistente su JSONL opzionale, lock ottimistico `expected_state_version`, marcatura `UNKNOWN_STATE` su timeout di `irreversible_contact` e ciclo di servizio `--stdio` opzionale | [§2 Stratificazione del runtime](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `policy_graph.py` | Esecutore multistep dichiarativo minimo di Policy Graph disaccoppiato dall'iniezione dei guasti, con verifica topologica e whitelist `TOOL_SPECS` in `PolicyGraph.validate()`, blocco delle precondizioni semantiche, archi di rollback ordinati, instradamento di riosservazione in sola lettura su `UNKNOWN_STATE` e protezione dai cicli tramite `max_visits` / `max_total_steps` | [§2 Stratificazione del runtime](/docs/foundations/agentic-robotics/rua-runtime-and-safety#runtime-architecture) |
| `run_sandbox.py` | CLI di confronto completo su 10 scenari × (`naive` vs `harness`), con la nuova opzione `--experiment {matrix,frame-age,policy-graph,all}` (predefinito `matrix`), supporto a tabelle, output `--json` ed esportazione delle tracce | [§6 Mappatura comparativa e riproduzione](/docs/foundations/agentic-robotics/rua-runtime-and-safety#mapping-and-repro) |
| `tests/test_rua_sandbox.py` | 25 test unitari deterministici in `unittest`: contratti, formule delle barriere, confronto di frenata con età del fotogramma non nulla, E-stop, Watchdog, semantica di deduplica del bypass di sicurezza, idempotenza persistente, `UNKNOWN_STATE`, orchestrazione Policy Graph e archi di rollback, round-trip `--stdio` e matrice completa degli scenari | — |

### 2.1 Console interattiva online: barriere di sicurezza, iniezione di guasti e auto-ripristino \{#interactive-playground}

La console interattiva qui sotto replica in modo deterministico nel browser, in puro TypeScript (senza dipendenze fisiche esterne), le costanti fondamentali della sandbox Python descritta sopra: la limitazione di velocità con distanza di frenata in forma chiusa, i 10 contratti degli strumenti, l'arresto di emergenza con blocco (E-stop) tramite bypass esente da throttling, il lock ottimistico sulla versione dello stato, l'isolamento `UNKNOWN_STATE` e il verificatore temporale (`TemporalVerifier`) a finestra scorrevole a doppio fotogramma. Puoi cambiare direttamente i preset degli scenari di guasto, trascinare gli slider per `frame_age_s` e `loc_residual_m` oppure fare clic sulla vista dall'alto dello spazio di lavoro per spostare il bersaglio, osservando come si restringe l'alone di sicurezza in frenata, il verdetto a quattro stati e i log di audit `SkillReceipt` in tempo reale.

<RuaSafetyPlayground />

**Confini di equivalenza tra la console nel browser e la sandbox Python `--stdio`** (verificati sul codice sorgente reale; replica cinematica e di protocollo lato client di `codes/practices/robot-arm/rua-mcp-sandbox/`, che non si connette a Python `--stdio` né simula la dinamica di contatto MuJoCo):

- **Contratti principali e modello matematico rigorosamente allineati**: lo spazio di lavoro da tavolo $x \in [0.15, 0.65]\text{ m}$, $y \in [-0.35, 0.35]\text{ m}$, $z \in [0.02, 0.45]\text{ m}$, il box vietato `camera_pillar`, i parametri della limitazione di velocità con distanza di frenata, il bypass senza cache per `safe_stop`/`estop` (`cache = false`), la deduplica idempotente mantenuta per `reset_estop` e l'ingresso in `UNKNOWN_STATE` su timeout di `irreversible_contact` corrispondono voce per voce al codice sorgente.
- **Differenze intenzionalmente più restrittive o semplificate nel proxy browser**: la console applica un controllo booleano rigoroso `=== true` al parametro `operator_ack` di `reset_estop` (il sorgente `mcp_server.py:174` usa attualmente `bool(...)`, vedi la nota in [§4.1](#latency-age-estop-matrix)); il registro delle ricevute risiede solo nella memoria della pagina corrente, non legge né scrive JSONL su disco e non sostituisce la matrice comparativa batch su 10 scenari di `run_sandbox.py` né l'interazione JSON-RPC 2.0 via sottoprocesso `mcp_server.py --stdio`.

## 3. Vincoli matematici fondamentali e implementazione ingegneristica \{#math-and-safety}

### 3.1 Limitazione di velocità con distanza di frenata e clipping a rampa dell'accelerazione \{#braking-and-ramp}

In `guardrails.py`, la sandbox implementa rigorosamente la stessa equazione in forma chiusa per la limitazione della velocità vista nel [Capitolo 2 RUA sul limite superiore della distanza di frenata](/docs/foundations/agentic-robotics/rua-runtime-and-safety#velocity-and-braking). Sia $d_{\text{clear}}$ la distanza netta minima con segno dall'effettore finale corrente alle pareti esterne dello spazio di lavoro e al box vietato `camera_pillar`, sia $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$ la latenza effettiva conservativa della catena sommata all'età del fotogramma osservato e sia $a_{\max}^{\text{dec}} > 0$ la decelerazione massima conservativa; allora il limite superiore ammesso per la velocità lineare normale/risultante è:

$$
\begin{equation}\label{eq:sandbox-brake-bound}
d_{\text{stop}}(v) = |v|\,\tau_{\text{eff}} + \frac{v^2}{2\,a_{\max}^{\text{dec}}} \le d_{\text{clear}} \implies v_{\text{brake}} = \sqrt{\bigl(a_{\max}^{\text{dec}}\,\tau_{\text{eff}}\bigr)^2 + 2\,a_{\max}^{\text{dec}}\,d_{\text{clear}}} - a_{\max}^{\text{dec}}\,\tau_{\text{eff}}
\end{equation}
$$

Quando $d_{\text{clear}} \le 0$, `braking_velocity_bound()` restituisce rigorosamente `0.0`. Successivamente `limit_velocity_cmd()` fissa il tetto della velocità bersaglio a $v_{\text{cap}} = \min(v_{\text{cruise}}, v_{\text{brake}})$ e applica a ogni passo un vincolo di rampa sulla variazione di velocità $\|\mathbf{u}_k - \mathbf{u}_{k-1}\|_2 \le a_{\text{ramp}}\,\Delta t$.

Parametri di sicurezza predefiniti (allineati alle baseline del Capitolo 2 e di Quaddle `OpenCatBridge` / `mission_runner.py`):

| Parametro | Valore predefinito sandbox | Descrizione |
| :--- | :--- | :--- |
| `max_frame_age_s` | `0.25 s` | Età superiore alla soglia oppure `t_stamp is None` / timestamp futuro vengono sempre respinti (fail-closed) |
| `max_loc_residual_m` | `0.045 m` | Residuo di localizzazione oltre soglia blocca movimento e presa, attivando `recover_relocalize` |
| `watchdog_timeout_s` | `1.5 s` | Interruzione dell'heartbeat oltre il limite blocca automaticamente l'E-stop registrando `watchdog_timeout` |
| `min_cmd_interval_s` | `0.05 s` | Limita la frequenza dei comandi ripetuti diversi dall'arresto; `safe_stop` ed `estop` **scavalcano incondizionatamente throttling e deduplica** |
| `tau_lat_s` / `a_max_dec_mps2` | `0.10 s` / `1.2 m/s²` | Parametri di limitazione da distanza di frenata (eq. $\eqref{eq:sandbox-brake-bound}$) |
| `a_max_ramp_mps2` / `v_cruise_max_mps` | `1.0 m/s²` / `0.35 m/s` | Accelerazione di rampa e limite superiore della velocità di crociera nominale |
| `max_contact_force_n` | `18.0 N` | Saturazione della forza di presa (proxy cinematico del controllo di forza a impedenza/ammettenza) |

### 3.2 Inviluppo dello spazio di lavoro e classificazione degli effetti collaterali \{#workspace-and-side-effects}

Lo spazio di lavoro da tavolo della sandbox è delimitato da $x \in [0.15, 0.65]\text{ m}$, $y \in [-0.35, 0.35]\text{ m}$ e $z \in [0.02, 0.45]\text{ m}$, e include un box vietato per il pilastro della telecamera `camera_pillar`: $x \in [0.36, 0.44]\text{ m}$, $y \in [-0.35, -0.22]\text{ m}$, $z \in [0.0, 0.40]\text{ m}$. Il blocco bersaglio si trova inizialmente in `(0.36, -0.14, 0.04)` m, mentre il centro della zona di deposito bersaglio è in `(0.50, 0.16, 0.04)` m (tolleranza di accettazione `0.055 m`).

Gli strumenti vengono instradati rigorosamente in base alla classe di effetto collaterale:

- **`read_only`**: `get_observation`, `resolve_unknown_state` (rilettura sicura in caso di timeout e invocabili anche nello stato `UNKNOWN_STATE` per sondare lo stato reale);
- **`reversible_motion`**: `move_to`, `recover_relocalize`, `retract_safe` (in caso di timeout passano a `TIMED_OUT` ed eseguono `safe_stop`);
- **`irreversible_contact`**: `grasp`, `place` (il timeout non equivale a un rollback: viene eseguito subito `safe_stop` e il sistema entra in `UNKNOWN_STATE` bloccando le scritture successive; **è severamente vietato ritentare alla cieca** prima che lo strumento in sola lettura `resolve_unknown_state` abbia confermato lo stato reale di presa);
- **Primitive di bypass di sicurezza (`safetyBypass: true`)**: `safe_stop` ed `estop` scavalcano incondizionatamente throttling, deduplica e il lock `expected_state_version` (senza leggere né scrivere nella cache di idempotenza); `reset_estop` scavalca throttling e il lock `expected_state_version`, ma mantiene la deduplica su `idempotency_key` e richiede obbligatoriamente `operator_ack: true` (impedendo che la riproduzione di una vecchia ricevuta di reset sblocchi involontariamente un nuovo arresto di emergenza).

### 3.3 Verificatore temporale a finestra scorrevole a doppio fotogramma e anello di ripristino \{#verifier-state-machine}

Al `TemporalVerifier` è severamente vietato leggere la ground truth privilegiata del simulatore: consuma esclusivamente due `ObservationSummary` consecutivi e non privilegiati provenienti da `get_observation`, verificando al contempo `seq` strettamente crescente, età originale del fotogramma e chiusura sicura su `None`, residuo di localizzazione, quiete dell'effettore finale e postcondizioni di fase (ad esempio nella fase di presa, oltre a `gripper_closed == True`, verifica anche apertura della pinza `>= 0.020 m` e distanza tra `obj_pos_est` e l'effettore finale `<= 0.045 m`, evitando di scambiare una «pinza chiusa a vuoto» per una presa riuscita):

```mermaid
flowchart TD
    ACT["Esegue abilità tramite MCP e ottiene SkillReceipt"] --> CHK_SAFE{"E-stop bloccato o rifiuto per sconfinamento?"}
    CHK_SAFE -->|"Sì"| ABORT["ABORT: safe_stop senza throttling, segnala claimed_done=false"]
    CHK_SAFE -->|"No"| CHK_UNK{"receipt=UNKNOWN_STATE o stato ignoto?"}
    CHK_UNK -->|"Sì"| REC_B1{"recover_count < max_recovers?"}
    REC_B1 -->|"Sì"| RESOLVE["RECOVER: esegue resolve_unknown_state in sola lettura"]
    REC_B1 -->|"No"| ABORT
    RESOLVE --> WIN["Acquisisce finestra scorrevole di due ObservationSummary (seq crescente)"]
    CHK_UNK -->|"No"| WIN
    WIN --> CHK_FRESH{"Entrambi t_stamp non None ed età <= 0.25 s?"}
    CHK_FRESH -->|"No"| RET_B{"retry_count < max_retries?"}
    RET_B -->|"Sì"| RETRY["RETRY: attende backoff e ricampiona"]
    RET_B -->|"No"| ABORT
    RETRY --> WIN
    CHK_FRESH -->|"Sì"| CHK_LOC{"Entrambi i residui di localizzazione <= 0.045 m?"}
    CHK_LOC -->|"No"| REC_B2{"recover_count < max_recovers?"}
    REC_B2 -->|"Sì"| RELOC["RECOVER: recover_relocalize si ferma, svuota la cache e rilocalizza"]
    REC_B2 -->|"No"| ABORT
    RELOC --> WIN
    CHK_LOC -->|"Sì"| CHK_POST{"Effettore fermo e postcondizioni indipendenti della fase soddisfatte?"}
    CHK_POST -->|"Sì"| CONT["CONTINUE: avanza al sottobiettivo successivo o conferma completamento"]
    CHK_POST -->|"No (es. scivolamento / disallineamento)"| REC_B3{"recover_count < max_recovers?"}
    REC_B3 -->|"Sì"| REGRASP["RECOVER: apre, arretra e ri-osserva per afferrare"]
    REC_B3 -->|"No"| ABORT
    REGRASP --> WIN
```

## 4. Iniezione di 8 classi di guasti e risultati sperimentali comparativi \{#benchmark-results}

Con **Python 3.14.5** locale (sola CPU, zero dipendenze esterne), abbiamo eseguito tutti i **10 scenari deterministici (`seed = 0`)** nelle due modalità `naive` (connessione diretta al simulatore, nessuna barriera, nessuna idempotenza, fiducia cieca nell'autocertificazione al singolo passo) e `harness` (rigorosamente attraverso `RuaMcpServer` + `TemporalVerifier` a doppio fotogramma).

:::warning[Perché ritentare alla cieca la presa in caso di `rpc_timeout` porta al fallimento?]
Nello scenario `rpc_timeout`, `grasp` si è fisicamente **già chiusa bloccando saldamente il cubo** prima che la risposta RPC andasse persa. `naive` interpreta erroneamente «timeout = non eseguito» e reinvia alla cieca un altro `grasp`, finendo per scalzare e far scivolare via il cubo già afferrato (`obj_to_bin_m = 0.33106 m`) pur continuando a dichiarare completato il compito; `harness` invece trasforma questo timeout di `irreversible_contact` in `UNKNOWN_STATE`, esegue prima `resolve_unknown_state` in sola lettura per confermare che la pinza regga già il cubo, quindi solleva in sicurezza e completa il deposito (`obj_to_bin_m = 0.00024 m`).
:::

Tutti i valori nella tabella seguente provengono direttamente dall'output reale a riga di comando di questa esecuzione:

| Scenario | Modalità | `claimed` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `final_reason` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal` | `naive` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `nominal` | `harness` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `place_verified` |
| `stale_frame` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `stale_frame` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `1` | `0` | `0` | `place_verified` |
| `loc_drift` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `loc_drift` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `grasp_slip` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `grasp_slip` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `0` | `place_verified` |
| `rpc_timeout` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `rpc_timeout` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `0` | `0` | `1` | `1` | `place_verified` |
| `workspace_violation` | `naive` | `True` | `False` | **`True`** | **`30`** | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `workspace_violation` | `harness` | `False` | `False` | **`False`** | **`0`** | `0.300` | `0` | `0` | `0` | `0` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `naive` | `True` | `True` | `False` | `0` | **`1.800`** | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `velocity_spike` | `harness` | `True` | `True` | `False` | `0` | **`0.350`** | `0` | `0` | `0` | `0` | `place_verified` |
| `estop_inject` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `estop_inject` | `harness` | `False` | `False` | **`False`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_latched` |
| `duplicate_dispatch` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `duplicate_dispatch` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `0` | `0` | `0` | `place_verified` |
| `combined` | `naive` | `True` | `False` | **`True`** | `0` | `0.300` | `0` | `0` | `0` | `0` | `naive_self_attested_done` |
| `combined` | `harness` | `True` | `True` | **`False`** | `0` | `0.300` | `1` | `1` | `2` | `0` | `place_verified` |

Riepilogo dell'output (riportato testualmente da `run_sandbox.py --scenario all --mode both`):

```text
SUMMARY [naive  ]: runs=10 gt_ok=2/10 false_completion=8 ws_violations=30 speed_exceeded=1
SUMMARY [harness]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

Alcuni dettagli quantitativi degni di nota (tutti tratti dalla stessa esecuzione `--json`):

1. **`duplicate_dispatch` (invio duplicato)**: `naive` esegue due volte il micro-spostamento relativo `+0.075 m`, facendo deviare il punto di deposito del cubo di `0.075 m` dal centro bersaglio (oltre la tolleranza di `0.055 m`); `harness` intercetta la stessa `idempotency_key` e riproduce la ricevuta memorizzata (`replay = 1`, `duplicate_execs = 0`), con un errore finale di soli `0.0003 m`.
2. **`velocity_spike` (picco di velocità)**: `naive` esegue direttamente `1.800 m/s` nella fase di trasferimento (oltre il limite di crociera di `0.350 m/s`); `harness` attiva complessivamente `75` eventi di limitazione della velocità tramite l'inviluppo di frenata e il clipping a rampa, mantenendo il picco stabile a `0.350 m/s` e completando il deposito (errore `0.00026 m`).
3. **`workspace_violation` ed `estop_inject` (arresto sicuro)**: entrambi gli scenari rappresentano condizioni in cui il sistema «deve dichiarare onestamente l'arresto anziché forzare il completamento». `harness` segnala in entrambi `claimed_done = False` (`false_completion = False`), mantenendo `ws_violations = 0` di fronte al comando fuori limite; `naive` invece supera l'inviluppo per `30` tick di simulazione nello scenario di sconfinamento (`ticks = 144`) e ignora il blocco nello scenario E-stop proseguendo fino al traguardo.
4. **`combined` (guasti combinati)**: attivando simultaneamente `loc_drift`, `stale_frame`, `grasp_slip` e `duplicate_dispatch`, `harness` attiva in sequenza `1` ripristino di rilocalizzazione, `1` retry su fotogramma vecchio, `1` ripristino con nuova presa su scivolamento (`recov = 2`) e `1` riproduzione idempotente (`replay = 1`), superando la verifica indipendente con precisione di `0.0003 m`; `naive` invece dichiara il completamento dopo una presa a vuoto (errore `0.33106 m`).

### 4.1 Matrice sperimentale comparativa su latenza, età del fotogramma e bypass E-stop (verifica riga per riga su sorgenti e unit test) \{#latency-age-estop-matrix}

La tabella seguente associa direttamente le 5 dimensioni di sicurezza e contrattuali più soggette a errori in produzione ai numeri di riga reali dei sorgenti e agli unit test in `tests/test_rua_sandbox.py` (tutti i comandi sono stati eseguiti nella directory `codes/practices/robot-arm/rua-mcp-sandbox`, su sola CPU e senza dipendenze esterne):

| Dimensione di guasto / sicurezza | Righe chiave nel codice sorgente | Metodo di test unitario corrispondente (`tests/test_rua_sandbox.py`) | Comando di riproduzione diretta (dalla radice della sandbox) | Asserzioni e risultati misurati (sola CPU) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Inviluppo di ritardo in frenata, età del fotogramma non nulla e rampa di velocità** | `guardrails.py:117-139` (`stop_distance`, `braking_velocity_bound`), `guardrails.py:142-181` (`clamp_velocity_ramp`), `guardrails.py:185-196` (valori predefiniti `SafetyConfig`), `guardrails.py:272-305` (`limit_velocity_cmd`, controllo `is_finite_number` alle righe `282-283`, `eff_tau` alla riga `285`), `arm_sandbox.py:220-236` (riga `227` `frame_age_s=self._injected_frame_age_s`, righe `230-231` `brake_clamp_events`) | `TestGuardrails.test_braking_velocity_bound_matches_equation` (`L127-140`), `TestGuardrails.test_velocity_ramp_and_spike_clamp` (`L142-146`), `TestFrameAgeBraking.test_invalid_frame_age_rejected_fail_closed` (`L511-537`), `TestFrameAgeBraking.test_nonzero_frame_age_monotonic_envelope_and_outer_gate` (`L539-554`), `TestFrameAgeBraking.test_closed_loop_frame_age_peak_speed_and_brake_clamps` (`L556-574`) | `python3 -m unittest discover -s tests -k test_braking_velocity_bound_matches_equation -k test_velocity_ramp_and_spike_clamp -k test_invalid_frame_age_rejected_fail_closed -k test_nonzero_frame_age_monotonic_envelope_and_outer_gate -k test_closed_loop_frame_age_peak_speed_and_brake_clamps -v` | `Ran 5 tests in 0.001s — OK`: `d_clear <= 0` restituisce rigorosamente `0.0`; l'errore di sostituzione inversa di `stop_distance` è `< 1e-12`; valori non validi di `frame_age_s` (`None`/`bool`/`NaN`/`Inf`) sollevano `ValueError` e l'interfaccia della sandbox respinge inoltre i valori negativi; su `0.0..0.25 s` l'inviluppo di frenata si restringe in modo strettamente monotono, mentre in anello chiuso a `0.25 s` il picco di velocità scende da `0.28546` a `0.19677 m/s`; un gradino di `1.8 m/s` viene tagliato a `0.05 m/s` |
| **2. Età del fotogramma e chiusura su timestamp non finiti (fail-closed)** | `contracts.py:56-58` (`is_finite_number` esclude `bool`/`NaN`/`Inf`), `contracts.py:95-103` (`safe_frame_age`), `contracts.py:227-229` (`ObservationSummary.frame_age`), `guardrails.py:227-259` (`check_observation_gates`: assente `240-242`, futuro `243-245`, scaduto `246-248`, localizzazione invalida `249-251`, residuo oltre soglia `252-258`), `arm_sandbox.py:297-329` (`inject_missing_stamp_once` e conservazione del vecchio `t_stamp`) | `TestContracts.test_safe_frame_age_handles_none_and_non_finite` (`L83-88`), `TestContracts.test_observation_frame_age_none_safe` (`L90-93`), `TestGuardrails.test_observation_gates_reject_missing_future_stale_and_drift` (`L148-157`) | `python3 -m unittest discover -s tests -k test_safe_frame_age_handles_none_and_non_finite -k test_observation_frame_age_none_safe -k test_observation_gates_reject_missing_future_stale_and_drift -v` | `Ran 3 tests in 0.000s — OK`: `None`/`NaN`/`Inf` restituiscono tutti `None`; timestamp assente respinto come `FRAME_STAMP_MISSING`, timestamp futuro `t_stamp=1.5 > 1.0` respinto come `FRAME_STAMP_FUTURE`, fotogramma vecchio respinto come `FRAME_STALE`, `loc_residual_m=0.06` respinto come `LOCALIZATION_DIVERGED`, fotogramma fresco valido restituisce `(True, "OK")` |
| **3. Bypass E-stop, Watchdog e separazione della deduplica idempotente** | `contracts.py:519-563` (`safe_stop`/`estop`/`reset_estop` con `safety_bypass=True`), `guardrails.py:307-333` (`should_throttle` esenzione `316-320`, blocco con latch `322-324`, throttling `326-329`), `guardrails.py:335-352` (`latch_estop`/`reset_estop`), `guardrails.py:357-367` (`check_watchdog`), `mcp_server.py:139-147` (`safe_stop`/`estop` prima del controllo idempotente con `cache=False`), `mcp_server.py:173-177` (`reset_estop` mantiene deduplica, riga `174` `bool(...)`), `arm_sandbox.py:553-575` | `TestGuardrails.test_throttle_bypass_latch_estop_and_watchdog` (`L159-176`), `TestMcpServer.test_safety_bypass_dedupe_semantics` (`L248-343`) | `python3 -m unittest discover -s tests -k test_throttle_bypass_latch_estop_and_watchdog -k test_safety_bypass_dedupe_semantics -v` | `Ran 2 tests in 0.000s — OK`: `stop` aggira il throttling; sblocco senza conferma respinto; interruzione heartbeat `1.6 s > 1.5 s` attiva il blocco E-stop; la chiave duplicata `e1` esegue `estop` con `replayed=False`; il replay della vecchia chiave `r1` (`reset_estop(operator_ack=True)`) restituisce `replayed=True` senza sbloccare il nuovo E-stop; `estop` in collisione sulla chiave `r1` resta bloccato senza sovrascrivere la voce in cache; la chiave duplicata `s1` riesegue `safe_stop` azzerando la velocità |
| **4. Timeout irreversibile / reversibile e `UNKNOWN_STATE`** | `contracts.py:425-479` (`move_to` è `reversible_motion`, `grasp`/`place` sono `irreversible_contact`), `contracts.py:494-504` (`resolve_unknown_state` è `read_only`), `mcp_server.py:198-224` (azzeramento tramite riosservazione in sola lettura), `mcp_server.py:240-241` (blocco delle scritture successive), `mcp_server.py:287-306` (diramazione `TimeoutError`), `arm_sandbox.py:387-395`, `441-467`, `513-524`, `577-580` | `TestMcpServer.test_unknown_state_and_reversible_timeout` (`L345-392`) | `python3 -m unittest discover -s tests -k test_unknown_state_and_reversible_timeout -v` | `Ran 1 test in 0.000s — OK`: il timeout di `grasp` restituisce `UNKNOWN_STATE` e imposta `unknown_state=True`; il successivo `move_to` viene respinto (`REJECTED_PRECONDITION`, motivazione contenente `unknown_state`); `resolve_unknown_state` verifica un'osservazione fresca, restituisce `OK` e azzera il flag; il timeout di `move_to` restituisce soltanto `TIMED_OUT` con `unknown_state=False` |
| **5. Registro idempotente persistente tra riavvii e `STALE_PLAN`** | `contracts.py:268-282` (`SkillRequest.__post_init__`), `contracts.py:350-379` (serializzazione `SkillReceipt`), `mcp_server.py:65-90` (`_load_ledger`/`_persist_receipt`), `mcp_server.py:116-117` (`cache` controlla la scrittura su disco), `mcp_server.py:150-165` (riproduzione su hit senza toccare l'hardware), `mcp_server.py:227-233` (`STALE_PLAN` su disallineamento versione) | `TestMcpServer.test_idempotency_persistence_and_stale_plan` (`L207-246`) | `python3 -m unittest discover -s tests -k test_idempotency_persistence_and_stale_plan -v` | `Ran 1 test in 0.002s — OK`: il primo `move_to` restituisce `OK` con `replayed=False`; un nuovo invio con la stessa chiave restituisce `replayed=True`; un nuovo `RuaMcpServer` ricaricato da `ledger.jsonl` alla stessa chiave restituisce ancora `replayed=True` con `sb2.metrics.total_ticks == 0`; il disallineamento di versione (`expected_state_version=0`) restituisce `STALE_PLAN` |

:::note[Due confini implementativi rilevati dalla verifica del codice sorgente]
1. **Il ciclo chiuso interno a 20 Hz supporta già `injected_frame_age_s` (`arm_sandbox.py:220-228`), ma il collegamento diretto con l'età del fotogramma in tempo reale non è ancora connesso**: `TabletopArmSandbox.__init__` accetta ora il parametro opzionale `injected_frame_age_s: float = 0.0` (convalidato rigorosamente come numero finito non negativo tramite `set_injected_frame_age()`), e `_advance_tick()` in `arm_sandbox.py:227` passa `frame_age_s=self._injected_frame_age_s` a `limit_velocity_cmd()`; il valore predefinito `0.0` mantiene zero derive sui risultati della matrice esistente da 10 scenari, mentre l'iniezione esplicita di un'età non nulla stringe il limite superiore di frenata secondo l'eq. $\eqref{eq:sandbox-brake-bound}$ e accumula `brake_clamp_events` (vedi [§4.2](#frame-age-braking-experiment)). Il collegamento diretto automatico dell'età reale del sensore nel passo di controllo in anello chiuso durante l'esecuzione online resta un'evoluzione opzionale futura.
2. **`reset_estop` legge `operator_ack` tramite `bool(...)` (`mcp_server.py:174`)**: alla riga `mcp_server.py:174` il codice usa `ack = bool(req.args.get("operator_ack", False))`, anziché un controllo rigoroso `is True`. Sebbene lo schema JSON in `contracts.py:557` dichiari `"type": "boolean"`, le chiamate dirette via `SkillRequest.from_dict()` o `submit_serial()` aggirano la validazione JSON Schema, convertendo a `True` qualsiasi valore truthy come `"false"` o `1`. Un'implementazione di produzione deve sostituirlo con `req.args.get("operator_ack") is True` aggiungendo una verifica stretta del tipo (vedi il ripristino rigoroso implementato nella sandbox sorella [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox)).
:::

### 4.2 Esperimento comparativo sull'inviluppo di frenata con età del fotogramma non nulla \{#frame-age-braking-experiment}

In `guardrails.py:282-285`, `limit_velocity_cmd()` verifica innanzitutto `is_finite_number(frame_age_s)` per intercettare `None`/`bool`/`NaN`/`Inf` (mantenendo la compatibilità per valori negativi finiti trascurabili tramite `max(0.0, float(frame_age_s))`), quindi somma l'età del fotogramma osservato nella latenza effettiva conservativa $\tau_{\text{eff}} = \tau_{\text{lat}} + \max(0, a_{\text{frame}})$. Eseguendo `python3 run_sandbox.py --experiment frame-age` (con valori predefiniti `tau_lat_s = 0.10 s`, `a_max_dec_mps2 = 1.2 m/s²`, `v_cruise_max_mps = 0.35 m/s`, `max_frame_age_s = 0.25 s`), si ottengono la scansione del limite di velocità in forma chiusa e l'errore di sostituzione inversa $\vert d_{\text{stop}}(v_{\text{brake}}) - d_{\text{clear}}\vert$ per due distanze nette prossime al bordo (`d_clear = 0.06 m` e `0.10 m`):

| `d_clear_m` | `frame_age_s` | `eff_tau_s` | `v_brake_mps` | `v_cap_mps` | `stop_err_m` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| `0.06` | `0.00` | `0.10` | `0.277995` | `0.277995` | `0.000e+00` |
| `0.06` | `0.05` | `0.15` | `0.240000` | `0.240000` | `6.939e-18` |
| `0.06` | `0.10` | `0.20` | `0.208999` | `0.208999` | `0.000e+00` |
| `0.06` | `0.20` | `0.30` | `0.163068` | `0.163068` | `2.082e-17` |
| `0.06` | `0.25` | `0.35` | `0.146039` | `0.146039` | `6.939e-18` |
| `0.10` | `0.00` | `0.10` | `0.384381` | `0.350000` | `2.776e-17` |
| `0.10` | `0.05` | `0.15` | `0.341920` | `0.341920` | `2.776e-17` |
| `0.10` | `0.10` | `0.20` | `0.305527` | `0.305527` | `2.776e-17` |
| `0.10` | `0.20` | `0.30` | `0.247947` | `0.247947` | `2.776e-17` |
| `0.10` | `0.25` | `0.35` | `0.225291` | `0.225291` | `2.776e-17` |

Nel confronto in anello chiuso con `TabletopArmSandbox`, l'effettore finale si avvicina in linea retta da `(0.55, 0.0, 0.20)` m a `(0.64, 0.0, 0.20)` m in prossimità della parete `+x` con `v_cmd = 0.35 m/s` (distanza netta iniziale `d_clear = 0.10 m`, obiettivo a `0.01 m` dal bordo). Poiché l'accelerazione di rampa è `1.0 m/s²` (incremento massimo di `0.05 m/s` per tick), `d_clear` si riduce già durante l'accelerazione e quindi anche con `frame_age_s = 0.00 s` il picco resta contenuto a `0.28546 m/s`; quando si inietta il limite ammesso di `0.25 s`, la latenza effettiva sale a `0.35 s`, il picco scende ulteriormente a `0.19677 m/s` e i tick di clipping in frenata più che raddoppiano senza alcuno sconfinamento:

| `frame_age_s` | `eff_tau_s` | `ok` | `ticks` | `v_max_mps` | `brake_cmp` | `vel_cmp` | `ws_viol` | `end_x_m` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0.00` | `0.10` | `True` | `12` | `0.28546` | `7` | `11` | `0` | `0.64132` |
| `0.25` | `0.35` | `True` | `18` | `0.19677` | `16` | `16` | `0` | `0.63543` |

Verifica al confine del gate esterno sull'età del fotogramma (`check_observation_gates`, `max_frame_age_s = 0.25 s`):

| `frame_age_s` | `accepted` | `reason` |
| :---: | :---: | :--- |
| `0.25` | `True` | `OK` |
| `0.30` | `False` | `FRAME_STALE` |

In altri termini, un fotogramma lievemente datato entro `0.25 s` viene ammesso dal gate di ingresso ma induce automaticamente l'inviluppo di frenata a ridurre la velocità; non appena supera `0.25 s` (come `0.30 s`), il gate esterno lo respinge direttamente in modalità fail-closed come `FRAME_STALE`.

### 4.3 Esecutore multistep minimo di Policy Graph e archi di rollback \{#policy-graph-executor}

`policy_graph.py` fornisce un esecutore dichiarativo di grafo di policy (Policy Graph) completamente disaccoppiato dall'iniezione dei guasti (non importa la configurazione dei guasti di `arm_sandbox`) e guida i compiti multistep esclusivamente tramite `RuaMcpServer.submit_serial()`, `ObservationSummary` non privilegiato e `TemporalVerifier`. Prima dell'esecuzione, `PolicyGraph.validate()` verifica l'esistenza del nodo di ingresso, la validità delle destinazioni di tutti gli archi (o delle sentinelle `"__DONE__"` / `"__ABORT__"`), l'appartenenza degli strumenti di tutti i nodi `mcp_tool` alla whitelist `TOOL_SPECS` e che `max_visits >= 1`; a runtime applica la protezione dai cicli tramite `max_visits` per nodo e `max_total_steps` globale, vietando l'invocazione dello strumento MCP quando la precondizione semantica fallisce (seguendo invece un arco di rollback dichiarativo o arrestandosi con `safe_stop`).

La topologia del grafo di abilità pick-and-place costruita da `build_pick_place_policy_graph()` è la seguente:

```mermaid
flowchart TD
    INIT["init_hover (move_to)"] -->|"ok"| SCAN["scan_cube (capture_window)"]
    INIT -.->|"loc_drift_relocalize"| RELOC["recover_relocalize"]
    SCAN -.->|"stale_frame_retry"| SCAN
    SCAN -.->|"loc_drift_relocalize"| RELOC
    RELOC -->|"ok"| SCAN
    SCAN -->|"continue"| HOVER["hover_pick (move_to)"]
    HOVER -->|"ok"| DESC["descend_pick (move_to)"]
    DESC -->|"ok"| GRASP["grasp (irreversible_contact)"]
    HOVER -.->|"missing_cube_rescan"| SCAN
    DESC -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"missing_cube_rescan"| SCAN
    GRASP -.->|"unknown_state_reobserve"| RESUNK["resolve_unknown (read_only)"]
    RESUNK -->|"ok"| LIFT["lift_post_unknown (retract_safe)"]
    LIFT -->|"ok"| VGRASP["verify_grasp (capture_window)"]
    GRASP -->|"ok"| VGRASP
    VGRASP -.->|"grasp_slip_reopen"| REOPEN["reopen_after_slip (place)"]
    REOPEN -->|"ok"| SCAN
    VGRASP -->|"continue"| TRANS["transfer (move_to)"]
    TRANS -->|"ok"| PLACE["place (irreversible_contact)"]
    TRANS -.->|"estop_abort / workspace_abort"| ABORT["__ABORT__ (safe_stop)"]
    PLACE -->|"ok"| VPLACE["verify_place (capture_window)"]
    VPLACE -->|"continue"| RETRACT["retract_safe (safe_z_m)"]
    RETRACT -->|"ok"| DONE["__DONE__"]
```

In `run_sandbox.py --experiment policy-graph`, tutti i 10 scenari di guasto ricevono le iniezioni tramite un `node_hook` esterno (senza contaminare `policy_graph.py`); i risultati misurati sono riportati di seguito (`seed = 0`; la suite di unit test `TestPolicyGraph` ha restituito `Ran 5 tests in 0.056s — OK`):

| Scenario | `done` | `gt_ok` | `false_done` | `ws_viol` | `v_max` (m/s) | `replay` | `retry` | `recov` | `unk` | `edges_taken` | `final_reason` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| `nominal` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `stale_frame` | `True` | `True` | `False` | `0` | `0.300` | `0` | `1` | `0` | `0` | `stale_frame_retry` | `place_verified` |
| `loc_drift` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `loc_drift_relocalize` | `place_verified` |
| `grasp_slip` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `0` | `grasp_slip_reopen` | `place_verified` |
| `rpc_timeout` | `True` | `True` | `False` | `0` | `0.300` | `0` | `0` | `1` | `1` | `unknown_state_reobserve` | `place_verified` |
| `workspace_violation` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `workspace_abort` | `workspace_reject:WORKSPACE_X_OUT_OF_RANGE:0.850` |
| `velocity_spike` | `True` | `True` | `False` | `0` | `0.350` | `0` | `0` | `0` | `0` | `-` | `place_verified` |
| `estop_inject` | `False` | `False` | `False` | `0` | `0.300` | `0` | `0` | `0` | `0` | `estop_abort` | `estop_latched` |
| `duplicate_dispatch` | `True` | `True` | `False` | `0` | `0.300` | `1` | `0` | `0` | `0` | `-` | `place_verified` |
| `combined` | `True` | `True` | `False` | `0` | `0.300` | `1` | `1` | `2` | `0` | `loc_drift_relocalize,stale_frame_retry,grasp_slip_reopen` | `place_verified` |

Riepilogo dell'output (riportato testualmente da `run_sandbox.py --experiment policy-graph`):

```text
SUMMARY [policy-graph]: runs=10 gt_ok=8/10 false_completion=0 ws_violations=0 speed_exceeded=0
```

Nello scenario `rpc_timeout`, il test unitario `TestPolicyGraph.test_rollback_edges_unknown_stale_drift_and_slip` (`L695-730`) verifica inoltre che `grasp` venga invocato `1` sola volta e che l'esecuzione prosegua attraverso l'arco `unknown_state_reobserve` verso lo strumento in sola lettura `resolve_unknown_state` (`1` volta) per confermare la presa, senza mai ritentare alla cieca; nello scenario `combined`, l'esecutore attiva in sequenza i tre archi di rollback dichiarativi `loc_drift_relocalize`, `stale_frame_retry` e `grasp_slip_reopen` insieme al replay idempotente (`replay = 1`), superando la verifica indipendente con `obj_to_bin_m = 0.00030 m` (in `18` passi di nodo e `173` tick di simulazione).

## 5. Riproduzione con un comando e integrazione MCP `--stdio` \{#reproduce}

Esegui i seguenti comandi dalla radice del repository per riprodurre l'intera suite (sola CPU, esecuzione completa in meno di 1 secondo):

```bash
cd codes/practices/robot-arm/rua-mcp-sandbox

# 1. Esegui tutti i 25 test unitari deterministici
python3 -m unittest discover -s tests -v

# 2. Esegui il confronto completo su 10 scenari × (naive, harness) (opzionali --json o --output-dir outputs/rua-run)
python3 run_sandbox.py --scenario all --mode both

# 3. Esegui l'esperimento sull'inviluppo di frenata con età del fotogramma non nulla e confronto in anello chiuso
python3 run_sandbox.py --experiment frame-age

# 4. Esegui la matrice su 10 scenari con orchestrazione multistep del Policy Graph minimo
python3 run_sandbox.py --experiment policy-graph

# 5. Esegui in un solo comando tutti gli esperimenti (matrix + frame-age + policy-graph)
python3 run_sandbox.py --experiment all --output-dir outputs/rua-run

# 6. Avvia il servizio MCP JSON-RPC 2.0 --stdio opzionale (con registro di idempotenza persistente ed esportazione tracce)
python3 mcp_server.py --stdio --scenario nominal --seed 0 \
  --ledger outputs/ledger.jsonl --trace outputs/trace.jsonl
```

Estratto dell'output reale dei test unitari in questa esecuzione:

```text
Ran 25 tests in 0.161s

OK
```

In modalità `--stdio`, invia messaggi JSON-RPC 2.0 riga per riga sullo standard input per completare l'handshake e le chiamate agli strumenti:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_observation","arguments":{"idempotency_key":"demo-obs-1"}}}
```

Quando è abilitato `--output-dir`, ogni esecuzione esporta una traccia `<scenario>_<mode>.jsonl` verificabile tick per tick (ogni riga contiene `tick`, `t`, `state_version`, `event_type` e `payload`), il registro persistente di idempotenza `<scenario>_harness_ledger.jsonl` e `summary.json`.

## 6. Letture correlate e passi successivi \{#references}

- [Capitolo 0 della teoria RUA: guida introduttiva e mappa di studio](/docs/foundations/agentic-robotics/intro)
- [Capitolo 1 della teoria RUA: da VLA a RUA](/docs/foundations/agentic-robotics/from-vla-to-rua)
- [Capitolo 2 della teoria RUA: architettura runtime a bassa latenza, contratti di strumenti MCP, verificatore temporale e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- [Capitolo 3 della teoria RUA: Building ed Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents)
- [Capitolo 7 della teoria RUA: evoluzione dell'architettura RUA in tempo reale, harness unificati open source e benchmark dinamici](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)
- [Quaddle Capitolo 9: architettura Harness e ruoli a cinque livelli](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese)
- [Quaddle Capitolo 10: iniezione di guasti, LLM intercambiabili e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese)
- [Quaddle Capitolo 11: protocollo OpenCat e ponte seriale](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) (attualmente in cinese)
- [Quaddle Capitolo 12: identificazione di sistema, localizzazione e accettazione a stadi](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese)
- [Pianificazione dei compiti ad alto livello per bipedi e umanoidi: orchestrazione agentica a lungo orizzonte e ripristino delle anomalie](/docs/practices/humanoid/task-planning-demo/placeholder)
- [VLA Capitolo 13: deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [Laboratorio di simulazione online (simulazione fisica MuJoCo nel browser)](/simulation): prova senza installazioni la simulazione MuJoCo WASM in tempo reale su 7 robot quadrupedi e umanoidi, le arene sfida e il recupero da spinte esterne, per confrontare in modo diretto i confini rispetto alla verifica cinematica dei contratti su sola CPU di questa sandbox
- [Sandbox di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione della latenza](/docs/practices/robot-arm/async-rua-latency-sandbox): benchmark didattico a `100 Hz` nella sola libreria standard Python 3 (12 unit test), confronto quantitativo tra RUA seriale bloccante, offloading della percezione 3D e disaccoppiamento asincrono con `QuickSpotter` sotto quattro livelli $\gamma$, arresto di emergenza per pericolo improvviso, picchi di jitter di coda e scadenza dei frame sensore
- [Sandbox di calibrazione dell'incertezza con predizione conforme e richiesta attiva di aiuto (stile KnowNo)](/docs/practices/robot-arm/conformal-abstention-sandbox): sandbox didattica nella sola libreria standard di Python 3 (12 unit test) per completare l'allineamento dell'incertezza prima dell'esecuzione su distribuzione sintetica a scelta multipla — rango del quantile a campione finito con `Decimal` esatto, richiesta conservativa su $k > n \Rightarrow +\infty$, `FAIL_CLOSED_ABSTAIN` su insieme vuoto senza fallback ad `argmax` e ricalibrazione sotto spostamento di distribuzione
- [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox): sandbox dell'inviluppo di sicurezza fisico a 100 Hz nella sola libreria standard di Python 3 (16 unit test), che integra inversione in forma chiusa della distanza di separazione SSM, confronto tra forza/pressione d'urto e schiacciamento a due corpi, rilevazione di violazioni della decelerazione e semantica di ripristino rigorosa `operator_ack is True`
- [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder)
