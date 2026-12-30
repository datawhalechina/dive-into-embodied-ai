---
title: "MicroDuck: note sperimentali e movimenti creativi"
sidebar_position: 99
displayed_sidebar: practicesHumanoidSidebar
---

# Note sperimentali e movimenti creativi

Questa pagina raccoglie l'origine dei materiali del tutorial, i risultati sperimentali storici e le esplorazioni creative non incluse nel percorso principale. Per iniziare da zero parti dal [tutorial pratico MicroDuck](/docs/practices/humanoid/microduck-rl). Quelli che seguono sono appunti sperimentali già esistenti; gli addestramenti non sono stati rieseguiti in occasione di questa revisione della pagina.

## Come interpretare questi appunti \{#如何理解这些记录}

Caricare un checkpoint e generare un replay è cosa diversa dal superare i criteri di successo del compito. Inoltre, i risultati visti in una clip breve non possono essere generalizzati automaticamente a più seed, altri terreni o hardware reale. I 18 replay di modalità nello storico non implicano che tutti e 18 i movimenti abbiano superato l'accettazione di completezza.

<details>
<summary>Visualizza il riepilogo storico delle metriche cross-modalità</summary>

![Riepilogo delle metriche di addestramento per un sottoinsieme di modalità](@site/docs/practices/humanoid/microduck-rl/figs/microduck-matrix-summary.webp)

Il grafico include soltanto le metriche aggregate esportabili da TensorBoard. Poiché le definizioni di ricompensa differiscono tra compiti, non è possibile confrontare direttamente la qualità motoria tra compiti diversi usando i soli valori numerici di ricompensa.

</details>

## Registro di accettazione: tre movimenti principali in vetrina \{#验收记录三个主展示动作}

In questo ciclo i movimenti principali in vetrina sono stati riselezionati tramite replay a condizioni fisse nell'ambiente reale `mjlab`. La scelta finale ricade su rialzata su ruote, sterzata su ruote e calcio alla palla: la sequenza motoria è chiara, i materiali sono inquadrati da vicino e la clip del calcio è stata tagliata prima del successivo reset dell'ambiente.

| Movimento | Descrizione | Accettazione a condizioni fisse | GIF | MP4 |
| --- | --- | --- | --- | --- |
| RollerStandUp | Si rialza da posizione prona e mantiene la postura eretta | Resta in piedi dopo la rialzata; i fotogrammi iniziali proni sono contati separatamente nello screening | [Riproduci](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.gif) | [Scarica](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.mp4) |
| Velocity-Swizzle | Sterzata su ruote | `0/150` fotogrammi sospetti di caduta; altezza minima del torso `0.0975 m`; verticalità minima `0.9887` | [Riproduci](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.gif) | [Scarica](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.mp4) |
| BallKick-Flat | Calcio alla palla e recupero posturale | `0/120` fotogrammi sospetti di caduta; altezza minima del torso `0.0955 m`; verticalità minima `0.7072` | [Riproduci](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.gif) | [Scarica](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.mp4) |

I tre video e tutti i campi di accettazione sono raccolti in [`figs/focus-final/evaluation.tsv`](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/evaluation.tsv). Il protocollo unificato usa il vero ambiente `mjlab`, seed fisso `42`, ambiente singolo a `50 Hz`; `fell_like` serve solo a individuare instabilità evidenti nelle immagini e non sostituisce test multi-seed né prove su robot reale.

Le configurazioni `StandUp-Flat` e `GroundPick-Flat`, addestrate intensivamente in precedenza, restano negli script di training e nei log sperimentali. La revisione attuale ha mostrato pose intermedie discontinue in `StandUp` e una postura ancora bassa in `GroundPick` anche dopo il fine-tuning, motivo per cui non figurano nella vetrina principale. Il calcio principale in vetrina deriva da un replay separato a condizioni fisse, ritagliato sul segmento di chiusura stabile dopo il tiro.

Nella tabella seguente, «Iterazioni» indica l'iterazione del checkpoint finale e «Replay» indica che il checkpoint è stato caricato dallo script offscreen generando un video. `✅` denota lo stato di verifica tecnica del replay, non la stabilità garantita su ogni terreno casuale, velocità o robot fisico.

| Modalità | ID compito | Checkpoint | Replay |
| --- | --- | ---: | :---: |
| Camminata su piano | `Velocity-Flat` | 3000 | ✅ |
| Camminata su terreno accidentato | `Velocity-Rough` | 3000 | ✅ |
| Velocità + rialzata su piano | `VelStand-Flat` | 2500 | ✅ |
| Velocità + rialzata su terreno accidentato | `VelStand-Rough` | 2500 | ✅ |
| Rialzata su piano | `StandUp-Flat` | 4000 | ✅ |
| Rialzata su terreno accidentato | `StandUp-Rough` | 4000 | ✅ |
| Seduto / in piedi su piano | `SitStand-Flat` | 2500 | ✅ |
| Seduto / in piedi su terreno accidentato | `SitStand-Rough` | 2500 | ✅ |
| Raccolta da terra su piano | `GroundPick-Flat` | 2000 | ✅ |
| Raccolta da terra su terreno accidentato | `GroundPick-Rough` | 2000 | ✅ |
| Calcio alla palla su piano | `BallKick-Flat` | 1500 | ✅ |
| Velocità su ruote | `Roller-Velocity` | 5000 | ✅ |
| Sterzata su ruote / Swizzle | `Roller-Swizzle` | 3000 | ✅ |
| Accovacciamento su ruote | `Roller-Crouch` | 1500 | ✅ |
| Pendenza su ruote | `Roller-Slope` | 1500 | ✅ |
| Rialzata su ruote | `Roller-StandUp` | 4000 | ✅ |
| Rotazione sul posto | `Spin` | 3000 | ✅ |
| Capovolta | `Roulade` | 6000 | ✅ |

I checkpoint e i log degli altri casi restano riproducibili tramite gli script di addestramento; il repository del tutorial conserva soltanto le tre GIF/MP4 selezionate, per evitare di diffondere come risultati finali materiali che non hanno superato il controllo visivo.


## Nuovo movimento sperimentale: risata a crepapelle Nailong \{#实验中的新动作奶龙大笑}

Questo gesto coinvolge anche le braccia: prima si tiene la pancia con entrambe le mani e si piega in avanti ridendo, poi si rovescia all'indietro, batte alternatamente a terra mano sinistra con gamba sinistra e mano destra con gamba destra, e infine torna alla posizione con le mani sulla pancia. Il modello originale di MicroDuck dispone soltanto di 14 servomotori tra gambe e testa, quindi per questo esperimento sono stati aggiunti quattro giunti delle braccia (spalla destra/sinistra e gomito destro/sinistro) e le geometrie di collisione dei palmi.

![Traiettoria di riferimento del movimento sperimentale risata a crepapelle Nailong per MicroDuck](@site/docs/practices/humanoid/microduck-rl/figs/experimental/laugh_choreo_reference.gif)

[Scarica l'MP4 di riferimento del movimento sperimentale](@site/docs/practices/humanoid/microduck-rl/figs/experimental/laugh_choreo_reference.mp4)

Questo video è una traiettoria di riferimento stabilizzata generata a partire dallo stesso set di keyframe, usata per verificare la coreografia e l'inquadratura; la politica PPO con braccia è tuttora in fase di addestramento e verifica e non rientra nei tre risultati ufficiali sopra elencati. Il modello attuale non possiede un servomotore dedicato alla mandibola, quindi l'espressione della «risata» nel video è resa tramite le mani sulla pancia, il rovesciamento del busto, il movimento della testa e i colpi alternati a terra; l'apertura della bocca richiederebbe l'aggiunta di un vero attuatore mandibolare.


## Condizioni d'uso degli script storici in batch \{#历史批量脚本的使用条件}

`train_stable_matrix_stage1.sh` e `train_stable_matrix_stage2.sh` servono a riprendere l'addestramento di esperimenti preesistenti, dipendono da checkpoint storici presenti in directory specifiche e non sono comandi introduttivi per chi ha appena clonato il repository. Per la prima esercitazione segui il flusso di addestramento da zero su singolo compito descritto nel tutorial principale.

## Riferimento ambiente \{#环境参考}

Gli esperimenti storici utilizzano Python 3.12, `mjlab 1.3.0`, `Warp 1.12.0` e `PyTorch 2.7.1+cu126`; le dipendenze aggiornate fanno riferimento a `pyproject.toml` e `uv.lock` nella directory del codice. L'addestramento completo storico è stato eseguito su 8 GPU RTX 4090: si tratta delle risorse usate nell'esperimento originale, non di un requisito minimo per svolgere gli esercizi su singolo compito di questo tutorial. Compatibilità dei driver, VRAM e throughput vanno verificati sulla propria macchina tramite un addestramento breve.

## Upstream e licenze \{#上游与许可}

- Upstream: [pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl). La baseline storica di integrazione di questo progetto corrisponde al commit `d424a0c` sul ramo `develop`.
- Codice sotto licenza Apache-2.0; i file dei modelli 3D seguono la licenza CC BY-SA-NC indicata a monte: verifica separatamente ciascuna licenza in caso di riutilizzo.
