---
title: "Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D in stile ReKep"
sidebar_label: "Sandbox vincoli ReKep 2D"
sidebar_position: 2
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D SE(2) nella sola libreria standard di Python 3: propagazione con attacco rigido, residui a cerniera, risoluzione di sotto-obiettivi e percorsi con Levenberg-Marquardt smorzato, rifiuto di conflitti irrealizzabili, monitoraggio con backtracking limitato e 11 unit test deterministici."
---

# Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D in stile ReKep

In [6. Pianificazione embodied basata su vincoli e codice: Code as Policies, MOKA e ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies), abbiamo analizzato come ReKep colleghi la semantica ad alto livello e l'ottimizzazione continua di traiettorie tramite vincoli relazionali scalari $c(\mathbf{K}) \le 0$, insieme al blueprint di backtracking di fase della [Sezione 5.3](/docs/foundations/agentic-robotics/constraint-and-code-as-policies#rekep-hierarchy-backtrack). Tuttavia, leggendo solo le equazioni e lo pseudocodice è difficile osservare direttamente quattro dettagli che determinano il successo o il fallimento ingegneristico:

1. **Perché penalizzare soltanto i nodi discreti del percorso provoca il tunneling attraverso la corda** (chord tunneling) negli ostacoli circolari, mentre l'aggiunta di vincoli sul punto medio di segmento abbatte la violazione massima?
2. **Quando il bersaglio ricade dentro la zona vietata di un ostacolo, oppure due vincoli rigidi si contraddicono a vicenda**, in che modo l'ottimizzatore numerico distingue `INFEASIBLE_CONFLICT` da `MAX_ITER_EXCEEDED` e vieta rigorosamente l'emissione di pseudo-soluzioni in caso di irrealizzabilità?
3. **Perché il monitoraggio con backtracking deve separare gli invarianti persistenti dai sotto-obiettivi istantanei**, imponendo la banda di isteresi `bt_tol > sat_tol` e il tetto di interruzione `max_backtracks`?
4. **Quando negli ingressi percettivi o nelle funzioni di costo personalizzate compaiono valori `NaN`/`Inf`**, in che modo il sistema esegue un blocco d'arresto rigoroso `fail-closed`?

Per rispondere concretamente, questo laboratorio mette a disposizione in [`codes/practices/robot-arm/rekep-constraint-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/rekep-constraint-sandbox) una sandbox didattica di ottimizzazione a vincoli relazionali sui punti chiave 2D $\mathrm{SE}(2)$ scritta nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, senza GPU, NumPy, SciPy, OmniGibson o API VLM), completa di 5 scenari riproducibili con un clic e 11 test unitari deterministici in `unittest` (incluso l'audit AST per la sola libreria standard e il divieto di esecuzione dinamica).

:::note[Dichiarazione su perimetro delle evidenze, natura dei parametri e confini di verifica]
- **Parametri esemplificativi idealizzati**: tutti i limiti dello spazio di lavoro, gli scostamenti dei punti chiave della teiera, il raggio dell'ostacolo vaso, il margine di sicurezza, la soglia del coseno verticale, le tolleranze di risoluzione e i budget di backtracking nella sandbox sono dichiarati esplicitamente come **parametri esemplificativi idealizzati per uso didattico** (non valori calibrati su hardware reale).
- **Non è una riproduzione completa di ReKep 3D**: questa sandbox è una versione didattica planare semplificata su sola CPU in 2D $\mathrm{SE}(2)$; non include proposta di feature DINOv2, generazione di codice di vincoli tramite VLM, Dual Annealing / SLSQP in 3D $\mathrm{SE}(3)$ né deployment in OmniGibson o su robot reale, e **non riporta alcun tasso di successo di benchmark dell'articolo, fattore di accelerazione o dato su hardware reale**.
- **Confine ingegneristico**: serve esclusivamente a verificare la propagazione con attacco rigido, l'ottimizzazione con residui a cerniera, il campionamento anti-tunneling, il rifiuto dei conflitti e la logica di backtracking limitato; non può sostituire la cinematica inversa 3D, il controllo di collisione su mesh dell'intero corpo, il tracking multi-vista dei punti chiave o il collaudo fisico dell'arresto di emergenza / STO su robot reale.
:::

## 1. Posizionamento della sandbox e architettura dei moduli \{#architecture}

Seguendo il paradigma piatto nella sola libreria standard già adottato nel repository per [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) e [`bimanual-impedance-sandbox`](/docs/practices/robot-arm/bimanual-impedance-sandbox), la sandbox è composta da 5 moduli Python principali e da 1 suite di test unitari deterministici:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>CLI nominal / detour / conflict-* / backtrack"]
    OPT["optimizer.py<br/>Sotto-obiettivo multi-start LM smorzato + percorso a nodi accoppiati + diagnosi conflitti"]
    MON["monitor.py<br/>BoundedBacktrackMonitor (isteresi / interruttore / blocco UNKNOWN_STATE)"]
    CON["constraints.py<br/>ConstraintSpec / StageSpec / 4 classi di vincoli + fail-closed"]
    GEO["geometry.py<br/>SE(2) Pose2D / propagazione attacco rigido / Gauss con pivoting per colonne"]
    TEST["tests/test_rekep_sandbox.py<br/>11 unittest deterministici senza dipendenze (incluso audit AST)"]

    CLI --> OPT
    CLI --> MON
    OPT --> CON
    OPT --> GEO
    MON --> CON
    CON --> GEO
    TEST -.->|"Regressione e audit AST"| CLI
    TEST -.->|"Asserzioni di regressione"| OPT
    TEST -.->|"Asserzioni di regressione"| MON
```

| File | Responsabilità principale | Interfacce chiave |
| :--- | :--- | :--- |
| `geometry.py` | Pose 2D $\mathrm{SE}(2)$ e clipping sui limiti rettangolari, trasformazioni omogenee e inversa analitica, propagazione in avanti dei punti chiave con attacco rigido, normalizzazione angolare ed eliminazione gaussiana densa con pivoting per colonne (con protezione da singolarità e valori non finiti) | `Pose2D`, `WorkspaceBounds2D`, `propagate_attached_keypoints`, `solve_linear_system`, `wrap_angle` |
| `constraints.py` | Vincoli scalari nominali (`c(K) <= 0` significa soddisfatto), `StageSpec` che separa vincoli istantanei di sotto-obiettivo/percorso dagli invarianti persistenti, quattro costruttori di vincoli comuni e valutazione `fail-closed` su `NaN`/`Inf` o assi degeneri | `ConstraintSpec`, `StageSpec`, `make_align_to_target_constraint`, `make_obstacle_clearance_constraint`, `make_keep_level_upright_constraint`, `make_keypoint_distance_constraint` |
| `optimizer.py` | Jacobiana alle differenze finite centrali sull'insieme attivo dei vincoli, smorzamento diagonale di Marquardt, ricerca lineare Armijo proiettata, `solve_subgoal()` multi-start, `solve_path()` con vincoli sul punto medio di segmento e inizializzazioni sinusoidali di aggiramento destra/sinistra, e diagnostica a quattro stati | `SolverConfig`, `active_subgoal_jacobian`, `solve_subgoal`, `solve_path`, `STATUS_*` |
| `monitor.py` | Monitoraggio con backtracking di fase limitato: controllo prioritario degli invarianti persistenti, banda di isteresi forzata `bt_tol > sat_tol`, interruzione a `max_backtracks`, blocco di guasto `UNKNOWN_STATE` e passaggio a verifica indipendente | `MonitorStepResult`, `BoundedBacktrackMonitor` |
| `run_sandbox.py` | CLI di riproduzione rapida per 5 scenari di versamento / evitamento ostacoli / conflitto / backtracking, con supporto a `--experiment`, `--json` e `--trace-out` | `run_nominal`, `run_detour`, `run_conflict_obstacle`, `run_conflict_contradiction`, `run_backtrack` |
| `tests/test_rekep_sandbox.py` | 11 test unitari deterministici: audit AST per sola libreria standard e divieto di esecuzione dinamica, round-trip $\mathrm{SE}(2)$, verifica rispetto alla jacobiana analitica, anti-tunneling, fuga da punti di sella, distinzione tra conflitto e timeout, `fail-closed` su `NaN` ed esportazione CLI | `TestPureStdlibAndSecurity`, `TestGeometry`, `TestConstraintsAndFailClosed`, `TestOptimizer`, `TestBacktrackMonitor`, `TestDeterminismAndCLI` |

### 1.1 Punti chiave degli scenari e convenzioni dei parametri idealizzati \{#params-and-keypoints}

La sandbox adotta un piano laterale da tavolo $x\text{–}y$ ($+y$ verticale verso l'alto, unità di lunghezza `m`, unità angolare `rad`). Tutti gli scenari condividono 5 indici di punti chiave bidimensionali e i seguenti **parametri esemplificativi idealizzati per uso didattico**:

| Punto chiave / Parametro | Definizione o valore predefinito | Proprietà di attacco / Descrizione |
| :--- | :---: | :--- |
| `KP_BODY` (indice `0`) | Baricentro della teiera (locale `(0.00, 0.00)`) | Attacco rigido alla posa terminale $q$ |
| `KP_SPOUT` (indice `1`) | Punta del beccuccio della teiera (locale `(0.12, 0.02)`) | Attacco rigido alla posa terminale $q$ |
| `KP_TOP` (indice `2`) | Punto di riferimento asse superiore teiera (locale `(0.00, 0.10)`) | Attacco rigido alla posa terminale $q$, usato per calcolare l'orientazione dell'asse verticale |
| `KP_CUP` (indice `3`) | Punto bersaglio bordo tazza | Punto chiave ambientale statico |
| `KP_GRIP` (indice `4`) | Punta delle dita della pinza (o seconda tazza bersaglio) | Nello scenario di backtracking illustra lo slittamento della presa; nello scenario mutuamente esclusivo rappresenta la tazza destra |
| Limiti dello spazio di lavoro `DEFAULT_BOUNDS` | $x \in [-0.10, 0.90]\text{ m}$, $y \in [0.00, 0.65]\text{ m}$, $\theta \in [-0.80, 0.80]\text{ rad}$ | Parametro esemplificativo idealizzato |
| Vincolo verticale `min_cos_upright` | `0.94` (corrisponde a inclinazione massima $\arccos(0.94) \approx 19.95^\circ$) | Parametro esemplificativo idealizzato |
| Tolleranza di ammissibilità vincoli rigidi `eps_feas` | `1e-3` (`1 mm` in posizione / `0.001` in coseno direzionale) | Parametro esemplificativo idealizzato |
| Pesi di regolarizzazione e smoothing | `reg_weight=1e-4`, `smooth_vel_weight=1e-3`, `smooth_acc_weight=3e-3`, `path_constraint_scale=50.0` | Parametro esemplificativo idealizzato |
| Isteresi e interruttore di backtracking | `sat_tol=0.0`, `bt_tol=0.03`, `max_backtracks=3` (`2` nell'esercizio di interruzione) | Parametro esemplificativo idealizzato |

## 2. Modello matematico fondamentale e meccanismo di risoluzione \{#math-model}

### 2.1 Propagazione in avanti $\mathrm{SE}(2)$ con attacco rigido \{#se2-attachment}

Sia la posa terminale $q = (p_x, p_y, \theta) \in \mathrm{SE}(2)$, sia $q_0 = (p_{0,x}, p_{0,y}, \theta_0)$ la posa di riferimento all'inizio della fase e si indichi con $\mathbf{R}(\theta) \in \mathrm{SO}(2)$ la matrice di rotazione 2D. Per tutti i punti chiave appartenenti all'insieme di attacco rigido $j \in \mathcal{G}$, la posizione predetta è data dalla versione bidimensionale della legge di attacco rigido (specializzazione planare dell'equazione $\mathbf{T}_{ee}\mathbf{T}_{ee,0}^{-1}\tilde{\mathbf{k}}_{j,0}$ del Capitolo 6 teorico):

$$
\begin{equation}\label{eq:rekep2d-attach}
\mathbf{k}_j(q) = \mathbf{R}(\theta)\,\mathbf{R}(\theta_0)^\top \bigl(\mathbf{k}_{j,0} - \mathbf{p}_0\bigr) + \mathbf{p}, \qquad j \in \mathcal{G}
\end{equation}
$$

I punti chiave ambientali non attaccati (come il bordo della tazza) mantengono invariate le coordinate osservate correnti. Il test `test_se2_round_trip_and_rigid_attachment` verifica direttamente l'equivalenza alla precisione in virgola mobile tra l'eq. $\eqref{eq:rekep2d-attach}$ e il prodotto di matrici omogenee $3 \times 3$ $\mathbf{T}(q)\mathbf{T}(q_0)^{-1}$, nonché l'invarianza della distanza tra due punti sullo stesso corpo rigido.

### 2.2 Tre classi di vincoli relazionali scalari e protezione `fail-closed` \{#scalar-constraints}

Si adotta uniformemente la convenzione $c(\mathbf{K}) \le 0$ per indicare il soddisfacimento del vincolo. Qualora qualsiasi punto chiave contenga `NaN`/`Inf`, presenti un indice fuori intervallo oppure un vettore degenere (ad esempio $\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2 < 10^{-6}$), tutti i costruttori di vincoli restituiscono immediatamente la penalità positiva `FAIL_CLOSED_VIOLATION = 1.0`; allo stesso tempo, lo strato ottimizzatore interrompe subito il calcolo e restituisce `INVALID_INPUT_NAN` non appena rileva ingressi o valutazioni non finite.

$$
\begin{equation}\label{eq:rekep2d-constraints}
\begin{aligned}
c_{\text{align}}(\mathbf{K}) &= \|\mathbf{k}_s - (\mathbf{k}_t + \boldsymbol{\delta})\|_2 - \epsilon_{\text{tol}}, \\
c_{\text{obs}}(\mathbf{K})   &= (R_{\text{obs}} + m_{\text{safe}}) - \|\mathbf{k}_b - \mathbf{o}\|_2, \\
c_{\text{up}}(\mathbf{K})    &= \cos_{\min} - \frac{\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}}{\|\mathbf{k}_{\text{top}} - \mathbf{k}_{\text{base}}\|_2} \cdot \hat{\mathbf{e}}_y
\end{aligned}
\end{equation}
$$

Inoltre, `make_keypoint_distance_constraint` esprime nello scenario di backtracking l'invariante persistente di «presa ancora salda sul manico della teiera» ($\|\mathbf{k}_{\text{grip}} - \mathbf{k}_{\text{body}}\|_2 - d_{\max} \le 0$).

### 2.3 Minimi quadrati a residuo cerniera e aggiornamento Levenberg-Marquardt smorzato \{#damped-lm}

Per il risolutore di sotto-obiettivo si costruisce un obiettivo ai minimi quadrati composto dai termini di violazione a cerniera (hinge) e da un termine di regolarizzazione rispetto alla posa di riferimento (la differenza angolare $\Delta_\theta$ è normalizzata in $(-\pi, \pi]$ tramite `wrap_angle`, con matrice di scala $\mathbf{S} = \operatorname{diag}(1, 1, 0.25)$):

$$
\begin{equation}\label{eq:rekep2d-subgoal-obj}
J(q) = \frac{1}{2} \sum_{k} w_k \max\!\bigl(0,\, c_k(\mathbf{K}(q))\bigr)^2
     + \frac{1}{2} w_{\text{reg}} \| q - q_{\text{ref}} \|_{\mathbf{S}}^2
     = \frac{1}{2} \| \mathbf{r}(q) \|_2^2
\end{equation}
$$

Per evitare il dimezzamento spurio della pendenza dovuto alle differenze finite centrali che attraversano lo zero sul bordo $c_k = 0$ della funzione a cerniera, `active_subgoal_jacobian` **calcola prima le differenze finite centrali sulla funzione liscia originale $c_k(\mathbf{K}(q))$ e scrive quindi la riga corrispondente della jacobiana soltanto per l'insieme attivo $\{k \mid c_k > 0\}$**. A ogni passo si risolvono le equazioni normali con smorzamento diagonale di Marquardt ($D_{ii} = \max\bigl((\mathbf{J}_r^\top \mathbf{J}_r)_{ii}, 1\bigr)$) mediante eliminazione gaussiana con pivoting per colonne e ricerca lineare Armijo proiettata con backtracking per accettare passi di discesa:

$$
\begin{equation}\label{eq:rekep2d-lm-step}
\bigl(\mathbf{J}_r^\top \mathbf{J}_r + \lambda\,\mathbf{D}\bigr)\,\Delta q = -\mathbf{J}_r^\top \mathbf{r}(q),
\qquad
q_{\text{trial}} = \Pi_{\mathcal{W}}\bigl(q + \alpha\,\Delta q\bigr)
\end{equation}
$$

Nel risolutore di percorso a nodi accoppiati `solve_path()`, gli estremi $q_0, q_M$ restano fissati mentre vengono ottimizzati congiuntamente tutti i nodi interni $q_1, \dots, q_{M-1}$ (predefinito $M = 10$, per un totale di $27$ gradi di libertà scalari). Oltre ai vincoli sui nodi interni, il vettore dei residui concatena due barriere ingegneristiche aggiuntive:

1. **Vincoli sul punto medio di segmento** ($s = 0.5$, con peso della regola della catena pari a `0.5` su ciascuno dei due nodi adiacenti): impediscono che la corda rettilinea tra due nodi tangenti al disco ostacolo penetri ad arco all'interno dell'ostacolo (tunneling della corda); in fase di verifica finale il controllo di assenza di tunneling viene esteso a $s \in \{0.25, 0.5, 0.75\}$.
2. **Regolarizzazione di smoothing del primo e secondo ordine**: penalizza rispettivamente lo spostamento tra nodi adiacenti (`smooth_vel_weight`) e le flessioni alle differenze seconde (`smooth_acc_weight`), confrontando inizializzazioni deterministiche di aggiramento sinusoidale destra/sinistra (`straight` e scostamenti ad arco `±0.20 m`, `±0.34 m`) per selezionare la traiettoria ammissibile a obiettivo minimo.

### 2.4 Diagnostica rigorosa a quattro stati e principio di divieto di pseudo-soluzioni \{#status-and-conflict}

| Stato restituito | Condizione di attivazione | `safe_to_execute` | Soluzione emessa (`pose` / `trajectory`) |
| :--- | :--- | :---: | :--- |
| `CONVERGED` | Tutti gli ingressi e le valutazioni sono finiti e **tutti** i residui dei vincoli rigidi (incluso il sottocampionamento di interpolazione del percorso) risultano $\le \epsilon_{\text{feas}}$ | `True` | Restituisce la posa convergente o la traiettoria priva di collisioni |
| `INFEASIBLE_CONFLICT` | La partenza migliore ha raggiunto un minimo stazionario (stagnazione di gradiente, passo o costo), ma restano vincoli rigidi $> \epsilon_{\text{feas}}$ | `False` | Forzata a `None` / `()`; restituisce `conflicting_constraints` in ordine decrescente di residuo |
| `MAX_ITER_EXCEEDED` | La partenza migliore non è ancora stazionaria al raggiungimento di `max_iter` e i vincoli rigidi non sono ancora soddisfatti | `False` | Forzata a `None` / `()`; conserva l'elenco dei residui per la diagnostica |
| `INVALID_INPUT_NAN` | Compaiono `NaN`/`Inf` o eccezioni nella posa, nei punti chiave, nei limiti, nella configurazione o nelle callback di costo | `False` | Forzata a `None` / `()`; esecuzione bloccata |

### 2.5 Monitoraggio con backtracking di fase limitato \{#backtrack-monitor}

`BoundedBacktrackMonitor` applica rigorosamente la disciplina di isteresi e interruzione del Capitolo 6 teorico: in costruzione impone la verifica $\epsilon_{\text{bt}} > \epsilon_{\text{sat}}$ (sollevando `ValueError` in caso contrario). A ogni passo controlla prima gli invarianti persistenti di precondizione $\mathcal{P}_{\text{inv}}$ (dando priorità di attivazione `BACKTRACK_TO_{stage_id}` alla prima fase violata), poi verifica il sotto-obiettivo corrente se non risultano violazioni degli invarianti; al raggiungimento di `max_backtracks` si blocca in `ABORT_BACKTRACK_BUDGET`; se osservazioni o vincoli contengono valori non finiti si blocca in `UNKNOWN_STATE` (richiedendo l'invocazione esplicita di `clear_fault_latch()` con una riosservazione finita per sbloccare); al completamento di tutte le fasi emette `DONE_NEEDS_INDEPENDENT_VERIFY`, **rifiutando l'auto-certificazione di completamento**.

## 3. Risultati sperimentali misurati (sola CPU) \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente in questa sessione all'interno di `codes/practices/robot-arm/rekep-constraint-sandbox/` con **Python 3.14.5** (sola CPU, zero dipendenze esterne).

### 3.1 Unit test deterministici (11 su 11 superati) \{#unit-tests}

Output reale di `python3 -m unittest discover -s tests -v`:

```text
test_hysteresis_backtrack_abort_and_nan_latch (test_rekep_sandbox.TestBacktrackMonitor.test_hysteresis_backtrack_abort_and_nan_latch) ... ok
test_constraint_signs_degeneracy_and_nan_fail_closed (test_rekep_sandbox.TestConstraintsAndFailClosed.test_constraint_signs_degeneracy_and_nan_fail_closed) ... ok
test_bitwise_determinism_and_cli_exports (test_rekep_sandbox.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_linear_solver_pivoting_and_singular_guard (test_rekep_sandbox.TestGeometry.test_linear_solver_pivoting_and_singular_guard) ... ok
test_se2_round_trip_and_rigid_attachment (test_rekep_sandbox.TestGeometry.test_se2_round_trip_and_rigid_attachment) ... ok
test_conflict_rejections_and_max_iter_distinction (test_rekep_sandbox.TestOptimizer.test_conflict_rejections_and_max_iter_distinction) ... ok
test_jacobian_and_damping_stability (test_rekep_sandbox.TestOptimizer.test_jacobian_and_damping_stability) ... ok
test_nan_and_inf_inputs_fail_closed (test_rekep_sandbox.TestOptimizer.test_nan_and_inf_inputs_fail_closed) ... ok
test_nominal_and_detour_convergence_without_tunneling (test_rekep_sandbox.TestOptimizer.test_nominal_and_detour_convergence_without_tunneling) ... ok
test_saddle_point_multi_start_escapes_obstacle_center (test_rekep_sandbox.TestOptimizer.test_saddle_point_multi_start_escapes_obstacle_center) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_rekep_sandbox.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok

----------------------------------------------------------------------
Ran 11 tests in 5.821s

OK
```

### 3.2 Output riproducibile con un clic sui cinque scenari \{#cli-results}

Output standard reale di `python3 run_sandbox.py --experiment all`:

```text
=== ReKep-Style 2D SE(2) Constraint Sandbox (Python 3.14.5) ===
Note: All geometry, obstacle radii, margins, and tolerances are idealized educational example parameters (NOT hardware calibration values).

[nominal] subgoal=CONVERGED safe=True max_viol=4.12e-05 pose=(0.4085, 0.2559, 0.0102)
          path=CONVERGED safe=True init=straight len=0.3177m max_viol=-5.99e-02 iters=1
[detour]  straight_only=CONVERGED safe=True max_viol=3.7786e-04
          multi_init=CONVERGED safe=True init=detour_left_0.34 len=0.4463m min_body_dist=0.1070m (req>=0.105m) max_viol=2.36e-04
[conflict-obstacle] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_inside_cup_target=0.0550, spout_clear_keepout_zone=0.0550]
[conflict-contradiction] status=INFEASIBLE_CONFLICT safe=False pose=None conflicts=[spout_at_right_cup=0.1632, spout_at_left_cup=0.1628]
[backtrack:recover] grasped:ADVANCE_TO_1 -> minor_slip_in_hysteresis:RESOLVE_STAGE_1 -> major_slip_triggers_bt:BACKTRACK_TO_0 -> regrasp_ok:ADVANCE_TO_1 -> spout_aligned_verify:DONE_NEEDS_INDEPENDENT_VERIFY
[backtrack:abort]   grasp_1:ADVANCE_TO_1 -> slip_1:BACKTRACK_TO_0 -> grasp_2:ADVANCE_TO_1 -> slip_2:BACKTRACK_TO_0 -> grasp_3:ADVANCE_TO_1 -> slip_3_exhaust:ABORT_BACKTRACK_BUDGET
[backtrack:nan]     nan_obs:UNKNOWN_STATE -> post_nan_remains_latched:UNKNOWN_STATE
```

Verifica dei valori chiave (tutti corrispondenti all'output misurato sopra e ai campi restituiti da `--experiment detour --json`):

1. **`nominal`**: l'inizializzazione rettilinea converge in appena `1` iterazione, con lunghezza del percorso `0.3177 m` e residuo massimo dei vincoli rigidi pari a `-5.99e-02` (con ampio margine di sicurezza).
2. **`detour`** (ostacolo vaso alto centrato in `(0.34, 0.22)`, raggio vietato `0.08 + 0.025 = 0.105 m`): in un'ablazione riproducibile con `SolverConfig` predefinito — azzerando la porzione dei residui sul punto medio in `_path_residual_vector` e marcando `mid_raws` come inattivi così da saltare anche le relative righe jacobiane — la sola ottimizzazione sui nodi discreti subisce un'inflessione della corda e viene rifiutata dal sottocampionamento di segmento come `INFEASIBLE_CONFLICT`: `straight_only` raggiunge una violazione massima di `2.5021e-03 > 1e-3` (`spout_clear_tall_vase`, `node_index=3`, `obj=1.0686e-05`) e lo schema multi-inizializzazione (`detour_left_0.20`) raggiunge `2.4306e-03 > 1e-3` (`spout_clear_tall_vase`, `node_index=2`, `obj=1.0505e-05`; violazioni massime identiche per `segment_subsamples=2` e `4`); dopo l'abilitazione dei residui sul punto medio, sia `straight_only` (obiettivo `1.0550e-05`, `len=0.4459 m`, residuo massimo `3.7786e-04`) sia lo schema multi-inizializzazione convergono, e `detour_left_0.34` prevale con un obiettivo leggermente inferiore (`1.0538e-05`) e un residuo più contenuto (`2.36e-04`, `min_body_dist=0.1070 m >= 0.105 m`); nella fase di sotto-obiettivo viene inoltre selezionato il seme multi-start rialzato `selected_start_index=2`.
3. **`conflict-obstacle`**: il punto bersaglio coincide con il centro del disco vietato (raggio vietato `0.12 m`, tolleranza di allineamento `0.01 m`); i residui misurati su entrambi i lati si assestano simmetricamente a `0.0550` (esattamente il limite inferiore teorico $(0.12 - 0.01)/2 = 0.0550$), restituendo `INFEASIBLE_CONFLICT` e `pose=None`.
4. **`conflict-contradiction`**: i bordi delle tazze sinistra e destra distano `0.35 m` (ciascuno con tolleranza `0.012 m`), quindi il minimax teorico del residuo è $(0.35 - 0.024)/2 = 0.1630$; l'output reale produce `spout_at_right_cup=0.1632` e `spout_at_left_cup=0.1628`, rifiutando correttamente con `pose=None`.
5. **`backtrack`**: uno slittamento lieve di `0.04 m` (valore di vincolo `0.02 <= bt_tol=0.03`) viene assorbito dalla banda di isteresi senza innescare falsi backtracking; uno slittamento grave di `0.08 m` (valore di vincolo `0.06 > 0.03`) riporta correttamente alla fase `0` e, dopo il ripristino della presa e l'allineamento, emette `DONE_NEEDS_INDEPENDENT_VERIFY`; superamenti consecutivi esauriscono il budget `2` bloccandosi in `ABORT_BACKTRACK_BUDGET`; l'iniezione di `NaN` blocca immediatamente in `UNKNOWN_STATE`.

## 4. Divario ingegneristico: sandbox didattica 2D vs ReKep 3D dell'articolo \{#gap-vs-paper}

Per evitare che il lettore interpreti questa sandbox didattica come una riproduzione completa dell'articolo originale (Huang et al., CoRL 2024, [`arXiv:2409.01652`](https://arxiv.org/abs/2409.01652)), la tabella seguente elenca voce per voce i confini di semplificazione e il divario ingegneristico:

| Dimensione | Questa sandbox didattica 2D `SE(2)` su sola CPU | ReKep 3D `SE(3)` dell'articolo originale |
| :--- | :--- | :--- |
| **Gradi di libertà spaziali** | Piano `SE(2)` (`x, y, theta`, 3 gradi di libertà) | Tridimensionale `SE(3)` (traslazione + rotazione, 6 gradi di libertà) |
| **Origine e tracking dei punti chiave** | 5 punti chiave 2D definiti manualmente (nessun ingresso immagine, nessuna occlusione) | RGB-D + segmentazione + proposta di feature DINOv2 + tracking 3D online dei punti chiave |
| **Generazione dei vincoli** | Costruttori Python codificati staticamente (zero chiamate LLM/VLM) | VLM (es. GPT-4o) che scompone le fasi dall'immagine marcata e genera funzioni di costo Python |
| **Combinazione di risolutori** | LM smorzato nella sola libreria standard + differenze finite centrali + multi-start / inizializzazioni sinusoidali destra-sinistra deterministiche | Esplorazione globale a campionamento (Dual Annealing) + raffinamento locale a gradiente (SLSQP) |
| **Parametrizzazione della traiettoria** | Polilinea a 10 segmenti su nodi interni + verifica anti-tunneling sul punto medio | Interpolazione continua di percorsi su punti di controllo spline (con costi di collisione 3D e vincoli IK/auto-collisione) |
| **Simulazione e base hardware** | Nessun motore fisico, pura algebra geometrica; nessun collegamento a driver di bracci robotici | Ambiente di simulazione OmniGibson e anello chiuso su bracci robotici reali |
| **Isolamento di sicurezza e backtracking** | Audit AST senza dipendenze e senza `exec`, rifiuto a quattro stati di pseudo-soluzioni, monitoraggio con isteresi e interruttore | In esercizio richiede sandbox isolata a livello OS, gate sull'età dei fotogrammi e verificatore indipendente (v. Cap. 6 §8) |
| **Perimetro dei dati di benchmark** | Riporta solo gli 11 test unitari e i valori misurati sui 5 scenari geometrici del repository | Questo repository **non riproduce** e **non cita** alcun tasso di successo o latenza dell'articolo |

## 5. Riproduzione rapida ed esportazione JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/rekep-constraint-sandbox

# 1. Eseguire tutti gli 11 unit test deterministici (incluso audit AST senza dipendenze e divieto di exec/eval)
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti i 5 scenari sperimentali
python3 run_sandbox.py --experiment all

# 3. Esportare il JSON strutturato di uno scenario specifico
python3 run_sandbox.py --experiment detour --json
python3 run_sandbox.py --experiment conflict-contradiction --json

# 4. Esportare il log JSONL completo di nodi di percorso, iterazioni dell'ottimizzatore e monitoraggio backtracking
python3 run_sandbox.py --experiment all --trace-out outputs/rekep_trace.jsonl
```

## 6. Letture correlate e passi successivi \{#references}

- [6. Pianificazione embodied basata su vincoli e codice: Code as Policies, MOKA e ReKep](/docs/foundations/agentic-robotics/constraint-and-code-as-policies) (§5.2 attacco rigido, §5.3 backtracking di fase e §8 barriere di sicurezza)
- [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (gate sull'età dei fotogrammi, registro di idempotenza, isolamento `UNKNOWN_STATE` e verificatore indipendente)
- [Sandbox di simulazione per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox) (sandbox di controllo e meccanica nella medesima libreria standard pura)
- [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder)
