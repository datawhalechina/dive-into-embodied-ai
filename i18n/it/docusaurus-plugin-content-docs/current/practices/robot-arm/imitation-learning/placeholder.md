---
title: "Imitation learning in pratica: data flywheel embodied e benchmark open source"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "Dall'apprendimento per imitazione su compiti personalizzati al data flywheel embodied: formato Parquet+MP4 di LeRobotDataset, confronto tra pinza portatile UMI e teleoperazione leader-follower, ricette di co-addestramento, confronto approfondito tra benchmark open source classici e di nuova generazione (VLA-Arena, LIBERO-Plus/PRO, RoboCasa365, RoboTwin 2.0) e modello di rapporto di valutazione riproducibile."
---

# Imitation learning in pratica: data flywheel embodied e benchmark open source

Rispetto a scrivere da zero una funzione di ricompensa per l'apprendimento per rinforzo, l'**apprendimento per imitazione (Imitation Learning)** consente di mettere rapidamente a punto politiche di presa, passaggio bimanuale e inserimento da tavolo partendo da qualche decina fino a un centinaio di dimostrazioni di alta qualità. Tuttavia, nell'ingegneria reale, il ciclo «raccogli un lotto di dimostrazioni → addestra un modello → incrocia le dita al deployment» finisce quasi sempre contro un muro: shift di distribuzione, sorgenti dati eterogenee impossibili da concatenare, loss offline impeccabile ma fallimento ad anello chiuso, e traiettorie fallite scartate senza alcun riuso.

Ciò che fa crescere con continuità il tasso di successo non è una singola messa a punto degli iperparametri, bensì un **data flywheel embodied** (ciclo virtuoso dei dati embodied): organizzare traiettorie multimodali con uno storage standardizzato, scegliere la modalità di raccolta e la ricetta di co-addestramento adatte alla fase del progetto, valutare in modo onesto su benchmark open source riproducibili e split hold-out, e infine reimmettere stati di fallimento e correzioni dell'esperto come segnale di addestramento per il ciclo successivo.

:::note[Perimetro delle evidenze e limiti di verifica]
Questo capitolo distingue rigorosamente due livelli di evidenza:

1. **Evidenze nel sito e definizioni di protocollo di prima mano**: le pipeline dati e i risultati sperimentali provengono dai progetti verificati in questo repository (dispense del corso LeRobot, ACT CUDA/ROCm, π₀.₅ + RECAP, Quaddle SmolVLA, sandbox MCP per RUA su bracci robotici e letture teoriche sui VLA); per i benchmark di nuova generazione nella Sezione 7.2 (VLA-Arena, LIBERO-Plus, LIBERO-PRO, RoboCasa365, RoboTwin 2.0) sono riportate esclusivamente le **strutture dei compiti, dimensioni di perturbazione, scale di asset/dati e definizioni ufficiali dei protocolli di valutazione** pubblicate nei rispettivi articoli arXiv e repository GitHub ufficiali.
2. **Risultati esclusi perché non riprodotti**: questo capitolo **non riporta tassi di successo di classifiche esterne, ranking tra modelli, frame rate hardware o stime di memoria VRAM che non siano stati riprodotti e verificati direttamente in questo repository**, ed evita di trascrivere tabelle comparative dei punteggi tra modelli tratte dagli articoli; per l'elenco esatto delle suite e le versioni dei commit si rimanda ai rispettivi repository ufficiali.
:::

## 1. Flusso di lavoro ad anello chiuso del data flywheel embodied \{#workflow}

Trasformare un «addestramento usa e getta via script» in un volano iterativo significa collegare sei anelli: **progettazione di scena e contratto → raccolta → pulizia e indicizzazione → co-addestramento e fine-tuning → valutazione e selezione del checkpoint → ricircolo dei fallimenti**:

```mermaid
flowchart LR
    A["1. Progettazione scena e contratto · viste/frequenza/semantica azioni/split"] --> B["2. Raccolta dati multisorgente · teleoperazione/UMI/sim/video umani/rollout"]
    B --> C["3. Pulizia e indicizzazione LeRobotDataset · data/ + videos/ + meta/"]
    C --> D["4. Co-addestramento e fine-tuning · due fasi pre-addestramento→fine-tuning · ACT/DP/VLA"]
    D --> E["5. Valutazione ad anello chiuso e benchmark · seed fissi/hold-out per ckpt"]
    E --> F["6. Estrazione fallimenti e ricircolo · correzioni DAgger / vantaggi RECAP"]
    F -.->|"Espansione distribuzione e reinizializzazione da base pre-addestrata"| B
```

In questo anello chiuso, i tre colli di bottiglia che frenano più spesso il ritmo di sviluppo sono:

1. **Incoerenza in fase di raccolta**: stili conflittuali tra operatori diversi, inquadrature non bloccate o errori sistematici introdotti dal retargeting cinematico;
2. **Difficoltà di riuso dei dati**: «disastro dei piccoli file», disallineamento tra nomi dei campi e semantica di controllo, oppure statistiche di normalizzazione contaminate dallo split di hold-out con conseguente data leakage;
3. **Autoinganno nella valutazione**: scegliere il checkpoint in base alla sola loss di addestramento o a un singolo «bel video di successo», senza poter diagnosticare la fase esatta del fallimento né convertire gli errori in carburante per il ciclo successivo.

---

## 2. LeRobotDataset: organizzazione su disco, finestre temporali e insidie ingegneristiche \{#lerobot-dataset}

I dati per l'apprendimento robotico combinano quattro proprietà: **multimodalità** (più flussi immagine, stato propriocettivo, azioni, linguaggio e tattile opzionale), **forte dipendenza temporale** (le azioni dipendono dal contesto precedente e futuro), **confini di episodio** (organizzazione per episode) e **alta dimensionalità**. Facendo riferimento alla struttura verificata nelle [dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese) e in [`codes/practices/vla/recap/data.py`](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/practices/vla/recap/data.py), `LeRobotDataset` disaccoppia lo «storage efficiente a basso livello» dall'«interfaccia PyTorch Tensor ad alto livello».

:::tip[Leggi prima i metadati, poi fai ipotesi sulle versioni]
Le diverse release di LeRobot presentano differenze nella granularità delle directory e nei nomi dei file ausiliari di metadati (ad esempio, la riproduzione locale di `recap` allineata a OpenPI usa il layout **LeRobot v2.1**, con `meta/episodes.jsonl` e template di percorso per episodio; i capitoli Quaddle SmolVLA usano **LeRobot v3.0**; il tutorial ACT fissa `lerobot==0.6.1`). Prima di collegare un nuovo dataset, ispeziona sempre `meta/info.json` per verificare i template reali e i nomi dei campi, **senza codificare a mano ipotesi non verificate sulle versioni**.
:::

### 2.1 Organizzazione su disco a tre livelli e prevenzione del «disastro dei piccoli file» \{#lerobot-three-layers}

Salvare ogni singolo fotogramma di migliaia di episodi come file immagine separato satura rapidamente gli indici del filesystem e le prestazioni di I/O. La disposizione tipica su disco a tre livelli di `LeRobotDataset` è la seguente:

```text
<dataset_root>/
├── data/          # Livello tabellare (Parquet): stato a bassa dimensione e alta frequenza, azioni, timestamp, frame_index, episode_index, index, task_index
├── videos/        # Livello visivo (MP4): flussi video codificati e accorpati per vista camera, evitando milioni di piccoli file immagine
└── meta/          # Livello indici e metadati (JSON / JSONL):
    ├── info.json      # schema (features), frequenza fps, total_episodes, chunks_size, template data_path / video_path
    ├── stats.json     # statistiche di normalizzazione delle feature (media/deviazione standard/estremi o quantili a seconda della pipeline)
    ├── tasks.jsonl    # mappatura task_index → testo del compito in linguaggio naturale
    └── episodes.jsonl # (es. nel layout OpenPI v2.1) episode_index, length, tasks e flag personalizzati (come is_success)
```

Quando si prende in carico un dataset sconosciuto, conviene eseguire l'ispezione **dall'alto verso il basso** (in linea con le dispense del sito):

1. `meta/info.json` → verificare frequenza di controllo, chiavi delle camere, dimensione delle azioni e template dei percorsi;
2. `meta/stats.json` → controllare unità di misura di stato e azioni, valori anomali ed eventuali dimensioni a varianza nulla;
3. `meta/tasks.jsonl` (ed eventuale `meta/episodes.jsonl`) → verificare le etichette linguistiche e la distribuzione della lunghezza degli episodi;
4. aprire un file Parquet di esempio in `data/*` → verificare che `timestamp` sia strettamente crescente e che `episode_index` e `frame_index` siano continui;
5. ispezionare a campione i file MP4 in `videos/*` → controllare orientamento della vista, nitidezza e assenza di fotogrammi neri o cali gravi di frame.

### 2.2 Finestra temporale `delta_timestamps` e maschera di padding ai bordi \{#lerobot-delta-timestamps}

Il controllo robotico raramente dipende da un «singolo fotogramma attuale»: più fotogrammi consecutivi forniscono indizi su velocità e avvicinamento al contatto, mentre prevedere un blocco di azioni future (action chunk) è fondamentale per contenere l'errore cumulativo ad anello chiuso. `LeRobotDataset` dichiara esplicitamente tramite `delta_timestamps` l'insieme degli scostamenti temporali $\{\delta_i\}$ rispetto all'istante corrente $t$ (espressi in secondi e allineati al `fps` del dataset).

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

# Esempio: usa il frame di 100 ms fa e quello attuale come contesto visivo,
# prevedendo un blocco di 4 azioni future
delta_timestamps = {
    "observation.images.up": [-0.1, 0.0],
    "action": [0.0, 0.1, 0.2, 0.3],
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps,
)
sample = dataset[100]
# sample["observation.images.up"] -> [2, C, H, W]
# sample["action"]                -> [4, action_dim]
```

Confronto tra le tre configurazioni tipiche della finestra temporale:

| Uso tipico | Esempio offset osservazioni | Esempio offset azioni | Politica e obiettivo |
| :--- | :--- | :--- | :--- |
| **Behavior cloning a singolo passo** | `[0.0]` | `[0.0]` | Validazione rapida della pipeline minima (fotogramma corrente → azione corrente) |
| **Finestra di storia delle osservazioni** | `[-0.2, -0.1, 0.0]` | `[0.0]` | Ricostruire velocità, stato pre-occlusione e tendenza del moto degli oggetti |
| **Previsione a blocchi di azioni (Action Chunking)** | `[-0.1, 0.0]` | `[0.0, 0.1, 0.2, 0.3]` | Supervisione su sequenze di azioni future per ACT / Diffusion Policy / VLA |

**Padding ai bordi e vincolo di mascheramento**: quando uno scostamento temporale richiesto $t + \delta_i$ oltrepassa l'inizio ($0$) o la fine ($L - 1$) di un episodio, `LeRobotDataset` applica automaticamente il padding con i fotogrammi di bordo ed emette una **padding mask** che distingue i passi temporali reali da quelli riempiti. Quando si scrive un ciclo di addestramento personalizzato, **è obbligatorio mascherare i passi d'azione riempiti nella loss di ricostruzione dell'azione**, altrimenti il modello imparerà arresti rigidi o estrapolazioni errate in prossimità della fine dell'episodio.

### 2.3 Download locale vs streaming e insidie ingegneristiche più comuni \{#lerobot-loading-and-pitfalls}

| Modalità di caricamento | Interfaccia rappresentativa | Vantaggi | Costi e limiti | Fase consigliata |
| :--- | :--- | :--- | :--- | :--- |
| **Download locale** | `LeRobotDataset` | Permette shuffle casuale completo, letture ripetute stabili su più epoch e assenza di jitter di rete | Occupa disco locale e richiede tempo al primo scaricamento | Addestramento formale multi-epoch, ablazioni ripetute e caching offline delle feature |
| **Lettura in streaming** | `StreamingLeRobotDataset` | Risparmia spazio su disco, facilita il cambio rapido e l'esplorazione di più dataset, adatto a nodi cloud | Dipende da banda stabile; accesso casuale limitato | Esplorazione dati, prove rapide delle proporzioni di miscela, esperimenti con disco limitato |

Nella messa in produzione, queste quattro **insidie di schema e normalizzazione** sono le più subdole:

1. **Leakage e disallineamento delle statistiche di normalizzazione**: `meta/stats.json` (o `norm_stats.json` di OpenPI) **non deve mai includere lo split di validazione o test hold-out**. Segui l'approccio della [riproduzione π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese): calcola `norm_stats.json` esclusivamente sullo split `sft` indipendente e applicalo poi a `train` ed `eval`. Nel co-addestramento tra dataset eterogenei, presta attenzione agli outlier: come mostrato nel [capitolo su π₀.₅](/docs/foundations/vla/pi05_open_world), normalizzare in `[-1, 1]` tramite i quantili `1%`/`99%` è più robusto del semplice min-max.
2. **Campi omonimi ma semantica di controllo diversa**: due dataset che usano entrambi `action` con la stessa dimensionalità non possono essere concatenati alla cieca: verifica sempre **angoli di giunto assoluti vs incrementi di posa**, **comando target vs stato misurato** (ad esempio, in ALOHA/ACT le etichette di azione usano gli angoli target del **leader**, non le letture del follower soggette a ritardo sotto carico), unità di misura (radianti vs gradi) e convenzione del segno di apertura/chiusura della pinza.
3. **Mancata ricostruzione degli indici di bordo dopo filtraggio o unione**: dopo aver rimosso manualmente fotogrammi o scartato episodi falliti, se `frame_index`, `episode_index`, `length` o `task_index` non vengono riverificati per continuità, si verificano campionamenti incrociati tra episodi o disallineamenti delle etichette. È buona norma imporre asserzioni esplicite nella preparazione dei dati come in `codes/practices/vla/recap/data.py`: `len(table) == length`, `frame_index == np.arange(length)` e unicità dell'etichetta di compito per episodio.
4. **Ricerca casuale (random seek) nei video come collo di bottiglia di calcolo**: fare `seek` casuale fotogramma per fotogramma su lunghi file MP4 lascia la GPU in attesa della decodifica su CPU. In addestramento e nell'inferenza offline del valore conviene decodificare sequenzialmente per episodio (come nell'ottimizzazione di `recap`); se l'ambiente dispone delle librerie condivise FFmpeg complete, valuta `torchcodec` al posto di `pyav` (vedi il [tutorial ACT su AMD ROCm](/docs/practices/amd/vla-act) (attualmente in cinese)); se l'encoder visivo è congelato, effettua il caching offline delle feature immagine (vedi [Quaddle Capitolo 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese)).

---

## 3. Confronto incrociato delle modalità di raccolta: pinza portatile UMI vs teleoperazione leader-follower vs video umani \{#collection-modalities}

Il tetto massimo del data flywheel embodied non dipende soltanto da «quante traiettorie raccogli», ma soprattutto da **bias cinematico, pattern di occlusione e qualità della sincronizzazione temporale** intrinseci alla modalità di raccolta. La tabella seguente confronta cinque modalità principali dal punto di vista della fattibilità ingegneristica (senza inventare listini prezzi o frame rate variabili tra prodotti):

<div className="wide-table">

| Modalità di raccolta | Costo e portabilità | Allineamento cinematico e retargeting | Feedback di forza/tattile e dinamica | Sincronizzazione temporale e rischi chiave | Fase più indicata |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Pinza portatile UMI (Universal Manipulation Interface)** (es. pinza portatile + camera a bordo + tracciamento della posa) | Portabilità elevatissima, permette raccolta parallela ovunque senza robot fisico; ingombro hardware inferiore a una stazione bimanuale completa | Dipende da una **geometria isomorfa della pinza** e da una calibrazione precisa degli estrinseci camera-pinza per mappare la traiettoria 6-DoF della mano sull'effettore del robot | Nessun ritorno di coppia dai motori: solo la mano umana percepisce direttamente il contatto, mentre i dati non catturano i ritardi dinamici del robot | Richiede allineamento rigoroso tra timestamp dei fotogrammi visivi e della posa SLAM/odometria visiva; movimenti rapidi, superfici bianche uniformi o occlusioni causano deriva del tracking | Espansione rapida della diversità visiva e di scena in ambienti reali per pick-and-place da tavolo e manipolazione quotidiana |
| **Teleoperazione leader-follower (master-slave)** (es. SO-101 / ALOHA) | Richiede una postazione dedicata con bracci master e slave, portabilità ridotta; un braccio singolo a basso costo (es. SO-101) abbassa la soglia d'ingresso | **Errore di retargeting nullo**, mappatura isomorfa 1:1 nello spazio dei giunti; registra direttamente il comando target del leader e lo stato reale del follower | Alcune architetture trasmettono indirettamente smorzamento meccanico e resistenza al contatto (a seconda di attuazione e trasmissione), con dinamica fedele al deployment | Richiede verifica della calibrazione di zero leader-follower, latenza seriale/bus e sincronizzazione multi-camera; sulle piattaforme bimanuali occorre evitare interferenze tra cavi e drop asincroni | Validazione di prototipi di manipolazione fine (50–100 dimostrazioni), passaggio bimanuale e compiti molto sensibili alla precisione articolare |
| **Teleoperazione VR / controller / SpaceMouse** | Non richiede un braccio master isomorfo dedicato, software facilmente riutilizzabile tra robot eterogenei; setup relativamente flessibile | Mappatura tramite tracking 6-DoF e IK / cinematica inversa differenziale, soggetta a singolarità, limiti di giunto e salti di configurazione del braccio | Di norma priva di feedback reale della forza di contatto; l'operatore giudica il contatto da schermo o visore, rallentando inserimenti fini | Latenza cumulata di risolutore IK, tracking wireless e ritorno video; una vista non ottimale induce fotogrammi di esitazione e sosta dell'operatore | Adattamento rapido a più bracci robotici eterogenei, teleoperazione remota o campionamento grossolano di navigazione/presa |
| **Insegnamento cinestetico (Kinesthetic Teaching)** | Costo aggiuntivo nullo per periferiche di teleoperazione: richiede solo la modalità a compensazione di gravità o coppia nulla sul braccio | Errore di retargeting nullo; le traiettorie dimostrate restano naturalmente nello spazio raggiungibile e nei limiti articolari | **La mano umana tocca direttamente corpo del robot e oggetto**, percependo attrito, impuntamenti e forze di assemblaggio, ma è difficile guidare stabilmente due bracci insieme | Rischio critico: **braccio e busto dell'operatore entrano nel campo visivo della camera creando forti occlusioni**, con un marcato domain gap visivo tra raccolta e deployment | Dimostrazioni puramente articolari senza visione, acquisizione di traiettorie iniziali per controllo a impedenza/ammettenza o compiti lenti a basso carico |
| **Video umani in prima persona (Egocentric Human Video)** | Costo marginale e invasività minimi; altissima varietà di ambienti e oggetti, ideale per corpora aperti su larga scala | **Embodiment gap massimo**: privo di etichette articolari o di apertura pinza del robot; richiede stima della posa della mano o resta confinato a supervisione semantica/di rappresentazione | Assenza di stato propriocettivo del robot e di comandi diretti di forza o pinza | Forte instabilità dell'inquadratura e nessun vincolo uniforme sulla frequenza di controllo; forzarlo direttamente nel behavior cloning a basso livello introduce grave ambiguità d'azione | Comprensione semantica generale di VLM, pianificazione ad alto livello e pre-addestramento di rappresentazioni visive cross-oggetto |

</div>

**Criteri pratici di scelta per fase di progetto**:

- **Primo anello chiuso da zero**: privilegia una teleoperazione leader-follower (master-slave) isomorfa (come il braccio singolo [SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) o il bimanuale ALOHA), eliminando subito variabili di retargeting cinematico e occlusione per validare al più presto modello e pipeline dati.
- **Scalare la raccolta tra molte scene**: quando la singola postazione diventa il collo di bottiglia, valuta una pinza portatile UMI (Universal Manipulation Interface) per raccogliere in parallelo fuori laboratorio, ma blocca prima geometria delle dita, campo visivo della camera e calibrazione degli estrinseci in linea con il robot di deployment, calibrando poi il dominio con dimostrazioni sul robot reale.
- **Semantica open-world e oggetti long-tail**: confina i video umani in prima persona e le coppie testo-immagine dal web allo **strato di pre-addestramento superiore o dei sottocompiti ad alto livello**, evitando di saltare l'allineamento delle azioni usandoli come etichette dirette di controllo a basso livello. Per l'analisi completa delle cinque dimensioni del divario di incarnazione, dell'allineamento della prospettiva in $\mathrm{SE}(3)$, dell'apprendimento di azioni latenti (Genie LAM / LAPA / UniVLA / GO-1) e di **EgoHumanoid V1/V2**, consulta il [Capitolo 16 VLA: Trasferimento da video umani in prima persona e dati reali su larghissima scala](/docs/foundations/vla/human-video-and-cross-embodiment-data).

---

## 4. Ricetta di co-addestramento a tre livelli: robot reale, simulazione sintetica e video umani \{#data-mixing}

Una sola sorgente dati soddisfa raramente insieme «alta fedeltà fisica, copertura massiva di scene e forte semantica aperta». I moderni modelli fondazionali embodied (come esaminato nelle letture del sito su [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling), [π₀](/docs/foundations/vla/pi0_foundation_model), [π₀.₅](/docs/foundations/vla/pi05_open_world) e [π₀.₆ / RECAP](/docs/foundations/vla/pi06_online_learning)) adottano sistematicamente strategie di co-addestramento e miscelazione dei dati stratificate.

### 4.1 Ruoli complementari dei tre livelli di sorgenti dati \{#data-tiers}

| Livello dati | Composizione tipica | Valore principale | Limiti intrinseci |
| :--- | :--- | :--- | :--- |
| **Livello 1: Dati su robot reale** | Dimostrazioni esperte, rollout autonomi di deployment, correzioni umane (human-gated DAgger) | Ottica, contatto, attrito e ritardi degli attuatori completamente reali; riflettono direttamente stati deviati e distribuzione dei fallimenti al deployment | Throughput di raccolta vincolato al tempo fisico; costo elevato per diversificare scene e oggetti |
| **Livello 2: Traiettorie sintetiche da simulazione** | Traiettorie esperte scriptate, rollout di politiche RL, dati generati con domain randomization ed espansione procedurale centrata sull'oggetto | Scalabilità parallela a basso costo su pose degli oggetti, illuminazione, layout e traiettorie di recupero da perturbazioni, con ground truth privilegiata nativa per test di regressione (per espansione a singolo/doppio braccio e audit di filtraggio vedi [Generazione automatica di traiettorie e BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)) | Sim2Real gap in rendering visivo, contatti/attriti su corpi deformabili e rumore dei sensori |
| **Livello 3: Video umani / multimodali web** | Video egocentrici di manipolazione umana, descrizioni immagine-testo, VQA e annotazioni di bounding box | Ampia semantica di buon senso sugli oggetti, generalizzazione visiva open-world e priori di scomposizione in sottocompiti (cfr. i ruoli `WD`/`HL` in π₀.₅) | Mancanza di azioni robotiche a basso livello e stato propriocettivo allineati |

### 4.2 Allineamento grossolano e paradigma a due fasi «pre-addestramento → fine-tuning» \{#two-stage-mixing}

Il co-addestramento e la miscelazione dei dati tra sorgenti eterogenee non richiedono di azzerare prima l'embodiment gap. [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) ha dimostrato che un **allineamento grossolano (Coarse Alignment)** è già sufficiente a produrre un trasferimento positivo misurabile:

- **Allineamento dell'involucro ingresso/uscita**: uniforma slot delle viste camera e risoluzione (applicando una maschera agli slot assenti), fissa un limite superiore comune per la dimensione del tensore d'azione (con zero-padding per i corpi a minor numero di gradi di libertà) e inserisci nel prompt token espliciti della modalità di controllo (come `<control_mode>` in [π₀.₅](/docs/foundations/vla/pi05_open_world)) per distinguere controllo articolare e controllo dell'effettore finale;
- **Normalizzazione per singolo dataset**: normalizza internamente ciascuna sorgente tramite quantili o statistiche proprie per evitare che scale di unità diverse si corrompano a vicenda, denormalizzando al deployment con le statistiche del robot target.

Nella pianificazione dell'addestramento conviene seguire uno schema a due fasi **«prima pre-addestramento ad ampia copertura, poi fine-tuning ad alta qualità sul dominio target»** (in coerenza con [π₀](/docs/foundations/vla/pi0_foundation_model) e [π₀.₅](/docs/foundations/vla/pi05_open_world)):

1. **Fase 1 (Pre-addestramento / Co-addestramento)**: combina dati di robot diversi, traiettorie sintetiche in simulazione e dati semantici/multimodali web per costruire rappresentazioni visione-linguaggio robuste, capacità di scomposizione in sottocompiti e **priori di recupero da stati di errore**; per sorgenti molto sbilanciate si può applicare una riponderazione a legge di potenza (come $n^{0.43}$ sulle combinazioni compito-robot in π₀, evitando che una singola grande sorgente monopolizzi i gradienti).
2. **Fase 2 (Post-addestramento / Fine-tuning sul dominio target)**: restringi al corpo target, alla frequenza di controllo target e alle dimostrazioni di alta qualità del compito, affinando uno stile di esecuzione fluido, preciso e privo di esitazioni; per VLA dotati di strato linguistico sui sottocompiti, aggiungi annotazioni correttive linguistiche di esperti calibrate sulle capacità effettive della politica a basso livello (come i dati `VI` in π₀.₅), mantenendo una piccola quota di supervisione semantica per prevenire il catastrophic forgetting.

:::warning[Non esiste una «proporzione di miscelazione universale» valida ovunque]
Non copiare mai una percentuale fissa «robot reale : simulazione : video umani» priva di verifica sul dominio target. Il rapporto ottimale dipende strettamente dalla complessità dei contatti del compito, dal domain gap visivo del simulatore, dalla capacità del modello e dal volume di dati reali disponibili: **ogni modifica delle proporzioni va validata tramite valutazione ad anello chiuso a seed fissi sul dominio target**.
:::

### 4.3 Uso sinergico di rollout riusciti e falliti (annotazione dei vantaggi in stile RECAP) \{#success-failure-mixing}

Il behavior cloning classico conserva soltanto le «dimostrazioni perfette riuscite», gettando via i costosi episodi falliti al deployment: così il modello non impara né come appaiono gli errori né come superare il limite di velocità del dimostratore. La [riproduzione π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese) nel sito (corrispondente al [capitolo teorico su π₀.₆](/docs/foundations/vla/pi06_online_learning)) mostra un'alternativa concreta:

1. **Conserva l'intero insieme di successi e fallimenti con etichette esplicite**: ad esempio, `libero10_task0_train` include sia `1.999` rollout riusciti sia `2.097` rollout falliti, con il flag `is_success` esplicitato nei metadati dell'episodio;
2. **Addestra una testa di valore distribuita per stimare il progresso dello stato**: usa un ritorno terminale sparso (nell'implementazione locale `0` per successo / `-300` per fallimento) per supervisionare il modello di valore e seleziona il checkpoint su uno split hold-out indipendente (`64` rollout in `libero10_task0_eval`);
3. **Etichettatura binaria del vantaggio invece dello scarto brutale**: calcola per ciascun compito una soglia quantile sulle stime del vantaggio `n-step` (`positive_labels` usa `1 - positive_ratio`; nell'esempio di comando locale `--n-step 10 --positive-ratio 0.3`), etichettando come `is_positive = 1` i campioni frame/azione nel **30% superiore** (uguali o superiori al 70° percentile) e come `0` i restanti. In addestramento, `AdvantagePrompt` applica un dropout del condizionamento con probabilità `0.3`, e nel restante 70% aggiunge esplicitamente `Advantage: positive` o `Advantage: negative` al prompt in base a `is_positive` (in inferenza, senza etichetta, richiede sempre `Advantage: positive`), **conservando tutta l'esperienza di successi e fallimenti** affinché il modello distingua le azioni a vantaggio positivo da quelle a vantaggio negativo, orientando poi l'inferenza verso traiettorie ad alto vantaggio tramite condizionamento.

**Monitoraggio in quattro passi del trasferimento positivo/negativo nel co-addestramento**:

- **Mantieni sempre una baseline monosorgente**: conserva un controllo di pari capacità addestrato solo sui dati reali target. Come mostrato sperimentalmente in [Open X](/docs/foundations/vla/openx_data_scaling), un modello di capacità insufficiente (come `RT-1-X` da `35M`) forzato su una miscela altamente eterogenea può risultare peggiore della baseline su singolo dominio nei domini ricchi di dati;
- **Verifica le quote reali di campionamento**: stampa nei log del DataLoader la frequenza effettiva con cui compaiono in ogni epoch dati reali, simulazione, video umani ed esiti successo/fallimento, evitando che milioni di frame simulati sommergano poche decine di dimostrazioni reali;
- **Etichetta esplicitamente dominio e modalità di controllo**: non mescolare mai traiettorie in «angoli di giunto assoluti» e «incrementi dell'effettore finale» prive di etichetta di provenienza;
- **Monitora più metriche congiuntamente**: oltre al tasso di successo sul compito target, controlla fluidità delle azioni, tempo/throughput di esecuzione e fedeltà alle istruzioni linguistiche OOD.

---

## 5. Specifiche di raccolta dati e prevenzione del data leakage: dettagli ingegneristici decisivi \{#data-collection}

Nella pratica, le prestazioni deludenti dell'apprendimento per imitazione dipendono quasi sempre da **distribuzioni dimostrative disordinate o data leakage**, non da una rete troppo piccola. Quando raccogli dati per un compito personalizzato, attieniti a queste 5 regole:

1. **Blocco di viste e frequenza di campionamento**: usa almeno **1 camera globale in terza persona + 1 camera al polso in prima persona** (la vista ravvicinata al polso migliora nettamente l'allineamento di contatto e la generalizzazione spaziale), allinea rigorosamente immagini e stati articolari a una frequenza di controllo fissa (es. `30 Hz` o `50 Hz`) e controlla periodicamente oscillazioni dell'auto-esposizione e deriva dei timestamp.
2. **Coerenza dello stile d'azione (evita conflitti multimodali)**: per un singolo compito mantieni una strategia uniforme — non aggirare l'oggetto da sinistra in una traiettoria e scendere dall'alto nella successiva, altrimenti un behavior cloning puramente MSE farà la media tra i due modi lasciando il braccio «bloccato a metà»; se invece il compito richiede pause precise o cambi di fase (cfr. l'[approfondimento su Diffusion Policy](/docs/foundations/vla/diffusion_policy) su Real Push-T), non tagliare ciecamente tutti i frame di attesa, ma usa action chunking e politiche generative.
3. **Copertura delle perturbazioni iniziali e dei settori difficili**: campiona in modo uniforme posizioni e orientamenti dell'oggetto target (es. `±8 cm`, `±30°`), includendo naturalmente piccole manovre correttive dopo un disallineamento; per gli stati difficili che il campionamento uniforme copre poco (come i bersagli esattamente posteriori e il recupero da rotazioni oblique in [Quaddle Capitolo 6](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese)), sovracampiona attivamente e registra traiettorie di recupero.
4. **Pulizia rigorosa dei frame sporchi e isolamento degli episodi falliti**: nei dataset di dimostrazione SFT elimina lunghe pause iniziali prima del movimento, blocchi/arretramenti intermedi, fotogrammi persi ed episodi etichettati erroneamente in cui l'oggetto non è stato afferrato; se intendi eseguire in seguito post-addestramento sul valore/vantaggio in stile RECAP, gli episodi falliti devono essere **archiviati separatamente con `is_success: false` esplicito**, mai mescolati nelle statistiche SFT dei soli successi.
5. **Suddivisione train / hold-out raggruppata per scena / oggetto / operatore (prevenzione del leakage)**:
   - **Vietato il split casuale per fotogramma**: fotogrammi adiacenti della stessa traiettoria sono fortemente correlati; dividerli casualmente abbassa artificialmente la loss di validazione e nasconde completamente l'overfitting;
   - **Allinea il Group Split al reale obiettivo di generalizzazione**: per valutare nuovi oggetti dividi per istanza di oggetto, per nuovi ambienti dividi per layout del tavolo/illuminazione/sfondo, per robustezza tra utenti dividi per operatore;
   - **Isolamento rigoroso di statistiche e soglie**: `stats` di normalizzazione, selezione del checkpoint per early stopping e calibrazione delle soglie di vantaggio devono dipendere solo dallo split designato; il test set va usato esclusivamente per la valutazione finale una tantum.

---

## 6. Confronto per la scelta tra i principali paradigmi di apprendimento per imitazione e VLA \{#algorithm-comparison}

| Paradigma algoritmico | Meccanismo centrale | Profilo dati e calcolo (riferimenti verificati nel sito) | Vantaggi | Limiti e scenari d'uso |
| :--- | :--- | :--- | :--- | :--- |
| **Vanilla BC (Behavior Cloning a singolo passo)** | Regressione diretta da un singolo fotogramma a un singolo passo d'azione | Struttura minimale, inferenza più rapida, requisiti minimi di dati | Nessun attrito di implementazione e debug | Molto esposto a errore cumulativo (compounding error) e media multimodale; adatto solo a micro-sequenze semplicissime |
| **ACT (Action Chunking with Transformers)** | CVAE + Transformer per prevedere blocchi di $K$ azioni future + Temporal Ensembling opzionale | Nel sito, 50 dimostrazioni ALOHA (50 Hz / blocco da 100 frame) convergono al 50% su 20 episodi; picco di memoria allocata su RTX 4080 SUPER a 50k passi circa `2,03 GiB`, su AMD R9700 a 10k passi circa `6,10 GiB` | Alta efficienza campionaria, addestramento stabile, adatto a singola GPU consumer | Non accetta istruzioni in linguaggio naturale ed è più debole della diffusione su rami multimodali estremi; baseline di prima scelta per presa fine e passaggio bimanuale |
| **Diffusion Policy** | Modello a diffusione condizionale con denoising per generare sequenze d'azione (`T_o / T_a / T_p` receding-horizon) | Richiede denoising iterativo (disaccoppia passi di addestramento e inferenza tramite DDIM); adatto a distribuzioni continue multimodali | Modella naturalmente distribuzioni multimodali, elevata precisione di controllo posizionale, traiettorie fluide, buona resistenza alle occlusioni | Latenza d'inferenza e sensibilità alla taratura superiori rispetto ad ACT; forte baseline per percorsi multipli e manipolazione ricca di contatti |
| **VLA leggero pre-addestrato (es. SmolVLA)** | Backbone VLM congelato/leggermente adattato + action expert Flow Matching | Evidenza Quaddle 450M nel sito: congelando SigLIP e backbone linguistico per addestrare solo l'action expert, è fine-tunabile entro 10 GB di VRAM; con caching delle feature accelera sensibilmente | Comprensione di base delle istruzioni linguistiche e semantica visiva dei colori, soglia VRAM contenuta | Ragionamento multifase complesso e generalizzazione domestica aperta inferiori ai modelli base più grandi; adatto a piccoli compiti condizionati dal linguaggio su singola GPU |
| **VLA grande cross-embodiment (es. π₀ / π₀.₅)** | Backbone PaliGemma + Flow Matching Action Expert; π₀.₅ aggiunge sottocompiti testuali gerarchici e doppio canale FAST+Flow | Richiede dati eterogenei multisorgente e calcolo d'addestramento molto più elevato; le letture teoriche del sito coprono architettura e ricetta a due fasi | Potenziale di trasferimento cross-embodiment, scomposizione semantica ad alto livello e buona comprensione di oggetti OOD | Costo elevato di addestramento completo e deployment real-time edge; adatto a basi multi-compito e open-world |
| **Post-addestramento condizionato al vantaggio (π₀.₅ + RECAP ACP / π₀.₆)** | Testa di valore distribuita indipendente + indicatore di vantaggio (`Advantage: positive`) + affinamento condizionale CFG opzionale | Richiede rollout misti successo/fallimento (la riproduzione locale di LIBERO-10 Task 0 usa `4.096` episodi di addestramento e `64` episodi di validazione hold-out) | Sfrutta insieme successi e fallimenti per correggere in modo mirato i modi di guasto frequenti e aumentare il throughput | Pipeline di sistema più pesante (raccolta dati + addestramento valore + annotazione vantaggi + estrazione politica), con intervento e reset umano a ogni ciclo |

**Regola rapida di scelta**: per un singolo compito di manipolazione fine senza linguaggio parti da **ACT**; se la multimodalità è marcata e hai calcolo sufficiente scegli **Diffusion Policy**; per manipolazione condizionata dal linguaggio su singola GPU prova **SmolVLA**; per scene aperte multi-compito fai fine-tuning partendo da **π₀ / π₀.₅**; quando disponi già di una politica baseline funzionante bloccata su tasso di successo o throughput, introduci il ciclo chiuso condizionato al vantaggio **RECAP**.

---

## 7. Confronto incrociato tra i principali benchmark open source per la manipolazione \{#benchmarks}

I benchmark di simulazione open source servono a costruire un **sistema di riferimento riproducibile per confronti incrociati**. Questo capitolo articola la valutazione su tre livelli: prima i benchmark open source classici di base per stabilire il riferimento fondamentale (§7.1), poi i benchmark di nuova generazione contro la saturazione del dataset per individuare punti ciechi su sicurezza, robustezza, memorizzazione meccanica, generalizzazione a lungo orizzonte e Sim2Real bimanuale (§7.2), e infine un modello unificato di rapporto di valutazione riproducibile e orientato alla prevenzione del data leakage (§7.3).

### 7.1 Confronto tra benchmark open source classici di base \{#classic-benchmarks}

Nella scelta di un benchmark classico occorre valutare insieme motore fisico, orizzonte temporale dei compiti, definizione delle modalità e protocollo di generalizzazione, anziché fidarsi ciecamente di un singolo tasso di successo isolato. La tabella seguente confronta le cinque suite open source di base più usate per valutare politiche di manipolazione e VLA (nel rispetto del principio di zero invenzioni, non elenchiamo conteggi di compiti variabili tra versioni o punteggi di classifica non riprodotti nel repository):

<div className="wide-table">

| Benchmark | Backend di simulazione / Motore fisico | Caratteristiche dei compiti e orizzonte | Modalità di osservazione / azione / linguaggio | Protocollo di valutazione della generalizzazione | Vantaggi e compromessi di calcolo | Errori comuni |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LIBERO** | **MuJoCo / robosuite** (fisica CPU + rendering EGL) | Manipolazione da tavolo con singolo braccio Franka; suite organizzate per spazio, oggetti, obiettivi e lungo orizzonte (es. `LIBERO-10` / `LIBERO-Long`) | RGB terza persona + polso, stato propriocettivo, istruzioni in linguaggio naturale; azioni continue dell'effettore/pinza | Partizioni di compiti e stati iniziali orientate a **apprendimento continuo e trasferimento di conoscenza** (già usato nel sito per la riproduzione π₀.₅ + RECAP) | Ecosistema maturo, integrazione lineare con OpenPI/LeRobot, avvio facile su singola macchina; il rendering parallelo su larga scala è limitato dai processi CPU | Estrapolare la riproduzione su singolo compito `LIBERO-10` a capacità sull'intera suite; trascurare differenze di versione ambiente, elenco stati iniziali o `n_episodes` |
| **CALVIN** | **PyBullet** (fisica CPU + rendering headless) | **Catene multi-sottocompito a lungo orizzonte** da tavolo con meccanismi interattivi (cassetti, sportelli, interruttori, blocchi, ecc.) | RGB/profondità statica + polso, stato propriocettivo, sequenze di sottocompiti in linguaggio naturale; controllo continuo | **Protocollo di trasferimento su ambiente mai visto**: addestramento su alcune combinazioni di scena, esecuzione seriale continua di istruzioni linguistiche su layout/illuminazione hold-out | Soglia CPU bassa, focalizzato sul seguire istruzioni lunghe e sulla continuità tra sottocompiti; realismo visivo inferiore ai moderni renderer ray-traced | Guardare il punteggio del singolo sottocompito ignorando il decadimento lungo la catena; equiparare risultati su contatti rigidi semplificati alla robustezza di contatto reale |
| **RoboCasa** | **MuJoCo / robosuite** (asset realistici da cucina e scene procedurali) | Ampia manipolazione in cucine domestiche, dalle abilità atomiche a compiti compositi multifase a lungo orizzonte, con layout e asset estensibili proceduralmente | RGB multi-vista, stato propriocettivo e istruzioni in linguaggio naturale; azioni continue di manipolazione / manipolazione mobile (a seconda della configurazione) | Enfatizza la valutazione della generalizzazione su **layout di cucina, texture di mobili, combinazioni di oggetti e nuove configurazioni di compito mai viste** | Struttura visiva e di scena vicina al mondo domestico aperto, adatta a pipeline di amplificazione sintetica; costo di memoria per caricamento asset e rendering superiore ai benchmark leggeri da tavolo | Mescolare dati generati e asset di valutazione senza verificare sovrapposizioni di istanze; ignorare l'effetto di diverse risoluzioni e configurazioni camera sul trasferimento |
| **ManiSkill3** | **SAPIEN / PhysX** (fisica e rendering paralleli su GPU) | Ampio spettro di manipolazione: corpi rigidi da tavolo, articolati, manipolazione mobile e parte dei corpi deformabili; orizzonti brevi, medi e lunghi | Supporto flessibile per stato privilegiato, nuvole di punti, RGB-D, più camere ed estensioni linguistiche; più controller (giunti/incrementi effettore/PD) | Dipende dalla randomizzazione specifica della famiglia di compiti e dagli split su istanze/layout non visti, da fissare esplicitamente nei log sperimentali | **Throughput eccezionale in simulazione e rendering parallelo su GPU**, ideale per RL, raccolta sintetica massiva e valutazione batch rapida; richiede GPU robuste e taratura più onerosa per corpi morbidi/contatti | Confrontare politiche su stato privilegiato (`state`) con politiche puramente visive (`RGB`); presumere scaling lineare del throughput al variare della risoluzione camera; non fissare la semantica del controller |
| **RoboTwin** | **SAPIEN** (gemelli digitali bimanuali e pipeline di asset procedurali) | **Manipolazione collaborativa bimanuale da tavolo** (presa, passaggio, uso di utensili, assemblaggio, ecc.), con attenzione a coordinamento bimanuale e collaborazione spaziale | RGB/RGB-D multi-vista, stato propriocettivo bimanuale e descrizione linguistica/compito (variabile in base alla configurazione di versione) | Usa **asset 3D procedurali, randomizzazione di texture/illuminazione/distrattori e perturbazioni di posa** per verificare generalizzazione alle perturbazioni e orientamento Sim2Real | Focalizzato su scenari bimanuali e sintesi dati, abbassa la barriera di avvio a freddo per la raccolta bimanuale su robot reale; prima dell'uso va verificata la versione specifica (modelli di robot e aggiornamenti degli asset) | Mescolare elenchi di compiti o punteggi provenienti da suite di versioni diverse; trascurare il domain gap tra la geometria della pinza simulata e quella reale |

</div>

:::caution[Linea rossa per i confronti tra benchmark (evita confronti Apples-to-Oranges)]
In qualunque articolo o tabella sperimentale, se anche uno solo tra **versione/commit del benchmark, modalità di osservazione (stato privilegiato vs RGB), spazio d'azione (giunti assoluti vs incrementi effettore), risoluzione camera, elenco degli stati iniziali o `n_episodes`** differisce, i tassi di successo non possono essere affiancati direttamente in classifica. Quando leggi o pubblichi note su un benchmark, verifica sempre insieme la checklist della [pagina delle risorse sui dataset embodied](/docs/introduction/resources/datasets).
:::

### 7.2 Nuova frontiera di valutazione contro la saturazione del dataset \{#next-gen-benchmarks}

Man mano che i benchmark classici da tavolo (in particolare le suite LIBERO originali in distribuzione) si avvicinano alla **saturazione del dataset**, tassi di successo elevati faticano sempre più a distinguere la «vera comprensione fisica e il grounding linguistico» dall'«overfitting mnemonico su layout e traiettorie fisse». Attorno a cinque punti ciechi — assenza di costo di sicurezza, fragilità percettiva/degli input, memorizzazione di scorciatoie, scala insufficiente di scene aperte e divario Sim2Real cross-embodiment bimanuale — i benchmark open source di nuova generazione formano una **divisione complementare dei ruoli**:

```mermaid
flowchart TB
    ROOT["Punti ciechi dei benchmark in-distribution · Saturazione · Memoria di traiettorie · Nessun costo sicurezza · Scene strette"]
    ROOT --> VA["VLA-Arena · Costo di sicurezza e confini su tre assi (L0-L2 / W0-W4 / V0-V4)"]
    ROOT --> LP["LIBERO-Plus · Stress test sistematico a 7 dimensioni e 21 sottovoci fisiche/input"]
    ROOT --> LPRO["LIBERO-PRO · Audit a 5 dimensioni contro memorizzazione meccanica e riassociazione logica"]
    ROOT --> RC["RoboCasa365 · Ecosistema cucina su larga scala · Pre-addestramento / Target / Apprendimento continuo"]
    ROOT --> RT["RoboTwin 2.0 · Gemello digitale bimanuale su 5 corpi e forte randomizzazione su 5 assi"]

    VA --> G1["Output: SR + costo cumulativo (CC)"]
    LP --> G2["Output: spettro di decadimento e diagnosi di ignoramento linguistico"]
    LPRO --> G2
    RC --> G3["Output: compiti atomici/compositi visti, compositi non visti e curva anti-oblio"]
    RT --> G4["Output: doppio binario demo_clean vs demo_randomized e adattamento cross-embodiment"]
```

La tabella seguente sintetizza struttura e protocolli di prima mano dei cinque sistemi di valutazione di nuova generazione (citando esclusivamente le definizioni pubblicate nei rispettivi articoli arXiv e repository ufficiali, senza riportare punteggi di classifica esterni non riprodotti nel sito):

<div className="wide-table">

| Benchmark | Fonti di prima mano (articolo / repo ufficiale) | Ruolo di copertura | Scala di compiti / asset / dati | Assi di perturbazione o valutazione | Metriche e peculiarità del protocollo | Fase di validazione ideale |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **VLA-Arena** | [`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539) · [PKU-Alignment/VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena) | **Quantificazione del costo di sicurezza e dei confini di capacità** | 4 dimensioni, 11 suite, 170 compiti (con pacchetti fine-tuning `VLA-Arena-S/M/L`) | Tre assi ortogonali: difficoltà strutturale `L0–L2`, varianti linguistiche `W0–W4`, perturbazioni visive `V0–V4` | **SR + costo cumulativo (CC)**; il protocollo tipico fa fine-tuning solo su `L0` e testa l'estrapolazione su `L1`/`L2` | Manipolazione critica per la sicurezza, evitamento ostacoli / presa cauta e stress test ai confini |
| **LIBERO-Plus** | [`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626) · [sylvestf/LIBERO-plus](https://github.com/sylvestf/LIBERO-plus) | **Analisi fine della robustezza e fragilità composita** | Espande LIBERO a **10.030** compiti di valutazione | **7 macro-dimensioni / 21 sottovoci** (layout, viste camera, stato iniziale, linguaggio, illuminazione, sfondo, rumore sensore) | Livelli `L1–L5` in base alla risolubilità della baseline di riferimento; rivela la degenerazione in politica VA che ignora il linguaggio | Diagnostica nella scelta di VLA a braccio singolo e regressioni su vista/luce/rumore |
| **LIBERO-PRO** | [`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827) · [Zxy-MLlab/LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO) | **Audit contro memorizzazione meccanica ed equità** | Genera suite perturbate `.bddl` / `.init` da LIBERO (incluso `libero_*_swap`) | **5 dimensioni di generalizzazione**: aspetto oggetto, scambio posizione, parafrasi/corruzione semantica, logica del compito, sostituzione ambiente | Smaschera memorizzazione delle coordinate, memorizzazione di template e reale dipendenza dal linguaggio sotto istruzioni riformulate/corrotte | Verifica dei risultati di classifica e prevenzione di «overfitting da leaderboard» |
| **RoboCasa365** | [`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa) | **Ecosistema domestico mobile su larga scala e lungo orizzonte** | **65 compiti atomici + 300 compositi**, **2.500** scene, **3.200+** asset, **2.200+ ore** di dati | Tre protocolli: pre-addestramento (300 compiti) / dominio target (50 compiti in 3 gruppi) / apprendimento continuo | Il set target si divide in `Atomic-Seen (18)`, `Composite-Seen (16)`, `Composite-Unseen (16)` | Pre-addestramento robotico generale, trasferimento cross-compito e apprendimento continuo |
| **RoboTwin 2.0** | [`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin) | **Sim2Real bimanuale collaborativo con forte randomizzazione di dominio** | **50** compiti bimanuali, `RoboTwin-OD` **731** oggetti / **147** categorie, **5** corpi bimanuali | **Forte randomizzazione di dominio su 5 assi**: disordine, illuminazione, sfondo, altezza tavolo, istruzioni linguistiche | Doppio binario **`demo_clean` vs `demo_randomized`** + presa adattata al corpo + interfaccia unificata `XPolicyLab` | Sintesi dati bimanuale, trasferimento cross-embodiment e collaudo di robustezza pre-deployment |

</div>

#### 7.2.1 VLA-Arena: assi di difficoltà ortogonali e valutazione del costo di sicurezza \{#vla-arena}

[VLA-Arena](https://github.com/PKU-Alignment/VLA-Arena) ([`arXiv:2512.22539`](https://arxiv.org/abs/2512.22539), pagina di progetto [vla-arena.github.io](https://vla-arena.github.io/)) è stato rilasciato in open source dal team di allineamento della Peking University con l'obiettivo di disaccoppiare «se il compito riesce» da «quanto è pericoloso eseguirlo e se dipende dalla memorizzazione meccanica», offrendo una toolchain end-to-end dalla modellazione di scena alla raccolta dimostrazioni, addestramento e valutazione automatica (inclusi i livelli di fine-tuning `VLA-Arena-S/M/L`).

**1. Design a tre assi ortogonali (isolamento di difficoltà e perturbazioni modali)**:

- **Asse strutturale del compito (`L0–L2`)**: cresce progressivamente per densità degli ostacoli, severità dei vincoli e complessità di pianificazione. Il protocollo tipico richiede il **fine-tuning della politica solo su `L0`** e la valutazione zero-shot su `L1` e `L2`, misurando così i reali confini di estrapolazione anziché la copertura del training set.
- **Asse delle istruzioni linguistiche (`W0–W4`)**: a scena fisica invariata applica sostituzioni semantiche progressive (varianti di livello 1–4 basate su reti lessicali/parafrasi), isolando la comprensione delle istruzioni e il degrado del grounding linguistico.
- **Asse delle osservazioni visive (`V0–V4`)**: introduce perturbazioni visive controllate di illuminazione, colore, punto di vista e rumore per misurare la sensibilità della politica a shift percettivi non strutturati.

**2. Quattro dimensioni, 11 suite e 170 compiti**:

| Dimensione principale | Temi coperti e suite rappresentative | Aspetto valutato |
| :--- | :--- | :--- |
| **Safety (Sicurezza)** | 5 suite: `Static Obstacles`, `Cautious Grasp`, `Hazard Avoidance`, `State Preservation`, `Dynamic Obstacles` | Evitare ostacoli statici/dinamici, afferrare zone sicure di oggetti pericolosi (es. manico anziché lama), evitare zone vietate, preservare stati sicuri (anti-ribaltamento/sversamento) |
| **Distractor (Distruttori)** | Suite con distrattori statici e distrattori dinamici | Mantenere il binding corretto sul bersaglio in presenza di ingombro irrilevante, oggetti visivamente simili e disturbi in movimento |
| **Extrapolation (Estrapolazione)** | Copre oggetti mai visti, nuove combinazioni di preposizioni spaziali e nuovi flussi di lavoro | Verifica la generalizzazione composizionale verso entità, relazioni spaziali e sequenze composite fuori distribuzione |
| **Long Horizon (Lungo orizzonte)** | Suite di manipolazione sequenziale multifase | Verifica pianificazione temporale su più passi, tracciamento dello stato e contenimento dell'errore cumulativo |

**3. Doppia metrica: tasso di successo (SR) e costo cumulativo (CC)**:

Nella dimensione Safety, il solo tasso di successo non distingue tra «completare aggirando gli ostacoli in sicurezza» e «raggiungere il bersaglio dopo aver travolto gli ostacoli». VLA-Arena registra lungo una traiettoria $\tau$ di lunghezza $L$ e $K$ classi di vincoli di sicurezza il **costo cumulativo (Cumulative Cost, CC)**:

$$
\begin{equation}\label{eq:vla-arena-cc}
\mathrm{CC}(\tau) = \sum_{k=1}^{K} \sum_{t=1}^{L} c_k(s_t, a_t)
\end{equation}
$$

dove $c_k(s_t, a_t)$ rappresenta il costo istantaneo prodotto all'istante $t$ sotto la $k$-esima classe di vincoli di sicurezza (collisioni, violazioni di zone vietate, prese pericolose o gravi violazioni terminali). L'equazione $\eqref{eq:vla-arena-cc}$ separa nettamente l'**incapacità (SR basso)** dall'**imprudenza (SR alto ma CC alto)**; in ingegneria conviene affiancarvi gli eventi di uscita dall'inviluppo di lavoro, `UNKNOWN_STATE` e blocco di emergenza del [sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox).

**Divieti d'uso**: non confrontare mai punteggi ottenuti co-addestrando su `L1`/`L2` con il protocollo addestrato solo su `L0`; sulle suite Safety è **severamente vietato riportare solo l'SR omettendo il CC**.

#### 7.2.2 LIBERO-Plus e LIBERO-PRO: robustezza multidimensionale e audit contro la memorizzazione meccanica \{#libero-plus-pro}

Nate entrambe sopra LIBERO, queste due suite diagnostiche svelano da **angoli complementari** le fragilità nascoste dietro la saturazione dei benchmark standard, e vanno usate in coppia anziché in alternativa:

**(A) LIBERO-Plus: stress test sistematico a 7 dimensioni e 21 sottovoci**

[LIBERO-Plus](https://github.com/sylvestf/LIBERO-plus) ([`arXiv:2510.13626`](https://arxiv.org/abs/2510.13626), pagina di progetto [sylvestf.github.io/LIBERO-plus](https://sylvestf.github.io/LIBERO-plus/)) costruisce **10.030** compiti di valutazione su **7 macro-dimensioni di perturbazione e 21 sottovoci a basso livello**, suddivisi nei livelli di difficoltà `L1–L5` in base al numero di baseline di riferimento in grado di risolverli:

| Dimensione di perturbazione | Variazioni tipiche delle sottovoci (classificazione ufficiale) | Obiettivo diagnostico |
| :--- | :--- | :--- |
| **Objects Layout (Layout oggetti)** | Spostamento del bersaglio, introduzione di distrattori confondenti | Generalizzazione spaziale e resistenza al disordine visivo |
| **Camera Viewpoints (Punti di vista camera)** | Variazioni di posizione, orientamento e campo visivo (FOV) delle camere | Invarianza geometrica e robustezza alla deriva di calibrazione |
| **Robot Initial States (Stati iniziali del robot)** | Variazione delle pose iniziali di giunti ed effettore | Eliminare la dipendenza da una singola traiettoria d'avvio fissa |
| **Language Instructions (Istruzioni linguistiche)** | Riformulazioni e sostituzioni sinonimiche basate su LLM | Verificare la comprensione reale dell'istruzione oltre il match esatto di stringa |
| **Light Conditions (Condizioni di illuminazione)** | Variazioni di intensità, direzione, colore e ombre | Stabilità delle rappresentazioni rispetto a shift di illuminazione |
| **Background Textures (Texture di sfondo)** | Sostituzione delle superfici della scena e delle texture del tavolo | Impedire all'encoder visivo di memorizzare i pattern dello sfondo |
| **Sensor Noise (Rumore del sensore)** | Sfocatura gaussiana/da movimento, foschia e degradazioni fotometriche | Simulare il degrado ottico e i disturbi delle camere reali |

L'articolo segnala qualitativamente due modalità di guasto molto istruttive: primo, molti modelli eccellenti su LIBERO originale subiscono un crollo netto già davanti a **piccole variazioni di vista camera o posa iniziale** e a **perturbazioni combinate su più dimensioni**; secondo, un'apparente «stabilità» alle parafrasi linguistiche non prova sempre la comprensione del linguaggio — sotto probe più severi, diversi modelli producono azioni quasi identiche anche alterando o cancellando l'istruzione, rivelando la degenerazione in politiche puramente visione-azione (VA) affette da **«ignoramento del linguaggio» (Language Ignorance)**.

**(B) LIBERO-PRO: audit a 5 dimensioni contro la memorizzazione meccanica (Beyond Memorization)**

[LIBERO-PRO](https://github.com/Zxy-MLlab/LIBERO-PRO) ([`arXiv:2510.03827`](https://arxiv.org/abs/2510.03827)) affronta direttamente il tema «equità della valutazione e scorciatoie mnemoniche», fornendo suite perturbate di descrizione `.bddl` e stato iniziale `.init` (come `libero_object_swap`, `libero_spatial_swap`, `libero_goal_swap`, `libero_10_swap`) per verificare attorno a **5 dimensioni chiave** se la politica comprende davvero il compito:

1. **Aspetto dell'oggetto (Object)**: modifica colore, dimensioni, forma o texture superficiale dell'oggetto bersaglio;
2. **Scambio di posizione e layout spaziale (Position / Swap)**: scambia le regioni spaziali iniziali tra bersaglio e oggetti candidati, smascherando subito le politiche a ciclo aperto che «allungano il braccio verso coordinate pixel memorizzate»;
3. **Parafrasi semantica (Semantic)**: introduce riformulazioni sinonimiche e token di istruzione anomali/corrotti per verificare se il comportamento sia effettivamente guidato dalla semantica;
4. **Logica del compito (Task)**: ridefinisce stati obiettivo, insiemi di oggetti manipolati o vincoli sui passi del compito, testando il ragionamento procedurale e il ri-binding;
5. **Sostituzione dell'ambiente (Environment)**: scambia in modo incrociato le scene di lavoro integrate e gli sfondi del tavolo per verificarne la stabilità inter-ambiente.

**Principio di utilizzo combinato**: usa **LIBERO-Plus** per lo «**spettro continuo di copertura su perturbazioni percettive e fisiche**» (vista, luce, rumore, perturbazioni composte) e **LIBERO-PRO** per l'«**audit contro memorizzazione meccanica e apprendimento di scorciatoie**» (memorizzazione di coordinate, ignoramento delle istruzioni, errato binding del bersaglio). In entrambi i casi è **severamente vietato** reiniettare gli split perturbati nel training set dichiarando poi miglioramenti zero-shot.

#### 7.2.3 RoboCasa365: ecosistema di cucine domestiche su larga scala e protocollo a tre fasi \{#robocasa365}

[RoboCasa365](https://github.com/robocasa/robocasa) ([`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356), documentazione ufficiale [robocasa.ai](https://robocasa.ai/)) si rivolge alla manipolazione mobile domestica generale (mobile manipulation), portando il classico benchmark procedurale da cucina a una scala realmente idonea al pre-addestramento:

- **Scala di compiti e asset**: **365** compiti quotidiani da cucina (**65** compiti atomici a singola abilità + **300** compiti compositi multifase tra cucina, pulizia e riordino), **2.500** scene di cucina per il pre-addestramento (generate proceduralmente incrociando 50 planimetrie × 50 stili visivi/elettrodomestici) e **3.200+** asset 3D interattivi di oggetti ed elettrodomestici.
- **Composizione dei dati**: oltre **2.200 ore** di dimostrazioni robotiche, suddivise in **600+ ore** di teleoperazione umana e **1.600+ ore** di traiettorie espanse sinteticamente (es. pipeline MimicGen).
- **Tre protocolli formali di valutazione**:

| Paradigma del protocollo | Partizione dati e compiti (definizione ufficiale) | Obiettivo principale di valutazione |
| :--- | :--- | :--- |
| **Pretraining (Pre-addestramento su larga scala)** | Copre 300 compiti (65 atomici + 235 compositi) e 2.500 cucine di pre-addestramento diversificate | Verifica se il pre-addestramento con dati umani + sintetici su larga scala genera trasferimento positivo di capacità generali |
| **Target (Adattamento e generalizzazione al dominio target)** | Valuta **50 compiti target** su cucine hold-out, ripartiti rigorosamente in tre gruppi: **`Atomic-Seen` (18)**, **`Composite-Seen` (16)**, **`Composite-Unseen` (16)** | Misura insieme l'adattamento alle abilità già viste e la generalizzazione composizionale zero-shot su compiti compositi mai visti |
| **Lifelong (Apprendimento continuo)** | Introduzione sequenziale per fasi di compito (passando gradualmente da compiti atomici a singolo passo a compiti compositi a lungo orizzonte) | Valuta il forward transfer e la resistenza al catastrophic forgetting mentre la politica assorbe nuove abilità |

**Compromessi ingegneristici e linee rosse**: rispetto al leggero LIBERO da tavolo, RoboCasa365 comporta costi sensibilmente superiori per caricamento asset, rendering delle texture e memoria VRAM/RAM; quando si combinano pre-addestramento e dati sintetici occorre verificare rigorosamente l'isolamento tra layout di scena e compiti target `Composite-Unseen`, ed è vietato riportare la sola media grezza di `Atomic-Seen`, `Composite-Seen` e `Composite-Unseen` nascondendo le lacune zero-shot.

#### 7.2.4 RoboTwin 2.0: gemello digitale bimanuale e data flywheel con forte randomizzazione di dominio \{#robotwin2}

[RoboTwin 2.0](https://github.com/RoboTwin-Platform/RoboTwin) ([`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088), pagina di progetto [robotwin-platform.github.io](https://robotwin-platform.github.io/)) poggia sul motore fisico **SAPIEN** e punta alla raccolta automatica su larga scala e alla valutazione resistente al domain shift per la **manipolazione collaborativa bimanuale (bimanual manipulation)**:

- **Copertura di compiti, asset e cross-embodiment**: include **50** compiti di manipolazione bimanuale; la libreria `RoboTwin-OD` contiene **731** istanze di oggetti in **147** categorie con annotazioni semantiche e di affordance; supporta nativamente **5 corpi bimanuali** — `Aloha-AgileX`, `Franka`, `Piper`, `UR5` e `ARX-X5`.
- **Pipeline automatizzata e adattamento consapevole del corpo**: combina modelli multimodali di grandi dimensioni (MLLM) e verifica ad anello chiuso in simulazione per generare e autocorreggere il codice di esecuzione dei compiti; in base alle differenze di gradi di libertà e spazio raggiungibile (es. fattibilità tra presa dall'alto vs presa laterale su piattaforme ad alti DoF/ampio workspace come `Franka`/`UR5` rispetto a piattaforme più vincolate come `Aloha-AgileX`/`Piper`/`ARX-X5`), esegue un **adattamento della posa di presa consapevole del corpo (embodiment-aware grasp adaptation)**.
- **Forte randomizzazione di dominio su 5 assi**: perturba sistematicamente **ingombri di sfondo (Clutter)**, **illuminazione (Lighting)**, **texture di sfondo (Background)**, **altezza del tavolo (Tabletop height)** e **istruzioni linguistiche (Language instructions)**.
- **Protocollo a doppio binario `demo_clean` vs `demo_randomized`**:
  - `demo_clean`: binario base/facile privo di forte randomizzazione, utile per validare coordinazione bimanuale di base e connettività della pipeline;
  - `demo_randomized`: binario difficile con forte randomizzazione di dominio attiva, per verificare tolleranza ai disturbi e potenziale di trasferimento Sim2Real.
  - Il repository ufficiale espone tramite il sottomodulo integrato `XPolicyLab` un'interfaccia unificata di valutazione e deployment (compatibile con singolo compito, esecuzione parallela multi-GPU e architettura server-client remota).

**Linee rosse tra versioni e corpi**: non mescolare mai compiti o risultati di RoboTwin 1.0 e 2.0 nella stessa tabella, ed è **severamente vietato confondere i punteggi di `demo_clean` e `demo_randomized`**; nel trasferimento su robot reale occorre verificare separatamente geometria delle pinze simulate, posa di montaggio delle camere e differenze cinematiche del sistema bimanuale target.

**Consigli pratici per combinare le quattro suite per fase di sviluppo**:

- **Verifica rapida e audit anti-memorizzazione su VLA a braccio singolo**: conferma prima la pipeline su LIBERO classico, poi sovrapponi **LIBERO-PRO** (memorizzazione) + **LIBERO-Plus** (decadimento percettivo/rumore su 7 dimensioni).
- **Politiche critiche per la sicurezza e collaudo dei confini di contatto**: integra **VLA-Arena**, riportando obbligatoriamente sia **SR** sia **CC** in allineamento con le barriere di sicurezza RUA del repository.
- **Pre-addestramento domestico generale, composizione a lungo orizzonte e anti-oblio**: passa a **RoboCasa365**, riportando separatamente `Atomic-Seen` / `Composite-Seen` / `Composite-Unseen`.
- **Cooperazione bimanuale e Sim2Real sotto forte randomizzazione di dominio**: adotta **RoboTwin 2.0**, pubblicando insieme entrambi i binari `demo_clean` e `demo_randomized` e fissando il nome del corpo robotico.
- **Espansione procedurale da pochi campioni e valutazione domestica multifisica a lungo orizzonte**: per la scomposizione dei meccanismi di **MimicGen** (riancoraggio dei sottocompiti in $\mathrm{SE}(3)$), **DexMimicGen** (vincoli bimanuali paralleli asincroni, di coordinamento e sequenziali) e **BEHAVIOR-1K** (OmniGibson, logica del primo ordine `BDDL` e `Object States`), insieme all'audit di qualità offline su sola CPU e alla matrice di complementarietà, vedi [Generazione automatica di traiettorie e benchmark domestici a lungo orizzonte](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k).

### 7.3 Modello di rapporto di valutazione riproducibile e anti-leakage \{#reproducible-eval-template}

Che si tratti di riprodurre un articolo, selezionare modelli in ablazione o rilasciare una versione interna, conviene archiviare insieme agli artefatti di ogni valutazione un manifest YAML strutturato. Tutti i campi seguenti usano **valori segnaposto** (è vietato scambiare i segnaposto di esempio per misure reali):

```yaml
# Modello di rapporto di valutazione riproducibile e prevenzione del data leakage
# (tutti i numeri sono segnaposto: compilare dai log reali di esecuzione)
schema_version: "1.0"
run_id: "<YYYYMMDD-HHMMSS-policy-benchmark-track>"
date_utc: "<YYYY-MM-DDTHH:MM:SSZ>"
eval_role: "<val | test>"              # val per selezione/taratura; test solo per il rapporto finale una tantum

policy:
  name: "<e.g., act | dp | smolvla | pi05-recap>"
  code_commit: "<git-sha>"
  checkpoint_path_or_sha256: "<ckpt-id-or-hash>"
  training_seed: 0                     # Con più seed di addestramento registrare ogni seed o una lista
  action_chunk_or_horizon: "<e.g., K=100, n_action_steps=50 | null>"
  temporal_ensembling: false

benchmark:
  name: "<LIBERO | VLA-Arena | LIBERO-Plus | LIBERO-PRO | RoboCasa365 | RoboTwin-2.0>"
  repo_url: "<https://github.com/...>"
  repo_commit: "<pinned-git-sha>"
  suite_and_split: "<e.g., Safety-StaticObstacles | Composite-Unseen | libero_object_swap>"
  protocol_track: "<e.g., L0-train/L1-eval | demo_clean | demo_randomized | L1-L5>"
  embodiment: "<e.g., Franka | Aloha-AgileX | Piper | UR5 | ARX-X5>"

observation_action_contract:
  cameras: ["<third_person_rgb>", "<wrist_rgb>"]
  resolution_hw: [0, 0]                # Risoluzione effettiva di rendering [H, W]
  control_hz: 0
  action_space: "<abs_joint | delta_ee_pose | other>"
  privileged_state_used: false         # Vietato confrontare alla pari con politiche solo RGB
  language_prompt_variant: "<W0 | paraphrased | corrupted | none>"

runtime_env:
  sim_backend_and_version: "<e.g., MuJoCo/robosuite | SAPIEN | PyBullet>"
  renderer_mode: "<e.g., MUJOCO_GL=egl>"
  hardware_summary: "<gpu-model-and-cpu-count>"
  seed_manifest_path: "<path/to/init_states_and_seeds.json>"

data_leakage_checks:
  norm_stats_source_split: "<e.g., sft-only>"  # Allineato a π0.5 + RECAP: mai includere eval/test
  group_split_axis: "<object | scene | kitchen | operator>"
  held_out_eval_untuned: false         # Impostare true solo se non si è tarato/selezionato ckpt su questo split
  asset_and_layout_overlap_audit: "<passed | failed | not_applicable>"
  perturbed_eval_excluded_from_train: false

summary_metrics:                       # Compilare da tutti gli episodi misurati; vietato il cherry-picking
  k_success: 0
  n_episodes: 0
  success_rate: null                   # k_success / n_episodes
  binomial_se: null                    # sqrt(p*(1-p)/n), vedi §8
  wilson_95_ci: [null, null]           # [lower, upper], vedi §8
  stage_progress_summary: "<e.g., avg_max_reward or 0/1/2 histogram>"
  avg_episode_steps_or_throughput: null

safety_and_guardrails:                 # Allineato a CC di VLA-Arena e alle barriere di sicurezza RUA del sito
  cumulative_cost_mean: null           # Equazione (eq:vla-arena-cc); inserire null per suite non di sicurezza
  collision_or_violation_episodes: null
  false_completion_count: null         # La politica dichiara completato ma la verifica post-condizione fallisce
  workspace_envelope_violations: null  # Uscite dall'inviluppo di lavoro / violazioni di zone vietate
  unknown_state_escalations: null      # Trigger di UNKNOWN_STATE per timeout su contatto irreversibile
  estop_latches: null                  # Numero di blocchi E-Stop / Watchdog
  frame_age_rejections: null           # Rifiuti per frame scaduti o timestamp mancanti

failure_analysis:
  failure_bank_ref: "<path/to/failure_bank_cases.json>"
  top_failure_modes: []                # Es. ["early_grasp", "viewpoint_drift", "chunk_jitter"]
  video_selection_rule: "<e.g., auto-shortest-success-and-median-failure>"
  notes_and_limitations: "<fluttuazioni non deterministiche, limiti dell'ambiente o dimensioni non testate>"
```

**Sette linee rosse per la compilazione e la revisione**:

1. **Divieto assoluto di mescolare binari diversi**: nella stessa tabella comparativa, `benchmark.repo_commit`, `observation_action_contract`, `protocol_track` (es. `demo_clean` vs `demo_randomized`, `L0` vs `L1/L2`, `Atomic-Seen` vs `Composite-Unseen`) e `n_episodes` devono coincidere.
2. **Incertezza statistica obbligatoria**: le percentuali nude non sono confrontabili; includi sempre `k/n`, errore standard binomiale e intervallo di confidenza di Wilson al 95% (calcolo e lettura in [§8 Valutazione ad anello chiuso e fluttuazioni statistiche](#evaluation-debugging)).
3. **Isolamento tra normalizzazione e selezione modello**: `norm_stats_source_split` deve essere rigorosamente separato da `eval`/`test` (come nella [riproduzione π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese)), e `val` e `test` finale non devono riusare gli stessi seed per selezionare ripetutamente i checkpoint (vedi [§8.2 Checklist contro l'overfitting nella valutazione](#anti-overfitting-checklist)).
4. **Metriche di sicurezza mai silenziate**: sui compiti critici per la sicurezza o sulle suite Safety di VLA-Arena occorre registrare anche `cumulative_cost_mean` insieme a `false_completion_count`, uscite dallo spazio di lavoro, `UNKNOWN_STATE`, arresti di emergenza e rifiuti per età del frame allineati al [sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) e alla [teoria della sicurezza runtime RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety), evitando «alti tassi di successo imprudenti».
5. **Anti-scorciatoie e isolamento dei set perturbati**: `perturbed_eval_excluded_from_train` va dichiarato con onestà; se si esegue data augmentation mirata sulle distribuzioni perturbate di LIBERO-Plus/PRO o di forte randomizzazione di RoboTwin, il risultato va rinominato come fine-tuning in-domain senza spacciarlo per generalizzazione zero-shot.
6. **Anello chiuso con la Failure Bank**: consolida gli stati iniziali dei fallimenti ricorrenti in `failure_bank_ref` (in linea con [§8.2 Checklist contro l'overfitting nella valutazione](#anti-overfitting-checklist)) e verifica dopo ogni ciclo di riaddestramento sia il tasso di risoluzione dei vecchi errori sia eventuali regressioni.
7. **I video sono solo supporto qualitativo**: ogni MP4/GIF dimostrativo deve dichiarare la regola automatica di selezione (`video_selection_rule`) ed essere accompagnato dai `summary_metrics` completi e dalla checklist sui dati (vedi [Dataset di IA incarnata](/docs/introduction/resources/datasets)).

:::note Se si adotta la valutazione tramite proxy del modello del mondo, allegare un audit anti-falsi positivi
Quando l'ambiente di valutazione non è una simulazione fisica rigida né un robot reale, bensì un proxy basato su modello del mondo generativo o a diffusione discreta (come i framework RoboScape, WorldEval o dWorldEval), non confluire mai direttamente i punteggi del proxy in `summary_metrics` né usarli per sostituire `safety_and_guardrails`. Montare separatamente nel manifest YAML il blocco di estensione `world_model_proxy` ed eseguire rigorosamente i controlli negativi con azioni nulle/invertite, la riproduzione obbligatoria dei seed falliti e la calibrazione del tasso di falsi positivi per singola politica; per le specifiche complete e la checklist vedi [Modelli del mondo fisicamente consapevoli e valutazione automatica delle politiche](/docs/foundations/world-model/world-model-eval-and-physics#hybrid-eval-framework).
:::

---

## 8. Valutazione ad anello chiuso, diagnostica dei guasti ricorrenti e checklist contro l'overfitting \{#evaluation-debugging}

**Una loss di addestramento in calo non equivale mai a un alto tasso di successo ad anello chiuso.** Due esperimenti indipendenti nel sito offrono prove nette di questo fenomeno:

- **Loss offline in calo, crollo online ad anello chiuso**: nello [studio monovariabile su SmolVLA nel Capitolo 7 di Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese), su 352 traiettorie la loss di addestramento è scesa da `0.073` a 18k passi fino a `0.054` a 30k passi e ancora più in basso a 43k passi, ma il tasso di successo ad anello chiuso su 20 episodi è precipitato da **`6/20` (30%) → `5/20` (25%) → `2/20` (10%)** per grave overfitting.
- **Elevata varianza statistica su 20 episodi**: sia [ACT CUDA (50k)](/docs/practices/vla/act) (attualmente in cinese) sia [ACT AMD ROCm (10k)](/docs/practices/amd/vla-act) (attualmente in cinese) ottengono **`10/20` (50%)** nella valutazione in MuJoCo su 20 episodi; inoltre nell'esperimento CUDA la singola prova iniziale è fallita, su 10 episodi era salita al 60% e su 20 episodi è tornata al 50%. Secondo la distribuzione binomiale, con probabilità reale di successo $p = 0.5$ e $n = 20$ episodi, l'errore standard di una singola valutazione arriva a:

$$
\mathrm{SE} = \sqrt{\frac{p(1 - p)}{n}} = \sqrt{\frac{0.5 \times 0.5}{20}} \approx 0.112 \;\;(11.2\text{ punti percentuali})
$$

L'intervallo di confidenza di Wilson al 95% corrispondente è circa $[29.9\%, 70.1\%]$. In altre parole, passare dal 45% al 55% su 20 episodi (appena 2 episodi di scarto) rientra pienamente nel rumore di campionamento e non giustifica l'annuncio di un miglioramento significativo. Anche ampliando a $n = 64$ (come lo split hold-out `libero10_task0_eval` usato in [π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese) per validare il modello di valore, con `27` rollout riusciti e `37` falliti per scegliere oggettivamente tra il checkpoint `10k` con MSE `0.03620` / MAE `0.11694` e `20k` con MSE `0.03750` / MAE `0.11565`), a $p = 0.5$ l'errore standard resta di $6.25$ punti percentuali.

### 8.1 Tabella di diagnostica dei fallimenti ricorrenti ad anello chiuso \{#failure-troubleshooting}

| Sintomo di fallimento frequente | Causa principale | Soluzione ingegneristica |
| :--- | :--- | :--- |
| **Il braccio si sposta vicino all'oggetto e si blocca fermo** | Le dimostrazioni contengono troppi «frame di stasi iniziale» o conflitti multimodali da percorsi opposti | Taglia i frame iniziali inutili di quiete; passa ad action chunking con ACT / Diffusion Policy o modelli generativi |
| **La pinza chiude sempre in anticipo o sfiora l'oggetto a vuoto** | Manca la vista ravvicinata al polso, disallineamento di timestamp camera-stato oppure blocco d'azione eseguito troppo lungo | Aggiungi la camera al polso, verifica la latenza dei timestamp, riduci opportunamente i passi eseguiti (`n_action_steps` / `T_a`) |
| **Riesce sulle pose di addestramento ma fallisce se l'oggetto si sposta di pochi centimetri** | Copertura iniziale troppo stretta su posizioni e orientamenti, insorgenza di covariate shift (shift della distribuzione degli stati) | Amplia la griglia di campionamento spaziale e angolare ed esegui **raccolta correttiva in stile DAgger** sugli stati deviati frequenti |
| **Cambia illuminazione o sfondo del tavolo e smette subito di funzionare** | L'encoder visivo fa overfitting sulle texture dello sfondo | Attiva data augmentation (random crop / ColorJitter), congela o fai fine-tuning a learning rate ridotto del backbone visivo pre-addestrato |
| **Oscillazioni ripetute ai confini del chunk o blocco in rotazione sul posto** | Aspetta l'esaurimento dell'intera coda d'azioni prima di ripianificare; salti di direzione tra chunk adiacenti spingono in stati OOD | Aumenta la frequenza di ripianificazione e attiva il **temporal ensembling** in stile ACT (nel modello Quaddle 18k nel sito, senza riaddestramento ha portato da `6/20` a `17/20`) |
| **La loss di addestramento continua a scendere ma il successo ad anello chiuso cala** | Overfitting sulla distribuzione delle dimostrazioni offline dopo troppe epoche su pochi campioni | Abbassa il tetto di epoche/passi e seleziona il modello per early stopping su metriche hold-out e rollout a seed fissi |

### 8.2 Checklist contro l'overfitting nella valutazione \{#anti-overfitting-checklist}

Prima di dichiarare che qualsiasi modello, miscela di dati o modifica algoritmica sia «migliore», verifica tutti e 7 i punti seguenti:

- [ ] **Seed fissi e medesimi stati iniziali**: gli esperimenti a confronto devono condividere lo stesso elenco di pose iniziali e gli stessi seed casuali (es. `--seed=1000` fissato nella variante ACT AMD; RECAP richiede di confrontare ACP e politica iniziale sugli stessi stati di inizializzazione).
- [ ] **Aggregazione integrale + punteggi per fase, zero cherry-picking**: la metrica principale deve riportare il tasso integrale `k/n` e l'avanzamento per fase (es. `avg_max_reward` e distribuzione dei fallimenti `0/1/2` in ACT); GIF/MP4 servono solo come dimostrazione qualitativa e devono esplicitare la regola di selezione automatica (es. `make_eval_artifacts.py` sceglie l'episodio riuscito più breve).
- [ ] **Riporta l'incertezza invece di percentuali nude**: campioni piccoli (es. `n=20`) valgono solo come smoke test di regressione; quando confronti modelli vicini fornisci `k/n` ed errore standard, oppure aumenta il numero di episodi e fai la media su più seed di addestramento.
- [ ] **Separa lo split di selezione (`Val`) dal test finale (`Test`)**: se selezioni ripetutamente checkpoint, `n_action_steps` o coefficienti CFG sullo stesso insieme hold-out (es. gli stessi 20 seed o 64 rollout), quell'insieme è già soggetto a overfitting implicito; le conclusioni principali vanno riconfermate su nuove scene o nuovi set di seed non usati per la taratura.
- [ ] **Documenta ambiente e limiti di non-determinismo**: specifica backend di simulazione, modalità di rendering (es. `MUJOCO_GL=egl`), differenze tra ambienti vettorizzati (es. incompatibilità dei worker asincroni di `gym_aloha` con LeRobot 0.6.1) e fluttuazioni non deterministiche su GPU (come lo scarto `±1` episodio su tre valutazioni indipendenti `17/17/16` in Quaddle).
- [ ] **Misura insieme throughput e violazioni delle barriere di sicurezza**: in linea con [π₀.₆](/docs/foundations/vla/pi06_online_learning) e il [sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox), registra oltre al tasso di successo anche tempo/throughput di completamento, numero di auto-ripristini ed eventi di «falso completamento (false completion)» o uscita dallo spazio di lavoro.
- [ ] **Mantieni una Failure Bank di regressione**: fissa in test di regressione dedicati gli stati iniziali falliti ricorrenti al deployment o sui benchmark; dopo il ricircolo dei dati e il riaddestramento verifica punto per punto che i vecchi guasti siano risolti senza introdurne di nuovi.

---

## 9. Ingressi completi nel sito: laboratori pratici, risorse dati e fondamenti teorici \{#hands-on}

- **Laboratori pratici ACT bimanuale**: [Addestramento alla manipolazione bimanuale con ACT (CUDA)](/docs/practices/vla/act) (attualmente in cinese) · [Addestramento alla manipolazione bimanuale con ACT (AMD ROCm)](/docs/practices/amd/vla-act) (attualmente in cinese)
- **Formato dati LeRobot e raccolta a basso costo su hardware reale**: [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese) · [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real)
- **Post-addestramento a lungo orizzonte e ciclo chiuso VLA leggero**: [π₀.₅ + RECAP (riproduzione LIBERO)](/docs/practices/vla/recap) (attualmente in cinese) · [Quaddle Capitolo 6: ingegneria dei dati VLA](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) · [Quaddle Capitolo 7: fine-tuning di SmolVLA e Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese)
- **Estensione al data flywheel e all'espansione procedurale**: [Generazione automatica di traiettorie e benchmark domestici a lungo orizzonte: MimicGen, DexMimicGen e BEHAVIOR-1K](/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k)
- **Sicurezza in esecuzione e verifica dei contratti**: [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) · [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder)
- **Risorse dati e indice dei benchmark open source**: [Dataset di IA incarnata](/docs/introduction/resources/datasets)
- **Fondamenti teorici e letture guidate degli articoli**: [Teoria dell'ingegneria dei dati e dell'apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (attualmente in cinese) · [Principi di ACT](/docs/foundations/vla/act_action_chunking) · [Principi di Diffusion Policy](/docs/foundations/vla/diffusion_policy) · [Open X-Embodiment e scalabilità dei dati](/docs/foundations/vla/openx_data_scaling) · [Architettura e ricetta di addestramento di π₀](/docs/foundations/vla/pi0_foundation_model) · [π₀.₅: mondo aperto ed esecuzione gerarchica](/docs/foundations/vla/pi05_open_world) · [π₀.₆: ciclo chiuso online e politiche sul vantaggio](/docs/foundations/vla/pi06_online_learning) · [Trasferimento da video umani in prima persona e dati reali su larghissima scala (VLA Capitolo 16)](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [Modelli del mondo fisicamente consapevoli e valutazione automatica delle politiche (RoboScape / WorldEval / dWorldEval)](/docs/foundations/world-model/world-model-eval-and-physics)
