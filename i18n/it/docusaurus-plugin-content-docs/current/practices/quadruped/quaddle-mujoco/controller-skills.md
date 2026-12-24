---
title: "2. Andature e controller da 46 abilità: macchina a stati e contratto Skill"
sidebar_position: 3
displayed_sidebar: practicesQuaddleCourseSidebar
description: "Riproduci in MuJoCo e nel browser tutti i 46 comandi del controller Petoi Quaddle, le espressioni OLED, le macro da 48 passi e il contratto Skill unificato, in continuità con il PPO residuo del capitolo 5."
---

# 2. Andature e controller da 46 abilità: macchina a stati e contratto Skill

import QuaddleSimulator from '@site/src/components/QuaddleSimulator';

Dopo aver stabilito la postura eretta e la camminata di base nel capitolo 1, questo capitolo costruisce il **livello L1 di controllo classico e primitive Skill**. Seguendo la [guida ufficiale del controller Petoi Quaddle](https://guide.petoi.com/product/quaddle-under-construction/control-and-program/controller), portiamo **tutti i 46 comandi di movimento e postura**, i **colori ed espressioni OLED**, la **registrazione macro `Program` da 48 passi** e la **macchina a stati Q34B / Q37 / BM769** sullo stesso modello MuJoCo a catena chiusa non modificato (`models/scene.xml`), definendo il contratto discreto unificato (`forward / steer_L / steer_R / stop` più posture e recupero) usato da **VLA (capitoli 6–8)**, **Harness incarnato (capitoli 9–10)** e dal **ponte hardware OpenCat (capitolo 11)**.

Ogni controllore scrive esclusivamente i quattro bersagli di posizione dei servo entro `[-1.2, 1.2] rad`—senza forze esterne né scritture dello stato della base—e mantiene invariato il `gait.json` predefinito. Come nei capitoli precedenti, i test riguardano il modello simulato in condizioni nominali e perturbate e non certificano l'hardware reale non calibrato.

## Simulatore dal vivo: 46 comandi e gamepad Bluetooth \{#live-simulator}

<QuaddleSimulator defaultTab="pad" />

Dopo il caricamento, accanto ai controlli classici di camminata e arresto, il pannello Petoi offre quattro schede:

- **Pad e posture**: camminata a 8 direzioni e rotazione sul posto (`kwkF`/`kbkF`/`kwkL`/`kwkR`/`kbkL`/`kbkR`/`kvtL`/`kvtR`/`kup`), posture a pulsante singolo e recupero ad anello chiuso (`khi`/`krest`/`kpd`/`calib`/`krc`), più il pad 2D continuo per beccheggio/rollio (`body_pose`).
- **Andature e combo (26)**: combinazioni Fase 1 (strisciamento, trotto, laterale) e tutte le andature estese della Fase 2, danza ritmica (`kqDance`) e salita gradini (`kqStepHalf`/`kqStep`).
- **Acrobazie e OLED**: verticale anteriore (`khds`), postura bipede (`kqBiped`), impulsi dinamici (`kjumpSlide`/`kbf`/`kff`/`kflipRoll`) e controlli OLED `LT + stick destro` (7 colori, 4 espressioni, ascolto/parlato).
- **Gamepad e macro**: supporto nativo Web Gamepad API per controller Bluetooth/USB fisici (incluso lo scambio automatico `A↔B`/`X↔Y` per Q37 e `kup` di sicurezza alla disconnessione), oltre alla macro `Program` da 48 passi e al tasto `Copy`.

## Architettura ibrida e macchina a stati \{#architecture}

Per gestire 46 comportamenti distinti su un quadrupede sottoattuato con quattro servomotori e leveraggi passivi, l'architettura combina tre livelli:

| Livello | Modulo Python | Modulo WASM browser | Responsabilità |
| --- | --- | --- | --- |
| Semantica gamepad | `gamepad_mapper.py` | `web/gamepad.mjs` | Mappatura Q34B/Q37/BM769, isteresi 8/4 direzioni (0.50/0.30), combo con priorità al modificatore, soppressione `LT`, macro 48 passi, `Copy`, `kup` alla disconnessione |
| Motore parametrico | `controller_skills.py` + `reference/skills_phase2.json` | `web/skills.mjs` + `skills_phase2.json` | Controllo a 100 Hz solo sui giunti (`posture`, `body_pose`, `keyframe`, `gait` e `recovery` basato su IMU) con transizioni neutre e limiti di velocità del bersaglio |
| PPO residuo | `command_rl_env.py` (52D) e `stairs_rl_env.py` (44D) | `web/command_ppo.onnx` (94 KB, attivo a 100 Hz in `/simulation`) | Apprende residui entro `[-0.12, +0.12] rad` per transizioni multi-comando e salita gradini da 4 mm × 3 |

**Parità esatta tra addestramento e inferenza**: `Phase1SkillController` interroga la politica residua prima di avanzare la fase in `_compute_base_u()` e legge la velocità angolare locale con `mj_objectVelocity(..., flg_local=1)`, raggiungendo una parità bit-a-bit `max|Δqpos| = 0.00e+00`.

## Fase 1: 22 abilità principali e PPO residuo multi-comando \{#phase1}

La Fase 1 copre posture singole (`kup`, `calib`, `krest`, `khi`, `kpd`), posa corporea continua (`body_pose`), camminata a 8 direzioni, rotazione sul posto e combo di strisciamento/trotto/spostamento laterale (22 abilità di movimento). Il report completo è archiviato in `reports/phase1_controller_skills.json`.

![Panoramica fotogrammi delle abilità principali della Fase 1](@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-skills-grid.webp)

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-showcase.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase1-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

- **25/25 verifiche superate** (7 test della macchina a stati gamepad, 22 validazioni di singole abilità e test di transizione): zero forze artificiali, errore di chiusura `< 2 mm`, coppia `< 0.245 N·m`, velocità articolare `≤ 10 rad/s` e zero urti del corpo nelle posture erette.
- **Risultati misurati (6 s di andatura / cicli completi)**: `kwkF` `+0.423 m`, `kbkF` `-0.552 m`, `kwkL` `+112.9°`, `kwkR` `-117.0°`, `kvtL` `+378.9°` entro un raggio di `3.2 cm`, `khi` solleva la zampa anteriore sinistra di `33.6 mm` e ritorna automaticamente a `kup`, e `body_pose` copre `16.3°` di beccheggio e `26.0°` di rollio.
- **PPO residuo condizionato al comando 52D (802.816 passi)**: sia Base sia PPO ibrido ottengono **17/17 superamenti fisici**; PPO ibrido vince in **15/17 abilità singole** (ricompensa media `7.8813 → 8.0934`) e supera **15/15 sequenze casuali di cambio comando con 0 cadute**.

## Fase 2: 24 andature estese, acrobazie, recupero e gradini \{#phase2}

La Fase 2 completa tutti i restanti 24 comandi della specifica Petoi. Il report completo è in `reports/phase2_controller_skills.json` (**25/25 verifiche superate**).

![Panoramica fotogrammi di andature estese, acrobazie, recupero e gradini da 4 mm della Fase 2](@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-skills-grid.webp)

<video controls playsInline preload="none" src={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-showcase.mp4').default} poster={require('@site/docs/practices/quadruped/quaddle-mujoco/figs/controller/phase2-showcase.webp').default} style={{width: '100%', maxWidth: 720}} />

| Categoria | Comandi | Risultati misurati in simulazione | Note |
| --- | --- | --- | --- |
| Andature estese e speciali | `kpaceF`, `kbdF`, `ktiptoeF`, `kmarchF`, `kdragWkF`, `kslide`, `kqFrontScoot`, `kbackScoot`, `kglide` | Avanzamento in 6 s `0.247–0.647 m`, `kbackScoot` `-0.615 m`; tutti `bh = 0`, `dq ≤ 9.49 rad/s` | `kslide` std altezza `1.05 mm`; `kmarchF` sollevamento punta `24.2 mm` |
| Tri-Cat, rotazione rapida e danza | `ktriCatF/L/R`, `kvt2L/R`, `kqDance` | `kvt2L` `+434.7°`, `kvt2R` `-480.9°`; `kqDance` ritmo beccheggio/rollio con `bh = 0`, `dq = 8.88 rad/s` | Tutti entro i limiti rigorosi di velocità e contatto |
| Posture di equilibrio dinamico | `khds` (verticale), `kqBiped` (bipede) | `khds` beccheggio `-49.5°`, zampe posteriori sollevate `64.3 mm` (`dq = 9.30`); `kqBiped` `+46.7°`, anteriori `108.1 mm` (`dq = 7.96`) | Ritorno automatico stabile a `kup` (`end_up = 0.992`) |
| Impulsi acrobatici dinamici | `kjumpSlide`, `kbf`, `kff`, `kflipRoll` | `kjumpSlide` `85 ms` in volo; `kbf` picco `+89.8°`; `kff` `-74.9°`; `kflipRoll` `30 ms` in volo con rollio `-77.6°` | Rispettano `±0.245 N·m` e chiusura `< 2 mm` atterrando dritti, ma superano il limite di camminata `10 rad/s` (vedi limiti) |
| Recupero ad anello chiuso | `krc` | Pancia a terra, `krest`, `kpd` laterale, `-65°` muso giù, `+45°` seduto: **5/5 superati** (`dq ≤ 7.49 rad/s`) | Il ribaltamento supino attiva la protezione geometrica |
| Salita gradini | `kqStepHalf`, `kqStep` | `kqStepHalf` supera 4 mm × 1 gradino; `kqStep` + PPO gradini 44D supera **9/9** su gradini 2/3/4 mm e perturbazioni | Vedi tabella di confronto sotto |

### Salita gradini 4 mm × 3: andatura parametrica vs PPO residuo \{#stairs-ppo}

Mantenendo invariati il modello fisico e tutte le soglie di accettazione (`±0.245 N·m`, `dq ≤ 10 rad/s`, `max_yaw < 25°`, `bh = 0`), abbiamo prima cercato una base parametrica `kqStep` (`5/9`) e poi addestrato una politica PPO residua 44D (704.512 passi, `residual_scale = 0.12 rad`, randomizzata su gradini 2/3/4 mm, imbardata iniziale, offset laterale e attrito `0.85–1.15`), portando la suite a **9/9 superamenti**:

| Condizione | Base `kqStep` (5/9) | PPO residuo gradini (9/9) | Altezza salita | Imbardata max PPO | Picco velocità PPO |
| --- | --- | --- | ---: | ---: | ---: |
| `2mm × 3` nominale | ❌ imbardata `26.12°` | ✅ superato (`1.410 m`) | 6.0 mm | `16.55°` | `9.14 rad/s` |
| `3mm × 3` nominale | ✅ superato (`1.229 m`) | ✅ superato (`1.410 m`) | 9.0 mm | `13.39°` | `9.10 rad/s` |
| `4mm × 3` nominale | ✅ superato (`1.227 m`) | ✅ superato (`1.288 m`) | 12.0 mm | `12.61°` | `8.46 rad/s` |
| `4mm × 3` imbardata `+3°` | ✅ superato (`1.048 m`) | ✅ superato (`1.215 m`) | 12.0 mm | `15.09°` | `8.45 rad/s` |
| `4mm × 3` imbardata `-3°` | ❌ imbardata `27.20°` | ✅ superato (`1.289 m`) | 12.0 mm | `15.34°` | `8.52 rad/s` |
| `4mm × 3` offset `+5 mm` | ❌ picco `11.18` | ✅ superato (`1.296 m`) | 12.0 mm | `14.09°` | `8.67 rad/s` |
| `4mm × 3` offset `-5 mm` | ✅ superato (`1.215 m`) | ✅ superato (`1.207 m`) | 12.0 mm | `14.29°` | `9.21 rad/s` |
| `4mm × 3` attrito `×0.9` | ✅ superato (`1.173 m`) | ✅ superato (`1.241 m`) | 12.0 mm | `13.63°` | `8.97 rad/s` |
| `4mm × 3` attrito `×1.1` | ❌ picco `10.20` | ✅ superato (`1.267 m`) | 12.0 mm | `15.53°` | `8.96 rad/s` |

Nota: la politica residua 44D utilizza il profilo locale del terreno e lo stato vero forniti dal simulatore senza percezione di bordo; inoltre i gradini da 4 mm × 3 sono banchi di prova esplorativi proporzionati al micro-quadrupede e non scale domestiche. Per i dettagli completi sull'addestramento PPO 52D e 44D, vedi [Capitolo 5: RL avanzato](./advanced-ppo).

### Limiti fisici e geometrici verificati \{#recovery-and-limits}

Senza modificare la fisica né applicare forze artificiali, gli esperimenti definiscono tre limiti netti del modello:

1. **Raddrizzamento supino piatto (`up = -1.0`, `z = 14.2 mm`) irraggiungibile geometricamente**: sull'intera corsa `[-1.2, 1.2] rad` di `scene.xml`, il punto più basso delle ruote resta almeno **`11.3 mm`** sopra il suolo senza contatti gamba-terreno, e lo slancio inerziale delle gambe produce solo `max(up + 1) = 0.0002`. `krc` rileva `unreachable_supine` evitando oscillazioni inutili, mentre recupera 5/5 posture raggiungibili.
2. **Gli impulsi acrobatici non completano un giro di 360°**: con `kp = 0.15`, limiti `±1.2 rad` e coppia nominale `±0.245 N·m`, `kjumpSlide`, `kbf`, `kff` e `kflipRoll` generano picchi dinamici vigorosi (`dq = 11.4–18.0 rad/s`, oltre la soglia conservativa di `10 rad/s` per la camminata) e atterrano dritti sulle quattro zampe, ma non eseguono una capriola completa di 360° in aria.
3. **Divario simulazione-realtà**: le molle restano approssimazioni torsionali passive non calibrate, gioco e latenza dei servo non sono modellati e il browser esegue per default la libreria parametrica deterministica `skills_phase2.json`. Il trasferimento hardware richiede calibrazione fisica dedicata.

## Comandi di riproduzione e addestramento locale \{#reproduce}

Dalla cartella `codes/practices/quadruped/quaddle-mujoco/` (dopo aver scaricato le mesh Git LFS e installato `.venv-rl` secondo la [pagina introduttiva](./)):

```bash
# 1. Visualizzatore interattivo MuJoCo (46 comandi, macro, HUD OLED e PPO residuo opzionale)
.venv-rl/bin/python launch.py --script play_controller.py
# Avvio sullo scenario gradini 4 mm x 3
.venv-rl/bin/python launch.py --script play_controller.py --scene stairs_up

# 2. Suite deterministiche di verifica Fase 1 (25/25) e Fase 2 (25/25)
.venv-rl/bin/python validate_skills.py
.venv-rl/bin/python validate_phase2.py

# 3. Riaddestramento PPO residuo 52D (800k passi) e PPO gradini 44D (700k passi)
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_command_ppo.py \
  --steps 800000 --envs 8 --seed 42 --output outputs/command_ppo_final
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 .venv-rl/bin/python train_stairs_ppo.py \
  --steps 700000 --envs 8 --seed 78 --output outputs/stairs_ppo_v2
```

Dalla radice del repository, `npm run check:quaddle-web` verifica nel vero motore WebAssembly `@mujoco/mujoco@3.16.0` la camminata classica di 60 s, tutte le 46 abilità del browser, i controlli direzionali/di recupero e la macchina a stati JavaScript del gamepad. Per la sintesi dei limiti fisici vedi [Appendice C](./physical-limits); prosegui poi con il [Capitolo 3: Test multi-terreno](./experiments).
