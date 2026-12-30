---
title: "Generazione automatica di traiettorie e benchmark domestici a lungo orizzonte: MimicGen, DexMimicGen e BEHAVIOR-1K"
sidebar_position: 7
displayed_sidebar: practicesRobotArmSidebar
toc_max_heading_level: 3
description: "Collegare l'espansione procedurale da poche dimostrazioni umane alla valutazione in simulazione domestica multifisica a lungo orizzonte: analisi approfondita di MimicGen (trasformazione rigida SE(3) e insidie del raccordo per interpolazione), DexMimicGen (vincoli paralleli asincroni, di coordinamento e sequenziali bimanuali e rischi di auto-collisione) e BEHAVIOR-1K (OmniGibson, logica del primo ordine BDDL, Object States e protocolli Challenge), con matrice di complementarietà rispetto ai benchmark del sito, scheletro concettuale per l'audit di qualità offline su sola CPU, confini di esecuzione su cluster GPU e tabella vuota da compilare dopo misura."
---

# Generazione automatica di traiettorie e benchmark domestici a lungo orizzonte: MimicGen, DexMimicGen e BEHAVIOR-1K

Nel precedente capitolo [Imitation learning in pratica: data flywheel embodied e benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder) abbiamo definito lo storage standardizzato (`LeRobotDataset`), le ricette di co-addestramento a tre livelli e la base di valutazione anti-saturazione; nel [Capitolo 16 VLA: Trasferimento da video umani in prima persona e dati reali su larghissima scala](/docs/foundations/vla/human-video-and-cross-embodiment-data) abbiamo anche analizzato il tetto di scalabilità della teleoperazione pura, vincolata dal tempo fisico reale. Tuttavia, tra «partire con 50 teleoperazioni da tavolo» e arrivare alla «manipolazione domestica generalista cross-scena, a lungo orizzonte e multifisica» manca ancora un anello decisivo: **come sintetizzare a basso costo grandi volumi di traiettorie fisicamente valide a partire da poche dimostrazioni umane seme, e come valutarle in modo onesto su un benchmark a lungo orizzonte realmente vicino alla complessità fisica della casa?**

Questo capitolo sviluppa una filiera completa e complementare:

- **Espansione procedurale per braccio singolo e manipolazione generale**: **MimicGen** (segmentazione e riancoraggio di traiettorie mediante trasformazione dei sottocompiti centrata sull'oggetto in $\mathrm{SE}(3)$);
- **Espansione procedurale per manipolazione destra bimanuale**: **DexMimicGen** (orchestrazione di sottocompiti paralleli asincroni, di coordinamento sincronizzati e con vincoli di ordinamento sequenziali per bracci doppi e mani multi-dito);
- **Valutazione in simulazione domestica multifisica a lungo orizzonte**: **BEHAVIOR-1K** e stack di simulazione **OmniGibson** (corpi rigidi, corpi deformabili, fluidi, obiettivi in logica del primo ordine `BDDL` e stati semantico-fisici degli oggetti `Object States`).

:::note[Perimetro delle evidenze e divieto di invenzioni]
Questo capitolo rispetta rigorosamente le seguenti regole sulle fonti:

1. **Fatti di prima mano da articoli e repository**: dimensioni dei compiti, meccanismi architetturali e licenze di MimicGen (`arXiv:2310.17596`, CoRL 2023), DexMimicGen (`arXiv:2410.24185`, ICRA 2025) e BEHAVIOR-1K (versione preliminare CoRL 2022 / versione estesa `arXiv:2403.09227` del 2024) sono stati verificati direttamente sui rispettivi abstract arXiv di prima mano, sulle pagine di progetto e sui repository GitHub ufficiali. I numeri relativi a quantità di dimostrazioni sorgente e volumi sintetici nel testo sono indicati esplicitamente come **valori di contesto pubblici dichiarati negli abstract degli articoli, non risultati riprodotti in questo repository**.
2. **Vincolo di zero invenzioni**: questo capitolo **non riporta, non estrapola e non inventa** tassi di successo per singolo compito, punteggi di classifica tra modelli, rapporti di espansione non verificati, throughput in fotogrammi al secondo né stime di memoria VRAM che non siano stati misurati direttamente in questo repository.
3. **Confini tra documentazione e sola CPU**: questo documento è una guida tecnica e una specifica di audit di qualità; lo scheletro Python al §7.1 è un **codice concettuale di riferimento** (non una pipeline di produzione già eseguita su dataset reali in questo repository), mentre il §7.3 fornisce una tabella vuota da compilare dopo misura sul campo, senza alcun valore stimato precompilato.
:::

---

## 1. Perché servono l'espansione procedurale e i benchmark domestici a lungo orizzonte \{#why-automation-and-long-horizon}

La teleoperazione umana pura è insostituibile nelle fasi iniziali di un progetto (per chiudere il ciclo minimo e ottenere dimostrazioni seme ad alto rapporto segnale/rumore), ma non appena si entra nella fase di **espansione della copertura di posa, generalizzazione su più oggetti e moltiplicazione dei dati coordinati bimanuali**, incontra immediatamente tre barriere:

1. **Il tempo fisico non è accelerabile**: 1 ora di teleoperazione su robot reale produce al massimo circa 1 ora di traiettorie grezze (e ancora meno al netto di ripristini, fallimenti e pause); sulle piattaforme bimanuali o con mani destre il carico cognitivo dell'operatore è più elevato e il throughput di raccolta cala ulteriormente.
2. **Copertura spaziale fortemente sparsa**: le dimostrazioni umane tendono a concentrarsi in poche zone comode del tavolo e su disposizioni iniziali ricorrenti, faticando a campionare in modo fitto gli angoli dello spazio di lavoro, grandi rotazioni di orientamento e combinazioni eterogenee di distrattori; appena la politica devia leggermente ad anello chiuso, scivola in stati mai visti (covariate shift).
3. **I benchmark rigidi a orizzonte breve nascondono i veri colli di bottiglia**: compiti rigidi brevi da tavolo come «afferra il cubo e mettilo nella ciotola» tendono ormai alla saturazione in distribuzione, mascherando le vere sfide domestiche quali **navigazione tra stanze, apertura di sportelli per prelevare oggetti, versamento di liquidi, riscaldamento e cottura, strofinamento con assorbimento, manipolazione di tessuti morbidi e raccordo continuo tra sottocompiti a lungo orizzonte**.

Per questo l'ingegneria moderna dei dati in simulazione collega i due estremi in un ciclo chiuso complementare:

- **Lato espansione a monte** (MimicGen / DexMimicGen): amplifica la **densità di copertura spaziale e di layout** partendo da poche dimostrazioni umane di alta qualità, fornendo in simulazione a costo controllato un volume maggiore di traiettorie validate fisicamente;
- **Lato valutazione a valle** (BEHAVIOR-1K / OmniGibson): mette alla prova la politica su un benchmark **a lungo orizzonte, multifisico e verificabile tramite logica del primo ordine** vicino alle attività umane quotidiane, accertando se il modello comprende davvero gli stati ed esegue sequenze prolungate invece di memorizzare brevi traiettorie pixel su un unico tavolo.

---

## 2. Pipeline di espansione procedurale dei dati, filtraggio e validazione \{#augmentation-pipeline}

Trasformare il «raccogli una volta a mano e moltiplica via script» in una fabbrica dati verificabile richiede di inserire obbligatoriamente tre varchi tra la **generazione espansa** e l'**archiviazione per l'addestramento**: **verifica fisica in simulazione + audit offline su sola CPU + split per gruppi contro il data leakage**:

```mermaid
flowchart LR
    SEED["Poche dimostrazioni umane seme · source_demo_id"] --> SEG["Segmentazione sottocompiti centrata sull'oggetto · oggetto di riferimento e segnale di terminazione"]
    SEG --> MODE{"Braccio singolo o bimanuale?"}
    MODE -->|"Braccio singolo / sequenziale · MimicGen"| WARP["Trasformazione rigida SE(3) + raccordo per interpolazione tra segmenti"]
    MODE -->|"Bimanuale / mano destra · DexMimicGen"| SCHED["Orchestrazione 3 classi · Parallel / Coordination / Sequential"]
    WARP --> SIM["Rollout parallelo in simulazione GPU · verifica fisica e successo compito"]
    SCHED --> SIM
    SIM --> AUDIT["Audit qualità offline su sola CPU · Schema / limiti e salti / distanza / frame bloccati"]
    AUDIT -->|"Anomalia segnalata e registrata"| QUAR["Quarantena · nessun troncamento silenzioso · log cause fallimento"]
    AUDIT -->|"Controllo superato"| SPLIT["Split per gruppi contro il data leakage · per source_demo_id / scena / oggetto"]
    SPLIT --> STORE["Archiviazione unificata · LeRobotDataset / pool train e hold-out"]
    STORE --> EVAL["Valutazione domestica lungo orizzonte · BEHAVIOR-1K / OmniGibson / BDDL"]
    EVAL -.->|"Stati iniziali falliti verso Failure Bank"| SEED
```

Due principi ingegneristici di questa pipeline vengono spesso trascurati:

1. **Mai scartare o troncare silenziosamente i campioni falliti**: la quota di fallimenti nei rollout simulati e le segnalazioni dell'audit su CPU costituiscono evidenze diagnostiche dirette per individuare collisioni lungo l'interpolazione, singolarità IK, auto-collisioni o stalli temporali; vanno registrati integralmente con i codici di errore, anziché conservare solo il «bel sottoinsieme riuscito».
2. **La genealogia dell'espansione deve guidare la partizione anti-leakage**: se 500 traiettorie sintetiche derivano dalla stessa dimostrazione umana sorgente `source_demo_id`, condividono direzione di presa, ritmo e stile d'azione simili; nella suddivisione tra training, validazione e test l'intero gruppo genealogico deve restare bloccato sullo stesso lato, altrimenti le metriche di valutazione vengono artificialmente gonfiate.

---

## 3. MimicGen: espansione di traiettorie centrata sull'oggetto in SE(3) \{#mimicgen}

**MimicGen** (Mandlekar et al., CoRL 2023, [`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596), pagina di progetto [mimicgen.github.io](https://mimicgen.github.io/), repository ufficiale [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen)) è uno dei sistemi più rappresentativi per la generazione automatica di traiettorie nell'apprendimento per imitazione robotico.

> **Scala pubblica dell'articolo e perimetro delle licenze**: secondo l'abstract originale e la documentazione del repository ufficiale (**valori di contesto riportati dall'articolo, non riprodotti in questo repository**), partendo da un piccolo insieme di dimostrazioni umane (l'abstract riporta circa `200` dimostrazioni umane distribuite su più compiti), MimicGen ha generato automaticamente oltre `50.000` traiettorie dimostrative diversificate su `18` compiti in simulazione e su robot reale ricchi di contatti, a lungo orizzonte e ad alta precisione. Il repository ufficiale adotta **licenze separate** per codice e dati: il codice è rilasciato sotto **NVIDIA Source Code License**, mentre i dataset pubblici sono rilasciati sotto **CC-BY 4.0**.

### 3.1 Segmentazione dei sottocompiti e associazione alle dimostrazioni sorgente \{#mimicgen-subtask-segmentation}

L'intuizione chiave di MimicGen è che la maggior parte dei compiti di manipolazione da tavolo non è una traiettoria monolitica indivisibile, bensì una sequenza di sottocompiti **centrati sull'oggetto** (object-centric) — ad esempio «afferra il sacchetto di chicchi di caffè», «spostalo sopra il macinino e versa», «porta la tazzina sotto l'erogatore».

La pipeline prepara dunque ciascuna dimostrazione umana sorgente (source human demonstration) in due passi:

1. **Segmentazione dei sottocompiti (Subtask Segmentation)**: in base alla struttura del compito, ogni dimostrazione sorgente viene suddivisa in una sequenza ordinata di segmenti $s_1, s_2, \dots, s_M$, associando a ciascun sottocompito un **segnale di terminazione** (termination signal, ad esempio pinza chiusa con oggetto sollevato oppure distanza relativa tra due oggetti sotto soglia).
2. **Associazione al sistema di riferimento dell'oggetto (Object Frame Binding)**: per ogni sottocompito si designa un unico oggetto di riferimento $o_i$ (ad es. la «tazza» durante la fase di presa, oppure la «base di destinazione» nella fase di inserimento), registrando in simulazione all'inizio del segmento nella dimostrazione sorgente la posa rigida dell'oggetto rispetto al sistema mondo $\{W\}$, ${}^{W}\mathbf{T}_{o_i} \in \mathrm{SE}(3)$, e la traiettoria sorgente dell'effettore finale ${}^{W}\mathbf{T}_{e,\text{src}}(t) \in \mathrm{SE}(3)$ per $t \in [t_i^{\text{start}}, t_i^{\text{end}}]$.

Quando viene inizializzata una nuova scena, MimicGen seleziona un segmento adatto dal pool sorgente, legge la posa corrente dell'oggetto di riferimento nella nuova scena ${}^{W}\mathbf{T}_{o_i'} \in \mathrm{SE}(3)$, riancora l'intera traiettoria sorgente dell'effettore nel nuovo sistema locale dell'oggetto ed **esegue realmente il tracciamento ad anello chiuso con il controller in simulazione, verificando il successo del compito**: solo i rollout che soddisfano il criterio di successo vengono ammessi nel dataset.

### 3.2 Equazione di trasformazione rigida SE(3) e definizione dimensionale \{#mimicgen-se3-warping}

Imponendo che resti invariata la **posa rigida relativa tra effettore finale e oggetto di riferimento**, cioè ${}^{o_i'}\mathbf{T}_{e,\text{new}}(t) = {}^{o_i}\mathbf{T}_{e,\text{src}}(t) = \bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)$, dove $\{o_i'\}$ indica il sistema locale dell'oggetto di riferimento nella nuova scena, si ottiene la trasformazione della traiettoria target dell'effettore nel sistema mondo $\{W\}$ della nuova scena:

$$
\begin{equation}\label{eq:mimicgen-se3-warp}
{}^{W}\mathbf{T}_{e,\text{new}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,\bigl({}^{W}\mathbf{T}_{o_i}\bigr)^{-1}\,{}^{W}\mathbf{T}_{e,\text{src}}(t)
= {}^{W}\mathbf{T}_{o_i'}\,{}^{o_i}\mathbf{T}_{e,\text{src}}(t)
\end{equation}
$$

Espandendo la matrice omogenea $\mathbf{T} = \begin{bmatrix}\mathbf{R} & \mathbf{p} \\ \mathbf{0}^\top & 1\end{bmatrix}$, le componenti di rotazione e traslazione risultano:

- **Componente rotazionale**: $\mathbf{R}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \mathbf{R}_{e,\text{src}}(t)$;
- **Componente traslazionale**: $\mathbf{p}_{e,\text{new}}(t) = \mathbf{R}_{o_i'}\mathbf{R}_{o_i}^\top \bigl(\mathbf{p}_{e,\text{src}}(t) - \mathbf{p}_{o_i}\bigr) + \mathbf{p}_{o_i'}$.

Dimensioni e significato fisico dei simboli nell'equazione $\eqref{eq:mimicgen-se3-warp}$:

| Simbolo | Dimensione / Gruppo | Significato fisico |
| :--- | :--- | :--- |
| ${}^{W}\mathbf{T}_{o_i},\, {}^{W}\mathbf{T}_{o_i'}$ | $\mathrm{SE}(3)$ (traslazione in `m`) | Pose omogenee nel sistema mondo $\{W\}$ dell'oggetto di riferimento del sottocompito $i$ nella dimostrazione sorgente e nella nuova scena |
| ${}^{W}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$ (traslazione in `m`) | Posa mondo all'istante $t$ dell'effettore finale (TCP) nella dimostrazione sorgente |
| ${}^{o_i}\mathbf{T}_{e,\text{src}}(t)$ | $\mathrm{SE}(3)$ (traslazione in `m`) | Posa relativa dell'effettore finale rispetto al sistema locale dell'oggetto $\{o_i\}$ nella dimostrazione sorgente |
| ${}^{W}\mathbf{T}_{e,\text{new}}(t)$ | $\mathrm{SE}(3)$ (traslazione in `m`) | Posa target trasformata dell'effettore finale nel sistema mondo da inseguire nella nuova scena |
| $\mathbf{R}_{o_i}, \mathbf{R}_{o_i'}, \mathbf{R}_{e,\text{src}}(t)$ | $\mathrm{SO}(3)$ (matrice ortogonale $3\times 3$, adimensionale) | Matrici di rotazione nel sistema mondo dei rispettivi corpi rigidi, con $\mathbf{R}^{-1} = \mathbf{R}^\top$ |
| $\mathbf{p}_{o_i}, \mathbf{p}_{o_i'}, \mathbf{p}_{e,\text{src}}(t)$ | $\mathbb{R}^3$ (`m`) | Vettori posizione tridimensionali delle origini dei corpi nel sistema mondo |

**Ipotesi fisiche implicite** (la violazione di una qualsiasi di esse distorce la trasformazione):

1. **Ipotesi di corpo rigido e invarianza locale**: l'oggetto di riferimento è approssimabile a un corpo rigido la cui geometria e relazione di posa rispetto alla presa non mutano prima del contatto chiave;
2. **Semantica uniforme di TCP e pinza**: scena sorgente e nuova scena impiegano pinze/utensili con geometria e punto di presa coerenti (nel trasferimento tra morfologie diverse occorre ricalibrare spazio raggiungibile e offset dell'estremità);
3. **Assenza di ostacoli non modellati con grandi spostamenti**: la trasformazione allinea un solo oggetto di riferimento corrente e non ripianifica automaticamente attorno alle nuove posizioni di ostacoli circostanti estranei.

### 3.3 Insidie del raccordo per interpolazione lineare e limiti di applicabilità \{#mimicgen-stitching-pitfalls}

Dopo aver applicato l'equazione $\eqref{eq:mimicgen-se3-warp}$ emerge inevitabilmente una **discontinuità tra segmenti**: nella nuova scena, la posa reale raggiunta dall'effettore alla fine del sottocompito precedente ${}^{W}\mathbf{T}_{e,\text{cur}}$ presenta in genere una distanza spaziale significativa rispetto al punto iniziale trasformato del sottocompito successivo ${}^{W}\mathbf{T}_{e,\text{new}}(t_i^{\text{start}})$.

L'approccio base di MimicGen genera i passi di transizione tramite **raccordo per interpolazione lineare** (linear interpolation stitching: interpolazione lineare della posizione + interpolazione dell'orientamento, ad es. SLERP o transizione asse-angolo) per poi agganciarsi alla traiettoria trasformata del sottocompito. In ingegneria vanno tenute sotto controllo sei classi tipiche di insidie:

1. **Collisione lungo la corda rettilinea (Chord Collision)**: l'interpolazione lineare non pianifica l'evitamento ostacoli — se lungo il segmento rettilineo si trovano il bordo di una tazza, un telaio, un divisorio o un oggetto già posizionato, l'effettore spazza in linea retta ribaltando l'oggetto o innescando urti rigidi (cfr. l'intuizione anti-tunneling sul punto medio della corda nella [Sandbox di ottimizzazione a vincoli 2D in stile ReKep](/docs/practices/robot-arm/rekep-constraint-sandbox)).
2. **Ribaltamento del polso e salto di ramo IK**: quando tra oggetto sorgente e nuovo oggetto intercorre un'ampia differenza di rotazione, l'interpolazione lineare dell'assetto o il risolutore di cinematica inversa (IK) sottostante può avvicinarsi a singolarità, provocare rotazioni brusche di $180^\circ$ del polso o superare i limiti articolari.
3. **Disallineamento dinamico e di contatto**: se variano coefficiente d'attrito, massa dell'oggetto o velocità di chiusura della pinza, riprodurre a ciclo aperto il ritmo di presa e rilascio sorgente porta facilmente a «lasciar cadere in anticipo» o a «sfiorare di mezzo centimetro facendo schizzare l'oggetto»; **per questo non bisogna mai saltare l'esecuzione fisica in simulazione e la verifica finale del successo**.
4. **Fallimento su corpi morbidi, fluidi e slittamento**: tessuti, cavi, materiali granulari e liquidi non possiedono un unico sistema locale rigido $\mathrm{SE}(3)$ stabile, quindi applicare direttamente la trasformazione rigida non preserva la coerenza fisica (per i limiti di modellazione dei corpi deformabili vedi il [Capitolo 18 VLA: Frontiere della manipolazione di oggetti deformabili](/docs/foundations/vla/deformable-object-manipulation)).
5. **Fissazione dello stile sorgente e assenza di traiettorie di recupero**: le traiettorie generate sono varianti geometriche delle dimostrazioni umane sorgente, perciò amplificano eventuali cattive abitudini dell'operatore (esitazioni lunghe o deviazioni superflue) e **non sintetizzano automaticamente** comportamenti naturali di recupero come «riaprire e riafferrare dopo una presa storta».
6. **Dipendenza dalla sorgente e leakage in validazione**: pur crescendo molto di numero, la diversità di fondo resta vincolata al numero finito di `source_demo_id` e alle variazioni geometriche degli oggetti di riferimento; occorre abbinare rigorosamente lo [split per gruppi contro il data leakage del §7.1](#cpu-quality-audit) e la valutazione su istanze realmente mai viste.

---

## 4. DexMimicGen: orchestrazione e vincoli dei sottocompiti per manipolazione destra bimanuale \{#dexmimicgen}

Quando l'obiettivo passa dal braccio singolo con pinza parallela ai **sistemi bimanuali e alle mani destre multi-dito** (bimanual dexterous manipulation), l'ipotesi di «coda sequenziale singola» di MimicGen crolla subito: talvolta le due mani devono lavorare in indipendenza per efficienza, talvolta devono sollevare o scambiarsi un oggetto in stretta sincronia e altre volte devono rispettare un ordine causale rigoroso del tipo «prima la mano sinistra blocca il contenitore, poi la mano destra versa».

**DexMimicGen** (Jiang, Xie, Lin et al., ICRA 2025, [`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185), pagina di progetto [dexmimicgen.github.io](https://dexmimicgen.github.io/), repository ufficiale [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen)) estende la generazione automatica di dati proprio a questo scenario bimanuale destro.

> **Scala pubblica dell'articolo e perimetro delle licenze**: secondo l'abstract originale e il repository ufficiale (**valori di contesto riportati dall'articolo, non riprodotti in questo repository**), partendo da `60` dimostrazioni umane sorgente, DexMimicGen ha generato automaticamente oltre `21.000` dimostrazioni simulate su `9` ambienti/compiti diversificati di manipolazione bimanuale destra, mostrando anche il trasferimento dalla simulazione a compiti su robot umanoide reale (come lo smistamento di lattine). Il codice del repository ufficiale è soggetto a **NVIDIA License / NVIDIA Source Code License** e i dataset pubblici associati a **CC-BY 4.0** (prima di usi o ridistribuzioni fare sempre fede al testo integrale del file `LICENSE` al commit fissato).

### 4.1 Tassonomia in tre classi dei sottocompiti bimanuali \{#dexmimicgen-subtask-taxonomy}

Indicando i bracci sinistro e destro con $a \in \{L, R\}$, ciascun braccio viene scomposto nella propria sequenza di sottocompiti $\{s_{a,k}\}$. In base all'intensità dell'accoppiamento tra i due bracci, DexMimicGen distingue tre classi:

| Classe di sottocompito | Accoppiamento tra bracci | Meccanismo di coda e sincronizzazione | Esempi tipici domestici / di manipolazione |
| :--- | :--- | :--- | :--- |
| **Parallel / Asynchronous** (sottocompiti paralleli asincroni) | Basso (ciascun braccio agisce su un bersaglio indipendente) | I due bracci mantengono **code d'azione indipendenti**, trasformando secondo l'equazione $\eqref{eq:mimicgen-se3-warp}$ rispetto al proprio oggetto e avanzando al proprio ritmo senza allineamento forzato frame per frame | Mano sinistra afferra la lattina A mentre la mano destra afferra la lattina B; sgombero o riordino simultaneo di oggetti distinti sul tavolo |
| **Coordination** (sottocompiti di coordinamento sincronizzati) | Altissimo (manipolazione congiunta dello stesso oggetto o cooperazione stretta) | I due bracci avanzano in **sincronia forzata di fase temporale e posa spaziale relativa**, preservando i vincoli di coordinamento ed evitando strappi o cadute | Sollevamento a due mani di un vassoio/scatola grande, passaggio in aria (handover), apertura o smontaggio cooperativo |
| **Sequential** (sottocompiti sequenziali) | Dipendenza orientata (vincolo di precondizione) | **Vincoli di ordinamento** espliciti bloccano l'avvio del braccio successivo finché il braccio predecessore non soddisfa il segnale di terminazione del sottocompito ($s_{a,k} \prec s_{b,j}$) | La mano sinistra apre un cassetto o tiene ferma una ciotola prima che la destra inserisca l'oggetto; una mano svita/sostiene la tazza prima che l'altra versi |

### 4.2 Vincoli di ordinamento, code asincrone e rischi di auto-collisione bimanuale \{#dexmimicgen-constraints-and-risks}

Indicato con $[t_{a,k}^{\text{start}}, t_{a,k}^{\text{end}}]$ l'intervallo di esecuzione effettivo del sottocompito $s_{a,k}$:

- per ogni arco orientato che dichiara un **vincolo di ordinamento** (ordering constraint) $s_{a,k} \prec s_{b,j}$, lo scheduler impone $t_{b,j}^{\text{start}} \ge t_{a,k}^{\text{end}}$: il braccio $b$ può estrarre ed eseguire $s_{b,j}$ dalla propria coda solo dopo che il sottocompito predecessore del braccio $a$ ha emesso il segnale di terminazione;
- per i sottocompiti **paralleli (asincroni)** non vengono aggiunti archi di precedenza incrociati, ammettendo durate diverse tra i due bracci quando cambiano le distanze dagli oggetti;
- per i sottocompiti **di coordinamento** i due bracci entrano insieme e mantengono l'allineamento passo per passo, riducendo la deriva di posa relativa causata dal ritardo di uno dei due lati.

Portando questo schema di orchestrazione su mani destre bimanuali reali emergono quattro rischi ingegneristici ricorrenti:

1. **Auto-collisione bimanuale (Bimanual Self-Collision)**: quando gli oggetti sinistro e destro vengono randomizzati vicino alla linea mediana, ciascun braccio applica separatamente la trasformazione $\mathrm{SE}(3)$ sul proprio oggetto e interpola in linea retta; anche se ogni braccio è privo di collisioni con il tavolo, i due bracci o le due mani possono **scontrarsi a mezz'aria** all'incrocio delle traiettorie. Soprattutto in modalità asincrona, uno spostamento casuale altera l'istante di arrivo verso il centro trasformando un incrocio innocuo in un urto frontale.
2. **Stallo temporale (deadlock) e mancata terminazione del predecessore**: se il vincolo $s_{a,k} \prec s_{b,j}$ dipende da un predicato fisico rigoroso (es. «lattina perfettamente posata in piedi sul vassoio»), uno slittamento o inceppamento del braccio predecessore blocca il braccio successore fino al timeout; al contrario, un criterio di terminazione troppo permissivo (es. semplice esaurimento dei passi) porta la mano destra a versare o lasciare prima che la sinistra abbia stabilizzato l'oggetto.
3. **Amplificazione delle forze interne a catena chiusa nel coordinamento**: durante un sottocompito `Coordination`, i due bracci e l'oggetto rigido manipolato formano una catena cinematica chiusa. Piccoli errori di posa relativa, approssimazioni della trasformazione o ritardi nel tracciamento IK generano nell'oggetto rigido elevate forze interne di schiacciamento o taglio (per la meccanica e i controlli di invarianza di unità vedi il [Capitolo 15 VLA: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) e la sandbox su sola CPU [Sandbox per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox)).
4. **Sensibilità moltiplicata al contatto nelle mani multi-dito**: rispetto alle pinze parallele, i polpastrelli di una mano destra offrono superfici di contatto ridotte e margini di attrito stretti; scarti sub-millimetrici o millimetrici nella dimostrazione sorgente, sommati alla trasformazione di posa e all'errore del controller, possono causare subito slittamento o incastro tra le falangi, rendendo **indispensabili la verifica fisica di contatto ad alta fedeltà e un filtraggio severo dei dati sintetici**.

---

## 5. BEHAVIOR-1K: benchmark domestico a lungo orizzonte e stack OmniGibson \{#behavior1k}

Risolto il problema di «come espandere poche dimostrazioni in traiettorie diversificate», resta la domanda di fondo: **come misurare scientificamente se un robot sa davvero svolgere attività domestiche a lungo orizzonte anziché afferrare soltanto cubi su un tavolo vuoto?**

### 5.1 Scala del benchmark, evoluzione e perimetro delle licenze \{#behavior1k-scope-and-license}

**BEHAVIOR-1K** è stato proposto da Stanford University e collaboratori (versione preliminare a **CoRL 2022**, PMLR; versione estesa su [`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227), repository ufficiale [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K)).

> **Scala pubblica dell'articolo e perimetro delle licenze**: secondo l'abstract arXiv di prima mano (**valori di contesto riportati dall'articolo, non riprodotti in questo repository**), BEHAVIOR-1K è progettato a partire da indagini sui bisogni umani reali e comprende **`1.000` attività umane quotidiane** (pulizia, cucina, riordino, giardinaggio e lavori d'ufficio), ambientate in **`50` scenari interattivi diversificati** (abitazioni, uffici, giardini, ristoranti, ecc.) con **`9.000+` oggetti interattivi annotati** con proprietà semantiche e fisiche. Sul piano legale occorre distinguere con attenzione: **il codice del repository è rilasciato sotto MIT License**, ma il runtime di simulazione sottostante (NVIDIA Isaac Sim / Omniverse), gli asset 3D di terze parti per scene/oggetti e i pacchetti dati sono soggetti a **EULA e termini di servizio indipendenti** (come la NVIDIA EULA e l'accordo sul BEHAVIOR Data Bundle da accettare esplicitamente negli script di installazione). Prima di usi commerciali, distribuzione di immagini cloud o ridistribuzione di asset, va verificato punto per punto ogni accordo applicabile.

### 5.2 Stack di simulazione multifisica OmniGibson \{#behavior1k-omnigibson}

Il motore sottostante a BEHAVIOR-1K è **OmniGibson** (costruito sull'ecosistema NVIDIA Omniverse / Isaac Sim). Rispetto ai benchmark classici centrati su contatti rigidi leggeri (come CALVIN su PyBullet o i primi benchmark da tavolo su MuJoCo), il salto qualitativo di OmniGibson per i compiti domestici a lungo orizzonte consiste nell'offrire insieme:

- **Modellazione multifisica**: supporta corpi rigidi, arredi articolati interattivi (porte, cassetti, forni, interruttori), corpi deformabili e tessuti, oltre a interazioni con fluidi e mezzi granulari;
- **Rendering ottico e sensoriale multimodale ricco**: supporta RGB-D ad alta risoluzione, segmentazione semantica/di istanza e configurazioni multi-camera (modalità di rendering e suite di sensori dipendono da compito e risorse hardware);
- **Scene ad alta densità semantica**: collega geometrie, topologia delle stanze e macchine a stati degli oggetti interattivi, rendendo inizializzabili e valutabili automaticamente compiti multi-stanza e multi-stato come «versa acqua calda e appoggia l'asciugamano bagnato sullo stendino».

**Compromesso computazionale**: questa fedeltà multifisica non è gratuita — OmniGibson richiede molta più VRAM GPU, risorse di rendering, spazio su disco per gli asset e tempo di avvio a freddo della scena rispetto ai simulatori leggeri su CPU o da tavolo. Per confrontare il posizionamento dei moderni motori GPU (Isaac Lab / MuJoCo Warp / Genesis / OmniGibson), consulta il [Capitolo 6 della simulazione: Modelli fondazionali del mondo fisico e guida alla scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models).

### 5.3 Definizione in logica del primo ordine BDDL e Object States \{#behavior1k-bddl-and-states}

BEHAVIOR-1K trasforma 1.000 attività quotidiane aperte in un benchmark **inizializzabile e valutabile automaticamente** appoggiandosi a due livelli di astrazione:

1. **BDDL (linguaggio di definizione del dominio comportamentale, Behavior Domain Definition Language)**: linguaggio formale in logica del primo ordine ispirato al classico PDDL della pianificazione, che descrive i partecipanti di ciascuna attività (`:objects`), i vincoli sullo stato iniziale (`:init`) e la formula logica obiettivo per il successo (`:goal`). Di seguito un **esempio concettuale** (unicamente illustrativo della sintassi BDDL, non copia testuale di una specifica versione ufficiale di compito):

```lisp
;; Esempio concettuale: come BDDL esprime in logica del primo ordine
;; "affetta la mela e metti tutte le fette nella ciotola"
(define (problem slice_vegetable_concept_demo)
  (:domain omnigibson)
  (:objects
    apple.n.01_1 - apple.n.01
    bowl.n.01_1 - bowl.n.01
    knife.n.01_1 - knife.n.01
    countertop.n.01_1 - countertop.n.01
  )
  (:init
    (ontop apple.n.01_1 countertop.n.01_1)
    (ontop bowl.n.01_1 countertop.n.01_1)
    (ontop knife.n.01_1 countertop.n.01_1)
    (not (sliced apple.n.01_1))
  )
  (:goal
    (and
      (sliced apple.n.01_1)
      (forall (?slice - apple.n.01)
        (inside ?slice bowl.n.01_1))
    )
  )
)
```

2. **Object States (stati semantici e fisici estesi degli oggetti)**: un motore fisico di base traccia solo posizioni, velocità e impulsi di contatto, ma non sa rispondere direttamente a «la mela è tagliata?», «l'asciugamano è zuppo?» o «la bistecca è cotta?». OmniGibson aggancia agli oggetti stateful una serie di `Object States` che traducono le condizioni fisiche in predicati semantici leggibili e scrivibili:
   - **Stati topologici spaziali**: ad es. `ontop`, `inside`, `nextto` (supporto, contenimento e prossimità);
   - **Stati termici e trasformazioni**: ad es. `temperature`, `cooked`, `frozen` (riscaldamento vicino a una fonte di calore o raggiungimento di soglie di cottura/congelamento);
   - **Fluidi e adesione superficiale**: ad es. `soaked` (impregnato di liquido), `covered` / `stained` (superficie ricoperta o macchiata);
   - **Stati strutturali e funzionali**: ad es. `sliced` (suddiviso tramite taglio), `open` (sportello/cassetto aperto), `toggled_on` (elettrodomestico acceso).

**Confini di approssimazione da tenere chiari**: gli `Object States` sono astrazioni ingegneristiche pensate per la valutazione semantica di compiti a lungo orizzonte. Ad esempio, riscaldamento, assorbimento di liquidi o taglio utilizzano spesso euristiche fisiche basate su contatto/prossimità/soglie o modelli semplificati, non simulazioni complete agli elementi finiti di conduzione termica, fluidodinamica multifase o meccanica della frattura. Soddisfare `(soaked cloth)` o `(cooked food)` in BEHAVIOR-1K dimostra che la politica ha eseguito una **sequenza operativa semanticamente corretta e un'interazione fisica a grana grossa**, ma non equivale direttamente alla fedeltà meccanica di taglio fine o termochimica di una cucina reale.

### 5.4 Protocollo di valutazione BEHAVIOR Challenge e regole anti-scorciatoia \{#behavior1k-challenge-protocol}

La competizione annuale **BEHAVIOR Challenge** basata su BEHAVIOR-1K (per elenco dei compiti di una specifica edizione, vincoli sul corpo robotico e dettagli di punteggio fare sempre riferimento al repository e al regolamento ufficiale di quell'anno) adotta metriche più articolate rispetto ai benchmark da tavolo a singolo passo per valutare la **manipolazione mobile a lungo orizzonte**:

- **Completamento parziale / Q-score (soddisfacimento dei predicati obiettivo)**: i compiti a lungo orizzonte contengono più passi e sotto-obiettivi composti, per cui il solo successo binario `0/1` fornisce un segnale troppo sparso. La valutazione ufficiale affianca al tasso di successo integrale un punteggio basato sulla **frazione di condizioni/clausole obiettivo BDDL soddisfatte** (come `Q-score`), distinguendo «immobile all'inizio» da «80% dei passi chiave completati ma ultimo passo mancato»;
- **Efficienza di esecuzione e costo di perturbazione ambientale**: oltre al raggiungimento dell'obiettivo, la valutazione considera tipicamente **tempo simulato**, **distanza percorsa dalla base / costo del moto articolare** e **livello di disordine o spostamento di oggetti estranei** (disarrangement) — evitando che una politica soddisfi per caso un singolo predicato spazzando via tutti i mobili lungo il percorso (in coerenza con la filosofia del costo di sicurezza CC di [VLA-Arena](/docs/practices/robot-arm/imitation-learning/placeholder#vla-arena)).

**Quattro linee rosse per evitare confronti fuorvianti nei report**:

1. **Fissare anno della Challenge, commit del codice e sottoinsieme di compiti**: versioni degli asset, elenchi dei compiti, interfacce del robot e formule di punteggio evolvono tra edizioni diverse; non affiancare mai punteggi di anni differenti nella stessa tabella.
2. **Non confondere i privilegi di osservazione**: separa nettamente i pianificatori che leggono `Object States` privilegiati o pose ground-truth delle risorse dalle politiche visive end-to-end basate solo su RGB-D di bordo + stato propriocettivo.
3. **Isolare scene e istanze**: se si effettua fine-tuning su dimostrazioni ufficiali o dati espansi in simulazione, verificare che non si sovrappongano a scene o istanze iniziali di valutazione hold-out.
4. **Pubblicare insieme costi e perturbazioni**: non riportare un unico `Q-score` massimo nascondendo tasso di successo integrale, quota di timeout, distanza percorsa e statistiche di disordine/collisioni su oggetti estranei.

---

## 6. Matrice di complementarietà con l'ecosistema dei benchmark del sito \{#ecosystem-comparison}

MimicGen, DexMimicGen e BEHAVIOR-1K non sostituiscono gli altri strumenti del sito, bensì formano con LIBERO, RoboCasa365 e RoboTwin 2.0 (trattati nel [§7 del data flywheel embodied](/docs/practices/robot-arm/imitation-learning/placeholder#benchmarks)) una pila stratificata: **sintesi di traiettorie → generalizzazione tavolo/cucina → forte randomizzazione bimanuale → compiti domestici multifisici a lungo orizzonte**:

<div className="wide-table">

| Sistema / Benchmark | Ruolo nella filiera | Simulatore e stack sottostante | Corpo target e focus dei compiti | Meccanismo centrale di espansione / valutazione | Licenze e controlli sugli asset | Limiti di calcolo ed errori tipici |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MimicGen** ([`arXiv:2310.17596`](https://arxiv.org/abs/2310.17596)) | **Generatore automatico di dati** (prevalentemente braccio singolo) | Compatibile con robosuite / MuJoCo (con estensioni verso ecosistema Isaac) | Assemblaggio ad alta precisione, manipolazione multifase da tavolo e parte di compiti mobili | Segmentazione centrata sull'oggetto + equazione $\eqref{eq:mimicgen-se3-warp}$ $\mathrm{SE}(3)$ + raccordo lineare + verifica in simulazione | Codice: **NVIDIA Source Code License**; dati pubblici: **CC-BY 4.0** | Rollout su larga scala richiedono GPU/multi-core; errore tipico: applicare trasformazioni rigide a corpi morbidi/fluidi o saltare la verifica fisica |
| **DexMimicGen** ([`arXiv:2410.24185`](https://arxiv.org/abs/2410.24185)) | **Generatore automatico di dati** (bimanuale e mani destre) | Ambienti simulati bimanuali e con mani destre | Coordinazione bimanuale e manipolazione con mani multi-dito (es. smistamento su umanoide) | Tre classi: **Parallel/Asynchronous**, **Coordination**, vincoli di ordinamento **Sequential** | Codice: **NVIDIA License / NVIDIA Source Code License**; dati: **CC-BY 4.0** (verifica file `LICENSE` al commit) | Alto costo di verifica dei contatti/collisioni; errore tipico: trascurare auto-collisioni asincrone e forze interne a catena chiusa |
| **BEHAVIOR-1K** ([`arXiv:2403.09227`](https://arxiv.org/abs/2403.09227)) | **Benchmark multifisico a lungo orizzonte** | **OmniGibson** (Omniverse / Isaac Sim) | Manipolazione mobile e faccende domestiche (`1.000` attività / `50` scene / `9.000+` oggetti) | Obiettivi logici **BDDL** + **Object States** + `Q-score` e metriche di efficienza/disordine | Codice: **MIT License**; asset 3D di terze parti, dataset e runtime Isaac Sim soggetti a **EULA / TOS indipendenti** | Massimi requisiti di VRAM GPU, disco e rendering; errore tipico: confrontare edizioni diverse o mescolare stato privilegiato e sola visione |
| **LIBERO** ([§7.1 del sito](/docs/practices/robot-arm/imitation-learning/placeholder#classic-benchmarks)) | Benchmark classico di base a braccio singolo da tavolo | MuJoCo / robosuite (fisica CPU + EGL) | Suite da tavolo per spazio, oggetti, obiettivi e lungo orizzonte | Partizioni per apprendimento continuo e trasferimento (spesso abbinato a LIBERO-Plus/PRO anti-saturazione) | Secondo licenza del repository ufficiale | Avvio semplice su singola macchina, ecosistema maturo; errore tipico: scambiare la saturazione in distribuzione originale per vera generalizzazione |
| **RoboCasa365** ([`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356), [§7.2.3 del sito](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365)) | Ecosistema di pre-addestramento e benchmark in cucina | MuJoCo / robosuite con asset realistici da cucina | Manipolazione mobile in cucina domestica (compiti atomici + compositi) | Tre protocolli: Pretraining / Target (`Atomic/Composite-Seen/Unseen`) / Lifelong (pipeline dati integra espansione stile MimicGen) | Secondo licenze del repository `robocasa/robocasa` e degli asset | Costo di rendering e memoria superiore a LIBERO; errore tipico: aggregare in una media unica `Atomic-Seen` e `Composite-Unseen` |
| **RoboTwin 2.0** ([`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088), [§7.2.4 del sito](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2)) | Generazione e valutazione su gemello digitale bimanuale | Motore fisico SAPIEN | Coordinazione bimanuale su `5` morfologie e trasferimento Sim2Real | Adattamento presa per corpo + 5 assi di domain randomization + doppio binario `demo_clean` vs `demo_randomized` | Secondo licenze di `RoboTwin-Platform/RoboTwin` e degli asset | Verificare differenze geometriche tra pinze simulate e reali; errore tipico: confondere i punteggi `clean` e `randomized` |

</div>

**Combinazioni pratiche consigliate per fase**:

- **Espansione rapida da tavolo a braccio singolo e ablazioni**: poche teleoperazioni → **MimicGen** per moltiplicare le pose iniziali → verifica di robustezza e anti-memorizzazione su **LIBERO** + **LIBERO-Plus / LIBERO-PRO**;
- **Sintesi su larga scala e trasferimento in cucina / manipolazione mobile**: adotta scene procedurali e pipeline sintetiche di **RoboCasa365**, tenendo rigorosamente separata la metrica target `Composite-Unseen`;
- **Avvio a freddo di dati bimanuali e mani destre**: gestisci le tre classi di sottocompiti con **DexMimicGen** controllando le auto-collisioni, poi valida la robustezza alla randomizzazione sul doppio binario `demo_clean` / `demo_randomized` di **RoboTwin 2.0**;
- **Validazione finale domestica multifisica a lungo orizzonte**: una volta superata la fase rigida da tavolo, sposta la valutazione su **BEHAVIOR-1K / OmniGibson** misurando insieme obiettivi `BDDL`, `Object States`, efficienza e costo di disordine ambientale.

---

## 7. Checklist di audit di qualità offline su sola CPU e confini con il cluster GPU \{#cpu-audit-and-gpu-boundary}

Non tutte le attività richiedono di attendere un cluster multi-GPU prima di iniziare. Anticipare l'**audit di qualità dei dati e i controlli anti-leakage** su una macchina locale a sola CPU permette di bloccare la maggior parte dei bug fatali prima di avviare costosi addestramenti GPU.

### 7.1 Checklist di audit di qualità offline eseguibile su sola CPU \{#cpu-quality-audit}

| Dimensione di audit | Verifiche eseguibili su sola CPU | Guasti tipici dei dati sintetici intercettati | Principio di gestione |
| :--- | :--- | :--- | :--- |
| **1. Schema e monotonicità dei timestamp** | Chiavi obbligatorie presenti, nessun `NaN`/`Inf`, `timestamp` strettamente crescente, soglia di jitter su `dt`, continuità di `(episode_index, frame_index)` | Disallineamento in esportazione multi-processo, frame persi in video/stato, valori non finiti che corrompono le statistiche di normalizzazione | **Segnala esplicitamente l'errore con l'ID episodio**, correggendo la pipeline di esportazione invece di saltare l'anomalia |
| **2. Limiti articolari e soglie di salto** | Posizioni articolari entro i limiti configurati `[q_min, q_max]`; passo/velocità per singolo step $\Delta q / \Delta t$ sotto il limite fisico | Salti di ramo IK nell'interpolazione, rotazioni di $180^\circ$ del polso, mescolanza tra radianti e gradi | Marca gli intervalli di frame e i canali sospetti e rinviali a simulazione/pianificazione |
| **3. Controllo geometrico grossolano pinza–oggetto** | *Eseguibile solo se presenti log di pose/bounding box privilegiati*: soglia di distanza euclidea TCP–centro bersaglio alla chiusura presa, intrusione grossolana negli AABB/sfere di ostacoli noti in transizione | Associazione errata dell'oggetto di riferimento, chiusura anticipata nella sorgente, corda lineare che attraversa il centro di un ostacolo | **Dichiara esplicitamente che controllo grossolano $\ne$ collisione esatta su mesh**: attiva solo un allarme di revisione, senza sostituire il motore di contatto |
| **4. Diagnostica di frame ripetuti o bloccati** | Quota di durata con incrementi d'azione nulli/sotto soglia continui oppure hash d'immagine identici consecutivi | Deadlock nell'attesa di vincoli sequenziali, blocco fisico nel simulatore, lunghe esitazioni iniziali in teleoperazione | **Riporta intervalli e percentuale di stallo**, decidendo manualmente in base alla semantica (vietato cancellare pause stabilizzatrici necessarie al compito) |
| **5. Verifica anti-leakage dello split per gruppi** | Intersezione vuota tra `train` / `val` / `test` sulle chiavi di gruppo (`source_demo_id`, ID layout scena, ID istanza oggetto); statistiche di normalizzazione calcolate solo su `train` | Traiettorie espanse dalla stessa dimostrazione umana finiscono sia in training sia in validazione, gonfiando i punteggi | **Barriera rigida**: qualsiasi sovrapposizione su una chiave genealogica blocca l'addestramento |

Di seguito è riportato uno **scheletro concettuale di riferimento nella sola libreria standard Python 3** (**attenzione: si tratta di un codice didattico di riferimento, non di uno script di produzione già eseguito su dataset specifici in questo repository**; tutte le soglie sono segnaposto configurabili e le funzioni **emettono solo un rapporto strutturato di segnalazioni, senza mai troncare silenziosamente, eliminare frame o sovrascrivere sul posto i dati originali**):

```python
"""
Scheletro concettuale di riferimento (sola libreria standard Python 3):
audit di qualità offline per traiettorie generate automaticamente.
Dichiarazione: non è uno script eseguito su dataset reali in questo repository;
tutte le soglie numeriche sono segnaposto indicativi da calibrare sul robot target.
Principio: segnala solo indici sospetti e codici motivo; vietato troncare silenziosamente,
rimuovere frame o sovrascrivere i dati originali.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Dict, List, Mapping, Optional, Sequence, Set, Tuple


@dataclass(frozen=True)
class AuditConfig:
    expected_dt_s: float  # Periodo di controllo (s), es. reciproco di fps da meta/info.json
    dt_rel_tol: float  # Tolleranza relativa ammessa sul jitter temporale
    q_min: Sequence[float]  # Limiti inferiori dei giunti (stesse dimensioni e unità di q)
    q_max: Sequence[float]  # Limiti superiori dei giunti
    max_joint_step_rad: Sequence[float]  # Salto massimo consentito per passo
    stall_eps: float  # Soglia sulla norma dello spostamento articolare per rilevare stasi
    max_stall_run_steps: int  # Numero di passi consecutivi fermi per emettere allarme
    grasp_prox_max_m: Optional[float] = None  # Opzionale: soglia grossolana TCP-oggetto (m)


@dataclass
class EpisodeAuditReport:
    episode_id: str
    source_demo_id: str
    flags: List[str] = field(default_factory=list)
    details: Dict[str, List[Tuple[int, str]]] = field(default_factory=dict)

    def add_issue(self, code: str, frame_idx: int, message: str) -> None:
        if code not in self.flags:
            self.flags.append(code)
        self.details.setdefault(code, []).append((frame_idx, message))


def _all_finite(values: Sequence[float]) -> bool:
    return all(math.isfinite(float(v)) for v in values)


def _euclid(a: Sequence[float], b: Sequence[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def audit_episode(
    episode: Mapping[str, object],
    cfg: AuditConfig,
) -> EpisodeAuditReport:
    """Esegue un audit di qualità in sola lettura su una singola traiettoria, senza modifiche."""
    ep_id = str(episode.get("episode_id", "<missing>"))
    src_id = str(episode.get("source_demo_id", "<missing>"))
    report = EpisodeAuditReport(episode_id=ep_id, source_demo_id=src_id)

    for key in ("timestamps_s", "joint_pos", "episode_id", "source_demo_id"):
        if key not in episode:
            report.add_issue("MISSING_FIELD", -1, f"missing required key: {key}")
    if "MISSING_FIELD" in report.flags:
        return report

    ts = episode["timestamps_s"]  # type: ignore[assignment]
    qs = episode["joint_pos"]  # type: ignore[assignment]
    if len(ts) != len(qs) or len(ts) < 2:
        report.add_issue("LENGTH_MISMATCH", -1, f"len(ts)={len(ts)}, len(qs)={len(qs)}")
        return report

    n_dof = len(cfg.q_min)
    if not (len(cfg.q_max) == n_dof and len(cfg.max_joint_step_rad) == n_dof):
        raise ValueError("AuditConfig joint dimension mismatch")

    stall_run = 0
    for i in range(len(ts)):
        t_i = float(ts[i])
        q_i = qs[i]
        if not math.isfinite(t_i) or len(q_i) != n_dof or not _all_finite(q_i):
            report.add_issue("NON_FINITE_OR_DOF", i, "invalid timestamp or joint vector")
            stall_run = 0
            continue

        # 1) Verifica limiti soft/hard dei giunti
        for j, q_val in enumerate(q_i):
            if q_val < cfg.q_min[j] or q_val > cfg.q_max[j]:
                report.add_issue("JOINT_LIMIT", i, f"joint {j}={q_val:.4f} out of bounds")

        # 2) Monotonicità timestamp, jitter dt, salti articolari e stasi consecutiva
        if i > 0 and math.isfinite(float(ts[i - 1])) and len(qs[i - 1]) == n_dof and _all_finite(qs[i - 1]):
            dt = t_i - float(ts[i - 1])
            if dt <= 0.0:
                report.add_issue("NON_MONOTONIC_TS", i, f"dt={dt:.6f} <= 0")
            elif abs(dt - cfg.expected_dt_s) > cfg.dt_rel_tol * cfg.expected_dt_s:
                report.add_issue("DT_JITTER", i, f"dt={dt:.6f} vs expected={cfg.expected_dt_s:.6f}")

            diffs = [abs(q_i[j] - qs[i - 1][j]) for j in range(n_dof)]
            for j, d_j in enumerate(diffs):
                if d_j > cfg.max_joint_step_rad[j]:
                    report.add_issue("JOINT_JUMP", i, f"joint {j} step={d_j:.4f} exceeds threshold")

            if math.sqrt(sum(d * d for d in diffs)) < cfg.stall_eps:
                stall_run += 1
                if stall_run == cfg.max_stall_run_steps:
                    report.add_issue("STALL_RUN", i, f"stalled >= {stall_run} consecutive steps")
            else:
                stall_run = 0

    # 3) Opzionale: controllo grossolano TCP-oggetto alla chiusura pinza (richiede pose privilegiate)
    if cfg.grasp_prox_max_m is not None:
        tcp = episode.get("tcp_pos_m")
        obj = episode.get("target_obj_pos_m")
        grasp_events = episode.get("grasp_close_indices")
        if tcp is not None and obj is not None and grasp_events is not None:
            for idx in grasp_events:  # type: ignore[union-attr]
                if 0 <= idx < len(tcp) and 0 <= idx < len(obj):  # type: ignore[arg-type]
                    dist = _euclid(tcp[idx], obj[idx])  # type: ignore[index]
                    if dist > cfg.grasp_prox_max_m:
                        report.add_issue("GRASP_PROX_COARSE", idx, f"dist={dist:.4f}m > {cfg.grasp_prox_max_m:.4f}m")

    return report


def check_group_split_disjoint(
    splits: Mapping[str, Sequence[Mapping[str, object]]],
    group_keys: Sequence[str] = ("source_demo_id", "scene_id", "object_instance_id"),
) -> List[str]:
    """Verifica che gli split train/val/test abbiano sovrapposizione nulla sulle chiavi di gruppo."""
    violations: List[str] = []
    split_names = list(splits.keys())
    for key in group_keys:
        seen: Dict[str, Set[str]] = {}
        for name in split_names:
            seen[name] = {str(ep[key]) for ep in splits[name] if key in ep and ep[key] is not None}
        for i in range(len(split_names)):
            for j in range(i + 1, len(split_names)):
                overlap = sorted(seen[split_names[i]] & seen[split_names[j]])
                if overlap:
                    violations.append(
                        f"LEAKAGE on '{key}' between {split_names[i]} and {split_names[j]}: "
                        f"{len(overlap)} overlapping group(s)"
                    )
    return violations
```

### 7.2 Confini di esecuzione riservati al cluster di simulazione GPU \{#gpu-execution-boundary}

La tabella seguente delimita con chiarezza i carichi che la sola CPU non può sostenere e che vanno eseguiti su nodi di addestramento/simulazione dotati di GPU e archiviazione adeguata:

| Carico di lavoro | Perché non può restare su portatile a sola CPU | Requisiti hardware e perimetro degli artefatti |
| :--- | :--- | :--- |
| **Rollout paralleli su larga scala MimicGen / DexMimicGen** | Passo fisico multi-contatto + rendering RGB-D multi-vista + grandi lotti di tentativi di successo incontrano colli di bottiglia di throughput e VRAM | Cluster GPU di rendering/fisica + commit fissato e manifest dei seed casuali; produce Parquet/HDF5/MP4 con `source_demo_id` e log dei motivi di fallimento |
| **Esecuzione multifisica BEHAVIOR-1K / OmniGibson** | Dipende dal runtime NVIDIA Omniverse / Isaac Sim e gestisce corpi deformabili, fluidi/granulari, aggiornamento di `Object States` e illuminazione indoor complessa | Nodo GPU RTX conforme ai requisiti di driver e VRAM di Isaac Sim, ampio spazio su disco per i pacchetti di asset e revisione/accettazione esplicita di EULA / TOS |
| **Addestramento VLA / ACT / Diffusion Policy e valutazione ad anello chiuso** | Addestramento di encoder visivi, decodifica video su larga scala e valutazione multi-episodio renderizzata a seed fissi richiedono calcolo GPU | Seguire il [modello di rapporto di valutazione riproducibile](/docs/practices/robot-arm/imitation-learning/placeholder#reproducible-eval-template), riportando insieme `k/n`, IC Wilson 95%, costo di sicurezza e regola di selezione dei replay falliti |

### 7.3 Tabella vuota di registrazione da compilare dopo misura \{#measurement-template}

Dopo aver eseguito realmente l'espansione dati o la valutazione BEHAVIOR-1K sul cluster GPU di simulazione target, compilare riga per riga dai log effettivi di esecuzione (**è severamente vietato precompilare stime o importare cifre di contesto dagli abstract**):

| ID esperimento | Pipeline / commit repo | Compito e robot | Dimostrazioni sorgente $N_{\text{src}}$ | Tentativi generati $N_{\text{try}}$ | Passati fisica + audit CPU $N_{\text{pass}}$ | Cause principali di fallimento / blocco | Hardware e parallelismo | Throughput / durata | SR downstream a seed fissi (`k/n`, IC Wilson 95%) | Audit isolamento `source_demo_id` | Note |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| `<MimicGen run>` | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare |
| `<DexMimicGen run>` | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare | Da misurare |
| `<BEHAVIOR-1K eval>` | Da misurare | Da misurare | N/A | N/A | N/A | Da misurare | Da misurare | Da misurare | Da misurare (incl. `Q-score` e costo disordine) | Da misurare | Da misurare |

---

## 8. Collegamenti nel sito e letteratura primaria \{#links-and-references}

### 8.1 Collegamenti bidirezionali nel sito \{#internal-links}

- **Data flywheel, panoramica bracci robotici e teoria cross-embodiment**: [Imitation learning in pratica: data flywheel embodied e benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder) · [Panoramica della serie bracci robotici](/docs/practices/robot-arm/placeholder) · [Capitolo 16 VLA: Trasferimento da video umani in prima persona e dati reali su larghissima scala](/docs/foundations/vla/human-video-and-cross-embodiment-data) · [Dataset di IA incarnata](/docs/introduction/resources/datasets)
- **Bimanuale, corpi deformabili, simulatori e sandbox di sicurezza**: [Capitolo 15 VLA: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) · [Capitolo 18 VLA: Frontiere della manipolazione di oggetti deformabili](/docs/foundations/vla/deformable-object-manipulation) · [Capitolo 6 della simulazione: Modelli fondazionali del mondo fisico e guida alla scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models) · [Capitolo 7 della simulazione: Motore fisico differenziabile Newton e benchmark di nuova generazione](/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks) · [Sandbox per controllo d'impedenza bimanuale e ripartizione delle forze interne](/docs/practices/robot-arm/bimanual-impedance-sandbox) · [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)
- **LeRobot su robot reale, riproduzioni ACT / RECAP e fondamenti di imitation learning** (attualmente in cinese): [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese) · [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) · [Addestramento alla manipolazione bimanuale con ACT](/docs/practices/vla/act) (attualmente in cinese) · [π₀.₅ + RECAP (riproduzione in LIBERO)](/docs/practices/vla/recap) (attualmente in cinese) · [Teoria dell'ingegneria dei dati e dell'apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (attualmente in cinese)

### 8.2 Letteratura primaria \{#references}

1. Mandlekar, A., Nasiriany, S., Wen, B., Akinola, I., Narang, Y., Fan, L., Zhu, Y., & Fox, D. (2023). *MimicGen: A Data Generation System for Scalable Robot Learning using Human Demonstrations*. Conference on Robot Learning (CoRL) 2023. [arXiv:2310.17596](https://arxiv.org/abs/2310.17596) · [Pagina del progetto](https://mimicgen.github.io/) · [NVlabs/mimicgen](https://github.com/NVlabs/mimicgen) (codice: NVIDIA Source Code License; dati: CC-BY 4.0).
2. Jiang, Z., Xie, Y., Lin, K., Xu, Z., Wan, W., Mandlekar, A., Fan, L., & Zhu, Y. (2024/2025). *DexMimicGen: Automated Data Generation for Bimanual Dexterous Manipulation via Imitation Learning*. ICRA 2025. [arXiv:2410.24185](https://arxiv.org/abs/2410.24185) · [Pagina del progetto](https://dexmimicgen.github.io/) · [NVlabs/dexmimicgen](https://github.com/NVlabs/dexmimicgen) (codice: NVIDIA License / NVIDIA Source Code License; dati: CC-BY 4.0, facendo fede al testo del file `LICENSE` al commit fissato).
3. Li, C., Zhang, R., Wong, J., Gokmen, C., Srivastava, S., Martín-Martín, R., Wang, C., Levine, G., Ai, W., Martinez, B., Yin, H., Lingelbach, M., Hwang, M., Hiranaka, A., Garlanka, S., Aydin, A., Lee, S., Sun, J., Anvari, M., Sharma, M., Bansal, D., Hunter, S., Kim, K.-Y., Lou, A., Matthews, C. R., Villa-Renteria, I., Tang, J. H., Tang, C., Xia, F., Li, Y., Savarese, S., Gweon, H., Liu, C. K., Wu, J., & Fei-Fei, L. (2022/2024). *BEHAVIOR-1K: A Human-Centered, Embodied AI Benchmark with 1,000 Everyday Activities and Realistic Simulation* (versione preliminare CoRL 2022, PMLR; versione estesa arXiv 2024). [arXiv:2403.09227](https://arxiv.org/abs/2403.09227) · [StanfordVL/BEHAVIOR-1K](https://github.com/StanfordVL/BEHAVIOR-1K) (codice: MIT License; asset 3D di terze parti, dataset e runtime Isaac Sim soggetti a EULA / termini di servizio indipendenti).
4. RoboCasa365 (nel sito vedi [§7.2.3](/docs/practices/robot-arm/imitation-learning/placeholder#robocasa365)): [`arXiv:2603.04356`](https://arxiv.org/abs/2603.04356) · [robocasa/robocasa](https://github.com/robocasa/robocasa).
5. RoboTwin 2.0 (nel sito vedi [§7.2.4](/docs/practices/robot-arm/imitation-learning/placeholder#robotwin2)): [`arXiv:2506.18088`](https://arxiv.org/abs/2506.18088) · [RoboTwin-Platform/RoboTwin](https://github.com/RoboTwin-Platform/RoboTwin).
