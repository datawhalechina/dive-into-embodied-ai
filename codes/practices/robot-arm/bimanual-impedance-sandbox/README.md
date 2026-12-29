# 双臂协同阻抗控制与内力分配仿真沙盒（纯 CPU · 零外部依赖）

本目录提供与 [双臂协同阻抗控制与内力分配仿真沙盒实战](/docs/practices/robot-arm/bimanual-impedance-sandbox) 对应的**纯 Python 3 标准库** 6-DoF 双臂协同搬运刚体箱体仿真沙盒，无需 GPU、MuJoCo、NumPy 或任何第三方包即可复现：

- `linalg.py`：纯 Python 稠密向量/矩阵运算、反对称叉积矩阵 `[r]_x`、列主元高斯消元求解与求逆、`SO(3)` 指数/对数映射（含小角泰勒展开与近 `π` 轴提取）及 Gram-Schmidt 正交化。
- `mechanics.py`：6-DoF 刚体箱体与双抓取点几何参数（默认 `0.4 m` 立方体与 `r_L=(-0.2,0,0) m`、`r_R=(+0.2,0,0) m`，对齐 VLA 第 15 章习题 1；显式声明为**理想化示例参数，非真机标定值**）、抓取矩阵 `G = [G_L, G_R]`、特征长度归一化权重矩阵 `W = diag(1,1,1,1/l_c^2,...)`、加权右伪逆 `G_W^+`、内力零空间投影 `(I - G_W^+ G)`、功率守恒校验、单侧法向接触约束与库伦静/动摩擦锥滑移判据。
- `controller.py`：三种对比控制模式——`rigid_independent`（高刚度独立末端 PD 基线）、`impedance_unprotected`（物体空间阻抗 + 零空间内力，无超限钳位）、`impedance_protected`（物体空间阻抗 + 加权伪逆 + 零空间内力钳位 `<= f_int_max` + 可选防滑自适应增压救援）。
- `simulation.py`：`500 Hz`（`dt = 0.002 s`）确定性 RK4 刚体牛顿-欧拉动力学仿真、5 次最小加加速度搬运轨迹、滑移位移累积与掉落判定、外力/外力矩脉冲与从臂偏移扰动注入及可选 JSONL 轨迹导出。
- `run_sandbox.py`：命令行实验入口，支持 `--experiment {matrix,slip,overlimit,disturbance,duality,all}`、`--json` 与 `--trace-out`，直接复现 VLA 第 15 章习题 1（`m` vs `mm` 单位缩放不变性）与滑落、超限、主从偏移扰动自恢复对照。
- `tests/test_bimanual_sandbox.py`：11 项确定性 `unittest` 单元测试（含 AST 零第三方依赖审计、`SO(3)` 往返、抓取矩阵对偶与单位缩放不变性、单侧接触与摩擦锥、5 组场景断言、比特级确定性与 CLI JSON/JSONL 导出）。

## 快速运行

在 `codes/practices/robot-arm/bimanual-impedance-sandbox/` 目录下执行：

```bash
# 1. 运行全部 11 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部实验（场景矩阵 + 抓取对偶与 m/mm 单位缩放不变性）
python3 run_sandbox.py --experiment all

# 3. 单独运行指定实验或输出 JSON
python3 run_sandbox.py --experiment duality --json
python3 run_sandbox.py --experiment slip
python3 run_sandbox.py --experiment overlimit
python3 run_sandbox.py --experiment disturbance

# 4. 导出单回合逐拍 JSONL 轨迹（例如低夹持力自适应防滑救援）
python3 run_sandbox.py --trace-out outputs/slip_rescue.jsonl \
  --mode impedance_protected --f-grip 12.0 --adaptive
```

## 验证边界声明

本沙盒为**纯 CPU 6-DoF 刚体箱体与双接触点力学仿真**，仅用于直观验证抓取矩阵对偶、特征长度加权右伪逆与零空间内力分解、单位缩放不变性、物体空间阻抗柔顺吸收标定误差、内力钳位及单侧库伦静摩擦锥滑移边界。它**不能替代**多刚体关节空间动力学仿真（如 MuJoCo / Isaac Lab）、双臂关节逆解与奇异性避障、真实力/力矩传感器噪声与滤波辨识、灵巧手柔性接触形变或真机硬件安全急停/STO 验收。
