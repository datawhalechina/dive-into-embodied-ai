---
title: 2. Validazione Sim2Sim multi-velocità in MuJoCo e deployment LSTM nel browser
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Validazione della locomozione multi-velocità di Unitree G1 (0,2 / 0,5 / 0,8 m/s) tramite Sim2Sim a due livelli in MuJoCo (processo singolo e Unitree DDS), con esportazione ONNX LSTM stateless e mesh alleggerite per WebAssembly nel browser."
---

# 2. Validazione Sim2Sim multi-velocità in MuJoCo e deployment LSTM nel browser

Un reward superiore a `20` nei log di addestramento non significa affatto che una politica sia pronta per il robot reale. Differenze sottili tra motori fisici (Isaac Gym / MuJoCo Warp rispetto a MuJoCo CPU standard) nella risoluzione dei contatti, nell'integrazione dello smorzamento, nel rumore dei sensori e nella catena di inferenza bastano a far cadere in 2 secondi nell'ambiente di deployment una politica che camminava per 20 secondi nel simulatore di training. Questo capitolo copre la **validazione Sim2Sim a due livelli** e il **deployment ONNX LSTM stateless nel browser**.

## 1. Architettura di validazione Sim2Sim a due livelli \{#two-stage-sim2sim}

Nella pratica ingegneristica di `humanoid-simulation` e `unitree_rl_gym`, conviene separare nettamente il Sim2Sim in due livelli, verificando un solo aspetto per volta:

```mermaid
flowchart LR
    T["Addestramento GPU parallelo<br/>Isaac Gym / mjlab"] --> P["Riproduzione Play<br/>Verifica iniziale stesso ambiente"]
    P --> E["Esportazione politica<br/>TorchScript / ONNX"]
    E --> A["Sim2Sim-A<br/>Ciclo chiuso MuJoCo a processo singolo"]
    A --> B["Sim2Sim-B<br/>MuJoCo + comunicazione Unitree DDS"]
    B --> R["Sim2Real<br/>Scheda di rete robot reale + E-Stop hardware"]
```

| Fase | Obiettivo principale di verifica | Problemi tipici di debug |
| :--- | :--- | :--- |
| **Sim2Sim-A (MuJoCo a processo singolo)** | Coerenza tra motori fisici di politica, assemblaggio dell'osservazione 47-D, ordine dei giunti, guadagni PD e cadenza a 50 Hz | Ordine errato dei giunti, segno della gravità proiettata, convenzione quaternioni `wxyz/xyzw`, `last_action` non azzerato |
| **Sim2Sim-B (doppio processo con DDS)** | Il simulatore e il controllore scambiano `LowState` e `LowCmd` tramite `Unitree SDK2 / DDS`, replicando il collegamento reale | Jitter di scheduling dei processi, watchdog su timeout di pacchetti persi, arresto stabile a comando zero e cambio modalità da radiocomando |

## 2. Confronto misurato Sim2Sim a più velocità \{#speed-comparison}

Per non illudersi testando una sola velocità apparentemente valida, sottoponiamo la stessa politica addestrata in MuJoCo a tre regimi fissi di comando longitudinale: **bassa (`0.2 m/s`), media (`0.5 m/s`) e alta (`0.8 m/s`)**:

| `vx = 0.2 m/s` (passo lento stabile) | `vx = 0.5 m/s` (crociera nominale) | `vx = 0.8 m/s` (avanzamento rapido) |
| :---: | :---: | :---: |
| ![Andatura G1 Sim2Sim a 0.2 m/s](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p2.gif) | ![Andatura G1 Sim2Sim a 0.5 m/s](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p5.gif) | ![Andatura G1 Sim2Sim a 0.8 m/s](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_vx_0p8.gif) |

Durante la verifica occorre controllare tre aspetti chiave:
1. **Crescita monotona di ampiezza e frequenza del passo con la velocità**: passando da `0.2 → 0.5 → 0.8 m/s` la falcata si allunga nettamente, mantenendo però minime le oscillazioni di beccheggio del busto (`min_up > 0.996`).
2. **Copertura omnidirezionale e stazionarietà**: oltre alla marcia in avanti, anche retromarcia (`-0.2 m/s`), passo laterale (`±0.2 m/s`), rotazione sul posto (`±0.5 rad/s`) e comando nullo devono reggere 6 secondi continui senza cadute né deriva rotatoria evidente.
3. **Recupero da spinta laterale**: applicando durante la camminata un impulso istantaneo di velocità laterale di `0.55 m/s`, la politica deve compiere un passo compensativo attivo riportando il bacino in assetto verticale.

## 3. Esportazione di una politica ricorrente (LSTM) su ONNX Runtime Web \{#web-lstm-onnx}

Il modello `policy_lstm_1.pt` esportato di default da `unitree_rl_gym` è un **modello TorchScript stateful** (conserva `hidden_state / cell_state` dell'LSTM in buffer interni al modulo), quindi non può essere eseguito direttamente passo per passo né azzerato in modo pulito da `onnxruntime-web` nel browser.

In [codes/practices/humanoid/unitree-g1-web/](https://github.com/datawhalechina/dive-into-embodied-ai/tree/main/codes/practices/humanoid/unitree-g1-web) risolviamo il problema alla radice tramite un'**interfaccia ONNX stateless con stato nascosto esplicito**:

1. **Esposizione esplicita del grafo stateless**: gli ingressi diventano `obs (1, 47)`, `h_in (1, 1, 64)`, `c_in (1, 1, 64)`, e le uscite restituiscono esplicitamente `action (1, 12)`, `h_out (1, 1, 64)`, `c_out (1, 1, 64)`.
   - **Vantaggio 1**: confrontato dimensione per dimensione con il modello TorchScript originale su 9 snapshot di traiettoria MuJoCo, l'errore assoluto massimo è appena **`1.19e-6`**, con un file ONNX compatto di soli **`127 KB`**.
   - **Vantaggio 2**: premendo «Reset» nel browser, [simulation/runtime/g1.mjs](https://github.com/datawhalechina/dive-into-embodied-ai/blob/main/simulation/runtime/g1.mjs) deve soltanto azzerare gli array `h / c / action` per garantire una partenza a freddo deterministica, priva di qualsiasi contaminazione storica.
2. **Alleggerimento 16× delle mesh visive con zero modifiche alla fisica**:
   - I 27 file STL originali di `g1_12dof.xml` pesavano complessivamente **`24.0 MB`**, rallentando troppo il caricamento iniziale della pagina; tuttavia i contatti plantari del modello si basano esclusivamente sui **4 punti di contatto sferici primitivi (`size="0.005"`)** sotto ciascun piede, e le inerzie dei link sono definite tramite tag `<inertial>` espliciti.
   - Semplificando le 27 mesh STL fino a **`1.49 MB`** totali e assegnando i layer di collisione duplicati a `group="3"` (nascosti al rendering ma intatti per la fisica), tutti e cinque i comandi di test e la prova di spinta in MuJoCo WASM coincidono fino alla terza cifra decimale con MuJoCo nativo in Python:

| Comando di collaudo WASM nel browser (6 s) | Posizione finale `[x, y, z]` (m) | Altezza minima bacino `minZ` | Verticalità minima `minUp` |
| :--- | :--- | :---: | :---: |
| Avanti `[0.5, 0, 0]` | `[+2.767, -0.298, 0.739]` | `0.734 m` | `0.996` |
| Indietro `[-0.2, 0, 0]` | `[-0.892, -0.153, 0.744]` | `0.741 m` | `0.998` |
| Laterale `[0, 0.2, 0]` | `[+0.080, +0.774, 0.741]` | `0.738 m` | `0.998` |
| Rotazione `[0, 0, 0.5]` | `[+0.123, +0.041, 0.746]` (`qz=0.747`) | `0.744 m` | `0.998` |
| Fermo `[0, 0, 0]` | `[+0.114, -0.047, 0.743]` | `0.741 m` | `0.998` |
| Spinta laterale `0.55 m/s` in cammino | Recupero eretto continuo e ripresa marcia | `> 0.65 m` | `> 0.90` |

Puoi aprire subito il [Laboratorio di simulazione online](/simulation), selezionare **Unitree G1**, **Unitree H1 (10-DoF)** o **Unitree H1-2 (12-DoF)**, guidarlo con `WASD / QE` e premere `P` per testare le spinte! I tre umanoidi Unitree condividono lo stesso adattatore browser LSTM stateless (`simulation/runtime/g1.mjs`); ecco i risultati misurati in MuJoCo dopo un impulso laterale di `0.55 m/s`:

| Unitree G1 (12-DoF) | Unitree H1 (10-DoF, 1,8 m) | Unitree H1-2 (12-DoF, caviglia a 2 assi) |
| :---: | :---: | :---: |
| ![Recupero da spinta laterale 0.55 m/s di Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif) | ![Recupero da spinta laterale 0.55 m/s di Unitree H1](@site/docs/practices/humanoid/unitree-g1/figs/unitree-h1-push.gif) | ![Recupero da spinta laterale 0.55 m/s di Unitree H1-2](@site/docs/practices/humanoid/unitree-g1/figs/unitree-h1-2-push.gif) |

---

Precedente: [← 1. Ricompense e dinamica di addestramento](/docs/practices/humanoid/unitree-g1/reward-and-training) · Successivo: [3. Estensioni avanzate: AMP, rialzata e GR00T WBC →](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
