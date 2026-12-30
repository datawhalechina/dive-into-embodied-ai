import {translate} from '@docusaurus/Translate';
import type {LimitingFactor, PresetId} from './simulation';

export function safetyEnvelopePlaygroundText() {
  return {
    eyebrow: translate({
      id: 'safetyEnvelopePlayground.eyebrow',
      message: '交互式物理安全包络演示台 · 纯 TypeScript 100 Hz 解析代理',
    }),
    title: translate({
      id: 'safetyEnvelopePlayground.title',
      message: '协作机器人物理安全包络与碰撞能量实时演示台',
    }),
    disclaimer: translate({
      id: 'safetyEnvelopePlayground.disclaimer',
      message:
        '教学免责声明：全部阈值与接触参数（100.0 N、250.0 kPa、20 cm² / 2 cm²、k_H = 40 kN/m 等）均为合成教学示例参数，绝不包含受版权保护的 ISO/TS 15066:2016 附录 A（或 ISO 10218-2:2025）29 个人体部位力/压强限值表，也不可替代认证安全 PLC、硬接线 STO/SS1 回路或生物力学测力计实测。',
    }),
    controlsRegionLabel: translate({
      id: 'safetyEnvelopePlayground.controlsRegionLabel',
      message: '安全包络教学预设与重置',
    }),
    presetsLabel: translate({
      id: 'safetyEnvelopePlayground.presetsLabel',
      message: '6 组可复现教学预设',
    }),
    resetPreset: translate({
      id: 'safetyEnvelopePlayground.resetPreset',
      message: '重置当前预设',
    }),
    presets: {
      nominal_cruise: translate({
        id: 'safetyEnvelopePlayground.preset.nominalCruise',
        message: '常规巡航 nominal_cruise',
      }),
      overspeed_collision: translate({
        id: 'safetyEnvelopePlayground.preset.overspeedCollision',
        message: '超速碰撞对照 overspeed_collision',
      }),
      clamping_b: translate({
        id: 'safetyEnvelopePlayground.preset.clampingB',
        message: '夹挤退化 Case B',
      }),
      sharp_edge_e: translate({
        id: 'safetyEnvelopePlayground.preset.sharpEdgeE',
        message: '缓冲锐边 Case E vs D',
      }),
      stale_frame_margin: translate({
        id: 'safetyEnvelopePlayground.preset.staleFrameMargin',
        message: '帧龄耗尽 stale_frame_margin',
      }),
      decel_fault: translate({
        id: 'safetyEnvelopePlayground.preset.decelFault',
        message: '制动衰减 decel_fault',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      nominal_cruise: translate({
        id: 'safetyEnvelopePlayground.presetHint.nominalCruise',
        message:
          '低速协同巡航（v_r = 0.25 m/s、age = 0.02 s、S_sep = 2.00 m）远在 SSM 保护边界之外。试着增大传感帧龄或缩短间距观察保护边界如何被吞噬。',
      }),
      overspeed_collision: translate({
        id: 'safetyEnvelopePlayground.presetHint.overspeedCollision',
        message:
          '对比 0.80 m/s 逼近的三种防护层：未防护撞击 198.5 N（超限）；仅 PFL 限速至 0.403 m/s 仍以 100.0 N 接触；SSM + PFL 联合防护保持 0.282 m 最小间距且零接触。',
      }),
      clamping_b: translate({
        id: 'safetyEnvelopePlayground.presetHint.clampingB',
        message:
          '同一台 4 kg 轻量化臂在 0.50 m/s 下，一旦人体抵住刚性台面进入准静态夹挤（m_H = +∞），约化质量 μ 从 1.538 kg 跃升至 4.000 kg，峰值力从 124.0 N 飙升至 200.0 N，v_rel,max 降至 0.250 m/s。',
      }),
      sharp_edge_e: translate({
        id: 'safetyEnvelopePlayground.presetHint.sharpEdgeE',
        message:
          '软缓冲层（k_R = 12 kN/m）已把总峰值力压至 67.9 N（低于 100 N 合成限值），但接触面积从 Case D 的 20 cm² 缩至 Case E 的 2 cm² 后，峰值压强飙升 10× 达到 339.7 kPa（越过 250 kPa 上限）。点击“钝圆 20 cm² (D)”即可对照。',
      }),
      stale_frame_margin: translate({
        id: 'safetyEnvelopePlayground.presetHint.staleFrameMargin',
        message:
          'v_r = 0.60 m/s 时，帧龄从 0.00 s 拖至 0.25 s 会把 S_p 从 0.518 m 膨胀到 1.068 m；超过 0.25 s 阈值（当前 0.30 s）后安全监控器立即 fail-closed 锁存 FRAME_STALE 并将 v_ssm_cap 钳零。',
      }),
      decel_fault: translate({
        id: 'safetyEnvelopePlayground.presetHint.decelFault',
        message:
          '标称减速度 5.0 m/s² 制动距为 0.064 m；衰减至 1.5 m/s² 时制动距拉长为 0.213 m（3.33×），持续触发 DECEL_ENVELOPE_VIOLATION 锁存，且绝不会用软件报警伪造更大的刹车力。',
      }),
    } satisfies Record<PresetId, string>,
    badgeSafe: translate({
      id: 'safetyEnvelopePlayground.badge.safe',
      message: '安全 · 满足教学包络',
    }),
    badgeStale: translate({
      id: 'safetyEnvelopePlayground.badge.stale',
      message: 'FRAME_STALE · 锁存停机',
    }),
    badgeDecel: translate({
      id: 'safetyEnvelopePlayground.badge.decel',
      message: 'DECEL_FAULT · 衰减告警',
    }),
    badgePressure: translate({
      id: 'safetyEnvelopePlayground.badge.pressure',
      message: '压强先越界 · PFL 违规',
    }),
    badgeForce: translate({
      id: 'safetyEnvelopePlayground.badge.force',
      message: '力越界 · PFL 违规',
    }),
    badgeSsmWarn: translate({
      id: 'safetyEnvelopePlayground.badge.ssmWarn',
      message: 'SSM 触发 · 间距不足',
    }),
    paramsHeading: translate({
      id: 'safetyEnvelopePlayground.paramsHeading',
      message: '实时物理与监控参数',
    }),
    contactModeLabel: translate({
      id: 'safetyEnvelopePlayground.contactModeLabel',
      message: '碰撞接触约束模式',
    }),
    modeTransient: translate({
      id: 'safetyEnvelopePlayground.modeTransient',
      message: '瞬态自由回弹 (m_H=2.5)',
    }),
    modeClamping: translate({
      id: 'safetyEnvelopePlayground.modeClamping',
      message: '准静态夹挤 (m_H=+∞)',
    }),
    decelModeLabel: translate({
      id: 'safetyEnvelopePlayground.decelModeLabel',
      message: '制动减速度对照',
    }),
    decelNominal: translate({
      id: 'safetyEnvelopePlayground.decelNominal',
      message: '标称 5.0 m/s²',
    }),
    decelDegraded: translate({
      id: 'safetyEnvelopePlayground.decelDegraded',
      message: '衰减 1.5 m/s²',
    }),
    speedLabel: translate({
      id: 'safetyEnvelopePlayground.speedLabel',
      message: '机械臂速度 v_r',
    }),
    massLabel: translate({
      id: 'safetyEnvelopePlayground.massLabel',
      message: '等效质量 m_R',
    }),
    areaLabel: translate({
      id: 'safetyEnvelopePlayground.areaLabel',
      message: '有效接触面积 A_eff',
    }),
    areaChipD: translate({
      id: 'safetyEnvelopePlayground.areaChipD',
      message: '钝圆 20 cm² (D)',
    }),
    areaChipE: translate({
      id: 'safetyEnvelopePlayground.areaChipE',
      message: '锐边 2 cm² (E)',
    }),
    stiffnessLabel: translate({
      id: 'safetyEnvelopePlayground.stiffnessLabel',
      message: '缓冲刚度 k_R',
    }),
    rigidShellToggle: translate({
      id: 'safetyEnvelopePlayground.rigidShellToggle',
      message: '刚性外壳（k_R = +∞，无缓冲层）',
    }),
    rigidShellHint: translate({
      id: 'safetyEnvelopePlayground.rigidShellHint',
      message: '取消勾选后可通过 k_R 滑块体验串联刚度 1/k = 1/k_H + 1/k_R（k_H = 40 kN/m）。',
    }),
    keffPrefix: translate({
      id: 'safetyEnvelopePlayground.keffPrefix',
      message: '串联等效刚度 k_eff',
    }),
    frameAgeLabel: translate({
      id: 'safetyEnvelopePlayground.frameAgeLabel',
      message: '传感帧龄 frame_age_s',
    }),
    sepLabel: translate({
      id: 'safetyEnvelopePlayground.sepLabel',
      message: '当前人机间距 S_sep',
    }),
    brakeLagLabel: translate({
      id: 'safetyEnvelopePlayground.brakeLagLabel',
      message: '抱闸滞后 t_lag',
    }),
    verdictStaleTitle: translate({
      id: 'safetyEnvelopePlayground.verdictStaleTitle',
      message: 'FRAME_STALE 锁存（fail-closed）',
    }),
    verdictStaleBody: translate({
      id: 'safetyEnvelopePlayground.verdictStaleBody',
      message: '传感帧龄超过 0.25 s 最大允许值，v_ssm_cap 已强制钳零并锁存急停。将 frame_age_s 调回 ≤ 0.25 s 后方可在下方演练台执行人工复位。',
    }),
    verdictPressureFirstTitle: translate({
      id: 'safetyEnvelopePlayground.verdictPressureFirstTitle',
      message: '总力达标但峰值压强先越界',
    }),
    verdictPressureFirstBody: translate({
      id: 'safetyEnvelopePlayground.verdictPressureFirstBody',
      message: 'F_max = {f} N ≤ 100.0 N，但 p_max = {p} kPa > 250.0 kPa（limiting_factor = pressure）。增大接触面积或消除锐边可压低压强。',
    }),
    verdictForceTitle: translate({
      id: 'safetyEnvelopePlayground.verdictForceTitle',
      message: '碰撞峰值力或压强超限',
    }),
    verdictForceBody: translate({
      id: 'safetyEnvelopePlayground.verdictForceBody',
      message: '当前相对速度 {v} m/s 超过双约束上限 v_rel,max = {vmax} m/s（主导侧：{lim}）。',
    }),
    verdictDecelTitle: translate({
      id: 'safetyEnvelopePlayground.verdictDecelTitle',
      message: 'DECEL_ENVELOPE_VIOLATION 减速度包络违背',
    }),
    verdictDecelBody: translate({
      id: 'safetyEnvelopePlayground.verdictDecelBody',
      message: '实际制动减速度 1.5 m/s² 低于要求 5.0 m/s²，制动距离拉长 {ratio}×，系统锁存故障报警并保留真实衰减轨迹。',
    }),
    verdictSsmTitle: translate({
      id: 'safetyEnvelopePlayground.verdictSsmTitle',
      message: 'SSM 保护性停机边界已触及',
    }),
    verdictSsmBody: translate({
      id: 'safetyEnvelopePlayground.verdictSsmBody',
      message: '当前间距 S_sep = {sep} m ≤ S_p = {sp} m，闭式反解安全速度上限降至 v_ssm_cap = {vcap} m/s。',
    }),
    verdictSafeTitle: translate({
      id: 'safetyEnvelopePlayground.verdictSafeTitle',
      message: '处于合成教学安全包络内',
    }),
    verdictSafeBody: translate({
      id: 'safetyEnvelopePlayground.verdictSafeBody',
      message: 'S_sep > S_p 且碰撞力/压强均低于合成教学预算（仅限教学直觉，非合规认证）。',
    }),
    limitingNames: {
      force: translate({
        id: 'safetyEnvelopePlayground.limiting.force',
        message: '力约束主导 (force)',
      }),
      pressure: translate({
        id: 'safetyEnvelopePlayground.limiting.pressure',
        message: '压强约束主导 (pressure)',
      }),
      tie: translate({
        id: 'safetyEnvelopePlayground.limiting.tie',
        message: '力/压强同时触限 (tie)',
      }),
    } satisfies Record<LimitingFactor, string>,
    kpiMuEkLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.muEk',
      message: '约化质量 μ / 动能 E_k',
    }),
    kpiForceLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.force',
      message: '峰值力 F_max / 100 N',
    }),
    kpiPressureLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.pressure',
      message: '峰值压强 p_max / 250 kPa',
    }),
    kpiVmaxLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.vmax',
      message: '双约束限速 v_rel,max',
    }),
    kpiSsmLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.ssm',
      message: '保护间距 S_p / 裕度',
    }),
    kpiVcapStopLabel: translate({
      id: 'safetyEnvelopePlayground.kpi.vcapStop',
      message: 'v_ssm_cap / 制动距',
    }),
    kpiClampingNote: translate({
      id: 'safetyEnvelopePlayground.kpi.clampingNote',
      message: '夹挤退化 μ = m_R',
    }),
    kpiTransientNote: translate({
      id: 'safetyEnvelopePlayground.kpi.transientNote',
      message: 'm_H = 2.5 kg',
    }),
    kpiStaleNote: translate({
      id: 'safetyEnvelopePlayground.kpi.staleNote',
      message: '帧龄超时钳零',
    }),
    chart1Heading: translate({
      id: 'safetyEnvelopePlayground.chart1.heading',
      message: '（a）动能、峰值力与峰值压强阈值仪表',
    }),
    chart1Badge: translate({
      id: 'safetyEnvelopePlayground.chart1.badge',
      message: '合成限值 · 非 ISO 附录 A',
    }),
    chart1Aria: translate({
      id: 'safetyEnvelopePlayground.chart1.aria',
      message: '碰撞动能 E_k、峰值力 F_max 与峰值压强 p_max 阈值仪表条，标注合成教学限值线 100 N 与 250 kPa 以及 limiting_factor 主导约束。',
    }),
    chart1EnergyLabel: translate({
      id: 'safetyEnvelopePlayground.chart1.energyLabel',
      message: '碰撞动能 E_k (参考 B = 0.500 J)',
    }),
    chart1ForceLabel: translate({
      id: 'safetyEnvelopePlayground.chart1.forceLabel',
      message: '峰值接触力 F_max (合成上限 100.0 N)',
    }),
    chart1PressureLabel: translate({
      id: 'safetyEnvelopePlayground.chart1.pressureLabel',
      message: '峰值接触压强 p_max (合成上限 250.0 kPa)',
    }),
    chart1Exceeded: translate({
      id: 'safetyEnvelopePlayground.chart1.exceeded',
      message: '超限!',
    }),
    chart1Within: translate({
      id: 'safetyEnvelopePlayground.chart1.within',
      message: '达标',
    }),
    chart1SpeedNote: translate({
      id: 'safetyEnvelopePlayground.chart1.speedNote',
      message: 'v_max,F={vf} m/s · v_max,p={vp} m/s · 主导: {lim}',
    }),
    chart2Heading: translate({
      id: 'safetyEnvelopePlayground.chart2.heading',
      message: '（b）SSM 分离距离堆叠分解与闭式 v_ssm_cap',
    }),
    chart2Badge: translate({
      id: 'safetyEnvelopePlayground.chart2.badge',
      message: 'v_h=1.60 · T_r=0.10 s · a=5.0 m/s²',
    }),
    chart2Aria: translate({
      id: 'safetyEnvelopePlayground.chart2.aria',
      message: 'SSM 保护性分离距离堆叠分解条，对比当前传感帧龄与零帧龄基线的 S_h、S_r、S_s 及 Z_d+Z_r 组成，并与当前间距 S_sep 竖线比较。',
    }),
    chart2CurrentLabel: translate({
      id: 'safetyEnvelopePlayground.chart2.currentLabel',
      message: '当前帧龄 age={age} s',
    }),
    chart2BaselineLabel: translate({
      id: 'safetyEnvelopePlayground.chart2.baselineLabel',
      message: '零帧龄基线 age=0.00 s',
    }),
    chart2StalePill: translate({
      id: 'safetyEnvelopePlayground.chart2.stalePill',
      message: 'FRAME_STALE 钳零',
    }),
    chart2LegendSh: translate({
      id: 'safetyEnvelopePlayground.chart2.legendSh',
      message: 'S_h 人体行程',
    }),
    chart2LegendSr: translate({
      id: 'safetyEnvelopePlayground.chart2.legendSr',
      message: 'S_r 反应行程',
    }),
    chart2LegendSs: translate({
      id: 'safetyEnvelopePlayground.chart2.legendSs',
      message: 'S_s 制动行程',
    }),
    chart2LegendMargin: translate({
      id: 'safetyEnvelopePlayground.chart2.legendMargin',
      message: 'C + Z_d + Z_r 裕度 (0.07 m)',
    }),
    chart2LegendSep: translate({
      id: 'safetyEnvelopePlayground.chart2.legendSep',
      message: '当前间距 S_sep',
    }),
    chart2InverseNote: translate({
      id: 'safetyEnvelopePlayground.chart2.inverseNote',
      message: '分子有理化闭式反解往返误差 |v_inv - v_r| = {err} m/s（v_ssm_cap = {vcap} m/s，v_pfl_cap = {vpfl} m/s）',
    }),
    chart3Heading: translate({
      id: 'safetyEnvelopePlayground.chart3.heading',
      message: '（c）100 Hz 急停与保护性制动速度-距离曲线',
    }),
    chart3Badge: translate({
      id: 'safetyEnvelopePlayground.chart3.badge',
      message: 'dt = 0.01 s 梯形积分',
    }),
    chart3Aria: translate({
      id: 'safetyEnvelopePlayground.chart3.aria',
      message: '100 Hz 保护性制动速度-距离曲线图，对比未防护撞击、仅 PFL 限速接触、SSM+PFL 提前刹停，以及标称 5.0 与衰减 1.5 m/s² 制动曲线；聚焦关键点可读取坐标。',
    }),
    chart3LegendUnprot: translate({
      id: 'safetyEnvelopePlayground.chart3.legendUnprot',
      message: '未防护（直接撞击）',
    }),
    chart3LegendPfl: translate({
      id: 'safetyEnvelopePlayground.chart3.legendPfl',
      message: '仅 PFL 限速',
    }),
    chart3LegendSsm: translate({
      id: 'safetyEnvelopePlayground.chart3.legendSsm',
      message: 'SSM + PFL 联合防护',
    }),
    chart3LegendNom: translate({
      id: 'safetyEnvelopePlayground.chart3.legendNom',
      message: '标称 5.0 m/s²',
    }),
    chart3LegendDeg: translate({
      id: 'safetyEnvelopePlayground.chart3.legendDeg',
      message: '衰减 1.5 m/s²',
    }),
    chart3TagWall: translate({
      id: 'safetyEnvelopePlayground.chart3.tagWall',
      message: '人体壁面',
    }),
    chart3TagSsmStop: translate({
      id: 'safetyEnvelopePlayground.chart3.tagSsmStop',
      message: 'SSM 停稳',
    }),
    chart3TagDegStop: translate({
      id: 'safetyEnvelopePlayground.chart3.tagDegStop',
      message: '衰减 {ratio}×',
    }),
    chart3InspectHint: translate({
      id: 'safetyEnvelopePlayground.chart3.inspectHint',
      message: '点击或键盘聚焦曲线关键点可读取 100 Hz 位置/速度/时刻',
    }),
    chart3InspectFmt: translate({
      id: 'safetyEnvelopePlayground.chart3.inspectFmt',
      message: '关键点 [{tag}]：x = {x} m · v = {v} m/s · t = {t} s',
    }),
    dropStripText: translate({
      id: 'safetyEnvelopePlayground.dropStripText',
      message:
        '抱闸滞后自由落体诊断（t_lag = {ms} ms，m_R = {m} kg）：先发 STO 等待机械抱闸闭合期间，非自锁垂直轴自由落体 h_drop = {h} mm、末速 v_drop = {v} m/s、新增动能 ΔE = {e} J → 建议安全停机模式：{hint}。',
    }),
    drillHeading: translate({
      id: 'safetyEnvelopePlayground.drill.heading',
      message: '100 Hz 免节流急停旁路与严格布尔复位微演练',
    }),
    drillTriggerBtn: translate({
      id: 'safetyEnvelopePlayground.drill.triggerBtn',
      message: '触发急停（0.05 s 节流窗内 +0.01 s）',
    }),
    drillStepBtn: translate({
      id: 'safetyEnvelopePlayground.drill.stepBtn',
      message: '推进 0.05 s',
    }),
    drillHaltBtn: translate({
      id: 'safetyEnvelopePlayground.drill.haltBtn',
      message: '步进至停稳',
    }),
    drillCruiseBtn: translate({
      id: 'safetyEnvelopePlayground.drill.cruiseBtn',
      message: '发送巡航指令 0.60 m/s',
    }),
    drillResetTrueBtn: translate({
      id: 'safetyEnvelopePlayground.drill.resetTrueBtn',
      message: '严格复位 reset_estop(true)',
    }),
    drillArmBtn: translate({
      id: 'safetyEnvelopePlayground.drill.armBtn',
      message: '显式布防 arm(true)',
    }),
    drillRestartBtn: translate({
      id: 'safetyEnvelopePlayground.drill.restartBtn',
      message: '重置演练',
    }),
    drillInvalidLabel: translate({
      id: 'safetyEnvelopePlayground.drill.invalidLabel',
      message: '测试非法/非布尔真值确认（均须返回 false）：',
    }),
    drillLogReady: translate({
      id: 'safetyEnvelopePlayground.drill.logReady',
      message: '已预热至 tick=50（t=0.50 s，刚接受 0.60 m/s 常规指令，节流窗至 0.55 s）。',
    }),
    drillLogEstop: translate({
      id: 'safetyEnvelopePlayground.drill.logEstop',
      message: 'tick={tick}（距上次接受仅 +{gap} s，位于 0.05 s 节流窗内）：免节流急停旁路立即锁存 ESTOP_LATCHED。',
    }),
    drillLogStep: translate({
      id: 'safetyEnvelopePlayground.drill.logStep',
      message: '已推进至 tick={tick}（t={t} s），state={state}，v_r={v} m/s。',
    }),
    drillLogCruise: translate({
      id: 'safetyEnvelopePlayground.drill.logCruise',
      message: '发送 v_cmd=0.60 m/s：state={state}，实际 v_r={v} m/s（SAFE_IDLE 严禁自启动）。',
    }),
    drillLogRejectMoving: translate({
      id: 'safetyEnvelopePlayground.drill.logRejectMoving',
      message: 'reset_estop(true) → false（拒收：机械臂未停稳，当前 v_r={v} m/s）。',
    }),
    drillLogRejectFault: translate({
      id: 'safetyEnvelopePlayground.drill.logRejectFault',
      message: 'reset_estop(true) → false（拒收：当前 frame_age_s > 0.25 s，fault_cleared=false）。',
    }),
    drillLogRejectInvalid: translate({
      id: 'safetyEnvelopePlayground.drill.logRejectInvalid',
      message: 'reset_estop({val}) → false（拒收：严格要求 operator_ack === true，锁存保持）。',
    }),
    drillLogResetOk: translate({
      id: 'safetyEnvelopePlayground.drill.logResetOk',
      message: 'reset_estop(true) → true（已解除锁存，进入 SAFE_IDLE 零速待命态，未直接恢复 ARMED）。',
    }),
    drillLogArmed: translate({
      id: 'safetyEnvelopePlayground.drill.logArmed',
      message: 'arm(true) → true（已显式重新布防进入 ARMED）。',
    }),
    diagTitle: translate({
      id: 'safetyEnvelopePlayground.diag.title',
      message: '数值对照表（Case A–E、反射惯量、缓冲刚度与 SSM 反应时间扫描）',
    }),
    diagShow: translate({
      id: 'safetyEnvelopePlayground.diag.show',
      message: '展开对照表',
    }),
    diagHide: translate({
      id: 'safetyEnvelopePlayground.diag.hide',
      message: '收起对照表',
    }),
    diagCasesHeading: translate({
      id: 'safetyEnvelopePlayground.diag.casesHeading',
      message: '1. clamping_vs_transient（Case A–E，v_rel = 0.50 m/s）',
    }),
    diagInertiaHeading: translate({
      id: 'safetyEnvelopePlayground.diag.inertiaHeading',
      message: '2. 反射转子惯量与缓冲刚度扫描',
    }),
    diagSsmHeading: translate({
      id: 'safetyEnvelopePlayground.diag.ssmHeading',
      message: '3. SSM 反应时间 T_r 扫描与闭式反解往返误差（v_h=1.60, v_r=0.80, a=5.00）',
    }),
  };
}
