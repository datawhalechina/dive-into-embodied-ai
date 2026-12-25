---
title: "petoi at family · Simulazione domestica"
sidebar_position: 1
displayed_sidebar: practicesPetoiFamilySidebar
description: "Xiaopai parte dalla cucina per ricordare alla nonna di bere. Saprà trovare la camera se qualcuno lo sposta in soggiorno?"
---

import useBaseUrl from '@docusaurus/useBaseUrl';

# petoi at family · Simulazione domestica

Xiaopai parte dalla cucina per ricordare alla nonna di bere. Saprà trovare la camera se qualcuno lo sposta in soggiorno?

<video controls playsInline preload="metadata" src={useBaseUrl('/videos/petoi-at-family.mp4')} poster={require('@site/docs/practices/quadruped/petoi-at-family/figs/poster.webp').default} style={{width: '100%'}} />

<a className="button button--primary button--sm" href={useBaseUrl('/videos/petoi-at-family.mp4')} download="petoi-at-family.mp4">Scarica MP4</a> · 1080p · 01:10 · 23.0 MB

**Petoi at Family** (70 s, in cinese). Il montaggio accelera più prove MuJoCo. Dopo la pianta, a 0:04 segui il percorso dalla cucina B3 alla porta P2 passando per il soggiorno H. A 0:16 osserva il nuovo percorso dopo lo spostamento, a 0:26 il promemoria e la risposta, a 0:40 la spiegazione tecnica.

Quattro servomotori muovono le zampe a contatto col suolo. Forze esterne simulano il sollevamento. Il controllo non scrive la posa della base. La localizzazione usa i sensori, la posa reale simulata serve alla vista dall’alto e alla valutazione. Voci sintetiche e tracciamento RGB per colore e forma di una figura stilizzata non confermano l’identità né se qualcuno abbia bevuto.

## Come costruisce la mappa? \{#mapping}

Partendo da zero, il robot usa la trama del pavimento e un singolo raggio infrarosso orientato in 15 direzioni per cercare passaggi. Tre viste per sosta, a sinistra, al centro e a destra, producono 213 immagini in 71 soste. Non servono scansioni con telefono o AprilTag. Una persona assegna i nomi alle stanze.

![Tre viste per sosta, corrispondenze e mappa sparsa](@site/docs/practices/quadruped/petoi-at-family/figs/mapping.webp)

**Dove sono?** Si associano i punti RootSIFT da posizioni vicine e si triangolano i raggi visivi. Altezza e montaggio della camera vincolano la scala. Ruotare amplia la vista, ma per triangolare serve traslazione. I 29.763 record 3D possono includere duplicati. Bastano punti sparsi, senza ricostruzione densa o segmentazione semantica.

**Dove vado?** La ricerca in ampiezza minimizza i passaggi su 7 nodi e 9 archi orientati. Dopo lo spostamento in H si ripianifica da H a P2. Un ostacolo vicino rilevato a infrarossi arresta il robot. La griglia serve solo per analisi offline. L’aggiramento dinamico resta da sviluppare.

## Quando può riprendere il cammino? \{#recovery}

![Ricerca visiva del luogo e verifica PnP](@site/docs/practices/quadruped/petoi-at-family/figs/localization.webp)

1. **Fermarsi.** Visione e giroscopio seguono il moto. A riposo l’accelerometro indica la gravità. Dopo il sollevamento si scartano la traccia precedente e le immagini vecchie o mosse.

2. **Cercare candidati.** Il riconoscimento visivo dei luoghi (VPR) usa voti di caratteristiche locali senza un modello profondo. Porte simili possono ingannare il primo risultato.

3. **Verificare la posa.** PnP con RANSAC associa pixel 2D a punti 3D ed elimina valori anomali. Si controlla la riproiezione tra viste. PnP deve riuscire. Se anche il pavimento dà una posa valida, gli scarti devono essere inferiori a 8 cm e 10°, altrimenti si ripete la scansione da fermi.

## Come interpretare i risultati? \{#results}

| Stesso appartamento | Risultato | Campione |
|---|---|---|
| Mappa | 4 stanze, 3 aperture | Una prova completa. Le altre due hanno raggiunto 3 stanze o il limite di scansioni |
| Pavimento libero | 3.015 / 6.338 (47,6%) | Celle di 3,5 cm, 4 falsi liberi, senza ingombro del corpo |
| Rilocalizzazione offline | 10/12 prima della correzione di luminosità, 12/12 dopo | 3 punti in condizioni normali, mobili spostati, luce bassa e entrambe. Errori inferiori a 10 cm e 10° |
| Arrivo | 7/8, scarto mediano di 3,24 cm sugli arrivi | Diretti 2/2, dopo spostamento 5/6 |
| Recupero | Mediana 7,88 s | 5 prove dal rilascio alla prima posa valida, tempo simulato |
| Promemoria e risposta | 6/8 | 8 avvii in 5 versioni, inclusi un test interrotto e un arrivo senza risposta |

**Esercizio.** Perché tre viste per scansione danno 12 prove anziché 36? Conta le decisioni sulla posa. Visitare ogni stanza dimostra che tutto il pavimento è percorribile? I risultati riguardano solo questa pianta.

[Avanti · Piano di prova su Scout](./scout.md)
