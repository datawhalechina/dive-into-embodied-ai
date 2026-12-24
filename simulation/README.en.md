# Online simulation model library

[中文](README.md) · [Italiano](README.it.md)

The `/simulation` route shares one catalog across Chinese, English, and Italian. **Free control** turns keyboard and touch input into movement commands. **Policy showcase** supplies the model's `demoCommand` automatically. Physics and policy inference run in a browser Worker; there is no remote training service.

## Included models

| Model | Controller | Movement |
| --- | --- | --- |
| Unitree Go2 | Repository PPO v0 ONNX weights, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| Unitree G1 (12-DoF) | `unitree_rl_gym` lower-body LSTM ONNX weights, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| Unitree H1 (10-DoF) | `unitree_rl_gym` full-size humanoid LSTM ONNX weights, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| Unitree H1-2 (12-DoF) | `unitree_rl_gym` full-size humanoid LSTM ONNX weights, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| Pupper v3 | Project 8M-step PPO checkpoint, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| MicroDuck | 14-DoF PPO walking ONNX + XL330 BAM M6 motor model, 50 Hz inference | Forward, reverse, turning, strafing, push recovery |
| Petoi Quaddle | 36D 4-beat continuous-velocity PMTG-PPO (4M steps, 50 Hz) + 52D Residual PPO + 46-skill library + OLED | Slow/Standard/Fast gears, low-roll smooth walk, zero-pause steering, 4 combos, 46 postures/stunts, push recovery |

All 7 robots share four selectable arenas in the top bar: **Open Arena**, **Ring Sprint** (5-gate time attack with S/A/B rank and local best times), **Slalom Run** (real MuJoCo physical collision pylons and finish chicane), and **Stair Hunt** (robot-scaled physical 3-tier steps and energy crystal pickups), plus four live-switchable 360° WebP panoramic backdrops (**Studio**, **Alpine**, **Sunset**, **Night**) with PMREM environment reflections, matched lighting, and a radial-fade textured ground plane. Arena obstacles inject static `<worldbody>` geoms only, adding zero DOFs so ONNX policy observation dimensions remain unchanged.

Go2 uses 47 observations in training order FL / FR / RL / RR: body angular velocity, projected gravity, commands, gait phase, joint state, and previous actions. Normalization is embedded in ONNX. Actions become joint targets and PD torques, mapped by joint name to actuator order. Stop sends zero velocity; pause freezes physics.

The original `scene_go2.xml` retains inertias, joints, actuators, and collision geometry. The build removes visual meshes that require a separate download and displays collision shapes instead. Provenance, weight hashes, and licenses ship with the assets. Browser checks do not validate physical hardware or training quality.

Unitree G1 (12-DoF), Unitree H1 (10-DoF, 1.8 m full-size), and Unitree H1-2 (12-DoF with 2-axis ankles) share a lower-body recurrent (LSTM) adapter exported from `unitree_rl_gym` (BSD 3-Clause) as stateless ONNX graphs (`obs` 47-D for G1/H1-2 or 41-D for H1, plus 64-D `h_in / c_in` hidden states, 50 Hz control, 2 ms physics step, `< 1.5e-6` parity vs TorchScript). Visual STL meshes are decimated (G1: `24.0 → 1.49 MB`, H1: `14.15 → 1.02 MB`, H1-2: `39.37 → 1.66 MB`) while keeping original inertias, joint limits, and foot contacts. Policy-controlled models also support the **Push** button (or `P` while the scene is focused) to apply an instantaneous horizontal velocity impulse and test balance recovery.

## Pupper v3 and MicroDuck

Pupper v3 uses the archived 8M-step PPO checkpoint in `cs123/6.rl_pupper_v2_5` with original meshes. Its 53 observations follow FR / FL / RR / RL ordering, including the training coordinate transforms and trot phase. Physics runs at 4 ms, control at 20 ms, with action scale 0.5, EMA filtering, and KP=5 / KD=0.25. A zero command still allows some drift.

The practice project's `web/` folder contains ONNX, configuration, native reference samples, and source hashes. To regenerate, install `onnx==1.23.2` and `onnxruntime==1.31.1` in the cs123 SB3/PyTorch environment, then run `codes/practices/quadruped/cs123/.venv/bin/python scripts/export-pupper-web.py` from the repository root. The exporter compares 256 deterministic SB3 and ONNX actions. Website builds use the saved export without Python or training dependencies.

MicroDuck uses original `scene_walk.xml` meshes with a trained 61-D observation PPO walking policy (`web/policy.onnx`, normalizer baked in, `< 1e-6` parity vs PyTorch). The browser adapter reproduces the training **XL330 BAM M6 voltage/back-EMF/current-limited DC motor law** and **4-step (20 ms) command lag** (5 ms physics step, 50 Hz control), supporting walking, reversing, strafing, turning in place, clean zero-command stopping, and push recovery. Upstream code license and mesh license notice ship with the assets.

Petoi Quaddle in `/simulation` runs a **36-D 4-beat continuous-velocity PMTG-PPO ONNX** policy (`web/pmtg_ppo.onnx`, 4M steps, 50 Hz, `±0.24 rad` closed-loop attitude smoothing over a zero-pause 4-beat lateral-sequence dog-walk generator, exported by `scripts/export-quaddle-pmtg-web.py`) for smooth Slow/Standard/Fast free driving, alongside all 46 verified Petoi skills, the 52-D command residual PPO (`web/command_ppo.onnx`), simulated OLED eyes, push testing, and live PPO toggling (`V`).

## Adding trained models

1. Store distributable model assets, weights, inference configuration, and licenses with the practice project. Export browser-compatible ONNX; `.pt`, `.pth`, and SB3 `.zip` files cannot run directly.
2. Register an ID, name, `kind`, `adapter`, source paths, tracking body, camera distance, demo command, and tutorial in `models.json`. Another policy using the same Go2 contract can reuse its adapter.
3. For a different robot or policy, add a `runtime/` adapter and connect it in `worker.mjs` and `scripts/simulation-assets.cjs`. Specify observation order and frames, history, normalization, action scaling, joint order, timing, initialization, and reset. An ONNX file alone does not define these. The inference adapters support the known Go2 and Pupper contracts, not arbitrary uploaded weights.
4. Update model descriptions in all three languages. Edit source files only; `static/simulation-assets/` and `static/quaddle/` are generated. Do not fetch unpinned models or execute user scripts during builds.
5. Add real physics/inference checks for movement, stopping, reset, and invalid outputs. Run `check:simulation`, `check:quaddle-web`, `typecheck`, `assets:webp:check`, `build`, `check:i18n`, and `check:page-markdown` with npm.

Browser checks should cover keyboard and touch, mode/model switching, release, focus loss, hidden pages, pause/reset, repeated loading, error recovery, narrow screens, and both color themes. Shortcuts only apply when the scene has focus; leaving clears commands. Slower devices may run below real time without catching up after background suspension.
