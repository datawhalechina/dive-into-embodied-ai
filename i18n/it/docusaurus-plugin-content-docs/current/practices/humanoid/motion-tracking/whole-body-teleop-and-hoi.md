---
title: "Frontiere della teleoperazione umanoide a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video: OmniH2O, TWIST/TWIST2, AMO, CLONE e HDMI"
sidebar_position: 5
displayed_sidebar: practicesHumanoidSidebar
description: "Analisi sistematica dell'evoluzione di tre paradigmi di input per la teleoperazione a corpo intero e l'interazione uomo-oggetto (HOI) sugli umanoidi: imitazione ad alta fedeltà in studio di motion capture (TWIST), anello chiuso portatile VR/MR e visione attiva (OmniH2O / TWIST2 / AMO / CLONE), fino al video umano monoculare senza teleoperazione (HDMI), con formulazioni concettuali, matrice di selezione ingegneristica, checklist dei guasti di deriva a lungo raggio e instabilità di contatto, e confini di sicurezza e calcolo."
---

# Frontiere della teleoperazione umanoide a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video: OmniH2O, TWIST/TWIST2, AMO, CLONE e HDMI

In [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) e [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) abbiamo costruito rispettivamente la **base di tracking per singola traiettoria** e le **architetture di controllo generalista WBC** (HOVER / ExBody2 / ASAP / GEAR-SONIC). Tuttavia, non appena l'obiettivo ingegneristico passa dal «seguire in modo stabile un riferimento in simulazione» al far sì che **un umanoide reale cammini con stabilità per diversi metri, si accovacci per raccogliere oggetti da terra, spinga porte, trasporti scatole e raccolga continuamente dimostrazioni di alta qualità a basso costo**, i team si scontrano rapidamente con altri tre problemi di livello sistemico:

1. **Conflitto tra infrastruttura di acquisizione e scalabilità**: uno studio di motion capture (MoCap) ottico professionale (come OptiTrack) offre alta precisione e latenza controllata, ma richiede uno spazio fisso, costi elevati e non è scalabile su centinaia di ambienti domestici o industriali; eliminando il MoCap a favore di VR/MR portatili, però, si rischia di perdere la coordinazione degli arti inferiori a corpo intero.
2. **Deriva ad anello aperto su lungo raggio e auto-occlusioni**: guidando la locomozione umanoide ad anello aperto soltanto con la posa relativa del visore, piccoli slittamenti plantari ed errori di rotta si accumulano nel giro di pochi metri; una telecamera a punto di vista fisso subisce inoltre frequenti auto-occlusioni durante accovacciamenti, rotazioni e manipolazioni bimanuali, costringendo l'operatore a manovrare alla cieca.
3. **Tetto di throughput della teleoperazione e interazione ricca di contatti (HOI)**: per quanto fluida sia la teleoperazione, ogni traiettoria di interazione a lungo orizzonte richiede comunque un operatore umano che indossi i dispositivi e agisca in tempo reale; è possibile trasferire direttamente abilità a corpo intero di «contatto e interazione uomo-oggetto» da video umani monoculari non vincolati, aggirando il collo di bottiglia della teleoperazione in tempo reale?

Questo capitolo esamina sei lavori rappresentativi — **OmniH2O**, **TWIST**, **TWIST2**, **AMO**, **CLONE** e **HDMI** — tracciando l'evoluzione della teleoperazione a corpo intero e dell'interazione uomo-oggetto (HOI) lungo tre fasi: **«studio di motion capture → anello chiuso portatile VR/MR e visione attiva → video umano monoculare senza teleoperazione»**. Completano la trattazione equazioni concettuali unificate, una matrice di selezione ingegneristica, una lista di diagnosi per deriva a lungo raggio e instabilità di contatto, nonché confini onesti di sicurezza e risorse di calcolo.

> [!NOTE]
> Questo articolo è una **rassegna di sintesi basata esclusivamente su letteratura primaria pubblica e repository open source** (non su addestramenti su GPU locali né su riproduzioni su hardware reale in questo repository). Le formulazioni matematiche servono a **uniformare la notazione didattica e chiarire intuitivamente i meccanismi chiave di ciascun filone** e sono contrassegnate esplicitamente come espressioni concettuali; per dimensioni esatte dei tensori, architetture di rete, iperparametri e pesi delle ricompense si rimanda agli articoli arXiv originali e ai repository ufficiali.

---

## 1. Traiettoria evolutiva e panoramica dei tre paradigmi di input \{#evolution-and-modalities}

```mermaid
flowchart LR
    subgraph M1["Modalità A: studio di motion capture (riferimento ad alta fedeltà)"]
        TW["TWIST (CoRL 2025)<br/>arXiv:2505.02833<br/>OptiTrack real-time + retargeting GMR<br/>+ distillazione privilegiata su fotogrammi futuri"]
    end

    subgraph M2["Modalità B: anello chiuso portatile VR/MR e visione attiva (scala senza studio MoCap)"]
        OH["OmniH2O (CoRL 2024)<br/>arXiv:2406.08858<br/>Interfaccia cinematica universale umana<br/>VR / RGB / linguaggio (GPT-4o)"]
        AMO["AMO (RSS 2025)<br/>arXiv:2505.03738<br/>Ottimizzazione di traiettoria + adattatore RL<br/>Estensione spazio di lavoro per squat e presa"]
        CL["CLONE (CoRL 2025)<br/>arXiv:2506.08931<br/>Politica MoE a corpo intero + odometria LiDAR<br/>Correzione ad anello chiuso contro la deriva"]
        TW2["TWIST2 (preprint 2025)<br/>arXiv:2511.02832<br/>PICO 4 Ultra + collo attivo 2-DoF dedicato<br/>+ politica visuomotoria gerarchica"]
    end

    subgraph M3["Modalità C: video umano monoculare (HOI senza teleoperazione)"]
        HD["HDMI (preprint 2025)<br/>arXiv:2509.16757<br/>Ricostruzione traiettoria uomo-oggetto da RGB monoculare<br/>+ rappresentazione unificata oggetto / azioni residue / ricompensa di contatto"]
    end

    OH --> TW
    TW --> TW2
    OH --> CL
    OH --> AMO
    OH --> HD
    TW2 --> DATA["Dataset incarnati egocentrici su larga scala<br/>& politiche autonome gerarchiche VLA / visuomotorie"]
    CL --> DATA
    HD --> DATA
```

| Fase della modalità di input | Sensoristica tipica e prerequisiti di spazio | Sistemi rappresentativi | Vantaggi principali | Principali colli di bottiglia ingegneristici |
| :--- | :--- | :--- | :--- | :--- |
| **Modalità A: studio di motion capture ottico** | Array fisso multi-camera a infrarossi, marcatura riflettente indossata e calibrazione | **TWIST** | Cattura della posa umana ad alta frequenza e basso rumore; ideale per verificare il limite prestazionale del controllore di imitazione a corpo intero | Spazio non trasferibile, costo elevato, difficile scalabilità distribuita su molti siti |
| **Modalità B: anello chiuso portatile VR/MR e visione attiva** | Visore/controller consumer (es. PICO 4 Ultra, Apple Vision Pro), camera stereo opzionale su collo attivo o LiDAR di bordo | **OmniH2O**, **AMO**, **CLONE**, **TWIST2** | Elimina il vincolo dello studio MoCap; abilita loco-manipolazione tra stanze, vista egocentrica anti-occlusione e raccolta dati scalabile | Perdite di fotogrammi per occlusione del visore, latenza dello streaming video wireless, deriva ad anello aperto a lungo raggio e disallineamento morfologico uomo-robot |
| **Modalità C: video umano monoculare** (senza teleoperazione) | Video RGB monoculare non vincolato e pipeline offline di ricostruzione/segmentazione | **HDMI** | Nessun robot reale né dispositivo indossabile in fase di raccolta; riutilizza direttamente video reali di interazione uomo-oggetto | Ambiguità di profondità monoculare, occlusioni e assenza di forze di contatto fisiche; richiede ricompense di interazione e azioni residue in simulazione |

---

## 2. Analisi dettagliata dei sei sistemi rappresentativi \{#six-systems-breakdown}

### 2.1 OmniH2O: interfaccia cinematica umana universale e teleoperazione multimodale \{#omnih2o}

- **Fonti primarie**: *OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*, pubblicato a **CoRL 2024** ([arXiv:2406.08858](https://arxiv.org/abs/2406.08858)), autori Tairan He, Zhengyi Luo, Xialin He, Wenli Xiao, Chong Zhang, Weinan Zhang, Kris Kitani, Changliu Liu e Guanya Shi (CMU e Shanghai Jiao Tong University, tra gli altri). Pagina ufficiale del progetto: [omni.human2humanoid.com](https://omni.human2humanoid.com) · Repository open source: [LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid).
- **Meccanismo chiave**: OmniH2O astrae la **posa cinematica umana** (*human kinematic pose*) come **interfaccia universale di posa cinematica**, consentendo allo stesso controllore di basso livello a corpo intero di accettare contemporaneamente **teleoperazione in tempo reale da visore VR, stima della posa da normale camera RGB, comandi in linguaggio naturale/voce** (ad esempio collegando foundation model come GPT-4o) e politiche autonome apprese da dimostrazioni umane.
- **Pipeline di addestramento** (formulazione concettuale): il sistema esegue prima retargeting e data augmentation su grandi corpus di moto umano, quindi applica una **distillazione RL Teacher-Student privilegiata**: in simulazione il Teacher $\pi_T$ sfrutta lo stato fisico privilegiato completo e riferimenti densi di tracking, distillando equilibrio a corpo intero e capacità di manipolazione in uno Student $\pi_S$ distribuibile che osserva soltanto propriocezione sparsa di bordo e punti chiave obiettivo:

$$
\begin{equation}\label{eq:omnih2o-distill}
\min_{\theta}\; \mathbb{E}_{\tau \sim \pi_S}\Bigl[
  \bigl\|
    \pi_S\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{g}_t^{\text{kin}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{g}_t^{\text{full}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

L'equazione $\eqref{eq:omnih2o-distill}$ è una formulazione concettuale del meccanismo: $\mathbf{g}_t^{\text{kin}}$ rappresenta i target cinematici umani sparsi convertiti in modo uniforme da VR, RGB o modelli di alto livello (ad es. pose di testa, mani e giunti chiave), mentre $\mathbf{s}_t^{\text{prop}}$ e $\mathbf{h}_t^{\text{hist}}$ sono rispettivamente la propriocezione di bordo e la finestra storica delle osservazioni.

- **Piattaforma di validazione e contributi open source**: dimostra loco-manipolazione a corpo intero su **Unitree H1** full-size equipaggiato con mani robotiche articolate (come Inspire Hands) e rilascia il dataset **OmniH2O-6** con 6 categorie di compiti quotidiani a corpo intero.
- **Confini e collegamenti**: OmniH2O fonda il paradigma «interfaccia cinematica umana per unificare teleoperazione e autonomia»; l'ecosistema di deployment inferiore può essere letto in parallelo con [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) e con [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico](/docs/practices/humanoid/motion-tracking/wbc-foundation-models).

### 2.2 TWIST: imitazione ad alta fedeltà in studio MoCap e distillazione privilegiata su fotogrammi futuri \{#twist}

- **Fonti primarie**: *TWIST: Teleoperated Whole-Body Imitation System*, pubblicato a **CoRL 2025** ([arXiv:2505.02833](https://arxiv.org/abs/2505.02833)), autori Yanjie Ze, Zixuan Chen, João Pedro Araújo, Zi-ang Cao, Xue Bin Peng, Jiajun Wu e C. Karen Liu (Stanford University e Simon Fraser University). Repository open source: [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST).
- **Meccanismo chiave**: TWIST si concentra su un **controllore neurale unificato e strettamente accoppiato a corpo intero**: in studio MoCap acquisisce in tempo reale il moto umano completo tramite **OptiTrack** (es. `120 Hz`), lo converte in traiettorie target del robot mediante retargeting generale online (**GMR**, *General Motion Retargeting*) e aziona con un'unica rete neurale camminata bipede, accovacciamento, manipolazione a corpo intero e gesti altamente espressivi.
- **Distillazione privilegiata su fotogrammi futuri (controllo di imitazione a corpo intero RL+BC)**: nella teleoperazione in tempo reale il robot non conosce le intenzioni future dell'operatore; tuttavia in simulazione la politica Teacher $\pi_T$ può accedere direttamente alla **sequenza privilegiata di riferimenti futuri** $\mathbf{r}_{t+1:t+H}^{\text{ref}}$ e allo stato fisico esatto, anticipando lo spostamento del baricentro e l'appoggio del piede. Combinando reinforcement learning e behavioral cloning (**RL + BC**), TWIST comprime questa capacità predittiva in una politica Student causale $\pi_S$ basata solo sulla storia passata:

$$
\begin{equation}\label{eq:twist-privilege}
\mathcal{L}_{\text{TWIST}}(\theta)
= \mathcal{L}_{\text{RL}}(\pi_\theta)
+ \lambda_{\text{BC}}\,\mathbb{E}\Bigl[
  \bigl\|
    \pi_\theta\bigl(\mathbf{o}_t^{\text{causal}},\; \mathbf{h}_t^{\text{hist}},\; \mathbf{r}_t^{\text{ref}}\bigr)
    - \pi_T\bigl(\mathbf{s}_t^{\text{priv}},\; \mathbf{r}_{t:t+H}^{\text{ref}}\bigr)
  \bigr\|_2^2
\Bigr]
\end{equation}
$$

L'equazione $\eqref{eq:twist-privilege}$ è una formulazione concettuale del meccanismo: mantenere $\mathcal{L}_{\text{RL}}$ previene l'instabilità del puro cloning offline in presenza di disallineamenti di contatto fisico, mentre il termine $\lambda_{\text{BC}}$ trasferisce nello Student in tempo reale i prior di transizione fluida del passo e anticipo del baricentro appresi dal Teacher sui fotogrammi futuri.

- **Hardware e riferimenti al repository**: la piattaforma principale di validazione è **Unitree G1** (corpo da `29-DoF`; il repository documenta che il controllore di tracking inferiore utilizza `23` gradi di libertà attivi). [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) fornisce script di addestramento Teacher/Student, verifica `sim2sim` ed entry-point `sim2real` basati su `unitree_sdk2_python`.
- **Limite principale**: la forte dipendenza da costose installazioni OptiTrack limita la portabilità tra ambienti diversi e la raccolta parallela multi-operatore — limite che ha motivato direttamente il successivo **TWIST2**.

### 2.3 TWIST2: raccolta portatile senza studio MoCap, collo attivo a 2 DoF e politica visuomotoria gerarchica \{#twist2}

- **Fonti primarie**: *TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System* (preprint arXiv 2025, [arXiv:2511.02832](https://arxiv.org/abs/2511.02832)), autori Yanjie Ze, Siheng Zhao, Weizhuo Wang, Angjoo Kanazawa, Rocky Duan, Pieter Abbeel, Guanya Shi, Jiajun Wu e C. Karen Liu (Amazon FAR, Stanford, USC, UC Berkeley e CMU). Pagina ufficiale del progetto: [yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · Repository open source: [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · Dataset open source: [twist-data.github.io](https://twist-data.github.io).
- **Hardware e architettura chiave** (distinguere rigorosamente i perimetri di costo):
  1. **Tracking a corpo intero via VR PICO 4 Ultra**: sostituisce lo studio di motion capture OptiTrack per acquisire in mobilità l'input cinematico umano a corpo intero in tempo reale;
  2. **Collo robotico attivo a 2 DoF dedicato (circa `$250`)**: utilizza attuatori **Dynamixel `XC330-T288`** per realizzare imbardata (*yaw*) e beccheggio (*pitch*) attivi su due gradi di libertà, montando una telecamera stereo (come ZED Mini) che trasmette all'operatore visione stereoscopica in prima persona (egocentrica), eliminando le gravi auto-occlusioni durante accovacciamenti e protensioni;
  3. **Politica visuomotoria autonoma gerarchica**: sulle dimostrazioni egocentriche a corpo intero raccolte viene addestrata una politica visuomotoria gerarchica: un controllore di tracking di basso livello a `50 Hz` garantisce la stabilità a corpo intero su Unitree G1, mentre la politica superiore completa autonomamente dalle immagini egocentriche compiti di manipolazione fine e calci dinamici.

:::warning[Verifica del perimetro di costo: circa `$250` riguarda solo il collo robotico attivo a 2 DoF]
Nel citare i dati di costo pubblici di TWIST2 occorre evitare qualsiasi confusione: **`~$250` si riferisce esclusivamente al componente meccanico-attuativo dedicato del collo robotico attivo a 2 DoF**, e **non include** il visore VR PICO 4 Ultra, la telecamera stereo (es. ZED Mini), gli effettori alle mani né il robot umanoide **Unitree G1** completo. Il budget reale di allestimento in laboratorio va calcolato separatamente sull'intera distinta base BOM (vedi anche [Hardware Capitolo 1: attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)).
:::

- **Throughput riportato nell'abstract e riferimenti al repository**: l'abstract dell'articolo riporta una raccolta di circa **100 dimostrazioni in 15 minuti** (valore riportato nell'abstract, **non riprodotto in questo repository**; per definizione esatta dei compiti e livello di esperienza dell'operatore consultare il testo originale). Il repository ufficiale [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) organizza la pipeline tramite gli script `teleop.sh` (teleoperazione e raccolta), `train.sh` (addestramento del tracker generale e della politica visuomotoria), `eval.sh` e `sim2real.sh`.

### 2.4 AMO: ottimizzazione della traiettoria e RL accoppiati per estendere lo spazio di lavoro iper-destro \{#amo}

- **Fonti primarie**: *AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*, pubblicato a **RSS 2025** ([arXiv:2505.03738](https://arxiv.org/abs/2505.03738)), autori Jialong Li, Xuxin Cheng, Tianshu Huang, Shiqi Yang, Ri-Zhao Qiu e Xiaolong Wang (UC San Diego / ecosistema OpenTeleVision). Repository open source: [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO).
- **Problema e intuizione centrale**: le politiche RL convenzionali addestrate su dataset MoCap soffrono di un marcato **bias di distribuzione dei dati** (*distribution bias*): di fronte a comandi a corpo intero fuori distribuzione (O.O.D.) quali squat profondi, inclinazioni estreme in avanti o prese rasoterra, l'imitazione pura tende a collassare, barcollare o rifiutare l'accovacciamento, comprimendo severamente lo spazio di lavoro operativo effettivo del robot.
- **Meccanismo chiave** (formulazione concettuale): **Adaptive Motion Optimization (AMO)** integra **apprendimento per rinforzo Sim2Real (RL)** e **ottimizzazione della traiettoria (TO)** per costruire un dataset ibrido, introducendo un **modulo / adattatore adattivo** (ad es. una rete adattatrice MLP) capace di rispondere in tempo reale a target a corpo intero fuori distribuzione: traduce comandi di teleoperazione di alto livello (compatibili con l'ecosistema VR immersivo `OpenTeleVision/TeleVision`) in riferimenti a corpo intero dinamicamente coerenti, eseguiti in Sim2Real zero-shot dalla politica RL di basso livello:

$$
\begin{equation}\label{eq:amo-hybrid}
\mathbf{u}_t^{\text{ref}} = \operatorname{Adapter}_\phi\bigl(\mathbf{c}_t^{\text{wb}},\; \mathbf{s}_t^{\text{prop}}\bigr),
\qquad
\mathbf{a}_t = \pi_\theta\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{u}_t^{\text{ref}}\bigr)
\end{equation}
$$

L'equazione $\eqref{eq:amo-hybrid}$ formalizza in modo concettuale la separazione a due livelli «**prior di ottimizzazione + adattamento appreso**»: $\mathbf{c}_t^{\text{wb}}$ è il comando iper-destro a corpo intero comprendente altezza del torso, beccheggio, velocità della radice e pose terminali di entrambe le braccia; l'ottimizzazione di traiettoria fornisce campioni di pose fattibili attraverso i confini di equilibrio, mentre $\operatorname{Adapter}_\phi$ attenua il bias della distribuzione ibrida e abilita la generalizzazione in tempo reale a combinazioni O.O.D. mai viste.

- **Hardware e riferimenti al repository**: validato in simulazione (MuJoCo) e su robot reale **Unitree G1** (`29-DoF`) in compiti di spazio di lavoro esteso come squat profondi, ampi piegamenti e raccolta da terra. Il repository ufficiale [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) fornisce interazione con i modelli, simulazione MuJoCo e codice di deployment, raccordandosi in modo naturale con l'ecosistema di teleoperazione con visione stereo attiva [Open-TeleVision](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-paradigms).

### 2.5 CLONE: politica MoE a corpo intero e correzione ad anello chiuso con odometria LiDAR contro la deriva \{#clone}

- **Fonti primarie**: *CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*, pubblicato a **CoRL 2025** ([arXiv:2506.08931](https://arxiv.org/abs/2506.08931)), autori Yixuan Li, Yutang Lin, Jieming Cui, Tengyu Liu, Wei Liang, Yixin Zhu e Siyuan Huang (Beijing Institute of Technology BIT, Beijing Institute for General Artificial Intelligence BIGAI e Peking University PKU). Pagina ufficiale del progetto: [humanoid-clone.github.io](https://humanoid-clone.github.io/) · Repository open source: [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE).
- **Problemi affrontati**: la prima generazione di teleoperazione portatile VR/MR soffriva di due limiti strutturali: (1) **disaccoppiamento tra arti superiori e inferiori** pur di restare in piedi, sacrificando la coordinazione naturale necessaria per chinarsi a raccogliere oggetti dal pavimento; (2) assenza di feedback globale sulla posizione del robot, per cui il funzionamento ad **anello aperto** accumula inevitabilmente gravi derive di posizione e orientamento su cammini lunghi.
- **Doppio meccanismo chiave** (formulazione concettuale):
  1. **Politica Mixture-of-Experts (MoE) unificata a corpo intero**: utilizzando come unico input minimalista la **posizione 3D della testa e le pose 6D delle mani** fornite da un visore MR commerciale (es. Apple Vision Pro tramite `VisionProTeleop`), viene distillata da Teacher a Student una **politica a corpo intero con gating MoE** che combina dinamicamente le sotto-reti esperte in base allo stato motorio e all'intento operativo, preservando sia la stabilità della camminata sia ampi movimenti coordinati come accovacciarsi e afferrare a terra.
  2. **Correzione della deriva ad anello chiuso tramite odometria LiDAR (FAST-LIO)**: sul lato robot viene integrata l'odometria LiDAR-inerziale (l'ecosistema del repository integra **`FAST_LIO`**), retroazionando la stima globale misurata $\hat{\mathbf{p}}_t^{\text{lio}}$ nell'anello d'errore del target di riferimento per sopprimere la deriva cumulativa su traiettorie lunghe diversi metri:

$$
\begin{equation}\label{eq:clone-closed-loop}
\mathbf{e}_t^{\text{root}} = \mathbf{p}_t^{\text{mr,ref}} - \hat{\mathbf{p}}_t^{\text{lio}},
\qquad
\mathbf{a}_t = \sum_{i=1}^{K} g_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)\,
  \pi_i\!\bigl(\mathbf{s}_t^{\text{prop}},\, \mathbf{e}_t^{\text{root}},\, \mathbf{c}_t^{\text{mr}}\bigr)
\end{equation}
$$

L'equazione $\eqref{eq:clone-closed-loop}$ esprime concettualmente il meccanismo: $\mathbf{e}_t^{\text{root}}$ eleva l'inseguimento di velocità/posa ad anello aperto a una **correzione della deriva ad anello chiuso sulla posizione globale**, mentre i pesi di gating $g_i$ ($\sum_i g_i = 1$) e le politiche esperte $\pi_i$ coprono con continuità transizioni fra cammino, rotazione e raccolta in squat.

- **Riferimenti all'ecosistema open source**: utilizza **PHC** per il retargeting del moto di riferimento insieme a dataset derivati e aumentati da AMASS; il repository [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) include istruzioni di integrazione con `RoboVerse`, checkpoint e pipeline di addestramento/inferenza per **Unitree G1**.

### 2.6 HDMI: video umano monoculare senza teleoperazione e co-tracking HOI ricco di contatti \{#hdmi}

- **Fonti primarie**: *HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos* (preprint arXiv 2025, [arXiv:2509.16757](https://arxiv.org/abs/2509.16757)), autori Haoyang Weng, Yitang Li, Nikhil Sobanbabu, Zihan Wang, Zhengyi Luo, Tairan He, Deva Ramanan e Guanya Shi (CMU LeCAR Lab). Pagina ufficiale del progetto: [hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · Repository open source: [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI).
- **Collocazione nel filone**: mentre i primi cinque lavori affrontano come rendere la **teleoperazione** umanoide più economica, meno soggetta a deriva o più coordinata, **HDMI** (*HumanoiD iMitation for Interaction*) esce dal paradigma della raccolta teleoperata, apprendendo abilità a corpo intero ricche di contatti per l'**interazione uomo-oggetto (HOI)** — come aprire una porta attraversandola o spostare scatole — direttamente da **video dimostrativi umani RGB monoculari non vincolati**.
- **Pipeline e tre scelte tecniche chiave**: la pipeline estrae prima le traiettorie 3D di uomo e oggetto dal video umano monoculare e le converte in un dataset strutturato (nel repository in formato `motion.npz`), quindi addestra in simulazione fisica una **politica RL di co-tracking robot-oggetto** (*robot-object co-tracking*). L'abstract dell'articolo evidenzia tre meccanismi essenziali per superare l'assenza di dinamica di contatto accurata nei riferimenti video e la scarsità di dati:
  1. **Rappresentazione unificata dell'oggetto** (*Unified Object Representation*): codifica dello stato dell'oggetto capace di accomodare geometrie e semantiche di interazione differenti;
  2. **Spazio d'azione residuo** (*Residual Action Space*): sovrapposizione di un'esplorazione residua limitata sopra l'azione di riferimento base per stabilizzare posture impegnative e correzioni di contatto (confrontabile con l'intuizione residua di [Motion Tracking §5.1](/docs/practices/humanoid/motion-tracking/placeholder#residual-sim2real));
  3. **Ricompensa generale di interazione / contatto** (*General Interaction / Contact Reward*): compensa compenetrazioni, sospensioni a vuoto e contatti mancanti tipici della stima da video monoculare, premiando esplicitamente il mantenimento di contatti fisici efficaci e il raggiungimento dello stato target dell'oggetto.

$$
\begin{equation}\label{eq:hdmi-co-tracking}
r_t^{\text{HOI}} = w_{\text{rob}}\, r_{\text{track}}^{\text{rob}}(\mathbf{s}_t^{\text{rob}}, \mathbf{s}_t^{\text{rob,ref}})
+ w_{\text{obj}}\, r_{\text{track}}^{\text{obj}}(\mathbf{s}_t^{\text{obj}}, \mathbf{s}_t^{\text{obj,ref}})
+ w_{\text{int}}\, r_{\text{interaction}}(\mathbf{p}_t^{\text{hand/body}}, \mathcal{O}_t, c_t^{\text{contact}})
- \mathcal{R}_{\text{reg}}
\end{equation}
$$

L'equazione $\eqref{eq:hdmi-co-tracking}$ è una formulazione concettuale: massimizzare soltanto il tracking cinematico umano/robot $r_{\text{track}}^{\text{rob}}$ induce il robot a «mimare gesti nell'aria» senza riuscire ad aprire la porta né a sollevare la scatola; l'introduzione congiunta del termine di traiettoria dell'oggetto $r_{\text{track}}^{\text{obj}}$ e del termine fisico di interazione $r_{\text{interaction}}$ consente all'RL nel motore fisico di completare autonomamente direzioni di spinta e persistenza del contatto invisibili nel video.

- **Hardware e riferimenti al repository**: dimostra in **Sim2Real zero-shot** su **Unitree G1** abilità HOI quali apertura e attraversamento di porte e manipolazione di scatole. [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) è costruito su **Isaac Sim / Isaac Lab**, organizzato con componenti MDP componibili, configurazioni Hydra e pipeline dati basata su `tensordict` e `torchrl`.

---

## 3. Matrice di selezione ingegneristica multidimensionale per i sei sistemi \{#selection-matrix}

La tabella seguente sintetizza rigorosamente le informazioni pubbliche verificate dagli abstract arXiv, dalle pagine ufficiali dei progetti e dai repository GitHub; **valori di MPJPE, latenza end-to-end e tassi di successo su robot reale con protocolli eterogenei tra articoli o non verificati localmente non vengono mai fabbricati né assemblati in classifiche artificiali**:

| Dimensione di confronto | **OmniH2O** | **TWIST** | **TWIST2** | **AMO** | **CLONE** | **HDMI** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Articolo / stato / repository** | [arXiv:2406.08858](https://arxiv.org/abs/2406.08858) (CoRL 2024)<br/>[LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid) | [arXiv:2505.02833](https://arxiv.org/abs/2505.02833) (CoRL 2025)<br/>[YanjieZe/TWIST](https://github.com/YanjieZe/TWIST) | [arXiv:2511.02832](https://arxiv.org/abs/2511.02832) (preprint 2025)<br/>[amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) | [arXiv:2505.03738](https://arxiv.org/abs/2505.03738) (RSS 2025)<br/>[OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO) | [arXiv:2506.08931](https://arxiv.org/abs/2506.08931) (CoRL 2025)<br/>[humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE) | [arXiv:2509.16757](https://arxiv.org/abs/2509.16757) (preprint 2025)<br/>[LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI) |
| **Modalità di input e dipendenze esterne** | Interfaccia cinematica umana (VR / camera RGB / voce + GPT-4o) | Studio di motion capture ottico OptiTrack (flusso marker real-time) | VR **PICO 4 Ultra** + **collo robotico attivo a 2 DoF** dedicato + camera stereo | Comandi a corpo intero (integrabile con ecosistema VR `OpenTeleVision`) | Visore MR commerciale (testa 3D + mani 6D) + **LiDAR** di bordo (`FAST_LIO`) | **Video umano monoculare RGB non vincolato** (senza teleoperazione live) |
| **Politica chiave e meccanismo di allineamento** | Distillazione Teacher privilegiato → Student a sensori sparsi; interfaccia cinematica universale | Retargeting online GMR + Teacher privilegiato su fotogrammi futuri → controllo RL+BC Student | Tracker a corpo intero a `50 Hz` + politica visuomotoria autonoma gerarchica | Dati ibridi **ottimizzazione traiettoria + RL** e adattatore in tempo reale (anti-O.O.D.) | **Politica Mixture-of-Experts (MoE)** + correzione della deriva ad anello chiuso su posizione globale | **Co-tracking robot-oggetto** (rappresentazione unificata oggetto + azioni residue + ricompensa di contatto) |
| **Hardware rappresentativo e perimetro di costo** | Unitree H1 (con mani robotiche articolate) | Unitree G1 (corpo 29-DoF; tracking inferiore su 23-DoF) | Unitree G1 (`~$250` **solo** per il collo attivo 2-DoF `XC330-T288`, esclusi visore/camera/robot) | Unitree G1 (29-DoF, MuJoCo + robot reale) | Unitree G1 (richiede supporto LiDAR / odometria di bordo) | Unitree G1 (Sim2Real zero-shot su apertura porte / spostamento scatole) |
| **Collo di bottiglia risolto** | Unificazione di molteplici ingressi umani e autonomia con mani articolate | Baseline di imitazione dinamica ad alta fedeltà strettamente accoppiata | Portabilità a basso costo senza studio MoCap, vista egocentrica anti-occlusione e throughput di raccolta | Attenuazione del bias di distribuzione ed estensione dello spazio di lavoro per squat/piegamenti estremi | Soppressione della deriva di posizione ad anello aperto preservando coordinazione a corpo intero | Eliminazione della teleoperazione live per apprendere interazioni ricche di contatti da video |
| **Maturità per dati su scala / autonomia** | Rilascio open source **OmniH2O-6** (6 classi di compiti quotidiani) | Orientato a dimostrazioni ad alta fedeltà, vincolato dallo spazio MoCap | **Elevata** (l'abstract riporta ~100 dimostrazioni in 15 min, non riprodotto qui; [twist-data](https://twist-data.github.io)) | Media (focalizzato su base di controllo iper-destro ed espansione dello spazio operativo) | Medio-alta (focalizzato su fedeltà nella raccolta di interazioni a lungo orizzonte) | **Potenziale molto elevato** (riusa video in-the-wild, ma richiede addestramento fisico in simulazione per singola abilità) |

> **Perché la tabella non stila una classifica di MPJPE, latenza di controllo o tasso di successo su robot reale?** I sei lavori spaziano tra H1 e G1, studio MoCap e VR senza marker, ricostruzione da video monoculare e anello chiuso su robot reale: set di compiti, lunghezza dei percorsi, origine dei timer e protocolli di protezione hardware differiscono radicalmente. Assemblare una classifica numerica al di fuori delle condizioni sperimentali originali fuorvierebbe le scelte progettuali; per le singole metriche consultare le sezioni sperimentali di ciascun articolo arXiv.

```mermaid
flowchart TD
    Q{"Qual è il tuo requisito ingegneristico prioritario?"}
    Q -->|"Hai già uno studio OptiTrack e cerchi un benchmark di imitazione ad alta fedeltà"| T1["TWIST (GMR + distillazione privilegiata su fotogrammi futuri)"]
    Q -->|"Nessuno studio MoCap, vuoi raccogliere dati egocentrici portatili su larga scala"| T2["TWIST2 (PICO 4 Ultra + collo attivo 2-DoF)"]
    Q -->|"Spostamenti lunghi + presa da terra, il rischio critico è la deriva ad anello aperto"| C1["CLONE (MoE + correzione della deriva ad anello chiuso FAST_LIO)"]
    Q -->|"Focus su squat profondi e piegamenti estremi O.O.D."| A1["AMO (ottimizzazione di traiettoria + adattatore RL)"]
    Q -->|"Un'unica interfaccia per VR, RGB standard e pianificazione linguistica"| O1["OmniH2O (interfaccia cinematica universale + OmniH2O-6)"]
    Q -->|"Nessun hardware di teleoperazione, vuoi apprendere HOI da video umani"| H1["HDMI (ricostruzione uomo-oggetto monoculare + ricompensa di contatto)"]
```

---

## 4. Checklist dei guasti da deriva a lungo raggio e instabilità di contatto \{#drift-and-contact-failures}

Quando una politica di teleoperazione a corpo intero o di HOI passa dalla simulazione al robot reale, il fallimento più frequente non è «non riuscire proprio a stare in piedi», bensì **deriva lenta, salti improvvisi e instabilità nei contatti**. La tabella seguente raccoglie 7 modalità di guasto ricorrenti e le relative procedure di diagnosi:

| Sintomo di guasto | Catena causale tipica | Metodo di diagnosi e verifica | Mitigazione ingegneristica |
| :--- | :--- | :--- | :--- |
| **Deriva di posizione e imbardata su lunghi percorsi** | Con inseguimento ad anello aperto di velocità/posa relativa, micro-slittamenti plantari e deriva di rotta IMU si integrano nel tempo | Registrare simultaneamente la traiettoria di riferimento della radice e un riferimento esterno / odometria LiDAR, misurando la pendenza cumulativa di `Δx / Δy / Δyaw` rispetto alla distanza | Introdurre **correzione ad anello chiuso tipo CLONE** (es. `FAST_LIO` di bordo), oppure predisporre ancoraggi periodici di rilocalizzazione visiva nell'area di lavoro |
| **Scatti violenti delle braccia per perdita frame VR / MR** | Quando controller o mani escono temporaneamente dal campo visivo del visore o alla rilocalizzazione, un ampio gradino di posa entra direttamente in politica o IK | Controllare la differenza di posa tra fotogrammi `‖Δp‖ / ‖Log(ΔR)‖` e l'età del timestamp (*frame age*) in corrispondenza dei picchi di coppia sul robot | Abilitare **IK ai minimi quadrati smorzati (DLS)** + limite di velocità angolare per singolo passo (vedi [Hardware §2.2](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#teleop-matrix)) e congelamento dolce su timeout del frame |
| **Sovraelongazione dell'operatore per latenza del collo attivo / flusso video** | Latenza eccessiva nella catena codifica stereo – trasmissione wireless – decodifica visore, sommata al ritardo di fase dei servi del collo, provoca correzioni oscillanti nella presa | Marcare con clock monotono acquisizione camera, invio codificato, visualizzazione nel visore e ritorno dei comandi, isolando perdite di pacchetti Wi-Fi e jitter di coda | Ridurre risoluzioni e code di buffering superflue, isolare la sottorete dedicata alla teleoperazione e applicare se necessario un limite dolce alla velocità angolare del collo |
| **Sbilanciamento in avanti o fondo corsa articolare in squat / piegamenti** | Disallineamento di statura/lunghezza gambe tra uomo e robot, oppure posa target fuori dalla distribuzione coperta dal MoCap di addestramento | Verificare il margine residuo ai limiti articolari dopo il retargeting `min(q - q_min, q_max - q)` e controllare se la proiezione del CoM supera il bordo anteriore del poligono di supporto | Integrare vincoli di auto-collisione e limiti articolari nel retargeting online; per squat profondi e prese basse adottare **AMO per espandere la distribuzione con ottimizzazione di traiettoria** |
| **HOI da video che «agita le mani nel vuoto» o lascia cadere/compenetra l'oggetto** | La ricostruzione RGB monoculare soffre di ambiguità di profondità e salti da occlusione, per cui nella traiettoria di riferimento mano e oggetto non stabiliscono un contatto reale | Tracciare in replay simulato distanza superficie mano/effettore–oggetto e impulsi di forza di contatto, verificando se la politica insegua solo l'errore cinematico a vuoto | Adottare **co-tracking robot-oggetto tipo HDMI**, spazio d'azione residuo e ricompensa generale di contatto, scartando nella pipeline offline le clip con compenetrazioni gravi |
| **Vibrazioni al cambio di abilità o di gating MoE** | Comandi estremi cadono vicino al confine tra due esperti, facendo commutare ad alta frequenza i pesi di gating tra passi di controllo adiacenti | Registrare a ogni passo il vettore dei pesi $g_i(t)$ e la differenza prima dei comandi articolari `action_rate`, verificando la coincidenza con i tremori | Aggiungere penalità di regolarizzazione `action_rate / dof_acc` e, se necessario al deployment, applicare un leggero filtro passa-basso o isteresi sull'ingresso del gating |
| **Bracciate rapide o carichi pesanti che destabilizzano gli arti inferiori** | Il controllo disaccoppiato tratta braccia e carico come disturbi non modellati, generando impulsi di momento angolare di reazione che fanno slittare il piede d'appoggio | Ispezionare in sincronia la variazione di momento angolare superiore e la velocità tangenziale di slittamento plantare nei picchi di accelerazione delle braccia | Passare a una politica unificata a corpo intero o WBC gerarchico; se si mantiene lo schema disaccoppiato, includere stato superiore e massa del carico randomizzata nelle osservazioni/DR inferiori |

---

## 5. Protezioni di sicurezza VR / hardware reale, perimetri di raccolta e soglie GPU \{#safety-and-compute-boundaries}

### 5.1 Arresto d'emergenza fisico, guardrail software e perimetro di sicurezza dell'operatore \{#safety-guardrails}

A differenza di un piccolo braccio da banco, durante la teleoperazione di un umanoide di taglia media o full-size **uomo e robot condividono lo stesso spazio o operano a distanza ravvicinata**, mentre l'operatore che indossa il visore subisce un **drastico calo della consapevolezza situazionale dell'ambiente circostante**. Prima di avviare prove integrate su hardware reale devono essere operative tutte le seguenti protezioni (per dettagli elettrici, freni e alberi dei guasti consulta [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees)):

- [ ] **Presidio a due operatori e arresto d'emergenza fisico (E-stop / STO)**: un operatore che indossa un visore VR/MR **non deve mai operare sul robot da solo**; deve essere presente un addetto dedicato alla sicurezza con visuale sgombra e mano costantemente sul pulsante fisico E-stop collegato al taglio diretto del bus di potenza / STO.
- [ ] **Gantry / imbracatura di protezione per azioni dinamiche**: durante il collaudo di squat profondi, ampi piegamenti (AMO/CLONE), calci dinamici (TWIST2) o apertura porte e spinta scatole (HDMI), mantenere sempre la fune anticaduta agganciata lasciando libero l'inviluppo di eventuale caduta del robot.
- [ ] **Watchdog di disconnessione e congelamento dolce**: se il flusso di tracking VR, la rete UDP/DDS, il collo attivo o l'odometria `FAST_LIO` superano il timeout, il controllore deve **interrompere immediatamente l'inseguimento di nuovi gradini**, mantenendo la posa in modo fluido o passando in sicurezza a uno smorzamento passivo morbido, vietando salti alla riconnessione.
- [ ] **Rilevamento del degrado dell'odometria**: quando ci si affida all'odometria LiDAR (come `FAST_LIO` in CLONE), monitorare residui di registrazione della nuvola di punti e frequenza dei fotogrammi in presenza di lunghe vetrate, corridoi bianchi uniformi o folla dinamica, evitando che outlier dell'odometria guidino direttamente la correzione di posizione ad anello chiuso.
- [ ] **Limiti software articolari e saturazione di velocità/coppia**: imporre limiti rigidi su tutti e tre i livelli — retargeting, IK e servo di basso livello — mantenendo i limiti software più interni rispetto ai finecorsa meccanici; prima dell'abilitazione completa verificare asse per asse polarità e zero a bassa coppia.

### 5.2 Prerequisiti hardware di raccolta e fasce di potenza di calcolo GPU \{#compute-and-data-tiers}

| Fascia di risorse | Configurazione tipica | Ambito di studio e verifica consigliato | Da evitare nella fascia |
| :--- | :--- | :--- | :--- |
| **Fascia 1: Solo CPU / portatile** | Nessuna GPU dedicata, solo browser e Python | Studiare i principi e la matrice di selezione dei sei sistemi; provare spinte ad anello chiuso su G1/H1/H1-2 nel [laboratorio di simulazione online](/simulation); eseguire la [Sandbox LIPM](/docs/practices/humanoid/balance-control/lipm-sandbox) per comprendere centro di massa e margini anti-disturbo | Addestramento RL a corpo intero su larga scala in Isaac Lab / MuJoCo |
| **Fascia 2: Workstation a singola GPU (16–24 GB VRAM)** | Classe RTX 4080 / 4090 | Riprodurre verifiche `sim2sim` per singola abilità, mettere a punto retargeting `GMR` e client di inferenza per `AMO` / `TWIST` / `TWIST2`, eseguire smoke test `HDMI` su scenari contenuti | Ri-addestramento completo di politiche MoE o visuomotorie multi-abilità su larga scala |
| **Fascia 3: Nodo multi-GPU di laboratorio (4–8× GPU)** | Classe A100 / H100 / H200 | Addestrare completamente la distillazione Teacher-Student a corpo intero su singolo/multi-compito, addestramento parallelo multi-abilità **HDMI**, iterazione sulla politica visuomotoria gerarchica **TWIST2** | Replicare da zero pre-addestramenti industriali da centinaia di ore |
| **Fascia 4: Robot completo + kit di acquisizione** | Umanoide reale (es. Unitree G1 / H1) + gantry di sicurezza + suite sensori | **TWIST** (richiede studio OptiTrack), **TWIST2** (PICO 4 Ultra + collo attivo 2-DoF dedicato e camera stereo), **CLONE** (visore MR + LiDAR di bordo), **HDMI** (acquisizione video monoculare + verifica zero-shot su robot) | Saltare i gate Sim2Sim e i test in sospensione scendendo subito a terra a piena velocità |

### 5.3 Dichiarazione di trasparenza: pura rassegna bibliografica e confini di validazione \{#validation-boundary}

:::note[Dichiarazione di trasparenza: confini di validazione e fonti delle evidenze]
1. **Sintesi dalla letteratura e non riproduzione locale**: metodi, autori, affiliazioni, repository open source, configurazioni hardware e dati pubblici riportati in questo capitolo per OmniH2O, TWIST, TWIST2, AMO, CLONE e HDMI (inclusi i circa `$250` per il componente dedicato del collo attivo a 2 DoF di TWIST2 e le «circa 100 dimostrazioni in 15 minuti» riportate nell'abstract) sono verificati sulle pagine pubbliche arXiv, sui siti ufficiali dei progetti e sui repository GitHub, e **non costituiscono misure sperimentali eseguite su GPU locali, visori VR o robot umanoidi reali in questo repository**.
2. **Zero metriche quantitative fabbricate**: questa pagina **non contiene né fabbrica** errori di tracking (MPJPE / MPKPE), millisecondi di latenza end-to-end di teleoperazione, tassi di successo nei compiti o classifiche comparative tra sistemi su hardware reale.
3. **Soglia minima di accesso al robot reale**: prima di trasferire qualsiasi politica di teleoperazione o HOI su un umanoide fisico, occorre superare voce per voce i [7 gate Sim2Sim di Motion Tracking §6](/docs/practices/humanoid/motion-tracking/placeholder#practice) e la [checklist di sicurezza pre-accensione di Hardware §4](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety).
:::

---

## 6. Collegamenti bidirezionali nel repository e stato delle traduzioni \{#internal-links}

- **Filone principale tracking del movimento ed equilibrio dinamico** (tradotto in tre lingue): [Tracking del movimento a corpo intero per umanoidi (Motion Tracking)](/docs/practices/humanoid/motion-tracking/placeholder) · [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [Frontiere del parkour percettivo per robot su gambe/umanoidi e interazione cedevole degli arti superiori (Extreme Parkour / PHP / GentleHumanoid / KungfuBot)](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) · [Sandbox di simulazione anti-spinta LIPM + Capture Point](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **Base hardware, teleoperazione e sicurezza fisica** (tradotto in tre lingue): [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (confronto ALOHA / GELLO / SO-101 / UMI / Open-TeleVision, IK ai minimi quadrati smorzati e budget CAN-FD / EtherCAT) · [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) · [Percezione visuo-tattile e manipolazione con mani articolate](/docs/foundations/perception/tactile-and-dexterous-manipulation)
- **Frontiere superiori bimanuali e trasferimento da video umani** (tradotto in tre lingue): [VLA Capitolo 15: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) · [VLA Capitolo 16: Trasferimento da video umani in prima persona e dati reali su larghissima scala](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Confronto Sim2Sim tra motori fisici** (tradotto in tre lingue): [Esportazione ONNX di Flamingo e MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim)
- **Esempi pratici su umanoidi nel repository** (tradotto in tre lingue): [Unitree G1 Capitolo 3: AMP, rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **Pagine di fallback sul curriculum senza MoCap** (attualmente disponibili solo in cinese; in EN/IT vengono mostrate in fallback nella pagina originale cinese): [Curriculum in 12 passi di salto dell'ostacolo MicroDuck](/docs/practices/humanoid/microduck-rl/wall-curriculum) (attualmente in cinese)
- **Prova interattiva senza configurazione**: apri il [laboratorio di simulazione online](/simulation) per sperimentare direttamente il recupero da spinte ad anello chiuso su **Unitree G1 / H1 / H1-2 / MicroDuck**.

---

## 7. Articoli primari, pagine di progetto e repository open source \{#references}

1. He, T., Luo, Z., He, X., Xiao, W., Zhang, C., Zhang, W., Kitani, K., Liu, C., & Shi, G. (2024 / CoRL 2024). *OmniH2O: Universal and Dexterous Human-to-Humanoid Whole-Body Teleoperation and Learning*. [arXiv:2406.08858](https://arxiv.org/abs/2406.08858) · [omni.human2humanoid.com](https://omni.human2humanoid.com) · [LeCAR-Lab/human2humanoid](https://github.com/LeCAR-Lab/human2humanoid).
2. Ze, Y., Chen, Z., Araújo, J. P., Cao, Z.-A., Peng, X. B., Wu, J., & Liu, C. K. (2025 / CoRL 2025). *TWIST: Teleoperated Whole-Body Imitation System*. [arXiv:2505.02833](https://arxiv.org/abs/2505.02833) · [YanjieZe/TWIST](https://github.com/YanjieZe/TWIST).
3. Ze, Y., Zhao, S., Wang, W., Kanazawa, A., Duan, R., Abbeel, P., Shi, G., Wu, J., & Liu, C. K. (2025). *TWIST2: Scalable, Portable, and Holistic Humanoid Data Collection System*. [arXiv:2511.02832](https://arxiv.org/abs/2511.02832) · [yanjieze.com/TWIST2](https://yanjieze.com/TWIST2) · [amazon-far/TWIST2](https://github.com/amazon-far/TWIST2) · [twist-data.github.io](https://twist-data.github.io).
4. Li, J., Cheng, X., Huang, T., Yang, S., Qiu, R.-Z., & Wang, X. (2025 / RSS 2025). *AMO: Adaptive Motion Optimization for Hyper-Dexterous Humanoid Whole-Body Control*. [arXiv:2505.03738](https://arxiv.org/abs/2505.03738) · [OpenTeleVision/AMO](https://github.com/OpenTeleVision/AMO).
5. Li, Y., Lin, Y., Cui, J., Liu, T., Liang, W., Zhu, Y., & Huang, S. (2025 / CoRL 2025). *CLONE: Closed-Loop Whole-Body Humanoid Teleoperation for Long-Horizon Tasks*. [arXiv:2506.08931](https://arxiv.org/abs/2506.08931) · [humanoid-clone.github.io](https://humanoid-clone.github.io/) · [humanoid-clone/CLONE](https://github.com/humanoid-clone/CLONE).
6. Weng, H., Li, Y., Sobanbabu, N., Wang, Z., Luo, Z., He, T., Ramanan, D., & Shi, G. (2025). *HDMI: Learning Interactive Humanoid Whole-Body Control from Human Videos*. [arXiv:2509.16757](https://arxiv.org/abs/2509.16757) · [hdmi-humanoid.github.io](https://hdmi-humanoid.github.io/) · [LeCAR-Lab/HDMI](https://github.com/LeCAR-Lab/HDMI).
