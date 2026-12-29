---
title: "0. Panoramica sui controllori"
sidebar_position: 1
displayed_sidebar: foundationsControllersSidebar
---

# 0. Panoramica sui controllori

Il controllore è lo strato del sistema robotico più vicino agli attuatori. I modelli di livello superiore decidono "che cosa fare", la pianificazione del movimento stabilisce "come muoversi", mentre il controllore fa sì che motori, giunti ed effettori finali seguano effettivamente e in modo stabile la traiettoria desiderata.

L'obiettivo di questa serie non è trasformare la teoria del controllo in una lezione puramente matematica, ma costruire un percorso di apprendimento ingegneristico:

```text
Feedback dell'errore
  -> PID / PD
  -> Controllo discreto e saturazione
  -> Spazio degli stati e LQR
  -> Inseguimento di traiettoria
  -> MPC
  -> Controllo d'impedenza e controllo di forza
  -> Integrazione ROS2 / Simulazione / RL / VLA
  -> Stack di controllo ottimo e pianificazione (Pinocchio / Crocoddyl / cuRobo)
```

Al termine di questo percorso dovresti saper rispondere a queste domande:

- Perché i compiti robotici richiedono necessariamente il controllo ad anello chiuso?
- Quale problema risolve ciascuno dei tre termini del PID, e perché durante la taratura compaiono oscillazioni, sovraelongazione o risposta lenta?
- Perché nella pratica ingegneristica reale contano frequenza di campionamento, unità di misura, saturazione, filtraggio e saturazione integrale (windup)?
- Quali informazioni sul modello sfruttano LQR e MPC in più rispetto al PID?
- Perché nei compiti a contatto non è sufficiente il solo controllo di posizione?
- Come si collega un controllore a MoveIt 2, `ros2_control`, MuJoCo, alle politiche di apprendimento per rinforzo e alle azioni dei modelli VLA?
- Quale livello di problema risolvono rispettivamente Pinocchio, Crocoddyl e NVIDIA cuRobo, e come sceglierli in base a gradi di libertà, commutazione dei contatti e piattaforma di calcolo?

## Capitoli del corso \{#课程章节}

Questa panoramica e tutti i capitoli da 1 a 9 sono in italiano.

| Capitolo | Tema | Che cosa imparerai |
|---|---|---|
| [1. Anello chiuso e PID](./feedback-pid) | Costruire l'intuizione del controllo dal feedback dell'errore | Anello aperto / anello chiuso, termini P / I / D, controllo PD di giunto |
| [2. Ingegneria del PID](./pid-engineering) | Trasformare le formule in codice affidabile | Discretizzazione, saturazione, anti-windup, filtraggio della derivata, procedura di taratura |
| [3. LQR](./state-space-lqr) | Dal singolo errore allo stato del sistema | Variabili di stato, linearizzazione, pesi Q e R, guadagno di retroazione |
| [4. Inseguimento di traiettoria](./trajectory-tracking) | Seguire una traiettoria variabile nel tempo | Riferimenti di posizione / velocità / accelerazione, feedforward e feedback, sincronizzazione temporale |
| [5. MPC](./mpc) | Ottimizzazione a orizzonte scorrevole sotto vincoli | Orizzonte di predizione, funzione di costo, vincoli dinamici, risoluzione in tempo reale |
| [6. Controllo d'impedenza e controllo di forza](./impedance-force-control) | Far interagire il robot con l'ambiente in sicurezza | Rigidezza, smorzamento, cedevolezza, forza di contatto all'effettore finale |
| [7. Integrazione di sistema](./integration) | Collegarsi allo stack software reale del robot | `ros2_control`, MoveIt 2, MuJoCo, interfacce di azione RL / VLA |
| [8. Percorso di esercizi](./practice-roadmap) | Allenamento dalla simulazione al progetto | Esercizi pratici, checklist di debug, domande da colloquio |
| [9. Stack di controllo ottimo e pianificazione](./optimal-control-and-motion-gen-stack) | Collegare le formule agli stack open source moderni | Derivate analitiche con Pinocchio, FDDP/BoxFDDP con Crocoddyl, ottimizzazione di traiettoria con evitamento ostacoli su GPU cuRobo e matrice di selezione |

## Posizione nello stack di controllo \{#控制栈位置}

Un sistema robotico tipico può essere suddiviso in quattro livelli:

| Livello | Ingresso | Uscita | Moduli tipici |
|---|---|---|---|
| Livello di compito | Istruzioni, oggetto bersaglio, stato della scena | Sotto-compiti o pose obiettivo | VLA, pianificatore LLM, macchine a stati finiti |
| Livello di pianificazione | Posa obiettivo, mappa, modello del robot | Percorsi, traiettorie, sequenze di contatto | MoveIt 2, cuRobo, RRT, CHOMP, pianificazione dell'andatura |
| Livello di controllo | Traiettoria desiderata, stato attuale | Comandi di posizione / velocità / coppia | PID, LQR, MPC, controllo d'impedenza, Pinocchio / Crocoddyl |
| Livello di attuazione | Comandi di controllo | Corrente del motore, movimento dei giunti | Driver dei motori, MCU, CAN, EtherCAT |

La responsabilità centrale del controllore è **ridurre lo scarto tra lo stato desiderato e lo stato reale**. Questo scarto può essere un errore d'angolo di giunto, un errore di posa dell'effettore finale, un errore di velocità del centro di massa oppure un errore di forza di contatto.

La forma tipica ad anello chiuso può essere scritta come:

$$
\begin{equation}\label{eq:controllers-loop-law}
u_t = f(x_t, x_t^\*, \dot{x}_t^\*, \theta)
\end{equation}
$$

dove $x_t$ è lo stato attuale, $x_t^\*$ è lo stato obiettivo, $u_t$ è l'ingresso di controllo e $\theta$ rappresenta i parametri del controllore. La differenza tra i vari controllori risiede soprattutto nel modo in cui viene progettata la funzione $f$.

## Prerequisiti \{#前置基础}

Prima di iniziare questo percorso non è necessario aver già completato un corso classico completo di teoria dei controlli, ma è utile avere:

- Capacità di leggere array, cicli e funzioni in Python / C++.
- Familiarità con le grandezze fondamentali della robotica: angolo di giunto, velocità di giunto, coppia e posa dell'effettore finale.
- Aver letto [Primi passi con MuJoCo](/docs/foundations/simulation/mujoco) o sapere almeno come un simulatore fa avanzare un passo temporale.
- Se lavori con bracci robotici, è consigliabile aver visto prima [Cinematica e trasformazioni di coordinate](/docs/foundations/robotics-and-ros2/kinematics_transform).

Se preferisci partire subito dalla pratica, puoi iniziare da [Attuatori e controllo PD](/docs/practices/quadruped/cs123/pid-control): quel capitolo mostra in esecuzione la risposta ad anello chiuso di un singolo giunto, la sovraelongazione, lo smorzamento e l'errore a regime, rappresentando il miglior primo tassello per comprendere i controllori. (I capitoli collegati di simulazione, ROS2 e CS123 sono attualmente in cinese.)
