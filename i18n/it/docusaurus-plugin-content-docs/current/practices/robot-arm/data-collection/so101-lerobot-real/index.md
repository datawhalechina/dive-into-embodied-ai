---
sidebar_position: 6
title: Tutorial hardware SO-101 + LeRobot
displayed_sidebar: practicesSo101CourseSidebar
---

# Tutorial hardware SO-101 + LeRobot

Questo manuale condensa il flusso di messa in servizio su robot reale di [Hugging Face LeRobot](https://github.com/huggingface/lerobot) e del braccio robotico open source da banco a basso costo **SO-101** ([TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100)) in una guida operativa ingegneristica in 8 sezioni **eseguibile, verificabile e priva di metriche inventate**: copre la sicurezza hardware e la prevenzione errori sui rapporti di riduzione misti, la configurazione persistente delle porte seriali tramite `udev` e l'inizializzazione dei servomotori, la calibrazione dei bracci leader-follower, il fissaggio dell'esposizione delle telecamere multi-vista e la temporizzazione software, la registrazione del dataset con controllo qualità in cinque passi, la diagnostica delle protezioni STS3215 e dei guasti di comunicazione, nonché lo script di pre-verifica e il modello di collaudo su robot reale per ACT / SmolVLA.

:::note[Criteri di evidenza e confini di verifica]
Questo manuale distingue rigorosamente tre categorie di informazioni; è vietato mescolarle o inventare dati:

1. **Specifiche ufficiali e interfacce pubbliche**: la configurazione degli ID articolari `1–6` e dei rapporti di riduzione misti di SO-101, i registri pubblici della tabella di memoria Feetech `STS3215` (`6` / `13` / `19` / `40` / `55`) e i comandi CLI `lerobot-*` sono allineati con la [documentazione Hugging Face LeRobot SO-101](https://huggingface.co/docs/lerobot/so101), [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) e [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture). Lotti firmware diversi e versioni successive di `lerobot` possono differire nei dettagli dei sottoparametri: prima dell'esecuzione verificare sempre il manuale del produttore e `<command> --help` nell'ambiente locale.
2. **Stime teoriche e riferimenti incrociati**: il bitrate `YUYV` su USB 2.0 nella sezione 4 è una **banda teorica non compressa** calcolata direttamente da risoluzione e profondità di bit, non una misura di throughput su uno specifico host; l'intuizione sugli intervalli di confidenza di Wilson nella sezione 7 riprende [Data flywheel embodied e benchmark di valutazione §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging).
3. **Voci lasciate vuote perché non eseguite su robot reale**: l'ambiente di redazione non è collegato a un braccio fisico SO-101, a telecamere USB né a nodi di addestramento GPU, pertanto il documento **non contiene alcun tasso di successo su robot reale, FPS di inferenza end-to-end, curva termica o numero di convergenza inventato**; le colonne di registrazione e collaudo nelle sezioni 3 e 7 sono lasciate intenzionalmente vuote (`____`) per la compilazione sul campo.
:::

```mermaid
flowchart TB
    subgraph R1["Messa in servizio e raccolta dati (§1–§5)"]
        direction LR
        S1["1. Sicurezza alimentazione e montaggio · Isolamento 7.4V/12V"] --> S2["2. Seriale e udev · ID 1-6 / 1 Mbps"]
        S2 --> S3["3. Calibrazione leader-follower · Test a vuoto a zero"]
        S3 --> S4["4. Blocco V4L2 camere · Temporizzazione software"]
        S4 --> S5["5. Registrazione dataset · QA in 5 passi e replay"]
    end
    subgraph R2["Diagnostica, politiche e riferimenti (§6–§8)"]
        direction LR
        S6["6. Diagnostica guasti · Sovratemp. / Sovraccarico / Drop"] --> S71["7.1 Pre-verifica sola lettura · Tensori e scale"]
        S71 --> S72["7.2 ACT / SmolVLA · Smoke test e fine-tuning"]
        S72 --> S73["7.3 Tabella collaudo reale · k/n e contatori sicurezza"]
        S73 --> S8["8. Collegamenti bidirezionali e riferimenti"]
    end
    R1 --> R2
```

---

## 1. Specifiche hardware, montaggio e linee rosse di sicurezza elettrica \{#hardware-and-safety}

### 1.1 ID articolari SO-101, rapporti di riduzione misti e verifica del kit \{#so101-joint-table}

Sul braccio **leader**, SO-101 adotta **rapporti di riduzione misti**: rapporti elevati per contrastare il peso proprio nel sollevamento della spalla ed evitare il cedimento al rilascio della mano, e rapporti più bassi su polso e pinza per mantenere fluido il trascinamento manuale; sul braccio **follower**, invece, tutti i giunti utilizzano il rapporto elevato `1:345` per garantire coppia di presa e capacità di carico adeguate. Un kit completo (1 leader + 1 follower) impiega complessivamente **`7× 1:345` + `2× 1:191` + `3× 1:147`**, per un totale di 12 servomotori seriali su bus `Feetech STS3215` (encoder magnetico a 12 bit, `4096 step/rev ≈ 0.088°`).

| ID servomotore | Funzione del giunto | Braccio Leader (**solo `7.4 V`**) | Braccio Follower (`7.4 V` standard / `12 V` alta coppia) | Razionale ingegneristico |
| :---: | :--- | :---: | :---: | :--- |
| **1** | Rotazione orizzontale spalla (Shoulder Pan) | `STS3215-C044` (`1:191`) | `STS3215-C001` (`7.4 V`) o `C018`/`C047` (`12 V`), tutti `1:345` | Compromesso tra fluidità di rotazione e tenuta |
| **2** | Sollevamento spalla (Shoulder Lift) | **`STS3215-C001`** (`1:345`) | `STS3215-C001` o `C018`/`C047` (`1:345`) | Sostiene il peso del braccio leader evitando il collasso a vuoto |
| **3** | Flessione gomito (Elbow Flex) | `STS3215-C044` (`1:191`) | `STS3215-C001` o `C018`/`C047` (`1:345`) | Bilancia gravità e resistenza al trascinamento manuale |
| **4** | Beccheggio polso (Wrist Flex) | `STS3215-C046` (`1:147`) | `STS3215-C001` o `C018`/`C047` (`1:345`) | Bassa resistenza all'estremità e risposta rapida |
| **5** | Rollio polso (Wrist Roll) | `STS3215-C046` (`1:147`) | `STS3215-C001` o `C018`/`C047` (`1:345`) | Bassa resistenza all'estremità e risposta rapida |
| **6** | Apertura/chiusura pinza (Gripper) | `STS3215-C046` (`1:147`) | `STS3215-C001` o `C018`/`C047` (`1:345`) | Sensazione leggera a grilletto e risposta pronta |

I cataloghi di distributori diversi riportano criteri differenti per la coppia di stallo nominale di `C044`, `C001` e `C018`/`C047` (si veda [Attuatori, teleoperazione e selezione dei bus §1.1](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#actuator-taxonomy)): **non estrapolare linearmente la coppia continua dal solo rapporto di riduzione**; per i limiti reali di carico fare sempre riferimento al datasheet del lotto ricevuto e alle prove termiche sul banco.

:::danger[Linee rosse prioritarie di sicurezza elettrica e meccanica]
- **Vietato collegare `12 V` su unità `7.4 V`**: se si utilizza un braccio follower ad alta coppia a `12 V` (`C018` / `C047`), è **severamente vietato** collegare l'alimentatore `12 V` alla scheda driver del braccio leader alimentata solo a `7.4 V` (`C044` / `C001` / `C046`), pena la distruzione istantanea di scheda e servomotori. Applicare **guaine termorestringenti o etichette di colore diverso** per prevenire errori fisici di cablaggio e verificare con un multimetro la tensione a vuoto prima di ogni cambio cavo o accensione.
- **Fissaggio meccanico e inviluppo di lavoro**: le basi di leader e follower devono essere bloccate saldamente al tavolo tramite morsetti a C o piastre pesanti; durante la prima accensione e i test di replay liberare l'inviluppo di lavoro da persone e oggetti fragili, tenendo la ciabatta o l'interruttore fisico a portata immediata di una mano dell'operatore.
- **Consultare prima l'architettura di sicurezza fisica**: per bracci a carico maggiore o spazi condivisi uomo-robot leggere anche [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees).
:::

### 1.2 Configurazione dell'host e installazione di LeRobot (estensione Feetech) \{#install-lerobot}

Si consiglia **Ubuntu 22.04 + Python 3.10+** con un ambiente virtuale isolato, per evitare di contaminare il Python di sistema o interferire con altri ambienti di simulazione del repository:

```bash
# 1. Creare e attivare un ambiente virtuale dedicato
python3 -m venv .venv-so101
source .venv-so101/bin/activate
pip install --upgrade pip

# 2. Installare LeRobot con i driver per servomotori Feetech
pip install 'lerobot[feetech]'

# 3. Registrare la versione installata e verificare i sottocomandi e i flag reali
python3 -c "import lerobot; print(lerobot.__version__)"
lerobot-find-port --help
lerobot-setup-motors --help
lerobot-calibrate --help
```

:::tip[Disciplina sul blocco delle versioni]
`lerobot` evolve rapidamente: versioni minori differenti presentano differenze nei nomi dei flag CLI (ad esempio la directory radice del dataset locale o il formato JSON delle telecamere) e nel layout del dataset (`v2.1` vs `v3.0`). Una volta completato con successo il primo giro su robot reale, il laboratorio dovrebbe eseguire subito `pip freeze > requirements-so101.lock.txt` o fissare il commit Git, **senza aggiornare la versione tra raccolta dati e addestramento in assenza di test di regressione**. Come riferimento nel sito, [Addestramento alla manipolazione bimanuale con ACT](/docs/practices/vla/act) (attualmente in cinese) blocca `lerobot[aloha,training]==0.6.1`: mantenere separato tale ambiente da quello con l'estensione `[feetech]` richiesta da SO-101.
:::

---

## 2. Mappatura delle porte seriali, permessi persistenti e inizializzazione dei servomotori \{#serial-ports-and-udev}

### 2.1 Identificazione delle porte e configurazione del gruppo `dialout` \{#find-port-and-permissions}

Su Linux gli adattatori USB-seriale compaiono di norma come `/dev/ttyACM*` (controllori CDC-ACM comuni) oppure `/dev/ttyUSB*` (chip CH340/FTDI); su macOS compaiono come `/dev/tty.usbmodem*`. Dopo aver collegato i cavi USB dati (verificando che non siano cavi di sola ricarica), individuare le porte di leader e follower con il metodo differenziale di scollegamento tramite lo strumento ufficiale:

```bash
# Avviare, scollegare il cavo USB del braccio indicato e premere Invio per identificare la porta
lerobot-find-port
```

Se l'apertura della porta restituisce `Permission denied`, aggiungere l'utente corrente al gruppo `dialout` e **riavviare la sessione di terminale** (non usare `sudo chmod 777 /dev/ttyACM0` come soluzione permanente):

```bash
sudo usermod -aG dialout "$USER"
# Verificare dopo aver rieffettuato il login (oppure temporaneamente nella shell corrente con newgrp dialout)
groups "$USER"
```

### 2.2 Collegamenti `/dev/serial/by-id/` e regole `udev` per fissare leader e follower \{#udev-rules}

`/dev/ttyACM0` e `/dev/ttyACM1` possono scambiarsi in base all'ordine di inserimento o al riavvio dell'host: **se le porte di leader e follower si invertono, i file di calibrazione e i comandi di teleoperazione vengono inviati al braccio sbagliato**. È quindi buona norma ispezionare prima i collegamenti stabili in `/dev/serial/by-id/`, poi fissare con `udev` gli alias dedicati `/dev/so101_leader` e `/dev/so101_follower`:

```bash
# 1. Ispezionare i collegamenti simbolici stabili forniti dal sistema
ls -l /dev/serial/by-id/

# 2. Interrogare gli attributi USB della porta target (sostituire ttyACM0 con il dispositivo reale)
udevadm info -a -n /dev/ttyACM0 | grep -E 'ATTRS\{idVendor\}|ATTRS\{idProduct\}|ATTRS\{serial\}' | head -n 12
```

Se le due schede adattatrici possiedono un numero di serie `serial` **distinto**, creare `/etc/udev/rules.d/99-so101.rules` (i segnaposto vanno sostituiti con i valori reali rilevati sopra):

```text
# /etc/udev/rules.d/99-so101.rules (sostituire con idVendor / idProduct / serial reali)
SUBSYSTEM=="tty", ATTRS{idVendor}=="<LEADER_VID>", ATTRS{idProduct}=="<LEADER_PID>", ATTRS{serial}=="<LEADER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_leader"
SUBSYSTEM=="tty", ATTRS{idVendor}=="<FOLLOWER_VID>", ATTRS{idProduct}=="<FOLLOWER_PID>", ATTRS{serial}=="<FOLLOWER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_follower"
```

```bash
sudo udevadm control --reload-rules
sudo udevadm trigger
ls -l /dev/so101_leader /dev/so101_follower
```

:::note[Se le due schede hanno lo stesso seriale o usano chip FTDI]
- Se `ATTRS{serial}` risulta vuoto o identico sulle due schede economiche, vincolare `KERNELS=="..."` (percorso fisico della porta USB sulla scheda madre) insieme a etichette fisiche sulle porte; prima di spostare i cavi su altre porte USB aggiornare la regola.
- Se il driver kernel dell'adattatore è `ftdi_sio` (anziché `cdc_acm` o `ch341`), il valore predefinito di Linux `latency_timer = 16 ms` accorpa i pacchetti brevi provocando un tremolio a gradini intorno a `~60 Hz` (vedi [Attuatori, teleoperazione e selezione dei bus §4](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety)). Controllare con `cat /sys/bus/usb-serial/devices/ttyUSB0/latency_timer` e, se necessario, impostarlo a `1` tramite regola `udev` o script di avvio.
:::

### 2.3 Configurazione sequenziale di ID 1–6 e baud rate predefinito con `lerobot-setup-motors` \{#setup-motors}

I servomotori `STS3215` nuovi escono di fabbrica tipicamente con **ID predefinito `1`**. Prima dell'assemblaggio completo (o scollegando il daisy-chain), **collegare alla scheda driver una sola unità alla volta**, per evitare che più servomotori con lo stesso ID rispondano simultaneamente sul bus half-duplex provocando collisioni e fallimenti in scrittura:

```bash
# Configurare uno alla volta i servomotori follower (lo strumento guida in sequenza dal giunto 6 -> 1)
lerobot-setup-motors \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower

# Configurare uno alla volta i servomotori leader (verificare l'alimentazione a 7.4 V!)
lerobot-setup-motors \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader
```

**Vincoli chiave sui registri EEPROM di basso livello STS3215** (da verificare sempre quando si modifica la configurazione con tool del produttore o script personalizzati):

| Indirizzo decimale (esadecimale) | Nome registro | Area | Valore predefinito e semantica |
| :---: | :--- | :---: | :--- |
| **`6`** (`0x06`) | `Baud Rate` | EEPROM | Predefinito **`0` = `1,000,000 bps`** (`1 Mbps`; `1`=`500 kbps`, `2`=`250 kbps`, `4`=`115.2 kbps`, ecc.; LeRobot richiede `1 Mbps` uniforme sull'intero bus) |
| **`40`** (`0x28`) | `Torque Enable` | RAM | `0` = disattivazione coppia (rotazione manuale libera), `1` = coppia attiva; **disattivare sempre la coppia (`0`) prima di scrivere in EEPROM** |
| **`55`** (`0x37`) | `Lock` | EEPROM | `0` = sbloccato (scrittura non volatile in EEPROM consentita), `1` = protetto da scrittura (predefinito `1`); ripristinare `1` dopo aver impostato ID / baud rate |

---

## 3. Calibrazione leader-follower e collaudo a vuoto a zero \{#leader-follower-calibration}

### 3.1 Esecuzione di `lerobot-calibrate` e fissazione di `--robot.id` / `--teleop.id` \{#run-calibrate}

La calibrazione mappa i conteggi grezzi dell'encoder a 12 bit verso zero articolari fisicamente coerenti, limiti minimi/massimi di corsa e polarità di rotazione. **Assegnare a ogni braccio fisico un identificativo stringa permanente**, altrimenti teleoperazione, registrazione e replay successivi non troveranno il corrispondente file di calibrazione:

```bash
# Calibrare il braccio follower (verificare prima l'abbinamento alimentazione 7.4 V / 12 V)
lerobot-calibrate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01

# Calibrare il braccio leader (solo 7.4 V)
lerobot-calibrate \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

La procedura interattiva si articola in due fasi: portare delicatamente tutti i giunti nella **posa meccanica centrale** indicata dalla guida ufficiale ([documentazione LeRobot SO-101](https://huggingface.co/docs/lerobot/so101)) e confermare, quindi percorrere lentamente l'intera escursione minima e massima di ciascun asse senza forzare contro i finecorsa rigidi e salvare dopo aver verificato l'assenza di impuntamenti.

**Percorso dei JSON di calibrazione e gestione delle versioni**: per impostazione predefinita i file vengono salvati in `~/.cache/huggingface/lerobot/calibration/` (tipicamente organizzati in `robots/so101_follower/<robot.id>.json` e `teleoperators/so101_leader/<teleop.id>.json`; verificare il sottopercorso esatto dall'output della CLI locale). Eseguire il backup dei JSON di calibrazione insieme al registro firmware/assemblaggio: **ogni volta che si smonta o sostituisce un squadretta/servomotore è obbligatorio ricalibrare**, ed è vietato riutilizzare file JSON tra bracci diversi.

### 3.2 Verifica a bassa velocità e a vuoto con `lerobot-teleoperate` \{#teleop-check}

Al primo accoppiamento leader-follower, **portare il follower in una posa sospesa sicura con inviluppo sgombero** e operare in due persone (una muove lentamente il braccio leader, l'altra presidia l'interruttore fisico di taglio alimentazione):

```bash
lerobot-teleoperate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

Se nell'ambiente sono installate le dipendenze di visualizzazione, è possibile aggiungere `--display_data=true` (verificare con `--help` il backend supportato, es. Rerun/Foxglove) per osservare in sincrono le curve degli stati articolari. Verificare in sequenza: inseguimento a piccoli angoli asse per asse → apertura/chiusura completa della pinza → ritorno alla posa di zero → assenza di ronzii ad alta frequenza da fermo.

### 3.3 Tabella di firma per calibrazione e teleoperazione (da compilare sul campo) \{#calibration-signoff}

> **Regola d'uso**: i campi `____` vanno compilati esclusivamente con misure reali eseguite in laboratorio; **è vietato precompilare "Pass" prima della prova**.

| Voce di verifica | Misura / registrazione sul campo | Esito (compilare sul campo) |
| :--- | :--- | :---: |
| Tensione a vuoto bus braccio leader (target `7.4 V`) | `____ V` | `____` |
| Tensione a vuoto bus braccio follower (`7.4 V` std o `12 V` alta coppia) | `____ V` | `____` |
| Verifica alias `udev` (`/dev/so101_leader`, `/dev/so101_follower`) | `____` | `____` |
| ID di calibrazione e percorso JSON (`~/.cache/huggingface/lerobot/calibration/...`) | `____` | `____` |
| Polarità, corsa completa senza interferenze e ritorno a zero per giunti 1–6 | `____` | `____` |
| Mantenimento statico sospeso per 30 s senza tremolii / surriscaldamenti / timeout | `____` | `____` |
| Arresto d'emergenza / interruttore fisico raggiungibile con una mano e funzionale | `____` | `____` |
| Data di firma / Operatore / Responsabile sicurezza | `____ / ____ / ____` | `____` |

---

## 4. Configurazione multi-camera, parametri V4L2 fissi e temporizzazione software \{#camera-sync}

### 4.1 Enumerazione delle telecamere e percorso stabile `/dev/v4l/by-id/` \{#find-cameras}

Le politiche di imitation learning e VLA sono estremamente sensibili a **spostamenti di inquadratura e fluttuazioni automatiche dell'ottica**. Si raccomandano almeno **1 telecamera globale in terza persona** (es. `front`) + **1 telecamera sul polso in prima persona** (`wrist`). Enumerare prima i dispositivi OpenCV disponibili con LeRobot, poi rilevare i collegamenti simbolici stabili:

```bash
# Scansione delle telecamere OpenCV disponibili (genera istantanee e indici)
lerobot-find-cameras opencv

# Verifica dei collegamenti simbolici V4L2 stabili al riavvio
ls -l /dev/v4l/by-id/
```

Impostare `index_or_path` preferibilmente sul percorso stabile `/dev/v4l/by-id/...` (verificando prima con `lerobot-record --help` se la versione installata accetta percorsi stringa o solo indici interi; se accetta solo interi, ricontrollare `v4l2-ctl --list-devices` prima di ogni sessione).

### 4.2 Blocco di esposizione, bilanciamento del bianco e messa a fuoco con `v4l2-ctl` \{#v4l2-lock}

Auto-esposizione, auto-bilanciamento del bianco e autofocus alterano **in tempo reale luminosità e temperatura colore dell'intera immagine** quando il braccio attraversa riflessi o proietta ombre sul tavolo, inducendo la politica a confondere variazioni d'ombra con spostamenti degli oggetti. Prima di fissare i controlli con `v4l2-ctl`, **verificare i nomi e gli intervalli esatti supportati dalla specifica telecamera**:

```bash
# 1. Elencare controlli e valori ammessi (sostituire videoX con il dispositivo reale)
v4l2-ctl -d /dev/videoX --list-ctrls

# 2. Esempio: disabilitare auto-esposizione / bilanciamento bianco / autofocus e fissare i valori
# Nota: i nomi e i codici (es. auto_exposure=1 o 3) variano tra camere UVC; attenersi a --list-ctrls!
v4l2-ctl -d /dev/videoX \
  --set-ctrl=auto_exposure=1 \
  --set-ctrl=exposure_time_absolute=<EXPOSURE_VAL> \
  --set-ctrl=white_balance_automatic=0 \
  --set-ctrl=white_balance_temperature=<WB_TEMP_K> \
  --set-ctrl=focus_automatic_continuous=0 \
  --set-ctrl=focus_absolute=<FOCUS_VAL>
```

Rieseguire lo script di blocco dopo ogni riavvio o ricollegamento USB (molte camere UVC tornano in modalità automatica allo spegnimento) e mantenere stabili illuminazione e posizione delle staffe durante tutta la campagna.

### 4.3 Prevenzione della contesa di banda `YUYV` su hub USB 2.0 \{#usb-bandwidth}

Collegando più telecamere allo stesso hub USB 2.0 o allo stesso root controller condiviso, gli **stream `YUYV` non compressi saturano rapidamente la banda isocrona**, manifestandosi con errori all'apertura della seconda camera, fallimento di `VIDIOC_STREAMON`, fotogrammi bloccati o dimezzamento del frame rate effettivo. Stimando il bitrate teorico non compresso (`2 Byte` per pixel, al netto dell'overhead di protocollo e non misurato su specifico host):

- 1 stream `640×480 @ 30 fps` `YUYV` ≈ $640 \times 480 \times 2 \times 30 \times 8\text{ bps} \approx 147.5\text{ Mbps}$;
- 2 stream concorrenti ≈ **$294.9\text{ Mbps}$**, già prossimo al limite pratico di schedulazione isocrona di un singolo bus USB 2.0 (nominale `480 Mbps`);
- 3 stream concorrenti ≈ **$442.4\text{ Mbps}$**, con perdita di fotogrammi e contesa sul bus pressoché certe.

**Due contromisure immediate**:

1. **Passare al formato `MJPG`** (se il driver camera nella versione corrente di `lerobot` supporta `fourcc`, dopo aver verificato le modalità con `v4l2-ctl --list-formats-ext`), riducendo drasticamente la banda sul cavo USB a fronte di un modesto carico CPU di decodifica;
2. **Distribuire su root controller USB separati**: ispezionare l'albero dei bus con `lsusb -t` e separare camera globale, camera sul polso e adattatori seriali su diversi Root Hub della scheda madre (o su un controller host USB 3.x con canali indipendenti), **evitando di concentrare tutto su un singolo hub USB 2.0 passivo**.

### 4.4 Confine tra temporizzazione software e genlock hardware \{#software-sync-boundary}

**Il ciclo di acquisizione predefinito di LeRobot usa la temporizzazione software lato host** (software pacing + host timestamping), **non una sincronizzazione hardware genlock a trigger esterno**. Anche configurando `fps: 30` su tutte le telecamere e sul braccio, il momento effettivo di esposizione, i buffer UVC interni, il polling USB e il jitter di schedulazione Linux introducono scostamenti relativi da alcuni millisecondi a decine di millisecondi tra flussi video e stati articolari (senza misurazione sui dispositivi fisici non si assume alcun valore prefissato).

- Durante la raccolta mantenere movimenti **fluidi e continui evitando frustate ad alta velocità**, così da contenere la conversione del disallineamento temporale in errore spaziale;
- Per comprendere quantitativamente come deriva affine del clock, rimozione dei picchi di schedulazione e residuo temporale $\Delta t_{\text{res}}$ influenzino la coerenza 3D, si consiglia di abbinare il [Sandbox di sincronizzazione temporale sensori e verifica proiezione estrinseca](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) e [Odometria, timestamp e stima dello stato §2](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency).

---

## 5. Registrazione del dataset, controllo qualità in 5 passi e replay sicuro \{#dataset-recording-and-qa}

### 5.1 Registrazione di un dataset locale con `lerobot-record` \{#record-dataset}

Nel primo giro end-to-end conviene disabilitare il caricamento su Hub (`--dataset.push_to_hub=false`) e caricare solo dopo aver superato tutte le verifiche locali:

```bash
lerobot-record \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --robot.cameras="{ front: {type: opencv, index_or_path: /dev/v4l/by-id/<FRONT_CAM>, width: 640, height: 480, fps: 30}, wrist: {type: opencv, index_or_path: /dev/v4l/by-id/<WRIST_CAM>, width: 640, height: 480, fps: 30} }" \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01 \
  --display_data=true \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --dataset.single_task="Pick up the block and place it in the tray" \
  --dataset.num_episodes=20 \
  --dataset.push_to_hub=false
```

- **Scorciatoie da tastiera durante la registrazione** (con focus sul terminale o sulla finestra di visualizzazione):
  - **`→`** (freccia destra): termina in anticipo e **salva** l'episodio corrente, avviando il conto alla rovescia di reset;
  - **`←`** (freccia sinistra): **scarta** l'episodio corrente (es. presa mancata o collisione) per ripeterlo subito;
  - **`ESC`**: chiude in sicurezza l'intera sessione salvando su disco.
- **Nota**: flag relativi alla durata di episodio e reset (es. `--dataset.episode_time_s` / `--dataset.reset_time_s`) e campi del dizionario telecamere possono variare tra versioni di `lerobot`: verificare prima con `lerobot-record --help`.

### 5.2 Ispezione degli episodi con `lerobot-dataset-viz` \{#visualize-dataset}

```bash
# Ispezionare l'episodio 0 del dataset locale (rimuovere --mode local se caricato su Hub)
lerobot-dataset-viz \
  --repo-id <YOUR_NAME>/so101_pick_place_v1 \
  --mode local \
  --episode-index 0
```

Per dataset pubblici già caricati su Hugging Face Hub è possibile controllare fotogramma per fotogramma anche tramite lo strumento web ufficiale [LeRobot Dataset Visualizer Space](https://huggingface.co/spaces/lerobot/visualize_dataset).

### 5.3 Ordine di controllo strutturale in 5 passi e checklist QA eseguibile \{#five-step-qa}

Seguendo il principio top-down delle [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese) e di [Data flywheel embodied §2.1](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-three-layers), quando si apre un `LeRobotDataset` nuovo o appena registrato **eseguire i controlli nel seguente ordine in cinque passi** (nota: `v2.1` e `v3.0` differiscono nei template di sharding e nei file ausiliari come `meta/episodes.jsonl`; fa sempre fede `meta/info.json`):

```text
1. meta/info.json    -> verificare fps, total_episodes, chiavi e dimensioni di features, template data_path/video_path
2. meta/stats.json   -> verificare min/max, media e std di state/action (individuare assi bloccati a varianza zero o picchi anomali)
3. meta/tasks.jsonl  -> verificare univocita e correttezza ortografica tra task_index e testo dell'istruzione
4. data/*            -> ispezionare le tabelle Parquet: timestamp strettamente crescenti, frame_index continui, nessun NaN/Inf
5. videos/*          -> ispezionare gli MP4: orientamento inquadratura, nitidezza, esposizione stabile, assenza di frame neri o drop severi
```

**Checklist di controllo qualità prima dell'addestramento**:

- [ ] **Timestamp monotoni**: in ogni episodio `timestamp` cresce in modo strettamente monotono, senza salti indietro, duplicati né valori negativi; il passo `dt` tra frame adiacenti resta coerente con `1/fps` (escludendo blocchi di CPU o drop di frame).
- [ ] **`frame_index` continuo ed `episode_index` coerente**: in ogni episodio `frame_index` va senza interruzioni da `0` a `length - 1`, senza buchi dovuti a tagli manuali non reindicizzati.
- [ ] **Controllo frame neri / drop / occlusioni**: nessuna vista in `videos/*` presenta fotogrammi completamente neri, artefatti viola/verdi di decodifica, sfocatura grave o ingresso frequente dell'operatore nella vista globale.
- [ ] **Varianza zero e outlier**: `meta/stats.json` non mostra assi morti con `std == 0` inatteso (es. encoder pinza scollegato su valore costante) né salti oltre la corsa fisica.
- [ ] **Allineamento semantico tra comando obiettivo e stato misurato**: confermare che `action` registra gli **angoli target del leader** mentre `observation.state` registra gli **angoli misurati dagli encoder del follower**, con unità di misura e segno della pinza coerenti su tutto il lotto; **è vietato** mescolare versioni di calibrazione diverse o semantiche eterogenee (es. angoli assoluti vs incrementi di posa).
- [ ] **Separazione degli episodi riusciti/falliti e suddivisione per gruppi (anti-leakage)**: i set dimostrativi per solo imitation learning (SFT) devono escludere gli episodi falliti o incompleti; se si pianifica l'etichettatura dei vantaggi / apprendimento del valore (es. RECAP), i fallimenti vanno marcati esplicitamente con `is_success: false` e tenuti separati dalle statistiche SFT. **È vietato dividere training e validation campionando frame casuali** — occorre applicare una **suddivisione per gruppi (anti-leakage)** per istanza di oggetto, configurazione del tavolo, illuminazione o operatore, senza mai includere il set di test/validazione nel calcolo di `stats.json`.

### 5.4 Collaudo di replay sicuro a bassa velocità con `lerobot-replay` \{#replay-safety}

Prima di avviare qualsiasi addestramento, selezionare un episodio breve, fluido e già validato e riprodurlo sul robot reale per verificare che «**la traiettoria registrata sia riproducibile in modo ripetibile sul braccio follower**»:

```bash
lerobot-replay \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --dataset.episode=0
```

**Procedura di sicurezza per il replay**: sgomberare un raggio di circa `1 m` attorno al braccio rimuovendo gli oggetti fragili; verificare che la posa iniziale attuale del follower sia prossima al primo frame dell'episodio scelto (evitando un gradino brusco al passo 1); mantenere l'altra mano costantemente sull'interruttore fisico o arresto d'emergenza e osservare eventuali urti col tavolo, slittamenti o rumori anomali dei giunti. Per la sola verifica offline di leggibilità del file, usare invece lo script Python in sola lettura della sezione 7.

---

## 6. Tabella di diagnostica guasti hardware, bus e controllo \{#troubleshooting}

<div className="wide-table">

| Sintomo del guasto | Registro chiave / meccanismo sottostante | Cause frequenti | Azioni di verifica e ripristino |
| :--- | :--- | :--- | :--- |
| **Un giunto cede improvvisamente durante il movimento** (protezione da sovratemperatura) | Registro STS3215 **`13`** (`Max Temperature Limit`), predefinito **`70 °C`** | Il sollevamento spalla (ID `2`) sostiene a lungo un forte momento gravitazionale a sbalzo, scarsa dissipazione termica o rigidezza eccessiva con riscaldamento per perdite nel rame | Arrestare e togliere alimentazione per far raffreddare; verificare che su ID `2` non sia stato montato un servomotore a rapporto basso; accorciare le sessioni continue ed evitare posture statiche ad alto carico; **mai alzare alla cieca la soglia del registro `13`** |
| **Pinza o giunto si bloccano per qualche secondo poi rilasciano la coppia** (disattivazione coppia di protezione per sovraccarico/sovracorrente) | Registro STS3215 **`19`** (`Unload Condition`), predefinito **`44`** (`0x2C` = Bit 2 sovratemperatura + Bit 3 sovracorrente + Bit 5 sovraccarico) | Pinza che spinge contro un corpo rigido, collisione col tavolo/finecorsa o calo di tensione dell'alimentatore durante stallo prolungato (*indicazione comune nei firmware*: carico sostenuto oltre circa `80%` per circa `2 s` può attivare la disattivazione; verificare soglia e durata esatte nel manuale del lotto) | Rimuovere subito l'interferenza meccanica, controllare i limiti software di apertura pinza e la rigidezza dell'oggetto; verificare col multimetro eventuali cali del bus sotto carico multi-giunto; prima di riarmare portare il braccio in appoggio sicuro |
| **Perdita frame su bus half-duplex `1 Mbps`, timeout di lettura, errori saltuari** | Daisy-chain TTL half-duplex priva di arbitraggio hardware: un solo scambio domanda-risposta alla volta | Connettori allentati, ID duplicati sul bus, hub USB sottoalimentato, cavi di potenza accoppiati ai cavi segnale o `latency_timer = 16 ms` su FTDI | Scollegare e fare ping singolo su ciascun servomotore per isolare cablaggi o unità difettose; verificare ID univoci `1–6` e registro baud `6` = `0` (`1 Mbps`) su tutti; su `ftdi_sio` impostare `latency_timer` a `1` |
| **Vibrazione ad alta frequenza, ronzio o sovraelongazione all'arresto** | Guadagno di posizione eccessivo, ripple/cali di alimentazione o forte jitter del ciclo host | Corrente nominale dell'alimentatore insufficiente sotto movimenti simultanei, frequenza di controllo superiore al round-trip seriale reale, viti della squadretta allentate o tremolio della mano trasmesso dal leader | Ridurre la velocità di test e controllare il serraggio di tutte le viti di squadrette e link; verificare la corrente di picco dell'alimentatore; eliminare processi CPU pesanti o contesa USB con le camere; se necessario affinare i parametri di smorzamento/proporzionale di posizione secondo il manuale |
| **Direzione invertita in teleoperazione, asse immobile o deriva continua dello zero** | Mappatura JSON di calibrazione errata, slittamento meccanico della squadretta o cablaggio ID invertito | `--robot.id` / `--teleop.id` errati, mancata ricalibrazione dopo smontaggio squadretta, ordine ID invertito o disconnessione di un singolo servomotore | Verificare il JSON caricato in `~/.cache/huggingface/lerobot/calibration/`; controllare corrispondenza fisica tra giunti 1–6 e ID; rieseguire `lerobot-calibrate` e ripetere la prova sospesa |
| **Traiettoria di replay diversa dalla dimostrazione o forte bias nel trasferimento sim-to-real** | Divergenza di semantica di controllo, gioco degli ingranaggi e ritardo | Mescolanza tra angoli target del leader e angoli misurati del follower, gioco meccanico/cedimento gravitazionale a regime, ritardo di esposizione o sincronizzazione software, diversa tensione di alimentazione (curva coppia-velocità differente) | Verificare la coerenza di calibrazione e la distinzione target vs misurato (§5.3); contenere ampiezza e velocità dei movimenti; usare `lerobot-replay` per separare «scarsa ripetibilità hardware» da «errore di predizione della politica»; per diagnostica avanzata cross-layer vedi [Manuale pratico di debugging per politiche embodied](/docs/overview/embodied-debugging-playbook) |

</div>

---

## 7. Integrazione ACT / SmolVLA: script di pre-verifica dati, comandi di fine-tuning e tabella di collaudo \{#policy-validation-and-training}

### 7.1 Template di script Python in sola lettura per pre-verifica del dataset \{#dataset-preflight-script}

Prima di inviare il dataset all'addestramento GPU, eseguire il seguente **script di pre-verifica in sola lettura** (non modifica né carica alcun file) per controllare in un solo passaggio `meta/info.json`, la finestra temporale `delta_timestamps`, la finitezza (`NaN`/`Inf`), le shape dei tensori, la maschera di padding, le dimensioni di stato/azione e i canali a varianza zero:

```python
#!/usr/bin/env python3
"""Read-only preflight validator for a local LeRobotDataset before ACT / SmolVLA training.

Usage (inside the pinned lerobot environment):
  python preflight_so101.py --repo-id <YOUR_NAME>/so101_pick_place_v1 --root <LOCAL_DATASET_ROOT>
"""

import argparse
import json
import math
from pathlib import Path

import torch
from lerobot.datasets.lerobot_dataset import LeRobotDataset


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-id", required=True)
    parser.add_argument("--root", default=None, help="Local dataset directory (optional)")
    parser.add_argument("--sample-index", type=int, default=0, help="Frame index (0 tests boundary pad mask)")
    parser.add_argument("--horizon", type=int, default=16, help="Action chunk length to probe")
    args = parser.parse_args()

    # 1. Inspect meta/info.json first (do not hard-code dataset layout version)
    root_path = Path(args.root) if args.root else Path.home() / ".cache/huggingface/lerobot" / args.repo_id
    info_path = root_path / "meta" / "info.json"
    if not info_path.is_file():
        raise FileNotFoundError(f"Missing meta/info.json at {info_path}")
    info = json.loads(info_path.read_text(encoding="utf-8"))
    fps = float(info["fps"])
    features = info.get("features", {})
    print(f"[info] fps={fps}, total_episodes={info.get('total_episodes')}, total_frames={info.get('total_frames')}")
    print(f"[info] feature keys: {sorted(features.keys())}")
    if fps <= 0 or not math.isfinite(fps):
        raise ValueError(f"Invalid fps: {fps}")

    # 2. Build delta_timestamps aligned to info.json fps
    action_deltas = [i / fps for i in range(args.horizon)]
    delta_timestamps = {"action": action_deltas}
    if "observation.state" in features:
        delta_timestamps["observation.state"] = [0.0]

    ds = LeRobotDataset(args.repo_id, root=args.root, delta_timestamps=delta_timestamps)
    sample = ds[args.sample_index]

    # 3. Check NaN/Inf, tensor shapes, and padding masks
    for key, val in sample.items():
        if isinstance(val, torch.Tensor):
            if val.is_floating_point() and not torch.isfinite(val).all():
                raise ValueError(f"Non-finite (NaN/Inf) values detected in '{key}' at index {args.sample_index}")
            print(f"[sample] {key}: shape={tuple(val.shape)}, dtype={val.dtype}")
        else:
            print(f"[sample] {key}: {val!r}")

    if "action_is_pad" in sample:
        pad_mask = sample["action_is_pad"]
        if pad_mask.dtype != torch.bool:
            print(f"[warn] Expected bool mask for 'action_is_pad', got {pad_mask.dtype}")
        print(f"[mask] action_is_pad true_count={int(pad_mask.sum())}/{pad_mask.numel()}")
    else:
        print("[warn] 'action_is_pad' missing — verify boundary padding mask in your installed lerobot version")

    # 4. Check action/state dimension, range, and zero-variance channels over a bounded sample
    probe_n = min(len(ds), 512)
    if probe_n == 0:
        raise ValueError("Dataset contains 0 frames")
    for key in ("observation.state", "action"):
        if key not in features:
            continue
        expected_shape = tuple(features[key]["shape"])
        rows = [ds[i][key][0] if ds[i][key].ndim >= 2 else ds[i][key] for i in range(probe_n)]
        stacked = torch.stack([r.float() for r in rows], dim=0)
        if tuple(stacked.shape[1:]) != expected_shape:
            raise ValueError(f"Shape mismatch for '{key}': expected {expected_shape}, got {tuple(stacked.shape[1:])}")
        std = stacked.std(dim=0)
        zero_var_dims = (std == 0).nonzero(as_tuple=False).flatten().tolist()
        print(
            f"[stats/{key}] n={probe_n}, min={stacked.min(dim=0).values.tolist()}, "
            f"max={stacked.max(dim=0).values.tolist()}"
        )
        if zero_var_dims:
            print(f"[warn/{key}] zero-variance channels detected: {zero_var_dims}")

    print("[ok] Read-only preflight finished. Remember to mask padded steps in custom training losses.")


if __name__ == "__main__":
    main()
```

### 7.2 Template di comandi per fine-tuning ACT e SmolVLA \{#training-commands}

Superata la pre-verifica in sola lettura, eseguire prima un breve smoke test di pochissimi passi (es. `--steps=2`) per verificare caricamento dati, backpropagation e salvataggio dei checkpoint prima di lanciare il training completo. I flag sotto riportati seguono le convenzioni pubbliche di `lerobot-train`: **verificare sempre i flag esatti della propria versione bloccata con `lerobot-train --help`**:

```bash
# Percorso A: baseline per singolo compito di precisione — ACT (senza condizionamento linguistico, alta efficienza campionaria)
lerobot-train \
  --policy.type=act \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --output_dir=outputs/train/act_so101_v1 \
  --job_name=act_so101_v1 \
  --policy.device=cuda \
  --policy.push_to_hub=false

# Percorso B: VLA leggero condizionato sul linguaggio — fine-tuning di lerobot/smolvla_base
# Nota sulla direzione di --rename_map: {"chiave osservazione del tuo dataset": "chiave osservazione attesa dalla politica pre-addestrata"}
lerobot-train \
  --policy.type=smolvla \
  --policy.path=lerobot/smolvla_base \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --output_dir=outputs/train/smolvla_so101_v1 \
  --job_name=smolvla_so101_v1 \
  --policy.device=cuda \
  --batch_size=8 \
  --steps=20000 \
  --policy.scheduler_decay_steps=20000 \
  --policy.use_amp=false \
  --rename_map='{"observation.images.front": "observation.images.camera1", "observation.images.wrist": "observation.images.camera2"}' \
  --policy.push_to_hub=false
```

:::tip[Promemoria su `--rename_map` e iperparametri per fine-tuning breve]
- **Allineamento delle chiavi con `--rename_map`**: la configurazione pre-addestrata di `lerobot/smolvla_base` si aspetta nomi fissi per le viste (es. `observation.images.camera1`, `observation.images.camera2`, `observation.images.camera3`). Se il proprio dataset utilizza nomi come `front` / `wrist`, è **indispensabile** mappare le chiavi sorgente verso le chiavi attese tramite una stringa JSON valida in `--rename_map`; tale mappatura agisce solo sulle chiavi di osservazione (immagini/stato), non modifica `action`, e **deve rimanere identica anche in valutazione e inferenza su robot reale**.
- **Nota per GPU consumer da ~10 GB di VRAM**: riprendendo l'esperienza pratica del [Capitolo 7 di Quaddle: fine-tuning SmolVLA e accelerazione 8.2×](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese), con VRAM ridotta conviene diminuire prima `--batch_size` e impostare `--policy.scheduler_decay_steps` uguale a `--steps`; in alcune versioni di `lerobot` (es. `0.6.1`) l'attivazione di `bf16` AMP su `lerobot-train` può incontrare limiti di compatibilità con `GradScaler`, quindi in caso di errore mantenere `--policy.use_amp=false`.
- **Non trasferire su SO-101 metriche misurate altrove**: i consumi di VRAM e i tassi di successo in [Addestramento manipolazione bimanuale con ACT (CUDA)](/docs/practices/vla/act) (attualmente in cinese) e [Quaddle SmolVLA](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese) si riferiscono esclusivamente ai rispettivi compiti simulati e valgono solo come ordine di grandezza indicativo.
:::

### 7.3 Tabella vuota di collaudo su robot reale (vietato precompilare stime) \{#real-eval-template}

Secondo la disciplina statistica di [Data flywheel embodied §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging), su campioni piccoli una singola valutazione presenta forte varianza: con tasso reale $p = 0.5$ su $n = 20$ episodi, l'errore standard binomiale raggiunge `11.2` punti percentuali (intervallo di confidenza di Wilson al 95% circa $[29.9\%, 70.1\%]$). Fissare l'elenco delle pose iniziali e i seed, separare lo split `val` (selezione modello) da `test` (collaudo finale una tantum), e compilare la tabella seguente solo con i risultati reali misurati sul campo:

<div className="wide-table">

| Gruppo sperimentale (politica / versione dati) | Checkpoint / Git SHA | Camere e risoluzione / `fps` | Ruolo split (`val`/`test`) | Successi `k/n` | IC Wilson 95% | Interventi E-stop | Disattivazione sovratemperatura (reg `13`) | Disattivazione sovraccarico (reg `19`) | Uscite limite / collisioni | Scadenze età frame | Note (causa principale fallimenti e ambiente) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `<ACT baseline>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<SmolVLA fine-tune>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<Candidate + next data>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |

</div>

---

## 8. Collegamenti bidirezionali e riferimenti di prima mano \{#next-steps}

- **Data flywheel e percorso didattico principale** (collegamento bidirezionale):
  - [Data flywheel embodied e panoramica dei benchmark open source](/docs/practices/robot-arm/imitation-learning/placeholder) (formato a tre livelli `LeRobotDataset`, suddivisione per gruppi, modello YAML anti-leakage e checklist contro l'overfitting)
  - [Dispense del corso LeRobot in cinese](/docs/practices/robot-arm/data-collection/lerobot-course) (attualmente in cinese; introduzione concettuale alle Unità 0–2, cinematica e motivazione di `delta_timestamps`)
- **Selezione hardware, sicurezza fisica e bus di basso livello**:
  - [Attuatori, teleoperazione e selezione dei bus](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (rapporti di riduzione misti e isolamento tensioni SO-101, confronto ALOHA / GELLO / UMI / VR)
  - [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) (inviluppo collaborativo, arresto hardware STO/SS1 e FTA)
  - [Ecosistema hardware robotico open source](/docs/foundations/hardware/open-source-hardware-ecosystem) (upgrade dopo SO-101 verso ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite)
  - [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese)
- **Sincronizzazione temporale, framework di controllo e debugging**:
  - [Sandbox di sincronizzazione temporale sensori e verifica proiezione estrinseca](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [Odometria, timestamp e stima dello stato](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency)
  - [Controllo di bracci robotici con ROS 2](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [Laboratorio sandbox MCP per RUA su bracci robotici](/docs/practices/robot-arm/rua-mcp-sandbox)
  - [Manuale pratico di debugging per politiche embodied](/docs/overview/embodied-debugging-playbook)
- **Approfondimenti su imitation learning e politiche VLA**:
  - [VLA Capitolo 6: Architettura ACT e meccanismi chiave](/docs/foundations/vla/act_action_chunking) · [Addestramento manipolazione bimanuale con ACT (CUDA)](/docs/practices/vla/act) (attualmente in cinese) · [Addestramento manipolazione bimanuale con ACT (AMD ROCm)](/docs/practices/amd/vla-act) (attualmente in cinese)
  - [VLA Capitolo 13: Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [VLA Capitolo 14: Confronto tra VLA open-weights leggeri e modelli fondazionali umanoidi (percorso SmolVLA)](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla)
  - [Quaddle Capitolo 7: fine-tuning SmolVLA, accelerazione 8.2× e Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training) (attualmente in cinese)
- **Repository e fonti ufficiali di prima mano**:
  - [huggingface/lerobot](https://github.com/huggingface/lerobot) · [Documentazione ufficiale Hugging Face LeRobot SO-101](https://huggingface.co/docs/lerobot/so101)
  - [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) (distinta base BOM, parti stampate in 3D e guida di assemblaggio)
  - [lerobot/smolvla_base](https://huggingface.co/lerobot/smolvla_base) · [Articolo SmolVLA `arXiv:2506.01844`](https://arxiv.org/abs/2506.01844)
  - Specifiche pubbliche dei registri di memoria Feetech `STS3215` (per lotti di produzione e firmware specifici fare sempre riferimento al manuale fornito con l'unità o al datasheet ufficiale aggiornato)
