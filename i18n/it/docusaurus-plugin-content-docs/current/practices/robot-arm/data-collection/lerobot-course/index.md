---
title: Dispense del corso LeRobot
description: Dispense di studio in italiano riorganizzate dai contenuti attualmente pubblicati dell'Hugging Face Robotics Course.
displayed_sidebar: practicesLerobotCourseSidebar
---

import Figure from '@site/src/components/Figure';

# 🤗 Dispense del corso Robotics Course

<Figure
  caption="Copertina delle dispense del corso Robotics Course"
  width={760}>

![Copertina delle dispense del corso Robotics Course](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/banner.webp)

</Figure>

Questo è un documento di studio unificato che riorganizza i contenuti attualmente pubblicati del corso ufficiale `robotics-course` di Hugging Face. Invece di limitarsi a concatenare gli 11 tutorial originali uno dopo l'altro, il testo è stato riordinato lungo un percorso didattico progressivo, eliminando le premesse ripetitive, aggiungendo transizioni tra i capitoli e collegando concetti chiave, esempi di codice e filoni metodologici in una linea narrativa più lineare.

L'ambito attuale corrisponde ai contenuti pubblicati nel repository a monte fino al 9 aprile 2026:

- Unit 0: Welcome to the Robotics Course
- Unit 1: Course Introduction
- Unit 2: Classical Robotics

Le unità pianificate a monte su apprendimento per rinforzo, apprendimento per imitazione e modelli fondazionali non hanno ancora un testo pubblicato nel repository ufficiale, pertanto queste dispense non includono ancora tali capitoli futuri.

## Indice \{#目录}

1. [Collocazione del corso e metodo di studio](#课程定位与学习方式)
2. [Perché l'apprendimento robotico](#为什么是机器人学习)
3. [LeRobot: la toolchain end-to-end per l'apprendimento robotico](#lerobot端到端机器人学习工具链)
4. [LeRobotDataset: perché i dati robotici vanno riprogettati da zero](#lerobotdataset机器人数据为什么必须重新设计)
5. [Usare il dataset nella pratica](#在实践中使用数据集)
6. [Quadro d'insieme della robotica classica](#经典机器人学的总体图景)
7. [Tipi di movimento robotico](#机器人运动的类型)
8. [Capire la cinematica da un manipolatore planare](#从平面机械臂理解运动学)
9. [Dalla cinematica al controllo](#从运动学走向控制)
10. [Perché i metodi classici incontrano colli di bottiglia](#为什么经典方法会遇到瓶颈)
11. [Perché stanno emergendo i metodi basati sull'apprendimento](#为什么基于学习的方法会兴起)
12. [Come proseguire lo studio](#下一步应该怎么学)
13. [Autoverifica di apprendimento](#学习自测)
14. [Risorse di approfondimento](#延伸资源)

## Collocazione del corso e metodo di studio \{#课程定位与学习方式}

L'obiettivo di questo corso è guidarti dalla robotica classica ai moderni metodi robotici basati sull'apprendimento, per comprendere, implementare e applicare tecniche di machine learning in sistemi robotici reali. Nasce dal [Robot Learning Tutorial](https://huggingface.co/spaces/lerobot/robot-learning-tutorial), ma adotta un'impostazione più strutturata da corso universitario e più accessibile per l'apprendimento comunitario.

L'intero filo conduttore può essere riassunto in una frase:

**Prima comprendere perché la robotica è difficile, poi capire perché i metodi guidati dai dati diventano indispensabili, e infine imparare a metterli concretamente in pratica con strumenti moderni come LeRobot.**

Questo corso privilegia competenze realmente applicabili rispetto alla sola teoria astratta. Al termine dei contenuti attualmente pubblicati dovresti aver costruito questo quadro di riferimento:

- Come un robot impara dai dati anziché affidarsi esclusivamente a regole scritte a mano
- Quale ruolo svolge LeRobot nell'ecosistema dell'apprendimento robotico
- Perché i dati robotici sono molto più complessi dei comuni dati di machine learning
- Perché la cinematica e il controllo della robotica classica restano fondamentali
- Perché i metodi classici mostrano nel mondo reale limiti di scalabilità e modellazione
- Perché i metodi basati sull'apprendimento diventano naturalmente il passo successivo

### Prerequisiti \{#先修要求}

È consigliabile disporre delle seguenti basi:

- Python di base: variabili, funzioni, cicli
- Familiarità di base con il machine learning (utile ma non obbligatoria)
- Intuizione introduttiva di algebra lineare e analisi matematica (utile ma non vincolante)

Ciò che conta davvero non è avere già un profilo avanzato, ma la volontà di continuare a chiedersi: **come fa una macchina a imparare ad agire nel mondo fisico?**

### Ritmo di studio consigliato \{#推荐学习节奏}

Se ti avvicini in modo sistematico a questo corso per la prima volta, conviene procedere così:

1. Leggi l'intera dispensa una prima volta per farti un quadro d'insieme.
2. Alla seconda lettura concentrati sulle sezioni dedicate a LeRobotDataset e alla robotica classica.
3. Alla terza passata metti mano agli esempi di codice e ai dataset reali.

Se hai poco tempo, dai priorità a queste quattro parti:

- Perché l'apprendimento robotico
- LeRobot e LeRobotDataset
- Cinematica e controllo
- Limiti dei metodi classici e motivazioni dei metodi basati sull'apprendimento

## Perché l'apprendimento robotico \{#为什么是机器人学习}

L'idea centrale dell'apprendimento robotico è diretta: invece di codificare a mano ogni comportamento nel controllore, lasciare che il robot migliori a partire dai dati e dall'esperienza.

Nella pratica, ciò significa che il robot sfrutta:

- Video
- Dati dai sensori
- Dimostrazioni umane
- Feedback di successo e fallimento

per imparare a eseguire compiti come afferrare, posare, spingere o camminare.

### Perché proprio adesso \{#为什么偏偏是现在}

L'apprendimento robotico è cresciuto rapidamente negli ultimi anni soprattutto perché due tendenze stanno maturando nello stesso momento:

- I modelli di machine learning sono sempre più efficaci nell'estrarre schemi da dati complessi ad alta dimensionalità
- I dataset robotici sono diventati più facili da raccogliere, condividere e riutilizzare

In passato la robotica classica somigliava a «costruire a mano fisica, stima dello stato, pianificazione e sistemi di controllo»; oggi ci stiamo spostando verso «lasciare che il sistema apprenda comportamenti e rappresentazioni direttamente dai dati».

### Un esempio intuitivo \{#一个直观例子}

Perché un braccio robotico impari ad afferrare un cubetto esistono due percorsi di apprendimento tipici:

- **Apprendimento per rinforzo**: prova azioni per tentativi ed errori, riceve ricompense in base all'avanzamento del compito e trova progressivamente una politica efficace
- **Apprendimento per imitazione**: osserva dimostrazioni umane o di esperti e impara direttamente «che cosa fare in questo stato»

Una volta portati su scala, questi metodi non si limitano a un singolo compito di presa: molti compiti, e persino molti corpi robotici diversi, possono condividere lo stesso impianto di apprendimento.

### Contesto storico \{#历史背景}

La robotica si sviluppa dagli anni '50 del Novecento. Il primo vero robot industriale fu [Unimate](https://en.wikipedia.org/wiki/Unimate), apparso nel 1961. Intelligenza artificiale e robotica nacquero più o meno nello stesso periodo seguendo percorsi separati, ma la loro convergenza profonda è avvenuta solo negli ultimi decenni, soprattutto con l'ascesa dell'apprendimento robotico.

### Che cosa significa davvero questo cambiamento \{#这场变化到底意味着什么}

La ricerca robotica odierna si sta spostando gradualmente dal paradigma in cui «gli ingegneri scrivono esplicitamente tutti i moduli e le regole» verso «lasciare che i modelli apprendano dai dati la mappatura dalla percezione all'azione». I cambiamenti chiave dietro questa transizione includono:

- I robot riescono ad apprendere in modo più diretto da sensori multimodali come visione, tatto e audio
- I sistemi non dipendono più interamente da un modello perfetto del mondo
- I grandi dataset aperti iniziano finalmente a esprimere il proprio valore
- I metodi si avvicinano alla traiettoria di sviluppo dei modelli fondazionali come GPT e CLIP

Il cambio di prospettiva più importante qui è il seguente:

> La robotica non consiste più soltanto nel «costruire una soluzione di controllo analiticamente corretta», ma assomiglia sempre di più a «consentire a un sistema di apprendere dall'esperienza un comportamento sufficientemente robusto e trasferibile».

## LeRobot: la toolchain end-to-end per l'apprendimento robotico \{#lerobot端到端机器人学习工具链}

Una volta accettata la premessa che «i robot devono imparare dai dati», la domanda successiva è: con quali strumenti farlo?

La risposta che attraversa tutto il corso è **LeRobot**.

<Figure
  caption="LeRobot non è uno strumento isolato, ma collega in una filiera unificata l'integrazione dei robot, i dati, l'addestramento e il deployment."
  width={720}>

![LeRobot non è uno strumento isolato, ma collega in una filiera unificata l'integrazione dei robot, i dati, l'addestramento e il deployment.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch1-lerobot-figure1.webp)

</Figure>

LeRobot è una libreria open source per l'apprendimento robotico rilasciata da Hugging Face. Puoi vederla come una toolchain integrata verticalmente:

- Verso il basso si collega a robot reali
- Verso l'alto addestra algoritmi di apprendimento moderni
- Al centro gestisce in modo unificato dati robotici complessi
- E si integra naturalmente nell'ecosistema PyTorch e Hugging Face

### Il valore di LeRobot non è solo «una libreria» \{#lerobot-的价值不只是一个库}

LeRobot persegue diversi obiettivi di progettazione particolarmente importanti:

- Offrire un'interfaccia unificata per collegare i robot, abbattendo il costo di supporto per nuove piattaforme
- Adottare un formato dati uniforme per gestire dati robotici multimodali
- Implementare algoritmi avanzati di apprendimento robotico anziché fornire solo primitive di basso livello
- Collegare addestramento, valutazione e deployment invece di lasciarli frammentati

È per questo che LeRobot assomiglia più a una «piattaforma end-to-end per l'apprendimento robotico» che a un singolo strumento locale tradizionale.

### Perché è particolarmente adatto per imparare la robotica \{#为什么它很适合学习机器人}

Uno dei maggiori ostacoli nello studio e nell'ingegneria della robotica è la frammentazione dei sistemi. Il controllo su robot reale, la raccolta dati, l'addestramento dei modelli e il deployment delle politiche finiscono spesso sparsi tra script diversi, interfacce incompatibili e persino flussi di team distinti. Il senso di LeRobot sta proprio nel ricondurre tutto questo dentro un unico flusso di lavoro coerente.

Tra le piattaforme robotiche attualmente supportate da LeRobot figurano soluzioni molto accessibili come:

- SO-100 / SO-101
- ALOHA / ALOHA-2

Questo riflette anche una tendenza concreta: la ricerca robotica non è più appannaggio esclusivo di costose piattaforme industriali; piattaforme a basso costo, riproducibili e open source stanno ampliando rapidamente la platea di chi può sperimentare.

### Separazione tra pianificazione ed esecuzione \{#规划与执行的分离}

Un'idea ingegneristica fondamentale di LeRobot è separare «decidere che cosa fare» ed «eseguire realmente l'azione». Questo è cruciale sui robot fisici, perché il controllo in tempo reale è estremamente sensibile alla latenza: bastano pochi millisecondi di ritardo in più per compromettere la stabilità del controllo e la riuscita del compito.

Per questo motivo LeRobot non si limita ad addestrare il modello, ma cura che la politica possa girare in modo stabile sul robot reale.

### Il modo più rapido per iniziare \{#最快上手方式}

Se vuoi provare subito, puoi iniziare installando:

```bash
pip install lerobot
```

Poi, affiancando la documentazione ufficiale e gli esempi, potrai esplorare passo dopo passo caricamento dei dati, addestramento e deployment.

## LeRobotDataset: perché i dati robotici vanno riprogettati da zero \{#lerobotdataset机器人数据为什么必须重新设计}

Uno dei modi migliori per capire LeRobot è partire da **LeRobotDataset**.

I dati nell'apprendimento robotico non appartengono allo stesso livello di complessità della classificazione di immagini o di testo. Nel machine learning tradizionale spesso a un campione corrisponde una sola etichetta; i dati robotici invece sono intrinsecamente più complessi perché presentano tutte queste caratteristiche insieme:

- **Multimodalità**: immagini, stati articolari, azioni, tatto e istruzioni linguistiche possono coesistere nello stesso istante
- **Temporalità**: il significato del fotogramma corrente dipende di norma dai fotogrammi precedenti e successivi
- **Struttura episodica**: i dati non sono campioni indipendenti, ma sono organizzati in traiettorie o episodi (`episode`)
- **Alta dimensionalità**: possono esserci più punti di vista camera, più giunti e più flussi di stato simultanei

Per questo motivo non si possono semplicemente adattare a forza i formati classici dei dataset di immagini ai dati robotici.

<Figure
  caption="Un singolo campione di dati robotici contiene spesso immagini, stato, azioni e informazioni sul compito: ecco perché è molto più complesso dei comuni dati di machine learning."
  width={720}>

![Un singolo campione di dati robotici contiene spesso immagini, stato, azioni e informazioni sul compito: ecco perché è molto più complesso dei comuni dati di machine learning.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/item-from-dataset.webp)

</Figure>

### Che cosa risolve davvero LeRobotDataset \{#lerobotdataset-到底解决了什么}

L'obiettivo di LeRobotDataset è offrire uno standard unificato affinché dati raccolti con robot diversi, compiti diversi e modalità di acquisizione diverse possano essere organizzati e letti in modo coerente.

I problemi che mira a risolvere includono:

- Come sincronizzare dati multimodali
- Come memorizzare in modo efficiente video e dati sensoriali
- Come rappresentare i confini di ciascun episodio
- Come caricare dati su larga scala senza saturare disco e memoria
- Come integrare i dati in modo naturale nell'ecosistema PyTorch e Hugging Face

### I tre livelli costitutivi del formato \{#这套格式的三大组成}

L'organizzazione su disco di LeRobotDataset può essere riassunta in tre livelli:

1. **Dati tabellari (Tabular Data)**
   Memorizzano dati a bassa dimensionalità e alta frequenza, come gli stati articolari e le azioni. Sono salvati in genere in formati efficienti e adatti al memory mapping.

2. **Dati visivi (Visual Data)**
   Grandi quantità di fotogrammi vengono concatenate e codificate all'interno di file MP4, invece di salvare ogni singolo fotogramma come file separato.

3. **Metadati (Metadata)**
   Strutture JSON e affini memorizzano schema, frame rate, statistiche di normalizzazione, confini degli episodi e mappatura delle descrizioni dei compiti.

Un principio progettuale chiave è: **separare il layout di archiviazione sottostante dall'API utente.**

La disposizione su disco serve all'efficienza e alla scala, mentre l'utente vuole ricevere tensori puliti, intuitivi e pronti per l'addestramento.

### Perché accorpare più episode in grandi file \{#为什么要把多个-episode-合并到大文件里}

Quando i dati robotici crescono di scala, si scontrano subito con il «disastro dei piccoli file». Se un dataset da un milione di episodi salvasse ogni episodio e ogni immagine come file indipendente, il filesystem verrebbe rapidamente messo in ginocchio.

La strategia adottata da LeRobotDataset consiste nel:

- Accorpare più episodi nello stesso file Parquet o nello stesso file MP4
- Usare poi i metadati per individuare i confini e gli indici di ciascun episodio

In altre parole, i metadati fungono qui da vero e proprio «indice di database».

### In che ordine conviene esplorare un dataset \{#你应该按什么顺序理解一个数据集}

La prima volta che esamini un LeRobotDataset, conviene seguire quest'ordine:

1. Leggi prima `meta/info.json`
2. Poi guarda `meta/stats.json`
3. Poi controlla `meta/tasks.jsonl`
4. Apri quindi un file di esempio in `data/*`
5. Infine ispeziona `videos/*`

Così coglierai subito la struttura complessiva molto più rapidamente che sfogliando a caso le cartelle su disco.

## Usare il dataset nella pratica \{#在实践中使用数据集}

Compreso il formato, il passo successivo è usarlo concretamente.

Uno dei vantaggi principali di LeRobotDataset è poter caricare con una sola riga di codice un dataset robotico conforme allo standard:

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

dataset = LeRobotDataset("lerobot/svla_so101_pickplace")
sample = dataset[100]
```

### Perché l'apprendimento robotico richiede spesso finestre temporali \{#为什么机器人学习经常需要时间窗口}

Le decisioni di un robot raramente dipendono soltanto dal «singolo fotogramma attuale». In un compito di presa, ad esempio, il sistema ha spesso bisogno di sapere che cosa è successo nei fotogrammi precedenti per capire se l'oggetto si stia muovendo, se la pinza sia ormai vicina al bersaglio o se il movimento debba proseguire.

Per questo LeRobotDataset offre il meccanismo `delta_timestamps`, con cui dichiarare esplicitamente quali scostamenti temporali desideri estrarre.

Ad esempio:

- `[-0.2, -0.1, 0.0]` estrae le osservazioni di 200 ms fa, 100 ms fa e dell'istante attuale
- `[0.0, 0.1, 0.2, 0.3]` estrae l'azione attuale e una sequenza di azioni future

Questo permette di costruire con facilità:

- Storia delle osservazioni
- Sequenze di azioni
- Previsione a blocchi di azioni (Action Chunking) nella clonazione comportamentale

<Figure
  caption="La finestra temporale estrae insieme più fotogrammi di osservazione e azione intorno allo stesso istante, un aspetto cruciale per l'apprendimento di politiche robotiche."
  width={640}>

![La finestra temporale estrae insieme più fotogrammi di osservazione e azione intorno allo stesso istante, un aspetto cruciale per l'apprendimento di politiche robotiche.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/streaming-multiple-frames.webp)

</Figure>

### Tre casi d'uso tipici \{#三种典型用法}

#### 1. Clonazione comportamentale di base \{#1-基础行为克隆}

```python
delta_timestamps = {
    "observation.images.up": [0.0],
    "action": [0.0]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)
```

Ideale all'inizio per costruire il modello più semplice «osservazione corrente → azione corrente».

#### 2. Sfruttare la storia delle osservazioni \{#2-利用历史观测}

```python
delta_timestamps = {
    "observation.images.up": [-0.2, -0.1, 0.0],
    "action": [0.0]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = dataset[100]
# Images shape: [3, C, H, W]
# Action shape: [action_dim]
```

Ideale per consentire al modello di sfruttare un breve contesto passato al momento della decisione.

#### 3. Previsione a blocchi di azioni (Action Chunking) \{#3-动作分块预测}

```python
delta_timestamps = {
    "observation.images.up": [-0.1, 0.0],
    "action": [0.0, 0.1, 0.2, 0.3]
}

dataset = LeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = dataset[100]
# Images shape: [2, C, H, W]
# Action shape: [4, action_dim]
```

Questo schema è adatto a molti metodi moderni di policy learning, perché prevedere un blocco di azioni in una sola volta rende in genere il controllo più fluido.

### Come vengono gestiti i fotogrammi ai bordi \{#边界帧怎么处理}

Se la finestra temporale richiesta oltrepassa l'inizio o la fine di un episodio, LeRobotDataset effettua automaticamente il padding dei fotogrammi mancanti e fornisce di norma una mask associata che indica quali fotogrammi sono reali e quali sono stati riempiti.

In questo modo puoi concentrarti sulla progettazione del modello senza restare impantanato nei casi limite delle serie temporali.

### Come leggere grandi dataset: download vs streaming \{#大数据集怎么读下载-vs-流式}

Se hai spazio su disco a sufficienza e l'addestramento verrà ripetuto più volte, il download locale è la scelta più diretta.  
Se il disco non basta, o se stai solo facendo prove rapide, la lettura in streaming è più adatta.

#### Modalità download \{#下载模式}

```python
from lerobot.datasets.lerobot_dataset import LeRobotDataset

dataset = LeRobotDataset("lerobot/svla_so101_pickplace")
sample = dataset[100]
```

#### Modalità streaming \{#流式模式}

```python
from lerobot.datasets.streaming_dataset import StreamingLeRobotDataset

streaming_dataset = StreamingLeRobotDataset(
    "lerobot/svla_so101_pickplace",
    delta_timestamps=delta_timestamps
)

sample = streaming_dataset[100]
```

Il valore della lettura in streaming sta in tre punti:

- Risparmia spazio di archiviazione locale
- Permette di cambiare e sperimentare rapidamente tra dataset diversi
- È adatta all'addestramento in cloud

A condizione che la connessione di rete sia sufficientemente stabile.

### Collegamento a PyTorch DataLoader \{#接入-pytorch-dataloader}

Quando inizia l'addestramento vero e proprio, la modalità più comune resta il collegamento a `torch.utils.data.DataLoader`:

```python
import torch
from torch.utils.data import DataLoader

dataloader = DataLoader(
    dataset,
    batch_size=16,
    shuffle=True,
    num_workers=4
)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

for batch in dataloader:
    observations = batch["observation.state"].to(device)
    actions = batch["action"].to(device)
    images = batch["observation.images.up"].to(device)

    # loss = model(observations, images, actions)
    # loss.backward()
    # optimizer.step()
```

Questo codice di per sé non è complesso, ma dietro le quinte nasconde molta complessità ingegneristica:

- Sincronizzazione multimodale
- Estrazione delle finestre temporali
- Allineamento tra video e stato
- Caricamento di dati su larga scala

Proprio per questo il significato di LeRobotDataset non è «saper leggere i dati», bensì «ridurre la gestione dei dati robotici da lavoro ingegneristico pesante a flusso standard».

## Quadro d'insieme della robotica classica \{#经典机器人学的总体图景}

Dopo aver compreso dati e strumenti, per capire fino in fondo perché stia emergendo l'apprendimento robotico occorre tornare alla robotica classica stessa.

I metodi per generare il movimento di un robot si possono dividere approssimativamente in tre famiglie:

- **Metodi espliciti (basati su dinamica e modelli)**
- **Metodi impliciti (basati sull'apprendimento)**
- **Metodi ibridi**

<Figure
  caption="I metodi di generazione del movimento robotico possono essere visti come uno spettro continuo dai modelli espliciti all'apprendimento implicito, con ampie soluzioni ibride nel mezzo."
  width={720}>

![I metodi di generazione del movimento robotico possono essere visti come uno spettro continuo dai modelli espliciti all'apprendimento implicito, con ampie soluzioni ibride nel mezzo.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-approaches.webp)

</Figure>

### Metodi espliciti \{#显式方法}

I metodi espliciti si affidano a modelli fisici, equazioni di controllo e vincoli scritti dall'uomo. Danno in genere il meglio in scenari dove:

- L'ambiente è controllabile
- Il modello è sufficientemente accurato
- La struttura del compito è stabile
- I requisiti di sicurezza e interpretabilità sono elevati

Controllo classico, PID, MPC e ottimizzazione di traiettoria appartengono tutti a questa famiglia.

### Metodi impliciti \{#隐式方法}

I metodi impliciti non tentano di scrivere a mano tutte le leggi del sistema, ma lasciano che il modello apprenda direttamente i pattern dai dati. Risultano più attraenti quando:

- L'ambiente è complesso e difficile da modellare
- Gli ingressi sono ad alta dimensionalità e multimodali
- Si desidera trasferire capacità tra compiti diversi
- La scala dei dati è sufficiente a sostenere l'addestramento

Apprendimento per rinforzo, apprendimento per imitazione e politiche basate su reti neurali rientrano in questa direzione.

### Metodi ibridi \{#混合方法}

Molti dei sistemi più promettenti non sono «tutto classico» né «tutto apprendimento», ma combinano entrambi gli approcci:

- Usano la teoria del controllo per fornire garanzie e vincoli di sicurezza
- Usano i modelli appresi per garantire capacità percettiva e generalizzazione della politica

Studiare la robotica classica non serve quindi a tornare indietro, ma a saper progettare in futuro sistemi ibridi migliori.

## Tipi di movimento robotico \{#机器人运动的类型}

Dal punto di vista del compito, la maggior parte dei problemi robotici può essere ricondotta a una di tre categorie:

<Figure
  caption="Dai bracci robotici da tavolo ai quadrupedi, ai robot su ruote e agli umanoidi, piattaforme diverse si prestano naturalmente a tipi diversi di compiti motori."
  width={720}>

![Dai bracci robotici da tavolo ai quadrupedi, ai robot su ruote e agli umanoidi, piattaforme diverse si prestano naturalmente a tipi diversi di compiti motori.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-platforms.webp)

</Figure>

### 1. Manipolazione (Manipulation) \{#1-manipulation操作}

Il robot modifica l'ambiente circostante mentre la propria base resta relativamente fissa. Compiti tipici:

- Afferrare
- Posare
- Assemblare
- Usare utensili

La piattaforma tipica è il braccio robotico.

### 2. Locomozione (Locomotion) \{#2-locomotion移动}

Il robot modifica la propria posizione nello spazio. Compiti tipici:

- Navigazione su ruote
- Guida autonoma
- Camminata bipede o quadrupede

Le piattaforme tipiche sono basi mobili, robot con zampe e veicoli a guida autonoma.

### 3. Manipolazione mobile (Mobile Manipulation) \{#3-mobile-manipulation移动操作}

Il robot sposta sé stesso e contemporaneamente manipola l'ambiente. Richiede di coordinare insieme base mobile e meccanismo di manipolazione, rendendo il problema nettamente più difficile.

### Una regola rapida per distinguerli \{#一个快速判断法}

Chiediti: **che cosa cambia principalmente?**

- Cambia il mondo esterno: somiglia a Manipolazione
- Cambia la posizione del robot: somiglia a Locomozione
- Cambiano entrambi in forte accoppiamento: è quasi certamente Manipolazione mobile

Questa tassonomia non serve solo a dare un nome ai compiti, ma influenza direttamente:

- Quali modalità di osservazione registrare
- Quale spazio delle azioni prevedere
- Come valutare la politica

<Figure
  caption="Piattaforme a basso costo come SO-100 stanno abbassando la soglia d'ingresso nell'apprendimento robotico, permettendo a molte più persone di fare pratica diretta."
  width={420}>

![Piattaforme a basso costo come SO-100 stanno abbassando la soglia d'ingresso nell'apprendimento robotico, permettendo a molte più persone di fare pratica diretta.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-cost-accessibility.webp)

</Figure>

## Capire la cinematica da un manipolatore planare \{#从平面机械臂理解运动学}

Entriamo ora nello strato più fondamentale e cruciale della robotica classica: la cinematica.

Per evitare di impantanarci subito in geometrie meccaniche tridimensionali complesse, prendiamo una versione semplificata di SO-100 e riduciamola a un manipolatore planare 2D a 2 gradi di libertà.

<Figure
  caption="Semplificare un braccio robotico reale in un modello planare bidimensionale è il modo più comune ed efficace per introdurre la cinematica."
  width={640}>

![Semplificare un braccio robotico reale in un modello planare bidimensionale è il modo più comune ed efficace per introdurre la cinematica.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-so100-to-planar-manipulator.webp)

</Figure>

Supponiamo che questo robot semplificato abbia:

- Due angoli articolari: θ₁, θ₂
- Due aste rigide di uguale lunghezza: entrambe lunghe `l`
- Configurazione: `q = [θ₁, θ₂]`

### Cinematica diretta (FK) \{#正向运动学-fk}

La cinematica diretta (FK) risponde a questa domanda:

> Dati gli angoli dei giunti, dove si trova l'effettore finale?

In questo esempio bidimensionale:

$$p(q) = \begin{pmatrix} l \cos(\theta_1) + l \cos(\theta_1 + \theta_2) \\ l \sin(\theta_1) + l \sin(\theta_1 + \theta_2) \end{pmatrix}$$

Questa formula non è altro che la somma testa-coda dei due vettori corrispondenti alle aste.  
La caratteristica della cinematica diretta è di norma: **direzione univoca e calcolo diretto.**

### Cinematica inversa (IK) \{#逆向运动学-ik}

La cinematica inversa (IK) risponde invece alla domanda opposta:

> Data una posizione bersaglio dell'effettore finale, come vanno configurati i giunti?

Si tratta cioè di risolvere:

$$p(q) = p^*$$

Nel caso più generale, l'IK viene formulata come un problema di ottimizzazione:

$$\min_{q \in \mathcal{Q}} \|p(q) - p^*\|_2^2$$

### Perché l'IK diventa subito difficile \{#为什么-ik-很快就会变难}

Perfino con soli due gradi di libertà, l'IK incontra già tutte queste difficoltà:

- La stessa posizione dell'effettore finale può ammettere più configurazioni articolari
- Le equazioni sono non lineari
- I giunti hanno limiti meccanici di corsa
- Nell'ambiente possono esserci ostacoli
- Alcuni punti bersaglio possono addirittura essere irraggiungibili

La differenza tra FK e IK si può quindi riassumere in una frase:

- **La FK assomiglia a una valutazione diretta**
- **L'IK assomiglia a una ricerca vincolata**

Appena si passa a scenari robotici reali, la complessità dell'IK cresce rapidamente.

<figure className="doc-figure">
  <div className="doc-figure-grid doc-figure-grid--3">

![Manipolatore planare in movimento libero](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-free.webp)

![Manipolatore planare con vincolo del suolo](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor.webp)

![Manipolatore planare con vincolo di ostacoli](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor-shelf.webp)

  </div>
  <figcaption>Lo stesso manipolatore, non appena si aggiungono suolo, ostacoli e limiti articolari, vede restringersi e complicarsi drasticamente lo spazio delle soluzioni ammissibili per l'IK.</figcaption>
</figure>

## Dalla cinematica al controllo \{#从运动学走向控制}

Se risolvere direttamente l'IK in posizione è troppo arduo, un'idea naturale è non cercare subito le posizioni, ma ragionare prima sulle **velocità**.

Si entra così nella cinematica differenziale.

### Il ruolo dello Jacobiano \{#jacobian-的作用}

Sia `J(q)` la matrice Jacobiana della cinematica diretta rispetto alla configurazione; allora vale:

$$\dot{p} = J(q)\dot{q}$$

Ciò significa che:

- Le velocità articolari `\dot{q}` determinano la velocità dell'effettore finale `\dot{p}`
- Possiamo avvicinarci gradualmente al bersaglio controllando le velocità, senza dover risolvere in un solo colpo l'intera configurazione di posizione

### Cinematica inversa differenziale \{#微分逆运动学}

Quando è assegnata una velocità desiderata dell'effettore finale `\dot{p}^*`, una soluzione comune è:

$$\dot{q} = J(q)^+ \dot{p}^*$$

dove `J(q)^+` è la pseudo-inversa di Moore-Penrose.

Il senso di questo approccio sta in tre proprietà:

- È più flessibile rispetto alla risoluzione diretta in posizione
- Si presta meglio al controllo continuo
- Si presta facilmente a formare un inseguimento ad anello chiuso

### Perché occorre aggiungere anche la retroazione \{#为什么还要加反馈}

Anche disponendo dello Jacobiano, nel mondo reale permangono sempre:

- Errori di modellazione
- Rumore dei sensori
- Disturbi da contatto
- Ostacoli dinamici

Un puro controllo ad anello aperto di solito non basta, quindi occorre aggiungere un termine di retroazione. Una forma tipica è:

$$\dot{q} = J(q)^+(\dot{p}^* + k_p \Delta p)$$

dove:

- `\Delta p = p^* - p(q)` è l'errore di posizione
- `k_p` è il guadagno proporzionale

In pratica, il controllore avanza lungo la direzione del bersaglio e allo stesso tempo corregge continuamente la rotta in base all'errore istantaneo nel controllo ad anello chiuso con retroazione.

<Figure
  caption="Quando nella scena compaiono ostacoli dinamici, il solo controllo ad anello aperto non basta più: è indispensabile una retroazione continua per correggere l'errore."
  width={720}>

![Quando nella scena compaiono ostacoli dinamici, il solo controllo ad anello aperto non basta più: è indispensabile una retroazione continua per correggere l'errore.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-planar-manipulator-floor-box.webp)

</Figure>

### Perché questo approccio funziona bene in ingegneria \{#这类方法为什么在工程上有效}

Perché scompone il problema del controllo in blocchi più maneggevoli:

- La relazione geometrica è espressa da FK e Jacobiano
- L'azione istantanea è espressa dal controllo in velocità
- La stabilità è rafforzata dal controllo in retroazione

Ecco perché la robotica classica funziona con tanta affidabilità da decenni negli ambienti industriali strutturati.

## Perché i metodi classici incontrano colli di bottiglia \{#为什么经典方法会遇到瓶颈}

Se i metodi classici permettono già di costruire moltissimi sistemi robotici, perché spostarsi verso l'apprendimento?

Perché, non appena il compito entra in ambienti reali, complessi e aperti, i metodi classici manifestano progressivamente quattro classi di colli di bottiglia fondamentali.

<Figure
  caption="Integrazione, scalabilità, modellazione e sfruttamento dei dati sono le quattro direzioni in cui i metodi robotici classici si bloccano più facilmente nel mondo reale."
  width={720}>

![Integrazione, scalabilità, modellazione e sfruttamento dei dati sono le quattro direzioni in cui i metodi robotici classici si bloccano più facilmente nel mondo reale.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/ch2-classical-limitations.webp)

</Figure>

### 1. Sfide di integrazione \{#1-集成挑战}

Un sistema robotico classico è spesso una pila sequenziale di moduli:

```text
Percezione → Stima dello stato → Pianificazione → Controllo → Esecuzione
```

Ciascun modulo può essere progettato molto bene singolarmente, ma quando li si collega emergono i problemi:

- Le interfacce tra moduli sono rigide e costose da modificare
- Gli errori a monte si propagano e si amplificano a valle
- Il cedimento di un singolo modulo locale può compromettere l'intero comportamento

### 2. Scalabilità limitata \{#2-扩展性有限}

I metodi classici lavorano al meglio su rappresentazioni compatte dello stato progettate a mano.  
Davanti agli ingressi ad alta dimensionalità tipici dei robot reali, però, vanno rapidamente in affanno:

- Immagini RGB
- Mappe di profondità
- Tatto
- Audio
- Condizionamento linguistico

Quando si sommano multimodalità, molteplicità di compiti e morfologie diverse, il costo di progettazione manuale esplode.

### 3. Limiti di modellazione \{#3-建模局限}

Le situazioni più difficili nel mondo fisico coincidono proprio con ciò che è arduo modellare analiticamente:

- Contatto
- Attrito
- Cedevolezza
- Oggetti deformabili
- Ambienti dinamici

E i robot devono interagire frontalmente proprio con questi fenomeni.

### 4. Opportunità dei dati sprecata \{#4-数据趋势被浪费}

Uno dei cambiamenti più importanti oggi in robotica è la crescita rapida dei dataset aperti.  
Se un metodo non è progettato per sfruttare i dati, finisce per rinunciare alla risorsa nuova più potente di questa fase storica.

Il problema dei metodi classici non è dunque che «non servano a nulla», bensì che:

> In un mondo aperto e complesso diventano sempre più difficili da estendere affidandosi soltanto alla modellazione manuale.

## Perché stanno emergendo i metodi basati sull'apprendimento \{#为什么基于学习的方法会兴起}

Mettendo in fila i colli di bottiglia appena visti, i metodi basati sull'apprendimento non appaiono come una «moda passeggera», ma come una risposta strutturalmente naturale.

<Figure
  caption="La differenza tra la pipeline modulare tradizionale e i percorsi appresi dalla percezione all'azione costituisce il cuore di questo cambio di paradigma."
  width={720}>

![La differenza tra la pipeline modulare tradizionale e i percorsi appresi dalla percezione all'azione costituisce il cuore di questo cambio di paradigma.](@site/docs/practices/robot-arm/data-collection/lerobot-course/figs/classical-vs-robot-learning.webp)

</Figure>

### Vantaggi diretti dei metodi basati sull'apprendimento \{#学习方法带来的直接优势}

#### 1. Percezione e controllo possono accoppiarsi più strettamente \{#1-感知与控制可以更紧地耦合}

I modelli appresi possono partire direttamente dai segnali grezzi dei sensori per produrre azioni o rappresentazioni di politica, senza dipendere rigidamente da moduli intermedi progettati a mano.

#### 2. Più facile elaborare ingressi multimodali ad alta dimensione \{#2-更容易处理高维多模态输入}

Le reti neurali gestiscono in modo naturale immagini, linguaggio, tatto e altri ingressi complessi: un vantaggio decisivo in robotica.

#### 3. Più opportunità di generalizzare tra compiti e robot \{#3-更有机会跨任务跨机器人泛化}

Se dati e rappresentazioni sono progettati bene, un singolo modello può condividere conoscenze tra più compiti o tra piattaforme robotiche differenti.

#### 4. Le prestazioni possono continuare a scalare con dati e calcolo \{#4-性能可以随着数据和算力继续扩大}

I progressi dei metodi classici richiedono spesso che gli esperti raffinino manualmente i modelli fisici; i metodi appresi possono invece continuare a scalare lungo la direttrice «più dati + modelli più grandi + più calcolo».

### Ma questo non significa che i metodi classici siano superati \{#但这不是经典已死}

Va sottolineato con chiarezza che il corso non sostiene affatto che «i metodi tradizionali siano tutti sbagliati».  
La conclusione più accurata è:

- I metodi classici forniscono le basi matematiche e di controllo indispensabili
- I metodi basati sull'apprendimento portano nuove capacità per gestire complessità e scala
- I sistemi davvero efficaci saranno molto probabilmente una combinazione dei due

Ciò che questo corso vuole costruire non è una tifoseria metodologica, ma capacità di giudizio ingegneristico:

**quali problemi si adattano ai metodi classici, quali richiedono l'apprendimento e dove conviene costruire sistemi ibridi.**

## Come proseguire lo studio \{#下一步应该怎么学}

Sebbene le unità successive del corso ufficiale non siano ancora state pubblicate in testo completo, dai contenuti attuali si intravede già chiaramente la direzione del seguito.

### 1. Apprendimento per rinforzo \{#1-强化学习}

Approfondirai in particolare:

- Come progettare le funzioni di ricompensa
- Come l'apprendimento per tentativi ed errori migliora la politica
- Perché l'efficienza campionaria è il nodo centrale dell'RL in robotica

### 2. Apprendimento per imitazione \{#2-模仿学习}

Approfondirai in particolare:

- Come apprendere politiche dalle dimostrazioni umane
- Perché la clonazione comportamentale è uno dei percorsi più pratici per iniziare in robotica
- Perché lo shift di distribuzione (distribution shift) è un problema cruciale al deployment

### 3. Modelli fondazionali e robot generalisti \{#3-基础模型与通用机器人}

Approfondirai in particolare:

- Come l'apprendimento multi-compito condivide la conoscenza
- Come le politiche condizionate dal linguaggio permettono al robot di capire le istruzioni
- Perché grandi modelli e grandi dati stanno spostando progressivamente i confini dei sistemi robotici

### Il primo progetto migliore da fare adesso \{#现在最适合做的第一个项目}

Se sei pronto a passare dalla teoria alla pratica, un ottimo punto di partenza è:

**Costruire un piccolo compito di presa e deposito (pick-and-place) con apprendimento per imitazione usando LeRobotDataset.**

I suoi vantaggi sono chiari:

- Ciclo completo: puoi percorrere dati, addestramento e valutazione dall'inizio alla fine
- Non devi progettare manualmente una funzione di ricompensa
- Non sei obbligato a costruire prima un simulatore completo
- Ti aiuta a maturare subito un'intuizione completa del flusso di lavoro «dai dati all'azione»

Quando vorrai portare questo approccio su un braccio robotico fisico da tavolo, puoi proseguire direttamente con il [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (seguendo passo dopo passo isolamento elettrico, binding seriale `udev`, inizializzazione ID dei servomotori, calibrazione leader-follower, blocco esposizione V4L2, controllo qualità in cinque passi alla registrazione, replay e pre-verifica ACT / SmolVLA), affiancandolo a [Imitation learning in pratica: data flywheel embodied e benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder) per impostare un Group Split riproducibile e un protocollo di valutazione strutturato.

## Autoverifica di apprendimento \{#学习自测}

Le domande seguenti servono per metterti alla prova dopo aver letto l'intera dispensa. Non sono quesiti mnemonici, ma verifiche sulla comprensione strutturale dei concetti:

1. In che cosa si differenzia davvero l'apprendimento robotico dal tradizionale approccio «scrivere a mano il controllore»?
2. Perché i dati robotici non possono semplicemente riutilizzare i formati della classificazione di immagini?
3. Qual è la differenza principale tra LeRobot e un normale repository di codice robotico?
4. Perché `delta_timestamps` è così importante per l'apprendimento robotico?
5. Perché la cinematica diretta (FK) è di solito molto più semplice della cinematica inversa (IK)?
6. Che ruolo svolge lo Jacobiano nella cinematica differenziale?
7. Perché la retroazione ad anello chiuso è necessaria nel controllo su robot reali?
8. Quali sono le quattro classi principali di colli di bottiglia della robotica classica nel mondo reale?
9. Perché la crescita dei dataset robotici aperti favorisce naturalmente l'ascesa dei metodi basati sull'apprendimento?
10. Perché i sistemi più promettenti del futuro non saranno probabilmente né puramente classici né puramente appresi, ma sistemi ibridi?

Se riesci a rispondere con fluidità a queste domande senza guardare il testo, significa che hai davvero assimilato l'ossatura concettuale di questa parte del corso.

## Risorse di approfondimento \{#延伸资源}

Per continuare ad approfondire, conviene partire da queste risorse:

- [Documentazione ufficiale LeRobot](https://huggingface.co/docs/lerobot)
- [Repository GitHub LeRobot](https://github.com/huggingface/lerobot)
- [Robot Learning Tutorial](https://huggingface.co/spaces/lerobot/robot-learning-tutorial)
- [Discussioni della community Robotics Course](https://huggingface.co/spaces/robotics-course/README/discussions)

Se preferisci rafforzare le basi di robotica classica:

- [Modern Robotics](http://hades.mech.northwestern.edu/index.php/Modern_Robotics)
- [Feedback Systems](http://www.cds.caltech.edu/~murray/amwiki/index.php/Main_Page)

Se preferisci approfondire i metodi basati sull'apprendimento, puoi partire dai lavori rappresentativi citati nel corso:

- [RT-1](https://huggingface.co/papers/2212.06817)
- [RT-2](https://huggingface.co/papers/2307.15818)
- [Diffusion Policy](https://huggingface.co/papers/2303.04137)
- [Open X-Embodiment](https://huggingface.co/papers/2310.08864)
