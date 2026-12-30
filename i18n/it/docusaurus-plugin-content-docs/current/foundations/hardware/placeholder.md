---
title: "Strutture meccaniche e selezione degli attuatori"
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
description: "Basi hardware del corpo del robot per l'IA incarnata: morfologia e gradi di libertà, motori e riduttori (QDD / armonici / epicicloidali), effettori finali, mani robotiche articolate e compromessi nella selezione dei robot."
---

# Strutture meccaniche e selezione degli attuatori

Alla fine, gli algoritmi applicano forze e spostamenti al mondo fisico attraverso una struttura meccanica. Comprendere i gradi di libertà del corpo del robot, la catena di trasmissione, le caratteristiche degli attuatori e la distribuzione delle masse non determina soltanto la scelta dell'hardware reale, ma incide direttamente sulla modellazione in simulazione (URDF / MJCF), sulla progettazione delle ricompense e sul successo del trasferimento Sim2Real.

## 1. Morfologia e gradi di libertà (DoF) \{#morphology-dof}

La morfologia meccanica del robot ne definisce lo spazio di lavoro, le proprietà dinamiche e la difficoltà di controllo:

| Morfologia del robot | DoF tipici | Caratteristiche fisiche | Principali sfide di controllo e apprendimento |
| :--- | :--- | :--- | :--- |
| **Braccio robotico da tavolo** | 6–7 DoF (braccio singolo) + pinza a 1–2 DoF | Base fissa, catena rigida, anello chiuso di posizione ad alta precisione | Evitamento delle collisioni, controllo di forza al contatto, generalizzazione su compiti di lunga durata |
| **Robot quadrupede** | 12 DoF (3 DoF per gamba: Hip Roll / Pitch + Knee) | Base flottante, supporto statico/dinamico su quattro punti | Andature su terreni complessi, slittamento dei piedi, reiezione di disturbi esterni |
| **Bipede su ruote / ruota-gamba** | 6–8 DoF (giunti delle gambe + motori nei mozzi delle ruote) | Pendolo inverso sottoattuato + crociera ad alta velocità su ruote | Equilibrio dinamico continuo, superamento di ostacoli e accoppiamento velocità-assetto |
| **Bipede / Umanoide** | Da 12 DoF (solo arti inferiori) a 29–43+ DoF (corpo intero con mani robotiche articolate) | Centro di massa elevato, poligono di supporto stretto, frequenti cambi di contatto | Coordinazione ad alta dimensionalità, efficienza energetica, recupero dalle cadute e manipolazione a corpo intero |

- **Catene cinematiche seriali vs. meccanismi a catena chiusa (quadrilatero articolato)**: la stragrande maggioranza dei bracci industriali e dei robot con zampe più diffusi adotta alberi cinematici seriali (rappresentati nativamente in URDF); alcuni robot leggeri (come [Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/) o determinati attuatori paralleli alla caviglia di umanoidi) includono quadrilateri articolati a catena chiusa che in MuJoCo devono essere chiusi esplicitamente tramite il vincolo `<equality><connect>`.
- **Centralizzazione delle masse (bassa inerzia delle gambe)**: i robot con zampe ad alta dinamica concentrano i motori di coscia e gamba il più vicino possibile all'anca o al tronco (trasmettendo il moto al ginocchio tramite bielle o cinghie sincrone), riducendo l'inerzia dell'estremità in oscillazione e rendendo più controllabili i passi rapidi e gli impatti di atterraggio.

## 2. Motori e riduttori: gli attuatori fissano il limite superiore del controllo \{#actuators}

Il cuore di un giunto robotico è la combinazione di **motore + riduttore + encoder + driver**. Rapporti di riduzione diversi producono comportamenti radicalmente diversi in termini di backdrivability (reversibilità meccanica) e controllo di forza:

| Schema di trasmissione | Rapporto di riduzione tipico | Vantaggi | Limiti | Applicazioni tipiche |
| :--- | :---: | :--- | :--- | :--- |
| **Trasmissione quasi diretta (QDD, motore brushless a rotore esterno + riduttore epicicloidale monostadio)** | `6:1 – 12:1` | Bassa inerzia riflessa, elevata backdrivability, resistenza agli urti, stima della coppia tramite correnti di fase | Elevato riscaldamento con coppie elevate continue, nessun autobloccaggio a motore spento | Unitree Go2 / G1, MIT Cheetah, robot ruota-gamba |
| **Riduttore armonico** | `50:1 – 160:1` | Gioco nullo, alta ripetibilità di posizionamento, elevato rapporto di riduzione, ingombro compatto | Bassa resistenza agli urti, non reversibile meccanicamente, richiede sensori di coppia esterni | Bracci collaborativi, arti superiori di alcuni umanoidi industriali |
| **Servocomandi su bus (es. Feetech / Dynamixel)** | `100:1 – 300:1` | Driver ed encoder magnetico integrati, basso costo, cablaggio semplice | Gioco meccanico degli ingranaggi (backlash), deriva termica, caduta di tensione (voltage sag) e attrito non lineare marcati | SO-101, Pupper, MicroDuck, piattaforme didattiche da tavolo |

- **Inerzia riflessa del rotore (armature)**: l'inerzia del rotore del motore $J_m$, riportata all'uscita del giunto attraverso il rapporto di riduzione $N$, viene amplificata di un fattore $N^2$ ($J_{\text{ref}} = N^2 J_m$). Se in simulazione si omette il parametro `armature` nel file MJCF, la politica tende facilmente a oscillare o divergere sull'hardware reale.
- **Caduta di tensione (voltage sag) e modellazione ad alta fedeltà degli attuatori**: quando più giunti spingono contemporaneamente, i servocomandi economici manifestano cadute di tensione della batteria, attrito statico di Coulomb e gioco meccanico degli ingranaggi (backlash); si vedano gli attuatori BAM e la modellazione del backlash in [MicroDuck RL](/docs/practices/humanoid/microduck-rl/) (attualmente in cinese).
- **Derivazioni di approfondimento**: le formule meccaniche complete per trasmissione quasi diretta (QDD), riduttore armonico, attuatori lineari (vite a ricircolo di sfere vs. vite a rulli planetari) e servocomandi su bus seriale (Feetech STS3215), il confronto tra architetture di teleoperazione a basso costo e la matrice di selezione CAN-FD / EtherCAT sono trattati in [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture).

## 3. Effettori finali e montaggio dei sensori \{#end-effectors}

- **Pinza parallela a due dita**: bassa dimensionalità di controllo (1 DoF), robusta e facile da addestrare con apprendimento per imitazione (es. ALOHA, SO-101), adatta a oltre l'80% dei compiti di presa, rilascio e manipolazione su tavolo.
- **Mano robotica articolata multidito (6–20+ DoF)**: consente rotazioni nella mano, uso di utensili e coordinazione tra più dita, ma presenta contatti complessi da modellare ed elevati costi di sensorizzazione, calibrazione e manutenzione (per un confronto trasversale tra mani robotiche articolate open source, bracci bimanuali e umanoidi a basso costo, vedi [Ecosistema hardware robotico open source](/docs/foundations/hardware/open-source-hardware-ecosystem)).
- **Montaggio meccanico dei sensori**: la rigidezza delle staffe di telecamere (telecamera in prima persona al polso + telecamera fissa in terza persona), IMU e LiDAR determina direttamente la stabilità dei parametri estrinseci — supporti flessibili inducono vibrazioni ad alta frequenza e deriva estrinseca durante la camminata veloce (vedi [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real)).

## 4. Checklist per la modellazione in simulazione e la scelta dell'hardware \{#checklist}

Quando si trasferisce con fedeltà un robot reale in simulazione (o si seleziona hardware per didattica e ricerca), verificare con attenzione i seguenti 6 punti:

1. **Massa, centro di massa e inerzia (Mass / CoM / Inertia)**: le esportazioni CAD trascurano spesso batterie, cablaggi e masse delle schede di calcolo, introducendo uno sbilanciamento avanti/indietro rispetto al robot reale.
2. **Limiti di giunto e definizione dello zero dell'encoder**: verificare che il verso positivo dei giunti in URDF/MJCF, i limiti software e lo zero dell'encoder reale coincidano perfettamente.
3. **Inviluppo coppia-velocità di picco**: limitare le uscite in simulazione mediante la curva coppia-velocità reale del motore, evitando che la politica apprenda azioni fisicamente irrealizzabili.
4. **Banda di controllo e comunicazione**: chiarire la massima frequenza stabile ad anello chiuso supportata dal bus di basso livello (CAN / CAN-FD / seriale / EtherCAT; vedi [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu)).
5. **Costi di manutenzione e ricambi**: per didattica e validazione algoritmica privilegiare piattaforme open source, facili da stampare in 3D o basate su componenti standardizzati (come SO-101, Pupper, MicroDuck).
6. **Semplificazione delle geometrie di collisione**: per le collisioni fisiche in simulazione approssimare i corpi con capsule, sfere e parallelepipedi, riservando le mesh visive al solo rendering per aumentare nettamente la velocità parallela e ridurre le singolarità del risolutore di contatto.

## Approfondimenti e progetti pratici \{#next-steps}

I capitoli collegati che non dispongono ancora di una traduzione italiana si aprono attualmente in cinese con un avviso di traduzione.

- **Comunicazione di basso livello e controllori**: [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) · [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Ecosistema hardware robotico open source](/docs/foundations/hardware/open-source-hardware-ecosystem) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) · [Controllori: PID → LQR → MPC](/docs/foundations/controllers/intro)
- **Modellazione e progetti pratici**: [CS123 Capitolo 4: Costruire il modello MJCF di un quadrupede](/docs/practices/quadruped/cs123/quadruped-mjcf) (attualmente in cinese) · [Flamingo · Modellazione del corpo e degli attuatori](/docs/practices/humanoid/flamingo-isaaclab/robot-and-env) (attualmente in cinese) · [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese)
