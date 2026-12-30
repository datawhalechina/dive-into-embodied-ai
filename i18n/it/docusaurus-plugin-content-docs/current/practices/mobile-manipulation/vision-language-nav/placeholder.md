---
title: "Navigazione visione-linguaggio (VLN) in pratica"
sidebar_position: 3
displayed_sidebar: practicesMobileManipulationSidebar
description: "Percorso ingegneristico completo per la navigazione visione-linguaggio (VLN): benchmark discreti vs continui (R2R / VLN-CE / RxR / GOAT-Bench), equazioni delle metriche SPL/SR/NE/OSR, mappe topologiche semantiche 3D e grafi di scena, confronto tra VLFM/NoMaD e VLM/VLA video, Quaddle SmolVLA e orchestrazione RUA a lungo orizzonte."
---

# Navigazione visione-linguaggio (VLN) in pratica: dalle mappe topologiche semantiche 3D all'orchestrazione RUA a lungo orizzonte

La navigazione geometrica tradizionale richiede che un operatore selezioni manualmente coordinate `(x, y)` su una mappa a griglia nota; tuttavia, negli ambienti domestici, negli uffici o nei laboratori reali le persone preferiscono formulare istruzioni come «**esci dalla camera da letto, gira a destra, aggira il tavolo da pranzo e fermati davanti al mattoncino rosso accanto al divano del soggiorno**». La **navigazione visione-linguaggio (Vision-and-Language Navigation, VLN)** permette a un robot, basandosi esclusivamente su istruzioni in linguaggio naturale (o prompt multimodali di destinazione) e sulle osservazioni di bordo, di esplorare autonomamente ambienti mai visti prima, collegare la semantica tra stanze diverse, evitare gli ostacoli e arrestarsi con precisione.

Nella messa in esercizio reale, la vera difficoltà della VLN va ben oltre il «far comprendere una frase a un grande modello»: risiede in tre vincoli strettamente accoppiati tra loro: **la dinamica del moto e delle collisioni nello spazio fisico continuo**, **la memoria spaziale 3D a vocabolario aperto e l'efficienza di esplorazione**, nonché **il disaccoppiamento a runtime tra il ragionamento semantico lento e l'esecuzione veloce in sicurezza**. Questa sezione traccia un percorso ingegneristico completo lungo la sequenza «**evoluzione dei benchmark → equazioni delle metriche → confronto dei paradigmi open-source → evidenze Quaddle SmolVLA nel sito → orchestrazione RUA a lungo orizzonte → matrice delle contromisure ai guasti → limiti di verifica**».

## 1. VLN discreta vs continua e benchmark multimodali a lungo orizzonte a vocabolario aperto \{#discrete-vs-continuous}

Pur condividendo il nome VLN, i diversi benchmark formulano ipotesi profondamente differenti sull'astrazione dell'ambiente, sullo spazio delle azioni e sulle condizioni percettive. Prima di scegliere un algoritmo o interpretare i risultati di un articolo, è indispensabile chiarire il divario tra **transizioni su grafo di navigazione discreto (Discrete VLN)** e **controllo fisico continuo (Continuous VLN)**:

| Benchmark / Forma del compito | Riferimento | Ambiente e spazio delle azioni | Istruzione in ingresso / Forma del bersaglio | Difficoltà chiave e divario ingegneristico |
| :--- | :--- | :--- | :--- | :--- |
| **R2R (Room-to-Room)** | Anderson et al., CVPR 2018 | Grafo panoramico discreto connesso (Matterport3D): salti istantanei lungo nodi predefiniti, astraendo collisioni e dinamica della base | Istruzioni testuali passo-passo in inglese (es. «esci dalla stanza, gira a sinistra e fermati accanto al divano») | Adatto ad isolare la comprensione linguistica e il ragionamento su grafo, ma nasconde evitamento ostacoli, deriva della localizzazione, tempistica di arresto e occlusioni prospettiche reali |
| **VLN-CE (Continuous Environments)** | Krantz et al., ECCV 2020 | Spazio interno 3D continuo in Habitat: azioni discrete/continue di basso livello (avanza / gira a sinistra / gira a destra / stop), con collisioni e scivolamento lungo le pareti | Istruzioni in ambiente continuo derivate da R2R | Richiede gestione autonoma degli ostacoli geometrici locali, spostamento del punto di vista, recupero dagli errori e arresto preciso; difficoltà e correlazione Sim2Real nettamente superiori al grafo discreto |
| **RxR (Room-across-Room)** | Ku et al., EMNLP 2020 | Disponibile sia su grafo discreto sia nella traccia in ambiente continuo (RxR-CE) | Istruzioni multilingue ad alta granularità (inglese / hindi / telugu) + allineamento con la traiettoria di posa dell'annotatore | Istruzioni più lunghe e riferimenti più densi ai punti di riferimento, che impongono alla politica di mantenere una corrispondenza spazio-temporale fine lungo la storia |
| **ObjectNav (Navigazione verso oggetti, es. HM3D)** | Compito standard dell'ecosistema Habitat | Esplorazione attiva e avvicinamento al bersaglio in ambienti interni continui | Nome della categoria semantica (es. «trova la tazza in cucina») | Assenza di indicazioni passo-passo sul percorso; dipende da ragionamento di buon senso tra stanze, strategie di esplorazione delle zone sconosciute e conferma dell'istanza |
| **GOAT-Bench (GO to AnyThing)** | Khanna et al., CVPR 2024 | Navigazione sequenziale multi-obiettivo a lungo orizzonte (Lifelong) in ambiente continuo | Obiettivi a modalità mista: nome di categoria / descrizione in linguaggio naturale / immagine d'istanza | Alterna più bersagli nello stesso episodio riutilizzando la memoria spaziale già esplorata, avvicinandosi agli scenari reali di servizio domestico multi-compito |
| **Evitamento ostacoli e navigazione composita a livello di istruzione (Quaddle in questo sito)** | [Modulo VLA di Quaddle](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) | Fisica continua a catena chiusa in MuJoCo per quadrupede (`1 kHz` fisica + `50 Hz` CPG + `10 Hz` Skill Token) | Obiettivi espressi tramite sintagmi, arresto condizionato e istruzioni composite sequenziali multi-stadio | Mette direttamente a nudo i limiti reali di una politica end-to-end da 450M in termini di evitamento ostacoli locale, memoria di fase, blocco di rotazione OOD e lato cinematico debole |

### Analisi della scelta architetturale e del divario Sim2Real \{#selection-sim2real}

- **Quando ha ancora senso la prospettiva su grafo discreto**: quando l'obiettivo è studiare la **pianificazione topologica ad alto livello tra stanze** (ad esempio usare un LLM per disambiguare percorsi multi-passo su un grafo di stanze o postazioni già costruito), oppure isolare l'errore di grounding visione-linguaggio nelle fasi iniziali di ricerca, l'astrazione a grafo topologico riduce efficacemente la dimensione della ricerca. Occorre però ricordare che l'ipotesi di connettività tra nodi equivale a ricevere gratuitamente un oracolo che «non urta i muri, non va alla deriva e integra un pianificatore locale perfetto».
- **Le quattro barriere aggiuntive tra ambienti continui e robot reale**:
  1. **Dinamica di basso livello e vincoli anolonomi**: una base differenziale su ruote, un quadrupede o un robot umanoide reale non può ruotare istantaneamente sul posto verso qualsiasi orientamento; velocità angolare di sterzata, raggio di curvatura, rimbalzo e spazio di frenata determinano direttamente la possibilità di attraversare vani porta stretti (si veda [Mappatura e navigazione autonoma in pratica](/docs/practices/mobile-manipulation/navigation-basics/placeholder)).
  2. **Parametri estrinseci della camera di bordo e campo visivo limitato**: i benchmark panoramici discreti offrono una vista a 360° priva di occlusioni, mentre un robot reale dispone spesso solo di una camera RGB-D frontale con campo visivo (FOV) limitato; ostacoli bassi, gambe dei tavoli e zone cieche ravvicinate provocano mancate rilevazioni e urti.
  3. **Arresto continuo e ritardi temporali**: su un grafo discreto basta «selezionare un nodo ed emettere `STOP`»; nel mondo continuo occorre invece compensare l'età dei fotogrammi, la deriva dell'odometria e lo spazio di arresto per inerzia (cfr. [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation)).
  4. **Ripristino dello stato dopo una collisione**: una volta che si verifica uno strisciamento, un incastro o l'uscita del bersaglio dal campo visivo, una politica priva di un meccanismo esplicito di ripristino entra facilmente in oscillazioni sul posto o si perde del tutto.

## 2. Metriche di valutazione principali e criteri diagnostici \{#metrics}

Valutare una politica di navigazione visione-linguaggio riportando unicamente il «tasso di arrivo finale» non consente né di distinguere tra «percorso diretto a colpo sicuro» e «girovagare casuale finché non si incontra il bersaglio», né di capire se il guasto derivi dal **non aver trovato il bersaglio** oppure dall'**averlo trovato senza riuscire a fermarsi**. I principali benchmark (R2R, VLN-CE, RxR, ObjectNav, ecc.) raccolgono sistematicamente le seguenti metriche congiunte, in cui l'indice cardine di efficienza del percorso **SPL (Success weighted by Path Length)** è definito come:

$$
\begin{equation}\label{eq:vln-spl}
\text{SPL} = \frac{1}{N}\sum_{i=1}^{N} S_i \frac{l_i}{\max(p_i,\, l_i)}
\end{equation}
$$

Nella $\eqref{eq:vln-spl}$, i simboli e le convenzioni ai limiti assumono i seguenti significati:

| Simbolo | Significato / Dimensione | Intervallo e note sui casi limite |
| :--- | :--- | :--- |
| $N$ | Numero totale di episodi (Episode) valutati | Intero positivo; la metrica è tipicamente mediata sull'intero set di validazione o test |
| $S_i$ | Indicatore binario di successo dell'$i$-esimo episodio | Vale $S_i = 1$ se la politica emette attivamente lo stop entro la soglia di distanza di successo prevista (rispettando i vincoli di collisione e tempo della piattaforma), altrimenti $S_i = 0$ |
| $l_i$ | Lunghezza del percorso di riferimento più breve dal punto iniziale al bersaglio nell'$i$-esimo episodio (`m`) | Fornita di norma dalla distanza geodetica sul grafo di navigazione o dal cammino minimo sulla NavMesh in ambiente continuo; se $l_i = 0$ (partenza già dentro l'area del bersaglio), si gestisce secondo la convenzione del benchmark o si pone il rapporto pari a $1$ |
| $p_i$ | Lunghezza effettiva del percorso percorso dalla politica nell'$i$-esimo episodio (`m`) | Il denominatore $\max(p_i, l_i)$ garantisce che il fattore di efficienza del singolo episodio resti strettamente in $[0, 1]$; quando $S_i = 0$, il contributo dell'episodio è sempre $0$ |

> **Promemoria sulla definizione delle soglie**: il raggio di successo varia sensibilmente tra i compiti — R2R / RxR / VLN-CE adottano tipicamente una tolleranza finale intorno a **`3 m`** per assorbire l'ambiguità del linguaggio naturale; ObjectNav valuta spesso l'arrivo intorno a **`1.0 m`** (a seconda della specifica definizione del benchmark, esistono anche criteri più restrittivi basati su viewpoint o coordinate a `0.1 m`); al contrario, i compiti ingegneristici di stazionamento per la presa o ispezione su tavolo richiedono una precisione centimetrica (ad esempio il verificatore indipendente di Quaddle nel sito adotta una tolleranza di stazione/arrivo di **`8.5 cm`**, e il criterio di arrivo VLA adotta `< 12 cm`). Confrontare numeri isolati prescindendo dalla soglia di distanza e dalla metrica di mappa è privo di significato.

| Metrica | Definizione e intuizione di calcolo | Valore diagnostico ingegneristico |
| :--- | :--- | :--- |
| **SR (Success Rate, tasso di successo)** | Frazione di episodi che soddisfano la condizione di successo $\frac{1}{N}\sum_i S_i$ | Misura la soglia minima end-to-end del «fermarsi entro l'intervallo del bersaglio come richiesto» |
| **SPL** (equazione $\eqref{eq:vln-spl}$) | Tasso di successo pesato sulla lunghezza del percorso ottimo | Penalizza deviazioni lunghe, ritorni ripetuti e «incontri fortuiti»; se SR è alto ma SPL è basso, la strategia di esplorazione manca di memoria spaziale o euristica semantica |
| **NE (Navigation Error, errore di navigazione)** | Distanza media tra la posizione finale dell'episodio e il bersaglio reale (geodetica in interni, spesso euclidea in spazi aperti locali o su tavolo) | Distingue tra «mancato ingresso in tolleranza per pochi centimetri» e «aver raggiunto tutt'altra stanza» |
| **OSR (Oracle Success Rate, successo oracolare)** | Frazione di episodi in cui la traiettoria è entrata **almeno una volta in qualsiasi istante** nel raggio di successo del bersaglio | **Metrica diagnostica d'oro**: se **$\text{OSR} \gg \text{SR}$**, la politica ha riconosciuto il bersaglio ed è passata nell'area corretta, ma **non ha appreso a fermarsi al momento giusto** (stop mancato, overshoot o squilibrio di classe sui frame di arresto) |
| **Assenza di collisioni / Arresto sicuro** | Conteggio o durata degli urti contro ostacoli (es. requisito `contact_ticks == 0` nel verificatore Quaddle), eventuali cadute e arresto sicuro con segnalazione `claimed = false` quando il passaggio è bloccato e irraggiungibile | Impedisce di gonfiare artificialmente l'SR «sfondando ostacoli o avanzando alla cieca», separando nettamente l'**incompleto onesto (arresto sicuro)** dal **falso completamento (False Completion)** |

## 3. Confronto trasversale tra paradigmi open-source e lavori rappresentativi \{#architectures}

La navigazione semantica nella comunità open-source si è sviluppata lungo tre direttrici principali: **mappe topologiche semantiche 3D gerarchiche / grafi di scena**, **esplorazione semantica delle frontiere e politiche di navigazione unificate a diffusione**, nonché **pianificazione di waypoint zero-shot con VLM / VLA video / integrazione modulare a conoscenza aperta**. Poiché i diversi articoli attraversano grafi discreti Matterport3D, simulazioni continue Habitat e piattaforme fisiche eterogenee con protocolli di valutazione e sensori non allineati, questa sezione presenta unicamente un **confronto architetturale qualitativo basato su lavori verificati, senza elencare né fabbricare punteggi incrociati di classifica**.

### 3.1 Mappe topologiche semantiche 3D gerarchiche, grafi di scena ed esplorazione semantica delle frontiere \{#scene-graphs-frontier}

```mermaid
flowchart LR
    OBS["RGB-D + stima di posa<br/>con timestamp originale t_stamp"] --> MAP["Mappatura semantica 3D incrementale<br/>feature dense / nodi oggetto / grafo gerarchico piano-stanza-oggetto"]
    OBS --> OCC["Griglia di occupazione 2D/3D ed estrazione frontiere<br/>confine spazio libero esplorato ↔ spazio sconosciuto"]
    MAP -->|"Interrogazione semantica e raggiungibilità topologica"| SCORE["Valutazione delle frontiere<br/>valore semantico · costo geometrico · guadagno informativo"]
    OCC --> SCORE
    SCORE -->|"Selezione della frontiera target f*"| LOCAL["Pianificazione locale e controllo di basso livello<br/>Nav2 / traiettorie a diffusione / andatura RL"]
    LOCAL -->|"Nuove osservazioni in anello chiuso"| OBS
```

La tabella seguente riepiloga cinque lavori rappresentativi su grafi di scena semantici 3D / memoria topologica (metadati verificati rispetto alla sede di pubblicazione ufficiale e al preprint arXiv originale):

| Lavoro rappresentativo | Sede e arXiv | Rappresentazione spaziale centrale | Vocabolario aperto / Meccanismo di scala dinamica | Scenari tipici e limiti |
| :--- | :--- | :--- | :--- | :--- |
| **Hydra** | RSS 2022 · [arXiv:2201.13360](https://arxiv.org/abs/2201.13360) | Grafo di scena 3D gerarchico in tempo reale (mesh metrica → luoghi topologici Places → stanze → oggetti) | Costruzione incrementale online + loop closure gerarchico e ottimizzazione globale su grafo deformabile; versione originaria orientata a etichette semantiche a insieme chiuso | Pone le fondamenta della mappatura 3DSG online in tempo reale e della coerenza globale; le query a vocabolario aperto richiedono l'innesto di foundation model successivi |
| **ConceptFusion** | RSS 2023 · [arXiv:2302.07241](https://arxiv.org/abs/2302.07241) | **Mappa 3D densa di feature multimodali a insieme aperto** allineata ai pixel | Fonde feature multimodali di foundation model 2D (testo / immagine / audio) in mappe 3D SLAM senza fine-tuning 3D | Supporta interrogazioni spaziali zero-shot a insieme aperto; tuttavia la memorizzazione densa per punto comporta un elevato consumo di VRAM e manca di astrazione esplicita di oggetti e stanze |
| **ConceptGraphs** | ICRA 2024 · [arXiv:2309.16650](https://arxiv.org/abs/2309.16650) | Grafo di scena 3D a vocabolario aperto **centrato sugli oggetti (Object-centric)** | Aggrega la semantica 2D per pixel in nodi oggetto discreti, corredati da descrizioni LLM/VLM e archi di relazione geometrico-semantica | Riduce drasticamente l'onere di memoria delle feature dense ed è adatto a query e manipolazione a livello di oggetto; dipende dalla qualità della segmentazione a monte e dalla stabilità dell'associazione tra fotogrammi |
| **HOV-SG** | RSS 2024 · [arXiv:2403.17846](https://arxiv.org/abs/2403.17846) | **Grafo di scena 3D gerarchico multipiano a vocabolario aperto** (piano → stanza → oggetto) | Collega la topologia semantica aperta tra più piani mediante un grafo di navigazione di Voronoi inter-piano, comprimendo sensibilmente la rappresentazione | Orientato alla navigazione linguistica a lungo orizzonte in grandi edifici multipiano; la mappatura online e l'aggiornamento di scene non statiche pongono requisiti su calcolo e calibrazione sensori |
| **SayPlan** | CoRL 2023 · [arXiv:2307.06135](https://arxiv.org/abs/2307.06135) | Grafo di scena 3D gerarchico + pianificatore di compiti LLM a lungo orizzonte | Introduce la ricerca semantica *expand-and-contract* per comprimere grandi grafi evitando l'esplosione del contesto, con ripianificazione iterativa guidata dal feedback di simulazione su grafo | Adatto all'orchestrazione di compiti complessi tra più stanze e piani; sensibile all'accuratezza del grafo iniziale e alle assunzioni simboliche sulle precondizioni |

Negli scenari di **esplorazione online di ambienti sconosciuti** (in cui il robot parte senza mappa completa), i due lavori seguenti rappresentano rispettivamente l'**esplorazione semantica delle frontiere** e la **politica di navigazione unificata a diffusione**:

| Lavoro rappresentativo | Sede e arXiv | Meccanismo centrale | Dipendenza dalla mappa | Vantaggi e compromessi ingegneristici |
| :--- | :--- | :--- | :--- | :--- |
| **VLFM** | ICRA 2024 · [arXiv:2312.03275](https://arxiv.org/abs/2312.03275) | Estrae i confini di frontiera (Frontier) da una mappa di occupazione in profondità e utilizza un VLM (es. BLIP-2) per costruire online una **mappa di valore semantico (Value Map)** legata al testo, valutando in zero-shot quale frontiera conduca più probabilmente al bersaglio | Nessuna mappa semantica offline pre-costruita; mantiene online una mappa di occupazione 2D leggera + una mappa di valore | Ottima generalizzazione zero-shot su obiettivi aperti ed elevata efficienza di esplorazione tra più stanze; resta dipendente da geometria di profondità e odometria affidabili per proiettare la mappa di valore |
| **NoMaD** | ICRA 2024 · [arXiv:2310.07896](https://arxiv.org/abs/2310.07896) | Sul filone dei foundation model visivi di navigazione GNM / ViNT, adotta una **Goal-Masked Diffusion Policy (politica a diffusione con mascheramento dell'obiettivo)** per unificare l'«esplorazione libera senza obiettivo» e la «navigazione verso un'immagine obiettivo» | Richiede solo sequenze storiche RGB e un sottografo topologico leggero o immagine obiettivo (non dipende da mappe metriche 3D dense) | La modellazione a diffusione esprime naturalmente distribuzioni di traiettorie multimodali ai bivi; priva di un'interfaccia diretta per istruzioni testuali aperte, richiede l'abbinamento a un modulo semantico superiore |

Nei framework di esplorazione semantica delle frontiere, la priorità complessiva di un punto di frontiera candidato $f$, dato l'obiettivo del compito $g$ e la posa corrente del robot $x_t$, può essere astratta concettualmente mediante la seguente formula di punteggio di compromesso:

$$
\begin{equation}\label{eq:vln-frontier-score}
U(f \mid g) = \alpha\, V_{\text{sem}}(f, g) - \beta\, C_{\text{geo}}(x_t, f) + \gamma\, I_{\text{exp}}(f)
\end{equation}
$$

Nella $\eqref{eq:vln-frontier-score}$, i simboli hanno il seguente significato (nota: i coefficienti $\alpha, \beta, \gamma$ sono **pesi concettuali di compromesso dipendenti dal compito e dalla scala di normalizzazione, non costanti universali fissate da un singolo articolo**; nell'implementazione pratica occorre prima normalizzare in forma adimensionale i singoli termini oppure, come in VLFM, filtrare per raggiungibilità e sicurezza e ordinare quindi per valore semantico):

| Simbolo | Significato | Ruolo ingegneristico e modalità tipiche di costruzione |
| :--- | :--- | :--- |
| $f \in \mathcal{F}_t$ | Punto o cluster di frontiera candidato estratto all'istante $t$ dalla griglia di occupazione | Situato al confine tra «zona libera esplorata» e «zona sconosciuta», previa esclusione di punti irraggiungibili o pericolosamente aderenti agli ostacoli |
| $g$ | Obiettivo linguistico corrente o query semantica a vocabolario aperto | Ad esempio nome di categoria del bersaglio, sintagma descrittivo o ancora di sotto-compito |
| $x_t$ | Posa stimata corrente del robot | Ricavata da `map → odom → base_link` o dall'odometria locale per calcolare il costo reale del cammino raggiungibile |
| $U(f \vert g)$ | Punteggio di utilità complessivo della frontiera candidata | Si seleziona $f^* = \arg\max_{f \in \mathcal{F}_t} U(f \vert g)$ come prossimo obiettivo di navigazione locale |
| $V_{\text{sem}}(f, g)$ | Funzione di valore semantico | Punteggio di pertinenza attribuito da un VLM / modello di allineamento immagine-testo tra la vista della frontiera e il bersaglio $g$ (eventualmente fuso per confidenza angolare) |
| $C_{\text{geo}}(x_t, f)$ | Costo geometrico del percorso raggiungibile | Preferire la lunghezza geodetica o pianificata con NavFn rispetto alla distanza euclidea in linea retta (per evitare errori attraverso i muri), aggiungendo eventualmente penalità di sterzata e rischio del terreno |
| $I_{\text{exp}}(f)$ | Guadagno informativo nell'area sconosciuta | Es. lunghezza connessa del fronte, volume di voxel/celle sconosciute potenzialmente osservabili o bonus per aree non visitate, per evitare minimi locali semantici prematuri |
| $\alpha,\; \beta,\; \gamma \ge 0$ | Coefficienti di compromesso non negativi | Regolano rispettivamente intensità della guida semantica, penalità di percorso e preferenza per la copertura esplorativa; quando il bersaglio è probabilmente vicino si privilegia $V_{\text{sem}}$, mentre nelle fasi iniziali in grandi ambienti ciechi vanno preservati vincoli adeguati su $I_{\text{exp}}$ e $C_{\text{geo}}$ |

> **Verifica pratica su sola CPU**: per confrontare di persona «ciclo infinito senza penalità di visita vs penalità per frequenza di visita vs guardia indipendente anti-ciclo e arresto onesto» nonché la ripianificazione Dijkstra con chiusura dinamica dei passaggi, eseguire direttamente la sandbox correlata a zero dipendenze [Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox).

### 3.2 Pianificazione di waypoint zero-shot con VLM, VLA video e integrazione a conoscenza aperta \{#vlm-vla-paradigms}

Quando la scena cambia rapidamente, quando si vuole evitare il peso di una pipeline di ricostruzione 3D completa, oppure quando si desidera che un modello risponda end-to-end da flusso video a più compiti di navigazione, la comunità ha esplorato un secondo insieme di paradigmi:

| Lavoro rappresentativo | Sede e arXiv | Contratto Ingresso → Uscita | Dipendenza dalla mappa | Meccanismo centrale e compromessi architetturali |
| :--- | :--- | :--- | :--- | :--- |
| **NavGPT** | AAAI 2024 · [arXiv:2305.16986](https://arxiv.org/abs/2305.16986) | Osservazioni panoramiche testualizzate + storia + waypoint candidati → ragionamento linguistico esplicito e azione discreta | Dipende da grafo discreto di viste candidate | Dimostrazione pionieristica del ragionamento esplicito zero-shot di LLM e tracciabilità decisionale; limitato dalla perdita informativa nella descrizione testuale e dalla latenza di inferenza |
| **NavGPT-2** | ECCV 2024 · [arXiv:2407.12366](https://arxiv.org/abs/2407.12366) | Feature visive di osservazione + istruzione + stato del grafo → testo di ragionamento interpretabile e predizione d'azione della politica | Dipende da rete di politica su struttura a grafo | Allinea le osservazioni visive verso un LLM congelato abbinandolo a una rete di navigazione dedicata, riducendo il divario rispetto ai modelli VLN specialistici pur conservando l'interpretabilità |
| **NaVid** | RSS 2024 · [arXiv:2402.15852](https://arxiv.org/abs/2402.15852) | Flusso video RGB monoculare egocentrico online + istruzione linguistica → azioni di navigazione continua di basso livello | **Nessuna mappa, nessuna profondità, nessun waypoint predefinito** | Rappresentante della navigazione puramente visiva monoculare basata su VLM/VLA video; elimina dipendenze da profondità ed estrinseci, ma stima di scala monoculare e memoria di backtracking su grandi distanze restano impegnative |
| **NaVILA** | RSS 2025 · [arXiv:2412.04453](https://arxiv.org/abs/2412.04453) | Flusso video + linguaggio naturale → comandi spaziali intermedi in linguaggio (es. avanza di una certa distanza / ruota di un certo angolo) → **controllo di andatura RL di basso livello** | **Nessuna mappa globale preesistente** | Progettato espressamente per robot su gambe per disaccoppiare «VLA semantico lento e controllo dinamico veloce», evitando che un grande modello generi direttamente coppie articolari ad alta frequenza causando instabilità |
| **Uni-NaVid** | RSS 2025 · [arXiv:2412.06224](https://arxiv.org/abs/2412.06224) | Flusso video RGB monoculare online + istruzioni multi-compito → azioni di navigazione unificate di basso livello | **Nessuna mappa, nessuna profondità, nessun waypoint predefinito** | Applica unione online dei token per comprimere feature video spazio-temporali ridondanti, unificando in un solo modello VLN, ObjectNav, EQA e inseguimento di persone |
| **OK-Robot** | RSS 2024 · [arXiv:2401.12202](https://arxiv.org/abs/2401.12202) | Query oggettuale in linguaggio naturale + scansione/osservazione RGB-D → primitive di navigazione + presa e posa a insieme aperto | Memoria spaziale leggera a vocabolario aperto | Rappresentante dell'approccio **Systems-first**: senza riaddestramento end-to-end sul compito, compone modularmente rilevatori a vocabolario aperto/VLM, navigazione e primitive di presa per pick-and-place zero-shot domestico |

> **Approfondimento dedicato alle frontiere**: per gli autori verificati e la separazione delle licenze di codice/dati/modelli di **NaVILA**, **Uni-NaVid**, **StreamVLN** e **InternVLA-N1 / DualVLN**, le formule concettuali di complessità del contesto e cache KV, la matrice di compromesso tra le tre generazioni di navigazione e i fallback di sicurezza a lungo orizzonte, si veda il nuovo capitolo dedicato [Modelli fondazionali VLA e VLN in streaming per la navigazione incarnata](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models).

**Tabella rapida per la scelta ingegneristica**:

| Vincolo ingegneristico / Scenario target | Linea tecnologica prioritaria | Motivazione principale |
| :--- | :--- | :--- |
| Mappatura stabile e LiDAR/RGB-D già disponibili, riutilizzo frequente tra più stanze o piani | **Grafo di scena semantico 3D gerarchico** (Hydra · ConceptGraphs · HOV-SG) + Nav2 | Memoria persistente e verificabile, facilmente integrabile con evitamento ostacoli deterministico e pianificazione dei compiti (es. SayPlan) |
| Ingresso in ambienti interni sconosciuti senza scansione offline, ricerca di oggetti a semantica aperta | **Esplorazione semantica delle frontiere** (VLFM) + pianificatore locale | Nessun bisogno di mappa completa preventiva; la mappa di valore online comprime drasticamente l'esplorazione alla cieca |
| Disponibile solo camera RGB monoculare o necessità di ridurre la catena di calibrazione e profondità | **Navigazione VLA video** (NaVid · Uni-NaVid) o navigazione visiva a diffusione (NoMaD) | Riduce i costi di calibrazione sensori, ma richiede particolare attenzione a backtracking su lungo raggio, budget di frame rate e strato esterno anticollisione |
| Piattaforme ad alto rischio dinamico come quadrupedi o umanoidi | **Interfaccia gerarchica a comandi/abilità intermedi** (paradigma NaVILA o Quaddle SmolVLA + CPG del sito) | Non far mai emettere coppie articolari ad alta frequenza da un grande modello a bassa frequenza; isolare protezione anticaduta e stabilità dell'andatura nello strato inferiore |
| Costruzione rapida di una dimostrazione completa in interni «trova + afferra» | **Composizione modulare a conoscenza aperta** (paradigma OK-Robot) + involucro contrattuale RUA | Sostituibile per singolo modulo e testabile in regressione separatamente, con isolamento dei guasti nettamente superiore a pesi end-to-end opachi |

### 3.3 Baseline riproducibile nel sito: Petoi Quaddle SmolVLA 450M e scomposizione gerarchica dei compiti \{#quaddle-baseline}

Oltre al confronto teorico, questo repository fornisce una baseline gerarchica reale di navigazione visione-linguaggio **interamente addestrabile per fine-tuning e valutabile in anello chiuso con 10 GB di VRAM** — **Petoi Quaddle SmolVLA 450M** (per la riproduzione completa si vedano [Capitolo 6: Architettura gerarchica VLA e ingegneria dei dati](/docs/practices/quadruped/quaddle-mujoco/vla-data), [Capitolo 7: Fine-tuning e aggregazione temporale (Temporal Ensembling)](/docs/practices/quadruped/quaddle-mujoco/vla-training), [Capitolo 8: Limite end-to-end e scomposizione dei compiti](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) e [Appendice B: Esperimenti negativi e tetto di accelerazione](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes), attualmente in cinese):

- **Architettura gerarchica a tre frequenze**: **SmolVLA 450M (`lerobot/smolvla_base`)** emette a **`10 Hz`** Skill Token discreti bidimensionali (`forward / steer_L / steer_R / stop`), passati a un **controllore di andatura CPG a lookup table a `50 Hz`** (corrispondente ai comandi OpenCat su robot reale `kwkF / ktrL / ktrR / kbalance`) per pilotare la **fisica a catena chiusa MuJoCo a `1 kHz`**. L'encoder visivo SigLIP e la dorsale linguistica VLM (circa 350M) restano congelati, mentre vengono adattati solo lo strato di proiezione e l'action expert Flow Matching (`99.88M` parametri addestrabili misurati).
- **Evidenze su 10 GB di VRAM e accelerazione di addestramento 8.2×**: `lerobot-train` standard con `batch_size = 4` occupa circa 5 GB di VRAM; con `batch_size = 32`, l'addestramento ordinario raggiunge un picco di `11.4 GB` VRAM e `509 ms/step`. Impiegando **cache offline delle feature visive congelate + forward con gradiente suddiviso + Flash SDPA + `torch.compile`**, **la durata del singolo passo di addestramento scende a `62.5 ms/step` (accelerazione 8.2× senza perdita, similarità coseno dei gradienti `0.996+`, picco di VRAM ridotto a `3.4 GB`)**. Si noti che `8.2×` riguarda la **velocità di passo in addestramento**, non la latenza di inferenza su edge.
- **Riepilogo misurato sulla scala di capacità L1–L4** (confronto trasversale nello stesso ambiente e con gli stessi seed):

| Livello del syllabus | Baseline puramente end-to-end | Soluzione gerarchica / con aggregazione temporale | Risultati misurati chiave e tracciabilità |
| :--- | :---: | :---: | :--- |
| **L1 Inseguimento istruzioni** | **100%** | — | La mappatura visione-linguaggio a singolo passo è naturalmente adatta a SmolVLA end-to-end ([Capitolo 7](/docs/practices/quadruped/quaddle-mujoco/vla-training), attualmente in cinese) |
| **L2 Navigazione visiva** (20 episodi) | `6 / 20` (30%, coda fissa 18k) | **`18 / 20` (90%)** | La sola aggiunta in valutazione di Temporal Ensembling stile ACT (`replan_steps = 5`, `k = 0.01`, senza riaddestramento) sale a `17 / 20` (85%, tre valutazioni indipendenti 17/17/16); integrando 48 episodi `seq-depart` con fine-tuning fino a 22k raggiunge `18 / 20` ([Capitolo 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) · [Appendice B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes), attualmente in cinese) |
| **L3 Navigazione con evitamento ostacoli** (bersaglio `< 12 cm`, collisione non-bersaglio `< 9 cm`) | `3 / 20` (15%, 200 episodi / 6k passi) → `2 / 20` (10%, 600 episodi / 12k passi) | **`16 / 20` (80%)** | Triplicare i dati produce un lieve calo; riutilizzare l'abilità L2 congelata montando un livello riflesso deterministico (ostacolo `< 15 cm` entro `±100°` anteriori → deviazione in sterzata per `0.8 s` e svuotamento della cache di aggregazione) sblocca il compito ([Capitolo 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition), attualmente in cinese) |
| **L4 Composizione condizionata** (fermati sul verde + prima rosso poi blu) | **`0 / 20` (0%)** | **`17 / 20` (85%)** | L'orchestratore deterministico scompone le fasi e invia le frasi native di addestramento: «fermati sul verde» `10 / 10`; «prima rosso poi blu» segmento rosso `10 / 10`, cambio fase `10 / 10`, segmento blu `7 / 10` (i 3 fallimenti residui sono diagnosticati come collo di bottiglia cinematico di sterzata ad ampio angolo sul lato debole dopo la partenza aderente al blocco, [Capitolo 8](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition), attualmente in cinese) |

:::caution[Confine esplicito delle informazioni privilegiate in simulazione: `bearing` e `dist`]
Nella baseline attuale di addestramento Quaddle, `observation.state` è `[4 angoli servo, vx, wz, bearing, dist]`, dove le ultime due componenti (angolo azimutale relativo `bearing` e distanza `dist` verso il bersaglio) sono calcolate in simulazione direttamente dalla verità geometrica. Nel trasferimento su hardware reale, queste due dimensioni devono essere sostituite da una **localizzazione per colore/tag tramite camera esterna dall'alto** oppure da un **inseguitore visivo di bordo del bersaglio** (per i dettagli si vedano [Capitolo 6](/docs/practices/quadruped/quaddle-mujoco/vla-data#observation) e [Capitolo 12: Identificazione di sistema e collaudo graduale](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance), attualmente in cinese).
:::

## 4. Architettura di orchestrazione RUA per la navigazione a lungo orizzonte \{#rua-orchestration}

Non appena la navigazione visione-linguaggio entra in scenari reali multi-stanza e a lunga esecuzione — in cui i sensori possono congelare la cache dei fotogrammi, l'odometria va alla deriva, i corridoi possono essere temporaneamente ostruiti e il modello superiore può andare in timeout o emettere istruzioni allucinate — collegare semplicemente una politica VLA o un VLM dentro un ciclo `while True` porta inevitabilmente all'instabilità. Allineandosi al [Capitolo 2 della teoria RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) e all'[architettura di inferenza asincrona edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), l'**architettura di orchestrazione RUA (Robot-Use Agent)** per la navigazione a lungo orizzonte disaccoppia nettamente cinque classi di responsabilità:

```mermaid
flowchart TB
    subgraph PLAN["Livello di pianificazione a bassa frequenza (LLM / VLM guidato da eventi · PlannerBackend)"]
        AGENT["Pianificazione semantica e arbitraggio anomalie: si risveglia solo all'avvio o su anomalie aperte<br/>whitelist allowed_actions · timeout=20 s · max_retries=0"]
    end

    subgraph HARNESS["Involucro deterministico di esecuzione Harness (fail-closed)"]
        QUEUE["Coda FIFO idempotente a scrittore singolo<br/>deduplicazione idempotency_key + lock ottimistico expected_state_version"]
        GATE["Gate rigidi di accesso<br/>età fotogramma ≤ 0.25 s · residuo localizzazione ≤ 0.045 m · controllo passaggio ostruito"]
        REFLEX["Livello riflesso locale (evitamento ostacoli L3)<br/>prelazione di aggiramento su ostacolo vicino + svuotamento cache di aggregazione all'uscita"]
        VERIFY["Verificatore indipendente (isolato fisicamente dall'esecutore)<br/>verifica origine/timestamp/colore + tolleranza d'arrivo 8.5 cm + zero collisioni"]
    end

    subgraph SKILL["Livello abilità atomiche VLN / VLA riutilizzabili (protocollo NavigationSkill)"]
        VLA["Abilità di esplorazione semantica / navigazione: reset / decide<br/>es. VLFM / waypoint semantici Nav2 / Quaddle SmolVLA / esperto deterministico"]
    end

    subgraph CTRL["Livello di controllo motorio ad alta frequenza di basso livello"]
        LOW["Controllo locale Nav2 / CPGStepper a 50 Hz / andatura RL<br/>deduplicazione e throttling seriale OpenCatBridge (min_interval_s=0.2 s)"]
    end

    ESTOP["Bypass E-stop con blocco esente da throttling (scavalca deduplica, throttling e lock di versione)<br/>stop / safe_stop / force=True · Watchdog · STO hardware"]
    LOG["Trace di audit in sola lettura (trace.json / opencat_tx.jsonl)"]

    AGENT -->|"Sotto-obiettivo con chiave idempotente e lock di versione"| QUEUE
    QUEUE --> GATE
    GATE -->|"Precondizioni superate"| VLA
    GATE -->|"FRAME_STALE / LOCALIZATION_DIVERGED"| AGENT
    GATE -->|"NO_VALIDATED_BYPASS (corridoio ostruito)"| ESTOP
    VLA -->|"Skill Token / waypoint"| REFLEX
    REFLEX --> LOW
    LOW -->|"Istantanea di osservazione con t_stamp originale"| VERIFY
    VERIFY -->|"Superato: avanza state_version"| AGENT
    VERIFY -->|"Anomalia recuperabile: ritentativo limitato / rilocalizzazione"| QUEUE
    VERIFY -->|"Non recuperabile: claimed=false"| ESTOP
    ESTOP -.->|"Accesso diretto a massima priorità"| LOW
    GATE -.->|"Scrittura append-only motivo di rifiuto"| LOG
    VERIFY -.->|"Scrittura append-only esito verifica"| LOG
```

### Confronto tra modalità di scheduling: `fixed` vs `step` vs `event` \{#scheduling-modes}

Nel sito, `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` implementa in parallelo tre modalità di scheduling sullo stesso modello di corridoio MuJoCo e sullo stesso verificatore indipendente (si vedano [Quaddle Capitolo 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) e [Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults), attualmente in cinese):

| Modalità di scheduling | Frequenza di attivazione della decisione superiore | Gate locali di età fotogramma / residuo di localizzazione | Risultati misurati su 30 episodi con iniezione di guasti (5 scenari × 2 seed × 3 modalità) |
| :--- | :--- | :---: | :--- |
| **`fixed` (regole fisse)** | Zero chiamate al modello, percorso fisso codificato | Attivi (`0.25 s` / `0.045 m`) | `blocked` `2/2` arresto sicuro; restanti 4 scenari **`8/8` completamento reale, zero falsi completamenti**, ma incapace di rispondere a variazioni di istruzioni in linguaggio aperto |
| **`step` (supervisione passo-passo totale)** | Interroga l'agente prima di ogni navigazione / scatto / chiusura | Disattivi (fiducia cieca nella risposta a singolo passo) | `blocked` `2/2` arresto sicuro; restanti 4 scenari solo **`2/8` superati realmente con `6` falsi completamenti fatali** (`drift`/`stale`/`combined` tutti falsi completamenti) |
| **`event` (Harness guidato da eventi)** | Risveglia l'agente solo all'avvio del compito o su anomalie aperte; controlli ad alta frequenza scaricati in locale | Attivi (`0.25 s` / `0.045 m`) | `blocked` `2/2` arresto sicuro; restanti 4 scenari **`8/8` completamento reale, zero falsi completamenti**, nessuna caduta e nessuna collisione nell'intero lotto, riducendo sensibilmente il numero di chiamate LLM |

- **Riferimento dell'anello chiuso a cinque livelli VLA-in-Harness**: nel test dry-run su CPU (`--suite vla_mission --task stop_on_green --skill-backend expert --seeds 7000 --inject-stale --export-opencat`, MuJoCo `3.16.0`), il compito supera la verifica in `10.5 s` (`verified: true`), il fotogramma scaduto iniettato di `0.85 s` viene intercettato esattamente 1 volta dal gate (`stale_rejects: 1`) con invio immediato e forzato di `stop`; le `85` invocazioni cumulative dell'abilità al livello `10 Hz`, filtrate da deduplicazione e throttling di `OpenCatBridge` (`min_interval_s = 0.2 s`), trasmettono sulla seriale solo `8` token validi, garantendo al contempo che `stop / safe_stop / stand` e `force=True` **scavalchino incondizionatamente il throttling** sotto la protezione dell'arresto di emergenza con blocco `estop()` e di `watchdog_timeout_s = 1.5 s` (sul robot reale resta indispensabile un circuito fisico indipendente di E-stop / STO).
- **Raccordo fluido con la manipolazione mobile**: incapsulando la navigazione visione-linguaggio in una `NavigationSkill` priva di effetti collaterali non dichiarati (dotata di `reset / decide` ed evidenze indipendenti a valle), il flusso si collega direttamente a valle alla catena completa «Navigate → Dock (stazionamento IRM) → visual servoing locale → Manipulate» di [Manipolazione coordinata base mobile + braccio robotico](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder).

## 5. Modalità di guasto tipiche e matrice delle contromisure ingegneristiche \{#failure-modes}

La tabella seguente organizza le sette classi di guasto più ricorrenti nella VLN e nella navigazione semantica a lungo orizzonte tra simulazione e robot reale, specificando cause fisiche/modellistiche, segnali diagnostici osservabili e contromisure deterministiche:

| Modalità di guasto | Causa fisica / di modello | Segnale diagnostico osservabile | Strategia deterministica di mitigazione e confini | Accesso di verifica correlato nel sito |
| :--- | :--- | :--- | :--- | :--- |
| **Occlusione prospettica (Occlusion)** | Campo visivo limitato della camera frontale, arredi / gambe dei tavoli / persone che coprono il bersaglio o altezza del sensore inferiore al piano | La confidenza del rilevatore crolla a intermittenza a zero, perdita ripetuta del bersaglio dietro gli spigoli, OSR stazionario e ritorni continui | Introdurre multi-vista o scansione attiva in imbardata (Active Perception), persistere i nodi osservati nello storico del grafo di scena 3D e ripiegare sull'esplorazione delle frontiere in assenza di visibilità invece di avanzare alla cieca | [Panoramica manipolazione mobile](/docs/practices/mobile-manipulation/placeholder) · [Estrinseci sensori e proiezione](/docs/foundations/perception/sensor-projection) |
| **Allucinazione semantica (falso positivo / bersaglio assente)** | Il rilevatore a vocabolario aperto o il VLM scambia un oggetto visivamente simile per il target, oppure il bersaglio non esiste affatto nell'area | Fallimento della seconda verifica ravvicinata dopo aver raggiunto la zona ad alto valore semantico, ritorni ripetuti su distrattori dello stesso colore, persistenza di `MARKER_UNCONFIRMED` | Applicare coerenza temporale su più fotogrammi e ri-verifica ravvicinata (doppia vista / ritaglio ad alta risoluzione), imponendo un budget massimo di tempo e tentativi per obiettivi irraggiungibili o assenti, con segnalazione onesta di mancato completamento all'esaurimento | [Quaddle Capitolo 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [RUA Capitolo 2](/docs/foundations/agentic-robotics/rua-runtime-and-safety) |
| **OSR alto e SR basso (arresto difettoso)** | Nella traiettoria i «frame di movimento» prevalgono di gran lunga sui «frame di arresto» creando squilibrio di classe; oppure inerzia di frenata e latenza di localizzazione generano overshoot | **$\text{OSR} \gg \text{SR}$**, distribuzione dell'NE oscillante appena fuori dalla soglia di successo, il replay mostra il robot sfiorare e oltrepassare il bersaglio | Ponderare maggiormente i frame di transizione allo stop durante il campionamento; in fase di deploy inserire un criterio esplicito di distanza/conferma d'arrivo con rampa di decelerazione, affidando la verifica finale al Verifier indipendente sulla tolleranza di posa reale | [Sezione 2: diagnostica delle metriche](#metrics) · [Quaddle Capitolo 6](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese) |
| **Ciclo di esplorazione o oscillazione sul posto** | Finestra di contesto troppo corta che dimentica le zone già visitate; salti di direzione ai bordi degli action chunk che innescano blocchi di rotazione OOD; commutazione continua nella banda morta di prua | Traiettoria ad anello in aree ristrette, crollo dell'SPL a parità di SR, alternanza consecutiva di comandi di sterzata positivi e negativi | Introdurre griglia delle visite / marcatura delle frontiere esplorate e tempo minimo di permanenza per marcia (Quaddle adotta `0.4 s` di permanenza); attivare Temporal Ensembling stile ACT ai bordi dei chunk (`replan_steps = 5`, `k = 0.01`) | [Quaddle Capitolo 7](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese) · [Appendice B](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) (attualmente in cinese) |
| **Deriva dell'odometria / Fotogrammi obsoleti in cache** | Slittamento ruote o errore cumulato dell'andatura, coda camera che restituisce frame vecchi con sovrascrittura del timestamp lato ricezione | Picco di `t - t_stamp`, divergenza tra traiettoria reale e `odom`, comparsa di `FRAME_STALE` o `LOCALIZATION_DIVERGED`, falsi completamenti frequenti nel gruppo `step` senza gate | Vietato riscrivere il timestamp di acquisizione `t_stamp`; attivare gate fail-closed all'ingresso dell'Harness (es. soglie Quaddle di `0.25 s` età fotogramma e `0.045 m` residuo), arrestando immediatamente per rilocalizzare o arretrare e riacquisire al superamento | [Quaddle Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) · [ODO e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) |
| **Corridoio ostruito (`NO_VALIDATED_BYPASS`)** | Barriere dinamiche / porte chiuse / accumuli di oggetti interrompono il percorso originario senza alcuna deviazione sicura validata sulla mappa | Il pianificatore non trova soluzione, la Costmap si chiude per espansione letale, la macchina a stati attiva `route_blocked` | Vietato avanzare urtando alla cieca per tentativi non validati; attivare `safe_stop` esente da throttling, registrare `NO_VALIDATED_BYPASS` e segnalare onestamente `claimed = false` con la posizione del blocco al pianificatore o all'operatore | [Quaddle Capitolo 9](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese) · [Capitolo 10](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese) |
| **Degrado Sim2Real per cambio illuminazione o simulatore** | Slittamento cromatico, riflessi e ombre, differenze di inclinazione/intrinseci della camera, attrito al suolo e ritardi degli attuatori non modellati | Metriche nominali offline/in simulazione ma crollo dell'SR al cambio di ambiente o su robot reale, falsi positivi variabili con la temperatura colore | Aggiungere in addestramento data augmentation su luminosità / temperatura colore / ritaglio casuale e perturbazioni di posa camera; misurare sperimentalmente intrinseci, estrinseci e ritardo di frenata e rilasciare progressivamente dal banco prova tramite i quattro gate di accettazione | [Quaddle Capitolo 11](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) (attualmente in cinese) · [Capitolo 12](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese) |

## 6. Dichiarazione sui limiti di verifica e accessi a teoria e pratica \{#hands-on}

### 6.1 Dichiarazione sui limiti di verifica \{#verification-boundary}

:::note[Perimetro delle evidenze e limiti di verifica]
- Questa pagina costituisce una **rassegna sistematica, guida architetturale e sintesi delle evidenze interne al sito** sulla navigazione visione-linguaggio (VLN); **nel compito corrente non sono state eseguite nuove valutazioni in classifica su Habitat, Matterport3D, HM3D, RxR o GOAT-Bench**. Tutti i lavori esterni citati (Hydra, ConceptFusion, ConceptGraphs, HOV-SG, SayPlan, VLFM, NoMaD, NavGPT, NavGPT-2, NaVid, NaVILA, Uni-NaVid, OK-Robot) sono oggetto unicamente di un **confronto architetturale qualitativo** basato sui metadati verificati delle pubblicazioni primarie, senza assemblare punteggi incrociati tra protocolli differenti.
- Tutti i parametri ingegneristici quantitativi e i risultati sperimentali riportati (SmolVLA 450M, budget di VRAM `10 GB`, accelerazione di **addestramento** `8.2×` da `509 ms/step → 62.5 ms/step`, tassi di successo L1–L4, matrice di iniezione guasti su 30 episodi, età fotogramma `0.25 s`, residuo di localizzazione `0.045 m`, tolleranza `8.5 cm`, `NO_VALIDATED_BYPASS`, `timeout = 20 s` / `max_retries = 0`, `min_interval_s = 0.2 s` e `watchdog_timeout_s = 1.5 s`) sono tracciati rigorosamente ai capitoli di `docs/practices/quadruped/quaddle-mujoco/`, a `codes/practices/quadruped/quaddle-mujoco/harness/mission_runner.py` e a `opencat_bridge.py` (cfr. [RUA Capitolo 2 §5.4](/docs/foundations/agentic-robotics/rua-runtime-and-safety#watchdog-estop)).
- Come indicato al [§3.3](#quaddle-baseline), la politica VLA attuale di Quaddle include nelle osservazioni `bearing` e `dist` calcolati dalla verità geometrica di simulazione; prima del deployment su robot reale è indispensabile sostituirli con localizzazione visiva, eseguire l'identificazione di sistema (misurando velocità, decelerazione, spazio di frenata e ritardo di catena) e predisporre un circuito fisico indipendente di arresto di emergenza / Safe Torque Off (STO).
:::

### 6.2 Prerequisiti teorici, collegamenti tra moduli e accessi pratici \{#related-links}

- **Navigazione e pratica Harness riproducibili nel sito**:
  - [Sandbox di pianificazione VLN su grafo topologico semantico ed esplorazione anti-ciclo (sola CPU · 12 test unitari)](/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox)
  - [Modelli fondazionali VLA e VLN in streaming per la navigazione incarnata: NaVILA, Uni-NaVid, StreamVLN e InternVLA-N1](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models)
  - [Petoi Quaddle Capitolo 6: Architettura gerarchica VLA e ingegneria dei dati](/docs/practices/quadruped/quaddle-mujoco/vla-data) (attualmente in cinese)
  - [Petoi Quaddle Capitolo 7: Fine-tuning SmolVLA, accelerazione 8.2× e Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese)
  - [Petoi Quaddle Capitolo 8: Limite end-to-end dei VLA e scomposizione dei compiti (L3/L4)](/docs/practices/quadruped/quaddle-mujoco/vla-decomposition) (attualmente in cinese)
  - [Petoi Quaddle Appendice B: Esperimenti negativi ed evidenze sul tetto di accelerazione](/docs/practices/quadruped/quaddle-mujoco/vla-lab-notes) (attualmente in cinese)
  - [Petoi Quaddle Capitolo 9: Architettura Harness incarnata e separazione in cinque ruoli](/docs/practices/quadruped/quaddle-mujoco/robot-harness) (attualmente in cinese)
  - [Petoi Quaddle Capitolo 10: Iniezione di guasti, LLM intercambiabili e VLA-in-Harness](/docs/practices/quadruped/quaddle-mujoco/harness-vla-faults) (attualmente in cinese)
  - [Petoi Quaddle Capitolo 11: Protocollo OpenCat e bridge seriale](/docs/practices/quadruped/quaddle-mujoco/sim2real-opencat) (attualmente in cinese) · [Capitolo 12: Identificazione di sistema e collaudo graduale](/docs/practices/quadruped/quaddle-mujoco/sim2real-acceptance) (attualmente in cinese)
  - [CS123 Capitolo 7: Controllo linguistico (framework di invocazione strumenti LLM)](/docs/practices/quadruped/cs123/llm-control) (attualmente in cinese) · [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)
- **Fondamenti teorici e supporto di sistema**:
  - [Introduzione ai grandi modelli multimodali (VLM)](/docs/foundations/vlm/intro) · [Introduzione all'evoluzione dei VLA](/docs/foundations/vla/vla-intro) · [Deployment edge a bassa latenza e architettura asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
  - [Panoramica su RUA e Agentic Robotics](/docs/foundations/agentic-robotics/intro) · [Da VLA a RUA](/docs/foundations/agentic-robotics/from-vla-to-rua) · [Runtime a bassa latenza, contratti MCP e barriere di sicurezza](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Building ed Evolving degli agenti](/docs/foundations/agentic-robotics/building-and-evolving-agents)
  - [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection)
- **Collegamenti con i moduli adiacenti del percorso**:
  - [← Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder) · [← Mappatura e navigazione autonoma in pratica (SLAM + Nav2)](/docs/practices/mobile-manipulation/navigation-basics/placeholder) · [Manipolazione coordinata base mobile + braccio robotico →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
