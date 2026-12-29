---
title: Progetti AMD
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Guida pratica al calcolo eterogeneo AMD e alla robotica edge: riepilogo delle baseline verificate per tutti i 5 progetti e 10 sottopagine su AUP Learning Cloud e Radeon AI PRO R9700, mappatura dello stack eterogeneo, integrazione con l'architettura di inferenza asincrona a tre frequenze, insidie comuni ROCm e percorsi di studio."
---

# Progetti AMD

Esplora i percorsi su piattaforma AMD dedicati a sperimentazione in cloud, addestramento con apprendimento per rinforzo, apprendimento per imitazione e deployment edge nell'intelligenza incarnata. Questa sezione organizza contenuti intorno a progetti completi e riproducibili che coprono configurazione dell'ambiente, allineamento numerico, regressione fisica, verifica dei risultati e ciclo chiuso della validazione Sim2Sim, per i lettori che desiderano collegare algoritmi e robot sull'**ecosistema AMD ROCm e Ryzen AI**.

:::caution[Perimetro di verifica e disciplina delle prove]
Tutti i dati quantitativi di questa guida derivano rigorosamente dai **registri archiviati di addestramento e simulazione su AMD Radeon AI PRO R9700 (`gfx1201`, 32 GiB)** e dalle **specifiche di riferimento della piattaforma AUP Learning Cloud** presenti nelle sottopagine di questa sezione. Questa pagina **non contiene dati non misurati in questo repository relativi a latenza di inferenza edge (ms), FPS, degrado da quantizzazione o esperimenti su hardware reale su NPU Ryzen AI, dispositivi edge embedded, MIGraphX oppure ONNX Runtime**.

- AUP Learning Cloud è attualmente in fase di accesso anticipato: modelli hardware, durata delle sessioni, archiviazione e regole sui crediti possono variare in base agli avvisi ufficiali;
- ROCm Warp e MuJoCo Warp sono rami sperimentali: il replay in simulazione su singola GPU o la crescita della curva di ricompensa non implicano compatibilità garantita su tutte le schede Radeon o Instinct, né equivalgono a robustezza multi-seed o collaudo di sicurezza su robot reali;
- Per eseguire benchmark di latenza e jitter sull'hardware edge target, utilizza e compila con misure reali il [modello di registrazione su hardware target per l'architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template).
:::

## 1. Matrice completa dei progetti e baseline verificate \{#project-matrix}

La tabella seguente riepiloga hardware reale, stack software e risultati principali di tutti e 5 i progetti della sezione AMD nelle rispettive sottopagine (utilizzabile esclusivamente per la scelta del progetto e il controllo di riproducibilità: i progetti differiscono per iperparametri, backend fisici e compiti e non costituiscono un benchmark comparativo tra hardware):

| Progetto | Directory sorgente | Divisione del calcolo e hardware | Versioni stack software | Baseline principali verificate (tracciabili alle sottopagine) |
| :--- | :--- | :--- | :--- | :--- |
| [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (attualmente in cinese) | Piattaforma open-source esterna (AMD Research) | APU Ryzen AI in cloud (specifiche di riferimento incl. Max+ 395 / 9 HX 370) | JupyterHub, Code Server, immagini ROCm | Specifiche di riferimento: Zen 5 + RDNA 3.5 + XDNA 2 (circa 50 TOPS); spazio persistente predefinito `20 GB` (`/home/jovyan`), sessione predefinita `20` minuti; **nessun dato di inferenza NPU misurato in questo repository** |
| [Locomozione Go2 · MJX](/docs/practices/amd/unitree-rl-mjx) | `codes/practices/amd/unitree-rl-mjx/` | Simulazione fisica e addestramento interamente su GPU; R9700 (`gfx1201`) vs CUDA A40 / RTX 3090 | ROCm 7.2.4 (`jax-rocm7-plugin==0.11.0`) e ROCm 10.1 / 10.2 (plugin nativi `whl-next`) | Picco VRAM con `4096` ambienti paralleli: ROCm ~**4.6 GB**, CUDA ~**1.5 GB**; ROCm 7.2.4 completo 980 milioni di passi ~**7.9 ore** (A40 ~**5.5 ore**); aggiornato a **ROCm 10.2.0 + `jax==0.11.2`**, `984` milioni di passi misurati in **16,136 s (4.48 ore, 62.4k steps/s, accelerazione 1.76×)**, ricompensa finale **51.20**, errore massimo ONNX **`1.91e-6`** (contratto `< 1e-5`) |
| [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (attualmente in cinese) | `codes/practices/amd/microduck-rl/` | Simulazione fisica su GPU (ROCm Warp) + PPO; R9700 (`gfx1201`) | ROCm SDK 7.2.4, PyTorch `2.9.1+rocm7.2.1`, ROCm Warp `1.13.0+rocm.0` (`6530951`), MuJoCo Warp `3.8.1` (`9229bb9`), `mjlab 1.3.0` | Correzioni di compatibilità su tre livelli; regressione di contatto dinamico (caduta sfera 5 cm, 200 passi) **`final_z=0.049633, max_contacts=1`**; test unitari **`152 passed`**; con `seed=42` fisso in due fasi **1,500 update PPO** cumulativi (`9,216,000` transizioni, wall time **2,215.2 s**), miglior replay `model_750.pt` (spostamento in 4 s `0.3251 m`, media `0.0799 m/s`, errore `0.0784 m/s`, `termination=0`) |
| [Addestramento bimanuale con ACT · AMD ROCm](/docs/practices/amd/vla-act) (attualmente in cinese) | `codes/practices/amd/vla/act/` | Addestramento BF16 + valutazione in ciclo chiuso MuJoCo EGL; R9700 (32 GiB) | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`, `triton-rocm==3.6.0`, `lerobot==0.6.1`, TorchCodec `0.10.0` | `50` episodi / `20,000` fotogrammi / `50 Hz` (`chunk_size=100`); **10,001 passi** (`batch=32`, lr `2e-5`) in **3,028 s** (~50 min 28 s, ~3.35 step/s), picco VRAM allocata **6.10 GiB**, loss finale / minima `0.1214 / 0.0860`; successo su 20 episodi **10/20 (50%)**, ricompensa massima media `2.70 / 4.0`, tempo di valutazione `185.0 s` |
| [Esplora il quadrupede Pupper](/docs/practices/amd/pupper-control/intro) | `codes/practices/amd/cs123/6.rl_pupper` | `8` processi CPU MuJoCo `3.7.0` (`250 Hz`) + PPO MLP `[256, 256]` su R9700 (`50 Hz`) | PyTorch `2.10.0+rocm7.0` / HIP `7.0.51831`, SB3, Gymnasium | `v1` (3M passi) `58.97` punti / sopravvivenza `83.4%`; `v2 stable` (20M passi, ~53 min 32 s) `81.09` punti / `100%` / RMSE globale `0.101 m/s`; `v3 precision` (+10M passi, ~24 min 08 s) punteggio complessivo **`84.48`** / sopravvivenza **100%** / RMSE velocità lineare globale **`0.062 m/s`** (traslazione `0.080 m/s`, imbardata `0.151 rad/s`, inclinazione media `3.45°`); la linea VLA è un percorso di progettazione d'interfaccia, **senza misure di latenza al momento** |

:::note[Chiarimento sulle baseline di addestramento Go2]
[Panoramica locomozione Go2](/docs/practices/amd/unitree-rl-mjx), [Configurazione ambiente](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) e [Addestramento politica di velocità Go2](/docs/practices/amd/unitree-rl-mjx/training) separano ora in modo uniforme le due generazioni di stack software: **ROCm 7.2.4** (Ubuntu 24.04 + `jax==0.11.0`, `wall_s: 28,285.8 s`, valutazione finale in addestramento `51.20`, `eval.json` su 32 episodi `58.81`) a confronto con **NVIDIA A40** (`21,117.8 s` / `58.82`); e, su **Ubuntu 26.04.1 LTS + `whl-next`**, sia la verifica a budget ridotto su **ROCm 10.1.0 + `jax==0.11.1`** (`22,413,312` passi in `835.7 s`, throughput ~`58.3k steps/s`, ritorno `39.80`, errore max ONNX `1.13e-6`, camminata in 20 s `7.77 m`), sia la misura completa su `984M` passi con **ROCm 10.2.0 + `jax==0.11.2`** (`16,136 s` / `4.48 ore` / `62.4k steps/s` / accelerazione `1.76×` / valore finale `51.20` / errore max ONNX `1.91e-6`).
:::

Nella selezione del progetto e nella riproduzione occorre prestare particolare attenzione a quattro conclusioni sperimentali sui limiti osservati:

- **Scostamento di tracking nella validazione Sim2Sim su stack ufficiale Go2**: sullo stesso checkpoint, escludendo il transitorio dei primi `2 s` e calcolando la media a regime, la marcia avanti `vx = 1.0 m/s` passa da `0.93` in MJX a `0.85` nello stack ufficiale; lo spostamento laterale `vy = 0.4 m/s` scende da `0.30` a `0.18`; la rotazione sul posto `wz = 0.8 rad/s` scende da `0.81` a `0.41` (per via della scena a collisione completa, delle differenze tra solutori e del percorso PD a `1 kHz`, oltre al fatto che l'imbardata in addestramento è generata da un servo di prua mentre lo stack di deployment riceve direttamente il comando `wz` da joystick).
- **Controesempio MicroDuck e disciplina del replay**: nel replay a `lin_vel_x=0.15`, `model_750.pt` raggiunge ancora soltanto circa il `53%` della velocità target e non può essere considerato completamente convergente; ancora più istruttivo è il fatto che, prima di correggere la cache broadphase dinamica, una run poi scartata aveva raggiunto una ricompensa di `45.4360` con `nan_state=0`, ma al replay reale l'altezza del torso precipitava a **`-78.45 m`** (caduta libera attraverso il suolo), dimostrando che il criterio di accettazione deve basarsi sul replay fisico reale e non su una singola curva.
- **Confine tra ACT e VLA condizionati al linguaggio**: ACT non riceve istruzioni in linguaggio naturale ed è sostanzialmente una baseline di apprendimento per imitazione di azioni continue (utile per acquisire intuizione su action chunking e pipeline dati); rispetto al [tutorial ACT da 50k passi su NVIDIA RTX 4080 SUPER](/docs/practices/vla/act) (attualmente in cinese; `batch=8`, lr `1e-5`, `39 min 14 s`, `50%`), gli iperparametri differiscono e non consentono un confronto diretto della velocità di addestramento.
- **Limiti e guasti noti su Pupper**: il punteggio complessivo `v3 precision` è una metrica interna di ordinamento del progetto e non uno standard universale; la politica traccia stabilmente i comandi in avanti a `0.4` e `0.6 m/s`, ma **sul comando a bassa velocità `vx = 0.2 m/s` tende ancora a restare ferma sul posto**, mostra lieve overshoot in retromarcia e passo laterale e lieve sottosterzo in imbardata; l'ambiente attuale è privo di Domain Randomization, forze ai piedi e storia dei fotogrammi, resta confinato a simulazioni deterministiche su terreno piano e non può essere trasferito direttamente su robot reale.

### Elenco di navigazione delle sottopagine \{#subpage-directory}

L'elenco seguente copre tutti i 5 progetti e le **10 sottopagine** della sezione AMD (4 tradotte in italiano; le restanti 6 sono contrassegnate come attualmente in cinese), con rotte canoniche interne al sito:

| # | Progetto | Sottopagina | Contenuto principale | Stato di verifica |
| ---: | :--- | :--- | :--- | :--- |
| 1 | AUP Cloud | [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (attualmente in cinese) | Uso da browser di JupyterHub / Code Server su APU Ryzen AI, confronto con Radeon Cloud, autoverifica `rocm-smi` e regole di persistenza da 20 GB | Specifiche di riferimento in accesso anticipato (nessuna misura NPU in repo) |
| 2 | Go2 MJX | [Panoramica locomozione Go2 · MJX](/docs/practices/amd/unitree-rl-mjx) | Baseline su due generazioni del porting di `unitree_rl_mjlab@1425b15f`, diagramma MJX→ONNX→C++ ufficiale, tabella ROCm e artefatto `policies/go2/velocity/v0/` | Baseline R9700 (`7.2.4` / `10.1` / `10.2`) e A40 separate e allineate |
| 3 | Go2 MJX | [1. Configurazione ambiente e vincoli hardware](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) | Installazione multi-backend `uv`, verifica SHA-256 delle mesh Go2 da 27 MB, note `whl-next` ROCm 10.1 / 10.2, vincoli noti `gfx1201` e requisiti VRAM | Misurato su R9700 (`7.2.4` / `10.1` / `10.2`) e A40 / 3090 |
| 4 | Go2 MJX | [2. Addestramento politica di velocità Go2](/docs/practices/amd/unitree-rl-mjx/training) | Mappatura PPO `rsl_rl ↔ brax`, flusso dati delle patch di aggiramento, confronto tempi/criteri tra due generazioni, rendering GIF offline e risoluzione problemi | Misurato su R9700: `7.9 h` (`7.2.4`) e `4.48 h` (`10.2.0`) |
| 5 | Go2 MJX | [3. Esportazione ONNX e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) | Contratto numerico (`< 1e-5`) tra ONNX con normalizzazione integrata e `deploy.yaml`, build dello stack C++ ufficiale non modificato, test DDS `-n lo` e FIFO, confronto errori a regime | Esportazione R9700 e validazione Sim2Sim in ciclo chiuso verificate |
| 6 | MicroDuck RL | [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (attualmente in cinese) | Compilazione da sorgente di ROCm Warp / MuJoCo Warp, fix di compatibilità su tre livelli, regressione contatto dinamico su caduta sfera, ripresa a 1,500 update, replay checkpoint e controesempio scartato | Verificato su ramo sperimentale R9700 (`152 passed`) |
| 7 | ACT bimanuale | [Addestramento bimanuale con ACT · AMD ROCm](/docs/practices/amd/vla-act) (attualmente in cinese) | Lockfile ROCm isolato, addestramento BF16 da 10,001 passi, ripresa da checkpoint, valutazione MuJoCo EGL su 20 episodi e artefatti automatici MP4/GIF/keyframe | Misurato su R9700 (`10/20`, `50%`) |
| 8 | Quadrupede Pupper | [Esplora il quadrupede Pupper](/docs/practices/amd/pupper-control/intro) | Architettura a doppia linea, baseline `v1/v2/v3` e confini `vx=0.2 m/s`, tabella risoluzione ROCm/HIP/permessi/EGL e requisiti di consegna | Guida al progetto (Locomotion misurata / VLA come specifica) |
| 9 | Quadrupede Pupper | [Pupper Locomotion · Politica RL](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese) | Semantica HIP e permessi device, osservazioni 48D, residui PD 12D, 12 termini di ricompensa, benchmark fisso su 15 episodi, curve `v1/v2/v3` e analisi del guasto a `vx=0.2 m/s` | Misurato su R9700 il 2026-08-11 (`84.48` punti) |
| 10 | Quadrupede Pupper | [Pupper VLA · Intelligenza visione-linguaggio-azione](/docs/practices/amd/pupper-control/vla) | Flusso dati stratificato con bypass E-stop, specifica contrattuale `observe/walk/turn/stop/get_state` (con timeout/degradazione) e tabella guasti su 5 livelli | Specifica di interfaccia (nessuna misura di latenza al momento) |

## 2. Stack di calcolo eterogeneo AMD e mappatura edge \{#amd-heterogeneous-stack}

Per portare l'intelligenza incarnata da «esecuzione della simulazione su singola GPU» a «deployment in ciclo chiuso sull'edge», la chiave è collocare **addestramento offline ad alto throughput**, **inferenza eterogenea a basso consumo** ed **esecuzione real-time nell'ordine dei microsecondi** sul livello hardware appropriato. La tabella seguente mette a confronto tre categorie tipiche di piattaforme di calcolo nell'ecosistema AMD (i campi di inferenza edge non misurati restano intenzionalmente privi di estrapolazioni numeriche):

| Livello di calcolo | Hardware tipico e architettura | Stack software e riferimenti ufficiali | Caratteristiche di memoria e real-time | Carichi incarnati adatti | Confini espliciti (a cosa non è adatto) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Livello GPU discreta** (workstation / server / cloud) | Radeon AI PRO R9700 (`gfx1201`, 32 GiB); Radeon PRO W7900D in cloud (AMD Radeon Cloud) | [Documentazione AMD ROCm](https://rocm.docs.amd.com/); PyTorch HIP ([HIP semantics](https://docs.pytorch.org/docs/main/notes/hip.html)), JAX ROCm / `whl-next`, ROCm Warp / MuJoCo Warp | VRAM discreta ad alta banda su bus PCIe verso l'host; kernel Linux standard (CFS / EEVDF) | Addestramento con simulazione fisica altamente parallela (Go2 MJX, MicroDuck), addestramento/fine-tuning ACT e VLA, ripresa da checkpoint, valutazione offline in ciclo chiuso e verifica esportazione ONNX | Consumi e ingombri da desktop o rack: non funge da controllore servo a bordo di robot leggeri e il suo throughput non può essere estrapolato a FPS edge |
| **Livello APU Ryzen AI** (AI PC / calcolo eterogeneo AUP in cloud) | Specifiche di riferimento AUP: Ryzen™ AI Max+ 395 (Zen 5 16 core + Radeon™ 8060S RDNA 3.5 + XDNA™ 2 ~50 TOPS); Ryzen™ AI 9 HX 370 (Zen 5 12 core + Radeon™ 890M RDNA 3.5 + XDNA™ 2 ~50 TOPS) | [Documentazione Ryzen AI Software](https://ryzenai.docs.amd.com/), [Documentazione AMD ROCm](https://rocm.docs.amd.com/), [AUP Learning Cloud](https://tpe.aupcloud.io/) ([repository open-source](https://github.com/AMDResearch/aup-learning-cloud)) | APU con memoria unificata condivisa tra CPU / iGPU / NPU che riduce le copie host-device; resta nello spazio di scheduling di un OS general-purpose | Esercitazioni didattiche, verifica HIP/ROCm, prototipazione del deployment eterogeneo edge, inferenza leggera visione/linguaggio ed esperimenti edge a basso consumo | **50 TOPS è una specifica di riferimento della piattaforma**, non una latenza misurata per VLA; non può sostituire `PREEMPT_RT` né gli anelli di coppia hard real-time su MCU |
| **Livello real-time embedded edge + MCU** (telaio e giunti a bordo) | Computer embedded / IPC Linux + schede driver STM32 / DSP / FPGA (bare-metal o RTOS) | Linux `PREEMPT_RT`, `isolcpus`, `SCHED_FIFO`, `mlockall`; SocketCAN / EtherCAT / seriale (vedi [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu), attualmente in cinese) | Determinismo ai microsecondi con interrupt da timer hardware e Watchdog indipendente; CAN classico `1 Mbps` (occupazione consigliata `≤ 50%–60%`), CAN-FD (`5–8 Mbps` dati), EtherCAT (`100 Mbps`), RS-485 / UART | Anello chiuso PD / impedenza a `500 Hz–1 kHz`, macchina a stati di sicurezza a degradazione, anello di corrente FOC a `10–20 kHz`, scarico a smorzamento puro alla disconnessione e interblocco E-stop fisico | Risorse di calcolo e memoria limitate: non adatto a modelli di grandi dimensioni, encoder visivi pesanti o addestramento RL online |

Quando si trasferiscono i risultati dell'addestramento da una GPU discreta a una APU con memoria unificata o a un controllore embedded, occorre superare in sequenza tre verifiche ingegneristiche prima di installare i pesi sul target:

1. **Verifica del contratto numerico**: come in Go2 MJX, integrare la normalizzazione delle osservazioni nel grafo ONNX in fase di esportazione (`Sub` / `Div`), fissare `batch=1` e imporre su osservazioni rappresentative `|Δ| < 1e-5` elemento per elemento tra JAX e ONNX, rifiutando l'installazione in caso contrario.
2. **Verifica cross-motore e di protocollo**: completare la validazione Sim2Sim in ciclo chiuso su MuJoCo nativo o sullo stack di deployment C++ ufficiale non modificato per far emergere divergenze nell'ordine dei giunti, nei parametri del solutore, nella frequenza PD e nella semantica dei comandi (ad esempio l'attenuazione laterale/rotazionale su Go2 e la zona morta a bassa velocità su Pupper).
3. **Verifica dei quantili di latenza in regime termico stazionario**: misurare **P50 / P95 / P99 / P99.9 / Max** e il rapporto di jitter `P99 / P50` sull'APU o host edge target a chassis chiuso, sotto carico concorrente reale di acquisizione camera e comunicazione, accertando che il throttling termico non violi il budget del periodo di controllo.

## 3. Integrazione con l'architettura di inferenza asincrona a tre frequenze \{#tri-rate-bridge}

Nel [Capitolo 13: Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), il sistema disaccoppia completamente il calcolo alle diverse scale temporali per impedire che l'inferenza semantica lenta blocchi lo smorzamento dei giunti di basso livello. Il diagramma seguente mostra come **gli artefatti addestrati ed esportati nella sezione AMD** si collegano livello per livello ad **Agent (~1 Hz) + VLA/RL (~50 Hz) + PD e sicurezza a degradazione (~500 Hz–1 kHz) + livello hard real-time MCU**:

```mermaid
flowchart TB
    subgraph TRAIN["Addestramento offline ed esportazione contratto numerico (R9700 / ROCm)"]
        T1["Go2 MJX esporta ONNX (Sub/Div integrati) e deploy.yaml"]
        T2["MicroDuck Warp PPO con regressione contatti e replay reale"]
        T3["ACT BF16 (model.safetensors) e valutazione EGL su 20 episodi"]
        T4["Pupper PPO (osservazioni 48D -> residui PD 12D)"]
    end

    subgraph L1["Livello pensiero lento: Agent / VLM (target di progetto ~1 Hz)"]
        AG["Pianificazione multimodale / parsing linguistico / arbitraggio anomalie"]
        SK["Confini abilità: observe / walk / turn / stop / get_state"]
    end

    subgraph L2["Livello politica a media frequenza: VLA / RL (target di progetto ~50 Hz)"]
        OBS["Snapshot multi-camera e stato propriocettivo (timestamp monotoni originali)"]
        POL["Inferenza asincrona della politica (GPU / NPU + guida RTC)"]
        SPSC["Slot triple-buffer SPSC lock-free per action chunk (passaggio senza tearing)"]
    end

    subgraph L3["Livello controllo veloce: PD e sicurezza a degradazione (target 500 Hz - 1 kHz)"]
        INT["Interpolazione sovracampionata 50 Hz -> 500 Hz / 1 kHz con limite di velocità"]
        FSM["Macchina a stati di sicurezza a 4 livelli (L0 normale -> L3 smorzamento puro)"]
        PD["Controllo ibrido impedenza / PD e gate su NaN / età fotogramma"]
    end

    subgraph L4["Livello firmware hard real-time: MCU / driver (10 - 20 kHz)"]
        DRV["Anello corrente FOC / Watchdog / CAN, CAN-FD, EtherCAT o seriale"]
    end

    ESTOP["E-stop fisico / circuito STO di potenza (bypass hardware finale)"]

    T1 --> POL
    T2 --> POL
    T3 --> POL
    T4 --> POL

    AG --> SK
    SK -->|"Sottocompiti discreti / cambio modalità (DDS RELIABLE)"| POL
    OBS --> POL
    POL -->|"Pubblicazione atomica action chunk completo"| SPSC
    SPSC -->|"Lettura non bloccante ultimo snapshot"| INT
    INT --> FSM
    FSM --> PD
    PD -->|"Frame ciclici sul bus di campo"| DRV
    DRV -->|"Encoder / IMU / codici guasto"| OBS
    ESTOP -->|"Interdizione diretta coppia / taglio bus DC"| DRV
    ESTOP -.->|"Notifica stato latched esente da throttling"| FSM
```

> **Nota sui ritmi di progetto**: i valori `~1 Hz`, `~50 Hz` e `~500 Hz–1 kHz` nel diagramma indicano i **ritmi obiettivo di progetto** dell'architettura di controllo, non frequenze di inferenza edge misurate su Ryzen AI NPU o R9700. Gli ancoraggi temporali attualmente verificati nella sezione AMD sono: ciclo di politica o dimostrazione `50 Hz` (`20 ms`) per Go2 / ACT / Pupper, passo fisico di simulazione `250 Hz` (`4 ms`) per Pupper e percorso di esecuzione PD a `1 kHz` nello stack di deployment ufficiale di Go2.

La tabella seguente mappa ciascun livello con dominio hardware consigliato, ancore del repository e contratto di degradazione ai guasti:

| Livello architetturale | Hardware e dominio di scheduling consigliati | Ancore teoriche e pratiche nel repository | Modalità di guasto e contratto di degradazione |
| :--- | :--- | :--- | :--- |
| **Addestramento ed esportazione** (offline) | GPU AMD discreta (R9700 / Radeon Cloud), Linux standard | [Go2 Sim2Sim](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese), [MicroDuck RL](/docs/practices/amd/microduck-rl) (attualmente in cinese), [ACT BF16](/docs/practices/amd/vla-act) (attualmente in cinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese) | Errore di esportazione oltre soglia (`≥ 1e-5`) rifiutato prima dell'installazione; dopo aggiornamenti sorgenti o ROCm vanno ripetuti regressione di contatto dinamico e replay multi-episodio |
| **Pensiero lento Agent / VLM** (~1 Hz) | Core CPU APU, host dedicato o servizio cloud (`SCHED_OTHER`) | [Progettazione abilità Pupper VLA](/docs/practices/amd/pupper-control/vla), [Runtime e barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) | Timeout o perdita di connessione non bloccano i livelli inferiori; attiva la degradazione `L1_AGENT_STALE` con limitazione conservativa della velocità, vietando comandi diretti di coppia |
| **Politica VLA / RL** (~50 Hz) | GPU / iGPU APU / NPU (da selezionare tramite misure); processo isolato + [slot triple-buffer SPSC lock-free](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#lock-free-spsc) | [Action chunk bimanuali ACT](/docs/practices/amd/vla-act) (attualmente in cinese), [Esecuzione in tempo reale RTC](/docs/foundations/vla/rtc_realtime_execution), [Note AMD dell'architettura a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#amd-rocm-notes) | Inferenza più lenta di `20 ms` o esaurimento del chunk attiva `L2_VLA_UNDERRUN` con decelerazione fluida; vietato mantenere vecchi comandi ad alta velocità |
| **PD e sicurezza a degradazione** (500 Hz–1 kHz) | Controllore embedded / core real-time isolato (`PREEMPT_RT` + `isolcpus` + `SCHED_FIFO` + `mlockall`) | [Panoramica controllori](/docs/foundations/controllers/intro), [Controllore di sicurezza a quattro livelli](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#degraded-safety-controller), Go2 `go2_ctrl` (DDS `-n lo`) | `NaN/Inf`, timestamp futuri anomali o timeout `L2` promuovono immediatamente a `L3` smorzamento puro; il ripristino da E-stop richiede percorso indipendente e conferma idempotente |
| **MCU / attuatori ed E-stop** (10–20 kHz) | Schede driver STM32 / DSP / FPGA (bare-metal / RTOS) + E-stop fisico / STO | [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese), [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) | In caso di crash dell'host o timeout del bus, il Watchdog hardware commuta autonomamente a smorzamento puro; l'E-stop fisico taglia bus DC o Safe Torque Off |

## 4. Insidie ingegneristiche comuni su ROCm e checklist di risoluzione \{#rocm-pitfalls}

Sintetizzando tutti i log sperimentali verificati di questa sezione, i problemi ricorrenti nell'avvio di addestramenti e simulazioni su piattaforma AMD ricadono in **5 categorie di insidie ingegneristiche**, da controllare una per una prima di lanciare addestramenti lunghi:

| Categoria di insidia | Sintomi tipici / rischio di diagnosi errata | Causa radice e soluzione verificata | Sottopagine di origine |
| :--- | :--- | :--- | :--- |
| **1. Semantica HIP `cuda:0` e fallback silenzioso su CPU** | Leggere `cuda:0` nei log fa pensare di aver installato CUDA per errore; scrivere `torch.device("rocm")` genera errore; con ambiente guasto `device="auto"` prosegue per ore su CPU | PyTorch ROCm riutilizza intenzionalmente le API `torch.cuda`. In autoverifica controllare sempre insieme `torch.version.hip` non nullo, `torch.version.cuda` uguale a `None`, `torch.cuda.get_device_name(0)` su GPU AMD ed eseguire un vero passo avanti/indietro su tensore; gli script devono vietare il fallback CPU (es. `require_rocm_device()`) e su host con GPU integrata impostare `HIP_VISIBLE_DEVICES=0` per escludere iGPU non supportate (es. `gfx1036`) | [AUP](/docs/practices/amd/aup-learning-cloud) (attualmente in cinese), [ACT](/docs/practices/amd/vla-act) (attualmente in cinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese), [Go2 Ambiente](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) |
| **2. Permessi `/dev/kfd` e migrazione ai plugin `whl-next` su ROCm 10.x** | `torch.cuda.is_available()` restituisce `False`; oppure su Ubuntu 26.04 + ROCm 10.1/10.2 l'installazione di `jax-rocm7-plugin` da PyPI ripiega silenziosamente su CPU | Separare il **livello di sistema** (driver AMDGPU, `/dev/kfd`, `/dev/dri/renderD*`, gruppi `render`/`video`, senza mascherare i permessi con `sudo`) dal **livello di progetto** (wheel in `.venv`). ROCm 10.x sostituisce `librocm_smi64.so.1` con `libamd_smi.so`: esportare `LD_LIBRARY_PATH` adeguato (es. `/opt/rocm/core-10.2/lib`) e installare `jax>=0.11.1` con i corrispondenti `jax-rocm10-plugin` / `jax-rocm10-pjrt` da `https://stable.repo.amd.com/rocm/whl-next/` (per fornire `hipsolver_potrf_ffi` richiesto da Cholesky in MJX) | [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese), [Go2 Ambiente](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) |
| **3. Disabilitazione XLA Command Buffer su `gfx1201` e intervallo di sort difettoso** | Comparsa di `NaN` numerici su RDNA4 (`gfx1201`); numero di ambienti paralleli personalizzato in un certo intervallo che scatena errori di ordinamento su dispositivo; segfault in ricompilazioni ripetute nello stesso processo | Tutti i comandi di addestramento ROCm JAX/MJX devono includere `export XLA_FLAGS=--xla_gpu_enable_command_buffer=`; evitare l'intervallo difettoso **`4608–16384`** di ambienti paralleli (il valore predefinito `4096` è sicuro; su scale maggiori usare `≥ 32768` tramite il percorso `hipCUB`); gli script di benchmark usano un sottoprocesso isolato per batch + svuotamento periodico della coda per evitare segfault della coda HIP | [Go2 Ambiente](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese), [Go2 Addestramento](/docs/practices/amd/unitree-rl-mjx/training) |
| **4. Eager stepping in ROCm Warp e regressione della cache broadphase dinamica** | `mjlab 1.3` non trova `warp.context`; il capture `hipGraph` annidato lancia eccezioni o stati non finiti; il robot cade attraverso il suolo (`-78.45 m`) ma con `nan_state=0` e ricompensa gonfiata fino a `45.4360` | Non sovrascrivere con `uv sync` diretto gli artefatti compilati da `build_lib.py`; aggiungere alias di compatibilità per `warp.context` se assenti; su HIP usare per default **eager stepping** disattivando il capture esterno in `mjlab`; ricalcolare la cache broadphase dinamica a ogni step HIP e aggiungere la terminazione difensiva sotto il livello del suolo. Dopo ogni aggiornamento di commit, ROCm o GPU, ripetere la regressione su caduta della sfera da 5 cm (riferimento: `final_z=0.049633, max_contacts=1`) e validare tramite replay in ambiente reale | [MicroDuck RL](/docs/practices/amd/microduck-rl) (attualmente in cinese) |
| **5. `use_amp` in BF16 su LeRobot `0.6.1` e ambiente video/valutazione** | L'attivazione di AMP fallisce sul controllo stringa di `cuda:0`; senza FFmpeg di sistema TorchCodec non decodifica; `lerobot-eval` in modalità asincrona segnala `Namespace gym_aloha not found`; fallimento del rendering headless | Abilitare BF16 tramite `torch.autocast` lasciando esplicitamente disattivato `use_amp` interno a LeRobot `0.6.1`; senza librerie condivise FFmpeg di sistema passare a `--video-backend pyav`; in valutazione in ciclo chiuso passare `--eval.use_async_envs=false`; su Linux senza display usare `MUJOCO_GL=egl` per GIF e valutazione (separando la diagnosi dello stack grafico da quella dello stack di calcolo HIP) | [ACT bimanuale](/docs/practices/amd/vla-act) (attualmente in cinese), [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese) |

Prima di iniziare, un breve comando minimo di autoverifica consente di accertare che hardware e ambiente HIP siano pronti (in scenari ROCm 10.x / JAX verificare anche `jax.default_backend()` e `XLA_FLAGS`):

```bash
ls -l /dev/kfd /dev/dri/renderD*
rocminfo | grep -E 'Name:|gfx[0-9]+'
python3 - <<'PY'
import torch
print("PyTorch:", torch.__version__, "HIP:", torch.version.hip, "CUDA:", torch.version.cuda)
assert torch.version.hip is not None and torch.cuda.is_available()
x = torch.ones(2, device="cuda:0")
print("Device:", torch.cuda.get_device_name(0), "Sum:", (x * 2).sum().item())
PY
```

## 5. Percorsi di studio consigliati e approfondimenti trasversali \{#learning-paths}

In base all'hardware disponibile e agli obiettivi di apprendimento, scegli uno dei tre percorsi seguenti:

1. **Percorso A · Esperienza browser senza hardware dedicato e cloud (panoramica completa in 1–2 ore)**
   - Apri il [Laboratorio di simulazione online](/simulation) per provare direttamente dal browser senza configurazione la politica PPO a `50 Hz` esportata per Unitree Go2;
   - Accedi ad [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (attualmente in cinese), verifica `rocm-smi` e il controllo tensoriale PyTorch HIP, e prendi confidenza con la persistenza in `/home/jovyan` e il rilascio delle risorse;
   - Completa in parallelo l'intuizione sul controllo e sulla sicurezza a runtime: [Panoramica dei controllori](/docs/foundations/controllers/intro) e la [Sandbox MCP RUA per bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox) in puro Python 3 senza dipendenze esterne.

2. **Percorso B · Apprendimento per rinforzo su singola GPU e validazione Sim2Sim in ciclo chiuso (locomozione su zampe)**
   - Segui in ordine la trilogia Go2 MJX: [Configurazione ambiente e vincoli hardware](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) → [Addestramento politica di velocità Go2](/docs/practices/amd/unitree-rl-mjx/training) → [Esportazione ONNX e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese; avviabile con `≥ 8 GB` di VRAM, oppure partendo subito dalla politica pre-addestrata `policies/go2/velocity/v0/` per chiudere l'anello sullo stack ufficiale);
   - Approfondisci con [Guida pratica alla validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) e [Esportazione ONNX e MuJoCo Sim2Sim per Flamingo](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese) per padroneggiare la checklist di allineamento tra motori fisici;
   - Per confrontare l'architettura ibrida fisica CPU + PPO su GPU, passa a [Esplora il quadrupede Pupper](/docs/practices/amd/pupper-control/intro) → [Pupper Locomotion](/docs/practices/amd/pupper-control/locomotion) (attualmente in cinese); modellazione propedeutica e controllo delle andature sono trattati in [Costruisci un quadrupede da zero](/docs/practices/quadruped/cs123/intro) e [Basi di addestramento delle politiche](/docs/practices/quadruped/cs123/rl-gait) (entrambi attualmente in cinese).

3. **Percorso C · Bimanuale, bipedi e sistemi VLA edge avanzati**
   - Entra in [MicroDuck RL · AMD ROCm](/docs/practices/amd/microduck-rl) (attualmente in cinese) confrontandolo con il [tutorial MicroDuck CUDA](/docs/practices/humanoid/microduck-rl) (attualmente in cinese), per padroneggiare regressione di contatto dinamico, eager stepping e accettazione basata sul replay reale;
   - Entra in [Addestramento bimanuale con ACT · AMD ROCm](/docs/practices/amd/vla-act) (attualmente in cinese) confrontandolo con il [tutorial su RTX 4080 SUPER](/docs/practices/vla/act) (attualmente in cinese), completando i `10,001` passi BF16 e la valutazione in ciclo chiuso MuJoCo su `20` episodi;
   - Leggi [Pupper VLA: percorso sulle interfacce d'abilità](/docs/practices/amd/pupper-control/vla), collegato a [Percezione visiva](/docs/practices/quadruped/cs123/perception) (attualmente in cinese), [Controllo linguistico](/docs/practices/quadruped/cs123/llm-control) (attualmente in cinese) e [Andature classiche Quaddle e libreria da 46 abilità](/docs/practices/quadruped/quaddle-mujoco/controller-skills);
   - Convergi infine sull'integrazione di sistema e sulla catena hardware: [Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture), [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) e [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese).
