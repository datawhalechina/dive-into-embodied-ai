---
title: "Panoramica su localizzazione, tatto e sistemi di percezione"
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
description: "Quadro completo dei sistemi di percezione per l'IA incarnata: propriocezione, localizzazione visiva, di profondità e LiDAR, stima tattile e del contatto dei piedi, fusione multisensore e percorso di studio sulla calibrazione."
---

# Panoramica su localizzazione, tatto e sistemi di percezione

Un robot non vive direttamente in un vettore di stato pulito della simulazione, ma in un insieme di **flussi di dati sensoriali dotati di timestamp, sistemi di riferimento, rumore e latenza**. Il sistema di percezione ha il compito sia di comprendere il mondo tridimensionale esterno (visione, profondità, nuvole di punti, semantica), sia di stimare con precisione lo stato interno del robot e le forze di contatto (propriocezione, stima dello stato, tatto).

## 1. L'architettura a tre livelli della percezione incarnata \{#architecture}

| Livello di percezione | Sensori tipici | Informazioni in uscita | Ruolo principale |
| :--- | :--- | :--- | :--- |
| **Propriocezione** | Encoder magnetici di giunto, IMU (giroscopio + accelerometro), correnti di fase dei motori | Angoli/velocità di giunto, velocità angolare del corpo, proiezione della gravità, coppie stimate | Base indispensabile per il controllo del movimento e la stima dello stato a 50–1000 Hz |
| **Contatto e tatto** | Interruttori di pressione sui piedi, sensori di forza/coppia a 6 assi, sensori visuo-tattili (es. GelSight) | Stato di contatto del piede, forze normali/tangenziali di contatto, slittamento e geometria locale | Cambio di andatura nei robot con zampe, prevenzione dello slittamento, assemblaggio cedevole e presa sicura senza schiacciare oggetti fragili |
| **Esterocezione** | Telecamere RGB / RGB-D, LiDAR 3D, telecamere a eventi | Immagini, mappe di profondità, mappa altimetrica locale (elevation map), nuvole di punti 3D e caratteristiche semantiche | Percezione per il superamento di ostacoli, localizzazione e mappatura SLAM, rilevamento oggetti e ingressi per decisioni VLA |

## 2. Problemi chiave nella localizzazione e nella stima dello stato \{#localization-state-estimation}

1. **Stima dello stato per robot con zampe e basi mobili**: durante movimenti ad alta velocità, la sola odometria su ruote o zampe accumula deriva a causa dello slittamento, mentre la pura integrazione dell'IMU diverge in pochi secondi. In ambito ingegneristico si utilizza in genere un **EKF / UKF o un Grafo di fattori (Factor Graph)** per fondere dati IMU ad alta frequenza (200–1000 Hz), vincoli cinematici di contatto dei piedi e odometria visiva o LiDAR a bassa frequenza (10–30 Hz).
2. **Informazioni privilegiate e stima implicita (approccio RL)**: nel controllo della locomozione con apprendimento per rinforzo, la politica spesso non dispone direttamente della velocità lineare esatta della base né del coefficiente di attrito del terreno; si ricorre quindi a un **Actor-Critic asimmetrico** o alla **Codifica della storia delle osservazioni (RMA / Teacher-Student)** affinché la politica deduca implicitamente velocità e caratteristiche del terreno dagli ultimi passi di osservazione propriocettiva.
3. **Allineamento di timestamp e sistemi di riferimento**: anche un disallineamento temporale di soli 20–50 ms o un errore di calibrazione estrinseca di pochi gradi tra telecamera e IMU può far deviare una presa dinamica dal bersaglio o disallineare la mappa altimetrica dai punti di appoggio dei piedi — una delle cause più subdole di degrado delle prestazioni nel passaggio Sim2Real.

## 3. Percezione tattile e manipolazione ricca di contatti \{#tactile}

Durante operazioni come inserimenti, svitamenti, presa di oggetti fragili o camminata alla cieca su terreni complessi, la sola visione risulta spesso occlusa dalla mano o dal corpo del robot:

- **Stima del contatto dei piedi**: i quadrupedi privi di sensori di forza ai piedi utilizzano spesso un **Osservatore del momento generalizzato** o i residui della corrente dei motori per stimare le forze di contatto, combinandoli con picchi improvvisi dell'accelerazione del piede per rilevare l'istante di impatto al suolo.
- **Tatto nella manipolazione**:
  - *Matrici a bassa dimensionalità / sensori di forza-coppia*: forniscono direttamente forza e coppia a 6 assi ($F_x, F_y, F_z, \tau_x, \tau_y, \tau_z$), integrandosi naturalmente con il [controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control);
  - *Sensori visuo-tattili (es. GelSight / DIGIT)*: impiegano una microcamera per riprendere la deformazione di una superficie elastomerica, restituendo texture di contatto ad alta risoluzione e vettori di slittamento che possono essere forniti direttamente ai codificatori multimodali delle politiche di apprendimento per imitazione o VLA (si veda [Percezione visuo-tattile e manipolazione con mani articolate](./tactile-and-dexterous-manipulation)).

## 4. Percorso di studio sulla percezione nel sito \{#learning-path}

Questa sezione raccoglie 6 approfondimenti ingegneristici dedicati e 1 modulo sulla visione multimodale; si consiglia di leggerli seguendo un ordine guidato dai problemi (questa panoramica, i capitoli 1–6 e la guida VLM sono disponibili in cinese, inglese e italiano; tra i progetti pratici correlati in fondo alla pagina, il capitolo 8 di CS123 è disponibile solo in cinese, mentre Petoi Quaddle · VLA e localizzazione visiva è disponibile in cinese e inglese, quindi le pagine non ancora tradotte in italiano mostrano un avviso di fallback in cinese all'apertura):

| Modulo | Problema principale affrontato | Stato della traduzione | Esperimento / Approfondimento |
| :--- | :--- | :--- | :--- |
| [1. Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) | Come trasformazioni di coordinate, sincronizzazione temporale ed errori estrinseci compromettono l'anello chiuso su hardware reale | ZH / EN / IT | [Laboratorio interattivo di calibrazione dei sensori](/perception/sensor-calibration-playground) |
| [2. ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation) | Deriva dell'odometria, allineamento di sensori a frequenze diverse e implementazione della fusione per la stima dello stato | ZH / EN / IT | — |
| [3. Estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection) | Modello pinhole, correzione della distorsione, proiezione di nuvole di punti su immagine e calibrazione mano-occhio (hand-eye) | ZH / EN / IT | — |
| [4. Calibrazione online, valutazione e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis) | Rilevamento della deriva a runtime, regolazione fine degli estrinseci online e checklist per la diagnosi dei guasti di percezione | ZH / EN / IT | — |
| [5. Percezione visuo-tattile e manipolazione con mani articolate](./tactile-and-dexterous-manipulation) | Fotometria stereo GelSight/DIGIT e rilevamento slittamento, controllo ibrido/ammettenza, retargeting per mani articolate e compromessi di simulazione tattile | ZH / EN / IT | [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) |
| [6. Simulazione visuo-tattile e pelli tattili open source](./tactile-simulation-and-skins) | Evoluzione e compromessi dei motori di simulazione TACTO / Taxim / TacEx, pelle magnetica intercambiabile senza colla AnySkin, matrici di selezione e diagnostica della deriva | ZH / EN / IT | [VLA force-aware e visuo-tattili](/docs/foundations/vla/tactile-and-force-aware-vla) |
| [Modelli visione-linguaggio (VLM)](/docs/foundations/vlm/intro) | Rappresentazione visiva ViT, allineamento immagine-testo e collegamento tra comprensione multimodale e VLA | ZH / EN / IT | [Approfondimento sui modelli VLA](/docs/foundations/vla/vla-intro) |

## Progetti pratici correlati \{#related-practices}

- [CS123 Capitolo 8: Percezione visiva e inseguimento della palla ad anello chiuso](/docs/practices/quadruped/cs123/perception)
- [Petoi Quaddle da zero a uno · VLA e localizzazione visiva](/docs/practices/quadruped/quaddle-mujoco/vla-data)
- [Roadmap di manipolazione mobile e navigazione](/docs/practices/mobile-manipulation/placeholder)
