---
title: "Locomozione Go2 · MJX (ROCm / CUDA)"
sidebar_position: 1
displayed_sidebar: practicesAmdSidebar
description: "Controllo motorio RL per Unitree Go2 su MuJoCo MJX / JAX: lo stesso codice supporta l'addestramento su AMD ROCm e NVIDIA CUDA ed esporta ONNX per lo stack ufficiale di deployment in C++."
---

# Locomozione Go2 · MJX (ROCm / CUDA)

Questo progetto porta la suite ufficiale Unitree di addestramento RL `unitree_rl_mjlab` (originariamente basata su MuJoCo Warp solo per CUDA) su **MuJoCo MJX / JAX**, consentendo allo **stesso codice di addestramento e allo stesso lockfile delle dipendenze** di convergere in modo coerente su GPU **AMD ROCm** e **NVIDIA CUDA**, e di caricare direttamente la politica ONNX esportata nello **stack ufficiale di deployment e Sim2Sim in C++ senza modifiche**.

`Unitree Go2`　`MJX`　`JAX`　`AMD ROCm`　`CUDA`　`Sim2Sim`

:::tip[Prova subito senza configurazione la politica Go2 addestrata]
Preferisci non configurare prima l'ambiente? Puoi aprire direttamente il [Laboratorio di simulazione online](/simulation), selezionare **Unitree Go2** e provare in tempo reale dal browser, con tastiera o schermo touch, la politica di camminata PPO a `50 Hz` esportata da questo repository.
:::

## Punti chiave e baseline misurate su due generazioni di stack software \{#highlights}

Il codice sorgente si trova in `codes/practices/amd/unitree-rl-mjx/`, allineato termine per termine nei reward al commit di riferimento upstream `unitree_rl_mjlab@1425b15f`, e copre attualmente il compito di **inseguimento della velocità su terreno piano per Go2**. Poiché la toolchain sull'host è evoluta da ROCm 7.2.4 a ROCm 10.1 / 10.2, la tabella seguente separa esplicitamente **le due generazioni di stack software e i due criteri di valutazione** per evitare confronti impropri:

| Generazione stack / hardware | Sistema e dipendenze principali | Ambienti paralleli e picco VRAM | Durata / throughput su `984M` passi | Risultati e criterio di verifica |
| :--- | :--- | :--- | :--- | :--- |
| **Gen-1 · ROCm 7.2.4** (AMD R9700, `gfx1201`) | Ubuntu 24.04, `jax==0.11.0`, `jax-rocm7-plugin==0.11.0`, `mujoco==3.11.0`, richiede `XLA_FLAGS=--xla_gpu_enable_command_buffer=` | `4096` ambienti; picco ~**4.6 GB** | `seed0` archiviato `wall_s: 28,285.8 s` (~**7.86 h**; media su 3 seed `28,326.2 s` ≈ **7.87 h**, throughput mediano a regime **35.2k steps/s**) | Valore finale `metrics.jsonl` **`51.20`** (`seed0`); hold-out deterministico su 32 episodi `eval.json` **`58.81`** (`lin_vel_error_mean=0.2260 m/s`, `ang_vel_error_mean=0.0749 rad/s`, sopravvivenza `1.0`) |
| **Gen-1 · CUDA 12** (NVIDIA A40 / RTX 3090) | `jax==0.11.0`, `mujoco==3.11.0` (RTX 3090 archiviata come benchmark di throughput ambientale) | `4096` ambienti; picco ~**1.5 GB** | A40 `seed0` archiviato `wall_s: 21,117.8 s` (~**5.87 h**; media su 3 seed `19,664.3 s` ≈ **5.46 h**, throughput mediano a regime **51.4k steps/s**) | Valore finale `metrics.jsonl` **`51.34`** (`seed0`); hold-out deterministico su 32 episodi `eval.json` **`58.82`** (`lin_vel_error_mean=0.2220 m/s`, `ang_vel_error_mean=0.0700 rad/s`, sopravvivenza `1.0`) |
| **Gen-2 · ROCm 10.1.0** (AMD R9700, `gfx1201`) | Ubuntu 26.04.1 LTS, canale AMD `whl-next` `jax==0.11.1+rocm10.1.0` | `4096` ambienti (verifica a budget ridotto, non run completa) | `--num-timesteps 20971520` (`22,413,312` passi effettivi) in **`835.7 s`** (~**58.3k steps/s**) | Ritorno di valutazione in addestramento `-10.65` → **`39.80`** (lunghezza episodio `972.5 / 1000`); errore massimo ONNX **`1.13e-6`**; camminata in 20 s **`7.77 m`** (`up_z` medio `0.9965`) |
| **Gen-2 · ROCm 10.2.0** (AMD R9700, `gfx1201`) | Ubuntu 26.04.1 LTS, canale AMD `whl-next` `jax==0.11.2+rocm10.2.0` | `4096` ambienti (stesso grafo di addestramento; picco Gen-2 non misurato separatamente) | Budget completo `984M` passi misurato in **`16,136 s`** (~**4.48 h**, throughput **62.4k steps/s**, accelerazione **1.76×** rispetto a ~7.9 h su ROCm 7.2.4) | Ritorno finale di valutazione in addestramento **`51.20`** (lunghezza episodio `1000 / 1000`); errore massimo ONNX **`1.91e-6`** (`up_z` medio `0.9995`); suite di test completa **`64 passed, 5 skipped`** |

> **Tracciabilità delle prove e confini di confronto**:
> - Tutti i dati archiviati Gen-1 provengono da `codes/practices/amd/unitree-rl-mjx/benchmarks/results/` (`train-go2-r9700-full-seed0..2/`, `train-go2-a40-full-seed0..2/` e `2026-08-10-walltime-decomposition.json`). È sufficiente una GPU con **8 GB di VRAM** per completare l'intero addestramento.
> - I dati Gen-2 ROCm 10.1 / 10.2 derivano dai log sperimentali registrati in [1. Configurazione ambiente e vincoli hardware](/docs/practices/amd/unitree-rl-mjx/environment-setup#local-install) (attualmente in cinese); il repository non archivia ancora un file `eval.json` generato eseguendo separatamente `benchmarks/eval_policy.py` su Gen-2, quindi il suo **`51.20`** va confrontato sullo stesso criterio con il valore finale `51.20` di `metrics.jsonl` Gen-1 e non direttamente con **`58.81 / 58.82`** di `eval.json` (inoltre la media su 3 seed di A40 è ~`5.46 h`, spesso arrotondata a ~`5.5 h` nella prosa riepilogativa, mentre `seed0` singolo è `21,117.8 s` / ~`5.87 h`).
> - Il repository include l'artefatto pre-addestrato `policies/go2/velocity/v0/` (con `exported/policy.onnx` e `params/deploy.yaml`, senza `params.bin`), derivato da `train-go2-r9700-full-seed1/params.bin` (errore di velocità lineare `0.216 m/s` in `eval.json`, verifica di esportazione `max |JAX - ONNX| = 1.67e-06`), pronto per eseguire direttamente la validazione Sim2Sim saltando l'addestramento.
> - Il confronto in ciclo chiuso sullo stack C++ ufficiale è documentato in [3. Esportazione ONNX e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim#sim2sim-results) (attualmente in cinese, `sim2sim-go2-v1/`): marcia avanti `vx=1.0` da `0.930` in MJX a **`0.847`**, passo laterale `vy=0.4` da `0.296` a **`0.182`**, rotazione sul posto `wz=0.8` da `0.805` a **`0.410`**.

## Architettura end-to-end: addestramento MJX → esportazione ONNX → stack ufficiale C++ \{#architecture}

Il diagramma seguente mostra il flusso completo dagli asset MJCF, l'addestramento parallelo MJX/JAX con il livello di aggiramento per `gfx1201`, fino al controllo del contratto numerico ONNX e allo stack ufficiale di deployment in C++ non modificato:

```mermaid
flowchart LR
    subgraph ASSETS["1. Asset e ambiente fisico"]
        XML["go2.xml + 16 mesh .obj"]
        ENV["Go2VelocityFlat (fisica 200 Hz / politica 50 Hz)"]
        XML --> ENV
    end

    subgraph TRAIN["2. Addestramento parallelo su GPU (ROCm / CUDA)"]
        PATCH["Livello di aggiramento (_device_put_replicated / _safe_permutation / command_buffer=)"]
        PPO["brax PPO (4096 ambienti / 984M passi / ADAPTIVE_KL)"]
        OUT["Artefatti (params.bin / metrics.jsonl / trajectory.npz / run.json)"]
        ENV --> PPO
        PATCH --> PPO
        PPO --> OUT
    end

    subgraph EXPORT["3. Esportazione ONNX e gate sul contratto numerico"]
        ONNX["build_policy_onnx (Sub/Div integrati / batch=1 / opset 17)"]
        CFG["deploy_config (genera deploy.yaml e joint_ids_map)"]
        GATE["verify_export (256 campioni max abs(JAX - ONNX) <= 1e-5)"]
        OUT --> ONNX
        ENV --> CFG
        ONNX --> GATE
        CFG --> GATE
    end

    subgraph DEPLOY["4. Stack ufficiale C++ non modificato (Linux)"]
        POL["policies/go2/velocity/v* (ONNX + deploy.yaml)"]
        CTRL["go2_ctrl (onnxruntime / PD 1 kHz / macchina a stati)"]
        DDS["Loopback DDS (-n lo)"]
        SIM["unitree_mujoco (ponte MuJoCo 3.3.6 + joystick FIFO)"]
        GATE -->|"Supera il gate"| POL
        POL --> CTRL
        CTRL <--> DDS
        DDS <--> SIM
    end
```

## Percorso del tutorial \{#roadmap}

Segui i 3 passaggi seguenti nell'ordine indicato per completare configurazione dell'ambiente, addestramento parallelo su GPU e validazione in ciclo chiuso tra simulatori:

| Sezione | Contenuto principale |
| :--- | :--- |
| [1. Configurazione ambiente e vincoli hardware](/docs/practices/amd/unitree-rl-mjx/environment-setup) (attualmente in cinese) | Installazione dei backend ROCm 7.2.4 / 10.1 / 10.2, CUDA o CPU tramite `uv`, download delle mesh visive Go2 con verifica SHA-256, vincoli di `gfx1201` e requisiti VRAM |
| [2. Addestramento politica di velocità Go2](/docs/practices/amd/unitree-rl-mjx/training) | Mappatura della configurazione PPO `rsl_rl ↔ brax`, meccanismi di aggiramento a basso livello, confronto tempi/criteri tra le due generazioni, rendering GIF offline e risoluzione dei problemi |
| [3. Esportazione ONNX e Sim2Sim sullo stack ufficiale](/docs/practices/amd/unitree-rl-mjx/sim2sim) (attualmente in cinese) | Esportazione ONNX con verifica del contratto numerico, compilazione dello stack C++ ufficiale `unitree_mujoco` e `go2_ctrl` non modificato, test senza controller tramite FIFO e misure degli errori di tracking a regime |

## Panoramica della directory del repository \{#repo-layout}

```text
codes/practices/amd/unitree-rl-mjx/
├── src/unitree_rl_mjx/   # Ambienti, configurazioni task, entrypoint di addestramento (con patch) ed export
├── tests/                # Suite pytest eseguibile su CPU (i casi senza checkpoint fanno skip automatico)
├── benchmarks/           # Misurazioni di throughput / convergenza / difetto sort / Sim2Sim e results/ pubblicati
├── policies/go2/velocity/# Artefatto pre-addestrato v0/ (policy.onnx + deploy.yaml + EXPORT.md)
├── notebooks/            # Notebook dimostrativo end-to-end (go2_training_demo.ipynb)
└── scripts/              # fetch_go2_meshes.sh, setup_rocm.sh / setup_cuda.sh / setup_cpu.sh
```

## Tabella di risoluzione dei problemi ROCm e hardware \{#troubleshooting}

| Sintomo / errore | Causa radice | Soluzione verificata |
| :--- | :--- | :--- |
| **`NaN` numerici durante l'addestramento su `gfx1201`** | Su RDNA4 l'abilitazione del command buffer XLA scatena anomalie numeriche | Includere esplicitamente `export XLA_FLAGS=--xla_gpu_enable_command_buffer=` in tutti i comandi di addestramento ROCm |
| **Divergenza / indici duplicati con `--num-envs` in `4608–16384`** | Il sort emitter 1-D su `gfx1201` presenta una race condition in quell'intervallo | Mantenere il valore predefinito **`4096`** oppure usare `≥ 32768` (instradato su `hipCUB`); l'entrypoint applica già `_safe_permutation` |
| **Fallback su CPU dopo installazione su Ubuntu 26.04 + ROCm 10.1/10.2** | Il sistema sostituisce `librocm_smi64.so.1` con `libamd_smi.so`, non riconosciuta da `jax-rocm7-plugin` su PyPI | Esportare `/opt/rocm/core-10.2/lib` in `LD_LIBRARY_PATH` e installare dal canale AMD `whl-next` `jax >= 0.11.1` con `jax-rocm10-plugin` / `jax-rocm10-pjrt` (fornisce `hipsolver_potrf_ffi` per Cholesky in MJX) |
| **Selezione della GPU sbagliata o permessi negati su host multi-GPU / con iGPU** | La GPU integrata `gfx1036` non è supportata oppure l'utente non appartiene ai gruppi `render` / `video` | Impostare `HIP_VISIBLE_DEVICES=0`, verificare `/dev/kfd`, `/dev/dri/renderD*` e i gruppi utente; non usare `sudo` per aggirare i permessi |
| **Segfault in ricompilazioni ripetute di grandi batch nello stesso processo** | Ricompilazioni XLA consecutive di grandi batch possono generare segfault nella coda HIP | Gli script di benchmark usano «un sottoprocesso isolato per batch + svuotamento periodico della coda»; il singolo addestramento ordinario non è interessato |
| **Errore mesh `.obj` mancanti al caricamento dell'ambiente** | Il repository non distribuisce direttamente i ~27 MB delle 16 mesh visive Go2 | Eseguire `bash scripts/fetch_go2_meshes.sh` in `codes/practices/amd/unitree-rl-mjx/` (con verifica SHA-256) |
| **`export.install` rifiuta l'installazione per violazione della tolleranza** | `verify_export` rileva `max |JAX - ONNX| > 1e-5` su 256 osservazioni rappresentative | Verificare che `params.bin` corrisponda alla rete in `rl_cfg.py` e all'ordine delle osservazioni in `env_cfgs.py`; non saltare manualmente il controllo |
| **Occupazione immediata di ~75% della VRAM all'avvio** | XLA di JAX pre-alloca il pool VRAM per default (non è il picco reale di `4.6 GB`) | Per condividere la GPU o misurare il picco effettivo, esportare `XLA_PYTHON_CLIENT_PREALLOCATE=false` |

## Approfondimenti e collegamenti tra moduli \{#further-reading}

- **Confronto tra moduli**: torna a [Panoramica progetti AMD](/docs/practices/amd/intro) · confronta con l'architettura ibrida fisica su CPU [Esplora il quadrupede Pupper](/docs/practices/amd/pupper-control/intro)
- **Teoria di base**: [Panoramica dei controllori](/docs/foundations/controllers/intro) · [Fondamenti dell'algoritmo PPO](/docs/foundations/rl-for-robotics/ppo)
- **Sim2Sim tra motori fisici**: [Roadmap di validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) · [Esportazione ONNX e MuJoCo Sim2Sim per Flamingo](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese)
- **Deployment edge e sicurezza**: [Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) (con [modello di registrazione su hardware target](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template)) · [Runtime e barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety)
- **Esperienza senza configurazione**: [Laboratorio di simulazione online: prova Unitree Go2](/simulation)
