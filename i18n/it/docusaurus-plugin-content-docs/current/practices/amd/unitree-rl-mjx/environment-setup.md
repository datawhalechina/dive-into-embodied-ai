---
title: "1. Configurazione ambiente e vincoli hardware"
sidebar_position: 2
displayed_sidebar: practicesAmdSidebar
description: "Configurazione dell'ambiente di addestramento ROCm / CUDA / CPU per unitree_rl_mjx, scaricamento e verifica delle mesh Go2 e vincoli noti di RDNA4 (gfx1201) e requisiti VRAM."
---

# 1. Configurazione ambiente e vincoli hardware

`unitree_rl_mjx` è una libreria di addestramento tramite apprendimento per rinforzo per quadrupedi Unitree basata su MuJoCo MJX / JAX, progettata con approccio ROCm-first: lo stesso codice e lo stesso lockfile delle dipendenze permettono l'addestramento su GPU AMD e NVIDIA e superano l'intera suite di test unitari anche su CPU.

## Matrice di supporto \{#support-matrix}

| Backend | Hardware verificato | Note |
| :--- | :--- | :--- |
| **ROCm 7.2.4** | Radeon AI PRO R9700 (`gfx1201`, RDNA4), Ubuntu 24.04 | Convergenza verificata su addestramento completo da 980M passi (con `jax-rocm7-plugin==0.11.0`) |
| **ROCm 10.1 / 10.2** | Radeon AI PRO R9700 (`gfx1201`, RDNA4), Ubuntu 26.04 | `jax==0.11.1+rocm10.1.0` o `jax==0.11.2+rocm10.2.0` dal canale AMD `whl-next`; suite unitaria completa, addestramento GPU ed esportazione ONNX verificati |
| **CUDA** | NVIDIA A40 / RTX 3090, CUDA 12 | Convergenza verificata su addestramento completo |
| **CPU** | Qualsiasi x86_64 / arm64 | Test unitari e smoke test su piccola scala, non adatto all'addestramento completo |

## Installazione locale \{#local-install}

Le dipendenze sono gestite con [uv](https://docs.astral.sh/uv/) e richiedono Python ≥ 3.12:

```bash
git clone https://github.com/datawhalechina/dive-into-embodied-ai.git
cd dive-into-embodied-ai/codes/practices/amd/unitree-rl-mjx

# Scarica le mesh visive Go2 (MJCF fa riferimento a 16 mesh .obj, ~27 MB, con verifica SHA-256, necessario solo la prima volta):
bash scripts/fetch_go2_meshes.sh

# Macchina ROCm:
bash scripts/setup_rocm.sh

# Macchina NVIDIA:
bash scripts/setup_cuda.sh

# Solo CPU:
bash scripts/setup_cpu.sh
```

Lo script di installazione fissa `jax` alla versione del lockfile sovrapponendo il relativo plugin GPU e scrive `env-manifest.txt` nella root del progetto con le versioni effettive della toolchain installata. Verifica dell'installazione e test unitari:

```bash
uv run python -c "import jax; print(jax.default_backend(), jax.devices())"
# Output atteso: gpu [RocmDevice(id=0)] oppure gpu [CudaDevice(id=0)]

uv run pytest
```

:::note[Note di installazione per ROCm 10.1 / 10.2 (Ubuntu 26.04)]
Se l'host è stato aggiornato a **ROCm 10.1 / 10.2** (ad esempio `amdrocm-core10.1-gfx1201` oppure `amdrocm-core10.2-gfx1201`), il sistema sostituisce la precedente `librocm_smi64.so.1` con `libamd_smi.so`, facendo sì che `jax-rocm7-plugin` da PyPI ripieghi su CPU. In questo caso installare i plugin nativi ROCm 10 dal canale AMD `whl-next` (è richiesto **`jax >= 0.11.1`** per includere `hipsolver_potrf_ffi` necessario alla decomposizione di Cholesky in MJX):

```bash
# ROCm 10.2 (consigliato; il repository Ubuntu 26.04 fornisce amdrocm-core10.2-gfx1201):
export LD_LIBRARY_PATH="/opt/rocm/core-10.2/lib:/opt/rocm/lib:${LD_LIBRARY_PATH:-}"
export HIP_VISIBLE_DEVICES=0
uv pip install --extra-index-url https://stable.repo.amd.com/rocm/whl-next/ \
  "jax==0.11.2" "jaxlib==0.11.2" \
  "jax-rocm10-plugin==0.11.2+rocm10.2.0" \
  "jax-rocm10-pjrt==0.11.2+rocm10.2.0"

# Se l'host usa ROCm 10.1, sostituire con core-10.1 e 0.11.1+rocm10.1.0.
```

Misure su Radeon AI PRO R9700 (Ubuntu 26.04.1 LTS):
- **ROCm 10.1.0 + `jax==0.11.1`**: `--num-timesteps 20971520` (4096 ambienti paralleli, 22,413,312 passi effettivi) ha impiegato **835.7 s** (throughput ~**58.3k steps/s**), ritorno di valutazione convergente da `-10.65` a **`39.80`** (lunghezza media episodio `972.5 / 1000`), errore massimo elemento per elemento tra politica ONNX esportata e JAX **`1.13e-6`**, camminata su traiettoria di valutazione di 20 s senza cadute per **7.77 m** (`up_z` medio `0.9965`).
- **ROCm 10.2.0 + `jax==0.11.2`**: `amdrocm-core10.2-gfx1201` e `core-10.1` possono coesistere tramite `/etc/alternatives`; supera nativamente `Cholesky`, lo step GPU di `Go2VelocityFlat` e l'intera suite di test unitari (`64 passed, 5 skipped`). L'addestramento completo da **984M passi** ha richiesto **`16,136 s` (~4.48 ore, throughput 62.4k steps/s)**, con un'accelerazione di **1.76×** rispetto a ROCm 7.2.4 (7.9 ore); ritorno finale **`51.20`** (lunghezza episodio `1000 / 1000`), errore massimo elemento per elemento ONNX vs JAX **`1.91e-6`** (`up_z` medio su traiettoria di valutazione `0.9995`).
:::

:::note[Macchine AMD con GPU integrata]
Usare `HIP_VISIBLE_DEVICES=0` per selezionare la GPU discreta (la iGPU `gfx1036` non è supportata; lo script di installazione esporta già questa variabile per default).
:::

## Cloud (piattaforma AMD AUP) \{#aup-cloud}

Dopo aver selezionato un'immagine di istanza GPU con ROCm su [AUP Learning Cloud](/docs/practices/amd/aup-learning-cloud) (attualmente in cinese), i passaggi di installazione sono identici a quelli locali. Il notebook `notebooks/go2_training_demo.ipynb` nel repository offre un flusso completo in un clic dalla verifica dell'installazione al tracciamento dei grafici di addestramento, adatto come autoverifica della disponibilità dell'istanza.

## Vincoli noti di `gfx1201` (RDNA4) \{#rdna4-constraints}

Tutti i seguenti vincoli sono stati individuati su hardware reale e dispongono di soluzioni di aggiramento stabili; i risultati di addestramento sono stati validati confrontando la convergenza con CUDA:

1. **È obbligatorio disabilitare il command buffer XLA in addestramento**, altrimenti compaiono `NaN` numerici:

   ```bash
   export XLA_FLAGS=--xla_gpu_enable_command_buffer=
   ```

   Tutti i comandi di addestramento ROCm nel tutorial e negli script includono questa variabile d'ambiente.

2. **L'intervallo di parallelismo 4608–16384 presenta un difetto di ordinamento lato dispositivo** (non ancora risolto upstream): il valore predefinito `4096` non ne è interessato; scegliendo un parallelismo personalizzato occorre evitare questo intervallo oppure usare `≥ 32768` (percorso `hipCUB`).

3. **Ricompilazioni consecutive di grandi batch nello stesso processo possono causare segfault nella coda HIP**: gli script di benchmark aggirano il problema con «un sottoprocesso per batch + svuotamento periodico della coda»; il flusso ordinario di singolo addestramento non è interessato.

## Requisiti di VRAM \{#vram}

Picco di VRAM misurato per la configurazione completa di addestramento (4096 ambienti paralleli): **ROCm ~4.6 GB, CUDA ~1.5 GB**. Per default JAX pre-alloca il 75% della VRAM, comportamento del tutto normale; impostando `XLA_PYTHON_CLIENT_PREALLOCATE=false` si passa all'allocazione su richiesta. **È sufficiente una GPU con 8 GB di VRAM per completare l'intero addestramento.**

---

Prossimo passo: [2. Addestramento politica di velocità Go2 →](./training)
