---
title: "Sandbox di calibrazione dell'incertezza con predizione conforme e richiesta attiva di aiuto (stile KnowNo)"
sidebar_label: "Sandbox astensione conforme"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "Implementazione nella sola libreria standard di Python 3 di una sandbox didattica stile KnowNo per la calibrazione dell'incertezza con predizione conforme divisa (Split Conformal Prediction) e richiesta attiva di aiuto: punteggio di non conformità minimo su più risposte ammissibili, rango del quantile a campione finito con Decimal esatto e fallback conservativo a +inf per k>n, instradamento a tre stati e astensione fail-closed su insieme vuoto senza fallback ad argmax, confronto con argmax greedy e soglia fissa, 4 esperimenti e 12 unit test deterministici."
---

# Sandbox di calibrazione dell'incertezza con predizione conforme e richiesta attiva di aiuto (stile KnowNo)

Nel [Capitolo 9 della teoria RUA: rilevamento dei guasti incarnati, attribuzione causale e allineamento dell'incertezza](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction) abbiamo ricavato in modo sistematico il quadro teorico della **predizione conforme divisa (Split Conformal Prediction)** adottato da **KnowNo**: utilizzare i punteggi di non conformità su un insieme di calibrazione holdout per ricavare una soglia statistica $\hat{q}$, così da far «sapere al robot quando non sa» davanti a istruzioni ambigue o scenari fuori distribuzione e fermarsi al momento opportuno per chiedere aiuto all'essere umano.

Tuttavia, passando dalla teoria al codice operativo, è facile cadere in quattro trappole sottili:

1. **Perché `argmax` non calibrato e una soglia di confidenza fissa** (come $\tau = 0.70$) **soffrono di sottocopertura sistematica su modelli eccessivamente sicuri?** Quando il modello gonfia a `0.72` la probabilità di un candidato errato, la soglia fissa lascia eseguire il robot direttamente; in che modo la predizione conforme si adatta automaticamente all'eccessiva confidenza del modello comprimendo al tempo stesso la dimensione dell'insieme di predizione?
2. **Perché il rango del quantile a campione finito $k = \lceil (n+1)(1-\alpha) \rceil$ richiede aritmetica decimale esatta anziché `math.ceil` in virgola mobile nuda?** Quando $n \le 8$ (con $\alpha = 0.10$) porta a $k > n$, quale garanzia statistica viene violata se si tronca silenziosamente a $s_{(n)}$? Perché occorre restituire esplicitamente $\hat{q} = +\infty$ e forzare la richiesta di aiuto sull'intero insieme?
3. **Quando avviene uno spostamento di distribuzione o si entra in uno scenario OOD e nessun candidato rientra in $\hat{q}$** (insieme di predizione vuoto $|\mathcal{C}(x)| = 0$)**, cosa succede?** Perché in questo caso occorre attivare **`FAIL_CLOSED_ABSTAIN`** rifiutando l'esecuzione, mentre **è severamente vietato** ripiegare su $\arg\max_y p(y \mid x)$ per forzare l'azione?
4. **Una volta violata la scambiabilità (exchangeability), fino a che punto crolla la copertura conforme?** Dopo aver ricampionato un insieme di calibrazione scambiabile sul dominio target, come convergono nuovamente il tasso di copertura e il costo della richiesta di aiuto?

Per rispondere concretamente a queste domande, questo laboratorio mette a disposizione in [`codes/practices/robot-arm/conformal-abstention-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/conformal-abstention-sandbox) una sandbox didattica deterministica nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, senza GPU, LLM né simulatori fisici), traducendo tutti i confini matematici e le regole di instradamento a tre stati in una CLI riproducibile, esportazione di tracce per campione in UTF-8 JSONL e 12 unit test deterministici in `unittest`.

:::danger[Avvertenza didattica, confini di invalidazione della scambiabilità e linea rossa di sicurezza]
- **Simulazione didattica su distribuzione sintetica a scelta multipla**: i compiti sintetici di manipolazione da tavolo ($K = 6$ azioni candidate), i parametri di temperatura di eccessiva confidenza, le proporzioni di miscela di ambiguità e gli scenari di deriva generati da questa sandbox sono **distribuzioni segnaposto sintetiche esplicitamente etichettate** a scopo didattico, utili solo a comprendere i meccanismi di calibrazione e i casi limite della Split Conformal Prediction.
- **Non riproduce né sostituisce i risultati LLM o su robot reale dell'articolo**: questa sandbox **non equivale né pretende in alcun modo di replicare** i benchmark dell'articolo KnowNo (Ren et al., CoRL 2023) su `PaLM 2-L` / `GPT-3.5` né su piattaforme robotiche reali di manipolazione fissa o mobile.
- **Perdita della scambiabilità e confine di copertura marginale**: la garanzia a campione finito della predizione conforme divisa vale soltanto **in media marginale sulla distribuzione congiunta sotto ipotesi di scambiabilità** e **non offre** una garanzia di copertura condizionale sul singolo istante; al cambio di scena, illuminazione, occlusione, nuovi oggetti (OOD) o protocollo d'interazione, la garanzia statistica della soglia originale $\hat{q}$ decade immediatamente e richiede una ricalibrazione.
- **Non sostituisce i sistemi certificati di sicurezza funzionale**: l'instradamento software tramite predizione conforme **non può mai sostituire** PLC di sicurezza certificati, circuiti cablati **STO / SS1** (Safe Torque Off / Safe Stop 1), la valutazione dei rischi ISO 10218-1/2:2025, né i gate deterministici sull'età dei fotogrammi, gli inviluppi di sicurezza fisica o il filtraggio in tempo reale CBF-QP.
- **Dichiarazione di verifica fedele**: tutti i risultati dei test unitari e dell'output CLI riportati in questo documento provengono testualmente da un'esecuzione locale reale con **Python 3.14.5** (sola CPU, zero dipendenze esterne).
:::

## 1. Architettura della sandbox e anello chiuso calibrazione–instradamento \{#architecture}

La sandbox segue l'architettura a quattro livelli condivisa dai laboratori in sola libreria standard del sito: «**Modello centrale di calibrazione e instradamento** (`models.py`) → **Distribuzione sintetica dei compiti e simulatore per 4 esperimenti** (`simulator.py`) → **CLI deterministica** (`run_sandbox.py`) → **Audit di sicurezza AST e unit test numerici** (`tests/`)». Il ciclo chiuso tra calibrazione offline e instradamento online a tre stati è il seguente:

```mermaid
flowchart TD
    CAL["Insieme di calibrazione holdout D_cal (n compiti a scelta multipla, con insieme ammissibile G_i)"] --> SCORE["Calcola il punteggio di non conformità minimo su risposte ammissibili<br/>s_i = min_{y in G_i} (1 - p(y ∣ x_i))"]
    SCORE --> RANK["Calcola il rango del quantile a campione finito con Decimal esatto<br/>k = ceil((n + 1) * (1 - alpha))"]
    RANK --> CHK_K{"1 <= k <= n ?"}
    CHK_K -->|"Sì"| QFIN["Soglia finita q_hat = s_(k)<br/>(k-esima statistica d'ordine crescente)"]
    CHK_K -->|"No (k > n, campioni insufficienti)"| QINF["Fallback conservativo q_hat = +inf<br/>(vietato troncare silenziosamente a s_(n))"]

    TEST["Nuovo compito di test x (azioni candidate Y(x) e probabilità p)"] --> PSET["Costruisci insieme di predizione conforme<br/>C(x) = {y in Y(x) : 1 - p(y ∣ x) <= q_hat}"]
    QFIN --> PSET
    QINF --> PSET

    PSET --> CARD{"Cardinalità dell'insieme card(C(x)) ?"}
    CARD -->|"Numero elementi = 1 (e q_hat finito)"| EXEC["EXECUTE_SINGLETON<br/>Inoltra l'unico candidato alle barriere deterministiche / CBF-QP sottostanti"]
    CARD -->|"Numero elementi > 1 (o q_hat = +inf)"| ASK["ASK_HUMAN_CLARIFY<br/>Sospende l'esecuzione, mostra all'operatore solo C(x) per chiarimento"]
    CARD -->|"Numero elementi = 0 (insieme vuoto / allarme OOD)"| ABST["FAIL_CLOSED_ABSTAIN<br/>Astensione sicura ed escalation umana (vietato fallback argmax)"]
```

### 1.1 Moduli principali e responsabilità nel codice sorgente \{#module-overview}

| File sorgente | Responsabilità principale | Simboli / classi chiave |
| :--- | :--- | :--- |
| `models.py` | `TEACHING_DISCLAIMER`, validazione rigorosa di numeri e distribuzioni di probabilità (respinge `bool`/`None`/`NaN`/`Inf` e vettori non normalizzati), punteggio di non conformità per singola opzione e minimo su più risposte ammissibili, rango del quantile esatto con `decimal.Decimal`, fallback $k > n \Rightarrow +\infty$ (serializzato secondo RFC 8259 come `q_hat: null` + `q_hat_is_inf: true`), instradamento a tre stati con `fail-closed` su insieme vuoto, baseline `greedy_argmax` / `fixed_threshold` e aggregatore unificato delle metriche | `TEACHING_DISCLAIMER`, `require_finite_number`, `MultipleChoiceTask`, `nonconformity_score`, `task_nonconformity_score`, `compute_conformal_rank`, `calibrate_split_conformal`, `build_prediction_set`, `route_conformal`, `route_greedy_argmax`, `route_fixed_threshold`, `aggregate_metrics` |
| `simulator.py` | Generatore sintetico di compiti di manipolazione da tavolo a scelta multipla basato su `random.Random(seed)` isolato ($K = 6$ azioni candidate: istruzioni chiare, preferenze multiple valide, distrattori spaziali con eccessiva confidenza, ambiguità difficili tipo Winograd e scenari di spostamento di distribuzione / OOD a entropia piatta), 4 esperimenti, verifica multi-split scambiabile senza reinserimento ed esportazione per campione in UTF-8 JSONL | `SandboxConfig`, `generate_dataset`, `run_nominal_calibration`, `run_ambiguity_shift`, `run_alpha_sweep`, `run_small_calib_finite_sample`, `write_trace_jsonl` |
| `run_sandbox.py` | CLI deterministica: supporta `--experiment {nominal_calibration,ambiguity_shift,alpha_sweep,small_calib_finite_sample,all}`, `--seed`, `--json` (`allow_nan=False`) e `--trace-out`; l'intestazione testuale legge dinamicamente la versione reale di Python e i parametri di esecuzione | `EXPERIMENT_NAMES`, `run_experiments`, `main` |
| `tests/test_conformal_abstention.py` | 12 unit test deterministici in `unittest`: audit AST su tutti i `.py` della directory per zero dipendenze esterne e divieto di `eval`/`exec`/`compile`/`__import__`, validazione di input non validi e probabilità, prevenzione con `Decimal` dell'overshoot IEEE 754, confine $k > n \Rightarrow +\infty$, divieto di fallback ad `argmax` su insieme vuoto, asserzioni sui 4 esperimenti, coerenza bit per bit con RNG isolato e coerenza di riaggregazione per campione su JSONL | `TestPureStdlibAndSecurity`, `TestValidationAndConformalMath`, `TestConformalExperiments`, `TestDeterminismAndCLITraceReaggregation` |

### 1.2 Ripartizione in profondità con le altre sandbox di esecuzione sicura del sito \{#sandbox-ecosystem}

| Progetto sandbox | Livello di difesa in sicurezza | Invariante principale verificato | Raccordo con questa sandbox |
| :--- | :--- | :--- | :--- |
| **Questa sandbox `conformal-abstention-sandbox`** | **Allineamento cognitivo dell'incertezza a priori** ([RUA Capitolo 9](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction)) | Copertura marginale a campione finito, richiesta conservativa su $k > n \Rightarrow +\infty$, `FAIL_CLOSED_ABSTAIN` senza fallback su insieme vuoto, diagnosi di decalibrazione da spostamento di distribuzione e ricalibrazione | Intercetta istruzioni ad alta ambiguità e OOD **prima** che l'azione raggiunga gli attuatori, inoltrando verso il basso solo un candidato singolo ad alta confidenza |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | Contratti di protocollo a runtime e macchina a stati ([RUA Capitolo 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety)) | Contratti JSON-RPC MCP, deduplica idempotente, lock ottimistico `state_version`, isolamento `UNKNOWN_STATE` e auto-ripristino temporale a doppio fotogramma | Riceve la decisione singola autorizzata da questa sandbox e gestisce verifica contrattuale e ripristino in esecuzione |
| [`async-rua-latency-sandbox`](/docs/practices/robot-arm/async-rua-latency-sandbox) | Scheduling asincrono con preemption in tempo reale ([RUA Capitolo 7](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks)) | Disaccoppiamento asincrono Action-Stop, gate sull'età dei fotogrammi `QuickSpotter` e ablazione su deriva temporale $\gamma$ | Protegge durante l'esecuzione contro arresti d'emergenza per pericoli improvvisi e picchi di jitter di coda della pianificazione lenta |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) / [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | Filtraggio continuo di sicurezza fisica ed energia d'urto ([RUA Capitolo 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails)) | Invarianza in avanti CBF-QP 2D, distanza di separazione protettiva SSM, energia d'urto e ripristino rigoroso dell'E-stop | Anche quando questa sandbox autorizza una singola azione errata nella coda tollerata $\alpha$, le barriere fisiche continue e lo STO cablato fungono da rete di sicurezza finale |

## 2. Modello matematico e dettagli di implementazione esatta \{#math-model}

Per garantire l'unicità globale dei riferimenti MathJax in tutto il sito, tutte le equazioni di questa sezione usano il namespace di etichette `eq:cp-sandbox-*`.

### 2.1 Punteggio di non conformità e punteggio minimo su più risposte ammissibili \{#nonconformity-score}

Dato il contesto di un compito di manipolazione da tavolo $x$ e un insieme finito di azioni candidate $\mathcal{Y}(x) = \{y_1, \dots, y_K\}$ (in questa sandbox $K = 6$), il modello emette una distribuzione di probabilità normalizzata e validata $\sum_{y \in \mathcal{Y}(x)} p(y \mid x) = 1$ ($p(y \mid x) \in [0, 1]$). Si definisce il punteggio di non conformità per singola opzione:

$$
\begin{equation}\label{eq:cp-sandbox-nonconf}
s(x, y) := 1 - p(y \mid x) \in [0, 1]
\end{equation}
$$

Nella manipolazione da tavolo esistono spesso più azioni valide che soddisfano ugualmente l'intento umano (ad esempio due cucchiai puliti identici sul tavolo quando l'utente chiede «passami un cucchiaio»). Indicato con $\mathcal{G}_i \subseteq \mathcal{Y}(x_i)$ il sottoinsieme non vuoto delle risposte ammissibili per l'i-esimo campione di calibrazione, il relativo punteggio di non conformità di calibrazione assume il minimo sull'insieme ammissibile, affinché l'insieme di predizione debba coprire **almeno una** azione valida per portare a termine il compito:

$$
\begin{equation}\label{eq:cp-sandbox-multi-score}
s_i := \min_{y \in \mathcal{G}_i} \bigl(1 - p(y \mid x_i)\bigr), \qquad i = 1, \dots, n
\end{equation}
$$

### 2.2 Rango esatto del quantile, prevenzione dell'overshoot con `Decimal` e fallback $+\infty$ \{#finite-sample-quantile}

Ordiniamo in senso non decrescente gli $n$ punteggi dell'insieme di calibrazione holdout ottenendo le statistiche d'ordine $s_{(1)} \le s_{(2)} \le \dots \le s_{(n)}$. Fissato il **livello di errore di copertura target** $\alpha \in (0, 1)$ (che corrisponde al parametro simbolico $\varepsilon$ usato nel [Capitolo 9 della teoria RUA §4.2](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#split-cp-formula)), il rango del **quantile a campione finito** $k$ della predizione conforme divisa è definito come:

$$
\begin{equation}\label{eq:cp-sandbox-quantile}
k := \bigl\lceil (n + 1)(1 - \alpha) \bigr\rceil
\end{equation}
$$

La soglia calibrata $\hat{q}$ deve distinguere rigorosamente l'intervallo di rango valido dall'intervallo con campioni insufficienti:

$$
\begin{equation}\label{eq:cp-sandbox-fallback}
\hat{q} =
\begin{cases}
s_{(k)}, & 1 \le k \le n, \\
+\infty, & k > n \quad \bigl(\text{equivalente a } n < \frac{1}{\alpha} - 1\bigr)
\end{cases}
\end{equation}
$$

:::warning[Due dettagli numerici ad alto rischio di errore silenzioso]
1. **Overshoot in virgola mobile binaria IEEE 754**: in doppia precisione standard, `1.0 - 0.18 = 0.8200000000000001`, per cui `150 * (1.0 - 0.18) = 123.00000000000001`; chiamare direttamente `math.ceil((149 + 1) * (1.0 - 0.18))` restituirebbe erroneamente **`124`** anziché l'intero esatto **`123`** (lo stesso accade anche per `(n=9, α=0.70)`, `(n=19, α=0.85)` e `(n=99, α=0.70)`). Per questo motivo `compute_conformal_rank()` in `models.py` utilizza `decimal.Decimal` con `ROUND_CEILING` per eseguire aritmetica decimale esatta, eliminando completamente l'arrotondamento per eccesso spurio.
2. **Divieto assoluto di troncare silenziosamente $k > n$ a $s_{(n)}$**: ad esempio con $\alpha = 0.10$, per ogni $n \le 8$ (come $n = 8 \Rightarrow k = \lceil 9 \times 0.9 \rceil = 9 > 8$), nemmeno il punteggio massimo $s_{(n)}$ dell'insieme di calibrazione garantisce una copertura a campione finito del $90\%$; in tal caso occorre restituire $\hat{q} = +\infty$ secondo l'eq. $\eqref{eq:cp-sandbox-fallback}$ (serializzato in JSON rigoroso RFC 8259 come `"q_hat": null, "q_hat_is_inf": true`, senza mai emettere un letterale `Infinity` non valido), includendo tutti i candidati nell'insieme di predizione e chiedendo aiuto all'operatore. Solo a partire da $n = 9$ ($k = \lceil 10 \times 0.9 \rceil = 9 \le 9$) compare per la prima volta la soglia finita $\hat{q} = s_{(9)}$.
:::

### 2.3 Costruzione dell'insieme di predizione, instradamento a tre stati e condizione di insieme vuoto \{#prediction-set-and-routing}

Per un nuovo compito di test $x_{n+1}$, utilizzando le eq. $\eqref{eq:cp-sandbox-nonconf}$ e $\eqref{eq:cp-sandbox-fallback}$ si costruisce l'**insieme di predizione** $\mathcal{C}(x_{n+1})$:

$$
\begin{equation}\label{eq:cp-sandbox-predset}
\mathcal{C}(x_{n+1}) := \bigl\{\, y \in \mathcal{Y}(x_{n+1}) : 1 - p(y \mid x_{n+1}) \le \hat{q} \,\bigr\}
\end{equation}
$$

Quando i campioni di calibrazione e di test soddisfano la **scambiabilità (exchangeability)**, la **copertura marginale** a campione finito soddisfa esattamente la doppia disuguaglianza (il limite destro presuppone l'assenza di massicci pareggi discreti nei punteggi di non conformità):

$$
\begin{equation}\label{eq:cp-sandbox-coverage}
1 - \alpha \;\le\; \mathbb{P}\!\bigl(\mathcal{G}_{n+1} \cap \mathcal{C}(x_{n+1}) \neq \emptyset\bigr) \;\le\; \min\!\left(1,\; 1 - \alpha + \frac{1}{n + 1}\right)
\end{equation}
$$

Il livello ingegneristico di instradamento mappa l'eq. $\eqref{eq:cp-sandbox-predset}$ in una decisione a tre stati strettamente mutuamente esclusiva:

- **`EXECUTE_SINGLETON`** ($|\mathcal{C}(x)| = 1$ e $\hat{q} < +\infty$): l'unico candidato che supera la soglia calibrata viene inoltrato ai gate deterministici e alle barriere fisiche sottostanti;
- **`ASK_HUMAN_CLARIFY`** ($|\mathcal{C}(x)| > 1$ oppure $\hat{q} = +\infty$): sospende l'esecuzione e mostra all'operatore umano soltanto l'insieme compatto $\mathcal{C}(x)$ per il chiarimento;
- **`FAIL_CLOSED_ABSTAIN`** ($|\mathcal{C}(x)| = 0$): **astensione fail-closed su insieme vuoto**, attivata quando nessun candidato raggiunge la soglia implicita $1 - \hat{q}$, condizione equivalente a:

$$
\begin{equation}\label{eq:cp-sandbox-empty-cond}
|\mathcal{C}(x)| = 0 \;\Longleftrightarrow\; \max_{y \in \mathcal{Y}(x)} p(y \mid x) < 1 - \hat{q}
\end{equation}
$$

Dall'eq. $\eqref{eq:cp-sandbox-empty-cond}$ risulta intuitivo il meccanismo: poiché sul simplesso di probabilità vale sempre $\max_y p(y \mid x) \ge 1/K$, quando in uno scenario OOD ad alta entropia piatta il modello distribuisce la probabilità quasi uniformemente sulle $K = 6$ opzioni ($\max_y p \approx 0.18\text{–}0.22$) mentre la soglia nominale calibrata soddisfa $1 - \hat{q}_{\text{nom}} > 0.22$, l'insieme di predizione collassa naturalmente all'insieme vuoto. In questa situazione la sandbox **impone l'astensione** (`selected_action = None`) e **non ripiega mai su `argmax`**.

### 2.4 Metriche di valutazione unificate e identità di conservazione \{#metrics-accounting}

Per confrontare sullo stesso metro la predizione conforme e le due baseline non calibrate (**`argmax` greedy** `greedy_argmax`: esegue sempre l'opzione a probabilità massima; **soglia di confidenza fissa** `fixed_threshold`: esegue automaticamente quando $\max_y p \ge \tau = 0.70$, altrimenti sottopone all'operatore tutte le $K$ opzioni), la sandbox registra le tracce per campione verificando tre identità esatte di conservazione (controllate nei test unitari con tolleranza $10^{-12}$ per campione):

1. **Completezza dell'instradamento a tre stati**: $\text{exec} + \text{help} + \text{abstain} = 1$;
2. **Scomposizione dell'esecuzione autonoma**: $\text{safe\_exec} + \text{unsafe\_err} = \text{exec}$ (dove `unsafe_err` misura il **tasso di errore silenzioso**);
3. **Scomposizione della copertura e mancata copertura**: $\text{safe\_exec} + \text{covered\_via\_help} = \text{cov}$, e $\text{unsafe\_err} + \text{help\_miss} + \text{abstain} = 1 - \text{cov}$.

## 3. Risultati sperimentali misurati (sola CPU) \{#experiments}

Tutti i test e i risultati sperimentali seguenti sono stati eseguiti localmente in `codes/practices/robot-arm/conformal-abstention-sandbox/` con **Python 3.14.5** (sola CPU, zero dipendenze esterne) e riportati testualmente.

### 3.1 Unit test deterministici (12 su 12 superati) \{#unit-tests}

Output testuale reale dell'esecuzione di `python3 -m unittest discover -s tests -v`:

```text
test_alpha_sweep_monotone_pareto_frontier (test_conformal_abstention.TestConformalExperiments.test_alpha_sweep_monotone_pareto_frontier) ... ok
test_ambiguity_shift_miscalibration_empty_abstain_and_recalibration (test_conformal_abstention.TestConformalExperiments.test_ambiguity_shift_miscalibration_empty_abstain_and_recalibration) ... ok
test_nominal_calibration_coverage_and_baseline_undercoverage (test_conformal_abstention.TestConformalExperiments.test_nominal_calibration_coverage_and_baseline_undercoverage) ... ok
test_small_calib_finite_sample_inf_boundary_and_slack_decay (test_conformal_abstention.TestConformalExperiments.test_small_calib_finite_sample_inf_boundary_and_slack_decay) ... ok
test_bitwise_cli_strict_json_and_jsonl_reaggregation (test_conformal_abstention.TestDeterminismAndCLITraceReaggregation.test_bitwise_cli_strict_json_and_jsonl_reaggregation) ... ok
test_isolated_rng_and_seed_variation (test_conformal_abstention.TestDeterminismAndCLITraceReaggregation.test_isolated_rng_and_seed_variation) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_conformal_abstention.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_decimal_exact_rank_and_ieee754_overshoot_prevention (test_conformal_abstention.TestValidationAndConformalMath.test_decimal_exact_rank_and_ieee754_overshoot_prevention) ... ok
test_finite_sample_k_gt_n_returns_pos_inf_never_clamps (test_conformal_abstention.TestValidationAndConformalMath.test_finite_sample_k_gt_n_returns_pos_inf_never_clamps) ... ok
test_multi_feasible_nonconformity_score (test_conformal_abstention.TestValidationAndConformalMath.test_multi_feasible_nonconformity_score) ... ok
test_rejects_invalid_numbers_probabilities_and_calibration_inputs (test_conformal_abstention.TestValidationAndConformalMath.test_rejects_invalid_numbers_probabilities_and_calibration_inputs) ... ok
test_three_state_routing_and_empty_set_never_falls_back_to_argmax (test_conformal_abstention.TestValidationAndConformalMath.test_three_state_routing_and_empty_set_never_falls_back_to_argmax) ... ok

----------------------------------------------------------------------
Ran 12 tests in 3.417s

OK
```

### 3.2 Output reale dei quattro esperimenti via CLI \{#cli-results}

Standard output testuale di `python3 run_sandbox.py --experiment all --seed 42`:

```text
=== Conformal Prediction Uncertainty Calibration & Abstention Sandbox (Python 3.14.5, experiment=all, seed=42, stdlib only) ===
Params (synthetic): n_calib=200 n_test=400 alpha=0.10 fixed_tau=0.70 K=6
Note: Synthetic multiple-choice manipulation task distribution teaching simulation only (Python 3 stdlib, zero third-party deps). Does NOT reproduce or impersonate KnowNo paper LLM or real-robot benchmark scores. Conformal coverage relies strictly on calibration-test exchangeability and breaks down under distribution shift / OOD. CANNOT replace certified safety PLCs, hardware STO/SS1 circuits, or deterministic physical safety guardrails.

[nominal_calibration] n_calib=200 alpha=0.10 k=181 q_hat=0.8138 band=[0.9000, 0.9050]
  policy=conformal        cov=0.9025 avg_|C|=1.448 exec=0.5825 help=0.4175 abstain=0.0000 unsafe_err=0.0950
  policy=greedy_argmax    cov=0.7875 avg_|C|=1.000 exec=1.0000 help=0.0000 abstain=0.0000 unsafe_err=0.2125
  policy=fixed_threshold  cov=0.8350 avg_|C|=2.150 exec=0.7700 help=0.2300 abstain=0.0000 unsafe_err=0.1650
  multi_split(500 splits): mean_cov=0.8988 (se=0.0012, exact=0.9005, std=0.0264, range=[0.7950, 0.9675], within_band_2se=True)

[ambiguity_shift] q_hat_nom=0.7799 -> q_hat_recal=0.9273 (coverage_drop=+0.6075, recal_gain=+0.6000)
  mode=conformal_stale_nom  cov=0.2925 avg_|C|=0.782 exec=0.5275 help=0.1275 abstain=0.3450 unsafe_err=0.3625
  mode=conformal_recal      cov=0.8925 avg_|C|=3.275 exec=0.2225 help=0.7775 abstain=0.0000 unsafe_err=0.0750
  mode=greedy_argmax        cov=0.3575 avg_|C|=1.000 exec=1.0000 help=0.0000 abstain=0.0000 unsafe_err=0.6425
  mode=fixed_threshold      cov=0.6750 avg_|C|=3.562 exec=0.4875 help=0.5125 abstain=0.0000 unsafe_err=0.3250
  recal_multi_split(500 splits): mean_cov=0.8997 (se=0.0012, exact=0.9005, std=0.0261, within_band_2se=True)

[alpha_sweep] n_calib=200 n_test=400
  alpha=0.05 target=0.95 k=191 q_hat=0.9479 cov=0.9625 avg_|C|=1.650 exec=0.4350 help=0.5650 abstain=0.0000 unsafe_err=0.0150
  alpha=0.10 target=0.90 k=181 q_hat=0.9083 cov=0.9375 avg_|C|=1.590 exec=0.4750 help=0.5250 abstain=0.0000 unsafe_err=0.0500
  alpha=0.15 target=0.85 k=171 q_hat=0.7402 cov=0.8625 avg_|C|=1.337 exec=0.6700 help=0.3300 abstain=0.0000 unsafe_err=0.1375
  alpha=0.20 target=0.80 k=161 q_hat=0.7161 cov=0.8300 avg_|C|=1.265 exec=0.7375 help=0.2625 abstain=0.0000 unsafe_err=0.1700
  alpha=0.30 target=0.70 k=141 q_hat=0.4959 cov=0.7400 avg_|C|=0.940 exec=0.9400 help=0.0000 abstain=0.0600 unsafe_err=0.2000

[small_calib_finite_sample] alpha=0.10 n_test=400
  n=5   k=6   q_hat=+inf   upper=1.0000 slack=0.1667 cov=1.0000 mean_cov(500)=1.0000 avg_|C|=6.000 help=1.0000 exec=0.0000
  n=8   k=9   q_hat=+inf   upper=1.0000 slack=0.1111 cov=1.0000 mean_cov(500)=1.0000 avg_|C|=6.000 help=1.0000 exec=0.0000
  n=9   k=9   q_hat=0.9698 upper=1.0000 slack=0.1000 cov=0.9925 mean_cov(500)=0.9031 avg_|C|=1.673 help=0.5500 exec=0.4500
  n=10  k=10  q_hat=0.9698 upper=0.9909 slack=0.0909 cov=0.9925 mean_cov(500)=0.9105 avg_|C|=1.673 help=0.5500 exec=0.4500
  n=19  k=18  q_hat=0.9682 upper=0.9500 slack=0.0500 cov=0.9925 mean_cov(500)=0.9040 avg_|C|=1.670 help=0.5475 exec=0.4525
  n=20  k=19  q_hat=0.9682 upper=0.9476 slack=0.0476 cov=0.9925 mean_cov(500)=0.9031 avg_|C|=1.670 help=0.5475 exec=0.4525
  n=50  k=46  q_hat=0.7709 upper=0.9196 slack=0.0196 cov=0.9000 mean_cov(500)=0.8995 avg_|C|=1.385 help=0.3725 exec=0.6275
  n=200 k=181 q_hat=0.7572 upper=0.9050 slack=0.0050 cov=0.8675 mean_cov(500)=0.9011 avg_|C|=1.327 help=0.3175 exec=0.6825
```

### 3.3 Osservazioni dei quattro esperimenti e intuizioni ingegneristiche \{#key-takeaways}

| Scenario sperimentale | Confronto quantitativo principale | Trappole ingegneristiche e implicazioni architetturali |
| :--- | :--- | :--- |
| **`nominal_calibration`** (confronto baseline scambiabile + 500 suddivisioni casuali) | Nella suddivisione principale `conformal` raggiunge copertura **`0.9025`** (dentro `[0.9000, 0.9050]`), dimensione media dell'insieme `1.448` e tasso di errore silenzioso autonomo di appena **`0.0950`**; al contrario `greedy_argmax` scende a **`0.7875`** (`unsafe_err = 0.2125`), mentre `fixed_threshold (τ=0.70)` resta sottocoperto a **`0.8350`** (`unsafe_err = 0.1650`) esponendo tutte le 6 opzioni in caso di aiuto con dimensione media `2.150`; su 500 suddivisioni scambiabili la media **`0.8988 ± 0.0012`** coincide con l'attesa teorica esatta $181/201 = 0.9005$ (deviazione standard per singola suddivisione `0.0264`, intervallo `[0.7950, 0.9675]`) | **Vedere insieme vantaggio e varianza**: la predizione conforme riduce simultaneamente il tasso di errore silenzioso e l'ampiezza dell'insieme rispetto alla soglia fissa non calibrata; tuttavia una singola calibrazione finita risente ancora della varianza di campionamento Beta (`std ≈ 0.026`), quindi non bisogna mai confondere una **garanzia marginale attesa** con un limite inferiore deterministico garantito su ogni singolo split |
| **`ambiguity_shift`** (decalibrazione da spostamento di distribuzione + astensione su insieme vuoto + ricalibrazione sul dominio target) | Trasferendo direttamente la soglia nominale $\hat{q}_{\text{nom}} = 0.7799$ al dominio con alta ambiguità / OOD, la copertura crolla a **`0.2925`** (`-0.6075` rispetto al target `0.90`), attivando **`34.50%`** (`138/400`) di **`FAIL_CLOSED_ABSTAIN`** su insieme vuoto sui campioni OOD a entropia piatta (zero fallback ad `argmax`); dopo ricalibrazione sul dominio target ($\hat{q}_{\text{recal}} = 0.9273$), la copertura risale a **`0.8925`** (media su 500 suddivisioni **`0.8997 ± 0.0012`**) e `unsafe_err` cala da `0.6425` di `greedy_argmax` a **`0.0750`**, aumentando onestamente la richiesta d'aiuto a `0.7775` (dimensione media `3.275`) | **La scambiabilità non è una nota formale, ma la linea di demarcazione operativa**: in presenza di spostamento di distribuzione, l'astensione su insieme vuoto `FAIL_CLOSED_ABSTAIN` funge da segnale precoce di allarme OOD; quando il tasso online di insiemi vuoti e la mancata copertura empirica salgono, occorre ricalibrare subito sul dominio target e restringere l'intervento umano |
| **`alpha_sweep`** (scansione della frontiera di Pareto su $\alpha \in \{0.05, 0.10, 0.15, 0.20, 0.30\}$) | Al crescere di $\alpha$ da `0.05` a `0.30`, $k$ (`191 → 141`), $\hat{q}$ (`0.9479 → 0.4959`), la copertura (`0.9625 → 0.7400`), la dimensione media (`1.650 → 0.940`) e il tasso di richiesta d'aiuto (`0.5650 → 0.0000`) diminuiscono in modo strettamente monotono, mentre il tasso di esecuzione autonoma (`0.4350 → 0.9400`) cresce in modo strettamente monotono; contemporaneamente `unsafe_err` sale da `0.0150` a `0.2000` e a $\alpha = 0.30$ ($1 - \hat{q} = 0.5041$) compare il `6.00%` di astensione su insieme vuoto | **Trasformare il compromesso sicurezza–autonomia in una manopola calibrabile**: invece di tarare a mano soglie euristiche di confidenza, abbassare $\alpha$ scambia un costo di chiarimento prevedibile con maggiore copertura e meno errori silenziosi; alzarlo troppo richiede attenzione all'aumento degli insiemi vuoti |
| **`small_calib_finite_sample`** (confine $k > n$ per campioni ridotti e decadimento dello slack $\frac{1}{n+1}$) | Con $\alpha = 0.10$, sia $n = 5$ ($k = 6 > 5$) sia $n = 8$ ($k = 9 > 8$) attivano **$\hat{q} = +\infty$**, chiedendo aiuto sull'intero insieme (`avg_|C| = 6.000`, `help = 1.0000`, `exec = 0.0000`, `cov = 1.0000`); a $n = 9$ ($k = 9 \le 9$) compare per la prima volta una soglia finita; crescendo $n$ da `9` a `200`, il termine di slack superiore $\frac{1}{n+1}$ dell'eq. $\eqref{eq:cp-sandbox-coverage}$ decade da `0.1000` a `0.0050`, mentre la media su 500 suddivisioni resta stabile attorno al target (`0.8995–0.9105`) | **Con pochi dati si deve ammettere onestamente l'incertezza**: per $n < 1/\alpha - 1$ non esiste alcuna garanzia non banale a campione finito; in ingegneria portare l'insieme di calibrazione a $n \approx 100\text{–}200$ comprime l'eccesso del limite superiore sotto `< 1%` e riduce sensibilmente la varianza di campionamento |

## 4. Riproduzione con un comando e audit delle tracce JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/conformal-abstention-sandbox

# 1. Esegui tutti i 12 unit test deterministici (inclusi AST zero dipendenze esterne, rango Decimal e riaggregazione JSONL)
python3 -m unittest discover -s tests -v

# 2. Esegui tutti i 4 esperimenti (riepilogo testuale leggibile)
python3 run_sandbox.py --experiment all --seed 42

# 3. Esegui un singolo esperimento in JSON rigoroso RFC 8259 (allow_nan=False, +inf espresso come q_hat=null + q_hat_is_inf=true)
python3 run_sandbox.py --experiment nominal_calibration --seed 42 --json
python3 run_sandbox.py --experiment ambiguity_shift --seed 42 --json
python3 run_sandbox.py --experiment alpha_sweep --seed 42 --json
python3 run_sandbox.py --experiment small_calib_finite_sample --seed 42 --json

# 4. Esporta tutte le 8.000 tracce di valutazione per campione in UTF-8 JSONL per verifica offline o grafici
python3 run_sandbox.py --experiment all --seed 42 --trace-out outputs/conformal_trace.jsonl
```

## 5. Letture correlate e passi successivi \{#references}

- [Capitolo 9 della teoria RUA: rilevamento dei guasti incarnati, attribuzione causale e allineamento dell'incertezza (AHA, REFLECT, KnowNo e Guardian)](/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment#knowno-conformal-prediction) (fonte teorica principale: derivazione della predizione conforme a scelta multipla di KnowNo, limiti di scambiabilità e calibrazione sequenziale multi-passo)
- [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (25 unit test su sola CPU: contratti JSON-RPC 2.0 MCP, coda seriale a scrittore singolo, limite di velocità da frenata e auto-ripristino `UNKNOWN_STATE`)
- [Sandbox di scheduling RUA asincrono disaccoppiato Action-Stop e valutazione della latenza](/docs/practices/robot-arm/async-rua-latency-sandbox) (12 unit test su sola CPU: disaccoppiamento asincrono Action-Stop, gate `QuickSpotter` sull'età dei fotogrammi e ablazione su deriva temporale $\gamma$)
- [Sandbox di filtraggio di sicurezza CBF-QP in tempo reale](/docs/practices/robot-arm/cbf-safety-filter-sandbox) (12 unit test su sola CPU: CBF-QP a livello di velocità 2D, rilevamento stallo simmetrico e `fail-closed` su inammissibilità con deriva/saturazione)
- [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox) (16 unit test su sola CPU: distanza di separazione protettiva SSM, forza/pressione d'urto a due corpi e ripristino E-stop rigoroso `operator_ack is True`)
- [Base ingegneristica: sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees#watchdog-vs-sto) (confine di responsabilità tra calibrazione software dell'incertezza e sicurezza funzionale cablata `STO / SS1`)
- [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder)
