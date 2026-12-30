---
title: "Sandbox di simulazione di equilibrio anti-spinta LIPM + Capture Point"
sidebar_label: "Sandbox equilibrio LIPM"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Sandbox di simulazione 2D LIPM + Capture Point per l'equilibrio anti-spinta basata esclusivamente sulla libreria standard di Python 3: propagazione analitica esatta ZOH rispetto a RK4, controllore anti-disturbo a tre livelli (caviglia / anca CMP limitato / passo di recupero multiplo), soglia di instabilità di Hopf da latenza delle osservazioni, criterio circolare del cono di attrito statico ed esperimenti riproducibili."
---

import LipmBalancePlayground from '@site/src/components/docs/practices/LipmBalancePlayground';

# Sandbox di simulazione di equilibrio anti-spinta LIPM + Capture Point

Nel capitolo precedente, [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point), abbiamo derivato il **Modello a pendolo inverso lineare (LIPM)** ad altezza costante, il **Capture Point istantaneo (ICP / Componente divergente del moto, DCM)** e il **Punto di momento centroidale (CMP)**, confrontando poi le ricette di addestramento RL anti-spinta di MicroDuck, Flamingo e Unitree G1 presenti nel repository. Tuttavia, limitarsi alle formule rischia di far passare in secondo piano quattro confini ingegneristici che decidono il successo o il fallimento sull'hardware reale:

1. **Di quanto restringe effettivamente il margine posteriore un piede asimmetrico?** (Ad esempio, in MicroDuck il tallone dista appena `20 mm` dietro l'asse della caviglia.)
2. **Quali sono esattamente le soglie critiche in forma chiusa per la strategia CMP con momento angolare limitato e per la cattura multi-passo a falcata finita, e il controllore ad anello chiuso riesce ad aderirvi?**
3. **A parità di latenza delle osservazioni (ad esempio `80 ms`), perché un bipede miniaturizzato entra direttamente in oscillazione divergente e cade molto prima di un umanoide a scala reale?**
4. **Quando il coefficiente di attrito del suolo $\mu$ diminuisce, in quale istante la forza orizzontale di recupero comandata dal controllore buca per la prima volta il disco del cono di attrito statico?**

Per rispondere a queste domande, questo laboratorio pratico mette a disposizione in [`codes/practices/humanoid/lipm-capture-point-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/humanoid/lipm-capture-point-sandbox) una sandbox di simulazione 2D LIPM + Capture Point **scritta interamente nella libreria standard di Python 3 (zero dipendenze di terze parti, senza GPU, MuJoCo o NumPy)**, corredata da 12 test unitari deterministici `unittest` e 5 gruppi di esperimenti riproducibili.

:::note[Confini di validazione e dichiarazione sulle fonti dei parametri]
Questa sandbox esegue una **simulazione 2D puramente su CPU del LIPM a massa concentrata e altezza costante**, pensata esclusivamente per verificare in modo intuitivo il disaccoppiamento ICP/DCM, i confini di recupero caviglia / anca CMP / passo multiplo, la sensibilità alla latenza delle osservazioni e il vincolo del cono di attrito statico; **non può sostituire** la dinamica di contatto multicorpo (come MuJoCo o Isaac Lab), i vincoli di coppia articolare a scala reale e la saturazione dei motori, la calibrazione IMU/encoder su robot reale né la valutazione di politiche RL.

Tra i parametri preimpostati, soltanto **`g1_scale.z_c = 0.78 m`**, **`microduck_scale.z_c = 0.115 m`** (citati da [Equilibrio dinamico bipede e controllo anti-disturbo §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)) e **`microduck_scale.foot_x_min = -0.020 m`** (tratto dal commento alla riga 858 di `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` secondo cui il tallone si trova `20 mm` dietro l'asse della caviglia) provengono da documentazione e codice sorgente del repository; massa nominale, lunghezza della punta, larghezza del piede, budget di momento angolare, ampiezza del passo, durata della fase di oscillazione e coefficiente di attrito sono invece **parametri esemplificativi idealizzati (non valori misurati su CAD o robot reali)**.
:::

## 1. Collocazione della sandbox e architettura dei moduli \{#architecture}

Seguendo la convenzione piatta e priva di dipendenze esterne adottata da `rua-mcp-sandbox` nel repository, la sandbox è composta da 4 moduli principali e 1 suite di test deterministici:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>CLI matrice scenari / bisezione / latenza / energia / cono di attrito"]
    SIM["simulation.py<br/>PushEvent + coda FIFO latenza osservazioni + trace JSONL"]
    CTRL["controller.py<br/>Caviglia -> anca CMP limitato -> passo multiplo + soglie chiuse"]
    CORE["lipm.py<br/>ZOH esatto / RK4 / DCM / CMP / fulcro effettivo / cono di attrito"]
    TEST["tests/test_lipm_sandbox.py<br/>12 unittest deterministici senza dipendenze"]

    CLI --> SIM
    CLI --> CTRL
    CLI --> CORE
    SIM -->|"Stato LipmState ritardato"| CTRL
    CTRL -->|"CoP + L_dot + CMP + punto d'appoggio"| SIM
    SIM -->|"Avanzamento fisico reale e verifica GRF"| CORE
    CTRL --> CORE
    TEST -.->|"Asserzioni di regressione"| CLI
    TEST -.->|"Asserzioni di regressione"| SIM
```

| File | Responsabilità principale | Interfacce chiave |
| :--- | :--- | :--- |
| `lipm.py` | LIPM 2D disaccoppiato ad altezza costante, integrazione ZOH e RK4, DCM/CMP, fulcro effettivo per forze esterne, energia orbitale, criterio circolare del cono di attrito statico e preset a doppia scala | `RobotParams`, `LipmState`, `step_zoh`, `step_rk4`, `check_friction_cone`, `orbital_energy` |
| `controller.py` | Controllore di recupero anti-disturbo a tre livelli (caviglia / CMP con momento angolare limitato / passo di recupero multiplo con estrapolazione della durata della fase di oscillazione e `min_step_width` anti-auto-collisione) e soglie critiche in forma chiusa | `compute_control`, `compute_optimal_foot_placement`, `critical_dcm_*`, `critical_impulse_velocity` |
| `simulation.py` | Iniezione di impulsi istantanei di velocità e impulsi di forza di durata finita, coda di latenza FIFO, rilevamento di caduta/recupero, verifica del cono di attrito ed esportazione opzionale di traiettorie JSONL | `PushEvent`, `SimulationConfig`, `SimulationResult`, `run_simulation` |
| `run_sandbox.py` | Suite di esperimenti riproducibili con un comando (supporta `--experiment {matrix,bisection,delay,energy,friction,all}`, `--json`, `--trace-out`) | `bisection_critical_impulse`, `main` |
| `tests/test_lipm_sandbox.py` | Audit AST a zero dipendenze esterne, coerenza d'integrazione, conservazione DCM, equivalenza energetica, limiti asimmetrici, CMP, protezione anti-auto-collisione multi-passo, instabilità di Hopf da latenza, cono di attrito e convergenza della bisezione | `TestPureStdlib`, `TestLipmDynamics`, `TestControllersAndBounds` |

### 1.1 Parametri preimpostati e verifica delle fonti \{#presets}

Mantenendo il sistema di riferimento destrorso di [capitolo precedente §1.1](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point) ($+x$ in avanti, $+y$ a sinistra, $+z$ verticalmente verso l'alto, $g = 9.81\text{ m/s}^2$), i due preset integrati sono i seguenti:

| Parametro | `g1_scale` | `microduck_scale` | Natura della fonte |
| :--- | :---: | :---: | :--- |
| Altezza del CoM `z_c` (m) | `0.78` | `0.115` | Citato nel repository ([Equilibrio §1.2](/docs/practices/humanoid/balance-control/placeholder#lipm-capture-point)) |
| Frequenza naturale $\omega_0 = \sqrt{g / z_c}$ (rad/s) | `3.546` | `9.236` | Calcolata da `z_c` e `g = 9.81` |
| Costante di tempo di divergenza $1 / \omega_0$ (s) | `0.282` | `0.108` | Calcolata da `z_c` e `g = 9.81` |
| Limite del tallone `foot_x_min` (m) | `-0.070` | **`-0.020`** | MicroDuck tratto da `microduck_velocity_env_cfg.py:858`; valore esemplificativo per G1 |
| Limite della punta `foot_x_max` (m) | `0.130` | `0.035` | Parametro esemplificativo idealizzato |
| Semilarghezza del singolo piede `foot_y_half` (m) | `0.045` | `0.022` | Parametro esemplificativo idealizzato |
| Massa nominale `mass` (kg) | `35.0` | `0.85` | Parametro esemplificativo idealizzato |
| Limite tasso momento angolare $\dot{L}_{y,\max} / \dot{L}_{x,\max}$ (N·m) | `60.0 / 35.0` | `0.20 / 0.12` | Parametro esemplificativo idealizzato |
| Budget massimo momento angolare $L_{y,\max} / L_{x,\max}$ (N·m·s) | `12.0 / 7.0` | `0.020 / 0.012` | Parametro esemplificativo idealizzato (durata a pieno regime `0.20 s` / `0.10 s`) |
| Larghezza passo nominale / min / max (m) | `0.18 / 0.12 / 0.40` | `0.06 / 0.04 / 0.12` | Parametro esemplificativo idealizzato |
| Falcata massima avanti/indietro `max_step_length` (m) | `0.45` | `0.09` | Parametro esemplificativo idealizzato |
| Durata della fase di oscillazione `step_duration` (s) | `0.30` | `0.16` | Parametro esemplificativo idealizzato |
| Attrito statico predefinito `friction_coeff` | `0.70` | `0.70` | Parametro esemplificativo idealizzato |

### 1.2 Laboratorio interattivo online: equilibrio dinamico e recupero da spinta \{#interactive-playground}

Il laboratorio interattivo qui sotto replica nel browser in TypeScript puro (zero dipendenze fisiche esterne) i preset a doppia scala della tabella precedente insieme all'integrazione analitica esatta ZOH, al controllore anti-disturbo a tre livelli, alla coda FIFO della latenza delle osservazioni, alla latenza critica di Hopf e al criterio del disco del cono di attrito statico implementati in `lipm.py`, `controller.py` e `simulation.py`. Puoi alternare 13 scenari tipici preimpostati, regolare in tempo reale l'altezza del CoM `z_c`, l'ampiezza e l'angolo di direzione dell'impulso di spinta, la durata dell'impulso di forza costante, la falcata massima, la latenza delle osservazioni, il guadagno DCM `k_p`, il coefficiente di attrito statico e l'interruttore di interruzione per slittamento, e trascinare in modo sincronizzato il cursore temporale tra la vista in pianta 2D isotropica, il pendolo inverso sul piano sagittale e i grafici diagnostici nel tempo.

<LipmBalancePlayground />

**Confini di corrispondenza tra il proxy nel browser e il codice Python**:

- **Dinamica e criteri allineati con esattezza**: la convenzione destrorsa degli assi, i preset a doppia scala, la transizione analitica `step_zoh`, il disaccoppiamento DCM/CMP, l'iniezione della forza esterna tramite fulcro effettivo, la logica di recupero a tre livelli (inclusa la protezione anti-auto-collisione con larghezza minima del passo `min_step_width`), la coda di latenza FIFO, la latenza critica di Hopf e il disco circolare reale del cono di attrito statico coincidono con `codes/practices/humanoid/lipm-capture-point-sandbox/`.
- **Due affinamenti di leggibilità e margine**: in primo luogo, le coordinate del piede d'appoggio vengono salvate prima del cambio di supporto all'avvio del passo, evitando che la larghezza del passo osservata risulti nulla per durate di oscillazione minime (ad esempio 1 tick); in secondo luogo, nei KPI critici in forma chiusa si distingue esplicitamente tra **riferimento in appoggio monopodalico** (`foot_y_half`) e **inviluppo iniziale in appoggio bipodalico** (`w_nom / 2 + foot_y_half`), adottando un'approssimazione a raggio sul rettangolo di supporto per gli angoli di spinta obliqui.
- **Origine dei parametri e ambito di semplificazione**: soltanto `g1_scale.z_c = 0.78 m`, `microduck_scale.z_c = 0.115 m` e `microduck_scale.foot_x_min = -0.020 m` provengono da documentazione e codice sorgente del repository; massa nominale, lunghezza della punta, budget di momento angolare, falcata, durata della fase di oscillazione e coefficiente di attrito sono valori esemplificativi idealizzati. La versione nel browser non esegue il confronto con RK4, la scansione per bisezione in batch né l'esportazione su file JSONL, e non sostituisce la simulazione multicorpo con contatto di MuJoCo / Isaac Lab o i test su robot reale.

## 2. Derivazione matematica principale e soglie in forma chiusa \{#math-and-bounds}

### 2.1 Propagazione analitica esatta a mantenimento di ordine zero (ZOH) e iniezione della forza esterna tramite fulcro effettivo \{#zoh-and-pivot}

Per valori costanti qualsiasi del Centro di pressione $(p_x, p_y)$, del tasso di variazione del momento angolare centroidale $(\dot{L}_x, \dot{L}_y)$ e della forza orizzontale esterna $(F_{\text{ext},x}, F_{\text{ext},y})$, seguendo la convenzione destrorsa del segno di [capitolo precedente §2.1](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp), il Punto di momento centroidale (CMP) vale $p_{\text{cmp},x} = p_x + \dot{L}_y/(mg)$ e $p_{\text{cmp},y} = p_y - \dot{L}_x/(mg)$. Assorbendo la forza orizzontale esterna nel **fulcro effettivo (effective pivot)**:

$$
\begin{equation}\label{eq:lipm-sb-peff}
\ddot{x} = \omega_0^2\bigl(x - p_{\text{cmp},x}\bigr) + \frac{F_{\text{ext},x}}{m}
= \omega_0^2\bigl(x - p_{\text{eff},x}\bigr), \qquad
p_{\text{eff},x} = p_{\text{cmp},x} - \frac{F_{\text{ext},x}}{m\omega_0^2}
\end{equation}
$$

Quando $p_{\text{eff},x}$ resta costante lungo un singolo passo di controllo $\Delta t$, l'equazione $\eqref{eq:lipm-sb-peff}$ ammette una **propagazione analitica esatta a mantenimento di ordine zero (ZOH)** priva di errore di troncamento:

$$
\begin{equation}\label{eq:lipm-sb-zoh}
\begin{bmatrix} x_{k+1} - p_{\text{eff},x} \\ \dot{x}_{k+1} \end{bmatrix}
=
\begin{bmatrix}
\cosh(\omega_0 \Delta t) & \frac{1}{\omega_0}\sinh(\omega_0 \Delta t) \\
\omega_0\sinh(\omega_0 \Delta t) & \cosh(\omega_0 \Delta t)
\end{bmatrix}
\begin{bmatrix} x_k - p_{\text{eff},x} \\ \dot{x}_k \end{bmatrix}
\end{equation}
$$

Sul piano coronale (asse $y$) vale una transizione di stato perfettamente isomorfa. Il modulo `lipm.py` fornisce anche un integratore classico di Runge-Kutta al quarto ordine (`step_rk4`) come riferimento numerico indipendente. L'energia orbitale 2D attorno a un fulcro fisso $\mathbf{p} = (p_x, p_y)$ è definita come:

$$
\begin{equation}\label{eq:lipm-sb-energy}
E = \frac{1}{2} m \bigl(\dot{x}^2 + \dot{y}^2\bigr)
- \frac{1}{2} m \omega_0^2 \bigl((x - p_x)^2 + (y - p_y)^2\bigr)
\end{equation}
$$

In evoluzione libera $E$ si conserva rigorosamente; inoltre, quando il Capture Point istantaneo $\xi = x + \dot{x}/\omega_0$ coincide esattamente con il fulcro ($\xi_x = p_x, \xi_y = p_y$), si ha $\dot{x} = -\omega_0(x - p_x)$ e l'equazione $\eqref{eq:lipm-sb-energy}$ si annulla identicamente.

### 2.2 Soglie critiche in forma chiusa su tre livelli e instabilità di Hopf da latenza delle osservazioni \{#closed-form-bounds}

Partendo dalla posizione eretta a riposo ($x_0 = y_0 = \dot{x}_0 = \dot{y}_0 = 0$, con il centro del supporto nell'origine), un impulso istantaneo di velocità $\Delta v$ sposta inizialmente il Capture Point di $|\xi(0)| = |\Delta v| / \omega_0$. Detto $d_{\text{edge}}$ il margine del piede nella direzione considerata (ad esempio `foot_x_max` in avanti e `|foot_x_min|` all'indietro), le soglie critiche in forma chiusa di ciascuna strategia sono:

1. **Strategia di caviglia (nessun momento angolare, nessun passo)**: richiede $|\xi(0)| \le d_{\text{edge}}$, ovvero $|\Delta v_{\text{crit}}^{\text{ankle}}| = \omega_0 d_{\text{edge}}$.
2. **Strategia di anca / CMP con momento angolare limitato**: siano $\Delta p = \dot{L}_{\max}/(mg)$ l'estensione massima del fulcro virtuale e $T_L = L_{\max}/\dot{L}_{\max}$ la durata sostenibile a pieno regime. Applicando il tasso massimo di momento angolare sul bordo del piede nell'intervallo $[0, T_L]$ e imponendo che all'esaurimento del budget $t = T_L$ si abbia esattamente $\xi(T_L) = d_{\text{edge}}$, da $\xi(T_L) = d_{\text{edge}} + \Delta p + (\xi(0) - d_{\text{edge}} - \Delta p)e^{\omega_0 T_L}$ si ricava:

$$
\begin{equation}\label{eq:lipm-sb-cmp-bound}
|\xi_{\text{crit}}^{\text{CMP}}| = d_{\text{edge}} + \Delta p \bigl(1 - e^{-\omega_0 T_L}\bigr)
\end{equation}
$$

> **Nota di modellazione**: l'equazione $\eqref{eq:lipm-sb-cmp-bound}$ assume che al raggiungimento del tetto $L_{\max}$ l'accelerazione angolare si azzeri (senza imporre un impulso frenante opposto nella stessa finestra di appoggio singolo) e rappresenta quindi il limite superiore idealizzato della strategia CMP a budget limitato. Quando il DCM rientra all'interno del piede, `controller.py` utilizza il `40%` del margine residuo di CoP per scaricare dolcemente $L$ fino a zero. Inoltre, quando $\xi$ si trova all'esterno del poligono di supporto, il controllore applica una **saturazione bang-bang a pieno momento angolare** (in una prima versione, tornare troppo presto alla legge proporzionale fuori dal piede sprecava budget provocando una caduta anticipata: la discrepanza è stata individuata tramite la scansione per bisezione e corretta).

3. **Cattura ottimale in $N$ passi**: se la durata della fase di oscillazione è $T_{\text{sw}}$ e la falcata massima raggiungibile per singolo passo è $L_{\max}^{\text{step}}$, spingendo in ogni oscillazione il CoP del piede portante al bordo anteriore per massimizzare la decelerazione, la serie geometrica su $N$ passi fornisce:

$$
\begin{equation}\label{eq:lipm-sb-nstep-bound}
|\xi_{\text{crit}}^{(N)}| = d_{\text{edge}} + L_{\max}^{\text{step}} \sum_{k=1}^{N} e^{-k \omega_0 T_{\text{sw}}}
\end{equation}
$$

Passando al limite per $N \to \infty$ si ottiene la frontiera asintotica di catturabilità multi-passo:

$$
\begin{equation}\label{eq:lipm-sb-infstep-bound}
|\xi_{\text{crit}}^{(\infty)}| = d_{\text{edge}} + \frac{L_{\max}^{\text{step}}}{e^{\omega_0 T_{\text{sw}}} - 1}
\end{equation}
$$

4. **Degrado da latenza delle osservazioni e soglia di instabilità oscillatoria di Hopf**: sia $\tau_d > 0$ una latenza pura nelle osservazioni. Nella prospettiva della «reazione ottimale ad anello aperto», durante la finestra $[0, \tau_d]$ successiva alla spinta il CoP resta fermo nell'origine e il DCM diverge esponenzialmente come $e^{\omega_0 \tau_d}$; perciò il **limite superiore teorico con latenza** decade esponenzialmente:

$$
\begin{equation}\label{eq:lipm-sb-delay-bound}
|\Delta v_{\text{crit}}^{\text{delayed}}(\tau_d)| = |\Delta v_{\text{crit}}(0)|\, e^{-\omega_0 \tau_d}
\end{equation}
$$

Tuttavia, una retroazione proporzionale lineare ad anello chiuso $p = (1 + k_p)\xi(t - \tau_d)$ ha equazione caratteristica $s - \omega_0 + \omega_0(1 + k_p)e^{-s\tau_d} = 0$. Ponendo $s = j\omega$ e uguagliando parte reale e parte immaginaria si ricava la **latenza critica di Hopf per la stabilità lineare ad anello chiuso**:

$$
\begin{equation}\label{eq:lipm-sb-hopf-crit}
\omega_0 \tau_{\text{crit}}(k_p) = \frac{\arccos\!\left(\frac{1}{1 + k_p}\right)}{\sqrt{(1 + k_p)^2 - 1}}
\end{equation}
$$

Sostituendo il guadagno predefinito $k_p = 1.5$ si ottiene il valore adimensionale critico $\omega_0 \tau_{\text{crit}} \approx 0.5060$: per `g1_scale` ($\omega_0 \approx 3.546$) corrisponde a **`142.7 ms`**, mentre per `microduck_scale` ($\omega_0 \approx 9.236$) scende a soli **`54.8 ms`**. Ciò significa che con `80 ms` di latenza, anche di fronte a un disturbo nettamente inferiore alla soglia teorica $\eqref{eq:lipm-sb-delay-bound}$, la retroazione proporzionale ad alto guadagno entra in oscillazione divergente sul bipede miniaturizzato!

### 2.3 Criterio circolare del cono di attrito statico \{#friction-cone}

Sotto l'ipotesi di altezza costante, la reazione verticale vale $F_z = mg$ e le forze orizzontali di reazione al suolo sono $F_x = \frac{mg}{z_c}(x - p_{\text{cmp},x})$ e $F_y = \frac{mg}{z_c}(y - p_{\text{cmp},y})$. Il vincolo coulombiano del disco del cono di attrito statico $\sqrt{F_x^2 + F_y^2} \le \mu F_z$ equivale a una condizione puramente geometrica su disco:

$$
\begin{equation}\label{eq:lipm-sb-friction-disk}
\sqrt{\bigl(x - p_{\text{cmp},x}\bigr)^2 + \bigl(y - p_{\text{cmp},y}\bigr)^2} \le \mu z_c
\end{equation}
$$

La sandbox calcola a ogni passo il tasso di utilizzo $\eta = F_t / (\mu F_z)$, registrando per impostazione predefinita `friction_violated` e il numero di passi oltre soglia (modalità diagnostica), oppure interrompendo immediatamente la simulazione al primo slittamento quando si imposta `slip_causes_fall=True`.

## 3. Flusso di controllo e logica anti-auto-collisione bipede \{#control-flow}

```mermaid
flowchart TD
    PUSH["Iniezione esterna: impulso di velocità istantaneo o impulso di forza finito"] --> FIFO["Coda FIFO latenza osservazioni (lunghezza round(delay_s / dt))"]
    FIFO --> SW{"Il robot è in fase di oscillazione (in_swing)?"}
    SW -->|"Sì"| HOLD["Mantiene il CoP ottimale d'appoggio in oscillazione, conto alla rovescia per cambio piede"]
    SW -->|"No"| IN{"Il DCM osservato è dentro il rettangolo di supporto attuale S?"}
    IN -->|"Sì"| ANK["1. Strategia di caviglia: p_des = xi + k_p*(xi - ref) limitato a S"]
    IN -->|"No"| ESC{"Passo consentito e steps < max_steps?"}
    ESC -->|"No"| CMP["2. Se CMP attivo: L_dot bang-bang pieno fuori dal piede, poi 0 a L_max"]
    ESC -->|"Sì"| STEP["3. Passo di recupero: estrapola xi_td dopo T_sw e pianifica l'appoggio ottimale"]
    STEP --> GUARD["Saturazione su falcata massima + larghezza minima min_step_width anti-auto-collisione"]
    ANK --> UNW["Se CMP attivo e DCM nel piede, scarica L dolcemente col 40% del margine"]
    UNW --> INT["Avanzamento fisico ZOH / RK4 + controllo disco del cono di attrito"]
    CMP --> INT
    HOLD --> INT
    GUARD --> INT
```

- **Transizione da appoggio bipodalico a passo laterale/in avanti in 2D**: in modalità `stepping`, per impostazione predefinita il robot parte in appoggio bipodalico (piede sinistro in $(0, +w_{\text{nom}}/2)$, piede destro in $(0, -w_{\text{nom}}/2)$). Sotto una spinta puramente in avanti, il piede portante sceglie un lato e, regolando l'offset interno del proprio CoP durante la fase di oscillazione, guida con precisione la componente laterale $\xi_y(T_{\text{sw}})$ verso la larghezza nominale del lato opposto, evitando di «fare un passo in avanti ma cadere di lato». Quando invece l'appoggio bipodalico riceve una spinta laterale moderata (come `dv_y = 0.45 m/s`), i due piedi la assorbono tramite la strategia di caviglia senza neppure sollevare la gamba; se la spinta laterale colpisce in **appoggio monopodalico** (`g1_single_lat_step`, `dv_y = 0.55 m/s`), il robot esegue `1` passo verso l'esterno con larghezza `0.364 m >= 0.12 m` (al contrario, sollevare forzatamente il piede esterno già caricato dopo che l'appoggio bipodalico ha oltrepassato il bordo laterale lascerebbe l'appoggio al piede lontano, amplificando il ribaltamento — un vincolo fisico reale del controllo bipede verificato durante la messa a punto degli scenari).

## 4. Risultati verificati sperimentalmente (solo CPU · Python 3.14.5) \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente in questo ciclo di lavoro sotto `codes/practices/humanoid/lipm-capture-point-sandbox/`, senza dipendenze esterne e in meno di `1 s` complessivo.

### 4.1 Test unitari deterministici \{#unit-tests}

```text
test_ankle_asymmetric_forward_backward_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_ankle_asymmetric_forward_backward_boundaries) ... ok
test_bisection_converges_to_closed_form_boundaries (tests.test_lipm_sandbox.TestControllersAndBounds.test_bisection_converges_to_closed_form_boundaries) ... ok
test_cmp_bounded_budget_recovery_and_failure (tests.test_lipm_sandbox.TestControllersAndBounds.test_cmp_bounded_budget_recovery_and_failure) ... ok
test_delay_sensitivity_microduck_vs_g1 (tests.test_lipm_sandbox.TestControllersAndBounds.test_delay_sensitivity_microduck_vs_g1) ... ok
test_determinism_and_jsonl_trace_export (tests.test_lipm_sandbox.TestControllersAndBounds.test_determinism_and_jsonl_trace_export) ... ok
test_friction_cone_violation_detection (tests.test_lipm_sandbox.TestControllersAndBounds.test_friction_cone_violation_detection) ... ok
test_multistep_capture_and_min_step_width_guard (tests.test_lipm_sandbox.TestControllersAndBounds.test_multistep_capture_and_min_step_width_guard) ... ok
test_cmp_sign_convention_right_hand_rule (tests.test_lipm_sandbox.TestLipmDynamics.test_cmp_sign_convention_right_hand_rule) ... ok
test_dcm_stationary_capture_conservation (tests.test_lipm_sandbox.TestLipmDynamics.test_dcm_stationary_capture_conservation) ... ok
test_orbital_energy_and_impulse_pulse_equivalence (tests.test_lipm_sandbox.TestLipmDynamics.test_orbital_energy_and_impulse_pulse_equivalence) ... ok
test_zoh_matches_rk4_reference (tests.test_lipm_sandbox.TestLipmDynamics.test_zoh_matches_rk4_reference) ... ok
test_zero_third_party_dependencies (tests.test_lipm_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.735s

OK
```

### 4.2 Output reale della matrice degli scenari \{#exp-matrix}

Estratto direttamente da `python3 run_sandbox.py --experiment all`:

```text
=== Scenario Matrix ===
case                | robot           | mode     | recovered | fallen | reason        | steps | strategies     | max_dcm_m | max_fric_util | fric_viol | min_step_w_m
--------------------+-----------------+----------+-----------+--------+---------------+-------+----------------+-----------+---------------+-----------+-------------
g1_ankle_fwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 0.238         | False     | None        
g1_ankle_fwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.4256    | 1.184         | True      | None        
g1_ankle_bwd_ok     | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.062     | 0.128         | False     | None        
g1_ankle_bwd_fail   | g1_scale        | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 1.472     | 1.283         | True      | None        
g1_cmp_fwd_ok       | g1_scale        | hip_cmp  | True      | False  | ok            | 0     | ankle,hip_cmp  | 0.1974    | 0.558         | False     | None        
g1_cmp_fwd_fail     | g1_scale        | hip_cmp  | False     | True   | tilt_exceeded | 0     | ankle,hip_cmp  | 1.432     | 1.19          | True      | None        
g1_step1_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.5519    | 0.594         | False     | 0.18        
g1_step2_fwd_ok     | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.7058    | 0.514         | False     | 0.12        
g1_step3_fwd_fail   | g1_scale        | stepping | False     | True   | tilt_exceeded | 3     | ankle,stepping | 1.7922    | 1.184         | True      | 0.12        
g1_double_lat_ankle | g1_scale        | stepping | True      | False  | ok            | 0     | ankle          | 0.1269    | 0.247         | False     | None        
g1_single_lat_step  | g1_scale        | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.3584    | 0.355         | False     | 0.364       
g1_force_pulse_ok   | g1_scale        | stepping | True      | False  | ok            | 2     | ankle,stepping | 0.5743    | 0.518         | False     | 0.12        
g1_low_mu_violation | g1_scale        | ankle    | True      | False  | ok            | 0     | ankle          | 0.1128    | 1.111         | True      | None        
microduck_bwd_ok    | microduck_scale | ankle    | True      | False  | ok            | 0     | ankle          | 0.0173    | 0.248         | False     | None        
microduck_bwd_fail  | microduck_scale | ankle    | False     | True   | tilt_exceeded | 0     | ankle          | 0.2048    | 1.142         | True      | None        
microduck_step_ok   | microduck_scale | stepping | True      | False  | ok            | 1     | ankle,stepping | 0.1093    | 0.631         | False     | 0.06        
microduck_step_fail | microduck_scale | stepping | False     | True   | tilt_exceeded | 2     | ankle,stepping | 0.2349    | 1.057         | True      | 0.06        
```

Un fenomeno fisico degno di nota: `g1_force_pulse_ok` applica un impulso di forza costante della durata di `50 ms` con quantità di moto totale equivalente a `0.90 m/s`; sebbene un impulso istantaneo di `0.95 m/s` (`g1_step1_fwd_ok`) venga catturato in `1` solo passo, questo impulso di durata finita richiede `2` passi (`min_step_w_m = 0.12`), perché all'avvio del primo passo la spinta esterna non si è ancora esaurita e continua a spingere il Capture Point verso l'esterno fino all'istante di appoggio.

### 4.3 Scansione per bisezione delle soglie critiche vs soluzioni in forma chiusa \{#exp-bisection}

```text
=== Bisection vs Closed-Form Critical Impulse ===
robot           | mode     | direction | n_steps | theory_dv_mps | sim_dv_mps | abs_err_mps | rel_err_pct
----------------+----------+-----------+---------+---------------+------------+-------------+------------
g1_scale        | ankle    | +x        | 0       | 0.46103       | 0.46103    | 0.0         | 0.0        
g1_scale        | ankle    | -x        | 0       | 0.24825       | 0.24825    | 0.0         | 0.0        
g1_scale        | hip_cmp  | +x        | 0       | 0.77585       | 0.77585    | 0.0         | 0.0        
g1_scale        | hip_cmp  | -x        | 0       | 0.56307       | 0.56307    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 1       | 1.01177       | 1.01177    | 0.0         | 0.0        
g1_scale        | stepping | -x        | 1       | 0.79899       | 0.79899    | 0.0         | 0.0        
g1_scale        | stepping | +x        | 2       | 1.20183       | 1.20183    | 0.0         | 0.0        
microduck_scale | ankle    | +x        | 0       | 0.32326       | 0.32326    | 0.0         | 0.0        
microduck_scale | ankle    | -x        | 0       | 0.18472       | 0.18472    | 0.0         | 0.0        
microduck_scale | hip_cmp  | +x        | 0       | 0.45682       | 0.45682    | 0.0         | 0.0        
microduck_scale | stepping | +x        | 1       | 0.51291       | 0.51291    | 0.0         | 0.0        
microduck_scale | stepping | -x        | 1       | 0.37437       | 0.37437    | 0.0         | 0.0        
```

Tutte e 12 le scansioni per bisezione su 30 iterazioni coincidono fino alla quinta cifra decimale con le formule in forma chiusa $\eqref{eq:lipm-sb-cmp-bound}$–$\eqref{eq:lipm-sb-nstep-bound}$ (`abs_err_mps = 0.0`), evidenziando nettamente il divario anteroposteriore imposto dal piede asimmetrico (ad esempio su `g1_scale` il limite di caviglia in avanti è `0.46103 m/s` contro `0.24825 m/s` all'indietro; su `microduck_scale`, vincolato dal tallone di `20 mm`, il limite di caviglia all'indietro scende ad appena `0.18472 m/s`).

### 4.4 Sensibilità alla latenza delle osservazioni e crollo di Hopf \{#exp-delay}

```text
=== Observation Delay Sensitivity (Ankle +x) ===
robot           | omega_0 | hopf_crit_s | delay_s | theory_dv_mps | sim_dv_mps | ret_theory_pct | ret_sim_pct
----------------+---------+-------------+---------+---------------+------------+----------------+------------
g1_scale        | 3.546   | 0.1427      | 0.0     | 0.46103       | 0.46103    | 100.0          | 100.0      
g1_scale        | 3.546   | 0.1427      | 0.04    | 0.40006       | 0.40006    | 86.77          | 86.77      
g1_scale        | 3.546   | 0.1427      | 0.08    | 0.34715       | 0.34715    | 75.3           | 75.3       
g1_scale        | 3.546   | 0.1427      | 0.1     | 0.32338       | 0.32338    | 70.14          | 70.14      
microduck_scale | 9.236   | 0.0548      | 0.0     | 0.32326       | 0.32326    | 100.0          | 100.0      
microduck_scale | 9.236   | 0.0548      | 0.04    | 0.22341       | 0.22341    | 69.11          | 69.11      
microduck_scale | 9.236   | 0.0548      | 0.08    | 0.1544        | 0.0        | 47.76          | 0.0        
microduck_scale | 9.236   | 0.0548      | 0.1     | 0.12836       | 0.0        | 39.71          | 0.0        
```

:::warning[Perché `microduck_scale` crolla allo `0.0%` con `80 ms` di latenza?]
Secondo l'equazione $\eqref{eq:lipm-sb-hopf-crit}$, con il guadagno predefinito `k_p = 1.5` la latenza critica di Hopf ad anello chiuso per `microduck_scale` è appena `0.0548 s`. Di conseguenza, a `0.04 s` la simulazione segue con precisione il valore teorico `0.22341 m/s` (`69.11%`), mentre a `0.08 s` persino una micro-perturbazione di `0.001 m/s` innesca un'oscillazione divergente (abbassando il guadagno a `k_p = 0.5`, l'impulso da `0.05 m/s` torna recuperabile, come verificato nel test `test_delay_sensitivity_microduck_vs_g1`). Alla stessa latenza, la soglia di Hopf di `g1_scale` vale `0.1427 s` e conserva ancora il `75.3%` del margine iniziale.
:::

### 4.5 Coerenza ZOH / RK4, energia orbitale e scansione del cono di attrito \{#exp-energy-friction}

```text
=== ZOH / RK4 / Energy / Pulse Equivalence ===
dt_s: 0.005
horizon_s: 0.5
zoh_vs_rk4_pos_err_m: 6.453434261435982e-11
zoh_vs_rk4_vel_err_mps: 1.6083202285907186e-10
orbital_energy_drift_j: 2.0261570199409107e-15
orbital_energy_at_capture_j: 4.440892098500626e-16
impulse_dcm_m: 0.11279056936741785
pulse_5ms_dcm_m: 0.11379650632218379
pulse_vs_impulse_dcm_err_m: 0.001005936954765932

=== Friction Cone Sweep (G1 Ankle +x, dv_x=0.40 m/s) ===
mu   | recovered | max_friction_util | friction_violated | violation_ticks
-----+-----------+-------------------+-------------------+----------------
0.8  | True      | 0.2083            | False             | 0              
0.5  | True      | 0.3333            | False             | 0              
0.3  | True      | 0.5556            | False             | 0              
0.2  | True      | 0.8333            | False             | 0              
0.15 | True      | 1.1111            | True              | 7              
0.1  | True      | 1.6667            | True              | 39             
```

Dopo `0.5 s` (100 passi), lo scarto di posizione tra ZOH e RK4 è di soli `6.45e-11 m`, la deriva dell'energia orbitale resta dell'ordine dell'arrotondamento in virgola mobile a doppia precisione (`2.03e-15 J`) e, quando $\mu$ scende da `0.20` a `0.15`, la modalità diagnostica rileva con esattezza `7` passi di violazione del cono di attrito (utilizzo `1.1111 > 1.0`).

## 5. Riproduzione con un comando ed esportazione delle traiettorie JSONL \{#reproduce}

```bash
cd codes/practices/humanoid/lipm-capture-point-sandbox

# 1. Eseguire tutti i 12 test unitari deterministici
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti i 5 gruppi di esperimenti
python3 run_sandbox.py --experiment all

# 3. Esportare i risultati della scansione per bisezione in formato JSON
python3 run_sandbox.py --experiment bisection --json

# 4. Esportare la traiettoria JSONL passo per passo del recupero in due passi su G1
python3 run_sandbox.py --experiment matrix --trace-out outputs/g1_step2.jsonl \
  --robot g1_scale --mode stepping --dv-x 1.15
```

Ogni riga JSONL esportata contiene `tick`, `t`, `x`/`y`, `dx`/`dy`, `xi_x`/`xi_y`, `cop_x`/`cop_y`, `cmp_x`/`cmp_y`, `L_x`/`L_y`, `L_dot_x`/`L_dot_y`, `grf_x`/`grf_y`/`grf_z`, `f_t`, `friction_util`, `friction_violated`, `stance_x`/`stance_y`, `in_swing`, `steps_taken`, `strategy` e `step_triggered`, pronti per essere tracciati direttamente con Python/Matplotlib.

## 6. Letture correlate e prossimi passi \{#references}

- [Equilibrio dinamico bipede e controllo anti-disturbo (derivazioni teoriche, ricette RL e protocollo di stress test)](/docs/practices/humanoid/balance-control/placeholder)
- [Laboratorio di simulazione online (esperimenti di spinta in tempo reale nel browser con MuJoCo)](/simulation): confronta Unitree G1, H1, H1-2 e MicroDuck per vedere dal vivo il confine tra dinamica multicorpo con contatto e questa sandbox LIPM su CPU
- [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder)
- [Controllori: PID → LQR → MPC](/docs/foundations/controllers/intro)
- Approfondimenti collegati su umanoidi e bipedi ruota-gamba nel repository: [Pratica di locomozione umanoide Unitree G1](/docs/practices/humanoid/unitree-g1/) (attualmente in cinese) · [Corso Flamingo bipede su ruote · Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) (cap. 0–2 tradotti in tre lingue; cap. 3–6 in cinese) · [Serie bipede MicroDuck RL](/docs/practices/humanoid/microduck-rl/) (attualmente in cinese)
