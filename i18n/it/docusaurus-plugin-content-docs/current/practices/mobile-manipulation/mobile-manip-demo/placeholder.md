---
title: "Manipolazione coordinata base mobile + braccio robotico"
sidebar_position: 4
displayed_sidebar: practicesMobileManipulationSidebar
description: "Guida ingegneristica end-to-end alla manipolazione mobile: confronto tra schema disaccoppiato gerarchico, ottimizzazione a corpo intero e politiche congiunte, pianificazione della posa di stazionamento tramite mappa di raggiungibilità inversa (IRM) e indice di manipolabilità di Yoshikawa, calibrazione hand-eye AX=XB e visual servoing IBVS/PBVS/2.5D, coordinamento nello spazio nullo e QP tra base e braccio, macchina a stati RUA con ripristino dai guasti e blueprint per arresto di emergenza esente da throttling."
---

# Manipolazione coordinata base mobile + braccio robotico

Montare un braccio robotico su una base mobile (o su un quadrupede o un torso umanoide) significa molto più che «concatenare in sequenza uno script di navigazione e uno script di presa». La deriva di localizzazione della base si amplifica lungo la catena estrinseca fino a diventare un errore di presa all'effettore finale; una posa di stazionamento inadeguata porta il braccio a urtare il bordo del tavolo o a cadere in una configurazione singolare; il disallineamento tra età del fotogramma e timestamp durante il movimento «trascina e distorce» il bersaglio nel sistema mondo; infine, in presenza di contatti fisici irreversibili come la presa, un timeout seguito da un nuovo tentativo alla cieca rischia di far schizzare via l'oggetto già afferrato saldamente.

Questa guida riprende l'architettura unificata e le convenzioni di notazione della [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder) (**nelle trasformazioni omogenee, il pedice indica il sistema sorgente e l'apice il sistema destinazione**), sviluppando un blueprint ingegneristico lungo la sequenza «**confronto tra paradigmi di controllo → pianificazione dello stazionamento con IRM → calibrazione hand-eye e visual servoing → coordinamento a corpo intero nello spazio nullo / QP → macchina a stati RUA e ripristino dai guasti → analisi dei guasti e limiti di verifica**».

## 1. Confronto tra paradigmi di controllo ed evoluzione per fasi \{#control-paradigms}

Il compromesso di sistema fondamentale nella manipolazione mobile riguarda il momento in cui i gradi di libertà della base e del braccio vengono accoppiati e quale livello si fa carico dei vincoli di sicurezza:

| Paradigma di controllo | Modalità di accoppiamento e decisione | Vantaggi principali | Limiti principali e costi ingegneristici | Lavori rappresentativi | Scenari applicativi tipici |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Schema disaccoppiato gerarchico (Navigate → Dock → Manipulate)** | Separazione temporale: navigazione con Nav2/VLN fino all'area candidata e arresto della base → rilocalizzazione visiva locale → presa tramite MoveIt 2 o politica di manipolazione | Ingegneristicamente robusto, superficie di guasto ben isolata, riuso diretto di stack maturi di navigazione e manipolazione da tavolo | Movimenti discontinui; soggetto a stalli in compiti che richiedono presa e movimento continui come apertura di porte, estrazione di cassetti, spinta di carrelli o trascinamento su piani lunghi | Pipeline classiche di robotica di servizio e presa mobile industriale | Primo anello chiuso di manipolazione mobile, pick-and-place a postazioni fisse, integrazione rapida in laboratorio |
| **Ottimizzazione reattiva a corpo intero (Whole-Body IK / QP / MPC)** | Integra velocità della base e velocità/coppie dei giunti del braccio in un unico jacobiano con programmazione quadratica (QP) o MPC a orizzonte mobile, imponendo vincoli rigidi espliciti su limiti, collisioni e stabilità | Sfrutta dinamicamente la base per estendere lo spazio di lavoro del braccio, allontanarsi dalle singolarità e coordinare in modo fluido le velocità; vincoli verificabili e tarabili esplicitamente | Dipende da modelli cinematici/dinamici e calibrazioni estrinseche accurati; costi più elevati per calcolo online dei campi di distanza, risoluzione QP e taratura dei pesi | **NEO** (Haviland et al., 2022) | Manipolazione di corpi articolati come porte e cassetti, allungamento in spazi stretti con evitamento ostacoli, presa o trascinamento in movimento |
| **Politica appresa congiunta / modulare (Mobile ALOHA / OK-Robot / VLA+WBC gerarchico)** | Apprendimento per imitazione end-to-end che genera congiuntamente azioni di base e doppio braccio; oppure composizione modulare di rilevamento a vocabolario aperto/navigazione/primitive di presa; oppure VLA superiore a bassa frequenza per l'intento + WBC inferiore ad alta frequenza per l'equilibrio | L'approccio end-to-end apprende coordinazioni complesse a corpo intero dai dati di teleoperazione; l'approccio modulare assembla capacità zero-shot senza riaddestramento end-to-end; l'approccio gerarchico coniuga generalizzazione semantica ed equilibrio ad alta frequenza | La linea end-to-end comporta alti costi di raccolta dati e verifica dell'inviluppo di sicurezza; quella modulare risente della propagazione degli errori dei singoli moduli; le piattaforme ad alti DoF dipendono strettamente dai confini del controllore inferiore | **Mobile ALOHA** (Fu et al., 2024), **OK-Robot** (Liu et al., 2024), **GR00T WBC / SONIC** (si veda [Estensioni per Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions), attualmente in cinese) | Manipolazione domestica bimanuale a lungo orizzonte, pick-and-place zero-shot a vocabolario aperto in interni, manipolazione mobile a corpo intero su quadrupedi/umanoidi |

> **Nota di verifica sulle linee rappresentative**: **NEO** (Haviland, Sünderhauf & Corke, *IEEE RA-L* 2022) modella base mobile e braccio robotico come una struttura cinematica unificata e utilizza un'ottimizzazione di velocità reattiva via QP per bilanciare continuamente inseguimento dell'effettore, limiti di giunto, manipolabilità ed evitamento ostacoli senza arresti per ripianificare; **Mobile ALOHA** (Fu, Zhao & Finn, CoRL 2024) raccoglie dati mobili bimanuali tramite teleoperazione a corpo intero a basso costo e li addestra congiuntamente ai dati statici da tavolo; **OK-Robot** (Liu et al., RSS 2024) adotta un approccio *systems-first*, evitando il riaddestramento end-to-end sul compito e integrando invece modelli visione-linguaggio preaddestrati a conoscenza aperta, memoria voxel semantica e primitive di navigazione e presa per il pick-and-place a vocabolario aperto in ambienti domestici mai visti.

**Raccomandazione di adozione ingegneristica per fasi**:

1. **Fase 1 (chiudere prima l'anello e i confini di sicurezza)**: implementare prioritariamente **schema disaccoppiato gerarchico + stazionamento IRM + visual servoing locale**, consolidando catena estrinseca, verifica dei timestamp, ripiegamento del braccio e macchina a stati di ripristino in un anello chiuso ripetibile e diagnosticabile;
2. **Fase 2 (introdurre l'ottimizzazione a corpo intero solo sui sotto-compiti fortemente accoppiati)**: attivare Whole-Body IK / QP / MPC esclusivamente nei sotto-compiti in cui «fermare la base rende il problema irrisolvibile» (apertura porte, trazione, inserimento in postazioni strette), lasciando i trasferimenti a Nav2;
3. **Fase 3 (introdurre politiche apprese mantenendo barriere deterministiche ad alta frequenza)**: una volta pronti raccolta dati e involucro di sicurezza, integrare politiche congiunte di imitazione o l'architettura gerarchica «**VLA superiore a bassa frequenza + WBC inferiore ad alta frequenza**» (per l'isolamento asincrono multifrequenza si veda [Deployment edge e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)), senza mai consentire a un grande modello a bassa frequenza di scavalcare limiti di velocità, controllo collisioni ed E-stop.

## 2. Pianificazione della posa di stazionamento e mappa di raggiungibilità inversa (IRM) \{#base-placement}

«Arrivare davanti al tavolo con la navigazione e scoprire che al braccio mancano pochi centimetri per arrivare, oppure che stendendo il gomito si urta la gamba del tavolo» è uno degli errori ingegneristici più comuni nella manipolazione mobile. La soluzione strutturale non consiste nel codificare manualmente offset fissi di stazionamento, ma nell'invertire sistematicamente la regione di sosta della base lungo la catena «**mappa di raggiungibilità / capacità in avanti → mappa di raggiungibilità inversa (IRM) → intersezione con la Costmap planare**»:

- **Mappa di raggiungibilità / capacità in avanti (Capability Map)**: Zacharias, Borst & Hirzinger (IROS 2007) discretizzano lo spazio di lavoro 3D del braccio in una griglia di voxel, campionando sulla sfera di ogni voxel molteplici orientamenti di avvicinamento dell'effettore e risolvendo la cinematica inversa (IK) per quantificare copertura direzionale e qualità cinematica («dove e con quali orientamenti il braccio è più agile»);
- **Mappa di raggiungibilità inversa (Inverse Reachability Map, IRM)**: Vahrenkamp, Asfour & Dillmann (ICRA 2013), tramite inversione di trasformazioni rigide, trasformano il quesito «data la base, dove posso afferrare?» in «data la posa di presa desiderata, dove deve fermarsi la base?», generando una distribuzione 6-DoF/planare precalcolabile offline e interrogabile rapidamente online;
- **Riferimento open-source di implementazione (Reuleaux)**: Makhal & Goins (IEEE IRC 2018) hanno rilasciato nell'ecosistema ROS il pacchetto open-source **Reuleaux**, che genera offline mappe di raggiungibilità, capability map e unioni multi-obiettivo, restituendo rapidamente tramite interrogazione inversa gli insiemi candidati di stazionamento della base.

Per distinguere durante il campionamento dei voxel tra «arrivare appena a braccio teso (vicino alla singolarità)» e «trovarsi nella regione di lavoro confortevole ad alta destrezza», si impiega comunemente l'**indice di manipolabilità di Yoshikawa** (Yoshikawa, *IJRR* 1985) per misurare la capacità locale di trasmissione delle velocità della configurazione articolare corrente $\mathbf{q}_a$:

$$
\begin{equation}\label{eq:mm-manipulability}
w(\mathbf{q}_a)
= \sqrt{\det\!\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\,{}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)^\top\bigr)}
= \prod_{i=1}^{r} \sigma_i\bigl({}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)\bigr)
\end{equation}
$$

Significato dei simboli e confini ingegneristici nell'equazione $\eqref{eq:mm-manipulability}$:

| Simbolo | Dimensione / Unità | Significato fisico e limiti operativi |
| :--- | :--- | :--- |
| $w(\mathbf{q}_a)$ | Scalare non negativo | Indice di manipolabilità di Yoshikawa, geometricamente proporzionale al volume dell'ellissoide di manipolabilità 6D dell'effettore; cresce lontano dalle singolarità e si annulla alla singolarità |
| $\mathbf{q}_a$ | $\mathbb{R}^{n_a}$ (`rad` o `m`) | Vettore di configurazione dei giunti del braccio (soggetto ai limiti di giunto e all'assenza di auto-collisioni) |
| ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ | $\mathbb{R}^{r \times n_a}$ | Jacobiano di base del braccio espresso nel sistema `arm_base` ($r = 6$ per compiti di posa 6D, assumendo $n_a \ge r$ ridondante o a rango pieno) |
| $\sigma_i(\cdot)$ | Numero reale non negativo | $i$-esimo valore singolare di ${}^{\text{arm}}\mathbf{J}_a(\mathbf{q}_a)$ ($r$ in totale); in prossimità di una singolarità, il valore singolare minimo $\sigma_r \to 0$ |

> **Avvertenza dimensionale**: quando si combinano righe di velocità lineare (`m/s`) e angolare (`rad/s`), $w(\mathbf{q}_a)$ dipende dalla scala di lunghezza caratteristica e non va confrontato in valore assoluto tra bracci di lunghezze diverse; nella pratica si valutano separatamente i blocchi traslazionale/rotazionale o si normalizza per la lunghezza caratteristica, filtrando al contempo i voxel marginali tramite il «tasso di superamento IK sulle direzioni sferiche» per evitare punti raggiungibili da una sola angolazione rigida.

Ottenuto offline un insieme di pose raggiungibili dell'effettore ad alta manipolabilità in `arm_base`, $\mathbf{T}_{ee}^{\text{arm}}$, e note online la posa stimata dell'oggetto nella mappa globale $\mathbf{T}_{\text{obj}}^{\text{map}}$ e la posa di presa desiderata rispetto all'oggetto $\mathbf{T}_{\text{grasp}}^{\text{obj}}$ (per cui la posa target dell'effettore vale $\mathbf{T}_{ee}^{\text{map}} = \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}$), applicando la convenzione del tutorial «pedice = sorgente, apice = destinazione» si ricava l'**equazione di inversione IRM per la posa di stazionamento**:

$$
\begin{equation}\label{eq:mm-irm-transform}
\mathbf{T}_{\text{base}}^{\text{map}}
= \mathbf{T}_{ee}^{\text{map}}\,\bigl(\mathbf{T}_{ee}^{\text{base}}\bigr)^{-1}
= \mathbf{T}_{\text{obj}}^{\text{map}}\,\mathbf{T}_{\text{grasp}}^{\text{obj}}\,\bigl(\mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}\bigr)^{-1}
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:mm-irm-transform}$ (tutte matrici di trasformazione omogenea rigida in $\mathrm{SE}(3)$, con traslazione in `m`):

| Simbolo | Trasformazione Sorgente → Destinazione | Significato fisico |
| :--- | :--- | :--- |
| $\mathbf{T}_{\text{base}}^{\text{map}}$ | `base_link` → `map` | Posa candidata di stazionamento della base ottenuta per inversione (da proiettare successivamente in $\mathrm{SE}(2)$ sui vincoli al suolo) |
| $\mathbf{T}_{ee}^{\text{map}}$ | `end_effector` → `map` | Posa target desiderata dell'effettore finale nella mappa globale al momento della presa |
| $\mathbf{T}_{ee}^{\text{base}}$ | `end_effector` → `base_link` | Posa dell'effettore rispetto alla base, composta dal campione di raggiungibilità in avanti e dall'estrinseco fisso di montaggio: $\mathbf{T}_{ee}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\,\mathbf{T}_{ee}^{\text{arm}}$ |
| $\mathbf{T}_{\text{obj}}^{\text{map}}$ | `object` → `map` | Posa stimata dell'oggetto bersaglio nella mappa globale fornita dal modulo di percezione |
| $\mathbf{T}_{\text{grasp}}^{\text{obj}}$ | `grasp` → `object` | Posa di presa desiderata generata dal pianificatore di presa nel sistema locale dell'oggetto (inclusi asse di avvicinamento e orientamento della pinza) |
| $\mathbf{T}_{\text{arm}}^{\text{base}}$ | `arm_base` → `base_link` | Estrinseco meccanico fisso tra la base del braccio e l'origine della base mobile |
| $\mathbf{T}_{ee}^{\text{arm}}$ | `end_effector` → `arm_base` | Campione della mappa di raggiungibilità offline che soddisfa IK, assenza di auto-collisioni e soglia di manipolabilità (equazione $\eqref{eq:mm-manipulability}$) |

**Flusso ingegneristico in quattro passi dall'IRM offline allo stazionamento online**:

1. **Costruzione e compressione offline**: per ogni coppia specifica «base + braccio» si precalcolano i campioni raggiungibili, scartando quelli vicini ai limiti di giunto o a bassa manipolabilità, e si memorizzano su griglia di voxel $\mathbf{T}_{ee}^{\text{base}}$ insieme ai pesi aggregati (tasso di superamento direzionale e manipolabilità normalizzata);
2. **Inversione e filtraggio sulla varietà del suolo**: online si sostituisce nell'equazione $\eqref{eq:mm-irm-transform}$, conservando solo i campioni con quota coerente al piano $|z_{\text{base}}^{\text{map}} - z_{\text{floor}}| \le \varepsilon_z$ e rollio/beccheggio quasi nulli, estraendo la posa di stazionamento planare $(x_{\text{dock}}, y_{\text{dock}}, \theta_{\text{dock}}) \in \mathrm{SE}(2)$;
3. **Intersezione con la Costmap e margine di sicurezza**: si interseca con la Costmap di Nav2 per eliminare i candidati il cui ingombro espanso (`footprint`) collide con gambe dei tavoli o scaffali, ordinando quindi i superstiti per costo del cammino, distanza dal centro dell'area di sosta e densità locale di raggiungibilità — **evitare assolutamente di scegliere punti di stazionamento sul bordo estremo dell'area raggiungibile**, lasciando sempre un margine cuscinetto per l'errore di localizzazione della base;
4. **Passaggio alla rilocalizzazione visiva locale dopo l'arresto**: in linea con la cautela indicata nella [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder#verification-boundary), i metodi comuni SLAM / AMCL presentano tipicamente una deriva di stazionamento dell'ordine di **`3–8 cm`** (valore puramente indicativo di cautela ingegneristica: lo scostamento reale dipende da sensori, qualità della mappa e ambiente, e non costituisce un benchmark universale). Pertanto, una volta arrestata la base, è **severamente vietato afferrare alla cieca sulle coordinate globali `map`**: bisogna commutare immediatamente al sistema locale della telecamera su testa o polso per la verifica visiva secondaria e l'allineamento in visual servoing.

## 3. Calibrazione mano-occhio e visual servoing IBVS/PBVS \{#visual-servoing}

L'assorbimento degli ultimi centimetri residui dopo lo stazionamento dipende interamente da una **calibrazione hand-eye** accurata e da un **anello chiuso di visual servoing locale**.

### 3.1 Catena logica di calibrazione vs albero a singolo genitore ROS 2 `tf2` e calibrazione `AX = XB` \{#hand-eye-calibration}

Le piattaforme di manipolazione mobile integrano spesso due topologie di telecamera, ciascuna dedicata a fasi distinte:

| Topologia | Montaggio fisico | Campo visivo e occlusioni tipiche | Principali fonti di sensibilità all'errore | Ruolo tipico nella manipolazione mobile |
| :--- | :--- | :--- | :--- | :--- |
| **Eye-in-Hand (occhio sulla mano)** | Telecamera fissata rigidamente alla flangia/polso dell'effettore (`end_effector → wrist_camera`) | Si muove con il braccio; la risoluzione cresce avvicinandosi all'oggetto, ma è soggetta ad auto-occlusione delle dita della pinza o sfocatura ravvicinata | Errori di zero dei giunti del braccio, deformazione elastica dei bracci ed estrinseco hand-eye $\mathbf{T}_{\text{cam}}^{ee}$ | Visual servoing locale ravvicinato negli ultimi centimetri, inserimenti di precisione e controllo post-presa dal polso |
| **Eye-to-Hand (occhio esterno alla mano)** | Telecamera montata su montante della base o testa pan-tilt (`base_link → head_camera`) | Campo visivo stabile che inquadra simultaneamente bersaglio ed effettore, ma vicino alla presa il braccio può coprire il bersaglio | Flessioni del supporto, gioco della testa pan-tilt, estrinseco base-camera $\mathbf{T}_{\text{cam}}^{\text{base}}$ ed errore angolare amplificato $d\tan\delta$ | Conferma globale del bersaglio, mappatura locale del piano d'appoggio, generazione dei candidati IRM e monitoraggio dell'avvicinamento grossolano |

> **Catena logica di calibrazione vs albero a singolo genitore ROS 2 `tf2`**: come precisato nella [Panoramica §3.3](/docs/practices/mobile-manipulation/placeholder#extrinsic-chain), `map → odom → base_link → camera → arm_base → end_effector` descrive la **catena logica di propagazione dell'errore e dipendenza di calibrazione**; poiché in ROS 2 `tf2` ogni nodo ammette un solo genitore, l'albero effettivo aggancia separatamente a `base_link` il ramo della camera su testa (`base_link → head_camera`) e il ramo del braccio (`base_link → arm_base → ... → end_effector`), con eventuale telecamera sul polso come figlio `end_effector → wrist_camera`.

Per stimare la trasformazione rigida incognita $X$ tra telecamera e flangia o base del braccio, il metodo classico formula più coppie di variazioni di posa come equazione matriciale **$AX = XB$** (Tsai & Lenz, *IEEE TRA* 1989). Mantenendo la convenzione «pedice = sorgente, apice = destinazione», indicando con $\mathbf{T}_{\text{board}}^{\text{cam}}$ l'osservazione del target di calibrazione stazionario nel sistema telecamera e con $\mathbf{T}_{ee}^{\text{arm}}$ la cinematica diretta del braccio, per due pose di eccitazione arbitrarie $i, j$ valgono:

- **Eye-in-Hand** (incognita $X = \mathbf{T}_{\text{cam}}^{ee}$, target di calibrazione fisso nella scena):
  $$
  \underbrace{\bigl(\mathbf{T}_{ee,j}^{\text{arm}}\bigr)^{-1}\mathbf{T}_{ee,i}^{\text{arm}}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{ee}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$
- **Eye-to-Hand** (incognita $X = \mathbf{T}_{\text{cam}}^{\text{arm}}$, target di calibrazione fissato rigidamente all'effettore; successivamente convertibile nel sistema base tramite $\mathbf{T}_{\text{cam}}^{\text{base}} = \mathbf{T}_{\text{arm}}^{\text{base}}\mathbf{T}_{\text{cam}}^{\text{arm}}$):
  $$
  \underbrace{\mathbf{T}_{ee,j}^{\text{arm}}\bigl(\mathbf{T}_{ee,i}^{\text{arm}}\bigr)^{-1}}_{A_{ij}}\,\underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}
  = \underbrace{\mathbf{T}_{\text{cam}}^{\text{arm}}}_{X}\,\underbrace{\mathbf{T}_{\text{board}}^{\text{cam},j}\bigl(\mathbf{T}_{\text{board}}^{\text{cam},i}\bigr)^{-1}}_{B_{ij}}
  $$

**Punti chiave della risoluzione disaccoppiata in due fasi di Tsai & Lenz (1989)**:

1. **Stima iniziale della rotazione $\mathbf{R}_X$**: sfruttando la trasformazione di similitudine rigida $\mathbf{R}_{A,ij}\mathbf{R}_X = \mathbf{R}_X\mathbf{R}_{B,ij}$, si risolve linearmente la rotazione tramite vettori di Rodrigues modificati (geometricamente equivalente all'allineamento degli assi di rotazione del moto);
2. **Stima successiva della traslazione $\mathbf{t}_X$**: sostituendo $\mathbf{R}_X$ nel sistema lineare $(\mathbf{R}_{A,ij} - \mathbf{I}_3)\mathbf{t}_X = \mathbf{R}_X\mathbf{t}_{B,ij} - \mathbf{t}_{A,ij}$, si ottiene il vettore di traslazione ai minimi quadrati lineari.

**Quattro verifiche obbligatorie di collaudo in campo**:
- **Eccitazione sufficiente su assi non paralleli**: servono almeno due coppie di moti con assi di rotazione non paralleli (nella pratica si coprono ampie escursioni di rollio, beccheggio e imbardata a diverse profondità), altrimenti il sistema lineare è deficiente di rango e $\mathbf{t}_X$ diverge lungo una direzione;
- **Autoverifica di coerenza dell'angolo di rotazione**: una trasformazione di similitudine conserva l'angolo di rotazione, quindi ogni coppia deve soddisfare approssimativamente $\theta(A_{ij}) \approx \theta(B_{ij})$; scostamenti sistematici indicano di solito verso invertito in `tf2`, errori di zero dei giunti o rilevamento errato degli angoli del target;
- **Verifica dell'errore angolare su più distanze**: come illustrato in [Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection), uno scostamento angolare fisso $\delta$ produce a distanza $d$ uno spostamento laterale pari circa a $d\tan\delta$; occorre quindi verificare il residuo di riproiezione a distanza ravvicinata, media e lunga con varie inclinazioni;
- **Verifica di allineamento dei timestamp**: durante l'acquisizione in movimento è vietato combinare immagini e angoli articolari non sincronizzati (si vedano [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) e [Calibrazione online e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis)); conviene stabilizzare brevemente ogni posa prima dello scatto conservando il `t_stamp` originale.

### 3.2 Legge di controllo del visual servoing e confronto IBVS / PBVS / 2.5D \{#ibvs-pbvs-comparison}

Sia $\mathbf{s}(\mathbf{m}(t), \mathbf{a}) \in \mathbb{R}^{k}$ il vettore delle feature visive estratte dall'immagine corrente o dalla posa 3D e $\mathbf{s}^*$ la configurazione di riferimento desiderata; per un bersaglio statico, la derivata temporale delle feature è legata al twist spaziale 6D della telecamera $\mathbf{v}_c = [v_{cx}, v_{cy}, v_{cz}, \omega_{cx}, \omega_{cy}, \omega_{cz}]^\top \in \mathbb{R}^6$ da $\dot{\mathbf{s}} = \mathbf{L}_s \mathbf{v}_c$. Seguendo il progetto classico a convergenza esponenziale proporzionale di Chaumette & Hutchinson (*IEEE RAM* 2006, 2007), con dinamica desiderata $\dot{\mathbf{e}} = -\lambda_{\text{vs}}\mathbf{e}$, la **legge di controllo in velocità del visual servoing** è:

$$
\begin{equation}\label{eq:mm-visual-servo}
\mathbf{e}(t) = \mathbf{s}\bigl(\mathbf{m}(t),\, \mathbf{a}\bigr) - \mathbf{s}^*,
\qquad
\mathbf{v}_c = -\lambda_{\text{vs}}\,\widehat{\mathbf{L}}_s^{+}\,\mathbf{e}(t)
\end{equation}
$$

Significato dei simboli e opzioni implementative nell'equazione $\eqref{eq:mm-visual-servo}$:

| Simbolo | Dimensione / Unità | Significato fisico e note di implementazione |
| :--- | :--- | :--- |
| $\mathbf{e}(t)$ | $\mathbb{R}^k$ | Vettore di errore delle feature visive (converge a $\mathbf{0}$ ad allineamento raggiunto) |
| $\mathbf{s}(\mathbf{m}(t), \mathbf{a})$ | $\mathbb{R}^k$ | Feature visive correnti (es. coordinate normalizzate di punti immagine, momenti di regione o parametri di posa in PBVS), calcolate dalle misure grezze $\mathbf{m}(t)$ e dai parametri intrinseci/di calibrazione $\mathbf{a}$ |
| $\mathbf{s}^*$ | $\mathbb{R}^k$ | Feature di riferimento desiderate per la presa o pre-presa (ottenute per dimostrazione o per proiezione dalla posa di presa) |
| $\mathbf{v}_c$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | Twist lineare e angolare desiderato della telecamera espresso nel **sistema camera**; in Eye-in-Hand viene mappato tramite lo jacobiano della camera in comandi di velocità dell'effettore o a corpo intero |
| $\lambda_{\text{vs}}$ | Scalare positivo (`s⁻¹`) | Guadagno di convergenza; valori troppo elevati inducono oscillazioni da ritardo o l'uscita delle feature dal campo visivo, per cui si abbina spesso a guadagno adattivo e limitazione di velocità |
| $\mathbf{L}_s,\; \widehat{\mathbf{L}}_s^{+}$ | $\mathbb{R}^{k \times 6},\; \mathbb{R}^{6 \times k}$ | Matrice di interazione (Interaction Matrix / Image Jacobian) e pseudoinversa di Moore-Penrose della sua stima; approssimazioni tipiche sono profondità corrente $\widehat{\mathbf{L}}_s = \mathbf{L}_s$, profondità desiderata $\mathbf{L}_{s^*}$ o media simmetrica $\frac{1}{2}(\mathbf{L}_s + \mathbf{L}_{s^*})$ |

> **Nota sui bersagli in movimento**: l'equazione $\eqref{eq:mm-visual-servo}$ presuppone un bersaglio statico ($\partial \mathbf{e}/\partial t = \mathbf{0}$); se durante la manipolazione mobile si insegue un oggetto in movimento, occorre aggiungere il termine di compensazione in avanti $-\widehat{\mathbf{L}}_s^{+}\,\frac{\partial \mathbf{e}}{\partial t}$ per sopprimere l'errore di inseguimento a regime.

Confronto dei compromessi tra le tre famiglie classiche di visual servoing (la variante ibrida 2.5D è dovuta a Malis, Chaumette & Boudet, *IEEE TRA* 1999):

| Schema di servoing | Spazio delle feature d'errore $\mathbf{s}$ | Requisiti su modello 3D / profondità | Traiettoria 3D della camera e tenuta nel FOV | Sensibilità agli errori di calibrazione e rischi di convergenza | Uso consigliato nella manipolazione mobile |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **IBVS (basato sull'immagine)** | Feature immagine 2D (es. punti normalizzati, momenti di regione) | Non richiede modello CAD 3D completo, ma $\mathbf{L}_s$ dipende dalla profondità $Z$ dei punti (approssimata o da mappa di profondità) | Traiettoria quasi rettilinea nello spazio immagine, ma forti rotazioni attorno all'asse ottico possono causare un marcato arretramento 3D («ritirata di Chaumette») | **Più robusto** a errori statici di parametri intrinseci ed estrinseci hand-eye; tuttavia soffre di **singolarità di $\mathbf{L}_s$ e minimi locali** | **Allineamento fine ravvicinato finale** dopo lo stazionamento (es. imbocco bottiglia, fiducial o bordo di inserimento) |
| **PBVS (basato sulla posa)** | Errore di posa 3D tra camera e bersaglio (traslazione $\mathbf{t}$ + asse-angolo $\theta\mathbf{u}$) | Richiede modello geometrico 3D noto del bersaglio oppure stima RGB-D / Tag affidabile | Traiettoria quasi rettilinea nello spazio cartesiano 3D, fisicamente intuitiva | Durante la rotazione il bersaglio può **uscire dal campo visivo (FOV)**; più sensibile a errori su intrinseci, estrinseci e rumore di profondità | **Avvicinamento a medio raggio in pre-presa** con ampio margine di FOV, o allineamento grossolano con la telecamera su testa |
| **Visual servoing ibrido 2.5D** | Sottoinsieme di feature immagine (es. coordinate di un punto + $\log(Z/Z^*)$) e rotazione $\theta\mathbf{u}$ da decomposizione di omografia | Non richiede modello 3D completo, ma solo decomposizione omografica o piano di riferimento approssimato (dipende da rapporti di profondità anziché da scala assoluta) | Disaccoppia rotazione e traslazione, coniugando traiettoria 3D stabile e permanenza delle feature nel FOV | Compromesso tra dipendenza dal modello di PBVS e minimi locali di IBVS; sensibile al rumore delle feature e alla degenerazione dell'omografia (es. rottura dell'ipotesi di coplanarità) | **Fase transitoria di pre-allineamento** da grandi errori iniziali di posa, con passaggio fluido al contatto o al raffinamento IBVS |

## 4. Coordinamento a corpo intero base-braccio nello spazio nullo \{#whole-body-nullspace}

Quando il compito richiede il moto simultaneo e fluido di base e braccio (apertura di porte, estrazione di cassetti, pulizia su ampie superfici o estensione del braccio durante l'avvicinamento), ci colleghiamo direttamente alla cinematica differenziale a corpo intero già definita nella [Panoramica sulla manipolazione mobile §3.2](/docs/practices/mobile-manipulation/placeholder#diff-kinematics) (equazione `eq:mm-diff-kinematics`): $\dot{\mathbf{x}}_{ee} = \mathbf{J}_{\text{wb}}(\mathbf{q})\boldsymbol{\xi} = [\mathbf{J}_b(\mathbf{q})\;\; \mathbf{J}_a(\mathbf{q})]\,[\boldsymbol{\nu}_b^\top\;\; \dot{\mathbf{q}}_a^\top]^\top$, dove $\mathbf{J}_b(\mathbf{q}) = \mathbf{J}_{\text{base}}(\mathbf{q})\mathbf{S}(\mathbf{q}_b)$ incorpora intrinsecamente i vincoli della base omnidirezionale o differenziale anolonoma. Qui non ripetiamo le matrici geometriche della base, ma affrontiamo direttamente la **ripartizione dei gradi di libertà ridondanti**.

### 4.1 Minimi quadrati smorzati pesati e proiezione nello spazio nullo \{#nullspace-projection}

Poiché sulle piattaforme tipiche di manipolazione mobile vale $m_b + n_a > 6$, esistono gradi di libertà ridondanti impiegabili per ottimizzare obiettivi secondari. Combinando i minimi quadrati smorzati pesati (inversa robusta alle singolarità, Nakamura & Hanafusa, *ASME JDSMC* 1986) e la proiezione nello spazio nullo (Liégeois, *IEEE TSMC* 1977), si ottiene la **legge di controllo di coordinamento a corpo intero nello spazio nullo tra base e braccio**:

$$
\begin{equation}\label{eq:mm-nullspace}
\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}
= \mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top\bigl(\mathbf{J}_{\text{wb}}\mathbf{W}^{-1}\mathbf{J}_{\text{wb}}^\top + \lambda^2 \mathbf{I}_6\bigr)^{-1},
\qquad
\boldsymbol{\xi}
= \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\,\dot{\mathbf{x}}_{ee}^{\text{des}}
+ \bigl(\mathbf{I}_{m_b + n_a} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}\mathbf{J}_{\text{wb}}\bigr)\,\boldsymbol{\xi}_0
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:mm-nullspace}$:

| Simbolo | Dimensione / Unità | Significato fisico e intuizione di taratura |
| :--- | :--- | :--- |
| $\boldsymbol{\xi} = [\boldsymbol{\nu}_b^\top, \dot{\mathbf{q}}_a^\top]^\top$ | $\mathbb{R}^{m_b + n_a}$ | Comandi di velocità indipendenti degli attuatori a corpo intero (velocità della base nel sistema corpo $\boldsymbol{\nu}_b$ e velocità dei giunti del braccio $\dot{\mathbf{q}}_a$) |
| $\dot{\mathbf{x}}_{ee}^{\text{des}}$ | $\mathbb{R}^6$ (`m/s`, `rad/s`) | Twist desiderato del compito principale per l'effettore finale (proveniente ad esempio dalla trasformazione in coordinate del visual servoing $\eqref{eq:mm-visual-servo}$ o dall'inseguimento di traiettoria) |
| $\mathbf{W} = \operatorname{diag}(\mathbf{W}_b, \mathbf{W}_a)$ | $\mathbb{R}^{(m_b + n_a) \times (m_b + n_a)}$ | Matrice diagonale definita positiva dei pesi: aumentando il peso della base $\mathbf{W}_b$ si privilegia il movimento del braccio più leggero e agile; riducendo gradualmente $\mathbf{W}_b$ vicino ai limiti o alle singolarità del braccio si introduce la compensazione della base |
| $\lambda > 0$ | Scalare | Coefficiente di smorzamento (termine di Levenberg-Marquardt); previene l'esplosione delle velocità in prossimità delle singolarità a prezzo di un lieve errore residuo di inseguimento |
| $\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda}$ | $\mathbb{R}^{(m_b + n_a) \times 6}$ | Pseudoinversa destra smorzata pesata dello jacobiano a corpo intero |
| $\boldsymbol{\xi}_0$ | $\mathbb{R}^{m_b + n_a}$ | Velocità di riferimento del compito secondario desiderato (tipicamente salita del gradiente di una funzione potenziale $\boldsymbol{\xi}_0 = k_0\,\mathbf{S}_{\text{red}}^\top\nabla_{\mathbf{q}} H(\mathbf{q})$, con $k_0 > 0$ e $\mathbf{S}_{\text{red}} = \operatorname{diag}(\mathbf{S}(\mathbf{q}_b),\, \mathbf{I}_{n_a})$ per proiettare il gradiente generalizzato nello spazio delle velocità indipendenti) |

:::warning[Confine di lieve dispersione verso il compito principale dovuto al termine di smorzamento $\lambda > 0$]
Quando $\lambda = 0$ e $\mathbf{J}_{\text{wb}}$ ha rango pieno per righe, vale $\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0} = \mathbf{I}_6$, e il secondo termine soddisfa l'ortogonalità esatta $\mathbf{J}_{\text{wb}}(\mathbf{I} - \mathbf{J}_{\text{wb}}^{\#,\mathbf{W},0}\mathbf{J}_{\text{wb}})\boldsymbol{\xi}_0 = \mathbf{0}$, per cui il compito secondario non perturba affatto la velocità dell'effettore. Non appena però si attiva $\lambda > 0$ (indispensabile in produzione per evitare singolarità), risulta $\mathbf{J}_{\text{wb}}\mathbf{J}_{\text{wb}}^{\#,\mathbf{W},\lambda} \ne \mathbf{I}_6$, generando **una lieve dispersione del compito secondario $\boldsymbol{\xi}_0$ nello spazio del compito principale**, particolarmente visibile vicino alle singolarità. In ingegneria conviene usare uno smorzamento minimo o adattivo lontano dalle singolarità e attenuare $k_0$ quando lo smorzamento elevato è attivo, impedendo alla base di «spingere fuori allineamento» l'effettore finale.

Per confrontare direttamente nel browser o su sola CPU l'irraggiungibilità a base fissa rispetto al coordinamento a corpo intero a 6 DoF, quantificare l'errore di ortogonalità per $\lambda = 0$, l'identità chiusa della perdita del compito secondario per $\lambda > 0$ e la protezione mediante smorzamento vicino alle singolarità, è possibile provare la [Sandbox e console interattiva di cinematica inversa coordinata a corpo intero (Whole-Body IK) nello spazio nullo base-braccio](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox#interactive-playground) (con console interattiva nel browser in puro TypeScript e 13 unit test deterministici in sola libreria standard Python 3; verifica esclusivamente cinematica a scopo didattico, priva di dinamica o campi di collisione).
:::

### 4.2 Compiti secondari tipici, vincoli rigidi QP e anello chiuso a doppia scala temporale \{#qp-constraints-and-loop}

Nello spazio nullo dell'equazione $\eqref{eq:mm-nullspace}$ si sovrappongono abitualmente tre funzioni potenziali differenziabili $H(\mathbf{q})$ (spingendo in salita lungo il gradiente la postura a corpo intero verso configurazioni più favorevoli):

1. **Salita lungo il gradiente di manipolabilità**: ponendo $H_{\text{man}}(\mathbf{q}_a) = w(\mathbf{q}_a)$ (equazione $\eqref{eq:mm-manipulability}$), il gradiente analitico o alle differenze finite allontana il braccio dalle singolarità, «richiamando» fluidamente la base mentre il braccio si estende in avanti per mantenere una configurazione ottimale;
2. **Centratura rispetto ai limiti di giunto**: ponendo $H_{\text{lim}}(\mathbf{q}_a) = -\frac{1}{2n_a}\sum_{i=1}^{n_a}\bigl(\frac{q_{a,i} - \bar{q}_{a,i}}{q_{a,i}^{\max} - q_{a,i}^{\min}}\bigr)^2$ (con $\bar{q}_{a,i} = \frac{1}{2}(q_{a,i}^{\min} + q_{a,i}^{\max})$), si riportano i giunti verso il centro della corsa preservando margine per i contatti successivi;
3. **Mantenimento dell'orientamento verso il bersaglio**: ponendo $H_{\text{head}}(\mathbf{q}) = -\frac{1}{2}\operatorname{wrap}\bigl(\operatorname{atan2}(y_{\text{obj}} - y_b,\, x_{\text{obj}} - x_b) - \theta_b\bigr)^2$ (con riduzione dell'angolo in $(-\pi, \pi]$), si mantengono la telecamera frontale su testa e l'area operativa principale del braccio rivolte verso l'oggetto, riducendo il rischio di perdita dal campo visivo.

**Perché i controllori di produzione sostituiscono quasi sempre la proiezione analitica con una QP?** La forma analitica $\eqref{eq:mm-nullspace}$ non consente di imporre nativamente disuguaglianze rigide. In linea con **NEO** (Haviland et al., 2022) e con [Principi del controllore MPC](/docs/foundations/controllers/mpc), una QP di velocità a corpo intero di livello produttivo deve includere almeno la seguente lista di vincoli espliciti:

- **Inseguimento cinematico con rilassamento**: il termine di inseguimento del twist desiderato dell'effettore funge da costo dominante (o da vincolo con variabili di slack $\boldsymbol{\epsilon}$, garantendo degradazione graduale anziché fallimento del risolutore se il bersaglio è irraggiungibile);
- **Limiti fisici di base e giunti**: limiti massimi di velocità lineare/angolare, rampe di accelerazione/decelerazione (coordinate con l'inviluppo di frenata), vincoli anolonomi (soddisfatti nativamente da $\mathbf{S}_{\text{diff}}$ sulle basi differenziali) e limiti morbidi predittivi sulla posizione dei giunti sul passo di controllo per evitare urti contro i finecorsa meccanici;
- **Auto-collisione ed evitamento ostacoli**: disuguaglianze di smorzamento in velocità basate su campi di distanza con segno (SDF) o distanze tra capsule tra base, bordo tavolo e montanti (minore è la distanza, minore è la velocità normale di avvicinamento consentita);
- **Stabilità dell'intero robot e commutazione al contatto**: margine di proiezione orizzontale del baricentro / limitazione di velocità sotto carico; all'ingresso nelle fasi di contatto fisico come apertura porte, estrazione cassetti o inserimenti, commutazione a controllo di impedenza o ammettenza secondo [Controllori, Capitolo 6: Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control), con saturazione della forza di contatto e delle coppie di giunto.

Il diagramma seguente mostra l'**architettura ad anello chiuso a doppia scala temporale** tra visual servoing e coordinamento a corpo intero:

```mermaid
flowchart LR
    subgraph SLOW["Anello esterno: pianificazione semantica a bassa frequenza e rilocalizzazione (asincrono non bloccante)"]
        PLAN["Pianificatore di compiti / Macchina a stati semantica<br/>selezione bersaglio · area di stazionamento IRM · gestione anomalie"]
        DET["Rilevamento visivo locale ed estrazione posa/feature<br/>conservazione t_stamp originale · scarico percezione 3D"]
    end

    subgraph FAST["Anello interno: visual servoing ad alta frequenza e coordinamento a corpo intero (anello chiuso deterministico)"]
        VS["Legge di visual servoing (eq:mm-visual-servo)<br/>IBVS / PBVS / 2.5D genera twist desiderato dell'effettore"]
        WB["Controllore di coordinamento a corpo intero<br/>proiezione nello spazio nullo (eq:mm-nullspace) o risolutore QP rigido"]
        GUARD["Barriere di sicurezza deterministiche<br/>limite frenata · taglio rampe · clamp collisione/coppia · arbitraggio E-stop"]
    end

    HW["Driver base + servo / interfaccia impedenza braccio<br/>encoder · IMU · corrente pinza e osservazione da polso"]

    PLAN -->|"Feature target s* e vincoli di fase"| VS
    DET -->|"Errore feature e(t) (dopo verifica età frame)"| VS
    VS -->|"Twist desiderato dell'effettore"| WB
    WB -->|"Comando di velocità a corpo intero xi"| GUARD
    GUARD -->|"Comando sicuro velocità / coppia"| HW
    HW -->|"Stato giunti q, posa e t_stamp originale"| WB
    HW -->|"Immagine con timestamp e istantanea propriocettiva"| DET
    HW -->|"Ritorno stato indipendente ed eventi di anomalia"| PLAN
```

## 5. Macchina a stati end-to-end e ripristino dai guasti con RUA \{#state-machine}

L'affidabilità a lungo termine di una dimostrazione di manipolazione mobile non si misura su «quanto corre velocemente nel caso nominale», bensì dalla codifica esplicita nella macchina a stati di tutti i rami di anomalia — occlusioni, derive, prese a vuoto, timeout su contatti irreversibili ed E-stop — in piena coerenza con la classificazione degli effetti collaterali e la disciplina di verifica indipendente del [Capitolo 2 della teoria RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety).

### 5.1 Macchina a stati end-to-end con rami di anomalia e matrice di ripristino \{#recovery-matrix}

```mermaid
flowchart TB
    IDLE["IDLE: attesa e autodiagnostica"] --> NAV["NAVIGATE: navigazione globale verso l'area target"]
    NAV --> VIS["VISUAL_CONFIRM: conferma visiva locale del bersaglio"]
    VIS --> DOCK["DOCK_IRM: stazionamento IRM e frenata della base"]
    DOCK --> SERVO["LOCAL_SERVO: allineamento con visual servoing locale"]
    SERVO --> GRASP["GRASP_EXECUTE: esecuzione presa (contatto irreversibile)"]
    GRASP --> VERIFY["GRASP_VERIFY: autoverifica indipendente della presa su doppio fotogramma"]
    VERIFY --> TUCK["TUCK_ARM: ripiegamento del braccio in postura compatta a baricentro basso"]
    TUCK --> TRANS["TRANSPORT: navigazione di trasporto verso l'area di posa"]
    TRANS --> PLACE["PLACE_EXECUTE: esecuzione posa (contatto irreversibile)"]
    PLACE --> DONE["DONE: completamento verificato in modo indipendente"]

    RETRY["RETRY: backoff limitato e riacquisizione (read_only / idempotente)"]
    RECOVER["RECOVER: ripristino deterministico limitato (rilocalizzazione / ripianificazione / arretramento)"]
    UNK["UNKNOWN_STATE: blocca ogni scrittura, consente solo ri-osservazione in sola lettura"]
    ABORT["ABORT: arresto sicuro, segnala onestamente claimed_done=false"]
    ESTOP["ESTOP: bypass E-stop con blocco esente da throttling / STO hardware"]

    VIS -.->|"Frame scaduto / sfocatura transitoria"| RETRY
    RETRY -.->|"Budget residuo disponibile"| VIS
    VIS -.->|"Bersaglio assente / occluso"| RECOVER
    NAV -.->|"Deriva localizzazione / percorso ostruito"| RECOVER
    DOCK -.->|"Nessuna intersezione IRM priva di collisioni"| RECOVER
    SERVO -.->|"Perdita feature / timeout"| RECOVER
    VERIFY -.->|"Chiusura a vuoto / slittamento"| RECOVER
    TUCK -.->|"Conflitto di ingombro o limiti"| RECOVER
    TRANS -.->|"Caduta in trasporto / corridoio bloccato"| RECOVER
    RECOVER -.->|"Rientro con arretramento in NAVIGATE / VIS"| NAV
    RECOVER -.->|"Budget esaurito"| ABORT
    RETRY -.->|"Budget esaurito"| ABORT

    GRASP -.->|"Timeout RPC (vietato ritentare alla cieca la presa)"| UNK
    PLACE -.->|"Timeout RPC (vietato ritentare alla cieca la posa)"| UNK
    UNK -.->|"Dopo conferma di resolve_unknown_state"| RECOVER
    UNK -.->|"Sonda fallita o oltre limite"| ABORT

    NAV -.->|"Fuori limiti / caduta / Watchdog"| ESTOP
    SERVO -.->|"Picco di velocità / trigger E-stop"| ESTOP
    GRASP -.->|"Sovraforza / trigger E-stop"| ESTOP
    TRANS -.->|"Trigger E-stop"| ESTOP
    ESTOP -.->|"Ripristinabile solo con operator_ack is True"| IDLE
```

Le regole di ripristino dalle anomalie per fase sono riepilogate di seguito (allineate a [RUA Capitolo 2 §3.1: classificazione degli effetti collaterali](/docs/foundations/agentic-robotics/rua-runtime-and-safety#contract-elements) e al [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)):

| Fase / Anomalia | Classe di effetto collaterale | Verdetto del `Temporal Verifier` | Strategia deterministica di ripristino e confini rigidi |
| :--- | :--- | :--- | :--- |
| **`NAVIGATE` percorso bloccato / deriva di localizzazione** | `reversible_motion` | `RECOVER` oppure `ABORT` | Se il residuo supera la soglia, arresto e attesa di rilocalizzazione; se la mappa segnala assenza di deviazione validata (`NO_VALIDATED_BYPASS`), vietato urtare alla cieca: passa direttamente ad `ABORT` segnalando `claimed_done=false` |
| **`VISUAL_CONFIRM` frame obsoleto / occlusione** | `read_only` | `RETRY` / `RECOVER` | `t_stamp` mancante, nel futuro o oltre l'età massima attiva il rifiuto fail-closed con riacquisizione dopo backoff; occlusione persistente attiva un angolo di osservazione attivo o rientra in `NAVIGATE` per cambiare vista |
| **`DOCK_IRM` nessuna intersezione priva di collisioni** | `reversible_motion` | `RECOVER` / `ABORT` | Amplia il settore candidato di stazionamento IRM o richiede al pianificatore superiore una nuova direzione di avvicinamento; esaurito il budget passa ad `ABORT` |
| **`LOCAL_SERVO` perdita feature / timeout** | `reversible_motion` | `RECOVER` | Esegue subito `safe_stop` e arretra alla posa di osservazione pre-presa per ripetere `VISUAL_CONFIRM`; vietato avanzare in anello aperto alla cieca |
| **`GRASP_EXECUTE` / `PLACE_EXECUTE` timeout** | **`irreversible_contact`** | `UNKNOWN_STATE` → `RECOVER` | **Severamente vietato ritentare alla cieca**; esegue subito `safe_stop` e blocca lo stato in `UNKNOWN_STATE`, bloccando ogni strumento di scrittura e ammettendo solo `resolve_unknown_state` in sola lettura prima di decidere se sollevare, arretrare o abortire |
| **`GRASP_VERIFY` chiusura a vuoto / slittamento** | `read_only` (verifica) + `reversible_motion` (arretramento) | `RECOVER` | Apre la pinza e arretra in sicurezza, rientrando nella sequenza `VISUAL_CONFIRM → DOCK_IRM → LOCAL_SERVO` entro il limite rigido `recover_max` |
| **`TUCK_ARM` / `TRANSPORT` anomalia in transito** | `reversible_motion` | `RECOVER` / `ABORT` | Conflitto di ripiegamento: rientra in configurazione articolare sicura prima di riprovare; perdita dell'oggetto durante il trasporto: arresto immediato e rientro alla ripresa o segnalazione di incompleto |
| **`ESTOP` / fuori limiti / timeout Watchdog** | **`safety_bypass`** | `ABORT` | **Scavalca incondizionatamente throttling, deduplicazione e lock ottimistico** attivando `estop_latched=True`; il reset richiede esplicitamente `operator_ack is True`, con circuito fisico E-stop / STO indipendente sull'hardware reale |

**Tre dettagli ingegneristici spesso trascurati ma determinanti**:

1. **Eseguire sempre il ripiegamento del braccio (`TUCK_ARM`) prima di spostare la base**: avviare la navigazione con il braccio esteso non solo supera il `footprint` statico della Costmap di Nav2 rischiando urti contro stipiti o scaffali, ma sposta in avanti il baricentro complessivo (con il carico), riducendo drasticamente il margine di stabilità in accelerazione e frenata. Il passaggio a `TRANSPORT` va sbloccato solo dopo aver verificato il completo ripiegamento e bloccaggio del braccio;
2. **Allineamento estrinseco su tutta la catena e conservazione del timestamp**: ogni trasformazione di posa e osservazione d'immagine deve conservare il timestamp di acquisizione originale `t_stamp`, evitando qualsiasi sovrascrittura con «l'istante di ricezione» lato ricevente (si vedano [§3.1](#hand-eye-calibration) e [Parametri estrinseci e proiezione dei sensori](/docs/foundations/perception/sensor-projection));
3. **Autoverifica del successo di presa (`GRASP_VERIFY`)**: non ci si può mai fidare del solo flag `gripper_closed == True`: una pinza completamente chiusa può indicare semplicemente una chiusura a vuoto. In produzione vanno verificati congiuntamente **l'intervallo di apertura delle dita**, **la corrente/coppia del motore** e la **coerenza su doppio fotogramma dalla camera sul polso** (si vedano [Percezione visuo-tattile e manipolazione con mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation) e il [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)).

### 5.2 Blueprint architetturale concettuale fail-closed (E-stop esente da throttling e separazione dell'idempotenza) \{#fail-closed-blueprint}

Il frammento seguente è un **blueprint architetturale concettuale** che mostra come l'involucro di esecuzione unifichi in un singolo ingresso seriale a singolo scrittore: precedenza dell'E-stop esente da throttling, mantenimento della deduplicazione idempotente su `reset_estop`, whitelist rigorosa, validazione numerica contro `None`/`bool`/`NaN`/`Inf`, lock ottimistico e isolamento `UNKNOWN_STATE` per i contatti irreversibili (in linea con il confine verificato nel codice sorgente del [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox#latency-age-estop-matrix), si utilizza `is True` per evitare la trappola `bool("false") == True`):

```python
# Blueprint architetturale concettuale (non è un modulo eseguibile del repository;
# su hardware reale occorre integrare un processo real-time indipendente robotd e circuito fisico E-stop / STO)
from dataclasses import dataclass
import math
from typing import Any, Literal, Protocol

SideEffect = Literal["safety_bypass", "read_only", "reversible_motion", "irreversible_contact"]
Verdict = Literal[
    "OK", "REJECTED_ALLOWLIST", "REJECTED_INPUT", "REJECTED_PRECONDITION",
    "STALE_PLAN", "TIMED_OUT", "POSTCOND_FAILED", "UNKNOWN_STATE", "ESTOP_LATCHED",
]

ALLOWED_TOOLS: dict[str, SideEffect] = {
    "safe_stop": "safety_bypass",
    "estop": "safety_bypass",
    "reset_estop": "safety_bypass",
    "get_observation": "read_only",
    "resolve_unknown_state": "read_only",
    "navigate_to": "reversible_motion",
    "dock_irm": "reversible_motion",
    "local_servo": "reversible_motion",
    "tuck_arm": "reversible_motion",
    "grasp": "irreversible_contact",
    "place": "irreversible_contact",
}


def is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def is_strict_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def safe_frame_age(t_now: Any, t_stamp: Any) -> float | None:
    if not (is_finite_number(t_now) and is_finite_number(t_stamp)):
        return None
    if t_stamp > t_now:
        return None  # Rifiuta timestamp futuri (fail-closed)
    return float(t_now) - float(t_stamp)


@dataclass(frozen=True)
class SkillReceipt:
    idempotency_key: str
    tool: str
    status: Verdict
    replayed: bool
    reason: str
    state_version_after: int


class MobileManipDaemon(Protocol):
    def snapshot(self) -> dict[str, Any]: ...
    def safe_stop(self, reason: str) -> None: ...
    def latch_estop(self, reason: str) -> None: ...
    def clear_estop(self) -> None: ...
    def run_with_timeout(self, tool: str, args: dict[str, Any], timeout_s: float) -> dict[str, Any]: ...


class FailClosedMMExecutor:
    def __init__(self, daemon: MobileManipDaemon, verifier: Any,
                 max_frame_age_s: float = 0.25, max_loc_residual_m: float = 0.045) -> None:
        self._daemon = daemon
        self._verifier = verifier
        self._max_frame_age_s = max_frame_age_s
        self._max_loc_residual_m = max_loc_residual_m
        self._seen: dict[str, SkillReceipt] = {}  # In produzione va persistito in un registro append-only
        self._unknown_state = False

    def submit_serial(self, req: dict[str, Any]) -> SkillReceipt:
        tool = req.get("tool")
        key = req.get("idempotency_key")
        args = req.get("args", {})
        if not isinstance(tool, str) or tool not in ALLOWED_TOOLS:
            return self._emit("", str(tool), "REJECTED_ALLOWLIST", False, "tool_not_in_allowlist", cache=False)

        # 1) safe_stop / estop prima della validazione parametri e della cache idempotente, con cache=False:
        #    mai soggetti a throttling, mai deduplicati, non sovrascrivono il registro
        if tool in ("safe_stop", "estop"):
            reason = str(args.get("reason", tool)) if isinstance(args, dict) else tool
            if tool == "estop":
                self._daemon.latch_estop(reason)
                return self._emit(str(key or ""), tool, "ESTOP_LATCHED", False, reason, cache=False)
            self._daemon.safe_stop(reason)
            return self._emit(str(key or ""), tool, "OK", False, reason, cache=False)

        if not isinstance(args, dict):
            return self._emit("", tool, "REJECTED_INPUT", False, "args_must_be_dict", cache=False)
        if not isinstance(key, str) or not key.strip():
            return self._emit("", tool, "REJECTED_INPUT", False, "missing_idempotency_key", cache=False)

        # 2) Controllo duplicati in cache idempotente (include reset_estop per impedire il replay di vecchi reset)
        if key in self._seen:
            prev = self._seen[key]
            return SkillReceipt(prev.idempotency_key, prev.tool, prev.status, True, prev.reason, prev.state_version_after)

        # 3) reset_estop aggira throttling e lock di versione, ma richiede strettamente operator_ack is True (vietato bool("false"))
        if tool == "reset_estop":
            if args.get("operator_ack") is not True:
                return self._emit(key, tool, "REJECTED_PRECONDITION", False, "operator_ack_must_be_true", cache=True)
            self._daemon.clear_estop()
            return self._emit(key, tool, "OK", False, "estop_cleared", cache=True)

        # 4) Strumenti ordinari: verifica del lock ottimistico (escludendo bool)
        snap = self._daemon.snapshot()
        exp_ver = req.get("expected_state_version")
        cur_ver = snap.get("state_version")
        if not (is_strict_int(exp_ver) and is_strict_int(cur_ver)) or exp_ver != cur_ver:
            return self._emit(key, tool, "STALE_PLAN", False, "state_version_mismatch", cache=True)

        side_effect = ALLOWED_TOOLS[tool]
        age = safe_frame_age(snap.get("t_now"), snap.get("t_stamp"))
        loc_res = snap.get("loc_residual_m")

        # 5) Validazione uniforme del budget di timeout (escludendo None / bool / NaN / Inf / valori non positivi)
        default_timeout = 2.0 if side_effect == "read_only" else None
        timeout_s = req.get("timeout_s", default_timeout)
        if not is_finite_number(timeout_s) or float(timeout_s) <= 0.0:
            return self._emit(key, tool, "REJECTED_INPUT", False, "invalid_timeout_s", cache=True)

        # 6) Ri-osservazione in sola lettura consentita sotto UNKNOWN_STATE / ESTOP; ogni strumento di scrittura resta fail-closed
        if side_effect == "read_only":
            try:
                raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
            except TimeoutError:
                return self._emit(key, tool, "TIMED_OUT", False, "read_only_timeout", cache=True)
            if tool == "resolve_unknown_state":
                if not isinstance(raw, dict):
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_obs_invalid", cache=True)
                obs_age = safe_frame_age(raw.get("t_now"), raw.get("t_stamp"))
                obs_res = raw.get("loc_residual_m")
                if obs_age is None or obs_age > self._max_frame_age_s:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_frame_invalid", cache=True)
                if not is_finite_number(obs_res) or float(obs_res) > self._max_loc_residual_m:
                    return self._emit(key, tool, "REJECTED_PRECONDITION", False, "resolve_loc_invalid", cache=True)
                self._unknown_state = False
            return self._emit(key, tool, "OK", False, "read_only_ok", cache=True)

        if snap.get("estop_latched") is True:
            return self._emit(key, tool, "ESTOP_LATCHED", False, "estop_latched", cache=True)
        if self._unknown_state:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "unknown_state_locked", cache=True)
        if age is None or age > self._max_frame_age_s:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "frame_stamp_invalid_or_stale", cache=True)
        if not is_finite_number(loc_res) or float(loc_res) > self._max_loc_residual_m:
            return self._emit(key, tool, "REJECTED_PRECONDITION", False, "localization_residual_invalid_or_high", cache=True)

        try:
            raw = self._daemon.run_with_timeout(tool, args, float(timeout_s))
        except TimeoutError:
            self._daemon.safe_stop(f"{tool}_timeout")
            if side_effect == "irreversible_contact":
                self._unknown_state = True
                return self._emit(key, tool, "UNKNOWN_STATE", False, "irreversible_timeout_locked", cache=True)
            return self._emit(key, tool, "TIMED_OUT", False, "reversible_timeout_stopped", cache=True)

        ok, reason = self._verifier.verify_postcondition(tool, args, raw)
        return self._emit(key, tool, "OK" if ok else "POSTCOND_FAILED", False, reason, cache=True)

    def _emit(self, key: str, tool: str, status: Verdict, replayed: bool, reason: str, cache: bool) -> SkillReceipt:
        raw_ver = self._daemon.snapshot().get("state_version")
        ver_after = raw_ver if is_strict_int(raw_ver) else -1
        rec = SkillReceipt(key, tool, status, replayed, reason, ver_after)
        if cache and key:
            self._seen[key] = rec
        return rec
```

## 6. Modalità di guasto tipiche e limiti di verifica \{#failure-modes}

La tabella seguente sintetizza le 7 classi di guasto ingegneristico più ricorrenti nell'integrazione della manipolazione mobile, indicandone causa principale, segnali diagnostici osservabili e contromisure deterministiche:

| Modalità di guasto | Causa fisica / matematica / ingegneristica | Segnale diagnostico osservabile | Contromisura deterministica | Riferimenti nel sito |
| :--- | :--- | :--- | :--- | :--- |
| **1. Irraggiungibilità o urto contro la gamba del tavolo dopo lo stazionamento** | Mancata inversione dell'area di sosta con IRM, punto scelto sul margine di raggiungibilità o assenza di margine per errore SLAM/AMCL e dilatazione della Costmap | Fallimenti frequenti di IK, braccio quasi teso ($w(\mathbf{q}_a) \to 0$), MoveIt 2 segnala collisione nello stato iniziale o target | Generare l'IRM offline filtrando i campioni a bassa manipolabilità; intersecare aggiungendo margine di errore di localizzazione e `footprint` completo | [§2 IRM](#base-placement) · [Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese) |
| **2. Scostamento sistematico di presa o inversione di direzione** | Verso invertito in `tf2` durante `AX = XB`, assi di rotazione paralleli con deficienza di rango, oppure errore di imbardata $\delta$ amplificato con la distanza $d$ | Le coppie di calibrazione violano $\theta(A_{ij}) \approx \theta(B_{ij})$; errore laterale di presa coerente per segno e crescente (~$d\tan\delta$) con la distanza | Verificare l'orientamento dell'albero a singolo genitore `tf2` e la coerenza degli angoli; integrare moti su assi non paralleli e verificare la riproiezione a distanza vicina, media e lunga | [§3.1 Calibrazione hand-eye](#hand-eye-calibration) · [Estrinseci e proiezione](/docs/foundations/perception/sensor-projection) |
| **3. «Trascinamento» del bersaglio o vibrazione in servoing durante il movimento** | Disallineamento di timestamp tra frequenze diverse, frame vecchi dalla coda con `t_stamp` sovrascritto alla ricezione, oppure guadagno $\lambda_{\text{vs}}$ eccessivo rispetto al ritardo | Preciso da fermo, devia appena base o braccio si muovono; picco di `t_now - t_stamp`; oscillazioni ad alta frequenza intorno al bersaglio | Conservare il timestamp originale e interrogare `tf2` con interpolazione a `t_stamp`; attivare gate fail-closed sull'età del frame, ridurre $\lambda_{\text{vs}}$ e applicare taglio alle rampe | [ODO e timestamp](/docs/foundations/perception/odo-timestamps-state-estimation) · [§3.2 Visual servoing](#ibvs-pbvs-comparison) |
| **4. Perdita di feature / ritirata della camera o minimo locale** | Arretramento 3D di IBVS sotto grandi rotazioni, $\mathbf{L}_s$ vicino alla singolarità, oppure uscita del bersaglio dal FOV finito durante la rotazione in PBVS | Le feature scorrono oltre il bordo e spariscono, la camera arretra bruscamente lungo Z, l'errore ristagna in un plateau | Passare a 2.5D o PBVS → IBVS a stadi per grandi deviazioni iniziali; imporre margine di sicurezza nel FOV e arresto `safe_stop` alla perdita | [§3.2 Visual servoing](#ibvs-pbvs-comparison) |
| **5. Contrasto tra base e braccio o tremolio vicino alle singolarità** | Smorzamento $\lambda$ nello spazio nullo troppo basso con picchi di velocità, oppure dispersione di compiti secondari $k_0\boldsymbol{\xi}_0$ ad alto guadagno quando $\lambda > 0$; salti bruschi di $\mathbf{W}_b$ | Base ed effettore tirano in direzioni opposte, velocità di giunto in saturazione, salto del residuo di inseguimento vicino alla singolarità | Adottare smorzamento adattivo continuo attenuando $k_0$ ad alto smorzamento; passare a una QP con variabili di slack per limiti rigidi ed evitamento ostacoli | [§4 Spazio nullo](#whole-body-nullspace) · [Principi MPC](/docs/foundations/controllers/mpc) |
| **6. Urto contro stipiti in trasporto o ribaltamento in avvio/frenata** | Mancata esecuzione di `TUCK_ARM` dopo la presa: l'inviluppo spazzato supera il `footprint` di Nav2 e il baricentro avanza | Il braccio sfiora ostacoli in curva, impennata dell'avantreno o forti oscillazioni di beccheggio dell'IMU in frenata brusca | La macchina a stati sblocca `TRANSPORT` solo dopo la verifica del ripiegamento e restringe i limiti di accelerazione/decelerazione in base al carico | [§5 Macchina a stati](#state-machine) |
| **7. Espulsione dell'oggetto dopo timeout o E-stop inghiottito** | Ritentare alla cieca la presa dopo un timeout `irreversible_contact`; includere `stop`/`estop` nel throttling o cache idempotente; coercizione `bool(...)` su `operator_ack` | L'oggetto scivola dopo il reinvio, il robot continua a scorrere dopo E-stop o una vecchia ricevuta sblocca un nuovo E-stop | `safe_stop`/`estop` in testa con `cache=False`; deduplicazione idempotente mantenuta su `reset_estop` con controllo stretto `is True`; isolamento in `UNKNOWN_STATE` sui timeout irreversibili | [§5.2 Blueprint](#fail-closed-blueprint) · [Sandbox MCP RUA](/docs/practices/robot-arm/rua-mcp-sandbox) |

### 6.1 Dichiarazione sui limiti di verifica \{#verification-boundary}

:::note[Perimetro delle evidenze e limiti di verifica]
- Questa pagina è una **guida di architettura ingegneristica e integrazione pratica** per la manipolazione mobile e **non contiene nuovi risultati sperimentali su simulazione completa di robot intero né su hardware reale**; non vengono riportati tassi di successo, latenze di inferenza end-to-end, frame rate (FPS) o punteggi comparativi su classifiche non misurati in questo repository.
- Tutti i valori numerici riportati rimandano rigorosamente a documenti verificati e confini del codice sorgente presenti nel repository: lo scostamento di stazionamento SLAM / AMCL di `3–8 cm` riprende la pagina precedente e la [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder#verification-boundary) (come ordine di grandezza cautelativo tipico, non benchmark universale); i limiti di `0.25 s` per l'età del fotogramma e `0.045 m` per il residuo di localizzazione sono allineati ai parametri predefiniti di gate in [Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) e nel [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox); il codice Python al [§5.2](#fail-closed-blueprint) è un **blueprint architetturale concettuale**, non codice driver direttamente eseguibile nel repository.
- La letteratura accademica esterna (Yoshikawa 1985, Liégeois 1977, Nakamura & Hanafusa 1986, Tsai & Lenz 1989, Malis et al. 1999, Chaumette & Hutchinson 2006/2007, Zacharias et al. 2007, Vahrenkamp et al. 2013, Makhal & Goins 2018, Haviland et al. 2022, Fu et al. 2024, Liu et al. 2024) è citata unicamente sulla base dei metadati delle pubblicazioni primarie e dei rispettivi principi metodologici verificati.
- Prima di alimentare e mettere in anello chiuso un robot reale, è obbligatorio misurare sulla piattaforma target gli errori di calibrazione estrinseca, le distanze di frenata, i ritardi di catena e i limiti di coppia articolare/forza di contatto, predisponendo un circuito fisico indipendente di arresto di emergenza / Safe Torque Off (STO) (per la metodologia si veda [Identificazione di sistema e collaudo graduale Quaddle](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance), attualmente in cinese).
:::

## 7. Combinazione pratica nel sito, bibliografia e passi successivi \{#hands-on}

Puoi combinare direttamente i moduli maturi già disponibili nel repository per costruire progressivamente il tuo anello chiuso di manipolazione mobile lungo il percorso «verifica per singoli blocchi → involucro deterministico → coordinamento end-to-end»:

- **Collegamenti diretti nella stessa area**:
  - [← Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder)
  - [← Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [← Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder)
  - [→ Sandbox di cinematica inversa coordinata a corpo intero (Whole-Body IK) nello spazio nullo base-braccio](/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox) (sola libreria standard Python 3, 13 unit test)
- **Moduli pratici componibili nel sito**:
  - **Navigazione e Harness**: [Ingegneria dati VLA con Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) · [Architettura Quaddle Harness](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese)
  - **Presa, manipolazione e sandbox contrattuale**: [Progetto di pianificazione MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_project) (attualmente in cinese) · [Manipolazione bimanuale con ACT](/docs/practices/vla/act) (attualmente in cinese) · [π₀.₅ + RECAP (riproduzione LIBERO)](/docs/practices/vla/recap) (attualmente in cinese) · [Tutorial hardware SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) · [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)
  - **Riferimento per controllo a corpo intero ad alti gradi di libertà**: [Estensioni di controllo a corpo intero per Unitree G1 (GR00T WBC / SONIC)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (attualmente in cinese)
- **Prerequisiti teorici fondamentali**:
  - **Albero delle coordinate e calibrazione**: [Trasformazioni cinematiche](/docs/foundations/robotics-and-ros2/kinematics_transform) (attualmente in cinese) · [Trasformazioni di coordinate tf2](/docs/foundations/robotics-and-ros2/tf2) (attualmente in cinese) · [Calibrazione sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection) · [Calibrazione online e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis)
  - **Controllo, controllo di forza e runtime in tempo reale**: [Principi del controllore MPC](/docs/foundations/controllers/mpc) · [Controllo di impedenza e di forza](/docs/foundations/controllers/impedance-force-control) · [Percezione visuo-tattile e manipolazione con mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation) · [Esecuzione in tempo reale RTC](/docs/foundations/vla/rtc_realtime_execution) · [Deployment edge e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Runtime RUA e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Orchestrazione RUA multi-robot e memoria spaziale condivisa](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese)

### 7.1 Bibliografia primaria verificata \{#references}

1. Liégeois, A. (1977). *Automatic Supervisory Control of the Configuration and Behavior of Multibody Mechanisms*. IEEE Transactions on Systems, Man, and Cybernetics, SMC-7(12), 868–871. DOI: [10.1109/TSMC.1977.4309644](https://doi.org/10.1109/TSMC.1977.4309644)
2. Yoshikawa, T. (1985). *Manipulability of Robotic Mechanisms*. The International Journal of Robotics Research, 4(2), 3–9. DOI: [10.1177/027836498500400201](https://doi.org/10.1177/027836498500400201)
3. Nakamura, Y., & Hanafusa, H. (1986). *Inverse Kinematic Solutions with Singularity Robustness for Robot Manipulator Control*. ASME Journal of Dynamic Systems, Measurement, and Control, 108(3), 163–171. DOI: [10.1115/1.3143764](https://doi.org/10.1115/1.3143764)
4. Tsai, R. Y., & Lenz, R. K. (1989). *A New Technique for Fully Autonomous and Efficient 3D Robotics Hand/Eye Calibration*. IEEE Transactions on Robotics and Automation, 5(3), 345–358. DOI: [10.1109/70.34770](https://doi.org/10.1109/70.34770)
5. Malis, E., Chaumette, F., & Boudet, S. (1999). *2 1/2 D Visual Servoing*. IEEE Transactions on Robotics and Automation, 15(2), 238–250. DOI: [10.1109/70.760345](https://doi.org/10.1109/70.760345)
6. Chaumette, F., & Hutchinson, S. (2006). *Visual Servo Control, Part I: Basic Approaches*. IEEE Robotics & Automation Magazine, 13(4), 82–90. DOI: [10.1109/MRA.2006.250573](https://doi.org/10.1109/MRA.2006.250573)
7. Chaumette, F., & Hutchinson, S. (2007). *Visual Servo Control, Part II: Advanced Approaches*. IEEE Robotics & Automation Magazine, 14(1), 109–118. DOI: [10.1109/MRA.2007.339609](https://doi.org/10.1109/MRA.2007.339609)
8. Zacharias, F., Borst, C., & Hirzinger, G. (2007). *Capturing Robot Workspace Structure: Representing Robot Capabilities*. IEEE/RSJ International Conference on Intelligent Robots and Systems (IROS), 3229–3236. DOI: [10.1109/IROS.2007.4399105](https://doi.org/10.1109/IROS.2007.4399105)
9. Vahrenkamp, N., Asfour, T., & Dillmann, R. (2013). *Robot Placement Based on Reachability Inversion*. IEEE International Conference on Robotics and Automation (ICRA), 1970–1975. DOI: [10.1109/ICRA.2013.6630839](https://doi.org/10.1109/ICRA.2013.6630839)
10. Makhal, A., & Goins, A. K. (2018). *Reuleaux: Robot Base Placement by Reachability Analysis*. IEEE International Conference on Robotic Computing (IRC), 137–142. DOI: [10.1109/IRC.2018.00028](https://doi.org/10.1109/IRC.2018.00028)
11. Haviland, J., Sünderhauf, N., & Corke, P. (2022). *A Holistic Approach to Reactive Mobile Manipulation*. IEEE Robotics and Automation Letters (RA-L), 7(2), 3122–3129. DOI: [10.1109/LRA.2022.3146554](https://doi.org/10.1109/LRA.2022.3146554) · [arXiv:2109.04749](https://arxiv.org/abs/2109.04749)
12. Fu, Z., Zhao, T. Z., & Finn, C. (2024). *Mobile ALOHA: Learning Bimanual Mobile Manipulation with Low-Cost Whole-Body Teleoperation*. CoRL 2024. [arXiv:2401.02117](https://arxiv.org/abs/2401.02117)
13. Liu, P., Orru, Y., Vakil, J., Paxton, C., Shafiullah, N. M. M., & Pinto, L. (2024). *OK-Robot: What Really Matters in Integrating Open-Knowledge Models for Robotics*. RSS 2024. [arXiv:2401.12202](https://arxiv.org/abs/2401.12202)
