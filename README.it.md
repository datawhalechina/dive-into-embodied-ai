<div align="center">
  <img src="static/img/embodied-ai-learning.webp" width="100%" alt="Banco di lavoro di IA incarnata con simulazione, braccio, quadrupede e umanoide" />
</div>

<h1 align="center">Dive into Embodied AI</h1>
<p align="center"><b>Un corso aperto per imparare l'IA incarnata dalle basi all'ingegneria full-stack</b></p>

<p align="center">
  <a href="README.md" lang="zh-Hans">中文</a> · <a href="README.en.md" lang="en">English</a> · <b>Italiano</b>
</p>

<p align="center">
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/"><img alt="Tutorial online" src="https://img.shields.io/badge/Docs-Tutorial%20online-2563eb?style=flat-square" /></a>
  <a href="#course-outline"><img alt="Lingue: cinese, inglese, italiano" src="https://img.shields.io/badge/i18n-%E4%B8%AD%E6%96%87%20%7C%20EN%20%7C%20IT-0f766e?style=flat-square" /></a>
  <a href="https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation"><img alt="Simulazione nel browser: 7 robot" src="https://img.shields.io/badge/Browser%20Sim-7%20Robots-4f46e5?style=flat-square" /></a>
  <a href="#zero-setup-browser-interactive-labs"><img alt="Laboratori interattivi nel browser: 12+ live" src="https://img.shields.io/badge/Interactive%20Labs-12%2B%20Live-7c3aed?style=flat-square" /></a>
  <a href="#pure-cpu-reproducible-python-sandbox-matrix"><img alt="Sandbox Python solo CPU senza dipendenze: 10 suite · 135 test" src="https://img.shields.io/badge/CPU%20Sandboxes-10%20Suites%20%C2%B7%20135%20Tests-334155?style=flat-square" /></a>
  <a href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza CC BY-NC-SA 4.0" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>
</p>

<h3 align="center">🤝 Con il supporto di</h3>

<p align="center">
  <a href="i18n/it/docusaurus-plugin-content-docs/current/practices/amd/intro.md">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo_amd_wht.svg" />
      <source media="(prefers-color-scheme: light)" srcset="assets/logo/logo_amd.svg" />
      <img src="assets/logo/logo_amd.svg" width="220" alt="AMD University Program" />
    </picture>
  </a>
</p>

> [!TIP]
> **📖 [Apri il corso in italiano →](https://datawhalechina.github.io/dive-into-embodied-ai/it/)** ｜ **🎮 Simulazione: [7 robot →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)** ｜ **🧪 Laboratori: [Matrice zero setup →](#zero-setup-browser-interactive-labs)** ｜ **💻 Sandbox CPU: [10 suite · 135 test stdlib →](#pure-cpu-reproducible-python-sandbox-matrix)**

> [!NOTE]
> **Ambito delle traduzioni (verificato su 215 documenti sorgente: EN 157 · IT 135 · solo EN 22 · solo cinese 58):**
> - **Tradotti sia in italiano sia in inglese (135 documenti):** README, interfaccia/navigazione, guide modelli di simulazione (`simulation/README.it.md` e `README.en.md`), Introduzione completa (`introduction/` e `resources/`, 13 doc), `overview/` (`embodied-ai-roadmap.md` e `embodied-debugging-playbook.md`, 2 doc), albero dei Fondamenti, **RUA e Agentic Robotics cap. 0–8 (9 doc)** (incl. bridge MCP nativo per ROS 2, orchestrazione multi-robot, pianificazione a vincoli CaP/MOKA/ReKep, harness in tempo reale/RUABench e allineamento di sicurezza/barriere anti-jailbreak/CBF), **VLA** (introduzione + cap. 1–22, **23 doc**, incl. architettura tri-frequenza, confronto open-weights, bimanual/loco-manipulation, video umani/cross-embodiment, VLA visuo-tattili/force-aware, manipolazione di oggetti deformabili, VLA con ragionamento spaziale / nuova generazione open source, frontiere del post-addestramento RL, VLA con rappresentazione 3D / diffusione cross-embodiment / memoria a lungo orizzonte e VLA con chunking adattivo / correzione asincrona in tempo reale), **Controllori** (introduzione + cap. 1–9, 10 doc), **Percezione e visuo-tattile** (6 doc: panoramica, calibrazione/sim2real cap. 1–4, tatto e manipolazione destrezza), **Meccanica e hardware** (4 doc: panoramica, attuatori/teleoperazione/bus, sicurezza fisica e albero dei guasti, ecosistema hardware open source), **Modelli del mondo cap. 0 e 2–7 (7 doc)** (DreamerV3, CarDreamer, video e 3DGS Real-to-Sim, valutazione fisica, WAM / V-JEPA 2-AC, simulatori RL / surrogati di valutazione), **VLM intro + cap. 1–6 (7 doc)**, **panoramica ROS 2 (`0.intro.md`)**, **Simulazione cap. 1, 2, 3, 3.1, 6 e 7 (`1.intro.md`, `2.isaac_sim.md`, `3.mujoco.md`, `3.1.mjcf-element.md`, `6.gpu-simulators-and-world-models.md` e `7.newton-physics-and-nextgen-benchmarks.md`, 6 doc)**, **RL per la robotica** (cap. 1, 3, 4, 7, 10 PPO, 11 SAC, 13 HIL-SERL/RLPD e guida rapida, 8 doc), panoramica Progetti, **`practices/amd/` (5 doc: `intro.md`, `pupper-control/{intro,vla}.md`, `unitree-rl-mjx/{index,training}.md`)**, **umanoidi (7 doc)** (panoramica, equilibrio, `lipm-sandbox`, motion tracking, `wbc-foundation-models`, `whole-body-teleop-and-hoi`, pianificazione compiti), **bracci robotici (11 doc)** (panoramica, `mujoco-arm-pick-place`, `rua-mcp-sandbox`, `rekep-constraint-sandbox`, `safety-envelope-sandbox`, `cbf-safety-filter-sandbox`, `bimanual-impedance-sandbox`, data flywheel/`imitation-learning`, `automated-data-and-behavior1k`, `ros2-arm-control`, `so101-lerobot-real`), **manipolazione mobile (7 doc)** (panoramica, SLAM/Nav2, VLN, `vln-foundation-models`, `topo-sandbox`, `sensor-sync-calib-sandbox`, manipolazione cooperativa) e **quadrupedi (7 doc)** (`petoi-at-family` 2 doc, guide Sim2Sim e Sim2Real, `sysid-sandbox` e `quaddle-mujoco/{controller-skills,optimization}.md`).
> - **Solo inglese — italiano ancora in cinese (22 documenti):** capitoli RL 2 (`mdp`), 5 (`temporal-difference`) e 6 (`dqn`) (3 doc); `practices/quadruped/placeholder.md`; `practices/quadruped/servo-gait-cmaes/index.md`; gli altri 14 documenti in `practices/quadruped/quaddle-mujoco/` (16 totali in EN contro 2 in IT); e `practices/vla/quaddle/` (3 doc).
> - **Ancora in cinese sia IT sia EN (58 documenti):** `foundations/world-model/1.survey-and-map.md`, `foundations/communication/can-mcu.md`, capitoli RL 8 / 9 / 12 (3 doc), `foundations/robotics-and-ros2/` cap. 1–12 (12 doc), `foundations/simulation/` cap. 4–5 (2 doc), altre 3 guide in `overview/` (`algorithm-engineer-transition`, `learning-path`, `robotics-and-ros2-roadmap`), 6 sottopagine di `practices/amd/` (`aup-learning-cloud.md`, `microduck-rl/index.md`, `pupper-control/locomotion.md`, `unitree-rl-mjx/{environment-setup,sim2sim}.md`, `vla-act/index.md`; `intro.md` e 4 sottopagine sono trilingui), 15 sottopagine di `practices/humanoid/` (`unitree-g1` 4, `microduck-rl` 4, `flamingo-isaaclab` 7), `practices/quadruped/cs123/` (9 doc), 4 documenti di `practices/robot-arm/` (`data-collection/` 1 e `ddpg-mujoco/` 3) e `practices/vla/{act,recap}/index.md` (2 doc). Le pagine non tradotte mostrano un avviso esplicito sul contenuto in cinese; il menu lingue consente di passare tra 中文, English e Italiano sulla stessa pagina.

## 🎯 Il progetto

Un corso aperto per accompagnare dallo studio introduttivo all'ingegneria full-stack dell'IA incarnata. Costruito attorno al ciclo reale **percezione–decisione–controllo**, collega fondamenti multimodali VLM con calibrazione e percezione visuo-tattile, controllo classico (cap. 1–9, incl. Pinocchio / Crocoddyl / cuRobo) e RL, VLA cap. 1–22 (inclusi bimanual/loco-manipulation, video umani/cross-embodiment, modelli visuo-tattili/force-aware, manipolazione di oggetti deformabili, VLA con ragionamento spaziale / nuova generazione open source, frontiere del post-addestramento RL, VLA con rappresentazione 3D / diffusione cross-embodiment / memoria a lungo orizzonte e VLA con chunking adattivo / correzione asincrona in tempo reale) con deploy tri-frequenza edge, modelli del mondo cap. 0 e 2–7 (video e 3DGS Real-to-Sim, valutazione fisica, WAM / V-JEPA 2-AC e simulatori RL / surrogati di valutazione; cap. 1 rassegna e mappa solo in cinese), RUA (Robot-Use Agent) cap. 0–8 (bridge MCP per ROS 2, orchestrazione multi-robot, pianificazione a vincoli Code as Policies / MOKA / ReKep, harness in tempo reale/RUABench e allineamento di sicurezza/barriere anti-jailbreak/CBF), simulazione cap. 1–7 (incl. scelta dei simulatori GPU, fisica differenziabile multi-risolutore Newton e benchmark VLABench/RoboMME/RoboChallenge) ed ecosistema hardware open source/sicurezza fisica (cap. 1–3)—trasformando la teoria in codice eseguibile tra laboratori interattivi nel browser, sandbox CPU riproducibili, addestramento GPU e checklist per hardware reale.

## 🧭 Da dove iniziare

L'IA incarnata unisce molte discipline: **non serve completare tutta la teoria prima di iniziare**. Segui tre passi pratici:

1. **Costruisci una mappa**: scorri rapidamente l'[Introduzione](i18n/it/docusaurus-plugin-content-docs/current/introduction/intro.md) per capire concetti, abilità, piattaforme e tecnologie (oppure prova subito i [laboratori interattivi nel browser](#zero-setup-browser-interactive-labs)).
2. **Approfondisci la teoria con domande mirate**: parti dall'area che ti interessa, consulta i [Fondamenti](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) e usa il [Manuale di debug e diagnosi dei guasti](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md).
3. **Risolvi problemi reali con i progetti**: completa un percorso nei [Progetti](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) tra sandbox CPU, simulazione e hardware, imparando tramite riproduzione, taratura e debug.

### Percorsi rapidi per fascia hardware

| Fascia hardware | Percorso consigliato | Accessi diretti |
| :--- | :--- | :--- |
| **Browser zero setup** (nessuna installazione) | Guida 7 robot RL con recupero da spinta, prova gli 8 nuovi playground interattivi (incl. impedenza bimanuale, pianificazione topologica VLN, vincoli ReKep 2D e inviluppo di sicurezza fisico) e i micro-laboratori CS123 PD/FK/IK e calibrazione | [Matrice laboratori](#zero-setup-browser-interactive-labs) · [Laboratorio simulazione](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) · [Corso interattivo Quaddle (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/quadruped/quaddle-mujoco#live-demo) |
| **Solo CPU** (dipendenze nulle / minime) | Esegui 10 sandbox in sola libreria standard (**135 test unitari**) in ~14 s per verificare contratti/vincoli/inviluppi di sicurezza/CBF-QP/meccanica/tessuti/topologia/equilibrio/clock e calibrazione estrinseca/SysID attuatore, oppure usa MuJoCo + NumPy per ricerca andature e stress test | [Matrice sandbox CPU](#pure-cpu-reproducible-python-sandbox-matrix) · [Quaddle Traccia A (ZH)](docs/practices/quadruped/quaddle-mujoco/robot-harness.md) · [Manuale debug](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md) |
| **Singola GPU** (CUDA / AMD ROCm) | Fine-tuning VLA su edge, imitazione bimanuale e RL parallelo per quadrupedi/umanoidi | [Quaddle SmolVLA (ZH)](docs/practices/quadruped/quaddle-mujoco/vla-training.md) · [ACT bimanuale (ZH)](docs/practices/vla/act/index.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [Simulatori GPU](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton e benchmark](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [Sezione AMD ROCm](i18n/it/docusaurus-plugin-content-docs/current/practices/amd/intro.md) |
| **Hardware reale e integrazione** | Dimensiona attuatori, bus e sicurezza fisica (STO / FTA), seleziona mani destre/bracci bimanuali/umanoidi open source a basso costo, allinea zeri articolari e budget di latenza, collega ROS 2 MCP con arresto d'emergenza a livelli | [Attuatori e bus](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [Sicurezza fisica e FTA](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [Ecosistema hardware open source](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [SO-101 + LeRobot](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [Bridge OpenCat (ZH)](docs/practices/quadruped/quaddle-mujoco/sim2real-opencat.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [ROS 2 MCP](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) |

<a id="zero-setup-browser-interactive-labs"></a>

## 🧪 Laboratori interattivi nel browser (zero configurazione)

Non servono Python, CUDA o MuJoCo: apri il browser per verificare in modo interattivo locomozione RL, barriere di sicurezza, smoothing dei blocchi di azioni, degradazione asincrona tri-frequenza, equilibrio anti-spinta, controllo d'impedenza bimanuale con ripartizione delle forze interne, pianificazione topologica VLN ed esplorazione anti-ciclo, aggiramento ostacoli a vincoli chiave relazionali ReKep 2D e inviluppo di sicurezza fisico per robot collaborativi.

| Laboratorio interattivo | Esperimento chiave | Apri online | Documento sorgente |
| :--- | :--- | :--- | :--- |
| **Simulazione MuJoCo WASM (7 robot)** | Guida `Quaddle` / `Go2` / `G1` / `H1` / `H1-2` / `Pupper v3` / `MicroDuck` in 4 arene fisiche con 4 sfondi a 360° e test di spinta dal vivo | [Apri simulazione →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) | [Guida modelli](simulation/README.it.md) |
| **Console barriere di sicurezza RUA (`RuaSafetyPlayground`)** | Confronta `naive` vs `harness` iniettando perdita pacchetti, frame obsoleti e deriva di posa; osserva limiti di frenata, isolamento `UNKNOWN_STATE` e auto-ripristino | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/rua-mcp-sandbox#interactive-playground) | [Sandbox RUA MCP](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) |
| **Console Action Chunking e RTC (`ActionChunkingPlayground`)** | Regola ritardo `d`, orizzonte `s` e guida `β` per confrontare salto rigido, inpainting delle giunzioni e traiettorie RTC asincrone fluide | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/foundations/vla/rtc_realtime_execution#action-chunking-playground) | [VLA cap. 10 RTC](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/10.rtc_realtime_execution.md) |
| **Simulatore temporale tri-frequenza (`TriRateTimelinePlayground`)** | Visualizza il timing SPSC lock-free a triplo buffer `Agent 1 Hz / VLA 50 Hz / PD 500 Hz`, il jitter di inferenza e la macchina a 4 livelli di degradazione | [Apri simulatore →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#interactive-timeline-playground) | [VLA cap. 13 Tri-frequenza](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) |
| **Laboratorio equilibrio LIPM + Capture Point (`LipmBalancePlayground`)** | Cambia scala G1 / MicroDuck e impulsi di spinta per osservare punto di cattura (DCM), appoggio asimmetrico, strategia d'anca CMP limitata e passi multipli | [Apri laboratorio →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/humanoid/balance-control/lipm-sandbox#interactive-playground) | [Sandbox LIPM](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) |
| **Console impedenza e forze interne bimanuali (`BimanualImpedancePlayground`)** | Porting 1:1 della sandbox a catena chiusa 6-DoF a 500 Hz: scegli tra 7 preset, regola forza interna target, attrito, scostamento di calibrazione e impulsi esterni, e osserva cono d'attrito di Coulomb, clamping nello spazio nullo e invarianza di scala `m/mm` | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) | [Sandbox impedenza bimanuale](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) |
| **Console pianificazione topologica VLN ed esplorazione anti-ciclo (`VlnTopoPlayground`)** | Porting 1:1 della sandbox topologica stdlib: riproduci passo passo 5 scenari in interni × 3 strategie, clicca sugli archi o usa la tastiera per bloccare/sbloccare corridoi in tempo reale, regola `α / β / γ / λ` e il limite visite, osservando deviazioni Dijkstra, isolamento dei candidati senza recidere gli archi di transito e criteri di arresto onesto | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) | [Sandbox topologica VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) |
| **Console vincoli relazionali chiave e aggiramento ReKep 2D (`RekepConstraintPlayground`)** | Porting 1:1 del risolutore LM smorzato stdlib: scegli tra 4 preset, regola ostacolo circolare / margine di sicurezza, attiva/disattiva il vincolo anti-tunneling sul punto medio per osservare il rifiuto da tunneling della corda, confronta `straight_only` vs `multi_init` e ripercorri gli snapshot delle iterazioni | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) | [Sandbox ReKep 2D](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) |
| **Console inviluppo di sicurezza fisico ed energia d'urto (`SafetyEnvelopePlayground`)** | Porting 1:1 del simulatore stdlib a 100 Hz: scegli tra 6 preset didattici, regola velocità / massa / area di contatto / rigidezza ammortizzante ed età fotogramma, confronta schiacciamento e superamento anticipato della pressione, scomposizione impilata SSM, curve di frenata `5.0 vs 1.5 m/s²`, ritardo freno di 40 ms e micro-esercitazione E-stop esente da throttling / ripristino booleano rigoroso | [Apri console →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) | [Sandbox sicurezza fisica](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) |
| **Micro-laboratori CS123 (PD / FK / IK)** | Tre pagine browser indipendenti: regola `Kp / Kd` per le curve di risposta, trascina gli angoli articolari (FK) e testa la cinematica inversa DLS vicino alle singolarità | [PD (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/pd-playground) · [FK (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/fk-playground) · [IK (ZH)](https://datawhalechina.github.io/dive-into-embodied-ai/cs123/ik-playground) | [CS123 quadrupede (ZH)](docs/practices/quadruped/cs123/0.intro.md) |
| **Laboratorio calibrazione estrinseca sensori** | Regola i parametri estrinseci camera–LiDAR/corpo e osserva gli errori di riproiezione per capire come i residui degradano percezione e presa | [Apri lab (ZH) →](https://datawhalechina.github.io/dive-into-embodied-ai/perception/sensor-calibration-playground) | [Calibrazione e sim2real](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) |
| **Corso interattivo Quaddle (46 abilità)** | WASM ufficiale `@mujoco/mujoco` con modello MJCF a catena chiusa non modificato, guida `WASD`, gamepad virtuale e registrazione macro a 48 passi | [Demo 30 s →](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/quadruped/quaddle-mujoco#live-demo) | [Corso Quaddle (ZH)](docs/practices/quadruped/quaddle-mujoco/index.md) |

> Nota: le 4 pagine indipendenti dei micro-laboratori CS123 (PD / FK / IK) e di calibrazione estrinseca offrono attualmente solo l'interfaccia in cinese. Tutti e 9 i laboratori multilingue integrati (`RuaSafetyPlayground`, `ActionChunkingPlayground`, `TriRateTimelinePlayground`, `LipmBalancePlayground`, `BimanualImpedancePlayground`, `VlnTopoPlayground`, `RekepConstraintPlayground`, `SafetyEnvelopePlayground` e `QuaddleSimulator`) oltre al laboratorio di simulazione online supportano la traduzione del sito con cataloghi UI EN e IT completi (il testo della pagina del corso Quaddle è tradotto in inglese, mentre in italiano ricade ancora sul cinese).

<a id="pure-cpu-reproducible-python-sandbox-matrix"></a>

## 💻 Matrice di sandbox Python riproducibili solo CPU

Tutte le sandbox girano direttamente su una CPU portatile. La tabella **distingue rigorosamente le sandbox senza dipendenze esterne (sola libreria standard Python 3 — 10 suite per 135 test unitari verificati in questo repo) da quelle con dipendenze leggere (MuJoCo + NumPy)**:

| Sandbox | Dipendenze | Test unitari | Verifica chiave e comandi rapidi | Guida / Codice |
| :--- | :--- | :---: | :--- | :--- |
| **`rua-mcp-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **25 OK** | Pick-and-place a 20 Hz, 10 scenari di guasto, limiti di frenata, isolamento `UNKNOWN_STATE`, Policy Graph e MCP `--stdio`: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Codice](codes/practices/robot-arm/rua-mcp-sandbox) |
| **`rekep-constraint-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **11 OK** | Attacco rigido 2D `SE(2)`, LM smorzato multi-start e aggiramento anti-tunneling sul punto medio, rifiuto conflitti, `NaN` fail-closed e monitoraggio backtracking con isteresi/interruttore (**con console browser dedicata** `RekepConstraintPlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [Console](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground) · [Codice](codes/practices/robot-arm/rekep-constraint-sandbox) |
| **`safety-envelope-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **16 OK** | Inviluppo di sicurezza fisico a 100 Hz (inversione chiusa SSM, forza/pressione d'urto a due corpi e schiacciamento, inerzia riflessa, guasto decelerazione, caduta da ritardo freno e ripristino rigoroso E-stop, **con console browser dedicata** `SafetyEnvelopePlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [Console](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground) · [Codice](codes/practices/robot-arm/safety-envelope-sandbox) |
| **`cbf-safety-filter-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **12 OK** | Filtro di sicurezza CBF-QP 2D a livello di velocità a 100 Hz per punto materiale (dischi e bordi scatola, deriva opzionale e saturazione attuatore, proiezione chiusa a singolo vincolo e KKT esatto 2D a insieme attivo, stallo simmetrico con due ostacoli e inammissibilità reale `fail-closed`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) · [Codice](codes/practices/robot-arm/cbf-safety-filter-sandbox) |
| **`bimanual-impedance-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **11 OK** | Catena chiusa bimanuale 6-DoF a 500 Hz, pseudo-inversa pesata invariante `m/mm`, clamping nello spazio nullo e recupero da slittamento (**con console browser dedicata** `BimanualImpedancePlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Console](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground) · [Codice](codes/practices/robot-arm/bimanual-impedance-sandbox) |
| **`deformable-cloth-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **12 OK** | Tessuto 3D massa-molla (strutturali/taglio/flessione), traiettoria di piegatura su due angoli, confronto Eulero esplicito vs semi-implicito (simplettico) e rilevamento sovra-allungamento/divergenza energetica/`NaN`/`Inf`: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [VLA cap. 18](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [Codice](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **`vln-topo-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **12 OK** | Mappatura topologica incrementale, blocchi dinamici, Dijkstra con `heapq`, punteggio frontiere penalizzato, guardia `AntiLoopVerifier` e arresto onesto (**con console browser dedicata** `VlnTopoPlayground`): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --scenario all --strategy all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Console](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground) · [Codice](codes/practices/mobile-manipulation/vln-topo-sandbox) |
| **`sensor-sync-calib-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **14 OK** | Deriva affine del clock con esclusione MAD/Huber dei picchi di scheduling, interpolazione lineare limitata, `SE(3)`/REP-103 e rilevamento analitico del fold-back Brown-Conrady, osservabilità `AX=XB` e guardia geodetica `SO(3)`: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Codice](codes/practices/mobile-manipulation/sensor-sync-calib-sandbox) |
| **`lipm-capture-point-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **12 OK** | Confronto ZOH esatto vs RK4, caviglia / anca CMP limitata / passi multipli, soglia di Hopf da ritardo FIFO e criterio circolare del cono di attrito: `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Codice](codes/practices/humanoid/lipm-capture-point-sandbox) |
| **`sysid-actuator-sandbox`** | **Zero dipendenze** (stdlib Python 3) | **10 OK** | SysID attuatore QDD/CC 1-DoF (allineamento al punto medio ZOH, maschera di saturazione, regressione ridge normalizzata per colonne e diagnostica del numero di condizionamento Jacobi `3×3`, scansione ritardo `[0, d_max]`, rifiuto di scarsa eccitazione e verifica PD+FF ad anello chiuso su hold-out): `python3 -m unittest discover -s tests` · `python3 run_sandbox.py --experiment all` | [Guida](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.md) · [Codice](codes/practices/quadruped/sysid-actuator-sandbox) |
| **`servo-gait-cmaes`** | **Dipendenze leggere** (`mujoco>=3.7` + `numpy`, ecc.) | **5 casi** | CPG Fourier 31D + CMA-ES in puro NumPy, 100 prove di stress su coppia-velocità / gioco / calo tensione / carico termico RMS: `pytest -q tests/test_servo_gait.py` · `search_gait.py` / `stress_test.py` | [Guida (ZH)](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Codice](codes/practices/quadruped/servo-gait-cmaes) |

> [!NOTE]
> **Perimetro di verifica:** le 10 sandbox in sola libreria standard (**135 test unitari** totali) passano in modo deterministico con `python3 -m unittest discover` (~`13.95 s` complessivi) per verificare contratti di interfaccia, ottimizzazione a vincoli, intuizione semplificata sull'inviluppo di sicurezza, filtraggio CBF-QP 2D, conservazione numerica, stabilità degli integratori, deriva di clock/geometria estrinseca, diagnostica SysID dell'attuatore, macchine a stati e meccanica semplificata; `servo-gait-cmaes` (**5** casi `pytest` in `tests/test_servo_gait.py`) richiede MuJoCo 3.x + NumPy (es. riusando il `.venv` di CS123). Le sandbox CPU **non sostituiscono** motori dedicati PBD/XPBD/FEM per corpi deformabili, la simulazione completa di contatto multi-corpo rigido, l'addestramento GPU o la certificazione su banco / PLC di sicurezza certificato / STO dell'hardware reale.

## 🗺️ Mappa panoramica del corso

```mermaid
flowchart TB
    subgraph L0["1. Introduzione e hub risorse"]
        INTRO["Intro 1-7 · Risorse (Articoli / Dati / OSS / Strumenti) · Roadmap · Manuale debug"]
    end

    subgraph L1["2. Percezione, controllo e base ingegneristica"]
        SENS["VLM 0-6 (EN/IT) · Calibrazione · Visuo-tattile e mani destrezza"]
        CTRL["Controllori 1-9 · PID / LQR / MPC / Impedenza / Pinocchio·Crocoddyl·cuRobo"]
        ENG["Simulatori 1-7 (incl. GPU / Newton e benchmark) · ROS 2 · Ecosistema hardware e sicurezza 1-3 · CAN e MCU"]
    end

    subgraph L2["3. Decisione e architetture di frontiera"]
        RL["RL per robotica 1-13 · HIL-SERL / RLPD · Imitazione e guida rapida"]
        VLA["VLA cap. 1-22 · RTC / Tri-frequenza (10,13) · OSS (14) · Bimanuali/Cross-Emb/Tattili/Tessuti/Ragionamento/Post-add. RL/3D e Memoria/Chunking adattivo (15-22)"]
        WM["Modelli del mondo 0 e 2-7 · DreamerV3 / CarDreamer · Video/3DGS Real2Sim · Valutazione fisica · WAM / V-JEPA 2-AC · Simulatori RL / Surrogati"]
        RUA["RUA cap. 0-8 · Runtime e sicurezza · ROS 2 MCP · Multi-robot · Pianificazione a vincoli · Harness real-time/RUABench · SafeVLA/CBF"]
    end

    subgraph L3["4. Progetti, laboratori interattivi e sandbox CPU"]
        LEGGED["Quadrupedi / bipedi / umanoidi · G1 · frontiere WBC e teleoperazione a corpo intero/HOI · MicroDuck / Flamingo / CS123 / Quaddle / SysID"]
        MOB["Manipolazione mobile · SLAM / Nav2 / VLN e modelli fondazionali / Sandbox topologica e calibrazione / Whole-body"]
        ARM["Bracci e data flywheel · LeRobot / MimicGen·BEHAVIOR-1K / ACT / RECAP / SO-101 / ReKep 2D / Inviluppo di sicurezza / CBF-QP / Console bimanuale e sandbox tessuti"]
        LAB["8 nuovi playground e lab online (9 multilingue integrati) · 10 sandbox zero-dep (135 test) · Ricerca andature CPU"]
    end

    L0 --> L1
    SENS --> VLA
    SENS --> WM
    SENS --> RUA
    CTRL --> RL
    CTRL --> VLA
    ENG --> WM
    ENG --> RUA
    RL --> LEGGED
    VLA --> ARM
    VLA --> MOB
    WM --> ARM
    RUA --> MOB
    RUA --> LAB
    L1 --> LEGGED
    L1 --> MOB
```

## 🚀 Pilastri principali e approfondimenti di frontiera

| Pilastro | Contenuti chiave e perimetro di verifica | Accessi diretti |
| :--- | :--- | :--- |
| **Stack RUA e Agentic Robotics (cap. 0–8)** | I cap. 0–8 coprono il passaggio da VLA a RUA, runtime e sicurezza, `Building / Evolving`, **bridge MCP nativo per ROS 2**, **orchestrazione multi-robot / grafi di scena condivisi**, **pianificazione a vincoli Code as Policies / MOKA / ReKep**, **harness in tempo reale / benchmark dinamico RUABench** e **allineamento di sicurezza / barriere anti-jailbreak / CBF (SafeVLA / RoboGuard / OSCBF / VLSA / AlphaAdj)**; affiancati dalla sandbox braccio stdlib (**25 test unitari**), dalla **sandbox vincoli ReKep 2D** (11 test unitari + console `RekepConstraintPlayground`), dalla **sandbox filtro di sicurezza CBF-QP** (12 test unitari), Policy Graph e `RuaSafetyPlayground` | [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [ROS 2 MCP](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [Multi-robot](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. Pianificazione a vincoli](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. Harness real-time e RUABench](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. Allineamento di sicurezza e CBF](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md) · [Sandbox MCP](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Sandbox ReKep 2D](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [Sandbox CBF-QP](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) |
| **VLA cap. 1–22 · Bimanuali / cross-embodiment / tattili / deformabili / ragionamento spaziale / post-addestramento RL / 3D e memoria / chunking adattivo** | Da RT-1/2, OpenVLA, ACT, Diffusion Policy, π₀–π₀.₇ e RTC (`ActionChunkingPlayground`) al cap. 13 tri-frequenza (`TriRateTimelinePlayground`), al cap. 14 open-weights e ai nuovi **cap. 15 bimanuali e loco-manipulation**, **cap. 16 video umani e cross-embodiment**, **cap. 17 VLA visuo-tattili e force-aware** (`Sparsh / ForceVLA / Tactile-VLA`), **cap. 18 manipolazione di oggetti deformabili** (SoftGym / GarmentLab / DexGarmentLab), **cap. 19 VLA con ragionamento spaziale e nuova generazione open source** (MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6, WALL-OSS-0.5), **cap. 20 frontiere del post-addestramento RL per VLA** (SimpleVLA-RL / RLinf / RLinf-VLA / GRPO), **cap. 21 VLA con rappresentazione spaziale 3D, diffusione cross-embodiment e memoria a lungo orizzonte** (SpatialVLA, PointVLA, BridgeVLA / ++, RDT2, MemoryVLA / ++ / SimpleMemVLA) e **cap. 22 VLA con chunking adattivo e correzione asincrona in tempo reale** (A2C2, AAC, Knowing When to Stop, GeoAAC, CA³C, VLA-Rolling); affiancati dalla **sandbox di impedenza bimanuale stdlib (11 test unitari, incl. `BimanualImpedancePlayground`)** e dalla **sandbox tessuti stdlib (12 test unitari)** | [Guida VLA](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [Cap. 13 Tri-frequenza](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [Cap. 14 OSS](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [Cap. 15 Bimanuali](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/15.bimanual-and-loco-manipulation.md) · [Cap. 16 Cross-emb](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [Cap. 17 Tattili](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/17.tactile-and-force-aware-vla.md) · [Cap. 18 Deformabili](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [Cap. 19 Ragionamento spaziale](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [Cap. 20 Post-addestramento RL](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/20.vla-rl-post-training.md) · [Cap. 21 VLA 3D e memoria](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [Cap. 22 Chunking adattivo](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [Sandbox bimanuale](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Sandbox tessuti](codes/practices/robot-arm/deformable-cloth-sandbox) |
| **Modelli del mondo (cap. 0 e 2–7), valutazione fisica, WAM e simulatori RL** | Confronto tra RSSM latente (DreamerV3 / CarDreamer), diffusione video condizionata alle azioni e allineamento 3DGS Real-to-Sim a doppio motore (cap. 1 rassegna e mappa solo in cinese); il cap. 5 analizza le allucinazioni da prior di Internet e confronta le pipeline **RoboScape / WorldEval / dWorldEval**; il cap. 6 scompone il paradigma unificato dei modelli mondo-azione (WAM) con **V-JEPA 2-AC / Cosmos Policy / DreamZero**; il cap. 7 approfondisce **DreamDojo / Ctrl-World / WoVR / GigaWorld-1 e WMBench** su azioni latenti continue, memoria condizionata alla posa, KIR/PACE e roadmap sulla fedeltà all'azione | [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [Cap. 1 Rassegna e mappa (ZH)](docs/foundations/world-model/1.survey-and-map.md) · [Cap. 4 Video e 3DGS](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [Cap. 5 Valutazione fisica](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/5.world-model-eval-and-physics.md) · [Cap. 6 WAM e V-JEPA 2-AC](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/6.world-action-models-and-vjepa2.md) · [Cap. 7 Simulatori RL e surrogati di valutazione](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/7.world-models-as-rl-simulators.md) |
| **Simulatori GPU moderni, benchmark Newton, hardware open source e sicurezza fisica** | Simulazione cap. 6 confronta MuJoCo Playground / MJWarp, Isaac Lab (PhysX / Newton), Genesis e NVIDIA Cosmos; **il cap. 7 approfondisce il motore differenziabile multi-risolutore Newton (Warp + OpenUSD + Kamino, ecc.), i benchmark VLABench / RoboMME / RoboChallenge (Table30 / V2) e il ciclo ibrido Real2Sim2Real**; Hardware cap. 1–3 coprono attuatori/teleoperazione/CAN-FD ed EtherCAT, ISO 10218-1/2:2025, checklist STO/FTA e quattro ecosistemi hardware open source (ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite); affiancati dalla **sandbox inviluppo di sicurezza fisico stdlib (16 test unitari + console `SafetyEnvelopePlayground`)** e dalla **sandbox filtro di sicurezza CBF-QP (12 test unitari)** | [Simulatori GPU](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [Newton e benchmark](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [Attuatori e bus](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [Sicurezza fisica e FTA](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [Ecosistema hardware open source](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [Sandbox sicurezza](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [Sandbox CBF-QP](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) |
| **Stack di controllo ottimo e pianificazione del moto (Controllori 1–9: Pinocchio / Crocoddyl / cuRobo)** | Collega ingegneria del PID, LQR, inseguimento di traiettoria, MPC, controllo d'impedenza/forza e integrazione `ros2_control`; **il cap. 9 approfondisce Pinocchio (dinamica dei corpi rigidi e derivate analitiche del primo ordine su gruppi di Lie), Crocoddyl (MPC multi-contatto DDP / FDDP / BoxFDDP) e NVIDIA cuRobo (FK/IK parallela su GPU, campi di collisione Mesh/TSDF/ESDF e traiettorie B-spline a minimo jerk senza collisioni)** — confini di responsabilità, matrice di scelta e trappole ingegneristiche (scheletri API concettuali, zero benchmark inventati) | [Guida controllori](i18n/it/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [9. Stack di controllo ottimo e pianificazione](i18n/it/docusaurus-plugin-content-docs/current/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [Basi MoveIt 2 (ZH)](docs/foundations/robotics-and-ros2/10.moveit2_basics.md) |
| **Modelli fondazionali WBC umanoidi, teleoperazione a corpo intero/HOI e sandbox LIPM** | Analizza **HOVER / ExBody2 / ASAP / GEAR-SONIC** per il controllo whole-body e l'allineamento dinamico, nonché **OmniH2O / TWIST / TWIST2 / AMO / CLONE / HDMI** dallo studio MoCap al controllo portatile VR/MR ad anello chiuso fino all'interazione da video monoculare senza teleoperazione; affiancato dalla **sandbox LIPM + Capture Point stdlib (12 test unitari)** e dal laboratorio `LipmBalancePlayground` | [Frontiere WBC](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [Teleoperazione a corpo intero e HOI](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [Sandbox LIPM](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Unitree G1 (ZH)](docs/practices/humanoid/unitree-g1/index.md) |
| **VLM cap. 0–6 (trilingui) e percezione visuo-tattile** | Percorso completo Transformer → LLM → ViT → allineamento visivo → fusione multimodale → VLM→VLA (tutti e 7 i doc trilingui), collegato a calibrazione cap. 1–4, alla **sandbox di sincronizzazione e calibrazione estrinseca stdlib (14 test unitari)** e alla manipolazione destrezza GelSight / DIGIT | [Intro VLM](i18n/it/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [VLM→VLA](i18n/it/docusaurus-plugin-content-docs/current/foundations/vlm/6.vlm_to_vla.md) · [Visuo-tattile](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Calibrazione e sim2real](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Sandbox sync e calibrazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) |
| **Manuale di debug, data flywheel e hub risorse** | Il **Manuale di debug e diagnosi dei guasti** offre alberi decisionali di triage e test di isolamento minimo per cinque guasti frequenti (oscillazioni, prese a vuoto, perdita di contesto, instabilità Sim2Real, reward hacking), insieme al data flywheel LeRobot, **all'espansione procedurale di traiettorie MimicGen / DexMimicGen e al benchmark domestico a lungo orizzonte BEHAVIOR-1K**, e all'hub risorse rinnovato | [Manuale debug](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md) · [Data flywheel](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [Espansione automatica e BEHAVIOR-1K](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [Hub risorse](i18n/it/docusaurus-plugin-content-docs/current/introduction/resources/index.md) |
| **Manipolazione mobile (SLAM / Nav2 / VLN / Modelli fondazionali / Whole-Body)** | Architettura a quattro livelli: SLAM Toolbox + Costmap + Nav2, VLN a vocabolario aperto, **frontiere modelli fondazionali VLN** (NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1 DualVLN), **sandbox topologica VLN anti-ciclo stdlib (12 test unitari + console `VlnTopoPlayground`)**, **sandbox di sincronizzazione e calibrazione stdlib (14 test unitari)** e cinematica differenziale accoppiata base–braccio | [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) · [SLAM / Nav2](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [Modelli fondazionali VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [Sandbox topologica VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Sandbox sync e calibrazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Cooperazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md) |
| **Quadrupedi Sim2Sim / Sim2Real e andature su CPU** | Allineamento tra motori fisici (Isaac Lab / MJX / SB3 → MuJoCo / stack ufficiale / WASM), checklist hardware in 5 fasi con arresto di emergenza, **sandbox SysID attuatore stdlib (10 test unitari)** e **CPG Fourier 31D + CMA-ES (5 casi pytest)** con 100 prove di stress attuatori | [Guida Sim2Sim](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [Sandbox SysID attuatore](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.md) · [Andature CPU (ZH)](docs/practices/quadruped/servo-gait-cmaes/index.md) |

## 🎬 Demo in evidenza

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/unitree-g1/index.md">
        <img src="docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif" height="200" alt="Umanoide Unitree G1 12-DoF che cammina e recupera una spinta laterale da 0,55 m/s in MuJoCo" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/unitree-g1/index.md">Unitree G1 · Umanoide 12-DoF (ZH)</a></b><br/>Politica LSTM · Sim2Sim e recupero da spinta</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/amd/microduck-rl/index.md">
        <img src="docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif" height="200" alt="Riproduzione della camminata stabile del bipede MicroDuck" />
      </a>
      <br/><sub><b><a href="docs/practices/amd/microduck-rl/index.md">MicroDuck RL · Camminata bipede (ZH)</a></b><br/>mjlab + MuJoCo Warp · PPO parallelo (ROCm / CUDA)</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">
        <img src="assets/hero_swarm.gif" height="200" alt="Robot ruote-zampe Flamingo simulati in parallelo su Isaac Lab" />
      </a>
      <br/><sub><b><a href="docs/practices/humanoid/flamingo-isaaclab/0.intro.md">Flamingo · RL parallelo ruote-zampe (ZH)</a></b><br/>Isaac Lab · Equilibrio dinamico e PPO / CaT</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/quadruped/cs123/0.intro.md">
        <img src="docs/practices/quadruped/cs123/figs/lab8_ball_chase.gif" height="200" alt="Quadrupede CS123 con percezione visiva e inseguimento palla" />
      </a>
      <br/><sub><b><a href="docs/practices/quadruped/cs123/0.intro.md">Quadrupede da zero (ZH)</a></b><br/>MuJoCo + andature RL + inseguimento visivo</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/quaddle/index.md">
        <img src="docs/practices/vla/quaddle/figs/quaddle_L2_nav_silky50.gif" height="200" alt="Robot Quaddle in navigazione end-to-end SmolVLA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/quaddle/index.md">Quaddle · Navigazione SmolVLA (ZH)</a></b><br/>10 GB VRAM · Controllo VLA e andatura CPG</sub>
    </td>
    <td align="center" width="33%">
      <a href="i18n/it/docusaurus-plugin-content-docs/current/practices/amd/pupper-control/intro.md">
        <img src="docs/practices/amd/pupper-control/figs/rocm-command-demo.gif" height="200" alt="Quadrupede Pupper addestrato su AMD ROCm" />
      </a>
      <br/><sub><b><a href="i18n/it/docusaurus-plugin-content-docs/current/practices/amd/pupper-control/intro.md">AMD ROCm · Locomozione quadrupede</a></b><br/>GPU Radeon nativa · Inseguimento di velocità</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="docs/practices/vla/recap/index.md">
        <img src="docs/practices/vla/recap/videos/state_030_success_value.gif" height="200" alt="π0.5 + RECAP manipolazione a lungo orizzonte e curva di valore in LIBERO" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/recap/index.md">π₀.₅ + RECAP · VLA lungo orizzonte (ZH)</a></b><br/>Benchmark LIBERO · Valore e post-addestramento RL</sub>
    </td>
    <td align="center" width="33%">
      <a href="docs/practices/vla/act/index.md">
        <img src="docs/practices/vla/act/figs/act_50k_success.gif" height="200" alt="ACT trasferisce un blocco tra due bracci in simulazione ALOHA" />
      </a>
      <br/><sub><b><a href="docs/practices/vla/act/index.md">ACT · Trasferimento bimanuale ALOHA (ZH)</a></b><br/>Imitazione a blocchi · Valutazione MuJoCo</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/rebot_act_training.gif" height="200" alt="Braccio ReBot-Act con politica ACT su hardware reale" />
      <br/><sub><b>ReBot-Act · Imitazione su robot reale</b><br/>Braccio fisico · Prelievo e posa visivi</sub>
    </td>
  </tr>
</table>

> Scopri altri progetti su quadrupedi, bipedi, bracci e AMD ROCm nei **[Progetti →](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices)**, oppure prova 7 robot live—Unitree Go2, umanoidi Unitree G1 / H1 / H1-2, Pupper v3, MicroDuck e Quaddle—in 4 arene fisiche con 4 sfondi a 360° e test di spinta nel browser nella **[Simulazione →](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation)**.

<a id="course-outline"></a>

## 🗂️ Contenuti del corso

Il corso è organizzato nelle quattro sezioni principali del sito (usa la versione web per ricerca, demo interattive e copia in Markdown):

| Sezione | Quando usarla | Contenuti principali | Link |
| :--- | :--- | :--- | :--- |
| **🧭 Introduzione** | All'inizio, per la visione d'insieme | Concetti, storia, abilità, piattaforme, sfide, tecnologie, profili professionali, roadmap e risorse | [Leggi online](https://datawhalechina.github.io/dive-into-embodied-ai/it/docs/introduction/intro) · [Indice repo](i18n/it/docusaurus-plugin-content-docs/current/introduction/intro.md) |
| **📐 Fondamenti** | Per chiarire i principi quando serve | Cervello (RL 1–13 / VLA 1–22 / Modelli del mondo 0 e 2–7 / RUA 0–8), Cervelletto (Controllori 1–9), Percezione (VLM 0–6 EN/IT / calibrazione / visuo-tattile), Ingegneria (simulazione 1–7 / ROS 2 / ecosistema hardware e sicurezza fisica 1–3 / CAN &amp; MCU) | [Hub fondamenti](https://datawhalechina.github.io/dive-into-embodied-ai/it/foundations) · [Mappa](i18n/it/docusaurus-plugin-content-docs/current/foundations/intro.md) |
| **🛠️ Progetti** | Per eseguire codice e risolvere compiti reali | **10 sandbox stdlib (135 test unitari)**, manuale di debug e data flywheel, Unitree G1 · frontiere WBC e teleoperazione a corpo intero/HOI, quadrupedi (CS123 / Go2 MJX / Quaddle / andature CPU / sandbox SysID / Sim2Sim &amp; Sim2Real), bipedi e ruote-zampe (MicroDuck / Flamingo), **manipolazione mobile (SLAM / Nav2 / VLN e modelli fondazionali / sandbox calibrazione / cooperazione)**, bracci e VLA, SO-101 e AMD ROCm | [Hub progetti](https://datawhalechina.github.io/dive-into-embodied-ai/it/practices) · [Panoramica](i18n/it/docusaurus-plugin-content-docs/current/practices/intro.md) |
| **🎮 Simulazione** | Per provare subito senza configurazione | Politiche apprese Go2, umanoidi G1 / H1 / H1-2, Pupper v3 e MicroDuck con test di spinta, Quaddle continuo e 46 abilità, più 8 nuovi playground / 9 laboratori multilingue integrati (vedi [guida modelli](simulation/README.it.md)) | [Apri nel browser](https://datawhalechina.github.io/dive-into-embodied-ai/it/simulation) · [Matrice lab](#zero-setup-browser-interactive-labs) |

<details open>
<summary>Collegamenti rapidi ai capitoli e a tutti i progetti</summary>

- **Introduzione, risorse e manuale**: [1. Che cos'è l'IA incarnata](i18n/it/docusaurus-plugin-content-docs/current/introduction/1.what-is-embodied-ai.md) · [2. Breve storia](i18n/it/docusaurus-plugin-content-docs/current/introduction/2.history.md) · [3. Abilità robotiche](i18n/it/docusaurus-plugin-content-docs/current/introduction/3.tasks-and-skills.md) · [4. Piattaforme](i18n/it/docusaurus-plugin-content-docs/current/introduction/4.embodiments.md) · [5. Sfide principali](i18n/it/docusaurus-plugin-content-docs/current/introduction/5.challenges.md) · [6. Tecnologie e moduli](i18n/it/docusaurus-plugin-content-docs/current/introduction/6.tech-stack.md) · [7. Profili professionali](i18n/it/docusaurus-plugin-content-docs/current/introduction/7.careers.md) · [Risorse](i18n/it/docusaurus-plugin-content-docs/current/introduction/resources/index.md) · [Roadmap IA incarnata](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-ai-roadmap.md) · [Manuale di debug e guasti](i18n/it/docusaurus-plugin-content-docs/current/overview/embodied-debugging-playbook.md)
- **Fondamenti (Cervello e frontiera)**: [Rinforzo (RL, cap. 1–13)](i18n/it/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/1.intro.md) · [13. HIL-SERL e RLPD: RL online su robot reale](i18n/it/docusaurus-plugin-content-docs/current/foundations/rl-for-robotics/13.hil-serl-and-online-robot-rl.md) · [VLA (cap. 1–22)](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/vla-intro.md) · [10. RTC e console](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/10.rtc_realtime_execution.md) · [13. Tri-frequenza e console](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md) · [14. VLA open-weights](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/14.open-weights-vla-and-humanoid-models.md) · [15. Bimanuali e loco-manip](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/15.bimanual-and-loco-manipulation.md) · [16. Video umani e cross-emb](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/16.human-video-and-cross-embodiment-data.md) · [17. VLA visuo-tattili e forza (Sparsh / ForceVLA / Tactile-VLA)](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/17.tactile-and-force-aware-vla.md) · [18. Oggetti deformabili](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/18.deformable-object-manipulation.md) · [19. VLA con ragionamento spaziale](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/19.action-reasoning-and-nextgen-open-vlas.md) · [20. Frontiere del post-addestramento RL per VLA (SimpleVLA-RL / RLinf / GRPO)](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/20.vla-rl-post-training.md) · [21. VLA 3D, diffusione cross-embodiment e memoria](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/21.spatial-3d-and-memory-vlas.md) · [22. Chunking adattivo e correzione asincrona VLA](i18n/it/docusaurus-plugin-content-docs/current/foundations/vla/22.adaptive-action-chunking-and-correction.md) · [Modelli del mondo (cap. 0 e 2–7)](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/0.intro.md) · [1. Rassegna e mappa (ZH)](docs/foundations/world-model/1.survey-and-map.md) · [4. Video e 3DGS Real-to-Sim](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/4.video-world-models-and-real2sim.md) · [5. Valutazione fisica](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/5.world-model-eval-and-physics.md) · [6. WAM e V-JEPA 2-AC](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/6.world-action-models-and-vjepa2.md) · [7. Simulatori RL e surrogati di valutazione (DreamDojo / Ctrl-World / WoVR / GigaWorld-1)](i18n/it/docusaurus-plugin-content-docs/current/foundations/world-model/7.world-models-as-rl-simulators.md) · [RUA e Agentic Robotics (cap. 0–8)](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/0.intro.md) · [4. Bridge MCP nativo ROS 2](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/4.ros2-mcp-and-skill-servers.md) · [5. Orchestrazione multi-robot](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/5.multi-robot-rua-orchestration.md) · [6. Pianificazione a vincoli (Code as Policies / MOKA / ReKep)](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/6.constraint-and-code-as-policies.md) · [7. Harness real-time e RUABench](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/7.realtime-rua-harnesses-and-benchmarks.md) · [8. Allineamento di sicurezza e CBF (SafeVLA / RoboGuard / OSCBF / VLSA)](i18n/it/docusaurus-plugin-content-docs/current/foundations/agentic-robotics/8.safety-alignment-and-cbf-guardrails.md)
- **Fondamenti (Controllo, percezione e ingegneria)**: [Controllori (cap. 1–9)](i18n/it/docusaurus-plugin-content-docs/current/foundations/controllers/intro.md) · [9. Stack di controllo ottimo e pianificazione](i18n/it/docusaurus-plugin-content-docs/current/foundations/controllers/9.optimal-control-and-motion-gen-stack.md) · [VLM e visione (cap. 0–6 EN/IT)](i18n/it/docusaurus-plugin-content-docs/current/foundations/vlm/0.intro.md) · [6. VLM→VLA](i18n/it/docusaurus-plugin-content-docs/current/foundations/vlm/6.vlm_to_vla.md) · [Percezione e tatto](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/placeholder.md) · [Calibrazione e sim2real (cap. 1–4)](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/1.sensor-calibration-sim2real.md) · [Visuo-tattile e mani destrezza](i18n/it/docusaurus-plugin-content-docs/current/foundations/perception/tactile-and-dexterous-manipulation.md) · [Simulazione (cap. 1–7)](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/1.intro.md) · [6. Simulatori GPU e modelli del mondo](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/6.gpu-simulators-and-world-models.md) · [7. Fisica differenziabile Newton e benchmark](i18n/it/docusaurus-plugin-content-docs/current/foundations/simulation/7.newton-physics-and-nextgen-benchmarks.md) · [ROS 2](i18n/it/docusaurus-plugin-content-docs/current/foundations/robotics-and-ros2/0.intro.md) ([codice](codes/foundations/robotics-and-ros2/README.it.md)) · [Meccanica](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/placeholder.md) · [1. Attuatori, teleoperazione e bus](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/1.actuators-teleop-and-bus-architecture.md) · [2. Sicurezza fisica e FTA](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/2.physical-safety-and-fault-trees.md) · [3. Ecosistema hardware open source](i18n/it/docusaurus-plugin-content-docs/current/foundations/hardware/3.open-source-hardware-ecosystem.md) · [CAN e MCU (ZH)](docs/foundations/communication/can-mcu.md)
- **Umanoidi e bipedi**: [Unitree G1 umanoide RL (ZH)](docs/practices/humanoid/unitree-g1/index.md) · [MicroDuck RL e salto (ZH)](docs/practices/humanoid/microduck-rl/index.md) · [Flamingo ruote-zampe (ZH)](docs/practices/humanoid/flamingo-isaaclab/0.intro.md) · [Equilibrio dinamico](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/placeholder.md) · [Sandbox equilibrio LIPM (12 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/balance-control/lipm-sandbox.md) · [Motion tracking](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/placeholder.md) · [Modelli fondazionali WBC](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/wbc-foundation-models.md) · [Teleoperazione a corpo intero e HOI (OmniH2O / TWIST2 / AMO / CLONE / HDMI)](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.md) · [Pianificazione compiti](i18n/it/docusaurus-plugin-content-docs/current/practices/humanoid/task-planning-demo/placeholder.md)
- **Quadrupedi e manipolazione mobile**: [CS123 quadrupede (ZH)](docs/practices/quadruped/cs123/0.intro.md) · [Ricerca andature su CPU (ZH, 5 casi)](docs/practices/quadruped/servo-gait-cmaes/index.md) · [Go2 RL MJX](i18n/it/docusaurus-plugin-content-docs/current/practices/amd/unitree-rl-mjx/index.md) · [Quaddle: 46 abilità e skill](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/controller-skills.md) · [Quaddle: miglioramenti e limiti](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/quaddle-mujoco/optimization.md) · [petoi at family](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/petoi-at-family/index.md) · [Guida Sim2Sim](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2sim/placeholder.md) · [Guida Sim2Real](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/placeholder.md) · [Sandbox SysID attuatore (10 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/quadruped/sim2real-guide/sysid-sandbox.md) · [Manipolazione mobile](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/placeholder.md) ([SLAM / Nav2](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/navigation-basics/placeholder.md) · [VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/placeholder.md) · [Modelli fondazionali VLN](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.md) · [Sandbox topologica VLN (12 test + console)](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/vision-language-nav/topo-sandbox.md) · [Sandbox sincronizzazione e calibrazione (14 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/sensor-sync-calib-sandbox/index.md) · [Cooperazione](i18n/it/docusaurus-plugin-content-docs/current/practices/mobile-manipulation/mobile-manip-demo/placeholder.md))
- **Bracci, VLA e sezione AMD**: [Sandbox RUA MCP (25 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rua-mcp-sandbox/index.md) · [Sandbox vincoli ReKep 2D (11 test + console)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/rekep-constraint-sandbox/index.mdx) · [Sandbox inviluppo di sicurezza fisico (16 test + console)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/safety-envelope-sandbox/index.mdx) · [Sandbox filtro di sicurezza CBF-QP (12 test)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/cbf-safety-filter-sandbox/index.md) · [Sandbox impedenza e forze bimanuali (11 test + console)](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/bimanual-impedance-sandbox/index.md) · [Sandbox tessuti solo CPU (12 test)](codes/practices/robot-arm/deformable-cloth-sandbox) · [Pick-and-place braccio MuJoCo](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/mujoco-arm-pick-place/index.md) · [Data flywheel e benchmark](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/placeholder.md) · [Generazione automatica di traiettorie e BEHAVIOR-1K](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.md) · [π₀.₅ + RECAP (ZH)](docs/practices/vla/recap/index.md) · [ACT bimanuale (ZH)](docs/practices/vla/act/index.md) · [Controllo braccio ROS 2](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/ros2-arm-control/placeholder.md) · [SO-101 + LeRobot](i18n/it/docusaurus-plugin-content-docs/current/practices/robot-arm/data-collection/so101-lerobot-real/index.md) · [Sezione AMD ROCm](i18n/it/docusaurus-plugin-content-docs/current/practices/amd/intro.md)

</details>

## 👥 Gruppi di studio

Datawhale organizza periodicamente gruppi di studio aperti attorno a questo corso, raccogliendo nel repository percorsi, guide ai capitoli e materiali man mano che vengono avviati.

- **Resta aggiornato**: aggiungi **Star / Watch** a questo repository oppure segui **Datawhale su WeChat** in fondo alla pagina per le prossime iscrizioni.
- **Inizia subito in autonomia**: segui il percorso in tre passi o la tabella hardware qui sopra e apri una [Issue su GitHub](https://github.com/datawhalechina/dive-into-embodied-ai/issues) per domande o proposte di nuovi temi.

## 💻 Anteprima locale

```bash
sh local-build.sh
```

Apri l'URL mostrato nel terminale per visualizzare il sito; premi `Ctrl+C` per fermare il server. Consulta la [guida ai contributi](CONTRIBUTING.md#本地预览) (in cinese) per i dettagli.

## ⭐ Storico delle stelle

<p align="center">
  <a href="assets/star-history.svg">
    <img src="assets/star-history.svg" width="900" alt="Storico delle stelle di Dive into Embodied AI" />
  </a>
</p>

## 🙌 Come contribuire

Qualsiasi contributo è benvenuto, sia da chi sta iniziando sia da chi lavora su simulazione, algoritmi o hardware:

- **Correzioni e suggerimenti**: se trovi errori in formule, codice, link o testo, apri una [Issue](https://github.com/datawhalechina/dive-into-embodied-ai/issues) o una PR.
- **Tutorial e progetti**: aiuta ad ampliare i temi aperti o proponi nuovi esperimenti di simulazione, riproduzioni di articoli, guide su robot reali o modelli per la simulazione online.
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

<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/"><img alt="Licenza Creative Commons" src="https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-64748b?style=flat-square" /></a>

Quest'opera è distribuita con licenza [Creative Commons Attribuzione-NonCommerciale-CondividiAlloStessoModo 4.0 Internazionale](http://creativecommons.org/licenses/by-nc-sa/4.0/).
