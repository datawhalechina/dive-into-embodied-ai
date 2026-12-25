---
title: "petoi at family · Home simulation lab"
sidebar_position: 1
displayed_sidebar: practicesPetoiFamilySidebar
description: "Xiaopai sets off from the kitchen to remind Grandma to drink water. Can it find her bedroom if someone moves it to the living room?"
---

import useBaseUrl from '@docusaurus/useBaseUrl';

# petoi at family · Home simulation lab

Xiaopai sets off from the kitchen to remind Grandma to drink water. Can it find her bedroom if someone moves it to the living room?

<video controls playsInline preload="metadata" src={useBaseUrl('/videos/petoi-at-family.mp4')} poster={require('@site/docs/practices/quadruped/petoi-at-family/figs/poster.webp').default} style={{width: '100%'}} />

<a className="button button--primary button--sm" href={useBaseUrl('/videos/petoi-at-family.mp4')} download="petoi-at-family.mp4">Download MP4</a> · 1080p · 01:10 · 23.0 MB

**Petoi at Family** (70 s, Mandarin). This accelerated montage combines several MuJoCo runs. Watch the floor plan, the route from kitchen B3 via living room H to bedroom door P2 at 0:04, replanning after pickup at 0:16, the reminder and reply at 0:26, and the technical overview at 0:40.

Four leg servos drive ground contact. External forces simulate pickup. The controller never writes the root pose. Localization uses sensor observations, with ground truth reserved for visualization and scoring. Synthetic voices and an RGB color and shape tracker illustrate interaction with a drawn figure. They cannot verify identity or drinking.

## How does the robot map the home? \{#mapping}

Starting with a blank map, the robot reads floor texture and sweeps a single infrared beam across 15 angles to find passages. Left, center and right views at 71 stops yield 213 reference images. No phone scan or AprilTags are needed. A person supplies room names.

![Three views per stop, matching across viewpoints and sparse mapping](@site/docs/practices/quadruped/petoi-at-family/figs/mapping.webp)

**Where am I?** Match RootSIFT features between nearby positions and triangulate their viewing rays. Camera height and mounting geometry constrain scale. Panning widens coverage but triangulation needs translation. The 29,763 sparse 3D records can include repeated landmarks. This step needs neither dense reconstruction nor semantic segmentation.

**Where next?** Breadth-first search minimizes hops on a graph of 7 nodes and 9 directed edges. After relocation to H, plan from H to P2. Infrared blockage stops walking. The grid is for offline analysis only. Dynamic detours remain future work.

## When can walking resume after pickup? \{#recovery}

![Visual place retrieval and PnP verification](@site/docs/practices/quadruped/petoi-at-family/figs/localization.webp)

1. **Stop for fresh frames.** Vision and gyro track motion. Stationary acceleration gives gravity direction. After pickup invalidate the track and discard stale or moving scan frames.

2. **Retrieve candidates.** Visual place recognition (VPR) uses local feature votes without a trained deep retrieval model. Similar doors can fool the top match.

3. **Verify pose.** PnP with RANSAC fits 2D pixels to 3D landmarks and rejects outliers. Check reprojection across views. PnP must pass. If floor matching is also valid, require agreement within 8 cm and 10° or stop and rescan.

## How should we read the results? \{#results}

| Same apartment | Result | Scope |
|---|---|---|
| Mapping | 4 rooms, 3 openings | One full run. Two others reached 3 rooms or hit the scan limit |
| Static free floor | 3,015 / 6,338 (47.6%) | 3.5 cm cells, 4 false free cells, no footprint inflation |
| Offline recovery | 10/12 before exposure correction, 12/12 after | 3 positions under normal, moved furniture, dim light and both. Errors below 10 cm and 10° |
| Arrival | 7/8, median offset 3.24 cm among arrivals | Direct 2/2, after pickup 5/6 |
| Recovery time | Median 7.88 s | 5 releases to first valid pose in simulation time |
| Reminder and reply | 6/8 | 8 starts across 5 versions include one interrupted run and one arrival without reply |

**Exercise.** Why do three views per scan yield 12 trials, not 36? Count pose decisions. Does visiting every room prove that the entire floor is traversable? Results apply only to this layout.

[Next · Scout hardware test plan](./scout.md)
