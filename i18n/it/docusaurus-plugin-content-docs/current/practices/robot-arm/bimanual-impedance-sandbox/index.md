---
title: "Sandbox di simulazione per controllo d'impedenza bimanuale e ripartizione delle forze interne"
sidebar_label: "Sandbox impedenza e forze bimanuali"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
description: "Sandbox di simulazione per controllo d'impedenza cooperativo bimanuale a 6-DoF e ripartizione delle forze interne nella sola libreria standard Python 3: dualità della matrice di presa, pseudo-inversa pesata con lunghezza caratteristica e invarianza di scala m/mm, clamping delle forze interne nello spazio nullo, slittamento su contatto unilaterale con cono d'attrito e 5 esperimenti riproducibili."
---

import BimanualImpedancePlayground from '@site/src/components/docs/practices/BimanualImpedancePlayground';

# Sandbox di simulazione per controllo d'impedenza bimanuale e ripartizione delle forze interne

In [VLA Capitolo 15: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation#closed-chain-and-grasp-matrix) e [6. Controllo d'impedenza e controllo di forza](/docs/foundations/controllers/impedance-force-control) abbiamo ricavato la matrice di presa a catena chiusa bimanuale $\mathbf{G}$, la decomposizione ortogonale nello spazio nullo della forza interna e la legge d'impedenza cedevole nello spazio dell'oggetto. Guardando soltanto le equazioni, però, è facile trascurare quattro dettagli che decidono il successo o il fallimento ingegneristico:

1. **Perché una pseudo-inversa non pesata produce ripartizioni di forza completamente diverse tra unità in `m` e in `mm`?** (Ossia l'Esercizio 1 del §8.4 del Capitolo 15 VLA.)
2. **Un piccolo scostamento di calibrazione rigido di appena `2 mm` sul braccio follower, sotto un controllo PD di posizione indipendente, quale picco transitorio di compressione genera esattamente?**
3. **Come limitare in sicurezza la forza di serraggio interna fino a $f_{\text{int},\max}$ senza perturbare in alcun modo il wrench netto di moto desiderato $\mathbf{w}_O^{\text{des}}$ sull'oggetto?**
4. **Quando una forza di serraggio insufficiente fa cedere il cono d'attrito statico di Coulomb, il solo clamping della forza interna riesce a impedire lo slittamento? E quanti millimetri slitta il carico dopo aver attivato il recupero con aumento adattivo della pressione?**

Per rispondere a queste domande, questo laboratorio mette a disposizione in [`codes/practices/robot-arm/bimanual-impedance-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/robot-arm/bimanual-impedance-sandbox) una sandbox di simulazione per il trasporto cooperativo bimanuale a 6-DoF a `500 Hz` scritta nella **sola libreria standard Python 3** (zero dipendenze di terze parti, senza GPU / MuJoCo / NumPy), corredata da 11 unit test deterministici in `unittest` e 5 gruppi di esperimenti riproducibili.

:::note[Dichiarazione sul perimetro di verifica e sull'origine dei parametri]
Questa sandbox è una **simulazione meccanica su sola CPU di un parallelepipedo rigido a 6-DoF con due punti di presa**, destinata esclusivamente a verificare la dualità della matrice di presa, la pseudo-inversa destra pesata con lunghezza caratteristica e l'invarianza di scala per unità, l'assorbimento degli errori di calibrazione tramite impedenza cedevole nello spazio dell'oggetto, il clamping della forza interna nello spazio nullo e i criteri di contatto normale unilaterale / slittamento sul cono d'attrito statico di Coulomb. **Non può sostituire** la simulazione dinamica multi-corpo dei giunti (come MuJoCo / Isaac Lab), la cinematica inversa bimanuale e la pianificazione attorno alle singolarità, l'identificazione del rumore reale di sensori di forza/coppia a sei assi, la meccanica di contatto di oggetti deformabili né il collaudo dell'arresto di emergenza / STO hardware su robot reale.

Tra i parametri predefiniti, soltanto il lato predefinito della scatola `0.4 m`, gli scostamenti dei punti di presa $\mathbf{r}_L = (-0.2, 0, 0)^\top\text{ m}$, $\mathbf{r}_R = (0.2, 0, 0)^\top\text{ m}$ e $\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$ sono allineati all'[Esercizio 1 del §8.4 del Capitolo 15 VLA](/docs/foundations/vla/bimanual-and-loco-manipulation#exercises) nel sito; tutti gli altri valori di massa, coefficienti d'attrito, guadagni di controllo, limiti di forza, soglie di slittamento, impulsi di forza esterna e scostamenti del braccio follower sono dichiarati esplicitamente come **parametri esemplificativi idealizzati** (non valori calibrati su hardware reale).
:::

## 1. Posizionamento della sandbox e architettura dei moduli \{#architecture}

Seguendo il paradigma piatto nella sola libreria standard già adottato nel repository per [`lipm-capture-point-sandbox`](/docs/practices/humanoid/balance-control/lipm-sandbox) e [`rua-mcp-sandbox`](/docs/practices/robot-arm/rua-mcp-sandbox), la sandbox è composta da 5 file sorgente Python e da 1 suite di test unitari priva di dipendenze esterne:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>CLI matrix / slip / overlimit / disturbance / duality"]
    SIM["simulation.py<br/>Corpo rigido RK4 6-DoF a 500 Hz + disturbi forza/scostamento + trace JSONL"]
    CTRL["controller.py<br/>rigid_independent / impedance_unprotected / impedance_protected"]
    MECH["mechanics.py<br/>Matrice di presa G / pesi W / G_W^+ / spazio nullo / contatto e cono d'attrito"]
    LA["linalg.py<br/>Matrici dense in puro Python / skew / Gauss / SO(3) exp & log"]
    TEST["tests/test_bimanual_sandbox.py<br/>11 unittest deterministici senza dipendenze (incluso audit AST)"]

    CLI --> SIM
    CLI --> MECH
    SIM -->|"Posa / velocità / traiettoria e scostamento follower"| CTRL
    CTRL -->|"Comando wrench 12D f_cmd = f_mot + alpha*f_int"| SIM
    SIM -->|"Valutazione contatto unilaterale e cono d'attrito di Coulomb"| MECH
    CTRL --> MECH
    MECH --> LA
    CTRL --> LA
    SIM --> LA
    TEST -.->|"Asserzioni di regressione"| CLI
    TEST -.->|"Asserzioni di regressione"| SIM
```

| File | Responsabilità principale | Interfacce chiave |
| :--- | :--- | :--- |
| `linalg.py` | Operazioni su matrici dense 3D/6D/12D, matrice antisimmetrica del prodotto vettoriale `[r]_x`, risoluzione e inversione con eliminazione gaussiana a pivoting per colonne, mappe `SO(3)` exp/log (inclusi rami per piccoli angoli con Taylor e vicino a $\pi$) e riproiezione ortonormale | `skew`, `solve`, `inv`, `so3_exp`, `so3_log`, `orthonormalize_so3` |
| `mechanics.py` | Parametri del parallelepipedo rigido a 6-DoF, matrice di presa $\mathbf{G}$, pesatura con lunghezza caratteristica $\mathbf{W}$, pseudo-inversa destra pesata $\mathbf{G}_W^+$, proiezione nello spazio nullo, verifica della conservazione della potenza e modello di contatto unilaterale / cono d'attrito di Coulomb | `BimanualParams`, `build_grasp_matrix`, `build_weight_matrix`, `weighted_right_pseudoinverse`, `evaluate_contact` |
| `controller.py` | Tre modalità di controllo a confronto (baseline PD rigida indipendente, impedenza nello spazio dell'oggetto senza clamping, impedenza con clamping nello spazio nullo e recupero opzionale con aumento adattivo della pressione anti-slittamento) | `ControllerConfig`, `ControlOutput`, `BimanualController` |
| `simulation.py` | Dinamica di corpo rigido di Newton-Eulero RK4 deterministica a `500 Hz`, traiettoria quintica a jerk minimo, accumulo dello scorrimento sui pad di contatto, iniezione di impulsi di forza esterna / scostamenti del braccio follower ed esportazione opzionale di tracce JSONL | `DisturbanceEvent`, `BiasEvent`, `SimulationConfig`, `run_simulation` |
| `run_sandbox.py` | Riproduzione rapida dei 5 gruppi sperimentali (supporta `--experiment {matrix,slip,overlimit,disturbance,duality,all}`, `--json`, `--trace-out`) | `run_duality_and_scaling`, `main` |
| `tests/test_bimanual_sandbox.py` | Audit AST per zero dipendenze esterne, algebra lineare e round-trip `SO(3)`, dualità e invarianza di scala per unità, separazione su contatto unilaterale e asserzioni di regressione su 5 scenari, determinismo bit-a-bit e verifica dell'esportazione CLI | `TestPureStdlib`, `TestLinalgAndSO3`, `TestGraspDualityAndScaling`, `TestSimulationScenarios` |

### 1.1 Parametri esemplificativi idealizzati e convenzioni dei riferimenti \{#params-and-frames}

La sandbox adotta un sistema di riferimento destrogiro ($+z$ verticale verso l'alto, $g = 9.81\text{ m/s}^2$). Il sistema solidale all'oggetto $\{O\}$ è fissato al baricentro di una scatola cubica omogenea, mentre i riferimenti di presa sinistro e destro $\{L\}, \{R\}$ sono inizialmente allineati in orientamento a $\{O\}$ ($\mathbf{R}_{OL} = \mathbf{R}_{OR} = \mathbf{I}_3$). Le normali unitarie orientate verso l'interno della scatola sono definite come $\mathbf{n}_L = (+1, 0, 0)^\top$ e $\mathbf{n}_R = (-1, 0, 0)^\top$.

| Parametro | Valore predefinito | Natura della fonte |
| :--- | :---: | :--- |
| Dimensioni della scatola `size_xyz` (m) | `(0.4, 0.4, 0.4)` | Allineato a VLA Cap. 15 §8.4 Esercizio 1 |
| Scostamento dei punti di presa `r_left` / `r_right` (m) | `(-0.2, 0, 0)` / `(0.2, 0, 0)` | Allineato a VLA Cap. 15 §8.4 Esercizio 1 |
| Lunghezza caratteristica `char_length_m` (m) | `0.2` | Semilarghezza della scatola `l_c` |
| Massa della scatola `mass_kg` (kg) | `2.0` | Parametro esemplificativo idealizzato ($mg = 19.62\text{ N}$) |
| Coefficiente d'attrito statico `mu_static` / rapporto dinamico `mu_kinetic_ratio` | `0.50` / `0.85` (ovvero $\mu_k = 0.425$) | Parametro esemplificativo idealizzato |
| Limite di sicurezza normale per singolo braccio `f_int_max_n` (N) | `60.0` | Parametro esemplificativo idealizzato |
| Criteri di caduta `max_slip_m` (m) / `drop_z_margin_m` (m) | `0.030` / `0.15` | Parametro esemplificativo idealizzato |
| Passo di simulazione `dt_s` (s) / durata totale `duration_s` (s) | `0.002` (`500 Hz`) / `2.5` | Parametro esemplificativo idealizzato |
| Traiettoria di trasporto (quintica a jerk minimo, `1.5 s`) | `(0, 0, 0.50) → (0.35, 0.15, 0.70)` m | Parametro esemplificativo idealizzato |
| Guadagni PD rigidi indipendenti `k_rigid_pos` / `d_rigid_pos` | `80000 N/m` / `400 N·s/m` | Parametro esemplificativo idealizzato |
| Guadagni d'impedenza nello spazio dell'oggetto `k_obj_pos` / `d_obj_pos` | `400 N/m` / `60 N·s/m` | Parametro esemplificativo idealizzato |
| Guadagni rotazionali nello spazio dell'oggetto `k_obj_rot` / `d_obj_rot` | `18 N·m/rad` / `3 N·m·s/rad` | Parametro esemplificativo idealizzato |

### 1.2 Console interattiva nel browser: controllo d'impedenza cooperativo bimanuale e ripartizione delle forze interne \{#interactive-playground}

La console interattiva sottostante esegue nel browser un porting 1:1 in puro TypeScript (zero dipendenze esterne) dei 5 file sorgente Python della sandbox (`linalg.py`, `mechanics.py`, `controller.py`, `simulation.py`, `run_sandbox.py`), consentendo di passare con un clic tra i 7 preset riproducibili, regolare in tempo reale modalità di controllo, interruttore di recupero con aumento adattivo della pressione anti-slittamento `adaptive_squeeze`, forza di serraggio interna desiderata `f_grip_des_n`, limite di sicurezza normale `f_int_max_n`, coefficiente d'attrito statico `mu_static`, scostamento di calibrazione 3D del braccio follower e impulsi di forza/coppia esterna, ispezionando in modo sincronizzato i vettori di forza nella vista frontale (`x–z`), il diagramma di fase del cono d'attrito statico/dinamico di Coulomb bimanuale, i grafici temporali diagnostici a tre tracce e la tabella richiudibile di verifica in tempo reale su «dualità della presa e invarianza di scala `m/mm`».

<BimanualImpedancePlayground />

**Confini di allineamento tra proxy browser e sorgente Python** (verificati rispetto a `codes/practices/robot-arm/bimanual-impedance-sandbox/`):

- **Modello numerico strettamente allineato**: l'integrazione RK4 a `500 Hz` di corpo rigido di Newton-Eulero a 6-DoF, le mappe `SO(3)` `exp`/`log` con riproiezione di Gram-Schmidt, la matrice di presa $\mathbf{G}$, la pseudo-inversa destra pesata con lunghezza caratteristica $\mathbf{G}_W^+$, la matrice di proiezione nello spazio nullo $\mathbf{N}$, la separazione a trazione su contatto normale unilaterale e il criterio di frenata/slittamento sul cono d'attrito statico/dinamico di Coulomb, le tre modalità di controllo e la rampa limitata di `adaptive_squeeze` rispecchiano fedelmente il sorgente Python; confrontando con `node --experimental-strip-types` e `python3 run_sandbox.py --experiment all --json` tutte le 17 righe della matrice di scenari, tutti gli stati interi e i passi di arresto coincidono, l'errore assoluto massimo sugli indicatori in virgola mobile non supera $8 \times 10^{-13}$ e i residui di dualità di `runDualityAndScaling()` nonché la ripartizione `50% / 50%` sotto carico puro $M_z$ corrispondono.
- **Differenze intenzionali d'interazione e perimetro**: lato browser la traiettoria di riproduzione è mantenuta esclusivamente in memoria nella pagina corrente senza leggere o scrivere file JSONL trace sul filesystem locale; lo slider `mu_static` esposto nel pannello modifica unicamente il coefficiente d'attrito reale dell'ambiente fisico, mentre `mu_estimate` interno al controllore resta fissato al valore predefinito Python `0.50` (per osservare il margine anti-slittamento in presenza di disadattamento del modello d'attrito); i disturbi esterni e lo scostamento del braccio follower mantengono la finestra temporale predefinita dello scenario corrispondente (ad es. `[0.5, 0.8) s` o `[0.0, 2.5) s`), mentre la matrice batch a 17 righe e gli 11 unit test di regressione fanno riferimento alla CLI Python.

## 2. Derivazione meccanica fondamentale ed equazioni di vincolo \{#math-and-constraints}

### 2.1 Dualità della matrice di presa e conservazione della potenza \{#grasp-duality}

Adottando l'ordinamento di wrench «forza lineare prima, momento torcente poi», si impilano i wrench a 6 dimensioni applicati dalle braccia sinistra e destra ai rispettivi punti di presa in $\mathbf{f}_c = [\mathbf{f}_L^\top, \boldsymbol{\tau}_L^\top, \mathbf{f}_R^\top, \boldsymbol{\tau}_R^\top]^\top \in \mathbb{R}^{12}$. La matrice di presa $\mathbf{G} = [\mathbf{G}_L, \mathbf{G}_R] \in \mathbb{R}^{6 \times 12}$ mappa i wrench di contatto nel wrench esterno netto risultante $\mathbf{w}_O$ sull'origine dell'oggetto ed è rigorosamente la trasposta della mappa delle velocità:

$$
\begin{equation}\label{eq:bimanual-sim-grasp}
\mathbf{G}_i = \begin{bmatrix} \mathbf{R}_{Oi} & \mathbf{0}_{3\times 3} \\ [\mathbf{r}_i]_\times \mathbf{R}_{Oi} & \mathbf{R}_{Oi} \end{bmatrix},
\qquad
\mathbf{w}_O = \mathbf{G}\,\mathbf{f}_c,
\qquad
\mathbf{V}_c = \mathbf{G}^\top \mathbf{V}_O
\end{equation}
$$

Da qui discende immediatamente l'identità di conservazione della potenza $\mathbf{f}_c^\top \mathbf{V}_c = \mathbf{f}_c^\top (\mathbf{G}^\top \mathbf{V}_O) = (\mathbf{G}\mathbf{f}_c)^\top \mathbf{V}_O = \mathbf{w}_O^\top \mathbf{V}_O$, verificata direttamente dalla sandbox tramite asserzione in `power_conservation_error()` con residuo all'ordine dell'arrotondamento in virgola mobile.

### 2.2 Pseudo-inversa destra pesata con lunghezza caratteristica e decomposizione nello spazio nullo \{#weighted-nullspace}

Per una matrice $\mathbf{G} \in \mathbb{R}^{6 \times 12}$ a rango pieno per righe, l'uso diretto della matrice identità non pesata $\mathbf{W} = \mathbf{I}_{12}$ mescola le unità dimensionali di newton (`N`) e newton-metro (`N·m`). Introducendo una lunghezza caratteristica $l_c > 0$ (per impostazione predefinita pari alla semilarghezza della scatola `0.2 m`), si costruisce la matrice di pesatura normalizzata simmetrica definita positiva:

$$
\begin{equation}\label{eq:bimanual-sim-weight}
\mathbf{W} = \operatorname{diag}\!\bigl(1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2},\, 1, 1, 1, l_c^{-2}, l_c^{-2}, l_c^{-2}\bigr)
\end{equation}
$$

in modo che tutti i termini della forma quadratica di costo $\mathbf{f}_c^\top \mathbf{W} \mathbf{f}_c = \sum_i (\|\mathbf{f}_i\|_2^2 + \|\boldsymbol{\tau}_i / l_c\|_2^2)$ abbiano omogeneamente dimensione `[N²]`. Posta la pseudo-inversa destra pesata $\mathbf{G}_W^+ = \mathbf{W}^{-1}\mathbf{G}^\top(\mathbf{G}\mathbf{W}^{-1}\mathbf{G}^\top)^{-1}$, qualsiasi wrench netto di moto desiderato $\mathbf{w}_O^{\text{des}}$ e riferimento di forza interna $\boldsymbol{\eta} \in \mathbb{R}^{12}$ si decompongono in modo $\mathbf{W}$-ortogonale come:

$$
\begin{equation}\label{eq:bimanual-sim-nullspace}
\mathbf{f}_c = \underbrace{\mathbf{G}_W^+ \mathbf{w}_O^{\text{des}}}_{\mathbf{f}_{\text{mot}}}
+ \underbrace{\bigl(\mathbf{I}_{12} - \mathbf{G}_W^+ \mathbf{G}\bigr)\boldsymbol{\eta}}_{\mathbf{f}_{\text{int}}},
\qquad
\mathbf{G}\,\mathbf{f}_{\text{int}} = \mathbf{0}_6,
\qquad
\mathbf{f}_{\text{mot}}^\top \mathbf{W}\,\mathbf{f}_{\text{int}} = 0
\end{equation}
$$

Quando l'unità di lunghezza passa da `m` a `mm` (fattore $s = 1000$, con $\mathbf{S} = \operatorname{diag}(1,1,1,s,s,s)$ e $\mathbf{S}_{12} = \operatorname{diag}(\mathbf{S}, \mathbf{S})$), si ha $\mathbf{G}' = \mathbf{S}\mathbf{G}\mathbf{S}_{12}^{-1}$ e $\mathbf{W}' = \mathbf{S}_{12}^{-1}\mathbf{W}\mathbf{S}_{12}^{-1}$; sostituendo nell'equazione $\eqref{eq:bimanual-sim-nullspace}$ risultano rigorosamente soddisfatte $\mathbf{G}_{W'}'^+ \mathbf{w}_O' = \mathbf{S}_{12}(\mathbf{G}_W^+ \mathbf{w}_O)$ e $\mathbf{N}_{W'}'(\mathbf{S}_{12}\boldsymbol{\eta}) = \mathbf{S}_{12}(\mathbf{N}_W \boldsymbol{\eta})$, rendendo la ripartizione fisica di forze e coppie **rigorosamente invariante rispetto alla scala delle unità di lunghezza**. Inoltre, sotto un momento puro attorno all'asse $z$ pari a $\mathbf{w}_O = [0,0,0,0,0,M_z]^\top$ con $\mathbf{r}_L = (-l_c, 0, 0)^\top$ e $\mathbf{r}_R = (l_c, 0, 0)^\top$, il contributo della coppia di forze e quello della coppia al polso si ripartiscono esattamente al `50% / 50%`.

### 2.3 Legge d'impedenza cedevole nello spazio dell'oggetto e clamping di sicurezza nello spazio nullo \{#impedance-and-clamp}

L'errore di orientamento è definito sull'algebra di Lie di $\mathrm{SO}(3)$. Indicando con la formula di Rodrigues la mappa esponenziale e con $\operatorname{log}$ la mappa logaritmica sulle matrici di rotazione:

$$
\begin{equation}\label{eq:bimanual-sim-so3}
\mathbf{e}_R = \operatorname{log}\!\bigl(\mathbf{R}_{WO}^\top \mathbf{R}_{WO}^{\text{des}}\bigr)^{\vee} \in \mathbb{R}^3,
\qquad
\dot{\mathbf{R}}_{WO} = \mathbf{R}_{WO}\,[\boldsymbol{\omega}_O]_\times
\end{equation}
$$

Il wrench netto desiderato nello spazio dell'oggetto combina molla-smorzatore cedevole e feedforward gravitazionale/inerziale di Newton-Eulero:

$$
\begin{equation}\label{eq:bimanual-sim-impedance}
\mathbf{w}_O^{\text{des}} =
\begin{bmatrix}
\mathbf{K}_p\,\mathbf{e}_p + \mathbf{D}_p\,\dot{\mathbf{e}}_p + {}^{\{O\}}\mathbf{R}_{W}\,m\bigl(\mathbf{a}_{W}^{\text{des}} - \mathbf{g}_W\bigr) \\
\mathbf{K}_r\,\mathbf{e}_R + \mathbf{D}_r\,\bigl(\boldsymbol{\omega}_O^{\text{des}} - \boldsymbol{\omega}_O\bigr) + \mathbf{I}_O \dot{\boldsymbol{\omega}}_O^{\text{des}} + \boldsymbol{\omega}_O \times (\mathbf{I}_O \boldsymbol{\omega}_O)
\end{bmatrix}
\end{equation}
$$

In modalità `impedance_protected`, la protezione di sovralimite **moltiplica soltanto il vettore di forza interna nello spazio nullo $\mathbf{f}_{\text{int}}^{\text{raw}}$ per uno scalare di riduzione $\alpha \in [0, 1]$**:

$$
\begin{equation}\label{eq:bimanual-sim-clamp}
\mathbf{f}_c = \mathbf{f}_{\text{mot}} + \alpha\,\mathbf{f}_{\text{int}}^{\text{raw}},
\qquad
\alpha = \min_{i \in \{L, R\},\, f_{n,i}^{\text{int}} > 0}
\left(1,\; \frac{f_{\text{int},\max}}{f_{n,i}^{\text{int}}},\; \frac{\max(0,\, f_{\text{int},\max} - f_{n,i}^{\text{mot}})}{f_{n,i}^{\text{int}}}\right)
\end{equation}
$$

Poiché $\mathbf{G}(\alpha\,\mathbf{f}_{\text{int}}^{\text{raw}}) = \alpha\,\mathbf{G}\mathbf{f}_{\text{int}}^{\text{raw}} = \mathbf{0}_6$, l'equazione $\eqref{eq:bimanual-sim-clamp}$ contiene rigorosamente la forza normale di serraggio di ciascun braccio entro $f_{\text{int},\max}$ e al tempo stesso **preserva a errore nullo il wrench netto di moto desiderato $\mathbf{w}_O^{\text{des}}$**.

Quando è inoltre abilitato `adaptive_squeeze=True`, il controllore controlla a ogni passo l'utilizzo tangenziale $\eta_i = \|\mathbf{f}_{t,i}\|_2 / (\hat{\mu} f_{n,i})$; non appena $\eta_i > 0.85$ oppure $f_{n,i} \le 0$, calcola la forza normale di serraggio necessaria con un fattore di sicurezza `1.25` e aumenta gradualmente la pressione rispettando il tetto `f_int_max_n` e il limite di rampa `500 N/s` (simulando un anello chiuso tattile locale anti-slittamento).

### 2.4 Contatto normale unilaterale e modello di slittamento su cono d'attrito statico di Coulomb \{#contact-and-friction}

I pad piani della pinza non possono esercitare forze di trazione sulla scatola. Indicate per il braccio $i$ la componente normale di compressione $f_{n,i} = \mathbf{f}_i \cdot \mathbf{n}_i$ e la componente tangenziale $\mathbf{f}_{t,i} = \mathbf{f}_i - f_{n,i}\mathbf{n}_i$ nel riferimento di presa, il vincolo di contatto unilaterale e il criterio del cono d'attrito statico/dinamico di Coulomb sono:

$$
\begin{equation}\label{eq:bimanual-sim-friction}
f_{n,i} > 0,
\qquad
\|\mathbf{f}_{t,i}\|_2 \le \mu_s f_{n,i}
\quad\text{(in caso di slittamento la forza tangenziale è saturata a }\mu_k f_{n,i}\text{)}
\end{equation}
$$

- **Separazione a trazione** ($f_{n,i} \le 0$): imposta `separated = True`, annulla il wrench effettivamente trasmesso da quel braccio e la scatola cade sotto gravità accumulando slittamento.
- **Superamento dell'attrito statico** ($\|\mathbf{f}_{t,i}\|_2 > \mu_s f_{n,i}$): imposta `friction_violated = True`, limita la forza tangenziale trasmessa alla scatola all'attrito dinamico $\mu_k f_{n,i}$, mentre il residuo di forza accelera la velocità di slittamento e accumula lo spostamento del pad sulla semimassa equivalente $m_{\text{eff}} = m/2$; una volta che l'incremento di forza normale ripristina il margine tangenziale, l'attrito dinamico residuo frena la velocità di slittamento fino al riaggancio (*re-stick*).
- **Nota di confine**: questo modello verifica il cono d'attrito statico traslazionale di Coulomb e la separazione normale unilaterale, senza includere l'ellisse d'attrito torsionale/di spin di dita deformabili.

## 3. Confronto tra modalità di controllo e architettura ad anello chiuso della simulazione \{#control-modes}

| Modalità di controllo | Gestione dell'errore di posizione | Ripartizione e clamping delle forze interne | Recupero anti-slittamento |
| :--- | :--- | :--- | :--- |
| `rigid_independent` | Ciascun braccio insegue indipendentemente il proprio punto di presa con elevata rigidezza (`80000 N/m`); gli scostamenti di calibrazione follower diventano direttamente forze di compressione/trazione a catena chiusa | Nessuna decomposizione nello spazio nullo; somma il precarico nominale `f_grip_des_n` senza clamping di limite superiore | Assente |
| `impedance_unprotected` | Legge d'impedenza cedevole nello spazio dell'oggetto (`400 N/m`); lo scostamento del follower si traduce dolcemente in un offset medio di posa pari a `0.5 * bias` | Pseudo-inversa pesata $\mathbf{G}_W^+$ + proiezione nello spazio nullo, ma **senza clamping a $f_{\text{int},\max}$** | Assente |
| `impedance_protected` | Come sopra (impedenza cedevole nello spazio dell'oggetto + errore d'assetto su `SO(3)` + feedforward di Newton-Eulero) | Clamping scalare nello spazio nullo tramite $\eqref{eq:bimanual-sim-clamp}$, garantendo $f_{n,i} \le f_{\text{int},\max}$ e $\mathbf{G}\mathbf{f}_{\text{int}} = \mathbf{0}$ | Opzionale `adaptive_squeeze=True` |

```mermaid
flowchart TD
    TRAJ["Traiettoria quintica a jerk minimo + impulso forza esterna + scostamento follower"] --> CTRL["BimanualController.compute()"]
    CTRL -->|"Wrench comandato 12D f_cmd"| CONT["evaluate_contact()<br/>Controllo trazione unilaterale + cono d'attrito statico/dinamico"]
    CONT -->|"f_n <= 0"| SEP["Separazione: wrench trasmesso nullo + accumulo slittamento in caduta"]
    CONT -->|"f_t > mu_s * f_n"| SLIP["Slittamento: taglio tangenziale mu_k * f_n + accumulo spostamento"]
    CONT -->|"Aderenza"| STICK["Trasmissione integra f_cmd (frenata per attrito dinamico se slittamento > 0)"]
    SEP --> RK4["Passo RK4 6-DoF Newton-Eulero a 500 Hz + ortonormalizzazione SO(3) Gram-Schmidt"]
    SLIP --> RK4
    STICK --> RK4
    RK4 --> STOP{"slip >= 0.030 m o caduta oltre 0.15 m?"}
    STOP -->|"Sì"| DROP["Imposta dropped=True e termina"]
    STOP -->|"No"| NEXT["Passo successivo (scrittura opzionale trace JSONL)"]
```

## 4. Risultati sperimentali misurati (sola CPU) \{#experiments}

Tutti i comandi seguenti sono stati eseguiti realmente in questa sessione in `codes/practices/robot-arm/bimanual-impedance-sandbox/` con **Python 3.14.5** (sola CPU, zero dipendenze esterne).

### 4.1 Test unitari deterministici \{#unit-tests}

```text
test_duality_nullspace_power_and_unit_invariance (test_bimanual_sandbox.TestGraspDualityAndScaling.test_duality_nullspace_power_and_unit_invariance) ... ok
test_unilateral_contact_and_friction_cone (test_bimanual_sandbox.TestGraspDualityAndScaling.test_unilateral_contact_and_friction_cone) ... ok
test_skew_solve_and_inv (test_bimanual_sandbox.TestLinalgAndSO3.test_skew_solve_and_inv) ... ok
test_so3_exp_log_round_trip (test_bimanual_sandbox.TestLinalgAndSO3.test_so3_exp_log_round_trip) ... ok
test_zero_third_party_dependencies (test_bimanual_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok
test_determinism_and_cli_json_jsonl_export (test_bimanual_sandbox.TestSimulationScenarios.test_determinism_and_cli_json_jsonl_export) ... ok
test_disturbance_and_slave_offset_recovery (test_bimanual_sandbox.TestSimulationScenarios.test_disturbance_and_slave_offset_recovery) ... ok
test_low_grip_slip_and_adaptive_rescue (test_bimanual_sandbox.TestSimulationScenarios.test_low_grip_slip_and_adaptive_rescue) ... ok
test_nominal_zero_slip_zero_overlimit (test_bimanual_sandbox.TestSimulationScenarios.test_nominal_zero_slip_zero_overlimit) ... ok
test_overlimit_excess_grip_and_2mm_bias (test_bimanual_sandbox.TestSimulationScenarios.test_overlimit_excess_grip_and_2mm_bias) ... ok
test_tensile_separation_drops_object (test_bimanual_sandbox.TestSimulationScenarios.test_tensile_separation_drops_object) ... ok

----------------------------------------------------------------------
Ran 11 tests in 1.612s

OK
```

### 4.2 Risultati comparativi dei cinque gruppi di esperimenti \{#experiment-results}

Estratto diretto dall'output standard effettivo di `python3 run_sandbox.py --experiment all`:

```text
=== Scenario Matrix ===
case                 | mode                  | adapt | drop  | reason        | slip_t | slip_m | sep   | ovl   | clamp | max_fn | max_fint | util   | max_err_m | end_err_m
---------------------+-----------------------+-------+-------+---------------+--------+--------+-------+-------+-------+--------+----------+--------+-----------+----------
nominal              | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 0.00     | 0.606  | 0.00108   | 0.00000  
nominal              | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
nominal              | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00109   | 0.00000  
slip_low_grip        | rigid_independent     | False | True  | slip_exceeded | 17     | 0.0364 | False | False | 0     | 12.19  | 0.00     | 45.009 | 0.00274   | 0.00274  
slip_low_grip        | impedance_unprotected | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_low_grip        | impedance_protected   | False | True  | slip_exceeded | 41     | 0.0318 | False | False | 0     | 12.41  | 12.00    | 4.290  | 0.01612   | 0.01612  
slip_rescue          | impedance_protected   | True  | False | ok            | 15     | 0.0061 | False | False | 0     | 27.90  | 27.00    | 1.509  | 0.00186   | 0.00000  
overlimit_cmd_95n    | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 0.00     | 0.220  | 0.00108   | 0.00000  
overlimit_cmd_95n    | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 95.90  | 95.00    | 0.220  | 0.00109   | 0.00000  
overlimit_cmd_95n    | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 1250  | 60.00  | 60.00    | 0.355  | 0.00109   | 0.00000  
overlimit_bias_2mm   | rigid_independent     | False | False | ok            | 0      | 0.0000 | False | True  | 0     | 195.00 | 0.00     | 0.561  | 0.00105   | 0.00100  
overlimit_bias_2mm   | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
overlimit_bias_2mm   | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.90  | 35.00    | 0.606  | 0.00199   | 0.00100  
tensile_separation   | rigid_independent     | False | True  | slip_exceeded | 14     | 0.0374 | True  | False | 0     | 0.32   | 0.00     | inf    | 0.00385   | 0.00385  
disturbance_recovery | rigid_independent     | False | False | ok            | 2      | 0.0020 | False | True  | 0     | 194.31 | 0.00     | 1.800  | 0.00150   | 0.00150  
disturbance_recovery | impedance_unprotected | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  
disturbance_recovery | impedance_protected   | False | False | ok            | 0      | 0.0000 | False | False | 0     | 35.93  | 35.00    | 0.885  | 0.02555   | 0.00150  

=== Duality & Unit Scaling Invariance (VLA Ch.15 Ex.1) ===
weighting     | right_inv_err | null_res | w_ortho  | power_err | m_vs_mm_mot | m_vs_mm_int | invariant
--------------+---------------+----------+----------+-----------+-------------+-------------+----------
unweighted_I  | 1.57e-16      | 2.22e-16 | 1.32e-16 | 0.00e+00  | 4.81e+00    | 3.85e+00    | False    
char_length_W | 0.00e+00      | 1.11e-16 | 0.00e+00 | 0.00e+00  | 0.00e+00    | 5.55e-17    | True     
projector_idempotence_err: 0.00e+00
pure_mz_split: force_moment=0.5000 N*m, wrist_torque=0.5000 N*m
```

Principali evidenze ingegneristiche (tutte direttamente corrispondenti all'output misurato sopra):

1. **`nominal`** (trasporto ordinario, precarico `35 N`): tutte e tre le modalità ottengono zero slittamenti, zero separazioni e zero sovralimiti, con errore finale a regime `0.00000 m` e picco di utilizzo dell'attrito `0.606 < 1.0`.
2. **`slip_low_grip` e `slip_rescue`** (forza di serraggio insufficiente a `12 N`): per sostenere la sola quota di peso di `9.81 N` occorrono almeno `19.62 N` di forza normale ($\mu_s = 0.50$). Tutte e tre le modalità prive di recupero adattivo incorrono nello slittamento e nella caduta (`slip_exceeded`; in particolare `rigid_independent` esercita un'elevata forza di taglio verticale ad alta rigidezza mentre la scatola scende, raggiungendo `util = 45.009` e superando `0.030 m` di slittamento del pad dopo `17` passi a soli `0.00274 m` di caduta); attivando `adaptive_squeeze=True`, `slip_rescue` porta dolcemente la forza di serraggio a `27.00 N` in `15` passi (`30 ms`, con picco normale di `27.90 N`), frena saldamente il carico dopo `0.0061 m` di micro-slittamento sul pad e completa il trasporto (`end_err_m = 0.00000 m`).
3. **`overlimit_cmd_95n`** (forza interna comandata oltre limite): sia `rigid_independent` sia `impedance_unprotected` applicano `95.90 N` (`ovl = True`); `impedance_protected` limita esattamente la forza normale a `60.00 N` in tutti i `1250` passi tramite l'equazione $\eqref{eq:bimanual-sim-clamp}$ (`ovl = False`), mantenendo comunque l'errore finale a `0.00000 m`.
4. **`overlimit_bias_2mm` e `tensile_separation`** (scostamento rigido di calibrazione di `2 mm`): con uno scostamento di `2 mm` verso l'interno, `rigid_independent` genera un picco d'urto in compressione di `195.00 N` (`ovl = True`, ben superiore al valore stazionario di `115 N`); entrambe le modalità con impedenza nello spazio dell'oggetto assorbono cedevolmente lo scostamento mantenendo la forza normale a `35.90 N` (`ovl = False`), con un errore finale di `0.00100 m`, esattamente metà di `2 mm`. Con precarico nullo e uno scostamento di `2 mm` verso l'esterno (`tensile_separation`), la trazione unilaterale provoca separazione immediata (`sep = True`, `util = inf`) e caduta della scatola.
5. **`disturbance_recovery`** (impulso di forza esterna + disturbo di scostamento leader-follower a gradino): nell'intervallo `0.5–0.8 s` vengono applicati una perturbazione `(0, 10, -6) N` con coppia `0.8 N·m` e uno scostamento follower `(-2, 2, -1) mm`. `rigid_independent` raggiunge un picco transitorio di `194.31 N` con `2` passi di micro-slittamento (`util = 1.800`); `impedance_protected` consente una cedevolezza di `0.02555 m` per assorbire l'urto, mantiene lungo tutta la prova `max_fn = 35.93 N`, `util = 0.885`, zero slittamenti e zero sovralimiti, e rimosso il disturbo converge esattamente a `0.00150 m` (esattamente metà del modulo del vettore di scostamento da `3 mm`).
6. **`duality_and_scaling`** (VLA Capitolo 15 Esercizio 1): con la matrice non pesata $\mathbf{W} = \mathbf{I}_{12}$, pur essendo soddisfatti a unità fisse ortogonalità nello spazio nullo e conservazione della potenza, il passaggio da `m` a `mm` introduce uno scarto massimo di `4.81` sulla componente di moto e `3.85` su quella interna (`invariant = False`); con la matrice pesata sulla lunghezza caratteristica $\mathbf{W}$, lo scarto tra `m` e `mm` è `0.00e+00` per la componente di moto e `5.55e-17` per quella interna (`invariant = True`), e sotto carico puro $M_z$ la coppia di forze e la coppia al polso si ripartiscono esattamente in `0.5000 / 0.5000 N·m`.

## 5. Riproduzione rapida ed esportazione delle tracce JSONL \{#reproduce}

```bash
cd codes/practices/robot-arm/bimanual-impedance-sandbox

# 1. Eseguire tutti gli 11 unit test deterministici (incluso audit AST senza dipendenze esterne)
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti i 5 gruppi di esperimenti (matrice scenari + dualità della presa e invarianza m/mm)
python3 run_sandbox.py --experiment all

# 3. Esportare in JSON strutturato un singolo gruppo sperimentale
python3 run_sandbox.py --experiment duality --json
python3 run_sandbox.py --experiment overlimit --json

# 4. Esportare la traccia JSONL passo-passo del recupero adattivo anti-slittamento con serraggio ridotto
python3 run_sandbox.py --trace-out outputs/slip_rescue.jsonl \
  --mode impedance_protected --f-grip 12.0 --adaptive
```

Ogni riga esportata nel file JSONL contiene `tick`, `t`, `pos_x`/`pos_y`/`pos_z`, `des_x`/`des_y`/`des_z`, `pos_err_m`, `fn_left_n`/`fn_right_n`, `ft_left_n`/`ft_right_n`, `util_max`, `slip_disp_m`, `separated`, `clamped`, `clamp_alpha` e `f_grip_state_n`, utilizzabili direttamente con Python/Matplotlib per tracciare le curve di rampa della forza di serraggio e arresto dello slittamento.

## 6. Letture correlate e passi successivi \{#references}

- [VLA Capitolo 15: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) (§2 derivazione meccanica a catena chiusa e §8.4 Esercizio 1)
- [6. Controllo d'impedenza e controllo di forza](/docs/foundations/controllers/impedance-force-control#bimanual-sandbox)
- [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) (contratti di protocollo, barriere di sicurezza rigide e isolamento `UNKNOWN_STATE`)
- [Sandbox di simulazione per controllo dell'equilibrio anti-spinta LIPM + Capture Point](/docs/practices/humanoid/balance-control/lipm-sandbox) (sandbox analoga nella sola libreria standard)
- [Panoramica serie bracci robotici](/docs/practices/robot-arm/placeholder)
