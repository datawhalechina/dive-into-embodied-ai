---
title: "Equilibrio dinamico bipede e controllo anti-disturbo"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Principi e pratica dell'equilibrio dinamico per robot bipedi e bipedi su ruote: poligono di supporto e criteri CoP/ZMP, derivazione di LIPM e Capture Point istantaneo (ICP/DCM), estensione con momento angolare centroidale e CMP, ricette RL anti-spinta nel repository e protocollo di stress test quantitativo."
---

# Equilibrio dinamico bipede e controllo anti-disturbo

A differenza dei robot quadrupedi, che dispongono di un ampio poligono di supporto multipunto, i robot bipedi e i bipedi su ruote sono intrinsecamente **pendoli inversi sottoattuati**: l'area di appoggio è ridotta, il centro di massa è elevato e qualsiasi spinta esterna o leggera irregolarità del terreno amplifica rapidamente la coppia di ribaltamento. Questo capitolo parte dai criteri classici su centro di massa e centro di pressione, sviluppa in modo completo il **Modello a pendolo inverso lineare (LIPM)**, il **Capture Point istantaneo (ICP / DCM)** e l'estensione con **momento angolare centroidale e Punto di momento centroidale (CMP)**, per poi collegarli alle configurazioni reali di addestramento anti-spinta presenti nel repository (**MicroDuck RL**, **Flamingo** e **Unitree G1**), alle modalità di guasto più comuni e a un protocollo quantitativo di stress test.

---

## 1. Poligono di supporto, LIPM e Capture Point istantaneo (ICP / DCM) \{#lipm-capture-point}

### 1.1 Convenzione del sistema di riferimento e criteri CoM / CoP / ZMP \{#11-坐标系约定与-com--cop--zmp-判据}

In tutto il capitolo adottiamo un sistema di riferimento destrorso solidale al corpo/terreno:

- l'asse $+x$ punta **in avanti** (direzione del moto sul piano sagittale);
- l'asse $+y$ punta **a sinistra** (direzione laterale sul piano coronale);
- l'asse $+z$ punta **verticalmente verso l'alto** (accelerazione di gravità $\mathbf{g} = [0, 0, -g]^\top$, forza risultante di reazione al suolo $\mathbf{F} = [F_x, F_y, F_z]^\top$).

Per stabilire se il robot rischia il ribaltamento occorre distinguere due concetti di confine:

- **Poligono di supporto (Support Polygon, $\mathcal{S}$)**: inviluppo convesso sul piano del terreno ($z = 0$) di tutti i punti di contatto attivi. Quando entrambi i piedi poggiano a terra coincide con l'inviluppo convesso delle due suole; in appoggio monopodalico si restringe alla singola pianta del piede; in un **bipede su ruote** si riduce ulteriormente a **un singolo segmento** che congiunge i due punti di contatto delle ruote.
- **Proiezione del CoM vs CoP / ZMP**: l'equilibrio statico richiede che la proiezione orizzontale del **Centro di massa (CoM)** $(x, y)$ resti all'interno di $\mathcal{S}$. Nella camminata dinamica il CoM può uscire temporaneamente da $\mathcal{S}$, purché il **Centro di pressione (CoP)** — che su terreno piano coincide con il **Punto di momento zero (ZMP)**, ossia il punto al suolo in cui il momento orizzontale di ribaltamento si annulla — rimanga dentro il poligono di supporto ($p_x, p_y \in \mathcal{S}$): in tal caso la suola non ruota attorno a punta o tallone. Non appena la coppia di recupero richiesta costringerebbe lo ZMP ideale oltre il bordo della suola, il piede inizia inevitabilmente a ribaltarsi per rotolamento passivo.

### 1.2 Derivazione del Modello a pendolo inverso lineare (LIPM) \{#12-线性倒立摆模型lipm推导}

Assumiamo che il CoM del robot mantenga un'altezza costante $z_c$ ($\ddot{z} = 0 \implies F_z = m g$), che il terreno sia piano ($z_p = 0$) e che sia trascurabile la variazione del momento angolare dell'intero corpo attorno al CoM ($\dot{\mathbf{L}} = \mathbf{0}$, modello a massa concentrata). Imponendo l'equilibrio dei momenti sul piano sagittale rispetto al CoP al suolo $\mathbf{p} = [p_x, p_y, 0]^\top$:

$$
m \ddot{x} z_c - m g (x - p_x) = 0
$$

Riordinando i termini si ottiene il **Modello a pendolo inverso lineare (Linear Inverted Pendulum Model, LIPM)**:

$$
\begin{equation}\label{eq:lipm-dynamics}
\ddot{x} = \omega_0^2 (x - p_x), \qquad \omega_0 = \sqrt{\frac{g}{z_c}}
\end{equation}
$$

dove $\omega_0$ è la frequenza naturale del pendolo inverso (in $\text{rad/s}$) e $1 / \omega_0 = \sqrt{z_c / g}$ è la costante di tempo della divergenza di instabilità del CoM. Sul piano coronale vale la medesima equazione isomorfa $\ddot{y} = \omega_0^2 (y - p_y)$.

> **Intuizione fisica**: maggiore è l'altezza del CoM, minore è $\omega_0$ e più lenta è la dinamica di caduta (offrendo al controllore una finestra temporale leggermente più ampia, pur con un braccio gravitazionale maggiore). Viceversa, un bipede miniaturizzato (come MicroDuck, con altezza in piedi di circa $0.115\text{ m}$) ha $1/\omega_0 \approx 0.11\text{ s}$, quasi $1/2.6$ rispetto a un umanoide a scala reale (come Unitree G1 con altezza pelvica intorno a $0.78\text{ m}$ e $1/\omega_0 \approx 0.28\text{ s}$), risultando molto più sensibile ai ritardi di controllo e alla latenza delle osservazioni.

### 1.3 Disaccoppiamento al primo ordine con il Capture Point istantaneo (ICP / DCM) \{#13-瞬时捕获点icp--dcm一阶解耦}

L'equazione $\eqref{eq:lipm-dynamics}$ descrive un sistema instabile del secondo ordine che combina un modo esponenzialmente divergente e uno esponenzialmente convergente. Introduciamo il **Capture Point istantaneo (ICP)**, noto anche come **Componente divergente del moto (DCM)**:

$$
\xi_x = x + \frac{\dot{x}}{\omega_0}
$$

Derivando $\xi_x$ nel tempo e sostituendo l'equazione $\eqref{eq:lipm-dynamics}$, la dinamica del secondo ordine si disaccoppia immediatamente in due equazioni del primo ordine:

$$
\begin{equation}\label{eq:lipm-dcm}
\dot{x} = -\omega_0 (x - \xi_x), \qquad
\dot{\xi}_x = \omega_0 (\xi_x - p_x)
\end{equation}
$$

Questa scomposizione mette in luce la proprietà strutturale fondamentale dell'equilibrio bipede:

1. **Il CoM insegue naturalmente il Capture Point**: $\dot{x} = -\omega_0(x - \xi_x)$ è un sistema del primo ordine **intrinsecamente stabile** — finché $\xi_x$ è mantenuto sotto controllo, $x$ converge esponenzialmente verso $\xi_x$ con costante di tempo $1/\omega_0$.
2. **Tutta l'instabilità risiede in $\xi_x$**: se $p_x$ rimane fisso nel futuro, la soluzione analitica di $\eqref{eq:lipm-dcm}$ è $\xi_x(t) = p_x + (\xi_x(0) - p_x)e^{\omega_0 t}$; qualunque scostamento iniziale $(\xi_x(0) - p_x) \ne 0$ cresce esponenzialmente come $e^{\omega_0 t}$.
3. **Significato esatto di «cattura»**: quando una spinta imprime istantaneamente al robot una velocità in avanti $\dot{x} > 0$, posizionare il punto di appoggio (nuovo piede d'appoggio) esattamente in $p_x = \xi_x(0) = x + \dot{x}/\omega_0$ annulla $\dot{\xi}_x = 0$. Dal punto di vista energetico, ciò equivale esattamente al fatto che l'energia cinetica iniziale $\frac{1}{2}m\dot{x}^2$ si converta integralmente nell'energia potenziale del pendolo inverso $\frac{1}{2}m\omega_0^2(p_x - x)^2$ proprio mentre il CoM raggiunge la verticale sopra il fulcro.

### 1.4 Gerarchia a tre livelli delle strategie di recupero dai disturbi \{#14-三级抗扰恢复策略层级}

Dall'equazione $\eqref{eq:lipm-dcm}$ discende direttamente la scala progressiva in tre livelli con cui un bipede risponde a disturbi di intensità crescente:

```mermaid
flowchart TD
    D["Disturbo esterno applicato<br/>Calcolo del Capture Point xi = x + dx_dt / omega_0"] --> C1{"xi rientra ancora nel<br/>poligono di supporto attuale S?"}
    C1 -->|"Sì (piccolo disturbo)"| S1["1. Strategia di caviglia<br/>Regola la coppia alla caviglia per spostare il CoP p_x<br/>avvicinando o portando p_x oltre xi"]
    C1 -->|"No (disturbo medio / forte)"| C2{"Tramite variazione di momento angolare L_dot_y<br/>il CMP riesce a coprire xi?"}
    C2 -->|"Sì (disturbo medio)"| S2["2. Strategia di anca / momento angolare<br/>Inclina il busto o oscilla le braccia generando L_dot_y<br/>spostando il fulcro virtuale CMP fuori dal piede"]
    C2 -->|"No (disturbo forte o giunti a fine corsa)"| S3["3. Strategia di passo di recupero<br/>Solleva rapidamente la gamba e appoggia vicino a xi<br/>ricostruendo S (o rincorre con le ruote)"]
    S1 --> E["Recupero verticale: x converge esponenzialmente a p_x"]
    S2 --> E
    S3 --> E
```

| Strategia di equilibrio | Intensità del disturbo | Meccanismo fisico | Vincoli e limiti principali |
| :--- | :---: | :--- | :--- |
| **Strategia di caviglia** | Piccoli disturbi | Modula la coppia di caviglia per spostare il CoP $p_x$ sotto la pianta, comprimendo direttamente $\xi_x - p_x$ | Limitata dalla lunghezza anteroposteriore della suola e dal cono di attrito statico; di norma assorbe solo pochi centimetri di scostamento |
| **Strategia di anca-momento angolare** | Disturbi medi | Flette o estende busto, anche o braccia per generare $\dot{L}_y$, portando il fulcro virtuale di coppia al di fuori del piede | Limitata da escursione articolare, velocità/coppia di picco e impossibilità di mantenere indefinitamente un'accelerazione angolare |
| **Strategia di passo di recupero** | Forti disturbi | Esegue un passo rapido per portare il centro del successivo poligono di supporto vicino al Capture Point $\xi$ | Richiede elevata accelerazione di oscillazione della gamba, pianificazione del punto d'appoggio e coefficiente di attrito sufficiente $\mu$ |

> **Verifica pratica su CPU**: per verificare in prima persona, senza avviare GPU o MuJoCo, l'evoluzione ZOH esatta delle equazioni $\eqref{eq:lipm-dynamics}$–$\eqref{eq:lipm-dcm}$, le soglie critiche con piede asimmetrico, l'instabilità di Hopf da latenza delle osservazioni e il passaggio tra i tre livelli di recupero, consulta la [Sandbox di simulazione di equilibrio anti-spinta LIPM + Capture Point](/docs/practices/humanoid/balance-control/lipm-sandbox) (libreria standard Python senza dipendenze esterne + 12 test deterministici).

---

## 2. Estensione con momento angolare centroidale e modello CMP \{#angular-momentum-cmp}

I robot umanoidi e ruota-gamba reali non sono masse puntiformi. Quando il robot piega bruscamente il busto, slancia le braccia per salvarsi o riceve una spinta violenta, il tasso di variazione del momento angolare attorno al CoM è $\dot{\mathbf{L}} \ne \mathbf{0}$ e l'ipotesi puntiforme dell'equazione $\eqref{eq:lipm-dynamics}$ decade.

### 2.1 Convenzione del segno destrorsa e derivazione dell'equazione CMP \{#21-右手法则符号约定与-cmp-方程推导}

Mantenendo il sistema destrorso della Sezione 1.1 ($+x$ avanti, $+y$ sinistra, $+z$ alto), il punto di applicazione della forza al suolo è il CoP $\mathbf{p} = [p_x, p_y, 0]^\top$ e il vettore braccio rispetto al CoM $\mathbf{c} = [x, y, z_c]^\top$ vale $\mathbf{r} = \mathbf{p} - \mathbf{c} = [p_x - x,\; p_y - y,\; -z_c]^\top$.

Il teorema del momento angolare rispetto al CoM fornisce $\dot{\mathbf{L}} = \mathbf{r} \times \mathbf{F}$. Prendiamo la componente lungo **l'asse di beccheggio ($+y$, verso sinistra)**: per la regola della mano destra, chiudendo le dita da $+z$ verso $+x$, $\dot{L}_y > 0$ **indica un'accelerazione angolare di beccheggio in avanti (inclinazione della parte superiore del corpo in avanti)**. Sviluppando il prodotto vettoriale:

$$
\dot{L}_y = r_z F_x - r_x F_z = -z_c F_x + (x - p_x) F_z
$$

Sostituendo l'equazione traslazionale $F_x = m\ddot{x}$ e l'ipotesi di altezza costante $F_z = mg$, si ottiene la **dinamica estesa con momento angolare centroidale e l'equazione del Punto di momento centroidale (Centroidal Moment Pivot, CMP)**:

$$
\begin{equation}\label{eq:cmp-angular-momentum}
\ddot{x} = \omega_0^2 \bigl(x - p_{\text{cmp},x}\bigr), \qquad
p_{\text{cmp},x} = p_x + \frac{\dot{L}_y}{m g}
\end{equation}
$$

- **Verifica fisica del segno**: partendo da fermo in posizione eretta ($x = p_x = 0$), se il robot flette bruscamente il busto in avanti ($\dot{L}_y > 0$), dall'equazione $\eqref{eq:cmp-angular-momentum}$ segue $p_{\text{cmp},x} = +\dot{L}_y / (mg) > 0$ (il fulcro virtuale si sposta davanti alle punte dei piedi), generando un'accelerazione del CoM verso dietro $\ddot{x} = -\omega_0^2 p_{\text{cmp},x} < 0$. Ciò corrisponde esattamente all'esperienza quotidiana: quando si sta per cadere in avanti, piegare di colpo il busto o lanciare le braccia in avanti sfrutta la coppia di reazione per «tirare» indietro il CoM.
- **Forma corrispondente sul piano coronale**: dal medesimo prodotto vettoriale $\dot{L}_x = r_y F_z - r_z F_y = (p_y - y)mg + z_c m\ddot{y}$, il CMP coronale soddisfa $p_{\text{cmp},y} = p_y - \frac{\dot{L}_x}{mg}$ (segno opposto rispetto al piano sagittale, poiché nella regola della mano destra una rotazione positiva attorno a $+x$ inclina il corpo verso destra, lungo $-y$).
- **Differenza essenziale tra CoP e CMP**: il CoP $p_x$ deve restare rigorosamente confinato entro il poligono di supporto fisico $\mathcal{S}$ dei piedi; il CMP $p_{\text{cmp},x}$ è invece l'intersezione tra il terreno e la retta d'azione della forza totale di reazione al suolo passante per il CoM. Finché esiste $\dot{L}_y \ne 0$, il CMP può **uscire temporaneamente oltre il bordo del piede**, ampliando sensibilmente la fascia di Capture Point recuperabili senza muovere un passo. Analogamente, una variazione di momento angolare di imbardata $\dot{L}_z$ si traduce in una coppia torsionale sotto il piede: se un rapido movimento delle braccia si combina con un attrito insufficiente al suolo, provoca slittamento torsionale sul posto e deriva di imbardata (vedi [Tracking del movimento a corpo intero: accoppiamento dinamico tra arti superiori e inferiori](/docs/practices/humanoid/motion-tracking/placeholder#upper-lower-coupling)).

### 2.2 Dimensioni finite del piede e vincolo anolonomo laterale nei bipedi su ruote \{#22-有限足底尺寸与两轮足非完整约束}

Quando si applica l'equazione $\eqref{eq:cmp-angular-momentum}$ a un robot reale entrano in gioco tre vincoli fisici spesso trascurati nei modelli puramente teorici:

1. **Dimensioni finite del piede e margine di CoP**:
   Nei piccoli bipedi la lunghezza del piede è minuscola e la randomizzazione del CoM o piccole tolleranze di assemblaggio possono facilmente violare il supporto statico. Nel codice sorgente di MicroDuck, i commenti di audit in `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` segnalano esplicitamente che **il tallone dista appena `20 mm` dietro l'asse della caviglia**: spingendo in precedenza la randomizzazione del CoM del busto fino a `±30 mm`, il CoM randomizzato usciva interamente dal poligono di supporto, impedendo l'apprendimento dell'equilibrio all'indietro e forzando un'andatura nervosamente affrettata; il limite finale è stato quindi ridotto a `±15 mm`.
2. **Vincolo anolonomo laterale del bipede su ruote (resistenza anisotropa ai disturbi)**:
   Come analizzato nel [capitolo 5 di Flamingo](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (attualmente in cinese), un **bipede su ruote** poggia soltanto sulla linea congiungente le due ruote e manifesta una forte asimmetria fisica tra i due assi orizzontali:
   - **Piano sagittale (asse $x$)**: le ruote possono rotolare attivamente lungo la direzione d'urto «rincorrendo il CoM», il che equivale a spostare dinamicamente $p_x$ per assorbire grandi impulsi; perciò nello stress test di Flamingo l'intervallo longitudinale è impostato a $\Delta v_x \in [0.4, 1.4]\text{ m/s}$.
   - **Piano coronale (asse $y$)**: a causa del **vincolo anolonomo di puro rotolamento senza slittamento laterale**, le ruote non possono scorrere trasversalmente e qualsiasi impulso laterale si trasforma direttamente in un forte momento angolare di rollio attorno al punto di contatto. Il robot può reagire solo comprimendo la gamba sul lato caricato, estendendo l'altra, azionando l'abduzione `hip_joint` e sterzando bruscamente per convertire l'inclinazione laterale in inclinazione longitudinale; di conseguenza l'intervallo di prova laterale è nettamente più severo ($\Delta v_y \in [0.3, 1.0]\text{ m/s}$).
3. **Accoppiamento con il cono di attrito statico**: sia nello spostamento del CoP con la caviglia sia nell'accelerazione delle ruote, la condizione $F_t = \sqrt{F_x^2 + F_y^2} \le \mu F_n$ costituisce un limite rigido. Quando $\mu$ cala, picchi eccessivi di coppia causano slittamento a vuoto, azzerano la forza di recupero e accelerano la caduta.

---

## 3. Ricette di addestramento RL anti-spinta e modalità di guasto tipiche \{#rl-push-recovery}

Le politiche moderne per bipedi e ruota-gamba raramente risolvono in forma esplicita il sistema LIPM / CMP; al contrario, in simulazione GPU parallela combinano **impulsi di velocità di spinta + regolarizzazione su postura e momento angolare + domain randomization + vincoli o curriculum** facendo emergere spontaneamente la catena coordinata «caviglia — anca — passo di recupero».

### 3.1 MicroDuck RL: correzione dell'attribuzione e verifica delle configurazioni reali \{#31-microduck-rl修正引用偏差并核对真实源码配置}

:::note[Nota di rettifica delle fonti]
Una versione precedente di questa pagina attribuiva l'intervallo di spinta `±0.3 m/s` alle [note sperimentali e movimenti creativi di MicroDuck](/docs/practices/humanoid/microduck-rl/experiment-notes) (attualmente in cinese). Una verifica diretta ha confermato che `experiment-notes.md` documenta soltanto i test di accettazione offscreen a condizioni fisse (`RollerStandUp`, `Velocity-Swizzle`, `BallKick-Flat` e la lista storica delle riproduzioni) e **non riporta i parametri di spinta dell'addestramento**. Tutti i valori nella tabella seguente provengono direttamente dai file di configurazione degli ambienti sotto `codes/practices/humanoid/microduck-rl/src/mjlab_microduck/tasks/`.
:::

| File di configurazione | Compito | Intervallo di impulso `push_robot` | Intervallo di attivazione / curriculum |
| :--- | :--- | :---: | :--- |
| `microduck_velocity_env_cfg.py` | Camminata su piano / terreno accidentato | `(-0.3, 0.3) m/s` | Ogni `3.0–6.0 s` (nell'audit 2026-07 ridotto da `±0.5`, poiché spinte superiori alla velocità massima di camminata `0.4 m/s` inducevano un'andatura eccessivamente tesa e «nervosa») |
| `microduck_velocity_rollers_env_cfg.py` | Tracking velocità su pattini a rotelle | `(-0.2, 0.2) m/s` | Ogni `3.0–6.0 s` (aderenza ridotta sui pattini, spinta più moderata rispetto alla camminata) |
| `microduck_ground_pick_env_cfg.py` | Raccolta quasi statica da terra | `(-0.15, 0.15) m/s` | Ogni `3.0–6.0 s` in addestramento, ridotto a `2.0–4.0 s` in `play` (i commenti specificano che `±0.3 m/s` lo abbatteva persino da fermo in piedi) |
| `microduck_standup_env_cfg.py` | Rialzata autonoma da seduto / prono | Finale `(-0.3, 0.3) m/s` | `push_curriculum`: `0 → ±0.08 (iter 500) → ±0.3 (iter 1000)` per proteggere l'esplorazione iniziale del ribaltamento |
| `microduck_ball_kick_env_cfg.py` | Calcio monopodalico con chiusura posturale | Finale `(-0.3, 0.3) m/s` | `push_curriculum`: `0 → ±0.08 (iter 500) → ±0.3 (iter 1000)` per non interrompere prematuramente la fase di oscillazione |
| `microduck_sitstand_env_cfg.py` | Transizione bidirezionale seduto ↔ in piedi | Finale `(-0.3, 0.3) m/s` | Curriculum fortemente ritardato: `0 → ±0.05 (1000) → ±0.10 (1500) → ±0.20 (2000) → ±0.30 (2500)` per evitare che spinte in discesa spingano il robot a «rinunciare a sedersi» |
| `microduck_roller_standup_env_cfg.py` | Rialzata sui pattini a rotelle | Finale `(-0.2, 0.2) m/s` | `push_curriculum`: `0 → ±0.08 (500) → ±0.2 (1000)` |
| `microduck_spin_env_cfg.py` / `microduck_roller_crouch_env_cfg.py` | Rotazione sul posto / accovacciamento su pattini | `(-0.2, 0.2) m/s` | Disturbo costante moderato |
| `microduck_roulade_env_cfg.py` | Abilità base di capovolta in avanti | Rimosso (`del push_robot`) | Spinte esterne disattivate nella fase pura di capovolta |

Oltre alle spinte, la ricetta complementare di `microduck_velocity_env_cfg.py` offre riferimenti pratici preziosi:
- **Regolarizzazione di postura e momento angolare**: `upright` (peso `2.0`, `std = √0.05`, introdotto per correggere il vecchio `1.0 / std² = 0.1` in cui un'inclinazione in avanti di `4°` era pressoché gratuita e circa `2/3` delle cadute avvenivano in avanti), `body_ang_vel` (`-0.05`), `angular_momentum` (`-0.02`), `action_rate_l2` (curriculum progressivamente irrigidito da `-0.1` a `-1.0`).
- **Latenza delle osservazioni e DR fisica**: curriculum del CoM di `trunk_base` limitato a `±15 mm`, CoM della testa entro `±10 mm`, attrito della suola `(0.7, 1.3)`, disallineamento casuale degli assi IMU `±6°`, offset degli encoder `±0.015 rad`, ritardo dell'IMU pari a `0–1` passi di controllo e di `joint_vel` pari a `1` passo, massa e inerzia randomizzate congiuntamente in `[0.95, 1.05]` tramite `dr.pseudo_inertia`.

### 3.2 Bipede su ruote Flamingo: vincoli CaT e stress test anisotropo \{#32-flamingo-两轮足cat-约束与各向异性压测机制}

Nel [capitolo 3 di Flamingo: apprendimento per rinforzo vincolato (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) (attualmente in cinese), la politica adotta **CaT (Constraints as Terminations, ICRA 2024, [arXiv:2403.18765](https://arxiv.org/abs/2403.18765))**: invece di accumulare pesi negativi manuali, ogni violazione $c_i \ge 0$ viene normalizzata con la media mobile del massimo di batch ($\tau = 0.95$) e mappata in una probabilità di terminazione virtuale morbida $\delta_t = \max_i p_i \in [0, 1]$, comprimendo dinamicamente il fattore di sconto effettivo GAE a $(1 - \delta_t)\gamma$ senza resettare la simulazione fisica (solo i vincoli rigidi come `base_contact` applicano $\delta_t = 1.0$ con reset fisico). I vincoli morbidi tipici coprono saturazione di coppia (`joint_effort`, `p_max = 0.05`), eccesso di velocità articolare (`vel_limits`, `p_max = 0.10`), allineamento simmetrico delle gambe (`joint_align_*`, `p_max = 0.25`) e stazionarietà a comando nullo (`stand_still`, `p_max = 0.25`).

Nel modulo `sim2sim_onnx/manager/` del [capitolo 5 di Flamingo: valutazione della robustezza](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (attualmente in cinese), lo stress test in quattro dimensioni implementa tre accorgimenti fisici essenziali:
- `PushManager.apply_push`: applica un impulso istantaneo di velocità a $t_{\text{push}} \in [5.0, 15.0]\text{ s}$, separando la scansione **sagittale $\Delta v_x \in [0.4, 1.4]\text{ m/s}$** da quella **coronale $\Delta v_y \in [0.3, 1.0]\text{ m/s}$**;
- `InertiaManager.balance_inertia`: ordina e limita i tre momenti principali di inerzia dopo la randomizzazione per garantire la **disuguaglianza triangolare dei corpi rigidi $I_1 + I_2 \ge I_3$**, evitando l'errore di compilazione MuJoCo `Error: inertia must satisfy A + B >= C`;
- `NoiseManager`: somma rumore su angoli articolari $U(-0.04, 0.04)\text{ rad}$, velocità articolari $U(-1.5, 1.5)\text{ rad/s}$, giroscopio $U(-0.2, 0.2)\text{ rad/s}$ e offset iniziale dei giunti $U(-0.2, 0.2)\text{ rad}$.

> [!WARNING] Distinguere gli intervalli di tendenza di riferimento dai benchmark misurati localmente
> Gli intervalli comparativi **PPO vs CaT** riportati nel [capitolo 5 §5.4 di Flamingo](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#benchmark-analysis) (attualmente in cinese) — inclusi tasso di sopravvivenza e $\text{TSR}$ — sono **andamenti rappresentativi di riferimento utili a verificare la riproduzione**, non benchmark misurati localmente su GPU / MuJoCo in questo repository; non vanno quindi citati come risultati sperimentali già eseguiti e verificati.

### 3.3 Unitree G1: limiti verificati di resistenza alle spinte e trappola del falso recupero RSI \{#33-unitree-g1已验证推撞边界与-rsi-假恢复陷阱}

I risultati reali e simulati già registrati nel repository per Unitree G1 delimitano due confini chiari:

- **Test di spinta laterale WASM / MuJoCo nel browser (G1 12-DoF / H1 10-DoF / H1-2 12-DoF)**: secondo [Sim2Sim e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) (attualmente in cinese) e `simulation/models.json`, tutte e tre le politiche Unitree ricevono un impulso di velocità laterale `pushSpeed = 0.55 m/s`; sotto tale spinta G1 mantiene il recupero verticale continuo con altezza minima del bacino `minZ > 0.65 m` e verticalità minima `minUp > 0.90`.
- **Confine di impulso di forza della politica AMP a 29-DoF (`Unitree-G1-AMP-Flat`)**: come riportato in [AMP, rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions#amp-experience) (attualmente in cinese), sotto una **spinta laterale da 300 N** il modello si abbassa fino a `0.65 m` e **recupera in modo continuo fino a `0.77 m` senza reset**; al contrario, dopo un **abbattimento da 560 N** (`root_z = 0.07 m`), in 12 secondi riesce a sollevarsi solo fino a circa `0.20 m` senza riuscire a rimettersi in piedi autonomamente.

:::danger[Regola ferrea di valutazione: evitare il «falso recupero da reset ritardato RSI»!]
Nelle configurazioni di imitazione con inizializzazione allo stato di riferimento (RSI), se la modalità di valutazione mantiene `delay_reset_env_ratio = 1.0` e `max_delay_steps = 250` (circa `5 s`), il robot caduto viene **resettato forzatamente e teletrasportato** dopo 5 secondi in un fotogramma casuale della sequenza di rialzata del motion capture, creando nei replay visivi l'illusione che «si sia rialzato da solo dopo essere stato abbattuto». **Per validare la rialzata e la resistenza limite alle spinte occorre disattivare il reset ritardato (ad esempio impostando `max_delay_steps = 1e7`) e verificare insieme la curva continua `root_z(t)` e l'assenza di eventi `done/reset`.**
:::

### 3.4 Guida rapida alle modalità di guasto tipiche \{#34-典型失效模式速查}

| Sintomo di guasto | Causa principale tipica | Intervento ingegneristico |
| :--- | :--- | :--- |
| **Andatura perennemente rigida, a saltelli corti e nervosi** | Ampiezza delle spinte di addestramento molto superiore alla velocità massima di marcia, oppure CoM randomizzato fuori dal poligono di supporto | Ridurre la spinta in linea con la velocità di crociera (es. MicroDuck `±0.5 → ±0.3 m/s`) e confinare l'offset del CoM entro il supporto (`±15 mm`) |
| **Il compito di transizione degenera nello «stare fermo sul posto»** | Spinte intense attivate prima che la politica abbia esplorato l'abilità di base (rialzata / seduta / calcio) | Introdurre `push_curriculum` aumentando la spinta a gradini dopo il consolidamento dell'abilità (cfr. `microduck_sitstand_env_cfg.py`) |
| **Protezione da sovracorrente o vibrazioni ad alta frequenza durante il recupero** | Coppie bloccate a lungo sul limite di saturazione oppure assenza di penalità di fluidità e rumore sensoriale | Monitorare il $\text{TSR}\%$, introdurre vincoli morbidi CaT o irrigidimento graduale di `action_rate_l2` e iniettare rumore su encoder e giroscopio |
| **Spaccata o slittamento immediato alla prima spinta su suolo scivoloso** | Intervallo di attrito troppo stretto in addestramento o accelerazione brusca della ruota | Applicare randomizzazione dell'attrito, stress test a $\mu$ decrescente e limitazione dei picchi istantanei di coppia |
| **Errore di compilazione MuJoCo sul modello randomizzato** | Rumore indipendente sui tre momenti principali di inerzia che viola la disuguaglianza triangolare | Ordinare e limitare i momenti con `InertiaManager.balance_inertia` garantendo $I_1 + I_2 \ge I_3$ |
| **Salto istantaneo a «falsa rialzata» nella curva di valutazione** | Reset ritardato residuo che attiva un teletrasporto RSI | Disattivare il reset ritardato e registrare congiuntamente `root_z(t)` e i flag `done/reset` |

---

## 4. Protocollo quantitativo di stress test anti-disturbo \{#benchmarking}

Valutare una politica di equilibrio non significa scegliere la clip video più riuscita. È buona prassi fissare il seed casuale, eseguire $N = 50$ episodi × $T = 20\text{ s}$ (1000 passi di controllo a $50\text{ Hz}$) e **scansionare sempre separatamente il piano sagittale ($\pm x$) e il piano coronale ($\pm y$)**, raccogliendo le 6 metriche seguenti (modello di script nel [capitolo 5 §5.3 di Flamingo](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval#batch-script), attualmente in cinese):

| Dimensione di stress test | Modalità di prova (seed fisso) | Metrica quantitativa e criterio di giudizio |
| :--- | :--- | :--- |
| **Tasso di sopravvivenza e soglia di instabilità** | Incremento graduale dell'impulso separato su sagittale ($\pm x$) e coronale ($\pm y$) (es. MicroDuck `0.05 → 0.4 m/s`, Flamingo `Δv_x: 0.4 → 1.4`, `Δv_y: 0.3 → 1.0 m/s`) | **Tasso di sopravvivenza (`SR%`)**: percentuale di episodi completati fino a `20 s` senza contatti illegali di altri link; più impulso critico per direzione |
| **Tempo di recupero ($t_{\text{rec}}$)** | Durata dall'istante dell'impulso al ritorno in regime stazionario | Secondi necessari per rientrare stabilmente in $\lvert \text{roll} \rvert, \lvert \text{pitch} \rvert < 5^\circ$ con errore di velocità `< 0.15 m/s` (criterio del capitolo 5 di Flamingo) |
| **Inclinazione di picco e altezza minima** | Campionamento delle traiettorie di `roll`, `pitch` e altezza della radice `z` nei `2 s` successivi alla spinta | Angolo di inclinazione massimo, quota minima `min z`, assenza di auto-collisioni |
| **Tasso di saturazione della coppia (`TSR%`)** | Frequenza con cui la coppia calcolata avvicina il limite durante il recupero | Quota di passi articolari con $\lvert \tau_{\text{computed}} \rvert \ge 0.98\,\tau_{\max}$ (stima del margine termico e di sovracorrente su hardware reale) |
| **Deriva residua a velocità nulla** | Comando mantenuto a `[0, 0, 0]` da fermo, con applicazione di un impulso singolo | Capacità di arrestarsi nuovamente dopo il passo di recupero, deriva orizzontale stazionaria e velocità residua |
| **Degrado di attrito e inerzia** | Riduzione progressiva dell'attrito ($\mu \in \{1.0, 0.6, 0.4, 0.25, 0.15\}$) con carichi eccentrici e rumore | Coefficiente di attrito critico di slittamento $\mu_{\text{crit}}$ e sensibilità anisotropa |

> **Confine di verifica**: la tabella sopra definisce un protocollo ingegneristico riproducibile; in questo ambiente privo di GPU non sono state rieseguite le 50 prove complete per Flamingo o MicroDuck. Il comando di verifica automatica tra motori già presente e immediatamente eseguibile nel repository è `npm run check:simulation`.

---

## 5. Esperimenti pratici ed estensioni tra piattaforme \{#hands-on}

- **Sandbox di simulazione LIPM + Capture Point su CPU senza dipendenze**: apri la [Sandbox di simulazione di equilibrio anti-spinta LIPM + Capture Point](/docs/practices/humanoid/balance-control/lipm-sandbox) ed esegui direttamente i test deterministici e la CLI sotto `codes/practices/humanoid/lipm-capture-point-sandbox/` per confrontare su `g1_scale` e `microduck_scale` le soglie critiche di caviglia, CMP a momento angolare limitato, cattura multi-passo e sensibilità a `80 ms` di latenza delle osservazioni.
- **Test di spinta in tempo reale nel browser senza configurazione**: apri il [laboratorio di simulazione online](/simulation), seleziona dal menu a sinistra uno dei seguenti modelli bipedi o umanoidi e clicca su **Spinta esterna** (oppure premi **`P`** dopo aver attivato l'area grafica) per applicare impulsi orizzontali ciclici nelle quattro direzioni (valori verificati da `simulation/models.json` e `src/components/SimulationLab/index.tsx`):
  - **Unitree G1** (12-DoF LSTM, `pushSpeed = 0.55 m/s`)
  - **Unitree H1** (10-DoF LSTM, `pushSpeed = 0.55 m/s`)
  - **Unitree H1-2** (12-DoF LSTM, caviglia a doppio asse, `pushSpeed = 0.55 m/s`)
  - **MicroDuck** (14-DoF PPO, modello motore XL330 BAM M6 + ritardo `20 ms`, `pushSpeed = 0.25 m/s`)
  - Puoi anche confrontarli direttamente con i quadrupedi **Unitree Go2** (`0.75 m/s`), **Pupper v3** (`0.35 m/s`) o **Petoi Quaddle** (`0.18 m/s`) per osservare la differenza tra appoggio stretto bipede e appoggio largo quadrupede.
- **Percorso completo Unitree G1** (attualmente in cinese): [Panoramica locomozione Unitree G1](/docs/practices/humanoid/unitree-g1/) · [1. Funzioni di ricompensa e dinamica](/docs/practices/humanoid/unitree-g1/reward-and-training) · [2. Sim2Sim e deployment LSTM nel browser](/docs/practices/humanoid/unitree-g1/sim2sim-and-web) · [3. AMP, rialzata e controllo a corpo intero GR00T](/docs/practices/humanoid/unitree-g1/whole-body-extensions)
- **Corso in 6 capitoli sul bipede su ruote Flamingo**: [0. Panoramica del corso](/docs/practices/humanoid/flamingo-isaaclab/intro) · [3. Apprendimento per rinforzo vincolato (CaT)](/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl) (attualmente in cinese) · [5. Valutazione della robustezza](/docs/practices/humanoid/flamingo-isaaclab/robustness-eval) (attualmente in cinese)
- **Serie bipede MicroDuck** (attualmente in cinese): [Introduzione a MicroDuck RL](/docs/practices/humanoid/microduck-rl/) · [Curriculum in 12 passi di salto dell'ostacolo](/docs/practices/humanoid/microduck-rl/wall-curriculum) · [Note sperimentali e movimenti creativi](/docs/practices/humanoid/microduck-rl/experiment-notes)
- **Moduli collegati e fondamenti teorici**: [Tracking del movimento a corpo intero per umanoidi](/docs/practices/humanoid/motion-tracking/placeholder) · [Frontiere del controllo generalista a corpo intero per umanoidi e dell'allineamento fisico (HOVER / ExBody2 / ASAP / GEAR-SONIC)](/docs/practices/humanoid/motion-tracking/wbc-foundation-models) · [Controllori: PID → LQR → MPC](/docs/foundations/controllers/intro) · [Controllo RL con PPO](/docs/foundations/rl-for-robotics/ppo)
