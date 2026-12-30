---
title: Panoramica dei fondamenti
sidebar_position: 1
displayed_sidebar: foundationsOverviewSidebar
---

# Albero delle competenze teoriche: costruire le basi ingegneristiche dell'IA incarnata per capacità di sistema

L'albero delle competenze teoriche segue ciò che serve ai progetti pratici successivi, permettendo a chi studia di individuare le proprie lacune lungo quattro aree (“cervello, cervelletto, sistema percettivo, basi ingegneristiche”) prima di passare ai moduli dedicati per uno studio continuativo.

Se non conosci ancora il quadro generale del settore, puoi iniziare da [Introduzione](/docs/introduction/intro): presenta i concetti fondamentali dell'IA incarnata, la sua evoluzione, le abilità dei robot, le piattaforme fisiche, le sfide principali, lo stack tecnologico e i profili professionali.

Questa panoramica e la maggior parte dei moduli elencati di seguito (13 su 15 collegamenti, tra cui RL e apprendimento per imitazione, VLA, modelli del mondo, RUA, controllori, VLM, percezione, simulazione, ROS2 e strutture meccaniche) sono tradotti in italiano; le restanti pagine solo in cinese (pianificazione del movimento / MoveIt 2 e comunicazione CAN e MCU) e i sottocapitoli non ancora tradotti mostrano un avviso di traduzione all'apertura.

## Moduli disponibili \{#当前可学习模块}

| Area dell'albero | Modulo | Domanda chiave | A supporto di |
|---|---|---|---|
| Cervello: Decisioni intelligenti | [Apprendimento per rinforzo e controllo](./rl-for-robotics/intro) | Come si applica il RL ai robot? Include l'apprendimento per imitazione (apprendimento di politiche guidato dai dati). | Progetti su quadrupedi, bipedi e bracci robotici |
| Cervello: Decisioni intelligenti | [Modelli visione–linguaggio–azione (VLA)](./vla/vla-intro) | Cosa fanno oggi i grandi modelli per l'IA incarnata? | Progetti basati su VLA |
| Cervello: Decisioni intelligenti | [Modelli del mondo](./world-model/intro) | Come si applicano i modelli del mondo agli scenari di IA incarnata? | Progetti basati su VLA |
| Cervello: Decisioni intelligenti | [Agente per l'uso di robot (RUA)](./agentic-robotics/intro) | Come possono grandi modelli e agenti di codice orchestrare ed evolvere un sistema robotico tramite strumenti, verifica e Harness? | Progetti su quadrupedi, bracci robotici e VLA-in-Harness |
| Cervelletto: Controllo del movimento | [Controllo con apprendimento per rinforzo](./rl-for-robotics/ppo) | Come si collega l'apprendimento di politiche al controllo continuo e ai compiti robotici? | Progetti su quadrupedi, bipedi e bracci robotici |
| Cervelletto: Controllo del movimento | [Controllori](./controllers/intro) | Come passare da PID e LQR a MPC, controllo d'impedenza e integrazione con ROS2 / simulazione? | Controllo dei giunti, inseguimento di traiettorie e robot mobili |
| Cervelletto: Controllo del movimento | [Pianificazione del movimento](./robotics-and-ros2/moveit2_basics) | Come passare dai modelli e dall'albero dei riferimenti al ciclo chiuso di pianificazione in MoveIt 2? | Progetti su bracci robotici e manipolazione mobile |
| Sensi: Percezione | [Modelli visione–linguaggio (VLM)](./vlm/intro) | Come comprendono immagini e linguaggio i modelli multimodali? | Progetti basati su VLA |
| Sensi: Percezione | [Localizzazione, tatto e calibrazione dei sensori](./perception/placeholder) | Come comprende un robot l'ambiente esterno, il proprio stato di contatto e l'affidabilità dei sensori? | Progetti di manipolazione mobile, quadrupedi e umanoidi |
| Sensi / Ingegneria | [Calibrazione dei sensori e sim2real](./perception/sensor-calibration-sim2real) | Come influenzano il ciclo chiuso su robot reale i sistemi di riferimento, i timestamp e gli errori estrinseci? | Impiego su robot reali, sim2real e riproduzione dei dati |
| Ingegneria | [Strumenti di simulazione](./simulation/intro) | Come eseguire un robot in simulazione? | Tutti i progetti pratici |
| Ingegneria | [ROS2](./robotics-and-ros2/intro) | Come si integrano in un sistema trasformazioni di coordinate, FK/IK, tf2, URDF e MoveIt 2? | Bracci robotici, quadrupedi e tutti i progetti pratici |
| Ingegneria | [Comunicazione CAN e MCU](./communication/can-mcu) | Come comunicano in modo affidabile computer host, MCU e attuatori? | Impiego su robot reali e adattamento hardware |
| Ingegneria | [Strutture meccaniche](./hardware/placeholder) | Come formano il corpo del robot link, giunti, motori ed effettori finali? | Scelta della piattaforma e progetti su robot reali |
| Ingegneria | [Apprendimento per imitazione](./rl-for-robotics/imitation-learning) | Come addestrare politiche a partire dai dati dimostrativi? | Progetti su LeRobot, VLA e bracci robotici |
