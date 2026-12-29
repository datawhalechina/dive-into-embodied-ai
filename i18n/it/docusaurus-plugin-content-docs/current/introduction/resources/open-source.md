---
title: "Progetti open source"
description: "Raccolta per dominio di framework VLA e imitation learning, toolkit per agenti RUA e ecosistema di bridge ROS 2 MCP (chiarendo l'assenza di un unico repository ufficiale monopolistico), con link ai repository primari e ai tutorial del sito."
sidebar_position: 12
displayed_sidebar: introductionSidebar
---

# Progetti open source

Consulta repository originali, perimetro delle licenze open source e guide pratiche del sito per area tecnologica. Quando riproduci un risultato, registra sempre **commit del codice, versione del dataset, versione dei pesi pre-addestrati e relative licenze**, evitando di equiparare automaticamente la licenza del codice alla licenza commerciale dei pesi.

## Framework VLA e di apprendimento per imitazione \{#vla-frameworks}

<div className="wide-table">

| Progetto | Posizionamento e punti chiave dell'ecosistema | Fonti primarie | Nel sito |
| :--- | :--- | :--- | :--- |
| **LeRobot + `smolvla_base`** | Toolchain unificata con formato `LeRobotDataset`, addestramento multi-politica e deployment edge; `smolvla_base` offre pesi VLA leggeri Flow Matching (`Apache-2.0`) | [huggingface/lerobot](https://github.com/huggingface/lerobot) · [Documentazione ufficiale](https://huggingface.co/docs/lerobot) · [`lerobot/smolvla_base`](https://huggingface.co/lerobot/smolvla_base) | [Dispense LeRobot (attualmente in cinese)](/docs/practices/robot-arm/data-collection/lerobot-course) · [Cap. 14 §2 SmolVLA](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla) · [Addestramento SmolVLA su Quaddle (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/vla-training) |
| **OpenVLA** | Baseline open source da 7B per addestramento e fine-tuning di modelli VLA con predizione autoregressiva di token d'azione discreti | [openvla/openvla](https://github.com/openvla/openvla) · [Homepage del progetto](https://openvla.github.io/) | [Cap. 5: Riproduzione e scelte ingegneristiche di OpenVLA](/docs/foundations/vla/openvla_engineering) |
| **OpenVLA-OFT** | Ricetta ottimizzata per OpenVLA con decodifica parallela, action chunking, regressione continua e FiLM (OFT+); **attenzione: codice `MIT` non implica pesi base `MIT`** | [moojink/openvla-oft](https://github.com/moojink/openvla-oft) · [Homepage del progetto](https://openvla-oft.github.io/) | [Cap. 14 §3 OpenVLA-OFT](/docs/foundations/vla/open-weights-vla-and-humanoid-models#openvla-oft) |
| **openpi** | Pesi e implementazione di riferimento rilasciati da Physical Intelligence per π₀ / π₀.₅ / π₀-FAST, con esempi di fine-tuning, inferenza e client LIBERO | [Physical-Intelligence/openpi](https://github.com/Physical-Intelligence/openpi) | [Cap. 8 π₀](/docs/foundations/vla/pi0_foundation_model) · [Cap. 9 π₀.₅](/docs/foundations/vla/pi05_open_world) · [Cap. 10 RTC](/docs/foundations/vla/rtc_realtime_execution) · [Riproduzione π₀.₅ + RECAP (attualmente in cinese)](/docs/practices/vla/recap) |
| **Isaac-GR00T + `GR00T-WholeBodyControl`** | Codebase VLA umanoide a doppio sistema con adattatori cross-embodiment; distingue la baseline **`GR00T-N1-2B`** dalla successiva linea **`N1.7 + GEAR-SONIC`** (WBC a `50 Hz`) | [NVIDIA/Isaac-GR00T](https://github.com/NVIDIA/Isaac-GR00T) · [`nvidia/GR00T-N1-2B`](https://huggingface.co/nvidia/GR00T-N1-2B) · [NVlabs/GR00T-WholeBodyControl](https://github.com/NVlabs/GR00T-WholeBodyControl) | [Cap. 14 §4.3 Distinzione evolutiva](/docs/foundations/vla/open-weights-vla-and-humanoid-models#groot-n1-evolution) · [Estensioni whole-body Unitree G1 (attualmente in cinese)](/docs/practices/humanoid/unitree-g1/whole-body-extensions) |
| **ACT** | Codice originale di Action Chunking with Transformers per manipolazione bimanuale fine e simulazione ALOHA | [tonyzhaozh/act](https://github.com/tonyzhaozh/act) · [Homepage del progetto](https://tonyzhaozh.github.io/aloha/) | [Cap. 6 ACT](/docs/foundations/vla/act_action_chunking) · [Addestramento bimanuale ACT (attualmente in cinese)](/docs/practices/vla/act) |
| **Diffusion Policy** | Implementazione di riferimento per politiche visuomotorie a blocchi di azioni continue basate su diffusione condizionata | [real-stanford/diffusion_policy](https://github.com/real-stanford/diffusion_policy) · [Homepage del progetto](https://diffusion-policy.cs.columbia.edu/) | [Cap. 7 Diffusion Policy](/docs/foundations/vla/diffusion_policy) |

</div>

Nota per la scelta prima dell'adozione: i pesi derivati da Llama 2 su cui poggia OpenVLA-OFT e i pesi pre-addestrati della famiglia GR00T N1 sono soggetti ciascuno ai propri termini di licenza del modello, diversamente da SmolVLA in cui sia codice sia pesi adottano `Apache-2.0`; per il confronto puntuale delle clausole vedi [Cap. 14 §6–§7](/docs/foundations/vla/open-weights-vla-and-humanoid-models#selection-and-benchmark).

## Toolkit per RUA e robotica agentica \{#rua-and-agent-toolkits}

Involucri esecutivi e toolkit open source organizzati lungo i tre paradigmi **Acting / Building / Evolving** (per il confronto dettagliato dei meccanismi vedi [RUA Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison)):

<div className="wide-table">

| Progetto | Paradigma dominante e punti architetturali | Fonti primarie | Nel sito |
| :--- | :--- | :--- | :--- |
| **Berkeley BART** | Building + Evolving: include `RoboSimStudio` (Real2Sim), `Graph-as-Policy` (esporta nodi ROS 2 senza LLM online in deployment) e il benchmark a varianti `VABAR` | [BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit](https://github.com/BerkeleyAutomation/Berkeley-Agentic-Robotics-Toolkit) | [RUA Cap. 3 Building ed Evolving](/docs/foundations/agentic-robotics/building-and-evolving-agents) |
| **OpenRUA** | Acting (con Building leggero intra-episodio): modello minimale "workspace-as-harness" in cui un agente di codice generale interagisce direttamente con interfacce ROS 2 native e documentazione | [terminalworld/OpenRUA](https://github.com/terminalworld/OpenRUA) · [arXiv:2610.02459](https://arxiv.org/abs/2610.02459) | [RUA Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Fast-RUA** | Acting + Evolving: scarica i calcoli spaziali su strumenti 3D dedicati e applica SFT su traiettorie compatte + post-addestramento RL in simulazione a modelli open-weights per ridurre la latenza | [roboterax/Fast-RUA](https://github.com/roboterax/Fast-RUA) · [arXiv:2612.06021](https://arxiv.org/abs/2612.06021) | [RUA Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **uni-robot-agent** | Acting: involucro unificato modulare a quattro livelli che blocca le informazioni privilegiate di simulazione, supportando più simulatori, robot bimanuali reali e modelli open/closed | [Open-RUA/uni-robot-agent](https://github.com/Open-RUA/uni-robot-agent) · [arXiv:2611.01560](https://arxiv.org/abs/2611.01560) | [RUA Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |
| **Hebbian RUA** | Acting: separazione su tre livelli Agent / Runtime+Compiler / Motor Controller; i compiti validati dal compilatore diventano task compilati immutabili con trace persistenti (`MIT`) | [Hebbian-Robotics/rua](https://github.com/Hebbian-Robotics/rua) | [RUA Cap. 1 §3](/docs/foundations/agentic-robotics/from-vla-to-rua#systems-comparison) |

</div>

Se vuoi verificare contratti MCP, gate sull'età dei fotogrammi, deduplicazione idempotente e arresto d'emergenza latched non soggetto a throttling **senza GPU, senza ROS 2 e senza API key a pagamento**, esegui direttamente la [Sandbox MCP RUA per braccio robotico](/docs/practices/robot-arm/rua-mcp-sandbox) e [Quaddle Harness (attualmente in cinese)](/docs/practices/quadruped/quaddle-mujoco/robot-harness).

## Ecosistema ROS 2 MCP (`mcp_server_ros2`) \{#ros2-mcp-ecosystem}

:::important Chiarimento sulla denominazione: nessun repository ufficiale monopolistico
**Nell'ecosistema ROS 2 non esiste un unico repository ufficiale monopolistico chiamato `mcp_server_ros2`.** L'espressione `mcp_server_ros2` indica nella comunità il pattern architetturale che espone l'introspezione del grafo ROS 2 e le interfacce di abilità come server [Model Context Protocol (MCP)](https://modelcontextprotocol.io/). La scelta pratica dipende dalla topologia di trasporto (`rclpy` nativo diretto su DDS vs proxy WebSocket `rosbridge`) e dai confini di sola lettura e sicurezza:
:::

<div className="wide-table">

| Repository open source | Licenza | Architettura di comunicazione | Differenze principali e confini sola lettura / sicurezza | Ruolo consigliato |
| :--- | :---: | :--- | :--- | :--- |
| **[`wise-vision/ros2_mcp`](https://github.com/wise-vision/ros2_mcp)** | `MPL-2.0` | `rclpy` nativo diretto su DDS | Supporta la **modalità di sola lettura fail-closed** tramite `ROS2_MCP_READONLY=1` / `--read-only` (classificazione forzata in `server/tool_safety.py`, rimuovendo i tool di scrittura da `tools/list`) | Deployment in container e osservazione / debug rigorosamente in sola lettura |
| **[`LCAS/ros2_mcp`](https://github.com/LCAS/ros2_mcp)** | `Apache-2.0` | `rclpy` nativo diretto su DDS | Orientato all'introspezione del grafo di sistema, ai messaggi custom di workspace e all'estrazione immagini verso VLM tramite `cv_bridge`; abilitando la scrittura occorre aggiungere isolamento e guardrail lato deployment | Didattica, debug visivo con VLM e introspezione dei nodi |
| **[`proxi666/amazing-ros2-mcp`](https://github.com/proxi666/amazing-ros2-mcp)** | `Apache-2.0` | `rclpy` con spin in background + FastMCP | Integra strumenti per navigazione/waypoint Nav2, modalità dry-run, blacklist dei topic e limitazione della velocità su `/cmd_vel` | Prototipazione e test di robot mobili e Nav2 in simulazione |
| **[`robotmcp/ros-mcp-server`](https://github.com/robotmcp/ros-mcp-server)** | `Apache-2.0` | Proxy WebSocket `rosbridge_server` + `rosapi` | Opera tra segmenti di rete senza DDS condiviso ed è compatibile con ROS 1 e ROS 2; non include contratti deterministici di abilità, quindi su robot reali richiede whitelist ed E-stop hardware dedicati | Flotte miste ROS 1/2 e bridge verso container remoti |
| **[`kakimochi/ros2-mcp-server`](https://github.com/kakimochi/ros2-mcp-server)** | `MIT` | `rclpy` nativo + FastMCP | Esempio minimale per pubblicazione temporizzata su `/cmd_vel`, privo di whitelist default-deny, verifica indipendente a valle e watchdog hardware | Solo come riferimento iniziale minimo; **non usare direttamente su robot reali** |

</div>

Per il confronto completo tra DDS e `rosbridge`, la progettazione dei contratti delle abilità e la gestione del ciclo di vita di Action non idempotenti, consulta [RUA Cap. 4: Bridge MCP nativo su ROS 2 e nodi di abilità in tempo reale](/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers) e [RUA Cap. 5: Orchestrazione multi-robot](/docs/foundations/agentic-robotics/multi-robot-rua-orchestration).

Per i motori di simulazione consulta [Simulazione e strumenti](./tools), per dataset e benchmark consulta [Dataset di IA incarnata](./datasets) e per gli articoli originali vedi [Articoli e ricerca](./papers).

Aggiornamento e verifica delle fonti: 2026-12-29.
