---
title: "Imitation learning in pratica: data flywheel embodied e benchmark open source"
sidebar_position: 6
displayed_sidebar: practicesRobotArmSidebar
description: "Dall'apprendimento per imitazione su compiti personalizzati al data flywheel embodied: formato Parquet+MP4 di LeRobotDataset, confronto tra pinza portatile UMI e teleoperazione leader-follower, ricette di co-addestramento robot reale/simulazione/video umani, confronto incrociato tra cinque benchmark open source e checklist contro l'overfitting nella valutazione."
---

# Imitation learning in pratica: data flywheel embodied e benchmark open source

Rispetto a scrivere da zero una funzione di ricompensa per l'apprendimento per rinforzo, l'**apprendimento per imitazione (Imitation Learning)** consente di mettere rapidamente a punto politiche di presa, passaggio bimanuale e inserimento da tavolo partendo da qualche decina fino a un centinaio di dimostrazioni di alta qualità. Tuttavia, nell'ingegneria reale, il ciclo «raccogli un lotto di dimostrazioni → addestra un modello → incrocia le dita al deployment» finisce quasi sempre contro un muro: shift di distribuzione, sorgenti dati eterogenee impossibili da concatenare, loss offline impeccabile ma fallimento ad anello chiuso, e traiettorie fallite scartate senza alcun riuso.

Ciò che fa crescere con continuità il tasso di successo non è una singola messa a punto degli iperparametri, bensì un **data flywheel embodied** (ciclo virtuoso dei dati embodied): organizzare traiettorie multimodali con uno storage standardizzato, scegliere la modalità di raccolta e la ricetta di co-addestramento adatte alla fase del progetto, valutare in modo onesto su benchmark open source riproducibili e split hold-out, e infine reimmettere stati di fallimento e correzioni dell'esperto come segnale di addestramento per il ciclo successivo.

:::note[Perimetro delle evidenze e limiti di verifica]
Questo capitolo integra le evidenze ingegneristiche verificate nel repository (dispense del corso LeRobot, ACT CUDA/ROCm, π₀.₅ + RECAP, Quaddle SmolVLA e letture teoriche sui VLA) insieme a un confronto strutturato dei principali paradigmi di raccolta e benchmark open source. Nel testo **non vengono citati punteggi di classifica, frame rate hardware, stime di memoria VRAM o conteggi totali di compiti variabili tra versioni che non siano stati verificati direttamente in questo repository**; per le suite e i protocolli aggiornati si rimanda ai rispettivi repository ufficiali.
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

1. **Leakage e disallineamento delle statistiche di normalizzazione**: `meta/stats.json` (o `norm_stats.json` di OpenPI) **non deve mai includere lo split di validazione o test hold-out**. Segui l'approccio della [riproduzione π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese): calcola `norm_stats.json` esclusivamente sullo split `sft` indipendente e applicalo poi a `train` ed `eval`. Nel co-addestramento tra dataset eterogenei, presta attenzione agli outlier: come mostrato nel [capitolo su π₀.₅](/docs/foundations/vla/pi05_open_world) (attualmente in cinese), normalizzare in `[-1, 1]` tramite i quantili `1%`/`99%` è più robusto del semplice min-max.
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

- **Primo anello chiuso da zero**: privilegia una teleoperazione leader-follower (master-slave) isomorfa (come il braccio singolo [SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) o il bimanuale ALOHA), eliminando subito variabili di retargeting cinematico e occlusione per validare al più presto modello e pipeline dati.
- **Scalare la raccolta tra molte scene**: quando la singola postazione diventa il collo di bottiglia, valuta una pinza portatile UMI (Universal Manipulation Interface) per raccogliere in parallelo fuori laboratorio, ma blocca prima geometria delle dita, campo visivo della camera e calibrazione degli estrinseci in linea con il robot di deployment, calibrando poi il dominio con dimostrazioni sul robot reale.
- **Semantica open-world e oggetti long-tail**: confina i video umani in prima persona e le coppie testo-immagine dal web allo **strato di pre-addestramento superiore o dei sottocompiti ad alto livello**, evitando di saltare l'allineamento delle azioni usandoli come etichette dirette di controllo a basso livello.

---

## 4. Ricetta di co-addestramento a tre livelli: robot reale, simulazione sintetica e video umani \{#data-mixing}

Una sola sorgente dati soddisfa raramente insieme «alta fedeltà fisica, copertura massiva di scene e forte semantica aperta». I moderni modelli fondazionali embodied (come esaminato nelle letture del sito su [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) (attualmente in cinese), [π₀](/docs/foundations/vla/pi0_foundation_model) (attualmente in cinese), [π₀.₅](/docs/foundations/vla/pi05_open_world) (attualmente in cinese) e [π₀.₆ / RECAP](/docs/foundations/vla/pi06_online_learning) (attualmente in cinese)) adottano sistematicamente strategie di co-addestramento e miscelazione dei dati stratificate.

### 4.1 Ruoli complementari dei tre livelli di sorgenti dati \{#data-tiers}

| Livello dati | Composizione tipica | Valore principale | Limiti intrinseci |
| :--- | :--- | :--- | :--- |
| **Livello 1: Dati su robot reale** | Dimostrazioni esperte, rollout autonomi di deployment, correzioni umane (human-gated DAgger) | Ottica, contatto, attrito e ritardi degli attuatori completamente reali; riflettono direttamente stati deviati e distribuzione dei fallimenti al deployment | Throughput di raccolta vincolato al tempo fisico; costo elevato per diversificare scene e oggetti |
| **Livello 2: Traiettorie sintetiche da simulazione** | Traiettorie esperte scriptate, rollout di politiche RL, dati generati con domain randomization | Scalabilità parallela a basso costo su pose degli oggetti, illuminazione, layout e traiettorie di recupero da perturbazioni, con ground truth privilegiata nativa per test di regressione | Sim2Real gap in rendering visivo, contatti/attriti su corpi deformabili e rumore dei sensori |
| **Livello 3: Video umani / multimodali web** | Video egocentrici di manipolazione umana, descrizioni immagine-testo, VQA e annotazioni di bounding box | Ampia semantica di buon senso sugli oggetti, generalizzazione visiva open-world e priori di scomposizione in sottocompiti (cfr. i ruoli `WD`/`HL` in π₀.₅) | Mancanza di azioni robotiche a basso livello e stato propriocettivo allineati |

### 4.2 Allineamento grossolano e paradigma a due fasi «pre-addestramento → fine-tuning» \{#two-stage-mixing}

Il co-addestramento e la miscelazione dei dati tra sorgenti eterogenee non richiedono di azzerare prima l'embodiment gap. [Open X-Embodiment](/docs/foundations/vla/openx_data_scaling) (attualmente in cinese) ha dimostrato che un **allineamento grossolano (Coarse Alignment)** è già sufficiente a produrre un trasferimento positivo misurabile:

- **Allineamento dell'involucro ingresso/uscita**: uniforma slot delle viste camera e risoluzione (applicando una maschera agli slot assenti), fissa un limite superiore comune per la dimensione del tensore d'azione (con zero-padding per i corpi a minor numero di gradi di libertà) e inserisci nel prompt token espliciti della modalità di controllo (come `<control_mode>` in [π₀.₅](/docs/foundations/vla/pi05_open_world) (attualmente in cinese)) per distinguere controllo articolare e controllo dell'effettore finale;
- **Normalizzazione per singolo dataset**: normalizza internamente ciascuna sorgente tramite quantili o statistiche proprie per evitare che scale di unità diverse si corrompano a vicenda, denormalizzando al deployment con le statistiche del robot target.

Nella pianificazione dell'addestramento conviene seguire uno schema a due fasi **«prima pre-addestramento ad ampia copertura, poi fine-tuning ad alta qualità sul dominio target»** (in coerenza con [π₀](/docs/foundations/vla/pi0_foundation_model) (attualmente in cinese) e [π₀.₅](/docs/foundations/vla/pi05_open_world) (attualmente in cinese)):

1. **Fase 1 (Pre-addestramento / Co-addestramento)**: combina dati di robot diversi, traiettorie sintetiche in simulazione e dati semantici/multimodali web per costruire rappresentazioni visione-linguaggio robuste, capacità di scomposizione in sottocompiti e **priori di recupero da stati di errore**; per sorgenti molto sbilanciate si può applicare una riponderazione a legge di potenza (come $n^{0.43}$ sulle combinazioni compito-robot in π₀, evitando che una singola grande sorgente monopolizzi i gradienti).
2. **Fase 2 (Post-addestramento / Fine-tuning sul dominio target)**: restringi al corpo target, alla frequenza di controllo target e alle dimostrazioni di alta qualità del compito, affinando uno stile di esecuzione fluido, preciso e privo di esitazioni; per VLA dotati di strato linguistico sui sottocompiti, aggiungi annotazioni correttive linguistiche di esperti calibrate sulle capacità effettive della politica a basso livello (come i dati `VI` in π₀.₅), mantenendo una piccola quota di supervisione semantica per prevenire il catastrophic forgetting.

:::warning[Non esiste una «proporzione di miscelazione universale» valida ovunque]
Non copiare mai una percentuale fissa «robot reale : simulazione : video umani» priva di verifica sul dominio target. Il rapporto ottimale dipende strettamente dalla complessità dei contatti del compito, dal domain gap visivo del simulatore, dalla capacità del modello e dal volume di dati reali disponibili: **ogni modifica delle proporzioni va validata tramite valutazione ad anello chiuso a seed fissi sul dominio target**.
:::

### 4.3 Uso sinergico di rollout riusciti e falliti (annotazione dei vantaggi in stile RECAP) \{#success-failure-mixing}

Il behavior cloning classico conserva soltanto le «dimostrazioni perfette riuscite», gettando via i costosi episodi falliti al deployment: così il modello non impara né come appaiono gli errori né come superare il limite di velocità del dimostratore. La [riproduzione π₀.₅ + RECAP](/docs/practices/vla/recap) (attualmente in cinese) nel sito (corrispondente al [capitolo teorico su π₀.₆](/docs/foundations/vla/pi06_online_learning) (attualmente in cinese)) mostra un'alternativa concreta:

1. **Conserva l'intero insieme di successi e fallimenti con etichette esplicite**: ad esempio, `libero10_task0_train` include sia `1.999` rollout riusciti sia `2.097` rollout falliti, con il flag `is_success` esplicitato nei metadati dell'episodio;
2. **Addestra una testa di valore distribuita per stimare il progresso dello stato**: usa un ritorno terminale sparso (nell'implementazione locale `0` per successo / `-300` per fallimento) per supervisionare il modello di valore e seleziona il checkpoint su uno split hold-out indipendente (`64` rollout in `libero10_task0_eval`);
3. **Etichettatura binaria del vantaggio invece dello scarto brutale**: calcola per ciascun compito una soglia quantile sulle stime del vantaggio `n-step` (`positive_labels` usa `1 - positive_ratio`; nell'esempio di comando locale `--n-step 10 --positive-ratio 0.3`), etichettando come `is_positive = 1` i campioni frame/azione nel **30% superiore** (uguali o superiori al 70° percentile) e come `0` i restanti. In addestramento, `AdvantagePrompt` applica un dropout del condizionamento con probabilità `0.3`, e nel restante 70% aggiunge esplicitamente `Advantage: positive` o `Advantage: negative` al prompt in base a `is_positive` (in inferenza, senza etichetta, richiede sempre `Advantage: positive`), **conservando tutta l'esperienza di successi e fallimenti** affinché il modello distingua le azioni a vantaggio positivo da quelle a vantaggio negativo, orientando poi l'inferenza verso traiettorie ad alto vantaggio tramite condizionamento.

**Monitoraggio in quattro passi del trasferimento positivo/negativo nel co-addestramento**:

- **Mantieni sempre una baseline monosorgente**: conserva un controllo di pari capacità addestrato solo sui dati reali target. Come mostrato sperimentalmente in [Open X](/docs/foundations/vla/openx_data_scaling) (attualmente in cinese), un modello di capacità insufficiente (come `RT-1-X` da `35M`) forzato su una miscela altamente eterogenea può risultare peggiore della baseline su singolo dominio nei domini ricchi di dati;
- **Verifica le quote reali di campionamento**: stampa nei log del DataLoader la frequenza effettiva con cui compaiono in ogni epoch dati reali, simulazione, video umani ed esiti successo/fallimento, evitando che milioni di frame simulati sommergano poche decine di dimostrazioni reali;
- **Etichetta esplicitamente dominio e modalità di controllo**: non mescolare mai traiettorie in «angoli di giunto assoluti» e «incrementi dell'effettore finale» prive di etichetta di provenienza;
- **Monitora più metriche congiuntamente**: oltre al tasso di successo sul compito target, controlla fluidità delle azioni, tempo/throughput di esecuzione e fedeltà alle istruzioni linguistiche OOD.

---

## 5. Specifiche di raccolta dati e prevenzione del data leakage: dettagli ingegneristici decisivi \{#data-collection}

Nella pratica, le prestazioni deludenti dell'apprendimento per imitazione dipendono quasi sempre da **distribuzioni dimostrative disordinate o data leakage**, non da una rete troppo piccola. Quando raccogli dati per un compito personalizzato, attieniti a queste 5 regole:

1. **Blocco di viste e frequenza di campionamento**: usa almeno **1 camera globale in terza persona + 1 camera al polso in prima persona** (la vista ravvicinata al polso migliora nettamente l'allineamento di contatto e la generalizzazione spaziale), allinea rigorosamente immagini e stati articolari a una frequenza di controllo fissa (es. `30 Hz` o `50 Hz`) e controlla periodicamente oscillazioni dell'auto-esposizione e deriva dei timestamp.
2. **Coerenza dello stile d'azione (evita conflitti multimodali)**: per un singolo compito mantieni una strategia uniforme — non aggirare l'oggetto da sinistra in una traiettoria e scendere dall'alto nella successiva, altrimenti un behavior cloning puramente MSE farà la media tra i due modi lasciando il braccio «bloccato a metà»; se invece il compito richiede pause precise o cambi di fase (cfr. l'[approfondimento su Diffusion Policy](/docs/foundations/vla/diffusion_policy) (attualmente in cinese) su Real Push-T), non tagliare ciecamente tutti i frame di attesa, ma usa action chunking e politiche generative.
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

I benchmark di simulazione open source servono a costruire un **sistema di riferimento riproducibile per confronti incrociati**. Nella scelta di un benchmark occorre valutare insieme motore fisico, orizzonte temporale dei compiti, definizione delle modalità e protocollo di generalizzazione, anziché fidarsi ciecamente di un singolo tasso di successo isolato. La tabella seguente confronta i cinque benchmark open source più usati per valutare politiche di manipolazione e VLA (nel rispetto del principio di zero invenzioni, non elenchiamo conteggi di compiti variabili tra versioni o punteggi di classifica non riprodotti nel repository):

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
- [ ] **Misura insieme throughput e violazioni delle barriere di sicurezza**: in linea con [π₀.₆](/docs/foundations/vla/pi06_online_learning) (attualmente in cinese) e il [sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox), registra oltre al tasso di successo anche tempo/throughput di completamento, numero di auto-ripristini ed eventi di «falso completamento (false completion)» o uscita dallo spazio di lavoro.
- [ ] **Mantieni una Failure Bank di regressione**: fissa in test di regressione dedicati gli stati iniziali falliti ricorrenti al deployment o sui benchmark; dopo il ricircolo dei dati e il riaddestramento verifica punto per punto che i vecchi guasti siano risolti senza introdurne di nuovi.

---

## 9. Ingressi completi nel sito: laboratori pratici, risorse dati e fondamenti teorici \{#hands-on}

- **Laboratori pratici ACT bimanuale**: [Addestramento alla manipolazione bimanuale con ACT (CUDA)](/docs/practices/vla/act) (attualmente in cinese) · [Addestramento alla manipolazione bimanuale con ACT (AMD ROCm)](/docs/practices/amd/vla-act) (attualmente in cinese)
- **Formato dati LeRobot e raccolta a basso costo su hardware reale**: [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese) · [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese)
- **Post-addestramento a lungo orizzonte e ciclo chiuso VLA leggero**: [π₀.₅ + RECAP (riproduzione LIBERO)](/docs/practices/vla/recap) (attualmente in cinese) · [Quaddle Capitolo 6: ingegneria dei dati VLA](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) · [Quaddle Capitolo 7: fine-tuning di SmolVLA e Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese)
- **Sicurezza in esecuzione e verifica dei contratti**: [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) · [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder)
- **Risorse dati e indice dei benchmark open source**: [Dataset di IA incarnata](/docs/introduction/resources/datasets)
- **Fondamenti teorici e letture guidate degli articoli**: [Teoria dell'ingegneria dei dati e dell'apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (attualmente in cinese) · [Principi di ACT](/docs/foundations/vla/act_action_chunking) (attualmente in cinese) · [Principi di Diffusion Policy](/docs/foundations/vla/diffusion_policy) (attualmente in cinese) · [Open X-Embodiment e scalabilità dei dati](/docs/foundations/vla/openx_data_scaling) (attualmente in cinese) · [Architettura e ricetta di addestramento di π₀](/docs/foundations/vla/pi0_foundation_model) (attualmente in cinese) · [π₀.₅: mondo aperto ed esecuzione gerarchica](/docs/foundations/vla/pi05_open_world) (attualmente in cinese) · [π₀.₆: ciclo chiuso online e politiche sul vantaggio](/docs/foundations/vla/pi06_online_learning) (attualmente in cinese)
