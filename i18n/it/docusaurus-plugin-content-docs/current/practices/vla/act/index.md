---
title: "Addestramento alla manipolazione bimanuale con ACT"
sidebar_position: 1
displayed_sidebar: practicesRobotArmSidebar
---

# Addestramento alla manipolazione bimanuale con ACT: dai dati alla GIF riuscita

Questo tutorial addestra **ACT** (*Action Chunking with Transformers*) su una singola NVIDIA RTX 4080 SUPER usando LeRobot 0.6.1 e i dati simulati ALOHA Transfer Cube. Il checkpoint finale a 50.000 passi riesce in 10 episodi su 20 in MuJoCo, con un tasso di successo misurato del **50%**.

![Il checkpoint 50k completa il passaggio bimanuale del cubo su ALOHA](@site/docs/practices/vla/act/figs/act_50k_success.gif)

Qui sopra è mostrato il rollout completo di 8 secondi di un episodio riuscito. È inoltre possibile scaricare separatamente il corrispondente [video MP4](@site/docs/practices/vla/act/figs/act_50k_success.mp4).

:::tip[Versione AMD ROCm]

Chi utilizza una GPU AMD può passare direttamente al [tutorial pratico da 10k passi su Radeon R9700](/docs/practices/amd/vla-act) (attualmente in cinese).
Quella versione offre un lockfile dedicato per le dipendenze ROCm, una configurazione rapida di addestramento in BF16, valutazione su 20 episodi, curve e video riuscito.
:::

## Che cosa realizzerai \{#你将完成什么}

Questo esperimento percorre da cima a fondo una pipeline completa e riproducibile di imitation learning:

1. Scaricare 50 episodi di dimostrazioni umane ALOHA da Hugging Face;
2. Usare ACT per prevedere simultaneamente i prossimi 100 frame di azione, cioè un blocco d'azione (*action chunk*) di 2 secondi;
3. Addestrare su CUDA una politica CVAE + Transformer;
4. Registrare in continuo le metriche in CSV e generare automaticamente le curve di addestramento;
5. Salvare periodicamente modello, ottimizzatore e stato del generatore casuale;
6. Eseguire 20 episodi completi in MuJoCo;
7. Convertire un episodio riuscito in una GIF pronta da incorporare nella documentazione.

ACT di per sé non accetta istruzioni in linguaggio naturale, quindi è più preciso descriverlo come una baseline di imitation learning per azioni continue piuttosto che un VLA generale condizionato al linguaggio. Resta comunque il punto di partenza ideale per padroneggiare action head per VLA, *action chunking* e pipeline di dati robotici.

## Risultati sperimentali \{#实验结果}

I risultati riportati in questa pagina provengono da una reale esecuzione locale, non da valori segnaposto precompilati:

| Voce | Risultato misurato |
| --- | ---: |
| GPU | NVIDIA RTX 4080 SUPER 16GB |
| Dati | 50 episodes / 20,000 frames / 50Hz |
| Passi di addestramento | 50,000 optimizer steps |
| Batch size | 8 |
| Lunghezza dell'action chunk | 100 frames |
| Precisione mista | bfloat16 AMP |
| Tempo per 50k | 2,354 secondi (~39 min 14 s) |
| Throughput a regime | ~21.3 step/s |
| VRAM di picco allocata da PyTorch | ~2.03GiB |
| L1 action loss a 50k | 0.0631 |
| Tasso di successo su 20 episodi | **10/20, 50%** |
| Reward massimo medio | 2.8 / 4.0 |
| Reward cumulativo medio | 161.6 |

Una prima valutazione su un solo episodio era fallita con un reward massimo di appena 2; estendendo a 10 episodi il tasso era salito al 60%, per poi stabilizzarsi al 50% sui 20 episodi finali. Questo dimostra che una politica robotica non si giudica mai da un singolo video «venuto bene»: occorre sempre riportare il tasso di successo su più episodi.

## File del progetto \{#项目文件}

Il codice di addestramento si trova in:

```text
codes/practices/vla/act/
├── train_act.py
├── pyproject.toml
├── uv.lock
└── README.md
```

Lo script principale è [`train_act.py`](https://github.com/datawhalechina/dive-into-embodied-ai/blob/master/codes/practices/vla/act/train_act.py). È un ciclo di addestramento PyTorch pensato per la didattica, che mantiene espliciti deduzione delle feature, pre-elaborazione, passaggi forward/backward e salvataggio, facilitando la comprensione di come LeRobot colleghi i vari componenti.

## 1. Preparazione dell'ambiente \{#1-准备环境}

Dalla root del repository, entra nella directory dell'esperimento e crea un ambiente Python 3.12 isolato tramite il lockfile:

```bash
cd codes/practices/vla/act
uv sync --frozen
```

L'ambiente include:

- `lerobot[aloha,training]==0.6.1`
- PyTorch + CUDA
- MuJoCo e `gym-aloha`
- Matplotlib, per generare le curve di addestramento locali
- `httpx[socks]`, per supportare macchine che accedono a Hugging Face tramite proxy SOCKS

La prima esecuzione scarica il dataset; le successive riutilizzano la cache locale di Hugging Face.

Verifica anzitutto che la GPU sia disponibile:

```bash
uv run python - <<'PY'
import torch

print("CUDA available:", torch.cuda.is_available())
print("GPU:", torch.cuda.get_device_name(0))
PY
```

## 2. Eseguire prima due passi di prova \{#2-先跑两个-step}

Non lanciare subito un addestramento di ore. Carica per prima cosa soltanto l'episodio 0:

```bash
uv run python train_act.py \
  --episodes 0 \
  --steps 2 \
  --batch-size 2 \
  --device cuda \
  --amp \
  --log-every 1 \
  --plot-every 1 \
  --output-dir outputs/act_smoke
```

Questo comando verifica in sequenza:

- download dei metadati e dei video da Hugging Face;
- decodifica video con PyAV;
- processor di LeRobot;
- passaggio forward e backward su CUDA;
- salvataggio di checkpoint, CSV e grafico WebP.

Due passi non bastano ovviamente ad apprendere il compito: il criterio di superamento dello smoke test è semplicemente che il processo termini con codice di uscita 0.

## 3. Comprendere la configurazione di addestramento \{#3-理解训练配置}

Lo script ricava automaticamente ingressi e uscite dai metadati del dataset:

```text
inputs:  observation.images.top, observation.state
outputs: action
```

Ogni campione contiene un flusso RGB superiore a 480×640, uno stato bimanuale a 14 dimensioni e un'azione a 14 dimensioni. Il valore predefinito `chunk_size=100` corrisponde a 2 secondi futuri sui dati a 50Hz:

$$
\hat{a}_{t:t+99} = \pi_\theta(o_t, s_t, z)
$$

In addestramento si usa la variabile latente del CVAE per assorbire la multimodalità delle dimostrazioni; la loss totale è approssimativamente:

$$
\mathcal{L}=\mathcal{L}_{L1}+10\,\mathcal{L}_{KL}
$$

La configurazione predefinita di ACT in LeRobot 0.6.1 impiega AdamW con learning rate `1e-5` e nessuno scheduler aggiuntivo. Questo tutorial mantiene inalterati i valori ufficiali.

## 4. Addestramento completo fino a 50k \{#4-正式训练到-50k}

Di seguito è riportata la configurazione corrispondente ai risultati di questa pagina. `--max-hours 2` funge da tetto di sicurezza; sulla macchina di test i 50.000 passi sono stati raggiunti per primi in circa 39 minuti, quindi l'esecuzione si è conclusa regolarmente al raggiungimento dello step finale.

```bash
mkdir -p outputs/act_aloha_transfer_50k

uv run python -u train_act.py \
  --steps 50000 \
  --batch-size 8 \
  --num-workers 4 \
  --chunk-size 100 \
  --device cuda \
  --amp \
  --max-hours 2 \
  --log-every 100 \
  --plot-every 1000 \
  --save-every 10000 \
  --output-dir outputs/act_aloha_transfer_50k \
  2>&1 | tee outputs/act_aloha_transfer_50k/train.log
```

La directory di output produce:

```text
outputs/act_aloha_transfer_50k/
├── model.safetensors
├── config.json
├── policy_preprocessor.json
├── policy_postprocessor.json
├── metrics.csv
├── training_curves.webp
├── run_summary.json
├── training_state/
└── checkpoints/
    ├── step_010000/
    ├── step_020000/
    ├── ...
    ├── step_050000/
    └── last -> step_050000
```

Ciascun checkpoint salva non solo i pesi del modello, ma anche lo stato dell'ottimizzatore, il passo corrente e lo stato del generatore casuale, consentendo una vera ripresa dall'interruzione anziché un semplice riavvio dai pesi.

## 5. Lettura delle curve di addestramento \{#5-阅读训练曲线}

![Curve di addestramento ACT 50k](@site/docs/practices/vla/act/figs/act_50k_training_curves.webp)

Questa esecuzione mostra diverse fasi nette:

- Primi 1.000 passi: la loss KL e la loss totale scendono rapidamente, e la L1 cala da circa 0.96 a 0.32;
- 10.000 passi: L1 intorno a 0.135; si ottiene già il primo checkpoint riprendibile;
- 20.000 passi: L1 intorno a 0.095;
- 30.000 passi: L1 intorno a 0.080;
- 50.000 passi: L1 intorno a 0.063, con un miglioramento ancora netto rispetto a 30k.

La norma del gradiente nel grafico è il valore prima del clipping. Lo script limita per default il gradiente di aggiornamento a 10.0, perciò picchi iniziali ben superiori a 10 non significano che l'ottimizzatore abbia applicato passi di quell'ampiezza.

Nelle fasi avanzate la loss totale può oscillare leggermente a causa del riequilibrio del termine KL: non scegliere mai il modello guardando solo la loss totale. Il verdetto definitivo spetta sempre al rollout nell'ambiente.

## 6. Ripresa da checkpoint interrotto \{#6-中途断点续训}

Se l'addestramento viene interrotto, è possibile riprendere dall'ultimo checkpoint:

```bash
uv run python -u train_act.py \
  --steps 50000 \
  --batch-size 8 \
  --num-workers 4 \
  --device cuda \
  --amp \
  --max-hours 1 \
  --log-every 100 \
  --plot-every 1000 \
  --save-every 10000 \
  --resume-from outputs/act_aloha_transfer_50k/checkpoints/last \
  --output-dir outputs/act_aloha_transfer_50k \
  2>&1 | tee -a outputs/act_aloha_transfer_50k/train.log
```

`--steps` indica il totale complessivo dopo la ripresa, non i passi aggiuntivi; `--max-hours` è il limite di tempo reale consentito per questo singolo avvio.

## 7. Valutazione intermedia in MuJoCo \{#7-mujoco-中间评估}

Puoi valutare i checkpoint intermedi a 10k, 30k o 50k. Esegui prima 1 episodio per verificare la pipeline di rendering:

```bash
MUJOCO_GL=egl uv run lerobot-eval \
  --policy.path=outputs/act_aloha_transfer_50k/checkpoints/step_050000 \
  --env.type=aloha \
  --env.task=AlohaTransferCube-v0 \
  --eval.n_episodes=1 \
  --eval.batch_size=1 \
  --output_dir=outputs/eval_act_50k_smoke
```

Per il risultato formale usa 20 episodi:

```bash
MUJOCO_GL=egl uv run lerobot-eval \
  --policy.path=outputs/act_aloha_transfer_50k/checkpoints/step_050000 \
  --env.type=aloha \
  --env.task=AlohaTransferCube-v0 \
  --eval.n_episodes=20 \
  --eval.batch_size=1 \
  --output_dir=outputs/eval_act_50k_20ep
```

Riepilogo misurato localmente:

```text
avg_sum_reward: 161.6
avg_max_reward: 2.8
pc_success:     50.0
n_episodes:     20
```

Un reward di 4 indica il completamento dell'intera sequenza: presa con il braccio destro, sollevamento e passaggio al braccio sinistro. I video di valutazione vengono salvati in:

```text
outputs/eval_act_50k_20ep/videos/aloha_0/
```

:::note[Problema di valutazione parallela in LeRobot 0.6.1]

In questo ambiente sperimentale, quando `--eval.batch_size` è maggiore di 1, i worker asincroni possono fallire con `Namespace gym_aloha not found` perché non registrano automaticamente `gym_aloha`. La valutazione sequenziale con `--eval.batch_size=1` funziona in modo stabile e completa 20 episodi in circa 1 minuto.
:::

## 8. Convertire un MP4 riuscito in GIF \{#8-把成功-mp4-转成-gif}

Individua prima un episodio riuscito da `successes` e `video_paths` in `eval_info.json`, quindi usa FFmpeg:

```bash
ffmpeg -y \
  -i outputs/eval_act_50k_20ep/videos/aloha_0/eval_episode_6.mp4 \
  -filter_complex \
  "[0:v]fps=12,scale=480:-1:flags=lanczos,split[s0][s1];\
[s0]palettegen=max_colors=128[p];\
[s1][p]paletteuse=dither=sierra2_4a" \
  -loop 0 act_50k_success.gif
```

Questo passaggio riduce il video da 8 secondi a 50Hz portandolo a 12fps, ridimensiona la larghezza a 480px e genera una palette a 128 colori. La GIF risultante pesa circa 1,3 MB ed è adatta all'inserimento nella documentazione; conviene comunque conservare anche l'MP4 originale, che ha qualità migliore e dimensioni inferiori.

## 9. Domande frequenti \{#9-常见问题}

### Richiesta Hugging Face fallita per mancanza di `socksio` \{#hugging-face-请求提示缺少-socksio}

Questo progetto dichiara esplicitamente la dipendenza `httpx[socks]`. È sufficiente risincronizzare l'ambiente:

```bash
uv sync --frozen
```

### Nessun display server, MuJoCo non si avvia \{#无显示服务器mujoco-无法启动}

Su server Linux utilizza EGL:

```bash
export MUJOCO_GL=egl
```

### La loss di addestramento è molto bassa ma la singola valutazione fallisce \{#训练-loss-很低但单次评估失败}

È un comportamento normale. La loss di addestramento del behavior cloning misura l'aderenza alle azioni sulla distribuzione delle dimostrazioni, mentre il rollout accumula errori a ciclo chiuso. Non scegliere ripetutamente un seed fortunato come risultato: riporta il tasso di successo su più episodi con configurazione fissa.

### È obbligatorio addestrare fino a 100k? \{#是否必须训练到-100k}

No. Su questa macchina 50k raggiungono già il 50% di successo su 20 episodi, valore sufficiente come tutorial completo e baseline. Se proseguire o meno l'addestramento va deciso in base ai rollout intermedi, non inseguendo meccanicamente un numero prefissato di passi. Se il compito richiede un tasso di successo più alto, puoi continuare da 50k fino a 75k o 100k e confrontare i checkpoint sugli stessi 20 episodi di valutazione.

## Riepilogo \{#小结}

La conclusione più importante di questo esperimento non è «di quanto è scesa la loss», bensì aver chiuso l'intero anello ingegneristico:

```text
Dati di dimostrazione → Addestramento ACT → CSV/curve → Checkpoint riprendibile
                     → Valutazione multi-episodio MuJoCo → Tasso di successo + MP4/GIF
```

Il checkpoint a 50k dimostra già in modo stabile presa del cubo, sollevamento e passaggio bimanuale, ma il 50% di successo mette altrettanto chiaramente in luce il problema del *distribution shift* nel behavior cloning. Il passo successivo può confrontare *temporal ensembling*, più dati dimostrativi, diversi `chunk_size` oppure l'introduzione di un ciclo dati con correzione online.
