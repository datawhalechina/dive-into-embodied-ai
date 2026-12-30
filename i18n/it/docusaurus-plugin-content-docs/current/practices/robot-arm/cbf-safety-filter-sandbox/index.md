---
title: "Sandbox di filtraggio di sicurezza CBF-QP in tempo reale"
sidebar_label: "Sandbox filtro di sicurezza CBF-QP"
sidebar_position: 4
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox didattica di filtraggio di sicurezza CBF-QP in tempo reale per punto materiale 2D nella sola libreria standard di Python 3: ostacoli a disco e bordi della scatola dello spazio di lavoro, deriva opzionale e saturazione dell'attuatore, proiezione in forma chiusa a singolo vincolo e risoluzione KKT esatta 2D a insieme attivo / enumerazione di vertici, rilevamento dello stallo simmetrico a punto di sella con due ostacoli, frenata fail-closed su inammissibilità reale e 12 unit test deterministici."
---

# Sandbox di filtraggio di sicurezza CBF-QP in tempo reale

In [RUA Capitolo 8: Allineamento alla sicurezza, barriere anti-jailbreak e funzioni barriera di controllo](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails), abbiamo derivato dalla condizione della derivata di Lie per una funzione barriera di controllo (CBF) del primo ordine il filtro di sicurezza CBF-QP a norma minima, la CBF di ordine superiore (HOCBF) di grado relativo 2 e il contratto wrapper `fail-closed`. Tuttavia, prima di collegare concretamente un filtro di sicurezza a un robot reale, le sole equazioni a tempo continuo lasciano ancora aperte cinque domande ingegneristiche concrete:

1. **Perché la sola saturazione sulla velocità nominale attraversa l'ostacolo, mentre una CBF-QP del primo ordine riesce a «aggirarlo con la modifica minima»?** A parità di geometria e legge di controllo nominale verso il bersaglio, in che modo si preserva passo dopo passo l'**invarianza in avanti** (*Forward Invariance*) dell'insieme di superlivello sicuro $h(x) \ge 0$?
2. **Qual è esattamente la soluzione ottima di una piccola CBF-QP 2D multivincolo?** Qual è il legame preciso tra la proiezione euclidea in forma chiusa su singolo semispazio, l'intersezione `2×2` di Cramer tra coppie di vincoli e il criterio deterministico di spareggio?
3. **Come incide il parametro $\alpha$ di classe $\mathcal{K}$ su aggressività e margine di sicurezza?** Perché un $\alpha$ più piccolo interviene prima mantenendo una distanza di sicurezza maggiore, mentre un $\alpha$ troppo grande sotto passo discreto di Eulero spinge la traiettoria rasente al bordo imponendo sterzate più brusche?
4. **Perché una CBF-QP locale priva di memoria può «bloccarsi legittimamente» davanti a un corridoio simmetrico formato da due ostacoli?** Come distinguere con precisione lo stallo locale (deadlock) a punto di sella simmetrico da una normale convergenza a riposo o da una reale inammissibilità del QP senza violazioni né arresti anomali?
5. **In quali condizioni la CBF-QP restituisce realmente `infeasible`** (invece di essere sempre soddisfatta da `u = (0, 0)`)? In presenza di una velocità di deriva / disturbo esterna $d$ combinata con la saturazione in ampiezza dell'attuatore, oppure quando lo stato iniziale ha già leggermente oltrepassato il bordo ($h(x) < 0$), perché è obbligatorio eseguire la frenata d'emergenza `fail-closed` a zero con blocco (latch) e non lasciar mai passare il comando silenziosamente?

Per rispondere concretamente, questa guida pratica mette a disposizione in [`codes/practices/robot-arm/cbf-safety-filter-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/cbf-safety-filter-sandbox) una sandbox didattica di filtraggio di sicurezza CBF-QP in tempo reale per punto materiale 2D scritta nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, senza GPU, NumPy, SciPy, OSQP o JAX), corredata da 5 esperimenti fondamentali, esportazione JSONL per singolo tick in UTF-8 e 12 unit test deterministici in `unittest` (incluso l'audit AST per la sola libreria standard e il divieto di esecuzione dinamica).

:::danger[Avviso didattico e confini di applicabilità]
- **Vietato l'uso come sistema di sicurezza certificato**: questa sandbox ha esclusivamente scopo di **intuizione didattica e verifica tramite unit test deterministici** e **non può in alcun modo sostituire** un controllore di sicurezza certificato, un PLC di sicurezza, circuiti di sicurezza funzionale cablati STO / SS1, una valutazione formale dei rischi ISO 10218-1/2:2025 né implementazioni ad alta dimensione di **Funzioni barriera di controllo nello spazio operativo (OSCBF)** che modellano la matrice d'inerzia di corpi rigidi e dinamiche di grado relativo 2.
- **Dichiarazione sui parametri sintetici didattici**: tutti i raggi degli ostacoli a disco, i margini di sicurezza, i bordi dello spazio di lavoro, la velocità di deriva $d$, il guadagno $\alpha$ di classe $\mathcal{K}$ e i limiti dell'attuatore presenti nel codice sono **parametri esemplificativi sintetici esplicitamente dichiarati a scopo didattico** (non parametri tarati su un robot fisico specifico).
- **Confine sulla deriva fisica**: nell'esperimento ad anello chiuso con deriva `infeasible_saturation`, una volta attivato il blocco `fail-closed` lato software, il filtro emette `u_safe = (0.0, 0.0)` e arresta l'avanzamento della simulazione; in un sistema fisico reale, tuttavia, azzerare il comando software di velocità **non può annullare automaticamente una forza di deriva fisica esterna o la gravità**, pertanto deve sempre subentrare un freno meccanico normalmente chiuso o l'hardware STO / SS1.
- **Dichiarazione onesta sul perimetro di verifica**: tutti gli unit test e i valori numerici degli scenari riportati nel testo provengono direttamente dall'esecuzione locale reale in **Python 3.14.5** (sola CPU); il modello rappresenta un punto materiale 2D con interfaccia di velocità del primo ordine ($\dot{x} = d + u$), privo di dinamica multicorpo rigida, rumore percettivo o ritardo del primo ordine degli attuatori.
:::

## 1. Posizionamento della sandbox e architettura del filtro \{#architecture}

Seguendo il paradigma di validazione rigorosa dei numeri finiti e audit AST già adottato in [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox), la sandbox è disaccoppiata in quattro livelli: «**barriere geometriche e risoluzione esatta 2D del QP → simulazione ad anello chiuso in Eulero esplicito a 100 Hz con monitoraggio di stallo e latch → CLI di riproduzione immediata → unit test con audit AST**»:

```mermaid
flowchart TB
    GOAL["Punto bersaglio x_goal e guadagno proporzionale kp<br/>Controllo nominale u_nom = kp * (x_goal - x)"] --> VAL{"Validazione rigorosa ingressi<br/>Vettori 2D finiti, alpha > 0?"}
    OBS["Ostacoli a disco h_i(x) e scatola 4 lati<br/>Deriva opzionale d e scatola attuatore U"] --> VAL
    VAL -->|"No (bool/NaN/Inf/lunghezza errata)"| FC["Arresto fail-closed<br/>Restituisce u_safe = (0, 0) e attiva latch"]
    VAL -->|"Sì"| BAR{"Tutte le barriere h_i(x) >= 0?"}
    BAR -->|"No (violazione iniziale o penetrazione)"| FC
    BAR -->|"Sì"| LIN["Costruzione vincoli affini CBF e attuatore<br/>a_i^T u >= b_i normalizzati per ||a_i||"]
    LIN --> QP["Risolutore esatto 2D a insieme attivo / enumerazione di vertici KKT<br/>0 vincoli · proiezione 1 bordo · intersezione 2 non paralleli"]
    QP --> FEAS{"Esiste soluzione ammissibile finita di lunghezza 2?"}
    FEAS -->|"No (conflitto deriva-saturazione / insieme vuoto)"| FC
    FEAS -->|"Sì"| OUT["Emissione u_safe a norma minima<br/>(SAFE_NOMINAL / SAFE_FILTERED)"]
    OUT --> EUL["Passo di Eulero in avanti x_{k+1} = x_k + dt * (d + u_safe)<br/>Rilevamento stallo simmetrico a punto di sella"]
    FC --> STOP["Latch FAIL_CLOSED_LATCHED<br/>Reset solo con operator_ack is True e h >= 0"]
    EUL --> LOG["Esportazione traccia JSONL per tick e statistiche"]
```

| File sorgente | Responsabilità principale | Funzioni / classi chiave |
| :--- | :--- | :--- |
| `models.py` | Validazione rigorosa di numeri finiti e vettori 2D (respinge `bool`, `NaN`, `Inf`, stringhe e lunghezze errate), barriere a disco e scatola a 4 lati, termine di deriva $d$, proiezione in forma chiusa a singolo vincolo, risoluzione KKT esatta 2D normalizzata a insieme attivo / enumerazione di vertici e wrapper `fail-closed` di alto livello | `require_finite_number`, `require_vec2`, `validate_control_output`, `CircleObstacle`, `WorkspaceBox2D`, `ActuatorBox2D`, `solve_single_cbf_qp`, `solve_multi_cbf_qp`, `filter_cbf_qp` |
| `simulator.py` | Simulatore deterministico 2D ad anello chiuso in Eulero esplicito a `dt_s = 0.01 s` (`100 Hz`); include controllo nominale proporzionale, confronto con/senza CBF, rilevatore di stallo simmetrico a punto di sella, latch `fail-closed` con reset rigoroso `operator_ack is True` ed esportazione JSONL in UTF-8 | `CBFSimConfig`, `SimTick`, `SimSummary`, `CBFPointMassSimulator`, `write_trace_jsonl` |
| `run_sandbox.py` | CLI di riproduzione immediata per 5 scenari principali e scansione parametrica, con supporto a `--experiment`, `--json` e `--trace-out` | `run_unfiltered_collision`, `run_single_cbf`, `run_multi_obstacle_deadlock`, `run_alpha_sweep`, `run_infeasible_saturation` |
| `tests/test_cbf_safety_filter.py` | 12 unit test deterministici in `unittest` (audit AST per sola libreria standard e divieto di esecuzione dinamica, coerenza `<1e-12` tra forma chiusa e risolutore multivincolo, spareggio su vertici $2\times 2$ di Cramer, identità di invarianza discreta di Eulero, stallo e latch su inammissibilità, determinismo bit-a-bit ed esportazione CLI) | `TestPureStdlibAndSecurity`, `TestInputValidationAndFailClosed`, `TestQPSolverMath`, `TestSimulatorScenarios`, `TestDeterminismAndCLI` |

### 1.1 Ripartizione complementare con le sandbox di sicurezza del repository \{#sandbox-comparison}

| Progetto sandbox | Oggetto modellato e frequenza | Invarianti di sicurezza principali | Raccordo con questa sandbox |
| :--- | :---: | :--- | :--- |
| [`safety-envelope-sandbox`](/docs/practices/robot-arm/safety-envelope-sandbox) | `100 Hz` avvicinamento/frenata 1D uomo-robot e inviluppi analitici | Distanza di separazione protettiva SSM, forza/pressione d'urto PFL, scadenza età fotogramma e latch su violazione decelerazione | Stabilisce «quanto grandi devono essere i budget di velocità/distanza ed energia»; questa sandbox risolve «come proiettare tick per tick un vettore di controllo 2D dato un insieme sicuro geometrico» |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` pick-and-place 3D da tavolo con contratti MCP | Contratti di strumenti JSON-RPC, registro di idempotenza, E-stop esente da throttling e isolamento `UNKNOWN_STATE` | Gestisce le chiamate di strumenti dell'agente superiore e l'isolamento a runtime; questa sandbox corrisponde allo strato L3 di filtraggio continuo in [RUA Capitolo 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#defense-in-depth-architecture) |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | Ottimizzazione vincolata di percorso 2D $\mathrm{SE}(2)$ | Attacco rigido, pianificazione anti-tunneling con LM smorzato, rifiuto a quattro stati dei conflitti e backtracking limitato | Orientata alla risoluzione geometrica di traiettorie offline o per fasi; questa sandbox effettua il filtraggio di velocità a norma minima online tick per tick |
| **Questa sandbox `cbf-safety-filter-sandbox`** | **`100 Hz` punto materiale 2D a livello di velocità con CBF-QP** | **Invarianza in avanti per dischi a distanza quadratica + bordi scatola, `fail-closed` su inammissibilità con deriva/saturazione, rilevamento stallo simmetrico** | **Traduce la teoria CBF-QP continua di [RUA Capitolo 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) in codice verificabile a zero dipendenze** |

## 2. Intuizione fisica e derivazione matematica \{#math-derivation}

Per evitare conflitti con le etichette `eq:cbf-*` di [RUA Capitolo 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails), tutte le equazioni di questa sezione adottano le etichette globalmente univoche `eq:cbf-sf-*`.

### 2.1 Dinamica del punto materiale 2D con deriva e saturazione dell'attuatore \{#dynamics-and-barriers}

Si consideri il modello cinematico a tempo continuo di controllo in velocità del primo ordine per il punto di riferimento terminale nello spazio di lavoro, dove $x = [x_1, x_2]^\top \in \mathbb{R}^2$ è la posizione planare, $u = [u_x, u_y]^\top \in \mathcal{U}$ è il comando di velocità soggetto a saturazione in ampiezza su scatola e $d = [d_x, d_y]^\top \in \mathbb{R}^2$ è un disturbo costante opzionale di velocità di deriva (ad esempio il trascinamento di un nastro trasportatore o un bias non compensato):

$$
\begin{equation}\label{eq:cbf-sf-dynamics}
\dot{x} = d + u,
\qquad
u \in \mathcal{U} = [u_{x,\min},\, u_{x,\max}] \times [u_{y,\min},\, u_{y,\max}]
\end{equation}
$$

La sandbox costruisce simultaneamente due classi di funzioni barriera lisce (l'insieme di superlivello $h_i(x) \ge 0$ definisce l'insieme sicuro):

$$
\begin{equation}\label{eq:cbf-sf-barriers}
\begin{aligned}
h_i^{\text{obs}}(x) &= \|x - c_i\|_2^2 - (R_i + m_i)^2, & \nabla h_i^{\text{obs}}(x) &= 2(x - c_i), \\
h_{\text{left}}(x) &= x_1 - x_{\min}, & \nabla h_{\text{left}} &= [+1,\, 0]^\top, \\
h_{\text{right}}(x) &= x_{\max} - x_1, & \nabla h_{\text{right}} &= [-1,\, 0]^\top, \\
h_{\text{bottom}}(x) &= x_2 - y_{\min}, & \nabla h_{\text{bottom}} &= [0,\, +1]^\top, \\
h_{\text{top}}(x) &= y_{\max} - x_2, & \nabla h_{\text{top}} &= [0,\, -1]^\top
\end{aligned}
\end{equation}
$$

Qui si adotta intenzionalmente la forma con **distanza al quadrato** anziché $\|x - c_i\|_2 - (R_i + m_i)$: la prima è ovunque differenziabile $C^\infty$ con gradiente lineare polinomiale, eliminando la singolarità della radice quadrata al centro del disco; inoltre, come dimostrato nel §2.3 seguente, sotto integrazione in Eulero in avanti introduce automaticamente un termine conservativo di curvatura non negativo.

Applicando lungo la eq. $\eqref{eq:cbf-sf-dynamics}$ la condizione CBF del primo ordine $\dot{h}_i + \alpha h_i \ge 0$ per un parametro lineare $\alpha > 0$ di classe $\mathcal{K}$, si ottiene il vincolo affine a semispazio sul controllo $u$ nella forma $a_i^\top u \ge b_i$:

$$
\begin{equation}\label{eq:cbf-sf-halfspace}
\underbrace{\nabla h_i(x)^\top}_{a_i^\top}\,u
\;\ge\;
\underbrace{-\alpha\,h_i(x) - \nabla h_i(x)^\top d}_{b_i}
\end{equation}
$$

### 2.2 Proiezione in forma chiusa a singolo vincolo e risolutore esatto 2D a insieme attivo \{#qp-solvers}

In presenza di un solo vincolo a semispazio $a^\top u \ge b$ ($\|a\|_2 > 0$) senza ulteriori vincoli sugli attuatori, il problema a norma minima $\min_u \frac{1}{2}\|u - u_{\text{nom}}\|_2^2$ ammette una proiezione euclidea esatta in forma chiusa (`solve_single_cbf_qp`):

$$
\begin{equation}\label{eq:cbf-sf-single-qp}
u^* = \begin{cases}
u_{\text{nom}}, & a^\top u_{\text{nom}} \ge b \\[6pt]
u_{\text{nom}} + \dfrac{b - a^\top u_{\text{nom}}}{\|a\|_2^2}\,a, & a^\top u_{\text{nom}} < b
\end{cases}
\end{equation}
$$

Quando sono presenti congiuntamente ostacoli a disco, i quattro bordi della scatola dello spazio di lavoro e i quattro limiti della scatola dell'attuatore, si risolve il seguente programma quadratico 2D strettamente convesso (`solve_multi_cbf_qp`):

$$
\begin{equation}\label{eq:cbf-sf-multi-qp}
u^* = \arg\min_{u \in \mathbb{R}^2}\; \frac{1}{2}\,\|u - u_{\text{nom}}\|_2^2
\qquad \text{s.t.}\qquad
\hat{a}_k^\top u \ge \hat{b}_k, \quad k = 1, \dots, M
\end{equation}
$$

Ogni vincolo non nullo viene preventivamente normalizzato rispetto alla norma della normale: $\hat{a}_k = a_k / \|a_k\|_2$, $\hat{b}_k = b_k / \|a_k\|_2$. Ciò elimina la disparità di scala tra il gradiente quadratico dei dischi (proporzionale alla distanza dal centro) e le normali unitarie della scatola, rende omogenea in unità di velocità (`m/s`) la tolleranza di ammissibilità `feas_tol`, e fa sì che il determinante di due vettori $\det = \hat{a}_{i,x}\hat{a}_{j,y} - \hat{a}_{i,y}\hat{a}_{j,x} = \sin\theta_{ij}$ rappresenti direttamente il seno dell'angolo compreso.

Per le condizioni KKT di un QP 2D strettamente convesso, il rango lineare dei vincoli attivi nella soluzione ottima globale $u^*$ può assumere esclusivamente valore `0`, `1` o `2`:

- **Rango 0** (zero vincoli attivi): se $u_{\text{nom}}$ soddisfa già tutti i vincoli normalizzati, viene restituito direttamente `SAFE_NOMINAL`;
- **Rango 1** (proiezione su un singolo bordo): si proietta ortogonalmente $u_{\text{nom}}$ su ciascun bordo $\hat{a}_i^\top u = \hat{b}_i$ tramite l'eq. $\eqref{eq:cbf-sf-single-qp}$, conservando i candidati che soddisfano tutti i vincoli;
- **Rango 2** (intersezione di due bordi non paralleli): per ogni coppia di vincoli $(i, j)$ con $|\det| > \text{det\_tol}$, si calcola l'intersezione esatta tramite la regola di Cramer $2 \times 2$:

$$
u_x = \frac{\hat{b}_i \hat{a}_{j,y} - \hat{a}_{i,y} \hat{b}_j}{\det},
\qquad
u_y = \frac{\hat{a}_{i,x} \hat{b}_j - \hat{b}_i \hat{a}_{j,x}}{\det}
$$

Tra tutti i candidati che soddisfano l'intero insieme di vincoli e possiedono componenti finite, viene scelto quello che minimizza $\|u - u_{\text{nom}}\|_2^2$, applicando lo spareggio deterministico su `(cost_bucket, len(seed_idx), sorted_names, u_x, u_y)` e calcolando il residuo di stazionarietà KKT $\|(u^* - u_{\text{nom}}) - \sum_{r}\lambda_r \hat{a}_r\|_2$ ($\lambda_r \ge 0$). In caso di ingressi illeciti, qualsiasi $h_i(x) < 0$ iniziale, insieme ammissibile vuoto oppure uscita non finita o di lunghezza diversa da 2, il filtro esegue **sempre la chiusura `fail-closed` restituendo `u_safe = (0.0, 0.0)`**.

### 2.3 Condizione discreta di invarianza in avanti con Eulero esplicito \{#discrete-euler}

Il teorema classico delle CBF a tempo continuo presuppone un aggiornamento continuo dell'ingresso. In un anello di controllo digitale a passo fisso $\Delta t$ (integrazione di Eulero in avanti $x_{k+1} = x_k + \Delta t\,(d + u_k)$), occorre verificare esplicitamente la ricorrenza discreta per entrambe le classi di barriere:

1. **Bordi lineari della scatola dello spazio di lavoro** (gradiente costante $n$): in assenza di termini del secondo ordine, se $h(x_k) \ge 0$ ed è soddisfatta l'eq. $\eqref{eq:cbf-sf-halfspace}$, allora:

$$
\begin{equation}\label{eq:cbf-sf-euler-box}
h(x_{k+1}) = h(x_k) + \Delta t\,n^\top(d + u_k) \;\ge\; (1 - \alpha\,\Delta t)\,h(x_k)
\end{equation}
$$

Pertanto l'invarianza in avanti discreta richiede $\alpha\,\Delta t \le 1$. Se $\alpha\,\Delta t > 1$, anche rispettando a ogni tick la disuguaglianza CBF continua, un singolo passo discreto di Eulero può scavalcare direttamente il bordo della parete.

2. **Complementare di ostacoli a disco con distanza al quadrato** (barriera quadratica convessa): sviluppando esattamente $h_i(x_k + \Delta t\,v_k)$ (con $v_k = d + u_k$), si ricava:

$$
\begin{equation}\label{eq:cbf-sf-euler-disk}
h_i(x_{k+1})
= h_i(x_k) + \Delta t\,\nabla h_i(x_k)^\top v_k + \Delta t^2\,\|v_k\|_2^2
\;\ge\; (1 - \alpha\,\Delta t)\,h_i(x_k) + \Delta t^2\,\|v_k\|_2^2
\end{equation}
$$

In assenza di deriva ($d = 0$), il termine aggiuntivo $+\Delta t^2\,\|u_k\|_2^2 \ge 0$ costituisce un **termine conservativo di curvatura** strettamente non negativo: poiché il complementare del disco è convesso verso l'esterno, un piccolo passo lungo la tangente allontana ulteriormente dal centro. Purché $\alpha\,\Delta t \le 1$ e il QP sia ammissibile, l'eq. $\eqref{eq:cbf-sf-euler-disk}$ garantisce in aritmetica esatta $h_i(x_{k+1}) \ge 0$. Occorre invece prestare cautela al fatto che una **distanza con segno non quadratica** $\|x - c_i\|_2 - R_{\text{eff}}$, i **bordi concavi** (come confinare il punto all'interno di un disco) e i **sistemi con età dei fotogrammi percettivi o ritardi di attuazione** non godono di questo margine gratuito e richiedono comunque un'espansione geometrica conservativa.

### 2.4 Analisi dei meccanismi fisici di stallo e inammissibilità reale \{#deadlock-and-infeasibility}

- **Stallo simmetrico a punto di sella con due ostacoli** (ammissibile ma bloccato): disponendo simmetricamente rispetto all'asse $x$ due ostacoli a disco i cui raggi espansi si sovrappongono in `(0.8, ±0.35)` ($R=0.25, m=0.12 \implies R_{\text{eff}}=0.37$), quando il punto materiale si avvicina lungo $y=0$ al punto d'intersezione dei bordi $(0.8 - \sqrt{0.37^2 - 0.35^2},\, 0) = (0.68,\, 0.0)$, i vettori spostamento valgono $x - c_i = (-0.12, \mp 0.35)$; in base all'eq. $\eqref{eq:cbf-sf-barriers}$, le vere normali del gradiente dei vincoli a distanza quadratica sono $\nabla h_i(x) = 2(x - c_i) = (-0.24, \mp 0.70)$ e la loro somma all'intersezione impone $-0.48\,u_x \ge 0 \implies u_x \le 0$. A fronte di un comando nominale positivo $u_{\text{nom}} = (+v, 0)$, l'unica soluzione ammissibile ottima coincide esattamente con il vertice $u^* = (0, 0)$. Mentre $h_i(t)$ tende asintoticamente a $0$ rispettando il limite inferiore $h_i(t) \ge h_i(0)e^{-\alpha t}$, il robot si arresta legittimamente in sicurezza a `0.9200 m` dal bersaglio. Il risolutore mantiene `feasible = True` per tutto il tempo con zero collisioni, ma non raggiunge mai l'obiettivo: è il limite strutturale classico delle CBF-QP locali senza memoria, che nella pratica richiede un pianificatore globale sovraordinato o una strategia di rottura della simmetria.
- **Inammissibilità rigorosa dovuta a deriva + saturazione** (nessuna soluzione, `fail-closed` obbligatorio): quando $d = 0$, purché $h_i \ge 0$, il termine noto dell'eq. $\eqref{eq:cbf-sf-halfspace}$ è $-\alpha h_i \le 0$ e $u = (0, 0)$ è sempre ammissibile, rendendo difficile osservare una reale inammissibilità del QP. Introducendo una deriva verso destra $d = (0.60, 0.0)\text{ m/s}$, una parete destra $x_{\max} = 1.0\text{ m}$, guadagno $\alpha = 2.0$ e limiti dell'attuatore $u_x \in [-0.40, +0.40]\text{ m/s}$, il vincolo CBF della parete destra si riscrive come:

$$
-u_x \ge -2.0\,h_{\text{right}} + 0.60
\;\iff\;
u_x \le 2.0\,h_{\text{right}} - 0.60
$$

Quando $h_{\text{right}} < (0.60 - 0.40)/2.0 = 0.10\text{ m}$ (cioè $x_1 > 0.90\text{ m}$), la velocità di arretramento verso sinistra richiesta dalla CBF supera la velocità negativa massima erogabile dall'attuatore (`-0.40 m/s`): l'insieme ammissibile diventa rigorosamente vuoto. Persino quando il robot si trova ancora all'interno dell'insieme sicuro (ad esempio `x = (0.95, 0.0)` con `h_right = 0.05 > 0`), il filtro deve restituire immediatamente `FAIL_CLOSED_INFEASIBLE` e `u_safe = (0.0, 0.0)` attivando il latch di arresto.

## 3. Risultati sperimentali verificati (sola CPU) \{#experiments}

Tutti gli output seguenti sono stati eseguiti realmente in questa sessione all'interno di `codes/practices/robot-arm/cbf-safety-filter-sandbox/` utilizzando **Python 3.14.5** (sola CPU, zero dipendenze di terze parti) e trascritti testualmente.

### 3.1 Test unitari deterministici (12 su 12 superati) \{#unit-tests}

Output reale testuale di `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_cbf_safety_filter.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths (test_cbf_safety_filter.TestInputValidationAndFailClosed.test_rejects_bool_nan_inf_negative_alpha_and_bad_lengths) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_cbf_safety_filter.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_discrete_euler_invariance_identity (test_cbf_safety_filter.TestQPSolverMath.test_discrete_euler_invariance_identity) ... ok
test_multi_constraint_vertex_cramer_and_deterministic_tie_break (test_cbf_safety_filter.TestQPSolverMath.test_multi_constraint_vertex_cramer_and_deterministic_tie_break) ... ok
test_single_cbf_closed_form_matches_multi_solver (test_cbf_safety_filter.TestQPSolverMath.test_single_cbf_closed_form_matches_multi_solver) ... ok
test_zero_constraints_and_actuator_clipping (test_cbf_safety_filter.TestQPSolverMath.test_zero_constraints_and_actuator_clipping) ... ok
test_alpha_sweep_monotonic_conservatism (test_cbf_safety_filter.TestSimulatorScenarios.test_alpha_sweep_monotonic_conservatism) ... ok
test_infeasible_drift_saturation_and_out_of_bounds_fail_closed (test_cbf_safety_filter.TestSimulatorScenarios.test_infeasible_drift_saturation_and_out_of_bounds_fail_closed) ... ok
test_multi_obstacle_symmetric_deadlock_detected (test_cbf_safety_filter.TestSimulatorScenarios.test_multi_obstacle_symmetric_deadlock_detected) ... ok
test_reset_requires_strict_bool_and_safe_state (test_cbf_safety_filter.TestSimulatorScenarios.test_reset_requires_strict_bool_and_safe_state) ... ok
test_unfiltered_collision_vs_single_cbf_invariance (test_cbf_safety_filter.TestSimulatorScenarios.test_unfiltered_collision_vs_single_cbf_invariance) ... ok

----------------------------------------------------------------------
Ran 12 tests in 1.551s

OK
```

### 3.2 Output misurato dei cinque scenari e della scansione di sensibilità \{#cli-results}

Standard output reale testuale di `python3 run_sandbox.py --experiment all`:

```text
=== CBF-QP Safety Filter Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: 2D point-mass velocity-level CBF-QP filter. CANNOT replace certified safety controllers, hardware STO/SS1 circuits, ISO 10218-1/2:2025 risk assessment, or full-dynamics high-DOF OSCBF implementations.

[unfiltered_collision] ticks=400 min_h=-0.0864 min_clr=-0.2400m collision=True goal_reached=True final_dist=0.0065m
[single_cbf] ticks=400 alpha=2.0 alpha*dt=0.020 min_h=0.0436 min_clr=0.0656m collision=False goal_reached=True goal_tick=308 int_ticks=129 fail_closed=0
[multi_obstacle_deadlock] min_h=0.0000 collision=False goal_reached=False deadlock=True tick=449 reason=symmetric_cbf_saddle final_x=(0.6800,0.0000) dist=0.9200m active=[obs_lower,obs_upper]
[alpha_sweep] a=0.5->tick0=0(h0=0.5536,min_h=0.1559,int=331,goal_t=431) | a=1.0->tick0=0(h0=0.5536,min_h=0.1171,int=158,goal_t=334) | a=2.0->tick0=0(h0=0.5536,min_h=0.0436,int=129,goal_t=308) | a=5.0->tick0=25(h0=0.2161,min_h=0.0044,int=87,goal_t=291) | a=10.0->tick0=39(h0=0.0817,min_h=0.0011,int=72,goal_t=290)
[infeasible:drift_sat] status=FAIL_CLOSED_INFEASIBLE h_right=0.0500 feasible=False u_safe=(0.0,0.0) reason=empty_feasible_set
[infeasible:init_oob]  status=FAIL_CLOSED_BARRIER_VIOLATED h_right=-0.0200 feasible=False u_safe=(0.0,0.0) reason=initial_barrier_violated:box_x_max
[infeasible:closed_lp] latched=True first_tick=55 min_h=0.0988 final_x=(0.9012,0.0000) halted=True reason=FAIL_CLOSED_INFEASIBLE:empty_feasible_set
```

### 3.3 Sintesi delle principali evidenze sperimentali \{#key-takeaways}

| Scenario sperimentale | Risultato chiave misurato | Implicazione ingegneristica |
| :--- | :--- | :--- |
| **`unfiltered_collision`** | Solo clipping dell'attuatore senza filtro CBF: `min_h = -0.0864`, distanza minima netta **`-0.2400 m`** (penetrazione diretta del disco), `collision = True` | La sola saturazione della velocità non preserva l'invarianza dell'insieme sicuro nello spazio |
| **`single_cbf`** | CBF attiva (`alpha = 2.0`, `alpha*dt = 0.020 <= 1`): `min_h = 0.0436`, distanza minima netta **`0.0656 m`**, zero collisioni, zero blocchi e arrivo al bersaglio al tick `308` | La proiezione a norma minima aggira fluidamente l'ostacolo lungo la tangente, conciliando sicurezza e avanzamento del compito |
| **`multi_obstacle_deadlock`** | Coppia di ostacoli simmetrici sovrapposti: `min_h = 0.0000` (zero penetrazione), al tick `449` rileva `symmetric_cbf_saddle` arrestandosi in `(0.6800, 0.0000)` (a `0.9200 m` dal bersaglio), con `obs_lower` e `obs_upper` entrambi attivi | Una CBF-QP locale garantisce «niente urti» ma non «raggiungimento certo del goal»; va affiancata a pianificazione globale o rottura della simmetria |
| **`alpha_sweep`** | Aumentando `alpha` da `0.5` a `10.0`: `min_h` decresce in modo strettamente monotono (`0.1559 → 0.0011`), i tick di intervento calano rigorosamente (`331 → 72`) e il tick di arrivo anticipa (`431 → 290`); `alpha = 0.5 / 1.0 / 2.0` intervengono già a `tick=0` (`h0 = 0.5536`), mentre `alpha = 5.0 / 10.0` ritardano al tick `25 / 39` | Conferma l'intuizione di [`AlphaAdj` in RUA Capitolo 8](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails#alphaadj): un `alpha` piccolo è più precoce e conservativo, un `alpha` grande è più aderente all'ostacolo e aggressivo; rispettare comunque il limite superiore `alpha*dt <= 1` |
| **`infeasible_saturation`** | Il conflitto a singolo passo con deriva a `h_right = 0.0500 > 0` restituisce `FAIL_CLOSED_INFEASIBLE` e `(0.0, 0.0)`; l'uscita lieve iniziale `h_right = -0.0200` restituisce `FAIL_CLOSED_BARRIER_VIOLATED`; la deriva ad anello chiuso al tick `55`, superata la soglia teorica `x = 0.90` (`final_x = 0.9012`, `min_h = 0.0988`), attiva subito il latch e azzera l'uscita | Deriva + saturazione dell'attuatore generano un QP realmente inammissibile **all'interno dell'insieme sicuro**; non si deve mascherare un «pass» con variabili di slack non monitorate, bensì chiudere `fail-closed` e passare la mano alla frenata hardware |

## 4. Riproduzione con un comando ed esportazione delle tracce JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/cbf-safety-filter-sandbox

# 1. Esegui tutti i 12 test unitari deterministici (incluso audit AST per sola libreria standard e divieto di esecuzione dinamica)
python3 -m unittest discover -s tests -v

# 2. Esegui tutti i 5 scenari e la scansione di sensibilità
python3 run_sandbox.py --experiment all

# 3. Esporta opzionalmente in JSON strutturato (comodo per asserzioni CI o grafici)
python3 run_sandbox.py --experiment single_cbf --json
python3 run_sandbox.py --experiment multi_obstacle_deadlock --json
python3 run_sandbox.py --experiment alpha_sweep --json
python3 run_sandbox.py --experiment infeasible_saturation --json

# 4. Esporta la traccia JSONL completa con tutti i record per singolo tick di simulazione
python3 run_sandbox.py --experiment all --trace-out outputs/cbf_trace.jsonl
```

## 5. Letture correlate e passi successivi \{#references}

- [RUA Capitolo 8: Allineamento alla sicurezza, barriere anti-jailbreak e funzioni barriera di controllo](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) (fonte teorica principale: CBF del primo ordine, CBF-QP con slack, HOCBF di grado relativo 2, `OSCBF / CBFpy`, `VLSA / AEGIS` e `AlphaAdj`)
- [Controllori Capitolo 9: Stack ingegneristico di controllo ottimo e pianificazione del moto (Pinocchio / Crocoddyl / cuRobo)](/docs/foundations/controllers/optimal-control-and-motion-gen-stack#internal-links) (passaggio dal punto materiale 2D allo stack dinamico ad alta dimensione con matrice d'inerzia di corpi rigidi $M(q)$ e campi di distanza)
- [Hardware Capitolo 2: Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees#cross-links-and-refs) (definizione netta dei confini di responsabilità tra CBF software e STO / SS1 cablati, ISO 13849-1 Cat 3 / PL d e ISO 10218-1/2:2025)
- [Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi](/docs/practices/robot-arm/safety-envelope-sandbox) (16 unit test su sola CPU: distanza di separazione protettiva SSM, forza/pressione d'urto e schiacciamento, inviluppo di decelerazione e caduta libera da ritardo del freno)
- [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (25 unit test su sola CPU: contratti di strumenti MCP, limitazione con distanza di frenata e isolamento `UNKNOWN_STATE`)
- [Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D in stile ReKep](/docs/practices/robot-arm/rekep-constraint-sandbox) (11 unit test su sola CPU: attacco rigido $\mathrm{SE}(2)$, aggiramento ostacoli anti-tunneling con LM smorzato e monitoraggio con backtracking limitato)
- [Serie bracci robotici](/docs/practices/robot-arm/placeholder)
