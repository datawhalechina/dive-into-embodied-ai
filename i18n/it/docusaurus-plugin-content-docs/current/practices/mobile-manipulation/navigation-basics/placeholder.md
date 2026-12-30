---
title: "Mappatura e navigazione autonoma in pratica (SLAM + Nav2)"
sidebar_position: 2
displayed_sidebar: practicesMobileManipulationSidebar
description: "Guida ingegneristica alla navigazione autonoma basata su ROS 2 Jazzy + SLAM Toolbox + Nav2: albero delle coordinate REP-105 e sincronizzazione temporale, mappatura SLAM e serializzazione posegraph, localizzazione AMCL KLD, plugin Costmap 2D e matematica dell'inflazione esponenziale, pianificatori globali/locali Nav2 (NavFn / Smac / RPP / DWB / MPPI), orchestrazione ad albero di comportamento BehaviorTree.CPP e checklist diagnostica ad alta frequenza."
---

# Mappatura e navigazione autonoma in pratica (SLAM + Nav2)

Portare un robot mobile in modo sicuro, stabile e ripetibile dal punto A al punto B costituisce il fondamento geometrico della navigazione visione-linguaggio (VLN) e della manipolazione mobile (Mobile Manipulation). Se la localizzazione di base subisce deriva, i timestamp risultano disallineati, la mappa dei costi (costmap) accumula residui fantasma o i comportamenti di recupero urtano l'ambiente, anche il modello di linguaggio ad alto livello o la strategia di presa più avanzata fallirà prima di raggiungere l'obiettivo.

Questa guida segue come filo conduttore ingegneristico **ROS 2 (convenzioni sintattiche Jazzy) + SLAM Toolbox + Nav2**, analizzando il flusso dati della navigazione autonoma, l'albero delle coordinate e la sincronizzazione temporale, il ciclo chiuso di mappatura/localizzazione, i plugin di Costmap 2D e la matematica dei costi di inflazione, i criteri di scelta di pianificatori globali e controllori locali con le trappole di taratura YAML, l'orchestrazione tramite albero di comportamento predefinito (`BehaviorTree.CPP`) e i metodi di diagnostica ad alta frequenza.

> **Nota sui nomi dei plugin in ROS 2 Jazzy**: a partire da ROS 2 Jazzy, i nomi dei plugin nei file di parametri di Nav2 utilizzano in modo uniforme il namespace con doppio due punti (ad esempio `nav2_smac_planner::SmacPlannerHybrid`), al posto della notazione con barra delle versioni precedenti (Iron e anteriori, `nav2_smac_planner/SmacPlannerHybrid`). Quando si migra un file YAML tra versioni diverse, occorre verificare prioritariamente i separatori dei plugin e le eventuali ridenominazioni dei parametri.

---

## 1. Flusso dati standard e albero delle coordinate nella navigazione autonoma \{#nav2-pipeline}

La navigazione autonoma non è un singolo algoritmo, bensì una rete di server ad anello chiuso collegati tramite **albero delle coordinate `tf2` + mappa dei costi a due livelli + albero di comportamento asincrono**. Il flusso dati tipico a runtime è illustrato di seguito:

```mermaid
flowchart LR
    subgraph SENS["Sensori e stima di stato"]
        S["Sensori<br/>LiDAR / Camera di profondità / IMU / Encoder ruote"]
        EKF["Odometria / Fusione EKF<br/>robot_localization<br/>Pubblica odom → base_link e /odom"]
        LOC["Localizzazione / Mappatura<br/>SLAM Toolbox o AMCL<br/>Pubblica map → odom"]
    end

    subgraph MAP["Livello delle mappe dei costi (Costmap 2D)"]
        GCM["Global Costmap<br/>Sistema map · Mappa statica + Ostacoli + Inflazione"]
        LCM["Local Costmap<br/>Sistema odom · Finestra scorrevole + Ostacoli/Voxel + Inflazione"]
    end

    subgraph NAV["Nucleo di pianificazione e orchestrazione Nav2"]
        BT["BT Navigator<br/>BehaviorTree.CPP<br/>Ripianificazione periodica e recupero a livelli"]
        PS["Planner Server<br/>NavFn / SmacPlannerHybrid"]
        CS["Controller Server<br/>RPP / DWB / MPPI"]
    end

    subgraph POST["Post-elaborazione velocità e barriere di sicurezza"]
        VS["Velocity Smoother<br/>Limitazione inviluppo velocità/accelerazione"]
        CM["Collision Monitor<br/>Intercettazione poligono/nuvola di punti a corto raggio"]
        BASE["Controllo di basso livello base / robot su gambe"]
    end

    S --> EKF
    S --> LOC
    S --> GCM
    S --> LCM
    EKF -->|"odom → base_link"| LOC
    EKF -->|"odom → base_link"| LCM
    LOC -->|"map → odom"| GCM
    GCM --> PS
    LCM --> CS
    BT -->|"ComputePathToPose"| PS
    PS -->|"Path globale"| BT
    BT -->|"FollowPath"| CS
    CS -->|"cmd_vel_nav"| VS
    VS -->|"cmd_vel_smoothed"| CM
    CM -->|"cmd_vel"| BASE
    EKF -.->|"Feedback di stato"| CS
    CM -.->|"Allerta collisione / arresto"| BT
```

### 1.1 Albero a singolo genitore REP-105 e sincronizzazione temporale multifrequenza \{#rep105-tf2}

La navigazione in ROS 2 segue rigorosamente la convenzione dei sistemi di riferimento **REP-105** (per i concetti di base si veda [Gestione delle trasformazioni di coordinate tf2](/docs/foundations/robotics-and-ros2/tf2), attualmente in cinese). Comprendere la suddivisione dei ruoli tra le due trasformazioni dinamiche è il primo passo per diagnosticare problemi di «deriva, sdoppiamenti fantasma e salti»:

| Arco di trasformazione | Publisher tipico | Continuità e comportamento di deriva | Ruolo nello stack di navigazione |
| :--- | :--- | :--- | :--- |
| **`odom → base_link`** | Odometria su ruote/piedi o EKF `robot_localization` (fusione IMU) | **Localmente continua e fluida, ma accumula inevitabilmente deriva nel lungo periodo** | Sostiene la finestra scorrevole della Local Costmap e l'inseguimento ad alta frequenza del controllore locale, evitando che salti di correzione della localizzazione interrompano i comandi di velocità |
| **`map → odom`** | SLAM Toolbox (modalità mappatura/localizzazione) o AMCL | **Elimina la deriva globale accumulata, ma ammette piccoli salti discreti** | Ancora la mappa statica globale, i waypoint obiettivo e la Global Costmap allo spazio fisico reale |
| **`base_link → <sensor>`** | `robot_state_publisher` (URDF) o broadcaster statico | Parametri estrinseci rigidi fissi (in presenza di un braccio robotico si estende verso `arm_base → ... → end_effector`) | Proietta con precisione scansioni laser, nuvole di punti di profondità e osservazioni IMU nel sistema del corpo e della mappa |

**Vincolo rigido dell'albero a singolo genitore in `tf2`**: in `tf2` ciascun sistema di riferimento figlio **può avere un solo nodo padre**. Tra gli errori ingegneristici ricorrenti figurano:
1. **Doppio broadcaster in contesa su `map → odom`**: avviare contemporaneamente `slam_toolbox` e `amcl` (oppure eseguire due nodi di fusione odometrica che pubblicano entrambi `odom → base_link`) provoca violenti strappi e sfarfallii tra scansione laser e modello del robot in RViz;
2. **Inversione di direzione o segno sugli estrinseci multi-ramo**: invertire la rotazione o il segno di `base_link → lidar_link` (si veda [Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection)) viene amplificato sugli angoli lontani delle pareti in uno sdoppiamento evidente (un errore estrinseco di imbardata $\delta$ produce alla distanza $d$ uno scostamento laterale pari circa a $d\tan\delta$).

**Timestamp a frequenze diverse e rischi di `transform_tolerance`**: LiDAR, camere di profondità, IMU e odometria campionano a frequenze proprie e arrivano in modo asincrono su DDS (si veda [ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation)). Tutti i messaggi si affidano a `header.stamp` per interrogare per interpolazione nel buffer `tf2` la posa all'istante corrispondente:
- **Sorgenti di clock incoerenti**: dimenticare di uniformare `use_sim_time: true` in simulazione oppure non abilitare la sincronizzazione NTP/PTP su configurazioni multi-macchina reali genera immediatamente errori `Extrapolation into the future/past`, causando lo scarto delle nuvole di punti o la pausa del controllore;
- **`transform_tolerance` troppo piccolo** (valore predefinito in Nav2 Costmap: `0.3` s): in presenza di brevi picchi CPU o perdita di pacchetti di rete provoca frequenti timeout TF, arresti e tentativi ripetuti;
- **`transform_tolerance` troppo grande**: elimina solo in apparenza gli avvisi, ma applica silenziosamente **pose obsolete** alle nuove scansioni laser — durante una rotazione rapida sul posto (velocità angolare $\omega$), anche un breve ritardo $\Delta t$ proietta una parete a distanza $d$ con uno sfasamento di circa $d\,\omega\,\Delta t$, disegnando nella costmap «muri fantasma» ad arco.

> **Regola ingegneristica**: garantire innanzitutto che la sorgente temporale sia monotona e coerente e che `odom` e gli estrinseci siano calibrati correttamente; solo allora valutare se allargare moderatamente `transform_tolerance`. **Non usare mai una tolleranza elevata per mascherare ritardi reali di clock o blocchi di processo**.

---

## 2. Ciclo chiuso di mappatura SLAM e localizzazione AMCL \{#slam-localization}

Prima di mettere in servizio la navigazione occorre definire con chiarezza la strategia operativa: **in fase di mappatura** serve costruire la mappa e correggere simultaneamente la deriva (SLAM), mentre **in esercizio ordinario** si sceglie una sola via tra `map_server` + **AMCL** (su mappa a griglia statica) oppure **SLAM Toolbox in modalità localizzazione** (su grafo delle pose serializzato). Entrambi i percorsi **pubblicano `map → odom` ed è severamente vietato attivarli in parallelo**.

### 2.1 Mappatura online e serializzazione del grafo delle pose (SLAM Toolbox) \{#slam-toolbox}

**SLAM Toolbox** è la soluzione di SLAM laser 2D più diffusa nella comunità ROS 2 e adotta internamente una chiara separazione tra front-end e back-end:
- **Front-end (Scan Matching)**: utilizza la trasformazione `odom` come stima iniziale ed esegue scan matching per correlazione o ottimizzazione tra scansioni laser di fotogrammi chiave adiacenti, stimando la posa relativa e attenuando gli errori di slittamento a breve termine delle ruote;
- **Back-end (ottimizzazione del grafo delle pose e chiusura del ciclo / loop closure)**: memorizza le pose dei fotogrammi chiave come nodi e i vincoli di scan matching e odometria come archi; quando il robot torna in un'area già esplorata ricerca candidati di chiusura del ciclo (loop closure) e, una volta validati, avvia un'ottimizzazione non lineare globale per assorbire in un colpo solo la deriva accumulata di traslazione e orientamento.

**Confine critico tra formati di file (`.pgm/.yaml` vs `.posegraph/.data`)**:

| Metodo di salvataggio | File generati | Conserva il grafo delle pose? | Scenario d'uso | Limitazioni |
| :--- | :--- | :--- | :--- | :--- |
| **`save_map` / `map_saver_cli`** | `<name>.pgm` + `<name>.yaml` | **No (esportazione con perdita)** | Mappa a griglia statica per `nav2_map_server` + `AMCL` | Perde tutte le scansioni storiche e la topologia del grafo; **non può essere usata per continuare la mappatura né per la modalità localizzazione di `slam_toolbox`** |
| **`/slam_toolbox/serialize_map`** | `<name>.posegraph` + `<name>.data` | **Sì (serializzazione senza perdita)** | Ripresa della mappatura, fusione di mappe oppure `mode: localization` di `slam_toolbox` (localizzazione elastica su finestra scorrevole del grafo) | Va passato a `map_file_name` omettendo l'estensione; la dimensione cresce con l'area mappata e il numero di fotogrammi chiave |

**Accorgimenti operativi in mappatura e modi di guasto degenerati tipici**:
1. **Ridurre la velocità angolare e chiudere i cicli**: durante la mappatura ridurre deliberatamente la velocità angolare di sterzata e la velocità lineare massima, tornando al punto di partenza dopo aver percorso ciascuna stanza per attivare almeno una chiusura del ciclo netta, limitando la distorsione da moto delle scansioni e l'inclinazione accumulata;
2. **Corridoio lungo degenerato (sotto-vincolato geometricamente)**: in un ambiente degenerato (es. corridoio privo di riferimenti, con pareti parallele lisce e assenza di stipiti o sporgenze), un LiDAR 2D puro perde osservabilità lungo l'asse longitudinale; lo scan matching del front-end tende a «slittare e comprimere» il corridoio (accorciandolo o allungandolo), rendendo necessario un contributo odometrico/IMU più affidabile oppure riferimenti visivi o catarifrangenti aggiuntivi;
3. **Facciate in vetro, specchi e pavimenti riflettenti**: i fasci laser attraversano il vetro trasparente colpendo oggetti esterni oppure si riflettono sugli specchi creando pareti virtuali che sporcano la mappa a griglia — occorre ripulire la mappa statica in post-elaborazione o affiancare sensori complementari (profondità/ultrasuoni) e proteggersi in tempo reale a runtime con lo strato locale degli ostacoli;
4. **Pedoni dinamici densi**: passanti temporanei o carrelli mobili presenti durante la mappatura, se fissati nella mappa statica, costringeranno il pianificatore globale a deviazioni permanenti; conviene mappare in fasce a bassa interferenza oppure pulire manualmente il file `.pgm` e gestire la finestra in `localization`.

### 2.2 Localizzazione adattiva su mappa nota (AMCL) \{#amcl}

La **localizzazione adattiva Monte Carlo (`AMCL`)** approssima la distribuzione a posteriori della posa del robot nella `map` nota, $p(x_t, y_t, \theta_t \mid z_{1:t}, u_{1:t}, m)$, mediante un insieme di particelle pesate, ciclando tra «campionamento predittivo dal modello di moto → pesatura tramite verosimiglianza dell'osservazione laser → ricampionamento».

- **Campionamento adattivo delle particelle KLD**: basato sulla distanza di Kullback-Leibler (KLD), misura la copertura delle celle dello spazio degli stati occupate dalle particelle — quando l'incertezza è elevata (avvio o rilocalizzazione su ampia scala) espande dinamicamente il numero di particelle verso `max_particles` (predefinito in Nav2: `2000`), mentre a convergenza raggiunta lo riduce fino a `min_particles` (predefinito: `500`) risparmiando calcolo. **Nota sui parametri tra versioni**: i parametri `kld_err` / `kld_z` di ROS 1 sono stati rinominati in Nav2 `AMCL` in **`pf_err`** (predefinito `0.05`) e **`pf_z`** (predefinito `0.99`).
- **Rumore del modello di moto odometrico (`alpha1`–`alpha4`)**: in linea con la definizione ufficiale Nav2 (tutti con valore predefinito `0.2`):
  - `alpha1`: **rumore rotazionale indotto dalla rotazione** (da aumentare se in rotazione sul posto la dispersione angolare delle particelle è troppo stretta);
  - `alpha2`: **rumore rotazionale indotto dalla traslazione** (da verificare se in marcia rettilinea l'orientamento deriva);
  - `alpha3`: **rumore traslazionale indotto dalla traslazione** (stima la dispersione longitudinale avanti/indietro durante la marcia rettilinea);
  - `alpha4`: **rumore traslazionale indotto dalla rotazione** (stima l'oscillazione del centro di traslazione durante la rotazione sul posto);
  - (Le basi omnidirezionali includono anche il termine trasversale `alpha5`.) *Attenzione: aumentare i parametri `alpha` rappresenta soltanto rumore stocastico reale e non può correggere errori sistematici come diametro ruote errato o inversione del segno IMU.*
- **Modelli di verosimiglianza laser (`laser_model_type`)**:
  - `"likelihood_field"` (predefinito in Nav2): precalcola il campo di distanza dall'ostacolo più vicino sulla mappa e valuta gli estremi dei raggi per lookup in tabella, offrendo un profilo regolare e basso costo computazionale;
  - `"likelihood_field_prob"`: estende il campo di distanza con il salto dei fasci (beam skipping), risultando più robusto in presenza di ampi ostacoli temporanei non mappati (come scatoloni appena spostati);
  - `"beam"`: modello fisico classico raggio per raggio a mistura, più dettagliato sulle occlusioni ma sensibilmente più oneroso, per cui nella pratica si preferiscono i primi due.
- **Rilocalizzazione iniziale e problema del robot rapito (kidnapped robot)**: all'avvio `AMCL` si affida a `set_initial_pose` oppure al topic `/initialpose` pubblicato da RViz per ricevere la distribuzione iniziale; se il punto di partenza è del tutto ignoto, si può invocare il servizio `/reinitialize_global_localization` per spargere le particelle sull'intera mappa e ruotare lentamente fino a convergenza. Per il recupero dopo spostamento manuale del robot (problema del robot rapito), `recovery_alpha_slow` e `recovery_alpha_fast` (entrambi predefiniti a `0.0`, cioè disattivati) iniettano particelle casuali al crollo della verosimiglianza media — **vanno però attivati con cautela in corridoi d'ufficio o corsie di magazzino altamente simmetrici**, dove anche un'occlusione occasionale può far saltare le particelle verso una zona simmetrica errata.

### 2.3 Flusso minimo di verifica per salvataggio mappa e passaggio alla localizzazione \{#slam-cli-checks}

Al termine della mappatura online è consigliabile esportare **sia** la mappa a griglia (per `AMCL`) **sia** il grafo delle pose serializzato (per conservare la possibilità di riprendere la mappatura e usare `slam_toolbox` in modalità localizzazione):

```bash
# 1. Esporta la mappa a griglia statica (genera .pgm e .yaml senza specificare estensione)
ros2 run nav2_map_server map_saver_cli -f ~/maps/lab_map

# 2. Esporta la mappa a griglia tramite servizio SLAM Toolbox (opzionale, equivalente al passo 1)
ros2 service call /slam_toolbox/save_map slam_toolbox/srv/SaveMap \
  "{name: {data: '/abs/path/to/lab_map'}}"

# 3. Serializza senza perdita l'intero grafo delle pose (genera .posegraph e .data per ripresa/localizzazione)
ros2 service call /slam_toolbox/serialize_map slam_toolbox/srv/SerializePoseGraph \
  "{filename: '/abs/path/to/lab_map'}"

# 4. Verifica topologia dell'albero TF (un solo padre, nessun doppio broadcaster) e posa in tempo reale
ros2 run tf2_tools view_frames
ros2 run tf2_ros tf2_echo map base_link

# 5. Verifica Durability QoS latched di /map (deve essere transient_local) e frequenza laser
ros2 topic info /map --verbose
ros2 topic hz /scan
```

Passando alla **modalità localizzazione di SLAM Toolbox** (in sostituzione di `map_server + amcl`), occorre indicare esplicitamente nel file dei parametri `map_file_name` privo di estensione:

```yaml
slam_toolbox:
  ros__parameters:
    mode: localization
    map_file_name: /abs/path/to/lab_map  # Omettere i suffissi .posegraph / .data e non passare .yaml
    map_start_at_dock: false             # Abbinare eventualmente a map_start_pose o RViz /initialpose
```

---

## 3. Plugin della mappa dei costi (Costmap 2D) e matematica dell'inflazione \{#costmap-controllers}

Nav2 utilizza **`nav2_costmap_2d`** per fondere la mappa statica e le osservazioni dei sensori in tempo reale in una griglia discreta di costi, consentendo a pianificatori e controllori query di collisione rapide ed evitamento ostacoli basato sul gradiente.

### 3.1 Ruoli della Costmap a due livelli e stack dei plugin \{#costmap-layers}

| Aspetto | Global Costmap (mappa dei costi globale) | Local Costmap (mappa dei costi locale) |
| :--- | :--- | :--- |
| **Sistema di riferimento `global_frame`** | `map` (ancoraggio globale) | `odom` (continua e priva di salti, evita interruzioni del controllo) |
| **Modalità finestra `rolling_window`** | `false` (copre l'intera mappa statica) | `true` (finestra scorrevole locale ad alta frequenza centrata sul robot) |
| **Destinatario** | `planner_server` (calcolo del percorso globale di riferimento) | `controller_server` (evitamento ostacoli dinamici e rifinitura locale) |
| **Stack tipico dei plugin** | `StaticLayer` → `ObstacleLayer` / `VoxelLayer` → `InflationLayer` | `VoxelLayer` / `ObstacleLayer` → `InflationLayer` (di solito senza `StaticLayer`) |

Responsabilità e limiti dei plugin principali:
1. **`nav2_costmap_2d::StaticLayer`**: si sottoscrive a `/map` (QoS `transient_local`) caricando pareti e strutture fisse; se `track_unknown_space: true`, le aree sconosciute restano marcate `255` e il parametro `allow_unknown` del pianificatore determina se è consentito esplorarle.
2. **`nav2_costmap_2d::ObstacleLayer`**: elabora scansioni laser 2D (`LaserScan`), occupandosi sia della marcatura degli ostacoli (marking) sia della pulizia dello spazio libero lungo i raggi (clearing). Il limite intrinseco è mantenere solo un'occupazione planare — non distingue un «bordo di tavolo sospeso» da un «telaio aperto sotto cui il robot può passare».
3. **`nav2_costmap_2d::VoxelLayer`**: mantiene colonne di voxel 3D proiettandole verso il basso su una griglia di costi 2D, adatto a camere di profondità e nuvole di punti 3D. Parametri chiave:
   - `min_obstacle_height` / `max_obstacle_height`: filtrano il rumore del pavimento e soffitti o lampadari;
   - `z_resolution` (predefinito `0.2` m) e `z_voxels` (predefinito `10`; a causa della rappresentazione compatta a bitmask sottostante, il **limite massimo rigido è `16`**);
   - `mark_threshold` (predefinito `0`): numero minimo di voxel occupati nella stessa colonna verticale prima di proiettare un ostacolo sul piano 2D, utile per filtrare outlier isolati di profondità.
   - **Vantaggio del clearing a raggi 3D**: una camera di profondità inclinata verso il basso ripulisce con precisione tramite raggi tridimensionali sedie o pedoni usciti dal campo visivo o spostati, riducendo le mancate pulizie o gli errori tipici del piano `ObstacleLayer`. Con nuvole 3D dense multilinea e budget CPU ridotto, si può inoltre valutare il plugin esterno della comunità STVL (Spatio-Temporal Voxel Layer).
4. **`nav2_costmap_2d::InflationLayer`**: espande un cuscinetto di sicurezza a decadimento esponenziale attorno agli ostacoli letali in funzione della distanza euclidea, spingendo naturalmente il pianificatore lontano dagli spigoli delle pareti e riducendo i rischi di strisciamento.

### 3.2 Valori di costo in griglia e modello di decadimento esponenziale dell'inflazione \{#inflation-math}

In Nav2 `nav2_costmap_2d` ogni cella della griglia è codificata con un byte senza segno (`0–255`), con i seguenti significati verificati su `inflation_layer.hpp` e sulle costanti ufficiali:

| Nome costante | Valore della cella | Significato fisico |
| :--- | :--- | :--- |
| `FREE_SPACE` | `0` | Area completamente libera e transitabile |
| Banda a gradiente di inflazione | `1–252` | Zona a costo morbido oltre il raggio inscritto ma entro il raggio di inflazione (più alto vicino alle pareti) |
| `INSCRIBED_INFLATED_OBSTACLE` | `253` | **Zona di inflazione letale inscritta**: quando il centro del robot entra in questa cella, il suo cerchio inscritto collide necessariamente con l'ostacolo |
| `LETHAL_OBSTACLE` | `254` | **Cella di ostacolo letale**: presenza fisica effettiva di un ostacolo |
| `NO_INFORMATION` | `255` | Area sconosciuta (non ancora osservata dai sensori né coperta dalla mappa statica) |

Detta $d$ la distanza euclidea dal centro di una cella libera al centro della cella di ostacolo letale più vicina (nel calcolo discreto pari al numero di celle moltiplicato per la `resolution` della mappa), la funzione di costo `InflationLayer::computeCost` di Nav2 è:

$$
\begin{equation}\label{eq:nav2-inflation-cost}
\operatorname{cost}(d) =
\begin{cases}
254, & d = 0, \\
253, & 0 < d \le r_{\text{inscribed}}, \\
\left\lfloor 252\,e^{-\alpha\,(d - r_{\text{inscribed}})} \right\rfloor, & r_{\text{inscribed}} < d \le r_{\text{inflation}}, \\
0, & d > r_{\text{inflation}}.
\end{cases}
\end{equation}
$$

I simboli nell'equazione $\eqref{eq:nav2-inflation-cost}$ sono definiti come segue:

| Simbolo | Parametro Nav2 / Significato | Unità | Vincolo ingegneristico |
| :--- | :--- | :--- | :--- |
| $d$ | Distanza euclidea della cella dall'ostacolo letale più vicino | `m` | Il passo discreto dipende dalla `resolution` della Costmap |
| $r_{\text{inscribed}}$ | **Raggio inscritto** derivato automaticamente da `robot_radius` oppure dal poligono `footprint` + `footprint_padding` | `m` | Per robot poligonali occorre garantire che la geometria reale esterna coincida con `footprint` |
| $r_{\text{inflation}}$ | `inflation_radius` (raggio di azione dell'inflazione) | `m` | Deve essere almeno maggiore del raggio inscritto; su basi non circolari conviene coprire il raggio circoscritto (incluso `footprint_padding`) per ammortizzare le svolte |
| $\alpha$ | `cost_scaling_factor` (coefficiente di decadimento esponenziale) | `1/m` | $\alpha > 0$; il coefficiente `252` deriva da `INSCRIBED_INFLATED_OBSTACLE - 1 = 253 - 1` |
| $\operatorname{cost}(d)$ | Costo finale della cella dopo troncamento intero (`unsigned char`) | Adimensionale (`0–254`) | Se a $d = r_{\text{inflation}}$ non è ancora prossimo a `0`, si forma un gradino brusco di costo |

**Intuizione fisica di `cost_scaling_factor` ($\alpha$)**:
- **Aumentare $\alpha$** → la curva esponenziale decade più ripidamente, scendendo subito da `253` a costi bassi vicino alle pareti: adatto a **porte strette e passaggi angusti** (consente al robot di attraversarli), al prezzo di una minore «tendenza a centrarsi» lontano dai muri;
- **Diminuire $\alpha$** → decadimento lento e alone ad alto costo molto esteso: nei corridoi ampi mantiene il percorso ben centrato, ma nei varchi stretti somma i gradienti dei due lati alzando il costo al centro e innescando arresti ripetuti o fallimenti di pianificazione;
- **Verifica del gradino al bordo**: se $\alpha$ è troppo piccolo e $r_{\text{inflation}}$ troppo stretto, al confine $d = r_{\text{inflation}}$ l'equazione $\eqref{eq:nav2-inflation-cost}$ resta ben sopra `0`, creando una caduta brusca a zero che induce il controllore locale a oscillare «sfiorando» il bordo esterno della zona di inflazione.

**`footprint` vs `robot_radius` e ingombro dinamico nella manipolazione mobile**:
- Usare `robot_radius` solo per basi approssimativamente circolari e simmetriche; piattaforme rettangolari, con paraurti, sensori sporgenti o bracci robotici **devono usare il poligono `footprint`** (quando entrambi sono presenti, `footprint` prevale su `robot_radius`), abbinato a `footprint_padding` (predefinito `0.01` m) per un lieve margine di sicurezza;
- Quando l'inviluppo cambia in modo marcato tra postura ripiegata (Tuck) ed estesa del braccio, la Costmap di Nav2 supporta l'aggiornamento dinamico del poligono tramite il topic `~/footprint` (tenendo comunque presente che per sagome non circolari il raggio diagonale di rotazione supera nettamente il raggio inscritto, richiedendo controllo collisioni nelle svolte in passaggi stretti).

### 3.3 Configurazione YAML della Costmap e trappole del raytrace clearing \{#costmap-yaml}

Di seguito un **esempio di scheletro di configurazione in sintassi Jazzy** per `local_costmap` (i valori numerici vanno tarati su dimensioni reali della base, quota/portata dei sensori e risorse di calcolo, e non costituiscono un riferimento universale):

```yaml
local_costmap:
  local_costmap:
    ros__parameters:
      global_frame: odom
      robot_base_frame: base_link
      rolling_window: true
      width: 4
      height: 4
      resolution: 0.05
      update_frequency: 5.0
      publish_frequency: 2.0
      transform_tolerance: 0.3
      # Per basi non circolari usare il poligono footprint (vertici chiusi in ordine, in m), prevale su robot_radius
      footprint: "[[0.30, 0.22], [0.30, -0.22], [-0.30, -0.22], [-0.30, 0.22]]"
      footprint_padding: 0.02
      plugins: ["voxel_layer", "inflation_layer"]

      voxel_layer:
        plugin: "nav2_costmap_2d::VoxelLayer"
        enabled: true
        origin_z: 0.0
        z_resolution: 0.05
        z_voxels: 16           # Limite rigido Nav2: massimo 16 livelli (0.05 * 16 = 0.80 m di copertura verticale)
        mark_threshold: 0
        publish_voxel_map: false
        observation_sources: scan depth_points

        scan:
          topic: /scan
          data_type: "LaserScan"
          marking: true
          clearing: true       # Trappola: predefinito false; dimenticarlo lascia residui permanenti di ostacoli dinamici
          inf_is_valid: true   # Trappola: necessario se il LiDAR restituisce inf senza eco, altrimenti i raggi non puliscono
          min_obstacle_height: 0.05
          max_obstacle_height: 0.80
          obstacle_max_range: 3.0
          raytrace_max_range: 3.5   # Rispettare sempre obstacle_max_range < raytrace_max_range

        depth_points:
          topic: /camera/depth/points
          data_type: "PointCloud2"
          marking: true
          clearing: true
          min_obstacle_height: 0.08 # Leggermente sopra il suolo per evitare che il rumore obliquo marchi il pavimento
          max_obstacle_height: 0.78
          obstacle_max_range: 2.5
          raytrace_max_range: 3.0

      inflation_layer:
        plugin: "nav2_costmap_2d::InflationLayer"
        inflation_radius: 0.55      # Maggiore del raggio inscritto; consigliato coprire il raggio circoscritto (+ padding)
        cost_scaling_factor: 4.0
```

**Tre trappole silenziose più frequenti nella Costmap**:
1. **`clearing` predefinito a `false`**: scrivere solo `marking: true` dimenticando `clearing: true` lascia dietro ogni pedone di passaggio una scia permanente di «muri d'aria»;
2. **`obstacle_max_range >= raytrace_max_range`**: se un ostacolo viene marcato vicino al limite di portata ma la distanza di pulizia del raggio è più corta, quando l'ostacolo si sposta il raggio non riesce a «raggiungere» quella cella e il fantasma resta bloccato — mantenere sempre **`obstacle_max_range < raytrace_max_range`**;
3. **`inf` a fondo scala su `LaserScan` senza `inf_is_valid: true`**: molti LiDAR 2D restituiscono `inf` negli spazi aperti invece di un valore finito massimo; ignorando `inf` di default, i raggi rivolti verso un corridoio libero non eseguono mai il clearing. Al contempo non impostare `raytrace_max_range` oltre la portata valida del sensore, per evitare che vetri o rumore lontano cancellino pareti reali.

---

## 4. Pianificazione locale e orchestrazione con albero di comportamento Nav2 \{#local-controllers}

### 4.1 Confronto tra pianificatori globali e controllori locali \{#planner-controller-selection}

**Confronto tra pianificatori globali (`planner_server`)**:

| Nome plugin (Jazzy) | Meccanismo di ricerca | Vincoli cinematici | Scenari d'uso tipici |
| :--- | :--- | :--- | :--- |
| **`nav2_navfn_planner::NavfnPlanner`** | Dijkstra / A\* su griglia 2D (`use_astar`) | Nessun vincolo di raggio di sterzata né orientamento | Basi differenziali/omnidirezionali, sagome quasi circolari, prototipazione rapida |
| **`nav2_smac_planner::SmacPlannerHybrid`** | **Hybrid-A\*** in $\mathrm{SE}(2)$ (espansioni analitiche Dubin / Reeds-Shepp) | Supporta esplicitamente raggio minimo di curvatura, penalità di retromarcia e verifica collisioni con footprint non circolare | Veicoli Ackermann, inversioni in corridoi stretti, basi mobili eccentriche o con braccio |

**Confronto tra controllori locali (`controller_server`)**:

| Nome plugin (Jazzy) | Meccanismo centrale | Basi adatte | Punti di forza e limiti |
| :--- | :--- | :--- | :--- |
| **`nav2_regulated_pure_pursuit_controller::RegulatedPurePursuitController` (`Regulated Pure Pursuit (RPP)`)** | Inseguimento geometrico con lookahead circolare + riduzione velocità per curvatura e prossimità ostacoli | Differenziale / Ackermann | Leggerissimo, rettilinei e curve dolci molto fluidi; **manca di campionamento laterale attivo per aggirare ostacoli**, tendendo a rallentare o fermarsi in attesa di ripianificazione su blocchi temporanei |
| **`dwb_core::DWBLocalPlanner` (DWB)** | Campionamento discreto nello spazio delle velocità $(v_x, v_y, \omega_z)$, integrazione in avanti e selezione tramite somma pesata di **critic** | Differenziale / Omnidirezionale / Quadrupede | Modulare, interpretabile e ricco di esperienza comunitaria; con campionamento discreto e pesi in conflitto tende a vibrare nei passaggi stretti o bloccarsi in minimi locali |
| **`nav2_mppi_controller::MPPIController` (MPPI)** | MPC stocastico a orizzonte mobile basato su campionamento vettorializzato **CPU SIMD** (non richiede GPU dedicata), rollout parallelo di sequenze di controllo perturbate e fusione soft-minimum | Differenziale (`DiffDrive`) / Omnidirezionale (`Omni`) / Ackermann (`Ackermann`) | Continuità di traiettoria e aggiramento di ostacoli dinamici di norma superiori a DWB classico; il carico CPU cresce sensibilmente con `batch_size × time_steps` |

**Intuizione dell'aggiornamento di controllo soft-minimum in MPPI**: collegandosi al principio dell'ottimizzazione a orizzonte mobile di [5. Principi del controllore MPC](/docs/foundations/controllers/mpc), MPPI non richiede gradienti analitici della funzione obiettivo: esegue il rollout in avanti di $K$ (`batch_size`) sequenze di controllo rumorose $\{\mathbf{u}^{(k)}\}$ per $H$ (`time_steps`) passi, calcola tramite i critic il costo cumulativo $S_k$ di ogni traiettoria e sintetizza il comando ottimo con pesi Boltzmann / softmax:

$$
\begin{equation}\label{eq:nav2-mppi-update}
\mathbf{u}_t^* = \sum_{k=1}^{K} w_k\,\mathbf{u}_t^{(k)},
\qquad
w_k = \frac{\exp\!\left(-\frac{1}{\lambda}\bigl(S_k - S_{\min}\bigr)\right)}{\sum_{j=1}^{K}\exp\!\left(-\frac{1}{\lambda}\bigl(S_j - S_{\min}\bigr)\right)}
\end{equation}
$$

Significato dei simboli nell'equazione $\eqref{eq:nav2-mppi-update}$:
- $K$: dimensione del batch di campionamento (`batch_size`);
- $\mathbf{u}_t^{(k)}$: comando di controllo candidato della $k$-esima traiettoria al passo futuro $t$ (es. componenti di velocità lineare e angolare);
- $S_k$: costo totale della $k$-esima traiettoria sommato su tutti i critic attivi;
- $S_{\min} = \min_{j=1,\dots,K} S_j$: sottrazione del costo minimo per prevenire overflow numerici senza alterare la normalizzazione dei pesi;
- $\lambda > 0$: **parametro di temperatura (`temperature`)**. Più $\lambda$ è basso, più il peso si concentra sulle poche traiettorie a costo minimo (azioni più decise ma più inclini a oscillazioni); più $\lambda$ è alto, più i pesi si mediano su molte traiettorie candidate (moto più morbido e conservativo ma meno reattivo).

### 4.2 Scheletro dei parametri chiave DWB / MPPI e trappole di taratura \{#controller-yaml}

**Sintesi dei principali critic (funzioni di valutazione) di DWB**:
- `PathDist`: penalizza la distanza laterale della parte terminale della traiettoria dal percorso globale;
- `PathAlign`: penalizza il disallineamento tra posa/orientamento del robot e direzione tangente del percorso globale (un peso eccessivo sopprime la manovra di evitamento ostacoli);
- `GoalDist`: attrae il robot verso il punto obiettivo globale;
- `GoalAlign`: in prossimità della meta incoraggia l'allineamento frontale verso l'orientamento finale;
- `BaseObstacle`: interroga la Local Costmap penalizzando le traiettorie vicine o interne alle zone ad alto costo o letali;
- `RotateToGoal`: una volta raggiunta l'area entro `xy_goal_tolerance`, consente la rotazione sul posto per allinearsi all'orientamento finale (da calibrare per evitare rotazioni premature prima dell'arrivo);
- `Oscillation`: traccia la storia recente delle inversioni di segno delle velocità, penalizzando avanti/indietro o destra/sinistra ripetitivi privi di avanzamento.

Di seguito uno **scheletro di configurazione alternativo DWB / MPPI** per `controller_server` in Jazzy (i valori servono solo a illustrare la struttura e vanno calibrati sull'inviluppo dinamico reale della base e sul margine CPU a bordo):

```yaml
controller_server:
  ros__parameters:
    controller_frequency: 20.0
    controller_plugins: ["FollowPath"]

    # Opzione A: DWBLocalPlanner
    FollowPath:
      plugin: "dwb_core::DWBLocalPlanner"
      max_vel_x: 0.4
      max_vel_theta: 1.0
      acc_lim_x: 0.8
      acc_lim_theta: 1.5
      sim_time: 1.7
      critics: ["RotateToGoal", "Oscillation", "BaseObstacle", "GoalAlign", "PathAlign", "PathDist", "GoalDist"]
      BaseObstacle.scale: 0.02
      PathAlign.scale: 32.0
      PathDist.scale: 32.0
      GoalAlign.scale: 24.0
      GoalDist.scale: 24.0
      RotateToGoal.scale: 32.0

    # Opzione B: MPPIController (sostituisce FollowPath in alternativa all'Opzione A)
    # FollowPath:
    #   plugin: "nav2_mppi_controller::MPPIController"
    #   time_steps: 56
    #   model_dt: 0.05           # Orizzonte di predizione totale T = time_steps * model_dt = 2.8 s; tipicamente allineato a 1/controller_frequency
    #   batch_size: 2000
    #   iteration_count: 1
    #   motion_model: "DiffDrive" # Opzioni: DiffDrive / Omni / Ackermann
    #   temperature: 0.3
    #   vx_std: 0.2
    #   wz_std: 0.4
    #   vx_max: 0.5
    #   vx_min: -0.2
    #   wz_max: 1.5
    #   critics: ["ConstraintCritic", "CostCritic", "GoalCritic", "GoalAngleCritic", "PathAlignCritic", "PathFollowCritic", "PathAngleCritic", "PreferForwardCritic"]
```

**Trappole di taratura più frequenti**:
- **Conflitto tra pesi dei critic DWB**: se `PathAlign`/`PathDist` sovrastano `GoalDist`, davanti a un ostacolo temporaneo il robot preferisce bloccarsi sul posto anziché deviare; con `BaseObstacle.scale` troppo basso sfiora muri e spigoli, mentre troppo alto rifiuta di attraversare porte;
- **Disallineamento tra `model_dt` di MPPI e `controller_frequency`**: se il passo discreto di predizione in avanti differisce nettamente dal periodo di controllo reale, traiettoria predetta ed esecuzione sul robot vanno fuori fase provocando serpeggiamento in curva;
- **Squilibrio del rumore esplorativo in MPPI (`vx_std` / `wz_std`)**: troppo stretto non campiona manovre di disimpegno davanti a ostacoli a U o curve strette; troppo ampio fa oscillare la media a ogni iterazione, richiedendo un aumento di `batch_size` o un incremento moderato di `temperature`;
- **Ignorare la catena di post-elaborazione delle velocità e l'inviluppo di basso livello**: la catena predefinita in Nav2 Jazzy è `controller_server → cmd_vel_nav → velocity_smoother → cmd_vel_smoothed → collision_monitor → cmd_vel`. **Verificare sempre che i remap nel launch non entrino in conflitto** (evitando che due nodi pubblichino entrambi su `/cmd_vel` o che `collision_monitor` venga aggirato per errore). Collegandosi a controllori di locomozione RL di basso livello su quadrupedi o umanoidi, è inoltre indispensabile restringere `max_vel_*` / `acc_lim_*` entro l'inviluppo effettivamente tracciabile dalla politica sottostante, per evitare slittamenti o sovraelongazioni in sterzata.

### 4.3 Albero di comportamento predefinito BehaviorTree.CPP e strategie di recupero \{#behavior-tree}

`bt_navigator` in Nav2 orchestra «ripianificazione periodica + inseguimento locale + recupero a livelli» tramite **`BehaviorTree.CPP`**. La struttura di flusso di controllo dell'albero predefinito per navigazione a punto singolo `navigate_to_pose_w_replanning_and_recovery.xml` è la seguente (parametri dei sotto-nodi e sequenza esatta possono essere personalizzati negli XML di versione):

```mermaid
flowchart TB
    ROOT["RecoveryNode: NavigateRecovery<br/>(number_of_retries = 6)"]

    subgraph MAIN["Ramo principale: navigazione e ripianificazione periodica"]
        PIPE["PipelineSequence: NavigateWithReplanning"]
        RATE["RateController<br/>(tipicamente 1 Hz)"]
        REC_P["RecoveryNode: ComputePathToPose"]
        ACT_P["Action: ComputePathToPose<br/>Chiama Planner Server"]
        CLR_G["ClearEntireCostmap<br/>(global_costmap)"]
        REC_F["RecoveryNode: FollowPath"]
        ACT_F["Action: FollowPath<br/>Chiama Controller Server"]
        CLR_L["ClearEntireCostmap<br/>(local_costmap)"]
    end

    subgraph RECOV["Ramo di recupero globale (attivato al fallimento del ramo principale)"]
        RFB["ReactiveFallback: RecoveryFallback"]
        GOAL["Condition: GoalUpdated<br/>Interrompe subito il recupero all'arrivo di un nuovo obiettivo"]
        RR["RoundRobin: RecoveryActions<br/>Escalation circolare tra tentativi falliti"]
        SEQ_CLR["Sequence: ClearingActions<br/>ClearEntireCostmap (local + global)"]
        SPIN["Action: Spin<br/>Rotazione sul posto per scansione"]
        WAIT["Action: Wait<br/>Attesa allontanamento ostacoli dinamici"]
        BACK["Action: BackUp<br/>Arretramento rettilineo breve"]
    end

    ROOT -->|"Ramo principale"| PIPE
    ROOT -->|"Su fallimento e retry"| RFB
    PIPE --> RATE
    RATE --> REC_P
    REC_P -->|"Principale"| ACT_P
    REC_P -->|"Recupero su fallimento"| CLR_G
    PIPE --> REC_F
    REC_F -->|"Principale"| ACT_F
    REC_F -->|"Recupero su fallimento"| CLR_L
    RFB -->|"1. Priorità massima"| GOAL
    RFB -->|"2. Nessun nuovo obiettivo"| RR
    RR --> SEQ_CLR
    RR --> SPIN
    RR --> WAIT
    RR --> BACK
```

**Semantica dei nodi chiave**:
- **`PipelineSequence`**: a differenza di una `Sequence` ordinaria (che si blocca se il nodo precedente restituisce `RUNNING`), una volta che l'upstream `ComputePathToPose` produce un percorso valido, i tick successivi continuano a pilotare in parallelo il downstream `FollowPath`, consentendo di avanzare mentre `RateController` aggiorna periodicamente il percorso globale;
- **`RateController`**: limita la frequenza di chiamata al pianificatore globale (es. `1 Hz`), evitando che ricalcoli frequenti sottraggano CPU al ciclo di controllo;
- **`RecoveryNode`**: associa «ramo principale + ramo di recupero + numero massimo di tentativi» — tenta prima `ClearEntireCostmap` localmente su pianificazione o controllo e, solo se continua a fallire, fa risalire il fallimento al nodo superiore `NavigateRecovery`;
- **`ReactiveFallback` + `GoalUpdated`**: garantisce che durante i comportamenti di recupero `Wait`/`Spin`/`BackUp`, non appena giunge un nuovo obiettivo dall'utente o dal livello superiore, il recupero in corso venga immediatamente interrotto per passare al nuovo compito;
- **`RoundRobin`**: a ogni successivo fallimento del ramo principale **ruota in sequenza verso il comportamento di recupero successivo**, invece di ripartire rigidamente sempre dal primo.

**Limiti fisici di applicabilità dei comportamenti di recupero e linea rossa di sicurezza nella manipolazione mobile**:
1. **`ClearEntireCostmap` non è una soluzione universale**: svuota solo temporaneamente i fantasmi; alla scansione successiva gli ostacoli reali vengono nuovamente marcati. Se l'ostacolo deriva da `clearing: false` o da estrinseci errati, azzerare la mappa porta soltanto a un ciclo di «urto contro il muro e pulizia»;
2. **Rischio geometrico di collisione con `Spin` (rotazione sul posto)**: per basi rettangolari o con staffe sporgenti, l'inviluppo di rotazione è governato dal **raggio diagonale circoscritto**, molto maggiore del raggio inscritto — eseguire una rotazione sul posto in uno stipite stretto o accanto alle gambe di un tavolo espone facilmente a urti laterali;
3. **Rischio di zona cieca posteriore con `BackUp` (retromarcia rettilinea)**: le piattaforme dotate solo di RGB-D frontale o LiDAR a semicerchio **arretrano in zona cieca percettiva**; evitare valori ampi di `backup_dist` in ambienti affollati o privi di copertura sensoriale posteriore;
4. **Disastro da mancato ripiegamento del braccio esteso (vincolo rigido specifico della manipolazione mobile)**: non appena il braccio abbandona la postura compatta di trasporto (ripiegamento del braccio in postura di trasporto sicura / tuck arm), il raggio di spazzamento complessivo supera di gran lunga il `footprint` della sola base. **È severamente vietato consentire `Spin` o `BackUp` con braccio esteso** — occorre inibire tali recuperi tramite precondizioni di gate nell'albero di comportamento, oppure eseguire prima un ripiegamento deterministico aggiornando dinamicamente `~/footprint`;
5. **Limite ultimo di sicurezza fisica**: il recupero software di Nav2 e `Collision Monitor` non sostituiscono in alcun modo un circuito hardware di arresto d'emergenza / STO indipendente dal processo principale di controllo.

---

## 5. Checklist diagnostica ad alta frequenza e limiti di verifica \{#troubleshooting}

| Sintomo tipico | Comandi / osservazioni prioritarie | Cause frequenti | Rimedi ingegneristici |
| :--- | :--- | :--- | :--- |
| **Rotazione sul posto o fallimento immediato all'avvio dell'obiettivo** | `ros2 topic echo /cmd_vel`; ispezione in RViz di Local Costmap e poligono footprint | `inflation_radius` eccessivo o `footprint` errato che fa ricadere il centro del robot in celle `253`/`254` | Verificare dimensioni reali e unità (m) di `footprint`; regolare `cost_scaling_factor` e `inflation_radius` affinché il centro resti in zona a basso costo |
| **Pareti laser sdoppiate, strisciate o inclinate** | `ros2 run tf2_tools view_frames`; attivare `Decay` su `LaserScan` in RViz ruotando lentamente sul posto | Errore di scala su `odom`, segno IMU invertito, angolo estrinseco LiDAR errato o `transform_tolerance` eccessiva che maschera latenza | Calibrare in sequenza diametro ruote/orientamento ed estrinseci LiDAR (si veda [Calibrazione sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real)); eliminare la sorgente del ritardo |
| **Terminale invaso da `Extrapolation Error` / timeout TF** | `ros2 run tf2_ros tf2_echo map base_link`; `ros2 param get <node> use_sim_time` | `use_sim_time` incoerente tra nodi, orologi non sincronizzati su più macchine, doppio nodo in scrittura su `map → odom` o saturazione CPU con jitter su TF | Uniformare `use_sim_time` e NTP/PTP; verificare un solo publisher per ogni arco TF; indagare colli di bottiglia CPU su nuvole di punti ad alta frequenza |
| **Residui persistenti dopo l'uscita di ostacoli dinamici** | Controllare sorgenti di osservazione nello YAML della `costmap` e presenza di `inf` in `/scan` | `clearing` lasciato al valore predefinito `false`, `raytrace_max_range <= obstacle_max_range` oppure `inf_is_valid: false` | Impostare esplicitamente `clearing: true`, garantire `obstacle_max_range < raytrace_max_range` e abilitare `inf_is_valid: true` per LiDAR che emettono `inf` a portata massima |
| **Frenate brusche, tentativi ripetuti o oscillazioni in porte/corridoi stretti** | Confrontare luce netta della porta con `footprint` + `padding` + curva di inflazione (eq. $\eqref{eq:nav2-inflation-cost}$) | `cost_scaling_factor` troppo basso con costo residuo alto al centro porta, `footprint_padding` eccessivo o `resolution` grossolana | Aumentare moderatamente `cost_scaling_factor` per un decadimento più ripido, verificare `padding`, ridurre se necessario `resolution` e allineare le tolleranze di `progress_checker` |
| **Vibrazioni o stalli di DWB / MPPI in curva o vicino alla meta** | Monitorare la forma d'onda di `cmd_vel_nav`; confrontare con le tolleranze di `goal_checker` | Pesi dei critic DWB in conflitto (`PathAlign` blocca evitamento/avanzamento); `model_dt` errato o `temperature` troppo bassa in MPPI, oppure tolleranza meta inferiore al jitter di localizzazione | Validare prima una baseline leggera, poi tarare i critic per livelli; allineare `model_dt` di MPPI al periodo di controllo; lasciare margine in `xy_goal_tolerance` per il jitter di localizzazione |
| **Sovraelongazione, slittamento o mancata risposta della base / robot su gambe su `/cmd_vel`** | `ros2 topic info /cmd_vel --verbose`; confrontare curve di velocità desiderata e misurata | Remap errati lungo `cmd_vel_nav → cmd_vel_smoothed → cmd_vel` (doppio writer o bypass del limitatore); comandi oltre l'inviluppo effettivo della politica RL di andatura | Verificare che solo il nodo terminale pubblichi su `/cmd_vel`; restringere `max_vel_*` / `acc_lim_*` e `velocity_smoother` entro l'inviluppo misurato della politica di basso livello |
| **Mancato caricamento mappa o mancata convergenza delle particelle AMCL** | `ros2 topic info /map --verbose`; verificare stato dei nodi lifecycle | QoS non `transient_local` su `/map` (nodi avviati dopo non ricevono la mappa) oppure passaggio errato di `.yaml` in modalità localizzazione `slam_toolbox` | Verificare attivazione di `map_server` e compatibilità QoS; inizializzare `/initialpose` per `AMCL`; in localizzazione `slam_toolbox` passare solo il nome base senza estensione di `.posegraph/.data` |
| **Urti dei comportamenti di recupero contro tavoli o scaffali** | Riesaminare log delle transizioni di stato BT e stati di giunto del braccio | Attivazione di `Spin`/`BackUp` con braccio esteso (non ripiegato), oppure presa alla cieca in coordinate `map` ignorando il residuo di localizzazione a base ferma | Inibire via gate BT i recuperi con braccio esteso, forzare il ripiegamento prima della marcia aggiornando `~/footprint`; passare al visual servoing locale prima della presa |

### 5.1 Dichiarazione sui limiti di verifica \{#verification-boundary}

:::note[Perimetro delle evidenze e limiti di verifica]
- Questo capitolo costituisce un riferimento progettuale e di taratura per **ROS 2 Jazzy + SLAM Toolbox + Nav2**: tutte le costanti di costo (`0 / 253 / 254 / 255`), l'equazione $\eqref{eq:nav2-inflation-cost}$, il limite superiore dei voxel (`z_voxels <= 16`), i valori predefiniti (come `clearing: false`, `pf_err`/`pf_z`) e la struttura dei nodi dell'albero di comportamento sono allineati al codice sorgente e alla documentazione ufficiale Nav2 / SLAM Toolbox.
- Nel testo **non vengono riportati valori di errore di localizzazione, tempi di pianificazione, occupazione CPU, frame rate o benchmark di tasso di successo che non siano stati misurati e verificati in questo repository**; tutti gli snippet di configurazione YAML sono scheletri strutturali di esempio e non rappresentano parametri ottimali per uno specifico robot.
- Prima del deployment su robot reale occorre completare sull'hardware target e nell'ambiente operativo: calibrazione congiunta ruote/IMU/estrinseci, misura sperimentale di distanza di frenata e inviluppo di velocità, verifica dei margini di collisione in passaggi stretti e zone cieche posteriori, nonché collaudo di un circuito fisico indipendente di arresto di emergenza / STO.
:::

---

## 6. Basi correlate e passi successivi \{#next-steps}

- **Panoramica dell'area**: [Panoramica sulla manipolazione mobile](/docs/practices/mobile-manipulation/placeholder)
- **ROS 2 e fondamenta delle coordinate**: [Panoramica tutorial ROS 2](/docs/foundations/robotics-and-ros2/intro) · [Gestione delle trasformazioni di coordinate tf2](/docs/foundations/robotics-and-ros2/tf2) (attualmente in cinese)
- **Calibrazione percettiva e stima di stato (serie di quattro capitoli)**: [Panoramica su localizzazione, tatto e sistemi di percezione](/docs/foundations/perception/placeholder) · [1. Calibrazione dei sensori e sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [2. ODO, timestamp e stima di stato](/docs/foundations/perception/odo-timestamps-state-estimation) · [3. Parametri estrinseci e proiezione di camera, LiDAR e IMU](/docs/foundations/perception/sensor-projection) · [4. Calibrazione online, valutazione e diagnostica dei guasti](/docs/foundations/perception/online-calibration-diagnosis)
- **Raccordo con la teoria del controllo**: [5. Principi del controllore MPC](/docs/foundations/controllers/mpc) · [Sandbox di simulazione MPC / MPPI a orizzonte scorrevole su sola CPU per evitamento ostacoli e inseguimento di traiettoria](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox) (verifica senza dipendenze di vincoli hard su velocità/accelerazione, margine di sicurezza con ostacoli dinamici, trappola di minimo locale vs deviazione a orizzonte scorrevole, arresto sicuro `fail-closed` e ablazioni `H/λ/velocità ostacolo`)
- **Moduli pratici successivi della manipolazione mobile**: [Navigazione visione-linguaggio (VLN) in pratica →](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) · [Guida avanzata ai modelli fondazionali VLN (NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1) →](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) · [Manipolazione coordinata base mobile + braccio robotico →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
