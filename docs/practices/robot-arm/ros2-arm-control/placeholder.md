---
title: "ROS 2 机械臂控制实战"
sidebar_position: 5
displayed_sidebar: practicesRobotArmSidebar
description: "打通 ROS 2 Jazzy 机械臂真机控制工程全链路：MoveIt 2 + MoveIt Servo 双通道架构、ros2_control SystemInterface 生命周期与实时红线、URDF/SRDF 与 ACM 碰撞矩阵、TOTG 与 Ruckig 时间参数化、PREEMPT_RT 与 SocketCAN 抖动排查、三层真机安全限位与分级上电验收。"
---

# ROS 2 机械臂控制实战

在真实机械臂项目中，算法输出的目标位姿、路径或动作块（Action Chunk）通常需要经过 **ROS 2 + `ros2_control` + MoveIt 2** 构成的标准化控制链路，才能安全、可复现地驱动仿真器或真机执行器。相比只讲单次规划的入门示例，本手册聚焦**从仿真走向真机的关键工程环节**：双通道架构、硬件接口生命周期与实时红线、核心配置模板、自碰撞审计、加加速度（Jerk）平滑、总线与实时内核抖动排查，以及分级上电安全验收清单。

:::note[验证边界声明]
本章整理自 ROS 2 Jazzy、`ros2_control` 与 MoveIt 2 官方文档语义，以及本仓库既有课程与工程指南（[第 10 讲 MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics)、[CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)、[Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)）。**本章中的所有 C++ / YAML / Python 片段均为工程模板，未在本机连接真实机械臂、USB-CAN 适配器或 `PREEMPT_RT` 实时内核编译执行；所有待实测性能与抖动字段均留空（`____`），绝不含虚构实测数据。**
:::

## 1. 双通道控制架构与职责分层 \{#architecture}

实际工程中，机械臂通常同时面临两类需求：一是**全局避障的离散点到点运动规划**（如抓取前接近、避开夹具换位），二是**低延迟的连续流式随动控制**（如遥操作、视觉伺服或策略高频增量控制）。因此建议采用 **MoveIt 2 规划通道 + MoveIt Servo 实时流式通道**并行设计，并在底层统一汇入 `ros2_control`：

```mermaid
flowchart LR
    subgraph HighLevel["上层任务与决策"]
        T1["任务规划 / VLA 离散目标位姿"]
        T2["遥操作 / 视觉伺服 / 连续增量指令"]
    end

    subgraph Planning["规划通道 · MoveIt 2"]
        MG["move_group<br/>IK · OMPL · 碰撞检测 · response_adapters"]
    end

    subgraph Streaming["实时流式通道 · MoveIt Servo"]
        SV["servo_node<br/>微分 IK · 奇异点减速 · 在线避障"]
    end

    subgraph Control["ros2_control 实时层"]
        CM["Controller Manager<br/>read → update → write"]
        JTC["JointTrajectoryController"]
        FCC["ForwardCommandController"]
        CM --- JTC
        CM --- FCC
    end

    HW["Hardware Interface 插件<br/>SystemInterface（仿真桥 / CAN / EtherCAT）"]
    ARM["机械臂本体 / 仿真器<br/>编码器 · 力矩传感器 · 急停 / 抱闸"]

    T1 --> MG
    MG -->|"FollowJointTrajectory Action"| JTC
    T2 -->|"Twist / JointJog Topic"| SV
    SV -->|"JointTrajectory Topic"| JTC
    SV -.->|"可选 Float64MultiArray"| FCC
    JTC -->|"Command Interfaces"| HW
    FCC -.->|"独占切换时"| HW
    HW --> ARM
    ARM -->|"State Interfaces"| HW
    HW -->|"/joint_states & /tf"| MG
    HW -->|"/joint_states & /tf"| SV
```

:::tip[双通道并发切换与资源独占]
同一组关节的 `command_interface` 在同一时刻只能由**一个**已激活的控制器独占声明。工程上可以通过 `controller_manager` 的 `switch_controllers` 服务在 `JointTrajectoryController` 与 `ForwardCommandController` 之间切换，或让两条通道都输出到同一个 `JointTrajectoryController` 并在上层严格仲裁指令来源，避免两路指令同时抢占电机。
:::

| 层级与组件 | 核心职责 | 典型输入 / 输出 | 实时性要求 |
| :--- | :--- | :--- | :--- |
| **URDF + `robot_state_publisher`** | 描述连杆、关节限位、惯量与运动学树 | `/joint_states` → `/tf`、`/tf_static`、`robot_description` | 非实时（软定时） |
| **SRDF + MoveIt 2（`move_group`）** | 定义规划组、末端、ACM 与命名姿态；执行 IK、全局规划、避障与时间参数化 | 目标位姿/关节约束 → `FollowJointTrajectory` Action | 非实时（百毫秒至秒级） |
| **MoveIt Servo（`servo_node`）** | 雅可比微分 IK、奇异点与限位裕度减速、后台碰撞监控 | `delta_twist_cmds` / `delta_joint_cmds` → 高频关节指令 | 软实时（常见 `30–100 Hz`） |
| **`ros2_control` Controller Manager** | 管理硬件与控制器生命周期，调度周期性闭环 | 轨迹 Action 或流式 Topic → 写硬件指令缓冲 | 准硬/硬实时（常见 `100–1000 Hz`） |
| **`Hardware Interface` 插件** | 统一抽象位置/速度/力矩接口，屏蔽仿真桥与真机总线差异 | 内存状态/指令数组 ↔ SocketCAN / EtherCAT / 串口 / 仿真 | 与控制周期严格一致 |
| **底层总线与驱动器固件** | 电流环/FOC、编码器采样、硬限幅与本地断连看门狗 | 帧报文 ↔ 电机相位电流与状态反馈 | 硬实时（驱动器内环常见 `kHz` 级） |

---

## 2. `ros2_control` 实时闭环与硬件接口生命周期 \{#ros2-control-lifecycle}

### 2.1 `read → update → write` 闭环与 `SystemInterface` 生命周期 \{#system-interface-lifecycle}

`ros2_control` 的 `Controller Manager` 在每个控制周期内按固定顺序串行执行三个阶段：

1. **`read(time, period)`**：从硬件驱动或仿真器读取最新关节位置、速度、力矩等状态写入状态缓冲；
2. **`update(time, period)`**：依次调用所有处于 `Active` 状态的控制器，根据参考轨迹或流式指令更新目标指令缓冲；
3. **`write(time, period)`**：将经过安全钳位与有效性校验的目标指令下发给硬件或仿真器。

对于多自由度机械臂，通常继承 `hardware_interface::SystemInterface` 实现整机硬件插件（包含全部关节与可选传感器）。其生命周期状态迁移遵循 `rclcpp_lifecycle` 规范：

```mermaid
stateDiagram-v2
    [*] --> Unconfigured: on_init(HardwareInfo)
    Unconfigured --> Inactive: on_configure()
    Inactive --> Active: on_activate()
    Active --> Inactive: on_deactivate()
    Inactive --> Unconfigured: on_cleanup()
    Unconfigured --> Finalized: on_shutdown()
    Inactive --> Finalized: on_shutdown()
    Active --> Finalized: on_shutdown()
    Unconfigured --> Unconfigured: on_error() 恢复
    Inactive --> Unconfigured: on_error() 恢复
    Active --> Unconfigured: on_error() 恢复
```

- **`on_init()`**：解析 URDF 中 `<ros2_control>` 传入的 `HardwareInfo` 参数，校验关节数量与接口名，**预分配全部容器内存**并将 `hw_states_`、`hw_commands_` 初始化为 `quiet_NaN()`；
- **`on_configure()`**：打开总线设备（如 SocketCAN 套接字或串口）并读取驱动器标识与固件参数，此时**不使能电机动力**；
- **`on_activate()`**：先读取当前真实编码器位置，再执行**无扰动初始化**（Bumpless Transfer）令 `hw_commands_[i] = hw_states_[i]`，随后才使能伺服驱动，防止启动瞬间猛跳向零位；
- **`on_deactivate()`**：发送安全停机或下使能指令，交还控制权给硬件抱闸/安全态；
- **`on_cleanup()` / `on_shutdown()` / `on_error()`**：释放通信句柄并确保处于安全失电/停机状态。

以下为对齐 **ROS 2 Jazzy** 签名与 `pluginlib` 导出规范的 C++ 最小骨架（**模板代码，不含真实总线协议实现**）：

```cpp
// include/my_arm_hardware/my_arm_system.hpp (ROS 2 Jazzy engineering template)
#include <cmath>
#include <limits>
#include <vector>

#include "hardware_interface/handle.hpp"
#include "hardware_interface/hardware_info.hpp"
#include "hardware_interface/system_interface.hpp"
#include "hardware_interface/types/hardware_interface_return_values.hpp"
#include "hardware_interface/types/hardware_interface_type_values.hpp"
#include "rclcpp/rclcpp.hpp"
#include "rclcpp_lifecycle/state.hpp"

namespace my_arm_hardware
{
class MyArmSystem : public hardware_interface::SystemInterface
{
public:
  hardware_interface::CallbackReturn on_init(
    const hardware_interface::HardwareInfo & info) override
  {
    if (hardware_interface::SystemInterface::on_init(info) != CallbackReturn::SUCCESS) {
      return CallbackReturn::ERROR;
    }
    const size_t n = info_.joints.size();
    const double nan = std::numeric_limits<double>::quiet_NaN();
    hw_pos_states_.assign(n, nan);
    hw_vel_states_.assign(n, nan);
    hw_pos_commands_.assign(n, nan);
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::CallbackReturn on_configure(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Non-RT: open CAN/serial/EtherCAT handle and pre-allocate TX/RX buffers here.
    return CallbackReturn::SUCCESS;
  }

  std::vector<hardware_interface::StateInterface> export_state_interfaces() override
  {
    std::vector<hardware_interface::StateInterface> interfaces;
    interfaces.reserve(info_.joints.size() * 2);
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_POSITION, &hw_pos_states_[i]);
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_VELOCITY, &hw_vel_states_[i]);
    }
    return interfaces;
  }

  std::vector<hardware_interface::CommandInterface> export_command_interfaces() override
  {
    std::vector<hardware_interface::CommandInterface> interfaces;
    interfaces.reserve(info_.joints.size());
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_POSITION, &hw_pos_commands_[i]);
    }
    return interfaces;
  }

  hardware_interface::CallbackReturn on_activate(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Read latest encoder positions before enabling drives, then copy state -> command
    // to guarantee bumpless transfer instead of jumping to 0.0.
    // read_encoder_states_once();
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      if (!std::isfinite(hw_pos_states_[i])) {
        return CallbackReturn::ERROR;  // Refuse to enable with invalid encoder reading.
      }
      hw_pos_commands_[i] = hw_pos_states_[i];
    }
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::CallbackReturn on_deactivate(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Disable drives or switch safely after ensuring mechanical holding brake is engaged.
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::return_type read(
    const rclcpp::Time & /*time*/, const rclcpp::Duration & /*period*/) override
  {
    // RT loop: copy latest decoded encoder states into hw_pos_states_ / hw_vel_states_.
    return hardware_interface::return_type::OK;
  }

  hardware_interface::return_type write(
    const rclcpp::Time & /*time*/, const rclcpp::Duration & /*period*/) override
  {
    // RT loop: guard NaN/Inf and clamp to soft limits before writing to non-blocking TX queue.
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      if (!std::isfinite(hw_pos_commands_[i])) {
        continue;
      }
      // clamp(hw_pos_commands_[i], soft_min_[i], soft_max_[i]);
    }
    return hardware_interface::return_type::OK;
  }

private:
  std::vector<double> hw_pos_states_;
  std::vector<double> hw_vel_states_;
  std::vector<double> hw_pos_commands_;
};
}  // namespace my_arm_hardware

// In the .cpp file (outside namespace):
// #include "pluginlib/class_list_macros.hpp"
// PLUGINLIB_EXPORT_CLASS(my_arm_hardware::MyArmSystem, hardware_interface::SystemInterface)
```

还需在插件描述 XML 中声明 `base_class_type="hardware_interface::SystemInterface"`，并在 `CMakeLists.txt` 中通过 `pluginlib_export_plugin_description_file(hardware_interface my_arm_hardware.xml)` 导出。

:::caution[实时控制线程四条红线]
`read()`、`update()` 与 `write()` 运行在 `Controller Manager` 的周期性控制线程中，必须严守以下底线：

1. **禁止动态堆内存分配**：严禁 `new`、`malloc` 或导致 `std::vector` 扩容的 `push_back`——所有缓冲须在 `on_init()` / `on_configure()` 预分配；
2. **禁止阻塞 I/O 与锁竞争**：严禁 `sleep`、阻塞式串口/网络读等待或可能引发优先级反转的互斥锁——非实时 ROS 通信与实时线程间使用无锁队列或 `realtime_tools::RealtimeBuffer` 传递；
3. **禁止重日志与字符串格式化**：普通 `RCLCPP_INFO` 在高频循环内可能触发分配与磁盘/管道阻塞——诊断信息应写入无锁环形缓冲并交给独立非实时线程发布；
4. **禁止无界循环与未捕获异常**：每次调用须具有可预期的上界执行时间，异常或 `NaN` 指令应安全跳过并置位故障状态，而不是拖垮整个控制周期。
:::

### 2.2 控制器选型：`JointTrajectoryController` vs `ForwardCommandController` vs `MoveIt Servo` \{#controller-comparison}

| 维度 | `JointTrajectoryController` | `ForwardCommandController` | `MoveIt Servo`（上层节点） |
| :--- | :--- | :--- | :--- |
| **类型 / 插件** | `joint_trajectory_controller/JointTrajectoryController` | `forward_command_controller/ForwardCommandController` | 独立节点 `servo_node`（非 `ros2_control` 插件） |
| **输入接口** | `FollowJointTrajectory` Action 或 `joint_trajectory` Topic | `std_msgs/Float64MultiArray` Topic | `delta_twist_cmds` / `delta_joint_cmds` Topic |
| **内部插值与平滑** | 支持样条插值、起点偏差校验、目标/轨迹容忍度与停稳检测 | **无插值、无加加速度约束**，原样透传最新标量 | 雅可比微分 IK、平滑滤波、奇异点与关节限位裕度减速 |
| **典型场景** | MoveIt 2 规划执行、预设动作脚本、带时间戳动作块回放 | 自定义 MPC / RL / 阻抗外环直通位置/速度/力矩接口 | 手柄/SpaceMouse 遥操作、视觉伺服实时随动 |
| **超时与停止语义** | 支持 `cmd_timeout`（默认 `0.0` 禁用）及 Jazzy 默认拒收末点非零速 | 依赖底层硬件插件或外部看门狗处理断流 | 内置 `incoming_command_timeout`（默认 `0.1 s`），超时自动停发/清零 |
| **主要工程风险** | 未做时间参数化或 `goal_time` 过严易频繁 Abort | 上游若发阶跃值将直接冲击电机，**严禁未经限幅直连真机** | 需额外维护后台碰撞检查频率（`collision_check_rate`）与输入延迟 |

---

## 3. 核心工程配置与 Action 客户端模板 \{#config-files}

### 3.1 在 URDF 中声明 `<ros2_control>` 硬件接口 \{#urdf-ros2-control}

仿真与冒烟验证阶段先使用 `mock_components/GenericSystem`；接入真机时替换为自定义的 `SystemInterface` 插件名，并确保软限位不大于实机机械安全范围（此处展示 `joint_1` 完整声明，其余 `joint_2`–`joint_6` 按实机参数重复）：

```xml
<ros2_control name="ArmHardware" type="system">
  <hardware>
    <!-- Stage 1 smoke test: mock_components/GenericSystem; replace with real plugin for hardware -->
    <plugin>mock_components/GenericSystem</plugin>
    <!-- Example custom param passed to HardwareInfo::hardware_parameters -->
    <!-- <param name="can_interface">arm_can0</param> -->
  </hardware>
  <joint name="joint_1">
    <command_interface name="position">
      <param name="min">-3.00</param>
      <param name="max">3.00</param>
    </command_interface>
    <state_interface name="position">
      <!-- For mock/simulation only; real hardware must read actual encoder values in on_activate() -->
      <param name="initial_value">0.0</param>
    </state_interface>
    <state_interface name="velocity"/>
  </joint>
  <!-- Repeat for joint_2 ... joint_6 using datasheet limits shrunk by safety margin -->
</ros2_control>
```

### 3.2 `ros2_controllers.yaml`（含 ROS 2 Jazzy 默认值变更） \{#ros2-controllers-yaml}

:::warning[两项高频 Jazzy 陷阱]
1. **`allow_nonzero_velocity_at_trajectory_end`**：在 Humble 中默认为 `true`，但从 **ROS 2 Jazzy** 起默认值改为 **`false`**。如果轨迹末点速度向量含非零值，控制器会直接拒收并报错 *"Velocity of last trajectory point of joint ... is not zero"*。仅在确认需要连续衔接/流式轨迹时才显式改为 `true`。
2. **仅保留一份 `*_controllers.yaml`**：与 [第 10 讲 MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) 一致，MoveIt 配置包的 `config/` 目录下**只能存在一个 `*_controllers.yaml`**，否则启动时可能报 `Unable to guess which parameter file to load`。
:::

```yaml
controller_manager:
  ros__parameters:
    update_rate: 100  # Hz (tune to match bus budget and hardware capability)

    joint_state_broadcaster:
      type: joint_state_broadcaster/JointStateBroadcaster

    arm_controller:
      type: joint_trajectory_controller/JointTrajectoryController

    # Optional streaming controller (do NOT activate simultaneously with arm_controller on same joints)
    # forward_position_controller:
    #   type: forward_command_controller/ForwardCommandController

arm_controller:
  ros__parameters:
    joints:
      - joint_1
      - joint_2
      - joint_3
      - joint_4
      - joint_5
      - joint_6
    command_interfaces:
      - position
    state_interfaces:
      - position
      - velocity
    allow_partial_joints_goal: false
    # Jazzy default is false; reject nonzero final velocity unless blending/streaming explicitly needs it
    allow_nonzero_velocity_at_trajectory_end: false
    # Stale-command timeout after trajectory end (0.0 disables).
    # If enabled (> 0.0), it MUST be strictly greater than constraints.goal_time, or it is ignored with a warning.
    cmd_timeout: 0.0
    constraints:
      goal_time: 0.5                    # Grace window (s) around final trajectory timestamp
      stopped_velocity_tolerance: 0.01  # rad/s threshold to consider joints stopped
      joint_1: { goal: 0.02, trajectory: 0.10 }
      joint_2: { goal: 0.02, trajectory: 0.10 }
      joint_3: { goal: 0.02, trajectory: 0.10 }
      joint_4: { goal: 0.02, trajectory: 0.10 }
      joint_5: { goal: 0.02, trajectory: 0.10 }
      joint_6: { goal: 0.02, trajectory: 0.10 }

# forward_position_controller:
#   ros__parameters:
#     joints: [joint_1, joint_2, joint_3, joint_4, joint_5, joint_6]
#     interface_name: position
```

### 3.3 `MoveIt Servo` 参数骨架（Jazzy） \{#servo-config}

在 **ROS 2 Jazzy** 中，`moveit_servo` 已将旧版标量 `joint_limit_margin` 改为数组参数 **`joint_limit_margins`**（长度必须为 `1`，或严格等于规划组自由度数，否则启动校验会直接退出）。以下为最小参考骨架（注意参数命名空间需与 launch 文件中的 `servo_node` 名称对齐）：

```yaml
servo_node:
  ros__parameters:
    move_group_name: "arm"
    planning_frame: "base_link"
    ee_frame_name: "tool0"

    # Incoming teleop / servoing commands
    command_in_type: "unitless"   # "unitless" ([-1, 1] scaled below) or "speed_units" (m/s, rad/s)
    scale:
      linear: 0.25                # m/s when command_in_type == "unitless"
      rotational: 0.50            # rad/s when command_in_type == "unitless"
      joint: 0.10                 # rad/s scale for joint jog commands
    incoming_command_timeout: 0.1 # Discard commands older than 100 ms

    # Outgoing commands
    publish_period: 0.01          # 100 Hz nominal loop period (s)
    command_out_type: "trajectory_msgs/JointTrajectory"  # Or "std_msgs/Float64MultiArray"
    command_out_topic: "/arm_controller/joint_trajectory"

    # Safety margins & online collision checks
    # Jazzy uses a double_array: length 1 (uniform) or exact DoF count
    joint_limit_margins: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1]
    lower_singularity_threshold: 17.0
    hard_stop_singularity_threshold: 30.0
    check_collisions: true
    collision_check_rate: 10.0    # Hz (runs on a separate background check loop)
```

### 3.4 Python `FollowJointTrajectory` Action 客户端模板 \{#action-client}

不依赖 MoveIt 2、需要直接向 `/arm_controller/follow_joint_trajectory` 下发带时间戳轨迹时（如策略动作块经平滑器后执行），可使用如下 `rclpy` 模板。**注意**：单点直发不会进行避障检查，真机调试务必从邻近当前姿态的小位移低速点开始，并保证末点速度为零（与 `allow_nonzero_velocity_at_trajectory_end: false` 对齐）：

```python
import rclpy
from rclpy.action import ActionClient
from rclpy.node import Node
from builtin_interfaces.msg import Duration
from control_msgs.action import FollowJointTrajectory
from trajectory_msgs.msg import JointTrajectoryPoint


class ArmTrajectoryClient(Node):
    def __init__(self) -> None:
        super().__init__("arm_trajectory_client")
        self._client = ActionClient(
            self,
            FollowJointTrajectory,
            "/arm_controller/follow_joint_trajectory",
        )

    def send_goal(self, positions: list[float], duration_sec: float = 3.0) -> bool:
        if not self._client.wait_for_server(timeout_sec=5.0):
            self.get_logger().error("FollowJointTrajectory server unavailable.")
            return False

        goal = FollowJointTrajectory.Goal()
        goal.trajectory.joint_names = [
            "joint_1", "joint_2", "joint_3", "joint_4", "joint_5", "joint_6"
        ]

        # Single-waypoint illustrative goal; use MoveIt 2 or a jerk-limited sampler for real moves
        pt = JointTrajectoryPoint()
        pt.positions = positions
        pt.velocities = [0.0] * len(goal.trajectory.joint_names)
        sec = int(duration_sec)
        nsec = int((duration_sec - sec) * 1e9)
        pt.time_from_start = Duration(sec=sec, nanosec=nsec)
        goal.trajectory.points = [pt]

        future = self._client.send_goal_async(goal)
        rclpy.spin_until_future_complete(self, future)
        goal_handle = future.result()
        if goal_handle is None or not goal_handle.accepted:
            self.get_logger().error("Trajectory goal rejected.")
            return False

        result_future = goal_handle.get_result_async()
        rclpy.spin_until_future_complete(self, result_future)
        result = result_future.result()
        if result is None:
            self.get_logger().error("No trajectory result received.")
            return False
        self.get_logger().info(f"Execution finished with error_code={result.result.error_code}")
        return result.result.error_code == FollowJointTrajectory.Result.SUCCESSFUL
```

---

## 4. URDF、SRDF 与自碰撞矩阵（ACM） \{#urdf-srdf-acm}

### 4.1 `<visual>` 与 `<collision>` 碰撞几何简化原则 \{#collision-geometry}

在 [第 9 讲 URDF 机器人建模](/docs/foundations/robotics-and-ros2/urdf_and_rsp) 的基础上，走向真机规划时务必分离外观与碰撞模型：

- **`<visual>`**：可使用细粒度 CAD 网格（STL/DAE），仅用于 RViz2 直观显示；
- **`<collision>`**：优先采用**基本几何体（`box` / `cylinder` / `sphere`）或保守包络的低面数凸包**，并将外露线缆护套、腕部相机支架、气动快插接头等凸起一并包络在内（略大于实机尺寸作为安全膨胀）。原因在于碰撞检测开销随三角面片数急剧上升，而带凹腔的非凸网格既拖慢规划，也更容易在边缘穿透时漏检。

### 4.2 SRDF 规划组、运动链与 Jazzy Setup Assistant 踩坑衔接 \{#srdf-groups-chains}

SRDF 定义规划语义（规划组 `group`、运动链 `chain`、命名姿态 `group_state` 与自碰撞禁用对 `disable_collisions`）。使用 **MoveIt Setup Assistant（ROS 2 Jazzy）** 生成配置包时，务必同步核对 [第 10 讲 MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) 已验证的 6 处高频踩坑项：

1. **规划组须同时添加 `Joints` 与 `Chain`**：当末端通过 `fixed` 关节连接时，只加 `Chain` 会触发 `Group 'arm' must have at least one valid joint`；
2. **无独立夹爪组的单臂跳过 `End Effectors` 步骤**：误填会报 `Group 'arm' cannot be its own parent`；
3. **`Author Information` 必填邮箱**：留空会导致 `package.xml` 构建报 `Maintainers must have an email address`；
4. **`Configuration Package Save Path` 须填绝对路径**：不要使用 `~` 或环境变量展开符；
5. **`kinematics.yaml` 超时调大**：默认 KDL 超时 `0.005 s` 过短，建议上调至 `0.1 s`；
6. **`joint_limits.yaml` 手工补全类型与加速度**：Jazzy Setup Assistant 生成的速度限值常为整数且缺少加速度限制，启动时会报 `expected [double] got [integer]` 及 `No acceleration limit was defined`。

### 4.3 ACM 四类禁用原因与过度禁用风险 \{#acm-reasons}

MoveIt Setup Assistant 自动生成的 `.srdf` 会包含如下自碰撞矩阵（ACM）禁用条目：

```xml
<disable_collisions link1="base_link" link2="shoulder_link" reason="Adjacent"/>
<disable_collisions link1="link_a" link2="link_b" reason="Default"/>
<disable_collisions link1="link_c" link2="link_d" reason="Never"/>
<disable_collisions link1="link_e" link2="link_f" reason="Always"/>
```

| `reason` 属性值 | 生成依据 | 工程审计要点与隐患 |
| :--- | :--- | :--- |
| **`Adjacent`** | 两个 link 由同一个关节直接相连（父子关系） | 最合理，关节铰接处通常必然接触；但仍须检查实际运动行程中是否与支架干涉 |
| **`Default`** | 在默认零位/参考姿态下两 link 已经发生接触或重叠 | **警惕建模错误**：有时是安装外参或关节零位写反导致的假重叠，不可盲目保留 |
| **`Never`** | 有限次随机采样姿态下**未观测到**二者碰撞 | **非数学证明**！一旦加装新夹爪、腕部相机、工具法兰或扩大关节限位，必须重新采样生成并人工复核 |
| **`Always`** | 大多数随机采样姿态下（如常规采样阈值 `>95%`）两 link 持续重叠 | 通常说明两个非相邻构件被结构包裹或 CAD 碰撞体过肥，必须确认不会掩盖真实可分离杆件的撞机 |

:::warning[过度禁用 ACM 的典型后果]
每多一条不该存在的 `disable_collisions`，规划器就多盲区一次——**加装末端工具或改变相机支架后直接沿用旧 `.srdf`，MoveIt 2 会认为新硬件不存在并规划出直接穿模/撞机的路径**。真机上线前，应在 RViz2 中人工抽查每一条非 `Adjacent` 的禁用条目。
:::

---

## 5. 轨迹时间参数化与加加速度平滑 \{#time-parameterization}

### 5.1 速度/加速度/加加速度约束与五次多项式直觉 \{#jerk-constraints}

OMPL 等采样规划器只产出**几何路径**（一系列关节空间离散点 $\{q_k\}$），不包含时间戳、速度与加速度。正如 [轨迹跟踪](/docs/foundations/controllers/trajectory-tracking) 所述，若控制器只收到位置点而没有平滑的时间与速度剖面，只能“硬追点”，容易激发抖动甚至过流。

为了保护减速器、结构刚体与末端负载，合格轨迹应同时满足速度、加速度与**加加速度**（Jerk，加速度的时间导数）约束：

$$
\begin{equation}\label{eq:ros2-arm-kinematic-limits}
\left|\dot{q}_j(t)\right| \le v_{j,\max}, \qquad
\left|\ddot{q}_j(t)\right| \le a_{j,\max}, \qquad
\left|\dddot{q}_j(t)\right| \le j_{j,\max}, \qquad
\forall j \in \{1,\dots,n\}
\end{equation}
$$

其中 $n$ 为规划组自由度；对旋转关节，$\dot{q}_j$、$\ddot{q}_j$、$\dddot{q}_j$ 分别表示关节角速度（`rad/s`）、角加速度（`rad/s²`）与角加加速度（`rad/s³`）；对移动关节则对应线量（`m/s`、`m/s²`、`m/s³`）；$v_{j,\max}$、$a_{j,\max}$、$j_{j,\max}$ 为该关节允许的工程上限。在刚体动力学中，加速度跳变直接对应驱动力矩阶跃，会激发谐波减速器与连杆的弹性共振并导致末端夹持物打滑。

建立连续加速度的经典直觉是**五次多项式插值**。设单段运动时长为 $T = t_f - t_0$，归一化时间 $\tau = (t - t_0)/T \in [0, 1]$，若要求起止位置为 $q_0, q_f$ 且起止速度与加速度均为零（$\dot{q}(0)=\dot{q}(1)=0$、$\ddot{q}(0)=\ddot{q}(1)=0$），则满足全部 6 个边界条件的唯一五次多项式为：

$$
\begin{equation}\label{eq:ros2-arm-quintic}
q(\tau) = q_0 + (q_f - q_0)\left(10\tau^3 - 15\tau^4 + 6\tau^5\right), \qquad \tau = \frac{t - t_0}{T} \in [0, 1]
\end{equation}
$$

与三次多项式相比，式 $\eqref{eq:ros2-arm-quintic}$ 消除了起止点处的加速度跳变（其一阶与二阶导数在 $\tau=0,1$ 处均为 $0$，三阶导数全局有界），从而使启动和刹停都更加柔和。在多航点复杂路径上，工业工程通常结合**时间最优参数化**（TOTG）与**加加速度受限平滑**（Ruckig）来兼顾效率与平顺性。

### 5.2 TOTG vs Ruckig 与 MoveIt 2 Jazzy `response_adapters` 顺序 \{#totg-vs-ruckig}

| 对比维度 | TOTG（`AddTimeOptimalParameterization`） | Ruckig（`AddRuckigTrajectorySmoothing`） |
| :--- | :--- | :--- |
| **强制约束（对应式 $\eqref{eq:ros2-arm-kinematic-limits}$）** | 速度 $v_{j,\max}$、加速度 $a_{j,\max}$ | 速度 $v_{j,\max}$、加速度 $a_{j,\max}$、**加加速度 $j_{j,\max}$** |
| **加速度连续性** | 加速度存在分段阶跃（理论 Jerk 无穷大） | **连续加速度、有界 Jerk**，显著降低启停与拐点冲击 |
| **依赖参数** | `has_velocity_limits`、`has_acceleration_limits` | 需额外配置 `has_jerk_limits` 与 `max_jerk` |
| **流水线角色** | 对几何路径生成时间最优基准剖面 | 对已时间参数化的轨迹执行二次 Jerk 平滑 |
| **避障复核要求** | 按路径容差近似跟踪原路径 | 平滑可能微调轨迹包络，**其后应保留 `ValidateSolution`** |

在 **ROS 2 Jazzy** 重构后的 MoveIt 2 规划流水线中，时间参数化与平滑属于 **`response_adapters`**（插件命名空间为 `default_planning_response_adapters/...`，切勿混用旧版 Humble 的 `default_planner_request_adapters/...`）。同时启用两者时，**必须先运行 `AddTimeOptimalParameterization`，再运行 `AddRuckigTrajectorySmoothing`，随后执行 `ValidateSolution` 复核碰撞与限位**：

```yaml
# config/ompl_planning.yaml (ROS 2 Jazzy planning pipeline excerpt)
ompl:
  planning_plugin: ompl_interface/OMPLPlanner
  request_adapters:
    - default_planning_request_adapters/ResolveConstraintFrames
    - default_planning_request_adapters/ValidateWorkspaceBounds
    - default_planning_request_adapters/CheckStartStateBounds
    - default_planning_request_adapters/CheckStartStateCollision
  response_adapters:
    - default_planning_response_adapters/AddTimeOptimalParameterization
    - default_planning_response_adapters/AddRuckigTrajectorySmoothing
    - default_planning_response_adapters/ValidateSolution
    - default_planning_response_adapters/DisplayMotionPath
```

对应的 `config/joint_limits.yaml` 模板（注意所有数值必须写成**浮点字面量**；以下仅作语法示例，真机请以电机/本体手册值为上限并乘以降额系数）：

```yaml
# config/joint_limits.yaml (illustrative floating-point template; derate per datasheet)
joint_limits:
  joint_1:
    has_velocity_limits: true
    max_velocity: 1.0          # rad/s (double, not integer!)
    has_acceleration_limits: true
    max_acceleration: 2.0      # rad/s^2
    has_jerk_limits: true
    max_jerk: 10.0             # rad/s^3 (required for Ruckig; omitting falls back to a very large default)
```

---

## 6. 实时性、SocketCAN 与抖动排查 \{#rt-can-jitter}

### 6.1 控制周期延迟预算与总线占有率估算 \{#latency-budget}

对于周期为 $T_{\text{cycle}} = 1 / f_c$ 的机械臂闭环（例如 $100\text{ Hz}$ 对应 $10\text{ ms}$，$500\text{ Hz}$ 对应 $2\text{ ms}$），各阶段耗时与余量必须满足：

$$
\begin{equation}\label{eq:ros2-arm-cycle-budget}
T_{\text{cycle}} \ge T_{\text{wake}} + T_{\text{read}} + T_{\text{update}} + T_{\text{write}} + T_{\text{bus}} + T_{\text{margin}}
\end{equation}
$$

其中 $T_{\text{wake}}$ 为操作系统调度唤醒抖动，$T_{\text{read}}$、$T_{\text{update}}$、$T_{\text{write}}$ 分别为 `ros2_control` 三阶段耗时，$T_{\text{bus}}$ 为物理总线传输与驱动器应答延迟，$T_{\text{margin}}$ 为应对突发负载的安全余量（跨平台端到端策略延迟的通用打点框架可对照 [Sim2Real 工程部署指南 §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)）。

总线带宽必须提前算清。引用 [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu#bus-comparison) 的经典 CAN 2.0A（`1 Mbps`，单帧含填充位约 `130 bit`）估算公式：若一条总线上挂 `3` 个关节、每关节一问一答（`2` 帧），控制频率 `500 Hz`，总线占有率为 **`39%`**（仍低于 `50%–60%` 工程建议上限）。但若把 `6` 轴机械臂全部串在**同一条**经典 CAN `1 Mbps` 总线上跑 `500 Hz`，按同一公式估算占有率将升至约 **`78%`**，容易在仲裁与重传时触发丢帧与抖动——此时应拆分为多条独立 CAN 总线、改用 **CAN-FD** 或升级为 **EtherCAT**。

### 6.2 `PREEMPT_RT`、`SCHED_FIFO` 与 `cyclictest` 诊断 \{#preempt-rt-cyclictest}

是否必须上 `PREEMPT_RT` 取决于**谁在闭环**：若上位机仅以 `30–100 Hz` 下发位置/轨迹点、底层驱动板自身运行 `kHz` 级位置/电流环，标准 Ubuntu 内核配合轻量调优往往已够用；若上位机直接以 `500–1000 Hz` 闭环力矩/阻抗控制，通常需要 **`PREEMPT_RT` 实时内核**、`SCHED_FIFO` 调度策略、`mlockall()` 锁页内存与 CPU 核绑定隔离。

核查实时环境与基础唤醒抖动的常用命令（来自 Linux `rt-tests` 官方工具集）：

```bash
# 1. Check whether the running kernel exposes PREEMPT_RT
uname -v
cat /sys/kernel/realtime  # prints 1 on a PREEMPT_RT kernel

# 2. Check current shell real-time scheduling limit (requires /etc/security/limits.conf setup)
ulimit -r

# 3. Measure timer wakeup latency (run under realistic CPU/GPU load, stop with Ctrl+C)
# -t: one thread per CPU core | -p99: SCHED_FIFO priority 99 | -m: mlockall | -i200: 200 us interval
sudo cyclictest -t -p99 -m -i200
```

建议将实测数据记录于下表（**待真机实验室填写，严禁估算代填**）：

| 测量项 | 测试负载条件 | 目标参考准则 | 实测 Avg | 实测 Max | 备注 / 异常现象 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `cyclictest` 唤醒延迟（µs） | 空载 / 满载并发 | Max 远低于式 $\eqref{eq:ros2-arm-cycle-budget}$ 中的 $T_{\text{margin}}$ | `____` | `____` | `____` |
| `read + update + write` 耗时（µs） | `update_rate = ____ Hz` | Max 稳定小于 $T_{\text{cycle}}$ 且留余量 | `____` | `____` | `____` |
| CAN 错误帧 / 丢包计数 | 持续运行 `____ min` | `dropped = 0`、`bus-off = 0` | `____` | `____` | `____` |

### 6.3 SocketCAN 物理层与驱动排查表 \{#socketcan-checklist}

物理层配置细节与抓包命令同步见 [CAN 与 MCU 通信 §4–5](/docs/foundations/communication/can-mcu#troubleshooting)，机械臂真机上线前逐项核对：

| 检查项 | 推荐配置 / 排查命令 | 典型失效现象 |
| :--- | :--- | :--- |
| **发送队列深度** | `sudo ip link set can0 txqueuelen 1000` | Linux 默认仅 `10` 帧，多关节突发同帧发送时静默丢帧 |
| **BUS-OFF 自动恢复** | `sudo ip link set can0 type can bitrate 1000000 restart-ms 100` | 瞬态干扰触发 `BUS-OFF` 后接口永久挂死直至手动重启 |
| **USB 串口聚合延迟** | `latency_timer` 设为 `1`（`/sys/bus/usb-serial/devices/ttyUSB0/latency_timer`） | FTDI 默认 `16 ms` 聚合缓冲引发阶梯状周期抖动 |
| **设备号漂移** | 使用 `udev` 规则按 `ATTRS{serial}` 绑定固定别名（如 `/dev/arm_left`） | 重启或插拔后 `can0`/`can1` 或 `ttyUSB0`/`ttyUSB1` 互换 |
| **终端电阻** | 断电测量 `CAN_H`–`CAN_L` 阻值应为 **`60 Ω`**（两端各 `120 Ω` 并联） | 缺电阻或错配电阻引发大量错误帧与 `BUS-OFF` |
| **走线与接地** | 屏蔽双绞线远离三相动力线，通信地单点共地，必要时加磁耦隔离 | 单关节正常，多关节同时发力时通信随机掉线 |

---

## 7. 三层真机安全限位与分级上电验收 \{#hardware-safety-checklist}

### 7.1 三层纵深限位防线 \{#three-layer-limits}

永远不要把安全寄托在单一软件参数上。标准机械臂系统应构建**规划 → 控制/驱动 → 电气/机械**三层独立防线：

| 防线层级 | 核心保护机制 | 典型配置位置 | 能防住什么 / 防不住什么 |
| :--- | :--- | :--- | :--- |
| **第一层：规划层** | 速度/加速度/加加速度降额、Servo `joint_limit_margins`、Planning Scene 虚拟安全墙（桌面/支架/相机禁入区） | `joint_limits.yaml`、`servo_parameters.yaml`、SRDF / Scene | 提前规避奇异点、自碰撞与规划超速；**防不住控制器崩溃或总线异常** |
| **第二层：控制与驱动层** | `<ros2_control>` 软件位置边界、控制器 `constraints`/`cmd_timeout`、硬件插件 `std::isfinite()` 与变化率钳位、MCU 看门狗与电流/力矩/过温限幅 | URDF、`ros2_controllers.yaml`、C++ `write()`、驱动器固件 | 拦截 `NaN`/异常阶跃与上位机断流；**防不住主电源故障或抱闸失效** |
| **第三层：电气与机械层** | 物理急停按钮（E-Stop）、**STO**（安全转矩关断）硬回路、过流保险、机械硬止点与缓冲块、**断电机械抱闸** | 独立于 Linux/ROS 的硬件安全电路与关节模组 | 最终物理兜底；必须在软件启动前独立验证有效 |

### 7.2 物理急停、STO 与重负载防坠落警示 \{#estop-brake-warning}

:::danger[纯阻尼卸力不能替代机械抱闸！]
轻量化准直驱四足或超轻桌面臂在失联超时后常采用软件纯阻尼卸力（$K_p=0, K_d=d_{\text{safe}}$）缓慢落位（见 [CAN 与 MCU 通信 §2](/docs/foundations/communication/can-mcu#layered-architecture)）。但对于**中大负载机械臂或承受持续重力矩的俯仰/升降关节**：

- 急停切断供电或触发 **STO** 时，电机驱动桥失去输出转矩，**纯软件阻尼在断电/STO 状态下完全失效**；
- 若未配备**断电弹簧压紧型电磁抱闸（Fail-safe Mechanical Brake）**，机械臂与末端夹具/负载会在重力下自由坠落，造成人员砸伤或机构毁损；
- 执行急停测试前，必须清空臂展与下方坠落包络，并核实驱动器的 **STO—抱闸联动时序**符合厂商手册要求。
- 协作力/速/功率包络、IEC 61800-5-2 **STO / SS1** 双通道原理与典型故障树（FTA）详见 [物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees#brake-drop-warning)。
:::

### 7.3 四阶段分级上电验收清单 \{#staged-power-on}

建议打印或在每次硬件改动（换夹爪、调相机、改 URDF/驱动）后逐阶段重新签核：

| 阶段 | 操作内容 | 放行判据 | 实测 / 签核 |
| :--- | :--- | :--- | :---: |
| **阶段 0：无电静态核查** | 检查紧固件与线束防缠绕、断电测 `CAN_H`–`CAN_L` `60 Ω`、确认急停/STO 与抱闸外观接线、核对 `udev` 别名及单份 `*_controllers.yaml` | 无机械干涉、物理链路与配置文件无歧义 | `[ ] ____` |
| **阶段 1：Mock / 仿真干跑** | 使用 `mock_components/GenericSystem` 或仿真桥启动 `MoveIt 2` + `ros2_control`；验证 RViz2 轨迹、关节名映射、ACM 非 `Adjacent` 项与虚拟墙 | 规划执行正常、无散架/穿模、日志无未解释错误 | `[ ] ____` |
| **阶段 2：限幅低速净空单关节** | 清空工作区、手握硬件急停；低限流与低速倍率（如先设缩放 `0.1`）使能；逐关节做小幅点动验证右手定则极性与编码器符号、`on_activate` 无跳变、急停与抱闸响应 | 无反号、无激活猛跳、急停可立即受控停机并锁闸 | `[ ] ____` |
| **阶段 3：多关节协同与断连验收** | 低速验证 `home → ready` 多关节协同；检查跟踪误差与限位裕度；模拟上位机断流验证 `cmd_timeout` / `incoming_command_timeout` / 底层看门狗 | 异常断流后按预期安全停机，误差与总线计数器稳定 | `[ ] ____` |

---

## 8. 常见工程故障与排查表 \{#debugging}

| 问题现象 | 优先排查命令 / 位置 | 高频根因与处置 |
| :--- | :--- | :--- |
| MoveIt 2 规划成功但机械臂不动 | `ros2 control list_controllers` | `arm_controller` 未处于 `active`，或 `moveit_controllers.yaml` 中的 Action 名与实际控制器不一致 |
| `Invalid Trajectory: start point deviates` | `ros2 topic echo /joint_states --once` | 轨迹第 0 点与当前真实关节角偏差超限，或驱动反馈延迟/单位不一致 |
| `Velocity of last trajectory point of joint ... is not zero` | 检查 `ros2_controllers.yaml` 与轨迹末点 | **Jazzy 默认 `allow_nonzero_velocity_at_trajectory_end: false`**；补零速末点，或仅在流式衔接场景显式设 `true` |
| `Unable to guess which parameter file to load` | 检查 MoveIt 配置包 `config/` 目录 | 存在多份 `*_controllers.yaml`（参见 [第 10 讲 §10.5.2](/docs/foundations/robotics-and-ros2/moveit2_basics)），仅保留唯一控制器配置 |
| `parameter 'joint_limits.*.max_velocity' has invalid type` 或缺加速度/加加速度 | 检查 `config/joint_limits.yaml` | 整数未写成浮点（如 `1` 应写 `1.0`），或缺少 `has_acceleration_limits` / `has_jerk_limits` |
| 报错 `Execution failed! No active controllers configured for group 'arm'` 但机械臂已动 | `ros2 control list_controllers` + 核对实际运动 | [第 10 讲 §10.7.6](/docs/foundations/robotics-and-ros2/moveit2_basics) 记录的 Jazzy `moveit_cpp` 已知日志问题；**务必先确认控制器确已激活且轨迹正确执行**，切勿在真机上盲目忽略 |
| TF 外推报错（`extrapolation into the past/future`）或 Action 异常超时 | `ros2 param get <node> use_sim_time` | `use_sim_time` 错配（真机须全部为 `false`，仿真须全部为 `true` 且 `/clock` 持续发布） |
| `moveit_servo` 启动参数校验失败退出 | 检查 `servo_parameters.yaml` | Jazzy 将 `joint_limit_margin` 改为数组 **`joint_limit_margins`**，须为长度 `1` 或严格等于自由度数 |
| RViz 模型散架或坐标系错位 | `ros2 run tf2_tools view_frames` | `joint_state_broadcaster` 未发布、关节名拼写不匹配或缺少静态外参发布 |
| 机械臂抖动、异响或接近限位冲击 | 检查 `update_rate`、`response_adapters` 与总线统计 | 缺时间参数化/Ruckig 平滑、`latency_timer=16`、URDF 限位大于实机限位或控制增益过高 |

---

## 9. 配套课程、关联文档与验证边界 \{#hands-on}

- **ROS 2 与 MoveIt 2 完整课程**：[ROS 2 工程基础与 MoveIt 2 课程导览](/docs/foundations/robotics-and-ros2/intro)、[第 9 讲 URDF 建模](/docs/foundations/robotics-and-ros2/urdf_and_rsp)、[第 10 讲 MoveIt 2 基础](/docs/foundations/robotics-and-ros2/moveit2_basics) 与 [第 11 讲 MoveIt 2 仿真项目实战](/docs/foundations/robotics-and-ros2/moveit2_project)。
- **底层总线与实时通信**：[物理安全工程与故障树分析](/docs/foundations/hardware/physical-safety-and-fault-trees)（协作安全包络、STO/SS1、FTA 故障树与跨平台签核表） · [CAN 与 MCU 通信](/docs/foundations/communication/can-mcu)（带宽计算、SocketCAN 抓包、MIT 协议与硬件排障）。
- **低成本真机接线入门**：[SO-101 + LeRobot 真机教程](/docs/practices/robot-arm/data-collection/so101-lerobot-real)（串口识别、低风险点动与动作链路跑通）。
- **控制理论与跨平台安全迁移**：[轨迹跟踪](/docs/foundations/controllers/trajectory-tracking)、[阻抗与力控](/docs/foundations/controllers/impedance-force-control)、[最优控制与规划工程栈（Pinocchio / Crocoddyl / cuRobo）](/docs/foundations/controllers/optimal-control-and-motion-gen-stack)（含 GPU 并行无碰撞运动生成 vs MoveIt 2 选型矩阵与时间基准对齐）与 [Sim2Real 工程部署指南](/docs/practices/quadruped/sim2real-guide/placeholder)。

:::note[本章验证边界（交付说明）]
本章代码骨架（C++ `SystemInterface`、Python `FollowJointTrajectory` 客户端）、YAML 配置（`ros2_controllers.yaml`、`servo_parameters.yaml`、`ompl_planning.yaml`、`joint_limits.yaml`）以及诊断命令均按 ROS 2 Jazzy、MoveIt 2 与 Linux `rt-tests` 官方语义核对编写，**未在本机连接真实机械臂、USB-CAN 设备或 `PREEMPT_RT` 内核执行编译与实测**。文档站构建检查仅验证页面渲染、链接、锚点与公式引用，上线实体机械臂前务必完成第 7 节四阶段分级上电验收并填入第 6 节实测延迟记录。
:::
