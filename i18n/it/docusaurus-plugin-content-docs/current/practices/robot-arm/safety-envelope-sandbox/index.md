---
title: "Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi"
sidebar_label: "Sandbox inviluppo di sicurezza fisico"
sidebar_position: 3
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox didattica dell'inviluppo di sicurezza fisico per robot collaborativi (intuizione ISO/TS 15066) nella sola libreria standard di Python 3: energia/forza/pressione d'urto a due corpi e confronto con lo schiacciamento, conversione dell'inerzia riflessa, distanza di separazione protettiva SSM con inversione in forma chiusa della velocità, simulazione deterministica di frenata a 100 Hz, blocco E-stop esente da throttling e 16 unit test."
---

# Sandbox su inviluppo di sicurezza fisico ed energia d'urto per robot collaborativi

In [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) abbiamo derivato sistematicamente l'equazione della distanza di separazione protettiva SSM nel quadro collaborativo, le formule per la forza di picco da collisione massa-molla a due corpi, la conversione dell'inerzia riflessa del rotore e la temporizzazione di STO / SS1 cablate e freni anticaduta a mancanza di tensione. Tuttavia, limitarsi a leggere formule e tabelle non basta a fornire un'intuizione ingegneristica immediata su quattro domande concrete:

1. **Perché uno schiacciamento è molto più pericoloso di un urto con rimbalzo libero?** A parità di braccio leggero da `4 kg`, quando una parte del corpo umano resta bloccata contro un banco rigido ($m_H \to \infty$), di quanto si amplificano rispettivamente la massa ridotta, l'energia cinetica d'urto e la forza di picco?
2. **Perché la forza di contatto totale può essere sotto il budget massimo ma causare comunque lesioni gravi?** Quando l'area effettiva di contatto si restringe dai `20 cm²` di una guaina arrotondata ai `2 cm²` di uno spigolo vivo, in che modo la pressione di picco supera per prima la soglia?
3. **Se l'età del fotogramma percettivo sale di soli `0.25 s`, quanto margine di sicurezza viene eroso?** Perché, al superamento dell'età massima consentita o alla ricezione di un timestamp mancante/`NaN`, il controllore di sicurezza deve attivare immediatamente il blocco E-stop in modalità `fail-closed`?
4. **Quando la decelerazione di frenata si degrada o un arresto di emergenza capita nella finestra di throttling, come difende il sistema la propria linea di sicurezza?** Perché la conferma di ripristino deve imporre un controllo rigoroso `operator_ack is True` e riportare il sistema esclusivamente allo stato di attesa a velocità nulla?

Per rispondere concretamente, questa guida pratica mette a disposizione in [`codes/practices/robot-arm/safety-envelope-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/safety-envelope-sandbox) una sandbox didattica dell'inviluppo di sicurezza fisico e dell'energia d'urto per robot collaborativi scritta nella **sola libreria standard di Python 3** (zero dipendenze di terze parti, senza GPU, NumPy, MuJoCo o ROS 2), completa di 6 scenari fondamentali, scansioni di sensibilità sui parametri e sull'inerzia riflessa e 16 test unitari deterministici in `unittest` (incluso l'audit AST per la sola libreria standard e il divieto di esecuzione dinamica).

:::danger[Avviso didattico e confini di copyright/conformità]
- **Vietato l'uso come strumento di certificazione**: questa sandbox ha esclusivamente scopo di **intuizione didattica e verifica tramite unit test** e **non può in alcun modo sostituire** un PLC di sicurezza certificato, circuiti di sicurezza funzionale STO / SS1 cablati, misure fisiche di collisione con dinamometro biomeccanico né valutazioni formali di conformità ISO.
- **Nessuna tabella di limiti dell'Appendice A della ISO/TS 15066**: né questa sandbox né questo tutorial **riproducono, incorporano o inventano** i valori numerici protetti da copyright della tabella dei limiti di forza/pressione sui 29 distretti corporei umani dell'Appendice A della ISO/TS 15066:2016 (o delle clausole corrispondenti della ISO 10218-2:2025). Parametri quali `force_limit_n = 100.0 N`, `pressure_limit_pa = 250_000.0 Pa`, `effective_area_m2 = 2.0e-3 m²` (e il confronto a spigolo vivo `2.0e-4 m²`) sono tutti **parametri esemplificativi sintetici esplicitamente dichiarati a scopo didattico** (con budget di forza e parametri di collisione/SSM allineati al [Capitolo 2 hardware §2.3](/docs/foundations/hardware/physical-safety-and-fault-trees#python-teaching-example)).
- **Dichiarazione onesta sul perimetro di verifica**: tutti gli unit test e i valori numerici degli scenari riportati nel testo provengono direttamente dall'esecuzione locale reale in **Python 3.14.5** (sola CPU); la sandbox adotta un proxy didattico 1D a contatto puntuale tra corpi rigidi, senza matrice completa d'inerzia nello spazio operativo $M(q)$, smorzamento viscoelastico dei tessuti o identificazione del rumore di sensori reali.
:::

## 1. Posizionamento della sandbox e architettura dei moduli \{#architecture}

Seguendo il paradigma nella sola libreria standard a zero dipendenze già adottato nel repository per [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) e [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox), la sandbox separa nettamente «**modelli analitici di sicurezza → anello chiuso di monitoraggio deterministico a 100 Hz → CLI di scenari e scansioni → unit test con audit AST**»:

```mermaid
flowchart TB
    CMD["Comando di moto superiore v_cmd<br/>(con finestra di throttling non-arresto)"] --> GATE["Monitor di sicurezza: anello chiuso a 100 Hz (simulator.py)"]
    SENS["Distanza uomo-robot ed età fotogramma frame_age_s"] --> GATE
    ESTOP["Bypass E-stop esente da throttling estop_request"] --> LATCH["Latch E-stop ESTOP_LATCHED<br/>(ripristino rigoroso operator_ack is True verso SAFE_IDLE)"]

    GATE --> AGE{"Età fotogramma finita, non negativa e <= 0.25 s?"}
    AGE -->|"No (mancante/NaN/Inf/scaduta)"| LATCH
    AGE -->|"Sì"| SSM["Distanza SSM S_p e inversione chiusa v_ssm_cap"]
    SSM --> PFL["Modello d'urto PFL v_pfl_cap<br/>(doppio vincolo forza e pressione)"]
    PFL --> LIM["Clamping velocità bersaglio e monitor inviluppo decelerazione"]
    SSM -->|"sep <= S_p (mantenuto fino a fermo)"| BRK["Esecuzione frenata controllata / d'emergenza"]
    LATCH --> BRK
    LIM --> BRK
    BRK --> DEC{"Decelerazione reale >= 5.0 m/s^2?"}
    DEC -->|"No (degrado / violazione)"| LATCH
    DEC -->|"Sì"| KIN["Aggiornamento cinematico 1D e picchi al primo contatto"]
    KIN --> LOG["Esportazione JSONL per singolo tick e riepilogo"]
```

| File sorgente | Responsabilità principale | Funzioni / classi chiave |
| :--- | :--- | :--- |
| `models.py` | Validazione rigorosa dei numeri finiti (esclude `bool`, `NaN`, `Inf` illeciti e valori negativi illeciti), massa ridotta, rigidezza in serie, massa equivalente da inerzia riflessa, valutazione d'impatto (forza + pressione), distanza SSM e inversione in forma chiusa, verifica dell'inviluppo di decelerazione e diagnosi di caduta da ritardo del freno | `require_finite_number`, `reduced_mass`, `series_stiffness`, `effective_rotational_mass`, `evaluate_impact`, `compute_ssm_distance`, `ssm_max_robot_speed`, `check_braking_envelope`, `diagnose_brake_drop` |
| `simulator.py` | Simulatore deterministico 1D di avvicinamento uomo-robot e frenata a `100 Hz` (`dt_s = 0.01 s`); include throttling dei comandi non di arresto (`0.05 s`), bypass E-stop esente da throttling, chiusura `fail-closed` sull'età del fotogramma, mantenimento con isteresi SSM fino a fermo, latch su violazione dell'inviluppo di decelerazione, ripristino rigoroso `operator_ack is True` verso `SAFE_IDLE` ed esportazione JSONL | `RobotSafetyConfig`, `SimTick`, `SimSummary`, `SafetyEnvelopeSimulator`, `write_trace_jsonl` |
| `run_sandbox.py` | CLI di riproduzione immediata per 6 scenari di sicurezza e 3 serie di scansioni di sensibilità/inerzia riflessa, con supporto a `--experiment`, `--json` e `--trace-out` | `run_nominal_cruise`, `run_overspeed_collision`, `run_clamping_vs_transient`, `run_stale_frame_margin`, `run_estop_braking`, `run_decel_fault`, `run_sensitivity` |
| `tests/test_safety_envelope.py` | 16 unit test deterministici in `unittest`: audit AST per sola libreria standard e divieto di `eval`/`exec`/`compile`/`__import__`, allineamento voce per voce agli esempi del Capitolo 2 hardware §2.3, errore dell'inversione `< 1e-12`, superamento anticipato della pressione, esaurimento età fotogramma e blocco E-stop, determinismo bit-a-bit ed esportazione CLI | `TestPureStdlibAndSecurity`, `TestInputValidation`, `TestPhysicsModels`, `TestSimulatorScenarios`, `TestDeterminismAndCLI` |

### 1.1 Ripartizione delle responsabilità con le sandbox sorelle \{#sandbox-comparison}

| Progetto sandbox | Frequenza e gradi di libertà | Focus di sicurezza principale | Verifica conferma `reset_estop` |
| :--- | :---: | :--- | :--- |
| [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox) | `20 Hz` cinematica pick-and-place 3D da tavolo | Contratti JSON-RPC 2.0 MCP, registro di idempotenza, isolamento `UNKNOWN_STATE` e auto-ripristino con Policy Graph | `bool(...)` (già segnalato nella [nota sui confini §4.1](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix)) |
| [`rekep-constraint-sandbox`](/docs/practices/robot-arm/rekep-constraint-sandbox) | Ottimizzazione di traiettoria 2D $\mathrm{SE}(2)$ | Attacco rigido, aggiramento ostacoli anti-tunneling con LM smorzato, rifiuto dei conflitti e monitoraggio con backtracking limitato | Sblocco con osservazione finita esplicita in `clear_fault_latch()` |
| **Questa sandbox `safety-envelope-sandbox`** | **`100 Hz` avvicinamento/frenata 1D e inviluppi analitici** | **Distanza SSM e inversione in forma chiusa, forza/pressione d'urto a due corpi e schiacciamento, inerzia riflessa, violazione decelerazione e caduta da ritardo freno** | **Rigorosa `operator_ack is True`** (respinge `1` / `"true"` e altri valori truthy); dopo l'arresto entra solo in `SAFE_IDLE` |
| [`cbf-safety-filter-sandbox`](/docs/practices/robot-arm/cbf-safety-filter-sandbox) | `100 Hz` punto materiale 2D a livello di velocità con CBF-QP | Invarianza in avanti per dischi + bordi scatola, deriva opzionale e saturazione dell'attuatore, risoluzione KKT esatta 2D, rilevamento stallo simmetrico e `fail-closed` su inammissibilità reale | Rigorosa `operator_ack is True` e tutte le barriere $h_i(x) \ge 0$ |

## 2. Modelli matematici fondamentali e inversione in forma chiusa \{#math-models}

Questa sandbox si collega direttamente alle quattro equazioni fondamentali del [Capitolo 2 hardware](/docs/foundations/hardware/physical-safety-and-fault-trees) (etichette `eq:safety-ssm-distance`, `eq:safety-reduced-mass`, `eq:safety-impact-force` ed `eq:safety-eff-mass-inertia`), completandole lato codice con il **doppio vincolo forza/pressione**, l'**inversione in forma chiusa della velocità SSM priva di errori di cancellazione** e la **diagnosi di caduta libera da ritardo del freno**.

### 2.1 Energia di collisione a due corpi, doppio vincolo di pressione e degenerazione da schiacciamento \{#impact-and-pressure}

Dati la massa effettiva del robot lungo la normale al contatto $m_R > 0$, la massa equivalente del distretto corporeo umano $m_H \in (0, +\infty]$ e la rigidezza di contatto equivalente in serie $k$ (calcolata da $1/k = 1/k_H + 1/k_R$, ponendo $k_R = +\infty$ per guscio rigido):

$$
\begin{equation}\label{eq:ses-impact-pressure}
\mu = \begin{cases}
\dfrac{m_R\,m_H}{m_R + m_H}, & m_H < +\infty \text{ (urto libero transitorio)} \\[8pt]
m_R, & m_H = +\infty \text{ (schiacciamento quasi-statico)}
\end{cases},
\qquad
F_{\max} = v_{\text{rel}}\sqrt{\mu\,k},
\qquad
p_{\max} = \frac{F_{\max}}{A_{\text{eff}}}
\end{equation}
$$

Quando sono attivi contemporaneamente il limite didattico di forza $F_{\text{limit}}$ e il limite didattico di pressione $p_{\text{limit}}$, la velocità relativa massima ammissibile è governata dal vincolo **più restrittivo** tra i due (`limiting_factor` viene marcato come `"force"`, `"pressure"` o `"tie"`):

$$
\begin{equation}\label{eq:ses-v-rel-max}
v_{\text{rel,max}} = \min\!\left(\frac{F_{\text{limit}}}{\sqrt{\mu\,k}},\;\frac{p_{\text{limit}}\,A_{\text{eff}}}{\sqrt{\mu\,k}}\right)
\end{equation}
$$

Nei primi millisecondi di un impatto ad alta banda, prima che la rigidezza d'impedenza software possa reagire, l'inerzia riflessa del rotore articolare $J_{\text{ref}} = N^2 J_m$ si trasforma direttamente tramite il braccio di leva $r$ nella massa equivalente al punto di contatto $m_{R,\text{rot}} = (J_{\text{link}} + N^2 J_m) / r^2$.

### 2.2 Distanza di separazione protettiva SSM e inversione in forma chiusa priva di cancellazione numerica \{#ssm-closed-form-inverse}

Detto $T_{\text{eff}} = T_r + a_{\text{frame}}$ il tempo di reazione effettivo conservativo che somma l'età del fotogramma percettivo (`frame_age_s` deve essere un numero reale finito non negativo e $\le 0.25\text{ s}$, altrimenti scatta subito il blocco E-stop `fail-closed`), la distanza di separazione protettiva SSM soddisfa:

$$
\begin{equation}\label{eq:ses-ssm-forward}
S_p(v_r, a_{\text{frame}})
= \underbrace{v_h\!\left(T_{\text{eff}} + \frac{v_r}{a_{\text{dec}}}\right)}_{S_h}
+ \underbrace{v_r\,T_{\text{eff}}}_{S_r}
+ \underbrace{\frac{v_r^2}{2\,a_{\text{dec}}}}_{S_s}
+ C + Z_d + Z_r
\end{equation}
$$

Posto il margine statico a riposo $S_0 = v_h T_{\text{eff}} + C + Z_d + Z_r$, la distanza netta residua disponibile per il moto del robot $d_{\text{avail}} = S_{\text{sep}} - S_0$ e la quantità ausiliaria $b = a_{\text{dec}} T_{\text{eff}} + v_h \ge 0$, quando $d_{\text{avail}} \le 0$ `ssm_max_robot_speed()` restituisce rigorosamente `0.0`; altrimenti adotta la forma razionalizzata al numeratore per ricavare la radice positiva, eliminando del tutto la cancellazione in virgola mobile quando $2 a_{\text{dec}} d_{\text{avail}} \ll b^2$:

$$
\begin{equation}\label{eq:ses-ssm-inverse}
v_{r,\max}
= \sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} - b
= \frac{2\,a_{\text{dec}}\,d_{\text{avail}}}{\sqrt{b^2 + 2\,a_{\text{dec}}\,d_{\text{avail}}} + b}
\end{equation}
$$

Si noti che quando $v_h = C = Z_d = Z_r = 0$, l'eq. $\eqref{eq:ses-ssm-inverse}$ si riduce esattamente all'[equazione di limitazione di velocità con distanza di frenata della sandbox RUA MCP](/docs/practices/robot-arm/rua-mcp-sandbox#braking-and-ramp): i due filoni del tutorial risultano così matematicamente unificati.

### 2.3 Inviluppo di decelerazione in frenata e diagnosi di caduta libera da ritardo del freno \{#braking-and-drop}

- **Inviluppo di decelerazione al singolo tick**: durante la frenata attiva da E-stop o arresto protettivo SSM, a ogni tick si calcola la decelerazione misurata $a_{\text{meas}} = (v_{k-1} - v_k) / \Delta t$; se il robot non è ancora fermo ($v_k > 0$) e $a_{\text{meas}} + 10^{-9} < a_{\min}$, viene rilevata immediatamente una violazione dell'inviluppo di decelerazione e bloccato lo stato `DECEL_ENVELOPE_VIOLATION` (continuando la decelerazione con il valore fisico degradato reale, senza mai «falsificare via software una forza frenante maggiore tramite l'allarme»).
- **Ritardo di chiusura del freno su assi non autobloccanti**: per assi verticali non autobloccanti come viti a ricircolo di sfere o QDD a basso rapporto di riduzione, se si attiva prima la STO e si attende il ritardo di chiusura del freno elettromagnetico $t_{\text{lag}}$, la velocità e l'altezza di caduta libera valgono $v_{\text{drop}} = g\,t_{\text{lag}}$ e $h_{\text{drop}} = \frac{1}{2} g\,t_{\text{lag}}^2$ (con l'esempio didattico predefinito $t_{\text{lag}} = 40\text{ ms}$ e $g = 9.81\text{ m/s}^2$ si ottengono $h_{\text{drop}} = 7.85\text{ mm}$ e $v_{\text{drop}} = 0.392\text{ m/s}$), a indicare che sugli assi gravitazionali verticali va privilegiato **SS1** (Stop Cat 1).

## 3. Risultati sperimentali verificati (sola CPU) \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente in questa sessione all'interno di `codes/practices/robot-arm/safety-envelope-sandbox/` utilizzando **Python 3.14.5** (sola CPU, zero dipendenze di terze parti).

### 3.1 Test unitari deterministici (16 su 16 superati) \{#unit-tests}

Output reale testuale di `python3 -m unittest discover -s tests -v`:

```text
test_bitwise_determinism_and_cli_exports (test_safety_envelope.TestDeterminismAndCLI.test_bitwise_determinism_and_cli_exports) ... ok
test_rejects_bool_nan_inf_and_invalid_negatives (test_safety_envelope.TestInputValidation.test_rejects_bool_nan_inf_and_invalid_negatives) ... ok
test_braking_envelope_and_brake_drop_kinematics (test_safety_envelope.TestPhysicsModels.test_braking_envelope_and_brake_drop_kinematics) ... ok
test_clamping_vs_transient_and_padding_lever (test_safety_envelope.TestPhysicsModels.test_clamping_vs_transient_and_padding_lever) ... ok
test_hardware_ch2_section23_impact_cases_match (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_impact_cases_match) ... ok
test_hardware_ch2_section23_reflected_inertia_and_ssm (test_safety_envelope.TestPhysicsModels.test_hardware_ch2_section23_reflected_inertia_and_ssm) ... ok
test_pressure_exceeded_before_force_when_area_shrinks (test_safety_envelope.TestPhysicsModels.test_pressure_exceeded_before_force_when_area_shrinks) ... ok
test_ssm_closed_form_inverse_round_trip (test_safety_envelope.TestPhysicsModels.test_ssm_closed_form_inverse_round_trip) ... ok
test_zero_third_party_dependencies_and_no_dynamic_exec (test_safety_envelope.TestPureStdlibAndSecurity.test_zero_third_party_dependencies_and_no_dynamic_exec) ... ok
test_clamping_vs_transient_scenario (test_safety_envelope.TestSimulatorScenarios.test_clamping_vs_transient_scenario) ... ok
test_decel_fault_detected_and_stopping_distance (test_safety_envelope.TestSimulatorScenarios.test_decel_fault_detected_and_stopping_distance) ... ok
test_estop_unthrottled_latch_and_strict_operator_ack (test_safety_envelope.TestSimulatorScenarios.test_estop_unthrottled_latch_and_strict_operator_ack) ... ok
test_nominal_cruise_safe_and_clean (test_safety_envelope.TestSimulatorScenarios.test_nominal_cruise_safe_and_clean) ... ok
test_overspeed_collision_unprotected_vs_pfl_vs_protected (test_safety_envelope.TestSimulatorScenarios.test_overspeed_collision_unprotected_vs_pfl_vs_protected) ... ok
test_sensitivity_sweeps_monotonic (test_safety_envelope.TestSimulatorScenarios.test_sensitivity_sweeps_monotonic) ... ok
test_stale_frame_margin_and_missing_fail_closed (test_safety_envelope.TestSimulatorScenarios.test_stale_frame_margin_and_missing_fail_closed) ... ok

----------------------------------------------------------------------
Ran 16 tests in 0.194s

OK
```

### 3.2 Output misurato delle sei classi di scenari e delle scansioni di sensibilità \{#cli-results}

Standard output reale testuale di `python3 run_sandbox.py --experiment all`:

```text
=== Safety Envelope Sandbox (Python 3.14.5, stdlib only) ===
Note: Educational teaching sandbox only: does NOT reproduce ISO/TS 15066 Annex A limit tables and CANNOT replace certified safety PLCs, biomechanical dynamometer measurements, or formal ISO compliance assessment.

[nominal_cruise] ticks=200 min_sep=1.116m max_sp=0.378m estop=False impact=False decel_faults=0
[overspeed_collision:unprotected] impact=True v_imp=0.800m/s F_max=198.5N p_max=99.2kPa f_exc=True p_exc=False min_sep=0.000m
[overspeed_collision:pfl_only] impact=True v_imp=0.403m/s F_max=100.0N p_max=50.0kPa f_exc=False p_exc=False min_sep=0.000m
[overspeed_collision:ssm_and_pfl] impact=False v_imp=0.000m/s F_max=0.0N p_max=0.0kPa f_exc=False p_exc=False min_sep=0.282m
[clamping:A_light_free_rigid] mR=4.0 mH=2.5 mu=1.538 k=40000.0 Ek=0.192J F=124.0N p=62.0kPa v_max=0.403m/s limit=force safe=False
[clamping:B_light_clamping_rigid] mR=4.0 mH=inf mu=4.000 k=40000.0 Ek=0.500J F=200.0N p=100.0kPa v_max=0.250m/s limit=force safe=False
[clamping:C_heavy_free_rigid] mR=10.0 mH=2.5 mu=2.000 k=40000.0 Ek=0.250J F=141.4N p=70.7kPa v_max=0.354m/s limit=force safe=False
[clamping:D_heavy_free_padded] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=34.0kPa v_max=0.736m/s limit=force safe=True
[clamping:E_heavy_free_padded_sharp_edge] mR=10.0 mH=2.5 mu=2.000 k=9230.8 Ek=0.250J F=67.9N p=339.7kPa v_max=0.368m/s limit=pressure safe=False
[stale_frame_margin] age=0.00s->Sp=0.518m | age=0.10s->Sp=0.738m | age=0.20s->Sp=0.958m | age=0.25s->Sp=1.068m
                     stale_faults=50 estop=True reason=FRAME_STALE final_v=0.000m/s
[estop_braking] tick=51 reset_moving=False latched_after_invalid=True valid_reset=True post_state=SAFE_IDLE post_v=0.000m/s brake_lag=40ms drop=7.85mm v_drop=0.392m/s hint=SS1
[decel_fault:nominal_decel] brake_dist=0.064m decel_faults=0 estop=False reason=none
[decel_fault:degraded_decel] brake_dist=0.213m decel_faults=53 estop=True reason=DECEL_ENVELOPE_VIOLATION
             stopping_distance_ratio=3.33x
[sensitivity:inertia] N=6->m_rot=0.0144kg N=100->m_rot=4.0000kg ratio=277.78x
[sensitivity:padding] kR=5000->F=47.1N(vmax=1.061) | kR=12000->F=67.9N(vmax=0.736) | kR=40000->F=100.0N(vmax=0.500) | kR=inf->F=141.4N(vmax=0.354)
[sensitivity:ssm_Tr]  Tr=0.05s->Sp=0.510m | Tr=0.10s->Sp=0.630m | Tr=0.20s->Sp=0.870m | Tr=0.35s->Sp=1.230m | Tr=0.50s->Sp=1.590m
```

### 3.3 Sintesi delle principali evidenze ingegneristiche \{#key-takeaways}

| Scenario / Scansione | Confronto chiave misurato | Implicazione fisica e di sicurezza ingegneristica |
| :--- | :--- | :--- |
| **`overspeed_collision`** | Senza protezione urto a `0.800 m/s` con `198.5 N` (oltre limite); solo PFL limita a `0.403 m/s` con `100.0 N`; SSM + PFL combinati mantengono `min_sep = 0.282 m` a contatto zero | La PFL limita l'energia del contatto nel caso peggiore, mentre il SSM elimina i contatti indesiderati: i due meccanismi sono complementari, non alternativi |
| **`clamping_vs_transient`** | A–D verificano voce per voce il Capitolo 2 hardware §2.3 (`124.0 / 200.0 / 141.4 / 67.9 N`); E mantiene `F = 67.9 N < 100 N` ma ridurre l'area di `10×` porta la pressione a **`339.7 kPa > 250 kPa`** | **La pressione supera spesso la soglia prima della forza totale**: anche adottando uno strato morbido ammortizzante, occorre raccordare gli spigoli ed eliminare teste di vite o bordi vivi esposti |
| **`stale_frame_margin`** | A `v_r = 0.60 m/s`, il passaggio dell'età del fotogramma da `0.00 s` a `0.25 s` fa espandere $S_p$ da `0.518 m` a **`1.068 m`** (oltre il doppio); salendo a `0.30 s` scatta subito il blocco `FRAME_STALE` fino all'arresto | L'aumento dell'età del fotogramma divora direttamente la distanza di sicurezza; valori mancanti, `NaN`/`Inf`, negativi, `bool` o scaduti devono sempre chiudersi `fail-closed` |
| **`estop_braking`** | Dopo che il tick `50` (`t = 0.50 s`) accetta un comando regolare, al tick `51` (appena `0.01 s` dopo, pienamente nella finestra di throttling di `0.05 s`) il bypass E-stop blocca subito lo stato; il reset in movimento è respinto; `False`/`0`/`1`/`"true"`/`"false"`/`None`/`[True]` sono tutti respinti; solo a fermo `operator_ack is True` entra in `SAFE_IDLE` (`0.000 m/s`); un ritardo del freno di `40 ms` produce una caduta libera di **`7.85 mm`** | L'E-stop deve bypassare il throttling e bloccarsi con latch; controlli di tipo rigorosi impediscono riarmi accidentali da valori truthy non booleani; gli assi verticali non autobloccanti devono privilegiare **SS1** |
| **`decel_fault`** | A `5.0 m/s²` nominali lo spazio di frenata è **`0.064 m`** (zero violazioni); degradando a `1.5 m/s²` lo spazio si allunga a **`0.213 m`** (**`3.33×`**), attivando `53` violazioni e bloccando `DECEL_ENVELOPE_VIOLATION` | Non si può dare per scontato che il motore fornisca sempre la decelerazione nominale: durante la frenata occorre monitorare continuamente l'inviluppo di decelerazione reale |
| **`sensitivity`** | `N=6` vs `N=100` producono una massa riflessa equivalente di `0.0144 kg` vs `4.0000 kg` (**`277.78×`**); aumentando $T_r$ da `0.05 s` a `0.50 s`, $S_p$ cresce linearmente fino a `1.590 m` (pendenza $v_h + v_r = 2.40\text{ m/s}$) | Corrisponde all'intuizione quantitativa degli [esercizi 1–2 del Capitolo 2 hardware §6.3](/docs/foundations/hardware/physical-safety-and-fault-trees#exercises); confrontando QDD e riduttori armonici occorre verificare sempre anche il valore reale di $J_m$ |

## 4. Riproduzione con un comando ed esportazione delle tracce JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/safety-envelope-sandbox

# 1. Esegui tutti i 16 test unitari deterministici (incluso audit AST per sola libreria standard e divieto di esecuzione dinamica)
python3 -m unittest discover -s tests -v

# 2. Esegui tutte le 6 classi di scenari e le 3 serie di scansioni di sensibilità
python3 run_sandbox.py --experiment all

# 3. Esporta opzionalmente in JSON strutturato (comodo per asserzioni CI o grafici)
python3 run_sandbox.py --experiment clamping_vs_transient --json
python3 run_sandbox.py --experiment stale_frame_margin --json
python3 run_sandbox.py --experiment sensitivity --json

# 4. Esporta la traccia JSONL completa con tutti i record per singolo tick di simulazione
python3 run_sandbox.py --experiment all --trace-out outputs/safety_trace.jsonl
```

## 5. Letture correlate e passi successivi \{#references}

- [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) (fonte teorica principale: evoluzione delle norme, esempi numerici §2.3, doppia catena STO / SS1, FTA e scheda di accettazione su hardware reale in cinque fasi)
- [RUA Capitolo 8: Allineamento alla sicurezza, barriere anti-jailbreak e funzioni barriera di controllo](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) (raccordo di difesa in profondità dall'allineamento semantico e dalle barriere LTL anti-jailbreak fino al filtraggio di sicurezza continuo CBF-QP / HOCBF)
- [Sandbox di filtraggio di sicurezza CBF-QP in tempo reale](/docs/practices/robot-arm/cbf-safety-filter-sandbox) (12 unit test su sola CPU per verificare invarianza in avanti 2D con dischi/scatola, stallo simmetrico a punto di sella e frenata `fail-closed` su inammissibilità da deriva/saturazione)
- [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (25 unit test su sola CPU per verificare contratti MCP JSON-RPC 2.0, limitazione con distanza di frenata e auto-ripristino da `UNKNOWN_STATE`)
- [Sandbox di ottimizzazione a vincoli relazionali sui punti chiave 2D in stile ReKep](/docs/practices/robot-arm/rekep-constraint-sandbox) (11 unit test su sola CPU per verificare attacco rigido $\mathrm{SE}(2)$, evitamento ostacoli anti-tunneling e monitoraggio con backtracking limitato)
- [Serie bracci robotici](/docs/practices/robot-arm/placeholder)
