# 双足 LIPM + Capture Point 抗推平衡仿真沙盒（纯 CPU · 零外部依赖）

本目录提供与 [双足动态平衡与抗扰控制：LIPM + Capture Point 仿真沙盒实战](/docs/practices/humanoid/balance-control/lipm-sandbox) 对应的**纯 Python 3 标准库**二维线性倒立摆（LIPM）抗推平衡沙盒，无需 GPU、MuJoCo、NumPy 或任何第三方包即可复现：

- `lipm.py`：常高解耦二维 LIPM、精确解析零阶保持（ZOH）与对照 RK4 积分、瞬时捕获点（ICP / DCM）、质心力矩枢轴点（CMP）、有效支点外力脉冲等价变换、轨道能量、静摩擦锥圆盘判据，以及 `g1_scale` / `microduck_scale` 预设（仅 `z_c` 与 MicroDuck `20 mm` 脚跟偏置引用仓内文档，其余参数显式标注为理想化示例参数）。
- `controller.py`：三级抗扰恢复控制器（踝策略 / 有界角动量预算 CMP 髋策略 / 含摆动相时长外推、可达步幅与最小步宽防自碰的最优落脚点多步捕获）及闭式临界推力公式。
- `simulation.py`：带观测延迟 FIFO 队列、瞬时速度冲量与有限时长外力脉冲注入、摩擦锥检测、可选 `slip_causes_fall` 与 JSONL 轨迹导出的确定性仿真循环。
- `run_sandbox.py`：场景矩阵、二分扫描临界边界对照解析解、观测延迟敏感度、ZOH/RK4/能量等效与摩擦锥扫描 CLI（支持 `--json` 与 `--trace-out`）。
- `tests/test_lipm_sandbox.py`：覆盖零外部依赖、积分一致性、DCM 守恒、能量等效、前后向非对称临界边界、CMP 有界预算、多步恢复与最小步宽防自碰、延迟敏感度、静摩擦锥检测、完全确定性与二分收敛的确定性单元测试。

## 快速运行

在 `codes/practices/humanoid/lipm-capture-point-sandbox/` 目录下执行：

```bash
# 1. 运行全部确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部实验（场景矩阵 + 二分边界对照 + 延迟扫描 + 能量/RK4 + 摩擦锥）
python3 run_sandbox.py --experiment all

# 3. 导出 JSON 格式结果或单回合 JSONL 轨迹
python3 run_sandbox.py --experiment bisection --json
python3 run_sandbox.py --experiment matrix --trace-out outputs/g1_step.jsonl --robot g1_scale --mode stepping --dv-x 1.15
```

## 验证边界声明

本沙盒为**纯 CPU 二维常高集中质量点 LIPM 仿真**，仅用于直观验证 ICP/DCM 解耦、踝/髋 CMP/多步捕获边界、观测延迟敏感度与静摩擦锥约束。它**不能替代**多刚体接触动力学仿真（如 MuJoCo / Isaac Lab）、全尺寸关节力矩与电机饱和约束、真机 IMU/编码器滤波辨识或双足 RL 策略训练评测。
