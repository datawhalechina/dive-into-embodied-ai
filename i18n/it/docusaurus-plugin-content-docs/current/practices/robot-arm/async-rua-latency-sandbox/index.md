---
title: "Sandbox di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione della latenza"
sidebar_label: "Sandbox latenza RUA asincrona"
sidebar_position: 5
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox didattica a 100 Hz di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione per compiti sensibili alla latenza nella sola libreria standard di Python 3: confronto tra RUA seriale bloccante, offloading della percezione 3D e disaccoppiamento asincrono in stile FlashRUA (QuickSpotter) sotto quattro modalità di fattore temporale gamma, intercettazione di bersagli mobili, arresto di emergenza su pericolo improvviso, picco di jitter di coda del pianificatore lento e scadenza dei frame sensore, con 12 unit test deterministici e audit di sicurezza AST."
---

# Sandbox di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione della latenza

Nel [Capitolo 7 della teoria RUA: evoluzione dell'architettura RUA in tempo reale, harness unificati open source e benchmark dinamici](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) abbiamo analizzato sistematicamente il **dilemma orizzonte-latenza** (*Horizon–Latency Dilemma*) e introdotto tre gruppi di equazioni fondamentali: la scomposizione della latenza del turno sincrono, il margine di frenata di prelazione asincrona di `QuickSpotter` e il fattore di avanzamento del clock $\gamma$ vincolato allo scorrere del wall-clock. Tuttavia, limitandosi a formule e diagrammi architetturali, restano difficili da verificare in modo intuitivo quattro questioni ingegneristiche cruciali:

1. **Perché le valutazioni con «orologio in pausa offline» mascherano sistematicamente il collasso da latenza?** Nel passaggio da $\gamma = 0$ (`Offline`) a $\gamma \in \{1/8,\, 1/4,\, 1\}$, in che modo il tempo di attesa dell'inferenza lenta si traduce in deriva fisica capace di consumare l'intera finestra di presa su un bersaglio mobile?
2. **Sono sufficienti il solo offloading della percezione 3D e un ragionamento snello** (Architettura B)**?** Quando un pericolo improvviso compare durante l'esecuzione dell'azione, finché la decisione «quando fermarsi» rimane accoppiata al pianificatore lento sullo stesso canale a turni, che cosa accade alla latenza di reazione e alla distanza di frenata?
3. **Anche quando il pianificatore lento è intrinsecamente più lento e subisce un picco di jitter di coda, il disaccoppiamento asincrono** (Architettura C) **riesce comunque a difendere il confine di arresto di emergenza?** Separando il verificatore leggero di arresto `QuickSpotter` e la prelazione su bypass esente da throttling, quanto è forte l'isolamento della distanza di frenata rispetto al jitter del pianificatore?
4. **Che cosa accade se lo stesso `QuickSpotter` incaricato della prelazione legge un frame scaduto, privo di timestamp o bloccato oltre timeout?** Perché è indispensabile abbinarlo a un gate `fail-closed`, all'isolamento dei contatti `UNKNOWN_STATE` e a un ripristino dell'arresto di emergenza con verifica rigorosa `operator_ack is True`, senza mai proseguire silenziosamente?

Per rispondere concretamente, questo laboratorio rende disponibile in [`codes/practices/robot-arm/async-rua-latency-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/async-rua-latency-sandbox) una sandbox didattica di confronto dello scheduling a `100 Hz` (`dt_s = 0.01 s`) scritta nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, senza GPU, VLM, Isaac Sim o MuJoCo), riutilizzando il paradigma di validazione numerica rigorosa, audit di sicurezza AST e avviso didattico di [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) e [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox), con 4 classi di esperimenti riproducibili, esportazione della traccia JSONL per singolo tick in UTF-8 e 12 unit test deterministici in `unittest`.

:::danger[Avviso didattico e confini di applicabilità]
- **Benchmark didattico sintetico deterministico**: tutti i contributi di latenza, le velocità di crociera, le decelerazioni di frenata, i limiti di età del fotogramma e le geometrie degli scenari in questa sandbox sono **parametri segnaposto sintetici esplicitamente dichiarati a scopo didattico**, utilizzabili esclusivamente per comprendere intuitivamente le differenze tra topologie di scheduling ed eseguire unit test deterministici.
- **Dichiarazione di zero equivalenza e zero millantazione**: questa sandbox **non equivale, né pretende o riproduce in alcun modo** i punteggi ufficiali della classifica `RUABench`, i dati sperimentali misurati negli articoli `Fast-RUA` / `FlashRUA` / `RUAcc-3D`, né alcuna latenza reale di inferenza edge su GPU/VLM.
- **Divieto d'uso come sistema di sicurezza certificato**: i moduli software `QuickSpotter` e `SafetyInterlock` **non possono mai sostituire** un controllore di sicurezza certificato, un PLC di sicurezza, circuiti di sicurezza funzionale cablati `STO / SS1`, una valutazione formale dei rischi ISO 10218-1/2:2025 né prove su banco con robot reale comprensive di inerzia dei corpi rigidi e dinamica di contatto.
- **Dichiarazione onesta sul perimetro di verifica**: tutti gli unit test e gli output CLI riportati nel testo provengono testualmente dall'esecuzione reale locale in **Python 3.14.5** (sola CPU, zero dipendenze di terze parti).
:::

## 1. Architettura della sandbox e confronto tra le tre generazioni di scheduling \{#architecture}

La sandbox adotta un'architettura a quattro strati — «**validazione parametri ed equazioni** (`models.py`) → **simulatore deterministico a 100 Hz** (`simulator.py`) → **CLI di riproduzione immediata** (`run_sandbox.py`) → **audit AST e test unitari comportamentali** (`tests/`)» — sintetizzando le [tre generazioni evolutive del Capitolo 7 RUA](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks#evolution-diagram) in tre profili di scheduling confrontabili direttamente in ablazione (`SchedulerProfile`):

```mermaid
flowchart TB
    subgraph A["Architettura A: serial_blocking (RUA seriale bloccante)"]
        direction LR
        A1["Acquisizione osservazione"] --> A2["Geometria 3D mentale + ragionamento prolisso + generazione intera sequenza"]
        A2 --> A3["Esecuzione bloccante"]
        A3 --> A1
    end

    subgraph B["Architettura B: offloaded_serial (offloading 3D + ragionamento snello)"]
        direction LR
        B1["Acquisizione osservazione"] --> B2["Offloading strumenti 3D + ragionamento snello + chiamata compatta"]
        B2 --> B3["Esecuzione sincrona di segmento breve"]
        B3 --> B1
    end

    subgraph C["Architettura C: flash_async_decoupled (disaccoppiamento asincrono azione-arresto)"]
        direction TB
        C1["Pianificatore lento (può essere più lento e tollera jitter di coda)"] --> C2["Flusso di primitive di micro-azione riutilizzabili"]
        C2 --> C3["Attuatore fisico a 100 Hz"]
        C4["Frame di osservazione in tempo reale + t_stamp originale"] --> C5["QuickSpotter verificatore leggero di arresto + gate fail-closed"]
        C5 -->|"Bypass esente da throttling bypass_stop()"| C6["SafetyInterlock (UNKNOWN_STATE / latch E-stop)"]
        C6 -->|"Frenata immediata"| C3
    end
```

### 1.1 Sequenza di prelazione asincrona e interblocco `UNKNOWN_STATE` \{#preemption-sequence}

```mermaid
sequenceDiagram
    participant SP as "Pianificatore lento (Slow Planner)"
    participant EX as "Esecutore di micro-azioni (100 Hz)"
    participant QS as "QuickSpotter + gate età frame"
    participant SI as "SafetyInterlock (bypass senza throttling)"

    SP->>EX: "Invia primitiva di micro-azione riutilizzabile (con classe di effetto collaterale)"
    par Esecuzione asincrona in parallelo
        loop "Monitoraggio in tempo reale (verifica t_mono / t_frame_stamp / spotter_latency_s)"
            QS->>QS: "check_spotter_gate() controlla frame mancante / futuro / scaduto / timeout"
        end
    and Avanzamento continuo
        EX->>EX: "Avanza a 100 Hz lungo +x alla velocità di crociera v_cruise"
    end
    QS->>SI: "Rilevamento pericolo o violazione del gate → bypass_stop(cache=False)"
    SI->>EX: "Salta l'attesa del pianificatore lento; dopo il solo tau_act avvia frenata a decelerazione costante"
    Note over SI,EX: "Se l'effetto collaterale è irreversible_contact, imposta subito UNKNOWN_STATE e blocca le scritture"
    SI-->>SP: "Consente solo ri-osservazione read_only; il ripristino E-stop richiede rigorosamente operator_ack is True"
```

### 1.2 File principali e ripartizione con le sandbox di sicurezza del sito \{#module-overview}

| File sorgente | Responsabilità principale | Simboli / classi chiave |
| :--- | :--- | :--- |
| `models.py` | Avviso didattico, validazione rigorosa dei numeri finiti (respinge `bool`, `None`, `NaN`, `Inf`), tre configurazioni architetturali sintetiche, scomposizione della latenza, deriva del clock, distanza di frenata in forma chiusa, `check_preempt_margin`, gate `fail-closed` sull'età del fotogramma `check_spotter_gate` e `SafetyInterlock` | `TEACHING_DISCLAIMER`, `require_finite_number`, `SchedulerProfile`, `default_profiles`, `compute_turn_latency`, `compute_idle_sim_drift`, `compute_stopping_distance`, `check_spotter_gate`, `SafetyInterlock` |
| `simulator.py` | Simulatore deterministico predefinito a `dt_s = 0.01 s` (`100 Hz`) con integrazione cinematica esatta a decelerazione costante per singolo tick; copre intercettazione di bersagli mobili, arresto su pericolo improvviso, isolamento del jitter di coda e suite di guasti sensore, con esportazione JSONL UTF-8 | `SandboxConfig`, `TraceRecord`, `simulate_moving_target`, `simulate_hazard_stop`, `simulate_stale_observation_suite`, `write_trace_jsonl` |
| `run_sandbox.py` | CLI di riproduzione immediata con supporto a `--experiment {serial_vs_async,sudden_hazard_stop,jitter_spike,stale_observation,all}`, `--json`, `--trace-out`; l'intestazione legge dinamicamente la versione reale di Python e i parametri a runtime | `run_serial_vs_async`, `run_sudden_hazard_stop`, `run_jitter_spike`, `run_stale_observation`, `main` |
| `tests/test_async_rua_latency.py` | 12 unit test deterministici in `unittest` (audit AST su tutti i `.py` per zero dipendenze esterne e divieto di esecuzione dinamica, validazione rigorosa ingressi e confini, coerenza tra forma chiusa e simulazione di frenata, ablazione a quattro livelli di $\gamma$, dominanza rigorosa dell'asincrono, isolamento del jitter, `fail-closed` sui guasti, determinismo bit-a-bit ed esportazione CLI in sottoprocesso) | `TestPureStdlibAndSecurity`, `TestValidationAndClosedFormMath`, `TestSchedulingScenarios`, `TestDeterminismAndCLI` |

| Progetto sandbox | Frequenza e oggetto modellato | Dimensioni di verifica principali | Raccordo con questa sandbox |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` pick-and-place 3D da tavolo come servizio MCP | Contratti JSON-RPC degli strumenti, registro idempotente persistente, `UNKNOWN_STATE`, archi di rollback del Policy Graph e limite di velocità a singolo canale | Focalizzata su **contratti di protocollo ed esecuzione degli strumenti**; questa sandbox esamina la **topologia asincrona pianificazione lenta vs arresto rapido e l'accoppiamento temporale $\gamma$** |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` collisione e inviluppo 1D uomo-robot | Distanza di separazione protettiva SSM, forza/pressione d'urto PFL e schiacciamento, inerzia riflessa, violazione di decelerazione e ritardo del freno | Fornisce i **budget fisici di energia e inviluppo**; questa sandbox quantifica **le differenze di latenza di reazione e superamento dovute alla struttura di scheduling** |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` punto materiale 2D con CBF-QP | Invarianza in avanti per dischi/scatola, stallo simmetrico a punto di sella, `fail-closed` su inammissibilità con deriva e saturazione | Gestisce il **filtraggio sicuro tick per tick del vettore di controllo**; questa sandbox verifica il **disaccoppiamento asincrono azione-arresto RUA a livello superiore** |
| **Questa sandbox `async-rua-latency-sandbox`** | **`100 Hz` 1D bersaglio mobile / pericolo improvviso** | **Confronto di latenza fra tre generazioni architetturali, ablazione deriva temporale `gamma`, isolamento del jitter di coda, `fail-closed` su età fotogramma/timeout monitor** | **Traduce in esperimenti verificabili su sola CPU il disaccoppiamento veloce-lento del [Capitolo 7 RUA](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) e del [Capitolo 13 VLA](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)** |

## 2. Modello matematico e parametri sintetici \{#math-model}

Per evitare conflitti con le etichette delle equazioni nei capitoli già presenti sul sito, tutte le formule di questa sezione utilizzano etichette globalmente univoche `eq:async-rua-*`.

### 2.1 Scomposizione della latenza del turno sincrono e deriva da dilatazione del clock \{#turn-latency-and-dilation}

Per le architetture sincrone a turni (`serial_blocking` e `offloaded_serial`), il tempo totale di un singolo turno «osserva—ragiona—invoca—esegui» si scompone come:

$$
\begin{equation}\label{eq:async-rua-turn-latency}
T_{\text{turn}} = \underbrace{T_{\text{cap}} + T_{\text{geom}} + T_{\text{think}} + T_{\text{gen}} + T_{\text{guard}} + T_{\text{jitter}}}_{T_{\text{wall}}^{\text{agent}}} + T_{\text{exec}}
\end{equation}
$$

dove $T_{\text{wall}}^{\text{agent}}$ è il tempo di wall-clock bloccante durante il quale l'attuatore attende l'uscita dell'inferenza. Nelle valutazioni dinamiche che adottano il fattore di avanzamento temporale fisico $\gamma \in \{0,\, 1/8,\, 1/4,\, 1\}$ (corrispondente alle quattro modalità di temporizzazione della specifica strutturale pubblica di `RUABench`), la durata equivalente di simulazione sprecata a vuoto dal mondo fisico durante ogni attesa sincrona di un turno vale:

$$
\begin{equation}\label{eq:async-rua-clock-dilation}
\Delta t_{\text{sim}}^{\text{idle}} = \gamma \cdot T_{\text{wall}}^{\text{agent}}
\end{equation}
$$

Quando $\gamma = 0$ (`Offline`), si ha $\Delta t_{\text{sim}}^{\text{idle}} \equiv 0$: per quanto lento sia il ragionamento, l'oggetto bersaglio resta congelato durante l'attesa; appena si passa a $\gamma = 1$ (`Online-Real-Time`), ogni secondo di ragionamento consente al bersaglio mobile di sfuggire concretamente dalla finestra di presa di una quantità pari a $v_{\text{target}} \cdot T_{\text{wall}}^{\text{agent}}$.

### 2.2 Distanza di arresto di emergenza in forma chiusa e margine di prelazione asincrona \{#stopping-and-margin}

Sia $v \ge 0$ la velocità di crociera terminale alla comparsa del pericolo, $\tau_{\text{react}} \ge 0$ la latenza totale di reazione prima che il comando di frenata agisca effettivamente sull'attuatore e $a_{\text{brake}} > 0$ la massima decelerazione costante; la distanza totale di arresto in forma chiusa è data dalla somma della **distanza di scorrimento senza frenata** $d_{\text{react}}$ e della **distanza di frenata a decelerazione costante** $d_{\text{brake}}$:

$$
\begin{equation}\label{eq:async-rua-stopping-distance}
d_{\text{stop}} = d_{\text{react}} + d_{\text{brake}} = v\,\tau_{\text{react}} + \frac{v^2}{2\,a_{\text{brake}}}
\end{equation}
$$

Nell'architettura `flash_async_decoupled`, purché la verifica `check_spotter_gate()` abbia esito positivo (timestamp non nulli e finiti, $0 \le t_{\text{mono}} - t_{\text{frame\_stamp}} \le a_{\max}$ e $0 \le \tau_{\text{spot}} \le \tau_{\text{spot}}^{\max}$), il percorso critico di arresto si svincola completamente da $T_{\text{think}}$ e $T_{\text{jitter}}$ del pianificatore lento, risultando determinato esclusivamente dal canale di monitoraggio leggero e di prelazione su bypass:

$$
\begin{equation}\label{eq:async-rua-preempt-margin}
\tau_{\text{react}}^{\text{async}} = a_{\text{spot}} + \tau_{\text{spot}} + \tau_{\text{preempt}} + \tau_{\text{act}} \le \tau_{\text{react}}^{\max},
\qquad
v_{\text{rel}}\,\tau_{\text{react}}^{\text{async}} + \frac{v_{\text{rel}}^2}{2\,a_{\text{brake}}} \le r_{\text{margin}}
\end{equation}
$$

dove $\tau_{\text{act}}$ rappresenta il pavimento di latenza di attuazione su azionamento/bus condiviso dalle tre architetture (valore predefinito sintetico `0.02 s`). Per allineare rigorosamente la simulazione discreta a `100 Hz` con l'equazione in forma chiusa $\eqref{eq:async-rua-stopping-distance}$, il simulatore applica in ogni sotto-passo di frenata da `10 ms` l'integrazione esatta a decelerazione costante $x \leftarrow x + v h - \frac{1}{2}a_{\text{brake}} h^2$ (con $h = \min(\Delta t,\, v/a_{\text{brake}})$).

### 2.3 Tabella dei parametri delle tre architetture sintetiche (parametri segnaposto didattici) \{#synthetic-profiles}

Tutti i parametri nella tabella seguente sono **valori segnaposto sintetici esplicitamente dichiarati a scopo didattico** (valori fisici predefiniti condivisi: `dt_s = 0.01 s`, `v_cruise_mps = 0.40 m/s`, `a_brake_mps2 = 1.60 m/s²`, `tau_act_s = 0.02 s`, `target_start_m = 0.30 m`, `target_speed_mps = 0.05 m/s`, `target_exit_m = 0.85 m`, `intercept_tol_m = 0.035 m`, `hazard_trigger_s = 0.50 s`, `hazard_x_m = 0.36 m`):

| Configurazione architetturale | `t_cap` | `t_geom` | `t_think` | `t_gen` | `t_guard` | `t_exec` | $T_{\text{wall}}^{\text{agent}}$ | Parametri di prelazione asincrona e `QuickSpotter` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`serial_blocking`** | `0.02 s` | `0.40 s` | `0.80 s` | `0.30 s` | `0.01 s` | `0.25 s` | **`1.53 s`** | Disattivato (arresto accoppiato alla pianificazione lenta) |
| **`offloaded_serial`** | `0.02 s` | `0.05 s` | `0.22 s` | `0.08 s` | `0.01 s` | `0.20 s` | **`0.38 s`** | Disattivato (arresto ancora accoppiato alla pianificazione snella) |
| **`flash_async_decoupled`** | `0.02 s` | `0.05 s` | **`0.45 s`** | `0.10 s` | `0.01 s` | `0.06 s` | `0.63 s` (percorso fuori linea) | Attivo: `a_spot=0.02 s`, `tau_spot=0.03 s`, `tau_preempt=0.01 s`, `max_frame_age=0.25 s`, `max_spotter_latency=0.15 s`, invio iniziale prima primitiva `0.08 s` |

> **Confronto progettato intenzionalmente**: il tempo di ragionamento del pianificatore lento in `flash_async_decoupled` (`t_think_s = 0.45 s`) è **impostato volutamente a più del doppio** rispetto a `offloaded_serial` (`0.22 s`). Questo permette di dimostrare quantitativamente che il fattore determinante per il confine di sicurezza nella frenata di emergenza è **se la topologia del flusso di controllo separi la decisione di arresto dal ciclo di pianificazione lenta**, e non semplicemente la compressione del modello principale.

## 3. Risultati sperimentali verificati (sola CPU) \{#experiments}

Tutti gli output seguenti sono stati eseguiti realmente in questa sessione all'interno di `codes/practices/robot-arm/async-rua-latency-sandbox/` utilizzando **Python 3.14.5** (sola CPU, zero dipendenze di terze parti) e trascritti testualmente.

### 3.1 Test unitari deterministici (12 su 12 superati) \{#unit-tests}

Output reale testuale di `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_async_rua_latency.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_async_rua_latency.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clock_dilation_ablation_exposes_offline_illusion (test_async_rua_latency.TestSchedulingScenarios.test_clock_dilation_ablation_exposes_offline_illusion) ... ok
test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed (test_async_rua_latency.TestSchedulingScenarios.test_closed_loop_spotter_timeout_and_missing_stamp_fail_closed) ... ok
test_gamma_dilation_rejects_invalid_inputs (test_async_rua_latency.TestSchedulingScenarios.test_gamma_dilation_rejects_invalid_inputs) ... ok
test_jitter_spike_isolates_async_emergency_stop (test_async_rua_latency.TestSchedulingScenarios.test_jitter_spike_isolates_async_emergency_stop) ... ok
test_serial_vs_async_hierarchy_at_realtime (test_async_rua_latency.TestSchedulingScenarios.test_serial_vs_async_hierarchy_at_realtime) ... ok
test_spotter_gate_exact_boundaries_and_negative_latency (test_async_rua_latency.TestSchedulingScenarios.test_spotter_gate_exact_boundaries_and_negative_latency) ... ok
test_stale_observation_fail_closed_and_unknown_state_isolation (test_async_rua_latency.TestSchedulingScenarios.test_stale_observation_fail_closed_and_unknown_state_isolation) ... ok
test_sudden_hazard_async_strictly_beats_serial_and_offloaded (test_async_rua_latency.TestSchedulingScenarios.test_sudden_hazard_async_strictly_beats_serial_and_offloaded) ... ok
test_rejects_bool_nan_inf_none_and_bad_profile (test_async_rua_latency.TestValidationAndClosedFormMath.test_rejects_bool_nan_inf_none_and_bad_profile) ... ok
test_turn_latency_braking_and_margin_formulas (test_async_rua_latency.TestValidationAndClosedFormMath.test_turn_latency_braking_and_margin_formulas) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.418s

OK
```

### 3.2 Output misurato dei quattro esperimenti \{#cli-results}

Standard output reale testuale di `python3 run_sandbox.py --experiment all`:

```text
=== Async Action-Stop Decoupled RUA Latency Sandbox (Python 3.14.5, 100 Hz, dt=0.01s, stdlib only) ===
Params (synthetic): v_cruise=0.40m/s a_brake=1.60m/s^2 hazard_x=0.36m
Note: Synthetic deterministic teaching benchmark only (stdlib Python). All timing and kinematics parameters are educational placeholders; NOT equivalent to real RUABench scores, published paper timings, or certified functional safety / hardware STO/SS1 systems.

[serial_vs_async] (moving-target interception across clock-dilation modes)
  mode=Offline          gamma=0.0   profile=serial_blocking        ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Offline          gamma=0.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.760s idle_drift=0.0000s err=0.0340m
  mode=Online-Slow      gamma=0.125 profile=serial_blocking        ok=True  esc=False turns=4  sim_t=1.635s idle_drift=0.7650s err=0.0338m
  mode=Online-Slow      gamma=0.125 profile=offloaded_serial       ok=True  esc=False turns=4  sim_t=0.980s idle_drift=0.1900s err=0.0330m
  mode=Online-Slow      gamma=0.125 profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.770s idle_drift=0.0100s err=0.0345m
  mode=Online-Medium    gamma=0.25  profile=serial_blocking        ok=True  esc=False turns=4  sim_t=2.510s idle_drift=1.5300s err=0.0335m
  mode=Online-Medium    gamma=0.25  profile=offloaded_serial       ok=True  esc=False turns=5  sim_t=1.305s idle_drift=0.4750s err=0.0333m
  mode=Online-Medium    gamma=0.25  profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.780s idle_drift=0.0200s err=0.0350m
  mode=Online-Real-Time gamma=1.0   profile=serial_blocking        ok=False esc=True  turns=7  sim_t=12.210s idle_drift=10.7100s err=0.3105m
  mode=Online-Real-Time gamma=1.0   profile=offloaded_serial       ok=True  esc=False turns=6  sim_t=3.370s idle_drift=2.2800s err=0.0325m
  mode=Online-Real-Time gamma=1.0   profile=flash_async_decoupled  ok=True  esc=False turns=14 sim_t=0.850s idle_drift=0.0800s err=0.0345m

[sudden_hazard_stop] (nominal emergency braking without tail jitter)
  profile=serial_blocking        react=1.550s d_react=0.6200m d_brake=0.0500m d_stop=0.6700m x_stop=0.8700m overshoot=0.5100m violated=True
  profile=offloaded_serial       react=0.400s d_react=0.1600m d_brake=0.0500m d_stop=0.2100m x_stop=0.4100m overshoot=0.0500m violated=True
  profile=flash_async_decoupled  react=0.080s d_react=0.0320m d_brake=0.0500m d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[jitter_spike] (slow-planner tail spike +1.20s)
  profile=serial_blocking        react=2.750s d_stop=1.1500m x_stop=1.3500m overshoot=0.9900m violated=True
  profile=offloaded_serial       react=1.600s d_stop=0.6900m x_stop=0.8900m overshoot=0.5300m violated=True
  profile=flash_async_decoupled  react=0.080s d_stop=0.0820m x_stop=0.2820m overshoot=0.0000m violated=False

[stale_observation] all_fail_closed=True stale_stops=5 good_reset=True replay_safe=True
  case=stale_frame      gate_ok=False reason=FRAME_STALE               action=SAFE_STOP verdict=UNKNOWN_STATE
  case=missing_stamp    gate_ok=False reason=INVALID_TELEMETRY         action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=future_stamp     gate_ok=False reason=FRAME_STAMP_FUTURE        action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=spotter_timeout  gate_ok=False reason=SPOTTER_LATENCY_EXCEEDED  action=SAFE_STOP verdict=PREEMPTED_SAFE
  case=closed_loop_0.30 react=0.030s d_stop=0.0620m violated=False reason=FRAME_STALE verdict=UNKNOWN_STATE
```

### 3.3 Evidenze sperimentali e implicazioni ingegneristiche \{#key-takeaways}

| Scenario sperimentale | Risultato chiave misurato | Insidia ingegneristica e implicazione architetturale |
| :--- | :--- | :--- |
| **`serial_vs_async`** (ablazione su quattro livelli $\gamma$) | In `Offline (0×)` tutte e tre le architetture pareggiano esattamente (`0.760 s`, `idle_drift = 0.0000 s`); passando a `Online-Real-Time (1×)`, `serial_blocking` accumula `10.7100 s` di deriva a vuoto e manca il bersaglio (`err = 0.3105 m`), `offloaded_serial` impiega `3.370 s` (deriva `2.2800 s`) riuscendo a intercettarlo, mentre `flash_async_decoupled` completa l'intercettazione in soli `0.850 s` (deriva `0.0800 s`) | **Attenzione all'«illusione dell'orologio in pausa»**: catene di pensiero lunghe che funzionano solo in ambienti congelati offline espongono istantaneamente il disallineamento delle finestre temporali al ritorno alla velocità fisica reale `1×` (in accordo con l'eq. $\eqref{eq:async-rua-clock-dilation}$) |
| **`sudden_hazard_stop`** (arresto di emergenza su pericolo improvviso) | Il tratto di frenata meccanica è identico per tutte e tre (`d_brake = 0.0500 m`), ma la corsa di reazione produce divari di ordine di grandezza: `serial_blocking` (`1.550 s`, `d_stop = 0.6700 m`, superamento `0.5100 m`) > `offloaded_serial` (`0.400 s`, `0.2100 m`, superamento `0.0500 m`) > `flash_async_decoupled` (**`0.080 s`**, **`0.0820 m`**, superamento **`0.0000 m`**) | Ridurre soltanto la durata del singolo turno attenua il superamento senza eliminare il rischio dovuto all'accoppiamento; delegando la decisione di arresto al verificatore leggero `QuickSpotter`, l'arresto resta rigorosamente entro i limiti anche con un `t_think` più lento |
| **`jitter_spike`** (jitter di coda `+1.20 s`) | Aggiungendo `+1.20 s` di latenza di coda al pianificatore lento, il tempo di reazione delle due architetture accoppiate cresce in sincrono di `+1.20 s` (superamenti aggravati a `0.9900 m` e `0.5300 m`); `flash_async_decoupled` rimane totalmente invariato a `0.080 s` / `0.0820 m` / `0.0000 m` | **La latenza di coda nel caso peggiore determina il confine di sicurezza fisico**: nei sistemi privi di disaccoppiamento veloce-lento, un singolo picco di GC, una decodifica lunga o una coda in VRAM possono sfondare direttamente l'inviluppo di sicurezza |
| **`stale_observation`** (`fail-closed` su guasti) | Frame scaduto (`0.30 s > 0.25 s`), timestamp mancante `None`, timestamp futuro, timeout del monitor (`0.22 s > 0.15 s`) e frame scaduto ad anello chiuso (`react = 0.030 s`, `d_stop = 0.0620 m`) attivano tutti `SAFE_STOP`; la prelazione su contatto irreversibile blocca `UNKNOWN_STATE` e inibisce le azioni di scrittura; gli `operator_ack` non booleani (come `1`/`"true"`/`"false"`) vengono tutti respinti; il replay di una vecchia chiave di ripristino non sblocca un nuovo arresto di emergenza | Anche il monitoraggio asincrono può degradarsi: occorre applicare `fail-closed` sui timestamp e sulla latenza del monitor, insieme alla verifica booleana rigorosa `operator_ack is True` e a un registro idempotente per impedire sblocchi indebiti da replay |

## 4. Riproduzione con un comando ed esportazione delle tracce JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/async-rua-latency-sandbox

# 1. Esegui tutti i 12 test unitari deterministici (incluso audit AST per sola libreria standard e divieto di esecuzione dinamica)
python3 -m unittest discover -s tests -v

# 2. Esegui tutte e 4 le classi di esperimenti (tabella comparativa testuale)
python3 run_sandbox.py --experiment all

# 3. Esporta singolarmente in JSON strutturato (comodo per asserzioni CI o grafici)
python3 run_sandbox.py --experiment serial_vs_async --json
python3 run_sandbox.py --experiment sudden_hazard_stop --json
python3 run_sandbox.py --experiment jitter_spike --json
python3 run_sandbox.py --experiment stale_observation --json

# 4. Esporta la traccia JSONL completa in UTF-8 con tutti i record tick per tick
python3 run_sandbox.py --experiment all --trace-out outputs/async_rua_trace.jsonl
```

## 5. Letture correlate e passi successivi \{#references}

- [Capitolo 7 della teoria RUA: evoluzione dell'architettura RUA in tempo reale, harness unificati open source e benchmark dinamici](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) (fonte teorica principale: `OpenRUA`, `uni-robot-agent`, `Fast-RUA`, `FlashRUA`, specifica a quattro livelli $\gamma$ di `RUABench` e `RUAcc-3D`)
- [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (25 unit test su sola CPU: contratti MCP JSON-RPC 2.0, coda seriale a scrittore singolo, limitazione con distanza di frenata e archi di rollback del Policy Graph)
- [VLA Capitolo 13: deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) (isolamento processi `Agent 1 Hz / VLA 50 Hz / PD 500 Hz`, triplo buffer SPSC lock-free, macchina a stati di sicurezza a quattro livelli e `TriRateTimelinePlayground`)
- [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox) (16 unit test su sola CPU: distanza di separazione protettiva SSM, forza/pressione d'urto e caduta da ritardo del freno)
- [Sandbox di filtraggio di sicurezza CBF-QP in tempo reale](/docs/practices/robot-arm/cbf-safety-filter-sandbox) (12 unit test su sola CPU: CBF-QP 2D a livello di velocità, rilevamento dello stallo simmetrico e `fail-closed` su inammissibilità con deriva/saturazione)
- [Hardware Capitolo 2: ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto) (confini di responsabilità tra monitoraggio software e circuiti cablati `STO / SS1`)
- [Serie bracci robotici](/docs/practices/robot-arm/placeholder)
