import {translate} from '@docusaurus/Translate';
import type {PresetId, ProfileName, TimingModeName, TracePhase} from './simulation';

export function asyncRuaLatencyPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'asyncRuaLatencyPlayground.eyebrow',
      message: '交互式异步 RUA 时延与急停演示台 · 纯 TypeScript 100 Hz 确定性镜像',
    }),
    title: translate({
      id: 'asyncRuaLatencyPlayground.title',
      message: '异步 Action-Stop 解耦 RUA 时延与急停制动演示台',
    }),
    disclaimer: translate({
      id: 'asyncRuaLatencyPlayground.disclaimer',
      message:
        '合成教学参数免责声明：本演示台 1:1 镜像纯 Python 沙盒（100 Hz，合成占位参数），仅用于直观理解调度拓扑、时钟倍率 γ、尾部抖动隔离与 fail-closed 互锁；绝不等价或冒充官方 RUABench 榜单、论文实测耗时、真实 GPU/VLM 延迟，亦绝不可替代认证安全 PLC 或硬接线 STO/SS1 回路。',
    }),
    controlsRegionLabel: translate({
      id: 'asyncRuaLatencyPlayground.controlsRegionLabel',
      message: '异步 RUA 预设场景、播放与参数控制',
    }),
    presetsLabel: translate({
      id: 'asyncRuaLatencyPlayground.presetsLabel',
      message: '4 组可复现教学预设',
    }),
    resetPreset: translate({
      id: 'asyncRuaLatencyPlayground.resetPreset',
      message: '重置当前预设',
    }),
    presets: {
      serial_vs_async: translate({
        id: 'asyncRuaLatencyPlayground.preset.serialVsAsync',
        message: '时钟倍率消融 serial_vs_async',
      }),
      sudden_hazard_stop: translate({
        id: 'asyncRuaLatencyPlayground.preset.suddenHazardStop',
        message: '突发危险急停 sudden_hazard_stop',
      }),
      jitter_spike: translate({
        id: 'asyncRuaLatencyPlayground.preset.jitterSpike',
        message: '尾部抖动隔离 jitter_spike',
      }),
      stale_observation: translate({
        id: 'asyncRuaLatencyPlayground.preset.staleObservation',
        message: '过期帧 fail-closed stale_observation',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      serial_vs_async: translate({
        id: 'asyncRuaLatencyPlayground.presetHint.serialVsAsync',
        message:
          '对比四档时钟推进倍率 γ（0 / 1/8 / 1/4 / 1）：Offline (0×) 暂停物理时钟，三架构看似打平；切到 Online-Real-Time (1×) 后，serial_blocking 累计 10.710 s 空闲漂移导致目标逃逸，而 flash_async_decoupled 仅 0.080 s 漂移快速截获。',
      }),
      sudden_hazard_stop: translate({
        id: 'asyncRuaLatencyPlayground.presetHint.suddenHazardStop',
        message:
          '末端以 0.40 m/s 巡航并于 t = 0.50 s（x = 0.20 m）遭遇危险墙 x_hazard = 0.36 m：即便架构 C 慢规划思考更慢（0.45 s vs 0.22 s），QuickSpotter 异步旁路仍将反应延迟压至 0.080 s（d_stop = 0.082 m，零越界），而两条耦合架构均超调越界。',
      }),
      jitter_spike: translate({
        id: 'asyncRuaLatencyPlayground.presetHint.jitterSpike',
        message:
          '向慢规划器注入 +1.20 s 尾部延迟尖峰：serial_blocking 与 offloaded_serial 的反应延迟同步暴涨 +1.20 s（超调恶化至 0.990 m 与 0.530 m），而 flash_async_decoupled 因停止路径解耦仍严格保持 0.080 s / 0.082 m 零越界。',
      }),
      stale_observation: translate({
        id: 'asyncRuaLatencyPlayground.presetHint.staleObservation',
        message:
          '当 QuickSpotter 读到过期帧（0.30 s > 0.25 s）、缺失/未来时间戳或监测超时，门禁必须立即 fail-closed 下发 SAFE_STOP（闭环仅 0.030 s 反应即进入制动），并在不可逆接触下锁存 UNKNOWN_STATE；下方可演练严格 operator_ack === true 与防重放复位。',
      }),
    } satisfies Record<PresetId, string>,
    archNames: {
      serial_blocking: translate({
        id: 'asyncRuaLatencyPlayground.arch.serialBlocking',
        message: '架构 A · 串行阻塞',
      }),
      offloaded_serial: translate({
        id: 'asyncRuaLatencyPlayground.arch.offloadedSerial',
        message: '架构 B · 3D 卸载串行',
      }),
      flash_async_decoupled: translate({
        id: 'asyncRuaLatencyPlayground.arch.flashAsyncDecoupled',
        message: '架构 C · 异步解耦 + QuickSpotter',
      }),
    } satisfies Record<ProfileName, string>,
    archLine1: {
      serial_blocking: translate({
        id: 'asyncRuaLatencyPlayground.archLine1.serialBlocking',
        message: '架构 A',
      }),
      offloaded_serial: translate({
        id: 'asyncRuaLatencyPlayground.archLine1.offloadedSerial',
        message: '架构 B',
      }),
      flash_async_decoupled: translate({
        id: 'asyncRuaLatencyPlayground.archLine1.flashAsyncDecoupled',
        message: '架构 C',
      }),
    } satisfies Record<ProfileName, string>,
    archLine2: {
      serial_blocking: translate({
        id: 'asyncRuaLatencyPlayground.archLine2.serialBlocking',
        message: '串行阻塞',
      }),
      offloaded_serial: translate({
        id: 'asyncRuaLatencyPlayground.archLine2.offloadedSerial',
        message: '3D 卸载',
      }),
      flash_async_decoupled: translate({
        id: 'asyncRuaLatencyPlayground.archLine2.flashAsyncDecoupled',
        message: '异步+QS',
      }),
    } satisfies Record<ProfileName, string>,
    archTopologySync: translate({
      id: 'asyncRuaLatencyPlayground.archTopology.sync',
      message: '同步耦合停止路径',
    }),
    archTopologyAsync: translate({
      id: 'asyncRuaLatencyPlayground.archTopology.async',
      message: 'QuickSpotter 旁路解耦',
    }),
    timingModes: {
      Offline: translate({
        id: 'asyncRuaLatencyPlayground.timingMode.offline',
        message: 'Offline (0×)',
      }),
      'Online-Slow': translate({
        id: 'asyncRuaLatencyPlayground.timingMode.onlineSlow',
        message: 'Online-Slow (1/8×)',
      }),
      'Online-Medium': translate({
        id: 'asyncRuaLatencyPlayground.timingMode.onlineMedium',
        message: 'Online-Medium (1/4×)',
      }),
      'Online-Real-Time': translate({
        id: 'asyncRuaLatencyPlayground.timingMode.onlineRealTime',
        message: 'Online-Real-Time (1×)',
      }),
    } satisfies Record<TimingModeName, string>,
    phaseNames: {
      agent_wait_idle: translate({
        id: 'asyncRuaLatencyPlayground.phase.agentWaitIdle',
        message: '推理阻塞等待',
      }),
      sync_exec: translate({
        id: 'asyncRuaLatencyPlayground.phase.syncExec',
        message: '同步段执行',
      }),
      primitive_dispatch: translate({
        id: 'asyncRuaLatencyPlayground.phase.primitiveDispatch',
        message: '首次原语派发',
      }),
      async_micro_action: translate({
        id: 'asyncRuaLatencyPlayground.phase.asyncMicroAction',
        message: '异步微动作流',
      }),
      cruise: translate({
        id: 'asyncRuaLatencyPlayground.phase.cruise',
        message: '巡航推进',
      }),
      reaction_coast: translate({
        id: 'asyncRuaLatencyPlayground.phase.reactionCoast',
        message: '未制动滑行',
      }),
      braking: translate({
        id: 'asyncRuaLatencyPlayground.phase.braking',
        message: '常减速度制动',
      }),
      stale_frame: translate({
        id: 'asyncRuaLatencyPlayground.phase.staleFrame',
        message: '过期帧',
      }),
      missing_stamp: translate({
        id: 'asyncRuaLatencyPlayground.phase.missingStamp',
        message: '缺失时间戳',
      }),
      future_stamp: translate({
        id: 'asyncRuaLatencyPlayground.phase.futureStamp',
        message: '未来时间戳',
      }),
      spotter_timeout: translate({
        id: 'asyncRuaLatencyPlayground.phase.spotterTimeout',
        message: '监测超时',
      }),
    } satisfies Record<TracePhase, string>,
    badgeSafeAsync: translate({
      id: 'asyncRuaLatencyPlayground.badge.safeAsync',
      message: '异步急停守住边界',
    }),
    badgeFailClosed: translate({
      id: 'asyncRuaLatencyPlayground.badge.failClosed',
      message: '帧龄门禁 fail-closed',
    }),
    badgeOfflineIllusion: translate({
      id: 'asyncRuaLatencyPlayground.badge.offlineIllusion',
      message: 'Offline 暂停幻觉（γ = 0）',
    }),
    badgeAsyncViolated: translate({
      id: 'asyncRuaLatencyPlayground.badge.asyncViolated',
      message: '裕度超限 · 请检视帧龄',
    }),
    transportPlay: translate({
      id: 'asyncRuaLatencyPlayground.transport.play',
      message: '播放',
    }),
    transportPause: translate({
      id: 'asyncRuaLatencyPlayground.transport.pause',
      message: '暂停',
    }),
    transportStep: translate({
      id: 'asyncRuaLatencyPlayground.transport.step',
      message: '单步',
    }),
    transportFastForward: translate({
      id: 'asyncRuaLatencyPlayground.transport.fastForward',
      message: '快进 +0.25 s',
    }),
    transportScrubLabel: translate({
      id: 'asyncRuaLatencyPlayground.transport.scrubLabel',
      message: '同步墙钟时间轴',
    }),
    transportCursorFmt: translate({
      id: 'asyncRuaLatencyPlayground.transport.cursorFmt',
      message: 't = {cur} / {end} s',
    }),
    paramsHeading: translate({
      id: 'asyncRuaLatencyPlayground.params.heading',
      message: '调度与门禁交互参数',
    }),
    gammaLabel: translate({
      id: 'asyncRuaLatencyPlayground.params.gammaLabel',
      message: 'RUABench 时钟推进倍率 γ',
    }),
    gammaHint: translate({
      id: 'asyncRuaLatencyPlayground.params.gammaHint',
      message: '决定推理等待期间物理世界推进比例 Δt_idle = γ · T_wall^agent（在 serial_vs_async 中生效）。',
    }),
    inferenceScaleLabel: translate({
      id: 'asyncRuaLatencyPlayground.params.inferenceScaleLabel',
      message: '慢规划推理周期倍率',
    }),
    inferenceScaleValueFmt: translate({
      id: 'asyncRuaLatencyPlayground.params.inferenceScaleValueFmt',
      message: '{val}×',
    }),
    plannerJitterLabel: translate({
      id: 'asyncRuaLatencyPlayground.params.plannerJitterLabel',
      message: '慢规划尾部抖动突增 T_jitter',
    }),
    maxFrameAgeLabel: translate({
      id: 'asyncRuaLatencyPlayground.params.maxFrameAgeLabel',
      message: '传感帧龄上限 max_frame_age',
    }),
    injectedFrameAgeLabel: translate({
      id: 'asyncRuaLatencyPlayground.params.injectedFrameAgeLabel',
      message: '注入观测帧龄 a_spot',
    }),
    secondsFmt: translate({
      id: 'asyncRuaLatencyPlayground.unit.secondsFmt',
      message: '{val} s',
    }),
    metersFmt: translate({
      id: 'asyncRuaLatencyPlayground.unit.metersFmt',
      message: '{val} m',
    }),
    mpsFmt: translate({
      id: 'asyncRuaLatencyPlayground.unit.mpsFmt',
      message: '{val} m/s',
    }),
    echoHeading: translate({
      id: 'asyncRuaLatencyPlayground.echo.heading',
      message: '三架构实时参数回显（T_wall^agent · d_stop · 帧龄差值）',
    }),
    echoTwallLabel: translate({
      id: 'asyncRuaLatencyPlayground.echo.twallLabel',
      message: 'T_wall^agent',
    }),
    echoDstopLabel: translate({
      id: 'asyncRuaLatencyPlayground.echo.dstopLabel',
      message: 'd_stop',
    }),
    echoFrameDeltaLabel: translate({
      id: 'asyncRuaLatencyPlayground.echo.frameDeltaLabel',
      message: '帧龄差 (a_spot − max)',
    }),
    echoFramePass: translate({
      id: 'asyncRuaLatencyPlayground.echo.framePass',
      message: '新鲜放行',
    }),
    echoFrameStale: translate({
      id: 'asyncRuaLatencyPlayground.echo.frameStale',
      message: '超限 SAFE_STOP',
    }),
    panel1Heading: translate({
      id: 'asyncRuaLatencyPlayground.panel1.heading',
      message: '面板 1：三代架构并发时间轴与联动 1D 物理轨道',
    }),
    panel1BadgeMoving: translate({
      id: 'asyncRuaLatencyPlayground.panel1.badgeMoving',
      message: '100 Hz · 移动目标追踪',
    }),
    panel1BadgeHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel1.badgeHazard',
      message: '100 Hz · t = 0.50 s 突发危险',
    }),
    panel1Aria: translate({
      id: 'asyncRuaLatencyPlayground.panel1.aria',
      message:
        '三代架构并发时间轴与联动 1D 物理轨道交互图，包含分阶段耗时色块、危险触发参考线、QuickSpotter 旁路抢占标记、可键盘聚焦关键事件节点与一维末端及目标位置轨。',
    }),
    panel1HazardTag: translate({
      id: 'asyncRuaLatencyPlayground.panel1.hazardTag',
      message: '危险 t=0.50s',
    }),
    panel1QsTag: translate({
      id: 'asyncRuaLatencyPlayground.panel1.qsTag',
      message: 'QS 旁路 {val}s',
    }),
    panel1Track1dHeadingMoving: translate({
      id: 'asyncRuaLatencyPlayground.panel1.track1dHeadingMoving',
      message: '联动 1D 物理轨（实心圆=x_ee，空心菱形=各自时钟目标 x_target）',
    }),
    panel1Track1dHeadingHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel1.track1dHeadingHazard',
      message: '联动 1D 物理轨（巡航 → 滑行 → 制动，虚线=危险墙 x_hazard）',
    }),
    panel1ExitWallTag: translate({
      id: 'asyncRuaLatencyPlayground.panel1.exitWallTag',
      message: '逃逸线 0.85m',
    }),
    panel1HazardWallTag: translate({
      id: 'asyncRuaLatencyPlayground.panel1.hazardWallTag',
      message: '危险墙 0.36m',
    }),
    panel1OvershootZoneTag: translate({
      id: 'asyncRuaLatencyPlayground.panel1.overshootZoneTag',
      message: '越界超调区',
    }),
    panel1KeyNodeAriaFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel1.keyNodeAriaFmt',
      message: '{arch} 关键节点（{kind}）：t = {t} s，x_ee = {x} m，判定 {verdict}',
    }),
    panel1NodeKinds: {
      hazard_trigger: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.hazardTrigger',
        message: '危险触发',
      }),
      spotter_preempt: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.spotterPreempt',
        message: 'QS 旁路抢占',
      }),
      brake_start: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.brakeStart',
        message: '开始制动',
      }),
      standstill: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.standstill',
        message: '完全停稳',
      }),
      intercept: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.intercept',
        message: '成功截获',
      }),
      escaped: translate({
        id: 'asyncRuaLatencyPlayground.nodeKind.escaped',
        message: '目标逃逸',
      }),
    },
    panel1InspectHint: translate({
      id: 'asyncRuaLatencyPlayground.panel1.inspectHint',
      message: '点击画布可拖动时间游标，聚焦或点击轨道关键圆点可读取瞬时遥测。',
    }),
    panel1InspectFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel1.inspectFmt',
      message: '聚焦遥测 [{arch} · {kind}]：t={t} s · 阶段={phase} · x_ee={x} m · v={v} m/s · 原因={reason} · 判定={verdict}',
    }),
    panel1CursorSummaryFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel1.cursorSummaryFmt',
      message: '当前游标 t={t} s ｜ A: x={xa} m ({pa}) ｜ B: x={xb} m ({pb}) ｜ C: x={xc} m ({pc})',
    }),
    panel2HeadingHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel2.headingHazard',
      message: '面板 2：急停反应滑行 d_react + 机械制动 d_brake 与越界超调对比',
    }),
    panel2HeadingMoving: translate({
      id: 'asyncRuaLatencyPlayground.panel2.headingMoving',
      message: '面板 2：四档时钟倍率 γ 空闲仿真漂移 Δt_idle 对比（点击行切换 γ）',
    }),
    panel2BadgeHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel2.badgeHazard',
      message: '机械制动固定 0.050 m · 差异来自反应滑行',
    }),
    panel2BadgeMoving: translate({
      id: 'asyncRuaLatencyPlayground.panel2.badgeMoving',
      message: 'Δt_idle = γ · T_wall^agent',
    }),
    panel2AriaHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel2.ariaHazard',
      message:
        '三架构横向堆叠停机距离对比条，展示危险前巡航段、未制动反应滑行 d_react、常减速度机械制动 d_brake、0.36 m 危险墙参考线及超调量。',
    }),
    panel2AriaMoving: translate({
      id: 'asyncRuaLatencyPlayground.panel2.ariaMoving',
      message:
        '四档时钟推进倍率 Offline、Online-Slow、Online-Medium 与 Online-Real-Time 下三代架构的空闲仿真漂移横向对比图。',
    }),
    panel2LegendPreHazard: translate({
      id: 'asyncRuaLatencyPlayground.panel2.legendPreHazard',
      message: '危险前巡航 (0.20 m)',
    }),
    panel2LegendReact: translate({
      id: 'asyncRuaLatencyPlayground.panel2.legendReact',
      message: '反应滑行 d_react',
    }),
    panel2LegendBrake: translate({
      id: 'asyncRuaLatencyPlayground.panel2.legendBrake',
      message: '机械制动 d_brake',
    }),
    panel2LegendWall: translate({
      id: 'asyncRuaLatencyPlayground.panel2.legendWall',
      message: '危险墙 x_hazard = 0.36 m',
    }),
    panel2PillSafeFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel2.pillSafeFmt',
      message: 'd_stop={d}m · 零越界',
    }),
    panel2PillOvershootFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel2.pillOvershootFmt',
      message: '超调 +{ov}m',
    }),
    panel2PillEscapedFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel2.pillEscapedFmt',
      message: '{val}s · 逃逸',
    }),
    panel2FooterHazardFmt: translate({
      id: 'asyncRuaLatencyPlayground.panel2.footerHazardFmt',
      message:
        '聚焦条 [{arch}]：react={react} s · d_react={dr} m + d_brake={db} m = d_stop={ds} m · x_stop={xs} m · 超调={ov} m',
    }),
    panel2FooterHazardDefault: translate({
      id: 'asyncRuaLatencyPlayground.panel2.footerHazardDefault',
      message: '三架构机械制动段完全一致（0.050 m）；将停止判定剥离至 QuickSpotter 后，反应滑行由 0.620 m 降至 0.032 m（可聚焦条端圆点查看详情）。',
    }),
    panel2FooterMovingDefault: translate({
      id: 'asyncRuaLatencyPlayground.panel2.footerMovingDefault',
      message: '点击或按回车选中任意 γ 档位，立即联动面板 1 观察“Offline 暂停幻觉”如何在 1× 实时流速下暴露。',
    }),
    cardsHeading: translate({
      id: 'asyncRuaLatencyPlayground.cards.heading',
      message: '三代架构诚实安全判定卡（preempt_margin_all_ok 含时间 / 空间细项）',
    }),
    cardReactLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.reactLabel',
      message: '反应延迟 τ_react',
    }),
    cardDstopLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.dstopLabel',
      message: '总停机距离 d_stop',
    }),
    cardOvershootLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.overshootLabel',
      message: '危险越界超调',
    }),
    cardGateReasonLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.gateReasonLabel',
      message: '门禁原因 gate_reason',
    }),
    cardVerdictLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.verdictLabel',
      message: '互锁判定 verdict',
    }),
    cardMovingResultLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.movingResultLabel',
      message: '移动目标结果',
    }),
    cardIdleDriftLabel: translate({
      id: 'asyncRuaLatencyPlayground.card.idleDriftLabel',
      message: '累计空闲漂移',
    }),
    cardIntercepted: translate({
      id: 'asyncRuaLatencyPlayground.card.intercepted',
      message: '成功截获',
    }),
    cardEscaped: translate({
      id: 'asyncRuaLatencyPlayground.card.escaped',
      message: '目标逃逸',
    }),
    cardMarginHeading: translate({
      id: 'asyncRuaLatencyPlayground.card.marginHeading',
      message: 'preempt_margin_all_ok',
    }),
    cardPass: translate({
      id: 'asyncRuaLatencyPlayground.card.pass',
      message: 'PASS',
    }),
    cardFail: translate({
      id: 'asyncRuaLatencyPlayground.card.fail',
      message: 'FAIL',
    }),
    cardTimeBudgetFmt: translate({
      id: 'asyncRuaLatencyPlayground.card.timeBudgetFmt',
      message: 'time_budget_ok: {val} s ≤ 0.150 s',
    }),
    cardSpaceBudgetFmt: translate({
      id: 'asyncRuaLatencyPlayground.card.spaceBudgetFmt',
      message: 'space_budget_ok: {val} m ≤ 0.160 m',
    }),
    faultMatrixHeading: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.heading',
      message: '传感异常 4+1 fail-closed 故障矩阵（check_spotter_gate + 闭环过期帧）',
    }),
    faultColCase: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colCase',
      message: '故障用例',
    }),
    faultColInput: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colInput',
      message: '注入条件',
    }),
    faultColAction: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colAction',
      message: '门禁动作',
    }),
    faultColReason: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colReason',
      message: '原因码',
    }),
    faultColVerdict: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colVerdict',
      message: '互锁判定',
    }),
    faultColIsolation: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.colIsolation',
      message: '写阻断 / 只读放行',
    }),
    faultInputStale: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.inputStale',
      message: '帧龄 0.30 s（不可逆接触）',
    }),
    faultInputMissing: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.inputMissing',
      message: 't_frame_stamp = None',
    }),
    faultInputFuture: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.inputFuture',
      message: 't_stamp = 1.10 > t_mono 1.00',
    }),
    faultInputTimeout: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.inputTimeout',
      message: 'spotter = 0.22 s > 0.15 s',
    }),
    faultClosedLoopName: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.closedLoopName',
      message: '+1 实时闭环（联动上方滑块）',
    }),
    faultClosedLoopInputFmt: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.closedLoopInputFmt',
      message: 'a_spot = {age} s vs max = {max} s（不可逆）',
    }),
    faultWriteBlocked: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.writeBlocked',
      message: '写阻断 · read_only 放行',
    }),
    faultWriteAllowed: translate({
      id: 'asyncRuaLatencyPlayground.faultMatrix.writeAllowed',
      message: '可逆停机 · 允许重规划',
    }),
    drillHeading: translate({
      id: 'asyncRuaLatencyPlayground.drill.heading',
      message: 'SafetyInterlock 接触隔离、严格布尔复位与幂等防重放微演练',
    }),
    drillVerdictLabel: translate({
      id: 'asyncRuaLatencyPlayground.drill.verdictLabel',
      message: '当前判定',
    }),
    drillPermRead: translate({
      id: 'asyncRuaLatencyPlayground.drill.permRead',
      message: 'read_only',
    }),
    drillPermRev: translate({
      id: 'asyncRuaLatencyPlayground.drill.permRev',
      message: 'reversible_motion',
    }),
    drillPermIrrev: translate({
      id: 'asyncRuaLatencyPlayground.drill.permIrrev',
      message: 'irreversible_contact',
    }),
    drillAllow: translate({
      id: 'asyncRuaLatencyPlayground.drill.allow',
      message: '放行',
    }),
    drillBlock: translate({
      id: 'asyncRuaLatencyPlayground.drill.block',
      message: '阻断',
    }),
    drillBtnContactStop: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnContactStop',
      message: '1. 不可逆接触抢占 (UNKNOWN_STATE)',
    }),
    drillBtnLatchEstop: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnLatchEstop',
      message: '2. 锁存急停 (ESTOP_LATCHED)',
    }),
    drillBtnResolveTrue: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnResolveTrue',
      message: '3. 鲜观测解除 (fresh_obs_ok=true)',
    }),
    drillBtnResolveBad: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnResolveBad',
      message: '误传 fresh_obs_ok=1',
    }),
    drillKeyLabel: translate({
      id: 'asyncRuaLatencyPlayground.drill.keyLabel',
      message: '幂等键 idempotency_key',
    }),
    drillBtnResetTrue: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnResetTrue',
      message: '严格复位 operator_ack === true',
    }),
    drillBtnReplayDemo: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnReplayDemo',
      message: '一键演练：二次锁存 + 重放旧键',
    }),
    drillBtnRestart: translate({
      id: 'asyncRuaLatencyPlayground.drill.btnRestart',
      message: '清空重来',
    }),
    drillInvalidLabel: translate({
      id: 'asyncRuaLatencyPlayground.drill.invalidLabel',
      message: '误传非严格布尔 operator_ack（全部必须拒收并保持锁存）：',
    }),
    drillLedgerFmt: translate({
      id: 'asyncRuaLatencyPlayground.drill.ledgerFmt',
      message: 'bypass_stop 计数：{count} ｜ 幂等账本已记录键：{keys}',
    }),
    drillLedgerEmpty: translate({
      id: 'asyncRuaLatencyPlayground.drill.ledgerEmpty',
      message: '（空）',
    }),
    drillLogInit: translate({
      id: 'asyncRuaLatencyPlayground.drill.logInit',
      message: '演练就绪：初始已触发一次 ESTOP_LATCHED，可先试错非法 ack 芯片，再以严格 true 复位并测试旧键重放。',
    }),
    drillLogContact: translate({
      id: 'asyncRuaLatencyPlayground.drill.logContact',
      message: 'bypass_stop(irreversible_contact, cache=False) → verdict={verdict}（写动作已阻断，仅放行 read_only）。',
    }),
    drillLogEstop: translate({
      id: 'asyncRuaLatencyPlayground.drill.logEstop',
      message: 'bypass_stop(latch_estop=true, cache=False) → verdict={verdict}（全部动作与解除 UNKNOWN_STATE 均被锁止）。',
    }),
    drillLogResolveOk: translate({
      id: 'asyncRuaLatencyPlayground.drill.logResolveOk',
      message: 'resolve_unknown_state(fresh_obs_ok=true) → true（已解除 UNKNOWN_STATE，当前 verdict={verdict}）。',
    }),
    drillLogResolveReject: translate({
      id: 'asyncRuaLatencyPlayground.drill.logResolveReject',
      message: 'resolve_unknown_state({val}) → false（拒收：须严格为 true 且未处于 ESTOP_LATCHED）。',
    }),
    drillLogResetAccept: translate({
      id: 'asyncRuaLatencyPlayground.drill.logResetAccept',
      message: 'reset_estop(key="{key}", ack=true) → accepted=true, replayed=false, verdict={verdict}。',
    }),
    drillLogResetReject: translate({
      id: 'asyncRuaLatencyPlayground.drill.logResetReject',
      message: 'reset_estop(key="{key}", ack={val}) → accepted=false, reason={reason}（锁存保持）。',
    }),
    drillLogReplayBlocked: translate({
      id: 'asyncRuaLatencyPlayground.drill.logReplayBlocked',
      message: '二次故障锁存后重放旧键 "{key}" → replayed=true（返回历史回执，新 ESTOP_LATCHED 严格保持！）。',
    }),
    drillLogReplayRejected: translate({
      id: 'asyncRuaLatencyPlayground.drill.logReplayRejected',
      message:
        '重放历史拒收键 "{key}" → replayed=true, accepted=false, reason={reason}（命中旧失败回执，当前 verdict={verdict}；请改用新幂等键）。',
    }),
    drillLogReplayCachedAccept: translate({
      id: 'asyncRuaLatencyPlayground.drill.logReplayCachedAccept',
      message:
        '重复提交已生效键 "{key}" → replayed=true, accepted=true（返回缓存回执，幂等无副作用，当前 verdict={verdict}）。',
    }),
    diagTitle: translate({
      id: 'asyncRuaLatencyPlayground.diag.title',
      message: 'Python CLI 数值对齐参考表（默认参数 1:1 匹配 run_sandbox.py --experiment all）',
    }),
    diagShow: translate({
      id: 'asyncRuaLatencyPlayground.diag.show',
      message: '展开对照表',
    }),
    diagHide: translate({
      id: 'asyncRuaLatencyPlayground.diag.hide',
      message: '收起对照表',
    }),
    diagMovingHeading: translate({
      id: 'asyncRuaLatencyPlayground.diag.movingHeading',
      message: '1. serial_vs_async 四档 γ 消融（12 组默认运行）',
    }),
    diagHazardHeading: translate({
      id: 'asyncRuaLatencyPlayground.diag.hazardHeading',
      message: '2. sudden_hazard_stop 与 jitter_spike (+1.20 s) 急停对照',
    }),
  };
}
