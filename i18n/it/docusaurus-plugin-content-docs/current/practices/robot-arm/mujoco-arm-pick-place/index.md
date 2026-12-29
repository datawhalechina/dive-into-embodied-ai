---
sidebar_position: 1
title: "Introduzione alla simulazione in MuJoCo: modellazione del braccio, traiettorie IK e macchina a stati per la presa"
displayed_sidebar: practicesRobotArmSidebar
description: "Costruisci da zero un modello MJCF di riferimento per braccio robotico da tavolo e pinza a ganasce parallele, collegandolo all'implementazione DLS IK reale del repository, a traiettorie polinomiali di quinto ordine a minimo jerk, a una macchina a stati finiti pick-and-place a doppio criterio e a una checklist di taratura contro lo slittamento basata sul cono di attrito."
---

# Introduzione alla simulazione in MuJoCo: modellazione del braccio, traiettorie IK e macchina a stati per la presa

In [3. MuJoCo: guida rapida](/docs/foundations/simulation/mujoco) (attualmente in cinese) abbiamo già eseguito con successo un `hello.xml` minimale per «far cadere un cubo sul pavimento». Tuttavia, quando si applica davvero MuJoCo a compiti di presa e deposito (Pick-and-Place) con un braccio robotico, ci si scontra subito con quattro ostacoli ingegneristici concreti: **come accoppiare in modo stabile una pinza a due dita evitando che l'autocollisione la faccia esplodere? Come evitare le configurazioni singolari nell'IK numerica senza sovrascrivere lo stato principale della simulazione? Perché la pinza risulta «chiusa» ma ha afferrato il vuoto? E quale parametro va regolato per primo in caso di slittamento, vibrazioni o compenetrazione al contatto?**

Questa pagina amplia la precedente pagina introduttiva segnaposto trasformandola in un tutorial pratico completo e strutturato, collegando cinque blocchi fondamentali — **modellazione MJCF → cinematica inversa ai minimi quadrati smorzati (DLS IK) → interpolazione di traiettorie polinomiali di quinto ordine → macchina a stati finiti pick-and-place a doppio criterio → meccanica del cono di attrito e checklist di diagnostica** — con rimandi rigorosi al codice sorgente e ai capitoli teorici verificati all'interno di questo repository.

:::note[Dichiarazione sul perimetro di verifica]
Come verificato sullo stato attuale del repository, **non esiste** una directory di progetto indipendente `codes/practices/robot-arm/mujoco-arm-pick-place/` (sotto `codes/practices/robot-arm/` è presente attualmente soltanto `rua-mcp-sandbox/`), e l'ambiente predefinito `python3` dell'area di lavoro non ha `mujoco` né `numpy` preinstallati. Pertanto:

1. Questa pagina **non crea una finta directory di progetto non eseguita**, né inventa tassi di successo della presa, curve delle forze di contatto, tempi di simulazione o output di console;
2. Il modello MJCF completo del braccio da tavolo e gli esempi Python presentati nel testo sono **implementazioni di riferimento autonome**, pensate per essere salvate ed eseguite localmente in un ambiente in cui sia installato `mujoco==3.7.0`;
3. Tutte le costanti, i parametri e i numeri di riga del codice del repository citati nel testo sono stati verificati direttamente sui file reali: `codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py`, `planar_3dof_ik.xml` e `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py`.
:::

## 1. Collocazione del modulo e mappa delle risorse del repository \{#overview-and-roadmap}

Prima di iniziare a scrivere il modello, conviene chiarire il ruolo di questa guida all'interno del percorso completo di Embodied AI per bracci robotici. Essa raccoglie le basi del motore fisico, si collega verso il basso alla dinamica del contatto e agli involucri di sicurezza dell'esecuzione, e prepara il terreno verso l'apprendimento per rinforzo, l'apprendimento per imitazione e il deployment su robot reale:

| Fase del percorso | Risorse corrispondenti nel repository | Competenze chiave e collegamento con questa pagina |
| :--- | :--- | :--- |
| **Primi passi con il motore fisico** | [3. MuJoCo: guida rapida](/docs/foundations/simulation/mujoco) (attualmente in cinese) · [3.1 Panoramica degli elementi MJCF](/docs/foundations/simulation/mjcf-element) (attualmente in cinese) | Passaggio dalla caduta di un singolo cubo all'albero cinematico multi-link, ai vincoli `<equality>` e ai servoattuatori `<actuator>` |
| **Codice reale di IK numerica** | [CS123 Capitolo 3: cinematica inversa](/docs/practices/quadruped/cs123/inverse-kinematics) (attualmente in cinese) · [IK Playground](/cs123/ik-playground) | Confronto diretto con `mj_jacSite`, isolamento tramite `ik_data` e termine di smorzamento DLS in `ik_dls_triangle.py` |
| **Teoria del controllo e del contatto** | [4. Inseguimento di traiettoria](/docs/foundations/controllers/trajectory-tracking) · [6. Controllo a impedenza e di forza](/docs/foundations/controllers/impedance-force-control) · [Percezione tattile e manipolazione destrorsa](/docs/foundations/perception/tactile-and-dexterous-manipulation) | Estensione del controllo in posizione e del cono di attrito di Coulomb a feedforward-feedback, impedenza cedevole e rilevamento del micro-slittamento |
| **Baseline RL a controllo continuo** | [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) (attualmente in cinese) · [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) (attualmente in cinese) | Passaggio comparativo da IK esplicita + FSM a politiche continue model-free |
| **Sicurezza di esecuzione e doppio criterio** | [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) | Richiamo al doppio criterio anti-presa a vuoto di `TemporalVerifier` (`>= 0.020 m` e `<= 0.045 m`), all'isolamento `UNKNOWN_STATE` e alla limitazione della velocità con distanza di frenata |
| **Catene chiuse e scelta del motore** | [Quaddle Capitolo 1: gemello digitale e catene chiuse](/docs/practices/quadruped/quaddle-mujoco/modeling) (attualmente in cinese) · [6. Guida alla scelta dei simulatori fisici](/docs/foundations/simulation/gpu-simulators-and-world-models) | Comprensione dell'uso trasversale di `<equality>` nei meccanismi a catena chiusa quadrupedi e dei confini di migrazione verso MJX / Isaac Lab |
| **Imitation Learning e stack su robot reale** | [Addestramento manipolazione bimanuale ACT](/docs/practices/vla/act) (attualmente in cinese) · [Controllo di bracci robotici con ROS 2](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [Tutorial su hardware reale SO-101](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) | Evoluzione dalla FSM classica ad Action Chunking, MoveIt 2 e messa in tensione seriale su robot fisico |

## 2. Configurazione dell'ambiente e ciclo di simulazione fondamentale \{#environment-and-workflow}

In linea con [3. MuJoCo: guida rapida](/docs/foundations/simulation/mujoco) (attualmente in cinese), si consiglia di bloccare `Python 3.12` e `mujoco==3.7.0` in un ambiente virtuale dedicato (`numpy` viene installato come dipendenza oppure può essere specificato esplicitamente):

```bash
conda create -n mujoco-arm python=3.12 -y
conda activate mujoco-arm
python -m pip install --upgrade pip
pip install "mujoco==3.7.0" numpy
```

Il modello mentale minimo di esecuzione in MuJoCo segue sempre lo stesso ciclo chiuso:

`Stringa MJCF o file XML → MjModel (struttura statica e parametri fisici) → MjData (stato dinamico e buffer di contatto) → scrittura della legge di controllo in data.ctrl → mj_step(model, data)`

Quando si sviluppano script di presa, di norma si alternano **esecuzione headless senza rendering** e **visualizzatore passivo interattivo**:

| Modalità di esecuzione | Punto di ingresso tipico | Scenari d'uso e note di piattaforma |
| :--- | :--- | :--- |
| **Script senza rendering (headless)** | Chiamate dirette a `mujoco.mj_step(model, data)` | Regressioni CI, sweep di prese su più seed casuali, registrazione dati e server privi di grafica |
| **Anteprima autonoma del modello** | `python -m mujoco.viewer --mjcf=arm_pick_place.xml` | Verifica rapida di assi, limiti articolari, gruppi di collisione e posa iniziale dopo ogni modifica al file MJCF |
| **Visualizzatore passivo guidato da script** | `with mujoco.viewer.launch_passive(model, data) as viewer:` | Esecuzione di IK/FSM con chiamate a `viewer.sync()` per osservare contatti e traiettorie; **su macOS, in caso di limiti del thread principale GUI/GLFW, eseguire con `mjpython script.py`** |

I campi e le funzioni principali di `MjData` letti o scritti più spesso da IK e macchina a stati pick-and-place sono riassunti di seguito:

| Campo / Funzione | Significato fisico | Uso tipico nel pick-and-place |
| :--- | :--- | :--- |
| `data.qpos` / `data.qvel` | Coordinate generalizzate e velocità generalizzate (inclusa posa 7D e velocità 6D di eventuali `freejoint`) | Lettura degli angoli articolari, della corsa lineare delle ganasce e dello stato del cubo libero |
| `data.ctrl` | Vettore degli ingressi di controllo degli attuatori | Invio dei target angolari (servo `<position>`) o delle coppie (`<motor>`) |
| `data.site_xpos[site_id]` | Posizione 3D del marker `site` nel sistema di riferimento mondo | Lettura della posizione istantanea del centro di presa `ee_site` per calcolare l'errore cartesiano |
| `data.contact` / `data.ncon` | Lista e numero di contatti attivi rilevati al passo corrente | Verifica che i cuscinetti tocchino davvero il cubo, assenza di urti col tavolo o compenetrazioni anomale |
| `mj_forward(model, ik_data)` | Calcola cinematica diretta e grandezze derivate senza avanzare il tempo | Valutazione sicura di FK e Jacobiano su un'istanza **separata** `ik_data` |
| `mj_step(model, data)` | Avanza la fisica di un passo temporale `model.opt.timestep` | Risoluzione dei vincoli e integrazione nel ciclo principale di simulazione |

## 3. Modellazione MJCF del braccio robotico e della pinza a ganasce parallele \{#mjcf-arm-and-gripper}

### 3.1 Modello MJCF di riferimento autonomo per braccio da tavolo e pinza parallela \{#mjcf-reference-model}

Il file MJCF riportato sotto (salvabile come `arm_pick_place.xml`) definisce un braccio da tavolo a 4 gradi di libertà + pinza simmetrica a ganasce parallele + cubo libero + area di deposito bersaglio, **senza alcun file mesh esterno**. La modellazione applica cinque accorgimenti ingegneristici mirati:

1. **Separazione tramite bitmask di collisione (`contype` / `conaffinity`)**: MuJoCo attiva una collisione tra due geometrie `a` e `b` quando `(a.contype & b.conaffinity) != 0` oppure `(b.contype & a.conaffinity) != 0`. Qui `table` usa `1 / 6` (bit 0: collide solo con cubo e cuscinetti), `cube` usa `2 / 7` (bit 1: collide con tavolo, cuscinetti e altri cubi), `finger_pad` usa `4 / 3` (bit 2: collide con tavolo e cubo, **impedendo alle due ganasce di collidere tra loro**), mentre i link strutturali e il marker visivo della zona bersaglio usano `0 / 0` (nei modelli di produzione conviene mantenere capsule semplificate sui link ed escludere le autocollisioni adiacenti tramite `<contact><exclude>`).
2. **`armature` e `damping` sui giunti**: l'aggiunta di una piccola inerzia equivalente di rotore `armature` e di uno smorzamento viscoso `damping` su link leggeri e dita migliora nettamente il condizionamento numerico dei servo in posizione e dei transitori d'impatto.
3. **Sincronizzazione della pinza a ganasce parallele**: le dita sinistra e destra scorrono simmetricamente lungo `+Y` e `-Y` locali; il vincolo `<equality><joint joint1="gripper_left" joint2="gripper_right" polycoef="0 1 0 0 0"/>` impone `q_left = q_right`, consentendo di pilotare apertura e chiusura simmetrica con un solo attuatore (in molti modelli di `mujoco_menagerie`, come Robotiq o Panda, lo stesso accoppiamento a singolo attuatore è spesso realizzato con `<tendon><fixed>`).
4. **Margini geometrici espliciti**: il cubo ha semilato `0.025 m` (larghezza totale `0.050 m`); con `q = 0` la luce interna tra i cuscinetti vale `0.004 m`, mentre alla massima apertura `q = 0.045 m` raggiunge `0.094 m` (offrendo un ampio margine di avvicinamento). Quando il polso punta verticalmente verso il basso (`j2 + j3 + j4 = π/2`) ed `ee_site` si trova al centro del cubo a `z = 0.025 m`, il bordo inferiore dei cuscinetti (`size_x = 0.020 m`) si trova a `z = 0.005 m`, avvolgendo il corpo del cubo e mantenendo `5 mm` di luce di sicurezza rispetto al tavolo.
5. **Cono di attrito ellittico e servo in posizione implicito**: `<option cone="elliptic" impratio="10" timestep="0.002"/>` disaccoppia l'impedenza di vincolo tangenziale da quella normale, migliorando la tenuta statica contro lo slittamento; l'attributo di smorzamento `kv` in `<position>` richiede MuJoCo 3.1+ (con versioni precedenti, affidare lo smorzamento al `damping` del giunto).

```xml title="arm_pick_place.xml (modello di riferimento autonomo, non compilato nell'ambiente predefinito)"
<mujoco model="desktop_arm_pick_place">
  <compiler angle="radian" autolimits="true"/>
  <option gravity="0 0 -9.81" timestep="0.002" integrator="implicitfast"
          cone="elliptic" impratio="10"/>

  <default>
    <joint damping="0.3" armature="0.02"/>
    <geom condim="4" friction="1.0 0.005 0.0001"
          solref="0.006 1" solimp="0.95 0.99 0.001 0.5 2"/>
    <default class="arm_visual">
      <geom contype="0" conaffinity="0" rgba="0.24 0.34 0.48 1"/>
    </default>
    <default class="finger_pad">
      <geom type="box" contype="4" conaffinity="3"
            condim="6" friction="1.2 0.02 0.001"
            solref="0.005 1" solimp="0.95 0.995 0.001 0.5 2"
            rgba="0.85 0.42 0.16 1"/>
    </default>
  </default>

  <worldbody>
    <light pos="0.6 -0.6 1.5" dir="-0.3 0.3 -1" diffuse="0.8 0.8 0.8"/>

    <!-- Piano di lavoro: contype=1, conaffinity=6 (collide con cubo bit 1 e cuscinetti bit 2) -->
    <geom name="table" type="plane" pos="0 0 0" size="1.0 1.0 0.05"
          contype="1" conaffinity="6" friction="0.8 0.005 0.0001"
          rgba="0.88 0.90 0.92 1"/>

    <!-- Area di deposito bersaglio (solo marker visivo, nessuna collisione) -->
    <geom name="target_zone" type="cylinder" pos="0.36 0.22 0.001"
          size="0.055 0.001" contype="0" conaffinity="0"
          rgba="0.18 0.68 0.38 0.35"/>

    <!-- Base del braccio robotico -->
    <body name="base_link" pos="0 0 0">
      <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.12"
            size="0.06" rgba="0.18 0.22 0.28 1"/>

      <!-- J1: imbardata di base (rotazione attorno a +Z) -->
      <body name="shoulder_base" pos="0 0 0.12">
        <inertial pos="0 0 0.03" mass="0.8" diaginertia="0.002 0.002 0.002"/>
        <joint name="j1_yaw" type="hinge" axis="0 0 1" range="-2.6 2.6"/>
        <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.06" size="0.045"/>

        <!-- J2: beccheggio di spalla (rotazione attorno a +Y; angoli positivi inclinano +X verso -Z) -->
        <body name="upper_arm" pos="0 0 0.06">
          <inertial pos="0.14 0 0" mass="0.6" diaginertia="0.001 0.005 0.005"/>
          <joint name="j2_shoulder" type="hinge" axis="0 1 0" range="-1.2 1.8"/>
          <geom class="arm_visual" type="capsule" fromto="0 0 0 0.28 0 0" size="0.024"/>

          <!-- J3: beccheggio di gomito -->
          <body name="forearm" pos="0.28 0 0">
            <inertial pos="0.13 0 0" mass="0.45" diaginertia="0.0008 0.0035 0.0035"/>
            <joint name="j3_elbow" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
            <geom class="arm_visual" type="capsule" fromto="0 0 0 0.26 0 0" size="0.020"/>

            <!-- J4: beccheggio di polso (con j2 + j3 + j4 = pi/2, +X locale punta verso -Z mondo) -->
            <body name="wrist" pos="0.26 0 0">
              <inertial pos="0.04 0 0" mass="0.22" diaginertia="0.0004 0.0004 0.0004"/>
              <joint name="j4_wrist_pitch" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
              <geom class="arm_visual" type="box" pos="0.03 0 0"
                    size="0.015 0.055 0.015" rgba="0.32 0.36 0.42 1"/>

              <!-- Centro di presa (a 0.11 m dal giunto di polso, letto da IK e FSM) -->
              <site name="ee_site" pos="0.11 0 0" size="0.008" rgba="0.95 0.2 0.2 0.8"/>

              <!-- Dito sinistro: apre lungo +Y locale; a q=0 la faccia interna è a y=+0.002 m -->
              <body name="left_finger" pos="0.08 0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_left" type="slide" axis="0 1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="left_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>

              <!-- Dito destro: apre lungo -Y locale; a q=0 la faccia interna è a y=-0.002 m -->
              <body name="right_finger" pos="0.08 -0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_right" type="slide" axis="0 -1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="right_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>
            </body>
          </body>
        </body>
      </body>
    </body>

    <!-- Cubo libero da afferrare (larghezza 0.050 m, massa 0.05 kg): contype=2, conaffinity=7 -->
    <body name="cube" pos="0.42 0.0 0.025">
      <freejoint name="cube_free"/>
      <geom name="cube_geom" type="box" size="0.025 0.025 0.025" mass="0.05"
            contype="2" conaffinity="7" condim="4"
            friction="1.0 0.008 0.0005" rgba="0.18 0.50 0.88 1"/>
    </body>
  </worldbody>

  <!-- Accoppiamento di uguaglianza della pinza parallela: impone gripper_left == gripper_right -->
  <equality>
    <joint name="gripper_sync" joint1="gripper_left" joint2="gripper_right"
           polycoef="0 1 0 0 0" solref="0.004 1"/>
  </equality>

  <!-- Servoattuatori in posizione (MuJoCo 3.1+ supporta kv direttamente in position) -->
  <actuator>
    <position name="act_j1" joint="j1_yaw"         kp="80"  kv="8"  ctrlrange="-2.6 2.6" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j2" joint="j2_shoulder"    kp="120" kv="12" ctrlrange="-1.2 1.8" forcelimited="true" forcerange="-25 25"/>
    <position name="act_j3" joint="j3_elbow"       kp="100" kv="10" ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j4" joint="j4_wrist_pitch" kp="60"  kv="6"  ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-12 12"/>
    <position name="act_gripper" joint="gripper_left" kp="300" kv="15" ctrlrange="0 0.045" forcelimited="true" forcerange="-25 25"/>
  </actuator>
</mujoco>
```

### 3.2 Tabella di riferimento rapido dei parametri di contatto e del solutore \{#mjcf-contact-parameters}

La stabilità della presa, l'assenza di micro-slittamento e la prevenzione della compenetrazione dipendono soprattutto dai parametri di contatto in `<option>`, `<geom>` e `<pair>`. Occorre prestare attenzione a non confondere la definizione a 3 componenti di `friction` in `<geom>` con quella a 5 componenti in `<pair>`:

| Tag | Attributo | Valore predefinito / Formato | Significato fisico e raccomandazioni per la presa |
| :--- | :--- | :--- | :--- |
| `<option>` | `cone` | `"pyramidal"` | Approssimazione del cono di attrito: `pyramidal` è veloce ma accoppia direzione normale e tangenziale; per la presa si consiglia **`"elliptic"`** per riprodurre un cono di Coulomb isotropo |
| `<option>` | `impratio` | `1` | Rapporto tra impedenza tangenziale e impedenza normale nel cono ellittico; portarlo a `5–20` riduce lo slittamento lento senza gonfiare artificialmente $\mu$ |
| `<option>` | `noslip_iterations` | `0` (disattivato) | Iterazioni di post-elaborazione anti-slittamento dopo il solutore principale; se in presa statica persiste uno scivolamento lento si può provare `1–3` (riduce leggermente la pulizia della dinamica inversa) |
| `<option>` | `timestep` | `0.002` (s) | Passo di integrazione; se urti ad alta velocità della pinza o parti di massa molto ridotta divergono, ridurlo a `0.001` o `0.0005` |
| `<geom>` | `condim` | `3` | Dimensionalità del contatto: `1` senza attrito, `3` radente, `4` radente + torsionale (**requisito minimo contro la rotazione tra le dita**), `6` aggiunge attrito volvente |
| `<geom>` | `friction` | `"1 0.005 0.0001"` (3 valori) | **`slide torsional rolling`**; tra due geometrie in contatto, per impostazione predefinita ogni componente viene combinata prendendo il massimo (`max`) |
| `<pair>` | `friction` | `"1 1 0.005 0.0001 0.0001"` (5 valori) | **`tan1 tan2 spin roll1 roll2`**; sovrascrive in modo esplicito una coppia specifica di geometrie, supportando anche attrito anisotropo |
| `<geom>` / `<pair>` | `solref` | `"0.02 1"` (`timeconst dampratio`) | Costante di tempo e rapporto di smorzamento di riferimento del vincolo di contatto (`accelerazione di riferimento del solutore`); un `timeconst` più piccolo rende il contatto più rigido ma richiede passi più piccoli (in genere non sotto `2 * timestep`) |
| `<geom>` / `<pair>` | `solimp` | `"0.9 0.95 0.001 0.5 2"` (5 valori) | `d0 dwidth width midpoint power` (`impedenza`); aumentare `d0`/`dwidth` (ad es. `0.95 0.99`) riduce cedevolezza e compenetrazione al contatto |
| `<geom>` / `<pair>` | `margin` / `gap` | `0` / `0` | Soglia di distanza per attivare in anticipo il rilevamento del contatto; `gap` crea una banda cuscinetto prima del contatto geometrico effettivo, utile per pianificatori o debug anti-compenetrazione |

## 4. Cinematica inversa DLS e pianificazione di traiettorie regolari \{#dls-ik-and-trajectory}

### 4.1 Formulazione matematica DLS e vincoli ingegneristici \{#dls-ik-math}

Dati gli angoli articolari correnti $\mathbf{q} \in \mathbb{R}^n$, la posizione dell'effettore finale dalla cinematica diretta $\mathbf{p}(\mathbf{q})$ (concatenata, se necessario, con l'errore di orientamento o beccheggio) e il target nello spazio operativo $\mathbf{p}_{\text{des}}$, il vettore di errore è $\mathbf{e} = \mathbf{p}_{\text{des}} - \mathbf{p}(\mathbf{q})$. Quando il braccio si avvicina a una **configurazione singolare** di distensione completa, il valore singolare minimo della matrice Jacobiana $\mathbf{J}(\mathbf{q})$ tende a zero e la pseudoinversa pura produce incrementi articolari esplosivi. La **cinematica inversa ai minimi quadrati smorzati (Damped Least Squares, DLS / Levenberg–Marquardt)** introduce un termine di regolarizzazione $\lambda^2 \mathbf{I}$ che contiene l'amplificazione mal condizionata lungo le direzioni singolari:

$$
\begin{equation}\label{eq:dls-ik-step}
\Delta \mathbf{q} = \mathbf{J}^\top \bigl(\mathbf{J}\mathbf{J}^\top + \lambda^2 \mathbf{I}\bigr)^{-1} \mathbf{e},
\qquad
\mathbf{q}_{k+1} = \operatorname{clip}\!\bigl(\mathbf{q}_k + \alpha \,\Delta \mathbf{q},\; \mathbf{q}_{\min},\; \mathbf{q}_{\max}\bigr)
\end{equation}
$$

| Simbolo | Significato e compromesso ingegneristico |
| :--- | :--- |
| $\mathbf{J}(\mathbf{q}) \in \mathbb{R}^{m \times n}$ | Jacobiano geometrico calcolato direttamente da `mujoco.mj_jacSite` (dimensione dello spazio operativo $m$ × gradi di libertà in velocità $n$) |
| $\lambda > 0$ | Fattore di smorzamento: `lam` troppo piccolo provoca scatti violenti vicino alle singolarità; `lam` troppo grande rallenta la convergenza e aumenta il residuo lontano dalle singolarità |
| $\alpha \in (0, 1]$ | Fattore di scala del passo iterativo, abbinato al taglio sui limiti articolari `clip(...)` a ogni iterazione per evitare estrapolazioni lineari fuori corsa |
| $\mathbf{q}_{\min}, \mathbf{q}_{\max}$ | Limiti fisici inferiore e superiore della corsa articolare letti da `model.jnt_range` |

:::warning[La risoluzione IK deve usare un'istanza separata `ik_data = mujoco.MjData(model)`]
A ogni iterazione interna, per valutare la posa di prova $\mathbf{q}_k$, occorre chiamare `mujoco.mj_forward(model, ik_data)`. Se si riutilizzasse direttamente la struttura `data` del ciclo fisico principale, `data.qpos` verrebbe **sovrascritto istantaneamente** dai tentativi dell'IK, causando «teletrasporto» degli oggetti fisici ed errore di posizione nullo letto dal controllore PD. Creare sempre un'istanza dedicata `ik_data = mujoco.MjData(model)` in fase di inizializzazione.
:::

### 4.2 Confronto puntuale con l'implementazione DLS IK reale del repository \{#dls-ik-repo-comparison}

Questo repository contiene già in [CS123 Capitolo 3: cinematica inversa](/docs/practices/quadruped/cs123/inverse-kinematics) (attualmente in cinese) una coppia di file reali e consultabili per la DLS IK: `codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py` e il relativo modello `planar_3dof_ik.xml`. La tabella seguente allinea punto per punto il progetto a 4 DoF di questa pagina con tale implementazione:

| Aspetto confrontato | File reali nel repository `ik_dls_triangle.py` + `planar_3dof_ik.xml` | Implementazione di riferimento di questa pagina (`arm_pick_place.xml`) |
| :--- | :--- | :--- |
| **Modello e passo** | `planar_3dof_ik.xml`: `gravity="0 0 0"`, `timestep="0.002"`, braccio planare a 3 giunti, `end_site` | `arm_pick_place.xml`: `gravity="0 0 -9.81"`, `timestep="0.002"`, `cone="elliptic"`, `impratio="10"`, `ee_site` |
| **Isolamento dello stato** | Riga 76 `ik_data = mujoco.MjData(model)`, righe 21/28 `mj_forward` eseguito su `ik_data` | Adotta esattamente lo stesso schema di isolamento, aggiungendo indici `qpos_idx` / `dof_idx` per convivere con il `cube_free` presente in scena |
| **Interfaccia Jacobiano** | Riga 32 `mujoco.mj_jacSite(model, ik_data, jacp, jacr, end_id)` con selezione `jacp[:2, :3]` | Usa la stessa `mj_jacSite`, estraendo `jacp[:, dof_idx]` e concatenando la riga di vincolo sul beccheggio verticale (`j2 + j3 + j4 = π/2`) |
| **Parametri predefiniti DLS** | Riga 36 `lam=0.05`, `step=0.3`, `tol=1e-4`, `max_iter=200` (risoluzione lineare tramite `np.linalg.solve`) | Mantiene l'uso di `np.linalg.solve` (senza inversione esplicita di matrice), aggiungendo `np.clip(q, q_low, q_high)` per i limiti articolari |
| **Controllo di basso livello** | Attuatori `motor` con `ctrlrange="-4 4"`; righe 86 e 100–101 calcolano il PD manuale: `Kp=60.0`, `Kd=2.0`, `np.clip(tau, -4.0, 4.0)` | Servo integrato `<position>` (con `kp`/`kv` e `forcerange`): riceve direttamente gli angoli target e delega a MuJoCo l'integrazione con smorzamento implicito |

### 4.3 Traiettoria polinomiale di quinto ordine a minimo jerk e frammento di riferimento \{#quintic-trajectory-and-code}

Nel pick-and-place, commutare bruscamente il punto bersaglio dalla posizione «sopra la presa» al «punto di contatto» e poi alla «zona di deposito» introduce discontinuità istantanee di velocità e accelerazione, facendo facilmente schizzare via il cubo o innescando oscillazioni nella pinza (per la teoria sottostante vedi [4. Inseguimento di traiettoria](/docs/foundations/controllers/trajectory-tracking)). Nella pratica ingegneristica si impiega uno **scaling polinomiale di quinto ordine a minimo jerk (Minimum-Jerk Quintic Scaling)** sul tempo normalizzato $\tau = \operatorname{clip}\!\bigl((t - t_0)/T,\, 0,\, 1\bigr)$:

$$
\begin{equation}\label{eq:quintic-scaling}
s(\tau) = 10\tau^3 - 15\tau^4 + 6\tau^5,
\qquad
\mathbf{p}_{\text{des}}(t) = \mathbf{p}_0 + s(\tau)\,(\mathbf{p}_1 - \mathbf{p}_0)
\end{equation}
$$

L'equazione $\eqref{eq:quintic-scaling}$ soddisfa $s(0)=0, s(1)=1$ insieme alle condizioni al contorno di derivata prima nulla $s'(0)=s'(1)=0$ e derivata seconda nulla $s''(0)=s''(1)=0$, garantendo partenze e arresti dolci con velocità e accelerazione nulle in ogni waypoint (pre-presa, contatto, sollevamento, trasporto e deposito).

```python title="pick_place_ref.py (implementazione di riferimento autonoma; richiede mujoco==3.7.0 e numpy)"
from enum import Enum, auto
import mujoco
import numpy as np

ARM_JOINTS = ["j1_yaw", "j2_shoulder", "j3_elbow", "j4_wrist_pitch"]


def quintic_blend(p0: np.ndarray, p1: np.ndarray, tau: float) -> np.ndarray:
    """Eq. (eq:quintic-scaling): interpolazione di quinto ordine con velocità e accelerazione nulle agli estremi."""
    u = float(np.clip(tau, 0.0, 1.0))
    s = 10.0 * u**3 - 15.0 * u**4 + 6.0 * u**5
    return p0 + s * (p1 - p0)


def solve_dls_ik(
    model: mujoco.MjModel,
    ik_data: mujoco.MjData,
    ee_id: int,
    qpos_idx: list[int],
    dof_idx: list[int],
    q_low: np.ndarray,
    q_high: np.ndarray,
    q_init: np.ndarray,
    p_target: np.ndarray,
    target_pitch: float = np.pi / 2.0,
    w_pitch: float = 0.25,
    lam: float = 0.05,
    step: float = 0.3,
    tol: float = 1e-4,
    max_iter: int = 200,
) -> tuple[np.ndarray, float, int]:
    """Risolve la DLS IK con limiti articolari su ik_data separata (stile allineato a cs123/ik_dls_triangle.py)."""
    q = np.clip(q_init.copy(), q_low, q_high)
    jacp = np.zeros((3, model.nv))
    jacr = np.zeros((3, model.nv))
    pitch_row = np.array([[0.0, w_pitch, w_pitch, w_pitch]])

    for k in range(max_iter):
        ik_data.qpos[qpos_idx] = q
        mujoco.mj_forward(model, ik_data)
        p_now = ik_data.site_xpos[ee_id]
        e_pos = p_target - p_now
        e_pitch = w_pitch * (target_pitch - (q[1] + q[2] + q[3]))
        err = np.concatenate([e_pos, [e_pitch]])
        err_norm = float(np.linalg.norm(err))
        if err_norm < tol:
            return q, err_norm, k

        mujoco.mj_jacSite(model, ik_data, jacp, jacr, ee_id)
        J = np.vstack([jacp[:, dof_idx], pitch_row])
        JJt = J @ J.T
        dq = J.T @ np.linalg.solve(JJt + (lam ** 2) * np.eye(JJt.shape[0]), err)
        q = np.clip(q + step * dq, q_low, q_high)

    return q, err_norm, max_iter


class PickState(Enum):
    IDLE = auto()
    PRE_GRASP = auto()
    DESCEND = auto()
    CLOSE_GRASP = auto()
    VERIFY_GRASP = auto()
    LIFT = auto()
    MOVE_ABOVE_PLACE = auto()
    LOWER_PLACE = auto()
    RELEASE = auto()
    RETRACT = auto()
    RETRY_OPEN = auto()
    DONE = auto()
    SAFE_ABORT = auto()


def is_grasp_verified(
    gap_m: float,
    ee_pos: np.ndarray,
    obj_pos_est: np.ndarray,
    min_gap_m: float = 0.020,
    max_gap_m: float = 0.070,
    max_obj_dist_m: float = 0.045,
) -> bool:
    """Verifica a doppio criterio contro la presa a vuoto: né chiusura a vuoto né oggetto distante dall'effettore."""
    obj_dist = float(np.linalg.norm(ee_pos - obj_pos_est))
    return (min_gap_m <= gap_m <= max_gap_m) and (obj_dist <= max_obj_dist_m)
```

:::tip[Due dettagli per collegare le funzioni di riferimento al ciclo principale di simulazione]
1. Il parametro `q_init` va inizializzato con **avvio a caldo (warm-start)** dalla soluzione IK del passo precedente (come alle righe 91–97 di `ik_dls_triangle.py`): accelera la convergenza ed evita salti improvvisi tra rami multipli di soluzione.
2. Nel ciclo completo, `obj_pos_est` può usare temporaneamente `data.body("cube").xpos` in un prototipo di pura simulazione per verificare la logica della FSM, ma conviene mantenere l'interfaccia disaccoppiata dallo strato di stima percettiva: passando a visione/tattile o al robot reale, confondere la lettura della ground truth privilegiata del simulatore con la robustezza della presa sarebbe un grave errore metodologico.
:::

## 5. Macchina a stati finiti (FSM) pick-and-place e verifica anti-presa a vuoto \{#pick-place-fsm}

### 5.1 Diagramma completo delle transizioni di stato \{#fsm-diagram}

Scrivere una sequenza temporale ad anello aperto del tipo «apri al secondo 1, scendi al secondo 2, chiudi al secondo 3» porta quasi sempre a «trasportare aria» appena subentrano slittamenti, ritardi o piccoli spostamenti al contatto. La prassi ingegneristica standard consiste nell'orchestrare l'intero compito tramite una **macchina a stati finiti (FSM)** dotata di tempi di sosta (dwell), budget di timeout e rami di recupero:

```mermaid
flowchart TD
    IDLE["IDLE: posa iniziale e pinza aperta"] --> PRE_GRASP["PRE_GRASP: movimento sopra il cubo"]
    PRE_GRASP -->|"In posa e stabile"| DESCEND["DESCEND: discesa lenta con interpolazione di quinto ordine"]
    DESCEND -->|"Quota z raggiunta"| CLOSE_GRASP["CLOSE_GRASP: chiusura pinza e assestamento della pressione"]
    CLOSE_GRASP -->|"Sosta completata o forza stabile"| VERIFY_GRASP{"VERIFY_GRASP: doppio criterio anti-presa a vuoto"}
    VERIFY_GRASP -->|"Luce valida e oggetto solidale"| LIFT["LIFT: sollevamento verticale a quota sicura"]
    VERIFY_GRASP -->|"Presa a vuoto o deriva eccessiva"| RETRY_OPEN["RETRY_OPEN: apertura, ritrazione e conteggio"]
    RETRY_OPEN -->|"Tentativi entro il budget"| PRE_GRASP
    RETRY_OPEN -->|"Budget tentativi esaurito"| SAFE_ABORT["SAFE_ABORT: arresto e segnalazione guasto"]
    LIFT -->|"Sollevamento completato senza slittamento"| MOVE_ABOVE_PLACE["MOVE_ABOVE_PLACE: trasporto sopra l'area di deposito"]
    MOVE_ABOVE_PLACE -->|"In posizione"| LOWER_PLACE["LOWER_PLACE: discesa dolce alla quota di deposito"]
    LOWER_PLACE -->|"Margine sul piano raggiunto"| RELEASE["RELEASE: apertura pinza e sosta di rilascio"]
    RELEASE -->|"Dita separate dal cubo"| RETRACT["RETRACT: ritrazione verticale a quota sicura"]
    RETRACT -->|"Ritrazione completata"| DONE["DONE: compito completato"]
    PRE_GRASP -.->|"Timeout / mancata convergenza IK"| SAFE_ABORT
    DESCEND -.->|"Timeout / collisione anomala"| SAFE_ABORT
    MOVE_ABOVE_PLACE -.->|"Slittamento durante il trasporto"| RETRY_OPEN
```

### 5.2 Strategia di controllo, tempi di sosta/timeout e verifica a doppio criterio per ciascuno stato \{#fsm-state-table}

In corrispondenza al modello `arm_pick_place.xml` della sezione precedente (cubo in `(0.42, 0.0, 0.025)` m e zona di deposito in `(0.36, 0.22, 0.001)` m), i limiti consigliati per ciascuna fase sono i seguenti (durate esatte di sosta e tolleranze vanno tarate sperimentalmente nel proprio ambiente target):

| Stato | Target effettore finale (m) | Comando pinza `act_gripper` | Condizioni di transizione / sosta e protezioni |
| :--- | :--- | :--- | :--- |
| `IDLE` | Posa di stazionamento sicura iniziale | `0.045` (tutta aperta) | Verifica assenza di NaN nei giunti e pinza aperta; se la posa iniziale è in collisione, passa subito a `SAFE_ABORT` |
| `PRE_GRASP` | `(0.42, 0.0, 0.140)` | `0.045` (mantenuta aperta) | Traiettoria di quinto ordine completata ed errore `< 0.010 m`; timeout di fase per evitare stalli dell'IK |
| `DESCEND` | `(0.42, 0.0, 0.025)` | `0.045` | Avvicinamento sensibilmente rallentato (riduce l'urto al contatto) per non far rimbalzare via il cubo |
| `CLOSE_GRASP` | Mantiene `(0.42, 0.0, 0.025)` | `0.000` (chiusura in pressione) | Mantiene la chiusura in sosta attendendo il consolidamento molla-smorzatore e lo smorzamento di eventuali slittamenti |
| `VERIFY_GRASP` | Sospensione sul posto o micro-sollevamento di `0.01 m` | `0.000` | **Verifica a doppio criterio** (vedi sotto); se fallisce passa a `RETRY_OPEN`, vietato trasportare a vuoto |
| `LIFT` | `(0.42, 0.0, 0.160)` | `0.000` | Durante il sollevamento verticale continua a controllare la distanza oggetto-effettore per intercettare perdite di presa |
| `MOVE_ABOVE_PLACE` | `(0.36, 0.22, 0.160)` | `0.000` | Limita l'accelerazione massima (cfr. vincoli del cono di attrito nella Sezione 6) per evitare la perdita per inerzia |
| `LOWER_PLACE` | `(0.36, 0.22, 0.028)` | `0.000` | Deposito dolce `2–3 mm` sopra la quota di contatto teorica per evitare rimbalzi sul piano |
| `RELEASE` | Mantiene `(0.36, 0.22, 0.028)` | `0.045` | Sosta finché entrambi i cuscinetti non si siano staccati dalle facce del cubo prima di risalire |
| `RETRACT` | `(0.36, 0.22, 0.160)` | `0.045` | Risalita verticale per non urtare lateralmente il cubo appena depositato; a target raggiunto passa a `DONE` |

**Perché è indispensabile una verifica a «doppio criterio» contro la presa a vuoto?**

Controllare soltanto `ctrl == 0.0` oppure che «le dita si siano fermate» genera facilmente falsi positivi: se il cubo è leggermente disallineato e viene spinto via, le dita si chiudono comunque fino al finecorsa a vuoto `gap ≈ 0.004 m`. Questa lezione ingegneristica coincide esattamente con quanto implementato nella [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox): in `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py:27-28` e `244-250`, il `TemporalVerifier` indipendente a doppio fotogramma richiede simultaneamente:

- `gripper_width_m >= GRIPPER_OBJECT_MIN_WIDTH_M` (`0.020 m`): conferma che tra le ganasce sia effettivamente serrato un corpo e non il vuoto;
- `vec3_dist(ee_pos_est, obj_pos_est) <= OBJECT_NEAR_EE_MAX_M` (`0.045 m`): conferma che l'oggetto si muova in modo solidale all'effettore invece di essere caduto lungo il tragitto.

Nel modello `arm_pick_place.xml` di questa guida, la luce netta tra le ganasce vale `gap = 0.004 + data.qpos[left_adr] + data.qpos[right_adr]`; poiché un cubo da `0.050 m` serrato produce `gap ≈ 0.050 m`, la funzione di riferimento `is_grasp_verified()` abbina l'intervallo `0.020 <= gap <= 0.070` al criterio di prossimità `<= 0.045 m`. In architetture distribuite o asincrone più avanzate, se un'azione a **contatto irreversibile** come la chiusura della presa va in timeout RPC, occorre inoltre transitare prima in `UNKNOWN_STATE` per eseguire una riosservazione in sola lettura dello stato di presa, evitando di ripetere alla cieca `grasp` e schiacciare via un oggetto già afferrato.

## 6. Meccanica del cono di attrito anti-slittamento e checklist di taratura \{#friction-cone-and-tuning}

### 6.1 Vincolo del cono di attrito e stima della forza normale minima di presa \{#friction-cone-math}

In un punto di contatto tridimensionale, siano $f_n \ge 0$ la forza normale di compressione, $(f_{t1}, f_{t2})$ le due componenti ortogonali di attrito tangenziale e $\mu_s$ il coefficiente di attrito statico. La condizione necessaria e sufficiente affinché l'oggetto non slitti tangenzialmente è che la risultante tangenziale ricada all'interno del **cono di attrito di Coulomb / ellittico** (approfondibile insieme al rilevamento precoce del micro-slittamento basato sulla deformazione in [Percezione tattile e manipolazione destrorsa](/docs/foundations/perception/tactile-and-dexterous-manipulation)):

$$
\begin{equation}\label{eq:coulomb-friction-cone}
\sqrt{f_{t1}^2 + f_{t2}^2} \le \mu_s f_n
\end{equation}
$$

Per un cubo di massa $m$ afferrato da una **pinza simmetrica a ganasce parallele**, quando il braccio accelera verso l'alto con accelerazione massima $a_{\max}$ in fase di sollevamento (o con risultante inerziale equivalente in traslazione) e ciascuna ganascia esercita una forza normale $F_n$, la somma delle forze di attrito statico sui due lati deve vincere peso e forza d'inerzia con un fattore di sicurezza $\gamma > 1$. Sostituendo nella $\eqref{eq:coulomb-friction-cone}$ si ottiene la stima della forza normale minima per singola ganascia:

$$
\begin{equation}\label{eq:min-grasp-force}
2 \mu_s F_n \ge \gamma m (g + a_{\max})
\;\Longrightarrow\;
F_n \ge \gamma \frac{m (g + a_{\max})}{2 \mu_s}
\end{equation}
$$

Eseguendo una verifica sugli ordini di grandezza con i parametri di progetto di questa pagina (valori analitici di progetto, non misure sperimentali): con $m = 0.05\text{ kg}$, $g = 9.81\text{ m/s}^2$, $a_{\max} = 2.0\text{ m/s}^2$, attrito statico conservativo $\mu_s = 1.0$ (da `cube_geom`; con i cuscinetti a `1.2`, la regola predefinita del massimo porta il valore composto ancora più in alto) e fattore di sicurezza $\gamma = 2.0$, l'eq. $\eqref{eq:min-grasp-force}$ richiede una forza normale minima per dito di circa $0.59\text{ N}$. In `arm_pick_place.xml`, l'attuatore `act_gripper` con `kp = 300 N/m`, quando serra il cubo da `0.050 m` (`q_left ≈ 0.023 m`, comando `ctrl = 0.0`), genera già con il solo termine proporzionale una forza teorica d'attuazione di circa $6.9\text{ N}$ (ben sotto il limite `forcerange = 25 N`). Per il principio dei lavori virtuali, nell'equilibrio quasi-statico sotto l'accoppiamento simmetrico `<equality>`, tale forza si ripartisce sui due lati fornendo circa $3.45\text{ N}$ di forza normale su ciascun cuscinetto, lasciando un ampio margine contro lo slittamento rispetto ai $0.59\text{ N}$ richiesti.

:::note[Perché anche l'attrito torsionale tangenziale (`condim=4/6`) è fondamentale?]
L'equazione $\eqref{eq:min-grasp-force}$ copre il solo sollevamento traslazionale allineato al baricentro. Nella pratica, se i punti di presa sono disassati rispetto al centro di massa del cubo, la gravità genera un momento ribaltante attorno alla normale di contatto; se `condim` resta impostato a `3` (privo di attrito torsionale), il cubo ruota liberamente tra le dita attorno alla normale fino a scivolare via. Conviene quindi impostare sui cuscinetti almeno `condim="4"` con componente torsionale non nulla (il modello di riferimento usa `condim="6"`).
:::

### 6.2 Sette modalità di guasto tipiche e sequenza di taratura passo per passo \{#failure-modes-and-tuning}

Quando la presa risulta instabile, **evita di portare subito `friction` a `10` o di moltiplicare per 10 il guadagno `kp`**. Segui invece rigorosamente quest'ordine di taratura dal basso verso l'alto:

**`timestep` e rapporti di massa/inerzia → `cone` / `impratio` / `condim` → `friction` → `solref` / `solimp` / `noslip_iterations` → accelerazione di traiettoria e `kp`/`kv` dei servo**

| Sintomo del guasto | Cause più probabili | Diagnosi mirata e intervento correttivo |
| :--- | :--- | :--- |
| **1. L'oggetto scivola lentamente in sollevamento** | Ammorbidimento accoppiato del cono `pyramidal`, forza normale insufficiente o attrito tangenziale basso | Verifica `cone="elliptic"` e `impratio="10"`, controlla `kp` e `forcerange` con l'eq. $\eqref{eq:min-grasp-force}$, poi aumenta moderatamente `friction` sui cuscinetti o prova `noslip_iterations="1..3"` |
| **2. Rimbalzo violento / vibrazione ad alta frequenza al contatto** | Passo temporale eccessivo, costante di tempo `solref` troppo rigida o forti rapporti tra masse | Riduci `timestep` a `0.001`, assicurati che il primo termine di `solref` sia almeno `2 * timestep` con rapporto di smorzamento `>= 1.0`, rallenta la discesa `DESCEND` |
| **3. Contatto cedevole / cubo che compenetra cuscinetti o tavolo** | Impedenza `solimp` troppo bassa, `margin` insufficiente o forza di presa eccessiva rispetto alla rigidezza | Porta `solimp` a `"0.95 0.995 0.001 0.5 2"`, riduci `solref[0]` (insieme a un `timestep` più fine) e verifica che `forcerange` non sia sovradimensionato |
| **4. L'oggetto ruota o si inclina tra le due dita** | `condim="3"` privo di attrito torsionale o presa eccentrica rispetto al baricentro | Passa i cuscinetti a `condim="4"` o `"6"`, aumenta con misura il 2° termine (`torsional`) della `friction` a 3 valori e riallinea il centro di presa |
| **5. Il cubo schizza via o compaiono `NaN` alla chiusura della pinza** | Autocollisione tra i cuscinetti sinistro e destro, `armature` troppo piccola o cuscinetti già compenetrati | Verifica `contype`/`conaffinity` (i due cuscinetti non devono collidere fra loro), aggiungi `armature`/`damping` alle dita e controlla che `DESCEND` si fermi in posizione simmetrica |
| **6. L'IK trema vicino all'estensione o ai bordi dello spazio di lavoro** | Target prossimo a singolarità / fuori portata, `lam` troppo piccolo o assenza di warm-start | Aumenta moderatamente `lam` (es. `0.05 → 0.1`), limita `step` e variazione per passo e avvia sempre a caldo dalla soluzione precedente (vedi [CS123 Capitolo 3](/docs/practices/quadruped/cs123/inverse-kinematics) (attualmente in cinese)) |
| **7. Errore del controllore sempre nullo o oggetti che si teletrasportano** | Il calcolo di FK / Jacobiano sta modificando la `data` della simulazione principale | Separa subito un'istanza dedicata `ik_data = mujoco.MjData(model)` riservata a `mj_forward` e `mj_jacSite` |

## 7. Letture correlate e riferimenti ufficiali \{#references-and-next}

### Percorso di approfondimento nel repository \{#related-reading}

- [3. MuJoCo: guida rapida](/docs/foundations/simulation/mujoco) (attualmente in cinese) e [3.1 Panoramica degli elementi MJCF](/docs/foundations/simulation/mjcf-element) (attualmente in cinese) — Avvio da zero e prontuario della sintassi XML
- [CS123 Capitolo 3: cinematica inversa](/docs/practices/quadruped/cs123/inverse-kinematics) (attualmente in cinese) e [IK Playground interattivo](/cs123/ik-playground) — Osservazione diretta nel browser del comportamento di `lam` in prossimità delle singolarità
- [4. Inseguimento di traiettoria](/docs/foundations/controllers/trajectory-tracking) e [6. Controllo a impedenza e di forza](/docs/foundations/controllers/impedance-force-control) — Dal puro inseguimento in posizione alla dinamica feedforward e alla cedevolezza forza-posizione
- [Percezione tattile e manipolazione destrorsa](/docs/foundations/perception/tactile-and-dexterous-manipulation) — Dai coni di attrito rigidi alla tattilità ottica e al controllo ad anello chiuso sul micro-slittamento
- [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) (attualmente in cinese) e [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) (attualmente in cinese) — Baseline di controllo continuo tramite RL su bracci in MuJoCo
- [Sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) — `TemporalVerifier` a doppio fotogramma, limitazione della velocità con distanza di frenata e ripristino dai guasti `UNKNOWN_STATE`
- [Addestramento manipolazione bimanuale ACT](/docs/practices/vla/act) (attualmente in cinese) · [Volano dei dati e benchmark open source per l'Embodied AI](/docs/practices/robot-arm/imitation-learning/placeholder) · [Controllo di bracci robotici con ROS 2](/docs/practices/robot-arm/ros2-arm-control/placeholder)
- [Torna alla panoramica della serie sui bracci robotici](/docs/practices/robot-arm/placeholder)

### Documentazione ufficiale e librerie di modelli di riferimento \{#official-references}

- [Documentazione ufficiale MuJoCo · Overview](https://mujoco.readthedocs.io/en/stable/overview.html)
- [Documentazione ufficiale MuJoCo · MJCF XML Reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html)
- [Documentazione ufficiale MuJoCo · Modeling Overview](https://mujoco.readthedocs.io/en/stable/modeling.html)
- [Documentazione ufficiale MuJoCo · Python Bindings](https://mujoco.readthedocs.io/en/stable/python.html)
- [Repository GitHub ufficiale MuJoCo](https://github.com/google-deepmind/mujoco) e [Releases](https://github.com/google-deepmind/mujoco/releases)
- [`mujoco_menagerie` · Libreria ufficiale di modelli robotici standard (inclusi diversi bracci e pinze)](https://github.com/google-deepmind/mujoco_menagerie)
