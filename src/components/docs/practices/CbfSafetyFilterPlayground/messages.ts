import {translate} from '@docusaurus/Translate';
import type {InfeasibleSubcase, PresetId} from './simulation';

export function cbfSafetyFilterPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'cbfSafetyFilterPlayground.eyebrow',
      message: '交互式 CBF-QP 安全滤波演示台 · 纯 TypeScript 100 Hz 精确 2D 求解器',
    }),
    title: translate({
      id: 'cbfSafetyFilterPlayground.title',
      message: '控制屏障函数（CBF-QP）实时安全滤波与死锁恢复演示台',
    }),
    disclaimer: translate({
      id: 'cbfSafetyFilterPlayground.disclaimer',
      message:
        '教学免责声明：全部圆盘半径、裕度、漂移速度 d、增益 α 与执行器限幅均为合成教学示例参数（2D 点质量一阶速度接口）。本组件仅用于教学直觉与单元测试验证，绝不可替代认证安全控制器、安全 PLC、硬接线 STO/SS1 回路、ISO 10218-1/2:2025 风险评估或全动力学高维 OSCBF 实现。',
    }),
    controlsRegionLabel: translate({
      id: 'cbfSafetyFilterPlayground.controlsRegionLabel',
      message: 'CBF-QP 预设与回放控制',
    }),
    presetsLabel: translate({
      id: 'cbfSafetyFilterPlayground.presetsLabel',
      message: '5 组可复现教学预设',
    }),
    resetPreset: translate({
      id: 'cbfSafetyFilterPlayground.resetPreset',
      message: '重置当前预设',
    }),
    presets: {
      unfiltered_collision: translate({
        id: 'cbfSafetyFilterPlayground.preset.unfilteredCollision',
        message: '无滤波穿障 unfiltered_collision',
      }),
      single_cbf: translate({
        id: 'cbfSafetyFilterPlayground.preset.singleCbf',
        message: '单障绕行 single_cbf',
      }),
      multi_obstacle_deadlock: translate({
        id: 'cbfSafetyFilterPlayground.preset.multiObstacleDeadlock',
        message: '双障死锁 multi_obstacle_deadlock',
      }),
      alpha_sweep: translate({
        id: 'cbfSafetyFilterPlayground.preset.alphaSweep',
        message: 'α 扫描 alpha_sweep',
      }),
      infeasible_saturation: translate({
        id: 'cbfSafetyFilterPlayground.preset.infeasibleSaturation',
        message: '漂移饱和不可行 infeasible_saturation',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      unfiltered_collision: translate({
        id: 'cbfSafetyFilterPlayground.presetHint.unfilteredCollision',
        message:
          '关闭 CBF 滤波后仅做执行器速度限幅：点质量直线穿透圆盘障碍（min_h = -0.0864，最小净距 -0.2400 m）。开启“启用 CBF-QP 滤波”即可在同一几何下直观对比。',
      }),
      single_cbf: translate({
        id: 'cbfSafetyFilterPlayground.presetHint.singleCbf',
        message:
          '一阶 CBF-QP（α = 2.0，α·Δt = 0.020 ≤ 1）在每拍求解最小范数投影，沿圆盘膨胀边界切向平滑绕行，零碰撞并于第 308 拍到达目标。试着将 α 拖至 110 观察 α·Δt > 1 时的离散欧拉告警。',
      }),
      multi_obstacle_deadlock: translate({
        id: 'cbfSafetyFilterPlayground.presetHint.multiObstacleDeadlock',
        message:
          '双圆盘对称重叠时，在交点 (0.6800, 0.0000) 处两条法向梯度相加逼迫 u_x ≤ 0，QP 合法求解出 u* = (0, 0) 并于第 449 拍触发 symmetric_cbf_saddle 死锁。勾选下方“浏览器端对称破缺演示开关”可对比绕行航点逃逸（默认关闭以保持与 Python CLI 100% 对齐）。',
      }),
      alpha_sweep: translate({
        id: 'cbfSafetyFilterPlayground.presetHint.alphaSweep',
        message:
          '同步叠加 α = 0.5 / 1.0 / 2.0 / 5.0 / 10.0 五组轨迹与 h(t) 曲线：α 越小干预越早越保守（min_h 从 0.1559 严格降至 0.0011），α 越大贴障越近且达标越快（431 → 290 拍）。',
      }),
      infeasible_saturation: translate({
        id: 'cbfSafetyFilterPlayground.presetHint.infeasibleSaturation',
        message:
          '向右漂移 d = (0.60, 0.0) m/s 叠加强限幅 u_max = 0.40 m/s 会制造安全集内部（h > 0）的严格空可行域：闭环 Case C 在第 55 拍锁存 FAIL_CLOSED_INFEASIBLE 并置零停机；可切换 Case A / Case B 查看单步无解与初始越界。',
      }),
    } satisfies Record<PresetId, string>,
    subcaseLabel: translate({
      id: 'cbfSafetyFilterPlayground.subcaseLabel',
      message: '不可行场景子用例切换',
    }),
    subcases: {
      closed_loop: translate({
        id: 'cbfSafetyFilterPlayground.subcase.closedLoop',
        message: 'Case C 闭环漂移锁存',
      }),
      case_a: translate({
        id: 'cbfSafetyFilterPlayground.subcase.caseA',
        message: 'Case A 安全内无解 (x=0.95)',
      }),
      case_b: translate({
        id: 'cbfSafetyFilterPlayground.subcase.caseB',
        message: 'Case B 初始越界 (x=1.02)',
      }),
    } satisfies Record<InfeasibleSubcase, string>,
    badgeNominal: translate({
      id: 'cbfSafetyFilterPlayground.badge.nominal',
      message: 'SAFE_NOMINAL · 直通名义',
    }),
    badgeFiltered: translate({
      id: 'cbfSafetyFilterPlayground.badge.filtered',
      message: 'SAFE_FILTERED · 投影干预',
    }),
    badgeCollision: translate({
      id: 'cbfSafetyFilterPlayground.badge.collision',
      message: 'COLLISION · 屏障已穿透',
    }),
    badgeDeadlock: translate({
      id: 'cbfSafetyFilterPlayground.badge.deadlock',
      message: 'DEADLOCK · 对称鞍点停滞',
    }),
    badgeFailClosed: translate({
      id: 'cbfSafetyFilterPlayground.badge.failClosed',
      message: 'FAIL_CLOSED · 安全置零锁存',
    }),
    badgeEulerWarn: translate({
      id: 'cbfSafetyFilterPlayground.badge.eulerWarn',
      message: 'α·Δt > 1 · 欧拉失稳风险',
    }),
    transportPlay: translate({
      id: 'cbfSafetyFilterPlayground.transport.play',
      message: '播放',
    }),
    transportPause: translate({
      id: 'cbfSafetyFilterPlayground.transport.pause',
      message: '暂停',
    }),
    transportPrev: translate({
      id: 'cbfSafetyFilterPlayground.transport.prev',
      message: '上一拍',
    }),
    transportNext: translate({
      id: 'cbfSafetyFilterPlayground.transport.next',
      message: '下一拍',
    }),
    transportSkip10: translate({
      id: 'cbfSafetyFilterPlayground.transport.skip10',
      message: '+10 拍',
    }),
    transportScrubLabel: translate({
      id: 'cbfSafetyFilterPlayground.transport.scrubLabel',
      message: '回放时间步 tick',
    }),
    paramsHeading: translate({
      id: 'cbfSafetyFilterPlayground.paramsHeading',
      message: '实时滤波器与几何参数',
    }),
    cbfToggleLabel: translate({
      id: 'cbfSafetyFilterPlayground.cbfToggleLabel',
      message: '启用 CBF-QP 实时安全滤波（关闭 = 仅执行器限幅）',
    }),
    alphaLabel: translate({
      id: 'cbfSafetyFilterPlayground.alphaLabel',
      message: '类 K 增益 α',
    }),
    alphaEulerOk: translate({
      id: 'cbfSafetyFilterPlayground.alphaEulerOk',
      message: 'α·Δt = {val} ≤ 1.0（满足前向欧拉条件）',
    }),
    alphaEulerBad: translate({
      id: 'cbfSafetyFilterPlayground.alphaEulerBad',
      message: 'α·Δt = {val} > 1.0（违反离散欧拉不变性！）',
    }),
    uMaxLabel: translate({
      id: 'cbfSafetyFilterPlayground.uMaxLabel',
      message: '执行器幅值上限 u_max',
    }),
    obsXLabel: translate({
      id: 'cbfSafetyFilterPlayground.obsXLabel',
      message: '障碍中心 x',
    }),
    obsYSingleLabel: translate({
      id: 'cbfSafetyFilterPlayground.obsYSingleLabel',
      message: '障碍中心 y',
    }),
    obsYDualLabel: translate({
      id: 'cbfSafetyFilterPlayground.obsYDualLabel',
      message: '双障半间距 |y_c|',
    }),
    obsRadiusLabel: translate({
      id: 'cbfSafetyFilterPlayground.obsRadiusLabel',
      message: '障碍物理半径 R',
    }),
    driftXLabel: translate({
      id: 'cbfSafetyFilterPlayground.driftXLabel',
      message: '外部漂移 d_x',
    }),
    driftYLabel: translate({
      id: 'cbfSafetyFilterPlayground.driftYLabel',
      message: '外部漂移 d_y',
    }),
    symBreakLabel: translate({
      id: 'cbfSafetyFilterPlayground.symBreakLabel',
      message: '浏览器端对称破缺演示开关（绕行航点，非 Python 默认）',
    }),
    symBreakHint: translate({
      id: 'cbfSafetyFilterPlayground.symBreakHint',
      message:
        '仅在双障死锁预设生效：默认关闭以保证与 Python CLI 100% 数值一致。微小横向扰动仍会被锁在双法向锥内，开启后注入临时侧向绕行航点以演示逃逸鞍点死锁（仍全程经 CBF-QP 护航）。',
    }),
    symBreakBadge: translate({
      id: 'cbfSafetyFilterPlayground.symBreakBadge',
      message: '浏览器演示绕行已启用（非 Python 默认）',
    }),
    verdictFailClosedTitle: translate({
      id: 'cbfSafetyFilterPlayground.verdict.failClosedTitle',
      message: '触发 fail-closed 安全关闭并锁存',
    }),
    verdictFailClosedBody: translate({
      id: 'cbfSafetyFilterPlayground.verdict.failClosedBody',
      message:
        '原因：{reason}；输出强制置零 u_safe = (0.00, 0.00)。真实物理系统中清零指令无法抵消外部漂移，须由机械抱闸或硬接线 STO/SS1 接管。',
    }),
    verdictCollisionTitle: translate({
      id: 'cbfSafetyFilterPlayground.verdict.collisionTitle',
      message: '安全屏障被穿透（h < 0）',
    }),
    verdictCollisionBody: translate({
      id: 'cbfSafetyFilterPlayground.verdict.collisionBody',
      message:
        '全程最小屏障 min_h = {h}、最小障碍净距 = {clr} m。仅靠速度饱和或违反 α·Δt ≤ 1 的步长无法守住前向不变性。',
    }),
    verdictDeadlockTitle: translate({
      id: 'cbfSafetyFilterPlayground.verdict.deadlockTitle',
      message: '检测到对称鞍点死锁（合法可行但停滞）',
    }),
    verdictDeadlockBody: translate({
      id: 'cbfSafetyFilterPlayground.verdict.deadlockBody',
      message:
        '首次检出 tick = {tick}（{reason}），停滞在 ({x}, {y})，min_h = {h}（零穿障），但无法抵达目标。可启用侧向绕行航点开关观察逃逸。',
    }),
    verdictEulerTitle: translate({
      id: 'cbfSafetyFilterPlayground.verdict.eulerTitle',
      message: '离散前向欧拉条件告警：α·Δt > 1',
    }),
    verdictEulerBody: translate({
      id: 'cbfSafetyFilterPlayground.verdict.eulerBody',
      message:
        '当前 α·Δt = {val} > 1.0，即便每拍满足连续 CBF 不等式，单步欧拉外推也可能直接跨过盒边界或圆盘边界导致 fail-closed。',
    }),
    verdictSafeTitle: translate({
      id: 'cbfSafetyFilterPlayground.verdict.safeTitle',
      message: '全程保持安全集前向不变（h ≥ 0）',
    }),
    verdictSafeBody: translate({
      id: 'cbfSafetyFilterPlayground.verdict.safeBody',
      message:
        '最小屏障 min_h = {h}，CBF 干预拍数 = {intTicks}，达标状态：{goalText}（仅教学代理，非认证安全控制器）。',
    }),
    goalReachedFmt: translate({
      id: 'cbfSafetyFilterPlayground.goalReachedFmt',
      message: '第 {tick} 拍到达',
    }),
    goalNotReached: translate({
      id: 'cbfSafetyFilterPlayground.goalNotReached',
      message: '未到达',
    }),
    kpiStatusLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.status',
      message: '当前拍状态 / 锁存',
    }),
    kpiMinHLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.minH',
      message: '当前 h / 全程 min_h',
    }),
    kpiClearanceLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.clearance',
      message: '最小障碍净距',
    }),
    kpiAlphaDtLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.alphaDt',
      message: 'α·Δt 欧拉条件',
    }),
    kpiKktLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.kkt',
      message: 'KKT 残差 / ||Δu||',
    }),
    kpiActiveLabel: translate({
      id: 'cbfSafetyFilterPlayground.kpi.active',
      message: '活跃约束 active',
    }),
    kpiNone: translate({
      id: 'cbfSafetyFilterPlayground.kpi.none',
      message: '无',
    }),
    kpiLatched: translate({
      id: 'cbfSafetyFilterPlayground.kpi.latched',
      message: '已锁存',
    }),
    kpiUnlocked: translate({
      id: 'cbfSafetyFilterPlayground.kpi.unlocked',
      message: '未锁存',
    }),
    kpiEulerOk: translate({
      id: 'cbfSafetyFilterPlayground.kpi.eulerOk',
      message: '≤ 1 满足',
    }),
    kpiEulerWarn: translate({
      id: 'cbfSafetyFilterPlayground.kpi.eulerWarn',
      message: '> 1 违背',
    }),
    chart1Heading: translate({
      id: 'cbfSafetyFilterPlayground.chart1.heading',
      message: '（a）2D 工作空间安全集、轨迹与实时矢量箭头',
    }),
    chart1Badge: translate({
      id: 'cbfSafetyFilterPlayground.chart1.badge',
      message: '100 Hz 前向欧拉',
    }),
    chart1Aria: translate({
      id: 'cbfSafetyFilterPlayground.chart1.aria',
      message:
        '二维工作空间安全集画布，展示盒边界、圆盘物理半径与膨胀安全半径、点质量历史轨迹、名义速度 u_nom 虚线箭头、安全修正速度 u_safe 实线箭头、可选漂移矢量及死锁交点。',
    }),
    chart1LegendSafeSet: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendSafeSet',
      message: '圆盘物理 R / 膨胀 R+m',
    }),
    chart1LegendTraj: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendTraj',
      message: '轨迹历史',
    }),
    chart1LegendUnom: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendUnom',
      message: '名义速度 u_nom',
    }),
    chart1LegendUsafe: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendUsafe',
      message: '安全指令 u_safe',
    }),
    chart1LegendDrift: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendDrift',
      message: '外部漂移 d',
    }),
    chart1LegendActive: translate({
      id: 'cbfSafetyFilterPlayground.chart1.legendActive',
      message: '活跃约束边界',
    }),
    chart1TagStart: translate({
      id: 'cbfSafetyFilterPlayground.chart1.tagStart',
      message: '起点',
    }),
    chart1TagGoal: translate({
      id: 'cbfSafetyFilterPlayground.chart1.tagGoal',
      message: '目标',
    }),
    chart1TagDeadlock: translate({
      id: 'cbfSafetyFilterPlayground.chart1.tagDeadlock',
      message: '鞍点死锁',
    }),
    chart1TagFailClosed: translate({
      id: 'cbfSafetyFilterPlayground.chart1.tagFailClosed',
      message: '锁存停机',
    }),
    chart1TagStaticProbe: translate({
      id: 'cbfSafetyFilterPlayground.chart1.tagStaticProbe',
      message: '单步探测点',
    }),
    chart1Footnote: translate({
      id: 'cbfSafetyFilterPlayground.chart1.footnote',
      message: 't={t} s · tick={tick} · x=({x},{y})',
    }),
    chart2Heading: translate({
      id: 'cbfSafetyFilterPlayground.chart2.heading',
      message: '（b）逐拍屏障 h(x) 与最小净距时间序列',
    }),
    chart2Badge: translate({
      id: 'cbfSafetyFilterPlayground.chart2.badge',
      message: '红线 h = 0 安全边界',
    }),
    chart2Aria: translate({
      id: 'cbfSafetyFilterPlayground.chart2.aria',
      message:
        '逐拍屏障值 h(x) 与最小障碍净距时间序列折线图，含 h=0 红色安全边界线、首次干预点、死锁或锁存时刻标记；alpha_sweep 模式下叠加五组 α 曲线。',
    }),
    chart2LegendMinH: translate({
      id: 'cbfSafetyFilterPlayground.chart2.legendMinH',
      message: '最小屏障 min_h',
    }),
    chart2LegendClr: translate({
      id: 'cbfSafetyFilterPlayground.chart2.legendClr',
      message: '最小净距 (m)',
    }),
    chart2LegendZero: translate({
      id: 'cbfSafetyFilterPlayground.chart2.legendZero',
      message: 'h = 0 边界',
    }),
    chart2TagFirstInt: translate({
      id: 'cbfSafetyFilterPlayground.chart2.tagFirstInt',
      message: '首介入 t={t}s',
    }),
    chart2TagDeadlock: translate({
      id: 'cbfSafetyFilterPlayground.chart2.tagDeadlock',
      message: '死锁 #{tick}',
    }),
    chart2TagFailClosed: translate({
      id: 'cbfSafetyFilterPlayground.chart2.tagFailClosed',
      message: '闭锁 #{tick}',
    }),
    chart2InspectHint: translate({
      id: 'cbfSafetyFilterPlayground.chart2.inspectHint',
      message: '点击或聚焦图中关键节点可跳转至对应仿真拍并查看约束诊断',
    }),
    chart2InspectFmt: translate({
      id: 'cbfSafetyFilterPlayground.chart2.inspectFmt',
      message: '关键节点 [{tag}]：tick={tick} · t={t} s · min_h={h} · 净距={clr} m',
    }),
    chart3Heading: translate({
      id: 'cbfSafetyFilterPlayground.chart3.heading',
      message: '（c）控制空间 (u_x, u_y) 可行半空间与执行器盒',
    }),
    chart3Badge: translate({
      id: 'cbfSafetyFilterPlayground.chart3.badge',
      message: '单位法向归一化投影',
    }),
    chart3Aria: translate({
      id: 'cbfSafetyFilterPlayground.chart3.aria',
      message:
        '二维控制空间可行域图，展示执行器盒限幅、归一化 CBF 线性半空间边界线、可行多边形阴影、名义控制 u_nom 与投影最优解 u_safe。',
    }),
    chart3LegendFeasible: translate({
      id: 'cbfSafetyFilterPlayground.chart3.legendFeasible',
      message: '可行控制域',
    }),
    chart3LegendActuator: translate({
      id: 'cbfSafetyFilterPlayground.chart3.legendActuator',
      message: '执行器盒 U',
    }),
    chart3LegendConstraint: translate({
      id: 'cbfSafetyFilterPlayground.chart3.legendConstraint',
      message: 'CBF 半空间边界',
    }),
    chart3LegendEmpty: translate({
      id: 'cbfSafetyFilterPlayground.chart3.legendEmpty',
      message: '空可行域 → fail-closed',
    }),
    chart3TagEmpty: translate({
      id: 'cbfSafetyFilterPlayground.chart3.tagEmpty',
      message: '可行域为空',
    }),
    chart3TagUnom: translate({
      id: 'cbfSafetyFilterPlayground.chart3.tagUnom',
      message: 'u_nom',
    }),
    chart3TagUsafe: translate({
      id: 'cbfSafetyFilterPlayground.chart3.tagUsafe',
      message: 'u_safe',
    }),
    chart3Footnote: translate({
      id: 'cbfSafetyFilterPlayground.chart3.footnote',
      message: 'u_nom=({ux0},{uy0}) → u_safe=({ux1},{uy1})',
    }),
    drillHeading: translate({
      id: 'cbfSafetyFilterPlayground.drill.heading',
      message: 'FAIL_CLOSED_LATCHED 严格布尔复位微演练（operator_ack === true）',
    }),
    drillModeSafe: translate({
      id: 'cbfSafetyFilterPlayground.drill.modeSafe',
      message: '安全内无解 x=(0.95, 0.0) [h=+0.05]',
    }),
    drillModeOob: translate({
      id: 'cbfSafetyFilterPlayground.drill.modeOob',
      message: '初始越界 x=(1.02, 0.0) [h=-0.02]',
    }),
    drillTriggerBtn: translate({
      id: 'cbfSafetyFilterPlayground.drill.triggerBtn',
      message: '单步触发锁存',
    }),
    drillResetTrueBtn: translate({
      id: 'cbfSafetyFilterPlayground.drill.resetTrueBtn',
      message: '严格复位 reset_fail_closed(true)',
    }),
    drillRestartBtn: translate({
      id: 'cbfSafetyFilterPlayground.drill.restartBtn',
      message: '重置演练',
    }),
    drillInvalidLabel: translate({
      id: 'cbfSafetyFilterPlayground.drill.invalidLabel',
      message: '误传非布尔真值或非法确认（全部必须拒收并保持锁存）：',
    }),
    drillLogReady: translate({
      id: 'cbfSafetyFilterPlayground.drill.logReady',
      message: '演练就绪：x=({x}, 0.00)，d=(0.60, 0.0)，u_max=0.40。点击“单步触发锁存”进入 fail-closed。',
    }),
    drillLogTriggered: translate({
      id: 'cbfSafetyFilterPlayground.drill.logTriggered',
      message: 'tick={tick}：status={status}，u_cmd=(0.0, 0.0)，fail_closed_latched=true（{reason}）。',
    }),
    drillLogRejectInvalid: translate({
      id: 'cbfSafetyFilterPlayground.drill.logRejectInvalid',
      message: 'reset_fail_closed({val}) → false（拒收：严格要求 operator_ack === true，锁存保持）。',
    }),
    drillLogRejectUnsafe: translate({
      id: 'cbfSafetyFilterPlayground.drill.logRejectUnsafe',
      message: 'reset_fail_closed(true) → false（拒收：当前状态 min_h = {h} < 0，越界态禁止解锁）。',
    }),
    drillLogResetOk: translate({
      id: 'cbfSafetyFilterPlayground.drill.logResetOk',
      message: 'reset_fail_closed(true) → true（布尔校验通过且 min_h ≥ 0，锁存已解除）。',
    }),
    diagTitle: translate({
      id: 'cbfSafetyFilterPlayground.diag.title',
      message: 'Python CLI 数值对齐参考表（5 预设、α 扫描与不可行子用例）',
    }),
    diagShow: translate({
      id: 'cbfSafetyFilterPlayground.diag.show',
      message: '展开对照表',
    }),
    diagHide: translate({
      id: 'cbfSafetyFilterPlayground.diag.hide',
      message: '收起对照表',
    }),
    diagPresetsHeading: translate({
      id: 'cbfSafetyFilterPlayground.diag.presetsHeading',
      message: '1. 闭环场景汇总（默认参数 1:1 对齐 run_sandbox.py）',
    }),
    diagAlphaHeading: translate({
      id: 'cbfSafetyFilterPlayground.diag.alphaHeading',
      message: '2. alpha_sweep 单调保守性扫描（500 拍，dt = 0.01 s）',
    }),
    diagInfHeading: translate({
      id: 'cbfSafetyFilterPlayground.diag.infHeading',
      message: '3. infeasible_saturation 三类 fail-closed 子用例',
    }),
  };
}
