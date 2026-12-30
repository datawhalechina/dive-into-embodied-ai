---
title: "Sandbox di simulazione MPC / MPPI a orizzonte scorrevole su sola CPU per evitamento ostacoli e inseguimento di traiettoria"
sidebar_label: "Sandbox MPC / MPPI"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "Sandbox in sola libreria standard Python 3 per la pianificazione di traiettorie a orizzonte scorrevole e l'evitamento ostacoli su base 2D a guida differenziale / unicycle: integrazione discreta RK2, proiezione su vincoli hard di velocità e accelerazione, predizione di ostacoli circolari dinamici, controllori a campionamento MPPI soft-minimum e CEM con preservazione dell'élite, ripiegamento da media bimodale, arresto sicuro fail-closed in assenza di corridoio ammissibile e ablazioni su H / λ / velocità ostacolo."
---

# Sandbox di simulazione MPC / MPPI a orizzonte scorrevole su sola CPU per evitamento ostacoli e inseguimento di traiettoria

Nel capitolo precedente, [Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder), abbiamo scomposto l'aggiornamento [soft-minimum di Boltzmann](/docs/practices/mobile-manipulation/navigation-basics/placeholder#planner-controller-selection) di `nav2_mppi_controller::MPPIController`, insieme alla catena di smoothing delle velocità e al collision monitor. Tuttavia, senza eseguire in prima persona un'ottimizzazione a orizzonte scorrevole ad anello chiuso, è facile trascurare quattro dettagli di basso livello che determinano il successo o il fallimento dell'evitamento ostacoli:

1. **Perché non basta limitare le velocità di uscita soltanto al termine della pianificazione?** Se il rollout in avanti ignora le rampe di accelerazione, il campionatore sovrastima la capacità istantanea di sterzata e frenata, causando sovraelongazioni o strisciamenti in curva sul robot reale;
2. **Quale modalità di fallimento provoca esattamente un orizzonte di predizione $H$ troppo corto?** Di fronte a un ostacolo concavo, una strategia avida a orizzonte corto guarda soltanto nella direzione a distanza euclidea minima istantanea finendo nella sacca, incapace di vedere entro un'unica finestra di pianificazione il guadagno derivante dall'aggiramento dei bordi laterali;
3. **In che modo il parametro di temperatura $\lambda$ quantifica il compromesso tra «oscillazione aggressiva e risposta smussata ma lenta»?** Osservare le curve a occhio non basta: solo combinando l'Effective Sample Size (ESS) e la variazione totale della velocità angolare si individua la fascia operativa corretta;
4. **Che cosa deve emettere un controllore a campionamento quando gli ostacoli bloccano completamente ogni corridoio?** Se si continuano a mescolare traiettorie in collisione nella media pesata o a mantenere l'ultimo comando sporco, si verifica una collisione non protetta; occorre invece attivare un arresto sicuro frenato **`fail-closed`** e verificare se la media bimodale (aggiramento a sinistra + aggiramento a destra) tagli attraverso il centro dell'ostacolo.

Per questo motivo, il presente modulo pratico fornisce in [`codes/practices/mobile-manipulation/mpc-nav-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/mpc-nav-sandbox) una sandbox di pianificazione a orizzonte scorrevole ed evitamento ostacoli per base 2D unicycle / a guida differenziale scritta nella **sola libreria standard Python 3** (zero dipendenze di terze parti, senza GPU / ROS 2 / Nav2), corredata da 4 scenari deterministici, 3 controllori (MPPI / CEM / baseline avida a orizzonte corto), 3 ablazioni parametriche e 14 unit test `unittest` deterministici.

:::note[Dichiarazione di semplificazione didattica e limiti di verifica]
Questa sandbox è un **prototipo didattico e di verifica di regressione cinematica 2D su sola CPU**, che adotta un inviluppo rigido a disco, ostacoli circolari statici o in moto rettilineo uniforme e pesi di costo semplificati. **Non può sostituire** `nav2_mppi_controller::MPPIController`, i solutori di dinamica a corpo intero Pinocchio / Crocoddyl, la calibrazione del rumore e della latenza dei sensori reali, la simulazione completa di slittamento pneumatici / dinamica di contatto multicorpo, un PLC di sicurezza certificato né un circuito hardware indipendente di arresto d'emergenza / STO.

Tutti gli output dei test unitari, le metriche di scenario e i valori delle ablazioni riportati nel testo provengono da esecuzioni reali in questo repository su **Python 3.14.5** (sola CPU), senza alcun dato non riprodotto su tempi in millisecondi, esperimenti su hardware reale o benchmark pubblici esterni.
:::

---

## 1. Perimetro della sandbox, struttura dei moduli e flusso dati ad anello chiuso \{#architecture}

La sandbox riprende la convenzione piatta a zero dipendenze già adottata in `vln-topo-sandbox` nel repository (nessun `__init__.py` sotto `tests/`, con iniezione del percorso tramite `SANDBOX_DIR` per supportare direttamente `unittest discover -s tests -v` dalla directory della sandbox):

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>4 scenari × 3 controllori + ablazioni H/λ/velocità ostacolo<br/>CLI deterministica JSON / JSONL"]
    SC["scenarios.py<br/>Predizione ostacoli circolari statici/dinamici<br/>Proiezione d'arco ReferencePath + 4 scenari deterministici"]
    CTRL["controllers.py<br/>MPPI / CEM / Greedy<br/>Ripiegamento bimodale + arresto sicuro fail-closed + valutazione ad anello chiuso"]
    KIN["kinematics.py<br/>Integrazione unicycle 2D RK2 al punto medio<br/>Proiezione su vincoli hard velocità/accelerazione e frenata sicura"]
    TEST["tests/test_mpc_nav_sandbox.py<br/>14 unit test senza dipendenze + audit di sicurezza AST"]

    CLI --> SC
    CLI --> CTRL
    CTRL -->|"Traiettoria di riferimento in lookahead e predizione ostacoli dinamici"| SC
    CTRL -->|"Rollout discreto in avanti rigorosamente vincolato"| KIN
    TEST -.->|"Audit AST e regressione completa"| CLI
    TEST -.->|"Verifica degli invarianti"| KIN
    TEST -.->|"Asserzioni di comportamento e ablazione"| CTRL
```

| File | Responsabilità principali | Interfacce chiave esportate |
| :--- | :--- | :--- |
| `kinematics.py` | Integrazione discreta RK2 per modello unicycle / a guida differenziale 2D, normalizzazione dell'angolo di rotta, proiezione su vincoli hard a scatola di velocità e rampa di accelerazione, conversione alle velocità delle ruote differenziali e verifica degli invarianti di traiettoria | `State2D`, `Control2D`, `ChassisLimits`, `project_control`, `safe_decelerate_control`, `step_unicycle`, `check_limits_invariant` |
| `scenarios.py` | Predizione di ostacoli circolari in moto rettilineo uniforme, proiezione per lunghezza d'arco e campionamento in lookahead su percorso lineare a tratti, quattro scenari: `nominal_track` / `dynamic_obstacle` / `short_horizon_trap` / `dead_end_stop` | `Obstacle2D`, `Waypoint2D`, `ReferencePath`, `ScenarioSpec`, `get_scenario`, `EXPERIMENT_NAMES` |
| `controllers.py` | MPPI a seme fisso (rumore correlato AR(1) + semi proporzionali di aggiramento ad anello chiuso + softmax sull'insieme ammissibile), CEM con preservazione dell'élite, baseline avida a orizzonte corto e simulatore ad anello chiuso | `CostWeights`, `evaluate_rollout`, `MPPIController`, `CEMController`, `GreedyShortHorizonController`, `run_episode` |
| `run_sandbox.py` | CLI deterministica e riepilogo delle tre ablazioni parametriche (priva di timestamp wall-clock non deterministici, per garantire coerenza JSON / JSONL bit-a-bit tra esecuzioni) | `run_benchmark`, `main` |
| `tests/test_mpc_nav_sandbox.py` | Audit AST a zero dipendenze di terze parti e assenza di chiamate pericolose, equivalenza dei rollout, invariante dei vincoli hard sull'intero anello chiuso, verifica di aggiramento / arresto / ablazioni ed esportazione CLI | `TestPureStdlibAndSecurity`, `TestKinematicsAndLimits`, `TestScenariosAndControllers`, `TestDeterminismAndCLI` |

---

## 2. Modello matematico e meccanismo di aggiornamento del controllo \{#math-model}

### 2.1 Integrazione discreta al punto medio dell'unicycle 2D e proiezione sui vincoli hard \{#kinematics-constraints}

Sia lo stato di pianificazione $\mathbf{x}_k = [x_k, y_k, \theta_k, v_k, \omega_k]^\top$, dove $(x_k, y_k)$ è la posizione nel sistema del mondo, $\theta_k \in (-\pi, \pi]$ l'angolo di rotta normalizzato e $(v_k, \omega_k)$ le velocità lineare e angolare nel corpo eseguite al passo precedente. Dati il comando candidato grezzo $\tilde{\mathbf{u}}_k = [\tilde{v}_k, \tilde{\omega}_k]^\top$, il comando eseguito al passo precedente $\mathbf{u}_{k-1}$ e il periodo discreto $\Delta t > 0$, la **proiezione sui vincoli hard** applica simultaneamente i limiti a scatola di velocità e i limiti di rampa in accelerazione:

$$
\begin{equation}\label{eq:mpcsb-constraints}
\begin{aligned}
v_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{v}_k,\, v_{\min},\, v_{\max}),\; v_{k-1} - a_{\mathrm{lin},\max}\Delta t,\; v_{k-1} + a_{\mathrm{lin},\max}\Delta t\Bigr), \\
\omega_k &= \operatorname{clip}\!\Bigl(\operatorname{clip}(\tilde{\omega}_k,\, -\omega_{\max},\, \omega_{\max}),\; \omega_{k-1} - a_{\mathrm{ang},\max}\Delta t,\; \omega_{k-1} + a_{\mathrm{ang},\max}\Delta t\Bigr).
\end{aligned}
\end{equation}
$$

L'ingresso di controllo ammissibile $(v_k, \omega_k)$ ottenuto dall'equazione $\eqref{eq:mpcsb-constraints}$ viene poi inserito nell'**integrazione RK2 al punto medio** (più accurata di Eulero esplicito nel preservare gli archi di sterzata):

$$
\begin{equation}\label{eq:mpcsb-unicycle-rk2}
\begin{aligned}
\theta_{\mathrm{mid}} &= \theta_k + \frac{1}{2}\omega_k \Delta t, \\
x_{k+1} &= x_k + v_k \cos(\theta_{\mathrm{mid}})\,\Delta t, \\
y_{k+1} &= y_k + v_k \sin(\theta_{\mathrm{mid}})\,\Delta t, \\
\theta_{k+1} &= \operatorname{wrap}_{(-\pi,\pi]}\bigl(\theta_k + \omega_k \Delta t\bigr).
\end{aligned}
\end{equation}
$$

Poiché prima di essere integrata tramite l'equazione $\eqref{eq:mpcsb-unicycle-rk2}$ **ogni singola traiettoria di rollout campionata** viene proiettata con l'equazione $\eqref{eq:mpcsb-constraints}$, gli stati futuri visti all'interno del controllore coincidono rigorosamente con la risposta reale dell'attuatore ad anello chiuso, eliminando alla radice il problema dell'ottimizzatore che «immagina» sterzate oltre i limiti. Quando viene attivato un arresto sicuro, la funzione di frenata `safe_decelerate_control` invia semplicemente $\tilde{\mathbf{u}}_k = (0, 0)$ allo stesso proiettore, decelerando dolcemente fino a velocità nulla lungo la massima decelerazione consentita.

Per una base a guida differenziale con interasse $L$, le velocità lineari delle ruote sinistra e destra si convertono tramite `compute_wheel_speeds` in $v_{\mathrm{left}} = v - \tfrac{1}{2}\omega L$ e $v_{\mathrm{right}} = v + \tfrac{1}{2}\omega L$.

### 2.2 Predizione degli ostacoli dinamici e funzionale di costo del rollout \{#cost-function}

La posizione del centro dell'$i$-esimo ostacolo circolare all'istante futuro $t_k = t_0 + k\Delta t$ viene predetta con modello a velocità costante in linea retta come $(x_{o,i}(t_k), y_{o,i}(t_k)) = (x_{o,i,0} + v_{x,i} t_k,\, y_{o,i,0} + v_{y,i} t_k)$. Il **margine di sicurezza con segno** dal disco del robot (raggio $r_{\mathrm{robot}}$) agli ostacoli è definito da:

$$
\begin{equation}\label{eq:mpcsb-obs-clearance}
c_{k,i} = \sqrt{\bigl(x_k - x_{o,i}(t_k)\bigr)^2 + \bigl(y_k - y_{o,i}(t_k)\bigr)^2} - \bigl(r_{o,i} + r_{\mathrm{robot}}\bigr),
\qquad
c_k = \min_i c_{k,i}.
\end{equation}
$$

$c_k \le 0$ indica collisione (la traiettoria candidata viene marcata inammissibile); quando $0 < c_k < d_{\mathrm{safe}}$ si applica un termine di repulsione morbida esponenziale analogo al [costo di inflazione esponenziale di Nav2](/docs/practices/mobile-manipulation/navigation-basics/placeholder#inflation-math). Per una sequenza di controllo candidata di lunghezza $H$, il costo cumulativo è:

$$
\begin{equation}\label{eq:mpcsb-rollout-cost}
\begin{aligned}
S\!\left(\mathbf{u}_{0:H-1}\right) &= \sum_{k=1}^{H} \Bigl[
w_{\mathrm{pos}}\,\|\mathbf{p}_k - \mathbf{p}_k^*\|_2^2
+ w_{\theta}\,\Delta\theta_k^2
+ w_{\mathrm{goal}}\,\|\mathbf{p}_k - \mathbf{p}_g\|_2
+ \ell_{\mathrm{obs}}(c_k) \\
&\qquad + w_v(v_k - v_{\mathrm{ref}})^2
+ w_\omega\omega_k^2
+ w_{\Delta v}(v_k - v_{k-1})^2
+ w_{\Delta\omega}(\omega_k - \omega_{k-1})^2
+ w_{\mathrm{rev}}\,\min(v_k, 0)^2
\Bigr] \\
&\quad + w_{T,\mathrm{pos}}\,\|\mathbf{p}_H - \mathbf{p}_H^*\|_2^2
+ w_{T,\mathrm{goal}}\,\|\mathbf{p}_H - \mathbf{p}_g\|_2.
\end{aligned}
\end{equation}
$$

In cui il termine ostacolo $\ell_{\mathrm{obs}}(c_k)$ nell'equazione $\eqref{eq:mpcsb-rollout-cost}$ assume il valore $w_{\mathrm{coll}}(1 + |c_k|)$ ($w_{\mathrm{coll}} = 10^4$) quando l'equazione $\eqref{eq:mpcsb-obs-clearance}$ fornisce $c_k \le 0$, il valore $w_{\mathrm{obs}}\exp(-\alpha_{\mathrm{obs}} c_k)$ quando $0 < c_k < d_{\mathrm{safe}}$, e $0$ altrimenti.

| Simbolo | Significato | Valori di esempio predefiniti |
| :--- | :--- | :--- |
| $H$ | Passi dell'orizzonte di predizione scorrevole (durata totale $H\Delta t$) | Predefiniti di scenario `18` / `20` / `28` (limite hard per `greedy`: `4`) |
| $\Delta t$ | Periodo discreto di simulazione e controllo | `0.1 s` |
| $r_{\mathrm{robot}}$ | Raggio del disco equivalente del robot | `0.25 m` |
| $w_{\mathrm{pos}}, w_{T,\mathrm{pos}}$ | Pesi di inseguimento della posizione lungo il percorso di riferimento (di passo e terminale) | `0.22`, `0.8` |
| $w_{\mathrm{goal}}, w_{T,\mathrm{goal}}$ | Pesi di attrazione euclidea verso il goal (di passo e terminale) | `1.2`, `42.0` |
| $w_{\theta}$ | Peso dell'errore di rotta | `0.06` |
| $w_{\mathrm{obs}}, \alpha_{\mathrm{obs}}, w_{\mathrm{coll}}$ | Ampiezza della repulsione morbida di inflazione, coefficiente di decadimento e penalità hard di collisione | `12.0`, `6.0`, `1.0e4` |
| $w_v, w_\omega, w_{\Delta v}, w_{\Delta\omega}, w_{\mathrm{rev}}$ | Inseguimento velocità, energia angolare, regolarizzazione delle differenze di controllo e penalità di retromarcia | `0.85`, `0.10`, `1.1`, `0.50`, `1.8` |

### 2.3 Rumore correlato AR(1), soft-minimum sull'insieme ammissibile MPPI e CEM con preservazione dell'élite \{#sampling-controllers}

Sotto perturbazioni discrete a puro rumore bianco, le velocità angolari di passi temporali adiacenti tendono a cancellarsi fra loro, facendo sì che le traiettorie a lungo orizzonte vibrino appena attorno alla linea nominale senza riuscire a spazzare archi ampi per aggirare ostacoli larghi. Perciò sia MPPI sia CEM adottano **perturbazioni gaussiane temporalmente correlate AR(1)** (coefficiente di correlazione predefinito $\rho = 0.65$):

$$
\begin{equation}\label{eq:mpcsb-ar1-noise}
\boldsymbol{\epsilon}_k = \rho\,\boldsymbol{\epsilon}_{k-1} + \sqrt{1 - \rho^2}\,\operatorname{diag}(\sigma_v, \sigma_\omega)\,\mathbf{z}_k,
\qquad
\mathbf{z}_k \sim \mathcal{N}(\mathbf{0}, \mathbf{I}_2).
\end{equation}
$$

Inoltre (l'equazione $\eqref{eq:mpcsb-ar1-noise}$ genera soltanto perturbazioni locali continue), per garantire una valutazione equa delle modalità di aggiramento a sinistra e a destra dentro una sacca concava simmetrica senza dipendere dalla fortuna dell'orientamento istantaneo, nel pool iniziale dei candidati vengono iniettati anche alcuni **semi proporzionali di rotta ad anello chiuso** (deviazioni laterali di $\pm 90^\circ$ verso l'obiettivo, breve retromarcia seguita da aggiramento laterale, archi medi di evasione e sequenza di frenata sul posto).

In **MPPI**, vengono prima scartate tutte le traiettorie in collisione (indicando con $\mathcal{F}$ l'insieme dei candidati ammissibili), calcolando soltanto su $\mathcal{F}$ i pesi Boltzmann / softmax e l'**Effective Sample Size (ESS)**:

$$
\begin{equation}\label{eq:mpcsb-mppi-weights}
w_j = \frac{\exp\!\left(-\frac{S_j - S_{\min}}{\lambda}\right)}{\sum_{m \in \mathcal{F}} \exp\!\left(-\frac{S_m - S_{\min}}{\lambda}\right)},
\qquad
\mathbf{u}_k^{\mathrm{blend}} = \sum_{j \in \mathcal{F}} w_j\,\mathbf{u}_k^{(j)},
\qquad
\mathrm{ESS} = \frac{1}{\sum_{j \in \mathcal{F}} w_j^2}.
\end{equation}
$$

Nell'equazione $\eqref{eq:mpcsb-mppi-weights}$, $\mathrm{ESS} \in [1, |\mathcal{F}|]$ misura direttamente la concentrazione della media pesata: più $\lambda$ è basso, più $\mathrm{ESS} \to 1$ (quasi «vince il migliore»); più $\lambda$ è alto, più $\mathrm{ESS} \to |\mathcal{F}|$ (media uniforme).

:::warning[Trappola classica della media bimodale in MPPI e ripiegamento]
Anche quando ogni singolo campione ammissibile evita in sicurezza l'ostacolo, se l'aggiramento a sinistra e quello a destra hanno costi simili, la combinazione convessa $\mathbf{u}^{\mathrm{blend}}$ può comunque **attraversare diritto il centro dell'ostacolo**. Per questo motivo, prima di emettere il comando, `MPPIController` esegue un nuovo rollout di verifica su $\mathbf{u}^{\mathrm{blend}}$: non appena la media miscelata entra in collisione (o risulta nettamente peggiore del miglior campione ammissibile), ripiega immediatamente sul campione ammissibile a costo minimo registrando `bimodal_fallback = True` (nei test su `short_horizon_trap` riportati più avanti questa protezione è effettivamente intervenuta `1` volta).
:::

In **CEM**, l'algoritmo parte da una sequenza media di warm-start ed esegue $I = 3$ iterazioni di campionamento; a ciascuna iterazione seleziona l'insieme élite $\mathcal{E}$ delle prime $M$ sequenze a costo minimo (circa il 20% predefinito) e aggiorna la distribuzione gaussiana con coefficiente di momento $\alpha_{\mathrm{cem}} = 0.7$:

$$
\begin{equation}\label{eq:mpcsb-cem-update}
\boldsymbol{\mu}_k \leftarrow \alpha_{\mathrm{cem}}\,\frac{1}{|\mathcal{E}|}\sum_{e \in \mathcal{E}} \mathbf{u}_k^{(e)} + (1 - \alpha_{\mathrm{cem}})\,\boldsymbol{\mu}_k,
\qquad
\boldsymbol{\sigma}_k \leftarrow \operatorname{clip}\!\left(\operatorname{std}_{e \in \mathcal{E}}\bigl(\mathbf{u}_k^{(e)}\bigr),\; \boldsymbol{\sigma}_{\min},\; \boldsymbol{\sigma}_{\max}\right).
\end{equation}
$$

Poiché anche la media gaussiana unimodale dell'élite può mediare due rami simmetrici dentro una sacca a U, dopo l'aggiornamento dell'equazione $\eqref{eq:mpcsb-cem-update}$ questa implementazione adotta una strategia di **preservazione dell'élite**: se la media aggiornata $\boldsymbol{\mu}$ collide o ha costo superiore alla migliore élite ammissibile globale, il controllore ripiega direttamente su quest'ultima.

### 2.4 Macchina a stati per arresto sicuro `fail-closed` \{#fail-closed}

```mermaid
flowchart TD
    OBS["Lettura dello stato x_t e predizione degli ostacoli"] --> VAL{"Stato e tempo sono finiti<br/>(niente NaN / Inf)?"}
    VAL -->|"No"| FC_IN["FAIL_CLOSED_INVALID_INPUT<br/>Emissione immediata di (0, 0)"]
    VAL -->|"Sì"| ROLL["Rollout campionato vincolato + valutazione costo e collisioni"]
    ROLL --> FEAS{"Traiettorie ammissibili |F| > 0?"}
    FEAS -->|"No (corridoio bloccato istantaneamente)"| FC_STOP["SAFE_STOP_NO_CORRIDOR<br/>Frenata fluida lungo l'inviluppo di accelerazione"]
    FEAS -->|"Sì"| BLEND["Fusione MPPI/CEM e ri-rollout di verifica<br/>(in caso di collisione attiva bimodal_fallback)"]
    BLEND --> PROG{"Assenza prolungata di avanzamento a bassa velocità?"}
    PROG -->|"Sì (scenario non raggiungibile)"| FC_STOP2["SAFE_STOP_NO_CORRIDOR<br/>Arresto fluido fino a (0.0, 0.0)"]
    PROG -->|"Sì (scenario raggiungibile bloccato in minimo locale)"| STALL["STALLED_LOCAL_MIN<br/>Arresto fluido e marcatura di fallimento"]
    PROG -->|"No"| EXEC["Esecuzione di u_0 e avanzamento stato RK2"]
```

---

## 3. Quattro scenari deterministici e controllori a confronto \{#scenarios}

| Nome scenario | Raggiungibilità | Ostacoli e geometria | Capacità verificata |
| :--- | :---: | :--- | :--- |
| `nominal_track` | Raggiungibile | Cambio di corsia fluido su spezzata (`(0,0) → (2.5,0) → (5.0,1.0) → (7.8,1.0)`) + 2 piloni statici sfalsati | Precisione di inseguimento di baseline (`mean_cte`), regolarità e invarianti dei vincoli hard su velocità/accelerazione |
| `dynamic_obstacle` | Raggiungibile | Corridoio rettilineo + 1 ostacolo dinamico in attraversamento a velocità costante (`x0=4.0, y0=-1.92, vy=0.32 m/s, r=0.42 m`) + guard-rail superiore/inferiore | Evitamento predittivo allineato nel tempo e confronto del margine di sicurezza rispetto alla baseline a orizzonte corto |
| `short_horizon_trap` | Raggiungibile | Barriera concava a U frontalmente a `x=3.15` (`y ∈ [-0.66, +0.66]`), con ali leggermente ripiegate verso il robot in arrivo | Riproduzione della trappola di minimo locale per baseline avida / `H` corto rispetto all'evasione di MPPI / CEM a orizzonte lungo |
| `dead_end_stop` | Non raggiungibile | Vicolo cieco chiuso con ostacoli circolari sovrapposti attorno alla posizione iniziale (nessun varco più largo di $2r_{\mathrm{robot}}$) | Arresto sicuro **`fail-closed`** in assenza di corridoio ammissibile, zero collisioni e fermo completo finale (`0.0, 0.0`) |

I tre controllori confrontati sono: **`mppi`** (`batch_size = 84`, `λ = 1.2` predefinito), **`cem`** (`batch_size = 64`, `iterations = 3`, `elite_frac = 0.2`, `alpha = 0.7`) e **`greedy`** (orizzonte corto fisso con limite `H <= 4`, griglia discreta a ventaglio a velocità costante 4×7).

---

## 4. Risultati verificati sperimentalmente: sola CPU · Python 3.14.5 \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente nella directory `codes/practices/mobile-manipulation/mpc-nav-sandbox/`, senza dipendenze esterne.

### 4.1 Unit test deterministici \{#unit-tests}

Output reale di `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_json_jsonl_export (test_mpc_nav_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_json_jsonl_export) ... ok
test_angle_wrap_and_input_validation (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_angle_wrap_and_input_validation) ... ok
test_closed_loop_limits_invariant_across_all_scenarios (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_closed_loop_limits_invariant_across_all_scenarios) ... ok
test_fast_rollout_matches_reference_unicycle_rollout (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_fast_rollout_matches_reference_unicycle_rollout) ... ok
test_velocity_and_acceleration_projection_and_wheel_speeds (test_mpc_nav_sandbox.TestKinematicsAndLimits.test_velocity_and_acceleration_projection_and_wheel_speeds) ... ok
test_zero_third_party_dependencies_and_no_dangerous_calls (test_mpc_nav_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dangerous_calls) ... ok
test_dead_end_stop_fail_closed_zero_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dead_end_stop_fail_closed_zero_collision) ... ok
test_dynamic_obstacle_avoidance_clearance (test_mpc_nav_sandbox.TestScenariosAndControllers.test_dynamic_obstacle_avoidance_clearance) ... ok
test_horizon_ablation_phase_transition (test_mpc_nav_sandbox.TestScenariosAndControllers.test_horizon_ablation_phase_transition) ... ok
test_instant_fail_closed_on_zero_corridor_and_nan_state (test_mpc_nav_sandbox.TestScenariosAndControllers.test_instant_fail_closed_on_zero_corridor_and_nan_state) ... ok
test_nominal_track_reaches_goal_without_collision (test_mpc_nav_sandbox.TestScenariosAndControllers.test_nominal_track_reaches_goal_without_collision) ... ok
test_obstacle_speed_ablation_effect (test_mpc_nav_sandbox.TestScenariosAndControllers.test_obstacle_speed_ablation_effect) ... ok
test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes (test_mpc_nav_sandbox.TestScenariosAndControllers.test_short_horizon_trap_greedy_stalls_rolling_horizon_escapes) ... ok
test_temperature_ablation_ess_monotonicity (test_mpc_nav_sandbox.TestScenariosAndControllers.test_temperature_ablation_ess_monotonicity) ... ok

----------------------------------------------------------------------
Ran 14 tests in 23.206s

OK
```

### 4.2 Matrice completa degli esperimenti e tre ablazioni parametriche \{#ablation-results}

Estratto diretto dell'output misurato di `python3 run_sandbox.py --experiment all`:

```text
=== Episode Matrix ===
scenario           | ctrl   | H  | goal  | coll  | safe_stop | stop_reason           | steps | path_m | min_clr_m | mean_cte | lim_ok | bimod
-------------------+--------+----+-------+-------+-----------+-----------------------+-------+--------+-----------+----------+--------+------
nominal_track      | mppi   | 18 | True  | False | False     | GOAL_REACHED          | 101   | 7.5844 | 0.5002    | 0.1038   | True   | 0    
nominal_track      | cem    | 18 | True  | False | False     | GOAL_REACHED          | 99    | 7.5608 | 0.4369    | 0.1392   | True   | 0    
nominal_track      | greedy | 4  | True  | False | False     | GOAL_REACHED          | 119   | 7.59   | 0.5138    | 0.1541   | True   | 0    
dynamic_obstacle   | mppi   | 20 | True  | False | False     | GOAL_REACHED          | 110   | 8.2008 | 0.4264    | 0.4414   | True   | 0    
dynamic_obstacle   | cem    | 20 | True  | False | False     | GOAL_REACHED          | 109   | 8.2164 | 0.436     | 0.4112   | True   | 0    
dynamic_obstacle   | greedy | 4  | True  | False | False     | GOAL_REACHED          | 145   | 7.8523 | 0.2111    | 0.1614   | True   | 0    
short_horizon_trap | mppi   | 28 | True  | False | False     | GOAL_REACHED          | 97    | 7.6473 | 0.3246    | 0.6303   | True   | 1    
short_horizon_trap | cem    | 28 | True  | False | False     | GOAL_REACHED          | 99    | 7.8058 | 0.3109    | 0.6027   | True   | 0    
short_horizon_trap | greedy | 4  | False | False | False     | STALLED_LOCAL_MIN     | 75    | 2.2086 | 0.3514    | 0.0      | True   | 0    
dead_end_stop      | mppi   | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 52    | 0.9554 | 0.3907    | 0.0619   | True   | 0    
dead_end_stop      | cem    | 18 | False | False | True      | SAFE_STOP_NO_CORRIDOR | 49    | 0.973  | 0.3793    | 0.0548   | True   | 0    
dead_end_stop      | greedy | 4  | False | False | True      | SAFE_STOP_NO_CORRIDOR | 38    | 0.897  | 0.403     | 0.0      | True   | 0    

=== Ablation: horizon_sweep_short_horizon_trap ===
H  | goal  | coll  | stop_reason       | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
---+-------+-------+-------------------+-------+--------+-----------+----------+----------+---------
4  | False | False | STALLED_LOCAL_MIN | 72    | 2.4274 | 0.188     | 0.0144   | 52.062   | 0.0396  
8  | False | False | STALLED_LOCAL_MIN | 71    | 2.3686 | 0.324     | 0.0154   | 21.559   | 0.0592  
14 | False | False | STALLED_LOCAL_MIN | 77    | 2.3592 | 0.3285    | 0.0694   | 9.567    | 0.0831  
22 | False | False | STALLED_LOCAL_MIN | 73    | 2.306  | 0.3273    | 0.0264   | 2.92     | 0.1048  
28 | True  | False | GOAL_REACHED      | 97    | 7.6473 | 0.3246    | 0.6303   | 1.673    | 0.1759  

=== Ablation: temperature_sweep_nominal_track ===
lambda | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
-------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.15   | True | False | GOAL_REACHED | 100   | 7.5704 | 0.5795    | 0.1337   | 1.086    | 0.1385  
0.6    | True | False | GOAL_REACHED | 100   | 7.5757 | 0.5124    | 0.125    | 1.531    | 0.1075  
1.5    | True | False | GOAL_REACHED | 102   | 7.596  | 0.5124    | 0.1024   | 4.897    | 0.0963  
5.0    | True | False | GOAL_REACHED | 106   | 7.547  | 0.5414    | 0.1041   | 24.31    | 0.0449  
20.0   | True | False | GOAL_REACHED | 104   | 7.683  | 0.5338    | 0.0832   | 66.599   | 0.1976  

=== Ablation: obstacle_speed_sweep_dynamic_obstacle ===
obs_v | goal | coll  | stop_reason  | steps | path_m | min_clr_m | mean_cte | mean_ess | tv_omega
------+------+-------+--------------+-------+--------+-----------+----------+----------+---------
0.0   | True | False | GOAL_REACHED | 103   | 7.7109 | 1.2142    | 0.0572   | 2.759    | 0.102   
0.25  | True | False | GOAL_REACHED | 106   | 7.9053 | 0.4367    | 0.2367   | 2.389    | 0.1146  
0.32  | True | False | GOAL_REACHED | 110   | 8.2008 | 0.4264    | 0.4414   | 2.405    | 0.1099  
0.45  | True | False | GOAL_REACHED | 107   | 7.8922 | 0.437     | 0.287    | 2.61     | 0.1111  
```

Conclusioni quantitative chiave:

- **Invariante completo dei vincoli hard**: in tutti i 12 episodi della matrice principale `lim_ok` è sempre `True` con `0` collisioni; in `dead_end_stop` tutti e tre i controllori si arrestano in sicurezza con `SAFE_STOP_NO_CORRIDOR` (margine minimo di sicurezza `>= 0.3793 m`, velocità finali misurate per MPPI pari a `final_speed_v = 0.0` e `final_speed_omega = 0.0`).
- **Beneficio del lookahead sull'ostacolo dinamico**: in `dynamic_obstacle`, MPPI e CEM raggiungono il goal rispettivamente in `110` e `109` passi mantenendo `0.4264 m` e `0.4360 m` di margine di sicurezza; `greedy`, privo di predizione estesa nel tempo, si avvicina fino a `0.2111 m` (margine dimezzato) e impiega `35–36` passi in più.
- **Transizione di fase rispetto alla lunghezza d'orizzonte $H$**: in `short_horizon_trap`, `greedy` (`H = 4`) e MPPI con `H ∈ {4, 8, 14, 22}` restano bloccati davanti alla barriera concava attivando `STALLED_LOCAL_MIN`; solo a **`H = 28`** (`2.8 s` di predizione, sufficienti a superare il bordo laterale e vedere decrescere la distanza euclidea dal goal) avviene la transizione di fase con evasione (`GOAL_REACHED`, `97` passi), intercettando e risolvendo in sicurezza lungo il percorso `1` ripiegamento da collisione sulla media bimodale (`bimod = 1`; da `run_sandbox.py --experiment short_horizon_trap --controller mppi --no-ablations --json` risultano `final_goal_dist_m = 0.3978`, `max_lin_accel = 1.5`, `max_ang_accel = 3.6`).
- **Compromesso a U tra ESS e regolarità rispetto a $\lambda$**: su `nominal_track`, al crescere di $\lambda$ da `0.15` a `20.0`, `mean_ess` cresce in modo strettamente monotono (`1.086 → 1.531 → 4.897 → 24.31 → 66.599`); la variazione totale della velocità angolare `tv_omega` scende dapprima dal valore aggressivo `0.1385` al punto ottimale `0.0449` (`λ = 5.0`), per poi risalire a `0.1976` al valore eccessivamente smussato `λ = 20.0` a causa di correzioni tardive indotte dal ritardo di risposta.
- **Ablazione sulla velocità di attraversamento dell'ostacolo dinamico**: con `obs_v = 0.0` (ostacolo fermo fuori corsia) si ottiene `min_clr_m = 1.2142 m` e `mean_cte = 0.0572 m`; quando `obs_v = 0.32 m/s` fa incontrare esattamente l'ostacolo con il robot a `x = 4.0`, l'ampiezza della deviazione raggiunge il picco (`path_m = 8.2008 m`, `mean_cte = 0.4414 m`, `min_clr_m = 0.4264 m`); aumentando ancora la velocità a `0.45 m/s`, l'ostacolo attraversa in anticipo il punto d'incrocio e sia la deviazione sia la lunghezza del percorso diminuiscono.

---

## 5. Riproduzione rapida ed esportazione della traiettoria in JSONL \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/mpc-nav-sandbox

# 1. Eseguire tutti i 14 unit test deterministici (inclusi audit AST di sicurezza e zero dipendenze esterne)
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti i 4 scenari × 3 controllori e le tre ablazioni su H / λ / velocità ostacolo
python3 run_sandbox.py --experiment all

# 3. Esportare il JSON deterministico e la traiettoria passo-passo in JSONL per un singolo scenario
python3 run_sandbox.py --experiment short_horizon_trap --controller mppi \
  --seed 42 --horizon 28 --temperature 1.2 --no-ablations --json \
  --trace-out outputs/trap_mppi.jsonl

# 4. Sovrascrivere la velocità di attraversamento dell'ostacolo dinamico e osservare il margine di sicurezza
python3 run_sandbox.py --experiment dynamic_obstacle --controller mppi \
  --obstacle-speed 0.32
```

---

## 6. Collegamenti bidirezionali e letture di approfondimento \{#references}

- **Capitolo principale sul deployment con Nav2**: [Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) (confronto con la matematica dell'inflazione esponenziale di `Costmap 2D` e lo scheletro di taratura YAML di `nav2_mppi_controller::MPPIController`)
- **Percorso principale di teoria del controllo**: [5. MPC](/docs/foundations/controllers/mpc) (ottimizzazione a orizzonte scorrevole e penalità di regolarizzazione) · [9. Stack di controllo ottimo e pianificazione](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (confronto con Pinocchio / Crocoddyl FDDP multi-contatto e generazione parallela di moti liberi da collisione su GPU con NVIDIA cuRobo)
- **Sandbox su sola CPU nella stessa area**: [Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) (pianificazione topologica discreta ad alto livello + guardia anti-ciclo, in raccordo diretto con l'inseguimento continuo di traiettoria a basso livello di questa sandbox)
