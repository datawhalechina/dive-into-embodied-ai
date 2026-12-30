---
title: "MicroDuck Wall-Jump Curriculum: 12 Steps to Reproduce Run-Jump-Roll"
sidebar_position: 3
displayed_sidebar: practicesHumanoidSidebar
description: "Chain running, jumping, clearing a low wall, forward rolling, and standing back up across 12 steps, documenting every configuration, warm-start, GIF acceptance, and curriculum lesson."
---

import Figure from '@site/src/components/Figure';

# MicroDuck Wall-Jump Curriculum: 12 Steps to Reproduce Run-Jump-Roll

The [foundational tutorial](/docs/practices/humanoid/microduck-rl) covered how to train a single skill. This lesson chains skills into one continuous sequence: flat-ground running → dive takeoff → clearing a low wall → forward roll → standing back up and continuing to run. The final policy reliably clears a 5cm wall end-to-end with a reward of 79.4.

<Figure caption="12-step curriculum overview: synchronized playback of each step's acceptance GIF (real-time loop; prequel flat-ground roll is shown in Step 0 below)" width={880}>

![12-step curriculum overview: 12-tile synchronized playback of acceptance GIFs](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/curriculum-grid.gif)

</Figure>

Before starting, we recommend finishing the [foundational tutorial](/docs/practices/humanoid/microduck-rl) to understand the PPO workflow and reward design. Code for this lesson lives in `codes/practices/humanoid/microduck-wall-curriculum/`, separate from the single-skill tutorial directory.

| Your track | What you need | What you can do afterward |
| --- | --- | --- |
| Read the curriculum | Just a browser | Understand how the curriculum schedule and per-step acceptance criteria were designed |
| Reproduce it | Linux, NVIDIA GPU, ~40 GPU-hours | Train from flat-ground rolling to a full 5cm wall-jump chain, producing your own acceptance GIF at every step |

## 1. Curriculum Panorama \{#一课程全景}

**Route**: flat-ground roll (prequel) → wall-free jump school → 1cm real wall → 2cm → stand-up chain → midroll reverse curriculum → full chain → 3.5cm → 5cm.

Mapping the full chain as a stage diagram clarifies what problem each step solves. Red dashed paths highlight the two classic failure traps: wall-clearing reward hacking and getting stuck mid-roll.

```mermaid
flowchart LR
    A["🏃 Approach Run<br/>Steps 0–1"]:::run --> B["🦘 Dive Takeoff<br/>Steps 2 / 5 / 10"]:::jump --> C{"⛰ Wall Clearance<br/>Steps 3–4"}:::gate
    C -->|"✅ True vault: jackpot 15 + drip"| D["🤸 Forward Roll<br/>Steps 0 / 8"]:::roll
    C -.->|"❌ Belly crawl / wall push: 0 or penalty"| X["🧱 Wall Hit / Push<br/>Blocked in Step 4"]:::fail
    D -->|"⚠️ Supine well 180–220°"| W["🕳 Stuck ~1 week<br/>B12–B17 failed"]:::fail
    W -.->|"B18 reverse curriculum breakthrough"| D
    D --> F["🧍 Stand-Up Recovery<br/>Steps 6–7"]:::rise --> G["🏁 Keep Running<br/>Step 9 full chain"]:::goal

    classDef run fill:#e7f5ff,stroke:#1971c2,color:#0b3d66,stroke-width:1.5px;
    classDef jump fill:#fff4e6,stroke:#e8590c,color:#7a2e0e,stroke-width:1.5px;
    classDef gate fill:#fff9db,stroke:#f08c00,color:#664d03,stroke-width:1.5px;
    classDef roll fill:#e6fcf5,stroke:#0ca678,color:#013329,stroke-width:1.5px;
    classDef rise fill:#f8f0fc,stroke:#9c36b5,color:#4a1259,stroke-width:1.5px;
    classDef goal fill:#d3f9d8,stroke:#2f9e44,color:#0b3d20,stroke-width:2px;
    classDef fail fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-dasharray:5 4;
```

<div style={{display:'flex', gap:'8px', alignItems:'center', flexWrap:'wrap', margin:'0.75rem 0 0.25rem'}}>
  <strong>Wall-height curriculum (Steps 11–12, adjusting SINK only with rewards unchanged):</strong>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>0.5cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>1cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>2cm</span><span>→</span>
  <span style={{background:'#f1f8e9', border:'1.5px solid #588157', color:'#2b4a2b', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem'}}>3.5cm</span><span>→</span>
  <span style={{background:'#fff9db', border:'1.5px solid #f08c00', color:'#664d03', borderRadius:'12px', padding:'2px 12px', fontSize:'0.85rem', fontWeight:'700'}}>5cm 🏆 reward 79.4</span>
  <em style={{fontSize:'0.85rem', color:'#68707d'}}>Lower wall height first to verify success rate, then step up gradually; pass GIF acceptance at each height before continuing</em>
</div>

**Training hyperparameters held fixed throughout**:

- PPO (`rsl_rl`, `PPOWithSymmetry`), actor / critic `(512, 256, 128)` ELU, normalized observations.
- `lr 1e-3` adaptive (`desired_kl 0.01`), `clip 0.2`, `entropy 0.01`, `γ 0.99`, `λ 0.95`, `24 steps/env`.

<details>
<summary>What are PPO, rsl_rl, and PPOWithSymmetry?</summary>

- **PPO** (Proximal Policy Optimization): the reinforcement learning algorithm used throughout this course. Each update constrains how far the policy can move (`clip 0.2`) to avoid destroying previously learned skills in one step.
- **rsl_rl**: PyPI package `rsl-rl-lib`, an open-source RL library from ETH Zurich's Robotic Systems Lab (RSL) and the standard trainer across Isaac Lab / `mjlab`; the `uv run train` loop comes directly from it (pinned to `5.0.1` in this curriculum).
- **PPOWithSymmetry**: an `rsl_rl` PPO variant adding a **mirror symmetry loss**. MicroDuck is left–right symmetric: every observation frame is mirrored (swapping left/right leg joints and negating yaw/roll components), and any deviation from mirrored actions incurs a loss (weight `0.5`). Like data augmentation, each rollout teaches both "left leg leading" and "right leg leading" simultaneously while keeping gaits symmetric—roughly doubling sample efficiency in these experiments. The exact 61-D observation mirror mapping is defined in `src/mjlab_microduck/tasks/symmetry.py`.

</details>
- Teacher–student obs: wall state is exposed only to the critic; the actor receives no wall observations, so takeoff timing relies on stride cadence rather than vision.
- `6000–8000 iter` per stage (`2048 envs ≈ 3h`; `4096 envs ≈ 2–2.5h`).

**Total runtime**: along the minimal successful path, 12 stages take ~36–40 GPU-hours (~45–50 GPU-hours including rework, roughly 2 days of continuous compute). Factoring in manual GIF inspection and acceptance checks, plan for 4–6 days end-to-end.

## 2. Setup Before Starting \{#二动手前准备}

```bash
cd codes/practices/humanoid/microduck-wall-curriculum
UV_HTTP_TIMEOUT=600 uv sync --locked

# smoke test: 64 envs × 5 iter, verifying task registration and wall scene loading
WANDB_MODE=offline uv run train Mjlab-RouladeDiveWall-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --agent.max-iterations 5
```

**Success signal**: training iterations print cleanly and the command exits normally. `Mjlab-RouladeDiveWall-Flat-MicroDuck` is the main curriculum task; `DIVEWALL_*` environment variables toggle and tune every stage and are defined in `src/mjlab_microduck/tasks/microduck_roulade_env_cfg.py`.

Each step corresponds to a `scripts/train_phase*.sh` script that changes into the code directory, exports the full `DIVEWALL_*` configuration, resumes from the previous stage's checkpoint, and renders a playback GIF automatically upon completion. Override the warm-start checkpoint or iteration count via:

```bash
LOAD_RUN=<run_dir> LOAD_CKPT=<model_XXXX.pt> MAX_ITER=8000 ./scripts/train_phaseB24_wall_school.sh
```

:::info[GIF acceptance rule]

When rendering acceptance GIFs, always pass the exact `DIVEWALL_*` environment variables used during training. Otherwise wall height, spawn distance, or spawn-mix ratios will drift, invalidating playback as stage acceptance evidence.

:::

## 3. The 12-Step Curriculum (Main Reproduction Table) \{#三12-步课程表复现主表}

Each step below lists its reproduction settings, warm-start source, iteration budget, acceptance verdict, and the reasoning behind each reward adjustment—so you know what to inspect first if your run diverges.

### Step 0 · Prequel: Flat-Ground Forward Roll \{#第-0-步--前传平地翻滚}

**Config**: core roll chain `progress w12 + head_pivot w4`. **Acceptance**: in-place forward roll GIF.

**Design intent**: Lock in the back half of the chain—the roll itself—first. `progress` does not pay for raw cumulative roll angle; it rewards only **frontier increments**, preventing dithering in place, rocking back and forth, or farming angle past `2π`. `head_pivot` encourages tucking onto the head as a pivot. Once rolling is solid on its own, later steps focus purely on wall clearance and stand-up transitions.

<Figure caption="Step 0 · Flat-ground forward roll (isolated base skill)" width={640}>

![Step 0 · Flat-ground forward roll (isolated base skill)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/Mjlab-Roulade-Flat-MicroDuck.gif)

</Figure>

### Step 1 · A3 Jump School \{#第-1-步--a3-跳学校}

**Config**: `hop_forward` weight `6→15` (trunk `z > 0.13` height gate); `track 2→1`; `vx 0.25–0.6`. Warm-start: prequel ckpt · `6000 iter`. **Acceptance**: approach run toward wall + true jump.

**Design intent**: Early Phase A hit an exploit where "running paid better than jumping"—measured running score `1.16` vs. jumping `0.30`, so the policy stayed on the ground. Here jumping weight is raised to 3× tracking weight and the velocity command range is narrowed so sprinting cannot outscore jumping. Adding a **trunk-height gate** stops belly-scooting hops from earning jump credit, while `heading_hold` keeps the duck from steering around the wall.

<Figure caption="Step 1 · A3 Jump School: approach run + takeoff" width={640}>

![Step 1 · A3 Jump School: approach run + takeoff](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseA3_jump_final.gif)

</Figure>

### Step 2 · A4 True-Jump Graduation \{#第-2-步--a4-真跳毕业}

**Config**: `air_time_height_credit w6` **landing-time settlement** (dual airtime + peak-`z` gates); `overspeed −1.5`; `heading 6`. Warm-start: A3 · `6000 iter`. **Acceptance**: frame inspection confirming aerial `z ≥ 0.14` true jumps.

**Design intent**: Normal running gaits briefly go airborne too; rewarding airtime per tick makes faster running earn free jump credit. Switching to settlement on landing and requiring both airtime and peak height to pass thresholds closes that loophole, while `overspeed` penalizes fast-run farming. The priority here is not inflating jump weights, but defining precisely what counts as a jump.

<Figure caption="Step 2 · A4 True-Jump Graduation: airborne z >= 0.14" width={640}>

![Step 2 · A4 True-Jump Graduation: airborne z >= 0.14](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseA4_jump_final.gif)

</Figure>

### Step 3 · B5 1cm Critical Wall \{#第-3-步--b5-1cm-临界墙}

**Config**: spawn moved closer `0.40–0.65m`; `takeoff` `60°` gate; wall reward/penalty group enabled. Warm-start: A4 · `6000 iter`. **Acceptance**: `cleared` / `flight` metrics become non-zero for the first time.

**Design intent**: Six wall-free iterations still failed to stabilize genuine jumping, so a 1cm low wall is introduced. Existing small hops can clear 1cm, but clean clearance forces a forward-leaning dive—tying wall rewards to takeoff quality. Shortening spawn distance stops long approach runs from drifting sideways around the wall. The `60°` forward-lean gate reflects a hard physical constraint: **the wall top sits only ~2cm below standing CoM, so jumping straight upright cannot clear it**; the trunk must already pitch forward at takeoff.

<Figure caption="Step 3 · B5 1cm Critical Wall: close-range dive jump" width={640}>

![Step 3 · B5 1cm Critical Wall: close-range dive jump](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/B5_wall_07cm_fix.gif)

</Figure>

### Step 4 · B7 2cm Real Drop-Down Wall \{#第-4-步--b7-2cm-真降墙}

**Config**: `flight_clear_bonus 15` **one-shot latch**; `cleared` drip gated by `air_cross_gate`; wall contact `−2` / wall push `−3`. Warm-start: B5 · `6000 iter`. **Acceptance**: `8/8` clean wall clearances.

**Design intent**: In the B6 probe, 6 out of 8 ducks crawled over the wall on their bellies. Because a prone torso is ~7cm thick, a low wall cannot block belly-crawling, letting the policy still collect post-wall drip rewards. Gating the ongoing drip behind `air_cross_gate` restricts continuous clearance bonuses exclusively to episodes that genuinely flew over the wall. A 15-point one-shot jackpot highlights clean aerial vaulting while contact/push penalties suppress grabbing and shoving the wall.

<Figure caption="Step 4 · B7 2cm Real Drop-Down Wall: clean aerial clearance" width={640}>

![Step 4 · B7 2cm Real Drop-Down Wall: clean aerial clearance](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB7_wall_final.gif)

</Figure>

### Step 5 · B11 Takeoff Quality \{#第-5-步--b11-起跳质量}

**Config**: `takeoff` dual hard gates `vx ≥ 0.6` + `vz ≥ 0.25`; four-layer stand-up stack enabled. Warm-start: B7 · `6000 iter`. **Acceptance**: clean clearance—while lying flat after landing exposes the stand-up bottleneck.

**Design intent**: Earlier runs showed flat low-skimming dives that scraped over the wall with almost zero upward velocity. Adding the `vz ≥ 0.25` hard gate forces upward lift before pitching forward—otherwise takeoff scores zero. Meanwhile, the four-layer stand-up reward stack (landing attitude, uprightness, height, and crispness) is turned on. Wall clearance is now reliable, but GIFs show the duck lying flat afterward, shifting focus to recovery.

<Figure caption="Step 5 · B11 Takeoff Quality: dual hard-gated dive jump (lying flat exposes stand-up bottleneck)" width={640}>

![Step 5 · B11 Takeoff Quality: dual hard-gated dive jump (lying flat exposes stand-up bottleneck)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB11_wall_final.gif)

</Figure>

### Step 6 · B12 Stand-Up Chain Activation \{#第-6-步--b12-起身链激活}

**Config**: `rise` gate `180→150°`, `w→3`; `airborne` `260→180°`, `w→3`; `gate_hi 360°`. Warm-start: B11 · `6000 iter`. **Acceptance**: stands back up after clearing the wall for the first time.

**Design intent**: Diagnostic probes showed the policy stalling flat on its back at ~`173°`. Between that pose and standing upright, none of the original reward gates had triggered yet, leaving zero gradient across that segment. Lowering `rise` / `airborne` gates so they activate as soon as the supine pose begins, boosting weights to `3`, and opening upper bounds to `360°` (so over-rotation still receives recovery credit) got the duck back onto its feet after crossing the wall for the first time.

<Figure caption="Step 6 · B12 Stand-Up Chain Activation: first stand-up after wall clearance" width={640}>

![Step 6 · B12 Stand-Up Chain Activation: first stand-up after wall clearance](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB12_wall_final.gif)

</Figure>

### Step 7 · B14 Filling the Reward Vacuum \{#第-7-步--b14-填奖励真空}

**Config**: `preroll_kick w2` (`fold 0.6` + forward pitch rate `0.4`, window `20°–150°`); `stand_tax 8→3`. Warm-start: B12b · `6000 iter`. **Acceptance**: frontier pushes past ~`130°`.

**Design intent**: Pushing `stand_tax` up to `8` earlier only punished lying down and actually degraded the fragile stand-up emerging in B12b. Inspecting trajectories showed a missing positive signal between "prone → tucking head → pushing off into the roll." `preroll_kick` fills the `20°–150°` window by rewarding head-tucking (`0.6`, the geometric prerequisite for rolling over the crown) and forward pitch angular velocity against the ground (`0.4`), while `stand_tax` drops back to `3` to leave room for exploration.

<Figure caption="Step 7 · B14 Filling the Vacuum: frontier pushes past 130°" width={640}>

![Step 7 · B14 Filling the Vacuum: frontier pushes past 130°](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB14_wall_final.gif)

</Figure>

### Step 8 · B18 Midroll Reverse Curriculum ★ \{#第-8-步--b18-midroll-反向课程-}

**Config**: `midroll spawn 40%` (`0.15–0.40m` past wall, `165°–270°`, `2–5 rad/s` initial forward roll rate); `overhead_drive 1.5` (`180–240°`, grounded, `clip(ω/3, 0, 1)`). Warm-start: B14 · `8000 iter`. **Acceptance**: stand-up chain completes end-to-end.

**Design intent**: Across B12–B17, tuning rewards alone—lowering gates, reweighting, penalizing lying down, and widening shoulder roll bounds—left the frontier stuck at `90–140°` for two structural reasons:

- **Gradient bottleneck**: `progress` pays only for frontier increments. Once trapped in the supine potential well, frontier stops advancing, per-step reward drops to zero, and the policy receives no signal to keep pushing.
- **Data bottleneck**: for on-policy rollouts to cover states beyond `165°`, the policy must first roll there on its own—which is precisely what it cannot do. Without those samples, training cannot improve the back half of the roll.

To check whether rolling through is physically feasible, we ran `scripts/probe_static_roll_physics.py` across 76 open-loop trials—releasing the robot statically from varied initial angles—yielding three findings:

1. Rolling all the way over is physically feasible, with a critical angular velocity near `3 rad/s`;
2. `180–220°` (supine) is a stable potential well, with `210°` (face-down) the hardest window of the entire loop;
3. Continuous drive is mandatory past the crown—stopping mid-way fails.

Guided by those findings, B18 modifies both initial state distribution and reward. **midroll spawn** stops waiting for the policy to reach the hardest window on its own and initializes 40% of episodes directly into that phase:

<Figure caption="midroll spawn sampling: 40% of episodes initialize directly into the second half of the roll" width={800}>

![midroll spawn sampling: 40% of episodes initialize directly into the second half of the roll](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b18-midroll-spawn.webp)

</Figure>

`midroll spawn` never double-pays prior progress: the accumulator starts from the spawn angle, the head latch is pre-armed, and the rise clock starts immediately for spawns `≥ 260°`. Thus every midroll episode enters as a valid in-progress roll, letting the policy master the hardest back half first before reconnecting to the full chain.

While `midroll spawn` fixes sample coverage, **`overhead_drive`** supplies the missing dense signal across the stall window: inside `180–240°` while grounded, it pays `clip(ω/3, 0, 1)` per step (the `3 rad/s` denominator comes directly from the physics sweep). Stopping pays zero; sustained rotation earns continuous reward. Placed across the full chain, the five reward terms divide labor cleanly:

<Figure caption="B18 reward division of labor: five terms covering distinct motion phases" width={800}>

![B18 reward division of labor: five terms covering distinct motion phases](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b18-scene.webp)

</Figure>

The sample-distribution contrast between forward-only training and reverse curriculum looks like this:

```mermaid
flowchart LR
    subgraph FWD["❌ Forward-Only · B12–B17 (Stuck ~1 week)"]
        direction TB
        F1["Start from run; frontier stalls at 90–140°"] --> F2["180–220° potential well rarely appears in data"] --> F3["Zero progress delta → zero gradient → never learned"]
    end
    subgraph REV["✅ Reverse Curriculum · B18 (Solved in 8000 iter)"]
        direction TB
        R1["40% of episodes spawn at 165–270°"] --> R2["Hardest window gets 40% on-policy samples<br/>overhead_drive pays hourly for sustained torque"] --> R3["Frontier clears 240°; stand-up stack takes over → solved"]
    end
    F3 ==>|Breakthrough: inject samples straight into hardest window| R1

    classDef bad fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-width:1.5px;
    classDef good fill:#f1f8e9,stroke:#588157,color:#2b4a2b,stroke-width:1.5px;
    class F1,F2,F3 bad;
    class R1,R2,R3 good;
    style FWD fill:#fffafa,stroke:#c92a2a,stroke-dasharray:5 4
    style REV fill:#fbfff7,stroke:#588157
```

After this single 8000-iteration run, the frontier pushed cleanly past the stall point and the stand-up chain connected—producing the first acceptance GIF where MicroDuck clears the wall, completes a full roll, and stands back up under its own power.

<Figure caption="Step 8 · B18 midroll reverse curriculum: stand-up chain connected" width={640}>

![Step 8 · B18 midroll reverse curriculum: stand-up chain connected](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB18_wall_final.gif)

</Figure>

### Step 9 · B19 Full Chain Connected \{#第-9-步--b19-全链成立}

**Config**: `midroll 0.4→0.22`; `flight_pitch 1.5` (`15°→60°` ramp, `vx ≥ 0.5` gate, **no spin factor**). Warm-start: B18 · `8000 iter`. **Acceptance**: GIF shows run → dive jump → roll → run.

**Design intent**: Keeping 40% midroll spawns in B18 reduced practice samples for the approach and dive phases. Now that rolling and standing up work, dropping `MIDROLL_FRAC` to `0.22` shifts more rollouts back to full runs from the start. `flight_pitch` provides mid-air attitude gradient solely for forward pitch—without rewarding spin rate, since B15 already showed that scoring aerial spin lets the policy farm angle by whipping its body in place. Every segment of the chain now has dedicated reward coverage.

<Figure caption="Step 9 · B19 Full Chain Connected: run → dive jump → roll → run" width={640}>

![Step 9 · B19 Full Chain Connected: run → dive jump → roll → run](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/phaseB19_v2_front.gif)

</Figure>

### Step 10 · B20 Full Takeoff Dive \{#第-10-步--b20-把跳做足}

**Config**: steep `takeoff` dive gate `20/65°` + `w 6→12`. Warm-start: B19 · `8000 iter`. **Acceptance**: deep forward-lean dive takeoff.

**Design intent**: The full chain works, yet GIFs show an under-committed jump and an abrupt dive-to-roll transition. B16 could not handle a steep dive gate because the policy did not yet know how to roll out of it; by B20, requiring `20°` minimum forward lean (zero below `20°`, full score at `65°`) means the robot lands already half-inverted and flows straight into the roll rather than face-planting, pausing, and re-driving with its legs. Raising weight from `6` to `12` addresses probe telemetry showing this term contributing near zero to total return.

<Figure caption="Step 10 · B20 Steep Dive: deep forward-lean takeoff" width={640}>

![Step 10 · B20 Steep Dive: deep forward-lean takeoff](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b20v2_late_checkpoint.gif)

</Figure>

### Step 11 · B21 3.5cm Wall \{#第-11-步--b21-35cm-墙}

**Config**: zero reward changes, raise wall only (`WALL_SINK=0.085`); probed beforehand (apex margin `+8.4cm`). Warm-start: B20 · `8000 iter`. **Acceptance**: stable 3.5cm full chain.

**Design intent**: Strictly hold all other variables constant. Before raising the wall, a height probe measured `+8.4cm` of apex margin, confirming `3.5cm` is well inside physical reach; only the wall height changes next. If training fails, the wall step alone is isolated without hunting through reward edits.

<Figure caption="Step 11 · B21 3.5cm wall full chain" width={640}>

![Step 11 · B21 3.5cm wall full chain](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b21_35cm_v2.gif)

</Figure>

### Step 12 · B24 5cm (Finish Line) \{#第-12-步--b24-5cm终点}

**Config**: identical to B21 except one variable: `WALL_SINK` `0.085→0.070`. Warm-start: B21 · `8000 iter`. **Acceptance**: reward holds steady with no regression.

**Design intent**: Again change only wall height. With `3.5cm` verified, keep rewards untouched and raise effective wall height from `3.5cm` to `5cm`. Final reward holds flat without regression, completing the curriculum.

<Figure caption="Step 12 · B24/B22v2 5cm finish line (reward 79.4)" width={640}>

![Step 12 · B24/B22v2 5cm finish line (reward 79.4)](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/b22_5cm_v2.gif)

</Figure>

The following branches were tested and confirmed ineffective—skip them when reproducing: B13 (`stand_tax 8` penalized lying down with zero positive guidance), B15 (aerial spin scoring was exploited), B17 (morphology was not the bottleneck, so widening shoulder-roll gates did nothing), B22 (doubling approach distance at once exceeded the blind actor's stride-cadence timing), and the B23 direction (zero-wall control added no value).

## 4. Key Reward Design Quick Reference \{#四关键-reward-设计速查}

The map below unrolls the post-wall forward roll by angle, showing where each reward term acts and where training stalled historically. Here **roll angle (`accum`)** measures body rotation after crossing the wall: `0°` is upright, and `360°` completes one full roll back onto the feet.

<Figure caption="Full-circle roll reward map: poses, active windows, and historical stall points" width={800}>

![Full-circle roll reward map: poses, active windows, and historical stall points](@site/docs/practices/humanoid/microduck-rl/figs/wall-curriculum/roll-reward-map.webp)

</Figure>

Duck icons depict body attitude at each angle, colored bars indicate active reward windows, and red triangles mark where earlier runs stalled. Distinguish three terms:

- **Roll angle (`accum`)**: cumulative body rotation since landing past the wall—monotonically non-decreasing, serving as the progress bar for the entire recovery chain.
- **Frontier (`frontier`)**: the furthest roll progress already paid out. `progress` rewards only forward advances of `frontier`, so stalling or rocking back and forth earns zero.
- **Reward vacuum**: an angular interval where no reward term fires; small improvements produce zero score change and zero gradient. Earlier stall points all clustered near such vacuums.

| Roll angle | Motion phase | Primary rewards | Introduced at |
| --- | --- | --- | --- |
| `0–20°` | Just crossed wall and landed upright | `progress`: pays incremental reward only when advancing beyond prior progress | Step 0 |
| `20–150°` | Forward dive, head tuck, initiating roll | `preroll_kick`: head-to-ground tuck (`0.6`) + push-off pitch rate (`0.4`) | Step 7 |
| `150–260°` | Passing supine through face-down—hardest potential well | Early-unlocked `rise` / `airborne` stand-up stack + `overhead_drive` for sustained rotation | Steps 6, 8 |
| `260–360°` | Standing up, straightening, resuming run | Four-layer stand-up stack (attitude / uprightness / height / crispness) | Steps 5, 6 |

- **Core roll chain**: `progress` pays per `Δfrontier`, capped at `3 rad/s` per step; all roll terms pass through `_past_wall_mask` + accumulator gating (aerial spin does not count). Rolling before the wall scores zero—rolling must occur past the wall to settle.
- **Anti-reward-hacking design**: four common exploits and their countermeasures (red = exploit path, blue = gating defense):

```mermaid
flowchart TB
    subgraph ARM["🥊 Exploits vs. Countermeasures · Four Matchups"]
        X1["❌ Exploit: Running farms jump score<br/>Natural flight phase in running collects airtime points"]:::exploit -->|"Blocked"| G1["🛡 Gate: Landing-time settlement<br/>Dual hard gates on airtime + peak height"]:::gate
        X2["❌ Exploit: Belly crawl over wall<br/>7cm prone body slides past low wall"]:::exploit -->|"Blocked"| G2["🛡 Gate: cleared hooked to air_cross_gate<br/>Ongoing drip only for true aerial clearance"]:::gate
        X3["❌ Exploit: Aerial spin farming<br/>Whipping body in place racks up angle"]:::exploit -->|"Blocked"| G3["🛡 Gate: flight_pitch rewards lean only<br/>No spin factor · aerial roll excluded from progress"]:::gate
        X4["❌ Exploit: Head-plant push across wall<br/>Claiming flight jackpot without rolling"]:::exploit -->|"Blocked"| G4["🛡 Gate: Deferred jackpot payout<br/>Paid only after the roll actually completes"]:::gate
    end

    classDef exploit fill:#fff5f5,stroke:#c92a2a,color:#5c0000,stroke-width:1.5px;
    classDef gate fill:#e7f5ff,stroke:#1971c2,color:#0b3d66,stroke-width:1.5px;
    style ARM fill:#fffdf5,stroke:#e9ecef
```

- **One-shot jackpot**: `wall_flight_clear_bonus 15`, one-shot latch paid once. It supplies sparse credit assignment for the main milestone while dense shaping comes from `takeoff` / `flight` terms.
- **Final B24 config**: `B1=0, B3=1, B17=0, B18=1 (MIDROLL_FRAC=0.22), B21=1 + WALL_SINK=0.070, WALL_DIST=0.40,0.65, POSTDIVE_PROB=0`.

<details>
<summary>Want the complete derivation behind every term?</summary>

Full reward-iteration logs during curriculum development (including rationale, failure attribution, and W&B curve notes) remain in the author's training logs; this section summarizes the core configuration needed for reproduction.

</details>

## 5. 10 Lessons on Curriculum Design and Reproduction \{#五课程设计与复现的-10-点经验}

1. **Change only one variable at a time**: B24 changes only `SINK`. Editing multiple rewards and environment parameters together makes failures impossible to isolate.
2. **Verify via acceptance before stepping up**: Train each tier for `6000–8000 iter` and confirm the motion looks right in GIF playback before advancing. Warm-start from verified checkpoints, never from regressed ones.
3. **Check physical feasibility first**: When rolling stalled, 76 open-loop static physics sweeps pointed directly to the fix faster than blind reward tuning. Before raising wall height, probe jump threshold and apex margin first.
4. **Verify rewards can actually trigger**: Comparing the `0.14` flight height gate against `0.146` standing CoM showed how miscalibrated thresholds starve the policy of reward.
5. **Audit rewards for loopholes early**: Running's natural aerial phase originally farmed jump rewards until gated properly.
6. **Pair penalties with positive guidance**: Raising `stand_tax` alone crushed emerging stand-up attempts; adding `preroll_kick` supplied the missing positive signal for "prone → tuck head → push off."
7. **Train backward from critical intermediate states**: `midroll spawn` covered the hardest back half of the roll first, then gradually annealed down to reconnect the full chain.
8. **Keep curriculum jumps small**: Since the blind actor times takeoff via stride cadence, abrupt environment shifts break its learned rhythm and collapse the whole chain.
9. **Never trust training curves alone**: Accept every stage with rendered GIF playback. Higher reward does not guarantee natural gaits or valid transitions.
10. **Watch config override order**: Later blocks in `env_cfg` overwrite earlier settings. Run a quick probe after editing environment parameters before launching a multi-hour run.

## 6. Assets, Provenance, and Boundaries \{#六素材来源与边界}

All GIFs on this page are acceptance assets from the end of the curriculum, produced from the author's `run15` training and playback runs; they were not re-rendered frame-by-frame upon integration into this tutorial. When reproducing, judge acceptance from GIFs rendered with your own checkpoints and matching `DIVEWALL_*` settings.

- Code: `codes/practices/humanoid/microduck-wall-curriculum/`.
- Compatible combinations and regression tests are documented in the code directory's `README.md`; the rationale behind performance settings (`4096 envs`, `njmax 128`) is documented in `docs/perf/`.
- Licenses: code under Apache-2.0; 3D model files under CC BY-SA-NC per upstream terms.
- Related reading: [foundational tutorial](/docs/practices/humanoid/microduck-rl) and [experiment notes](/docs/practices/humanoid/microduck-rl/experiment-notes).
