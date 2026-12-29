---
title: "Serie bipedi"
description: "Panoramica dei progetti su bipedi, robot ruota-gamba e umanoidi: bipede su ruote Flamingo (corso completo in 6 capitoli su Isaac Lab + CaT + MuJoCo Sim2Sim), MicroDuck RL (camminata in piano, rialzata, calcio alla palla), curriculum in 12 passi per il salto dell'ostacolo con capovolta in avanti e addestramento parallelo su AMD ROCm."
sidebar_position: 1
displayed_sidebar: practicesHumanoidSidebar
---

# Serie bipedi

Incentrata sull'equilibrio sottoattuato ad alta dinamica, sull'apprendimento per rinforzo e sulla validazione tra simulatori per bipedi, bipedi ruota-gamba e robot umanoidi, questa sezione copre due filoni pratici completi: da un lato il **corso completo in 6 capitoli sul bipede su ruote Flamingo a 8 gradi di libertà** basato su **NVIDIA Isaac Lab + apprendimento per rinforzo vincolato (CaT, Constraints as Terminations) + ONNX + MuJoCo Sim2Sim**; dall'altro **MicroDuck RL**, che parte da esperimenti interattivi sulle ricompense fino al **curriculum a catena lunga in 12 passi: corsa — salto — superamento del muretto — capovolta in avanti — rialzata**.

## 🗂️ Panoramica dei progetti \{#projects}

| Categoria | Progetto | Descrizione |
| :--- | :--- | :--- |
| Umanoide a scala reale (4 parti) | [Locomozione umanoide Unitree G1](/docs/practices/humanoid/unitree-g1/) | Dall'analisi approfondita di 16 ricompense, curve PPO su 10.000 iterazioni, Sim2Sim multi-velocità in MuJoCo a 0,2–0,8 m/s e [simulazione LSTM nel browser](/simulation), fino ad AMP, Get-Up e GR00T WBC |
| Corso completo ruota-gamba (6 capitoli) | [Bipede su ruote Flamingo · Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro) | Sul robot bipede ruota-gamba a 8 gradi di libertà: modellazione di ritardi e attuatori con ingranaggi, PPO parallelo su 4.096 ambienti, apprendimento per rinforzo vincolato (CaT), fino all'esportazione fusa in ONNX e allo stress test zero-shot di resistenza ai disturbi in MuJoCo |
| Percorso introduttivo pratico | [MicroDuck RL: insegna un movimento al paperotto](/docs/practices/humanoid/microduck-rl/) | Costruisci l'intuizione tramite esperimenti interattivi nel browser su riproduzione dei movimenti e progettazione delle ricompense, poi avvia il primo addestramento PPO bipede con `mjlab` + MuJoCo Warp |
| Apprendimento avanzato con curriculum | [Curriculum di salto dell'ostacolo MicroDuck: riprodurre in 12 passi la catena corsa-salto-capovolta](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Collega in un curriculum da 12 passi rincorsa, stacco, superamento di un muretto da 5 cm, capovolta in avanti e rialzata per continuare a correre, analizzando perdita di simmetria speculare, ricompense anti-reward-hacking e sblocco tramite curriculum inverso |
| Valutazione ed esplorazione | [MicroDuck: note sperimentali e movimenti creativi](/docs/practices/humanoid/microduck-rl/experiment-notes) | Dati di accettazione offscreen a condizioni fisse ed esplorazione di movimenti creativi per rialzata su ruote, sterzata su ruote, calcio alla palla con recupero della postura e modalità multiple |
| Progetto di punta AMD | [MicroDuck RL｜AMD ROCm](/docs/practices/amd/microduck-rl) | Compilazione da sorgente di ROCm Warp / MuJoCo Warp su Radeon AI PRO R9700, correzione della cache dinamica dei contatti e completamento di un lungo addestramento PPO bipede |
| Approfondimenti avanzati (3 parti) | [Equilibrio dinamico bipede](/docs/practices/humanoid/balance-control/placeholder) / [Tracking del movimento a corpo intero](/docs/practices/humanoid/motion-tracking/placeholder) / [Pianificazione di compiti per bipedi](/docs/practices/humanoid/task-planning-demo/placeholder) | Equilibrio bipede resistente ai disturbi e recupero da spinte esterne (inclusa la [simulazione online di Unitree G1](/simulation)), retargeting e tracking di motion capture a corpo intero e orchestrazione di abilità ad alto livello |

## 🎬 Dimostrazioni principali \{#demos}

### Locomozione umanoide Unitree G1 e addestramento parallelo del bipede su ruote Flamingo \{#flamingo-demos}

| [![Confronto Sim2Sim multi-velocità di Unitree G1 in MuJoCo](@site/docs/practices/humanoid/unitree-g1/figs/g1_sim2sim_speed_comparison.gif)](/docs/practices/humanoid/unitree-g1/)<br/>**[Locomozione umanoide Unitree G1 (4 parti)](/docs/practices/humanoid/unitree-g1/)**<br/>Analisi di 16 ricompense · 10.000 iterazioni PPO · Sim2Sim multi-velocità · Spinte in tempo reale con LSTM nel browser | [![Simulazione parallela di più bipedi su ruote Flamingo in Isaac Lab](@site/docs/practices/humanoid/flamingo-isaaclab/figs/hero_swarm.gif)](/docs/practices/humanoid/flamingo-isaaclab/intro)<br/>**[Bipede su ruote Flamingo · Corso pratico completo in 6 capitoli su Isaac Lab](/docs/practices/humanoid/flamingo-isaaclab/intro)**<br/>Equilibrio dinamico sottoattuato su ruota-gamba a 8 DoF · PPO vs apprendimento per rinforzo vincolato CaT · Stress test ai disturbi in MuJoCo |
| :---: | :---: |

### Movimenti di base MicroDuck e accettazione a condizioni fisse \{#microduck-demos}

| [![Camminata stabile e sterzata su ruote di MicroDuck](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.gif)](/docs/practices/humanoid/microduck-rl/)<br/>**[Camminata stabile e sterzata su ruote di MicroDuck](/docs/practices/humanoid/microduck-rl/)**<br/>mjlab + MuJoCo Warp · Riproduzione a condizioni fisse con zero fotogrammi di caduta | [![Rialzata autonoma da terra di MicroDuck](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.gif)](/docs/practices/humanoid/microduck-rl/experiment-notes)<br/>**[Rialzata autonoma da terra di MicroDuck](/docs/practices/humanoid/microduck-rl/experiment-notes)**<br/>RollerStandUp · Spinta da posizione prona fino al recupero dell'equilibrio eretto | [![Calcio alla palla e recupero dell'equilibrio di MicroDuck](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.gif)](/docs/practices/humanoid/microduck-rl/)<br/>**[Calcio alla palla e recupero dell'equilibrio di MicroDuck](/docs/practices/humanoid/microduck-rl/)**<br/>BallKick-Flat · Stabilizzazione sulla gamba d'appoggio, slancio per calciare e chiusura stabile della postura |
| :---: | :---: | :---: |

### Curriculum in 12 passi di salto dell'ostacolo e addestramento parallelo su AMD ROCm \{#curriculum-demos}

| [![Abilità di base di capovolta in avanti su piano di MicroDuck](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/Mjlab-Roulade-Flat-MicroDuck.gif)](/docs/practices/humanoid/microduck-rl/wall-curriculum)<br/>**[Passo 0: capovolta in avanti su piano (Roulade)](/docs/practices/humanoid/microduck-rl/wall-curriculum)**<br/>Abilità propedeutica al curriculum · Momento angolare della capovolta e raccordo in chiusura raccolta delle ginocchia | [![Catena completa di MicroDuck con corsa, salto, superamento di muretto da 5 cm e capovolta](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b22_5cm_v2.gif)](/docs/practices/humanoid/microduck-rl/wall-curriculum)<br/>**[Passo 12: catena completa di salto su muretto da 5 cm con corsa e capovolta](/docs/practices/humanoid/microduck-rl/wall-curriculum)**<br/>Rincorsa → stacco sopra il muretto → assorbimento con capovolta in avanti → rialzata e ripresa della corsa | [![Andatura misurata di MicroDuck su AMD ROCm R9700](@site/docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif)](/docs/practices/amd/microduck-rl)<br/>**[MicroDuck RL · Verifica su AMD ROCm](/docs/practices/amd/microduck-rl)**<br/>Radeon R9700 · Andatura PPO parallela con ROCm MuJoCo Warp |
| :---: | :---: | :---: |

## 🧭 Struttura dei contenuti \{#outline}

### 0. Locomozione umanoide Unitree G1 (4 parti complete) \{#unitree-g1-course}

Attorno a Unitree G1 (filone principale di camminata su arti inferiori a 12-DoF + estensione al controllo a corpo intero a 29-DoF), questo percorso collega l'analisi di 16 ricompense, la diagnostica su 10.000 iterazioni di addestramento, il Sim2Sim multi-velocità in MuJoCo, il deployment LSTM stateless nel browser e le esperienze avanzate su AMP, Get-Up e GR00T WBC.

| Parte | Contenuti principali |
| :--- | :--- |
| [Panoramica della locomozione umanoide Unitree G1](/docs/practices/humanoid/unitree-g1/) | Specifiche 12-DoF / 29-DoF, contratto di osservazione a 47 dimensioni, metriche baseline a 10.000 iterazioni e accesso alla [simulazione online](/simulation) |
| [1. Funzioni di ricompensa e dinamica di addestramento](/docs/practices/humanoid/unitree-g1/reward-and-training) | 16 ricompense in 6 gruppi, confronto tra formule e scale dei pesi, curve prima sopravvivenza poi accelerazione e attribuzione del ribilanciamento dopo 8.000 iterazioni |
| [2. Sim2Sim e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) | Sim2Sim a due livelli (processo singolo e DDS), riproduzioni comparative a 0,2/0,5/0,8 m/s, LSTM ONNX stateless e alleggerimento della mesh da 24 MB → 1,49 MB |
| [3. AMP, rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions) | Riproduzione di AMP e regola ferrea contro il falso effetto di teletrasporto dell'inizializzazione allo stato di riferimento (RSI), ricetta anti-salto mortale di HoST/HumanUP per la rialzata e architettura SONIC Latent Action |

### 1. Bipede su ruote Flamingo · Isaac Lab (corso completo in 6 capitoli) \{#flamingo-course}

Incentrato sull'equilibrio sottoattuato a pendolo inverso su ruote e sul controllo eterogeneo ruota-gamba, il corso riproduce integralmente il flusso industriale «addestramento su larga scala in Isaac Lab → ottimizzazione RL vincolata → congelamento del grafo ONNX per il deployment → stress test tra motori fisici in MuJoCo».

| Capitolo | Contenuti principali |
| :--- | :--- |
| [0. Panoramica del corso](/docs/practices/humanoid/flamingo-isaaclab/intro) | Proprietà sottoattuate del bipede su ruote, diagramma dell'architettura end-to-end e configurazione isolata a doppio ambiente (Isaac Sim 4.5 + Isaac Lab 2.1 / MuJoCo) |
| [1. Modellazione del corpo e registrazione dell'ambiente](/docs/practices/humanoid/flamingo-isaaclab/robot-and-env) | Topologia ruota-gamba a 8-DoF, rapporto di riduzione della cinghia sincrona `-1.5` al ginocchio, attuatori con ritardo `0~20 ms`, azioni ibride e osservazioni asimmetriche impilate |
| [2. Progettazione delle ricompense e addestramento PPO](/docs/practices/humanoid/flamingo-isaaclab/reward-and-ppo) | Analisi della partenza a fase non minima, scomposizione di 16 ricompense, domain randomization a tre livelli, PPO parallelo su 4.096 ambienti e diagnostica di quattro andature patologiche |
| [3. Apprendimento per rinforzo vincolato (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) | Terminazione stocastica virtuale Constraints as Terminations e derivazione dello sconto continuo GAE, codice sorgente di `ConstraintManager` e confronto con PPO |
| [4. Esportazione della politica e MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) | Esportazione fusa `Normalizer + Actor` in ONNX, risoluzione delle cinque trappole tra motori fisici su ordine dei giunti DFS/BFS e quaternioni, e anello chiuso zero-shot |
| [5. Valutazione della robustezza e reiezione ai disturbi](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) | Impulsi di velocità sul piano sagittale/coronale, superfici a basso attrito, bilanciamento dei momenti di inerzia tramite disuguaglianza triangolare e matrice di 5 metriche quantitative |
| [6. Retrospettiva del progetto e consegna ingegneristica](/docs/practices/humanoid/flamingo-isaaclab/delivery-and-interview) | Checklist standardizzata dei deliverable di consegna, analisi di quattro compromessi architetturali, roadmap avanzata per backflip/gradini e 5 domande approfondite frequenti nei colloqui tecnici |

### 2. Basi di MicroDuck RL e ingegneria delle ricompense \{#microduck-basics}

Non serve derivare tutte le formule dell'apprendimento per rinforzo prima di iniziare: costruisci prima l'intuizione su osservazioni, azioni, pesi delle ricompense e reward hacking tramite esperimenti interattivi nel browser, poi esegui l'addestramento completo e il rendering offscreen su GPU locale.

| Parte | Contenuto |
| :--- | :--- |
| [MicroDuck RL: insegna un movimento al paperotto](/docs/practices/humanoid/microduck-rl/) | Galleria di riproduzione dei movimenti, laboratorio interattivo delle ricompense, addestramento parallelo `Mjlab-Velocity-Flat-MicroDuck` e riproduzione dei checkpoint |
| [MicroDuck: note sperimentali e movimenti creativi](/docs/practices/humanoid/microduck-rl/experiment-notes) | Criteri di accettazione offscreen a seed fisso, selezione quantitativa con `evaluation.tsv` e retrospettiva dei log di addestramento tra modalità |

### 3. Curriculum in 12 passi di salto dell'ostacolo: progettazione di catene motorie multifase complesse \{#wall-curriculum}

Mostra come estendere una singola abilità motoria in una catena d'azione dinamica a lungo orizzonte — «rincorsa — stacco — superamento dell'ostacolo — capovolta in avanti — rialzata per continuare a correre» — includendo difficoltà reali incontrate e metodi per sbloccare l'addestramento.

| Fase | Contenuti principali |
| :--- | :--- |
| [Prologo e stacco (passi 0–5)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Pre-addestramento alla capovolta su piano, guida al salto senza muretto, introduzione del muretto reale da 1 cm / 2 cm e gate anti-reward-hacking contro spinta del muretto e strisciamento prono |
| [Sblocco con curriculum inverso (passi 6–9)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Inizializzazione tramite curriculum inverso (inizializzazione midroll) per superare la buca di potenziale supina a 180°–220°, completando l'intera catena dalla capovolta alla rialzata e ripresa della corsa |
| [Accettazione progressiva dell'altezza del muretto (passi 10–12)](/docs/practices/humanoid/microduck-rl/wall-curriculum) | Mantenendo invariata la struttura delle ricompense, aumento graduale lungo `0,5 cm → 1 cm → 2 cm → 3,5 cm → 5 cm` con accettazione tramite GIF |

### 4. Adattamento alla piattaforma AMD ROCm e direzioni avanzate successive \{#roadmap}

| Parte | Contenuto |
| :--- | :--- |
| [MicroDuck RL｜AMD ROCm](/docs/practices/amd/microduck-rl) | Compilazione da sorgente di ROCm Warp / MuJoCo Warp, correzione della cache dinamica del broadphase dei contatti, regressione del graph capture e benchmark di addestramento su R9700 |
| [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) | Controllo dell'equilibrio basato su centro di massa/momento angolare e Capture Point, test di spinta esterna e [simulazione online di Unitree G1](/simulation) |
| [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) | Retargeting di traiettorie di riferimento da motion capture, progettazione delle ricompense di tracking sui punti chiave e addestramento di politiche di imitazione a corpo intero |
| [Pianificazione di compiti ad alto livello per bipedi](/docs/practices/humanoid/task-planning-demo/placeholder) | Scomposizione di istruzioni multimodali ad alto livello, orchestrazione tramite macchine a stati/alberi comportamentali e raccordo sicuro con le abilità motorie bipedi di basso livello |
