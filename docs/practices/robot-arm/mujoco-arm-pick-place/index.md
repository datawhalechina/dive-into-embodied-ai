---
sidebar_position: 1
title: "MuJoCo 仿真入门：机械臂建模、IK 轨迹与抓取状态机"
displayed_sidebar: practicesRobotArmSidebar
description: "从零构建桌面机械臂与双指平行夹爪的 MJCF 参考模型，结合仓内真实 DLS IK 实现、五次多项式最小跃度轨迹、双判据抓取放置有限状态机与摩擦锥防滑调参清单，建立完整的 MuJoCo 机械臂抓取放置工程闭环。"
---

# MuJoCo 仿真入门：机械臂建模、IK 轨迹与抓取状态机

在 [3. MuJoCo 快速上手](/docs/foundations/simulation/mujoco) 中，我们已经用最小 `hello.xml` 跑通了“让一个盒子落到地面上”；然而真正把 MuJoCo 用到机械臂抓取放置（Pick-and-Place）任务时，开发者往往会立刻卡在四道工程门槛上：**双指夹爪如何稳定耦合且不自碰撞炸飞？数值 IK 如何避开奇异构型且不覆写主仿真状态？为什么夹爪明明“闭合了”却抓了个空？接触滑脱、抖动或穿模到底该先调哪一个参数？**

本页把原本的极简占位入门页扩展为一套结构完整的工程实战教程，串联 **MJCF 建模 → 阻尼最小二乘（DLS）逆运动学 → 五次多项式轨迹插值 → 双判据抓取放置状态机 → 摩擦锥力学与排错清单** 五个核心环节，并严格对照本仓库内已核验的源码与理论章节。

:::note[验证边界声明]
经核验，本仓库当前**不存在** `codes/practices/robot-arm/mujoco-arm-pick-place/` 独立工程目录（`codes/practices/robot-arm/` 下目前仅包含 `rua-mcp-sandbox/`），且默认工作区 `python3` 环境未预装 `mujoco` 与 `numpy`。因此：

1. 本页**不新建未经运行的伪工程目录**，也不编造任何抓取成功率、接触力曲线、仿真耗时或控制台实测输出；
2. 文中提供的完整桌面机械臂 MJCF 与 Python 代码均为**自包含参考实现**，供你在安装 `mujoco==3.7.0` 的本地环境中保存并自行运行验证；
3. 文中引用的仓内代码参数、常量与文件行号均直接核对自真实文件：`codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py`、`planar_3dof_ik.xml` 以及 `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py`。
:::

## 1. 项目定位与仓内资源对照 \{#overview-and-roadmap}

在开始建模之前，先明确本页在整个具身智能机械臂学习路线中的位置。它承接基础物理引擎认知，向下衔接接触动力学与安全执行外壳，向上为强化学习、模仿学习与真机部署铺平道路：

| 学习阶段 | 对应仓内资源 | 核心能力与本页衔接点 |
| :--- | :--- | :--- |
| **物理引擎起步** | [3. MuJoCo 快速上手](/docs/foundations/simulation/mujoco) · [3.1 MJCF 元素一览](/docs/foundations/simulation/mjcf-element) | 从单盒子下落过渡到多连杆运动学树、`<equality>` 约束与 `<actuator>` 伺服 |
| **数值 IK 真实代码** | [CS123 第 3 章：逆运动学](/docs/practices/quadruped/cs123/inverse-kinematics) · [IK Playground](/cs123/ik-playground) | 直接对照 `ik_dls_triangle.py` 中的 `mj_jacSite`、`ik_data` 隔离与 DLS 阻尼项 |
| **控制与接触理论** | [4. 轨迹跟踪](/docs/foundations/controllers/trajectory-tracking) · [6. 阻抗与力控](/docs/foundations/controllers/impedance-force-control) · [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) | 把本页的位置伺服与库仑摩擦锥拓展到前馈-反馈、柔顺阻抗与微滑移检测 |
| **连续控制 RL 基线** | [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) · [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) | 从显式 IK + FSM 对比过渡到无模型连续动作策略 |
| **执行安全与双判据验证** | [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) | 呼应 `TemporalVerifier` 的防空夹双判据（`>= 0.020 m` 与 `<= 0.045 m`）、`UNKNOWN_STATE` 隔离与制动限速 |
| **闭链建模与引擎选型** | [Quaddle 第 1 章：数字孪生与闭链建模](/docs/practices/quadruped/quaddle-mujoco/modeling) · [6. 现代仿真引擎选型指南](/docs/foundations/simulation/gpu-simulators-and-world-models) | 理解 `<equality>` 约束在四足闭链机构中的共性用法及向 MJX / Isaac Lab 迁移的边界 |
| **模仿学习与真机栈** | [ACT 双臂操作训练实战](/docs/practices/vla/act) · [ROS 2 机械臂控制实战](/docs/practices/robot-arm/ros2-arm-control/placeholder) · [SO-101 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real) | 从经典抓取状态机进阶到 Action Chunking、MoveIt 2 与真机串口上电 |

## 2. 环境配置与核心仿真闭环 \{#environment-and-workflow}

与 [3. MuJoCo 快速上手](/docs/foundations/simulation/mujoco) 保持一致，建议使用独立虚拟环境锁定 `Python 3.12` 与 `mujoco==3.7.0`（`numpy` 会作为依赖自动安装或一并显式指定）：

```bash
conda create -n mujoco-arm python=3.12 -y
conda activate mujoco-arm
python -m pip install --upgrade pip
pip install "mujoco==3.7.0" numpy
```

MuJoCo 的最小运行心智模型始终是同一条闭环：

`MJCF 字符串或 XML 文件 → MjModel（静态结构与物理参数） → MjData（动态状态与接触缓冲） → 控制律写入 data.ctrl → mj_step(model, data)`

在编写抓取程序时，通常会在**无渲染批量运行**与**交互式被动查看器**两种入口之间切换：

| 运行方式 | 典型入口 | 适用场景与平台注意事项 |
| :--- | :--- | :--- |
| **无渲染脚本（headless）** | 仅调用 `mujoco.mj_step(model, data)` | CI 回归、多随机种子抓取 sweep、数据记录与无图形服务器 |
| **独立模型预览** | `python -m mujoco.viewer --mjcf=arm_pick_place.xml` | 修改 MJCF 后快速核对坐标轴、关节限位、碰撞体分组与初始位置 |
| **脚本驱动被动查看器** | `with mujoco.viewer.launch_passive(model, data) as viewer:` | 边跑 IK/FSM 边调用 `viewer.sync()` 观察接触与轨迹；**macOS 若遇 GUI 主线程/GLFW 限制，须改用 `mjpython script.py`** |

抓取放置状态机与 IK 最常读写的 `MjData` 核心字段如下：

| 字段 / 函数 | 物理含义 | 抓取放置中的典型用途 |
| :--- | :--- | :--- |
| `data.qpos` / `data.qvel` | 广义坐标与广义速度（含 `freejoint` 的 7 维位姿与 6 维速度） | 读取关节角、夹爪滑移行程、以及方块自由度状态 |
| `data.ctrl` | 执行器控制输入数组 | 下发关节目标角（`<position>` 伺服）或力矩（`<motor>`） |
| `data.site_xpos[site_id]` | 标记点在世界坐标系下的三维位置 | 读取夹持中心 `ee_site` 实时位置，计算笛卡尔跟踪误差 |
| `data.contact` / `data.ncon` | 当前步检测到的活动接触列表与数量 | 排查指垫是否真正接触方块、是否误碰桌面或产生异常穿模 |
| `mj_forward(model, ik_data)` | 仅执行前向运动学与相关派生量计算，不推进时间 | 在**独立** `ik_data` 上安全计算 FK 与雅可比 |
| `mj_step(model, data)` | 推进一个 `model.opt.timestep` 物理步 | 在主仿真循环内执行约束求解与积分 |

## 3. MJCF 机械臂与平行夹爪建模 \{#mjcf-arm-and-gripper}

### 3.1 自包含桌面机械臂与平行夹爪参考模型 \{#mjcf-reference-model}

下面的参考 MJCF（可保存为 `arm_pick_place.xml`）定义了一套**无需任何外部 mesh 文件**的 4 自由度桌面机械臂 + 对称双指平行夹爪 + 自由方块 + 目标放置区。设计上刻意落实了 5 项工程最佳实践：

1. **碰撞位掩码分离（`contype` / `conaffinity`）**：MuJoCo 在任一条件 `(a.contype & b.conaffinity) != 0` 或 `(b.contype & a.conaffinity) != 0` 成立时触发碰撞。此处设定 `table` 为 `1 / 6`（bit 0，仅与方块和指垫碰撞）、`cube` 为 `2 / 7`（bit 1，与桌面、指垫及其他方块碰撞）、`finger_pad` 为 `4 / 3`（bit 2，与桌面和方块碰撞，**左右指垫互不自撞**），骨架连杆与目标区视觉标记设为 `0 / 0`（在正式工程模型中应为连杆保留简化胶囊碰撞体，并用 `<contact><exclude>` 剔除相邻连杆自碰撞）。
2. **关节 `armature` 与 `damping`**：为轻质连杆和手指补充微小转子等效惯量 `armature` 与黏性阻尼 `damping`，显著改善显式位置伺服与接触瞬态的数值条件数。
3. **平行夹爪同步耦合**：左右手指分别沿局部 `+Y` 与 `-Y` 对称滑动，通过 `<equality><joint joint1="gripper_left" joint2="gripper_right" polycoef="0 1 0 0 0"/>` 约束保持 `q_left = q_right`，只需单个执行器即可驱动对称开合（在 `mujoco_menagerie` 的 Robotiq/Panda 等模型中也常用 `<tendon><fixed>` 实现同类单驱动耦合）。
4. **明确几何余量**：方块半边长 `0.025 m`（总宽 `0.050 m`），指垫在 `q = 0` 时内表面间距为 `0.004 m`，在 `q = 0.045 m` 时完全张开至 `0.094 m`（留有充足接近余量）；当腕部竖直朝下（`j2 + j3 + j4 = π/2`）且 `ee_site` 位于方块质心 `z = 0.025 m` 时，指垫下沿（`size_x = 0.020 m`）位于 `z = 0.005 m`，既包络方块主体又距桌面保留 `5 mm` 安全间隙。
5. **椭圆摩擦锥与隐式位置伺服**：`<option cone="elliptic" impratio="10" timestep="0.002"/>` 解耦切向与法向约束阻抗，提高静摩擦抗滑移能力；`<position>` 的 `kv` 阻尼属性适用于 MuJoCo 3.1+（若使用更早版本，可改用关节 `damping` 承担阻尼）。

```xml title="arm_pick_place.xml（自包含参考模型，未在本机默认环境编译运行）"
<mujoco model="desktop_arm_pick_place">
  <compiler angle="radian" autolimits="true"/>
  <option gravity="0 0 -9.81" timestep="0.002" integrator="implicitfast"
          cone="elliptic" impratio="10"/>

  <default>
    <joint damping="0.3" armature="0.02"/>
    <geom condim="4" friction="1.0 0.005 0.0001"
          solref="0.006 1" solimp="0.95 0.99 0.001 0.5 2"/>
    <default class="arm_visual">
      <geom contype="0" conaffinity="0" rgba="0.24 0.34 0.48 1"/>
    </default>
    <default class="finger_pad">
      <geom type="box" contype="4" conaffinity="3"
            condim="6" friction="1.2 0.02 0.001"
            solref="0.005 1" solimp="0.95 0.995 0.001 0.5 2"
            rgba="0.85 0.42 0.16 1"/>
    </default>
  </default>

  <worldbody>
    <light pos="0.6 -0.6 1.5" dir="-0.3 0.3 -1" diffuse="0.8 0.8 0.8"/>

    <!-- 工作桌面：contype=1, conaffinity=6（与方块 bit1 和指垫 bit2 碰撞） -->
    <geom name="table" type="plane" pos="0 0 0" size="1.0 1.0 0.05"
          contype="1" conaffinity="6" friction="0.8 0.005 0.0001"
          rgba="0.88 0.90 0.92 1"/>

    <!-- 目标放置区（纯视觉标记，不参与碰撞） -->
    <geom name="target_zone" type="cylinder" pos="0.36 0.22 0.001"
          size="0.055 0.001" contype="0" conaffinity="0"
          rgba="0.18 0.68 0.38 0.35"/>

    <!-- 机械臂底座 -->
    <body name="base_link" pos="0 0 0">
      <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.12"
            size="0.06" rgba="0.18 0.22 0.28 1"/>

      <!-- J1：底座偏航（绕 +Z 旋转） -->
      <body name="shoulder_base" pos="0 0 0.12">
        <inertial pos="0 0 0.03" mass="0.8" diaginertia="0.002 0.002 0.002"/>
        <joint name="j1_yaw" type="hinge" axis="0 0 1" range="-2.6 2.6"/>
        <geom class="arm_visual" type="cylinder" fromto="0 0 0 0 0 0.06" size="0.045"/>

        <!-- J2：肩部俯仰（绕 +Y 旋转，正角度使 +X 臂杆向 -Z 下摆） -->
        <body name="upper_arm" pos="0 0 0.06">
          <inertial pos="0.14 0 0" mass="0.6" diaginertia="0.001 0.005 0.005"/>
          <joint name="j2_shoulder" type="hinge" axis="0 1 0" range="-1.2 1.8"/>
          <geom class="arm_visual" type="capsule" fromto="0 0 0 0.28 0 0" size="0.024"/>

          <!-- J3：肘部俯仰 -->
          <body name="forearm" pos="0.28 0 0">
            <inertial pos="0.13 0 0" mass="0.45" diaginertia="0.0008 0.0035 0.0035"/>
            <joint name="j3_elbow" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
            <geom class="arm_visual" type="capsule" fromto="0 0 0 0.26 0 0" size="0.020"/>

            <!-- J4：腕部俯仰（j2 + j3 + j4 = pi/2 时，局部 +X 竖直指向世界 -Z） -->
            <body name="wrist" pos="0.26 0 0">
              <inertial pos="0.04 0 0" mass="0.22" diaginertia="0.0004 0.0004 0.0004"/>
              <joint name="j4_wrist_pitch" type="hinge" axis="0 1 0" range="-2.4 2.4"/>
              <geom class="arm_visual" type="box" pos="0.03 0 0"
                    size="0.015 0.055 0.015" rgba="0.32 0.36 0.42 1"/>

              <!-- 夹持中心标记点（距腕关节 0.11 m，供 IK 与状态机读取） -->
              <site name="ee_site" pos="0.11 0 0" size="0.008" rgba="0.95 0.2 0.2 0.8"/>

              <!-- 左指：局部 +Y 打开，q=0 时内侧位于 y=+0.002 m -->
              <body name="left_finger" pos="0.08 0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_left" type="slide" axis="0 1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="left_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>

              <!-- 右指：局部 -Y 打开，q=0 时内侧位于 y=-0.002 m -->
              <body name="right_finger" pos="0.08 -0.01 0">
                <inertial pos="0.03 0 0" mass="0.04" diaginertia="2e-5 2e-5 2e-5"/>
                <joint name="gripper_right" type="slide" axis="0 -1 0"
                       range="0 0.045" damping="1.5" armature="0.01"/>
                <geom name="right_finger_pad" class="finger_pad"
                      pos="0.03 0 0" size="0.020 0.008 0.014"/>
              </body>
            </body>
          </body>
        </body>
      </body>
    </body>

    <!-- 自由待抓取方块（宽 0.050 m，质量 0.05 kg）：contype=2, conaffinity=7 -->
    <body name="cube" pos="0.42 0.0 0.025">
      <freejoint name="cube_free"/>
      <geom name="cube_geom" type="box" size="0.025 0.025 0.025" mass="0.05"
            contype="2" conaffinity="7" condim="4"
            friction="1.0 0.008 0.0005" rgba="0.18 0.50 0.88 1"/>
    </body>
  </worldbody>

  <!-- 平行夹爪等式耦合：强制 gripper_left == gripper_right -->
  <equality>
    <joint name="gripper_sync" joint1="gripper_left" joint2="gripper_right"
           polycoef="0 1 0 0 0" solref="0.004 1"/>
  </equality>

  <!-- 位置伺服执行器（MuJoCo 3.1+ 支持在 position 中直接指定 kv） -->
  <actuator>
    <position name="act_j1" joint="j1_yaw"         kp="80"  kv="8"  ctrlrange="-2.6 2.6" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j2" joint="j2_shoulder"    kp="120" kv="12" ctrlrange="-1.2 1.8" forcelimited="true" forcerange="-25 25"/>
    <position name="act_j3" joint="j3_elbow"       kp="100" kv="10" ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-20 20"/>
    <position name="act_j4" joint="j4_wrist_pitch" kp="60"  kv="6"  ctrlrange="-2.4 2.4" forcelimited="true" forcerange="-12 12"/>
    <position name="act_gripper" joint="gripper_left" kp="300" kv="15" ctrlrange="0 0.045" forcelimited="true" forcerange="-25 25"/>
  </actuator>
</mujoco>
```

### 3.2 核心接触与求解器参数速查 \{#mjcf-contact-parameters}

抓取是否稳固、是否微滑或穿模，主要由 `<option>`、`<geom>` 与 `<pair>` 中的接触参数决定。注意不要混淆 `<geom>`（3 元）与 `<pair>`（5 元）的 `friction` 维度定义：

| 所在标签 | 参数名 | 常见默认值 / 格式 | 物理意义与抓取调参建议 |
| :--- | :--- | :--- | :--- |
| `<option>` | `cone` | `"pyramidal"` | 摩擦锥近似：`pyramidal` 计算快但耦合了法/切向；抓取推荐 **`"elliptic"`** 以还原各向同性库仑锥 |
| `<option>` | `impratio` | `1` | 椭圆锥下切向摩擦阻抗与法向阻抗之比；抓取调至 `5–20` 可在不虚抬 $\mu$ 的前提下抑制蠕动微滑 |
| `<option>` | `noslip_iterations` | `0`（关闭） | 主求解器后的无滑移后处理迭代数；静态抓持仍缓滑时可试设 `1–3`（会略微降低逆动力学干净度） |
| `<option>` | `timestep` | `0.002`（秒） | 仿真步长；高速夹爪碰撞或极小质量零件容易发散时降至 `0.001` 或 `0.0005` |
| `<geom>` | `condim` | `3` | 接触维度：`1` 无摩擦、`3` 滑动、`4` 滑动+扭转（**防指间打转最低要求**）、`6` 再加滚动摩擦 |
| `<geom>` | `friction` | `"1 0.005 0.0001"`（3 元） | **`slide torsional rolling`**；两个碰撞体默认按各自分量的较大值（`max`）合成 |
| `<pair>` | `friction` | `"1 1 0.005 0.0001 0.0001"`（5 元） | **`tan1 tan2 spin roll1 roll2`**；显式覆盖指定几何体对，支持各向异性摩擦 |
| `<geom>` / `<pair>` | `solref` | `"0.02 1"`（`timeconst dampratio`） | 接触约束参考恢复时间常数与阻尼比；`timeconst` 越小越硬但越依赖小步长（一般不低于 `2 * timestep`） |
| `<geom>` / `<pair>` | `solimp` | `"0.9 0.95 0.001 0.5 2"`（5 元） | `d0 dwidth width midpoint power`；提高 `d0`/`dwidth`（如 `0.95 0.99`）可减小接触软陷与穿透 |
| `<geom>` / `<pair>` | `margin` / `gap` | `0` / `0` | 提前激活接触检测的距离阈值；`gap` 可在真正几何接触前形成缓冲间隙，常用于规划器或防穿透调试 |

## 4. 阻尼最小二乘（DLS）IK 与平滑轨迹规划 \{#dls-ik-and-trajectory}

### 4.1 阻尼最小二乘（DLS）数学形式与工程约束 \{#dls-ik-math}

给定当前关节角 $\mathbf{q} \in \mathbb{R}^n$、正运动学末端位置 $\mathbf{p}(\mathbf{q})$（必要时拼接姿态/俯仰误差）以及任务空间目标 $\mathbf{p}_{\text{des}}$，误差向量记为 $\mathbf{e} = \mathbf{p}_{\text{des}} - \mathbf{p}(\mathbf{q})$。当机械臂接近伸直奇异构型时，雅可比矩阵 $\mathbf{J}(\mathbf{q})$ 的最小奇异值趋近于零，纯伪逆会输出爆炸性关节增量。**阻尼最小二乘**（Damped Least Squares, DLS / Levenberg–Marquardt）通过正则化项 $\lambda^2 \mathbf{I}$ 抑制奇异方向的病态放大：

$$
\begin{equation}\label{eq:dls-ik-step}
\Delta \mathbf{q} = \mathbf{J}^\top \bigl(\mathbf{J}\mathbf{J}^\top + \lambda^2 \mathbf{I}\bigr)^{-1} \mathbf{e},
\qquad
\mathbf{q}_{k+1} = \operatorname{clip}\!\bigl(\mathbf{q}_k + \alpha \,\Delta \mathbf{q},\; \mathbf{q}_{\min},\; \mathbf{q}_{\max}\bigr)
\end{equation}
$$

| 符号 | 含义与工程权衡 |
| :--- | :--- |
| $\mathbf{J}(\mathbf{q}) \in \mathbb{R}^{m \times n}$ | 由 `mujoco.mj_jacSite` 直接计算的几何雅可比（任务空间维度 $m$ × 关节速度维度 $n$） |
| $\lambda > 0$ | 阻尼系数：`lam` 过小则在奇异点附近剧烈甩动；`lam` 过大则远离奇异点时收敛变慢、残差增大 |
| $\alpha \in (0, 1]$ | 迭代步长缩放系数，配合每步关节限位裁剪 `clip(...)` 防止线性化外推越界 |
| $\mathbf{q}_{\min}, \mathbf{q}_{\max}$ | 来自 `model.jnt_range` 的关节物理行程上下界 |

:::warning[IK 求解必须使用独立的 `ik_data = mujoco.MjData(model)`]
在迭代内部每次试探 $\mathbf{q}_k$ 都要调用 `mujoco.mj_forward(model, ik_data)`。如果直接复用物理仿真主循环的 `data`，`data.qpos` 会被 IK 的试探值**瞬时覆写**，造成物理对象“瞬移”以及 PD 控制器读到的位置误差恒为零。务必在初始化阶段单独创建一份 `ik_data = mujoco.MjData(model)`。
:::

### 4.2 对照仓内真实 DLS IK 实现 \{#dls-ik-repo-comparison}

本仓库 [CS123 第 3 章：逆运动学](/docs/practices/quadruped/cs123/inverse-kinematics) 已经包含一套可直接查阅的真实 DLS IK 文件——`codes/practices/quadruped/cs123/3.inverse-kinematics/ik_dls_triangle.py` 与其配套模型 `planar_3dof_ik.xml`。下表将本页 4-DoF 抓取臂设计与仓内真实实现逐项对齐：

| 对比维度 | 仓内真实文件 `ik_dls_triangle.py` + `planar_3dof_ik.xml` | 本页桌面抓取臂参考实现（`arm_pick_place.xml`） |
| :--- | :--- | :--- |
| **模型与步长** | `planar_3dof_ik.xml`：`gravity="0 0 0"`、`timestep="0.002"`、3 关节平面臂、`end_site` | `arm_pick_place.xml`：`gravity="0 0 -9.81"`、`timestep="0.002"`、`cone="elliptic"`、`impratio="10"`、`ee_site` |
| **独立状态隔离** | 第 76 行 `ik_data = mujoco.MjData(model)`，第 21/28 行在 `ik_data` 上调用 `mj_forward` | 完全沿用同一隔离模式，另加 `qpos_idx` / `dof_idx` 索引以兼容场景中的 `cube_free` 自由关节 |
| **雅可比接口** | 第 32 行 `mujoco.mj_jacSite(model, ik_data, jacp, jacr, end_id)`，取 `jacp[:2, :3]` | 同样调用 `mj_jacSite`，取 `jacp[:, dof_idx]` 并拼接竖直下压俯仰约束行（`j2 + j3 + j4 = π/2`） |
| **DLS 默认参数** | 第 36 行 `lam=0.05`、`step=0.3`、`tol=1e-4`、`max_iter=200`（线性方程 `np.linalg.solve`） | 沿用 `np.linalg.solve` 写法（不显式求矩阵逆），并补充 `np.clip(q, q_low, q_high)` 关节限位 |
| **底层控制方式** | `motor` 执行器 `ctrlrange="-4 4"`，第 86/100–101 行手动计算 PD：`Kp=60.0`、`Kd=2.0`、`np.clip(tau, -4.0, 4.0)` | `<position>` 内嵌伺服（带 `kp`/`kv` 与 `forcerange`），直接下发目标角并由 MuJoCo 执行隐式阻尼积分 |

### 4.3 五次多项式最小跃度轨迹与参考闭环片段 \{#quintic-trajectory-and-code}

在抓取放置任务中，如果直接把目标点从“预抓取上方”阶跃切换到“下降接触点”再跳到“放置点”，关节速度与加速度会瞬间突变，极易打飞方块或激起夹爪震荡（相关控制理论见 [4. 轨迹跟踪](/docs/foundations/controllers/trajectory-tracking)）。工程上常采用归一化时间 $\tau = \operatorname{clip}\!\bigl((t - t_0)/T,\, 0,\, 1\bigr)$ 上的**五次多项式最小跃度缩放（Minimum-Jerk Quintic Scaling）**：

$$
\begin{equation}\label{eq:quintic-scaling}
s(\tau) = 10\tau^3 - 15\tau^4 + 6\tau^5,
\qquad
\mathbf{p}_{\text{des}}(t) = \mathbf{p}_0 + s(\tau)\,(\mathbf{p}_1 - \mathbf{p}_0)
\end{equation}
$$

式 $\eqref{eq:quintic-scaling}$ 满足 $s(0)=0, s(1)=1$ 且起止一阶导 $s'(0)=s'(1)=0$、二阶导 $s''(0)=s''(1)=0$，在每个路径点（预抓取、接触、抬升、搬运、放置）均能实现零速度、零加速度的平滑启停。

```python title="pick_place_ref.py（自包含参考实现，需自行安装 mujoco==3.7.0 与 numpy 后运行）"
from enum import Enum, auto
import mujoco
import numpy as np

ARM_JOINTS = ["j1_yaw", "j2_shoulder", "j3_elbow", "j4_wrist_pitch"]


def quintic_blend(p0: np.ndarray, p1: np.ndarray, tau: float) -> np.ndarray:
    """式 (eq:quintic-scaling)：起止零速度、零加速度的五次多项式插值。"""
    u = float(np.clip(tau, 0.0, 1.0))
    s = 10.0 * u**3 - 15.0 * u**4 + 6.0 * u**5
    return p0 + s * (p1 - p0)


def solve_dls_ik(
    model: mujoco.MjModel,
    ik_data: mujoco.MjData,
    ee_id: int,
    qpos_idx: list[int],
    dof_idx: list[int],
    q_low: np.ndarray,
    q_high: np.ndarray,
    q_init: np.ndarray,
    p_target: np.ndarray,
    target_pitch: float = np.pi / 2.0,
    w_pitch: float = 0.25,
    lam: float = 0.05,
    step: float = 0.3,
    tol: float = 1e-4,
    max_iter: int = 200,
) -> tuple[np.ndarray, float, int]:
    """在独立 ik_data 上执行带关节限位的 DLS IK（对齐 cs123/ik_dls_triangle.py 风格）。"""
    q = np.clip(q_init.copy(), q_low, q_high)
    jacp = np.zeros((3, model.nv))
    jacr = np.zeros((3, model.nv))
    pitch_row = np.array([[0.0, w_pitch, w_pitch, w_pitch]])

    for k in range(max_iter):
        ik_data.qpos[qpos_idx] = q
        mujoco.mj_forward(model, ik_data)
        p_now = ik_data.site_xpos[ee_id]
        e_pos = p_target - p_now
        e_pitch = w_pitch * (target_pitch - (q[1] + q[2] + q[3]))
        err = np.concatenate([e_pos, [e_pitch]])
        err_norm = float(np.linalg.norm(err))
        if err_norm < tol:
            return q, err_norm, k

        mujoco.mj_jacSite(model, ik_data, jacp, jacr, ee_id)
        J = np.vstack([jacp[:, dof_idx], pitch_row])
        JJt = J @ J.T
        dq = J.T @ np.linalg.solve(JJt + (lam ** 2) * np.eye(JJt.shape[0]), err)
        q = np.clip(q + step * dq, q_low, q_high)

    return q, err_norm, max_iter


class PickState(Enum):
    IDLE = auto()
    PRE_GRASP = auto()
    DESCEND = auto()
    CLOSE_GRASP = auto()
    VERIFY_GRASP = auto()
    LIFT = auto()
    MOVE_ABOVE_PLACE = auto()
    LOWER_PLACE = auto()
    RELEASE = auto()
    RETRACT = auto()
    RETRY_OPEN = auto()
    DONE = auto()
    SAFE_ABORT = auto()


def is_grasp_verified(
    gap_m: float,
    ee_pos: np.ndarray,
    obj_pos_est: np.ndarray,
    min_gap_m: float = 0.020,
    max_gap_m: float = 0.070,
    max_obj_dist_m: float = 0.045,
) -> bool:
    """双判据防空夹验证：既不能完全空闭，物体估计位置也必须紧随末端。"""
    obj_dist = float(np.linalg.norm(ee_pos - obj_pos_est))
    return (min_gap_m <= gap_m <= max_gap_m) and (obj_dist <= max_obj_dist_m)
```

:::tip[把“参考接口”接进仿真主循环时的两个细节]
1. 上述 `q_init` 应使用上一拍的 IK 解做**热启动**（与 `ik_dls_triangle.py` 第 91–97 行一致），既加速收敛又防止构型在多解分支间跳变。
2. 完整抓取循环中，`obj_pos_est` 在纯仿真原型里可暂用 `data.body("cube").xpos` 验证状态机逻辑，但务必在接口上与感知估计解耦——否则一旦迁移到视觉/触觉或真机，很容易把“读取仿真特权真值”当成算法已经具备了抓取鲁棒性。
:::

## 5. 抓取放置有限状态机（FSM）与防空夹验证 \{#pick-place-fsm}

### 5.1 完整状态转移图 \{#fsm-diagram}

直接用时间表开环写“第 1 秒张开、第 2 秒下降、第 3 秒闭合”，在真实接触仿真里极易因为滑脱、延迟或偏移产生“空气搬运”。工程标准做法是用带驻留时间、超时预算与回退边的**有限状态机**（FSM）编排整个动作：

```mermaid
flowchart TD
    IDLE["IDLE: 初始化姿态与夹爪全开"] --> PRE_GRASP["PRE_GRASP: 移至方块正上方"]
    PRE_GRASP -->|"到位且稳定"| DESCEND["DESCEND: 低速五次插值下降至抓取中心"]
    DESCEND -->|"到达 z 目标"| CLOSE_GRASP["CLOSE_GRASP: 闭合夹爪并驻留建压"]
    CLOSE_GRASP -->|"闭合驻留满或力趋稳"| VERIFY_GRASP{"VERIFY_GRASP: 双判据防空夹"}
    VERIFY_GRASP -->|"间距正常且物体随动"| LIFT["LIFT: 垂直抬升至安全高度"]
    VERIFY_GRASP -->|"空夹或偏离超限"| RETRY_OPEN["RETRY_OPEN: 张开回撤并计数"]
    RETRY_OPEN -->|"重试未超上限"| PRE_GRASP
    RETRY_OPEN -->|"重试预算耗尽"| SAFE_ABORT["SAFE_ABORT: 停止并上报失败"]
    LIFT -->|"抬升完成且未滑脱"| MOVE_ABOVE_PLACE["MOVE_ABOVE_PLACE: 搬运至目标区正上方"]
    MOVE_ABOVE_PLACE -->|"到位"| LOWER_PLACE["LOWER_PLACE: 平滑下降至放置高度"]
    LOWER_PLACE -->|"接触桌面余量到位"| RELEASE["RELEASE: 张开夹爪并驻留释放"]
    RELEASE -->|"指垫分离完成"| RETRACT["RETRACT: 垂直回撤至安全高度"]
    RETRACT -->|"回撤到位"| DONE["DONE: 任务完成"]
    PRE_GRASP -.->|"超时/IK 持续未收敛"| SAFE_ABORT
    DESCEND -.->|"超时/异常碰撞"| SAFE_ABORT
    MOVE_ABOVE_PLACE -.->|"中途滑脱"| RETRY_OPEN
```

### 5.2 各阶段控制策略、驻留/超时与双判据验证 \{#fsm-state-table}

对应上一节的 `arm_pick_place.xml`（方块位于 `(0.42, 0.0, 0.025)` m，目标区位于 `(0.36, 0.22, 0.001)` m），推荐的阶段参数边界如下（具体驻留时间与容差须在你的目标环境里实测校准）：

| 状态 | 末端目标（m） | 夹爪指令 `act_gripper` | 切换 / 驻留条件与异常防护 |
| :--- | :--- | :--- | :--- |
| `IDLE` | 初始安全悬停位 | `0.045`（全开） | 确认关节状态无 NaN、夹爪已打开；若初始姿态碰撞则直接转 `SAFE_ABORT` |
| `PRE_GRASP` | `(0.42, 0.0, 0.140)` | `0.045`（保持张开） | 五次轨迹结束且末端误差 `< 0.010 m`，设阶段超时防 IK 卡死 |
| `DESCEND` | `(0.42, 0.0, 0.025)` | `0.045` | 明显降速接近（减小接触冲击），避免俯冲把方块弹飞 |
| `CLOSE_GRASP` | 保持 `(0.42, 0.0, 0.025)` | `0.000`（闭合压紧） | 保持闭合并驻留等待弹簧阻尼建压与滑移衰减 |
| `VERIFY_GRASP` | 原地微悬停或微抬 `0.01 m` | `0.000` | **双判据核验**（见下文）；未通过则转 `RETRY_OPEN`，严禁直接空运 |
| `LIFT` | `(0.42, 0.0, 0.160)` | `0.000` | 垂直抬升期间继续校验物体相对末端距离，防止中途脱落未被察觉 |
| `MOVE_ABOVE_PLACE` | `(0.36, 0.22, 0.160)` | `0.000` | 控制最大加速度（参考第 6 节摩擦锥约束）防甩脱 |
| `LOWER_PLACE` | `(0.36, 0.22, 0.028)` | `0.000` | 略高于理论接触高度 `2–3 mm` 柔和落位，避免猛砸桌面引发弹跳 |
| `RELEASE` | 保持 `(0.36, 0.22, 0.028)` | `0.045` | 驻留至双指完全脱离方块侧面后再抬升 |
| `RETRACT` | `(0.36, 0.22, 0.160)` | `0.045` | 垂直脱离避免横向扫倒已放好的方块，到位后转 `DONE` |

**为什么必须采用“双判据”防空夹验证？**

只检查 `ctrl == 0.0` 或“手指已经停止运动”极易造成假成功：当方块略微偏移被推走时，双指会顺利闭合并停在 `gap ≈ 0.004 m` 的全闭极限处。这一工程教训与本仓库 [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) 完全一致——在 `codes/practices/robot-arm/rua-mcp-sandbox/verifier.py:27-28` 与 `244-250` 中，独立双帧 `TemporalVerifier` 同时要求：

- `gripper_width_m >= GRIPPER_OBJECT_MIN_WIDTH_M`（`0.020 m`）：确认指间确实夹有实体而非空闭；
- `vec3_dist(ee_pos_est, obj_pos_est) <= OBJECT_NEAR_EE_MAX_M`（`0.045 m`）：确认物体确实随末端同步运动而非半路滑落。

对于本页 `arm_pick_place.xml`，实际指间净距为 `gap = 0.004 + data.qpos[left_adr] + data.qpos[right_adr]`；由于 `0.050 m` 方块满夹时 `gap ≈ 0.050 m`，参考函数 `is_grasp_verified()` 在 `0.020 <= gap <= 0.070` 的基础上叠加距离判据 `<= 0.045 m`。在更高阶的分布式/异步架构中，若抓取这类**不可逆接触动作**发生 RPC 超时，还必须先进入 `UNKNOWN_STATE` 只读重观测确认持物状态，绝不能盲目重发 `grasp` 把已抓稳的物体挤掉。

## 6. 摩擦锥防滑力学与工程调参排错清单 \{#friction-cone-and-tuning}

### 6.1 摩擦锥约束与最小夹持法向力估算 \{#friction-cone-math}

在三维接触点处，令法向压力为 $f_n \ge 0$、两个正交切向摩擦力分量为 $(f_{t1}, f_{t2})$、静摩擦系数为 $\mu_s$。物体不发生切向打滑的充要条件是切向合力落在**库仑/椭圆摩擦锥**内部（可结合 [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) 中基于形变的早期微滑移检测理解）：

$$
\begin{equation}\label{eq:coulomb-friction-cone}
\sqrt{f_{t1}^2 + f_{t2}^2} \le \mu_s f_n
\end{equation}
$$

对于被**对称双指平行夹爪**夹持、质量为 $m$ 的方块，当机械臂以最大向上加速度 $a_{\max}$ 垂直抬升（或横向加速合成）且双指提供相等法向力 $F_n$ 时，两侧静摩擦力合力须克服重力与惯性力并留出安全系数 $\gamma > 1$。代入式 $\eqref{eq:coulomb-friction-cone}$ 可得最小单指法向力估算：

$$
\begin{equation}\label{eq:min-grasp-force}
2 \mu_s F_n \ge \gamma m (g + a_{\max})
\;\Longrightarrow\;
F_n \ge \gamma \frac{m (g + a_{\max})}{2 \mu_s}
\end{equation}
$$

以本页参考模型做量级校验（代入设计参数，非实测数据）：若 $m = 0.05\text{ kg}$、$g = 9.81\text{ m/s}^2$、$a_{\max} = 2.0\text{ m/s}^2$、保守静摩擦系数 $\mu_s = 1.0$（取自 `cube_geom`；与指垫 `1.2` 按默认值取较大值合成后更高）、安全系数 $\gamma = 2.0$，则由式 $\eqref{eq:min-grasp-force}$ 算得最小单指法向力约为 $0.59\text{ N}$；而 `arm_pick_place.xml` 中 `act_gripper` 的 `kp = 300 N/m` 在压紧 `0.050 m` 方块（`q_left ≈ 0.023 m`、指令 `ctrl = 0.0`）时，仅比例项理论执行器拉力即可达约 $6.9\text{ N}$（低于 `forcerange = 25 N` 上限）。按虚功原理在 `<equality>` 对称耦合的准静态平衡下，该力平分到左右两指后单指法向力约为 $3.45\text{ N}$，相对 $0.59\text{ N}$ 需求仍留有充足抗滑裕度。

:::note[为什么切向扭转（`condim=4/6`）同样关键？]
式 $\eqref{eq:min-grasp-force}$ 仅覆盖质心正对的纯平动抬升。实际抓取中如果夹持点偏离方块质心，重力会产生绕接触法线的倾覆力矩；若 `condim` 仍停留在 `3`（无扭转摩擦），方块会在两指间绕法线自由旋转甩落。因此指垫几何体建议至少设为 `condim="4"` 并配置非零扭转摩擦分量（本页参考模型已设为 `condim="6"`）。
:::

### 6.2 7 类典型失效模式与分步调参顺序 \{#failure-modes-and-tuning}

遇到抓取不稳定时，**切忌盲目把 `friction` 拉到 `10` 或把 `kp` 猛增 10 倍**。建议严格遵循以下自底向上的调参顺序：

**`timestep` 与质量/惯量比 → `cone` / `impratio` / `condim` → `friction` → `solref` / `solimp` / `noslip_iterations` → 轨迹加速度与伺服 `kp`/`kv`**

| 失效现象 | 高概率根因 | 针对性定位与修正方法 |
| :--- | :--- | :--- |
| **1. 抬升时物体缓慢滑脱** | `pyramidal` 锥耦合软化、法向力不足、切向摩擦偏小 | 确认 `cone="elliptic"`、`impratio="10"`，用式 $\eqref{eq:min-grasp-force}$ 核验 `kp` 与 `forcerange`，最后再适度提高指垫 `friction` 或 `noslip_iterations="1..3"` |
| **2. 接触瞬间高速弹跳 / 高频抖动** | 步长过大、`solref` 时间常数过硬、质量比悬殊 | 将 `timestep` 降至 `0.001`，确保 `solref` 首项不低于 `2 * timestep` 且阻尼比 `>= 1.0`，放慢 `DESCEND` 轨迹 |
| **3. 接触软陷 / 方块穿进指垫或桌面** | `solimp` 阻抗偏低、`margin` 不足、夹持力远超接触刚度 | 将 `solimp` 提升至 `"0.95 0.995 0.001 0.5 2"`，减小 `solref[0]`（配合更小步长），检查 `forcerange` 是否过大 |
| **4. 物体在两指之间打转歪斜** | `condim="3"` 缺少扭转摩擦、抓取点偏离质心 | 指垫改用 `condim="4"` 或 `"6"`，适当提高 3 元 `friction` 中的第 2 项（`torsional`）并对齐抓取中心 |
| **5. 夹爪闭合瞬间方块炸飞或模型 NaN** | 左右指垫互撞、`armature` 过小、指垫初始嵌入方块 | 核对 `contype`/`conaffinity`（左右指垫不得互撞），给手指加 `armature`/`damping`，确认 `DESCEND` 停位对称包裹方块 |
| **6. IK 在伸直或边角处抽搐** | 目标逼近奇异线/工作空间外、阻尼 `lam` 过小、无热启动 | 适度增大 `lam`（如 `0.05 → 0.1`），限制 `step` 与单步最大变化，并始终用上一帧解热启动（详见 [CS123 第 3 章](/docs/practices/quadruped/cs123/inverse-kinematics)） |
| **7. 控制器误差恒为 0 或仿真物体瞬移** | FK / 雅可比计算误改了主仿真 `data` | 立即拆出独立的 `ik_data = mujoco.MjData(model)` 专供 `mj_forward` 与 `mj_jacSite` 使用 |

## 7. 关联阅读与官方参考资料 \{#references-and-next}

### 站内延伸路线 \{#related-reading}

- [3. MuJoCo 快速上手](/docs/foundations/simulation/mujoco) 与 [3.1 MJCF 元素一览](/docs/foundations/simulation/mjcf-element) — 零基础搭建与标签语法速查
- [CS123 第 3 章：逆运动学](/docs/practices/quadruped/cs123/inverse-kinematics) 与 [交互式 IK Playground](/cs123/ik-playground) — 浏览器直观观察阻尼系数 `lam` 在奇异线附近的行为
- [4. 轨迹跟踪](/docs/foundations/controllers/trajectory-tracking) 与 [6. 阻抗与力控](/docs/foundations/controllers/impedance-force-control) — 从纯位置跟踪走向前馈动力学与力位柔顺
- [视触觉感知与灵巧手操作](/docs/foundations/perception/tactile-and-dexterous-manipulation) — 从刚体摩擦锥走向光学触觉与微滑移闭环
- [DDPG Reacher-v5](/docs/practices/robot-arm/ddpg-mujoco/reacher-v5) 与 [DDPG Pusher-v5](/docs/practices/robot-arm/ddpg-mujoco/pusher-v5) — MuJoCo 机械臂强化学习连续控制基线
- [RUA 机械臂 MCP 沙盒实战](/docs/practices/robot-arm/rua-mcp-sandbox) — 双帧 `TemporalVerifier`、制动限速与 `UNKNOWN_STATE` 故障自恢复
- [ACT 双臂操作训练实战](/docs/practices/vla/act) · [具身数据飞轮与开源评测基准全景](/docs/practices/robot-arm/imitation-learning/placeholder) · [ROS 2 机械臂控制实战](/docs/practices/robot-arm/ros2-arm-control/placeholder)
- [返回机械臂系列总览](/docs/practices/robot-arm/placeholder)

### 官方文档与标准模型库 \{#official-references}

- [MuJoCo 官方文档 · Overview](https://mujoco.readthedocs.io/en/stable/overview.html)
- [MuJoCo 官方文档 · MJCF XML Reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html)
- [MuJoCo 官方文档 · Modeling Overview](https://mujoco.readthedocs.io/en/stable/modeling.html)
- [MuJoCo 官方文档 · Python Bindings](https://mujoco.readthedocs.io/en/stable/python.html)
- [MuJoCo 官方 GitHub 仓库](https://github.com/google-deepmind/mujoco) 与 [Releases](https://github.com/google-deepmind/mujoco/releases)
- [`mujoco_menagerie` · 官方维护的标准机器人模型库（含多款机械臂与夹爪）](https://github.com/google-deepmind/mujoco_menagerie)
