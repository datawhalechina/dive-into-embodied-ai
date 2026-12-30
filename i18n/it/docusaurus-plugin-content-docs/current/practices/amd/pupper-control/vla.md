---
title: "Pupper VLA · Intelligenza visione-linguaggio-azione"
sidebar_position: 3
displayed_sidebar: practicesAmdSidebar
description: "Integrazione di percezione visiva, comprensione linguistica e abilità motorie di Pupper: flusso dati stratificato, contratto delle abilità con timeout/degradazione e matrice di isolamento dei guasti."
---

# Pupper VLA · Intelligenza visione-linguaggio-azione

Questa direzione porta Pupper dal «saper camminare» al «saper comprendere un compito e agire». La demo finale può partire da un obiettivo chiaro e verificabile:

> **Trova la palla rossa e cammina verso di essa.**

Il sistema deve localizzare il bersaglio dall'ingresso visivo, comprendere l'istruzione in linguaggio naturale, selezionare e invocare le abilità motorie vincolate e infine decidere in base al feedback di esecuzione se il compito è completato.

:::caution[Dichiarazione di specifica di progettazione dell'interfaccia]
Tutti i **contratti delle abilità (`Skill`), i campi di configurazione dei timeout, gli stati di degradazione e il flusso dati stratificato** in questa pagina rappresentano una **specifica di progettazione dell'interfaccia** (Design Contract) e **non contengono misure di latenza di inferenza VLA, FPS, occupazione VRAM, degrado da quantizzazione o tassi di successo su hardware reale non rilevate in questo repository** (l'unità prevista per la latenza è `ms`). Per i test di latenza e jitter sull'hardware target, utilizzare e compilare il [modello di registrazione su hardware target per l'architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template).
:::

## Obiettivi sperimentali \{#goals}

- Costruire un'interfaccia di percezione della scena basata su ingresso camera con timestamp monotoni;
- Convertire istruzioni in linguaggio naturale in una descrizione strutturata e validabile del compito;
- Progettare un'interfaccia delle abilità stabile, soggetta a vincoli sui parametri e con semantica di degradazione;
- Collegare comprensione Vision-Language, decisione del compito, esecuzione su Pupper e un percorso indipendente di arresto d'emergenza (E-stop);
- Registrare su piattaforma AMD con criteri riproducibili latenza di inferenza, consumo di risorse e casi anomali.

## Flusso dati stratificato e architettura del bypass di sicurezza \{#architecture}

Il livello VLA non deve generare direttamente gli angoli target o le coppie per i 12 giunti a ogni passo. Un'architettura più sicura introduce un **confine esplicito di contratto delle abilità** e un **bypass di arresto d'emergenza esente da throttling** tra l'inferenza semantica lenta e il controllo motorio in tempo reale a `50 Hz`, in linea con [Architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) e [Runtime e barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety):

```mermaid
flowchart TB
    subgraph SENSE["1. Livello di percezione"]
        CAM["Frame camera RGB (timestamp monotono)"]
        STATE["Stato propriocettivo (posa / velocità / assetto)"]
        DET["Rilevamento oggetti e relazioni spaziali (con confidenza)"]
        CAM --> DET
    end

    subgraph PLAN["2. Livello di parsing linguistico e compito (asincrono a bassa frequenza)"]
        CMD["Istruzione naturale (es. trova la palla rossa e avvicinati)"]
        PARSE["Parsing strutturato e Grounding (bersaglio / attributi / vincoli)"]
        DEC["Decisione del compito e ripianificazione"]
        CMD --> PARSE
        DET --> PARSE
        PARSE --> DEC
    end

    subgraph SKILL["3. Confine di contratto delle abilità (vietato emettere coppie dirette)"]
        GATE["Limiti parametri / età frame / confidenza / mutua esclusione"]
        API["observe / walk / turn / stop / get_state"]
        DEC -->|"chiamata JSON strutturata"| GATE --> API
    end

    subgraph CTRL["4. Livello di controllo motorio real-time (politica 50 Hz + fisica 250 Hz)"]
        LOCO["Pupper Locomotion (osservazioni 48D -> residui PD 12D)"]
        PD["Controllo PD di basso livello e saturazione (MuJoCo 250 Hz)"]
        ROBOT["Corpo simulato Pupper / attuatori"]
        API -->|"comandi limitati (vx, vy, wz)"| LOCO --> PD --> ROBOT
    end

    ESTOP["5. Bypass indipendente E-stop (timeout / anomalia / comando manuale)"]
    ESTOP -.->|"prelazione senza throttling ed esecuzione stop / scarico coppia"| API
    ESTOP -.->|"frenatura protettiva"| PD
    ROBOT -->|"ritorno stato e codici di guasto"| STATE
    STATE --> API
    API -->|"esito / codice errore / timestamp"| DEC
```

## Moduli della linea sperimentale \{#modules}

| Modulo | Contenuto | Risultato di fase |
| :--- | :--- | :--- |
| 01 Introduzione all'esperimento | Definire scenario del compito, criteri di successo e tipologie di fallimento | Criteri di accettazione della demo |
| 02 Ingresso visivo | Acquisire immagini camera uniformando timestamp, sistemi di riferimento e pre-elaborazione | Ingresso visivo stabile |
| 03 Istruzioni in linguaggio naturale | Estrarre bersaglio, attributi, azione e vincoli | Descrizione strutturata del compito |
| 04 Comprensione Vision-Language | Identificare il bersaglio e la relazione spaziale rispetto al robot | Stato del bersaglio e della scena |
| 05 Interfaccia delle abilità (`Skill`) | Incapsulare spostamento, rotazione, arresto, osservazione e lettura stato | Insieme delle abilità invocabili |
| 06 Pipeline VLA | Collegare percezione, pianificazione, esecuzione e feedback | Flusso operativo osservabile |
| 07 Esecuzione su Pupper | Tradurre azioni ad alto livello in comandi motori di basso livello | Log di esecuzione del robot |
| 08 Esperimenti su piattaforma AMD | Registrare ambiente di inferenza, latenza, risorse ed esiti | Verbale sperimentale riproducibile |
| 09 Demo completa | Completare il compito con multi-bersaglio, occlusioni o cambio istruzioni | Video, traiettorie e report finale |

## Specifica del contratto dell'interfaccia delle abilità \{#skill-contracts}

La tabella seguente è una **specifica di progettazione dell'interfaccia** (**non prestazione hardware misurata**): tutti i limiti di timeout ed età dei fotogrammi sono espressi come nomi di campi configurabili da popolare con misure reali in regime termico stazionario sulla piattaforma target, senza soglie arbitrarie hardcodate.

| Abilità | Parametri d'ingresso e vincoli di confine | Struttura d'uscita | Campo timeout | Anomalie e azione di degradazione |
| :--- | :--- | :--- | :--- | :--- |
| **`observe`** | `target_query`, `min_confidence`, `max_frame_age_s` (rifiuta frame obsoleti) | `found`, `bbox / bearing / est_dist`, `confidence`, `frame_ts`, `error_code` | `observe_timeout_s` | Se età frame oltre soglia, mancata rilevazione o confidenza insufficiente restituisce `found=false`, non muove il robot e rinvia a ripianificazione o `stop` |
| **`walk`** | `vx`, `vy`, `duration_s` (limitati all'intervallo addestrato, evitando l'ipotesi di risposta alla zona morta `vx=0.2 m/s` individuata in `./locomotion`) | `status`, `elapsed_s`, `actual_vel_mean`, `terminated`, `error_code` | `walk_timeout_s` (limitato superiormente insieme a `duration_s`) | Parametri fuori intervallo rifiutati subito; su tendenza alla caduta, assetto fuori limite o perdita heartbeat commuta immediatamente a `stop` |
| **`turn`** | `wz`, `angle_rad` oppure `duration_s` (limiti su velocità angolare max e angolo per singola chiamata) | `status`, `delta_yaw`, `elapsed_s`, `error_code` | `turn_timeout_s` | Velocità angolare fuori limite rifiutata; su timeout o sottosterzo non convergente ferma la rotazione e restituisce l'angolo effettivo per ripianificare |
| **`stop`** | Nessun parametro obbligatorio (`reason` opzionale per il log); deve restare **idempotente, a massima priorità, non bloccante** | `stopped`, `residual_vel`, `ts` | `stop_deadline_s` (protezione limite rigido) | Qualsiasi anomalia, conflitto di mutua esclusione o segnale E-stop può prelazionare l'esecuzione; mantiene smorzamento in stazione a velocità nulla |
| **`get_state`** | Nessun parametro obbligatorio | `pose`, `vel`, `tilt_deg`, `active_skill`, `last_error`, `state_ts` | `state_timeout_s` | Se non legge lo stato aggiornato o rileva `NaN/Inf`, notifica subito il livello di sicurezza e attiva `stop` |

> **Collegamento ai limiti misurati della politica motoria**: in [Pupper Locomotion](./locomotion) (attualmente in cinese), la politica `v3 precision` insegue stabilmente `vx = 0.4 / 0.6 m/s`, ma **`vx = 0.2 m/s` tende ancora a restare fermo sul posto**; inoltre retromarcia e passo laterale mostrano lieve overshoot e l'imbardata un lieve sottosterzo. Pertanto il wrapper delle abilità `walk` / `turn` deve basarsi sul feedback in ciclo chiuso di `get_state` anziché stimare la distanza a ciclo aperto dalla sola durata, e **la politica deterministica su terreno piano attuale non deve essere portata direttamente su robot reali**.

## Matrice di risoluzione stratificata dei problemi \{#troubleshooting}

In caso di fallimento del compito, isolare il problema lungo i 5 livelli seguenti per evitare di attribuire guasti di percezione o dello stack grafico al PPO o al modello linguistico:

| Livello di guasto | Sintomi tipici | Verifiche sulla causa radice | Isolamento e ripristino |
| :--- | :--- | :--- | :--- |
| **1. Livello percezione** | Bounding box instabile, direzione spaziale invertita, falsi positivi da frame vecchi | Estrinseci/sistemi di riferimento camera disallineati dal telaio corpo; assenza di timestamp monotoni con lettura di frame in cache; canali RGB invertiti | Riprodurre `observe` in isolamento spegnendo il modello linguistico; verificare il gate su `frame_ts` e `max_frame_age_s` |
| **2. Livello Grounding / linguaggio** | Scambia distrattori per il bersaglio, emette nomi di abilità invalidi o avanza con bassa confidenza | Vincoli insufficienti nel prompt; mancata uscita JSON strutturata; assenza di seconda verifica sulla confidenza | Applicare validazione rigida di Schema e whitelist su tutte le uscite del modello; degradare sempre la bassa confidenza a `observe` o `stop` |
| **3. Livello contratto delle abilità** | `walk` e `turn` competono sui comandi, parametri fuori soglia, abilità bloccata senza ritorno | Assenza di mutex / arbitraggio a macchina a stati unica; mancanza di protezione timeout o `stop` privo di massima priorità di prelazione | Applicare `*_timeout_s` su orologio monotono; su ogni anomalia o timeout invocare incondizionatamente `stop` idempotente registrando `error_code` |
| **4. Livello esecuzione motoria** | `walk(vx=0.2)` resta fermo, retromarcia/passo laterale con overshoot, rotazione incompleta | Impatto con la zona morta a bassa velocità di `v3 precision` o con i limiti di precisione per direzione; temporizzazione aperta priva di correzione da `get_state` | Verificare i confini sul [benchmark fisso di Pupper Locomotion](./locomotion) (attualmente in cinese), poi introdurre condizioni di arresto in feedback nel livello abilità |
| **5. Livello ROCm ed EGL** | `torch.version.hip` vale `None`, `/dev/kfd` senza permessi o errore nel rendering off-screen | Driver di sistema/gruppi utente disallineati dai wheel Python, oppure `MUJOCO_GL=egl` non impostato su server headless | Eseguire prima l'autoverifica tensoriale HIP e `rocminfo` per validare il calcolo, poi diagnosticare separatamente lo stack grafico EGL / Mesa |

## Riutilizzo delle capacità esistenti \{#reuse}

Questa linea non ripete costruzione di Pupper, cinematica o controllo di basso livello. Prima di iniziare completa [Costruisci un quadrupede da zero](/docs/practices/quadruped/cs123/intro) (cap. 0–5 in italiano; cap. 6–8 attualmente in cinese) oppure prepara un modello e un'interfaccia delle abilità equivalenti:

- Basi di visione e linguaggio: [Percezione visiva CS123](/docs/practices/quadruped/cs123/perception) (attualmente in cinese) e [Controllo linguistico CS123](/docs/practices/quadruped/cs123/llm-control) (attualmente in cinese);
- Backend della politica motoria: [Pupper Locomotion](./locomotion) (attualmente in cinese);
- Riferimento per la libreria di abilità: [Andature classiche Quaddle e libreria da 46 abilità](/docs/practices/quadruped/quaddle-mujoco/controller-skills).

## Criteri di completamento e registrazioni su hardware target \{#acceptance}

- Istruzioni, ingressi visivi, uscite del modello, chiamate alle abilità e risultati di esecuzione sono registrati integralmente con timestamp monotoni;
- La condizione di successo della demo è verificabile oggettivamente, ad esempio distanza dal bersaglio entro soglia e arresto sicuro del robot tramite `stop`;
- Ogni abilità implementa controllo dell'intervallo dei parametri, uscita per timeout, restituzione del codice di errore e prelazione a massima priorità da parte di `stop`;
- Sono coperti almeno quattro scenari anomali: bersaglio assente, confidenza di rilevazione insufficiente, frame obsoleto e fallimento dell'esecuzione motoria;
- Sull'hardware AMD target vengono registrati fedelmente i quantili **P50 / P95 / P99 / P99.9 / Max** di latenza, il consumo di risorse, il tasso di successo e i casi di fallimento tipici tramite il [modello di registrazione su hardware target per l'architettura edge a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#hw-latency-template).

Completata la demo base è possibile estendere progressivamente categorie di colori e oggetti, istruzioni composte, bersagli dinamici e feedback multi-turno, mantenendo a ogni estensione criteri di successo verificabili in modo indipendente.

## Approfondimenti e collegamenti tra moduli \{#further-reading}

- Navigazione nel progetto: [Guida al quadrupede Pupper](/docs/practices/amd/pupper-control/intro) · [Pupper Locomotion](./locomotion) (attualmente in cinese) · [Panoramica progetti AMD](/docs/practices/amd/intro)
- Teoria e sicurezza: [Introduzione alla serie VLA](/docs/foundations/vla/vla-intro) · [Deployment edge a bassa latenza e architettura di inferenza asincrona a tre frequenze](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [Runtime e barriere di sicurezza RUA](/docs/foundations/agentic-robotics/rua-runtime-and-safety) · [Panoramica dei controllori](/docs/foundations/controllers/intro)
