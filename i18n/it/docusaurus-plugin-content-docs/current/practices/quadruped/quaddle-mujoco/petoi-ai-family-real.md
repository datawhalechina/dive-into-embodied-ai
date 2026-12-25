---
title: "petoi ai family · Piano di prova su Scout"
sidebar_position: 15
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Il primo obiettivo è raggiungere una porta e fermarsi sotto supervisione. Il piano riguarda una versione preliminare di Scout. Mancano ancora risultati reali."
---

# petoi ai family · Piano di prova su Scout

Il primo obiettivo è raggiungere una porta e fermarsi sotto supervisione. Il piano riguarda una versione preliminare di Scout. Mancano ancora risultati reali.

## Controllare lo Scout disponibile \{#hardware}

![Disposizione proposta di camera, supporto mobile e IMU](@site/docs/practices/quadruped/quaddle-mujoco/figs/petoi-ai-family/hardware.webp)

Lo schema è una proposta. Annotare scheda, alimentazione, porte, corsa della testa e misurazione delle distanze. Verificare i dati grezzi prima degli acquisti.

- **Camera e testa.** Verificare i fotogrammi RGB con timestamp. Mantenere infrarossi e rotazione orizzontale se disponibili. Confrontare vista fissa e tre direzioni prima di motorizzare l’inclinazione.

- **IMU a sei assi.** Riutilizzare giroscopio e accelerometro integrati se forniscono dati grezzi. Altrimenti fissare il sensore al centro del dorso, lontano dalla testa mobile.

## Prove per fasi \{#tests}

| Fase | Procedura | Misure |
|---|---|---|
| 1 Banco | Da fermo, poi ruotare la testa. Calibrare intrinseci, estrinseci per angolo e tempi | Errore di riproiezione, ritardi, fotogrammi persi, cali di tensione |
| 2 Cammino | Arresto manuale disponibile. Camminare lentamente, girare, bloccare il percorso, oscurare la camera e inviare immagini vecchie | Distanza di arresto, partenze errate e sfocatura |
| 3 Mappa e spostamento | Ricostruire la mappa reale. Variare posizione, orientamento e luce. Valutare con metro e riferimenti angolari indipendenti | Pose corrette, rifiuti, falsi positivi e ritardo |
| 4 Promemoria | Dalla cucina alla camera via soggiorno. Provare risposta, silenzio e disconnessione | Arrivi, duplicati, conferme errate e completamento |

## Cosa succede senza rete? \{#edge}

La simulazione usa un processo separato sullo stesso computer tramite loopback. Un server domestico conserverà la mappa, cercherà candidati e stimerà la posa. Il robot gestirà sensori, passo, ostacoli e validità dei risultati. Le immagini resteranno locali per impostazione predefinita. Il cloud remoto sarà valutato in seguito.

**Esercizio.** Ritardare una posa affidabile ottenuta prima dello spostamento. Il robot deve restare fermo, scartarla e ripianificare solo dopo una nuova scansione verificata. Il silenzio deve generare una scadenza. Confrontare il [recupero simulato](./petoi-ai-family.md#recovery).
