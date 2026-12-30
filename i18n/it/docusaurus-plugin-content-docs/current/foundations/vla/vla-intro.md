---
sidebar_position: 0
title: "Introduzione"
displayed_sidebar: foundationsVlaSidebar
---

# Guida introduttiva alla serie sui modelli Visione-Linguaggio-Azione (VLA)

**Prerequisiti consigliati**
- Avere basi di Transformer e modellazione autoregressiva.
- Conoscere i concetti fondamentali dei codificatori visivi (come ViT e apprendimento contrastivo).
- Comprendere stato, azione e frequenza di controllo nel controllo robotico.

**Obiettivi di questa sezione**
- Costruire la mappa generale di studio della serie VLA e le relazioni tra i capitoli.
- Chiarire le domande tecniche centrali e il filo evolutivo attorno a cui ruota la serie.
- Offrire un ordine di lettura orientato agli obiettivi per ridurre la soglia d'ingresso ai capitoli successivi.

I modelli Visione-Linguaggio-Azione (Vision-Language-Action, VLA) unificano osservazioni visive, istruzioni linguistiche e controllo continuo all'interno di un'unica catena di modellazione delle politiche. Questo capitolo introduttivo spiega innanzitutto "perché nascono i VLA, che cosa copre questa serie e come leggerla", fornendo un contesto comune ai dettagli modellistici e ingegneristici dei capitoli successivi.

## 1. Di cosa tratta questa serie \{#1-本系列关注什么}

L'attenzione principale ruota attorno a quattro domande:

- Perché emergono i VLA e quali limiti dei metodi tradizionali BC/RL superano
- Perché la rappresentazione dell'azione si divide nei due filoni della tokenizzazione e della generazione continua
- Come scala dei dati, architettura del modello e sistema di deployment determinano insieme il limite superiore delle prestazioni
- Dal "saper fare" a "controllabile, apprendibile e generalizzabile": quali sono i vincoli chiave della prossima generazione di VLA

## 2. Destinatari e prerequisiti \{#2-适用读者与前置知识}

È pensata per chi desidera leggere in modo sistematico articoli e implementazioni ingegneristiche sui VLA, in particolare quando occorre comprendere la filiera tecnica di RT-1, RT-2, OpenVLA, ACT, Diffusion Policy, pi0/pi0.5/pi0.6/pi0.7.

Prerequisiti consigliati:

- Basi di Transformer / modellazione autoregressiva
- Concetti di base dei codificatori visivi (ViT, apprendimento contrastivo)
- Concetti fondamentali di stato, azione e frequenza di controllo nel controllo robotico

## 3. Mappa delle conoscenze \{#3-知识地图}

```text
Osservazioni visive + Istruzioni linguistiche
  -> Codifica visiva e allineamento semantico
  -> Dorsale VLM / LLM
  -> Modellazione dell'azione (token / diffusion / flow matching)
  -> Sistema di esecuzione in tempo reale (chunking / controllo asincrono)
  -> Ritorno dei dati online e aggiornamento della politica
```

## 4. Struttura dei capitoli \{#4-章节安排}

| Capitolo | Tema centrale | Domanda principale |
|------|----------|----------|
| 1 | Panorama VLA ed evoluzione | Perché i VLA stanno diventando il filone principale dell'IA incarnata |
| 2 | Scelte architetturali di RT-1 | I compromessi ingegneristici dietro 3 Hz e 256 bin |
| 3 | Trasferimento semantico di RT-2 | Perché la semantica di un VLM emerge sul robot |
| 4 | Open X-Embodiment | Come standardizzare e combinare dati provenienti da robot diversi |
| 5 | Ingegnerizzazione di OpenVLA | Come un paradigma proprietario viene riprodotto in open source |
| 6 | Action chunking in ACT | Come contenere l'accumulo di errori su orizzonti lunghi |
| 7 | Diffusion Policy | Come modellare distribuzioni di azioni continue multimodali |
| 8 | Modello fondazionale pi0 | Come collaborano e si dividono i ruoli VLM e action expert |
| 9 | pi0.5 nel mondo aperto | Perché la generalizzazione tra scenari richiede una semantica gerarchica |
| 10 | Esecuzione in tempo reale RTC | Come inserire un'inferenza lenta in un controllo hard real-time |
| 11 | Apprendimento online pi0.6 | Come l'esperienza sul campo migliora retroattivamente la politica |
| 12 | Guidabilità in pi0.7 | Come si realizzano la guida linguistica e la generalizzazione composizionale |
| 13 | Deployment edge e inferenza asincrona a tre frequenze | Come disaccoppiare a bassa latenza Agent 1Hz / VLA 50Hz / PD 500Hz con degradazione sicura |
| 14 | Confronto tra VLA open-weights leggeri e modelli fondazionali umanoidi | Come scegliere tra SmolVLA, OpenVLA-OFT e GR00T N1 e come collegarli all'architettura edge a tre frequenze |
| 15 | Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero | Come la genealogia ALOHA, il doppio sistema Figure Helix e DexVLA procedono verso la cedevolezza a catena chiusa e l'accoppiamento a corpo intero |
| 16 | Trasferimento da video umani e dati reali su larghissima scala | Come cooperano EgoHumanoid, apprendimento di azioni latenti, AgiBot World e ricette di pre-addestramento cross-embodiment per superare il tetto dei dati |
| 17 | Frontiere dei VLA force-aware e visuo-tattili | Come rappresentazioni tattili auto-supervisionate Sparsh, routing dinamico ForceVLA e Tactile-VLA superano i punti ciechi di contatto della sola visione |
| 18 | Frontiere della manipolazione di oggetti deformabili | Evoluzione di SoftGym, GarmentLab e DexGarmentLab per simulazione di tessuti/indumenti, raccolta dati, politica gerarchica HALO e Sim2Real, con sandbox di fumo per tessuti su sola CPU |
| 19 | VLA con ragionamento spaziale e nuovi modelli open source | Ragionamento su profondità/traiettorie, Flow Matching KV per livello, allineamento implicito FLARE e co-addestramento con ponte di gradiente in MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6 e WALL-OSS-0.5 |
| 20 | Frontiere del post-addestramento RL per VLA | Come SimpleVLA-RL, RLinf / RLinf-VLA e GRPO spingono il post-addestramento RL in simulazione su larga scala con ricompense sparse di esito, campionamento dinamico e pipeline GPU eterogenee |
| 21 | VLA con rappresentazione spaziale 3D, diffusione cross-embodiment e memoria a lungo orizzonte | Iniezione geometrica, allineamento tramite heatmap ortografiche, scaling su oltre 10.000 ore di dati UMI e meccanismi di memoria a lungo orizzonte in SpatialVLA, PointVLA, BridgeVLA / BridgeVLA++, RDT2 (VQ / FM / UltraFast) e MemoryVLA / MemoryVLA++ / SimpleMemVLA |
| 22 | VLA con chunking adattivo delle azioni e correzione asincrona in tempo reale | Correzione residua per passo, troncamento adattivo su entropia dell'azione/attenzione e geometria di denoising, consenso sulle conseguenze con modello del mondo, riutilizzo della coda e budget adattivo di denoising in A2C2, AAC, Knowing When to Stop, GeoAAC, CA³C e VLA-Rolling |
| 23 | Frontiere dell'accelerazione di inferenza, quantizzazione e decodifica speculativa nei VLA | Riutilizzo della cache KV dei token visivi statici tra frame, potatura strutturata e caching della testa di diffusione, co-progettazione dorsale compatta + testa a diffusione, quantizzazione ternaria nativa a 1 bit con distillazione e decodifica speculativa con accettazione rilassata in VLA-Cache, EfficientVLA, TinyVLA, BitVLA e Spec-VLA |
| 24 | Frontiere delle politiche di Flow Matching veloce e distillazione di consistenza | Distillazione di traiettoria CTM a 1–3 passi, distillazione score a passo singolo con KL inversa, Flow Matching 3D con auto-consistenza del campo di velocità e Consistency Flow Training a tempo continuo con passo esplicito Δτ e architettura DiT-X in Consistency Policy, OneDP, FlowPolicy e ManiFlow |

## 5. Consigli di lettura \{#5-阅读建议}

- Ordine consigliato: `1 -> 2 -> 3 -> ... -> 23 -> 24`
- Se sei orientato al deployment ingegneristico: leggi prima `5 -> 10 -> 13 -> 14 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 11`
- Se sei orientato alla selezione open source: leggi prima `5 -> 8 -> 14 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24 -> 15 -> 16 -> 17 -> 18 -> 13`
- Se sei orientato alla modellazione dell'azione: leggi prima `6 -> 7 -> 8 -> 9 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`
- Se sei orientato a contatto e manipolazione forza/tatto: leggi prima `6 -> 7 -> 8 -> 13 -> 15 -> 17 -> 18`
- Se sei orientato ai dati e allo scaling: leggi prima `4 -> 8 -> 9 -> 16 -> 19 -> 21 -> 18 -> 11 -> 20`
- Se sei orientato al post-addestramento con apprendimento per rinforzo: leggi prima `5 -> 8 -> 11 -> 14 -> 20`
- Se sei orientato alle tendenze di frontiera: leggi prima `1 -> 9 -> 11 -> 12 -> 15 -> 16 -> 17 -> 18 -> 19 -> 20 -> 21 -> 22 -> 23 -> 24`

## 6. Indice dei capitoli \{#6-章节目录}

Questa guida introduttiva e tutti i capitoli della serie (capitoli 1–24) sono tradotti in italiano.

- [1. Una linea dal linguaggio all'azione](/docs/foundations/vla/vla_landscape)
- [2. RT-1: perché 3 Hz e perché 256 bin](/docs/foundations/vla/rt1_architecture)
- [3. RT-2: come un braccio robotico ha imparato a "mettere la mela sul numero 3"](/docs/foundations/vla/rt2_semantic_transfer)
- [4. Open X: dati e trasferimento tra corpi robotici diversi](/docs/foundations/vla/openx_data_scaling)
- [5. OpenVLA: riproduzione e scelte progettuali chiave](/docs/foundations/vla/openvla_engineering)
- [6. ACT: che cosa fare quando l'errore cresce come $O(L^T)$](/docs/foundations/vla/act_action_chunking)
- [7. Diffusion Policy: modellazione dell'azione](/docs/foundations/vla/diffusion_policy)
- [8. pi0: architettura e ricetta di addestramento](/docs/foundations/vla/pi0_foundation_model)
- [9. pi0.5: mondo aperto ed esecuzione gerarchica](/docs/foundations/vla/pi05_open_world)
- [10. RTC: esecuzione in tempo reale e consegna di sistema](/docs/foundations/vla/rtc_realtime_execution)
- [11. pi0.6: ciclo chiuso online e politiche condizionate al vantaggio](/docs/foundations/vla/pi06_online_learning)
- [12. pi0.7: guidabilità e generalizzazione composizionale (capitolo finale)](/docs/foundations/vla/pi07_steerable_emergence)
- [13. Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze (Agent 1Hz + VLA 50Hz + PD 500Hz)](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture)
- [14. Confronto tra VLA open-weights leggeri e modelli fondazionali umanoidi: SmolVLA, OpenVLA-OFT e GR00T N1](/docs/foundations/vla/open-weights-vla-and-humanoid-models)
- [15. Frontiere della manipolazione bimanuale e della loco-manipolazione a corpo intero: ALOHA, Helix e DexVLA](/docs/foundations/vla/bimanual-and-loco-manipulation)
- [16. Trasferimento da video umani in prima persona e dati reali su larghissima scala: EgoHumanoid, AgiBot World e pre-addestramento cross-embodiment](/docs/foundations/vla/human-video-and-cross-embodiment-data)
- [17. Frontiere dei VLA force-aware e visuo-tattili: Sparsh, ForceVLA e Tactile-VLA](/docs/foundations/vla/tactile-and-force-aware-vla)
- [18. Frontiere della manipolazione di oggetti deformabili: SoftGym, GarmentLab e DexGarmentLab](/docs/foundations/vla/deformable-object-manipulation)
- [19. VLA con ragionamento spaziale ed evoluzione della nuova generazione di modelli open source: MolmoAct / MolmoAct2, InternVLA-M1, GR00T N1.5/N1.6 e WALL-OSS-0.5](/docs/foundations/vla/action-reasoning-and-nextgen-open-vlas)
- [20. Frontiere del post-addestramento RL per VLA: SimpleVLA-RL, RLinf / RLinf-VLA e scalabilità con GRPO](/docs/foundations/vla/vla-rl-post-training)
- [21. VLA con rappresentazione spaziale 3D, diffusione cross-embodiment e memoria a lungo orizzonte: SpatialVLA, PointVLA, BridgeVLA, RDT2 e MemoryVLA](/docs/foundations/vla/spatial-3d-and-memory-vlas)
- [22. VLA con chunking adattivo delle azioni e correzione asincrona in tempo reale: A2C2, AAC, GeoAAC, CA³C e VLA-Rolling](/docs/foundations/vla/adaptive-action-chunking-and-correction)
- [23. Frontiere dell'accelerazione di inferenza, quantizzazione e decodifica speculativa nei VLA: VLA-Cache, EfficientVLA, TinyVLA, BitVLA e Spec-VLA](/docs/foundations/vla/vla-inference-acceleration-and-quantization)
- [24. Frontiere delle politiche di Flow Matching veloce e distillazione di consistenza: Consistency Policy, OneDP, FlowPolicy e ManiFlow](/docs/foundations/vla/fast-flow-and-consistency-policies)

## 7. Lettura coordinata con il filone dei modelli del mondo (WAM) \{#world-model-bridge}

I VLA reattivi mappano direttamente le osservazioni multimodali in azioni eseguibili, mentre i più recenti **modelli mondo-azione** (World-Action Models, WAM) accoppiano in un quadro unificato la «previsione dell'evoluzione futura del mondo» e la «generazione di azioni»:

- [Modelli del mondo (World Model): guida introduttiva](/docs/foundations/world-model/intro): panoramica delle tre linee tecnologiche (RL basato su modello, modelli del mondo video generativi e JEPA) e dei quattro utilizzi nell'IA incarnata
- [Modelli del mondo Capitolo 6: Frontiere dei modelli mondo-azione (World-Action Models): DreamZero, Cosmos Policy e il paradigma unificato di V-JEPA 2-AC](/docs/foundations/world-model/world-action-models-and-vjepa2): confronto tra VLA reattivi end-to-end e pianificazione JEPA nello spazio latente, unificazione politica-mondo-valore tramite iniezione di frame latenti e diffusione video congiunta da 14B, con matrice dello spazio di progettazione, confini computazionali multi-GPU e trappole ingegneristiche
- [Modelli del mondo Capitolo 4: Modelli del mondo video generativi e allineamento fisico Real-to-Sim con 3DGS](/docs/foundations/world-model/video-world-models-and-real2sim) e [Capitolo 5: Modelli del mondo fisicamente consapevoli e valutazione automatica delle politiche](/docs/foundations/world-model/world-model-eval-and-physics): approfondimento rispettivamente sull'origine delle allucinazioni di contatto e sui gate di valutazione automatica contro gli artefatti autocorrettivi
