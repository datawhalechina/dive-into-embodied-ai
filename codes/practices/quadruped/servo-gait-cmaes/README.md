# CPU 步态搜索与执行器非理想扰动压测（Pupper v3 · MuJoCo 3.x）

本目录是配套教程《[四足 CPU 步态搜索与执行器扰动压测](../../../../docs/practices/quadruped/servo-gait-cmaes/index.md)》的自包含代码实现，直接复用 [CS123 Pupper v3](../cs123/assets/mjcfs/pupper_v3.xml) 模型与 MuJoCo 3.x 环境，无需 GPU 即可完成：

1. **纯 NumPy CMA-ES 步态搜索**：在 31 维对称傅里叶正弦波空间中分别搜索「纯理想环境高速步态」与「三阶段扰动感知鲁棒步态」；
2. **白盒执行器非理想建模**：在 250 Hz 物理步内显式模拟 DC 电机扭矩-转速衰减（反电动势包络）、50 Hz 串口/控制延迟缓冲、机械齿轮背隙与电死区、电池内阻压降与 BEC 过流掉电、RMS 热负载指标以及地面摩擦/质量/推撞扰动；
3. **统一失败对照压测**：将 CS123 第 5 章手写开环 Trot、纯理想 CMA-ES 步态与扰动感知 CMA-ES 步态放入同一套 13 项单因素消融与 100 组综合扰动基准中对比。

> **范围说明**：本实验全部结果来自 MuJoCo 仿真，尚未在实体硬件上完成闭环验证。

## 目录结构

| 文件 | 说明 |
| --- | --- |
| `cmaes.py` | ~110 行纯 NumPy CMA-ES 优化器（无外部黑盒依赖） |
| `gait_cpg.py` | 31 维对称对角小跑傅里叶 CPG + CS123 第 5 章手写 Trot（浮动基座版） |
| `servo_model.py` | 扭矩-转速衰减、控制延迟、齿轮背隙/死区、电池压降/掉电与 RMS 热负载仿真器 |
| `search_gait.py` | 多核 CPU 并行步态搜索入口（`--mode ideal` / `--mode robust`） |
| `stress_test.py` | 13 项单因素消融 + 3 种供电 × 100 组综合扰动压测脚本 |
| `render_figures.py` | 从 `reports/` 复现教程中的 4 张 WebP 图表与 MuJoCo 多帧对比图 |
| `tests/test_servo_gait.py` | 单元测试与物理特性校验 |
| `reports/` | 已验证的实验参数与完整量化 JSON 报告 |

## 快速复现

复用 `codes/practices/quadruped/cs123/.venv`（已包含 `mujoco>=3.7`、`numpy`、`matplotlib`、`pillow`、`pytest`），或在任意 Python 3.11+ 虚拟环境中安装 `pip install mujoco numpy matplotlib pillow pytest`：

```bash
cd codes/practices/quadruped/servo-gait-cmaes
PY=../cs123/.venv/bin/python

# 1. 运行单元测试（< 1 s）
"$PY" -m pytest -q tests/test_servo_gait.py

# 2. 纯理想环境 CMA-ES 搜索（约 7 s，产出“理想能跑、现实翻车”的失败对照样本）
"$PY" search_gait.py --mode ideal --seed 0 --out reports/ideal_gait.json

# 3. 扰动感知三阶段 CMA-ES 搜索（约 2 min，产出鲁棒低热步态）
"$PY" search_gait.py --mode robust --seed 0 --out reports/robust_gait.json

# 4. 统一 13 项单因素消融 + 100 组综合扰动压测（约 20 s）
"$PY" stress_test.py --ideal reports/ideal_gait.json --robust reports/robust_gait.json --worlds 100 --out reports/stress_test_results.json

# 5. 重新渲染 4 张 WebP 教程配图
"$PY" render_figures.py
```

## 已验证基线结果（`seed=0` / `seed=2026`，MuJoCo 3.7.0，Apple M3 Ultra CPU）

| 控制器 | 步频 | 理想 8 s 位移 | 理想最大 RMS | 100 组扰动（2S LiPo + 15A BEC） | 100 组扰动（6.6V 高内阻电池） | 100 组扰动（5A 小 BEC） |
| --- | ---: | ---: | ---: | --- | --- | --- |
| CS123 第 5 章手写 Trot（拆焊接） | 2.00 Hz | `-0.10 m` | 27.8% | `0/100`（0 摔，原地微退） | `0/100` | `0/100`（100 掉电摔） |
| 纯理想 CMA-ES（7.3 s） | 2.10 Hz | `+8.73 m` | 44.2% | **`6/100`（77 摔，中位 `+0.59 m`）** | `0/100`（79 摔） | `0/100`（100 摔） |
| 扰动感知 CMA-ES（129.8 s） | 1.52 Hz | `+4.68 m` | 30.4% | **`100/100`（0 摔，中位 `+4.62 m`，均值 RMS 23.5%）** | `79/100`（21 掉电摔） | `0/100`（100 掉电摔） |
