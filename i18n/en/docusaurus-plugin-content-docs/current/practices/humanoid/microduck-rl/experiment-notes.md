---
title: "MicroDuck: Experiment Notes and Creative Motions"
sidebar_position: 99
displayed_sidebar: practicesHumanoidSidebar
---

# Experiment Notes and Creative Motions

This page archives asset provenance, historical experiment logs, and creative explorations outside the main lesson track. If you are getting started, begin with the [MicroDuck hands-on tutorial](/docs/practices/humanoid/microduck-rl). These are archived experiment records; none of the runs were re-executed during this page revision.

## How to Interpret These Records \{#如何理解这些记录}

A checkpoint loading and producing playback video is a different bar from full task success, and short clips cannot be extrapolated directly to other seeds, terrains, or real hardware. The 18 mode playbacks in the historical records do not mean all 18 motions passed completion acceptance.

<details>
<summary>View historical cross-mode training metrics</summary>

![Summary of training metrics across selected modes](@site/docs/practices/humanoid/microduck-rl/figs/microduck-matrix-summary.webp)

The figure includes only metrics extractable from TensorBoard. Because reward definitions differ across tasks, raw reward magnitudes cannot be compared across modes as motion quality.

</details>

## Acceptance Records: Three Showcase Motions \{#验收记录三个主展示动作}

The showcase motions on the main page were re-selected via fixed-condition playback in the actual `mjlab` environment, settling on roller stand-up, roller swizzle, and ball kick: each motion reads clearly, clips are tightly cropped, and the ball-kick clip trims off the subsequent environment reset.

| Motion | Description | Fixed-condition verification | GIF | MP4 |
| --- | --- | --- | --- | --- |
| RollerStandUp | Push up from prone and balance upright | Stays upright after standing; initial prone frames counted separately in screening | [Play](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.gif) | [Download](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_standup_final.mp4) |
| Velocity-Swizzle | Roller swizzle steering | `0/150` suspected fall frames; min trunk height `0.0975 m`; min uprightness `0.9887` | [Play](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.gif) | [Download](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/roller_swizzle_final.mp4) |
| BallKick-Flat | Kick ball and recover stance | `0/120` suspected fall frames; min trunk height `0.0955 m`; min uprightness `0.7072` | [Play](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.gif) | [Download](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/ballkick_final.mp4) |

The three clips and full screening fields are recorded in [`figs/focus-final/evaluation.tsv`](@site/docs/practices/humanoid/microduck-rl/figs/focus-final/evaluation.tsv). Standardized verification runs in the real `mjlab` environment with fixed `seed 42`, single environment, `50 Hz`; `fell_like` screens only for obvious instability in footage and cannot replace multi-seed evaluation or hardware tests.

Earlier runs of `StandUp-Flat` and `GroundPick-Flat` remain in training scripts and logs. Current review showed disjointed intermediate poses in `StandUp` and `GroundPick` remaining crouched after fine-tuning, so neither is featured on the main page. The ball-kick showcase comes from an isolated fixed-condition playback, trimmed to the stable recovery segment after striking the ball.

In the table below, "Iteration" lists the final checkpoint iteration, and "Playback" confirms that the checkpoint loaded cleanly in the offscreen script and produced video. `ok` marks engineering playback status—not stability across all random terrains, command speeds, or real hardware.

| Mode | Task ID | Checkpoint | Playback |
| --- | --- | ---: | :---: |
| Flat walking | `Velocity-Flat` | 3000 | ✅ |
| Rough-terrain walking | `Velocity-Rough` | 3000 | ✅ |
| Flat velocity + stand | `VelStand-Flat` | 2500 | ✅ |
| Rough velocity + stand | `VelStand-Rough` | 2500 | ✅ |
| Flat stand-up | `StandUp-Flat` | 4000 | ✅ |
| Rough stand-up | `StandUp-Rough` | 4000 | ✅ |
| Flat sit / stand | `SitStand-Flat` | 2500 | ✅ |
| Rough sit / stand | `SitStand-Rough` | 2500 | ✅ |
| Flat ground pick | `GroundPick-Flat` | 2000 | ✅ |
| Rough ground pick | `GroundPick-Rough` | 2000 | ✅ |
| Flat ball kick | `BallKick-Flat` | 1500 | ✅ |
| Roller velocity | `Roller-Velocity` | 5000 | ✅ |
| Roller swizzle | `Roller-Swizzle` | 3000 | ✅ |
| Roller crouch | `Roller-Crouch` | 1500 | ✅ |
| Roller slope | `Roller-Slope` | 1500 | ✅ |
| Roller stand-up | `Roller-StandUp` | 4000 | ✅ |
| In-place spin | `Spin` | 3000 | ✅ |
| Forward roll | `Roulade` | 6000 | ✅ |

Checkpoints and logs for the remaining cases can still be reproduced from the training scripts; the tutorial repository keeps only the three curated GIF/MP4 clips so unscreened footage is not circulated as verified results.


## Experimental New Motion: Nailong Belly Laugh \{#实验中的新动作奶龙大笑}

This motion requires arm articulation: first clutching the belly and leaning forward laughing, then leaning backward, followed by alternating left-hand/left-leg and right-hand/right-leg floor slaps, and finally returning to clutching the belly. Because the original MicroDuck model has only 14 leg and head servos, this experiment adds four arm joints (left/right shoulder and elbow) plus hand collision geometries.

![MicroDuck Nailong belly laugh reference trajectory](@site/docs/practices/humanoid/microduck-rl/figs/experimental/laugh_choreo_reference.gif)

[Download Nailong belly laugh reference MP4](@site/docs/practices/humanoid/microduck-rl/figs/experimental/laugh_choreo_reference.mp4)

This clip renders a stabilized reference trajectory from the same keyframe choreography to inspect motion design and camera framing; the arm-equipped PPO policy is still under training and evaluation and is not counted among the three showcase results above. Because the model lacks an independent jaw servo, the "laugh" is conveyed through belly clutching, leaning back, head motion, and alternating floor slaps—mouth opening and closing will require adding a real jaw actuator later.


## Usage Conditions for Historical Batch Scripts \{#历史批量脚本的使用条件}

`train_stable_matrix_stage1.sh` and `train_stable_matrix_stage2.sh` resume historical experiments and depend on prior checkpoints in specified directories—they are not starter commands for a fresh clone. For your first run, follow the single-task from-scratch workflow in the main tutorial.

## Environment Reference \{#环境参考}

Historical runs used Python 3.12, `mjlab 1.3.0`, Warp 1.12.0, and PyTorch `2.7.1+cu126`; refer to `pyproject.toml` and `uv.lock` in the code directory for authoritative dependencies. Historical full runs used 8× RTX 4090 GPUs—that reflects the archived experiment cluster, not the minimum hardware requirement for single-task exercises in the tutorial. Verify driver compatibility, VRAM, and throughput on your own machine with the short smoke test.

## Upstream and Licenses \{#上游与许可}

- Upstream: [pollen-robotics/microduck_rl](https://github.com/pollen-robotics/microduck_rl). Historical integration baseline in this project: `develop` commit `d424a0c`.
- Code under Apache-2.0; 3D model files under CC BY-SA-NC per upstream terms—check each license separately before reuse.
