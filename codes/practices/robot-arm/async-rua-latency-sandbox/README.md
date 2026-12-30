# 异步 Action-Stop 解耦 RUA 调度与时延评测沙盒（纯 CPU · 零外部依赖）

本目录提供与 [异步 Action-Stop 解耦 RUA 调度与时延评测沙盒](/docs/practices/robot-arm/async-rua-latency-sandbox) 对应的**纯 Python 3 标准库**教学沙盒（零第三方依赖、无需 GPU、VLM、Isaac Sim 或 MuJoCo），将 [RUA 第 7 章：实时 RUA 架构演进、开源统一 Harness 与动态评测基准](/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks) 中的三代实时架构对比、四档时钟推进倍率 `gamma`（`0` / `1/8` / `1/4` / `1`）与动作-停止异步抢占护栏落为可运行、可断言、可导出 JSONL trace 的确定性闭环：

- `models.py`：声明 `TEACHING_DISCLAIMER`、严格数值校验 `require_finite_number`（拒收 `bool`、`None`、`NaN`、`Inf`）、三类合成架构配置（`serial_blocking` 串行阻塞式 RUA、`offloaded_serial` 3D 感知卸载 + 精简推理、`flash_async_decoupled` FlashRUA 风格动作-停止异步解耦 + 轻量 `QuickSpotter`）、回合延迟分解、时钟耦合漂移、闭式制动距离、`check_spotter_gate` 帧龄/监测超时 `fail-closed` 门禁，以及含 `UNKNOWN_STATE` 隔离与严格 `operator_ack is True` 复位的 `SafetyInterlock`。
- `simulator.py`：默认 `dt_s = 0.01 s`（`100 Hz`）确定性物理仿真器，内置移动目标拦截（四档 `gamma`）、突发危险急停、慢规划器尾部抖动突增与传感帧过期/缺失/未来/超期故障套件，采用单拍内精确常减速度运动学积分，并支持 UTF-8 JSONL 逐拍导出 `write_trace_jsonl`。
- `run_sandbox.py`：一键复现 CLI，支持 `--experiment {serial_vs_async,sudden_hazard_stop,jitter_spike,stale_observation,all}`、`--json` 与 `--trace-out`，文本标题动态读取真实 Python 版本与运行时参数。
- `tests/test_async_rua_latency.py`：12 项确定性 `unittest` 单测（含全部 `.py` 文件 AST 零第三方依赖与禁 `eval`/`exec`/`compile`/`__import__` 审计、严格输入校验、闭式公式与模拟制动一致性、四档 `gamma` 漂移消融、异步急停严格优于串行阻塞与卸载串行、慢规划器尾部抖动隔离、`fail-closed` 与 `UNKNOWN_STATE` 隔离、跨运行比特级确定性及 CLI 导出验证）。

## 快速运行

在 `codes/practices/robot-arm/async-rua-latency-sandbox/` 目录下执行：

```bash
# 1. 运行全部确定性单元测试（含 AST 安全审计）
python3 -m unittest discover -s tests -v

# 2. 一键运行全部 4 类实验
python3 run_sandbox.py --experiment all

# 3. 单独运行指定实验或输出 JSON
python3 run_sandbox.py --experiment serial_vs_async --json
python3 run_sandbox.py --experiment sudden_hazard_stop --json
python3 run_sandbox.py --experiment jitter_spike --json
python3 run_sandbox.py --experiment stale_observation --json

# 4. 导出全部逐拍仿真记录的 JSONL trace
python3 run_sandbox.py --experiment all --trace-out outputs/async_rua_trace.jsonl
```

## 教学免责声明与验证边界

> **重要声明**：本沙盒为**合成确定性教学基准**，所有耗时分项、速度、减速度、帧龄阈值与场景几何均为明确标注的**合成教学占位参数**。本沙盒**不等价亦不冒充**真实 `RUABench` 榜单成绩、`Fast-RUA` / `FlashRUA` / `RUAcc-3D` 论文实测数据，也**绝不可替代**经认证的功能安全控制器、安全 PLC、硬接线 STO / SS1 回路、ISO 10218-1/2:2025 风险评估或真实物理机器人台架压测。
