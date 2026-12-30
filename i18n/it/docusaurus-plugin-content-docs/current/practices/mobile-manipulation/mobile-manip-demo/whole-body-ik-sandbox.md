---
title: "Sandbox di cinematica inversa coordinata a corpo intero (Whole-Body IK) nello spazio nullo base-braccio"
sidebar_label: "Sandbox Whole-Body IK"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Sandbox didattica in sola libreria standard Python 3 per il coordinamento a corpo intero (Whole-Body IK) di base mobile omnidirezionale planare (m_b=3) + braccio a 3 link (n_a=3, 6-DoF per posa SE(2)): FK e Jacobiano analitici, eliminazione gaussiana 3×3 con pivoting parziale e decomposizione agli autovalori di Jacobi, manipolabilità di Yoshikawa, pseudo-inversa ai minimi quadrati smorzati pesati (DLS), proiezione nello spazio nullo con centratura sui limiti articolari e quantificazione della perdita (leakage) del compito secondario, smorzamento adattivo vicino alle singolarità e 13 unit test deterministici."
---

# Sandbox di cinematica inversa coordinata a corpo intero (Whole-Body IK) nello spazio nullo base-braccio

In [Manipolazione coordinata base mobile + braccio robotico §4](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) abbiamo introdotto la cinematica differenziale a corpo intero, la pseudo-inversa ai minimi quadrati smorzati pesati (DLS) e le equazioni di proiezione nello spazio nullo; nel [Capitolo 9 dei Controllori: Stack di controllo ottimo e pianificazione](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) abbiamo inoltre analizzato stack industriali come Pinocchio, Crocoddyl e cuRobo. Tuttavia, prima di passare a motori rigidi 3D o risolutori QP completi, restano quattro domande intuitive fondamentali che difficilmente si chiariscono solo leggendo formule statiche:

1. **A parità di braccio robotico, perché «fermare la base» fa bloccare il sistema sul confine di raggiungibilità mentre il «coordinamento a corpo intero» converge con elevata manipolabilità?** Quando la distanza del bersaglio supera l'estensione del braccio, in che modo la base fissa viene forzata a estendersi fino alla singolarità collineare ($w \to 0$)?
2. **Qual è la differenza effettiva tra la proiezione nello spazio nullo con $\lambda = 0$ e quella con $\lambda > 0$?** I manuali affermano che «il compito secondario non disturba mai l'effettore finale», ma in produzione appena si attiva lo smorzamento $\lambda > 0$, quanto vale esattamente la **perdita (leakage) del compito secondario** e quale identità in forma chiusa governa questo fenomeno?
3. **In prossimità di una singolarità collineare, perché uno smorzamento minuscolo genera picchi di velocità di centinaia di volte?** Come agisce il limite superiore di guadagno singolare $1/(2\lambda)$ della DLS ad anello chiuso e quale compromesso di taratura si nasconde attorno alla soglia critica $\sigma_{\text{thr}}$ nello smorzamento adattivo continuo?
4. **Perché occorre prestare attenzione alle unità nella manipolabilità di Yoshikawa quando si mescolano velocità lineari e angolari?** Quando si calcolano i valori singolari tramite la matrice di Gram $\mathbf{J}\mathbf{J}^\top$ in sola libreria standard, perché il pavimento di arrotondamento in virgola mobile si attesta su $O(\sqrt{\varepsilon_{\text{mach}}}) \approx 1.5 \times 10^{-8}$?

Per rispondere concretamente, questa guida fornisce in [`codes/practices/mobile-manipulation/whole-body-ik-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/whole-body-ik-sandbox) una sandbox didattica planare a 6 DoF in **sola libreria standard Python 3** (zero dipendenze di terze parti, senza GPU, MuJoCo, Pinocchio o ROS 2), corredata da quattro esperimenti comparativi, esportazione della traiettoria passo-passo in UTF-8 JSONL e 13 `unittest` deterministici.

:::danger[Avvertenza didattica e limiti di applicabilità]
- **Benchmark didattico sintetico deterministico puramente cinematico**: questa sandbox modella esclusivamente una base mobile omnidirezionale planare ($n_b = m_b = 3$) + un braccio planare rotazionale a 3 link ($n_a = 3$) che insegue una posa $\mathrm{SE}(2)$ pari a $[x_{ee}, y_{ee}, \phi_{ee}]^\top$; **non include** dinamica dei corpi rigidi, vincoli di ribaltamento del baricentro, campi di distanza di collisione (SDF), forze/impedenza di contatto o ritardi di attuatori e freni.
- **Dichiarazione di assenza di benchmark comparativi**: questa sandbox **non costituisce** un confronto prestazionale rispetto a Pinocchio, Crocoddyl, NVIDIA cuRobo, MoveIt 2 o NEO (Haviland et al., 2022), né rappresenta risultati su robot reali o su GPU.
- **Assenza di interfaccia web interattiva e di sostituzione della sicurezza**: questa sandbox offre esclusivamente esecuzione locale da riga di comando e unit test Python (attualmente non è associata a una console interattiva nel browser). Lo scaling delle velocità e il clamping dei limiti a livello software **non devono mai sostituire** controllori QP whole-body 3D, controllo collisioni, valutazione dei rischi ISO 10218-1/2:2025 o circuiti cablati di arresto di emergenza / Safe Torque Off (STO).
- **Dichiarazione di fedeltà della verifica**: tutti i risultati degli unit test e dell'output CLI riportati nel testo provengono testualmente dall'esecuzione reale locale su **Python 3.14.5** (sola CPU, zero dipendenze di terze parti).
:::

## 1. Architettura della sandbox e progettazione dei quattro esperimenti comparativi \{#architecture}

La sandbox adotta la separazione in quattro livelli già consolidata nelle sandbox in sola libreria standard del sito: **cinematica di base e algebra lineare** (`kinematics.py`) → **simulazione ad anello chiuso e suite sperimentale** (`simulator.py`) → **CLI deterministica** (`run_sandbox.py`) → **audit statico AST e unit test numerici** (`tests/`):

```mermaid
flowchart LR
    M["PlanarMobileManipulator<br/>Base omnidirezionale m_b=3 + braccio 3 link n_a=3"] --> FK["FK analitica e Jacobiano a corpo intero<br/>T_ee^map · J_wb = [J_base S_omni | J_a]"]
    FK --> LA["Algebra lineare in sola stdlib<br/>Gauss 3×3 pivoting parziale · Jacobi EVD simmetrica"]
    LA --> DLS["Pseudo-inversa DLS pesata e smorzamento adattivo<br/>J^{#,W,lambda} · Proiezione spazio nullo N"]
    H["Potenziale di centratura sui limiti<br/>Gradiente H_lim(q_a) e attenuazione da smorzamento"] --> DLS
    DLS --> SAT["Saturazione uniforme proporzionale<br/>Conserva la direzione di velocità all'effettore"]
    SAT --> INT["Integrazione ad anello chiuso e clamping limiti<br/>Integrazione S_omni · clamp rigido q_a · fail-closed"]
    INT --> OUT["Sommario JSON (sort_keys / allow_nan=False)<br/>Traiettoria UTF-8 JSONL TraceRecord"]
    INT -.->|"Stato al passo successivo q_k"| FK
```

| File sorgente | Responsabilità principali | Simboli / interfacce chiave |
| :--- | :--- | :--- |
| `kinematics.py` | Avvertenza didattica, validazione rigorosa degli ingressi (rifiuta `bool`, `None`, `NaN`, `Inf`), cinematica diretta analitica, Jacobiano a corpo intero nel sistema mondo/corpo, eliminazione gaussiana `3×3` con pivoting parziale e decomposizione agli autovalori di Jacobi in sola stdlib, manipolabilità di Yoshikawa (con scaling opzionale per lunghezza caratteristica), pseudo-inversa DLS pesata, proiezione nello spazio nullo, attenuazione con smorzamento e gradiente del potenziale di centratura sui limiti articolari | `TEACHING_DISCLAIMER`, `PlanarMobileManipulator`, `forward_kinematics`, `whole_body_jacobian`, `whole_body_jacobian_body`, `solve_3x3_gaussian`, `jacobi_eigenvalues_3x3_sym`, `yoshikawa_manipulability`, `weighted_dls_pseudoinverse`, `adaptive_damping`, `whole_body_ik_step_velocity` |
| `simulator.py` | Integrazione IK deterministica ad anello chiuso con `dt_s = 0.02 s` (`50 Hz`), saturazione uniforme proporzionale che preserva la direzione, clamping rigido sui limiti articolari, quattro esperimenti comparativi e scrittura della traiettoria JSONL | `SimConfig`, `TraceRecord`, `scale_velocity_uniform`, `simulate_ik_rollout`, `run_fixed_base_fail`, `run_coordinated_reach`, `run_joint_limit_nullspace`, `run_singularity_damping`, `write_trace_jsonl` |
| `run_sandbox.py` | CLI deterministica: supporta `--experiment`, `--json` (`sort_keys=True`, `allow_nan=False`), `--trace-out`, con intestazione leggibile aggiornata dinamicamente in base all'esperimento selezionato | `EXPERIMENT_NAMES`, `run_selected_experiments`, `main` |
| `tests/test_whole_body_ik.py` | 13 `unittest` deterministici: audit AST di zero dipendenze terze e divieto di esecuzione dinamica, `fail-closed` su ingressi non validi, verifica alle differenze finite centrate dello Jacobiano, Jacobi e singolarità collineare, scambio di pivot nell'eliminazione gaussiana, ortogonalità per `λ=0` e identità in forma chiusa del leakage per `λ>0`, limite di guadagno `1/(2λ)` della DLS, asserzioni sui quattro esperimenti e round-trip deterministico bit-a-bit della CLI | `TestPureStdlibAndSecurity`, `TestValidationAndLinearAlgebra`, `TestDifferentialKinematicsAndDLS`, `TestExperimentsAndCLI` |

### 1.1 Modello planare predefinito e parametri di limite \{#default-model}

I parametri predefiniti del modello didattico sintetico costruito dalla sandbox sono i seguenti (tutti personalizzabili tramite API Python con validazione rigorosa):

| Parametro | Valore predefinito | Significato e limiti |
| :--- | :--- | :--- |
| `link_lengths` | `(0.45, 0.40, 0.25)` m | Lunghezze dei tre link del braccio; sbraccio orizzontale massimo dalla base del braccio $R_{\max} = 1.10\ \text{m}$ |
| `mount_xy`, `mount_yaw` | `(0.20, 0.0)` m, `0.0` rad | Estrinseco fisso di montaggio della base del braccio rispetto all'origine di `base_link`, $\mathbf{T}_{\text{arm}}^{\text{base}}$ |
| `q_a_min` / `q_a_max` | `(-2.2, -2.4, -2.2)` / `(2.2, 2.4, 2.2)` rad | Limiti rigidi simmetrici di posizione dei tre giunti (impone `q_a_min[i] < q_a_max[i]`) |
| `xi_max` | `(0.50, 0.50, 1.00, 1.50, 1.80, 2.00)` | Limiti superiori delle velocità indipendenti attuate (`m/s`, `m/s`, `rad/s`, `rad/s`, `rad/s`, `rad/s`) |
| `pos_tol_m` / `ori_tol_rad` | `0.005` m / `0.01` rad | Criteri di convergenza dell'anello chiuso |

## 2. Modello matematico e definizione dei simboli \{#math-model}

Questa sezione riprende la convenzione di notazione omogenea della [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) e della guida [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) (**il pedice indica il sistema sorgente, l'apice il sistema destinazione**), adottando per tutte le etichette delle equazioni il namespace univoco globale `eq:wbik-*`.

### 2.1 Cinematica diretta planare e Jacobiano a corpo intero \{#fk-and-jacobian}

Sia $\mathbf{q} = [x_b, y_b, \theta_b, q_1, q_2, q_3]^\top \in \mathbb{R}^6$ lo stato generalizzato a corpo intero, dove $\mathbf{q}_b = [x_b, y_b, \theta_b]^\top$ è la posa planare della base nel sistema mondo ($n_b = m_b = 3$) e $\mathbf{q}_a = [q_1, q_2, q_3]^\top$ sono gli angoli dei tre giunti del braccio ($n_a = 3$). Indicando con $(m_x, m_y, \psi_{\text{mount}})$ l'offset di montaggio della base del braccio rispetto alla base mobile e con $\psi_1 = \theta_b + \psi_{\text{mount}} + q_1$, $\psi_2 = \psi_1 + q_2$, $\psi_3 = \psi_2 + q_3$ gli orientamenti cumulativi dei link nel sistema mondo, la posa dell'effettore finale $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{base}}^{\text{map}}(\mathbf{q}_b)\,\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}(\mathbf{q}_a)$ si sviluppa come:

$$
\begin{equation}\label{eq:wbik-fk}
\begin{aligned}
x_a &= x_b + m_x\cos\theta_b - m_y\sin\theta_b, & y_a &= y_b + m_x\sin\theta_b + m_y\cos\theta_b, \\
x_{ee} &= x_a + \sum_{k=1}^{3} \ell_k \cos\psi_k, & y_{ee} &= y_a + \sum_{k=1}^{3} \ell_k \sin\psi_k, \qquad \phi_{ee} = \operatorname{wrap}(\psi_3)
\end{aligned}
\end{equation}
$$

Scegliendo il vettore delle velocità indipendenti attuate $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top = [v_x, v_y, \omega_z, \dot{q}_1, \dot{q}_2, \dot{q}_3]^\top \in \mathbb{R}^6$ (con $\boldsymbol{\nu}_b$ espressa nel sistema corpo `base_link`), derivando l'eq. $\eqref{eq:wbik-fk}$ rispetto al tempo si ottiene lo Jacobiano planare a corpo intero $3\times 6$ espresso nel sistema mondo:

$$
\begin{equation}\label{eq:wbik-jacobian}
\dot{\mathbf{x}}_{ee}
= \mathbf{J}_{\text{wb}}(\mathbf{q})\,\boldsymbol{\xi}
= \begin{bmatrix} \mathbf{J}_{\text{base}}(\mathbf{q})\,\mathbf{S}_{\text{omni}}(\mathbf{q}_b) & \mathbf{J}_a(\mathbf{q}) \end{bmatrix}
\begin{bmatrix} \boldsymbol{\nu}_b \\ \dot{\mathbf{q}}_a \end{bmatrix},
\quad
\mathbf{J}_{\text{base}} =
\begin{bmatrix}
1 & 0 & -(y_{ee} - y_b) \\
0 & 1 & x_{ee} - x_b \\
0 & 0 & 1
\end{bmatrix},
\quad
\mathbf{S}_{\text{omni}} =
\begin{bmatrix}
\cos\theta_b & -\sin\theta_b & 0 \\
\sin\theta_b & \cos\theta_b & 0 \\
0 & 0 & 1
\end{bmatrix}
\end{equation}
$$

dove $\mathbf{J}_a(\mathbf{q}) = \operatorname{diag}\!\bigl(\mathbf{R}_{\text{arm}}^{\text{map}}(\theta_b + \psi_{\text{mount}}),\, 1\bigr)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$. Per esprimere lo Jacobiano nel sistema corpo della base è sufficiente premoltiplicare per la matrice di rotazione ortogonale $\operatorname{diag}(\mathbf{R}_{\text{map}}^{\text{base}}(\theta_b), 1)$, lasciando rigorosamente invariati tutti i valori singolari (verificato dal test `test_wrap_angle_and_body_frame_jacobian`).

### 2.2 Manipolabilità di Yoshikawa, scaling dimensionale e pavimento della matrice di Gram \{#manipulability}

Seguendo la definizione di Yoshikawa (1985), la sandbox supporta la conversione opzionale della riga di velocità angolare (`rad/s`) in velocità lineare equivalente (`m/s`) tramite una lunghezza caratteristica $L_c > 0$ per consentire confronti tra bracci di dimensioni diverse:

$$
\begin{equation}\label{eq:wbik-manipulability}
\mathbf{J}_{\text{scaled}} = \operatorname{diag}(1, 1, L_c)\,\mathbf{J},
\qquad
w(\mathbf{J}) = \sqrt{\det\!\bigl(\mathbf{J}\mathbf{J}^\top\bigr)} = \prod_{i=1}^{3} \sigma_i(\mathbf{J})
\end{equation}
$$

:::warning[Avvertenza sulle unità miste e pavimento di arrotondamento della matrice di Gram]
1. **Unità miste**: senza scaling ($L_c$ omesso), lo spazio dei compiti combina traslazione (`m/s`) e rotazione (`rad/s`); di conseguenza `w_raw` dipende dalla scala di lunghezza di riferimento e non va confrontato in valore assoluto tra piattaforme con bracci di lunghezza diversa. Passando esplicitamente `char_length_m = L_c`, la riga angolare viene scalata proporzionalmente a $L_c$ (gli unit test verificano `w(L_c=2.0) == 2 * w(L_c=1.0)`).
2. **Pavimento numerico di arrotondamento della matrice di Gram**: l'implementazione in sola stdlib calcola i $\sigma_i$ eseguendo la decomposizione agli autovalori ciclica di Jacobi sulla matrice simmetrica $3\times 3$ $\mathbf{J}\mathbf{J}^\top$ ed estraendo la radice quadrata. Nella singolarità collineare esatta ($q_a = \mathbf{0}$), senza rotazione ($\theta_b = 0$) la riga 0 dello Jacobiano è identicamente nulla e $\sigma_3$ è accurato a `< 1e-12`; ruotando invece a $\theta_b = 0.4\ \text{rad}$, il prodotto $\mathbf{J}\mathbf{J}^\top$ eleva al quadrato i valori singolari, portando l'errore di arrotondamento a $O(\varepsilon_{\text{mach}})$, che dopo la radice quadrata produce $O(\sqrt{\varepsilon_{\text{mach}}}) \approx 7.45 \times 10^{-9}$. Si tratta di una caratteristica numerica classica dei metodi basati sulla matrice di Gram, non di un errore del modello cinematico.
:::

### 2.3 Pseudo-inversa DLS pesata, limite di guadagno singolare e identità chiusa della perdita del compito secondario \{#dls-and-leakage}

Combinando i minimi quadrati smorzati pesati (Nakamura & Hanafusa, 1986) con la proiezione nello spazio nullo (Liégeois, 1977), per una matrice dei pesi diagonale definita positiva $\mathbf{W} = \operatorname{diag}(W_1, \dots, W_n) \succ 0$ e un fattore di smorzamento $\lambda \ge 0$, si ha:

$$
\begin{equation}\label{eq:wbik-dls-nullspace}
\mathbf{J}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}^\top\bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}^{\#,\mathbf{W},\lambda}\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
\end{equation}
$$

Nel caso standard non pesato ($\mathbf{W} = \mathbf{I}$), se i valori singolari di $\mathbf{J}$ sono $\sigma_i$, l'inversa smorzata amplifica ciascuna direzione singolare secondo il fattore:

$$
\begin{equation}\label{eq:wbik-dls-gain}
g(\sigma_i, \lambda) = \frac{\sigma_i}{\sigma_i^2 + \lambda^2} \le \frac{1}{2\lambda} \qquad (\lambda > 0)
\end{equation}
$$

Il massimo $\frac{1}{2\lambda}$ viene raggiunto esattamente in $\sigma_i = \lambda$, impedendo l'esplosione delle velocità alle singolarità. Moltiplicando a sinistra l'eq. $\eqref{eq:wbik-dls-nullspace}$ per $\mathbf{J}$ si ottiene inoltre l'**identità esatta in forma chiusa della perdita (leakage) del compito secondario nello spazio nullo**:

$$
\begin{equation}\label{eq:wbik-nullspace-leak}
\mathbf{J}\bigl(\mathbf{I}_n - \mathbf{J}^{\#,\mathbf{W},\lambda}\mathbf{J}\bigr)\boldsymbol{\xi}_0
= \lambda^2 \bigl(\mathbf{J}\mathbf{W}^{-1}\mathbf{J}^\top + \lambda^2 \mathbf{I}_3\bigr)^{-1}\,\mathbf{J}\boldsymbol{\xi}_0
\end{equation}
$$

Dall'eq. $\eqref{eq:wbik-nullspace-leak}$ emerge immediatamente che, fintanto che $\lambda = 0$ e $\mathbf{J}$ ha rango pieno per righe, il membro destro è identicamente nullo; non appena $\lambda > 0$, il termine di perdita è esplicitamente proporzionale a $\lambda^2$ e diventa particolarmente marcato nelle direzioni prossime a una singolarità.

### 2.4 Smorzamento adattivo continuo e funzione potenziale di centratura sui limiti articolari \{#adaptive-and-potential}

La sandbox integra inoltre due componenti ingegneristici ricorrenti:

$$
\begin{equation}\label{eq:wbik-adaptive-damping}
\lambda(\sigma_{\min}) =
\begin{cases}
\lambda_{\min}, & \sigma_{\min} \ge \sigma_{\text{thr}}, \\
\sqrt{\lambda_{\min}^2 + \lambda_{\max}^2\bigl(1 - (\sigma_{\min}/\sigma_{\text{thr}})^2\bigr)}, & 0 \le \sigma_{\min} < \sigma_{\text{thr}}
\end{cases}
\end{equation}
$$

$$
\begin{equation}\label{eq:wbik-limit-potential}
H_{\text{lim}}(\mathbf{q}_a)
= -\frac{1}{2n_a}\sum_{i=1}^{n_a}\left(\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\right)^2,
\qquad
\frac{\partial H_{\text{lim}}}{\partial q_{a,i}}
= -\frac{q_{a,i} - q_{a,i}^{\text{pref}}}{n_a\bigl(q_{a,i}^{\max} - q_{a,i}^{\min}\bigr)^2}
\end{equation}
$$

Quando è attivo l'interruttore di attenuazione ad alto smorzamento (`attenuate_by_damping=True`), il guadagno del compito secondario viene attenuato dolcemente secondo $1 / (1 + (\lambda / \lambda_{\text{ref}})^2)$, evitando che nelle regioni molto smorzate il movimento della base «spinga fuori bersaglio» l'effettore finale.

## 3. Riproduzione in un clic e risultati misurati \{#repro-and-results}

### 3.1 Unit test e comandi CLI \{#cli-commands}

Dopo essersi spostati nella directory della sandbox dalla radice del repository, è possibile eseguire tutto senza dipendenze esterne (in alternativa da qualunque directory passando `-s` e `-t`):

```bash
cd codes/practices/mobile-manipulation/whole-body-ik-sandbox

# 1) Eseguire tutti i 13 unit test (incluso audit AST di zero dipendenze terze e divieto di esecuzione dinamica)
python3 -m unittest discover -s tests -v

# 2) Eseguire tutti e quattro gli esperimenti comparativi (output leggibile con titolo dinamico)
python3 run_sandbox.py --experiment all

# 3) Eseguire un singolo esperimento esportando JSON deterministico (sort_keys=True, allow_nan=False) e traccia UTF-8 JSONL
python3 run_sandbox.py --experiment joint_limit_nullspace --json --trace-out /tmp/wbik_trace.jsonl
```

### 3.2 Riepilogo degli unit test eseguiti \{#unittest-summary}

Il seguente output proviene dall'esecuzione reale locale su **Python 3.14.5** (sola CPU, zero dipendenze di terze parti):

```text
Ran 13 tests in 1.476s

OK
```

I 13 test coprono: audit AST per zero dipendenze di terze parti e divieto di `eval`/`exec`/`compile`/`__import__`, `fail-closed` su valori non finiti/booleani/limiti non validi, eliminazione gaussiana `3×3` con pivoting parziale e rifiuto delle matrici singolari, decomposizione agli autovalori simmetrica di Jacobi con singolarità collineari ruotate e non ruotate, `wrap_angle` e invarianza ortogonale dello Jacobiano nel sistema corpo, verifica alle differenze finite centrate dello Jacobiano a corpo intero nel sistema mondo (`< 1e-6`), ortogonalità stretta a $\lambda = 0$ (`<= 1e-11`) e identità chiusa della perdita eq. $\eqref{eq:wbik-nullspace-leak}$ (`< 1e-12`), limite di guadagno DLS $1/(2\lambda)$ e pianificazione dello smorzamento adattivo, saturazione uniforme proporzionale con conservazione della direzione, confronti tra i principali esperimenti e verifica round-trip bit-a-bit della CLI con titolo dinamico e monotonicità temporale del JSONL `--trace-out`.

### 3.3 Output reale della CLI sui quattro esperimenti \{#cli-output}

Di seguito è riportato l'output completo reale da terminale di `python3 run_sandbox.py --experiment all` (senza alcuna modifica manuale):

```text
Whole-Body IK Sandbox (Python 3.14.5) — experiment: all
Disclaimer: Synthetic deterministic planar teaching sandbox (Python 3 stdlib only, zero third-party deps). Models a 2D omnidirectional base (m_b=3) + 3-link planar arm (n_a=3) tracking SE(2) pose [x, y, phi]^T with no dynamics, collision field, or actuator lag. It does NOT benchmark Pinocchio, Crocoddyl, cuRobo, MoveIt 2, or NEO, and must NOT replace 3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or hardware E-stop/STO circuits.

[fixed_base_fail]
  target_dist_from_mount=1.7847 m (max_reach=1.1000 m)
  converged=False final_pos_err=0.684658 m final_ori_err=0.000432 rad
  w_raw: init=0.115959 -> final=0.000000 (min=0.000000) sigma_min_final=0.000000
  sat_steps=14/220 max_sat_ratio=11.2400

[coordinated_reach]
  converged=True converge_step=112 final_pos_err=0.000006 m final_ori_err=0.000002 rad
  base_travel=0.7255 m w_raw: init=2.546396 -> final=2.555130 (min=2.546396) w_scaled_final=2.555130
  limit_margin_min: init=0.3542 -> final=0.3800 sat_steps=54/220

[joint_limit_nullspace]
  one_step_leak: lambda=0 -> 1.164e-17, lambda=0.15 -> 0.001287, lambda=0.15(attenuated) -> 0.000396
  no_nullspace: h_limit -0.083335 -> -0.083335, margin_min 0.0795 -> 0.0795, final_pos_err=0.000000 m, max_leak=0.000e+00, base_travel=0.0000 m
  nullspace_exact_lambda0: h_limit -0.083335 -> -0.057152, margin_min 0.0795 -> 0.1412, final_pos_err=0.000012 m, max_leak=6.724e-17, base_travel=0.1912 m
  nullspace_damped_015: h_limit -0.083335 -> -0.057149, margin_min 0.0795 -> 0.1412, final_pos_err=0.000283 m, max_leak=1.287e-03, base_travel=0.1909 m

[singularity_damping]
  exact_collinear: sigmas=[2.1097981285, 0.4937123219, 0.0] w_raw=0.000e+00
  gain_bounds: 1/(2*1e-4)=5000.0, 1/(2*0.10)=5.0000 (at sigma=0.10: 5.0000)
  tiny_damping_1e4: peak_gain_ratio=645.4139, peak_raw_xi_norm=616.2604, max_sat_ratio=279.5257, sat_steps=23/120, final_pos_err=0.000286 m, max_damping=0.0001
  fixed_damping_010: peak_gain_ratio=4.5688, peak_raw_xi_norm=2.1613, max_sat_ratio=1.0174, sat_steps=4/120, final_pos_err=0.001568 m, max_damping=0.1000
  adaptive_damping: peak_gain_ratio=11.7964, peak_raw_xi_norm=5.1557, max_sat_ratio=2.3335, sat_steps=11/120, final_pos_err=0.007439 m, max_damping=0.2500
```

## 4. Fenomeni osservati e considerazioni ingegneristiche \{#insights}

| Gruppo sperimentale | Dati comparativi chiave (misurati) | Principale lezione ingegneristica |
| :--- | :--- | :--- |
| **`fixed_base_fail` vs `coordinated_reach`** | Bersaglio a `1.7847 m` dal supporto del braccio (> `1.1000 m`): la base fissa si blocca a `0.684658 m` con `w_raw` che collassa a `1e-8` (stampato `0.000000`); il coordinamento a corpo intero a 6 DoF converge in soli `112` passi (`2.24 s`) a `0.000006 m`, con percorrenza della base `0.7255 m`, `min_w_raw = 2.546396` e `max_damping = 0.0` | **I DoF della base non ampliano soltanto lo spazio di lavoro**, ma mantengono l'intero braccio lontano dalle regioni singolari a bassa manipolabilità (qui $\sigma_{\min}$ resta sempre $\ge 0.9335 \gg 0.08$, per cui lo smorzamento adattivo non deve neppure intervenire). Nota: `w_raw` a base fissa riguarda il solo blocco $3\times 3$ del braccio e non va confrontato in scala assoluta col $3\times 6$ a 6 DoF, ma i rispettivi andamenti rispetto a una posa sana (`0.116 → 0` contro `2.546 → 2.555`) sono opposti |
| **`joint_limit_nullspace`** | Partendo vicino ai limiti articolari (`margin_min = 0.0795`) mantenendo fermo l'effettore finale: senza spazio nullo resta fermo; con $\lambda = 0$ la base scivola autonomamente di `0.1912 m` portando `margin_min` a **`0.1412`** (`H_lim: -0.083335 → -0.057152`) con perdita di velocità massima di appena `6.724e-17`; con $\lambda = 0.15$ il leakage sale di circa 13 ordini di grandezza a **`1.287e-03`** (deriva finale `0.000283 m`), mentre attivando l'attenuazione (`lambda_ref = 0.10`) la perdita per passo si riduce secondo $1/(1+1.5^2)$ a `0.000396` | La proiezione analitica nello spazio nullo è **rigorosamente ortogonale solo in assenza di smorzamento e a rango pieno**; in produzione, se si mantiene uno smorzamento elevato, occorre controllare la regione di attivazione tramite l'eq. $\eqref{eq:wbik-adaptive-damping}$ e attenuare $k_0$ |
| **`singularity_damping`** | Singolarità collineare esatta ($q_a = \mathbf{0}$): misurati $\sigma_3 = 0.0$, $w = 0.0$. Avviando vicino alla singolarità (`q_a = [0, 0.005, -0.005]`): con smorzamento minuscolo `1e-4` il rapporto di guadagno di picco raggiunge **`645.4139`** e il rapporto di superamento grezzo **`279.5257`**; lo smorzamento fisso `0.10` contiene il picco di guadagno a **`4.5688 ≤ 5.0`** (`1/(2×0.10)`), satura leggermente per soli `4` passi e converge a `0.001568 m` al passo `97`; lo smorzamento adattivo (`λ_max = 0.25, σ_thr = 0.08`) abbatte il picco di velocità da `616.2604` a `5.1557`, ma in `120` passi arriva solo a `0.007439 m` (senza scendere ancora sotto la soglia `0.005 m`) | **Un dettaglio di taratura spesso trascurato**: quando $\sigma_{\min}$ si avvicina a $\sigma_{\text{thr}} = 0.08$, lo smorzamento adattivo quadratico porta rapidamente $\lambda$ vicino a $0$, lasciando un guadagno non smorzato intorno a $1/\sigma_{\text{thr}} = 12.5$ (picco misurato `11.7964`), mentre un $\lambda_{\max} = 0.25$ elevato all'inizio rallenta l'uscita dalla singolarità — in pratica occorre bilanciare `sigma_thr` e `lambda_max` tra **soppressione dei picchi di velocità** e **rapidità di uscita dalla singolarità** |

## 5. Collegamenti nel sito e riferimenti di prima mano verificati \{#links-and-references}

### 5.1 Collegamenti bidirezionali nel repository \{#internal-links}

- **Raccordo con quest'area**: [← Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder) (formule di cinematica differenziale a corpo intero per base omnidirezionale e differenziale) · [← Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder#whole-body-nullspace) (stazionamento IRM, calibrazione hand-eye, visual servoing e macchina a stati RUA con ripristino dai guasti) · [Sandbox per sincronizzazione temporale dei sensori e verifica della proiezione estrinseca](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
- **Stack di controllo e risolutori**: [Capitolo 9 dei Controllori: Stack di controllo ottimo e pianificazione](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (passaggio graduale da DLS / spazio nullo didattici a dinamica 3D e ottimizzazione di traiettoria senza collisioni con Pinocchio / Crocoddyl / cuRobo) · [Controllori Capitolo 5: MPC](/docs/foundations/controllers/mpc) · [Sandbox di simulazione per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox)

### 5.2 Riferimenti bibliografici primari verificati \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
