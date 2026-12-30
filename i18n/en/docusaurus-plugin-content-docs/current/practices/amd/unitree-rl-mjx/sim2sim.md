---
title: "3. ONNX Export and Official-Stack Sim2Sim"
sidebar_position: 4
displayed_sidebar: practicesAmdSidebar
description: "Export the MJX-trained Go2 policy to ONNX and load it into the unmodified official Unitree unitree_mujoco simulation bridge and C++ controller for closed-loop Sim2Sim and tracking-error evaluation."
---

# 3. ONNX Export and Official-Stack Sim2Sim

Training runs in MJX, but the policy ultimately targets Unitree's official deployment stack. This chapter exports the `params.bin` trained in the [previous section](./training) to ONNX, loads it into the **unmodified** official `unitree_mujoco` simulation bridge + Go2 C++ controller, steps through the `Passive → FixStand → Velocity` state machine, and executes velocity commands.

## Step 1: Export and Install the Policy \{#export-policy}

Run from `codes/practices/amd/unitree-rl-mjx/`:

```bash
uv run python -m unitree_rl_mjx.export.install \
  --robot go2 \
  --params runs/go2-full/params.bin \
  --dest <unitree_rl_mjlab checkout dir> \
  --version v1
```

:::tip[Reuse the Pretrained Policy Included in the Repo]
Do not want to wait hours for training first? The repository ships a pretrained policy for the exact same task at `policies/go2/velocity/v0/` (ONNX + `deploy.yaml`). Copy the entire `v0/` directory into `deploy/robots/go2/config/policy/velocity/` inside the upstream checkout to skip this step.
:::

The export script performs three tasks automatically:

1. Bakes observation normalization into the ONNX graph (`Sub` / `Div` nodes) with `batch = 1` fixed to match the official runtime's tensor allocation;
2. Generates the configuration following the official `deploy.yaml` contract (joint mapping, PD gains, observation order, and command ranges are all derived from training constants);
3. Enforces a numerical parity contract—the JAX policy and ONNX must satisfy element-wise `|Δ| < 1e-5` on representative observations, or installation is rejected.

The installed artifacts are written to `deploy/robots/go2/config/policy/velocity/v1/`, and the controller automatically selects the lexicographically latest version containing `exported/`.

## Step 2: Build the Official C++ Stack \{#build-cpp-stack}

Linux is required (the deployment stack bundles `onnxruntime-linux` and DDS). Dependencies include `eigen >= 3.4`, `yaml-cpp` (static library), [`unitree_sdk2`](https://github.com/unitreerobotics/unitree_sdk2), `fmt`, `spdlog`, and `glfw3`. Key build notes:

- `unitree_sdk2` requires system `eigen`; pass `-DBUILD_EXAMPLES=OFF` to skip building examples.
- If `spdlog` is built against external `fmt`, consumers must compile with `-DSPDLOG_FMT_EXTERNAL`.

```bash
P=<dependency install prefix>
REPO=<unitree_rl_mjlab checkout dir>

# Go2 controller
cmake -S "$REPO/deploy/robots/go2" -B build/go2_controller \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$P" \
  -DCMAKE_CXX_FLAGS="-I$P/include -I$P/include/eigen3 -I$P/include/ddscxx -DSPDLOG_FMT_EXTERNAL" \
  -DCMAKE_EXE_LINKER_FLAGS="-L$P/lib -Wl,-rpath,$P/lib"
cmake --build build/go2_controller -j

# MuJoCo simulation bridge (unitree_mujoco)
M="$REPO/simulate/mujoco/lib"
cmake -S "$REPO/simulate" -B build/unitree_mujoco \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="$P" \
  -DCMAKE_CXX_FLAGS="-I$P/include -I$P/include/ddscxx -DSPDLOG_FMT_EXTERNAL" \
  -DCMAKE_EXE_LINKER_FLAGS="-L$P/lib -Wl,-rpath,$P/lib -Wl,-rpath,$M"
cmake --build build/unitree_mujoco -j
```

Both binaries locate configuration files relative to **their own executable paths**:

- `unitree_mujoco` reads `config.yaml` from its parent directory (robot, scene XML, DDS interface, joystick device); set the scene to `go2`, and use absolute paths.
- `go2_ctrl` reads `config.yaml` and the `config/` policy tree from its own directory—symlink them to `deploy/robots/go2/config` inside the checkout directory.

## Step 3: Closed-Loop Run \{#closed-loop-run}

1. Launch the simulation bridge (run directly with a display attached; on headless servers, use `Xvfb :99` + `DISPLAY=:99`).
2. Launch the controller: `./go2_ctrl -n lo` (DDS communicates over local loopback).
3. Gamepad controls: `LT + ↑` enters `FixStand` (stand up), `RT + A` enters `Velocity` (policy takes over), left stick controls translation, right stick controls turning, and `LT + B` returns to `Passive`.

:::info[Scripted Testing Without a Physical Gamepad]
The simulation bridge reads only 8-byte Linux `js_event` structs from `joystick_device` without issuing `ioctl` calls. You can create a named pipe via `mkfifo /tmp/js0.fifo`, point `joystick_device` to that pipe, and write events from a script for fully automated reproduction (Xbox layout: buttons `A=0`, `B=1`; axes `LT=2`, `RT=5`, D-pad vertical axis `7` with negative = up; left stick `0/1`, right stick `3/4`, range `±32768`).
:::

## Measured Reference: MJX vs. Official Stack Tracking Comparison \{#sim2sim-results}

Measured on both sides using the exact same training checkpoint (steady-state mean after stripping the first 2 s transient):

| Command Segment | Command | Inside MJX | Official Stack Sim2Sim |
| :--- | :--- | :---: | :---: |
| Forward | `vx = 1.0 m/s` | `0.93` | `0.85` |
| Lateral | `vy = 0.4 m/s` | `0.30` | `0.18` |
| In-place turn | `wz = 0.8 rad/s` | `0.81` | `0.41` |

- **Forward walking transfers well**; lateral and yaw speeds attenuate by roughly half on the official stack, mainly due to simulator and model differences (the official scene uses full collisions, different solver parameters, and a 1 kHz PD execution path).
- **Known semantic difference**: yaw commands in the training environment are generated by a heading servo, whereas the deployment stack passes raw joystick input directly as `wz`—sustained full-speed rotation sits at the edge of the training distribution.

---

Previous: [← 2. Train the Go2 Velocity Policy](./training) · Return: [Go2 Locomotion Overview](/docs/practices/amd/unitree-rl-mjx) · Further: [Try Go2 in the Online Simulation Lab](/simulation)
