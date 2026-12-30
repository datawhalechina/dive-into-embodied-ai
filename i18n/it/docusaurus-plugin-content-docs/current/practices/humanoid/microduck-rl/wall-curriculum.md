---
title: "Curriculum di salto del muro MicroDuck: 12 passi per riprodurre corsa, salto e capovolta"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Un curriculum in 12 passi per collegare corsa, salto, superamento del muretto, capovolta in avanti e rialzata, con configurazioni per ciascun passo, warm-start, verifica tramite GIF ed esperienza di progettazione."
---

import Figure from '@site/src/components/Figure';

# Curriculum di salto del muro MicroDuck: 12 passi per riprodurre corsa, salto e capovolta

Il [tutorial base](/docs/practices/humanoid/microduck-rl) mostra come addestrare un singolo movimento. Questa lezione collega invece più abilità in sequenza: corsa su piano → salto con tuffo in avanti → superamento di un muretto → capovolta in avanti → rialzata e ripresa della corsa. La politica finale completa in modo stabile l'intera catena oltre un muretto da 5 cm, raggiungendo una ricompensa di 79.4.

<Figure caption="Panoramica del curriculum in 12 passi: ogni riquadro riproduce in sincrono la GIF di accettazione del passo corrispondente (ciclo a velocità reale; il prologo · capovolta su piano è descritto al Passo 0)" width={880}>

![Panoramica del curriculum in 12 passi: griglia con 12 GIF di accettazione sincronizzate](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/curriculum-grid.gif)

</Figure>

Prima di iniziare, è consigliabile completare il [tutorial base](/docs/practices/humanoid/microduck-rl) per conoscere il ciclo PPO e la progettazione delle ricompense. Il codice di questa lezione si trova in `codes/practices/humanoid/microduck-wall-curriculum/`, separato dalla directory del tutorial base.

| Il tuo percorso | Cosa serve | Cosa saprai fare al termine |
| --- | --- | --- |
| Lettura del curriculum | Basta il browser | Capire la logica della tabella del curriculum e i criteri di accettazione di ogni passo |
| Riproduzione pratica | Linux, GPU NVIDIA, circa 40 ore GPU | Passare dalla capovolta su piano alla catena completa su muro da 5 cm, producendo la tua GIF di accettazione a ogni passo |

## 1. Panoramica del curriculum \{#一课程全景}

**Percorso**: capovolta su piano (prologo) → scuola di salto senza muro → muro reale 1 cm → 2 cm → catena di rialzata → curriculum inverso midroll → catena completa → 3,5 cm → 5 cm.

Rappresentando l'intera sequenza come grafo delle tappe si vede subito quale ostacolo risolve ogni passo. Le linee tratteggiate rosse evidenziano i due tipi di fallimento principali: sfruttare scorciatoie sul muro e restare bloccati durante la capovolta.

```mermaid
flowchart LR
    A["🏃 Rincorsa<br/>Passi 0–1"]:::run --> B["🦘 Stacco e tuffo<br/>Passi 2 / 5 / 10"]:::jump --> C{"⛰ Gate di superamento<br/>Passi 3–4"}:::gate
    C -->|"✅ Sorvolo reale: jackpot 15 + bonus"| D["🤸 Capovolta in avanti<br/>Passi 0 / 8"]:::roll
    C -.->|"❌ Strisciare / spingere il muro: 0 o penalità"| X["🧱 Urto / spinta al muro<br/>Bloccato al Passo 4"]:::fail
    D -->|"⚠️ Buca di potenziale supina 180–220°"| W["🕳 Bloccato quasi una settimana<br/>Fallimenti B12–B17"]:::fail
    W -.->|"Sblocco con curriculum inverso B18"| D
    D --> F["🧍 Rialzata in piedi<br/>Passi 6–7"]:::rise --> G["🏁 Ripresa della corsa<br/>Passo 9 catena completa"]:::goal

    classDef run fill:#e7f5ff,stroke:#1971c2,color:#0b3d66,stroke-width:1.5px;
    classDef jump fill:#fff4e6,stroke:#e8590c,color:#7a2e0e,stroke-width:1.5px;
    classDef gate fill:#fff9db,stroke:#f08c00,color:#664d03,stroke-width:1.5px;
    classDef roll fill:#e6fcf5,stroke:#0ca678,color:#013329,stroke-width:1.5px;
    classDef rise fill:#f8f0fc,stroke:#9c36b5,color:#4a1259,stroke-width:1.5px;
    classDef goal fill:#d3f9d8,stroke:#2f9e44,color:#0b3d20,stroke-width:2px;
    classDef fail fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-dasharray:5 4;
```

<div style={{display:'flex', gap:'8px', alignItems:'center', flexWrap:'wrap', margin:'0.75rem 0 0.25rem'}}>
  <strong>Curriculum altezza muro (passi 11–12, modifica solo SINK, ricompensa invariata):</strong>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>0.5cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>1cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>2cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>3.5cm</span><span>→</span>
  <span style={{background:'#fff9db', border:'1.5px solid #f08c00', color:'#664d03', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem', fontWeight:'700'}}>5cm 🏆 reward 79.4</span>
  <em style={{fontSize:'0.85rem', color:'#68707d'}}>Abbassa prima il muro per confermare il tasso di successo, poi alzalo gradualmente; prosegui dopo il controllo tramite GIF a ogni gradino</em>
</div>

**Configurazione di addestramento invariata lungo tutto il percorso**:

- PPO (`rsl_rl`, `PPOWithSymmetry`), `actor / critic (512,256,128)` ELU, normalizzazione delle osservazioni.
- `lr 1e-3` adattivo (`desired_kl 0.01`), `clip 0.2`, `entropy 0.01`, `γ 0.99`, `λ 0.95`, `24 steps/env`.

<details>
<summary>Cosa sono PPO, rsl_rl e PPOWithSymmetry?</summary>

- **PPO** (*Proximal Policy Optimization*): l'algoritmo di apprendimento per rinforzo usato in questa lezione. Limita l'ampiezza della variazione della politica a ogni aggiornamento (`clip 0.2`), evitando che un singolo aggiornamento comprometta i comportamenti già appresi.
- **rsl_rl**: il pacchetto PyPI `rsl-rl-lib`, libreria open-source del Robotic Systems Lab (RSL) dell'ETH di Zurigo, standard nell'ecosistema Isaac Lab / `mjlab`; il ciclo di training di `uv run train` deriva da questa libreria (versione bloccata `5.0.1`).
- **PPOWithSymmetry**: variante di PPO in `rsl_rl` che aggiunge una **perdita di simmetria speculare** (`PPOWithSymmetry`). MicroDuck è simmetrico destra-sinistra: trasformando ogni fotogramma di osservazione secondo le regole di specularità (scambio dei giunti gamba sinistra/destra, inversione delle componenti yaw/roll), la politica deve produrre azioni speculari sull'osservazione speculare, pena una penalità aggiuntiva (peso `0.5`). Funziona come data augmentation: la stessa esperienza addestra contemporaneamente «gamba sinistra avanti» e «gamba destra avanti» mantenendo l'andatura simmetrica. Negli esperimenti di questa lezione l'efficienza campionaria quasi raddoppia. Le regole complete di specularità sulle 61 dimensioni di osservazione sono definite in `src/mjlab_microduck/tasks/symmetry.py`.

</details>
- Osservazioni *teacher-student*: le informazioni sul muro sono fornite solo al critic; l'actor non riceve dati sul muro, quindi la tempistica dello stacco si basa sul ritmo dei passi e non sulla visione.
- Ogni fase dura `6000–8000 iter` (`2048 envs ≈ 3h`; `4096 envs ≈ 2–2.5h`).

**Durata complessiva**: lungo il percorso minimo riuscito, i 12 giri richiedono circa 36–40 ore GPU; includendo eventuali rilanci si arriva a circa 45–50 ore, pari a circa 2 giorni di addestramento continuo. Aggiungendo l'ispezione manuale delle GIF e l'accettazione, conviene prevedere 4–6 giorni.

## 2. Preparazione prima di iniziare \{#二动手前准备}

```bash
cd codes/practices/humanoid/microduck-wall-curriculum
UV_HTTP_TIMEOUT=600 uv sync --locked

# smoke test: 64 envs × 5 iter, verifica registrazione del compito e caricamento della scena con muro
WANDB_MODE=offline uv run train Mjlab-RouladeDiveWall-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --agent.max-iterations 5
```

**Segnale di successo**: il terminale stampa le informazioni di iterazione del training e termina normalmente. `Mjlab-RouladeDiveWall-Flat-MicroDuck` è il compito principale del curriculum; le variabili d'ambiente `DIVEWALL_*` controllano gli interruttori e i parametri delle diverse fasi, tutti definiti in `src/mjlab_microduck/tasks/microduck_roulade_env_cfg.py`.

Ogni passo del curriculum corrisponde a uno script `scripts/train_phase*.sh`: lo script entra nella directory di codice, imposta tutte le variabili `DIVEWALL_*`, riprende dal checkpoint della fase precedente e al termine genera automaticamente il replay ed esporta la GIF. Per cambiare punto di warm-start o numero di iterazioni:

```bash
LOAD_RUN=<run_dir> LOAD_CKPT=<model_XXXX.pt> MAX_ITER=8000 ./scripts/train_phaseB24_wall_school.sh
```

:::info[Criterio di accettazione tramite GIF]

Quando esegui il rendering della GIF di accettazione, devi passare l'intero insieme di variabili d'ambiente `DIVEWALL_*` usato durante l'addestramento. In caso contrario altezza del muro, distanza iniziale o frazione di spawn possono differire e il replay non è valido come verifica della fase.

:::

## 3. Tabella del curriculum in 12 passi (riferimento di riproduzione) \{#三12-步课程表复现主表}

Per ogni passo seguente sono riportati configurazione, punto di partenza warm-start, iterazioni, risultato di accettazione e il motivo per cui le ricompense sono state regolate in quel modo. Se la tua riproduzione diverge, usa questi criteri per capire cosa verificare per prima cosa.

### Passo 0 · Prologo: capovolta su terreno piano \{#第-0-步--前传平地翻滚}

**Configurazione**: catena principale della capovolta `progress w12 + head_pivot w4`. **Accettazione**: GIF di capovolta in avanti sul posto.

**Intento di progettazione**: consolidare prima da sola la seconda metà della sequenza, cioè la capovolta. `progress` non premia direttamente l'angolo di capovolta cumulato, ma soltanto gli **incrementi della frontiera** (`frontier`): sfregare sul posto, oscillare avanti e indietro o continuare a ruotare oltre `2π` per accumulare angolo non assegna questa ricompensa. `head_pivot` incoraggia una postura di capovolta imperniata sulla testa. Una volta stabilizzata questa abilità isolata, i passi successivi si concentrano su superamento del muro e rialzata.

<Figure caption="Passo 0 · Capovolta in avanti su terreno piano (abilità isolata)" width={640}>

![Passo 0 · Capovolta in avanti su terreno piano (abilità isolata)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/Mjlab-Roulade-Flat-MicroDuck.gif)

</Figure>

### Passo 1 · A3 Scuola di salto \{#第-1-步--a3-跳学校}

**Configurazione**: peso di `hop_forward` 6→15 (gate di altezza del torso `z>0.13`); `track` 2→1; `vx 0.25–0.6`. Warm-start: ckpt del prologo · `6000 iter`. **Accettazione**: corsa verso il muro + salto reale.

**Intento di progettazione**: nella fase A si era visto che «correre conveniva più che saltare» — le misure davano `1.16` alla corsa contro `0.30` al salto, quindi la politica preferiva correre. Questo passo porta il peso del salto a 3 volte quello della corsa e restringe l'intervallo di velocità comandata per impedire di accumulare punti semplicemente correndo più veloce; introduce inoltre il **gate di altezza del torso**, escludendo i saltelli rasoterra. `heading_hold` vincola la direzione riducendo le deviazioni laterali per aggirare il muro.

<Figure caption="Passo 1 · A3 Scuola di salto: corsa verso il muro + stacco" width={640}>

![Passo 1 · A3 Scuola di salto: corsa verso il muro + stacco](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseA3_jump_final.gif)

</Figure>

### Passo 2 · A4 Salto reale completato \{#第-2-步--a4-真跳毕业}

**Configurazione**: `air_time_height_credit w6` con **liquidazione all'atterraggio** (doppio gate: durata + picco `z`); `overspeed −1.5`; `heading 6`. Warm-start: `A3 · 6000 iter`. **Accettazione**: verifica per fotogrammi di un salto reale con fase aerea `z≥0.14`.

**Intento di progettazione**: anche la corsa ha brevi fasi di volo naturale; se si premia solo il distacco da terra, correre più forte rende più facile raccogliere punti di salto. Per questo il credito viene liquidato solo all'atterraggio e richiede che durata del volo e altezza di picco superino entrambe la soglia. `overspeed` limita ulteriormente l'abuso di velocità elevate. Qui l'obiettivo non è semplicemente aumentare il premio di salto, ma definire con rigore «che cosa conta davvero come salto».

<Figure caption="Passo 2 · A4 Salto reale completato: fase aerea z≥0.14" width={640}>

![Passo 2 · A4 Salto reale completato: fase aerea z≥0.14](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseA4_jump_final.gif)

</Figure>

### Passo 3 · B5 Muretto critico da 1 cm \{#第-3-步--b5-1cm-临界墙}

**Configurazione**: distanza di spawn ridotta a `0.40–0.65m`; gate di stacco a `60°`; attivazione del gruppo premio/penalità sul muro. Warm-start: `A4 · 6000 iter`. **Accettazione**: metriche `cleared / flight` per la prima volta non nulle.

**Intento di progettazione**: dopo 6 iterazioni senza muro la politica non aveva ancora stabilizzato un vero salto, quindi viene introdotto un muretto basso da `1 cm`. I saltelli esistenti bastano già a superarlo, ma per passare in modo pulito la politica deve tuffarsi in avanti: da qui la ricompensa di superamento si lega alla qualità dello stacco. La distanza di spawn viene accorciata per evitare che il robot giri attorno al muro dopo una rincorsa lunga. Il gate di inclinazione anteriore a `60°` nasce da un limite fisico: **la sommità del muro dista solo ~2 cm sotto il baricentro in piedi, quindi uno stacco verticale non può superarlo** e il torso deve già essere inclinato in avanti al momento dello stacco.

<Figure caption="Passo 3 · B5 Muretto critico da 1 cm: tuffo ravvicinato" width={640}>

![Passo 3 · B5 Muretto critico da 1 cm: tuffo ravvicinato](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/B5_wall_07cm_fix.gif)

</Figure>

### Passo 4 · B7 Muretto reale ribassato da 2 cm \{#第-4-步--b7-2cm-真降墙}

**Configurazione**: `flight_clear_bonus 15` **latch una tantum**; flusso continuo `cleared` collegato a `air_cross_gate`; contatto muro `−2` / spinta muro `−3`. Warm-start: `B5 · 6000 iter`. **Accettazione**: 8/8 superamenti puliti del muro.

**Intento di progettazione**: nella sonda B6, 6 robot su 8 strisciavano oltre il muro a pancia in giù: in posizione prona il torso è alto circa `7 cm`, abbastanza da scavalcare un muretto basso e incassare poi il bonus di superamento una volta rialzati. Per distinguere il passaggio strisciato dal sorvolo reale, il bonus continuo viene agganciato al gate `air_cross_gate` del volo: solo gli episodi che superano davvero il muro in volo continuano a ricevere la quota ricorrente. Il jackpot una tantum da 15 punti mette in risalto l'evento di sorvolo, mentre le penalità su contatto e spinta bloccano l'arrampicata lungo il muro.

<Figure caption="Passo 4 · B7 Muretto reale ribassato da 2 cm: superamento pulito" width={640}>

![Passo 4 · B7 Muretto reale ribassato da 2 cm: superamento pulito](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB7_wall_final.gif)

</Figure>

### Passo 5 · B11 Qualità dello stacco \{#第-5-步--b11-起跳质量}

**Configurazione**: doppio gate rigido sullo stacco `vx≥0.6 + vz≥0.25`; attivazione dello stack a quattro livelli di rialzata. Warm-start: `B7 · 6000 iter`. **Accettazione**: superamento pulito — ma atterra sdraiato, esponendo il problema della rialzata.

**Intento di progettazione**: in precedenza comparivano tuffi rasoterra quasi orizzontali: il robot strusciava oltre la cresta con velocità verticale quasi nulla. Il gate rigido `vz≥0.25` impone di generare prima velocità verso l'alto prima di tuffarsi in avanti, altrimenti il termine di stacco vale zero. Contemporaneamente vengono abilitati i quattro livelli di ricompensa della rialzata (assetto di atterraggio, verticalità, altezza e pulizia). A questo punto il superamento del muro è stabile, ma la GIF mostra che dopo l'atterraggio il robot resta disteso, spostando l'attenzione sul problema della rialzata.

<Figure caption="Passo 5 · B11 Qualità dello stacco: tuffo con doppio gate rigido (l'atterraggio prono espone il problema della rialzata)" width={640}>

![Passo 5 · B11 Qualità dello stacco: tuffo con doppio gate rigido (l'atterraggio prono espone il problema della rialzata)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB11_wall_final.gif)

</Figure>

### Passo 6 · B12 Attivazione della catena di rialzata \{#第-6-步--b12-起身链激活}

**Configurazione**: `rise gate 180→150°`, `w→3`; `airborne 260→180°`, `w→3`; `gate_hi 360°`. Warm-start: `B11 · 6000 iter`. **Accettazione**: prima rialzata in piedi dopo il superamento del muro.

**Intento di progettazione**: le sonde diagnostiche mostrano che la politica rotolava fino alla posizione «supina a pancia in su» (circa `173°`) e poi si fermava. Da quell'assetto fino alla posizione eretta i gate precedenti non erano ancora attivi, quindi la politica non riceveva alcun gradiente utile in quella fascia. Abbassando i gate di `rise / airborne` fino all'inizio della fase supina, portandone il peso a 3 ed estendendo il limite superiore a `360°`, la ricompensa di rialzata resta attiva anche quando il robot rotola oltre. Con questi interventi la politica riesce per la prima volta a rialzarsi dopo il muro.

<Figure caption="Passo 6 · B12 Attivazione catena di rialzata: prima rialzata dopo il muro" width={640}>

![Passo 6 · B12 Attivazione catena di rialzata: prima rialzata dopo il muro](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB12_wall_final.gif)

</Figure>

### Passo 7 · B14 Colmare il vuoto di ricompensa \{#第-7-步--b14-填奖励真空}

**Configurazione**: `preroll_kick w2` (`fold 0.6` + velocità angolare di inclinazione anteriore `0.4`, finestra `20°–150°`); `stand_tax 8→3`. Warm-start: `B12b · 6000 iter`. **Accettazione**: la frontiera supera circa `130°`.

**Intento di progettazione**: il passo precedente usava soprattutto `stand_tax 8` per penalizzare lo stare distesi, e il timido accenno di rialzata di B12b è regredito. Ispezionando la sequenza emergeva la mancanza di una guida positiva tra «atterrare proni → raccogliere la testa → spingere da terra per avviare la capovolta». Nella finestra `20°–150°`, `preroll_kick` premia due azioni: raccogliere la testa verso terra (prerequisito geometrico per passare oltre la testa, peso `0.6`) e generare velocità angolare in avanti contro l'appoggio (avviare la rotazione da posizione prona, peso `0.4`). Al contempo `stand_tax` scende a 3 per lasciare spazio all'esplorazione.

<Figure caption="Passo 7 · B14 Colmare il vuoto: frontiera oltre 130°" width={640}>

![Passo 7 · B14 Colmare il vuoto: frontiera oltre 130°](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB14_wall_final.gif)

</Figure>

### Passo 8 · B18 Curriculum inverso midroll ★ \{#第-8-步--b18-midroll-反向课程-}

**Configurazione**: `midroll spawn 40%` (`0.15–0.40m` oltre il muro, `165°–270°`, velocità iniziale di rotazione in avanti `2–5 rad/s`); `overhead_drive 1.5` (`180–240°`, a contatto col suolo, `clip(ω/3, 0, 1)`). Warm-start: `B14 · 8000 iter`. **Accettazione**: catena di rialzata collegata end-to-end.

**Intento di progettazione**: gli interventi da B12 a B17 si erano concentrati tutti sulle ricompense (abbassare gate, alzare pesi, penalizzare il restare sdraiati, allargare il rollio sulle spalle), ma la frontiera rimaneva bloccata tra `90°` e `140°`. Il blocco aveva due cause distinte:

- **Livello dei gradienti**: `progress` premia soltanto l'avanzamento della frontiera. Una volta intrappolato nella buca di potenziale supina, la frontiera smette di avanzare, il guadagno per passo è zero e la politica non riceve alcun segnale per continuare a spingere.
- **Livello dei dati**: affinché i campioni on-policy coprano gli stati oltre `165°`, la politica deve prima arrivarci da sola — ma è proprio ciò che non riesce a fare. Senza quei campioni, ulteriori iterazioni non possono migliorare quella fase del gesto.

Per verificare se la capovolta fosse fisicamente fattibile, è stato eseguito `scripts/probe_static_roll_physics.py` con 76 prove a ciclo aperto: rilasciando il robot da fermo a vari angoli iniziali e registrando se completasse il giro. L'esperimento ha prodotto tre conclusioni:

1. Completare la capovolta è fisicamente possibile, con velocità angolare critica attorno a `3 rad/s`;
2. La fascia supina `180–220°` è una buca di potenziale stabile e `210°` (faccia in giù) è la finestra più difficile dell'intero giro;
3. Superata la verticale sulla testa occorre continuare ad applicare coppia senza fermarsi a metà.

Sulla base di questi risultati, B18 modifica contemporaneamente distribuzione iniziale e ricompensa. **`midroll spawn`** smette di attendere che la politica arrivi da sola nella finestra più difficile e inizializza direttamente il 40% degli episodi in quel tratto:

<Figure caption="Schema di campionamento spawn midroll: il 40% degli episodi parte direttamente nella seconda metà della capovolta" width={800}>

![Schema di campionamento spawn midroll: il 40% degli episodi parte direttamente nella seconda metà della capovolta](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b18-midroll-spawn.webp)

</Figure>

`midroll spawn` non eroga due volte le ricompense dei progressi precedenti: l'accumulatore parte dall'angolo di spawn, l'head latch è pre-assegnato e il timer di rialzata scatta subito per gli spawn `≥260°`. Lo stato iniziale risulta così uno stato valido «a metà capovolta», consentendo alla politica di imparare prima la seconda metà più difficile e ricollegarsi poi all'intera sequenza.

Mentre `midroll spawn` risolve la copertura dei campioni, **`overhead_drive`** fornisce il segnale di ricompensa quando il moto rischia di arrestarsi: nella finestra `180–240°` con corpo a contatto col suolo, assegna punti pari a `clip(ω/3, 0, 1)`. Il denominatore `3 rad/s` viene proprio dalla scansione fisica sopra descritta: chi smette di spingere non riceve nulla, chi continua a ruotare guadagna in modo continuo. Inseriti nell'intera catena, i cinque termini di ricompensa coprono fasi distinte:

<Figure caption="Suddivisione delle ricompense in B18: cinque termini coprono fasi distinte del movimento" width={800}>

![Suddivisione delle ricompense in B18: cinque termini coprono fasi distinte del movimento](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b18-scene.webp)

</Figure>

Il divario nella provenienza dei campioni tra addestramento in avanti e curriculum inverso è il seguente:

```mermaid
flowchart LR
    subgraph FWD["❌ Addestramento in avanti · B12–B17 (bloccato quasi una settimana)"]
        direction TB
        F1["Parte dalla corsa; frontiera bloccata a 90–140°"] --> F2["La buca 180–220° non compare quasi mai nei dati"] --> F3["Incremento progress nullo → gradiente nullo → mai appreso"]
    end
    subgraph REV["✅ Curriculum inverso · B18 (collegato in 1 giro da 8000 iter)"]
        direction TB
        R1["40% degli episodi parte a 165–270°"] --> R2["La finestra più difficile ottiene il 40% di campioni on-policy<br/>overhead_drive retribuisce la spinta continua"] --> R3["La frontiera supera 240°, subentra lo stack di rialzata → catena unita"]
    end
    F3 ==>|Svolta: iniettare i campioni direttamente nella finestra più difficile| R1

    classDef bad fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-width:1.5px;
    classDef good fill:#f1f8e9,stroke:#588157,color:#2b4a2b,stroke-width:1.5px;
    class F1,F2,F3 bad;
    class R1,R2,R3 good;
    style FWD fill:#fffafa,stroke:#c92a2a,stroke-dasharray:5 4
    style REV fill:#fbfff7,stroke:#588157
```

Dopo questo giro da 8000 iterazioni la frontiera supera il vecchio blocco e la catena di rialzata si chiude. Nella GIF di accettazione compare per la prima volta il ciclo completo: il paperotto supera il muro, completa la capovolta e si rialza da solo.

<Figure caption="Passo 8 · B18 Curriculum inverso midroll: catena di rialzata collegata" width={640}>

![Passo 8 · B18 Curriculum inverso midroll: catena di rialzata collegata](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB18_wall_final.gif)

</Figure>

### Passo 9 · B19 Catena completa funzionante \{#第-9-步--b19-全链成立}

**Configurazione**: `midroll 0.4→0.22`; `flight_pitch 1.5` (rampa `15°→60°`, gate `vx≥0.5`, **nessun fattore di rotazione**). Warm-start: `B18 · 8000 iter`. **Accettazione**: la GIF mostra corsa → salto con tuffo → capovolta → corsa.

**Intento di progettazione**: in B18 il 40% degli episodi partiva a metà giro, riducendo i campioni dedicati alla fase di tuffo. Una volta appresa la capovolta, questo passo abbassa la frazione a `0.22` affinché più episodi partano dalla rincorsa completa. `flight_pitch` fornisce gradiente per mantenere l'assetto di tuffo in volo, premiando solo l'angolo di inclinazione anteriore e non la rotazione: B15 aveva già dimostrato che premiare la rotazione in volo spinge la politica ad accumulare angolo torcendosi sul posto. A questo punto ogni anello della catena ha il proprio supporto di ricompensa.

<Figure caption="Passo 9 · B19 Catena completa funzionante: corsa → salto con tuffo → capovolta → corsa" width={640}>

![Passo 9 · B19 Catena completa funzionante: corsa → salto con tuffo → capovolta → corsa](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB19_v2_front.gif)

</Figure>

### Passo 10 · B20 Spingere a fondo lo stacco \{#第-10-步--b20-把跳做足}

**Configurazione**: gate di tuffo ripido `20/65°` + peso `6→12`. Warm-start: `B19 · 8000 iter`. **Accettazione**: stacco con ampio angolo di tuffo in avanti.

**Intento di progettazione**: la catena completa funziona già, ma le GIF mostrano ancora uno stacco corto e un raccordo rigido tra salto e tuffo. In B16 il gate ripido non era stato usato perché la politica non sapeva ancora fare la capovolta; a B20 si può pretendere zero punti se l'inclinazione allo stacco è sotto `20°` e punteggio pieno solo a `65°`. In questo modo all'atterraggio il corpo è già oltre metà rotazione e prosegue con fluidità nella capovolta invece di schiantarsi, fermarsi e dover spingere di nuovo con le gambe. Il peso sale da 6 a 12 perché le sonde mostravano un contributo quasi nullo al totale.

<Figure caption="Passo 10 · B20 Tuffo ripido: stacco con ampio angolo in avanti" width={640}>

![Passo 10 · B20 Tuffo ripido: stacco con ampio angolo in avanti](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b20v2_late_checkpoint.gif)

</Figure>

### Passo 11 · B21 Muretto da 3,5 cm \{#第-11-步--b21-35cm-墙}

**Configurazione**: nessuna modifica alla ricompensa, alzato solo il muro `WALL_SINK=0.085`; prima di alzarlo è stato eseguito un probe (margine all'apice `+8.4cm`). Warm-start: `B20 · 8000 iter`. **Accettazione**: catena completa stabile su `3,5 cm`.

**Intento di progettazione**: continua il principio di una sola variabile alla volta. Prima di alzare il muro, una sonda di salto verticale ha misurato `+8.4cm` di margine all'apice, confermando che il muretto da `3,5 cm` rientra nelle capacità fisiche; poi è stato alzato solo il muro senza toccare le ricompense. Se l'addestramento dovesse fallire, è immediato attribuirlo all'altezza del muro senza dover prima indagare modifiche alle ricompense.

<Figure caption="Passo 11 · B21 Catena completa su muretto da 3,5 cm" width={640}>

![Passo 11 · B21 Catena completa su muretto da 3,5 cm](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b21_35cm_v2.gif)

</Figure>

### Passo 12 · B24 5 cm (traguardo finale) \{#第-12-步--b24-5cm终点}

**Configurazione**: identica a B21, unica variabile `WALL_SINK` `0.085→0.070`. Warm-start: `B21 · 8000 iter`. **Accettazione**: ricompensa invariata senza regressioni.

**Intento di progettazione**: si continua cambiando solo l'altezza del muro. Dopo che la politica ha superato l'accettazione sui `3,5 cm`, questo passo mantiene identica la configurazione delle ricompense e porta l'altezza effettiva del muretto da `3,5 cm` a `5 cm`. La ricompensa finale resta stabile senza cali, completando il curriculum.

<Figure caption="Passo 12 · B24/B22v2 Traguardo finale 5 cm (reward 79.4)" width={640}>

![Passo 12 · B24/B22v2 Traguardo finale 5 cm (reward 79.4)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b22_5cm_v2.gif)

</Figure>

I tentativi seguenti si sono dimostrati inefficaci durante lo sviluppo del curriculum e possono essere saltati nella riproduzione: `B13` (`stand_tax 8` penalizza soltanto senza guida positiva), `B15` (premiare la rotazione in volo è stato sfruttato tramite reward hacking), `B17` (il collo di bottiglia non era morfologico; allargare il gate di rollio sulle spalle non è servito), `B22` (raddoppiare di colpo la rincorsa nasconde il muro all'actor e manda fuori fase il ritmo dei passi) e la variante `B23` (controllo senza muro privo di utilità).

## 4. Riferimento rapido sulla progettazione delle ricompense chiave \{#四关键-reward-设计速查}

La mappa seguente suddivide per angolo la capovolta successiva al superamento del muro, mostrando le finestre di attivazione dei termini di ricompensa e i punti di blocco incontrati in addestramento. Qui **angolo di capovolta** indica la rotazione complessiva del corpo: `0°` è la stazione eretta, `360°` il giro completo fino a tornare in piedi.

<Figure caption="Mappa delle ricompense su un giro completo di capovolta: posture, finestre di azione e punti storici di blocco" width={800}>

![Mappa delle ricompense su un giro completo di capovolta: posture, finestre di azione e punti storici di blocco](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/roll-reward-map.webp)

</Figure>

Le icone del paperotto mostrano la postura a ciascun angolo, le bande colorate indicano l'intervallo di validità dei termini e i triangoli rossi segnano dove l'addestramento si era bloccato. Conviene distinguere tre termini:

- **Angolo di capovolta (`accum`)**: rotazione accumulata del corpo dall'istante di atterraggio dopo il muro; è monotono non decrescente e funge da barra di avanzamento dell'intera catena di rialzata.
- **Frontiera (`frontier`)**: avanzamento della capovolta già retribuito. `progress` premia solo l'incremento in avanti oltre la frontiera: restare fermi o oscillare non assegna punti.
- **Vuoto di ricompensa**: un intervallo in cui nessun termine di ricompensa è attivo; migliorare il movimento non produce aumento di punteggio e la politica non riceve gradienti utili. I blocchi precedenti cadevano proprio vicino a tali intervalli.

| Angolo di capovolta | Fase del movimento | Ricompensa principale | Passo di introduzione |
| --- | --- | --- | --- |
| 0–20° | Appena superato il muro e atterrato, corpo ancora eretto | `progress`: paga incrementi solo «quando ruota più del massimo precedente» | Passo 0 |
| 20–150° | Tuffo in avanti, raccolta della testa, preparazione alla spinta | `preroll_kick`: raccolta della testa a terra (`0.6`) + spinta da terra (`0.4`) | Passo 7 |
| 150–260° | Oltre la posizione supina, faccia rivolta a terra — buca più difficile | Stack `rise / airborne` sbloccato in anticipo + `overhead_drive` per spinta continua | Passi 6, 8 |
| 260–360° | Rialzata, raddrizzamento e ripresa della corsa | Stack di rialzata a 4 livelli (assetto / verticalità / altezza / pulizia) | Passi 5, 6 |

- **Catena principale della capovolta**: `progress` paga gli incrementi `Δfrontier` con tetto per passo di `3 rad/s`; tutte le ricompense di capovolta passano dal gate `_past_wall_mask` + gate dell'accumulatore (la rotazione in aria non conta). Rotolare davanti al muro non dà punti: la capovolta deve avvenire oltre il muro per essere contabilizzata.
- **Progettazione anti-reward-hacking**: quattro scorciatoie frequenti e i relativi gate di blocco (rosso = exploit, blu = contromisura).

```mermaid
flowchart TB
    subgraph ARM["🥊 Reward hacking vs Contromisure · Quattro duelli"]
        X1["❌ Exploit: strappare punti salto correndo<br/>Sfrutta le brevi fasi aeree della corsa"]:::exploit -->|"Bloccato"| G1["🛡 Gate: liquidazione all'atterraggio<br/>Doppio gate rigido su durata + altezza di picco"]:::gate
        X2["❌ Exploit: strisciare oltre il muro<br/>Anche prono (7 cm) scavalca muretti bassi"]:::exploit -->|"Bloccato"| G2["🛡 Gate: cleared legato ad air_cross_gate<br/>Bonus continuo solo per sorvolo reale"]:::gate
        X3["❌ Exploit: torcersi in aria<br/>Accumula angolo girando su sé stesso"]:::exploit -->|"Bloccato"| G3["🛡 Gate: flight_pitch premia solo l'inclinazione<br/>Nessun fattore di rotazione · niente punti progress in aria"]:::gate
        X4["❌ Exploit: strusciare oltre con la testa<br/>Incassa il bonus volo senza capovolta"]:::exploit -->|"Bloccato"| G4["🛡 Gate: jackpot pagato in differita<br/>Erogato solo a capovolta realmente completata"]:::gate
    end

    classDef exploit fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-width:1.5px;
    classDef gate fill:#e7f5ff,stroke:#1971c2,color:#0b3d66,stroke-width:1.5px;
    style ARM fill:#fffdf5,stroke:#e9ecef
```

- **Jackpot una tantum**: `wall_flight_clear_bonus 15`, pagato una sola volta tramite latch. Fornisce il segnale di assegnazione del credito per l'evento raro e decisivo, mentre i termini densi (`takeoff`, `flight`, ecc.) guidano lo shaping passo dopo passo.
- **Configurazione finale B24**: `B1=0, B3=1, B17=0, B18=1 (MIDROLL_FRAC=0.22), B21=1 + WALL_SINK=0.070, WALL_DIST=0.40,0.65, POSTDIVE_PROB=0`.

<details>
<summary>Vuoi vedere la derivazione completa di ogni termine?</summary>

I registri completi delle modifiche alle ricompense durante il curriculum (motivazioni dei cambi, analisi dei fallimenti e lettura delle curve W&B) restano nei log di addestramento dell'autore; questa sezione riporta l'essenziale necessario per la riproduzione.

</details>

## 5. 10 lezioni su progettazione e riproduzione del curriculum \{#五课程设计与复现的-10-点经验}

1. **Cambia una sola variabile alla volta**: B24 modifica soltanto `SINK`. Cambiare insieme più ricompense o parametri ambientali rende difficile individuare la causa quando qualcosa fallisce.
2. **Verifica prima di salire di livello**: addestra ciascun gradino per `6000–8000 iter` e controlla la GIF prima di proseguire. Scegli per il warm-start un checkpoint già validato, mai un checkpoint degradato.
3. **Verifica prima la fattibilità fisica**: quando la capovolta si è bloccata, 76 scansioni fisiche statiche a ciclo aperto hanno indicato la strada molto più rapidamente dei tentativi alla cieca sulle ricompense. Prima di alzare il muro, misura anche altezza critica e margine all'apice.
4. **Controlla che la ricompensa possa davvero attivarsi**: il confronto tra il gate di volo `0.14` e il baricentro in piedi `0.146` dimostra che una soglia mal calibrata può tenere a secco il comportamento desiderato.
5. **Controlla prima se la ricompensa è aggirabile**: durante il curriculum è emerso subito che le fasi aeree naturali della corsa venivano conteggiate come salti.
6. **Abbina sempre alle penalità una guida positiva**: alzare solo `stand_tax` soffocava i primi tentativi di rialzata; solo aggiungendo `preroll_kick` è apparso il segnale positivo «prono → raccolta testa → spinta per la capovolta».
7. **Inizia dagli stati intermedi critici**: `midroll spawn` copre prima la seconda metà più ardua, poi riduce gradualmente la frazione per ricollegare il gesto intero.
8. **Mantieni piccoli i salti del curriculum**: cambiare ambiente in modo brusco sconvolge il ritmo dei passi su cui la politica fa affidamento e può far crollare tutta la sequenza.
9. **Non guardare solo le curve di training**: l'accettazione finale passa sempre dalla GIF. Una ricompensa alta non garantisce andatura naturale né transizioni corrette.
10. **Fai attenzione all'ordine di sovrascrittura dei blocchi di configurazione**: in `env_cfg` i blocchi scritti dopo sovrascrivono quelli precedenti. Dopo ogni modifica ai parametri ambientali, verifica con un probe prima di lanciare un addestramento lungo.

## 6. Fonti dei materiali, origine e confini \{#六素材来源与边界}

Tutte le GIF di questa pagina provengono dai materiali di accettazione di fine curriculum della serie `run15` dell'autore; al momento dell'integrazione nel tutorial non sono state riesaminate fotogramma per fotogramma. Quando riproduci l'esperimento, usa come riferimento le GIF generate dai tuoi addestramenti con la configurazione `DIVEWALL_*` completa.

- Codice: `codes/practices/humanoid/microduck-wall-curriculum/`.
- Combinazioni compatibili e test di regressione sono documentati nel `README.md` della directory del codice; l'origine dei parametri di prestazione (`4096 envs`, `njmax 128`) è descritta in `docs/perf/`.
- Licenze: codice Apache-2.0; i file dei modelli 3D seguono la licenza CC BY-SA-NC indicata a monte.
- Riferimenti correlati: [Tutorial base](/docs/practices/humanoid/microduck-rl) e [Note sperimentali](/docs/practices/humanoid/microduck-rl/experiment-notes).
