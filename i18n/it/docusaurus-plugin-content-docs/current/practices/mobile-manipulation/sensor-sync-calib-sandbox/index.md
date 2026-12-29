---
title: "Sandbox per sincronizzazione temporale dei sensori e verifica della proiezione estrinseca"
sidebar_label: "Sandbox sincronizzazione e calibrazione sensori"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Sandbox a ciclo chiuso minimo nella sola libreria standard Python 3 per la calibrazione percettiva: deriva di clock affine e stima robusta MAD/Huber, contratto degli ingressi e interpolazione lineare limitata, SE(3)/REP-103 e soglia di ripiegamento nella distorsione Brown-Conrady, osservabilità AX=XB, sensibilità degli estrinseci a più profondità e guardie sui parametri in algebra di Lie SO(3)."
---

# Sandbox per sincronizzazione temporale dei sensori e verifica della proiezione estrinseca

Nella manipolazione mobile e nelle catene di percezione multisensore, i guasti più difficili da diagnosticare non dipendono quasi mai da un backend di ottimizzazione troppo semplice, bensì dal **mancato rispetto del contratto sui clock in ingresso, da picchi di scheduling che falsano la stima della deriva, da segni invertiti nell'inversione degli estrinseci, da polinomi di distorsione grandangolari che si ripiegano silenziosamente o da aggiornamenti online che aggirano le guardie sui limiti in algebra di Lie**. Limitandosi a leggere le equazioni teoriche, è facile incorrere in cinque punti ciechi ingegneristici:

1. **A parità di modello affine del clock, perché bastano pochi fotogrammi con picchi di scheduling del sistema operativo per deviare la pendenza dei minimi quadrati ordinari (OLS)?**
2. **Con timestamp d'epoca Unix prossimi a $1.7 \times 10^9\ \mathrm{s}$, perché la regressione diretta perde precisione significativa ed è necessario centrare prima i dati?**
3. **A quale raggio normalizzato i polinomi Brown-Conrady di un obiettivo grandangolare iniziano il «ripiegamento non monotono (fold-back)», e come intercettarlo esattamente con una derivata in forma chiusa?**
4. **Nella calibrazione mano-occhio $AX = XB$ con `max|AX - XB| ~ 1e-16`, perché la componente di traslazione può comunque risultare non osservabile a causa della degenerazione su un singolo asse di rotazione?**
5. **Usando differenze sugli angoli di Eulero per la guardia online sugli estrinseci, perché il controllo blocca falsamente o fallisce vicino al taglio a $\pm 180^\circ$ e al gimbal lock a $\pm 90^\circ$?**

A questo scopo, la presente sezione pratica fornisce in [`codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/`](https://github.com/datawhalechina/dive-into-embodied-ai/tree/master/codes/practices/mobile-manipulation/sensor-sync-calib-sandbox) una sandbox a ciclo chiuso minimo per la calibrazione percettiva scritta nella **sola libreria standard Python 3** (zero dipendenze di terze parti, senza GPU / ROS 2 / OpenCV / NumPy), collegata direttamente ai capitoli 2–4 della teoria sulla percezione nel sito e dotata di 14 test unitari deterministici in `unittest` e di una CLI con tre sottocomandi sperimentali.

:::note[Dichiarazione sui limiti di verifica e sull'origine dei parametri]
Questa sandbox è un **prototipo su sola CPU per la verifica minima a ciclo chiuso di clock sintetici e geometria rigida/di proiezione**; non esegue driver reali di camera o LiDAR, sincronizzazione hardware PTP/PPS, dati reali con rolling shutter / deskewing del moto punto per punto né calibrazione su robot reale di derive termiche.

I parametri riportati (`true_offset_ms = 30.0`, `true_skew_ppm = 50.0`, `jitter_std_s = 0.00015`, intrinseci `fx = fy = 800.0`, distorsione `k1 = -0.18, k2 = 0.03` e soglie di guardia `0.60° / 0.02 m / 2.50° / 0.05 m`) sono **parametri sintetici didattici deterministici allineati ai capitoli 2–4 di percezione**, e non rappresentano specifiche misurate in fabbrica di alcun sensore commerciale.
:::

## 1. Ruolo della sandbox e architettura dei moduli \{#architecture}

Seguendo la struttura piatta nella sola libreria standard dell'adiacente [Sandbox topologica VLN](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox), la sandbox è composta da 3 moduli eseguibili e 1 suite di test unitari deterministici:

```mermaid
flowchart TB
    CLI["run_sandbox.py<br/>--experiment {all,clock-sync,projection,guard-check} / --json"]
    CLK["clock_sync.py<br/>Contratto ingressi · OLS centrato · Theil-Sen/Huber/MAD · Interpolazione limitata"]
    PRJ["projection_calib.py<br/>SE(3)/REP-103 · Fold-back Brown-Conrady · AX=XB · Guardia SO(3)"]
    TEST["tests/test_sensor_sync_calib_sandbox.py<br/>14 unittest deterministici a zero dipendenze + audit AST"]

    CLI --> CLK
    CLI --> PRJ
    PRJ -->|"Riuso controllo numerico is_finite_real"| CLK
    TEST -.->|"Audit dipendenze AST e asserzioni di contratto"| CLI
    TEST -.->|"Test di clock e limiti d'interpolazione"| CLK
    TEST -.->|"Test geometria / osservabilità / guardie"| PRJ
```

| File | Responsabilità principale | Interfacce chiave |
| :--- | :--- | :--- |
| `clock_sync.py` | Modellazione affine di offset e deriva di clock, verifica del contratto degli ingressi, iniezione sintetica di picchi di scheduling, OLS e stima robusta MAD/Huber, interpolazione lineare limitata e formule di errore spazio-temporale al primo/secondo ordine | `ClockSample`, `validate_clock_samples`, `fit_affine_clock_ols`, `fit_affine_clock_robust`, `drift_accumulation_s`, `compute_timing_error_budget`, `interpolate_scalar_bounded`, `align_series_linear` |
| `projection_calib.py` | Catena $\mathrm{SE}(3)$ in convenzione a vettore colonna e inversa analitica, rotazione REP-103 `FLU <-> RDF`, proiezione pinhole e Brown-Conrady con rilevamento in forma chiusa del ripiegamento radiale, coerenza e osservabilità $AX = XB$, diagnostica delle perturbazioni a più profondità, guardia su distanza angolare geodetica in $\mathrm{SO}(3)$ | `CameraIntrinsics`, `rep103_optical_to_base`, `inv_se3`, `check_radial_monotonicity`, `project_point`, `verify_hand_eye_axxb`, `run_projection_perturbation_diagnosis`, `so3_exp`, `so3_log`, `evaluate_extrinsic_guard` |
| `run_sandbox.py` | CLI deterministica con output tabellare leggibile per esperimento o JSON strutturato `allow_nan=False`, con supporto a seme e sovrascrittura di offset/deriva/durata | `run_clock_sync_experiment`, `run_projection_experiment`, `run_guard_check_experiment`, `main` |
| `tests/test_sensor_sync_calib_sandbox.py` | Audit AST per zero dipendenze di terze parti, rifiuto sul contratto, precisione ad epoche grandi, scarto dei picchi, accumulo della deriva, buchi d'interpolazione, limiti di proiezione, leggi di scala di sensibilità, degenerazione mano-occhio, guardie a `±180°`/gimbal lock e determinismo bit-a-bit della CLI | `TestPureStdlib`, `TestClockSync`, `TestProjectionAndCalib`, `TestCLI` |

## 2. Allineamento teorico e derivazione degli algoritmi chiave \{#math-and-algorithms}

### 2.1 Modello affine centrato del clock e stima robusta MAD/Huber \{#clock-sync-model}

Riprendendo il modello affine del clock di [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency), sia $t_0$ l'istante di riferimento iniziale, $t_s(k)$ il timestamp grezzo del sensore e $t_h(k)$ il timestamp di riferimento dell'host. Definendo il tempo relativo $u_k = t_s(k) - t_0$ e la differenza di clock osservata $y_k = t_h(k) - t_s(k)$, l'equazione di mappatura può essere riscritta in forma centrata per prevenire la perdita di cifre significative per cancellazione alle grandi epoche:

$$
\begin{equation}\label{eq:ssc-affine-clock}
\begin{aligned}
t_h(k) &= t_0 + (1 + \alpha)\bigl(t_s(k) - t_0\bigr) + \Delta t_0 + \epsilon_k, \\
y_k &= t_h(k) - t_s(k) = \Delta t_0 + \alpha\,u_k + \epsilon_k
\end{aligned}
\end{equation}
$$

Significato e unità di misura dei simboli nell'equazione $\eqref{eq:ssc-affine-clock}$:

| Simbolo | Significato e unità di misura | Note implementative |
| :--- | :--- | :--- |
| $t_0, t_s(k), t_h(k)$ | Istante iniziale di riferimento, timestamp di campionamento del sensore e timestamp di riferimento dell'host ($\mathrm{s}$) | Prima della stima passano attraverso `validate_clock_samples`, che filtra valori non finiti, `bool`, timestamp nulli/negativi, non monotoni ed età del fotogramma negative o scadute |
| $u_k, y_k$ | Durata relativa di campionamento e scarto di clock osservato direttamente ($\mathrm{s}$) | Sottrarre $t_0$ evita che i termini quadratici sull'ordine dell'epoca Unix ($\sim 1.7 \times 10^9\ \mathrm{s}$) perdano cifre significative |
| $\alpha, \Delta t_0$ | Tasso di deriva di clock (skew di clock / drift, adimensionale, spesso espresso in $\mathrm{ppm}=10^{-6}$) e offset fisso a $t_0$ ($\mathrm{s}$) | Su una durata $T$, lo scostamento accumulato è $\alpha T$; ad es. $50\ \mathrm{ppm} \times 3600\ \mathrm{s} = 180.0\ \mathrm{ms}$ |
| $\epsilon_k$ | Jitter casuale gaussiano e picchi asimmetrici positivi di scheduling ($\mathrm{s}$) | I picchi di accodamento del driver o arbitraggio risultano distorti verso valori positivi e deviano fortemente la pendenza OLS |

Assegnati pesi non negativi $w_k$, indicando le medie pesate con $\bar{u} = \frac{\sum w_k u_k}{\sum w_k}$ e $\bar{y} = \frac{\sum w_k y_k}{\sum w_k}$, la soluzione in forma chiusa dei minimi quadrati pesati centrati è:

$$
\begin{equation}\label{eq:ssc-centered-ols}
\hat{\alpha} = \frac{\sum_k w_k (u_k - \bar{u})(y_k - \bar{y})}{\sum_k w_k (u_k - \bar{u})^2},
\qquad
\widehat{\Delta t}_0 = \bar{y} - \hat{\alpha}\bar{u}
\end{equation}
$$

Per impedire che picchi unilaterali di scheduling contaminino il punto iniziale già al primo passo, `fit_affine_clock_robust` esegue una procedura deterministica in tre stadi:

1. **Inizializzazione deterministica con pendenza mediana di Theil-Sen**: calcola la mediana delle pendenze su coppie con timestamp strettamente crescenti $(i, j)$ ottenendo $\alpha^{(0)}$, quindi ricava la mediana dell'intercetta $\Delta t_0^{(0)}$ (nessuna casualità; converge stabilmente finché la frazione di outlier resta sotto circa il $29\%$);
2. **Scala MAD e iterazioni IRLS di Huber**: calcola i residui $r_k = y_k - (\Delta t_0 + \alpha u_k)$, stima la scala robusta con $\hat{\sigma} = \max\bigl(1.4826\,\operatorname{median}|r_k - \operatorname{median}(r)|,\; 10^{-9}\bigr)$, imposta la soglia $\delta = 1.345\,\hat{\sigma}$ e assegna pesi $w_k = 1$ (per $|r_k|\le \delta$) oppure $\delta / |r_k|$ (per $|r_k| > \delta$), iterando la $\eqref{eq:ssc-centered-ols}$ fino a quando la variazione dei parametri scende sotto `1e-12`;
3. **Esclusione degli outlier tramite MAD e ri-fit sugli inlier**: scarta i frame anomali che soddisfano $|r_k - \operatorname{median}(r)| > 3.5\,\hat{\sigma}$, esegue un fit OLS non pesato e privo di bias sul solo insieme degli inlier e restituisce contestualmente gli indici esclusi e il `RMSE` sugli inlier.

Inoltre, per qualsiasi istante interrogato $t_q$, `interpolate_scalar_bounded` individua mediante ricerca binaria la coppia adiacente $t_i \le t_q \le t_{i+1}$ e **rifiuta rigorosamente** il calcolo quando $t_q$ esce dagli estremi della sequenza (`out_of_bounds`) oppure quando il divario tra frame adiacenti supera `max_gap_s` (`gap_exceeds_limit`), vietando estrapolazioni silenziose o interpolazioni lineari attraverso buchi di perdita pacchetti.

### 2.2 Catena SE(3), criterio analitico di ripiegamento nella distorsione Brown-Conrady e osservabilità AX=XB \{#projection-and-axxb}

Riprendendo [Estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection#se3-and-frame-conventions), `projection_calib.py` adotta rigorosamente la convenzione a vettore colonna $T_{CL} = T_{BC}^{-1} T_{BL}$ con inversione analitica $[R^\top,\; -R^\top \mathbf{t};\; \mathbf{0}^\top,\; 1]$ (prevenendo il frequente errore di scrivere semplicemente $-\mathbf{t}$), integra la matrice di rotazione frontale REP-103 $R_{\text{base},\text{opt}}$ e ne verifica a runtime ortogonalità $R^\top R = I_3$ e determinante $\det(R)=+1$.

Nella proiezione diretta pinhole e Brown-Conrady, oltre al controllo rigoroso $Z_C > Z_{\min} > 0$ (per evitare il ribaltamento di punti dietro la camera) e ai limiti del piano immagine $0 \le u < W,\; 0 \le v < H$, la sandbox fornisce un criterio in forma chiusa contro il **ripiegamento non monotono (fold-back)** del polinomio di distorsione a grande campo visivo: posto $u = r^2 = x_n^2 + y_n^2$, la mappa di distorsione radiale $f(r) = r(1 + k_1 r^2 + k_2 r^4 + k_3 r^6)$ resta strettamente crescente su $[0, r^2]$ se e solo se la sua derivata rimane sempre positiva:

$$
\begin{equation}\label{eq:ssc-radial-fold}
g(u) \equiv f'(\sqrt{u}) = 1 + 3 k_1 u + 5 k_2 u^2 + 7 k_3 u^3 > 0,
\qquad
\forall\, u \in [0,\, r^2]
\end{equation}
$$

Poiché nella $\eqref{eq:ssc-radial-fold}$ la funzione $g(u)$ è un polinomio cubico in $u$, i suoi punti stazionari si enumerano esattamente risolvendo l'equazione di secondo grado $g'(u) = 3 k_1 + 10 k_2 u + 21 k_3 u^2 = 0$. Confrontando il valore minimo di $g(u)$ agli estremi $\{0, r^2\}$ e nelle eventuali radici reali interne all'intervallo, appena $\min g(u) \le 0$ il modulo individua per bisezione il primo raggio di ripiegamento $r_{\text{fold}}$ e rifiuta il punto (contrassegnandolo come `radial_distortion_fold_back`). Ad esempio, nel caso puro $k_1 = -0.45$, il raggio critico analitico vale $r_{\text{fold}} = 1 / \sqrt{3 \times 0.45} \approx 0.8607$.

Nell'audit di coerenza mano-occhio, per le coppie di moto relativo eye-in-hand $A_k = (T_{BE}^{(j)})^{-1} T_{BE}^{(i)}$ e $B_k = T_{CT}^{(j)}(T_{CT}^{(i)})^{-1}$, oltre a verificare `max|A_k X - X B_k|` e l'invariante angolare di similitudine $|\theta(A_k) - \theta(B_k)|$, il modulo accumula esplicitamente la matrice normale delle traslazioni:

$$
M^\top M = \sum_k (R_{A_k} - I_3)^\top (R_{A_k} - I_3) \in \mathbb{R}^{3 \times 3}
$$

e ne calcola autovalore minimo, autovalore massimo e numero di condizionamento mediante rotazioni classiche di Jacobi nella sola libreria standard. Quando l'eccitazione coinvolge un solo asse di rotazione (come una svolta planare pura attorno all'asse $z$), $\lambda_{\min}(M^\top M) = 0$: anche con residuo prossimo allo zero di macchina, il sistema viene correttamente classificato come **`observable = False`**.

### 2.3 Guardia sulla distanza angolare geodetica in algebra di Lie SO(3) \{#so3-param-guard}

Riprendendo [Calibrazione online, valutazione e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis#lie-algebra-param-guards), la guardia vincola congiuntamente la **variazione per singolo passo rispetto alla versione precedente** e la **variazione cumulata rispetto all'ancora affidabile**:

$$
\begin{equation}\label{eq:ssc-so3-guard}
\begin{aligned}
\theta_{\text{step}} &= \bigl\|\operatorname{Log}(R_{\text{prev}}^\top R_{\text{cand}})^\vee\bigr\|_2 \le \theta_{\text{step}}^{\max}, \qquad
d_{\text{step}} = \|\mathbf{t}_{\text{cand}} - \mathbf{t}_{\text{prev}}\|_2 \le d_{\text{step}}^{\max}, \\
\theta_{\text{cum}} &= \bigl\|\operatorname{Log}(R_{\text{anchor}}^\top R_{\text{cand}})^\vee\bigr\|_2 \le \theta_{\text{cum}}^{\max}, \qquad
d_{\text{cum}} = \|\mathbf{t}_{\text{cand}} - \mathbf{t}_{\text{anchor}}\|_2 \le d_{\text{cum}}^{\max}
\end{aligned}
\end{equation}
$$

`so3_log` risolve con stabilità numerica su tre rami in funzione dell'angolo: sviluppo di Taylor per $\theta < 10^{-6}$ così da evitare $0/\sin 0$; formula regolare $\theta/(2\sin\theta)$ nell'intervallo ordinario; e, in prossimità di $\pi$ ($\theta \ge \pi - 10^{-4}$), estrazione dell'asse unitario dal massimo elemento diagonale di $(R + I_3)/2$ con determinazione del segno dalla parte antisimmetrica, garantendo l'angolo geodetico minimo esatto sia attorno al taglio `±180°` sia in prossimità del gimbal lock `pitch = ±90°`.

## 3. Risultati di verifica sperimentale: sola CPU · Python 3.14.5 \{#experiments}

Tutti gli output seguenti sono stati raccolti localmente in `codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/` eseguendo `Python 3.14.5` (zero pacchetti di terze parti).

### 3.1 Test unitari deterministici (14 su 14 superati) \{#unit-tests}

Output reale del comando `python3 -m unittest discover -s tests -v`:

```text
test_cli_bit_determinism_all_experiments_and_json (test_sensor_sync_calib_sandbox.TestCLI.test_cli_bit_determinism_all_experiments_and_json) ... ok
test_cli_human_readable_output (test_sensor_sync_calib_sandbox.TestCLI.test_cli_human_readable_output) ... ok
test_50ppm_one_hour_accumulation_and_error_budget (test_sensor_sync_calib_sandbox.TestClockSync.test_50ppm_one_hour_accumulation_and_error_budget) ... ok
test_bounded_linear_interpolation_and_rejections (test_sensor_sync_calib_sandbox.TestClockSync.test_bounded_linear_interpolation_and_rejections) ... ok
test_input_validity_contract_rejects_bad_samples (test_sensor_sync_calib_sandbox.TestClockSync.test_input_validity_contract_rejects_bad_samples) ... ok
test_noiseless_affine_estimation_exact_at_large_epoch (test_sensor_sync_calib_sandbox.TestClockSync.test_noiseless_affine_estimation_exact_at_large_epoch) ... ok
test_robust_mad_huber_rejects_scheduling_spikes (test_sensor_sync_calib_sandbox.TestClockSync.test_robust_mad_huber_rejects_scheduling_spikes) ... ok
test_hand_eye_axxb_precision_and_observability (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_hand_eye_axxb_precision_and_observability) ... ok
test_pinhole_fov_and_brown_conrady_projection (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_pinhole_fov_and_brown_conrady_projection) ... ok
test_projection_rejects_behind_camera_fov_and_foldback (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_projection_rejects_behind_camera_fov_and_foldback) ... ok
test_se3_chain_rep103_and_exact_inverse (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_se3_chain_rep103_and_exact_inverse) ... ok
test_so3_log_exp_and_geodesic_guard_boundaries (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_so3_log_exp_and_geodesic_guard_boundaries) ... ok
test_yaw_translation_sensitivity_scaling_laws (test_sensor_sync_calib_sandbox.TestProjectionAndCalib.test_yaw_translation_sensitivity_scaling_laws) ... ok
test_zero_third_party_dependencies (test_sensor_sync_calib_sandbox.TestPureStdlib.test_zero_third_party_dependencies) ... ok

----------------------------------------------------------------------
Ran 14 tests in 0.351s

OK
```

Nota: `test_noiseless_affine_estimation_exact_at_large_epoch` verifica simultaneamente un clock monotono locale (`t0 = 100.0 s`, residuo massimo `< 1e-12 s`) e la scala dell'epoca Unix (`t0 = 1.7e9 s`, dove 1 ULP in IEEE-754 `float64` vale circa `2.38e-7 s` e il residuo dopo centratura resta `< 5e-7 s`), mostrando in modo diretto perché la centratura è indispensabile contro la degenerazione numerica alle grandi epoche.

### 3.2 Output comparativo completo della CLI (`--experiment all`) \{#cli-output}

Estratto diretto da `python3 run_sandbox.py --experiment all`:

```text
Sensor Sync & Extrinsic Calibration Sandbox (Python 3.14.5)

[clock-sync] total=125 accepted=120 rejected=5 reasons={'negative_frame_age': 1, 'non_finite_or_bool_stamp': 1, 'non_monotonic_sensor': 1, 'non_positive_stamp': 1, 'stale_frame_age': 1}

=== Affine Clock Estimation (true offset=30.0 ms, skew=50.0 ppm + 5 spikes) ===
method         | offset_ms | offset_err_ms | skew_ppm | skew_err_ppm | outliers | rmse_ms
---------------+-----------+---------------+----------+--------------+----------+--------
centered_ols   | 30.6212   | 0.6212        | 57.2178  | 7.2178       | 0        | 5.1106 
mad_huber_irls | 29.9919   | -0.0081       | 50.2502  | 0.2502       | 5        | 0.1366 
drift_accumulation: 50.0 ppm * 3600.0 s = 180.0 ms
timing_error_budget (dt=30 ms, v=1.5 m/s, w=0.35 rad/s): dx=4.5 cm, dtheta=0.6016 deg, dy_2nd=0.2362 mm
robust_outlier_indices=[18, 42, 67, 89, 105]

=== Bounded Linear Alignment Demo ===
t_query_s | accepted | reason            | value
----------+----------+-------------------+------
-0.05     | False    | out_of_bounds     | None 
0.15      | True     | interpolated      | 1.3  
0.6       | False    | gap_exceeds_limit | None 
1.05      | False    | out_of_bounds     | None 

[projection] REP-103 det=1.0 ortho_err=0.00e+00 se3_inv_err=0.00e+00 HFOV=77.32 deg VFOV=48.46 deg

=== Multi-Depth Perturbation Diagnosis ===
depth_m | yaw_metric_mean_cm | yaw_px_mean | ty_px_mean | no_distortion_px_max | analytic_yaw_metric_cm | analytic_yaw_px | analytic_ty_px
--------+--------------------+-------------+------------+----------------------+------------------------+-----------------+---------------
2.0     | 3.49               | 14.16       | 19.43      | 6.6                  | 3.49                   | 13.96           | 20.0          
5.0     | 8.73               | 14.0        | 7.96       | 0.43                 | 8.73                   | 13.96           | 8.0           
10.0    | 17.45              | 13.97       | 4.0        | 0.05                 | 17.46                  | 13.96           | 4.0           
20.0    | 34.9               | 13.97       | 2.0        | 0.01                 | 34.91                  | 13.96           | 2.0           
30.0    | 52.36              | 13.96       | 1.33       | 0.0                  | 52.37                  | 13.96           | 1.33          
boundary_checks: behind=behind_or_on_camera_plane, out_of_fov=out_of_fov (u=1856.0), fold_back=radial_distortion_fold_back (r_fold=0.8607, min_df=-0.6335)
AX=XB full_rank: max|AX-XB|=2.22e-16, lambda_min=0.223211, observable=True
AX=XB single_axis: max|AX-XB|=2.22e-16, lambda_min=0.00e+00, observable=False

[guard-check] limits={'max_step_rot_deg': 0.6, 'max_step_trans_m': 0.02, 'max_cum_rot_deg': 2.5, 'max_cum_trans_m': 0.05}

=== SO(3) Geodesic Parameter Guard Cases ===
case                 | guard_ok | step_rot_deg | step_trans_m | cum_rot_deg | cum_trans_m | violated_rules       
---------------------+----------+--------------+--------------+-------------+-------------+----------------------
nominal_within_guard | True     | 0.45         | 0.0045       | 0.85        | 0.0098      | []                   
step_rot_rejected    | False    | 1.2          | 0.001        | 1.6         | 0.0063      | ['step_rot_exceeded']
cum_rot_rejected     | False    | 0.4          | 0.0          | 2.75        | 0.0         | ['cum_rot_exceeded'] 
yaw_wrap_180_ok      | True     | 0.4          | 0.0          | 0.4         | 0.0         | []                   
gimbal_pitch90_ok    | True     | 0.3          | 0.0          | 0.3         | 0.0         | []                   
```

### 3.3 Interpretazione dei risultati sperimentali chiave \{#key-findings}

1. **Divario tra OLS e stima robusta in presenza di picchi di scheduling**: iniettando appena 5 picchi di scheduling positivi (18–32 ms) su 120 campioni validi, l'errore di offset di `centered_ols` sale a **`+0.6212 ms`** e quello di deriva a **`+7.2178 ppm`** (RMSE complessivo `5.1106 ms`); al contrario, `mad_huber_irls` (8 iterazioni) identifica con precisione e richiamo al 100% tutti i 5 indici anomali `[18, 42, 67, 89, 105]`, comprimendo l'errore di offset a **`-0.0081 ms`** e l'errore di deriva a **`+0.2502 ppm`** (RMSE sugli inlier **`0.1366 ms`**).
2. **Deriva accumulata in un'ora senza azzeramento e bilancio spazio-temporale**: `50.0 ppm × 3600.0 s = 180.0 ms` coincide esattamente con il valore teorico; con $v = 1.5\ \mathrm{m/s}$, $\omega_z = 0.35\ \mathrm{rad/s}$ e latenza residua di $30\ \mathrm{ms}$, lo scostamento longitudinale lungo la rotta è `4.5 cm`, il ritardo di fase di rotta è `0.6016 deg` e lo scostamento laterale al secondo ordine in curva è `0.2362 mm` (l'output JSON registra inoltre `residual_max_abs_s = 1.72e-14` per l'OLS di riferimento privo di rumore e un residuo assoluto massimo sugli inlier di `0.3929 ms` per `mad_huber_irls`).
3. **Limiti di proiezione e lacune di osservabilità vanno modellati esplicitamente**: la diagnostica a più profondità riproduce fedelmente le leggi di scala di [Estrinseci e proiezione §6](/docs/foundations/perception/sensor-projection#projection-experiment) (lo scostamento laterale 3D per `1° yaw` cresce da `3.49 cm @ 2 m` a `52.36 cm @ 30 m` mantenendo una deviazione in pixel pressoché costante attorno a `14 px`; lo scostamento in pixel per `5 cm` di traslazione decade da `19.43 px @ 2 m` a `1.33 px @ 30 m`). Al tempo stesso, la coppia degenerata `single_axis` mostra `max|AX - XB| = 2.22e-16` ma autovalore minimo `lambda_min = 0.00e+00`, dimostrando che «residuo piccolo» non equivale affatto a «estrinseci univocamente determinabili».
4. **La guardia su algebra di Lie elimina le patologie degli angoli di Eulero**: in `cum_rot_rejected`, una variazione per singolo passo di soli `0.4°` (sotto il limite di passo `0.6°`) viene comunque bloccata dal tetto cumulato `2.5°` (`2.75°`); al contempo, nei due scenari critici per gli angoli di Eulero `yaw_wrap_180_ok` (`+179.8° -> -179.8°`) e `gimbal_pitch90_ok` (`pitch = +90°`), la guardia sulla distanza angolare geodetica restituisce esattamente `0.4°` e `0.3°` autorizzando l'aggiornamento.

La modalità JSON include inoltre il dettaglio completo di `noiseless_ols` e delle metriche mano-occhio su rotazione, traslazione e numero di condizionamento (nel gruppo `full_rank` misurato: `max_rot_err_deg = 5.80e-15`, `max_trans_err_m = 1.65e-16`, `max_angle_diff_deg = 7.11e-15`, `condition_number = 3.5636`); due invocazioni in sottoprocessi separati di `--experiment all --json` sono verificate dai test unitari come identiche byte per byte.

## 4. Comandi per la riproduzione in un clic \{#reproduce}

```bash
cd codes/practices/mobile-manipulation/sensor-sync-calib-sandbox

# 1. Eseguire tutti i 14 test unitari deterministici (incluso audit AST a zero dipendenze)
python3 -m unittest discover -s tests -v

# 2. Eseguire tutti e tre i gruppi sperimentali (tabelle leggibili)
python3 run_sandbox.py --experiment all

# 3. Eseguire un singolo sottesperimento o esportare JSON strutturato deterministico
python3 run_sandbox.py --experiment all --json
python3 run_sandbox.py --experiment clock-sync --offset-ms 30 --skew-ppm 50
python3 run_sandbox.py --experiment projection
python3 run_sandbox.py --experiment guard-check
```

## 5. Limiti di verifica e letture correlate \{#references}

:::caution[Avvertenza sui limiti ingegneristici]
Questa sandbox isola volutamente driver hardware reali, rumore nella rilevazione degli spigoli del bersaglio ottico di calibrazione, rolling shutter, motion blur punto per punto del LiDAR, deriva termica dell'IMU e modelli di accodamento su reti CAN/Ethernet, al fine di consolidare a basso costo **verifica del contratto temporale, stima robusta della deriva di clock, rifiuto ai limiti della proiezione, audit di osservabilità mano-occhio e logiche di guardia su $\mathrm{SO}(3)$**. La messa in servizio di un robot reale per manipolazione mobile richiede comunque: sincronizzazione hardware PTP/PPS/trigger, calibrazione sul campo con copertura a breve/media/lunga distanza ed eccitazione multi-asse, accettazione tramite riproiezione su campioni holdout e una pipeline di rilascio controllato con scrittura atomica e rollback automatico.
:::

- Percorso teorico principale: [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection) · [Calibrazione online, valutazione e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis)
- Esperimento interattivo: [Laboratorio interattivo di calibrazione dei sensori](/perception/sensor-calibration-playground) (attualmente in cinese)
- Sandbox della stessa serie nella sola libreria standard: [Sandbox topologica VLN](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox) · [Sandbox impedenza e forze bimanuali](/docs/practices/robot-arm/bimanual-impedance-sandbox)
