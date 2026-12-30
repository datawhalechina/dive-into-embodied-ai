---
sidebar_position: 6
title: SO-101 + LeRobot hardware tutorial
displayed_sidebar: practicesSo101CourseSidebar
---

# SO-101 + LeRobot hardware tutorial

This guide consolidates the physical bring-up workflow for [Hugging Face LeRobot](https://github.com/huggingface/lerobot) and the open-source low-cost desktop robot arm **SO-101** ([TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100)) into an **actionable, verifiable, zero-fabrication** 8-section engineering manual: covering hardware safety and mixed gear-ratio foolproofing, persistent serial `udev` binding and servo initialization, leader–follower calibration, multi-camera fixed exposure and software-paced sync, dataset recording and 5-step QA, STS3215 protection and communication troubleshooting, and ACT / SmolVLA preflight validation and bench acceptance templates.

:::note[Evidence scope and verification boundaries]
This manual strictly separates three categories of information and never mixes or fabricates numbers:

1. **Official specifications and public interfaces**: SO-101 joint IDs `1–6` and mixed gear-ratio configuration, Feetech `STS3215` public control-table registers (`6` / `13` / `19` / `40` / `55`), and `lerobot-*` CLI entry points align with [Hugging Face LeRobot SO-101 docs](https://huggingface.co/docs/lerobot/so101), [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100), and our site's [Actuators, teleoperation & bus selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture). Exact CLI flags and firmware details may vary across `lerobot` releases and servo batches—always verify against your vendor datasheet and `<command> --help` before running.
2. **Theoretical estimates and cross-page references**: Section 4's USB 2.0 `YUYV` bitrates are **theoretical uncompressed stream bandwidths** calculated directly from resolution and bit depth, not measured throughput on a specific host; Section 7's Wilson confidence interval intuition is referenced from [Embodied data flywheel & open benchmarks §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging).
3. **Unmeasured fields left blank**: The authoring environment has no physical SO-101 arm, USB cameras, or GPU training node attached, so this page contains **no fabricated real-robot success rates, end-to-end inference FPS, thermal rise curves, or training convergence numbers**; the acceptance checklists in Sections 3 and 7 intentionally leave blanks (`____`) to be filled in faithfully on the lab bench.
:::

```mermaid
flowchart TB
    subgraph R1["Hardware Bring-Up & Collection (§1–§5)"]
        direction LR
        S1["1. Power Safety & Setup · 7.4V/12V Isolation"] --> S2["2. Serial & udev · ID 1-6 / 1 Mbps"]
        S2 --> S3["3. Leader-Follower Calib · Suspended Homing"]
        S3 --> S4["4. V4L2 Camera Lock · Software Pacing"]
        S4 --> S5["5. Dataset Recording · 5-Step QA & Replay"]
    end
    subgraph R2["Troubleshooting, Policies & References (§6–§8)"]
        direction LR
        S6["6. Troubleshooting · Over-Temp / Overload / Drops"] --> S71["7.1 Read-Only Preflight · Shapes & Units"]
        S71 --> S72["7.2 ACT / SmolVLA · Smoke Run & Fine-Tuning"]
        S72 --> S73["7.3 Bench Acceptance · k/n & Safety Counts"]
        S73 --> S8["8. Cross-Links & Primary References"]
    end
    R1 --> R2
```

---

## 1. Hardware Specifications, Installation, and Power Safety Red Lines \{#hardware-and-safety}

### 1.1 SO-101 joint IDs, mixed gear ratios, and full-kit verification \{#so101-joint-table}

SO-101 uses **mixed gear ratios** on the **Leader** arm: higher reduction on shoulder lift to hold against gravity without sagging when released, and lower reduction on the wrist and gripper for smooth manual dragging. The **Follower** arm uses `1:345` high reduction across all 6 joints for stronger payload and gripping force. A full kit (1 Leader + 1 Follower) comprises **`7× 1:345` + `2× 1:191` + `3× 1:147`**—12 `Feetech STS3215` serial bus servos in total (12-bit magnetic encoder, `4096 step/rev ≈ 0.088°`).

| Servo ID | Joint Function | Leader Arm (**`7.4 V` ONLY**) | Follower Arm (`7.4 V` standard / `12 V` high-torque) | Engineering Rationale |
| :---: | :--- | :---: | :---: | :--- |
| **1** | Shoulder Pan | `STS3215-C044` (`1:191`) | `STS3215-C001` (`7.4 V`) or `C018`/`C047` (`12 V`), all `1:345` | Balances smooth horizontal rotation with load capacity |
| **2** | Shoulder Lift | **`STS3215-C001`** (`1:345`) | `STS3215-C001` or `C018`/`C047` (`1:345`) | Resists leader self-weight to prevent arm collapse on release |
| **3** | Elbow Flex | `STS3215-C044` (`1:191`) | `STS3215-C001` or `C018`/`C047` (`1:345`) | Balances gravity against manual drag resistance |
| **4** | Wrist Flex | `STS3215-C046` (`1:147`) | `STS3215-C001` or `C018`/`C047` (`1:345`) | Low distal resistance and fast tracking |
| **5** | Wrist Roll | `STS3215-C046` (`1:147`) | `STS3215-C001` or `C018`/`C047` (`1:345`) | Low distal resistance and fast tracking |
| **6** | Gripper | `STS3215-C046` (`1:147`) | `STS3215-C001` or `C018`/`C047` (`1:345`) | Light trigger feel and crisp response |

Different distributor catalogs state nominal stall torque for `C044`, `C001`, and `C018`/`C047` under slightly different test conventions (see [Actuators, teleoperation & bus selection §1.1](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#actuator-taxonomy)). **Do not extrapolate continuous load torque linearly from gear ratio alone**; rely on the shipped vendor datasheet and bench thermal testing for actual load limits.

:::danger[Highest-priority electrical and mechanical safety red lines]
- **NEVER mix 12 V and 7.4 V power**: If you use a `12 V` high-torque Follower (`C018` / `C047`), **never** plug the `12 V` power brick into the `7.4 V`-only Leader controller board (`C044` / `C001` / `C046`), or you will immediately burn out the driver board and servos. Use **color-coded heat-shrink tubing/labels for physical foolproofing**, and check port voltage unloaded with a multimeter before every power-on or cable swap.
- **Mechanical mounting and work envelope**: Clamp both Leader and Follower bases firmly to the workbench with C-clamps or a heavy baseplate. Clear all personnel and fragile objects from the arm's reach envelope before first power-on or replay, and keep a power strip or physical kill switch within single-hand reach of the operator.
- **Review physical safety first**: When scaling to higher-payload arms or human–robot shared workspaces, also read [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees).
:::

### 1.2 Host setup and installing LeRobot with Feetech support \{#install-lerobot}

Use **Ubuntu 22.04 + Python 3.10+** inside an isolated virtual environment to avoid polluting system Python or conflicting with other simulation environments in this repo:

```bash
# 1. Create and activate an isolated virtual environment
python3 -m venv .venv-so101
source .venv-so101/bin/activate
pip install --upgrade pip

# 2. Install LeRobot with Feetech serial bus servo dependencies
pip install 'lerobot[feetech]'

# 3. Record the installed version and verify real CLI subcommands & flags
python3 -c "import lerobot; print(lerobot.__version__)"
lerobot-find-port --help
lerobot-setup-motors --help
lerobot-calibrate --help
```

:::tip[Version pinning discipline]
`lerobot` evolves rapidly: CLI flag names (such as local dataset root flags or camera JSON formats) and dataset layouts (`v2.1` vs `v3.0`) differ across minor releases. Once your hardware loop runs end-to-end, immediately run `pip freeze > requirements-so101.lock.txt` or pin the exact Git commit—**never upgrade `lerobot` mid-collection or mid-training without regression checks**. For comparison, [ACT bimanual training](/docs/practices/vla/act) (currently in Chinese) pins `lerobot[aloha,training]==0.6.1`; keep that environment separate from your SO-101 `[feetech]` environment.
:::

---

## 2. Serial Port Mapping, Persistent Permissions, and Motor Initialization \{#serial-ports-and-udev}

### 2.1 Port discovery and `dialout` group permissions \{#find-port-and-permissions}

On Linux, USB-to-serial adapters enumerate as `/dev/ttyACM*` (typical CDC-ACM controllers) or `/dev/ttyUSB*` (typical CH340/FTDI chips); on macOS they typically appear as `/dev/tty.usbmodem*`. After connecting data-capable USB cables (not charge-only cables), locate the Leader and Follower ports with the built-in unplug-diff utility:

```bash
# Follow the prompt to unplug the target arm's USB cable and press Enter
lerobot-find-port
```

If opening the serial port fails with `Permission denied`, add your user to the `dialout` group and **re-login to your terminal session** (never rely on `sudo chmod 777 /dev/ttyACM0` as a permanent workaround):

```bash
sudo usermod -aG dialout "$USER"
# Re-login to your desktop/SSH session (or run `newgrp dialout` in the current shell), then verify
groups "$USER"
```

### 2.2 Persistent Leader/Follower aliases via `/dev/serial/by-id/` and `udev` \{#udev-rules}

`/dev/ttyACM0` and `/dev/ttyACM1` can swap across plug order or host reboots—**if Leader and Follower ports swap, calibration files and teleoperation commands go to the wrong arm**. Inspect the stable `/dev/serial/by-id/` symlinks first, then pin fixed `/dev/so101_leader` and `/dev/so101_follower` aliases with `udev`:

```bash
# 1. Inspect persistent by-id symlinks
ls -l /dev/serial/by-id/

# 2. Query USB attributes for the target port (replace ttyACM0 with your actual device)
udevadm info -a -n /dev/ttyACM0 | grep -E 'ATTRS\{idVendor\}|ATTRS\{idProduct\}|ATTRS\{serial\}' | head -n 12
```

If the two adapter boards have **distinct** `serial` numbers, create `/etc/udev/rules.d/99-so101.rules` (replace the placeholders with your actual measured values):

```text
# /etc/udev/rules.d/99-so101.rules (replace with actual idVendor / idProduct / serial)
SUBSYSTEM=="tty", ATTRS{idVendor}=="<LEADER_VID>", ATTRS{idProduct}=="<LEADER_PID>", ATTRS{serial}=="<LEADER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_leader"
SUBSYSTEM=="tty", ATTRS{idVendor}=="<FOLLOWER_VID>", ATTRS{idProduct}=="<FOLLOWER_PID>", ATTRS{serial}=="<FOLLOWER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_follower"
```

```bash
sudo udevadm control --reload-rules
sudo udevadm trigger
ls -l /dev/so101_leader /dev/so101_follower
```

:::note[If both adapters share the same serial string or use FTDI chips]
- If low-cost adapters report an empty or identical `ATTRS{serial}`, match on `KERNELS=="..."` (pinning the physical motherboard USB port path) and label the ports physically; update the rule whenever you move cables to a different USB port.
- If the kernel driver is `ftdi_sio` (rather than `cdc_acm` or `ch341`), Linux's default `latency_timer = 16 ms` batches small packets and introduces `~60 Hz` staircase jitter (see [Actuators, teleoperation & bus selection §4](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety)). Inspect `cat /sys/bus/usb-serial/devices/ttyUSB0/latency_timer` and set it to `1` via `udev` or startup scripts if needed.
:::

### 2.3 Configuring IDs 1–6 and 1 Mbps baud rate via `lerobot-setup-motors` \{#setup-motors}

Brand-new `STS3215` servos usually ship with factory **ID `1`**. Before final assembly (or with the daisy-chain disconnected), **connect only ONE servo at a time** to the driver board so multiple servos sharing ID `1` do not collide on the half-duplex bus and corrupt writes:

```bash
# Configure Follower servos one by one (interactive prompts ask for motors 6 -> 1)
lerobot-setup-motors \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower

# Configure Leader servos one by one (verify 7.4 V power ONLY!)
lerobot-setup-motors \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader
```

**Key STS3215 EEPROM register constraints** (verify these whenever using vendor debug tools or custom scripts):

| Decimal Addr (Hex) | Register Name | Memory | Default & Semantics |
| :---: | :--- | :---: | :--- |
| **`6`** (`0x06`) | `Baud Rate` | EEPROM | Default **`0` = `1,000,000 bps`** (`1 Mbps`; `1`=`500 kbps`, `2`=`250 kbps`, `4`=`115.2 kbps`, etc. LeRobot expects `1 Mbps` across the entire bus) |
| **`40`** (`0x28`) | `Torque Enable` | RAM | `0` = torque disabled (free to turn by hand), `1` = torque enabled; **disable torque (`0`) before writing EEPROM** |
| **`55`** (`0x37`) | `Lock` | EEPROM | `0` = unlocked for non-volatile EEPROM writes, `1` = write-protected (default `1`); re-lock after changing ID or baud rate |

---

## 3. Leader–Follower Calibration and Suspended Homing Verification \{#leader-follower-calibration}

### 3.1 Running `lerobot-calibrate` with fixed `--robot.id` / `--teleop.id` \{#run-calibrate}

Calibration maps raw 12-bit encoder counts to consistent physical zero offsets, joint range limits, and sign polarities. **Assign a permanent, fixed ID string to each physical arm**, otherwise teleoperation, recording, and replay cannot locate the matching calibration file:

```bash
# Calibrate Follower (verify 7.4 V / 12 V supply match first)
lerobot-calibrate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01

# Calibrate Leader (7.4 V ONLY)
lerobot-calibrate \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

The interactive flow has two phases: first gently position all joints in the official **mechanical middle pose** (see [LeRobot SO-101 docs](https://huggingface.co/docs/lerobot/so101)) and press Enter; then slowly sweep every axis through its full minimum and maximum physical travel without slamming hard stops, and save.

**Calibration JSON path and versioning**: Files are saved by default under `~/.cache/huggingface/lerobot/calibration/` (typically `robots/so101_follower/<robot.id>.json` and `teleoperators/so101_leader/<teleop.id>.json`; check your local CLI output for exact subpaths). Back up these JSON files alongside assembly notes. **If you ever re-seat a servo horn or replace a servo, you must recalibrate**—never reuse calibration JSON across different physical arms.

### 3.2 Low-speed / suspended homing check with `lerobot-teleoperate` \{#teleop-check}

On first coupled motion, **place the Follower in a clear, suspended posture** and work in a two-person pair (one operator slowly moves the Leader; the second watches the workspace and keeps a hand on the physical power cut-off):

```bash
lerobot-teleoperate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

If visualization dependencies are installed, append `--display_data=true` (verify your installed backend such as Rerun/Foxglove via `--help`) to monitor live joint traces. Verify one axis at a time: small-angle tracking → full gripper open/close → return-to-home pose → check for high-frequency buzzing when stationary.

### 3.3 Blank calibration & teleop sign-off sheet \{#calibration-signoff}

> **Usage rule**: Fill in `____` blanks strictly after running actual bench checks—**never pre-fill "Pass" before physical testing**.

| Check Item | Measured Bench Record / Value | Status (Fill On-Site) |
| :--- | :--- | :---: |
| Leader unloaded bus voltage (target `7.4 V`) | `____ V` | `____` |
| Follower unloaded bus voltage (`7.4 V` std or `12 V` high-torque) | `____ V` | `____` |
| `udev` persistent aliases (`/dev/so101_leader`, `/dev/so101_follower`) | `____` | `____` |
| Calibration IDs & JSON path (`~/.cache/huggingface/lerobot/calibration/...`) | `____` | `____` |
| Joints 1–6 polarity, full-range clearance & homing check | `____` | `____` |
| 30 s stationary hover: buzz / abnormal heat / read timeouts | `____` | `____` |
| E-stop / physical power cut-off single-hand reach & response | `____` | `____` |
| Sign-off date / Operator / Safety spotter | `____ / ____ / ____` | `____` |

---

## 4. Multi-Camera Configuration, V4L2 Parameter Locking, and Software Pacing \{#camera-sync}

### 4.1 Enumerating cameras and pinning `/dev/v4l/by-id/` paths \{#find-cameras}

Imitation learning and VLA policies are highly sensitive to **viewpoint drift and auto-exposure fluctuations**. Use at least **1 global third-person camera** (e.g., `front`) + **1 wrist-mounted camera** (`wrist`). Enumerate OpenCV devices with LeRobot and inspect persistent V4L2 symlinks:

```bash
# Scan available OpenCV cameras (writes preview snapshots & index metadata)
lerobot-find-cameras opencv

# List persistent V4L2 device symlinks that survive reboots
ls -l /dev/v4l/by-id/
```

Prefer stable `/dev/v4l/by-id/...` strings for `index_or_path` (run `lerobot-record --help` first to check whether your installed version accepts string paths or integer indices; if integer indices are required, verify `v4l2-ctl --list-devices` before every session).

### 4.2 Locking exposure, white balance, and focus with `v4l2-ctl` \{#v4l2-lock}

Auto-exposure, auto white balance, and continuous autofocus dynamically shift image brightness and color temperature whenever the arm passes over glossy surfaces or casts shadows, tricking policies into misreading lighting shifts as object motion. **Query your exact camera's supported control names and ranges before locking them**:

```bash
# 1. Inspect supported controls and allowed values (replace videoX with your target camera)
v4l2-ctl -d /dev/videoX --list-ctrls

# 2. Example: disable auto exposure / auto white balance / autofocus and lock fixed values
# Note: UVC control names and enum values (e.g., auto_exposure=1 vs 3) vary by camera—verify with --list-ctrls!
v4l2-ctl -d /dev/videoX \
  --set-ctrl=auto_exposure=1 \
  --set-ctrl=exposure_time_absolute=<EXPOSURE_VAL> \
  --set-ctrl=white_balance_automatic=0 \
  --set-ctrl=white_balance_temperature=<WB_TEMP_K> \
  --set-ctrl=focus_automatic_continuous=0 \
  --set-ctrl=focus_absolute=<FOCUS_VAL>
```

Re-run your locking script after every power cycle or camera replug (many UVC cameras revert to auto mode when unpowered), and keep ambient bench lighting and camera mounts physically fixed throughout collection and evaluation.

### 4.3 Avoiding USB 2.0 hub `YUYV` bandwidth contention \{#usb-bandwidth}

When multiple cameras share a single USB 2.0 hub or motherboard root controller, **uncompressed `YUYV` streams easily saturate isochronous USB bandwidth**, causing the second camera to fail opening, throw `VIDIOC_STREAMON` errors, freeze, or drop to half frame rate. Estimating theoretical uncompressed payload bandwidth (`2 Bytes/pixel`, excluding protocol framing overhead, not measured host throughput):

- 1× `640×480 @ 30 fps` `YUYV` ≈ $640 \times 480 \times 2 \times 30 \times 8\text{ bps} \approx 147.5\text{ Mbps}$;
- 2× concurrent streams ≈ **$294.9\text{ Mbps}$**, already pressing against practical single-bus USB 2.0 (`480 Mbps` nominal) isochronous scheduling limits;
- 3× concurrent streams ≈ **$442.4\text{ Mbps}$**, virtually guaranteeing frame drops and bus contention.

**Two immediate mitigations**:

1. **Switch to `MJPG` format** (where your `lerobot` camera config supports setting `fourcc`, verified via `v4l2-ctl --list-formats-ext`), trading modest CPU decode work for dramatically lower USB wire bitrate;
2. **Split across independent USB root controllers**: inspect `lsusb -t` and distribute the front camera, wrist camera, and Leader/Follower serial adapters across separate motherboard Root Hubs (or a multi-controller USB 3.x card)—**never cram all cameras and serial buses onto one unpowered USB 2.0 hub**.

### 4.4 Boundary between software pacing and hardware genlock \{#software-sync-boundary}

**LeRobot's default capture loop is software-paced** (software pacing + host timestamping), **not hardware genlock**. Even when every camera and the robot loop specify `fps: 30`, actual exposure instants, UVC internal buffering, USB polling, and Linux scheduler jitter introduce millisecond-to-tens-of-milliseconds skew across views and joint states (do not assume exact numbers without measuring your specific rig).

- Keep teleoperation motions **smooth and deliberate**, avoiding violent high-speed whips that turn small timestamp skew into large spatial errors;
- To build quantitative intuition on affine clock skew, outlier spike filtering, and how residual timing error $\Delta t_{\text{res}}$ distorts 3D geometry, pair this with our [Sensor time-sync & extrinsic projection sandbox](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) and [Odometry, timestamps & state estimation §2](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency).

---

## 5. Dataset Recording, Five-Step QA, and Safe Replay \{#dataset-recording-and-qa}

### 5.1 Recording a local dataset with `lerobot-record` \{#record-dataset}

For your first closed loop, disable Hub uploads (`--dataset.push_to_hub=false`) until all local recording and QA checks pass:

```bash
lerobot-record \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --robot.cameras="{ front: {type: opencv, index_or_path: /dev/v4l/by-id/<FRONT_CAM>, width: 640, height: 480, fps: 30}, wrist: {type: opencv, index_or_path: /dev/v4l/by-id/<WRIST_CAM>, width: 640, height: 480, fps: 30} }" \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01 \
  --display_data=true \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --dataset.single_task="Pick up the block and place it in the tray" \
  --dataset.num_episodes=20 \
  --dataset.push_to_hub=false
```

- **Recording hotkeys** (when terminal/viewer window is focused, per CLI prompts):
  - **`→`** (Right arrow): finish early and **save** the current episode, entering reset countdown;
  - **`←`** (Left arrow): **discard** the current episode (e.g., missed grasp or collision) and re-record immediately;
  - **`ESC`**: cleanly stop the recording session and flush metadata to disk.
- **Note**: Episode duration flags (such as `--dataset.episode_time_s` / `--dataset.reset_time_s`) and camera dictionary keys vary across `lerobot` versions—run `lerobot-record --help` before starting.

### 5.2 Inspecting episodes with `lerobot-dataset-viz` \{#visualize-dataset}

```bash
# Inspect episode 0 locally (drop --mode local if reading from Hugging Face Hub)
lerobot-dataset-viz \
  --repo-id <YOUR_NAME>/so101_pick_place_v1 \
  --mode local \
  --episode-index 0
```

Once a dataset is published to Hugging Face Hub, you can also inspect video frames and joint trajectories in the browser via the [LeRobot Dataset Visualizer Space](https://huggingface.co/spaces/lerobot/visualize_dataset).

### 5.3 Five-step inspection order and actionable QA checklist \{#five-step-qa}

Consistent with the top-down audit flow in the [LeRobot course notes](/docs/practices/robot-arm/data-collection/lerobot-course) (currently in Chinese) and [Embodied data flywheel §2.1](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-three-layers), always inspect any unfamiliar or freshly recorded `LeRobotDataset` in **this exact five-step order** (note that `v2.1` and `v3.0` differ in sharding templates and auxiliary metadata such as `meta/episodes.jsonl`—always treat `meta/info.json` as authoritative):

```text
1. meta/info.json    -> Check fps, total_episodes, feature keys/shapes, data_path/video_path templates
2. meta/stats.json   -> Check state/action min, max, mean, std (catch zero-variance dead axes or spikes)
3. meta/tasks.jsonl  -> Check task_index-to-language string mapping for uniqueness and typos
4. data/*            -> Spot-check Parquet tables: monotonic timestamp, contiguous frame_index, no NaN/Inf
5. videos/*          -> Spot-check MP4 streams: orientation, sharpness, steady exposure, no black/dropped frames
```

**Pre-training QA checklist**:

- [ ] **Monotonic timestamps**: `timestamp` strictly increases within every episode with no backward jumps, duplicates, or negative values; frame spacing `dt` stays tightly clustered around `1/fps`.
- [ ] **Contiguous `frame_index` and consistent `episode_index`**: Every episode runs `frame_index` from `0` to `length - 1` with no gaps left behind by manual row deletion.
- [ ] **Black frames, drops, and occlusion spot-check**: All camera streams under `videos/*` are free of black frames, green/purple decode corruption, severe defocus, or operator arms repeatedly intruding into the global view.
- [ ] **Zero-variance and outlier checks**: `meta/stats.json` shows no unexpected `std == 0` dead channel (e.g., unplugged gripper encoder) and no physical out-of-range spikes.
- [ ] **Target-command vs. measured-state semantics**: Confirm `action` stores **leader target joint angles** while `observation.state` stores **follower measured encoder angles**, with consistent units and gripper sign across the whole batch; **never** mix data recorded under different calibrations or incompatible action semantics (e.g., absolute angles vs. delta poses).
- [ ] **Success/failure isolation and anti-leakage group split**: Exclude failed/incomplete episodes from pure SFT imitation sets; if keeping failures for advantage or value learning (e.g., RECAP), tag them explicitly with `is_success: false` and exclude them from SFT normalization stats. **Never split train/val randomly by frame**—always use a **group split** by object instance, tabletop layout, lighting, or operator, and never leak held-out validation/test episodes into `stats.json`.

### 5.4 Low-speed safety verification with `lerobot-replay` \{#replay-safety}

Before launching any policy training, replay one smooth, QA-passed short episode on the physical Follower to verify that **"recorded trajectories reproduce cleanly on the real hardware"**:

```bash
lerobot-replay \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --dataset.episode=0
```

**Replay safety protocol**: Clear roughly `1 m` around the workspace and remove fragile targets; verify the Follower's current posture is close to frame `0` of the replayed episode so step 1 does not whip violently; keep one hand on the physical power cut-off / E-stop throughout; listen for gear grinding, slipping, or desk impacts. If you only need offline file readability checks, use the read-only Python script in Section 7 instead.

---

## 6. Hardware, Bus, and Control Troubleshooting Table \{#troubleshooting}

<div className="wide-table">

| Symptom | Key Register / Mechanism | Common Root Causes | Diagnostic & Corrective Actions |
| :--- | :--- | :--- | :--- |
| **A joint suddenly goes limp mid-motion and collapses when pushed** (over-temperature protection) | STS3215 register **`13`** (`Max Temperature Limit`), factory default **`70 °C`** | Shoulder lift (ID `2`) holding heavy cantilevered gravity torque too long, poor airflow, or excessive stiffness causing continuous copper heating | Power down immediately and cool; verify a lower-ratio servo was not installed at ID `2`; shorten continuous runs and avoid static high-torque stall poses; **never blindly raise register `13` to push through overheating** |
| **Gripper or joint stalls for ~2 s and then drops torque** (overload / over-current unload) | STS3215 register **`19`** (`Unload Condition`), factory default **`44`** (`0x2C` = Bit 2 over-temp + Bit 3 over-current + Bit 5 overload) | Gripper squeezing a rigid object past travel, link hitting the table/hard stop, or power brownout during sustained stall (*per common firmware docs*: >`80%` load for ~`2 s` triggers torque unload; check your batch datasheet for exact thresholds) | Clear mechanical collision immediately, tune gripper soft limits and target compliance; check bus voltage droop under multi-axis load with a multimeter; support the arm before resetting torque |
| **`1 Mbps` half-duplex packet drops, read timeouts, or intermittent errors** | TTL half-duplex daisy chain has no hardware arbitration—only one request/reply at a time | Loose Molex/3-pin harness, duplicate servo IDs on the bus, underpowered USB hub, power wires bundled tightly with signal wires, or FTDI `latency_timer = 16 ms` | Ping servos one at a time directly to isolate bad cables or motors; verify unique IDs `1–6` and register `6` = `0` (`1 Mbps`) everywhere; set `latency_timer = 1` if using `ftdi_sio` |
| **High-frequency chatter, buzzing, or overshoot on stop** | Excessive position-loop gain, supply ripple/droop, or severe host loop jitter | Undersized PSU current rating sagging under concurrent motion, loop rate exceeding serial round-trip capacity, loose servo horns, or human hand tremor passed from Leader | Test at lower speed, tighten all horns and fasteners; verify PSU peak current headroom; eliminate CPU background spikes and USB camera contention; tune position-loop damping gently per vendor docs if needed |
| **Reversed teleop direction, dead axis, or drifting zero offset** | Calibration JSON mismatch, horn slip, or swapped servo IDs | Wrong `--robot.id` / `--teleop.id`, re-assembled horn without recalibrating, swapped joint IDs, or one offline servo | Verify loaded JSON files under `~/.cache/huggingface/lerobot/calibration/`; check physical joint ordering for IDs `1–6`; re-run `lerobot-calibrate` and repeat suspended homing |
| **Replay diverges from demo, or sim-trained policy shows large real bias** | Control-semantic mismatch, gear backlash, and latency lag | Mixing leader target angles with follower measured angles, gear backlash/gravity sag steady-state error, camera exposure or software sync lag, or supply voltage mismatch altering torque-speed envelope | Re-check §5.3 "target vs. measured" semantics and calibration consistency; reduce motion speed/amplitude; use `lerobot-replay` to separate hardware replay error from policy prediction error; see [Embodied policy debugging playbook](/docs/overview/embodied-debugging-playbook) |

</div>

---

## 7. Bridging to ACT / SmolVLA: Preflight Script, Training Commands, and Bench Acceptance \{#policy-validation-and-training}

### 7.1 Read-only Python dataset preflight script \{#dataset-preflight-script}

Before submitting any dataset to GPU training, run this **read-only preflight validator** (it modifies and uploads nothing) to verify `meta/info.json`, `delta_timestamps` temporal windows, finiteness (`NaN`/`Inf`), tensor shapes, padding masks, and action/state ranges and zero-variance channels:

```python
#!/usr/bin/env python3
"""Read-only preflight validator for a local LeRobotDataset before ACT / SmolVLA training.

Usage (inside the pinned lerobot environment):
  python preflight_so101.py --repo-id <YOUR_NAME>/so101_pick_place_v1 --root <LOCAL_DATASET_ROOT>
"""

import argparse
import json
import math
from pathlib import Path

import torch
from lerobot.datasets.lerobot_dataset import LeRobotDataset


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-id", required=True)
    parser.add_argument("--root", default=None, help="Local dataset directory (optional)")
    parser.add_argument("--sample-index", type=int, default=0, help="Frame index (0 tests boundary pad mask)")
    parser.add_argument("--horizon", type=int, default=16, help="Action chunk length to probe")
    args = parser.parse_args()

    # 1. Inspect meta/info.json first (do not hard-code dataset layout version)
    root_path = Path(args.root) if args.root else Path.home() / ".cache/huggingface/lerobot" / args.repo_id
    info_path = root_path / "meta" / "info.json"
    if not info_path.is_file():
        raise FileNotFoundError(f"Missing meta/info.json at {info_path}")
    info = json.loads(info_path.read_text(encoding="utf-8"))
    fps = float(info["fps"])
    features = info.get("features", {})
    print(f"[info] fps={fps}, total_episodes={info.get('total_episodes')}, total_frames={info.get('total_frames')}")
    print(f"[info] feature keys: {sorted(features.keys())}")
    if fps <= 0 or not math.isfinite(fps):
        raise ValueError(f"Invalid fps: {fps}")

    # 2. Build delta_timestamps aligned to info.json fps
    action_deltas = [i / fps for i in range(args.horizon)]
    delta_timestamps = {"action": action_deltas}
    if "observation.state" in features:
        delta_timestamps["observation.state"] = [0.0]

    ds = LeRobotDataset(args.repo_id, root=args.root, delta_timestamps=delta_timestamps)
    sample = ds[args.sample_index]

    # 3. Check NaN/Inf, tensor shapes, and padding masks
    for key, val in sample.items():
        if isinstance(val, torch.Tensor):
            if val.is_floating_point() and not torch.isfinite(val).all():
                raise ValueError(f"Non-finite (NaN/Inf) values detected in '{key}' at index {args.sample_index}")
            print(f"[sample] {key}: shape={tuple(val.shape)}, dtype={val.dtype}")
        else:
            print(f"[sample] {key}: {val!r}")

    if "action_is_pad" in sample:
        pad_mask = sample["action_is_pad"]
        if pad_mask.dtype != torch.bool:
            print(f"[warn] Expected bool mask for 'action_is_pad', got {pad_mask.dtype}")
        print(f"[mask] action_is_pad true_count={int(pad_mask.sum())}/{pad_mask.numel()}")
    else:
        print("[warn] 'action_is_pad' missing — verify boundary padding mask in your installed lerobot version")

    # 4. Check action/state dimension, range, and zero-variance channels over a bounded sample
    probe_n = min(len(ds), 512)
    if probe_n == 0:
        raise ValueError("Dataset contains 0 frames")
    for key in ("observation.state", "action"):
        if key not in features:
            continue
        expected_shape = tuple(features[key]["shape"])
        rows = [ds[i][key][0] if ds[i][key].ndim >= 2 else ds[i][key] for i in range(probe_n)]
        stacked = torch.stack([r.float() for r in rows], dim=0)
        if tuple(stacked.shape[1:]) != expected_shape:
            raise ValueError(f"Shape mismatch for '{key}': expected {expected_shape}, got {tuple(stacked.shape[1:])}")
        std = stacked.std(dim=0)
        zero_var_dims = (std == 0).nonzero(as_tuple=False).flatten().tolist()
        print(
            f"[stats/{key}] n={probe_n}, min={stacked.min(dim=0).values.tolist()}, "
            f"max={stacked.max(dim=0).values.tolist()}"
        )
        if zero_var_dims:
            print(f"[warn/{key}] zero-variance channels detected: {zero_var_dims}")

    print("[ok] Read-only preflight finished. Remember to mask padded steps in custom training losses.")


if __name__ == "__main__":
    main()
```

### 7.2 ACT and SmolVLA fine-tuning command templates \{#training-commands}

After passing the read-only preflight check, run a tiny smoke test first (e.g., `--steps=2`) to verify data loading, backprop, and checkpoint writing before launching full training. The flags below follow public `lerobot-train` CLI conventions—**always verify exact flags with `lerobot-train --help` on your pinned version**:

```bash
# Track A: Single-task precision pick-and-place baseline — ACT (no language conditioning, high sample efficiency)
lerobot-train \
  --policy.type=act \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --output_dir=outputs/train/act_so101_v1 \
  --job_name=act_so101_v1 \
  --policy.device=cuda \
  --policy.push_to_hub=false

# Track B: Lightweight language-conditioned VLA — fine-tune lerobot/smolvla_base
# Note --rename_map direction: {"your_dataset_obs_key": "pretrained_policy_expected_obs_key"}
lerobot-train \
  --policy.type=smolvla \
  --policy.path=lerobot/smolvla_base \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --output_dir=outputs/train/smolvla_so101_v1 \
  --job_name=smolvla_so101_v1 \
  --policy.device=cuda \
  --batch_size=8 \
  --steps=20000 \
  --policy.scheduler_decay_steps=20000 \
  --policy.use_amp=false \
  --rename_map='{"observation.images.front": "observation.images.camera1", "observation.images.wrist": "observation.images.camera2"}' \
  --policy.push_to_hub=false
```

:::tip[`--rename_map` and short-run training reminders]
- **Key alignment via `--rename_map`**: `lerobot/smolvla_base` expects fixed pretrained camera keys (e.g., `observation.images.camera1`, `observation.images.camera2`, `observation.images.camera3`). If your dataset uses `front` / `wrist`, you **must** pass a valid JSON string to `--rename_map` mapping source keys to policy keys. The mapping applies only to observation keys (images/state), not `action`, and **must remain identical during evaluation and deployment inference**.
- **10 GB consumer GPU notes**: Drawing on empirical lessons from [Quaddle Chapter 7: SmolVLA fine-tuning & 8.2× speedup](/docs/practices/quadruped/quaddle-mujoco/vla-training), lower `--batch_size` first when VRAM is tight and keep `--policy.scheduler_decay_steps` matched to total `--steps`. Under some `lerobot` releases (such as `0.6.1`), standard `lerobot-train` with `bf16` AMP can hit `GradScaler` compatibility errors—keep `--policy.use_amp=false` if that occurs.
- **Never transfer external benchmarks directly to SO-101**: VRAM and success-rate numbers in [ACT bimanual training (CUDA)](/docs/practices/vla/act) (currently in Chinese) and [Quaddle SmolVLA](/docs/practices/quadruped/quaddle-mujoco/vla-training) come from their respective simulation tasks and serve solely as engineering order-of-magnitude references.
:::

### 7.3 Blank real-robot acceptance log template (never pre-fill estimates) \{#real-eval-template}

Following the statistical discipline in [Embodied data flywheel §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging), small-sample evaluation has high variance: at true success rate $p = 0.5$ over $n = 20$ episodes, the binomial standard error is `11.2` percentage points (95% Wilson CI $\approx [29.9\%, 70.1\%]$). Fix your initial object pose list and random seeds, separate `val` (model selection) from `test` (final one-shot acceptance), and record real bench outcomes below:

<div className="wide-table">

| Experiment (Policy / Dataset Version) | Checkpoint / Git SHA | Cameras & Res / `fps` | Split (`val`/`test`) | Success `k/n` | 95% Wilson CI | E-Stops | Over-Temp Unload (reg `13`) | Overload Unload (reg `19`) | Limit / Collision Count | Stale-Frame Count | Notes (Primary Failure Mode & Setup) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `<ACT baseline>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<SmolVLA fine-tune>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<Candidate + next data>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |

</div>

---

## 8. Bidirectional Cross-Links and Primary References \{#next-steps}

- **Data flywheel & course spine** (bidirectional loop):
  - [Embodied data flywheel & open benchmarks](/docs/practices/robot-arm/imitation-learning/placeholder) (`LeRobotDataset` three-layer layout, group split, anti-leakage YAML eval template, and anti-overfitting checklist)
  - [LeRobot course notes in Chinese](/docs/practices/robot-arm/data-collection/lerobot-course) (currently in Chinese; Units 0–2 fundamentals, kinematics, and `delta_timestamps` motivation)
- **Hardware selection, physical safety & low-level buses**:
  - [Actuators, teleoperation & bus selection](/docs/foundations/hardware/actuators-teleop-and-bus-architecture) (SO-101 mixed gear ratios and voltage isolation, ALOHA / GELLO / UMI / VR trade-offs)
  - [Physical safety engineering & fault-tree analysis](/docs/foundations/hardware/physical-safety-and-fault-trees) (collaborative safety envelopes, hardwired STO/SS1, and FTA)
  - [Open-source robot hardware ecosystem](/docs/foundations/hardware/open-source-hardware-ecosystem) (upgrading beyond SO-101 to ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite)
  - [CAN & MCU communication](/docs/foundations/communication/can-mcu) (currently in Chinese)
- **Time sync, control stacks & debugging playbook**:
  - [Sensor time-sync & extrinsic projection sandbox](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [Odometry, timestamps & state estimation](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency)
  - [ROS 2 arm control guide](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [RUA robot-arm MCP sandbox](/docs/practices/robot-arm/rua-mcp-sandbox)
  - [Embodied policy debugging & failure diagnosis playbook](/docs/overview/embodied-debugging-playbook)
- **Imitation learning & VLA policy extensions**:
  - [VLA Chapter 6: ACT architecture & key mechanisms](/docs/foundations/vla/act_action_chunking) · [ACT bimanual training (CUDA)](/docs/practices/vla/act) (currently in Chinese) · [ACT bimanual training (AMD ROCm)](/docs/practices/amd/vla-act) (currently in Chinese)
  - [VLA Chapter 13: Edge low-latency deployment & tri-rate async architecture](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [VLA Chapter 14: Open-weights VLAs & humanoid models (SmolVLA route)](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla)
  - [Quaddle Chapter 7: SmolVLA fine-tuning, 8.2× speedup & Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
- **Primary official repositories & references**:
  - [huggingface/lerobot](https://github.com/huggingface/lerobot) · [Hugging Face LeRobot SO-101 official docs](https://huggingface.co/docs/lerobot/so101)
  - [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) (BOM, 3D-printed parts, and assembly guide)
  - [lerobot/smolvla_base](https://huggingface.co/lerobot/smolvla_base) · [SmolVLA paper `arXiv:2506.01844`](https://arxiv.org/abs/2506.01844)
  - Feetech `STS3215` public control-table register specification (always verify against your shipped batch / vendor datasheet)
