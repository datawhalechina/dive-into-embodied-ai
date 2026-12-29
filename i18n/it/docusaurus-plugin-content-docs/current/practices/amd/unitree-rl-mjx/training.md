---
title: "2. Addestramento politica di velocità Go2"
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "Smoke test, addestramento completo, mappatura della configurazione PPO e rendering offline per la politica di inseguimento della velocità su terreno piano di Unitree Go2 con MuJoCo MJX e JAX su singola GPU AMD o NVIDIA."
---

# 2. Addestramento politica di velocità Go2

Questo capitolo addestra il compito di inseguimento della velocità su terreno piano per Go2: passo fisico di simulazione `0.005 s` (`200 Hz`), `decimation=4` corrispondente a una frequenza di controllo della politica di **`50 Hz`** (`0.02 s`), con `1000` passi per episodio (`20 s`). L'Actor riceve 7 gruppi di osservazioni propriocettive e di comando (47 dimensioni totali: `base_ang_vel` 3, `projected_gravity` 3, `command` 3, `phase` 2, `joint_pos` 12, `joint_vel` 12, `actions` 12); il Critic concatena inoltre osservazioni privilegiate (`base_lin_vel` 3 più altezze dei 4 piedi, tempi in volo, flag di contatto e forze di contatto 24, per un totale di 74 dimensioni) e produce 12 target di posizione articolare. Ricompense e curriculum derivano da `unitree_rl_mjlab@1425b15f`; i principi algoritmici sono trattati in [Fondamenti dell'algoritmo PPO](/docs/foundations/rl-for-robotics/ppo).

Tutti i comandi vanno eseguiti dalla directory `codes/practices/amd/unitree-rl-mjx/`.

## Addestramento di verifica (smoke run) \{#smoke-training}

Verifica dapprima l'intera pipeline con circa 40 milioni di passi (sulle macchine ROCm è obbligatorio includere la variabile `XLA_FLAGS` indicata nella [sezione precedente](./environment-setup#rdna4-constraints), attualmente in cinese):

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --num-timesteps 41943040 --out-dir runs/go2-smoke
```

Durante l'addestramento ogni punto di valutazione stampa una riga `steps reward`; la ricompensa deve partire da valori negativi (`seed0` archiviato inizia attorno a `-10.68`), diventare positiva entro pochi milioni di passi e continuare a salire (attorno a `40+` a 40 milioni di passi). Come riferimento, nelle run esplorative Gen-1 archiviate su ROCm 7.2.4, `20M` passi (`train-go2-r9700-smoke-seed0`) hanno richiesto `1,119.8 s` (~18.7 min), mentre `40M` passi (`train-go2-r9700-40M-vram-seed0`) hanno richiesto `1,710.5 s` (~28.5 min, contro `1,331.1 s` su A40).

## Addestramento completo e confronto tra due generazioni di stack \{#full-training}

Omettendo `--num-timesteps` viene eseguito il budget pubblico **`10001 × 4096 × 24 = 983,138,304` passi** (poiché `brax` allinea il ciclo esterno di valutazione, il passo finale effettivo nei log archiviati è `984,317,952`):

```bash
XLA_FLAGS=--xla_gpu_enable_command_buffer= \
  uv run python -m unitree_rl_mjx.train.go2_velocity \
  --seed 0 --out-dir runs/go2-full
```

### Confronto di tempi e criteri di valutazione tra le due generazioni \{#stack-comparison}

Nel leggere i benchmark occorre distinguere due metriche di valutazione: **`eval/episode_reward` nel ciclo di addestramento** (registrata in `metrics.jsonl`) e la **valutazione hold-out deterministica su 32 episodi `eval.json`** (eseguita tramite `benchmarks/eval_policy.py` con `seed_base=10000`, con soglie congelate su A40 `seed0`: `lin_vel_error_mean ≤ 0.278`, `ang_vel_error_mean ≤ 0.0875`, `survival_rate ≥ 0.95`, `air_time_cv ≤ 0.333`, `episode_return_mean ≥ 52.9`).

| Stack software / ID archivio | Sistema e JAX | Tempo wall-clock | Throughput a regime | Valore finale `metrics.jsonl` | Hold-out 32 episodi `eval.json` |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **ROCm 7.2.4 · R9700** (`seed0`) | Ubuntu 24.04, `jax==0.11.0` | `28,285.8 s` (~**7.86 h**) | `35.3k steps/s` | `51.20` | **`58.81`**, `lin=0.2260`, `ang=0.0749`, sopravvivenza `1.0` |
| **ROCm 7.2.4 · R9700** (media 3 seed) | Idem (`seed0..2`) | `28,326.2 s` (addestramento `27,897.2 s` / eval `391.8 s`) | `35.2k steps/s` | — | Tutti oltre le soglie congelate (`lin=0.2163–0.2260`, `return=58.77–58.81`) |
| **CUDA 12 · A40** (`seed0`) | `jax==0.11.0` | `21,117.8 s` (~**5.87 h**) | `47.2k steps/s` | `51.34` | **`58.82`**, `lin=0.2220`, `ang=0.0700`, sopravvivenza `1.0` |
| **CUDA 12 · A40** (media 3 seed) | Idem (`seed0..2`) | `19,664.3 s` (addestramento `19,144.0 s` / eval `461.1 s`) | `51.4k steps/s` | — | Tutti oltre le soglie congelate (`lin=0.2220–0.2294`, `return=58.75–58.82`) |
| **ROCm 10.1.0 · R9700** (budget ridotto) | Ubuntu 26.04.1 LTS, `jax==0.11.1+rocm10.1.0` | `835.7 s` (`22,413,312` passi) | ~`58.3k steps/s` | `39.80` (lunghezza ep. `972.5`) | `eval.json` non archiviato (errore ONNX `1.13e-6`) |
| **ROCm 10.2.0 · R9700** (budget completo) | Ubuntu 26.04.1 LTS, `jax==0.11.2+rocm10.2.0` | **`16,136 s`** (~**4.48 h**) | **`62.4k steps/s`** (**1.76×** rispetto a 7.2.4) | **`51.20`** (lunghezza ep. `1000`) | `eval.json` non archiviato (errore ONNX `1.91e-6`) |

**Perché la seconda generazione ROCm accelera sensibilmente?** Secondo la scomposizione a 4096 ambienti in `benchmarks/results/2026-08-10-walltime-decomposition.json`, su Gen-1 ROCm 7.2.4 su `28.37 µs` per passo d'ambiente ben l'**`86.3%`** (`24.48 µs`) è assorbito dal **rollout MJX**, mentre learner e wrapper pesano solo `3.89 µs` (su A40 il rollout pesa `60.8%`, `11.83 µs` su `19.45 µs`). L'accelerazione dei kernel di avanzamento fisico in ROCm 10.2.0 + `jax==0.11.2` si traduce quindi direttamente in riduzione del tempo wall-clock end-to-end.

**Flessione attesa attorno a ~490M passi**: nel file archiviato `train-go2-r9700-full-seed0/metrics.jsonl`, il ritorno raggiunge `53.37` a `466,255,872` passi (`action_rate_l2=-165.52`, `is_terminated=0.0`), scende temporaneamente a `47.45` a `518,062,080` passi (`action_rate_l2=-298.15`, `is_terminated=-1.56`), risale a `50.31` a `569,868,288` passi e converge al valore finale `51.20` (A40 `seed0` mostra lo stesso andamento: `53.45 → 48.07 → 50.17 → 51.34`). Nota: nel sorgente attuale `go2_velocity_flat.py`, `info["episode_length_buf"]` viene passato a `_resample_command` per interrogare `velocity_stages` in `velocity_env_cfg.py` (soglia `5000 × 24 = 120,000`); nella lettura del codice si distingua tra «il nodo di flessione a ~490M passi nelle curve storiche archiviate» e «il passaggio del contatore locale dei passi d'episodio», assumendo come criterio di riproduzione il ritorno stabile di `eval/avg_episode_length` a `1000` in `metrics.jsonl`.

## Mappatura della configurazione PPO `rsl_rl ↔ brax` \{#ppo-config-mapping}

La tabella seguente rispecchia fedelmente `unitree_go2_ppo_cfg()` in `src/unitree_rl_mjx/tasks/velocity/config/go2/rl_cfg.py`:

| Parametro `rsl_rl` | Parametro `brax` | Valore impostato |
| :--- | :--- | :--- |
| `actor/critic hidden_dims` | `{policy,value}_hidden_layer_sizes` | `(512, 256, 128)` |
| `activation elu` | `activation` | `linen.elu` |
| `obs_normalization` | `normalize_observations` | `True` |
| `GaussianDistribution` | `distribution_type` | `"normal"` |
| `init_std 1.0 (scalar)` | `init_noise_std` / `noise_std_type` | `1.0` / `"scalar"` |
| `value_loss_coef` | `vf_loss_coefficient` | `1.0` |
| `use_clipped_value_loss` | `clipping_epsilon_value` | `0.2` (uguale alla politica) |
| `clip_param` | `clipping_epsilon` | `0.2` |
| `entropy_coef` | `entropy_cost` | `0.01` |
| `num_learning_epochs` | `num_updates_per_batch` | `5` |
| `num_mini_batches` | `num_minibatches` | `4` |
| `learning_rate (adaptive)` | `learning_rate` + `ADAPTIVE_KL` | Iniziale `1.0e-3` (`/1.5` se KL > 2× target, `×1.5` se < 0.5× target, limitato a `[1e-5, 1e-2]`) |
| `desired_kl` | `desired_kl` | `0.01` |
| `gamma` | `discounting` | `0.99` |
| `lam` | `gae_lambda` | `0.95` |
| `max_grad_norm` | `max_grad_norm` | `1.0` |
| `num_steps_per_env` | `unroll_length` | `24` |
| `num_envs` | `num_envs` / `batch_size` | `4096` / `1024` |
| `max_iterations 10001` | `num_timesteps` | `10001 * 4096 * 24` (`983,138,304`) |
| `timeout bootstrap (rsl_rl)` | `bootstrap_on_timeout` | `True` |

Differenza semantica tra framework: `brax` costruisce i minibatch per **intere traiettorie d'ambiente** (`batch_size` ambienti × `unroll_length` passi), mentre `rsl_rl` mescola casualmente le singole transizioni; si tratta di una convenzione non configurabile di `brax`. I campi `episode_length: 1000`, `reward_scaling: 1.0` e `num_evals: 20` esistono nella configurazione `brax` esclusivamente come parametri di scansione dell'addestramento e del logging.

## Pipeline di addestramento e meccanismi di aggiramento a basso livello \{#training-pipeline}

Attorno all'importazione di `brax`, `src/unitree_rl_mjx/train/go2_velocity.py` inietta tre **patch di aggiramento per difetti delle dipendenze** e completa esternamente la mappatura del campo di bootstrap al timeout. Il diagramma illustra l'intero flusso dei dati:

```mermaid
flowchart TB
    subgraph PATCHES["Livello di aggiramento dipendenze e gfx1201 (go2_velocity.py)"]
        P1["_device_put_replicated (ripristina API rimossa in JAX 0.11 via NamedSharding)"]
        P2["_safe_permutation (padding 0xFFFFFFFF tra 4096 e 32768 verso hipCUB)"]
        P3["_assert_replicated_unless_trivial (salta verifica pmap su singola GPU)"]
    end

    subgraph WRAP["Ambiente e mappatura timeout"]
        ENV["Go2VelocityFlat (fisica 200 Hz / controllo 50 Hz / Domain Randomization)"]
        BW["wrapper.wrap_for_brax_training"]
        TO["_TimeoutFromTruncation (truncation -> info.time_out)"]
        ENV --> BW --> TO
    end

    subgraph LOOP["Ciclo compilato brax PPO"]
        PPO["ppo_train.train (4096 paralleli / unroll=24 / ADAPTIVE_KL)"]
        EVAL["Valutazione periodica (scrive metrics.jsonl)"]
        PPO --> EVAL
    end

    subgraph SAVE["Salvataggio su disco e traiettoria offline"]
        BIN["params.bin (brax_model.save_params)"]
        TRJ["trajectory.npz (valutazione deterministica _eval_trajectory)"]
        MAN["run.json (backend / device / XLA_FLAGS / wall-clock)"]
    end

    P1 --> PPO
    P2 --> PPO
    P3 --> PPO
    TO --> PPO
    PPO --> BIN
    BIN --> TRJ
    TRJ --> MAN
```

Ciascun intervento si basa su evidenze sperimentali riproducibili:

1. **`_device_put_replicated`**: `jax==0.11.0` ha rimosso `jax.device_put_replicated`, che `brax 0.14.2` continua a invocare in `ppo.train`; la patch ne ripristina la semantica equivalente tramite `Mesh` + `NamedSharding`.
2. **`_safe_permutation`**: secondo `benchmarks/results/2026-08-08-sort-defect-rocm-r9700.json` (16 prove per punto), `gfx1201` registra `0/16` fallimenti a `n = 2048 / 3072 / 4096`, ma inizia a fallire da **`n = 4608`** (`2/16` fallimenti), sale a **`9/16`** a **`n = 12288`** e raggiunge **`16/16` fallimenti** su `perm_index` / `perm_array` a **`n = 16384`** (elementi duplicati e mancanti in uscita). Per `4096 < n < 32768`, `_safe_permutation` accoda sentinelle `uint32(0xFFFFFFFF)` fino a `32768` per instradare l'ordinamento sul percorso stabile `argsort` di `hipCUB` e tronca infine a `[:n]`.
3. **`_assert_replicated_unless_trivial`**: su singola GPU (`local_device_count() == 1`) la replica è banalmente soddisfatta, mentre la verifica `pmap` integrata genera falsi negativi sullo stack `gfx1201`; negli scenari multi-GPU resta attiva la verifica originale.
4. **`_TimeoutFromTruncation`**: il wrapper d'episodio di `mujoco_playground` espone il flag di troncamento per fine tempo in `info["truncation"]`, mentre `brax` PPO con `bootstrap_on_timeout=True` legge `info["time_out"]`; questo wrapper effettua il ponte tra i due campi per non trattare il troncamento a `20 s` come una caduta.

## File di output \{#outputs}

Sotto `--out-dir` vengono generati 4 file principali:

| File | Contenuto |
| :--- | :--- |
| `metrics.jsonl` | Ritorno, componenti di reward, KL, learning rate e throughput per ogni punto di valutazione (JSON Lines) |
| `params.bin` | Parametri della politica addestrata (formato Brax, usati nella sezione successiva per l'esportazione ONNX) |
| `trajectory.npz` | Sequenza `qpos` di una traiettoria di valutazione deterministica a fine addestramento |
| `run.json` | Manifesto dell'esecuzione: backend, device, versioni JAX/MuJoCo, `XLA_FLAGS`, tempo wall-clock e seed casuale |

## Grafico della curva di addestramento e valutazione hold-out \{#plot-curve}

```python
import json
import matplotlib.pyplot as plt

rows = [json.loads(line) for line in open("runs/go2-smoke/metrics.jsonl")]
steps = [r["step"] for r in rows if "eval/episode_reward" in r]
reward = [r["eval/episode_reward"] for r in rows if "eval/episode_reward" in r]
plt.plot(steps, reward)
plt.xlabel("environment steps")
plt.ylabel("episode reward")
plt.show()
```

Al termine dell'addestramento si consiglia di generare `eval.json` sullo stesso criterio con lo script hold-out deterministico su 32 episodi:

```bash
uv run python benchmarks/eval_policy.py runs/go2-full/params.bin --episodes 32 --seed-base 10000
```

## Rendering offline dei risultati \{#render-rollout}

Con `trajectory.npz` e il modello di scena del task è possibile renderizzare offline una GIF dell'andatura (su server Linux headless anteporre `MUJOCO_GL=egl` al comando):

```python
import imageio
import mujoco
import numpy as np
from unitree_rl_mjx.envs import Go2VelocityFlat

env = Go2VelocityFlat()
qpos = np.load("runs/go2-smoke/trajectory.npz")["qpos"]

model = env.mj_model
model.vis.global_.offwidth, model.vis.global_.offheight = 960, 540
data = mujoco.MjData(model)
camera = mujoco.MjvCamera()
camera.type = mujoco.mjtCamera.mjCAMERA_TRACKING
camera.trackbodyid = model.body("base_link").id
camera.distance, camera.elevation, camera.azimuth = 1.6, -18, 125

renderer = mujoco.Renderer(model, height=540, width=960)
frames = []
for q in qpos[::4]:  # Campiona 1/4 della traiettoria a 50 Hz (~12.5 fps) per ispezionare l'andatura
  data.qpos[:] = q
  mujoco.mj_forward(model, data)
  renderer.update_scene(data, camera)
  frames.append(renderer.render().copy())
renderer.close()

imageio.mimsave("rollout.gif", frames, fps=13)
```

Una versione interattiva completa eseguibile in un solo clic è disponibile in `notebooks/go2_training_demo.ipynb`.

## Tabella di risoluzione dei problemi: addestramento, VRAM, flessione e rendering headless \{#troubleshooting}

| Sintomo | Possibile causa | Diagnosi e soluzione |
| :--- | :--- | :--- |
| **Comparsa improvvisa di `NaN` in loss / reward** | Manca `XLA_FLAGS=--xla_gpu_enable_command_buffer=`, oppure uno script esterno aggira `_safe_permutation` corrompendo l'ordinamento | Verificare il campo `xla_flags` in `run.json` e assicurarsi di avviare tramite `unitree_rl_mjx.train.go2_velocity` |
| **`AttributeError: jax.device_put_replicated`** | Uno script autonomo invoca `brax 0.14.2` senza lo shim per JAX 0.11 | Riutilizzare la patch `_device_put_replicated` definita in `go2_velocity.py` |
| **Fallimento di `assert_is_replicated` su singola `gfx1201`** | La verifica di uguaglianza `pmap` produce falsi positivi su singola GPU ROCm | Verificare che non sia stata disattivata la patch `_assert_replicated_unless_trivial` |
| **VRAM apparentemente satura o OOM** | JAX pre-alloca per default il 75% della VRAM, oppure `--num-envs` è troppo alto | Impostare `XLA_PYTHON_CLIENT_PREALLOCATE=false`; se si ridimensiona il parallelismo, evitare l'intervallo `4608–16384` |
| **Calo transitorio della ricompensa verso ~490M passi** | Oscillazione attesa (nelle curve archiviate `53.37 → 47.45`, con `action_rate_l2` temporaneamente più negativo prima di risalire) | Controllare che `eval/avg_episode_length` resti prossimo a `1000` e che i cicli successivi tornino a `50+`; non interrompere prematuramente |
| **Disallineamento tra il valore finale `51.20` e `58.81` di `eval.json`** | Differenza di criterio: valutazione in addestramento vs hold-out deterministico su 32 episodi | Confrontare sempre a parità di criterio (usare uniformemente `eval_policy.py` oppure confrontare i valori finali di `metrics.jsonl`) |
| **Errore `mujoco.Renderer` su Linux headless** | Assenza di server X11 senza selezione del backend off-screen | Impostare `MUJOCO_GL=egl` e verificare i driver Mesa / AMDGPU EGL (separando lo stack grafico dallo stack di calcolo HIP) |
| **`benchmarks/results/.../params.bin` non trovato** | Il repository distribuisce solo i piccoli file JSON/JSONL di evidenza e non i pesi pesanti | Rigenerare i pesi con l'addestramento oppure copiare direttamente `policies/go2/velocity/v0/` per passare al Sim2Sim |

## Navigazione e approfondimenti \{#navigation}

- Sequenza del tutorial: [← 1. Configurazione ambiente e vincoli hardware](./environment-setup) (attualmente in cinese) · [Panoramica locomozione Go2](/docs/practices/amd/unitree-rl-mjx) · [3. Esportazione ONNX e Sim2Sim sullo stack ufficiale →](./sim2sim) (attualmente in cinese)
- Collegamenti tra moduli: [Panoramica progetti AMD](/docs/practices/amd/intro) · [Fondamenti dell'algoritmo PPO](/docs/foundations/rl-for-robotics/ppo) · [Panoramica dei controllori](/docs/foundations/controllers/intro) · [Architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Roadmap di validazione Sim2Sim per quadrupedi](/docs/practices/quadruped/sim2sim/placeholder) · [Flamingo ONNX e Sim2Sim](/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim) (attualmente in cinese)
