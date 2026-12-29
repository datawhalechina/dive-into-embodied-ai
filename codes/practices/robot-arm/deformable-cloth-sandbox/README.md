# 纯 CPU 3D 质点-弹簧布料折叠与失稳检出沙盒（零外部依赖）

本目录提供与 [VLA 第 18 章：可变形物体操作指南](/docs/foundations/vla/deformable-object-manipulation) 对应的**纯 Python 3 标准库**最小布料冒烟沙盒，无需 GPU、NumPy、MuJoCo 或任何第三方包即可复现：

- `cloth_sim.py`：确定性 `N×N` 二维拓扑嵌入三维空间（`z ≥ 0` 罚函数支撑平面 + 正则化库伦摩擦）的质点-弹簧模型，包含**结构弹簧**（structural）、**剪切弹簧**（shear）与**弯曲弹簧**（bending）三类 Kelvin-Voigt 阻尼弹簧、显式欧拉（`explicit`）与半隐式/辛欧拉（`semi_implicit`）双积分器、双角点提拉折叠轨迹与过度拉伸轨迹、以及过度拉伸比 / 能量发散 / `NaN`/`Inf` 失稳检出器。
- `run_sandbox.py`：命令行实验入口，支持 `--experiment {fold,overstretch,compare,all}`、`--json`、`--trace-out`、`--integrator {semi_implicit,explicit}`、`--grid-size`、`--dt`、`--k-struct` 与 `--steps`。严格遵循 RFC 8259 JSON 输出（发散时非有限浮点值编码为 `null` 并保留 `nan_or_inf: true`）。
- `tests/test_cloth_sandbox.py`：12 项确定性 `unittest` 单元测试（AST 零第三方依赖审计、三类弹簧拓扑计数、静止平衡、自由落体地面支撑防穿透、比特级确定性重放、半隐式欧拉折叠收敛、过度拉伸检出、显式 vs 半隐式稳定性对照、`NaN`/`Inf` 注入检出、能量发散检出、CLI JSON 与 JSONL 导出）。

> **参数性质声明**：默认参数（如 `6×6` 网格、间距 `0.08 m`、总质量 `0.18 kg`、`k_struct = 24.0 N/m`、`k_shear = 12.0 N/m`、`k_bend = 4.0 N/m`）均为**理想化教学参数**，并非实测织物（棉、丝、牛仔等）物理标定值。

## 快速运行

在 `codes/practices/robot-arm/deformable-cloth-sandbox/` 目录下执行：

```bash
# 1. 运行全部 12 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部实验（折叠 + 过拉检出 + 显式/半隐式稳定性对照）
python3 run_sandbox.py --experiment all

# 3. 单独运行并导出严格 JSON 或 JSONL 轨迹
python3 run_sandbox.py --experiment fold --json
python3 run_sandbox.py --experiment overstretch
python3 run_sandbox.py --experiment compare
python3 run_sandbox.py --experiment fold --trace-out outputs/fold_trace.jsonl
```

## 验证边界声明

本沙盒为**纯 CPU 教学与数值稳定性冒烟工具**，仅用于直观理解结构/剪切/弯曲弹簧耦合、辛欧拉与显式欧拉的能量与刚度稳定性差异，以及过度拉伸/能量发散/`NaN`/`Inf` 检出契约。它**不能替代**专业布料与软体仿真引擎（如基于 PBD/XPBD/FEM 的 NVIDIA FleX、Isaac Sim PhysX 5、Genesis 或 Newton），未建模布料自碰撞、精细褶皱与折痕滞回、撕裂拓扑变化、各向异性织物本构、空气动力学或双臂灵巧手接触摩擦。
