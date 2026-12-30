---
title: Panoramica della locomozione umanoide Unitree G1
sidebar_position: 1
displayed_sidebar: practicesHumanoidSidebar
description: "Percorso completo di apprendimento per rinforzo per la locomozione umanoide Unitree G1 (12-DoF): dalla scomposizione di 16 ricompense, curve PPO parallele su 10.000 iterazioni, validazione Sim2Sim multi-velocità in MuJoCo e deployment LSTM ONNX nel browser fino alle estensioni avanzate con AMP, Get-Up e controllo a corpo intero GR00T."
---

# Locomozione umanoide Unitree G1

Rispetto ai robot quadrupedi, che dispongono naturalmente di un ampio poligono di appoggio multipunto, un **robot umanoide bipede a scala reale** rompe e ricostruisce attivamente l'equilibrio dinamico a ogni passo. Prendendo come piattaforma **Unitree G1 (con la configurazione a 12 gradi di libertà per gli arti inferiori e busto bloccato come filone principale, estesa poi al controllo a corpo intero a 29-DoF)**, questo modulo percorre l'intera catena ingegneristica: **addestramento RL parallelo su GPU su larga scala, scomposizione della dinamica delle 16 ricompense, Sim2Sim a due livelli in MuJoCo e inferenza LSTM in tempo reale nel browser, fino all'imitazione del movimento AMP, alla rialzata autonoma da terra (Get-Up) e al controllo a corpo intero NVIDIA GR00T (SONIC)**.

:::tip[Prova subito Unitree G1 senza alcuna configurazione!]
Non serve installare nulla: apri direttamente il [Laboratorio di simulazione online](/simulation), seleziona **Unitree G1** nel pannello di sinistra ed esegui in tempo reale nel browser a 50 Hz la politica di camminata LSTM stateless esportata da questo progetto, provando la camminata avanti/indietro/laterale, la rotazione sul posto e il **recupero attivo del passo dopo una spinta laterale (tasto `P`)**!
:::

![Riproduzione comparativa multi-velocità di Unitree G1 in MuJoCo Sim2Sim (0,2 / 0,5 / 0,8 m/s)](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_speed_comparison.gif)

## 1. Ciclo ingegneristico completo e specifiche hardware/modello \{#overview}

Il passaggio della locomozione di G1 dall'addestramento in simulazione al deployment su robot reale attraversa tipicamente cinque fasi strettamente concatenate:

![Flusso completo di addestramento RL, esportazione e Sim2Sim/Sim2Real per Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/workflow_pipeline.webp)

| Dimensione | Baseline di camminata 12-DoF (`unitree_rl_gym`) | Estensione a corpo intero 29-DoF (`unitree_rl_mjlab` / `GR00T-WBC`) |
| :--- | :--- | :--- |
| **Gradi di libertà attivi (DoF)** | 12 gradi di libertà (per ogni gamba: `hip_pitch / roll / yaw`, `knee`, `ankle_pitch / roll`) | 29 gradi di libertà (arti inferiori 12 + vita 3 + due braccia 14) |
| **Rete della politica** | Rete ricorrente **LSTM** (stato nascosto 64-D, osservazione 47-D → azione 12-D) | MLP / stacking temporale / decodifica di token latenti (SONIC) |
| **Frequenza fisica / controllo** | Simulazione `500 Hz` (`2 ms`), politica `50 Hz` (`decimation = 10`) | Simulazione `200–500 Hz`, politica `50 Hz`, anello interno motore `10–20 kHz` |
| **Attuazione di basso livello** | PD di giunto convertito in coppia (anca `100/2`, ginocchio `150/4`, caviglia `40/2`) | Stesso schema PD + comunicazione DDS `LowState / LowCmd` |
| **Modellazione del contatto plantare** | 4 punti di contatto sferici primitivi per piede (`r = 5 mm`) | Geometria di collisione plantare completa + attrito con randomizzazione del dominio |

### Risultati baseline su 10.000 iterazioni di addestramento (singola GPU) \{#10000-轮训练核心基线实测单卡-gpu}

| Metrica principale | Valore misurato | Significato ingegneristico |
| :--- | :---: | :--- |
| **Iterazioni totali di addestramento** | `10,000` | Copre stabilizzazione iniziale, accelerazione intermedia e ribilanciamento tardivo delle regolarizzazioni |
| **Throughput tardivo (media ultime 500 iterazioni)** | `122,644 FPS` | La simulazione parallela su larga scala consente di completare 10.000 iterazioni in una sola notte |
| **Primo raggiungimento della lunghezza massima (1000 passi / 20 s)** | Iterazione `1,135` | Impara prima a «non cadere» (supera 200 passi a `423`, supera 900 passi a `664`) |
| **Primo superamento di Mean Reward `20`** | Iterazione `1,762` | Nettamente successivo alla sopravvivenza a lunghezza piena — **prima sopravvivere, poi camminare bene** |
| **Picco / Mean Reward finale** | `23.110` (iter. 5.285) / `20.358` | Nella fase finale compaiono oscillazioni normali di ribilanciamento tra regolarizzazioni ed esplorazione |
| **Dimensione e precisione ONNX stateless nel browser** | `127 KB`, `max_err = 1.19e-6` | 27 mesh STL alleggerite da `24.0 MB` a `1.49 MB` |

## 2. Anello chiuso di controllo e contratto di ingresso/uscita della politica \{#io-contract}

Per comprendere il deployment delle politiche umanoidi, il punto centrale è allineare dimensione per dimensione quattro elementi: **vettore di osservazione, stato nascosto storico, scala dell'azione e coppia PD**:

![Anello chiuso di controllo RL a 50 Hz per Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/rl_control_loop.webp)

![Contratto di osservazioni a 47 dimensioni e azioni a 12 dimensioni di Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/g1_policy_io.webp)

- **Ordine del vettore di osservazione a 47 dimensioni**: `omega(3) × 0.25` → `projected_gravity(3)` → `cmd(3) × [2.0, 2.0, 0.25]` → `(q - q_default)(12) × 1.0` → `dq(12) × 0.05` → `last_action(12)` → `[sin(2πφ), cos(2πφ)](2)` (periodo della fase dell'andatura `T = 0.8 s`).
- **Mappatura delle azioni**: $q_{\text{target}} = q_{\text{default}} + 0.25 \cdot a_t$, poi convertita tramite rigidezza e smorzamento PD di ciascun giunto in coppie inviate agli attuatori `<motor>` di MuJoCo.

## 3. Mappa dei capitoli \{#chapters}

| Capitolo | Contenuti principali | Risultati chiave |
| :--- | :--- | :--- |
| **[1. Scomposizione delle ricompense e dinamica su 10.000 iterazioni](/docs/practices/humanoid/unitree-g1/reward-and-training)** | 16 ricompense in 6 gruppi funzionali, confronto tra formule e segni dei pesi `scale`, heatmap delle fasi e attribuzione del calo dopo le 8.000 iterazioni | Padroneggiare la diagnostica delle curve e la prevenzione dei collassi nelle ricompense bipedi |
| **[2. Validazione Sim2Sim multi-velocità in MuJoCo e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)** | Confronto di andatura a `0.2 / 0.5 / 0.8 m/s`, Sim2Sim a due livelli (processo singolo vs DDS), esportazione LSTM ONNX stateless e alleggerimento delle mesh | Chiudere il ciclo tra motori fisici da `.pt` a WASM nel browser e DDS |
| **[3. Estensioni avanzate: AMP, rialzata autonoma (Get-Up) e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions)** | Riproduzione fedele di AMP ed errori reali (inclusa la regola ferrea contro il teletrasporto RSI), progettazione anti-salto mortale HoST/HumanUP per Get-Up e architettura SONIC Latent Action | Comprendere le frontiere del controllo a corpo intero oltre la camminata in piano e i limiti di calcolo |

---

Prossimo passo: [1. Scomposizione delle ricompense e dinamica su 10.000 iterazioni →](/docs/practices/humanoid/unitree-g1/reward-and-training)
