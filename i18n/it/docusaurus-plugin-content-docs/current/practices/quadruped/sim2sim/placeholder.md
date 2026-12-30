---
title: "Guida pratica alla validazione Sim2Sim"
sidebar_position: 3
displayed_sidebar: practicesQuadrupedSidebar
description: "Manuale sistematico di allineamento per il trasferimento di politiche di robot legged tra motori fisici (Isaac Lab / MJX / SB3 → MuJoCo / stack ufficiale / WASM nel browser): mappatura dei giunti, convenzione dei quaternioni, normalizzazione delle osservazioni, risolutore e attrito, buffer di ritardo FIFO dell'attuatore, verifica ONNX a tre livelli e confronti misurati nel repository."
---

# Guida pratica alla validazione Sim2Sim

Prima di eseguire il flashing di una politica di apprendimento per rinforzo direttamente sul robot reale, il **Sim2Sim (trasferimento zero-shot tra simulatori)** rappresenta lo «stress test» a costo più basso ed efficace per smascherare bug ingegneristici latenti. Se già tra due motori fisici la politica devia, vibra o cade, il deployment diretto sull'hardware reale fallirà quasi certamente.

:::note[Dichiarazione sul perimetro di verifica]
Tutti i parametri, gli indici, i dati misurati e i percorsi dei sorgenti presenti in questo manuale sono tracciabili ai modelli, agli script e ai capitoli già archiviati in questo repository e **non contengono curve di addestramento, valori di benchmark o risultati su robot reali fabbricati**. L'ablazione del ritardo `0 / 20 / 40 ms` tratta da `servo-gait-cmaes` è un esperimento in pura simulazione su MuJoCo `3.7.0` (**non ancora verificato ad anello chiuso su hardware quadrupede reale**); gli snippet Python riportati più avanti per mappatura generica per nome, coda di ritardo e verifica a tre livelli sono scheletri concettuali di riferimento riutilizzabili e **non sono stati eseguiti localmente su framework di addestramento esterni (Isaac Lab / PhysX / GPU MJX)**. Per la calibrazione su hardware reale e le procedure di messa in sicurezza all'avvio, prosegui con la [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder).
:::

## 1. Perché eseguire la validazione Sim2Sim? \{#why-sim2sim}

I simulatori di addestramento (come Isaac Lab, MuJoCo MJX, MuJoCo Warp), per massimizzare il throughput, adottano spesso corpi di collisione semplificati, un numero ridotto di iterazioni del risolutore e passi di controllo sincroni idealizzati; al contrario, il simulatore di deployment o il runtime su robot reale (come MuJoCo C++ nativo, `unitree_mujoco` + DDS oppure `@mujoco/mujoco` WASM nel browser di questo progetto) si avvicina molto di più all'hardware reale per **risoluzione dei contatti, percorso degli attuatori, ordine dei sensori e latenza di comunicazione**.

Questo repository integra e archivia già diverse catene di trasferimento reali tra motori fisici e runtime differenti:

| Catena di trasferimento | Piattaforma | Formato politica / modello | Metodo di verifica | Ingresso pratico nel repository |
| :--- | :--- | :--- | :--- | :--- |
| **MuJoCo MJX / JAX → stack ufficiale `unitree_mujoco` + controllore C++** | Unitree Go2 | ONNX (`Sub`/`Div` integrati, `opset 17`) + `deploy.yaml` | Contratto statico su 256 campioni $\mu \pm 3\sigma$ (`< 1e-5`) + confronto di inseguimento velocità ad anello chiuso | [Esportazione ONNX Go2 e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) |
| **MuJoCo MJX → MuJoCo WASM nel browser** | Unitree Go2 | `policies/go2/velocity/v0/exported/policy.onnx` + `scene_go2.xml` | Regressione automatica ad anello chiuso su 5 comandi a 50 Hz (1500 inferenze) | [Laboratorio di simulazione online](/simulation) & `simulation/runtime/go2.mjs` |
| **Isaac Lab (PhysX 5) → MuJoCo nativo** | Bipede su ruote Flamingo | ONNX (`EmpiricalNormalization` fusa, `opset 11`) | Errore TorchScript vs ORT `< 1e-5` + anello chiuso a 50 Hz con teleoperazione da tastiera | [Esportazione politica Flamingo e Sim2Sim in MuJoCo](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese) |
| **SB3 PyTorch (Python MuJoCo) → MuJoCo WASM nel browser** | Pupper v3 | ONNX (senza normalizzazione, `Clip[-1,1]`, `opset 17`) + `config.json` | **Verifica del contratto numerico ONNX su 256 campioni gaussiani (`< 1e-5`) + 3 fixture fisiche multi-imbardata (`reference.json`)** | [Laboratorio di simulazione online](/simulation) & `scripts/export-pupper-web.py` |
| **URDF ufficiale → modello a catena chiusa MuJoCo / WASM nel browser** | Petoi Quaddle | MJCF a quadrilatero articolato `<equality><connect>` + libreria abilità / Residual PPO | Confronto tra Python `3.16.0` locale e `@mujoco/mujoco@3.16.0` WASM web (i primi test GPU VLA usavano `3.8.1`) | [Modellazione gemello digitale Quaddle](/docs/practices/quadruped/quaddle-mujoco/modeling) (attualmente in cinese) & [Appendice C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes) (attualmente in cinese) |
| **TorchScript LSTM stateful → WASM nel browser** | Unitree G1 / H1 / H1-2 | ONNX stateless (interfaccia esplicita `obs, h_in, c_in`, G1 da `127 KB`) | G1 su 9 snapshot MuJoCo con `max_err = 1.19e-6` + regressione su 5 comandi e spinta laterale `0.55 m/s` | [Sim2Sim G1 e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (attualmente in cinese) & `simulation/runtime/g1.mjs` |

> **Nota di errata corrige (criterio di verifica Pupper v3)**: il flusso reale di `scripts/export-pupper-web.py` non consiste in «256 gruppi di allineamento fisico di riferimento», bensì in due verifiche complementari: ① campionamento normale standard `rng.normal(0, 1, (256, 53))` (seme `42`) per eseguire la **verifica statica del contratto numerico ONNX su 256 campioni** (`maxActionError = 1.5497e-06` archiviato in `provenance.json`); ② esecuzione di `mj_forward` in tre angoli di imbardata `yaw ∈ [0, 0.7, -0.4] rad` per generare **3 fixture fisiche multi-imbardata (`reference.json`)** in `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/web/reference.json`, confrontate poi elemento per elemento su `observation` e `action` lato WASM nel browser da `scripts/check-simulation-models.mjs` (soglia `< 1e-5`).

```mermaid
flowchart LR
    T["Simulatore di training (Isaac Lab / MJX / SB3)"] --> C1["1. Mappatura per nome giunti e attuatori"]
    C1 --> C2["2. Quaternioni / gravità proiettata / assi"]
    C2 --> C3["3. Scala / normalizzazione integrata / storia e stati"]
    C3 --> C4["4. Risolutore / attrito / vincoli a catena chiusa"]
    C4 --> C5["5. Periodo controllo / anello PD / ritardo FIFO"]
    C5 --> C6["6. Verifica ONNX a 3 livelli e diff per frame"]
    C6 --> R["Runtime target (MuJoCo / stack ufficiale / WASM)"]
```

## 2. Sei cause frequenti di fallimento Sim2Sim e manuale di allineamento \{#pitfalls}

Nelle prove pratiche la grande maggioranza dei fallimenti Sim2Sim non deriva da una scarsa generalizzazione della politica, bensì da un **disallineamento del contratto d'interfaccia tra addestramento e deployment**. Le sei sottosezioni seguenti analizzano ciascuna causa in ordine di priorità diagnostica.

### 2.1 Mappatura dell'ordine di giunti e attuatori (BFS vs. DFS) e binding per nome \{#joint-mapping}

Il disallineamento dell'ordine dei giunti è il nemico numero uno del Sim2Sim. Strumenti diversi che esportano lo stesso robot possono adottare una **visita in profondità (DFS, completando una gamba prima della successiva)**, una **visita in ampiezza (BFS, alternando destra e sinistra per livello articolare)** oppure l'**ordine degli slot motore dell'SDK del produttore**; inoltre il giunto libero della base flottante `<freejoint>` occupa in testa `qpos[0:7]` (3 componenti di posizione + 4 di quaternione) e `qvel[0:6]` (3 di velocità lineare + 3 di velocità angolare).

I tre casi di disallineamento e mappatura più rappresentativi del repository sono i seguenti:

| Piattaforma e file | Ordine giunti in training / politica | Ordine nel simulatore target / SDK | Mappatura chiave e trappole frequenti |
| :--- | :--- | :--- | :--- |
| **Unitree Go2** (`go2.xml`, `go2_constants.py` vs `scene_go2.xml`, `deploy_config.py`) | `FL / FR / RL / RR` (`hip → thigh → calf` per gamba, 12 DoF) | `FR / FL / RR / RL` (`<actuator>` di `scene_go2.xml` e `SDK_JOINT_ORDER`) | `deploy.yaml` specifica `joint_ids_map: [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]`, indicando da quale indice del vettore azione della politica attinge ciascuno slot SDK |
| **Bipede su ruote Flamingo** (Isaac Lab vs `flamingo_torque.xml`) | BFS alternato sinistra/destra: `[L_hip, R_hip, L_sh, R_sh, L_leg, R_leg, L_whl, R_whl]` | Ordine d'albero DFS: gamba sinistra `qpos[7..10]`, `qvel[6..9]` → gamba destra `qpos[11..14]`, `qvel[10..13]` | Occorre riordinare con `qpos[[7, 11, 8, 12, 9, 13]]` (escludendo i due angoli ruota continui 10 e 14) e `qvel[[6, 10, 7, 11, 8, 12, 9, 13]]`; inoltre verificare riga per riga l'ordine dei tag `<motor>` |
| **Pupper v3** (`pupper_v3.xml` vs CS123 `skeleton.xml`) | `front_r / front_l / back_r / back_l`, `_1 / _2 / _3` per gamba | Idem, con catena reale **`HFE (±Y) → HAA (-X) → KFE (±Y)`** | **Avvertenza**: lo scheletro semplificato `skeleton.xml` usato in [CS123 Capitolo 4](/docs/practices/quadruped/cs123/quadruped-mjcf) (attualmente in cinese) §4.7.2 per lo sweep morfologico adotta `HAA (X) → HFE (Y) → KFE (Y)` e l'ordine `FL / FR / RL / RR`: non mescolarlo mai con il `pupper_v3.xml` dell'hardware reale |

**Regola ingegneristica**: è severamente vietato codificare a mano corrispondenze come `qpos[7:19]` o `ctrl[i]`. Seguendo l'approccio di `simulation/runtime/go2.mjs`, `pupper.mjs` e `g1.mjs`, eseguire il **binding per nome** all'inizializzazione tramite `mj_name2id` e `actuator_trnid` con asserzioni rigorose:

```python
import mujoco
import numpy as np


def bind_joints_by_name(
    model: mujoco.MjModel,
    policy_joint_names: list[str],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Risolve gli offset qpos/qvel di MuJoCo e gli indici degli attuatori dai nomi giunto della politica; fallisce subito su assenze o duplicati."""
    if len(policy_joint_names) != len(set(policy_joint_names)):
        raise ValueError("policy_joint_names contains duplicate entries.")

    qpos_adr, dof_adr, act_ids = [], [], []
    # Per attuatori mjTRN_JOINT, actuator_trnid[:, 0] memorizza l'ID del giunto pilotato
    joint_to_act: dict[int, int] = {}
    for act_id in range(model.nu):
        trn_type = int(model.actuator_trntype[act_id])
        if trn_type != int(mujoco.mjtTrn.mjTRN_JOINT):
            continue
        jid = int(model.actuator_trnid[act_id, 0])
        if jid in joint_to_act:
            raise ValueError(f"Multiple actuators target joint id={jid}.")
        joint_to_act[jid] = act_id

    for name in policy_joint_names:
        jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, name)
        if jid < 0:
            raise KeyError(f"Joint '{name}' not found in MuJoCo model.")
        if jid not in joint_to_act:
            raise KeyError(f"No joint actuator bound to '{name}' (id={jid}).")
        qpos_adr.append(int(model.jnt_qposadr[jid]))
        dof_adr.append(int(model.jnt_dofadr[jid]))
        act_ids.append(joint_to_act[jid])

    return (
        np.asarray(qpos_adr, dtype=np.int32),
        np.asarray(dof_adr, dtype=np.int32),
        np.asarray(act_ids, dtype=np.int32),
    )
```

> Per la tabella dettagliata degli indici di Go2 e la generazione automatica di `deploy.yaml` vedi `codes/practices/amd/unitree-rl-mjx/src/unitree_rl_mjx/export/deploy_config.py`; per le tabelle complete di slicing DFS/BFS di Flamingo vedi [Flamingo Capitolo 4](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim#five-pitfalls) (attualmente in cinese).

### 2.2 Convenzione dei quaternioni (`[w, x, y, z]` vs. `[x, y, z, w]`), segni degli assi e contratto della velocità angolare \{#frames-quaternions}

Un singolo scambio nell'ordine delle componenti del quaternione o una trasposta mancata possono passare inosservati in un test sul posto a `yaw = 0`, ma appena il robot ruota (es. `yaw = ±0.7 rad`) provocano il ribaltamento immediato.

**(1) Ordine dei quaternioni: `[w, x, y, z]` vs `[x, y, z, w]`**

- **MuJoCo** (`data.qpos[3:7]`, sensore `framequat`) e **Isaac Lab** (`isaaclab.utils.math`) adottano in modo uniforme **`[w, x, y, z]`** con la parte scalare per prima;
- **Messaggi ROS / ROS 2** e **`scipy.spatial.transform.Rotation.from_quat()`** adottano per impostazione predefinita **`[x, y, z, w]`** con la parte scalare per ultima.

**(2) Definizione matematica del vettore gravità proiettata ($\mathbf{g}_b = R^\top [0, 0, -1]^\top$) e rotazione inversa senza dipendenze**

Sia $R(\mathbf{q}) \in \mathrm{SO}(3)$ la matrice di rotazione del corpo rispetto al sistema mondo (associata al quaternione unitario $\mathbf{q} = [w, \mathbf{v}^\top]^\top$, dove $w \in \mathbb{R}$ è la parte reale scalare e $\mathbf{v} = [x, y, z]^\top \in \mathbb{R}^3$ la parte immaginaria vettoriale) e sia $\mathbf{g}_w = [0, 0, -1]^\top$ la direzione unitaria della gravità nel sistema mondo; il vettore gravità proiettata nel sistema corpo $\mathbf{g}_b$ è definito dall'equazione $\eqref{eq:proj-gravity}$:

$$
\begin{equation}\label{eq:proj-gravity}
\mathbf{g}_b = R(\mathbf{q})^\top \mathbf{g}_w = R(\mathbf{q})^\top \begin{bmatrix} 0 \\ 0 \\ -1 \end{bmatrix}
\end{equation}
$$

In stazione eretta orizzontale a riposo deve valere $\mathbf{g}_b = [0, 0, -1]^\top$. Se lato deployment si legge direttamente l'array row-major `data.xmat` (lunghezza 9, offset `r = 9 * body_id`), l'equazione $\eqref{eq:proj-gravity}$ equivale a `[-rotation[r+6], -rotation[r+7], -rotation[r+8]]` (schema adottato sia in `simulation/runtime/go2.mjs:23` sia in `g1.mjs:35-37`). Quando invece l'ingresso è il quaternione $\mathbf{q} = [w, \mathbf{v}^\top]^\top$, per evitare ogni ambiguità d'ordine di SciPy, si applica direttamente a un generico vettore mondo $\mathbf{u} \in \mathbb{R}^3$ la rotazione inversa dell'equazione $\eqref{eq:quat-rot-inv}$:

$$
\begin{equation}\label{eq:quat-rot-inv}
\mathbf{t} = 2\,(-\mathbf{v}) \times \mathbf{u}, \qquad
R(\mathbf{q})^\top \mathbf{u} = \mathbf{u} + w\,\mathbf{t} + (-\mathbf{v}) \times \mathbf{t}
\end{equation}
$$

dove: $\mathbf{u} \in \mathbb{R}^3$ è il vettore nel sistema mondo da trasformare (per la gravità proiettata si pone $\mathbf{u} = \mathbf{g}_w = [0, 0, -1]^\top$), $\mathbf{t} \in \mathbb{R}^3$ è il vettore ausiliario di prodotto vettoriale e $\times$ indica il prodotto vettoriale tridimensionale; prima del calcolo occorre garantire $\lVert \mathbf{q} \rVert_2 \approx 1$.

```python
import numpy as np


def quat_rotate_inverse_wxyz(quat_wxyz: np.ndarray, vec_world: np.ndarray) -> np.ndarray:
    """Rotazione inversa senza dipendenze: mappa vec_world dal sistema mondo al sistema corpo; quat deve essere [w, x, y, z]."""
    q = np.asarray(quat_wxyz, dtype=np.float64)
    v = np.asarray(vec_world, dtype=np.float64)
    if q.shape != (4,) or v.shape != (3,):
        raise ValueError(f"Expected shapes (4,) and (3,), got {q.shape} and {v.shape}.")
    norm = float(np.linalg.norm(q))
    if not np.isfinite(norm) or norm < 1e-9:
        raise ValueError(f"Invalid quaternion norm: {norm}")
    w, xyz = q[0] / norm, q[1:4] / norm
    t = 2.0 * np.cross(-xyz, v)
    return v + w * t + np.cross(-xyz, t)
```

**(3) Differenze nell'asse anteriore del corpo (`-Y` vs `+X`)**

- **Unitree Go2 / Pupper v3**: l'asse frontale del corpo è **`+X`** locale, sinistra `+Y`, alto `+Z`;
- **Petoi Quaddle** ([Modellazione gemello digitale](/docs/practices/quadruped/quaddle-mujoco/modeling) (attualmente in cinese)): l'orientamento frontale iniziale punta lungo **`-Y`** mondo, direzione laterale `X`, verticale verso l'alto `+Z`. Prima di adattare ricompense di andatura, angoli di rilevamento `bearing` o comandi di velocità, verificare sempre esplicitamente l'asse anteriore ed evitare di copiare alla cieca codice tarato su `+X`.

**(4) Caso reale di contratto: Pupper v3 applica un'ulteriore rotazione $R^\top$ a `qvel[3:6]`**

In MuJoCo, `data.qvel[0:3]` di un `<freejoint>` è la **velocità lineare nel sistema mondo**, mentre `data.qvel[3:6]` è già la **velocità angolare nel sistema locale del corpo** (infatti `simulation/runtime/go2.mjs:22` e `g1.mjs:32-34` leggono direttamente `data.qvel[3:6]`). Tuttavia l'ambiente di addestramento archiviato per Pupper v3 in `codes/practices/quadruped/cs123/6.rl_pupper_v2_5/pupper_env.py:475` esegue:

```python
ang_vel = rotation.T @ self.data.qvel[3:6]
```

applicando cioè **un'ulteriore rotazione $R^\top$** a una velocità angolare già espressa nel riferimento corpo. Poiché il checkpoint archiviato `pupper_ppo_8000000_steps.zip` è stato addestrato fino a convergenza sotto questo contratto di osservazione, il runtime del browser `simulation/runtime/pupper.mjs:23-24` sceglie deliberatamente di **riprodurre fedelmente** tale trasformazione (chiamando `local(data.qvel.slice(3, 6))`) invece di «correggerla arbitrariamente» solo lato deployment.

> **Lezione operativa**: l'unico criterio corretto lato deployment è la **stretta coerenza con la trasformazione delle osservazioni effettivamente vista dai pesi in addestramento**. Qualora si decida di correggere un bug di sistema di riferimento nell'ambiente di training, occorre ri-addestrare un nuovo checkpoint, ri-esportare l'ONNX e rigenerare `reference.json` in sincrono, mai modificare un solo lato.

### 2.3 Scala delle osservazioni, normalizzazione integrata nel grafo ONNX, stacking della storia e reset degli stati \{#obs-scaling-history}

Quando la stessa rete neurale produce uscite anomale in deployment, le cause più frequenti sono l'omissione o la duplicazione della normalizzazione, l'inversione dell'ordine della finestra storica oppure il mancato azzeramento degli stati ricorrenti in `reset()`. La tabella seguente sintetizza i contratti di osservazione ed esportazione delle quattro catene reali nel repository:

| Piattaforma e percorso sorgente | Normalizzazione integrata e specifiche ONNX | Dimensione osservazione e scale esplicite | Ordine stacking storia / stati nascosti | Post-elaborazione azioni |
| :--- | :--- | :--- | :--- | :--- |
| **Unitree Go2** (`policy_onnx.py` + `deploy.yaml`) | **Nodi `Sub` / `Div` integrati nel grafo** (`obs_mean`, `obs_std`); `MatMul` + `Add` + `Elu(alpha=1.0)`; `opset 17`, `ir_version 10`, `batch = 1` fisso | `47` dim (`scale` tutte `1.0` in `deploy.yaml`; `gait_phase` `period = 0.6`) | `history_length: 1` (frame singolo, include 12 dim di `last_action`) | Uscita grezza moltiplicata per `0.25` + `default_joint_pos` |
| **Flamingo** (`_OnnxPolicyExporter` + `4.onnx-and-sim2sim.md`) | **Deep-copy con fusione di `EmpiricalNormalization`** e Actor MLP `[512, 256, 128]` (`ELU`); `opset 11`, `[1, D_actor] → [1, 8]` statico | `v1-ppo` usa `num_policy_stacks = 2` → **`59` dim** (`2 × 28 + 3` comandi); `qd × 0.15`, `omega × 0.25`, `cmd_yaw × 0.25`, ginocchio `gear_ratio = -1.5` | **Frame più recente per primo**: `[o_t, o_{t-1}, cmd]`; slot non ancora riempiti al reset **riempiti con zeri** | `clip(-1, 1)`; target gambe `× 1.0`, target ruote `× 40.0` |
| **Pupper v3** (`export-pupper-web.py` + `pupper_env.py`) | **Nessuna normalizzazione delle osservazioni** (dichiarato in `provenance.json`); grafo manuale `Gemm(transB=1)` + `Tanh` + `Clip(-1, 1)`; `opset 17`, `ir_version 10`, `[1, 53] → [1, 12]` | `53` dim (48 base + 3 gait one-hot + 2 fase), `clip(-100, 100)` globale; nessun moltiplicatore di scala aggiuntivo | Frame singolo (include 12 dim di `last_action` **grezza**, non `filtered`) | `clip(-1, 1)` → passa-basso EMA `ACTION_FILTER_ALPHA = 0.5` → `default + 0.5 × filtered` con saturazione ai limiti |
| **Unitree G1 12-DoF** (`unitree-g1-web/config.json` + `g1.mjs`) | ONNX LSTM stateless (`127 KB`, `max_err = 1.19e-6` su 9 snapshot), interfaccia esplicita `(obs, h_in, c_in) → (action, h_out, c_out)` | `47` dim: `angVelScale = 0.25`, `cmdScale = [2.0, 2.0, 0.25]`, `dofPosScale = 1.0`, `dofVelScale = 0.05`, `period = 0.8` | Forma `h, c` pari a `[1, 1, 64]` (condivide `g1.mjs` con `H1` `41` dim e `H1-2` `47` dim) | `default + 0.25 × action` |

> **Dettaglio critico**: in Pupper v3 (`pupper_env.py:336, 490`) il vettore reiniettato nell'osservazione è la **`last_action` grezza** dopo il clipping e non la `filtered_action` passata dal filtro EMA, mentre al target di posizione PD viene inviata proprio `filtered_action`. Confondere i due segnali fa divergere rapidamente la simulazione ad anello chiuso.

**Lista di controllo completa del reset (da eseguire passo passo prima di costruire l'osservazione al frame 0)**:

- [ ] Invocare `mj_resetData(model, data)` per azzerare tutti i buffer fisici derivati e le forze esterne `xfrc_applied`;
- [ ] Impostare l'altezza nominale del corpo (es. Go2 `0.32 m`, Pupper `0.28 m`, G1 `0.793 m`), quaternione unitario, angoli articolari `default_joint_pos` e `qvel` nullo;
- [ ] Azzerare **`last_action`** (12 dimensioni o dimensione corrispondente alle azioni);
- [ ] Azzerare lo stato del filtro passa-basso delle azioni **`filtered`** (es. buffer interno EMA di Pupper);
- [ ] Resettare **`ticks`**, **fase dell'andatura `gait_phase`** e **`command`** corrente (se lo stacking storico è attivo, riempire di zeri tutti gli slot storici);
- [ ] Per politiche ricorrenti (LSTM), azzerare completamente gli stati nascosti espliciti **`h` e `c`** (vedi `simulation/runtime/g1.mjs:61-63`);
- [ ] Se è attiva una coda di ritardo di comunicazione dell'attuatore (vedi §2.5), riempire l'intero **buffer circolare FIFO di ritardo** con `default_joint_pos` per evitare di trascinare comandi residui dall'episodio precedente;
- [ ] **Infine invocare una volta `mj_forward(model, data)`** per aggiornare `xmat`, `xpos` e i dati dei sensori prima di chiamare `observation()` al frame 0.

### 2.4 Risolutore di contatto, parametri d'attrito e modelli a catena chiusa \{#solver-friction}

Anche quando ordine dei giunti, quaternioni e scale coincidono al bit, differenze nei parametri XML di contatto tra motori fisici diversi — o tra due scene dello stesso motore — generano scostamenti dinamici notevoli. **NVIDIA PhysX 5** (Isaac Lab) utilizza un risolutore GPU Temporal Gauss-Seidel (TGS) per corpi rigidi e contatti, mentre **MuJoCo** adotta un risolutore convesso a contatto morbido in coordinate generalizzate (controllato da `cone`, `impratio`, `condim`, `solref`, `solimp`).

La tabella seguente confronta i parametri reali di risolutore e attrito nei modelli e nelle scene del repository:

| Modello / file di scena | Opzioni risolutore / integratore | Parametri collisione e attrito | Dinamica aggiuntiva dei giunti | Note su meccanismi speciali / versione |
| :--- | :--- | :--- | :--- | :--- |
| **Modello training Go2** (`go2_constants.py` `FULL_COLLISION`) | `SIM_TIMESTEP = 0.005`, `iterations = 10`, `ls_iterations = 20` | Piedi `condim = 3`, `priority = 1`, `friction = (0.6,)`, `solimp = (0.9, 0.95, 0.023)`; altri corpi `condim = 1` | `hip/thigh` `armature = 0.01`, `calf` `armature = 0.02` | Assemblato da `go2.xml`, volutamente distinto da `scene_go2.xml` |
| **Scena ufficiale Go2** (`scene_go2.xml`) | `cone="elliptic"`, `impratio="100"` | `geom` predefinito `condim="1"`, `friction="0.4"`, `margin="0.001"`; piedi `priority="1"`, `condim="6"`, `friction="0.4 0.02 0.01"` | Predefinito `damping="0.1"`, `armature="0.01"`, `frictionloss="0.2"` | Limiti `<motor>` `hip/thigh ±23.7`, `calf ±45.43` |
| **Pupper v3** (`pupper_v3.xml`) | `cone="elliptic"`, `impratio="100"` | `geom` di collisione `condim="6"`, `solimp="0.015 1 0.015"`, `friction="0.8 0.02 0.01"` | `armature="0.0016"`, `damping="0.01"`, `frictionloss="0.01"` | Il `biasprm` del servo `<general>` di default viene sovrascritto a runtime (vedi §2.5) |
| **Petoi Quaddle** (`quaddle-mujoco/models/scene.xml`) | `timestep="0.001"`, `integrator="implicitfast"`, `iterations="80"`, `tolerance="1e-10"` | Suolo `ground` `friction="0.8 0.002 0.0001"`; mesh ruota-piede `friction="0.8 0.001 0.0001"` | Molle di torsione passive come approssimazione elastica | Vincoli chiusi `<equality><connect>` + meccanismo di contatto a rotella |

**Casi studio su catena chiusa Quaddle e sensibilità alle versioni minori di MuJoCo**:
- **La fedeltà del contatto determina il tetto di sottoattuazione**: su Petoi Quaddle, i primi piedini sferici raggiungevano appena circa **`14 mm/s`**; introducendo il meccanismo di contatto a rotella direzionale, la velocità di avanzamento a regime è salita a **`70–113 mm/s`** (vedi [Quaddle Capitolo 1](/docs/practices/quadruped/quaddle-mujoco/modeling#mechanism) (attualmente in cinese)).
- **Vincoli a quadrilatero articolato chiuso**: un URDF standard non può rappresentare anelli cinematici chiusi; `models/scene.xml` chiude i quattro parallelogrammi tramite `<equality><connect ... solref="0.004 1" solimp="0.99 0.999 0.0001" />` mantenendo il residuo di chiusura sotto `< 2 mm`.
- **Sensibilità alla versione di MuJoCo**: il browser esegue `@mujoco/mujoco@3.16.0` WebAssembly e la suite Python RL/Harness locale è validata su `3.16.0`, mentre i primi test su workstation GPU VLA usavano `3.8.1`. Poiché la simulazione deterministica dei contatti è sensibile alle versioni minori, per riprodurre fedelmente i risultati occorre archiviare insieme la versione di MuJoCo e lo SHA-256 di `models/scene.xml` (`10d1990f12c2dc79b739b67203422ff8a0090a01e424dacf780b9a03d6015b83`, vedi [Appendice C](/docs/practices/quadruped/quaddle-mujoco/physical-limits#version-notes) (attualmente in cinese)).

**Confronto reale di inseguimento a regime: Go2 MJX → stack ufficiale `unitree_mujoco`**

Misure raccolte sullo stesso checkpoint su entrambi i lati (media a regime dopo aver scartato i primi 2 secondi di transitorio; fonte: [Analisi misurata Go2 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results) (attualmente in cinese)):

| Segmento di comando | Comando target | Ambiente di training MJX | Sim2Sim stack ufficiale | Attenuazione e attribuzione |
| :--- | :--- | :---: | :---: | :--- |
| Avanzamento | `vx = 1.0 m/s` | `0.93` | `0.85` | Buon trasferimento |
| Passo laterale | `vy = 0.4 m/s` | `0.30` | `0.18` | Circa dimezzato; influenzato da collisioni complete di `scene_go2.xml`, attrito/risolutore e percorso PD a 1 kHz |
| Rotazione sul posto | `wz = 0.8 rad/s` | `0.81` | `0.41` | Circa dimezzato; inoltre esiste una differenza semantica nota: in training l'imbardata è generata da un servo di prua, nello stack ufficiale lo stick invia `wz` grezzo |

### 2.5 Periodo di controllo, percorso dell'attuatore e modello di ritardo FIFO discreto \{#actuator-latency}

La cadenza di controllo e l'implementazione dell'attuatore determinano l'inviluppo di coppia effettivamente erogato ai motori. Non confondere mai un servo di posizione `<position>` / `<general>` nell'XML con un `<motor>` pilotato da un anello PD esplicito esterno:

| Piattaforma | Passo fisico `dt` | `decimation` / `frame_skip` | Frequenza politica | Implementazione attuatore e `kp / kd` / scala |
| :--- | :---: | :---: | :---: | :--- |
| **Unitree Go2** (`go2.mjs` / `deploy.yaml`) | `0.005 s` | `4` | `50 Hz` | `<motor>` + PD esterno: `kp = [20, 20, 40]`, `kd = [1, 1, 2]`, `action_scale = 0.25`, clipping `ctrlrange` |
| **Flamingo** (`4.onnx-and-sim2sim.md`) | `0.005 s` | `4` | `50 Hz` | `<motor>` + PD misto: anca/spalla `100/1.5`, ginocchio `120/1.5` (con `gear_ratio = -1.5`), ruota `kd_w = 0.7` |
| **Pupper v3** (`pupper_env.py` / `pupper.mjs`) | `0.004 s` | `5` | `50 Hz` | Servo di posizione affine `<general>`: XML di default `biasprm="0 -5.0 -0.1"`, **sovrascritto** a runtime con `kp = 5.0`, `kd = 0.25`, `action_scale = 0.5` |
| **Unitree G1 12-DoF** (`g1.mjs` / `config.json`) | `0.002 s` | `10` | `50 Hz` | `<motor>` + PD esterno: anca `100/2`, ginocchio `150/4`, caviglia `40/2`, `action_scale = 0.25` |
| **Petoi Quaddle** (`models/scene.xml`) | `0.001 s` | — (abilità / residuo) | `50–100 Hz` | Attuatore di posizione: `kp = 0.15`, `kv = 0.006`, limitazione di coppia `±0.245 N·m` |

La legge di controllo PD dell'anello di coppia esplicito segue l'equazione $\eqref{eq:pd-law}$ (coerente con `simulation/runtime/go2.mjs:53-54` e `g1.mjs:90-94`):

$$
\begin{equation}\label{eq:pd-law}
\tau_i = \operatorname{clip}\!\Bigl(K_{p,i}\bigl(q_{\mathrm{des},i} - q_i\bigr) - K_{d,i}\,\dot{q}_i,\;\tau_{\min,i},\;\tau_{\max,i}\Bigr),
\qquad q_{\mathrm{des},i} = q_{\mathrm{default},i} + s_i\,a_i
\end{equation}
$$

dove $i$ è l'indice dell'attuatore, $K_{p,i}$ e $K_{d,i}$ sono i coefficienti di rigidezza e smorzamento, $q_i$ e $\dot{q}_i$ sono la posizione e velocità articolare correnti, $s_i$ è il fattore di scala dell'azione, $a_i$ è l'uscita della politica (in Pupper v3 prima viene saturata e filtrata con EMA, poi moltiplicata per la scala e limitata ai finecorsa meccanici) e $[\tau_{\min,i}, \tau_{\max,i}]$ corrisponde a `ctrlrange` o `forcerange` nell'XML.

**Buffer circolare FIFO discreto di ritardo**

La comunicazione reale e il trasporto DDS tra processi introducono una latenza di controllo non trascurabile. In un ciclo discreto a `50 Hz` è possibile modellare un ritardo intero di $d$ passi tramite una coda FIFO di profondità $d + 1$, come nell'equazione $\eqref{eq:fifo-delay}$:

$$
\begin{equation}\label{eq:fifo-delay}
\mathbf{u}_{\mathrm{eff}}[k] = \mathbf{u}_{\mathrm{cmd}}[k - d],
\qquad d \in \mathbb{Z}_{\ge 0},
\qquad T_{\mathrm{lat}} = d \cdot \Delta t_{\mathrm{ctrl}}
\end{equation}
$$

Definizione dei simboli e semantica di reset:
- $k \in \mathbb{Z}_{\ge 0}$: indice discreto del passo di controllo;
- $d$: numero di passi di ritardo (con $\Delta t_{\mathrm{ctrl}} = 0.02\text{ s}$, `d = 0, 1, 2` corrispondono a `0, 20, 40 ms`);
- $\mathbf{u}_{\mathrm{cmd}}[k] \in \mathbb{R}^{n}$: vettore dei target articolari grezzi appena calcolati dal controllore al passo $k$ ($n$ è il numero di giunti controllati);
- $\mathbf{u}_{\mathrm{eff}}[k] \in \mathbb{R}^{n}$: vettore dei target ritardati effettivamente applicati dall'anello interno PD al passo $k$;
- **Semantica di reset**: la capacità della coda è fissa a $L = d + 1$; ogni `reset()` deve riempire tutti gli $d + 1$ slot con la posa nominale di stazione eretta $\mathbf{q}_{\mathrm{default}}$, imponendo quindi $\mathbf{u}_{\mathrm{cmd}}[-d] = \dots = \mathbf{u}_{\mathrm{cmd}}[-1] = \mathbf{q}_{\mathrm{default}}$. A ogni passo si inserisce prima $\mathbf{u}_{\mathrm{cmd}}[k]$ in coda e si estrae l'elemento in testa come $\mathbf{u}_{\mathrm{eff}}[k]$.

**Evidenza di ablazione del ritardo in pura simulazione (`servo-gait-cmaes`, non ancora su robot reale)**

I dati seguenti provengono da [Ricerca di andature su CPU e stress test delle perturbazioni](/docs/practices/quadruped/servo-gait-cmaes/#single-factor-ablation) (attualmente in cinese) nel repository (Pupper v3, MuJoCo `3.7.0`, episodi di `8 s`, iniezione del solo fattore ritardo di controllo; **esperimento in pura simulazione, non verificato su hardware quadrupede reale**):

| Controllore | `0 ms` (`d = 0`) | `20 ms` (`d = 1`) | `40 ms` (`d = 2`) |
| :--- | :---: | :---: | :---: |
| **`ideal_cmaes` (veloce ideale `2.10 Hz`)** | `+8.73 m` (stabile) | `+5.57 m` (stabile) | **`+2.39 m` (cade a `3.90 s`)** |
| **`robust_cmaes` (consapevole perturbazioni `1.52 Hz`)** | `+4.68 m` (stabile) | `+4.44 m` (stabile) | **`+4.43 m` (stabile)** |

Appena `2` frame (`40 ms`) di ritardo di comunicazione bastano a far cadere prematuramente l'andatura aggressiva che a ritardo nullo avanzava di `+8.73 m`. Se la latenza d'anello misurata sul robot reale si avvicina o supera `20–40 ms` (vedi la scomposizione per tratte nella [Guida Sim2Real §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)), occorre iniettare esplicitamente in fase di addestramento una randomizzazione del ritardo FIFO di pari ordine di grandezza; per esercitarsi prima su sola CPU a identificare inerzia/smorzamento/attrito dell'attuatore e ritardo puro discreto `d_ticks` (inclusi allineamento al punto medio ZOH e avvisi di scarsa eccitazione), è possibile eseguire direttamente la [Sandbox di identificazione di sistema (SysID) per attuatore a singolo giunto](/docs/practices/quadruped/sim2real-guide/sysid-sandbox).

Segue una classe di supporto concettuale in puro Python ispirata a `codes/practices/quadruped/servo-gait-cmaes/servo_model.py:277-321` (con validazione difensiva dei parametri):

```python
from collections import deque
import numpy as np


class DiscreteDelayQueue:
    """Coda FIFO discreta di ritardo per passi di controllo (implementazione concettuale di riferimento, capacità = delay_steps + 1)."""

    def __init__(self, delay_steps: int, fill_value: np.ndarray) -> None:
        if isinstance(delay_steps, bool) or not isinstance(delay_steps, int):
            raise TypeError("delay_steps must be a non-negative integer.")
        if delay_steps < 0:
            raise ValueError(f"delay_steps must be >= 0, got {delay_steps}.")
        init = self._validate_vec(fill_value, expected_shape=None)
        self._delay_steps = delay_steps
        self._shape = init.shape
        self._buffer: deque[np.ndarray] = deque(maxlen=delay_steps + 1)
        self.reset(init)

    @staticmethod
    def _validate_vec(vec: np.ndarray, expected_shape: tuple[int, ...] | None) -> np.ndarray:
        arr = np.asarray(vec, dtype=np.float64)
        if arr.ndim != 1 or arr.size == 0:
            raise ValueError(f"Expected non-empty 1D array, got shape {arr.shape}.")
        if expected_shape is not None and arr.shape != expected_shape:
            raise ValueError(f"Expected shape {expected_shape}, got {arr.shape}.")
        if not np.all(np.isfinite(arr)):
            raise ValueError("Command vector contains NaN or Inf.")
        return arr.copy()

    def reset(self, fill_value: np.ndarray) -> None:
        """Riempie tutti i d + 1 slot con una posa sicura nominale (es. default_joint_pos)."""
        init = self._validate_vec(fill_value, self._shape)
        self._buffer.clear()
        for _ in range(self._delay_steps + 1):
            self._buffer.append(init.copy())

    def push_and_pop(self, cmd: np.ndarray) -> np.ndarray:
        """Inserisce il comando corrente u_cmd[k] e restituisce il comando ritardato attivo u_eff[k] = u_cmd[k - d]."""
        validated = self._validate_vec(cmd, self._shape)
        self._buffer.append(validated)
        return self._buffer[0].copy()
```

### 2.6 Sistema di verifica numerica a tre livelli e script per localizzare il primo frame divergente \{#onnx-parity-script}

Prima di dedicare ore alla taratura dei parametri fisici o alla registrazione di video, procedere lungo questo **imbuto di verifica a tre livelli** dal più rapido al più completo permette di intercettare il 90% dei bug ingegneristici già alla partenza:

| Livello di verifica | Costruzione ingressi e oggetto di confronto | Soglia di accettazione | Diagnosi diretta in caso di fallimento |
| :--- | :--- | :---: | :--- |
| **Layer 1 · Verifica del contratto numerico ONNX** | 256 osservazioni campionate da $\mathcal{N}(\boldsymbol{\mu}, \operatorname{diag}(\boldsymbol{\sigma}^2))$ su $\pm 3\sigma$ ($\mathcal{N}(0, I)$ senza normalizzazione), confronto framework di training vs ORT | $\max \lvert \mathbf{a}_{\mathrm{ref}} - \mathbf{a}_{\mathrm{onnx}} \rvert < 10^{-5}$ | Operatori incompatibili, nodi `Sub`/`Div` o `Clip` mancanti, mismatch di precisione pesi/attivazione o `batch` statico errato |
| **Layer 2 · Fixture fisica di riferimento (`reference.json`)** | `reference.json` fissa più snapshot ad **imbardata non nulla** (es. Pupper `yaw = 0, 0.7, -0.4 rad`) con `qpos/qvel/cmd/[last_action, h, c]`; esecuzione di `mj_forward` e confronto di `obs` e `action` | Entrambe $< 10^{-5}$ | Scambio ordine giunti, quaternioni `wxyz/xyzw` invertiti, trasposizione errata $R$ vs $R^\top$, contratto di rotazione/scala incoerente (es. caso Pupper in §2.2) |
| **Layer 3 · Diff per frame in rollout ad anello chiuso** | Partenza da reset identico registrando `(obs, action, qpos, qvel)` a ogni passo fino a isolare il primo frame sopra soglia **$t_{\mathrm{div}}$** | Tolleranze per fase (es. `< 1e-5` su `obs`/`act` al frame 0) | **$t_{\mathrm{div}} = 0$** → verificare reset/stato iniziale/azzeramento stati nascosti; **divergenza al primo contatto** → verificare risolutore/attrito/geometrie; **deriva esponenziale dopo più cicli** → verificare `kp/kd`, `decimation`, ritardo FIFO o versione minore MuJoCo |

Nel repository esistono già esempi concreti di Layer 1/2: Go2 `policy_onnx.py:149-160` (`seed=0`, 256 campioni $\mu \pm 3\sigma$), Pupper `scripts/export-pupper-web.py:51-71` (`seed=42`, 256 campioni + 3 fixture multi-imbardata, errore archiviato `1.5497e-06`) e Unitree G1 `check-simulation-models.mjs:99-112` (verifica su 9 snapshot di `obs`/`hIn`/`cIn`/`action`, errore archiviato `1.19e-6`).

Di seguito è riportato uno **scheletro generico di script di verifica a tre livelli** basato su NumPy / ONNX Runtime (fornito esclusivamente come modello di flusso, non eseguito localmente con framework di addestramento esterni):

```python
from __future__ import annotations
import json
from pathlib import Path
from typing import Callable

import numpy as np
import onnxruntime as ort


def verify_three_layer_parity(
    onnx_path: Path,
    ref_infer_fn: Callable[[np.ndarray], np.ndarray],
    obs_mean: np.ndarray | None = None,
    obs_std: np.ndarray | None = None,
    fixtures_path: Path | None = None,
    build_obs_fn: Callable[[dict], np.ndarray] | None = None,
    ref_trace: dict[str, np.ndarray] | None = None,
    target_trace: dict[str, np.ndarray] | None = None,
    tol_static: float = 1e-5,
    tol_rollout: float = 1e-3,
    seed: int = 0,
) -> dict[str, float | int | None]:
    """Scheletro di verifica a tre livelli: contratto statico casuale -> fixture multi-imbardata -> primo frame divergente t_div."""
    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    in_name = session.get_inputs()[0].name
    obs_dim = int(session.get_inputs()[0].shape[1])

    # Layer 1: contratto numerico statico batch=1 (copertura mean ± 3*std)
    rng = np.random.default_rng(seed)
    mu = np.zeros(obs_dim, dtype=np.float32) if obs_mean is None else np.asarray(obs_mean, dtype=np.float32)
    sd = np.ones(obs_dim, dtype=np.float32) if obs_std is None else np.asarray(obs_std, dtype=np.float32)
    samples = (mu + sd * rng.standard_normal((256, obs_dim))).astype(np.float32)
    onnx_out = np.vstack([session.run(None, {in_name: row[None, :]})[0] for row in samples])
    ref_out = np.asarray(ref_infer_fn(samples), dtype=np.float32)
    if not (np.all(np.isfinite(onnx_out)) and np.all(np.isfinite(ref_out))):
        raise ValueError("Layer 1 output contains NaN or Inf.")
    max_static_err = float(np.max(np.abs(ref_out - onnx_out)))
    if max_static_err >= tol_static:
        raise AssertionError(f"Layer 1 contract failed: max_err={max_static_err:.2e} >= {tol_static:.2e}")

    # Layer 2: allineamento con fixture fisiche multi-imbardata
    max_obs_err, max_act_err = 0.0, 0.0
    if fixtures_path is not None and build_obs_fn is not None:
        fixtures = json.loads(fixtures_path.read_text(encoding="utf-8"))
        for idx, fx in enumerate(fixtures):
            obs = np.asarray(build_obs_fn(fx), dtype=np.float32)
            ref_obs = np.asarray(fx["observation"], dtype=np.float32)
            ref_act = np.asarray(fx["action"], dtype=np.float32)
            obs_err = float(np.max(np.abs(obs - ref_obs)))
            act = session.run(None, {in_name: obs[None, :]})[0][0]
            act_err = float(np.max(np.abs(act - ref_act)))
            max_obs_err = max(max_obs_err, obs_err)
            max_act_err = max(max_act_err, act_err)
            if obs_err >= tol_static or act_err >= tol_static:
                raise AssertionError(
                    f"Layer 2 fixture[{idx}] mismatch: obs_err={obs_err:.2e}, act_err={act_err:.2e}"
                )

    # Layer 3: diff per frame ad anello chiuso per localizzare t_div
    first_div_tick: int | None = None
    if ref_trace is not None and target_trace is not None:
        keys = ("obs", "action", "qpos", "qvel")
        steps = min(len(ref_trace["obs"]), len(target_trace["obs"]))
        for k in range(steps):
            errs = {key: float(np.max(np.abs(ref_trace[key][k] - target_trace[key][k]))) for key in keys}
            if any(v >= tol_rollout for v in errs.values()):
                first_div_tick = k
                break

    return {
        "max_static_err": max_static_err,
        "max_fixture_obs_err": max_obs_err,
        "max_fixture_act_err": max_act_err,
        "first_div_tick": first_div_tick,
    }
```

## 3. Criteri automatici di accettazione Sim2Sim \{#acceptance}

Un'accettazione Sim2Sim solida non può basarsi soltanto su un video dimostrativo: va fissata in uno script di regressione automatico che copra comandi direzionali e perturbazioni. La tabella seguente confronta le asserzioni CI reali di `scripts/check-simulation.mjs` (Go2, 300 passi / 6 s per comando, 1500 inferenze totali) e `scripts/check-simulation-models.mjs` (Pupper v3 500 passi / 10 s per comando, G1/H1/H1-2 300 passi / 6 s per comando):

| Scenario di test | Criteri chiave di verifica | Soglie script Go2 WASM (`check-simulation.mjs`) | Soglie di riferimento Pupper v3 / G1 (`check-simulation-models.mjs`) |
| :--- | :--- | :--- | :--- |
| **Marcia rettilinea avanti** | Avanzamento stabile, nessuna caduta, nessun `NaN`, nessuna forza esterna fittizia `xfrc_applied == 0` | `vx = +0.6`: `x > 1.0 m`, `z > 0.18 m`, `R_zz > 0.80` | Pupper `vx = +0.4`: `x > 1.0 m`, `z > 0.12 m`, `R_zz > 0.86`; G1 `vx = +0.5`: `x > 1.5 m`, `R_zz > 0.95` |
| **Retromarcia** | Spostamento stabile all'indietro senza ribaltamento posteriore | `vx = -0.3`: `x < -0.4 m`, `R_zz > 0.80` | Pupper `vx = -0.2`: `x < -0.5 m`; G1 `vx = -0.2`: `x < -0.5 m` |
| **Passo laterale** | Spostamento laterale netto senza girare sul posto | `vy = +0.3`: `y > 0.3 m`, `R_zz > 0.80` | Pupper `vy = +0.2`: `y > 0.5 m`; G1 `vy = +0.2`: `y > 0.4 m` |
| **Rotazione sul posto** | Variazione netta della componente di imbardata del quaternione, corpo verticale | `wz = +0.6`: `abs(qpos[6]) > 0.30`, `R_zz > 0.80` | Pupper `wz = +0.4`: `abs(qpos[6]) > 0.30`; G1 `wz = +0.5`: `max abs(qpos[6]) > 0.40` |
| **Stazione eretta a velocità zero** | Posa stabile, deriva contenuta, stato azzerato al reset | `[0, 0, 0]`: deriva orizzontale `< 0.10 m`, `last_action` tutta 0 | Pupper deriva `< 0.25 m`; G1 deriva `< 0.30 m` e `h, c` azzerati a 0 |
| **Disturbo a spinta esterna** | Mantenimento dell'equilibrio e ripresa dell'avanzamento dopo impulso istantaneo | — (provare il tasto `P` nel [Laboratorio di simulazione online](/simulation)) | G1 / H1 / H1-2: iniezione in marcia di `qvel[1] += 0.55 m/s`, `R_zz > 0.90` in recupero |

Eseguire dalla root del repository la suite di verifica automatica multi-motore integrata (che copre Go2, Pupper v3, G1, H1, H1-2, MicroDuck e comunicazione Worker):

```bash
npm run check:simulation
```

## 4. Prossimi passi e collegamenti interni \{#next}

- **Passaggio al deployment su robot reale**: completata la validazione tra simulatori, prosegui con la [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder) per verificare zero meccanico dei giunti, budget di latenza e avvio in sicurezza, oppure inizia dalla [Sandbox SysID attuatore](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) a zero dipendenze su sola CPU per padroneggiare l'identificazione di inerzia, smorzamento, attrito e ritardo puro.
- **Stress test monofattore sui difetti degli attuatori**: senza necessità di GPU, esegui direttamente [Ricerca di andature su CPU e stress test delle perturbazioni](/docs/practices/quadruped/servo-gait-cmaes/) (attualmente in cinese) per confrontare caduta coppia-velocità, ritardi 0/20/40 ms, gioco meccanico e caduta di tensione batteria.
- **Tutorial pratici end-to-end tra motori fisici**: [Unitree Go2 MJX → Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) · [Flamingo Isaac Lab → MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese) · [Sim2Sim Unitree G1 e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (attualmente in cinese).
- **Approfondimento su catene chiuse e identificazione su robot reale**: [Modellazione gemello digitale Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/modeling) (attualmente in cinese) · [Limiti fisici rigidi Quaddle e differenze tra versioni](/docs/practices/quadruped/quaddle-mujoco/physical-limits) (attualmente in cinese) · [Identificazione di sistema Quaddle e accettazione a quattro livelli](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese).
- **Percorsi correlati e prova interattiva**: [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) · [Laboratorio di simulazione online](/simulation) (prova Go2 / Pupper v3 / G1 / Quaddle direttamente nel browser senza configurazione).
- **Panoramica diagnostica cross-livello**: [Manuale pratico di debug e diagnosi dei guasti per politiche incarnate (instabilità improvvisa in Sim2Real, disallineamento dei contratti e limiti termici/di alimentazione)](/docs/overview/embodied-debugging-playbook#sim2real-instability).
