---
title: "Sandbox di identificazione di sistema (SysID) e calibrazione dei residui per attuatore a singolo giunto"
sidebar_label: "Sandbox SysID attuatore"
sidebar_position: 5
displayed_sidebar: practicesQuadrupedSidebar
description: "Sandbox didattica basata su sola libreria standard Python 3 per l'identificazione di sistema (SysID) di un attuatore quasi-direct-drive (QDD) / CC a singolo giunto: modellazione di inerzia rotazionale, smorzamento viscoso, attrito coulombiano e ritardo discreto puro, allineamento al punto medio ZOH, regressione ridge normalizzata per colonne con diagnostica del numero di condizionamento tramite Jacobi 3×3, risultati reali di quattro esperimenti e limiti onesti rispetto all'identificazione a corpo intero."
---

# Sandbox di identificazione di sistema (SysID) e calibrazione dei residui per attuatore a singolo giunto

Nella [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder#gap-sources) e nella [Guida pratica alla validazione Sim2Sim §2.5](/docs/practices/quadruped/sim2sim/placeholder#actuator-latency), abbiamo sottolineato più volte che la **discrepanza dinamica dell'attuatore** (inerzia riflessa del rotore, smorzamento, attrito coulombiano e saturazione di coppia) e il **ritardo puro di bus e controllo** rappresentano le cause principali dell'ampliamento del Sim2Real Gap. Tuttavia, prima di portare il robot su un banco dinamometrico o eseguire un'identificazione a corpo intero, gli ingegneri trascurano spesso tre trappole basilari capaci di compromettere l'intera procedura di identificazione:

1. **Ignorare lo sfasamento di mezzo passo dovuto al mantenimento di ordine zero (ZOH) discreto**: regredire l'accelerazione angolare alle differenze centrali `ddq[k]` direttamente sul comando non allineato `tau_cmd[k - d]` porta sistematicamente la stima del ritardo a cadere tra `d` e `d + 1`, distorcendo in direzioni opposte sia lo smorzamento sia l'inerzia.
2. **Confondere il «comando non limitato» con la «coppia fisicamente efficace»**: appena nella finestra di acquisizione entrano anche pochi campioni in saturazione di coppia, i minimi quadrati usano il picco di comando teorico gonfiato per spiegare un'accelerazione limitata, alterando gravemente inerzia e smorzamento stimati.
3. **Fidarsi di un basso residuo in addestramento trascurando il numero di condizionamento del regressore**: su traiettorie lente a velocità quasi costante o a rampa, il residuo di addestramento appare piccolissimo, mentre i parametri possono discostarsi dai valori reali del 60%–95%, fino a peggiorare l'inseguimento in velocità ad anello chiuso.

Per questo motivo, il presente tutorial mette a disposizione in [`codes/practices/quadruped/sysid-actuator-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/quadruped/sysid-actuator-sandbox) una sandbox didattica di identificazione di sistema per attuatore a singolo giunto in **puro Python 3 (sola libreria standard)** — senza dipendenze di terze parti, GPU, MuJoCo o NumPy — corredata da 10 test unitari deterministici `unittest` e 4 esperimenti diagnostici standard.

:::note[Dichiarazione sui confini di verifica e sull'origine dei parametri]
Questa sandbox è un **modello didattico surrogato su sola CPU di un attuatore a 1-DoF riferito all'albero d'uscita**: tutti i valori predefiniti di inerzia, smorzamento, attrito coulombiano, deviazione standard del rumore e limite di coppia riportati nel testo sono **parametri sintetici idealizzati a scopo di esempio** (non dati misurati su un banco dinamometrico fisico). Tutti i risultati di identificazione, le energie residue, gli RMSE ad anello chiuso e i tempi di esecuzione dei test unitari riportati in questa pagina provengono dall'esecuzione reale su `Python 3.14.5` in questo repository. La sandbox **non può sostituire** l'identificazione dinamica multi-corpo, la modellazione di trasmissioni cedevoli/gioco meccanico, l'addestramento RL su GPU oppure la calibrazione al banco e l'accettazione di sicurezza hardware su robot fisici.
:::

## 1. Posizionamento della sandbox e architettura dei moduli {#why-sysid}

La pipeline complessiva di identificazione e validazione ad anello chiuso su set di hold-out è schematizzata di seguito:

```mermaid
flowchart LR
    REF["Generatore traiettorie di eccitazione<br/>Multisinuso rich / rampa lenta poor"] --> SIM["Simulatore surrogato 1-DoF<br/>Ritardo FIFO + saturazione + RK4(ZOH) + rumore"]
    SIM --> DIFF["Accelerazione alle differenze centrali<br/>Esclusione rigorosa dei bordi 0 e N-1"]
    DIFF --> ALIGN["Allineamento al punto medio ZOH e finestra unica<br/>[d_max+1, N-2] + maschera saturazione opzionale"]
    ALIGN --> NORM["Normalizzazione per colonne + Jacobi 3x3<br/>Numero di condizionamento adimensionale kappa"]
    NORM --> RIDGE["Eliminazione gaussiana con pivoting parziale<br/>Stima ridge (J, b, tau_c)"]
    RIDGE --> SWEEP["Scansione a griglia del ritardo d in [0, d_max]<br/>Controllo di validità fisica dei parametri grezzi"]
    SWEEP --> EVAL["Validazione su set hold-out indipendente<br/>Energia residua a 1 passo + RMSE PD+FF ad anello chiuso"]
```

| File | Responsabilità principali | Interfacce chiave |
| :--- | :--- | :--- |
| `actuator_model.py` | Modello surrogato 1-DoF riferito all'albero d'uscita, coda FIFO di ritardo discreto in ingresso (lunghezza `d_ticks + 1`), saturazione di coppia, integrazione RK4 a sotto-passi (ZOH), rumore di misura deterministico tramite `random.Random`, validazione rigorosa degli ingressi e generatori di traiettorie di eccitazione / hold-out | `ActuatorParams`, `DiscreteDelayQueue`, `rk4_step_zoh`, `simulate_actuator` |
| `sysid.py` | Accelerazione angolare alle differenze centrali, allineamento della coppia al punto medio ZOH, filtraggio con maschera accoppiata di saturazione, regressore normalizzato per colonne, decomposizione spettrale simmetrica `3×3` di Jacobi in pura libreria standard, minimi quadrati con regolarizzazione ridge tramite eliminazione gaussiana con pivoting parziale, scansione del ritardo su finestra uniforme e 4 esperimenti standard | `jacobi_eigenvalues_3x3`, `solve_linear_3x3`, `fit_ridge_for_delay`, `sweep_delay_and_identify`, `run_experiment` |
| `run_sandbox.py` | Interfaccia CLI con supporto a `--experiment {nominal_id,delay_mismatch,friction_saturation,excitation_poor,all}`, `--json` e `--trace-out`; intestazioni del report leggibile formattate dinamicamente dai parametri a runtime | `main`, `result_to_dict`, `format_human_report` |
| `tests/test_sysid_sandbox.py` | 10 test unitari deterministici `unittest`: audit AST a zero dipendenze esterne e divieto di esecuzione dinamica, verifica analitica dello spettro di Jacobi e della regressione ridge, ordine FIFO/saturazione, rifiuto di ingressi non validi, diagnostica dei 4 esperimenti e determinismo bit-a-bit della CLI | `TestPureStdlibAndSecurity`, `TestNumericalPrimitives`, `TestSysIdExperiments`, `TestDeterminismAndCLI` |

## 2. Modello surrogato dell'attuatore a singolo giunto e derivazione matematica {#model-and-math}

### 2.1 Dinamica sull'albero d'uscita, saturazione e ritardo discreto FIFO {#dynamics-and-delay}

Accorpando l'inerzia riflessa del rotore $N^2 J_m$ e l'inerzia del link nell'inerzia rotazionale equivalente sull'albero d'uscita $J$ (per il meccanismo dell'inerzia riflessa vedi [Attuatori, teleoperazione e selezione dei bus §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability)), e sostituendo nell'intorno di velocità nulla la funzione discontinua $\operatorname{sign}(\dot{q})$ con una tangente iperbolica regolare, si ottiene la dinamica continua dell'attuatore a 1-DoF sull'albero d'uscita espressa nell'equazione $\eqref{eq:sysid-dynamics}$:

$$
\begin{equation}\label{eq:sysid-dynamics}
J\,\ddot{q} + b\,\dot{q} + \tau_c \tanh\!\left(\frac{\dot{q}}{v_0}\right) = \tau_{\mathrm{eff}}
\end{equation}
$$

Il comando di coppia calcolato dal controllore al passo $k$, $\tau_{\mathrm{cmd}}[k]$, attraversa dapprima una coda FIFO (First-In, First-Out) di capacità $d_{\mathrm{ticks}} + 1$ per modellare il ritardo discreto di comunicazione/driver, e viene poi limitato dal tetto hardware di corrente/coppia dell'attuatore secondo l'equazione $\eqref{eq:sysid-fifo-sat}$:

$$
\begin{equation}\label{eq:sysid-fifo-sat}
\tau_{\mathrm{eff}}[k] = \operatorname{clip}\!\bigl(\tau_{\mathrm{cmd}}[k - d_{\mathrm{ticks}}],\; -\tau_{\max},\; \tau_{\max}\bigr),
\qquad d_{\mathrm{ticks}} \in \mathbb{Z}_{\ge 0}
\end{equation}
$$

Tutti i simboli sono definiti come segue:

- $q, \dot{q}, \ddot{q}$: angolo articolare (`rad`), velocità angolare (`rad/s`) e accelerazione angolare (`rad/s²`) sull'albero d'uscita;
- $J > 0$: inerzia rotazionale equivalente totale riportata all'albero d'uscita (`kg·m²`);
- $b \ge 0$: coefficiente di smorzamento viscoso (`N·m·s/rad`);
- $\tau_c \ge 0$, $v_0 > 0$: ampiezza della coppia di attrito coulombiano (`N·m`) e scala di velocità di regolarizzazione (`rad/s`);
- $\tau_{\mathrm{cmd}}[k]$, $\tau_{\mathrm{eff}}[k]$, $\tau_{\max} > 0$: coppia comandata grezza, coppia fisicamente efficace in uscita e limite di saturazione (`N·m`);
- $d_{\mathrm{ticks}}$: numero intero di passi di ritardo puro discreto in ingresso (con passo di controllo $\Delta t = 0.005\text{ s}$, `d = 1, 2, 3` corrispondono rispettivamente a `5, 10, 15 ms`).

L'integrazione in simulazione mantiene costante a tratti (Zero-Order Hold, ZOH) il valore $\tau_{\mathrm{eff}}[k]$ su ciascun intervallo di controllo $[t_k, t_{k+1}]$, eseguendo `substeps = 8` sotto-passi di Runge-Kutta del quarto ordine (RK4). `ActuatorParams`, `DiscreteDelayQueue`, `rk4_step_zoh` e `simulate_actuator` rifiutano rigorosamente valori `bool`, `NaN`, `Inf`, $J \le 0$, smorzamento o attrito negativi e ritardi negativi.

### 2.2 Differenze centrali e allineamento al punto medio ZOH {#central-diff-zoh}

Data la sequenza campionata delle velocità angolari $\{\dot{q}[k]\}_{k=0}^{N-1}$, la stima dell'accelerazione angolare sui passi interni tramite differenze centrali segue l'equazione $\eqref{eq:sysid-central-diff}$ (escludendo rigorosamente i passi di bordo $k = 0$ e $k = N - 1$):

$$
\begin{equation}\label{eq:sysid-central-diff}
\hat{\ddot{q}}[k] = \frac{\dot{q}[k+1] - \dot{q}[k-1]}{2\,\Delta t},
\qquad k \in [1,\, N - 2]
\end{equation}
$$

**Una trappola numerica critica riprodotta sperimentalmente durante lo sviluppo della sandbox**: in una simulazione ZOH o in un azionamento digitale, $\tau_{\mathrm{eff}}[k]$ resta costante sull'intervallo $[t_k, t_{k+1}]$, quindi il suo punto medio effettivo d'azione cade in $t_k + 0.5\Delta t$; analogamente, il punto medio di $\tau_{\mathrm{eff}}[k-1]$ cade in $t_k - 0.5\Delta t$. Se nella regressione si allinea la derivata centrata $\hat{\ddot{q}}[k]$ all'istante $t_k$ direttamente con il singolo campione $\tau_{\mathrm{cmd}}[k-d]$, entrambi i candidati $d = d_{\mathrm{true}}$ e $d = d_{\mathrm{true}} + 1$ risultano sfasati di $0.5\Delta t$! Nella prima versione di prova di questa sandbox, ciò portava tutti e tre gli esperimenti ben eccitati a stimare sistematicamente il ritardo come $d_{\mathrm{true}} + 1$ (ad esempio in `nominal_id` con valore vero `d = 2`, il candidato `d = 2` otteneva un residuo `RMSE = 0.03532`, mentre `d = 3` risultava inferiore con `0.03290`, e i valori stimati di `J / b / tau_c` risultavano esattamente a cavallo tra le due soluzioni).

Integrando la dinamica continua separatamente sui due intervalli $[t_{k-1}, t_k]$ e $[t_k, t_{k+1}]$, sommando e dividendo per $2\Delta t$, si ricava l'equazione di allineamento centrata al secondo ordine $O(\Delta t^2)$ al punto medio ZOH $\eqref{eq:sysid-zoh-mid}$:

$$
\begin{equation}\label{eq:sysid-zoh-mid}
J\,\hat{\ddot{q}}[k] + b\,\dot{q}[k] + \tau_c\tanh\!\left(\frac{\dot{q}[k]}{v_0}\right)
\approx \bar{\tau}_{\mathrm{cmd}}[k; d]
\equiv \frac{\tau_{\mathrm{cmd}}[k - d] + \tau_{\mathrm{cmd}}[k - d - 1]}{2}
\end{equation}
$$

Ritagliando per tutti i ritardi candidati $d \in [0, d_{\max}]$ **esattamente la stessa finestra di indici allineata** $k \in [d_{\max} + 1,\, N - 2]$ (intervallo chiuso), si garantisce che $k - d - 1 \ge 0$ non esca mai dai limiti e che ogni valore candidato di $d$ venga valutato sullo stesso identico insieme di campioni. Quando è attivo `exclude_saturated=True`, se uno qualunque dei due comandi accoppiati $\tau_{\mathrm{cmd}}[k - d]$ o $\tau_{\mathrm{cmd}}[k - d - 1]$ raggiunge la soglia $\tau_{\max} - \epsilon_{\mathrm{sat}}$, l'intero passo viene scartato, impedendo che una semisaturazione contamini la media al punto medio.

### 2.3 Regressione ridge normalizzata per colonne, numero di condizionamento Jacobi e scansione del ritardo {#ridge-jacobi-sweep}

Si costruisce la matrice regressore grezza $\Phi \in \mathbb{R}^{M \times 3}$, la cui $m$-esima riga è il vettore delle caratteristiche $\phi_m = [\hat{\ddot{q}}[k_m],\, \dot{q}[k_m],\, \tanh(\dot{q}[k_m]/v_0)]$. Poiché le tre colonne hanno ordini di grandezza fisici molto diversi (nelle scale tipiche della sandbox l'accelerazione angolare raggiunge decine di `rad/s²`, mentre $\tanh(\cdot)$ è limitato in `[-1, 1]`), calcolare direttamente il numero di condizionamento su $\Phi^\top \Phi$ porterebbe a **diagnosticare erroneamente una collinearità dovuta solo alle unità di misura**.

Per questo `sysid.py` normalizza prima ciascuna colonna rispetto alla propria norma $L_2$, $s_j = \lVert \Phi_{:,j} \rVert_2$ ($j \in \{0, 1, 2\}$), ottenendo $\tilde{\Phi}_{:,j} = \Phi_{:,j} / s_j$ e una matrice di Gram simmetrica semidefinita positiva $G = \tilde{\Phi}^\top \tilde{\Phi}$ con diagonale unitaria; quindi risolve le equazioni normali della regressione ridge adimensionale $\eqref{eq:sysid-ridge}$:

$$
\begin{equation}\label{eq:sysid-ridge}
\bigl(\tilde{\Phi}^\top \tilde{\Phi} + \lambda I_3\bigr)\,\tilde{\boldsymbol{\theta}} = \tilde{\Phi}^\top \mathbf{y},
\qquad \hat{\theta}_j = \frac{\tilde{\theta}_j}{s_j},
\qquad \hat{\boldsymbol{\theta}} = [\hat{J},\, \hat{b},\, \hat{\tau}_c]^\top
\end{equation}
$$

Il sistema lineare è risolto tramite eliminazione gaussiana con pivoting parziale `solve_linear_3x3`; parallelamente, la decomposizione spettrale simmetrica `3×3` di Jacobi in pura libreria standard `jacobi_eigenvalues_3x3` calcola gli autovalori di $G$, $0 \le \lambda_{\min} \le \lambda_{\mathrm{mid}} \le \lambda_{\max}$, definendo il **numero di condizionamento della matrice regressore normalizzata per colonne** (indipendente dalla scala) $\kappa(\tilde{\Phi})$ come nell'equazione $\eqref{eq:sysid-kappa}$:

$$
\begin{equation}\label{eq:sysid-kappa}
\kappa(\tilde{\Phi}) = \sqrt{\frac{\lambda_{\max}(G)}{\lambda_{\min}(G)}}
\end{equation}
$$

Il ciclo esterno esegue una scansione a griglia su $d \in [0, d_{\max}]$ selezionando il modello con il minimo errore quadratico medio residuo (MSE), **senza alcuna troncatura silenziosa**: se la soluzione ridge grezza viola $J > 0$, $b \ge 0$ o $\tau_c \ge 0$, vengono riportati fedelmente i valori grezzi e il flag `raw_physically_valid` viene impostato a `False`; se $\kappa(\tilde{\Phi})$ supera `kappa_warn_threshold = 30.0`, viene emesso l'avviso `HIGH_CONDITION_NUMBER` e viene imposto `calibrated = False`.

## 3. Esecuzione rapida, CLI e test unitari {#cli-and-tests}

Eseguire dalla directory `codes/practices/quadruped/sysid-actuator-sandbox/` (senza attivare ambienti virtuali né installare pacchetti esterni):

```bash
# 1. Eseguire tutti i 10 test unitari deterministici
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti e 4 gli esperimenti standard (intestazione formattata dinamicamente a runtime)
python3 run_sandbox.py --experiment all

# 3. Generare il report JSON con valori rigorosamente finiti (allow_nan=False)
python3 run_sandbox.py --experiment nominal_id --json

# 4. Esportare la traccia deterministica passo per passo sul set hold-out in JSONL
python3 run_sandbox.py --experiment all --trace-out outputs/sysid_trace.jsonl
```

Ogni riga del file JSONL corrisponde a un passo nella finestra di valutazione hold-out `[d_max+1, N_eval-2]` e contiene i seguenti campi numerici finiti o booleani: `experiment`, `tick`, `t`, `q_ref`, `dq_ref`, `q`, `dq`, `tau_cmd`, `tau_eff`, `tau_eff_mid`, `tau_pred_before`, `tau_pred_after`, `residual` (definito come `tau_eff_mid - tau_pred_after`) e `saturated` (che segnala se l'intervallo accoppiato `[k-1, k]` ha raggiunto la saturazione di coppia).

**Risultato misurato dei test unitari** (`Python 3.14.5`, `python3 -m unittest discover -s tests -v`):

- Esito dell'esecuzione: **`Ran 10 tests in 0.918s` / `OK`**;
- Asserzioni coperte: audit AST statico a zero dipendenze esterne (ammessi solo `sys.stdlib_module_names` e moduli locali) con divieto esplicito di `importlib`, `eval`, `exec`, `compile`, `__import__`; verifica dello spettro analitico e dell'ortogonalità di Jacobi `3×3`; verifica in forma chiusa dell'eliminazione gaussiana con pivoting parziale e della regressione ridge normalizzata per colonne; condizioni al contorno del ritardo FIFO e ordine rispetto alla saturazione; rifiuto di ingressi non validi (`bool`/`NaN`/`Inf`/J non positivo/ritardo negativo/tutti campioni saturi); asserzioni su errori e diagnostica dei 4 esperimenti; **identità bit-a-bit** di JSON e JSONL tra due esecuzioni consecutive (mediante `TemporaryDirectory` per file temporanei isolati).

## 4. Risultati reali dei quattro esperimenti standard e diagnostica ingegneristica {#experiments}

### 4.1 Parametri predefiniti degli esperimenti (valori sintetici idealizzati) {#experiment-params}

Tutti e quattro gli esperimenti adottano $\Delta t = 0.005\text{ s}$ (`200 Hz`), `substeps = 8`, `N_id = 1000` (`5.0 s`), `N_eval = 800` (`4.0 s`, set hold-out multisinusoidale con frequenze e fasi indipendenti), `d_max = 6`, $\lambda = 10^{-6}$, $v_0 = 0.08\text{ rad/s}$, `kappa_warn = 30.0`, rumore di misura $\sigma_q = 0.0005\text{ rad}$, $\sigma_{\dot{q}} = 0.004\text{ rad/s}$, $\sigma_\tau = 0.015\text{ N·m}$ e stima iniziale CAD approssimata `(J0=0.018, b0=0.06, tau_c0=0.10, d0=0)`:

| Nome esperimento | Tipo di eccitazione | `J` reale (`kg·m²`) | `b` reale (`N·m·s/rad`) | `tau_c` reale (`N·m`) | `d_ticks` reale (`ms`) | `tau_max` (`N·m`) | Obiettivo diagnostico |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `nominal_id` | Multisinuso a 4 frequenze (`scale=1.0`) | `0.032` | `0.18` | `0.35` | `2` (`10.0`) | `8.0` | Verificare il recupero accurato di parametri e ritardo con eccitazione ricca senza saturazione |
| `delay_mismatch` | Multisinuso a 4 frequenze (`scale=1.0`) | `0.032` | `0.18` | `0.35` | `3` (`15.0`) | `8.0` | Confrontare il fit ingenuo a `d=0` fisso con la scansione del ritardo su finestra uniforme |
| `friction_saturation` | Multisinuso a 4 frequenze (`scale=1.35`) | `0.032` | `0.22` | `0.72` | `1` (`5.0`) | `2.2` | Confrontare la distorsione con campioni saturi inclusi rispetto al filtraggio con maschera di saturazione |
| `excitation_poor` | Rampa lenta a velocità quasi costante (`0.80 rad/s` + micro-oscillazione `0.002 rad`) | `0.032` | `0.18` | `0.35` | `1` (`5.0`) | `8.0` | Dimostrare collinearità ad alto condizionamento, residuo falsamente basso e blocco del flag `calibrated` |

### 4.2 Tabella riepilogativa delle misure sui quattro esperimenti {#experiment-summary}

Tutti i valori seguenti sono trascritti direttamente dall'output reale a terminale di `python3 run_sandbox.py --experiment all`:

| Esperimento | Stima `(J_hat, b_hat, tc_hat, d_hat)` | Errore relativo `(J / b / tau_c)` | `kappa` | `valid_raw` / `calibrated` | Energia residua hold-out (prima → dopo) | `q RMSE` anello chiuso hold-out (prima → dopo) | `dq RMSE` anello chiuso hold-out (prima → dopo) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`nominal_id`** | `(0.03203, 0.18210, 0.34521, 2)` | `0.08% / 1.17% / 1.37%` | `3.174` | `True / True` | `212.7033 → 0.3451` (`-99.84%`) | `0.04323 → 0.00255 rad` (`-94.11%`) | `0.49991 → 0.04361 rad/s` |
| **`delay_mismatch`** | `(0.03198, 0.18208, 0.34514, 3)` | `0.05% / 1.16% / 1.39%` | `3.140` | `True / True` | `229.0927 → 0.3674` (`-99.84%`) | `0.04395 → 0.00285 rad` (`-93.53%`) | `0.53281 → 0.04911 rad/s` |
| **`friction_saturation`** | `(0.03210, 0.22510, 0.70854, 1)` | `0.32% / 2.32% / 1.59%` | `3.389` | `True / True` | `461.7735 → 0.5007` (`-99.89%`) | `0.07036 → 0.00205 rad` (`-97.08%`) | `0.64577 → 0.03505 rad/s` |
| **`excitation_poor`** | `(0.01095, 0.00565, 0.49051, 0)` | `65.78% / 96.86% / 40.14%` | **`35.878`** | `True /` **`False`** | `203.5508 → 188.7735` (`-7.26%`) | `0.04297 → 0.03868 rad` (`-9.99%`) | `0.47977 →` **`0.54266 rad/s`** |

Nota: nel controllo PD con feedforward ad anello chiuso di `nominal_id` e `delay_mismatch`, l'anticipo in feedforward è applicato per un numero intero di passi `lead = d_hat`; lo sfasamento residuo di mezzo passo ZOH pari a `0.5 * dt = 2.5 ms` spiega il piccolo errore residuo in velocità dopo l'identificazione (`0.04361` / `0.04911 rad/s`).

### 4.3 Confronto diagnostico sulle tre modalità tipiche di fallimento {#failure-diagnosis}

1. **Diagnostica del disallineamento di ritardo** (`delay_mismatch`, valore reale `d = 3 / 15.0 ms`): sulla finestra allineata comune `[7, 998]` (`992` passi), l'ipotesi ingenua a ritardo fisso `d = 0` non produce parametri negativi (`valid_raw = True`), ma schiaccia gravemente lo smorzamento a `b_hat = 0.05477` (errore relativo `-69.6%`) e gonfia l'attrito coulombiano a `tau_c_hat = 0.45161` (`+29.0%`), con `RMSE = 0.14244`; selezionando `d_hat = 3` tramite scansione a griglia, l'`RMSE` crolla a **`0.02893`** (riduzione di circa **4.92 volte**):

| `d` candidato | Ritardo corrispondente (`ms`) | `J_hat` | `b_hat` | `tc_hat` | `RMSE` di fit | `kappa` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` (ipotesi ingenua) | `0.0` | `0.03507` | `0.05477` | `0.45161` | `0.14244` | `3.140` |
| `1` | `5.0` | `0.03430` | `0.09778` | `0.41661` | `0.09671` | `3.140` |
| `2` | `10.0` | `0.03327` | `0.14042` | `0.38082` | `0.05478` | `3.140` |
| **`3`** (ottimo alla scansione) | **`15.0`** | **`0.03198`** | **`0.18208`** | **`0.34514`** | **`0.02893`** | `3.140` |
| `4` | `20.0` | `0.03044` | `0.22245` | `0.30981` | `0.05012` | `3.140` |
| `5` | `25.0` | `0.02865` | `0.26123` | `0.27503` | `0.08578` | `3.140` |
| `6` | `30.0` | `0.02665` | `0.29813` | `0.24104` | `0.12088` | `3.140` |

2. **Confronto tra attrito e maschera di saturazione di coppia** (`friction_saturation`, limite reale `tau_max = 2.20 N·m`): nella traiettoria di identificazione **`211/1000` passi** (`21.1%`) toccano la saturazione, e la maschera accoppiata ZOH scarta `221/992` passi (lasciandone `771`). **Senza maschera di saturazione** (`unmasked_saturated`), il regressore tratta i picchi di comando non limitati come coppia reale sull'albero, producendo `J_hat = 0.04161` (**sovrastima del `+30.0%`**), `b_hat = 0.48996` (**sovrastima del `+122.7%`**), `tau_c_hat = 0.50894` (**sottostima del `-29.3%`**) e `RMSE = 0.64958`; attivando la maschera di non saturazione i parametri rientrano a `J_hat = 0.03210` (`0.32%`), `b_hat = 0.22510` (`2.32%`), `tau_c_hat = 0.70854` (`1.59%`), con `RMSE = 0.03947` (**riduzione di circa 16.46 volte**).
3. **Trappola della collinearità da scarsa eccitazione** (`excitation_poor`): sulla rampa lenta a velocità quasi costante, il candidato `d = 0` raggiunge sui dati di addestramento un `RMSE` di appena **`0.01913`** (addirittura **inferiore** allo `0.02671` dell'identificazione perfetta in `nominal_id`!), con tutti i parametri casualmente positivi (`valid_raw = True`). **Osservando soltanto l'errore di addestramento e i segni dei parametri ci si lascia ingannare facilmente.** Tuttavia, il numero di condizionamento della matrice regressore normalizzata per colonne calcolato via Jacobi sale a **`kappa = 35.878 > 30.0`**: la sandbox emette subito l'avviso `HIGH_CONDITION_NUMBER` e rifiuta di impostare `calibrated = True`. Passando al set hold-out indipendente, il problema emerge in pieno: gli errori sui parametri arrivano a `65.78% / 96.86% / 40.14%`, il ritardo è stimato erroneamente come `d_hat = 0`, e l'errore di inseguimento in velocità `dq RMSE` ad anello chiuso addirittura **peggiora** da `0.47977` a `0.54266 rad/s`!

## 5. Confini onesti: divario tra modello semplificato a singolo giunto e identificazione reale a corpo intero {#limitations}

Questa sandbox rimuove deliberatamente ogni complessità accessoria per mettere in luce la regressione e l'identificazione del ritardo; nel **trasferimento ingegneristico su robot reale occorre affrontare sei divari sostanziali**:

1. **Accoppiamento inerziale multi-corpo a corpo intero**: l'equazione reale dei giunti di un quadrupede o manipolatore è $M(q)\ddot{q} + C(q,\dot{q})\dot{q} + g(q) + \tau_{\mathrm{fric}}(\dot{q}) = \tau_{\mathrm{eff}}$; i termini fuori diagonale della matrice di inerzia, le forze di Coriolis/centrifughe e la gravità sono fortemente accoppiati con la configurazione dell'intero corpo, per cui l'identificazione indipendente su singolo giunto non può sostituire l'identificazione congiunta a base fissa / sospesa né la regressione sul set minimo di parametri inerziali da URDF.
2. **Base flottante e contatto con il suolo**: quando i piedi toccano terra entrano in gioco forze di reazione al suolo (GRF) incognite, rigidezza/smorzamento del contatto, transizioni con slittamento e impulsi d'impatto; per questo la SysID dell'attuatore si esegue normalmente su **banco sospeso senza carico al suolo** oppure su **banco dinamometrico isolato**, separandola dalla taratura dell'attrito di contatto.
3. **Elasticità della lamina flessibile nei riduttori armonici e gioco meccanico (backlash)**: i riduttori armonici ad alto rapporto presentano risonanza torsionale elastica, mentre ingranaggi cilindrici e servocomandi hanno zone morte di gioco meccanico (backlash) ed efficienza di ingranamento asimmetrica nei due sensi (vedi [Attuatori, teleoperazione e selezione dei bus §1.3](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#reflected-inertia-backdrivability)); un corpo rigido singolo con `tanh` regolare non cattura gli urti a vuoto nell'inversione di moto né i picchi di risonanza del secondo ordine.
4. **Forza controelettromotrice (back-EMF) e caduta di tensione sul bus**: nel quadrante motore ad alta velocità, la back-EMF $K_e N|\dot{q}|$ e la caduta sulla resistenza interna della batteria comprimono l'inviluppo di coppia disponibile (vedi [Ricerca di andature su CPU e stress test delle perturbazioni](/docs/practices/quadruped/servo-gait-cmaes/) (attualmente in cinese)); un limite statico costante `tau_max` sovrastima la capacità esplosiva ad alta velocità.
5. **Deriva termica e variazione della lubrificazione**: la resistenza del rame negli avvolgimenti cresce con la temperatura, i magneti permanenti si indeboliscono leggermente e la viscosità del grasso nel riduttore cala a caldo, facendo derivare $b$ e $\tau_c$ dopo alcuni minuti di funzionamento continuo; spesso servono calibrazioni distinte a freddo/caldo oppure adattamento online dei residui.
6. **Confine tra sandbox didattica e accettazione di sicurezza**: questa sandbox a zero dipendenze su sola CPU verifica la logica algoritmica, gli allarmi sul numero di condizionamento e i contratti software, ma **non può mai sostituire** l'identificazione al banco dinamometrico, la misura con oscilloscopio/timestamp sul bus, il monitoraggio termico sotto carico e l'accettazione hardware di E-stop / STO.

## 6. Collegamenti interni e letture di approfondimento {#related}

- **Deployment quadrupedi e validazione cross-motore**: [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder) (contromisure al gap, scomposizione della latenza, rampa PD e arresto graduato L0–L3) · [Guida pratica alla validazione Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder) (§2.5 percorso dell'attuatore e modello di ritardo FIFO discreto)
- **Fisica hardware e perturbazioni degli attuatori**: [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (inerzia riflessa $N^2 J_m$, efficienza inversa e inviluppo coppia-velocità) · [Ricerca di andature su CPU e stress test delle perturbazioni](/docs/practices/quadruped/servo-gait-cmaes/) (stress test in MuJoCo con ritardi `0/20/40 ms`, gioco meccanico e caduta di tensione) (attualmente in cinese)
- **Identificazione su piattaforma da tavolo e calibrazione sensori**: [Petoi Quaddle Capitolo 12: Identificazione di sistema e accettazione a quattro livelli](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance#system-id) (attualmente in cinese) · [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real)
