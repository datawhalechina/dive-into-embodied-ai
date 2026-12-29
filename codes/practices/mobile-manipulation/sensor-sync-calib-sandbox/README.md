# 传感器时间同步、时钟偏斜估计与相机-LiDAR 外参投影校验沙盒（纯 CPU · 零外部依赖）

本目录提供与 [传感器时间同步、时钟偏斜估计与相机-LiDAR 外参投影校验沙盒](/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox) 对应的**纯 Python 3 标准库**感知标定最小闭环沙盒，无需 GPU、ROS 2、OpenCV、NumPy 或真实传感器硬件即可复现：

- `clock_sync.py`：对齐 [ODO、时间戳与状态估计](/docs/foundations/perception/odo-timestamps-state-estimation) 的仿射时钟模型 $t_h(k) = t_0 + (1 + \alpha)(t_s(k) - t_0) + \Delta t_0 + \epsilon_k$，提供输入有效性契约校验（非有限/`bool`/零时间戳/非单调/负帧龄/超龄帧）、确定性合成序列与调度尖峰离群点注入、中心化普通最小二乘（OLS）、Theil-Sen 初始化 + Huber IRLS + MAD 离群点剔除稳健估计、有界线性插值对齐（禁止静默外推）以及空间/航向一阶与二阶时间误差公式。
- `projection_calib.py`：对齐 [相机、LiDAR 与 IMU 的外参与投影](/docs/foundations/perception/sensor-projection) 与 [在线标定、评测与故障诊断](/docs/foundations/perception/online-calibration-diagnosis)，提供列向量 $\mathrm{SE}(3)$ 链式变换与解析求逆（$-R^\top \mathbf{t}$）、REP-103 `FLU <-> RDF` 旋转自检、针孔与 Brown-Conrady 前向投影（严格 $Z_C > 0$ / 最小深度拒收、FOV 边界裁剪与基于三次导数极值的精确径向非单调折返检测）、眼在手上 $AX = XB$ 一致性与法矩阵最小特征值可观性审计、近中远多深度外参扰动重投影诊断，以及 $\mathrm{SO}(3)$ 李代数测地角距步长/累计守卫（含 $0$ 与 $\pi$ 奇异分支处理）。
- `run_sandbox.py`：确定性 CLI，支持 `--experiment {all,clock-sync,projection,guard-check}`、`--json` 及 `--seed` / `--offset-ms` / `--skew-ppm` / `--duration-check-s` 参数覆写。
- `tests/test_sensor_sync_calib_sandbox.py`：14 项确定性 `unittest` 单元测试（含 AST 零第三方依赖审计、输入契约拒收、大 Unix 纪元中心化无噪精确恢复、调度尖峰离群点剔除、`50 ppm × 3600 s = 180.0 ms` 累积、有界插值越界/断档拒收、REP-103 与解析逆矩阵、`Z_C <= 0` 与畸变折返解析边界、yaw/平移敏感度标度律、$AX = XB$ 全秩与单轴退化、`so3_exp/log` 与 `±180°`/万向锁守卫、CLI 比特级确定性）。

## 快速运行

在 `codes/practices/mobile-manipulation/sensor-sync-calib-sandbox/` 目录下执行：

```bash
# 1. 运行全部 14 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部三组实验（clock-sync / projection / guard-check）
python3 run_sandbox.py --experiment all

# 3. 输出确定性结构化 JSON 或单独运行子实验
python3 run_sandbox.py --experiment all --json
python3 run_sandbox.py --experiment clock-sync --offset-ms 30 --skew-ppm 50
python3 run_sandbox.py --experiment projection
python3 run_sandbox.py --experiment guard-check
```

## 验证边界声明

本沙盒为**纯 CPU 合成几何与时钟模型最小闭环验证原型**；时钟抖动、调度延迟尖峰、内参/外参扰动及标定板运动对均为**确定性合成代理参数**，不包含真实相机光学畸变、卷帘快门、LiDAR 逐点运动模糊、多传感器驱动缓存或真机热漂移标定数据。真机部署仍须结合硬件 PTP/PPS/触发同步、实际靶标/自然场景联合标定、留出样本重投影验收与受控发布/回滚机制。
