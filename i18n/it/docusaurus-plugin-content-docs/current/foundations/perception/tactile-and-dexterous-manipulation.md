---
title: "Percezione visuo-tattile e manipolazione con mani articolate"
sidebar_position: 6
displayed_sidebar: foundationsOverviewSidebar
description: "Analisi approfondita della fotometria stereo e ricostruzione di Poisson per GelSight / DIGIT, rilevamento dello slittamento tramite marcatori, controllo ibrido posizione/forza di Raibert–Craig e commutazione impedenza/ammettenza, retargeting cinematico per mani robotiche articolate multi-dito, compromessi nella simulazione tattile e integrazione in politiche multimodali."
---

# Percezione visuo-tattile e manipolazione con mani articolate

Nella **manipolazione ricca di contatti (contact-rich manipulation)** — come la presa da tavolo, l'inserimento di precisione in foro, l'avvitamento di un tappo o la presa di oggetti fragili — le telecamere in terza persona e quelle montate sul polso risultano facilmente occluse dal palmo, dalle dita o dal pezzo stesso, mentre il solo controllo rigido di posizione genera urti violenti o scivolamenti e cadute anche a fronte di errori geometrici di pochi millimetri. La **percezione visuo-tattile (visuo-tactile sensing)** codifica la deformazione dell'interfaccia di contatto in immagini ad alta risoluzione e, combinata con il controllo ibrido posizione/forza, il controllo di impedenza e la cinematica delle mani robotiche articolate multi-dito, colma la mancanza di feedback fisico negli ultimi millimetri dell'anello chiuso mano-occhio.

Questo capitolo prosegue idealmente [Panoramica su localizzazione, tatto e sistemi di percezione](./placeholder) e [6. Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control), sviluppandosi lungo il percorso «imaging e stima dello slittamento → anello chiuso di controllo del contatto → retargeting per teleoperazione di mani articolate → simulazione tattile e integrazione di politiche multimodali → modalità di guasto e checklist di messa in servizio». Nel testo vengono presentati esclusivamente principi fisici verificati, metodi classici e conclusioni già documentate nel repository, **senza citare tassi di successo di benchmark esterni non riprodotti localmente né curve sperimentali fittizie**.

## 1. Perché la manipolazione ricca di contatti non può affidarsi solo a visione e controllo di posizione? \{#why-tactile-dexterity}

Quando si passa dal far raggiungere a un braccio robotico o a una mano robotica articolata un punto bersaglio nello spazio libero all'applicare forze di contatto controllabili in modo continuo in un ambiente incerto, la combinazione di sola visione e solo controllo di posizione incontra contemporaneamente tre categorie di zone cieche fisiche:

| Zona cieca fisica | Guasto tipico di sola visione / solo posizione | Valore complementare della percezione visuo-tattile e del feedback di contatto |
| :--- | :--- | :--- |
| **Occlusione intra-mano e della superficie di contatto** | La telecamera sul polso è coperta dalle falangi e non distingue se il connettore è inclinato o se l'oggetto aderisce al palmo | Osserva direttamente il profilo geometrico interno dell'area di contatto, l'orientamento dei bordi e l'area di adesione |
| **Non osservabilità di forza e attrito** | L'aspetto in pixel distingue difficilmente un «appoggio leggero» da uno «schiacciamento», e non riflette direttamente il margine di attrito statico | Ricava il carico normale di contatto e la tendenza allo slittamento locale dalla profondità di compressione dell'elastomero e dallo spostamento tangenziale dei marcatori |
| **Amplificazione degli errori di posa millimetrici** | Negli accoppiamenti albero-foro o negli incastri a scatto, minimi disassamenti vengono amplificati dall'anello rigido di posizione in enormi forze di reazione e incastri | Fornisce segnali d'errore locali a bassa latenza per il controllo ibrido posizione/forza, il controllo cedevole di impedenza/ammettenza e l'anello di presa attivato dallo slittamento |

Negli scenari con mani robotiche articolate multi-dito la complessità aumenta ulteriormente: i gradi di libertà sono elevati, le dita commutano di continuo tra stato di contatto e non contatto, ed è necessario mappare le dimostrazioni umane su una mano artificiale con morfologia differente. Di conseguenza, uno stack completo per la manipolazione a contatto deve risolvere simultaneamente tre problemi: **vedere chiaramente il contatto (rappresentazione tattile)**, **controllare correttamente il contatto (anello chiuso di forza/impedenza e anti-slittamento)** e **mappare i movimenti (retargeting della mano articolata e integrazione nelle politiche)**.

## 2. Percezione visuo-tattile ottica: dalla deformazione dell'elastomero a geometria e slittamento \{#visuo-tactile-sensing}

### 2.1 Stack hardware e catena di imaging di GelSight e DIGIT \{#gelsight-digit-hardware}

I sensori visuo-tattili ottici, rappresentati principalmente da **GelSight** (Yuan, Dong & Adelson, 2017) e dal progetto compatto a basso costo **DIGIT** (Lambeta et al., 2020), si basano sull'idea centrale di trasformare una «matrice tattile 3D micrometrica difficile da cablare» in «una microcamera che riprende la deformazione di un elastomero sotto illuminazione controllata». Dalla superficie di contatto al segnale elettrico, lo stack hardware tipico comprende cinque strati:

1. **Elastomero ottico e membrana riflettente (Elastomer & Reflective Membrane)**: all'esterno si trova uno strato di gel siliconico morbido trasparente (es. polidimetilsilossano/sistemi elastomerici), rivestito superficialmente da una pellicola riflettente opaca per isolare la luce ambientale e la trama intrinseca dell'oggetto; alcune configurazioni incorporano **marcatori (markers)** distribuiti regolarmente all'interno o sulla superficie dell'elastomero per tracciare esplicitamente stiramento tangenziale e torsione.
2. **Strato guidaluce e finestra trasparente di supporto (Acrylic / Glass Window)**: sostiene la pressione normale e propaga la luce dei LED laterali, evitando al contempo che l'elastomero sprofondi eccessivamente in blocco perdendo la messa a fuoco.
3. **Illuminazione laterale multicolore (Directional RGB LEDs)**: proietta luce stretta rossa, verde e blu in modo radente da angoli azimutali diversi, così che pendenze superficiali differenti (orientamenti della normale) corrispondano a combinazioni cromatiche distinguibili.
4. **Modulo ottico grandangolare miniaturizzato e camera CMOS**: posizionato sul fondo della cavità, acquisisce il retro dell'elastomero con parametri intrinseci fissi; rispetto a una telecamera nello spazio libero, il percorso ottico è chiuso e la focale è fissa, quindi basta una sola calibrazione iniziale per operare in condizioni di imaging controllate.
5. **Trigger, timestamp e interfaccia host (USB / ISP integrato)**: invia al controllore principale fotogrammi RGB con timestamp monotoni; in fase di deployment occorre sincronizzare il clock con gli encoder di giunto e la telecamera sul polso (si vedano [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) e [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation)).

Nella scelta ingegneristica i due approcci privilegiano aspetti diversi: la linea classica **GelSight** punta su calibrazione ottico-geometrica ad alta fedeltà e ricostruzione densa delle normali superficiali e dei marcatori, trovando impiego tipico in inserimenti di precisione e studi su texture e slittamento; **DIGIT**, grazie al package compatto, alla sostituzione rapida dell'elastomero modulare e alle dimensioni facili da integrare, riduce la soglia meccanica e di manutenzione per l'installazione parallela su ogni polpastrello di una mano robotica articolata multi-dito.

### 2.2 Ricostruzione delle normali tramite fotometria stereo e integrazione di Poisson \{#photometric-stereo-poisson}

Da un unico punto di vista fisso, la **fotometria stereo (photometric stereo)** (Woodham, 1980) sfrutta la risposta in intensità a più sorgenti luminose con direzioni note per ricostruire la normale superficiale in ciascun pixel. Sotto l'ipotesi di riflessione diffusa lambertiana ideale, la luminosità del pixel $(u, v)$ illuminato dalla $k$-esima sorgente (oppure la risposta differenziale dopo la sottrazione del fotogramma di sfondo a vuoto) segue una relazione lineare; impilando i $K$ canali ($K \ge 3$, tipicamente forniti dai tre canali direzionali RGB) in forma vettoriale, si ottiene la stima ai minimi quadrati:

$$
\begin{equation}\label{eq:tactile-photometric-stereo}
\mathbf{i}(u, v) = \mathbf{L}\,\mathbf{g}(u, v), \qquad
\mathbf{g}(u, v) = \rho(u, v)\,\mathbf{n}(u, v), \qquad
\hat{\mathbf{g}}(u, v) = (\mathbf{L}^\top \mathbf{L})^{-1}\mathbf{L}^\top \mathbf{i}(u, v), \qquad
\hat{\mathbf{n}}(u, v) = \frac{\hat{\mathbf{g}}(u, v)}{\|\hat{\mathbf{g}}(u, v)\|_2 + \varepsilon}
\end{equation}
$$

| Simbolo | Significato e convenzione dimensionale |
| :--- | :--- |
| $(u, v)$ | Coordinate pixel nel piano immagine del sensore |
| $K$ | Numero di sorgenti direzionali indipendenti (o canali cromatici), con $K \ge 3$ e direzioni linearmente indipendenti |
| $\mathbf{i}(u, v) \in \mathbb{R}^K$ | Vettore delle intensità osservate al pixel $(u, v)$ sui $K$ canali (spesso corretto rispetto al fotogramma di riferimento a vuoto) |
| $\mathbf{L} = [\mathbf{l}_1, \dots, \mathbf{l}_K]^\top \in \mathbb{R}^{K \times 3}$ | Matrice delle sorgenti direzionali; la riga $\mathbf{l}_k^\top$ è il versore diretto verso la $k$-esima sorgente, con $\operatorname{rank}(\mathbf{L}) = 3$ |
| $\rho(u, v) > 0$ | Albedo superficiale equivalente locale |
| $\mathbf{n}(u, v) = (n_x, n_y, n_z)^\top \in \mathbb{R}^3$ | Versore normale alla superficie rivolto verso l'esterno dell'elastomero (o verso il verso di riferimento scelto), con $\|\mathbf{n}\|_2 = 1$ |
| $\mathbf{g}(u, v), \hat{\mathbf{g}}(u, v) \in \mathbb{R}^3$ | Vettore normale pesato dall'albedo e relativa stima ai minimi quadrati |
| $\varepsilon > 0$ | Piccola costante di stabilizzazione numerica per evitare divisioni per zero in ombre o pixel a basso rapporto segnale/rumore |

> **Nota pratica di ingegneria**: la cavità reale di GelSight / DIGIT è molto compatta, l'illuminazione laterale varia sensibilmente con la posizione del pixel e la membrana riflettente dell'elastomero presenta spesso componenti speculari e inter-riflessioni interne; il modello lambertiano stretto dell'equazione $\eqref{eq:tactile-photometric-stereo}$ funge quindi solo da punto di partenza teorico. Nella pratica si acquisisce un'immagine di sfondo a vuoto $\mathbf{i}_0$ per la sottrazione differenziale e si raccolgono campioni tramite **indentazioni con sfera di calibrazione di raggio noto**, costruendo una lookup table (LUT) o una MLP leggera che mappa la differenza cromatica $(\Delta R, \Delta G, \Delta B)$ (eventualmente affiancata alle coordinate $(u, v)$) direttamente nel gradiente locale $(p, q)$.

Indichiamo con $h(x, y)$ il campo di altezza (distribuzione della profondità di indentazione) nel sistema di riferimento del sensore, descritto dalla superficie implicita $F(x, y, z) = z - h(x, y) = 0$. Quando la normale $\hat{\mathbf{n}}$ è orientata con $n_z > 0$, il gradiente superficiale $(p, q)$ e la normale soddisfano $p = \partial h / \partial x = -n_x / n_z$ e $q = \partial h / \partial y = -n_y / n_z$ (se la convenzione ingegneristica definisce la profondità di penetrazione come negativa o inverte il verso positivo, occorre invertire coerentemente il segno). Minimizzando l'errore integrale di coerenza del gradiente $\iint_\Omega \bigl[(\partial_x h - p)^2 + (\partial_y h - q)^2\bigr]\,\mathrm{d}x\,\mathrm{d}y$, si ricava la corrispondente **equazione alle derivate parziali di Poisson (Poisson PDE)** di Eulero–Lagrange:

$$
\begin{equation}\label{eq:tactile-poisson-reconstruction}
\frac{\partial^2 h}{\partial x^2} + \frac{\partial^2 h}{\partial y^2} = \frac{\partial p}{\partial x} + \frac{\partial q}{\partial y} \quad \text{in } \Omega, \qquad
\left. h \right|_{\partial \Omega} = 0
\end{equation}
$$

| Simbolo | Significato e nota ingegneristica |
| :--- | :--- |
| $\Omega \subset \mathbb{R}^2$ | Regione effettiva di imaging e ricostruzione del contatto sull'elastomero |
| $\partial \Omega$ | Bordo della regione di ricostruzione (tipicamente lungo il perimetro indeformato dell'elastomero) |
| $h(x, y)$ | Campo di altezza continuo (nell'implementazione discreta, griglia 2D di profondità/indentazione la cui scala dipende dalla calibrazione pixel-metro) |
| $p(x, y) = \partial h / \partial x,\; q(x, y) = \partial h / \partial y$ | Campo delle pendenze superficiali locali ottenuto tramite l'equazione $\eqref{eq:tactile-photometric-stereo}$ o lookup table calibrata |
| $\left. h \right\vert_{\partial \Omega} = 0$ | Condizione al contorno di Dirichlet omogenea, che assume altezza nulla lungo il bordo non compresso; su bordi liberi si può adottare la condizione di Neumann $\nabla h \cdot \boldsymbol{\nu}\vert_{\partial \Omega} = (p, q)^\top \cdot \boldsymbol{\nu}$ |

Sulla griglia discreta dei pixel, l'equazione $\eqref{eq:tactile-poisson-reconstruction}$ può essere risolta in modo rapido e diretto tramite **Trasformata Discreta del Seno (DST)** con condizioni di Dirichlet omogenee (oppure con FFT o gradiente coniugato per condizioni periodiche o miste). Va tenuto presente che l'integrazione è intrinsecamente un operatore passa-basso: un debole bias globale nel campo delle pendenze calibrate viene amplificato nelle basse frequenze, manifestandosi come un lento «rigonfiamento» o «inclinazione» del piano ricostruito; per questo le implementazioni reali combinano azzeramento sul fotogramma a vuoto e vincoli di maschera sui bordi.

### 2.3 Deformazione tangenziale dei marcatori, cono di attrito di Coulomb e rilevamento dello slittamento \{#marker-slip-detection}

Ricostruire il solo campo di altezza normale $h(x, y)$ non basta a rilevare lo **slittamento incipiente (incipient slip)** né la torsione tangenziale, perché su oggetti rigidi e lisci la profondità di indentazione può rimanere pressoché invariata fino all'istante prima dello scivolamento. Nella pratica si combina il **tracciamento dei marcatori** stampati sull'elastomero con il criterio del **cono di attrito di Coulomb (Coulomb friction cone)** della meccanica del contatto.

Siano $\hat{f}_n(t)$ la stima della forza normale nella regione di contatto e $\hat{\mathbf{f}}_t(t) = (\hat{f}_x, \hat{f}_y)^\top$ la stima del vettore di forza tangenziale; all'interno della maschera di contatto attiva $\mathcal{M}_c$ si tracciano inoltre il vettore di spostamento di ciascun marcatore $\mathbf{d}_j(t) = \mathbf{p}_j(t) - \mathbf{p}_j(0)$ e la relativa velocità differenziale $\dot{\mathbf{d}}_j(t)$ (con $\bar{\dot{\mathbf{d}}}(t)$ velocità media nella zona di contatto). L'assenza di slittamento richiede che la forza tangenziale resti all'interno del cono di attrito; quando il carico tangenziale si avvicina al bordo del cono, oppure quando un micro-slittamento periferico fa crescere bruscamente la dispersione delle velocità dei marcatori, si attiva l'indicatore di allarme slittamento $\mathcal{S}(t) \in \{0, 1\}$:

$$
\begin{equation}\label{eq:tactile-friction-cone-slip}
\|\mathbf{f}_t\|_2 \le \mu f_n \;\; (f_n > 0), \qquad
\mathcal{S}(t) = \mathbf{1}\!\left[
\frac{\|\hat{\mathbf{f}}_t(t)\|_2}{\max(\hat{f}_n(t), f_\varepsilon)} > \gamma \mu
\;\;\lor\;\;
\operatorname{Var}_{j \in \mathcal{M}_c}\!\bigl(\dot{\mathbf{d}}_j(t) - \bar{\dot{\mathbf{d}}}(t)\bigr) > \sigma_{\text{slip}}^2
\right]
\end{equation}
$$

| Simbolo | Significato e convenzione dimensionale |
| :--- | :--- |
| $\mathbf{f}_t, \hat{\mathbf{f}}_t(t) \in \mathbb{R}^2$ | Forza tangenziale di contatto vera e stimata (N), ricavabile dalla calibrazione del campo di taglio dell'elastomero o dalla fusione con un sensore di forza al polso |
| $f_n, \hat{f}_n(t) \in \mathbb{R}$ | Forza normale di contatto vera e stimata (N); in assenza di contatto $f_n = 0$ |
| $\mu > 0$ | Coefficiente di attrito statico equivalente tra elastomero e superficie dell'oggetto (adimensionale, influenzato da materiale, umidità e invecchiamento) |
| $f_\varepsilon > 0$ | Piccola soglia positiva al denominatore per evitare divisioni prossime a zero all'inizio o al distacco del contatto (N) |
| $\gamma \in (0, 1)$ | Fattore di margine di sicurezza sul cono di attrito per generare un preallarme prima di violare $\|\mathbf{f}_t\|_2 = \mu f_n$ |
| $\mathcal{M}_c$ | Insieme degli indici dei marcatori attualmente compresi nella regione di contatto effettiva |
| $\dot{\mathbf{d}}_j(t), \bar{\dot{\mathbf{d}}}(t)$ | Velocità tangenziale del $j$-esimo marcatore e velocità tangenziale media in $\mathcal{M}_c$ (m/s o pixel/s) |
| $\operatorname{Var}_{j \in \mathcal{M}_c}(\cdot)$ | Varianza della velocità relativa interna all'area di contatto, che cattura il taglio non uniforme («centro aderente, bordo in micro-slittamento») |
| $\sigma_{\text{slip}}^2 > 0$ | Soglia di varianza dello slittamento tarata sperimentalmente su risoluzione del sensore, durezza dell'elastomero e frequenza di campionamento |
| $\mathbf{1}[\cdot], \mathcal{S}(t) \in \{0, 1\}$ | Funzione indicatrice e flag binario di evento di slittamento (in produzione può essere filtrato in un punteggio continuo di rischio) |

> **Distinzione fisica fondamentale**: nella fase di «slittamento incipiente» (incipient slip), il centro dell'impronta di contatto resta ancora aderente mentre la periferia inizia a cedere, facendo impennare la varianza della velocità relativa tra i marcatori; una volta instauratosi lo **slittamento rigido globale (gross slip)**, invece, tutti i marcatori possono traslare quasi alla stessa velocità e la varianza scende di nuovo: per questo occorre monitorare in parallelo i picchi della velocità media o il criterio sul rapporto delle forze (l'operatore logico «OR» nell'equazione $\eqref{eq:tactile-friction-cone-slip}$).

Il diagramma Mermaid seguente collega i due rami appena descritti (ramo della geometria normale e ramo dello slittamento tangenziale):

```mermaid
flowchart LR
    RAW["Fotogramma RGB visuo-tattile grezzo"] --> DIFF["Sottrazione sfondo a vuoto e filtro frame guasti"]
    DIFF --> PS["Fotometria stereo / lookup table di indentazione"]
    PS --> GRAD["Normali superficiali n e gradienti p, q"]
    GRAD --> POISSON["Risolutore equazione di Poisson (DST / FFT)"]
    POISSON --> HEIGHT["Campo di altezza h(x, y) e proxy forza normale"]
    DIFF --> MARKER["Rilevamento marcatori e tracciamento temporale"]
    MARKER --> DISP["Campo spostamento d_j e varianza velocità relativa"]
    DISP --> SLIP["Margine cono di attrito e indicatore slittamento S(t)"]
    HEIGHT --> SLIP
    HEIGHT --> OUT["Osservazione tattile fusa: geometria + forza + slittamento"]
    SLIP --> OUT
```

## 3. Controllo nella manipolazione ricca di contatti: controllo ibrido posizione/forza, commutazione impedenza/ammettenza e anello di slittamento \{#contact-rich-control}

Ottenuti campo di altezza, stima della forza di contatto e flag di slittamento, il passo successivo è far sì che braccio e dita **rispondano alle forze esterne con la cedevolezza adeguata**. Questa sezione si ricollega direttamente alla legge di impedenza nello spazio operativo ($\tau = J(q)^\top F$) e ai principi del controllo di ammettenza introdotti in [6. Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control), traducendo in equazioni eseguibili «come separare gli assi controllati in forza da quelli in posizione», «quando commutare tra impedenza e ammettenza» e «come pilotare la forza di presa a partire dagli eventi di slittamento».

### 3.1 Matrice di selezione nel controllo ibrido posizione/forza di Raibert–Craig \{#hybrid-force-position}

Durante la pulizia di un piano, lo scorrimento lungo una guida o l'inserimento albero-foro, i vincoli fisici sui diversi gradi di libertà del compito sono ortogonali: lungo la normale alla superficie occorre controllare la forza, mentre lungo il piano tangente di scorrimento occorre controllare posizione o velocità. Il **controllo ibrido posizione/forza (hybrid position/force control)** (Raibert & Craig, 1981) introduce nel sistema di riferimento del compito/cedevolezza $\{C\}$ una **matrice di selezione (selection matrix)** diagonale $S$ che partiziona esplicitamente lo spazio di controllo in due sottospazi ortogonali complementari di forza e posizione:

$$
\begin{equation}\label{eq:tactile-hybrid-selection}
\boldsymbol{\tau} = J_c(q)^\top \Bigl[
S\,\mathbf{f}_{\text{cmd}} + (I_6 - S)\,\bigl(K_x \mathbf{e}_x + D_x \dot{\mathbf{e}}_x + \mathbf{f}_{\text{ff}}\bigr)
\Bigr] + \mathbf{h}(q, \dot{q}), \qquad
S = \operatorname{diag}(s_1, \dots, s_6), \;\; s_i \in \{0, 1\}
\end{equation}
$$

| Simbolo | Significato e convenzione dimensionale |
| :--- | :--- |
| $\boldsymbol{\tau} \in \mathbb{R}^{n_q}$ | Vettore dei comandi di coppia ai giunti ($n_q$ gradi di libertà articolari) |
| $J_c(q) \in \mathbb{R}^{6 \times n_q}$ | Jacobiano geometrico dell'estremità espresso nel sistema di riferimento del compito/cedevolezza $\{C\}$ |
| $S \in \mathbb{R}^{6 \times 6}$ | Matrice di selezione diagonale binaria: $s_i = 1$ seleziona un asse controllato in forza, $s_i = 0$ un asse controllato in posizione/orientamento, con $S(I_6 - S) = \mathbf{0}$ |
| $I_6 \in \mathbb{R}^{6 \times 6}$ | Matrice identità $6 \times 6$ |
| $\mathbf{f}_{\text{cmd}} \in \mathbb{R}^6$ | Wrench desiderato nel sottospazio di forza (tipicamente $\mathbf{f}_{\text{cmd}} = \mathbf{f}_d + K_{fp}(\mathbf{f}_d - \hat{\mathbf{f}}_c)$, comprensivo di forza desiderata e feedback d'errore) |
| $\mathbf{e}_x, \dot{\mathbf{e}}_x \in \mathbb{R}^6$ | Errore di posa nel sottospazio di posizione ($\mathbf{x}_d - \mathbf{x}$, con parte rotazionale espressa come vettore d'errore su $\mathrm{SO}(3)$) ed errore di velocità, coerenti con le convenzioni di [6.4 Controllo di impedenza nello spazio operativo](/docs/foundations/controllers/impedance-force-control) |
| $K_x, D_x \in \mathbb{R}^{6 \times 6}$ | Matrici diagonali definite positive di rigidezza e smorzamento nel sottospazio di posizione (assi traslazionali e rotazionali hanno dimensioni fisiche diverse e vanno tarati separatamente; simboli coerenti con la sezione 6.4 citata) |
| $\mathbf{f}_{\text{ff}} \in \mathbb{R}^6$ | Termine di feedforward per dinamica nota o attrito atteso |
| $\mathbf{h}(q, \dot{q}) \in \mathbb{R}^{n_q}$ | Termine di compensazione di gravità, forze di Coriolis e centrifughe |

Nella pratica dell'inserimento albero-foro (peg-in-hole), una ripartizione frequente dell'equazione $\eqref{eq:tactile-hybrid-selection}$ assegna la **direzione dell'asse di inserimento** a bassa rigidezza o controllo di forza (evitando l'incastro rigido quando lo spallamento urta il bordo del foro), mantenendo invece una ricerca cedevole sui piani di correzione dell'eccentricità e sugli angoli di inclinazione grazie alle coppie di bordo stimate dal tatto; non appena la percezione tattile o il sensore a 6 assi segnala un picco improvviso della forza laterale di impuntamento, si riduce il riferimento di spinta e si attiva una piccola esplorazione a spirale o in inclinazione.

### 3.2 Commutazione impedenza/ammettenza nello spazio operativo e anello di forza di presa su slittamento \{#impedance-admittance-slip-loop}

Lo schema di Raibert–Craig presuppone di conoscere in anticipo la normale del vincolo; nei **transitori di primo impatto, su superfici a curvatura variabile o nella transizione improvvisa dallo spazio libero al contatto**, una commutazione rigida di $S$ può innescare oscillazioni a gradino. In questi casi si preferiscono il **controllo di impedenza** (Hogan, 1985; si vedano le sezioni 6.2–6.4 di [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control)) e il **controllo di ammettenza (admittance control)** (sezione 6.5 del medesimo capitolo):

- **Piattaforme con interfaccia in coppia (es. QDD a basso rapporto di riduzione o bracci collaborativi con sensori di coppia ai giunti)**: eseguono direttamente la legge di **controllo di impedenza nello spazio operativo (task-space impedance control)**, ricevendo l'errore di posa e generando un wrench virtuale mappato poi alle coppie di giunto tramite $J^\top$, risultando naturalmente passive e stabili agli urti ad alta frequenza.
- **Piattaforme con interfaccia in posizione/velocità (es. la maggior parte dei bracci industriali e delle mani robotiche articolate con servi ad anello chiuso di posizione)**: eseguono un anello esterno di **controllo di ammettenza**, integrando lo scostamento della forza esterna misurata per generare una traiettoria di riferimento cedevole $\mathbf{x}_c$ affidata poi al regolatore interno di posizione:

$$
\begin{equation}\label{eq:tactile-admittance-law}
M_d (\ddot{\mathbf{x}}_c - \ddot{\mathbf{x}}_d) + D_d (\dot{\mathbf{x}}_c - \dot{\mathbf{x}}_d) + K_d (\mathbf{x}_c - \mathbf{x}_d) = \mathbf{f}_{\text{ext}} - \mathbf{f}_d
\end{equation}
$$

| Simbolo | Significato e nota ingegneristica |
| :--- | :--- |
| $M_d, D_d, K_d \in \mathbb{R}^{6 \times 6}$ | Matrici di massa/inerzia virtuale, smorzamento virtuale e rigidezza virtuale desiderate (definite positive; spesso tarate vicino allo smorzamento critico o leggermente sovrasmorzate per evitare rimbalzi) |
| $\mathbf{x}_d, \dot{\mathbf{x}}_d, \ddot{\mathbf{x}}_d \in \mathbb{R}^6$ | Posa, velocità e accelerazione nominali desiderate fornite dal pianificatore o dalla politica (componenti rotazionali espresse nello spazio tangente dell'algebra di Lie) |
| $\mathbf{x}_c, \dot{\mathbf{x}}_c, \ddot{\mathbf{x}}_c \in \mathbb{R}^6$ | Posa, velocità e accelerazione di riferimento cedevoli inviate al servo interno di posizione/velocità dopo il filtro di ammettenza |
| $\mathbf{f}_{\text{ext}} \in \mathbb{R}^6$ | Wrench (forza-coppia generalizzata) esterno misurato tramite ricostruzione visuo-tattile normale/tangenziale o sensore di forza/coppia a 6 assi sul polso (depurato da offset e gravità) |
| $\mathbf{f}_d \in \mathbb{R}^6$ | Wrench di interazione desiderato (impostato a $\mathbf{0}$ nello spazio libero o in modalità puramente cedevole) |

Verifica intuitiva del segno nell'equazione $\eqref{eq:tactile-admittance-law}$: se $\mathbf{f}_d = \mathbf{0}$ e un oggetto spinge l'estremità lungo $+z$ ($f_{\text{ext}, z} > 0$), a regime $K_d(x_{c,z} - x_{d,z}) = f_{\text{ext}, z} > 0$, quindi il riferimento $\mathbf{x}_c$ arretra lungo $+z$ scaricando la forza di contatto. **Avvertenza ingegneristica**: su ambienti molto rigidi (es. un tavolo metallico), una $M_d$ troppo piccola o un ritardo apprezzabile sul segnale di forza portano facilmente l'anello esterno di ammettenza a oscillazioni ad alta frequenza; è indispensabile abbinare filtraggio passa-basso, un limite inferiore di inerzia virtuale e saturazioni di sicurezza (si veda la sezione 6.7 sui limiti di sicurezza di [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control)).

Nella presa con dita multiple o pinze parallele su oggetti a coefficiente di attrito incognito, occorre sovrapporre un **anello di forza di presa attivato dallo slittamento**, così da cercare dinamicamente la forza normale minima sufficiente tra «evitare la caduta» e «evitare lo schiacciamento»:

$$
\begin{equation}\label{eq:tactile-slip-grip-loop}
F_n^{\text{ref}}(t + \Delta t) = \operatorname{clip}\!\Bigl(
F_n^{\text{ref}}(t) + k_s \mathcal{S}(t)\,\Delta t - k_r \bigl(1 - \mathcal{S}(t)\bigr)\bigl(F_n^{\text{ref}}(t) - F_{\min}\bigr)\Delta t,\;
F_{\min},\; F_{\max}
\Bigr)
\end{equation}
$$

| Simbolo | Significato e convenzione dimensionale |
| :--- | :--- |
| $F_n^{\text{ref}}(t) \in \mathbb{R}$ | Forza normale di serraggio bersaglio corrente delle dita o della pinza (N) |
| $\Delta t > 0$ | Periodo di aggiornamento del controllo (s), allineato al ritmo reale della stima tattile di slittamento o dell'anello esterno di forza |
| $\mathcal{S}(t) \in \{0, 1\}$ | Flag di attivazione slittamento proveniente dall'equazione $\eqref{eq:tactile-friction-cone-slip}$ (sostituibile in modo continuo con una confidenza di slittamento) |
| $k_s > 0$ | Pendenza di incremento della forza di serraggio allo slittamento (N/s), che determina la rapidità di arresto dello scivolamento |
| $k_r > 0$ | Coefficiente di rilassamento lento in assenza di slittamento ($\text{s}^{-1}$; nell'implementazione discreta deve soddisfare $0 < k_r \Delta t < 1$), per evitare schiacciamenti prolungati |
| $F_{\min}, F_{\max}$ | Forza minima di mantenimento e limite massimo di sicurezza consentiti (N): il primo garantisce l'osservabilità tattile di base, il secondo protegge oggetti fragili e attuatori |
| $\operatorname{clip}(\cdot, F_{\min}, F_{\max})$ | Operatore di saturazione rigida |

Nel deployment reale dell'equazione $\eqref{eq:tactile-slip-grip-loop}$ si aggiunge di solito una **finestra di mantenimento con isteresi (dwell timer)**: dopo ogni incremento di forza innescato da uno slittamento si sospende il rilassamento per alcuni cicli, prevenendo cicli limite «rilascio–slittamento–serraggio» al confine del cono di attrito.

```mermaid
flowchart TB
    PLAN["Compito / VLA superiore: posa x_d, forza f_d, selezione S"] --> GATE{"Interfaccia attuatore e stato contatto"}
    TACT["Visuo-tattile e F/T 6 assi: f_ext, flag slittamento S(t)"] --> SLIPCTRL["Anello forza presa su slittamento F_n_ref"]
    TACT --> GATE
    SLIPCTRL --> LIMIT["Limiti sicurezza: forza max / coppia max / recupero perdita contatto"]
    GATE -->|"Piattaforma controllabile in coppia"| HYBRID["Raibert-Craig ibrido o impedenza spazio operativo"]
    GATE -->|"Piattaforma ad anello di posizione"| ADMIT["Filtro ammettenza esterno -> riferimento cedevole x_c"]
    ADMIT --> PD["Servo interno posizione / velocità"]
    HYBRID --> LIMIT
    PD --> LIMIT
    LIMIT --> ROBOT["Attuazione braccio e mano articolata"]
    ROBOT -->|"Encoder + deformazione elastomero"| TACT
```

## 4. Teleoperazione di mani robotiche articolate e retargeting tramite punti chiave / vettori \{#dexterous-retargeting}

Rispetto a una pinza a due dita con un solo grado di libertà, una **mano robotica articolata multi-dito** (6–20+ gradi di libertà; si vedano [Struttura meccanica e scelta degli attuatori](/docs/foundations/hardware/placeholder) e il confronto tra le due linee ORCA Hand / LEAP Hand in [Ecosistema hardware robotico open source](/docs/foundations/hardware/open-source-hardware-ecosystem)) incontra nella raccolta dati in teleoperazione e nel trasferimento di dimostrazioni un ostacolo centrale: **dimensioni ossee cinematiche, disposizione degli assi articolari, angolo di opposizione del pollice e numero di gradi di libertà della mano umana non corrispondono uno-a-uno a quelli della mano robotica.** Copiare direttamente gli angoli articolari umani dimensione per dimensione (mapping nello spazio dei giunti) porta spesso a una chiusura imprecisa dei polpastrelli o a frequenti autocollisioni; per questo industria e ricerca adottano comunemente il **retargeting cinematico tramite cinematica inversa su punti chiave / vettori (keypoint / vector IK retargeting)**.

L'idea di base consiste nell'allineare nello spazio operativo i **vettori funzionali** (come i vettori dal palmo a ciascun polpastrello oppure i **vettori relativi di pinza** tra punta del pollice e punta di indice/medio/anulare, dando priorità alla semantica di opposizione delle dita) e risolvere nello spazio dei giunti un problema di ottimizzazione vincolato con regolarizzazione temporale e anti-collisione:

$$
\begin{equation}\label{eq:tactile-ik-retargeting}
\mathbf{q}_t^\* = \arg\min_{\mathbf{q} \in [\mathbf{q}_{\min}, \mathbf{q}_{\max}]}
\left[
\sum_{i \in \mathcal{V}} w_i \bigl\|\mathbf{v}_i^{\text{robot}}(\mathbf{q}) - \beta_i \mathbf{v}_i^{\text{human}}(t)\bigr\|_2^2
+ \lambda_{\text{sm}} \|\mathbf{q} - \mathbf{q}_{t-1}^\*\|_2^2
+ \lambda_{\text{col}} \sum_{(a, b) \in \mathcal{P}} \max\!\bigl(0,\, d_{\text{safe}} - d_{ab}(\mathbf{q})\bigr)^2
\right]
\end{equation}
$$

| Simbolo | Significato e nota ingegneristica |
| :--- | :--- |
| $\mathbf{q} \in \mathbb{R}^{n_h}$ | Vettore degli angoli dei giunti attuati indipendenti della mano robotica articolata (per dita sotto-attuate o accoppiate da cinematismi, i giunti passivi seguono la relazione di accoppiamento nella cinematica diretta) |
| $[\mathbf{q}_{\min}, \mathbf{q}_{\max}]$ | Vincolo a scatola dei limiti software di giunto, mantenuto con margine di sicurezza rispetto ai finecorsa meccanici |
| $\mathbf{q}_t^\*, \mathbf{q}_{t-1}^\*$ | Angoli di giunto bersaglio ottimi al passo di controllo corrente e al passo precedente |
| $\mathcal{V}$ | Insieme dei vettori chiave del compito (es. vettori palmo-polpastrello, vettore di pinza pollice–indice, vettori di spaziatura relativa tra dita adiacenti) |
| $\mathbf{v}_i^{\text{robot}}(\mathbf{q}) \in \mathbb{R}^3$ | $i$-esimo vettore del compito calcolato tramite cinematica diretta (FK) della mano robotica (espresso nel sistema di riferimento comune del palmo) |
| $\mathbf{v}_i^{\text{human}}(t) \in \mathbb{R}^3$ | Corrispondente vettore del compito della mano umana estratto da motion capture / guanto VR / stima visiva della posa (allineato rigorosamente agli assi del palmo del robot) |
| $\beta_i > 0$ | Fattore di scala morfologico (compensa le differenze di larghezza del palmo e lunghezza delle falangi tra mano umana e mano meccanica, evitando pinze premature nel vuoto o compenetrazioni eccessive) |
| $w_i > 0$ | Peso di inseguimento di ciascun vettore del compito (nelle prese di precisione si aumenta spesso il peso del vettore di opposizione pollice–indice) |
| $\lambda_{\text{sm}} > 0$ | Peso di regolarizzazione temporale (attenua tremolii nello spazio nullo ridondante e amplificazione del rumore; va scalato coerentemente con $w_i$ e con il quadrato delle lunghezze) |
| $\mathcal{P}$ | Insieme delle coppie geometriche di link/falangi da verificare per autocollisione o interferenza tra dita (inclusi polpastrello-polpastrello e polpastrello-palmo) |
| $d_{ab}(\mathbf{q})$ | Distanza con segno tra i volumi di collisione del link $a$ e del link $b$ (positiva se separati, negativa se compenetrati) |
| $d_{\text{safe}} > 0, \lambda_{\text{col}} > 0$ | Soglia minima di sicurezza geometrica e peso della penalità quadratica di compenetrazione |

```mermaid
flowchart LR
    CAP["Ingresso: guanto VR / mocap ottico / stima visiva mano"] --> KP["Estrazione punti chiave e allineamento al palmo"]
    KP --> VEC["Vettori funzionali e scala morfologica beta_i"]
    VEC --> OPT["Ottimizzazione IK vincolata"]
    OPT --> MAP["Mappatura giunti accoppiati / sotto-attuati e limiti velocità"]
    MAP --> HAND["Attuatori di base della mano articolata"]
    TAC["Feedback visuo-tattile ai polpastrelli (opzionale)"] -->|"Correzione sovrapressione / slittamento"| MAP
```

Nell'ingegneria del retargeting per mani robotiche articolate, tre categorie di insidie fanno fallire sull'hardware reale risultati che offline appaiono corretti:

1. **Disallineamento morfologico e «pinza sospesa nel vuoto / pinza in compenetrazione»**: se si applica meccanicamente un unico fattore di scala $\beta$ a tutti i vettori, quando il pollice meccanico è proporzionalmente più corto di quello umano la mano umana risulta già chiusa mentre i polpastrelli robotici lasciano ancora uno spazio vuoto; viceversa, con una mano robotica più grande, il comando spinge le punte a comprimersi l'una dentro l'altra. In pratica si **tara $\beta_i$ separatamente per il vettore di pinza** e, una volta stabilito il contatto, si affida la forza di serraggio al feedback tattile o di corrente.
2. **Autocollisioni e penetrazioni geometriche**: il termine di penalità morbida nell'equazione $\eqref{eq:tactile-ik-retargeting}$ può comunque consentire brevi compenetrazioni se $\lambda_{\text{col}}$ è basso o il passo del risolutore è troppo ampio; prima di passare al robot reale conviene eseguire una scansione continua delle coppie di capsule semplificate in MuJoCo o in un verificatore cinematico, prestando particolare attenzione all'accostamento indice/medio e alla traiettoria di adduzione del pollice.
3. **Rumore di tracciamento e disallineamento negli accoppiamenti sotto-attuati**: la stima visiva monoculare della mano tende a saltare fotogrammi in caso di occlusione; oltre allo smoothing $\lambda_{\text{sm}}$ e al filtraggio passa-basso, se la mano adotta trasmissioni a tendini o leveraggi sotto-attuati occorre modellare nei vincoli IK il rapporto di accoppiamento (mimic ratio) e la saturazione della corsa motore, evitando di inviare ripetutamente pose irraggiungibili agli attuatori.

## 5. Compromessi nella simulazione tattile e integrazione nelle politiche multimodali \{#tactile-sim-and-policies}

### 5.1 Confronto tra simulazione ottica basata su rendering, lookup table calibrate ed elastomeri continui \{#tactile-simulation-tradeoffs}

Addestrare su larga scala politiche con ingressi tattili in simulazione o validare anelli chiusi di controllo impone il classico compromesso triangolare tra **fedeltà fisica — throughput di calcolo — divario Sim2Real**. La tabella seguente confronta qualitativamente tre paradigmi principali di simulazione visuo-tattile (senza riportare frame rate o tassi di successo non riprodotti localmente):

| Paradigma di simulazione | Approccio rappresentativo | Principio di modellazione | Geometria normale e texture | Forza tangenziale / slittamento marcatori | Costo di calibrazione e modellazione | Profilo di throughput computazionale | Principale divario Sim2Real e fase d'uso consigliata |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Simulazione ottica basata su rendering** | **TACTO** (Wang et al., 2022) | Il motore fisico (es. PyBullet) fornisce le pose di contatto e un renderer off-screen rasterizza profondità e luci multicolore per sintetizzare l'immagine | Genera con facilità profili locali ad alta risoluzione e mappe di profondità | Le pose di corpi rigidi non includono la reale deformazione di taglio dell'elastomero; richiede regole approssimate o modelli surrogati | Basso–medio (basta configurare materiali ottici, direzioni delle luci e parametri della camera) | Dipende dalla pipeline di rendering GPU/CPU; più veloce dei FEM ma molto più lento di passi fisici puramente a stato ridotto | Ombreggiature ottiche diverse da diffusione non uniforme e creep dell'elastomero reale; ideale per prototipazione rapida, pre-addestramento visuo-tattile e costruzione di curriculum |
| **Simulazione calibrata da dati / lookup table** | **Taxim** (Si & Yuan, 2022) | Usa pochi campioni reali di indentazione per costruire un modello di lookup/mappatura ottica «altezza/gradiente di contatto → immagine RGB», unito a un'approssimazione della deformazione elastomerica (es. sovrapposizione multistrato) | Colorimetria e risposta ottica molto vicine a quelle del sensore reale | Può sovrapporre un modello di spostamento marcatori sull'approssimazione di deformazione, ma grandi tagli e isteresi complessi restano difficili da riprodurre appieno | Medio (richiede la raccolta di campioni di calibrazione come indentazioni sferiche sul sensore target reale) | Operazioni di lookup e calcolo locale su immagini leggere, adatte a sintesi batch offline e RL su scala medio-piccola | Va ricalibrato al cambio di lotto del sensore, usura o ri-rivestimento della membrana; adatto ad allineamento dati su hardware specifico (es. GelSight) e fine-tuning di politiche |
| **Accoppiamento elastomero continuo / elementi finiti** | Simulazione FEM o contatto elastico accoppiato | Risolve direttamente le leggi costitutive dell'elastomero, la complementarità del contatto a grandi deformazioni e il campo di attrito di Coulomb, pilotando poi l'uscita ottica o dei marcatori | Cattura indentazioni continue, avvolgimento su spigoli arrotondati ed evoluzione dell'area di contatto | Massima fedeltà teorica: riproduce esplicitamente adesione parziale, micro-slittamento periferico e isteresi tangenziale | Alto (richiede identificazione di parametri iperelastici, attrito e mesh fitta) | Costo per singolo passo massimo; il campionamento parallelo ad alta risoluzione è molto più oneroso rispetto ai primi due paradigmi | Resta comunque limitato da invecchiamento della pellicola reale, rilassamento viscoelastico e microrugosità superficiale; indicato per analisi meccanica fine, verifica di assemblaggi critici o generazione offline di dati Teacher |

> **Strategia pratica combinata**: in ingegneria si porta raramente a termine tutto il ciclo con un solo simulatore tattile. Il percorso più comune è **verificare leggi di controllo, ricompense e interfacce asimmetriche in simulazione fisica di corpi rigidi → introdurre osservazioni tattili leggere di livello TACTO / Taxim per esplorazione della politica e pre-riscaldamento dei codificatori multimodali → allineare la distribuzione ottica e le soglie di slittamento su un numero contenuto di dati reali di teleoperazione o interazione online**. Per un'analisi approfondita di **TACTO**, **Taxim**, **TacEx** (basato su FEM per corpi deformabili IPC su GPU), della pelle magnetica intercambiabile senza colla **AnySkin** e delle due matrici di selezione, consultare il capitolo dedicato [Simulazione visuo-tattile e pelli tattili open source](./tactile-simulation-and-skins).

### 5.2 Modelli ingegneristici per integrare le rappresentazioni tattili nelle politiche RL e VLA \{#multimodal-policy-integration}

Riprendendo un caso classico già documentato nel sito: gli studi di [OpenAI sulle mani robotiche articolate](/docs/introduction/history) (rotazione in-mano di un cubo nel 2018, arXiv:1808.00177; risoluzione del cubo di Rubik con una mano nel 2019, arXiv:1910.07113) si sono basati principalmente su **PPO** (si veda l'[algoritmo PPO](/docs/foundations/rl-for-robotics/ppo)) combinato con Domain Randomization su larga scala, visione esterna e propriocezione per il trasferimento su hardware reale, senza dipendere da una pelle visuo-tattile ad alta risoluzione. Questo offre una lezione ingegneristica preziosa: **nella manipolazione di corpi rigidi ben osservabili da più telecamere, sola visione + propriocezione + Domain Randomization sono già molto efficaci; ma appena si entra in compiti con forte occlusione, oggetti fragili, inserimenti alla cieca o attrito incognito, l'osservazione tattile diventa la chiave per superare il collo di bottiglia dell'osservabilità.**

Quando si integra il tatto nell'apprendimento per rinforzo (PPO / [SAC](/docs/foundations/rl-for-robotics/sac)), nell'[apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (in cinese) o nelle [politiche VLA](/docs/foundations/vla/vla-intro), si adottano principalmente quattro schemi di fusione modale:

1. **Fusione di codifica immagine a livello pixel (Early / Mid Visual-Tactile Fusion)**: i fotogrammi tattili RGB e le immagini dal polso/terza persona vengono codificati separatamente in token da CNN o ViT leggeri, concatenati con lo stato propriocettivo e passati alla testa d'azione o a politiche a diffusione / action chunking. Il vantaggio è preservare l'intera trama del contatto; lo svantaggio è il rischio di overfitting su colore di fondo dell'elastomero, polvere o graffi di illuminazione (prima del deployment è buona norma applicare sottrazione dello sfondo e augmentation casuali di luminosità/tinta).
2. **Rappresentazione esplicita di geometria e flusso dei marcatori (Geometric / Flow Tokens)**: la pipeline della sezione 2 estrae dapprima grandezze statistiche a bassa dimensionalità (area di contatto, centroide della profondità di indentazione, stima della forza normale/tangenziale, taglio medio e varianza della velocità relativa), passandole poi alla politica. Offre maggiore robustezza tra lotti diversi di sensori e nel passaggio Sim2Real, al prezzo di rinunciare a parte della semantica di texture fine.
3. **Integrazione gerarchica a doppia frequenza (Slow Policy + Fast Reflex)**: poiché l'inferenza di un modello VLA gira spesso tra pochi Hz e qualche decina di Hz, non bisogna mai far attendere la risposta del modello grande per la soppressione dello slittamento ad alta frequenza o la limitazione delle forze di contatto. Un'architettura molto più affidabile prevede che **la politica VLA/RL a bassa frequenza generi la traiettoria nominale e la forza/rigidezza desiderata, mentre l'anello di controllo ad alta frequenza legga direttamente le equazioni $\eqref{eq:tactile-friction-cone-slip}$ e $\eqref{eq:tactile-slip-grip-loop}$ per eseguire in millisecondi anti-slittamento e cedimento in ammettenza** (in piena coerenza con la stratificazione di sicurezza di [6. Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control)).
4. **Actor-Critic asimmetrico (Privileged Contact State)**: durante l'addestramento in simulazione, il Critic accede alle forze di contatto esatte, al coefficiente di attrito locale e alla posa vera dell'oggetto, mentre l'Actor riceve soltanto propriocezione, storia delle osservazioni e rappresentazioni tattili degradate disponibili al deployment (es. marcatori rumorosi o mappe di contatto grossolane), riducendo la dipendenza della politica da misure di forza ideali.

## 6. Modalità di guasto tipiche e checklist ingegneristica prima del deployment su robot reale \{#failure-modes-checklist}

| Modalità di guasto | Sintomo tipico sul campo | Direzione di analisi della causa radice | Misure ingegneristiche di mitigazione |
| :--- | :--- | :--- | :--- |
| **Usura dell'elastomero, delaminazione o isteresi dell'indentazione** | L'immagine a vuoto mostra immagini fantasma; il campo di altezza presenta falsi rilievi senza contatto | Graffi alla pellicola riflettente causati da pezzi affilati, invecchiamento del silicone o bolle d'incollaggio | Introdurre un controllo di integrità a vuoto e ricalibrazioni periodiche; adottare cappucci sostituibili rapidamente (stile DIGIT) |
| **Infiltrazioni di luce e artefatti da riflesso speculare** | In ambienti molto illuminati la mappa delle normali deriva e compaiono falsi picchi di contatto | Fessure nella schermatura del guscio o distacco locale del rivestimento riflettente | Rinforzare la sigillatura ottica; rilevare saturazioni anomale dei pixel e riacquisire automaticamente il riferimento a vuoto |
| **Deriva a bassa frequenza nell'integrazione di Poisson** | Un piano di contatto appare ricostruito come «rampa curva» o si solleva lentamente nel complesso | Bias sistematico di zero nei gradienti della fotometria stereo o della lookup table | Imporre la condizione al contorno $\left.h\right\vert_{\partial\Omega}=0$, azzeramento differenziale a vuoto e filtraggio passa-alto / appiattimento dei bordi |
| **Perdita di tracciamento dei marcatori o mancato rilevamento dello slittamento globale** | Sotto grandi deformazioni o sfregamenti rapidi il campo di velocità salta e la varianza crolla all'improvviso | Occlusione, frame rate insufficiente o affidamento esclusivo alla varianza trascurando lo slittamento rigido globale | Mettere in parallelo il rapporto di forza sul cono di attrito e i picchi della velocità media (equazione $\eqref{eq:tactile-friction-cone-slip}$), con fallback su perdita di tracciamento |
| **Disallineamento dei timestamp tra flussi a frequenze diverse** | Nei transitori di contatto si attiva «prima il controllo di forza e poi compare l'indentazione», oppure oscillazioni in ritardo | Accodamento nei buffer USB del sensore visuo-tattile e mancata sincronizzazione con encoder di giunto o camera al polso | Unificare la sorgente di clock hardware o monotona; scartare i fotogrammi scaduti e verificare età del frame e frequenza prima della fusione |
| **Oscillazione di ammettenza/controllo ibrido o urto alla commutazione rigido–cedevole** | All'impatto su superficie dura il braccio vibra o interviene l'arresto di emergenza per sovracorrente | Rigidezza $K_d$ troppo elevata, massa virtuale $M_d$ troppo piccola, ritardo sul segnale di forza o commutazione brusca di $S$ | Applicare rampe morbide su rigidezza e forza desiderata, aumentare rapporto di smorzamento e filtraggio, rispettare limiti rigidi di forza/coppia |
| **Autocollisione o sovrapressione morfologica nel retargeting** | I polpastrelli reali si sfregano tra loro, i motori sotto-attuati vanno in stallo o l'oggetto viene schiacciato | Fattore di scala $\beta_i$ disallineato, $\lambda_{\text{col}}$ troppo piccolo o rapporto di accoppiamento ignorato | Tarare separatamente la scala del vettore di pinza, verificare le distanze tra link in simulazione e sovrapporre limiti di forza tattili o di corrente |
| **Divario di dominio taglio/ottica nel Sim2Real** | Una politica tattile addestrata in simulazione segnala falsi slittamenti continui o manca la presa sul robot reale | Le immagini renderizzate non coprono graffi reali e luce non uniforme, oppure attrito e viscoelasticità differiscono | Preferire immagini differenziali rispetto al vuoto o caratteristiche geometriche/di flusso, con fine-tuning tramite pochi dati reali e domain randomization |

**Checklist minima in 6 punti prima della messa in servizio su robot reale**:

1. **Autoverifica a vuoto e su indentazione standard**: all'avvio verificare che media e varianza dell'immagine differenziale a vuoto rientrino nell'intervallo nominale; premere con una punta sferica o un blocchetto a gradino di geometria nota per confermare il verso del gradiente e il segno della profondità normale.
2. **Controllo su timestamp ed età dei frame**: accertarsi che `header.stamp` del flusso visuo-tattile, della telecamera sul polso e degli encoder di giunto cresca in modo monotono e senza code lunghe di buffer arretrati.
3. **Verifica a doppio canale di micro-slittamento e slittamento globale**: su un provino robusto indurre manualmente micro-slittamenti e trascinamenti rapidi, verificando la latenza d'allarme dell'equazione $\eqref{eq:tactile-friction-cone-slip}$ e l'efficacia della saturazione dell'equazione $\eqref{eq:tactile-slip-grip-loop}$ senza oscillazioni ripetute.
4. **Confini di sicurezza del controllo**: verificare che negli scenari a contatto rigido siano attivi la forza normale massima $F_{\max}$, i limiti di coppia ai giunti, il tetto di velocità e la «modalità di recupero su perdita di contatto».
5. **Prova a vuoto (dry-run) del retargeting e dei limiti di giunto**: riprodurre integralmente a vuoto e in simulazione le traiettorie di teleoperazione previste, controllando i limiti software, la distanza minima di autocollisione e la sincronia delle dita accoppiate.
6. **Integrazione graduale a bassa velocità**: procedere rigorosamente per fasi «movimento libero a vuoto → prova di presa su oggetto morbido → assemblaggio cedevole su contatto rigido → subentro della politica ad anello chiuso», registrando a ogni livello i log di fotogrammi tattili, wrench e traiettorie di giunto per l'analisi a posteriori.

## 7. Riferimenti interni, bibliografia e esercizi \{#references-and-exercises}

**Approfondimenti nel sito** (i moduli contrassegnati come «solo in cinese» si aprono in lingua originale con avviso di traduzione):

- **Basi di percezione e calibrazione**: [Panoramica su localizzazione, tatto e sistemi di percezione](./placeholder) · [Simulazione visuo-tattile e pelli tattili open source](./tactile-simulation-and-skins) · [Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation)
- **Controllo del contatto e cinematica**: [6. Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) · [Introduzione ai controllori](/docs/foundations/controllers/intro) · [Cinematica e trasformazioni di coordinate](/docs/foundations/robotics-and-ros2/kinematics_transform) (solo in cinese) · [Implementazione FK/IK](/docs/foundations/robotics-and-ros2/fk_ik_implementation) (solo in cinese)
- **Hardware, simulazione e apprendimento delle politiche**: [Struttura meccanica e scelta degli attuatori](/docs/foundations/hardware/placeholder) · [Ecosistema hardware robotico open source](/docs/foundations/hardware/open-source-hardware-ecosystem) · [Introduzione alla simulazione MuJoCo](/docs/foundations/simulation/mujoco) · [Algoritmo PPO](/docs/foundations/rl-for-robotics/ppo) · [Algoritmo SAC](/docs/foundations/rl-for-robotics/sac) · [Apprendimento per imitazione](/docs/foundations/rl-for-robotics/imitation-learning) (solo in cinese) · [Serie sui modelli VLA](/docs/foundations/vla/vla-intro) · [VLA Capitolo 15: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Capitolo 17: Frontiere dei VLA force-aware e visuo-tattili (Sparsh, ForceVLA e Tactile-VLA)](/docs/foundations/vla/tactile-and-force-aware-vla)
- **Progetti pratici e contesto storico**: [Panoramica serie bracci robotici](/docs/practices/robot-arm/placeholder) · [Breve storia dell'IA incarnata (inclusi i casi OpenAI 2018/2019 con mani robotiche articolate)](/docs/introduction/history)

**Riferimenti bibliografici classici (solo principi e fonti verificate)**

1. **Woodham, R. J. (1980).** *Photometric method for determining surface orientation from multiple images.* — Fonda il principio della fotometria stereo per ricostruire le normali superficiali da più direzioni di illuminazione (equazione $\eqref{eq:tactile-photometric-stereo}$).
2. **Raibert, M. H., & Craig, J. J. (1981).** *Hybrid Position/Force Control of Manipulators.* — Introduce il framework classico che scompone i sottospazi di posizione e forza nel sistema di vincolo mediante una matrice di selezione ortogonale (equazione $\eqref{eq:tactile-hybrid-selection}$).
3. **Hogan, N. (1985).** *Impedance Control: An Approach to Manipulation.* — Formula la teoria del controllo di impedenza per modellare l'interazione dell'estremità tramite una relazione controllabile di rigidezza, smorzamento e inerzia virtuali.
4. **Yuan, W., Dong, S., & Adelson, E. H. (2017).** *GelSight: High-Resolution Robot Tactile Sensors for Estimating Geometry and Force.* — Descrive in modo sistematico il paradigma GelSight basato su rivestimento elastomerico, illuminazione laterale RGB, ricostruzione fotometrica stereo e analisi dello slittamento tramite marcatori.
5. **Lambeta, M., et al. (2020).** *DIGIT: A Novel Design for a Low-Cost Compact High-Resolution Tactile Sensor with Application to In-Hand Manipulation.* — Propone il design compatto, modulare e a basso costo del sensore visuo-tattile DIGIT per l'integrazione sui polpastrelli.
6. **Wang, S., Lambeta, M., Chou, P.-W., & Calandra, R. (2022).** *TACTO: A Fast, Flexible, and Open-Source Simulator for High-Resolution Vision-Based Tactile Sensors.* — Framework open-source basato su rendering per la simulazione di sensori visuo-tattili ad alta risoluzione.
7. **Si, Z., & Yuan, W. (2022).** *Taxim: An Example-Based Simulation Model for GelSight Tactile Sensors.* — Metodo di simulazione per sensori GelSight basato su campioni reali di indentazione e mappatura ottica.
8. **OpenAI (2018, 2019).** [Learning Dexterous In-Hand Manipulation](https://arxiv.org/abs/1808.00177) (2018) e [Solving Rubik's Cube with a Robot Hand](https://arxiv.org/abs/1910.07113) (2019) — Pietre miliari della manipolazione in-mano con PPO e Domain Randomization su larga scala già documentate nel sito (si veda [Breve storia dell'IA incarnata](/docs/introduction/history)).

**Spunti di riflessione ed esercizi riproducibili su CPU**

1. **Esperimento numerico sull'integrazione di Poisson (solo NumPy/SciPy)**: sintetizzare un campo di altezza emisferico $h_{\text{gt}}(x, y)$, calcolarne il gradiente analitico $(p, q)$ e iniettare diversi livelli di rumore gaussiano a media nulla più un piccolo bias costante $(+b_p, +b_q)$. Implementare con la DST il risolutore discreto di Poisson dell'equazione $\eqref{eq:tactile-poisson-reconstruction}$, osservare il fenomeno di rigonfiamento a bassa frequenza indotto dal bias costante sul piano ricostruito e verificare l'effetto della condizione $\left.h\right|_{\partial\Omega}=0$ e della rimozione della media dal gradiente.
2. **Simulazione dell'anello chiuso attivato dallo slittamento (solo Python)**: costruire un modello di presa a 1 grado di libertà con coefficiente di attrito incognito variabile nel tempo $\mu(t)$ e disturbo tangenziale a gradino; implementare rispettivamente i controllori basati su «sola varianza di velocità relativa», «rapporto sul cono di attrito + varianza in parallelo» e l'equazione $\eqref{eq:tactile-slip-grip-loop}$ «senza isteresi vs con finestra di mantenimento», confrontando le forme d'onda della forza di serraggio all'istante dello slittamento globale e durante il mantenimento stabile.
3. **Esperimento bidimensionale di scala dell'opposizione a tre giunti**: costruire nel piano una «mano umana a due dita» e una «mano robotica a due dita» con proporzioni di lunghezza diverse; confrontare la copia diretta degli angoli articolari con il retargeting IK sul vettore relativo di pinza pollice–indice secondo l'equazione $\eqref{eq:tactile-ik-retargeting}$ per osservare eventuali spazi vuoti o compenetrazioni alla chiusura, e testare il comportamento con ingressi estremi rimuovendo il termine di penalità di collisione ($\lambda_{\text{col}} = 0$).
