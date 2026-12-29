---
title: "Panoramica degli approcci all'IA incarnata"
description: "Comprendi l'IA incarnata attraverso compiti, metodi e supporto ingegneristico e trova introduzione, fondamenti e progetti."
sidebar_position: 2
---
# Panoramica degli approcci all'IA incarnata

Inizia dall'[introduzione](/docs/introduction/intro) per comprendere compiti, piattaforme e relazioni tra percezione, decisione, controllo e ingegneria.

## Tre prospettive su una tecnica \{#perspectives}

| Prospettiva | Domanda | Esempi |
| --- | --- | --- |
| Compito | Cosa deve ottenere il robot? | Presa e manipolazione, navigazione, locomozione con zampe, manipolazione mobile |
| Metodo | Come risolvere il problema? | Percezione e stima, pianificazione e controllo, imitazione, rinforzo, VLA, modelli del mondo |
| Supporto ingegneristico | Come addestrare, eseguire e validare? | Dati, simulazione, valutazione, corpi, sensori, comunicazione, ROS2 |

Le prospettive si sovrappongono. Un braccio può afferrare con pianificazione e controllo oppure apprendere una politica dalle dimostrazioni. Entrambi richiedono osservazioni, azioni e criteri di successo chiari.

## Dalla comprensione alla pratica \{#practice}

1. Leggi l'[introduzione](/docs/introduction/intro) per capire il ciclo completo.
2. Scegli un corso a capitoli o un esperimento nei [progetti](/practices). Registra risultati e analizza guasti.
3. Quando incontri una lacuna, consulta i [fondamenti](/foundations). Per simboli e concetti di RL, usa la [guida rapida a termini e formule](/docs/foundations/rl-for-robotics/quick-reference); i capitoli su MDP e differenza temporale, disponibili in cinese e inglese, offrono anche spiegazioni espandibili ed esempi numerici.
4. Apri [Simulazione](/simulation) per controllare i robot con tastiera o pulsanti, provare in tempo reale le politiche RL addestrate di Go2, Pupper v3, Unitree G1 / H1 / H1-2 (camminata umanoide LSTM) e MicroDuck (andatura PPO a 14 DoF) oltre al riferimento periodico Quaddle, e testare il recupero da **Spinta (`P`)** laterale.
5. Quando una politica manifesta vibrazioni e oscillazioni, presa a vuoto e offset sistematico, perdita di memoria nei compiti a lungo orizzonte, instabilità improvvisa in Sim2Real o reward hacking, consulta il [Manuale pratico di debug e diagnosi dei guasti per politiche incarnate](/docs/overview/embodied-debugging-playbook) per individuare la causa radice in modo sistematico tramite la matrice di triage a livelli e i test di isolamento minimo.

Per ROS2, parti dalla [panoramica del tutorial](/docs/foundations/robotics-and-ros2/intro). Il [codice di supporto](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/foundations/robotics-and-ros2/README.it.md) include script autonomi di cinematica e pacchetti ROS di riferimento; la configurazione MoveIt va generata nella lezione 10.

## Guide di riferimento \{#references}

- [Embodied-AI-Guide](https://github.com/TianxingChen/Embodied-AI-Guide/blob/main/README.md): indice di algoritmi, infrastruttura, controllo e hardware.
- [PKU EPIC Lab · embodied-ai-start](https://github.com/jiangranlv/embodied-ai-start): introduzione da compiti e abilità ai metodi di ricerca.

Il sito usa queste fonti per organizzare percorsi di apprendimento e spiegazioni originali. Consulta tutorial e progetti originali per i dettagli.
