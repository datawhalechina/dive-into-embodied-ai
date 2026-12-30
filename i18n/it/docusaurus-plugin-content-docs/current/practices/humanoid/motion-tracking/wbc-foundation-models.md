---
title: "Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico: HOVER, ExBody2, ASAP e GEAR-SONIC"
sidebar_position: 4
displayed_sidebar: practicesHumanoidSidebar
description: "Analisi sistematica di quattro filoni di frontiera nel controllo a corpo intero (WBC) per umanoidi: distillazione con mascheramento dei comandi multi-modalità di HOVER, disaccoppiamento punti chiave/velocità e filtraggio automatico di ExBody2, allineamento fisico in due fasi con modello di azione delta di ASAP, e scalamento su motion capture su larga scala con spazio unificato di token di movimento FSQ in SONIC / GEAR-SONIC."
---

# Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico: HOVER, ExBody2, ASAP e GEAR-SONIC

In [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) abbiamo costruito le basi ingegneristiche complete che vanno dal retargeting del motion capture umano, all'inizializzazione allo stato di riferimento (RSI) e alle ricompense gaussiane di tracking, fino all'accoppiamento tra arti superiori e inferiori e alla verifica Sim2Sim. Tuttavia, non appena l'obiettivo passa dal «replicare un singolo segmento di moto» al far sì che **un unico robot umanoide generalista sappia camminare, accovacciarsi, salutare e danzare, ma anche eseguire salti ad alta dinamica e loco-manipolazione a corpo intero guidata dal linguaggio**, le politiche convenzionali a singolo compito si scontrano rapidamente con quattro colli di bottiglia strutturali:

1. **Frammentazione dello spazio dei comandi**: la navigazione privilegia comandi di velocità della radice, la manipolazione degli arti superiori richiede angoli articolari o pose dell'effettore terminale, mentre la teleoperazione VR si basa su punti chiave 3D di testa e mani. Addestrare una politica distinta per ogni modalità è oneroso da mantenere e impedisce la commutazione fluida all'interno dello stesso episodio.
2. **Differenze morfologiche e dati sporchi**: imitare direttamente punti chiave umani in coordinate globali porta facilmente alla caduta a causa delle differenze nelle proporzioni scheletriche, nel centro di massa e nei limiti di coppia; inoltre, i grandi dataset MoCap contengono numerose clip fisicamente irrealizzabili per il robot target.
3. **Disallineamento dinamico Sim2Real ad alta dinamica**: la domain randomization (DR) conservativa e l'identificazione di sistema manuale (SysID) faticano a catturare gioco degli ingranaggi (backlash), cedevolezza strutturale, attriti complessi e ritardi degli attuatori, causando ritardi di fase o instabilità nelle abilità agili.
4. **Frattura di interfaccia tra VLA ad alto livello e 29-DoF a basso livello**: far regredire ad alta frequenza tutti gli angoli articolari del corpo direttamente a un modello Vision-Language-Action (VLA) da miliardi di parametri compromette facilmente l'equilibrio, rendendo necessaria una rappresentazione motoria compatta, stabile e condivisa tra modalità diverse.

Questa guida analizza sistematicamente **HOVER**, **ExBody2**, **ASAP** e **SONIC / GEAR-SONIC**, chiarendo come ciascun lavoro affronti uno dei quattro colli di bottiglia e definendone formalizzazione matematica, soglie di calcolo/dati, confini onesti di validazione e collegamenti pratici con i percorsi del repository.

---

## 1. Panoramica della traiettoria evolutiva \{#evolution-roadmap}

I quattro filoni non sono isolati tra loro, ma avanzano lungo un asse principale continuo: **«unificare l'interfaccia di controllo → aumentare espressività e qualità dei dati → allineare la dinamica reale → scalare su larga scala e collegarsi ai VLA»**:

```mermaid
flowchart LR
    BASE["Baseline convenzionale a singolo compito<br/>Andatura periodica / DeepMimic / AMP"] --> HOVER["HOVER (ICRA 2025)<br/>arXiv:2410.21229<br/>Mascheramento comandi multi-modalità + Distillazione da oracle"]
    BASE --> EXB["ExBody2 (2024)<br/>arXiv:2412.13196<br/>Disaccoppiamento punti chiave/velocità + Curatela Teacher"]
    HOVER --> ASAP["ASAP (RSS 2025)<br/>arXiv:2502.01143<br/>Modello di azione delta in due fasi per allineamento fisico Sim2Real"]
    EXB --> ASAP
    HOVER --> SONIC["SONIC / GEAR-SONIC (2025)<br/>arXiv:2511.07820<br/>Scalamento MoCap su larga scala + Token unificato FSQ 64-D"]
    EXB --> SONIC
    ASAP --> SONIC
    SONIC --> VLA["Interfacce semantiche e interattive superiori<br/>Isaac-GR00T N1.7 / Teleoperazione VR / Pianificazione cinematica in tempo reale"]
```

| Fase evolutiva | Domanda centrale | Svolta tecnica chiave | Punto di innesto nel repository |
| :--- | :--- | :--- | :--- |
| **Unificazione dei comandi (HOVER)** | Può una singola politica compatta gestire navigazione, teleoperazione e manipolazione? | Usa l'imitazione cinematica a corpo intero come base comune e applica DAgger con maschere indipendenti per arti superiori/inferiori | Corrisponde all'evoluzione architetturale di [Motion Tracking §4](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling) |
| **Espressività e filtraggio (ExBody2)** | Come apprendere movimenti espressivi a corpo intero mantenendo stabile la locomozione? | Tracking di punti chiave nel sistema locale disaccoppiato dalla velocità di radice/corpo; Teacher che filtra clip fisicamente non fattibili | Mitiga discrepanze morfologiche e dati sporchi di [Motion Tracking §2.3](/docs/practices/humanoid/motion-tracking/placeholder#retargeting) |
| **Allineamento fisico (ASAP)** | Cosa fare quando DR e SysID manuale non bastano per abilità agili? | Addestra un modello lato simulazione $\Delta \mathbf{a}$ su traiettorie reali per correggere la dinamica, poi esegue fine-tuning zero-shot | Confronto con [Quaddle Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese; residuo al deployment vs allineamento in simulazione) |
| **Scalamento e interfaccia (SONIC)** | Il motion tracking può far emergere un prior generalista tramite scaling come i foundation model? | Scala modello/dati/calcolo e introduce uno spazio unificato di token di movimento FSQ a 64 dimensioni per VR e VLA | Si collega a [Unitree G1 Capitolo 3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (attualmente in cinese), [VLA Capitolo 14 §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) e [VLA Capitolo 15](/docs/foundations/vla/bimanual-and-loco-manipulation) |

> [!NOTE]
> Le equazioni matematiche riportate in questo capitolo servono a **uniformare la notazione didattica e presentare in modo intuitivo i meccanismi essenziali di ciascun filone**, e sono esplicitamente formulate come espressioni concettuali; per dimensioni esatte dei tensori, architetture di rete e pesi delle ricompense si rimanda agli articoli originali e ai repository open source ufficiali.

---

## 2. HOVER: mascheramento dei comandi multi-modalità e distillazione da oracle \{#hover-multi-mode}

### 2.1 Contesto di ricerca e intuizione centrale \{#hover-insight}

**HOVER** (*Humanoid Versatile Controller*, `arXiv:2410.21229`, pubblicato a ICRA 2025, repository open source [NVlabs/HOVER](https://github.com/NVlabs/HOVER)) è stato proposto da un team congiunto di CMU, NVIDIA, UC Berkeley, UT Austin e UC San Diego (Tairan He, Wenli Xiao, Toru Lin, Zhengyi Luo, Zhenjia Xu, Zhenyu Jiang, Jan Kautz, Changliu Liu, Guanya Shi, Xiaolong Wang, Linxi "Jim" Fan e Yuke Zhu).

Il punto di partenza è molto diretto: la navigazione richiede velocità e orientamento della radice, la manipolazione da banco richiede angoli articolari superiori, mentre la teleoperazione VR (visore e controller) fornisce posizioni 3D di testa e mani. Addestrare una politica specialista separata per ogni spazio di input rende il sistema macchinoso e impedisce la commutazione multi-modalità fluida all'interno di una singola traiettoria. L'intuizione centrale di HOVER è che **l'imitazione cinematica a corpo intero (full-body kinematic motion imitation) costituisce un'astrazione comune a tutti i compiti umanoidi**: distillando comandi sparsi ed eterogenei in un'unica rete compatta si ottiene un controllore universale unificato (l'articolo copre oltre **15 modalità** di controllo, il progetto riporta una scala di circa **1,5M** parametri e trasferimento zero-shot su piattaforme come Unitree H1).

### 2.2 Meccanismo di mascheramento dei comandi e formalizzazione Oracle-Student \{#hover-formulation}

HOVER suddivide il controllore unificato multi-modalità in due fasi: **addestramento iniziale di un Oracle onnisciente privilegiato** (con PPO), seguito dalla **distillazione tramite DAgger con mascheramento dei comandi in una politica Student generalista**.

Indichiamo il vettore completo dei comandi di riferimento a corpo intero come $\mathbf{c}_t = \bigl[\mathbf{c}_t^{\text{root}},\; \mathbf{c}_t^{\text{dof}},\; \mathbf{c}_t^{\text{kp}}\bigr]$, comprendente lo stato cinematico della radice (velocità lineare, orientamento, quota ecc.), gli angoli articolari locali e le pose 3D dei punti chiave. Nella fase di distillazione dello Student si campiona una maschera binaria indipendente per arti superiori e inferiori $\mathbf{m}_t = \mathbf{m}_t^{\text{mode}} \odot \mathbf{m}_t^{\text{sparse}} \in \{0, 1\}^{d_c}$ da una distribuzione di modalità e sparsità:

$$
\begin{equation}\label{eq:hover-masked-cmd}
\tilde{\mathbf{c}}_t = \mathbf{m}_t \odot \mathbf{c}_t, \qquad
\mathbf{o}_t^{\text{stu}} = \bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{h}_t^{\text{hist}},\; \tilde{\mathbf{c}}_t,\; \mathbf{m}_t\bigr)
\end{equation}
$$

L'equazione $\eqref{eq:hover-masked-cmd}$ rappresenta in forma concettuale il meccanismo:

- $\odot$ indica il prodotto elemento per elemento; la **maschera di modalità** $\mathbf{m}_t^{\text{mode}}$ stabilisce quale semantica di controllo è attiva in quell'istante (ad esempio mantenendo solo velocità della radice + pose 3D dei polsi per simulare la loco-manipolazione), mentre la **maschera di sparsità** $\mathbf{m}_t^{\text{sparse}}$ (campionata ad esempio con Bernoulli indipendenti su parte superiore e inferiore) obbliga la politica a completare in modo coerente i giunti mancanti sfruttando il prior motorio a corpo intero.
- Concatenare esplicitamente $\mathbf{m}_t$ nell'osservazione dello Student $\mathbf{o}_t^{\text{stu}}$ elimina l'ambiguità tra «comando pari a 0» e «canale oscurato»; $\mathbf{s}_t^{\text{prop}}$ e $\mathbf{h}_t^{\text{hist}}$ denotano rispettivamente la propriocezione di bordo e la finestra storica delle osservazioni.

Nelle iterazioni DAgger, lo Student $\pi_\theta$ esegue rollout in simulazione secondo la propria distribuzione raccogliendo le traiettorie $\mathcal{D}_k$, e interroga il Teacher onnisciente privilegiato già convergente $\pi_{\text{oracle}}(\cdot \mid \mathbf{s}_t^{\text{priv}}, \mathbf{c}_t)$ (che ha accesso al riferimento completo $\mathbf{c}_t$ e allo stato fisico privilegiato $\mathbf{s}_t^{\text{priv}}$) per minimizzare la perdita di distillazione:

$$
\begin{equation}\label{eq:hover-dagger}
\min_{\theta}\; \mathbb{E}_{(\mathbf{o}_t^{\text{stu}},\, \mathbf{s}_t^{\text{priv}},\, \mathbf{c}_t,\, \mathbf{m}_t) \sim \mathcal{D}_k}
\Bigl[
  \bigl\|\pi_\theta\bigl(\mathbf{o}_t^{\text{stu}}\bigr) - \pi_{\text{oracle}}\bigl(\mathbf{s}_t^{\text{priv}}, \mathbf{c}_t\bigr)\bigr\|_2^2
\Bigr]
\end{equation}
$$

### 2.3 Indicazioni implementative e limiti \{#hover-engineering}

- **Ancoraggi nella pipeline del repository**: secondo la documentazione pubblica di [NVlabs/HOVER](https://github.com/NVlabs/HOVER), il primo passo addestra l'Oracle tramite `scripts/rsl_rl/train_teacher_policy.py` su dati MoCap umani retargetizzati su larga scala (come AMASS) con Isaac Lab + PPO; il secondo passo addestra lo Student generalista tramite `scripts/rsl_rl/train_student_policy.py` impostando `distill_mask_modes = DISTILL_MASK_MODES_ALL` e `distill_mask_sparsity_randomization_enabled = False` (disabilitato sia nella configurazione specialista sia in quella generalista). Occorre distinguere tra la formulazione dell'articolo e il default del repository: sebbene l'articolo introduca concettualmente una maschera di sparsità di Bernoulli $\mathbf{m}_t^{\text{sparse}}$, il README ufficiale raccomanda esplicitamente di disattivare la randomizzazione della sparsità poiché la strategia attualmente implementata (come descritta nell'articolo) può generare ambiguità del movimento (*motion ambiguity*).
- **Vantaggio principale**: a tempo di esecuzione basta cambiare il vettore maschera $\mathbf{m}_t$ per commutare nello stesso episodio da «camminata guidata solo da velocità» a «tracking 3D testa-mani» o «controllo articolare superiore», senza ricaricare modelli né subire salti di politica.
- **Confini e limiti**: HOVER risolve primariamente l'**unificazione dell'interfaccia di controllo**; quando gli attuatori reali presentano forti scostamenti dinamici non modellati, una politica addestrata solo in simulazione rimane limitata dal divario Sim2Real nei movimenti ad altissima agilità (proprio il problema affrontato da ASAP).

---

## 3. ExBody2: disaccoppiamento punti chiave/velocità e curatela automatica del dataset \{#exbody2-decoupling}

### 3.1 Contesto di ricerca e nodi critici \{#exbody2-insight}

**ExBody2** (*Advanced Expressive Humanoid Whole-Body Control*, `arXiv:2412.13196`, repository associato [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2), prosecuzione della linea ExBody) è stato proposto da Mazeyu Ji, Xuanbin Peng, Fangchen Liu, Jialong Li, Ge Yang, Xuxin Cheng e Xiaolong Wang (UCSD, UC Berkeley, MIT e altri gruppi).

L'osservazione di fondo è che i metodi precedenti di imitazione a corpo intero legavano rigidamente l'**inseguimento esatto dei punti chiave 3D nel mondo globale** alla **stabilità dell'appoggio degli arti inferiori**: quando il gesto umano include falcate ampie, giravolte brusche o posture oltre i limiti di coppia/giunto del robot, inseguire ciecamente le coordinate globali compromette immediatamente l'equilibrio del centro di massa. Inoltre, i dataset MoCap grezzi abbondano di clip «scenografiche ma fisicamente impossibili per il robot target», che contaminano i gradienti se usate direttamente.

### 3.2 Disaccoppiamento punti chiave–velocità e filtraggio Teacher-Student in due passi \{#exbody2-formulation}

ExBody2 affronta il problema con due scelte progettuali complementari:

1. **Tracking disaccoppiato di punti chiave e velocità** (*Keypoint-Velocity Decoupling*): i punti chiave che esprimono lo stile posturale (*body landmarks*) vengono trasformati e inseguiti nel **sistema di riferimento locale del robot**, anziché bloccarli sugli spostamenti assoluti nel mondo; contemporaneamente un termine separato di **tracking della velocità** guida l'avanzamento complessivo e della radice, evitando che errori locali di oscillazione destabilizzino equilibrio e marcia. L'obiettivo concettuale può essere scritto come:

$$
\begin{equation}\label{eq:exbody2-decoupling}
r_t^{\text{exb2}} =
  w_{\text{vel}}\, r_{\text{vel}}\!\bigl(\mathbf{v}_t^{\text{root}}, \mathbf{v}_t^{\text{ref}}\bigr)
  + w_{\text{kp}}\, r_{\text{kp}}\!\bigl(\mathbf{p}_{t,\text{local}}^{\text{kp}}, \mathbf{p}_{t,\text{local}}^{\text{kp,ref}}\bigr)
  + w_{\text{dof}}\, r_{\text{dof}}\!\bigl(\mathbf{q}_t, \mathbf{q}_t^{\text{ref}}\bigr)
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

L'equazione $\eqref{eq:exbody2-decoupling}$ esprime il principio di disaccoppiamento (non la tabella esatta dei pesi dell'articolo): il termine sui punti chiave locali governa «**quanto la posa assomigli al gesto umano**» (saluti, accovacciamento, danza, pugni ed espressività), il termine su velocità della radice ed equilibrio garantisce «**se il robot riesca a camminare in sicurezza**», mentre $\mathcal{R}_{\text{reg}}$ sopprime coppie eccessive e tremolii. Questa impostazione è pienamente coerente con le ricompense gaussiane e il sistema locale ancorato discussi in [Motion Tracking §3.3](/docs/practices/humanoid/motion-tracking/placeholder#rl-tracking).

2. **Generazione di dati intermedi dal Teacher e filtraggio automatico delle clip sporche**: si addestra prima una politica Teacher con osservazioni privilegiate (velocità lineare reale della radice, posizioni esatte dei link e proprietà fisiche dell'ambiente) su un ampio corpus MoCap e simulato; poi si fa generare al Teacher **traiettorie intermedie più coerenti con i vincoli cinematici del robot**, si applicano criteri su errore di tracking e caduta/instabilità per **scartare automaticamente i segmenti fisicamente non fattibili** (curatela automatica del dataset), e infine si distillano le abilità selezionate in una politica Student basata sui soli sensori di bordo, distribuita su piattaforme come Unitree G1 / H1 per camminata, squat e danza espressiva.

### 3.3 Compromesso fondamentale tra generalità e fedeltà sul singolo movimento \{#exbody2-tradeoff}

L'abstract di ExBody2 evidenzia esplicitamente una legge spesso sottovalutata nei progetti applicativi: esiste un **compromesso marcato tra «ampiezza della generalizzazione» e «fedeltà di tracking su movimenti specifici» (*versatility vs. tracking fidelity*)**. L'articolo segnala che continuare il fine-tuning della politica su un sottoinsieme ristretto di movimenti target ne migliora sensibilmente la precisione di esecuzione, ma a costo di un degrado della resa generale sugli altri movimenti.

> **Implicazione ingegneristica**: non conviene pretendere che una singola rete di capacità medio-piccola ottenga senza fine-tuning sia «copertura su centinaia di gesti» sia «esecuzione impeccabile di una singola coreografia complessa». In fase di prototipo occorre fissare il perimetro: per dimostrazioni sceniche o abilità ad alta ripetizione conviene un **esperto con fine-tuning mirato**, mentre per una base generalista conviene preservare un'**ampia diversità dei dati** e guardare all'allineamento dinamico (Sezione 4) o allo scaling su larga scala (Sezione 5).

---

## 4. ASAP: modello di azione delta in due fasi per l'allineamento fisico Sim2Real \{#asap-physics-alignment}

### 4.1 Perché DR standard e SysID manuale falliscono sulle abilità agili? \{#asap-insight}

**ASAP** (*Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*, `arXiv:2502.01143`, RSS 2025, repository open source [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP)) è stato proposto da ricercatori di CMU e NVIDIA (Tairan He, Jiawei Gao, Wenli Xiao, Yuanhang Zhang, Zi Wang, Jiashun Wang, Zhengyi Luo, Guanqi He, Nikhil Sobanbabu, Chaoyi Pan, Zeji Yi, Guannan Qu, Kris Kitani, Jessica Hodgins, Linxi "Jim" Fan, Yuke Zhu, Changliu Liu e Guanya Shi).

Nell'esecuzione di **abilità agili ad alta dinamica a corpo intero** come salti, calci con arresto brusco e squat profondi, gli strumenti Sim2Real classici entrano in stallo:

- La **Domain Randomization (DR)** guadagna robustezza allargando gli intervalli di attrito, smorzamento e massa, ma intervalli troppo ampi producono spesso politiche conservative e lente, sacrificando l'esplosività dinamica;
- La **System Identification manuale (SysID)** calibra bene masse rigide o costanti motore su singolo asse, ma fatica a modellare gioco degli ingranaggi accoppiati, cedevolezza dei contatti non modellata, smorzamento dei cablaggi e ritardi reali dell'anello di controllo.

### 4.2 Equazioni dell'allineamento in due fasi tramite modello di azione delta \{#asap-formulation}

ASAP propone di **non regolare alla cieca i parametri del motore fisico, bensì di apprendere nello «spazio delle azioni» un modello di azione delta (residua) $\Delta \mathbf{a}_\phi$ da traiettorie reali per riallineare le transizioni tra simulazione e realtà**, articolando il ciclo chiuso in due fasi:

**Fase 1: pre-addestramento e raccolta di traiettorie reali**. In un simulatore (come IsaacGym) si pre-addestra una politica base di tracking $\pi_{\text{pre}}$ su motion capture umano retargetizzato, quindi la si esegue sul robot fisico (come Unitree G1) o su un simulatore target (IsaacSim / Genesis) per raccogliere sequenze reali $\mathcal{D}_{\text{real}} = \{(\mathbf{s}_t^r, \mathbf{a}_t^r, \mathbf{s}_{t+1}^r)\}$ (la pipeline dati del repository richiede esplicitamente di salvare la chiave `"action"` effettivamente inviata).

**Fase 2(a): addestramento del modello di azione delta lato simulazione**. Sull'azione in ingresso alla funzione di transizione del simulatore $f_{\text{sim}}$ si somma la correzione apprendibile $\Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)$, minimizzando lo scarto tra stato successivo predetto dal simulatore e stato successivo misurato nella realtà, così che il sistema chiuso «simulatore + $\Delta \mathbf{a}_\phi$» approssimi la fisica reale:

$$
\begin{equation}\label{eq:asap-delta-model}
\min_{\phi}\; \mathbb{E}_{(\mathbf{s}_t^r,\, \mathbf{a}_t^r,\, \mathbf{s}_{t+1}^r) \sim \mathcal{D}_{\text{real}}}
\Bigl[
  \bigl\|f_{\text{sim}}\bigl(\mathbf{s}_t^r,\; \mathbf{a}_t^r + \Delta \mathbf{a}_\phi(\mathbf{s}_t^r, \mathbf{a}_t^r)\bigr) - \mathbf{s}_{t+1}^r\bigr\|_{\mathbf{W}}^2
\Bigr]
\end{equation}
$$

*(Nota: l'equazione $\eqref{eq:asap-delta-model}$ fornisce una formulazione concettuale a singolo passo con matrice dei pesi $\mathbf{W}$; l'implementazione effettiva può combinare rollout multi-passo e finestre storiche, evitando l'overfitting sulle discontinuità dei contatti reali.)*

**Fase 2(b): congelamento di $\Delta \mathbf{a}_\phi$, fine-tuning della politica e rimozione al deployment**. Il modello $\Delta \mathbf{a}_\phi$ appreso viene congelato e inserito nel passo di simulazione:

$$
\begin{equation}\label{eq:asap-aligned-sim}
\mathbf{s}_{t+1}^{\text{aligned}} = f_{\text{sim}}\bigl(\mathbf{s}_t,\; \mathbf{a}_t + \Delta \mathbf{a}_\phi(\mathbf{s}_t, \mathbf{a}_t)\bigr),
\qquad
\pi_{\text{pre}} \xrightarrow{\;\text{fine-tuning RL su simulazione allineata}\;} \pi_{\text{ft}}
\end{equation}
$$

Nell'ambiente fisico allineato si esegue il fine-tuning RL ottenendo $\pi_{\text{ft}}$. **La differenza ingegneristica decisiva è in inferenza**: avendo già assorbito la risposta fisica reale durante il fine-tuning, **sul robot reale si esegue direttamente la sola $\pi_{\text{ft}}$, senza montare in linea il modello di azione delta $\Delta \mathbf{a}_\phi$**.

### 4.3 Confronto strutturale con Quaddle Residual PPO nel repository \{#asap-vs-quaddle}

> **Confronto interno**: [Petoi Quaddle Capitolo 4: introduzione a Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese) adotta un **residuo lato politica in fase di deployment**: $q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\,a_t, -1.2, 1.2)$, in cui la rete residua $a_t = \pi_{\text{res}}(o_t)$ **resta sovrapposta in esecuzione sopra l'andatura base** (residuo nullo = baseline), risultando adatta a migliorare a basso costo piccoli robot con servomotori. In **ASAP**, invece, $\Delta \mathbf{a}_\phi$ agisce come **correttore del disallineamento fisico lato simulatore**: modifica il simulatore solo durante il fine-tuning, lasciando al deployment un'unica politica pulita $\pi_{\text{ft}}$, senza introdurre latenza aggiuntiva a bordo né accoppiamenti instabili tra due reti. Entrambi lavorano su «residui d'azione limitati», ma in punti e fasi del ciclo di vita completamente diversi.

Inoltre, [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) è strutturato sull'ecosistema `HumanoidVerse` / `Human2Humanoid` e supporta la verifica cross-motore (ad esempio IsaacGym → IsaacSim e IsaacGym → Genesis), offrendo un riferimento open source concreto per l'allineamento fisico a ciclo chiuso «Sim2Sim cross-simulatore + robot reale».

---

## 5. SONIC / GEAR-SONIC: scalamento MoCap su larga scala e spazio unificato di token FSQ \{#sonic-gear-sonic}

### 5.1 «Scalare in grande» il motion tracking: tre assi di crescita \{#sonic-scaling}

**SONIC** (*Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*, `arXiv:2511.07820`, ecosistema di codice ufficiale [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl)) è stato rilasciato dal team NVIDIA GEAR / NVlabs (Zhengyi Luo, Ye Yuan, Tingwu Wang, Chenran Li, Fernando Castañeda come co-primi autori, sotto la supervisione di Linxi "Jim" Fan e Yuke Zhu).

I controllori neurali umanoidi precedenti avevano in genere pochi parametri, repertori ristretti e addestramento su poche GPU. La tesi centrale di SONIC è che, **disponendo di dati MoCap umani ampi e diversificati, il motion tracking stesso costituisce un compito di pre-addestramento naturalmente scalabile**: senza progettare manualmente ricompense ad hoc per ogni nuova abilità, basta scalare simultaneamente lungo tre dimensioni (**tutti i valori seguenti sono riportati dall'abstract dell'articolo e non riprodotti in questo repository**):

| Asse di scalamento | Scala riportata nell'abstract di SONIC | Etichetta di evidenza |
| :--- | :--- | :--- |
| **Parametri della rete** | **1,2M–42M parametri** | Scala riportata nell'abstract dell'articolo, non riprodotta qui |
| **Volume dati MoCap** | **>100M fotogrammi** (da circa 700 ore di MoCap) | Scala riportata nell'abstract dell'articolo, non riprodotta qui |
| **Calcolo di addestramento** | **Circa 21.000 ore GPU (21k GPU hours)** | Scala riportata nell'abstract dell'articolo, non riprodotta qui |

L'articolo riporta che a questa scala il controllore mostra proprietà di scaling costanti al crescere di calcolo e diversità dei dati e riesce a generalizzare a movimenti mai visti, rendendo il motion tracking su larga scala una solida fondazione per il controllo umanoide generalista.

### 5.2 Spazio unificato di token di movimento FSQ a 64 dimensioni e disaccoppiamento delle interfacce \{#sonic-fsq-tokens}

Oltre allo scaling di dati e calcolo, un secondo cardine ingegneristico di SONIC è l'introduzione di un tokenizer motorio universale basato su **FSQ (*Finite Scalar Quantization*, quantizzazione scalare finita)**, che comprime moti di riferimento eterogenei in uno **spazio latente unificato a 64 dimensioni (*unified motion token space*)**. La catena concettuale codifica–quantizzazione–decodifica è espressa da:

$$
\begin{equation}\label{eq:sonic-fsq}
\mathbf{z}_t = Q_{\text{FSQ}}\!\bigl(E_\psi(\mathbf{m}_t^{\text{ref}})\bigr) \in \mathcal{T}^{64},
\qquad
\mathbf{a}_t = D_\omega\bigl(\mathbf{s}_t^{\text{prop}},\; \mathbf{z}_t\bigr)
\end{equation}
$$

L'equazione $\eqref{eq:sonic-fsq}$ evidenzia tre moduli chiave:

1. **Encoder multi-sorgente $E_\psi$**: proietta nello stesso spazio latente clip MoCap umane, stime di posa da video monoculare, target di teleoperazione VR o uscite di un pianificatore cinematico in tempo reale;
2. **Collo di bottiglia quantizzato FSQ $Q_{\text{FSQ}}$**: quantizza ciascuna dimensione continua su una griglia scalare finita (senza dover mantenere un codebook di quantizzazione vettoriale complesso, riducendo il collasso del codebook), generando un **token di movimento a 64 dimensioni** strutturato in $\mathcal{T}^{64}$;
3. **Decoder a corpo intero $D_\omega$**: combina la propriocezione istantanea $\mathbf{s}_t^{\text{prop}}$ con $\mathbf{z}_t$ emettendo direttamente a `50 Hz` i target articolari (ad esempio i `29-DoF` completi di Unitree G1) per il servo-anello inferiore.

```mermaid
flowchart LR
    VR["Teleoperazione VR / Tracking testa-mani"] --> ENC["Encoder unificato di movimento E"]
    KP["Pianificatore cinematico in tempo reale<br/>(Navigazione / Controllo interattivo)"] --> ENC
    MC["MoCap umano / Stima da video"] --> ENC
    VLA["Modello VLA superiore<br/>(es. Isaac-GR00T N1.7)"] -->|"Predice direttamente a bassa frequenza<br/>token di movimento FSQ"| FSQ["Spazio unificato FSQ 64-D<br/>di token di movimento"]
    ENC --> FSQ
    FSQ --> DEC["Decoder inferiore GEAR-SONIC<br/>(50 Hz, con stato propriocettivo)"]
    DEC --> DEPLOY["C++20 + TensorRT / ONNX Runtime<br/>Controllo real-time Unitree SDK2"]
    DEPLOY --> ROB["Robot umanoide (es. Unitree G1 29-DoF)"]
```

**Perché far predire al VLA superiore un token FSQ è nettamente preferibile alla regressione diretta degli angoli articolari?** Le pose SMPL continue o le traiettorie articolari a 29-DoF sono ad alta dimensionalità, sensibili alla fase e vulnerabili a piccoli errori di predizione che possono rompere l'equilibrio bipede; lo spazio compatto vincolato da FSQ incorpora invece un «prior motorio umanamente e fisicamente fattibile», alleggerendo l'apprendimento del Transformer multimodale e permettendo a **teleoperazione VR, pianificazione cinematica in tempo reale e loco-manipolazione autonoma VLA di condividere lo stesso controllore inferiore**. Ciò si integra direttamente con l'architettura gerarchica `Isaac-GR00T N1.7 + GEAR-SONIC` esaminata in [Unitree G1 Capitolo 3 §3](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc) (attualmente in cinese) e nel [Capitolo 14 VLA §4.3](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution).

---

## 6. Confronto trasversale multidimensionale dei quattro filoni \{#comparison-matrix}

La tabella seguente sintetizza esclusivamente informazioni pubbliche verificabili dagli abstract degli articoli, dalle pagine ufficiali dei progetti e dai repository open source; **eventuali metriche quantitative non verificate o non uniformabili tra articoli vengono lasciate non confrontate/annotate esplicitamente, senza mai fabbricare classifiche trasversali**:

| Dimensione di confronto | **HOVER** | **ExBody2** | **ASAP** | **SONIC / GEAR-SONIC** |
| :--- | :--- | :--- | :--- | :--- |
| **Articolo / Conferenza / Repository** | [arXiv:2410.21229](https://arxiv.org/abs/2410.21229) (ICRA 2025)<br/>[NVlabs/HOVER](https://github.com/NVlabs/HOVER) | [arXiv:2412.13196](https://arxiv.org/abs/2412.13196)<br/>[jimazeyu/exbody2](https://github.com/jimazeyu/exbody2) | [arXiv:2502.01143](https://arxiv.org/abs/2502.01143) (RSS 2025)<br/>[LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP) | [arXiv:2511.07820](https://arxiv.org/abs/2511.07820)<br/>[NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) |
| **Collo di bottiglia affrontato** | Frammentazione delle modalità di controllo (navigazione/manipolazione/teleop) | Perdita di equilibrio da punti chiave globali + dati sporchi irrealizzabili | Disallineamento dinamico Sim2Real in abilità agili ad alta dinamica | Limite di scala del WBC generalista + interfaccia unificata VLA/VR |
| **Meccanismo chiave di controllo e allineamento** | Maschere di modalità + sparsità indipendenti per arti superiori/inferiori; Oracle privilegiato → distillazione DAgger (15+ modalità) | Disaccoppiamento punti chiave locali e velocità; generazione e filtraggio automatico dal Teacher → Student | Due fasi: pre-addestramento + modello $\Delta \mathbf{a}$ lato simulazione su dati reali → fine-tuning in simulazione allineata (rimosso al deployment) | Pre-addestramento MoCap su larga scala + **spazio unificato di token FSQ a 64 dimensioni** + pianificatore cinematico real-time |
| **Scala riportata pubblicamente (non riprodotta qui)** | Politica compatta da circa `1,5M` parametri secondo il progetto | Dati ibridi MoCap umani + filtraggio in simulazione (ore totali non stimate senza fonte) | Richiede un numero contenuto di rollout target/reali per addestrare $\Delta \mathbf{a}$ (cross IsaacGym/IsaacSim/Genesis) | **1,2M–42M parametri / >100M fotogrammi / 700 ore MoCap / 21.000 ore GPU** (valori da abstract) |
| **Hardware tipico e deployment** | Unitree H1 ecc. (trasferimento zero-shot) | Unitree G1 / H1 (camminata, squat, danza ecc.) | Unitree G1 (salti agili, calci, abilità a corpo intero) | Unitree G1 (29-DoF, C++20 + TensorRT/ORT + SDK2, 50 Hz) |
| **Compatibilità con VLA / interazione superiore** | Alta (commutando la maschera accetta joystick/VR/pianificazione superiore) | Media (focalizzata su tracking espressivo a corpo intero e fine-tuning mirato) | Media (focalizzata sulla fedeltà dinamica di basso livello come base per controllori superiori) | **Molto alta** (token unificati FSQ che fanno da ponte nativo verso VR e VLA come `GR00T N1.7`) |
| **Stack software / ecosistema tipico** | Isaac Lab + `rsl_rl` | Isaac Gym + framework RL/distillazione | `HumanoidVerse` / `Human2Humanoid` (multi-motore) | Ecosistema Isaac Lab + stack di inferenza/deployment C++20 |

> **Perché questa tabella non riporta MPJPE / MPKPE, tassi di successo, latenze o durata continua su robot reale?** Gli articoli impiegano dataset MoCap, lunghezze di ritaglio, piattaforme robotiche (H1 vs G1 12/29-DoF), frequenze di controllo e protezioni fisiche differenti; assemblare classifiche numeriche fuori dal contesto sperimentale originale fuorvia la scelta ingegneristica. Per le metriche per singolo compito si rimanda direttamente alle sezioni sperimentali dei rispettivi articoli arXiv.

---

## 7. Soglie di hardware, MoCap e calcolo e confini onesti di validazione \{#thresholds-and-boundary}

### 7.1 Quattro fasce realistiche di risorse e percorsi consigliati \{#resource-tiers}

| Fascia di risorse | Configurazione tipica | Attività concretamente eseguibili | Da evitare nella fascia |
| :--- | :--- | :--- | :--- |
| **Fascia 1: Solo CPU / portatile** | Nessuna GPU dedicata, solo browser e Python | Studiare i principi, eseguire la [Sandbox LIPM](/docs/practices/humanoid/balance-control/lipm-sandbox), testare spinte su G1/H1/MicroDuck nel [laboratorio di simulazione online](/simulation), eseguire il confronto su scala ridotta [Quaddle Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese) | Ri-addestramento MoCap parallelo su larga scala in Isaac Lab |
| **Fascia 2: Workstation a singola GPU (16–24 GB VRAM)** | Classe RTX 4080 / 4090 | Riprodurre baseline G1 12-DoF a singolo compito, eseguire debug su piccola scala e verifiche Sim2Sim di **HOVER / ExBody2 / ASAP**, testare l'integrazione dello stack C++ e del client di inferenza **GEAR-SONIC** | Riprodurre il pre-addestramento completo di scala SONIC (21k ore GPU) |
| **Fascia 3: Nodo multi-GPU di laboratorio (4–8× GPU)** | Classe A100 / H100 / H200 | Completare AMP 29-DoF (nel repository una singola H200 ha eseguito 25k iterazioni in ~11 h), distillazione completa HOVER/ExBody2, fine-tuning di `ASAP` e adattamento downstream di `GR00T N1.7` | Pre-addestramento da zero di foundation model WBC da oltre 100M fotogrammi |
| **Fascia 4: Cluster di addestramento su larga scala (decine–centinaia di GPU)** | Addestramento distribuito + storage ad alta banda | Acquisire/pulire centinaia di ore di MoCap e video multi-sorgente, iterare pre-addestramenti di scala **SONIC** e modelli fondazionali cross-embodiment | Avvio diretto per studio individuale o didattica di base |

**Prerequisiti su dati e sensori**:

- **MoCap e retargeting**: dataset pubblici come AMASS / LAFAN1 devono passare prima per scalatura, ancoraggio plantare, IK su $SO(3)$ e filtraggio dei cinque artefatti di [Motion Tracking §2](/docs/practices/humanoid/motion-tracking/placeholder#retargeting); MoCap commerciali/proprietari (sistemi ottici, tute inerziali, tracking VR) richiedono allineamento di sistema di riferimento e frequenza di campionamento.
- **Ciclo chiuso di raccolta su robot reale**: i metodi di tipo ASAP richiedono paranco/imbracatura di sicurezza, stima di stato affidabile (IMU + encoder articolari, integrati se necessario da MoCap esterno per allineare la posizione della radice), logging completo ad alta frequenza (**salvando su disco esattamente il comando grezzo `"action"` inviato ai motori con timestamp hardware**) e arresto di emergenza / smorzamento morbido.

### 7.2 Dichiarazione di trasparenza: zero allucinazioni e confini di validazione \{#validation-boundary}

:::note[Dichiarazione di trasparenza: confini di validazione e fonti delle evidenze]
1. **Rassegna dalla letteratura e non riproduzione in questo repository**: metodi, gruppi di ricerca, repository open source e scale pubbliche di HOVER, ExBody2, ASAP e SONIC / GEAR-SONIC (inclusi `>100M` fotogrammi, `700` ore di MoCap, `1,2M–42M` parametri e `21k` ore GPU riportati nell'abstract di SONIC) sono verificati dagli abstract arXiv pubblici, dalle pagine ufficiali dei progetti e dai repository ufficiali, **non da ri-addestramenti o valutazioni eseguite localmente su GPU o robot umanoidi reali in questo repository**.
2. **Zero metriche quantitative fabbricate**: questa pagina **non contiene né fabbrica** errori di tracking (MPJPE / MPKPE), tassi di successo, latenze di inferenza edge o durate di funzionamento continuo su robot reale non verificati o combinati tra condizioni sperimentali diverse.
3. **Soglia minima di sicurezza per l'hardware reale**: prima di portare qualsiasi politica simulata su un umanoide fisico, occorre superare uno per uno i [7 gate Sim2Sim di Motion Tracking §6](/docs/practices/humanoid/motion-tracking/placeholder#practice), insieme all'identificazione su banco prova reale, a prove sospese con limite di velocità e alle protezioni fisiche di arresto d'emergenza e imbracatura.
:::

---

## 8. Diagramma decisionale di selezione e collegamenti nel repository \{#selection-and-links}

### 8.1 Diagramma decisionale orientato al progetto \{#selection-guide}

```mermaid
flowchart TD
    Q0{"Qual è l'obiettivo del tuo progetto?"}
    Q0 -->|"Apprendere equilibrio bipede e basi RL"| B1["Baseline periodica G1 12-DoF del repo<br/>+ Sandbox LIPM + Spinte nel simulatore online"]
    Q0 -->|"Senza MoCap, salto ostacoli/rialzata tramite curriculum"| B2["Curriculum MicroDuck in 12 passi<br/>(Perdita di simmetria + curriculum inverso midroll)"]
    Q0 -->|"Una sola politica per navigazione / teleop / controllo superiore"| H1["HOVER: distillazione con mascheramento<br/>dei comandi multi-modalità"]
    Q0 -->|"Massimizzare espressività in danza, saluti e gesti a corpo intero"| E1["ExBody2: disaccoppiamento punti chiave/velocità<br/>+ curatela automatica dei dati"]
    Q0 -->|"Funziona in simulazione ma su robot reale sbanda o ritarda"| A1["Verificare prima i gate Sim2Sim e baseline residua<br/>poi valutare l'allineamento Δa lato simulatore di ASAP"]
    Q0 -->|"Integrare VLA / VR per loco-manipolazione a corpo intero"| S1["Base pre-addestrata GEAR-SONIC<br/>(token FSQ) + Isaac-GR00T N1.7"]
```

### 8.2 Collegamenti bidirezionali nel repository e stato delle traduzioni \{#internal-links}

- **Filone principale tracking del movimento ed equilibrio dinamico (tradotto in tre lingue)**: [Tracking del movimento a corpo intero per umanoidi (Motion Tracking)](/docs/practices/humanoid/motion-tracking/placeholder) · [Frontiere della teleoperazione umanoide a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video (OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI)](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) · [Frontiere del parkour percettivo per robot su gambe/umanoidi e interazione cedevole degli arti superiori (Extreme Parkour / PHP / GentleHumanoid / KungfuBot)](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) · [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) · [Sandbox di simulazione LIPM + Capture Point](/docs/practices/humanoid/balance-control/lipm-sandbox)
- **Complemento con controllo ottimo basato su modello e pianificazione del moto (tradotto in tre lingue)**: [Controllori Capitolo 9: Stack di controllo ottimo e pianificazione (Pinocchio / Crocoddyl / cuRobo)](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (confronto tra controllo ottimo a corpo intero basato su dinamica analitica e sequenze di contatto predefinite, evitamento ostacoli e verifica dinamica per politiche apprese)
- **Frontiere VLA e stack edge a tre frequenze (tradotto in tre lingue)**: [Capitolo 13 VLA: Deployment edge a bassa latenza e architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Capitolo 14 VLA: VLA open-weights leggeri ed evoluzione GR00T N1](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Capitolo 15 VLA: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation) · [Capitolo 16 VLA: Trasferimento da video umani in prima persona e dati cross-embodiment](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Confronto con Residual PPO** (tradotto in EN; in IT rimanda attualmente alla pagina originale in cinese): [Petoi Quaddle Capitolo 4: introduzione a Residual PPO e baseline a residuo nullo](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese)
- **Approfondimenti Unitree G1 e curriculum senza MoCap** (attualmente solo in cinese; EN/IT effettuano il fallback automatico alla pagina originale in cinese): [Unitree G1 Capitolo 3: AMP, rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions) (attualmente in cinese) · [Curriculum in 12 passi di salto dell'ostacolo MicroDuck](/docs/practices/humanoid/microduck-rl/wall-curriculum) (attualmente in cinese)
- **Esperimento online senza configurazione**: apri il [laboratorio di simulazione online](/simulation) per provare dal vivo il recupero dalle spinte ad anello chiuso su Unitree G1 / H1 / H1-2 / MicroDuck.

---

## 9. Articoli di prima mano e repository open source \{#references}

1. He, T., Xiao, W., Lin, T., Luo, Z., Xu, Z., Jiang, Z., Kautz, J., Liu, C., Shi, G., Wang, X., Fan, L., & Zhu, Y. (2024 / ICRA 2025). *HOVER: Versatile Neural Whole-Body Controller for Humanoid Robots*. [arXiv:2410.21229](https://arxiv.org/abs/2410.21229) · [NVlabs/HOVER](https://github.com/NVlabs/HOVER).
2. Ji, M., Peng, X., Liu, F., Li, J., Yang, G., Cheng, X., & Wang, X. (2024). *ExBody2: Advanced Expressive Humanoid Whole-Body Control*. [arXiv:2412.13196](https://arxiv.org/abs/2412.13196) · [jimazeyu/exbody2](https://github.com/jimazeyu/exbody2).
3. He, T., Gao, J., Xiao, W., Zhang, Y., Wang, Z., Wang, J., Luo, Z., He, G., Sobanbabu, N., Pan, C., Yi, Z., Qu, G., Kitani, K., Hodgins, J., Fan, L., Zhu, Y., Liu, C., & Shi, G. (2025 / RSS 2025). *ASAP: Aligning Simulation and Real-World Physics for Learning Agile Humanoid Whole-Body Skills*. [arXiv:2502.01143](https://arxiv.org/abs/2502.01143) · [LeCAR-Lab/ASAP](https://github.com/LeCAR-Lab/ASAP).
4. Luo, Z., Yuan, Y., Wang, T., Li, C., Castañeda, F., Chen, S., Cao, Z.-A., Li, J., Minor, D., Ben, Q., Park, J., Sami, D., Wang, Z., Da, X., Ding, R., Hogg, C., Song, L., Lim, E., Jeong, E., He, T., Xue, H., Xiao, W., Yuen, S., Kautz, J., Chang, Y., Iqbal, U., Fan, L., & Zhu, Y. (2025). *SONIC: Supersizing Motion Tracking for Natural Humanoid Whole-Body Control*. [arXiv:2511.07820](https://arxiv.org/abs/2511.07820) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl).
