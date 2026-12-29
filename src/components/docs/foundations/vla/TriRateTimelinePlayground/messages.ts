import {translate} from '@docusaurus/Translate';
import type {ObsFaultMode, PresetId, SafetyState} from './simulation';

export function triRatePlaygroundText() {
  return {
    eyebrow: translate({
      id: 'triRatePlayground.eyebrow',
      message: '交互式三频异步时序模拟器 · 6.0 s 固定种子确定性仿真',
    }),
    title: translate({
      id: 'triRatePlayground.title',
      message: '三频异步推理（1 Hz Agent / 50 Hz VLA / 500 Hz PD）抖动与安全降级模拟器',
    }),
    disclaimer: translate({
      id: 'triRatePlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript 和固定种子 PRNG 运行 6.0 s 概念仿真，严格对齐第 13 章 §6.3 SafetyConfig 默认值与 §5.2 方程，默认 VLA 基线延迟（97 ms）与抖动（20 ms）参考第 10 章论文背景量级；它不代表 Jetson Orin、x86 IPC 或 AMD ROCm 端侧实测基准，也不替代真机实时内核压测与硬件急停/STO。',
    }),
    controlsRegionLabel: translate({
      id: 'triRatePlayground.controlsRegionLabel',
      message: '场景预设与播放控制',
    }),
    presetsLabel: translate({
      id: 'triRatePlayground.presetsLabel',
      message: '预设场景',
    }),
    play: translate({id: 'triRatePlayground.play', message: '播放'}),
    pause: translate({id: 'triRatePlayground.pause', message: '暂停'}),
    stepForward: translate({
      id: 'triRatePlayground.stepForward',
      message: '单步 +0.10 s',
    }),
    resetScenario: translate({
      id: 'triRatePlayground.resetScenario',
      message: '重置场景',
    }),
    slidersHeading: translate({
      id: 'triRatePlayground.slidersHeading',
      message: '延迟、分块与抖动参数',
    }),
    vlmLatencyLabel: translate({
      id: 'triRatePlayground.vlmLatencyLabel',
      message: 'Agent / VLM 思考延迟 (ms)',
    }),
    vlaLatencyLabel: translate({
      id: 'triRatePlayground.vlaLatencyLabel',
      message: 'VLA 基线推理延迟 (ms)',
    }),
    chunkHorizonLabel: translate({
      id: 'triRatePlayground.chunkHorizonLabel',
      message: 'Action Chunk 长度 H (50 Hz 步)',
    }),
    networkJitterLabel: translate({
      id: 'triRatePlayground.networkJitterLabel',
      message: '推理 / 网络尾抖动幅度 (ms)',
    }),
    pdJitterLabel: translate({
      id: 'triRatePlayground.pdJitterLabel',
      message: '500 Hz 调度抖动幅度 (ms)',
    }),
    faultsHeading: translate({
      id: 'triRatePlayground.faultsHeading',
      message: '故障注入与免节流急停',
    }),
    faultAgentDisconnect: translate({
      id: 'triRatePlayground.faultAgentDisconnect',
      message: 'Agent 心跳断连（0–4.8 s，触发 L1）',
    }),
    faultVlaStall: translate({
      id: 'triRatePlayground.faultVlaStall',
      message: 'VLA 短时卡顿（< 0.40 s，可恢复 L2）',
    }),
    faultVlaLongOutage: translate({
      id: 'triRatePlayground.faultVlaLongOutage',
      message: 'VLA 长期断流（≥ 0.40 s，升级锁存 L3）',
    }),
    faultNanChunk: translate({
      id: 'triRatePlayground.faultNanChunk',
      message: '注入 NaN 动作块（t = 2.20 s，锁存 L3）',
    }),
    obsFaultLabel: translate({
      id: 'triRatePlayground.obsFaultLabel',
      message: '观测时间戳故障（t = 2.20–2.30 s，fail-closed）',
    }),
    obsFaultOptions: {
      none: translate({
        id: 'triRatePlayground.obsFault.none',
        message: '正常',
      }),
      stale: translate({
        id: 'triRatePlayground.obsFault.stale',
        message: '超时 >0.25 s',
      }),
      future_skew: translate({
        id: 'triRatePlayground.obsFault.future_skew',
        message: '未来戳 +20 ms',
      }),
    } satisfies Record<ObsFaultMode, string>,
    triggerSafeStop: translate({
      id: 'triRatePlayground.triggerSafeStop',
      message: '在游标处触发 safe_stop（免节流）',
    }),
    triggerEstop: translate({
      id: 'triRatePlayground.triggerEstop',
      message: '在游标处触发 estop（免节流）',
    }),
    resetPanelHeading: translate({
      id: 'triRatePlayground.resetPanelHeading',
      message: '幂等 reset_estop 交互验证',
    }),
    resetKeyLabel: translate({
      id: 'triRatePlayground.resetKeyLabel',
      message: 'idempotency_key',
    }),
    resetOperatorAckLabel: translate({
      id: 'triRatePlayground.resetOperatorAckLabel',
      message: 'operator_ack === true（严格布尔确认）',
    }),
    resetFaultsClearedLabel: translate({
      id: 'triRatePlayground.resetFaultsClearedLabel',
      message: 'all_faults_cleared === true（故障已清除）',
    }),
    resetSendBtn: translate({
      id: 'triRatePlayground.resetSendBtn',
      message: '在游标处发送 reset_estop',
    }),
    resetNote: translate({
      id: 'triRatePlayground.resetNote',
      message:
        '提示：复位时清空旧 chunk 缓冲并先退回 L2 等待新块；复用已缓存键会直接回放旧回执，不会解除新触发的急停。',
    }),
    kpiRatiosLabel: translate({
      id: 'triRatePlayground.kpiRatiosLabel',
      message: 'L0–L3 状态占比（3000 拍）',
    }),
    kpiTransitionsUnit: translate({
      id: 'triRatePlayground.kpiTransitionsUnit',
      message: '次状态转移',
    }),
    kpiVlaLatencyLabel: translate({
      id: 'triRatePlayground.kpiVlaLatencyLabel',
      message: 'VLA P50 / P99 / Max',
    }),
    kpiJitterRatioLabel: translate({
      id: 'triRatePlayground.kpiJitterRatioLabel',
      message: '尾抖动比 P99 / P50',
    }),
    kpiPdBudgetLabel: translate({
      id: 'triRatePlayground.kpiPdBudgetLabel',
      message: '500 Hz 最坏耗时 / 预算',
    }),
    kpiPdJitterLabel: translate({
      id: 'triRatePlayground.kpiPdJitterLabel',
      message: '500 Hz 峰峰抖动 J_pd',
    }),
    kpiRtcMarginLabel: translate({
      id: 'triRatePlayground.kpiRtcMarginLabel',
      message: 'RTC 平均 d / 余量 H−s',
    }),
    kpiSpscLabel: translate({
      id: 'triRatePlayground.kpiSpscLabel',
      message: 'SPSC 交接 / 急停旁路',
    }),
    budgetPassTag: translate({
      id: 'triRatePlayground.budgetPassTag',
      message: '预算内',
    }),
    budgetFailTag: translate({
      id: 'triRatePlayground.budgetFailTag',
      message: '超预算',
    }),
    timelineHeading: translate({
      id: 'triRatePlayground.timelineHeading',
      message: '三频异步时序轨道与 Triple-Buffer SPSC 交接（0–6 s）',
    }),
    timelineAriaLabel: translate({
      id: 'triRatePlayground.timelineAriaLabel',
      message:
        '三轨异步时序图，依次展示 Agent 1 Hz 心跳与思考条块、VLA 50 Hz 推理条块与 SPSC 槽位切换、以及 PD 500 Hz 四级安全状态色带',
    }),
    timelineHint: translate({
      id: 'triRatePlayground.timelineHint',
      message: '点击时间轴任意位置或拖动下方滑块可检视任意时刻的快照与 SPSC 槽位。',
    }),
    trackAgentLabel: translate({
      id: 'triRatePlayground.trackAgentLabel',
      message: 'Agent 1 Hz',
    }),
    trackVlaLabel: translate({
      id: 'triRatePlayground.trackVlaLabel',
      message: 'VLA 50 Hz',
    }),
    trackPdLabel: translate({
      id: 'triRatePlayground.trackPdLabel',
      message: 'PD 500 Hz',
    }),
    spscHeading: translate({
      id: 'triRatePlayground.spscHeading',
      message: '游标时刻 Triple-Buffer SPSC 槽位（零锁三元排列）',
    }),
    spscRoleRead: translate({
      id: 'triRatePlayground.spscRoleRead',
      message: 'READ（PD 独占）',
    }),
    spscRoleWrite: translate({
      id: 'triRatePlayground.spscRoleWrite',
      message: 'WRITE（VLA 独占）',
    }),
    spscRoleReady: translate({
      id: 'triRatePlayground.spscRoleReady',
      message: 'READY（交接槽）',
    }),
    bufferHeading: translate({
      id: 'triRatePlayground.bufferHeading',
      message: '当前 Chunk 剩余步数缓冲（耗尽即进 L2）',
    }),
    bufferAriaLabel: translate({
      id: 'triRatePlayground.bufferAriaLabel',
      message: '随时间变化的 VLA 动作块剩余步数曲线，标注触发阈值 s 与零余量耗尽警戒线',
    }),
    curvesHeading: translate({
      id: 'triRatePlayground.curvesHeading',
      message: '关节目标、限速速度与安全阻尼接管曲线',
    }),
    curvesAriaLabel: translate({
      id: 'triRatePlayground.curvesAriaLabel',
      message:
        '三条同步子曲线：关节参考与输出位置 q_ref / q_cmd、限速输出速度 dq_cmd 与 L0/L1 限速虚线、以及 kp_scale 和 kd_scale 阻尼接管阶跃',
    }),
    cursorLabel: translate({
      id: 'triRatePlayground.cursorLabel',
      message: '时间游标检视 (s)',
    }),
    legendAgentOk: translate({
      id: 'triRatePlayground.legendAgentOk',
      message: 'Agent 心跳 / 规划',
    }),
    legendAgentDrop: translate({
      id: 'triRatePlayground.legendAgentDrop',
      message: 'Agent 丢包 / 断连',
    }),
    legendVlaOk: translate({
      id: 'triRatePlayground.legendVlaOk',
      message: 'VLA 正常完成',
    }),
    legendVlaLate: translate({
      id: 'triRatePlayground.legendVlaLate',
      message: 'VLA 延迟超 H−s（斜线）',
    }),
    legendVlaFault: translate({
      id: 'triRatePlayground.legendVlaFault',
      message: 'VLA 卡顿 / NaN / 断流',
    }),
    legendQRef: translate({
      id: 'triRatePlayground.legendQRef',
      message: '参考 q_ref（虚线）',
    }),
    legendQCmd: translate({
      id: 'triRatePlayground.legendQCmd',
      message: '限速 q_cmd（实线）',
    }),
    legendKp: translate({
      id: 'triRatePlayground.legendKp',
      message: 'kp_scale（实线）',
    }),
    legendKd: translate({
      id: 'triRatePlayground.legendKd',
      message: 'kd_scale（虚线）',
    }),
    snapTime: translate({id: 'triRatePlayground.snapTime', message: '时刻'}),
    snapState: translate({id: 'triRatePlayground.snapState', message: '安全态'}),
    snapPosVel: translate({
      id: 'triRatePlayground.snapPosVel',
      message: 'q_cmd / dq_cmd',
    }),
    snapGains: translate({
      id: 'triRatePlayground.snapGains',
      message: 'kp / kd 系数',
    }),
    snapBuffer: translate({
      id: 'triRatePlayground.snapBuffer',
      message: 'chunk 余量',
    }),
    snapAges: translate({
      id: 'triRatePlayground.snapAges',
      message: 'obs / chunk / agent 龄',
    }),
    invalidBadge: translate({
      id: 'triRatePlayground.invalidBadge',
      message: '非法 (fail-closed)',
    }),
    transitionsHeading: translate({
      id: 'triRatePlayground.transitionsHeading',
      message: '可审计安全状态转移事件表',
    }),
    transitionsEmpty: translate({
      id: 'triRatePlayground.transitionsEmpty',
      message: '全程保持 L0_NOMINAL 稳态，无降级或急停状态转移。',
    }),
    colIdx: translate({id: 'triRatePlayground.colIdx', message: '#'}),
    colTime: translate({id: 'triRatePlayground.colTime', message: 't (s)'}),
    colTransition: translate({
      id: 'triRatePlayground.colTransition',
      message: '转移 (前 → 后)',
    }),
    colReason: translate({id: 'triRatePlayground.colReason', message: 'reason'}),
    colBypass: translate({
      id: 'triRatePlayground.colBypass',
      message: 'bypass_throttle',
    }),
    colGains: translate({
      id: 'triRatePlayground.colGains',
      message: 'kp / kd',
    }),
    colAges: translate({
      id: 'triRatePlayground.colAges',
      message: 'obs / chunk (ms)',
    }),
    colRem: translate({id: 'triRatePlayground.colRem', message: '余量步'}),
    resetLogHeading: translate({
      id: 'triRatePlayground.resetLogHeading',
      message: 'reset_estop 幂等复位回执审计表',
    }),
    resetLogEmpty: translate({
      id: 'triRatePlayground.resetLogEmpty',
      message: '当前无复位调用；可在左侧面板或选择“NaN/硬急停旁路与幂等复位”场景体验。',
    }),
    colKey: translate({
      id: 'triRatePlayground.colKey',
      message: 'idempotency_key',
    }),
    colAck: translate({
      id: 'triRatePlayground.colAck',
      message: 'ack===true',
    }),
    colCleared: translate({
      id: 'triRatePlayground.colCleared',
      message: 'cleared===true',
    }),
    colAccepted: translate({
      id: 'triRatePlayground.colAccepted',
      message: 'accepted',
    }),
    colReplayed: translate({
      id: 'triRatePlayground.colReplayed',
      message: 'replayed',
    }),
    colCachedState: translate({
      id: 'triRatePlayground.colCachedState',
      message: '缓存 state_after',
    }),
    colLiveState: translate({
      id: 'triRatePlayground.colLiveState',
      message: '实时状态',
    }),
    boolTrue: translate({id: 'triRatePlayground.boolTrue', message: 'true'}),
    boolFalse: translate({id: 'triRatePlayground.boolFalse', message: 'false'}),
    presets: {
      nominal: translate({
        id: 'triRatePlayground.preset.nominal',
        message: '稳态运行',
      }),
      rtc_low_margin: translate({
        id: 'triRatePlayground.preset.rtc_low_margin',
        message: 'RTC 低余量',
      }),
      agent_stale_l1: translate({
        id: 'triRatePlayground.preset.agent_stale_l1',
        message: 'Agent 超时限速 L1',
      }),
      vla_underrun_l2: translate({
        id: 'triRatePlayground.preset.vla_underrun_l2',
        message: 'VLA chunk 耗尽降级 L2',
      }),
      timeout_latch_l3: translate({
        id: 'triRatePlayground.preset.timeout_latch_l3',
        message: '断流超时锁存 L3',
      }),
      nan_estop_reset: translate({
        id: 'triRatePlayground.preset.nan_estop_reset',
        message: 'NaN/硬急停旁路与幂等复位',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      nominal: translate({
        id: 'triRatePlayground.presetHint.nominal',
        message:
          '默认 VLA 延迟 97 ms（参考第 10 章 π₀.₅ RTC 背景量级）、非对称尾抖动幅值 20 ms（偏移 −4 至 +20 ms，即 [−0.2, +1.0] × 幅值，含约 10% [+0.55, +1.0] 正向重尾）、500 Hz 调度抖动 0.15 ms（范围 [0, +0.15] ms）、H = 25，SPSC 三缓冲平稳交接，全程保持 L0_NOMINAL。',
      }),
      rtc_low_margin: translate({
        id: 'triRatePlayground.presetHint.rtc_low_margin',
        message:
          'H = 14、s = 7（余量 H−s = 7），基线 140 ms 加幅值 65 ms 的非对称尾抖动（−13 至 +65 ms，即 [−0.2, +1.0] × 幅值，约 10% [+0.55, +1.0] 正向重尾尖峰）与 [0, +0.35] ms 非负调度抖动，使 d 逼近并突破余量，触发可恢复的 L2 减速与 1.5× 阻尼增强。',
      }),
      agent_stale_l1: translate({
        id: 'triRatePlayground.presetHint.agent_stale_l1',
        message:
          'Agent 心跳自 0 s 后断开至 4.8 s；2.5 s 超时后降级至 L1_AGENT_STALE，关节速度被钳位在 ±1.0 rad/s（0.5× 限速），恢复后自动回 L0。',
      }),
      vla_underrun_l2: translate({
        id: 'triRatePlayground.presetHint.vla_underrun_l2',
        message:
          't = 1.95 s 注入 VLA 短时卡顿，chunk 年龄超过 0.35 s 触发 L2_VLA_UNDERRUN（每拍 0.85× 速度衰减、kd = 1.5×），并在 0.40 s 超时前平滑恢复 L0。',
      }),
      timeout_latch_l3: translate({
        id: 'triRatePlayground.presetHint.timeout_latch_l3',
        message:
          't = 2.00 s 起 VLA 长期断流；先经 L2 减速维持，持续达到 max_underrun_s = 0.40 s 后升级并锁存 L3_SAFE_DAMP_ESTOP（kp = 0、kd = 1.0）。',
      }),
      nan_estop_reset: translate({
        id: 'triRatePlayground.presetHint.nan_estop_reset',
        message:
          't = 2.20 s 注入 NaN 动作块立即旁路锁存 L3；随后演示 rst-0（缺人工确认拒绝）、rst-0 重放（不解除锁存）与 rst-1 复位（先退回 L2 再等新块回 L0）。',
      }),
    } satisfies Record<PresetId, string>,
    stateShort: {
      L0_NOMINAL: translate({
        id: 'triRatePlayground.stateShort.L0',
        message: 'L0 稳态',
      }),
      L1_AGENT_STALE: translate({
        id: 'triRatePlayground.stateShort.L1',
        message: 'L1 限速',
      }),
      L2_VLA_UNDERRUN: translate({
        id: 'triRatePlayground.stateShort.L2',
        message: 'L2 衰减',
      }),
      L3_SAFE_DAMP_ESTOP: translate({
        id: 'triRatePlayground.stateShort.L3',
        message: 'L3 锁存急停',
      }),
    } satisfies Record<SafetyState, string>,
  };
}
