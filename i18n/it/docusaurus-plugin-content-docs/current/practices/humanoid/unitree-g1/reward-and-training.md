---
title: 1. Scomposizione delle ricompense e dinamica su 10.000 iterazioni
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Analisi approfondita della pipeline di calcolo delle 16 funzioni di ricompensa RL su Unitree G1, dei 6 gruppi funzionali, del bilanciamento dei pesi positivi/negativi e delle transizioni di fase e cause del calo tardivo su 10.000 iterazioni PPO."
---

# 1. Scomposizione delle ricompense e dinamica su 10.000 iterazioni

Chi regola l'apprendimento per rinforzo su umanoidi bipedi finisce spesso intrappolato nel circolo vizioso della «modifica alla cieca dei pesi»: aumentando il peso sull'inseguimento della velocità, il robot scatta in avanti divaricando le gambe; aumentando le penalità posturali, il robot resta fermo sul posto senza muoversi. Basandoci su un log completo di **10.000 iterazioni PPO parallele** su Unitree G1, questo capitolo analizza uno per uno come i 16 termini di ricompensa modellano insieme un'andatura bipede stabile.

## 1. Pipeline di calcolo e 6 gruppi funzionali \{#reward-taxonomy}

In `unitree_rl_gym`, a ogni passo di controllo (`dt = 0.02 s`) vengono calcolati 16 sottotermini di ricompensa, moltiplicati ciascuno per `scale * dt` e poi sommati; se `only_positive_rewards = True` è attivo, la somma negativa viene inoltre troncata a zero per evitare che la politica cerchi una «terminazione anticipata volontaria»:

![Pipeline di calcolo della funzione di ricompensa per Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/01_reward_compute_pipeline.webp)

Questi 16 termini non sono accostati casualmente, ma si suddividono in **6 moduli funzionali** (4 incentivi positivi + 12 regolarizzazioni/vincoli negativi):

![Classificazione in 6 gruppi funzionali delle 16 ricompense di Unitree G1](@site/docs/practices/humanoid/unitree-g1/figs/02_reward_taxonomy.webp)

| Termine di ricompensa | Gruppo funzionale | Peso `scale` | Forma matematica | Intento ingegneristico |
| :--- | :--- | :---: | :--- | :--- |
| `tracking_lin_vel` | Obiettivo di compito | `+1.0` | $\exp(-\|v_{xy}^* - v_{xy}\|^2 / \sigma)$ | Motore principale: premia l'inseguimento della velocità lineare avanti, indietro e laterale |
| `tracking_ang_vel` | Obiettivo di compito | `+0.5` | $\exp(-(\omega_z^* - \omega_z)^2 / \sigma)$ | Premia l'inseguimento della velocità angolare di imbardata (rotazione sul posto e in curva) |
| `contact` | Struttura dell'andatura | `+0.18` | $\sum_i \mathbb{I}(\text{contact}_i = \text{stance}_i)$ | Allinea il contatto plantare alla fase dell'orologio, modellando esplicitamente l'alternanza sinistra-destra |
| `alive` | Sopravvivenza stabile | `+0.15` | $1.0$ | Assegna punteggio finché non avviene terminazione anticipata, prolungando rapidamente la durata nelle fasi iniziali |
| `lin_vel_z` | Stabilità posturale | `-2.0` | $v_z^2$ | Sopprime il rimbalzo verticale eccessivo del busto |
| `ang_vel_xy` | Stabilità posturale | `-0.05` | $\omega_x^2 + \omega_y^2$ | Riduce le oscillazioni di rollio e beccheggio del corpo |
| `orientation` | Stabilità posturale | `-1.0` | $g_x^2 + g_y^2$ | Penalizza l'inclinazione laterale/frontale tramite la gravità proiettata |
| `base_height` | Stabilità posturale | `-10.0` | $(z_{\text{base}} - 0.78)^2$ | Ancora l'altezza del bacino attorno a `0.78 m`, evitando accovacciamenti o saltelli |
| `action_rate` | Qualità dell'azione | `-0.01` | $\sum (a_{t-1} - a_t)^2$ | Penalizza variazioni brusche tra passi consecutivi, attenuando il tremolio |
| `dof_vel` | Qualità dell'azione | `-0.001` | $\sum \dot{q}^2$ | Penalizza velocità articolari troppo elevate, evitando oscillazioni ad alta frequenza delle gambe |
| `dof_acc` | Qualità dell'azione | `-2.5e-7` | $\sum ((\dot{q}_t - \dot{q}_{t-1})/\Delta t)^2$ | Smorza gli urti di accelerazione articolare |
| `torques` | Qualità dell'azione | `-1e-5` | $\sum \tau^2$ | Riduce i picchi di potenza e lo sforzo superfluo |
| `dof_pos_limits` | Margini di sicurezza | `-5.0` | $\sum d_{\text{soft\_limit}}$ | Penalizza l'avvicinamento ai finecorsa articolari morbidi a protezione dell'hardware |
| `hip_pos` | Margini di sicurezza | `-1.0` | $\sum q_{\text{hip\_roll/yaw}}^2$ | Limita l'apertura o la chiusura eccessiva delle anche |
| `contact_no_vel` | Qualità del contatto | `-0.2` | $\sum \mathbb{I}_{\text{contact}}\|v_{\text{foot}}\|^2$ | Penalizza lo scivolamento del piede d'appoggio durante il contatto a terra |
| `feet_swing_height` | Qualità del contatto | `-20.0` | $\sum_{\text{swing}} (z_{\text{foot}} - 0.08)^2$ | Vincola il sollevamento del piede in oscillazione intorno a `8 cm`, evitando sia trascinamenti sia calci bruschi |

![Distribuzione con segno delle scale dei pesi di ricompensa](@site/docs/practices/humanoid/unitree-g1/figs/03_reward_scales_signed.webp)

:::info[Non guardare solo il numero di `scale`: verifica il contributo reale dopo le unità di misura]
L'errore più comune nel leggere i pesi in valore assoluto è **ignorare le differenze di scala fisica**: `dof_acc` ha peso `-2.5e-7`, ma il quadrato dell'accelerazione articolare raggiunge l'ordine di $10^5$; `feet_swing_height` ha peso `-20.0`, ma $(0.08\text{ m})^2 = 0.0064$. Per capire se un termine domina troppo, **occorre ispezionare nei log il contributo netto effettivo dopo la moltiplicazione per le grandezze fisiche, non il solo valore `scale` nel file di configurazione**.
:::

## 2. Curve su 10.000 iterazioni: prima imparare a «restare in piedi», poi a «camminare bene» \{#training-dynamics}

Osservando le curve della ricompensa totale e della lunghezza media degli episodi emergono chiaramente tre fasi tipiche dell'apprendimento PPO bipede:

![Curve di ricompensa totale e lunghezza media dell'episodio su 10.000 iterazioni](@site/docs/practices/humanoid/unitree-g1/figs/01_reward_and_episode_length.webp)

| Traguardo | Prima iterazione raggiunta | Comportamento osservato |
| :--- | :---: | :--- |
| `episode_length ≥ 200` (4 s) | Iterazione `423` | Supera i movimenti casuali e inizia a restare a fatica in posizione eretta |
| `episode_length ≥ 500` (10 s) | Iterazione `517` | Riesce a compiere passi consecutivi a bassa velocità senza cadere |
| `reward ≥ 10` e `length ≥ 900` | Iterazione `664` | Il ritmo dell'andatura prende forma e le cadute occasionali calano nettamente |
| `episode_length ≥ 1000` (pieno 20 s) | Iterazione `1,135` | **Sopravvivenza sostanzialmente acquisita**: quasi nessuna terminazione anticipata per caduta |
| `reward ≥ 20` | Iterazione `1,762` | Precisione dell'inseguimento di velocità e fluidità del passo migliorano insieme |
| Picco `reward = 23.110` | Iterazione `5,285` | Massimo punteggio complessivo (picco smussato `22.614` @ `5,539`) |

Un fenomeno ingegneristico particolarmente istruttivo compare **dopo l'iterazione `8,000`**: la ricompensa totale smussata scende da circa `22.6` fino a un minimo di `17.42` (iterazione `9,021`), per poi risalire al valore finale `20.36`, mentre nello stesso intervallo **`episode_length` resta costantemente ancorata al tetto di `993–1002`**. Questo dimostra che la flessione tardiva **non indica un ritorno alle cadute**, ma un ribilanciamento dinamico tra inseguimento di velocità, regolarizzazione dell'azione e rumore di esplorazione.

## 3. Evoluzione dei sottotermini e struttura finale dei contributi \{#component-balance}

Tracciando l'andamento dei principali termini di ricompensa rispetto alle iterazioni e affiancando la heatmap per fase, si vede subito «cosa genera punteggio in ciascuna fase»:

![Evoluzione dei principali sottotermini di ricompensa lungo le iterazioni di addestramento](@site/docs/practices/humanoid/unitree-g1/figs/02_reward_components_selected.webp)

![Istogramma del contributo netto medio di ciascun termine nelle ultime 500 iterazioni](@site/docs/practices/humanoid/unitree-g1/figs/03_final_reward_components_bar.webp)

![Heatmap dell'attività relativa dei termini di ricompensa nelle diverse fasi](@site/docs/practices/humanoid/unitree-g1/figs/06_reward_phase_heatmap.webp)

Nella distribuzione stazionaria delle ultime 500 iterazioni:
- **I quattro contributi positivi** formano una chiara struttura «motore di compito + guida del ritmo»: `tracking_lin_vel` (`+0.802`) > `contact` (`+0.298`) > `tracking_ang_vel` (`+0.187`) > `alive` (`+0.149`).
- **I costi principali di regolarizzazione** si concentrano sulla fluidità del controllo: `action_rate` (`-0.114`), `dof_acc` (`-0.089`), `dof_vel` (`-0.088`), `lin_vel_z` (`-0.045`), `ang_vel_xy` (`-0.045`), `hip_pos` (`-0.045`) e `torques` (`-0.043`); nel frattempo `orientation` (`-0.0045`) e `feet_swing_height` (`-0.0094`) scendono quasi a zero, indicando che verticalità del busto e altezza di sollevamento del piede sono ormai stabilmente apprese.

## 4. Dinamica di apprendimento e diagnostica del throughput parallelo \{#learning-and-fps}

Oltre alla ricompensa, per diagnosticare eventuali instabilità di addestramento PPO occorre monitorare **deviazione standard del rumore di esplorazione `noise_std`, learning rate adattivo basato su KL e throughput di simulazione FPS**:

![Dinamica di apprendimento PPO: Value Loss, Surrogate Loss, deviazione standard del rumore e learning rate](@site/docs/practices/humanoid/unitree-g1/figs/04_learning_dynamics.webp)

![Throughput di addestramento parallelo e ripartizione dei tempi di raccolta e aggiornamento per passo](@site/docs/practices/humanoid/unitree-g1/figs/05_performance.webp)

- **Learning rate adattivo (`schedule = adaptive`)**: si autoregola in funzione della divergenza KL target stabilizzandosi infine su `1.30e-3`; la deviazione standard esplorativa converge da `1.0` nell'intervallo `0.41–0.53`, preservando il determinismo della politica senza collassi prematuri.
- **Profilo di throughput**: la media tardiva raggiunge `122,644 FPS`, con la quasi totalità del tempo spesa nella simulazione fisica su GPU e nel campionamento delle traiettorie e un overhead minimo per singolo aggiornamento PPO — la base pratica che rende sostenibili cicli da 10.000 iterazioni e studi di ablazione.

---

Precedente: [← Panoramica Unitree G1](/docs/practices/humanoid/unitree-g1/) · Successivo: [2. Validazione Sim2Sim multi-velocità in MuJoCo e deployment LSTM nel browser →](/docs/practices/humanoid/unitree-g1/sim2sim-and-web)
