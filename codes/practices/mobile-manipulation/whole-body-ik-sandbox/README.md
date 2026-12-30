# Whole-Body IK Sandbox (Pure Python 3 Stdlib)

纯 CPU、零第三方依赖的平面移动操作全身协调逆运动学（Whole-Body IK）教学沙盒：建模全向移动底盘（$n_b = m_b = 3$）+ 三连杆平面旋转机械臂（$n_a = 3$，总计 6-DoF），追踪末端 $\mathrm{SE}(2)$ 平面位姿 $[x_{ee}, y_{ee}, \phi_{ee}]^\top$。

## 文件说明

- `kinematics.py`：严格输入校验、解析正运动学（沿用 `T_source^target` 记号）、世界系/机体系全身雅可比、纯标准库 `3x3` 部分主元高斯消元与对称 Jacobi 特征值分解、Yoshikawa 可操作度（含特征长度缩放选项）、加权阻尼最小二乘伪逆（DLS）、零空间投影与关节限位居中势函数梯度。
- `simulator.py`：确定性闭环 IK 积分、统一比例速度饱和缩放、关节硬限位夹紧、非有限输入 `fail-closed`，内置四组对照实验（`fixed_base_fail`、`coordinated_reach`、`joint_limit_nullspace`、`singularity_damping`）与 UTF-8 JSONL `TraceRecord` 导出。
- `run_sandbox.py`：确定性 CLI（支持 `--experiment`、`--json`、`--trace-out`，人类可读标题随所选实验动态变化，JSON 强制 `sort_keys=True` 与 `allow_nan=False`）。
- `tests/test_whole_body_ik.py`：纯标准库与禁动态执行 AST 安全审计、输入契约、有限差分雅可比校验、Jacobi 奇异值与共线奇异、$\lambda = 0$ 严格正交与 $\lambda > 0$ 任务泄漏闭式恒等式、DLS 奇异增益 $1/(2\lambda)$ 上界、方向保持速度饱和及 CLI 比特级确定性测试。

## 一键运行

```bash
# 运行全部单元测试
python3 -m unittest discover -s tests -v

# 运行全部四组对比实验（人类可读输出）
python3 run_sandbox.py --experiment all

# 仅运行指定实验并导出确定性 JSON 与逐拍 JSONL 轨迹
python3 run_sandbox.py --experiment joint_limit_nullspace --json --trace-out /tmp/wbik_trace.jsonl
```

## 教学边界声明

本沙盒为**合成确定性纯运动学教学基准**（无动力学、无碰撞场、无执行器滞后），仅使用 Python 3 标准库。它不构成对 Pinocchio、Crocoddyl、cuRobo、MoveIt 2 或 NEO 的性能基准，也绝不可替代三维 QP 全身控制器、碰撞检测、ISO 10218-1/2:2025 风险评估或硬件急停/STO 回路。
