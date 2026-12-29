# RUA 机械臂 MCP 沙盒（纯 CPU · 零外部依赖）

本目录提供与 [RUA 理论第 2 章：低延迟运行时架构、MCP 工具契约、时序验证器与安全围栏](/docs/foundations/agentic-robotics/rua-runtime-and-safety) 一一对应的**纯 Python 3 标准库**桌面机械臂最小闭环沙盒，无需 GPU、MuJoCo、ROS 2 或外部第三方包即可复现：

- `contracts.py`：MCP 工具 JSON Schema、JSON-RPC 2.0 封包、`SkillRequest` / `SkillReceipt` / 非特权 `ObservationSummary`、副作用分级（`read_only` / `reversible_motion` / `irreversible_contact`）及 `None` 安全时间戳。
- `guardrails.py`：三维工作空间包络与 `camera_pillar` 禁入区、制动距离限速上界（对齐式 `eq:rua-velocity-brake-bound`）、`frame_age_s` 非有限值闭锁校验（`ValueError`）、加速度斜坡裁剪、帧龄 `0.25 s` / 定位残差 `0.045 m` 门禁、免节流锁存急停与 `1.5 s` Watchdog。
- `arm_sandbox.py`：20 Hz 确定性桌面抓放运动学仿真、可选 `injected_frame_age_s`（默认 `0.0`）与 `brake_clamp_events` / `last_brake_info` 记录、8 类故障注入（`stale_frame`、`loc_drift`、`grasp_slip`、`rpc_timeout`、`workspace_violation`、`velocity_spike`、`estop_inject`、`duplicate_dispatch`）与可审计 JSONL trace。
- `verifier.py`：独立滑窗双帧 `TemporalVerifier`，输出四元判定 `CONTINUE` / `RETRY` / `RECOVER` / `ABORT` 及重试/恢复预算，显式区分 `claimed_done` 与 `false_completion`。
- `mcp_server.py`：单写者 FIFO 串行队列 MCP 服务、`idempotency_key` 持久化去重、`expected_state_version` 乐观锁、`irreversible_contact` 超时转 `UNKNOWN_STATE`、可选 `--stdio` JSON-RPC 2.0 通信循环。
- `policy_graph.py`：与故障注入解耦的最小声明式 Policy Graph 多步执行器，含静态拓扑与 `TOOL_SPECS` 白名单校验、语义前置条件拦截、有序回滚边、`UNKNOWN_STATE` 只读重观测路由及 `max_visits` / `max_total_steps` 环路保护。
- `run_sandbox.py`：`naive` vs `harness` 全场景对照 CLI，支持 `--experiment {matrix,frame-age,policy-graph,all}`（默认 `matrix`，保持既有默认输出兼容）。
- `tests/test_rua_sandbox.py`：25 项 `unittest` 确定性单元测试（覆盖原有 17 项核心测试及新增的非零帧龄制动包络与 Policy Graph 编排测试）。

## 快速运行

在 `codes/practices/robot-arm/rua-mcp-sandbox/` 目录下执行：

```bash
# 1. 运行全部 25 项确定性单元测试
python3 -m unittest discover -s tests -v

# 2. 运行默认 10 个场景 × (naive, harness) 全量对照
python3 run_sandbox.py --scenario all --mode both

# 3. 运行非零帧龄制动包络与闭环对照实验
python3 run_sandbox.py --experiment frame-age

# 4. 运行最小 Policy Graph 多步编排 10 场景矩阵
python3 run_sandbox.py --experiment policy-graph

# 5. 一次性运行全部实验（或追加 --json / --output-dir outputs/rua-run）
python3 run_sandbox.py --experiment all --output-dir outputs/rua-run

# 6. 启动可选 --stdio MCP JSON-RPC 2.0 服务
python3 mcp_server.py --stdio --scenario nominal --seed 0
```

## 验证边界声明

本沙盒为**纯 CPU 三维笛卡尔运动学仿真**，仅用于验证 RUA 执行外壳的协议契约、单写者序列化、硬安全围栏、超时 `UNKNOWN_STATE` 隔离与独立时序评审逻辑。它**不能替代** MuJoCo/Isaac 接触动力学仿真、真实机械臂关节逆解与力矩/阻抗控制、硬件物理急停/STO 或在线多模态大模型评测。
