---
title: "Simulazione visuo-tattile e pelli tattili open source: TACTO, Taxim, TacEx e AnySkin"
sidebar_position: 7
displayed_sidebar: foundationsOverviewSidebar
toc_max_heading_level: 3
description: "Analisi sistematica dell'evoluzione dei motori di simulazione visuo-tattile e dell'ingegneria delle pelli tattili open source intercambiabili: TACTO con rendering off-screen (PyBullet/PyRender e fork community MuJoCo), Taxim con lookup table ottica polinomiale e sovrapposizione elastica lineare, TacEx con co-simulazione FEM di corpi deformabili IPC su GPU (GIPC / UIPC) in NVIDIA Isaac Sim / Isaac Lab, e AnySkin con 5 magnetometri triassiali MLX90393 disaccoppiati da elastomeri magnetizzati sostituibili senza colla; include diagramma di compromesso fedeltà-throughput, matrici di selezione hardware e simulazione, checklist di diagnostica per usura/deriva termica/deriva di zero/interferenze ferromagnetiche ed esercizi concettuali su sola CPU."
---

# Simulazione visuo-tattile e pelli tattili open source: TACTO, Taxim, TacEx e AnySkin

In [Percezione visuo-tattile e manipolazione con mani articolate](./tactile-and-dexterous-manipulation) abbiamo scomposto, partendo dal singolo sensore e dall'anello chiuso di controllo, la ricostruzione delle normali tramite fotometria stereo di GelSight / DIGIT, l'integrazione di altezza di Poisson, i criteri di slittamento tramite marcatori e il controllo ibrido posizione/forza di Raibert–Craig. Tuttavia, quando un team porta davvero la percezione tattile nell'addestramento RL su larga scala o nella raccolta dati prolungata su robot reale, si scontra subito con due barriere ingegneristiche ancora più impegnative:

1. **In simulazione, come ottenere allo stesso tempo realismo fisico e velocità di campionamento?** La risposta di un sensore ottico tattile unisce deformazioni di contatto micrometriche e illuminazione multicolore non uniforme a grandi deformazioni di taglio dell'elastomero e slittamento dei marcatori — dove si collocano nello spazio fedeltà–throughput il rendering off-screen su corpi rigidi, le lookup table calibrate su campioni e gli elementi finiti (FEM) di corpi deformabili su GPU?
2. **Sull'hardware reale, come gestire l'usura della pelle in silicone e il trasferimento tra istanze diverse?** L'elastomero è un materiale di consumo soggetto ad attrito intenso: non appena si graffia, invecchia o viene sostituito con un nuovo cappuccio, i progetti tradizionali in cui elettronica di misura e pelle sono incollati in modo permanente comportano riparazioni costose e generano una grave deriva di distribuzione delle feature che rende inutilizzabili le politiche già addestrate.

Questo capitolo approfondisce quattro lavori open source rappresentativi — **TACTO**, **Taxim**, **TacEx** (l'evoluzione in tre stadi dei motori di simulazione) e **AnySkin** (pelle tattile magnetica intercambiabile con disaccoppiamento fisico-elettrico) — seguendo il percorso «criticità e compromessi evolutivi → doppia via della simulazione ottica leggera → co-simulazione GPU IPC per corpi deformabili → pelle magnetica intercambiabile → doppia matrice di selezione → diagnostica delle derive sul campo e confini di verifica → collegamenti bidirezionali ed esercizi su sola CPU».

**Prerequisiti consigliati**
- Aver letto [Panoramica su localizzazione, tatto e sistemi di percezione](./placeholder) e [Percezione visuo-tattile e manipolazione con mani articolate](./tactile-and-dexterous-manipulation), acquisendo familiarità con gli strati hardware di GelSight / DIGIT, i gradienti superficiali $(p, q)$, lo slittamento tangenziale dei marcatori e le interfacce di controllo di forza.
- Se si intende integrare la simulazione visuo-tattile nell'apprendimento per rinforzo parallelo su GPU, si consiglia di consultare in parallelo [6. Modelli fondazionali del mondo fisico e guida alla scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models).
- Se si prevede di collegare le osservazioni tattili a politiche multimodali end-to-end, proseguire con [VLA Capitolo 17: Frontiere dei VLA force-aware e visuo-tattili](/docs/foundations/vla/tactile-and-force-aware-vla).

**Obiettivi di questa sezione**
- Comprendere l'evoluzione tecnica in tre stadi della simulazione visuo-tattile — dal «rendering off-screen su pose di corpi rigidi (TACTO)» alla «lookup table ottica polinomiale su campioni con sovrapposizione elastica lineare (Taxim)» fino alla «co-simulazione FEM di corpi deformabili IPC su GPU (TacEx)» — insieme ai relativi compromessi tra calcolo e fedeltà.
- Padroneggiare il significato fisico e i limiti di applicabilità delle quattro formulazioni concettuali: lookup table ottica polinomiale, sovrapposizione di spostamenti in elasticità lineare, potenziale barriera logaritmico $C^2$ IPC e perturbazione di un dipolo magnetico 3D sotto spostamento.
- Chiarire come **AnySkin** consenta sostituzione rapida e generalizzazione zero-shot tra istanze tramite il disaccoppiamento «PCB con 5 magnetometri triassiali `MLX90393` + elastomero magnetizzato sostituibile senza colla», riconoscendone con rigore i vincoli fisici (interferenza ferromagnetica, campi dispersi e bassa risoluzione spaziale).
- Saper formulare piani di implementazione reali in base a tipo di compito, disponibilità di calcolo e costi di manutenzione usando le due matrici di selezione hardware/simulazione e la checklist di diagnostica.

:::note Dichiarazione su evidenze, citazioni e confini di licenza
Questo capitolo osserva rigorosamente le seguenti regole di accuratezza e ingegneria:
1. **Fonti primarie e repository ufficiali verificati voce per voce**: tutti i framework e l'hardware discussi sono redatti attenendosi strettamente agli articoli arXiv primari, alle sedi di pubblicazione e all'architettura dei repository pubblici ufficiali — **TACTO** (`arXiv:2012.08456`, *IEEE RA-L* 2022), **Taxim** (`arXiv:2109.04027`, *IEEE RA-L* 2022), **TacEx** (`arXiv:2411.04776`, 2024) e **AnySkin** (`arXiv:2409.08276`, 2024 / ICRA 2025). **Questo capitolo vieta e non contiene alcun valore fittizio o non riprodotto localmente di FPS di rendering, percentuale d'errore di calibrazione, tasso di successo assoluto cross-sensore o cicli di vita utile su robot reale**.
2. **Dichiarazione sulle formule concettuali didattiche**: le equazioni $\eqref{eq:tsim-taxim-optical-lut}$–$\eqref{eq:tsim-magnetic-dipole-perturbation}$ sono espressioni concettuali didattiche volte a sintetizzare i meccanismi fisici e matematici essenziali con piena coerenza di simboli e dimensioni; per dettagli implementativi specifici (grado dell'espansione polinomiale, topologia delle mesh precalcolate o termini di smorzamento del risolutore) fare riferimento al codice sorgente ufficiale.
3. **Avviso sulle licenze dei repository esterni**: le licenze open source indicate nel testo (come MIT License) riguardano esclusivamente quanto dichiarato pubblicamente nel repository principale indicato; i repository esterni, i sottomoduli e i componenti dipendenti integrati (ad es. GIPC / `libuipc`, FOTS, Taxim, NVIDIA Isaac Sim / Isaac Lab o la documentazione hardware) seguono ciascuno i propri termini di licenza indipendenti. **Prima di un uso commerciale o di una ridistribuzione derivata, verificare sempre i testi integrali `LICENSE` nella radice e nei sottomoduli del commit fissato** (il presente testo non costituisce consulenza legale).
:::

---

## 1. Quadro delle criticità: compromesso fedeltà–throughput e usura della pelle di consumo \{#why-tactile-sim-and-skins}

### 1.1 Il doppio collo di bottiglia nel deployment tattile \{#tactile-deployment-bottlenecks}

Nei compiti puramente cinematici su corpi rigidi e visione RGB, i simulatori moderni eseguono già migliaia di ambienti in parallelo su una singola GPU; appena si introduce la modalità tattile, tuttavia, il passaggio dall'addestramento in simulazione al deployment su robot reale urta simultaneamente contro due colli di bottiglia strutturali:

- **Lato simulazione: conflitto acceso tra fedeltà fisica e throughput di campionamento**. La risposta reale di un sensore visuo-tattile basato su visione nasce dall'accoppiamento stretto di due processi — un **processo meccanico** (grandi deformazioni non lineari di un elastomero iperelastico in silicone sotto pressione normale e attrito tangenziale, evoluzione dell'area di contatto, adesione parziale e micro-slittamento periferico) e un **processo ottico** (illuminazione radente multicolore non uniforme in cavità chiusa, inter-riflessioni interne, riflessi speculari della membrana e occlusione dei marcatori incorporati). Limitarsi a intersezioni geometriche su corpi rigidi e rasterizzazione offre un buon throughput, ma fatica a riprodurre deformazione di taglio e isteresi; risolvere invece direttamente la meccanica del contatto agli elementi finiti (FEM) non lineari moltiplica il costo di calcolo e introduce rischi di compenetrazione o divergenza numerica.
- **Lato hardware reale: la pelle di contatto è un componente soggetto a usura, ma i sensori tradizionali la saldano all'elettronica**. In interazioni prolungate di inserimento, avvitamento, levigatura o presa di spigoli vivi, la superficie tattile subisce inevitabilmente graffi al rivestimento riflettente, strappi del silicone, isteresi da indentazione o distacco di particelle magnetiche. Se la pelle deve essere incollata in modo permanente alla cavità ottica o al PCB, la sua sostituzione invalida spesso l'intera calibrazione o danneggia i circuiti sottostanti; inoltre, variazioni nello spessore della colla e nell'allineamento manuale alterano la distribuzione del segnale dopo il cambio pelle, compromettendo il riutilizzo delle dimostrazioni già raccolte e delle politiche addestrate.

### 1.2 Evoluzione in tre stadi e diagramma fedeltà–throughput \{#fidelity-throughput-tradeoff}

Per affrontare questo doppio collo di bottiglia, la comunità open source si è mossa lungo due direttrici complementari: il **salto progressivo di fedeltà nella simulazione** e il **disaccoppiamento fisico-elettrico della pelle sull'hardware reale**:

```mermaid
flowchart TB
    NEED["Due colli di bottiglia nella manipolazione a contatto: compromesso fedelta-throughput in simulazione e usura della pelle reale"]
    NEED --> S1["Stadio 1: Rendering ottico geometrico off-screen (TACTO / PyBullet + PyRender, fork community MuJoCo)"]
    S1 -->|"Alto throughput e calibrazione semplice, ma privo di grande taglio e isteresi"| S2["Stadio 2: Lookup table ottica polinomiale su campioni + sovrapposizione elastica lineare (Taxim / GelSight)"]
    S2 -->|"Allineamento realistico da poche indentazioni sferiche, ma limitato su grandi deformazioni"| S3["Stadio 3: Co-simulazione FEM corpi deformabili IPC su GPU senza compenetrazione (TacEx / Isaac Lab + GIPC + Taxim / FOTS)"]
    S3 -->|"Alta fedelta di taglio e deformabilità, richiede calcolo NVIDIA GPU"| SIM2REAL["Sfide di deployment reale e manutenzione: usura, delaminazione, deriva di zero e trasferimento tra istanze"]
    NEED -->|"Via hardware reale con disaccoppiamento fisico-elettrico"| SKIN["Pelle tattile magnetica intercambiabile (AnySkin: PCB 5x MLX90393 + elastomero magnetizzato senza colla)"]
    SKIN -->|"Sostituzione rapida tipo cover per telefono, orientata a generalizzazione zero-shot"| SIM2REAL
```

Questo diagramma di compromesso evidenzia un principio di selezione fondamentale: **né la simulazione fisicamente più pesante è sempre la migliore, né lo è il sensore con la massima densità di pixel**. A seconda che ci si trovi nella fase di prototipazione algoritmica, di allineamento ottico al dominio reale, di studio di contatti morbidi con forte taglio o di raccolta dati prolungata su più robot, la toolchain ottimale cambia.

---

## 2. Doppia via della simulazione tattile ottica leggera: TACTO e Taxim \{#tacto-taxim-rendering-lut}

Prima di ricorrere a costosi risolutori FEM per corpi deformabili su GPU, **TACTO** e **Taxim** rappresentano le due vie leggere più classiche e accessibili su workstation convenzionali: la prima fa perno sul **rendering a rasterizzazione off-screen**, la seconda sulla **calibrazione tramite lookup table su campioni reali combinata con approssimazione elastica lineare**.

### 2.1 TACTO: rendering off-screen multi-sorgente guidato dalle pose di contatto rigide \{#tacto-architecture}

**TACTO** (Shaoxiong Wang, Mike Lambeta, Po-Wei Chou, Roberto Calandra, *IEEE Robotics and Automation Letters (RA-L)* 2022, [`arXiv:2012.08456`](https://arxiv.org/abs/2012.08456), repository ufficiale [`facebookresearch/tacto`](https://github.com/facebookresearch/tacto), MIT License) è uno dei simulatori open source più influenti per sensori tattili ad alta risoluzione basati su visione, con supporto nativo alle geometrie di **DIGIT**, **OmniTact** e sensori analoghi.

**Scomposizione dell'architettura centrale**:
1. **Separazione tra fisica e rendering**: il backend fisico (ufficialmente integrato nativamente con **PyBullet**) gestisce l'avanzamento dinamico dei corpi rigidi di robot, oggetto e sensore, il rilevamento delle collisioni e la stima delle forze di contatto; il frontend di rendering basato su **PyRender** (pipeline OpenGL di rasterizzazione off-screen) mantiene una scena locale dedicata al singolo sensore.
2. **Sintesi di profondità e RGB dalle pose di contatto**: quando il motore fisico rileva l'ingresso della mesh dell'oggetto nell'inviluppo elastomerico del sensore (zona di contatto del gel), TACTO aggiorna la posa relativa della mesh nella vista della telecamera off-screen, impiegando sorgenti puntiformi colorate configurabili (che simulano i LED RGB interni di DIGIT / GelSight) e modelli di shading per renderizzare mappa di profondità e immagine RGB tattile sintetica, modulando l'indentazione in base alla forza normale di contatto.
3. **Configurabilità modulare multi-sensore**: tramite file di configurazione YAML è possibile regolare intrinseci della camera, campo visivo, direzione e colore dei LED, immagine di sfondo e rugosità superficiale, montando facilmente più istanze su pinze parallele o mani robotiche articolate multi-dito.

:::note Distinzione trasparente tra upstream ufficiale e fork della community per MuJoCo
Il repository ufficiale `facebookresearch/tacto` è costruito nativamente attorno all'interfaccia fisica **PyBullet**. Se il proprio stack principale adotta **MuJoCo**, la community open source mantiene porting dedicati — ad esempio [`L3S/TACTO-MuJoCo`](https://github.com/L3S/TACTO-MuJoCo) (MIT License) — per collegare geometria e pose di contatto MuJoCo alla pipeline off-screen di TACTO. In fase di scelta ingegneristica occorre distinguere nettamente **upstream ufficiale PyBullet** e **adattamento community MuJoCo**, fissando URL, branch e commit del repository e verificando stato di manutenzione, convenzioni dei sistemi di riferimento e compatibilità di versione con MuJoCo.
:::

**Limiti fisici dell'approssimazione geometrica rigida**:
Il punto di forza di TACTO è la semplicità di configurazione e la facilità di estensione a mesh 3D arbitrarie; tuttavia, i suoi limiti strutturali derivano proprio dall'**approssimazione geometrica rigida con fisica e ottica disaccoppiate**:
- il backend fisico fornisce in genere soltanto profondità di penetrazione rigida e forza risultante, senza risolvere le equazioni costitutive continue dell'elastomero siliconico: i bordi di contatto appaiono quindi spesso come troncature geometriche nette anziché morbide transizioni di avvolgimento attorno agli spigoli (mitigabili con filtraggio di smoothing, ma non rigorosamente fisiche);
- manca una modellazione meccanica esplicita di **grandi deformazioni di taglio, isteresi viscoelastica e micro-slittamento parziale** dell'elastomero, creando un evidente divario meccanico e ottico nei compiti di previsione fine dello slittamento, torsione tangenziale o interazione morbido–morbido;
- anche attenuazione non uniforme della luce interna, scattering nel silicone e graffi da usura della membrana risultano difficili da replicare fedelmente con i soli shader grafici standard.

---

### 2.2 Taxim: lookup table ottica polinomiale su indentazioni sferiche reali e sovrapposizione elastica \{#taxim-example-based}

Per colmare il divario visivo tra rendering grafico e risposta ottica reale di GelSight senza pagare online il costo di un risolutore FEM completo, **Taxim** (Zilin Si, Wenzhen Yuan, *IEEE Robotics and Automation Letters (RA-L)* 2022, [`arXiv:2109.04027`](https://arxiv.org/abs/2109.04027), repository ufficiale [`CMURoboTouch/Taxim`](https://github.com/CMURoboTouch/Taxim) / organizzazione successiva del laboratorio [`Robo-Touch/Taxim`](https://github.com/Robo-Touch/Taxim), MIT License) propone un'architettura **basata su esempi (example-based)** a **doppio modello: ottica + spostamento dei marcatori**.

(1) **Modellazione della risposta ottica: lookup table polinomiale da pochi campioni sferici reali**

Invece di eseguire un ray tracing dai principi primi, Taxim acquisisce direttamente sul sensore GelSight reale target un piccolo numero di immagini di indentazione con sfere rigide calibrate di raggio noto (l'articolo originale sottolinea che il numero di campioni di calibrazione necessari è ben inferiore al centinaio), calcola dalla geometria nota della calotta sferica il gradiente superficiale esatto in ciascun pixel di contatto, e stima una **lookup table ottica polinomiale** (*polynomial LUT*) dipendente dalla posizione che mappa pendenza locale e coordinate pixel nell'incremento di luminosità RGB rispetto al fotogramma di sfondo a vuoto. La relazione fondamentale può essere espressa dalla seguente formula concettuale:

$$
\begin{equation}\label{eq:tsim-taxim-optical-lut}
\hat{I}_c(u, v) = I_{c,0}(u, v) + \boldsymbol{\theta}_c^\top \boldsymbol{\phi}\!\bigl(g_x(u, v),\, g_y(u, v),\, u,\, v\bigr), \qquad c \in \{R, G, B\}
\end{equation}
$$

| Simbolo | Significato e dimensioni |
| :--- | :--- |
| $c \in \{R, G, B\}$ | Indice del canale cromatico dell'immagine (canali rosso, verde e blu) |
| $(u, v)$ | Coordinate pixel bidimensionali sul piano immagine del sensore |
| $\hat{I}_c(u, v)$ | Intensità prevista in simulazione al pixel $(u, v)$ nel canale $c$ |
| $I_{c,0}(u, v)$ | Intensità dell'immagine reale di riferimento a vuoto (nessun contatto) nel canale $c$ al pixel $(u, v)$ |
| $g_x(u, v),\, g_y(u, v)$ | Componenti del gradiente superficiale locale ottenute per differenziazione spaziale della mappa di altezza simulata (spesso pre-filtrata con kernel gaussiano per approssimare l'avvolgimento flessibile dell'elastomero) |
| $\boldsymbol{\phi}\bigl(g_x(u, v),\, g_y(u, v),\, u,\, v\bigr)$ | Vettore delle funzioni di base polinomiali costruito da gradienti locali $(g_x, g_y)$ e posizione spaziale $(u, v)$ (cattura non uniformità spaziale dell'illuminazione laterale in cavità e shading non lineare) |
| $\boldsymbol{\theta}_c$ | Vettore dei parametri stimati della lookup table polinomiale per il canale $c$ (stimato ai minimi quadrati dai pochi campioni reali di indentazione sferica, di pari dimensione rispetto a $\boldsymbol{\phi}$) |

Il valore ingegneristico dell'equazione $\eqref{eq:tsim-taxim-optical-lut}$ è immediato: primo, sommando lo sfondo reale a vuoto $I_{c,0}(u, v)$ e includendo esplicitamente le coordinate $(u, v)$, l'immagine sintetica eredita naturalmente vignettatura, disuniformità dei LED e leggera dominante cromatica di quello specifico sensore; secondo, l'inferenza richiede solo valutazioni polinomiali pixel-per-pixel e somme, risultando agevole da eseguire in batch su CPU o GPU (e infatti successivamente portata su GPU dentro TacEx).

(2) **Modellazione dello spostamento dei marcatori: principio di sovrapposizione in elasticità lineare**

Per simulare contemporaneamente il moto dei marcatori incorporati nell'elastomero sotto carico normale e taglio tangenziale senza ricalcolare un FEM tridimensionale a ogni passo, Taxim applica il **principio di sovrapposizione in elasticità lineare**: in fase offline un risolutore FEM precalcola la matrice di risposta globale per forze unitarie normali e tangenziali applicate ai nodi discreti della superficie elastomerica; in fase online, sommando linearmente le risposte dei soli nodi nella zona di contatto attiva, si ottiene il vettore di spostamento di ciascun marcatore:

$$
\begin{equation}\label{eq:tsim-linear-elastic-superposition}
\mathbf{u}(\mathbf{x}_m) = \sum_{j \in \mathcal{C}} \mathbf{G}(\mathbf{x}_m, \mathbf{x}_j)\,\mathbf{f}_j, \qquad m \in \{1, \dots, N_m\}
\end{equation}
$$

| Simbolo | Significato e dimensioni |
| :--- | :--- |
| $m \in \{1, \dots, N_m\}$ | Indice del marcatore sulla superficie dell'elastomero, con $N_m$ numero totale di marcatori nell'area utile |
| $\mathbf{x}_m$ | Posizione spaziale di riferimento del marcatore $m$-esimo nella configurazione indeformata |
| $\mathbf{u}(\mathbf{x}_m)$ | Vettore di spostamento elastico del marcatore $m$-esimo sotto carico di contatto (la proiezione sul piano immagine restituisce il campo di moto 2D dei marcatori) |
| $\mathcal{C}$ | Insieme degli indici dei nodi discreti attualmente attivi nella regione di contatto |
| $\mathbf{x}_j$ | Posizione di riferimento del $j$-esimo nodo di contatto caricato |
| $\mathbf{f}_j$ | Vettore di forza di contatto locale 3D applicato al nodo $\mathbf{x}_j$ (comprende componente normale e componenti tangenziali di taglio) |
| $\mathbf{G}(\mathbf{x}_m, \mathbf{x}_j)$ | Matrice di risposta di Green in elasticità lineare (tensore di cedevolezza per carico unitario precalcolato tramite FEM offline, che mappa la forza unitaria al nodo $\mathbf{x}_j$ nello spostamento al marcatore $\mathbf{x}_m$) |

**Punti di forza e diagnosi dei limiti**:
- **Vantaggi**: l'equazione $\eqref{eq:tsim-taxim-optical-lut}$ avvicina sensibilmente la resa ottica alla distribuzione reale di GelSight; l'equazione $\eqref{eq:tsim-linear-elastic-superposition}$ riduce la meccanica dei marcatori a consultazione e moltiplicazione matriciale, rendendo leggero il calcolo approssimato di espansione e taglio.
- **Limiti**: primo, la lookup table ottica è strettamente legata allo specifico gel e rivestimento calibrati — se si sostituisce l'elastomero, si formano bolle o compaiono graffi marcati, occorre riacquisire campioni sferici per ricalibrare $\boldsymbol{\theta}_c$ e $I_{c,0}$; secondo, l'equazione $\eqref{eq:tsim-linear-elastic-superposition}$ poggia sull'**ipotesi di piccole deformazioni in elasticità lineare**: quando la pinza stringe spigoli vivi, subisce forti torsioni tangenziali, sviluppa instabilità locali per grinze o richiede accoppiamento deformabile bidirezionale con oggetti morbidi, la sovrapposizione lineare decade — ed è esattamente il motivo per cui **TacEx** introduce la simulazione FEM non lineare su GPU.

---

## 3. TacEx: co-simulazione FEM di corpi deformabili IPC su GPU in Isaac Sim / Isaac Lab \{#tacex-ipc-fem-isaac}

Con la convergenza delle piattaforme di simulazione parallela su larga scala verso **NVIDIA Isaac Sim / Isaac Lab** (si veda [6. Modelli fondazionali del mondo fisico e guida alla scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models)), la ricerca richiede sempre più spesso un unico ecosistema GPU capace di offrire insieme: **contatti ad alta fedeltà su grandi deformazioni del silicone** (senza compenetrazione né inversione di elementi), **uscite ottiche e dei marcatori realistiche** e **integrazione diretta con gli ambienti di addestramento RL**.

**TacEx** (Duc Huy Nguyen, Tim Schneider, Guillaume Duret, Alap Kshirsagar, Boris Belousov, Jan Peters, [`arXiv:2411.04776`](https://arxiv.org/abs/2411.04776), 2024; repository ufficiale [`DH-Ng/TacEx`](https://github.com/DH-Ng/TacEx)) è un framework modulare di simulazione visuo-tattile progettato per questo scopo, focalizzato oggi sulla co-simulazione di corpi deformabili e risposta visuo-tattile per **GelSight Mini** dentro NVIDIA Isaac Sim e Isaac Lab.

### 3.1 Incremental Potential Contact (IPC / GIPC) e potenziale barriera senza compenetrazione \{#tacex-ipc-barrier}

Nei motori fisici convenzionali a corpi rigidi o a corpi deformabili basati su penalità (penalty-based), premendo ad alta velocità o rigidezza contro una sottile membrana di silicone insorgono facilmente **compenetrazioni di mesh** (*interpenetration*) o **inversioni di tetraedri** (*element inversion*), facendo esplodere il passo numerico o generando immagini tattili fisicamente assurde.

TacEx integra **Incremental Potential Contact / IPC** accelerato su GPU (**GIPC / UIPC**, tramite backend `libuipc`; fondato teoricamente su **IPC** di Li et al., SIGGRAPH 2020, e su **GIPC** su GPU di Huang et al., ACM TOG / SIGGRAPH 2024), modellando il cuscinetto in silicone come continuo elastico agli elementi finiti (FEM) e incorporando il vincolo di non compenetrazione direttamente nell'obiettivo di ottimizzazione dell'integrazione temporale implicita. Il meccanismo matematico cardine è un potenziale barriera logaritmico $C^2$-continuo troncato entro una distanza di attivazione $\hat{d}$:

$$
\begin{equation}\label{eq:tsim-ipc-barrier-potential}
b(d; \hat{d}) =
\begin{cases}
-(d - \hat{d})^2 \ln\!\left(\dfrac{d}{\hat{d}}\right), & 0 < d < \hat{d}, \\[6pt]
0, & d \ge \hat{d},
\end{cases}
\qquad
f_{\text{rep}}(d; \hat{d}) = -\kappa\,\frac{\partial b(d; \hat{d})}{\partial d} =
\kappa\left[2(d - \hat{d})\ln\!\left(\frac{d}{\hat{d}}\right) + \frac{(d - \hat{d})^2}{d}\right] > 0 \quad (0 < d < \hat{d})
\end{equation}
$$

| Simbolo | Significato e intuizione fisica |
| :--- | :--- |
| $d > 0$ | Distanza euclidea senza segno tra primitivi della mesh FEM deformabile (es. vertice–triangolo o spigolo–spigolo) e la superficie target di contatto |
| $\hat{d} > 0$ | Distanza di attivazione della barriera (*contact activation distance*): per $d \ge \hat{d}$ il potenziale di contatto è rigorosamente nullo; una repulsione dolce agisce soltanto in $0 < d < \hat{d}$ |
| $b(d; \hat{d})$ | Funzione potenziale barriera logaritmica $C^2$-continua: in $d = \hat{d}$ funzione, derivata prima e derivata seconda si annullano con continuità; per $d \to 0^+$ diverge a $+\infty$ |
| $\kappa > 0$ | Coefficiente di rigidezza della barriera (*barrier stiffness*), tarato in coerenza con il modulo costitutivo dell'elastomero e la scala della mesh |
| $f_{\text{rep}}(d; \hat{d})$ | Forza scalare repulsiva lungo la direzione di crescita della distanza (strettamente positiva su $0 < d < \hat{d}$, con divergenza $\mathcal{O}(1/d)$ per $d \to 0^+$, erigendo una parete energetica invalicabile contro la compenetrazione) |

**Perché l'equazione $\eqref{eq:tsim-ipc-barrier-potential}$ è decisiva per la simulazione tattile su corpi deformabili?**
1. **Regolarità $C^2$ rigorosa e curvatura positiva**: sull'intervallo $(0, \hat{d})$ non soltanto $f_{\text{rep}} > 0$, ma anche ogni addendo della derivata seconda $\partial^2 b / \partial d^2 = -2\ln(d/\hat{d}) - 4(d-\hat{d})/d + (d-\hat{d})^2/d^2$ è strettamente positivo, garantendo un buon condizionamento per l'ottimizzazione implicita di Newton o Gauss–Newton di **GIPC** su GPU;
2. **Prevenzione di compenetrazioni e inversioni tramite Continuous Collision Detection (CCD)**: una line search vincolata dal CCD limita ciascun passo iterativo affinché la mesh non attraversi mai la singolarità $d = 0$; al contempo, l'energia iperelastica interna (di tipo Neo-Hookean) diverge quando il rapporto volumetrico tende a zero, prevenendo insieme **compenetrazioni** e **inversioni di elementi**;
3. **Sensibilità ingegneristica del parametro $\hat{d}$**: se $\hat{d}$ è troppo grande, l'oggetto subisce un «cuscino d'aria» repulsivo prima di aderire al silicone, producendo artefatti visivi sospesi; se $\hat{d}$ è troppo piccolo, il gradiente di rigidezza all'istante del contatto diventa ripidissimo, aumentando il numero di iterazioni di Newton per passo temporale e riducendo il throughput.

### 3.2 Pipeline accoppiata deformabile–ottica–marcatori per GelSight Mini e confini di licenza \{#tacex-pipeline-licensing}

Dentro NVIDIA Isaac Sim / Isaac Lab, TacEx collega la meccanica dei corpi deformabili e la percezione visuo-tattile in una pipeline modulare a quattro stadi:

1. **Livello fisico deformabile** (GIPC / `libuipc`): risolve su GPU il contatto senza compenetrazione e a grandi deformazioni tra il cuscinetto in silicone di GelSight Mini e oggetti rigidi o deformabili, producendo direttamente la mesh superficiale deformata e il campo di spostamento 3D ai nodi;
2. **Livello di rendering ottico** (GPU Taxim): legge mappa di altezza e campo dei gradienti dalla superficie deformata e applica la lookup table **Taxim** portata su GPU per sintetizzare fotogrammi RGB fedeli all'aspetto di GelSight Mini;
3. **Livello di moto dei marcatori** (tracciamento nodi FEM / FOTS): può tracciare i marcatori direttamente lungo la deformazione della mesh superficiale FEM (massima fedeltà meccanica) oppure accoppiarsi con **FOTS** (*Fast Optical Tactile Simulator*, Zhao et al., *IEEE RA-L* 2024, `Rancho-zhao/FOTS`) per una stima veloce del flusso dei marcatori, bilanciando velocità e fedeltà in base al compito;
4. **Livello di integrazione per l'apprendimento** (Isaac Lab): espone tramite interfacce sensoriali standard osservazioni visuo-tattili RGB, mappe di altezza e spostamenti dei marcatori a politiche di RL e imitation learning.

:::warning Avviso su confini di licenza e molteplici componenti upstream
La radice del repository `DH-Ng/TacEx` è distribuita sotto **MIT License**, ma l'intera pipeline integra più componenti upstream e sottomoduli di provenienza distinta, tra cui **GIPC / `libuipc`**, **Taxim**, **FOTS** e **NVIDIA Isaac Sim / Isaac Lab** (i cui eseguibili runtime Omniverse / Isaac Sim ricadono sotto i termini di licenza proprietaria NVIDIA). Prima di adottare TacEx in ricerca industriale o prodotti commerciali chiusi, **occorre verificare uno per uno i file `LICENSE` nella radice del commit fissato, in tutti i sottomoduli git e nelle dipendenze di terze parti**.
:::

### 3.3 Confine di calcolo tra audit concettuale su sola CPU e simulazione deformabile su NVIDIA GPU \{#tacex-compute-boundary}

Prima di pianificare risorse GPU o riproduzioni di laboratorio, è essenziale tracciare un confine netto su due livelli:

| Livello di verifica | Ambiente di esecuzione | Attività eseguibili | Attività esplicitamente non sostituibili |
| :--- | :--- | :--- | :--- |
| **Audit concettuale e prototipi leggeri su sola CPU** | Comune portatile / macchina priva di GPU (Python + NumPy) | Verificare l'errore di stima della LUT polinomiale, il numero di condizionamento della matrice di sovrapposizione elastica, l'andamento della forza barriera nell'eq. $\eqref{eq:tsim-ipc-barrier-potential}$ e la stabilità del passo di ricerca, oltre a interfacce e dimensioni dei tensori | **Non può** eseguire la co-simulazione FEM completa TacEx + Isaac Sim / Isaac Lab + GIPC, né fornire benchmark di throughput parallelo su GPU |
| **Co-simulazione deformabile su NVIDIA GPU** | Workstation / server con NVIDIA GPU compatibile CUDA (verificando driver e VRAM richiesti dalla coppia fissata Isaac Sim / Isaac Lab + `libuipc`) | Eseguire il contatto FEM deformabile GelSight Mini, la sintesi ottica GPU Taxim, l'addestramento RL parallelo multi-ambiente e gli stress test in anello chiuso | Non sostituisce comunque il collaudo su banco reale per invecchiamento del silicone, scollamento del film, isteresi d'attrito reale e latenze delle telecamere USB |

---

## 4. AnySkin: pelle tattile magnetica intercambiabile con disaccoppiamento fisico-elettrico \{#anyskin-magnetic-skin}

Anche con simulatori ottici e meccanici molto fedeli, su bracci e mani robotiche reali i sensori ottici (GelSight / DIGIT) scontano ancora spessore della cavità, cablaggio delicato della microcamera, fragilità della pellicola riflettente sotto forti attriti e deriva ottica al cambio del gel. **AnySkin** (Raunaq Bhirangi, Venkatesh Pattabiraman, Enes Erciyes, Yifeng Cao, Tess Hellebrekers, Lerrel Pinto, [`arXiv:2409.08276`](https://arxiv.org/abs/2409.08276), 2024 / ICRA 2025; pagina di progetto [`any-skin.github.io`](https://any-skin.github.io/); libreria Python ufficiale [`raunaqbhirangi/anyskin`](https://github.com/raunaqbhirangi/anyskin), MIT License) propone da una diversa strada fisica — la **percezione tattile magnetica** — una soluzione open source sostituibile rapidamente «come cambiare la cover di uno smartphone».

### 4.1 Da ReSkin ad AnySkin: design hardware disaccoppiato a sostituzione rapida \{#reskin-to-anyskin}

AnySkin evolve direttamente da **ReSkin** (Bhirangi, Hellebrekers, Majidi & Gupta, CoRL 2021). ReSkin aveva dimostrato che l'abbinamento tra silicone morbido magnetizzato e una matrice sottostante di magnetometri triassiali consente di rilevare forza normale e taglio tangenziale in uno spessore ridottissimo, ma rimaneva vincolato all'incollaggio tra pelle e circuito stampato e alla variabilità di segnale tra esemplari diversi.

La svolta ingegneristica di AnySkin consiste nel realizzare un completo **disaccoppiamento tra elettronica magnetometrica e superficie sensibile di consumo**:

1. **Circuito di misura inferiore** (componente permanente): sul PCB è disposta una matrice di **5 magnetometri triassiali Melexis `MLX90393`** (configurazione tipica: 1 centrale + 4 perimetrali simmetrici), letta in tempo reale da un microcontrollore via I2C / USB per fornire un flusso continuo a $5 \times 3 = 15$ dimensioni del campo magnetico. Poiché PCB, saldature e cavi risiedono sul lato protetto lontano dal contatto, non subiscono l'usura meccanica diretta.
2. **Elastomero magnetizzato sostituibile senza colla** (materiale di consumo): silicone morbido a catalisi al platino (nella ricetta ufficiale ad es. **Smooth-On Dragon Skin 10 Slow**) viene miscelato in modo uniforme con microparticelle magnetiche fini isotrope di neodimio-ferro-boro (NdFeB, es. polvere fine **Magnequench `MQFP-15-7`**), colato in stampi stampati in 3D, polimerizzato e magnetizzato tramite magnetizzatore a impulsi, ottenendo una pelle autonoma con bordi avvolgenti a incastro.
3. **Incastro meccanico rapido senza adesivi**: tra pelle ed elettronica **non si usa alcuna colla**; la pelle si calza sul supporto sensore esattamente come una cover per telefono. In caso di taglio, abrasione o sporco, la sostituzione richiede pochi secondi senza rischi per il circuito.

### 4.2 Perturbazione di dipoli magnetici 3D e meccanismo del segnale a 15 dimensioni \{#anyskin-dipole-physics}

Quando un oggetto preme o trascina tangenzialmente l'elastomero magnetizzato, le microparticelle al suo interno traslano e ruotano localmente nello spazio 3D, alterando il campo magnetico percepito dai 5 `MLX90393` sottostanti. Discretizzando la pelle magnetizzata in $M$ dipoli magnetici puntiformi equivalenti e sottraendo la linea di base a vuoto, la variazione di densità di flusso magnetico triassiale misurata dal $k$-esimo magnetometro può essere descritta dall'equazione concettuale di perturbazione magnetostatica:

$$
\begin{equation}\label{eq:tsim-magnetic-dipole-perturbation}
\Delta \mathbf{B}_k =
\sum_{j=1}^{M} \Bigl[
\mathbf{B}_{\text{dip}}\!\bigl(\mathbf{r}_{kj}^{(0)} - \mathbf{u}_j,\, \mathbf{m}_j\bigr)
- \mathbf{B}_{\text{dip}}\!\bigl(\mathbf{r}_{kj}^{(0)},\, \mathbf{m}_j^{(0)}\bigr)
\Bigr] + \Delta \mathbf{B}_{k,\text{ext}},
\qquad
\mathbf{B}_{\text{dip}}(\mathbf{r}, \mathbf{m}) =
\frac{\mu_0}{4\pi \|\mathbf{r}\|_2^3}\left(\frac{3(\mathbf{m}\cdot\mathbf{r})\,\mathbf{r}}{\|\mathbf{r}\|_2^2} - \mathbf{m}\right)
\end{equation}
$$

| Simbolo | Significato e unità di misura |
| :--- | :--- |
| $k \in \{1, \dots, 5\}$ | Indice dei 5 magnetometri triassiali `MLX90393` sul PCB (la concatenazione produce un vettore a 15 componenti) |
| $\Delta \mathbf{B}_k \in \mathbb{R}^3$ | Variazione del vettore densità di flusso magnetico triassiale al sensore $k$-esimo rispetto alla baseline a vuoto (`T` o microtesla `µT`) |
| $M$ | Numero totale di dipoli magnetici equivalenti discretizzati nell'elastomero, con indice $j \in \{1, \dots, M\}$ |
| $\mathbf{r}_{kj}^{(0)} \in \mathbb{R}^3$ | Vettore posizione relativa 3D dal $j$-esimo dipolo equivalente al $k$-esimo magnetometro nella configurazione indeformata a vuoto (`m`) |
| $\mathbf{u}_j \in \mathbb{R}^3$ | Vettore di spostamento 3D del $j$-esimo dipolo indotto da pressione normale e taglio tangenziale (`m`; dopo la deformazione il vettore relativo diventa $\mathbf{r}_{kj}^{(0)} - \mathbf{u}_j$) |
| $\mathbf{m}_j^{(0)},\, \mathbf{m}_j \in \mathbb{R}^3$ | Momento di dipolo magnetico del $j$-esimo elemento nella configurazione a vuoto e deformata (`A·m²`; sotto grandi tagli può affiancarsi una rotazione alla traslazione) |
| $\mathbf{B}_{\text{dip}}(\mathbf{r}, \mathbf{m}) \in \mathbb{R}^3$ | Campo di induzione magnetica statica generato da un dipolo puntiforme di momento $\mathbf{m}$ alla posizione relativa $\mathbf{r}$ (`T`) |
| $\mu_0$ | Permeabilità magnetica del vuoto ($4\pi \times 10^{-7}\text{ T}\cdot\text{m/A}$) |
| $\Delta \mathbf{B}_{k,\text{ext}} \in \mathbb{R}^3$ | Perturbazione magnetica esterna aggiuntiva rispetto all'istante di azzeramento (oggetti ferromagnetici, correnti nei motori vicini o cambio di proiezione del campo geomagnetico durante grandi rotazioni del braccio) |

Dall'equazione $\eqref{eq:tsim-magnetic-dipole-perturbation}$ emergono tre intuizioni fisiche immediate:
1. **Forte sensibilità non lineare alla distanza** (decadimento $1/\|\mathbf{r}\|_2^3$): il campo magnetico decade con il cubo della distanza tra dipolo e magnetometro. La **compressione normale** (avvicinamento delle particelle) genera un incremento ampio e simmetrico, mentre il **taglio tangenziale** (spostamento laterale) induce differenze di segno opposto e asimmetriche tra i 5 sensori — disaccoppiando forza normale e tangenziale senza alcuna telecamera;
2. **La costanza della geometria di base governa la trasferibilità tra pelli**: proprio per la dipendenza $1/r^3$, anche pochi decimi di millimetro di variazione nello spessore di colla o nel traferro iniziale alterano sensibilmente l'ampiezza di $\Delta \mathbf{B}_k$ a parità di forza applicata;
3. **I disturbi magnetici esterni si sommano direttamente al segnale**: il termine $\Delta \mathbf{B}_{k,\text{ext}}$ condivide lo stesso canale fisico del contatto reale e, se non compensato, appare come «pressione fantasma senza contatto».

### 4.3 Rimozione degli adesivi, fabbricazione uniforme, generalizzazione zero-shot tra istanze e vincoli fisici \{#anyskin-generalization-limits}

**Perché AnySkin sostiene la generalizzazione zero-shot delle politiche tra istanze diverse del sensore?**
Alla luce dell'equazione $\eqref{eq:tsim-magnetic-dipole-perturbation}$, la logica produttiva di AnySkin diventa trasparente:
- **Eliminazione della variabile adesivo**: nei montaggi incollati tradizionali, spessore variabile della colla, microbolle e disallineamenti alterano $\mathbf{r}_{kj}^{(0)}$; l'involucro meccanico a incastro di AnySkin fissa invece il posizionamento della pelle rispetto ai 5 `MLX90393` entro le tolleranze dello stampo.
- **Particelle fini per contrastare la sedimentazione**: l'impiego di polvere fine `MQFP-15-7` al posto di particelle magnetiche grossolane rallenta drasticamente la sedimentazione gravitazionale nel silicone liquido prima della reticolazione, rendendo omogenea la densità di momento magnetico $\mathbf{m}_j^{(0)}$ lungo lo spessore tra lotti diversi.
- **Stampi uniformi, magnetizzazione a impulsi e azzeramento della baseline**: sottraendo il riferimento statico a vuoto (che elimina il fondo magnetico stazionario a posa fissa), la politica riceve un vettore continuo a 15 dimensioni $\Delta \mathbf{B}$ ben allineato tra esemplari — consentendo alle politiche di imitation learning addestrate sulla pelle A di trasferirsi in modalità zero-shot su una pelle B prodotta con la stessa ricetta, riducendo i costi di manutenzione su hardware reale.

**Quattro vincoli fisici inderogabili**:
1. **Interferenza da oggetti ferromagnetici**: afferrando viti d'acciaio, utensili ferrosi, componenti con magneti o avvicinandosi a piani metallici ferromagnetici, la magnetizzazione o permeabilità dell'oggetto altera direttamente $\Delta \mathbf{B}_{k,\text{ext}}$, potendo innescare falsi segnali tattili già a centimetri di distanza prima del contatto;
2. **Campi magnetici dispersi di motori e attuatori vicini**: montando AnySkin su pinze elettriche compatte o dita ad azionamento diretto con motori adiacenti al polpastrello, le correnti di fase variabili generano campi dispersi dinamici che richiedono distanziamento fisico, geometrie a bassa interferenza o calibrazione congiunta con la corrente motore;
3. **Variazione della proiezione geomagnetica su grandi rotazioni del braccio**: la sottrazione a vuoto cancella soltanto il campo terrestre nella posa statica di azzeramento; ampie rotazioni del polso ruotano il sistema di riferimento locale rispetto al campo geomagnetico rendendo $\Delta \mathbf{B}_{k,\text{ext}} \neq \mathbf{0}$, il che richiede compensazione cinematica dall'orientamento o riazzeramento prima della presa;
4. **Risoluzione spaziale molto inferiore ai sensori visuo-tattili ottici**: 5 magnetometri forniscono 15 caratteristiche macroscopiche efficaci per rilevare contatto, carichi normali/tangenziali, localizzazione grossolana e tendenza allo slittamento, ma **non possono ricostruire filetti micrometrici, spigoli di fori ciechi o trame tessili fini come GelSight / DIGIT**.

---

## 5. Matrici di selezione ingegneristica per hardware e motori di simulazione \{#hardware-and-sim-selection-matrix}

Prima di avviare acquisti, autocostruzione o l'allestimento di pipeline di simulazione, le due matrici seguenti aiutano a fissare la soluzione più adatta agli obiettivi e ai vincoli di laboratorio.

### 5.1 Matrice di selezione hardware: sensori visuo-tattili ottici (GelSight / DIGIT) vs pelle magnetica sostituibile (AnySkin) \{#optical-vs-magnetic-matrix}

| Criterio di confronto | Visuo-tattile ottico (GelSight / GelSight Mini / DIGIT) | Pelle magnetica sostituibile (AnySkin) |
| :--- | :--- | :--- |
| **Principio fisico di misura** | Microcamera CMOS riprende la deformazione della membrana riflettente sotto illuminazione laterale multicolore (fotometria stereo + marcatori) | Matrice di 5 magnetometri triassiali `MLX90393` rileva le variazioni 3D di flusso generate dalla deformazione dell'elastomero magnetizzato (segnale 15D) |
| **Risoluzione spaziale e osservazione** | **Immagine 2D ad alta risoluzione** (ricostruisce micro-geometria 3D, orientamento spigoli, trame fini e campi densi di marcatori) | **Vettore continuo a bassa dimensionalità** (15D; stima area di contatto grossolana e tendenze di forza triassiale, senza imaging di micro-trame) |
| **Ingombro e spessore** | Vincolato da distanza di lavoro ottica, FOV della lente e cavità guidaluce LED; modulo più spesso e tipicamente rigido | Pelle elastomerica sottile e cedevole con PCB compatto, più facile da adattare a pinze sottili o superfici curve |
| **Cablaggio e sostituzione rapida** | Richiede cavi USB / flat video (soggetti a usura a flessione); alcuni design (es. DIGIT) offrono cappucci sostituibili, ma graffi al rivestimento richiedono spesso nuovo sfondo/LUT ottica | Bus dati a bassa velocità (I2C / USB) ed elastomero di consumo **totalmente disaccoppiati senza colla**: la pelle si cambia in pochi secondi senza toccare l'elettronica |
| **Immunità a luce e campi magnetici** | **Altissima immunità magnetica** (adatto a viti in acciaio, pezzi ferrosi e vicinanza a motori); sensibile però a **infiltrazioni di luce ambiente** se guscio o membrana sono danneggiati | **Totalmente immune a luce ambiente e occlusioni ottiche**; molto sensibile invece a **pezzi ferromagnetici, magneti, correnti motori vicine e deriva geomagnetica su grandi rotazioni** |
| **Trasferimento tra istanze del sensore** | Sensibile a dominanti LED individuali, graffi e tolleranze dei marcatori; il trasferimento su RGB grezzi è fragile e richiede spesso sottrazione sfondo, feature geometriche o codifiche SSL come **Sparsh** | Incastro meccanico senza colla e polvere fine (`MQFP-15-7`) uniformano la risposta tra lotti, favorendo con l'azzeramento iniziale la generalizzazione zero-shot tra pelli |
| **Compiti tipici più adatti** | Allineamento di precisione albero-foro / USB, riconoscimento di trame e tessuti, manipolazione fine che richiede geometria del contatto e campo denso di micro-slittamento | Manipolazione prolungata ad alta usura su oggetti non ferromagnetici, integrazione leggera ad alta frequenza in imitation learning / VLA, replicazione economica su più postazioni |

### 5.2 Matrice di selezione dei simulatori: TACTO vs Taxim vs TacEx \{#sim-engine-matrix}

| Criterio di confronto | **TACTO** (`arXiv:2012.08456`) | **Taxim** (`arXiv:2109.04027`) | **TacEx** (`arXiv:2411.04776`) |
| :--- | :--- | :--- | :--- |
| **Ecosistema fisico di base** | **PyBullet** nativo (porting community come `L3S/TACTO-MuJoCo` per MuJoCo) | Disaccoppiato dal motore fisico (riceve mappe di altezza e forze di contatto da PyBullet / MuJoCo o altri simulatori) | **NVIDIA Isaac Sim / Isaac Lab** + risolutore deformabile GPU **GIPC / `libuipc`** |
| **Modello di risposta ottica** | Rendering off-screen OpenGL PyRender con luci direzionali multiple (DIGIT / OmniTact, ecc.) | **Lookup table ottica polinomiale** dipendente dalla posizione stimata da pochi campioni sferici reali (eq. $\eqref{eq:tsim-taxim-optical-lut}$) | Rendering ottico **Taxim** accelerato su GPU per **GelSight Mini** |
| **Modello marcatori e taglio** | Le pose rigide native non includono il taglio reale dell'elastomero; richiede estensioni approssimate | Matrice di cedevolezza FEM precalcolata offline + **principio di sovrapposizione in elasticità lineare** (eq. $\eqref{eq:tsim-linear-elastic-superposition}$) | **FEM non lineare IPC su GPU** senza compenetrazione a pilotare grandi deformazioni, con opzione **FOTS** per il flusso dei marcatori |
| **Fedeltà su grandi deformazioni** | Bassa (troncamento geometrico rigido, privo di avvolgimento viscoelastico reale e isteresi) | Media (aspetto ottico molto fedele al sensore reale, spostamento marcatori valido a piccole deformazioni; limitato nei grandi tagli non lineari) | **Alta** (risolve esplicitamente grandi deformazioni FEM del silicone senza compenetrazioni né inversioni di elementi) |
| **Soglia computazionale e software** | Bassa–media (CPU standard + OpenGL sufficienti per iniziare, ambiente leggero) | Bassa–media (richiede una calibrazione sferica reale e pre-calcolo FEM offline; inferenza leggera) | **Alta** (dipende da **NVIDIA GPU** con CUDA, Isaac Sim / Isaac Lab e toolchain `libuipc`) |
| **Confini di licenza open source**\* | `facebookresearch/tacto`: MIT License (anche `L3S/TACTO-MuJoCo`: MIT) | `CMURoboTouch/Taxim`: MIT License | `DH-Ng/TacEx` radice MIT License, ma GIPC/`libuipc`, FOTS, Taxim e NVIDIA Isaac Sim / Isaac Lab hanno ciascuno licenze separate |
| **Fase di sviluppo consigliata** | Prototipazione rapida algoritmica, collaudo interfacce su mani multi-dito, didattica concettuale leggera | Generazione di dati sintetici otticamente allineati a uno specifico GelSight reale e allineamento di politiche su scala media | Ricerca su meccanica di contatto fine, addestramento RL con forte taglio o oggetti deformabili e Sim2Real ad alta fedeltà in Isaac Lab |

\* *Promemoria sulla verifica delle licenze*: le licenze sopra elencate riflettono le dichiarazioni pubbliche dei rispettivi repository; prima dell'adozione verificare sempre i file `LICENSE` nella radice e nei sottomoduli del commit fissato.

---

## 6. Checklist di diagnostica per usura, deriva termica e deriva di zero e confini di verifica \{#drift-wear-troubleshooting}

### 6.1 Checklist operativa dei guasti ricorrenti sul campo \{#field-troubleshooting-checklist}

Che si lavori con sensori ottici, pelli magnetiche o anelli chiusi in simulazione, le sei categorie di guasto seguenti sono le più frequenti in laboratorio e in campo:

| Sintomo sul campo | Linea interessata | Causa fisica / ingegneristica | Passaggi operativi di diagnosi e mitigazione |
| :--- | :--- | :--- | :--- |
| **1. Graffi alla membrana riflettente, delaminazione o infiltrazione di luce** | Visuo-tattile ottico (GelSight / DIGIT) | Spigoli metallici taglienti incidono il rivestimento, ingresso di bolle tra gel e finestra acrilica, oppure luce ambientale intensa attraverso fessure del guscio | ① Acquisire un frame a vuoto e controllare automaticamente media/picchi luminosi; ② Ispezionare i giunti del guscio con una torcia per individuare infiltrazioni; ③ Sigillare otticamente e usare immagini differenziali, sostituendo il cappuccio oltre soglia con ricalibrazione di $I_{c,0}$ e LUT |
| **2. Isteresi da indentazione e crollo prestazioni dopo il cambio pelle** | Pelle ottica e magnetica | Rilassamento viscoelastico e impronte residue dopo carichi prolungati; micro-variazioni di spessore, colore o traferro con la nuova pelle | ① Attendere una breve finestra statica dopo il rilascio per verificare il ritorno a zero a vuoto; ② Per pelli magnetiche adottare incastro rigido senza colla stile AnySkin; ③ Nelle politiche ottiche preferire immagini differenziali, feature geometriche o encoder SSL al posto dei pixel grezzi |
| **3. Deriva termica, deriva di zero e spostamento di baseline su ampie rotazioni** | Pelle magnetica (AnySkin / ReSkin) | Riscaldamento di chip o driver vicini che sposta lentamente l'offset; rotazione del polso che modifica la proiezione del campo geomagnetico (termine $\Delta \mathbf{B}_{k,\text{ext}}$ in eq. $\eqref{eq:tsim-magnetic-dipole-perturbation}$) | ① Attendere il regime termico prima di acquisire la baseline; ② Eseguire riazzeramento automatico in spazio libero noto prima di ogni avvicinamento alla presa; ③ Se il compito comporta ampie rotazioni di orientamento, mappare l'offset geomagnetico per posa o applicare compensazione in feedforward dall'orientamento del polso |
| **4. Diafonia elettromagnetica da pezzi ferromagnetici o motori della pinza** | Pelle magnetica (AnySkin / ReSkin) | Pezzi in acciaio o magneti perturbano il circuito magnetico, oppure le alte correnti di fase della pinza vicina inducono campi dispersi variabili | ① Aprire e chiudere a vuoto la pinza registrando insieme le 15 letture `MLX90393` e la corrente motore per misurare l'accoppiamento; ② Aumentare la distanza non magnetica o usare falangi amagnetiche; ③ Con viteria ferrosa o forti campi magnetici passare a sensori visuo-tattili ottici o sensori F/T al polso |
| **5. Disallineamento di rigidezza in simulazione, repulsione sospesa o compenetrazione** | Motori di simulazione (TACTO / Taxim / TacEx) | Fattore di scala di profondità errato in TACTO; uscita dal regime elastico lineare in Taxim; taratura inadeguata di $\hat{d}$, $\kappa$ o modulo elastico in TacEx (eq. $\eqref{eq:tsim-ipc-barrier-potential}$) | ① Verificare coerenza delle unità di misura (metri vs millimetri) e orientamento delle normali delle mesh; ② Tarare congiuntamente $\hat{d}$ e parametri costitutivi su un test quasi-statico con sfera rigida evitando sia il «cuscino d'aria» sia la mancata convergenza; ③ Controllare che la line search CCD sia attiva e gli spostamenti per passo non superino la scala degli elementi |
| **6. Accodamento dei buffer tattili e disallineamento dei timestamp** | Anello chiuso su hardware reale (tutte le vie) | Accumulo di fotogrammi vecchi nei buffer USB o seriali/I2C, consegnando al controllore stati di contatto in ritardo | ① Unificare la sorgente di clock monotono e tracciare l'età `t_obs_ns` dei campioni; ② Configurare il consumatore con politica `KEEP_LAST 1` scartando i pacchetti vecchi; ③ Vietare che anelli veloci anti-slittamento o di emergenza attendano codificatori d'immagine lenti (si veda [ODO, timestamp e stima dello stato](./odo-timestamps-state-estimation)) |

### 6.2 Confini tra audit su sola CPU, simulazione GPU e collaudo su banco reale \{#validation-boundary}

Per evitare di scambiare verifiche concettuali per garanzie prestazionali su hardware reale, è opportuno attenersi a tre livelli distinti di validazione:

1. **Livello 1: Audit concettuale e verifica numerica su sola CPU** (eseguibile su qualsiasi portatile)
   - Cosa verifica: controllo di commit e licenze dei repository, riproduzione in Python / NumPy dei tre esperimenti numerici della sezione 7.3 (residui di fit della LUT ottica, forza repulsiva della barriera IPC e stabilità del passo, sensibilità magnetica $1/r^3$ e sottrazione di baseline) per verificare coerenza di simboli, unità e condizioni al contorno.
   - Cosa non autorizza a dichiarare: nessun throughput GPU, durata reale dell'elastomero o tasso di successo su robot reale.
2. **Livello 2: Validazione in co-simulazione deformabile su NVIDIA GPU** (richiede GPU CUDA e versioni compatibili di Isaac Sim / Isaac Lab)
   - Cosa verifica: throughput effettivo di TacEx / Taxim / TACTO sulla GPU target a complessità di mesh fissata, coerenza geometrica su indentazione sferica quasi-statica e andamento di convergenza delle politiche in simulazione.
   - Cosa non sostituisce: invecchiamento del rivestimento riflettente, rilassamento viscoelastico reale, interferenze ferromagnetiche di laboratorio e jitter di trasporto USB.
3. **Livello 3: Collaudo su banco reale e validazione di sicurezza in anello chiuso** (richiede sensori fisici, banchi di forza/indentazione calibrati e arresto d'emergenza hardware indipendente)
   - Occorre misurare e registrare con seed fissato: curve di deriva termica a vuoto, errore di calibrazione con indentatori standard noti, diafonia elettromagnetica a vuoto lungo l'intera corsa della pinza, tasso di successo prima/dopo la sostituzione della pelle (`k/n` e numero di prove) nonché limiti di forza massima e risposta alla perdita di contatto.

---

## 7. Collegamenti bidirezionali, letteratura primaria ed esercizi su sola CPU \{#links-refs-exercises}

### 7.1 Collegamenti bidirezionali nel sito \{#internal-links}

- **Filone principale di percezione e tatto**: [Panoramica su localizzazione, tatto e sistemi di percezione](./placeholder) · [Percezione visuo-tattile e manipolazione con mani articolate](./tactile-and-dexterous-manipulation) · [ODO, timestamp e stima dello stato](./odo-timestamps-state-estimation)
- **VLA multimodali force/tactile e controllo cedevole**: [VLA Capitolo 17: Frontiere dei VLA force-aware e visuo-tattili (Sparsh, ForceVLA e Tactile-VLA)](/docs/foundations/vla/tactile-and-force-aware-vla) · [6. Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control)
- **Hardware open source ed ecosistema di simulazione GPU**: [Ecosistema hardware robotico open source: mani articolate, bracci e umanoidi a basso costo](/docs/foundations/hardware/open-source-hardware-ecosystem) · [6. Modelli fondazionali del mondo fisico e guida alla scelta dei moderni motori di simulazione](/docs/foundations/simulation/gpu-simulators-and-world-models)

### 7.2 Letteratura primaria verificata voce per voce \{#references}

1. **Wang, S., Lambeta, M., Chou, P.-W., & Calandra, R. (2022).** *TACTO: A Fast, Flexible, and Open-Source Simulator for High-Resolution Vision-Based Tactile Sensors.* IEEE Robotics and Automation Letters (RA-L), 7(2), 3930–3937. [`arXiv:2012.08456`](https://arxiv.org/abs/2012.08456) · Repository ufficiale: [`facebookresearch/tacto`](https://github.com/facebookresearch/tacto) (MIT License) · Porting community MuJoCo: [`L3S/TACTO-MuJoCo`](https://github.com/L3S/TACTO-MuJoCo) (MIT License).
2. **Si, Z., & Yuan, W. (2022).** *Taxim: An Example-Based Simulation Model for GelSight Tactile Sensors.* IEEE Robotics and Automation Letters (RA-L), 7(2), 2361–2368. [`arXiv:2109.04027`](https://arxiv.org/abs/2109.04027) · Repository ufficiali: [`CMURoboTouch/Taxim`](https://github.com/CMURoboTouch/Taxim) / [`Robo-Touch/Taxim`](https://github.com/Robo-Touch/Taxim) (MIT License).
3. **Nguyen, D. H., Schneider, T., Duret, G., Kshirsagar, A., Belousov, B., & Peters, J. (2024).** *TacEx: GelSight Tactile Simulation in Isaac Sim — Combining Soft-Body and Visuotactile Simulators.* [`arXiv:2411.04776`](https://arxiv.org/abs/2411.04776) · Repository ufficiale: [`DH-Ng/TacEx`](https://github.com/DH-Ng/TacEx) (radice MIT License; verificare singolarmente le licenze dei componenti integrati).
4. **Bhirangi, R., Pattabiraman, V., Erciyes, E., Cao, Y., Hellebrekers, T., & Pinto, L. (2024 / ICRA 2025).** *AnySkin: Plug-and-Play Skin Sensing for Robotic Touch.* [`arXiv:2409.08276`](https://arxiv.org/abs/2409.08276) · Pagina progetto: [`any-skin.github.io`](https://any-skin.github.io/) · Libreria Python ufficiale: [`raunaqbhirangi/anyskin`](https://github.com/raunaqbhirangi/anyskin) (MIT License).
5. **Bhirangi, R., Hellebrekers, T., Majidi, C., & Gupta, A. (2021).** *ReSkin: Versatile, Replaceable, Lasting Tactile Skins.* Conference on Robot Learning (CoRL 2021) — Precursore diretto della pelle tattile magnetica di AnySkin.
6. **Li, M., Ferguson, Z., Schneider, T., Langlois, T., Zorin, D., Panozzo, D., Jiang, C., & Kaufman, D. M. (2020).** *Incremental Potential Contact: Intersection- and Inversion-free Large Deformation Dynamics.* ACM Transactions on Graphics (SIGGRAPH 2020) — Fonda la teoria del contatto a barriera IPC senza compenetrazione né inversione (corrispondente all'eq. $\eqref{eq:tsim-ipc-barrier-potential}$).
7. **Huang, K., Chitalu, F. M., Lin, H., & Komura, T. (2024).** *GIPC: Fast and Stable Gauss-Newton Optimization of IPC Barrier Energy.* ACM Transactions on Graphics (SIGGRAPH 2024) — Base algoritmica per il risolutore deformabile IPC su GPU / `libuipc`.
8. **Zhao, Y., Qian, K., Duan, B., & Luo, S. (2024).** *FOTS: Fast Optical Tactile Simulator for Sim2Real Learning of Tactile-Motor Manipulation.* IEEE Robotics and Automation Letters (RA-L) · Repository open source: [`Rancho-zhao/FOTS`](https://github.com/Rancho-zhao/FOTS) — Metodo rapido per risposta ottica e spostamento dei marcatori integrato in TacEx.
9. **Yuan, W., Dong, S., & Adelson, E. H. (2017).** *GelSight: High-Resolution Robot Tactile Sensors for Estimating Geometry and Force.* Sensors; **Lambeta, M., et al. (2020).** *DIGIT: A Novel Design for a Low-Cost Compact High-Resolution Tactile Sensor with Application to In-Hand Manipulation.* IEEE RA-L.

### 7.3 Esercizi di verifica concettuale su sola CPU in Python / NumPy \{#cpu-exercises}

I tre esercizi seguenti richiedono soltanto Python 3 locale e `numpy` (senza GPU, Isaac Sim né sensori fisici), e traducono le proprietà numeriche delle quattro equazioni fondamentali in intuizione ingegneristica verificabile:

1. **Lookup table ottica polinomiale e sovrapposizione elastica lineare dei marcatori** (eq. $\eqref{eq:tsim-taxim-optical-lut}$ e $\eqref{eq:tsim-linear-elastic-superposition}$):
   - Su una griglia $64 \times 64$ generare un'immagine di sfondo $I_{c,0}(u, v)$ con gradiente spaziale di illuminazione e un «modello sintetico di sensore di riferimento» con risposta direzionale non lineare; posizionare 12 campioni di indentazione a calotta sferica di raggio noto in coordinate pixel diverse, stimare ai minimi quadrati secondo l'eq. $\eqref{eq:tsim-taxim-optical-lut}$ sia una base polinomiale nei soli $(g_x, g_y)$ sia una base con termini misti in $(g_x, g_y, u, v)$, e confrontare il residuo di ricostruzione RGB su un prisma di test;
   - Costruire poi su una griglia $5 \times 5$ di marcatori un nucleo elastico di cedevolezza $2 \times 2$ con decadimento radiale $\mathbf{G}(\mathbf{x}_m, \mathbf{x}_j)$, applicare tramite l'eq. $\eqref{eq:tsim-linear-elastic-superposition}$ un carico normale puntiforme e un carico puramente tangenziale, osservando rispettivamente dilatazione radiale (*dilation*) e traslazione orientata (*shear*) e analizzando come cresce l'errore di sovrapposizione quando il carico raddoppia in regime di irrigidimento non lineare.
2. **Divergenza repulsiva della barriera logaritmica IPC e stabilità del passo** (eq. $\eqref{eq:tsim-ipc-barrier-potential}$):
   - Scrivere uno script NumPy con $\hat{d} = 10^{-3}\text{ m}$ e $\kappa = 1.0$, verificando sull'intervallo $d \in [10^{-6}\hat{d},\; 1.2\hat{d}]$ tramite espressioni analitiche e differenze finite centrali la continuità $C^2$ di $b(d; \hat{d})$, $f_{\text{rep}}(d; \hat{d})$ e $b''(d; \hat{d})$ in $d = \hat{d}$, nonché l'ordine di divergenza per $d \to 0^+$;
   - Impostare un problema di ottimizzazione a singolo passo per un punto materiale soggetto a forza costante verso un piano rigido, confrontando una **discesa del gradiente esplicita a passo fisso senza troncamento CCD** (che supera facilmente $d \le 0$ compenetrando il piano) con un **metodo di Newton smorzato con line search backtracking che garantisca $d_{\text{next}} > 0$**, al variare di $\hat{d}$.
3. **Sensibilità di dipoli magnetici 3D alla deformazione e sottrazione della deriva di zero** (eq. $\eqref{eq:tsim-magnetic-dipole-perturbation}$):
   - Sul piano $z = 0$ collocare 5 magnetometri triassiali virtuali secondo la geometria a cinque punti di AnySkin (centro $(0, 0, 0)$ e quattro vicini $(\pm a, 0, 0), (0, \pm a, 0)$) e disporre alla quota $z = h_0$ uno strato uniforme di dipoli magnetizzati ($\mathbf{m}_j^{(0)} = (0, 0, m_z)^\top$);
   - Applicare tramite l'eq. $\eqref{eq:tsim-magnetic-dipole-perturbation}$ uno schiacciamento normale puro $u_z < 0$, un taglio tangenziale puro $u_x > 0$ e un «errore di spessore colla» di $0.3\text{ mm}$ sulla quota iniziale $h_0$, confrontando la deriva relativa del vettore $\Delta \mathbf{B}$ a 15 dimensioni per verificare come la legge $1/r^3$ renda l'eliminazione dell'adesivo essenziale per la generalizzazione tra pelli;
   - Sommare infine un vettore geomagnetico costante $\mathbf{B}_{\text{earth}}$ ruotato attorno all'asse $y$ ($0^\circ \to 90^\circ$), confrontando l'errore di falso innesco tra «singolo azzeramento all'accensione» e «compensazione dell'orientamento / riazzeramento prima di ogni contatto».
