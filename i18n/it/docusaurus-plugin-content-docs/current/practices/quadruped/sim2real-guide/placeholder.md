---
title: "Guida ingegneristica al deployment Sim2Real"
sidebar_position: 4
displayed_sidebar: practicesQuadrupedSidebar
description: "Flusso ingegneristico completo per portare in sicurezza politiche RL per quadrupedi sull'hardware reale: cinque fonti del gap, verifica di ordine/polarità/zero meccanico dei giunti, contratto delle osservazioni e scomposizione della latenza end-to-end, rampa dei guadagni PD, fune di sicurezza e procedura E-stop a livelli L0–L3, lista di controllo in cinque fasi e diagnostica."
---

# Guida ingegneristica al deployment Sim2Real

Anche dopo aver superato la validazione Sim2Sim, tra la politica addestrata e il mondo fisico reale continua a esistere un **Sim2Real Gap**: riduzione termica della coppia dei motori, jitter di comunicazione, rumore dei sensori, cedevolezza strutturale e incertezza dell'attrito al suolo. Questa guida sintetizza una procedura ingegneristica completa di deployment Sim2Real e protezione di sicurezza per robot quadrupedi, pronta per essere stampata o convertita in scheda operativa digitale da portare in laboratorio.

:::note[Dichiarazione sul perimetro di verifica]
Questa pagina raccoglie la metodologia ingegneristica per il deployment su quadrupede reale, modelli stampabili di liste di controllo e riferimenti ai componenti di simulazione e protocollo presenti nel repository. **Tutti i campi relativi a misure su hardware reale nel testo sono lasciati vuoti (`____`) affinché vengano compilati in laboratorio sull'hardware fisico e non contengono alcun dato di prova fabbricato.** La build del sito web e i controlli sulla documentazione verificano esclusivamente collegamenti, riferimenti alle formule, struttura multilingua e rendering statico delle pagine e **non possono sostituire** la calibrazione su robot quadrupede fisico, le misure termiche sotto carico, i test di caduta di tensione dell'alimentazione né la verifica dell'arresto di emergenza hardware / STO (Safe Torque Off).
:::

## 1. Cinque fonti principali del Sim2Real Gap e contromisure \{#gap-sources}

| Fonte di discrepanza | Manifestazione tipica su robot reale | Contromisura in fase di addestramento | Contromisura in fase di deployment | Riferimento nel repository |
| :--- | :--- | :--- | :--- | :--- |
| **Dinamica dell'attuatore** | Saturazione di corrente del motore, calo di coppia dopo riscaldamento, gioco degli ingranaggi e attrito coulombiano | Limitazione di coppia, randomizzazione dei guadagni PD, randomizzazione di attrito/inerzia del rotore, riduzione coppia-velocità | Calibrazione dei `kp / kd` reali, limitazione rigorosa del tasso di variazione dei comandi e del carico termico RMS continuo secondo i picchi reali | [Sandbox SysID attuatore](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [Ricerca di andature su CPU e stress test delle perturbazioni](/docs/practices/quadruped/servo-gait-cmaes/) (attualmente in cinese) |
| **Latenza di comunicazione e inferenza** | Latenza end-to-end dell'anello significativa tra campionamento ed effetto della coppia, con oscillazioni delle zampe o ritardo di fase | Introduzione di randomizzazione del ritardo di 1–3 passi su osservazioni o azioni (es. 20–60 ms a 50 Hz) | Fissazione della priorità del thread di inferenza real-time, scomposizione e monitoraggio dei tempi end-to-end P50/P95/P99 | [§4 di questa pagina](#obs-frame-latency) · [Scansione ritardi SysID](/docs/practices/quadruped/sim2real-guide/sysid-sandbox#failure-diagnosis) · [Quaddle Capitolo 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) (attualmente in cinese) |
| **Scostamenti di massa e CoM** | Spostamento antero-posteriore o laterale del baricentro dopo il montaggio di batteria, LiDAR o unità di calcolo | Randomizzazione di massa di corpo e carico, tensore d'inerzia e offset del CoM | Pesatura reale e aggiornamento dei parametri inerziali in URDF/MJCF | [CS123 Capitolo 4](/docs/practices/quadruped/cs123/quadruped-mjcf) (attualmente in cinese) |
| **Errori di IMU ed encoder** | Offset dell'angolo di montaggio IMU, bias del giroscopio, errore di zero meccanico e polarità dei giunti | Iniezione di rumore nelle osservazioni, piccole rotazioni casuali del montaggio IMU e offset dell'encoder | Calibrazione statica del bias all'accensione, mappatura per nome dei giunti, verifica di polarità e finecorsa su singolo giunto | [§3 di questa pagina](#joint-zero-direction) · [Calibrazione dei sensori](/docs/foundations/perception/sensor-calibration-sim2real) |
| **Contatto e attrito al suolo** | Slittamento su piastrelle, elevata resistenza su moquette, urti localizzati su ghiaia o soglie | Randomizzazione del coefficiente di attrito (es. `0.3–1.3`) e restituzione + spinte esterne casuali | Manutenzione dei piedini antiscivolo, riduzione del tetto massimo di velocità comandata su superfici a basso attrito | [Quaddle Appendice C](/docs/practices/quadruped/quaddle-mujoco/physical-limits) (attualmente in cinese) |

## 2. Architettura software real-time su robot reale \{#deployment-architecture}

Su un robot reale è fondamentale evitare di eseguire l'inferenza della politica RL e la comunicazione con i motori dentro un ciclo bloccante privo di protezioni; l'architettura standard adotta una **separazione su tre livelli**:

```mermaid
flowchart LR
    A["Interfaccia hardware basso livello / DDS / CAN / seriale<br/>Campionamento e invio coppie a 500-1000 Hz"] --> B["Composizione stato e monitoraggio sicurezza<br/>Offset di zero / limiti / protezione ribaltamento / E-Stop"]
    B --> C["Thread di inferenza politica (ONNX / TensorRT)<br/>Trigger periodico a 50 Hz, inferenza inferiore a 2 ms"]
    C --> B
    B --> A
```

- **Macchina a stati finiti (FSM)**: deve includere almeno quattro stati: `Passive (protezione in smorzamento)` → `FixStand (alzamento graduale in PD)` → `Velocity (presa in carico della politica RL)` → `E-Stop (passaggio rapido a smorzamento di emergenza)`. Nel repository sono disponibili due implementazioni di riferimento da confrontare:
  - **Macchina a stati dello stack ufficiale Unitree Go2**: `Passive → FixStand → Velocity`, commutata tramite combinazioni di tasti sul gamepad — `LT + ↑` per entrare in `FixStand`, `RT + A` per entrare in `Velocity`, `LT + B` per tornare in `Passive` (per i dettagli vedi [Esportazione ONNX Go2 e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim#closed-loop-run) (attualmente in cinese)).
  - **Ponte seriale Petoi Quaddle (`OpenCatBridge`)**: collocato in `codes/practices/quadruped/quaddle-mujoco/opencat_bridge.py`, comunica con i token di abilità del firmware su seriale ASCII (predefinito `115200 baud`), abilitando di default negli entrypoint di replay e CLI `min_interval_s=0.2`, `dedupe=True` e `watchdog_timeout_s=1.5`; tutti i comandi `stop / safe_stop / stand` eseguono un bypass obbligatorio di throttling e deduplica; un timeout del battito (`check_watchdog()`) invia automaticamente `kbalance` (senza bloccare lo stato E-stop, per cui i comandi di moto successivi possono ancora passare), mentre solo chiamare `estop()` invia `kbalance` e blocca lo stato di arresto di emergenza (da sbloccare esplicitamente con `reset_estop()`) (nota: `OpenCatBridge.__init__` usa `min_interval_s=0.0` e `dedupe=False` come valori predefiniti del costruttore della classe, quindi prima del test su robot reale occorre passare esplicitamente i parametri delle barriere di protezione; vedi [Quaddle Capitolo 11](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards) (attualmente in cinese)).
- **Scelta del runtime di inferenza**: privilegiare l'esecuzione a grafo statico con **ONNX Runtime** su CPU / NPU di bordo (disabilitando l'allocazione dinamica della memoria e vincolando l'esecuzione a un singolo thread per evitare jitter tra core) oppure **TensorRT**, garantendo che nel ciclo di controllo a 50 Hz (20 ms) il tempo di inferenza resti stabilmente sotto 2 ms con jitter P99 controllato; prima dell'esportazione verificare che il contratto numerico tra framework di addestramento e runtime ONNX soddisfi un errore assoluto massimo elemento per elemento `< 1e-5` (vedi [Verifica del contratto numerico Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)).

## 3. Verifica di ordine, polarità, zero meccanico e limiti software dei giunti \{#joint-zero-direction}

Prima di chiudere per la prima volta l'anello su un robot reale, la prima causa di danni meccanici o rottura degli ingranaggi non è la scarsa generalizzazione della politica, bensì **disallineamento degli indici articolari, inversione del segno positivo o mancata sottrazione dell'offset di zero meccanico**.

**(1) Regola di mappatura per nome (vietato codificare gli indici in modo rigido)**

L'ordine degli `<actuator>` o degli ID di bus tra ambiente di addestramento, file MJCF/URDF e SDK del produttore spesso non coincide. Lo script di avvio deve usare la **stringa del nome del giunto** come chiave univoca, costruendo esplicitamente la tabella di corrispondenza bidirezionale `policy_idx ↔ sdk_joint_name ↔ actuator_id` ed eseguendo un'asserzione sull'intero insieme all'avvio:

```python
def build_joint_map(
    policy_names: list[str],
    sdk_name_to_id: dict[str, int],
) -> list[int]:
    """Risolve per nome gli ID degli attuatori corrispondenti agli indici della politica; interrompe subito in caso di assenze o duplicati."""
    if len(policy_names) != len(set(policy_names)):
        raise ValueError("policy_names contains duplicate joint names.")
    missing = [name for name in policy_names if name not in sdk_name_to_id]
    if missing:
        raise KeyError(f"Missing joints in SDK map: {missing}")
    ids = [sdk_name_to_id[name] for name in policy_names]
    if len(ids) != len(set(ids)):
        raise ValueError("Multiple policy joints map to the same actuator ID.")
    return ids
```

**(2) Verifica della polarità con la regola della mano destra**

- **Controllo della definizione**: nel sistema di riferimento `base_link`, puntare il pollice della mano destra lungo l'**asse di rotazione positivo** del giunto; la chiusura delle altre quattro dita indica la direzione fisica di incremento dell'angolo articolare `+q`. Si noti che in MuJoCo l'attributo locale `axis="0 0 1"` va composto con le rotazioni `quat` dei `body` padre/figlio prima di verificare l'allineamento con gli assi `±Y` / `±X` del corpo (vedi [CS123 Capitolo 4: interpretazione di quat e axis](/docs/practices/quadruped/cs123/quadruped-mjcf) (attualmente in cinese)).
- **Movimento a impulsi in sospensione**: con il robot sollevato da terra e limiti di coppia ridotti, inviare uno alla volta piccoli gradini o sinusoidi lente di `±0.05 rad` – `±0.10 rad` a ciascun giunto, verificando visivamente la piena concordanza con il viewer di simulazione e controllando contemporaneamente che il segno dell'incremento letto dall'encoder coincida con il segno comandato.

**(3) Avviso sulle differenze della catena articolare tra piattaforme tipiche**

| Piattaforma e file di modello | Catena di una gamba (dal corpo verso l'esterno) | Ordine delle zampe ed esempio di nomi | Trappole frequenti di confusione |
| :--- | :--- | :--- | :--- |
| **Pupper v3 (hardware reale e `pupper_v3.xml`)** | `HFE (±Y) → HAA (-X) → KFE (±Y)` | `front_r / front_l / back_r / back_l` (`_1 / _2 / _3`) | Lo scheletro semplificato `skeleton.xml` usato in CS123 §4.7.2 per lo sweep morfologico adotta `HAA → HFE → KFE` ed esporta in ordine `FL / FR / RL / RR`: non va mai mescolato con il file `pupper_v3.xml` del robot reale |
| **Unitree Go2 (`scene_go2.xml`)** | `HAA → HFE → KFE` | `FR / FL / RR / RL` (`*_hip / *_thigh / *_calf_joint`) | Alcuni framework di addestramento ordinano di default come `FL / FR / RL / RR`; in fase di deployment occorre sempre mappare per nome verso `deploy.yaml` e SDK |

**(4) Margine dei limiti software (soft limit)**

Il lato controllo non deve mai impostare direttamente i finecorsa meccanici rigidi come limiti software, ma deve rientrare rispetto ai finecorsa rigidi misurati `[q_hw_min, q_hw_max]` di un margine di sicurezza $\Delta q_{\mathrm{margin}}$ (dimensionato su gioco degli ingranaggi e sovraelongazione; un valore ingegneristico iniziale comune è `0.05–0.10 rad`), applicando al contempo la saturazione sia sulla posizione sia sul tasso di variazione del comando:

$$
q_{\mathrm{soft,min}} = q_{\mathrm{hw,min}} + \Delta q_{\mathrm{margin}}, \qquad
q_{\mathrm{soft,max}} = q_{\mathrm{hw,max}} - \Delta q_{\mathrm{margin}}
$$

**(5) Tabella stampabile di verifica per zero meccanico, limiti software e offset dell'encoder su 12 giunti (modello di esempio Pupper v3)**

Le colonne «Limiti di riferimento in simulazione» e «Posa di default `DEFAULT_POSE`» sono tratte direttamente dai file `codes/practices/quadruped/cs123/assets/mjcfs/pupper_v3.xml` e `6.rl_pupper/pupper_env.py` del repository; le quattro colonne a destra vanno misurate e compilate sul robot fisico reale. Nella migrazione verso Go2 o altre piattaforme, sostituire l'elenco giunti con quello del rispettivo `deploy.yaml`.

| Indice | Nome giunto (Pupper v3) | Ruolo nella catena | Limiti di riferimento sim (rad) | Posa di default (rad) | Offset di zero misurato (rad) | Polarità concorde (Pass/Fail) | Limiti software misurati `[min, max]` (rad) | Operatore / Data |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` | `leg_front_r_1` | HFE (beccheggio anca) | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `1` | `leg_front_r_2` | HAA (abduzione/adduzione anca) | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `2` | `leg_front_r_3` | KFE (beccheggio ginocchio) | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `3` | `leg_front_l_1` | HFE (beccheggio anca) | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `4` | `leg_front_l_2` | HAA (abduzione/adduzione anca) | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `5` | `leg_front_l_3` | KFE (beccheggio ginocchio) | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |
| `6` | `leg_back_r_1` | HFE (beccheggio anca) | `[-1.22, 2.51]` | `+0.26` | `____` | `____` | `[____, ____]` | `____` |
| `7` | `leg_back_r_2` | HAA (abduzione/adduzione anca) | `[-0.42, 3.14]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `8` | `leg_back_r_3` | KFE (beccheggio ginocchio) | `[-2.79, 0.71]` | `-0.52` | `____` | `____` | `[____, ____]` | `____` |
| `9` | `leg_back_l_1` | HFE (beccheggio anca) | `[-2.51, 1.22]` | `-0.26` | `____` | `____` | `[____, ____]` | `____` |
| `10` | `leg_back_l_2` | HAA (abduzione/adduzione anca) | `[-3.14, 0.42]` | `0.00` | `____` | `____` | `[____, ____]` | `____` |
| `11` | `leg_back_l_3` | KFE (beccheggio ginocchio) | `[-0.71, 2.79]` | `+0.52` | `____` | `____` | `[____, ____]` | `____` |

## 4. Contratto delle osservazioni, bias IMU e scomposizione della latenza end-to-end \{#obs-frame-latency}

**(1) Lista di verifica del contratto su vettore di osservazione e sistemi di riferimento**

Prima di alimentare il robot reale occorre verificare punto per punto che la costruzione delle osservazioni lato deployment sia perfettamente isomorfa all'ambiente di addestramento (vedi [Lista di verifica Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder#pitfalls)):

- **Ordine dei quaternioni**: MuJoCo (`framequat` / `qpos[3:7]`) usa **`[w, x, y, z]`**, mentre i messaggi ROS e diverse librerie di assetto usano **`[x, y, z, w]`**. Scambiarli corrompe istantaneamente gravità proiettata e velocità nel riferimento corpo; dopo aver collegato il driver occorre verificare la norma unitaria del quaternione e il segno della rotazione attorno a ciascun asse singolo.
- **Velocità angolare nel sistema corpo**: assicurarsi che i dati del giroscopio letti dal lato deployment siano espressi nel **sistema di riferimento locale del corpo** (equivalente a `gyro` di MuJoCo / `qvel[3:6]` del giunto libero) e non nel sistema mondo. A robot fermo su piano orizzontale, acquisire la media su una finestra temporale per sottrarre il bias statico e monitorare la deriva termica a regime.
- **Proiezione della gravità a riposo**: quando il robot è fermo in stazione eretta su terreno orizzontale, il vettore unitario della gravità proiettata nel sistema corpo deve avvicinarsi a **`[0, 0, -1]`** (verificare l'eventuale omissione di `quat_inv` o della trasposta della matrice di rotazione). Sollevare leggermente in sequenza muso, coda, lato sinistro e lato destro, controllando che i segni di $g_x$ e $g_y$ coincidano con la simulazione.
- **Statistiche di normalizzazione (`EmpiricalNormalization` / `VecNormalize`)**: verificare che media e varianza correnti siano già **integrate (baked) nel grafo di calcolo ONNX** (nodi `Sub` / `Div`), evitando sia l'omissione sia la doppia normalizzazione lato deployment; eseguire il replay sui log del robot reale controllando medie, estremi ed eventuale presenza di `NaN` / `Inf`.

**(2) Formula di scomposizione della latenza end-to-end dell'anello e metodologia di misura**

Dal campionamento fisico dei sensori fino alla generazione della coppia utile sull'attuatore, la latenza end-to-end totale dell'anello $T_{\mathrm{loop}}$ si scompone lungo la catena come mostrato nell'equazione $\eqref{eq:loop-latency}$:

$$
\begin{equation}\label{eq:loop-latency}
T_{\mathrm{loop}} = T_{\mathrm{sample}} + T_{\mathrm{bus,up}} + T_{\mathrm{infer}} + T_{\mathrm{bus,down}} + T_{\mathrm{act}}
\end{equation}
$$

dove tutti i simboli sono definiti come segue (unità uniforme in `ms`):

- $T_{\mathrm{loop}}$: **latenza end-to-end totale dell'anello** in un singolo ciclo chiuso, dall'istante di campionamento dello stato fisico all'istante in cui l'attuatore produce la risposta di coppia nella direzione target;
- $T_{\mathrm{sample}}$: **tempo di campionamento, filtraggio e attesa nei buffer del driver** di IMU ed encoder articolari (inclusi eventuali timer di aggregazione USB-Serial; vedi [Diagnostica della comunicazione CAN e MCU](/docs/foundations/communication/can-mcu#troubleshooting) (attualmente in cinese));
- $T_{\mathrm{bus,up}}$: **tempo di trasmissione in salita** del pacchetto di stato da MCU/driver su bus CAN / DDS / seriale fino all'ingresso nella coda del processo di controllo;
- $T_{\mathrm{infer}}$: **tempo di calcolo** del processo di controllo per comporre il vettore di osservazione, normalizzare, eseguire l'inferenza ONNX/TensorRT e applicare i limiti di sicurezza;
- $T_{\mathrm{bus,down}}$: **tempo di trasmissione in discesa** del pacchetto di comando dall'unità principale alla scheda driver fino al parsing e accodamento;
- $T_{\mathrm{act}}$: tempo necessario allo stadio di corrente del driver per andare a regime, al recupero del gioco meccanico degli ingranaggi e alla **risposta di coppia utile del servo/motore** a partire dalla ricezione del pacchetto.

**Metodologia di instrumentazione**: all'interno dello stesso processo host utilizzare esclusivamente un orologio monotonico (ad es. `time.monotonic_ns()` in Python o `CLOCK_MONOTONIC` in C++) per registrare `T_infer` e i timestamp di invio/ricezione, evitando qualsiasi orologio di sistema soggetto a salti NTP; tra host e MCU allinearsi tramite `header.stamp` o timestamp hardware sincronizzati (vedi [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation)). Dopo almeno `1000` cicli di controllo stabili, aggregare P50, P95, P99 e valore massimo.

**(3) Tabella statistica della latenza end-to-end da misurare in laboratorio**

| Componente di latenza | Confine di instrumentazione | P50 misurato (ms) | P95 misurato (ms) | P99 misurato (ms) | Max misurato (ms) | Riferimento ingegneristico e collegamento |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| $T_{\mathrm{sample}}$ | Interrupt sensore/timestamp HW → timestamp pubblicazione driver | `____` | `____` | `____` | `____` | Verificare timer di aggregazione come `latency_timer` FTDI |
| $T_{\mathrm{bus,up}}$ | Timestamp invio driver → timestamp ricezione thread di controllo | `____` | `____` | `____` | `____` | Monitorare carico del bus e picchi da perdita/ritrasmissione pacchetti |
| $T_{\mathrm{infer}}$ | Inizio packing osservazioni → fine clipping di sicurezza | `____` | `____` | `____` | `____` | Obiettivo stabile `< 2 ms` con ciclo a 50 Hz (20 ms) |
| $T_{\mathrm{bus,down}}$ | Timestamp invio comando → timestamp ack MCU/driver | `____` | `____` | `____` | `____` | Distinguere RTT di protocollo da latenza unidirezionale |
| $T_{\mathrm{act}}$ | Ricezione comando sul driver → prima risposta corrente/posizione | `____` | `____` | `____` | `____` | Misura a gradino in sospensione; include il tempo morto da gioco meccanico |
| **$T_{\mathrm{loop}}$ (Totale)** | Vedi equazione $\eqref{eq:loop-latency}$ | `____` | `____` | `____` | `____` | Allineare al limite superiore di randomizzazione in training (es. 1–3 passi) |

**(4) Collegamento con gli stress test di latenza in simulazione e l'identificazione di sistema nel repository**

- **Riferimento di stress test FIFO in pura simulazione ([`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) (attualmente in cinese))**: in pura simulazione MuJoCo 3.7.0 (coda circolare discreta a 50 Hz, **non ancora verificata ad anello chiuso su hardware reale**), iniettando separatamente una latenza di `0 / 20 / 40 ms` (`0 / 1 / 2` passi), l'andatura veloce ideale `ideal_cmaes` regge ancora a `20 ms` (`+5.57 m`), ma **cade a `3.90 s` con `40 ms`** (`+2.39 m`); al contrario, `robust_cmaes` ottenuta con ricerca consapevole delle perturbazioni resta stabile anche a `40 ms` (`+4.43 m`). Questo risultato fornisce un segnale quantitativo chiaro: se $T_{\mathrm{loop}}$ misurato si avvicina o supera le ipotesi di addestramento, occorre ampliare l'intervallo di randomizzazione del ritardo oppure ridurre prima guadagni o frequenza.
- **Identificazione delle latenze macroscopiche su servomotori da tavolo ([Quaddle Capitolo 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) (attualmente in cinese))**: per piattaforme che combinano andature su firmware e anello chiuso visivo esterno, occorre misurare congiuntamente tre latenze macroscopiche e riportarle nei gate di ponte e Harness — ritardo comando–avvio $T_{\mathrm{start}}$, ritardo comando–arresto $T_{\mathrm{stop}}$ e latenza end-to-end del fotogramma camera $T_{\mathrm{cam}}$, usate rispettivamente per calibrare `min_interval_s`, la finestra di attesa di assestamento all'arrivo e `MAX_FRAME_AGE`.

## 5. Strategia di rampa della posa target e dei guadagni PD \{#pd-ramp-strategy}

All'accensione o nella transizione immediata da `Passive` a `FixStand`, l'angolo articolare corrente $q_0$ differisce spesso sensibilmente dalla posa nominale in piedi $q_{\mathrm{stand}}$. Inviare in un solo passo la rigidezza piena $k_{p,\mathrm{nom}}$ e il target $q_{\mathrm{stand}}$ produce un enorme gradino istantaneo di coppia, capace di far schizzare la corrente di picco attivando la protezione da caduta di tensione del BEC, danneggiare gli ingranaggi o ferire l'operatore con uno scatto improvviso.

**(1) Formula della rampa lineare a tratti**

All'interno della finestra di transizione per l'alzamento $t \in [t_0,\, t_0 + T_{\mathrm{ramp}}]$, la posa di riferimento e i guadagni PD vengono fatti crescere progressivamente in sincronia tramite il progresso normalizzato $\alpha(t)$, come definito nell'equazione $\eqref{eq:pd-ramp}$:

$$
\begin{equation}\label{eq:pd-ramp}
\begin{aligned}
\alpha(t) &= \mathrm{clip}\!\left(\frac{t - t_0}{T_{\mathrm{ramp}}},\, 0,\, 1\right), \\
q_{\mathrm{ref}}(t) &= \bigl(1 - \alpha(t)\bigr)\,q_0 + \alpha(t)\,q_{\mathrm{stand}}, \\
k_p(t) &= k_{p,\min} + \alpha(t)\,\bigl(k_{p,\mathrm{nom}} - k_{p,\min}\bigr), \\
k_d(t) &= k_{d,\min} + \alpha(t)\,\bigl(k_{d,\mathrm{nom}} - k_{d,\min}\bigr)
\end{aligned}
\end{equation}
$$

Successivamente si applica la coppia limitata $\tau(t) = \mathrm{clip}\!\big(k_p(t)\,(q_{\mathrm{ref}}(t) - q) - k_d(t)\,\dot{q},\, -\tau_{\max},\, \tau_{\max}\big)$. Tutti i simboli sono definiti di seguito:

- $t$, $t_0$, $T_{\mathrm{ramp}}$: istante monotonico corrente, istante di avvio della rampa e durata complessiva della rampa (`s`); in sede ingegneristica deve valere $T_{\mathrm{ramp}} > 0$;
- $\alpha(t) \in [0, 1]$: coefficiente normalizzato di avanzamento della rampa (saturato a `0` o `1` fuori dalla finestra);
- $q_0$, $q_{\mathrm{stand}}$, $q_{\mathrm{ref}}(t)$: vettore degli angoli articolari misurati e congelati all'istante di ingresso, vettore degli angoli target di stazione eretta e vettore di riferimento smussato all'istante $t$ (`rad`);
- $k_p(t)$, $k_{p,\min}$, $k_{p,\mathrm{nom}}$: rigidezza proporzionale all'istante $t$, micro-rigidezza iniziale sicura e rigidezza nominale di stazione eretta (`N·m/rad`);
- $k_d(t)$, $k_{d,\min}$, $k_{d,\mathrm{nom}}$: coefficiente di smorzamento all'istante $t$, smorzamento iniziale di sicurezza (si richiede $k_{d,\min} > 0$ per impedire il collasso senza smorzamento all'avvio) e smorzamento nominale di stazione eretta (`N·m·s/rad`);
- $q$, $\dot{q}$, $\tau_{\max}$: angolo articolare misurato corrente (`rad`), velocità articolare (`rad/s`) e limite software massimo di coppia (`N·m`).

**(2) Modello operativo da 2–3 s e confini dei parametri del Capitolo 6 di CS123**

- **Modello iniziale (non è un riferimento hardware già validato)**: nelle fasi di sollevamento in sospensione e sotto fune di sicurezza si può impostare $T_{\mathrm{ramp}}$ tra **`2.0–3.0 s`**, partendo con $k_{p,\min} = 0$ (o valore minimo) e un leggero smorzamento $k_{d,\min} > 0$; solo dopo che $q_{\mathrm{ref}}(t)$ ha interpolato fino a destinazione e l'errore di inseguimento reale si è stabilizzato si può autorizzare il passaggio da `FixStand` a `Velocity`. Evitare assolutamente di saltare la rampa sul residuo o il filtraggio delle azioni al primo frame di `Velocity`.
- **Confini dei parametri di simulazione di CS123 Capitolo 6**: nel [Capitolo 6 di CS123](/docs/practices/quadruped/cs123/rl-gait) (attualmente in cinese) (`6.rl_pupper/pupper_env.py`), il ciclo di controllo è `50 Hz` (`DT_CONTROL = 0.02 s`, `DT_PHYSICS = 0.004 s`) con `KP = 5.0`, `KD = 0.25`, `ACTION_SCALE = 0.5` (nota: il tag `<general>` predefinito in `pupper_v3.xml` ha `kp = 5.0, kd = 0.1`, `forcerange = [-3, 3] N·m`). Questo ambiente **non include domain randomization di massa/attrito/PD, rumore dei sensori né latenza delle azioni**, ed è pensato solo per inseguimento di velocità su terreno piano in simulazione: **non va mai** copiato direttamente sull'hardware reale a piena carica senza rampa dei guadagni PD e calibrazione su banco (vedi [CS123 Capitolo 1: smorzamento PD e saturazione integrale](/docs/practices/quadruped/cs123/pid-control) (attualmente in cinese)).

**(3) Esempio concettuale in puro Python (zero dipendenze esterne, con validazione dei parametri e protezione dalla divisione per zero)**

```python
from __future__ import annotations

import math
from typing import Sequence


def compute_pd_ramp_step(
    t: float | None,
    t0: float | None,
    t_ramp: float,
    q_init: Sequence[float],
    q_stand: Sequence[float],
    q_meas: Sequence[float],
    dq_meas: Sequence[float],
    kp_min: float,
    kp_nom: float,
    kd_min: float,
    kd_nom: float,
    tau_limit: float,
) -> tuple[list[float], list[float], float, float, float]:
    """Calcola per un singolo passo l'angolo di riferimento, la coppia limitata e i guadagni correnti secondo l'eq. (eq:pd-ramp)."""
    if t is None or t0 is None:
        raise ValueError("Timestamps t and t0 must not be None.")
    scalars = (t, t0, t_ramp, kp_min, kp_nom, kd_min, kd_nom, tau_limit)
    if not all(
        isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        for v in scalars
    ):
        raise ValueError("All scalar parameters must be finite real numbers.")
    if t_ramp <= 0.0:
        raise ValueError("t_ramp must be strictly positive.")
    if kp_min < 0.0 or kp_nom < kp_min or kd_min <= 0.0 or kd_nom < kd_min or tau_limit <= 0.0:
        raise ValueError("Require 0 <= kp_min <= kp_nom, 0 < kd_min <= kd_nom, and tau_limit > 0.")

    n = len(q_init)
    if n == 0 or not (len(q_stand) == len(q_meas) == len(dq_meas) == n):
        raise ValueError("Joint vectors must be non-empty and share identical length.")
    for name, vec in (("q_init", q_init), ("q_stand", q_stand), ("q_meas", q_meas), ("dq_meas", dq_meas)):
        if not all(
            isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
            for x in vec
        ):
            raise ValueError(f"{name} contains non-finite or non-numeric entries.")

    alpha = min(1.0, max(0.0, (float(t) - float(t0)) / float(t_ramp)))
    kp = float(kp_min) + alpha * (float(kp_nom) - float(kp_min))
    kd = float(kd_min) + alpha * (float(kd_nom) - float(kd_min))

    q_ref: list[float] = []
    tau_cmd: list[float] = []
    for q0_i, qs_i, q_i, dq_i in zip(q_init, q_stand, q_meas, dq_meas):
        qr_i = (1.0 - alpha) * float(q0_i) + alpha * float(qs_i)
        tau_i = kp * (qr_i - float(q_i)) - kd * float(dq_i)
        tau_i = min(float(tau_limit), max(-float(tau_limit), tau_i))
        q_ref.append(qr_i)
        tau_cmd.append(tau_i)

    return q_ref, tau_cmd, kp, kd, alpha
```

**(4) Criteri di interruzione durante la rampa e il funzionamento**

Al verificarsi di una qualsiasi delle seguenti condizioni, interrompere immediatamente la rampa e commutare verso E-stop L2/L3 (non forzare mai l'ulteriore aumento di `kp`):

- **Sovracorrente e caduta di tensione sul bus**: la corrente totale si avvicina al limite continuo del BEC oppure la tensione del bus batteria crolla verso la soglia di reset per sottotensione della MCU (riferimento in pura simulazione per `robust_cmaes` in [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo) (attualmente in cinese): su 100 gruppi di perturbazioni combinate, un BEC sottodimensionato da `5A` provoca `100/100` interruzioni per sovracorrente e cadute poiché la corrente totale supera `5.0 A`, mentre la tensione minima mediana resta a `6.74 V` senza scendere sotto la soglia di sottotensione di `4.8 V`; al contrario, una batteria invecchiata da `6.6 V / 0.22 Ω` vede la tensione minima mediana scendere a `4.72 V`, vicino alla soglia di reset per sottotensione di `4.5 V`).
- **Preavviso e soglia di guasto per carico termico RMS**: in riferimento all'indice termico in pura simulazione `RMS(τ_i / τ_stall)` in `servo-gait-cmaes/servo_model.py` — **`> 36%` attiva il preavviso di riscaldamento continuo** e **`> 50%` attiva l'interruzione per surriscaldamento**; sull'hardware reale occorre inoltre monitorare le temperature misurate su involucro e scheda driver e la corrente nominale continua da datasheet (tenendo presente che servomotori con coppia di stallo sovrastimata alzano notevolmente il reale rapporto RMS rispetto alla coppia di stallo effettiva).
- **Anomalia di inseguimento o superamento dell'assetto**: un giunto resta appoggiato a lungo al limite software o l'errore di inseguimento cresce in modo anomalo (sospetto impuntamento meccanico o impigliamento nei cavi/fune), compare un ronzio ad alta frequenza marcato oppure l'inclinazione del corpo supera l'angolo di sicurezza (in CS123 Capitolo 6 la condizione di terminazione in simulazione è `up_in_body_z < cos(0.52)`, circa `30°`; su robot reale la soglia di interruzione va impostata in modo ancora più conservativo in base ad altezza e baricentro della piattaforma).

## 6. Fune di sicurezza, lavoro in coppia e procedura E-stop a livelli L0–L3 \{#safety-harness-estop}

**(1) Requisiti meccanici per imbracatura di sospensione e fune di sicurezza**

- **Portata e punti di attacco**: il paranco/portale e la fune devono avere portata nominale ampiamente superiore alla massa del robot e al carico dinamico d'urto in caduta; l'aggancio va collocato sul telaio rigido principale sopra il centro di massa, evitando in modo assoluto gusci fragili, supporti LiDAR o cablaggi di alimentazione, e garantendo che la fune non interferisca mai con l'inviluppo cinematico di zampe e leveraggi.
- **Impostazione a due stati della lunghezza**: nella Fase 2 (test a vuoto in aria) le quattro zampe restano completamente sollevate dal suolo; nelle Fasi 3–4 (test a terra) la fune di sicurezza deve rimanere **naturalmente lasca e non portante** (per non scaricare il peso al posto della politica né introdurre coppie di beccheggio spurie), ma abbastanza corta da trattenere saldamente il robot prima che corpo o sensori tocchino terra in caso di collasso.
- **Protezione dell'area di prova**: stendere tappetini ammortizzanti ad alta densità sotto l'area di lavoro, delimitare chiaramente il raggio di divieto per i punti di schiacciamento di piedi e leveraggi e fissare saldamente tutti i cavi esposti per evitarne l'impigliamento.

**(2) Divisione dei ruoli nel lavoro in coppia (vietato operare da soli al primo avviamento)**

| Ruolo | Posizione e dotazione | Responsabilità principali | Comandi vocali espliciti e passaggio di consegne |
| :--- | :--- | :--- | :--- |
| **Operatore principale (Operator)** | Posizionato lateralmente/posteriormente a distanza di sicurezza, davanti al terminale/radiocomando e alla telemetria live | Gestisce le transizioni della FSM, i limiti di comando, il controllo di latenze/correnti/temperature e la registrazione dei log | Prima di ogni cambio di stato annuncia ad alta voce («Pronto all'alimentazione» → «Ingresso in FixStand» → «Ingresso in Velocity») e procede solo dopo conferma |
| **Addetto alla sicurezza (Addetto E-stop / fune)** | Posizionato di lato con accesso libero al pulsante fisico di E-stop e alla fune di sicurezza, senza mai togliere la mano da E-stop/fune | Pronto a premere l'E-stop hardware e sostenere il robot con la fune in caso di perdita di equilibrio; ha **diritto di veto immediato** | Risponde «E-stop pronto / fune in posizione»; a ogni anomalia grida subito «E-stop», scollega la potenza e attende la quiete completa prima del reset |

**(3) Diagramma dell'arresto di emergenza a livelli L0–L3 e contratto di bypass sicurezza / reset idempotente**

```mermaid
flowchart TD
    L0["L0 Funzionamento normale: anello chiuso politica Velocity<br/>Monitoraggio continuo età frame / residuo / corrente / temperatura / assetto"] --> CHK1{"Anomalia lieve?<br/>es. jitter età frame / residuo alto / avviso corrente"}
    CHK1 -->|"Sì"| L1["L1 Degradazione e blocco: comandi azzerati o velocità limitata<br/>Mantenimento posa stabile e registrazione allarme"]
    L1 --> REC1{"Rientro nella finestra anomalia<br/>senza nuovi guasti?"}
    REC1 -->|"Sì"| L0
    REC1 -->|"No"| L2["L2 E-stop software con blocco: bypass esente da throttling (safetyBypass)<br/>Smorzamento puro kp=0, kd>0 oppure kbalance, stato estop bloccato"]
    CHK1 -->|"No"| CHK2{"Anomalia medio-grave?<br/>Ribaltamento / timeout battito / RMS oltre 50% / comando E-stop software"}
    CHK2 -->|"Sì"| L2
    CHK2 -->|"No"| L0
    L2 --> CHK3{"E-stop software inefficace / frustata incontrollata /<br/>sovracorrente o fumo / E-stop fisico premuto?"}
    CHK3 -->|"Sì"| L3["L3 E-stop hardware: pulsante fisico interrompe bus potenza / STO<br/>Fune di sicurezza e tappetini assorbono il carico, vietato riarmo automatico"]
    CHK3 -->|"No"| INS["Ispezione manuale in loco e riverifica zero/alimentazione"]
    L3 --> INS
    INS --> RST["reset_estop esplicito:<br/>mantiene deduplica idempotency_key + richiede operator_ack=true"]
    RST --> PASS["Ritorno in attesa smorzata Passive<br/>Vietato saltare direttamente a Velocity"]
```

- **Bypass di throttling e deduplica per arresto istantaneo (Single-Shot Bypass)**: `safe_stop` ed `estop` sono primitive di sicurezza a priorità massima e **devono aggirare incondizionatamente il throttling dei comandi, la deduplica e il lock ottimistico di versione (`expected_state_version`), senza leggere né scrivere la cache di idempotenza**, evitando che la saturazione del bus o una raffica di comandi dai livelli superiori possa sopprimere il pacchetto di arresto. Ciò è pienamente coerente con la politica di esenzione di `stop / safe_stop / stand` (e l'invio automatico di `kbalance` su `watchdog_timeout_s=1.5` senza blocco; il blocco E-stop richiede `estop()`) vista in [OpenCatBridge di Quaddle Capitolo 11](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat#bridge-guards) (attualmente in cinese).
- **Contratto di deduplica idempotente e conferma esplicita umana per `reset_estop`**: a differenza delle primitive di arresto, **`reset_estop` può bypassare il throttling e il lock `expected_state_version`, ma deve mantenere la deduplica tramite `idempotency_key` e richiedere obbligatoriamente `operator_ack: true`**, impedendo che la ritrasmissione di una vecchia ricevuta di reset sblocchi involontariamente un nuovo E-stop appena bloccato (contratto completamente coperto da test unitari nella [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox#workspace-and-side-effects); nota: nello script minimale `opencat_bridge.py` in Quaddle il metodo `reset_estop()` è attualmente un esempio senza parametri e va esteso con chiave di idempotenza e conferma dell'operatore prima del collegamento a servizi remoti o agenti). Per il principio del doppio canale hardware STO / SS1 e l'analisi ad albero dei guasti vedi [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto).

## 7. Lista di controllo di accettazione su robot reale in cinque fasi (senza saltare passaggi) \{#bringup-checklist}

Dopo ogni modifica ai pesi della politica, al codice delle osservazioni, al cablaggio hardware o ai guadagni PD occorre superare in sequenza tutte e cinque le fasi seguenti; se una fase risulta `Fail`, si torna immediatamente alla fase precedente senza avanzare con difetti aperti. La tabella indica anche la corrispondenza con i [quattro livelli di accettazione del Capitolo 12 di Quaddle (Level 0–4)](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#staged-acceptance) (attualmente in cinese):

| Fase | Attività principali | Criterio rigido Pass/Fail | Corrispondenza Quaddle | Misura / Esito |
| :--- | :--- | :--- | :--- | :---: |
| **Fase 1: Replay offline e allineamento numerico (Dry Run)** | Alimentare offline il codice di inferenza e composizione stato con log registrati sul robot reale (`rosbag` / CSV); verificare `build_joint_map`, ordine dei quaternioni, `EmpiricalNormalization` e contratti `safe_stop`/`reset_estop` | Nessun `NaN`/`Inf` o salto anomalo nelle osservazioni; gravità proiettata a riposo prossima a `[0, 0, -1]`; errore massimo elemento per elemento tra framework e ONNX `< 1e-5`; disconnessione offline attiva obbligatoriamente Watchdog e blocco E-stop | **Level 0 (Replay offline)** | `____` / `[ ] Pass [ ] Fail` |
| **Fase 2: Test a vuoto in sospensione (Air-Test)** | Quattro zampe completamente sospese, mani lontane dai punti di schiacciamento, addetto E-stop in posizione; eseguire in sequenza impulsi su singolo giunto, rampa PD `FixStand` e un comando minimo in avanti in `Velocity` | Polarità dei 12 giunti concorde al 100% con la tabella; nessuna frustata inversa o rumore anomalo in rampa; `T_loop` P95/P99 e `T_infer` registrati in tabella ed entro budget; risposta a perdita battito ed E-stop manuale verificata | **Level 0 (Banco sospeso)** | `____` / `[ ] Pass [ ] Fail` |
| **Fase 3: Stazione eretta a velocità zero su fune di sicurezza** | Stendere i tappetini su pavimento piano e agganciare la fune lasca; dopo la rampa `FixStand` stabile, passare al comando a velocità zero `[0, 0, 0]` della politica per almeno `30 s` | Nessuna oscillazione persistente ad alta frequenza né deriva unidirezionale evidente; tensione di bus lontana dalla soglia di reset; carico RMS dei giunti sotto la soglia di preavviso del `36%` e nessun surriscaldamento localizzato | **Level 1 (Preparazione avvio)** | `____` / `[ ] Pass [ ] Fail` |
| **Fase 4: Anello chiuso a bassa velocità su pavimento piano** | Limitare il comando di velocità massima al **30%–50%** del nominale; provare in sequenza marcia rettilinea, arresto stabile, sterzata leggera e passo laterale, più una prova reale di E-stop e reset con conferma `reset_estop` | Direzione di inseguimento corretta e arresto senza scivolamento marcato; singolo comando E-stop software bypassa il throttling entrando subito in protezione smorzata (`kp = 0, kd > 0` o `kbalance`); `reset_estop` richiede `operator_ack: true` e il replay di una vecchia ricevuta non sblocca il sistema | **Level 1–2 (Anello chiuso singola/multi stazione)** | `____` / `[ ] Pass [ ] Fail` |
| **Fase 5: Rilascio progressivo e validazione anti-disturbo** | Aumentare gradualmente il tetto di velocità fino al target e registrare velocità comandata, velocità stimata, corrente, temperatura, età fotogramma e latenza su gomma, parquet, moquette rasa e spinte controllate; opzionalmente iniettare frame vecchi/occlusione/blocchi | Nessuna caduta fuori controllo, nessuna collisione né falso allarme; ogni anomalia e degradazione è tracciabile integralmente nel log/Trace; i dati reali vengono reiniettati in domain randomization e soglie di tolleranza | **Level 3–4 (Iniezione guasti e livello agente avanzato)** | `____` / `[ ] Pass [ ] Fail` |

**Scheda di firma per l'accettazione su robot reale (da archiviare per ogni sessione)**

| Campo | Valore compilato (vietati dati fittizi) | Campo | Valore compilato |
| :--- | :--- | :--- | :--- |
| Data test / Superficie | `____` | Versione politica / SHA-256 | `____` |
| Versione tabella calibrazione (§3) | `____` | Errore max allineamento ONNX | `____` (richiesto `< 1e-5`) |
| Tensione a vuoto iniziale / Limite BEC | `____ V / ____ A` | $T_{\mathrm{loop}}$ misurato P95 / P99 | `____ / ____ ms` |
| Firma operatore principale | `____` | Firma addetto sicurezza (E-stop) | `____` |
| Fase massima superata in sessione | `____` | Giudizio complessivo | `[ ] Pass  [ ] Fail  [ ] Hold` |

## 8. Diagnostica rapida dei guasti comuni su robot reale \{#troubleshooting}

| Sintomo | Causa più frequente | Azione di verifica e rimedio |
| :--- | :--- | :--- |
| **Frustata violenta delle zampe o crollo appena entra la politica** | Tabella di mappatura giunti sfalsata, segno invertito, scambio HFE/HAA nella catena o statistiche di normalizzazione mancanti | Attivare subito l'E-stop e togliere potenza; tornare alla Fase 1 stampando giunto per giunto `qpos - default` e `action`, verificando mappatura per nome e integrazione ONNX |
| **Ronzio e vibrazione ad alta frequenza alle zampe in stazione eretta** | Latenza di controllo reale troppo elevata, `kp` eccessivo o penalità `action_rate` insufficiente | Ridurre `kp` reale / aumentare moderatamente `kd` in prova; verificare `T_loop` P99 e filtro passa-basso sulle azioni |
| **Deriva continua verso un lato camminando sul posto** | Offset di inclinazione nel montaggio IMU, baricentro non centrato o offset di zero articolare | Leggere il vettore gravità proiettata a riposo in piano verificando la vicinanza a `[0, 0, -1]`; ricalibrare gli zeri articolari, pesare per verificare il CoM e il bias IMU |
| **Scivolamento e caduta su piastrelle durante il passo** | Intervallo di attrito in addestramento troppo stretto (alto) o velocità tangenziale del piede all'impatto troppo elevata | Abbassare il limite inferiore dell'attrito in training a `0.3–0.4`, aumentare la penalità `foot_slip` e ridurre il tetto di comando su pavimenti lisci |
| **Colpo improvviso, rumore meccanico o sovracorrente in rampa PD** | Salto della rampa con `kp` pieno istantaneo, `q_0` congelato non coerente con la posa attuale o impuntamento/impigliamento nella fune | Attivare subito l'E-stop e controllare interferenze tra leveraggi e fune; verificare `t_ramp` (es. `2–3 s`), `kd_min > 0` e i limiti dei parametri di `compute_pd_ramp_step` |
| **Ritardo di fase o divergenza dell'andatura per crescita della latenza end-to-end** | Buffering di aggregazione USB, thread non real-time prelazionato, ritrasmissioni su bus o jitter tra core di inferenza | Instrumentare per tratte secondo l'equazione $\eqref{eq:loop-latency}$ per isolare il picco; controllare `latency_timer` FTDI, carico del bus CAN e pinning a singolo thread ONNX (vedi curva `0/20/40 ms` in `servo-gait-cmaes`) |
| **Riavvio o spegnimento improvviso per caduta di tensione / limite BEC** | Resistenza interna alta su batteria vecchia, scarica eccessiva o margine di corrente continua del BEC insufficiente | Registrare tensione minima del bus e corrente totale di picco, ispezionare caduta sui cavi di potenza e resistenza di contatto dei connettori; **risolvere prima il tetto di alimentazione, poi tarare il controllo** |
| **Ribaltamento o deriva lenta per quaternione errato o bias IMU non sottratto** | Confusione tra `[w, x, y, z]` MuJoCo e `[x, y, z, w]` ROS, inversione mancata nella rotazione o deriva termica non compensata | Verificare il segno di `[0, 0, -1]` sia da fermo sia inclinando manualmente sui quattro lati; riacquisire la finestra statica del bias e controllare il riferimento della velocità angolare |
| **Riavvio indesiderato dopo reset E-stop per replay di vecchi comandi o ricevute** | `reset_estop` privo di deduplica idempotente o conferma umana, oppure comandi di moto residui nella coda superiore | Svuotare la coda comandi e rientrare in `Passive`; imporre il bypass senza cache su `safe_stop`/`estop`, mantenere la deduplica `idempotency_key` su `reset_estop` e verificare `operator_ack: true` |

## 9. Fondamenti e progetti pratici correlati \{#related}

- **Teoria propedeutica e comunicazione**: [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese)
- **Capitoli chiave CS123 sui quadrupedi**: [Capitolo 1: Attuatori e controllo PD](/docs/practices/quadruped/cs123/pid-control) (attualmente in cinese) · [Capitolo 4: Costruire un quadrupede (MJCF e catene articolari)](/docs/practices/quadruped/cs123/quadruped-mjcf) (attualmente in cinese) · [Capitolo 6: Addestramento della politica (PPO)](/docs/practices/quadruped/cs123/rl-gait) (attualmente in cinese) · [Capitolo 8: Percezione visiva](/docs/practices/quadruped/cs123/perception) (attualmente in cinese)
- **Percorso di trasferimento su hardware reale Petoi Quaddle**: [Capitolo 11: Protocollo OpenCat e ponte seriale](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) (attualmente in cinese) · [Capitolo 12: Identificazione di sistema e accettazione a quattro livelli](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese) · [Appendice C: Limiti fisici rigidi e approssimazioni del modello](/docs/practices/quadruped/quaddle-mujoco/physical-limits) (attualmente in cinese)
- **Validazione cross-simulatore e piattaforme sorelle**: [Guida pratica alla validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) · [Sandbox SysID attuatore (sola CPU, zero dipendenze)](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) · [Ricerca di andature su CPU e stress test degli attuatori](/docs/practices/quadruped/servo-gait-cmaes/) (attualmente in cinese) · [Sim2Sim sullo stack ufficiale Unitree Go2](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) · [Sandbox MCP per RUA su bracci robotici (contratti e reset E-stop)](/docs/practices/robot-arm/rua-mcp-sandbox) · [Test di sicurezza su hardware reale SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese)
- **Panoramica diagnostica cross-livello**: [Manuale pratico di debug e diagnosi dei guasti per politiche incarnate (instabilità improvvisa in Sim2Real e scheda di post-mortem)](/docs/overview/embodied-debugging-playbook#sim2real-instability)
