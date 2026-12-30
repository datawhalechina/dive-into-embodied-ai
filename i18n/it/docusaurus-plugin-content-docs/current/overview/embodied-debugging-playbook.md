---
title: "Manuale pratico di debug e diagnosi dei guasti per politiche incarnate"
sidebar_position: 4
description: "Manuale diagnostico cross-livello per sistemi VLA, di apprendimento per imitazione, RL e piattaforme quadrupedi, umanoidi e bracci robotici: triage globale dei sintomi, albero decisionale unificato, equazioni di latenza ed età del fotogramma, verifica delle ipotesi e test di isolamento minimo per i cinque guasti più frequenti (vibrazioni e oscillazioni, presa a vuoto e offset sistematico, perdita di memoria nei compiti a lungo orizzonte, instabilità improvvisa in Sim2Real, reward hacking in RL) e scheda stampabile di post-mortem."
---

# Manuale pratico di debug e diagnosi dei guasti per politiche incarnate

Nell'ingegneria dell'IA incarnata, ciò che consuma più tempo di solito non è «cambiare di nuovo con un modello più grande», bensì **cercare l'errore al livello sbagliato davanti a un comportamento anomalo**: il problema sta nei salti alla giunzione tra chunk d'azione e nell'assenza di ensemble temporale, ma si continua ad aumentare i passi di addestramento; il guasto dipende da uno scambio nell'ordine dei giunti o dalla limitazione di corrente del BEC di alimentazione, ma si passa la notte a ritoccare i pesi della ricompensa PPO; manca una macchina a stati esterna di fase in un modello end-to-end, ma si triplica alla cieca il dataset.

Questo manuale raccoglie le evidenze empiriche e le trappole reali distribuite tra [VLA](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), [Teoria RL](/docs/foundations/rl-for-robotics/intro), [Volano dei dati nell'apprendimento per imitazione](/docs/practices/robot-arm/imitation-learning/placeholder), [Barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) e [Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) / [Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder), organizzandole in un **protocollo diagnostico stratificato eseguibile**: prima la sicurezza, poi la tabella di triage e l'albero decisionale per individuare il livello, quindi la falsificazione sistematica secondo lo schema **Sintomo → Verifica dell'ipotesi → Test di isolamento minimo → Soluzione**.

:::note[Dichiarazione sul perimetro di verifica ed evidenze]
Tutti i valori quantitativi, i limiti d'errore, i confronti di ablazione e i casi di guasto riportati in questo manuale sono rigorosamente tracciabili ai documenti tutorial e al codice sorgente già archiviati e verificabili in questo repository (sfondo bibliografico dei Capitoli 10 e 13 VLA, esperimenti Quaddle `vla-lab-notes` / `vla-decomposition` / `harness-vla-faults` / `sim2real-opencat`, stress test in pura simulazione `servo-gait-cmaes`, guide `sim2sim` e `sim2real-guide`, e log di addestramento su 10.000 iterazioni di Unitree G1). **Questo manuale non contiene alcun benchmark di articoli esterni non verificato, FPS misurato su hardware o log da robot fisico non archiviato**; nella scheda di post-mortem alla Sezione 9 tutti i campi di misura su hardware sono lasciati vuoti (`____`) per la compilazione in laboratorio. La build del sito e i controlli sulla documentazione verificano soltanto pagine statiche, collegamenti, ancore e riferimenti alle formule, e **non possono sostituire** l'identificazione di sistema su banco del robot target, le misure termiche sotto carico, i test di caduta di tensione della batteria né il collaudo fisico di arresto di emergenza / STO (Safe Torque Off).
:::

---

## 1. Matrice globale di triage dei sintomi \{#symptom-triage}

Quando il robot manifesta un comportamento anomalo, **il primo passo non è mai modificare il codice o riaddestrare il modello, bensì mettere in sicurezza la scena e localizzare il livello fisico o software minimo a cui appartiene il guasto**. La tabella seguente associa le cinque classi di guasto più frequenti al livello da ispezionare per primo, all'azione immediata di sicurezza e agli indicatori discriminanti minimi:

| Sintomo esterno tipico | Primo livello da controllare (per probabilità) | Azione immediata di sicurezza | Indicatori discriminanti minimi (verificabili in 1 minuto) | Sezione dedicata |
| :--- | :--- | :--- | :--- | :--- |
| **Ronzio ad alta frequenza, tremolii articolari, scatti alla giunzione tra chunk o pause periodiche** | Scheduling dell'inferenza / interpolazione multi-frequenza / dominio di clock / strati sensibili alla quantizzazione | Ridurre la rigidezza `kp` o limitare la velocità; se necessario passare allo smorzamento `Passive` | Rapporto di jitter d'inferenza `P99/P50`, jitter picco-picco del ciclo di controllo $J_{\text{pd}}$, salto tra estremi di chunk adiacenti $\lVert \Delta a \rVert$ | [§4 Vibrazioni e oscillazioni](#jitter-oscillation) |
| **La loss offline scende regolarmente, ma ad anello chiuso fallisce con presa a vuoto, offset o rotazione bloccata sul posto** | Post-elaborazione in valutazione / distribuzione dell'esperto / contratto dati / estrinseche telecamera | Sospendere l'aumento cieco di passi o dati; congelare il checkpoint corrente e salvare i video | Tasso di successo su più episodi a seed fissi (`≥20` episodi), audit di distribuzione ed esperto, normalizzazione delle feature e residuo estrinseco | [§5 Presa a vuoto e offset sistematico](#empty-grasp-bias) |
| **Le azioni a passo singolo funzionano, ma i compiti multifase saltano passi, ripetono all'infinito o producono falso completamento** | Orchestrazione del compito / controlli sull'età dei frame / deriva di localizzazione / contratto di idempotenza | Interrompere subito il compito automatico; vietare i retry ciechi su `irreversible_contact` | `a_frame = t - t_stamp`, residuo di localizzazione, conteggio `false_completion` del verificatore indipendente | [§6 Perdita di memoria a lungo orizzonte](#long-horizon-forgetting) |
| **Si ribalta subito cambiando simulatore, sferza le zampe all'accensione o si spegne riavviandosi dopo pochi secondi** | Contratti giunti/quaternioni / risolutore / latenza / limiti BEC di alimentazione e carico termico | Premere l'E-stop hardware / STO per tagliare potenza, agganciare la fune di sicurezza prima di ispezionare | Errori ONNX Layer 1–3 e `t_div`, vettore gravità proiettata a riposo $\mathbf{g}_b$, tensione minima di bus e carico termico RMS% | [§7 Instabilità improvvisa in Sim2Real](#sim2real-instability) |
| **Il ritorno in training sale ma la posa è bizzarra, muore subito all'avvio o il campione ideale crolla sotto disturbi** | Scala reale delle ricompense / logica di troncamento / falle nei vincoli fisici non modellati | Sospendere modifiche alla cieca di `scale`; ispezionare prima i log per singolo termine e le metriche fisiche | **Contributo netto dopo moltiplicazione per scala** di ciascun termine, `episode_length`, learning rate adattivo e `noise_std` | [§8 Reward hacking in RL](#reward-hacking) |

---

## 2. Albero decisionale unificato di diagnostica \{#decision-tree}

Il diagramma seguente collega l'osservazione iniziale dell'anomalia fino al test di isolamento minimo nella sezione appropriata. La regola cardine è **escludere dal basso verso l'alto prima i difetti strutturali rigidi (alimentazione/sicurezza/contratti) → poi temporizzazione e runtime harness (latenza/età dei frame/macchina a stati) → infine politica e dati (ripianificazione/distribuzione/ricompensa)**, evitando di sprecare ore di GPU in riaddestramento mentre è rotto un livello hardware o d'interfaccia sottostante.

```mermaid
flowchart TD
    START["Comportamento anomalo o calo in valutazione osservato"] --> SAFE{"Rischio di frustata articolare, fumo, sovracorrente o urto?"}
    SAFE -->|"Sì"| ESTOP["Eseguire subito E-stop L2/L3 e taglio potenza, conservare log e video"]
    ESTOP --> HW{"Instabilità immediata all'accensione/cambio stato o spegnimento improvviso?"}
    SAFE -->|"No"| HW

    HW -->|"Sì"| CH4["Vai a §7 Instabilità Sim2Real: verifica tensione, limite BEC, mappa giunti, quaternioni e ONNX a 3 livelli"]
    HW -->|"No"| WHERE{"Il problema si manifesta in training offline o ad anello chiuso?"}

    WHERE -->|"Training offline / curva di ritorno anomala"| CH5["Vai a §8 Reward hacking: verifica contributi scalati netti, only_positive_rewards, episode_length e falle"]
    WHERE -->|"Anello chiuso (simulazione o hardware)"| MULTI{"Abilità singola ok, ma salto fasi / falso completamento / frame obsoleto?"}

    MULTI -->|"Sì"| CH3["Vai a §6 Lungo orizzonte: verifica decomposizione, MAX_FRAME_AGE, residuo posa, lock idempotenti e verificatore"]
    MULTI -->|"No"| JITTER{"Presenta vibrazioni ad alta frequenza, pause o salti alla giunzione?"}

    JITTER -->|"Sì"| CH1["Vai a §4 Vibrazioni e oscillazioni: verifica d <= H - s, clock monotono, isolamento SPSC, interpolazione 50->500 Hz ed ensemble"]
    JITTER -->|"No"| CH2["Vai a §5 Presa a vuoto e offset: verifica esperto ad anello chiuso, contratto dati, estrinseche, leak normalizzazione e spin OOD"]

    CH1 --> EXP["Eseguire il test di isolamento minimo a variabile singola della sezione"]
    CH2 --> EXP
    CH3 --> EXP
    CH4 --> EXP
    CH5 --> EXP
    EXP --> FIX["Registrare confronto quantitativo prima/dopo -> Compilare scheda §9 -> Fissare test di regressione"]
```

---

## 3. Criteri quantitativi per latenza, età del fotogramma e giunzioni d'azione \{#timing-math}

Prima di entrare nei cinque capitoli dedicati ai singoli guasti, fissiamo tre gruppi di equazioni quantitative ricorrenti (tratte rispettivamente da [VLA Capitolo 10 RTC](/docs/foundations/vla/rtc_realtime_execution), [VLA Capitolo 13 Architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timing-equations), [RUA Capitolo 2 Barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness) e [Sim2Real Sezione 4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)).

### 3.1 Passi di ritardo dell'inferenza e vincolo di continuità del chunk d'azione \{#eq-delay-steps}

Sia $\Delta t$ il periodo di controllo della politica, $\delta$ la latenza totale di una singola inferenza (incluse rete e pre-elaborazione), e si supponga che il modello predica a ogni chiamata un chunk d'azione di lunghezza $H$ (prediction horizon) eseguendone i primi $s$ passi (execution horizon); allora il numero di passi di ritardo $d$ e il vincolo di continuità senza esaurimento del buffer sono espressi dall'equazione $\eqref{eq:dbg-delay-steps}$:

$$
\begin{equation}\label{eq:dbg-delay-steps}
d := \left\lfloor \frac{\delta}{\Delta t} \right\rfloor, \qquad d \le H - s
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:dbg-delay-steps}$:

| Simbolo | Significato e unità |
| :--- | :--- |
| $d$ | Numero di passi di controllo coperti da una singola inferenza (intero non negativo adimensionale) |
| $\delta$ | Tempo totale della singola inferenza dall'invio dell'osservazione alla disponibilità del nuovo chunk (`s`; in ingegneria usare P99 e non la media) |
| $\Delta t$ | Periodo di consumo dell'action chunk (`s`, ad es. `0.02 s` a `50 Hz`) |
| $H$ | Lunghezza totale del chunk d'azione predetto (prediction horizon) |
| $s$ | Numero di passi effettivamente impegnati ed eseguiti a ogni ciclo (execution horizon, con $1 \le s \le H$) |

Quando $d > H - s$, il chunk corrente si esaurisce prima dell'arrivo del successivo, provocando **pause sincrone (freeze/pause)**; anche quando vale $d \le H - s$, la commutazione rigida asincrona ingenua può comunque generare **salti di accelerazione e cambi di modo** al confine tra chunk adiacenti.

### 3.2 Scomposizione della latenza end-to-end dell'anello ed età effettiva del fotogramma \{#eq-loop-staleness}

Per gli anelli di controllo ad alta frequenza, la latenza totale dell'anello $T_{\text{loop}}$ dal campionamento dei sensori alla generazione di coppia sull'attuatore e l'età effettiva del fotogramma $a_{\text{eff}}(t)$ comprensiva del disallineamento di clock sono date dall'equazione $\eqref{eq:dbg-loop-staleness}$:

$$
\begin{equation}\label{eq:dbg-loop-staleness}
T_{\text{loop}} = T_{\text{sample}} + T_{\text{bus,up}} + T_{\text{infer}} + T_{\text{bus,down}} + T_{\text{act}}, \qquad
a_{\text{eff}}(t) = \max\bigl(0,\, t - \hat{t}_s\bigr) + \lvert \Delta t_{\text{skew}} \rvert_{\max} \le a_{\max}
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:dbg-loop-staleness}$ (unità in `s`, o convertiti uniformemente in `ms` in fase di profiling):

| Simbolo | Significato e confine di misura |
| :--- | :--- |
| $T_{\text{loop}}$ | Latenza totale end-to-end tra il campionamento dello stato fisico e la risposta di coppia nella direzione target sull'attuatore |
| $T_{\text{sample}}$ | Tempo di esposizione sensore / campionamento ADC, filtraggio e buffering del driver (es. `latency_timer` USB-Serial) |
| $T_{\text{bus,up}}$ | Tempo di risalita del frame di stato via CAN / DDS / seriale fino all'ingresso nella coda del processo di controllo |
| $T_{\text{infer}}$ | Tempo di composizione osservazioni, normalizzazione, calcolo di inferenza e clipping dei limiti di sicurezza |
| $T_{\text{bus,down}}$ | Tempo di invio del comando verso scheda driver/MCU fino al parsing e accodamento |
| $T_{\text{act}}$ | Tempo di salita dell'anello di corrente, recupero del gioco meccanico e prima coppia utile sull'attuatore |
| $t$, $\hat{t}_s$ | Lettura corrente dell'orologio principale monotono del gate (`CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW`) e timestamp originale di campionamento riportato nel dominio di riferimento |
| $\lvert \Delta t_{\text{skew}} \rvert_{\max}$ | Limite superiore conservativo del residuo di disallineamento tra quarzi diversi o host distinti (vietato sovrascrivere $\hat{t}_s$ con l'istante di ricezione) |
| $a_{\text{eff}}(t)$, $a_{\max}$ | Età effettiva conservativa del fotogramma incluso lo skew e soglia rigida massima consentita dal modo operativo |

> **Regola salva-errori**: se si osserva $\hat{t}_s > t + J_{\text{trig}}$ («timestamp nel futuro»), è severamente vietato troncarlo a `0` lasciandolo passare in silenzio: va classificato subito come guasto di sincronizzazione clock con blocco fail-closed.

### 3.3 Vincolo accoppiato età del fotogramma–velocità sul margine di frenata \{#eq-brake-margin}

Un fotogramma vecchio è pericoloso perché il moto fisico del robot non si ferma mentre il sistema attende l'immagine. Sostituendo l'età effettiva $a_{\text{eff}}(t)$ dell'equazione $\eqref{eq:dbg-loop-staleness}$ nella condizione di sicurezza in frenata si ottiene l'equazione $\eqref{eq:dbg-brake-margin}$:

$$
\begin{equation}\label{eq:dbg-brake-margin}
v_{\max}\bigl(a_{\text{eff}}(t) + \tau_{\text{stop}}\bigr) + d_{\text{brake}} \le r_{\text{safe}}
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:dbg-brake-margin}$:

| Simbolo | Significato e unità |
| :--- | :--- |
| $v_{\max}$ | Limite superiore di velocità lineare consentito al corpo o all'effettore finale nel modo di controllo corrente (`m/s`) |
| $\tau_{\text{stop}}$ | Latenza nel caso peggiore della catena dalla decisione di arresto del gate alla ricezione effettiva del comando di stop sull'attuatore (`s`) |
| $d_{\text{brake}}$ | Distanza fisica di arresto per inerzia dopo l'entrata in vigore del comando di stop (`m`) |
| $r_{\text{safe}}$ | Distanza libera di sicurezza o tolleranza di arrivo alla stazione consentita nello scenario corrente (`m`) |

**Ancore di scala temporale verificate nel repository** (tutte citate rigorosamente da file del repository, senza FPS di inferenza edge non misurati):

| File sorgente | Valori di riferimento | Implicazione diagnostica |
| :--- | :--- | :--- |
| [VLA Capitolo 10 RTC](/docs/foundations/vla/rtc_realtime_execution) (sfondo bibliografico) | A `50 Hz` $\Delta t = 20\text{ ms}$; KV prefill 3B circa `46 ms` (+ ~`13 ms` rete cablata); OpenVLA 7B accelerato circa `321 ms`; $\pi_{0.5}$ bimanuale su GPU circa `76 ms` (vanilla) – `97 ms` (RTC, + ~`10–20 ms` LAN remota) | L'inferenza di un grande modello supera di regola i `20 ms` del singolo passo: va resa asincrona rispettando l'eq. $\eqref{eq:dbg-delay-steps}$ |
| [RUA Capitolo 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#latency-and-staleness) / Quaddle Harness | `MAX_FRAME_AGE = 0.25 s`, `localization_limit = 0.045 m`, tolleranza stazione/traguardo `0.085 m` | Oltre `0.25 s` i frame vanno rifiutati; prima di andare su robot reale ricalcolare a ritroso $v_{\max}, \tau_{\text{stop}}, d_{\text{brake}}$ con l'eq. $\eqref{eq:dbg-brake-margin}$ |
| [VLA Capitolo 13 Architettura a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#timescale-table) (obiettivi di progetto) | Agent `~0.2–1 Hz` / consumo VLA `50 Hz` / PD `500 Hz` (`2 ms`) / MCU `10–20 kHz` (`50–100 µs`) | Il budget dell'anello di controllo veloce non deve mai includere latenza LLM/GPU e richiede isolamento fisico per processo |

---

## 4. Guasto 1: Vibrazioni, oscillazioni e salti alla giunzione dei chunk \{#jitter-oscillation}

**Sintomi tipici**: il robot dà un «colpetto» o inverte bruscamente direzione a cadenza fissa, oscilla velocemente destra-sinistra restando bloccato sul posto, i giunti ronzano e scaldano in stazione eretta o in marcia, oppure compaiono picchi periodici di coppia quando un VLA a 50 Hz pilota un anello PD a 500 Hz.

### 4.1 Verifica delle ipotesi \{#jitter-hypotheses}

| ID | Ipotesi concorrente | Meccanismo fisico / software | Firma osservabile |
| :--- | :--- | :--- | :--- |
| **H1** | **Salto di modo al confine del chunk o esaurimento per ritardo** | Timeout sincrono d'inferenza (viola l'eq. $\eqref{eq:dbg-delay-steps}$) o concatenazione asincrona ingenua di chunk appartenenti a traiettorie diverse, che innesca un blocco in rotazione OOD | Il periodo dello scatto coincide esattamente con $s \cdot \Delta t$: il moto è fluido dentro il blocco e salta solo al cambio chunk |
| **H2** | **Zero-Order Hold (ZOH) cross-frequenza o jitter di concorrenza** | Il nodo a 50 Hz mantiene a gradino il comando verso l'anello a 500 Hz; Python GIL / GC / inversione di priorità su mutex interrompono il thread real-time; uso misto di `CLOCK_REALTIME`; DDS su `RELIABLE` con head-of-line blocking | Lo spettro mostra armoniche a gradini di `50 Hz`, oppure picchi casuali di `5–30 ms` sul periodo di controllo |
| **H3** | **Disallineamento ritardo/rigidezza attuatore o rumore da quantizzazione** | La latenza d'anello $T_{\text{loop}}$ erode il margine di fase dello smorzamento; `kp` troppo alto, `kd` o `action_rate` insufficienti; rimbalzo eccessivo in andatura veloce; quantizzazione PTQ INT8 troppo aggressiva sull'Action Expert | Il ronzio autoeccitato persiste anche con comando statico e si attenua subito abbassando `kp` o tornando a FP16/BF16 |

### 4.2 Test di isolamento minimo \{#jitter-experiment}

1. **Esperimento A (separare confine dei chunk vs anello di basso livello)**: sostituire temporaneamente la politica superiore con un comando costante nullo o una sinusoide pura, mantenendo invariati il PD a 500 Hz e la catena di comunicazione. Se il ronzio sparisce, la causa principale è **H1** o la precisione numerica dell'Action Expert; se la vibrazione resta, puntare direttamente su **H2/H3**.
2. **Esperimento B (confronto con Temporal Ensembling senza riaddestramento)**: seguendo [Quaddle Capitolo 7](/docs/practices/quadruped/quaddle-mujoco/vla-training#temporal-ensembling) (attualmente in cinese) e l'[Appendice B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified) (attualmente in cinese), **senza toccare i pesi né riaddestrare**, confrontare sugli stessi seed fissi «ripianificazione a esaurimento completo del chunk» rispetto a «media esponenziale su blocchi sovrapposti (`replan=5, k=0.01`)».
   - **Evidenza verificata nel repository**: il checkpoint SmolVLA `18k` su Quaddle otteneva appena **`6/20` (30%)** con ripianificazione fissa a coda, bloccandosi spesso in rotazione sul posto davanti a bersagli posteriori; attivando solo lato valutazione il Temporal Ensembling in stile ACT (`replan=5, k=0.01`), il tasso di successo è salito subito a **`17/20`–`18/20` (85–90%, con tre valutazioni indipendenti 17/17/16)**.
3. **Esperimento C (ablazione monofattore su ritardo temporale e velocità dell'andatura)**:
   - In simulazione, a politica fissata, iniettare ritardi `0 / 20 / 40 ms` tramite coda FIFO (riferimento [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) (attualmente in cinese), stress test puro MuJoCo `3.7.0`: `ideal_cmaes` scende da `+8.73 m` a `+5.57 m` e **cade a `3.90 s` con `40 ms` (`+2.39 m`)**; `robust_cmaes` rimane stabile a `+4.68 / +4.44 / +4.43 m`).
   - Verificare di non avere forzato alla cieca la velocità dell'andatura di base: l'Appendice B di Quaddle dimostra che portando la marcia rettilinea ad anello aperto da `69.8 mm/s` a `108 mm/s` (+55%), il successo nella navigazione chiusa con VLA binario a 10 Hz crolla a circa **`24%`** — rimbalzi e inerzia elevati amplificano la sovraelongazione a ogni ripianificazione (un'andatura stabile con rimbalzo ridotto di `0.86 mm` batte la velocità limite in rettilineo).
4. **Esperimento D (latenza per quantili e fallback di precisione)**: strumentare l'intera catena con `CLOCK_MONOTONIC_RAW` secondo l'eq. $\eqref{eq:dbg-loop-staleness}$ registrando `P50 / P95 / P99 / P99.9 / Max` e `P99/P50`; riportare temporaneamente l'Action Expert quantizzato a FP16/BF16 confrontando l'ampiezza della vibrazione terminale.

### 4.3 Soluzione \{#jitter-fix}

- **Livello politica e giunzione (risolve H1)**:
  - Intervento rapido: attivare **Temporal Ensembling** con media esponenziale su chunk sovrapposti ($\hat{a}_t = \sum_i w_i a_{t\mid t_i}/\sum_i w_i,\; w_i = \exp(-k(t-t_i))$) oppure implementare produttore-consumatore asincrono + Guided Inference / soft masking come nel [VLA Capitolo 10 RTC](/docs/foundations/vla/rtc_realtime_execution).
  - Garantire il vincolo $d \le H - s$ dell'eq. $\eqref{eq:dbg-delay-steps}$; se $d$ sfora stabilmente, ridurre la latenza d'inferenza o aumentare moderatamente il margine di predizione anziché accorciare ulteriormente $s$.
- **Livello runtime e comunicazione (risolve H2)**:
  - Applicare il [disaccoppiamento asincrono a tre frequenze del Capitolo 13 VLA](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#tri-rate-processes): isolare in processi distinti Agent / VLA / `robotd_pd`, configurare `isolcpus` + `SCHED_FIFO` + `mlockall` sul core di controllo e sostituire i mutex con **slot SPSC wait-free a triplo buffer** eliminando l'inversione di priorità.
  - Trasferire immagini ad alta frequenza tramite POSIX `shm_open` + `mmap` + SeqLock zero-copy; configurare esplicitamente `LowState / LowCmd` a `500 Hz` su DDS con **`BEST_EFFORT` + `KEEP_LAST(1)`**, evitando `RELIABLE` di default che provoca head-of-line blocking.
  - Inserire tra 50 Hz e 500 Hz un'**interpolazione lineare del primo ordine con limitazione della pendenza**, eliminando i gradini ZOH; usare ovunque `CLOCK_MONOTONIC` / `CLOCK_MONOTONIC_RAW` per controllo e timeout.
- **Livello controllo e precisione numerica (risolve H3)**:
  - Ridurre `kp` su hardware reale, aumentare moderatamente `kd` o attivare il filtro passa-basso sulle azioni (verificando che `last_action` reiniettata nell'osservazione rispetti il contratto di training, vedi §7), e introdurre in addestramento randomizzazione del ritardo di 1–3 passi più penalità `action_rate`.
  - In quantizzazione mantenere **Action Expert, LayerNorm/RMSNorm e statistiche di normalizzazione in FP16/BF16 o FP32**, evitando che il denoising multi-passo amplifichi l'errore PTQ a bassi bit.

---

## 5. Guasto 2: Presa a vuoto, offset sistematico e «loss in calo ma anello chiuso che fallisce» \{#empty-grasp-bias}

**Sintomi tipici**: la loss L1 o di Flow Matching scende in modo pulito durante il training, ma ad anello chiuso il robot manca costantemente la presa di qualche centimetro, ignora bersagli alle spalle, resta intrappolato a girare in uno stato OOD oppure mostra una singola GIF riuscita ma crolla nelle valutazioni su più episodi.

### 5.1 Verifica delle ipotesi \{#bias-hypotheses}

| ID | Ipotesi concorrente | Meccanismo fisico / software | Firma osservabile |
| :--- | :--- | :--- | :--- |
| **H1** | **Covariate shift e overfitting (peggiora addestrando di più)** | Accumulo dell'errore BC lungo i passi temporali, oppure sovrallenamento di dataset piccoli su texture visive statiche; oppure estrapolazione sistematica introdotta da ripianificazione/quantizzazione | La loss di training tocca nuovi minimi, ma i checkpoint intermedi ottengono punteggi migliori ad anello chiuso rispetto ai checkpoint finali |
| **H2** | **Difetto o leak nel contratto dell'esperto / dei dati** | L'esperto si ribalta in certi settori ma le traiettorie fallite vengono filtrate in silenzio; mescolanza tra angoli target `leader` e letture ritardate `follower`; statistiche `stats.json` contaminate dal validation set; `frame_index` disallineato dopo taglio frame; assenza di loss mask sui frame di padding | Fallimento sistematico in uno specifico quadrante o posa, oppure ricostruzione offline perfetta ma ampiezza/direzione distorta online |
| **H3** | **Offset estrinseco telecamera/profondità o campione di test troppo piccolo** | Supporto telecamera leggermente spostato sul robot reale, calibrazione intrinseca/estrinseca scaduta o timestamp non allineati che causano un offset fisso di alcuni centimetri; conclusioni tratte da 1–5 video con forte varianza casuale | Il vettore d'errore della presa a vuoto mostra uno scostamento costante nello spazio di lavoro o cresce linearmente con la profondità |

### 5.2 Test di isolamento minimo \{#bias-experiment}

1. **Esperimento A (scansione multi-checkpoint su ≥20 episodi a seed fissi, rifiutando l'autoinganno del singolo video)**: valutare checkpoint iniziali, intermedi e tardivi sullo stesso set di seed fissi per almeno **20 episodi ad anello chiuso**.
   - **Evidenza verificata nel repository**: in [ACT trasferimento bimanuale del cubetto](/docs/practices/vla/act) (attualmente in cinese; RTX 4080 SUPER, `50k` passi, L1 loss `0.0631`), il reward massimo di un singolo episodio fallito era appena `2/4`; estendendo la prova a 10 episodi il tasso di successo è risultato del `60%`; nella valutazione finale ad anello chiuso su 20 episodi si è attestato a **`10/20` (50%)**. Un singolo video riuscito non prova mai la convergenza.
2. **Esperimento B (autoverifica dell'esperto su tutti i settori prima di modificare il modello)**: far rieseguire all'esperto scriptato (o al replay delle dimostrazioni) il ciclo chiuso nei settori con alto tasso di fallimento.
   - **Evidenza verificata nel repository**: nell'[Appendice B di Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#arc-gear-failure) (attualmente in cinese) si ipotizzava inizialmente che «il fallimento con bersaglio esattamente dietro = copertura insufficiente dei dati»; testando 8 andature candidate si è scoperto invece che la marcia di sterzata ad arco era intrinsecamente difettosa (differenza di frequenza debole `1.5/2.5 Hz` oscillante nella zona morta, differenza forte `1.0/3.0 Hz` che ribalta con roll `> 30°` dopo ~`2 s`, stessa ampiezza in opposizione di fase che sfreccia a `118 mm/s` per annullamento dei rulli unidirezionali). Passando alla sterzata asimmetrica per duty (`steer_L = 1.22` / `steer_R = 0.61 rad/s`), l'esperto è salito subito a **`21/21`**, rendendo finalmente utilizzabili i dati raccolti.
3. **Esperimento C (applicare il metodo delle sei ipotesi falsificate di Quaddle — non fidarsi alla cieca delle leve intuitive)**: nell'[Appendice B di Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes#six-falsified) (attualmente in cinese), davanti al collo di bottiglia `2/20 → 6/20`, il team ha testato una variabile alla volta **falsificando tutte e 6 le ipotesi più comuni lato training**:
   - ① Audit del bilanciamento delle 90k frame (avanti 44% / sinistra 32% / destra 24%, simmetria posteriore) → ❌ escluso;
   - ② Aumento dei passi di denoising Flow Matching `10 → 20` → ❌ pari a 10 passi;
   - ③ Vincolo rigido mutuo del quantizzatore con troncamento di `vx` negativo → ❌ fermo a `2/20`;
   - ④ Semplice aumento dei passi di training `18k → 30k → 43k` → ❌ **`6/20 → 5/20 → 2/20` peggioramento da overfitting**;
   - ⑤ Azione 1D a singolo canale + recupero da perturbazione lunga 15–30 s → ❌ `3/20` e `2/20`, peggio della baseline 2D `6/20`;
   - ⑥ **DAgger ad anello chiuso con raccolta dagli stati di spin OOD della politica e riaddestramento (`18k → 24k`)** → ❌ **appena `3/20`**, incapace di spezzare il blocco rotazionale!
   - Solo passando, a pesi invariati, al **Temporal Ensembling (`replan=5, k=0.01`)** in valutazione si è saliti a **`17/20 → 18/20` (90%)**; in seguito, integrando in modo mirato 48 episodi `seq-depart` (buco distributivo in partenza ad ampio angolo vicino al blocco) fino a `22k`, si sono stabilizzati `18/20` su L2 e `17/20` su L4.
4. **Esperimento D (verifica in sola lettura di contratto dati e riproiezione estrinseca)**: ispezionare nell'ordine `meta/info.json` → `meta/stats.json` → `timestamp/frame_index/episode_index` nel Parquet → orientamento frame degli MP4 (vedi [Volano dei dati §2](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-dataset)); verificare il residuo di riproiezione della telecamera su angoli di scacchiera nota o riferimenti fissi del tavolo (vedi [Calibrazione sensori](/docs/foundations/perception/sensor-calibration-sim2real) e [Calibrazione online e diagnosi guasti](/docs/foundations/perception/online-calibration-diagnosis)).

### 5.3 Soluzione \{#bias-fix}

- **Eliminare illusioni di valutazione e di distribuzione**: riportare intervalli di confidenza e distribuzione per fase su seed fissi con `≥20` episodi; se «più passi fanno calare il punteggio», fermare subito e tornare al checkpoint migliore ad anello chiuso, provando prima Temporal Ensembling e verifica dell'esperto su tutti i settori prima di decidere DAgger o nuove raccolte.
- **Correggere i bug rigidi del contratto dati**:
  - Calcolare le statistiche di normalizzazione (`stats.json` / `norm_stats.json`) esclusivamente sul training set, vietando qualsiasi contaminazione dal validation/holdout set;
  - Uniformare la semantica fisica di `action` (angoli giunto assoluti vs incrementi di posa, radianti vs gradi, **comando `leader` vs lettura ritardata `follower`**, segno apertura/chiusura pinza);
  - Dopo taglio o unione di episodi, asserire `len(table) == length` e `frame_index == np.arange(length)`, applicando una **maschera di loss sui frame di padding al contorno**.
- **Raccolta mirata invece di raddoppio cieco**: quando emerge un buco di stato preciso (come `seq-depart` in partenza accostata su Quaddle), raccogliere solo quella sottodistribuzione con breve fine-tuning a learning rate ridotto verificato sul set di regressione.
- **Affidare gli offset geometrici alla calibrazione deterministica**: per scostamenti fissi di supporto/telecamera, ricalibrare intrinseche ed estrinseca `T_cam^base` salvando la versione di calibrazione, rifiutando di far «imparare a memoria» al VLM estrinseche scadute.

---

## 6. Guasto 3: Perdita di memoria nei compiti a lungo orizzonte, falso completamento e disallineamento su frame obsoleti \{#long-horizon-forgetting}

**Sintomi tipici**: presa a passo singolo o «raggiungi il blocco rosso» funzionano bene, ma appena il compito diventa «aggira l'ostacolo» o «prima blocco rosso poi blocco blu, fermati se vedi il verde», la politica salta passi, vaga avanti e indietro, valida il traguardo con un fotogramma vecchio in cache oppure, dopo deriva odometrica o timeout RPC, **ripete azioni non idempotenti o segnala un falso completamento**.

### 6.1 Verifica delle ipotesi \{#forgetting-hypotheses}

| ID | Ipotesi concorrente | Meccanismo fisico / software | Firma osservabile |
| :--- | :--- | :--- | :--- |
| **H1** | **Politica reattiva end-to-end oltre il limite di memoria dell'architettura** | Un piccolo modello reattivo con backbone congelato e privo di macchina a stati esterna fatica a mantenere insieme sequenza multifase, trigger condizionali ed evitamento locale | Raddoppiando i dati il successo L3/L4 ristagna o cala leggermente; tipico il «salto del primo passo» o l'urto diretto su blocchi non target |
| **H2** | **Assenza di gate che lascia passare frame obsoleti, deriva e auto-validazione** | Driver o buffer restituiscono immagini scadute senza controllare il $t_{\text{stamp}}$ originale (violando le eq. $\eqref{eq:dbg-loop-staleness}$ e $\eqref{eq:dbg-brake-margin}$); la funzione di esecuzione controlla solo `ok: true` senza verificatore indipendente | La traccia mostra residuo di localizzazione oltre soglia oppure `completed = true` scattato mentre il robot è fuori tolleranza |
| **H3** | **Retry non idempotenti e contesa concorrente dello stato** | Retry alla cieca su `push` / `rotate` dopo timeout di rete (sommando effetti fisici collaterali); mancanza di `idempotency_key` e lock ottimistico `expected_state_version`; `stop` inghiottito dal normale throttler | Lo stesso sottobiettivo logico risulta eseguito due volte, oppure il log mostra comandi concorrenti in conflitto ed E-stop ritardato |

### 6.2 Test di isolamento minimo \{#forgetting-experiment}

1. **Esperimento A (isolare la memoria di fase: end-to-end vs abilità atomiche congelate + orchestrazione deterministica)**: mantenendo **identici al byte** seed, criteri di successo e pesi L2, scomporre il compito composto in «macchina a stati deterministica + strato riflesso locale + abilità a passo singolo congelate».
   - **Evidenza verificata nel repository** ([Quaddle Capitolo 8 `vla-decomposition`](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition), attualmente in cinese): espandendo i dati end-to-end da `200 episodi / 6k passi` a `600 episodi / 12k passi` (`×3` dati, `×2` passi), **L3 evitamento ostacoli è sceso da `3/20` (15%) a `2/20` (10%)**, mentre **L4 composizione condizionale è rimasto `0/20` (0%)**. Congelando L2 (`skill_nav(color)`) e aggiungendo uno strato riflesso per blocchi non target (`< 15 cm`, sterzata `±100°` per `0.8 s` con azzeramento del buffer di Ensembling) più un orchestratore di fase, **a zero riaddestramento e zero modifiche ai pesi**:
     - **L3 evitamento ostacoli**: `10% (2/20)` → **`80% (16/20)`**;
     - **L4 composizione condizionale**: `0% (0/20)` → **`85% (17/20)`** («fermati sul verde» `10/10`, «prima rosso poi blu» tratto rosso `10/10`, commutazione `10/10`, tratto blu `7/10`; i 3 residui dipendono dal collo di bottiglia cinematico a `~5°/s` sul lato debole in partenza accostata).
2. **Esperimento B (matrice di iniezione guasti: gate locali accesi vs spenti)**: in un corridoio di simulazione fisso iniettare deriva odometrica, frame obsoleti in cache e ostruzione di corsia, confrontando l'harness con e senza controlli locali.
   - **Evidenza verificata nel repository** ([Quaddle Capitolo 10 `harness-vla-faults`](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults#fault-injection), attualmente in cinese, e [RUA Capitolo 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety#verified-evidence), matrice su sola CPU **5 scenari × 2 seed × 3 modalità = 30 episodi**):
     - nello scenario ostruito `blocked`, tutti e tre i gruppi ottengono `2/2` arresti sicuri con zero collisioni;
     - escludendo lo scenario ostruito, le modalità `fixed` ed `event` con gate attivi (`MAX_FRAME_AGE = 0.25 s`, `localization_limit = 0.045 m`, tolleranza `0.085 m`) raggiungono **`8/8` con zero falsi completamenti**; la modalità `step` priva di gate ottiene soltanto **`2/8` veri passaggi generando `6/8` falsi completamenti**;
     - replay `combined` seed 0 (`event`): a ~`5.9 s` rileva deriva `> 4.5 cm` e sosta `0.9 s` per rilocalizzarsi; alla stazione B rifiuta il frame vecchio in cache (età del primo frame `11.3 s`), riacquisisce un frame blu fresco in ~`1.4–1.7 s` e si arresta entro la tolleranza di `8.5 cm`.
3. **Esperimento C (intercettazione frame obsoleti e dry-run deduplica seriale)**: avviare `vla_mission` con `--inject-stale` (frame vecchio da `0.85 s`) esportando i log seriali.
   - **Evidenza verificata nel repository** (`stop_on_green` · `expert` · seed `7000` · MuJoCo `3.16.0`): verifica completata in `10.5 s` (`verified: true`, `stale_rejects: 1` con `stop` forzato); le `85` invocazioni di abilità a `10 Hz` vengono ridotte da throttling e deduplica di `OpenCatBridge` a soli **`8` token effettivamente trasmessi** (~`90%` di scritture seriali ridondanti risparmiate).

### 6.3 Soluzione \{#forgetting-fix}

- **Stratificazione architetturale (risolve H1)**: smettere di forzare una macchina a stati multifase dentro pesi end-to-end; congelare le abilità a corto orizzonte validate come `Skill` standard (es. protocollo `NavigationSkill`), delegando **transizioni di fase, budget temporali per segmento (es. `60 s`) e riflessi locali anti-urto** a un orchestratore deterministico o a un Policy Graph dichiarativo (vedi [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)).
- **Freschezza delle osservazioni e verificatore indipendente (risolve H2)**:
  - Conservare il `t_stamp` monotono originale su tutti i frame sensoriali e imporre ad ogni passo la verifica delle eq. $\eqref{eq:dbg-loop-staleness}$ e $\eqref{eq:dbg-brake-margin}$; frame obsoleti o residui di localizzazione anomali vanno respinti avviando `RETRY / RECOVER` limitati (es. attesa massima riconvergenza posa `3.5 s`, max `3` nuovi scatti), passando ad `ABORT` a budget esaurito.
  - Separare fisicamente il valore di ritorno dell'esecutore dal **Temporal Verifier**: il verificatore accetta solo prove a finestra scorrevole immutabili `(t, stamp, station/camera_id, pose, image/color)` conteggiando esplicitamente `false_completion`; per i pianificatori esterni imporre `timeout = 20 s`, `max_retries = 0` e whitelist `allowed_actions`.
- **Lock idempotenti, stato ignoto e arresto d'emergenza esente da throttling (risolve H3)**:
  - Eseguire tutte le abilità MCP che alterano lo stato fisico attraverso una **coda seriale FIFO a scrittore singolo** dotata di `idempotency_key` e lock ottimistico `expected_state_version`; su timeout di `irreversible_contact` marcare sempre **`UNKNOWN_STATE`**, imponendo una ri-osservazione in sola lettura ed evitando retry ciechi.
  - `stop / safe_stop / estop` devono effettuare un **bypass incondizionato di throttling, deduplica e lock di versione** (verificando sempre i default del costruttore: ad es. `OpenCatBridge.__init__` parte con `min_interval_s=0.0, dedupe=False`, quindi va abilitato esplicitamente `0.2 s / True` all'ingresso, e solo `estop()` attiva il blocco permanente mentre `check_watchdog()` invia `kbalance` senza blocco).

---

## 7. Guasto 4: Instabilità improvvisa in Sim2Real, frustate articolari da disallineamento e spegnimento termico o da alimentazione \{#sim2real-instability}

**Sintomi tipici**: la politica cammina stabile nell'ambiente di training, ma cambiando motore fisico (MJX / Isaac Lab → MuJoCo / stack ufficiale / WASM) o al cambio di stato sull'hardware reale sferza violentemente le zampe, si ribalta sempre da un lato, scivola su piastrelle oppure si spegne e riavvia dopo pochi passi con servomotori bollenti.

### 7.1 Verifica delle ipotesi \{#sim2real-hypotheses}

| ID | Ipotesi concorrente | Meccanismo fisico / software | Firma osservabile |
| :--- | :--- | :--- | :--- |
| **H1** | **Disallineamento di contratto tra simulatori o in deployment (più frequente)** | Errore di ordine o segno dei giunti (DFS vs BFS / slot SDK), confusione quaternioni `wxyz` vs `xyzw`, rotazione $R^\top$ mancante o duplicata, normalizzazione omessa o doppia, stati nascosti/FIFO non azzerati, differenze di risolutore o attrito | Frustata violenta all'inverso già al primo frame, oppure stabile a `yaw = 0` ma ribaltamento immediato a `yaw = ±0.7 rad` |
| **H2** | **Saturazione del tetto di alimentazione o soglia termica (da verificare prima lato hardware)** | Protezione continua da sovracorrente del BEC, caduta di tensione su batteria vecchia ad alta resistenza interna che provoca reset da sottotensione della MCU, carico termico RMS dei servi prossimo al surriscaldamento rispetto alla coppia di stallo effettiva | Il robot si spegne o riavvia all'improvviso prima ancora di completare l'azione, oppure la coppia cala visibilmente dopo qualche minuto con giunti bollenti |
| **H3** | **Latenza attuatori, gioco meccanico o basso attrito non coperti** | L'hardware reale presenta `20–40 ms` di latenza d'anello non randomizzata, gioco degli ingranaggi o attrito al suolo più basso, oppure il passaggio diretto da `Passive` a `kp` pieno genera un picco di corrente all'avvio | Test in sospensione regolare, ma scivolamento o ribaltamento appena appoggia/accelera o sovracorrente istantanea all'alzamento |

### 7.2 Test di isolamento minimo \{#sim2real-experiment}

1. **Esperimento A (contratto numerico ONNX a tre livelli e localizzazione del primo frame divergente `t_div`)**: seguire l'imbuto dal più veloce al più completo come nella [Guida Sim2Sim §2.6](/docs/practices/quadruped/sim2sim/placeholder#onnx-parity-script), senza mai toccare subito il pavimento:
   - **Layer 1 (contratto statico)**: campionare 256 ingressi su $\mu \pm 3\sigma$ ($\mathcal{N}(0, I)$ senza normalizzazione) confrontando framework di training e ORT, richiedendo $\max|\Delta| < 10^{-5}$ (es. Pupper v3 archiviato `1.5497e-06`; LSTM stateless Unitree G1 da `127 KB`, `max_err = 1.19e-6` su 9 snapshot).
   - **Layer 2 (fixture fisiche multi-imbardata)**: verificare `observation` e `action` con imbardata non nulla (es. `yaw = 0, 0.7, -0.4 rad`) per smascherare bug di mappa giunti e trasposta di quaternioni/matrici di rotazione.
   - **Layer 3 (diff per frame ad anello chiuso per trovare `t_div`)**: `t_div = 0` indica bug in reset / stato iniziale / stato nascosto / riempimento FIFO; divergenza al primo contatto indica risolutore / attrito / catena chiusa; deriva dopo vari cicli indica guadagni PD, `decimation`, latenza o versione minore di MuJoCo (es. browser/locale `3.16.0` vs primi test GPU VLA `3.8.1` su Quaddle).
2. **Esperimento B (tabella rapida dei sei disallineamenti ad alto rischio verificati nel repository)**:

| Dimensione del contratto | Casi ad alto rischio verificati nel repository | Controllo obbligatorio |
| :--- | :--- | :--- |
| **Ordine dei giunti e catena cinematica** | **Go2** training `FL/FR/RL/RR` vs `scene_go2.xml` / SDK `FR/FL/RR/RL` (`joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`); **Pupper v3** reale `pupper_v3.xml` usa `HFE (±Y) → HAA (-X) → KFE (±Y)`, non confondere con `skeleton.xml` di CS123 (`HAA → HFE → KFE`, `FL/FR/RL/RR`); **Flamingo** riordino BFS vs DFS | Vietato hardcodare indici; in avvio eseguire **binding per nome** con `mj_name2id` / `actuator_trnid`, e in sospensione inviare `±0.05–0.10 rad` singolo giunto per verificare la regola della mano destra |
| **Quaternioni e vettore gravità proiettata** | MuJoCo / Isaac Lab usano **`[w, x, y, z]`**, ROS / SciPy usano **`[x, y, z, w]`**; asse anteriore Go2/Pupper `+X`, Quaddle **`-Y`** | A riposo in piano $\mathbf{g}_b$ deve valere **`[0, 0, -1]`**; inclinare a mano sui 4 lati verificando i segni asse per asse |
| **Contratti speciali d'osservazione in training** | **Pupper v3** `pupper_env.py:475` applica un'ulteriore `rotation.T` a `qvel[3:6]` già in sistema corpo, e reinserisce `last_action` grezza saturata anziché `filtered_action` EMA | **L'unico criterio è la coerenza esatta col contratto visto dal checkpoint** (`pupper.mjs:23-24` lo replica fedelmente); per correggerlo occorre riaddestrare e riesportare in sincrono |
| **Normalizzazione integrata e reset** | Go2 integra `Sub/Div` (`opset 17`); Pupper v3 nessuna normalizzazione; G1 LSTM espone `(obs, h_in, c_in)` | Verificare assenza o duplicazione di normalizzazione; al reset azzerare `last_action`, `filtered`, `h/c` e riempire la FIFO con la posa nominale |
| **Risolutore, attrito e catene chiuse** | Go2 MJX → stack ufficiale (`vx: 0.93 → 0.85`, `vy: 0.30 → 0.18`, `wz: 0.81 → 0.41`); Quaddle piedini sferici `14 mm/s` vs rulli `70–113 mm/s`, residuo `<equality><connect>` `< 2 mm` | Archiviare SHA-256 del modello e versione MuJoCo; eseguire regressione automatica multi-comando (`npm run check:simulation`) |
| **Tipo di attuatore e percorso PD** | Pupper `pupper_v3.xml` sovrascrive `biasprm` a runtime con `kp = 5.0, kd = 0.25`; Go2 usa `<motor>` + PD esterno `kp=[20, 20, 40]`, `kd=[1, 1, 2]` | Non confondere `<position>`/`<general>` con `<motor>` a PD esterno; verificare `dt`, `decimation` e `ctrlrange` |

3. **Esperimento C (verifica del tetto di alimentazione e del carico termico — escludere prima l'hardware, poi tarare gli algoritmi)**: riferimento ai 100 scenari di perturbazione combinata in MuJoCo `3.7.0` di [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#monte-carlo) (attualmente in cinese; **pura simulazione, non ancora validato su hardware reale**):
   - **BEC sottodimensionato da `5A`**: perfino `robust_cmaes` (capace di `100/100` con alimentazione sana) subisce **`100/100` cadute per taglio da sovracorrente** (`0.26 s` nel test monofattore; notare che la tensione minima mediana resta a `6.74 V` senza attivare la soglia di sottotensione di `4.8 V`, quindi un semplice voltmetro rischia di non diagnosticare la protezione da sovracorrente!).
   - **Batteria vecchia ad alta resistenza interna (`6.6 V / 0.22 Ω`)**: `robust_cmaes` cala a `79/100` (`21` cadute per reset da sottotensione), con **tensione minima mediana trascinata a `4.72 V`** (`4.68 V` nel test monofattore, a ridosso della soglia di reset a `4.5 V`); `ideal_cmaes` crolla a `0/100` (`60` spegnimenti).
   - **Confronto con alimentazione sana (`2S LiPo + 15A BEC`)**: `robust_cmaes` **`100/100`** (`7.02 V`, RMS `23.5%`, 0 spegnimenti), mentre `ideal_cmaes` resta a `6/100` (`77` cadute, `11` spegnimenti).
   - **Soglie rosse del carico termico RMS**: monitorare `RMS(τ_i / τ_stall)` — **`> 36%` attiva il preavviso di riscaldamento continuo** e **`> 50%` attiva l'arresto per surriscaldamento**; con servi dalla coppia reale dimezzata al `50%` rispetto ai dati dichiarati, un carico apparente del `24.7%` corrisponde già al **`49.4%`** della coppia di stallo reale, con alto rischio di bruciatura latente.

### 7.3 Soluzione \{#sim2real-fix}

- **Rispettare rigorosamente il collaudo su robot reale in cinque fasi senza salti**: seguire nell'ordine la [Guida Sim2Real §7](/docs/practices/quadruped/sim2real-guide/placeholder#bringup-checklist) — **Replay offline (Dry Run) → Test a vuoto in sospensione (Air-Test) → Stazione eretta a velocità zero su fune di sicurezza (≥30 s) → Bassa velocità su piano (limite 30%–50%) → Rilascio progressivo e anti-disturbo**; al primo avviamento operare obbligatoriamente in coppia (operatore principale + addetto E-stop con diritto di veto).
- **Alzamento graduale e rinforzo alimentazione**: in `FixStand` applicare una **rampa lineare PD** di `2.0–3.0 s` ($k_{d,\min} > 0$, limiti software rientrati di $\Delta q_{\text{margin}}$ es. `0.05–0.10 rad` dai finecorsa meccanici); sostituire prima BEC sottodimensionati o batterie ad alta resistenza controllando le cadute sui morsetti, poi rifinire i guadagni.
- **Consolidare la gerarchia E-stop L0–L3 e il ripristino idempotente**:
  - `L0 Anello chiuso normale` → `L1 Degradazione e blocco` (preavvisi lievi su età frame / residuo / corrente) → **`L2 E-stop software con blocco`** (ribaltamento / timeout battito / `RMS > 50%` / pulsante soft: usa `safetyBypass` per **aggirare incondizionatamente throttling, deduplica e lock di versione** passando a smorzamento puro `kp=0, kd>0` o `kbalance` con blocco) → **`L3 E-stop hardware / STO`** (taglio fisico del bus di potenza, vietato riarmo automatico software).
  - **Contratto esplicito di `reset_estop`**: può aggirare throttling e lock `expected_state_version`, ma **deve conservare la deduplica tramite `idempotency_key` e imporre `operator_ack: true`** (impedendo che il replay di una vecchia ricevuta sblocchi un nuovo E-stop bloccato), rientrando esclusivamente in attesa `Passive` e mai direttamente in `Velocity` (vedi i test unitari contrattuali nella [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)).

---

## 8. Guasto 5: Reward hacking in RL, terminazione prematura intenzionale e illusione di scala \{#reward-hacking}

**Sintomi tipici**: il ritorno di training sale ma il robot resta immobile impalato, si contorce a terra, sfrutta collisioni anomale per «volare» accumulando punti o si ribalta di proposito per chiudere subito l'episodio evitando penalità negative; oppure la curva di ritorno totale scende nelle fasi avanzate e lo sviluppatore taglia i pesi uccidendo una run sana; oppure ancora il «campione di velocità» in simulazione ideale crolla appena riceve un disturbo.

### 8.1 Verifica delle ipotesi \{#reward-hypotheses}

| ID | Ipotesi concorrente | Meccanismo fisico / software | Firma osservabile |
| :--- | :--- | :--- | :--- |
| **H1** | **Suicidio prematuro intenzionale o stasi passiva (somma negativa non troncata)** | La somma delle penalità di regolarizzazione per passo resta negativa, quindi la politica scopre che «cadere subito e terminare» accumula meno punti negativi, oppure «restare fermo» incassa `alive` sicuro rispetto a camminare | `episode_length` collassa su valori bassissimi (morte precoce), oppure `episode_length` è al massimo ma l'errore di inseguimento velocità è pari al target intero |
| **H2** | **Illusione di scala guardando solo i numeri grezzi di `scale`** | Si scambia `scale = -2.5e-7` per «praticamente spento» e `scale = -20.0` per «penalità severissima», ignorando che i quadrati delle grandezze fisiche di stato differiscono anche di $10^7$ ordini di grandezza | Moltiplicando per 10 un peso o non cambia nulla oppure l'andatura muore di colpo / inizia a vibrare |
| **H3** | **Sfruttamento di falle del simulatore o diagnosi errata delle oscillazioni tardive** | PPO / CMA-ES spreme l'assenza di ritardo, limiti termici o cadute di tensione nella simulazione ideale; oppure si interpreta un ribilanciamento tardivo tra esplorazione e regolarizzazione a `episode_length` ormai saturo come «crollo del training» | Il campione ideale crolla sotto perturbazioni; oppure il ritorno totale oscilla mentre `episode_length` resta inchiodato al tetto massimo |

### 8.2 Test di isolamento minimo \{#reward-experiment}

1. **Esperimento A (scomposizione dei contributi scalati netti e controllo congiunto con `episode_length`)**: mai fissare soltanto la curva del ritorno totale! Estrarre subito dai log i **contributi netti per termine dopo moltiplicazione per `scale * dt`**, controllando in parallelo `episode_length`, `noise_std` e il learning rate adattivo su KL.
   - **Evidenza verificata nel repository** ([Unitree G1: 16 termini di ricompensa e dinamica PPO su 10.000 iterazioni](/docs/practices/humanoid/unitree-g1/reward-and-training), attualmente in cinese):
     - **Meccanismo anti-suicidio precoce**: in `unitree_rl_gym` è impostato **`only_positive_rewards = True`**, troncando a `0` eventuali somme negative di passo e impedendo alla politica di limitare le perdite cadendo subito; i 4 incentivi positivi (`tracking_lin_vel +1.0`, `tracking_ang_vel +0.5`, `contact +0.18`, `alive +0.15`) collaborano con i 12 termini di regolarizzazione negativa per «prima sopravvivere, poi camminare bene» (`episode_length ≥ 1000`, pari a 20 s pieni, raggiunto per la prima volta all'iterazione `1,135`).
     - **`scale` grezzo vs contributo netto reale**: `dof_acc` ha peso configurato di appena **`-2.5e-7`**, ma poiché l'accelerazione articolare al quadrato raggiunge ordine $10^5$, nelle ultime 500 iterazioni il suo contributo netto arriva a **`-0.089`** (terza penalità più forte!); al contrario `feet_swing_height` ha peso **`-20.0`**, ma poiché $(0.08\text{ m})^2 = 0.0064$ e l'errore a convergenza è minimo, nelle ultime 500 iterazioni pesa appena **`-0.0094`**. Nello stesso periodo i contributi netti principali sono: `tracking_lin_vel +0.802`, `contact +0.298`, `tracking_ang_vel +0.187`, `alive +0.149`, `action_rate -0.114`, `dof_vel -0.088`, `lin_vel_z / ang_vel_xy / hip_pos` ciascuno `-0.045`, `torques -0.043`, `orientation -0.0045`.
     - **Calo tardivo ≠ collasso del training**: dopo l'iterazione `8,000` il ritorno totale smussato scende dall'area di picco (massimo `23.110 @ 5,285`, picco smussato `22.614 @ 5,539`) fino a **`17.42` (iterazione `9,021`)** per poi risalire a **`20.36`**, ma per tutto il tempo **`episode_length` rimane stabile nell'intervallo massimo `993–1002`**, il learning rate adattivo resta a `1.30e-3` e `noise_std` converge a `0.41–0.53` — si tratta di un ribilanciamento dinamico tra inseguimento di velocità, regolarizzazione di fluidità e rumore esplorativo, **non di una politica che cade**!
2. **Esperimento B (contromisura anti-exploit in ambiente perturbato — vale sia per RL sia per ottimizzazione black-box)**: sottoporre la politica campionessa dell'ambiente ideale a uno stress test non ideale (es. [`servo-gait-cmaes`](/docs/practices/quadruped/servo-gait-cmaes/#failure-cases), attualmente in cinese, pura simulazione): `ideal_cmaes` sfrutta l'assenza di riduzione coppia, ritardo zero e alimentazione infinita ottenendo **`+8.73 m` (RMS `44.2%`, picchi `18.3–23.2 A`)**, ma sui 100 scenari combinati crolla subito a **`6/100` (`77` cadute, `11` spegnimenti)**.
3. **Esperimento C (sonda anti-cheating a velocità zero e grandi angoli)**: in valutazione iniettare forzatamente `(vx, vy, wz) = (0, 0, 0)` confrontando lo spostamento netto rispetto a comandi non nulli, e verificare che non vengano aggirate le condizioni di terminazione anomale (es. `up_in_body_z < cos(0.52)`, circa `30°`, nel Capitolo 6 di CS123) né introdotte forze esterne fittizie `xfrc_applied != 0`.

### 8.3 Soluzione \{#reward-fix}

- **Eliminare suicidio precoce e stasi (risolve H1)**: verificare l'equilibrio tra termini positivi e negativi e `only_positive_rewards = True` (oppure progettare una penalità di terminazione adeguata garantendo che il ritorno per passo di un buon inseguimento superi nettamente la sola resa di `alive`); se resta bloccato fermo, verificare che la larghezza $\sigma$ del kernel gaussiano di `tracking_lin_vel` non sia troppo stretta impedendo ogni gradiente iniziale.
- **Tarare i parametri sul «contributo netto scalato reale» (risolve H2)**: modificare `1` solo termine per volta tenendo fissi gli altri, guidati dalle quote di contributo netto nei log a regime (evitando che una penalità di fluidità soffochi del tutto l'incentivo di velocità o che una penalità sui limiti risulti quasi nulla).
- **Scrivere i limiti fisici reali nell'obiettivo e nei vincoli anziché sperare nei ritocchi a posteriori (risolve H3)**: abilitare già in addestramento/ricerca l'inviluppo coppia-velocità, il ritardo FIFO di controllo, la randomizzazione di attrito/massa e la penalità sul carico termico RMS (confrontando l'obiettivo multi-mondo `0.55 × mean + 0.45 × min` di `robust_cmaes`, che porta il superamento sotto perturbazioni da `6/100` a `100/100`); per i confini rigidi di sicurezza (ribaltamento, limiti software, sovracorrente) non affidarsi mai alle sole ricompense morbide, ma demandare la protezione alle barriere rigide inferiori (§7.3).
- **Valutare razionalmente le oscillazioni tardive**: dichiarare il collasso solo quando **`episode_length` crolla nettamente, `noise_std` diverge o le metriche fisiche di inseguimento peggiorano insieme**; altrimenti conservare più checkpoint intermedi e tardivi selezionando con lo stesso benchmark ad anello chiuso.

---

## 9. Scheda stampabile di post-mortem dei guasti (campi hardware vuoti) \{#postmortem-card}

Dopo ogni guasto non banale in simulazione o su hardware reale in laboratorio, copiare o stampare la tabella seguente per archiviarlo separatamente. **È severamente vietato inserire stime o dati fittizi segnaposto: lasciare vuoto `____` ogni campo non misurato.**

### A. Informazioni di base e baseline ambientale \{#postmortem-baseline}

| Campo | Valore compilato | Campo | Valore compilato |
| :--- | :--- | :--- | :--- |
| ID evento / Data | `____` | Piattaforma robot / Numero serie | `____` |
| Operatore principale / Addetto sicurezza | `____ / ____` | Commit repository / Versione config | `____` |
| Percorso pesi politica / SHA-256 | `____` | Versione simulatore / MuJoCo / Runtime | `____` |
| Tensione a vuoto batteria / Resistenza int. | `____ V / ____ Ω` | Corrente continua nominale BEC | `____ A` |
| Materiale suolo / Temperatura ambiente | `____ / ____ °C` | Stato fune di sicurezza ed E-stop | `[ ] Pronti  [ ] N/A (solo simulazione)` |

### B. Localizzazione dei sintomi e impronte misurate chiave \{#postmortem-symptoms}

| Campo | Valore compilato | Campo | Valore compilato |
| :--- | :--- | :--- | :--- |
| Categoria primaria guasto | `[ ] Vibrazioni  [ ] Presa a vuoto  [ ] Lungo orizzonte  [ ] Sim2Real  [ ] Reward hacking` | Fase di attivazione (§7 5 fasi / offline) | `____` |
| Istante primo evento / Primo frame divergente $t_{\text{div}}$ | `____ s / tick ____` | Errore assoluto max ONNX Layer 1/2 | `____` |
| Gravità proiettata a riposo $\mathbf{g}_b$ | `[____, ____, ____]` | Età fotogramma osservazione $a_{\text{frame}}$ (Max) | `____ s` |
| Latenza end-to-end $T_{\text{loop}}$ P50 / P95 / P99 / Max | `____ / ____ / ____ / ____ ms` | Rapporto di jitter `P99 / P50` | `____` |
| Tensione minima di bus / Corrente totale di picco | `____ V / ____ A` | Giunto più caldo / Carico RMS% | `____ / ____ %` |
| Livello E-stop attivato (L0–L3) e codice causa | `____` | Percorso video grezzo / Trace JSONL | `____` |

### C. Verifica delle ipotesi, test di isolamento minimo e chiusura della correzione \{#postmortem-resolution}

| ID ipotesi | Contenuto dell'ipotesi | Impostazione test minimo a variabile singola (comando / Seed) | Confronto prima → dopo | Esito |
| :--- | :--- | :--- | :--- | :---: |
| **H1** | `____` | `____` | `____ → ____` | `[ ] Confermata  [ ] Falsificata  [ ] Da testare` |
| **H2** | `____` | `____` | `____ → ____` | `[ ] Confermata  [ ] Falsificata  [ ] Da testare` |
| **H3** | `____` | `____` | `____ → ____` | `[ ] Confermata  [ ] Falsificata  [ ] Da testare` |

| Voce di chiusura | Valore compilato |
| :--- | :--- |
| Sintesi della causa radice in una frase | `____` |
| Mitigazione temporanea | `____` |
| Soluzione definitiva e PR / Commit collegati | `____` |
| Test di regressione fissato (script / asserzione / Seed) | `____` |
| Firma verifica finale / Giudizio complessivo | `____` · `[ ] Pass  [ ] Fail  [ ] Hold` |

---

## 10. Letture correlate nel repository e cassetta degli attrezzi diagnostici \{#related}

- **Panoramica e punti di ingresso**: [Panoramica degli approcci all'IA incarnata](/docs/overview/embodied-ai-roadmap) · [Mappa dei percorsi di studio](/docs/overview/learning-path) (attualmente in cinese) · [Laboratorio di simulazione online](/simulation) (prova Go2 / Pupper v3 / G1 / Quaddle senza configurazione nel browser e test di spinta con `P`)
- **Temporizzazione, deployment a bassa latenza e involucro di sicurezza**:
  - [VLA Capitolo 10: Esecuzione in tempo reale RTC e rilascio di sistema](/docs/foundations/vla/rtc_realtime_execution)
  - [VLA Capitolo 13: Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [RUA Capitolo 2: Architettura runtime a bassa latenza, contratti MCP, verificatore temporale e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
  - [RUA Capitolo 9: Rilevamento dei guasti incarnati, attribuzione causale e allineamento dell'incertezza (AHA / REFLECT / KnowNo / Guardian)](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment) (dal triage manuale offline all'attribuzione automatica online e alla richiesta di aiuto tramite predizione conforme)
  - [Percezione: ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [Calibrazione online, valutazione e diagnosi guasti](/docs/foundations/perception/online-calibration-diagnosis) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese)
- **Apprendimento per imitazione, esperimenti negativi VLA e decomposizione dei compiti**:
  - [Volano dei dati incarnati e panorama dei benchmark open-source](/docs/practices/robot-arm/imitation-learning/placeholder) · [Addestramento manipolazione bimanuale ACT](/docs/practices/vla/act) (attualmente in cinese) · [Teoria dell'apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (attualmente in cinese)
  - [Quaddle Capitolo 7: Fine-tuning SmolVLA e Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese) · [Capitolo 8: Limiti VLA e decomposizione dei compiti](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) (attualmente in cinese) · [Appendice B: Esperimenti negativi e limite di accelerazione](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) (attualmente in cinese)
  - [Quaddle Capitolo 10: Iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) · [Capitolo 11: Ponte seriale OpenCat](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) (attualmente in cinese) · [Capitolo 12: Identificazione di sistema e accettazione a livelli](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese)
- **Contratti tra simulatori, sicurezza su hardware e dinamica delle ricompense RL**:
  - [Guida pratica alla validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) · [Guida ingegneristica al deployment Sim2Real per quadrupedi](/docs/practices/quadruped/sim2real-guide/placeholder) · [Ricerca di andature su CPU e stress test degli attuatori](/docs/practices/quadruped/servo-gait-cmaes/) (attualmente in cinese)
  - [Locomozione Go2: Esportazione ONNX e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) · [Unitree G1: Funzione di ricompensa e dinamica su 10.000 iterazioni](/docs/practices/humanoid/unitree-g1/reward-and-training) (attualmente in cinese) · [Unitree G1: Sim2Sim e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (attualmente in cinese)
  - [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) · [Introduzione al reinforcement learning e al controllo](/docs/foundations/rl-for-robotics/intro)

**Comandi diagnostici di riferimento rieseguibili offline su sola CPU** (eseguire dalla root del repository o dal sottoprogetto corrispondente dopo aver preparato l'ambiente secondo il relativo README):
- `npm run check:simulation` (regressione automatica cross-motore in browser WASM su Go2 / Pupper v3 / G1 / H1 / H1-2 / MicroDuck)
- `codes/practices/quadruped/servo-gait-cmaes/`: `stress_test.py` (13 ablazioni monofattore e stress test su 100 mondi perturbati)
- `codes/practices/quadruped/quaddle-mujoco/`: `python -m harness.mission_runner --suite inspection --scenario all --mode all --seeds 0 1` e `opencat_bridge.py --selftest`
- `codes/practices/robot-arm/rua-mcp-sandbox/`: unit test in pura libreria standard Python 3 per contratti MCP, frame obsoleti e bypass E-stop
