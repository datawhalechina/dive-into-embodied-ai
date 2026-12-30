<div align="center">
    <img src="static/img/embodied-ai-learning.webp" width="100%" alt="Banco di lavoro sull'IA incarnata con simulazione, braccio robotico, quadrupede e umanoide" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>Un corso open source per imparare l'IA incarnata attraverso progetti pratici</b></p>

<p align="center"><a href="README.md" lang="zh-Hans">中文</a> · <a href="README.en.md" lang="en">English</a> · <b>Italiano</b></p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/"><img alt="Sito online" src="https://img.shields.io/badge/Sito%20Online-Apri%20Corso-0066cc" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/labs"><img alt="Laboratori interattivi" src="https://img.shields.io/badge/Laboratori-18%20Labs-7c3aed" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation"><img alt="Simulazione 3D" src="https://img.shields.io/badge/Simulazione%203D-7%20Robot-059669" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza" src="https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey" /></a>
</p>

<h3 align="center">🤝 Con il supporto di</h3>

<p align="center">
  <a href="docs/practices/amd/intro.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo_amd_wht.svg" />
      <source media="(prefers-color-scheme: light)" srcset="assets/logo/logo_amd.svg" />
      <img src="assets/logo/logo_amd.svg" width="220" alt="AMD University Program" />
    </picture>
  </a>
</p>

> [!TIP]
> **📖 Lettura online: [Apri il sito interattivo →](https://datawhalechina.github.io/dive-into-embodied-ai/it/)** · **[18 Laboratori nel browser →](https://datawhalechina.github.io/dive-into-embodied-ai/it/labs)** · **[Simulazione 3D →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)**
>
> Gran parte dei moduli fondamentali (RL, VLA, World Model, RUA &amp; Agentic Robotics, Controllori, Percezione, Hardware) e dei progetti principali sono disponibili in 中文, English e Italiano; le pagine non ancora tradotte mostrano un avviso trasparente.

## 🎯 Panoramica del progetto

Un corso open source per passare dai concetti introduttivi all'ingegneria reale dell'IA incarnata. Costruito attorno al ciclo chiuso **percezione–decisione–controllo**, collega percezione e sensori visuotattili, RL / VLA / World Model / RUA (Robot-Use Agents), pianificazione e controllo del moto, simulazione e deploy, portando la teoria in laboratori nel browser, sandbox solo CPU, simulazione GPU e robot reali.

## 🧭 Come iniziare

L'IA incarnata abbraccia molte discipline: **non serve completare tutta la teoria prima di iniziare a costruire**. Segui tre passi pratici:

1. **Costruisci prima una mappa**: sfoglia l'[Introduzione](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/introduction/intro) per la visione d'insieme, oppure prova subito i [Laboratori interattivi](https://datawhalechina.github.io/dive-into-embodied-ai/it/labs) e la [Simulazione 3D](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) senza installazioni.
2. **Approfondisci la teoria al bisogno**: parti dal tema che ti incuriosisce di più e consulta l'[Albero delle competenze](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) strada facendo.
3. **Risolvi problemi reali con i progetti**: scegli un [Progetto pratico](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) tra sandbox CPU, simulazione o hardware reale per chiudere il ciclo end-to-end.

## 🎬 Demo in evidenza

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Umanoide Unitree G1 a 12-DoF in MuJoCo con recupero da spinta laterale di 0,55 m/s" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · Controllo Umanoide 12-DoF</a></b><br/>Locomozione LSTM · Sim2Sim e recupero da spinta 0,55 m/s</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="Camminata stabile del robot bipede MicroDuck" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · Camminata Bipede</a></b><br/>mjlab + MuJoCo Warp · PPO GPU parallelo (ROCm / CUDA)</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Robot Flamingo ruota-gamba in simulazione parallela Isaac Lab" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · RL Parallelo Ruota-Gamba</a></b><br/>Isaac Lab · equilibrio dinamico e controllo PPO / CaT</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="Quadrupede CS123 con percezione visiva e inseguimento palla a ciclo chiuso" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">Costruisci un Quadrupede da Zero</a></b><br/>MuJoCo + andature RL + inseguimento visivo</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Robot Quaddle a quattro servi in navigazione vision-language con SmolVLA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/quaddle/index.md">Quaddle · Navigazione SmolVLA</a></b><br/>10 GB VRAM · controllo vision-language e andature CPG</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Inseguimento di comandi di velocità su quadrupede Pupper con AMD ROCm" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/pupper-control/intro.md">AMD ROCm · Controllo Quadrupede</a></b><br/>Accelerazione nativa GPU Radeon · tracking comandi</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="pi0.5 + RECAP in manipolazione a lungo orizzonte in LIBERO con curva di valore" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · VLA a Lungo Orizzonte</a></b><br/>Valutazione LIBERO · value model e post-training RL</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT completa il passaggio bimanuale del cubo in simulazione ALOHA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · Passaggio Bimanuale ALOHA</a></b><br/>Action chunking · valutazione a ciclo chiuso in MuJoCo</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="Braccio robotico reale ReBot-Act in presa e rilascio con policy ACT" />
      <br/><sub><b>ReBot-Act · Imitazione su Robot Reale</b><br/>Braccio fisico · presa e rilascio visivo</sub>
    </td>
  </tr>
</table>

> Esplora tutti i progetti quadrupedi, umanoidi, bracci e sandbox CPU nel **[Catalogo Progetti →](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices)**, oppure guida Unitree Go2 / G1 / H1 / H1-2, Pupper v3, MicroDuck e Quaddle nel browser nella **[Simulazione 3D →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)**.

## 🗂️ Struttura del corso

Il corso è organizzato in cinque sezioni principali sul sito web, con ricerca full-text, demo interattive e copia rapida in Markdown:

| Sezione | Quando consultarla | Contenuti principali | Link |
| :--- | :--- | :--- | :--- |
| **🧭 Introduzione** | All'inizio, per la mappa globale | Cos'è l'IA incarnata, storia, abilità e robot, sfide, stack tecnologico, carriere e risorse | [Inizia qui](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/introduction/intro) · [File locali](docs/introduction/intro.md) |
| **📐 Fondamenti** | Per approfondire la teoria al bisogno | Cervello (RL / VLA / World Model / **RUA &amp; Agentic**), Cervelletto (Controllo / Pianificazione), Sensi (VLM / Calibrazione / Tattile), Ingegneria (Simulazione / ROS 2 / Hardware e Sicurezza / CAN) | [Albero Competenze](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) · [File locali](docs/foundations/intro.md) |
| **🛠️ Progetti** | Per codice eseguibile end-to-end | **Unitree G1**, Quadrupedi (CS123 / Go2 MJX / Quaddle), Bipedi (MicroDuck / Flamingo), **Manipolazione Mobile (Nav2 / VLN)**, Bracci &amp; VLA, **Sandbox solo CPU**, AMD ROCm | [Progetti](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) · [File locali](docs/practices/intro.md) |
| **🧪 Laboratori** | Per imparare interagendo subito | 18 laboratori zero-setup nel browser: guardrail RUA, filtro CBF-QP, jitter tri-rate, equilibrio LIPM, ReKep, Action Chunking vs RTC, impedenza bimanuale, VLN, PD/FK/IK | [Apri Laboratori](https://datawhalechina.github.io/dive-into-embodied-ai/it/labs) |
| **🎮 Simulazione 3D** | Per testare 7 robot 3D nel browser | Camminata RL, confronto andature e test di recupero da spinta in tempo reale (vedi [libreria modelli](simulation/README.md)) | [Avvia Sim](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) |

<details>
<summary>Link rapidi a capitoli e progetti principali</summary>

- **Introduzione**: [Cos'è l'IA incarnata](docs/introduction/1.what-is-embodied-ai.md) · [Storia](docs/introduction/2.history.md) · [Compiti e abilità](docs/introduction/3.tasks-and-skills.md) · [Forme robotiche](docs/introduction/4.embodiments.md) · [Sfide](docs/introduction/5.challenges.md) · [Stack tecnologico](docs/introduction/6.tech-stack.md) · [Carriere](docs/introduction/7.careers.md) · [Risorse](docs/introduction/resources/index.md) · [Roadmap tecnica](docs/overview/embodied-ai-roadmap.md)
- **Fondamenti**: [RL per la robotica](docs/foundations/rl-for-robotics/1.intro.md) · [Modelli VLA](docs/foundations/vla/vla-intro.md) · [World Model](docs/foundations/world-model/0.intro.md) · [RUA &amp; Agentic Robotics](docs/foundations/agentic-robotics/0.intro.md) · [Controllori](docs/foundations/controllers/intro.md) · [VLM](docs/foundations/vlm/0.intro.md) · [Percezione e tatto](docs/foundations/perception/placeholder.md) · [Calibrazione sensori](docs/foundations/perception/1.sensor-calibration-sim2real.md) · [Simulazione](docs/foundations/simulation/1.intro.md) · [ROS 2](docs/foundations/robotics-and-ros2/0.intro.md) · [Hardware e sicurezza](docs/foundations/hardware/placeholder.md) · [CAN e MCU](docs/foundations/communication/can-mcu.md)
- **Umanoidi e bipedi**: [Unitree G1](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo Isaac Lab](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Equilibrio e LIPM](docs/practices/humanoid/balance-control/placeholder.md) · [Motion Tracking](docs/practices/humanoid/motion-tracking/placeholder.md) · [Pianificazione compiti](docs/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupedi e manipolazione mobile**: [Quadrupede CS123](docs/practices/quadruped/cs123/0.intro.md) · [Ricerca andatura CPU](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 MJX](docs/practices/amd/unitree-rl-mjx/index.md) · [Quaddle VLA Nav](docs/practices/quadruped/quaddle-mujoco/index.md) · [Petoi AT](docs/practices/quadruped/petoi-at-family/index.md) · [Sim2Sim](docs/practices/quadruped/sim2sim/placeholder.md) · [Sim2Real](docs/practices/quadruped/sim2real-guide/placeholder.md) · [Manipolazione mobile](docs/practices/mobile-manipulation/placeholder.md)
- **Bracci, sandbox RUA e AMD**: [π₀.₅ + RECAP](docs/practices/vla/recap/index.md) · [ACT Bimanuale](docs/practices/vla/act/index.md) · [Sandbox RUA MCP](docs/practices/robot-arm/rua-mcp-sandbox/index.md) · [Sandbox CBF-QP](docs/practices/robot-arm/cbf-safety-filter-sandbox/index.mdx) · [Sandbox impedenza bimanuale](docs/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Controllo braccio ROS 2](docs/practices/robot-arm/ros2-arm-control/placeholder.md) · [Data Flywheel e benchmark](docs/practices/robot-arm/imitation-learning/placeholder.md) · [SO-101 + LeRobot](docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [Sezione AMD ROCm](docs/practices/amd/intro.md)

</details>

## 👥 Gruppi di studio

Datawhale organizza periodicamente gruppi di studio aperti attorno a questo corso, raccogliendo nel repository percorsi, guide ai capitoli e materiali man mano che vengono avviati.

- **Resta aggiornato**: aggiungi **Star / Watch** a questo repository oppure segui **Datawhale su WeChat** in fondo alla pagina per le prossime iscrizioni.
- **Inizia subito in autonomia**: segui il percorso in tre passi qui sopra e apri una [Issue su GitHub](https://github.com/datawhalechina/dive-into-embodied-ai/issues) per domande o proposte di nuovi temi.

## 💻 Anteprima locale

```bash
sh local-build.sh
```

Apri l'URL mostrato nel terminale per visualizzare il sito; premi `Ctrl+C` per fermare il server. Consulta la [guida ai contributi](CONTRIBUTING.md#本地预览) (in cinese) per i dettagli.

## ⭐ Storico delle stelle

<p align="center"><a href="assets/star-history.svg"><img src="assets/star-history.svg" width="900" alt="Storico delle stelle di Dive into Embodied AI" /></a></p>

## 🙌 Come contribuire

Qualsiasi contributo è benvenuto, sia da chi sta iniziando sia da chi lavora su simulazione, algoritmi o hardware:

- **Correzioni e suggerimenti**: se trovi errori in formule, codice, link o testo, apri una [Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) o una PR.
- **Tutorial e progetti**: completa capitoli in preparazione o proponi nuovi esperimenti di simulazione, riproduzioni di articoli, guide su robot reali o modelli per la simulazione online.
- **Traduzioni**: aiuta a mantenere allineate le versioni inglese (`i18n/en/`) e italiana (`i18n/it/`).

### Procedura di invio

1. Fai fork e clona il repository, poi installa Git LFS e scarica i file multimediali (`git lfs install && git lfs pull`).
2. Usa la versione di Node.js indicata in `.nvmrc` e verifica le modifiche in locale con `sh local-build.sh` o `npm run dev`.
3. Converti le nuove immagini raster in WebP (`npm run assets:webp`) ed esegui `npm run assets:webp:check` e `npm run build` prima del commit.
4. Apri una Pull Request verso `master` descrivendo modifiche e verifiche. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) (in cinese) per i dettagli.

## 🤝 Collaboratori

### Collaboratori principali

* Jiang Ji (江季) [@johnjim0816](https://github.com/johnjim0816), autore di [Easy RL](https://github.com/datawhalechina/easy-rl), ricercatore sul rinforzo.
* Huang Xiao (黄潇) [@huang-xiao-01](https://github.com/huang-xiao-01), laureato a Tongji, ingegnere di algoritmi per la guida intelligente.
* Sun Chengchao (孙成超) [@scchy](https://github.com/scchy), collaboratore ai tutorial di simulazione e addestramento alla navigazione VLA con Quaddle.

### Altri collaboratori

* Kang Bo (康博) [@bokang-ugent](https://github.com/bokang-ugent), cofondatore di nobl.ai e professore ospite all'Università di Gand, Belgio.
* Luo Ruyi (罗如意) [@ruyiluo](https://github.com/ruyiluo), premio nazionale nella competizione di veicoli intelligenti e responsabile di FunRec.
* YirongZheng [@Yirzzzz](https://github.com/Yirzzzz), collaboratore alla riproduzione di RECAP su attività a lungo orizzonte in LIBERO e alla visualizzazione della funzione di ricompensa.
* Ariestar [@Ariestar](https://github.com/Ariestar), collaboratore alle correzioni della formattazione delle formule MDP e dei blocchi di avviso di Docusaurus.

<a id="seguici"></a>

## 🤝 Collaborazioni e contatti

**ID WeChat per collaborazioni**: `HeZiJun0816`

<table align="center">
  <tr>
    <th align="center" scope="col" width="50%">Gruppo di discussione su WeChat</th>
    <th align="center" scope="col" width="50%">Datawhale su WeChat</th>
  </tr>
  <tr>
    <td align="center" valign="middle">
      <a href="assets/wechat-group.webp">
        <img src="assets/wechat-group.webp" width="280" alt="Codice QR del gruppo WeChat sull'IA incarnata; fai clic per vedere l'immagine a dimensione intera" />
      </a>
    </td>
    <td align="center" valign="middle">
      <img src="https://raw.githubusercontent.com/datawhalechina/pumpkin-book/master/res/qrcode.jpeg" width="180" height="180" alt="Codice QR di Datawhale su WeChat" />
    </td>
  </tr>
  <tr>
    <td align="center"><p align="center">Scansiona per discutere di studio e pratica dell'IA incarnata</p></td>
    <td align="center"><p align="center">Scansiona il codice QR per seguire Datawhale su WeChat.</p></td>
  </tr>
</table>

Se il codice QR del gruppo è scaduto, aggiungi l'ID WeChat indicato sopra per chiedere come entrare.

## 📄 Licenza

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza Creative Commons" src="https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey" /></a>

Quest'opera è distribuita con licenza [Creative Commons Attribuzione-NonCommerciale-CondividiAlloStessoModo 4.0 Internazionale](http://creativecommons.org/licenses/by-nc-sa/4.0/).
