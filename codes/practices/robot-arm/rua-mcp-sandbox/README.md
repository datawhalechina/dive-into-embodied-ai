# RUA 机械臂 MCP 沙盒（纯 CPU · 零外部依赖）

本目录提供与 [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 一一对应的**纯 Python 3 标准库**桌面机械臂最小闭环沙盒，无需 GPU、MuJoCo、ROS 2 或外部第三方包即可复现：

- `contracts.py`：MCP 工具 JSON Schema、JSON-RPC 2.0 封包、`SkillRequest` / `SkillReceipt` / 非特权 `ObservationSummary`、副作用分级（`read_only` / `reversible_motion` / `irreversible_contact`）及 `None` 安全时间戳。
- `guardrails.py`：三维工作空间包络与 `camera_pillar` 禁入区、制动距离限速上界（对齐式 `eq:rua-velocity-brake-bound`）、加速度斜坡裁剪、帧龄 `0.25 s` / 定位残差 `0.045 m` 门禁、免节流锁存急停与 `1.5 s` Watchdog。
- `arm_sandbox.py`：20 Hz 确定性桌面抓放运动学仿真、8 类故障注入（`stale_frame`、`loc_drift`、`grasp_slip`、`rpc_timeout`、`workspace_violation`、`velocity_spike`、`estop_inject`、`duplicate_dispatch`）与可审计 JSONL trace。
- `verifier.py`：独立滑窗双帧 `TemporalVerifier`，输出四元判定 `CONTINUE` / `RETRY` / `RECOVER` / `ABORT` 及重试/恢复预算，显式区分 `claimed_done` 与 `false_completion`。
- `mcp_server.py`：单写者 FIFO 串行队列 MCP 服务、`idempotency_key` 持久化去重、`expected_state_version` 乐观锁、`irreversible_contact` 超时转 `UNKNOWN_STATE`、可选 `--stdio` JSON-RPC 2.0 通信循环。
- `run_sandbox.py`：`naive` vs `harness` 全场景确定性对照 CLI。
- `tests/test_rua_sandbox.py`：`unittest` 确定性单元测试。

## 快速运行

在 `codes/practices/robot-arm/rua-mcp-sandbox/` 目录下执行：

```bash
# 1. 运行全部确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行 10 个场景 × (naive, harness) 全量对照
python3 run_sandbox.py --scenario all --mode both

# 3. 导出可审计 JSONL trace 与 summary.json
python3 run_sandbox.py --scenario all --mode both --output-dir outputs/rua-run

# 4. 启动可选 --stdio MCP JSON-RPC 2.0 服务
python3 mcp_server.py --stdio --scenario nominal --seed 0
```

## 验证边界声明

本沙盒为**纯 CPU 三维笛卡尔运动学仿真**，仅用于验证 RUA 执行外壳的协议契约、单写者序列化、硬安全围栏、超时 `UNKNOWN_STATE` 隔离与独立时序评审逻辑。它**不能替代** MuJoCo/Isaac 接触动力学仿真、真实机械臂关节逆解与力矩/阻抗控制、硬件物理急停/STO 或在线多模态大模型评测。
