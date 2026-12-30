---
title: "建图与自主导航实战（SLAM + Nav2）"
sidebar_position: 2
displayed_sidebar: practicesMobileManipulationSidebar
description: "基于 ROS 2 Jazzy + SLAM Toolbox + Nav2 的自主导航工程指南：REP-105 坐标树与时间同步、SLAM 建图与 posegraph 序列化、AMCL KLD 定位、Costmap 2D 插件与指数膨胀数学、Nav2 全局/局部规划器（NavFn / Smac / RPP / DWB / MPPI）、BehaviorTree.CPP 行为树调度与高频排错。"
---

# 建图与自主导航实战（SLAM + Nav2）

让移动机器人安全、稳定、可重复地从 A 点抵达 B 点，是视觉语言导航（VLN）与移动操作（Mobile Manipulation）的几何底座。一旦底层定位漂移、时间戳错位、代价地图残影堆积或恢复动作误碰环境，再强的上层大模型或抓取策略都会在抵达目标前失效。

本指南以 **ROS 2（Jazzy 语法约定）+ SLAM Toolbox + Nav2** 为工程主线，拆解自主导航的数据流、坐标树与时间同步、建图/定位闭环、Costmap 2D 插件与膨胀代价数学、全局与局部规划器选型及 YAML 调参陷阱、默认行为树（BehaviorTree.CPP）调度与高频排错方法。

> **ROS 2 Jazzy 插件命名提示**：从 ROS 2 Jazzy 起，Nav2 参数文件中的插件名统一使用双冒号命名空间（例如 `nav2_smac_planner::SmacPlannerHybrid`），而非旧版（Iron 及更早）的斜杠写法（`nav2_smac_planner/SmacPlannerHybrid`）。跨版本迁移 YAML 时务必优先核对插件分隔符与参数重命名。

---

## 1. 自主导航标准数据流与坐标树 \{#nav2-pipeline}

自主导航并非单一算法，而是一组以 **`tf2` 坐标树 + 双层代价地图 + 异步行为树** 串联的闭环服务器网络。典型运行时数据流如下：

```mermaid
flowchart LR
    subgraph SENS["传感与状态估计"]
        S["传感器<br/>LiDAR / 深度相机 / IMU / 轮速编码器"]
        EKF["里程计 / EKF 融合<br/>robot_localization<br/>发布 odom → base_link 与 /odom"]
        LOC["定位 / 建图<br/>SLAM Toolbox 或 AMCL<br/>发布 map → odom"]
    end

    subgraph MAP["代价地图层（Costmap 2D）"]
        GCM["Global Costmap<br/>map 系 · 静态地图 + 障碍 + 膨胀"]
        LCM["Local Costmap<br/>odom 系 · 滚动窗口 + 障碍/体素 + 膨胀"]
    end

    subgraph NAV["Nav2 规划与调度核心"]
        BT["BT Navigator<br/>BehaviorTree.CPP<br/>周期重规划与分级恢复"]
        PS["Planner Server<br/>NavFn / SmacPlannerHybrid"]
        CS["Controller Server<br/>RPP / DWB / MPPI"]
    end

    subgraph POST["速度后处理与安全护栏"]
        VS["Velocity Smoother<br/>速度/加速度包络裁剪"]
        CM["Collision Monitor<br/>近场安全多边形/点云拦截"]
        BASE["底盘 / 腿足底层运控"]
    end

    S --> EKF
    S --> LOC
    S --> GCM
    S --> LCM
    EKF -->|"odom → base_link"| LOC
    EKF -->|"odom → base_link"| LCM
    LOC -->|"map → odom"| GCM
    GCM --> PS
    LCM --> CS
    BT -->|"ComputePathToPose"| PS
    PS -->|"全局 Path"| BT
    BT -->|"FollowPath"| CS
    CS -->|"cmd_vel_nav"| VS
    VS -->|"cmd_vel_smoothed"| CM
    CM -->|"cmd_vel"| BASE
    EKF -.->|"状态反馈"| CS
    CM -.->|"碰撞预警/停步"| BT
```

### 1.1 REP-105 单父坐标树与异频时间同步 \{#rep105-tf2}

ROS 2 导航严格遵循 **REP-105** 坐标系约定（基础概念见 [tf2 坐标变换管理](/docs/foundations/robotics-and-ros2/tf2)）。理解两类动态变换的分工，是排查“漂移、重影、跳变”问题的首要前提：

| 变换边 | 典型发布者 | 连续性与漂移特性 | 在导航栈中的职责 |
| :--- | :--- | :--- | :--- |
| **`odom → base_link`** | 轮式/足端里程计或 `robot_localization` EKF（融合 IMU） | **局部连续平滑，但长期必然累积漂移** | 支撑 Local Costmap 滚动窗口与局部控制器高速闭环跟踪，避免定位修正跳变打断速度指令 |
| **`map → odom`** | SLAM Toolbox（建图/定位模式）或 AMCL | **消除全局累积漂移，但允许离散小幅跳变** | 把全局静态地图、航点目标与 Global Costmap 锚定到真实物理空间 |
| **`base_link → <sensor>`** | `robot_state_publisher`（URDF）或静态广播 | 刚体固定外参（若有机械臂则延伸出 `arm_base → ... → end_effector`） | 将激光扫描、深度点云、IMU 观测精确映射至本体与地图系 |

**`tf2` 单父树硬约束**：在 `tf2` 中每个子坐标系**只能有一个父节点**。常见工程事故包括：
1. **双广播者抢写 `map → odom`**：同时启动 `slam_toolbox` 与 `amcl`（或同时运行两个里程计融合节点发布 `odom → base_link`），会导致 RViz 中激光与机器人模型剧烈撕裂跳闪；
2. **多支路外参方向写反**：如把 `base_link → lidar_link` 的旋转或符号取反（详见 [相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection)），在远处墙角会被放大为显著重影（偏航外参误差 $\delta$ 在距离 $d$ 处造成约 $d\tan\delta$ 的横向偏移）。

**异频时间戳与 `transform_tolerance` 风险**：激光雷达、深度相机、IMU 与里程计各自按不同频率采样并通过 DDS 异步到达（见 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation)）。所有消息均依赖 `header.stamp` 在 `tf2` 缓冲区中插值查询对应时刻的位姿变换：
- **时钟源不一致**：仿真中遗漏统一 `use_sim_time: true` 或多机真机未启用 NTP/PTP 对时，会直接触发 `Extrapolation into the future/past` 报错，导致点云被丢弃或控制器暂停；
- **`transform_tolerance` 过小**（Nav2 Costmap 默认 `0.3` s）：在 CPU 短时抖动或网络丢包时频繁报 TF 超时、停步重试；
- **`transform_tolerance` 过大**：表面上消除了告警，实则会把**过时位姿**静默用于新到的激光扫描——在原地快速转向（角速度 $\omega$）时，即使短暂滞后 $\Delta t$，也会把距离 $d$ 处的墙体甩偏约 $d\,\omega\,\Delta t$，在 Costmap 中抹出弧形“鬼墙”。

> **工程准则**：先保证时间源单调一致、`odom` 与外参标定正确，再决定是否适度放宽 `transform_tolerance`；**绝不要靠把容忍度拉大来掩盖真正的时钟延迟或进程卡顿**。

---

## 2. SLAM 建图与 AMCL 定位闭环 \{#slam-localization}

导航上线前必须明确部署策略：**建图期**需要同时建图并修正漂移（SLAM），**常态运行期**则二选一——使用 `map_server` + **AMCL**（基于静态栅格地图），或使用 **SLAM Toolbox 定位模式**（基于序列化位姿图）。两条路径**均发布 `map → odom`，严禁并行开启**。

### 2.1 在线建图与位姿图序列化（SLAM Toolbox） \{#slam-toolbox}

**SLAM Toolbox** 是 ROS 2 社区最常用的 2D 激光 SLAM 方案，内部采用清晰的前后端分工：
- **前端（扫描匹配 Scan Matching）**：以 `odom` 变换作为初值，在相邻关键帧激光扫描之间执行相关性/优化扫描匹配，估计相对位姿并抑制短期轮速打滑误差；
- **后端（位姿图优化与回环检测 Pose Graph Optimization & Loop Closure）**：将关键帧位姿存为节点、帧间匹配与里程计约束存为边；当机器人绕行回到已探索区域时搜索回环候选，一旦验证通过便触发全局非线性优化，一次性消化累计的位移与航向漂移。

**极易踩坑的文件格式边界（`.pgm/.yaml` vs `.posegraph/.data`）**：

| 输出方式 | 生成文件 | 是否保留位姿图 | 适用场景 | 限制 |
| :--- | :--- | :--- | :--- | :--- |
| **`save_map` / `map_saver_cli`** | `<name>.pgm` + `<name>.yaml` | **否（有损导出）** | 供 `nav2_map_server` + `AMCL` 读取的静态栅格地图 | 丢失所有历史扫描与图拓扑，**无法用于续建图或 `slam_toolbox` 定位模式** |
| **`/slam_toolbox/serialize_map`** | `<name>.posegraph` + `<name>.data` | **是（无损序列化）** | 续建图、地图融合，或 `slam_toolbox` 的 `mode: localization`（弹性滑动窗口位姿图定位） | 必须省略扩展名传入 `map_file_name`；体积随建图面积与关键帧数增长 |

**建图实操要点与典型退化失效模式**：
1. **放慢角速度、保证闭环覆盖**：建图阶段刻意降低转向角速度与最高线速度，并在绕完每个房间后回到起点触发至少一次明显回环，减少扫描运动畸变与累积倾角；
2. **退化长走廊（几何欠约束）**：纯 2D 激光面对两侧平行光滑、缺乏门柱/凸起特征的长直走廊时，沿走廊纵轴方向的可观性退化，前端扫描匹配容易出现“滑移压缩”（走廊变短或变长），需依靠更可靠的轮式/IMU 里程计或补充视觉/反光柱特征；
3. **玻璃幕墙、镜面与反光地面**：激光束穿透透明玻璃打到室外物体，或经镜面反射形成虚像墙体，都会污染栅格地图——需在后期清理静态图或叠加深度/超声等互补传感器，并在运行期结合局部障碍层实时防御；
4. **密集动态行人**：建图期间的临时行人、移动推车若被写入静态图，后续会导致全局规划永久绕路，应在低干扰时段建图或配合人工清理 `.pgm` 与 `localization` 窗口管理。

### 2.2 已知地图自适应定位（AMCL） \{#amcl}

**自适应蒙特卡洛定位（AMCL）** 用带权粒子集合近似机器人在已知 `map` 下的位姿后验分布 $p(x_t, y_t, \theta_t \mid z_{1:t}, u_{1:t}, m)$，循环执行“运动模型采样预测 → 激光观测似然加权 → 重采样”。

- **KLD 自适应粒子采样**：基于 Kullback-Leibler 距离（KLD）统计当前粒子落入状态空间网格箱的覆盖度——当位姿不确定（如刚启动或大范围重定位）时动态扩展粒子数逼近 `max_particles`（Nav2 默认 `2000`），收敛后收缩至 `min_particles`（默认 `500`）以节省算力。**版本参数提示**：ROS 1 的 `kld_err` / `kld_z` 在 Nav2 AMCL 中已更名为 **`pf_err`**（默认 `0.05`）与 **`pf_z`**（默认 `0.99`）。
- **里程计运动模型噪声（`alpha1`–`alpha4`）**：对齐 Nav2 官方定义（默认值均为 `0.2`）：
  - `alpha1`：**旋转引起的旋转噪声**（原地转弯时粒子朝向发散太窄则调大）；
  - `alpha2`：**平移引起的旋转噪声**（走直线时航向飘偏则核查）；
  - `alpha3`：**平移引起的平移噪声**（走直线时前后距离扩散估计）；
  - `alpha4`：**旋转引起的平移噪声**（原地转弯时平移中心晃动估计）；
  - （全向底盘还包含横向平移项 `alpha5`。）*切记：调大 `alpha` 只能反映真实随机噪声，无法根治轮径标定偏差或 IMU 符号取反等系统误差。*
- **激光观测似然模型（`laser_model_type`）**：
  - `"likelihood_field"`（Nav2 默认）：预先计算地图到最近障碍物的距离场，将激光端点直接查表评估似然，平滑且计算开销低；
  - `"likelihood_field_prob"`：在距离场模型基础上支持波束跳略（beam skipping），在出现大面积未建图临时障碍（如新搬来的纸箱）时更稳健；
  - `"beam"`：经典逐射线物理混合模型，对遮挡建模更细但计算更重，实际工程中多优先选用前两者。
- **初始位姿重定位与绑架机器人问题（Kidnapped Robot）**：AMCL 启动时依赖 `set_initial_pose` 或 RViz 发布的 `/initialpose` 给定初始分布；若完全未知起始点，可调用 `/reinitialize_global_localization` 服务撒播全局粒子并配合慢速旋转收敛。针对机器人被人工搬运（绑架）后的恢复，`recovery_alpha_slow` 与 `recovery_alpha_fast`（默认均为 `0.0`，即关闭）可在平均观测似然骤降时注入随机粒子——**但在高度对称的办公走廊或货架通道中需谨慎开启**，否则偶发遮挡即可诱发粒子误跳到对称区域。

### 2.3 建图保存与定位切换最小核验流程 \{#slam-cli-checks}

完成在线建图后，建议**同时**导出栅格图（供 AMCL 使用）并序列化位姿图（保留续建图与 `slam_toolbox` 定位能力）：

```bash
# 1. 导出静态栅格地图（自动生成 .pgm 与 .yaml，勿带扩展名）
ros2 run nav2_map_server map_saver_cli -f ~/maps/lab_map

# 2. 通过 SLAM Toolbox 服务导出栅格地图（可选，与步骤 1 等价）
ros2 service call /slam_toolbox/save_map slam_toolbox/srv/SaveMap \
  "{name: {data: '/abs/path/to/lab_map'}}"

# 3. 无损序列化完整位姿图（自动生成 .posegraph 与 .data，供续建图/定位模式）
ros2 service call /slam_toolbox/serialize_map slam_toolbox/srv/SerializePoseGraph \
  "{filename: '/abs/path/to/lab_map'}"

# 4. 核验 TF 树拓扑（确认单一父节点，无双广播者）与实时位姿变换
ros2 run tf2_tools view_frames
ros2 run tf2_ros tf2_echo map base_link

# 5. 核验 /map 的 latched Durability QoS（应为 transient_local）与激光频率
ros2 topic info /map --verbose
ros2 topic hz /scan
```

若切换为 **SLAM Toolbox 定位模式**（替代 `map_server + amcl`），需在参数文件中显式指定无扩展名的 `map_file_name`：

```yaml
slam_toolbox:
  ros__parameters:
    mode: localization
    map_file_name: /abs/path/to/lab_map  # 省略 .posegraph / .data 后缀，且勿传入 .yaml
    map_start_at_dock: false             # 视需求配合 map_start_pose 或 RViz /initialpose
```

---

## 3. 代价地图（Costmap 2D）插件与膨胀数学 \{#costmap-controllers}

Nav2 使用 **`nav2_costmap_2d`** 将静态地图与实时传感器观测融合成离散栅格代价，供规划器与控制器快速进行碰撞查询和梯度避障。

### 3.1 双层 Costmap 分工与插件栈 \{#costmap-layers}

| 维度 | Global Costmap（全局代价地图） | Local Costmap（局部代价地图） |
| :--- | :--- | :--- |
| **参考系 `global_frame`** | `map`（全局锚定） | `odom`（连续无跳变，避免修正打断控制） |
| **窗口模式 `rolling_window`** | `false`（覆盖整张静态地图） | `true`（以机器人为中心的高频局部滚动窗口） |
| **服务对象** | `planner_server`（计算全局参考路径） | `controller_server`（避开动态障碍与局部微调） |
| **典型插件栈** | `StaticLayer` → `ObstacleLayer` / `VoxelLayer` → `InflationLayer` | `VoxelLayer` / `ObstacleLayer` → `InflationLayer`（通常不挂 `StaticLayer`） |

核心插件职责与边界：
1. **`nav2_costmap_2d::StaticLayer`**：订阅 `/map`（`transient_local` QoS）载入墙壁与固定结构；注意若 `track_unknown_space: true`，未知区会保留为 `255`，配合规划器 `allow_unknown` 决定是否允许探索未知区域。
2. **`nav2_costmap_2d::ObstacleLayer`**：处理 2D 激光扫描（`LaserScan`），同时负责障碍物标记（marking）与沿射线的自由空间清除（clearing）。缺点是仅维护平面占用——无法区分“悬空的桌面边缘”与“可从下方钻过的支架”。
3. **`nav2_costmap_2d::VoxelLayer`**：维护三维体素柱并向下投影成 2D 代价栅格，适配深度相机与 3D 点云。关键参数包括：
   - `min_obstacle_height` / `max_obstacle_height`：过滤地面噪点与天花板/吊灯；
   - `z_resolution`（默认 `0.2` m）与 `z_voxels`（默认 `10`；因底层位掩码压缩实现，**硬上限为 `16`**）；
   - `mark_threshold`（默认 `0`）：同一垂直体素柱至少被占据多少个体素以上才向 2D 投影为障碍，可用于滤除单像素深度飞点。
   - **3D 射线清除优势**：斜向下安装的深度相机能通过三维射线准确抹除离开视野或已移走的椅子/行人，降低平面 `ObstacleLayer` 误清或残留的概率。若使用高密度多线 3D 点云且 CPU 预算吃紧，也可进一步评估社区外部插件 STVL（Spatio-Temporal Voxel Layer）。
4. **`nav2_costmap_2d::InflationLayer`**：按欧氏距离从致命障碍向外膨胀出指数衰减的安全缓冲区，使规划器天然远离墙角并降低擦撞风险。

### 3.2 栅格代价值与指数膨胀衰减模型 \{#inflation-math}

Nav2 `nav2_costmap_2d` 用无符号字节（`0–255`）编码每个栅格的语义代价，核实自官方 `inflation_layer.hpp` 与常量定义：

| 常量名 | 栅格取值 | 物理语义 |
| :--- | :--- | :--- |
| `FREE_SPACE` | `0` | 完全自由可通行区 |
| 膨胀梯度带 | `1–252` | 距障碍物超过内切半径、但在膨胀半径内的软代价区（越靠墙越大） |
| `INSCRIBED_INFLATED_OBSTACLE` | `253` | **内切致命膨胀区**：机器人中心进入该格时，其内切圆轮廓必然与障碍碰撞 |
| `LETHAL_OBSTACLE` | `254` | **致命障碍格**：真实存在障碍物 |
| `NO_INFORMATION` | `255` | 未知区域（尚未被传感器观测或静态图未覆盖） |

设某自由栅格中心到最近致命障碍格中心的欧氏距离为 $d$（离散计算中等于栅格步数乘以地图分辨率 `resolution`），Nav2 `InflationLayer::computeCost` 的代价映射为：

$$
\begin{equation}\label{eq:nav2-inflation-cost}
\operatorname{cost}(d) =
\begin{cases}
254, & d = 0, \\
253, & 0 < d \le r_{\text{inscribed}}, \\
\left\lfloor 252\,e^{-\alpha\,(d - r_{\text{inscribed}})} \right\rfloor, & r_{\text{inscribed}} < d \le r_{\text{inflation}}, \\
0, & d > r_{\text{inflation}}.
\end{cases}
\end{equation}
$$

式 $\eqref{eq:nav2-inflation-cost}$ 中各符号定义如下：

| 符号 | 对应 Nav2 参数 / 含义 | 单位 | 工程约束 |
| :--- | :--- | :--- | :--- |
| $d$ | 栅格到最近致命障碍格的欧氏距离 | `m` | 离散化步长受 Costmap `resolution` 限制 |
| $r_{\text{inscribed}}$ | 由 `robot_radius` 或多边形 `footprint` + `footprint_padding` 自动导出的**内切半径** | `m` | 多边形机器人须确保真实外接几何与 `footprint` 一致 |
| $r_{\text{inflation}}$ | `inflation_radius`（膨胀作用半径） | `m` | 至少大于机器人内切半径；非圆底盘建议覆盖外接半径（含 `footprint_padding`）以兼顾转角缓冲 |
| $\alpha$ | `cost_scaling_factor`（指数衰减系数） | `1/m` | $\alpha > 0$；系数 `252` 来自 `INSCRIBED_INFLATED_OBSTACLE - 1 = 253 - 1` |
| $\operatorname{cost}(d)$ | 向下取整（`unsigned char` 截断）后的最终栅格代价 | 无量纲（`0–254`） | 在 $d = r_{\text{inflation}}$ 处若未衰减至接近 `0`，会出现代价阶跃悬崖 |

**`cost_scaling_factor`（$\alpha$）的物理直觉**：
- **增大 $\alpha$** → 指数曲线衰减更陡，贴墙处迅速从 `253` 跌落到低代价：适合**狭窄门框与紧凑通道**（让机器人敢穿过去），代价是远离墙壁的“居中倾向”变弱；
- **减小 $\alpha$** → 衰减平缓、高代价光晕铺得很宽：在开阔走廊里能把路径稳稳推向正中，但在门洞处容易让两侧梯度重叠抬高中心代价，诱发反复急停或规划失败；
- **阶跃检查**：若 $\alpha$ 太小而 $r_{\text{inflation}}$ 又偏紧，在边界 $d = r_{\text{inflation}}$ 处式 $\eqref{eq:nav2-inflation-cost}$ 仍远高于 `0`，会导致代价地图在边界突然掉零，局部控制器容易贴着膨胀圈外沿“切边”晃动。

**`footprint` vs `robot_radius` 与移动操作动态足迹**：
- 仅当机器人近似圆盘对称时使用 `robot_radius`；矩形底盘、带保险杠或伸出传感器/机械臂的移动操作平台**必须使用多边形 `footprint`**（同时指定时 `footprint` 优先级高于 `robot_radius`），并配合 `footprint_padding`（默认 `0.01` m）预留轻微安全余量；
- 当移动操作臂收拢（Tuck）与伸展时包络剧烈变化，Nav2 Costmap 支持通过 `~/footprint` 话题动态更新足迹多边形（同时别忘了非圆轮廓的旋转对角线半径远大于内切半径，窄门转弯仍须配合碰撞校验）。

### 3.3 代价地图 YAML 配置与射线清除陷阱 \{#costmap-yaml}

以下为 `local_costmap` 的 **Jazzy 语法配置骨架示例**（具体数值须按真实底盘尺寸、传感器安装高度/量程与算力实测标定，非通用基准）：

```yaml
local_costmap:
  local_costmap:
    ros__parameters:
      global_frame: odom
      robot_base_frame: base_link
      rolling_window: true
      width: 4
      height: 4
      resolution: 0.05
      update_frequency: 5.0
      publish_frequency: 2.0
      transform_tolerance: 0.3
      # 非圆形底盘使用多边形 footprint（顺序闭合顶点，单位 m），覆盖 robot_radius
      footprint: "[[0.30, 0.22], [0.30, -0.22], [-0.30, -0.22], [-0.30, 0.22]]"
      footprint_padding: 0.02
      plugins: ["voxel_layer", "inflation_layer"]

      voxel_layer:
        plugin: "nav2_costmap_2d::VoxelLayer"
        enabled: true
        origin_z: 0.0
        z_resolution: 0.05
        z_voxels: 16           # Nav2 硬上限为 16 层（0.05 * 16 = 0.80 m 高度覆盖）
        mark_threshold: 0
        publish_voxel_map: false
        observation_sources: scan depth_points

        scan:
          topic: /scan
          data_type: "LaserScan"
          marking: true
          clearing: true       # 陷阱：默认 false，忘记显式开启会导致动态障碍永久残留
          inf_is_valid: true   # 陷阱：无回波报 inf 时需开启，否则射线无法清除旧残影
          min_obstacle_height: 0.05
          max_obstacle_height: 0.80
          obstacle_max_range: 3.0
          raytrace_max_range: 3.5   # 务必满足 obstacle_max_range < raytrace_max_range

        depth_points:
          topic: /camera/depth/points
          data_type: "PointCloud2"
          marking: true
          clearing: true
          min_obstacle_height: 0.08 # 略高于地面，避免斜视角噪点把地板误标为墙
          max_obstacle_height: 0.78
          obstacle_max_range: 2.5
          raytrace_max_range: 3.0

      inflation_layer:
        plugin: "nav2_costmap_2d::InflationLayer"
        inflation_radius: 0.55      # 须大于内切半径；非圆底盘建议覆盖外接半径（含 padding）
        cost_scaling_factor: 4.0
```

**三个最高频的 Costmap 静默陷阱**：
1. **`clearing` 默认为 `false`**：只写 `marking: true` 而忘写 `clearing: true`，动态行人走过之后会留下一串永远消不掉的“空气墙”；
2. **`obstacle_max_range >= raytrace_max_range`**：在标记距离边缘刚出现的障碍，如果射线清除距离更短，移走后射线根本“够不着”那个栅格，残影同样永久滞留——务必保证 **`obstacle_max_range < raytrace_max_range`**；
3. **`LaserScan` 满量程 `inf` 未开启 `inf_is_valid: true`**：许多 2D 激光雷达在开阔处返回 `inf` 而非有限最大值；默认忽略 `inf` 会让面向空旷走廊的射线无法执行 clearing。同时注意不要把 `raytrace_max_range` 设得超过有效传感器量程而导致远处玻璃/噪点误清真实墙面。

---

## 4. 局部规划与 Nav2 行为树调度 \{#local-controllers}

### 4.1 全局规划器与局部控制器选型对比 \{#planner-controller-selection}

**全局规划器（`planner_server`）对比**：

| 插件名（Jazzy） | 搜索机制 | 运动学约束 | 典型适用场景 |
| :--- | :--- | :--- | :--- |
| **`nav2_navfn_planner::NavfnPlanner`** | 2D 栅格 Dijkstra / A*（`use_astar`） | 无转弯半径与朝向约束 | 差速/全向、近似圆盘底盘、快速原型验证 |
| **`nav2_smac_planner::SmacPlannerHybrid`** | $\mathrm{SE}(2)$ **Hybrid-A\***（Dubin / Reeds-Shepp 解析扩展） | 显式支持最小转弯半径、倒车惩罚与非圆足迹碰撞检测 | 阿克曼车体、狭小通道调头、偏心或带臂非圆移动底盘 |

**局部控制器（`controller_server`）对比**：

| 插件名（Jazzy） | 核心机制 | 适用底盘 | 优势与局限 |
| :--- | :--- | :--- | :--- |
| **`nav2_regulated_pure_pursuit_controller::RegulatedPurePursuitController`（RPP）** | 几何前瞻圆追踪 + 曲率降速 + 障碍距离降速 | 差速 / 阿克曼 | 计算极轻、直线与平缓弯道丝滑；**但缺乏主动横向采样绕障能力**，遇临时阻塞主要减速或停等重规划 |
| **`dwb_core::DWBLocalPlanner`（DWB）** | 在速度空间离散采样 $(v_x, v_y, \omega_z)$ 前向积分，由多 **Critics** 加权打分选优 | 差速 / 全向 / 四足 | 模块化可解释、社区经验丰富；采样空间离散且权重彼此拉扯时容易在窄门抖动或卡入局部最优 |
| **`nav2_mppi_controller::MPPIController`（MPPI）** | 基于 **CPU SIMD 向量化** 的随机采样式滚动时域 MPC（无需独立 GPU），对批量噪声扰动控制序列并行滚演并按软最小化加权融合 | 差速（`DiffDrive`）/ 全向（`Omni`）/ 阿克曼（`Ackermann`） | 连续平滑度与动态障碍绕行能力通常优于传统 DWB；CPU 算力开销随 `batch_size × time_steps` 显著上升 |

**MPPI 软最小化控制更新直觉**：衔接 [5. MPC 控制器原理](/docs/foundations/controllers/mpc) 中的滚动时域优化思想，MPPI 不依赖目标函数解析梯度，而是对 $K$（`batch_size`）条带噪控制序列 $\{\mathbf{u}^{(k)}\}$ 向前滚演 $H$（`time_steps`）步，由 Critics 计算每条轨迹的累计代价 $S_k$，再用 Boltzmann / softmax 权重合成最优控制输入：

$$
\begin{equation}\label{eq:nav2-mppi-update}
\mathbf{u}_t^* = \sum_{k=1}^{K} w_k\,\mathbf{u}_t^{(k)},
\qquad
w_k = \frac{\exp\!\left(-\frac{1}{\lambda}\bigl(S_k - S_{\min}\bigr)\right)}{\sum_{j=1}^{K}\exp\!\left(-\frac{1}{\lambda}\bigl(S_j - S_{\min}\bigr)\right)}
\end{equation}
$$

式 $\eqref{eq:nav2-mppi-update}$ 中各符号含义：
- $K$：采样批量大小（`batch_size`）；
- $\mathbf{u}_t^{(k)}$：第 $k$ 条采样轨迹在未来第 $t$ 步的候选控制指令（如线速度与角速度分量）；
- $S_k$：第 $k$ 条轨迹经所有启用 Critics 累加后的总代价；
- $S_{\min} = \min_{j=1,\dots,K} S_j$：减去最小代价用于数值防溢出，不改变权重归一化分布；
- $\lambda > 0$：**温度参数（`temperature`）**。$\lambda$ 越低，权重越集中在少数代价最低的轨迹上，动作更果断激进但易抖动；$\lambda$ 越高，权重在更多候选轨迹间平均，轨迹更平滑保守但反应变钝。

### 4.2 DWB 与 MPPI 关键参数骨架及调参陷阱 \{#controller-yaml}

**DWB 常用 Critics 职责速查**：
- `PathDist`：惩罚轨迹末端偏离全局路径的横向距离；
- `PathAlign`：惩罚机器人朝向/位置与全局路径切线方向不一致（权重过高会压制避障绕行）；
- `GoalDist`：牵引机器人向全局目标点推进；
- `GoalAlign`：靠近终点时鼓励车头朝向目标方向；
- `BaseObstacle`：查询局部 Costmap 惩罚贴近或进入高代价/致命区的轨迹；
- `RotateToGoal`：抵达 `xy_goal_tolerance` 附近后允许原地旋转对齐目标航向（须防止未到位提前原地打转）；
- `Oscillation`：追踪近期速度正负切换历史，惩罚前后/左右反复拉锯的无进展动作。

以下为 Jazzy `controller_server` 中二选一的 **DWB / MPPI 配置骨架示例**（参数值仅作结构示意，必须结合实际底盘动力学包络与机载 CPU 裕量标定）：

```yaml
controller_server:
  ros__parameters:
    controller_frequency: 20.0
    controller_plugins: ["FollowPath"]

    # 选项 A：DWBLocalPlanner
    FollowPath:
      plugin: "dwb_core::DWBLocalPlanner"
      max_vel_x: 0.4
      max_vel_theta: 1.0
      acc_lim_x: 0.8
      acc_lim_theta: 1.5
      sim_time: 1.7
      critics: ["RotateToGoal", "Oscillation", "BaseObstacle", "GoalAlign", "PathAlign", "PathDist", "GoalDist"]
      BaseObstacle.scale: 0.02
      PathAlign.scale: 32.0
      PathDist.scale: 32.0
      GoalAlign.scale: 24.0
      GoalDist.scale: 24.0
      RotateToGoal.scale: 32.0

    # 选项 B：MPPIController（与选项 A 二选一替换 FollowPath）
    # FollowPath:
    #   plugin: "nav2_mppi_controller::MPPIController"
    #   time_steps: 56
    #   model_dt: 0.05           # 预测总时域 T = time_steps * model_dt = 2.8 s；常与 1/controller_frequency 对齐
    #   batch_size: 2000
    #   iteration_count: 1
    #   motion_model: "DiffDrive" # 可选 DiffDrive / Omni / Ackermann
    #   temperature: 0.3
    #   vx_std: 0.2
    #   wz_std: 0.4
    #   vx_max: 0.5
    #   vx_min: -0.2
    #   wz_max: 1.5
    #   critics: ["ConstraintCritic", "CostCritic", "GoalCritic", "GoalAngleCritic", "PathAlignCritic", "PathFollowCritic", "PathAngleCritic", "PreferForwardCritic"]
```

**高频调参陷阱清单**：
- **DWB Critic 权重打架**：`PathAlign`/`PathDist` 远大于 `GoalDist` 时，遇临时障碍后宁愿死磕原地也不肯绕开；`BaseObstacle.scale` 太小则贴墙擦角，太大则拒绝穿过门框；
- **MPPI `model_dt` 与 `controller_frequency` 脱节**：前向预测离散步长与实际控制周期严重不匹配时，预测轨迹与真机执行相位错开，拐角出现“画龙”；
- **MPPI 探索噪声（`vx_std` / `wz_std`）失衡**：太窄在 U 型障碍或窄弯中采样不到脱困动作；太大导致每次迭代均值来回晃动，需要增大 `batch_size` 或适当提高 `temperature`；
- **忽略后处理速度链与底层包络**：Nav2 Jazzy 默认速度链为 `controller_server → cmd_vel_nav → velocity_smoother → cmd_vel_smoothed → collision_monitor → cmd_vel`。**务必检查 launch remap 是否冲突**（避免两个节点同时写 `/cmd_vel` 或意外旁路 `collision_monitor`）。接入四足/人形底层 RL 步态控制器时，还必须把 `max_vel_*` / `acc_lim_*` 收紧至底层策略真实可跟踪的速度包络以内，否则易诱发打滑或转向过冲。

### 4.3 BehaviorTree.CPP 默认导航行为树与恢复策略 \{#behavior-tree}

Nav2 的 `bt_navigator` 通过 **BehaviorTree.CPP** 编排“周期重规划 + 局部跟踪 + 分级恢复”。默认单点导航树 `navigate_to_pose_w_replanning_and_recovery.xml` 的控制流核心结构如下（各子节点参数与具体顺序可随版本 XML 定制）：

```mermaid
flowchart TB
    ROOT["RecoveryNode: NavigateRecovery<br/>(number_of_retries = 6)"]

    subgraph MAIN["主分支：导航与周期重规划"]
        PIPE["PipelineSequence: NavigateWithReplanning"]
        RATE["RateController<br/>(典型 1 Hz)"]
        REC_P["RecoveryNode: ComputePathToPose"]
        ACT_P["Action: ComputePathToPose<br/>调用 Planner Server"]
        CLR_G["ClearEntireCostmap<br/>(global_costmap)"]
        REC_F["RecoveryNode: FollowPath"]
        ACT_F["Action: FollowPath<br/>调用 Controller Server"]
        CLR_L["ClearEntireCostmap<br/>(local_costmap)"]
    end

    subgraph RECOV["全局恢复分支（主分支失败后触发）"]
        RFB["ReactiveFallback: RecoveryFallback"]
        GOAL["Condition: GoalUpdated<br/>新目标到达时立即打断恢复"]
        RR["RoundRobin: RecoveryActions<br/>跨次失败轮询升级"]
        SEQ_CLR["Sequence: ClearingActions<br/>ClearEntireCostmap (local + global)"]
        SPIN["Action: Spin<br/>原地旋转扫描"]
        WAIT["Action: Wait<br/>等待动态障碍离开"]
        BACK["Action: BackUp<br/>短距离直线倒退"]
    end

    ROOT -->|"主分支"| PIPE
    ROOT -->|"失败重试时"| RFB
    PIPE --> RATE
    RATE --> REC_P
    REC_P -->|"主"| ACT_P
    REC_P -->|"失败恢复"| CLR_G
    PIPE --> REC_F
    REC_F -->|"主"| ACT_F
    REC_F -->|"失败恢复"| CLR_L
    RFB -->|"1. 优先响应"| GOAL
    RFB -->|"2. 无新目标"| RR
    RR --> SEQ_CLR
    RR --> SPIN
    RR --> WAIT
    RR --> BACK
```

**关键节点语义**：
- **`PipelineSequence`**：不同于普通 `Sequence`（前序返回 `RUNNING` 会停住后续），只要上游 `ComputePathToPose` 完成一次成功路径输出，后续 ticks 会持续并发驱动下游 `FollowPath`，保证边走边按 `RateController` 周期刷新全局路径；
- **`RateController`**：限制全局规划调用频率（如 `1 Hz`），避免高频率重算挤占控制循环 CPU；
- **`RecoveryNode`**：拥有“主子节点 + 恢复子节点 + 最大重试次数”——先在规划/控制局部各自尝试 `ClearEntireCostmap`，仍失败才向上冒泡至顶层 `NavigateRecovery`；
- **`ReactiveFallback` + `GoalUpdated`**：保证在执行 `Wait`/`Spin`/`BackUp` 恢复期间，一旦收到用户或上层调度的新目标，立即中断旧恢复动作转向新任务；
- **`RoundRobin`**：每次主分支失败后**依次轮询下一个恢复动作**，而不是每次都死板地从第一项重新开始。

**恢复动作的物理适用边界与移动操作安全红线**：
1. **`ClearEntireCostmap` 并非万能解药**：它只是短暂清空残影，下一帧传感器扫描进来后真实障碍仍会重新标记；若障碍源于 `clearing: false` 或错误外参，清图只会让机器人反复“先撞墙再清图”；
2. **`Spin`（原地旋转）的几何碰撞风险**：矩形底盘或带凸出支架的机器人旋转包络由**外接对角半径**决定，远大于内切半径——在窄门框或桌脚旁执行原地旋转极易扫撞侧墙；
3. **`BackUp`（直线倒退）的后向盲区风险**：仅有前向 RGB-D / 半圆 LiDAR 的平台在倒车时**处于感知盲区**，切忌在人群密集区或无后向传感器保护下启用较长 `backup_dist`；
4. **伸出机械臂时的未收臂灾难（移动操作专属硬约束）**：一旦机械臂离开紧凑收臂姿态（Tuck Arm），整机实际扫掠半径远超底盘基础 `footprint`。**严禁在机械臂伸出状态下允许 `Spin` 或 `BackUp` 恢复动作**——必须通过行为树前置条件门禁禁用旋转/倒退恢复，或先执行确定性收臂并动态更新 `~/footprint`；
5. **物理安全底线**：Nav2 软件恢复与 `Collision Monitor` 不能替代独立于主控进程的硬件急停/STO 回路。

---

## 5. 高频排错清单与验证边界 \{#troubleshooting}

| 典型症状 | 优先排查命令 / 观测手段 | 高频根因 | 工程修复建议 |
| :--- | :--- | :--- | :--- |
| **启动目标后原地转圈或立即失败** | `ros2 topic echo /cmd_vel`；RViz 查看 Local Costmap 与足迹多边形 | `inflation_radius` 过大或 `footprint` 失真导致机器人自身中心落在 `253`/`254` 代价区 | 核对 `footprint` 实测尺寸与单位（m）；调整 `cost_scaling_factor` 与 `inflation_radius` 使中心处于低代价区 |
| **激光墙体出现重影、拉丝或整体歪斜** | `ros2 run tf2_tools view_frames`；RViz 开启 `LaserScan` Decay 缓慢原地旋转对比 | `odom` 比例误差、IMU 偏航取反、LiDAR 外参角错误，或 `transform_tolerance` 过大掩盖延迟 | 依序校准轮径/航向角与 LiDAR 外参（见 [感知标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real)）；收紧滞后源头 |
| **终端刷屏 `Extrapolation Error` / TF 超时** | `ros2 run tf2_ros tf2_echo map base_link`；`ros2 param get <node> use_sim_time` | 节点间 `use_sim_time` 不一致、多机未对时、双节点争写 `map → odom`、或 CPU 满载导致 TF 发布抖动 | 统一 `use_sim_time` 与 NTP/PTP；确认仅单一节点广播每条 TF 边；排查高频点云 CPU 瓶颈 |
| **动态障碍走开后残影长期不散** | 检查 `costmap` YAML 中观测源参数及 `/scan` 原始值是否含 `inf` | `clearing` 沿用默认 `false`、`raytrace_max_range <= obstacle_max_range`、或 `inf_is_valid: false` | 显式设置 `clearing: true`、保持 `obstacle_max_range < raytrace_max_range`，对满量程报 `inf` 的雷达启用 `inf_is_valid: true` |
| **过窄门/走廊反复急停、重试或摇摆** | 对比门洞净宽与 `footprint` + `padding` + 膨胀梯度曲线（式 $\eqref{eq:nav2-inflation-cost}$） | `cost_scaling_factor` 过小导致门中央代价仍过高、`footprint_padding` 过大、或栅格 `resolution` 过粗 | 适当增大 `cost_scaling_factor` 让衰减更陡、校核 `padding`，必要时加密 `resolution` 并对齐 `progress_checker` 容差 |
| **DWB / MPPI 在拐角或目标点旁抖动卡顿** | 监控控制器输出 `cmd_vel_nav` 波形；对照 `goal_checker` 容差 | DWB Critics 权重互搏（`PathAlign` 压制避障/推进）；MPPI `model_dt` 错配、`temperature` 过低，或目标容差小于定位抖动 | 先用轻量基线验证通畅度，再分层微调 Critics；将 MPPI `model_dt` 对齐控制周期；目标 `xy_goal_tolerance` 留出合理定位余量 |
| **底盘/腿足接入 `/cmd_vel` 后过冲、打滑或无响应** | `ros2 topic info /cmd_vel --verbose`；对比期望与实测底盘速度曲线 | `cmd_vel_nav → cmd_vel_smoothed → cmd_vel` remap 错漏（双写或绕过限速）；指令超出底层 RL 步态真实可达包络 | 确认仅终端节点发布 `/cmd_vel`；按底层策略实测包络收紧 `max_vel_*` / `acc_lim_*` 及 `velocity_smoother` |
| **地图加载失败或 AMCL 粒子始终不收敛** | `ros2 topic info /map --verbose`；检查 lifecycle 节点状态 | `/map` 非 `transient_local` QoS 导致后启动节点收不到地图；或 `slam_toolbox` 定位模式误传 `.yaml` | 确认 `map_server` 激活与 QoS 匹配；AMCL 初始化 `/initialpose`；`slam_toolbox` 定位仅传无后缀的 `.posegraph/.data` 基名 |
| **移动操作恢复动作擦碰桌面或货架** | 回放 BT 状态转移日志与机械臂关节状态 | 伸臂未收拢（Tuck）时触发 `Spin`/`BackUp`，或底盘停稳后忽略定位残差直接按 `map` 坐标盲抓 | 在 BT 中门禁禁用伸臂态恢复动作，行进前强制收臂并更新 `~/footprint`；抓取前切换局部视觉伺服 |

### 5.1 验证边界声明 \{#verification-boundary}

:::note[证据口径与验证边界]
- 本章为面向 **ROS 2 Jazzy + SLAM Toolbox + Nav2** 的工程设计与调参参考，所有代价常量（`0 / 253 / 254 / 255`）、公式 $\eqref{eq:nav2-inflation-cost}$、体素上限（`z_voxels <= 16`）、默认参数（如 `clearing: false`、`pf_err`/`pf_z`）与行为树节点结构均对齐 Nav2 / SLAM Toolbox 官方源码与文档口径。
- 文中**不报告任何未在本仓库实测核实的定位误差数值、规划耗时、CPU 占用、帧率或成功率基准**；所有 YAML 参数片段均为结构配置骨架示例，不等价于特定机器人的最优参数。
- 真机部署前，必须在目标底盘与场地内逐项完成：轮速/IMU/外参联合标定、制动距离与速度包络实测、窄通道与后向盲区碰撞边界验证、以及独立物理急停/STO 回路联调。
:::

---

## 6. 关联基础与下一步 \{#next-steps}

- **方向总览**：[移动操作总览](/docs/practices/mobile-manipulation/placeholder)
- **ROS 2 与坐标底座**：[ROS 2 教程总览](/docs/foundations/robotics-and-ros2/intro) · [tf2 坐标变换管理](/docs/foundations/robotics-and-ros2/tf2)
- **感知标定与状态估计（四章连读）**：[定位、触觉与感知系统总览](/docs/foundations/perception/placeholder) · [1. 传感器标定与 sim2real](/docs/foundations/perception/sensor-calibration-sim2real) · [2. ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) · [3. 相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection) · [4. 在线标定、评测与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)
- **控制理论衔接**：[5. MPC 控制器原理](/docs/foundations/controllers/mpc) · [纯 CPU 滚动时域 MPC / MPPI 避障轨迹跟踪仿真沙盒](/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox)（零依赖验证速度/加速度硬约束、动态障碍净距、短视局部极小 vs 滚动绕行、`fail-closed` 停机与 `H/λ/障碍速度` 消融）
- **移动操作后续实战**：[视觉语言导航（VLN）实战 →](/docs/practices/mobile-manipulation/vision-language-nav/placeholder) · [VLN 基础模型前沿指南（NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1）→](/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models) · [移动底盘 + 机械臂协同操作实战 →](/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder)
