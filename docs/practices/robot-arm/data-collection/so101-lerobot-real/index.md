---
sidebar_position: 6
title: SO-101 + LeRobot 真机教程
displayed_sidebar: practicesSo101CourseSidebar
---

# SO-101 + LeRobot 真机教程

本手册把 [Hugging Face LeRobot](https://github.com/huggingface/lerobot) 与开源低成本桌面机械臂 **SO-101**（[TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100)）的真机上线流程收束为一份**可落地、可复核、零虚构指标**的 8 节工程操作指南：覆盖硬件安全与混合减速比防呆、串口 `udev` 固化与舵机初始化、主从臂标定、多视角相机固定曝光与软件节拍同步、数据集录制与五步质检、STS3215 保护与通信故障排错、以及 ACT / SmolVLA 预检脚本与真机验收模板。

:::note[证据口径与验证边界]
本手册严格区分三类信息，严禁混用或编造数据：

1. **官方规格与公开接口口径**：SO-101 关节 ID `1–6` 与混合减速比配置、Feetech `STS3215` 公开内存表寄存器（`6` / `13` / `19` / `40` / `55`）以及 `lerobot-*` CLI 工具入口，对齐 [Hugging Face LeRobot SO-101 文档](https://huggingface.co/docs/lerobot/so101)、[TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) 与站内 [执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)。不同批次固件与 `lerobot` 发布版本在子参数细节上可能存在差异，执行前务必核对原厂器件手册与本机 `<command> --help`。
2. **理论估算与跨页引用**：第 4 节 USB 2.0 `YUYV` 码率属于按分辨率与位深直接计算的**理论未压缩流带宽**，非某台主机的实测吞吐；第 7 节 Wilson 置信区间直觉引自站内 [具身数据飞轮与开源评测基准全景 §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging)。
3. **未在真机执行故留空的项目**：本文编写环境未连接 SO-101 实体机械臂、USB 相机或 GPU 训练节点，因此**不包含任何编造的真机成功率、端到端推理 FPS、温升曲线或训练收敛数字**；第 3 节与第 7 节的验收记录栏统一留空（`____`），待实验现场如实回填。
:::

```mermaid
flowchart TB
    subgraph R1["硬件上线与采集（§1–§5）"]
        direction LR
        S1["1. 供电安全与安装 · 7.4V/12V 隔离"] --> S2["2. 串口与 udev · ID 1-6 / 1 Mbps"]
        S2 --> S3["3. 主从臂标定 · 悬空回零验收"]
        S3 --> S4["4. 相机 V4L2 固定 · 软件节拍同步"]
        S4 --> S5["5. 录制数据集 · 五步质检与回放"]
    end
    subgraph R2["排错、策略对接与参考（§6–§8）"]
        direction LR
        S6["6. 故障排错 · 过温 / 过载 / 丢帧"] --> S71["7.1 只读预检 · 张量与量纲校验"]
        S71 --> S72["7.2 ACT / SmolVLA · 冒烟与微调"]
        S72 --> S73["7.3 真机验收表 · k/n 与安全计数"]
        S73 --> S8["8. 双向互链与一手参考"]
    end
    R1 --> R2
```

---

## 1. 硬件规格、安装与供电安全红线 \{#hardware-and-safety}

### 1.1 SO-101 关节 ID、混合减速比与整套核对 \{#so101-joint-table}

SO-101 在主臂（Leader）上采用**混合减速比**：肩部抬升用高齿比抗自重、避免松手塌臂，腕部与夹爪用低齿比保持人手拖动顺滑；从臂（Follower）则全部使用 `1:345` 高齿比以提供足够抓持与抗载能力。整套（1 主 + 1 从）合计 **`7× 1:345` + `2× 1:191` + `3× 1:147`** 共 12 颗 `Feetech STS3215` 串口总线舵机（12-bit 磁编码器，`4096 step/rev ≈ 0.088°`）。

| 舵机 ID | 关节功能 | 主臂（Leader，**仅限 `7.4 V`**） | 从臂（Follower，`7.4 V` 标准 / `12 V` 高力矩） | 工程设计意图 |
| :---: | :--- | :---: | :---: | :--- |
| **1** | 肩水平旋转（Shoulder Pan） | `STS3215-C044`（`1:191`） | `STS3215-C001`（`7.4 V`）或 `C018`/`C047`（`12 V`），均 `1:345` | 兼顾水平转臂顺滑度与承载 |
| **2** | 肩俯仰抬升（Shoulder Lift） | **`STS3215-C001`**（`1:345`） | `STS3215-C001` 或 `C018`/`C047`（`1:345`） | 抗主臂自重，防止松手塌臂 |
| **3** | 肘部弯曲（Elbow Flex） | `STS3215-C044`（`1:191`） | `STS3215-C001` 或 `C018`/`C047`（`1:345`） | 平衡重力与人工拖动阻力 |
| **4** | 腕部俯仰（Wrist Flex） | `STS3215-C046`（`1:147`） | `STS3215-C001` 或 `C018`/`C047`（`1:345`） | 末端低阻力、快速随动 |
| **5** | 腕部滚转（Wrist Roll） | `STS3215-C046`（`1:147`） | `STS3215-C001` 或 `C018`/`C047`（`1:345`） | 末端低阻力、快速随动 |
| **6** | 夹爪开合（Gripper） | `STS3215-C046`（`1:147`） | `STS3215-C001` 或 `C018`/`C047`（`1:345`） | 轻快扳机手感与响应 |

不同分销商目录对 `C044`、`C001` 与 `C018`/`C047` 的标称堵转转矩口径存在差异（详见 [执行器、遥操作与总线选型 §1.1](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#actuator-taxonomy)），**不要仅凭减速比线性外推持续负载转矩**；实际限载以随货原厂手册与台架温升测试为准。

:::danger[最高优先级电气与机械安全红线]
- **严禁 12 V 混接 7.4 V**：若采用 `12 V` 高力矩从臂（`C018` / `C047`），**绝对禁止**把 `12 V` 电源适配器插到仅支持 `7.4 V` 的主臂驱动板（`C044` / `C001` / `C046`）上，否则会瞬间烧毁控制板与舵机。请用**异色热缩管/标签做物理防呆**，每次换线或重新上电前先用万用表空载复核端口电压。
- **机械固定与工作包络**：主/从臂底座必须用桌夹（C-clamp）或重型底板稳固锁紧在台面；首次上电与回放测试时清空臂展包络内人员与易碎物，电源排插或硬开关放在操作员单手可立即切断的位置。
- **先看物理安全体系**：涉及更高负载机械臂或人机共享空间时，请同步阅读 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)。
:::

### 1.2 主机与 LeRobot（Feetech 扩展）安装 \{#install-lerobot}

推荐使用 **Ubuntu 22.04 + Python 3.10+** 与独立虚拟环境，避免污染系统 Python 或与本仓其他仿真环境冲突：

```bash
# 1. 创建并激活独立虚拟环境
python3 -m venv .venv-so101
source .venv-so101/bin/activate
pip install --upgrade pip

# 2. 安装含 Feetech 舵机驱动依赖的 LeRobot
pip install 'lerobot[feetech]'

# 3. 记录实际安装版本，并核对当前版本真实子命令与参数
python3 -c "import lerobot; print(lerobot.__version__)"
lerobot-find-port --help
lerobot-setup-motors --help
lerobot-calibrate --help
```

:::tip[版本锁定纪律]
`lerobot` 迭代较快，不同小版本在命令行参数名（例如本地数据集根目录参数、相机 JSON 格式）与数据集布局（`v2.1` vs `v3.0`）上存在差异。实验室团队应在首次跑通真机后立即执行 `pip freeze > requirements-so101.lock.txt` 锁定版本或固定 Git commit，**切勿在没有回归测试的情况下在采集期与训练期升级版本**。作为站内参照，[ACT 双臂实战](/docs/practices/vla/act) 锁定的是 `lerobot[aloha,training]==0.6.1`，与 SO-101 所需的 `[feetech]` 扩展请分环境维护。
:::

---

## 2. 串口映射、权限持久化与舵机初始化 \{#serial-ports-and-udev}

### 2.1 识别端口与配置 `dialout` 权限 \{#find-port-and-permissions}

Linux 下 USB 转串口适配器通常枚举为 `/dev/ttyACM*`（常见 CDC-ACM 控制器）或 `/dev/ttyUSB*`（常见 CH340/FTDI 芯片）；macOS 下则通常为 `/dev/tty.usbmodem*`。连接 USB 数据线后（确认不是仅充电线），先用官方工具以“插拔差分法”定位主、从臂各自端口：

```bash
# 运行后按提示拔下目标机械臂 USB 线并回车，工具会自动报告对应串口
lerobot-find-port
```

若打开串口报 `Permission denied`，请将当前用户加入 `dialout` 组并**重新登录终端会话**（严禁把 `sudo chmod 777 /dev/ttyACM0` 当成长期方案）：

```bash
sudo usermod -aG dialout "$USER"
# 重新登录桌面/SSH 会话（或临时在当前 shell 执行 newgrp dialout）后验证
groups "$USER"
```

### 2.2 `/dev/serial/by-id/` 与 `udev` 规则固化主从映射 \{#udev-rules}

`/dev/ttyACM0` 与 `/dev/ttyACM1` 会随插拔顺序或主机重启互换——**一旦主从端口对调，标定文件和遥操作指令会错发到另一条机械臂**。建议先查看稳定的 `/dev/serial/by-id/` 链接，再用 `udev` 固化 `/dev/so101_leader` 与 `/dev/so101_follower` 固定别名：

```bash
# 1. 查看系统自带的稳定符号链接
ls -l /dev/serial/by-id/

# 2. 查询目标端口的 USB 属性（将 ttyACM0 替换为实际设备）
udevadm info -a -n /dev/ttyACM0 | grep -E 'ATTRS\{idVendor\}|ATTRS\{idProduct\}|ATTRS\{serial\}' | head -n 12
```

若两块转接板具备**不同**的 `serial` 序列号，可编写 `/etc/udev/rules.d/99-so101.rules`（示例占位值，务必替换为上方实测输出）：

```text
# /etc/udev/rules.d/99-so101.rules（请替换为实际 idVendor / idProduct / serial）
SUBSYSTEM=="tty", ATTRS{idVendor}=="<LEADER_VID>", ATTRS{idProduct}=="<LEADER_PID>", ATTRS{serial}=="<LEADER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_leader"
SUBSYSTEM=="tty", ATTRS{idVendor}=="<FOLLOWER_VID>", ATTRS{idProduct}=="<FOLLOWER_PID>", ATTRS{serial}=="<FOLLOWER_SERIAL>", MODE="0660", GROUP="dialout", SYMLINK+="so101_follower"
```

```bash
sudo udevadm control --reload-rules
sudo udevadm trigger
ls -l /dev/so101_leader /dev/so101_follower
```

:::note[若两块板序列号相同或使用 FTDI 芯片]
- 若廉价转接板的 `ATTRS{serial}` 为空或彼此完全相同，可改用 `KERNELS=="..."`（绑定主板物理 USB 端口路径）配合固定端口贴标；换插其他 USB 口前必须同步更新规则。
- 若适配器内核驱动为 `ftdi_sio`（而非 `cdc_acm` 或 `ch341`），Linux 默认 `latency_timer = 16 ms` 会聚合小包引发约 `~60 Hz` 阶梯抖动（详见 [执行器、遥操作与总线选型 §4](/docs/foundations/hardware/actuators-teleop-and-bus-architecture#failure-modes-safety)）。可用 `cat /sys/bus/usb-serial/devices/ttyUSB0/latency_timer` 核查，必要时在 `udev` 规则或启动脚本中改为 `1`。
:::

### 2.3 `lerobot-setup-motors` 逐个配置 ID 1–6 与默认波特率 \{#setup-motors}

全新 `STS3215` 舵机出厂默认 **ID 通常均为 `1`**。在机械臂总装前（或拆开菊花链分接），**必须一次只在控制板上连接 1 颗舵机**，避免多颗同 ID 舵机在半双工总线上同时应答导致总线冲突与写入失败：

```bash
# 逐个配置从臂舵机（工具会交互提示按顺序单接 6 → 1 号舵机）
lerobot-setup-motors \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower

# 逐个配置主臂舵机（确认接入的是 7.4 V 供电！）
lerobot-setup-motors \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader
```

**底层 STS3215 EEPROM 寄存器关键约束**（使用原厂调试工具或自定义脚本手改参数时务必核对）：

| 十进制地址（十六进制） | 寄存器名称 | 区域 | 默认值与语义说明 |
| :---: | :--- | :---: | :--- |
| **`6`**（`0x06`） | `Baud Rate` | EEPROM | 默认 **`0` = `1,000,000 bps`**（`1 Mbps`；`1`=`500 kbps`、`2`=`250 kbps`、`4`=`115.2 kbps` 等，LeRobot 默认要求全总线统一 `1 Mbps`） |
| **`40`**（`0x28`） | `Torque Enable` | RAM | `0` = 卸力（可手转），`1` = 上力保持；**写 EEPROM 前必须先卸力**（设为 `0`） |
| **`55`**（`0x37`） | `Lock` | EEPROM | `0` = 解锁允许写入非易失 EEPROM，`1` = 上锁写保护（默认 `1`）；修改 ID / 波特率后应恢复上锁 |

---

## 3. 主从臂标定与悬空回零验收 \{#leader-follower-calibration}

### 3.1 执行 `lerobot-calibrate` 与固定 `--robot.id` / `--teleop.id` \{#run-calibrate}

标定的作用是把 12-bit 编码器原始计数映射到物理一致的关节零位、行程上下限与转向极性。**必须为每台实体机械臂分配永久固定的 ID 字符串**，否则后续遥操作、录制与回放将找不到对应校准文件：

```bash
# 标定从臂（注意：先确认 7.4 V / 12 V 电源匹配）
lerobot-calibrate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01

# 标定主臂（仅限 7.4 V）
lerobot-calibrate \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

交互提示分为两步：先将所有关节温和摆到官方指导的**机械中位姿态**（参考 [LeRobot SO-101 文档](https://huggingface.co/docs/lerobot/so101)）后回车，再逐轴缓慢走完各自的最小与最大物理行程（不要硬顶机械限位死角），确认无卡阻后保存。

**校准 JSON 落盘路径与版本管理**：默认保存在 `~/.cache/huggingface/lerobot/calibration/` 下（通常按 `robots/so101_follower/<robot.id>.json` 与 `teleoperators/so101_leader/<teleop.id>.json` 组织，具体子路径以本机 CLI 输出为准）。请将校准 JSON 连同对应固件/装配记录一并备份；**一旦拆装过任意舵盘或更换舵机，必须重新执行标定**，严禁跨机械臂复用 JSON。

### 3.2 `lerobot-teleoperate` 低速/悬空回零验收 \{#teleop-check}

首次联动主从臂时，**先把从臂置于安全悬空/清空包络姿态**，由两人协作（一人慢速握主臂、一人守物理断电开关）：

```bash
lerobot-teleoperate \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --teleop.type=so101_leader \
  --teleop.port=/dev/so101_leader \
  --teleop.id=so101_leader_01
```

若本机已安装可视化依赖，可追加 `--display_data=true`（具体后端如 Rerun/Foxglove 请先 `--help` 核对）同步观测关节状态曲线。逐轴完成：小角度单轴跟随 → 夹爪全开全闭 → 回零姿态复核 → 观察停手静止时有无高频嗡鸣。

### 3.3 空白标定与遥操作签收栏 \{#calibration-signoff}

> **使用规则**：以下 `____` 仅允许在实验室现场完成实测后如实填写，**严禁在未测试前预填 "Pass"**。

| 检查项 | 现场实测记录 / 数值 | 结论（现场手填） |
| :--- | :--- | :---: |
| 主臂空载母线电压（目标 `7.4 V`） | `____ V` | `____` |
| 从臂空载母线电压（`7.4 V` 标准或 `12 V` 高力矩） | `____ V` | `____` |
| `udev` 固定别名核对（`/dev/so101_leader`、`/dev/so101_follower`） | `____` | `____` |
| 标定 ID 与 JSON 路径（`~/.cache/huggingface/lerobot/calibration/...`） | `____` | `____` |
| 1–6 号关节逐轴极性、全行程无干涉与回零复核 | `____` | `____` |
| 静止悬停 30 s 有无抖动 / 异常发热 / 读超时 | `____` | `____` |
| 急停 / 物理断电单手可达且响应正常 | `____` | `____` |
| 签收日期 / 操作员 / 安全员 | `____ / ____ / ____` | `____` |

---

## 4. 多视角相机配置、V4L2 固定参数与软件同步 \{#camera-sync}

### 4.1 枚举相机并固化 `/dev/v4l/by-id/` 路径 \{#find-cameras}

模仿学习与 VLA 策略对**视角漂移与镜头自动波动**极其敏感。推荐至少配置 **1 路全局第三视角相机**（如 `front`）+ **1 路腕部第一视角相机**（`wrist`）。先用 LeRobot 枚举可用 OpenCV 设备，再查稳定符号链接：

```bash
# 扫描可用 OpenCV 相机（生成预览快照与索引信息）
lerobot-find-cameras opencv

# 查看重启后不漂移的 V4L2 设备符号链接
ls -l /dev/v4l/by-id/
```

将配置中的 `index_or_path` 优先填为稳定的 `/dev/v4l/by-id/...`（或先用 `lerobot-record --help` 确认当前版本支持字符串路径还是整数索引；若仅支持整数索引，则在每次录制前核对 `v4l2-ctl --list-devices`）。

### 4.2 用 `v4l2-ctl` 固定曝光、白平衡与对焦 \{#v4l2-lock}

自动曝光、自动白平衡与自动对焦会在机械臂经过桌面反光区或改变阴影时**实时改变整幅图像的亮度与色温**，导致策略将阴影波动误读为物体位移。使用 `v4l2-ctl` 固定参数前，**先查询该型号相机真正支持的控件名与取值范围**：

```bash
# 1. 查看支持的控制项与枚举值（将 videoX 替换为目标相机）
v4l2-ctl -d /dev/videoX --list-ctrls

# 2. 示例：关闭自动曝光 / 自动白平衡 / 自动对焦并锁定固定值
# 注意：不同 UVC 相机控件名（如 auto_exposure=1 或 3）差异很大，务必以上方 --list-ctrls 输出为准！
v4l2-ctl -d /dev/videoX \
  --set-ctrl=auto_exposure=1 \
  --set-ctrl=exposure_time_absolute=<EXPOSURE_VAL> \
  --set-ctrl=white_balance_automatic=0 \
  --set-ctrl=white_balance_temperature=<WB_TEMP_K> \
  --set-ctrl=focus_automatic_continuous=0 \
  --set-ctrl=focus_absolute=<FOCUS_VAL>
```

每次启动录制环境或重新插拔相机后应重跑上述固定脚本（部分 UVC 相机断电后会重置为自动模式），并在验收时确保桌面灯光色温与机位相对固定。

### 4.3 USB 2.0 集线器 `YUYV` 带宽争抢规避 \{#usb-bandwidth}

多路相机插在同一根 USB 2.0 集线器或主板共用根控制器上时，**未压缩 `YUYV` 流极易打满等时传输带宽**，表现为第二路相机打开报错、`VIDIOC_STREAMON` 失败、画面卡死或实际帧率腰斩。按理论未压缩码率估算（每像素 `2 Byte`，不含协议封装开销，非实测吞吐）：

- 1 路 `640×480 @ 30 fps` `YUYV` ≈ $640 \times 480 \times 2 \times 30 \times 8\text{ bps} \approx 147.5\text{ Mbps}$；
- 2 路同规格并发 ≈ **$294.9\text{ Mbps}$**，已逼近单条 USB 2.0（标称 `480 Mbps`）的实际等时调度上限；
- 3 路同规格并发 ≈ **$442.4\text{ Mbps}$**，几乎必然引发丢帧与总线争抢。

**两项立即可落地的规避动作**：

1. **优先切换为 `MJPG` 格式**（若当前 `lerobot` 相机驱动支持配置 `fourcc`，或通过 `v4l2-ctl --list-formats-ext` 核实支持档位），大幅压缩 USB 线缆码率（代价是增加少量 CPU 解码耗时）；
2. **分接独立 USB 根控制器**：运行 `lsusb -t` 检查总线树，确保全局相机、腕部相机与主/从臂串口转接板尽量分散到主板不同 Root Hub（或升级至具备独立通道的 USB 3.x 主机控制器），**避免全部挤在同一个无源 USB 2.0 扩展坞上**。

### 4.4 明确软件节拍与硬件 Genlock 的边界 \{#software-sync-boundary}

**LeRobot 默认采集循环是上位机软件节拍**（software pacing + host timestamping），**不是硬件 Genlock 外触发同步**。即使你在配置中把所有相机和机械臂都写为 `fps: 30`，实际曝光时刻、UVC 内部帧缓冲、USB 轮询与 Linux 调度抖动仍会在多路视频与关节状态之间引入数毫秒至数十毫秒的相对偏差（未实测具体设备前不预设数值）。

- 录制操作时保持动作**平稳连贯、避免高速猛甩**，降低时间错位放大为位置误差的程度；
- 若需定量理解仿射时钟偏斜、调度尖峰剔除与残余时间误差 $\Delta t_{\text{res}}$ 如何影响三维空间一致性，推荐同步体验站内 [传感器时间同步与外参投影校验沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) 与 [ODO、时间戳与状态估计 §2](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency)。

---

## 5. 数据集录制、五步质检与安全回放 \{#dataset-recording-and-qa}

### 5.1 使用 `lerobot-record` 录制本地数据集 \{#record-dataset}

建议首次闭环先关闭 Hub 上传（`--dataset.push_to_hub=false`），确认本地录制与质检全部通过后再按需推送：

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

- **录制快捷键**（聚焦运行终端/可视化窗口时按提示操作）：
  - **`→`**（右方向键）：提前结束并**保存**当前回合，进入复位倒计时；
  - **`←`**（左方向键）：**丢弃**当前回合（例如发生抓空/碰撞），立即重录；
  - **`ESC`**：安全结束整个录制会话并收尾落盘。
- **提示**：不同 `lerobot` 版本的回合时长参数（如 `--dataset.episode_time_s` / `--dataset.reset_time_s`）与相机字典字段可能略有差别，执行前先运行 `lerobot-record --help` 核对。

### 5.2 使用 `lerobot-dataset-viz` 审查回合 \{#visualize-dataset}

```bash
# 审查本地数据集第 0 回合（若已推送 Hub 则去掉 --mode local）
lerobot-dataset-viz \
  --repo-id <YOUR_NAME>/so101_pick_place_v1 \
  --mode local \
  --episode-index 0
```

若已将公开数据集上传至 Hugging Face Hub，也可直接通过官方网页端 [LeRobot Dataset Visualizer Space](https://huggingface.co/spaces/lerobot/visualize_dataset) 逐帧核对视频与关节曲线。

### 5.3 五步结构检查顺序与可执行质检清单 \{#five-step-qa}

沿用 [LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course) 与 [具身数据飞轮 §2.1](/docs/practices/robot-arm/imitation-learning/placeholder#lerobot-three-layers) 的自顶向下排查原则，打开陌生或刚录完的 `LeRobotDataset` 时**按以下五步顺序检查**（注意：`v2.1` 与 `v3.0` 在分片模板与 `meta/episodes.jsonl` 等辅助文件上存在差异，一切以 `meta/info.json` 为准）：

```text
1. meta/info.json    → 核对 fps、total_episodes、features 键名、维度、data_path/video_path 模板
2. meta/stats.json   → 核对 state/action 极值、均值、标准差（排查零方差卡死或异常尖峰）
3. meta/tasks.jsonl  → 核对 task_index 与自然语言指令文本映射是否唯一且无错别字
4. data/*            → 抽查 Parquet 表：timestamp 单调递增、frame_index 连续、无 NaN/Inf
5. videos/*          → 抽查 MP4 视频：视角方向、清晰度、曝光稳定、无黑帧/严重掉帧
```

**训练前逐项勾选的质检清单**：

- [ ] **单调时间戳**：每个回合内 `timestamp` 严格单调递增，无回跳、重复或负值；相邻帧间隔 `dt` 与 `1/fps` 偏差稳定（排查后台负载卡顿与掉帧）。
- [ ] **连续 `frame_index` 与一致 `episode_index`**：每回合 `frame_index` 从 `0` 严格递增至 `length - 1`，无手工删帧后未重建索引的断号。
- [ ] **黑帧 / 掉帧 / 遮挡抽查**：所有视角 `videos/*` 无全黑帧、紫/绿解码花屏、严重失焦或操作员手臂频繁闯入全局视野。
- [ ] **零方差与离群值核查**：`meta/stats.json` 中不存在意外 `std == 0` 的死轴（如夹爪编码器断开卡常值），也不存在超出物理行程的离群跳变点。
- [ ] **目标指令 vs 实测状态语义对齐**：明确 `action` 记录的是 **leader 目标关节角**、`observation.state` 记录的是 **follower 实测编码器角**，单位与夹爪开合符号全批一致；**禁止**混拼不同标定版本或不同动作语义（如绝对角 vs 增量位姿）的数据。
- [ ] **成败回合隔离与防泄露 Group Split**：用于纯模仿学习（SFT）的示教集须剔除未完成/失误回合；若后续计划做优势标注/价值学习（如 RECAP），失败回合必须显式标注 `is_success: false` 并与 SFT 统计量隔离。**严禁按帧随机切分训练/验证集**——必须按物体实例、桌面布置、光照或操作员做 **Group Split**，且归一化 `stats.json` 绝不能混入留出验证/测试集。

### 5.4 使用 `lerobot-replay` 做低速安全回放验收 \{#replay-safety}

在启动任何策略训练之前，先选一条动作平稳、已通过质检的短回合在真机上回放，验证“**录下的轨迹能否在从臂上可重复复现**”：

```bash
lerobot-replay \
  --robot.type=so101_follower \
  --robot.port=/dev/so101_follower \
  --robot.id=so101_follower_01 \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --dataset.episode=0
```

**回放安全规程**：清空约 `1 m` 周围环境并撤走易碎目标物；操作员先确认机械臂当前姿态与目标回合首帧姿态接近（避免第 1 拍产生大幅阶跃猛甩）；另一只手始终放在物理断电开关/急停旁；观察是否存在撞桌、打滑或关节异响。若仅需离线验证文件可读性，可改用第 7 节只读 Python 脚本。

---

## 6. 硬件、总线与控制故障排错表 \{#troubleshooting}

<div className="wide-table">

| 故障现象 | 关键寄存器 / 底层机理 | 常见根因 | 排查与处置动作 |
| :--- | :--- | :--- | :--- |
| **动作途中某个关节突然软掉、手一推就塌**（过温保护） | STS3215 寄存器 **`13`**（`Max Temperature Limit`），出厂默认 **`70 °C`** | 肩抬升（ID `2`）长时间悬臂承受大重力矩、环境散热差或刚度过高引起持续铜损发热 | 立即停机断动力冷却；核查是否误将低减速比舵机装在 ID `2`；缩短单轮连续录制时间、降低静止顶死姿态；**严禁盲目提高寄存器 `13` 阈值硬扛** |
| **夹爪或关节卡住数秒后突然释放力矩**（过载 / 过流卸力） | STS3215 寄存器 **`19`**（`Unload Condition`），出厂默认 **`44`**（`0x2C` = Bit 2 过温 + Bit 3 过流 + Bit 5 过载） | 夹爪死顶刚体、连杆触碰桌面/限位或电源欠压，持续超限堵转（*参考常见固件说明*：负载持续超过约 `80%` 达约 `2 s` 左右可触发卸力保护，精确阈值与时长以所购批次原厂手册为准） | 立即消除机械干涉、检查夹爪开合行程软限位与目标物刚度；用万用表核查并发动作下母线电压是否骤降；复位前确保处于安全支撑姿态 |
| **`1 Mbps` 半双工通信丢帧、读超时、偶发报错** | TTL 半双工菊花链无硬件仲裁，同一时刻仅允许一问一答 | 线缆/排线插头松动、总线存在重复 ID、USB 集线器供电不足、动力线紧贴信号线或 FTDI `latency_timer = 16 ms` | 先单颗直连逐个 ping 排查故障舵机与接触不良线束；核查 ID `1–6` 唯一且波特率寄存器 `6` 均为 `0`（`1 Mbps`）；若为 `ftdi_sio` 则将 `latency_timer` 设为 `1` |
| **机械臂高频抖动、嗡鸣或停止瞬间过冲** | 位置环增益过大、供电纹波/压降或主机通信周期严重抖动 | 电源额定电流不足引发并发压降、控制频率超过串口实际往返能力、舵盘螺丝松动或主臂人手微小震颤直传 | 先降速测试，检查所有舵盘与连杆紧固件；按额定峰值电流核查稳压电源；排除 CPU 后台占用与相机 USB 抢占；必要时按原厂手册适度微调舵机位置环阻尼/比例参数 |
| **遥操作方向相反、某轴不动或零位持续漂移** | 标定 JSON 映射失配、舵机机械滑移或 ID 接线错误 | 传错 `--robot.id` / `--teleop.id`、更换/重装过舵盘未重新标定、ID 顺序装反或单颗舵机掉线 | 对照 `~/.cache/huggingface/lerobot/calibration/` 确认加载了正确的 JSON；核对 1–6 号关节物理位置与 ID 编号；重新执行 `lerobot-calibrate` 并复跑悬空点动 |
| **回放轨迹与示教差异大，或仿真策略上真机偏置严重** | 控制语义差异、传动背隙与延迟失配 | 混用了 leader 目标角与 follower 实测角、齿轮背隙/重力下垂造成稳态滞后、相机曝光或软件同步滞后、以及供电电压差异导致力矩-转速包络变化 | 先核对第 5.3 节“目标 vs 实测”语义与标定一致性；收敛动作幅度与速度；用 `lerobot-replay` 隔离是“硬件复现差”还是“策略预测差”；进阶跨层排障见 [具身策略调试与失效诊断实战手册](/docs/overview/embodied-debugging-playbook) |

</div>

---

## 7. 对接 ACT / SmolVLA：数据预检脚本、微调命令与真机验收表 \{#policy-validation-and-training}

### 7.1 只读 Python 数据预检脚本模板 \{#dataset-preflight-script}

在把数据集交给 GPU 训练之前，先运行以下**只读预检脚本**（不会修改或上传任何文件），一次性核验 `meta/info.json`、`delta_timestamps` 时序窗口、有限性（`NaN`/`Inf`）、张量形状、padding mask 以及动作/状态量纲与零方差通道：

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

### 7.2 ACT 与 SmolVLA 微调命令模板 \{#training-commands}

通过只读预检后，先跑极短步数（例如 `--steps=2`）冒烟验证数据加载、反向传播与 checkpoint 保存，再放开正式训练。以下参数名称基于公开 `lerobot-train` CLI 惯例，**启动前请用 `lerobot-train --help` 核对当前锁定版本的精确开关**：

```bash
# 路线 A：单任务精细抓放基线 —— ACT（无自然语言条件，样本效率高）
lerobot-train \
  --policy.type=act \
  --dataset.repo_id=<YOUR_NAME>/so101_pick_place_v1 \
  --output_dir=outputs/train/act_so101_v1 \
  --job_name=act_so101_v1 \
  --policy.device=cuda \
  --policy.push_to_hub=false

# 路线 B：轻量语言条件 VLA —— 微调 lerobot/smolvla_base
# 注意 --rename_map 方向：{"你的数据集观察键": "预训练策略期望的观察键"}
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

:::tip[`--rename_map` 与短训超参提醒]
- **`--rename_map` 键名对齐**：`lerobot/smolvla_base` 预训练配置期望固定相机观察键（例如 `observation.images.camera1`、`observation.images.camera2`、`observation.images.camera3`）。若你的数据集相机键名为 `front` / `wrist`，**必须**通过合法 JSON 字符串 `--rename_map` 把源键映射到策略键；该映射只作用于观察键（图像/状态），不影响 `action` 键，且**后续评估/部署推理时必须保持完全一致**。
- **10 GB 级消费级显存提示**：参考站内 [Quaddle 第 7 章：SmolVLA 微调与 8.2× 加速](/docs/practices/quadruped/quaddle-mujoco/vla-training) 的实测踩坑经验，显存紧张时优先降低 `--batch_size` 并同步设置 `--policy.scheduler_decay_steps` 等于总 `--steps`；在部分 `lerobot` 版本（如 `0.6.1`）下标准 `lerobot-train` 开启 `bf16` AMP 可能遇到 `GradScaler` 兼容限制，如遇报错请保持 `--policy.use_amp=false`。
- **切勿把外部实测指标套用到 SO-101**：[ACT 双臂实战（CUDA）](/docs/practices/vla/act) 与 [Quaddle SmolVLA](/docs/practices/quadruped/quaddle-mujoco/vla-training) 的显存和成功率均为对应仿真任务实测值，仅作工程量级参考。
:::

### 7.3 空白真机验收记录表（严禁预填估计值） \{#real-eval-template}

按 [具身数据飞轮 §8](/docs/practices/robot-arm/imitation-learning/placeholder#evaluation-debugging) 的统计纪律，小样本单次评估噪声极大——当真实成功率 $p = 0.5$、回合数 $n = 20$ 时，二项标准误高达 `11.2` 个百分点（95% Wilson 置信区间约为 $[29.9\%, 70.1\%]$）。请固定初始位姿清单与随机种子，区分 `val`（选模集）与 `test`（最终一次性验收集），将现场实测数据如实回填下表：

<div className="wide-table">

| 实验组（策略 / 数据版本） | Checkpoint / Git SHA | 相机与分辨率 / `fps` | 划分角色（`val`/`test`） | 成功数 `k/n` | 95% Wilson CI | 急停次数 | 过温卸力（reg `13`） | 过载卸力（reg `19`） | 越界 / 撞障次数 | 帧龄超限次数 | 备注（失败主因与环境） |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `<ACT baseline>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<SmolVLA fine-tune>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |
| `<Candidate + next data>` | `____` | `____` | `____` | `____ / ____` | `[____, ____]` | `____` | `____` | `____` | `____` | `____` | `____` |

</div>

---

## 8. 双向互链与一手参考 \{#next-steps}

- **数据飞轮与课程主线**（双向闭环）：
  - [具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder)（`LeRobotDataset` 三层格式、Group Split、防泄露 YAML 评测模板与防过拟合清单）
  - [LeRobot 中文课程讲义](/docs/practices/robot-arm/data-collection/lerobot-course)（Unit 0–2 概念入门、运动学与 `delta_timestamps` 动机）
- **硬件选型、物理安全与底层总线**：
  - [执行器、遥操作与总线选型](/docs/foundations/hardware/actuators-teleop-and-bus-architecture)（SO-101 混合减速比与电压隔离、ALOHA / GELLO / UMI / VR 对比）
  - [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)（协作安全包络、硬急停 STO/SS1 与 FTA）
  - [开源本体硬件生态](/docs/foundations/hardware/open-source-hardware-ecosystem)（跑通 SO-101 后升级至 ORCA Hand / LEAP Hand / OpenArm / Berkeley Humanoid Lite）
  - [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)
- **时间同步、控制框架与排错手册**：
  - [传感器时间同步与外参投影校验沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) · [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation#clock-skew-and-latency)
  - [ROS 2 机械臂控制实战](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [RUA 机械臂 MCP 沙盒](/docs/practices/robot-arm/rua-mcp-sandbox)
  - [具身策略调试与失效诊断实战手册](/docs/overview/embodied-debugging-playbook)
- **模仿学习与 VLA 策略延伸**：
  - [VLA 第 6 章：ACT 架构与关键机制](/docs/foundations/vla/act_action_chunking) · [ACT 双臂操作训练实战（CUDA）](/docs/practices/vla/act) · [ACT 双臂操作训练（AMD ROCm）](/docs/practices/amd/vla-act)
  - [VLA 第 13 章：端侧低延迟部署与三频异步推理架构](/docs/foundations/vla/edge-deployment-and-tri-rate-architecture) · [VLA 第 14 章：开源轻量 VLA 与人形基座横评（SmolVLA 路线）](/docs/foundations/vla/open-weights-vla-and-humanoid-models#smolvla)
  - [Quaddle 第 7 章：SmolVLA 微调、8.2× 加速与 Temporal Ensembling](/docs/practices/quadruped/quaddle-mujoco/vla-training)
- **一手官方仓库与资料**：
  - [huggingface/lerobot](https://github.com/huggingface/lerobot) · [Hugging Face LeRobot SO-101 官方文档](https://huggingface.co/docs/lerobot/so101)
  - [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100)（BOM、3D 打印件与装配指南）
  - [lerobot/smolvla_base](https://huggingface.co/lerobot/smolvla_base) · [SmolVLA 论文 `arXiv:2506.01844`](https://arxiv.org/abs/2506.01844)
  - Feetech `STS3215` 公开内存表寄存器规格（不同生产批次与固件请以随货/原厂最新手册为准）
