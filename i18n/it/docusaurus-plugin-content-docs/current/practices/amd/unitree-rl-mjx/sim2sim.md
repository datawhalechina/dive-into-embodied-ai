---
title: "3. Esportazione ONNX e Sim2Sim sullo stack ufficiale"
sidebar_position: 4
displayed_sidebar: practicesAmdSidebar
description: "Esportazione in ONNX della politica Go2 addestrata con MJX e caricamento nel ponte di simulazione ufficiale non modificato unitree_mujoco e nel controllore C++ per la validazione Sim2Sim in ciclo chiuso e la valutazione dell'errore di inseguimento."
---

# 3. Esportazione ONNX e Sim2Sim sullo stack ufficiale

L'addestramento avviene in MJX, ma la politica deve infine girare sullo stack ufficiale di deployment Unitree. Questo capitolo esporta il file `params.bin` addestrato nella [sezione precedente](./training) in formato ONNX, lo carica **senza alcuna modifica** nel ponte di simulazione ufficiale `unitree_mujoco` + controllore C++ Go2, attraversando la macchina a stati `Passive → FixStand → Velocity` ed eseguendo comandi di velocità.

## Passo 1: esportazione e installazione della politica \{#export-policy}

Eseguire da `codes/practices/amd/unitree-rl-mjx/`:

```bash
uv run python -m unitree_rl_mjx.export.install \
  --robot go2 \
  --params runs/go2-full/params.bin \
  --dest <directory checkout di unitree_rl_mjlab> \
  --version v1
```

:::tip[Riutilizzo diretto della politica pre-addestrata inclusa nel repository]
Non vuoi attendere ore di addestramento prima di provare? Il repository include già la politica pre-addestrata per lo stesso compito in `policies/go2/velocity/v0/` (ONNX + `deploy.yaml`). È sufficiente copiare l'intera directory `v0/` sotto `deploy/robots/go2/config/policy/velocity/` nella directory checkout upstream per saltare direttamente questo passaggio.
:::

Lo script di esportazione svolge automaticamente tre operazioni:

1. Integra la normalizzazione delle osservazioni direttamente nel grafo ONNX (nodi `Sub` / `Div`) e fissa `batch = 1` per allinearsi all'allocazione dei tensori del runtime ufficiale;
2. Genera la configurazione secondo il contratto ufficiale `deploy.yaml` (mappatura dei giunti, guadagni PD, ordine delle osservazioni e intervalli dei comandi sono tutti derivati dalle costanti di addestramento);
3. Esegue la verifica del contratto numerico — tra la politica JAX e quella ONNX su osservazioni rappresentative deve valere elemento per elemento `|Δ| < 1e-5`, altrimenti l'installazione viene rifiutata.

I file installati vengono scritti in `deploy/robots/go2/config/policy/velocity/v1/`; il controllore seleziona automaticamente in ordine lessicografico la versione più recente contenente `exported/`.

## Passo 2: compilazione dello stack C++ ufficiale \{#build-cpp-stack}

Richiede Linux (lo stack di deployment integra `onnxruntime-linux` e DDS). Le dipendenze includono: `eigen >= 3.4`, `yaml-cpp` (libreria statica), [`unitree_sdk2`](https://github.com/unitreerobotics/unitree_sdk2), `fmt`, `spdlog`, `glfw3`. Punti chiave:

- `unitree_sdk2` richiede `eigen` di sistema; per evitare di compilare gli esempi aggiungere `-DBUILD_EXAMPLES=OFF`.
- Se `spdlog` è compilato con `fmt` esterno, i target che lo collegano devono compilare con `-DSPDLOG_FMT_EXTERNAL`.

```bash
P=<prefisso di installazione dipendenze>
REPO=<directory checkout di unitree_rl_mjlab>

# Controllore Go2
cmake -S "$REPO/deploy/robots/go2" -B build/go2_controller \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$P" \
  -DCMAKE_CXX_FLAGS="-I$P/include -I$P/include/eigen3 -I$P/include/ddscxx -DSPDLOG_FMT_EXTERNAL" \
  -DCMAKE_EXE_LINKER_FLAGS="-L$P/lib -Wl,-rpath,$P/lib"
cmake --build build/go2_controller -j

# Ponte di simulazione MuJoCo (unitree_mujoco)
M="$REPO/simulate/mujoco/lib"
cmake -S "$REPO/simulate" -B build/unitree_mujoco \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$P" \
  -DCMAKE_CXX_FLAGS="-I$P/include -I$P/include/ddscxx -DSPDLOG_FMT_EXTERNAL" \
  -DCMAKE_EXE_LINKER_FLAGS="-L$P/lib -Wl,-rpath,$P/lib -Wl,-rpath,$M"
cmake --build build/unitree_mujoco -j
```

Entrambi gli eseguibili cercano la configurazione in base al **proprio percorso di esecuzione**:

- `unitree_mujoco` legge `config.yaml` dalla directory superiore (robot, file XML della scena, interfaccia di rete DDS, dispositivo joystick); impostare la scena su `go2`, usando preferibilmente percorsi assoluti.
- `go2_ctrl` legge `config.yaml` e l'albero delle politiche `config/` nella propria directory — è sufficiente creare un collegamento simbolico a `deploy/robots/go2/config` nella directory checkout.

## Passo 3: esecuzione in ciclo chiuso \{#closed-loop-run}

1. Avvia il ponte di simulazione (esecuzione diretta su host con schermo; su server headless utilizzare `Xvfb :99` + `DISPLAY=:99`).
2. Avvia il controllore: `./go2_ctrl -n lo` (DDS su loopback locale).
3. Comandi da gamepad: `LT + ↑` per entrare in `FixStand` (alzamento), `RT + A` per entrare in `Velocity` (presa in carico della politica), stick sinistro per traslazione, stick destro per rotazione, `LT + B` per tornare in `Passive`.

:::info[Test automatizzati senza gamepad fisico]
Il ponte di simulazione legge esclusivamente la struct Linux `js_event` da 8 byte dal dispositivo `joystick_device`, senza eseguire `ioctl`. È possibile creare una named pipe con `mkfifo /tmp/js0.fifo`, puntare `joystick_device` verso tale pipe e scrivere gli eventi da script per riprodurre automaticamente i test (layout Xbox: pulsanti `A=0`, `B=1`; assi `LT=2`, `RT=5`, asse verticale D-pad `7` con su negativo; stick sinistro `0/1`, stick destro `3/4`, intervallo `±32768`).
:::

## Riferimento misurato: confronto di inseguimento tra MJX e stack ufficiale \{#sim2sim-results}

Misure raccolte sullo stesso checkpoint di addestramento su entrambi i lati (media a regime dopo aver rimosso il transitorio dei primi 2 s):

| Segmento di comando | Comando | In MJX | Sim2Sim sullo stack ufficiale |
| :--- | :--- | :---: | :---: |
| Avanzamento | `vx = 1.0 m/s` | `0.93` | `0.85` |
| Passo laterale | `vy = 0.4 m/s` | `0.30` | `0.18` |
| Rotazione sul posto | `wz = 0.8 rad/s` | `0.81` | `0.41` |

- **L'avanzamento trasferisce bene**; passo laterale e rotazione si attenuano circa della metà nello stack ufficiale, principalmente per differenze tra simulatore e modello (la scena ufficiale usa il modello di collisione completo, parametri diversi del solutore e il percorso di esecuzione PD a 1 kHz).
- **Differenza semantica nota**: nell'ambiente di addestramento il comando di imbardata è generato da un servo di prua, mentre lo stack di deployment invia direttamente l'ingresso del joystick come comando `wz` — la rotazione continua a massima velocità si colloca ai margini della distribuzione di addestramento.

---

Passo precedente: [← 2. Addestramento politica di velocità Go2](./training) · Torna a: [Panoramica locomozione Go2](/docs/practices/amd/unitree-rl-mjx) · Approfondisci: [Prova Unitree Go2 nel laboratorio di simulazione online](/simulation)
