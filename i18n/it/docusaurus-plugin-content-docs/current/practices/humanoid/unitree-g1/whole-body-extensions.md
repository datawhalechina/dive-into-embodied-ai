---
title: "3. Estensioni avanzate: AMP, rialzata autonoma (Get-Up) e controllo a corpo intero GR00T"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "Oltre la camminata in piano: analisi dei successi e dei limiti della rialzata con AMP su Unitree G1, principi di progettazione delle ricompense anti-salto mortale per Get-Up e architettura gerarchica NVIDIA GR00T Whole-Body Control (SONIC)."
---

# 3. Estensioni avanzate: AMP, rialzata autonoma (Get-Up) e controllo a corpo intero GR00T

Riuscire a far camminare un umanoide 12-DoF in piano è soltanto la «prima soglia». Per arrivare a scenari pratici occorre rispondere a tre domande più impegnative: **come rendere l'andatura più naturale (AMP), come rialzarsi in sicurezza da soli dopo una caduta (Get-Up) e come collegare un modello VLA superiore al controllo a corpo intero a 29-DoF (GR00T WBC / SONIC)?** Questo capitolo esamina tali estensioni alla luce di esperimenti reali archiviati, inclusi importanti risultati negativi e trappole operative.

## 1. Esperienza con AMP: andatura più umana e una trappola nascosta di «falsa rialzata» \{#amp-experience}

**AMP (Adversarial Motion Priors)** affianca alle normali ricompense di compito un discriminatore di stile (Discriminator), utilizzando clip di motion capture umano (come il dataset LAFAN) per insegnare alla politica «che aspetto ha un movimento umano naturale» e ridurre notevolmente la messa a punto manuale delle ricompense d'andatura.

Abbiamo riprodotto fedelmente file per file la ricetta `AMP_mjlab` su `Unitree-G1-AMP-Flat` (29-DoF, 4096 ambienti × 25.000 iterazioni, circa 11 ore su singola GPU H200), ottenendo un **risultato sperimentale a doppia faccia** molto istruttivo:

- **Lato positivo (andatura naturale eccellente + recupero dai disturbi)**: la politica ha completato l'intera pipeline di addestramento, esportazione ONNX e deployment, mostrando una camminata eretta naturale di stile umano e recuperando **in modo continuo e senza reset fino a `0.77 m`** dopo essersi abbassata a `0.65 m` sotto una **spinta laterale da 300 N**.
- **Lato negativo (mancata convergenza della rialzata autonoma da terra)**: disattivando il reset automatico dell'ambiente e partendo da posizione prona/supina (`root_z = 0.09 m`) o dopo un **abbattimento da 560 N** (`root_z = 0.07 m`), in 12 secondi la politica riusciva a sollevarsi solo fino a circa `0.20 m`, senza progressi apprezzabili né a 10.7k né a 25k iterazioni (`Episode_Reward/track_root_height` fermo intorno a `~0.005`).

:::danger[Regola ferrea di valutazione: attenzione al «falso effetto di rialzata da teletrasporto RSI»!]
Molte configurazioni di addestramento AMP mantengono in modalità `play` i parametri `delay_reset_env_ratio = 1.0` e `max_delay_steps = 250` (circa 5 secondi). Un robot steso a terra dopo 5 secondi subisce un **reset forzato**, e l'inizializzazione allo stato di riferimento (RSI) lo **teletrasporta** istantaneamente su un fotogramma casuale della clip di rialzata — se viene estratto un fotogramma eretto, nei video sottocampionati sembra essersi alzato da solo!

**Procedura corretta di verifica**: prima di testare la rialzata bisogna disabilitare il reset ritardato (ad es. impostando `max_delay_steps` a `1e7`), registrando al contempo in continuo la curva `root_z(t)` e il contatore `done/reset` per accertare una **risalita fisica continua** anziché un salto in un singolo passo.
:::

**Perché la ricetta originale non ha appreso la rialzata?** L'analisi post-mortem ha individuato tre cause strutturali:
1. **Copertura MoCap troppo ristretta**: includeva una sola clip di recupero (`fallAndGetUp1_subject1`), incapace di coprire le posture multimodali reali dopo una caduta (prono, supino, sui fianchi).
2. **Ricompensa di rialzata soffocata da quella di camminata**: il termine di recupero dell'altezza agiva solo sugli ambienti ritardati e con peso debole.
3. **Penalità di terminazione soppressa dal gestore di ritardo**: restare sdraiati a terra non comportava quasi alcuna penalità, bloccando la politica nell'ottimo locale dell'immobilità.

## 2. Rialzata autonoma dedicata (Get-Up): imparare una risalita controllata invece di un salto mortale pericoloso \{#controlled-getup}

Poiché una politica generica di camminata con una sola clip AMP fatica a gestire il recupero da terra, i lavori più avanzati (come **HoST**, **HumanUP** e **HiFAR**) adottano una **politica dedicata di Get-Up + commutazione a macchina a stati multi-stadio**. Per addestrare una rialzata sicura sul robot reale senza violenti salti mortali all'indietro, contano soprattutto tre accorgimenti:

| Dimensione progettuale | Modalità di fallimento tipica | Ricetta ingegneristica convergente |
| :--- | :--- | :--- |
| **Regolarizzazione anti-salto mortale / anti-rimbalzo** | La politica impara a calciare con forza o a ribaltarsi con alto momento angolare, rischiando di rompere i riduttori sull'hardware | Combinare `action_acc_l2`, `joint_vel_l2`, `joint_torques_l2` e penalità sulla potenza elettrica, accompagnando un curriculum che riduce gradualmente a zero una forza di assistenza iniziale (`apply_external_force_torque`) |
| **Distribuzione iniziale multi-postura** | Il robot si rialza solo da una specifica posa supina e si blocca se cade sul fianco | Campionare in modo uniforme posture prone, supine, laterali sinistra/destra e perturbazioni articolari casuali, invece di dipendere da un unico fotogramma MoCap iniziale |
| **Verifica del codice prima dell'addestramento** | Copiare gli iperparametri di un articolo scoprendo solo tardi che nel framework mancano termini di ricompensa o nomi di link | Prima di lanciare il training, verificare con `import` espliciti nella versione bloccata di `mjlab` tutte le funzioni di ricompensa, i sensori, `G1_ACTION_SCALE` (non una costante uniforme `0.25`, ma funzione di coppia/rigidezza di ciascun giunto) e i nomi reali dei body |

Per un esempio completo basato su curriculum di capovolta in avanti e rialzata bipede da terra, puoi confrontare direttamente la tecnica dello **sblocco tramite curriculum inverso** (inizializzazione midroll) nel [curriculum in 12 passi di salto dell'ostacolo MicroDuck](/docs/practices/humanoid/microduck-rl/wall-curriculum) (attualmente in cinese).

## 3. Controllo a corpo intero e integrazione VLA: NVIDIA GR00T Whole-Body Control (SONIC) \{#groot-wbc}

Quando il compito passa da «cammina fino al punto target» a «**raggiungi il tavolo, chinati a prendere la tazza rossa e posala sul vassoio**», come si raccordano la coordinazione a corpo intero su 29 gradi di libertà e la comprensione visivo-linguistica? **NVIDIA GR00T Whole-Body Control** offre un'architettura di disaccoppiamento gerarchico molto rappresentativa:

```mermaid
flowchart LR
    VLA["VLA superiore (es. Isaac-GR00T N1.7)<br/>Immagini + istruzione linguistica → Latent Action a bassa frequenza"] --> SONIC["Controllo whole-body inferiore (GEAR-SONIC)<br/>Decodifica Latent Token a 50 Hz → Equilibrio/cammino/raggiungimento 29-DoF"]
    SONIC --> DEPLOY["C++20 + TensorRT / ONNX Runtime<br/>Stack di deployment real-time Unitree SDK2"]
    DEPLOY --> G1["Unitree G1 (MuJoCo Sim2Sim / Robot reale)"]
```

- **Intuizione chiave**: non far regredire direttamente a un VLA di grandi dimensioni i 29 angoli articolari ad alta frequenza; lascia invece che il **VLA decida «che cosa fare» (emettendo Latent Action SONIC a bassa frequenza)** mentre il **controllore a corpo intero SONIC pre-addestrato gestisce a 50 Hz «come eseguirlo mantenendo l'equilibrio con tutto il corpo»**.
- **Divisione realistica tra workstation singola e cluster (confini di calcolo)**:
  - **GPU singola consumer / workstation (es. RTX 4080 SUPER 16GB)**: ideale per validazione in MuJoCo, integrazione dello stack C++ SONIC, raccolta dati in teleoperazione VR/gamepad, pulizia di dataset LeRobot e debug del client di inferenza VLA.
  - **Cluster multi-GPU (4–64+ GPU)**: sostiene il pre-addestramento completo del controllore base SONIC e il fine-tuning regolare di Isaac-GR00T N1.7 da ~3B parametri, riportando poi i pesi adattati sulla workstation locale o sul robot fisico per l'esecuzione a ciclo chiuso.
- **Confronto evolutivo dell'architettura**: per una distinzione precisa tra la **baseline dell'articolo `GR00T N1`** (`arXiv:2503.14734`, `2.2B` Eagle-2 + DiT) e la linea di rilascio **`Isaac-GR00T N1.7` (`3B`, `Cosmos-Reason2-2B` + `GEAR-SONIC`)** richiamata in questa pagina, inclusi adattatori cross-embodiment e licenze open source, consulta [Capitolo 14 VLA §4.3: baseline GR00T N1 ed evoluzione successiva](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).

## 4. Letture correlate e collegamenti nel sito \{#next-steps}

- **Prova interattiva**: [Laboratorio di simulazione online (Unitree G1 + spinta laterale)](/simulation)
- **Equilibrio di base e tracking**: [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) · [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) · [Pianificazione compiti ad alto livello per bipedi](/docs/practices/humanoid/task-planning-demo/placeholder)
- **Confronti pratici della stessa serie**: [Bipede su ruote Flamingo · Corso completo in 6 capitoli su Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) · [Curriculum in 12 passi di salto dell'ostacolo MicroDuck RL](/docs/practices/humanoid/microduck-rl/wall-curriculum) (attualmente in cinese)
- **Confronto e frontiere VLA di livello superiore**: [Capitolo 14 VLA: confronto tra SmolVLA, OpenVLA-OFT e GR00T N1](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1) (con formulazione a doppio sistema, piramide dei dati, limiti di licenza e mappatura edge a tre frequenze) · [Capitolo 15 VLA: manipolazione bimanuale e loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) (con matrice di presa a catena chiusa, confini degli arti superiori `35-DoF` di Helix ed expert di diffusione plug-in di DexVLA)

---

Torna a: [← Panoramica della locomozione umanoide Unitree G1](/docs/practices/humanoid/unitree-g1/)
