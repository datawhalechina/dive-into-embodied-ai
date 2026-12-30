---
title: "Modelli fondazionali VLA e VLN in streaming per la navigazione incarnata: NaVILA, Uni-NaVid, StreamVLN e InternVLA-N1"
sidebar_label: "Frontiere modelli fondazionali VLN"
sidebar_position: 5
displayed_sidebar: practicesMobileManipulationSidebar
description: "Analisi sistematica di quattro architetture di frontiera per la navigazione incarnata — NaVILA, Uni-NaVid, StreamVLN e InternVLA-N1 (DualVLN): evoluzione in tre generazioni, autori verificati e separazione tra licenze di codice/dati/modelli, formule concettuali per la complessità di contesto e cache KV, matrice di compromesso ingegneristico tra SLAM/Nav2 classico, frontiere topologiche semantiche e modelli fondazionali VLN, modalità di guasto a lungo orizzonte e fallback deterministico di sicurezza."
---

# Modelli fondazionali VLA e VLN in streaming per la navigazione incarnata: NaVILA, Uni-NaVid, StreamVLN e InternVLA-N1

In [Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) abbiamo costruito il percorso portante dai benchmark discreti vs continui e dalle equazioni delle metriche fino alle mappe topologiche semantiche 3D / grafi di scena e all'orchestrazione RUA a lungo orizzonte; in [Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) abbiamo analizzato l'albero delle coordinate `tf2`, la matematica dell'inflazione della costmap e i meccanismi di recupero di `BehaviorTree.CPP` nello stack di navigazione geometrico classico. Tuttavia, quando un robot entra realmente in ambienti interni sconosciuti con layout in continua evoluzione, privi di mappe a nuvola di punti pre-scansionate, dovendo gestire contemporaneamente istruzioni in linguaggio naturale e pedoni dinamici, i paradigmi di navigazione tradizionali raggiungono rapidamente nuovi limiti ingegneristici.

Questa guida si concentra sui quattro lavori più rappresentativi tra il 2024 e il 2026 nell'ambito dei modelli fondazionali per la navigazione incarnata — **NaVILA**, **Uni-NaVid**, **StreamVLN** e **InternVLA-N1 / DualVLN** — offrendo un riferimento approfondito per la selezione architetturale e l'integrazione di sistema lungo il percorso «**motivazioni del cambio di paradigma → evoluzione in tre generazioni → analisi verificata dei quattro lavori rappresentativi → matrice di compromesso ingegneristico → modalità di guasto a lungo orizzonte e fallback deterministico di sicurezza → fonti e limiti di verifica**».

:::note[Criterio delle evidenze e linea rossa anti-fabbricazione]
- **Solo metadati verificati da fonti primarie, zero punteggi inventati**: titoli, elenchi completi degli autori, identificativi arXiv, sedi di pubblicazione, istituzioni, repository GitHub ufficiali e licenze open-source dei quattro articoli citati sono stati verificati direttamente sulle fonti primarie; **non vengono riportati, aggregati né fabbricati punteggi numerici cross-protocollo o non riprodotti in questo repository per SR / SPL / NE / latenza end-to-end / occupazione di VRAM**.
- **Separazione rigorosa delle licenze**: la licenza open-source del repository di codice non si estende automaticamente ai pesi del modello né ai dataset di addestramento. Nel testo vengono distinti separatamente i termini verificati di codice, pesi e dipendenze da dataset a monte per ciascun lavoro; prima di qualsiasi deployment commerciale è indispensabile verificare direttamente i file `LICENSE` aggiornati e le clausole a monte.
- **Dichiarazione sulle formule didattiche concettuali**: le equazioni numerate nei §3.3, §3.4 e §5 (equazioni $\eqref{eq:vln-fm-naive-kv}$–$\eqref{eq:vln-fm-dual-rate}$) illustrano la **complessità asintotica e l'intuizione ingegneristica** relative a lunghezza del contesto, crescita della cache KV e finestra di obsolescenza asincrona nei sistemi doppi; non rappresentano l'implementazione tensoriale strato per strato di specifici pesi open-source né curve hardware misurate.
:::

## 1. Perché passare dalla mappatura offline ai modelli fondazionali VLN in streaming e a doppio sistema \{#why-streaming-and-dual-system}

La pipeline classica **SLAM + Nav2** e l'approccio delle **frontiere topologiche semantiche** restano la base ingegneristica più affidabile e verificabile negli scenari strutturati, ma davanti al mondo aperto e al deployment cross-embodiment mostrano quattro colli di bottiglia strutturali:

1. **Costo di manutenzione della mappatura offline in ambienti che cambiano spesso**: in uffici, centri commerciali, laboratori o abitazioni, mobili spostati, carrelli temporanei, porte chiuse e riflessi su vetri rendono rapidamente obsolete le mappe statiche `.pgm/.yaml` salvate in anticipo; ogni cambio di ambiente richiede una nuova scansione, rietichettatura semantica e riparazione dei loop closure, ostacolando l'operatività zero-shot immediata.
2. **Accoppiamento fragile della catena di calibrazione multi-sensore**: dipendere dalla calibrazione congiunta LiDAR + RGB-D + odometria su ruote + IMU e da una sincronizzazione temporale rigorosa (si veda [Sandbox per sincronizzazione temporale dei sensori e verifica della proiezione estrinseca](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)) garantisce un'elevata precisione geometrica, ma lievi derive degli estrinseci, buchi di profondità o penetrazioni su superfici trasparenti vengono amplificati a cascata lungo la catena di mappatura e proiezione delle mappe di valore.
3. **Specialisti mono-compito e frammentazione delle interfacce semantiche**: mantenere quattro pipeline separate per istruzioni R2R, ricerca oggetti ObjectNav, EQA (Embodied Question Answering) e inseguimento di persone moltiplica i costi di addestramento e manutenzione e impedisce di commutare senza soluzione di continuità tra richieste composte nello stesso episodio.
4. **Conflitto di cadenza tra «pensiero lento» dei grandi modelli e «evitamento rapido» nel controllo fisico**: i primi modelli Video-LLM / VLA end-to-end per la navigazione accodavano direttamente i fotogrammi storici in un contesto in continua espansione, emettendo un'azione di basso livello a ogni passo. Da un lato, all'allungarsi della navigazione i token visivi e la cache KV crescono senza limite degradando i tempi di inferenza; dall'altro, su robot su gambe, umanoidi o in mezzo alla folla, attendere il completamento del forward pass del modello grande prima di emettere il passo successivo provoca facilmente perdita di equilibrio nell'andatura, traiettorie spezzettate e ritardo nell'evitamento di ostacoli dinamici.

Attorno a queste tensioni, il baricentro della ricerca si è spostato dal «**far memorizzare al robot la mappa in anticipo**» all'«**utilizzare modelli fondazionali generalizzabili guidati da flussi video per gestire semantica aperta e memoria a lungo orizzonte, proteggendo al contempo esecuzione in tempo reale e sicurezza fisica tramite compressione del contesto o disaccoppiamento a doppio sistema**».

## 2. Panoramica dell'evoluzione in tre generazioni delle architetture di navigazione incarnata \{#architecture-evolution}

Il diagramma seguente ricostruisce la traiettoria evolutiva in tre generazioni — dalla mappatura e navigazione geometrica classica, ai grafi di scena semantici ed esplorazione di frontiera, fino ai nuovi modelli fondazionali VLN in streaming, unificati o a doppio sistema — evidenziando i colli di bottiglia affrontati da ciascuno dei quattro lavori esaminati:

```mermaid
flowchart TB
    subgraph G1["Prima generazione: stack classico di mappatura geometrica e navigazione"]
        S1["LiDAR / RGB-D / IMU + Odometria<br/>SLAM Toolbox · AMCL · Costmap 2D · Nav2"]
        S1_NOTE["Punti di forza: determinismo, alta precisione geometrica, auditabilità<br/>Limiti: dipende da mappe pre-costruite e geometria a insieme chiuso, privo di semantica aperta"]
        S1 --- S1_NOTE
    end

    subgraph G2["Seconda generazione: grafi di scena semantici 3D ed esplorazione semantica di frontiera"]
        S2A["Grafi di scena semantici 3D gerarchici<br/>Hydra · ConceptGraphs · HOV-SG · SayPlan"]
        S2B["Frontiera semantica online / diffusione visiva<br/>VLFM · NoMaD"]
        S2_NOTE["Punti di forza: query a vocabolario aperto e ripianificazione topologica<br/>Limiti: dipende ancora da proiezione profondità/posa, oppure manca di multi-compito unificato e reattività continua"]
        S2A --- S2_NOTE
        S2B --- S2_NOTE
    end

    subgraph G3["Terza generazione: modelli fondazionali VLN (senza mappa / streaming / doppio sistema)"]
        M1["NaVILA (RSS 2025)<br/>Istruzioni spaziali intermedie in linguaggio + disaccoppiamento con controllo RL di basso livello"]
        M2["Uni-NaVid (RSS 2025)<br/>Solo RGB monoculare + fusione online dei token visivi multi-compito"]
        M3["StreamVLN (ICRA 2026)<br/>Contesto ibrido SlowFast + pruning 3D basato su voxel + cache KV a finestra scorrevole"]
        M4["InternVLA-N1 / DualVLN (ICLR 2026)<br/>System 2 grounding visivo lento + System 1 traiettoria continua a diffusione rapida"]
    end

    SAFE["Guscio deterministico perimetrale di sicurezza (trasversale alle generazioni)<br/>Gate età fotogramma/localizzazione · Riflesso locale/CBF-QP · Guardia anti-ciclo · E-stop esente da throttling / STO"]

    G1 -->|"Innesto di semantica aperta e topologia di scena"| G2
    G2 -->|"Eliminazione mappa offline · rappresentazione unificata da flusso video"| M2
    G2 -->|"Disaccoppiamento dinamico per robot su gambe"| M1
    M2 -->|"Memoria in streaming limitata e riuso KV"| M3
    M1 -->|"Doppio sistema esplicito pixel + feature latenti"| M4
    M3 -->|"Unione di contesto a lungo orizzonte ed esecuzione rapida asincrona"| M4
    SAFE -.->|"Barriera fail-closed di salvaguardia"| G1
    SAFE -.->|"Barriera fail-closed di salvaguardia"| G2
    SAFE -.->|"Barriera fail-closed di salvaguardia"| G3
```

Prima di entrare nei dettagli dei singoli modelli, la tabella riepilogativa seguente confronta i metadati verificati per chiarire **ruolo architetturale e stratificazione delle licenze** dei quattro lavori rappresentativi:

| Lavoro rappresentativo | Articolo e sede di pubblicazione | Istituzioni | Repository ufficiale | Meccanismo chiave | Licenza del repository di codice | Note sulle licenze di pesi / dati |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NaVILA** | [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) · RSS 2025 | UC San Diego, USC, NVIDIA | [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) | VLA di alto livello con istruzioni spaziali intermedie in linguaggio + controllo RL dell'andatura di basso livello | **`Apache-2.0`** | Dorsale della famiglia VILA / Llama 3; il training combina dataset esterni e script per estrazione fotogrammi da YouTube, con termini a monte da verificare separatamente prima di usi commerciali |
| **Uni-NaVid** | [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) · RSS 2025 | Università di Pechino, Galbot, BAAI | [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) | Solo RGB monoculare con fusione online dei token visivi per unificare quattro compiti di navigazione | **`MIT`** | Il repository segnala la riscrittura di parte del codice per evitare vincoli di licenza e l'esclusione di L3MVN; i pesi su HF riportano il tag `llama2` (famiglia Vicuna / Llama 2); articolo `CC BY 4.0`, pagina progetto `CC BY-SA 4.0` |
| **StreamVLN** | [arXiv:2507.05240](https://arxiv.org/abs/2507.05240) · ICRA 2026 | Shanghai AI Lab, HKU, ZJU, SJTU | [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) | Contesto ibrido SlowFast + pruning 3D dei token su voxel senza riaddestramento + riuso KV a finestra scorrevole | **`CC BY-NC-SA 4.0`** | Sia i pesi sia il dataset di traiettorie su HF `cywan/StreamVLN-Trajectory-Data` (accesso controllato) riportano **`CC BY-NC-SA 4.0`**, riservato alla sola ricerca accademica non commerciale |
| **InternVLA-N1 / DualVLN** | [arXiv:2512.08186](https://arxiv.org/abs/2512.08186) · ICLR 2026 | Shanghai AI Lab, HKU, ZJU, Università Tsinghua | [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) | Disaccoppiamento a doppio sistema: System 2 VLM lento predice pixel + obiettivi latenti, System 1 DiT rapido genera traiettorie continue | **`MIT`** (codice piattaforma) | **I pesi del modello `InternVLA-N1` e il dataset `InternData-N1` riportano entrambi `CC BY-NC-SA 4.0`**, nettamente separati dalla licenza del codice piattaforma |

> **Avvertenza sulle licenze per adozione aziendale**: attenzione alla distinzione **licenza del codice ≠ licenza di pesi e dati**. Ad esempio, il codice della piattaforma `InternNav` adotta la permissiva licenza `MIT`, ma gli asset centrali `InternVLA-N1` (pesi) e `InternData-N1` (dataset) sono rilasciati sotto `CC BY-NC-SA 4.0` non commerciale; analogamente `NaVILA` e `Uni-NaVid`, pur avendo codice rispettivamente `Apache-2.0` e `MIT`, ereditano nei pesi pubblici e negli insiemi di addestramento i vincoli a monte di Llama 3 / Llama 2 e Matterport3D. Qualsiasi progetto commerciale richiede un audit legale autonomo preventivo.

## 3. Analisi approfondita dei quattro modelli fondazionali rappresentativi \{#foundation-models-deep-dive}

### 3.1 NaVILA: VLA di alto livello per robot su gambe disaccoppiato dal controllo motorio RL di basso livello \{#navila}

- **Articolo e sede**: *NaVILA: Legged Robot Vision-Language-Action Model for Navigation* ([arXiv:2412.04453](https://arxiv.org/abs/2412.04453), **RSS 2025**).
- **Elenco verificato degli autori**: An-Chieh Cheng, Yandong Ji, Zhaojing Yang, Zaitian Gongye, Xueyan Zou, Jan Kautz, Erdem Bıyık, Hongxu Yin, Sifei Liu, Xiaolong Wang (UC San Diego, University of Southern California, NVIDIA).
- **Repository ufficiale**: [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) (`LICENSE` nella root: **`Apache-2.0`**; la pipeline di addestramento utilizza dataset esterni tra cui R2R, RxR, EnvDrop, ScanQA e dati di instruction tuning video/immagine generici; per i video di tour su YouTube vengono forniti solo gli ID e gli script di estrazione frame, senza ridistribuire i video originali).

**Intuizione centrale e architettura disaccoppiata a due livelli**: su piattaforme su gambe ad alto rischio dinamico come quadrupedi e umanoidi, forzare un VLM a bassa frequenza a regredire direttamente posizioni o coppie articolari ad alta frequenza manca dei necessari prior dinamici e trasforma il jitter di inferenza in cadute immediate su scale, gradini o superfici scivolose. Il contributo chiave di **NaVILA** consiste nell'introdurre un'**interfaccia di azione spaziale intermedia espressa in linguaggio naturale**, separando il sistema in due livelli:

1. **Livello di pianificazione VLA ad alto livello** (costruito sulla famiglia VILA / Llama 3, con checkpoint come `navila-llama3-8b` nel repository): riceve il flusso video egocentrico di bordo e l'istruzione di navigazione in linguaggio naturale, senza emettere angoli articolari né dipendere da una mappa globale pre-costruita, generando invece azioni linguistiche intermedie con contenuto spaziale quantitativo (ad esempio «avanza di 75 cm» o comandi specifici di rotazione).
2. **Livello di controllo visuomotorio RL di basso livello**: una politica di andatura addestrata tramite apprendimento per rinforzo in simulazione (come NVIDIA Isaac Lab con relativo ambiente `NaVILA-Bench`) interpreta in tempo reale il comando intermedio combinandolo con propriocezione e geometria locale del terreno per garantire equilibrio, evitamento ostacoli e appoggio dei piedi. L'articolo valida questo schema a due livelli sia in simulazione sia su diverse piattaforme reali su gambe (inclusi Unitree Go2, H1, G1 e Booster T1).

**Spunti ingegneristici e limiti**:
- Questa impostazione è direttamente coerente con il [Modulo SmolVLA di Petoi Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) (Skill Token discreti a bassa frequenza + andatura CPG a lookup table a `50 Hz`) e con le [Frontiere del controllo generalista a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/wbc-foundation-models): **isolare protezione anticaduta e adattamento al terreno nello strato inferiore ad alta frequenza, lasciando allo strato superiore il ragionamento semantico tra stanze**.
- **Limite ingegneristico**: i comandi testuali intermedi costituiscono di fatto sotto-segmenti discreti/a bassa frequenza quasi in anello aperto («avanza di 75 cm e poi rivaluta»); se un pedone dinamico irrompe improvvisamente a distanza ravvicinata durante l'esecuzione di un singolo passo testuale, il VLA di alto livello non può curvare in modo continuo la traiettoria a metà comando e deve affidarsi al monitoraggio locale di velocità/ostacoli o alla prelazione/interruzione dal livello superiore (`abort/preempt`).

### 3.2 Uni-NaVid: fusione online dei token visivi per unificare compiti multipli di navigazione \{#uni-navid}

- **Articolo e sede**: *Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks* ([arXiv:2412.06224](https://arxiv.org/abs/2412.06224), **RSS 2025**).
- **Elenco verificato degli autori**: Jiazhao Zhang, Kunyu Wang, Shaoan Wang, Minghan Li, Haoran Liu, Songlin Wei, Zhongyuan Wang, Zhizheng Zhang, He Wang (Università di Pechino, Galbot, Beijing Academy of Artificial Intelligence — BAAI).
- **Repository ufficiale**: [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) (`LICENSE` nella root: **`MIT`**; il README specifica che il codice deriva da LLaMA-VID e NaVid, che la versione open-source riscrive alcune funzioni per aggirare specifiche restrizioni di licenza e che L3MVN non viene utilizzato nell'imitation learning per ObjectNav per motivi di licenza). Sul versante pesi, il repository Hugging Face `Jzzhang/Uni-NaVid` riporta il tag `llama2` (famiglia Vicuna / Llama 2); l'articolo è sotto `CC BY 4.0`, la pagina del progetto sotto `CC BY-SA 4.0`.

**Intuizione centrale e meccanismo unificato**: ereditando dal predecessore NaVid (RSS 2024) l'impostazione a flusso video RGB monoculare «**senza mappa, senza profondità, senza odometria, senza waypoint predefiniti**», **Uni-NaVid** supera ulteriormente la frammentazione tra compiti di navigazione:

1. **Contratto I/O unificato per quattro compiti**: allineando osservazioni in ingresso e formato di azioni/risposte in uscita, un unico modello VLA video supporta simultaneamente **VLN** (inseguimento di istruzioni), **ObjectNav** (ricerca di categorie di oggetti), **EQA** (domande e risposte incarnate) e **Human Following** (inseguimento dinamico di persone), sfruttando l'addestramento multi-compito misto per ottenere sinergie trasversali (l'abstract dell'articolo riporta un totale di 3,6 milioni di campioni di addestramento di navigazione raccolti sui diversi sotto-compiti).
2. **Fusione online dei token visivi ispirata al modello di memoria di Atkinson-Shiffrin**: accodare illimitatamente tutti i patch visivi di ogni fotogramma nel contesto LLM farebbe esplodere calcolo e VRAM al crescere dei passi. Uni-NaVid mantiene dinamicamente i token visivi storici su tre livelli:
   - **Token visivi del fotogramma corrente**: conservano dettagli fini ad alta risoluzione a supporto dell'evitamento ostacoli immediato, conferma dei riferimenti e decisione di arresto;
   - **Token di memoria a breve termine**: applicano il grid pooling ai fotogrammi recenti per comprimere la ridondanza spaziale preservando la continuità locale del moto;
   - **Token di memoria a lungo termine**: fondono i fotogrammi più remoti in base alla similarità delle feature, conservando entro una dimensione controllata gli indizi semantici globali delle aree già visitate.
3. **Predizione multi-passo delle azioni future**: supporta la predizione simultanea di una sequenza di azioni future per attenuare blocchi e scatti nell'esecuzione su robot reale.

**Spunti ingegneristici e limiti**:
- **La soglia di deployment con sola RGB monoculare è molto bassa**, risultando particolarmente indicata per piattaforme leggere con vincoli di calcolo e sensori o difficili da equipaggiare/calibrare con LiDAR costosi; l'unificazione multi-compito abilita inoltre interazioni composite a lungo orizzonte del tipo «cerca, rispondi e poi segui».
- **Limite ingegneristico**: l'assenza di profondità metrica esplicita rende il sistema più soggetto a errori di valutazione delle distanze o overshoot all'arresto davanti a pareti bianche uniformi, specchi, illuminazione molto scarsa e forte ambiguità di scala; inoltre, la fusione basata sulla sola similarità visiva può accorpare erroneamente angoli visivamente simili di piani diversi o corridoi simmetrici, innescando una **deriva semantica** (*aliasing*) sul lungo orizzonte.

### 3.3 StreamVLN: contesto ibrido SlowFast e inferenza in streaming con cache KV a finestra scorrevole \{#streamvln}

- **Articolo e sede**: *StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling* ([arXiv:2507.05240](https://arxiv.org/abs/2507.05240), **ICRA 2026**).
- **Elenco verificato degli autori**: Meng Wei, Chenyang Wan, Xiqian Yu, Tai Wang, Yuqiang Yang, Xiaohan Mao, Chenming Zhu, Wenzhe Cai, Hanqing Wang, Yilun Chen, Xihui Liu, Jiangmiao Pang (Shanghai AI Laboratory, The University of Hong Kong, Zhejiang University, Shanghai Jiao Tong University).
- **Repository ufficiale**: [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) (`LICENSE` nella root: **`CC BY-NC-SA 4.0`**; anche il dataset di traiettorie ad accesso controllato `cywan/StreamVLN-Trajectory-Data` è rilasciato sotto **`CC BY-NC-SA 4.0`**, raccolto in Habitat / Matterport3D su istruzioni da R2R, RxR, EnvDrop, ScaleVLN e simili).

**Perché il semplice accodamento dei fotogrammi video fa esplodere la cache KV?** La seguente espressione concettuale caratterizza la lunghezza del contesto $L_{\text{naive}}(t)$ e l'occupazione in byte della cache KV $M_{\text{KV}}^{\text{naive}}(t)$ per un agente Video-LLM ad accodamento ingenuo al passo $t$ dell'episodio:

$$
\begin{equation}\label{eq:vln-fm-naive-kv}
L_{\text{naive}}(t) = L_{\text{sys}} + L_{\text{inst}} + \sum_{\tau=1}^{t} \bigl(N_v + N_a\bigr),
\qquad
M_{\text{KV}}^{\text{naive}}(t) = 2\, n_L\, n_{\text{kv}}\, d_h\, b \cdot L_{\text{naive}}(t)
\end{equation}
$$

L'equazione $\eqref{eq:vln-fm-naive-kv}$ è un **modello concettuale didattico di complessità** (non corrisponde ai byte misurati di un peso specifico), i cui simboli significano:

| Simbolo | Significato / Unità | Significato ingegneristico |
| :--- | :--- | :--- |
| $L_{\text{sys}},\, L_{\text{inst}}$ | Numero di token del prompt di sistema e dell'istruzione di navigazione (`tokens`) | Sostanzialmente costante nell'episodio; idoneo a prefissazione iniziale con riuso della cache KV |
| $N_v,\, N_a$ | Numero di token visivi di un nuovo fotogramma e token di azione/dialogo per passo (`tokens`) | Senza compressione $N_v$ è molto maggiore di $N_a$ ed è la causa primaria dell'espansione |
| $t$ | Numero di passi decisionali percorsi finora nell'episodio (intero positivo) | Nell'esplorazione a lungo raggio tra più stanze $t$ può raggiungere centinaia o migliaia di passi |
| $n_L,\, n_{\text{kv}},\, d_h$ | Numero di layer Transformer, teste KV (eventualmente minori delle teste Q con GQA) e dimensione per testa | Determina il volume fisso di stato KV consumato da ogni token aggiunto |
| $b$ | Byte per singolo elemento in cache (es. `2 bytes` in FP16/BF16) | La quantizzazione riduce il volume di un fattore costante, ma **non elimina la crescita lineare in $t$** |
| $2$ | Memorizzazione separata dei due tensori Key e Value | Nella decodifica autoregressiva, senza riuso KV il ricalcolo completo del Prefill raggiunge complessità $\mathcal{O}(L^2)$ |

L'equazione $\eqref{eq:vln-fm-naive-kv}$ evidenzia con chiarezza il problema: anche abilitando il riuso base della cache KV, nella navigazione a lungo orizzonte l'occupazione di memoria a ogni passo cresce senza limite come $\mathcal{O}(t)$, saturando la banda VRAM e degradando la latenza di decodifica per passo.

**La soluzione centrale di StreamVLN — Contesto ibrido SlowFast + pruning 3D su voxel senza addestramento**: sulla dorsale **LLaVA-Video**, modella visione, linguaggio e azioni continui come un dialogo in streaming multi-turno interallacciato, introducendo due percorsi cooperanti:

1. **Contesto di dialogo Fast-streaming**: mantiene una finestra scorrevole limitata agli ultimi $W$ turni di osservazione-azione **riutilizzando la cache KV**, assicurando che le decisioni immediate reagiscano in streaming e a basso costo alle variazioni locali dell'ambiente.
2. **Contesto di memoria Slow-updating**: all'uscita dalla finestra scorrevole o a intervalli tra turni di dialogo, comprime e consolida con cadenza più lenta i fotogrammi visivi storici nella memoria a lungo termine; per eliminare la ridondanza spaziale adotta un **pruning dei token 3D-aware basato su voxel senza riaddestramento** (*Voxel-based Spatial Pruning*), riproiettando tramite profondità i patch d'immagine su una griglia voxel 3D unificata ed eliminando i token ridondanti che ricadono nello stesso voxel, privilegiando le viste più recenti o più informative. Rispetto al pooling medio altera molto meno la distribuzione delle rappresentazioni del Video-LLM; rispetto alle matrici di similarità a coppie tra feature, preserva una chiara semantica geometrica spaziale.

Astraendo in forma di **formula concettuale di budget di contesto limitato**:

$$
\begin{equation}\label{eq:vln-fm-bounded-context}
L_{\text{bound}}(t) = L_{\text{sys}} + L_{\text{inst}} + L_{\text{slow}}(t) + W \cdot \bigl(N_v + N_a\bigr),
\qquad
L_{\text{slow}}(t) \le B_{\text{mem}}
\end{equation}
$$

Anche l'equazione $\eqref{eq:vln-fm-bounded-context}$ è una **formula concettuale didattica**: $W$ indica il numero di turni recenti nella finestra scorrevole Fast, mentre $L_{\text{slow}}(t)$ rappresenta i token della memoria lenta dopo pruning 3D su voxel (o fusione per feature come in Uni-NaVid), vincolati al tetto rigido $B_{\text{mem}}$. Finché $B_{\text{mem}}$ e $W$ restano fissi, il limite superiore nel caso peggiore per VRAM di inferenza e attenzione per singolo passo passa da $\mathcal{O}(t)$ illimitato a una **costante limitata $\mathcal{O}(B_{\text{mem}} + W N_v)$** (nota: nella messa in esercizio occorre comunque considerare l'overhead di riallineamento dei positional encoding e gestione dei confini di eviction nella finestra scorrevole, cfr. §5).

**Promemoria sul compromesso ingegneristico**: introdurre la riproiezione 3D su voxel basata sulla profondità migliora sensibilmente la fedeltà della deduplicazione in corridoi lunghi e aree rivisitate, al prezzo però di **reintrodurre la dipendenza da ingressi di profondità, calibrazione camera e posa relativa** — collocando la scelta dei sensori a metà strada tra il «solo RGB monoculare minimale» di Uni-NaVid e la mappatura SLAM pesante.

### 3.4 InternVLA-N1 / DualVLN: architettura fondazionale a doppio sistema con pianificazione lenta ed esecuzione rapida a diffusione \{#internvla-n1-dualvln}

- **Articolo e sede**: *Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation* ([arXiv:2512.08186](https://arxiv.org/abs/2512.08186), **ICLR 2026 Poster**).
- **Elenco verificato degli autori**: Meng Wei, Chenyang Wan, Jiaqi Peng, Xiqian Yu, Yuqiang Yang, Delin Feng, Wenzhe Cai, Chenming Zhu, Tai Wang, Jiangmiao Pang, Xihui Liu (Shanghai AI Laboratory, The University of Hong Kong, Zhejiang University, Tsinghua University).
- **Repository ufficiale ed ecosistema**: [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) (licenza del codice piattaforma: **`MIT`**; integra la valutazione in simulazione Habitat e Isaac Sim e la famiglia di modelli `InternVLA-N1`, incluso `InternVLA-N1-DualVLN`; il dataset associato `InternData-N1` e i pesi su Hugging Face `InternVLA-N1` riportano entrambi la licenza **`CC BY-NC-SA 4.0`**, **solo uso non commerciale**).

**Intuizione centrale — superare il tetto dell'«uscita diretta di azioni discrete da un singolo modello»**: per quanto spinta sia la compressione dei token, costringere un unico VLM autoregressivo da miliardi di parametri a emettere in modo sincrono a ogni passo un'azione discreta di basso livello (avanza / gira a sinistra / gira a destra) comporta tre limiti strutturali: traiettorie spigolose e frammentate, difficoltà nello schivare con fluidità pedoni che tagliano improvvisamente la strada e degrado della generalizzazione semantica open-world del VLM pre-addestrato durante il fine-tuning end-to-end.

**DualVLN / InternVLA-N1** adotta un **disaccoppiamento cognitivo asincrono a doppio sistema** esplicito:

1. **System 2** (pianificazione semantica globale lenta, «Ground Slow»): un VLM pre-addestrato (la famiglia open-source `InternVLA-N1` si basa sulla linea Qwen2.5-VL) esegue su un anello asincrono a bassa frequenza il grounding visione-linguaggio e la comprensione delle istruzioni a lungo orizzonte, fornendo al livello inferiore due interfacce complementari:
   - **Obiettivi espliciti in pixel** (*Pixel Goals*): coordinate 2D sul piano immagine corrente che indicano waypoint intermedi, garantendo **elevatissima leggibilità umana e verificabilità in debug** (sovrapponibili direttamente al flusso camera per verificare dove il modello «intende dirigersi»);
   - **Obiettivi latenti impliciti** (*Latent Features*): rappresentazioni semantico-spaziali compatte estratte tramite query apprendibili, che integrano direzione del corridoio, semantica di aggiramento e fase del compito difficili da esprimere con un singolo punto pixel 2D.
2. **System 1** (esecuzione locale rapida della traiettoria, «Move Fast»): una politica leggera **Diffusion Transformer (DiT)** condizionata multimodalmente gira sull'anello ad alta frequenza, fondendo l'osservazione RGB più recente, l'obiettivo esplicito in pixel e le feature latenti per generare **traiettorie di navigazione locali continue e fluide**, reagendo in tempo reale agli ostacoli dinamici a corto raggio.

**Corrispondenza naturale con l'architettura asincrona a tre frequenze del sito**: la divisione dei compiti di DualVLN è fortemente isomorfa all'[architettura di inferenza asincrona edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) e al [Capitolo 22 VLA: chunking adattivo delle azioni e correzione asincrona](/docs/foundations/vla/adaptive-action-chunking-and-correction). Nel deployment reale occorre comunque quantificare esplicitamente la **finestra di mantenimento dell'obiettivo obsoleto di System 2**, formulata concettualmente come:

$$
\begin{equation}\label{eq:vln-fm-dual-rate}
\tau_{\text{hold}}^{\max} = T_{\text{s2}} + \delta_{\text{s2}},
\qquad
\Delta s_{\text{blind}} \approx v_{\max} \cdot \tau_{\text{hold}}^{\max}
\end{equation}
$$

L'equazione $\eqref{eq:vln-fm-dual-rate}$ è una **formula temporale concettuale didattica**: $T_{\text{s2}}$ è il periodo di attivazione della pianificazione di System 2 (`s`), $\delta_{\text{s2}}$ è la latenza peggiore di una singola inferenza e trasmissione di System 2 (`s`), e $v_{\max}$ è la velocità lineare massima consentita della base (`m/s`). Anche quando System 1 aggiorna a frequenza elevata, tra due aggiornamenti successivi di System 2 il pixel goal seguito può restare obsoleto fino a $\tau_{\text{hold}}^{\max}$, con uno spostamento percorso alla cieca dell'ordine di $\Delta s_{\text{blind}}$ — ed è esattamente il motivo per cui in presenza di folla o svolte strette è indispensabile collocare a valle di System 1 un gate geometrico locale di sicurezza o un filtro CBF-QP indipendente (cfr. §5).

**Vantaggi di addestramento ed ecosistema**: l'addestramento disaccoppiato preserva la forte generalizzazione semantica open-world del VLM in System 2, mentre System 1 può sfruttare la pipeline unificata di `InternNav` per trasferirsi tra basi su ruote, quadrupedi e umanoidi; il **limite ingegneristico** risiede nella necessità di gestire le trasformazioni di coordinate asincrone durante l'integrazione congiunta (se la base si è spostata o ruotata mentre System 2 era in inferenza, il pixel goal sul vecchio piano immagine deve essere compensato/riproiettato rispetto alla posa e al campo visivo correnti, pena deriva del bersaglio o deviazioni verso i muri).

## 4. Matrice di compromesso ingegneristico multidimensionale tra le tre generazioni di navigazione \{#engineering-tradeoff-matrix}

La tabella seguente confronta le tre generazioni esclusivamente su **proprietà architetturali qualitative e ordini di grandezza della complessità** (senza inserire punteggi quantitativi cross-protocollo, evitando di mescolare grafi discreti Matterport3D, ambienti continui Habitat e robot reali eterogenei):

| Dimensione ingegneristica | Prima generazione: SLAM + Nav2 classico | Seconda generazione: grafi di scena 3D / frontiere semantiche | Terza generazione: modelli fondazionali VLN (NaVILA / Uni-NaVid / StreamVLN / DualVLN) |
| :--- | :--- | :--- | :--- |
| **Struttura di latenza e cadenza di controllo** | Pianificatore a bassa frequenza (ripianificazione periodica BT), controllore locale (RPP / DWB / MPPI) deterministico ad alta frequenza; budget CPU prevedibile e picchi di coda ridotti | Mappatura online / scoring di valore VLM sull'anello lento asincrono, inseguimento locale ancora su Nav2 o diffusione; il primo forward semantico può creare collo di bottiglia | Modelli in streaming a singolo sistema (Uni-NaVid / StreamVLN) vincolati dal tempo di decodifica LLM; schemi a doppio sistema o gerarchici (NaVILA / DualVLN) disaccoppiano semantica lenta e controllo motorio rapido |
| **Complessità di memoria e contesto** | Griglia statica e finestra scorrevole locale di dimensione fissa ($\mathcal{O}(A/r^2)$, con $A$ area e $r$ risoluzione), nessuna espansione del contesto | Mappe di feature semantiche dense crescono col volume spaziale; grafi centrati sugli oggetti più compatti ma comunque lineari nel numero di oggetti | Video-LLM ingenuo cresce come $\mathcal{O}(t)$ illimitato (eq. $\eqref{eq:vln-fm-naive-kv}$); fusione token / pruning 3D su voxel SlowFast comprime a $\mathcal{O}(B_{\text{mem}} + W N_v)$ limitato (eq. $\eqref{eq:vln-fm-bounded-context}$), ma richiede spesso VRAM di inferenza significativa |
| **Interpretabilità e auditabilità dei guasti** | **Molto elevata**: albero `tf2`, griglie di occupazione, gradienti di inflazione, critic di costo e log dell'albero di comportamento interamente ispezionabili in replay | **Buona**: ispezionabili nodi oggetto del grafo di scena, mappe di calore delle frontiere e percorsi topologici Dijkstra | **Medio-bassa**: stati latenti puramente end-to-end opachi; le istruzioni linguistiche intermedie di NaVILA e i pixel goal espliciti di DualVLN migliorano nettamente l'osservabilità, ma restano privi di garanzie formali di completezza |
| **Dipendenza da sensori e mappe** | Forte dipendenza da mappatura preventiva (`.pgm/.yaml` o `.posegraph/.data`), LiDAR/RGB-D, odometria e calibrazione estrinseca rigorosa | Grafi offline richiedono pre-scansione; frontiere online (es. VLFM) evitano la mappa globale preventiva ma dipendono ancora da profondità e odometria affidabili | **Uni-NaVid**: solo RGB monoculare, senza mappa né profondità; **NaVILA**: video monoculare + propriocezione di base, senza mappa globale; **StreamVLN**: video + profondità/spazio per pruning voxel 3D; **DualVLN**: flusso RGB + allineamento di posa asincrono consigliato |
| **Semantica aperta e generalizzazione multi-compito** | Debole: accetta solo pose geometriche `(x, y, yaw)`, non interpreta riferimenti in linguaggio naturale né relazioni | Forte: tramite VLM / rilevatori a vocabolario aperto comprende query su oggetti e gerarchie tra stanze | **Molto forte**: supporto nativo a istruzioni libere dettagliate, ragionamento di buon senso tra stanze e unificazione multi-compito (es. Uni-NaVid fonde VLN / ObjectNav / EQA / inseguimento persone) |
| **Confini di fallback deterministico di sicurezza** | Integra nativamente `Collision Monitor`, `Velocity Smoother`, inflazione verificabile dell'ingombro e condizioni rigorose di ingresso/uscita | Filtraggio rigido di punti irraggiungibili/pericolosi prima dello scoring di frontiera; a valle riusa catena di sicurezza Nav2 e guardie anti-ciclo indipendenti | **Privi di garanzie di sicurezza intrinseche**: devono essere racchiusi in un guscio deterministico esterno (gate sull'età fotogrammi, riflessi locali/CBF-QP, guardia anti-ciclo ed E-stop/STO indipendente) |
| **Scenari d'elezione tipici** | Ispezioni ripetitive ad alta frequenza in campus, magazzini o laboratori fissi; linee con requisiti severi di certificazione e zero fermi imprevisti | Grandi edifici multipiano da riutilizzare a lungo, oppure ricerca in interni sconosciuti disponendo di camera di profondità senza riaddestrare grandi modelli | Ricerca avanzata e prototipi in ambienti privi di mappe offline, con arredi variabili di frequente, interazione diretta in linguaggio naturale o compiti unificati multi-modali |

## 5. Modalità di guasto a lungo orizzonte e fallback deterministico di sicurezza \{#long-horizon-failures-and-fallbacks}

Qualunque modello fondazionale VLN si scelga, non appena la durata del compito passa da poche decine di secondi a decine di minuti e lo scenario si sposta da corridoi simulati vuoti a uffici affollati, emergono sei classi ricorrenti di guasto ingegneristico. **Il modello fondazionale ha il solo compito di proporre «obiettivi o traiettorie semanticamente plausibili», mentre la linea di sicurezza minima deve essere gestita da un guscio deterministico indipendente dai pesi del grande modello**:

```mermaid
flowchart TB
    OBS["Fotogrammi grezzi sensori + posa<br/>Conservare rigorosamente timestamp di acquisizione t_stamp"] --> GATE["1. Gate di accesso fail-closed<br/>Verifica età fotogramma / timestamp futuri / residuo localizzazione"]
    GATE -->|"Valido e recente"| VLN["Modello fondazionale VLN<br/>NaVILA / Uni-NaVid / StreamVLN / DualVLN<br/>(SlowFast / fusione token / doppio sistema)"]
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| ESTOP["Bypass software E-stop esente da throttling<br/>safe_stop / estop (scavalca deduplica, throttling e lock di versione)"]
    VLN -->|"Comando intermedio / pixel goal / traiettoria candidata"| GUARD["2. Guardia anti-ciclo e ri-verifica semantica<br/>AntiLoopVerifier · tetto budget · doppia vista ravvicinata"]
    GUARD -->|"Ciclo periodico / budget esaurito / nessuna deviazione validata"| HONEST["Arresto onesto: claimed_done = false<br/>Segnala NO_VALIDATED_BYPASS / CYCLE_GUARD_STOP"]
    GUARD -->|"Approvato"| REFLEX["3. Riflesso locale ad alta frequenza / filtro sicurezza CBF-QP<br/>Prelazione ostacoli vicini · proiezione rigida vincoli velocità/accelerazione/collisione"]
    REFLEX -->|"QP inammissibile / NaN / rischio collisione imminente"| ESTOP
    REFLEX -->|"Comandi sicuri di velocità / andatura"| HW["Controllo motorio di basso livello (Nav2 / CPG / RL WBC)"]
    ESTOP -.->|"Accesso diretto a massima priorità"| HW
    STO["4. Arresto di emergenza hardware indipendente / STO / SS1<br/>(separato da OS generico e stack software)"] -.->|"Interruzione hardware"| HW
```

| Modalità di guasto | Causa profonda di modello / sistema | Segnale diagnostico osservabile | Strategia deterministica di fallback e confini | Riferimenti correlati nel sito |
| :--- | :--- | :--- | :--- | :--- |
| **Esplosione di token / cache KV e rallentamento della decodifica** | Accodamento illimitato di fotogrammi in episodi lunghi (eq. $\eqref{eq:vln-fm-naive-kv}$), oppure soglie di pruning/fusione inefficaci con crescita incontrollata di $L_{\text{slow}}(t)$ | Livello VRAM in crescita monotona verso la soglia, latenza per passo a gradini, errori OOM o timeout di inferenza | Imporre un budget rigido $B_{\text{mem}}$ (eq. $\eqref{eq:vln-fm-bounded-context}$); al superamento soglia eseguire prima decelerazione/arresto sicuro e poi ricostruzione sintetica della memoria, vietando di bloccare la decodifica mentre il robot è in moto | [Capitolo 21 VLA: rappresentazione 3D e memoria a lungo orizzonte](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [Architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) |
| **Deriva semantica e disallineamento delle ancore storiche** | Fusione a lungo termine o eviction dalla finestra scorrevole che scarta svincoli chiave o targhe delle stanze; corridoi simili inducono confusione visiva | Rivisitazione ripetuta della stessa stanza, partenze ad alta confidenza verso distrattori dello stesso colore, errore di navigazione oscillante senza convergere | Mantenere un promemoria topologico leggero esterno per ancore di partenza/arrivo e passaggi di stanza verificati (escluso dall'eviction della finestra); abbinare rilevamento periodico `AntiLoopVerifier`, isolare candidati esca senza recidere gli archi di transito e imporre doppia verifica ravvicinata prima dell'arrivo | [Sandbox topologica VLN (con dashboard interattiva)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [VLN in pratica §5](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes) |
| **Instabilità nell'evitamento pedoni dinamici e desincronizzazione tra sistemi** | Un sistema singolo lento manca la finestra di ingresso del pedone; nei sistemi doppi, durante il mantenimento del target obsoleto $\tau_{\text{hold}}^{\max}$ (eq. $\eqref{eq:vln-fm-dual-rate}$) la base si è già spostata rendendo il pixel goal incoerente | Traiettoria che entra nella distanza di sicurezza senza decelerare, oscillazioni destra-sinistra continue, pixel goal riproiettato che salta su pareti o pedoni | Trattare l'uscita del modello fondazionale come **riferimento nominale**, inserendo a valle riflessi locali o un **filtro di sicurezza CBF-QP** su velocità / spazio operativo (frenata `fail-closed` se inammissibile); compensare il pixel goal asincrono con la variazione di posa intercorsa, scartandolo e fermandosi in attesa se il disallineamento supera la soglia | [Capitolo 8 RUA: allineamento alla sicurezza e barriere CBF](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [Sandbox filtro di sicurezza CBF-QP](/docs/practices/robot-arm/cbf-safety-filter-sandbox) |
| **Arresto difettoso** (stop prematuro / overshoot / mancato arresto) | Nelle traiettorie continue i «frame di movimento» superano di gran lunga i «frame di arresto»; inerzia di frenata e latenza sensori fanno oltrepassare il bersaglio; commutazione prematura nei sistemi doppi in avvicinamento | **$\text{OSR} \gg \text{SR}$**, micro-aggiustamenti continui attorno al bordo della tolleranza finale, false segnalazioni di arrivo | Affidare a un Verifier indipendente la verifica della distanza reale e della stabilità su più fotogrammi (mai fidarsi ciecamente dello `STOP` autodichiarato dalla politica); attivare rampa di limitazione velocità in zona prossima; in caso di irraggiungibilità o budget esaurito segnalare onestamente `claimed_done = false`, mai falso completamento | [VLN in pratica §2 metriche](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#metrics) · [Quaddle Capitolo 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) (attualmente in cinese) |
| **Fotogrammi obsoleti, divergenza di localizzazione e disallineamento temporale** | Buffer camera che restituisce frame vecchi, lato ricezione che sovrascrive `t_stamp`, slittamento ruote che fa derivare `odom` o mancato allineamento profondità–RGB | `t_now - t_stamp` oltre soglia, comparsa di timestamp futuri `t_stamp > t_now`, picco del residuo di localizzazione | Vietato sovrascrivere il timestamp di acquisizione; attivare in ingresso un **gate fail-closed** (cfr. valori esemplificativi del Quaddle Harness nel sito: `0.25 s` di età fotogramma e `0.045 m` di residuo — da ricalibrare sperimentalmente su velocità e sensori della piattaforma target prima del deploy), rifiutando e arrestando immediatamente se qualsiasi valore è `None / NaN / Inf` o fuori soglia | [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Quaddle Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) |
| **Blocco del processo e saturazione del canale di controllo** | Jitter di rete del modello di pianificazione, accodamento in coda, congestione seriale/DDS che ritarda lo stop di sicurezza a causa del throttling ordinario | Timeout heartbeat del Watchdog, RPC sospesa a lungo, timestamp dei comandi di controllo bloccati | Implementare in un processo separato un **bypass software E-stop esente da throttling** (`safe_stop` / `estop` / `force=True` che scavalca deduplica, throttling e lock ottimistici, con ripristino vincolato a `operator_ack is True` esplicito); piattaforme fisiche ad alta potenza devono integrare un **circuito hardware a doppio canale E-stop e STO / SS1** isolato da OS e stack dei grandi modelli | [RUA Capitolo 2 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Hardware Capitolo 2: sicurezza fisica e alberi dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) |

> **Promemoria sulla linea minima ingegneristica**: nessun grande modello eseguito su GPU / CPU generiche, scheduler KV in streaming, guardia anti-ciclo o filtro software CBF-QP **può mai sostituire** un PLC di sicurezza certificato secondo norme quali ISO 10218-1/2:2025, un arresto di emergenza cablato, il Safe Torque Off (STO / SS1) e i finecorsa meccanici.

## 6. Fonti verificate e dichiarazione sui limiti di verifica \{#verification-boundary}

**Elenco delle fonti primarie verificate**:

1. **NaVILA**: An-Chieh Cheng, Yandong Ji, Zhaojing Yang, Zaitian Gongye, Xueyan Zou, Jan Kautz, Erdem Bıyık, Hongxu Yin, Sifei Liu, Xiaolong Wang. *NaVILA: Legged Robot Vision-Language-Action Model for Navigation*. **RSS 2025**, [arXiv:2412.04453](https://arxiv.org/abs/2412.04453). Repository ufficiale del codice: [`AnjieCheng/NaVILA`](https://github.com/AnjieCheng/NaVILA) (`Apache-2.0`).
2. **Uni-NaVid**: Jiazhao Zhang, Kunyu Wang, Shaoan Wang, Minghan Li, Haoran Liu, Songlin Wei, Zhongyuan Wang, Zhizheng Zhang, He Wang. *Uni-NaVid: A Video-based Vision-Language-Action Model for Unifying Embodied Navigation Tasks*. **RSS 2025**, [arXiv:2412.06224](https://arxiv.org/abs/2412.06224). Repository ufficiale del codice: [`jzhzhang/Uni-NaVid`](https://github.com/jzhzhang/Uni-NaVid) (`MIT`; pesi soggetti a vincoli della famiglia `llama2`).
3. **StreamVLN**: Meng Wei, Chenyang Wan, Xiqian Yu, Tai Wang, Yuqiang Yang, Xiaohan Mao, Chenming Zhu, Wenzhe Cai, Hanqing Wang, Yilun Chen, Xihui Liu, Jiangmiao Pang. *StreamVLN: Streaming Vision-and-Language Navigation via SlowFast Context Modeling*. **ICRA 2026**, [arXiv:2507.05240](https://arxiv.org/abs/2507.05240). Repository ufficiale del codice: [`Sage-PhysicalAI/StreamVLN`](https://github.com/Sage-PhysicalAI/StreamVLN) (`CC BY-NC-SA 4.0`; il dataset di traiettorie ad accesso controllato `cywan/StreamVLN-Trajectory-Data` è parimenti `CC BY-NC-SA 4.0`).
4. **InternVLA-N1 / DualVLN**: Meng Wei, Chenyang Wan, Jiaqi Peng, Xiqian Yu, Yuqiang Yang, Delin Feng, Wenzhe Cai, Chenming Zhu, Tai Wang, Jiangmiao Pang, Xihui Liu. *Ground Slow, Move Fast: A Dual-System Foundation Model for Generalizable Vision-and-Language Navigation*. **ICLR 2026 Poster**, [arXiv:2512.08186](https://arxiv.org/abs/2512.08186). Repository ufficiale della piattaforma: [`InternRobotics/InternNav`](https://github.com/InternRobotics/InternNav) (codice piattaforma `MIT`; pesi del modello `InternVLA-N1` e dataset `InternData-N1` sotto `CC BY-NC-SA 4.0`).

**Limiti di verifica**:

- Questa pagina è una **rassegna di architetture di frontiera, analisi di compromessi ingegneristici e guida al design dei fallback di sicurezza**; **nell'ambiente corrente non sono stati scaricati i pesi dei quattro modelli citati né eseguiti benchmark di simulazione in Habitat / Matterport3D / Isaac Lab o prove su robot fisico**.
- Tutte le soglie numeriche specifiche interne al sito menzionate nel testo (come l'età fotogramma di `0.25 s` e il residuo di localizzazione di `0.045 m` del Quaddle Harness) sono rigorosamente ricondotte ai capitoli misurati esistenti (`docs/practices/quadruped/quaddle-mujoco/`) e non rappresentano parametri predefiniti ufficiali dei quattro articoli esterni.
- Prima della messa in servizio su robot reale, il team deve completare autonomamente: audit legale separato delle licenze (distinguendo codice, pesi e dataset a monte), misura sperimentale di latenze e spazi di frenata nell'ambiente e sulla piattaforma target, verifica della calibrazione estrinseca dei sensori e della sincronizzazione dei clock, nonché collaudo integrato del circuito fisico di E-stop / STO.

## 7. Letture correlate nel sito \{#related-reading}

- **Filone principale di manipolazione mobile e navigazione**:
  - [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder)
  - [Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder)
  - [Capitolo principale: Navigazione visione-linguaggio (VLN) in pratica](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) ([§3.2 Confronto VLM / VLA](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#vlm-vla-paradigms) · [§5 Matrice delle modalità di guasto](/docs/practices/mobile-manipulation/vision-language-nav/placeholder#failure-modes))
  - [Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo (sola CPU · con dashboard interattiva `VlnTopoPlayground`)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground)
  - [Sandbox per sincronizzazione temporale dei sensori e verifica della proiezione estrinseca (sola CPU · 14 test unitari)](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox)
  - [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
- **Fondamenti di VLA gerarchici, deployment asincrono e barriere di sicurezza**:
  - [Petoi Quaddle Capitolo 6: Architettura gerarchica VLA e ingegneria dei dati](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) · [Capitolo 8: Limite end-to-end e scomposizione dei compiti](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) (attualmente in cinese) · [Capitolo 9: Architettura Harness incarnata](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Capitolo 10: Iniezione di guasti e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese)
  - [Frontiere del controllo generalista a corpo intero per umanoidi (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models)
  - [Capitolo 13 VLA: Architettura di inferenza asincrona edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Capitolo 21: Rappresentazione spaziale 3D e VLA con memoria a lungo orizzonte](/docs/foundations/vla/spatial-3d-and-memory-vlas) · [Capitolo 22: Chunking adattivo delle azioni e correzione asincrona](/docs/foundations/vla/adaptive-action-chunking-and-correction)
  - [RUA Capitolo 2: Sicurezza a runtime ed E-stop](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop) · [Capitolo 8: Allineamento alla sicurezza e barriere CBF](/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails) · [Sandbox filtro di sicurezza CBF-QP](/docs/practices/robot-arm/cbf-safety-filter-sandbox) · [Hardware Capitolo 2: Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees)
