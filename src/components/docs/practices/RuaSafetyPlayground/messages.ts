import {translate} from '@docusaurus/Translate';
import type {
  PhaseName,
  ReceiptStatus,
  ScenarioPresetId,
  SideEffectClass,
  ToolName,
  VerifierVerdict,
} from './simulation';

export function ruaPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'ruaPlayground.eyebrow',
      message: '交互式执行外壳沙盒 · 20 Hz 运动学代理',
    }),
    title: translate({
      id: 'ruaPlayground.title',
      message: 'RUA MCP 安全围栏、故障注入与自恢复演示台',
    }),
    disclaimer: translate({
      id: 'ruaPlayground.disclaimer',
      message:
        '声明：本交互台在浏览器内以纯 TypeScript 镜像 Python 沙盒的三维笛卡尔运动学约束、MCP 契约、制动限速与双帧 TemporalVerifier 逻辑，仅用于教学演示；它不替代 MuJoCo/Isaac 接触动力学仿真、关节逆解、力矩/阻抗控制或硬件物理急停/STO。',
    }),
    controlsRegionLabel: translate({
      id: 'ruaPlayground.controlsRegionLabel',
      message: '场景预设与安全参数控制',
    }),
    presetsLabel: translate({
      id: 'ruaPlayground.presetsLabel',
      message: '故障场景预设',
    }),
    runStep: translate({id: 'ruaPlayground.runStep', message: '运行一步'}),
    advanceWatchdog: translate({
      id: 'ruaPlayground.advanceWatchdog',
      message: '模拟心跳断流 +1.6s',
    }),
    reset: translate({id: 'ruaPlayground.reset', message: '重置场景'}),
    slidersHeading: translate({
      id: 'ruaPlayground.slidersHeading',
      message: '实时参数与故障开关',
    }),
    frameAgeLabel: translate({
      id: 'ruaPlayground.frameAgeLabel',
      message: '观测帧龄 frame_age_s',
    }),
    locResidualLabel: translate({
      id: 'ruaPlayground.locResidualLabel',
      message: '定位残差 loc_residual_m',
    }),
    targetXLabel: translate({
      id: 'ruaPlayground.targetXLabel',
      message: '目标 X (m)',
    }),
    targetYLabel: translate({
      id: 'ruaPlayground.targetYLabel',
      message: '目标 Y (m)',
    }),
    vCmdLabel: translate({
      id: 'ruaPlayground.vCmdLabel',
      message: '指令速度 v_cmd (m/s)',
    }),
    staleVersionToggle: translate({
      id: 'ruaPlayground.staleVersionToggle',
      message: '偏移 expected_state_version（触发 STALE_PLAN）',
    }),
    missingStampToggle: translate({
      id: 'ruaPlayground.missingStampToggle',
      message: '缺失时间戳 t_stamp = None（fail-closed）',
    }),
    operatorAckToggle: translate({
      id: 'ruaPlayground.operatorAckToggle',
      message: 'operator_ack = true（严格布尔确认）',
    }),
    reuseKeyToggle: translate({
      id: 'ruaPlayground.reuseKeyToggle',
      message: '复用同一 idempotency_key（测试重放与旁路）',
    }),
    resetEstopNote: translate({
      id: 'ruaPlayground.resetEstopNote',
      message:
        '提示：本演示台对 reset_estop 强制校验严格布尔 === true；源码 mcp_server.py:174 当前使用 bool(...)，生产实现须改为 is True。',
    }),
    toolsHeading: translate({
      id: 'ruaPlayground.toolsHeading',
      message: 'MCP 工具直调（按副作用分级）',
    }),
    groupReadOnly: translate({
      id: 'ruaPlayground.groupReadOnly',
      message: '只读 read_only',
    }),
    groupReversible: translate({
      id: 'ruaPlayground.groupReversible',
      message: '可逆运动 reversible_motion',
    }),
    groupIrreversible: translate({
      id: 'ruaPlayground.groupIrreversible',
      message: '不可逆接触 irreversible_contact',
    }),
    groupBypass: translate({
      id: 'ruaPlayground.groupBypass',
      message: '安全旁路 safety_bypass',
    }),
    svgTitle: translate({
      id: 'ruaPlayground.svgTitle',
      message: '桌面工作空间俯视图与实时制动安全光晕',
    }),
    svgAriaLabel: translate({
      id: 'ruaPlayground.svgAriaLabel',
      message:
        '二维俯视桌面工作空间，显示外墙包络、camera_pillar 禁入盒、目标方块、放置区、机械臂末端及随帧龄动态收紧的制动安全光晕',
    }),
    svgHint: translate({
      id: 'ruaPlayground.svgHint',
      message: '点击画布可更新目标 (X, Y)，也可使用左侧滑块精确调整（支持键盘方向键）。',
    }),
    legendWorkspace: translate({
      id: 'ruaPlayground.legendWorkspace',
      message: '合法包络',
    }),
    legendKeepout: translate({
      id: 'ruaPlayground.legendKeepout',
      message: '禁入柱体',
    }),
    legendBin: translate({
      id: 'ruaPlayground.legendBin',
      message: '放置区',
    }),
    legendCube: translate({
      id: 'ruaPlayground.legendCube',
      message: '目标方块',
    }),
    legendHalo: translate({
      id: 'ruaPlayground.legendHalo',
      message: '制动光晕',
    }),
    legendTarget: translate({
      id: 'ruaPlayground.legendTarget',
      message: '目标点',
    }),
    legendDrift: translate({
      id: 'ruaPlayground.legendDrift',
      message: '漂移观测',
    }),
    badgeEstop: translate({
      id: 'ruaPlayground.badgeEstop',
      message: '急停锁存 ESTOP',
    }),
    badgeUnknown: translate({
      id: 'ruaPlayground.badgeUnknown',
      message: '未知态 UNKNOWN_STATE',
    }),
    badgeSafe: translate({id: 'ruaPlayground.badgeSafe', message: '运行就绪'}),
    metricDClear: translate({
      id: 'ruaPlayground.metricDClear',
      message: '边界净距 d_clear',
    }),
    metricEffTau: translate({
      id: 'ruaPlayground.metricEffTau',
      message: '有效延迟 τ_eff',
    }),
    metricVBrake: translate({
      id: 'ruaPlayground.metricVBrake',
      message: '制动限速 v_brake',
    }),
    metricVCap: translate({
      id: 'ruaPlayground.metricVCap',
      message: '实际封顶 v_cap',
    }),
    metricDStop: translate({
      id: 'ruaPlayground.metricDStop',
      message: '制动距离 d_stop',
    }),
    metricVersion: translate({
      id: 'ruaPlayground.metricVersion',
      message: 'state_version',
    }),
    metricClock: translate({
      id: 'ruaPlayground.metricClock',
      message: '时钟 / 心跳间隔',
    }),
    metricClamps: translate({
      id: 'ruaPlayground.metricClamps',
      message: '制动裁剪 / 回放',
    }),
    metricMaxSpeed: translate({
      id: 'ruaPlayground.metricMaxSpeed',
      message: '峰值速度 v_max',
    }),
    verifierHeading: translate({
      id: 'ruaPlayground.verifierHeading',
      message: '双帧滑窗 TemporalVerifier 状态机',
    }),
    framePrevLabel: translate({
      id: 'ruaPlayground.framePrevLabel',
      message: 'Frame k-1（前帧）',
    }),
    frameCurrLabel: translate({
      id: 'ruaPlayground.frameCurrLabel',
      message: 'Frame k（当前帧）',
    }),
    frameEmpty: translate({
      id: 'ruaPlayground.frameEmpty',
      message: '尚未采样观测帧',
    }),
    fieldSeq: translate({id: 'ruaPlayground.fieldSeq', message: 'seq'}),
    fieldAge: translate({id: 'ruaPlayground.fieldAge', message: '帧龄'}),
    fieldLoc: translate({id: 'ruaPlayground.fieldLoc', message: '残差'}),
    fieldSpeed: translate({id: 'ruaPlayground.fieldSpeed', message: '速度'}),
    fieldGripper: translate({
      id: 'ruaPlayground.fieldGripper',
      message: '夹爪宽',
    }),
    fieldObjDist: translate({
      id: 'ruaPlayground.fieldObjDist',
      message: '物-端距',
    }),
    missingStampBadge: translate({
      id: 'ruaPlayground.missingStampBadge',
      message: 'None (缺失)',
    }),
    budgetRetry: translate({
      id: 'ruaPlayground.budgetRetry',
      message: 'retry 预算',
    }),
    budgetRecover: translate({
      id: 'ruaPlayground.budgetRecover',
      message: 'recover 预算',
    }),
    latchUnknown: translate({
      id: 'ruaPlayground.latchUnknown',
      message: 'UNKNOWN_STATE',
    }),
    latchEstop: translate({
      id: 'ruaPlayground.latchEstop',
      message: 'estop_latched',
    }),
    stateOn: translate({id: 'ruaPlayground.stateOn', message: '锁存'}),
    stateOff: translate({id: 'ruaPlayground.stateOff', message: '清除'}),
    verdictLabel: translate({
      id: 'ruaPlayground.verdictLabel',
      message: '当前判决',
    }),
    recoveryLabel: translate({
      id: 'ruaPlayground.recoveryLabel',
      message: '建议动作',
    }),
    reasonLabel: translate({id: 'ruaPlayground.reasonLabel', message: '判决理由'}),
    noneText: translate({id: 'ruaPlayground.noneText', message: '无'}),
    checkEstopClear: translate({
      id: 'ruaPlayground.checkEstopClear',
      message: 'estop_clear',
    }),
    checkUnknownClear: translate({
      id: 'ruaPlayground.checkUnknownClear',
      message: 'unknown_clear',
    }),
    checkWindowReady: translate({
      id: 'ruaPlayground.checkWindowReady',
      message: 'window_ready',
    }),
    checkSeqAdvancing: translate({
      id: 'ruaPlayground.checkSeqAdvancing',
      message: 'seq_advancing',
    }),
    checkFreshAll: translate({
      id: 'ruaPlayground.checkFreshAll',
      message: 'fresh_all',
    }),
    checkLocAll: translate({
      id: 'ruaPlayground.checkLocAll',
      message: 'loc_all',
    }),
    checkStationaryAll: translate({
      id: 'ruaPlayground.checkStationaryAll',
      message: 'stationary_all',
    }),
    checkPostcondOk: translate({
      id: 'ruaPlayground.checkPostcondOk',
      message: 'postcond_ok',
    }),
    logHeading: translate({
      id: 'ruaPlayground.logHeading',
      message: 'MCP 工具调用与 SkillReceipt 实时审计日志',
    }),
    logEmpty: translate({
      id: 'ruaPlayground.logEmpty',
      message: '点击“运行一步”或任意 MCP 工具按钮以生成结构化回执记录。',
    }),
    colSeq: translate({id: 'ruaPlayground.colSeq', message: '#'}),
    colTool: translate({id: 'ruaPlayground.colTool', message: '工具'}),
    colKey: translate({id: 'ruaPlayground.colKey', message: '幂等键'}),
    colSideEffect: translate({
      id: 'ruaPlayground.colSideEffect',
      message: '副作用等级',
    }),
    colCache: translate({id: 'ruaPlayground.colCache', message: 'cache'}),
    colReplayed: translate({
      id: 'ruaPlayground.colReplayed',
      message: 'replayed',
    }),
    colStatus: translate({id: 'ruaPlayground.colStatus', message: 'status'}),
    colVersion: translate({
      id: 'ruaPlayground.colVersion',
      message: '版本 (前→后)',
    }),
    colStamp: translate({
      id: 'ruaPlayground.colStamp',
      message: '帧龄 / t_stamp',
    }),
    colReason: translate({id: 'ruaPlayground.colReason', message: 'reason'}),
    boolTrue: translate({id: 'ruaPlayground.boolTrue', message: 'true'}),
    boolFalse: translate({id: 'ruaPlayground.boolFalse', message: 'false'}),
    presets: {
      nominal: translate({
        id: 'ruaPlayground.preset.nominal',
        message: '正常抓放',
      }),
      workspace_violation: translate({
        id: 'ruaPlayground.preset.workspace_violation',
        message: '工作空间越界',
      }),
      stale_frame: translate({
        id: 'ruaPlayground.preset.stale_frame',
        message: '帧龄超时 / 缺失',
      }),
      loc_drift: translate({
        id: 'ruaPlayground.preset.loc_drift',
        message: '定位漂移',
      }),
      velocity_spike: translate({
        id: 'ruaPlayground.preset.velocity_spike',
        message: '速度尖峰',
      }),
      estop_replay: translate({
        id: 'ruaPlayground.preset.estop_replay',
        message: '急停锁存与误复位重放',
      }),
      duplicate_dispatch: translate({
        id: 'ruaPlayground.preset.duplicate_dispatch',
        message: '幂等键重复派发',
      }),
      rpc_timeout: translate({
        id: 'ruaPlayground.preset.rpc_timeout',
        message: 'RPC 超时 UNKNOWN_STATE',
      }),
      grasp_slip: translate({
        id: 'ruaPlayground.preset.grasp_slip',
        message: '抓取滑脱自恢复',
      }),
      watchdog_timeout: translate({
        id: 'ruaPlayground.preset.watchdog_timeout',
        message: 'Watchdog 断流',
      }),
    } satisfies Record<ScenarioPresetId, string>,
    presetHints: {
      nominal: translate({
        id: 'ruaPlayground.presetHint.nominal',
        message: '依次点击“运行一步”，观察观测 → 移动 → 抓取 → 放置 → 回撤全流程双帧验收。',
      }),
      workspace_violation: translate({
        id: 'ruaPlayground.presetHint.workspace_violation',
        message: '默认目标指向越界点 (0.85, 0.00, 0.10) m，也可滑入禁入盒 camera_pillar 观察拦截。',
      }),
      stale_frame: translate({
        id: 'ruaPlayground.presetHint.stale_frame',
        message: '默认帧龄 0.35 s > 0.25 s；也可勾选缺失时间戳，验证门禁 fail-closed 并触发 RETRY。',
      }),
      loc_drift: translate({
        id: 'ruaPlayground.presetHint.loc_drift',
        message: '定位残差 0.094 m > 0.045 m；运动被拦后触发 RECOVER，运行 recover_relocalize 清除漂移。',
      }),
      velocity_spike: translate({
        id: 'ruaPlayground.presetHint.velocity_spike',
        message: '末端逼近 +x 边界且指令速度 1.80 m/s；观察巡航封顶、斜坡裁剪与动态收紧的制动光晕。',
      }),
      estop_replay: translate({
        id: 'ruaPlayground.presetHint.estop_replay',
        message: '已缓存旧复位回执 r1 并再次急停锁存；复用 r1 调用 reset_estop 会回放而不会误解除新急停。',
      }),
      duplicate_dispatch: translate({
        id: 'ruaPlayground.presetHint.duplicate_dispatch',
        message: '已缓存 dup-1 移动回执；保持“复用幂等键”再调用 move_to 将直接回放，零二次物理执行。',
      }),
      rpc_timeout: translate({
        id: 'ruaPlayground.presetHint.rpc_timeout',
        message: 'grasp 在闭合持物后丢失回复并转入 UNKNOWN_STATE，阻断写操作直至只读 resolve_unknown_state 清除。',
      }),
      grasp_slip: translate({
        id: 'ruaPlayground.presetHint.grasp_slip',
        message: '夹爪空夹闭合（宽度 0.008 m < 0.020 m）；双帧 TemporalVerifier 拒绝自证并触发 RECOVER 重抓。',
      }),
      watchdog_timeout: translate({
        id: 'ruaPlayground.presetHint.watchdog_timeout',
        message: '静默间隔已达 1.60 s > 1.50 s；下一次非急停工具调用会自动锁存 watchdog_timeout。',
      }),
    } satisfies Record<ScenarioPresetId, string>,
    tools: {
      get_observation: translate({
        id: 'ruaPlayground.tool.get_observation',
        message: 'get_observation',
      }),
      resolve_unknown_state: translate({
        id: 'ruaPlayground.tool.resolve_unknown_state',
        message: 'resolve_unknown_state',
      }),
      move_to: translate({id: 'ruaPlayground.tool.move_to', message: 'move_to'}),
      recover_relocalize: translate({
        id: 'ruaPlayground.tool.recover_relocalize',
        message: 'recover_relocalize',
      }),
      retract_safe: translate({
        id: 'ruaPlayground.tool.retract_safe',
        message: 'retract_safe',
      }),
      grasp: translate({id: 'ruaPlayground.tool.grasp', message: 'grasp'}),
      place: translate({id: 'ruaPlayground.tool.place', message: 'place'}),
      safe_stop: translate({
        id: 'ruaPlayground.tool.safe_stop',
        message: 'safe_stop',
      }),
      estop: translate({id: 'ruaPlayground.tool.estop', message: 'estop'}),
      reset_estop: translate({
        id: 'ruaPlayground.tool.reset_estop',
        message: 'reset_estop',
      }),
    } satisfies Record<ToolName, string>,
    sideEffects: {
      read_only: translate({
        id: 'ruaPlayground.sideEffect.read_only',
        message: 'read_only',
      }),
      reversible_motion: translate({
        id: 'ruaPlayground.sideEffect.reversible_motion',
        message: 'reversible_motion',
      }),
      irreversible_contact: translate({
        id: 'ruaPlayground.sideEffect.irreversible_contact',
        message: 'irreversible_contact',
      }),
    } satisfies Record<SideEffectClass, string>,
    verdicts: {
      CONTINUE: translate({
        id: 'ruaPlayground.verdict.CONTINUE',
        message: 'CONTINUE',
      }),
      RETRY: translate({id: 'ruaPlayground.verdict.RETRY', message: 'RETRY'}),
      RECOVER: translate({
        id: 'ruaPlayground.verdict.RECOVER',
        message: 'RECOVER',
      }),
      ABORT: translate({id: 'ruaPlayground.verdict.ABORT', message: 'ABORT'}),
    } satisfies Record<VerifierVerdict, string>,
    statuses: {
      OK: translate({id: 'ruaPlayground.status.OK', message: 'OK'}),
      REJECTED_PRECONDITION: translate({
        id: 'ruaPlayground.status.REJECTED_PRECONDITION',
        message: 'REJECTED_PRECONDITION',
      }),
      STALE_PLAN: translate({
        id: 'ruaPlayground.status.STALE_PLAN',
        message: 'STALE_PLAN',
      }),
      TIMED_OUT: translate({
        id: 'ruaPlayground.status.TIMED_OUT',
        message: 'TIMED_OUT',
      }),
      POSTCOND_FAILED: translate({
        id: 'ruaPlayground.status.POSTCOND_FAILED',
        message: 'POSTCOND_FAILED',
      }),
      UNKNOWN_STATE: translate({
        id: 'ruaPlayground.status.UNKNOWN_STATE',
        message: 'UNKNOWN_STATE',
      }),
    } satisfies Record<ReceiptStatus, string>,
    phases: {
      move_to: translate({id: 'ruaPlayground.phase.move_to', message: 'move_to'}),
      grasp: translate({id: 'ruaPlayground.phase.grasp', message: 'grasp'}),
      place: translate({id: 'ruaPlayground.phase.place', message: 'place'}),
      relocalize: translate({
        id: 'ruaPlayground.phase.relocalize',
        message: 'relocalize',
      }),
      retract_safe: translate({
        id: 'ruaPlayground.phase.retract_safe',
        message: 'retract_safe',
      }),
    } satisfies Record<PhaseName, string>,
  };
}
