---
title: "MicroDuck RL: Teach a Biped Duck One Skill"
sidebar_position: 2
displayed_sidebar: practicesHumanoidSidebar
description: "Watch motions, play with the reward lab, and launch your first PPO training run so MicroDuck learns through trial and error."
---

import {ActionGallery, TrainingLoop, RewardLab} from '@site/src/components/docs/practices/MicroDuckLesson';

# MicroDuck RL: Teach a Biped Duck One Skill

Without hard-coding every joint motion step by step—telling the duck only what behavior earns points—can it learn to stand back up, turn, or even kick a ball? Pick a video below and see its answer.

[Watch the motions first ↓](#先看你想教它哪一招) · [Train it yourself ↓](#动手启动你的第一次训练) · [Try the reward lab ↓](#你来设计奖励)

## First, Which Skill Do You Want to Teach It? \{#先看你想教它哪一招}

Below are playback clips of policies trained in simulation. Press play, then expand the question underneath each video. The three skills come from separate policies.

<ActionGallery />

In this lesson, we choose **flat-ground walking** as our hands-on task: the goal is intuitive, and it is easy to vary target speeds and inspect results. The stand-up and ball-kick skills above are motions you can explore further once you understand the training loop.

| Your track | What you need | What you can do afterward |
| --- | --- | --- |
| Browser preview | Just a browser | Understand the training loop and complete the reward lab and observation questions |
| Hands-on training | Linux, NVIDIA GPU, Git and `uv` installed | Launch a PPO run, save a checkpoint, and play back your own policy |
| Next challenge | Completed your first run | Modify one reward term and compare outcomes using videos and metrics |

You do not need to master every PPO equation upfront. Start with three concrete questions: **What can it sense? What can it control? What behaviors earn score?**

## MicroDuck Is Not Imitating a Video \{#小黄鸭不是在照着视频跳舞}

Imagine teaching a toddler to walk: you give a "walk forward" target, let them try, and give feedback based on the outcome. Here, feedback is computed by the reward function inside the simulator.

| Concept | What it is in the walking task | How to picture it |
| --- | --- | --- |
| observation | Body attitude signals, joint angles and velocities, target commands, etc. | How am I balanced right now, and where should I go? |
| action | Target joint positions sent to the actuator model to drive motion | How should my legs and body move next? |
| reward | Signals for tracking target velocity, holding posture, reducing jitter, etc. | Did this step get closer to the goal? |
| policy | A neural network mapping observations to actions | The movement habits MicroDuck gradually learns |
| checkpoint | A saved snapshot of model weights and training state | Saving current progress so you can reload or replay it |

This walking policy does not watch video frames to imitate them. The videos are post-training showcases; MuJoCo computes the physics, `mjlab` orchestrates the environment, and PPO updates the policy using experience collected from trial and error.

<TrainingLoop />

**Notice the difference between "taking one step" and "learning once"**: the policy continuously outputs actions step by step, whereas PPO gathers a full batch of experience before updating the network. Many parallel environments act like dozens of ducks practicing simultaneously and pooling their experience together.

## You Design the Reward \{#你来设计奖励}

Take a guess first: if you only reward "ball moves far," would a duck that slams the ball forward while collapsing onto the floor earn a high score? Use the three hypothetical outcomes below to test this in a quick lab.

<RewardLab />

Try accomplishing two things: first make "Kick and stay balanced" score highest; then raise the action cost until "Stand still" becomes the more profitable choice.

Real training also involves exploration, cumulative returns across entire trajectories, and termination rules. This lab builds intuition for scoring trade-offs—it does not train a full robot inside your browser.

## Hands-On: Launch Your First Training Run \{#动手启动你的第一次训练}

The commands below use Linux Bash inside the tutorial repository. This lesson follows the NVIDIA CUDA workflow; if you do not have a compatible GPU, you can complete the browser track above first. Initial installation downloads large dependencies, so allow sufficient network bandwidth and disk space.

### 1. Set Up the Environment: Verify You Can Find MicroDuck \{#1-准备环境确认能找到小黄鸭}

Clone the [tutorial repository](https://github.com/datawhalechina/dive-into-embodied-ai), enter the repository root, and run:

```bash
cd codes/practices/humanoid/microduck-rl
uv sync --locked
uv run python -c "import torch; print('CUDA available:', torch.cuda.is_available())"
uv run list-envs
```

**Success signal**: the CUDA check prints `True`, and `Mjlab-Velocity-Flat-MicroDuck` appears in the task list. All subsequent commands run from this code directory. Dependency versions are pinned in the lockfile—keep the locked configuration for your first run.

:::info[Can I download the exact models shown in the videos?]

The tutorial repository ships the code and showcase videos, without distributing the checkpoints behind these curated clips. Watch the videos first, then train your own model using the steps below. If an instructor provides a checkpoint file separately, verify the matching task ID and code version before replaying it.

:::

### 2. Run 5 Iterations First to Check the Full Pipeline \{#2-先跑-5-轮检查整条链路}

```bash
WANDB_MODE=offline uv run train Mjlab-Velocity-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --env.seed 42 --agent.seed 42 \
  --agent.max-iterations 5 \
  --agent.logger tensorboard \
  --agent.experiment-name tutorial_smoke \
  --agent.upload-model False
```

This step constructs the simulation environments, samples rollouts, and performs PPO updates. **Success signal**: training iteration logs appear in the terminal, the process exits cleanly, and logs are written under `logs/rsl_rl/tutorial_smoke/`. Five iterations verify that the pipeline runs—do not expect polished walking yet.

| Symptom | What to check first |
| --- | --- |
| `uv` not found | Install `uv` first, then run environment sync |
| CUDA check prints `False` | Check GPU visibility in the current environment and driver–PyTorch compatibility |
| Out of VRAM / OOM | Lower `num-envs` from 64 to 32 or 16 and rerun the short smoke test |
| Task not found | Verify you are in the right code directory and completed `uv sync --locked` |
| `NaN` / `Inf` appears | Save the error trace and config, then inspect model weights, observations, and rewards for invalid values |

### 3. Full Practice Run: Give It More Attempts \{#3-正式练习给它更多尝试机会}

Once the smoke test passes, launch the single-task training run below. It **starts a fresh experiment from scratch** rather than automatically resuming the 5-iteration smoke run.

```bash
WANDB_MODE=offline uv run train Mjlab-Velocity-Flat-MicroDuck \
  --env.scene.num-envs 64 \
  --env.seed 42 --agent.seed 42 \
  --agent.max-iterations 1500 \
  --agent.save-interval 100 \
  --agent.logger tensorboard \
  --agent.experiment-name tutorial_walk \
  --agent.run-name first_walk \
  --agent.upload-model False
```

1500 iterations is an observation budget for this exercise, not a threshold that guarantees mastery. Actual results and wall-clock time depend on configuration, hardware, and training dynamics. A checkpoint is saved every 100 iterations so you can review how the behavior develops.

To watch training curves, open another terminal in the same code directory and run:

```bash
uv run tensorboard --logdir logs/rsl_rl/tutorial_walk --port 6006
```

Open `http://localhost:6006` on the training machine, or forward port 6006 when training remotely. Start by checking whether mean return and episode length change and whether any numerical anomalies appear. **Once the reward climbs, inspect the rendered video to see what the policy actually learned.**

### 4. Play Back Your Own Checkpoint \{#4-打开自己的模型存档}

After training finishes, locate the highest-numbered checkpoint from your latest run:

```bash
CKPT=$(find logs/rsl_rl/tutorial_walk -type f -name 'model_*.pt' | sort -V | tail -n 1)
printf '%s\n' "$CKPT"
test -f "$CKPT" && echo "Checkpoint file found"
```

**Success signal**: an existing `.pt` file path is printed along with `Checkpoint file found`. If the path is empty, check whether training actually saved checkpoints before running any playback command. Keep the commands below in the same terminal session so `$CKPT` remains set.

When a desktop GUI is available, open the interactive viewer:

```bash
uv run play Mjlab-Velocity-Flat-MicroDuck \
  --checkpoint-file "$CKPT" \
  --num-envs 1
```

On a headless remote machine, render an MP4 video offscreen:

```bash
MUJOCO_GL=egl PYOPENGL_PLATFORM=egl \
uv run python scripts/render_mjlab_checkpoint.py \
  Mjlab-Velocity-Flat-MicroDuck \
  --checkpoint "$CKPT" \
  --mp4 /tmp/my-first-walk.mp4 \
  --frames 200 --lin-vel-x 0.15
```

**Success signal**: `/tmp/my-first-walk.mp4` is generated. Download it to your local machine and watch whether the duck moves forward, falls repeatedly, or jitters. Offscreen rendering still requires a working GPU/EGL stack—"headless" does not mean "GPU-free."

## Build a Growth Album for MicroDuck \{#给小黄鸭做一本成长相册}

Do not save only the best-looking clip. Render early, middle, and late checkpoints from the same training run so you can see where learning actually happens.

1. Open `logs/rsl_rl/tutorial_walk/`, find your run directory, pick three existing `model_*.pt` files, and record their iteration numbers.
2. Point `CKPT` to each file in turn and render with the exact same command, saving outputs separately as `early.mp4`, `middle.mp4`, and `late.mp4` so they do not overwrite one another.
3. Keep the task, commanded speed, seed, and camera view identical, and fill in the observation table below. Use actual iteration numbers from disk rather than assuming specific checkpoint numbers exist.

| Observation question | Early | Middle | Late |
| --- | --- | --- | --- |
| Can it stay upright continuously? | Record observation | Record observation | Record observation |
| Does it move in the commanded direction? | Record observation | Record observation | Record observation |
| Is there noticeable jitter or fall-induced reset? | Record observation | Record observation | Record observation |

The curated showcase clips on this page come from different tasks—never stitch them together as the progression of a single task. Your three matched-condition clips form the true growth album for your run.

<details>
<summary>Why shouldn't you compare total reward alone?</summary>

Total reward sums multiple weighted terms. Whenever you change a weight, the scale of the total score shifts too, so raw totals across two experiments are no longer directly comparable. Track task metrics under fixed commands—such as displacement, velocity error, and fall count—and interpret them alongside rendered video.

</details>

## Challenges: From Running Code to Designing Experiments \{#闯关从会运行到会设计}

### Challenge 1: What Happens When Walking Backward? \{#第-1-关倒着走会怎样}

Change `--lin-vel-x 0.15` in the offscreen playback command to `--lin-vel-x -0.1` and pick a new output filename. Predict the behavior first, then compare the videos.

<details>
<summary>Hint: Did we retrain the policy here?</summary>

No. You are reusing the exact same checkpoint and changing only the input command. Whether it can walk backward depends on its training distribution and policy generalization.

</details>

### Challenge 2: Less Jitter, or Faster Walking? \{#第-2-关少抖一点还是走快一点}

Inspect `action_rate_l2` and its associated curriculum schedule in `src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py`. Trace how this term and its weight evolve during training, then design an experiment changing only that setting.

<details>
<summary>Hint: Why isn't changing one number enough by itself to claim a valid ablation?</summary>

A curriculum schedule may overwrite the weight later in training. Verify the actual active configuration first; use a distinct `experiment-name` for the new run while keeping the baseline intact and holding all other conditions fixed. Reward changes require retraining—you cannot test them by replaying an old checkpoint.

</details>

### Challenge 3: Submit a MicroDuck Lab Report \{#第-3-关交一份小黄鸭实验报告}

Deliver two matched-condition videos, one comparison table, and three sentences: **What did you change? What did you observe? How will you verify the next step?** Even if performance regresses, explaining why it failed makes a valuable experiment.

## Community Advanced Case: Is Leaving the Ground Enough to Count as a Successful Jump? \{#社区进阶案例离地就算跳跃成功了吗}

Pause right before takeoff and predict what happens next; then play the video to watch body rotation, landing, and follow-up motion.

<video
  controls
  playsInline
  preload="none"
  style={{width: '100%', maxWidth: '960px'}}
  poster={require('@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-poster.webp').default}
  aria-label="MicroDuck obstacle-scene motion demo contributed by Sun Chengchao"
>
  <source src={require('@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-demo.mp4').default} type="video/mp4" />
  Your browser does not support video playback. Please use the MP4 link below.
</video>

**Author: Sun Chengchao, reposted with permission.** [Open MP4](@site/docs/practices/humanoid/microduck-rl/figs/community/sun-chengchao-obstacle-demo.mp4). This ~24-second clip comes from the author's training showcase for observation and discussion here; it is not the output of the single-task command above. The teaching copy preserves full visuals, strips audio, and keeps original playback speed.

### Breaking "Looks Good" Down into Checkable Phases \{#把动作好看拆成可检查的阶段}

| Phase | What to record while watching | What else is needed to verify claims |
| --- | --- | --- |
| Takeoff | Attitude before/after liftoff and visible speed change | Foot contact signals, vertical velocity definition, and sampling timestamps |
| Clearance / flip | Robot pose relative to the obstacle and whether the body flips | Obstacle geometry, full trajectory, and collision logs |
| Landing | Whether support is restored and whether visible instability occurs | Contact state, orientation, and termination reason |
| Continuation | Whether locomotion continues smoothly or jumps abruptly | Episode/reset logs and pre-defined completion criteria |

The overlaid `v`, `vz`, `z`, and `AIR` labels are the author's debug telemetry. Their coordinate frame, units, and `AIR` trigger logic would require inspecting the author's code; seeing a label alone does not prove obstacle clearance or landing success. Because this case provides the video without accompanying task code, checkpoint, or training config, we do not reverse-engineer reward functions, training times, or success rates from the footage.

Exercise: pick one jump attempt and log three instants—"pre-takeoff, mid-air, post-landing." List separately **what can be confirmed from the video** and **what requires telemetry logs to judge**, then define a measurable success criterion—for example, "clears the designated obstacle with zero collision, maintains support after landing, and moves forward for a specified duration." Distance, attitude tolerances, and duration must be fixed before evaluation.

<details>
<summary>Are the AIR tag and final standing frame alone enough?</summary>

No. Leaving the ground only shows a certain condition fired, and a final standing pose could come from an environment reset. Verifying full-motion success requires aligning contact, collision, and termination/reset logs with the video timeline against pre-defined task criteria.

</details>

## Going Deeper: Locate Every Layer in the Codebase \{#继续深入找到代码里的每一层}

| What you want to inspect | Where to start |
| --- | --- |
| How tasks are registered | `src/mjlab_microduck/tasks/__init__.py` |
| Walking observations, rewards, and curriculum | `src/mjlab_microduck/tasks/microduck_velocity_env_cfg.py` |
| How rewards and observations are computed | `src/mjlab_microduck/tasks/mdp.py` |
| How motors respond to target positions | `src/mjlab_microduck/actuator/` |
| How checkpoints render into video | `scripts/render_mjlab_checkpoint.py` |
| How skills chain together (run → jump → wall → roll) | [Wall-jump curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum) + `codes/practices/humanoid/microduck-wall-curriculum/` |

<details>
<summary>Advanced: What is PPO optimizing?</summary>

A policy does not chase single-step reward in isolation; it learns to maximize long-term return. From sampled rollouts, PPO estimates each action's advantage—how much better the outcome was than expected from that state—and clips the update so a single gradient step does not overwrite behaviors the policy already learned.

In the code, you can trace "environment config → rollout sampling → `rsl_rl` PPO update." Running a controlled pair of experiments first makes those algorithmic details far easier to connect.

</details>

Need model provenance, the full 18-mode table, acceptance fields, or creative motions? See [Experiment Notes and Creative Motions](/docs/practices/humanoid/microduck-rl/experiment-notes). Ready to chain single skills into a full sequence? Head to the [wall-jump curriculum](/docs/practices/humanoid/microduck-rl/wall-curriculum): 12 steps taking MicroDuck from flat-ground rolling to a full 5cm wall-jump chain. Those pages are for verification and extension—not prerequisites for completing this lesson.
