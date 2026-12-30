---
title: "Esplora il quadrupede Pupper"
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Progetto di punta della sezione AMD: due linee sperimentali su Pupper per politica di locomozione RL e intelligenza visione-linguaggio-azione (VLA), con architettura, baseline verificate e risoluzione dei problemi ROCm."
---

# Esplora il quadrupede Pupper

Questo è il **progetto di punta della sezione AMD**. Attorno allo stesso robot quadrupede Pupper si articolano due linee sperimentali che possono essere svolte in modo indipendente oppure in sequenza: addestrare dapprima una politica di locomozione stabile e utilizzabile su un'architettura ibrida fisica su CPU + PPO su GPU AMD, poi collegare percezione visiva e istruzioni in linguaggio naturale alle capacità motorie del robot tramite un'interfaccia delle abilità (`Skill`) vincolata.

`AMD`　`Pupper`　`RL Locomotion`　`VLA`

## Architettura del sistema a doppia linea \{#architecture}

Il diagramma seguente collega il tutorial propedeutico CS123, la **linea principale Pupper Locomotion** (misurata) e la **linea superiore Pupper VLA** (organizzata come specifica di interfaccia):

```mermaid
flowchart TB
    subgraph BASE["Base propedeutica (CS123)"]
        M["pupper_v3.xml, controllo PD e cinematica diretta/inversa"]
    end

    subgraph LOCO["Linea 1: Pupper Locomotion (misurata)"]
        ENV["8 processi CPU MuJoCo 3.7.0 (250 Hz / dt=4 ms)"]
        PPO["SB3 PPO MLP [256, 256] (R9700 ROCm cuda:0 / 50 Hz)"]
        CKPT["pupper_ppo.zip (osservazioni 48D -> residui PD 12D)"]
        ENV -->|"obs / reward"| PPO
        PPO -->|"residui 12D"| ENV
        PPO --> CKPT
    end

    subgraph SKILL["Confine di astrazione delle abilità (specifica di progetto)"]
        API["observe / walk / turn / stop / get_state"]
    end

    subgraph VLA["Linea 2: Pupper VLA (specifica di interfaccia, nessuna misura di latenza)"]
        PER["Percezione camera RGB e localizzazione target"]
        LLM["Parsing linguaggio naturale e pianificazione compiti"]
        ESTOP["Timeout anomalia / bypass E-stop (stop)"]
        PER --> LLM
        LLM -->|"chiamata strutturata alle abilità"| API
        ESTOP -.->|"prelazione a massima priorità"| API
    end

    M --> ENV
    M --> PER
    CKPT -->|"incapsulata come backend motorio"| API
    API -->|"comandi limitati (vx, vy, wz)"| ENV
```

> **Confine delle prove**: la **linea Locomotion** contiene misure reali su Radeon AI PRO R9700 (2026-08-11); la **linea VLA** è attualmente una specifica di progettazione delle interfacce e del percorso sperimentale e **non contiene misure di latenza di inferenza** (ms), FPS o tassi di successo end-to-end.

## Due direzioni sperimentali \{#tracks}

| Direzione | Problema centrale | Artefatti principali | Stato attuale di verifica |
| :--- | :--- | :--- | :--- |
| [Pupper Locomotion · Politica di locomozione RL](./locomotion) (attualmente in cinese) | Come far apprendere a Pupper l'inseguimento stabile dei comandi di velocità | Politica PPO, curve di addestramento, esperimenti di tracking e robustezza | Misurata su R9700 (`v3 precision` punteggio **`84.48`**) |
| [Pupper VLA · Intelligenza visione-linguaggio-azione](./vla) | Come far eseguire a Pupper compiti autonomi da informazioni visive e comandi linguistici | Pipeline VLA stratificata, contratto delle abilità, demo end-to-end | Specifica di interfaccia (nessun dato di latenza misurato) |

### Pupper Locomotion · Politica di locomozione RL \{#track-locomotion}

Organizza l'esperimento completo su MuJoCo `3.7.0` (8 processi CPU paralleli, passo fisico a `250 Hz`), Gymnasium e Stable-Baselines3 PPO (AMD ROCm `cuda:0`, passo di controllo a `50 Hz`, MLP a due strati da 256 unità), coprendo osservazioni 48D, azioni residue PD 12D, 12 termini di ricompensa e benchmark fisso su 15 episodi di inseguimento della velocità.

[Vai a Pupper Locomotion](./locomotion) (attualmente in cinese)

### Pupper VLA · Intelligenza visione-linguaggio-azione \{#track-vla}

Collega percezione visiva, comprensione del linguaggio naturale e abilità motorie vincolate usando come demo rappresentativa «trova la palla rossa e avvicinati», definendo in particolare ingressi, uscite, timeout, azioni di degradazione delle abilità e l'isolamento stratificato dei guasti.

[Vai a Pupper VLA](./vla)

## Baseline Locomotion verificate e confini operativi \{#verified-baselines}

Le baseline quantitative seguenti sono rigorosamente tracciate su [Pupper Locomotion](./locomotion) (attualmente in cinese) e su `codes/practices/amd/cs123/6.rl_pupper/TRAINING_REPORT.md` (Radeon AI PRO R9700 `gfx1201` 32 GiB, ROCm/HIP `7.0.51831`, PyTorch `2.10.0+rocm7.0`, MuJoCo `3.7.0` CPU, misurazione del 2026-08-11):

| Versione / fase | Passi d'ambiente e durata | Punteggio fisso 15 ep. | Sopravvivenza / completamento | Sintesi errori e assetto | Ruolo e limiti noti |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Baseline smoke `v1`** | `3M` passi | `58.97` | `83.4%` | Esplorazione elevata, senza valutazione fine | Solo per diagnostica della connettività della pipeline |
| **`v2 stable`** | `20M` passi (~`53 min 32 s`) | `81.09` | `100% / 100%` | RMSE velocità lineare globale `0.101 m/s` (traslazione `0.139 m/s`, imbardata `0.130 rad/s`, inclinazione media `2.47°`) | Baseline stabile di configurazione PPO |
| **`v3 precision`** | +`10M` passi da `v2` (~`24 min 08 s`; totale ~`77 min 40 s`) | **`84.48`** (`82.28` a +`5M` passi) | **`100% / 100%`** (15/15) | RMSE velocità lineare globale **`0.062 m/s`** (traslazione **`0.080 m/s`**, imbardata `0.151 rad/s`, inclinazione media `3.45°`) | Migliore attuale; `outputs/` non è versionato, richiede riproduzione o pesi esterni |

**Confini di tracking della velocità e deployment** (da conoscere prima di riprodurre o integrare con VLA):

| Scenario / dimensione | Comportamento misurato | Vincolo ingegneristico |
| :--- | :--- | :--- |
| **Marcia avanti medio-veloce** (`vx = 0.4 / 0.5 / 0.6 m/s`) | Media a `vx=0.5` **`0.507 m/s`**; tracking stabile a `0.4 / 0.6` | Intervallo operativo anteriore affidabile per l'abilità `walk` |
| **Zona morta a bassa velocità** (`vx = 0.2 m/s`) | **Tende ancora a restare fermo sul posto** | Le abilità superiori non devono assumere risposta lineare in `0.1–0.2 m/s`; richiede in seguito campionamento denso a bassa velocità o reward di spunto |
| **Retromarcia / passo laterale / imbardata** | `vx=-0.3 → -0.336`, `vy=0.3 → 0.350`, `wz=0.8 → 0.736 rad/s` | Lieve overshoot in retromarcia e passo laterale, lieve sottosterzo in imbardata |
| **Punteggio complessivo e Sim2Real** | Il punteggio complessivo è una metrica interna di ordinamento dei checkpoint | **Privo di Domain Randomization, forze ai piedi e storia dei fotogrammi**: limitato alla simulazione deterministica su terreno piano, vietato l'uso diretto su hardware reale |
| **Catena end-to-end VLA** | Nessuna misura di latenza, FPS o tasso di successo | Compilare con misure reali sull'hardware target il [modello di registrazione su hardware target per l'architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template) |

## Tabella di risoluzione dei problemi (ROCm / HIP / permessi / EGL) \{#troubleshooting}

| Sintomo / equivoco | Causa radice | Diagnosi e soluzione |
| :--- | :--- | :--- |
| **`torch.version.hip` vale `None`** | Installata una build CPU o CUDA di PyTorch | Verificare la directory `codes/practices/amd/cs123`, `pyproject.toml` e la sorgente `pytorch-rocm`, poi rieseguire `uv sync --frozen` |
| **`torch.cuda.is_available()` è `False`** | Driver di sistema, nodi device o gruppi utente mancanti | Controllare nell'ordine `ls -l /dev/kfd /dev/dri/renderD*`, `rocminfo` e `groups` (deve includere `render` e `video`); non usare `sudo` per mascherare i permessi |
| **Il log stampa `cuda:0` facendo temere l'uso di CUDA** | PyTorch ROCm riutilizza intenzionalmente l'API `torch.cuda` | Verificare che `torch.version.hip` non sia nullo e `torch.version.cuda` sia `None`; non scrivere `torch.device("rocm")` |
| **Scelta errata della GPU su host multi-GPU o con iGPU** | Confusione tra indice fisico e indice visibile | Anteporre `HIP_VISIBLE_DEVICES=0` all'avvio e verificare con `torch.cuda.get_device_name(0)` |
| **Bassa occupazione della GPU** | Il campionamento MuJoCo gira su CPU e la politica è un piccolo MLP `[256, 256]` | Comportamento normale; usare gli FPS totali dei passi d'ambiente e `require_rocm_device()` invece di ingrandire la rete |
| **Fallback silenzioso su CPU per ore** | Uso improprio di `device="auto"` nello script di configurazione | Mantenere la sonda esplicita `require_rocm_device()` in `train.py` / `evaluate.py` per arrestarsi subito su errore |
| **Fallimento del rendering GIF su server headless** | Assenza di server grafico; lo stack EGL è separato dallo stack di calcolo HIP | Impostare `MUJOCO_GL=egl`; se l'errore persiste, verificare separatamente le librerie grafiche di sistema Mesa / AMDGPU |

## Confini di contenuto e tutorial propedeutici \{#prerequisites}

Questo progetto si concentra su addestramento, inferenza ed esperimenti completi sulla piattaforma AMD, senza ripetere **controllo PD, cinematica diretta/inversa, modellazione e costruzione di Pupper**. Se non hai ancora completato queste basi, inizia da [Costruisci un quadrupede da zero](/docs/practices/quadruped/cs123/intro) (cap. 0–2 in italiano; cap. 3–8 attualmente in cinese) e [Basi di addestramento delle politiche](/docs/practices/quadruped/cs123/rl-gait) (attualmente in cinese). Gli esperimenti successivi riutilizzano direttamente il modello di simulazione Pupper, l'interfaccia di controllo di basso livello, la percezione visiva e il controllo linguistico di quel percorso.

## Ordine di studio consigliato \{#learning-order}

1. Completare i tutorial propedeutici di base e verificare il corretto funzionamento del modello Pupper e del controllo di basso livello;
2. Entrare in [Pupper Locomotion](./locomotion) (attualmente in cinese) per riprodurre l'autoverifica HIP, l'addestramento `v2 stable` / `v3 precision` e il benchmark fisso su 15 episodi;
3. Entrare in [Pupper VLA](./vla) per collegare percezione e comprensione linguistica alle abilità motorie tramite il contratto vincolato delle abilità;
4. Registrare sulla piattaforma AMD i dati sperimentali completi di addestramento, inferenza e degradazione alle anomalie (raccogliendo la latenza VLA secondo il [modello di registrazione su hardware target](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template)).

Le due direzioni possono anche essere seguite separatamente: se disponi già di una politica motoria o di un'interfaccia delle abilità funzionante, puoi partire direttamente dalla linea VLA.

## Risultati attesi e collegamenti tra moduli \{#deliverables}

Al termine del progetto è opportuno conservare almeno i seguenti artefatti:

- Un registro riproducibile dell'ambiente e dell'esecuzione su piattaforma AMD (con `training_config.json` e autoverifica `rocm-smi` / HIP);
- Una politica di locomozione Pupper capace di inseguire comandi di velocità e il relativo `benchmark_final.json` fisso su 15 episodi;
- Una specifica dell'interfaccia delle abilità con limiti sui parametri, timeout e azioni di degradazione;
- Una demo completa che integra visione, linguaggio e azione, insieme a una raccolta dei casi di fallimento tipici;
- Curve di addestramento, metriche di valutazione, animazioni dimostrative e note sulle scelte tecniche principali.

**Approfondimenti**: [Panoramica progetti AMD](/docs/practices/amd/intro) · [Panoramica locomozione Go2 · MJX](/docs/practices/amd/unitree-rl-mjx) · [Panoramica dei controllori](/docs/foundations/controllers/intro) · [Fondamenti dell'algoritmo PPO](/docs/foundations/rl-for-robotics/ppo) · [Introduzione alla serie VLA](/docs/foundations/vla/vla-intro) · [Runtime e barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Roadmap di validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder)
