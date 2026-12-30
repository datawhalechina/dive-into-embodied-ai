---
title: "MicroDuck RL: insegna un movimento al paperotto"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Guarda i movimenti, sperimenta con le ricompense e avvia il tuo primo addestramento PPO per far apprendere il paperotto per tentativi ed errori."
---

import {ActionGallery, TrainingLoop, RewardLab} from '@site/src/components/docs/practices/MicroDuckLesson';

# MicroDuck RL: insegna un movimento al paperotto

Se non scrivi a mano ogni singolo passo del movimento del paperotto, ma gli dici soltanto «così guadagni punti», può imparare ad alzarsi, girarsi e persino calciare una palla? Scegli prima un video e guarda la sua risposta.

[Guarda i movimenti ↓](#先看你想教它哪一招) · [Avvia l'addestramento ↓](#动手启动你的第一次训练) · [Prova il laboratorio di ricompensa ↓](#你来设计奖励)

## Guarda prima: quale mossa vuoi insegnargli? \{#先看你想教它哪一招}

Qui sotto trovi i replay di politiche addestrate in simulazione. Avvia un video e poi apri la domanda sottostante. I tre movimenti provengono ciascuno da una politica indipendente.

<ActionGallery />

In questa lezione scegliamo la **camminata su terreno piano** come compito pratico: l'obiettivo è intuitivo ed è facile variare la velocità per osservare il risultato. La rialzata e il calcio mostrati sopra sono abilità che potrai esplorare una volta compreso il flusso di addestramento.

| Il tuo percorso | Cosa serve | Cosa saprai fare al termine |
| --- | --- | --- |
| Esplora prima | Basta il browser | Capire il ciclo di addestramento e completare l'esperimento interattivo sulle ricompense e le domande di osservazione |
| Addestramento pratico | Linux, GPU NVIDIA, Git e uv installati | Avviare un addestramento PPO, salvare e riprodurre la tua politica |
| Sfida successiva | Aver completato il primo addestramento | Modificare un termine di ricompensa e confrontare i cambiamenti tramite video e metriche |

Non serve padroneggiare subito tutte le formule di PPO. Chiarisci prima tre domande: **cosa riesce a percepire? cosa può controllare? quali comportamenti ottengono punti?**

## Il paperotto non sta copiando un video passo dopo passo \{#小黄鸭不是在照着视频跳舞}

Immagina di insegnare a camminare a un bambino: gli dai l'obiettivo «vai avanti», lo lasci provare e gli dai un feedback in base al risultato. Qui il feedback è calcolato dalla funzione di ricompensa nell'ambiente di simulazione.

| Concetto | Cos'è nel compito di camminata | Come puoi intenderlo |
| --- | --- | --- |
| osservazione (`observation`) | Informazioni sull'assetto del corpo, angoli e velocità articolari, comandi obiettivo, ecc. | Come sono messo adesso e dove devo andare? |
| azione (`action`) | Imposta le posizioni obiettivo dei giunti, tradotte in movimento dal modello degli attuatori | Come devono muoversi gambe e corpo al passo successivo? |
| ricompensa (`reward`) | Segnali come inseguire la velocità obiettivo, mantenere l'assetto e ridurre il tremolio | Questo tentativo si è avvicinato all'obiettivo? |
| politica (`policy`) | La rete neurale che mappa le osservazioni in azioni | L'abitudine motoria che il paperotto impara gradualmente |
| `checkpoint` | Il modello salvato insieme allo stato di addestramento | Salvare su disco ciò che ha imparato finora |

Questa politica di camminata non guarda un video per imitarlo. I video sono solo dimostrazioni dopo l'addestramento: MuJoCo calcola la fisica del movimento, `mjlab` orchestra l'ambiente e PPO aggiorna la politica usando l'esperienza raccolta dai tentativi.

<TrainingLoop />

**Nota la differenza tra «fare un passo» e «imparare una volta»**: la politica emette azioni per molti passi consecutivi; PPO aggiorna la rete solo dopo aver raccolto un batch di esperienza. Usare molti ambienti paralleli equivale a far esercitare tanti paperotti insieme e mettere in comune la loro esperienza.

## Progetta tu la ricompensa \{#你来设计奖励}

Prova a indovinare prima: se premiamo soltanto «far andare lontano la palla», un paperotto che la sperona lontano ma cade a terra otterrà un punteggio alto? Fai un piccolo esperimento qui sotto con tre esiti ipotetici.

<RewardLab />

Prova a fare due cose: fa' ottenere il punteggio massimo a «Calciare e restare in equilibrio»; poi aumenta il costo d'azione e osserva quando «Restare fermo» diventa più conveniente.

L'addestramento reale coinvolge anche esplorazione, ritorno cumulato lungo l'intera traiettoria e condizioni di terminazione. Questo laboratorio serve a comprendere le regole di punteggio, non addestra un robot completo nel browser.

## In pratica: avvia il tuo primo addestramento \{#动手启动你的第一次训练}

I comandi seguenti usano Bash su Linux e vanno eseguiti nel repository del tutorial. Questa lezione segue il percorso NVIDIA CUDA; se non disponi di una GPU compatibile, puoi completare il percorso esplorativo qui sopra. La prima installazione scarica pacchetti di dimensioni notevoli: assicurati di avere banda e spazio su disco sufficienti.

### 1. Prepara l'ambiente: verifica di trovare il paperotto \{#1-准备环境确认能找到小黄鸭}

Clona o scarica prima il [repository del tutorial](https://github.com/datawhalechina/dive-into-embodied-ai), entra nella directory principale ed esegui:

```bash
cd codes/practices/humanoid/microduck-rl
uv sync --locked
uv run python -c "import torch; print('CUDA available:', torch.cuda.is_available())"
uv run list-envs
```

**Segnale di successo**: il controllo CUDA stampa `True` e nella lista dei compiti compare `Mjlab-Velocity-Flat-MicroDuck`. Tutti i comandi successivi vanno eseguiti in questa directory di codice. Le versioni delle dipendenze sono bloccate nel lockfile: al primo avvio mantieni la configurazione originale.

:::info[Posso scaricare direttamente i modelli mostrati nei video?]

Il repository attuale fornisce il codice e i video dimostrativi, ma non distribuisce insieme alla pagina i checkpoint corrispondenti alle clip in vetrina. Puoi guardare prima i video e poi addestrare il tuo modello seguendo i passi qui sotto. Se un corso fornisce un file modello, verifica sempre a quale compito e versione del codice corrisponde prima di riprodurlo.

:::

### 2. Esegui prima 5 iterazioni per verificare l'intera pipeline \{#2-先跑-5-轮检查整条链路}

```bash
WANDB_MODE=offline uv run train Mjlab-Velocity-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --env.seed 42 --agent.seed 42 \
  --agent.max-iterations 5 \
  --agent.logger tensorboard \
  --agent.experiment-name tutorial_smoke \
  --agent.upload-model False
```

Questo passaggio crea l'ambiente di simulazione, campiona esperienza ed esegue gli aggiornamenti PPO. **Segnale di successo**: nel terminale compaiono le iterazioni di addestramento, il programma termina regolarmente e lascia i log sotto `logs/rsl_rl/tutorial_smoke/`. Cinque iterazioni servono solo a verificare che tutto giri, non ad aspettarsi già una bella andatura.

| Sintomo riscontrato | Cosa controllare per prima cosa |
| --- | --- |
| Comando `uv` non trovato | Installa prima `uv`, poi esegui la sincronizzazione dell'ambiente |
| Il controllo CUDA restituisce `False` | Verifica che la GPU sia visibile all'ambiente corrente e che driver e Torch siano compatibili |
| Memoria GPU esaurita / OOM | Riduci `num-envs` da 64 a 32 o 16 e ripeti la prova breve |
| Compito non trovato | Controlla di essere nella directory di codice corretta e di aver completato `uv sync --locked` |
| Compaiono `NaN` / `Inf` | Conserva il messaggio d'errore e la configurazione, poi ispeziona valori anomali in modello, osservazioni e ricompense |

### 3. Addestramento vero e proprio: dagli più tentativi \{#3-正式练习给它更多尝试机会}

Dopo aver superato la prova breve, avvia il training su singolo compito qui sotto. Questo comando avvia **un nuovo esperimento da zero** e non riprende automaticamente dalle 5 iterazioni precedenti.

```bash
WANDB_MODE=offline uv run train Mjlab-Velocity-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --env.seed 42 --agent.seed 42 \
  --agent.max-iterations 1500 \
  --agent.save-interval 100 \
  --agent.logger tensorboard \
  --agent.experiment-name tutorial_walk \
  --agent.run-name first_walk \
  --agent.upload-model False
```

1500 iterazioni rappresentano il budget di osservazione per questa esercitazione, non una soglia garantita di apprendimento: qualità finale e durata dipendono da configurazione, hardware e dinamica del training. Il modello viene salvato ogni 100 iterazioni così da poter rivedere in seguito i suoi progressi.

Per osservare le curve di addestramento, apri un altro terminale nella stessa directory di codice ed esegui:

```bash
uv run tensorboard --logdir logs/rsl_rl/tutorial_walk --port 6006
```

Apri `http://localhost:6006` sulla macchina su cui gira il training (in caso di addestramento remoto, inoltra prima la porta 6006). Osserva come cambiano ritorno medio e durata degli episodi e verifica che non compaiano anomalie numeriche. **Quando la ricompensa sale, guarda comunque il video per capire che cosa ha davvero imparato.**

### 4. Apri il tuo checkpoint addestrato \{#4-打开自己的模型存档}

Al termine dell'addestramento, individua il checkpoint con il numero più alto dell'ultima esecuzione:

```bash
CKPT=$(find logs/rsl_rl/tutorial_walk -type f -name 'model_*.pt' | sort -V | tail -n 1)
printf '%s\n' "$CKPT"
test -f "$CKPT" && echo "File checkpoint trovato"
```

**Segnale di successo**: viene stampato il percorso di un file `.pt` realmente esistente insieme a `File checkpoint trovato`. Se il risultato è vuoto, verifica prima che il salvataggio sia andato a buon fine e non procedere con i comandi di replay. I comandi seguenti vanno eseguiti nello stesso terminale per mantenere la variabile `CKPT`.

Se hai un ambiente desktop grafico, apri la finestra interattiva:

```bash
uv run play Mjlab-Velocity-Flat-MicroDuck \
  --checkpoint-file "$CKPT" \
  --num-envs 1
```

Su una macchina remota senza schermo puoi esportare un video:

```bash
MUJOCO_GL=egl PYOPENGL_PLATFORM=egl \
uv run python scripts/render_mjlab_checkpoint.py \
  Mjlab-Velocity-Flat-MicroDuck \
  --checkpoint "$CKPT" \
  --mp4 /tmp/my-first-walk.mp4 \
  --frames 200 --lin-vel-x 0.15
```

**Segnale di successo**: viene generato `/tmp/my-first-walk.mp4`. Scarica il video sul tuo computer e osservalo per capire se avanza, se cade spesso o se i movimenti tremano. Il rendering offscreen richiede comunque un ambiente GPU/EGL funzionante: «nessun desktop» non significa «nessuna scheda grafica».

## Crea un album di crescita per il paperotto \{#给小黄鸭做一本成长相册}

Non conservare solo la clip più riuscita. Riproducendo i checkpoint iniziali, intermedi e finali dello stesso addestramento vedrai esattamente dove avviene l'apprendimento.

1. Vai in `logs/rsl_rl/tutorial_walk/`, trova la cartella di questa esecuzione, scegli tre file `model_*.pt` realmente presenti e annota i rispettivi numeri di iterazione.
2. Imposta `CKPT` sul percorso di ciascuno di essi e genera i video con lo stesso comando di rendering, chiamandoli `early.mp4`, `middle.mp4` e `late.mp4` per non sovrascriverli.
3. Mantieni identici compito, velocità, seed e inquadratura e compila la tabella di osservazione qui sotto. Usa i numeri reali dei file salvati senza dare per scontato che un'iterazione specifica esista.

| Domanda di osservazione | Fase iniziale | Fase intermedia | Fase finale |
| --- | --- | --- | --- |
| Riesce a restare in piedi con continuità? | Annota cosa osservi | Annota cosa osservi | Annota cosa osservi |
| Si muove nella direzione obiettivo? | Annota cosa osservi | Annota cosa osservi | Annota cosa osservi |
| Ci sono tremolii evidenti o cadute con reset? | Annota cosa osservi | Annota cosa osservi | Annota cosa osservi |

I video in vetrina su questa pagina provengono da compiti diversi e non vanno accostati come «storia evolutiva» di un unico compito: il vero album di crescita di questa esercitazione sono i tuoi tre video a parità di condizioni.

<details>
<summary>Perché non si può confrontare solo la ricompensa totale?</summary>

La ricompensa combina più termini. Quando modifichi i pesi, cambia anche la scala del punteggio complessivo e le ricompense totali di due esperimenti possono non essere più direttamente confrontabili. Registra metriche legate al compito a comando fisso (spostamento, errore di velocità, frequenza di caduta) e affiancale sempre ai video per interpretare i risultati.

</details>

## Sfide: da eseguire a progettare \{#闯关从会运行到会设计}

### Livello 1: cosa succede se cammina all'indietro? \{#第-1-关倒着走会怎样}

Nel comando di replay offscreen cambia `--lin-vel-x 0.15` in `--lin-vel-x -0.1` e usa un nome file diverso. Prevedi prima il movimento, poi confronta i due video.

<details>
<summary>Suggerimento: qui hai ri-addestrato il modello?</summary>

No. Stai usando lo stesso checkpoint: a cambiare è solo il comando in ingresso. La capacità di camminare all'indietro dipende dall'esperienza vista in addestramento e dalla capacità di generalizzazione della politica.

</details>

### Livello 2: meno tremolio o passo più veloce? \{#第-2-关少抖一点还是走快一点}

Cerca `action_rate_l2` e la relativa schedulazione del curriculum in `src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py`. Capisci come variano questo termine di ricompensa e il suo peso, poi progetta un esperimento che modifichi soltanto questo elemento.

<details>
<summary>Suggerimento: perché non basta cambiare un numero per dichiarare valido l'esperimento?</summary>

La schedulazione del curriculum può sovrascrivere il peso durante l'addestramento. Verifica prima la configurazione effettivamente attiva; usa un nuovo `experiment-name` per conservare l'originale e mantieni invariate il più possibile tutte le altre condizioni. Modificare la ricompensa richiede un nuovo addestramento e non si può verificare riproducendo il vecchio checkpoint.

</details>

### Livello 3: consegna un breve rapporto sperimentale sul paperotto \{#第-3-关交一份小黄鸭实验报告}

Consegna due video a parità di condizioni, una tabella comparativa e tre frasi: **cosa hai cambiato? cosa hai osservato? come verificherai il passo successivo?** Anche se il movimento peggiora, spiegare il motivo del fallimento costituisce un esperimento riuscito.

## Caso avanzato dalla comunità: staccarsi da terra basta per considerare riuscito il salto? \{#社区进阶案例离地就算跳跃成功了吗}

Metti prima in pausa appena prima dello stacco e prevedi cosa accadrà; poi avvia il video osservando rotazione del corpo, atterraggio e movimento successivo.

<video
  controls
  playsInline
  preload="none"
  style={{width: '100%', maxWidth: '960px'}}
  poster={require('@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-poster.webp').default}
  aria-label="Dimostrazione di movimento MicroDuck su scenario con ostacolo fornita da Sun Chengchao"
>
  <source src={require('@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-demo.mp4').default} type="video/mp4" />
  Il tuo browser non supporta la riproduzione video; usa il link MP4 qui sotto.
</video>

**Autore: Sun Chengchao, ripubblicato con il permesso dell'autore.** [Apri MP4](@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-demo.mp4). Il video dura circa 24 secondi e proviene dalla demo di addestramento dell'autore per osservazione e discussione in questa sezione; non è il risultato del comando singolo mostrato sopra. Questa copia didattica conserva l'intero filmato senza traccia audio e alla velocità originale.

### Scomponi «sembra bello» in fasi verificabili \{#把动作好看拆成可检查的阶段}

| Fase | Cosa annotare guardando il video | Cosa serve ancora per confermare la conclusione |
| --- | --- | --- |
| Stacco | Assetto prima e dopo il distacco da terra e variazione visiva della velocità | Contatti dei piedi, definizione della velocità verticale e istante di campionamento |
| Superamento / capovolta | Posizione del robot rispetto all'ostacolo ed eventuale capovolgimento del corpo | Geometria dell'ostacolo, traiettoria completa e registro delle collisioni |
| Atterraggio | Se recupera l'appoggio o mostra sbilanciamenti evidenti | Stato dei contatti, assetto e causa di terminazione |
| Proseguimento | Se continua a muoversi dopo l'atterraggio o se il fotogramma mostra un salto netto | Log di `episode/reset` e criteri di completamento definiti a priori |

Le etichette sovraimpresse `v`, `vz`, `z` e `AIR` provengono dal debug dell'autore. Sistema di riferimento, unità e logica di attivazione di `AIR` vanno verificati sul codice dell'autore: la sola comparsa dell'etichetta non dimostra che il superamento o l'atterraggio siano riusciti. Poiché questo caso fornisce il video senza codice del compito, checkpoint né configurazione di training, non deduciamo dal filmato né la funzione di ricompensa né tempi o tassi di successo.

Esercizio: scegli un singolo movimento e registra tre istanti («prima dello stacco — in volo — dopo l'atterraggio»). Elenca separatamente **ciò che puoi confermare dalle immagini** e **ciò che richiede i log per essere giudicato**, poi definisci un criterio misurabile di successo, ad esempio «superare l'ostacolo specificato senza collisioni, mantenere il supporto dopo l'atterraggio e avanzare per una durata prefissata». Distanze, tolleranze d'assetto e durata vanno fissate prima della valutazione.

<details>
<summary>Bastano l'etichetta AIR e la posa finale in piedi?</summary>

No. Il distacco da terra indica soltanto che è scattata una certa condizione di stato, e la postura eretta finale potrebbe derivare da un reset. Per giudicare riuscito l'intero gesto occorre allineare temporalmente al video i log di contatto, collisione e terminazione/reset, verificando i criteri del compito definiti in anticipo.

</details>

## Approfondisci: individua ogni livello nel codice \{#继续深入找到代码里的每一层}

| Cosa vuoi capire | Da dove partire |
| --- | --- |
| Come vengono registrati i compiti | `src/mjlab_microduck/tasks/__init__.py` |
| Osservazioni, ricompense e curriculum della camminata | `src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` |
| Come si calcolano ricompense e osservazioni | `src/mjlab_microduck/tasks/mdp.py` |
| Come i motori rispondono alle posizioni obiettivo | `src/mjlab_microduck/actuator/` |
| Come un checkpoint diventa un video | `scripts/render_mjlab_checkpoint.py` |
| Come concatenare i movimenti (corsa → salto → muro → capovolta) | [Curriculum di salto del muro](/docs/practices/humanoid/microduck-rl/wall-curriculum) + `codes/practices/humanoid/microduck-wall-curriculum/` |

<details>
<summary>Approfondimento: cosa sta ottimizzando PPO?</summary>

La politica non insegue soltanto la ricompensa del singolo passo, ma impara a massimizzare il ritorno atteso a lungo termine. Dai campioni raccolti, PPO stima il vantaggio (*advantage*) di un'azione: quanto il risultato ottenuto sia stato migliore rispetto a quanto previsto in quel momento. Durante l'aggiornamento limita l'ampiezza del cambiamento della politica, riducendo il rischio che un singolo passo distrugga comportamenti già appresi.

Nel codice puoi seguire la catena «configurazione ambiente → campionamento rollout → aggiornamento PPO in `rsl_rl`». Completa prima una coppia di esperimenti di controllo: leggere i dettagli dell'algoritmo con domande concrete in mente renderà tutto molto più chiaro.

</details>

Cerchi l'origine dei modelli, la tabella completa delle modalità, i campi di accettazione o i movimenti creativi? Consulta le [Note sperimentali e movimenti creativi](/docs/practices/humanoid/microduck-rl/experiment-notes). Pronto a concatenare i singoli gesti in una sequenza completa? Passa al [Curriculum di salto del muro](/docs/practices/humanoid/microduck-rl/wall-curriculum): 12 passi per portare il paperotto dalla capovolta su piano alla catena completa oltre il muretto da 5 cm. Questi materiali servono per approfondimento e verifica, non sono prerequisiti per completare la lezione base.
