---
title: "Tracking del movimento a corpo intero per umanoidi (Motion Tracking)"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Pipeline tecnica completa per l'imitazione e il tracking del movimento a corpo intero su robot umanoidi: struttura dei parametri SMPL e retargeting cinematico basato su ottimizzazione, correzione degli artefatti, RSI e ricompense gaussiane gerarchiche, accoppiamento dinamico tra arti superiori e inferiori, tre architetture WBC, calibrazione residua Sim2Real e checklist Sim2Sim."
---

# Tracking del movimento a corpo intero per umanoidi (Motion Tracking)

Progettare a mano funzioni di ricompensa legate soltanto a velocità e sollevamento dei piedi rende estremamente difficile insegnare a un robot umanoide da 20–30+ gradi di libertà gesti naturali come salutare con la mano, chinarsi a raccogliere un oggetto, girare su sé stesso, danzare o schivare un ostacolo ad alta dinamica. Il **tracking del movimento a corpo intero (Whole-Body Motion Tracking, paradigma DeepMimic)** esegue il **retargeting cinematico** delle traiettorie umane di motion capture (MoCap) sull'albero cinematico del robot di destinazione e utilizza l'apprendimento per rinforzo per inseguire il moto di riferimento sotto contatti fisici e limiti degli attuatori reali, costituendo oggi la base principale del controllo motorio umanoide generalista.

---

## 1. Panoramica dell'architettura end-to-end \{#pipeline}

```mermaid
flowchart LR
    A["1. Motion capture / stima da video<br/>AMASS / LAFAN1 / posa monoculare"] --> B["2. Retargeting cinematico<br/>Scheletro SMPL -> robot q_ref(t)"]
    B --> C["3. Filtraggio di fattibilità fisica<br/>Slittamento / penetrazione / limiti / auto-collisioni"]
    C --> D["4. Tracking RL parallelo su GPU<br/>RSI + ricompense gaussiane + terminazione anticipata + DR"]
    D --> E["5. Calibrazione residua Sim2Real<br/>Identificazione ritardi / smorzamento / attrito + residuo"]
    E --> F["6. Esportazione ONNX e Sim2Sim / deployment<br/>Verifica ad anello chiuso MuJoCo / Unitree G1"]
```

| Fase | Input / output principali | Frequenza e formato tipici | Gate di qualità critici |
| :--- | :--- | :--- | :--- |
| **1. Acquisizione e selezione MoCap** | Sequenze di posa umana (traslazione globale + rotazioni articolari) | 30–120 Hz (SMPL / BVH) | Scartare fotogrammi mancanti, salti da occlusione e lunghe fasi di sospensione non fisica |
| **2. Retargeting ottimizzato** | Punti chiave / orientamenti SMPL → coordinate generalizzate del robot $\mathbf{q}_{\text{ref}}(t)$ | Ricampionamento alla frequenza di controllo (es. `50 Hz`) | Verificare altezza delle suole, margine dai limiti di giunto e continuità di posa |
| **3. Filtraggio fisico ed estrazione feature** | $\mathbf{q}_{\text{ref}}(t) \to (\mathbf{q}_{\text{ref}}, \dot{\mathbf{q}}_{\text{ref}}, \mathbf{p}_{\text{ee,ref}}, \text{contact})$ | `.npz` / buffer tensoriali | Rimuovere fotogrammi con gravi auto-collisioni, penetrazioni o slittamento eccessivo |
| **4. Tracking RL parallelo su GPU** | Propriocezione + riferimento futuro → target articolari | Politica `50 Hz` / fisica `200–500 Hz` | Convergenza dell'errore di tracking senza reward hacking «a terra» o «finta rialzata» |
| **5. Calibrazione residua Sim2Real** | Parametri identificati / piccolo residuo $\pi_{\text{res}}$ | Sincronizzato al passo di controllo (es. `20 ms`) | Residuo nullo = baseline; correzione degli scostamenti entro limiti stretti |
| **6. Verifica Sim2Sim / su robot reale** | `policy.onnx` + contratto di configurazione | WASM / C++ / DDS | Errore numerico per frame `< 1e-5`, superamento di test multi-velocità e spinte esterne |

---

## 2. Struttura dei parametri MoCap e retargeting cinematico ottimizzato \{#retargeting}

### 2.1 Parametri SMPL e differenze rispetto all'albero cinematico del robot \{#21-smpl-参数结构与机器人运动学树差异}

Le sorgenti MoCap pubbliche più usate includono **AMASS** (ampia copertura di camminata, corsa, salti e ginnastica) e **LAFAN1** (sequenze lunghe di alta qualità con rotazioni e rialzate). Prendendo come riferimento la famiglia **SMPL**:

- **Parametrizzazione del corpo umano**: guidata da coefficienti di forma $\boldsymbol{\beta} \in \mathbb{R}^{10}$ (statura, corporatura e proporzioni scheletriche), traslazione globale della radice $\mathbf{t} \in \mathbb{R}^3$ e vettori di rotazione locale $\boldsymbol{\theta}$ (lo standard SMPL conta 24 giunti, ossia orientamento globale della radice più 23 giunti figli a 3 gradi di libertà sferici ciascuno; l'estensione SMPL-X aggiunge i parametri di mani e volto).
- **Differenze strutturali rispetto al robot**:
  1. **Topologia articolare diversa**: spalla e anca umane sono giunti sferici coassiali a 3-DoF, mentre gli umanoidi (come Unitree G1 29-DoF, H1 10-DoF, H1-2 12-DoF) impiegano catene seriali di giunti rotoidali a 1-DoF sfalsati nello spazio (`hip_pitch / roll / yaw` non si intersecano necessariamente in un punto) e soggetti a limiti meccanici rigidi.
  2. **Proporzioni dei link e distribuzione di massa diverse**: rapporto coscia/gamba, larghezza delle spalle e dimensioni del piede differiscono nettamente da quelli umani; copiare direttamente gli angoli di Eulero produce immediatamente piedi sospesi in aria, ginocchia che attraversano il suolo o braccia che compenetrano il torace.
  3. **Semantica del piede e dei contatti diversa**: il piede umano ha arco plantare e flessione delle dita, mentre i robot adottano spesso una piastra rigida o pochi punti sferici di contatto (ad esempio il modello di simulazione G1 a 12-DoF usa solo 4 sfere di raggio `r = 5 mm` sotto ciascun piede).

### 2.2 Allineamento di scala, ancoraggio plantare e IK ottimizzata su $SO(3)$ \{#22-尺度对齐足底锚定与-so3-优化式-ik}

Nella pratica ingegneristica si scala dapprima la traiettoria della radice umana secondo il rapporto tra lunghezza delle gambe e altezza del bacino, eseguendo un **ancoraggio al suolo del piede d'appoggio** (portando il punto più basso della suola in appoggio a $z = 0$ per evitare galleggiamenti o sprofondamenti); quindi, fotogramma per fotogramma, si risolve una cinematica inversa (IK) non lineare vincolata:

$$
\begin{equation}\label{eq:ik-retargeting}
\min_{\mathbf{q}_t \in [\mathbf{q}_{\min}, \mathbf{q}_{\max}]}
\sum_{k \in \mathcal{K}} \Bigl(
  w_k^{\text{pos}} \bigl\|\mathbf{p}_k^{\text{robot}}(\mathbf{q}_t) - \mathbf{p}_k^{\text{target}}(t)\bigr\|^2
  + w_k^{\text{rot}} \bigl\|\operatorname{Log}\!\bigl((\mathbf{R}_k^{\text{target}}(t))^\top \mathbf{R}_k^{\text{robot}}(\mathbf{q}_t)\bigr)\bigr\|^2
\Bigr)
+ \lambda_{\text{vel}} \|\mathbf{q}_t - \mathbf{q}_{t-1}\|^2
+ \lambda_{\text{acc}} \|\mathbf{q}_t - 2\mathbf{q}_{t-1} + \mathbf{q}_{t-2}\|^2
\end{equation}
$$

dove:

- $\mathcal{K}$ è l'insieme dei link chiave (in genere bacino, piedi, mani, gomiti/ginocchia e torso/testa), con pesi posizionali $w_k^{\text{pos}}$ più alti sui punti di contatto (entrambi i piedi);
- $\operatorname{Log}(\cdot): SO(3) \to \mathfrak{so}(3)$ mappa la matrice di rotazione relativa nel vettore asse-angolo in algebra di Lie, evitando nativamente il gimbal lock degli angoli di Eulero e le discontinuità a $\pm \pi$;
- $\lambda_{\text{vel}}$ e $\lambda_{\text{acc}}$ regolarizzano la velocità del primo ordine e l'accelerazione del secondo ordine tra fotogrammi consecutivi, impedendo all'IK di saltare tra rami multipli di soluzione;
- il risolutore deve inoltre includere esplicitamente i limiti articolari $[\mathbf{q}_{\min}, \mathbf{q}_{\max}]$, i limiti di velocità, il vincolo anti-penetrazione al suolo ($z_{\text{foot}} \ge 0$) e una distanza minima di sicurezza contro le auto-collisioni.

**Post-elaborazione della traiettoria**: ricampionare $\mathbf{q}_{\text{ref}}(t)$ al periodo di controllo della politica (es. `50 Hz`, `dt = 0.02 s`; usando SLERP per i quaternioni), applicare un filtro passa-basso (es. Savitzky-Golay) e poi differenziare numericamente per ricavare $\dot{\mathbf{q}}_{\text{ref}}(t)$, evitando di amplificare il rumore ad alta frequenza.

### 2.3 Cinque artefatti tipici di retargeting e strategie di correzione \{#23-五类典型重定向伪影与修复策略}

| Tipo di artefatto | Manifestazione tipica | Causa principale | Correzione ingegneristica |
| :--- | :--- | :--- | :--- |
| **Slittamento del piede (Foot Skating)** | Il piede d'appoggio tocca terra ma «pattina» sul piano orizzontale | Scala incoerente tra gamba umana e robotica, etichette di contatto assenti | Bloccare le coordinate orizzontali nel mondo durante la fase di appoggio (alzando i pesi o ancorando in post-elaborazione) e verificare la velocità tangenziale |
| **Galleggiamento o penetrazione** | I piedi restano sospesi di alcuni centimetri oppure la suola entra nel pavimento | Errore di scala verticale della radice o offset plantare trascurato | Calibrare l'altezza sul punto più basso della geometria di collisione invece che sull'origine della caviglia, aggiungendo $z_{\text{foot}} \ge 0$ in $\eqref{eq:ik-retargeting}$ |
| **Singolarità e ribaltamento articolare** | Scatto improvviso del braccio o rotazione di 180° a ginocchio/gomito quasi estesi | IK prossima a singolarità cinematica o uso di angoli di Eulero invece di $SO(3)$ | Aumentare $\lambda_{\text{vel}}$ e il damping di Levenberg-Marquardt, usare l'errore $\operatorname{Log}$ su $SO(3)$ e inizializzare a caldo dal fotogramma precedente (warm-start) |
| **Auto-collisione** | Mani che attraversano torace/addome, gamba in oscillazione che sfiora la gamba d'appoggio | Differenza negli ingombri di torso, pacco batterie o avambracci | Aggiungere nell'ottimizzazione una barriera di distanza minima tra capsule dei link critici; scartare le clip con compenetrazioni estreme |
| **Deriva di imbardata (Yaw Drift)** | Dopo più giri su sé stessi l'orientamento diverge sensibilmente dal riferimento | Errore accumulato da stima monoculare o peso ridotto sull'orientamento della radice | Aumentare il peso `rot` sul bacino e trasformare osservazioni e riferimenti nel **sistema orizzontale locale allineato all'imbardata (yaw-aligned frame)** |

---

## 3. Meccanismi chiave dell'addestramento RL di tracking e trappole ricorrenti \{#rl-tracking}

### 3.1 Inizializzazione allo stato di riferimento (RSI) e regola ferrea contro la «finta rialzata» \{#31-参考状态初始化rsi与假起身避坑铁律}

Se ogni episodio partisse sempre dal fotogramma 0 in posizione eretta statica, la politica si bloccherebbe ripetutamente nella prima metà della sequenza senza esplorare mai le fasi finali più dinamiche. L'**inizializzazione allo stato di riferimento (RSI)** campiona a ogni `reset` un istante $t_0$ lungo la traiettoria (in modo uniforme oppure pesato per tasso di fallimento sui fotogrammi difficili), inizializzando direttamente `qpos / qvel` a $\mathbf{q}_{\text{ref}}(t_0), \dot{\mathbf{q}}_{\text{ref}}(t_0)$ e moltiplicando l'efficienza di apprendimento su sequenze lunghe.

:::danger[Regola ferrea di valutazione: attenzione al «teletrasporto RSI da finta rialzata»!]
Come documentato nel [capitolo 3 di Unitree G1: esperienza AMP](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (attualmente in cinese), molte configurazioni di apprendimento per imitazione mantengono in modalità `play` i parametri `delay_reset_env_ratio = 1.0` e `max_delay_steps = 250` (circa `5 s`). Dopo 5 secondi a terra, il robot subisce un **reset forzato** e viene **teletrasportato** dall'RSI su un fotogramma eretto della traiettoria di riferimento, apparendo nei video sottocampionati come se si fosse rialzato da solo. **In fase di accettazione occorre disattivare il reset ritardato (es. `max_delay_steps = 1e7`), registrare in continuo `root_z(t)` e il contatore `done/reset`, e azzerare sempre buffer delle azioni precedenti, fase e stati nascosti LSTM al reset.**
:::

### 3.2 Terminazione anticipata (Early Termination) \{#32-提前终止early-termination}

Quando link non plantari (torso, bacino, cosce) toccano illegalmente il suolo, quando bacino o punti chiave deviano dal riferimento oltre la soglia (es. errore di posizione `> 0.25–0.5 m` o eccessivo scostamento d'assetto), oppure in presenza di instabilità numeriche (`nan_state`, controllato nativamente negli ambienti MicroDuck), l'episodio termina immediatamente come `terminated` (senza bootstrapping del valore), evitando di sprecare campioni in stati inutili «a terra che si dimenano». La scadenza naturale del tempo limite deve invece restituire `truncated`, preservando il bootstrapping del Critic.

### 3.3 Ricompense gaussiane gerarchiche di tracking \{#33-分层高斯跟踪奖励}

Errori su angoli articolari, velocità articolari, posizioni dei punti chiave, orientamenti e stato della radice vengono mappati in termini gaussiani limitati, combinati con la regolarizzazione dinamica e d'azione $\mathcal{R}_{\text{reg}}$ (`action_rate`, `dof_acc`, coppia al quadrato, slittamento del piede e auto-collisioni):

$$
\begin{equation}\label{eq:tracking-reward}
r_{\text{track}} =
  w_q \exp\!\bigl(-\alpha_q \|\mathbf{q} - \mathbf{q}_{\text{ref}}\|^2\bigr)
  + w_{\dot{q}} \exp\!\bigl(-\alpha_{\dot{q}} \|\dot{\mathbf{q}} - \dot{\mathbf{q}}_{\text{ref}}\|^2\bigr)
  + w_{\text{ee}} \exp\!\bigl(-\alpha_{\text{ee}} \|\mathbf{p}_{\text{ee}} - \mathbf{p}_{\text{ee,ref}}\|^2\bigr)
  + w_{\text{rot}} \exp\!\bigl(-\alpha_{\text{rot}} \|\operatorname{Log}(\mathbf{R}_{\text{ref}}^\top \mathbf{R})\|^2\bigr)
  + w_{\text{root}} r_{\text{root}}
  - \mathcal{R}_{\text{reg}}
\end{equation}
$$

Nel progettare l'equazione $\eqref{eq:tracking-reward}$ contano due compromessi decisivi:

- **Combinazione additiva vs moltiplicativa**: la forma additiva fornisce gradienti indipendenti per ciascuna parte ed è adatta all'avvio a freddo; la forma moltiplicativa (come `standing_composite` / `posture_composite` in MicroDuck) blocca alla radice il reward hacking basato sul massimizzare un solo termine sacrificando il resto del corpo. In pratica si usa spesso una struttura gerarchica «additiva a nucleo largo come guida + moltiplicativa o a nucleo stretto per la rifinitura».
- **Sensibilità alla scala della larghezza di banda $\alpha$**: se $\alpha$ è troppo grande, anche errori moderati finiscono nella coda piatta dell'esponenziale (gradiente nullo); se $\alpha$ è troppo piccolo, l'inseguimento diventa lasco. Seguendo il principio di analisi dimensionale del [capitolo 1 di Unitree G1](/docs/practices/humanoid/unitree-g1/reward-and-training) (attualmente in cinese), occorre controllare nei log il contributo netto reale di ciascun termine dopo aver moltiplicato per peso e `dt`.

### 3.4 Osservazioni predittive di riferimento e rappresentazione in coordinate locali \{#34-前瞻参考观测与局部坐标系表达}

Oltre alla propriocezione istantanea (velocità angolare locale, gravità proiettata, posizioni/velocità articolari, azione precedente), l'Actor riceve **più fotogrammi futuri di riferimento** (es. pose relative e angoli articolari a `+0.02 s, +0.1 s, +0.2 s`) oppure una codifica di fase periodica $(\sin\phi, \cos\phi)$ (come la baseline Unitree G1 a 12-DoF con periodo `T = 0.8 s`), consentendo alla politica di anticipare il trasferimento di peso e il distacco del piede.

**Dettaglio essenziale**: tutte le posizioni e gli orientamenti dei punti chiave di riferimento devono essere espressi nel **sistema locale orizzontale ancorato al bacino attuale del robot** (rimuovendo $(x, y)$ assoluti e imbardata globale), altrimenti una politica appresa attorno all'origine non generalizzerà a posizioni e direzioni arbitrarie.

### 3.5 Distillazione Teacher-Student rispetto al discriminatore AMP \{#35-teacher-student-蒸馏与-amp-对比}

- **Teacher-Student (apprendimento privilegiato + DAgger / Behavioral Cloning)**: il Teacher o il Critic sfruttano inizialmente velocità lineare reale nel mondo, forze di contatto esatte, attrito e riferimenti privi di rumore per convergere rapidamente; poi tramite **DAgger** (interrogando il Teacher lungo la distribuzione effettiva delle traiettorie dello Student, così da evitare il covariate shift del BC offline) si distilla uno Student basato solo su propriocezione di bordo e comandi.
- **Tracking esplicito fotogramma per fotogramma vs discriminatore di stile AMP**: il tracking diretto tramite $\eqref{eq:tracking-reward}$ è ideale per replicare fedelmente sequenze specifiche; **AMP** fornisce invece un prior stilistico senza vincolo rigido sul timestamp (adatto alla camminata a velocità libera). Tuttavia, come verificato nel [capitolo 3 di Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (attualmente in cinese), se il dataset MoCap contiene una sola clip di rialzata, AMP potrebbe comunque non coprire posture multimodali come prono, supino o sul fianco.

---

## 4. Accoppiamento dinamico tra arti superiori e inferiori e tre architetture WBC \{#upper-lower-coupling}

Un robot umanoide non è «una coppia di bracci manipolatori montati indipendentemente su due gambe». Il movimento rapido delle braccia, il piegamento per raggiungere un oggetto o il trasporto di un carico disturbano l'equilibrio degli arti inferiori attraverso tre canali fisici:

1. **Spostamento statico e quasi-statico del CoM**: protendere entrambe le braccia o reggere un carico sposta il CoM complessivo in avanti, comprimendo il margine anteriore del poligono di supporto; persino su piattaforme compatte (come annotato in `microduck_velocity_env_cfg.py`, dove la testa da `280 g` rappresenta circa il `38%` della massa totale), l'oscillazione dei componenti superiori incide direttamente sulla stabilità del passo.
2. **Disturbo da momento angolare di reazione in beccheggio e rollio**: bracciate rapide o arresti bruschi del busto generano $\dot{L}_y, \dot{L}_x$ che traslano direttamente il CMP come disturbo interno (vedi [Equilibrio dinamico bipede: momento angolare centroidale e CMP](/docs/practices/humanoid/balance-control/placeholder#angular-momentum-cmp)).
3. **Coppia di reazione in imbardata ($\tau_z^{\text{react}} = -\dot{L}_z^{\text{upper}}$)**: lo slancio rapido di un singolo braccio imprime una coppia di imbardata opposta sul torso; se l'attrito torsionale sotto il piede d'appoggio è insufficiente o le gambe non compensano in controfase, compaiono slittamenti plantari e deriva di orientamento.

```mermaid
flowchart TB
    subgraph A1["Architettura A: Politica monolitica a corpo intero (Monolithic)"]
        MA["Rete RL unica"] --> MJ["Uscita congiunta 29-DoF: gambe + vita + braccia"]
    end
    subgraph A2["Architettura B: Arti superiori e inferiori disaccoppiati (Decoupled)"]
        DL["Politica inferiore di equilibrio/cammino (12-DoF)"]
        DU["IK / teleoperazione / PD arti superiori (17-DoF)"]
        DU -.->|"Spostamento CoM e momento angolare"| DL
    end
    subgraph A3["Architettura C: Latent WBC gerarchico (GR00T / SONIC)"]
        VLA["VLA / pianificatore superiore<br/>Token latenti d'azione a bassa frequenza"] --> DEC["Decoder a corpo intero inferiore (50 Hz)<br/>Coordina equilibrio e manipolazione su 29-DoF"]
    end
```

| Architettura | Esempio rappresentativo | Vantaggi | Limiti e ambito applicativo |
| :--- | :--- | :--- | :--- |
| **1. Politica monolitica (Monolithic WBC)** | Singola politica che emette direttamente tutti i 29-DoF | Sfrutta esplicitamente il momento angolare dell'intero corpo per compensare i disturbi, ottimizzando coerenza dinamica ed efficienza | Alta dimensionalità e costo di addestramento; aggiungere nuove abilità di manipolazione richiede spesso ri-addestramento congiunto |
| **2. Disaccoppiata (Decoupled)** | RL inferiore per la locomozione + IK / tracking traiettorie per le braccia | Forte modularità ingegneristica: il braccio si integra rapidamente con teleoperazione o MoveIt e si mette a punto separatamente | Tratta la dinamica superiore come disturbo non modellato; movimenti ampi o carichi pesanti richiedono di includere stato/carico dei giunti superiori nelle osservazioni e nella DR inferiore |
| **3. Latent WBC gerarchico** | **NVIDIA GR00T WBC / GEAR-SONIC** (vedi [capitolo 3 di Unitree G1](/docs/practices/humanoid/unitree-g1/whole-body-extensions#groot-wbc), attualmente in cinese) | Il VLA superiore decide «cosa fare» (token latenti a bassa frequenza), mentre il decoder pre-addestrato coordina a `50 Hz` il «come muovere» tutti i 29-DoF preservando l'equilibrio | Pre-addestramento e fine-tuning di VLA da ~3B parametri richiedono cluster multi-GPU (4–64+ GPU); una workstation singola è adatta a validazione MuJoCo, deployment C++20 + TensorRT / ONNX Runtime + SDK2 e debug client |

Per il confronto dei confini tra matrice di presa a catena chiusa bimanuale, controllo continuo degli arti superiori (come Figure Helix `35-DoF`) e loco-manipolazione bipede a corpo intero (`GR00T N1.7 + GEAR-SONIC`), consulta il [Capitolo 15 VLA: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero](/docs/foundations/vla/bimanual-and-loco-manipulation); per l'analisi dei principi, la formalizzazione e il confronto multidimensionale dei quattro filoni di controllo generalista a corpo intero **HOVER, ExBody2, ASAP e SONIC / GEAR-SONIC**, consulta [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico](/docs/practices/humanoid/motion-tracking/wbc-foundation-models); per l'evoluzione di **OmniH2O, TWIST/TWIST2, AMO, CLONE e HDMI** dagli studi di motion capture agli anelli chiusi portatili VR/MR con visione attiva fino all'interazione uomo-oggetto (HOI) da video umani monoculari senza teleoperazione, consulta [Frontiere della teleoperazione umanoide a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi); per il parkour percettivo ad alta agilità in profondità (**Extreme Parkour**, **Robot / Humanoid Parkour Learning**, **PHP**), il tracking ad alta dinamica fisicamente adattivo (**KungfuBot / PBHC**) e l'interazione uomo-robot cedevole sicura tramite impedenza elastica degli arti superiori (**GentleHumanoid**), consulta [Frontiere del parkour percettivo per robot su gambe/umanoidi e interazione cedevole degli arti superiori](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance).

---

## 5. Calibrazione residua Sim2Real e confini fisici \{#residual-sim2real}

Anche quando la ricompensa di tracking in Isaac Gym / Isaac Lab / mjlab raggiunge valori molto elevati, sull'hardware reale compaiono spesso sfasamenti o oscillazioni ad alta frequenza dovuti a **latenza degli attuatori, smorzamento degli ingranaggi, attrito di Coulomb / Stribeck, gioco meccanico (backlash), saturazione di tensione/coppia e disallineamento dei sensori**.

### 5.1 Sovrapposizione residua nello spazio d'azione (Zero Residual = Baseline) \{#51-动作空间残差叠加zero-residual--baseline}

Aggiungere sopra una politica di tracking base (o sopra una traiettoria di riferimento / controllore classico) una piccola politica residua limitata $\pi_{\text{res}}$ è un paradigma molto efficace per contenere il rischio Sim2Real e il numero di campioni necessari:

$$
\begin{equation}\label{eq:residual-action}
\mathbf{q}_t^{\text{cmd}} = \operatorname{clip}\!\Bigl(
  \mathbf{q}_t^{\text{base}} + \mathbf{s}_{\text{res}} \odot \pi_{\text{res}}(\mathbf{o}_t),\;
  \mathbf{q}_{\min},\;
  \mathbf{q}_{\max}
\Bigr)
\end{equation}
$$

Nell'equazione $\eqref{eq:residual-action}$, $\mathbf{q}_t^{\text{base}}$ è il target articolare prodotto dalla politica baseline o dal riferimento, $\pi_{\text{res}}(\mathbf{o}_t) \in [-1, 1]^n$ è l'uscita della rete residua e $\mathbf{s}_{\text{res}}$ è il vettore dei limiti di ampiezza residua per singolo giunto ($\odot$ indica il prodotto elemento per elemento).

> **Confronto interno su scala ridotta (quadrupede)**: il [capitolo 4 di Petoi Quaddle: introduzione a Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese) dimostra con la medesima struttura il vantaggio di «residuo nullo = baseline»: la legge è $q_t^{\text{desired}} = \operatorname{clip}(q_t^{\text{reference}} + 0.12\, a_t, -1.2, 1.2)$, abbinata a un limite sul tasso di variazione di `8 rad/s` e a un tetto di coppia di `±0.245 N·m`. Trasferendo lo schema a un umanoide a 20–30+ DoF occorre allo stesso modo limitare rigorosamente $\mathbf{s}_{\text{res}}$ e il tasso di variazione dell'azione, impedendo che una rete residua instabile saturi all'istante i limiti hardware.

### 5.2 Identificazione dei parametri fisici chiave e confini di validazione \{#52-关键物理参数辨识与验证边界}

| Oggetto di identificazione / calibrazione | Disallineamento tipico | Implementazioni confrontabili nel repository |
| :--- | :--- | :--- |
| **Latenza di comunicazione e attuazione** | Ritardi di bus/firmware che causano sfasamento e instabilità poco smorzata | Flamingo `DelayedPDActuatorCfg` (`0–20 ms`); MicroDuck con ritardo IMU `0–1` passi e `joint_vel` `1` passo |
| **Modello di smorzamento e attrito** | Trascurare attrito statico/viscoso rende i movimenti simulati troppo «scattanti» | Attuatori BAM MicroDuck e `FrictionDRBamActuator` (budget di attrito e inerzia rotorica `dr.joint_armature` randomizzati in `[0.9, 1.1]`) |
| **Guadagni PD e scale non uniformi** | Assumere un `action_scale` costante per tutti i giunti (es. `0.25`) | Verificare `kp / kd / effort_limit` reali (es. G1 12-DoF: anca `100/2`, ginocchio `150/4`, caviglia `40/2`; sul 29-DoF verificare giunto per giunto) |
| **CoM e disallineamento dei sensori** | Eccentricità reale di cavi/batteria ed errore di montaggio IMU | MicroDuck con disallineamento IMU casuale `±6°`, offset encoder `±0.015 rad`, CoM torso `±15 mm` |

:::note[Dichiarazione di trasparenza: confini della calibrazione su hardware reale]
I parametri di ritardo, smorzamento e attrito sopra descritti devono essere identificati a partire da **risposte al gradino, sweep in frequenza o log sicuri su banco prova (testbench) dell'hardware reale**. Questo capitolo fornisce esclusivamente formulazione matematica, procedura ingegneristica di calibrazione e riferimenti alle configurazioni di simulazione nel repository; **non include e non fabbrica curve di errore o tassi di successo di tracking su robot umanoidi reali non misurati**.
:::

---

## 6. Checklist pre-lancio Sim2Sim e percorsi pratici nel repository \{#practice}

Prima di esportare un file ONNX dall'ambiente di addestramento verso MuJoCo Sim2Sim o verso il robot reale, verifica uno per uno i 7 punti di controllo seguenti (per la risoluzione dei problemi tra motori fisici consulta la [guida pratica alla verifica Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder)):

- [ ] **Mappatura per nome di giunti e attuatori**: vietato fissare gli indici a mano; costruire esplicitamente la mappa `policy_idx ↔ joint_id ↔ actuator_id` (prevenendo scambi d'ordine DFS / BFS).
- [ ] **Contratto di osservazione e segni dei sistemi di riferimento**: verificare l'ordine dei quaternioni `wxyz / xyzw`, la velocità angolare locale, la gravità proiettata in posizione eretta `[0, 0, -1]`, la trasformazione dei riferimenti nel sistema orizzontale locale e integrare in ONNX le statistiche di `EmpiricalNormalization` / `VecNormalize`.
- [ ] **Verifica del contratto numerico per singolo frame**: su un batch di osservazioni di prova fisso, verificare `max |a_torch - a_onnx| < 1e-5` (riferimento Unitree G1 LSTM ONNX stateless: `max_err = 1.19e-6`, `127 KB`).
- [ ] **Allineamento completo di frequenza di controllo e parametri PD**: confermare passo fisico, `decimation` (es. `50 Hz`), `kp / kd`, `action_scale` non uniforme e limiti di coppia `ctrlrange`.
- [ ] **Integrità del reset e protezione dal falso recupero**: al reset azzerare `last_action`, contatore di fase e stati nascosti LSTM `h / c`, invocare `mj_forward` prima di costruire il primo vettore di osservazione; disattivare il reset ritardato nei test di rialzata e spinta limite.
- [ ] **Guardrail di sicurezza e gestione anomalie**: attivare intercettazione `nan_state`, arresto software su inclinazione/velocità/saturazione di coppia e watchdog di timeout DDS.
- [ ] **Regressione multi-comando e spinte direzionali separate**: coprire marcia avanti/indietro/laterale/rotazione sul posto/stazionarietà e spinte sui piani sagittale e coronale (nel repository è disponibile la verifica automatica `npm run check:simulation`).

### Ingressi pratici diretti nel repository \{#仓库内可直接延伸的实战入口}

- **Fondamenti del WBC generalista e allineamento fisico**: [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico: HOVER, ExBody2, ASAP e GEAR-SONIC](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) (distillazione con mascheramento dei comandi multi-modalità, disaccoppiamento punti chiave/velocità, allineamento con azione delta lato simulatore e spazio unificato di token FSQ)
- **Teleoperazione a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video**: [Frontiere della teleoperazione umanoide a corpo intero, correzione ad anello chiuso e apprendimento dell'interazione da video: OmniH2O, TWIST/TWIST2, AMO, CLONE e HDMI](/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi) (evoluzione da studio MoCap ad anello chiuso portatile VR/MR con visione attiva fino a HOI da video umano monoculare senza teleoperazione, matrice di selezione e checklist dei guasti di deriva/instabilità)
- **Parkour percettivo e interazione cedevole degli arti superiori**: [Frontiere del parkour percettivo per robot su gambe/umanoidi e interazione cedevole degli arti superiori: Extreme Parkour, PHP, GentleHumanoid e KungfuBot/PBHC](/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance) (parkour visivo in profondità con elevazione privilegiata e penetrazione morbida, concatenazione con motion matching, tracking ad alta dinamica fisicamente adattivo e interazione sicura cedevole con impedenza elastica spalla-gomito-polso)
- **Tracking semplificato con fase periodica** (attualmente in cinese): [Panoramica locomozione Unitree G1](/docs/practices/humanoid/unitree-g1/) (12-DoF, osservazioni 47-D + codifica di fase `T = 0.8 s` + deployment LSTM ONNX stateless) · [Analisi delle ricompense](/docs/practices/humanoid/unitree-g1/reward-and-training) · [AMP / Get-Up / GR00T WBC](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **Curriculum senza motion capture** (attualmente in cinese): [Curriculum in 12 passi di salto dell'ostacolo MicroDuck](/docs/practices/humanoid/microduck-rl/wall-curriculum) (catena corsa-salto-capovolta oltre un muretto da `5 cm`, con perdita di simmetria `PPOWithSymmetry` e curriculum inverso midroll per superare la buca di potenziale supina a 180°–220°)
- **Confronto con equilibrio dinamico e controllo residuo**: [Equilibrio dinamico bipede e controllo anti-disturbo](/docs/practices/humanoid/balance-control/placeholder) · [Petoi Quaddle: introduzione a Residual PPO](/docs/practices/quadruped/quaddle-mujoco/residual-ppo) (attualmente in cinese)
- **Toolchain di validazione tra simulatori**: [Esportazione ONNX di Flamingo e MuJoCo Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese) · [Guida pratica alla verifica Sim2Sim](/docs/practices/quadruped/sim2sim/placeholder)
- **Frontiere superiori di manipolazione bimanuale e a corpo intero**: [Capitolo 15 VLA: Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero (ALOHA / Helix / DexVLA)](/docs/foundations/vla/bimanual-and-loco-manipulation) · [Capitolo 16 VLA: Trasferimento da video umani in prima persona e dati reali su larghissima scala (EgoHumanoid / AgiBot World)](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- **Prova interattiva nel browser**: apri il [laboratorio di simulazione online](/simulation) e premi `P` su **Unitree G1 / H1 / H1-2 / MicroDuck** per provare dal vivo il recupero dalle spinte ad anello chiuso.
