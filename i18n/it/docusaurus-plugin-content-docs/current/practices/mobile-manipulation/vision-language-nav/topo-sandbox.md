---
title: "Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo"
sidebar_label: "Sandbox topologica VLN"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "Sandbox in sola libreria standard di Python 3 per la pianificazione VLN su grafo topologico semantico in interni e l'esplorazione anti-ciclo: costruzione topologica incrementale, chiusura e sblocco dinamici dei passaggi, cammino minimo deterministico con Dijkstra via heapq, valutazione delle frontiere con penalità per frequenza di visita, guardia per cicli periodici e criteri di arresto onesto."
---

import VlnTopoPlayground from '@site/src/components/docs/practices/VlnTopoPlayground';

# Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo

Nel capitolo precedente, [Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder), abbiamo tracciato il percorso completo dai grafi di scena semantici 3D all'esplorazione semantica delle frontiere fino all'orchestrazione RUA a lungo orizzonte. Tuttavia, fermarsi ai soli schemi concettuali tende a nascondere quattro dettagli ingegneristici che causano ripetutamente il fallimento della navigazione:

1. **In caso di chiusura dinamica di un passaggio, il pianificatore ripianifica davvero oppure insiste sulla vecchia mappa finendo contro la porta?**
2. **Quando il surrogato VLM assegna punteggi semantici persistentemente elevati a un oggetto distrattore, in che modo un punteggio di frontiera greedy privo di penalità di visita cade in un ciclo infinito a ping-pong tra due nodi?**
3. **La sola penalità per frequenza di visita è sufficiente?** Di fronte a un ciclo esca a tre nodi con alta semantica e in assenza del bersaglio, una politica priva di guardia indipendente finisce comunque per esaurire tutto il budget di passi.
4. **Nell'isolare un nodo esca, eliminarlo direttamente dal grafo rischierebbe di recidere l'unico corridoio di transito verso regioni ancora sconosciute?**

Per affrontare questi aspetti, questo modulo pratico mette a disposizione in [`codes/practices/mobile-manipulation/vln-topo-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/vln-topo-sandbox) una sandbox di pianificazione su grafo topologico semantico scritta nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, nessuna GPU, nessun peso VLM, senza Habitat né Nav2), corredata da 12 test unitari `unittest` deterministici, 5 scenari topologici in interni e una CLI di confronto tra 3 strategie.

:::note[Dichiarazione sui limiti di verifica e sull'origine dei parametri]
Questa sandbox è un **prototipo su sola CPU per la pianificazione discreta su grafo topologico semantico in interni e la verifica delle logiche anti-ciclo**; non esegue inferenza VLM reale, valutazioni su benchmark Habitat / Matterport3D / RxR / GOAT-Bench né controllo continuo di base con Nav2.

I pesi parametrici adottati nel testo (`alpha = 1.0`, `beta = 0.08`, `gamma = 0.35`, `visit_penalty = 0.25`, `max_node_visits = 3`) e i punteggi semantici dei singoli nodi `V_sem` sono **parametri esemplificativi idealizzati e deterministici**, impiegati esclusivamente per riprodurre in modo trasparente la degenerazione del punteggio di frontiera, la ripianificazione dinamica, l'isolamento dei cicli e i meccanismi di arresto onesto; non rappresentano costanti di valutazione di dataset pubblici né valori calibrati su robot reale.
:::

## 1. Ruolo della sandbox e architettura dei moduli \{#architecture}

Seguendo la struttura piatta nella sola libreria standard già adottata in `bimanual-impedance-sandbox` e `lipm-capture-point-sandbox`, la sandbox è composta da 4 moduli principali e da 1 suite di test unitari deterministici:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>CLI di confronto 5 scenari x 3 strategie / JSON / JSONL"]
    SIM["simulation.py<br/>Ambiente ground-truth, eventi di chiusura dinamica / statistiche / trace di audit"]
    MAP["topo_map.py<br/>Costruzione incrementale SemanticTopoMap e Dijkstra via heapq"]
    PLAN["planner.py<br/>Valutatore di frontiere U_topo e AntiLoopVerifier"]
    TEST["tests/test_vln_topo_sandbox.py<br/>12 unittest deterministici a zero dipendenze"]

    CLI --> SIM
    CLI --> PLAN
    SIM -->|"Osservazione a 1 hop e aggiornamenti di chiusura dinamica"| MAP
    SIM -->|"Valutazione candidati e verifica anti-ciclo"| PLAN
    PLAN -->|"Query del cammino minimo raggiungibile"| MAP
    TEST -.->|"Audit AST e asserzioni di regressione"| CLI
    TEST -.->|"Test unitari"| MAP
    TEST -.->|"Test unitari"| PLAN
```

| File | Responsabilità principale | Interfacce chiave |
| :--- | :--- | :--- |
| `topo_map.py` | Grafo topologico di credenza a costruzione incrementale, aggiornamento dell'osservazione a 1 hop, tracciamento di chiusura/sblocco dinamici, Dijkstra deterministico con `heapq` e marcatura dei nodi isolati | `TopoNode`, `TopoEdge`, `SemanticTopoMap`, `shortest_path`, `reachable_nodes`, `frontier_nodes` |
| `planner.py` | Valutatore di frontiere esteso con penalità per frequenza di visita rispetto a [VLN in pratica §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) e verificatore anti-ciclo indipendente | `PlannerConfig`, `compute_frontier_utility`, `score_candidates`, `AntiLoopVerifier`, `GuardDecision` |
| `simulation.py` | Definizione dell'ambiente ground-truth, attivazione della chiusura dinamica dei passaggi, esecuzione in anello chiuso, calcolo di `S_i / l_i / p_i / SPL` ed esportazione del trace JSONL passo-passo | `ScenarioSpec`, `DynamicEdgeEvent`, `get_scenarios`, `run_episode`, `EpisodeResult` |
| `run_sandbox.py` | CLI per il confronto in batch tra `naive_no_penalty`, `visit_penalty` e `visit_penalty_no_guard`, con supporto alla sovrascrittura dei pesi e a `--json` / `--trace-out` | `run_benchmark`, `main` |
| `tests/test_vln_topo_sandbox.py` | Audit AST a zero dipendenze esterne, spareggio deterministico di Dijkstra, chiusura/sblocco dinamici, transitabilità dei nodi isolati, guardia su cicli / limite visite / assenza di deviazione, confronto sui 5 scenari e determinismo bit-a-bit | `TestPureStdlib`, `TestTopoMap`, `TestPlannerAndGuard`, `TestScenariosAndDeterminism` |

### 1.1 Confine chiave di progettazione: isolamento tra grafo di credenza e grafo ground-truth \{#belief-vs-truth}

Per impedire al pianificatore di sbirciare la risposta globale, lo stato è separato rigorosamente in due livelli:

- **Ambiente ground-truth `ScenarioSpec`**: contiene l'elenco completo dei nodi, le lunghezze degli archi, il flag obiettivo `is_goal` e gli eventi di chiusura dinamica `DynamicEdgeEvent` attivati alla visita di specifici nodi.
- **Grafo di credenza online `SemanticTopoMap`**: parte da un grafo vuoto e, solo quando il robot raggiunge fisicamente un nodo, riceve tramite `_reveal_from_node` il nodo corrente, gli archi adiacenti a 1 hop con il relativo stato di chiusura, le coordinate dei nodi vicini e il surrogato di valore semantico `V_sem`; la conferma che un nodo sia effettivamente il bersaglio `is_goal` **viene rivelata soltanto dopo l'arrivo fisico su quel nodo**.

Questa separazione garantisce che in `blocked_corridor_bypass` il robot non aggiri in anticipo una chiusura non ancora osservata, e che in `semantic_trap_antiloop` venga dapprima attratto dalle stanze distrattore ad alta semantica per poi attivare, dopo la verifica sul posto fallita, le logiche anti-oscillazione e di uscita.

### 1.2 Dashboard interattiva nel browser: pianificazione topologica VLN ed esplorazione anti-ciclo \{#interactive-playground}

Il componente browser in TypeScript puro qui sotto (zero dipendenze esterne) replica 1:1 `topo_map.py`, `planner.py` e `simulation.py`, consentendo di riprodurre passo dopo passo tutti i 5 scenari in interni e le 3 strategie a confronto anche senza ambiente Python, verificando in tempo reale i seguenti meccanismi ingegneristici:

- **Clic su arco o tastiera per commutare ostacoli dinamici**: fai clic su un qualsiasi **arco osservato** nel grafo SVG (oppure seleziona il pulsante dell'arco corrispondente qui sotto e premi `Invio` / `Spazio`) per bloccare o sbloccare un corridoio in tempo reale, osservando la variazione immediata del contatore `replans`, la deviazione del cammino minimo di Dijkstra e l'attivazione dei criteri di arresto onesto;
- **Ablazione dei pesi e del limite visite**: regola $\alpha$, $\beta$, $\gamma$, $\lambda$ (`visit_penalty`) e `max_node_visits`, confrontando direttamente la tabella di scomposizione dell'utilità dei candidati ($U_{\text{topo}}$, $V_{\text{sem}}$, $C_{\text{geo}}$, $I_{\text{exp}}$, $-\lambda n_t$) e la tabella riepilogativa delle tre strategie sullo scenario corrente;
- **Isolamento dei candidati preservando gli archi di transito**: in `semantic_trap_antiloop` (posizionato di default a `t = 4`) e `dead_end_and_cycle_guard` (di default a `t = 7`), si vede chiaramente che i nodi esca marcati come isolati mantengono intatti i collegamenti di transito, permettendo al robot di attraversarli in sicurezza per uscire o per ispezionare il vicolo cieco.

<VlnTopoPlayground />

:::note[Confini di corrispondenza tra il proxy nel browser e il codice sorgente Python]
Senza sovrascritture manuali sugli archi e con i pesi predefiniti, tutti i 15 risultati d'episodio del componente (`success`, `stop_reason`, `moves`, `replans`, `cycles_detected`, `quarantined_nodes`, `trajectory` e `SPL`) e i riepiloghi delle 3 strategie coincidono rigorosamente con `python3 run_sandbox.py --scenario all --strategy all --json`. La commutazione manuale degli ostacoli sugli archi e la regolazione dei pesi servono esclusivamente all'esplorazione didattica interattiva: non modificano gli output di benchmark su Python 3.14.5 riportati nella Sezione 4 e non rappresentano valutazioni con percezione VLM reale, simulazione Habitat o test fisici su robot con Nav2.
:::

## 2. Modello matematico e criteri del verificatore anti-ciclo \{#math-and-guard}

### 2.1 Valutatore esteso di utilità delle frontiere semantiche \{#frontier-utility}

A partire dalla formula concettuale di valutazione delle frontiere introdotta in [VLN in pratica §3.1](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier), questa sandbox aggiunge esplicitamente un **termine di penalità per frequenza di visita del nodo** $-\lambda\, n_t(f)$:

$$
\begin{equation}\label{eq:vln-sb-frontier-utility}
U_{\text{topo}}(f \mid g, t) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f) - \lambda\, n_t(f)
\end{equation}
$$

dove il termine di guadagno informativo sull'esplorazione sconosciuta è definito come:

$$
\begin{equation}\label{eq:vln-sb-info-gain}
I_{\text{exp}}(f) =
\begin{cases}
1 + \max(0,\, h_f), & \text{visited}(f) = \text{false} \\
0, & \text{visited}(f) = \text{true}
\end{cases}
\end{equation}
$$

I significati dei simboli nelle equazioni $\eqref{eq:vln-sb-frontier-utility}$ e $\eqref{eq:vln-sb-info-gain}$ e i relativi valori esemplificativi predefiniti sono riepilogati nella tabella seguente:

| Simbolo | Significato | Implementazione nel codice e valore esemplificativo predefinito |
| :--- | :--- | :--- |
| $f$ | Nodo candidato attualmente raggiungibile e non isolato | Estratto da `tmap.reachable_nodes(current)`, escludendo il nodo corrente e i nodi con `quarantined=True` |
| $V_{\text{sem}}(f, g)$ | Surrogato di valore semantico relativo al bersaglio $g$ | Attributo statico del nodo `semantic_score`, rappresentativo della confidenza del surrogato VLM a monte |
| $C_{\text{geo}}(x_t, f)$ | Costo del cammino minimo geodetico raggiungibile dalla posa corrente $x_t$ a $f$ | Calcolato online su `SemanticTopoMap` mediante Dijkstra con `heapq`, in unità `m` |
| $I_{\text{exp}}(f)$ | Guadagno informativo dell'esplorazione sconosciuta | Pari a $1 + \max(0, h_f)$ per nodi non visitati, azzerato dopo la visita |
| $h_f$ | Intensità dell'indizio sul vicinato inesplorato | `unknown_hint >= 0`, scritto solo alla prima osservazione e azzerato dopo la verifica all'arrivo |
| $n_t(f)$ | Numero di visite fisiche al nodo $f$ fino all'istante $t$ | `visit_count` (intero non negativo) |
| $\alpha, \beta, \gamma$ | Coefficienti di compromesso tra guida semantica, costo di percorso e guadagno esplorativo | Parametri esemplificativi idealizzati: `1.0`, `0.08`, `0.35` |
| $\lambda \ge 0$ | Peso della penalità per singola rivisitazione `visit_penalty` | Impostato a `0.0` in `naive_no_penalty` (riconducendosi esattamente all'equazione di baseline); `0.25` nelle altre modalità |

### 2.2 Spareggio deterministico di Dijkstra e transitabilità dei nodi isolati \{#dijkstra-and-quarantine}

Quando più corridoi hanno lunghezza identica, affidarsi all'ordine di iterazione di insiemi basati su hash farebbe derivare la pianificazione tra ambienti di esecuzione diversi. `topo_map.py` fissa lo spareggio in modo rigoroso mediante una chiave lessicografica a tre elementi:

1. Confronta innanzitutto il costo cumulato del percorso arrotondato alla nona cifra decimale `round(cost, 9)`;
2. A parità di costo confronta il numero di salti `hops`;
3. In caso di ulteriore parità seleziona la tupla di ID nodo `path_tuple` lessicograficamente minima.

Inoltre, quando la guardia anti-ciclo interviene invocando `set_quarantined(node_id, True)`, il nodo viene **escluso unicamente dall'insieme dei candidati obiettivo**, **senza mai eliminare gli archi ad esso collegati**. In questo modo il robot può continuare ad attraversare in sicurezza in transito una stanza o un corridoio già isolato, evitando di bloccare l'unico nodo ponte verso regioni ignote oltre un vicolo cieco (si veda il test unitario `test_quarantine_preserves_transit_connectivity`).

### 2.3 Rilevamento dei cicli periodici e arresto onesto con `AntiLoopVerifier` \{#antiloop-verifier}

`AntiLoopVerifier` è disaccoppiato dal pianificatore e ispeziona in sequenza, prima di ogni decisione, la storia della traiettoria $H_t = (v_0, v_1, \dots, v_t)$ e i contatori di visita dei nodi:

1. **Rilevamento consecutivo di cicli periodici**: ricerca il periodo minimo $p \in [p_{\min}, p_{\max}]$ (valori predefiniti `cycle_min_period = 2`, `cycle_max_period = 6`) tale che il suffisso della traiettoria si ripeta consecutivamente due volte e contenga almeno due nodi distinti:

$$
\begin{equation}\label{eq:vln-sb-cycle-guard}
\exists\, p \in \{p_{\min}, \dots, p_{\max}\}:\;
(v_{t-2p+1}, \dots, v_{t-p}) = (v_{t-p+1}, \dots, v_t),
\qquad
\bigl|\{v_{t-p+1}, \dots, v_t\}\bigr| \ge 2
\end{equation}
$$

Al verificarsi della condizione $\eqref{eq:vln-sb-cycle-guard}$ viene emesso `CYCLE_DETECTED`; quando la guardia è attiva, i nodi del ciclo vengono isolati e viene attivata la ripianificazione dinamica. Se tutti i nodi del ciclo risultavano già isolati (indicando che il robot sta semplicemente transitando per uscire), l'evento non viene riconteggiato come nuovo ciclo.

2. **Limite di visite per singolo nodo**: se sul nodo corrente `visit_count > max_node_visits` (predefinito `3`) senza aver ancora formato un ciclo periodico regolare, viene emesso `VISIT_CAP_EXCEEDED` e il nodo corrente viene isolato.
3. **Criterio di arresto onesto**: quando `tmap.frontier_nodes(current)` è vuoto (non restano più nodi di frontiera raggiungibili, non visitati e non isolati), il sistema non emette mai un falso completamento (`claimed_done = False`, `honest_stop = True`):
   - Se sulla mappa sono stati osservati archi bloccati (oppure l'intera regione raggiungibile è stata esplorata senza trovare il bersaglio), restituisce **`NO_VALIDATED_BYPASS`**;
   - Se esistono nodi candidati isolati per ciclo o limite di visite, restituisce **`CYCLE_GUARD_STOP`**.

```mermaid
flowchart TD
    ARR["Arrivo al nodo e rivelazione vicinato a 1 hop + eventi di chiusura"] --> GOAL{"is_goal è vero?"}
    GOAL -->|"Sì"| DONE["Arresto: GOAL_REACHED / claimed_done=true"]
    GOAL -->|"No"| CHK["AntiLoopVerifier.check_motion"]
    CHK -->|"CYCLE_DETECTED o VISIT_CAP_EXCEEDED"| Q["Se la guardia è attiva, isola i nodi coinvolti e attiva ripianificazione"]
    CHK -->|"OK"| EXH{"Esistono ancora frontiere raggiungibili non visitate e non isolate?"}
    Q --> EXH
    EXH -->|"No, con chiusura o esplorazione completa"| STOP1["Arresto onesto: NO_VALIDATED_BYPASS / claimed_done=false"]
    EXH -->|"No, con nodi isolati dalla guardia"| STOP2["Arresto onesto: CYCLE_GUARD_STOP / claimed_done=false"]
    EXH -->|"Sì"| SCORE["Calcola U_topo sui candidati raggiungibili non isolati e ordina con chiave deterministica"]
    SCORE --> MOVE["Avanza di un passo lungo il cammino minimo Dijkstra"]
    MOVE --> ARR
```

### 2.4 Definizione delle metriche e riepilogo bidimensionale \{#metrics-convention}

L'efficienza di percorso del singolo episodio è allineata a [VLN in pratica §2](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics):

$$
\begin{equation}\label{eq:vln-sb-spl}
\text{SPL}_i = S_i\,\frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

dove $l_i$ rappresenta la **lunghezza del cammino minimo geodetico raggiungibile ground-truth tenuto conto degli eventi di chiusura permanente**, mentre $p_i$ è la lunghezza totale degli archi effettivamente percorsi dal robot; negli scenari irraggiungibili o privi di bersaglio (`blocked_no_bypass`, `dead_end_and_cycle_guard`), $l_i$ non è definito, $S_i = 0$ e $\text{SPL}_i = 0.0$. Per questo motivo la tabella riepilogativa riporta congiuntamente la **media su tutti i 5 scenari** (`sr_all` / `spl_all`), la **media sui 3 scenari raggiungibili** (`sr_reachable` / `spl_reachable`) e il **tasso di arresto onesto sui 2 scenari irraggiungibili** (`honest_stop_rate_unreachable`), distinguendo nettamente l'«incompleto onesto (arresto sicuro)» dal «falso completamento».

## 3. Cinque scenari topologici deterministici in interni \{#scenarios}

| Scenario | Raggiungibilità bersaglio | Struttura ed eventi dinamici | Capacità verificata |
| :--- | :---: | :--- | :--- |
| `nominal` | Raggiungibile | Appartamento multi-stanza a 6 nodi con gradiente semantico chiaro e nessuna chiusura; percorso minimo `foyer -> living -> hallway -> kitchen` pari a `7.5 m` | Scoperta incrementale e cammino minimo di baseline con `SPL = 1.0` |
| `blocked_corridor_bypass` | Raggiungibile | All'arrivo a `corridor_gate` si attiva la chiusura `(corridor_gate, lab_goal)`; deviazione lungo il corridoio nord `north_hall -> pantry -> lab_goal` (`l_i = 11.0 m` post-evento) | Rilevamento chiusura dinamica, ripianificazione dinamica Dijkstra via `heapq` e quantificazione del costo di deviazione |
| `blocked_no_bypass` | Irraggiungibile | All'arrivo a `main_door` si chiude l'unica porta tagliafuoco verso `server_goal` (`fire_door_closed`), senza alcuna deviazione disponibile | Arresto onesto `NO_VALIDATED_BYPASS`, evitando oscillazioni a vuoto sul posto |
| `semantic_trap_antiloop` | Raggiungibile | Due stanze distrattore adiacenti ad alto punteggio `trap_a (0.95)` e `trap_b (0.90)` formano un'esca semantica, mentre il bersaglio reale si trova oltre il corridoio est a basso punteggio `corridor_east (0.15)` (`l_i = 6.0 m`) | Confronto dell'`SPL` tra ciclo infinito senza penalità, uscita lenta con sola penalità e uscita rapida con guardia periodica |
| `dead_end_and_cycle_guard` | Irraggiungibile | Ciclo esca ad alto punteggio a 3 nodi `loop_a (0.95) - loop_b (0.93) - loop_c (0.91)` + vicolo cieco `storage (0.25)`, senza alcun bersaglio nello scenario | Attivazione end-to-end del rilevamento ciclo di periodo 3, isolamento dell'anello, verifica del vicolo cieco e arresto `CYCLE_GUARD_STOP` |

Le tre strategie poste a confronto sono:

- **`naive_no_penalty`**: `visit_penalty = 0.0`, `AntiLoopVerifier` disattivato, affidato unicamente al tetto massimo di passi.
- **`visit_penalty_no_guard`**: `visit_penalty = 0.25`, `AntiLoopVerifier` disattivato, per verificare portata e limiti del solo termine di penalità.
- **`visit_penalty`**: `visit_penalty = 0.25`, `AntiLoopVerifier` attivo (`cycle_min_period = 2`, `cycle_max_period = 6`, `max_node_visits = 3`).

## 4. Risultati di verifica misurati: sola CPU · Python 3.14.5 \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente nella directory `codes/practices/mobile-manipulation/vln-topo-sandbox/` con zero dipendenze esterne.

### 4.1 Test unitari deterministici \{#unit-tests}

```text
test_antiloop_verifier_cycle_visit_cap_and_no_bypass (test_vln_topo_sandbox.TestPlannerAndGuard.test_antiloop_verifier_cycle_visit_cap_and_no_bypass) ... ok
test_frontier_utility_reduces_to_baseline_and_penalizes_visits (test_vln_topo_sandbox.TestPlannerAndGuard.test_frontier_utility_reduces_to_baseline_and_penalizes_visits) ... ok
test_quarantine_preserves_transit_connectivity (test_vln_topo_sandbox.TestPlannerAndGuard.test_quarantine_preserves_transit_connectivity) ... ok
test_zero_third_party_dependencies (test_vln_topo_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok
test_bit_determinism_and_cli_json_jsonl_export (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_bit_determinism_and_cli_json_jsonl_export) ... ok
test_blocked_no_bypass_honest_stop (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_blocked_no_bypass_honest_stop) ... ok
test_dead_end_and_cycle_guard_honest_stop (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_dead_end_and_cycle_guard_honest_stop) ... ok
test_nominal_and_blocked_corridor_bypass (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_nominal_and_blocked_corridor_bypass) ... ok
test_semantic_trap_antiloop_strategy_comparison (test_vln_topo_sandbox.TestScenariosAndDeterminism.test_semantic_trap_antiloop_strategy_comparison) ... ok
test_dijkstra_shortest_path_and_deterministic_tie_break (test_vln_topo_sandbox.TestTopoMap.test_dijkstra_shortest_path_and_deterministic_tie_break) ... ok
test_dynamic_block_and_unblock_updates_reachability (test_vln_topo_sandbox.TestTopoMap.test_dynamic_block_and_unblock_updates_reachability) ... ok
test_frontier_excludes_visited_quarantined_and_unreachable (test_vln_topo_sandbox.TestTopoMap.test_frontier_excludes_visited_quarantined_and_unreachable) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.078s

OK
```

### 4.2 Matrice completa di confronto tra strategie \{#strategy-matrix}

Output diretto del comando `python3 run_sandbox.py --scenario all --strategy all`:

```text
=== Episode Results ===
scenario                 | strategy               | S_i | honest | stop_reason           | l_i_m | p_i_m | SPL    | moves | replans | cycles | quarantined         
-------------------------+------------------------+-----+--------+-----------------------+-------+-------+--------+-------+---------+--------+---------------------
nominal                  | naive_no_penalty       | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
nominal                  | visit_penalty          | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
nominal                  | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 7.5   | 7.5   | 1.0    | 3     | 0       | 0      | -                   
blocked_corridor_bypass  | naive_no_penalty       | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_corridor_bypass  | visit_penalty          | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_corridor_bypass  | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 11.0  | 15.0  | 0.7333 | 6     | 1       | 0      | -                   
blocked_no_bypass        | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 53.0  | 0.0    | 18    | 1       | 14     | -                   
blocked_no_bypass        | visit_penalty          | 0   | True   | NO_VALIDATED_BYPASS   | -     | 10.5  | 0.0    | 4     | 1       | 0      | -                   
blocked_no_bypass        | visit_penalty_no_guard | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 48.0  | 0.0    | 18    | 1       | 4      | -                   
semantic_trap_antiloop   | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | 6.0   | 40.0  | 0.0    | 20    | 0       | 16     | -                   
semantic_trap_antiloop   | visit_penalty          | 1   | False  | GOAL_REACHED          | 6.0   | 18.0  | 0.3333 | 8     | 1       | 1      | trap_a,trap_b       
semantic_trap_antiloop   | visit_penalty_no_guard | 1   | False  | GOAL_REACHED          | 6.0   | 22.0  | 0.2727 | 10    | 0       | 4      | -                   
dead_end_and_cycle_guard | naive_no_penalty       | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 40.0  | 0.0    | 20    | 0       | 12     | -                   
dead_end_and_cycle_guard | visit_penalty          | 0   | True   | CYCLE_GUARD_STOP      | -     | 19.5  | 0.0    | 9     | 1       | 1      | loop_a,loop_b,loop_c
dead_end_and_cycle_guard | visit_penalty_no_guard | 0   | False  | STEP_BUDGET_EXHAUSTED | -     | 43.0  | 0.0    | 20    | 0       | 4      | -                   

=== Strategy Summary ===
strategy               | episodes | sr_all | spl_all | reachable_episodes | sr_reachable | spl_reachable | unreachable_episodes | honest_stop_rate_unreachable | total_moves | total_replans | total_cycles
-----------------------+----------+--------+---------+--------------------+--------------+---------------+----------------------+------------------------------+-------------+---------------+-------------
naive_no_penalty       | 5        | 0.4    | 0.3467  | 3                  | 0.6667       | 0.5778        | 2                    | 0.0                          | 67          | 2             | 42          
visit_penalty          | 5        | 0.6    | 0.4133  | 3                  | 1.0          | 0.6889        | 2                    | 1.0                          | 30          | 4             | 2           
visit_penalty_no_guard | 5        | 0.6    | 0.4012  | 3                  | 1.0          | 0.6687        | 2                    | 0.0                          | 57          | 2             | 12          
```

Conclusioni chiave del confronto:

- **Penalità di visita vs nessuna penalità**: in `semantic_trap_antiloop`, `naive_no_penalty` oscilla a ping-pong tra `trap_a` e `trap_b` per `20` passi fino all'esaurimento del budget (`cycles = 16`, `S_i = 0`); l'aggiunta della penalità per frequenza di visita permette di uscire dalla trappola e raggiungere il bersaglio anche senza guardia (`10` passi, `SPL = 0.2727`).
- **Valore incrementale della guardia indipendente**: attivando `AntiLoopVerifier`, `semantic_trap_antiloop` si riduce ulteriormente a `8` passi (`SPL = 0.3333`, `cycles = 1`); nei due scenari irraggiungibili i passi complessivi scendono da `18 + 20 = 38` di `visit_penalty_no_guard` a `4 + 9 = 13`, mentre il tasso di arresto onesto sale da `0.0` a `1.0`. Su tutti e 5 gli scenari, i passi totali calano da `67` (senza penalità) / `57` (sola penalità) a `30`, e gli eventi di ciclo totali da `42` / `12` a `2`.

### 4.3 Estratto tipico della traccia JSON della guardia anti-ciclo \{#guard-traces}

Eseguendo `python3 run_sandbox.py --scenario dead_end_and_cycle_guard --strategy visit_penalty --json` su `dead_end_and_cycle_guard`, la traiettoria registrata e la sequenza di decisioni della guardia risultano:

```text
trajectory:
  ["start_hall", "atrium", "loop_a", "loop_b", "loop_c", "loop_a", "loop_b", "loop_c", "loop_b", "storage"]

guard_events (step 7 -> step 9):
  step 7: CYCLE_DETECTED (period=3, cycle_nodes=["loop_a", "loop_b", "loop_c"], quarantined loop_a/loop_b/loop_c)
  step 9: CYCLE_GUARD_STOP (node_id="storage", visit_count=1)
```

Si noti che dopo il passo 7 il robot attraversa comunque in transito sicuro il nodo isolato `loop_b` per raggiungere e verificare l'unico vicolo cieco non visitato `storage`, emettendo `CYCLE_GUARD_STOP` (`claimed_done = false`, `honest_stop = true`) soltanto al passo 9 dopo aver accertato l'assenza del bersaglio: ciò conferma il design che «isola il candidato senza recidere la connettività topologica di transito».

Analogamente, eseguendo `visit_penalty` su `semantic_trap_antiloop`, al passo 4 viene intercettato con precisione il ciclo di periodo 2 `trap_a -> trap_b` con isolamento di entrambi i distrattori, consentendo poi di raggiungere `workshop_goal` lungo `trap_a -> junction -> corridor_east` (`moves = 8`, `p_i = 18.0 m`, `SPL = 0.3333`, `cycles_detected = 1`).

## 5. Riproduzione rapida ed esportazione della traccia JSONL \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/vln-topo-sandbox

# 1. Eseguire tutti i 12 test unitari deterministici
python3 -m unittest discover -s tests -v

# 2. Eseguire il confronto completo della matrice 5 scenari × 3 strategie
python3 run_sandbox.py --scenario all --strategy all

# 3. Esportare il JSON strutturato di un singolo scenario o sovrascrivere il peso di penalità per ablazioni
python3 run_sandbox.py --scenario semantic_trap_antiloop --json
python3 run_sandbox.py --scenario semantic_trap_antiloop --visit-penalty 0.50

# 4. Esportare la traccia JSONL passo-passo (inclusi known_nodes, blocked_edges, guard_status e utility)
python3 run_sandbox.py --scenario semantic_trap_antiloop --strategy visit_penalty \
  --trace-out outputs/trap_guarded.jsonl
```

## 6. Limiti di verifica e letture correlate \{#references}

:::caution[Avvertenza sui confini ingegneristici]
Questa sandbox astrae deliberatamente la percezione geometrica, la deriva odometrica, la dinamica di collisione e il rumore di inferenza VLM a vocabolario aperto, per consolidare a basso costo la **logica di ripianificazione topologica e della macchina a stati anti-ciclo**. Prima della messa in esercizio su un robot reale in interni occorre comunque integrare: SLAM continuo / evitamento locale degli ostacoli con Nav2, ri-verifica semantica ravvicinata a doppia vista, gate su età dei fotogrammi con timestamp originale e residuo di localizzazione, nonché un circuito fisico di arresto di emergenza / STO indipendente dallo stack software.
:::

- [Capitolo principale: Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) ([§3.1 Grafi di scena semantici e formula di frontiera](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#scene-graphs-frontier) · [§5 Matrice delle modalità di guasto](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes))
- [Modelli fondazionali VLA e VLN in streaming per la navigazione incarnata: NaVILA, Uni-NaVid, StreamVLN e InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) (si confronti [Modalità di guasto a lungo orizzonte e fallback deterministico di sicurezza](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models#long-horizon-failures-and-fallbacks))
- [Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
- [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- Involucri deterministici e sandbox nello stesso stile presenti nel sito: [Quaddle Capitolo 9: Architettura Harness incarnata](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)
