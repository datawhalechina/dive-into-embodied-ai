# 单关节执行器系统辨识（SysID）与残差校准沙盒（纯 CPU · 零外部依赖）

本目录提供与 [单关节执行器系统辨识（SysID）与残差校准沙盒](/docs/practices/quadruped/sim2real-guide/sysid-sandbox) 配套的**纯 Python 3 标准库**教学沙盒，无需 GPU、MuJoCo、NumPy 或任何第三方包，在任意 CPU 上即可复现输出轴 1-DoF QDD/直流执行器的惯量/阻尼/库仑摩擦与纯滞后辩识全流程。

## 运行环境与依赖边界

- **已验证环境**：Python `3.14.5`（macOS / 纯 CPU；代码仅使用 Python 3 标准库：`argparse`、`collections`、`dataclasses`、`json`、`math`、`pathlib`、`random`、`sys`、`typing` 等）。
- **零第三方依赖与安全审计**：`tests/test_sysid_sandbox.py` 通过 AST 静态扫描强制校验所有模块仅导入 `sys.stdlib_module_names` 与本地模块，严禁导入 `importlib` 或调用 `eval` / `exec` / `compile` / `__import__`。
- **验证边界**：全部默认预设均为**理想化教学代理参数**（非实体电机测功台架实测值）。本沙盒仅用于演示输出轴 SysID 数学方法与诊断流程，**不能替代**全身多刚体惯性耦合辨识、浮动基接触建模、齿轮背隙/柔轮弹性辨识、反电动势电压跌落/温漂评估或真机台架安全验收。

## 模块说明

| 文件 | 职责 | 关键接口 |
| :--- | :--- | :--- |
| `actuator_model.py` | 1-DoF 执行器真实代理模型 $J\ddot{q}+b\dot{q}+\tau_c\tanh(\dot{q}/v_0)=\tau_{\mathrm{eff}}$、FIFO 离散延迟队列（容量 `d_ticks + 1`）、转矩饱和、子步 RK4（ZOH）、确定性噪声及激励/留出轨迹生成器 | `ActuatorParams`、`DiscreteDelayQueue`、`rk4_step_zoh`、`simulate_actuator` |
| `sysid.py` | 中心差分角加速度、ZOH 中点力矩对齐、非饱和掩码过滤、列归一化回归子、纯标准库 `3×3` 对称 Jacobi 特征分解（尺度无关条件数 $\kappa$）、部分主元高斯消元岭回归、统一窗口 `[d_max+1, N-2]` 延迟扫描与 4 组标准实验 | `jacobi_eigenvalues_3x3`、`solve_linear_3x3`、`fit_ridge_for_delay`、`sweep_delay_and_identify`、`run_experiment` |
| `run_sandbox.py` | CLI 入口，支持 `--experiment {nominal_id,delay_mismatch,friction_saturation,excitation_poor,all}`、`--json` 与确定性逐拍 JSONL 导出 `--trace-out`；表头由运行时参数动态格式化 | `main`、`result_to_dict`、`format_human_report` |
| `tests/test_sysid_sandbox.py` | 10 项确定性 `unittest`：AST 安全审计、Jacobi 谱与岭回归解析核对、FIFO/饱和边界、输入合法性拒收、4 组实验诊断与比特级 CLI 确定性 | `TestPureStdlibAndSecurity`、`TestNumericalPrimitives`、`TestSysIdExperiments`、`TestDeterminismAndCLI` |

## 快速复现命令

在 `codes/practices/quadruped/sysid-actuator-sandbox/` 目录下执行：

```bash
# 1. 运行全部确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行全部 4 组标准实验（人类可读动态表头报告）
python3 run_sandbox.py --experiment all

# 3. 导出严格有限 JSON 结果（禁止 NaN/Inf）
python3 run_sandbox.py --experiment nominal_id --json

# 4. 导出确定性逐拍留出集 JSONL 追踪
python3 run_sandbox.py --experiment all --trace-out outputs/sysid_trace.jsonl
```

JSONL 每行包含 `experiment`、`tick`、`t`、`q_ref`、`dq_ref`、`q`、`dq`、`tau_cmd`、`tau_eff`、`tau_eff_mid`、`tau_pred_before`、`tau_pred_after`、`residual`（定义为 `tau_eff_mid - tau_pred_after`）与 `saturated`（标记该对齐区间 `[k-1, k]` 是否发生饱和）。

## 实测输出摘要

实测环境：`Python 3.14.5`，`python3 -m unittest discover -s tests -v` 输出 **`Ran 10 tests in 0.918s` / `OK`**。

`python3 run_sandbox.py --experiment all`（统一 `dt=0.0050 s`、`substeps=8`、`N_id=1000`、`d_max=6`、`lambda=1.0e-06`、`v0=0.080 rad/s`、`kappa_warn=30.0`）实测汇总如下：

| 实验 | 真值 `(J, b, tau_c, d, tau_max)` | 辨识结果 `(J_hat, b_hat, tc_hat, d_hat)` | `kappa` | `calibrated` | 留出集残差能量变化 | 闭环 `q RMSE` 变化 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `nominal_id` | `(0.032, 0.18, 0.35, 2, 8.0)` | `(0.03203, 0.18210, 0.34521, 2)` | `3.174` | `True` | `212.7033 → 0.3451`（`-99.84%`） | `0.04323 → 0.00255 rad`（`-94.11%`） |
| `delay_mismatch` | `(0.032, 0.18, 0.35, 3, 8.0)` | `(0.03198, 0.18208, 0.34514, 3)` | `3.140` | `True` | `229.0927 → 0.3674`（`-99.84%`） | `0.04395 → 0.00285 rad`（`-93.53%`） |
| `friction_saturation` | `(0.032, 0.22, 0.72, 1, 2.2)` | `(0.03210, 0.22510, 0.70854, 1)` | `3.389` | `True` | `461.7735 → 0.5007`（`-99.89%`） | `0.07036 → 0.00205 rad`（`-97.08%`） |
| `excitation_poor` | `(0.032, 0.18, 0.35, 1, 8.0)` | `(0.01095, 0.00565, 0.49051, 0)` | **`35.878`** | **`False`** | `203.5508 → 188.7735`（`-7.26%`） | `0.04297 → 0.03868 rad`（`-9.99%`） |

关键诊断对照：
- `delay_mismatch`：朴素固定 `d=0` 仅得 `J=0.03507, b=0.05477, tau_c=0.45161, RMSE=0.14244`；统一窗口扫描精准锁定 `d_hat=3`（`15.0 ms`），`RMSE=0.02893`。
- `friction_saturation`：`211/1000` 拍（`21.1%`）触发 `±2.20 N·m` 饱和，配对掩码剔除 `221/992` 拍；未掩码回归严重偏置至 `J=0.04161, b=0.48996, tau_c=0.50894, RMSE=0.64958`，掩码后收敛至 `J=0.03210, b=0.22510, tau_c=0.70854, RMSE=0.03947`。
- `excitation_poor`：尽管训练内拟合 `RMSE` 仅 `0.01913`，但 `kappa=35.878 > 30.0` 触发 `HIGH_CONDITION_NUMBER` 告警并拒绝标记为已标定，留出集闭环速度 `dq RMSE` 从 `0.47977` 恶化至 `0.54266 rad/s`。
