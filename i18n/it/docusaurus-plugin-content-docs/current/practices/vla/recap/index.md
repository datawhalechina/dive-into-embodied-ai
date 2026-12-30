---
title: "π₀.₅ + RECAP: riproduzione completa su compiti LIBERO a lungo orizzonte"
description: Dalla clonazione di OpenPI, scaricamento dei dati RLinf e calcolo delle statistiche, fino al modello di valore, al fine-tuning ACP e alla valutazione in simulazione LIBERO.
sidebar_position: 2
displayed_sidebar: practicesRobotArmSidebar
hide_title: true
---

# Riproduzione completa su compiti LIBERO a lungo orizzonte con RECAP + π₀.₅

Questo tutorial utilizza i dati LIBERO-10 pubblicati da RLinf per riprodurre RECAP sopra π₀.₅ di OpenPI: addestramento del modello di valore, annotazione del vantaggio, fine-tuning della politica ACP e infine valutazione nella simulazione LIBERO con visualizzazione in tempo reale della curva di `value`. Qui sotto sono mostrati due episodi riusciti:

![state_030_success_value](@site/docs/practices/vla/recap/videos/state_030_success_value.gif)

![state_033_success_value](@site/docs/practices/vla/recap/videos/state_033_success_value.gif)


## Che cosa realizzerai \{#你将完成什么}

Questo esperimento attraversa da capo a fondo una pipeline completa di riproduzione di RECAP:

1. Scaricare e preparare il dataset RLinf con 4.096 rollout e calcolare le statistiche di normalizzazione (`norm stats`);
2. Addestrare un modello di valore basato su π₀.₅ e selezionare il checkpoint tramite un insieme hold-out;
3. Calcolare le etichette di vantaggio e poi eseguire il fine-tuning della politica con ACP (*Advantage-Conditioned Policy*);
4. Valutare il tasso di successo nella simulazione LIBERO, registrando e visualizzando le curve di `value`.

L'obiettivo di RECAP è ottimizzare una politica partendo da un modello imperfetto; per aderire alle condizioni reali, il dataset deve contenere sia episodi riusciti sia episodi falliti, così che il modello impari che cosa costituisce un'azione buona o cattiva e possa migliorare in autonomia.

## File del progetto \{#项目文件}

Questo progetto è implementato a partire da OpenPI e dal simulatore LIBERO.

Struttura dei file del progetto RECAP:

```
codes/practices/vla/recap/
├── run.py          # Punto d'ingresso CLI unificato per data/stats/train/annotate/serve/serve-value/rollout/checkpoint
├── config.py       # Registra configurazioni SFT, value e ACP; definisce trasformazioni dati, pesi iniziali e regole di congelamento
├── data.py         # Scarica, verifica l'integrità e prepara i tre split LeRobot locali sft/train/eval
├── value_model.py  # Definisce la testa di valore distribuita per π₀.₅ e il caricamento del backbone da pi05_base
├── serve_value.py  # Carica separatamente il checkpoint di valore per l'inferenza real-time di value in simulazione
├── annotate.py     # Calcola il value target, valida il modello di valore e genera advantage ed etichette positive/negative
├── rollout.py      # Raccoglie o valuta episodi in LIBERO, salvando traiettorie, video, curve di value e tasso di successo
├── test_recap.py   # Testa elaborazione dati, calcolo di return/advantage, interfacce modello e integrazione nel trainer OpenPI
└── README.md       # Descrizione della directory e collegamento a questo tutorial
```

Questa riproduzione si basa su OpenPI. Se non hai ancora installato OpenPI:

```bash
git clone https://github.com/Physical-Intelligence/openpi.git
cd openpi
uv venv --python 3.11
GIT_LFS_SKIP_SMUDGE=1 uv sync --frozen
GIT_LFS_SKIP_SMUDGE=1 uv pip install -e .
uv run python -c 'import jax; print(jax.devices())' # L'ultima riga deve elencare la GPU CUDA
```

Dalla directory radice di OpenPI, copia il contenuto di `recap/` in `examples/recap/`:

```bash
mkdir -p examples/recap
cp -a ../dive-into-embodied-ai/codes/practices/vla/recap/. examples/recap/
```

## Preparazione di dati e modelli \{#数据与模型准备}

### Modelli \{#模型}

```bash
uv run python - <<'PY'
from openpi.shared import download

resources = [
    ("gs://openpi-assets/checkpoints/pi05_base/params", {}),
    ("gs://big_vision/paligemma_tokenizer.model", {"gs": {"token": "anon"}}),
]

for url, options in resources:
    path = download.maybe_download(url, **options)
    print(f"{url} -> {path}")
PY
```

### Download del dataset e descrizione \{#数据集下载及相关介绍}

```bash
export HF_LEROBOT_HOME="$PWD/data/lerobot"
export RECAP_REPO_ID="local/libero10_task0_train"
export RECAP_EVAL_REPO_ID="local/libero10_task0_eval"

# Download tramite mirror
HF_ENDPOINT=https://hf-mirror.com \
HF_HUB_DISABLE_PROGRESS_BARS=0 \
HF_HUB_ETAG_TIMEOUT=60 \
HF_HUB_DOWNLOAD_TIMEOUT=120 \
uv run python examples/recap/run.py data download
```

Diversamente dal dataset ufficiale LIBERO, questa riproduzione studia come un modello possa auto-migliorare partendo da dati imperfetti; di conseguenza il dataset di addestramento include sia episodi riusciti sia episodi falliti, con la seguente ripartizione:

| Directory rilasciata | Contenuto | Utilizzo in questo esempio |
| ---------------------- | -------------------------------------------------- | --------------------------------- |
| `libero10_task0_sft`   | 30 dimostrazioni riuscite su 10 compiti (3 per compito) | Calcolo delle `norm stats` di stato e azione per π₀.₅ |
| `libero10_task0_train` | 4.096 rollout del Task 0: 1.999 riusciti, 2.097 falliti | Addestramento valore, annotazione vantaggi, ACP |
| `libero10_task0_eval`  | 64 rollout del Task 0: 27 riusciti, 37 falliti | Validazione del modello di valore e selezione checkpoint |

Preparazione dei dati:

```bash
# Dimostrazioni riuscite: per calcolare le norm stats
uv run python examples/recap/run.py data prepare --split sft

# Rollout riusciti e falliti: per addestramento valore, annotazione vantaggi e ACP
uv run python examples/recap/run.py data prepare --split train

# Rollout hold-out: per validare il modello di valore
uv run python examples/recap/run.py data prepare --split eval
```

I dati sono già in formato LeRobot, fissati sul layout metadati LeRobot v2.1 usato da OpenPI. Se non hai ancora familiarità con il ruolo di LeRobot, la struttura di `LeRobotDataset` e il modo in cui Parquet, MP4 e `meta/*.jsonl` descrivono insieme una traiettoria, leggi prima nel repository le
[Dispense del corso LeRobot: LeRobotDataset](/docs/practices/robot-arm/data-collection/lerobot-course#lerobotdataset机器人数据为什么必须重新设计).

Calcolo delle statistiche:

```bash
uv run python examples/recap/run.py stats --config-name pi05_recap_sft
```

**Output delle statistiche:** `assets/pi05_recap_sft/local/libero10_fewshot_sft/norm_stats.json`.

Con tutto pronto, possiamo avviare l'addestramento della funzione di valore e il post-addestramento della politica con CFG!

## 1. Calcolo del `return` per i campioni di addestramento e validazione \{#1-计算训练集和验证集样本-return}

Calcola la ricompensa sulle traiettorie; per impostazione predefinita, gli episodi riusciti e quelli falliti ricevono rispettivamente un ritorno terminale di 0 e -300:

```bash
uv run python examples/recap/run.py annotate targets \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_REPO_ID"
# Annotated 4096 episodes in ...
uv run python examples/recap/run.py annotate targets \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_EVAL_REPO_ID"
# Annotated 64 episodes in ...
```

## 2. Addestramento del modello di valore \{#2-训练价值模型}

Addestra il modello di valore a partire dal checkpoint preparato `pi05_base`:

```bash
uv run python examples/recap/run.py train pi05_recap_value \
  --exp-name value --num-train-steps 30000 \
  --batch-size 18 --fsdp-devices 2 \
  --save-interval 10000 --keep-period 10000 --no-wandb-enabled
```

Il training set conta circa 1,56 milioni di frame; con batch size 18 un'epoca completa richiede circa 87.000 passi. Qui addestriamo fino a 30k e confrontiamo i checkpoint a 10k e 20k.

Confronta i due checkpoint sul validation set:

```bash
for steps in 10000 20000; do
  VALUE_CKPT="$PWD/checkpoints/pi05_recap_value/value/$steps"

  uv run python examples/recap/run.py annotate evaluate \
    --dataset-root "$HF_LEROBOT_HOME/$RECAP_EVAL_REPO_ID" \
    --checkpoint "$VALUE_CKPT" \
    --batch-size 8 \
    --max-frames 10000 \
    --output "data/recap/value_eval/${steps}.json"
done
```

| Checkpoint | MSE         | MAE         |
| ---------- | ----------- | ----------- |
| 10k        | **0.03620** | 0.11694     |
| 20k        | 0.03750     | **0.11565** |

## 3. Selezione del checkpoint e calcolo dei vantaggi \{#3-选择-checkpoint计算优势值}

Partendo dal checkpoint 10k, calcola il vantaggio di ciascuna coppia campione-azione; il 30% superiore per punteggio è contrassegnato come azione `positive`:

```bash
export CUDA_VISIBLE_DEVICES=0,1,2,3
export HF_LEROBOT_HOME="$PWD/data/lerobot"
export RECAP_REPO_ID="local/libero10_task0_train"
VALUE_CKPT="$PWD/checkpoints/pi05_recap_value/value/10000"

uv run python examples/recap/run.py annotate advantages \
  --dataset-root "$HF_LEROBOT_HOME/$RECAP_REPO_ID" \
  --checkpoint "$VALUE_CKPT" \
  --batch-size 72 \
  --num-workers 8 \
  --n-step 10 \
  --positive-ratio 0.3
```

Qui `batch-size` è il batch globale d'inferenza. Lo script ripartisce equamente il batch lungo la prima dimensione su tutte le GPU elencate in `CUDA_VISIBLE_DEVICES`: nell'esempio sopra 4 GPU, 18 frame per GPU. Il video a doppia vista di ogni episodio viene aperto una sola volta, poi 8 worker CPU lo decodificano in sequenza, applicano i transform di OpenPI e tokenizzano, evitando `seek` ripetuti per singolo frame sullo stesso MP4. `batch-size` deve essere divisibile per il numero di GPU visibili; se la VRAM lo consente puoi salire a 144 o 288, mentre in caso di limiti su RAM, memoria condivisa o descrittori di file riduci `--num-workers` a 4 o 2.

## 4. Fine-tuning ACP \{#4-acp-微调}

Attendi che l'annotazione dei vantaggi stampi `Annotated 4096 episodes` prima di avviare questo passaggio. ACP viene inizializzato da `pi05_base`. La ricetta originale prevede 45k passi con batch globale 72; qui eseguiamo 90k passi con batch globale 36, elaborando lo stesso numero complessivo di campioni (9 campioni per ciascuna delle 4 GPU). In addestramento, in base a `is_positive`, il testo del compito riceve `Advantage: positive` e questa condizione viene rimossa con probabilità 0.3.

```bash
export CUDA_VISIBLE_DEVICES=0,1,2,3
unset RECAP_INIT_PARAMS

uv run python examples/recap/run.py train pi05_recap_acp \
  --exp-name acp-b36 \
  --num-train-steps 90000 \
  --batch-size 36 \
  --fsdp-devices 4 \
  --lr-schedule.warmup-steps 3000 \
  --lr-schedule.decay-steps 90000 \
  --save-interval 10000 \
  --keep-period 10000 \
  --no-wandb-enabled
```

Il checkpoint a 60k può essere utilizzato per la valutazione in simulazione descritta sotto; per stabilire in via definitiva se superi la politica iniziale occorre eseguire un confronto completo sugli stessi stati iniziali.

## 5. Valutazione comparativa in simulazione LIBERO \{#5-libero-仿真对照评估}

Prepara il codice sorgente di LIBERO:

```bash
cd openpi
git submodule update --init third_party/libero
```

Configura l'ambiente di simulazione, separato dall'ambiente principale di OpenPI:

```bash
uv venv --python 3.8 examples/libero/.venv
uv pip sync --python examples/libero/.venv/bin/python \
  examples/libero/requirements.txt third_party/libero/requirements.txt \
  --extra-index-url https://download.pytorch.org/whl/cu113 \
  --index-strategy unsafe-best-match

uv pip install --python examples/libero/.venv/bin/python \
  -e packages/openpi-client -e third_party/libero

PYTHONPATH="$PWD/third_party/libero" examples/libero/.venv/bin/python \
  -c "from libero.libero import benchmark; import openpi_client; print('LIBERO ready')"
```

Una volta pronto l'ambiente, possiamo avviare la valutazione!

Avvia il server della politica:

```bash
ACP_CKPT="$PWD/checkpoints/pi05_recap_acp/acp-b36/60000"

uv run python examples/recap/run.py serve \
  --port 8000 \
  policy:checkpoint \
  --policy.config pi05_recap_acp \
  --policy.dir "$ACP_CKPT"
```

Avvia il processo di valutazione in simulazione LIBERO:

```bash
PYTHONPATH="$PWD/third_party/libero" MUJOCO_GL=egl \
examples/libero/.venv/bin/python examples/recap/run.py rollout eval \
  --output data/recap/eval_acp_b36_60k \
  --policy-label "$ACP_CKPT" \
  --num-episodes 20
```

### Visualizzare la curva di `value` durante la valutazione \{#评测时查看-value-曲线}

Copia in `examples/recap/` di OpenPI le versioni aggiornate di `run.py` e `rollout.py` insieme al nuovo `serve_value.py`. Il modello di valore e la politica ACP vengono serviti in due processi distinti e possono usare GPU libere diverse. Il servizio di valore gira nell'ambiente principale di OpenPI e non può essere caricato nell'ambiente di simulazione LIBERO su Python 3.8.

Avvia il server della politica:

```bash
CUDA_VISIBLE_DEVICES=6 XLA_PYTHON_CLIENT_PREALLOCATE=false \
uv run python examples/recap/run.py serve --port 8000 \
  policy:checkpoint --policy.config pi05_recap_acp \
  --policy.dir "$PWD/checkpoints/pi05_recap_acp/acp-b36/60000"
```

Avvia il server della funzione di valore:

```bash
CUDA_VISIBLE_DEVICES=7 XLA_PYTHON_CLIENT_PREALLOCATE=false \
uv run python examples/recap/run.py serve-value \
  --checkpoint "$PWD/checkpoints/pi05_recap_value/value/10000" --port 8001
```

Esegui la valutazione:

```bash
PYTHONPATH="$PWD/third_party/libero" MUJOCO_GL=egl \
examples/libero/.venv/bin/python examples/recap/run.py rollout eval \
  --output data/recap/eval_acp_b36_60k_value \
  --policy-label "$PWD/checkpoints/pi05_recap_acp/acp-b36/60000" \
  --value-port 8001 --num-episodes 20
```
